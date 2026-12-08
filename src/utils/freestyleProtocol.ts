/**
 * Abbott FreeStyle "shared HID protocol" (Precision Neo / Optium Neo family).
 *
 * EXPERIMENTAL: implemented from the open specification and the glucometerutils / freestyle-hid
 * reference code (glucometerutils MIT, freestyle-hid Apache-2.0; https://protocols.glucometers.tech/abbott)
 * and tested only against a simulated meter, not real hardware.
 *
 * Transport-agnostic: callers supply a `FreeStyleTransport`.
 */
import type { DiabetesEntry } from '../types/diabetes';
import { mgDlToMmolExact } from './units';

export const FREESTYLE_USB_VENDOR_ID = 0x1a61; // Abbott
export const FREESTYLE_PRECISION_NEO_PRODUCT_ID = 0x3850;

export interface FreeStyleTransport {
  /** Writes one 64-byte output report (report ID 0). */
  write(packet: Uint8Array): Promise<void>;
  /** The next 64-byte input report, or null if none arrives within `timeoutMs`. */
  read(timeoutMs: number): Promise<Uint8Array | null>;
}

const MSG_INIT = 0x01;
const MSG_INIT_REPLY = 0x71;
const MSG_TEXT = 0x60;
const MSG_KEEPALIVE = 0x22;
const MSG_UNKNOWN = 0x30;
const PACKET_SIZE = 64;
const MAX_COMMAND = 54;
const READ_TIMEOUT_MS = 3000;

/** Builds a 64-byte message: type, length, command bytes, zero padding. */
export function buildMessage(type: number, command: Uint8Array | number[] = []): Uint8Array {
  if (command.length > MAX_COMMAND) throw new Error('FreeStyle command too long.');
  const p = new Uint8Array(PACKET_SIZE);
  p[0] = type;
  p[1] = command.length;
  p.set(command, 2);
  return p;
}

const sumBytes = (s: string) => {
  let total = 0;
  for (let i = 0; i < s.length; i++) total += s.charCodeAt(i);
  return total;
};

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const latin1 = (bytes: Uint8Array) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

async function readMessage(t: FreeStyleTransport): Promise<{ type: number; content: Uint8Array }> {
  for (;;) {
    const packet = await t.read(READ_TIMEOUT_MS);
    if (!packet || packet.length < 2) {
      throw new Error('The meter did not reply. Check it is connected and shows its USB / PC screen, then try again.');
    }
    const type = packet[0];
    const content = packet.slice(2, 2 + Math.min(packet[1], packet.length - 2));
    if (type === MSG_KEEPALIVE) continue; // stray "22 01 xx" messages carry no meaning
    if (type === MSG_UNKNOWN && content[0] === 0x85) throw new Error('The meter rejected a command.');
    return { type, content };
  }
}

/** Sends `command` as a text command and returns the verified reply body. */
async function textCommand(t: FreeStyleTransport, command: string): Promise<string> {
  await t.write(buildMessage(MSG_TEXT, ascii(command)));
  let full = '';
  for (;;) {
    const { type, content } = await readMessage(t);
    if (type !== MSG_TEXT) throw new Error(`Unexpected meter message 0x${type.toString(16)}.`);
    full += latin1(content);
    if (/CMD (?:OK|Fail!)/.test(full)) break;
  }
  const m = /^([\s\S]*)CKSM:([0-9A-F]{8})\r\nCMD (OK|Fail!)\r\n$/.exec(full);
  if (!m) throw new Error('The meter sent a reply in an unexpected format.');
  const [, body, checksum, status] = m;
  if (sumBytes(body) !== parseInt(checksum, 16)) throw new Error('The meter reply failed its checksum.');
  if (status !== 'OK') throw new Error(`The meter reported an error for ${command}.`);
  return body;
}

/** Splits one CSV line, honouring double quotes. */
function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      out.push(cur);
      cur = '';
    } else cur += c;
  }
  out.push(cur);
  return out;
}

/** Queries a multi-record command such as `$result?` and returns its CSV records. */
async function queryRecords(t: FreeStyleTransport, command: string): Promise<string[][]> {
  const body = await textCommand(t, command);
  if (body === 'Log Empty\r\n') return [];
  const m = /^([\s\S]+\r\n)([0-9]+),([0-9A-F]{8})\r\n$/.exec(body);
  if (!m) throw new Error('The meter sent its records in an unexpected format.');
  const [, records, count, checksum] = m;
  if (sumBytes(records) !== parseInt(checksum, 16)) throw new Error('The meter records failed their checksum.');
  const rows = records.split('\r\n').filter((l) => l.length > 0).map(splitCsv);
  if (rows.length !== Number(count)) throw new Error('The meter sent a different number of records than it announced.');
  return rows;
}

export interface FreeStyleRecord {
  kind: 'glucose' | 'ketone';
  date: Date;
  /** Glucose in mg/dL, ketones in the meter's raw unit; ±Infinity for HI / LO. */
  value: number;
}

const TYPE_GLUCOSE = '7';
const TYPE_KETONE = '9';
/** Ketones use the same raw scale as glucose: divide by 18 for mmol/L (per the protocol notes). */
const KETONE_RAW_PER_MMOL = 18;
const GLUCOSE_LOW_MGDL = 20;
const GLUCOSE_HIGH_MGDL = 500;
const KETONE_HIGH_MMOL = 8.0;

function parseField(f: string): number {
  if (f === 'HI') return Infinity;
  if (f === 'LO') return -Infinity;
  return Number.parseInt(f, 10);
}

/** Decodes one `$result?` row, or null for other record types or impossible dates. */
export function decodeNeoRecord(row: string[]): FreeStyleRecord | null {
  const kind = row[0] === TYPE_GLUCOSE ? 'glucose' : row[0] === TYPE_KETONE ? 'ketone' : null;
  if (!kind || row.length < 9) return null;
  const [month, day, year, hour, minute] = row.slice(2, 7).map((f) => Number.parseInt(f, 10));
  const value = parseField(row[8]);
  if ([month, day, year, hour, minute].some(Number.isNaN) || Number.isNaN(value)) return null;
  const date = new Date(year + 2000, month - 1, day, hour, minute);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return { kind, date, value };
}

export function recordsToEntries(records: FreeStyleRecord[], deviceName: string): DiabetesEntry[] {
  return records.map((r, index) => {
    const base = {
      id: `freestyle-${r.date.getTime()}-${index}-${r.kind}`,
      timestamp: r.date.toISOString(),
      source: 'usb_meter' as const,
      deviceName,
      mealContext: 'general' as const,
    };
    if (r.kind === 'ketone') {
      const mmol = r.value / KETONE_RAW_PER_MMOL;
      const high = mmol > KETONE_HIGH_MMOL;
      return {
        ...base,
        ketonesMmol: high ? KETONE_HIGH_MMOL + 0.1 : Math.max(0, Math.round(mmol * 10) / 10),
        notes: high ? 'Meter reported ketones HI (>8.0 mmol/L)' : undefined,
      };
    }
    let mgdl = r.value;
    let notes: string | undefined;
    if (mgdl < GLUCOSE_LOW_MGDL) {
      mgdl = GLUCOSE_LOW_MGDL;
      notes = 'Meter reported LO (below 20 mg/dL / 1.1 mmol/L)';
    } else if (mgdl > GLUCOSE_HIGH_MGDL) {
      mgdl = GLUCOSE_HIGH_MGDL;
      notes = 'Meter reported HI (above 500 mg/dL / 27.8 mmol/L)';
    }
    return { ...base, glucoseMmol: mgDlToMmolExact(mgdl), notes };
  });
}

export interface FreeStyleDownload {
  recordCount: number;
  skippedRecords: number;
  entries: DiabetesEntry[];
}

/** Connects to the meter and downloads every stored glucose and ketone result. */
export async function readFreeStyleMeter(
  t: FreeStyleTransport,
  deviceName: string,
  onLog: (msg: string) => void = () => {}
): Promise<FreeStyleDownload> {
  onLog('Starting the FreeStyle USB session…');
  await t.write(buildMessage(MSG_INIT));
  const reply = await readMessage(t);
  if (reply.type !== MSG_INIT_REPLY || reply.content[0] !== 0x01) {
    throw new Error('The meter did not answer the connection request as a FreeStyle meter.');
  }

  const rows = await queryRecords(t, '$result?');
  onLog(`Meter holds ${rows.length} record(s).`);
  const records: FreeStyleRecord[] = [];
  let skippedRecords = 0;
  for (const row of rows) {
    const r = decodeNeoRecord(row);
    if (r) records.push(r);
    else if (row[0] === TYPE_GLUCOSE || row[0] === TYPE_KETONE) skippedRecords++;
  }
  return { recordCount: rows.length, skippedRecords, entries: recordsToEntries(records, deviceName) };
}

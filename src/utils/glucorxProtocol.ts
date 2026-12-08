/**
 * GlucoRx (Taidoc) meter protocol over a Silicon Labs CP2110 USB-HID-to-UART bridge.
 * Covers the Nexus, Nexus Mini, Ultra, Go and HCT meters.
 *
 * The packet format, commands and record layout follow the open-source GlucoRx driver in
 * Tidepool's uploader (https://github.com/tidepool-org/uploader, BSD-2-Clause,
 * Copyright (c) 2022 Tidepool Project). This is an independent TypeScript implementation.
 *
 * Transport-agnostic: callers supply a `HidTransport`, so the logic is testable without hardware.
 */
import type { DiabetesEntry, MealContext } from '../types/diabetes';
import { mgDlToMmolExact } from './units';

export const GLUCORX_USB_VENDOR_ID = 0x10c4; // Silicon Labs
export const GLUCORX_USB_PRODUCT_ID = 0xea80; // CP2110 HID USB-to-UART bridge

export const COMMAND = {
  READ_TIME: 0x23,
  READ_MODEL: 0x24,
  READ_DATA_TIME: 0x25,
  READ_DATA_RESULT: 0x26,
  READ_NR_RECORDS: 0x2b,
  COMM_MODE: 0x54, // sent by the meter when it enters PC mode
} as const;

const START = 0x51;
const HOST_STOP = 0xa3;
const METER_STOP = 0xa5;
export const PACKET_SIZE = 8;

// CP2110 feature report IDs (Silicon Labs AN434)
const REPORT_UART_ENABLE = 0x41;
const REPORT_UART_CONFIG = 0x50;

const UART_BAUD = 19200;

const FLAG = {
  BEFORE_MEAL: 0x10,
  AFTER_MEAL: 0x20,
  CONTROL_SOLUTION: 0x30,
  HAEMATOCRIT: 0x06,
  KETONE: 0x07,
} as const;

const MODEL_NAMES: Record<string, string> = {
  '4277': 'Nexus',
  '4279': 'HCT',
  '4141': 'Nexus Mini Ultra',
  '4283': 'Go',
};

const GLUCOSE_LOW_MGDL = 20;
const GLUCOSE_HIGH_MGDL = 600;
const KETONE_HIGH_MMOL = 8.0;
/** Ketone records hold tenths of mmol/L (checked against a real HCT: raw 0-12 for normal readings). */
const KETONE_RAW_PER_MMOL = 10;

export interface HidTransport {
  /** Send a feature report. `data` excludes the report ID. */
  sendFeatureReport(reportId: number, data: Uint8Array): Promise<void>;
  /** Send an output report. For the CP2110 the report ID is the number of data bytes. */
  sendReport(reportId: number, data: Uint8Array): Promise<void>;
  /** The next input report's data bytes, or null if none arrives within `timeoutMs`. */
  nextInput(timeoutMs: number): Promise<Uint8Array | null>;
}

export interface GlucoRxRecord {
  date: Date;
  /** Raw value: mg/dL for glucose, or a ketone code (see recordsToEntries). */
  value: number;
  /** 6-bit flag field: meal marker, control solution, ketone, haematocrit. */
  flags: number;
}

function checksum(bytes: ArrayLike<number>, count: number): number {
  let sum = 0;
  for (let i = 0; i < count; i++) sum += bytes[i];
  return sum & 0xff;
}

/** Builds an 8-byte command packet: start, command, 4 payload bytes, stop, checksum. */
export function buildCommandPacket(command: number, payload: number[] = [0, 0, 0, 0]): Uint8Array {
  const p = new Uint8Array(PACKET_SIZE);
  p[0] = START;
  p[1] = command;
  for (let i = 0; i < 4; i++) p[2 + i] = payload[i] ?? 0;
  p[6] = HOST_STOP;
  p[7] = checksum(p, 7);
  return p;
}

export interface MeterMessage {
  command: number;
  payload: Uint8Array;
}

/** Reassembles meter replies from the byte stream of input reports. */
export class FrameReader {
  private buffer: number[] = [];

  /** Adds bytes and returns any complete, checksum-valid messages. Corrupt data is skipped. */
  push(bytes: ArrayLike<number>): MeterMessage[] {
    for (let i = 0; i < bytes.length; i++) this.buffer.push(bytes[i]);
    const out: MeterMessage[] = [];
    for (;;) {
      const start = this.buffer.indexOf(START);
      if (start < 0) {
        this.buffer = [];
        return out;
      }
      if (start > 0) this.buffer.splice(0, start);
      if (this.buffer.length < PACKET_SIZE) return out;
      const frame = this.buffer.slice(0, PACKET_SIZE);
      if (frame[6] === METER_STOP && frame[7] === checksum(frame, 7)) {
        out.push({ command: frame[1], payload: Uint8Array.from(frame.slice(2, 6)) });
        this.buffer.splice(0, PACKET_SIZE);
      } else {
        this.buffer.splice(0, 1); // not a valid frame here: resynchronise on the next start byte
      }
    }
  }
}

/** Meter date/time: bit-packed into 4 bytes, local time. Returns null if the fields are impossible. */
export function parseDateTime(payload: ArrayLike<number>): Date | null {
  const month = ((payload[1] & 0x01) << 3) | (payload[0] >> 5);
  const day = payload[0] & 0x1f;
  const year = (payload[1] >> 1) + 2000;
  const hours = payload[3] & 0x1f;
  const minutes = payload[2] & 0x3f;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hours > 23 || minutes > 59) return null;
  const d = new Date(year, month - 1, day, hours, minutes);
  return d.getMonth() === month - 1 && d.getDate() === day ? d : null;
}

function littleEndianShort(bytes: ArrayLike<number>, at: number): number {
  return bytes[at] | (bytes[at + 1] << 8);
}

/** The model code is shown as hex digits of the two payload bytes, e.g. 4279 for the HCT. */
export function parseModel(payload: ArrayLike<number>): { code: string; name: string } {
  const code = `${payload[1].toString(16)}${payload[0].toString(16)}`;
  return { code, name: MODEL_NAMES[code] ?? `Model ${code}` };
}

export function decodeRecord(
  timePayload: ArrayLike<number>,
  resultPayload: ArrayLike<number>
): GlucoRxRecord | null {
  const date = parseDateTime(timePayload);
  if (!date) return null;
  return {
    date,
    value: littleEndianShort(resultPayload, 0),
    flags: littleEndianShort(resultPayload, 2) >> 10,
  };
}

const hasFlag = (flag: number, flags: number) => (flag & flags) === flag;

/**
 * Converts meter records to log entries. Glucose readings (mg/dL) become mmol/L entries;
 * blood ketones are kept; control-solution tests and haematocrit values are skipped.
 */
export function recordsToEntries(records: GlucoRxRecord[], deviceName: string): DiabetesEntry[] {
  const entries: DiabetesEntry[] = [];
  records.forEach((r, index) => {
    if (hasFlag(FLAG.CONTROL_SOLUTION, r.flags)) return;
    const base = {
      id: `glucorx-${r.date.getTime()}-${index}`,
      timestamp: r.date.toISOString(),
      source: 'usb_meter' as const,
      deviceName,
    };

    if (hasFlag(FLAG.KETONE, r.flags)) {
      const ketones = r.value / KETONE_RAW_PER_MMOL;
      const high = ketones > KETONE_HIGH_MMOL;
      entries.push({
        ...base,
        id: `${base.id}-ketone`,
        ketonesMmol: high ? KETONE_HIGH_MMOL + 0.1 : ketones,
        mealContext: 'general',
        notes: high ? 'Meter reported ketones HI (>8.0 mmol/L)' : undefined,
      });
      return;
    }
    if (hasFlag(FLAG.HAEMATOCRIT, r.flags)) return;

    let mealContext: MealContext = 'general';
    if (hasFlag(FLAG.BEFORE_MEAL, r.flags)) mealContext = 'pre_meal';
    else if (hasFlag(FLAG.AFTER_MEAL, r.flags)) mealContext = 'post_meal';

    let mgdl = r.value;
    let notes: string | undefined;
    if (mgdl < GLUCOSE_LOW_MGDL) {
      mgdl = GLUCOSE_LOW_MGDL;
      notes = 'Meter reported LO (below 20 mg/dL / 1.1 mmol/L)';
    } else if (mgdl > GLUCOSE_HIGH_MGDL) {
      mgdl = GLUCOSE_HIGH_MGDL;
      notes = 'Meter reported HI (above 600 mg/dL / 33.3 mmol/L)';
    }
    entries.push({ ...base, glucoseMmol: mgDlToMmolExact(mgdl), mealContext, notes });
  });
  return entries;
}

const REPLY_TIMEOUT_MS = 2000;
const MAX_ATTEMPTS = 4;

/** Sends one command and waits for its reply, retrying if the meter is slow to wake up. */
async function commandResponse(
  transport: HidTransport,
  reader: FrameReader,
  command: number,
  payload?: number[]
): Promise<MeterMessage> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const packet = buildCommandPacket(command, payload);
    await transport.sendReport(packet.length, packet);
    const deadline = Date.now() + REPLY_TIMEOUT_MS;
    while (Date.now() < deadline) {
      const chunk = await transport.nextInput(Math.max(1, deadline - Date.now()));
      if (!chunk) break;
      for (const msg of reader.push(chunk)) {
        if (msg.command === command) return msg;
        // COMM_MODE or other notices: ignore and keep waiting for the real reply
      }
    }
  }
  throw new Error('The meter did not reply. Check it shows "USB" or "PC" on screen and try again.');
}

/** Configures the CP2110 UART (19200 baud, 8N1, no flow control) and enables it. */
export async function enableUart(transport: HidTransport): Promise<void> {
  const baud = new Uint8Array(4);
  new DataView(baud.buffer).setUint32(0, UART_BAUD, false); // big-endian
  // data: baud(4), parity none(0), flow control none(0), 8 data bits(3), 1 stop bit(0)
  await transport.sendFeatureReport(REPORT_UART_CONFIG, Uint8Array.from([...baud, 0, 0, 3, 0]));
  await transport.sendFeatureReport(REPORT_UART_ENABLE, Uint8Array.from([1]));
}

export interface GlucoRxDownload {
  modelCode: string;
  modelName: string;
  recordCount: number;
  skippedRecords: number;
  entries: DiabetesEntry[];
}

/** Reads every stored record from the meter. The meter must be in PC mode. */
export async function readGlucoRxMeter(
  transport: HidTransport,
  onLog: (msg: string) => void = () => {}
): Promise<GlucoRxDownload> {
  const reader = new FrameReader();
  onLog('Configuring the USB-UART bridge (19200 baud, 8N1)…');
  await enableUart(transport);

  const modelReply = await commandResponse(transport, reader, COMMAND.READ_MODEL);
  const model = parseModel(modelReply.payload);
  onLog(`Meter replied: GlucoRx ${model.name} (model ${model.code}).`);

  const countReply = await commandResponse(transport, reader, COMMAND.READ_NR_RECORDS);
  const recordCount = littleEndianShort(countReply.payload, 0);
  onLog(`Meter holds ${recordCount} record(s).`);

  const records: GlucoRxRecord[] = [];
  let skippedRecords = 0;
  for (let i = 0; i < recordCount; i++) {
    const index = [i & 0xff, (i >> 8) & 0xff, 0, 0];
    const time = await commandResponse(transport, reader, COMMAND.READ_DATA_TIME, index);
    const result = await commandResponse(transport, reader, COMMAND.READ_DATA_RESULT, index);
    const record = decodeRecord(time.payload, result.payload);
    if (record) records.push(record);
    else skippedRecords++;
    if ((i + 1) % 50 === 0) onLog(`Read ${i + 1} of ${recordCount}…`);
  }

  const deviceName = `GlucoRx ${model.name}`;
  const entries = recordsToEntries(records, deviceName);
  const ignored = records.length - entries.length;
  if (ignored > 0) {
    onLog(`Ignored ${ignored} haematocrit / control-solution record(s) (each test also stores a companion record).`);
  }
  return {
    modelCode: model.code,
    modelName: model.name,
    recordCount,
    skippedRecords,
    entries,
  };
}

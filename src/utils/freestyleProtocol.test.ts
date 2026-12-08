import { describe, expect, it } from 'vitest';
import {
  buildMessage,
  decodeNeoRecord,
  readFreeStyleMeter,
  recordsToEntries,
  type FreeStyleTransport,
} from './freestyleProtocol';

const enc = (s: string) => Array.from(s, (c) => c.charCodeAt(0));
const sum = (s: string) => Array.from(s).reduce((a, c) => a + c.charCodeAt(0), 0);
const hex8 = (n: number) => n.toString(16).toUpperCase().padStart(8, '0');

/** Wraps a text body the way the meter does and splits it across 64-byte reports. */
function textReply(body: string, status = 'OK'): Uint8Array[] {
  const full = enc(`${body}CKSM:${hex8(sum(body))}\r\nCMD ${status}\r\n`);
  const out: Uint8Array[] = [];
  for (let i = 0; i < full.length; i += 62) {
    const part = full.slice(i, i + 62);
    const p = new Uint8Array(64);
    p[0] = 0x60;
    p[1] = part.length;
    p.set(part, 2);
    out.push(p);
  }
  return out;
}

function multirecord(rows: string[]): string {
  const records = rows.map((r) => `${r}\r\n`).join('');
  return `${records}${rows.length},${hex8(sum(records))}\r\n`;
}

function fakeMeter(rows: string[] | 'empty', opts: { corrupt?: boolean } = {}) {
  const sent: Uint8Array[] = [];
  const queue: Uint8Array[] = [];
  const transport: FreeStyleTransport = {
    async write(packet) {
      sent.push(packet);
      if (packet[0] === 0x01) {
        const p = new Uint8Array(64);
        p[0] = 0x22; // stray keepalive first, which must be ignored
        p[1] = 1;
        queue.push(p);
        const r = new Uint8Array(64);
        r[0] = 0x71;
        r[1] = 1;
        r[2] = 1;
        queue.push(r);
      } else if (packet[0] === 0x60) {
        const body = rows === 'empty' ? 'Log Empty\r\n' : multirecord(rows);
        const packets = textReply(body);
        if (opts.corrupt) packets[0][5] ^= 0xff;
        queue.push(...packets);
      }
    },
    async read() {
      return queue.shift() ?? null;
    },
  };
  return { transport, sent };
}

// type, id, month, day, year, hour, minute, unknown, value, ...trailing
const glucose = (value: string, d = '12,7,26,8,15') => `7,1,${d.split(',').slice(0, 2).join(',')},${d.split(',').slice(2).join(',')},0,${value},0,0`;

describe('buildMessage', () => {
  it('lays out type, length and command in a 64-byte report', () => {
    const m = buildMessage(0x60, [0x24, 0x72]);
    expect(m.length).toBe(64);
    expect(Array.from(m.slice(0, 4))).toEqual([0x60, 2, 0x24, 0x72]);
    expect(m[4]).toBe(0);
  });
  it('rejects over-long commands', () => {
    expect(() => buildMessage(0x60, new Array(55).fill(1))).toThrow();
  });
});

describe('decodeNeoRecord', () => {
  it('reads glucose and ketone rows and handles HI / LO', () => {
    expect(decodeNeoRecord(glucose('108').split(','))).toMatchObject({ kind: 'glucose', value: 108 });
    expect(decodeNeoRecord(['9', '2', '12', '7', '26', '8', '15', '0', '36', '0', '0'])).toMatchObject({
      kind: 'ketone',
      value: 36,
    });
    expect(decodeNeoRecord(glucose('HI').split(','))!.value).toBe(Infinity);
    expect(decodeNeoRecord(glucose('LO').split(','))!.value).toBe(-Infinity);
  });
  it('ignores other record types and impossible dates', () => {
    expect(decodeNeoRecord(['3', '1', '1', '1', '26', '0', '0', '0', '5'])).toBeNull();
    expect(decodeNeoRecord(['7', '1', '2', '31', '26', '0', '0', '0', '100'])).toBeNull();
  });
});

describe('recordsToEntries', () => {
  const when = new Date(2026, 11, 7, 8, 15);
  it('converts mg/dL and ketones (raw / 18) and clamps HI / LO with notes', () => {
    const [g, k, hi, lo, kHi] = recordsToEntries(
      [
        { kind: 'glucose', date: when, value: 180 },
        { kind: 'ketone', date: when, value: 18 },
        { kind: 'glucose', date: when, value: Infinity },
        { kind: 'glucose', date: when, value: -Infinity },
        { kind: 'ketone', date: when, value: Infinity },
      ],
      'FreeStyle Precision Neo'
    );
    expect(g.glucoseMmol).toBeCloseTo(10, 1);
    expect(Math.round((g.glucoseMmol ?? 0) * 18.0182)).toBe(180);
    expect(k.ketonesMmol).toBe(1);
    expect(hi.notes).toMatch(/HI/);
    expect(lo.glucoseMmol).toBeCloseTo(1.1, 1);
    expect(kHi.ketonesMmol).toBeCloseTo(8.1);
    expect(new Set([g, k, hi, lo, kHi].map((e) => e.id)).size).toBe(5);
  });
});

describe('readFreeStyleMeter', () => {
  it('opens the session and downloads results across several reports', async () => {
    const rows = Array.from({ length: 12 }, (_, i) => glucose(String(100 + i)));
    rows.push('9,13,12,7,26,8,15,0,18,0,0');
    const { transport, sent } = fakeMeter(rows);
    const result = await readFreeStyleMeter(transport, 'FreeStyle Precision Neo');
    expect(sent[0][0]).toBe(0x01);
    expect(Array.from(sent[1].slice(0, 2 + '$result?'.length))).toEqual([0x60, 8, ...enc('$result?')]);
    expect(result.recordCount).toBe(13);
    expect(result.entries.filter((e) => e.glucoseMmol !== undefined)).toHaveLength(12);
    expect(result.entries.find((e) => e.ketonesMmol !== undefined)!.ketonesMmol).toBe(1);
  });

  it('handles an empty log', async () => {
    const { transport } = fakeMeter('empty');
    expect((await readFreeStyleMeter(transport, 'x')).entries).toEqual([]);
  });

  it('rejects corrupted replies', async () => {
    const { transport } = fakeMeter([glucose('100')], { corrupt: true });
    await expect(readFreeStyleMeter(transport, 'x')).rejects.toThrow(/checksum|format/);
  });

  it('gives a clear error when the meter is silent', async () => {
    const transport: FreeStyleTransport = { write: async () => {}, read: async () => null };
    await expect(readFreeStyleMeter(transport, 'x')).rejects.toThrow(/did not reply/);
  });
});

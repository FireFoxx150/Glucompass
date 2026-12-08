import { describe, expect, it } from 'vitest';
import {
  buildCommandPacket,
  COMMAND,
  decodeRecord,
  FrameReader,
  parseDateTime,
  parseModel,
  readGlucoRxMeter,
  recordsToEntries,
  type GlucoRxRecord,
  type HidTransport,
} from './glucorxProtocol';

/** A reply as the meter would send it. */
function meterFrame(command: number, payload: number[]): number[] {
  const body = [0x51, command, ...payload, 0xa5];
  const crc = body.reduce((a, b) => a + b, 0) & 0xff;
  return [...body, crc];
}

const date = (payload: number[]) => parseDateTime(payload);

describe('buildCommandPacket', () => {
  it('builds READ_MODEL with the documented layout and checksum', () => {
    // 0x51 + 0x24 + 0xA3 = 0x118 -> checksum 0x18
    expect(Array.from(buildCommandPacket(COMMAND.READ_MODEL))).toEqual([
      0x51, 0x24, 0, 0, 0, 0, 0xa3, 0x18,
    ]);
  });

  it('carries a payload and sums it into the checksum', () => {
    const p = buildCommandPacket(COMMAND.READ_DATA_TIME, [3, 1, 0, 0]);
    expect(Array.from(p.slice(0, 6))).toEqual([0x51, 0x25, 3, 1, 0, 0]);
    expect(p[7]).toBe((0x51 + 0x25 + 3 + 1 + 0xa3) & 0xff);
  });
});

describe('FrameReader', () => {
  it('decodes a whole frame', () => {
    const [msg] = new FrameReader().push(meterFrame(COMMAND.READ_MODEL, [0x79, 0x42, 0, 0]));
    expect(msg.command).toBe(COMMAND.READ_MODEL);
    expect(Array.from(msg.payload)).toEqual([0x79, 0x42, 0, 0]);
  });

  it('reassembles a frame split across reports', () => {
    const r = new FrameReader();
    const f = meterFrame(COMMAND.READ_NR_RECORDS, [5, 0, 0, 0]);
    expect(r.push(f.slice(0, 3))).toEqual([]);
    const out = r.push(f.slice(3));
    expect(out).toHaveLength(1);
    expect(out[0].payload[0]).toBe(5);
  });

  it('skips leading noise and rejects a bad checksum', () => {
    const r = new FrameReader();
    const good = meterFrame(COMMAND.READ_TIME, [1, 2, 3, 4]);
    const bad = [...good];
    bad[7] ^= 0xff;
    expect(r.push([0x00, 0x13, ...bad])).toEqual([]);
    expect(r.push([0x00, ...good])).toHaveLength(1);
  });

  it('returns several frames from one chunk', () => {
    const two = [...meterFrame(0x54, [0, 0, 0, 0]), ...meterFrame(COMMAND.READ_MODEL, [0x79, 0x42, 0, 0])];
    expect(new FrameReader().push(two).map((m) => m.command)).toEqual([0x54, COMMAND.READ_MODEL]);
  });
});

describe('parseDateTime', () => {
  it('decodes the packed date and time', () => {
    // 2026-12-07 14:30  ->  day|month<<5, year<<1|month>>3, minutes, hours
    const d = date([7 | (12 & 7) << 5, ((2026 - 2000) << 1) | (12 >> 3), 30, 14])!;
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()]).toEqual([
      2026, 11, 7, 14, 30,
    ]);
  });

  it('rejects impossible dates', () => {
    expect(date([0, 0, 0, 0])).toBeNull(); // month 0, day 0
    expect(date([31 | (2 << 5), (26 << 1), 0, 0])).toBeNull(); // 31 February
    expect(date([7 | (1 << 5), 26 << 1, 61, 0])).toBeNull(); // minute 61
  });
});

describe('parseModel', () => {
  it('names the HCT', () => {
    expect(parseModel([0x79, 0x42, 0, 0])).toEqual({ code: '4279', name: 'HCT' });
  });
  it('falls back for unknown models', () => {
    expect(parseModel([0x01, 0x99, 0, 0]).name).toBe('Model 991');
  });
});

describe('decodeRecord / recordsToEntries', () => {
  const when = new Date(2026, 11, 7, 8, 15);
  const rec = (value: number, flags = 0): GlucoRxRecord => ({ date: when, value, flags });

  it('reads value (little-endian) and the flag bits', () => {
    const time = [7 | (4 << 5), (26 << 1) | 1, 15, 8];
    const r = decodeRecord(time, [0x6c, 0x00, 0x00, 0x40])!; // value 108, flags 0x40>>2... 0x4000>>10 = 0x10
    expect(r.value).toBe(108);
    expect(r.flags).toBe(0x10);
    expect(r.date.getHours()).toBe(8);
  });

  it('converts mg/dL to mmol/L and maps meal flags', () => {
    const [plain, pre, post] = recordsToEntries([rec(180), rec(108, 0x10), rec(144, 0x20)], 'GlucoRx HCT');
    expect(plain.glucoseMmol).toBeCloseTo(10, 1);
    expect(Math.round((plain.glucoseMmol ?? 0) * 18.0182)).toBe(180);
    expect(pre.glucoseMmol).toBeCloseTo(6, 1);
    expect(pre.mealContext).toBe('pre_meal');
    expect(post.glucoseMmol).toBeCloseTo(8, 1);
    expect(post.mealContext).toBe('post_meal');
    expect(plain).toMatchObject({ source: 'usb_meter', deviceName: 'GlucoRx HCT' });
  });

  it('clamps out-of-range readings and notes them', () => {
    const [lo, hi] = recordsToEntries([rec(10), rec(650)], 'GlucoRx HCT');
    expect(lo.glucoseMmol).toBeCloseTo(1.1, 1);
    expect(lo.notes).toMatch(/LO/);
    expect(hi.glucoseMmol).toBeCloseTo(33.3, 1);
    expect(hi.notes).toMatch(/HI/);
  });

  it('reads ketones as tenths of mmol/L and flags HI above 8.0', () => {
    const [a, b, hi] = recordsToEntries([rec(0, 0x07), rec(12, 0x07), rec(95, 0x07)], 'GlucoRx HCT');
    expect(a.ketonesMmol).toBe(0);
    expect(b.ketonesMmol).toBe(1.2);
    expect(hi.ketonesMmol).toBeCloseTo(8.1);
    expect(hi.notes).toMatch(/HI/);
  });

  it('skips control-solution tests and haematocrit, keeps ketones separately', () => {
    const out = recordsToEntries([rec(120, 0x30), rec(42, 0x06), rec(120, 0x07)], 'GlucoRx HCT');
    expect(out).toHaveLength(1);
    expect(out[0].glucoseMmol).toBeUndefined();
    expect(out[0].ketonesMmol).toBeDefined();
  });

  it('gives every entry a unique id', () => {
    const out = recordsToEntries([rec(100), rec(100)], 'GlucoRx HCT');
    expect(new Set(out.map((e) => e.id)).size).toBe(2);
  });
});

/** A fake CP2110 + meter that answers commands from a stored list of records. */
function fakeMeter(records: Array<{ time: number[]; result: number[] }>, opts: { silentFirst?: number } = {}) {
  const sent: Array<{ kind: string; id: number; data: number[] }> = [];
  const queue: Uint8Array[] = [];
  let silent = opts.silentFirst ?? 0;
  const transport: HidTransport = {
    async sendFeatureReport(id, data) {
      sent.push({ kind: 'feature', id, data: Array.from(data) });
    },
    async sendReport(id, data) {
      sent.push({ kind: 'report', id, data: Array.from(data) });
      if (silent > 0) {
        silent--;
        return;
      }
      const [, cmd, p0, p1] = Array.from(data);
      const idx = p0 | (p1 << 8);
      let reply: number[] | null = null;
      if (cmd === COMMAND.READ_MODEL) reply = meterFrame(cmd, [0x79, 0x42, 0, 0]);
      else if (cmd === COMMAND.READ_NR_RECORDS) reply = meterFrame(cmd, [records.length & 0xff, records.length >> 8, 0, 0]);
      else if (cmd === COMMAND.READ_DATA_TIME) reply = meterFrame(cmd, records[idx].time);
      else if (cmd === COMMAND.READ_DATA_RESULT) reply = meterFrame(cmd, records[idx].result);
      if (reply) {
        // the bridge delivers it in two input reports
        queue.push(Uint8Array.from(reply.slice(0, 5)), Uint8Array.from(reply.slice(5)));
      }
    },
    async nextInput() {
      return queue.shift() ?? null;
    },
  };
  return { transport, sent };
}

const T = (day: number, month: number, minutes: number, hours: number) => [
  day | ((month & 7) << 5),
  (26 << 1) | (month >> 3),
  minutes,
  hours,
];

describe('readGlucoRxMeter', () => {
  it('configures the UART, identifies the meter and downloads all records', async () => {
    const { transport, sent } = fakeMeter([
      { time: T(5, 12, 30, 7), result: [0x6c, 0, 0, 0x40] }, // 108 mg/dL, before meal
      { time: T(6, 12, 10, 19), result: [0xb4, 0, 0, 0] }, // 180 mg/dL
    ]);
    const log: string[] = [];
    const result = await readGlucoRxMeter(transport, (m) => log.push(m));

    expect(sent[0]).toEqual({ kind: 'feature', id: 0x50, data: [0, 0, 0x4b, 0, 0, 0, 3, 0] }); // 19200 8N1
    expect(sent[1]).toEqual({ kind: 'feature', id: 0x41, data: [1] });
    expect(result.modelName).toBe('HCT');
    expect(result.recordCount).toBe(2);
    expect(result.entries.map((e) => Math.round((e.glucoseMmol ?? 0) * 10) / 10)).toEqual([6, 10]);
    expect(result.entries[0].mealContext).toBe('pre_meal');
    expect(log.some((l) => l.includes('HCT'))).toBe(true);
    expect(log.some((l) => l.includes('Ignored'))).toBe(false); // nothing to ignore here
  });

  it('uses the packet length as the output report id', async () => {
    const { transport, sent } = fakeMeter([]);
    await readGlucoRxMeter(transport);
    expect(sent.filter((s) => s.kind === 'report').every((s) => s.id === 8 && s.data.length === 8)).toBe(true);
  });

  it('retries when the meter is slow to wake', async () => {
    const { transport } = fakeMeter([], { silentFirst: 1 });
    const result = await readGlucoRxMeter(transport);
    expect(result.modelName).toBe('HCT');
  }, 10000);

  it('counts records with invalid dates as skipped', async () => {
    const { transport } = fakeMeter([{ time: [0, 0, 0, 0], result: [100, 0, 0, 0] }]);
    const result = await readGlucoRxMeter(transport);
    expect(result.skippedRecords).toBe(1);
    expect(result.entries).toEqual([]);
  });

  it('gives a clear error when the meter never answers', async () => {
    const transport: HidTransport = {
      sendFeatureReport: async () => {},
      sendReport: async () => {},
      nextInput: async () => null,
    };
    await expect(readGlucoRxMeter(transport)).rejects.toThrow(/did not reply/);
  }, 20000);
});

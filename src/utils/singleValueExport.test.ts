import { describe, expect, it } from 'vitest';
import { isSingleValueExport, parseSingleValueExport } from './singleValueExport';

const csv = [
  'Serial;Timestamp;Time;Value',
  'AC4GOU;1790590934657;2026-09-28T11:22:14.657+0100;320',
  'AC4GOU;1790590920657;2026-09-28T11:22:00.657+0100;30',
  'AC4GOU;1790590920657;bad;',
  '',
].join('\n');

describe('single-value export', () => {
  it('recognises the header', () => {
    expect(isSingleValueExport(csv)).toBe(true);
    expect(isSingleValueExport('Timestamp,Glucose')).toBe(false);
  });

  it('splits insulin units from glucose and converts mg/dL', () => {
    const r = parseSingleValueExport(csv, 'bolus', 'Pen');
    expect(r).toMatchObject({ glucoseCount: 1, insulinCount: 1, skippedRows: 1 });
    const glucose = r.entries.find((e) => e.glucoseMmol !== undefined)!;
    expect(glucose.glucoseMmol).toBeCloseTo(17.8, 1);
    expect(glucose.timestamp).toBe(new Date(1790590934657).toISOString());
    expect(r.entries.find((e) => e.bolusUnits)!.bolusUnits).toBe(30);
  });

  it('records basal when chosen', () => {
    const r = parseSingleValueExport(csv, 'basal', 'Pen');
    const dose = r.entries.find((e) => e.basalUnits)!;
    expect(dose.basalUnits).toBe(30);
    expect(dose.bolusUnits).toBeUndefined();
  });
});

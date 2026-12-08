import { describe, expect, it } from 'vitest';
import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import {
  calculateClinicalMetrics,
  getGlucoseClassification,
  mgDlToMmol,
  mmolToMgDl,
  setDisplayLocale,
  validateNhsNumber,
} from './ukClinical';
import { parseFlexibleTimestamp } from './csvImporter';
import { parseIeee11073Sfloat, parseSerialMeterLines } from './meterProtocols';

const profile = {
  targetLowMmol: 3.9,
  targetHighMmol: 10,
} as PatientProfile;

function reading(i: number, glucoseMmol: number): DiabetesEntry {
  return {
    id: `g${i}`,
    timestamp: new Date(Date.UTC(2026, 5, 1, 8, i)).toISOString(),
    glucoseMmol,
    mealContext: 'general',
    source: 'manual',
  };
}

describe('unit conversion', () => {
  it('converts mg/dL to mmol/L and back', () => {
    expect(mgDlToMmol(180)).toBe(10);
    expect(mmolToMgDl(5.5)).toBe(99);
  });
});

describe('validateNhsNumber', () => {
  it('accepts a valid number, with or without spaces', () => {
    expect(validateNhsNumber('943 476 5919').valid).toBe(true);
    expect(validateNhsNumber('9434765919').valid).toBe(true);
  });

  it('rejects a bad checksum', () => {
    expect(validateNhsNumber('9434765918')).toEqual({ valid: false, reason: 'Checksum mismatch' });
  });

  it('rejects the wrong length', () => {
    expect(validateNhsNumber('12345').valid).toBe(false);
  });

  it('rejects numbers whose check digit works out as 10', () => {
    // first 9 digits 000000006 -> weighted sum 12 -> 11 - (12 % 11) = 10 -> always invalid
    expect(validateNhsNumber('0000000060')).toEqual({ valid: false, reason: 'Invalid check digit' });
  });
});

describe('getGlucoseClassification', () => {
  it.each([
    [2.9, 'very_low'],
    [3.0, 'low'],
    [3.8, 'low'],
    [3.9, 'in_range'],
    [10.0, 'in_range'],
    [10.1, 'high'],
    [13.9, 'high'],
    [14.0, 'very_high'],
  ])('classifies %s mmol/L as %s', (mmol, tone) => {
    expect(getGlucoseClassification(mmol, profile).tone).toBe(tone);
  });
});

describe('calculateClinicalMetrics', () => {
  it('handles an empty log', () => {
    const m = calculateClinicalMetrics([], profile, 'all');
    expect(m.totalGlucoseReadings).toBe(0);
    expect(m.meanMmol).toBeNull();
    expect(m.gmiDcctPercent).toBeNull();
    expect(m.tir.inRangePct).toBe(0);
  });

  it('calculates mean, GMI and time in range', () => {
    // 2 very low, 2 low, 4 in range, 1 high, 1 very high
    const values = [2.5, 2.8, 3.5, 3.8, 5, 6, 7, 8, 12, 15];
    const m = calculateClinicalMetrics(values.map((v, i) => reading(i, v)), profile, 'all');
    expect(m.totalGlucoseReadings).toBe(10);
    expect(m.meanMmol).toBe(6.6);
    expect(m.tir).toMatchObject({
      veryLowCount: 2,
      lowCount: 2,
      inRangeCount: 4,
      highCount: 1,
      veryHighCount: 1,
      inRangePct: 40,
    });
    // GMI(%) = 3.31 + 0.02392 * mean mg/dL; mean 6.6 mmol/L ~ 118.9 mg/dL -> 6.15
    expect(m.gmiDcctPercent).toBeCloseTo(6.2, 1);
  });

  it('puts boundary values in the correct TIR bucket', () => {
    const values = [3.0, 3.9, 10.0, 13.9];
    const m = calculateClinicalMetrics(values.map((v, i) => reading(i, v)), profile, 'all');
    expect(m.tir).toMatchObject({
      veryLowCount: 0,
      lowCount: 1, // 3.0
      inRangeCount: 2, // 3.9 and 10.0
      highCount: 1, // 13.9
      veryHighCount: 0,
    });
  });

  it('gives zero variability for constant readings', () => {
    const m = calculateClinicalMetrics([6, 6, 6, 6].map((v, i) => reading(i, v)), profile, 'all');
    expect(m.sdMmol).toBe(0);
    expect(m.cvPercent).toBe(0);
  });

  it('ignores entries without glucose', () => {
    const insulinOnly: DiabetesEntry = {
      id: 'x',
      timestamp: '2026-06-01T09:00:00Z',
      bolusUnits: 4,
      mealContext: 'general',
      source: 'manual',
    };
    const m = calculateClinicalMetrics([reading(0, 6), insulinOnly], profile, 'all');
    expect(m.totalGlucoseReadings).toBe(1);
  });
});

describe('parseFlexibleTimestamp', () => {
  it('reads ISO dates', () => {
    const d = parseFlexibleTimestamp('2026-12-06 08:15', undefined, undefined);
    expect(d).not.toBeNull();
    expect([d!.getFullYear(), d!.getMonth(), d!.getDate(), d!.getHours(), d!.getMinutes()]).toEqual([
      2026, 11, 6, 8, 15,
    ]);
  });

  it('reads ambiguous dates in the system order', () => {
    setDisplayLocale('en-GB');
    const uk = parseFlexibleTimestamp('03/04/2026 07:30', undefined, undefined);
    expect([uk!.getMonth(), uk!.getDate()]).toEqual([3, 3]); // 3 April

    setDisplayLocale('en-US');
    const us = parseFlexibleTimestamp('03/04/2026 07:30', undefined, undefined);
    expect([us!.getMonth(), us!.getDate()]).toEqual([2, 4]); // 4 March
    setDisplayLocale();
  });

  it('disambiguates when one part is clearly a day', () => {
    const d = parseFlexibleTimestamp('04/13/2026 07:30', undefined, undefined);
    expect([d!.getMonth(), d!.getDate()]).toEqual([3, 13]);
  });

  it('returns null for empty input', () => {
    expect(parseFlexibleTimestamp('', undefined, undefined)).toBeNull();
  });
});

describe('parseIeee11073Sfloat', () => {
  it('decodes a normal value', () => {
    // exponent -1 (0xF), mantissa 64 -> 6.4
    expect(parseIeee11073Sfloat(0xf040)).toBeCloseTo(6.4);
  });

  it('returns null for the special NaN / infinity values', () => {
    for (const v of [0x07ff, 0x0800, 0x07fe, 0x0802]) {
      expect(parseIeee11073Sfloat(v)).toBeNull();
    }
  });
});

describe('parseSerialMeterLines', () => {
  it('parses ISO lines in mmol/L', () => {
    const [e] = parseSerialMeterLines('2026-12-06 08:15, 6.4, mmol/L', 'Meter');
    expect(e.glucoseMmol).toBe(6.4);
    expect(e.source).toBe('usb_meter');
  });

  it('converts mg/dL, including when the unit is missing and the value is large', () => {
    const [a, b] = parseSerialMeterLines(
      '2026-12-06 08:15, 115, mg/dL\n06/12/2026,09:00,180',
      'Meter'
    );
    expect(a.glucoseMmol).toBeCloseTo(115 / 18.0182, 6);
    expect(b.glucoseMmol).toBeCloseTo(180 / 18.0182, 6);
    // Kept at full precision, so it converts back to exactly the number the meter showed.
    expect(Math.round((a.glucoseMmol ?? 0) * 18.0182)).toBe(115);
  });

  it('skips lines it cannot parse', () => {
    expect(parseSerialMeterLines('garbage\n\n', 'Meter')).toEqual([]);
  });
});

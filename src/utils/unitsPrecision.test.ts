import { afterEach, describe, expect, it } from 'vitest';
import { entryFingerprint } from './entryFingerprint';
import { mgDlToMmol } from './ukClinical';
import { formatGlucose, mgDlToMmolExact, parseGlucoseInput, resetUnitPrefs, setUnitPrefs } from './units';
import type { DiabetesEntry } from '../types/diabetes';

afterEach(() => resetUnitPrefs());

describe('glucose units', () => {
  it('refuses a number from the other unit instead of guessing', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    expect(parseGlucoseInput('6.5')).toHaveProperty('error');
    setUnitPrefs({ glucose: 'mmol/L' });
    expect(parseGlucoseInput('180')).toHaveProperty('error');
    expect(parseGlucoseInput('6,5')).toEqual({ mmol: 6.5 });
  });

  it('shows the clinical thresholds as the familiar mg/dL numbers', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    expect([3.0, 3.9, 10.0, 13.9].map((v) => formatGlucose(v))).toEqual(['54', '70', '180', '250']);
  });
});

describe('full-precision import', () => {
  it('returns the number the meter showed for every whole mg/dL reading', () => {
    for (let mg = 20; mg <= 600; mg++) {
      expect(Math.round(mgDlToMmolExact(mg) * 18.0182)).toBe(mg);
    }
  });

  it('still matches a reading that was stored rounded by an older version', () => {
    const base = { id: 'a', timestamp: '2026-12-01T08:15:00.000Z', source: 'usb_meter' } as DiabetesEntry;
    const old = { ...base, glucoseMmol: mgDlToMmol(100) };
    const fresh = { ...base, id: 'b', glucoseMmol: mgDlToMmolExact(100) };
    expect(entryFingerprint(fresh)).toBe(entryFingerprint(old));
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { calculateBolusSuggestion } from './personalTools';
import { entryFingerprint } from './entryFingerprint';
import { mgDlToMmol } from './ukClinical';
import { mgDlToMmolExact, formatGlucose, formatSensitivity, parseGlucoseInput, resetUnitPrefs, setUnitPrefs } from './units';
import type { DiabetesEntry } from '../types/diabetes';

afterEach(() => resetUnitPrefs());

function dose(bgMmol: number, isfMmol: number, targetMmol: number) {
  return calculateBolusSuggestion({
    currentBgMmol: bgMmol,
    carbsGrams: 40,
    icrGramsPerUnit: 10,
    isfMmolPerUnit: isfMmol,
    targetBgMmol: targetMmol,
    activeIobUnits: 0,
    activityReductionPct: 0,
  });
}

describe('units never change a dose', () => {
  it('gives the same dose for the same reading typed in mg/dL or mmol/L', () => {
    for (let mgdl = 40; mgdl <= 500; mgdl += 5) {
      setUnitPrefs({ glucose: 'mg/dL' });
      const typedMg = parseGlucoseInput(String(mgdl));
      const isfMg = parseGlucoseInput('45'); // 45 mg/dL per unit, read like a glucose value
      const targetMg = parseGlucoseInput('100');
      expect('mmol' in typedMg && 'mmol' in isfMg && 'mmol' in targetMg).toBe(true);
      if (!('mmol' in typedMg) || !('mmol' in isfMg) || !('mmol' in targetMg)) return;
      const fromMg = dose(typedMg.mmol, isfMg.mmol, targetMg.mmol);

      setUnitPrefs({ glucose: 'mmol/L' });
      const fromMmol = dose(mgdl / 18.0182, 45 / 18.0182, 100 / 18.0182);
      expect(fromMg.suggestedRoundedUnits).toBe(fromMmol.suggestedRoundedUnits);
      expect(fromMg.correctionBolusUnits).toBeCloseTo(fromMmol.correctionBolusUnits, 6);
    }
  });

  it('keeps a correction factor typed in mg/dL exactly as typed', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    const parsed = parseGlucoseInput('45');
    if (!('mmol' in parsed)) throw new Error('expected a value');
    expect(formatSensitivity(parsed.mmol)).toBe('45');
    // A rounded 2.5 mmol/L would have become 45.05 mg/dL and shifted every correction slightly.
    expect(Math.round(parsed.mmol * 18.0182)).toBe(45);
  });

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

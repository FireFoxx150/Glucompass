import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setDisplayLocale } from './ukClinical';
import {
  formatGlucose,
  formatGlucoseRange,
  formatHba1c,
  formatSensitivity,
  formatWeight,
  fromDisplayGlucose,
  mgDlToMmolExact,
  parseGlucoseInput,
  resetUnitPrefs,
  setUnitPrefs,
  suggestUnitsForRegion,
  toDisplayGlucose,
} from './units';

beforeEach(() => {
  setDisplayLocale('en-GB');
  resetUnitPrefs();
});
afterEach(() => {
  setDisplayLocale();
  resetUnitPrefs();
});

describe('glucose', () => {
  it('shows mmol/L with one decimal by default', () => {
    expect(formatGlucose(6.7)).toBe('6.7');
    expect(formatGlucose(6.7, true)).toBe('6.7 mmol/L');
  });

  it('shows mg/dL as whole numbers', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    expect(formatGlucose(6.7)).toBe('121');
    expect(formatGlucose(6.7, true)).toBe('121 mg/dL');
  });

  it('shows the standard thresholds as the familiar mg/dL numbers', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    expect([3.0, 3.9, 10.0, 13.9].map(toDisplayGlucose)).toEqual([54, 70, 180, 250]);
    expect(formatGlucoseRange(3.9, 10)).toBe('70–180');
  });

  it('round-trips every whole mg/dL reading without drifting', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    for (let mg = 20; mg <= 600; mg++) {
      expect(toDisplayGlucose(fromDisplayGlucose(mg))).toBe(mg);
    }
  });

  it('keeps full precision, so neighbouring mg/dL readings stay different', () => {
    expect(mgDlToMmolExact(108)).not.toBe(mgDlToMmolExact(109));
    setUnitPrefs({ glucose: 'mg/dL' });
    expect(toDisplayGlucose(mgDlToMmolExact(108))).toBe(108);
    expect(toDisplayGlucose(mgDlToMmolExact(109))).toBe(109);
  });

  it('follows the system decimal separator', () => {
    setDisplayLocale('de-DE');
    expect(formatGlucose(6.7)).toBe('6,7');
  });
});

describe('typed glucose', () => {
  it('reads mmol/L, accepting a decimal comma', () => {
    expect(parseGlucoseInput('6.7')).toEqual({ mmol: 6.7 });
    expect(parseGlucoseInput('6,7')).toEqual({ mmol: 6.7 });
  });

  it('reads mg/dL and returns an unrounded mmol/L', () => {
    setUnitPrefs({ glucose: 'mg/dL' });
    const r = parseGlucoseInput('120') as { mmol: number };
    expect(r.mmol).toBeCloseTo(6.6597, 3);
  });

  it('rejects a value that belongs to the other unit', () => {
    const inMmol = parseGlucoseInput('120');
    expect(inMmol).toHaveProperty('error');
    expect((inMmol as { error: string }).error).toMatch(/mg\/dL/);
    setUnitPrefs({ glucose: 'mg/dL' });
    expect(parseGlucoseInput('6.7')).toHaveProperty('error');
  });

  it('rejects blanks and text', () => {
    expect(parseGlucoseInput('')).toHaveProperty('error');
    expect(parseGlucoseInput('abc')).toHaveProperty('error');
  });
});

describe('correction factor', () => {
  it('converts per-unit sensitivity', () => {
    expect(formatSensitivity(2.5)).toBe('2.5');
    setUnitPrefs({ glucose: 'mg/dL' });
    expect(formatSensitivity(2.5)).toBe('45');
  });
});

describe('HbA1c and weight', () => {
  it('shows either HbA1c unit', () => {
    expect(formatHba1c(51, 6.8, true)).toBe('51 mmol/mol');
    setUnitPrefs({ hba1c: '%' });
    expect(formatHba1c(51, 6.8, true)).toBe('6.8%');
    expect(formatHba1c(null, null)).toBe('—');
  });

  it('shows kg or lb', () => {
    expect(formatWeight(70, true)).toBe('70.0 kg');
    setUnitPrefs({ weight: 'lb' });
    expect(formatWeight(70, true)).toBe('154.3 lb');
  });
});

describe('suggestions', () => {
  it('suggests from the region but never decides', () => {
    expect(suggestUnitsForRegion('en-US')).toEqual({ glucose: 'mg/dL', hba1c: '%', weight: 'lb' });
    expect(suggestUnitsForRegion('en-GB')).toEqual({ glucose: 'mmol/L', hba1c: 'mmol/mol', weight: 'kg' });
    expect(suggestUnitsForRegion(undefined).glucose).toBe('mmol/L');
  });
});

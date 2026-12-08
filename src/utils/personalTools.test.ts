import { describe, expect, it } from 'vitest';
import type { DiabetesEntry } from '../types/diabetes';
import {
  calculateActiveIob,
  calculateBolusSuggestion,
  MAX_BOLUS_DEFAULT_UNITS,
  type BolusCalculationInput,
} from './personalTools';

const NOW = new Date('2026-06-01T12:00:00Z');

function bolusAt(minutesAgo: number, units: number, id = `b${minutesAgo}`): DiabetesEntry {
  return {
    id,
    timestamp: new Date(NOW.getTime() - minutesAgo * 60000).toISOString(),
    bolusUnits: units,
    mealContext: 'general',
    source: 'manual',
  };
}

describe('calculateActiveIob', () => {
  it('is zero with no entries', () => {
    expect(calculateActiveIob([], 4, NOW).totalIobUnits).toBe(0);
  });

  it('counts a just-delivered bolus in full', () => {
    expect(calculateActiveIob([bolusAt(0, 4)], 4, NOW).totalIobUnits).toBe(4);
  });

  it('drops a bolus once the DIA has elapsed', () => {
    expect(calculateActiveIob([bolusAt(240, 4)], 4, NOW).totalIobUnits).toBe(0);
    expect(calculateActiveIob([bolusAt(300, 4)], 4, NOW).contributions).toHaveLength(0);
  });

  it('ignores boluses dated in the future', () => {
    expect(calculateActiveIob([bolusAt(-30, 4)], 4, NOW).totalIobUnits).toBe(0);
  });

  it('decays slowly at first (rapid insulin has not peaked yet)', () => {
    // Linear decay would leave 87.5% at 30 min of a 4 h DIA; a realistic curve leaves >90%.
    const remaining = calculateActiveIob([bolusAt(30, 10)], 4, NOW).totalIobUnits;
    expect(remaining).toBeGreaterThan(9);
    expect(remaining).toBeLessThan(10);
  });

  it('follows the bilinear curve at the midpoint of a 4 h DIA', () => {
    // peak 75 min, DIA 240 min: IOB(120) = (240-120)^2 / (240 * (240-75)) = 0.3636
    expect(calculateActiveIob([bolusAt(120, 10)], 4, NOW).totalIobUnits).toBeCloseTo(3.6, 1);
  });

  it('never increases as time passes', () => {
    let previous = Infinity;
    for (let m = 0; m < 240; m += 10) {
      const iob = calculateActiveIob([bolusAt(m, 10)], 4, NOW).totalIobUnits;
      expect(iob).toBeLessThanOrEqual(previous);
      previous = iob;
    }
  });

  it('sums multiple boluses', () => {
    const iob = calculateActiveIob([bolusAt(0, 2, 'a'), bolusAt(0, 3, 'b')], 4, NOW);
    expect(iob.totalIobUnits).toBe(5);
    expect(iob.contributions).toHaveLength(2);
  });

  it('clamps DIA to 2..8 hours', () => {
    expect(calculateActiveIob([], 0.5, NOW).diaHours).toBe(2);
    expect(calculateActiveIob([], 20, NOW).diaHours).toBe(8);
  });

  it('ignores entries without a positive bolus', () => {
    const e: DiabetesEntry = { ...bolusAt(10, 0), bolusUnits: 0 };
    const noBolus: DiabetesEntry = { ...bolusAt(10, 1), bolusUnits: undefined };
    expect(calculateActiveIob([e, noBolus], 4, NOW).totalIobUnits).toBe(0);
  });
});

const base: BolusCalculationInput = {
  carbsGrams: 0,
  icrGramsPerUnit: 10,
  isfMmolPerUnit: 2,
  targetBgMmol: 6,
  activeIobUnits: 0,
  activityReductionPct: 0,
};

describe('calculateBolusSuggestion', () => {
  it('calculates a meal bolus from carbs and ICR', () => {
    const r = calculateBolusSuggestion({ ...base, carbsGrams: 50 });
    expect(r.mealBolusUnits).toBe(5);
    expect(r.suggestedRoundedUnits).toBe(5);
  });

  it('adds a correction when glucose is above target', () => {
    const r = calculateBolusSuggestion({ ...base, currentBgMmol: 10 });
    expect(r.correctionBolusUnits).toBe(2);
    expect(r.suggestedRoundedUnits).toBe(2);
  });

  it('subtracts IOB and never goes negative', () => {
    expect(
      calculateBolusSuggestion({ ...base, carbsGrams: 50, activeIobUnits: 2 }).suggestedRoundedUnits
    ).toBe(3);
    expect(
      calculateBolusSuggestion({ ...base, carbsGrams: 20, activeIobUnits: 9 }).suggestedRoundedUnits
    ).toBe(0);
  });

  it('applies the activity reduction, capped at 75%', () => {
    expect(
      calculateBolusSuggestion({ ...base, carbsGrams: 40, activityReductionPct: 50 })
        .suggestedRoundedUnits
    ).toBe(2);
    expect(
      calculateBolusSuggestion({ ...base, carbsGrams: 40, activityReductionPct: 100 })
        .suggestedRoundedUnits
    ).toBe(1);
  });

  it('rounds to the nearest half unit', () => {
    expect(calculateBolusSuggestion({ ...base, carbsGrams: 38 }).suggestedRoundedUnits).toBe(4);
    expect(calculateBolusSuggestion({ ...base, carbsGrams: 36 }).suggestedRoundedUnits).toBe(3.5);
  });

  it('suggests no insulin and warns when glucose is below 3.9, even with carbs', () => {
    const r = calculateBolusSuggestion({ ...base, currentBgMmol: 3.5, carbsGrams: 60 });
    expect(r.suggestedRoundedUnits).toBe(0);
    expect(r.warning).toMatch(/3[.,]9/);
  });

  it('still suggests insulin at exactly 3.9', () => {
    const r = calculateBolusSuggestion({ ...base, currentBgMmol: 3.9, carbsGrams: 60 });
    expect(r.suggestedRoundedUnits).toBeGreaterThan(0);
  });

  it('caps the suggestion at the maximum single bolus and warns', () => {
    const r = calculateBolusSuggestion({ ...base, carbsGrams: 500 });
    expect(r.suggestedRoundedUnits).toBe(MAX_BOLUS_DEFAULT_UNITS);
    expect(r.warning).toMatch(/maximum/i);
  });

  it('honours a custom maximum', () => {
    const r = calculateBolusSuggestion({ ...base, carbsGrams: 100, maxBolusUnits: 6 });
    expect(r.suggestedRoundedUnits).toBe(6);
  });

  it.each([undefined, 0, -5, NaN, Infinity])('refuses to dose with unset or invalid ICR %s', (icr) => {
    const r = calculateBolusSuggestion({ ...base, carbsGrams: 50, icrGramsPerUnit: icr });
    expect(r.suggestedRoundedUnits).toBe(0);
    expect(r.warning).toBeDefined();
  });

  it.each([undefined, 0, -1, NaN])('refuses to dose with unset or invalid ISF %s', (isf) => {
    const r = calculateBolusSuggestion({ ...base, currentBgMmol: 12, isfMmolPerUnit: isf });
    expect(r.suggestedRoundedUnits).toBe(0);
    expect(r.warning).toBeDefined();
  });

  it('treats negative or NaN carbs as zero', () => {
    expect(calculateBolusSuggestion({ ...base, carbsGrams: -30 }).suggestedRoundedUnits).toBe(0);
    expect(calculateBolusSuggestion({ ...base, carbsGrams: NaN }).suggestedRoundedUnits).toBe(0);
  });

  it('ignores a NaN glucose reading rather than propagating it', () => {
    const r = calculateBolusSuggestion({ ...base, carbsGrams: 50, currentBgMmol: NaN });
    expect(r.suggestedRoundedUnits).toBe(5);
  });
});

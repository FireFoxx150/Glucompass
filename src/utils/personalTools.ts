import type { DiabetesEntry, PatientProfile, SavedMeal } from '../types/diabetes';
import { formatGlucose, formatGlucoseRange } from './units';
import { HYPO_LEVEL_1_MMOL } from './glucoseThresholds';

export const DEFAULT_SAVED_MEALS: SavedMeal[] = [
  {
    id: 'meal-porridge',
    name: 'Porridge with Semi-Skimmed Milk & Berries',
    category: 'Breakfast',
    carbsGrams: 45,
    fatGrams: 5,
    proteinGrams: 11,
    defaultContext: 'pre_meal',
    notes: '40g oats + 200ml milk',
  },
  {
    id: 'meal-toast-eggs',
    name: '2 Slices Wholemeal Toast & Poached Eggs',
    category: 'Breakfast',
    carbsGrams: 32,
    fatGrams: 12,
    proteinGrams: 18,
    defaultContext: 'pre_meal',
  },
  {
    id: 'meal-sandwich-crisps',
    name: 'UK Meal Deal Sandwich & Walkers Crisps',
    category: 'Lunch',
    carbsGrams: 58,
    fatGrams: 16,
    proteinGrams: 20,
    defaultContext: 'pre_meal',
  },
  {
    id: 'meal-jacket-potato',
    name: 'Jacket Potato with Baked Beans & Cheddar',
    category: 'Lunch',
    carbsGrams: 68,
    fatGrams: 14,
    proteinGrams: 22,
    defaultContext: 'pre_meal',
  },
  {
    id: 'meal-salmon-rice',
    name: 'Grilled Salmon, Basmati Rice & Greens',
    category: 'Dinner',
    carbsGrams: 55,
    fatGrams: 15,
    proteinGrams: 32,
    defaultContext: 'pre_meal',
  },
  {
    id: 'meal-hypo-dextro',
    name: '4 Dextro Energy Tablets / 150ml Lucozade',
    category: 'Hypo Treatment',
    carbsGrams: 15,
    fatGrams: 0,
    proteinGrams: 0,
    defaultContext: 'general',
    notes: '15g fast-acting hypo rescue',
  },
];

export interface IobContribution {
  id: string;
  timestamp: string;
  minutesAgo: number;
  originalUnits: number;
  remainingUnits: number;
}

export interface IobSummary {
  totalIobUnits: number;
  diaHours: number;
  contributions: IobContribution[];
}

/** Time of peak rapid-acting insulin activity, in minutes (capped at half the DIA). */
const IOB_PEAK_MINS = 75;

/**
 * Fraction of a bolus still active `t` minutes after delivery, for a DIA of `dia` minutes.
 * Bilinear model: insulin activity rises linearly to a peak, then falls linearly to zero at the DIA,
 * so IOB falls slowly at first, fastest around the peak, then tails off.
 */
function fractionRemaining(t: number, dia: number): number {
  const peak = Math.min(IOB_PEAK_MINS, dia / 2);
  const absorbed =
    t <= peak ? (t * t) / (peak * dia) : 1 - ((dia - t) * (dia - t)) / (dia * (dia - peak));
  return Math.max(0, Math.min(1, 1 - absorbed));
}

/**
 * Calculates active Insulin-on-Board (IOB) from rapid bolus doses logged within the DIA window.
 * Uses a bilinear activity curve peaking at 75 min (see fractionRemaining).
 */
export function calculateActiveIob(
  entries: DiabetesEntry[],
  diaHours = 4.0,
  referenceTime = new Date()
): IobSummary {
  const safeDia = Math.max(2, Math.min(8, Number.isFinite(diaHours) ? diaHours : 4));
  const diaMins = safeDia * 60;
  const nowMs = referenceTime.getTime();
  const contributions: IobContribution[] = [];

  for (const e of entries) {
    if (typeof e.bolusUnits !== 'number' || !(e.bolusUnits > 0)) continue;
    const tMs = new Date(e.timestamp).getTime();
    const elapsedMins = (nowMs - tMs) / 60000;
    if (!(elapsedMins >= 0) || elapsedMins >= diaMins) continue;

    const remainingUnits =
      Math.round(e.bolusUnits * fractionRemaining(elapsedMins, diaMins) * 100) / 100;
    if (remainingUnits > 0.05) {
      contributions.push({
        id: e.id,
        timestamp: e.timestamp,
        minutesAgo: Math.round(elapsedMins),
        originalUnits: e.bolusUnits,
        remainingUnits,
      });
    }
  }

  contributions.sort((a, b) => a.minutesAgo - b.minutesAgo);
  const totalIobUnits =
    Math.round(contributions.reduce((s, c) => s + c.remainingUnits, 0) * 10) / 10;

  return {
    totalIobUnits,
    diaHours: safeDia,
    contributions,
  };
}

export interface BolusCalculationInput {
  currentBgMmol?: number;
  carbsGrams: number;
  /** Carbs (g) covered by 1 U. Unset until the patient or clinician enters it: no dose is suggested without it. */
  icrGramsPerUnit?: number;
  /** Glucose drop (mmol/L) per 1 U. Unset until entered: no dose is suggested without it. */
  isfMmolPerUnit?: number;
  targetBgMmol: number;
  activeIobUnits: number;
  activityReductionPct: number;
  /** Upper limit for a single suggested bolus. Defaults to MAX_BOLUS_DEFAULT_UNITS. */
  maxBolusUnits?: number;
}

/** Shown beside every dose suggestion. */
export const BOLUS_DISCLAIMER =
  'Guide only, not a medical device. Check every dose against your clinician\'s advice before injecting.';

/** Default ceiling for a single suggested bolus (units). */
export const MAX_BOLUS_DEFAULT_UNITS = 15;

export interface BolusCalculationResult {
  mealBolusUnits: number;
  correctionBolusUnits: number;
  grossTotalUnits: number;
  iobSubtractedUnits: number;
  afterIobUnits: number;
  activityReductionUnits: number;
  suggestedRoundedUnits: number;
  warning?: string;
}

export function calculateBolusSuggestion(
  input: BolusCalculationInput
): BolusCalculationResult {
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const noDose = (warning: string): BolusCalculationResult => ({
    mealBolusUnits: 0,
    correctionBolusUnits: 0,
    grossTotalUnits: 0,
    iobSubtractedUnits: 0,
    afterIobUnits: 0,
    activityReductionUnits: 0,
    suggestedRoundedUnits: 0,
    warning,
  });

  // Never guess at a dose from missing or unusable settings.
  const icr = input.icrGramsPerUnit;
  const isf = input.isfMmolPerUnit;
  if (typeof icr !== 'number' || !Number.isFinite(icr) || icr <= 0) {
    return noDose('Set your carbohydrate ratio (ICR) in your therapy ratios before using the calculator.');
  }
  if (typeof isf !== 'number' || !Number.isFinite(isf) || isf <= 0) {
    return noDose('Set your insulin sensitivity factor (ISF) in your therapy ratios before using the calculator.');
  }

  const safeIcr = Math.max(1, icr);
  const safeIsf = Math.max(0.2, isf);
  const carbs = Number.isFinite(input.carbsGrams) ? Math.max(0, input.carbsGrams) : 0;
  const bg =
    input.currentBgMmol !== undefined && Number.isFinite(input.currentBgMmol)
      ? input.currentBgMmol
      : undefined;
  const maxBolus =
    input.maxBolusUnits !== undefined && Number.isFinite(input.maxBolusUnits) && input.maxBolusUnits > 0
      ? input.maxBolusUnits
      : MAX_BOLUS_DEFAULT_UNITS;

  const mealBolusUnits = carbs > 0 ? carbs / safeIcr : 0;
  const correctionBolusUnits = bg !== undefined ? (bg - input.targetBgMmol) / safeIsf : 0;

  const grossTotalUnits = mealBolusUnits + correctionBolusUnits;
  const iobUnits = Number.isFinite(input.activeIobUnits) ? Math.max(0, input.activeIobUnits) : 0;
  const afterIobUnits = Math.max(0, grossTotalUnits - iobUnits);
  const iobSubtractedUnits = Math.max(0, grossTotalUnits - afterIobUnits);
  const reductionFactor =
    Math.max(0, Math.min(75, Number.isFinite(input.activityReductionPct) ? input.activityReductionPct : 0)) /
    100;
  const activityReductionUnits = afterIobUnits * reductionFactor;
  const finalRaw = Math.max(0, afterIobUnits - activityReductionUnits);

  let suggestedRoundedUnits = Math.round(finalRaw * 2) / 2;
  let warning: string | undefined;

  if (bg !== undefined && bg < HYPO_LEVEL_1_MMOL) {
    // Treat the hypo first; do not suggest any insulin.
    suggestedRoundedUnits = 0;
    warning = `Current blood glucose is below ${formatGlucose(HYPO_LEVEL_1_MMOL, true)}. Treat hypoglycaemia with fast-acting carbs and re-test; no bolus is suggested.`;
  } else if (suggestedRoundedUnits > maxBolus) {
    suggestedRoundedUnits = maxBolus;
    warning = `Suggested dose limited to the maximum single bolus of ${maxBolus} units. Check your carbs and settings before injecting.`;
  } else if (bg !== undefined && bg < 5.0 && correctionBolusUnits < 0) {
    warning = 'Negative correction applied because current glucose is below target.';
  }

  return {
    mealBolusUnits: round2(mealBolusUnits),
    correctionBolusUnits: round2(correctionBolusUnits),
    grossTotalUnits: round2(grossTotalUnits),
    iobSubtractedUnits: round2(iobSubtractedUnits),
    afterIobUnits: round2(afterIobUnits),
    activityReductionUnits: round2(activityReductionUnits),
    suggestedRoundedUnits,
    warning,
  };
}

export interface BasalTitrationDay {
  dateKey: string;
  ukDate: string;
  basalUnits: number | null;
  fastingBgMmol: number | null;
  nocturnalHypos: number;
}

export interface BasalTitrationSummary {
  days: BasalTitrationDay[];
  threeDayFastingMean: number | null;
  sevenDayFastingMean: number | null;
  meanBasalUnits: number | null;
  nocturnalHypoCount: number;
  statusText: string;
}

export function buildBasalTitrationSummary(
  entries: DiabetesEntry[],
  profile: PatientProfile
): BasalTitrationSummary {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const latest = sorted.length ? new Date(sorted[sorted.length - 1].timestamp) : new Date();

  const days: BasalTitrationDay[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(latest.getTime() - offset * 86400000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const dayEntries = sorted.filter((e) => e.timestamp.slice(0, 10) === dateKey);

    const basalTotal = dayEntries.reduce((sum, e) => sum + (e.basalUnits ?? 0), 0);
    const fastingEntry =
      dayEntries.find((e) => e.mealContext === 'fasting' && typeof e.glucoseMmol === 'number') ||
      dayEntries.find((e) => {
        const h = new Date(e.timestamp).getHours();
        return h >= 5 && h <= 9 && typeof e.glucoseMmol === 'number';
      });
    const nocturnalHypos = dayEntries.filter((e) => {
      const h = new Date(e.timestamp).getHours();
      return h >= 0 && h < 6 && (e.glucoseMmol ?? 99) < profile.targetLowMmol;
    }).length;

    days.push({
      dateKey,
      ukDate: `${dd}/${mm}/${yyyy}`,
      basalUnits: basalTotal > 0 ? Math.round(basalTotal * 10) / 10 : null,
      fastingBgMmol: fastingEntry?.glucoseMmol ?? null,
      nocturnalHypos,
    });
  }

  const fastingVals7 = days
    .map((d) => d.fastingBgMmol)
    .filter((v): v is number => v !== null);
  const fastingVals3 = days
    .slice(-3)
    .map((d) => d.fastingBgMmol)
    .filter((v): v is number => v !== null);
  const basalVals = days
    .map((d) => d.basalUnits)
    .filter((v): v is number => v !== null);

  const avg = (arr: number[]) =>
    arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null;

  const threeDayFastingMean = avg(fastingVals3);
  const sevenDayFastingMean = avg(fastingVals7);
  const meanBasalUnits = avg(basalVals);
  const nocturnalHypoCount = days.reduce((s, d) => s + d.nocturnalHypos, 0);

  let statusText = 'Log morning fasting readings and evening basal doses to evaluate basal stability.';
  if (nocturnalHypoCount > 0) {
    statusText = `${nocturnalHypoCount} nocturnal low(s) recorded (<${formatGlucose(profile.targetLowMmol, true)}). Discuss basal dose review before any increase.`;
  } else if (threeDayFastingMean !== null) {
    if (
      threeDayFastingMean >= profile.fastingTargetLow &&
      threeDayFastingMean <= profile.fastingTargetHigh
    ) {
      statusText = `3-day fasting mean (${formatGlucose(threeDayFastingMean, true)}) is within UK target (${formatGlucoseRange(profile.fastingTargetLow, profile.fastingTargetHigh, true)}).`;
    } else if (threeDayFastingMean > profile.fastingTargetHigh) {
      statusText = `3-day fasting mean (${formatGlucose(threeDayFastingMean, true)}) is above UK fasting target (${formatGlucose(profile.fastingTargetHigh, true)}).`;
    } else {
      statusText = `3-day fasting mean (${formatGlucose(threeDayFastingMean, true)}) is below UK fasting target (${formatGlucose(profile.fastingTargetLow, true)}).`;
    }
  }

  return {
    days,
    threeDayFastingMean,
    sevenDayFastingMean,
    meanBasalUnits,
    nocturnalHypoCount,
    statusText,
  };
}

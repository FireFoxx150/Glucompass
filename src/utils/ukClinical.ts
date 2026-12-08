import type { DiabetesEntry, MealContext, PatientProfile } from '../types/diabetes';
import { HYPO_LEVEL_1_MMOL, HYPO_LEVEL_2_MMOL, MARKED_HYPER_MMOL } from './glucoseThresholds';
import { formatGlucose } from './units';

export const MGDL_PER_MMOL = 18.0182;

export function mgDlToMmol(mgdl: number): number {
  return Math.round((mgdl / MGDL_PER_MMOL) * 10) / 10;
}

export function mmolToMgDl(mmol: number): number {
  return Math.round(mmol * MGDL_PER_MMOL);
}

// Dates and times follow the system's regional settings (or the locale set below).
let displayLocale: string | undefined;
let dateFormatter: Intl.DateTimeFormat | undefined;
let timeFormatter: Intl.DateTimeFormat | undefined;

/** Overrides the locale used for dates and times. Pass nothing to follow the system again. */
export function setDisplayLocale(locale?: string): void {
  displayLocale = locale;
  dateFormatter = undefined;
  timeFormatter = undefined;
}

export function getDisplayLocale(): string | undefined {
  return displayLocale;
}

function getDateFormatter(): Intl.DateTimeFormat {
  dateFormatter ??= new Intl.DateTimeFormat(displayLocale, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return dateFormatter;
}

function getTimeFormatter(): Intl.DateTimeFormat {
  timeFormatter ??= new Intl.DateTimeFormat(displayLocale, { hour: '2-digit', minute: '2-digit' });
  return timeFormatter;
}

/** A plain date like 1990-05-01 is a calendar day, not a moment in UTC, so read it as local time. */
function parseDisplayDate(iso: string): Date {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return plain ? new Date(Number(plain[1]), Number(plain[2]) - 1, Number(plain[3])) : new Date(iso);
}

export function formatDate(iso: string): string {
  const d = parseDisplayDate(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return getDateFormatter().format(d);
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return getTimeFormatter().format(d);
}

/** The order the system writes day, month and year in, for reading ambiguous dates such as 03/04/2026. */
export function dateFieldOrder(): 'dmy' | 'mdy' | 'ymd' {
  const order = getDateFormatter()
    .formatToParts(new Date(2001, 10, 22))
    .filter((p) => p.type === 'day' || p.type === 'month' || p.type === 'year')
    .map((p) => p.type[0]);
  const joined = order.join('');
  return joined === 'mdy' || joined === 'ymd' ? joined : 'dmy';
}

/** True when the system shows times with AM and PM. */
export function usesTwelveHourClock(): boolean {
  const cycle = getTimeFormatter().resolvedOptions().hourCycle;
  return cycle === 'h11' || cycle === 'h12';
}

export function formatDateTime(iso: string): string {
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

export function formatNhsNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 10);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
  return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

export function validateNhsNumber(raw: string): { valid: boolean; reason?: string } {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 10) {
    return { valid: false, reason: 'Must be 10 digits' };
  }
  const weights = [10, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * weights[i];
  }
  const remainder = sum % 11;
  let checkDigit = 11 - remainder;
  if (checkDigit === 11) checkDigit = 0;
  if (checkDigit === 10) {
    return { valid: false, reason: 'Invalid check digit' };
  }
  const actual = Number(digits[9]);
  if (actual !== checkDigit) {
    return { valid: false, reason: 'Checksum mismatch' };
  }
  return { valid: true };
}

export function getMealContextLabel(ctx: MealContext): string {
  switch (ctx) {
    case 'fasting':
      return 'Fasting';
    case 'pre_meal':
      return 'Pre-meal';
    case 'post_meal':
      return 'Post-meal';
    case 'bedtime':
      return 'Bedtime';
    case 'night':
      return 'Nocturnal';
    case 'exercise':
      return 'Exercise';
    case 'driving':
      return 'Pre-Drive (DVLA)';
    default:
      return 'General';
  }
}

export function getGlucoseClassification(
  mmol: number,
  profile: Pick<PatientProfile, 'targetLowMmol' | 'targetHighMmol'>
): {
  label: string;
  shortLabel: string;
  tone: 'very_low' | 'low' | 'in_range' | 'high' | 'very_high';
} {
  if (mmol < HYPO_LEVEL_2_MMOL) {
    return { label: `Level 2 Hypo (<${formatGlucose(HYPO_LEVEL_2_MMOL)})`, shortLabel: 'Very Low', tone: 'very_low' };
  }
  if (mmol < profile.targetLowMmol) {
    return { label: `Level 1 Hypo (<${formatGlucose(HYPO_LEVEL_1_MMOL)})`, shortLabel: 'Low', tone: 'low' };
  }
  if (mmol <= profile.targetHighMmol) {
    return { label: 'In Target Range', shortLabel: 'In Range', tone: 'in_range' };
  }
  if (mmol <= MARKED_HYPER_MMOL) {
    return { label: 'Above Target', shortLabel: 'High', tone: 'high' };
  }
  return { label: `Marked Hyper (>${formatGlucose(MARKED_HYPER_MMOL)})`, shortLabel: 'Very High', tone: 'very_high' };
}

export interface TimeOfDaySlotStat {
  slotId: string;
  label: string;
  hoursLabel: string;
  count: number;
  meanMmol: number | null;
  minMmol: number | null;
  maxMmol: number | null;
  inRangePct: number | null;
  avgBolus: number | null;
}

export interface AgpHourBucket {
  hour: number;
  count: number;
  p10: number | null;
  p25: number | null;
  median: number | null;
  p75: number | null;
  p90: number | null;
}

export interface DetectedPattern {
  id: string;
  severity: 'attention' | 'warning' | 'nominal';
  title: string;
  detail: string;
}

export interface ClinicalMetrics {
  startDateIso: string;
  endDateIso: string;
  totalEntries: number;
  totalGlucoseReadings: number;
  cgmReadingsCount: number;
  cgmActiveTimePct: number | null;
  activeDays: number;
  readingsPerDay: number;
  meanMmol: number | null;
  sdMmol: number | null;
  cvPercent: number | null;
  lbgi: number | null;
  hbgi: number | null;
  gmiDcctPercent: number | null;
  gmiIfccMmolMol: number | null;
  tir: {
    veryLowCount: number;
    lowCount: number;
    inRangeCount: number;
    highCount: number;
    veryHighCount: number;
    veryLowPct: number;
    lowPct: number;
    inRangePct: number;
    highPct: number;
    veryHighPct: number;
  };
  hypoEpisodes: DiabetesEntry[];
  insulin: {
    daysWithInsulin: number;
    meanTotalDailyDose: number | null;
    meanBolusPerDay: number | null;
    meanBasalPerDay: number | null;
    bolusSharePct: number | null;
    basalSharePct: number | null;
    totalBolusEntries: number;
    totalBasalEntries: number;
  };
  dvla: {
    totalDriveChecks: number;
    compliantChecks: number;
    belowFiveChecks: number;
    compliancePct: number | null;
  };
  vitals: {
    latestBp: { systolic: number; diastolic: number; pulse?: number; timestamp: string } | null;
    latestWeightKg: number | null;
    weightDeltaKg: number | null;
    maxKetonesMmol: number | null;
    elevatedKetoneEvents: number;
    totalActivityMinutes: number;
    oralMedEntries: number;
  };
  patterns: DetectedPattern[];
  timeOfDayStats: TimeOfDaySlotStat[];
  agpBuckets: AgpHourBucket[];
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return Math.round((sorted[lo] * (1 - weight) + sorted[hi] * weight) * 10) / 10;
}

/**
 * Kovatchev Low/High Blood Glucose Risk Index using mmol/L transformation:
 * f(BG) = 1.794 * ((ln(BG_mmol))^1.026 - 1.861)
 */
function calculateLbgiHbgi(valuesMmol: number[]): { lbgi: number | null; hbgi: number | null } {
  if (valuesMmol.length === 0) return { lbgi: null, hbgi: null };
  let sumLow = 0;
  let sumHigh = 0;
  for (const bg of valuesMmol) {
    const safeBg = Math.max(1.1, Math.min(33.3, bg));
    const f = 1.794 * (Math.pow(Math.log(safeBg), 1.026) - 1.861);
    const risk = 10 * f * f;
    if (f < 0) sumLow += risk;
    else sumHigh += risk;
  }
  return {
    lbgi: Math.round((sumLow / valuesMmol.length) * 10) / 10,
    hbgi: Math.round((sumHigh / valuesMmol.length) * 10) / 10,
  };
}

export function calculateClinicalMetrics(
  entries: DiabetesEntry[],
  profile: PatientProfile,
  windowDays: number | 'all'
): ClinicalMetrics {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const now = sorted.length > 0 ? new Date(sorted[sorted.length - 1].timestamp) : new Date();
  const cutoff =
    windowDays === 'all'
      ? new Date(0)
      : new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

  const filtered = sorted.filter((e) => new Date(e.timestamp).getTime() >= cutoff.getTime());
  const glucoseEntries = filtered.filter((e) => typeof e.glucoseMmol === 'number');
  const values = glucoseEntries.map((e) => e.glucoseMmol as number);

  const cgmEntries = glucoseEntries.filter(
    (e) => e.isCgm || e.source === 'cgm_stream'
  );
  const uniqueDays = new Set(filtered.map((e) => e.timestamp.slice(0, 10)));
  const activeDays = uniqueDays.size;

  // Estimate CGM sensor active time assuming 15-min or 5-min standard intervals
  let cgmActiveTimePct: number | null = null;
  if (cgmEntries.length > 10 && activeDays > 0) {
    const cgmDays = new Set(cgmEntries.map((e) => e.timestamp.slice(0, 10))).size;
    // Detect median interval between consecutive CGM points (5 min vs 15 min)
    const deltas: number[] = [];
    for (let i = 1; i < Math.min(cgmEntries.length, 40); i++) {
      const diffMins =
        (new Date(cgmEntries[i].timestamp).getTime() -
          new Date(cgmEntries[i - 1].timestamp).getTime()) /
        60000;
      if (diffMins > 0 && diffMins <= 30) deltas.push(diffMins);
    }
    const medianStep = deltas.length
      ? deltas.sort((a, b) => a - b)[Math.floor(deltas.length / 2)]
      : 15;
    const expectedPerDay = medianStep <= 7 ? 288 : 96;
    cgmActiveTimePct = Math.min(
      100,
      Math.round((cgmEntries.length / (cgmDays * expectedPerDay)) * 1000) / 10
    );
  }

  const meanMmol =
    values.length > 0
      ? Math.round((values.reduce((acc, v) => acc + v, 0) / values.length) * 10) / 10
      : null;

  let sdMmol: number | null = null;
  let cvPercent: number | null = null;
  if (meanMmol !== null && values.length > 1) {
    const variance =
      values.reduce((acc, v) => acc + Math.pow(v - meanMmol, 2), 0) / (values.length - 1);
    sdMmol = Math.round(Math.sqrt(variance) * 10) / 10;
    cvPercent = meanMmol > 0 ? Math.round((sdMmol / meanMmol) * 1000) / 10 : null;
  }

  const { lbgi, hbgi } = calculateLbgiHbgi(values);

  let gmiDcctPercent: number | null = null;
  let gmiIfccMmolMol: number | null = null;
  if (meanMmol !== null) {
    const meanMgDl = meanMmol * MGDL_PER_MMOL;
    const dcct = 3.31 + 0.02392 * meanMgDl;
    gmiDcctPercent = Math.round(dcct * 10) / 10;
    gmiIfccMmolMol = Math.round(10.929 * (dcct - 2.15));
  }

  let veryLowCount = 0;
  let lowCount = 0;
  let inRangeCount = 0;
  let highCount = 0;
  let veryHighCount = 0;

  for (const v of values) {
    if (v < HYPO_LEVEL_2_MMOL) veryLowCount++;
    else if (v < profile.targetLowMmol) lowCount++;
    else if (v <= profile.targetHighMmol) inRangeCount++;
    else if (v <= MARKED_HYPER_MMOL) highCount++;
    else veryHighCount++;
  }

  const totalG = values.length || 1;
  const tir = {
    veryLowCount,
    lowCount,
    inRangeCount,
    highCount,
    veryHighCount,
    veryLowPct: values.length ? Math.round((veryLowCount / totalG) * 1000) / 10 : 0,
    lowPct: values.length ? Math.round((lowCount / totalG) * 1000) / 10 : 0,
    inRangePct: values.length ? Math.round((inRangeCount / totalG) * 1000) / 10 : 0,
    highPct: values.length ? Math.round((highCount / totalG) * 1000) / 10 : 0,
    veryHighPct: values.length ? Math.round((veryHighCount / totalG) * 1000) / 10 : 0,
  };

  const hypoEpisodes = glucoseEntries
    .filter((e) => (e.glucoseMmol ?? 99) < profile.targetLowMmol)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  // Insulin aggregation per active insulin day
  const dailyInsulinMap = new Map<string, { bolus: number; basal: number }>();
  let totalBolusEntries = 0;
  let totalBasalEntries = 0;
  for (const e of filtered) {
    const hasBolus = typeof e.bolusUnits === 'number' && e.bolusUnits > 0;
    const hasBasal = typeof e.basalUnits === 'number' && e.basalUnits > 0;
    if (!hasBolus && !hasBasal) continue;
    const dayKey = e.timestamp.slice(0, 10);
    const prev = dailyInsulinMap.get(dayKey) ?? { bolus: 0, basal: 0 };
    if (hasBolus) {
      prev.bolus += e.bolusUnits!;
      totalBolusEntries++;
    }
    if (hasBasal) {
      prev.basal += e.basalUnits!;
      totalBasalEntries++;
    }
    dailyInsulinMap.set(dayKey, prev);
  }

  const daysWithInsulin = dailyInsulinMap.size;
  let meanTotalDailyDose: number | null = null;
  let meanBolusPerDay: number | null = null;
  let meanBasalPerDay: number | null = null;
  let bolusSharePct: number | null = null;
  let basalSharePct: number | null = null;

  if (daysWithInsulin > 0) {
    let sumBolus = 0;
    let sumBasal = 0;
    dailyInsulinMap.forEach((v) => {
      sumBolus += v.bolus;
      sumBasal += v.basal;
    });
    meanBolusPerDay = Math.round((sumBolus / daysWithInsulin) * 10) / 10;
    meanBasalPerDay = Math.round((sumBasal / daysWithInsulin) * 10) / 10;
    meanTotalDailyDose = Math.round((meanBolusPerDay + meanBasalPerDay) * 10) / 10;
    if (meanTotalDailyDose > 0) {
      bolusSharePct = Math.round((meanBolusPerDay / meanTotalDailyDose) * 100);
      basalSharePct = 100 - bolusSharePct;
    }
  }

  // DVLA Driving fitness checks (UK standard >= 5.0 mmol/L to drive)
  const driveEntries = glucoseEntries.filter(
    (e) => e.preDriveCheck || e.mealContext === 'driving'
  );
  const compliantChecks = driveEntries.filter((e) => (e.glucoseMmol ?? 0) >= 5.0).length;
  const belowFiveChecks = driveEntries.length - compliantChecks;
  const dvla = {
    totalDriveChecks: driveEntries.length,
    compliantChecks,
    belowFiveChecks,
    compliancePct: driveEntries.length
      ? Math.round((compliantChecks / driveEntries.length) * 100)
      : null,
  };

  // Vitals, Ketones, Activity, Oral Meds
  const bpEntries = filtered.filter(
    (e) => typeof e.bpSystolic === 'number' && typeof e.bpDiastolic === 'number'
  );
  const latestBpEntry = bpEntries.length ? bpEntries[bpEntries.length - 1] : null;
  const weightEntries = filtered.filter((e) => typeof e.weightKg === 'number');
  const latestWeightKg = weightEntries.length
    ? weightEntries[weightEntries.length - 1].weightKg!
    : null;
  const firstWeightKg = weightEntries.length > 1 ? weightEntries[0].weightKg! : null;
  const weightDeltaKg =
    latestWeightKg !== null && firstWeightKg !== null
      ? Math.round((latestWeightKg - firstWeightKg) * 10) / 10
      : null;

  const ketoneVals = filtered
    .filter((e) => typeof e.ketonesMmol === 'number')
    .map((e) => e.ketonesMmol!);
  const maxKetonesMmol = ketoneVals.length ? Math.max(...ketoneVals) : null;
  const elevatedKetoneEvents = ketoneVals.filter((k) => k >= 0.6).length;
  const totalActivityMinutes = filtered.reduce(
    (sum, e) => sum + (e.activityMinutes ?? 0),
    0
  );
  const oralMedEntries = filtered.filter((e) => Boolean(e.oralMedName)).length;

  const vitals = {
    latestBp: latestBpEntry
      ? {
          systolic: latestBpEntry.bpSystolic!,
          diastolic: latestBpEntry.bpDiastolic!,
          pulse: latestBpEntry.pulseBpm,
          timestamp: latestBpEntry.timestamp,
        }
      : null,
    latestWeightKg,
    weightDeltaKg,
    maxKetonesMmol,
    elevatedKetoneEvents,
    totalActivityMinutes,
    oralMedEntries,
  };

  // Glucompass Time-of-Day Grid (6 clinical windows)
  const slotDefs = [
    { slotId: 'night', label: 'Nocturnal', hoursLabel: '00:00–05:59', start: 0, end: 6 },
    { slotId: 'morning', label: 'Breakfast', hoursLabel: '06:00–09:59', start: 6, end: 10 },
    { slotId: 'midday', label: 'Midday / Lunch', hoursLabel: '10:00–13:59', start: 10, end: 14 },
    { slotId: 'afternoon', label: 'Afternoon', hoursLabel: '14:00–17:59', start: 14, end: 18 },
    { slotId: 'evening', label: 'Evening Meal', hoursLabel: '18:00–21:59', start: 18, end: 22 },
    { slotId: 'bedtime', label: 'Bedtime', hoursLabel: '22:00–23:59', start: 22, end: 24 },
  ];

  const timeOfDayStats: TimeOfDaySlotStat[] = slotDefs.map((slot) => {
    const slotEntries = filtered.filter((e) => {
      const h = new Date(e.timestamp).getHours();
      return h >= slot.start && h < slot.end;
    });
    const gVals = slotEntries
      .filter((e) => typeof e.glucoseMmol === 'number')
      .map((e) => e.glucoseMmol as number);
    const bolusVals = slotEntries
      .filter((e) => typeof e.bolusUnits === 'number' && e.bolusUnits > 0)
      .map((e) => e.bolusUnits as number);

    const mean = gVals.length
      ? Math.round((gVals.reduce((a, b) => a + b, 0) / gVals.length) * 10) / 10
      : null;
    const min = gVals.length ? Math.min(...gVals) : null;
    const max = gVals.length ? Math.max(...gVals) : null;
    const inRange = gVals.filter(
      (v) => v >= profile.targetLowMmol && v <= profile.targetHighMmol
    ).length;
    const inRangePct = gVals.length ? Math.round((inRange / gVals.length) * 100) : null;
    const avgBolus = bolusVals.length
      ? Math.round((bolusVals.reduce((a, b) => a + b, 0) / bolusVals.length) * 10) / 10
      : null;

    return {
      slotId: slot.slotId,
      label: slot.label,
      hoursLabel: slot.hoursLabel,
      count: gVals.length,
      meanMmol: mean,
      minMmol: min,
      maxMmol: max,
      inRangePct,
      avgBolus,
    };
  });

  // Automated Clinical Pattern Detection
  const patterns: DetectedPattern[] = [];
  const nocturnalHypos = glucoseEntries.filter((e) => {
    const h = new Date(e.timestamp).getHours();
    return h >= 0 && h < 6 && (e.glucoseMmol ?? 99) < profile.targetLowMmol;
  });
  if (nocturnalHypos.length >= 2) {
    patterns.push({
      id: 'nocturnal-hypo',
      severity: 'warning',
      title: `Nocturnal hypoglycaemia pattern (${nocturnalHypos.length} events)`,
      detail:
        `Multiple readings <${formatGlucose(HYPO_LEVEL_1_MMOL, true)} recorded between 00:00 and 05:59. Consider reviewing evening basal timing/dose with clinician.`,
    });
  }

  const postMealEntries = glucoseEntries.filter((e) => e.mealContext === 'post_meal');
  const postMealHighs = postMealEntries.filter(
    (e) => (e.glucoseMmol ?? 0) > profile.targetHighMmol
  );
  if (postMealEntries.length >= 5 && postMealHighs.length / postMealEntries.length >= 0.3) {
    patterns.push({
      id: 'post-meal-excursion',
      severity: 'attention',
      title: `Recurring post-prandial spikes (${Math.round((postMealHighs.length / postMealEntries.length) * 100)}% above target)`,
      detail:
        'Over 30% of post-meal checks exceed target range. Review pre-bolus timing (15–20 min before meals) or carb-to-insulin ratio.',
    });
  }

  if (cvPercent !== null && cvPercent > 36) {
    patterns.push({
      id: 'high-variability',
      severity: 'attention',
      title: `Elevated glycaemic variability (%CV ${cvPercent.toFixed(1)}%)`,
      detail:
        'Variability exceeds the international ≤36% stability threshold, indicating wide swings between highs and lows.',
    });
  }

  if (maxKetonesMmol !== null && maxKetonesMmol >= 0.6) {
    patterns.push({
      id: 'ketone-alert',
      severity: maxKetonesMmol >= 1.5 ? 'warning' : 'attention',
      title: `Elevated blood ketones detected (Peak ${maxKetonesMmol.toFixed(1)} mmol/L)`,
      detail:
        maxKetonesMmol >= 1.5
          ? 'Ketones ≥1.5 mmol/L indicate significant DKA risk under UK sick-day rules; ensure urgent clinical review.'
          : 'Borderline ketone reading (0.6–1.4 mmol/L) logged; monitor hydration and repeat in 2 hours.',
    });
  }

  if (belowFiveChecks > 0) {
    patterns.push({
      id: 'dvla-flag',
      severity: 'warning',
      title: `DVLA pre-drive check below ${formatGlucose(5.0, true)} (${belowFiveChecks} occurrence${belowFiveChecks > 1 ? 's' : ''})`,
      detail:
        `UK DVLA guidance requires ≥${formatGlucose(5.0, true)} before driving; treat below ${formatGlucose(4.0, true)} or take carbs if ${formatGlucose(4.0)}–${formatGlucose(4.9)} and re-test.`,
    });
  }

  if (patterns.length === 0 && glucoseEntries.length > 0) {
    patterns.push({
      id: 'stable-profile',
      severity: 'nominal',
      title: 'No adverse clinical patterns flagged',
      detail:
        'No recurring nocturnal hypoglycaemia, severe ketone alerts, or excess variability detected in this window.',
    });
  }

  // 24-hour AGP modal day buckets
  const agpBuckets: AgpHourBucket[] = Array.from({ length: 24 }, (_, hour) => {
    const hourVals = glucoseEntries
      .filter((e) => new Date(e.timestamp).getHours() === hour)
      .map((e) => e.glucoseMmol as number)
      .sort((a, b) => a - b);

    return {
      hour,
      count: hourVals.length,
      p10: percentile(hourVals, 0.1),
      p25: percentile(hourVals, 0.25),
      median: percentile(hourVals, 0.5),
      p75: percentile(hourVals, 0.75),
      p90: percentile(hourVals, 0.9),
    };
  });

  const startDateIso =
    filtered.length > 0 ? filtered[0].timestamp : cutoff.toISOString();
  const endDateIso =
    filtered.length > 0 ? filtered[filtered.length - 1].timestamp : now.toISOString();

  return {
    startDateIso,
    endDateIso,
    totalEntries: filtered.length,
    totalGlucoseReadings: glucoseEntries.length,
    cgmReadingsCount: cgmEntries.length,
    cgmActiveTimePct,
    activeDays,
    readingsPerDay: activeDays > 0 ? Math.round((glucoseEntries.length / activeDays) * 10) / 10 : 0,
    meanMmol,
    sdMmol,
    cvPercent,
    lbgi,
    hbgi,
    gmiDcctPercent,
    gmiIfccMmolMol,
    tir,
    hypoEpisodes,
    insulin: {
      daysWithInsulin,
      meanTotalDailyDose,
      meanBolusPerDay,
      meanBasalPerDay,
      bolusSharePct,
      basalSharePct,
      totalBolusEntries,
      totalBasalEntries,
    },
    dvla,
    vitals,
    patterns,
    timeOfDayStats,
    agpBuckets,
  };
}

export interface SevenDayRow {
  dateKey: string;
  ukDate: string;
  weekday: string;
  slots: Record<
    'night' | 'breakfast' | 'post_breakfast' | 'lunch' | 'post_lunch' | 'dinner' | 'bedtime',
    { bg?: number; bolus?: number; carbs?: number }
  >;
  basalTotal: number;
  tddTotal: number;
  meanBg: number | null;
}

export function buildSevenDayGrid(entries: DiabetesEntry[]): SevenDayRow[] {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const latest = sorted.length ? new Date(sorted[sorted.length - 1].timestamp) : new Date();

  const rows: SevenDayRow[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(latest.getTime() - offset * 86400000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const dayEntries = sorted.filter((e) => e.timestamp.slice(0, 10) === dateKey);

    const slots: SevenDayRow['slots'] = {
      night: {},
      breakfast: {},
      post_breakfast: {},
      lunch: {},
      post_lunch: {},
      dinner: {},
      bedtime: {},
    };

    let basalTotal = 0;
    let bolusTotal = 0;
    const bgVals: number[] = [];

    for (const e of dayEntries) {
      const hr = new Date(e.timestamp).getHours();
      let key: keyof SevenDayRow['slots'] = 'lunch';
      if (hr < 6) key = 'night';
      else if (hr < 9) key = 'breakfast';
      else if (hr < 11) key = 'post_breakfast';
      else if (hr < 14) key = 'lunch';
      else if (hr < 17) key = 'post_lunch';
      else if (hr < 21) key = 'dinner';
      else key = 'bedtime';

      if (typeof e.glucoseMmol === 'number') {
        slots[key].bg = e.glucoseMmol;
        bgVals.push(e.glucoseMmol);
      }
      if (typeof e.bolusUnits === 'number' && e.bolusUnits > 0) {
        slots[key].bolus = (slots[key].bolus ?? 0) + e.bolusUnits;
        bolusTotal += e.bolusUnits;
      }
      if (typeof e.carbsGrams === 'number' && e.carbsGrams > 0) {
        slots[key].carbs = (slots[key].carbs ?? 0) + e.carbsGrams;
      }
      if (typeof e.basalUnits === 'number' && e.basalUnits > 0) {
        basalTotal += e.basalUnits;
      }
    }

    rows.push({
      dateKey,
      ukDate: formatDate(d.toISOString()),
      weekday: d.toLocaleDateString(displayLocale, { weekday: 'short' }),
      slots,
      basalTotal: Math.round(basalTotal * 10) / 10,
      tddTotal: Math.round((basalTotal + bolusTotal) * 10) / 10,
      meanBg: bgVals.length
        ? Math.round((bgVals.reduce((a, b) => a + b, 0) / bgVals.length) * 10) / 10
        : null,
    });
  }
  return rows;
}

export interface CalendarDayCell {
  dateKey: string;
  dayNum: number;
  ukDate: string;
  readingsCount: number;
  meanMmol: number | null;
  inRangePct: number | null;
  hypoCount: number;
  tddUnits: number;
}

export function buildCalendarHeatmap(
  entries: DiabetesEntry[],
  profile: PatientProfile,
  daysCount = 35
): CalendarDayCell[] {
  const sorted = [...entries].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  const latest = sorted.length ? new Date(sorted[sorted.length - 1].timestamp) : new Date();

  const cells: CalendarDayCell[] = [];
  for (let offset = daysCount - 1; offset >= 0; offset--) {
    const d = new Date(latest.getTime() - offset * 86400000);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const dateKey = `${yyyy}-${mm}-${dd}`;
    const dayEntries = sorted.filter((e) => e.timestamp.slice(0, 10) === dateKey);
    const gVals = dayEntries
      .filter((e) => typeof e.glucoseMmol === 'number')
      .map((e) => e.glucoseMmol!);
    const inRange = gVals.filter(
      (v) => v >= profile.targetLowMmol && v <= profile.targetHighMmol
    ).length;
    const hypoCount = gVals.filter((v) => v < profile.targetLowMmol).length;
    const tddUnits =
      Math.round(
        dayEntries.reduce(
          (sum, e) => sum + (e.bolusUnits ?? 0) + (e.basalUnits ?? 0),
          0
        ) * 10
      ) / 10;

    cells.push({
      dateKey,
      dayNum: d.getDate(),
      ukDate: `${dd}/${mm}/${yyyy}`,
      readingsCount: gVals.length,
      meanMmol: gVals.length
        ? Math.round((gVals.reduce((a, b) => a + b, 0) / gVals.length) * 10) / 10
        : null,
      inRangePct: gVals.length ? Math.round((inRange / gVals.length) * 100) : null,
      hypoCount,
      tddUnits,
    });
  }
  return cells;
}

export interface DailySummaryMetrics {
  windowStartIso: string;
  windowEndIso: string;
  isLive24h: boolean;
  totalEntries: number;
  readingCount: number;
  avgGlucoseMmol: number | null;
  minGlucoseMmol: number | null;
  maxGlucoseMmol: number | null;
  timeInRangePct: number | null;
  belowRangePct: number | null;
  aboveRangePct: number | null;
  inRangeCount: number;
  lowCount: number;
  highCount: number;
  totalInsulinUnits: number;
  bolusUnits: number;
  basalUnits: number;
  totalCarbsGrams: number;
}

export function calculateDailySummary(
  entries: DiabetesEntry[],
  profile: PatientProfile,
  referenceNow = new Date()
): DailySummaryMetrics {
  const nowMs = referenceNow.getTime();
  const oneDayMs = 24 * 60 * 60 * 1000;

  // Prefer actual wall-clock last 24h; if no readings fall inside it (e.g. historical import),
  // fall back to the 24-hour window ending at the most recent logged entry.
  const wallStartMs = nowMs - oneDayMs;
  const wallEntries = entries.filter((e) => {
    const t = new Date(e.timestamp).getTime();
    return t >= wallStartMs && t <= nowMs;
  });

  let windowStartMs = wallStartMs;
  let windowEndMs = nowMs;
  let scoped = wallEntries;
  let isLive24h = true;

  if (wallEntries.length === 0 && entries.length > 0) {
    const sortedMs = entries
      .map((e) => new Date(e.timestamp).getTime())
      .filter((t) => !Number.isNaN(t))
      .sort((a, b) => b - a);
    if (sortedMs.length > 0) {
      windowEndMs = sortedMs[0];
      windowStartMs = windowEndMs - oneDayMs;
      scoped = entries.filter((e) => {
        const t = new Date(e.timestamp).getTime();
        return t >= windowStartMs && t <= windowEndMs;
      });
      isLive24h = false;
    }
  }

  const glucoseVals = scoped
    .filter((e) => typeof e.glucoseMmol === 'number')
    .map((e) => e.glucoseMmol as number);

  const readingCount = glucoseVals.length;
  const avgGlucoseMmol = readingCount
    ? Math.round((glucoseVals.reduce((s, v) => s + v, 0) / readingCount) * 10) / 10
    : null;
  const minGlucoseMmol = readingCount ? Math.min(...glucoseVals) : null;
  const maxGlucoseMmol = readingCount ? Math.max(...glucoseVals) : null;

  const lowCount = glucoseVals.filter((v) => v < profile.targetLowMmol).length;
  const highCount = glucoseVals.filter((v) => v > profile.targetHighMmol).length;
  const inRangeCount = readingCount - lowCount - highCount;

  const timeInRangePct = readingCount
    ? Math.round((inRangeCount / readingCount) * 1000) / 10
    : null;
  const belowRangePct = readingCount
    ? Math.round((lowCount / readingCount) * 1000) / 10
    : null;
  const aboveRangePct = readingCount
    ? Math.round((highCount / readingCount) * 1000) / 10
    : null;

  const bolusUnits =
    Math.round(scoped.reduce((sum, e) => sum + (e.bolusUnits ?? 0), 0) * 10) / 10;
  const basalUnits =
    Math.round(scoped.reduce((sum, e) => sum + (e.basalUnits ?? 0), 0) * 10) / 10;
  const totalInsulinUnits = Math.round((bolusUnits + basalUnits) * 10) / 10;
  const totalCarbsGrams = Math.round(
    scoped.reduce((sum, e) => sum + (e.carbsGrams ?? 0), 0)
  );

  return {
    windowStartIso: new Date(windowStartMs).toISOString(),
    windowEndIso: new Date(windowEndMs).toISOString(),
    isLive24h,
    totalEntries: scoped.length,
    readingCount,
    avgGlucoseMmol,
    minGlucoseMmol,
    maxGlucoseMmol,
    timeInRangePct,
    belowRangePct,
    aboveRangePct,
    inRangeCount,
    lowCount,
    highCount,
    totalInsulinUnits,
    bolusUnits,
    basalUnits,
    totalCarbsGrams,
  };
}


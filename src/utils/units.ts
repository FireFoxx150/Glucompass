/**
 * Display units. Everything is stored in mmol/L, kg and grams; these helpers convert at the edge,
 * so changing a unit only changes what is shown and typed, never the stored data.
 */
import { useSyncExternalStore } from 'react';
import { getDisplayLocale } from './ukClinical';

export type GlucoseUnit = 'mmol/L' | 'mg/dL';
export type Hba1cUnit = 'mmol/mol' | '%';
export type WeightUnit = 'kg' | 'lb';

export interface UnitPrefs {
  glucose: GlucoseUnit;
  hba1c: Hba1cUnit;
  weight: WeightUnit;
  /** True once the user has picked their units, so the first-run question is not asked again. */
  chosen: boolean;
}

export const MGDL_PER_MMOL_EXACT = 18.0182;
export const LB_PER_KG = 2.2046226218;

const STORAGE_KEY = 'glucompass_units_v1';
const DEFAULTS: UnitPrefs = { glucose: 'mmol/L', hba1c: 'mmol/mol', weight: 'kg', chosen: false };

function load(): UnitPrefs {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<UnitPrefs>;
    return {
      glucose: p.glucose === 'mg/dL' ? 'mg/dL' : 'mmol/L',
      hba1c: p.hba1c === '%' ? '%' : 'mmol/mol',
      weight: p.weight === 'lb' ? 'lb' : 'kg',
      chosen: p.chosen === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

let prefs: UnitPrefs = load();
const listeners = new Set<() => void>();

export function getUnitPrefs(): UnitPrefs {
  return prefs;
}

export function setUnitPrefs(next: Partial<UnitPrefs>): void {
  prefs = { ...prefs, ...next };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Unit choice still applies for this session if storage is full or blocked.
  }
  listeners.forEach((l) => l());
}

/** For tests: forget the saved choice and go back to the defaults. */
export function resetUnitPrefs(): void {
  prefs = { ...DEFAULTS };
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-renders the calling component when the units change. */
export function useUnitPrefs(): UnitPrefs {
  return useSyncExternalStore(subscribe, getUnitPrefs, getUnitPrefs);
}

/** A starting suggestion from the system's region. It is only ever a suggestion the user confirms. */
export function suggestUnitsForRegion(locale: string | undefined): Omit<UnitPrefs, 'chosen'> {
  const region = (locale ?? '').split(/[-_]/)[1]?.toUpperCase() ?? '';
  const mgdl = ['US', 'JP', 'DE', 'AT', 'BE', 'ES', 'IT', 'FR', 'PT', 'PL', 'GR', 'BR', 'AR', 'MX', 'IN', 'TR', 'KR', 'IL', 'SA', 'AE', 'EG'];
  const percent = ['US', 'CA', 'JP', 'BR', 'AR', 'MX', 'IN', 'TR', 'KR', 'IL', 'SA', 'AE', 'EG', 'DE', 'AT', 'FR', 'ES', 'IT', 'PT', 'PL', 'GR', 'BE'];
  return {
    glucose: mgdl.includes(region) ? 'mg/dL' : 'mmol/L',
    hba1c: percent.includes(region) ? '%' : 'mmol/mol',
    weight: region === 'US' ? 'lb' : 'kg',
  };
}

// ---------- numbers ----------

function numberFormat(digits: number): Intl.NumberFormat {
  return new Intl.NumberFormat(getDisplayLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** A number in the system's style, such as 6.7 or 6,7, with a fixed count of decimals. */
export function formatNumber(value: number, digits = 1): string {
  return numberFormat(digits).format(value);
}

// ---------- glucose ----------

export function glucoseUnitLabel(): GlucoseUnit {
  return prefs.glucose;
}

export function mmolToMgDlExact(mmol: number): number {
  return mmol * MGDL_PER_MMOL_EXACT;
}

export function mgDlToMmolExact(mgdl: number): number {
  return mgdl / MGDL_PER_MMOL_EXACT;
}

/** The number shown for a stored mmol/L value: 1 decimal in mmol/L, whole numbers in mg/dL. */
export function toDisplayGlucose(mmol: number): number {
  return prefs.glucose === 'mg/dL' ? Math.round(mmolToMgDlExact(mmol)) : Math.round(mmol * 10) / 10;
}

/** Back from a typed number in the chosen unit to the stored mmol/L, without rounding. */
export function fromDisplayGlucose(value: number): number {
  return prefs.glucose === 'mg/dL' ? mgDlToMmolExact(value) : value;
}

export function formatGlucose(mmol: number, withUnit = false): string {
  const digits = prefs.glucose === 'mg/dL' ? 0 : 1;
  const text = formatNumber(toDisplayGlucose(mmol), digits);
  return withUnit ? `${text} ${prefs.glucose}` : text;
}

export function formatGlucoseRange(lowMmol: number, highMmol: number, withUnit = false): string {
  const text = `${formatGlucose(lowMmol)}–${formatGlucose(highMmol)}`;
  return withUnit ? `${text} ${prefs.glucose}` : text;
}

/** Gridline positions for charts, in mmol/L, landing on round numbers in the chosen unit. */
export function glucoseAxisTicks(): number[] {
  return prefs.glucose === 'mg/dL'
    ? [0, 70, 120, 180, 250, 320].map(mgDlToMmolExact)
    : [0, 3.9, 7, 10, 14, 18];
}

/** Range a glucose reading can plausibly take in the chosen unit, used to catch a mixed-up unit. */
export function plausibleGlucoseRange(): { min: number; max: number } {
  return prefs.glucose === 'mg/dL' ? { min: 10, max: 1000 } : { min: 0.5, max: 55 };
}

/** Reads a typed glucose value (accepting a decimal comma) and returns it as mmol/L. */
export function parseGlucoseInput(text: string): { mmol: number } | { error: string } {
  const value = Number(text.trim().replace(',', '.'));
  if (text.trim() === '' || !Number.isFinite(value)) return { error: 'Enter a number.' };
  const { min, max } = plausibleGlucoseRange();
  if (value < min || value > max) {
    const other = prefs.glucose === 'mg/dL' ? 'mmol/L' : 'mg/dL';
    return {
      error: `${formatNumber(value, value % 1 === 0 ? 0 : 1)} is not a possible reading in ${prefs.glucose} (${min}–${max}). Did you mean ${other}?`,
    };
  }
  return { mmol: fromDisplayGlucose(value) };
}

/** Correction factor: stored as mmol/L per unit of insulin, shown per the glucose unit. */
export function formatSensitivity(mmolPerUnit: number): string {
  return prefs.glucose === 'mg/dL'
    ? formatNumber(Math.round(mmolToMgDlExact(mmolPerUnit)), 0)
    : formatNumber(Math.round(mmolPerUnit * 100) / 100, mmolPerUnit % 1 === 0 ? 0 : 1);
}

// ---------- HbA1c and weight ----------

export function hba1cUnitLabel(): Hba1cUnit {
  return prefs.hba1c;
}

export function formatHba1c(ifccMmolMol: number | null, dcctPercent: number | null, withUnit = false): string {
  if (prefs.hba1c === '%') {
    if (dcctPercent === null) return '—';
    return withUnit ? `${formatNumber(dcctPercent, 1)}%` : formatNumber(dcctPercent, 1);
  }
  if (ifccMmolMol === null) return '—';
  return withUnit ? `${formatNumber(ifccMmolMol, 0)} mmol/mol` : formatNumber(ifccMmolMol, 0);
}

export function weightUnitLabel(): WeightUnit {
  return prefs.weight;
}

export function toDisplayWeight(kg: number): number {
  return prefs.weight === 'lb' ? Math.round(kg * LB_PER_KG * 10) / 10 : Math.round(kg * 10) / 10;
}

export function fromDisplayWeight(value: number): number {
  return prefs.weight === 'lb' ? value / LB_PER_KG : value;
}

export function formatWeight(kg: number, withUnit = false): string {
  const text = formatNumber(toDisplayWeight(kg), 1);
  return withUnit ? `${text} ${prefs.weight}` : text;
}

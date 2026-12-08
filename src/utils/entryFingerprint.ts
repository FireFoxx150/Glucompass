import type { DiabetesEntry } from '../types/diabetes';

/**
 * Identifies a reading for duplicate checks. Glucose is compared at 0.1 mmol/L because entries saved
 * before full-precision import hold rounded values; the same reading imported again must still match.
 */
export function entryFingerprint(e: DiabetesEntry): string {
  const glucose = e.glucoseMmol === undefined ? '' : Math.round(e.glucoseMmol * 10) / 10;
  return `${e.timestamp.slice(0, 16)}|${glucose}|${e.bolusUnits ?? ''}|${e.basalUnits ?? ''}|${e.ketonesMmol ?? ''}`;
}

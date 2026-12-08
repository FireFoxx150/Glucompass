/**
 * Importer for "Serial;Timestamp;Time;Value" exports, where every row is a single number and
 * nothing says what it is. Small values are insulin doses (units); larger ones are glucose (mg/dL).
 */
import type { DiabetesEntry } from '../types/diabetes';
import { mgDlToMmolExact } from './units';

/** Values below this are treated as insulin units; the meters' lowest glucose reading is 20 mg/dL, in practice far above this. */
export const INSULIN_MAX_UNITS = 50;

export type InsulinKind = 'bolus' | 'basal';

export interface SingleValueParse {
  entries: DiabetesEntry[];
  glucoseCount: number;
  insulinCount: number;
  skippedRows: number;
}

export function isSingleValueExport(text: string): boolean {
  const header = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0]?.trim().toLowerCase();
  return header === 'serial;timestamp;time;value';
}

export function parseSingleValueExport(
  text: string,
  insulinKind: InsulinKind,
  deviceName: string
): SingleValueParse {
  const entries: DiabetesEntry[] = [];
  let glucoseCount = 0;
  let insulinCount = 0;
  let skippedRows = 0;

  const lines = text.replace(/^﻿/, '').split(/\r?\n/).slice(1);
  for (const line of lines) {
    if (!line.trim()) continue;
    const [, epoch, , rawValue] = line.split(';');
    const ms = Number(epoch);
    const value = Number(rawValue);
    if (!Number.isFinite(ms) || !Number.isFinite(value) || value <= 0 || Number.isNaN(new Date(ms).getTime())) {
      skippedRows++;
      continue;
    }
    const base = {
      id: `csv-${ms}-${value}`,
      timestamp: new Date(ms).toISOString(),
      mealContext: 'general' as const,
      source: 'csv_import' as const,
      deviceName,
    };
    if (value < INSULIN_MAX_UNITS) {
      insulinCount++;
      entries.push(
        insulinKind === 'bolus'
          ? { ...base, id: `${base.id}-insulin`, bolusUnits: value }
          : { ...base, id: `${base.id}-insulin`, basalUnits: value }
      );
    } else {
      glucoseCount++;
      entries.push({ ...base, glucoseMmol: mgDlToMmolExact(value) });
    }
  }
  return { entries, glucoseCount, insulinCount, skippedRows };
}

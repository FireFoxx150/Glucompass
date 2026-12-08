import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import { glucoseUnitLabel, toDisplayGlucose, toDisplayWeight, weightUnitLabel } from './units';
import {
  formatDate,
  formatTime,
  getGlucoseClassification,
  getMealContextLabel,
} from './ukClinical';

function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function filterEntriesForWindow(
  entries: DiabetesEntry[],
  windowDays: number | 'all'
): DiabetesEntry[] {
  const sorted = [...entries].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );
  if (windowDays === 'all' || sorted.length === 0) {
    return sorted;
  }
  const latestMs = new Date(sorted[0].timestamp).getTime();
  const cutoffMs = latestMs - windowDays * 86400000;
  return sorted.filter((e) => new Date(e.timestamp).getTime() >= cutoffMs);
}

export function exportEntriesToCsv(
  entries: DiabetesEntry[],
  profile: PatientProfile,
  options?: {
    filenamePrefix?: string;
    windowDays?: number | 'all';
  }
): number {
  const scoped =
    options?.windowDays !== undefined
      ? filterEntriesForWindow(entries, options.windowDays)
      : [...entries].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );

  const headers = [
    'Date',
    'Time',
    'ISO Timestamp',
    `Blood Glucose (${glucoseUnitLabel()})`,
    'Range Status',
    'CGM',
    'Bolus Insulin (U)',
    'Basal Insulin (U)',
    'Pump Basal Rate (U/hr)',
    'Carbs (g)',
    'Blood Ketones (mmol/L)',
    'Blood Pressure (mmHg)',
    'Pulse (bpm)',
    `Weight (${weightUnitLabel()})`,
    'Activity (mins)',
    'Activity Intensity',
    'Oral Medication',
    'DVLA Pre-Drive',
    'Context',
    'Source',
    'Device',
    'Notes',
  ];

  const rows = scoped.map((e) => [
    formatDate(e.timestamp),
    formatTime(e.timestamp),
    e.timestamp,
    typeof e.glucoseMmol === 'number' ? toDisplayGlucose(e.glucoseMmol).toFixed(glucoseUnitLabel() === 'mg/dL' ? 0 : 1) : '',
    typeof e.glucoseMmol === 'number'
      ? getGlucoseClassification(e.glucoseMmol, profile).shortLabel
      : '',
    e.isCgm ? 'Yes' : 'No',
    typeof e.bolusUnits === 'number' ? e.bolusUnits.toFixed(1) : '',
    typeof e.basalUnits === 'number' ? e.basalUnits.toFixed(1) : '',
    typeof e.basalRateUhr === 'number' ? e.basalRateUhr.toFixed(2) : '',
    typeof e.carbsGrams === 'number' ? e.carbsGrams : '',
    typeof e.ketonesMmol === 'number' ? e.ketonesMmol.toFixed(1) : '',
    e.bpSystolic && e.bpDiastolic ? `${e.bpSystolic}/${e.bpDiastolic}` : '',
    typeof e.pulseBpm === 'number' ? e.pulseBpm : '',
    typeof e.weightKg === 'number' ? toDisplayWeight(e.weightKg).toFixed(1) : '',
    typeof e.activityMinutes === 'number' ? e.activityMinutes : '',
    e.activityIntensity ?? '',
    e.oralMedName ? `${e.oralMedName}${e.oralMedDose ? ` ${e.oralMedDose}` : ''}` : '',
    e.preDriveCheck || e.mealContext === 'driving' ? 'Yes' : '',
    getMealContextLabel(e.mealContext),
    e.source,
    e.deviceName ?? '',
    e.notes ?? '',
  ]);

  const csvContent =
    '\uFEFF' +
    [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ].join('\n');

  const safePatientSlug = profile.fullName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'patient';
  const datePart = new Date().toISOString().slice(0, 10);
  const prefix = options?.filenamePrefix ?? `glucompass-${safePatientSlug}`;
  const suffix =
    options?.windowDays && options.windowDays !== 'all' ? `-${options.windowDays}d` : '';

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}${suffix}-${datePart}.csv`;
  a.click();
  URL.revokeObjectURL(url);

  return scoped.length;
}

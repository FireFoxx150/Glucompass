import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import {
  buildSevenDayGrid,
  calculateClinicalMetrics,
  formatUkDate,
  formatUkTime,
  getGlucoseClassification,
  getMealContextLabel,
} from './ukClinical';

export async function exportPersonalExcelWorkbook(
  entries: DiabetesEntry[],
  profile: PatientProfile,
  startDate?: string,
  endDate?: string
): Promise<number> {
  const startMs = startDate ? new Date(`${startDate}T00:00:00`).getTime() : 0;
  const endMs = endDate ? new Date(`${endDate}T23:59:59`).getTime() : Infinity;

  const filtered = [...entries]
    .filter((e) => {
      const t = new Date(e.timestamp).getTime();
      return t >= startMs && t <= endMs;
    })
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const metrics = calculateClinicalMetrics(filtered, profile, 'all');
  const sevenDay = buildSevenDayGrid(filtered);

  // Sheet 1: Summary
  const summaryRows = [
    ['Glucompass — Personal Glucose & Insulin Workbook'],
    ['Generated (UK Date)', formatUkDate(new Date().toISOString())],
    ['Patient Name', profile.fullName],
    ['NHS Number', profile.nhsNumber],
    ['Date of Birth', formatUkDate(profile.dateOfBirth)],
    ['Diabetes Type / Regimen', `${profile.diabetesType} · ${profile.regimen}`],
    ['Rapid / Basal Insulin', `${profile.rapidInsulin} / ${profile.basalInsulin}`],
    [
      'Export Period',
      `${startDate ? formatUkDate(startDate) : formatUkDate(metrics.startDateIso)} – ${endDate ? formatUkDate(endDate) : formatUkDate(metrics.endDateIso)}`,
    ],
    [],
    ['Metric', 'Value', 'UK Reference'],
    [
      'Mean Blood Glucose (mmol/L)',
      metrics.meanMmol !== null ? metrics.meanMmol : '',
      `${profile.targetLowMmol}–${profile.targetHighMmol} mmol/L target`,
    ],
    ['Standard Deviation (mmol/L)', metrics.sdMmol ?? '', ''],
    ['Glycaemic Variability (%CV)', metrics.cvPercent ?? '', 'Target <= 36%'],
    ['Estimated HbA1c (IFCC mmol/mol)', metrics.gmiIfccMmolMol ?? '', 'GMI equivalent'],
    ['Estimated HbA1c (DCCT %)', metrics.gmiDcctPercent ?? '', ''],
    ['Time in Range (%)', metrics.tir.inRangePct, 'Target > 70%'],
    [
      'Time Below Range (<3.9 mmol/L %)',
      Number((metrics.tir.lowPct + metrics.tir.veryLowPct).toFixed(1)),
      'Target < 4%',
    ],
    [
      'Time Above Range (>10.0 mmol/L %)',
      Number((metrics.tir.highPct + metrics.tir.veryHighPct).toFixed(1)),
      'Target < 25%',
    ],
    ['LBGI / HBGI', `${metrics.lbgi ?? ''} / ${metrics.hbgi ?? ''}`, 'Risk indices'],
    ['Mean Total Daily Insulin (U/day)', metrics.insulin.meanTotalDailyDose ?? '', ''],
    ['Mean Basal / Bolus (U/day)', `${metrics.insulin.meanBasalPerDay ?? ''} / ${metrics.insulin.meanBolusPerDay ?? ''}`, ''],
    [
      'DVLA Pre-Drive Compliance',
      `${metrics.dvla.compliantChecks}/${metrics.dvla.totalDriveChecks}`,
      '>= 5.0 mmol/L required',
    ],
  ];

  // Sheet 2: Chronological Diary Logbook
  const logbookRows = [
    [
      'Date (UK)',
      'Time',
      'Blood Glucose (mmol/L)',
      'Status',
      'CGM',
      'Bolus (U)',
      'Basal (U)',
      'Pump Rate (U/hr)',
      'Carbs (g)',
      'Ketones (mmol/L)',
      'BP (mmHg)',
      'Weight (kg)',
      'Activity (min)',
      'Oral Med',
      'DVLA Pre-Drive',
      'Context',
      'Source',
      'Device',
      'Notes',
    ],
    ...filtered.map((e) => [
      formatUkDate(e.timestamp),
      formatUkTime(e.timestamp),
      typeof e.glucoseMmol === 'number' ? e.glucoseMmol : '',
      typeof e.glucoseMmol === 'number'
        ? getGlucoseClassification(e.glucoseMmol, profile).shortLabel
        : '',
      e.isCgm ? 'Yes' : '',
      e.bolusUnits ?? '',
      e.basalUnits ?? '',
      e.basalRateUhr ?? '',
      e.carbsGrams ?? '',
      e.ketonesMmol ?? '',
      e.bpSystolic && e.bpDiastolic ? `${e.bpSystolic}/${e.bpDiastolic}` : '',
      e.weightKg ?? '',
      e.activityMinutes ?? '',
      e.oralMedName ? `${e.oralMedName}${e.oralMedDose ? ` ${e.oralMedDose}` : ''}` : '',
      e.preDriveCheck || e.mealContext === 'driving' ? 'Yes' : '',
      getMealContextLabel(e.mealContext),
      e.source,
      e.deviceName ?? '',
      e.notes ?? '',
    ]),
  ];

  // Sheet 3: 7-Day Grid
  const gridRows = [
    [
      'Day',
      'UK Date',
      'Night BG',
      'Breakfast BG',
      'Breakfast Bolus',
      'Post-Bfast BG',
      'Lunch BG',
      'Lunch Bolus',
      'Post-Lunch BG',
      'Dinner BG',
      'Dinner Bolus',
      'Bedtime BG',
      'Basal (U)',
      'TDD (U)',
      'Mean BG (mmol/L)',
    ],
    ...sevenDay.map((r) => [
      r.weekday,
      r.ukDate,
      r.slots.night.bg ?? '',
      r.slots.breakfast.bg ?? '',
      r.slots.breakfast.bolus ?? '',
      r.slots.post_breakfast.bg ?? '',
      r.slots.lunch.bg ?? '',
      r.slots.lunch.bolus ?? '',
      r.slots.post_lunch.bg ?? '',
      r.slots.dinner.bg ?? '',
      r.slots.dinner.bolus ?? '',
      r.slots.bedtime.bg ?? '',
      r.basalTotal,
      r.tddTotal,
      r.meanBg ?? '',
    ]),
  ];

  // Sheet 4: Vitals & Ketones
  const vitalEntries = filtered.filter(
    (e) =>
      e.ketonesMmol !== undefined ||
      e.bpSystolic !== undefined ||
      e.weightKg !== undefined ||
      e.activityMinutes !== undefined ||
      Boolean(e.oralMedName)
  );
  const vitalsRows = [
    [
      'Date (UK)',
      'Time',
      'Blood Ketones (mmol/L)',
      'BP Systolic',
      'BP Diastolic',
      'Pulse (bpm)',
      'Weight (kg)',
      'Activity (min)',
      'Oral Medication',
      'Notes',
    ],
    ...vitalEntries.map((e) => [
      formatUkDate(e.timestamp),
      formatUkTime(e.timestamp),
      e.ketonesMmol ?? '',
      e.bpSystolic ?? '',
      e.bpDiastolic ?? '',
      e.pulseBpm ?? '',
      e.weightKg ?? '',
      e.activityMinutes ?? '',
      e.oralMedName ? `${e.oralMedName}${e.oralMedDose ? ` ${e.oralMedDose}` : ''}` : '',
      e.notes ?? '',
    ]),
  ];

  // Loaded on demand: the library is large and only needed when exporting.
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const sheets: Array<[string, unknown[][]]> = [
    ['Summary', summaryRows],
    ['Logbook', logbookRows],
    ['7-Day Grid', gridRows],
    ['Vitals & Ketones', vitalsRows],
  ];
  for (const [name, rows] of sheets) wb.addWorksheet(name).addRows(rows);

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `glucompass-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
  return filtered.length;
}

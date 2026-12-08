import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import { formatGlucose, formatGlucoseRange, glucoseUnitLabel, toDisplayGlucose, toDisplayWeight, weightUnitLabel } from './units';
import {
  buildSevenDayGrid,
  calculateClinicalMetrics,
  formatDate,
  getGlucoseClassification,
  getMealContextLabel,
  usesTwelveHourClock,
} from './ukClinical';

/**
 * A date as a real spreadsheet date. ExcelJS reads a Date as UTC, so the local calendar day is
 * rebuilt as UTC to keep the same day showing in Excel and LibreOffice.
 */
function dateCell(iso: string): Date | string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/** A glucose value from the 7-day grid in the chosen unit, or blank. */
function gridBg(mmol: number | null | undefined): number | string {
  return mmol === null || mmol === undefined ? '' : toDisplayGlucose(mmol);
}

/** A time of day as a fraction of a day, which spreadsheets show as a time with the hh:mm format. */
function timeCell(iso: string): number | string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : (d.getHours() * 60 + d.getMinutes()) / 1440;
}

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
    ['Generated', formatDate(new Date().toISOString())],
    ['Patient Name', profile.fullName],
    ['NHS Number', profile.nhsNumber],
    ['Date of Birth', formatDate(profile.dateOfBirth)],
    ['Diabetes Type / Regimen', `${profile.diabetesType} · ${profile.regimen}`],
    ['Rapid / Basal Insulin', `${profile.rapidInsulin} / ${profile.basalInsulin}`],
    [
      'Export Period',
      `${startDate ? formatDate(startDate) : formatDate(metrics.startDateIso)} – ${endDate ? formatDate(endDate) : formatDate(metrics.endDateIso)}`,
    ],
    [],
    ['Metric', 'Value', 'UK Reference'],
    [
      `Mean Blood Glucose (${glucoseUnitLabel()})`,
      metrics.meanMmol !== null ? toDisplayGlucose(metrics.meanMmol) : '',
      `${formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol, true)} target`,
    ],
    [`Standard Deviation (${glucoseUnitLabel()})`, metrics.sdMmol !== null ? toDisplayGlucose(metrics.sdMmol) : '', ''],
    ['Glycaemic Variability (%CV)', metrics.cvPercent ?? '', 'Target <= 36%'],
    ['Estimated HbA1c (IFCC mmol/mol)', metrics.gmiIfccMmolMol ?? '', 'GMI equivalent'],
    ['Estimated HbA1c (DCCT %)', metrics.gmiDcctPercent ?? '', ''],
    ['Time in Range (%)', metrics.tir.inRangePct, 'Target > 70%'],
    [
      `Time Below Range (<${formatGlucose(profile.targetLowMmol, true)} %)`,
      Number((metrics.tir.lowPct + metrics.tir.veryLowPct).toFixed(1)),
      'Target < 4%',
    ],
    [
      `Time Above Range (>${formatGlucose(profile.targetHighMmol, true)} %)`,
      Number((metrics.tir.highPct + metrics.tir.veryHighPct).toFixed(1)),
      'Target < 25%',
    ],
    ['LBGI / HBGI', `${metrics.lbgi ?? ''} / ${metrics.hbgi ?? ''}`, 'Risk indices'],
    ['Mean Total Daily Insulin (U/day)', metrics.insulin.meanTotalDailyDose ?? '', ''],
    ['Mean Basal / Bolus (U/day)', `${metrics.insulin.meanBasalPerDay ?? ''} / ${metrics.insulin.meanBolusPerDay ?? ''}`, ''],
    [
      'DVLA Pre-Drive Compliance',
      `${metrics.dvla.compliantChecks}/${metrics.dvla.totalDriveChecks}`,
      `>= ${formatGlucose(5.0, true)} required`,
    ],
  ];

  // Sheet 2: Chronological Diary Logbook
  const logbookRows = [
    [
      'Date',
      'Time',
      `Blood Glucose (${glucoseUnitLabel()})`,
      'Status',
      'CGM',
      'Bolus (U)',
      'Basal (U)',
      'Pump Rate (U/hr)',
      'Carbs (g)',
      'Ketones (mmol/L)',
      'BP (mmHg)',
      `Weight (${weightUnitLabel()})`,
      'Activity (min)',
      'Oral Med',
      'DVLA Pre-Drive',
      'Context',
      'Source',
      'Device',
      'Notes',
    ],
    ...filtered.map((e) => [
      dateCell(e.timestamp),
      timeCell(e.timestamp),
      typeof e.glucoseMmol === 'number' ? toDisplayGlucose(e.glucoseMmol) : '',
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
      e.weightKg !== undefined ? toDisplayWeight(e.weightKg) : '',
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
      'Date',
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
      `Mean BG (${glucoseUnitLabel()})`,
    ],
    ...sevenDay.map((r) => [
      r.weekday,
      r.ukDate,
      gridBg(r.slots.night.bg),
      gridBg(r.slots.breakfast.bg),
      r.slots.breakfast.bolus ?? '',
      gridBg(r.slots.post_breakfast.bg),
      gridBg(r.slots.lunch.bg),
      r.slots.lunch.bolus ?? '',
      gridBg(r.slots.post_lunch.bg),
      gridBg(r.slots.dinner.bg),
      r.slots.dinner.bolus ?? '',
      gridBg(r.slots.bedtime.bg),
      r.basalTotal,
      r.tddTotal,
      gridBg(r.meanBg),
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
      'Date',
      'Time',
      'Blood Ketones (mmol/L)',
      'BP Systolic',
      'BP Diastolic',
      'Pulse (bpm)',
      `Weight (${weightUnitLabel()})`,
      'Activity (min)',
      'Oral Medication',
      'Notes',
    ],
    ...vitalEntries.map((e) => [
      dateCell(e.timestamp),
      timeCell(e.timestamp),
      e.ketonesMmol ?? '',
      e.bpSystolic ?? '',
      e.bpDiastolic ?? '',
      e.pulseBpm ?? '',
      e.weightKg !== undefined ? toDisplayWeight(e.weightKg) : '',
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
  for (const [name, rows] of sheets) {
    const ws = wb.addWorksheet(name);
    ws.addRows(rows);
    if (name === 'Logbook' || name === 'Vitals & Ketones') {
      // 'mm-dd-yy' is the spreadsheet's built-in short date, shown in the reader's own regional format.
      ws.getColumn(1).numFmt = 'mm-dd-yy';
      ws.getColumn(1).width = 12;
      ws.getColumn(2).numFmt = usesTwelveHourClock() ? 'h:mm AM/PM' : 'hh:mm';
      ws.getColumn(2).width = 8;
    }
  }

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

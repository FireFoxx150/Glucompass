import type { DiabetesEntry, MealContext } from '../types/diabetes';
import { dateFieldOrder } from './ukClinical';
import { LB_PER_KG, mgDlToMmolExact } from './units';

export type CsvPresetId =
  | 'auto'
  | 'mysugr'
  | 'libreview'
  | 'glooko'
  | 'cgm_pump'
  | 'smart_pen'
  | 'generic_insulin';

export interface CsvColumnMapping {
  timestampCol: string;
  dateCol: string;
  timeCol: string;
  glucoseCol: string;
  bolusCol: string;
  basalCol: string;
  basalRateCol: string;
  genericInsulinCol: string;
  insulinTypeCol: string;
  carbsCol: string;
  ketonesCol: string;
  bpSystolicCol: string;
  bpDiastolicCol: string;
  weightCol: string;
  activityCols: string;
  notesCol: string;
  tagsCol: string;
}

export interface ParsedCsvDocument {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: ',' | ';' | '\t';
  detectedPreset: CsvPresetId;
  detectedUnit: 'mmol/L' | 'mg/dL';
  suggestedMapping: CsvColumnMapping;
  skippedHeaderLines: number;
}

const BASAL_KEYWORDS = [
  'basal',
  'long',
  'lantus',
  'tresiba',
  'degludec',
  'toujeo',
  'levemir',
  'abasaglar',
  'basaglar',
  'glargine',
  'detemir',
  'insulatard',
  'humulin i',
  'nph',
  'background',
];

const BOLUS_KEYWORDS = [
  'bolus',
  'rapid',
  'fast',
  'meal',
  'novorapid',
  'fiasp',
  'humalog',
  'apidra',
  'lyumjev',
  'actrapid',
  'aspart',
  'lispro',
  'glulisine',
  'humulin s',
  'correction',
];

export function classifyInsulinKind(typeText: string): 'bolus' | 'basal' {
  const lower = typeText.toLowerCase();
  if (BASAL_KEYWORDS.some((k) => lower.includes(k))) return 'basal';
  if (BOLUS_KEYWORDS.some((k) => lower.includes(k))) return 'bolus';
  return 'bolus';
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function detectDelimiter(lines: string[]): ',' | ';' | '\t' {
  const sample = lines.slice(0, 5).join('\n');
  const commaCount = (sample.match(/,/g) || []).length;
  const semiCount = (sample.match(/;/g) || []).length;
  const tabCount = (sample.match(/\t/g) || []).length;
  if (tabCount > commaCount && tabCount > semiCount) return '\t';
  if (semiCount > commaCount) return ';';
  return ',';
}

function findHeaderRowIndex(rawLines: string[], delimiter: string): number {
  const headerKeywords = [
    'timestamp',
    'date',
    'glucose',
    'insulin',
    'bolus',
    'basal',
    'blood sugar',
    'carbs',
    'carbohydrates',
    'ketone',
  ];
  for (let i = 0; i < Math.min(rawLines.length, 10); i++) {
    const cols = splitDelimitedLine(rawLines[i], delimiter).map((c) => c.toLowerCase());
    const matches = cols.filter((c) => headerKeywords.some((k) => c.includes(k)));
    if (cols.length >= 2 && matches.length >= 2) {
      return i;
    }
  }
  return 0;
}

function findCol(headers: string[], candidates: string[]): string {
  const lowerHeaders = headers.map((h) => ({ raw: h, lower: h.toLowerCase().trim() }));
  for (const cand of candidates) {
    const hit = lowerHeaders.find((h) => h.lower === cand);
    if (hit) return hit.raw;
  }
  for (const cand of candidates) {
    const hit = lowerHeaders.find((h) => h.lower.includes(cand));
    if (hit) return hit.raw;
  }
  return '';
}

export function parseMobileCsvText(rawText: string): ParsedCsvDocument {
  const cleaned = rawText.replace(/^\uFEFF/, '');
  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (rawLines.length < 2) {
    throw new Error('CSV file must include a header row and at least one data row.');
  }

  const delimiter = detectDelimiter(rawLines);
  const headerIdx = findHeaderRowIndex(rawLines, delimiter);
  const headers = splitDelimitedLine(rawLines[headerIdx], delimiter).map(
    (h, idx) => h || `Column_${idx + 1}`
  );

  const rows: Record<string, string>[] = [];
  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cells = splitDelimitedLine(rawLines[i], delimiter);
    if (cells.every((c) => c === '')) continue;
    const rowObj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      rowObj[h] = cells[idx] ?? '';
    });
    rows.push(rowObj);
  }

  const headerJoined = headers.join(' ').toLowerCase();
  let detectedPreset: CsvPresetId = 'generic_insulin';
  if (headerJoined.includes('blood sugar measurement') || headerJoined.includes('insulin (bolus)')) {
    detectedPreset = 'mysugr';
  } else if (headerJoined.includes('device timestamp') || headerJoined.includes('historic glucose')) {
    detectedPreset = 'libreview';
  } else if (headerJoined.includes('basal rate') || headerJoined.includes('cgm glucose')) {
    detectedPreset = 'cgm_pump';
  } else if (headerJoined.includes('novopen') || headerJoined.includes('pen dose')) {
    detectedPreset = 'smart_pen';
  } else if (headerJoined.includes('glooko') || headerJoined.includes('bolus insulin (u)')) {
    detectedPreset = 'glooko';
  }

  const suggestedMapping: CsvColumnMapping = {
    timestampCol: findCol(headers, ['device timestamp', 'timestamp', 'date/time', 'datetime']),
    dateCol: findCol(headers, ['date', 'entry date', 'day']),
    timeCol: findCol(headers, ['time', 'entry time']),
    glucoseCol: findCol(headers, [
      'historic glucose mmol/l',
      'scan glucose mmol/l',
      'cgm glucose (mmol/l)',
      'blood sugar measurement (mmol/l)',
      'blood sugar measurement',
      'blood glucose (mmol/l)',
      'glucose (mmol/l)',
      'glucose',
      'blood sugar',
      'bg',
    ]),
    bolusCol: findCol(headers, [
      'rapid-acting insulin (units)',
      'insulin (bolus)',
      'bolus insulin (u)',
      'bolus insulin',
      'bolus',
      'rapid insulin',
      'meal insulin',
    ]),
    basalCol: findCol(headers, [
      'long-acting insulin (units)',
      'insulin (basal)',
      'basal insulin (u)',
      'basal insulin',
      'basal',
      'long insulin',
      'background insulin',
    ]),
    basalRateCol: findCol(headers, ['basal rate (u/hr)', 'basal rate', 'pump basal']),
    genericInsulinCol: findCol(headers, [
      'pen dose (u)',
      'insulin (units)',
      'insulin units',
      'insulin dose',
      'dose',
      'insulin',
      'units',
    ]),
    insulinTypeCol: findCol(headers, ['insulin type', 'insulin name', 'medication', 'type']),
    carbsCol: findCol(headers, [
      'carbohydrates (grams)',
      'meal carbohydrates',
      'carbohydrates',
      'carbs (g)',
      'carbs',
    ]),
    ketonesCol: findCol(headers, ['ketones (mmol/l)', 'blood ketones', 'ketones']),
    bpSystolicCol: findCol(headers, ['bp systolic', 'systolic', 'sbp']),
    bpDiastolicCol: findCol(headers, ['bp diastolic', 'diastolic', 'dbp']),
    weightCol: findCol(headers, ['weight (kg)', 'weight (lb)', 'weight']),
    activityCols: findCol(headers, ['activity (min)', 'exercise (min)', 'activity']),
    notesCol: findCol(headers, ['notes', 'note', 'comment', 'comments']),
    tagsCol: findCol(headers, ['tags', 'tag', 'meal context', 'context', 'period']),
  };

  let detectedUnit: 'mmol/L' | 'mg/dL' = 'mmol/L';
  if (suggestedMapping.glucoseCol.toLowerCase().includes('mg/dl')) {
    detectedUnit = 'mg/dL';
  } else if (suggestedMapping.glucoseCol) {
    const sampleNums = rows
      .map((r) => parseFloat(r[suggestedMapping.glucoseCol]?.replace(',', '.') || ''))
      .filter((n) => !Number.isNaN(n) && n > 0)
      .sort((a, b) => a - b);
    if (sampleNums.length > 0) {
      const median = sampleNums[Math.floor(sampleNums.length / 2)];
      if (median > 35) detectedUnit = 'mg/dL';
    }
  }

  return {
    headers,
    rows,
    delimiter,
    detectedPreset,
    detectedUnit,
    suggestedMapping,
    skippedHeaderLines: headerIdx,
  };
}

function parseFlexibleNumber(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[^\d.,-]/g, '').replace(',', '.');
  if (!cleaned) return undefined;
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? undefined : n;
}

export function parseFlexibleTimestamp(
  timestampStr: string | undefined,
  dateStr: string | undefined,
  timeStr: string | undefined,
  preferDayFirst = dateFieldOrder() !== 'mdy'
): Date | null {
  const combined =
    timestampStr?.trim() || [dateStr?.trim(), timeStr?.trim()].filter(Boolean).join(' ');
  if (!combined) return null;

  const isoMatch = combined.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (isoMatch) {
    const d = new Date(
      Number(isoMatch[1]),
      Number(isoMatch[2]) - 1,
      Number(isoMatch[3]),
      Number(isoMatch[4] ?? 12),
      Number(isoMatch[5] ?? 0),
      Number(isoMatch[6] ?? 0)
    );
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const slashMatch = combined.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i
  );
  if (slashMatch) {
    const p1 = Number(slashMatch[1]);
    const p2 = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;

    let day = preferDayFirst ? p1 : p2;
    let month = preferDayFirst ? p2 : p1;
    if (p1 > 12) {
      day = p1;
      month = p2;
    } else if (p2 > 12) {
      day = p2;
      month = p1;
    }

    let hour = Number(slashMatch[4] ?? 12);
    const min = Number(slashMatch[5] ?? 0);
    const sec = Number(slashMatch[6] ?? 0);
    const ampm = slashMatch[7]?.toUpperCase();
    if (ampm === 'PM' && hour < 12) hour += 12;
    if (ampm === 'AM' && hour === 12) hour = 0;

    const d = new Date(year, month - 1, day, hour, min, sec);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const fallback = new Date(combined);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function inferMealContext(tagsText: string, date: Date): MealContext {
  const lower = tagsText.toLowerCase();
  if (lower.includes('driv') || lower.includes('dvla')) return 'driving';
  if (lower.includes('fast')) return 'fasting';
  if (lower.includes('before') || lower.includes('pre')) return 'pre_meal';
  if (lower.includes('after') || lower.includes('post')) return 'post_meal';
  if (lower.includes('bed')) return 'bedtime';
  if (lower.includes('night')) return 'night';
  if (lower.includes('exercise') || lower.includes('sport') || lower.includes('walk'))
    return 'exercise';

  const hr = date.getHours();
  if (hr < 6) return 'night';
  if (hr < 9) return 'fasting';
  if (hr >= 22) return 'bedtime';
  return 'general';
}

export function convertCsvRowsToEntries(
  doc: ParsedCsvDocument,
  mapping: CsvColumnMapping,
  sourceUnit: 'mmol/L' | 'mg/dL',
  sourceLabel: string
): { entries: DiabetesEntry[]; skippedRows: number } {
  const entries: DiabetesEntry[] = [];
  let skippedRows = 0;

  const isCgmHeader =
    mapping.glucoseCol.toLowerCase().includes('cgm') ||
    mapping.glucoseCol.toLowerCase().includes('historic');

  doc.rows.forEach((row, index) => {
    const dt = parseFlexibleTimestamp(
      mapping.timestampCol ? row[mapping.timestampCol] : undefined,
      mapping.dateCol ? row[mapping.dateCol] : undefined,
      mapping.timeCol ? row[mapping.timeCol] : undefined,
      true
    );

    if (!dt) {
      skippedRows++;
      return;
    }

    const rawGlucose = mapping.glucoseCol
      ? parseFlexibleNumber(row[mapping.glucoseCol])
      : undefined;
    const glucoseMmol =
      rawGlucose !== undefined && rawGlucose > 0
        ? sourceUnit === 'mg/dL'
          ? mgDlToMmolExact(rawGlucose)
          : Math.round(rawGlucose * 10) / 10
        : undefined;

    let bolusUnits = mapping.bolusCol ? parseFlexibleNumber(row[mapping.bolusCol]) : undefined;
    let basalUnits = mapping.basalCol ? parseFlexibleNumber(row[mapping.basalCol]) : undefined;
    const basalRateUhr = mapping.basalRateCol
      ? parseFlexibleNumber(row[mapping.basalRateCol])
      : undefined;
    let bolusName: string | undefined;
    let basalName: string | undefined;

    if (mapping.genericInsulinCol) {
      const genericDose = parseFlexibleNumber(row[mapping.genericInsulinCol]);
      const typeLabel = mapping.insulinTypeCol ? row[mapping.insulinTypeCol] : '';
      if (genericDose !== undefined && genericDose > 0) {
        const kind = classifyInsulinKind(typeLabel);
        if (kind === 'basal') {
          basalUnits = (basalUnits ?? 0) + genericDose;
          basalName = typeLabel || undefined;
        } else {
          bolusUnits = (bolusUnits ?? 0) + genericDose;
          bolusName = typeLabel || undefined;
        }
      }
    }

    const carbsGrams = mapping.carbsCol ? parseFlexibleNumber(row[mapping.carbsCol]) : undefined;
    const ketonesMmol = mapping.ketonesCol
      ? parseFlexibleNumber(row[mapping.ketonesCol])
      : undefined;
    const bpSystolic = mapping.bpSystolicCol
      ? parseFlexibleNumber(row[mapping.bpSystolicCol])
      : undefined;
    const bpDiastolic = mapping.bpDiastolicCol
      ? parseFlexibleNumber(row[mapping.bpDiastolicCol])
      : undefined;
    const weightRaw = mapping.weightCol ? parseFlexibleNumber(row[mapping.weightCol]) : undefined;
    // A column labelled in pounds (as Glucompass writes it when set to lb) is stored in kg.
    const weightKg =
      weightRaw !== undefined && /\b(lb|lbs|pounds?)\b/i.test(mapping.weightCol)
        ? weightRaw / LB_PER_KG
        : weightRaw;
    const activityMinutes = mapping.activityCols
      ? parseFlexibleNumber(row[mapping.activityCols])
      : undefined;

    const notes = mapping.notesCol ? row[mapping.notesCol]?.trim() : undefined;
    const tags = mapping.tagsCol ? row[mapping.tagsCol]?.trim() : '';

    if (
      glucoseMmol === undefined &&
      (bolusUnits === undefined || bolusUnits <= 0) &&
      (basalUnits === undefined || basalUnits <= 0) &&
      (basalRateUhr === undefined || basalRateUhr <= 0) &&
      (carbsGrams === undefined || carbsGrams <= 0) &&
      ketonesMmol === undefined &&
      bpSystolic === undefined &&
      weightKg === undefined
    ) {
      skippedRows++;
      return;
    }

    const mealContext = inferMealContext(tags, dt);

    entries.push({
      id: `csv-${dt.getTime()}-${index}`,
      timestamp: dt.toISOString(),
      glucoseMmol,
      isCgm: isCgmHeader || undefined,
      bolusUnits: bolusUnits && bolusUnits > 0 ? Math.round(bolusUnits * 10) / 10 : undefined,
      basalUnits: basalUnits && basalUnits > 0 ? Math.round(basalUnits * 10) / 10 : undefined,
      basalRateUhr:
        basalRateUhr && basalRateUhr > 0 ? Math.round(basalRateUhr * 100) / 100 : undefined,
      bolusName,
      basalName,
      carbsGrams: carbsGrams && carbsGrams > 0 ? Math.round(carbsGrams) : undefined,
      ketonesMmol: ketonesMmol !== undefined ? Math.round(ketonesMmol * 10) / 10 : undefined,
      bpSystolic: bpSystolic !== undefined ? Math.round(bpSystolic) : undefined,
      bpDiastolic: bpDiastolic !== undefined ? Math.round(bpDiastolic) : undefined,
      weightKg: weightKg !== undefined ? Math.round(weightKg * 100) / 100 : undefined,
      activityMinutes: activityMinutes !== undefined ? Math.round(activityMinutes) : undefined,
      preDriveCheck: mealContext === 'driving' || undefined,
      mealContext,
      source: isCgmHeader
        ? 'cgm_stream'
        : basalRateUhr
          ? 'insulin_pump'
          : 'csv_import',
      deviceName: sourceLabel,
      notes: notes || undefined,
    });
  });

  return { entries, skippedRows };
}

export function generateSampleMobileCsv(
  preset: 'mysugr' | 'libreview' | 'cgm_pump' | 'smart_pen' | 'generic_insulin'
): string {
  const today = new Date();
  const fmtUk = (d: Date) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  const d1 = new Date(today.getTime() - 2 * 86400000);
  const d2 = new Date(today.getTime() - 1 * 86400000);

  if (preset === 'mysugr') {
    return [
      'Date,Time,Blood Sugar Measurement,Insulin (Bolus),Insulin (Basal),Meal Carbohydrates,Ketones (mmol/L),Tags,Note',
      `${fmtUk(d1)},07:30,5.6,6.0,,55,,Fasting,Porridge & berries`,
      `${fmtUk(d1)},08:25,6.1,,,,,Driving,DVLA pre-drive commute check`,
      `${fmtUk(d1)},12:50,7.1,7.5,,65,,Pre-meal,Jacket potato`,
      `${fmtUk(d1)},22:15,6.8,,18,,,Bedtime,Tresiba evening dose`,
      `${fmtUk(d2)},07:20,5.2,5.5,,50,,Fasting,Toast & eggs`,
      `${fmtUk(d2)},13:10,8.4,8.0,,60,,Pre-meal,Work lunch`,
      `${fmtUk(d2)},22:05,7.0,,18,,,Bedtime,Tresiba evening dose`,
    ].join('\n');
  }

  if (preset === 'libreview') {
    return [
      'Device,Serial Number,Device Timestamp,Record Type,Historic Glucose mmol/L,Scan Glucose mmol/L,Rapid-Acting Insulin (units),Long-Acting Insulin (units),Carbohydrates (grams),Notes',
      `FreeStyle LibreLink,UK-48291,${fmtUk(d1)} 07:45,0,5.8,,6,,50,Breakfast bolus`,
      `FreeStyle LibreLink,UK-48291,${fmtUk(d1)} 10:15,0,7.4,,,,0,Morning CGM scan`,
      `FreeStyle LibreLink,UK-48291,${fmtUk(d1)} 13:05,0,6.9,,7,,65,Lunch bolus`,
      `FreeStyle LibreLink,UK-48291,${fmtUk(d1)} 22:10,0,7.2,,,18,,Evening basal`,
      `FreeStyle LibreLink,UK-48291,${fmtUk(d2)} 07:30,0,5.4,,5.5,,45,Breakfast bolus`,
    ].join('\n');
  }

  if (preset === 'cgm_pump') {
    return [
      'Timestamp,CGM Glucose (mmol/L),Bolus Insulin (U),Basal Rate (U/hr),Carbs (g),Notes',
      `${fmtUk(d1)} 07:30,5.9,6.0,0.85,55,Breakfast pump bolus`,
      `${fmtUk(d1)} 10:00,7.6,,0.85,,CGM post-breakfast`,
      `${fmtUk(d1)} 12:45,6.4,7.5,0.80,65,Lunch combo bolus`,
      `${fmtUk(d1)} 18:30,7.1,8.0,0.85,70,Dinner bolus`,
      `${fmtUk(d1)} 22:00,6.8,,0.75,,Overnight basal segment`,
    ].join('\n');
  }

  if (preset === 'smart_pen') {
    return [
      'Timestamp,Pen Dose (U),Insulin Type,Notes',
      `${fmtUk(d1)} 07:30,6.0,NovoRapid,NovoPen 6 morning bolus`,
      `${fmtUk(d1)} 12:45,7.0,NovoRapid,NovoPen 6 lunch bolus`,
      `${fmtUk(d1)} 18:20,8.5,NovoRapid,NovoPen 6 dinner bolus`,
      `${fmtUk(d1)} 22:15,18.0,Tresiba,NovoPen Echo Plus basal`,
    ].join('\n');
  }

  return [
    'Timestamp,Glucose (mmol/L),Insulin Units,Insulin Type,Carbs (g),BP Systolic,BP Diastolic,Weight (kg),Notes',
    `${fmtUk(d1)} 07:35,5.9,6.0,NovoRapid,55,124,78,78.4,Morning rapid & vitals`,
    `${fmtUk(d1)} 12:40,6.8,7.0,NovoRapid,60,,,,Lunch rapid`,
    `${fmtUk(d1)} 22:15,,18.0,Tresiba,,,,,Nightly basal pen`,
    `${fmtUk(d2)} 07:25,5.3,5.5,NovoRapid,50,,,,Morning rapid`,
    `${fmtUk(d2)} 22:10,6.4,18.0,Tresiba,,,,,Nightly basal pen`,
  ].join('\n');
}

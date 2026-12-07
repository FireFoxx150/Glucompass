export type MealContext =
  | 'fasting'
  | 'pre_meal'
  | 'post_meal'
  | 'bedtime'
  | 'night'
  | 'exercise'
  | 'driving'
  | 'general';

export type EntrySource =
  | 'manual'
  | 'bluetooth_meter'
  | 'usb_meter'
  | 'cgm_stream'
  | 'insulin_pump'
  | 'smart_pen'
  | 'csv_import'
  | 'sample_data';

export type TrendArrow =
  | 'rising_fast'
  | 'rising'
  | 'stable'
  | 'falling'
  | 'falling_fast';

export interface DiabetesEntry {
  id: string;
  timestamp: string; // ISO 8601 string
  glucoseMmol?: number; // UK canonical unit: mmol/L
  isCgm?: boolean;
  trendArrow?: TrendArrow;
  bolusUnits?: number; // Rapid-acting insulin (Units)
  bolusDelivery?: 'standard' | 'extended' | 'combo';
  basalUnits?: number; // Long-acting insulin (Units)
  basalRateUhr?: number; // Pump basal rate (U/hr)
  bolusName?: string;
  basalName?: string;
  carbsGrams?: number;
  ketonesMmol?: number; // Blood ketones (mmol/L)
  bpSystolic?: number; // mmHg
  bpDiastolic?: number; // mmHg
  pulseBpm?: number;
  weightKg?: number;
  activityMinutes?: number;
  activityIntensity?: 'light' | 'moderate' | 'vigorous';
  oralMedName?: string;
  oralMedDose?: string;
  preDriveCheck?: boolean;
  mealContext: MealContext;
  source: EntrySource;
  deviceName?: string;
  notes?: string;
}

export type TargetPreset =
  | 'nice_standard'
  | 'nice_tight_pregnancy'
  | 'nice_relaxed_frail';

export interface BasalSegment {
  startHour: number; // 0..23
  rateUhr: number;
}

export interface SavedMeal {
  id: string;
  name: string;
  category: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Hypo Treatment';
  carbsGrams: number;
  fatGrams?: number;
  proteinGrams?: number;
  defaultContext: MealContext;
  notes?: string;
}

export interface ActiveReminder {
  id: string;
  label: string;
  dueAt: string; // ISO timestamp
  durationMins: number;
  kind: 'hypo_retest' | 'dvla_retest' | 'post_meal' | 'basal_dose' | 'custom';
}

export interface PatientProfile {
  id: string;
  fullName: string;
  nhsNumber: string;
  dateOfBirth: string;
  gpPractice: string;
  clinicianName: string;
  clinicHeaderBrand?: string;
  diabetesType: 'Type 1' | 'Type 2' | 'LADA' | 'Gestational' | 'MODY';
  regimen: 'MDI Basal-Bolus' | 'Insulin Pump (CSII)' | 'Mixed Insulin' | 'Basal + Oral';
  rapidInsulin: string;
  basalInsulin: string;
  icrGramsPerUnit?: number; // Carbohydrate-to-Insulin Ratio (g per 1U)
  isfMmolPerUnit?: number; // Insulin Sensitivity Factor (mmol/L drop per 1U)
  diaHours?: number; // Duration of Insulin Action (hours, typically 3.5-5.0)
  targetBgMmol?: number; // Bolus calculator target glucose (mmol/L)
  pumpBasalSchedule?: BasalSegment[];
  targetPreset: TargetPreset;
  targetLowMmol: number;
  targetHighMmol: number;
  fastingTargetLow: number;
  fastingTargetHigh: number;
}

export interface SyncedDeviceRecord {
  id: string;
  deviceName: string;
  transport:
    | 'Bluetooth LE'
    | 'WebUSB'
    | 'WebHID'
    | 'Web Serial'
    | 'USB File'
    | 'Mobile CSV'
    | 'CGM / Pump'
    | 'Smart Pen';
  syncedAt: string;
  recordsImported: number;
  notes?: string;
}

export interface PatientWorkspace {
  profile: PatientProfile;
  entries: DiabetesEntry[];
  syncedDevices: SyncedDeviceRecord[];
  savedMeals?: SavedMeal[];
  reminders?: ActiveReminder[];
}

export type AppView = 'overview' | 'logbook' | 'devices' | 'csv_import' | 'gp_report';

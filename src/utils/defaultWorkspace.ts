import type { PatientProfile, PatientWorkspace } from '../types/diabetes';
import { DEFAULT_SAVED_MEALS } from './personalTools';

/** A blank patient profile with NICE standard targets, used on first run. */
export function createDefaultProfile(): PatientProfile {
  return {
    id: 'patient-default',
    fullName: 'My Profile',
    nhsNumber: '',
    dateOfBirth: '',
    gpPractice: '',
    clinicianName: '',
    clinicHeaderBrand: 'NHS Primary Care Diabetes Summary',
    diabetesType: 'Type 1',
    regimen: 'MDI Basal-Bolus',
    rapidInsulin: '',
    basalInsulin: '',
    diaHours: 4.0,
    targetBgMmol: 6.0,
    targetPreset: 'nice_standard',
    targetLowMmol: 3.9,
    targetHighMmol: 10.0,
    fastingTargetLow: 5.0,
    fastingTargetHigh: 7.0,
  };
}

/** The workspace list for a first run: one empty patient and no readings. */
export function createDefaultWorkspaces(): PatientWorkspace[] {
  return [
    {
      profile: createDefaultProfile(),
      entries: [],
      syncedDevices: [],
      savedMeals: DEFAULT_SAVED_MEALS,
      reminders: [],
    },
  ];
}

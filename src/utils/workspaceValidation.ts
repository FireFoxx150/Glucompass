import type { PatientWorkspace } from '../types/diabetes';

const OPTIONAL_NUMERIC_ENTRY_FIELDS = [
  'glucoseMmol',
  'bolusUnits',
  'basalUnits',
  'basalRateUhr',
  'carbsGrams',
  'ketonesMmol',
  'bpSystolic',
  'bpDiastolic',
  'pulseBpm',
  'weightKg',
  'activityMinutes',
] as const;

const REQUIRED_NUMERIC_PROFILE_FIELDS = [
  'targetLowMmol',
  'targetHighMmol',
  'fastingTargetLow',
  'fastingTargetHigh',
] as const;

/** Dose-calculation settings from older versions. They are dropped when data is loaded. */
const REMOVED_PROFILE_FIELDS = ['icrGramsPerUnit', 'isfMmolPerUnit', 'diaHours', 'targetBgMmol'] as const;

type Rec = Record<string, unknown>;

function isRecord(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Checks that untrusted data (a backup file or stored JSON) has the shape the app relies on,
 * and returns it typed. Throws an Error naming the first problem found.
 * Missing optional arrays (syncedDevices) are defaulted so older backups still load.
 */
export function validateWorkspaces(input: unknown): PatientWorkspace[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new Error('Backup contains no patient workspaces.');
  }

  const seenIds = new Set<string>();

  return input.map((raw, wi): PatientWorkspace => {
    const where = `Workspace ${wi + 1}`;
    if (!isRecord(raw)) throw new Error(`${where} is not an object.`);

    const profile = raw.profile;
    if (!isRecord(profile)) throw new Error(`${where} has no patient profile.`);
    if (typeof profile.id !== 'string' || !profile.id) {
      throw new Error(`${where} profile has no id.`);
    }
    if (seenIds.has(profile.id)) {
      throw new Error(`${where} duplicates patient id "${profile.id}".`);
    }
    seenIds.add(profile.id);
    for (const f of REQUIRED_NUMERIC_PROFILE_FIELDS) {
      if (!isFiniteNumber(profile[f])) throw new Error(`${where} profile has invalid ${f}.`);
    }

    if (!Array.isArray(raw.entries)) throw new Error(`${where} has no entries list.`);
    raw.entries.forEach((e: unknown, ei: number) => {
      const at = `${where}, entry ${ei + 1}`;
      if (!isRecord(e)) throw new Error(`${at} is not an object.`);
      if (typeof e.id !== 'string' || !e.id) throw new Error(`${at} has no id.`);
      if (typeof e.timestamp !== 'string' || Number.isNaN(new Date(e.timestamp).getTime())) {
        throw new Error(`${at} has an invalid timestamp.`);
      }
      if (typeof e.mealContext !== 'string' || typeof e.source !== 'string') {
        throw new Error(`${at} is missing mealContext or source.`);
      }
      for (const f of OPTIONAL_NUMERIC_ENTRY_FIELDS) {
        if (e[f] !== undefined && !isFiniteNumber(e[f])) {
          throw new Error(`${at} has invalid ${f}.`);
        }
      }
    });

    if (raw.syncedDevices !== undefined && !Array.isArray(raw.syncedDevices)) {
      throw new Error(`${where} has an invalid syncedDevices list.`);
    }
    for (const f of ['savedMeals', 'reminders'] as const) {
      if (raw[f] !== undefined && !Array.isArray(raw[f])) {
        throw new Error(`${where} has an invalid ${f} list.`);
      }
    }

    const cleanProfile: Rec = { ...profile };
    for (const f of REMOVED_PROFILE_FIELDS) delete cleanProfile[f];
    return { ...raw, profile: cleanProfile, syncedDevices: raw.syncedDevices ?? [] } as unknown as PatientWorkspace;
  });
}

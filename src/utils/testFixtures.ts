import type { DiabetesEntry, PatientWorkspace } from '../types/diabetes';
import { createDefaultProfile } from './defaultWorkspace';

function entries(prefix: string, values: number[]): DiabetesEntry[] {
  return values.map((glucoseMmol, i) => ({
    id: `${prefix}-${i}`,
    timestamp: new Date(Date.UTC(2026, 5, 1, 7 + i, 0)).toISOString(),
    glucoseMmol,
    bolusUnits: i === 0 ? 4 : undefined,
    mealContext: 'general',
    source: 'manual',
  }));
}

/** Two synthetic patients for tests. */
export function makeTestWorkspaces(): PatientWorkspace[] {
  return [
    {
      profile: { ...createDefaultProfile(), id: 'patient-a', icrGramsPerUnit: 10, isfMmolPerUnit: 2.5 },
      entries: entries('a', [5.6, 7.8, 9.1]),
      syncedDevices: [],
      savedMeals: [],
      reminders: [],
    },
    {
      profile: { ...createDefaultProfile(), id: 'patient-b' },
      entries: entries('b', [6.2, 11.4]),
      syncedDevices: [],
    },
  ];
}

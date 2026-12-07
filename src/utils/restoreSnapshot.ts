import type { PatientWorkspace } from '../types/diabetes';
import { validateWorkspaces } from './workspaceValidation';

const SNAPSHOT_KEY = 'diabass_uk_pre_restore_snapshot_v1';

export interface RestoreSnapshot {
  savedAt: string;
  workspaces: PatientWorkspace[];
}

/**
 * Keeps one copy of the data a restore is about to replace, so the restore can be undone.
 * Returns false if the copy could not be stored (for example, storage is full); callers
 * should not go ahead with the restore in that case.
 */
export function saveRestoreSnapshot(workspaces: PatientWorkspace[]): boolean {
  try {
    const snapshot: RestoreSnapshot = { savedAt: new Date().toISOString(), workspaces };
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

/** The saved pre-restore copy, or null if there is none or it is unreadable. */
export function loadRestoreSnapshot(): RestoreSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RestoreSnapshot>;
    if (typeof parsed.savedAt !== 'string') return null;
    return { savedAt: parsed.savedAt, workspaces: validateWorkspaces(parsed.workspaces) };
  } catch {
    return null;
  }
}

export function clearRestoreSnapshot(): void {
  try {
    localStorage.removeItem(SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}

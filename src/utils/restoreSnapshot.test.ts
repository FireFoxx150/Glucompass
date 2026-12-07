import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeTestWorkspaces } from './testFixtures';
import {
  clearRestoreSnapshot,
  loadRestoreSnapshot,
  saveRestoreSnapshot,
} from './restoreSnapshot';

function stubStorage(opts: { failWrites?: boolean } = {}) {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (opts.failWrites) throw new Error('QuotaExceededError');
      store.set(k, v);
    },
    removeItem: (k: string) => void store.delete(k),
  });
  return store;
}

afterEach(() => vi.unstubAllGlobals());

describe('restore snapshot', () => {
  beforeEach(() => void stubStorage());

  it('returns null when nothing has been saved', () => {
    expect(loadRestoreSnapshot()).toBeNull();
  });

  it('saves and reloads the data it was given', () => {
    const data = JSON.parse(JSON.stringify(makeTestWorkspaces()));
    expect(saveRestoreSnapshot(data)).toBe(true);
    const snap = loadRestoreSnapshot();
    expect(snap?.workspaces).toEqual(data);
    expect(Number.isNaN(new Date(snap!.savedAt).getTime())).toBe(false);
  });

  it('keeps only the most recent snapshot', () => {
    const [a, b] = JSON.parse(JSON.stringify(makeTestWorkspaces()));
    saveRestoreSnapshot([a]);
    saveRestoreSnapshot([b]);
    expect(loadRestoreSnapshot()?.workspaces).toHaveLength(1);
    expect(loadRestoreSnapshot()?.workspaces[0].profile.id).toBe(b.profile.id);
  });

  it('clears the snapshot', () => {
    saveRestoreSnapshot(JSON.parse(JSON.stringify(makeTestWorkspaces())));
    clearRestoreSnapshot();
    expect(loadRestoreSnapshot()).toBeNull();
  });

  it('ignores a corrupted snapshot', () => {
    localStorage.setItem('diabass_uk_pre_restore_snapshot_v1', '{"savedAt":"x","workspaces":[{}]}');
    expect(loadRestoreSnapshot()).toBeNull();
  });
});

describe('when storage is full', () => {
  it('reports failure so the restore can be stopped', () => {
    stubStorage({ failWrites: true });
    expect(saveRestoreSnapshot(JSON.parse(JSON.stringify(makeTestWorkspaces())))).toBe(false);
  });
});

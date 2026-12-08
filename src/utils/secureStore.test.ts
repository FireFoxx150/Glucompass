import { beforeEach, describe, expect, it } from 'vitest';
import type { PatientWorkspace } from '../types/diabetes';
import { createDefaultWorkspaces } from './defaultWorkspace';
import {
  WORKSPACES_KEY,
  countPlaintextLeftovers,
  disableLock,
  enableLock,
  eraseAllData,
  isLockEnabled,
  isUnlocked,
  lockNow,
  saveEncrypted,
  unlock,
} from './secureStore';

class MemoryStore {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
  dump() { return [...this.m.values()].join('\n'); }
}

const PASS = 'correct horse battery';
let store: MemoryStore;
let data: PatientWorkspace[];

beforeEach(() => {
  lockNow();
  store = new MemoryStore();
  data = createDefaultWorkspaces();
  data[0].profile.fullName = 'Zebediah Secretname';
  store.setItem(WORKSPACES_KEY, JSON.stringify(data));
});

describe('app lock', () => {
  it('leaves no readable health data in storage once enabled', async () => {
    store.setItem('diabass_uk_pre_restore_snapshot_v1', JSON.stringify({ workspaces: data }));
    store.setItem(`${WORKSPACES_KEY}_corrupt_1`, 'Zebediah Secretname');
    expect(countPlaintextLeftovers(store)).toBe(2);
    await enableLock(data, PASS, store);
    expect(isLockEnabled(store)).toBe(true);
    expect(store.dump()).not.toContain('Zebediah');
    expect(countPlaintextLeftovers(store)).toBe(0);
  });

  it('opens with the right passphrase and refuses a wrong one', async () => {
    await enableLock(data, PASS, store);
    lockNow();
    expect(isUnlocked()).toBe(false);
    await expect(unlock('not the passphrase!', store)).rejects.toThrow('Wrong passphrase.');
    expect(isUnlocked()).toBe(false);
    const back = await unlock(PASS, store);
    expect(back[0].profile.fullName).toBe('Zebediah Secretname');
    expect(isUnlocked()).toBe(true);
  });

  it('saves changes encrypted, with a fresh IV each time', async () => {
    await enableLock(data, PASS, store);
    const first = store.getItem(WORKSPACES_KEY);
    data[0].profile.fullName = 'Changed Name';
    await saveEncrypted(data, store);
    expect(store.getItem(WORKSPACES_KEY)).not.toBe(first);
    expect(store.dump()).not.toContain('Changed Name');
    lockNow();
    expect((await unlock(PASS, store))[0].profile.fullName).toBe('Changed Name');
  });

  it('refuses to save while locked and rejects a short passphrase', async () => {
    await expect(enableLock(data, 'short', store)).rejects.toThrow(/at least 12/);
    await enableLock(data, PASS, store);
    lockNow();
    await expect(saveEncrypted(data, store)).rejects.toThrow('locked');
  });

  it('detects tampering', async () => {
    await enableLock(data, PASS, store);
    lockNow();
    const env = JSON.parse(store.getItem(WORKSPACES_KEY)!);
    env.ciphertextB64 = env.ciphertextB64.replace(/.$/, env.ciphertextB64.endsWith('A') ? 'B' : 'A');
    store.setItem(WORKSPACES_KEY, JSON.stringify(env));
    await expect(unlock(PASS, store)).rejects.toThrow('Wrong passphrase.');
  });

  it('turns off by writing the data back in plain form, and can erase when forgotten', async () => {
    await enableLock(data, PASS, store);
    disableLock(data, store);
    expect(isLockEnabled(store)).toBe(false);
    expect(store.getItem(WORKSPACES_KEY)).toContain('Zebediah');
    await enableLock(data, PASS, store);
    lockNow();
    store.setItem('glucompass_units_v1', '{}');
    store.setItem('diabass_uk_a11y_prefs_v1', '{}');
    store.setItem('unrelated_key', 'keep');
    store.setItem(`${WORKSPACES_KEY}_corrupt_5`, 'old');
    eraseAllData(store);
    expect(store.getItem(WORKSPACES_KEY)).toBeNull();
    expect(store.length).toBe(1);
    expect(store.getItem('unrelated_key')).toBe('keep');
    expect(isLockEnabled(store)).toBe(false);
  });
});

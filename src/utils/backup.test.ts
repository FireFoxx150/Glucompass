import { describe, expect, it } from 'vitest';
import type { PatientWorkspace } from '../types/diabetes';
import {
  createEncryptedBackup,
  MIN_PASSPHRASE_LENGTH,
  PBKDF2_ITERATIONS,
  restoreBackupFile,
} from './backupCrypto';
import { createDefaultWorkspaces } from './defaultWorkspace';
import { makeTestWorkspaces } from './testFixtures';
import { validateWorkspaces } from './workspaceValidation';

const PASS = 'correct horse battery';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function plainBackup(workspaces: unknown): string {
  return JSON.stringify({ format: 'DIABASS_UK_LOCAL_V1', exportedAt: 'x', workspaces });
}

describe('validateWorkspaces', () => {
  it('accepts the app’s own first-run data (so saved defaults reload cleanly)', () => {
    const data = createDefaultWorkspaces();
    expect(validateWorkspaces(clone(data))).toHaveLength(data.length);
  });

  it('accepts test workspaces with entries', () => {
    const data = makeTestWorkspaces();
    expect(validateWorkspaces(clone(data))).toHaveLength(data.length);
  });

  it('defaults a missing syncedDevices list', () => {
    const ws = clone(makeTestWorkspaces()[0]) as Partial<PatientWorkspace>;
    delete ws.syncedDevices;
    expect(validateWorkspaces([ws])[0].syncedDevices).toEqual([]);
  });

  it.each([
    ['not an array', {}],
    ['empty', []],
    ['null workspace', [null]],
  ])('rejects %s', (_name, input) => {
    expect(() => validateWorkspaces(input)).toThrow();
  });

  it('rejects an entry with a bad timestamp', () => {
    const data = clone(makeTestWorkspaces());
    data[0].entries[0].timestamp = 'not-a-date';
    expect(() => validateWorkspaces(data)).toThrow(/timestamp/);
  });

  it('rejects non-numeric glucose and insulin values', () => {
    const data = clone(makeTestWorkspaces());
    (data[0].entries[0] as unknown as Record<string, unknown>).glucoseMmol = '6.5';
    expect(() => validateWorkspaces(data)).toThrow(/glucoseMmol/);
  });

  it('rejects an invalid profile target and duplicate patient ids', () => {
    const bad = clone(makeTestWorkspaces());
    (bad[0].profile as unknown as Record<string, unknown>).targetLowMmol = null;
    expect(() => validateWorkspaces(bad)).toThrow(/targetLowMmol/);

    const dup = clone(makeTestWorkspaces());
    dup[1].profile.id = dup[0].profile.id;
    expect(() => validateWorkspaces(dup)).toThrow(/duplicates/);
  });

  it('drops dose-calculator settings saved by older versions', () => {
    const data = clone(makeTestWorkspaces());
    Object.assign(data[0].profile, { icrGramsPerUnit: 10, isfMmolPerUnit: 2.5, diaHours: 4, targetBgMmol: 6 });
    const [loaded] = validateWorkspaces(data);
    expect(loaded.profile).not.toHaveProperty('icrGramsPerUnit');
    expect(loaded.profile).not.toHaveProperty('isfMmolPerUnit');
    expect(loaded.profile).not.toHaveProperty('diaHours');
    expect(loaded.profile).not.toHaveProperty('targetBgMmol');
  });

});

describe('backup round trip', () => {
  it('restores what it encrypted, using the stronger KDF setting', async () => {
    const data = clone(makeTestWorkspaces());
    const envelope = await createEncryptedBackup(data, PASS);
    expect(envelope.iterations).toBe(PBKDF2_ITERATIONS);
    const restored = await restoreBackupFile(JSON.stringify(envelope), PASS);
    expect(restored).toEqual(data);
  });

  it('asks for a passphrase, and rejects a wrong one', async () => {
    const envelope = JSON.stringify(await createEncryptedBackup(makeTestWorkspaces(), PASS));
    await expect(restoreBackupFile(envelope)).rejects.toThrow('PASSPHRASE_REQUIRED');
    await expect(restoreBackupFile(envelope, 'wrong passphrase!!')).rejects.toThrow(/Incorrect passphrase/);
  });

  it('refuses short passphrases when creating a backup', async () => {
    const short = 'x'.repeat(MIN_PASSPHRASE_LENGTH - 1);
    await expect(createEncryptedBackup(makeTestWorkspaces(), short)).rejects.toThrow(/at least/);
  });

  it('still restores older backups made with 100,000 iterations', async () => {
    const data = clone(makeTestWorkspaces());
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(PASS), 'PBKDF2', false, [
      'deriveKey',
    ]);
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt']
    );
    const payload = JSON.stringify({ format: 'DIABASS_UK_LOCAL_V1', exportedAt: 'x', workspaces: data });
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(payload))
    );
    const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
    const legacy = JSON.stringify({
      format: 'DIABASS_UK_ENCRYPTED_V1',
      kdf: 'PBKDF2-SHA256',
      cipher: 'AES-GCM-256',
      iterations: 100000,
      saltB64: b64(salt),
      ivB64: b64(iv),
      ciphertextB64: b64(cipher),
      exportedAt: 'x',
    });
    expect(await restoreBackupFile(legacy, PASS)).toEqual(data);
  });

  it('rejects an absurd iteration count instead of hanging', async () => {
    const envelope = await createEncryptedBackup(makeTestWorkspaces(), PASS);
    const tampered = JSON.stringify({ ...envelope, iterations: 4_000_000_000 });
    await expect(restoreBackupFile(tampered, PASS)).rejects.toThrow(/key-derivation/);
  });
});

describe('restoreBackupFile (plain backups)', () => {
  it('restores a valid plain backup', async () => {
    const data = clone(makeTestWorkspaces());
    expect(await restoreBackupFile(plainBackup(data))).toEqual(data);
  });

  it('rejects malformed workspace data instead of loading it', async () => {
    await expect(restoreBackupFile(plainBackup([{ profile: {}, entries: 5 }]))).rejects.toThrow();
  });

  it('rejects JSON null and unknown formats', async () => {
    await expect(restoreBackupFile('null')).rejects.toThrow(/Unrecognised/);
    await expect(restoreBackupFile('{"format":"other"}')).rejects.toThrow(/Unrecognised/);
  });
});

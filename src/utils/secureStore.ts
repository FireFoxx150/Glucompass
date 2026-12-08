/**
 * Optional app lock: the saved workspaces are encrypted with a key derived from the user's passphrase
 * (PBKDF2-SHA256, AES-256-GCM). The passphrase is never stored. The derived key lives only in memory
 * while the app is unlocked, so closing or locking the app leaves nothing readable in storage.
 */
import type { PatientWorkspace } from '../types/diabetes';
import {
  MIN_PASSPHRASE_LENGTH,
  PBKDF2_ITERATIONS,
  base64ToBytes,
  bytesToBase64,
  deriveAesKey,
  toExactArrayBuffer,
} from './backupCrypto';
import { validateWorkspaces } from './workspaceValidation';

/** Kept with its old prefix so existing data still loads (see docs/development.md). */
export const WORKSPACES_KEY = 'diabass_uk_workspaces_v2';
/** Plain copies of health data the app may have left behind in storage. */
const LEFTOVER_KEYS = [
  'diabass_uk_entries_v1',
  'diabass_uk_profile_v1',
  'diabass_uk_devices_v1',
  'diabass_uk_pre_restore_snapshot_v1',
];
const CORRUPT_PREFIX = `${WORKSPACES_KEY}_corrupt_`;

export const LOCKED_FORMAT = 'GLUCOMPASS_LOCKED_V1';

export interface LockedEnvelope {
  format: typeof LOCKED_FORMAT;
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-GCM-256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

function defaultStore(): Store {
  return globalThis.localStorage;
}

interface Session {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}
let session: Session | null = null;

function readEnvelope(raw: string | null): LockedEnvelope | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<LockedEnvelope>;
    return p && p.format === LOCKED_FORMAT ? (p as LockedEnvelope) : null;
  } catch {
    return null;
  }
}

/** True when the saved data is encrypted, whether or not it is unlocked right now. */
export function isLockEnabled(store: Store = defaultStore()): boolean {
  try {
    return readEnvelope(store.getItem(WORKSPACES_KEY)) !== null;
  } catch {
    return false;
  }
}

/** True while the key is in memory, so saves can be encrypted. */
export function isUnlocked(): boolean {
  return session !== null;
}

/** Forget the key. The app must be unlocked again with the passphrase to read or save anything. */
export function lockNow(): void {
  session = null;
}

async function encryptWith(s: Session, workspaces: PatientWorkspace[]): Promise<LockedEnvelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(workspaces));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toExactArrayBuffer(iv) }, s.key, data);
  return {
    format: LOCKED_FORMAT,
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-GCM-256',
    iterations: s.iterations,
    saltB64: bytesToBase64(s.salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(ct)),
  };
}

/** Plain-text health data left in storage by earlier versions or by recovery copies. */
export function countPlaintextLeftovers(store: Store = defaultStore()): number {
  let n = LEFTOVER_KEYS.filter((k) => store.getItem(k) !== null).length;
  for (let i = 0; i < store.length; i++) {
    if (store.key(i)?.startsWith(CORRUPT_PREFIX)) n++;
  }
  return n;
}

function removePlaintextLeftovers(store: Store): void {
  LEFTOVER_KEYS.forEach((k) => store.removeItem(k));
  const doomed: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(CORRUPT_PREFIX)) doomed.push(k);
  }
  doomed.forEach((k) => store.removeItem(k));
}

function checkPassphrase(passphrase: string): void {
  if (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
}

/** Encrypts the saved data and removes plain copies. The passphrase cannot be recovered if forgotten. */
export async function enableLock(
  workspaces: PatientWorkspace[],
  passphrase: string,
  store: Store = defaultStore()
): Promise<void> {
  checkPassphrase(passphrase);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const next: Session = {
    key: await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS),
    salt,
    iterations: PBKDF2_ITERATIONS,
  };
  const envelope = await encryptWith(next, workspaces);
  // Only once the encrypted copy is safely written do the plain copies go.
  store.setItem(WORKSPACES_KEY, JSON.stringify(envelope));
  session = next;
  removePlaintextLeftovers(store);
}

/** Reads and decrypts the saved data. Throws "Wrong passphrase." if it does not match. */
export async function unlock(
  passphrase: string,
  store: Store = defaultStore()
): Promise<PatientWorkspace[]> {
  const env = readEnvelope(store.getItem(WORKSPACES_KEY));
  if (!env) throw new Error('No locked data found.');
  if (!Number.isInteger(env.iterations) || env.iterations < 1 || env.iterations > 10_000_000) {
    throw new Error('Locked data is damaged.');
  }
  const salt = base64ToBytes(env.saltB64);
  const key = await deriveAesKey(passphrase, salt, env.iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toExactArrayBuffer(base64ToBytes(env.ivB64)) },
      key,
      toExactArrayBuffer(base64ToBytes(env.ciphertextB64))
    );
  } catch {
    throw new Error('Wrong passphrase.');
  }
  const workspaces = validateWorkspaces(JSON.parse(new TextDecoder().decode(plain)));
  session = { key, salt, iterations: env.iterations };
  return workspaces;
}

/** Saves encrypted with the key held in memory. */
export async function saveEncrypted(
  workspaces: PatientWorkspace[],
  store: Store = defaultStore()
): Promise<void> {
  if (!session) throw new Error('The app is locked.');
  store.setItem(WORKSPACES_KEY, JSON.stringify(await encryptWith(session, workspaces)));
}

/** Turns the lock off and writes the data back in plain form. Only possible while unlocked. */
export function disableLock(workspaces: PatientWorkspace[], store: Store = defaultStore()): void {
  if (!session) throw new Error('Unlock the app first.');
  store.setItem(WORKSPACES_KEY, JSON.stringify(workspaces));
  session = null;
}

/**
 * Erases everything Glucompass keeps in this storage: workspaces, recovery copies, unit and display
 * choices. Used by "Erase all data" and when the passphrase is forgotten. The caller should reload the
 * page afterwards so nothing stays in memory.
 */
export function eraseAllData(store: Store = defaultStore()): void {
  const doomed: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && (k.startsWith('diabass_uk_') || k.startsWith('glucompass_'))) doomed.push(k);
  }
  doomed.forEach((k) => store.removeItem(k));
  session = null;
}

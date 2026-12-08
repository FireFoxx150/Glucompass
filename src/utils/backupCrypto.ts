import type { PatientWorkspace } from '../types/diabetes';
import { validateWorkspaces } from './workspaceValidation';

export const MIN_PASSPHRASE_LENGTH = 12;
/** OWASP-recommended work factor for PBKDF2-HMAC-SHA256. Older backups carry their own count. */
export const PBKDF2_ITERATIONS = 600000;
const MAX_ACCEPTED_ITERATIONS = 10_000_000;

export interface EncryptedBackupEnvelope {
  format: 'DIABASS_UK_ENCRYPTED_V1';
  kdf: 'PBKDF2-SHA256';
  cipher: 'AES-GCM-256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  exportedAt: string;
}

export interface PlainBackupEnvelope {
  format: 'DIABASS_UK_LOCAL_V1';
  exportedAt: string;
  workspaces: PatientWorkspace[];
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function toExactArrayBuffer(u8: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(u8.byteLength);
  copy.set(u8);
  return copy.buffer;
}

export async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number) {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toExactArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createEncryptedBackup(
  workspaces: PatientWorkspace[],
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  if (!passphrase || passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`);
  }
  const iterations = PBKDF2_ITERATIONS;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);

  const payload: PlainBackupEnvelope = {
    format: 'DIABASS_UK_LOCAL_V1',
    exportedAt: new Date().toISOString(),
    workspaces,
  };
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
    key,
    encoded
  );

  return {
    format: 'DIABASS_UK_ENCRYPTED_V1',
    kdf: 'PBKDF2-SHA256',
    cipher: 'AES-GCM-256',
    iterations,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(encryptedBuf)),
    exportedAt: new Date().toISOString(),
  };
}

export async function restoreBackupFile(
  rawJsonText: string,
  passphrase?: string
): Promise<PatientWorkspace[]> {
  const parsed = JSON.parse(rawJsonText) as
    | Partial<PlainBackupEnvelope>
    | Partial<EncryptedBackupEnvelope>;

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('Unrecognised Glucompass backup file format.');
  }

  if (
    parsed.format === 'DIABASS_UK_LOCAL_V1' &&
    'workspaces' in parsed &&
    Array.isArray(parsed.workspaces)
  ) {
    return validateWorkspaces(parsed.workspaces);
  }

  if (parsed.format === 'DIABASS_UK_ENCRYPTED_V1') {
    if (!passphrase) {
      throw new Error('PASSPHRASE_REQUIRED');
    }
    const enc = parsed as Partial<EncryptedBackupEnvelope>;
    const salt = base64ToBytes(enc.saltB64 || '');
    const iv = base64ToBytes(enc.ivB64 || '');
    const cipherBytes = base64ToBytes(enc.ciphertextB64 || '');
    const iterations = enc.iterations || 100000;
    if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ACCEPTED_ITERATIONS) {
      throw new Error('Backup has an invalid key-derivation setting.');
    }
    const key = await deriveAesKey(passphrase, salt, iterations);

    let decoded: string;
    try {
      const decryptedBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: toExactArrayBuffer(iv) },
        key,
        toExactArrayBuffer(cipherBytes)
      );
      decoded = new TextDecoder().decode(decryptedBuf);
    } catch {
      throw new Error('Incorrect passphrase or corrupted encrypted backup.');
    }
    let inner: Partial<PlainBackupEnvelope>;
    try {
      inner = JSON.parse(decoded) as Partial<PlainBackupEnvelope>;
    } catch {
      throw new Error('Corrupted archive structure.');
    }
    return validateWorkspaces(inner.workspaces);
  }

  throw new Error('Unrecognised Glucompass backup file format.');
}

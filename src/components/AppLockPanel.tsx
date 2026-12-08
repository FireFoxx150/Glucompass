import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import type { PatientWorkspace } from '../types/diabetes';
import { MIN_PASSPHRASE_LENGTH } from '../utils/backupCrypto';
import { countPlaintextLeftovers, disableLock, enableLock, isLockEnabled } from '../utils/secureStore';

interface AppLockPanelProps {
  workspaces: PatientWorkspace[];
  onLock: () => void;
  onChanged: () => void;
}

export const AppLockPanel: React.FC<AppLockPanelProps> = ({ workspaces, onLock, onChanged }) => {
  const enabled = isLockEnabled();
  const [pass, setPass] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);

  const turnOn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pass !== again) {
      setMsg({ tone: 'error', text: 'The two passphrases do not match.' });
      return;
    }
    setBusy(true);
    try {
      await enableLock(workspaces, pass);
      setPass('');
      setAgain('');
      setMsg({ tone: 'success', text: 'App lock is on. Your data is now encrypted on this computer.' });
      onChanged();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not turn on the lock.' });
    }
    setBusy(false);
  };

  const turnOff = () => {
    try {
      disableLock(workspaces);
      setConfirmOff(false);
      setMsg({ tone: 'success', text: 'App lock is off. Your data is stored without encryption again.' });
      onChanged();
    } catch (err) {
      setMsg({ tone: 'error', text: err instanceof Error ? err.message : 'Could not turn off the lock.' });
    }
  };

  const leftovers = enabled ? 0 : countPlaintextLeftovers();

  return (
    <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 text-xs">
      <div className="flex items-center gap-2 font-semibold uppercase tracking-wider text-slate-600">
        <Lock className="h-4 w-4 text-teal-700" />
        App lock (encrypt data on this computer)
      </div>
      {enabled ? (
        <div className="space-y-2">
          <p className="text-slate-600">
            On. Your data is encrypted (AES-256-GCM) and the app asks for the passphrase each time it starts. It also
            locks after 15 minutes without use. Export an encrypted backup too: a forgotten passphrase cannot be
            recovered.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onLock}
              className="rounded-md bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
            >
              Lock now
            </button>
            {!confirmOff ? (
              <button
                type="button"
                onClick={() => setConfirmOff(true)}
                className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Turn off…
              </button>
            ) : (
              <button
                type="button"
                onClick={turnOff}
                className="rounded-md bg-rose-700 px-3 py-1.5 font-medium text-white"
              >
                Confirm: store my data without encryption
              </button>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={turnOn} className="space-y-2">
          <p className="text-slate-600">
            Off. Your data is stored on this computer without encryption, so anyone who can open your user account can
            read it. Turn the lock on to protect it with a passphrase. Nothing can recover a forgotten passphrase, so
            keep an encrypted backup.
          </p>
          {leftovers > 0 && (
            <p className="text-amber-700">
              Turning it on also deletes {leftovers} old unencrypted {leftovers > 1 ? 'copies' : 'copy'} of your data
              (earlier-version data or recovery copies).
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="password"
              autoComplete="new-password"
              aria-label="New passphrase"
              placeholder={`Passphrase (${MIN_PASSPHRASE_LENGTH}+ characters)`}
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              className="rounded border border-slate-300 px-3 py-1.5 text-slate-900"
            />
            <input
              type="password"
              autoComplete="new-password"
              aria-label="Repeat passphrase"
              placeholder="Repeat passphrase"
              value={again}
              onChange={(e) => setAgain(e.target.value)}
              className="rounded border border-slate-300 px-3 py-1.5 text-slate-900"
            />
          </div>
          <button
            type="submit"
            disabled={busy || pass.length === 0}
            className="rounded-md bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800 disabled:opacity-50"
          >
            {busy ? 'Encrypting…' : 'Turn on app lock'}
          </button>
        </form>
      )}
      {msg && (
        <p role="status" className={msg.tone === 'error' ? 'text-rose-700' : 'text-emerald-700'}>
          {msg.text}
        </p>
      )}
    </div>
  );
};

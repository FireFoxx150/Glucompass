import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import type { PatientWorkspace } from '../types/diabetes';
import { eraseAllData, unlock } from '../utils/secureStore';

interface LockScreenProps {
  onUnlocked: (workspaces: PatientWorkspace[]) => void;
}

export const LockScreen: React.FC<LockScreenProps> = ({ onUnlocked }) => {
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      onUnlocked(await unlock(passphrase));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unlock.');
      setBusy(false);
    }
  };

  const erase = () => {
    eraseAllData();
    window.location.reload();
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-2">
          <Lock className="h-5 w-5 text-sky-700" />
          <h1 className="text-base font-semibold text-slate-900">Glucompass is locked</h1>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Your data is encrypted on this computer. Enter your passphrase to open it.
        </p>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Passphrase
            <input
              type="password"
              autoFocus
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              className="mt-1 w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </label>
          {error && (
            <p role="alert" className="text-xs text-rose-700">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || passphrase.length === 0}
            className="w-full rounded-md bg-sky-700 px-3 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50"
          >
            {busy ? 'Unlocking…' : 'Unlock'}
          </button>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-3 text-xs">
          {!forgot ? (
            <button type="button" onClick={() => setForgot(true)} className="text-slate-500 underline">
              Forgot your passphrase?
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-slate-700">
                The passphrase cannot be recovered, by anyone. If you have an exported backup you can erase this
                device and restore from it. Otherwise the data is lost.
              </p>
              <label className="block text-slate-700">
                Type ERASE to delete all Glucompass data on this device
                <input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-slate-900"
                />
              </label>
              <button
                type="button"
                disabled={confirmText !== 'ERASE'}
                onClick={erase}
                className="rounded-md bg-rose-700 px-3 py-1.5 font-medium text-white disabled:opacity-40"
              >
                Erase data on this device
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
};

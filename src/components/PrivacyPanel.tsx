import React, { useState } from 'react';
import { ShieldCheck, Trash2 } from 'lucide-react';
import { eraseAllData } from '../utils/secureStore';

/** Plain-language privacy notice (the full text is PRIVACY.md) and the erase-everything control. */
export const PrivacyPanel: React.FC = () => {
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState('');

  const erase = () => {
    eraseAllData();
    window.location.reload();
  };

  return (
    <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 text-xs">
      <div className="flex items-center gap-2 font-semibold uppercase tracking-wider text-slate-600">
        <ShieldCheck className="h-4 w-4 text-teal-700" />
        Privacy &amp; erasing your data
      </div>

      <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer font-medium text-slate-800">Privacy notice</summary>
        <div className="mt-2 space-y-2 text-slate-700">
          <p>
            <strong>Nothing is sent anywhere.</strong> Your readings, doses and profile are stored on this computer
            only. There is no server, account, analytics or update check, and the app refuses every network request
            that is not to its own files.
          </p>
          <p>
            <strong>The developer never receives your data</strong>, so is not a data controller or processor for it.
            If a clinic or practice uses Glucompass with patients&apos; data, that organisation is the controller.
          </p>
          <p>
            <strong>Encryption.</strong> The app lock encrypts stored data with a key from your passphrase (PBKDF2,
            600,000 rounds, AES-256-GCM). The passphrase is never stored and cannot be recovered. Encrypted backups use
            the same method.
          </p>
          <p>
            <strong>Limits.</strong> Without the lock, data is stored unencrypted. Even with it, deleted unencrypted
            text can linger in the browser database&apos;s files until overwritten, so turn on full-disk encryption
            too. The lock does not protect against someone running programs as you while the app is open.
          </p>
          <p>
            <strong>Your rights.</strong> Export your data any time (CSV, Excel, JSON, encrypted backup), edit or
            delete entries, or erase everything below. Full text: PRIVACY.md in the project repository.
          </p>
        </div>
      </details>

      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-rose-200 bg-white px-3 py-1.5 font-medium text-rose-700 hover:bg-rose-50"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Erase all data on this computer…
        </button>
      ) : (
        <div className="space-y-2 rounded-md border border-rose-200 bg-rose-50 p-3">
          <p className="text-rose-900">
            This permanently deletes every patient profile, reading, backup copy and setting Glucompass keeps on this
            computer, including the app lock. It cannot be undone. Export a backup first if you want to keep anything.
          </p>
          <label className="block text-rose-900">
            Type ERASE to confirm
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="mt-1 w-full rounded border border-rose-300 bg-white px-2 py-1.5 text-slate-900"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={text !== 'ERASE'}
              onClick={erase}
              className="rounded-md bg-rose-700 px-3 py-1.5 font-medium text-white disabled:opacity-40"
            >
              Erase everything
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirming(false);
                setText('');
              }}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

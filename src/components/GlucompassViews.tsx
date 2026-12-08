import React, { useMemo, useRef, useState } from 'react';
import { AppLockPanel } from './AppLockPanel';
import { PrivacyPanel } from './PrivacyPanel';
import { formatGlucose, formatGlucoseRange, formatWeight, weightUnitLabel } from '../utils/units';
import { Download, Lock, Plus, ShieldCheck, Trash2, Upload, UserCheck, X } from 'lucide-react';
import type { DiabetesEntry, PatientProfile, PatientWorkspace } from '../types/diabetes';
import {
  buildCalendarHeatmap,
  buildSevenDayGrid,
  formatNhsNumber,
  formatDateTime,
} from '../utils/ukClinical';
import {
  createEncryptedBackup,
  restoreBackupFile,
  type PlainBackupEnvelope,
} from '../utils/backupCrypto';
import {
  clearRestoreSnapshot,
  loadRestoreSnapshot,
  saveRestoreSnapshot,
} from '../utils/restoreSnapshot';
import { exportEntriesToCsv } from '../utils/csvExport';

export const SevenDayGlucompassGrid: React.FC<{
  entries: DiabetesEntry[];
  profile: PatientProfile;
}> = ({ entries, profile }) => {
  const rows = useMemo(() => buildSevenDayGrid(entries), [entries]);

  const slotCols: Array<{
    key: keyof (typeof rows)[number]['slots'];
    label: string;
    hours: string;
  }> = [
    { key: 'night', label: 'Night', hours: '00–06' },
    { key: 'breakfast', label: 'Breakfast', hours: '06–09' },
    { key: 'post_breakfast', label: 'Post-Bfast', hours: '09–11' },
    { key: 'lunch', label: 'Lunch', hours: '11–14' },
    { key: 'post_lunch', label: 'Post-Lunch', hours: '14–17' },
    { key: 'dinner', label: 'Dinner', hours: '17–21' },
    { key: 'bedtime', label: 'Bedtime', hours: '21–24' },
  ];

  const getBgClass = (bg?: number) => {
    if (bg === undefined) return 'text-slate-300';
    if (bg < profile.targetLowMmol) return 'text-rose-700 font-semibold';
    if (bg > profile.targetHighMmol) return 'text-amber-700 font-semibold';
    return 'text-emerald-700 font-semibold';
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
            <th className="py-2.5 pl-4 pr-3 font-medium">Day</th>
            {slotCols.map((c) => (
              <th key={c.key} className="py-2.5 px-2.5 font-medium text-center">
                <div>{c.label}</div>
                <div className="font-mono text-[10px] font-normal text-slate-400">{c.hours}</div>
              </th>
            ))}
            <th className="py-2.5 px-3 font-medium text-right">Basal / TDD</th>
            <th className="py-2.5 pl-2 pr-4 font-medium text-right">Mean BG</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
          {rows.map((row) => (
            <tr key={row.dateKey} className="hover:bg-slate-50/70">
              <td className="py-2.5 pl-4 pr-3 whitespace-nowrap">
                <div className="font-sans font-semibold text-slate-900">{row.weekday}</div>
                <div className="text-[11px] text-slate-500">{row.ukDate}</div>
              </td>
              {slotCols.map((c) => {
                const cell = row.slots[c.key];
                return (
                  <td
                    key={c.key}
                    className="border-l border-slate-100 py-2 px-2 text-center align-top"
                  >
                    <div className={`text-xs ${getBgClass(cell.bg)}`}>
                      {cell.bg !== undefined ? formatGlucose(cell.bg) : '—'}
                    </div>
                    {(cell.bolus !== undefined || cell.carbs !== undefined) && (
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        {cell.bolus !== undefined ? (
                          <span className="text-indigo-700">{cell.bolus}U</span>
                        ) : null}
                        {cell.bolus !== undefined && cell.carbs !== undefined ? ' · ' : ''}
                        {cell.carbs !== undefined ? `${cell.carbs}g` : null}
                      </div>
                    )}
                  </td>
                );
              })}
              <td className="border-l border-slate-100 py-2.5 px-3 text-right whitespace-nowrap">
                <span className="text-teal-700">{row.basalTotal}U</span>
                <span className="text-slate-400"> / </span>
                <span className="font-semibold text-slate-900">{row.tddTotal}U</span>
              </td>
              <td className="py-2.5 pl-2 pr-4 text-right font-semibold text-slate-900 whitespace-nowrap">
                {row.meanBg !== null ? formatGlucose(row.meanBg) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const MonthlyCalendarHeatmap: React.FC<{
  entries: DiabetesEntry[];
  profile: PatientProfile;
}> = ({ entries, profile }) => {
  const cells = useMemo(() => buildCalendarHeatmap(entries, profile, 35), [entries, profile]);

  const getCellStyle = (inRangePct: number | null, hypoCount: number) => {
    if (inRangePct === null) return 'border-slate-200 bg-slate-50/70 text-slate-400';
    if (hypoCount >= 2 || inRangePct < 50) return 'border-rose-200 bg-rose-50 text-slate-900';
    if (inRangePct < 70) return 'border-amber-200 bg-amber-50/80 text-slate-900';
    return 'border-emerald-200 bg-emerald-50/80 text-slate-900';
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>35-day rolling glycaemic adherence calendar (UK target {formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol, true)})</span>
        <div className="flex items-center gap-4 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-emerald-300 bg-emerald-100" />
            ≥70% TIR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-amber-300 bg-amber-100" />
            50–69% TIR
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-xs border border-rose-300 bg-rose-100" />
            &lt;50% or ≥2 Hypos
          </span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 lg:grid-cols-7">
        {cells.map((cell) => (
          <div
            key={cell.dateKey}
            className={`rounded-md border p-2.5 text-xs ${getCellStyle(
              cell.inRangePct,
              cell.hypoCount
            )}`}
          >
            <div className="flex items-center justify-between font-mono text-[11px]">
              <span className="font-semibold">{cell.ukDate.slice(0, 5)}</span>
              {cell.hypoCount > 0 && (
                <span className="font-semibold text-rose-700">{cell.hypoCount} hypo</span>
              )}
            </div>
            <div className="mt-1.5 font-mono text-sm font-semibold tabular-nums">
              {cell.meanMmol !== null ? formatGlucose(cell.meanMmol, true) : 'No BG'}
            </div>
            <div className="mt-0.5 flex items-center justify-between font-mono text-[11px] text-slate-600 tabular-nums">
              <span>{cell.inRangePct !== null ? `${cell.inRangePct}% TIR` : '—'}</span>
              <span>{cell.tddUnits > 0 ? `${cell.tddUnits}U` : ''}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const VitalsAndKetonesPanel: React.FC<{
  entries: DiabetesEntry[];
}> = ({ entries }) => {
  const vitalRows = useMemo(
    () =>
      [...entries]
        .filter(
          (e) =>
            e.ketonesMmol !== undefined ||
            e.bpSystolic !== undefined ||
            e.weightKg !== undefined ||
            e.activityMinutes !== undefined ||
            Boolean(e.oralMedName)
        )
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()),
    [entries]
  );

  if (vitalRows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
        No blood pressure, weight, ketone, activity, or oral medication records logged yet. Use &ldquo;Add Entry&rdquo; or CSV Import to add clinical vitals.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <th className="py-2.5 pl-4 pr-3 font-medium">UK Timestamp</th>
            <th className="py-2.5 px-3 font-medium text-right">Ketones (mmol/L)</th>
            <th className="py-2.5 px-3 font-medium text-right">Blood Pressure</th>
            <th className="py-2.5 px-3 font-medium text-right">Weight ({weightUnitLabel()})</th>
            <th className="py-2.5 px-3 font-medium text-right">Activity</th>
            <th className="py-2.5 px-3 font-medium">Oral Medication</th>
            <th className="py-2.5 pl-3 pr-4 font-medium">Notes</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {vitalRows.map((row) => {
            const k = row.ketonesMmol;
            const kClass =
              k !== undefined
                ? k >= 1.5
                  ? 'text-rose-700 font-semibold'
                  : k >= 0.6
                    ? 'text-amber-700 font-semibold'
                    : 'text-emerald-700'
                : 'text-slate-400';
            return (
              <tr key={row.id} className="hover:bg-slate-50/70">
                <td className="py-2.5 pl-4 pr-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                  {formatDateTime(row.timestamp)}
                </td>
                <td className={`py-2.5 px-3 text-right font-mono tabular-nums ${kClass}`}>
                  {k !== undefined ? `${k.toFixed(1)}` : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                  {row.bpSystolic !== undefined && row.bpDiastolic !== undefined
                    ? `${row.bpSystolic}/${row.bpDiastolic}${row.pulseBpm ? ` (${row.pulseBpm} bpm)` : ''}`
                    : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-800">
                  {row.weightKg !== undefined ? formatWeight(row.weightKg) : '—'}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                  {row.activityMinutes !== undefined
                    ? `${row.activityMinutes} min${row.activityIntensity ? ` · ${row.activityIntensity}` : ''}`
                    : '—'}
                </td>
                <td className="py-2.5 px-3 text-slate-700">
                  {row.oralMedName
                    ? `${row.oralMedName}${row.oralMedDose ? ` ${row.oralMedDose}` : ''}`
                    : '—'}
                </td>
                <td className="py-2.5 pl-3 pr-4 text-slate-600">{row.notes || '—'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

interface BackupAndPatientsModalProps {
  workspaces: PatientWorkspace[];
  activePatientId: string;
  onSelectPatient: (id: string) => void;
  onCreatePatient: (profile: PatientProfile) => void;
  onDeletePatient: (id: string) => void;
  onRestoreWorkspaces: (next: PatientWorkspace[]) => void;
  onLock: () => void;
  onLockChanged: () => void;
  onClose: () => void;
}

export const BackupAndPatientsModal: React.FC<BackupAndPatientsModalProps> = ({
  workspaces,
  activePatientId,
  onSelectPatient,
  onCreatePatient,
  onDeletePatient,
  onRestoreWorkspaces,
  onLock,
  onLockChanged,
  onClose,
}) => {
  const [newName, setNewName] = useState('');
  const [newNhs, setNewNhs] = useState('');
  const [newDob, setNewDob] = useState('1980-01-01');
  const [newType, setNewType] = useState<PatientProfile['diabetesType']>('Type 1');

  const [passphrase, setPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState(loadRestoreSnapshot);
  const [pendingRestore, setPendingRestore] = useState<{
    workspaces: PatientWorkspace[];
    source: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(
    null
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const profile: PatientProfile = {
      id: `patient-${Date.now()}`,
      fullName: newName.trim(),
      nhsNumber: formatNhsNumber(newNhs || '000 000 0000'),
      dateOfBirth: newDob,
      gpPractice: 'UK NHS Primary Care Practice',
      clinicianName: 'GP / Diabetes Specialist Nurse',
      clinicHeaderBrand: 'NHS Primary Care Diabetes Summary',
      diabetesType: newType,
      regimen: newType === 'Type 1' ? 'MDI Basal-Bolus' : 'Basal + Oral',
      rapidInsulin: newType === 'Type 1' ? 'NovoRapid' : 'None',
      basalInsulin: 'Tresiba',
      targetPreset: 'nice_standard',
      targetLowMmol: 3.9,
      targetHighMmol: 10.0,
      fastingTargetLow: 5.0,
      fastingTargetHigh: 7.0,
    };
    onCreatePatient(profile);
    setNewName('');
    setNewNhs('');
    setStatusMsg({ tone: 'success', text: `Created local patient profile: ${profile.fullName}.` });
  };

  const handleExportPlain = () => {
    const payload: PlainBackupEnvelope = {
      format: 'DIABASS_UK_LOCAL_V1',
      exportedAt: new Date().toISOString(),
      workspaces,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glucompass-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMsg({ tone: 'success', text: 'Local JSON backup downloaded.' });
  };

  const handleExportActiveCsv = () => {
    const activeWs =
      workspaces.find((w) => w.profile.id === activePatientId) ?? workspaces[0];
    if (!activeWs) return;
    const count = exportEntriesToCsv(activeWs.entries, activeWs.profile);
    setStatusMsg({
      tone: 'success',
      text: `Exported ${count} health entries for ${activeWs.profile.fullName} as CSV.`,
    });
  };

  const handleExportEncrypted = async () => {
    try {
      const envelope = await createEncryptedBackup(workspaces, passphrase);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `glucompass-encrypted-${new Date().toISOString().slice(0, 10)}.glucompass.json`;
      a.click();
      URL.revokeObjectURL(url);
      setPassphrase('');
      setStatusMsg({
        tone: 'success',
        text: 'AES-256-GCM encrypted backup exported locally.',
      });
    } catch (err) {
      setStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Encryption failed.',
      });
    }
  };

  const handleRestoreFile = async (file: File) => {
    setStatusMsg(null);
    const raw = await file.text();
    try {
      const restored = await restoreBackupFile(raw, restorePassphrase || undefined);
      setPendingEncryptedRaw(null);
      setRestorePassphrase('');
      setPendingRestore({ workspaces: restored, source: file.name });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Restore failed.';
      if (msg === 'PASSPHRASE_REQUIRED') {
        setPendingEncryptedRaw(raw);
        setStatusMsg({
          tone: 'error',
          text: 'This backup is AES-256-GCM encrypted. Enter the passphrase below and click Decrypt & Restore.',
        });
      } else {
        setStatusMsg({ tone: 'error', text: msg });
      }
    }
  };

  const handleDecryptPending = async () => {
    if (!pendingEncryptedRaw) return;
    try {
      const restored = await restoreBackupFile(pendingEncryptedRaw, restorePassphrase);
      setPendingEncryptedRaw(null);
      setRestorePassphrase('');
      setPendingRestore({ workspaces: restored, source: 'the encrypted backup' });
    } catch (err) {
      setStatusMsg({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Incorrect passphrase.',
      });
    }
  };

  const handleConfirmRestore = () => {
    if (!pendingRestore) return;
    // Keep a copy of what is about to be replaced; if that fails, do not overwrite anything.
    if (!saveRestoreSnapshot(workspaces)) {
      setStatusMsg({
        tone: 'error',
        text: 'Could not save a safety copy of your current data (browser storage is full), so nothing was replaced. Export a backup, free some space, then try again.',
      });
      setPendingRestore(null);
      return;
    }
    setSnapshot(loadRestoreSnapshot());
    onRestoreWorkspaces(pendingRestore.workspaces);
    setStatusMsg({
      tone: 'success',
      text: `Restored ${pendingRestore.workspaces.length} patient workspace(s) from ${pendingRestore.source}. Your previous data was kept and can be undone below.`,
    });
    setPendingRestore(null);
  };

  const handleUndoRestore = () => {
    if (!snapshot) return;
    onRestoreWorkspaces(snapshot.workspaces);
    clearRestoreSnapshot();
    setSnapshot(null);
    setStatusMsg({
      tone: 'success',
      text: `Undid the restore: your data from ${new Date(snapshot.savedAt).toLocaleString()} is back.`,
    });
  };

  const countEntries = (list: PatientWorkspace[]) =>
    list.reduce((sum, w) => sum + w.entries.length, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pro-modal-title"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 id="pro-modal-title" className="text-base font-semibold text-slate-900">
              Patient Profiles &amp; Local Encrypted Backup (GDPR)
            </h2>
            <p className="text-xs text-slate-500">
              All records stay locally in your browser with zero cloud accounts or registration.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {statusMsg && (
          <div
            className={`mt-4 rounded border px-3 py-2 text-xs ${
              statusMsg.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        {snapshot && !pendingRestore && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <span>
              Your data from before the last restore (
              {new Date(snapshot.savedAt).toLocaleString()}; {snapshot.workspaces.length}{' '}
              patient(s), {countEntries(snapshot.workspaces)} entries) is kept for undo.
            </span>
            <button
              type="button"
              onClick={handleUndoRestore}
              className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
            >
              Undo restore
            </button>
          </div>
        )}

        {pendingRestore && (
          <div
            role="alertdialog"
            aria-labelledby="restore-confirm-title"
            className="mt-3 space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900"
          >
            <div id="restore-confirm-title" className="font-semibold">
              Replace your current data with {pendingRestore.source}?
            </div>
            <p>
              This will overwrite everything stored in this browser (
              {workspaces.length} patient(s), {countEntries(workspaces)} entries) with the backup (
              {pendingRestore.workspaces.length} patient(s), {countEntries(pendingRestore.workspaces)}{' '}
              entries). A copy of your current data is saved first, so you can undo this afterwards.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="rounded bg-rose-700 px-3 py-1.5 font-medium text-white hover:bg-rose-800"
              >
                Replace my data
              </button>
              <button
                type="button"
                onClick={() => setPendingRestore(null)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Patient Switcher */}
        <div className="mt-5 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Local Patient Workspaces ({workspaces.length})
          </h3>
          <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {workspaces.map((ws) => {
              const isActive = ws.profile.id === activePatientId;
              return (
                <div
                  key={ws.profile.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">
                      {ws.profile.fullName}{' '}
                      <span className="font-mono font-normal text-slate-500">
                        · NHS {ws.profile.nhsNumber}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {ws.profile.diabetesType} · {ws.profile.regimen} · {ws.entries.length} records
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectPatient(ws.profile.id);
                        onClose();
                      }}
                      className={`inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-sky-700 text-white hover:bg-sky-800'
                      }`}
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {isActive ? 'Active' : 'Switch'}
                    </button>
                    {workspaces.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeletePatient(ws.profile.id)}
                        aria-label={`Remove ${ws.profile.fullName}`}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Patient */}
          <form onSubmit={handleCreate} className="grid grid-cols-1 gap-2 sm:grid-cols-4 pt-1 text-xs">
            <input
              type="text"
              placeholder="New patient name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
            />
            <input
              type="text"
              placeholder="NHS No. (optional)"
              value={newNhs}
              onChange={(e) => setNewNhs(formatNhsNumber(e.target.value))}
              className="rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
            />
            <input
              type="date"
              value={newDob}
              onChange={(e) => setNewDob(e.target.value)}
              className="rounded border border-slate-200 px-2 py-1.5 font-mono text-slate-900"
            />
            <div className="flex gap-1.5">
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as PatientProfile['diabetesType'])}
                className="flex-1 rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
              >
                <option value="Type 1">Type 1</option>
                <option value="Type 2">Type 2</option>
                <option value="Gestational">Gestational</option>
              </select>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1.5 font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </form>
        </div>

        <AppLockPanel workspaces={workspaces} onLock={onLock} onChanged={onLockChanged} />

        <PrivacyPanel />

        {/* Local Encrypted Backup & Restore */}
        <div className="mt-6 space-y-3 border-t border-slate-200 pt-4 text-xs">
          <div className="flex items-center gap-2 font-semibold uppercase tracking-wider text-slate-600">
            <ShieldCheck className="h-4 w-4 text-teal-700" />
            Local Backup &amp; AES-256-GCM Encrypted Archive
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-slate-200 p-3.5 space-y-2.5">
              <div className="font-medium text-slate-800">Export Local Archive</div>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Passphrase (min 12 characters)"
                className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleExportEncrypted}
                  className="inline-flex items-center gap-1.5 rounded bg-sky-700 px-3 py-1.5 font-medium text-white hover:bg-sky-800"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Encrypted Backup
                </button>
                <button
                  type="button"
                  onClick={handleExportPlain}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  Plain JSON
                </button>
                <button
                  type="button"
                  onClick={handleExportActiveCsv}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5 text-teal-700" />
                  Export Data (CSV)
                </button>
              </div>
            </div>

            <div className="rounded-md border border-slate-200 p-3.5 space-y-2.5">
              <div className="font-medium text-slate-800">Restore from Backup File</div>
              <input
                ref={fileRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleRestoreFile(f);
                  e.target.value = '';
                }}
              />
              <input
                type="password"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                placeholder="Passphrase (if encrypted)"
                className="w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Select Backup File
                </button>
                {pendingEncryptedRaw && (
                  <button
                    type="button"
                    onClick={handleDecryptPending}
                    className="rounded bg-teal-700 px-3 py-1.5 font-medium text-white hover:bg-teal-800"
                  >
                    Decrypt &amp; Restore
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

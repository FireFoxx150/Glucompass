/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Accessibility, Bell, Moon, Plus, Sun } from 'lucide-react';
import type {
  ActiveReminder,
  AppView,
  DiabetesEntry,
  PatientProfile,
  PatientWorkspace,
  SavedMeal,
  SyncedDeviceRecord,
} from './types/diabetes';
import { calculateClinicalMetrics } from './utils/ukClinical';
import { createDefaultWorkspaces } from './utils/defaultWorkspace';
import { validateWorkspaces } from './utils/workspaceValidation';
import { DEFAULT_SAVED_MEALS } from './utils/personalTools';
import {
  applyAccessibilityPrefsToDom,
  loadAccessibilityPrefs,
  saveAccessibilityPrefs,
  type AccessibilityPrefs,
} from './utils/accessibility';
import { OverviewView } from './components/OverviewView';
import { LogbookView } from './components/LogbookView';
import { DeviceSyncView } from './components/DeviceSyncView';
import { CsvImportView } from './components/CsvImportView';
import { GpReportView } from './components/GpReportView';
import { AddEntryModal } from './components/AddEntryModal';
import { BackupAndPatientsModal } from './components/GlucompassViews';
import { AccessibilityModal } from './components/AccessibilityModal';
import { useUnitPrefs } from './utils/units';
import { entryFingerprint } from './utils/entryFingerprint';
import { WORKSPACES_KEY, isLockEnabled, isUnlocked, lockNow, saveEncrypted } from './utils/secureStore';
import { LockScreen } from './components/LockScreen';

/** Minutes without any activity before a locked-capable app locks itself again. */
const IDLE_LOCK_MINUTES = 15;

const STORAGE_KEYS = {
  workspaces: WORKSPACES_KEY,
  activeId: 'diabass_uk_active_patient_v2',
  legacyEntries: 'diabass_uk_entries_v1',
  legacyProfile: 'diabass_uk_profile_v1',
  legacyDevices: 'diabass_uk_devices_v1',
};

interface InitialLoad {
  workspaces: PatientWorkspace[];
  /** Set when stored data could not be read; the original text is kept under `quarantineKey`. */
  problem?: string;
}

function loadInitialWorkspaces(unlocked: PatientWorkspace[] | null): InitialLoad {
  if (unlocked) return { workspaces: unlocked };
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEYS.workspaces);
    if (raw) {
      return { workspaces: validateWorkspaces(JSON.parse(raw)) };
    }

    const legacyEntriesRaw = localStorage.getItem(STORAGE_KEYS.legacyEntries);
    const legacyProfileRaw = localStorage.getItem(STORAGE_KEYS.legacyProfile);
    const legacyDevicesRaw = localStorage.getItem(STORAGE_KEYS.legacyDevices);
    const defaults = createDefaultWorkspaces();
    if (legacyEntriesRaw && legacyProfileRaw) {
      const migratedProfile = {
        ...defaults[0].profile,
        ...(JSON.parse(legacyProfileRaw) as Partial<PatientProfile>),
      };
      const migrated: PatientWorkspace = {
        profile: migratedProfile,
        entries: JSON.parse(legacyEntriesRaw) as DiabetesEntry[],
        syncedDevices: legacyDevicesRaw
          ? (JSON.parse(legacyDevicesRaw) as SyncedDeviceRecord[])
          : defaults[0].syncedDevices,
        savedMeals: DEFAULT_SAVED_MEALS,
        reminders: [],
      };
      return { workspaces: [migrated] };
    }
    return { workspaces: defaults };
  } catch (err) {
    // Never let the next save silently overwrite data we could not read: keep a copy first.
    const reason = err instanceof Error ? err.message : 'unreadable data';
    let kept = false;
    if (raw) {
      try {
        localStorage.setItem(`${STORAGE_KEYS.workspaces}_corrupt_${Date.now()}`, raw);
        kept = true;
      } catch {
        // storage full or blocked
      }
    }
    return {
      workspaces: createDefaultWorkspaces(),
      problem: `Saved data could not be loaded (${reason}). ${
        kept
          ? 'A copy of the original was kept in this browser\'s storage for recovery.'
          : 'It could not be backed up before being replaced.'
      }`,
    };
  }
}

/** Shows the lock screen when the saved data is encrypted, then the app once it is opened. */
export default function App() {
  const [opened, setOpened] = useState<PatientWorkspace[] | null>(null);
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  if (isLockEnabled() && !isUnlocked()) {
    return (
      <LockScreen
        onUnlocked={(ws) => {
          setOpened(ws);
          bump();
        }}
      />
    );
  }
  return (
    <AppMain
      key={version}
      unlocked={opened}
      onLock={() => {
        lockNow();
        setOpened(null);
        bump();
      }}
    />
  );
}

function AppMain({ unlocked, onLock }: { unlocked: PatientWorkspace[] | null; onLock: () => void }) {
  const unitPrefs = useUnitPrefs();
  const [activeView, setActiveView] = useState<AppView>('overview');
  const [windowDays, setWindowDays] = useState<number | 'all'>(30);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showProModal, setShowProModal] = useState(false);
  const [showA11yModal, setShowA11yModal] = useState(false);
  const [a11yPrefs, setA11yPrefs] = useState<AccessibilityPrefs>(loadAccessibilityPrefs);
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() =>
    applyAccessibilityPrefsToDom(loadAccessibilityPrefs())
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [initialLoad] = useState(() => loadInitialWorkspaces(unlocked));
  const [workspaces, setWorkspaces] = useState<PatientWorkspace[]>(initialLoad.workspaces);
  const [saveFailed, setSaveFailed] = useState(false);
  const writeQueue = useRef<Promise<unknown>>(Promise.resolve());
  const [lockVersion, bumpLock] = useReducer((n: number) => n + 1, 0);
  const [storageProblem, setStorageProblem] = useState<string | null>(initialLoad.problem ?? null);
  const [activePatientId, setActivePatientId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.activeId) || '';
    } catch {
      return '';
    }
  });

  const activeWorkspace = useMemo(
    () =>
      workspaces.find((w) => w.profile.id === activePatientId) ?? workspaces[0],
    [workspaces, activePatientId]
  );

  const savedMeals = activeWorkspace.savedMeals ?? DEFAULT_SAVED_MEALS;
  const reminders = activeWorkspace.reminders ?? [];

  useEffect(() => {
    setResolvedTheme(applyAccessibilityPrefsToDom(a11yPrefs));
    saveAccessibilityPrefs(a11yPrefs);

    if (a11yPrefs.theme !== 'system' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      setResolvedTheme(applyAccessibilityPrefsToDom(a11yPrefs));
    };
    mq.addEventListener('change', onSystemChange);
    return () => mq.removeEventListener('change', onSystemChange);
  }, [a11yPrefs]);

  const handleToggleQuickTheme = () => {
    setA11yPrefs((prev) => ({
      ...prev,
      theme: resolvedTheme === 'dark' ? 'light' : 'dark',
    }));
  };

  useEffect(() => {
    if (reminders.length === 0) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [reminders.length]);

  useEffect(() => {
    if (isUnlocked()) {
      // Lock is on: saves are queued so they reach storage in order, always encrypted.
      writeQueue.current = writeQueue.current
        .then(() => saveEncrypted(workspaces))
        .then(() => setSaveFailed(false))
        .catch(() => setSaveFailed(true));
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.workspaces, JSON.stringify(workspaces));
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    }
  }, [workspaces, lockVersion]);

  // With the lock on, lock again after a quiet spell.
  useEffect(() => {
    if (!isLockEnabled()) return;
    let timer = window.setTimeout(onLock, IDLE_LOCK_MINUTES * 60_000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onLock, IDLE_LOCK_MINUTES * 60_000);
    };
    const events = ['pointerdown', 'keydown', 'wheel'] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [onLock, workspaces.length, lockVersion]);

  useEffect(() => {
    try {
      if (activeWorkspace?.profile.id) {
        localStorage.setItem(STORAGE_KEYS.activeId, activeWorkspace.profile.id);
      }
    } catch {
      // Ignore storage errors
    }
  }, [activeWorkspace?.profile.id]);

  const updateActiveWorkspace = (
    updater: (ws: PatientWorkspace) => PatientWorkspace
  ) => {
    setWorkspaces((prev) =>
      prev.map((ws) =>
        ws.profile.id === activeWorkspace.profile.id ? updater(ws) : ws
      )
    );
  };

  const metrics = useMemo(
    () =>
      calculateClinicalMetrics(
        activeWorkspace.entries,
        activeWorkspace.profile,
        windowDays
      ),
    [activeWorkspace.entries, activeWorkspace.profile, windowDays]
  );

  const handleAddEntry = (entry: DiabetesEntry) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      entries: [entry, ...ws.entries].sort(
        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      ),
    }));
  };

  const handleDeleteEntry = (id: string) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      entries: ws.entries.filter((e) => e.id !== id),
    }));
  };

  const handleClearSampleData = () => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      entries: ws.entries.filter((e) => e.source !== 'sample_data'),
    }));
  };

  const handleUpdateProfile = (nextProfile: PatientProfile) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      profile: nextProfile,
    }));
  };

  const handleSaveMeal = (meal: SavedMeal) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      savedMeals: [meal, ...(ws.savedMeals ?? DEFAULT_SAVED_MEALS)],
    }));
  };

  const handleDeleteMeal = (id: string) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      savedMeals: (ws.savedMeals ?? DEFAULT_SAVED_MEALS).filter((m) => m.id !== id),
    }));
  };

  const handleStartReminder = (
    label: string,
    durationMins: number,
    kind: ActiveReminder['kind']
  ) => {
    const dueAt = new Date(Date.now() + durationMins * 60000).toISOString();
    const nextReminder: ActiveReminder = {
      id: `rem-${Date.now()}`,
      label,
      dueAt,
      durationMins,
      kind,
    };
    setNowMs(Date.now());
    updateActiveWorkspace((ws) => ({
      ...ws,
      reminders: [nextReminder, ...(ws.reminders ?? [])],
    }));
  };

  const handleDismissReminder = (id: string) => {
    updateActiveWorkspace((ws) => ({
      ...ws,
      reminders: (ws.reminders ?? []).filter((r) => r.id !== id),
    }));
  };

  const handleImportEntries = (
    incoming: DiabetesEntry[],
    record: Omit<SyncedDeviceRecord, 'id' | 'syncedAt'>
  ): number => {
    let addedCount = 0;
    updateActiveWorkspace((ws) => {
      const existingFingerprints = new Set(
        ws.entries.map(
          (e) =>
            entryFingerprint(e)
        )
      );
      const uniqueIncoming: DiabetesEntry[] = [];
      for (const item of incoming) {
        const fp = entryFingerprint(item);
        if (!existingFingerprints.has(fp)) {
          existingFingerprints.add(fp);
          uniqueIncoming.push(item);
        }
      }
      addedCount = uniqueIncoming.length;
      const newRecord: SyncedDeviceRecord = {
        ...record,
        id: `sync-${Date.now()}`,
        syncedAt: new Date().toISOString(),
      };
      return {
        ...ws,
        entries: [...uniqueIncoming, ...ws.entries].sort(
          (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        ),
        syncedDevices: [newRecord, ...ws.syncedDevices],
      };
    });

    return addedCount;
  };

  const handleCreatePatient = (profile: PatientProfile) => {
    const newWs: PatientWorkspace = {
      profile,
      entries: [],
      syncedDevices: [],
      savedMeals: DEFAULT_SAVED_MEALS,
      reminders: [],
    };
    setWorkspaces((prev) => [...prev, newWs]);
    setActivePatientId(profile.id);
  };

  const handleDeletePatient = (id: string) => {
    setWorkspaces((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((w) => w.profile.id !== id);
      if (activeWorkspace.profile.id === id) {
        setActivePatientId(next[0].profile.id);
      }
      return next;
    });
  };

  const handleRestoreWorkspaces = (restored: PatientWorkspace[]) => {
    if (restored.length === 0) return;
    setWorkspaces(restored);
    setActivePatientId(restored[0].profile.id);
  };

  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'logbook', label: 'Logbook' },
    { id: 'devices', label: 'Device Sync' },
    { id: 'csv_import', label: 'CSV Import' },
    { id: 'gp_report', label: 'GP Report' },
  ];

  const formatCountdown = (dueIso: string) => {
    const diffSec = Math.floor((new Date(dueIso).getTime() - nowMs) / 1000);
    if (diffSec <= 0) return 'Due now';
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, '0')}m`;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-sky-700 focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="no-print border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Glucompass
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'border-sky-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Entry
            </button>
          </div>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="flex md:hidden items-center gap-4 overflow-x-auto border-t border-slate-100 px-4 py-2 text-xs font-medium"
        >
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`whitespace-nowrap shrink-0 py-0.5 ${
                activeView === item.id
                  ? 'text-sky-700 font-semibold'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {(storageProblem || saveFailed) && (
        <div role="alert" className="no-print border-b border-rose-200 bg-rose-50">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 text-xs text-rose-900 sm:px-6">
            <span>
              {saveFailed
                ? 'Your latest changes could not be saved in this browser (storage full or blocked). Export a backup now to avoid losing data.'
                : storageProblem}
            </span>
            {!saveFailed && (
              <button
                type="button"
                onClick={() => setStorageProblem(null)}
                className="shrink-0 font-medium underline"
              >
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}

      {/* Active Re-Test / Check Reminder Strip (shown only when user has running timers) */}
      {reminders.length > 0 && (
        <div className="no-print border-b border-sky-200 bg-sky-50/90">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6">
            <div className="flex flex-wrap items-center gap-4">
              {reminders.map((rem) => {
                const isDue = new Date(rem.dueAt).getTime() <= nowMs;
                return (
                  <div key={rem.id} className="inline-flex items-center gap-2">
                    <Bell
                      className={`h-3.5 w-3.5 ${
                        isDue ? 'text-rose-700' : 'text-sky-700'
                      }`}
                    />
                    <span className="font-medium text-slate-800">{rem.label}</span>
                    <span
                      className={`font-mono font-semibold tabular-nums ${
                        isDue ? 'text-rose-700' : 'text-sky-800'
                      }`}
                    >
                      {formatCountdown(rem.dueAt)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        handleDismissReminder(rem.id);
                        setShowAddModal(true);
                      }}
                      className="rounded border border-sky-200 bg-white px-2 py-0.5 text-[11px] font-medium text-sky-800 hover:bg-sky-100"
                    >
                      Log Check
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissReminder(rem.id)}
                      className="text-[11px] text-slate-500 hover:text-slate-800"
                    >
                      Dismiss
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <main key={`${unitPrefs.glucose}|${unitPrefs.hba1c}|${unitPrefs.weight}`} id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-6 focus:outline-none">
        {activeView === 'overview' && (
          <OverviewView
            entries={activeWorkspace.entries}
            profile={activeWorkspace.profile}
            metrics={metrics}
            windowDays={windowDays}
            onChangeWindow={setWindowDays}
            onNavigate={setActiveView}
            onOpenProModal={() => setShowProModal(true)}
            patientCount={workspaces.length}
            savedMeals={savedMeals}
            reminders={reminders}
            onUpdateProfile={handleUpdateProfile}
            onAddEntry={handleAddEntry}
            onSaveMeal={handleSaveMeal}
            onDeleteMeal={handleDeleteMeal}
            onStartReminder={handleStartReminder}
            onDismissReminder={handleDismissReminder}
            resolvedTheme={resolvedTheme}
            onToggleTheme={handleToggleQuickTheme}
            onOpenA11yModal={() => setShowA11yModal(true)}
          />
        )}

        {activeView === 'logbook' && (
          <LogbookView
            entries={activeWorkspace.entries}
            profile={activeWorkspace.profile}
            onDeleteEntry={handleDeleteEntry}
            onClearSampleData={handleClearSampleData}
            onOpenAddModal={() => setShowAddModal(true)}
          />
        )}

        {activeView === 'devices' && (
          <DeviceSyncView
            profile={activeWorkspace.profile}
            onUpdateProfile={handleUpdateProfile}
            syncedDevices={activeWorkspace.syncedDevices}
            onImportEntries={handleImportEntries}
          />
        )}

        {activeView === 'csv_import' && (
          <CsvImportView onImportEntries={handleImportEntries} />
        )}

        {activeView === 'gp_report' && (
          <GpReportView
            entries={activeWorkspace.entries}
            profile={activeWorkspace.profile}
            onUpdateProfile={handleUpdateProfile}
            windowDays={windowDays}
            onChangeWindow={setWindowDays}
          />
        )}
      </main>

      <footer className="no-print border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-slate-600 sm:px-6">
          <span>
            Glucompass · Local-first personal diabetes records ({activeWorkspace.profile.fullName})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleQuickTheme}
              aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-500" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-slate-600" />
              )}
              {resolvedTheme === 'dark' ? 'Light Theme' : 'Dark Theme'}
            </button>
            <button
              type="button"
              onClick={() => setShowA11yModal(true)}
              className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
            >
              <Accessibility className="h-3.5 w-3.5 text-sky-700" />
              Accessibility Options
            </button>
          </div>
        </div>
      </footer>

      {showAddModal && (
        <AddEntryModal
          profile={activeWorkspace.profile}
          entries={activeWorkspace.entries}
          savedMeals={savedMeals}
          onClose={() => setShowAddModal(false)}
          onSave={handleAddEntry}
          onStartReminder={handleStartReminder}
        />
      )}

      {showProModal && (
        <BackupAndPatientsModal
          workspaces={workspaces}
          activePatientId={activeWorkspace.profile.id}
          onSelectPatient={setActivePatientId}
          onCreatePatient={handleCreatePatient}
          onDeletePatient={handleDeletePatient}
          onRestoreWorkspaces={handleRestoreWorkspaces}
          onLock={onLock}
          onLockChanged={bumpLock}
          onClose={() => setShowProModal(false)}
        />
      )}

      {showA11yModal && (
        <AccessibilityModal
          prefs={a11yPrefs}
          onChange={setA11yPrefs}
          onClose={() => setShowA11yModal(false)}
        />
      )}
    </div>
  );
}

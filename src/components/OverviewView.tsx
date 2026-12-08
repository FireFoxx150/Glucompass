import React, { useState } from 'react';
import { formatGlucose, formatGlucoseRange, formatHba1c, formatNumber, formatSensitivity, formatWeight, glucoseUnitLabel } from '../utils/units';
import {
  Accessibility,
  Download,
  Moon,
  ShieldCheck,
  Sun,
  Users,
} from 'lucide-react';
import type {
  ActiveReminder,
  AppView,
  DiabetesEntry,
  PatientProfile,
  SavedMeal,
} from '../types/diabetes';
import type { ClinicalMetrics } from '../utils/ukClinical';
import { formatDate, formatDateTime } from '../utils/ukClinical';
import { exportEntriesToCsv } from '../utils/csvExport';
import {
  AgpModalDayChart,
  LongitudinalTrendChart,
  TimeInRangeBreakdown,
} from './GlucoseCharts';
import { MonthlyCalendarHeatmap } from './GlucompassViews';
import { PersonalToolsPanel } from './PersonalToolsPanel';
import { DailySummaryCard } from './DailySummaryCard';
import { UnitsSelector } from './UnitsSelector';
import { setUnitPrefs, suggestUnitsForRegion, useUnitPrefs } from '../utils/units';

interface OverviewViewProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
  metrics: ClinicalMetrics;
  windowDays: number | 'all';
  onChangeWindow: (w: number | 'all') => void;
  onNavigate: (view: AppView) => void;
  onOpenProModal: () => void;
  patientCount: number;
  savedMeals: SavedMeal[];
  reminders: ActiveReminder[];
  onUpdateProfile: (next: PatientProfile) => void;
  onAddEntry: (entry: DiabetesEntry) => void;
  onSaveMeal: (meal: SavedMeal) => void;
  onDeleteMeal: (id: string) => void;
  onStartReminder: (label: string, durationMins: number, kind: ActiveReminder['kind']) => void;
  onDismissReminder: (id: string) => void;
  resolvedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  onOpenA11yModal: () => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  entries,
  profile,
  metrics,
  windowDays,
  onChangeWindow,
  onNavigate,
  onOpenProModal,
  patientCount,
  savedMeals,
  reminders,
  onUpdateProfile,
  onAddEntry,
  onSaveMeal,
  onDeleteMeal,
  onStartReminder,
  onDismissReminder,
  resolvedTheme,
  onToggleTheme,
  onOpenA11yModal,
}) => {
  const unitPrefs = useUnitPrefs();
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const windowOptions: Array<{ id: number | 'all'; label: string }> = [
    { id: 7, label: '7 Days' },
    { id: 14, label: '14 Days' },
    { id: 30, label: '30 Days' },
    { id: 90, label: '90 Days' },
    { id: 'all', label: 'All Data' },
  ];

  const cvHealthy = metrics.cvPercent !== null && metrics.cvPercent <= 36;
  const tirHealthy = metrics.tir.inRangePct >= 70;

  const handleExportCsv = () => {
    const count = exportEntriesToCsv(entries, profile, { windowDays });
    const scopeLabel = windowDays === 'all' ? 'all records' : `last ${windowDays} days`;
    setExportNotice(`Exported ${count} health entries (${scopeLabel}) to CSV.`);
    window.setTimeout(() => setExportNotice(null), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Workspace Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-0.5">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Clinical Glycaemic &amp; Insulin Overview
          </h1>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            {profile.fullName} · NHS {profile.nhsNumber} · Period{' '}
            {formatDate(metrics.startDateIso)} – {formatDate(metrics.endDateIso)} ·{' '}
            {metrics.totalGlucoseReadings} BG readings ({metrics.readingsPerDay}/day)
            {metrics.cgmActiveTimePct !== null ? ` · CGM ${metrics.cgmActiveTimePct}% active` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenProModal}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="h-3.5 w-3.5 text-slate-600" />
            Patients ({patientCount}) &amp; Backup
          </button>

          <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1">
            {windowOptions.map((opt) => (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => onChangeWindow(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  windowDays === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={entries.length === 0}
            title="Download your health entries as a CSV file"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-slate-600" />
            Export Data
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-amber-500" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-slate-600" />
            )}
          </button>

          <button
            type="button"
            onClick={onOpenA11yModal}
            aria-label="Open display and accessibility options"
            title="Display and accessibility options"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Accessibility className="h-3.5 w-3.5 text-sky-700" />
          </button>

        </div>
      </div>

      {exportNotice && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-900">
          {exportNotice}
        </div>
      )}

      {entries.length === 0 && (
        <section
          aria-labelledby="getting-started-heading"
          className="rounded-lg border border-sky-200 bg-sky-50/60 p-5"
        >
          <h2 id="getting-started-heading" className="text-base font-semibold text-slate-900">
            Getting started
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Your logbook is empty. Everything stays on this computer. Three steps to get going:
          </p>
          <div className="mt-4 rounded-md border border-slate-200 bg-white p-4">
            <p className="text-xs font-semibold text-slate-900">Choose your units</p>
            <p className="mt-1 text-xs text-slate-600">
              Pre-selected from your system region. Change any of them now or later under Display.
            </p>
            <div className="mt-3">
              <UnitsSelector suggestion={suggestUnitsForRegion(navigator.language)} />
            </div>
            {!unitPrefs.chosen && (
              <button
                type="button"
                onClick={() => setUnitPrefs({ ...suggestUnitsForRegion(navigator.language), chosen: true })}
                className="mt-3 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
              >
                Use these units
              </button>
            )}
          </div>
          <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
            <li className="rounded-md border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">1. Set your insulin ratios</p>
              <p className="mt-1 text-xs text-slate-600">
                The dose calculator will not suggest a dose until your carb ratio (ICR) and correction factor (ISF) are
                set. Ask your diabetes team if you are unsure.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('devices')}
                className="mt-3 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Open therapy ratios
              </button>
            </li>
            <li className="rounded-md border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">2. Bring in your readings</p>
              <p className="mt-1 text-xs text-slate-600">
                Read a USB meter directly, or import a CSV export from your phone app.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('devices')}
                  className="rounded-md bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800"
                >
                  Connect a meter
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('csv_import')}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Import CSV
                </button>
              </div>
            </li>
            <li className="rounded-md border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold text-slate-900">3. Or log a reading by hand</p>
              <p className="mt-1 text-xs text-slate-600">
                Use <strong>Add Entry</strong> at the top right for a glucose reading, insulin dose, carbs or ketones.
              </p>
            </li>
          </ol>
        </section>
      )}

      {/* Last 24-Hour Daily Summary */}
      <DailySummaryCard entries={entries} profile={profile} />

      {/* 5-Column Primary Clinical KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Mean Blood Glucose</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {metrics.meanMmol !== null ? formatGlucose(metrics.meanMmol) : '—'}
            </span>
            <span className="font-mono text-xs text-slate-400">{unitPrefs.glucose}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            SD: {metrics.sdMmol !== null ? formatGlucose(metrics.sdMmol, true) : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Est. HbA1c (IFCC GMI)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {formatHba1c(metrics.gmiIfccMmolMol, metrics.gmiDcctPercent)}
            </span>
            <span className="font-mono text-xs text-slate-400">{unitPrefs.hba1c}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {unitPrefs.hba1c === '%' ? 'IFCC equiv: ' : 'DCCT equiv: '}
            {unitPrefs.hba1c === '%'
              ? metrics.gmiIfccMmolMol !== null
                ? `${metrics.gmiIfccMmolMol} mmol/mol`
                : '—'
              : metrics.gmiDcctPercent !== null
                ? `${formatNumber(metrics.gmiDcctPercent, 1)}%`
                : '—'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">
            Time in Range ({formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol)})
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                tirHealthy ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {metrics.tir.inRangePct.toFixed(1)}
            </span>
            <span className="font-mono text-xs text-slate-400">%</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {tirHealthy ? 'Meets NICE >70% target' : 'Below NICE >70% target'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Glycaemic Variability (%CV)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                cvHealthy ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {metrics.cvPercent !== null ? metrics.cvPercent.toFixed(1) : '—'}
            </span>
            <span className="font-mono text-xs text-slate-400">%</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {metrics.cvPercent === null
              ? 'Insufficient data'
              : cvHealthy
                ? 'Stable (Target ≤36%)'
                : 'Elevated (>36%)'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Total Daily Insulin (TDD)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {metrics.insulin.meanTotalDailyDose !== null
                ? metrics.insulin.meanTotalDailyDose.toFixed(1)
                : '—'}
            </span>
            <span className="font-mono text-xs text-slate-400">U/day</span>
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.insulin.basalSharePct !== null
              ? `Basal ${metrics.insulin.basalSharePct}% · Bolus ${metrics.insulin.bolusSharePct}%`
              : 'No insulin logged'}
          </div>
        </div>
      </div>

      {/* Secondary Glucompass Risk Indices, DVLA & Vitals Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Risk Indices (LBGI / HBGI)
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
            LBGI {metrics.lbgi !== null ? metrics.lbgi.toFixed(1) : '—'} · HBGI{' '}
            {metrics.hbgi !== null ? metrics.hbgi.toFixed(1) : '—'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {metrics.lbgi !== null && metrics.lbgi < 2.5 ? 'Low hypo risk' : 'Monitor lows'} ·{' '}
            {metrics.hbgi !== null && metrics.hbgi < 4.5
              ? 'Low hyper risk'
              : metrics.hbgi !== null && metrics.hbgi <= 9
                ? 'Moderate hyper risk'
                : 'High hyper risk'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            DVLA Pre-Drive Compliance (≥{formatGlucose(5.0)})
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {metrics.dvla.totalDriveChecks > 0
              ? `${metrics.dvla.compliantChecks}/${metrics.dvla.totalDriveChecks} checks (${metrics.dvla.compliancePct}%)`
              : 'No pre-drive checks'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {metrics.dvla.belowFiveChecks > 0
              ? `${metrics.dvla.belowFiveChecks} reading below ${formatGlucose(5.0, true)}`
              : `All logged drives ≥${formatGlucose(5.0, true)}`}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Latest Blood Pressure &amp; Weight
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
            {metrics.vitals.latestBp
              ? `${metrics.vitals.latestBp.systolic}/${metrics.vitals.latestBp.diastolic} mmHg`
              : 'BP —'}{' '}
            ·{' '}
            {metrics.vitals.latestWeightKg !== null
              ? formatWeight(metrics.vitals.latestWeightKg, true)
              : 'Wt —'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">
            {metrics.vitals.totalActivityMinutes > 0
              ? `${metrics.vitals.totalActivityMinutes} min activity logged`
              : 'Log vitals via Add Entry'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <div className="text-[11px] font-medium text-slate-500">
            Blood Ketones &amp; Ratios
          </div>
          <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-900">
            Peak Ketones:{' '}
            {metrics.vitals.maxKetonesMmol !== null
              ? `${metrics.vitals.maxKetonesMmol.toFixed(1)} mmol/L`
              : 'None'}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 font-mono">
            ICR {profile.icrGramsPerUnit ? `1:${profile.icrGramsPerUnit}g` : '—'} · ISF{' '}
            {profile.isfMmolPerUnit ? `1:${formatSensitivity(profile.isfMmolPerUnit)} ${glucoseUnitLabel()}` : '—'}
          </div>
        </div>
      </div>

      {/* Personal Diabetes Toolkit: Bolus & IOB, Meal Library, Basal Titration & Timers */}
      <PersonalToolsPanel
        entries={entries}
        profile={profile}
        savedMeals={savedMeals}
        reminders={reminders}
        onUpdateProfile={onUpdateProfile}
        onAddEntry={onAddEntry}
        onSaveMeal={onSaveMeal}
        onDeleteMeal={onDeleteMeal}
        onStartReminder={onStartReminder}
        onDismissReminder={onDismissReminder}
      />

      {/* Primary Focal Anchor: Longitudinal Glucose & Insulin Timeline */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Longitudinal Blood Glucose &amp; Insulin Timeline
            </h2>
            <p className="text-xs text-slate-500">
              Combined BGM/CGM readings ({unitPrefs.glucose}) aligned with bolus, basal, and pump doses (U)
            </p>
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            {metrics.activeDays} active days · {metrics.insulin.totalBolusEntries} bolus ·{' '}
            {metrics.insulin.totalBasalEntries} basal doses
          </div>
        </div>
        <LongitudinalTrendChart entries={entries} profile={profile} windowDays={windowDays} />
      </section>

      {/* Split Panel: 24-Hour AGP & UK Time-in-Range */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                24-Hour Ambulatory Glucose Profile (AGP)
              </h2>
              <p className="text-xs text-slate-500">
                Modal day median curve, 25th–75th IQR &amp; 10th–90th percentile ribbons
              </p>
            </div>
            <span className="text-xs text-slate-500 font-mono">
              Target {formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol, true)}
            </span>
          </div>
          <AgpModalDayChart
            buckets={metrics.agpBuckets}
            entries={entries}
            profile={profile}
            height={250}
          />
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5">
          <div className="mb-3">
            <h2 className="text-base font-semibold text-slate-900">
              UK NICE Time-in-Range &amp; Hypoglycaemia
            </h2>
            <p className="text-xs text-slate-500">
              Standardised glycaemic distribution against NHS clinical targets
            </p>
          </div>
          <TimeInRangeBreakdown metrics={metrics} profile={profile} />

          <div className="mt-4 border-t border-slate-100 pt-3">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>Recorded Hypo Events (&lt;{formatGlucose(profile.targetLowMmol, true)})</span>
              <span className="font-mono tabular-nums text-rose-700">
                {metrics.hypoEpisodes.length} events
              </span>
            </div>
            {metrics.hypoEpisodes.length > 0 ? (
              <ul className="mt-2 space-y-1 text-xs text-slate-600 font-mono tabular-nums">
                {metrics.hypoEpisodes.slice(0, 3).map((ep) => (
                  <li key={ep.id} className="flex items-center justify-between">
                    <span>{formatDateTime(ep.timestamp)}</span>
                    <span className="font-semibold text-rose-700">
                      {ep.glucoseMmol !== undefined ? formatGlucose(ep.glucoseMmol, true) : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-xs text-slate-500">
                No readings below {formatGlucose(profile.targetLowMmol, true)} in this period.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Automated Clinical Pattern Detection */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Automated Glycaemic Pattern Detection
            </h2>
            <p className="text-xs text-slate-500">
              Glucompass rule-based scan across nocturnal lows, post-prandial spikes, %CV, ketones, and DVLA driving checks
            </p>
          </div>
          <ShieldCheck className="h-4 w-4 text-sky-700" />
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {metrics.patterns.map((pat) => {
            const boxStyle =
              pat.severity === 'warning'
                ? 'border-rose-200 bg-rose-50/70'
                : pat.severity === 'attention'
                  ? 'border-amber-200 bg-amber-50/70'
                  : 'border-emerald-200 bg-emerald-50/70';
            const titleStyle =
              pat.severity === 'warning'
                ? 'text-rose-900'
                : pat.severity === 'attention'
                  ? 'text-amber-900'
                  : 'text-emerald-900';
            return (
              <div key={pat.id} className={`rounded-md border p-3.5 text-xs ${boxStyle}`}>
                <div className={`font-semibold ${titleStyle}`}>{pat.title}</div>
                <p className="mt-1 text-slate-700">{pat.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Glucompass Time-of-Day Grid */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3">
          <h2 className="text-base font-semibold text-slate-900">
            Glucompass Time-of-Day Glycaemic Matrix
          </h2>
          <p className="text-xs text-slate-500">
            Structured 6-window clinical breakdown for identifying dawn phenomenon, post-prandial spikes, or nocturnal lows
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Clinical Window</th>
                <th className="py-2 px-3 font-medium">Time</th>
                <th className="py-2 px-3 font-medium text-right">Readings</th>
                <th className="py-2 px-3 font-medium text-right">Mean ({unitPrefs.glucose})</th>
                <th className="py-2 px-3 font-medium text-right">Range (Min–Max)</th>
                <th className="py-2 px-3 font-medium text-right">In Target (%)</th>
                <th className="py-2 pl-3 font-medium text-right">Avg Bolus (U)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
              {metrics.timeOfDayStats.map((slot) => (
                <tr key={slot.slotId} className="hover:bg-slate-50/80">
                  <td className="py-2.5 pr-4 font-sans font-medium text-slate-900">
                    {slot.label}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500">{slot.hoursLabel}</td>
                  <td className="py-2.5 px-3 text-right text-slate-700">{slot.count}</td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                    {slot.meanMmol !== null ? formatGlucose(slot.meanMmol) : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600">
                    {slot.minMmol !== null && slot.maxMmol !== null
                      ? formatGlucoseRange(slot.minMmol, slot.maxMmol)
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {slot.inRangePct !== null ? (
                      <span
                        className={
                          slot.inRangePct >= 70
                            ? 'text-emerald-700 font-medium'
                            : 'text-amber-700 font-medium'
                        }
                      >
                        {slot.inRangePct}%
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-2.5 pl-3 text-right text-indigo-700">
                    {slot.avgBolus !== null ? `${slot.avgBolus.toFixed(1)} U` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Rolling 35-Day Calendar Heatmap */}
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Daily Adherence Calendar Heatmap
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('logbook')}
            className="text-xs font-medium text-sky-700 hover:text-sky-800"
          >
            Open 7-Day Glucompass Grid in Logbook
          </button>
        </div>
        <MonthlyCalendarHeatmap entries={entries} profile={profile} />
      </section>
    </div>
  );
};

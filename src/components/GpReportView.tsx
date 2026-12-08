import React, { useEffect, useMemo, useState } from 'react';
import { formatGlucose, formatGlucoseRange, formatHba1c, formatWeight, glucoseUnitLabel, useUnitPrefs } from '../utils/units';
import { HYPO_LEVEL_1_MMOL, HYPO_LEVEL_2_MMOL } from '../utils/glucoseThresholds';
import { Download, FileJson, FileSpreadsheet, Printer } from 'lucide-react';
import type { DiabetesEntry, PatientProfile, TargetPreset } from '../types/diabetes';
import {
  calculateClinicalMetrics,
  formatNhsNumber,
  formatDate,
  formatDateTime,
  validateNhsNumber,
} from '../utils/ukClinical';
import { exportPersonalExcelWorkbook } from '../utils/excelExport';
import {
  AgpModalDayChart,
  LongitudinalTrendChart,
  TimeInRangeBreakdown,
} from './GlucoseCharts';
import { SevenDayGlucompassGrid } from './GlucompassViews';

interface GpReportViewProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
  onUpdateProfile: (next: PatientProfile) => void;
  windowDays: number | 'all';
  onChangeWindow: (w: number | 'all') => void;
}

export const GpReportView: React.FC<GpReportViewProps> = ({
  entries,
  profile,
  onUpdateProfile,
  windowDays,
  onChangeWindow,
}) => {
  const unitPrefs = useUnitPrefs();
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [includeTrendChart, setIncludeTrendChart] = useState(true);
  const [includeHypoTable, setIncludeHypoTable] = useState(true);
  const [includeSevenDayGrid, setIncludeSevenDayGrid] = useState(true);
  const [clinicalSummaryNote, setClinicalSummaryNote] = useState(
    'Patient bringing home glucose meter, CGM/pump data, and mobile insulin records for routine UK GP / Diabetes Specialist Nurse review.'
  );

  useEffect(() => {
    const styleId = 'glucompass-gp-print-orientation';
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { size: A4 ${printOrientation}; margin: ${
      printOrientation === 'landscape' ? '9mm' : '11mm'
    }; } }`;

    return () => {
      const existing = document.getElementById(styleId);
      if (existing) existing.remove();
    };
  }, [printOrientation]);

  const handlePrintToPdf = () => {
    window.print();
  };

  const metrics = useMemo(
    () => calculateClinicalMetrics(entries, profile, windowDays),
    [entries, profile, windowDays]
  );

  const nhsCheck = useMemo(
    () => validateNhsNumber(profile.nhsNumber),
    [profile.nhsNumber]
  );

  const handlePresetChange = (preset: TargetPreset) => {
    if (preset === 'nice_tight_pregnancy') {
      onUpdateProfile({
        ...profile,
        targetPreset: preset,
        targetLowMmol: 3.5,
        targetHighMmol: 7.8,
        fastingTargetLow: 4.0,
        fastingTargetHigh: 5.3,
      });
    } else if (preset === 'nice_relaxed_frail') {
      onUpdateProfile({
        ...profile,
        targetPreset: preset,
        targetLowMmol: 5.0,
        targetHighMmol: 12.0,
        fastingTargetLow: 6.0,
        fastingTargetHigh: 8.5,
      });
    } else {
      onUpdateProfile({
        ...profile,
        targetPreset: 'nice_standard',
        targetLowMmol: 3.9,
        targetHighMmol: 10.0,
        fastingTargetLow: 5.0,
        fastingTargetHigh: 7.0,
      });
    }
  };

  const handleExportClinicalJson = () => {
    const payload = {
      standard: 'UK_NHS_NICE_DIABETES_SUMMARY_V2',
      generatedAt: new Date().toISOString(),
      patient: {
        ...profile,
        nhsNumberValidChecksum: nhsCheck.valid,
      },
      period: {
        startUk: formatDate(metrics.startDateIso),
        endUk: formatDate(metrics.endDateIso),
        activeDays: metrics.activeDays,
      },
      glycaemicMetrics: {
        unit: 'mmol/L',
        meanMmol: metrics.meanMmol,
        sdMmol: metrics.sdMmol,
        cvPercent: metrics.cvPercent,
        lbgi: metrics.lbgi,
        hbgi: metrics.hbgi,
        cgmActiveTimePct: metrics.cgmActiveTimePct,
        gmiIfccMmolMol: metrics.gmiIfccMmolMol,
        gmiDcctPercent: metrics.gmiDcctPercent,
        timeInRange: metrics.tir,
      },
      insulinMetrics: metrics.insulin,
      dvlaCompliance: metrics.dvla,
      vitalsSummary: metrics.vitals,
      detectedPatterns: metrics.patterns,
      timeOfDayMatrix: metrics.timeOfDayStats,
      hypoglycaemiaEvents: metrics.hypoEpisodes.map((e) => ({
        timestampUk: formatDateTime(e.timestamp),
        glucoseMmol: e.glucoseMmol,
        notes: e.notes ?? null,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uk-gp-diabetes-summary-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportGpCsv = () => {
    const lines = [
      'UK GP & Diabetes Clinic Summary Report',
      `Clinic Header,${profile.clinicHeaderBrand || 'NHS Primary Care Diabetes Summary'}`,
      `Patient Name,${profile.fullName}`,
      `NHS Number,${profile.nhsNumber}`,
      `Date of Birth,${formatDate(profile.dateOfBirth)}`,
      `GP Practice,${profile.gpPractice}`,
      `Diabetes Type,${profile.diabetesType}`,
      `Regimen,${profile.regimen}`,
      `Reporting Period,${formatDate(metrics.startDateIso)} to ${formatDate(metrics.endDateIso)}`,
      `Mean Blood Glucose (${glucoseUnitLabel()}),${metrics.meanMmol !== null ? formatGlucose(metrics.meanMmol) : ''}`,
      `Standard Deviation (${glucoseUnitLabel()}),${metrics.sdMmol !== null ? formatGlucose(metrics.sdMmol) : ''}`,
      `Coefficient of Variation (%CV),${metrics.cvPercent ?? ''}`,
      `LBGI / HBGI,${metrics.lbgi ?? ''} / ${metrics.hbgi ?? ''}`,
      `GMI Estimated HbA1c (IFCC mmol/mol),${metrics.gmiIfccMmolMol ?? ''}`,
      `GMI Estimated HbA1c (DCCT %),${metrics.gmiDcctPercent ?? ''}`,
      `Time in Range ${formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol, true)} (%),${metrics.tir.inRangePct}`,
      `Time Below Range <${formatGlucose(profile.targetLowMmol, true)} (%),${(metrics.tir.lowPct + metrics.tir.veryLowPct).toFixed(1)}`,
      `Time Above Range >${formatGlucose(profile.targetHighMmol, true)} (%),${(metrics.tir.highPct + metrics.tir.veryHighPct).toFixed(1)}`,
      `Mean Total Daily Insulin (U/day),${metrics.insulin.meanTotalDailyDose ?? ''}`,
      `Mean Basal Insulin (U/day),${metrics.insulin.meanBasalPerDay ?? ''}`,
      `Mean Bolus Insulin (U/day),${metrics.insulin.meanBolusPerDay ?? ''}`,
      `DVLA Pre-Drive Checks Compliant,${metrics.dvla.compliantChecks}/${metrics.dvla.totalDriveChecks}`,
      `Peak Blood Ketones (mmol/L),${metrics.vitals.maxKetonesMmol ?? ''}`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `uk-gp-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const presetLabel =
    profile.targetPreset === 'nice_tight_pregnancy'
      ? `NICE Pregnancy / Gestational (${formatGlucoseRange(3.5, 7.8, true)})`
      : profile.targetPreset === 'nice_relaxed_frail'
        ? `NICE Frail / Older Adult (${formatGlucoseRange(5.0, 12.0, true)})`
        : `NICE Adult Standard (${formatGlucoseRange(3.9, 10.0, true)})`;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Configuration Sidebar (hidden when printing) */}
      <aside className="no-print space-y-5 rounded-lg border border-slate-200 bg-white p-5 lg:col-span-4">
        <div className="border-b border-slate-100 pb-3">
          <h1 className="text-lg font-semibold text-slate-900">
            UK GP &amp; Clinic Report Builder
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Formatted to UK NHS &amp; NICE standards (shown in {unitPrefs.glucose} and {unitPrefs.hba1c}, dates in your system format)
          </p>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block font-medium text-slate-700">Clinic / Practice Header Title</label>
            <input
              type="text"
              value={profile.clinicHeaderBrand || ''}
              onChange={(e) =>
                onUpdateProfile({ ...profile, clinicHeaderBrand: e.target.value })
              }
              placeholder="NHS Primary Care Diabetes Summary"
              className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">Patient Full Name</label>
            <input
              type="text"
              value={profile.fullName}
              onChange={(e) => onUpdateProfile({ ...profile, fullName: e.target.value })}
              className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700">NHS Number</label>
              <input
                type="text"
                value={profile.nhsNumber}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    nhsNumber: formatNhsNumber(e.target.value),
                  })
                }
                placeholder="943 476 5919"
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
              />
              <span
                className={`mt-0.5 block text-[11px] ${
                  nhsCheck.valid ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {nhsCheck.valid ? 'Valid Mod-11 check digit' : nhsCheck.reason}
              </span>
            </div>
            <div>
              <label className="block font-medium text-slate-700">Date of Birth</label>
              <input
                type="date"
                value={profile.dateOfBirth}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, dateOfBirth: e.target.value })
                }
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 font-mono text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">GP Practice / DSN Clinic</label>
            <input
              type="text"
              value={profile.gpPractice}
              onChange={(e) =>
                onUpdateProfile({ ...profile, gpPractice: e.target.value })
              }
              className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">Receiving Clinician</label>
            <input
              type="text"
              value={profile.clinicianName}
              onChange={(e) =>
                onUpdateProfile({ ...profile, clinicianName: e.target.value })
              }
              className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700">Diabetes Type</label>
              <select
                value={profile.diabetesType}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    diabetesType: e.target.value as PatientProfile['diabetesType'],
                  })
                }
                className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
              >
                <option value="Type 1">Type 1</option>
                <option value="Type 2">Type 2</option>
                <option value="LADA">LADA</option>
                <option value="Gestational">Gestational</option>
                <option value="MODY">MODY</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700">Therapy Regimen</label>
              <select
                value={profile.regimen}
                onChange={(e) =>
                  onUpdateProfile({
                    ...profile,
                    regimen: e.target.value as PatientProfile['regimen'],
                  })
                }
                className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
              >
                <option value="MDI Basal-Bolus">MDI Basal-Bolus</option>
                <option value="Insulin Pump (CSII)">Insulin Pump (CSII)</option>
                <option value="Mixed Insulin">Mixed Insulin</option>
                <option value="Basal + Oral">Basal + Oral</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700">Rapid / Bolus Insulin</label>
              <input
                type="text"
                value={profile.rapidInsulin}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, rapidInsulin: e.target.value })
                }
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700">Basal / Long Insulin</label>
              <input
                type="text"
                value={profile.basalInsulin}
                onChange={(e) =>
                  onUpdateProfile({ ...profile, basalInsulin: e.target.value })
                }
                className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">UK NICE Glycaemic Target</label>
            <select
              value={profile.targetPreset}
              onChange={(e) => handlePresetChange(e.target.value as TargetPreset)}
              className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-slate-900"
            >
              <option value="nice_standard">NICE Adult Standard ({formatGlucoseRange(3.9, 10.0, true)})</option>
              <option value="nice_tight_pregnancy">NICE Pregnancy ({formatGlucoseRange(3.5, 7.8, true)})</option>
              <option value="nice_relaxed_frail">NICE Frail / Older Adult ({formatGlucoseRange(5.0, 12.0, true)})</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Reporting Window</label>
            <div className="mt-1 flex items-center gap-1 rounded border border-slate-200 bg-slate-100 p-1">
              {[7, 14, 30, 90, 'all'].map((w) => (
                <button
                  key={String(w)}
                  type="button"
                  onClick={() => onChangeWindow(w as number | 'all')}
                  className={`flex-1 rounded py-1 text-xs font-medium ${
                    windowDays === w
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  {w === 'all' ? 'All' : `${w}d`}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700">Patient / Pre-Clinic Note</label>
            <textarea
              rows={3}
              value={clinicalSummaryNote}
              onChange={(e) => setClinicalSummaryNote(e.target.value)}
              className="mt-1 w-full rounded border border-slate-200 p-2 text-slate-900"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700">A4 Print / PDF Page Layout</label>
            <div className="mt-1 flex items-center gap-1 rounded border border-slate-200 bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPrintOrientation('portrait')}
                className={`flex-1 rounded py-1 text-xs font-medium ${
                  printOrientation === 'portrait'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                A4 Portrait
              </button>
              <button
                type="button"
                onClick={() => setPrintOrientation('landscape')}
                className={`flex-1 rounded py-1 text-xs font-medium ${
                  printOrientation === 'landscape'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600'
                }`}
              >
                A4 Landscape
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={includeTrendChart}
                onChange={(e) => setIncludeTrendChart(e.target.checked)}
                className="rounded border-slate-300"
              />
              Include Longitudinal Glucose &amp; Insulin Chart
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={includeHypoTable}
                onChange={(e) => setIncludeHypoTable(e.target.checked)}
                className="rounded border-slate-300"
              />
              Include Hypoglycaemia Episode Log (&lt;{formatGlucose(profile.targetLowMmol, true)})
            </label>
            <label className="flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={includeSevenDayGrid}
                onChange={(e) => setIncludeSevenDayGrid(e.target.checked)}
                className="rounded border-slate-300"
              />
              Include 7-Day Glucompass Diary Sheet
            </label>
          </div>
        </div>

        {/* Actions */}
        <div className="space-y-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={handlePrintToPdf}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-sky-700 px-4 py-2.5 text-xs font-medium text-white hover:bg-sky-800 transition-colors"
          >
            <Printer className="h-4 w-4" />
            Print to PDF ({printOrientation === 'portrait' ? 'A4 Portrait' : 'A4 Landscape'})
          </button>
          <p className="text-[11px] text-slate-500">
            Uses browser print dialog — choose &ldquo;Save as PDF&rdquo; as destination.
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => exportPersonalExcelWorkbook(entries, profile)}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-teal-800 hover:bg-teal-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Excel
            </button>
            <button
              type="button"
              onClick={handleExportGpCsv}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleExportClinicalJson}
              className="flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileJson className="h-3.5 w-3.5" />
              JSON
            </button>
          </div>
        </div>
      </aside>

      {/* Right Printable UK NHS/NICE Clinical Report Sheet */}
      <article
        className={`lg:col-span-8 rounded-lg border border-slate-200 bg-white p-6 sm:p-8 print:col-span-12 print:border-none print:p-0 print:shadow-none ${
          printOrientation === 'landscape' ? 'print-landscape-sheet' : 'print-portrait-sheet'
        }`}
      >
        <div className="no-print mb-5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
          <div className="text-slate-600">
            Print Preview:{' '}
            <strong className="text-slate-900">
              {printOrientation === 'portrait'
                ? 'Standard A4 Portrait (210 × 297 mm)'
                : 'Standard A4 Landscape (297 × 210 mm)'}
            </strong>
          </div>
          <button
            type="button"
            onClick={handlePrintToPdf}
            className="inline-flex items-center gap-1.5 rounded bg-sky-700 px-3 py-1 font-medium text-white hover:bg-sky-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print to PDF
          </button>
        </div>
        {/* UK Clinical Header */}
        <header className="border-b-2 border-slate-900 pb-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-sky-800">
                {profile.clinicHeaderBrand || 'United Kingdom Glycaemic & Insulin Summary'}
              </div>
              <h2 className="mt-1 text-xl font-bold text-slate-900">
                Diabetes Outpatient &amp; GP Review Report
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">{presetLabel}</p>
            </div>
            <div className="text-right text-xs font-mono tabular-nums text-slate-700">
              <div>Generated: {formatDate(new Date().toISOString())}</div>
              <div>
                Period: {formatDate(metrics.startDateIso)} – {formatDate(metrics.endDateIso)}
              </div>
              <div>
                Data Sufficiency: {metrics.activeDays} days · {metrics.readingsPerDay} BG/day
                {metrics.cgmActiveTimePct !== null ? ` · CGM ${metrics.cgmActiveTimePct}%` : ''}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-slate-200 pt-3 text-xs sm:grid-cols-4">
            <div>
              <span className="block text-[11px] text-slate-500">Patient</span>
              <span className="font-semibold text-slate-900">{profile.fullName}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">NHS Number</span>
              <span className="font-mono font-semibold text-slate-900">{profile.nhsNumber}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Date of Birth</span>
              <span className="font-mono text-slate-900">{formatDate(profile.dateOfBirth)}</span>
            </div>
            <div>
              <span className="block text-[11px] text-slate-500">Classification</span>
              <span className="font-medium text-slate-900">
                {profile.diabetesType} · {profile.regimen}
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="block text-[11px] text-slate-500">GP Practice / Clinic</span>
              <span className="text-slate-800">{profile.gpPractice}</span>
            </div>
            <div className="sm:col-span-2">
              <span className="block text-[11px] text-slate-500">Clinician</span>
              <span className="text-slate-800">{profile.clinicianName}</span>
            </div>
          </div>
        </header>

        {/* Section 1: Glycaemic Metrics & Insulin Regimen */}
        <section className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 print-break-inside-avoid">
          <div className="rounded border border-slate-200 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              01. Glycaemic Control ({unitPrefs.glucose} &amp; {unitPrefs.hba1c})
            </h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-600">Mean Blood Glucose</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {metrics.meanMmol !== null ? formatGlucose(metrics.meanMmol, true) : '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">SD / %CV (Target ≤36%)</dt>
                <dd className="font-mono text-slate-900">
                  {metrics.sdMmol !== null ? formatGlucose(metrics.sdMmol, true) : '—'} ·{' '}
                  {metrics.cvPercent !== null ? `${metrics.cvPercent.toFixed(1)}%` : '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Risk Indices (LBGI / HBGI)</dt>
                <dd className="font-mono text-slate-900">
                  {metrics.lbgi !== null ? metrics.lbgi.toFixed(1) : '—'} /{' '}
                  {metrics.hbgi !== null ? metrics.hbgi.toFixed(1) : '—'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <dt className="font-medium text-slate-800">Estimated HbA1c (IFCC GMI)</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {metrics.gmiIfccMmolMol !== null
                    ? unitPrefs.hba1c === '%'
                      ? `${formatHba1c(metrics.gmiIfccMmolMol, metrics.gmiDcctPercent, true)} (${metrics.gmiIfccMmolMol} mmol/mol)`
                      : `${metrics.gmiIfccMmolMol} mmol/mol (${metrics.gmiDcctPercent?.toFixed(1)}%)`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded border border-slate-200 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              02. Insulin, DVLA &amp; Vitals Summary
            </h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600">Rapid / Basal</dt>
                <dd className="text-right font-medium text-slate-900">
                  {profile.rapidInsulin.split(' ')[0]} · {profile.basalInsulin.split(' ')[0]}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Mean TDD (Basal / Bolus)</dt>
                <dd className="font-mono font-semibold text-slate-900">
                  {metrics.insulin.meanTotalDailyDose !== null
                    ? `${metrics.insulin.meanTotalDailyDose.toFixed(1)}U (${metrics.insulin.basalSharePct}%/${metrics.insulin.bolusSharePct}%)`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">DVLA Pre-Drive (≥{formatGlucose(5.0, true)})</dt>
                <dd className="font-mono text-slate-900">
                  {metrics.dvla.totalDriveChecks > 0
                    ? `${metrics.dvla.compliantChecks}/${metrics.dvla.totalDriveChecks} (${metrics.dvla.compliancePct}%)`
                    : 'None logged'}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <dt className="text-slate-600">Latest BP / Weight / Peak Ketones</dt>
                <dd className="font-mono text-slate-900">
                  {metrics.vitals.latestBp
                    ? `${metrics.vitals.latestBp.systolic}/${metrics.vitals.latestBp.diastolic}`
                    : '—'}{' '}
                  · {metrics.vitals.latestWeightKg !== null ? formatWeight(metrics.vitals.latestWeightKg, true) : '—'}{' '}
                  ·{' '}
                  {metrics.vitals.maxKetonesMmol !== null
                    ? `${metrics.vitals.maxKetonesMmol} mmol/L`
                    : '0'}
                </dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Sections 3 & 4: NICE Time in Range + 24h AGP (side-by-side in A4 Landscape) */}
        <div
          className={`mt-5 grid gap-5 print-break-inside-avoid ${
            printOrientation === 'landscape' ? 'grid-cols-1 xl:grid-cols-12 print:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          <section
            className={`rounded border border-slate-200 p-4 print-break-inside-avoid ${
              printOrientation === 'landscape' ? 'xl:col-span-5 print:col-span-5' : ''
            }`}
          >
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-600">
              03. NICE Time-in-Range Distribution ({metrics.totalGlucoseReadings} readings)
            </h3>
            <TimeInRangeBreakdown metrics={metrics} profile={profile} />
          </section>

          <section
            className={`rounded border border-slate-200 p-4 print-break-inside-avoid ${
              printOrientation === 'landscape' ? 'xl:col-span-7 print:col-span-7' : ''
            }`}
          >
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              04. 24-Hour Ambulatory Glucose Profile (AGP)
            </h3>
            <AgpModalDayChart
              buckets={metrics.agpBuckets}
              entries={entries}
              profile={profile}
              height={printOrientation === 'landscape' ? 195 : 210}
              interactive={false}
            />
          </section>
        </div>

        {/* Optional Longitudinal Trend Chart */}
        {includeTrendChart && (
          <section className="mt-5 rounded border border-slate-200 p-4 print-break-inside-avoid">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              05. Longitudinal Blood Glucose &amp; Insulin Trend
            </h3>
            <LongitudinalTrendChart
              entries={entries}
              profile={profile}
              windowDays={windowDays}
              interactive={false}
            />
          </section>
        )}

        {/* Pattern Findings & Time-of-Day Matrix (side-by-side in A4 Landscape) */}
        <div
          className={`mt-5 grid gap-5 print-break-inside-avoid ${
            printOrientation === 'landscape' ? 'grid-cols-1 xl:grid-cols-12 print:grid-cols-12' : 'grid-cols-1'
          }`}
        >
          <section
            className={`rounded border border-slate-200 p-4 print-break-inside-avoid ${
              printOrientation === 'landscape' ? 'xl:col-span-5 print:col-span-5' : ''
            }`}
          >
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              {includeTrendChart ? '06.' : '05.'} Automated Glycaemic Pattern Findings
            </h3>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {metrics.patterns.map((p) => (
                <li key={p.id}>
                  <strong className="text-slate-900">{p.title}:</strong> {p.detail}
                </li>
              ))}
            </ul>
          </section>

          <section
            className={`rounded border border-slate-200 p-4 print-break-inside-avoid ${
              printOrientation === 'landscape' ? 'xl:col-span-7 print:col-span-7' : ''
            }`}
          >
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              {includeTrendChart ? '07.' : '06.'} Time-of-Day Glycaemic Matrix
            </h3>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 pr-3 font-medium">Window</th>
                  <th className="py-1.5 px-2 font-medium text-right">n</th>
                  <th className="py-1.5 px-2 font-medium text-right">Mean ({unitPrefs.glucose})</th>
                  <th className="py-1.5 px-2 font-medium text-right">Min–Max</th>
                  <th className="py-1.5 px-2 font-medium text-right">In Target</th>
                  <th className="py-1.5 pl-2 font-medium text-right">Avg Bolus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {metrics.timeOfDayStats.map((slot) => (
                  <tr key={slot.slotId}>
                    <td className="py-1.5 pr-3 font-sans text-slate-800">
                      {slot.label} ({slot.hoursLabel})
                    </td>
                    <td className="py-1.5 px-2 text-right">{slot.count}</td>
                    <td className="py-1.5 px-2 text-right font-semibold">
                      {slot.meanMmol !== null ? formatGlucose(slot.meanMmol) : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {slot.minMmol !== null && slot.maxMmol !== null
                        ? formatGlucoseRange(slot.minMmol, slot.maxMmol)
                        : '—'}
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      {slot.inRangePct !== null ? `${slot.inRangePct}%` : '—'}
                    </td>
                    <td className="py-1.5 pl-2 text-right">
                      {slot.avgBolus !== null ? `${slot.avgBolus.toFixed(1)} U` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        {/* Optional 7-Day Glucompass Diary Sheet */}
        {includeSevenDayGrid && (
          <section className="mt-5 print-break-inside-avoid">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              {includeTrendChart ? '08.' : '07.'} 7-Day Structured Diary Sheet
            </h3>
            <SevenDayGlucompassGrid entries={entries} profile={profile} />
          </section>
        )}

        {/* Hypo Log */}
        {includeHypoTable && (
          <section className="mt-5 rounded border border-slate-200 p-4 print-break-inside-avoid">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-600">
              {includeTrendChart
                ? includeSevenDayGrid
                  ? '09.'
                  : '08.'
                : includeSevenDayGrid
                  ? '08.'
                  : '07.'}{' '}
              Hypoglycaemia Log (&lt;{formatGlucose(profile.targetLowMmol, true)}) —{' '}
              {metrics.hypoEpisodes.length} recorded
            </h3>
            {metrics.hypoEpisodes.length === 0 ? (
              <p className="text-xs text-slate-500">
                No hypoglycaemic readings recorded during this reporting window.
              </p>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-1.5 pr-3 font-medium">UK Timestamp</th>
                    <th className="py-1.5 px-2 font-medium text-right">Glucose</th>
                    <th className="py-1.5 px-2 font-medium">Severity</th>
                    <th className="py-1.5 pl-2 font-medium">Context / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {metrics.hypoEpisodes.slice(0, 10).map((ep) => (
                    <tr key={ep.id}>
                      <td className="py-1.5 pr-3 font-mono tabular-nums">
                        {formatDateTime(ep.timestamp)}
                      </td>
                      <td className="py-1.5 px-2 text-right font-mono font-semibold text-rose-700">
                        {ep.glucoseMmol !== undefined ? formatGlucose(ep.glucoseMmol, true) : '—'}
                      </td>
                      <td className="py-1.5 px-2">
                        {(ep.glucoseMmol ?? 9) < HYPO_LEVEL_2_MMOL
                          ? `Level 2 (<${formatGlucose(HYPO_LEVEL_2_MMOL)})`
                          : `Level 1 (${formatGlucose(HYPO_LEVEL_2_MMOL)} to <${formatGlucose(HYPO_LEVEL_1_MMOL)})`}
                      </td>
                      <td className="py-1.5 pl-2 text-slate-600">
                        {ep.notes || ep.deviceName || 'Meter reading'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        )}

        <footer className="mt-5 border-t border-slate-200 pt-4 text-xs text-slate-700 print-break-inside-avoid">
          <div className="font-medium text-slate-800">Patient / Clinic Notes:</div>
          <p className="mt-1 text-slate-600">{clinicalSummaryNote}</p>
          <div className="mt-6 grid grid-cols-2 gap-8 pt-4">
            <div className="border-t border-slate-300 pt-1.5 text-[11px] text-slate-500">
              Clinician Review Signature &amp; GMC/NMC No.
            </div>
            <div className="border-t border-slate-300 pt-1.5 text-[11px] text-slate-500">
              Date Reviewed
            </div>
          </div>
        </footer>
      </article>
    </div>
  );
};

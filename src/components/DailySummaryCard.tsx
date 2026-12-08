import React, { useMemo } from 'react';
import { formatGlucose, formatGlucoseRange, glucoseUnitLabel } from '../utils/units';
import { Clock } from 'lucide-react';
import type { DiabetesEntry, PatientProfile } from '../types/diabetes';
import { calculateDailySummary, formatDateTime } from '../utils/ukClinical';

interface DailySummaryCardProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
}

export const DailySummaryCard: React.FC<DailySummaryCardProps> = ({
  entries,
  profile,
}) => {
  const summary = useMemo(
    () => calculateDailySummary(entries, profile),
    [entries, profile]
  );

  const tirHealthy = summary.timeInRangePct !== null && summary.timeInRangePct >= 70;

  return (
    <section
      aria-label="Daily Summary (Last 24 Hours)"
      className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-sky-700" />
          <h2 className="text-sm font-semibold text-slate-900">Daily Summary</h2>
          <span className="text-xs text-slate-500">
            · {summary.isLive24h ? 'Last 24 hours' : 'Latest 24h window'}
          </span>
        </div>

        <div className="font-mono text-xs text-slate-500 tabular-nums">
          {formatDateTime(summary.windowStartIso)} – {formatDateTime(summary.windowEndIso)} ·{' '}
          {summary.totalEntries} {summary.totalEntries === 1 ? 'entry' : 'entries'}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Average Blood Glucose */}
        <div className="rounded-md border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="text-xs font-medium text-slate-500">Average Blood Glucose (24h)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {summary.avgGlucoseMmol !== null ? formatGlucose(summary.avgGlucoseMmol) : '—'}
            </span>
            <span className="font-mono text-xs text-slate-400">{glucoseUnitLabel()}</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {summary.readingCount > 0 &&
            summary.minGlucoseMmol !== null &&
            summary.maxGlucoseMmol !== null
              ? `${summary.readingCount} readings · ${formatGlucoseRange(summary.minGlucoseMmol, summary.maxGlucoseMmol, true)}`
              : 'No glucose readings in 24h'}
          </div>
        </div>

        {/* Time in Range (24h) */}
        <div className="rounded-md border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="text-xs font-medium text-slate-500">
            Time in Range ({formatGlucoseRange(profile.targetLowMmol, profile.targetHighMmol)})
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                summary.timeInRangePct === null
                  ? 'text-slate-900'
                  : tirHealthy
                    ? 'text-emerald-700'
                    : 'text-amber-700'
              }`}
            >
              {summary.timeInRangePct !== null ? summary.timeInRangePct.toFixed(1) : '—'}
            </span>
            <span className="font-mono text-xs text-slate-400">%</span>
          </div>
          {summary.readingCount > 0 &&
          summary.belowRangePct !== null &&
          summary.timeInRangePct !== null &&
          summary.aboveRangePct !== null ? (
            <div className="mt-1.5 space-y-1">
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  style={{ width: `${summary.belowRangePct}%` }}
                  className="bg-rose-500"
                  title={`Below target: ${summary.belowRangePct.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${summary.timeInRangePct}%` }}
                  className="bg-emerald-500"
                  title={`In range: ${summary.timeInRangePct.toFixed(1)}%`}
                />
                <div
                  style={{ width: `${summary.aboveRangePct}%` }}
                  className="bg-amber-400"
                  title={`Above target: ${summary.aboveRangePct.toFixed(1)}%`}
                />
              </div>
              <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                {summary.inRangeCount}/{summary.readingCount} in target · Low {summary.lowCount} ·
                High {summary.highCount}
              </div>
            </div>
          ) : (
            <div className="mt-1 text-xs text-slate-500">No readings to calculate TIR</div>
          )}
        </div>

        {/* Total Insulin Units (24h) */}
        <div className="rounded-md border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="text-xs font-medium text-slate-500">Total Insulin (24h)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {summary.totalInsulinUnits > 0 ? summary.totalInsulinUnits.toFixed(1) : '0.0'}
            </span>
            <span className="font-mono text-xs text-slate-400">Units</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            Bolus {summary.bolusUnits.toFixed(1)} U · Basal {summary.basalUnits.toFixed(1)} U
          </div>
        </div>

        {/* Carbohydrates & Daily Glycaemic Events */}
        <div className="rounded-md border border-slate-100 bg-slate-50/70 p-3.5">
          <div className="text-xs font-medium text-slate-500">Carbohydrates Logged (24h)</div>
          <div className="mt-1.5 flex items-baseline gap-1.5">
            <span className="font-mono text-2xl font-semibold tabular-nums text-slate-900">
              {summary.totalCarbsGrams}
            </span>
            <span className="font-mono text-xs text-slate-400">g</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-500 tabular-nums">
            {summary.totalInsulinUnits > 0 && summary.totalCarbsGrams > 0
              ? `${(summary.totalCarbsGrams / summary.totalInsulinUnits).toFixed(1)} g per total U`
              : `${summary.lowCount} hypo · ${summary.highCount} high readings`}
          </div>
        </div>
      </div>
    </section>
  );
};

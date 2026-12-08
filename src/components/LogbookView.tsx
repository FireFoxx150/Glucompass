import React, { useMemo, useState } from 'react';
import { formatGlucose, formatWeight, glucoseUnitLabel } from '../utils/units';
import { Download, FileSpreadsheet, Plus, Search, Trash2 } from 'lucide-react';
import type { DiabetesEntry, EntrySource, PatientProfile } from '../types/diabetes';
import {
  formatDate,
  formatTime,
  getGlucoseClassification,
  getMealContextLabel,
} from '../utils/ukClinical';
import { exportPersonalExcelWorkbook } from '../utils/excelExport';
import { exportEntriesToCsv } from '../utils/csvExport';
import {
  MonthlyCalendarHeatmap,
  SevenDayGlucompassGrid,
  VitalsAndKetonesPanel,
} from './GlucompassViews';

interface LogbookViewProps {
  entries: DiabetesEntry[];
  profile: PatientProfile;
  onDeleteEntry: (id: string) => void;
  onClearSampleData: () => void;
  onOpenAddModal: () => void;
}

export const LogbookView: React.FC<LogbookViewProps> = ({
  entries,
  profile,
  onDeleteEntry,
  onClearSampleData,
  onOpenAddModal,
}) => {
  const [subTab, setSubTab] = useState<'chronological' | 'seven_day' | 'calendar' | 'vitals'>(
    'chronological'
  );
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [rangeFilter, setRangeFilter] = useState<
    'all' | 'hypo' | 'in_range' | 'high' | 'dvla'
  >('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | EntrySource>('all');

  const hasSampleData = useMemo(
    () => entries.some((e) => e.source === 'sample_data'),
    [entries]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const startMs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : 0;
    const endMs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : Infinity;

    return [...entries]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .filter((e) => {
        const ts = new Date(e.timestamp).getTime();
        if (ts < startMs || ts > endMs) return false;
        if (sourceFilter !== 'all' && e.source !== sourceFilter) return false;

        if (rangeFilter === 'dvla') {
          if (!e.preDriveCheck && e.mealContext !== 'driving') return false;
        } else if (rangeFilter !== 'all') {
          if (typeof e.glucoseMmol !== 'number') return false;
          if (rangeFilter === 'hypo' && e.glucoseMmol >= profile.targetLowMmol) return false;
          if (
            rangeFilter === 'in_range' &&
            (e.glucoseMmol < profile.targetLowMmol || e.glucoseMmol > profile.targetHighMmol)
          ) {
            return false;
          }
          if (rangeFilter === 'high' && e.glucoseMmol <= profile.targetHighMmol) return false;
        }

        if (q) {
          const hay = [
            formatDate(e.timestamp),
            e.deviceName || '',
            e.notes || '',
            e.bolusName || '',
            e.basalName || '',
            e.oralMedName || '',
            getMealContextLabel(e.mealContext),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [entries, search, dateFrom, dateTo, rangeFilter, sourceFilter, profile]);

  const handleExportExcel = () => {
    exportPersonalExcelWorkbook(
      entries,
      profile,
      dateFrom || undefined,
      dateTo || undefined
    );
  };

  const handleExportCsv = () => {
    exportEntriesToCsv(filtered, profile, {
      filenamePrefix: 'glucompass-logbook',
    });
  };

  const formatSourceLabel = (src: EntrySource): string => {
    switch (src) {
      case 'bluetooth_meter':
        return 'Bluetooth';
      case 'usb_meter':
        return 'USB Meter';
      case 'cgm_stream':
        return 'CGM';
      case 'insulin_pump':
        return 'Pump';
      case 'smart_pen':
        return 'Smart Pen';
      case 'csv_import':
        return 'Mobile CSV';
      case 'sample_data':
        return 'Sample';
      default:
        return 'Manual';
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Structured Clinical Logbook
          </h1>
          <p className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {filtered.length} of {entries.length} total records · {glucoseUnitLabel()}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {hasSampleData && (
            <button
              type="button"
              onClick={onClearSampleData}
              className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-rose-700 transition-colors whitespace-nowrap shrink-0"
            >
              Clear Sample Data
            </button>
          )}
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Reading / Vitals
          </button>
        </div>
      </div>

      {/* Glucompass Logbook View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 p-1">
          {[
            { id: 'chronological', label: 'Chronological Log' },
            { id: 'seven_day', label: '7-Day Glucompass Grid' },
            { id: 'calendar', label: 'Monthly Heatmap' },
            { id: 'vitals', label: 'Vitals & Ketones' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {subTab === 'chronological' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search date, device, note..."
                className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
              />
            </div>

            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Filter from date"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700"
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Filter to date"
              className="rounded-md border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs text-slate-700"
            />

            <select
              value={rangeFilter}
              onChange={(e) => setRangeFilter(e.target.value as typeof rangeFilter)}
              aria-label="Filter by glycaemic range"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Ranges</option>
              <option value="hypo">Hypo (&lt;{formatGlucose(profile.targetLowMmol)})</option>
              <option value="in_range">In Target</option>
              <option value="high">High (&gt;{formatGlucose(profile.targetHighMmol)})</option>
              <option value="dvla">DVLA Pre-Drive Checks</option>
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as 'all' | EntrySource)}
              aria-label="Filter by source"
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Sources</option>
              <option value="bluetooth_meter">Bluetooth Meter</option>
              <option value="usb_meter">USB Meter</option>
              <option value="cgm_stream">CGM Stream</option>
              <option value="insulin_pump">Insulin Pump</option>
              <option value="smart_pen">Smart Pen</option>
              <option value="csv_import">Mobile CSV</option>
              <option value="manual">Manual Entry</option>
              <option value="sample_data">Sample Dataset</option>
            </select>
          </div>
        )}
      </div>

      {subTab === 'seven_day' && (
        <SevenDayGlucompassGrid entries={entries} profile={profile} />
      )}

      {subTab === 'calendar' && (
        <div className="rounded-lg border border-slate-200 bg-white p-5">
          <MonthlyCalendarHeatmap entries={entries} profile={profile} />
        </div>
      )}

      {subTab === 'vitals' && <VitalsAndKetonesPanel entries={entries} />}

      {subTab === 'chronological' && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          {filtered.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-700">No matching diary entries</p>
              <p className="mt-1 text-xs text-slate-500">
                Adjust your search filters, sync a meter/CGM, or import your mobile insulin CSV.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Date</th>
                    <th className="py-2.5 px-3 font-medium">Time</th>
                    <th className="py-2.5 px-3 font-medium text-right">BG ({glucoseUnitLabel()})</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium text-right">Bolus (U)</th>
                    <th className="py-2.5 px-3 font-medium text-right">Basal / Rate</th>
                    <th className="py-2.5 px-3 font-medium text-right">Carbs (g)</th>
                    <th className="py-2.5 px-3 font-medium">Context · Source</th>
                    <th className="py-2.5 px-3 font-medium">Vitals / Notes</th>
                    <th className="py-2.5 pl-2 pr-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.slice(0, 250).map((entry) => {
                    const cls =
                      typeof entry.glucoseMmol === 'number'
                        ? getGlucoseClassification(entry.glucoseMmol, profile)
                        : null;

                    const toneClass =
                      cls?.tone === 'very_low' || cls?.tone === 'low'
                        ? 'text-rose-700 font-semibold'
                        : cls?.tone === 'high' || cls?.tone === 'very_high'
                          ? 'text-amber-700 font-semibold'
                          : 'text-emerald-700 font-semibold';

                    const extras: string[] = [];
                    if (entry.ketonesMmol !== undefined) {
                      extras.push(`Ketones ${entry.ketonesMmol.toFixed(1)} mmol/L`);
                    }
                    if (entry.bpSystolic !== undefined && entry.bpDiastolic !== undefined) {
                      extras.push(`BP ${entry.bpSystolic}/${entry.bpDiastolic}`);
                    }
                    if (entry.weightKg !== undefined) {
                      extras.push(formatWeight(entry.weightKg, true));
                    }
                    if (entry.oralMedName) {
                      extras.push(
                        `${entry.oralMedName}${entry.oralMedDose ? ` ${entry.oralMedDose}` : ''}`
                      );
                    }
                    if (entry.notes) extras.push(entry.notes);

                    return (
                      <tr key={entry.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 pl-4 pr-3 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatDate(entry.timestamp)}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatTime(entry.timestamp)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {typeof entry.glucoseMmol === 'number'
                            ? `${formatGlucose(entry.glucoseMmol)}${entry.isCgm ? ' (CGM)' : ''}`
                            : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {cls ? (
                            <span className={toneClass}>{cls.shortLabel}</span>
                          ) : (
                            <span className="text-slate-400">Insulin / Vital</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-indigo-700">
                          {entry.bolusUnits ? `${entry.bolusUnits.toFixed(1)}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-teal-700">
                          {entry.basalUnits
                            ? `${entry.basalUnits.toFixed(1)}U`
                            : entry.basalRateUhr
                              ? `${entry.basalRateUhr.toFixed(2)} U/h`
                              : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                          {entry.carbsGrams ? `${entry.carbsGrams}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {getMealContextLabel(entry.mealContext)} ·{' '}
                          {formatSourceLabel(entry.source)}
                          {entry.deviceName ? ` · ${entry.deviceName}` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                          {extras.join(' · ') || '—'}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            aria-label="Delete entry"
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-700 transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import type { DiabetesEntry, SyncedDeviceRecord } from '../types/diabetes';
import { formatGlucose, getUnitPrefs } from '../utils/units';
import {
  type CsvColumnMapping,
  type ParsedCsvDocument,
  convertCsvRowsToEntries,
  generateSampleMobileCsv,
  parseMobileCsvText,
} from '../utils/csvImporter';
import {
  type InsulinKind,
  isSingleValueExport,
  parseSingleValueExport,
} from '../utils/singleValueExport';
import { formatDateTime } from '../utils/ukClinical';

interface CsvImportViewProps {
  onImportEntries: (
    entries: DiabetesEntry[],
    record: Omit<SyncedDeviceRecord, 'id' | 'syncedAt'>
  ) => number;
}

export const CsvImportView: React.FC<CsvImportViewProps> = ({ onImportEntries }) => {
  const [rawText, setRawText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('Mobile Phone Insulin Export');
  const [doc, setDoc] = useState<ParsedCsvDocument | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [sourceUnit, setSourceUnit] = useState<'mmol/L' | 'mg/dL'>(() => getUnitPrefs().glucose);
  const [singleText, setSingleText] = useState<string | null>(null);
  const [insulinKind, setInsulinKind] = useState<InsulinKind>('bolus');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleParseText = (text: string, labelHint?: string) => {
    setErrorMsg(null);
    setImportSuccess(null);
    setRawText(text);
    if (labelHint) setSourceLabel(labelHint);

    const single = isSingleValueExport(text);
    setSingleText(single ? text : null);
    if (single) {
      setDoc(null);
      setMapping(null);
      return;
    }

    try {
      const parsed = parseMobileCsvText(text);
      setDoc(parsed);
      setMapping(parsed.suggestedMapping);
      setSourceUnit(parsed.detectedUnit);
    } catch (err) {
      setDoc(null);
      setMapping(null);
      setErrorMsg(err instanceof Error ? err.message : 'Unable to parse CSV text.');
    }
  };

  const handleFileChange = async (file: File) => {
    const content = await file.text();
    const cleanName = file.name.replace(/\.[^.]+$/, '');
    handleParseText(content, cleanName);
  };

  const handleDownloadTemplate = (preset: 'mysugr' | 'libreview' | 'generic_insulin') => {
    const csv = generateSampleMobileCsv(preset);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mobile-insulin-template-${preset}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const singleResult = useMemo(
    () => (singleText ? parseSingleValueExport(singleText, insulinKind, sourceLabel) : null),
    [singleText, insulinKind, sourceLabel]
  );

  const previewResult = useMemo(() => {
    if (singleResult) return singleResult;
    if (!doc || !mapping) return null;
    return convertCsvRowsToEntries(doc, mapping, sourceUnit, sourceLabel);
  }, [singleResult, doc, mapping, sourceUnit, sourceLabel]);

  const handleCommitImport = () => {
    if (!previewResult || previewResult.entries.length === 0) return;
    const added = onImportEntries(previewResult.entries, {
      deviceName: sourceLabel,
      transport:
        doc?.detectedPreset === 'cgm_pump'
          ? 'CGM / Pump'
          : doc?.detectedPreset === 'smart_pen'
            ? 'Smart Pen'
            : 'Mobile CSV',
      recordsImported: previewResult.entries.length,
      notes: singleResult
        ? `Single-value export · ${singleResult.insulinCount} insulin, ${singleResult.glucoseCount} glucose`
        : `${doc?.detectedPreset.toUpperCase() || 'CSV'} · ${sourceUnit}`,
    });
    setImportSuccess(
      `Imported ${previewResult.entries.length} records from "${sourceLabel}" (${added} new entries added to your logbook; ${previewResult.entries.length - added} duplicates skipped).`
    );
  };

  const columnSelectFields: Array<{ key: keyof CsvColumnMapping; label: string }> = [
    { key: 'timestampCol', label: 'Combined Timestamp' },
    { key: 'dateCol', label: 'Date (if split)' },
    { key: 'timeCol', label: 'Time (if split)' },
    { key: 'glucoseCol', label: 'Blood Glucose / CGM' },
    { key: 'bolusCol', label: 'Bolus / Rapid Insulin (U)' },
    { key: 'basalCol', label: 'Basal / Long Insulin (U)' },
    { key: 'basalRateCol', label: 'Pump Basal Rate (U/hr)' },
    { key: 'genericInsulinCol', label: 'Single Insulin Dose Col' },
    { key: 'insulinTypeCol', label: 'Insulin Name / Type Col' },
    { key: 'carbsCol', label: 'Carbohydrates (g)' },
    { key: 'ketonesCol', label: 'Blood Ketones (mmol/L)' },
    { key: 'bpSystolicCol', label: 'BP Systolic (mmHg)' },
    { key: 'bpDiastolicCol', label: 'BP Diastolic (mmHg)' },
    { key: 'weightCol', label: 'Weight' },
    { key: 'tagsCol', label: 'Meal Context / DVLA Tags' },
    { key: 'notesCol', label: 'Notes / Comments' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Mobile Phone Insulin, CGM &amp; Vitals CSV Importer
          </h1>
          <p className="text-xs text-slate-500">
            Import exported CSV logs from mySugr, FreeStyle LibreLink, Glooko, Tandem/Omnipod, NovoPen 6, or custom mobile apps
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleDownloadTemplate('generic_insulin')}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          Download CSV Template
        </button>
      </div>

      {importSuccess && (
        <div className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{importSuccess}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-5 space-y-4">
          <h2 className="inline-flex items-center gap-2 text-base font-semibold text-slate-900">
            <FileSpreadsheet className="h-4 w-4 text-teal-700" />
            1. Select Mobile / Device Export CSV
          </h2>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleFileChange(f);
            }}
            className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center"
          >
            <Upload className="h-6 w-6 text-slate-400" />
            <p className="mt-2 text-xs font-medium text-slate-800">
              Drop your mobile CSV export here, or browse from device
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Supports comma, semicolon, or tab-separated files · ISO dates and your system's date order
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFileChange(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mt-3 rounded-md bg-sky-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-sky-800 transition-colors"
            >
              Choose CSV File
            </button>
          </div>

          <div className="space-y-1.5 border-t border-slate-100 pt-3">
            <label htmlFor="csv-paste" className="block text-xs font-medium text-slate-700">
              Or paste raw CSV text
            </label>
            <textarea
              id="csv-paste"
              rows={4}
              value={rawText}
              onChange={(e) => handleParseText(e.target.value, 'Pasted Mobile CSV')}
              placeholder="Timestamp,Glucose (mmol/L),Insulin Units,Insulin Type,Carbs (g),Notes"
              className="w-full rounded-md border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none"
            />
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-7 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              2. Column Mapping &amp; Unit Check
            </h2>
            <p className="text-xs text-slate-500">
              {singleResult
                ? 'Format recognised: no column mapping needed.'
                : doc
                ? `Detected ${doc.rows.length} rows · Format: ${doc.detectedPreset} · Auto-classifies Rapid vs Basal, CGM, Pump Basal Rates, Ketones & Vitals`
                : 'Load a CSV file on the left to inspect and verify columns.'}
            </p>
          </div>

          {singleResult ? (
            <div className="space-y-3 text-xs text-slate-700">
              <p>
                Single-value export detected (Serial; Timestamp; Time; Value). Found{' '}
                <strong>{singleResult.insulinCount} insulin doses</strong> (values under 50, read as units) and{' '}
                <strong>{singleResult.glucoseCount} glucose readings</strong> (read as mg/dL).
              </p>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Insulin type for these doses
                </label>
                <select
                  value={insulinKind}
                  onChange={(e) => setInsulinKind(e.target.value as InsulinKind)}
                  className="mt-1 rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="bolus">Rapid-acting (bolus)</option>
                  <option value="basal">Long-acting (basal)</option>
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  Rapid-acting doses count towards insulin on board; long-acting ones do not.
                </p>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Source label</label>
                <input
                  type="text"
                  value={sourceLabel}
                  onChange={(e) => setSourceLabel(e.target.value)}
                  className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                />
              </div>
            </div>
          ) : doc && mapping ? (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-b border-slate-100 pb-4">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Source Label (for Logbook &amp; GP Report)
                  </label>
                  <input
                    type="text"
                    value={sourceLabel}
                    onChange={(e) => setSourceLabel(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-200 px-2.5 py-1.5 text-xs text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Glucose Unit in Source CSV
                  </label>
                  <div className="mt-1 flex items-center gap-1 rounded border border-slate-200 bg-slate-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setSourceUnit('mmol/L')}
                      className={`flex-1 rounded py-1 text-xs font-medium ${
                        sourceUnit === 'mmol/L'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      mmol/L (UK)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSourceUnit('mg/dL')}
                      className={`flex-1 rounded py-1 text-xs font-medium ${
                        sourceUnit === 'mg/dL'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      mg/dL (Auto-convert ÷ 18.02)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {columnSelectFields.map((field) => (
                  <div key={field.key}>
                    <label className="block text-[11px] font-medium text-slate-600">
                      {field.label}
                    </label>
                    <select
                      value={mapping[field.key]}
                      onChange={(e) =>
                        setMapping({ ...mapping, [field.key]: e.target.value })
                      }
                      className="mt-1 w-full rounded border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-800"
                    >
                      <option value="">— Not mapped —</option>
                      {doc.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex h-52 items-center justify-center rounded border border-dashed border-slate-200 bg-slate-50/50 text-xs text-slate-500">
              No CSV loaded yet. Upload a phone export or paste CSV text.
            </div>
          )}
        </section>
      </div>

      {previewResult && (
        <section className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                3. Normalised Preview ({previewResult.entries.length} valid records)
              </h2>
              <p className="text-xs text-slate-500">
                {previewResult.skippedRows} empty or non-record rows skipped · All glucose values are stored in mmol/L and shown in your chosen unit
              </p>
            </div>

            <button
              type="button"
              disabled={previewResult.entries.length === 0}
              onClick={handleCommitImport}
              className="rounded-md bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              Import {previewResult.entries.length} Records into Logbook
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="py-2 pl-3 pr-3 font-medium">UK Timestamp</th>
                  <th className="py-2 px-3 font-medium text-right">BG ({getUnitPrefs().glucose})</th>
                  <th className="py-2 px-3 font-medium text-right">Bolus (U)</th>
                  <th className="py-2 px-3 font-medium text-right">Basal / Rate</th>
                  <th className="py-2 px-3 font-medium text-right">Carbs (g)</th>
                  <th className="py-2 px-3 font-medium">Vitals / Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {previewResult.entries.slice(0, 10).map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 pl-3 pr-3 text-slate-800">
                      {formatDateTime(entry.timestamp)}
                    </td>
                    <td className="py-2 px-3 text-right font-semibold text-slate-900">
                      {typeof entry.glucoseMmol === 'number'
                        ? formatGlucose(entry.glucoseMmol)
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-indigo-700">
                      {entry.bolusUnits ? entry.bolusUnits.toFixed(1) : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-teal-700">
                      {entry.basalUnits
                        ? `${entry.basalUnits.toFixed(1)}U`
                        : entry.basalRateUhr
                          ? `${entry.basalRateUhr.toFixed(2)} U/h`
                          : '—'}
                    </td>
                    <td className="py-2 px-3 text-right text-slate-700">
                      {entry.carbsGrams ?? '—'}
                    </td>
                    <td className="py-2 px-3 font-sans text-slate-600">
                      {[
                        entry.ketonesMmol !== undefined ? `Ketones ${entry.ketonesMmol}` : null,
                        entry.bpSystolic ? `BP ${entry.bpSystolic}/${entry.bpDiastolic}` : null,
                        entry.weightKg !== undefined ? `${entry.weightKg}kg` : null,
                        entry.bolusName,
                        entry.basalName,
                        entry.notes,
                      ]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

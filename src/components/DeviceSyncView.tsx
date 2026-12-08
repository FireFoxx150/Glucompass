import React, { useMemo, useRef, useState } from 'react';
import { GlucoseInput } from './GlucoseInput';
import { glucoseUnitLabel } from '../utils/units';
import { Bluetooth, CheckCircle2, FileUp, Terminal, Usb } from 'lucide-react';
import type {
  BasalSegment,
  DiabetesEntry,
  PatientProfile,
  SyncedDeviceRecord,
} from '../types/diabetes';
import {
  KNOWN_UK_METERS,
  getHardwareCapabilities,
  parseSerialMeterLines,
  probeWebUsbMeter,
  syncBluetoothGlucoseMeter,
  syncWebSerialMeter,
} from '../utils/meterProtocols';
import { formatDateTime } from '../utils/ukClinical';
import { syncGlucoRxMeter } from '../utils/glucorxHid';
import { syncFreeStyleMeter } from '../utils/freestyleHid';

interface DeviceSyncViewProps {
  profile: PatientProfile;
  onUpdateProfile: (next: PatientProfile) => void;
  syncedDevices: SyncedDeviceRecord[];
  onImportEntries: (
    entries: DiabetesEntry[],
    record: Omit<SyncedDeviceRecord, 'id' | 'syncedAt'>
  ) => number;
}

export const DeviceSyncView: React.FC<DeviceSyncViewProps> = ({
  profile,
  onUpdateProfile,
  syncedDevices,
  onImportEntries,
}) => {
  const capabilities = useMemo(() => getHardwareCapabilities(), []);
  const [selectedMeterId, setSelectedMeterId] = useState<string>(KNOWN_UK_METERS[0].id);
  const [serialBaud, setSerialBaud] = useState<number>(9600);
  const [isBusy, setIsBusy] = useState(false);
  const [logs, setLogs] = useState<string[]>([
    'Ready. Choose Bluetooth LE (GATT 0x1808), WebUSB, Web Serial, CGM/Pump, or Smart Pen import.',
  ]);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'neutral' | 'success' | 'error';
    text: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const appendLog = (msg: string) => {
    const stamp = new Date().toLocaleTimeString();
    setLogs((prev) => [...prev.slice(-25), `[${stamp}] ${msg}`]);
  };

  const selectedMeter =
    KNOWN_UK_METERS.find((m) => m.id === selectedMeterId) ?? KNOWN_UK_METERS[0];

  const handleBluetoothSync = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const { deviceName, entries } = await syncBluetoothGlucoseMeter(appendLog);
      if (entries.length === 0) {
        setStatusMessage({
          tone: 'neutral',
          text: `Connected to ${deviceName}, but 0 stored glucose records were returned.`,
        });
      } else {
        const added = onImportEntries(entries, {
          deviceName,
          transport: 'Bluetooth LE',
          recordsImported: entries.length,
          notes: 'BLE GATT Glucose Profile (0x1808)',
        });
        setStatusMessage({
          tone: 'success',
          text: `Synced ${entries.length} readings from ${deviceName} (${added} new records added).`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bluetooth sync failed.';
      appendLog(`Error: ${msg}`);
      setStatusMessage({ tone: 'error', text: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleWebUsbProbe = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const info = await probeWebUsbMeter(appendLog);
      setStatusMessage({
        tone: 'neutral',
        text: `USB meter identified: ${info.deviceName} (VID 0x${info.vendorId.toString(16)}, Serial ${info.serialNumber}). Use Web Serial or USB File Import below if your meter mounts as a serial port or drive.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'WebUSB pairing cancelled or failed.';
      appendLog(`Error: ${msg}`);
      setStatusMessage({ tone: 'error', text: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleWebSerialSync = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      const { deviceName, entries, rawSample } = await syncWebSerialMeter(serialBaud, appendLog);
      if (entries.length > 0) {
        const added = onImportEntries(entries, {
          deviceName,
          transport: 'Web Serial',
          recordsImported: entries.length,
          notes: `USB-Serial ${serialBaud} baud`,
        });
        setStatusMessage({
          tone: 'success',
          text: `Downloaded ${entries.length} readings via USB Serial from ${deviceName} (${added} new).`,
        });
      } else {
        appendLog(
          rawSample
            ? `Received ${rawSample.length} bytes, but no standard timestamp/mmol/L lines matched.`
            : 'No serial payload returned from meter wakeup probe.'
        );
        setStatusMessage({
          tone: 'neutral',
          text: `Opened ${deviceName} at ${serialBaud} baud. Trigger "Send/PC Link" on the meter or use USB File Import if your meter requires a vendor dump file.`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Web Serial connection failed.';
      appendLog(`Error: ${msg}`);
      setStatusMessage({ tone: 'error', text: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleGlucoRxSync = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      appendLog('Make sure the meter is on and shows "USB" or "PC" on its screen.');
      const { deviceName, entries, recordCount, skippedRecords } = await syncGlucoRxMeter(appendLog);
      const added = onImportEntries(entries, {
        deviceName,
        transport: 'WebHID',
        recordsImported: entries.length,
        notes: 'USB HID cable (CP2110)',
      });
      const skipped = skippedRecords > 0 ? `, ${skippedRecords} unreadable skipped` : '';
      setStatusMessage({
        tone: 'success',
        text: `Read ${recordCount} record(s) from ${deviceName}: ${entries.length} readings (${added} new${skipped}).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GlucoRx USB connection failed.';
      appendLog(`Error: ${msg}`);
      setStatusMessage({ tone: 'error', text: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleFreeStyleSync = async () => {
    setIsBusy(true);
    setStatusMessage(null);
    try {
      appendLog('Experimental driver: check imported readings against the meter display.');
      const { deviceName, entries, recordCount, skippedRecords } = await syncFreeStyleMeter(appendLog);
      const added = onImportEntries(entries, {
        deviceName,
        transport: 'WebHID',
        recordsImported: entries.length,
        notes: 'USB HID cable (experimental driver)',
      });
      const skipped = skippedRecords > 0 ? `, ${skippedRecords} unreadable skipped` : '';
      setStatusMessage({
        tone: 'success',
        text: `Read ${recordCount} record(s) from ${deviceName}: ${entries.length} readings (${added} new${skipped}). This driver is experimental: please check a few values against the meter.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'FreeStyle USB connection failed.';
      appendLog(`Error: ${msg}`);
      setStatusMessage({ tone: 'error', text: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleUsbFileUpload = async (file: File) => {
    setStatusMessage(null);
    try {
      const text = await file.text();
      const label = `${selectedMeter.manufacturer} ${selectedMeter.model} (USB File)`;
      const entries = parseSerialMeterLines(text, label);
      if (entries.length === 0) {
        setStatusMessage({
          tone: 'error',
          text: `Could not detect date + glucose lines in ${file.name}. If this is a structured CSV export, open the CSV Import tab for full column mapping.`,
        });
        return;
      }
      const added = onImportEntries(entries, {
        deviceName: label,
        transport: 'USB File',
        recordsImported: entries.length,
        notes: file.name,
      });
      appendLog(`Parsed ${entries.length} readings from USB file ${file.name}.`);
      setStatusMessage({
        tone: 'success',
        text: `Imported ${entries.length} readings from ${file.name} (${added} new records added).`,
      });
    } catch (err) {
      setStatusMessage({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Failed to read USB meter file.',
      });
    }
  };

  const basalSchedule: BasalSegment[] = profile.pumpBasalSchedule ?? [
    { startHour: 0, rateUhr: 0.75 },
    { startHour: 3, rateUhr: 0.95 },
    { startHour: 7, rateUhr: 0.85 },
    { startHour: 12, rateUhr: 0.8 },
    { startHour: 18, rateUhr: 0.85 },
    { startHour: 22, rateUhr: 0.75 },
  ];

  const handleBasalRateChange = (idx: number, nextRate: number) => {
    const updated = basalSchedule.map((seg, i) =>
      i === idx ? { ...seg, rateUhr: Math.max(0, Math.round(nextRate * 100) / 100) } : seg
    );
    onUpdateProfile({ ...profile, pumpBasalSchedule: updated });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            USB, Bluetooth, CGM, Pump &amp; Smart Pen Sync
          </h1>
          <p className="text-xs text-slate-500">
            Connect compatible UK BGM meters, CGM readers, insulin pumps, and smart pens directly in browser
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600">
          <span>
            Bluetooth LE:{' '}
            <strong className={capabilities.webBluetooth ? 'text-emerald-700' : 'text-amber-700'}>
              {capabilities.webBluetooth ? 'Available' : 'Unavailable'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            WebUSB:{' '}
            <strong className={capabilities.webUsb ? 'text-emerald-700' : 'text-amber-700'}>
              {capabilities.webUsb ? 'Available' : 'Unavailable'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Web Serial:{' '}
            <strong className={capabilities.webSerial ? 'text-emerald-700' : 'text-amber-700'}>
              {capabilities.webSerial ? 'Available' : 'Unavailable'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            WebHID:{' '}
            <strong className={capabilities.webHid ? 'text-emerald-700' : 'text-amber-700'}>
              {capabilities.webHid ? 'Available' : 'Unavailable'}
            </strong>
          </span>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`flex items-start gap-2.5 rounded-lg border p-3.5 text-xs ${
            statusMessage.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : statusMessage.tone === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-slate-200 bg-slate-100 text-slate-800'
          }`}
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* Meter Profile Selector */}
      <div className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <label htmlFor="meter-select" className="block text-xs font-medium text-slate-700">
              Select Target Diabetes Device (BGM / CGM / Pump / Smart Pen)
            </label>
            <p className="mt-0.5 text-xs text-slate-500">
              {selectedMeter.category} · {selectedMeter.notes}
            </p>
          </div>
          <select
            id="meter-select"
            value={selectedMeterId}
            onChange={(e) => setSelectedMeterId(e.target.value)}
            className="w-full sm:w-96 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-sky-600 focus:outline-none"
          >
            {KNOWN_UK_METERS.map((m) => (
              <option key={m.id} value={m.id}>
                [{m.category}] {m.manufacturer} — {m.model} ({m.transports.join(' / ')})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Dual Transport Cards: Bluetooth LE & USB */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-base font-semibold text-slate-900">
                <Bluetooth className="h-4 w-4 text-sky-700" />
                Bluetooth Low Energy (BLE 0x1808)
              </h2>
              <span className="font-mono text-[11px] text-slate-500">IEEE-11073 SFLOAT</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Pairs with Bluetooth SIG Glucose Profile meters (Contour Next One, Accu-Chek Guide/Instant, OneTouch Verio, CareSens, GlucoRx) and downloads stored records via RACP OpCode <code className="font-mono">0x01</code>.
            </p>
            <div className="rounded border border-slate-100 bg-slate-50 p-3 text-xs text-slate-600">
              Put your meter into Bluetooth pairing mode, click <strong>Pair &amp; Download via Bluetooth</strong>, and select the device in the browser prompt.
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleBluetoothSync}
              className="inline-flex items-center gap-2 rounded-md bg-sky-700 px-4 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Bluetooth className="h-3.5 w-3.5" />
              Pair &amp; Download via Bluetooth
            </button>
          </div>
        </section>

        <section className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="inline-flex items-center gap-2 text-base font-semibold text-slate-900">
                <Usb className="h-4 w-4 text-teal-700" />
                USB Cable, Serial &amp; CGM / Pump Dump
              </h2>
              <span className="font-mono text-[11px] text-slate-500">WebUSB / Web Serial</span>
            </div>
            <p className="text-xs leading-relaxed text-slate-600">
              Supports direct USB HID identification (Roche, Abbott Libre, Ascensia, Dexcom), USB-to-Serial data cables (CareSens, GlucoRx FTDI/CP210x), or importing device dump files.
            </p>

            <div className="flex flex-wrap items-center gap-3 rounded border border-slate-100 bg-slate-50 p-3 text-xs">
              <label htmlFor="baud-rate" className="font-medium text-slate-700">
                Serial Baud Rate:
              </label>
              <select
                id="baud-rate"
                value={serialBaud}
                onChange={(e) => setSerialBaud(Number(e.target.value))}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800"
              >
                <option value={9600}>9600 bps (Standard)</option>
                <option value={19200}>19200 bps</option>
                <option value={38400}>38400 bps</option>
                <option value={115200}>115200 bps (Libre / High-speed)</option>
              </select>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={handleWebSerialSync}
              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Usb className="h-3.5 w-3.5" />
              Connect USB Serial
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleGlucoRxSync}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Usb className="h-3.5 w-3.5" />
              Connect GlucoRx (USB HID)
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleFreeStyleSync}
              className="inline-flex items-center gap-1.5 rounded-md bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Usb className="h-3.5 w-3.5" />
              Connect FreeStyle Neo (USB HID, experimental)
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleWebUsbProbe}
              className="rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              Probe WebUSB Device
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,.tsv,.log"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleUsbFileUpload(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileUp className="h-3.5 w-3.5" />
              Import USB Dump
            </button>
          </div>
        </section>
      </div>

      {/* CGM, Insulin Pump & Smart Pen Sync + Basal Schedule */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-12 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Therapy Ratios &amp; Pump Basal Profile
            </h2>
            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-600">
                ICR (1U:g)
                <input
                  type="number"
                  step="1"
                  value={profile.icrGramsPerUnit ?? ''}
                  placeholder="Not set"
                  onChange={(e) =>
                    onUpdateProfile({
                      ...profile,
                      icrGramsPerUnit: Number(e.target.value) || undefined,
                    })
                  }
                  className="w-14 rounded border border-slate-200 px-1.5 py-1 font-mono text-slate-900"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-600">
                ISF ({glucoseUnitLabel()})
                <span className="w-16">
                  <GlucoseInput
                    ariaLabel={`Correction factor, ${glucoseUnitLabel()} per unit`}
                    mode="perUnit"
                    valueMmol={profile.isfMmolPerUnit}
                    minMmol={0.2}
                    maxMmol={25}
                    placeholder="Not set"
                    onChangeMmol={(v) => onUpdateProfile({ ...profile, isfMmolPerUnit: v })}
                    className="w-full rounded border border-slate-200 px-1.5 py-1 font-mono text-slate-900"
                  />
                </span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {basalSchedule.map((seg, idx) => (
              <div key={seg.startHour} className="rounded border border-slate-200 p-2 text-xs">
                <div className="font-mono text-[11px] text-slate-500">
                  {String(seg.startHour).padStart(2, '0')}:00
                </div>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="10"
                  value={seg.rateUhr}
                  onChange={(e) => handleBasalRateChange(idx, parseFloat(e.target.value) || 0)}
                  className="mt-1 w-full rounded border border-slate-200 px-1.5 py-1 font-mono text-xs text-slate-900"
                />
                <div className="mt-0.5 text-[10px] text-slate-400">U/hr</div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Hardware Diagnostic Log & Recent Sync History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <div className="mb-3 flex items-center gap-2">
            <Terminal className="h-4 w-4 text-slate-500" />
            <h3 className="text-sm font-semibold text-slate-900">Device Transfer Log</h3>
          </div>
          <div className="h-44 overflow-y-auto rounded border border-slate-200 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            {logs.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-6">
          <h3 className="mb-3 text-sm font-semibold text-slate-900">
            Recent Sync &amp; Import History
          </h3>
          {syncedDevices.length === 0 ? (
            <p className="text-xs text-slate-500">No devices synced yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Device / Source</th>
                    <th className="py-2 px-2 font-medium">Transport</th>
                    <th className="py-2 px-2 font-medium text-right">Records</th>
                    <th className="py-2 pl-2 font-medium text-right">Synced</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {syncedDevices.slice(0, 8).map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-2 pr-3 font-medium text-slate-800">{rec.deviceName}</td>
                      <td className="py-2 px-2 text-slate-600">{rec.transport}</td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                        {rec.recordsImported}
                      </td>
                      <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-500">
                        {formatDateTime(rec.syncedAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

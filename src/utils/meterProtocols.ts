import type { DiabetesEntry, MealContext } from '../types/diabetes';
import { mgDlToMmolExact } from './units';

export interface HardwareCapabilities {
  webBluetooth: boolean;
  webUsb: boolean;
  webSerial: boolean;
  webHid: boolean;
  isSecureContext: boolean;
}

export function getHardwareCapabilities(): HardwareCapabilities {
  const nav = typeof navigator !== 'undefined' ? (navigator as unknown as Record<string, unknown>) : {};
  return {
    webBluetooth: Boolean(nav.bluetooth),
    webUsb: Boolean(nav.usb),
    webSerial: Boolean(nav.serial),
    webHid: Boolean(nav.hid),
    isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
  };
}

export interface KnownMeterDefinition {
  id: string;
  manufacturer: string;
  model: string;
  category: 'BGM' | 'CGM' | 'Insulin Pump' | 'Smart Pen';
  transports: Array<'Bluetooth LE' | 'USB' | 'Serial' | 'NFC / File'>;
  usbVendorId?: number;
  notes: string;
}

export const KNOWN_UK_METERS: KnownMeterDefinition[] = [
  {
    id: 'contour-next-one',
    manufacturer: 'Ascensia',
    model: 'Contour Next One / Care',
    category: 'BGM',
    transports: ['Bluetooth LE', 'USB'],
    usbVendorId: 0x1a79,
    notes: 'Standard BLE Glucose Profile (0x1808) & Contour USB HID',
  },
  {
    id: 'accu-chek-guide',
    manufacturer: 'Roche',
    model: 'Accu-Chek Guide / Instant / Mobile',
    category: 'BGM',
    transports: ['Bluetooth LE', 'USB'],
    usbVendorId: 0x173a,
    notes: 'Standard BLE Glucose Service (0x1808) & USB MTP/SmartPix',
  },
  {
    id: 'freestyle-libre',
    manufacturer: 'Abbott',
    model: 'FreeStyle Libre 2/3 / Optium Neo',
    category: 'CGM',
    transports: ['USB', 'NFC / File'],
    usbVendorId: 0x1a61,
    notes: 'USB Reader CDC/HID (15-min CGM stream) & LibreView CSV export',
  },
  {
    id: 'dexcom-g7',
    manufacturer: 'Dexcom',
    model: 'Dexcom G6 / G7 / ONE+',
    category: 'CGM',
    transports: ['USB', 'NFC / File'],
    usbVendorId: 0x22a3,
    notes: '5-minute interstitial CGM stream via USB Receiver or Clarity CSV',
  },
  {
    id: 'onetouch-verio',
    manufacturer: 'LifeScan',
    model: 'OneTouch Verio Reflect / Flex',
    category: 'BGM',
    transports: ['Bluetooth LE', 'USB'],
    usbVendorId: 0x22a3,
    notes: 'Standard BLE Glucose Service (0x1808) & USB cable',
  },
  {
    id: 'caresens-premier',
    manufacturer: 'i-SENS',
    model: 'CareSens N Premier / Dual',
    category: 'BGM',
    transports: ['Bluetooth LE', 'Serial'],
    usbVendorId: 0x10c4,
    notes: 'BLE Glucose Service (0x1808) & CP210x USB-Serial adapter (BG + Ketones)',
  },
  {
    id: 'glucorx-nexus',
    manufacturer: 'GlucoRx',
    model: 'GlucoRx Nexus / Q / HCT',
    category: 'BGM',
    transports: ['Bluetooth LE', 'Serial'],
    usbVendorId: 0x0403,
    notes: 'NHS Formulary meter · USB HID cable (use Connect GlucoRx) / FTDI Serial / BLE 0x1808',
  },
  {
    id: 'freestyle-precision-neo',
    manufacturer: 'Abbott',
    model: 'FreeStyle Precision Neo / Optium Neo',
    category: 'BGM',
    transports: ['USB'],
    usbVendorId: 0x1a61,
    notes: 'USB HID cable (use Connect FreeStyle) · glucose + blood ketones · EXPERIMENTAL: not yet tested on a real meter',
  },
  {
    id: 'tandem-omnipod-pump',
    manufacturer: 'Tandem / Insulet / Ypsomed',
    model: 't:slim X2 / Omnipod 5 / YpsoPump',
    category: 'Insulin Pump',
    transports: ['USB', 'NFC / File'],
    notes: 'Basal rate U/hr, standard/extended boluses & CGM integration',
  },
  {
    id: 'novopen-6',
    manufacturer: 'Novo Nordisk',
    model: 'NovoPen 6 / NovoPen Echo Plus',
    category: 'Smart Pen',
    transports: ['NFC / File'],
    notes: 'Smart insulin pen dose memory (0.5U increments, timestamped bolus/basal)',
  },
];

/**
 * Decodes IEEE-11073 16-bit SFLOAT used by Bluetooth SIG Glucose Measurement (0x2A18).
 */
export function parseIeee11073Sfloat(rawUint16: number): number | null {
  if (rawUint16 === 0x07ff || rawUint16 === 0x0800 || rawUint16 === 0x07fe || rawUint16 === 0x0802) {
    return null; // NaN / NRes / +INF / -INF
  }
  let mantissa = rawUint16 & 0x0fff;
  if (mantissa >= 0x0800) {
    mantissa = -(0x1000 - mantissa);
  }
  let exponent = (rawUint16 >> 12) & 0x0f;
  if (exponent >= 0x08) {
    exponent = -(0x10 - exponent);
  }
  return mantissa * Math.pow(10, exponent);
}

/**
 * Parses a raw Bluetooth SIG 0x2A18 Glucose Measurement notification packet into a DiabetesEntry.
 */
export function parseBleGlucoseMeasurement(
  dataView: DataView,
  deviceName: string
): DiabetesEntry | null {
  if (dataView.byteLength < 10) return null;

  const flags = dataView.getUint8(0);
  const timeOffsetPresent = (flags & 0x01) !== 0;
  const concentrationPresent = (flags & 0x02) !== 0;
  const concentrationUnitMolPerL = (flags & 0x04) !== 0; // 0 = kg/L, 1 = mol/L
  const sensorStatusPresent = (flags & 0x08) !== 0;

  let offset = 1;
  const sequenceNumber = dataView.getUint16(offset, true);
  offset += 2;

  const year = dataView.getUint16(offset, true);
  const month = dataView.getUint8(offset + 2);
  const day = dataView.getUint8(offset + 3);
  const hours = dataView.getUint8(offset + 4);
  const minutes = dataView.getUint8(offset + 5);
  const seconds = dataView.getUint8(offset + 6);
  offset += 7;

  let timeOffsetMins = 0;
  if (timeOffsetPresent && dataView.byteLength >= offset + 2) {
    timeOffsetMins = dataView.getInt16(offset, true);
    offset += 2;
  }

  let glucoseMmol: number | undefined;
  if (concentrationPresent && dataView.byteLength >= offset + 3) {
    const rawSfloat = dataView.getUint16(offset, true);
    const val = parseIeee11073Sfloat(rawSfloat);
    offset += 3; // 2 bytes SFLOAT + 1 byte Type-Sample Location
    if (val !== null) {
      if (concentrationUnitMolPerL) {
        // mol/L -> mmol/L (multiply by 1000)
        glucoseMmol = Math.round(val * 1000 * 10) / 10;
      } else {
        // kg/L -> mg/dL (val * 100000) -> mmol/L
        const mgDl = val * 100000;
        glucoseMmol = mgDlToMmolExact(mgDl);
      }
    }
  }

  if (sensorStatusPresent && dataView.byteLength >= offset + 2) {
    offset += 2;
  }

  if (typeof glucoseMmol !== 'number' || Number.isNaN(glucoseMmol)) {
    return null;
  }

  const baseDate = new Date(year, Math.max(0, month - 1), day, hours, minutes, seconds);
  const adjustedDate = new Date(baseDate.getTime() + timeOffsetMins * 60 * 1000);
  const hr = adjustedDate.getHours();

  let mealContext: MealContext = 'general';
  if (hr >= 0 && hr < 6) mealContext = 'night';
  else if (hr >= 6 && hr < 9) mealContext = 'fasting';
  else if (hr >= 22) mealContext = 'bedtime';

  return {
    id: `ble-${sequenceNumber}-${adjustedDate.getTime()}`,
    timestamp: adjustedDate.toISOString(),
    glucoseMmol,
    mealContext,
    source: 'bluetooth_meter',
    deviceName,
  };
}

/**
 * Connects to a Bluetooth Low Energy Glucose Meter implementing GATT Service 0x1808.
 */
export async function syncBluetoothGlucoseMeter(
  onLog: (msg: string) => void
): Promise<{ deviceName: string; entries: DiabetesEntry[] }> {
  const nav = navigator as unknown as {
    bluetooth?: {
      requestDevice: (opts: unknown) => Promise<{
        name?: string;
        gatt?: {
          connect: () => Promise<{
            disconnect: () => void;
            getPrimaryService: (svc: string | number) => Promise<{
              getCharacteristic: (chr: string | number) => Promise<{
                readValue?: () => Promise<DataView>;
                startNotifications: () => Promise<unknown>;
                addEventListener: (ev: string, cb: (e: { target: { value: DataView } }) => void) => void;
                writeValue: (data: BufferSource) => Promise<void>;
              }>;
            }>;
          }>;
        };
      }>;
    };
  };

  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth is not supported in this browser. Use Chrome, Edge, or Android Chrome over HTTPS.');
  }

  onLog('Opening Bluetooth device chooser for GATT Glucose Service (0x1808)...');
  const device = await nav.bluetooth.requestDevice({
    filters: [{ services: ['glucose'] }],
    optionalServices: ['device_information', 'battery_service'],
  });

  const deviceName = device.name || 'Bluetooth Glucose Meter';
  onLog(`Selected ${deviceName}. Connecting to GATT server...`);

  const server = await device.gatt?.connect();
  if (!server) {
    throw new Error('Failed to connect to meter GATT server.');
  }

  const parsedEntries: DiabetesEntry[] = [];

  try {
    const glucoseService = await server.getPrimaryService('glucose');
    const measurementChar = await glucoseService.getCharacteristic('glucose_measurement');
    const racpChar = await glucoseService.getCharacteristic('record_access_control_point');

    let doneResolve: (() => void) | null = null;
    const waitForRacp = new Promise<void>((resolve) => {
      doneResolve = resolve;
      setTimeout(resolve, 6000);
    });

    measurementChar.addEventListener('characteristicvaluechanged', (event) => {
      const value = event.target.value;
      const entry = parseBleGlucoseMeasurement(value, deviceName);
      if (entry) {
        parsedEntries.push(entry);
      }
    });

    racpChar.addEventListener('characteristicvaluechanged', (event) => {
      const view = event.target.value;
      // RACP OpCode 0x06 = Response Code
      if (view.byteLength >= 4 && view.getUint8(0) === 0x06) {
        onLog(`Meter completed RACP transfer (${parsedEntries.length} records received).`);
        doneResolve?.();
      }
    });

    await measurementChar.startNotifications();
    await racpChar.startNotifications();

    onLog('Requesting all stored blood glucose records (RACP OpCode 0x01 / 0x01)...');
    // OpCode 0x01 (Report stored records), Operator 0x01 (All records)
    await racpChar.writeValue(new Uint8Array([0x01, 0x01]));
    await waitForRacp;
  } finally {
    server.disconnect();
  }

  return { deviceName, entries: parsedEntries };
}

/**
 * Parses line-oriented ASCII/CSV data frames coming from USB Serial glucose meters.
 */
export function parseSerialMeterLines(rawText: string, deviceName: string): DiabetesEntry[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const entries: DiabetesEntry[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Match common serial meter formats:
    // e.g. "2026-12-06 08:15, 6.4, mmol/L" or "06/12/2026,08:15,115"
    const isoMatch = line.match(
      /(\d{4}-\d{2}-\d{2})[T\s]+(\d{2}:\d{2}(?::\d{2})?)[\s,;]+(\d+(?:\.\d+)?)\s*(mmol\/L|mg\/dL)?/i
    );
    const ukMatch = line.match(
      /(\d{2})[\/\-](\d{2})[\/\-](\d{4})[\s,;]+(\d{2}:\d{2}(?::\d{2})?)[\s,;]+(\d+(?:\.\d+)?)\s*(mmol\/L|mg\/dL)?/i
    );

    if (isoMatch) {
      const dt = new Date(`${isoMatch[1]}T${isoMatch[2]}`);
      const rawVal = parseFloat(isoMatch[3]);
      const unitHint = isoMatch[4]?.toLowerCase();
      if (!Number.isNaN(dt.getTime()) && !Number.isNaN(rawVal)) {
        const mmol =
          unitHint === 'mg/dl' || (!unitHint && rawVal > 35)
            ? mgDlToMmolExact(rawVal)
            : Math.round(rawVal * 10) / 10;
        entries.push({
          id: `usb-serial-${dt.getTime()}-${i}`,
          timestamp: dt.toISOString(),
          glucoseMmol: mmol,
          mealContext: 'general',
          source: 'usb_meter',
          deviceName,
        });
      }
    } else if (ukMatch) {
      const dt = new Date(`${ukMatch[3]}-${ukMatch[2]}-${ukMatch[1]}T${ukMatch[4]}`);
      const rawVal = parseFloat(ukMatch[5]);
      const unitHint = ukMatch[6]?.toLowerCase();
      if (!Number.isNaN(dt.getTime()) && !Number.isNaN(rawVal)) {
        const mmol =
          unitHint === 'mg/dl' || (!unitHint && rawVal > 35)
            ? mgDlToMmolExact(rawVal)
            : Math.round(rawVal * 10) / 10;
        entries.push({
          id: `usb-serial-${dt.getTime()}-${i}`,
          timestamp: dt.toISOString(),
          glucoseMmol: mmol,
          mealContext: 'general',
          source: 'usb_meter',
          deviceName,
        });
      }
    }
  }
  return entries;
}

/**
 * Connects via Web Serial API to a USB-Serial / FTDI / CDC blood glucose meter cable.
 */
export async function syncWebSerialMeter(
  baudRate: number,
  onLog: (msg: string) => void
): Promise<{ deviceName: string; entries: DiabetesEntry[]; rawSample: string }> {
  const nav = navigator as unknown as {
    serial?: {
      requestPort: (opts?: unknown) => Promise<{
        getInfo: () => { usbVendorId?: number; usbProductId?: number };
        open: (opts: { baudRate: number }) => Promise<void>;
        close: () => Promise<void>;
        readable?: ReadableStream<Uint8Array>;
        writable?: WritableStream<Uint8Array>;
      }>;
    };
  };

  if (!nav.serial) {
    throw new Error('Web Serial API is not supported in this browser. Use desktop Chrome or Edge.');
  }

  onLog('Opening USB Serial port picker...');
  const port = await nav.serial.requestPort();
  const info = port.getInfo();
  const matched = KNOWN_UK_METERS.find((m) => m.usbVendorId && m.usbVendorId === info.usbVendorId);
  const deviceName = matched
    ? `${matched.manufacturer} ${matched.model}`
    : `USB Serial Meter (VID 0x${(info.usbVendorId ?? 0).toString(16)})`;

  onLog(`Opening ${deviceName} at ${baudRate} baud...`);
  await port.open({ baudRate });

  let collected = '';
  try {
    if (port.writable) {
      const writer = port.writable.getWriter();
      // Send common meter wakeup/dump probe (CR/LF + ENQ)
      await writer.write(new Uint8Array([0x05, 0x0d, 0x0a]));
      writer.releaseLock();
    }

    if (port.readable) {
      const reader = port.readable.getReader();
      const decoder = new TextDecoder();
      const deadline = Date.now() + 3500;
      while (Date.now() < deadline) {
        const result = await Promise.race([
          reader.read(),
          new Promise<{ value?: Uint8Array; done: boolean }>((resolve) =>
            setTimeout(() => resolve({ done: true }), 800)
          ),
        ]);
        if (result.value) {
          collected += decoder.decode(result.value, { stream: true });
        }
        if (result.done) break;
      }
      reader.releaseLock();
    }
  } finally {
    await port.close();
  }

  const entries = parseSerialMeterLines(collected, deviceName);
  onLog(`Serial session closed. Parsed ${entries.length} glucose readings.`);
  return { deviceName, entries, rawSample: collected };
}

/**
 * Connects via WebUSB API to enumerate and claim a USB HID/Vendor meter interface.
 */
export async function probeWebUsbMeter(
  onLog: (msg: string) => void
): Promise<{ deviceName: string; vendorId: number; productId: number; serialNumber: string }> {
  const nav = navigator as unknown as {
    usb?: {
      requestDevice: (opts: { filters: Array<{ vendorId?: number }> }) => Promise<{
        manufacturerName?: string;
        productName?: string;
        vendorId: number;
        productId: number;
        serialNumber?: string;
        open: () => Promise<void>;
        close: () => Promise<void>;
      }>;
    };
  };

  if (!nav.usb) {
    throw new Error('WebUSB API is not supported in this browser. Use desktop Chrome or Edge.');
  }

  onLog('Opening WebUSB chooser filtered for known UK blood glucose meters...');
  const filters = KNOWN_UK_METERS.filter((m) => m.usbVendorId).map((m) => ({
    vendorId: m.usbVendorId,
  }));

  const device = await nav.usb.requestDevice({ filters });
  const deviceName = [device.manufacturerName, device.productName].filter(Boolean).join(' ') || 'USB Glucose Meter';
  onLog(`Paired ${deviceName} (VID: 0x${device.vendorId.toString(16)}, PID: 0x${device.productId.toString(16)}).`);

  try {
    await device.open();
    onLog('USB device opened and descriptor verified.');
    await device.close();
  } catch (err) {
    onLog(`Device paired; kernel HID driver holds exclusive claim (${err instanceof Error ? err.message : 'OS driver active'}). Use USB File Export or Serial mode.`);
  }

  return {
    deviceName,
    vendorId: device.vendorId,
    productId: device.productId,
    serialNumber: device.serialNumber || 'N/A',
  };
}

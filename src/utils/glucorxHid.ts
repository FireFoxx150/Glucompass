import type { DiabetesEntry } from '../types/diabetes';
import {
  GLUCORX_USB_PRODUCT_ID,
  GLUCORX_USB_VENDOR_ID,
  readGlucoRxMeter,
  type HidTransport,
} from './glucorxProtocol';

// Minimal WebHID typings (not yet in TypeScript's DOM library).
interface HidInputReportEvent extends Event {
  reportId: number;
  data: DataView;
}
interface HidDeviceLike {
  productName: string;
  opened: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: Uint8Array): Promise<void>;
  sendFeatureReport(reportId: number, data: Uint8Array): Promise<void>;
  addEventListener(type: 'inputreport', listener: (e: HidInputReportEvent) => void): void;
  removeEventListener(type: 'inputreport', listener: (e: HidInputReportEvent) => void): void;
}
interface HidLike {
  requestDevice(options: {
    filters: Array<{ vendorId: number; productId?: number }>;
  }): Promise<HidDeviceLike[]>;
}

export function isWebHidAvailable(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as unknown as { hid?: HidLike }).hid);
}

/** Wraps a WebHID device as a transport: input reports are queued so none are missed between reads. */
function createTransport(device: HidDeviceLike): { transport: HidTransport; dispose: () => void } {
  const queue: Uint8Array[] = [];
  let waiter: ((chunk: Uint8Array | null) => void) | null = null;

  const onInput = (e: HidInputReportEvent) => {
    // For the CP2110 the report ID is the number of valid data bytes.
    const bytes = new Uint8Array(e.data.buffer, e.data.byteOffset, Math.min(e.reportId, e.data.byteLength));
    const chunk = Uint8Array.from(bytes);
    if (waiter) {
      const w = waiter;
      waiter = null;
      w(chunk);
    } else {
      queue.push(chunk);
    }
  };
  device.addEventListener('inputreport', onInput);

  const transport: HidTransport = {
    sendFeatureReport: (id, data) => device.sendFeatureReport(id, data),
    sendReport: (id, data) => device.sendReport(id, data),
    nextInput: (timeoutMs) =>
      new Promise((resolve) => {
        const queued = queue.shift();
        if (queued) {
          resolve(queued);
          return;
        }
        const timer = setTimeout(() => {
          waiter = null;
          resolve(null);
        }, timeoutMs);
        waiter = (chunk) => {
          clearTimeout(timer);
          resolve(chunk);
        };
      }),
  };
  return { transport, dispose: () => device.removeEventListener('inputreport', onInput) };
}

/** Connects to a GlucoRx meter (Nexus / Nexus Mini / Ultra / Go / HCT) over USB HID and downloads its records. */
export async function syncGlucoRxMeter(
  onLog: (msg: string) => void
): Promise<{ deviceName: string; entries: DiabetesEntry[]; recordCount: number; skippedRecords: number }> {
  const hid = (navigator as unknown as { hid?: HidLike }).hid;
  if (!hid) {
    throw new Error('WebHID is not available here. Use the Glucompass desktop app or a Chromium-based browser.');
  }

  const devices = await hid.requestDevice({
    filters: [{ vendorId: GLUCORX_USB_VENDOR_ID, productId: GLUCORX_USB_PRODUCT_ID }],
  });
  const device = devices[0];
  if (!device) {
    throw new Error('No GlucoRx meter selected. Plug it in, make sure it shows "USB" or "PC", then try again.');
  }

  onLog(`Opening ${device.productName || 'USB-UART bridge'}…`);
  await device.open();
  const { transport, dispose } = createTransport(device);
  try {
    const result = await readGlucoRxMeter(transport, onLog);
    return {
      deviceName: `GlucoRx ${result.modelName}`,
      entries: result.entries,
      recordCount: result.recordCount,
      skippedRecords: result.skippedRecords,
    };
  } finally {
    dispose();
    await device.close().catch(() => {});
  }
}

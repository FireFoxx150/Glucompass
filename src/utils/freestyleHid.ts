import type { DiabetesEntry } from '../types/diabetes';
import {
  FREESTYLE_PRECISION_NEO_PRODUCT_ID,
  FREESTYLE_USB_VENDOR_ID,
  readFreeStyleMeter,
  type FreeStyleTransport,
} from './freestyleProtocol';

interface HidInputReportEvent extends Event {
  data: DataView;
}
interface HidDeviceLike {
  productName: string;
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: Uint8Array): Promise<void>;
  addEventListener(type: 'inputreport', listener: (e: HidInputReportEvent) => void): void;
  removeEventListener(type: 'inputreport', listener: (e: HidInputReportEvent) => void): void;
}
interface HidLike {
  requestDevice(options: {
    filters: Array<{ vendorId: number; productId?: number }>;
  }): Promise<HidDeviceLike[]>;
}

/** Wraps a WebHID device: input reports are queued so none are missed between reads. */
function createTransport(device: HidDeviceLike): { transport: FreeStyleTransport; dispose: () => void } {
  const queue: Uint8Array[] = [];
  let waiter: ((chunk: Uint8Array | null) => void) | null = null;

  const onInput = (e: HidInputReportEvent) => {
    const chunk = Uint8Array.from(new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
    if (waiter) {
      const w = waiter;
      waiter = null;
      w(chunk);
    } else {
      queue.push(chunk);
    }
  };
  device.addEventListener('inputreport', onInput);

  const transport: FreeStyleTransport = {
    write: (packet) => device.sendReport(0, packet),
    read: (timeoutMs) =>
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

/** Connects to an Abbott FreeStyle Precision Neo / Optium Neo meter over USB HID and downloads its results. */
export async function syncFreeStyleMeter(
  onLog: (msg: string) => void
): Promise<{ deviceName: string; entries: DiabetesEntry[]; recordCount: number; skippedRecords: number }> {
  const hid = (navigator as unknown as { hid?: HidLike }).hid;
  if (!hid) {
    throw new Error('WebHID is not available here. Use the Glucompass desktop app or a Chromium-based browser.');
  }
  const devices = await hid.requestDevice({
    filters: [{ vendorId: FREESTYLE_USB_VENDOR_ID, productId: FREESTYLE_PRECISION_NEO_PRODUCT_ID }],
  });
  const device = devices[0];
  if (!device) {
    throw new Error('No FreeStyle meter selected. Plug it in with the USB cable and try again.');
  }

  onLog(`Opening ${device.productName || 'FreeStyle meter'}…`);
  await device.open();
  const { transport, dispose } = createTransport(device);
  try {
    const deviceName = 'FreeStyle Precision / Optium Neo';
    const result = await readFreeStyleMeter(transport, deviceName, onLog);
    return { deviceName, ...result };
  } finally {
    dispose();
    await device.close().catch(() => {});
  }
}

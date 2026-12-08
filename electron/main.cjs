// Electron main process: serves the built site from a stable secure origin and wires up
// the Bluetooth, Serial and USB device pickers that the meter-sync features rely on.
const { app, BrowserWindow, dialog, net, protocol, session, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { blockOutsideNetwork } = require('./netPolicy.cjs');

const SCHEME = 'app';
const HOST = 'glucompass';
const ORIGIN = `${SCHEME}://${HOST}`;
const DIST_DIR = path.join(__dirname, '..', 'dist');
const DEVICE_PERMISSIONS = new Set(['bluetooth', 'serial', 'usb', 'hid']);

// Web Bluetooth is off by default on Linux builds of Chromium.
app.commandLine.appendSwitch('enable-features', 'WebBluetooth');
app.commandLine.appendSwitch('enable-web-bluetooth');

// A fixed, secure origin keeps localStorage between launches and enables Web Bluetooth/Serial/USB.
protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

/** Resolves an app:// URL to a file inside dist/, refusing anything outside it. */
function resolveAppFile(requestUrl) {
  const url = new URL(requestUrl);
  if (url.host !== HOST) return null;
  const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const file = path.normalize(path.join(DIST_DIR, rel));
  return file.startsWith(DIST_DIR + path.sep) ? file : null;
}

/** Shows a native list and resolves to the chosen index, or -1 if cancelled. */
async function chooseFromList(win, title, message, labels) {
  const shown = labels.slice(0, 12);
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title,
    message,
    buttons: [...shown, 'Cancel'],
    cancelId: shown.length,
    defaultId: 0,
    noLink: true,
  });
  return response >= shown.length ? -1 : response;
}

function setUpDevicePickers(win) {
  const ses = win.webContents.session;

  const allowed = (permission, origin) => DEVICE_PERMISSIONS.has(permission) && origin.startsWith(ORIGIN);
  ses.setPermissionCheckHandler((_wc, permission, origin) => allowed(permission, origin));
  ses.setPermissionRequestHandler((_wc, permission, callback, details) =>
    callback(allowed(permission, details.requestingUrl || ''))
  );

  // Bluetooth: scanning fires this repeatedly, so wait a moment, then ask once.
  let btRequest = null;
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    if (btRequest) {
      btRequest.devices = devices;
      btRequest.callback = callback;
      return;
    }
    btRequest = { devices, callback };
    const startedAt = Date.now();
    const poll = async () => {
      const req = btRequest;
      if (!req) return;
      if (req.devices.length === 0 && Date.now() - startedAt < 15000) {
        setTimeout(poll, 1000);
        return;
      }
      btRequest = null;
      if (req.devices.length === 0) {
        req.callback('');
        dialog.showMessageBox(win, {
          type: 'info',
          message: 'No Bluetooth meters found',
          detail: 'Switch the meter on, put it in pairing/sync mode and try again.',
        });
        return;
      }
      const i = await chooseFromList(
        win,
        'Select Bluetooth meter',
        'Choose the meter to connect to:',
        req.devices.map((d) => d.deviceName || d.deviceId)
      );
      req.callback(i < 0 ? '' : req.devices[i].deviceId);
    };
    setTimeout(poll, 3000);
  });

  ses.on('select-serial-port', async (event, ports, _wc, callback) => {
    event.preventDefault();
    if (ports.length === 0) {
      callback('');
      dialog.showMessageBox(win, {
        type: 'info',
        message: 'No serial devices found',
        detail:
          'Check the cable is plugged in. On Linux your user may need to be in the "dialout" group to open serial devices.',
      });
      return;
    }
    const i = await chooseFromList(
      win,
      'Select serial device',
      'Choose the serial port for your meter:',
      ports.map((p) => p.displayName || p.portName)
    );
    callback(i < 0 ? '' : ports[i].portId);
  });

  ses.on('select-hid-device', async (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList;
    if (list.length === 0) {
      callback('');
      dialog.showMessageBox(win, {
        type: 'info',
        message: 'No matching USB meter found',
        detail:
          'Plug the meter in and make sure it shows "USB" or "PC". On Linux the udev rule from the Glucompass package must be installed so your user can open the device; unplug and replug the meter after installing.',
      });
      return;
    }
    // The page already filters to the meter's USB IDs, so one match needs no question.
    if (list.length === 1) {
      callback(list[0].deviceId);
      return;
    }
    const i = await chooseFromList(
      win,
      'Select USB meter',
      'Choose the meter to read:',
      list.map((d) => d.name || `${d.vendorId.toString(16)}:${d.productId.toString(16)}`)
    );
    callback(i < 0 ? '' : list[i].deviceId);
  });

  ses.on('select-usb-device', async (event, details, callback) => {
    event.preventDefault();
    const list = details.deviceList;
    if (list.length === 0) {
      callback();
      dialog.showMessageBox(win, {
        type: 'info',
        message: 'No USB devices found',
        detail: 'Check the cable is plugged in. On Linux you may need a udev rule for the device.',
      });
      return;
    }
    const i = await chooseFromList(
      win,
      'Select USB device',
      'Choose the USB device:',
      list.map(
        (d) =>
          d.productName ||
          `${d.manufacturerName || 'USB device'} (${d.vendorId.toString(16)}:${d.productId.toString(16)})`
      )
    );
    if (i < 0) callback();
    else callback(list[i].deviceId);
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 800,
    minHeight: 600,
    title: 'Glucompass',
    icon: path.join(__dirname, '..', 'build', 'icons', '512x512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  setUpDevicePickers(win);

  // Keep the window on the app: external links open in the system browser, nothing else navigates.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(ORIGIN)) {
      event.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });

  win.loadURL(`${ORIGIN}/`);
  return win;
}

app.whenReady().then(() => {
  protocol.handle(SCHEME, (request) => {
    const file = resolveAppFile(request.url);
    if (!file) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  // No network access is needed. Refuse every request that is not the app's own, as well as the CSP below.
  blockOutsideNetwork(session.defaultSession, (url) => {
    console.warn('Blocked a network request:', new URL(url).origin);
  }, DIST_DIR);

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; " +
            "object-src 'none'; base-uri 'none'; form-action 'none'",
        ],
      },
    });
  });

  createWindow();

  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

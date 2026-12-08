// The app never needs the network. Every request the page or any frame makes is checked here and
// anything that is not the app's own origin or a local in-memory URL is cancelled.
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const SCHEME = 'app';
const HOST = 'glucompass';

/**
 * True only for the app's own files and local data URLs (blob:, data:, devtools:// for debugging).
 * `distDir` is the folder of built files the app protocol reads from; file: URLs are allowed inside it only.
 */
function isAllowedRequest(rawUrl, distDir) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return false;
  }
  if (url.protocol === `${SCHEME}:`) return url.host === HOST;
  if (url.protocol === 'blob:') return url.origin === `${SCHEME}://${HOST}` || url.origin === 'null';
  if (url.protocol === 'file:') {
    if (!distDir) return false;
    try {
      const file = path.normalize(fileURLToPath(url));
      return file.startsWith(path.normalize(distDir) + path.sep);
    } catch {
      return false;
    }
  }
  if (url.protocol === 'data:') return true;
  if (url.protocol === 'devtools:') return true;
  return false;
}

/**
 * Installs the filter on a session. `onBlocked` is told about each refused URL so it can be logged
 * (never with request bodies or headers).
 */
function blockOutsideNetwork(ses, onBlocked, distDir) {
  ses.webRequest.onBeforeRequest((details, callback) => {
    if (isAllowedRequest(details.url, distDir)) {
      callback({});
      return;
    }
    if (onBlocked) onBlocked(details.url);
    callback({ cancel: true });
  });
}

module.exports = { isAllowedRequest, blockOutsideNetwork, SCHEME, HOST };

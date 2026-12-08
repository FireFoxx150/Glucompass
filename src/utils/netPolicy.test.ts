import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const { isAllowedRequest, blockOutsideNetwork } = createRequire(import.meta.url)('../../electron/netPolicy.cjs');

describe('electron network policy', () => {
  it('allows only the app itself and local data URLs', () => {
    expect(isAllowedRequest('app://glucompass/index.html')).toBe(true);
    expect(isAllowedRequest('app://glucompass/assets/x.js')).toBe(true);
    expect(isAllowedRequest('blob:app://glucompass/1234')).toBe(true);
    expect(isAllowedRequest('data:image/png;base64,AAAA')).toBe(true);
  });

  it('reads local files only from the built app folder', () => {
    const dist = '/opt/Glucompass/resources/app/dist';
    expect(isAllowedRequest(`file://${dist}/index.html`, dist)).toBe(true);
    expect(isAllowedRequest(`file://${dist}/../../etc/passwd`, dist)).toBe(false);
    expect(isAllowedRequest('file:///etc/passwd', dist)).toBe(false);
    expect(isAllowedRequest(`file://${dist}-evil/x`, dist)).toBe(false);
    expect(isAllowedRequest(`file://${dist}/index.html`)).toBe(false);
  });

  it('refuses everything else', () => {
    for (const url of [
      'https://example.com/',
      'http://localhost:3000/',
      'http://127.0.0.1/x',
      'ws://example.com/socket',
      'wss://example.com/socket',
      'ftp://example.com/',
      'file:///etc/passwd',
      'app://other/index.html',
      'https://glucompass/',
      'not a url',
      '',
    ]) {
      expect(isAllowedRequest(url), url).toBe(false);
    }
  });

  it('cancels a refused request and reports it', () => {
    let handler: (d: { url: string }, cb: (r: { cancel?: boolean }) => void) => void = () => {};
    const ses = { webRequest: { onBeforeRequest: (h: typeof handler) => (handler = h) } };
    const blocked: string[] = [];
    blockOutsideNetwork(ses, (u: string) => blocked.push(u));
    let result: { cancel?: boolean } = {};
    handler({ url: 'https://tracker.example/collect' }, (r) => (result = r));
    expect(result).toEqual({ cancel: true });
    expect(blocked).toEqual(['https://tracker.example/collect']);
    handler({ url: 'app://glucompass/' }, (r) => (result = r));
    expect(result).toEqual({});
  });
});

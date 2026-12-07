// Shared test harness: launch Playwright Chromium with one unpacked MV3 extension.
// Branded Google Chrome ignores --load-extension, so tests use Playwright's Chromium.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// service worker -> browser context, so a helper that only holds the worker can still reach a page (onpage.mjs: the key-up of Alt+T).
export const contexts = new WeakMap();

export async function launchWithExtension(extDir, { headless = true, extraArgs = [], ignoreDefaultArgs } = {}) {
  const abs = path.resolve(extDir);
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-ext-'));
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium', // "new headless" Chromium, which supports extensions
    headless,
    args: [`--disable-extensions-except=${abs}`, `--load-extension=${abs}`, ...extraArgs],
    ...(ignoreDefaultArgs && { ignoreDefaultArgs }), // e.g. ['--disable-back-forward-cache'] to let Back restore a cached page (T46)
  });
  let [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extensionId = new URL(sw.url()).host;
  contexts.set(sw, context);
  return { context, sw, extensionId, userDataDir };
}

// Serve a directory of fixture pages over http://127.0.0.1:<port>/ (content scripts need http/https).
import http from 'node:http';
export function serveDir(dir, port = 0) {
  const root = path.resolve(dir);
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` })));
}

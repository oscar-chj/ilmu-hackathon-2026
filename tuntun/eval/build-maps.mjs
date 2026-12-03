// Builds the page map of each saved snapshot with the extension's own page-map code (content.js buildMap, through
// self.tt.getMap in the service worker). Does not rewrite any page-map code. Run from tuntun/: node eval/build-maps.mjs
// Snapshots in eval/pages/ are public pages with scripts removed; all non-local network requests are blocked.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from '../tests/_harness/launch.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const extDir = path.join(here, '../extension');
const pagesDir = path.join(here, 'pages');
const names = fs.readdirSync(pagesDir).filter((f) => f.endsWith('.html')).map((f) => f.replace(/\.html$/, ''));

const { server, origin } = await serveDir(pagesDir);
const { context, sw } = await launchWithExtension(extDir);
await context.route((u) => !/^http:\/\/127\.0\.0\.1[:/]/.test(u.href) && !u.href.startsWith('chrome-extension:'), (r) => r.abort());
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = context.pages()[0] || (await context.newPage());
await page.setViewportSize({ width: 1280, height: 800 });
for (const name of names) {
  await page.goto(`${origin}/${name}.html`);
  await sleep(1200);
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, `${origin}/${name}.html`);
  let map = null;
  for (let i = 0; i < 20 && !map; i++) { try { map = await sw.evaluate((t) => self.tt.getMap(t), tabId); } catch { await sleep(300); } }
  if (!map) { console.log(name, 'NO MAP'); continue; }
  fs.writeFileSync(path.join(pagesDir, `${name}.map.txt`), map.text);
  console.log(name, map.text.split('\n').length, 'lines', map.text.length, 'chars');
}
await context.close();
server.close();

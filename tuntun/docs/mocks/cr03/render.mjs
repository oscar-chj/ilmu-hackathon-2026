// Renders the CR-03 mocks (m1-m5) to PNG at 1366x768, in English and Malay (?lang=ms).
// Run from tuntun/: node docs/mocks/cr03/render.mjs
// Output: docs/mocks/cr03/out/<mock>.png and <mock>.ms.png. Warns if the bundled fonts were not found (then Arial/Georgia show).
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, 'out');
fs.mkdirSync(out, { recursive: true });
const mocks = fs.readdirSync(dir).filter((f) => /^m\d-.*\.html$/.test(f)).sort();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('page error:', e.message));
let failed = 0;
for (const f of mocks) {
  for (const lang of ['en', 'ms']) {
    const url = pathToFileURL(path.join(dir, f)).href + (lang === 'ms' ? '?lang=ms' : '');
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    const fonts = await page.evaluate(() => ({
      poppins: document.fonts.check('500 18px "Tuntun Poppins"') && [...document.fonts].some((x) => x.family.includes('Tuntun Poppins') && x.status === 'loaded'),
      lora: [...document.fonts].some((x) => x.family.includes('Tuntun Lora') && x.status === 'loaded'),
    }));
    // spec 5: overlay text never below 16 px (mock annotations excluded)
    const small = await page.evaluate(() => [...document.querySelectorAll('.tt *')]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => `${el.className}: "${el.textContent.trim().slice(0, 30)}"`));
    const name = f.replace('.html', '') + (lang === 'ms' ? '.ms' : '') + '.png';
    await page.screenshot({ path: path.join(out, name) });
    if (small.length) failed++;
    console.log(`${small.length ? 'FAIL' : 'ok  '} ${name}${fonts.poppins && fonts.lora ? '' : '  (bundled fonts missing: fallback fonts shown)'}${small.length ? '  text < 16 px: ' + small.join('; ') : ''}`);
  }
}
await browser.close();
console.log(failed ? `${failed} mock(s) have text under 16 px` : `rendered ${mocks.length * 2} PNGs to ${out}`);
process.exit(failed ? 1 : 0);

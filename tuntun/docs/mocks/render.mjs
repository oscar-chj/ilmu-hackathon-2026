// Renders the checkpoint-A mocks to PNG. Run from tuntun/: node docs/mocks/render.mjs
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const dir = path.resolve('docs/mocks');
const names = ['m1-buddy', 'm2-bubble-states', 'm3-landed-ring', 'm4-source-card'];
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  for (const n of names) {
    await p.goto(pathToFileURL(path.join(dir, `${n}.html`)).href);
    await p.evaluate(() => document.fonts.ready);
    const out = path.join(dir, `${n}.png`);
    await p.screenshot({ path: out });
    // overflow check: any overlay element outside the viewport is a layout bug
    const off = await p.evaluate(() => [...document.querySelectorAll('.bubble,.card,.buddy,.ring')]
      .map(e => ({ c: e.className.baseVal ?? e.className, r: e.getBoundingClientRect() }))
      .filter(({ r }) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
      .map(({ c, r }) => `${c} ${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}`));
    console.log(out, off.length ? 'OFFSCREEN: ' + off.join(' | ') : 'ok');
  }
} finally { await b.close(); }

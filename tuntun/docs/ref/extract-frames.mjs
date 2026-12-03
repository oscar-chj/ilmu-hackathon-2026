// Pulls still frames from docs/ref/clicky-demo.mp4 (design reference only). Run from tuntun/.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const out = 'docs/ref/reference-extension-frames';
const step = Number(process.argv[2] || 1.5);
const b = await chromium.launch({ channel: 'chrome' });
try {
  const p = await b.newPage();
  await p.goto(pathToFileURL(path.resolve('docs/ref/player.html')).href);
  const info = await p.evaluate(() => new Promise((r, j) => {
    const v = document.getElementById('v');
    const done = () => r({ d: v.duration, w: v.videoWidth, h: v.videoHeight });
    setTimeout(() => j(new Error('timeout readyState=' + v.readyState + ' err=' + (v.error && v.error.code))), 15000);
    if (v.readyState >= 1) done(); else v.onloadedmetadata = done;
    v.onerror = () => j(new Error('video error ' + (v.error && v.error.code)));
  }));
  console.log(info);
  await p.setViewportSize({ width: info.w, height: info.h });
  let n = 0;
  for (let t = 0.2; t < info.d; t += step) {
    await p.evaluate(t => new Promise((r, j) => {
      const v = document.getElementById('v');
      setTimeout(() => j(new Error('seek timeout ' + t)), 10000);
      v.onseeked = () => r(); v.currentTime = t;
    }), t);
    await p.locator('#v').screenshot({ path: `${out}/f${String(n++).padStart(3, '0')}-${t.toFixed(1)}s.png` });
  }
  console.log('frames', n);
} finally { await b.close(); }

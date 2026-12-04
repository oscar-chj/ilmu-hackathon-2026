// The reply bubble's placement (S09): centred above the marks, or below when there is no room above, and clear of the page's controls.
// Fixture: a form with a heading, a paragraph, a labelled input, then two buttons ("Set Semula" outlined, "Kira" filled) side by side.
// The reply points at "Kira". Run from tuntun/: node tests/placement.test.mjs
// PLACEMENT_SHOT=before|after also saves the page to qa/placement-<name>.png.
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, waitOverlay, hit, pageRects, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const qaDir = fileURLToPath(new URL('../qa', import.meta.url));

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const M = 8, G = 12;

// The bubble's tail x (page coordinates): the bubble's left edge plus the --tail offset plus the 5 px to the arrow's centre.
const tailX = (page, b) => page.evaluate((left) => {
  const el = document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.bubble');
  return el ? left + parseFloat(el.style.getPropertyValue('--tail')) + 5 : null;
}, b.l);

try {
  await prepare(sw);
  const page = context.pages()[0] || (await context.newPage());
  for (const [w, h] of [[1366, 768], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(`${origin}/placement.html`);
    await page.bringToFront();
    await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
    await sleep(300);
    const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, origin);
    const kira = (await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId))).text.split('\n').find((l) => /button "Kira"/.test(l))?.split(' ')[0];
    await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [`[VIEW:label][SHOW:Here it is.] Press this one to check. [POINT:${kira}]`], voiceOn: true });
    await askTyped(page, sw, origin, 'where do I press');
    await waitOverlay(page, (x) => x.marks && x.bubble?.kind === 'text', 10000);
    await sleep(600);
    const s = await overlay(page);
    const m = s.marks, b = s.bubble;
    if (!m || !b) { check(false, `P1: at ${w}x${h} the marks and the bubble are both on screen`); continue; }
    const tail = await tailX(page, b);
    const cx = (m.l + m.r) / 2;
    const tag = `at ${w}x${h} (bubble ${b.side}, ${Math.round(b.l)},${Math.round(b.t)} to ${Math.round(b.r)},${Math.round(b.b)}; marks ${Math.round(m.l)},${Math.round(m.t)} to ${Math.round(m.r)},${Math.round(m.b)})`;

    check(b.side === 'above' || b.side === 'below', `P1: ${tag} the bubble sits above or below the marks, not beside them`);
    check(tail != null && Math.abs(tail - cx) <= 2, `P2: ${tag} the tail points at the marks' centre x ${Math.round(cx)} (tail at ${tail == null ? '?' : Math.round(tail)})`);
    check(Math.abs((b.l + b.r) / 2 - cx) <= 2, `P3: ${tag} the bubble is centred on the marks' centre x`);

    const blockers = (await pageRects(page)).filter((r) => hit(b, { l: r.l - 4, t: r.t - 4, r: r.r + 4, b: r.b + 4 }));
    check(blockers.length === 0, `P4: ${tag} the bubble covers no control, label, heading or input (4 px margin)${blockers.length ? `: ${blockers.map((r) => `${r.what} "${r.text}"`).join('; ')}` : ''}`);
    check(!hit(b, { l: m.l - 8, t: m.t - 8, r: m.r + 8, b: m.b + 8 }), `P5: ${tag} the bubble stays 8 px off the marks`);
    check(b.l >= M && b.t >= M && b.r <= w - M && b.b <= h - M, `P6: ${tag} the bubble stays 8 px inside the viewport`);
    if (w === 1366 && process.env.PLACEMENT_SHOT) {
      await page.screenshot({ path: `${qaDir}/placement-${process.env.PLACEMENT_SHOT}.png` });
      info(`saved qa/placement-${process.env.PLACEMENT_SHOT}.png`);
    }
  }
  await setLocal({ mockDelayMs: 0, voiceOn: true });
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

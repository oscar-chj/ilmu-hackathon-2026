// Alt+T press and hold, and the radial menu (docs/ux-spec.md section 3, S03, S04, challenge C1, checklist A6-A8). Mock ILMU.
// Real Alt+T cannot be pressed in headless Chromium: command() calls the worker's onCommand, which tells the page; the key-up of T is a real key event.
// Run from tuntun/: node tests/menu.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, command, keyup, overlay, waitOverlay, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const tone = fileURLToPath(new URL('./fixtures/audio/q2.wav', import.meta.url));

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${tone}`] });
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const altLog = () => sw.evaluate(() => self.tt.altLog);
const lastAlt = async () => (await altLog()).at(-1);

try {
  await prepare(sw, { mockTranscript: 'where is e-filing', mockIndex: 0, mockChatLog: [], mockScript: ['Sure. This is the page.', 'Sure. This is the page.'] });
  const page = context.pages()[0] || (await context.newPage());
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin + '/index.html');
  await page.bringToFront();
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  await sleep(400);
  const esc = async () => { await page.keyboard.press('Escape'); await sleep(250); };
  const noStt = async () => (await local('mockLastStt')).mockLastStt === undefined;

  // ---- A6: a key-up before 300 ms is a press (the spec's key-up is at 120 ms) ----
  check(await page.evaluate(() => document.hasFocus()), 'the page has focus (the press and hold paths below need it)');
  await command(sw, origin, { keyupMs: 120 });
  let o = await waitOverlay(page, (x) => x.bubble?.kind === 'listening', 2000);
  let a = await until(async () => { const x = await lastAlt(); return x?.keyBarMs != null ? x : null; }, 1500);
  check(!!o && a.path === 'command' && a.result === 'press' && a.ms >= 110 && a.ms < 290, `A6: a key-up at 120 ms is logged as a press and opens the speaking bar (${JSON.stringify(a)})`);
  info(`press to bar: key-down to bar ${a.barMs} ms (the key-up came at 120 ms), key-up to first painted frame ${a.keyBarMs} ms`);
  check(a.keyBarMs <= 100, `A5: Alt+T key-up to the speaking bar painted: ${a.keyBarMs} ms (spec budget 100)`);
  await esc();

  // ---- A6: no key-up by 300 ms is a hold: the menu opens, and the recording is dropped (A7) ----
  await page.mouse.move(640, 360);
  const sttBefore = (await local('mockLastStt')).mockLastStt;
  const idx = (await local('mockIndex')).mockIndex;
  await command(sw, origin, { hold: true });
  o = await waitOverlay(page, (x) => x.menu, 1500);
  a = await lastAlt();
  check(!!o && a.result === 'hold' && a.ms >= 295 && a.menuMs <= 350, `A6: no key-up by 300 ms: logged as a hold, the menu is up ${a.menuMs} ms after Alt+T (budget 350)`);
  await sleep(300);
  o = await overlay(page);
  check(o.menu.opts.map((x) => x.text).join('|') === 'Speak|Type|What\'s next?|Explain this page' && o.menu.hint === 'Release to choose · Esc to cancel', `S03: four options, top to left: ${o.menu.opts.map((x) => x.text).join(' | ')}; hint "${o.menu.hint}"`);
  const c = o.menu.centre, cx = (c.l + c.r) / 2, cy = (c.t + c.b) / 2;
  check(Math.abs(cx - 640) <= 1 && Math.abs(cy - 360) <= 1 && o.menu.centre.w === 56, `S03: the wheel is centred on the pointer, with a 56 px centre (${cx.toFixed(0)}, ${cy.toFixed(0)})`);
  const [n, e, s, w] = o.menu.opts;
  check(Math.abs((n.l + n.r) / 2 - cx) <= 1 && Math.abs(cy - (n.t + n.b) / 2 - 104) <= 1 && Math.abs((s.t + s.b) / 2 - cy - 104) <= 1 && Math.abs(e.l - cx - 104) <= 1 && Math.abs(cx - w.r - 104) <= 1, 'S03: the options are 104 px from the centre, north, east, south, west');
  check(o.bubble === null && !o.visible.includes('bar'), 'S03: the speaking bar is not up during a hold');
  await sleep(300);
  check((await local('mockIndex')).mockIndex === idx && (await local('mockLastStt')).mockLastStt === sttBefore, 'A7: the recording of a hold is dropped: no speech-to-text request, no question');

  // ---- A8: the pointer picks a sector ----
  const sel = async () => (await overlay(page)).menu?.opts.find((x) => x.sel)?.opt ?? null;
  const at = async (x, y) => { await page.mouse.move(x, y, { steps: 3 }); await sleep(80); return sel(); };
  check((await at(640, 300)) === 'speak' && (await at(700, 360)) === 'type' && (await at(640, 420)) === 'next' && (await at(580, 360)) === 'explain', 'A8: 60 px up, right, down and left select Speak, Type, What\'s next? and Explain');
  check((await at(660, 370)) === null, 'A8: inside the 28 px centre zone nothing is selected');
  check((await at(900, 355)) === 'type', 'A8: a sector selects at any distance (260 px right is still Type)');
  // release on "What's next?": the question is asked as typed text
  await at(640, 430);
  await keyup(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'thinking' && !x.bubble.transcript, 3000); // the question is not shown under the pill
  check(!!o && !!(await until(async () => !(await overlay(page)).menu, 1000)), 'A8: releasing on What\'s next? closes the wheel and asks "What is the next step on this page?"');
  await until(async () => (await local('mockIndex')).mockIndex >= 1, 5000);
  check(/What is the next step on this page\?$/.test((await local('mockChatLog')).mockChatLog.at(-1).at(-1).content), 'A8: the model got that question');
  await waitOverlay(page, (x) => x.bubble?.kind === 'text', 8000);
  await esc();

  // release on Speak, release on Explain, release on Type
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(640, 300);
  await keyup(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'listening', 2000);
  check(!!o && !!(await until(async () => !(await overlay(page)).menu, 1000)), 'A8: releasing on Speak closes the wheel and starts listening');
  await esc();
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(700, 360);
  await keyup(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'input', 2000);
  check(!!o, 'A8: releasing on Type opens the type bar');
  await esc();
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(580, 360);
  await keyup(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'thinking' && !x.bubble.transcript, 3000);
  check(!!o, 'A8: releasing on Explain this page asks "Explain this page simply."');
  await until(async () => (await local('mockIndex')).mockIndex >= 2, 5000);
  await sleep(500);
  await esc();

  // ---- cancel: Esc, right-click, back to the centre ----
  const noRecording = async () => { const v = (await overlay(page)); return v.visible.every((x) => x === 'dockzone'); };
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(640, 300);
  await page.keyboard.press('Escape');
  await sleep(350);
  check(await noRecording(), 'A8: Esc cancels the menu: nothing else happens');
  await keyup(sw, origin);
  await sleep(150);
  check(await noRecording(), 'A8: and the key-up that follows does nothing');
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(700, 360);
  await page.mouse.click(700, 360, { button: 'right' });
  await sleep(350);
  check(await noRecording(), 'A8: a right-click cancels the menu');
  await keyup(sw, origin);
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await at(640, 300);
  await at(640, 365);
  await keyup(sw, origin);
  await sleep(350);
  check(await noRecording(), 'A8/C1: moving out and releasing back in the centre cancels');
  // C1: a slow press: the hold fires, the pointer never moves, the key is released in the centre = Speak
  await page.mouse.move(640, 360);
  await command(sw, origin, { hold: true });
  await waitOverlay(page, (x) => x.menu, 1500);
  await sleep(200);
  await keyup(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'listening', 2000);
  check(!!o, 'A8/C1: released in the centre with no pointer movement starts Speak (a slow press is not lost)');
  await esc();
  check((await local('mockIndex')).mockIndex === 2 && await noRecording(), 'A7: none of the cancelled holds sent anything');

  // ---- the wheel stays inside the viewport ----
  for (const [px, py] of [[1275, 360], [5, 5], [640, 715], [1275, 715]]) {
    await page.mouse.move(px, py);
    await command(sw, origin, { hold: true });
    o = await waitOverlay(page, (x) => x.menu, 1500);
    await sleep(300);
    o = await overlay(page);
    const inside = o.menu.opts.every((x) => x.l >= 7.5 && x.t >= 7.5 && x.r <= 1280 - 7.5 && x.b <= 720 - 7.5);
    check(inside, `S03: with the pointer at (${px}, ${py}) every option is at least 8 px inside the viewport`);
    await page.keyboard.press('Escape');
    await keyup(sw, origin);
    await sleep(300);
  }

  // ---- the page's own keydown, the worker's message, and both ----
  const n0 = (await altLog()).length;
  await page.keyboard.press('Alt+KeyT');
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'listening', 2000);
  a = await until(async () => { const l = await altLog(); return l.length > n0 ? l[n0] : null; }, 1500);
  check(!!o && a.path === 'page' && a.result === 'press', `the page's own Alt+T keydown also starts a press (${JSON.stringify(a)})`);
  await esc();
  await page.keyboard.down('Alt'); await page.keyboard.down('KeyT'); // the page sees the key, then the worker's message arrives for the same press
  await command(sw, origin, { hold: true });
  await page.keyboard.up('KeyT'); await page.keyboard.up('Alt');
  await sleep(500);
  check((await altLog()).length === n0 + 2, `one press seen by both paths is logged once (${(await altLog()).length - n0 - 1} extra row(s))`);
  await esc();

  // ---- Alt+T while listening stops and sends ----
  await command(sw, origin);
  await waitOverlay(page, (x) => x.bubble?.kind === 'listening', 2000);
  await sleep(1200);
  await command(sw, origin);
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'thinking', 5000);
  const snap = o ?? await overlay(page);
  const sttSent = (await local('mockLastStt')).mockLastStt !== undefined;
  check(!!o, `Alt+T while listening stops the recording and sends it (after 5 s: bubble ${JSON.stringify(snap.bubble ?? null)}, speech-to-text request sent: ${sttSent})`);
  await until(async () => (await local('mockLastStt')).mockLastStt?.size > 0, 5000);
  check(!(await noStt()), 'and that recording did go to speech-to-text');
  await sleep(1500);
  await esc();

  // ---- a page that has lost focus: no key-up can arrive, so it is a press. Headless Chromium reports document.hasFocus() as true whatever is in front,
  // so this path (logged as nofocus-press) cannot be driven here: UNVERIFIED until a branded Chrome run (H7).
  info('nofocus-press: not testable in headless Chromium (document.hasFocus() is always true)');
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

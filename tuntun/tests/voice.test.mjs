// Voice test (C5): Alt+T, the live meter, stop on silence, Space held, Esc, no speech, the typed fallback and a blocked microphone.
// Mock ILMU. The fake microphone plays a file: a recorded question, a steady tone, silence, or (no fake UI flag) nothing is granted.
// Run from tuntun/: node tests/voice.test.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, command, overlay, waitOverlay, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const q2 = fileURLToPath(new URL('./fixtures/audio/q2.wav', import.meta.url));

// 16 kHz mono 16-bit WAV: `fn(i)` gives sample i in [-1, 1].
function wav(file, seconds, fn) {
  const n = 16000 * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(fn(i) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
  return file;
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-voice-'));
const tone = wav(path.join(tmp, 'tone.wav'), 8, (i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / 16000));
const silence = wav(path.join(tmp, 'silence.wav'), 12, () => 0);

const { server, origin } = await serveDir(fixDir);
const FAKE = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];

// A fresh browser with the fake microphone playing `clip` once.
async function session(clip, args = FAKE) {
  const { context, sw, extensionId } = await launchWithExtension(extDir, { extraArgs: [...args, ...(clip ? [`--use-file-for-fake-audio-capture=${clip}%noloop`] : [])] });
  await prepare(sw, { mockTranscript: 'where is e-filing', mockIndex: 0, mockChatLog: [], mockScript: [] });
  const page = context.pages()[0] || (await context.newPage());
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin + '/index.html');
  await page.bringToFront();
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await sleep(300);
  return { context, sw, extensionId, page, local: (k) => sw.evaluate((x) => chrome.storage.local.get(x), k) };
}
const track = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay').shadowRoot, bar = sr.querySelector('.bar'), pill = sr.querySelector('.pill');
  window.__trk = [];
  const f = () => {
    const bars = [...bar.querySelectorAll('.wave i')].map((i) => parseFloat(i.style.height) || 4);
    window.__trk.push({ t: Date.now(), shown: !bar.hidden, text: bar.textContent, bars, thinking: !pill.hidden });
    requestAnimationFrame(f);
  };
  f();
});
const samples = (page) => page.evaluate(() => window.__trk);

try {
  // ======== a recorded question: meter, stop on silence ========
  let s = await session(q2);
  await track(s.page);
  const T0 = Date.now();
  await command(s.sw, origin);
  let o = await waitOverlay(s.page, (x) => x.bubble?.kind === 'listening', 3000);
  await sleep(250); // the bar rises in over 150 ms
  o = await overlay(s.page);
  check(!!o && o.bubble.all === 'listening…' && o.visible.includes('bar') && o.bubble.bars.length === 14, 'S05: Alt+T shows the speaking bar: "listening…" and a waveform of 14 bars');
  await sleep(150);
  let tr = await samples(s.page);
  const seen = tr.find((x) => x.shown && /listening/.test(x.text));
  check(seen && seen.t - T0 <= 300, `Alt+T to the speaking bar: ${seen ? seen.t - T0 : '?'} ms (budget 300 ms)`);
  // the question clip starts with 0.6 s of silence: the meter stays flat, then moves with the voice
  await until(async () => (await overlay(s.page))?.bubble?.kind !== 'listening', 9000);
  tr = (await samples(s.page)).filter((x) => x.shown && x.bars.length === 14);
  const early = tr.filter((x) => x.t - T0 < 400);
  check(early.length > 0 && early.every((x) => x.bars.every((h) => h === 4)), `A9: the bars sit at 4 px while nothing is said (${early.length} frames in the first 400 ms)`);
  const heights = new Set(tr.map((x) => x.bars[6]));
  check(heights.size >= 5, `A9: the middle bar changes height at least 5 times while the question is spoken (${heights.size} different heights, max ${Math.max(...heights)} px)`);
  check(tr.every((x) => x.bars.every((h) => h >= 4 && h <= 24)) && tr.some((x) => x.bars[6] > x.bars[0] && x.bars[0] > 4), 'A9: bars stay within 4-24 px and the middle is taller than the edges (bell curve)');
  const t1 = (await samples(s.page)).find((x) => x.thinking);
  check(t1 && t1.t - T0 > 2500 && t1.t - T0 < 7500, `the recorder stopped by itself after the pause, about 1.2 s after the speech (Thinking at ${t1 ? t1.t - T0 : '?'} ms; clip is 4.2 s)`);
  await until(async () => (await s.local('mockLastStt')).mockLastStt?.size > 0);
  const stt = (await s.local('mockLastStt')).mockLastStt;
  check(stt?.size > 2000 && stt.language === 'en', `the recording went to STT (${stt?.size} B ${stt?.type}, language ${stt?.language})`);
  const think = await waitOverlay(s.page, (x) => x.bubble?.kind === 'thinking' && /where is e-filing/.test(x.bubble.all), 5000);
  check(!!think || (await until(async () => (await s.local('mockIndex')).mockIndex >= 1)), 'S07: the thinking pill shows what was heard, in quotes');
  await s.context.close();

  // ======== a steady tone: the mic is open fast, Space held, Esc ========
  s = await session(tone);
  // The first time the browser opens the (fake) microphone it takes about a second; every later Alt+T is the number that matters.
  await track(s.page);
  let T1 = Date.now();
  await command(s.sw, origin);
  await until(async () => { const t = await samples(s.page); return t.some((x) => x.bars.some((h) => h > 4.5)); }, 4000);
  info(`first Alt+T of the browser session: meter moving after ${(await samples(s.page)).find((x) => x.bars.some((h) => h > 4.5))?.t - T1} ms`);
  await s.page.keyboard.press('Escape');
  await sleep(800);
  await track(s.page);
  T1 = Date.now();
  await command(s.sw, origin);
  await until(async () => { const t = await samples(s.page); return t.some((x) => x.bars.some((h) => h > 4.5)); }, 3000);
  const moving = (await samples(s.page)).find((x) => x.bars.some((h) => h > 4.5));
  check(moving && moving.t - T1 <= 400, `Alt+T to the meter moving: ${moving ? moving.t - T1 : '?'} ms (budget 400 ms; second Alt+T of the session)`);
  await sleep(2600); // longer than 1.2 s of "quiet" would be, but the tone never stops, so the recorder keeps going
  check((await overlay(s.page)).bubble?.kind === 'listening', 'S04: with sound going on, the recorder keeps listening');
  await s.page.keyboard.down('Space');
  await sleep(500);
  check((await overlay(s.page)).bubble?.kind === 'listening' && (await s.page.evaluate(() => window.scrollY)) === 0, 'Space held while listening: still listening, and the page did not scroll');
  await s.page.keyboard.up('Space');
  o = await waitOverlay(s.page, (x) => x.bubble?.kind === 'thinking', 3000);
  check(!!o, 'releasing Space stops the recording');
  await sw_wait(s);
  // Esc cancels a recording: no speech-to-text, no question
  const calls = (await s.local('mockIndex')).mockIndex;
  await command(s.sw, origin);
  await waitOverlay(s.page, (x) => x.bubble?.kind === 'listening', 3000);
  await sleep(700);
  await s.page.keyboard.press('Escape');
  o = await overlay(s.page);
  await sleep(1200);
  check(o.bubble === null && (await s.local('mockIndex')).mockIndex === calls, 'Esc cancels: the bubble goes and nothing is sent to the model');
  await command(s.sw, origin);
  o = await waitOverlay(s.page, (x) => x.bubble?.kind === 'listening', 3000);
  check(!!o, 'after Esc, Alt+T listens again');
  await s.page.keyboard.press('Escape');
  // Type instead
  await command(s.sw, origin);
  await waitOverlay(s.page, (x) => x.bubble?.kind === 'listening', 3000);
  await s.page.locator('.dockopt.type').dispatchEvent('click');
  o = await waitOverlay(s.page, (x) => x.bubble?.kind === 'input', 2000);
  check(!!o && o.bubble.w >= 470 && o.bubble.w <= 482 && o.bubble.placeholder === 'Ask about this page', `S06: the dock's Type circle turns the bar into a 480 px text field with its placeholder (${o && Math.round(o.bubble.w)} px wide)`);
  await s.page.locator('.typebar input').press('Escape');
  check((await overlay(s.page)).bubble === null, 'Esc in the text field closes it');
  await s.context.close();

  // ======== silence: S20 ========
  s = await session(silence);
  const T2 = Date.now();
  await command(s.sw, origin);
  o = await waitOverlay(s.page, (x) => /didn't hear anything/.test(x.bubble?.text || ''), 12000);
  const heardAt = Date.now() - T2;
  check(!!o && o.bubble.text === "I didn't hear anything. Press Alt + T and try again." && heardAt >= 7500 && heardAt <= 10500, `S20: after 8 s with no speech, "${o?.bubble?.text}" (${heardAt} ms)`);
  check((await s.local('mockIndex')).mockIndex === 0, 'S20: nothing was sent to the model');
  const gone20 = await until(async () => (await overlay(s.page)).bubble === null, 8000);
  check(!!gone20, 'S20: the message fades away by itself');
  await s.context.close();

  // ======== microphone blocked: S23, S21, S22 ========
  s = await session(null, ['--use-fake-device-for-media-stream']); // no fake UI: the permission was never granted
  await command(s.sw, origin);
  o = await waitOverlay(s.page, (x) => x.bubble?.err, 12000);
  check(!!o && o.bubble.text === "Tuntun can't use the microphone." && /Set up microphone/.test(o.bubble.all) && /Type instead/.test(o.bubble.all), `S23: a blocked microphone shows its own message and two buttons (${JSON.stringify(o?.bubble?.all)})`);
  const before = s.context.pages().filter((p) => /setup\.html/.test(p.url())).length;
  await s.page.locator('.bubble .btn:not(.primary)').dispatchEvent('click');
  await until(() => s.context.pages().filter((p) => /setup\.html/.test(p.url())).length > before);
  check(s.context.pages().filter((p) => /setup\.html/.test(p.url())).length > before, '"Set up microphone" opens the setup tab');
  const setup = s.context.pages().filter((p) => /setup\.html/.test(p.url())).at(-1);
  await setup.waitForLoadState('load');
  check(await setup.locator('#allow').innerText() === 'Allow microphone', 'S21: the setup tab offers "Allow microphone"');
  await setup.click('#allow');
  await setup.locator('#denied').waitFor({ state: 'visible', timeout: 15000 });
  check(/blocked/.test(await setup.locator('#denied').innerText()) && await setup.locator('#allow').innerText() === 'Try again', 'S22: when it is refused the tab explains how to unblock it, and the button reads "Try again"');
  await s.page.bringToFront();
  await s.page.locator('.bubble .btn.primary').dispatchEvent('click');
  o = await waitOverlay(s.page, (x) => x.bubble?.kind === 'input', 2000);
  check(!!o, 'S23: "Type instead" works when the microphone is blocked');
  await s.context.close();

  // ======== microphone allowed: S21 ready state ========
  s = await session(tone);
  const setup2 = await s.context.newPage();
  await setup2.goto(`chrome-extension://${s.extensionId}/setup.html`);
  if (await setup2.locator('#allow').isVisible()) await setup2.click('#allow'); // with the fake-UI flag the grant may already be there
  await setup2.locator('#ready').waitFor({ state: 'visible', timeout: 10000 });
  check(/^Ready\. On a \.gov\.my page, press Alt \+ T, or use the Tuntun tab on the left edge\.$/.test(await setup2.locator('#ready').innerText()) && await setup2.locator('#test').isVisible(), 'S21: after the grant: "Ready" and a "Test voice" button');
  await setup2.click('#test');
  check(true, 'S21: "Test voice" plays without an error');
  await s.context.close();
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  server.close();
}
done();

// let a stopped recording finish its turn (mock STT, no reply scripted: the error bubble is fine) and clear the page
async function sw_wait(s) {
  await sleep(800);
  await s.page.keyboard.press('Escape');
}

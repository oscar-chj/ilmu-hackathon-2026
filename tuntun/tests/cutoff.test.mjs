// Tuntun Phase 1 "cut-off" (docs/fix-plan-cut-off.md, Phase 1): Esc, a click on a link, and a new ask stop the voice and the turn at once;
// a reload starts no turn; a followed pointer (and only that) lets the next page start a turn.
// Mock ILMU and the fixture pages, with a headed-or-headless Playwright Chromium that has the extension loaded.
// Run from tuntun/: node tests/cutoff.test.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, command, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const Q = 'Di mana saya hantar borang cukai pendapatan?';
const BUDGET = 150; // ms: key or click to silence, and key or click to a clear overlay (plan, Phase 1, Speed)
const LINKED_HTML = '<!doctype html><html lang="ms"><head><meta charset="utf-8"><title>Yuran (contoh)</title></head><body><main><h1>Yuran</h1><p>Yuran penggantian kad pertama ialah RM12.50 bagi setiap salinan.</p><p>Bayar melalui kaunter atau secara dalam talian pada bila-bila masa.</p></main></body></html>';

// ---- pages: the fixtures, and /slow-fees.html, a linked page that answers after 4 s (T25) ----
let slowAborted = false;
const web = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/slow-fees.html') {
    const t = setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(LINKED_HTML); }, 4000);
    res.on('close', () => { if (!res.writableEnded) { slowAborted = true; clearTimeout(t); } });
    return;
  }
  const file = path.join(fixDir, decodeURIComponent(url.pathname));
  if (!file.startsWith(fixDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${web.address().port}`;

// ---- a streaming mock ILMU for T13 (the chat and the speech stream both run slowly) ----
const flags = { chatAborted: false, ttsAborted: false };
const api = http.createServer(async (req, res) => {
  for await (const _ of req) { /* drain the body */ }
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/v1/pack') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"tasks":[],"entries":[]}'); }
  if (url.pathname === '/v1/chat/completions') {
    res.on('close', () => { if (!res.writableEnded) flags.chatAborted = true; });
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    const reply = '[SRC:page][SHOW:Isi ruangan ini.] Ini ialah ruangan pendapatan bulanan anda. Ambil masa anda sebentar. Tiada apa-apa lagi yang perlu diisi.';
    for (let i = 0; i < reply.length; i += 6) {
      if (res.destroyed) return;
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: reply.slice(i, i + 6) } }] })}\n\n`);
      await sleep(120);
    }
    if (!res.destroyed) res.end('data: [DONE]\n\n');
    return;
  }
  if (url.pathname === '/v1/audio/speech') {
    res.on('close', () => { if (!res.writableEnded) flags.ttsAborted = true; });
    res.writeHead(200, { 'content-type': 'audio/pcm' });
    for (let i = 0; i < 60; i++) { // silence in 50 ms parts, 100 ms apart: the voice runs for about 6 s unless it is cut
      if (res.destroyed) return;
      res.write(Buffer.alloc(4800));
      await sleep(100);
    }
    if (!res.destroyed) res.end();
    return;
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => api.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${api.address().port}/v1`;

const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'], ignoreDefaultArgs: ['--disable-back-forward-cache'] });
const local = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const session = () => sw.evaluate(() => chrome.storage.session.get(null));
const guideNow = async () => (await session()).guide || null;
const mockLog = async () => (await local('mockChatLog')).mockChatLog || [];
const mockIndex = async () => (await local('mockIndex')).mockIndex;
const audio = () => sw.evaluate(() => self.tt.audioState());
const tabOf = (u) => sw.evaluate(async (x) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(x))?.id ?? null, u);
const idOf = async (tabId, re) => {
  const map = await sw.evaluate((t) => self.tt.getMap(t), tabId);
  return map.text.split('\n').find((l) => re.test(l))?.split(' ')[0];
};
// The mock, with timings the tests need. Each test starts with fresh(), so no state carries over.
const mockTo = (extra) => setLocal({ provider: 'mock', mockIndex: 0, mockChatLog: [], mockTtsLog: [], mockDelayMs: 0, mockChunkMs: 0, mockChunk: 9, mockTtsMs: 250, mockTtsDelayMs: 0, ...extra });
const fresh = () => sw.evaluate(() => chrome.storage.session.remove(['guide', 'lastAsk', 'cards']));
const timesOf = (page) => page.evaluate(() => ({ keyAt: Number(document.documentElement.dataset.ttKeyAt) || 0, clearedAt: Number(document.documentElement.dataset.ttClearedAt) || 0 }));
// The page stamps the key and then the clear, in a frame after the clear. Wait for both.
const stamped = (page) => until(async () => { const t = await timesOf(page); return t.keyAt > 0 && t.clearedAt >= t.keyAt ? t : null; }, 3000);
// The worker's cancel entry for this key, once the audio has been stopped (its stoppedAt is set after the offscreen reply).
const stopOf = (keyAt) => until(async () => {
  const e = await sw.evaluate((k) => self.tt.cancelLog.find((c) => c.keyAt === k) || null, keyAt);
  return e && e.stoppedAt != null ? e : null;
}, 3000);
const cancelCount = (reason) => sw.evaluate((r) => self.tt.cancelLog.filter((c) => c.reason === r).length, reason);
const quiet = (o) => !o.bubble && !o.marks;
const ringOn = (o) => !!o.marks;

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(`${origin}/index.html`);
  await portal.bringToFront();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const efilingOn = async () => idOf(await tabOf(`${origin}/index.html`), / link "Perkhidmatan e-Filing"/);

  // ---- T1: Esc while thinking (the mock chat waits 3 s) ----
  await fresh();
  await mockTo({ mockDelayMs: 3000, mockScript: ['[SRC:page][SHOW:Hai] Hai di sini.'] });
  await askTyped(portal, sw, origin, Q);
  await until(async () => (await overlay(portal))?.bubble?.kind === 'thinking', 6000);
  await sleep(300);
  await portal.keyboard.press('Escape');
  const t1 = await stamped(portal), e1 = t1 && await stopOf(t1.keyAt);
  check(!!e1 && e1.stoppedAt - e1.keyAt <= BUDGET && t1.clearedAt - t1.keyAt <= BUDGET,
    `T1 Esc while thinking: silent after ${e1 && e1.stoppedAt - e1.keyAt} ms, overlay clear after ${t1 && t1.clearedAt - t1.keyAt} ms (budget ${BUDGET})`);
  check(!!(await until(async () => (await mockLog()).some((x) => x.aborted), 4000)), 'T1 the chat request was aborted (mockChatLog has an aborted entry)');
  await sleep(3500);
  const o1 = await overlay(portal);
  check(quiet(o1) && (await mockIndex()) === 0, 'T1 no reply after the cancel: the overlay stays clear and no reply was requested');

  // ---- T2: Esc while speaking (the mock speech lasts 6 s) ----
  await fresh();
  await mockTo({ mockTtsMs: 6000, mockScript: ['[SRC:page][SHOW:Hai] Hai di sini.'] });
  await portal.goto(`${origin}/index.html`);
  await askTyped(portal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).playing, 8000)), 'T2 the reply is speaking before the key is pressed');
  await portal.keyboard.press('Escape');
  const t2 = await stamped(portal), e2 = t2 && await stopOf(t2.keyAt);
  check(!!e2 && e2.stoppedAt - e2.keyAt <= BUDGET && !(await audio()).playing, `T2 Esc while speaking: silent after ${e2 && e2.stoppedAt - e2.keyAt} ms`);
  check(t2 && t2.clearedAt - t2.keyAt <= BUDGET && quiet(await overlay(portal)), `T2 bubble and marks gone after ${t2 && t2.clearedAt - t2.keyAt} ms`);

  // ---- T3a: a typed question while the first reply is still streaming ----
  await fresh();
  await mockTo({ mockChunkMs: 400, mockScript: ['[SRC:page][SHOW:Satu] Ini ialah jawapan pertama yang panjang untuk diuji sepenuhnya.', '[SRC:page][SHOW:Dua] Jawapan kedua.'] });
  await portal.goto(`${origin}/index.html`);
  await askTyped(portal, sw, origin, Q);
  await sleep(700);
  await askTyped(portal, sw, origin, 'Soalan kedua');
  const ab = await until(async () => (await mockLog()).some((x) => x.aborted), 4000);
  check(!!ab, 'T3a the first request was aborted when the typed question came in (mockChatLog has an aborted entry)');
  const shown2 = await until(async () => (await overlay(portal))?.bubble?.text === 'Dua', 8000);
  check(!!shown2, 'T3a only the second reply is shown (bubble "Dua")');

  // ---- T3b: a typed question while the first reply is speaking: its audio stops ----
  await fresh();
  await mockTo({ mockTtsMs: 6000, mockScript: ['[SRC:page][SHOW:Satu] Hai di sini.', '[SRC:page][SHOW:Dua] Jawapan kedua.'] });
  await portal.goto(`${origin}/index.html`);
  await askTyped(portal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).playing, 8000)), 'T3b the first reply is speaking');
  await askTyped(portal, sw, origin, 'Soalan kedua');
  const newAsk3 = await sw.evaluate(() => self.tt.cancelLog.filter((c) => c.reason === 'newask').at(-1));
  const e3 = newAsk3 && await until(async () => sw.evaluate((k) => self.tt.cancelLog.find((c) => c.keyAt === k && c.stoppedAt != null) || null, newAsk3.keyAt), 3000);
  const newask3 = newAsk3?.reason ?? null;
  check(!!e3 && e3.stoppedAt - e3.keyAt <= BUDGET && newask3 === 'newask', `T3b a new typed question stops the first audio after ${e3 && e3.stoppedAt - e3.keyAt} ms (reason ${newask3})`);
  check(!!(await until(async () => (await overlay(portal))?.bubble?.text === 'Dua', 8000)), 'T3b only the second reply is shown (bubble "Dua")');

  // ---- T4: reload mid-reply, with the flow active ----
  await fresh();
  await mockTo({ mockTtsMs: 6000, mockScript: ['[SRC:page][SHOW:Langkah satu] Buka menu e-Filing dahulu. [STEP:1/2:Buka e-Filing]', '[SRC:page][SHOW:Ulang] Tidak sepatutnya dipanggil.'] });
  await portal.goto(`${origin}/index.html`);
  await askTyped(portal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).playing, 8000)), 'T4 the reply is speaking before the reload');
  const navBefore = Date.now();
  await portal.reload();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  await sleep(2000);
  check((await mockIndex()) === 1, `T4 reload starts no automatic turn (chat calls: ${await mockIndex()}, expected 1)`);
  check(!(await audio()).playing, 'T4 no audio after the reload');
  check(!!(await guideNow())?.step && (await audio()).stoppedAt >= navBefore, 'T4 the flow stays in the session, and the reload stopped the audio (navigate cancel)');

  // ---- T5: click the pointed link while it speaks; the new page starts one automatic turn ----
  await fresh();
  await portal.goto(`${origin}/index.html`);
  const efilingId = await efilingOn();
  await mockTo({
    mockTtsMs: 6000,
    mockScript: [`[SRC:page][SHOW:Menu e-Filing] Klik Perkhidmatan e-Filing. [POINT:${efilingId}] [STEP:1/2:Buka e-Filing]`, '[SRC:page][SHOW:Halaman e-Filing] Teruskan di sini.'],
  });
  await askTyped(portal, sw, origin, Q);
  check(!!(await until(async () => ringOn(await overlay(portal)) && (await audio()).playing, 8000)), 'T5 marks are on the link and the reply is speaking');
  await portal.evaluate(() => document.getElementById('efiling').click()).catch(() => {}); // the link navigates
  await portal.waitForURL(/efiling\.html$/, { timeout: 8000 }).catch(() => {});
  await until(async () => (await mockIndex()) >= 2, 8000);
  await sleep(1500);
  const click5 = await sw.evaluate(() => self.tt.cancelLog.filter((c) => c.reason === 'click').at(-1));
  check(!!click5 && click5.stoppedAt - click5.keyAt <= BUDGET, `T5 the click stopped the voice after ${click5 && click5.stoppedAt - click5.keyAt} ms`);
  check((await mockIndex()) === 2, `T5 exactly one automatic turn ran on the new page (chat calls: ${await mockIndex()}, expected 2)`);

  // ---- T6: navigate by a link Tuntun did not point at ----
  await fresh();
  await portal.goto(`${origin}/index.html`);
  await portal.evaluate(() => { const a = document.createElement('a'); a.id = 'other'; a.href = 'efiling.html'; a.textContent = 'Lain-lain'; document.querySelector('main').append(a); });
  const efilingId6 = await efilingOn();
  await mockTo({ mockScript: [`[SRC:page][SHOW:Menu e-Filing] Klik Perkhidmatan e-Filing. [POINT:${efilingId6}] [STEP:1/2:Buka e-Filing]`, '[SRC:page][SHOW:Tidak sepatutnya] Ini salah.'] });
  await askTyped(portal, sw, origin, Q);
  check(!!(await until(async () => ringOn(await overlay(portal)), 8000)), 'T6 marks are on the e-Filing link');
  await portal.evaluate(() => document.getElementById('other').click()).catch(() => {});
  await portal.waitForURL(/efiling\.html$/, { timeout: 8000 }).catch(() => {});
  await sleep(2000);
  check((await mockIndex()) === 1, `T6 a link Tuntun did not point at starts no turn (chat calls: ${await mockIndex()}, expected 1)`);

  // ---- T11: a tab closes mid-turn ----
  await fresh();
  await portal.goto(`${origin}/index.html`);
  const keep = await context.newPage(); // keeps the worker and context alive while the test closes tabs
  await keep.goto('about:blank');
  await mockTo({ mockDelayMs: 3000, mockScript: ['[SRC:page][SHOW:Hai] Hai di sini.'] });
  await askTyped(portal, sw, origin, Q);
  await until(async () => (await overlay(portal))?.bubble?.kind === 'thinking', 6000);
  const pageB = await context.newPage();
  await pageB.goto(`${origin}/efiling.html`);
  await until(() => pageB.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const tabA = await tabOf(`${origin}/index.html`), tabB = await tabOf(`${origin}/efiling.html`);
  const card = { card: { title: 'Dokumen', items: ['Kad pengenalan'], src: null, link: null, task: null }, step: null, ticks: [], shrunk: false };
  await sw.evaluate(([a, b, c]) => chrome.storage.session.set({ cards: { [a]: c, [b]: c } }), [tabA, tabB, card]);
  await pageB.close();
  await sleep(600);
  const afterB = await session();
  check(!!afterB.guide && afterB.guide.tabId === tabA && !(afterB.cards || {})[tabB] && !!(afterB.cards || {})[tabA], 'T11 closing another tab keeps the flow and drops only that tab\'s card');
  await portal.close();
  const ab11 = await until(async () => (await mockLog()).some((x) => x.aborted), 4000);
  await sleep(500);
  const afterA = await session();
  check(!!ab11, 'T11 closing the tab aborted its chat request (mockChatLog has an aborted entry)');
  check(!afterA.guide && !(afterA.cards || {})[tabA], 'T11 closing the flow\'s tab removes the flow and its card');
  const pagePortal = await context.newPage();
  await pagePortal.goto(`${origin}/index.html`);
  await pagePortal.bringToFront();
  await until(() => pagePortal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);

  // ---- T14: SPA route change after a followed click (one turn) and with no follow (none) ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await pagePortal.evaluate(() => {
    const b = document.createElement('button');
    b.id = 'spa-btn'; b.textContent = 'Teruskan';
    b.onclick = () => history.pushState({}, '', '/spa-step-2');
    document.querySelector('main').append(b);
  });
  const spaId = await idOf(await tabOf(`${origin}/index.html`), / button "Teruskan"/);
  await mockTo({ mockScript: [`[SRC:page][SHOW:Butang Teruskan] Tekan Teruskan. [POINT:${spaId}] [STEP:1/2:Tekan Teruskan]`, '[SRC:page][SHOW:Halaman seterusnya] Teruskan di sini.', '[SRC:page][SHOW:Tiada] Tidak sepatutnya.'] });
  await askTyped(pagePortal, sw, origin, Q);
  check(!!(await until(async () => ringOn(await overlay(pagePortal)), 8000)), 'T14 marks are on the button');
  await pagePortal.evaluate(() => document.getElementById('spa-btn').click());
  await until(async () => (await mockIndex()) >= 2, 6000);
  await sleep(1500);
  check((await mockIndex()) === 2, `T14 SPA route change after a followed click runs one automatic turn (chat calls: ${await mockIndex()}, expected 2)`);
  await sw.evaluate(() => chrome.storage.session.get('guide').then(({ guide }) => { delete guide.expectNav; return chrome.storage.session.set({ guide }); }));
  await pagePortal.evaluate(() => history.pushState({}, '', '/spa-step-3'));
  await sleep(2000);
  check((await mockIndex()) === 2, `T14 the same route change with no follow runs no turn (chat calls: ${await mockIndex()}, expected 2)`);

  // ---- T15: an expectation older than its TTL starts no turn; a fresh one does ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockScript: [`[SRC:page][SHOW:Satu] Langkah satu. [POINT:${await efilingOn()}] [STEP:1/2:Langkah satu]`, '[SRC:page][SHOW:Dua] Langkah dua.', '[SRC:page][SHOW:Tiga] Langkah tiga.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await mockIndex()) >= 1, 6000);
  const tab15 = await tabOf(`${origin}/index.html`);
  const setNav = (at) => sw.evaluate(([t, a, from]) => chrome.storage.session.get('guide').then(({ guide }) => {
    guide.expectNav = { at: a, ttl: 30000, href: '', fromUrl: from, tabId: t }; return chrome.storage.session.set({ guide });
  }), [tab15, at, `${origin}/index.html`]);
  await setNav(Date.now() - 31000);
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-t15-old', u), [tab15, `${origin}/elsewhere-1.html`]);
  await sleep(1200);
  check((await mockIndex()) === 1, `T15 an expectation 31 s old starts no turn (chat calls: ${await mockIndex()}, expected 1)`);
  await setNav(Date.now());
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-t15-new', u), [tab15, `${origin}/elsewhere-2.html`]);
  check(!!(await until(async () => (await mockIndex()) === 2, 6000)), 'T15 a fresh expectation starts one turn (control)');

  // ---- T19: two Esc within 2 s end the flow and keep the card; two Esc 2.5 s apart do not ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockScript: ['[SRC:page][SHOW:Satu] Langkah satu. [STEP:1/2:Langkah satu]'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await mockIndex()) >= 1, 6000);
  const tab19 = await tabOf(`${origin}/index.html`);
  await sw.evaluate(([t]) => chrome.storage.session.set({ cards: { [t]: { card: { title: 'Dokumen', items: ['Kad'], src: null, link: null, task: null }, step: null, ticks: [], shrunk: false } } }), [tab19]);
  await pagePortal.reload();
  await until(() => pagePortal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  await until(async () => !!(await overlay(pagePortal))?.card, 6000);
  await pagePortal.keyboard.press('Escape');
  await pagePortal.keyboard.press('Escape');
  await sleep(400);
  check((await guideNow())?.done === true, 'T19 two Esc within 2 s end the flow (done)');
  check(!!(await overlay(pagePortal))?.card, 'T19 the checklist card stays after abandon');
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockScript: ['[SRC:page][SHOW:Satu] Langkah satu. [STEP:1/2:Langkah satu]', '[SRC:page][SHOW:Dua] Langkah dua.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await mockIndex()) >= 1, 6000);
  await pagePortal.keyboard.press('Escape');
  await sleep(2500);
  await pagePortal.keyboard.press('Escape');
  await sleep(400);
  check((await guideNow())?.done !== true && !!(await guideNow())?.step, 'T19 two Esc 2.5 s apart leave the flow unchanged');

  // ---- T20: Alt+T (voice) and a menu option, each pressed while thinking, abort the first turn ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockDelayMs: 2500, mockTranscript: 'Soalan suara', mockScript: ['[SRC:page][SHOW:Pertama] Jawapan pertama.', '[SRC:page][SHOW:Kedua] Jawapan kedua.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await overlay(pagePortal))?.bubble?.kind === 'thinking', 6000);
  await command(sw, origin); // Alt+T: start listening (the first turn is cancelled here)
  await sleep(1200);
  await command(sw, origin); // Alt+T again: stop and send
  check(!!(await until(async () => (await mockLog()).some((x) => x.aborted), 4000)) || (await mockIndex()) === 1, 'T20 Alt+T while thinking cancelled the first turn (it never got a reply from the mock)');
  check(!!(await until(async () => (await overlay(pagePortal))?.bubble?.text === 'Pertama', 9000)), 'T20 Alt+T: only the new reply is shown (bubble "Pertama", the first turn never reached the mock)');
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockDelayMs: 2500, mockScript: ['[SRC:page][SHOW:Pertama] Jawapan pertama.', '[SRC:page][SHOW:Ketiga] Jawapan ketiga.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await overlay(pagePortal))?.bubble?.kind === 'thinking', 6000);
  await pagePortal.bringToFront();
  await pagePortal.mouse.move(640, 300);
  await pagePortal.keyboard.down('Alt');
  await pagePortal.keyboard.down('KeyT');
  await sleep(450); // held past the press threshold: the radial menu opens at the pointer
  await pagePortal.mouse.move(640, 360); // south of the centre: the "What's next?" option
  await pagePortal.keyboard.up('KeyT');
  await pagePortal.keyboard.up('Alt');
  check(!!(await until(async () => (await mockLog()).some((x) => x.aborted), 4000)), 'T20 a menu option pressed while thinking aborted the first turn');
  check(!!(await until(async () => (await overlay(pagePortal))?.bubble?.text === 'Pertama', 9000)), 'T20 menu option: only the new reply is shown (bubble "Pertama", the first turn never reached the mock)');

  // ---- T25: Esc during fetchLinked: nothing is spoken and chrome.tts is not called ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await pagePortal.evaluate(() => {
    const a = document.createElement('a'); a.id = 'fees'; a.href = 'slow-fees.html'; a.textContent = 'Yuran pendaftaran';
    document.querySelector('main').append(a);
  });
  await sw.evaluate(() => { self.__ttsCalls = 0; self.__realTts = chrome.tts.speak; chrome.tts.speak = (...args) => { self.__ttsCalls++; return self.__realTts.apply(chrome.tts, args); }; });
  await mockTo({ mockScript: ['[SRC:S1][SHOW:Yuran] Yuran ialah RM5.'] });
  await askTyped(pagePortal, sw, origin, 'Berapa yuran pendaftaran?');
  await until(async () => (await overlay(pagePortal))?.bubble?.kind === 'thinking', 6000);
  await sleep(1200); // the linked page is being fetched now (it answers after 4 s)
  await pagePortal.keyboard.press('Escape');
  const t25 = await stamped(pagePortal), e25 = t25 && await stopOf(t25.keyAt);
  await sleep(5000);
  check(!!e25 && (await sw.evaluate(() => self.__ttsCalls)) === 0, 'T25 Esc during fetchLinked: chrome.tts was not called');
  check(slowAborted, 'T25 the linked-page fetch was aborted (the server saw the request close before it answered)');
  check((await local('mockTtsLog')).mockTtsLog?.length === 0 && quiet(await overlay(pagePortal)), 'T25 nothing was spoken and the overlay stays clear');
  await sw.evaluate(() => { chrome.tts.speak = self.__realTts; });

  // ---- T44: Esc in a page text field during speech: audio stops, the field keeps its text, no abandon ----
  await fresh();
  await mockTo({ mockTtsMs: 6000, mockScript: ['[SRC:page][SHOW:Hai] Hai di sini. [STEP:1/2:Isi ruangan]'] });
  await pagePortal.goto(`${origin}/borang.html`);
  await askTyped(pagePortal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).playing, 8000)), 'T44 the reply is speaking');
  await pagePortal.evaluate(() => { window.__escPrevented = null; document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.__escPrevented = e.defaultPrevented; }); });
  await pagePortal.focus('#ic');
  await pagePortal.keyboard.type('abc');
  await pagePortal.keyboard.press('Escape');
  const t44 = await stamped(pagePortal), e44 = t44 && await stopOf(t44.keyAt);
  check(!!e44 && e44.stoppedAt - e44.keyAt <= BUDGET, `T44 Esc in a field stopped the audio after ${e44 && e44.stoppedAt - e44.keyAt} ms`);
  check((await pagePortal.inputValue('#ic')) === 'abc', 'T44 the field keeps its text');
  check((await pagePortal.evaluate(() => window.__escPrevented)) === false, 'T44 the Esc was not preventDefault-ed');
  await pagePortal.keyboard.press('Escape');
  await sleep(400);
  check((await guideNow())?.done !== true, 'T44 a second Esc in the field does not end the flow');

  // ---- T45: the pagehide message is lost; the tab starts loading the next page ----
  await fresh();
  await sw.evaluate(() => self.tt.dropCancel.add('navigate'));
  await pagePortal.goto(`${origin}/index.html`);
  const efilingId45 = await efilingOn();
  await mockTo({ mockChunkMs: 300, mockScript: [`[SRC:page][SHOW:Menu e-Filing] Klik Perkhidmatan e-Filing untuk teruskan. [POINT:${efilingId45}] [STEP:1/2:Buka e-Filing]`] });
  await askTyped(pagePortal, sw, origin, Q);
  await sleep(800);
  const before45 = Date.now();
  await pagePortal.goto(`${origin}/efiling.html`);
  await sleep(3500);
  await sw.evaluate(() => self.tt.dropCancel.delete('navigate'));
  check((await audio()).stoppedAt >= before45, 'T45 the tab load stopped the audio (the navigate cancel ran without the page message)');
  const o45 = await overlay(pagePortal);
  check(quiet(o45) && !!(await mockLog()).some((x) => x.aborted), 'T45 the old turn sent no pointer to the new page');

  // ---- T46: Back to a page kept in the back-forward cache ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockScript: ['[SRC:page][SHOW:Hai] Hai di sini.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await overlay(pagePortal))?.bubble?.text === 'Hai di sini.', 8000);
  await pagePortal.evaluate(() => { window.__ps = null; addEventListener('pageshow', (e) => { window.__ps = e.persisted; }); });
  await pagePortal.goto(`${origin}/efiling.html`);
  const back46 = await pagePortal.goBack({ waitUntil: 'commit', timeout: 8000 }).then(() => 'ok', (e) => `goBack: ${String(e.message).split('\n')[0]}`);
  await sleep(1500);
  const persisted = await pagePortal.evaluate(() => window.__ps).catch(() => 'no page');
  info(`T46 goBack result: ${back46}; pageshow persisted: ${persisted}`);
  if (persisted === true) {
    check(quiet(await overlay(pagePortal)) && (await mockIndex()) === 1, 'T46 Back from the cache: the old answer is cleared and no turn runs');
  } else {
    info(`T46 not run as a cache restore (pageshow persisted=${persisted}): the page reloaded, so the bfcache path is unverified in this run`);
    check(quiet(await overlay(pagePortal)) && (await mockIndex()) === 1, 'T46 Back without a cache restore: no stale answer and no turn');
  }

  // ---- T47: a followed link to another host lasts 10 min; 5 min back starts a turn, 11 min back does not ----
  await fresh();
  await pagePortal.goto(`${origin}/index.html`);
  await mockTo({ mockScript: [`[SRC:page][SHOW:Satu] Langkah satu. [POINT:${await efilingOn()}] [STEP:1/2:Langkah satu]`, '[SRC:page][SHOW:Dua] Langkah dua.', '[SRC:page][SHOW:Tiga] Langkah tiga.'] });
  await askTyped(pagePortal, sw, origin, Q);
  await until(async () => (await mockIndex()) >= 1, 6000);
  const tab47 = await tabOf(`${origin}/index.html`);
  const ttl = await sw.evaluate(([t, u]) => { self.tt.followed(t, 'https://example.org/panduan', u); return null; }, [tab47, `${origin}/index.html`]);
  await sleep(300);
  const nav47 = await sw.evaluate(async () => (await chrome.storage.session.get('guide')).guide.expectNav);
  check(nav47?.ttl === 600000, `T47 a followed link to another host gets a 600000 ms TTL (got ${nav47?.ttl})`);
  await sw.evaluate(([t]) => chrome.storage.session.get('guide').then(({ guide }) => { guide.expectNav.at = Date.now() - 300000; return chrome.storage.session.set({ guide }); }), [tab47]);
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-t47-5min', u), [tab47, `${origin}/efiling.html`]);
  check(!!(await until(async () => (await mockIndex()) === 2, 6000)), 'T47 back after 5 min: one automatic turn runs');
  await sw.evaluate(([t, u]) => self.tt.followed(t, 'https://example.org/panduan', u), [tab47, `${origin}/index.html`]);
  await sleep(300);
  await sw.evaluate(([t]) => chrome.storage.session.get('guide').then(({ guide }) => { guide.expectNav.at = Date.now() - 660000; return chrome.storage.session.set({ guide }); }), [tab47]);
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-t47-11min', u), [tab47, `${origin}/borang.html`]);
  await sleep(1200);
  check((await mockIndex()) === 2, `T47 back after 11 min: no turn runs (chat calls: ${await mockIndex()}, expected 2)`);

  // ---- T48: another tab loads while Tuntun speaks in tab A: tab A's voice goes on, and no cancel is logged for tab A ----
  await fresh();
  await mockTo({ mockTtsMs: 6000, mockScript: ['[SRC:page][SHOW:Hai] Hai di sini.'] });
  await pagePortal.goto(`${origin}/index.html`);
  await askTyped(pagePortal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).playing, 8000)), 'T48 tab A is speaking');
  const tabA48 = await tabOf(`${origin}/index.html`);
  const logBefore48 = await sw.evaluate(() => self.tt.cancelLog.length);
  const otherTab48 = await context.newPage();
  await otherTab48.goto(`${origin}/efiling.html`); // tab B loads while tab A speaks
  await until(() => otherTab48.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  await sleep(500);
  const cancelsA48 = await sw.evaluate(([n, t]) => self.tt.cancelLog.slice(n).filter((c) => c.tabId === t), [logBefore48, tabA48]);
  check((await audio()).playing, 'T48 tab A\'s reply is still playing after tab B loads');
  check(cancelsA48.length === 0, `T48 no cancel is logged for tab A (cancels for tab A: ${cancelsA48.length}, expected 0)`);
  await otherTab48.close();

  // ---- T13: Esc during streamed speech: the stream stops within the budget, and its fetch is aborted ----
  await fresh();
  await prepare(sw, { provider: 'openai-compatible', baseUrl, apiKey: '', chatModel: '', ttsModel: '', voice: '' });
  await pagePortal.goto(`${origin}/index.html`);
  await askTyped(pagePortal, sw, origin, Q);
  check(!!(await until(async () => (await audio()).streams === 1, 10000)), 'T13 the speech is streaming before the key');
  await sleep(300);
  await pagePortal.keyboard.press('Escape');
  const t13 = await stamped(pagePortal), e13 = t13 && await stopOf(t13.keyAt);
  const streamsAfter = await until(async () => (await audio()).streams === 0, 1500);
  check(!!e13 && e13.stoppedAt - e13.keyAt <= BUDGET && !!streamsAfter, `T13 Esc during streamed speech: streams 0 after ${e13 && e13.stoppedAt - e13.keyAt} ms`);
  check(!!(await until(() => flags.ttsAborted, 3000)), 'T13 the speech stream request was aborted');
  check(!!(await until(() => flags.chatAborted, 3000)), 'T13 the streamed chat request was aborted');
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  web.close(); api.close();
}
done();

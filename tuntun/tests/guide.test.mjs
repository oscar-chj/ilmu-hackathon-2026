// Tuntun v0.1 guide test, mock ILMU. Run from tuntun/: node tests/guide.test.mjs
// Asks go through the on-page flow (Alt+T, "Type instead", Space held, Alt+T again), not through a side panel.
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { prepare, command, askTyped, until, sleep } from './_harness/onpage.mjs';
import { reporter } from './_harness/util.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

const FAKE_IC = '900101-14-5678';
const Q1 = 'Macam mana nak isi borang BE?', Q4 = 'Sudah isi, apa seterusnya?', SAID = 'Apa dokumen yang saya perlukan?';

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, {
  extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const local = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);
const session = () => sw.evaluate(() => chrome.storage.session.get(null));

// Distance between the overlay's corner marks and the element, in px. The marks sit 6 px outside the element (ux-spec S09); for a field it
// surrounds the field and its label together.
const ringDiff = (page, sel) => page.evaluate((s) => {
  const ring = document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.marks');
  if (!ring || ring.hidden) return null;
  const el = document.querySelector(s), lab = el.id && document.querySelector('label[for="' + el.id + '"]');
  // the label counts by its text, not its block box (R2-M1)
  let l = null; if (lab) { const g = document.createRange(); g.selectNodeContents(lab); l = g.getBoundingClientRect(); }
  const a = ring.getBoundingClientRect(), r = el.getBoundingClientRect(), p = 6;
  const b = l ? { left: Math.min(r.left, l.left), top: Math.min(r.top, l.top), width: Math.max(r.right, l.right) - Math.min(r.left, l.left), height: Math.max(r.bottom, l.bottom) - Math.min(r.top, l.top) } : r;
  return Math.max(Math.abs(a.left - (b.left - p)), Math.abs(a.top - (b.top - p)), Math.abs(a.width - (b.width + 2 * p)), Math.abs(a.height - (b.height + 2 * p)));
}, sel);
async function ringOn(page, sel) {
  const d = await until(async () => { const x = await ringDiff(page, sel); return x != null && x <= 4 ? x : null; }, 6000);
  return d ?? (await ringDiff(page, sel));
}

try {
  await prepare(sw);
  // Portal tab, alone in its own normal window.
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/index.html');
  await portal.bringToFront(); // the setup tab that opens on install would otherwise sit in front and pause the page's animation frames
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);

  // Read each page's map first so the mock script can name real ids (the mock itself never reads the page).
  const ids = {};
  for (const [page, key, re] of [
    ['index.html', 'efiling', / link "Perkhidmatan e-Filing"/],
    ['efiling.html', 'borangbe', / link "Isi Borang BE"/],
    ['borang.html', 'pendapatan', / textbox "Pendapatan Bercukai \(RM\)"/],
    ['borang.html', 'hantar', / button "Hantar"/],
  ]) {
    if (!portal.url().endsWith(page)) await portal.goto(`${origin}/${page}`);
    const map = await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));
    ids[key] = map.text.split('\n').find((l) => re.test(l))?.split(' ')[0];
  }
  check(Object.values(ids).every(Boolean) && Object.keys(ids).length === 4, `ids from page maps: ${JSON.stringify(ids)}`);
  await portal.goto(origin + '/index.html');

  await sw.evaluate((s) => chrome.storage.local.set(s), {
    provider: 'mock', mockIndex: 0, mockChatLog: [], mockTranscript: SAID,
    mockScript: [
      `[SRC:page][SHOW:Menu e-Filing] Mula dengan menu e-Filing. [POINT:${ids.efiling}] [STEP:1/3:Tekan Perkhidmatan e-Filing]`,
      `[SRC:page][SHOW:Borang BE] Bagus. Sekarang pilih Borang BE. [POINT:${ids.borangbe}] [STEP:2/3:Tekan Isi Borang BE]`,
      `[SRC:page][SHOW:Pendapatan bercukai] Isi pendapatan bercukai anda di sini. [POINT:${ids.pendapatan}] [STEP:3/3:Isi Pendapatan Bercukai]`,
      `Semak semula, kemudian tekan Hantar sendiri. [POINT:${ids.hantar}] [DONE]`,
      '[SRC:page][SHOW:Borang EA] Anda perlukan borang EA daripada majikan. [DONE]',
      '[SRC:page][SHOW:Resit pelepasan cukai] Sediakan juga resit pelepasan cukai. [DONE]',
    ],
  });

  // (g) a focused non-normal window must not break the active-tab lookup.
  await sw.evaluate(() => chrome.windows.create({ type: 'popup', url: 'about:blank', focused: true }));
  const focused = await sw.evaluate(async () => (await chrome.windows.getLastFocused()).type);
  const active = await sw.evaluate(async () => (await chrome.tabs.query({ active: true, windowType: 'normal' })).map((t) => t.url));
  info(`last focused window type before asking: ${focused}; active tabs in normal windows: ${JSON.stringify(active)}`);

  // (a) typed question -> marks on "Perkhidmatan e-Filing"
  await askTyped(portal, sw, origin, Q1);
  await until(async () => (await local('mockIndex')).mockIndex >= 1);
  const dA = await ringOn(portal, '#efiling');
  check(dA != null && dA <= 4, `(a)+(g) typed question with a focused ${focused} window: marks on "Perkhidmatan e-Filing" (diff ${dA} px)`);

  // (b) follow the link -> no automatic turn: the page changes and nothing is asked
  await portal.click('#efiling');
  await portal.waitForURL(/efiling\.html$/);
  await portal.bringToFront();
  await sleep(2500); // a page load must not start a chat call by itself
  const calls1 = (await local('mockIndex')).mockIndex;
  check(calls1 === 1 && (await ringDiff(portal, '#borangbe')) == null, `(b) navigation makes no chat call and no marks (calls=${calls1})`);
  await askTyped(portal, sw, origin, Q1); // the user asks again on the new page
  await until(async () => (await local('mockIndex')).mockIndex >= 2);
  const dB = await ringOn(portal, '#borangbe');
  check(dB != null && dB <= 4, `(b) asked on efiling.html: marks on "Isi Borang BE" (diff ${dB} px)`);
  const req2 = (await local('mockChatLog')).mockChatLog[1] || [];
  const last2 = req2.at(-1)?.content || '';
  check(req2.some((m) => m.role === 'user' && m.content === Q1) && req2.some((m) => m.role === 'assistant' && m.content === '[SRC:page][SHOW:Menu e-Filing] Mula dengan menu e-Filing.'),
    '(b) request 2 history has turn 1 (question and reply)');
  check(/PAGE: Perkhidmatan e-Filing/.test(last2) && / link "Isi Borang BE"/.test(last2) && !/The user is now on the page/.test(last2), '(b) request 2 carries the new page map, and no automatic prompt');

  // (c) third page: still no automatic turn, the next question gets the next step
  await portal.click('#borangbe');
  await portal.waitForURL(/borang\.html$/);
  await portal.bringToFront();
  await sleep(2500);
  const calls2 = (await local('mockIndex')).mockIndex;
  check(calls2 === 2 && (await ringDiff(portal, '#pendapatan')) == null, `(c) navigation makes no chat call and no marks (calls=${calls2})`);
  await askTyped(portal, sw, origin, Q4);
  await until(async () => (await local('mockIndex')).mockIndex >= 3);
  const dC = await ringOn(portal, '#pendapatan');
  check(dC != null && dC <= 4, `(c) asked on borang.html: marks on "Pendapatan Bercukai" (diff ${dC} px)`);

  // (d) type a fake IC, then ask; the reply is [DONE]
  await portal.fill('#ic', FAKE_IC);
  await askTyped(portal, sw, origin, Q4);
  await until(async () => (await session()).guide?.done);
  const dD = await ringOn(portal, '#hantar');
  check(dD != null && dD <= 4, `(c) DONE reply points at "Hantar" (diff ${dD} px) and sets done=${(await session()).guide?.done}`);
  check(await portal.evaluate(() => document.getElementById('sent').textContent === ''), '(c) nothing was submitted for the user');
  await portal.goto(origin + '/index.html');
  await sleep(2500); // a page load after DONE must not ask anything
  const afterDone = (await local('mockIndex')).mockIndex;
  check(afterDone === 4, `(c) no chat call after DONE + new page load (calls=${afterDone})`);

  const s = await session();
  const sJson = JSON.stringify(s);
  const lastReq = JSON.stringify((await local('mockLastChat')).mockLastChat);
  check(s.guide.goal === Q1 && s.guide.turns.length === 8 && s.guide.step?.n === 3, `(d) session: goal, ${s.guide.turns.length} turns, step ${JSON.stringify(s.guide.step)}`);
  check(s.guide.turns.every((t) => (t.role !== 'user' && t.role !== 'assistant') || (t.text && t.url && t.title && t.ts)), '(d) each turn has role, text, url, title, ts');
  check(!/PAGE MAP|viewport \d|@\d+,\d+ \d+x\d+/.test(sJson), '(d) no page map text in storage.session');
  check(!sJson.includes(FAKE_IC) && !lastReq.includes(FAKE_IC), '(d) typed IC absent from storage.session and from the last chat request');
  check(/textbox "No\. Kad Pengenalan" filled/.test((await local('mockLastChat')).mockLastChat.at(-1).content), '(d) last request saw only the state "filled" for the IC field');
  check(!(await sw.evaluate(() => chrome.storage.local.get(null).then(JSON.stringify))).includes(FAKE_IC), '(d) typed IC absent from storage.local too');

  // (e) voice: Alt+T, then hold Space; and Alt+T, then Alt+T again to stop
  await portal.bringToFront();
  await command(sw, origin);
  await portal.locator('.bar .wave').waitFor();
  await portal.keyboard.down('Space'); await sleep(1500); await portal.keyboard.up('Space');
  await until(async () => (await local('mockIndex')).mockIndex >= 5);
  let stt = (await local('mockLastStt')).mockLastStt;
  check(stt?.size > 0 && /webm|ogg|wav/.test(stt.type), `(e) Alt+T, then Space held, gave a non-empty recording to STT (${stt?.size} B ${stt?.type})`);
  const asked = (await local('mockChatLog')).mockChatLog.at(-1).at(-1).content;
  check(asked.endsWith(SAID), '(e) the mock transcript was sent to the model as the question');
  await sleep(1500);
  await command(sw, origin);
  await portal.locator('.bar .wave').waitFor();
  await sleep(1500);
  await command(sw, origin); // the second Alt+T stops the recording
  await until(async () => (await local('mockIndex')).mockIndex >= 6);
  stt = (await local('mockLastStt')).mockLastStt;
  check(stt?.size > 0, `(e) Alt+T, then Alt+T again, also gave a non-empty recording (${stt?.size} B)`);
  const assistantTurns = (await session()).guide.turns.filter((t) => t.role === 'assistant').length;
  const rows = await until(async () => { const r = await sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog); return r.filter((x) => x.ms.audioPlaying != null).length >= assistantTurns ? r : null; }, 8000);
  check(!!rows && !rows.some((x) => x.noAudio), `(e) speech played for each of ${assistantTurns} replies (rows with audioPlaying: ${rows?.filter((x) => x.ms.audioPlaying != null).length})`);

  // (f) Start over
  await sw.evaluate(() => self.tt.reset());
  const emptied = await session();
  check(!('guide' in emptied) && !('lastAsk' in emptied), `(f) reset removes the conversation from storage.session (keys left: ${Object.keys(emptied)}; the latency log stays)`);
  check(!!(await until(() => portal.evaluate(() => !document.getElementById('__tt_overlay').shadowRoot.querySelector('.marks') || document.getElementById('__tt_overlay').shadowRoot.querySelector('.marks').hidden))), '(f) the marks are gone from the page');
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

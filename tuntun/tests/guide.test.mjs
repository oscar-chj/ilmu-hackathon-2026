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
// Stand in for a followed pointer (D3): the worker expects one navigation from `fromUrl` within the TTL.
const expectFollow = (tabId, fromUrl) => sw.evaluate(async ([t, from]) => {
  const { guide } = await chrome.storage.session.get('guide');
  guide.expectNav = { at: Date.now(), ttl: 30000, href: '', fromUrl: from, tabId: t };
  await chrome.storage.session.set({ guide });
}, [tabId, fromUrl]);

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

  // (b) follow the link -> tt:ready auto-continues on efiling.html
  await portal.click('#efiling');
  await portal.waitForURL(/efiling\.html$/);
  await portal.bringToFront();
  await until(async () => (await local('mockIndex')).mockIndex >= 2);
  const dB = await ringOn(portal, '#borangbe');
  check(dB != null && dB <= 4, `(b) tt:ready auto-continues on efiling.html: marks on "Isi Borang BE" (diff ${dB} px)`);
  const req2 = (await local('mockChatLog')).mockChatLog[1] || [];
  const last2 = req2.at(-1)?.content || '';
  check(req2.some((m) => m.role === 'user' && m.content === Q1) && req2.some((m) => m.role === 'assistant' && m.content === '[SRC:page][SHOW:Menu e-Filing] Mula dengan menu e-Filing.'),
    '(b) request 2 history has turn 1 (question and reply)');
  check(/PAGE: Perkhidmatan e-Filing/.test(last2) && / link "Isi Borang BE"/.test(last2) && /The user is now on the page/.test(last2), '(b) request 2 carries the new page map and autoPrompt');

  // (c) third page: tt:ready auto-continues on borang.html, then user fills IC and asks -> DONE
  await portal.click('#borangbe');
  await portal.waitForURL(/borang\.html$/);
  await portal.bringToFront();
  await until(async () => (await local('mockIndex')).mockIndex >= 3);
  const dC = await ringOn(portal, '#pendapatan');
  check(dC != null && dC <= 4, `(c) tt:ready auto-continues on borang.html: marks on "Pendapatan Bercukai" (diff ${dC} px)`);

  // (d) type a fake IC, then ask; the reply is [DONE]
  await portal.fill('#ic', FAKE_IC);
  await askTyped(portal, sw, origin, Q4);
  await until(async () => (await session()).guide?.done);
  const dD = await ringOn(portal, '#hantar');
  check(dD != null && dD <= 4, `(c) DONE reply points at "Hantar" (diff ${dD} px) and sets done=${(await session()).guide?.done}`);
  check(await portal.evaluate(() => document.getElementById('sent').textContent === ''), '(c) nothing was submitted for the user');
  await portal.goto(origin + '/index.html');
  await sleep(1500); // a page load after DONE must not ask anything
  const afterDone = (await local('mockIndex')).mockIndex;
  check(afterDone === 4, `(c) no chat call after DONE + new page load (calls=${afterDone})`);

  const s = await session();
  const sJson = JSON.stringify(s);
  const lastReq = JSON.stringify((await local('mockLastChat')).mockLastChat);
  check(s.guide.goal === Q1 && s.guide.turns.length === 8 && s.guide.step === null, `(d) session: goal, ${s.guide.turns.length} turns, step ${JSON.stringify(s.guide.step)} (the last reply has no [STEP], so the step is null: Phase 2 D4)`);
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

  // (g) Part 4: AUTO_CAP = 5, lastDoc dedupe, and auth-gate Next -> pause/resume
  await sw.evaluate((s) => chrome.storage.local.set(s), {
    provider: 'mock', mockIndex: 0, mockChatLog: [],
    mockScript: Array.from({ length: 8 }, (_, i) => `[SRC:page][SHOW:Step ${i + 1}] Step ${i + 1}. [POINT:${ids.efiling}] [STEP:${i + 1}/8:Step ${i + 1}]`),
  });
  await askTyped(portal, sw, origin, Q1);
  await until(async () => (await local('mockIndex')).mockIndex >= 1);
  const firstDoc = (await session()).guide?.lastDoc;
  await expectFollow(tabId, origin + '/index.html');
  await sw.evaluate(([t, d, u]) => self.tt.onReady(t, d, u), [tabId, firstDoc, origin + '/index.html']);
  await sleep(300);
  check((await local('mockIndex')).mockIndex === 1, '(g) duplicate tt:ready with same doc is ignored');
  for (let i = 1; i <= 6; i++) {
    await expectFollow(tabId, origin + '/index.html'); // each automatic turn needs its own followed navigation (D3)
    await sw.evaluate(([t, d, u]) => self.tt.onReady(t, d, u), [tabId, `doc-${i}`, origin + `/page-${i}.html`]);
    if (i <= 5) await until(async () => (await local('mockIndex')).mockIndex >= 1 + i);
  }
  await sleep(300);
  check((await local('mockIndex')).mockIndex === 6, `(g) AUTO_CAP stops auto-continue after 5 auto-turns (calls=${(await local('mockIndex')).mockIndex})`);

  // Auth-gate pause: user ask resets autoCount; password input on next nav pauses without calling chat(); clearing it + clicking Next -> resumes
  await askTyped(portal, sw, origin, Q1);
  await until(async () => (await local('mockIndex')).mockIndex >= 7);
  await portal.evaluate(() => {
    const pw = document.createElement('input');
    pw.id = 'pw'; pw.type = 'password';
    document.body.append(pw);
  });
  await expectFollow(tabId, origin + '/index.html');
  await sw.evaluate(([t, d, u]) => self.tt.onReady(t, d, u), [tabId, 'doc-auth', origin + '/page-auth.html']);
  await until(() => portal.evaluate(() => {
    const sr = document.getElementById('__tt_overlay')?.shadowRoot;
    const f = sr?.querySelector('.flow'), b = sr?.querySelector('.bubble');
    return f && !f.hidden && /Waiting for you to sign in/.test(f.textContent) && (!b || b.hidden);
  }));
  check((await local('mockIndex')).mockIndex === 7, '(g) auth gate pauses deterministically without calling chat(); the chip says "Waiting for you to sign in" and no bubble shows (Phase 2 D6)');
  await portal.evaluate(() => document.getElementById('pw')?.remove());
  // Phase 2 D6: no Next button. Leaving the sign-in page to a page with no sign-in resumes the flow with one automatic turn.
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-resume', u), [tabId, origin + '/efiling.html']);
  await until(async () => (await local('mockIndex')).mockIndex >= 8);
  check((await local('mockIndex')).mockIndex === 8, '(g) leaving the sign-in page resumes the flow with one automatic turn');

  // Bug 2 (Phase 2 D4): the step chip stays up after 4.3 s, while the bubble with the reply fades.
  await sleep(4300);
  const stillUp = await portal.evaluate(() => {
    const f = document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.flow');
    return !!f && !f.hidden && f.style.display !== 'none';
  });
  check(!!stillUp, '(g) the flow chip does not fade after 4.3 s while the user fills in the form');
  await sw.evaluate((s) => chrome.storage.local.set(s), {
    provider: 'mock', mockIndex: 0, mockChatLog: [],
    mockScript: [`[SRC:page][SHOW:SPA Next] Continued on SPA route. [POINT:${ids.efiling}] [STEP:1/2:Continue]`],
  });
  await expectFollow(tabId, origin + '/index.html');
  await portal.evaluate(() => history.pushState({}, '', '/spa-step-2'));
  await until(async () => (await local('mockIndex')).mockIndex >= 1, 4000);
  check((await local('mockIndex')).mockIndex === 1, '(g) SPA pushState after a followed pointer triggers tt:ready auto-continue');
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

// Tuntun Phase 2 "step flow" (docs/fix-plan-cut-off.md, Phase 2): the flow chip, steps that move on when the user uses the element,
// the sign-in pause, one sentence for an element pointer, and the pointer labels. Mock ILMU and the fixture pages in tests/fixtures.
// Run from tuntun/: node tests/stepflow.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { prepare, askTyped, overlay, until, sleep } from './_harness/onpage.mjs';
import { reporter } from './_harness/util.mjs';

const { check, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const Q = 'Di mana saya klik?';
const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, {
  extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});

// ---- storage and worker helpers ----
const local = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const session = () => sw.evaluate(() => chrome.storage.session.get(null));
const guideNow = async () => (await session()).guide || null;
const mockIdx = async () => (await local('mockIndex')).mockIndex;
const mockLog = async () => (await local('mockChatLog')).mockChatLog || [];
const lastUser = async () => { const msgs = (await mockLog()).at(-1) || []; return msgs.filter((m) => m.role === 'user').at(-1)?.content || ''; };
const mockTo = (extra) => setLocal({ provider: 'mock', mockIndex: 0, mockChatLog: [], mockTtsLog: [], mockDelayMs: 0, mockChunkMs: 0, mockChunk: 9, mockTtsMs: 250, mockTtsDelayMs: 0, mockScript: [], ...extra });
const fresh = () => sw.evaluate(() => chrome.storage.session.remove(['guide', 'lastAsk', 'cards']));
const tabOf = (u) => sw.evaluate(async (x) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(x))?.id ?? null, u);
const idOf = async (tabId, re) => {
  const map = await sw.evaluate((t) => self.tt.getMap(t), tabId);
  return map.text.split('\n').find((l) => re.test(l))?.split(' ')[0];
};
const idsFor = async (tabId, pairs) => Object.fromEntries(await Promise.all(pairs.map(async ([k, re]) => [k, await idOf(tabId, re)])));
// Stand in for a followed pointer: the worker expects one navigation from `fromUrl` within the TTL.
const expectFollow = (tabId, fromUrl) => sw.evaluate(async ([t, from]) => {
  const { guide } = await chrome.storage.session.get('guide');
  guide.expectNav = { at: Date.now(), ttl: 30000, href: '', fromUrl: from, tabId: t };
  await chrome.storage.session.set({ guide });
}, [tabId, fromUrl]);
// A reply that points at the given page-map id, with a view, a short SHOW line and one spoken sentence.
const reply = (id, { step = '', show = 'Klik ini', say = 'Klik pautan ini.', view = 'label' } = {}) =>
  `[SRC:page][VIEW:${view}][SHOW:${show}] ${say}${step ? ` [STEP:${step}]` : ''} [POINT:${id}]`;
const NOPOINT = '[SRC:page][VIEW:label][SHOW:Bagus.] Teruskan. [POINT:none]';
// Everything the chip shows, read from the page's shadow root.
const chip = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay')?.shadowRoot;
  const f = sr?.querySelector('.flow');
  if (!f) return null;
  const r = f.getBoundingClientRect(), d = sr.querySelector('.dockzone').getBoundingClientRect();
  return { shown: !f.hidden && f.style.display !== 'none' && r.width > 0, text: sr.querySelector('.flow-text').textContent, aria: sr.querySelector('.flow-x').getAttribute('aria-label'), left: r.left, top: r.top, right: r.right, bottom: r.bottom, dockBottom: d.bottom };
});
const shownChip = (page, ms = 6000) => until(async () => { const c = await chip(page); return c?.shown ? c : null; }, ms);
const clickInOverlay = (page, sel) => page.evaluate((s) => document.getElementById('__tt_overlay').shadowRoot.querySelector(s).click(), sel);
const overlaps = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
const bubbleText = async (page) => (await overlay(page))?.bubble?.text ?? null;
const waitBubble = (page, text, ms = 8000) => until(async () => (await overlay(page))?.bubble?.text === text, ms);
const ttSpeech = async () => (await local('mockTtsLog')).mockTtsLog || [];
const loadPage = async (page, file) => {
  await page.goto(`${origin}/${file}`);
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
};
// A fresh flow on a fixture page: reset the session, script the replies, load the page and ask once.
async function startOn(page, file, script, q = Q) {
  await fresh();
  await mockTo({ mockScript: script });
  await loadPage(page, file);
  await page.bringToFront();
  await askTyped(page, sw, origin, q);
  return until(async () => (await mockIdx()) >= 1, 8000);
}

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });

  // Page-map ids of the fixtures, read once each page is loaded.
  await loadPage(portal, 'flow-start.html');
  const S = await idsFor(await tabOf(`${origin}/flow-start.html`), [
    ['login', / link "Log masuk MyTax"/], ['next', / link "Bayaran"/], ['tab', / link "Buka laman baharu"/],
    ['btn', / button "Semak"/], ['btn2', / button "Simpan draf"/], ['yuran', / text "Yuran RM 10/], ['heading', / heading2 "Pilihan perkhidmatan"/],
  ]);
  await loadPage(portal, 'flow-form.html');
  const F = await idsFor(await tabOf(`${origin}/flow-form.html`), [
    ['jenis', / combobox "Jenis pengenalan"/], ['nama', / textbox "Nama penuh"/], ['setuju', / checkbox "Saya setuju"/],
    ['negeri', / combobox "Negeri"/], ['rerender', / button "Kemas kini"/], ['fcari', / textbox "Carian"/], ['fbtn', / button "Seterusnya"/],
  ]);
  check(Object.values(S).every(Boolean) && Object.values(F).every(Boolean), `ids on the fixtures: ${JSON.stringify({ S, F })}`);
  await loadPage(portal, 'flow-start.html');
  await portal.bringToFront();

  // ---- T4: a reload brings the chip back, and starts no turn ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/2:Log masuk MyTax' })]);
  await shownChip(portal);
  await portal.reload();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const c4 = await shownChip(portal);
  await sleep(800);
  check(!!c4 && /Step 1 of 2/.test(c4.text) && (await mockIdx()) === 1, `T4 reload restores the chip ("${c4?.text}") and starts no turn (calls ${await mockIdx()})`);

  // ---- T49: an element pointer with no [STEP] starts a flow; the chip reads "Click this · <name>" ----
  await startOn(portal, 'flow-start.html', [reply(S.login)]);
  const c49 = await shownChip(portal);
  check(!!c49 && c49.text === 'Click this · Log masuk MyTax', `T49 a pointer with no [STEP] starts the flow; chip "${c49?.text}"`);

  // ---- T50: a pointed reply starts the flow; one reply with no POINT keeps it; a second one ends it, and the card stays ----
  await startOn(portal, 'flow-start.html', [
    `[SRC:page][VIEW:card][SHOW:Dokumen][SHOW:MyKad] Sediakan MyKad. [POINT:${S.login}]`,
    '[SRC:page][VIEW:highlight][SHOW:Ya] Ya. [POINT:none]',
    '[SRC:page][VIEW:highlight][SHOW:Ya] Ya lagi. [POINT:none]',
  ]);
  await shownChip(portal);
  await askTyped(portal, sw, origin, 'Soalan kedua');
  await until(async () => (await mockIdx()) >= 2, 8000);
  await sleep(500);
  const one = { flow: (await guideNow())?.flow, done: (await guideNow())?.done, chip: (await chip(portal))?.shown };
  await askTyped(portal, sw, origin, 'Soalan ketiga');
  await until(async () => (await guideNow())?.done === true, 8000);
  await sleep(500);
  const two = { done: (await guideNow())?.done, chip: (await chip(portal))?.shown, card: !!(await overlay(portal))?.card };
  check(one.flow === true && one.chip && two.done === true && !two.chip && two.card,
    `T50 one reply with no POINT keeps the flow (flow ${one.flow}, chip ${one.chip}); a second ends it (done ${two.done}, chip ${two.chip}, card kept ${two.card})`);

  // ---- T7: a change on the pointed select sends one step-done; the field value is not sent ----
  await startOn(portal, 'flow-form.html', [reply(F.jenis, { step: '1/2:Pilih jenis pengenalan' }), NOPOINT]);
  await portal.selectOption('#jenis', 'Pasport');
  await until(async () => (await mockIdx()) >= 2, 6000);
  await sleep(500);
  const p7 = await lastUser();
  check((await mockIdx()) === 2 && /Pilih jenis pengenalan/.test(p7) && !/Pasport/.test(p7), `T7 a change on the pointed select sends one step-done with the step text and no value (calls ${await mockIdx()})`);

  // ---- T16: a button click with no navigation sends one step-done, 1.5 s later ----
  await startOn(portal, 'flow-start.html', [reply(S.btn, { step: '1/2:Tekan Semak' }), NOPOINT]);
  await shownChip(portal);
  await portal.click('#btn');
  await sleep(700);
  const early16 = await mockIdx();
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(1500);
  check(early16 === 1 && (await mockIdx()) === 2 && /I just did this step: Tekan Semak/.test(await lastUser()), `T16 a button click with no navigation sends one step-done after 1.5 s (calls ${await mockIdx()})`);

  // ---- T17: a text field: a change sends one step-done; Enter sends one step-done ----
  await startOn(portal, 'flow-form.html', [reply(F.nama, { step: '1/2:Isi nama penuh' }), NOPOINT, reply(F.nama, { step: '2/2:Isi nama semula' }), NOPOINT]);
  await portal.fill('#nama', 'Ali Bin Abu');
  await portal.keyboard.press('Tab');
  await until(async () => (await mockIdx()) >= 2, 4000);
  const p17a = await lastUser();
  check((await mockIdx()) === 2 && /Isi nama penuh/.test(p17a) && !/Ali Bin Abu/.test(p17a), 'T17 a text field change sends one step-done, and the typed value is not sent');
  await askTyped(portal, sw, origin, 'Soalan kedua');
  await until(async () => (await mockIdx()) >= 3, 8000);
  await portal.click('#nama');
  await portal.keyboard.type('Siti');
  await portal.keyboard.press('Enter');
  await until(async () => (await mockIdx()) >= 4, 5000);
  await sleep(2000);
  check((await mockIdx()) === 4 && /Isi nama semula/.test(await lastUser()), `T17 Enter in a text field sends one step-done after 1.5 s (calls ${await mockIdx()})`);

  // ---- T18: a checkbox change sends one step-done ----
  await startOn(portal, 'flow-form.html', [reply(F.setuju, { step: '1/1:Tanda setuju' }), NOPOINT]);
  await portal.check('#setuju');
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(2000);
  check((await mockIdx()) === 2 && /Tanda setuju/.test(await lastUser()), 'T18 a checkbox change sends one step-done');

  // ---- T21: UI in Malay: the chip, its label and the ✕ label ----
  await setLocal({ lang: 'ms' });
  await startOn(portal, 'flow-start.html', [reply(S.login)]);
  const c21 = await shownChip(portal);
  check(!!c21 && c21.text === 'Klik sini · Log masuk MyTax' && c21.aria === 'Berhenti bimbing', `T21 lang ms: chip "${c21?.text}", stop label "${c21?.aria}"`);
  await setLocal({ lang: 'en' });

  // ---- T23: a click on the pointed button 25 s after the reply (the marks have gone by then) still counts ----
  await startOn(portal, 'flow-start.html', [reply(S.btn2, { step: '1/2:Simpan draf' }), NOPOINT]);
  await sleep(25000);
  check(!(await overlay(portal))?.marks, 'T23 (setup) the marks are gone after 25 s');
  await portal.click('#btn2');
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(1500);
  check((await mockIdx()) === 2, 'T23 a click on the pointed button 25 s after the reply counts as followed: one step-done');

  // ---- T24: a click on another button (not the step), then a navigation: one automatic turn, no step-done ----
  await startOn(portal, 'flow-form.html', [reply(F.jenis, { step: '1/2:Pilih jenis' }), NOPOINT, '[SRC:page][VIEW:label][SHOW:Akhir.] Halaman seterusnya. [POINT:none]']);
  await portal.click('#rerender');
  await sleep(1200);
  check((await mockIdx()) === 1, 'T24 (setup) a click on another button sent no step-done');
  await portal.goto(`${origin}/flow-after.html`);
  await until(async () => (await mockIdx()) >= 2, 8000);
  await sleep(500);
  check((await mockIdx()) === 2 && /The user is now on the page/.test(await lastUser()), `T24 a navigation after another button runs one automatic turn (calls ${await mockIdx()})`);

  // ---- T26: Esc keeps the step target: a click after Esc, with no navigation, sends one step-done ----
  await startOn(portal, 'flow-start.html', [reply(S.btn2, { step: '1/2:Simpan draf' }), NOPOINT]);
  await portal.keyboard.press('Escape');
  await sleep(300);
  await portal.click('#btn2');
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(1500);
  check((await mockIdx()) === 2, `T26 after Esc, a click on the step button sends exactly one step-done (calls ${await mockIdx()})`);

  // ---- T27: chip placement: left edge, under the dock; it never overlaps the bubble; it hides under the marks ----
  await startOn(portal, 'flow-start.html', [reply(S.login)]);
  const c27 = await shownChip(portal);
  const o27 = await overlay(portal);
  const toBox = (b) => ({ l: b.l, t: b.t, r: b.r, b: b.b });
  const chipBox = c27 && { l: c27.left, t: c27.top, r: c27.right, b: c27.bottom };
  const bubbleHit = !!(o27?.bubble && chipBox && c27.shown && overlaps(toBox(o27.bubble), chipBox));
  const marksHit = !!(o27?.marks && chipBox && overlaps(toBox(o27.marks), chipBox));
  check(!!c27 && c27.left === 0 && c27.top >= c27.dockBottom && !bubbleHit && (!marksHit || !c27.shown),
    `T27 chip at left ${c27?.left}, top ${c27?.top} (dock bottom ${c27?.dockBottom}); bubble overlap ${bubbleHit}; under the marks ${marksHit} with chip shown ${c27?.shown}`);

  // ---- T8: a followed link to a sign-in page: no bubble, no voice, the chip waits; leaving that page runs one automatic turn ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/2:Log masuk MyTax' }), reply(S.next, { say: 'Bayaran sekarang.' })]);
  await portal.click('#login');
  await portal.waitForURL(/flow-auth\.html/);
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const waiting8 = await until(async () => { const c = await chip(portal); return c?.shown && /Waiting for you to sign in/.test(c.text) ? c : null; }, 8000);
  await sleep(1500);
  const bubble8 = await bubbleText(portal);
  const calls8 = await mockIdx();
  check(!!waiting8 && bubble8 === null && calls8 === 1, `T8 a followed link to a sign-in page: the chip waits, no bubble, no model call (chip ${!!waiting8}, bubble ${bubble8}, calls ${calls8})`);
  await portal.goto(`${origin}/flow-after.html`);
  await until(async () => (await mockIdx()) >= 2, 8000);
  await sleep(500);
  check((await mockIdx()) === 2 && /The user is now on the page/.test(await lastUser()), `T8 leaving the sign-in page runs one automatic turn (calls ${await mockIdx()})`);

  // ---- T28: a typed question on the sign-in page gets a reply; an automatic turn there calls no model ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/2:Log masuk MyTax' }), reply(S.next, { say: 'Log masuk sendiri, ya.' })]);
  await loadPage(portal, 'flow-auth.html');
  await askTyped(portal, sw, origin, 'Saya lupa kata laluan');
  await until(async () => (await mockIdx()) >= 2, 8000);
  const reply28 = await until(async () => !!(await bubbleText(portal)), 8000);
  const authTab = await tabOf(`${origin}/flow-auth.html`);
  await expectFollow(authTab, `${origin}/flow-start.html`);
  await sw.evaluate(([t, u]) => self.tt.onReady(t, 'doc-auth-28', u), [authTab, `${origin}/flow-auth.html`]);
  await sleep(2000);
  check(!!reply28 && (await mockIdx()) === 2, `T28 a typed question on the sign-in page gets a reply; an automatic turn there calls no model (calls ${await mockIdx()})`);

  // ---- T29: the step bubble fades 4 s after speech ends; the chip stays ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/2:Log masuk MyTax' })]);
  await waitBubble(portal, 'Click this', 8000);
  await sleep(3500);
  const at35 = await bubbleText(portal);
  await sleep(1500);
  const at50 = await bubbleText(portal);
  const chipLate = await shownChip(portal, 10000);
  check(at35 === 'Click this' && at50 === null && !!chipLate, `T29 bubble up at 3.5 s (${at35 === 'Click this'}), gone by 5 s (${at50 === null}); chip still shown (${!!chipLate})`);

  // ---- T30: an element pointer with [VIEW:card]: the label bubble and the card both show, clear of the marks ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { view: 'card', show: 'Dokumen', say: 'Sediakan MyKad anda.' })]);
  await waitBubble(portal, 'Click this', 8000);
  const o30 = await overlay(portal);
  check(!!o30?.bubble && !!o30.card && !(o30.marks && overlaps(toBox(o30.bubble), toBox(o30.marks))), `T30 [VIEW:card] on an element: label "Click this" beside the marks, and the card shown (card ${!!o30?.card})`);

  // ---- T31: a link: "Click this" (en) and "Klik sini" (ms) ----
  await startOn(portal, 'flow-start.html', [reply(S.login), reply(S.login)]);
  await waitBubble(portal, 'Click this', 8000);
  await setLocal({ lang: 'ms' });
  await askTyped(portal, sw, origin, 'Soalan ms');
  const t31ms = await waitBubble(portal, 'Klik sini', 8000);
  await setLocal({ lang: 'en' });
  check(!!t31ms, 'T31 a link: "Click this" (en) and "Klik sini" (ms)');

  // ---- T32-T34: text input, select, checkbox labels, in en and ms ----
  const labelCase = async (id, en, ms, name) => {
    await startOn(portal, 'flow-form.html', [reply(id), reply(id)]);
    const okEn = await waitBubble(portal, en, 8000);
    await setLocal({ lang: 'ms' });
    await askTyped(portal, sw, origin, 'Soalan ms');
    const okMs = await waitBubble(portal, ms, 8000);
    await setLocal({ lang: 'en' });
    check(!!okEn && !!okMs, `${name}: "${en}" (en) and "${ms}" (ms)`);
  };
  await labelCase(F.nama, 'Type here', 'Taip di sini', 'T32 a text input');
  await labelCase(F.jenis, 'Choose here', 'Pilih di sini', 'T33 a select');
  await labelCase(F.setuju, 'Tick this', 'Tanda ini', 'T34 a checkbox');

  // ---- T35: any other pointer: "Look here" (en) and "Lihat sini" (ms) ----
  await startOn(portal, 'flow-start.html', [reply(S.heading), reply(S.heading)]);
  const t35en = await waitBubble(portal, 'Look here', 8000);
  await setLocal({ lang: 'ms' });
  await askTyped(portal, sw, origin, 'Soalan ms');
  const t35ms = await waitBubble(portal, 'Lihat sini', 8000);
  await setLocal({ lang: 'en' });
  check(!!t35en && !!t35ms, 'T35 any other pointer: "Look here" (en) and "Lihat sini" (ms)');

  // ---- T36: an element pointer whose reply holds a fact: the card has the fact and its source; the bubble shows the label ----
  await startOn(portal, 'flow-start.html', [`[SRC:page][VIEW:label][SHOW:RM 10] Yuran RM 10 untuk salinan pertama. [POINT:${S.login}]`]);
  await waitBubble(portal, 'Click this', 8000);
  const o36 = await overlay(portal);
  check(!!o36?.card && /RM 10/.test(o36.card.title || '') && !!o36.card.src && !!o36.bubble, `T36 a fact in an element reply: card "${o36?.card?.title}" with source "${o36?.card?.src}", bubble "${o36?.bubble?.text}"`);

  // ---- T51: a step alone makes no card (B1, owner 2026-12-07); the flow chip shows the step ----
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/2:Buka MyTax', show: 'Klik ini' })]);
  await waitBubble(portal, 'Click this', 8000);
  const o51 = await overlay(portal);
  const c51 = await shownChip(portal);
  check(!o51?.card && /Step 1 of 2/.test(c51?.text || '') && /Buka MyTax/.test(c51?.text || ''), `T51 a step with a one-line SHOW makes no card (card ${JSON.stringify(o51?.card)}); chip "${c51?.text}"`);

  // ---- T10: an element label has no source line; a fact on a text line keeps its source line ----
  await startOn(portal, 'flow-start.html', [reply(S.login), `[SRC:page][VIEW:label][SHOW:Yuran RM 10] Yuran RM 10 untuk salinan pertama. [POINT:${S.yuran}]`]);
  await waitBubble(portal, 'Click this', 8000);
  const noSource = !(await overlay(portal))?.bubble?.src;
  await askTyped(portal, sw, origin, 'Soalan kedua');
  const o10 = await until(async () => { const o = await overlay(portal); return o?.bubble?.src ? o : null; }, 8000);
  check(noSource && !!o10 && /Halaman ini|This page/.test(o10.bubble.src), `T10 an element label has no source line (${noSource}); a text-line fact keeps its source "${o10?.bubble?.src}"`);

  // ---- T12: an element reply speaks one sentence, and "No." does not end it ----
  await startOn(portal, 'flow-start.html', [`[SRC:page][VIEW:label][SHOW:Isi ruang.] Isi No. Pengenalan anda. Ayat kedua di sini. Ayat ketiga. [POINT:${S.login}]`]);
  await until(async () => (await ttSpeech()).length > 0, 8000);
  const spoken12 = (await ttSpeech()).at(-1);
  check(spoken12 === 'Isi No. Pengenalan anda.', `T12 an element reply speaks only its first sentence, keeping "No. Pengenalan" whole: "${spoken12}"`);

  // ---- T37: a button in a same-host frame: its step-done counts once ----
  await startOn(portal, 'flow-form.html', [reply(F.fbtn, { step: '1/1:Tekan Seterusnya' }), NOPOINT]);
  await portal.frameLocator('#fr').locator('#fbtn').click();
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(1500);
  check((await mockIdx()) === 2 && /Tekan Seterusnya/.test(await lastUser()), `T37 a step button in a same-host frame sends one step-done (calls ${await mockIdx()})`);

  // ---- T38: a pointed link that opens a new tab: no step-done; the new tab takes the flow and runs one automatic turn ----
  await startOn(portal, 'flow-start.html', [reply(S.tab, { step: '1/2:Buka laman baharu' }), NOPOINT]);
  const [newPage] = await Promise.all([context.waitForEvent('page'), portal.click('#tab')]);
  await newPage.waitForLoadState();
  const newTab = await tabOf(`${origin}/flow-after.html`);
  const moved = await until(async () => (await guideNow())?.tabId === newTab, 8000);
  await until(async () => (await mockIdx()) >= 2, 8000);
  await sleep(1500);
  const prompt38 = await lastUser();
  check(!!moved && (await mockIdx()) === 2 && /The user is now on the page/.test(prompt38) && !/I just did this step/.test(prompt38),
    `T38 a link that opens a new tab: the flow moves to the new tab and one automatic turn runs, with no step-done (calls ${await mockIdx()})`);
  await newPage.close();

  // ---- T39: a hash route change counts as a navigation; a plain hash does not ----
  await startOn(portal, 'flow-start.html', [reply(S.login), reply(S.next, { say: 'Halaman satu.' })]);
  await portal.goto(`${origin}/flow-start.html#/a`);
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  await expectFollow(await tabOf(`${origin}/flow-start.html`), `${origin}/flow-start.html#/a`);
  await portal.evaluate(() => { location.hash = '#/b'; });
  await until(async () => (await mockIdx()) >= 2, 6000);
  const routeRan = (await mockIdx()) === 2;
  await loadPage(portal, 'flow-start.html');
  const before = await mockIdx();
  await expectFollow(await tabOf(`${origin}/flow-start.html`), `${origin}/flow-start.html`);
  await portal.evaluate(() => { location.hash = '#seksyen'; });
  await sleep(2000);
  check(routeRan && (await mockIdx()) === before, `T39 a hash route (#/a to #/b) runs one automatic turn; a plain hash runs none (route ${routeRan}, plain hash calls ${(await mockIdx()) - before})`);

  // ---- T40: a click on a listbox option of the pointed combobox counts as done, within 300 ms ----
  await startOn(portal, 'flow-form.html', [reply(F.negeri, { step: '1/2:Pilih negeri' }), NOPOINT]);
  await portal.click('#opt-johor');
  await until(async () => (await mockIdx()) >= 2, 2000);
  check((await mockIdx()) === 2 && /Pilih negeri/.test(await lastUser()), 'T40 a click on a listbox option of the pointed combobox sends one step-done');

  // ---- T41: a re-rendered step button is found once more, and its click counts once ----
  await startOn(portal, 'flow-form.html', [reply(F.rerender, { step: '1/2:Tekan Kemas kini' }), NOPOINT]);
  await portal.evaluate(() => { const b = document.getElementById('rerender'); b.replaceWith(b.cloneNode(true)); });
  await portal.click('#rerender');
  await until(async () => (await mockIdx()) >= 2, 4000);
  await sleep(1500);
  check((await mockIdx()) === 2 && /Tekan Kemas kini/.test(await lastUser()), `T41 a re-rendered step button counts once (calls ${await mockIdx()})`);

  // ---- T42: Enter in a field that submits to a new page: no step-done; one automatic turn on the new page ----
  await startOn(portal, 'flow-form.html', [reply(F.fcari, { step: '1/2:Taip carian' }), NOPOINT]);
  await portal.click('#fcari');
  await portal.keyboard.type('bayar');
  await portal.keyboard.press('Enter');
  await portal.waitForURL(/flow-after\.html/);
  await until(async () => (await mockIdx()) >= 2, 8000);
  await sleep(1500);
  const prompt42 = await lastUser();
  check((await mockIdx()) === 2 && /The user is now on the page/.test(prompt42) && !/I just did this step/.test(prompt42), `T42 Enter that submits to a new page sends no step-done; one automatic turn (calls ${await mockIdx()})`);

  // ---- T43: Malay UI with English replies: the Malay chip frame, the English step text, the Malay ✕ label ----
  await setLocal({ lang: 'ms' });
  await startOn(portal, 'flow-start.html', [reply(S.login, { step: '1/3:Open MyTax' })]);
  const c43 = await shownChip(portal);
  check(!!c43 && c43.text === 'Langkah 1 daripada 3 · Open MyTax' && c43.aria === 'Berhenti bimbing', `T43 ms UI, en replies: chip "${c43?.text}", stop label "${c43?.aria}"`);
  await setLocal({ lang: 'en' });

  // ---- ✕: ends the flow and drops the chip and the card; a later navigation starts no turn ----
  await startOn(portal, 'flow-start.html', [`[SRC:page][VIEW:card][SHOW:Dokumen][SHOW:MyKad] Sediakan MyKad. [POINT:${S.login}]`]);
  await shownChip(portal);
  await clickInOverlay(portal, '.flow-x');
  await sleep(800);
  const doneX = (await guideNow())?.done === true;
  const chipX = (await chip(portal))?.shown;
  const cardX = !!(await overlay(portal))?.card;
  const callsX = await mockIdx();
  await portal.goto(`${origin}/flow-after.html`);
  await sleep(1500);
  check(doneX && !chipX && !cardX && (await mockIdx()) === callsX, 'T9 the chip ✕ ends the flow, drops the chip and the card; a later navigation starts no turn');

  await fresh();
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

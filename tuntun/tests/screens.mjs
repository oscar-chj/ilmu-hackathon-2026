// Captures every UX state of docs/ux-spec.md (S01-S26) as one PNG each, in tuntun/qa/screens/<id>-<name>.png at 1366x768,
// once in English and once in Malay (lang=ms): the Malay PNGs are <id>-<name>.ms.png next to the English ones.
// Mock ILMU. The states come from the real flows (Alt+T, the offscreen recorder, the proxy-less error paths), except the few listed as
// "injected" in the summary, where the state is sent to the page the way the service worker would send it.
// Also checks, on every page state: text is 16 px or more, and the bubble and card stay off the ring (spec checklist 2 and 9),
// and, on every Malay state, that none of the English strings of the string table is left on screen (checklist 16).
// Run from tuntun/: node tests/screens.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, command, overlay, waitOverlay, hit, askTyped, until, sleep } from './_harness/onpage.mjs';
import '../extension/i18n.js'; // classic script: sets globalThis.TT_I18N (its chrome.* calls only run when asked)

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const outDir = fileURLToPath(new URL('../qa/screens', import.meta.url));
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/^S\d\d-.*\.png$/.test(f)) fs.unlinkSync(path.join(outDir, f)); // no stale PNGs from an older run

const captured = { en: [], ms: [] }, injected = [];
// The real knowledge pack (eval/knowledge/pack.json), cut down the way the proxy's GET /v1/pack does for one agency's site.
const REAL = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../eval/knowledge/pack.json', import.meta.url)), 'utf8'));
const packFor = (site) => {
  const entries = REAL.entries.filter((e) => new URL(e.url).hostname.endsWith(site)).map((e) => ({ id: e.id, task: e.task, url: e.url, fetchedAt: e.fetchedAt, title: e.title, lang: e.lang, facts: e.facts.map((f) => ({ id: f.id, kind: f.kind, text: f.text })) }));
  const ids = new Set(entries.map((e) => e.task));
  return { tasks: REAL.tasks.filter((t) => ids.has(t.id)), entries };
};
const W = 1366, H = 768;

// English fragments of the string table (the parts of each string between its {placeholders}) that differ from the Malay table.
// If one of them is on screen in a Malay state, that state still shows English.
const { STR } = globalThis.TT_I18N;
const SKIP_KEYS = new Set(['ttsLang', 'months', 'setupTestLine']);
const ENGLISH = Object.keys(STR.en).filter((k) => !SKIP_KEYS.has(k) && STR.en[k] !== STR.ms[k])
  .flatMap((k) => STR.en[k].split(/\{\w+\}/).map((s) => s.trim()).filter((s) => s.length >= 4).map((s) => ({ key: k, s })));

// A steady tone for the fake microphone, so the listening meter has something to show.
function tone(file, seconds) {
  const n = 16000 * seconds, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(0.25 * Math.sin((2 * Math.PI * 330 * i) / 16000) * (0.55 + 0.45 * Math.sin(i / 1900)) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
  return file;
}
const toneFile = tone(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-screens-')), 'tone.wav'), 20);

// A server that answers every chat request with 429 and Retry-After: 42, for S25.
const limiter = http.createServer((req, res) => { res.writeHead(429, { 'content-type': 'application/json', 'retry-after': '42' }); res.end('{"error":{"message":"slow down"}}'); });
await new Promise((r) => limiter.listen(0, '127.0.0.1', r));
const limiterUrl = `http://127.0.0.1:${limiter.address().port}/v1`;

const { server, origin } = await serveDir(fixDir);

// ---------------- one full pass, in one language ----------------
async function pass(lang) {
  const MS = lang === 'ms', sfx = MS ? '.ms' : '', tag = MS ? ' (Malay)' : '';
  const pick = (en, ms) => (MS ? ms : en); // copy that differs by language: the questions, the mock replies, what to wait for

  // Everything the user can read in this state: the bubble and card (and tooltip) in the overlay, or the whole page for an extension page.
  const readable = (page) => page.evaluate(() => {
    const sr = document.getElementById('__tt_overlay')?.shadowRoot;
    if (!sr) return document.body.innerText;
    return [...sr.querySelectorAll('.bubble,.card,.tip')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.innerText).join('\n');
  });

  async function shot(page, id, name, { checkText = true, avoidRing = false, injectedNote } = {}) {
    const file = path.join(outDir, `${id}-${name}${sfx}.png`);
    await page.screenshot({ path: file });
    captured[lang].push(`${id}-${name}`);
    if (injectedNote && !MS) injected.push(`${id} ${injectedNote}`);
    if (checkText && (await page.evaluate(() => !!document.getElementById('__tt_overlay')))) {
      const o = await overlay(page);
      check(o.fonts.every((f) => f >= 16), `${id}${tag}: all overlay text is 16 px or more (${[...new Set(o.fonts)]})`);
      if (avoidRing && o.ring) {
        const pad = { l: o.ring.l - 8, t: o.ring.t - 8, r: o.ring.r + 8, b: o.ring.b + 8 };
        check((!o.bubble || !hit(o.bubble, pad)) && (!o.card || !hit(o.card, pad)), `${id}${tag}: the bubble and the card stay off the ring`);
      }
    }
    if (MS) { // checklist 16: no English left on a Malay state
      const text = await readable(page);
      const left = ENGLISH.filter((e) => text.includes(e.s));
      check(left.length === 0, `${id}.ms ${name}: no English string of the string table is on screen${left.length ? ` (${left.map((e) => `${e.key}: "${e.s}"`).join('; ')})` : ''}`);
    }
    return file;
  }

  // ---------------- the portal page states ----------------
  {
    const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${toneFile}`] });
    const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
    try {
      // S01 needs the hint, so the "shown once" flag is not set here; every other state sets it first.
      await sw.evaluate((l) => chrome.storage.local.set({ ttTest: true, provider: 'mock', lang: l }), lang);
      const page = context.pages()[0] || (await context.newPage());
      await page.setViewportSize({ width: W, height: H });
      await page.goto(origin + '/index.html');
      await page.bringToFront();
      await waitOverlay(page, (o) => o.bubble?.kind === 'text' && /Alt/.test(o.bubble.all), 5000);
      await sleep(500); // the buddy fades in over 400 ms
      await shot(page, 'S01', 'buddy-first-appear');
      await sleep(5500); // the hint goes by itself
      check((await overlay(page)).bubble === null, `S01${tag}: the hint fades after 5 s`);

      const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
      const send = (m) => sw.evaluate(([id, msg]) => chrome.tabs.sendMessage(id, msg, { frameId: 0 }), [tabId, m]);
      const idOf = async (re) => (await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId))).text.split('\n').find((l) => re.test(l)).split(' ')[0];
      const clean = async () => { await sw.evaluate(() => self.tt.reset()); await send({ type: 'tt:clear' }); await page.keyboard.press('Escape'); await sleep(450); };
      const reply = (text) => setLocal({ provider: 'mock', mockIndex: 0, mockChatLog: [], mockDelayMs: 0, mockTtsDelayMs: 0, mockScript: [text], voiceOn: true, captionsOn: false });
      const answered = (pickFn = (o) => o.ring && o.bubble?.kind === 'text') => waitOverlay(page, pickFn, 10000);
      const settle = () => sleep(500); // the ring scales in for 300 ms
      const goTo = async (name) => { // a fresh page; no guide session, so the new page starts no automatic turn
        await sw.evaluate(() => self.tt.reset());
        await page.goto(`${origin}/${name}`);
        await page.bringToFront();
        await sleep(800);
      };
      let efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      const POINT = () => `[POINT:${efiling}]`;
      const SIMPLE = () => pick(`[SHOW:This one.] This is the e-Filing link. ${POINT()}`, `[SHOW:Yang ini.] Ini pautan e-Filing. ${POINT()}`);
      const QEF = pick('Where is e-Filing?', 'Mana e-Filing?');

      // S02: the buddy follows the pointer
      await page.mouse.move(520, 380, { steps: 4 });
      await sleep(700);
      await shot(page, 'S02', 'buddy-follow');

      // S04: listening, the meter moving with a steady tone
      await command(sw, origin);
      await waitOverlay(page, (o) => o.bubble?.kind === 'listening', 3000);
      await waitOverlay(page, (o) => o.bubble?.bars?.[2] > 18, 8000); // the tone swells and fades: shoot it loud
      await shot(page, 'S04', 'listening');
      await page.keyboard.press('Escape');
      await sleep(500);

      // S05: thinking, with what was heard
      await reply(SIMPLE());
      await setLocal({ mockDelayMs: 3500 });
      await askTyped(page, sw, origin, pick('Where do I start with e-Filing?', 'Di mana saya mulakan e-Filing?'));
      await waitOverlay(page, (o) => o.bubble?.kind === 'thinking', 3000);
      await sleep(600);
      await shot(page, 'S05', 'thinking');

      // S06: looking at the page (the slow-read status, sent as the worker sends it)
      await answered();
      await clean();
      await send({ type: 'tt:status', kind: 'looking', which: 'page' });
      await waitOverlay(page, (o) => o.bubble?.kind === 'looking', 2000);
      await sleep(500);
      await shot(page, 'S06', 'looking-page', { injectedNote: 'looking-page: the status message is sent directly (it only occurs when reading the page takes over 150 ms)' });
      await clean();

      // S07: checking official pages, from the real flow: the knowledge pack (real data) takes 2.5 s to load, so the worker shows the status
      await reply(SIMPLE());
      await setLocal({ mockPack: packFor('imi.gov.my'), mockPackDelayMs: 2500 });
      await askTyped(page, sw, origin, pick('How much is a passport?', 'Berapa harga pasport?'));
      await waitOverlay(page, (o) => /Checking official pages|Menyemak laman rasmi/.test(o.bubble?.all || ''), 4000);
      await sleep(500);
      await shot(page, 'S07', 'looking-sources');
      await setLocal({ mockPackDelayMs: 0 });
      await answered();
      await clean();

      // S14: a new page in a guided task
      await send({ type: 'tt:status', kind: 'looking', which: 'newpage' });
      await sleep(500);
      await shot(page, 'S14', 'page-changed', { injectedNote: 'page-changed: the status message is sent directly (the automatic turn sends it after navigation, covered by guide.test)' });
      await clean();

      // S08: in flight; S09: landed; S10: the bubble has faded, the ring stays
      await reply(SIMPLE());
      await page.mouse.move(300, 560, { steps: 3 });
      await sleep(700);
      await askTyped(page, sw, origin, pick('Where is e-Filing?', 'Di mana e-Filing?'));
      let mid = null;
      for (let i = 0; i < 400 && !mid; i++) { // the first frames where the buddy has left the pointer and not yet arrived
        const o = await overlay(page);
        const b = o?.buddy.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
        if (o?.bubble?.kind === 'text' && b && !o.ring && Math.hypot(+b[1] + 13 - 322, +b[2] + 1 - 582) > 120) mid = o;
        else await sleep(8);
      }
      await shot(page, 'S08', 'flying', { checkText: true });
      check(!!mid, `S08${tag}: captured with the buddy in the air and the answer already showing`);
      await answered();
      await settle();
      await shot(page, 'S09', 'landed-ring', { avoidRing: true });
      const faded = await until(async () => { const o = await overlay(page); return o.ring && !o.bubble ? o : null; }, 12000);
      await sleep(300);
      check(!!faded, `S10${tag}: the bubble faded and the ring stayed`);
      await shot(page, 'S10', 'reply-faded');
      await clean();

      // S11: voice unavailable, the bubble shows the spoken text
      await reply(pick(`[SHOW:This one.] This is the e-Filing link, and it opens the sign-in page. ${POINT()}`, `[SHOW:Yang ini.] Pautan e-Filing ini membawa anda ke halaman log masuk. ${POINT()}`));
      await askTyped(page, sw, origin, pick('Show me the link', 'Tunjukkan pautan itu'));
      await answered();
      await send({ type: 'tt:audio-failed' });
      await waitOverlay(page, (o) => /Voice unavailable|Suara tidak tersedia/.test(o.bubble?.small || ''), 2000);
      await settle();
      await shot(page, 'S11', 'reply-speak-text', { avoidRing: true });
      await clean();

      // S12: a card with documents and a source, on an immigration page with a "collect your passport" link.
      // Real data: the facts, the source URL and its date come from the real knowledge pack (ppt.document.collect-adult, imi-myonline-pasport).
      await goTo('pasport.html');
      await setLocal({ mockPack: packFor('imi.gov.my') });
      const kutip = await idOf(/ link "Kutipan Pasport"/);
      await reply(pick(
        `[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA|2026-12-03][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your current passport][SHOW:The printed payment receipt] You collect your passport yourself, so please bring these three things. [POINT:${kutip}]`,
        `[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA|2026-12-03][SHOW:Apa yang perlu dibawa][SHOW:MyKad anda][SHOW:Pasport lama anda][SHOW:Resit bayaran yang telah dicetak] Anda mengambil pasport sendiri, jadi sila bawa tiga perkara ini. [POINT:${kutip}]`));
      await askTyped(page, sw, origin, pick('What do I bring to collect my passport?', 'Apa yang perlu saya bawa untuk mengambil pasport?'));
      await answered((o) => o.ring && o.card);
      await settle();
      const s12 = await overlay(page);
      check((MS ? /^Sumber: MyOnline Pasport · 3 Dis 2026$/ : /^Source: MyOnline Pasport · 3 Dec 2026$/).test(s12.card.src) && s12.card.items.length === 3, `S12${tag}: the card names the real source by its title, not its address, and its fetch date (${s12.card.src})`);
      await shot(page, 'S12', 'source-card', { avoidRing: true });
      await setLocal({ mockPack: null });
      await clean();

      // S13: a card with steps (back on the e-Filing portal)
      await goTo('index.html');
      efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      await reply(pick(
        `[SHOW:Your steps][SHOW:Open e-Filing][SHOW:Pick Form BE][SHOW:Fill in your income][SHOW:Check and send][SRC:page] Now pick the form. ${POINT()} [STEP:2/4:Pick Form BE]`,
        `[SHOW:Langkah anda][SHOW:Buka e-Filing][SHOW:Pilih Borang BE][SHOW:Isi pendapatan anda][SHOW:Semak dan hantar][SRC:page] Sekarang pilih borangnya. ${POINT()} [STEP:2/4:Pilih Borang BE]`));
      await askTyped(page, sw, origin, pick('What are the steps?', 'Apakah langkah-langkahnya?'));
      await answered((o) => o.ring && o.card);
      await settle();
      await shot(page, 'S13', 'multi-step', { avoidRing: true });
      await clean();

      // S15: not found. Nothing in the page or the pack answers, so Tuntun says so and rings the page's own help link.
      await setLocal({ mockPack: packFor('hasil.gov.my') });
      await reply('[NOSRC]');
      await askTyped(page, sw, origin, pick('How much tax refund will I get?', 'Berapa bayaran balik cukai saya?'));
      await answered((o) => o.ring && /couldn't find|tidak jumpa/.test(o.bubble?.text || ''));
      await settle();
      await shot(page, 'S15', 'not-found', { avoidRing: true });
      await clean();

      // S16: the floating button with its tooltip
      await page.hover('.fab');
      await sleep(500);
      await shot(page, 'S16', 'floating-button');
      await page.mouse.move(900, 300);

      // S20: no speech; S24: network error (a real failed request); S25: rate limit (a real 429 with Retry-After: 42)
      await send({ type: 'tt:error', kind: 'nospeech' });
      await waitOverlay(page, (o) => /didn't hear|tidak dengar/.test(o.bubble?.text || ''), 2000);
      await sleep(500);
      await shot(page, 'S20', 'no-speech', { injectedNote: 'no-speech: sent directly (voice.test reaches it through 8 s of silence)' });
      await clean();
      await setLocal({ provider: 'openai-compatible', baseUrl: 'http://127.0.0.1:1/v1', chatModel: '', sttModel: '', ttsModel: '', voice: '' });
      await askTyped(page, sw, origin, QEF);
      await waitOverlay(page, (o) => o.bubble?.err, 6000);
      await sleep(500);
      await shot(page, 'S24', 'network-error');
      await clean();
      await setLocal({ baseUrl: limiterUrl });
      await askTyped(page, sw, origin, QEF);
      await waitOverlay(page, (o) => /Too many questions|Terlalu banyak soalan/.test(o.bubble?.text || ''), 6000);
      await sleep(2200);
      const lim = await overlay(page);
      check(/^(Try again in|Cuba lagi dalam) 4\d (seconds|saat)$/.test(lim.bubble?.sub || ''), `S25${tag}: the bubble counts down from the Retry-After header (${lim.bubble?.sub})`);
      await shot(page, 'S25', 'rate-limited');
      await page.keyboard.press('Escape');
      await clean();
      await setLocal({ provider: 'mock' });

      // S15 again, on a page with no help link: the card carries the agency's help page from the pack
      await goTo('kosong.html');
      await reply('[NOSRC]');
      await askTyped(page, sw, origin, pick('How much tax refund will I get?', 'Berapa bayaran balik cukai saya?'));
      await answered((o) => o.card && /couldn't find|tidak jumpa/.test(o.bubble?.text || ''));
      await settle();
      const nf = await overlay(page);
      check(/Here is .* help\.$|Ini bantuan .*\.$/.test(nf.bubble.text) && !nf.ring, `S15${tag}: with no ring the bubble says what the card is (${nf.bubble.text})`);
      check(Math.abs(nf.card.l - 24) <= 1 && Math.abs(nf.card.b - (H - 24)) <= 1, `S15${tag}: the card docks bottom-left, off the page heading (left ${Math.round(nf.card.l)}, bottom gap ${Math.round(H - nf.card.b)})`);
      await shot(page, 'S15', 'not-found-card');
      await setLocal({ mockPack: null });
      await clean();

      // S17: explain selected text (on the payment page, which has a paragraph worth selecting: the daily transaction limit)
      await goTo('bayaran.html');
      await reply(pick('[SHOW:Daily limit.] Individuals can pay up to RM5,000 a day.', '[SHOW:Had harian.] Individu boleh membayar sehingga RM5,000 sehari.'));
      await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('limit')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
      await send({ type: 'tt:explain' });
      await answered();
      await settle();
      await shot(page, 'S17', 'context-explain', { avoidRing: true, injectedNote: 'context-explain: the menu click is replaced by the message the menu handler sends (Playwright cannot open the native context menu)' });
      await clean();

      // S26: reduced motion, landed
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await goTo('index.html');
      efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      await reply(pick(`[SHOW:This one.] This is the e-Filing link. ${POINT()}`, `[SHOW:Yang ini.] Ini pautan e-Filing. ${POINT()}`));
      await page.mouse.move(300, 560, { steps: 2 });
      await askTyped(page, sw, origin, QEF);
      await answered();
      await settle();
      await shot(page, 'S26', 'reduced-motion-landed', { avoidRing: true });
      await page.emulateMedia({ reducedMotion: 'no-preference' });

      // S03: typing in a field (Form BE): the buddy and the bubble fade, the ring stays
      await clean();
      await goTo('borang.html');
      const pend = await idOf(/ textbox "Pendapatan Bercukai \(RM\)"/);
      await reply(pick(`[SHOW:Fill this in.] This box is for your income. [POINT:${pend}]`, `[SHOW:Isi ini.] Ruang ini untuk pendapatan anda. [POINT:${pend}]`));
      await askTyped(page, sw, origin, pick('Where do I put my income?', 'Di mana saya isi pendapatan?'));
      await answered();
      await settle();
      const ringO = (await overlay(page)).ring, labelR = await page.evaluate(() => { const r = document.querySelector('label[for=pendapatan]').getBoundingClientRect(); return { t: r.top, l: r.left }; });
      check(ringO && ringO.t <= labelR.t - 4 && ringO.l <= labelR.l - 4, `S03${tag}: the ring takes in the field's label, so the label stays readable (ring top ${Math.round(ringO?.t)}, label top ${Math.round(labelR.t)})`);
      // S09 on a field (R2-M1): the ring wraps the label's text and the box, not the page-wide label element, so the buddy lands beside the box
      const inputR = await page.evaluate(() => { const r = document.getElementById('pendapatan').getBoundingClientRect(); return { r: r.right, b: r.bottom }; });
      const landed = await overlay(page), lb = landed.buddy.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
      check(ringO && ringO.r - inputR.r <= 12, `S09${tag}: the field ring ends at the input's right edge, not the page's (ring right ${Math.round(ringO?.r)}, input right ${Math.round(inputR.r)})`);
      check(!!lb && Math.hypot(+lb[1] + 13 - ringO.r, +lb[2] + 1 - ringO.b) < 60, `S09${tag}: the buddy landed within 60 px of the field ring's bottom-right corner`);
      await shot(page, 'S09', 'landed-field', { avoidRing: true });
      await page.click('#ic');
      await page.keyboard.type('Ahmad');
      await sleep(400);
      check((await overlay(page)).buddy.opacity < 0.02, `S03${tag}: the buddy is faded while typing`);
      await shot(page, 'S03', 'buddy-typing-faded', { checkText: false });
      await clean();

      // S18 and S19: the popup (opened as a page; as if from a .gov.my tab for S18)
      const extId = await sw.evaluate(() => chrome.runtime.id);
      const pop = await context.newPage();
      await pop.addInitScript(() => { chrome.tabs.query = async () => [{ url: 'https://www.hasil.gov.my/en' }]; });
      await pop.goto(`chrome-extension://${extId}/popup.html`);
      await pop.setViewportSize({ width: 320, height: 330 });
      await sleep(300);
      await shot(pop, 'S18', 'popup', { checkText: false });
      const pop2 = await context.newPage();
      await pop2.goto(`chrome-extension://${extId}/popup.html`);
      await pop2.setViewportSize({ width: 320, height: 400 });
      await sleep(300);
      await shot(pop2, 'S19', 'popup-unsupported', { checkText: false });

      // S21 (granted version)
      const st = await context.newPage();
      await st.setViewportSize({ width: W, height: H });
      await st.goto(`chrome-extension://${extId}/setup.html`);
      await st.locator('#ready').waitFor({ state: 'visible', timeout: 8000 }).catch(() => st.click('#allow'));
      await st.locator('#ready').waitFor({ state: 'visible', timeout: 8000 });
      await shot(st, 'S21', 'setup-tab-ready', { checkText: false });
    } catch (e) {
      check(false, `exception in the portal states${tag}: ${e.stack || e}`);
    } finally {
      await context.close();
    }
  }

  // ---------------- states that need a microphone nobody has allowed ----------------
  {
    const { context, sw, extensionId } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-device-for-media-stream'] });
    try {
      await prepare(sw, { lang });
      const page = context.pages()[0] || (await context.newPage());
      await page.setViewportSize({ width: W, height: H });
      await page.goto(origin + '/index.html');
      await page.bringToFront();
      await sleep(800);
      await command(sw, origin);
      await waitOverlay(page, (o) => o.bubble?.err, 12000);
      await sleep(500);
      await shot(page, 'S23', 'mic-denied-onpage');
      const st = await context.newPage();
      await st.setViewportSize({ width: W, height: H });
      await st.goto(`chrome-extension://${extensionId}/setup.html`);
      await st.waitForLoadState('load');
      await sleep(400);
      await shot(st, 'S21', 'setup-tab', { checkText: false });
      await st.click('#allow');
      await st.locator('#denied').waitFor({ state: 'visible', timeout: 15000 });
      await sleep(300);
      await shot(st, 'S22', 'setup-denied', { checkText: false });
    } catch (e) {
      check(false, `exception in the microphone states${tag}: ${e.stack || e}`);
    } finally {
      await context.close();
    }
  }
}

await pass('en');
await pass('ms');
server.close(); limiter.close();

const ALL = Array.from({ length: 26 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`);
for (const lang of ['en', 'ms']) {
  const have = new Set(captured[lang].map((c) => c.slice(0, 3)));
  for (const id of ALL.filter((x) => !have.has(x))) check(false, `${id}: no ${lang === 'ms' ? 'Malay ' : ''}PNG was captured`);
}
fs.writeFileSync(path.join(outDir, '_captured.json'), JSON.stringify({ when: new Date().toISOString(), viewport: `${W}x${H}`, captured: captured.en, captured_ms: captured.ms, skipped: {}, injected }, null, 2));
info(`captured ${captured.en.length} English and ${captured.ms.length} Malay PNGs in qa/screens`);
for (const n of injected) info(`injected: ${n}`);
done();

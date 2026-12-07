// Captures every UX state of docs/ux-spec.md (CR-03: S01-S26 with S04c, S10b, S10c) as one PNG each, in tuntun/qa/screens/<id>-<name>.png at 1366x768,
// once in English and once in Malay (lang=ms): the Malay PNGs are <id>-<name>.ms.png next to the English ones.
// Mock ILMU. The states come from the real flows (the dock, Alt+T press and hold, the offscreen recorder, the proxy-less error paths), except the
// few listed as "injected" in the summary, where the state is sent to the page the way the service worker would send it.
// Also checks, on every page state: text is 16 px or more (A2), the bubble, card, pill and menu stay off the marks (A15), the card covers no link,
// heading, control or label of the page (A15), and, on every Malay state, that none of the English strings of the string table is left on screen (A18).
// Run from tuntun/: node tests/screens.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, command, keyup, overlay, waitOverlay, hit, askTyped, pageRects, until, sleep } from './_harness/onpage.mjs';
import '../extension/i18n.js'; // classic script: sets globalThis.TT_I18N (its chrome.* calls only run when asked)

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const outDir = fileURLToPath(new URL('../qa/screens', import.meta.url));
fs.mkdirSync(outDir, { recursive: true });
for (const f of fs.readdirSync(outDir)) if (/^S\d\d[a-z]?-.*\.png$/.test(f)) fs.unlinkSync(path.join(outDir, f)); // no stale PNGs from an older run

const captured = { en: [], ms: [] }, injected = [];
// The real knowledge pack (eval/knowledge/pack.json), cut down the way the proxy's GET /v1/pack does for one agency's site.
const REAL = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../eval/knowledge/pack.json', import.meta.url)), 'utf8'));
const packFor = (site) => {
  const entries = REAL.entries.filter((e) => new URL(e.url).hostname.endsWith(site)).map((e) => ({ id: e.id, task: e.task, url: e.url, fetchedAt: e.fetchedAt, title: e.title, lang: e.lang, facts: e.facts.map((f) => ({ id: f.id, kind: f.kind, text: f.text })) }));
  const ids = new Set(entries.map((e) => e.task));
  return { tasks: REAL.tasks.filter((t) => ids.has(t.id)), entries };
};
const W = 1366, H = 768;
const CHAT = { l: W - 400, t: H - 200, r: W, b: H }; // the corner where agency chat widgets live (A15)
// A fixed "Tanya Kami" chat button in the bottom-right corner of the fixture page, as on real portals; the card and its pill must stay out of that corner.
const addChat = (page) => page.evaluate(() => { if (document.getElementById('tanya')) return; const b = document.createElement('button'); b.id = 'tanya'; b.textContent = 'Tanya Kami'; b.style.cssText = 'position:fixed;right:24px;bottom:24px;width:180px;height:64px;border-radius:32px;background:#13254a;color:#fff;border:0;font:16px system-ui;box-shadow:0 2px 8px rgba(0,0,0,.3);z-index:2147483000'; document.body.append(b); });

// English fragments of the string table (the parts of each string between its {placeholders}) that differ from the Malay table.
// If one of them is on screen in a Malay state, that state still shows English.
const { STR } = globalThis.TT_I18N;
const SKIP_KEYS = new Set(['ttsLang', 'months', 'setupTestLine']);
const ENGLISH = Object.keys(STR.en).filter((k) => !SKIP_KEYS.has(k) && STR.en[k] !== STR.ms[k])
  .flatMap((k) => STR.en[k].split(/\{\w+\}/).map((s) => s.trim()).filter((s) => s.length >= 4).map((s) => ({ key: k, s })));

// A steady tone for the fake microphone, so the speaking bar's waveform has something to show.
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

  // Everything the user can read in this state: every visible piece of the overlay, or the whole page for an extension page.
  const readable = (page) => page.evaluate(() => {
    const sr = document.getElementById('__tt_overlay')?.shadowRoot;
    if (!sr) return document.body.innerText;
    return [...sr.querySelectorAll('.bar,.typebar,.pill,.bubble,.card,.mini,.menu,.dockopts')].filter((e) => !e.hidden && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden').map((e) => e.innerText + ' ' + (e.querySelector('input')?.placeholder || '')).join('\n');
  });

  async function shot(page, id, name, { checkText = true, avoidMarks = false, injectedNote } = {}) {
    const file = path.join(outDir, `${id}-${name}${sfx}.png`);
    await page.screenshot({ path: file });
    captured[lang].push(`${id}-${name}`);
    if (injectedNote && !MS) injected.push(`${id} ${injectedNote}`);
    if (checkText && (await page.evaluate(() => !!document.getElementById('__tt_overlay')))) {
      const o = await overlay(page);
      check(o.fonts.every((f) => f >= 16), `${id}${tag}: all overlay text is 16 px or more (${[...new Set(o.fonts)]})`);
      if (avoidMarks && o.marks) {
        const pad = { l: o.marks.l - 8, t: o.marks.t - 8, r: o.marks.r + 8, b: o.marks.b + 8 };
        const pieces = [o.bubble && !['listening', 'input', 'thinking'].includes(o.bubble.kind) ? o.bubble : null, o.card, o.mini, o.menu && { l: o.menu.l, t: o.menu.t, r: o.menu.r, b: o.menu.b }].filter(Boolean);
        check(pieces.every((p) => !hit(p, pad)), `${id}${tag}: the bubble, the card and the pill stay off the marks`);
      }
      for (const [what, p] of [['card', o.card], ['pill', o.mini]]) if (p) check(!hit(p, CHAT), `${id}${tag}: the ${what} stays out of the bottom-right chat-widget corner (${Math.round(p.l)},${Math.round(p.t)} to ${Math.round(p.r)},${Math.round(p.b)})`);
      if (o.card) { // the card covers no link, heading, form control or label of the page
        const covered = (await pageRects(page)).filter((r) => hit(o.card, r)).map((r) => `${r.what} "${r.text}"`);
        check(covered.length === 0, `${id}${tag}: the card covers no link, heading, control or label of the page${covered.length ? ` (${covered.join('; ')})` : ''}`);
      }
      if (o.marks && o.bubble && !['listening', 'input', 'thinking'].includes(o.bubble.kind) && !o.bubble.centre) {
        const covered = (await pageRects(page)).filter((r) => hit(o.bubble, { l: r.l - 4, t: r.t - 4, r: r.r + 4, b: r.b + 4 }) && !hit(r, { l: o.marks.l, t: o.marks.t, r: o.marks.r, b: o.marks.b })).map((r) => `${r.what} "${r.text}"`);
        check(covered.length === 0, `${id}${tag}: the bubble covers no control, label, link or heading beside the target (4 px margin)${covered.length ? ` (${covered.join('; ')})` : ''}`);
      }
    }
    if (MS) { // A18: no English left on a Malay state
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
      await sw.evaluate((l) => chrome.storage.local.set({ ttTest: true, provider: 'mock', lang: l }), lang);
      const page = context.pages()[0] || (await context.newPage());
      await page.setViewportSize({ width: W, height: H });
      await page.goto(origin + '/index.html');
      await page.bringToFront();
      await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
      await addChat(page);
      await sleep(600);

      // S01: at rest, only the dock
      await shot(page, 'S01', 'dock');
      const rest = await overlay(page);
      check(rest.visible.join() === 'dockzone', `S01${tag}: at rest the dock is the only thing on the page (${rest.visible})`);

      const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
      const send = (m) => sw.evaluate(([id, msg]) => chrome.tabs.sendMessage(id, msg, { frameId: 0 }), [tabId, m]);
      const idOf = async (re) => (await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId))).text.split('\n').find((l) => re.test(l)).split(' ')[0];
      const clean = async () => { await sw.evaluate(() => self.tt.reset()); await send({ type: 'tt:clear', all: true }); await page.keyboard.press('Escape'); await sleep(450); };
      const reply = (text, extra = {}) => setLocal({ provider: 'mock', mockIndex: 0, mockChatLog: [], mockDelayMs: 0, mockTtsDelayMs: 0, mockScript: [text], voiceOn: true, captionsOn: false, ...extra });
      const answered = (pickFn = (o) => o.marks && o.bubble?.kind === 'text') => waitOverlay(page, pickFn, 10000);
      const settle = () => sleep(500); // the marks close in for 250 ms, the card slides in for 200 ms
      const goTo = async (name) => { // a fresh page; no guide session, so the new page starts no automatic turn
        await sw.evaluate(() => self.tt.reset());
        await page.goto(`${origin}/${name}`);
        await page.bringToFront();
        await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
        await addChat(page);
        await sleep(600);
      };
      let efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      const POINT = () => `[POINT:${efiling}]`;
      const SIMPLE = () => pick(`[SHOW:This is the e-Filing link.] It opens your tax return. ${POINT()}`, `[SHOW:Ini pautan e-Filing.] Ia membuka borang cukai anda. ${POINT()}`);
      const QEF = pick('Where is e-Filing?', 'Mana e-Filing?');

      // S02: hovering the dock shows Speak and Type, with labels
      await page.mouse.move(20, 384);
      await waitOverlay(page, (o) => o.dock.open, 2000);
      await sleep(300);
      await shot(page, 'S02', 'dock-hover');
      await page.mouse.move(700, 500);
      await sleep(900);

      // S27: the flow chip. The reply points at the e-Filing link with a step, so the chip shows the step at the left edge.
      await clean();
      await reply(`[SRC:page][VIEW:label][SHOW:Menu e-Filing.] ${pick('Click the e-Filing link.', 'Klik pautan e-Filing.')} [POINT:${efiling}] [STEP:1/2:${pick('Open e-Filing', 'Buka e-Filing')}]`);
      await askTyped(page, sw, origin, QEF);
      await answered((o) => o.bubble?.text === pick('Click this', 'Klik sini'));
      await settle();
      const chip27 = await page.evaluate(() => { const f = document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.flow'); return !!f && !f.hidden && f.style.display !== 'none'; });
      check(chip27, `S27${tag}: the flow chip shows at the left edge while the link is marked`);
      await shot(page, 'S27', 'flow-chip', { avoidMarks: true });
      await clean();

      // S29: a label on a text field (the pointer label names the kind of element, D7)
      await goTo('borang.html');
      const pendId = await idOf(/ textbox "Pendapatan Bercukai/);
      await reply(`[SRC:page][VIEW:label][SHOW:Pendapatan.] ${pick('Your taxable income goes here.', 'Pendapatan bercukai anda masuk di sini.')} [POINT:${pendId}]`);
      await askTyped(page, sw, origin, QEF);
      await answered((o) => o.bubble?.text === pick('Type here', 'Taip di sini'));
      await settle();
      await shot(page, 'S29', 'label-pointer', { avoidMarks: true });
      await clean();

      // S28: the sign-in page. The flow waits: no bubble, no voice, and the chip says so (D6). A followed link reaches it.
      await goTo('index.html');
      await reply(`[SRC:page][VIEW:label][SHOW:Menu e-Filing.] ${pick('Click the e-Filing link.', 'Klik pautan e-Filing.')} [POINT:${efiling}] [STEP:1/2:${pick('Open e-Filing', 'Buka e-Filing')}]`);
      await askTyped(page, sw, origin, QEF);
      await answered((o) => o.bubble?.text === pick('Click this', 'Klik sini'));
      await sw.evaluate(([t, from]) => chrome.storage.session.get('guide').then(({ guide }) => { guide.expectNav = { at: Date.now(), ttl: 30000, href: '', fromUrl: from, tabId: t }; return chrome.storage.session.set({ guide }); }), [tabId, origin + '/index.html']);
      await page.goto(origin + '/padat.html');
      await until(() => page.evaluate(() => /Waiting for you to sign in|Menunggu anda log masuk/.test(document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.flow')?.textContent || '')), 8000);
      await settle();
      const o28 = await overlay(page);
      check(!o28?.bubble && !o28?.marks, `S28${tag}: on the sign-in page there is no bubble and no mark`);
      await shot(page, 'S28', 'auth-wait');
      await clean();

      await goTo('index.html'); // back on the portal page for the states that follow

      // S03: Alt+T held: the radial menu. S04: the pointer toward "What's next?". S04c: cancelled with Esc.
      await page.mouse.move(683, 300);
      await command(sw, origin, { hold: true });
      await waitOverlay(page, (o) => o.menu, 2000);
      await sleep(400);
      await shot(page, 'S03', 'menu-open');
      await page.mouse.move(683, 365, { steps: 4 });
      await waitOverlay(page, (o) => o.menu?.opts.some((x) => x.sel), 2000);
      await sleep(250);
      await shot(page, 'S04', 'menu-hover');
      check((await overlay(page)).menu.opts.find((x) => x.sel)?.opt === 'next', `S04${tag}: the pointer 65 px below the centre selects "What's next?"`);
      { const m = (await overlay(page)).menu; check(!!m.arc && m.arcZ > 0, `S04${tag}: an arc faces the selected option and is drawn over the centre circle (m2; d="${m.arc}", z ${m.arcZ})`); }
      await page.keyboard.press('Escape');
      const fading = await overlay(page); // a few frames into the 150 ms fade
      await shot(page, 'S04c', 'menu-cancelled', { checkText: false });
      await sleep(400);
      check((await overlay(page)).menu === null && fading !== null, `S04c${tag}: Esc cancels the wheel and nothing else happens`);
      await keyup(sw, origin);
      await sleep(300);

      // S05: speaking bar, the waveform moving with a steady tone (Alt+T press)
      await command(sw, origin);
      await waitOverlay(page, (o) => o.bubble?.kind === 'listening', 3000);
      await waitOverlay(page, (o) => o.bubble?.bars?.[6] > 16, 8000); // the tone swells and fades: shoot it loud
      await shot(page, 'S05', 'speaking-bar');
      await page.keyboard.press('Escape');
      await sleep(500);

      // S06: the type bar, with a question typed in it
      await page.locator('.dockopt.type').dispatchEvent('click');
      await waitOverlay(page, (o) => o.bubble?.kind === 'input', 2000);
      await page.locator('.typebar input').fill(pick('Where do I start with e-Filing?', 'Di mana saya mulakan e-Filing?'));
      await sleep(300);
      await shot(page, 'S06', 'type-bar');
      await page.keyboard.press('Escape');
      await sleep(400);

      // S07: thinking: the pill with the word from the real event "the knowledge pack is being fetched" and the question in quotes
      await reply(SIMPLE(), { mockPack: packFor('imi.gov.my'), mockPackDelayMs: 2500 });
      await askTyped(page, sw, origin, pick('How much is a passport?', 'Berapa harga pasport?'));
      await waitOverlay(page, (o) => /checking official pages…|menyemak laman rasmi…/.test(o.bubble?.all || ''), 5000);
      await sleep(400);
      await shot(page, 'S07', 'thinking');
      await setLocal({ mockPackDelayMs: 0, mockPack: null });
      await answered();
      await clean();

      // S15: a new page in a guided task (the word comes from the automatic turn; sent directly here)
      await send({ type: 'tt:status', kind: 'word', word: 'newpage' });
      await waitOverlay(page, (o) => o.bubble?.kind === 'thinking', 2000);
      await sleep(500);
      await shot(page, 'S15', 'page-changed', { injectedNote: 'page-changed: the status message is sent directly (the automatic turn sends it after navigation, covered by guide.test)' });
      await clean();

      // S08: the buddy in flight (out of the pill, toward the link); S09: landed; S10: the bubble fading; the marks stay
      await reply(SIMPLE());
      await askTyped(page, sw, origin, pick('Where is e-Filing?', 'Di mana e-Filing?'));
      let mid = null;
      for (let i = 0; i < 600 && !mid; i++) { // the first frames where the buddy is well on its way
        const o = await overlay(page);
        const b = o?.buddy.on && o.buddy.transform.match(/translate\(([-\d.]+)px,\s*([-\d.]+)px\)/);
        if (b && +b[2] + 1 < 450 && !o.marks) mid = o;
        else await sleep(8);
      }
      await shot(page, 'S08', 'buddy-flight', { checkText: false });
      check(!!mid, `S08${tag}: captured with the buddy in the air, no marks and no bubble yet`);
      await answered();
      await settle();
      await shot(page, 'S09', 'landed-marks', { avoidMarks: true });
      const fadingBubble = await until(async () => { const o = await overlay(page); return o.bubble?.kind === 'text' && o.bubble.opacity < 0.8 && o.bubble.opacity > 0.1 ? o : null; }, 14000);
      if (fadingBubble) await shot(page, 'S10', 'answer-fading', { avoidMarks: true });
      check(!!fadingBubble, `S10${tag}: captured while the bubble fades 4 s after the speech`);
      const faded = await until(async () => { const o = await overlay(page); return o.marks && !o.bubble ? o : null; }, 8000);
      check(!!faded, `S10${tag}: the bubble faded and the marks stayed`);
      if (!fadingBubble) await shot(page, 'S10', 'answer-fading', { avoidMarks: true });
      await clean();

      // S10b: nothing to point at: the pill turns into the bubble at the top centre, no buddy
      await reply(pick('[SHOW:Hello.] I can help you with this page.', '[SHOW:Helo.] Saya boleh bantu anda dengan halaman ini.'));
      await askTyped(page, sw, origin, pick('Hello', 'Helo'));
      await waitOverlay(page, (o) => o.bubble?.kind === 'text' && o.bubble.centre, 10000);
      await sleep(300);
      const nb = await overlay(page);
      check(!nb.buddy.on && !nb.marks, `S10b${tag}: no buddy and no marks when there is nothing to point at`);
      await shot(page, 'S10b', 'answer-no-target');
      await clean();

      // S10c: voice off, captions on, or the audio failed: the bubble shows the spoken text, in the body font
      await reply(pick(`[SHOW:This is the e-Filing link.] This is the e-Filing link, and it opens the sign-in page. ${POINT()}`, `[SHOW:Ini pautan e-Filing.] Pautan e-Filing ini membawa anda ke halaman log masuk. ${POINT()}`));
      await askTyped(page, sw, origin, pick('Show me the link', 'Tunjukkan pautan itu'));
      await answered();
      await send({ type: 'tt:audio-failed' });
      await waitOverlay(page, (o) => /Voice unavailable|Suara tidak tersedia/.test(o.bubble?.small || ''), 2000);
      await settle();
      await shot(page, 'S10c', 'captions', { avoidMarks: true });
      await clean();

      // S11-S13: the checklist card, one item ticked, shrunk. A passport page with a "collect your passport" link, real pack data.
      await goTo('pasport.html');
      await setLocal({ mockPack: packFor('imi.gov.my') });
      const kutip = await idOf(/ link "Kutipan Pasport"/);
      await reply(pick(
        `[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA|2026-12-03][SHOW:3 documents][SHOW:Your MyKad][SHOW:Your current passport][SHOW:The printed payment receipt][FOR:passport collection] You collect your passport yourself, so please bring these three things. [POINT:${kutip}]`,
        `[SRC:https://imigresen-online.imi.gov.my/eservices/myPasport?passportPMA|2026-12-03][SHOW:3 dokumen][SHOW:MyKad anda][SHOW:Pasport lama anda][SHOW:Resit bayaran yang telah dicetak][FOR:kutipan pasport] Anda mengambil pasport sendiri, jadi sila bawa tiga perkara ini. [POINT:${kutip}]`));
      await askTyped(page, sw, origin, pick('What do I bring to collect my passport?', 'Apa yang perlu saya bawa untuk mengambil pasport?'));
      await answered((o) => o.marks && o.card);
      await settle();
      const s11 = await overlay(page);
      check((MS ? /^Sumber: MyOnline Pasport · 3 Dis 2026$/ : /^Source: MyOnline Pasport · 3 Dec 2026$/).test(s11.card.src) && s11.card.items.length === 3 && !!s11.card.href, `S11${tag}: the card names the real source by its title and its fetch date, and has the official-page button (${s11.card.src})`);
      check(s11.card.sub === pick('For your passport collection', 'Untuk kutipan pasport anda'), `S11${tag}: the line under the big fact names the task from the reply, not the portal (${s11.card.sub})`);
      await shot(page, 'S11', 'card-open', { avoidMarks: true });
      await page.locator('.card .item').nth(0).dispatchEvent('click');
      await sleep(300);
      check((await overlay(page)).card.done.join() === 'true,false,false', `S12${tag}: ticking the first row fills its circle`);
      await shot(page, 'S12', 'card-ticked', { avoidMarks: true });
      await page.locator('.card .ghost').first().dispatchEvent('click');
      await sleep(400);
      await shot(page, 'S13', 'card-pill');
      await setLocal({ mockPack: null });
      await clean();

      // S14: a card with steps (back on the e-Filing portal)
      await goTo('index.html');
      efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      await reply(pick(
        `[SHOW:Your steps][SHOW:Open e-Filing][SHOW:Pick Form BE][SHOW:Fill in your income][SHOW:Check and send][SRC:page][FOR:Form BE] Now pick the form. ${POINT()} [STEP:2/4:Pick Form BE]`,
        `[SHOW:Langkah anda][SHOW:Buka e-Filing][SHOW:Pilih Borang BE][SHOW:Isi pendapatan anda][SHOW:Semak dan hantar][SRC:page][FOR:Borang BE] Sekarang pilih borangnya. ${POINT()} [STEP:2/4:Pilih Borang BE]`));
      await askTyped(page, sw, origin, pick('What are the steps?', 'Apakah langkah-langkahnya?'));
      await answered((o) => o.marks && o.card);
      await settle();
      { const c = (await overlay(page)).card, last = await page.evaluate(() => { const r = [...document.getElementById('__tt_overlay').shadowRoot.querySelectorAll('.card .item')].at(-1).getBoundingClientRect(); return { b: r.bottom }; });
        check(c.items.length === 4 && c.listCut === 0 && !c.scrollHint && last.b <= c.b && c.b <= H - 24 && c.sub === pick('For your Form BE', 'Untuk Borang BE anda'), `S14${tag}: all 4 rows show with no scrolling, the card ends inside the window (card bottom ${Math.round(c.b)}, last row bottom ${Math.round(last.b)}, cut ${c.listCut}), and the task line reads ${c.sub}`); }
      await shot(page, 'S14', 'card-steps', { avoidMarks: true });
      await clean();

      // S16: not found. Nothing in the page or the pack answers, so Tuntun says so and marks the page's own help link.
      await setLocal({ mockPack: packFor('hasil.gov.my') });
      await reply('[NOSRC]');
      await askTyped(page, sw, origin, pick('How much tax refund will I get?', 'Berapa bayaran balik cukai saya?'));
      await answered((o) => o.marks && /couldn't find|tidak jumpa/.test(o.bubble?.text || ''));
      await settle();
      await shot(page, 'S16', 'not-found', { avoidMarks: true });
      await clean();

      // S20: no speech (injected); S24: network error (a real failed request); S25: rate limit (a real 429 with Retry-After: 42)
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
      check(lim.bubble?.text === pick('Too many questions at once. Please wait a moment.', 'Terlalu banyak soalan serentak. Sila tunggu sebentar.'), `S25${tag}: the wait wording is "a moment", not "a minute" (${lim.bubble?.text})`);
      await shot(page, 'S25', 'rate-limited');
      await page.keyboard.press('Escape');
      await clean();
      await setLocal({ provider: 'mock' });

      // S16 again, on a page with no help link: the card carries the agency's help page from the pack
      await goTo('kosong.html');
      await reply('[NOSRC]');
      await askTyped(page, sw, origin, pick('How much tax refund will I get?', 'Berapa bayaran balik cukai saya?'));
      await answered((o) => o.card && /couldn't find|tidak jumpa/.test(o.bubble?.text || ''));
      await settle();
      const nf = await overlay(page);
      check(/Here is .* help\.$|Ini bantuan .*\.$/.test(nf.bubble.text) && !nf.marks && nf.bubble.centre, `S16${tag}: with nothing to mark the bubble sits at the top centre and says what the card is (${nf.bubble.text})`);
      await shot(page, 'S16', 'not-found-card');
      await setLocal({ mockPack: null });
      await clean();

      // S17: explain selected text (on the payment page, which has a paragraph worth selecting: the daily transaction limit).
      // The mock reply has no [SRC:page]: an explain turn counts the selection as this page, so the reply is shown, not "couldn't find".
      await goTo('bayaran.html');
      await reply(pick('[SHOW:Daily limit.] Individuals can pay up to RM5,000 a day.', '[SHOW:Had harian.] Individu boleh membayar sehingga RM5,000 sehari.'));
      await page.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('limit')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
      await send({ type: 'tt:explain' });
      await waitOverlay(page, (o) => o.bubble?.kind === 'thinking', 3000);
      await answered();
      await settle();
      const ex = await overlay(page);
      check(!/couldn't find|tidak jumpa/.test(ex.bubble.all), `S17${tag}: the explain reply is shown, not "couldn't find" (${ex.bubble.all})`);
      await shot(page, 'S17', 'context-explain', { avoidMarks: true, injectedNote: 'context-explain: the menu click is replaced by the message the menu handler sends (Playwright cannot open the native context menu)' });
      await clean();

      // S26: reduced motion, landed
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await goTo('index.html');
      efiling = await idOf(/ link "Perkhidmatan e-Filing"/);
      await reply(SIMPLE());
      await askTyped(page, sw, origin, QEF);
      await answered();
      await settle();
      await shot(page, 'S26', 'reduced-motion-landed', { avoidMarks: true });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await clean();

      // S09 on a form field: the marks take in the label and the box, and the bubble covers no field or label (the m4 fix)
      await goTo('borang.html');
      const pend = await idOf(/ textbox "Pendapatan Bercukai \(RM\)"/);
      await reply(pick(`[SHOW:Type your taxable income here.] This box is for your income. [POINT:${pend}]`, `[SHOW:Taip pendapatan bercukai di sini.] Ruang ini untuk pendapatan anda. [POINT:${pend}]`));
      await askTyped(page, sw, origin, pick('Where do I put my income?', 'Di mana saya isi pendapatan?'));
      await answered();
      await settle();
      const marksO = (await overlay(page)).marks, labelR = await page.evaluate(() => { const r = document.querySelector('label[for=pendapatan]').getBoundingClientRect(); return { t: r.top, l: r.left }; });
      check(marksO && marksO.t <= labelR.t - 4 && marksO.l <= labelR.l - 4, `S09${tag}: the marks take in the field's label, so the label stays readable (marks top ${Math.round(marksO?.t)}, label top ${Math.round(labelR.t)})`);
      const inputR = await page.evaluate(() => { const r = document.getElementById('pendapatan').getBoundingClientRect(); return { r: r.right, b: r.bottom }; });
      check(marksO && marksO.r - inputR.r <= 12, `S09${tag}: the marks end at the input's right edge, not the page's (marks right ${Math.round(marksO?.r)}, input right ${Math.round(inputR.r)})`);
      await shot(page, 'S09', 'landed-field', { avoidMarks: true });
      await clean();

      // S09 on a dense form (labels, fields, buttons and links 8 px apart): the bubble covers none of them, 4 px margin included
      await goTo('padat.html');
      const pw = await idOf(/ password "Kata Laluan"/);
      await reply(pick(`[SHOW:Type your password here.] This box is for your password. [POINT:${pw}]`, `[SHOW:Taip kata laluan di sini.] Ruang ini untuk kata laluan anda. [POINT:${pw}]`));
      await askTyped(page, sw, origin, pick('Where is the password?', 'Di mana kata laluan?'));
      await answered();
      await settle();
      await shot(page, 'S09', 'landed-dense', { avoidMarks: true });
      await clean();
      // S18 and S19: the popup (opened as a page; as if from a .gov.my tab for S18)
      const extId = await sw.evaluate(() => chrome.runtime.id);
      // the popup is captured at its full height (the review's m6): Chrome sizes a real popup to its content, up to 600 px
      const fit = async (p, w) => { await p.setViewportSize({ width: w, height: 800 }); await sleep(300); const h = await p.evaluate(() => document.documentElement.scrollHeight); await p.setViewportSize({ width: w, height: h }); await sleep(200); };
      const pop = await context.newPage();
      await pop.addInitScript(() => { chrome.tabs.query = async () => [{ url: 'https://www.hasil.gov.my/en' }]; });
      await pop.goto(`chrome-extension://${extId}/popup.html`);
      await fit(pop, 320);
      await shot(pop, 'S18', 'popup', { checkText: false });
      const pop2 = await context.newPage();
      await pop2.goto(`chrome-extension://${extId}/popup.html`);
      await fit(pop2, 320);
      await shot(pop2, 'S19', 'popup-unsupported', { checkText: false });

      // S21 (granted version)
      const st = await context.newPage();
      await st.setViewportSize({ width: W, height: H });
      await st.goto(`chrome-extension://${extId}/setup.html`);
      await st.locator('#ready').waitFor({ state: 'visible', timeout: 8000 }).catch(() => st.click('#allow'));
      await st.locator('#ready').waitFor({ state: 'visible', timeout: 8000 });
      await sleep(300);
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
      await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
      await sleep(600);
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

const ALL = ['S01', 'S02', 'S03', 'S04', 'S04c', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10', 'S10b', 'S10c', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S19', 'S20', 'S21', 'S22', 'S23', 'S24', 'S25', 'S26', 'S27', 'S28', 'S29'];
for (const lang of ['en', 'ms']) {
  const have = new Set(captured[lang].map((c) => c.split('-')[0]));
  for (const id of ALL.filter((x) => !have.has(x))) check(false, `${id}: no ${lang === 'ms' ? 'Malay ' : ''}PNG was captured`);
}
fs.writeFileSync(path.join(outDir, '_captured.json'), JSON.stringify({ when: new Date().toISOString(), viewport: `${W}x${H}`, captured: captured.en, captured_ms: captured.ms, skipped: {}, injected }, null, 2));
info(`captured ${captured.en.length} English and ${captured.ms.length} Malay PNGs in qa/screens`);
for (const n of injected) info(`injected: ${n}`);
done();

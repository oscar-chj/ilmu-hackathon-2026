// The checklist card (docs/ux-spec.md S11-S14, decision 8, checklist A15-A17) and the thinking pill's status words (S07, A10). Mock ILMU.
// Run from tuntun/: node tests/card.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, waitOverlay, hit, pageRects, until, sleep } from './_harness/onpage.mjs';
import '../extension/i18n.js';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const { STR } = globalThis.TT_I18N;

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const wordLog = () => sw.evaluate(() => self.tt.wordLog);
const GREEN = 'rgb(120, 140, 93)'; // --tt-green #788c5d

const PACK = {
  tasks: [{ id: 'imi', title: 'Passport', agency: 'Immigration', helpLabel: 'Help', helpUrl: 'https://www.imi.gov.my/help' }],
  entries: [{ id: 'imi', task: 'imi', url: 'https://www.imi.gov.my/passport', fetchedAt: '2026-12-03', title: 'Passport', lang: 'en', facts: [{ id: 'f1', kind: 'doc', text: 'Bring the MyKad and the old passport.' }] }],
};

try {
  await prepare(sw);
  const page = context.pages()[0] || (await context.newPage());
  await page.setViewportSize({ width: 1366, height: 768 });
  const open = async (name) => {
    await sw.evaluate(() => self.tt.reset());
    await page.goto(`${origin}/${name}`);
    await page.bringToFront();
    await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
    await sleep(300);
    // an agency chat widget in the bottom-right corner, as on real portals: the card and its pill must stay out of that corner
    await page.evaluate(() => { const b = document.createElement('button'); b.id = 'tanya'; b.textContent = 'Tanya Kami'; b.style.cssText = 'position:fixed;right:24px;bottom:24px;width:180px;height:64px;border-radius:32px;background:#13254a;color:#fff;border:0;font:16px system-ui'; document.body.append(b); });
    return (await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, origin));
  };
  const firstLink = async (tabId, re) => (await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId))).text.split('\n').find((l) => re.test(l))?.split(' ')[0];
  const ask = async (reply, q = 'what do I bring') => {
    await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [reply], mockPack: PACK, voiceOn: true });
    await askTyped(page, sw, origin, q);
    return waitOverlay(page, (o) => o.card || o.mini, 10000);
  };
  const CARD = (id) => `[VIEW:card][SHOW:3 documents][SHOW:Your MyKad][SHOW:Your old passport][SHOW:The payment receipt][SRC:page][FOR:passport collection] Please bring these. ${id ? `[POINT:${id}]` : ''}`;

  // ---- S11: what the card holds ----
  let tab = await open('pasport.html');
  let kutip = await firstLink(tab, / link "Kutipan Pasport"/);
  let o = await ask(CARD(kutip));
  await sleep(500);
  o = await overlay(page);
  check(o.card.eyebrow === 'What to bring' && o.card.title === '3 documents' && o.card.sub === 'For your passport collection' && o.card.items.join('|') === 'Your MyKad|Your old passport|The payment receipt' && o.card.done.every((d) => !d), `S11: eyebrow is the kind, then the one big fact, the "For your ..." line, a row per item, none ticked (${o.card.eyebrow} / ${o.card.title} / ${o.card.sub})`);
  check(/^Source: This page · \d{1,2} \w{3} \d{4}$/.test(o.card.src) && o.card.href === '', `S11: the source is a quiet line at the bottom (${o.card.src})`);
  check(Math.abs(o.card.w - 320) <= 2 && o.card.h > 200, `S11: the card is 320 px wide (${Math.round(o.card.w)})`);
  check(o.fonts.every((f) => f >= 16), `A2: all overlay text is 16 px or more (${[...new Set(o.fonts)]})`);

  // ---- S12: tick, shrink, reopen ----
  await page.locator('.card .item').nth(0).dispatchEvent('click');
  o = await overlay(page);
  check(o.card.done.join() === 'true,false,false' && o.card.fills[0] === GREEN && /1 of 3 done/.test(o.card.eyebrow), `S12/A16: ticking a row fills its circle green and the eyebrow says "1 of 3 done" (${o.card.fills[0]}; ${o.card.eyebrow})`);
  await page.locator('.card .ghost[aria-label="Shrink"]').click();
  await sleep(300);
  o = await overlay(page);
  check(!o.card && o.mini && /3 documents/.test(o.mini.text) && /1 of 3/.test(o.mini.text) && o.mini.label === 'Open the checklist', `S13: shrunk to a pill with the fact and progress (${JSON.stringify(o.mini?.text)})`);
  await page.locator('.mini').click();
  o = await overlay(page);
  check(o.card && !o.mini && o.card.done.join() === 'true,false,false', 'S13/A16: reopening keeps the tick');
  await page.keyboard.press('Escape');
  await sleep(300);
  check((await overlay(page)).card?.done[0] === true, 'A16: Esc does not close the card (the user keeps it while working)');

  // ---- A16: the card follows the tab through a navigation ----
  await page.goto(`${origin}/index.html`);
  await page.bringToFront();
  o = await waitOverlay(page, (x) => x.card, 6000);
  check(!!o && o.card.title === '3 documents' && o.card.done.join() === 'true,false,false', 'A16: after navigating in the same tab the card and its tick are back');
  const kept = await sw.evaluate(async () => ({ local: Object.entries(await chrome.storage.local.get(null)).filter(([k]) => !k.startsWith('mock') && k !== 'observeLog'), session: await chrome.storage.session.get('cards') })); // observeLog: the diagnostics log holds raw replies by design (observe.js)
  check(JSON.stringify(kept.local).indexOf('3 documents') < 0 && JSON.stringify(kept.session).includes('3 documents'), 'the kept card is in storage.session only (gone when Chrome closes), never in storage.local');
  await page.locator('.card .ghost[aria-label="Close"]').click();
  await page.goto(`${origin}/pasport.html`);
  await sleep(1200);
  check(!(await overlay(page)).card, 'closing the card removes it for good: the next page does not bring it back');

  // ---- A15: the card covers no link, heading, form control or label, nor the marks or the bubble ----
  for (const name of ['index.html', 'pasport.html', 'bayaran.html', 'borang.html', 'efiling.html', 'portal.html']) {
    for (const [w, h] of [[1366, 768], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      tab = await open(name);
      const id = await firstLink(tab, /^\d+ (link|button|textbox) /);
      o = await ask(CARD(id), `card on ${name}`);
      await waitOverlay(page, (x) => x.marks && x.card, 8000);
      await sleep(500);
      o = await overlay(page);
      const rects = await pageRects(page);
      const covered = rects.filter((r) => hit(o.card, r)).map((r) => `${r.what} "${r.text}"`);
      const chat = { l: w - 400, t: h - 200, r: w, b: h };
      check(covered.length === 0 && !hit(o.card, chat) && !hit(o.card, { l: o.marks.l - 8, t: o.marks.t - 8, r: o.marks.r + 8, b: o.marks.b + 8 }) && (!o.bubble || !hit(o.card, o.bubble)) && o.card.l >= 0 && o.card.r <= w && o.card.t >= 0 && o.card.b <= h,
        `A15: on ${name} at ${w}x${h} the card (${Math.round(o.card.l)},${Math.round(o.card.t)}) covers no link, heading, control or label, nor the marks, the bubble or the bottom-right chat corner${covered.length ? `: ${covered.join('; ')}` : ''}`);
    }
  }
  await page.setViewportSize({ width: 1366, height: 768 });

  // ---- B1: the card goes top-right, below the page header; the pill stays in the card's corner ----
  const CHAT = (w, h) => ({ l: w - 400, t: h - 200, r: w, b: h });
  for (const [w, h] of [[1366, 768], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    tab = await open('pasport.html');
    o = await ask(CARD(await firstLink(tab, / link "Kutipan Pasport"/)), 'free top right');
    await waitOverlay(page, (x) => x.marks && x.card, 8000);
    await sleep(400);
    o = await overlay(page);
    const m = o.marks;
    const beside = Math.abs(o.card.l - (m.r + 12)) <= 2 || Math.abs(o.card.r - (m.l - 12)) <= 2;
    check(beside && !hit(o.card, CHAT(w, h)) && o.card.t >= 0 && o.card.b <= h,
      `B1: at ${w}x${h} the card sits beside its highlight, 12 px from the marks (card ${Math.round(o.card.l)},${Math.round(o.card.t)} to ${Math.round(o.card.r)},${Math.round(o.card.b)}; marks ${Math.round(m.l)},${Math.round(m.t)} to ${Math.round(m.r)},${Math.round(m.b)})`);
    const was = { l: o.card.l, r: o.card.r, t: o.card.t };
    await page.locator('.card .ghost[aria-label="Shrink"]').click();
    await sleep(400);
    o = await overlay(page);
    check(!!o.mini && Math.abs(o.mini.t - was.t) <= 1 && (Math.abs(o.mini.r - was.r) <= 1 || Math.abs(o.mini.l - was.l) <= 1) && !hit(o.mini, CHAT(w, h)), `B1: at ${w}x${h} the shrunk pill stays in the card's corner (pill ${Math.round(o.mini?.l)}-${Math.round(o.mini?.r)}, top ${Math.round(o.mini?.t)}; card was ${Math.round(was.l)}-${Math.round(was.r)}, ${Math.round(was.t)})`);
    await page.locator('.mini').click();
    await page.locator('.card .ghost[aria-label="Close"]').click();
  }
  // top-right would cover a heading and links: the least-covering spot on the left, clear of the dock and its hover circles
  for (const [w, h] of [[1366, 768], [1280, 720]]) {
    await page.setViewportSize({ width: w, height: h });
    tab = await open('pojok.html');
    o = await ask(CARD(await firstLink(tab, / link "Kutipan Pasport"/)), 'busy top right');
    await waitOverlay(page, (x) => x.marks && x.card, 8000);
    await sleep(400);
    o = await overlay(page);
    const hard = (await pageRects(page)).filter((r) => hit(o.card, r)).map((r) => `${r.what} "${r.text}"`);
    const dock = { l: 0, t: h / 2 - 88, r: 260, b: h / 2 + 88 };
    check(o.card.l < w / 2 && hard.length === 0 && !hit(o.card, CHAT(w, h)) && !hit(o.card, dock),
      `B1: at ${w}x${h} with links and a heading top-right the card moves to the left (${Math.round(o.card.l)},${Math.round(o.card.t)}), covers nothing${hard.length ? ` but ${hard.join('; ')}` : ''}, and keeps clear of the dock and the chat corner`);
    const was = { l: o.card.l, t: o.card.t };
    await page.locator('.card .ghost[aria-label="Shrink"]').click();
    await sleep(400);
    o = await overlay(page);
    check(!!o.mini && Math.abs(o.mini.l - was.l) <= 1 && Math.abs(o.mini.t - was.t) <= 1 && !hit(o.mini, CHAT(w, h)), `B1: at ${w}x${h} the pill stays in the card's left corner (pill ${Math.round(o.mini?.l)}, ${Math.round(o.mini?.t)}; card was ${Math.round(was.l)}, ${Math.round(was.t)})`);
    await page.locator('.mini').click();
    await page.locator('.card .ghost[aria-label="Close"]').click();
  }
  await page.setViewportSize({ width: 1366, height: 768 });

  // ---- S14: a steps card ----
  tab = await open('index.html');
  const ef = await firstLink(tab, / link "Perkhidmatan e-Filing"/);
  o = await ask(`[VIEW:card][SHOW:Your steps][SHOW:Open e-Filing][SHOW:Pick Form BE][SHOW:Fill in income][SRC:page] Now pick the form. [POINT:${ef}] [STEP:2/3:Pick Form BE]`);
  await sleep(400);
  o = await overlay(page);
  check(o.card.eyebrow.startsWith('Steps') && o.card.title === 'Step 2 of 3' && o.card.sub === '' && o.card.done.join() === 'true,false,false', `S14: a steps card shows "Step 2 of 3" as its fact, has no line under it when the reply names no task (never the portal's name), and ticks the finished step (${o.card.title}; ${o.card.sub})`);
  // N1: six rows on a 1366x768 window never scroll; the card grows to the window (card bottom <= 768 - 24) and stays out of the chat corner
  o = await ask('[VIEW:card][SHOW:Your steps in the long portal][SHOW:Open e-Filing][SHOW:Pick Form BE][SHOW:Fill in your income][SHOW:Add your employer details][SHOW:Check everything][SHOW:Send the form][SRC:page][FOR:Form BE] Now pick the form. [POINT:' + ef + '] [STEP:2/6:Pick Form BE]');
  await sleep(400);
  o = await overlay(page);
  check(o.card.items.length === 6 && o.card.listCut === 0 && !o.card.scrollHint && o.card.b <= 768 - 24 && !(o.card.r > 1366 - 400 && o.card.b > 768 - 200), `N1: 6 rows show in full with no scroll (cut ${o.card.listCut}px, card bottom ${Math.round(o.card.b)}, right ${Math.round(o.card.r)})`);
  const nowBold = await page.evaluate(() => getComputedStyle(document.getElementById('__tt_overlay').shadowRoot.querySelectorAll('.card .item')[1]).fontFamily);
  check(/Poppins/.test(nowBold), `S14: the current step row is set in the heading font (${nowBold.slice(0, 40)})`);
  const many = Array.from({ length: 8 }, (_, i) => `[SHOW:Item ${i + 1}]`).join('');
  await page.locator('.card .ghost[aria-label="Close"]').click();
  o = await ask(`[VIEW:card][SHOW:Papers]${many}[SRC:page] Eight things. [POINT:${ef}]`);
  check(o.card.items.length === 6, `a card shows at most 6 items first (${o.card.items.length})`);
  await page.locator('.card .more').click();
  check((await overlay(page)).card.items.length === 8, '"Show all 8" shows the rest');

  // ---- A17: "Open the official page" ----
  await page.locator('.card .ghost[aria-label="Close"]').click();
  tab = await open('index.html');
  const ef2 = await firstLink(tab, / link "Perkhidmatan e-Filing"/);
  o = await ask(`[SRC:https://www.imi.gov.my/passport|2020-01-01][VIEW:card][SHOW:What to bring][SHOW:Your MyKad][SHOW:Your old passport] Bring it. [POINT:${ef2}]`);
  check(o.card.href === 'https://www.imi.gov.my/passport' && o.card.goLabel === 'Open the official page', `A17: a source from the pack on *.gov.my gives an "Open the official page" button (${o.card.href})`);
  const tabs0 = context.pages().length;
  await sleep(500);
  check(context.pages().length === tabs0, 'A17: nothing was opened by itself');
  await page.locator('.card a.go').click();
  const newTab = await until(() => sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.url || t.pendingUrl || '').find((u) => /imi\.gov\.my/.test(u)) || null), 5000);
  check(!!newTab, `A17: the new tab opens only on the click (${newTab || 'none'})`);
  await sw.evaluate(async () => { for (const t of await chrome.tabs.query({})) if (/imi\.gov\.my/.test(t.url || t.pendingUrl || '')) await chrome.tabs.remove(t.id); });
  const a = await page.evaluate(() => { const e = document.getElementById('__tt_overlay').shadowRoot.querySelector('.card a.go'); return { target: e.target, rel: e.rel }; });
  check(a.target === '_blank' && /noopener/.test(a.rel), 'A17: the button is a plain link that opens a new tab, with noopener');
  // the button's address comes from the pack or the page, never from the model's words, and only on *.gov.my
  await page.locator('.card .ghost[aria-label="Close"]').click();
  await setLocal({ mockPack: { tasks: [{ id: 'x', title: 'X', agency: 'Evil', helpLabel: 'Help', helpUrl: 'https://evil.example.com/help' }], entries: [] } });
  tab = await open('kosong.html');
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[NOSRC]'] });
  await askTyped(page, sw, origin, 'help please');
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'text', 10000);
  await sleep(400);
  o = await overlay(page);
  check(!!o?.bubble && !o.card?.href && !o.card?.goLabel, `A17: a pack address that is not on *.gov.my makes no button (${o?.card?.href || 'none'})`);
  await setLocal({ mockPack: null });
  // S16: no source and no help link on the page, a help page in the pack: a card with the agency help, its kind and its source line
  await setLocal({ mockPack: PACK });
  tab = await open('kosong.html');
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[NOSRC]'] });
  await askTyped(page, sw, origin, 'help please');
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'text' && x.card, 10000);
  check(!!o && o.card.eyebrow === 'Help' && o.card.title === 'Immigration help' && o.card.src === 'Source: Immigration' && o.card.href === 'https://www.imi.gov.my/help' && o.card.goLabel === 'Open the official page',
    `S16: the not-found card says Help, "Immigration help", names the agency index entry as its source, and offers the official page (${o?.card?.eyebrow} / ${o?.card?.title} / ${o?.card?.src} / ${o?.card?.href})`);
  await setLocal({ mockPack: null });
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SRC:https://evil.example.com/x|2025-01-01][SHOW:Where][SHOW:Here] Ask there.'] });
  await askTyped(page, sw, origin, 'where');
  o = await waitOverlay(page, (x) => x.bubble?.kind === 'text', 10000);
  check(!!o && !/evil/.test(o.card?.href || '') && /couldn't find/.test(o.bubble.text), 'A17: a model-written address renders no button, only "couldn\'t find"');
  await page.locator('.card .ghost[aria-label="Close"]').click().catch(() => {});

  // ---- Malay: every label of the card ----
  await setLocal({ lang: 'ms', mockPack: PACK });
  tab = await open('index.html');
  const ef3 = await firstLink(tab, / link "Perkhidmatan e-Filing"/);
  o = await ask(`[SRC:https://www.imi.gov.my/passport|2020-01-01][VIEW:card][SHOW:3 dokumen][SHOW:MyKad anda][SHOW:Pasport lama][FOR:pasport] Bawa ini. [POINT:${ef3}]`);
  await page.locator('.card .item').nth(0).dispatchEvent('click');
  o = await overlay(page);
  check(o.card.eyebrow.startsWith('Apa perlu dibawa') && /1 daripada 2 selesai/.test(o.card.eyebrow) && o.card.sub === 'Untuk pasport anda' && o.card.shrinkLabel === 'Kecilkan' && o.card.goLabel === 'Buka laman rasmi', `Malay: eyebrow kind, progress, the "Untuk ... anda" line, icon labels and the button (${o.card.eyebrow}; ${o.card.sub}; ${o.card.goLabel})`);
  const eb = await page.evaluate(() => {
    const sr = document.getElementById('__tt_overlay').shadowRoot, k = sr.querySelector('.eb-text .kind').getBoundingClientRect(), p = sr.querySelector('.eb-text .prog')?.getBoundingClientRect();
    return { kindH: k.height, progOk: !!p && (Math.abs(p.top - k.top) < 4 || p.top >= k.bottom - 1), fact: getComputedStyle(sr.querySelector('.fact')).fontSize, ebH: sr.querySelector('.eb-text').getBoundingClientRect().height };
  });
  check(eb.kindH < 30 && eb.progOk && eb.fact === '28px', `M1: the Malay eyebrow keeps the kind on one line and the progress beside or below it, and the big fact stays 28 px (kind ${Math.round(eb.kindH)} px high, block ${Math.round(eb.ebH)} px)`);
  await page.locator('.card .ghost[aria-label="Kecilkan"]').click();
  await sleep(300);
  o = await overlay(page);
  check(/3 dokumen/.test(o.mini?.text) && /1 daripada 2/.test(o.mini?.text) && o.mini.label === 'Buka senarai semak', `Malay: the shrunk pill (${o.mini?.text})`);
  await setLocal({ lang: 'en' });
  await page.locator('.mini').click().catch(() => {});

  // ======== S07, A10: the thinking pill's status words ========
  await setLocal({ lang: 'en', mockPack: null });
  await sw.evaluate(() => { self.tt.wordLog.length = 0; });
  tab = await open('index.html');
  const ef4 = await firstLink(tab, / link "Perkhidmatan e-Filing"/);
  const wordsRun = async (extra, reply = `[SHOW:Here.] This is it. [POINT:${ef4}]`, q = 'where is it') => {
    await sw.evaluate(() => { self.tt.wordLog.length = 0; });
    await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [reply], mockDelayMs: 900, voiceOn: false, ...extra });
    await askTyped(page, sw, origin, q);
    await waitOverlay(page, (x) => x.marks, 12000);
    await sleep(200);
    return wordLog();
  };
  let log = await wordsRun({});
  let events = log.filter((r) => r.event).map((r) => r.event), shown = log.filter((r) => r.kind === 'shown');
  check(events.join() === 'read-page,chat-request,first-content' && !events.includes('fetch-pack') && !events.includes('fetch-linked'), `A10: a run with no fetch logs read-page, chat-request and first-content only (${events})`);
  check(shown.map((r) => r.word).join() === 'reading,thinking,answering', `A10: the words shown are in event order, and never "checking" without a fetch (${shown.map((r) => r.word)})`);
  const reqAt = log.find((r) => r.event === 'chat-request')?.t, firstAt = log.find((r) => r.event === 'first-content')?.t;
  check(reqAt && firstAt - reqAt >= 850, `A10: "answering" waits for the first answer text: ${firstAt - reqAt} ms after the request, the mock holds the reply 900 ms`);
  check(shown.length === 3 && shown.every((s, i) => i === 0 || s.t - shown[i - 1].t >= 390), `A10: each word stays at least 400 ms (${shown.map((s, i) => (i ? s.t - shown[i - 1].t : 0)).join(', ')} ms apart)`);
  check(shown.every((s) => log.some((r) => r.event && r.word === s.word && r.t <= s.t)), 'A10: every word shown came from a logged pipeline event that happened before it');
  log = await wordsRun({ mockPack: PACK, mockPackDelayMs: 1300 });
  events = log.filter((r) => r.event).map((r) => r.event); shown = log.filter((r) => r.kind === 'shown');
  check(events.includes('fetch-pack') && shown.map((r) => r.word).join() === 'reading,checking,thinking,answering', `A10: with a real pack fetch, "checking" is shown between reading and thinking (${events}; ${shown.map((r) => r.word)})`);
  check(shown.every((s, i) => i === 0 || s.t - shown[i - 1].t >= 390), 'A10: each of the three words stays at least 400 ms');
  await setLocal({ mockPack: null, mockPackDelayMs: 0 });
  const pill = await (async () => { await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:Here.] Words.'], mockDelayMs: 900 }); await askTyped(page, sw, origin, 'what is this page'); return waitOverlay(page, (x) => x.bubble?.kind === 'thinking' && x.bubble.word, 4000); })();
  check(!!pill && /^[a-z …,]+…$/.test(pill.bubble.word) && !pill.bubble.transcript, `S07: the pill shows one lowercase word and no question text (${pill?.bubble?.word}; ${pill?.bubble?.transcript})`);
  await sleep(1500);
  await page.keyboard.press('Escape');
  await setLocal({ mockDelayMs: 0, voiceOn: true });
  info(`word strings: ${['wordHearing', 'wordReading', 'wordChecking', 'wordThinking', 'wordAnswering', 'wordNewPage'].map((k) => STR.en[k]).join(' | ')}`);
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

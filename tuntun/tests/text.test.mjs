// Point-at-text test: page map text blocks, redaction, spotlight. Mock ILMU. Run from tuntun/: node tests/text.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { until, sleep, reporter } from './_harness/util.mjs';
import { prepare } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const SECRETS = ['900101', '14-5678', '345 6789', 'ahmad@example.my', '777000111222', 'ZXQ-EDIT'];

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir);
const local = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);

// Overlay state as the user sees it (the shadow root is open so tests can measure it).
const overlay = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay')?.shadowRoot;
  if (!sr) return null;
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
  return {
    spots: [...sr.querySelectorAll('.spot')].map((e) => ({ ...box(e), pop: e.classList.contains('pop'), anims: e.getAnimations().length })),
    holes: sr.querySelectorAll('.holes rect').length,
    dim: getComputedStyle(sr.querySelector('.dim')).display !== 'none',
    ringShown: getComputedStyle(sr.querySelector('.ring')).display !== 'none',
    think: getComputedStyle(sr.querySelector('.bubble')).display !== 'none' && !!sr.querySelector('.bubble .dots'), // the Thinking status bubble
    thinkAnims: sr.querySelector('.bubble').getAnimations({ subtree: true }).length,
    thinkText: sr.querySelector('.bubble').innerText,
    cursorShown: sr.querySelector('.buddy').classList.contains('on'), // the buddy
    bubble: getComputedStyle(sr.querySelector('.bubble')).display === 'none' ? null : { ...box(sr.querySelector('.bubble')), text: sr.querySelector('.bubble').textContent },
    words: [sr.querySelector('.bubble'), sr.querySelector('.card')].filter((e) => getComputedStyle(e).display !== 'none').map((e) => e.textContent.trim()).join(''), // all text drawn on the page
  };
});
// Client rects of the first occurrence of `q` inside the element matching `sel`.
const quoteRects = (page, sel, q) => page.evaluate(([s, qq]) => {
  const w = document.createTreeWalker(document.querySelector(s), NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const i = n.nodeValue.indexOf(qq);
    if (i < 0) continue;
    const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + qq.length);
    return [...r.getClientRects()].map((x) => ({ l: x.left, t: x.top, r: x.right, b: x.bottom }));
  }
  return null;
}, [sel, q]);
// every quote rect sits inside some spot, with at most `tol` px of overhang; spots are not much bigger either
const covered = (spots, rects, tol = 4, max = 14) => rects.length > 0 && rects.every((q) =>
  spots.some((s) => s.l <= q.l + tol && s.t <= q.t + tol && s.r >= q.r - tol && s.b >= q.b - tol && s.l >= q.l - max && s.t >= q.t - max && s.r <= q.r + max && s.b <= q.b + max));
// wait until the zoom-in pulse has finished, so spot rects are at rest
const quiet = (o) => !!o && !o.spots.length && !o.ringShown && !o.dim;
const settled = (page) => until(async () => { const o = await overlay(page); return o?.spots.length && o.spots.every((s) => s.anims === 0) ? o : null; });

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/bayaran.html');
  await portal.bringToFront();
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  const getMap = () => until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));
  const idOf = (map, re) => map.text.split('\n').find((l) => /^\d+ text /.test(l) && re.test(l))?.split(' ')[0];
  const ask = async (reply, question = 'What is the individual limit for a payment?') => {
    await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'mock', mockIndex: 0, mockChatLog: [], mockScript: [reply] });
    await sw.evaluate(() => chrome.storage.session.clear());
    return sw.evaluate(async ([q, t]) => (await self.tt.turn({ question: q, tabId: t })).pointed, [question, tabId]);
  };

  // ---- page map ----
  const map = await getMap();
  const lines = map.text.split('\n');
  const limitId = idOf(map, /RM5,000 sehari/), rowId = idOf(map, /Kad debit \| RM2\.50 \| RM5,000/);
  check(!!limitId && / inview$/.test(lines.find((l) => l.startsWith(limitId + ' '))), `map has the limit paragraph as ${limitId}, in view: ${lines.find((l) => l.startsWith(limitId + ' '))?.slice(0, 90)}`);
  check(/^\d+ text "Had transaksi individu ialah RM5,000 sehari\./.test(lines.find((l) => l.startsWith(limitId + ' '))) && /@\d+,\d+ \d+x\d+ inview$/.test(lines.find((l) => l.startsWith(limitId + ' '))), 'text line format: <id> text "..." @x,y wxh inview');
  const ids = lines.map((l) => l.split(' ')[0]).filter((x) => /^\d+$/.test(x));
  check(new Set(ids).size === ids.length && /^\d+$/.test(limitId), `one id space: every map line has its own plain number (${ids.length} numbered lines, ${new Set(ids).size} different; the limit text is ${limitId})`);
  const elemIds = lines.filter((l) => /^\d+ (?!text )/.test(l)).map((l) => +l.split(' ')[0]);
  check(elemIds.length > 0 && +limitId > Math.max(...elemIds), `text lines are numbered after the elements (last element ${Math.max(...elemIds)}, first text line ${limitId})`);
  check(!!rowId, `a table row is one text block with cells joined by " | " (${rowId})`);
  check(!!idOf(map, /You can pay by FPX or debit card/), 'the English sentence is a text block');
  const order = lines.filter((l) => /^\d+ text /.test(l));
  const firstOff = order.findIndex((l) => !/ inview$/.test(l)), lastIn = order.map((l) => / inview$/.test(l)).lastIndexOf(true);
  check(firstOff === -1 || lastIn < firstOff, `in-view text lines come before off-screen ones (last in-view #${lastIn}, first off-screen #${firstOff})`);
  const contact = lines.find((l) => /Pegawai bertugas/.test(l));
  check(!!contact && contact.includes('[redacted]') && /Ahmad bin Ali/.test(contact), `contact line keeps the words, redacts the numbers: ${contact?.slice(0, 120)}`);
  check(SECRETS.every((x) => !map.text.includes(x)), 'no fake IC, phone, email, textarea text or contenteditable text in the map');
  check(!map.text.includes('9876'), 'the typed/prefilled input value is not in the map');
  check(map.text.length <= 8300, `map stays near the cap (${map.text.length} chars)`);
  check(!!lines.find((l) => /^\d+ text "Tarikh akhir bayaran ialah 31 Disember 2025/.test(l)) && !/ inview$/.test(lines.find((l) => /Tarikh akhir bayaran/.test(l))), 'off-screen paragraph is listed, not in view');
  check(!/RM5,000|31 Disember 2025/.test(map.title), 'title is plain');

  // ---- spotlight on the whole text line the model points at ----
  let pointed = await ask(`[SRC:page]Had individu ialah RM5,000 sehari. [POINT:${limitId}]`);
  check(pointed?.ok && pointed.spots > 0, `[POINT:${limitId}] points at the text line (spots=${pointed?.spots})`);
  const chat = JSON.stringify((await local('mockChatLog')).mockChatLog);
  check(SECRETS.every((x) => !chat.includes(x)) && chat.includes('[redacted]'), 'mock chat request has no fake IC, phone, email or field text, and shows [redacted]');
  check(/Reply in English/.test((await local('mockChatLog')).mockChatLog[0][0].content) && /\[POINT:<id>\] or \[POINT:none\]/.test((await local('mockChatLog')).mockChatLog[0][0].content), 'system prompt says English and documents the one POINT tag');
  let ov = await until(() => overlay(portal).then((o) => (o?.spots.length ? o : null)));
  check(ov.spots.some((s) => s.pop && s.anims > 0), 'zoom-in pulse runs on a fresh spotlight');
  ov = await settled(portal);
  let q = await quoteRects(portal, '#limit', 'RM5,000 sehari');
  check(!!ov && covered(ov.spots, q, 4, 1e6), `spotlight cutout contains the words rect within 4 px (${JSON.stringify(ov?.spots.map((s) => [s.l, s.t, s.r, s.b].map(Math.round)))} vs ${JSON.stringify(q.map((s) => [s.l, s.t, s.r, s.b].map(Math.round)))})`);
  check(ov.dim && ov.holes === ov.spots.length && !ov.ringShown, `dim mask on with ${ov.holes} hole(s) for ${ov.spots.length} spot(s); the element ring is hidden`);
  const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  check(ov.words.startsWith('Had individu ialah RM5,000 sehari.') && ov.bubble?.text === 'Had individu ialah RM5,000 sehari.' && ov.cursorShown, `the only text on the page is the bubble, showing SPEAK because the reply has no SHOW tag (plus the source line, since a fact needs [SRC:page]) ("${ov.words}")`);
  check(ov.bubble && !ov.spots.some((s) => hit(ov.bubble, s)), 'the bubble does not cover the spotlight');
  const hl = await portal.evaluate(() => (CSS.highlights ? CSS.highlights.has('tuntun-spot') : 'unsupported'));
  info(`CSS highlight registered (seen from the page world): ${hl}`);

  // ---- the spotlight covers the whole line ----
  const whole = await portal.evaluate(() => {
    const r = document.createRange(); r.selectNodeContents(document.querySelector('#limit'));
    return [...r.getClientRects()].map((x) => ({ l: x.left, t: x.top, r: x.right, b: x.bottom }));
  });
  check(whole.every((w) => ov.spots.some((sp) => sp.l <= w.l + 4 && sp.t <= w.t + 4 && sp.r >= w.r - 4 && sp.b >= w.b - 4)), `the spotlight covers the whole paragraph (${ov.spots.length} spot(s))`);

  // ---- table row: the whole row; follows scrolling ----
  pointed = await ask(`[SRC:page]Had kad debit ialah RM5,000. [POINT:${rowId}]`);
  check(pointed?.ok, `a table row block (${rowId}) can be pointed at`);
  ov = await settled(portal);
  q = await quoteRects(portal, '#row-kad td:last-child', 'RM5,000');
  check(covered(ov.spots, q, 4, 1e6), 'row: the spotlight covers the cell text');
  await portal.evaluate(() => window.scrollBy(0, 200));
  await sleep(300);
  q = await quoteRects(portal, '#row-kad td:last-child', 'RM5,000');
  ov = await overlay(portal);
  check(Math.round(q[0].t) < 400 && covered(ov.spots, q, 4, 1e6), `after scrolling 200 px the spotlight is still on the words (text top ${Math.round(q[0].t)}, spot top ${Math.round(ov.spots[0].t)})`);
  const scrolled = await portal.evaluate(() => scrollY);
  check(scrolled === 200, `page scrolled by exactly 200 px (${scrolled})`);

  // ---- Escape and click clear it ----
  await portal.keyboard.press('Escape');
  check(!!(await until(async () => quiet(await overlay(portal)))), 'Escape clears the spotlight');
  await ask(`[SRC:page]Ya. [POINT:${rowId}]`);
  await until(() => overlay(portal).then((o) => o?.spots.length));
  await portal.mouse.click(5, 300);
  check(!!(await until(async () => quiet(await overlay(portal)))), 'a click anywhere clears the spotlight');
  await ask(`[SRC:page]Ya. [POINT:${rowId}]`);
  await until(() => overlay(portal).then((o) => o?.spots.length));
  await sw.evaluate(() => chrome.storage.local.set({ mockScript: ['Soalan baru, tiada petunjuk.'], mockIndex: 0 }));
  await sw.evaluate(async ([q2, t]) => self.tt.turn({ question: q2, tabId: t }), ['Another question', tabId]);
  const after = await until(async () => { const x = await overlay(portal); return x?.bubble?.text === 'Soalan baru, tiada petunjuk.' ? x : null; });
  check(after && quiet(after) && !after.think, 'the next question clears the spotlight and shows its words in the bubble');

  // ---- off-screen text: smooth scroll brings it into view ----
  await portal.evaluate(() => window.scrollTo(0, 0));
  const farMap = await getMap();
  const farId = idOf(farMap, /Tarikh akhir bayaran/);
  pointed = await ask(`[SRC:page]Tarikh akhir ialah 31 Disember 2025. [POINT:${farId}]`);
  check(pointed?.ok, `off-screen quote (${farId}) accepted`);
  const seen = await until(async () => {
    const r = await quoteRects(portal, '#far', '31 Disember 2025');
    const o = await overlay(portal);
    return r && o?.spots.length && r[0].t > 0 && r[0].b < 720 && covered(o.spots, r, 4, 1e6) ? { r, y: await portal.evaluate(() => scrollY) } : null;
  }, 5000);
  check(!!seen, `page scrolled until the words are in view and the spotlight is on them (scrollY ${seen?.y})`);
  await portal.keyboard.press('Escape');

  // ---- reduced motion: no pulse, no smooth scroll ----
  await portal.emulateMedia({ reducedMotion: 'reduce' });
  await portal.evaluate(() => window.scrollTo(0, 0));
  await getMap();
  await ask(`[SRC:page]Ya. [POINT:${farId}]`);
  ov = await until(() => overlay(portal).then((o) => (o?.spots.length ? o : null)));
  check(ov.spots.every((s) => !s.pop && s.anims === 0), 'prefers-reduced-motion: no zoom-in pulse');
  const y0 = await portal.evaluate(() => scrollY);
  check(y0 > 300, `prefers-reduced-motion: scrolled at once (scrollY ${y0})`);
  await portal.emulateMedia({ reducedMotion: 'no-preference' });

  // ---- waiting animation while the model works ----
  await portal.evaluate(() => window.scrollTo(0, 0));
  await getMap();
  await sw.evaluate(() => chrome.storage.session.clear());
  await sw.evaluate((s) => chrome.storage.local.set(s), { mockIndex: 0, mockDelayMs: 1500, mockScript: [`[SRC:page]Tarikh akhir ialah di sini. [POINT:${farId}]`] });
  const slow = sw.evaluate(async ([q2, t]) => (await self.tt.turn({ question: q2, tabId: t })).pointed, ['When is the deadline?', tabId]);
  const wait = await until(() => overlay(portal).then((o) => (o?.think ? o : null)), 1200);
  check(!!wait && wait.thinkAnims > 0 && /Thinking/.test(wait.thinkText) && /When is the deadline\?/.test(wait.thinkText) && wait.cursorShown && wait.spots.length === 0, `while waiting: the Thinking bubble with the question (${wait?.thinkAnims} animations), the buddy is there, no stale spotlight`);
  const got = await slow;
  check(got?.ok, 'the answer arrives after the delay');
  ov = await settled(portal);
  check(!!ov && !ov.think && ov.cursorShown, 'the Thinking bubble is replaced by the answer and the spotlight');
  await sw.evaluate(() => chrome.storage.local.set({ mockDelayMs: 0 }));
  await portal.keyboard.press('Escape');
  await sw.evaluate((s) => chrome.storage.local.set(s), { mockIndex: 0, mockDelayMs: 600, mockScript: ['Nothing to point at now.'] });
  const none = sw.evaluate(async ([q2, t]) => (await self.tt.turn({ question: q2, tabId: t })), ['Hello?', tabId]);
  check(!!(await until(() => overlay(portal).then((o) => o?.think), 1200)), 'the Thinking bubble shows for a reply with no pointer too');
  await none;
  const none2 = await until(async () => { const x = await overlay(portal); return x?.bubble?.text === 'Nothing to point at now.' ? x : null; });
  check(none2 && !none2.think && !none2.ringShown && none2.spots.length === 0, 'it is replaced by the words alone when the reply has nothing to point at');
  await sw.evaluate(() => chrome.storage.local.set({ mockDelayMs: 0 }));

  // ---- stale id: reports an error, does not throw ----
  const stale = await ask('[SRC:page]Ya. [POINT:999]');
  check(stale && stale.ok === false && /999/.test(stale.error), `unknown id gives a clear error (${stale?.error})`);
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

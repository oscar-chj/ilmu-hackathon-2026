// C6 grounded answers, mock ILMU: source order, linked pages (same host only, no cookies, redacted), the knowledge pack, the
// "couldn't find that" path (S15), the source and date on the card (S12), "Checking official pages" (S07), field hints and
// the longer page text. Run from tuntun/: node tests/grounded.test.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, waitOverlay, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

// A small fixture server that keeps a request log (path and Cookie header) and can slow a page down.
const requests = [];
const slow = { '/panduan-be.html': 1500 };
const server = http.createServer((req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  requests.push({ path: p, cookie: req.headers.cookie || '' });
  const file = path.join(fixDir, p);
  if (!file.startsWith(fixDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  setTimeout(() => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(file).pipe(res); }, slow[p] || 0);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const MON = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const today = new Date().toISOString().slice(0, 10);
const todayText = `${+today.slice(8)} ${MON[+today.slice(5, 7) - 1]} ${today.slice(0, 4)}`;

const PACK = {
  tasks: [{ id: 'lhdn-be', title: 'File BE', agency: 'LHDN (HASiL)', helpLabel: 'HASiL Helpdesk', helpUrl: 'https://www.hasil.gov.my/en/hubungi-kami/meja-bantuan-hasil/' }],
  entries: [{ id: 'lhdn-late', task: 'lhdn-be', url: 'https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/', fetchedAt: '2025-12-03', title: 'Late payment, HASiL', lang: 'en',
    facts: [{ id: 'f1', kind: 'penalty', text: 'Late payment of tax adds 10% to the unpaid amount.' }] }],
};
const LATE_URL = PACK.entries[0].url;

try {
  await prepare(sw);
  await context.addCookies([{ name: 'sid', value: 'topsecret-cookie', url: origin }]);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  const open = async (name) => {
    await sw.evaluate(() => chrome.storage.session.remove('guide')); // else the new page would continue the last question by itself (auto-continue)
    await portal.goto(`${origin}/${name}`);
    await portal.bringToFront();
    await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
    return sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  };
  let tabId = await open('portal.html');
  const getMap = () => until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));

  // ---- source 1: the page. Longer text, field hints, tooltips, links ----
  const map = await getMap();
  const line = (re) => map.text.split('\n').find((l) => re.test(l)) || '';
  const longLine = line(/^\d+ text "Permohonan pembaharuan/);
  check(longLine.includes('LONG-END-MARKER') && longLine.length > 350, `a long paragraph reaches the model whole (${longLine.length} chars; it was cut at 160)`);
  const icLine = line(/ textbox "No\. kad pengenalan"/);
  check(/hint:"Masukkan 12 digit tanpa sengkang\. \/ Tanpa sengkang \/ cth: 12 digit"/.test(icLine) && /filled/.test(icLine) && !icLine.includes('900101'), `a field line carries aria-describedby, title and placeholder, and says "filled", not the value (${icLine.slice(0, 150)})`);
  check(/ button "Hantar" hint:"Hantar permohonan anda"/.test(line(/ button "Hantar"/)), 'a tooltip attribute (data-tooltip) is a hint too');
  check(Array.isArray(map.links) && map.links.some((l) => l.href === `${origin}/panduan-be.html` && l.text === 'Panduan Borang BE') && !map.links.some((l) => /evil/.test(l.href)), `the map lists links to its own host only (${map.links?.length} links)`);

  // Ask, then wait for the answer bubble (and the ring when the answer points).
  const ask = async (replies, question, { pointed = true, wait } = {}) => {
    await setLocal({ provider: 'mock', mockIndex: 0, mockChatLog: [], mockScript: replies, mockTtsLog: [], mockPackLog: [] });
    requests.length = 0;
    await sw.evaluate(() => chrome.storage.session.remove('guide'));
    // The user's checklist stays on the page between answers; each ask here starts without one.
    await portal.evaluate(() => document.getElementById('__tt_overlay')?.shadowRoot.querySelector('.card .ghost[aria-label="Close"]')?.click());
    await askTyped(portal, sw, origin, question);
    await until(async () => (await local('mockIndex')).mockIndex >= replies.length, 10000);
    return waitOverlay(portal, wait || ((o) => (/\[VIEW:card\]/.test(replies.join('')) ? !!o.card : o.bubble?.kind === 'text' && o.bubble.text) && (!pointed || o.ring)), 12000);
  };
  const chatLog = async () => (await local('mockChatLog')).mockChatLog;
  const lastUser = (call) => call.at(-1).content;
  const idOf = (re) => map.text.split('\n').find((l) => re.test(l)).split(' ')[0];
  const panduan = idOf(/ link "Panduan Borang BE"/), help = idOf(/ link "Hubungi Kami"/), btn = idOf(/ button "Hantar"/);

  // ---- an answer from the page: one model call, no fetch, the page comes before the sources in the message ----
  await setLocal({ mockPack: PACK });
  let o = await ask([`[SRC:page][SHOW:Closing date][SHOW:30 April] The form is due by 30 April. [POINT:${btn}]`], 'when is the closing date for the form');
  let calls = await chatLog();
  let um = lastUser(calls[0]);
  check(calls.length === 1 && !requests.some((r) => r.path === '/panduan-be.html'), 'an answer found on the page costs one model call and no page fetch');
  check(um.indexOf('PAGE MAP:') < um.indexOf('OFFICIAL SOURCES') && um.indexOf('OFFICIAL SOURCES') < um.indexOf('when is the closing date'), 'source order in the message: the page map, then the official sources, then the question');
  check(um.includes('[S1] Late payment, HASiL | https://www.hasil.gov.my/en/individu/bayaran/kenaikan-cukai-lewat-bayar/ | fetched 2025-12-03 | page language: en') && um.includes('  - Late payment of tax adds 10%'), 'the pack entry is in the message with its URL and fetch date');
  check(o.card?.src === `Source: This page · ${todayText}` && o.bubble?.text === 'Click this' && !o.bubble?.src, `S12: a two-line answer that points at an element shows its fact as a card with "This page" and today's date; the bubble is the label (${o.card?.src})`);

  // ---- an answer from the knowledge pack: our date, a link, no fetch ----
  o = await ask([`[SRC:${LATE_URL}|1999-01-01][SHOW:Late payment][SHOW:10% is added] Paying late adds ten percent. [POINT:${btn}]`], 'what is the late payment penalty');
  calls = await chatLog();
  check(calls.length === 1 && o.card?.src === 'Source: Late payment, HASiL · 3 Dec 2025' && o.card.href === LATE_URL && o.bubble?.text === 'Click this' && !o.bubble?.src, `S12: a pack answer that points at an element shows its source on the card, as a link; the bubble is the label (${o.card?.src})`);

  // ---- a card answer (3 SHOW lines) keeps its source on the card, not in the bubble ----
  o = await ask([`[SRC:${LATE_URL}|1999-01-01][VIEW:card][SHOW:Late payment][SHOW:10% is added][SHOW:Late payment of tax adds 10% to the unpaid amount] Paying late adds ten percent. [POINT:${btn}]`], 'what is the late payment penalty', { wait: (x) => x.card?.src });
  check(o.card?.src === 'Source: Late payment, HASiL · 3 Dec 2025' && !o.bubble?.src, `S12: a 3-line answer shows its source on the card and not in the bubble (card: ${o.card?.src}; bubble: "${o.bubble?.src ?? ''}")`);

  // ---- source 2: linked pages. Pass 1 finds nothing, so the worker fetches the same-host page the question points at ----
  const DOC = `${origin}/panduan-be.html`;
  const reply2 = `[SRC:${DOC}|2001-01-01][VIEW:card][SHOW:Documents][SHOW:MyKad][SHOW:Payslip][SHOW:EA form] You need three documents, and I put them on screen. [POINT:${panduan}]`;
  await setLocal({ mockPackDelayMs: 0 });
  const p = ask(['[NOSRC]', reply2], 'apakah dokumen borang BE');
  o = await waitOverlay(portal, (x) => /checking official pages…/.test(x.bubble?.all || ''), 6000);
  check(!!o, 'S07: "checking official pages…" shows while the linked page is fetched');
  o = await p;
  calls = await chatLog();
  const fetched = requests.filter((r) => r.path === '/panduan-be.html');
  check(calls.length === 2 && fetched.length === 1, `pass 2: two model calls and the linked page fetched once (${calls.length} calls, ${fetched.length} fetches)`);
  check(!requests.some((r) => /logout|\.pdf|bantuan/.test(r.path)), `only the relevant link was fetched, not logout, the PDF or the help page (${requests.map((r) => r.path).join(' ')})`);
  check(fetched[0]?.cookie === '', `the linked page is fetched without cookies (Cookie header: "${fetched[0]?.cookie}")`);
  const um2 = lastUser(calls[1]), at = (s) => um2.indexOf(s);
  check(at('[S1] Panduan Borang BE & dokumen | ' + DOC) > 0 && at('[S2] Late payment, HASiL') > at('[S1]') && at('PAGE MAP:') < at('[S1]'), 'source order on pass 2: the page map, the linked page, then the pack');
  check(um2.includes('Sila sediakan MyKad, penyata gaji') && !/900101|ahmad@example|777000111222|SCRIPT-SECRET|NAV-SECRET|FOOTER-SECRET/.test(JSON.stringify(calls[1])) && !um2.includes('[redacted]'),
    'the fetched page reaches the model with IC, e-mail and digit runs removed, its phone number kept, and without its scripts, menus and footer');
  check(o.card?.title === 'Documents' && o.card.items.join('|') === 'MyKad|Payslip|EA form' && o.card.src === `Source: Panduan Borang BE & dokumen · ${todayText}`, `S12: the card lists the documents with the linked page as source and today's date (${o.card?.src})`);
  const sec = (await local('mockTtsLog')).mockTtsLog;
  check(sec.length === 1 && /three documents/.test(sec[0]), 'only the answer that was shown is spoken');

  // ---- links to other hosts are never fetched ----
  const ev = (await local('mockChatLog')).mockChatLog.flat().map((m) => m.content).join('\n');
  check(!requests.some((r) => /evil/.test(r.path)) && !ev.includes('evil.example.com'), 'a link to another host is neither fetched nor shown to the model');

  // ---- S15: not found ----
  const NF = "I couldn't find that on the official pages.";
  o = await ask(['[NOSRC]'], 'berapa denda lewat');
  calls = await chatLog();
  check(calls.length === 1 && !requests.some((r) => r.path !== '/portal.html' && r.path !== '/favicon.ico' && r.path !== '/'), 'no link matches, so nothing is fetched and the model is asked once');
  check(o.bubble.text === `${NF} This link reaches LHDN (HASiL) help.` && !o.card, `S15: Tuntun says it couldn't find it and names the help link (${o.bubble?.text})`);
  const hl = await portal.evaluate(() => { const r = document.getElementById('help').getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  await sleep(400); // the marks close in for 250 ms
  const mk = (await overlay(portal)).marks;
  check(!!mk && Math.abs(mk.l - (hl.l - 6)) < 4 && Math.abs(mk.t - (hl.t - 6)) < 4 && Math.abs(mk.r - (hl.r + 6)) < 4, 'S15: the corner marks are on the page\'s own "Hubungi Kami" link');
  check((await local('mockTtsLog')).mockTtsLog.at(-1) === `${NF} This link reaches LHDN (HASiL) help.`, 'S15: the same words are spoken');

  await setLocal({ lang: 'ms' });
  o = await ask(['[NOSRC]'], 'berapa denda lewat');
  check(o.bubble.text === 'Saya tidak jumpa maklumat itu di laman rasmi. Pautan ini untuk bantuan LHDN (HASiL).', `S15 in Malay (${o.bubble?.text})`);
  await setLocal({ lang: 'en' });

  // answers that name no usable source are not shown and not spoken: a card without a source, a source we did not give
  o = await ask([`[SHOW:Documents][SHOW:MyKad][SHOW:Passport] You need your MyKad and passport. [POINT:${btn}]`], 'what documents do I need');
  check(o.bubble.text.startsWith(NF) && !o.card && (await local('mockTtsLog')).mockTtsLog.every((x) => !/MyKad and passport/.test(x)), `a card of facts with no source is replaced by "couldn't find" and never spoken (${o.bubble?.text})`);
  o = await ask(['[SRC:https://www.hasil.gov.my/en/made-up|2026-01-01][SHOW:Fee][SHOW:RM99] The fee is RM99.'], 'how much is the fee');
  check(o.bubble.text.startsWith(NF) && !o.card, 'a made-up source URL, even on *.gov.my, is not accepted');

  // ---- S15 without a help link on the page: the agency's help page from the pack, as a link the user clicks ----
  tabId = await open('kosong.html');
  o = await ask(['[NOSRC]'], 'berapa denda lewat', { pointed: false, wait: (x) => x.bubble?.text && x.card });
  check(o.bubble.text === `${NF} Here is LHDN (HASiL) help.` && o.card.title === 'LHDN (HASiL) help' && o.card.eyebrow === 'Help' && o.card.src === 'Source: LHDN (HASiL)' && o.card.items.length === 0, `S15: with no help link on the page the bubble says it and a card shows the agency help, its kind and its source (${o.card?.title}; ${o.card?.eyebrow}; ${o.card?.src})`);
  await sleep(300); // the card slides in for 200 ms
  const [vw, vh] = await portal.evaluate(() => [innerWidth, innerHeight]), c2 = (await overlay(portal)).card;
  check(Math.abs(c2.r - (vw - 16)) <= 1 && Math.abs(c2.b - (vh - 16)) <= 1 && c2.l >= 0 && c2.t >= 0, `S15: with no marks the card sits in the bottom-right corner, 16 px from the right and bottom edges (card ${Math.round(c2.l)},${Math.round(c2.t)} to ${Math.round(c2.r)},${Math.round(c2.b)})`);
  const cardLink = await portal.evaluate(() => { const a = document.getElementById('__tt_overlay').shadowRoot.querySelector('.card a.go'); return { text: a?.textContent.trim(), href: a?.href, target: a?.target }; });
  check(cardLink.text === 'Open the official page' && cardLink.href === PACK.tasks[0].helpUrl && cardLink.target === '_blank', `S15: the card has an "Open the official page" button to the agency help page, opened only by a click (${cardLink.href})`);
  await setLocal({ mockPack: null });
  o = await ask(['[NOSRC]'], 'berapa denda lewat', { pointed: false });
  check(o.bubble.text === NF && !o.card, 'S15: with no help link and no pack there is only the sentence, and no invented link');

  // ---- S07 also while the pack loads ----
  await setLocal({ mockPack: PACK, mockPackDelayMs: 700 });
  const q = ask(['[SRC:page][SHOW:Hello] Hello there.'], 'hello', { pointed: false });
  o = await waitOverlay(portal, (x) => /checking official pages…/.test(x.bubble?.all || ''), 6000);
  check(!!o, 'S07: "checking official pages…" shows while the knowledge pack loads');
  await q;
  await setLocal({ mockPackDelayMs: 0 });
  info(`requests seen by the fixture server: ${requests.length}`);
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

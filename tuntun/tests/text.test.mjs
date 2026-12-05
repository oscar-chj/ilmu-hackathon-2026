// Point-at-text test: page map text blocks, redaction, spotlight. Mock ILMU. Run from tuntun/: node tests/text.test.mjs
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { until, sleep, reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay as readOverlay } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const SECRETS = ['900101', '14-5678', 'ahmad@example.my', '777000111222', 'ZXQ-EDIT'];

const { server, origin } = await serveDir(fixDir);
const { context, sw } = await launchWithExtension(extDir);
const local = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);

// Overlay state as the user sees it (the shadow root is open so tests can measure it), adapted from the shared reader in _harness/onpage.mjs.
const overlay = async (page) => {
  const o = await readOverlay(page);
  if (!o) return null;
  const b = o.bubble;
  return {
    marks: o.marks, spots: o.marks ? [o.marks] : [], // the four corner marks' box (the box around the whole text line)
    corners: o.marks?.corners ?? 0, visible: o.visible,
    think: b?.kind === 'thinking', thinkText: b?.all ?? '', thinkWord: b?.word ?? '',
    buddyShown: o.buddy.on,
    bubble: b && (b.kind === 'text' || b.kind === 'error') ? { ...b, text: b.text } : null,
    words: [b?.kind === 'text' || b?.kind === 'error' ? b.all : '', o.card ? 'card' : ''].filter(Boolean).join(''), // all text drawn on the page
  };
};// Client rects of the first occurrence of `q` inside the element matching `sel`.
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
// every quote rect sits inside the marks' box (the corners frame the whole text line, 6 px outside it)
const covered = (spots, rects, tol = 4, max = 1e6) => rects.length > 0 && rects.every((q) =>
  spots.some((s) => s.l <= q.l + tol && s.t <= q.t + tol && s.r >= q.r - tol && s.b >= q.b - tol && s.l >= q.l - max && s.t >= q.t - max && s.r <= q.r + max && s.b <= q.b + max));
// nothing is marked any more
const quiet = (o) => !!o && !o.marks;
// wait until the corner marks have finished closing in (250 ms), so their box is at rest
const settled = (page) => until(async () => { const a = await overlay(page); if (!a?.marks) return null; await sleep(320); const b = await overlay(page); return b?.marks && Math.abs(b.marks.w - a.marks.w) < 0.5 ? b : null; });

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
  check(!!contact && contact.includes('345 6789') && !contact.includes('900101') && /Ahmad bin Ali/.test(contact), `contact line keeps the words and the phone number, drops the IC: ${contact?.slice(0, 120)}`);
  check(SECRETS.every((x) => !map.text.includes(x)), 'no fake IC, phone, email, textarea text or contenteditable text in the map');
  check(!map.text.includes('9876'), 'the typed/prefilled input value is not in the map');
  check(map.text.length <= 8300, `map stays near the cap (${map.text.length} chars)`);
  check(!!lines.find((l) => /^\d+ text "Tarikh akhir bayaran ialah 31 Disember 2025/.test(l)) && !/ inview$/.test(lines.find((l) => /Tarikh akhir bayaran/.test(l))), 'off-screen paragraph is listed, not in view');
  check(!/RM5,000|31 Disember 2025/.test(map.title), 'title is plain');

  // ---- spotlight on the whole text line the model points at ----
  let pointed = await ask(`[SRC:page]Had individu ialah RM5,000 sehari. [POINT:${limitId}]`);
  check(pointed?.ok && !!pointed.rect, `[POINT:${limitId}] points at the text line (rect=${JSON.stringify(pointed?.rect)})`);
  const chat = JSON.stringify((await local('mockChatLog')).mockChatLog);
  check(SECRETS.every((x) => !chat.includes(x)) && !chat.includes('[redacted]'), 'mock chat request has no fake IC, e-mail or field text, and no [redacted] marker');
  check(/Reply in English/.test((await local('mockChatLog')).mockChatLog[0][0].content) && /\[POINT:<id>\] or \[POINT:none\]/.test((await local('mockChatLog')).mockChatLog[0][0].content), 'system prompt says English and documents the one POINT tag');
  let ov = await settled(portal);
  let q = await quoteRects(portal, '#limit', 'RM5,000 sehari');
  check(!!ov && covered(ov.spots, q, 8), `the corner marks frame the words (6 px outside, within 8 px) (${JSON.stringify(ov?.spots.map((s) => [s.l, s.t, s.r, s.b].map(Math.round)))} vs ${JSON.stringify(q.map((s) => [s.l, s.t, s.r, s.b].map(Math.round)))})`);
  check(ov.corners === 4, `four corner marks (${ov.corners}), no dim mask or spotlight`);
  const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  check(ov.words.startsWith('Had individu ialah RM5,000 sehari.') && ov.bubble?.text === 'Had individu ialah RM5,000 sehari.' && !ov.buddyShown, `the only text on the page is the bubble, showing SPEAK because the reply has no SHOW tag (plus the source line, since a fact needs [SRC:page]) ("${ov.words}")`);
  check(ov.bubble && !ov.spots.some((s) => hit(ov.bubble, s)), 'the bubble does not cover the marks');


  // ---- the spotlight covers the whole line ----
  const whole = await portal.evaluate(() => {
    const r = document.createRange(); r.selectNodeContents(document.querySelector('#limit'));
    return [...r.getClientRects()].map((x) => ({ l: x.left, t: x.top, r: x.right, b: x.bottom }));
  });
  check(whole.every((w) => ov.spots.some((sp) => sp.l <= w.l + 4 && sp.t <= w.t + 4 && sp.r >= w.r - 4 && sp.b >= w.b - 4)), `the marks frame the whole paragraph (${ov.spots.length} spot(s))`);

  // ---- table row: the whole row; follows scrolling ----
  pointed = await ask(`[SRC:page]Had kad debit ialah RM5,000. [POINT:${rowId}]`);
  check(pointed?.ok, `a table row block (${rowId}) can be pointed at`);
  ov = await settled(portal);
  q = await quoteRects(portal, '#row-kad td:last-child', 'RM5,000');
  check(covered(ov.spots, q), 'row: the marks frame the cell text');
  await portal.evaluate(() => window.scrollBy(0, 200));
  await sleep(300);
  q = await quoteRects(portal, '#row-kad td:last-child', 'RM5,000');
  ov = await overlay(portal);
  check(Math.round(q[0].t) < 400 && covered(ov.spots, q, 8), `after scrolling 200 px the marks are still on the words (text top ${Math.round(q[0].t)}, spot top ${Math.round(ov.spots[0].t)})`);
  const scrolled = await portal.evaluate(() => scrollY);
  check(scrolled === 200, `page scrolled by exactly 200 px (${scrolled})`);

  // ---- Escape and click clear it ----
  await portal.keyboard.press('Escape');
  check(!!(await until(async () => quiet(await overlay(portal)))), 'Escape clears the marks');
  await ask(`[SRC:page]Ya. [POINT:${rowId}]`);
  await settled(portal);
  await portal.mouse.click(5, 300);
  check(!!(await until(async () => quiet(await overlay(portal)))), 'a click anywhere clears the marks');
  await ask(`[SRC:page]Ya. [POINT:${rowId}]`);
  await settled(portal);
  await sw.evaluate(() => chrome.storage.local.set({ mockScript: ['[SRC:page][SHOW:Soalan baru, tiada petunjuk.] Soalan baru, tiada petunjuk.'], mockIndex: 0 }));
  await sw.evaluate(async ([q2, t]) => self.tt.turn({ question: q2, tabId: t }), ['Another question', tabId]);
  const after = await until(async () => { const x = await overlay(portal); return x?.bubble?.text === 'Soalan baru, tiada petunjuk.' ? x : null; });
  check(after && quiet(after) && !after.think, 'the next question clears the marks and shows its words in the bubble');

  // ---- off-screen text: smooth scroll brings it into view ----
  await portal.evaluate(() => window.scrollTo(0, 0));
  const farMap = await getMap();
  const farId = idOf(farMap, /Tarikh akhir bayaran/);
  pointed = await ask(`[SRC:page]Tarikh akhir ialah 31 Disember 2025. [POINT:${farId}]`);
  check(pointed?.ok, `off-screen quote (${farId}) accepted`);
  const seen = await until(async () => {
    const r = await quoteRects(portal, '#far', '31 Disember 2025');
    const o = await overlay(portal);
    return r && o?.spots.length && r[0].t > 0 && r[0].b < 720 && covered(o.spots, r, 8) ? { r, y: await portal.evaluate(() => scrollY) } : null;
  }, 5000);
  check(!!seen, `page scrolled until the words are in view and the marks are on them (scrollY ${seen?.y})`);
  await portal.keyboard.press('Escape');

  // ---- reduced motion: no pulse, no smooth scroll ----
  await portal.emulateMedia({ reducedMotion: 'reduce' });
  await portal.evaluate(() => window.scrollTo(0, 0));
  await getMap();
  await ask(`[SRC:page]Ya. [POINT:${farId}]`);
  ov = await until(() => overlay(portal).then((o) => (o?.marks ? o : null)));
  check(!!ov && ov.corners === 4 && !ov.buddyShown, 'prefers-reduced-motion: the marks appear with no flight');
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
  check(!!wait && !/When is the deadline\?/.test(wait.thinkText) && !wait.buddyShown && wait.spots.length === 0, 'while waiting: the thinking pill shows no question text, no buddy yet, no stale marks');
  const got = await slow;
  check(got?.ok, 'the answer arrives after the delay');
  ov = await settled(portal);
  check(!!ov && !ov.think && !ov.buddyShown, 'the thinking pill is replaced by the answer and the marks');
  await sw.evaluate(() => chrome.storage.local.set({ mockDelayMs: 0 }));
  await portal.keyboard.press('Escape');
  await sw.evaluate((s) => chrome.storage.local.set(s), { mockIndex: 0, mockDelayMs: 600, mockScript: ['[SRC:page][SHOW:Nothing to point at now.] Nothing to point at now.'] });
  const none = sw.evaluate(async ([q2, t]) => (await self.tt.turn({ question: q2, tabId: t })), ['Hello?', tabId]);
  check(!!(await until(() => overlay(portal).then((o) => o?.think), 1200)), 'the thinking pill shows for a reply with no pointer too');
  await none;
  const none2 = await until(async () => { const x = await overlay(portal); return x?.bubble?.text === 'Nothing to point at now.' ? x : null; });
  check(none2 && !none2.think && !none2.marks && none2.spots.length === 0, 'it is replaced by the words alone when the reply has nothing to point at');
  await sw.evaluate(() => chrome.storage.local.set({ mockDelayMs: 0 }));

  // ---- stale id: reports an error, does not throw ----
  const stale = await ask('[SRC:page]Ya. [POINT:999]');
  check(stale && stale.ok === false && /999/.test(stale.error), `unknown id gives a clear error (${stale?.error})`);

  // ---- Part 1: strict form privacy mode (custom dropdowns, profile/summary tables, typed questions) ----
  await portal.evaluate(() => {
    const keep = document.getElementById('__tt_overlay');
    document.body.replaceChildren();
    const wrap = document.createElement('main');
    wrap.innerHTML = `
      <h1>Maklumat Pembayar Cukai</h1>
      <table id="prof">
        <tr><th>Nama</th><td>Ahmad bin Ali</td></tr>
        <tr><th>TIN</th><td>SG 12345678090</td></tr>
        <tr><th>Jumlah Pendapatan</th><td>RM 85,000.00</td></tr>
      </table>
      <form id="be">
        <select id="id-type" required><option value="">Sila Pilih Jenis Pengenalan</option><option value="1">MyKad/MyPR/MyKAS</option></select>
        <label id="lbl-majikan">Majikan</label>
        <div role="combobox" aria-labelledby="lbl-majikan" tabindex="0">Syarikat Rahsia Sdn Bhd</div>
        <p>Sila semak RM 1,234.56 sebelum hantar.</p>
      </form>`;
    document.body.append(wrap);
    if (keep) document.body.append(keep);
  });
  const privMap = await getMap();
  const privSecrets = ['Ahmad bin Ali', 'SG 12345678090', '85,000.00', 'Syarikat Rahsia Sdn Bhd', '1,234.56', 'MyKad/MyPR/MyKAS'];
  check(privSecrets.every((x) => !privMap.text.includes(x)), `private form/profile/combobox values suppressed from map: ${privMap.text}`);
  check(/combobox "Sila Pilih Jenis Pengenalan" empty required/.test(privMap.text), `unlabelled select uses empty-value placeholder option as name: ${privMap.text}`);
  check(/combobox "Majikan" filled/.test(privMap.text), `combobox keeps its label and filled state: ${privMap.text}`);
  check(/text "Nama"/.test(privMap.text) && /text "TIN"/.test(privMap.text), 'profile table keeps label cells');

  await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'mock', mockIndex: 0, mockChatLog: [], mockScript: ['[SRC:page][SHOW:Isi] Isi di sini. [POINT:none]'] });
  await sw.evaluate(() => chrome.storage.session.clear());
  await askTyped(portal, sw, origin, 'Gaji saya RM 5,432.10 TIN IG 123456780');
  const privLog = await until(async () => { const c = (await local('mockChatLog')).mockChatLog; return c.length ? JSON.stringify(c) : null; });
  check(!!privLog && !privLog.includes('5,432.10') && !privLog.includes('IG 123456780'), 'typed question redacts currency and TIN before chat()');

  // ---- Part 2: large-form element cap & MAP_CAP budgeting (150+ fields) ----
  await portal.evaluate(() => {
    const keep = document.getElementById('__tt_overlay');
    document.body.replaceChildren();
    const nav = document.createElement('nav');
    nav.innerHTML = Array.from({ length: 40 }, (_, i) => `<a href="#n${i}">Menu Navigasi Panjang Item ${i}</a>`).join('');
    const main = document.createElement('main');
    const fields = Array.from({ length: 150 }, (_, i) =>
      `<div style="margin-top:${i > 12 ? 900 : 8}px"><label for="f${i}">Pelepasan Cukai Bahagian Khas Tahun Taksiran Semasa Medan ${i}</label><input id="f${i}" type="text"></div>`
    ).join('');
    main.innerHTML = `<p id="guide-note">Had pelepasan gaya hidup ialah RM2,500 setahun.</p><form id="big-be">${fields}</form><div role="dialog" aria-modal="true" style="position:fixed;top:16px;right:16px;background:#fff"><button id="modal-save">Simpan Bahagian</button></div>`;
    document.body.append(nav, main);
    if (keep) document.body.append(keep);
  });
  const largeMap = await getMap();
  const largeLines = largeMap.text.split('\n');
  const largeIds = largeLines.map((l) => l.split(' ')[0]).filter((x) => /^\d+$/.test(x));
  check(largeMap.text.length <= 16000, `large e-BE map stays within MAP_CAP 16000 (got ${largeMap.text.length})`);
  check(new Set(largeIds).size === largeIds.length, 'large map keeps unique sequential IDs');
  check(/button "Simpan Bahagian"/.test(largeMap.text) && /Medan 0/.test(largeMap.text) && !/Medan 149/.test(largeMap.text), 'active modal and in-view form controls are prioritized over off-screen fields');
  check(/text "Had pelepasan gaya hidup ialah RM2,500 setahun\."/.test(largeMap.text), 'guidance text budget is preserved on large forms');
  const modalId = largeLines.find((l) => /button "Simpan Bahagian"/.test(l))?.split(' ')[0];
  const modalPoint = await ask(`[SRC:page][SHOW:Simpan] Tekan Simpan. [POINT:${modalId}]`);
  check(!!modalPoint?.ok, `retained modal button [POINT:${modalId}] resolves cleanly`);

  // ---- Part 5: cross-origin iframe bridging (two 127.0.0.1 ports) ----
  const subServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><html lang="ms"><body><label for="sub-btn">Isi e-BE</label><button id="sub-btn">Hantar e-BE</button></body></html>');
  });
  await new Promise((res) => subServer.listen(0, '127.0.0.1', res));
  const subOrigin = `http://127.0.0.1:${subServer.address().port}`;
  try {
    await portal.evaluate((u) => {
      const keep = document.getElementById('__tt_overlay');
      document.body.replaceChildren();
      const h = document.createElement('h1'); h.textContent = 'Portal MyTax';
      const fr = document.createElement('iframe'); fr.src = u; fr.width = 600; fr.height = 200;
      document.body.append(h, fr);
      if (keep) document.body.append(keep);
    }, subOrigin);
    await until(async () => /button "Isi e-BE"/.test((await getMap()).text), 6000);
    const frameMap = await getMap();
    check(/heading1 "Portal MyTax"/.test(frameMap.text) && /button "Isi e-BE"/.test(frameMap.text) && !/unreadable/.test(frameMap.text), 'cross-origin iframe elements are merged into PAGE MAP');
    const subBtnId = frameMap.text.split('\n').find((l) => /button "Isi e-BE"/.test(l))?.split(' ')[0];
    const subPt = await ask(`[SRC:page][SHOW:Tekan di sini.] Tekan Isi e-BE. [POINT:${subBtnId}]`);
    check(!!subPt?.ok, `cross-origin iframe [POINT:${subBtnId}] resolves cleanly`);
    const subMarks = await until(() => portal.frames().find((f) => f.url().startsWith(subOrigin))?.evaluate(() => {
      const sr = document.getElementById('__tt_overlay')?.shadowRoot;
      const m = sr?.querySelector('.marks'), d = sr?.querySelector('.dockzone');
      return m && !m.hidden && d?.hidden ? true : null;
    }), 4000);
    const topOv = await overlay(portal);
    check(!!subMarks && topOv?.bubble?.text === 'Tekan di sini.', 'corner marks render inside iframe with dock hidden, while top frame shows bubble');
  } finally {
    subServer.close();
  }
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

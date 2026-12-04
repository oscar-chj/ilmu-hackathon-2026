// Submenu & hover-dropdown navigation tests. Mock ILMU. Run from tuntun/: node tests/submenu.test.mjs
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { until, sleep, reporter } from './_harness/util.mjs';
import { prepare, overlay as readOverlay } from './_harness/onpage.mjs';

const { check, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));

const HTML = `<!doctype html><html><head><meta charset="utf-8"><style>
  body { font-family: sans-serif; margin: 40px; }
  nav ul { list-style: none; margin: 0; padding: 0; }
  .menu-item { position: relative; display: inline-block; margin-right: 24px; }
  .submenu { display: none; position: absolute; top: 100%; left: 0; background: #fff; border: 1px solid #ccc; padding: 6px; min-width: 140px; }
  .hover-menu:hover .submenu { display: block; }
  .nested-sub { display: none; margin-left: 12px; }
  .open > .submenu, .open > .nested-sub { display: block; }
  body.force-open .manual-sub { display: block; }
  [aria-hidden="true"] { display: none; }
  .submenu[aria-hidden="false"] { display: block; }
</style></head><body>
  <nav><ul>
    <li class="menu-item hover-menu" id="hover-li">
      <a href="/pusat-media" id="hover-parent" aria-haspopup="true" aria-expanded="false">Pusat Media</a>
      <ul class="submenu">
        <li><a href="/borang" id="hover-child">Borang</a></li>
      </ul>
    </li>
    <li class="menu-item" id="click-li">
      <button type="button" id="click-parent" aria-expanded="false">Perkhidmatan</button>
      <ul class="submenu">
        <li id="nested-li">
          <button type="button" id="click-mid" aria-expanded="false">Penerbitan</button>
          <ul class="nested-sub">
            <li><a href="/borang-lesen" id="click-child">Borang Lesen</a></li>
          </ul>
        </li>
      </ul>
    </li>
    <li class="menu-item" id="manual-li">
      <button type="button" id="manual-parent">Lain-lain</button>
      <ul class="submenu manual-sub">
        <li><a href="/borang-manual" id="manual-child">Borang Manual</a></li>
      </ul>
    </li>
    <li class="menu-item" id="aria-li">
      <button type="button" id="aria-parent" aria-expanded="false">Menu Toggle</button>
      <ul class="submenu" id="aria-ul" aria-hidden="true">
        <li><a href="/1">Item 1</a></li><li><a href="/2">Item 2</a></li><li><a href="/3">Item 3</a></li>
        <li><a href="/4">Item 4</a></li><li><a href="/5">Item 5</a></li><li><a href="/6">Item 6</a></li>
        <li><a href="/7">Item 7</a></li><li><a href="/8">Item 8</a></li><li><a href="/9">Item 9</a></li>
        <li><a href="/10">Item 10</a></li><li><a href="/11">Item 11</a></li>
        <li><a href="/borang-aria" id="aria-child">Borang</a></li>
      </ul>
    </li>
  </ul></body></html>`;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(HTML.replace('</body>', `<script>
    document.getElementById('click-parent').onclick = function () {
      const li = document.getElementById('click-li');
      const open = li.classList.toggle('open');
      this.setAttribute('aria-expanded', String(open));
    };
    document.getElementById('click-mid').onclick = function () {
      const li = document.getElementById('nested-li');
      const open = li.classList.toggle('open');
      this.setAttribute('aria-expanded', String(open));
    };
    document.getElementById('aria-parent').onclick = function () {
      const ul = document.getElementById('aria-ul');
      const hidden = ul.getAttribute('aria-hidden') === 'true';
      ul.setAttribute('aria-hidden', String(!hidden));
      this.setAttribute('aria-expanded', String(hidden));
    };
  </script></body>`));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const { context, sw } = await launchWithExtension(extDir);

const rectOf = (page, sel) => page.locator(sel).boundingBox();
const near = (a, b, tol = 14) => a && b && Math.abs(a.l - (b.x - 6)) < tol && Math.abs(a.t - (b.y - 6)) < tol;
const bubbleBtn = (page, label) => page.evaluate((lbl) => {
  const sr = document.getElementById('__tt_overlay')?.shadowRoot;
  const btn = [...(sr?.querySelectorAll('.bubble .btn') || [])].find((b) => b.textContent.trim() === lbl);
  if (!btn) return false;
  btn.click();
  return true;
}, label);

try {
  await prepare(sw);
  const page = context.pages()[0] || (await context.newPage());
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin + '/');
  await page.bringToFront();
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, origin);
  const getMap = () => until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));
  const ask = async (reply, question = 'Where is Borang?') => {
    await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'mock', mockIndex: 0, mockChatLog: [], mockScript: [reply] });
    await sw.evaluate(() => chrome.storage.session.clear());
    return sw.evaluate(async ([q, t]) => (await self.tt.turn({ question: q, tabId: t })).pointed, [question, tabId]);
  };

  // 1. Map exposes hidden submenu items under their visible nav parent
  const map = await getMap();
  const hoverLine = map.text.split('\n').find((l) => /"Pusat Media"/.test(l));
  const clickLine = map.text.split('\n').find((l) => /"Perkhidmatan"/.test(l));
  const manualLine = map.text.split('\n').find((l) => /"Lain-lain"/.test(l));
  check(!!hoverLine && /submenu:"Borang"/.test(hoverLine), `map attaches submenu:"Borang" to Pusat Media: ${hoverLine}`);
  check(!!clickLine && /submenu:"Penerbitan; Borang Lesen"/.test(clickLine), `map attaches nested submenu items to Perkhidmatan: ${clickLine}`);
  check(!/^\d+ link "Borang"$/m.test(map.text), 'hidden Borang link does not get its own map line while collapsed');

  // 2. CSS :hover 1-level: hovering Pusat Media jumps marks to Borang without collapsing :hover
  const hoverId = hoverLine.split(' ')[0];
  await ask(`[VIEW:label][SHOW:Hover Pusat Media, then click Borang] Hover over Pusat Media, then click Borang. [SUBMENU:Borang] [POINT:${hoverId}]`);
  await until(async () => { const o = await readOverlay(page); return o?.marks && o.bubble?.kind === 'text'; }, 6000);
  await page.hover('#hover-parent');
  await until(async () => {
    const o = await readOverlay(page);
    return o?.bubble?.text === 'Click "Borang".' ? o : null;
  }, 4000);
  const oHover = await readOverlay(page);
  const childBox = await rectOf(page, '#hover-child');
  check(!!childBox && near(oHover.marks, childBox), 'CSS :hover reveals Borang and marks jump to it without collapsing menu');
  check(oHover.bubble?.text === 'Click "Borang".', `bubble updates to Click "Borang". (got: ${oHover.bubble?.text})`);
  await page.mouse.move(10, 10);

  // 3. Click-toggled 2-level nested dropdown: Perkhidmatan -> Penerbitan -> Borang Lesen
  const clickId = clickLine.split(' ')[0];
  await ask(`[VIEW:label][SHOW:Open Perkhidmatan, then Penerbitan, then click Borang Lesen] Open Perkhidmatan, then Penerbitan, then click Borang Lesen. [SUBMENU:Borang Lesen] [POINT:${clickId}]`);
  await until(async () => { const o = await readOverlay(page); return o?.marks && o.bubble?.kind === 'text'; }, 6000);
  await page.click('#click-parent');
  await until(async () => {
    const o = await readOverlay(page);
    return o?.marks && o.bubble?.text === 'Open "Penerbitan".' ? o : null;
  }, 4000);
  const oMid = await readOverlay(page);
  const midBox = await rectOf(page, '#click-mid');
  check(!!oMid?.marks && near(oMid.marks, midBox), 'clicking parent keeps marks alive and steps to intermediate Penerbitan');
  await page.click('#click-mid');
  await until(async () => {
    const o = await readOverlay(page);
    return o?.marks && o.bubble?.text === 'Click "Borang Lesen".' ? o : null;
  }, 4000);
  const oFinal = await readOverlay(page);
  const finalBox = await rectOf(page, '#click-child');
  check(!!oFinal?.marks && near(oFinal.marks, finalBox), 'clicking Penerbitan steps marks to final child Borang Lesen');

  // 4. Manual ArrowRight & "Next →" button fallback (revealed via body class, bypassing container MutationObserver)
  await page.evaluate(() => document.querySelectorAll('.open').forEach((e) => e.classList.remove('open')));
  const map4 = await getMap();
  const manualId = map4.text.split('\n').find((l) => /"Lain-lain"/.test(l)).split(' ')[0];
  await ask(`[VIEW:label][SHOW:Open Lain-lain, then click Borang Manual] Open Lain-lain, then click Borang Manual. [SUBMENU:Borang Manual] [POINT:${manualId}]`);
  await until(async () => { const o = await readOverlay(page); return o?.marks && o.bubble?.kind === 'text'; }, 6000);
  await page.evaluate(() => document.body.classList.add('force-open'));
  await sleep(100);
  await page.keyboard.press('ArrowRight');
  await until(async () => (await readOverlay(page))?.bubble?.text === 'Click "Borang Manual".', 4000);
  const manualBox1 = await rectOf(page, '#manual-child');
  check(!!await until(async () => near((await readOverlay(page)).marks, manualBox1), 1500), 'ArrowRight advances marks to Borang Manual');

  await page.evaluate(() => document.body.classList.remove('force-open'));
  await ask(`[VIEW:label][SHOW:Open Lain-lain, then click Borang Manual] Open Lain-lain, then click Borang Manual. [SUBMENU:Borang Manual] [POINT:${manualId}]`);
  await until(async () => { const o = await readOverlay(page); return o?.marks && o.bubble?.kind === 'text'; }, 6000);
  await page.evaluate(() => document.body.classList.add('force-open'));
  await sleep(100);
  const clickedBtn = await bubbleBtn(page, 'Next →');
  check(clickedBtn, 'bubble renders Next → button while waiting on submenu');
  await until(async () => (await readOverlay(page))?.bubble?.text === 'Click "Borang Manual".', 4000);
  const manualBox2 = await rectOf(page, '#manual-child');
  check(await until(async () => near((await readOverlay(page)).marks, manualBox2), 1500), 'Next → button advances marks to Borang Manual');

  // 5. aria-hidden="true" submenu with >10 items + longer [SUBMENU:Borang Pelesenan] name matching "Borang"
  await page.evaluate(() => document.body.classList.remove('force-open'));
  const map5 = await getMap();
  const ariaLine = map5.text.split('\n').find((l) => /"Menu Toggle"/.test(l));
  check(!!ariaLine && /submenu:"[^"]*Borang/.test(ariaLine), `map includes aria-hidden submenu beyond 10 items: ${ariaLine}`);
  const ariaId = ariaLine.split(' ')[0];
  await ask(`[VIEW:label][SHOW:Open Menu Toggle, then click Borang] Open Menu Toggle, then click Borang. [SUBMENU:Borang Pelesenan] [POINT:${ariaId}]`);
  await until(async () => { const o = await readOverlay(page); return o?.marks && o.bubble?.kind === 'text'; }, 6000);
  await page.click('#aria-parent');
  await until(async () => (await readOverlay(page))?.bubble?.text === 'Click "Borang".', 4000);
  const ariaBox = await rectOf(page, '#aria-child');
  check(!!await until(async () => near((await readOverlay(page)).marks, ariaBox), 1500), 'aria-hidden submenu + longer SUBMENU name advances marks to Borang');

  done();
} finally {
  await context.close();
  server.close();
}

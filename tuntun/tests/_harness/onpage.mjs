// Helpers for tests that drive the on-page flow (Alt+T, the dock, the bar and pill, the corner marks, the bubble) through Playwright Chromium.
// Real Alt+T cannot be pressed in headless Chromium, so `command()` calls the same onCommand handler the browser would (background.js) and
// then sends the key-up of T to the page, as a real press would (a hold is `command(.., { hold: true })` with no key-up). Everything after
// that, the page, the offscreen document and the keys on the page, is real.
import { until, sleep } from './util.mjs';
import { contexts } from './launch.mjs';

// Open shadow root (the production root is closed), mock provider. Call before the first goto.
export async function prepare(sw, extra = {}) {
  await sw.evaluate(async (e) => {
    await chrome.storage.local.set({ ttTest: true, provider: 'mock', ...e });
  }, extra);
}

export const tabIdFor = (sw, origin) => sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, origin);
export const pageFor = (sw, origin) => contexts.get(sw)?.pages().find((p) => p.url().startsWith(origin));

// Alt+T on the tab that shows `origin`: the worker's onCommand, then (unless hold) the key-up of T after `keyupMs`.
export async function command(sw, origin, { hold = false, keyupMs = 0 } = {}) {
  const r = await sw.evaluate(async (o) => {
    const tab = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o));
    return self.tt.onCommand('tuntun-ask', tab);
  }, origin);
  if (!hold) {
    if (keyupMs) await sleep(keyupMs);
    await pageFor(sw, origin)?.keyboard.up('KeyT');
  }
  return r;
}
export const keyup = (sw, origin) => pageFor(sw, origin)?.keyboard.up('KeyT');

// Everything the overlay shows right now, read from the open shadow root. null before the overlay exists.
//   bubble: whichever text surface is up: the speaking bar (kind 'listening'), the type bar ('input'), the thinking pill ('thinking'),
//           the reply bubble ('text'), an error bubble ('error')
//   marks (alias ring): the box of the four corner marks, with their count; card, mini, menu, dock, buddy (only in flight)
//   visible: the names of the top-level pieces that are on screen (at rest: just 'dock')
export const overlay = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay')?.shadowRoot;
  if (!sr) return null;
  const q = (s) => sr.querySelector(s);
  const shown = (e) => {
    if (!e) return false;
    for (let n = e; n && n !== sr; n = n.parentNode) if (n.nodeType === 1 && (n.hidden || getComputedStyle(n).display === 'none' || getComputedStyle(n).visibility === 'hidden')) return false;
    return true;
  };
  const opacity = (e) => { let o = 1; for (let n = e; n && n !== sr; n = n.parentNode) if (n.nodeType === 1) o *= parseFloat(getComputedStyle(n).opacity); return o; };
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const txt = (e) => e?.innerText?.replace(/\s+\n/g, '\n').trim() ?? '';
  const names = { dockzone: '.dockzone', menu: '.menu', bar: '.bar', typebar: '.typebar', pill: '.pill', marks: '.marks', buddy: '.buddy', bubble: '.bubble', card: '.card', mini: '.mini' };
  const visible = Object.keys(names).filter((k) => shown(q(names[k])) && opacity(q(names[k])) > 0.01);
  const bar = q('.bar'), typebar = q('.typebar'), pill = q('.pill'), bub = q('.bubble'), card = q('.card'), mini = q('.mini'), marks = q('.marks'), menu = q('.menu'), buddy = q('.buddy'), dock = q('.dockzone');
  let bubble = null;
  if (shown(bar)) bubble = { kind: 'listening', text: '', all: txt(bar), word: q('.bar .word').textContent, bars: [...bar.querySelectorAll('.wave i')].map((i) => parseFloat(i.style.height) || 4), opacity: opacity(bar), ...box(bar) };
  else if (shown(typebar)) bubble = { kind: 'input', text: '', all: '', value: q('.typebar input').value, placeholder: q('.typebar input').placeholder, opacity: opacity(typebar), ...box(typebar) };
  else if (shown(pill)) bubble = { kind: 'thinking', text: '', all: txt(pill), word: shown(q('.pill .word')) ? q('.pill .word').textContent : '', transcript: q('.transcript').textContent, opacity: opacity(pill), ...box(pill) };
  else if (shown(bub)) bubble = {
    kind: bub.classList.contains('err') ? 'error' : 'text', text: bub.querySelector(':scope > div')?.textContent ?? '', all: txt(bub),
    small: bub.querySelector('.sub')?.textContent ?? '', sub: bub.querySelector('.sub')?.textContent ?? '', err: bub.classList.contains('err'), speak: bub.classList.contains('speak'),
    centre: bub.classList.contains('centre'), side: bub.dataset.side || '', opacity: opacity(bub), ...box(bub),
    buttons: [...bub.querySelectorAll('.btn')].map((b) => b.textContent),
    src: bub.querySelector('.source')?.textContent ?? '', href: bub.querySelector('.source a')?.href ?? '', // the source line at the bottom (S12)
  };
  const mk = shown(marks) && opacity(marks) > 0.01 ? { ...box(marks), corners: [...marks.querySelectorAll('.corner')].length, opacity: opacity(marks) } : null;
  const lbl = (s) => [...card.querySelectorAll(s)].map((e) => e.textContent);
  const fonts = [];
  for (const e of sr.querySelectorAll('*')) {
    if (!shown(e) || opacity(e) < 0.01 || e.closest('.dockopts') && !shown(q('.dockopts')) || e.closest('.dockopts') && opacity(q('.dockopts')) < 0.5) continue;
    if ([...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim()) || (e.tagName === 'INPUT' && e.placeholder && !e.value)) fonts.push(parseFloat(getComputedStyle(e).fontSize));
  }
  return {
    bubble, visible,
    card: shown(card) ? {
      title: card.querySelector('.fact')?.textContent, eyebrow: card.querySelector('.eyebrow')?.innerText.replace(/\s+/g, ' ').trim() ?? '', step: card.querySelector('.fact')?.textContent ?? '', sub: card.querySelector('.sub')?.textContent ?? '',
      listCut: (() => { const u = card.querySelector('.list'); return u ? u.scrollHeight - u.clientHeight : 0; })(), scrollHint: !!card.querySelector('.scrollhint:not([hidden])')?.textContent,
      items: lbl('.item'), done: [...card.querySelectorAll('.item')].map((e) => e.classList.contains('done')),
      fills: [...card.querySelectorAll('.item .check')].map((e) => getComputedStyle(e).backgroundColor),
      src: card.querySelector('.source')?.textContent ?? '', href: card.querySelector('a.go')?.href ?? '', goLabel: card.querySelector('a.go')?.textContent.trim() ?? '',
      shrinkLabel: card.querySelector('.ghost')?.getAttribute('aria-label'), closeLabel: [...card.querySelectorAll('.ghost')].at(-1)?.getAttribute('aria-label'), ...box(card),
    } : null,
    mini: shown(mini) ? { text: txt(mini), label: mini.getAttribute('aria-label'), ...box(mini) } : null,
    marks: mk, ring: mk,
    menu: shown(menu) ? { ...box(menu), centre: box(q('.menu-centre')), opts: [...menu.querySelectorAll('.mopt')].map((e) => ({ opt: e.dataset.opt, text: e.textContent.trim(), sel: e.classList.contains('sel'), ...box(e) })), hint: q('.menu-hint').textContent, arc: q('.menu-arc path').getAttribute('d'), arcZ: +getComputedStyle(q('.menu-arc')).zIndex || 0, opacity: opacity(menu) } : null,
    dock: { shown: shown(dock), ...box(dock), open: dock.classList.contains('open'), label: q('.dock').getAttribute('aria-label'),
      opts: [...sr.querySelectorAll('.dockopt')].map((e) => ({ text: e.textContent.trim(), ...box(e) })) },
    buddy: { on: shown(buddy), opacity: opacity(buddy), transform: buddy.style.transform, ...box(buddy) },
    fonts,
  };
});

export const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

// The buddy's tip, read from its transform: translate(x-13, y-1).
export const tip = (o) => { const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(o.buddy.transform || ''); return m ? { x: +m[1] + 13, y: +m[2] + 1 } : null; };

// Type a question through the dock's Type circle (not a real mouse click: it would move the pointer).
export async function askTyped(page, sw, origin, text) {
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000); // the content script is in; the dock is not there before
  await page.locator('.dockopt.type').dispatchEvent('click');
  await page.locator('.typebar input').fill(text);
  await page.locator('.typebar input').press('Enter');
}

// Poll the overlay until pick(overlay) is truthy.
export async function waitOverlay(page, pick, ms = 8000) {
  return until(async () => { const o = await overlay(page); const v = o && pick(o); return v ? o : null; }, ms);
}

// Rects of the links, headings, form controls and labels of the page that sit in the viewport: what a card or bubble must not cover.
export const pageRects = (page, soft = false) => page.evaluate((withText) => {
  const out = [];
  const range = document.createRange();
  const vw = innerWidth, vh = innerHeight;
  for (const el of document.querySelectorAll('input:not([type=hidden]),select,textarea,button,a[href],[role=button],[role=link],h1,h2,h3,h4,h5,h6,label' + (withText ? ',p,li,td' : ''))) {
    if (el.closest('#__tt_overlay')) continue;
    const textual = /^(H[1-6]|LABEL|P|LI|TD)$/.test(el.tagName);
    let rects;
    if (textual) { range.selectNodeContents(el); rects = [...range.getClientRects()]; } else rects = [el.getBoundingClientRect()];
    for (const r of rects) if (r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, what: el.tagName.toLowerCase(), text: (el.innerText || el.value || '').slice(0, 30) });
  }
  return out;
}, soft);

export { until, sleep };

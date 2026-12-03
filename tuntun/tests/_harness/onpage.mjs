// Helpers for tests that drive the on-page flow (Alt+T, the buddy, the bubble) through Playwright Chromium.
// Real Alt+T cannot be pressed in headless Chromium, so `command()` calls the same onCommand handler the browser would
// (background.js). Everything after that, the page, the offscreen document and the keys on the page, is real.
import { until, sleep } from './util.mjs';

// Open shadow root (the production root is closed), no first-run hint bubble, mock provider. Call before the first goto.
export async function prepare(sw, extra = {}) {
  await sw.evaluate(async (e) => {
    await chrome.storage.local.set({ ttTest: true, provider: 'mock', ...e });
    await chrome.storage.session.set({ hintShown: true });
  }, extra);
}

export const tabIdFor = (sw, origin) => sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o))?.id, origin);

// Alt+T on the tab that shows `origin`.
export const command = (sw, origin) => sw.evaluate(async (o) => {
  const tab = (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o));
  return self.tt.onCommand('tuntun-ask', tab);
}, origin);

// Everything the overlay shows right now, read from the open shadow root.
export const overlay = (page) => page.evaluate(() => {
  const sr = document.getElementById('__tt_overlay')?.shadowRoot;
  if (!sr) return null;
  const shown = (e) => !!e && getComputedStyle(e).display !== 'none';
  const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const bub = sr.querySelector('.bubble'), card = sr.querySelector('.card'), ring = sr.querySelector('.ring'), buddy = sr.querySelector('.buddy'), fab = sr.querySelector('.fab');
  const opacity = (e) => parseFloat(getComputedStyle(e).opacity);
  return {
    bubble: shown(bub) ? {
      text: bub.querySelector(':scope > div:not(.row):not(.sub)')?.textContent ?? '', all: bub.innerText,
      kind: bub.querySelector('.meter') ? 'listening' : bub.querySelector('.dots') ? 'thinking' : bub.querySelector('input') ? 'input' : bub.classList.contains('err') ? 'error' : bub.querySelector('.row') ? 'looking' : 'text',
      small: bub.querySelector('small')?.textContent ?? '', sub: bub.querySelector('.sub')?.textContent ?? '', opacity: opacity(bub), err: bub.classList.contains('err'),
      bars: [...bub.querySelectorAll('.meter i')].map((i) => parseFloat(i.style.height) || 6), ...box(bub),
    } : null,
    card: shown(card) ? {
      title: card.querySelector('h2')?.textContent, step: card.querySelector('.step')?.textContent ?? '', items: [...card.querySelectorAll('li')].map((e) => e.textContent),
      src: card.querySelector('.src')?.textContent ?? '', href: card.querySelector('.src a')?.href ?? '', closeLabel: card.querySelector('.x')?.getAttribute('aria-label'), ...box(card),
    } : null,
    ring: shown(ring) && !ring.hidden ? box(ring) : null,
    buddy: { on: buddy.classList.contains('on'), opacity: opacity(buddy), transform: buddy.style.transform, ...box(buddy) },
    fab: { shown: shown(fab), opacity: opacity(fab), ...box(fab) },
    typing: sr.querySelector('.root').classList.contains('typing'),
    fonts: [...sr.querySelectorAll('.bubble,.bubble *,.card,.card *,.tip')].filter((e) => e.offsetParent !== null || e.matches('.bubble,.card')).map((e) => parseFloat(getComputedStyle(e).fontSize)),
  };
});

export const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;

// The buddy's tip, read from its transform: translate(x-13, y-1).
export const tip = (o) => { const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(o.buddy.transform || ''); return m ? { x: +m[1] + 13, y: +m[2] + 1 } : null; };

// Type a question through "Type instead" (Alt+T, link, text, Enter).
export async function askTyped(page, sw, origin, text) {
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')), 8000); // the content script is in; Alt+T before that finds nobody
  await command(sw, origin);
  await page.locator('.bubble .link').dispatchEvent('click'); // not a real mouse click: it would move the pointer, and the buddy follows the pointer
  await page.locator('.bubble input').fill(text);
  await page.locator('.bubble input').press('Enter');
}

// Poll the overlay until pick(overlay) is truthy.
export async function waitOverlay(page, pick, ms = 8000) {
  return until(async () => { const o = await overlay(page); const v = o && pick(o); return v ? o : null; }, ms);
}

export { until, sleep };

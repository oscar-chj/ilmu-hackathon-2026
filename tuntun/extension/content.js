// Tuntun content script, adapted from p3-dom-grounded-guide/extension/content.js: (1) page map from the DOM (elements and text blocks, redacted),
// (2) the answer: a ring on a mapped element or a spotlight on words in a text block, a bubble and a card.
// Loaded after i18n.js, redact.js, overlay.js, buddy.js and bubble.js; ask.js (listening, keys) loads after it.
(() => {
  if (window.__ttLoaded) return;
  window.__ttLoaded = true;

  const SEL = 'input:not([type=hidden]),select,textarea,button,a[href],[role],h1,h2,h3,h4,h5,h6,summary';
  const NATIVE_SEL = 'input:not([type=hidden]),select,textarea,button,a[href],h1,h2,h3,h4,h5,h6,summary';
  const INTERACTIVE_ROLE = new Set(['button', 'link', 'textbox', 'searchbox', 'combobox', 'listbox', 'option', 'checkbox', 'radio', 'switch', 'slider', 'spinbutton', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem', 'heading']);
  const CONTROL_TAG = new Set(['INPUT', 'SELECT', 'TEXTAREA']);
  const CHROME_SEL = 'nav,footer,header,[role="navigation"],[role="contentinfo"],[role="banner"]';
  const NAV_FOOTER_SEL = 'nav,footer,[role="navigation"],[role="contentinfo"]';
  const HIDDEN_SEL = '[aria-hidden="true"],[inert]';
  const SKIP = new Set(['SELECT', 'OPTION', 'TEXTAREA', 'INPUT', 'SCRIPT', 'STYLE', 'NOSCRIPT']);
  const HOST_ID = '__tt_overlay';
  const { t, getLang, onLang, getPrefs, fmtDate } = globalThis.TT_I18N;
  const { redact, spans, MARK } = globalThis.TT_REDACT;
  const DOC = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  let registry = new Map(); // id -> { el, frames: [iframe elements, outermost first] }

  const clean = (s, max = 80) => (s || '').replace(/\s+/g, ' ').trim().slice(0, max);

  // Visible text of a node, skipping form controls so typed values can never leak in.
  function textOf(node, max = 80) {
    let out = '';
    const walk = (n) => {
      if (out.length > max * 2) return;
      if (n.nodeType === 3) { out += n.nodeValue + ' '; return; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName)) return;
      if (n.tagName === 'IMG') { const alt = n.getAttribute('alt'); if (alt) out += alt + ' '; return; }
      for (const c of n.childNodes) walk(c);
    };
    walk(node);
    return clean(out, max);
  }

  function nameOf(el) {
    const root = el.getRootNode(); // Document or ShadowRoot: ids resolve inside the same tree
    const byId = (id) => root.getElementById?.(id) || null;
    const lb = el.getAttribute('aria-labelledby');
    if (lb) { const t = clean(lb.split(/\s+/).map((id) => (byId(id) ? textOf(byId(id)) : '')).join(' ')); if (t) return t; }
    const al = clean(el.getAttribute('aria-label')); if (al) return al;
    if (el.id) { const l = root.querySelector(`label[for="${CSS.escape(el.id)}"]`); const t = l && textOf(l); if (t) return t; }
    const wrap = el.closest('label'); const wt = wrap && textOf(wrap); if (wt) return wt;
    if (/^(BUTTON|A|SUMMARY|H[1-6])$/.test(el.tagName) || el.hasAttribute('role')) { const t = textOf(el); if (t) return t; }
    if (el.tagName === 'INPUT' && /^(submit|button|reset)$/.test(el.type)) return clean(el.value); // button caption, not user data
    const ph = clean(el.getAttribute('placeholder')); if (ph) return ph;
    const ti = clean(el.getAttribute('title')); if (ti) return ti;
    const prev = el.previousElementSibling && textOf(el.previousElementSibling, 60); if (prev) return prev;
    return el.parentElement ? textOf(el.parentElement, 60) : '';
  }

  function roleOf(el) {
    const r = el.getAttribute('role'); if (r) return r;
    const t = el.tagName;
    if (t === 'INPUT') return { checkbox: 'checkbox', radio: 'radio', password: 'password', submit: 'button', button: 'button', reset: 'button', range: 'slider', file: 'file' }[el.type] || 'textbox';
    if (/^H[1-6]$/.test(t)) return 'heading' + t[1];
    return { SELECT: 'combobox', TEXTAREA: 'textbox', BUTTON: 'button', A: 'link', SUMMARY: 'button' }[t] || t.toLowerCase();
  }

  // State only: never the value itself (IC numbers, passwords).
  function stateOf(el) {
    const t = el.tagName;
    if (t === 'INPUT' && /^(checkbox|radio)$/.test(el.type)) return el.checked ? 'checked' : 'unchecked';
    if (t === 'SELECT' || t === 'TEXTAREA' || (t === 'INPUT' && !/^(submit|button|reset)$/.test(el.type))) return el.value ? 'filled' : 'empty';
    return '';
  }

  // Field hints and tooltips (C6 source 1): the text an aria-describedby points at, aria-description, title and tooltip attributes, and a
  // placeholder. None of it is a typed value. Form controls inside a description are skipped by textOf, like everywhere else.
  const TIP_ATTRS = ['title', 'data-tooltip', 'data-original-title', 'data-bs-original-title', 'data-title'];
  function hintOf(el, name) {
    const root = el.getRootNode(), out = [];
    for (const id of (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)) { const n = root.getElementById?.(id); if (n) out.push(textOf(n, 160)); }
    out.push(clean(el.getAttribute('aria-description'), 160));
    for (const a of TIP_ATTRS) out.push(clean(el.getAttribute(a), 160));
    out.push(clean(el.getAttribute('placeholder'), 80));
    return [...new Set(out.filter((x) => x && x !== name))].join(' / ').slice(0, 220);
  }

  // Links on this page to its own host, for the worker to pick from (C6 source 2). The worker checks the host again.
  function collectLinks() {
    const out = [], seen = new Set();
    for (const a of document.querySelectorAll('a[href]')) {
      if (out.length >= 400) break;
      if (a.closest(HIDDEN_SEL)) continue;
      let u;
      try { u = new URL(a.href, location.href); } catch { continue; }
      if (u.hostname !== location.hostname || !/^https?:$/.test(u.protocol) || seen.has(u.href)) continue;
      seen.add(u.href);
      out.push({ href: u.href, text: redact(clean(a.getAttribute('aria-label') || textOf(a, 80) || a.getAttribute('title'), 80)) });
    }
    return out;
  }

  function framesOffset(frames) {
    let x = 0, y = 0;
    for (const f of frames) { const r = f.getBoundingClientRect(); x += r.left + f.clientLeft; y += r.top + f.clientTop; }
    return { x, y };
  }

  // Rect in top-level viewport coordinates, live (works for elements inside same-origin iframes).
  function liveRect({ el, frames }) {
    const r = el.getBoundingClientRect(), o = framesOffset(frames);
    return { left: r.left + o.x, top: r.top + o.y, width: r.width, height: r.height };
  }

  function collect(root, frames, out) {
    for (const el of root.querySelectorAll('*')) {
      if (el.id === HOST_ID) continue;
      if (el.matches(SEL) && !el.closest(HIDDEN_SEL)) {
        const keepRole = el.matches(NATIVE_SEL) || INTERACTIVE_ROLE.has((el.getAttribute('role') || '').toLowerCase());
        if (keepRole) {
          const r = el.getBoundingClientRect();
          const cs = el.ownerDocument.defaultView.getComputedStyle(el);
          if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden') out.push({ el, frames, where: frames.length ? 'frame' : root instanceof ShadowRoot ? 'shadow' : '' });
        }
      }
      if (el.shadowRoot) collect(el.shadowRoot, frames, out); // open shadow roots only; closed ones are invisible to extensions too
      if (el.tagName === 'IFRAME' && !el.closest(HIDDEN_SEL)) {
        let doc = null;
        try { doc = el.contentDocument; } catch { /* cross-origin */ }
        if (doc?.documentElement) collect(doc, [...frames, el], out);
        else out.push({ el, frames, crossOrigin: true });
      }
    }
  }

  // ---------- text blocks: paragraphs, list items, table rows the user may ask about ----------
  // Each block is one line in the map (`12 text "..."`). Text is redacted before it goes anywhere.
  const BLOCK = 'p,li,dd,dt,caption,figcaption,blockquote,tr,div';
  // Never read: scripts, form controls and their options, anything editable, headings/summaries (already e-lines).
  const NO_TEXT = 'script,style,noscript,template,textarea,select,option,input,button,h1,h2,h3,h4,h5,h6,summary,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[type="password"]';
  // C6: a text line carries up to SNIPPET characters (was 160, which cut most gov.my paragraphs); the whole map is about MAP_CAP characters.
  const MAX_TEXT_NODES = 4000, MAX_DIV_CHARS = 600, SNIPPET = 600, MAP_CAP = 16000, MIN_TEXT_BUDGET = 4000;
  let textRegistry = new Map(); // id -> block. One id space with `registry`: every map line has its own number, so an id never means two things

  const unionRect = (rects) => rects.reduce((u, r) => (u ? { l: Math.min(u.l, r.left), t: Math.min(u.t, r.top), r: Math.max(u.r, r.right), b: Math.max(u.b, r.bottom) }
    : { l: r.left, t: r.top, r: r.right, b: r.bottom }), null);

  // One block: normalised text R (redacted), plus the maps that lead from a character of R back to a DOM text node.
  //   src[i]  = { node, off } of the i-th char of the normalised text N, or null for characters Tuntun added (" | ").
  //   map2[j] = [start, end) in N that the j-th char of R came from (one char, or a whole redacted span).
  function buildBlock(el, nodes) {
    const chars = [], src = [];
    const rects = [];
    let lastCell = null;
    const range = document.createRange();
    for (const node of nodes) {
      const v = node.nodeValue;
      if (v.trim()) {
        range.selectNodeContents(node);
        const rs = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
        if (!rs.length || getComputedStyle(node.parentElement).visibility === 'hidden') continue;
        rects.push(...rs);
        if (el.tagName === 'TR') {
          const cell = node.parentElement.closest('td,th');
          if (lastCell && cell !== lastCell) { // cell boundary: " | " so the model reads a row as label | value
            if (chars.length && chars.at(-1) !== ' ') { chars.push(' '); src.push(null); }
            chars.push('|', ' '); src.push(null, null);
          }
          lastCell = cell;
        }
      }
      for (let i = 0; i < v.length; i++) {
        if (/\s/.test(v[i])) { if (chars.length && chars.at(-1) !== ' ') { chars.push(' '); src.push({ node, off: i }); } }
        else { chars.push(v[i]); src.push({ node, off: i }); }
      }
    }
    if (!rects.length) return null;
    if (chars.at(-1) === ' ') { chars.pop(); src.pop(); }
    const N = chars.join('');
    if (N.length < 2 || (el.tagName === 'DIV' && N.length > MAX_DIV_CHARS)) return null;
    let R = '', at = 0;
    const map2 = [];
    for (const [a, b] of spans(N)) {
      for (; at < a; at++) { R += N[at]; map2.push([at, at + 1]); }
      for (const ch of MARK) { R += ch; map2.push([a, b]); }
      at = b;
    }
    for (; at < N.length; at++) { R += N[at]; map2.push([at, at + 1]); }
    return { el, R, src, map2, rect: unionRect(rects) };
  }

  function isDupChromeText(el, R) {
    if (!el.closest(NAV_FOOTER_SEL)) return false;
    const child = el.querySelector('a[href],button');
    return !!child && textOf(child, SNIPPET) === R;
  }

  function collectTextBlocks() {
    const groups = new Map(); // nearest block element -> its own text nodes (children blocks keep theirs)
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
    let seen = 0;
    for (let n = walker.nextNode(); n && seen < MAX_TEXT_NODES; n = walker.nextNode()) {
      const par = n.parentElement;
      if (!par || par.closest(NO_TEXT) || par.closest(HIDDEN_SEL)) continue;
      const blk = par.closest(BLOCK);
      if (!blk) continue;
      if (n.nodeValue.trim()) seen++;
      if (!groups.has(blk)) groups.set(blk, []);
      groups.get(blk).push(n);
    }
    const blocks = [];
    for (const [el, nodes] of groups) {
      const b = buildBlock(el, nodes);
      if (b && !isDupChromeText(el, b.R)) blocks.push(b);
    }
    return blocks; // document order
  }

  function buildMap() {
    const items = [];
    collect(document, [], items);
    registry = new Map();
    textRegistry = new Map();
    const lines = [];
    let n = 0, f = 0;
    for (const it of items) {
      const r = liveRect(it);
      const inView = r.top < innerHeight && r.top + r.height > 0 && r.left < innerWidth && r.left + r.width > 0;
      const pos = `@${Math.round(r.left + scrollX)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}${inView ? ' inview' : ''}`;
      if (it.crossOrigin) { lines.push(`f${++f} iframe cross-origin "${redact(clean(it.el.title, 60))}" unreadable ${pos}`); continue; }
      const el = it.el;
      const name = nameOf(el), hint = redact(hintOf(el, name)).replace(/"/g, "'");
      if (!CONTROL_TAG.has(el.tagName) && !name && !hint) continue; // skip nameless links/buttons/headings (e.g. icon links)
      const id = String(++n);
      registry.set(id, it);
      const flags = [stateOf(el), el.required && 'required', el.disabled && 'disabled', it.where].filter(Boolean).join(' ');
      lines.push(`${id} ${roleOf(el)} "${redact(name).replace(/"/g, "'")}"${flags ? ' ' + flags : ''}${hint ? ` hint:"${hint}"` : ''} ${pos}`);
    }
    const header = `viewport ${innerWidth}x${innerHeight} scroll ${Math.round(scrollX)},${Math.round(scrollY)}\n`;

    // Text lines: in-view first, and main-body content before nav/header/footer chrome, until the map reaches about MAP_CAP characters.
    const blocks = collectTextBlocks().map((b, i) => ({ ...b, id: String(n + i + 1) })); // text lines continue the numbering after the elements
    for (const b of blocks) {
      b.inView = b.rect.t < innerHeight && b.rect.b > 0 && b.rect.l < innerWidth && b.rect.r > 0;
      b.chrome = !!b.el.closest(CHROME_SEL);
    }
    const byPos = (a, b) => a.rect.t + scrollY - (b.rect.t + scrollY) || a.rect.l - b.rect.l;
    const ordered = [
      ...blocks.filter((b) => b.inView && !b.chrome).sort(byPos),
      ...blocks.filter((b) => b.inView && b.chrome).sort(byPos),
      ...blocks.filter((b) => !b.inView && !b.chrome).sort(byPos),
      ...blocks.filter((b) => !b.inView && b.chrome).sort(byPos),
    ];
    let budget = Math.max(MIN_TEXT_BUDGET, MAP_CAP - header.length - lines.join('\n').length);
    const textLines = [];
    for (const b of ordered) {
      const w = Math.round(b.rect.r - b.rect.l), h = Math.round(b.rect.b - b.rect.t);
      const line = `${b.id} text "${b.R.slice(0, SNIPPET).replace(/"/g, "'")}" @${Math.round(b.rect.l + scrollX)},${Math.round(b.rect.t + scrollY)} ${w}x${h}${b.inView ? ' inview' : ''}`;
      if (line.length + 1 > budget) break;
      budget -= line.length + 1;
      textLines.push(line);
      textRegistry.set(b.id, b);
    }
    const text = header + lines.concat(textLines).join('\n');
    // doc: one random token per page load, so the worker can tell a new page from a repeat event.
    return { text, count: n, textCount: textLines.length, crossOriginFrames: f, title: redact(document.title), url: location.href, doc: DOC, links: collectLinks() };
  }

  // ---------- overlay ----------
  // The DOM and CSS are in overlay.js, the buddy's motion in buddy.js, the bubble in bubble.js. This file owns the answer:
  // what the ring is on, when it appears, how long it stays. ask.js owns listening and the keyboard. They share TT_CORE.
  let ui = null, buddy = null, bub = null;
  let lang = 'en', prefs = { voice: true, captions: false, buddy: true };
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const core = (globalThis.TT_CORE = { state: 'idle', selection: null, prefsListeners: [] }); // state: idle | listening | busy

  const ARM_MS = 1200, RING_MS = 20000, FADE_AFTER_MS = 4000;
  let target = null; // what the ring is on: { kind: 'el', entry } | { kind: 'text', ranges, id } | { kind: 'sel', range }
  let answer = null; // the answer being shown: { turnId, voice, msg, target, went, audioFailed, timers... }
  let ringShown = false;

  const ready = (async () => {
    const [c, l, p] = await Promise.all([chrome.storage.local.get({ ttTest: false }), getLang(), getPrefs()]);
    lang = l; prefs = p;
    ui = globalThis.TT_OVERLAY.build(c.ttTest === true); // ttTest: tests ask for an open shadow root; real users never set it
    buddy = globalThis.TT_BUDDY.create(ui);
    bub = globalThis.TT_BUBBLE.create(ui, { lang: () => lang, buddy });
    bub.setAvoid(() => (answer?.went && ringShown ? ringRect() : null));
    buddy.tick(() => { if (ringShown) { place(); return true; } return false; }); // the ring follows layout shifts that fire no event
    buddy.onReturn(() => syncBuddy());
    addEventListener('mousemove', (e) => buddy.mouseMove(e.clientX, e.clientY), { capture: true, passive: true });
    addEventListener('scroll', place, { capture: true, passive: true });
    addEventListener('resize', () => { place(); layoutCard(); buddy.kick(); }, { passive: true });
    Object.assign(core, { ui, buddy, bub });
    syncBuddy(); // S01: the buddy fades in at the bottom-right until the pointer moves
  })();
  core.ready = ready;
  Object.assign(core, { lang: () => lang, prefs: () => prefs, reducedMotion });

  // The buddy is shown when the toggle is on, or while Tuntun is asking or answering (then it leaves, if the toggle is off).
  function syncBuddy() {
    if (!buddy) return;
    const active = core.state !== 'idle' || (answer && !answer.bubbleGone);
    if (prefs.buddy || active) buddy.show({ jump: true }); else buddy.hide();
  }
  core.syncBuddy = syncBuddy;

  const loadPrefs = () => getPrefs().then((p) => {
    prefs = p;
    if (answer?.went) { paintBubble(); layoutCard(); }
    syncBuddy();
    for (const fn of core.prefsListeners) fn(p);
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.voiceOn || ch.captionsOn || ch.buddyOn)) loadPrefs(); });
  onLang((l) => { lang = l; if (!bub) return; bub.relang(); if (answer?.went) paintCard(); ui.tip.textContent = t(lang, 'fabLabel'); });

  // ---------- targets ----------
  // Client rects of the quoted text, merged per line and padded by 4 px (the cutout). Viewport coordinates.
  function spotRects(ranges) {
    const raw = [];
    for (const rg of ranges) for (const r of rg.getClientRects()) if (r.width > 0.5 && r.height > 0.5) raw.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    raw.sort((a, b) => a.t - b.t || a.l - b.l);
    const out = [];
    for (const c of raw) {
      const m = out.find((o) => Math.min(o.b, c.b) - Math.max(o.t, c.t) > 0.5 * Math.min(o.b - o.t, c.b - c.t) && c.l <= o.r + 6 && c.r >= o.l - 6);
      if (m) { m.l = Math.min(m.l, c.l); m.t = Math.min(m.t, c.t); m.r = Math.max(m.r, c.r); m.b = Math.max(m.b, c.b); }
      else out.push({ ...c });
    }
    return out.slice(0, 12).map((o) => ({ l: o.l - 4, t: o.t - 4, r: o.r + 4, b: o.b + 4 }));
  }

  // A field's ring also takes in its label (label[for], a wrapping label, aria-labelledby): the label tells the user what to type (S09).
  // A label taller than 120 px is skipped: it wraps a whole form, not just this field. Only the label's text counts, not its box.
  function labelBox(entry) {
    const el = entry.el;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return null;
    const root = el.getRootNode(), labels = [];
    if (el.id) labels.push(...root.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`));
    const wrap = el.closest('label'); if (wrap) labels.push(wrap);
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) { const n = root.getElementById?.(id); if (n) labels.push(n); }
    const o = framesOffset(entry.frames);
    // The label's text rects, not its box: a block label is as wide as the page, and the ring would be too (R2-M1).
    const rects = [];
    for (const n of labels) {
      if (n.getBoundingClientRect().height > 120) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
    }
    const u = unionRect(rects.map((r) => ({ left: r.left + o.x, top: r.top + o.y, right: r.right + o.x, bottom: r.bottom + o.y })));
    return u && { l: u.l, t: u.t, r: u.r, b: u.b };
  }

  // The target's box in viewport coordinates, or null when it is gone.
  function targetRect() {
    if (!target) return null;
    if (target.kind === 'el') {
      const r = liveRect(target.entry), box = { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height }, lb = labelBox(target.entry);
      return lb ? { l: Math.min(box.l, lb.l), t: Math.min(box.t, lb.t), r: Math.max(box.r, lb.r), b: Math.max(box.b, lb.b) } : box;
    }
    if (target.kind === 'text') {
      const u = unionRect(spotRects(target.ranges).map((r) => ({ left: r.l, top: r.t, right: r.r, bottom: r.b })));
      return u && { l: u.l, t: u.t, r: u.r, b: u.b };
    }
    const r = target.range.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }
  // What the user sees around the target (S09): the element or selection plus 6 px; the spotlight already has its own padding.
  function ringRect() {
    const r = targetRect();
    if (!r) return null;
    const pad = target.kind === 'text' ? 0 : 6;
    return { l: r.l - pad, t: r.t - pad, r: r.r + pad, b: r.b + pad };
  }

  // Where the buddy rests (S09): outside the ring's bottom-right corner with a 6 px gap, else bottom-left, top-right, top-left;
  // the arrowhead turned toward the ring's centre.
  function landing(rect = ringRect()) {
    if (!rect) return buddy.home();
    const G = 6, vw = innerWidth, vh = innerHeight;
    const cands = [
      { x: rect.r + G, y: rect.b + G, ok: (p) => p.x + 20 <= vw && p.y + 28 <= vh },
      { x: rect.l - G, y: rect.b + G, ok: (p) => p.x - 20 >= 0 && p.y + 28 <= vh },
      { x: rect.r + G, y: rect.t - G, ok: (p) => p.x + 20 <= vw && p.y - 28 >= 0 },
      { x: rect.l - G, y: rect.t - G, ok: (p) => p.x - 20 >= 0 && p.y - 28 >= 0 },
    ];
    const p = cands.find((c) => c.ok(c)) || cands[0];
    const cx = (rect.l + rect.r) / 2, cy = (rect.t + rect.b) / 2;
    return { x: p.x, y: p.y, angle: Math.atan2(cx - p.x, -(cy - p.y)) * 180 / Math.PI };
  }
  core.landingFor = landing;

  // ---------- ring and spotlight ----------
  function drawSpots(rects, fresh) {
    const sig = rects.map((r) => [r.l, r.t, r.r, r.b].map(Math.round).join(',')).join(';') + `|${innerWidth}x${innerHeight}`;
    if (sig === ui.sig && !fresh) return;
    ui.sig = sig;
    while (ui.spots.children.length < rects.length) {
      const d = document.createElement('div');
      d.className = 'spot' + (reducedMotion() ? '' : ' pop'); // zoom-in pulse only when a spot first appears
      ui.spots.append(d);
    }
    while (ui.spots.children.length > rects.length) ui.spots.lastChild.remove();
    while (ui.holes.children.length < rects.length) ui.holes.append(document.createElementNS('http://www.w3.org/2000/svg', 'rect'));
    while (ui.holes.children.length > rects.length) ui.holes.lastChild.remove();
    rects.forEach((r, i) => {
      Object.assign(ui.spots.children[i].style, { left: r.l + 'px', top: r.t + 'px', width: r.r - r.l + 'px', height: r.b - r.t + 'px' });
      const h = ui.holes.children[i];
      h.setAttribute('x', r.l - 2); h.setAttribute('y', r.t - 2); h.setAttribute('width', r.r - r.l + 4); h.setAttribute('height', r.b - r.t + 4); h.setAttribute('rx', 10);
    });
    for (const el of ui.dim.querySelectorAll('mask,.mfull,.shade')) {
      el.setAttribute('width', innerWidth); el.setAttribute('height', innerHeight);
    }
  }

  function place() {
    if (!target || !ringShown || !ui) return;
    if (target.kind === 'text') { const rects = spotRects(target.ranges); if (rects.length) drawSpots(rects, false); return; }
    const R = ringRect();
    if (R) Object.assign(ui.ring.style, { left: R.l + 'px', top: R.t + 'px', width: R.r - R.l + 'px', height: R.b - R.t + 'px' });
  }

  let hlSheet = null;
  function clearHighlight() {
    try {
      CSS.highlights?.delete('tuntun-spot');
      if (hlSheet) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== hlSheet);
    } catch { /* ignore */ }
  }

  function showRing() {
    ringShown = true;
    if (target.kind === 'text') {
      ui.dim.style.display = ''; ui.spots.hidden = false;
      ui.spots.replaceChildren(); ui.holes.replaceChildren(); ui.sig = '';
      // Mark the exact words too, when the browser supports the CSS Custom Highlight API.
      try {
        if (globalThis.CSS?.highlights && typeof Highlight !== 'undefined') {
          if (!hlSheet) { hlSheet = new CSSStyleSheet(); hlSheet.replaceSync('::highlight(tuntun-spot){background-color:rgba(255,214,10,.55);color:inherit}'); }
          if (!document.adoptedStyleSheets.includes(hlSheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, hlSheet];
          CSS.highlights.set('tuntun-spot', new Highlight(...target.ranges));
        }
      } catch { /* highlight is a bonus; the spotlight still works */ }
      const rects = spotRects(target.ranges);
      if (rects.length) drawSpots(rects, true);
    } else {
      ui.ring.hidden = false;
      ui.ring.classList.remove('enter');
      if (!reducedMotion()) { void ui.ring.offsetWidth; ui.ring.classList.add('enter'); }
    }
    place();
    buddy.kick();
  }

  function clearRing() {
    ringShown = false;
    if (!ui) return;
    ui.ring.hidden = true; ui.dim.style.display = 'none'; ui.spots.hidden = true;
    ui.spots.replaceChildren(); ui.holes.replaceChildren(); ui.sig = '';
    clearHighlight();
    if (answer) clearTimeout(answer.ringTimer);
    syncBuddy();
  }

  // ---------- bubble and card (C8) ----------
  // The bubble shows SHOW (short) when the voice is on and captions are off, otherwise SPEAK, so no information is lost.
  // The card holds what the user must act on or remember, with its source. Both are drawn with textContent only.
  const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const govUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)gov\.my$/i.test(x.hostname) ? x.href : ''; } catch { return ''; } };

  function paintBubble() {
    if (!answer) return;
    const full = !prefs.voice || prefs.captions || answer.audioFailed;
    const text = (full ? answer.msg.speak : answer.msg.showText) || answer.msg.speak;
    if (!text) { bub.hide(); return; }
    bub.show({ kind: 'reply', text, small: answer.audioFailed && prefs.voice ? t(lang, 'voiceUnavailable') : '' });
  }

  function paintCard() {
    const c = answer?.msg.card, step = answer?.msg.step;
    ui.card.replaceChildren();
    ui.card.style.display = c ? '' : 'none';
    if (!c) return;
    if (step) ui.card.append(mk('div', t(lang, 'stepOf', { n: step.n, total: step.total }), 'step'));
    ui.card.append(mk('h2', c.title));
    if (c.items.length) {
      const ol = mk('ol');
      const asSteps = step && c.items.length === step.total; // the card lists the steps: earlier ones done, this one in bold
      const draw = (all) => {
        ol.replaceChildren();
        c.items.slice(0, all ? undefined : 6).forEach((text, i) => {
          const li = mk('li', asSteps && i < step.n - 1 ? `✓ ${text}` : text);
          if (asSteps) li.className = i < step.n - 1 ? 'done' : i === step.n - 1 ? 'now' : '';
          ol.append(li);
        });
      };
      draw(false);
      ui.card.append(ol);
      if (c.items.length > 6) {
        const more = mk('button', t(lang, 'showAll', { n: c.items.length }), 'more'); more.type = 'button';
        more.onclick = () => { draw(true); more.remove(); layoutCard(); };
        ui.card.append(more);
      }
    }
    if (c.link) { // S15: the agency's own help page, opened only by the user's click, and only on *.gov.my
      const href = govUrl(c.link.url);
      const line = mk('div', null, 'help');
      if (href) { const a = mk('a', c.link.label); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; line.append(a); } else line.append(c.link.label);
      ui.card.append(line);
    }
    if (c.src) {
      const url = c.src.url && govUrl(c.src.url);
      // The source's own title (set by the worker), never a web address: spec section 5.
      const name = c.src.page ? t(lang, 'thisPage') : (c.src.title || (c.src.url ? new URL(c.src.url, 'https://x').hostname : ''));
      const date = c.src.page ? fmtDate(lang, new Date().toISOString().slice(0, 10)) : fmtDate(lang, c.src.date);
      const line = mk('div', null, 'src');
      const [pre, rest] = t(lang, 'sourceLine', { name: '\u0001', date: '\u0002' }).split('\u0001');
      const [mid, post] = rest.split('\u0002');
      line.append(pre);
      if (url) { const a = mk('a', name); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; line.append(a); } else line.append(name);
      if (date) { line.append(mid, mk('span', date, 'nowrap'), post); } else line.append(mid.replace(/\s*·\s*$/, ''));
      ui.card.append(line);
    }
    const x = mk('button', '×', 'x'); x.type = 'button'; x.setAttribute('aria-label', t(lang, 'close'));
    x.onclick = () => { ui.card.style.display = 'none'; };
    ui.card.append(x);
    layoutCard();
  }

  // The card sits in the viewport corner farthest from the ring (or from the buddy when nothing is pointed at).
  function layoutCard() {
    if (!ui || ui.card.style.display === 'none') return;
    const vw = innerWidth, vh = innerHeight, w = ui.card.offsetWidth, h = ui.card.offsetHeight, M = 24;
    const corners = [[vw - w - M, vh - h - 96], [M, vh - h - M], [vw - w - M, M], [M, M]]; // bottom-right clears the floating button
    const R = ringRect();
    // No ring: the card goes bottom-left, away from the page's heading and first lines at the top left (S15).
    const far = (c) => { const ref = [(R.l + R.r) / 2, (R.t + R.b) / 2]; return Math.hypot(c[0] + w / 2 - ref[0], c[1] + h / 2 - ref[1]); };
    const best = R ? corners.reduce((a, c) => (far(c) > far(a) ? c : a)) : corners[1];
    Object.assign(ui.card.style, { left: Math.max(0, best[0]) + 'px', top: Math.max(0, best[1]) + 'px' });
  }

  // ---------- one answer, start to end (C2: voice leads, the cursor follows) ----------
  // The reply arrives (arm). When the audio starts playing, or after 1.2 s, the bubble shows and the buddy flies (go).
  // The ring appears when it lands and stays 20 s. The bubble fades 4 s after the speech ends.
  function clearAnswer({ keepBubble = false, keepCard = false } = {}) {
    if (answer) { clearTimeout(answer.armTimer); clearTimeout(answer.fadeTimer); clearTimeout(answer.ringTimer); }
    clearRing();
    answer = null; target = null;
    if (ui && !keepCard) { ui.card.style.display = 'none'; ui.card.replaceChildren(); }
    if (!keepBubble) bub?.hide();
  }
  core.clearAnswer = clearAnswer;

  function begin(msg, tgt) {
    clearAnswer({ keepBubble: true }); // the status bubble (thinking) stays until the answer is ready to show
    target = tgt;
    answer = { turnId: msg.turnId, voice: msg.voice !== false, msg, target: tgt, went: false, audioFailed: false, audioStarted: false, bubbleGone: false };
    core.state = 'idle';
    if (!answer.voice) go('no voice');
    else answer.armTimer = setTimeout(() => go('late'), ARM_MS);
    // With streaming, the voice can start before the reply that says where to point has ended: replay what already happened.
    if (early?.turnId === msg.turnId) {
      const e = early; early = null;
      if (e.failed) audioFailed({ turnId: msg.turnId });
      else { if (e.playing) audioPlaying({ turnId: msg.turnId }); if (e.ended) audioEnded({ turnId: msg.turnId }); }
    }
  }

  function scheduleFade(ms) {
    const a = answer;
    if (!a) return;
    clearTimeout(a.fadeTimer);
    a.fadeTimer = setTimeout(() => {
      if (answer !== a) return;
      bub.fadeOut();
      setTimeout(() => { if (answer === a) { a.bubbleGone = true; syncBuddy(); } }, reducedMotion() ? 140 : 420);
    }, ms);
  }

  function go(why) {
    const a = answer;
    if (!a || a.went) return;
    a.went = true; a.why = why;
    clearTimeout(a.armTimer);
    syncBuddy();
    paintBubble(); paintCard();
    if (!a.voice || a.audioFailed) scheduleFade(FADE_AFTER_MS);
    else if (why === 'late') { a.provisionalFade = true; scheduleFade(FADE_AFTER_MS); } // audio never started: cancelled if it does start
    if (!a.target) return; // words only: the buddy stays where it is
    // Late audio (spec section 3): the user has waited 1.2 s already, so the ring is at the target now and does not wait for the landing.
    // The text stays in the bubble that flies with the buddy.
    if (why === 'late') showRingFor(a);
    buddy.flyTo(() => landing(), 'rest').then((ok) => {
      if (!ok || answer !== a) return;
      if (!a.ringUp) showRingFor(a);
    });
  }

  function showRingFor(a) {
    a.ringUp = true;
    showRing();
    a.ringTimer = setTimeout(() => { if (answer === a) clearRing(); }, RING_MS);
    chrome.runtime.sendMessage({ type: 'tt:landed', turnId: a.turnId, at: Date.now() }).catch(() => {});
  }

  // From the service worker: the audio element fired 'playing' / 'ended', or the audio failed.
  const mine = (m) => answer && (m.turnId == null || m.turnId === answer.turnId);
  let early = null; // audio events of a turn whose answer is not here yet: { turnId, playing, ended, failed }
  const rememberEarly = (m, key) => { if (m.turnId != null && !answer) early = { ...(early?.turnId === m.turnId ? early : { turnId: m.turnId }), [key]: true }; };
  function audioPlaying(m) {
    if (!mine(m)) return rememberEarly(m, 'playing');
    answer.audioStarted = true;
    answer.provisionalFade = false;
    clearTimeout(answer.fadeTimer);
    if (!answer.went) go('playing');
    const a = answer;
    a.fadeTimer = setTimeout(() => scheduleFade(FADE_AFTER_MS), 45000); // safety: 'ended' never came
  }
  function audioEnded(m) { if (!mine(m)) return rememberEarly(m, 'ended'); if (answer.went) scheduleFade(FADE_AFTER_MS); }
  function audioFailed(m) {
    if (!mine(m)) return rememberEarly(m, 'failed');
    answer.audioFailed = true;
    if (!answer.went) go('audio failed');
    else { paintBubble(); scheduleFade(FADE_AFTER_MS); }
  }

  // ---------- point at an element ----------
  // The id is a bare number from the model's [POINT:<id>]. Elements and text lines share one numbering, so at most one of the two knows it.
  function point(msg) {
    const id = String(msg.id);
    const entry = registry.get(id);
    if (!entry && textRegistry.has(id)) return pointText(msg);
    if (!entry || !entry.el.isConnected) return { ok: false, error: t(lang, 'stale', { id }) };
    const r = liveRect(entry);
    if (r.top < 0 || r.top + r.height > innerHeight || r.left < 0 || r.left + r.width > innerWidth) {
      entry.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
    begin(msg, { kind: 'el', entry });
    return { ok: true, rect: liveRect(entry), at: Date.now() };
  }

  // ---------- point at text: spotlight ----------
  // The whole text line, as DOM Ranges (the model points at a line, not at words inside it).
  function rangesFor(block) {
    const { src } = block;
    // First and last characters that exist in the page (not the " | " that Tuntun added).
    let i0 = 0, i1 = src.length - 1;
    while (i0 <= i1 && !src[i0]) i0++;
    while (i1 >= i0 && !src[i1]) i1--;
    const byNode = new Map(); // text node -> [from, to)
    for (let i = i0; i <= i1; i++) {
      const s = src[i];
      if (!s) continue;
      const cur = byNode.get(s.node);
      if (cur) { cur[0] = Math.min(cur[0], s.off); cur[1] = Math.max(cur[1], s.off + 1); } else byNode.set(s.node, [s.off, s.off + 1]);
    }
    const ranges = [];
    for (const [node, [from, to]] of byNode) {
      const rg = document.createRange();
      rg.setStart(node, from); rg.setEnd(node, to);
      ranges.push(rg);
    }
    return ranges;
  }

  function pointText({ id, ...msg }) {
    const block = textRegistry.get(id);
    if (!block || block.src.some((s) => s && (!s.node.isConnected || s.off >= s.node.nodeValue.length))) return { ok: false, error: t(lang, 'stale', { id }) };
    const ranges = rangesFor(block);
    // Scroll the words into view (smooth unless the user prefers reduced motion).
    const rects = spotRects(ranges);
    const u = unionRect(rects.map((r) => ({ left: r.l, top: r.t, right: r.r, bottom: r.b })));
    if (u && (u.t < 0 || u.b > innerHeight || u.l < 0 || u.r > innerWidth)) {
      ranges[0].startContainer.parentElement.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
    }
    begin(msg, { kind: 'text', ranges, id });
    return { ok: true, at: Date.now(), spots: rects.length, rect: u && { left: u.l, top: u.t, width: u.r - u.l, height: u.b - u.t } };
  }

  // The answer has nothing to point at: words only. An explain turn (right-click on selected text) rings the selection.
  function say(msg) {
    begin(msg, msg.sel && core.selection ? { kind: 'sel', range: core.selection } : null);
    return { ok: true, at: Date.now() };
  }

  // Esc ends what is on screen; so does a click on the target, or focusing it. The spotlight goes on any click.
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (answer || ringShown || (ui && ui.card.style.display !== 'none'))) clearAnswer();
  }, true);
  addEventListener('click', (e) => {
    if (!ringShown || e.target === ui?.host) return;
    if (target.kind === 'el' ? e.composedPath().includes(target.entry.el) : true) clearRing();
  }, true);
  addEventListener('focusin', (e) => { if (ringShown && target?.kind === 'el' && e.composedPath().includes(target.entry.el)) clearRing(); }, true);

  // S15: a link on this page that reaches the agency's help or contact page, as a map id. Help words first, then FAQ.
  const HELP_LINK = [/help|bantuan|contact|hubungi|aduan|complaint|enquir|pertanyaan/i, /faq|soalan lazim/i];
  function findHelp() {
    for (const re of HELP_LINK) {
      for (const [id, it] of registry) {
        const el = it.el;
        if (it.crossOrigin || !el?.isConnected || !(el.tagName === 'A' || el.getAttribute('role') === 'link')) continue;
        const label = redact(nameOf(el));
        if (re.test(label)) return { id, label: clean(label, 60) };
      }
    }
    return null;
  }

  // The reply is still arriving and the user reads SPEAK (voice off or captions on): show it as it grows (S11).
  function partial(m) {
    if (!bub || answer || core.state === 'listening' || !m.text) return;
    bub.show({ kind: 'reply', text: m.text });
  }

  const HANDLERS = {
    'tt:map': () => buildMap(),
    'tt:find-help': async () => { await ready; return findHelp(); },
    'tt:partial': async (m) => { await ready; partial(m); return { ok: true }; },
    'tt:point': async (m) => { await ready; return core.state === 'listening' ? { ok: false, error: 'superseded' } : point(m); },
    'tt:say': async (m) => { await ready; return core.state === 'listening' ? { ok: false, error: 'superseded' } : say(m); },
    'tt:go': async (m) => { await ready; audioPlaying(m); return { ok: true }; },
    'tt:speech-end': async (m) => { await ready; audioEnded(m); return { ok: true }; },
    'tt:audio-failed': async (m) => { await ready; audioFailed(m); return { ok: true }; },
    'tt:clear': async () => { await ready; clearAnswer(); return { ok: true }; },
  };
  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    const h = HANDLERS[msg?.type];
    if (!h) return false;
    Promise.resolve(h(msg)).then(send);
    return true;
  });
  // Announce the new page so an active guide session can continue (background.js onNavigated).
  chrome.runtime.sendMessage({ type: 'tt:ready', doc: DOC }).catch(() => {});
})();

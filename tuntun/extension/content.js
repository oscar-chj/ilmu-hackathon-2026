// Tuntun content script, adapted from p3-dom-grounded-guide/extension/content.js: (1) page map from the DOM (elements and text blocks, redacted),
// (2) the answer: four corner marks on a mapped element or the words of a text block, a bubble and the checklist card.
// Loaded after i18n.js, redact.js, overlay.js, buddy.js, bubble.js and menu.js; ask.js (listening, keys) loads after it.
(() => {
  if (window.__ttLoaded) return;
  window.__ttLoaded = true;

  // true: the bubble beside the corner marks is drawn, only for a reply tagged [VIEW:label]. false: no pointing bubble; the marks stay.
  const SHOW_POINT_BUBBLE = true;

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
  // The DOM and CSS are in overlay.js, the flight in buddy.js, the top-centre bars and the bubble in bubble.js. This file owns the answer:
  // what the corner marks are on, when they appear, how long they stay, and the checklist card. ask.js owns the dock, the keys and the
  // radial menu. They share TT_CORE. At rest nothing but the dock is on the page (docs/ux-spec.md S01, decision 1).
  let ui = null, buddy = null, bub = null;
  let lang = 'en', prefs = { voice: true, captions: false, buddy: true };
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const core = (globalThis.TT_CORE = { state: 'idle', selection: null, prefsListeners: [] }); // state: idle | listening | busy

  const ARM_MS = 1200, MARKS_MS = 20000, FADE_AFTER_MS = 4000, PAD = 6, SETTLE_PAD = 8, SETTLE_MS = 250;
  let target = null; // what the marks are on: { kind: 'el', entry } | { kind: 'text', ranges, id } | { kind: 'sel', range }
  let answer = null; // the answer being shown: { turnId, voice, msg, target, went, audioFailed, bubbleUp, marksUp, timers... }
  let marksShown = false, settleAt = 0, marksSig = '';
  let cardState = null; // the checklist the user keeps: { id, card, step, ticks: Set<number>, shrunk }. Outlives answers; ends with x, a new card, or Esc never.

  const ready = (async () => {
    const [c, l, p, assets] = await Promise.all([chrome.storage.local.get({ ttTest: false }), getLang(), getPrefs(), chrome.runtime.sendMessage({ type: 'tt:assets' }).catch(() => null)]);
    lang = l; prefs = p;
    ui = globalThis.TT_OVERLAY.build(c.ttTest === true, assets || {}); // ttTest: tests ask for an open shadow root; real users never set it
    buddy = globalThis.TT_BUDDY.create(ui);
    bub = globalThis.TT_BUBBLE.create(ui, { lang: () => lang, buddy, onBar: () => layoutCard(), report: (m) => chrome.runtime.sendMessage({ type: 'tt:word', ...m }).catch(() => {}) });
    buddy.tick(() => { if (marksShown) { placeMarks(); return true; } return false; }); // the marks follow layout shifts that fire no event
    addEventListener('resize', () => { placeMarks(); layoutCard(); buddy.kick(); }, { passive: true });
    Object.assign(core, { ui, buddy, bub });
    syncDock();
    chrome.runtime.sendMessage({ type: 'tt:card-load' }).then((r) => { if (r?.state && !cardState) restoreCard(r.state); }).catch(() => {}); // a kept card follows the tab (S11)
  })();
  core.ready = ready;
  Object.assign(core, { lang: () => lang, prefs: () => prefs, reducedMotion });

  // The dock is the only thing at rest. The popup switch "Side button" hides it (Alt+T still works).
  function syncDock() { if (ui) ui.dockzone.hidden = !prefs.buddy; }
  core.syncDock = syncDock;

  const loadPrefs = () => getPrefs().then((p) => {
    prefs = p;
    if (answer?.bubbleUp) paintBubble();
    layoutCard();
    syncDock();
    for (const fn of core.prefsListeners) fn(p);
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.voiceOn || ch.captionsOn || ch.buddyOn)) loadPrefs(); });
  onLang((l) => { lang = l; if (!bub) return; bub.relang(); paintCard(); });

  // ---------- targets ----------
  // The target's box in viewport coordinates, or null when it is gone.
  function unionOfRanges(ranges) {
    const rs = [];
    for (const rg of ranges) for (const r of rg.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rs.push(r);
    return unionRect(rs);
  }

  // A field's marks also take in its label (label[for], a wrapping label, aria-labelledby): the label tells the user what to type.
  // A label taller than 120 px is skipped: it wraps a whole form, not just this field. Only the label's text counts, not its box.
  function labelBox(entry) {
    const el = entry.el;
    if (!/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return null;
    const root = el.getRootNode(), labels = [];
    if (el.id) labels.push(...root.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`));
    const wrap = el.closest('label'); if (wrap) labels.push(wrap);
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)) { const n = root.getElementById?.(id); if (n) labels.push(n); }
    const o = framesOffset(entry.frames);
    // The label's text rects, not its box: a block label is as wide as the page, and the marks would be too.
    const rects = [];
    for (const n of labels) {
      if (n.getBoundingClientRect().height > 120) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
    }
    const u = unionRect(rects.map((r) => ({ left: r.left + o.x, top: r.top + o.y, right: r.right + o.x, bottom: r.bottom + o.y })));
    return u && { l: u.l, t: u.t, r: u.r, b: u.b };
  }

  function targetRect() {
    if (!target) return null;
    if (target.kind === 'el') {
      const r = liveRect(target.entry), box = { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height }, lb = labelBox(target.entry);
      return lb ? { l: Math.min(box.l, lb.l), t: Math.min(box.t, lb.t), r: Math.max(box.r, lb.r), b: Math.max(box.b, lb.b) } : box;
    }
    if (target.kind === 'text') { const u = unionOfRanges(target.ranges); return u && { l: u.l, t: u.t, r: u.r, b: u.b }; }
    const r = target.range.getBoundingClientRect();
    return { l: r.left, t: r.top, r: r.right, b: r.bottom };
  }
  // What the user sees around the target (S09): the element, text or selection plus 6 px.
  function markBox() {
    const r = targetRect();
    return r && { l: r.l - PAD, t: r.t - PAD, r: r.r + PAD, b: r.b + PAD };
  }
  // The tip of the flying arrow lands on the top-left corner of the marks, turned toward their centre.
  function landing() {
    const b = markBox();
    if (!b) return bub.origin();
    return { x: b.l, y: b.t, angle: Math.atan2((b.r - b.l) / 2, -((b.b - b.t) / 2)) * 180 / Math.PI };
  }

  // ---------- corner marks ----------
  // Four L-shaped corners around the box (3 px, accent-strong, over a cream outline). At landing they start 8 px wider and close in over 250 ms.
  function placeMarks() {
    if (!marksShown || !ui) return;
    const b = markBox();
    if (!b) return;
    const k = settleAt ? Math.min(1, (performance.now() - settleAt) / SETTLE_MS) : 1;
    const extra = reducedMotion() ? 0 : SETTLE_PAD * (1 - k) ** 3; // ease-out cubic
    if (k >= 1) settleAt = 0;
    const l = b.l - extra, tp = b.t - extra, w = b.r - b.l + 2 * extra, h = b.b - b.t + 2 * extra;
    const sig = [l, tp, w, h].map((n) => n.toFixed(1)).join(',');
    if (sig === marksSig) return;
    marksSig = sig;
    Object.assign(ui.marks.style, { left: l + 'px', top: tp + 'px', width: w + 'px', height: h + 'px' });
    // Arm = clamp(12, 25% of the shorter side, 16) so the marks stay readable on a short link; never more than half a side, so they do not overlap.
    const arm = Math.min(Math.max(12, 0.25 * Math.min(w, h)), 16, Math.min(w, h) / 2), s = arm * 20 / 16, o = -2 * s / 20;
    const spots = [[o, o, 0], [w - s - o, o, 90], [w - s - o, h - s - o, 180], [o, h - s - o, 270]];
    ui.corners.forEach((c, i) => Object.assign(c.style, { left: spots[i][0] + 'px', top: spots[i][1] + 'px', width: s + 'px', height: s + 'px', transform: `rotate(${spots[i][2]}deg)` }));
  }

  function showMarks() {
    marksShown = true; marksSig = '';
    settleAt = reducedMotion() ? 0 : performance.now();
    ui.marks.classList.toggle('fast', reducedMotion());
    ui.marks.hidden = false;
    placeMarks();
    ui.marks.classList.add('on');
    buddy.kick();
  }

  function clearMarks() {
    marksShown = false; marksSig = '';
    if (!ui) return;
    ui.marks.classList.remove('on'); ui.marks.hidden = true;
    if (answer) clearTimeout(answer.marksTimer);
  }

  // ---------- bubble (C8) ----------
  // The bubble shows SHOW (short) when the voice is on and captions are off, otherwise SPEAK, so no information is lost.
  // Centred above the marks, below when there is no room above, else beside them, clear of the page's controls and links. No target: the top centre.
  const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
  const govUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)gov\.my$/i.test(x.hostname) ? x.href : ''; } catch { return ''; } };

  // Rects of what the bubble and the card should not cover (viewport coordinates): form controls, buttons, links, and the text of labels and
  // headings. A wrapper that holds `box`, and anything over a quarter of the viewport, is not content. `soft` adds paragraph text.
  const HARD = 'input:not([type=hidden]),select,textarea,button,a[href],[role=button],[role=link],[role=textbox],[role=combobox],[role=menuitem],summary';
  const TEXTY = 'label,h1,h2,h3,h4,h5,h6,legend,th';
  const SOFT = 'p,li,dd,dt,td,figcaption,blockquote';
  function pageRects(box, soft = false) {
    const out = [], vw = innerWidth, vh = innerHeight, range = document.createRange();
    const keep = (r) => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh && r.width * r.height < 0.25 * vw * vh
      && !(box && r.left <= box.l && r.right >= box.r && r.top <= box.t && r.bottom >= box.b);
    const push = (r, hard) => out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom, hard });
    for (const el of document.querySelectorAll(`${HARD},${TEXTY}${soft ? ',' + SOFT : ''}`)) {
      if (el.id === HOST_ID || el.closest(`#${HOST_ID}`)) continue;
      const hard = el.matches(HARD) || el.matches(TEXTY);
      if (el.matches(TEXTY) || (!hard && el.matches(SOFT))) {
        if (el.getBoundingClientRect().height === 0) continue;
        range.selectNodeContents(el);
        for (const r of range.getClientRects()) if (keep(r)) push(r, hard);
      } else {
        const r = el.getBoundingClientRect();
        if (keep(r)) push(r, true);
      }
    }
    return out;
  }
  core.pageRects = pageRects;

  // A card holds the facts, so the bubble beside the marks says what the marks are on and never repeats the card's big fact (m3 of the CR-03 review).
  const targetName = () => (target?.kind === 'el' ? clean(redact(nameOf(target.entry.el)), 40).split(' ').slice(0, 6).join(' ') : '');

  // The source's address as a link: only a *.gov.my address, and never for "this page" (S12).
  const sourceHref = (src) => (src && !src.page && src.url ? govUrl(src.url) : '');
  // The source line (S12), shared by the card and the reply bubble: "Source: <name> · <date>". The name is a link when link is set.
  function sourceLine(src, { first = false, link = false } = {}) {
    // The source's own title (set by the worker), never a web address: spec section 5.
    const name = src.page ? t(lang, 'thisPage') : (src.title || (src.url ? new URL(src.url, 'https://x').hostname : ''));
    const date = src.page ? fmtDate(lang, new Date().toISOString().slice(0, 10)) : fmtDate(lang, src.date);
    const line = mk('div', null, 'source' + (first ? ' first' : ''));
    const [pre, rest] = t(lang, 'sourceLine', { name: '\u0001', date: '\u0002' }).split('\u0001');
    const [mid, post] = rest.split('\u0002');
    const href = link ? sourceHref(src) : '';
    const shown = href ? Object.assign(mk('a', name), { href, target: '_blank', rel: 'noopener noreferrer' }) : name;
    line.append(pre, shown);
    if (date) { line.append(mid, mk('span', date, 'nowrap'), post); } else line.append(mid.replace(/\s*·\s*$/, ''));
    return line;
  }

  function paintBubble() {
    if (!answer) return;
    const a = answer;
    // Voice off: the reply text is the captions, at the top centre, and only when the Captions setting is on. With both off, the reply shows
    // nothing but the marks (and the card for [VIEW:card]).
    const quiet = !prefs.voice;
    if (quiet && !prefs.captions) { bub.hide(); layoutCard(); return; }
    // With voice on, the bubble beside the marks is for [VIEW:label] only (flag at the top). [VIEW:card] shows the card alone. With a target, any other view shows the marks alone.
    if (!quiet && (a.msg.view === 'card' || (a.target && !(SHOW_POINT_BUBBLE && a.msg.view === 'label')))) { bub.hide(); layoutCard(); return; }
    const full = quiet || prefs.captions || a.audioFailed;
    let text = (full ? a.msg.speak : a.msg.showText) || a.msg.speak;
    if (!full && a.msg.card?.items?.length && text === a.msg.card.title) text = targetName() || text;
    if (!text) { bub.hide(); return; }
    const box = !quiet && a.marksUp ? markBox() : null;
    const foot = a.msg.src ? sourceLine(a.msg.src, { link: true }) : null; // S12: a grounded answer with no card names its source here
    bub.bubble({ kind: 'reply', text, small: a.audioFailed && prefs.voice ? t(lang, 'voiceUnavailable') : '', speak: full, foot },
      box ? { box, blockers: pageRects(box), follow: markBox } : null);
    layoutCard(); // the card keeps off the bubble
  }

  // ---------- the checklist card (decision 8) ----------
  const cardKey = (c, step) => JSON.stringify([c.title, c.items, step?.total || 0]);
  const saveCard = () => chrome.runtime.sendMessage({ type: 'tt:card-save', state: cardState && { card: cardState.card, step: cardState.step, ticks: [...cardState.ticks], shrunk: cardState.shrunk } }).catch(() => {});

  // The card kind for its eyebrow, from what the card says. The model sends no kind, so this reads the title first, then the lines.
  const FEE = /\bRM\s?\d|\b(fee|fees|charge|price|cost|yuran|bayaran|fi|kos|harga)\b/i;
  const LATE = /\b(deadline|due|before|until|tarikh akhir|sebelum|selewat-lewatnya)\b|\b\d{1,2}\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mac|mei|ogo|okt|dis)/i;
  const DOCS = /\b(documents?|dokumen|bring|bawa|mykad|ic|passport|pasport|licen[cs]e|lesen|receipts?|resit|photos?|gambar|copy|copies|salinan|certificate|sijil|form|borang|card|kad)\b/i;
  function kindKey(c, step) {
    if (step) return 'cardSteps';
    if (c.link && !c.items.length) return 'cardHelpKind';
    for (const text of [c.title, c.items.join(' ')]) {
      if (FEE.test(text)) return 'cardFee';
      if (LATE.test(text)) return 'cardDeadline';
      if (DOCS.test(text)) return 'cardBring';
    }
    return 'cardDetails';
  }

  function showCard(msg) {
    const c = msg.card;
    if (!c) return; // an answer without a card leaves the user's checklist where it is
    const id = cardKey(c, msg.step);
    const same = cardState?.id === id;
    cardState = { id, card: c, step: msg.step || null, ticks: same ? cardState.ticks : new Set(), shrunk: same ? cardState.shrunk : false };
    paintCard(true);
    saveCard();
  }
  function restoreCard(s) {
    cardState = { id: cardKey(s.card, s.step), card: s.card, step: s.step || null, ticks: new Set(s.ticks || []), shrunk: !!s.shrunk };
    paintCard();
  }

  const doneSet = () => {
    const s = cardState, done = new Set(s.ticks);
    if (s.step && s.card.items.length === s.step.total) for (let i = 0; i < s.step.n - 1; i++) done.add(i); // the steps before this one are done
    return done;
  };
  const factOf = () => (cardState.step ? t(lang, 'stepOf', { n: cardState.step.n, total: cardState.step.total }) : cardState.card.title);
  const progress = (done, total) => `<svg class="ring-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="var(--tt-gray-300)" stroke-width="3"/><circle cx="12" cy="12" r="9" fill="none" stroke="var(--tt-green)" stroke-width="3" stroke-linecap="round" stroke-dasharray="${(56.55 * (total ? done / total : 0)).toFixed(2)} 56.55" transform="rotate(-90 12 12)"/></svg>`;

  function paintCard(fresh = false) {
    if (!ui) return;
    if (!cardState) { ui.card.hidden = true; ui.mini.hidden = true; return; }
    const s = cardState, c = s.card, I = ui.icons, done = doneSet(), total = c.items.length;
    if (s.shrunk) { // S13: a pill in the card's corner
      ui.card.hidden = true;
      ui.mini.replaceChildren();
      ui.mini.insertAdjacentHTML('afterbegin', progress(done.size, total));
      ui.mini.append(mk('span', factOf()));
      if (total) ui.mini.append(mk('span', ` · ${t(lang, 'miniOf', { n: done.size, total })}`, 'muted'));
      ui.mini.setAttribute('aria-label', t(lang, 'reopen'));
      ui.mini.onclick = () => { s.shrunk = false; paintCard(); saveCard(); };
      ui.mini.hidden = false;
      layoutCard();
      return;
    }
    ui.mini.hidden = true;
    const el = ui.card;
    el.style.animation = fresh ? '' : 'none';
    el.replaceChildren();
    const eyebrow = mk('div', null, 'eyebrow');
    const label = mk('div', null, 'eb-text');
    label.append(mk('span', t(lang, kindKey(c, s.step)), 'kind'));
    if (total && done.size) label.append(mk('span', `· ${t(lang, 'doneOf', { n: done.size, total })}`, 'prog'));
    const ghost = (icon, label, fn) => { const b = mk('button', null, 'ghost'); b.type = 'button'; b.innerHTML = I[icon]; b.setAttribute('aria-label', label); b.onclick = fn; return b; };
    const btns = mk('div', null, 'eb-btns');
    btns.append(ghost('minus', t(lang, 'shrink'), () => { s.shrunk = true; paintCard(); saveCard(); }), ghost('close', t(lang, 'close'), () => { cardState = null; paintCard(); saveCard(); }));
    eyebrow.append(label, btns);
    el.append(eyebrow);
    const fact = factOf();
    el.append(mk('div', fact, 'fact' + (fact.length > 26 ? ' long' : '')));
    if (c.task && !c.link) el.append(mk('div', t(lang, 'cardFor', { task: c.task }), 'sub'));
    if (total) {
      const ul = mk('ul', null, 'list');
      const draw = (all) => {
        ul.replaceChildren();
        c.items.slice(0, all ? undefined : 6).forEach((text, i) => {
          const li = mk('li');
          const row = mk('button', null, 'item' + (done.has(i) ? ' done' : '') + (s.step && c.items.length === s.step.total && i === s.step.n - 1 ? ' now' : ''));
          row.type = 'button';
          const check = mk('span', null, 'check'); check.innerHTML = I.tick;
          row.append(check, mk('span', text));
          row.setAttribute('aria-pressed', String(done.has(i)));
          row.onclick = () => { if (s.ticks.has(i)) s.ticks.delete(i); else s.ticks.add(i); paintCard(); saveCard(); };
          li.append(row); ul.append(li);
        });
      };
      draw(false);
      el.append(ul);
      const hint = mk('div', t(lang, 'scrollMore'), 'scrollhint'); hint.hidden = true; // shown only when the list is taller than the card's room
      const sync = () => { hint.hidden = true; hint.hidden = !(ul.scrollHeight > ul.clientHeight + 1 && ul.scrollTop + ul.clientHeight < ul.scrollHeight - 1); };
      ul.onscroll = sync; core.syncHint = sync;
      el.append(hint);
      if (total > 6) {
        const more = mk('button', t(lang, 'showAll', { n: total }), 'more'); more.type = 'button';
        more.onclick = () => { draw(true); more.remove(); layoutCard(); };
        el.append(more);
      }
    }
    // The agency's own page, opened only by the user's click, and only on *.gov.my: from the pack or a link of this page, never the model's words.
    const href = govUrl(c.link?.url) || sourceHref(c.src);
    if (href) {
      const a = mk('a', null, 'go'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      a.append(mk('span', t(lang, 'openOfficial')));
      a.insertAdjacentHTML('beforeend', I.open);
      el.append(a);
    }
    if (c.src) el.append(sourceLine(c.src, { first: !(href || total) })); // the card's source line: plain text, its button opens the page
    el.hidden = false;
    layoutCard();
  }

  // The page's header: the lowest bottom edge of a wide header or nav bar at the top of the viewport. The card sits below it, so the top nav stays reachable.
  function headerBottom() {
    let b = 0;
    for (const el of document.querySelectorAll('header,[role=banner],nav,[role=navigation]')) {
      if (el.closest(`#${HOST_ID}`)) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 0.5 * innerWidth && r.top <= 120 && r.bottom > 0 && r.bottom <= 0.4 * innerHeight) b = Math.max(b, r.bottom);
    }
    return b;
  }

  // Where the card goes (S11). Never bottom-right: that is where agency chat widgets live (the 400 x 200 px corner is off limits).
  // The top bar (listening, typing, thinking) is kept clear too: the card starts below it.
  function topBarRects() { return [ui.bar, ui.typebar, ui.pill].filter((e) => e && !e.hidden).map((e) => e.getBoundingClientRect()); }
  function topBarBottoms() { return topBarRects().map((r) => r.bottom); }
  //   0. Beside the highlight (the marks), on the side with more free space, when there is one.
  //   1. Top-right, 16 px below the page header, when it covers no link, heading, label or form control, and not the marks or the bubble.
  //   2. Otherwise the least-covering spot on the left side, clear of the dock and its two hover circles.
  // The shrunk pill keeps the corner the card was in: same side, same top.
  let cardSpot = null; // { side: 'right' | 'left', top, left } of the card as last placed
  function layoutCard() { placeCard(); core.syncHint?.(); }
  function placeCard() {
    if (!ui || !cardState) return;
    const shrunk = cardState.shrunk, el = shrunk ? ui.mini : ui.card;
    if (el.hidden) return;
    const vw = innerWidth, vh = innerHeight, M = 24;
    const top0 = Math.max(M, Math.round(headerBottom()) + 16, ...topBarBottoms().map((b) => Math.round(b) + 8)); // below the header, and below the top bar when it is up
    const CHAT = { l: vw - 400, t: vh - 200, r: vw, b: vh }; // the chat-widget corner
    if (!shrunk) el.style.maxHeight = ''; // measure at the natural height first
    let w = el.offsetWidth, h = el.offsetHeight;
    const keepOut = [marksShown ? markBox() : null, ui.bubble.hidden ? null : ui.bubble.getBoundingClientRect(), ...topBarRects()]
      .filter(Boolean).map((r) => { const q = { l: r.l ?? r.left, t: r.t ?? r.top, r: r.r ?? r.right, b: r.b ?? r.bottom }; return { l: q.l - 8, t: q.t - 8, r: q.r + 8, b: q.b + 8 }; });
    const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    const ov = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
    const rects = pageRects(null, true);
    const dockY = vh / 2, DOCK = { l: 0, t: dockY - 32 - 56, r: 260, b: dockY + 32 + 56 }; // the dock and where its hover circles open
    const costOf = (c, { dock = false } = {}) => {
      let cost = 0;
      if (hit(c, CHAT)) cost += 1e12;
      for (const k of keepOut) if (hit(c, k)) cost += 1e9;
      if (dock && hit(c, DOCK)) cost += 1e6;
      for (const r of rects) if (hit(c, r)) cost += r.hard ? 1e4 + ov(c, r) / 10 : ov(c, r) / 100;
      return cost;
    };
    const rectAt = (l, t) => ({ l, t, r: l + w, b: t + h });
    const place = (side, l, t) => { cardSpot = { side, left: l, top: t }; Object.assign(el.style, { left: l + 'px', top: t + 'px' }); };

    if (shrunk) { // the pill: the card's corner, then down that column until it is clear of the marks and the bubble
      const side = cardSpot?.side || 'right', t0 = cardSpot?.top ?? top0;
      const l = cardSpot?.left ?? (side === 'right' ? vw - w - M : 64); // the card's own left edge: a card beside a highlight is not on the edge
      let t = t0;
      while (t + h < vh - M && keepOut.some((k) => hit(rectAt(l, t), k))) t += 24;
      Object.assign(el.style, { left: l + 'px', top: t + 'px' });
      return;
    }

    // The card grows to fit the window (viewport height - top - 24 px) and scrolls only past that, so a list of 6 never loses a row (N1).
    // On the right it must also stay out of the chat-widget corner; a card too tall for that goes to the left instead of shrinking.
    const limit = Math.max(240, vh - top0 - M);
    const capRight = Math.max(240, Math.min(limit, vh - 200 - top0)); // the right column's height when the left is worse

    // 0. Beside the highlight (N2): on the side with more free space, 12 px from the marks, centred on them vertically, inside the viewport.
    // A highlight within 15% of the viewport width of the middle takes the nearer edge column instead. Nothing is centred.
    const hl = markBox();
    if (hl) {
      el.style.maxHeight = limit + 'px';
      h = el.offsetHeight;
      const cx = (hl.l + hl.r) / 2, G = 12;
      const t = Math.max(top0, Math.min(Math.round((hl.t + hl.b) / 2 - h / 2), vh - h - M)); // centred on the group, like the bubble
      const cands = [];
      if (Math.abs(cx - vw / 2) >= vw * 0.15) {
        const freeR = vw - hl.r - M, freeL = hl.l - M;
        const sides = freeR >= freeL ? ['right', 'left'] : ['left', 'right'];
        for (const s of sides) cands.push({ side: s, l: s === 'right' ? hl.r + G : hl.l - G - w });
      }
      cands.push({ side: cx < vw / 2 ? 'left' : 'right', l: cx < vw / 2 ? M : vw - w - M }); // the nearer edge column
      for (const c of cands) {
        if (c.l < M || c.l + w > vw - M) continue;
        if (costOf(rectAt(c.l, t), { dock: true }) < 1e4) { place(c.side, c.l, t); return; }
      }
    }
    const right = { l: vw - w - M, t: top0, r: vw - M, b: top0 + Math.min(h, limit) };
    const rightCost = costOf(right);
    if (rightCost < 1e4) { el.style.maxHeight = limit + 'px'; place('right', right.l, right.t); return; }

    // Left side: x 64 (beside the dock) or x 272 (past its hover circles), y from just below the header down; the cheapest spot wins.
    el.style.maxHeight = limit + 'px';
    h = el.offsetHeight;
    let best = null;
    const xs = [64, 272]; // plus the columns just left of the chat corner, so a tall card can sit beside the page's text, not on it
    for (let x = vw - 400 - 16 - w; x > 272 + 40; x -= 60) xs.push(x);
    for (const x of xs) {
      for (let i = 0; i <= 8; i++) {
        const t = Math.round(top0 + (Math.max(top0, vh - h - M) - top0) * (i / 8));
        const c = rectAt(x, t);
        const cost = costOf(c, { dock: true }) + (vw - x) / 1000 + i * 0.1;
        if (!best || cost < best.cost) best = { cost, l: x, t };
      }
    }
    if (best.cost < rightCost) place('left', best.l, best.t);
    else { el.style.maxHeight = capRight + 'px'; place('right', right.l, right.t); }
  }
  core.layoutCard = layoutCard;

  // ---------- one answer, start to end (C2: voice leads, the cursor follows) ----------
  // The reply arrives (arm). When the audio starts playing, or after 1.2 s, the buddy flies out of the pill (go). When it lands, the corner
  // marks and the bubble appear. The bubble fades 4 s after the speech ends; the marks stay 20 s.
  // keepBubble: the thinking pill stays. dropCard: also end the user's checklist (a full reset only).
  function clearAnswer({ keepBubble = false, dropCard = false } = {}) {
    if (answer) { clearTimeout(answer.armTimer); clearTimeout(answer.fadeTimer); clearTimeout(answer.marksTimer); }
    clearMarks();
    buddy?.cancel();
    answer = null; target = null;
    if (ui && dropCard) { cardState = null; paintCard(); saveCard(); }
    if (!keepBubble) bub?.hide();
  }
  core.clearAnswer = clearAnswer;

  function begin(msg, tgt) {
    clearAnswer({ keepBubble: true }); // the thinking pill stays until the answer is ready to show
    target = tgt;
    answer = { turnId: msg.turnId, voice: msg.voice !== false, msg, target: tgt, went: false, audioFailed: false, audioStarted: false, bubbleUp: false, marksUp: false, fadeMs: null };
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
    if (!a.bubbleUp) { a.fadeMs = ms; return; } // the bubble is still on its way (the flight); it fades from the moment it shows
    a.fadeMs = null;
    a.fadeTimer = setTimeout(() => { if (answer === a) bub.fadeOut(); }, ms);
  }

  function showBubble(a) {
    a.bubbleUp = true;
    paintBubble();
    if (a.fadeMs != null) scheduleFade(a.fadeMs);
  }

  function go(why) {
    const a = answer;
    if (!a || a.went) return;
    a.went = true; a.why = why;
    clearTimeout(a.armTimer);
    showCard(a.msg);
    if (!a.voice || a.audioFailed) a.fadeMs = FADE_AFTER_MS;
    else if (why === 'late') { a.provisionalFade = true; a.fadeMs = FADE_AFTER_MS; } // audio never started: cancelled if it does start
    if (!a.target) { showBubble(a); return; } // nothing to point at: the pill turns into the bubble in place (S10b)
    const from = bub.origin();
    bub.releasePill();
    buddy.fly(from, landing).then((ok) => {
      if (answer !== a) return;
      if (ok) {
        a.marksUp = true;
        showMarks();
        a.marksTimer = setTimeout(() => { if (answer === a) clearMarks(); }, MARKS_MS);
      }
      showBubble(a);
      layoutCard();
      if (ok) chrome.runtime.sendMessage({ type: 'tt:landed', turnId: a.turnId, at: Date.now() }).catch(() => {});
    });
  }

  // From the service worker: the audio element fired 'playing' / 'ended', or the audio failed.
  const mine = (m) => answer && (m.turnId == null || m.turnId === answer.turnId);
  let early = null; // audio events of a turn whose answer is not here yet: { turnId, playing, ended, failed }
  const rememberEarly = (m, key) => { if (m.turnId != null && !answer) early = { ...(early?.turnId === m.turnId ? early : { turnId: m.turnId }), [key]: true }; };
  function audioPlaying(m) {
    if (!mine(m)) return rememberEarly(m, 'playing');
    answer.audioStarted = true;
    answer.provisionalFade = false;
    clearTimeout(answer.fadeTimer); answer.fadeMs = null;
    if (!answer.went) go('playing');
    const a = answer;
    a.fadeTimer = setTimeout(() => scheduleFade(FADE_AFTER_MS), 45000); // safety: 'ended' never came
  }
  function audioEnded(m) { if (!mine(m)) return rememberEarly(m, 'ended'); if (answer.went) scheduleFade(FADE_AFTER_MS); }
  function audioFailed(m) {
    if (!mine(m)) return rememberEarly(m, 'failed');
    answer.audioFailed = true;
    if (!answer.went) go('audio failed');
    else { if (answer.bubbleUp) paintBubble(); scheduleFade(FADE_AFTER_MS); }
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

  // ---------- point at text ----------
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
    const u = unionOfRanges(ranges);
    if (u && (u.t < 0 || u.b > innerHeight || u.l < 0 || u.r > innerWidth)) {
      ranges[0].startContainer.parentElement.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' });
    }
    begin(msg, { kind: 'text', ranges, id });
    return { ok: true, at: Date.now(), rect: u && { left: u.l, top: u.t, width: u.r - u.l, height: u.b - u.t } };
  }

  // The answer has nothing to point at: words only. An explain turn (right-click on selected text) marks the selection.
  function say(msg) {
    begin(msg, msg.sel && core.selection ? { kind: 'sel', range: core.selection } : null);
    return { ok: true, at: Date.now() };
  }

  // Esc ends what is on screen, except the user's checklist; so does a click on the target, or focusing it.
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (answer || marksShown)) clearAnswer();
  }, true);
  addEventListener('click', (e) => {
    if (!marksShown || e.target === ui?.host) return;
    if (target.kind === 'el' ? e.composedPath().includes(target.entry.el) : true) clearMarks();
  }, true);
  addEventListener('focusin', (e) => { if (marksShown && target?.kind === 'el' && e.composedPath().includes(target.entry.el)) clearMarks(); }, true);

  // A link on this page that reaches the agency's help or contact page, as a map id. Help words first, then FAQ.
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

  // The reply is still arriving and the user reads SPEAK (captions on, or voice off with captions on): show it as it grows (S10c).
  function partial(m) {
    if (!bub || answer || core.state === 'listening' || !m.text || !prefs.captions) return;
    bub.bubble({ kind: 'reply', text: m.text, speak: true }, null);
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
    'tt:clear': async (m) => { await ready; clearAnswer({ dropCard: !!m.all }); return { ok: true }; },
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

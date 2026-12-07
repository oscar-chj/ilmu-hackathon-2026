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
  const CLICKABLE_SEL = 'a[href],button,[role=button],[role=link],input[type=submit]'; // a click here stops Tuntun's speech and turn (D2)
  const CHROME_SEL = 'nav,footer,header,[role="navigation"],[role="contentinfo"],[role="banner"]';
  const MODAL_SEL = '[role="dialog"],[aria-modal="true"],.modal.show';
  const ACTIVE_SCOPE_SEL = 'form,[role="form"],[role="tabpanel"]:not([hidden]),.tab-pane.active';
  const NAV_FOOTER_SEL = 'nav,footer,[role="navigation"],[role="contentinfo"]';
  const MENU_SCOPE_SEL = 'nav,header,[role="navigation"],[role="menu"]';
  const MENU_PARENT_SEL = 'li,[aria-haspopup],[role="menuitem"]';
  const MENU_CHILD_SEL = 'a[href],button,[role="menuitem"]';
  const SUBMENU_CAP = 25;
  const HIDDEN_SEL = '[aria-hidden="true"],[inert]';
  const SKIP = new Set(['SELECT', 'OPTION', 'TEXTAREA', 'INPUT', 'SCRIPT', 'STYLE', 'NOSCRIPT']);
  const HOST_ID = '__tt_overlay';
  const { t, getLang, onLang, getPrefs, fmtDate } = globalThis.TT_I18N;
  const { redact, redactPrivate, spans, MARK } = globalThis.TT_REDACT;
  const CUSTOM_SELECT_SEL = '[role="combobox"],[role="listbox"]';
  const PRIVATE_CONTAINER_SEL = 'form,[role="form"]';
  const PRIVATE_SUMMARY_HINT = /\b(?:nama|name|alamat|address|majikan|employer|no\.?\s*(?:cukai|kp|kad\s*pengenalan|rujukan)|tin\b|mykad|pendapatan|income|baki|balance|jumlah\s*(?:cukai|pendapatan|pelepasan)|profil|profile|maklumat\s+(?:pembayar|individu|peribadi)|ringkasan|summary)\b/i;
  const DOC = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
  const IS_TOP = window === window.top;
  let registry = new Map(); // id -> { el, frames: [iframe elements, outermost first] }

  const clean = (s, max = 80) => (s || '').replace(/\s+/g, ' ').trim().slice(0, max);

  // Visible text of a node, skipping form controls (and optionally custom dropdowns) so values never leak in.
  function textOf(node, max = 80, skipCustom = false) {
    let out = '';
    const walk = (n) => {
      if (out.length > max * 2) return;
      if (n.nodeType === 3) { out += n.nodeValue + ' '; return; }
      if (n.nodeType !== 1 || SKIP.has(n.tagName) || (skipCustom && n.matches?.(CUSTOM_SELECT_SEL))) return;
      for (const c of n.childNodes) walk(c);
    };
    walk(node);
    return clean(out, max);
  }

  function isPrivateContainer(el) {
    if (!el?.closest) return false;
    if (el.closest(PRIVATE_CONTAINER_SEL)) return true;
    for (let box = el.closest('table,dl,section,article,[class*="profile"],[class*="summary"],[class*="card"]'); box; box = box.parentElement?.closest('table,dl,section,article,[class*="profile"],[class*="summary"],[class*="card"]')) {
      for (const h of box.querySelectorAll('h1,h2,h3,h4,h5,h6,caption,legend,summary,th,dt')) {
        if (PRIVATE_SUMMARY_HINT.test(textOf(h, 120))) return true;
      }
      if (box.previousElementSibling && PRIVATE_SUMMARY_HINT.test(textOf(box.previousElementSibling, 120))) return true;
    }
    return false;
  }

  function nameOf(el) {
    const root = el.getRootNode(); // Document or ShadowRoot: ids resolve inside the same tree
    const byId = (id) => root.getElementById?.(id) || null;
    const isCustomSelect = el.matches?.(CUSTOM_SELECT_SEL);
    const lb = el.getAttribute('aria-labelledby');
    if (lb) { const t = clean(lb.split(/\s+/).map((id) => (byId(id) ? textOf(byId(id)) : '')).join(' ')); if (t) return t; }
    const al = clean(el.getAttribute('aria-label')); if (al) return al;
    if (el.id) { const l = root.querySelector(`label[for="${CSS.escape(el.id)}"]`); const t = l && textOf(l, 80, isCustomSelect); if (t) return t; }
    const wrap = el.closest('label'); const wt = wrap && textOf(wrap, 80, isCustomSelect); if (wt) return wt;
    if (!isCustomSelect && (/^(BUTTON|A|SUMMARY|H[1-6])$/.test(el.tagName) || el.hasAttribute('role'))) { const t = textOf(el); if (t) return t; }
    if (el.tagName === 'INPUT' && /^(submit|button|reset)$/.test(el.type)) return clean(el.value); // button caption, not user data
    if (el.tagName === 'SELECT') { const o = el.querySelector('option[value=""]'); const ot = o && clean(o.textContent); if (ot) return ot; }
    const ph = clean(el.getAttribute('placeholder')); if (ph) return ph;
    const ti = clean(el.getAttribute('title')); if (ti) return ti;
    const prev = el.previousElementSibling && textOf(el.previousElementSibling, 60); if (prev) return prev;
    return el.parentElement ? textOf(el.parentElement, 60, isCustomSelect) : '';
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
    if (el.matches?.(CUSTOM_SELECT_SEL)) {
      const val = el.getAttribute('aria-valuenow') || textOf(el);
      const ph = clean(el.getAttribute('placeholder') || el.dataset?.placeholder);
      return val && val !== ph ? 'filled' : 'empty';
    }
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

  // Links on this page to its own agency (*.gov.my), for the worker to pick from (C6 source 2). The worker checks the host again.
  const siteOf = (h) => h.toLowerCase().split('.').filter(Boolean).slice(-3).join('.');
  function collectLinks() {
    const out = [], seen = new Set();
    const sameAgency = (h) => h === location.hostname || (/(^|\.)gov\.my$/i.test(h) && /(^|\.)gov\.my$/i.test(location.hostname) && siteOf(h) === siteOf(location.hostname));
    for (const a of document.querySelectorAll('a[href]')) {
      if (out.length >= 400) break;
      if (a.closest(HIDDEN_SEL)) continue;
      let u;
      try { u = new URL(a.href, location.href); } catch { continue; }
      if (!sameAgency(u.hostname) || !/^https?:$/.test(u.protocol) || seen.has(u.href)) continue;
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
  const NO_TEXT = 'script,style,noscript,template,textarea,select,option,input,button,h1,h2,h3,h4,h5,h6,summary,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],[role="listbox"],[type="password"]';
  // C6: a text line carries up to SNIPPET characters (was 160, which cut most gov.my paragraphs); the whole map is about MAP_CAP characters.
  const MAX_TEXT_NODES = 4000, MAX_DIV_CHARS = 600, SNIPPET = 600, MAP_CAP = 16000, MIN_TEXT_BUDGET = 4000;
  let textRegistry = new Map(); // id -> block. One id space with `registry`: every map line has its own number, so an id never means two things

  const unionRect = (rects) => rects.reduce((u, r) => (u ? { l: Math.min(u.l, r.left), t: Math.min(u.t, r.top), r: Math.max(u.r, r.right), b: Math.max(u.b, r.bottom) }
    : { l: r.left, t: r.top, r: r.right, b: r.bottom }), null);

  // One block: normalised text R (redacted), plus the maps that lead from a character of R back to a DOM text node.
  //   src[i]  = { node, off } of the i-th char of the normalised text N, or null for characters Tuntun added (" | ").
  //   map2[j] = [start, end) in N that the j-th char of R came from (one char, or a whole redacted span).
  function buildBlock(el, nodes) {
    const priv = isPrivateContainer(el);
    if (priv && el.tagName === 'DD') return null; // suppress personal definition values in private containers
    const chars = [], src = [];
    const rects = [];
    let lastCell = null;
    const range = document.createRange();
    for (const node of nodes) {
      if (priv && el.tagName === 'TR') {
        const cell = node.parentElement.closest('td,th');
        if (cell?.previousElementSibling) continue; // keep label cell only in private tables
      }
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
    for (const [a, b] of spans(N, priv ? { strict: true } : undefined)) {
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

  function isVisibleEl(el) {
    if (!el?.isConnected || el.closest(HIDDEN_SEL)) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.ownerDocument.defaultView.getComputedStyle(el).visibility !== 'hidden';
  }

  function hiddenSubmenuOf(el) {
    if (!el.closest(MENU_SCOPE_SEL)) return null;
    const container = el.parentElement?.closest(MENU_PARENT_SEL) || el.parentElement;
    if (!container || container.matches(MENU_SCOPE_SEL)) return null;
    const items = [], seen = new Set();
    for (const c of container.querySelectorAll(MENU_CHILD_SEL)) {
      if (c === el || c.id === HOST_ID || c.closest('[inert]') || isVisibleEl(c)) continue;
      const label = clean(redact(nameOf(c)), 40).replace(/"/g, "'");
      if (!label || seen.has(label)) continue;
      seen.add(label);
      items.push(label);
      if (items.length >= SUBMENU_CAP) break;
    }
    return items.length ? { items, container } : null;
  }

  const AUTH_OTP_HINT = /\b(?:otp|tac|verification.?code|kod.?pengesahan)\b/i;
  const AUTH_CAPTCHA_SEL = '[class*="captcha"],[id*="captcha"],iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="turnstile"]';
  function hasAuthGate() {
    for (const el of document.querySelectorAll('input[type="password"],input:not([type=hidden])')) {
      if (!isVisibleEl(el)) continue;
      if (el.type === 'password') return true;
      const sig = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${nameOf(el)}`;
      if (AUTH_OTP_HINT.test(sig)) return true;
    }
    return [...document.querySelectorAll(AUTH_CAPTCHA_SEL)].some(isVisibleEl);
  }

  function buildMap() {
    const items = [];
    collect(document, [], items);
    const blocks = collectTextBlocks();
    registry = new Map();
    textRegistry = new Map();
    const header = `viewport ${innerWidth}x${innerHeight} scroll ${Math.round(scrollX)},${Math.round(scrollY)}\n`;
    const elemCap = MAP_CAP - header.length - (blocks.length ? MIN_TEXT_BUDGET : 0);

    const cands = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i], r = liveRect(it);
      const inView = r.top < innerHeight && r.top + r.height > 0 && r.left < innerWidth && r.left + r.width > 0;
      const pos = `@${Math.round(r.left + scrollX)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}${inView ? ' inview' : ''}`;
      if (it.crossOrigin) {
        cands.push({ domIdx: i, tier: inView ? 0 : 3, crossOrigin: true, body: `iframe cross-origin "${redact(clean(it.el.title, 60))}" unreadable ${pos}` });
        continue;
      }
      const el = it.el, scrub = isPrivateContainer(el) ? redactPrivate : redact;
      const name = nameOf(el), hint = scrub(hintOf(el, name)).replace(/"/g, "'");
      if (!CONTROL_TAG.has(el.tagName) && !name && !hint) continue; // skip nameless links/buttons/headings (e.g. icon links)
      const sub = hiddenSubmenuOf(el);
      if (sub) it.menuContainer = sub.container;
      const flags = [stateOf(el), el.required && 'required', el.disabled && 'disabled', it.where].filter(Boolean).join(' ');
      const body = `${roleOf(el)} "${scrub(name).replace(/"/g, "'")}"${flags ? ' ' + flags : ''}${hint ? ` hint:"${hint}"` : ''}${sub ? ` submenu:"${sub.items.join('; ')}"` : ''} ${pos}`;
      const tier = inView
        ? (el.closest(MODAL_SEL) ? 0 : el.closest(CHROME_SEL) ? 3 : el.closest(ACTIVE_SCOPE_SEL) ? 1 : 2)
        : (el.closest(CHROME_SEL) ? 5 : 4);
      cands.push({ domIdx: i, tier, it, body });
    }

    // Prioritize active modal/form & in-view elements when over budget, then restore DOM order so small pages have zero ID churn.
    const kept = [];
    let elemUsed = 0;
    for (const c of [...cands].sort((a, b) => a.tier - b.tier || a.domIdx - b.domIdx)) {
      const est = (c.crossOrigin ? 4 : 5) + c.body.length;
      if (elemUsed + est > elemCap) break;
      elemUsed += est;
      kept.push(c);
    }
    kept.sort((a, b) => a.domIdx - b.domIdx);

    const lines = [];
    let n = 0, f = 0;
    for (const c of kept) {
      if (c.crossOrigin) { lines.push(`f${++f} ${c.body}`); continue; }
      const id = String(++n);
      registry.set(id, c.it);
      lines.push(`${id} ${c.body}`);
    }

    // Text lines: in-view first, and main-body content before nav/header/footer chrome, until the map reaches MAP_CAP characters.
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
    const linesLen = lines.length ? lines.join('\n').length + 1 : 0;
    let budget = Math.max(0, MAP_CAP - header.length - linesLen);
    const textLines = [];
    for (const b of ordered) {
      const id = String(n + textLines.length + 1); // text lines continue numbering after kept elements
      const w = Math.round(b.rect.r - b.rect.l), h = Math.round(b.rect.b - b.rect.t);
      const line = `${id} text "${b.R.slice(0, SNIPPET).replace(/"/g, "'")}" @${Math.round(b.rect.l + scrollX)},${Math.round(b.rect.t + scrollY)} ${w}x${h}${b.inView ? ' inview' : ''}`;
      if (line.length + 1 > budget) break;
      budget -= line.length + 1;
      textLines.push(line);
      textRegistry.set(id, b);
    }
    const text = header + lines.concat(textLines).join('\n');
    // doc: one random token per page load, so the worker can tell a new page from a repeat event.
    return { text, count: n, textCount: textLines.length, crossOriginFrames: f, title: redact(document.title), url: location.href, doc: DOC, authGate: hasAuthGate(), links: collectLinks() };
  }


  // ---------- overlay ----------
  // The DOM and CSS are in overlay.js, the flight in buddy.js, the top-centre bars and the bubble in bubble.js. This file owns the answer:
  // what the corner marks are on, when they appear, how long they stay, and the checklist card. ask.js owns the dock, the keys and the
  // radial menu. They share TT_CORE. At rest nothing but the dock is on the page (docs/ux-spec.md S01, decision 1).
  let ui = null, buddy = null, bub = null;
  let lang = 'en', prefs = { voice: true, captions: false, buddy: true };
  const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const core = (globalThis.TT_CORE = { state: 'idle', selection: null, prefsListeners: [] }); // state: idle | listening | busy
  // When the user's key or click came. The replay and the tests read these two stamps from the page's DOM (the worker logs keyAt too).
  core.stamp = () => { const t = Date.now(); document.documentElement.dataset.ttKeyAt = t; return t; };
  core.clearedStamp = () => requestAnimationFrame(() => { document.documentElement.dataset.ttClearedAt = Date.now(); });
  // Tell the worker the user stopped or changed the turn (D1). The page clears itself first and never waits for the reply.
  core.sendCancel = (reason, keyAt = null) => chrome.runtime.sendMessage({ type: 'tt:cancel', reason, keyAt }).catch(() => {});

  const ARM_MS = 1200, MARKS_MS = 20000, FADE_AFTER_MS = 4000, PAD = 6, SETTLE_PAD = 8, SETTLE_MS = 250;
  let target = null; // what the marks are on: { kind: 'el', entry } | { kind: 'text', ranges, id } | { kind: 'sel', range }
  let answer = null; // the answer being shown: { turnId, voice, msg, target, went, audioFailed, bubbleUp, marksUp, timers... }
  let marksShown = false, settleAt = 0, marksSig = '';
  let cardState = null; // the checklist the user keeps: { id, card, step, ticks: Set<number>, shrunk }. Outlives answers; ends with x, a new card, or Esc never.

  const ready = (async () => {
    const [c, l, p, assets] = await Promise.all([chrome.storage.local.get({ ttTest: false }), getLang(), getPrefs(), chrome.runtime.sendMessage({ type: 'tt:assets' }).catch(() => null)]);
    lang = l; prefs = p;
    ui = globalThis.TT_OVERLAY.build(c.ttTest === true, assets || {}); // ttTest: tests ask for an open shadow root; real users never set it
    ui.flowX.onclick = dismissFlow;
    buddy = globalThis.TT_BUDDY.create(ui);
    bub = globalThis.TT_BUBBLE.create(ui, { lang: () => lang, buddy, onBar: () => layoutCard(), report: (m) => chrome.runtime.sendMessage({ type: 'tt:word', ...m }).catch(() => {}) });
    buddy.tick(() => { if (marksShown) { placeMarks(); placeFlow(); return true; } return false; }); // the marks follow layout shifts that fire no event
    addEventListener('resize', () => { placeMarks(); placeFlow(); layoutCard(); buddy.kick(); }, { passive: true });
    Object.assign(core, { ui, buddy, bub });
    syncDock();
    if (IS_TOP) chrome.runtime.sendMessage({ type: 'tt:card-load' }).then((r) => { if (r?.state && !cardState) restoreCard(r.state); }).catch(() => {}); // a kept card follows the tab (S11)
    if (IS_TOP) chrome.runtime.sendMessage({ type: 'tt:flow-load' }).then(paintFlow).catch(() => {}); // the chip after a reload (D4)
  })();
  core.ready = ready;
  Object.assign(core, { lang: () => lang, prefs: () => prefs, reducedMotion });

  // The dock is the only thing at rest. The popup switch "Side button" hides it (Alt+T still works).
  function syncDock() { if (ui) ui.dockzone.hidden = !IS_TOP || !prefs.buddy; }
  core.syncDock = syncDock;

  const loadPrefs = () => getPrefs().then((p) => {
    prefs = p;
    if (answer?.bubbleUp) paintBubble();
    layoutCard();
    syncDock();
    for (const fn of core.prefsListeners) fn(p);
  });
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && (ch.voiceOn || ch.captionsOn || ch.buddyOn)) loadPrefs(); });
  onLang((l) => { lang = l; if (!bub) return; bub.relang(); paintCard(); if (flowShown) chrome.runtime.sendMessage({ type: 'tt:flow-load' }).then(paintFlow).catch(() => {}); });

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

  // One element's box, with its label's text when it has one.
  function elementBox(entry) {
    const r = liveRect(entry), box = { l: r.left, t: r.top, r: r.left + r.width, b: r.top + r.height }, lb = labelBox(entry);
    return lb ? { l: Math.min(box.l, lb.l), t: Math.min(box.t, lb.t), r: Math.max(box.r, lb.r), b: Math.max(box.b, lb.b) } : box;
  }
  function targetRect() {
    if (!target) return null;
    if (target.kind === 'el') {
      // A reply that points at several elements: the marks and the bubble take the box of all of them (target.more holds the others).
      const boxes = [target.entry, ...(target.more || [])].map(elementBox);
      return { l: Math.min(...boxes.map((b) => b.l)), t: Math.min(...boxes.map((b) => b.t)), r: Math.max(...boxes.map((b) => b.r)), b: Math.max(...boxes.map((b) => b.b)) };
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
    placeFlow();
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
    if (!IS_TOP || !answer) return;
    const a = answer;
    // Voice off: the reply text is the captions, at the top centre, and only when the Captions setting is on (unless a cap notice needs display).
    const quiet = !prefs.voice;
    if (quiet && !prefs.captions && !a.msg.notice) { bub.hide(); layoutCard(); return; }
    const buttons = a.submenuWatch && !a.submenuWatch.done ? [{ label: 'submenuNext', onClick: () => advanceSubmenu() }] : null;
    const label = a.msg.label; // an element pointer shows its label beside the marks, whatever the view (D7)
    // With voice on, the bubble beside the marks is for [VIEW:label] only (flag at the top), unless a submenu step needs its button.
    if (!label && !quiet && !buttons && (a.msg.view === 'card' || (a.target && !(SHOW_POINT_BUBBLE && a.msg.view === 'label')))) { bub.hide(); layoutCard(); return; }
    const full = !label && (quiet || prefs.captions || a.audioFailed);
    let text = label || (full ? a.msg.speak : a.msg.showText) || a.msg.speak;
    if (!full && !label && a.msg.card?.items?.length && text === a.msg.card.title) text = targetName() || text;
    if (!text) { bub.hide(); return; }
    const box = !quiet && a.marksUp ? markBox() : null;
    const foot = a.msg.src ? sourceLine(a.msg.src, { link: true }) : null; // S12: a grounded answer with no card names its source here
    bub.bubble({ kind: 'reply', text, small: a.audioFailed && prefs.voice ? t(lang, 'voiceUnavailable') : '', speak: full, buttons, foot },
      box ? { box, blockers: [...pageRects(box), ...flowBlock()], follow: markBox } : null);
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
    if (!IS_TOP || !c) return; // an answer without a card leaves the user's checklist where it is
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

  // The answer card sits in the bottom-right corner of the window, 16 px from the right and bottom edges, always. The corner is set in
  // the CSS (.card and .mini in overlay.js), so the card does not follow the highlight, the page, the scroll or the top bar. Minimizing
  // and reopening use the same corner. The card's height is capped by its CSS max-height, so it stays inside the window.
  function layoutCard() { placeCard(); core.syncHint?.(); }
  function placeCard() {
    if (!ui || !cardState) return;
    const el = cardState.shrunk ? ui.mini : ui.card;
    el.style.left = el.style.top = ''; // no position left over from an older placement: the CSS corner applies
    el.style.maxHeight = '';
  }
  core.layoutCard = layoutCard;

  // ---------- the flow chip (D4) ----------
  // A strip at the left edge, under the dock: the step or the label of the element Tuntun points at, and ✕. It is hidden while the marks cover its spot.
  let flowShown = false, flowSize = { w: 0, h: 0 }; // size when last drawn (kept while hidden, so the blocker still knows the spot)
  const overlaps = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  const flowBox = () => {
    const dock = parseFloat(getComputedStyle(ui.root).getPropertyValue('--tt-dock-h')) || 64;
    const top = innerHeight / 2 + dock / 2 + 8;
    return { l: 0, t: top, r: flowSize.w, b: top + flowSize.h };
  };
  const flowBlock = () => (flowShown && flowSize.w ? [flowBox()] : []); // a bubble never lands on the chip (hard blocker)
  function placeFlow() {
    if (!ui || !flowShown) return;
    if (ui.flow.style.display !== 'none') flowSize = { w: ui.flow.offsetWidth, h: ui.flow.offsetHeight };
    const mb = marksShown ? markBox() : null;
    ui.flow.style.display = mb && overlaps(mb, flowBox()) ? 'none' : '';
  }
  function paintFlow(m) {
    if (!ui || !IS_TOP) return;
    if (!m?.active) { flowShown = false; ui.flow.hidden = true; clearStep(); return; }
    flowShown = true;
    ui.flowText.textContent = m.text || '';
    ui.flowX.setAttribute('aria-label', t(lang, 'stopGuiding'));
    ui.flow.style.display = '';
    ui.flow.hidden = false;
    placeFlow();
  }
  // ✕ stops the guide: the flow ends, the chip and the checklist card go. The page clears itself first; the worker ends the flow.
  function dismissFlow() {
    paintFlow({ active: false });
    clearAnswer({ dropCard: true });
    core.sendCancel('dismiss', null);
  }

  // ---------- one answer, start to end (C2: voice leads, the cursor follows) ----------
  // The reply arrives (arm). When the audio starts playing, or after 1.2 s, the buddy flies out of the pill (go). When it lands, the corner
  // marks and the bubble appear. The bubble fades 4 s after the speech ends; the marks stay 20 s.
  // keepBubble: the thinking pill stays. dropCard: also end the user's checklist (a full reset only).
  function stopSubmenuWatch(a) {
    const w = a?.submenuWatch;
    if (!w) return;
    w.obs?.disconnect();
    if (w.raf) cancelAnimationFrame(w.raf);
    for (const ev of ['mouseenter', 'focusin', 'transitionend']) w.container?.removeEventListener(ev, w.onPoke, true);
    w.obs = null;
  }

  function findSubmenuStep(container, targetName, currentEl) {
    const norm = (s) => clean(s, 80).toLowerCase();
    const want = norm(targetName).split('>').pop().trim();
    if (!want || !container?.isConnected) return null;
    const all = [...container.querySelectorAll(MENU_CHILD_SEL)].filter((c) => c.id !== HOST_ID);
    const match = (exact) => all.filter((c) => { const n = norm(nameOf(c)); return n && (exact ? n === want : n.includes(want) || (n.length >= 4 && want.includes(n))); });
    const hits = [...match(true), ...match(false)];
    for (const c of hits) if (c !== currentEl && isVisibleEl(c)) return { el: c, final: true, label: nameOf(c) };
    // Multi-level: if the final target is still hidden, step to the deepest newly-visible ancestor trigger.
    for (const c of hits) {
      let best = null;
      for (let p = c.parentElement; p && p !== container; p = p.parentElement) {
        const trig = p.matches(MENU_CHILD_SEL) ? p : p.querySelector(':scope > a[href], :scope > button, :scope > [role="menuitem"]');
        if (trig && trig !== currentEl && !trig.contains(currentEl) && isVisibleEl(trig)) best = trig;
      }
      if (best) return { el: best, final: false, label: nameOf(best) };
    }
    return null;
  }

  function advanceSubmenu() {
    const a = answer, w = a?.submenuWatch;
    if (!w || w.done) return false;
    const step = findSubmenuStep(w.container, w.targetName, w.currentEl);
    if (!step) return false;
    w.currentEl = step.el;
    if (step.final) { w.done = true; stopSubmenuWatch(a); }
    const entry = { el: step.el, frames: w.frames };
    target = { kind: 'el', entry };
    const r = liveRect(entry);
    if (r.top < 0 || r.top + r.height > innerHeight || r.left < 0 || r.left + r.width > innerWidth) {
      step.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
    const label = clean(step.label, 40);
    const msgText = t(lang, step.final ? 'submenuClick' : 'submenuOpen', { name: label });
    a.msg = { ...a.msg, view: 'label', showText: msgText, speak: msgText };
    clearTimeout(a.marksTimer);
    a.marksTimer = setTimeout(() => { if (answer === a) clearMarks(); }, MARKS_MS);
    a.marksUp = true;
    showMarks();
    paintBubble();
    layoutCard();
    return true;
  }

  function clearAnswer({ keepBubble = false, dropCard = false } = {}) {
    if (answer) { stopSubmenuWatch(answer); clearTimeout(answer.armTimer); clearTimeout(answer.fadeTimer); clearTimeout(answer.marksTimer); }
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
    if (msg.submenu && tgt?.kind === 'el' && tgt.entry.el?.isConnected) {
      const container = tgt.entry.menuContainer || tgt.entry.el.parentElement?.closest(MENU_PARENT_SEL) || tgt.entry.el.parentElement;
      if (container) {
        const w = { targetName: msg.submenu, container, currentEl: tgt.entry.el, frames: tgt.entry.frames || [], done: false, raf: 0 };
        w.onPoke = () => { if (!w.raf && !w.done) w.raf = requestAnimationFrame(() => { w.raf = 0; advanceSubmenu(); }); };
        w.obs = new MutationObserver(w.onPoke);
        w.obs.observe(container, { attributes: true, childList: true, subtree: true });
        for (const ev of ['mouseenter', 'focusin', 'transitionend']) container.addEventListener(ev, w.onPoke, true);
        answer.submenuWatch = w;
      }
    }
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
    if (a.submenuWatch) a.fadeMs = null;
    else if (!a.voice || a.audioFailed) a.fadeMs = FADE_AFTER_MS;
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
    answer.speaking = true;
    answer.provisionalFade = false;
    clearTimeout(answer.fadeTimer); answer.fadeMs = null;
    if (!answer.went) go('playing');
    const a = answer;
    a.fadeTimer = setTimeout(() => scheduleFade(FADE_AFTER_MS), 45000); // safety: 'ended' never came
  }
  function audioEnded(m) { if (!mine(m)) return rememberEarly(m, 'ended'); answer.speaking = false; if (answer.went && !answer.submenuWatch) scheduleFade(FADE_AFTER_MS); }
  function audioFailed(m) {
    if (!mine(m)) return rememberEarly(m, 'failed');
    answer.audioFailed = true;
    answer.speaking = false;
    if (!answer.went) go('audio failed');
    else { if (answer.bubbleUp) paintBubble(); scheduleFade(FADE_AFTER_MS); }
  }

  // ---------- the kind of an element: its label (D7), whether it is a step (D4), and what finishes it (D5) ----------
  const KIND_CLICK = 'a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],summary,input[type=submit],input[type=button],input[type=reset]';
  const KIND_TYPE = 'input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=reset]):not([type=hidden]):not([type=file]),textarea,[role=textbox],[role=searchbox]';
  const KIND_TICK = 'input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch]';
  const kindOf = (el) => (el.matches(KIND_CLICK) ? 'click' : el.matches(KIND_TYPE) ? 'type' : el.matches(CUSTOM_SELECT_SEL) || el.tagName === 'SELECT' ? 'choose' : el.matches(KIND_TICK) ? 'tick' : 'look');
  const LABEL_KEY = { click: 'lblClick', type: 'lblType', choose: 'lblChoose', tick: 'lblTick', look: 'lblLook' };

  // ---------- step done (D5) ----------
  // The element of the last interactive pointer. Using it (click, change, Enter, a listbox option) tells the worker the step is done.
  // The page listens on the document and matches the event's path, so a page that re-renders the element does not break it.
  let stepTarget = null; // { entry, name, href, sent, enterAt, timer, refound }
  let unloading = false; // the page is going away: a step that is waiting for its navigation is dropped
  const makeStep = (entry) => ({ entry, name: clean(redact(nameOf(entry.el)), 80), href: location.href, sent: false, enterAt: 0, timer: 0, refound: false });
  const clearStep = () => { if (stepTarget) clearTimeout(stepTarget.timer); stepTarget = null; };
  // The step's element when the event's path holds it. A re-rendered element is looked up once more, by tag and name; not found, the watch stops.
  function stepHit(e) {
    const st = stepTarget;
    if (!st) return null;
    let el = st.entry.el;
    if (!el.isConnected) {
      if (st.refound) return null;
      st.refound = true;
      const again = [...document.getElementsByTagName(el.tagName)].find((c) => c.isConnected && clean(redact(nameOf(c)), 80) === st.name);
      if (!again) { clearStep(); return null; }
      st.entry.el = again;
      el = again;
    }
    return e.composedPath().includes(el) ? el : null;
  }
  function sendStep() {
    const st = stepTarget;
    if (!st || st.sent || unloading || location.href !== st.href) return; // a navigation cancels a pending step-done
    st.sent = true;
    clearTimeout(st.timer);
    chrome.runtime.sendMessage({ type: 'tt:step-done' }).catch(() => {});
  }
  // A button or a link: the step is done when the page does not navigate within 1.5 s after the click (D5).
  const waitNav = (st) => { clearTimeout(st.timer); st.timer = setTimeout(sendStep, 1500); };
  const newTabClick = (e) => e.ctrlKey || e.metaKey || e.shiftKey || e.button === 1 || !!e.target.closest?.('a[target="_blank"]');

  // ---------- point at an element ----------
  // The id is a bare number from the model's [POINT:<id>]. Elements and text lines share one numbering, so at most one of the two knows it.
  function point(msg) {
    const id = String(msg.id);
    const entry = registry.get(id);
    if (!entry && textRegistry.has(id)) return pointText(msg);
    if (!entry || !entry.el.isConnected) return { ok: false, error: t(lang, 'stale', { id }) };
    // msg.ids (optional): the other elements the reply points at too. Each must still be on the page.
    const more = (msg.ids || []).map(String).filter((x) => x !== id).map((x) => registry.get(x));
    if (more.some((e) => !e || !e.el.isConnected)) return { ok: false, error: t(lang, 'stale', { id }) };
    const r = liveRect(entry);
    if (r.top < 0 || r.top + r.height > innerHeight || r.left < 0 || r.left + r.width > innerWidth) {
      entry.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    }
    const kind = kindOf(entry.el);
    const label = msg.plain ? null : t(lang, LABEL_KEY[kind]); // the not-found help link keeps its own text (D7)
    begin({ ...msg, label }, { kind: 'el', entry, more }); // the bubble shows the label (D7), whatever the reply's view
    if (kind !== 'look' && !msg.plain) { // an interactive pointer is a step: its element is what finishes it (D5)
      stepTarget = makeStep(entry);
      watchStepDoc(entry.frames?.at(-1)?.contentDocument); // a same-origin frame: its clicks reach that frame's document, not this one
    }
    return { ok: true, rect: liveRect(entry), at: Date.now(), interactive: kind !== 'look', label, name: clean(redact(nameOf(entry.el)), 80) };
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

  // Esc ends what is on screen, except the user's checklist; ArrowRight advances a submenu step; clicking the target clears marks unless waiting on a submenu.
  // The Esc cancel itself is sent by ask.js, which owns Esc in the top frame (hunt A11).
  // Following: a click or Enter on the element Tuntun pointed at tells the worker, before the page can unload, so a navigation may continue the flow (D3).
  const pointedAt = (e) => target?.kind === 'el' && e.composedPath().includes(target.entry.el);
  const followedVia = (e, newTab = false) => chrome.runtime.sendMessage({ type: 'tt:followed', href: target.entry.el.closest?.('a[href]')?.href || '', ...(newTab && { newTab: true }) }).catch(() => {});
  // A click on a link or button stops Tuntun's speech and turn while it speaks or thinks (D2, hunt B12). A submenu still being walked keeps its marks.
  // A click on any button in the top frame counts as a followed navigation, so a page that moves on after it can continue the flow (D5).
  function pageClick(e) {
    if (pointedAt(e)) followedVia(e, newTabClick(e));
    else if (e.target.closest?.('button,[role=button],input[type=submit]')) chrome.runtime.sendMessage({ type: 'tt:followed', href: '' }).catch(() => {});
    if (!(core.state === 'busy' || answer?.speaking) || !e.target.closest?.(CLICKABLE_SEL)) return;
    const keyAt = core.stamp();
    if (!answer?.submenuWatch || answer.submenuWatch.done) clearAnswer();
    core.clearedStamp();
    core.sendCancel('click', keyAt);
  }
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (IS_TOP && (answer || marksShown)) clearAnswer(); else if (!IS_TOP) core.sendCancel('esc', core.stamp()); } // a subframe has no Esc owner (ask.js is top only)
    else if (e.key === 'Enter' && IS_TOP && pointedAt(e)) followedVia(e);
    else if (e.key === 'ArrowRight' && !e.target?.closest?.('input,textarea,select,[contenteditable]')) {
      if (answer?.submenuWatch && !answer.submenuWatch.done) { e.preventDefault(); advanceSubmenu(); }
    }
  }, true);
  addEventListener('auxclick', (e) => { if (IS_TOP && pointedAt(e)) followedVia(e, true); }, true); // a middle click opens the link in a new tab (D3 additions)
  addEventListener('submit', () => { if (IS_TOP) chrome.runtime.sendMessage({ type: 'tt:followed', href: '' }).catch(() => {}); }, true); // a submit may navigate (D5)
  // Step done (D5): the step's element was used. Matched by the event path. The listeners sit on this document, and on the document
  // of a same-origin frame the step's element is in (a click in that frame never reaches this document).
  const onStepClick = (e) => {
    const st = stepTarget;
    if (!st) return;
    const opt = e.composedPath().find((n) => n.getAttribute?.('role') === 'option');
    if (opt && (st.entry.el.contains(opt) || (st.entry.el.getAttribute('aria-controls') || '').split(/\s+/).includes(opt.closest('[role=listbox]')?.id))) return void sendStep(); // a listbox option counts at once
    const el = stepHit(e);
    if (el && kindOf(el) === 'click' && !(el.tagName === 'A' && (el.target === '_blank' || newTabClick(e)))) waitNav(st); // a new tab is not a navigation of this page
  };
  const onStepChange = (e) => {
    const st = stepTarget, el = st && stepHit(e);
    if (!el) return;
    const k = kindOf(el);
    if (el.tagName === 'SELECT' || k === 'tick') sendStep();
    else if (k === 'type' && el.value.length > 0 && Date.now() - st.enterAt > 1500) sendStep(); // a field's length only; Enter has its own timer
  };
  const onStepKey = (e) => {
    const st = stepTarget;
    if (e.key !== 'Enter' || !st) return;
    const el = stepHit(e);
    if (el && kindOf(el) === 'type') { st.enterAt = Date.now(); waitNav(st); }
  };
  const stepDocs = new WeakSet();
  function watchStepDoc(doc) {
    if (!doc || stepDocs.has(doc)) return;
    stepDocs.add(doc);
    doc.addEventListener('click', onStepClick, true);
    doc.addEventListener('change', onStepChange, true);
    doc.addEventListener('keydown', onStepKey, true);
  }
  watchStepDoc(document);
  addEventListener('click', (e) => {
    if (IS_TOP && e.target !== ui?.host) pageClick(e);
    if (!marksShown || e.target === ui?.host) return;
    if (target?.kind === 'el' && e.composedPath().includes(target.entry.el)) {
      if (answer?.submenuWatch && !answer.submenuWatch.done) requestAnimationFrame(() => advanceSubmenu());
      else clearMarks();
    } else if (target?.kind !== 'el') clearMarks();
  }, true);
  addEventListener('focusin', (e) => {
    if (marksShown && target?.kind === 'el' && e.composedPath().includes(target.entry.el)) {
      if (answer?.submenuWatch && !answer.submenuWatch.done) requestAnimationFrame(() => advanceSubmenu());
      else clearMarks();
    }
  }, true);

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
    'tt:flow': async (m) => { await ready; paintFlow(m); return { ok: true }; },
  };
  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    const h = HANDLERS[msg?.type];
    if (!h) return false;
    Promise.resolve(h(msg)).then(send);
    return true;
  });
  // Announce the new page (or SPA route change / subframe) so an active guide session can continue or bridge subframes.
  chrome.runtime.sendMessage({ type: 'tt:ready', doc: DOC, top: IS_TOP, url: location.href }).catch(() => {});
  if (IS_TOP) {
    // Leaving the page (reload, link, close) cancels its turn. The worker also cancels when the tab starts loading [B2].
    addEventListener('pagehide', () => { unloading = true; core.sendCancel('navigate'); });
    // Back to a page kept in the back-forward cache: its answer is stale. Clear it, announce the page again, and read the chip again.
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      unloading = false;
      clearAnswer();
      chrome.runtime.sendMessage({ type: 'tt:ready', doc: DOC, top: true, url: location.href }).catch(() => {});
      chrome.runtime.sendMessage({ type: 'tt:flow-load' }).then(paintFlow).catch(() => {});
    });
  }
  if (IS_TOP) {
    let lastHref = location.href, spaSeq = 0, spaTimer = 0;
    const checkSpa = () => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      clearTimeout(spaTimer);
      spaTimer = setTimeout(() => chrome.runtime.sendMessage({ type: 'tt:ready', doc: `${DOC}:${++spaSeq}`, top: true, url: location.href }).catch(() => {}), 500);
    };
    addEventListener('popstate', checkSpa);
    addEventListener('hashchange', checkSpa);
    setInterval(checkSpa, 500);
  }
})();

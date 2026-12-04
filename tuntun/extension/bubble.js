// The surfaces Tuntun shows while it works (docs/ux-spec.md S05-S07, S09-S10c, S20, S23-S25):
//   speaking bar (live waveform), type bar, thinking pill (dots and one status word), and the reply or error bubble.
// The bar, the type bar, the pill and a bubble with nothing to point at share the top-centre spot, a few px below the viewport top; only one of them shows at a time.
// A bubble with a target sits beside the corner marks, away from the page's form controls and links.
// Status words come from real pipeline events (the worker names them); each stays at least 400 ms. Text is always set with textContent.
// Classic script: it sets globalThis.TT_BUBBLE.
(() => {
  const MIN_HOLD = 400; // a status word stays at least this long before a newer one replaces it
  const BELL = [0.35, 0.5, 0.65, 0.8, 0.92, 1, 1, 1, 1, 0.92, 0.8, 0.65, 0.5, 0.35]; // one weight per waveform bar
  const MIN_BAR = 4, MAX_BAR = 24;
  const WORDS = { hearing: 'wordHearing', reading: 'wordReading', checking: 'wordChecking', thinking: 'wordThinking', answering: 'wordAnswering', newpage: 'wordNewPage' };

  function create(ui, { lang, buddy, report, onBar }) {
    const { t, withKeys } = globalThis.TT_I18N;
    const el = ui.bubble;
    let cur = null; // { kind: 'listening' | 'input' | 'thinking' | 'reply' | 'error', ... }
    let bubbleSpec = null, fadeTimer = 0, rel = null, followFn = null, lastPlace = null;
    let wordKey = '', wordAt = 0, wordPending = null, wordTimer = 0;
    let target = 0, smooth = 0;

    const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
    const hideBottom = () => { for (const e of [ui.bar, ui.typebar, ui.pill]) e.hidden = true; ui.pill.classList.remove('fadeout'); };

    // ---------- status words ----------
    function paintWord() {
      const text = wordKey ? t(lang(), WORDS[wordKey]) : '';
      ui.pillWord.textContent = text;
      ui.pillWord.hidden = !text;
    }
    function applyWord(key) {
      if (key === wordKey) return;
      const first = !wordKey;
      wordKey = key; wordAt = performance.now();
      if (first || buddy.reduced()) paintWord();
      else { ui.pillWord.classList.add('swap'); setTimeout(() => { paintWord(); ui.pillWord.classList.remove('swap'); }, 150); } // cross-fade, 150 ms
      report?.({ kind: 'shown', word: key, t: Date.now() });
    }
    // The newest word wins; it waits until the one on screen has been there for MIN_HOLD.
    function word(key) {
      if (cur?.kind !== 'thinking') { wordPending = key; return; } // the pill is not up yet: shown as soon as it is
      const wait = MIN_HOLD - (performance.now() - wordAt);
      clearTimeout(wordTimer);
      if (wordKey && wait > 0) { wordPending = key; wordTimer = setTimeout(() => { const k = wordPending; wordPending = null; if (k && cur?.kind === 'thinking') applyWord(k); }, wait); }
      else { wordPending = null; applyWord(key); }
    }

    // ---------- bottom-centre surfaces ----------
    function listening({ onStop }) {
      clearTimeout(fadeTimer); hideBubble();
      cur = { kind: 'listening' }; target = smooth = 0; // a new recording starts flat
      hideBottom();
      ui.barWord.textContent = t(lang(), 'listening');
      ui.stop.setAttribute('aria-label', t(lang(), 'stopSend'));
      ui.stop.onclick = () => onStop?.();
      ui.bar.hidden = false;
      buddy.kick();
      onBar?.(); // the card keeps clear of the bar at the top
    }
    function typeBar({ onSubmit, onCancel }) {
      clearTimeout(fadeTimer); hideBubble();
      cur = { kind: 'input' };
      hideBottom();
      ui.input.value = '';
      ui.input.placeholder = t(lang(), 'typePlaceholder');
      ui.input.setAttribute('aria-label', t(lang(), 'typePlaceholder'));
      ui.send.setAttribute('aria-label', t(lang(), 'send'));
      // Keys typed here must not reach the page's own shortcuts.
      ui.input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter' && ui.input.value.trim()) onSubmit?.(ui.input.value.trim());
        else if (e.key === 'Escape') onCancel?.();
      };
      ui.input.onkeyup = ui.input.onkeypress = (e) => e.stopPropagation();
      ui.send.onclick = () => { if (ui.input.value.trim()) onSubmit?.(ui.input.value.trim()); };
      ui.typebar.hidden = false;
      setTimeout(() => ui.input.focus(), 0);
      onBar?.();
    }
    // The thinking pill. Only the status word shows; the transcript of what was heard is not drawn. A pill that is already up keeps its word.
    function thinking() {
      clearTimeout(fadeTimer);
      const wasUp = cur?.kind === 'thinking';
      if (!wasUp) { hideBubble(); hideBottom(); cur = { kind: 'thinking' }; wordKey = ''; clearTimeout(wordTimer); paintWord(); ui.pill.hidden = false; onBar?.(); }
      ui.transcript.hidden = true;
      if (wordPending && !wasUp) { const k = wordPending; wordPending = null; applyWord(k); }
    }
    // The pill's centre: where the buddy starts its flight. Without a pill, the middle of the top bar's spot (8 px margin + half of the 38 px bar).
    function origin() {
      const r = ui.pill.hidden ? null : ui.pill.getBoundingClientRect();
      return r ? { x: r.left + 40, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: 27 };
    }
    // The pill leaves in 150 ms as the buddy does.
    function releasePill() {
      if (cur?.kind !== 'thinking') return;
      cur = null; clearTimeout(wordTimer); wordPending = null; wordKey = '';
      ui.pill.classList.add('fadeout');
      setTimeout(() => { if (!cur) { hideBottom(); onBar?.(); } }, buddy.reduced() ? 0 : 150);
    }

    // ---------- the bubble ----------
    function render(s, l) {
      el.replaceChildren();
      el.classList.toggle('err', s.kind === 'error');
      el.classList.toggle('speak', !!s.speak);
      const d = mk('div'); d.append(withKeys(document, s.text)); // Alt + T is drawn as keys
      el.append(d);
      if (s.small) el.append(mk('span', s.small, 'sub'));
      if (s.sub) el.append(mk('span', s.sub, 'sub'));
      if (s.buttons?.length) {
        const b = mk('div', null, 'btns');
        for (const x of s.buttons) { const btn = mk('button', t(l, x.label), 'btn' + (x.primary ? ' primary' : '')); btn.type = 'button'; btn.onclick = x.onClick; b.append(btn); }
        el.append(b);
      }
      if (s.foot) el.append(s.foot); // the source line (S12), last in the bubble
    }
    function hideBubble() { clearTimeout(fadeTimer); el.hidden = true; el.classList.remove('fading', 'pop', 'centre'); el.removeAttribute('data-side'); el.replaceChildren(); bubbleSpec = null; rel = null; }

    // spec: { kind: 'reply' | 'error', text, small?, sub?, buttons?, speak?, foot? (a DOM node at the bottom) }; place: { box, blockers } to sit beside the marks, none for bottom-centre.
    function bubble(spec, place) {
      const wasHidden = el.hidden || el.classList.contains('fading');
      clearTimeout(fadeTimer);
      if (cur?.kind === 'thinking') { cur = null; clearTimeout(wordTimer); wordPending = null; wordKey = ''; }
      hideBottom();
      cur = { kind: spec.kind }; bubbleSpec = spec;
      render(spec, lang());
      el.classList.remove('fading');
      el.hidden = false;
      el.classList.remove('pop');
      if (wasHidden && !buddy.reduced()) { void el.offsetWidth; el.classList.add('pop'); }
      layout(place);
    }

    const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
    const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));

    // The reply bubble is centred on its marks, above them. Its tail points at the marks' centre x (or centre y, beside them).
    // Order: above, then below (when there is no room above), then the sides, the side with more room first (when it fits neither above nor below).
    // A spot that fits the viewport (8 px margin), stays 8 px off the marks and covers no control, label or heading (+4 px) wins.
    // No centred spot clear: the same four in order, slid along the marks in 40 px steps (up to 240 px), then the fitting spot that covers the least.
    // If none fits, the side with more room. The tail always points at the marks' centre, so a slid bubble's tail moves with it.
    function layout(place) {
      el.classList.remove('centre'); lastPlace = place || null;
      if (!place?.box) { rel = null; followFn = null; el.classList.add('centre'); el.style.left = el.style.top = ''; el.removeAttribute('data-side'); return; }
      const { box, blockers } = place;
      const w = el.offsetWidth, h = el.offsetHeight, G = 12, M = 8;
      const cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
      const clampL = (l) => Math.max(M, Math.min(l, innerWidth - w - M)), clampT = (tp) => Math.max(M, Math.min(tp, innerHeight - h - M));
      const add = (side, l, t) => ({ side, l, t, r: l + w, b: t + h });
      const freeR = innerWidth - box.r - M, freeL = box.l - M;
      const sides = freeR >= freeL ? ['right', 'left'] : ['left', 'right'];
      const order = ['above', 'below', ...sides];
      const cands = []; // centred first (offset 0); only when no centred spot is clear, the same sides slide along the marks in 40 px steps (up to 240 px)
      for (const off of [0, 40, -40, 80, -80, 120, -120, 160, -160, 200, -200, 240, -240]) {
        for (const side of order) {
          if (side === 'above' || side === 'below') cands.push(add(side, clampL(cx - w / 2 + off), side === 'above' ? box.t - G - h : box.b + G));
          else cands.push(add(side, side === 'right' ? box.r + G : box.l - G - w, clampT(cy - h / 2 + off)));
        }
      }
      const keepOut = { l: box.l - 8, t: box.t - 8, r: box.r + 8, b: box.b + 8 };
      const fits = (c) => c.l >= M && c.t >= M && c.r <= innerWidth - M && c.b <= innerHeight - M;
      const pad = (r) => ({ l: r.l - 4, t: r.t - 4, r: r.r + 4, b: r.b + 4 });
      const cost = (c) => (hit(c, keepOut) ? 1e9 : 0) + (blockers || []).reduce((s, r) => { const p = pad(r); return s + (hit(c, p) ? 1e4 + area(c, p) : 0); }, 0);
      const ok = cands.filter(fits);
      const clear = ok.find((c) => cost(c) === 0);
      const best = clear || (ok.length ? ok.reduce((a, c) => (cost(c) < cost(a) ? c : a)) : cands[2]);
      const left = Math.max(M, Math.min(best.l, innerWidth - w - M)), top = Math.max(M, Math.min(best.t, innerHeight - h - M));
      el.style.left = left + 'px'; el.style.top = top + 'px'; el.dataset.side = best.side;
      const tail = (best.side === 'right' || best.side === 'left') ? Math.max(12, Math.min(h - 22, cy - top - 5)) : Math.max(12, Math.min(w - 22, cx - left - 5));
      el.style.setProperty('--tail', tail + 'px');
      rel = { dx: left - box.l, dy: top - box.t, box: { ...box } };
      followFn = place.follow || null;
    }
    // The page scrolled or shifted: the bubble keeps its offset from the marks.
    function follow() {
      if (!rel || !followFn || el.hidden) return;
      const b = followFn();
      if (!b) return;
      el.style.left = b.l + rel.dx + 'px'; el.style.top = b.t + rel.dy + 'px';
    }

    function fadeOut() {
      if (el.hidden || !bubbleSpec) return;
      const mine = bubbleSpec;
      el.classList.add('fading');
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => { if (bubbleSpec === mine) { hideBubble(); if (cur?.kind === mine.kind) cur = null; } }, buddy.reduced() ? 130 : 410);
    }

    function hide() { clearTimeout(wordTimer); wordPending = null; wordKey = ''; cur = null; hideBottom(); hideBubble(); onBar?.(); }

    // The offscreen recorder reports RMS about every 50 ms. Below the speech threshold the bars stay flat.
    function level(rms) { target = rms < 0.008 ? 0 : Math.min(1, Math.sqrt(rms) * 2.2); buddy.kick(); }

    buddy.tick((dt) => {
      follow();
      if (cur?.kind !== 'listening') { smooth = 0; return false; }
      const k = 1 - Math.exp(-dt * 1000 / (target > smooth ? 50 : 150)); // attack 50 ms, release 150 ms
      smooth += (target - smooth) * k;
      if (Math.abs(target - smooth) < 0.004) smooth = target;
      ui.wave.forEach((b, i) => { b.style.height = (MIN_BAR + (MAX_BAR - MIN_BAR) * smooth * BELL[i]).toFixed(1) + 'px'; });
      return true;
    });
    addEventListener('resize', () => { if (bubbleSpec && rel) layout({ ...lastPlace, box: followFn?.() ?? rel.box }); }, { passive: true });

    return {
      listening, typeBar, thinking, word, origin, releasePill, bubble, fadeOut, hide, hideBubble, level, follow,
      current: () => cur,
      bubbleVisible: () => !el.hidden,
      bubbleSpec: () => bubbleSpec,
      relang() {
        if (cur?.kind === 'listening') { ui.barWord.textContent = t(lang(), 'listening'); ui.stop.setAttribute('aria-label', t(lang(), 'stopSend')); }
        else if (cur?.kind === 'thinking') paintWord();
        else if (cur?.kind === 'input') { ui.input.placeholder = t(lang(), 'typePlaceholder'); }
        else if (bubbleSpec && bubbleSpec.relang !== false) { const keep = { left: el.style.left, top: el.style.top }; render(bubbleSpec, lang()); Object.assign(el.style, keep); }
      },
    };
  }

  globalThis.TT_BUBBLE = { create };
})();


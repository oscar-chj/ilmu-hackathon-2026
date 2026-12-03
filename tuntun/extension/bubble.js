// The bubble above the buddy: status (listening with a live meter, thinking, looking), hint, reply, input and error.
// One box, one spec at a time; the language comes from lang() so a language change repaints it. docs/ux-spec.md S01, S04-S07, S11, S14, S20-S25.
// Text is always set with textContent. Classic script: it sets globalThis.TT_BUBBLE.
(() => {
  const WEIGHTS = [0.6, 0.85, 1, 0.85, 0.6];
  const MIN_HOLD = 400; // a status stays at least this long before the next status replaces it
  const EMOJI = { listening: '👂', thinking: '🤔', looking: '👀' };

  function create(ui, { lang, buddy }) {
    const { t, withKeys } = globalThis.TT_I18N;
    const el = ui.bubble;
    let cur = null, shownAt = 0, pending = null, pendingTimer = 0, fadeTimer = 0, avoid = null, placed = false;
    let target = 0, smooth = 0, bars = [];

    const mk = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
    const row = (emo, text, extra) => { const r = mk('div', null, 'row'); r.append(mk('span', emo, 'emo'), mk('span', text)); if (extra) r.append(extra); return r; };
    const isStatus = (s) => !!s && (s.kind === 'listening' || s.kind === 'thinking' || s.kind === 'looking');

    function render(s, l) {
      el.replaceChildren();
      el.classList.toggle('err', s.kind === 'error');
      bars = [];
      if (s.kind === 'hint') {
        const [pre, post] = t(l, 'hint', { keys: '\u0001' }).split('\u0001');
        const d = mk('div'); d.append(pre, mk('kbd', 'Alt'), ' + ', mk('kbd', 'T'), post);
        el.append(d);
      } else if (s.kind === 'listening') {
        const m = mk('span', null, 'meter');
        bars = WEIGHTS.map(() => m.appendChild(mk('i')));
        el.append(row(EMOJI.listening, t(l, 'listening'), m), mk('div', t(l, 'listeningSub'), 'sub'));
        const link = mk('button', t(l, 'typeInstead'), 'link'); link.type = 'button';
        link.onclick = () => s.onType?.();
        el.append(link);
      } else if (s.kind === 'thinking') {
        const dots = mk('span', null, 'dots'); dots.append(mk('i'), mk('i'), mk('i'));
        el.append(row(EMOJI.thinking, t(l, 'thinking'), dots));
        if (s.transcript) el.append(mk('div', `\u201c${s.transcript}\u201d`, 'sub quote'));
      } else if (s.kind === 'looking') {
        el.append(row(EMOJI.looking, t(l, s.which === 'sources' ? 'lookingSources' : s.which === 'newpage' ? 'newPage' : 'lookingPage')));
      } else if (s.kind === 'reply') {
        const d = mk('div'); d.append(withKeys(document, s.text)); // Alt + T is drawn as keys, like in the hint (S20)
        el.append(d);
        if (s.small) el.append(mk('small', s.small));
      } else if (s.kind === 'input') {
        const i = mk('input'); i.type = 'text'; i.placeholder = t(l, 'typePlaceholder'); i.autocomplete = 'off'; i.setAttribute('aria-label', t(l, 'typePlaceholder'));
        // Keys typed here must not reach the page's own shortcuts.
        for (const ev of ['keydown', 'keyup', 'keypress']) i.addEventListener(ev, (e) => e.stopPropagation());
        i.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && i.value.trim()) s.onSubmit?.(i.value.trim());
          else if (e.key === 'Escape') s.onCancel?.();
        });
        el.append(i);
        setTimeout(() => i.focus(), 0);
      } else if (s.kind === 'error') {
        el.append(mk('div', s.text));
        if (s.sub) el.append(mk('div', s.sub, 'sub'));
        if (s.buttons?.length) {
          const b = mk('div', null, 'btns');
          for (const x of s.buttons) { const btn = mk('button', t(l, x.label), 'btn' + (x.primary ? ' primary' : '')); btn.type = 'button'; btn.onclick = x.onClick; b.append(btn); }
          el.append(b);
        }
      }
    }

    // A bubble with a link, a button or a text field is placed once and then stays: if it followed the buddy, and the buddy follows the pointer,
    // it would run away from the pointer and could never be clicked.
    const pinned = (s) => s?.kind === 'listening' || s?.kind === 'input' || s?.kind === 'error';
    function layout(force = false) {
      if (!force && placed && pinned(cur)) return;
      buddy.placeBubble(avoid?.());
      placed = true;
    }

    function show(spec) {
      clearTimeout(pendingTimer); pending = null; clearTimeout(fadeTimer);
      const wasHidden = el.style.display === 'none' || el.classList.contains('fading');
      cur = spec; shownAt = performance.now(); placed = false;
      if (spec.kind === 'listening') target = smooth = 0; // a new recording starts flat, whatever the last one ended on
      render(spec, lang());
      el.classList.remove('fading');
      el.style.display = '';
      el.classList.remove('pop');
      if (wasHidden && !buddy.reduced()) { void el.offsetWidth; el.classList.add('pop'); }
      layout(); buddy.kick();
    }
    addEventListener('resize', () => { if (cur) layout(true); }, { passive: true });

    // Statuses queue behind each other so each one can be read (400 ms minimum).
    function status(spec) {
      const wait = MIN_HOLD - (performance.now() - shownAt);
      if (isStatus(cur) && wait > 0 && el.style.display !== 'none') {
        pending = spec;
        clearTimeout(pendingTimer);
        pendingTimer = setTimeout(() => { const p = pending; pending = null; if (p) show(p); }, wait);
      } else show(spec);
    }

    function hide() { clearTimeout(pendingTimer); clearTimeout(fadeTimer); pending = null; cur = null; placed = false; el.style.display = 'none'; el.classList.remove('fading'); el.replaceChildren(); }

    function fadeOut() {
      if (!cur) return;
      const mine = cur;
      el.classList.add('fading');
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => { if (cur === mine) hide(); }, buddy.reduced() ? 130 : 410);
    }

    // The offscreen recorder reports RMS about every 50 ms. Below the speech threshold the bars stay flat.
    function level(rms) { target = rms < 0.008 ? 0 : Math.min(1, Math.sqrt(rms) * 2.2); buddy.kick(); }

    buddy.tick((dt) => {
      if (el.style.display !== 'none') layout();
      if (cur?.kind !== 'listening') { smooth = 0; return false; }
      const k = 1 - Math.exp(-dt * 1000 / (target > smooth ? 50 : 150));
      smooth += (target - smooth) * k;
      if (Math.abs(target - smooth) < 0.004) smooth = target;
      bars.forEach((b, i) => { b.style.height = (6 + 16 * smooth * WEIGHTS[i]).toFixed(1) + 'px'; });
      return true;
    });

    return {
      show, status, hide, fadeOut, level, layout, el,
      current: () => cur,
      isVisible: () => el.style.display !== 'none',
      setAvoid(fn) { avoid = fn; },
      relang() { if (cur && cur.kind !== 'input') { render(cur, lang()); layout(); } },
    };
  }

  globalThis.TT_BUBBLE = { create };
})();

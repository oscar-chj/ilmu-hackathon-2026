// Asking: the docked button (Speak, Type), Alt+T press (talk) and Alt+T hold (radial menu), the typed question, error bubbles,
// and "Explain with Tuntun" on selected text. Space held switches a recording to hold-to-talk; silence, Alt+T or the stop button ends it.
// Recording happens in the offscreen document, never here: getUserMedia in a content script would ask for the microphone as
// the government site (P7 NOTES.md section 3). Loaded after content.js. docs/ux-spec.md S01-S07, S17, S20, S23-S25.
(() => {
  const C = globalThis.TT_CORE;
  if (!C || globalThis.__ttAsk) return;
  globalThis.__ttAsk = true;
  const { t, onLang } = globalThis.TT_I18N;
  const { redact } = globalThis.TT_REDACT;
  const lang = () => C.lang();
  const send = (m) => chrome.runtime.sendMessage(m).catch((e) => ({ error: { name: 'SendError', message: String(e) } }));

  let ui, buddy, bub, menu;
  let recMode = null; // 'toggle' (Alt+T, stops on silence) | 'hold' (Space held) | null (not recording)
  let errorTimer = 0, limitTimer = 0, limitedUntil = 0, hoverIn = 0, hoverOut = 0;
  let alt = null; // the Alt+T in progress: { path, t0, timer, state: 'pending' | 'hold' | 'done' }
  let pointer = null; // last pointer position seen on the page
  let holdMs = 300;

  const ready = C.ready.then(() => {
    ({ ui, buddy, bub } = C);
    menu = globalThis.TT_MENU.create(ui, { lang });
    holdMs = parseFloat(getComputedStyle(ui.root).getPropertyValue('--tt-hold-ms')) || 300; // tokens: press vs hold threshold
    paintStatic();
    wireDock();
  });

  const paintStatic = () => {
    ui.dock.setAttribute('aria-label', t(lang(), 'dockLabel'));
    ui.optSpeak.querySelector('.chip').textContent = t(lang(), 'dockSpeak');
    ui.optType.querySelector('.chip').textContent = t(lang(), 'dockType');
  };
  onLang(() => ready.then(() => { paintStatic(); menu.relang(); }));

  // ---------- the dock (S01, S02) ----------
  // Hovering or focusing it slides out Speak and Type, with visible labels. They show after 120 ms and stay 400 ms after the pointer leaves.
  function wireDock() {
    const zone = ui.dockzone;
    const open = () => { clearTimeout(hoverOut); clearTimeout(hoverIn); hoverIn = setTimeout(() => zone.classList.add('open'), tokenMs('--tt-hover-in', 120)); };
    const close = () => { clearTimeout(hoverIn); clearTimeout(hoverOut); hoverOut = setTimeout(() => { if (!ui.sr.activeElement || !zone.contains(ui.sr.activeElement)) zone.classList.remove('open'); }, tokenMs('--tt-hover-out', 400)); };
    zone.addEventListener('pointerenter', open);
    zone.addEventListener('pointerleave', close);
    zone.addEventListener('focusin', () => { clearTimeout(hoverOut); zone.classList.add('open'); });
    zone.addEventListener('focusout', () => setTimeout(() => { if (!ui.sr.activeElement || !zone.contains(ui.sr.activeElement)) zone.classList.remove('open'); }, 0));
    const pick = (fn) => (e) => { e.currentTarget.blur(); zone.classList.remove('open'); fn(); }; // blur: a focused button would also click on Space
    ui.dock.onclick = pick(() => dockStart('speak'));
    ui.optSpeak.onclick = pick(() => dockStart('speak'));
    ui.optType.onclick = pick(() => dockStart('type'));
  }
  const tokenMs = (name, fallback) => parseFloat(getComputedStyle(ui.root).getPropertyValue(name)) || fallback;

  async function dockStart(what) {
    await ready;
    if (Date.now() < limitedUntil) return showRateLimit();
    if (what === 'speak' && C.state === 'listening' && recMode) return stop('dock'); // Speak again while listening: stop and send
    clearTimeout(errorTimer);
    const t0 = performance.now();
    if (what === 'type') openType(); else startListening();
    logAlt('dock', what === 'type' ? 'dock-type' : 'dock-speak', Math.round(performance.now() - t0));
  }

  // ---------- Alt+T (S03, challenge C1) ----------
  // Chrome gives the extension only onCommand, with no key-up. So: the worker's message (or the page's own keydown, whichever is first) starts
  // a timer; a key-up of T or Alt before 300 ms is a press, no key-up by then is a hold. The microphone opens at once, so a press loses no
  // first word; a hold drops the recording, and nothing is sent. With the page not focused, no key-up can arrive: treated as a press.
  const logAlt = (path, result, ms, extra = {}) => { send({ type: 'tt:altt', path, result, ms, ...extra }); };

  async function trigger(path) {
    await ready;
    const now = performance.now();
    if (alt && alt.path !== path && now - alt.t0 < 500) return; // the page and the worker both report the same press: the second report is ignored
    if (menu.isOpen()) return;
    if (Date.now() < limitedUntil) return showRateLimit();
    if (C.state === 'listening' && recMode) { logAlt(path, 'stop', 0); return stop('command'); } // Alt+T while listening: stop and send
    clearTimeout(errorTimer); clearInterval(limitTimer);
    C.clearAnswer(); // asking again ends the marks and the bubble; the checklist stays
    bub.hide();
    alt = { path, t0: now, state: 'pending' };
    C.state = 'listening'; recMode = 'toggle';
    openMic();
    if (!document.hasFocus()) return settle('nofocus-press');
    alt.timer = setTimeout(() => settle('hold'), holdMs);
  }

  function settle(result) {
    const a = alt;
    if (!a || a.state !== 'pending') return;
    clearTimeout(a.timer);
    const ms = Math.round(performance.now() - a.t0);
    if (result === 'hold') {
      a.state = 'hold';
      if (recMode) send({ type: 'tt:rec-cancel' }); // dropped in the offscreen document: no speech-to-text request is made
      recMode = null; C.state = 'idle';
      menu.open(pointer?.x, pointer?.y);
      logAlt(a.path, 'hold', ms, { menuMs: Math.round(performance.now() - a.t0) });
    } else {
      a.state = 'done';
      const tUp = performance.now();
      showBar();
      const barMs = Math.round(tUp - a.t0);
      // press→bar (spec section 1): from the key-up to the bar's first painted frame, not from the key-down.
      let sent = false;
      const log = () => { if (sent) return; sent = true; logAlt(a.path, result, ms, { barMs, keyBarMs: Math.round(performance.now() - tUp) }); };
      requestAnimationFrame(() => requestAnimationFrame(log)); setTimeout(log, 150); // the second frame callback runs after the first paint; a hidden tab paints no frame
    }
  }

  const isAltT = (e) => e.code === 'KeyT' || e.key === 'Alt' || e.key === 't' || e.key === 'T';
  addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyT' && !e.repeat) trigger('page');
  }, true);
  addEventListener('keyup', (e) => {
    if (!alt || !isAltT(e)) return;
    if (alt.state === 'pending') settle('press');
    else if (alt.state === 'hold') release();
  }, true);

  // ---------- the radial menu ----------
  addEventListener('mousemove', (e) => {
    pointer = { x: e.clientX, y: e.clientY };
    if (menu?.isOpen()) menu.move(e.clientX, e.clientY);
  }, { capture: true, passive: true });
  addEventListener('contextmenu', (e) => { if (menu?.isOpen()) { e.preventDefault(); e.stopImmediatePropagation(); cancelMenu(); } }, true); // right-click cancels
  // A click while the wheel is open picks too: a safety net if the browser never sends the key-up of Alt+T to the page.
  addEventListener('mousedown', (e) => {
    if (!menu?.isOpen() || e.button !== 0) return;
    e.preventDefault(); e.stopImmediatePropagation();
    menu.move(e.clientX, e.clientY);
    release();
  }, true);

  function cancelMenu() { menu.close(); alt = null; }
  function release() {
    const r = menu.result();
    menu.close(); alt = null;
    if (r) choose(r);
  }
  function choose(opt) {
    if (opt === 'speak') startListening();
    else if (opt === 'type') openType();
    else submitText(t(lang(), opt === 'next' ? 'askNext' : 'askExplain'));
  }

  // ---------- start, stop, cancel ----------
  function openMic() {
    send({ type: 'tt:rec-start', mode: 'toggle' }).then((r) => { if (r?.error && recMode) { recMode = null; micError(); } });
  }
  function showBar() { bub.listening({ onStop: () => stop('click') }); }

  function startListening() {
    clearTimeout(errorTimer); clearInterval(limitTimer);
    C.clearAnswer(); // asking again ends the marks and the bubble; the checklist stays
    C.state = 'listening'; recMode = 'toggle';
    showBar();
    openMic();
  }

  function stop(reason) {
    if (C.state !== 'listening' || !recMode) return;
    recMode = null;
    C.state = 'busy';
<<<<<<< HEAD
    bub.status({ kind: 'thinking', transcript: '' });
=======
    bub.thinking({ transcript: '' });
>>>>>>> main
    send({ type: 'tt:rec-stop', reason });
  }

  function cancel() {
<<<<<<< HEAD
    if (C.state !== 'listening') return false;
    if (recMode) send({ type: 'tt:rec-cancel' });
    recMode = null; C.state = 'idle';
    bub.hide(); C.syncBuddy();
    return true;
  }

  function typeInstead() {
    if (recMode) send({ type: 'tt:rec-cancel' });
    recMode = null; C.state = 'listening'; // still "asking": a late answer to an older question must not replace the input
    bub.show({ kind: 'input', onSubmit: submitText, onCancel: cancel });
  }
  function submitText(text) {
    C.state = 'busy';
    bub.status({ kind: 'thinking', transcript: text });
=======
    if (alt?.state === 'pending') { clearTimeout(alt.timer); alt = null; }
    if (C.state !== 'listening') return false;
    if (recMode) send({ type: 'tt:rec-cancel' });
    recMode = null; C.state = 'idle';
    bub.hide();
    return true;
  }

  function openType() {
    clearTimeout(errorTimer);
    if (recMode) send({ type: 'tt:rec-cancel' });
    recMode = null;
    C.clearAnswer();
    C.state = 'listening'; // still "asking": a late answer to an older question must not replace the input
    bub.typeBar({ onSubmit: submitText, onCancel: cancel });
  }
  const typeInstead = openType;
  function submitText(text) {
    C.clearAnswer({ keepBubble: true });
    C.state = 'busy';
    bub.thinking({ transcript: text });
>>>>>>> main
    send({ type: 'tt:ask-text', text });
  }

  // ---------- keys ----------
  const TEXT_INPUT = /^(?:text|search|email|tel|url|password|number|date|datetime-local|month|week|time)?$/i;
  const editable = (el) => !!el && el !== ui?.host && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && TEXT_INPUT.test(el.type)));

  addEventListener('keydown', (e) => {
    if (!ui) return;
<<<<<<< HEAD
    if (editable(e.target)) { // S03: the buddy and the bubble step aside while the user types, and come back 1.5 s after the last key
      ui.root.classList.add('typing');
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => ui.root.classList.remove('typing'), 1500);
      return;
    }
    if (e.key === 'Escape') {
      if (cancel() || bub.current()?.kind === 'error' || bub.current()?.kind === 'hint') { bub.hide(); clearTimeout(errorTimer); clearInterval(limitTimer); e.preventDefault(); e.stopImmediatePropagation(); }
=======
    if (e.key === 'Escape' && menu.isOpen()) { e.preventDefault(); e.stopImmediatePropagation(); cancelMenu(); return; }
    if (editable(e.target)) return; // the user is typing in a page field: Space and Esc are theirs
    if (e.key === 'Escape') {
      if (cancel() || bub.current()?.kind === 'error' || bub.current()?.kind === 'reply') { bub.hide(); clearTimeout(errorTimer); clearInterval(limitTimer); e.preventDefault(); e.stopImmediatePropagation(); }
>>>>>>> main
      return;
    }
    if (e.code !== 'Space' || C.state !== 'listening' || !recMode) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat && recMode === 'toggle') { recMode = 'hold'; send({ type: 'tt:rec-hold' }); } // Space held: no silence stop until it is released
  }, true);
  addEventListener('keyup', (e) => {
    if (e.code === 'Space' && recMode === 'hold') { e.preventDefault(); e.stopImmediatePropagation(); stop('release'); }
  }, true);
  addEventListener('blur', () => { if (recMode === 'hold') stop('blur'); });
<<<<<<< HEAD
  addEventListener('focusout', (e) => { if (ui && editable(e.target)) { clearTimeout(typingTimer); ui.root.classList.remove('typing'); } }, true);
=======
>>>>>>> main

  // ---------- errors (S20, S23-S25) ----------
  function errorBubble(spec, ms = 10000) {
    C.state = 'idle'; recMode = null;
    clearTimeout(errorTimer); clearInterval(limitTimer);
<<<<<<< HEAD
    C.syncBuddy(); buddy.show({ jump: true });
    bub.show(spec);
    if (ms) errorTimer = setTimeout(() => { if (bub.current() === spec) bub.fadeOut(); }, ms);
  }
  const micError = () => errorBubble({ kind: 'error', text: t(lang(), 'micDenied'), buttons: [
    { label: 'setupMic', primary: true, onClick: () => send({ type: 'tt:open-setup' }) },
    { label: 'typeInstead', onClick: typeInstead },
  ] });
  function retry() { C.state = 'busy'; bub.status({ kind: 'thinking', transcript: '' }); send({ type: 'tt:retry' }); }
=======
    bub.bubble(spec, null);
    if (ms) errorTimer = setTimeout(() => { if (bub.bubbleSpec() === spec) bub.fadeOut(); }, ms);
  }
  const micError = () => errorBubble({ kind: 'error', text: t(lang(), 'micDenied'), buttons: [
    { label: 'typeInstead', primary: true, onClick: typeInstead },
    { label: 'setupMic', onClick: () => send({ type: 'tt:open-setup' }) },
  ] });
  function retry() { C.state = 'busy'; bub.thinking({ transcript: '' }); send({ type: 'tt:retry' }); }
>>>>>>> main
  function showRateLimit() {
    clearInterval(limitTimer);
    const tick = () => {
      const n = Math.ceil((limitedUntil - Date.now()) / 1000);
<<<<<<< HEAD
      if (n <= 0) { clearInterval(limitTimer); if (bub.current()?.kind === 'error') bub.hide(); C.state = 'idle'; C.syncBuddy(); return; }
      C.state = 'idle'; C.syncBuddy(); buddy.show({ jump: true });
      bub.show({ kind: 'error', text: t(lang(), 'rateLimited'), sub: t(lang(), 'retryIn', { n }) });
=======
      if (n <= 0) { clearInterval(limitTimer); if (bub.current()?.kind === 'error') bub.hide(); C.state = 'idle'; return; }
      C.state = 'idle';
      bub.bubble({ kind: 'error', text: t(lang(), 'rateLimited'), sub: t(lang(), 'retryIn', { n }) }, null);
>>>>>>> main
    };
    tick();
    limitTimer = setInterval(tick, 1000);
  }

  function showError(m) {
    const L = lang();
    if (m.kind === 'nospeech') { errorBubble({ kind: 'reply', text: t(L, 'noSpeech') }, 6000); return; }
    if (m.kind === 'mic') return micError();
    if (m.kind === 'ratelimit') { limitedUntil = Date.now() + (m.retryAfter || 60) * 1000; clearTimeout(errorTimer); showRateLimit(); return; }
<<<<<<< HEAD
=======
    if (m.kind === 'access') return errorBubble({ kind: 'error', text: t(L, 'accessError'), buttons: [ // no retry until the code is added
      { label: 'connOpenOptions', primary: true, onClick: () => send({ type: 'tt:open-options' }) },
    ] });
>>>>>>> main
    const text = t(L, m.kind === 'network' ? 'networkError' : 'genericError');
    errorBubble({ kind: 'error', text, buttons: [{ label: 'tryAgain', primary: true, onClick: retry }] });
  }

  // ---------- explain selected text (S17) ----------
  async function explain() {
    await ready;
    const sel = getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) return;
    const text = redact(sel.toString().replace(/\s+/g, ' ').trim()).slice(0, 500);
    if (!text) return;
    C.selection = sel.getRangeAt(0).cloneRange();
    C.clearAnswer();
    C.state = 'busy';
<<<<<<< HEAD
    C.syncBuddy(); buddy.show({ jump: true });
    bub.status({ kind: 'looking', which: 'page' });
    const ringAround = () => { const r = C.selection.getBoundingClientRect(); return { l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 }; };
    buddy.flyTo(() => C.landingFor(ringAround()), 'rest'); // the buddy goes to the end of the selection while the answer is prepared
=======
    bub.thinking({ transcript: '' });
>>>>>>> main
    send({ type: 'tt:ask-selection', text });
  }

  // ---------- from the service worker ----------
  const HANDLERS = {
<<<<<<< HEAD
    'tt:cmd': () => { command(); }, // not awaited: the worker only needs to know a content script answered
    'tt:stopped': () => { // the recorder stopped by itself (silence): the same as stop() from here
      if (C.state !== 'listening' || !recMode) return;
      recMode = null; C.state = 'busy';
      bub.status({ kind: 'thinking', transcript: '' });
=======
    'tt:cmd': () => { trigger('command'); }, // not awaited: the worker only needs to know a content script answered
    'tt:stopped': () => { // the recorder stopped by itself (silence): the same as stop() from here
      if (C.state !== 'listening' || !recMode) return;
      recMode = null; C.state = 'busy';
      bub.thinking({ transcript: '' });
>>>>>>> main
    },
    'tt:status': async (m) => {
      await ready;
      if (C.state === 'listening') return; // the user started a new ask; ignore statuses of the old one
<<<<<<< HEAD
      C.clearAnswer({ keepBubble: true, keepCard: true }); // a new turn has started: the last answer's ring and spotlight end
      C.state = 'busy'; C.syncBuddy(); buddy.show({ jump: true });
      const spec = m.kind === 'thinking' ? { kind: 'thinking', transcript: m.transcript || '' } : { kind: 'looking', which: m.which };
      (bub.current()?.kind === spec.kind ? bub.show : bub.status)(spec);
=======
      C.clearAnswer({ keepBubble: true }); // a new turn has started: the last answer's marks and bubble end
      C.state = 'busy';
      bub.thinking({ transcript: m.kind === 'thinking' ? m.transcript || '' : '' });
      if (m.kind === 'word') bub.word(m.word);
>>>>>>> main
    },
    'tt:error': async (m) => { await ready; showError(m); },
    'tt:explain': () => explain(),
  };
  chrome.runtime.onMessage.addListener((m, _sender, reply) => {
    if (m?.type === 'tt:rms') { if (bub?.current()?.kind === 'listening') bub.level(m.v); return false; } // about 20 per second: no reply
    const h = HANDLERS[m?.type];
    if (!h) return false;
    Promise.resolve(h(m)).then(() => reply({ ok: true }), () => reply({ ok: false }));
    return true;
  });
})();

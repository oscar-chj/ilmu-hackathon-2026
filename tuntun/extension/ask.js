// Asking: Alt+T (or the floating button) starts listening, Space held switches to hold-to-talk, silence or Alt+T stops.
// Also the typed question, error bubbles, "Explain with Tuntun" on selected text, and the buddy stepping aside while the user types.
// Recording happens in the offscreen document, never here: getUserMedia in a content script would ask for the microphone as
// the government site (P7 NOTES.md section 3). Loaded after content.js. docs/ux-spec.md S01, S03-S07, S14, S16, S17, S20, S23-S25.
(() => {
  const C = globalThis.TT_CORE;
  if (!C || globalThis.__ttAsk) return;
  globalThis.__ttAsk = true;
  const { t, onLang } = globalThis.TT_I18N;
  const { redact } = globalThis.TT_REDACT;
  const lang = () => C.lang();
  const send = (m) => chrome.runtime.sendMessage(m).catch((e) => ({ error: { name: 'SendError', message: String(e) } }));

  let ui, buddy, bub;
  let recMode = null; // 'toggle' (Alt+T, stops on silence) | 'hold' (Space held) | null (not recording)
  let errorTimer = 0, limitTimer = 0, limitedUntil = 0, typingTimer = 0;

  const ready = C.ready.then(() => {
    ({ ui, buddy, bub } = C);
    ui.fab.onclick = () => { ui.fab.blur(); command(); }; // blur: a focused button would also click on Space
    paintStatic();
    ui.fab.addEventListener('pointerenter', () => ui.root.classList.add('fabhover'));
    ui.fab.addEventListener('pointerleave', () => ui.root.classList.remove('fabhover'));
    send({ type: 'tt:hint' }).then((r) => { // S01: once per browser session
      if (r?.show && C.prefs().buddy && C.state === 'idle' && !bub.isVisible()) {
        bub.show({ kind: 'hint' });
        setTimeout(() => { if (bub.current()?.kind === 'hint') bub.fadeOut(); }, 5000);
      }
    });
  });
  const paintStatic = () => { ui.fab.setAttribute('aria-label', t(lang(), 'fabLabel')); ui.tip.textContent = t(lang(), 'fabLabel'); };
  onLang(() => ready.then(paintStatic));

  // ---------- start, stop, cancel ----------
  async function command() {
    await ready;
    if (Date.now() < limitedUntil) return showRateLimit(); // S25: Alt+T works again after Retry-After
    if (C.state === 'listening' && recMode) return stop('command');
    clearTimeout(errorTimer);
    startListening();
  }

  async function startListening() {
    C.clearAnswer({ keepCard: true }); // asking again ends the ring and the bubble; the card stays until the next answer
    C.state = 'listening';
    recMode = 'toggle';
    C.syncBuddy();
    buddy.show({ jump: true });
    bub.show({ kind: 'listening', onType: typeInstead });
    const r = await send({ type: 'tt:rec-start', mode: 'toggle' });
    if (r?.error) { recMode = null; micError(); }
  }

  function stop(reason) {
    if (C.state !== 'listening' || !recMode) return;
    recMode = null;
    C.state = 'busy';
    bub.status({ kind: 'thinking', transcript: '' });
    send({ type: 'tt:rec-stop', reason });
  }

  function cancel() {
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
    send({ type: 'tt:ask-text', text });
  }

  // ---------- keys ----------
  const TEXT_INPUT = /^(?:text|search|email|tel|url|password|number|date|datetime-local|month|week|time)?$/i;
  const editable = (el) => !!el && el !== ui?.host && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && TEXT_INPUT.test(el.type)));

  addEventListener('keydown', (e) => {
    if (!ui) return;
    if (editable(e.target)) { // S03: the buddy and the bubble step aside while the user types, and come back 1.5 s after the last key
      ui.root.classList.add('typing');
      clearTimeout(typingTimer);
      typingTimer = setTimeout(() => ui.root.classList.remove('typing'), 1500);
      return;
    }
    if (e.key === 'Escape') {
      if (cancel() || bub.current()?.kind === 'error' || bub.current()?.kind === 'hint') { bub.hide(); clearTimeout(errorTimer); clearInterval(limitTimer); e.preventDefault(); e.stopImmediatePropagation(); }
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
  addEventListener('focusout', (e) => { if (ui && editable(e.target)) { clearTimeout(typingTimer); ui.root.classList.remove('typing'); } }, true);

  // ---------- errors (S20, S23-S25) ----------
  function errorBubble(spec, ms = 10000) {
    C.state = 'idle'; recMode = null;
    clearTimeout(errorTimer); clearInterval(limitTimer);
    C.syncBuddy(); buddy.show({ jump: true });
    bub.show(spec);
    if (ms) errorTimer = setTimeout(() => { if (bub.current() === spec) bub.fadeOut(); }, ms);
  }
  const micError = () => errorBubble({ kind: 'error', text: t(lang(), 'micDenied'), buttons: [
    { label: 'setupMic', primary: true, onClick: () => send({ type: 'tt:open-setup' }) },
    { label: 'typeInstead', onClick: typeInstead },
  ] });
  function retry() { C.state = 'busy'; bub.status({ kind: 'thinking', transcript: '' }); send({ type: 'tt:retry' }); }
  function showRateLimit() {
    clearInterval(limitTimer);
    const tick = () => {
      const n = Math.ceil((limitedUntil - Date.now()) / 1000);
      if (n <= 0) { clearInterval(limitTimer); if (bub.current()?.kind === 'error') bub.hide(); C.state = 'idle'; C.syncBuddy(); return; }
      C.state = 'idle'; C.syncBuddy(); buddy.show({ jump: true });
      bub.show({ kind: 'error', text: t(lang(), 'rateLimited'), sub: t(lang(), 'retryIn', { n }) });
    };
    tick();
    limitTimer = setInterval(tick, 1000);
  }

  function showError(m) {
    const L = lang();
    if (m.kind === 'nospeech') { errorBubble({ kind: 'reply', text: t(L, 'noSpeech') }, 6000); return; }
    if (m.kind === 'mic') return micError();
    if (m.kind === 'ratelimit') { limitedUntil = Date.now() + (m.retryAfter || 60) * 1000; clearTimeout(errorTimer); showRateLimit(); return; }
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
    C.syncBuddy(); buddy.show({ jump: true });
    bub.status({ kind: 'looking', which: 'page' });
    const ringAround = () => { const r = C.selection.getBoundingClientRect(); return { l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 }; };
    buddy.flyTo(() => C.landingFor(ringAround()), 'rest'); // the buddy goes to the end of the selection while the answer is prepared
    send({ type: 'tt:ask-selection', text });
  }

  // ---------- from the service worker ----------
  const HANDLERS = {
    'tt:cmd': () => { command(); }, // not awaited: the worker only needs to know a content script answered
    'tt:stopped': () => { // the recorder stopped by itself (silence): the same as stop() from here
      if (C.state !== 'listening' || !recMode) return;
      recMode = null; C.state = 'busy';
      bub.status({ kind: 'thinking', transcript: '' });
    },
    'tt:status': async (m) => {
      await ready;
      if (C.state === 'listening') return; // the user started a new ask; ignore statuses of the old one
      C.clearAnswer({ keepBubble: true, keepCard: true }); // a new turn has started: the last answer's ring and spotlight end
      C.state = 'busy'; C.syncBuddy(); buddy.show({ jump: true });
      const spec = m.kind === 'thinking' ? { kind: 'thinking', transcript: m.transcript || '' } : { kind: 'looking', which: m.which };
      (bub.current()?.kind === spec.kind ? bub.show : bub.status)(spec);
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

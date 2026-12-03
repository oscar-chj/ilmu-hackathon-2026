// One string table for every visible string: overlay, popup, setup tab, options, errors.
// Classic script, not a module, so the content script can load it from the manifest. It sets
// globalThis.TT_I18N. Modules load it with `import './i18n.js'`. English is the default; Malay is
// the `lang` setting in chrome.storage.local ('en' | 'ms').
(() => {
  const STR = {
    en: {
      // buddy bubble: states (S01, S04-S07, S14)
      hint: 'Press {keys} to ask me',
      listening: 'Listening',
      listeningSub: 'Stops when you pause · Esc to cancel',
      typeInstead: 'Type instead',
      typePlaceholder: 'Type your question',
      thinking: 'Thinking',
      lookingPage: 'Looking at the page',
      lookingSources: 'Checking official pages',
      notFound: "I couldn't find that on the official pages.",
      helpLink: 'This link reaches {agency} help.',
      cardHelp: 'Here is {agency} help.',
      newPage: 'New page. Finding the next step',
      // answers (S09-S13)
      voiceUnavailable: '🔇 Voice unavailable',
      sourceLine: 'Source: {name} · {date}',
      thisPage: 'This page',
      close: 'Close',
      stepOf: 'Step {n} of {total}',
      showAll: 'Show all {n}',
      autoCap: 'We have done {max} steps together. Ask me a question whenever you want to keep going.',
      stale: 'That item has moved or is gone from the page ({id}).',
      autoPrompt: 'The user is now on the page: {title} {url}. Continue with the next step.',
      explainPrompt: 'Explain this text from the page in simple words: "{text}"',
      months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
      // entry points (S16, S17)
      fabLabel: 'Ask Tuntun (Alt + T)',
      explainMenu: 'Explain with Tuntun',
      // errors (S20, S23-S25)
      noSpeech: "I didn't hear anything. Press Alt + T and try again.",
      micDenied: "Tuntun can't use the microphone.",
      setupMic: 'Set up microphone',
      networkError: "Can't reach Tuntun right now. Check your internet and try again.",
      genericError: 'Something went wrong. Please try again.',
      tryAgain: 'Try again',
      rateLimited: 'Too many questions at once. Please wait a minute.',
      retryIn: 'Try again in {n} seconds',
      noTab: 'Please open a government website (*.gov.my) in your browser first, and I will guide you.',
      notLoaded: 'I cannot see this page yet. Please reload it and ask me again. ({msg})',
      // popup (S18, S19)
      popVoice: 'Voice',
      popCaptions: 'Captions',
      popBuddy: 'Buddy',
      on: 'On',
      off: 'Off',
      langLabel: 'Language',
      langEn: 'English',
      langMs: 'Bahasa Melayu',
      shortcutTip: 'Shortcut: Alt + T. Change it in chrome://extensions/shortcuts',
      unsupported: 'Tuntun works on Malaysian government websites (.gov.my).',
      // setup tab (S21, S22)
      setupTitle: 'Let Tuntun hear you',
      setupBody: 'Tuntun listens only after you press Alt + T. Nothing is recorded otherwise.',
      setupAllow: 'Allow microphone',
      setupReady: '✓ Ready. Open a .gov.my page and press Alt + T.',
      setupTest: 'Test voice',
      setupTestLine: 'Hello, I am Tuntun. I can help you with this website.',
      setupDenied: 'The microphone is blocked. You can still type your questions.',
      setupDeniedSteps: 'Click the 🔒 icon left of the address, set Microphone to Allow, then press Try again.',
      ttsLang: 'en-US',
      // options page (testing: provider, proxy, models)
      optTitle: 'Tuntun - Settings',
      optLanguage: 'Language',
      optWarn: 'Warning: an API key is stored as plain text in this extension\'s storage. Use a test key only. A real build needs a proxy (server) that holds the key.',
      optProvider: 'Provider',
      optProviderMock: 'mock (test, no network)',
      optProviderIlmu: 'openai-compatible (ILMU)',
      optBase: 'Base URL',
      optKey: 'API key',
      optChat: 'Chat model',
      optStt: 'STT model (/audio/transcriptions)',
      optTts: 'TTS model (/audio/speech)',
      optVoice: 'TTS voice',
      save: 'Save',
      useProxy: 'Use local proxy (127.0.0.1:8787)',
      listModels: 'List models',
      saved: 'Saved.',
      savedProxy: 'Saved: local proxy, no key in the extension.',
      loading: 'Loading...',
      failed: 'Failed: {msg}',
      modelsCount: '{n} models. Click one for {field}, or type in the field.',
      modelSet: '{field} = {id} (press Save)',
    },
    ms: {
      hint: 'Tekan {keys} untuk bertanya',
      listening: 'Mendengar',
      listeningSub: 'Berhenti bila anda diam · Esc untuk batal',
      typeInstead: 'Taip saja',
      typePlaceholder: 'Taip soalan anda',
      thinking: 'Sedang berfikir',
      lookingPage: 'Melihat halaman ini',
      lookingSources: 'Menyemak laman rasmi',
      notFound: 'Saya tidak jumpa maklumat itu di laman rasmi.',
      helpLink: 'Pautan ini untuk bantuan {agency}.',
      cardHelp: 'Ini bantuan {agency}.',
      newPage: 'Halaman baharu. Mencari langkah seterusnya',
      voiceUnavailable: '🔇 Suara tidak tersedia',
      sourceLine: 'Sumber: {name} · {date}',
      thisPage: 'Halaman ini',
      close: 'Tutup',
      stepOf: 'Langkah {n} daripada {total}',
      showAll: 'Tunjuk semua {n}',
      autoCap: 'Kita dah buat {max} langkah bersama. Tanya saya bila-bila masa untuk teruskan.',
      stale: 'Item itu sudah berubah atau tiada di halaman ({id}).',
      autoPrompt: 'Pengguna kini di halaman: {title} {url}. Teruskan langkah seterusnya.',
      explainPrompt: 'Terangkan teks daripada halaman ini dengan bahasa mudah: "{text}"',
      months: 'Jan Feb Mac Apr Mei Jun Jul Ogo Sep Okt Nov Dis',
      fabLabel: 'Tanya Tuntun (Alt + T)',
      explainMenu: 'Terangkan dengan Tuntun',
      noSpeech: 'Saya tidak dengar apa-apa. Tekan Alt + T dan cuba lagi.',
      micDenied: 'Tuntun tidak dapat guna mikrofon.',
      setupMic: 'Sediakan mikrofon',
      networkError: 'Tuntun tidak dapat dihubungi sekarang. Semak sambungan internet anda dan cuba lagi.',
      genericError: 'Ada masalah. Sila cuba lagi.',
      tryAgain: 'Cuba lagi',
      rateLimited: 'Terlalu banyak soalan serentak. Sila tunggu seminit.',
      retryIn: 'Cuba lagi dalam {n} saat',
      noTab: 'Sila buka laman web kerajaan (*.gov.my) dahulu, kemudian saya akan bantu anda.',
      notLoaded: 'Saya belum nampak halaman ini. Sila muat semula dan tanya saya sekali lagi. ({msg})',
      popVoice: 'Suara',
      popCaptions: 'Sari kata',
      popBuddy: 'Teman',
      on: 'Hidup',
      off: 'Mati',
      langLabel: 'Bahasa',
      langEn: 'English',
      langMs: 'Bahasa Melayu',
      shortcutTip: 'Pintasan: Alt + T. Tukar di chrome://extensions/shortcuts',
      unsupported: 'Tuntun berfungsi di laman web kerajaan Malaysia (.gov.my).',
      setupTitle: 'Benarkan Tuntun mendengar',
      setupBody: 'Tuntun hanya mendengar selepas anda tekan Alt + T. Selain itu, tiada apa-apa yang dirakam.',
      setupAllow: 'Benarkan mikrofon',
      setupReady: '✓ Sudah sedia. Buka laman .gov.my dan tekan Alt + T.',
      setupTest: 'Uji suara',
      setupTestLine: 'Helo, saya Tuntun. Saya boleh bantu anda dengan laman web ini.',
      setupDenied: 'Mikrofon disekat. Anda masih boleh menaip soalan.',
      setupDeniedSteps: 'Klik ikon 🔒 di kiri alamat, tetapkan Mikrofon kepada Benarkan, kemudian tekan Cuba lagi.',
      ttsLang: 'ms-MY',
      optTitle: 'Tuntun - Tetapan',
      optLanguage: 'Bahasa',
      optWarn: 'Amaran: kunci API disimpan sebagai teks biasa dalam storan sambungan ini. Gunakan kunci ujian sahaja. Binaan sebenar perlu proksi (pelayan) yang memegang kunci.',
      optProvider: 'Penyedia (provider)',
      optProviderMock: 'mock (ujian, tiada rangkaian)',
      optProviderIlmu: 'openai-compatible (ILMU)',
      optBase: 'Base URL',
      optKey: 'Kunci API',
      optChat: 'Model sembang',
      optStt: 'Model STT (/audio/transcriptions)',
      optTts: 'Model TTS (/audio/speech)',
      optVoice: 'Suara TTS',
      save: 'Simpan',
      useProxy: 'Guna proksi tempatan (127.0.0.1:8787)',
      listModels: 'Senarai model',
      saved: 'Disimpan.',
      savedProxy: 'Disimpan: proksi tempatan, tiada kunci dalam sambungan.',
      loading: 'Memuatkan...',
      failed: 'Gagal: {msg}',
      modelsCount: '{n} model. Klik satu untuk {field}, atau taip dalam medan.',
      modelSet: '{field} = {id} (tekan Simpan)',
    },
  };

  const DEFAULT_LANG = 'en';
  const norm = (l) => (l === 'ms' ? 'ms' : 'en');
  const t = (lang, key, vars = {}) =>
    String(STR[norm(lang)][key] ?? STR.en[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  const getLang = async () => norm((await chrome.storage.local.get({ lang: DEFAULT_LANG })).lang);
  // Display settings, stored as voiceOn / captionsOn / buddyOn (not `voice`: that key already holds the TTS voice id, see llm.js).
  // voice: speak replies; captions: show the spoken text in the bubble even with voice on; buddy: show the idle buddy.
  const getPrefs = async () => {
    const p = await chrome.storage.local.get({ voiceOn: true, captionsOn: false, buddyOn: true });
    return { voice: p.voiceOn !== false, captions: p.captionsOn === true, buddy: p.buddyOn !== false };
  };
  // "d MMM yyyy" in the UI language. Input 'YYYY-MM-DD'; anything else is returned as given.
  function fmtDate(lang, value) {
    const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return String(value || '');
    return `${+m[3]} ${t(lang, 'months').split(' ')[+m[2] - 1] || m[2]} ${m[1]}`;
  }
  // Calls cb(lang) whenever the setting changes, so open pages update without a reload.
  const onLang = (cb) => chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.lang) cb(norm(ch.lang.newValue)); });
  // Text with every "Alt + T" drawn as keys (<kbd>Alt</kbd> + <kbd>T</kbd>), the way S01 teaches them. textContent stays the same.
  function withKeys(doc, text) {
    const out = doc.createDocumentFragment(), parts = String(text).split(/(Alt \+ T)/);
    for (const p of parts) {
      if (p !== 'Alt + T') { if (p) out.append(p); continue; }
      const k = (s) => { const e = doc.createElement('kbd'); e.textContent = s; return e; };
      const keys = doc.createElement('span'); keys.style.whiteSpace = 'nowrap'; keys.append(k('Alt'), ' + ', k('T')); out.append(keys);
    }
    return out;
  }
  // Fill every [data-i18n] (text), [data-i18n-ph] (placeholder), [data-i18n-title] (title) in a document.
  function apply(doc, lang) {
    doc.documentElement.lang = lang;
    for (const el of doc.querySelectorAll('[data-i18n]')) { const s = t(lang, el.dataset.i18n); if (el.hasAttribute('data-i18n-keys')) el.replaceChildren(withKeys(doc, s)); else el.textContent = s; }
    for (const el of doc.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(lang, el.dataset.i18nPh);
    for (const el of doc.querySelectorAll('[data-i18n-title]')) el.title = t(lang, el.dataset.i18nTitle);
    for (const el of doc.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(lang, el.dataset.i18nAria));
    const ti = doc.querySelector('title[data-i18n]'); if (ti) doc.title = t(lang, ti.dataset.i18n);
  }

  globalThis.TT_I18N = { STR, DEFAULT_LANG, norm, t, getLang, onLang, apply, getPrefs, fmtDate, withKeys };
})();

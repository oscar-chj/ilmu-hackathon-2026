// One string table for every visible string: overlay, popup, setup tab, options, errors.
// Classic script, not a module, so the content script can load it from the manifest. It sets
// globalThis.TT_I18N. Modules load it with `import './i18n.js'`. English is the default; Malay is
// the `lang` setting in chrome.storage.local ('en' | 'ms').
(() => {
  const STR = {
    en: {
      // speaking bar, type bar, thinking pill (S05-S07). The status words are lowercase and each comes from a real pipeline event.
      listening: 'listening…',
      stopSend: 'Stop and send',
      send: 'Send',
      typeInstead: 'Type instead',
      typePlaceholder: 'Ask about this page',
      wordHearing: 'hearing you…',
      wordReading: 'reading the page…',
      wordChecking: 'checking official pages…',
      wordThinking: 'thinking…',
      wordAnswering: 'answering…',
      wordNewPage: 'new page, finding the next step…',
      // dock and radial menu (S01-S04)
      dockSpeak: 'Speak',
      dockType: 'Type',
      menuSpeak: 'Speak',
      menuType: 'Type',
      menuNext: "What's next?",
      menuExplain: 'Explain this page',
      menuHint: 'Release to choose · Esc to cancel',
      askNext: 'What is the next step on this page?',
      nextPrompt: 'I just did this step: {step}. Look at the page now. If it shows an error, tell me how to fix it. Otherwise, what is the next action on this page?',
      askExplain: 'Explain this page simply.',
      notFound: "I couldn't find that on the official pages.",
      helpLink: 'This link reaches {agency} help.',
      cardHelp: 'Here is {agency} help.',
      // answers (S09-S13)
      voiceUnavailable: '🔇 Voice unavailable',
      sourceLine: 'Source: {name} · {date}',
      thisPage: 'This page',
      close: 'Close',
      stepOf: 'Step {n} of {total}',
      showAll: 'Show all {n}',
      scrollMore: 'Scroll for more',
      cardBring: 'What to bring',
      cardSteps: 'Steps',
      cardFee: 'Fee',
      cardDeadline: 'Deadline',
      cardDetails: 'Details',
      cardHelpKind: 'Help',
      cardHelpTitle: '{agency} help',
      cardFor: 'For your {task}',
      doneOf: '{n} of {total} done',
      miniOf: '{n} of {total}',
      shrink: 'Shrink',
      reopen: 'Open the checklist',
      openOfficial: 'Open the official page',
      autoCap: 'We have done {max} steps together. Ask me a question whenever you want to keep going.',
      stale: 'That item has moved or is gone from the page ({id}).',
      autoPrompt: 'The user is now on the page: {title} {url}. Continue with the next step.',
      explainPrompt: 'Explain this text from the page in simple words: "{text}"',
      months: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
      // entry points (S16, S17)
      dockLabel: 'Ask Tuntun (Alt + T)',
      explainMenu: 'Explain with Tuntun',
      // errors (S20, S23-S25)
      noSpeech: "I didn't hear anything. Press Alt + T and try again.",
      micDenied: "Tuntun can't use the microphone.",
      setupMic: 'Set up microphone',
      networkError: "Can't reach Tuntun right now. Check your internet and try again.",
      genericError: 'Something went wrong. Please try again.',
      accessError: "Add your access code in Tuntun's options.",
      tryAgain: 'Try again',
      rateLimited: 'Too many questions at once. Please wait a moment.',
      retryIn: 'Try again in {n} seconds',
      noTab: 'Please open a government website (*.gov.my) in your browser first, and I will guide you.',
      notLoaded: 'I cannot see this page yet. Please reload it and ask me again. ({msg})',
      // popup (S18, S19)
      popVoice: 'Voice',
      popReply: 'Reply language',
      popSettings: 'Settings',
      on: 'On',
      off: 'Off',
      langEn: 'English',
      langMs: 'Bahasa Melayu',
      langZh: 'Mandarin',
      shortcutPress: 'Press {keys}: {action}',
      shortcutHold: 'Hold {keys}: {action}',
      shortcutNone: 'no key set',
      actTalk: 'Talk',
      actMore: 'More options',
      shortcutChange: 'Change it in chrome://extensions/shortcuts',
      unsupported: 'Tuntun works on Malaysian government websites (.gov.my).',
      // setup tab (S21, S22)
      setupTitle: 'Let Tuntun hear you',
      setupBody: 'Tuntun listens only after you press Alt + T. Nothing is recorded otherwise.',
      setupAllow: 'Allow microphone',
      setupReady: 'Ready. On a .gov.my page, press Alt + T, or use the Tuntun tab on the left edge.',
      setupTest: 'Test voice',
      setupCodeOpen: 'Add access code',
      setupCodeDone: 'Access code added',
      setupTestLine: 'Hello, I am Tuntun. I can help you with this website.',
      setupDenied: 'The microphone is blocked. You can still type your questions.',
      setupDeniedSteps: 'Click the [tune] icon left of the address, set Microphone to Allow, then press Try again.',
      ttsLang: 'en-US',
      // options page (testing: provider, proxy, models)
      optTitle: 'Tuntun - Settings',
      optHeading: 'Settings',
      optAccessHint: 'From the hackathon submission form.',
      optNeedCode: 'Add your access code to start.',
      optAdvanced: 'Advanced (developers)',
      optLanguage: 'Menu language',
      optWarn: 'Warning: an API key is stored as plain text in this extension\'s storage. Use a test key only. A real build needs a proxy (server) that holds the key.',
      optProvider: 'Provider',
      optProviderMock: 'mock (test, no network)',
      optProviderIlmu: 'openai-compatible (ILMU)',
      optBase: 'Base URL',
      optKey: 'API key',
      optAccess: 'Access code',
      optChat: 'Chat model',
      optStt: 'STT model (/audio/transcriptions)',
      optTts: 'TTS model (/audio/speech)',
      optVoice: 'TTS voice',
      optSpeed: 'Voice speed',
      speedSlow: 'Slow',
      speedNormal: 'Normal',
      speedFast: 'Fast',
      speedSample: 'This is how Tuntun sounds at this speed.',
      speedFailed: "Couldn't play the sample: {msg}",
      save: 'Save',
      useProxy: 'Use local proxy (127.0.0.1:8787)',
      listModels: 'List models',
      saved: 'Saved.',
      unsavedChanges: 'Unsaved changes',
      diagHeading: 'Diagnostics',
      diagHint: 'Each model turn is kept on this device only. Nothing is sent anywhere. The log holds your questions, the raw replies and what Tuntun did with them. It never holds the access code, the API key or page text.',
      diagRecord: 'Record model turns',
      diagExport: 'Export JSON',
      diagClear: 'Clear log',
      diagClearConfirm: 'Delete every recorded turn on this device? This cannot be undone.',
      proxyFilled: 'Local proxy filled in. Press Save to use it.',
      loading: 'Loading...',
      failed: 'Failed: {msg}',
      modelsCount: '{n} models. Click one for {field}, or type in the field.',
      modelSet: '{field} = {id} (press Save)',
      connCheck: 'Check connection',
      connChecking: 'Checking...',
      connNetwork: "Can't reach the Tuntun proxy. Check your internet, then try again.",
      connAuth: 'Access code missing or wrong.',
      connBusy: 'Busy right now. Try again in a minute.',
      connError: 'ILMU or the proxy has a problem (HTTP {status}). Try again later.',
      connOk: 'Connected to ILMU ({ms} ms).',
      connOkModel: 'Connected to ILMU, chat model {model} ({ms} ms).',
      connOpenOptions: 'Open settings',
      submenuClick: 'Click "{name}".',
      submenuOpen: 'Open "{name}".',
      submenuNext: 'Next →',
      authWait: 'Waiting for you to sign in',
      stopGuiding: 'Stop guiding',
      lblClick: 'Click this', lblType: 'Type here', lblChoose: 'Choose here', lblTick: 'Tick this', lblLook: 'Look here',
    },
    ms: {
      listening: 'sedang mendengar…',
      stopSend: 'Berhenti dan hantar',
      send: 'Hantar',
      typeInstead: 'Taip saja',
      typePlaceholder: 'Tanya tentang halaman ini',
      wordHearing: 'memahami suara anda…',
      wordReading: 'membaca halaman…',
      wordChecking: 'menyemak laman rasmi…',
      wordThinking: 'sedang berfikir…',
      wordAnswering: 'sedang menjawab…',
      wordNewPage: 'halaman baharu, mencari langkah seterusnya…',
      dockSpeak: 'Cakap',
      dockType: 'Taip',
      menuSpeak: 'Cakap',
      menuType: 'Taip',
      menuNext: 'Apa seterusnya?',
      menuExplain: 'Terangkan halaman ini',
      menuHint: 'Lepaskan untuk pilih · Esc untuk batal',
      askNext: 'Apakah langkah seterusnya di halaman ini?',
      nextPrompt: 'Saya baru buat langkah ini: {step}. Lihat halaman sekarang. Jika ada ralat, beritahu cara membetulkannya. Jika tiada, apakah tindakan seterusnya di halaman ini?',
      askExplain: 'Terangkan halaman ini dengan mudah.',
      notFound: 'Saya tidak jumpa maklumat itu di laman rasmi.',
      helpLink: 'Pautan ini untuk bantuan {agency}.',
      cardHelp: 'Ini bantuan {agency}.',
      voiceUnavailable: '🔇 Suara tidak tersedia',
      sourceLine: 'Sumber: {name} · {date}',
      thisPage: 'Halaman ini',
      close: 'Tutup',
      stepOf: 'Langkah {n} daripada {total}',
      showAll: 'Tunjuk semua {n}',
      scrollMore: 'Tatal untuk lagi',
      cardBring: 'Apa perlu dibawa',
      cardSteps: 'Langkah-langkah',
      cardFee: 'Bayaran',
      cardDeadline: 'Tarikh akhir',
      cardDetails: 'Butiran',
      cardHelpKind: 'Bantuan',
      cardHelpTitle: 'Bantuan {agency}',
      cardFor: 'Untuk {task} anda',
      doneOf: '{n} daripada {total} selesai',
      miniOf: '{n} daripada {total}',
      shrink: 'Kecilkan',
      reopen: 'Buka senarai semak',
      openOfficial: 'Buka laman rasmi',
      autoCap: 'Kita dah buat {max} langkah bersama. Tanya saya bila-bila masa untuk teruskan.',
      stale: 'Item itu sudah berubah atau tiada di halaman ({id}).',
      autoPrompt: 'Pengguna kini di halaman: {title} {url}. Teruskan langkah seterusnya.',
      explainPrompt: 'Terangkan teks daripada halaman ini dengan bahasa mudah: "{text}"',
      months: 'Jan Feb Mac Apr Mei Jun Jul Ogo Sep Okt Nov Dis',
      dockLabel: 'Tanya Tuntun (Alt + T)',
      explainMenu: 'Terangkan dengan Tuntun',
      noSpeech: 'Saya tidak dengar apa-apa. Tekan Alt + T dan cuba lagi.',
      micDenied: 'Tuntun tidak dapat guna mikrofon.',
      setupMic: 'Sediakan mikrofon',
      networkError: 'Tuntun tidak dapat dihubungi sekarang. Semak sambungan internet anda dan cuba lagi.',
      genericError: 'Ada masalah. Sila cuba lagi.',
      accessError: 'Masukkan kod akses anda dalam tetapan Tuntun.',
      tryAgain: 'Cuba lagi',
      rateLimited: 'Terlalu banyak soalan serentak. Sila tunggu sebentar.',
      retryIn: 'Cuba lagi dalam {n} saat',
      noTab: 'Sila buka laman web kerajaan (*.gov.my) dahulu, kemudian saya akan bantu anda.',
      notLoaded: 'Saya belum nampak halaman ini. Sila muat semula dan tanya saya sekali lagi. ({msg})',
      popVoice: 'Suara',
      popReply: 'Bahasa jawapan',
      popSettings: 'Tetapan',
      on: 'Hidup',
      off: 'Mati',
      langEn: 'English',
      langMs: 'Bahasa Melayu',
      langZh: 'Bahasa Cina',
      shortcutPress: 'Tekan {keys}: {action}',
      shortcutHold: 'Tahan {keys}: {action}',
      shortcutNone: 'belum ditetapkan',
      actTalk: 'Cakap',
      actMore: 'Pilihan lain',
      shortcutChange: 'Tukar di chrome://extensions/shortcuts',
      unsupported: 'Tuntun berfungsi di laman web kerajaan Malaysia (.gov.my).',
      setupTitle: 'Benarkan Tuntun mendengar',
      setupBody: 'Tuntun hanya mendengar selepas anda tekan Alt + T. Selain itu, tiada apa-apa yang dirakam.',
      setupAllow: 'Benarkan mikrofon',
      setupReady: 'Sudah sedia. Di laman .gov.my, tekan Alt + T, atau guna tab Tuntun di tepi kiri.',
      setupTest: 'Uji suara',
      setupCodeOpen: 'Masukkan kod akses',
      setupCodeDone: 'Kod akses dah ada',
      setupTestLine: 'Helo, saya Tuntun. Saya boleh bantu anda dengan laman web ini.',
      setupDenied: 'Mikrofon disekat. Anda masih boleh menaip soalan.',
      setupDeniedSteps: 'Klik ikon [tune] di kiri alamat, tetapkan Mikrofon kepada Benarkan, kemudian tekan Cuba lagi.',
      ttsLang: 'ms-MY',
      optTitle: 'Tuntun - Tetapan',
      optHeading: 'Tetapan',
      optAccessHint: 'Ada dalam borang hantaran hackathon.',
      optNeedCode: 'Masukkan kod akses dulu.',
      optAdvanced: 'Lanjutan (pembangun)',
      optLanguage: 'Bahasa menu',
      optWarn: 'Amaran: kunci API disimpan sebagai teks biasa dalam storan sambungan ini. Gunakan kunci ujian sahaja. Binaan sebenar perlu proksi (pelayan) yang memegang kunci.',
      optProvider: 'Penyedia (provider)',
      optProviderMock: 'mock (ujian, tiada rangkaian)',
      optProviderIlmu: 'openai-compatible (ILMU)',
      optBase: 'Base URL',
      optKey: 'Kunci API',
      optAccess: 'Kod akses',
      optChat: 'Model sembang',
      optStt: 'Model STT (/audio/transcriptions)',
      optTts: 'Model TTS (/audio/speech)',
      optVoice: 'Suara TTS',
      optSpeed: 'Kelajuan suara',
      speedSlow: 'Perlahan',
      speedNormal: 'Sederhana',
      speedFast: 'Pantas',
      speedSample: 'Begini bunyi suara Tuntun pada kelajuan ini.',
      speedFailed: 'Tidak dapat main contoh: {msg}',
      save: 'Simpan',
      useProxy: 'Guna proksi tempatan (127.0.0.1:8787)',
      listModels: 'Senarai model',
      saved: 'Disimpan.',
      unsavedChanges: 'Perubahan belum disimpan',
      diagHeading: 'Diagnostik',
      diagHint: 'Setiap giliran model disimpan pada peranti ini sahaja. Tiada apa-apa dihantar ke mana-mana. Log ini mengandungi soalan anda, jawapan asal dan apa yang Tuntun lakukan dengannya. Log tidak pernah menyimpan kod akses, kunci API atau teks halaman.',
      diagRecord: 'Rekod giliran model',
      diagExport: 'Eksport JSON',
      diagClear: 'Kosongkan log',
      diagClearConfirm: 'Padam semua giliran yang direkod pada peranti ini? Tindakan ini tidak boleh dibatalkan.',
      proxyFilled: 'Proksi tempatan diisi. Tekan Simpan untuk guna.',
      loading: 'Memuatkan...',
      failed: 'Gagal: {msg}',
      modelsCount: '{n} model. Klik satu untuk {field}, atau taip dalam medan.',
      modelSet: '{field} = {id} (tekan Simpan)',
      connCheck: 'Semak sambungan',
      connChecking: 'Tengah semak...',
      connNetwork: 'Tak dapat sampai ke proksi Tuntun. Semak internet, lepas tu cuba lagi.',
      connAuth: 'Kod akses hilang atau salah.',
      connBusy: 'Sibuk sekarang. Cuba lagi dalam seminit.',
      connError: 'ILMU atau proksi ada masalah (HTTP {status}). Cuba lagi nanti.',
      connOk: 'Dah sambung ke ILMU ({ms} ms).',
      connOkModel: 'Dah sambung ke ILMU, model chat {model} ({ms} ms).',
      connOpenOptions: 'Buka tetapan',
      submenuClick: 'Klik "{name}".',
      submenuOpen: 'Buka "{name}".',
      submenuNext: 'Seterusnya →',
      authWait: 'Menunggu anda log masuk',
      stopGuiding: 'Berhenti bimbing',
      lblClick: 'Klik sini', lblType: 'Taip di sini', lblChoose: 'Pilih di sini', lblTick: 'Tanda ini', lblLook: 'Lihat sini',
    },
    // Only the Chinese label and the TTS fallback voice are set here. Every other string falls back to English (t() below).
    zh: {
      langZh: '中文',
      ttsLang: 'zh-CN',
    },
  };

  const DEFAULT_LANG = 'en';
  const norm = (l) => (l === 'ms' || l === 'zh' ? l : 'en');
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
  // Text with "[tune]" drawn as Chrome's "tune" icon (two sliders) left of the address bar. It replaced the padlock in Chrome 117
  // (https://blog.chromium.org/2023/05/an-update-on-lock-icon.html), so no padlock emoji.
  function withTune(doc, text) {
    const out = doc.createDocumentFragment(), parts = String(text).split('[tune]');
    parts.forEach((p, i) => {
      if (i) {
        const s = doc.createElement('span'); s.className = 'tune'; s.setAttribute('aria-hidden', 'true');
        s.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 8h8M17 8h4M3 16h4M13 16h8"/><circle cx="14" cy="8" r="2.5"/><circle cx="10" cy="16" r="2.5"/></svg>';
        out.append(s);
      }
      if (p) out.append(p);
    });
    return out;
  }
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
    for (const el of doc.querySelectorAll('[data-i18n]')) {
      const s = t(lang, el.dataset.i18n);
      if (el.hasAttribute('data-i18n-keys')) el.replaceChildren(withKeys(doc, s));
      else if (el.hasAttribute('data-i18n-tune')) el.replaceChildren(withTune(doc, s));
      else el.textContent = s;
    }
    for (const el of doc.querySelectorAll('[data-i18n-ph]')) el.placeholder = t(lang, el.dataset.i18nPh);
    for (const el of doc.querySelectorAll('[data-i18n-title]')) el.title = t(lang, el.dataset.i18nTitle);
    for (const el of doc.querySelectorAll('[data-i18n-aria]')) el.setAttribute('aria-label', t(lang, el.dataset.i18nAria));
    const ti = doc.querySelector('title[data-i18n]'); if (ti) doc.title = t(lang, ti.dataset.i18n);
  }

  globalThis.TT_I18N = { STR, DEFAULT_LANG, norm, t, getLang, onLang, apply, getPrefs, fmtDate, withKeys, withTune };
})();

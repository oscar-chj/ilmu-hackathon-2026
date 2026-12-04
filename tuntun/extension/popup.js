// Toolbar popup: language, voice, captions, buddy. Every change is written to chrome.storage.local at once; open pages follow
// through chrome.storage.onChanged, so nothing needs a reload. No history in v0.1.
import './i18n.js';
import { checkConnection } from './llm.js';

const { getLang, onLang, apply, t, getPrefs } = globalThis.TT_I18N;
const $ = (id) => document.getElementById(id);
const KEYS = { voice: 'voiceOn', captions: 'captionsOn', buddy: 'buddyOn' }; // not `voice`: that key holds the TTS voice id
let lang = 'en';

function paint(prefs) {
  apply(document, lang);
  $('lang-en').setAttribute('aria-pressed', String(lang === 'en'));
  $('lang-ms').setAttribute('aria-pressed', String(lang === 'ms'));
$('lang-zh').setAttribute('aria-pressed', String(lang === 'zh'));
  for (const k of Object.keys(KEYS)) {
    $(k).checked = prefs[k];
    $(`${k}-state`).textContent = t(lang, prefs[k] ? 'on' : 'off');
  }
}
const refresh = async () => paint(await getPrefs());

$('lang-en').onclick = () => chrome.storage.local.set({ lang: 'en' });
$('lang-ms').onclick = () => chrome.storage.local.set({ lang: 'ms' });
$('lang-zh').onclick = () => chrome.storage.local.set({ lang: 'zh' });
for (const [id, key] of Object.entries(KEYS)) $(id).onchange = () => chrome.storage.local.set({ [key]: $(id).checked });
onLang((l) => { lang = l; refresh(); });
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && Object.values(KEYS).some((k) => k in ch)) refresh(); });

// S19: tab.url is only readable on the hosts the extension may read, so a missing or foreign url means "not a .gov.my page".
const SUPPORTED = [/^http:\/\/127\.0\.0\.1[:/]/, /^https:\/\/([a-z0-9-]+\.)*gov\.my\//i]; // = content_scripts matches
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => { $('unsupported').hidden = SUPPORTED.some((r) => r.test(tab?.url || '')); });

// Check connection: one GET /models through the proxy (llm.js). The access code is the saved one; the link opens settings.
$('connCheck').onclick = async () => {
  $('connCheck').disabled = true;
  $('conn').textContent = t(lang, 'connChecking');
  const r = await checkConnection();
  $('connCheck').disabled = false;
  $('conn').replaceChildren(t(lang, r.key, r.vars));
  if (r.key === 'connAuth') {
    const link = Object.assign(document.createElement('a'), { href: '#', textContent: t(lang, 'connOpenOptions') });
    link.onclick = (e) => { e.preventDefault(); chrome.runtime.openOptionsPage(); };
    $('conn').append(' ', link);
  }
};

getLang().then((l) => { lang = l; refresh(); });

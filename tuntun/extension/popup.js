// Toolbar popup: Voice, Reply language, Speak in, the shortcut list and a gear that opens the settings page. Each choice is saved at once.
// Voice is in chrome.storage.local (voiceOn). Reply language and Speak in are in chrome.storage.sync (replyLang, speakLang).
// Open pages follow through chrome.storage.onChanged, so nothing needs a reload.
import './i18n.js';

const { getLang, onLang, apply, t } = globalThis.TT_I18N;
const $ = (id) => document.getElementById(id);
const LANGS = ['en', 'ms', 'zh'];
let lang = 'en'; // menu language, from the `lang` setting

const pick = (v) => (LANGS.includes(v) ? v : 'en');
async function readPrefs() {
  const local = await chrome.storage.local.get({ voiceOn: true });
  const sync = await chrome.storage.sync.get({ replyLang: 'en', speakLang: 'en' });
  return { voiceOn: local.voiceOn !== false, replyLang: pick(sync.replyLang), speakLang: pick(sync.speakLang) };
}

// One key: its own <kbd> box. "Alt+T" is how chrome.commands reports it.
function keyGroup(shortcut) {
  const frag = document.createDocumentFragment();
  if (!shortcut) { frag.append(t(lang, 'shortcutNone')); return frag; }
  shortcut.split('+').forEach((k, i) => {
    if (i) frag.append(' + ');
    const kbd = document.createElement('kbd');
    kbd.textContent = k;
    frag.append(kbd);
  });
  return frag;
}

// "Press <keys>: <action>" and "Hold <keys>: <action>". The keys come from chrome.commands.getAll(); the words come from i18n.
let shortcut = '';
function renderShortcuts() {
  const rows = [['shortcutPress', 'actTalk'], ['shortcutHold', 'actMore']];
  $('shortcuts').replaceChildren(...rows.map(([tpl, action]) => {
    const li = document.createElement('li');
    const [pre, post] = t(lang, tpl, { keys: '\u0001', action: t(lang, action) }).split('\u0001');
    li.append(pre, keyGroup(shortcut), post);
    return li;
  }));
}

function paint(p) {
  apply(document, lang);
  $('voice').value = p.voiceOn ? 'on' : 'off';
  $('replyLang').value = p.replyLang;
  $('speakLang').value = p.speakLang;
  renderShortcuts();
}
const refresh = async () => paint(await readPrefs());

$('voice').onchange = () => chrome.storage.local.set({ voiceOn: $('voice').value === 'on' });
$('replyLang').onchange = () => chrome.storage.sync.set({ replyLang: $('replyLang').value });
$('speakLang').onchange = () => chrome.storage.sync.set({ speakLang: $('speakLang').value });
$('settings').onclick = () => chrome.runtime.openOptionsPage();

onLang((l) => { lang = l; refresh(); });
chrome.storage.onChanged.addListener((ch, area) => {
  const mine = (area === 'local' && 'voiceOn' in ch) || (area === 'sync' && ('replyLang' in ch || 'speakLang' in ch));
  if (mine) refresh();
});

// S19: tab.url is only readable on the hosts the extension may read, so a missing or foreign url means "not a .gov.my page".
const SUPPORTED = [/^http:\/\/127\.0\.0\.1[:/]/, /^https:\/\/([a-z0-9-]+\.)*gov\.my\//i]; // = content_scripts matches
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => { $('unsupported').hidden = SUPPORTED.some((r) => r.test(tab?.url || '')); });

// The shortcut that starts Tuntun is the command tuntun-ask. Its key is empty when the owner has not set one.
chrome.commands.getAll().then((cmds) => { shortcut = cmds.find((c) => c.name === 'tuntun-ask')?.shortcut || ''; refresh(); });

getLang().then((l) => { lang = l; refresh(); });

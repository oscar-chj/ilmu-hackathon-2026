// Toolbar popup: Voice, Reply language, Voice speed, the shortcut list and a gear that opens the settings page. Each choice is saved at once.
// Voice (voiceOn) and Voice speed (voiceSpeed) are in chrome.storage.local. Reply language (replyLang) is in chrome.storage.sync.
// Open pages follow through chrome.storage.onChanged, so nothing needs a reload.
import './i18n.js';
import { SPEED, speech } from './llm.js';

const { getLang, onLang, apply, t } = globalThis.TT_I18N;
const $ = (id) => document.getElementById(id);
const LANGS = ['en', 'ms', 'zh'];
const SPEEDS = Object.keys(SPEED); // slow, normal, fast
let lang = 'en'; // menu language, from the `lang` setting

const pick = (v) => (LANGS.includes(v) ? v : 'en');
async function readPrefs() {
  const local = await chrome.storage.local.get({ voiceOn: true, voiceSpeed: 'fast' });
  const sync = await chrome.storage.sync.get({ replyLang: 'en' });
  return {
    voiceOn: local.voiceOn !== false,
    replyLang: pick(sync.replyLang),
    voiceSpeed: SPEEDS.includes(local.voiceSpeed) ? local.voiceSpeed : 'fast',
  };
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
  $('voiceSpeed').value = p.voiceSpeed;
  renderShortcuts();
}
const refresh = async () => paint(await readPrefs());

// "Saved." shows for 2 seconds after each change.
let flashTimer = null;
function flashSaved() {
  clearTimeout(flashTimer);
  $('status').textContent = t(lang, 'saved');
  flashTimer = setTimeout(() => ($('status').textContent = ''), 2000);
}

// Playing one fixed sentence at the chosen speed, with the saved voice. Speed changes only; it does not save anything.
let sample = null;
async function previewSpeed() {
  sample?.pause();
  try {
    const url = URL.createObjectURL(await speech(t(lang, 'speedSample')));
    sample = new Audio(url);
    sample.playbackRate = SPEED[$('voiceSpeed').value];
    sample.onended = () => URL.revokeObjectURL(url);
    await sample.play();
  } catch (e) {
    clearTimeout(flashTimer);
    $('status').textContent = t(lang, 'speedFailed', { msg: e.message });
  }
}

$('voice').onchange = async () => { await chrome.storage.local.set({ voiceOn: $('voice').value === 'on' }); flashSaved(); };
$('replyLang').onchange = async () => { await chrome.storage.sync.set({ replyLang: $('replyLang').value }); flashSaved(); };
$('voiceSpeed').onchange = async () => { await chrome.storage.local.set({ voiceSpeed: $('voiceSpeed').value }); flashSaved(); previewSpeed(); };
$('settings').onclick = () => chrome.runtime.openOptionsPage();

onLang((l) => { lang = l; refresh(); });
chrome.storage.onChanged.addListener((ch, area) => {
  const mine = (area === 'local' && ('voiceOn' in ch || 'voiceSpeed' in ch)) || (area === 'sync' && 'replyLang' in ch);
  if (mine) refresh();
});

// S19: tab.url is only readable on the hosts the extension may read, so a missing or foreign url means "not a .gov.my page".
const SUPPORTED = [/^http:\/\/127\.0\.0\.1[:/]/, /^https:\/\/([a-z0-9-]+\.)*gov\.my\//i]; // = content_scripts matches
chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => { $('unsupported').hidden = SUPPORTED.some((r) => r.test(tab?.url || '')); });

// The shortcut that starts Tuntun is the command tuntun-ask. Its key is empty when the owner has not set one.
chrome.commands.getAll().then((cmds) => { shortcut = cmds.find((c) => c.name === 'tuntun-ask')?.shortcut || ''; refresh(); });

getLang().then((l) => { lang = l; refresh(); });

import { DEFAULTS, listModels, checkConnection } from './llm.js';
import { isEnabled, setEnabled, exportJson, clearLog } from './observe.js';
import './i18n.js';

const { t, getLang, onLang, apply } = globalThis.TT_I18N;
const keys = Object.keys(DEFAULTS).filter((k) => k !== 'voiceSpeed'); // the voice speed is set in the popup
const $ = (id) => document.getElementById(id);
let lastField = 'chatModel';
let lang = 'en';
let msg = null;  // last Advanced status as [key, vars], so it re-translates when the language changes
let conn = null; // last access-code status line as [key, vars], same idea

// Nothing applies until Save. `stored` holds the values in chrome.storage.local; the form is compared with it.
let stored = null;
let flash = false;      // true for 2 seconds after Save
let flashTimer = null;
const formValues = () => Object.fromEntries([...keys, 'lang'].map((k) => [k, $(k).value.trim()]));
const dirty = () => JSON.stringify(formValues()) !== JSON.stringify(stored);
// Beside the Save button: "Saved." for 2 seconds after Save, "Unsaved changes" while the form differs from storage.
const showState = () => { $('saveState').textContent = flash ? t(lang, 'saved') : dirty() ? t(lang, 'unsavedChanges') : ''; };
const flashSaved = () => {
  flash = true;
  showState();
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flash = false; showState(); }, 2000);
};

const say = (key, vars) => { msg = [key, vars]; $('msg').textContent = t(lang, key, vars); };
const showConn = (key, vars) => { conn = [key, vars]; $('conn').textContent = t(lang, key, vars); };
const paint = () => { apply(document, lang); $('lang').value = lang === 'ms' ? 'ms' : 'en'; if (msg) say(...msg); if (conn) showConn(...conn); showState(); };

// The access code block shows the gentle prompt only while no code is saved.
const needCode = (code) => { $('needCode').hidden = !!code; };
chrome.storage.local.get({ ...DEFAULTS, lang: 'en' }).then((c) => {
  keys.forEach((k) => ($(k).value = c[k]));
  $('lang').value = c.lang === 'ms' ? 'ms' : 'en';
  stored = formValues();
  needCode(c.accessCode);
  showState();
});
getLang().then((l) => { lang = l; paint(); });
// A language set from another page (the setup tab) becomes the saved value; the form keeps any other unsaved edits.
onLang((l) => { lang = l; if (stored) stored.lang = l; paint(); });
['chatModel', 'sttModel', 'ttsModel'].forEach((k) => $(k).addEventListener('focus', () => (lastField = k)));
document.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', showState));

const save = async () => {
  const values = formValues();
  await chrome.storage.local.set(values);
  stored = values;
  needCode(values.accessCode);
};

// Save saves every field, then runs one GET /models through the proxy, so the answer shows under the access code field.
// Check connection does the same. Nothing else is needed for judges; the defaults already point at the deployed proxy.
const saveAndCheck = async () => {
  await save();
  flashSaved();
  $('save').disabled = true;
  $('check').disabled = true;
  showConn('connChecking');
  const r = await checkConnection();
  $('save').disabled = false;
  $('check').disabled = false;
  showConn(r.key, r.vars);
};
$('save').onclick = saveAndCheck;
$('check').onclick = saveAndCheck;

// Diagnostics (observe.js): three controls that act at once, with no Save. Each shows "Saved." for 2 seconds.
let diagTimer = null;
const diagFlash = () => {
  clearTimeout(diagTimer);
  $('diagMsg').textContent = t(lang, 'saved');
  diagTimer = setTimeout(() => { $('diagMsg').textContent = ''; }, 2000);
};
isEnabled().then((on) => { $('observeOn').checked = on; });
$('observeOn').onchange = async () => { await setEnabled($('observeOn').checked); diagFlash(); };
// The file is named by the local date, tuntun-log-2026-12-04.json.
$('exportLog').onclick = async () => {
  const url = URL.createObjectURL(new Blob([await exportJson()], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: `tuntun-log-${new Date().toLocaleDateString('en-CA')}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  diagFlash();
};
$('clearLog').onclick = async () => {
  if (!confirm(t(lang, 'diagClearConfirm'))) return;
  await clearLog();
  diagFlash();
};

// Advanced: point at the local Tuntun proxy (tuntun/proxy, `npm run dev`). The proxy holds the key. The fields wait for Save.
$('proxy').onclick = () => {
  $('provider').value = 'openai-compatible';
  $('baseUrl').value = 'http://127.0.0.1:8787/v1';
  $('apiKey').value = '';
  say('proxyFilled');
  showState();
};

// Advanced: GET {baseUrl}/models. It reads the saved settings, so it saves first. Click an id to put it in the model field focused last.
$('list').onclick = async () => {
  await save();
  flashSaved();
  say('loading');
  try {
    const ids = await listModels();
    $('ids').replaceChildren(...ids.map((id) => Object.assign(document.createElement('option'), { value: id })));
    $('models').replaceChildren(...ids.map((id) => {
      const li = document.createElement('li');
      li.textContent = id;
      li.onclick = () => { $(lastField).value = id; say('modelSet', { field: lastField, id }); showState(); };
      return li;
    }));
    say('modelsCount', { n: ids.length, field: lastField });
  } catch (e) { say('failed', { msg: e.message }); }
};

import { DEFAULTS, listModels, checkConnection } from './llm.js';
import './i18n.js';

const { t, getLang, onLang, apply } = globalThis.TT_I18N;
const keys = Object.keys(DEFAULTS).filter((k) => k !== 'voiceSpeed'); // the voice speed is set in the popup
const $ = (id) => document.getElementById(id);
let lastField = 'chatModel';
let lang = 'en';
let msg = null;  // last Advanced status as [key, vars], so it re-translates when the language changes
let conn = null; // last access-code status line as [key, vars], same idea
const say = (key, vars) => { msg = [key, vars]; $('msg').textContent = t(lang, key, vars); };
const showConn = (key, vars) => { conn = [key, vars]; $('conn').textContent = t(lang, key, vars); };
const paint = () => { apply(document, lang); $('lang').value = lang === 'ms' ? 'ms' : 'en'; if (msg) say(...msg); if (conn) showConn(...conn); };

// The access code block shows the gentle prompt only while no code is saved.
const needCode = (code) => { $('needCode').hidden = !!code; };
chrome.storage.local.get(DEFAULTS).then((c) => { keys.forEach((k) => ($(k).value = c[k])); needCode(c.accessCode); });
getLang().then((l) => { lang = l; paint(); });
onLang((l) => { lang = l; paint(); });
// The language applies at once; the other fields wait for Save.
$('lang').onchange = () => chrome.storage.local.set({ lang: $('lang').value });
['chatModel', 'sttModel', 'ttsModel'].forEach((k) => $(k).addEventListener('focus', () => (lastField = k)));

const save = async () => {
  const values = Object.fromEntries(keys.map((k) => [k, $(k).value.trim()]));
  await chrome.storage.local.set(values);
  needCode(values.accessCode);
};

// Save and Check connection do the same thing: save every field, then one GET /models through the proxy. The answer
// shows under the access code field. Nothing else is needed for judges; the defaults already point at the deployed proxy.
const saveAndCheck = async () => {
  await save();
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

// Advanced: point at the local Tuntun proxy (tuntun/proxy, `npm run dev`). The proxy holds the key.
$('proxy').onclick = async () => {
  $('provider').value = 'openai-compatible';
  $('baseUrl').value = 'http://127.0.0.1:8787/v1';
  $('apiKey').value = '';
  await save();
  say('savedProxy');
};

// Advanced: GET {baseUrl}/models. Click an id to put it in the model field focused last.
$('list').onclick = async () => {
  await save();
  say('loading');
  try {
    const ids = await listModels();
    $('ids').replaceChildren(...ids.map((id) => Object.assign(document.createElement('option'), { value: id })));
    $('models').replaceChildren(...ids.map((id) => {
      const li = document.createElement('li');
      li.textContent = id;
      li.onclick = () => { $(lastField).value = id; say('modelSet', { field: lastField, id }); };
      return li;
    }));
    say('modelsCount', { n: ids.length, field: lastField });
  } catch (e) { say('failed', { msg: e.message }); }
};

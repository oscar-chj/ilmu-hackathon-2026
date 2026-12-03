import { DEFAULTS, listModels, checkConnection } from './llm.js';
import './i18n.js';

const { t, getLang, onLang, apply } = globalThis.TT_I18N;
const keys = Object.keys(DEFAULTS);
const $ = (id) => document.getElementById(id);
let lastField = 'chatModel';
let lang = 'en';
let msg = null; // last status message as [key, vars], so it re-translates when the language changes
const say = (key, vars) => { msg = [key, vars]; $('msg').textContent = t(lang, key, vars); };
const paint = () => { apply(document, lang); $('lang').value = lang; if (msg) say(...msg); };

chrome.storage.local.get(DEFAULTS).then((c) => keys.forEach((k) => ($(k).value = c[k])));
getLang().then((l) => { lang = l; paint(); });
onLang((l) => { lang = l; paint(); });
// The language applies at once; the other fields wait for Save.
$('lang').onchange = () => chrome.storage.local.set({ lang: $('lang').value });
['chatModel', 'sttModel', 'ttsModel'].forEach((k) => $(k).addEventListener('focus', () => (lastField = k)));

const save = () => chrome.storage.local.set(Object.fromEntries(keys.map((k) => [k, $(k).value.trim()])));
$('save').onclick = async () => { await save(); say('saved'); };

// Point at the local Tuntun proxy (tuntun/proxy, `npm run dev`). The proxy holds the key.
$('proxy').onclick = async () => {
  Object.assign(document.getElementById('provider'), { value: 'openai-compatible' });
  $('baseUrl').value = 'http://127.0.0.1:8787/v1';
  $('apiKey').value = '';
  await save();
  say('savedProxy');
};

// GET {baseUrl}/models. Click an id to put it in the model field focused last.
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

// Check connection: saves the form first (as List models does), then one GET /models through the proxy.
$('check').onclick = async () => {
  await save();
  $('check').disabled = true;
  $('conn').textContent = t(lang, 'connChecking');
  const r = await checkConnection();
  $('check').disabled = false;
  $('conn').textContent = t(lang, r.key, r.vars);
};
// One-time microphone setup tab, opened at install and by "Set up microphone" (S21, S22). getUserMedia runs here, on a visible
// extension page, because only a visible page can show the permission prompt. The grant is stored for the extension's origin, so the
// offscreen document (same origin) records afterwards with no prompt (P7 NOTES.md section 3).
import { speech } from './llm.js';
import './i18n.js';

const { getLang, onLang, apply, t } = globalThis.TT_I18N;
const $ = (id) => document.getElementById(id);
let lang = 'en', state = 'idle'; // idle | granted | denied

function paint() {
  apply(document, lang);
  $('lang-en').setAttribute('aria-pressed', String(lang === 'en'));
  $('lang-ms').setAttribute('aria-pressed', String(lang === 'ms'));
  $('denied').hidden = state !== 'denied';
  $('ready').hidden = state !== 'granted';
  $('test').hidden = state !== 'granted';
  $('allow').hidden = state === 'granted';
  $('body').hidden = state === 'granted';
  if (state === 'denied') $('allow').textContent = t(lang, 'tryAgain');
}

async function allow() {
  try {
    (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach((x) => x.stop());
    state = 'granted';
  } catch { state = 'denied'; }
  paint();
}

// The test line goes through the same text-to-speech as replies; chrome.tts is the fallback.
async function testVoice() {
  try {
    const a = new Audio(URL.createObjectURL(await speech(t(lang, 'setupTestLine'))));
    await a.play();
  } catch { chrome.tts.speak(t(lang, 'setupTestLine'), { lang: t(lang, 'ttsLang') }); }
}

$('lang-en').onclick = () => chrome.storage.local.set({ lang: 'en' });
$('lang-ms').onclick = () => chrome.storage.local.set({ lang: 'ms' });
$('allow').onclick = allow;
$('test').onclick = testVoice;
// The access code the proxy checks (llm.js sends it as x-tuntun-code). Same storage key as the options page.
$('codeSave').onclick = async () => {
  const code = $('accessCode').value.trim();
  if (!code) { $('codeMsg').textContent = t(lang, 'setupCodeEmpty'); return; }
  await chrome.storage.local.set({ accessCode: code });
  $('codeMsg').textContent = t(lang, 'setupCodeSaved');
};
onLang((l) => { lang = l; paint(); });
getLang().then(async (l) => {
  lang = l;
  $('accessCode').value = (await chrome.storage.local.get({ accessCode: '' })).accessCode;
  // Already granted (reopened later): go straight to the ready screen.
  try { if ((await navigator.permissions.query({ name: 'microphone' })).state === 'granted') state = 'granted'; } catch { /* keep idle */ }
  paint();
});

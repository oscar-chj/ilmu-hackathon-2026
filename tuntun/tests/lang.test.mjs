// Language test: English by default, Malay as a setting, live switching. Mock ILMU. Run from tuntun/: node tests/lang.test.mjs
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { until, reporter } from './_harness/util.mjs';
import { prepare, command, overlay, waitOverlay, askTyped } from './_harness/onpage.mjs';
import '../extension/i18n.js';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const { STR } = globalThis.TT_I18N;

// The two tables must have the same keys, no Malay word may sit in the English table, and every Malay string must differ from the English one.
check(JSON.stringify(Object.keys(STR.en).sort()) === JSON.stringify(Object.keys(STR.ms).sort()), `en and ms tables have the same ${Object.keys(STR.en).length} keys`);
const malayInEn = Object.entries(STR.en).filter(([, v]) => /\b(Tanya|Sedia|Tetapan|Simpan|Mula semula|Langkah|Benarkan|Ralat|Sedang fikir|Mendengar)\b/.test(v));
check(malayInEn.length === 0, `no Malay UI words in the English table ${JSON.stringify(malayInEn)}`);
// The status words and the bar's "listening…" are lowercase in both languages (CR-03 decision 4).
const WORD_KEYS = ['listening', 'wordHearing', 'wordReading', 'wordChecking', 'wordAnswering', 'wordNewPage'];
check(['en', 'ms'].every((l) => WORD_KEYS.every((k) => STR[l][k] === STR[l][k].toLowerCase() && STR[l][k].endsWith('…'))), 'the status words are lowercase and end in "…", in English and in Malay');
const SAME_OK = new Set(['langEn', 'langMs', 'optProviderIlmu', 'optBase', 'optTitle']); // names and technical labels
const sameText = Object.keys(STR.en).filter((k) => STR.en[k] === STR.ms[k] && !SAME_OK.has(k));
check(sameText.length === 0, `every Malay string differs from its English string (same: ${JSON.stringify(sameText)})`);

const { server, origin } = await serveDir(fixDir);
const { context, sw, extensionId } = await launchWithExtension(extDir, {
  extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const url = (p) => `chrome-extension://${extensionId}/${p}`;
const text = (page, sel) => page.locator(sel).first().innerText();

try {
  await prepare(sw);
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/efiling.html');
  await portal.bringToFront();
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'mock', mockIndex: 0, mockChatLog: [], mockTranscript: 'Hello', mockScript: [] });
  check((await local('lang')).lang === undefined, 'no lang stored on a fresh profile (default applies)');

  // ---- English by default on every page ----
  const pop = await context.newPage(); await pop.goto(url('popup.html'));
  const op = await context.newPage(); await op.goto(url('options.html'));
  const sp = await context.newPage(); await sp.goto(url('setup.html'));
  await pop.evaluate(() => (window.__marker = 'same page'));
  await until(async () => (await text(pop, '#lang-en')) === 'English');
  check(await text(pop, '.label') === 'Language' && await text(pop, '#voice-state') === 'On' && /^Press Alt \+ T to talk\. Hold Alt \+ T for more\./.test(await text(pop, '.tip')), 'popup: English by default (Language, On, shortcut tip)');
  check((await pop.locator('.toggle .label').allInnerTexts()).join() === 'Voice,Captions,Side button', 'popup: Voice, Captions, Side button');
  check((await pop.getAttribute('#lang-en', 'aria-pressed')) === 'true' && (await pop.getAttribute('#lang-ms', 'aria-pressed')) === 'false', 'popup: English segment is pressed');
  check(await pop.evaluate(() => document.documentElement.lang) === 'en', 'popup <html lang> is en');
  check(await text(op, 'h1') === 'Settings' && /^Language/.test(await text(op, 'label[for=lang]')) && await op.inputValue('#lang') === 'en', 'options: English, Language select on English');
  check(await text(op, '#save') === 'Save' && /^Warning:/.test(await op.locator('.warn').textContent()), 'options: Save and the warning (inside Advanced) in English');
  check(await text(op, 'label[for=accessCode]') === 'Access code' && await text(op, '.hint') === 'From the hackathon submission form.', 'options: the Access code label and hint in English');
  check(await text(sp, 'h1') === 'Let Tuntun hear you' && await text(sp, '#allow') === 'Allow microphone', 'setup page: English');
  check(await text(sp, '#body') === 'Tuntun listens only after you press Alt + T. Nothing is recorded otherwise.', 'setup page: body text in English');
  const dockEn = await portal.evaluate(() => document.getElementById('__tt_overlay').shadowRoot.querySelector('.dock').getAttribute('aria-label'));
  check(dockEn === 'Ask Tuntun (Alt + T)', `dock label in English (${dockEn})`);
  check((await overlay(portal)).dock.opts.map((x) => x.text).join() === 'Speak,Type', 'dock circles are labelled Speak and Type in English');
  await command(sw, origin);
  let o = await waitOverlay(portal, (x) => x.bubble?.kind === 'listening');
  check(o?.bubble?.all === 'listening…', `speaking bar in English (${JSON.stringify(o?.bubble?.all)})`);
  await portal.keyboard.press('Escape');

  // ---- model request: system prompt follows the setting; STT language too ----
  const turn = async (q, replies = ['Sure, here you go. [POINT:1]']) => {
    await sw.evaluate((s) => chrome.storage.local.set(s), { mockIndex: 0, mockChatLog: [], mockScript: replies });
    await sw.evaluate(() => chrome.storage.session.clear());
    await sw.evaluate(async ([question, t]) => self.tt.turn({ question, tabId: t }), [q, tabId]);
    return (await local('mockChatLog')).mockChatLog[0];
  };
  const stt = () => pop.evaluate(async () => { const { transcribe } = await import('./llm.js'); await transcribe(new Blob([new Uint8Array(64)], { type: 'audio/webm' })); });
  let req = await turn('Macam mana nak isi borang BE?'); // a Malay question in English mode
  check(/Reply in English/.test(req[0].content) && !/Reply in Bahasa/.test(req[0].content), 'prompt (lang=en): "Reply in English", even for a Malay question');
  check(/\[POINT:<id>\] or \[POINT:none\]/.test(req[0].content) && /\[STEP:/.test(req[0].content) && /\[DONE\]/.test(req[0].content) && !/POINT_EL|POINT_TEXT/.test(req[0].content), 'prompt documents the one POINT tag, STEP and DONE, and no longer the old POINT_EL and POINT_TEXT'); 
  check(/^PAGE: /.test(req.at(-1).content) && /Macam mana nak isi borang BE\?$/.test(req.at(-1).content), 'user message carries the question unchanged');
  await stt();
  check((await local('mockLastStt')).mockLastStt.language === 'en', 'STT language is "en" by default');

  // ---- switch to Malay from the popup: open pages follow without reload ----
  await pop.click('#lang-ms');
  check((await local('lang')).lang === 'ms', 'the popup language control stores lang=ms in chrome.storage.local');
  await until(async () => (await text(pop, '.toggle .label')) === 'Suara');
  check((await pop.locator('.toggle .label').allInnerTexts()).join() === 'Suara,Sari kata,Butang tepi' && await text(pop, '#voice-state') === 'Hidup' && /^Tekan Alt \+ T untuk bercakap/.test(await text(pop, '.tip')), 'popup switches to Malay without a reload');
  check((await pop.evaluate(() => window.__marker)) === 'same page' && (await pop.getAttribute('#lang-ms', 'aria-pressed')) === 'true', 'it was the same page (no reload) and Bahasa Melayu is pressed');
  await until(async () => (await text(op, 'h1')) === 'Tuntun - Tetapan');
  check(await text(op, 'h1') === 'Tetapan' && await op.inputValue('#lang') === 'ms' && await text(op, '#save') === 'Simpan', 'open options page switches to Malay');
  check(await text(op, 'label[for=accessCode]') === 'Kod akses' && await text(op, '.hint') === 'Ada dalam borang hantaran hackathon.', 'options: the access code label and hint in Malay');
  await until(async () => (await text(sp, 'h1')) === 'Benarkan Tuntun mendengar');
  check(await text(sp, '#allow') === 'Benarkan mikrofon' && /^Tuntun hanya mendengar/.test(await text(sp, '#body')), 'open setup page switches to Malay');
  const dockMs = await until(() => portal.evaluate(() => document.getElementById('__tt_overlay').shadowRoot.querySelector('.dock').getAttribute('aria-label') === 'Tanya Tuntun (Alt + T)'));
  check(!!dockMs && (await overlay(portal)).dock.opts.map((x) => x.text).join() === 'Cakap,Taip', 'the dock label and its circles switch to Malay on the open page');
  await command(sw, origin);
  o = await waitOverlay(portal, (x) => x.bubble?.kind === 'listening');
  check(o?.bubble?.all === 'sedang mendengar…', `speaking bar in Malay (${JSON.stringify(o?.bubble?.all)})`);
  await portal.keyboard.press('Escape');
  req = await turn('How do I fill in Form BE?'); // an English question in Malay mode
  check(/Reply in Bahasa Melayu/.test(req[0].content) && !/Reply in English/.test(req[0].content), 'prompt (lang=ms): "Reply in Bahasa Melayu"');
  check(/How do I fill in Form BE\?$/.test(req.at(-1).content), 'an English question with lang=ms still gets a Malay-mode request');
  await stt();
  check((await local('mockLastStt')).mockLastStt.language === 'ms', 'STT language is "ms" in Malay mode');
  // an automatic turn on a new page says so, in Malay
  await sw.evaluate(async (t) => { await self.tt.turn({ tabId: t, auto: true }).catch(() => {}); }, tabId);
  info(`auto turn status shown: ${JSON.stringify((await overlay(portal))?.bubble?.all)}`);

  // ---- error bubbles follow the language ----
  await sw.evaluate(() => chrome.storage.local.set({ provider: 'openai-compatible', baseUrl: 'http://127.0.0.1:1/v1' })); // nothing listens there
  await askTyped(portal, sw, origin, 'Ada soalan');
  o = await waitOverlay(portal, (x) => x.bubble?.err);
  check(o?.bubble?.text === 'Tuntun tidak dapat dihubungi sekarang. Semak sambungan internet anda dan cuba lagi.' && /Cuba lagi/.test(o.bubble.all), `network error bubble in Malay (${o?.bubble?.text})`);
  await sw.evaluate(() => chrome.storage.local.set({ provider: 'mock' }));

  // ---- options Language select switches back; the other pages follow ----
  await op.selectOption('#lang', 'en');
  await until(async () => (await local('lang')).lang === 'en' && (await text(pop, '.toggle .label')) === 'Voice');
  check((await local('lang')).lang === 'en' && await text(pop, '.toggle .label') === 'Voice' && (await pop.getAttribute('#lang-en', 'aria-pressed')) === 'true', 'options Language select changes the popup back to English');
  await until(async () => (await text(sp, 'h1')) === 'Let Tuntun hear you');
  check(await text(sp, 'h1') === 'Let Tuntun hear you', 'and the setup page');
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

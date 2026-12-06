// UI test (C5): manifest without a side panel, install tab, toolbar popup, unsupported pages, the dock,
// and "Explain with Tuntun" on selected text. Mock ILMU. Run from tuntun/: node tests/ui.test.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, overlay, waitOverlay, askTyped, hit, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

// ---- the manifest and the extension folder ----
const manifest = JSON.parse(fs.readFileSync(`${extDir}/manifest.json`, 'utf8'));
check(!('side_panel' in manifest) && !manifest.permissions.includes('sidePanel') && !fs.readdirSync(extDir).some((f) => /^sidepanel\./.test(f)), 'no side panel: not in the manifest, and no sidepanel file');
check(manifest.action.default_popup === 'popup.html', 'the toolbar button opens the popup');
check(manifest.commands['tuntun-ask']?.suggested_key.default === 'Alt+T', 'the shortcut is Alt+T');
check(JSON.stringify([...manifest.permissions].sort()) === JSON.stringify(['contextMenus', 'offscreen', 'storage', 'tts']), `permissions are exactly storage, tts, offscreen, contextMenus (${manifest.permissions})`);
check(manifest.content_scripts.every((c) => c.matches.every((m) => /^(https:\/\/\*\.gov\.my|http:\/\/127\.0\.0\.1)\//.test(m))), 'the content scripts run only on *.gov.my (and the local fixture host)');
const perms = fs.readFileSync(`${extDir}/PERMISSIONS.md`, 'utf8');
check(['offscreen', 'contextMenus', 'commands', 'popup'].every((k) => perms.includes(k)) && !/permissions: sidePanel/.test(perms), 'PERMISSIONS.md covers offscreen, contextMenus, commands and the popup, and no side panel');

const { server, origin } = await serveDir(fixDir);
const { context, sw, extensionId } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const local = (k) => sw.evaluate((x) => chrome.storage.local.get(x), k);
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const url = (p) => `chrome-extension://${extensionId}/${p}`;

try {
  // ---- S21: the setup tab opens at install ----
  const installTab = await until(() => context.pages().find((p) => /setup\.html$/.test(p.url())), 6000);
  check(!!installTab, 'the setup tab opened by itself at install');
  await prepare(sw);
  const portal = context.pages().find((p) => !/setup\.html/.test(p.url())) || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(origin + '/bayaran.html');
  await portal.bringToFront();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')));

  // ---- S18: popup ----
  const pop = await context.newPage();
  await pop.addInitScript(() => { chrome.tabs.query = async () => [{ url: 'https://www.hasil.gov.my/en' }]; }); // as if opened from a .gov.my tab
  await pop.goto(url('popup.html'));
  await pop.setViewportSize({ width: 320, height: 420 });
  const w = await pop.evaluate(() => document.body.offsetWidth);
  check(w === 320 && await pop.locator('#unsupported').isHidden(), `S18: the popup is 320 px wide and shows no warning on a .gov.my tab (${w} px)`);
  check((await pop.locator('select').count()) === 3 && (await pop.locator('input').count()) === 0, 'S18: the popup holds three selects (Voice, Reply language, Voice speed) and no other inputs');
  check(!!(await until(async () => (await pop.inputValue('#voice')) === 'on' && (await pop.inputValue('#replyLang')) === 'en' && (await pop.inputValue('#voiceSpeed')) === 'fast', 5000)), 'S18: defaults are Voice on, Reply language English, Voice speed Fast (the popup fills them from storage after load)');
  const smallText = await pop.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((f) => f < 16));
  check(smallText.length === 0, 'S18: no popup text is smaller than 16 px');
  check((await pop.locator('#shortcuts li').allInnerTexts()).join('|') === 'Press Alt + T: Talk|Hold Alt + T: More options', 'S18: the shortcut lines are built from chrome.commands: "Press Alt + T: Talk" and "Hold Alt + T: More options"');
  const sync = (k) => sw.evaluate((x) => chrome.storage.sync.get(x), k);
  const dockShown = async () => (await overlay(portal)).dock.shown;
  check(await dockShown(), 'the dock is on the page');
  // The popup has no side button switch now. buddyOn still shows and hides the dock on the open page (content.js).
  await setLocal({ buddyOn: false });
  check(!!(await until(async () => !(await dockShown()), 2500)), 'buddyOn=false hides the dock on the open page at once, with no reload');
  await setLocal({ buddyOn: true });
  check(!!(await until(async () => dockShown(), 2500)), 'buddyOn=true brings it back');
  await pop.selectOption('#voice', 'on');
  check((await local('voiceOn')).voiceOn === true, 'S18: Voice on is stored in chrome.storage.local (voiceOn=true)');
  await pop.selectOption('#replyLang', 'zh');
  await pop.selectOption('#voiceSpeed', 'slow');
  const s1 = await sync(['replyLang']);
  const l1 = await local(['voiceSpeed']);
  check(s1.replyLang === 'zh' && l1.voiceSpeed === 'slow', `S18: Reply language is stored in chrome.storage.sync (replyLang=zh) and Voice speed in local (voiceSpeed=slow: ${JSON.stringify(s1)} ${JSON.stringify(l1)})`);
  await pop.click('#settings');
  check(!!(await until(() => context.pages().some((p) => /options\.html$/.test(p.url())), 3000)), 'S18: the gear opens the settings page');

  // ---- S18 (QA item 18): the Voice, Reply language and Voice speed choices survive closing the popup and reloading the page ----
  await pop.selectOption('#voice', 'off');
  await pop.close();
  const pop3 = await context.newPage();
  await pop3.addInitScript(() => { chrome.tabs.query = async () => [{ url: 'https://www.hasil.gov.my/en' }]; });
  await setLocal({ captionsOn: true }); // captions have no switch in the popup now; set here for the reply check below
  await pop3.goto(url('popup.html'));
  await pop3.locator('#voice').waitFor();
  const sw3 = async () => [await pop3.inputValue('#voice'), await pop3.inputValue('#replyLang'), await pop3.inputValue('#voiceSpeed')].join(',');
  check((await until(async () => ((await sw3()) === 'off,zh,slow' ? true : null), 2000)) === true, `S18: a reopened popup shows Voice off, Reply zh, Voice speed slow (${await sw3()})`);
  await portal.reload();
  await portal.bringToFront();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')));
  await sleep(700);
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:Short line.] The longer spoken sentence.'] });
  await askTyped(portal, sw, origin, 'persist?');
  const o1 = await waitOverlay(portal, (x) => x.bubble?.kind === 'text', 8000);
  check(o1?.bubble.text === 'The longer spoken sentence.', `S18: after the reload, voice off and captions on still show the spoken text in the bubble (${o1?.bubble?.text})`);
  await portal.keyboard.press('Escape');
  await pop3.selectOption('#voice', 'on');
  await pop3.selectOption('#replyLang', 'en');
  await pop3.selectOption('#voiceSpeed', 'fast');
  await pop3.close();
  await setLocal({ captionsOn: false });
  const back = await local(['voiceOn', 'captionsOn']);
  const back2 = await sync(['replyLang']);
  check(back.voiceOn === true && back.captionsOn === false && back2.replyLang === 'en' && (await local('voiceSpeed')).voiceSpeed === 'fast', 'S18: the choices go back to the defaults (voice on, Reply English, Voice speed Fast)');

  // ---- S19: a page the extension does not cover ----
  const pop2 = await context.newPage();
  await pop2.goto(url('popup.html'));
  check(await pop2.locator('#unsupported').isVisible() && /\.gov\.my/.test(await pop2.locator('#unsupported').innerText()), 'S19: on any other page the popup says Tuntun works on .gov.my sites');
  const other = await context.newPage();
  await other.goto(`http://localhost:${new URL(origin).port}/index.html`);
  const badge = await sw.evaluate(async () => {
    const t = (await chrome.tabs.query({})).find((x) => !x.url); // the extension may not read this tab's url: it is not a covered host
    await self.tt.onCommand('tuntun-ask', t);
    return { text: await chrome.action.getBadgeText({ tabId: t.id }), tabId: t.id };
  });
  check(badge.text === '?', `S19: Alt+T on an unsupported page sets the badge "?" (${JSON.stringify(badge)})`);
  await sleep(3300);
  check((await sw.evaluate((id) => chrome.action.getBadgeText({ tabId: id }), badge.tabId)) === '', 'S19: and clears it after 3 s');
  await other.close();
  await portal.bringToFront();

  // ---- S01, S02: the dock ----
  await portal.mouse.move(700, 300);
  let o = await overlay(portal);
  check(o.dock.label === 'Ask Tuntun (Alt + T)' && o.visible.join() === 'dockzone', `S01: the dock is labelled "${o.dock.label}" and is the only thing on the page`);
  await portal.hover('.dock');
  o = await waitOverlay(portal, (x) => x.dock.open, 1500);
  check(!!o && o.dock.opts.map((x) => x.text).join() === 'Speak,Type', 'S02: hovering the dock shows Speak and Type, with labels');
  await portal.locator('.dock').click();
  o = await waitOverlay(portal, (x) => x.bubble?.kind === 'listening', 3000);
  check(!!o, 'S02: clicking the dock is Speak: the speaking bar opens');
  await portal.keyboard.press('Escape');
  check((await overlay(portal)).bubble === null, 'Esc stops it');
  await portal.mouse.move(700, 300);
  await portal.locator('.dockopt.type').dispatchEvent('click');
  o = await waitOverlay(portal, (x) => x.bubble?.kind === 'input', 2000);
  check(!!o, 'S02: the Type circle opens the type bar');
  await portal.keyboard.press('Escape');
  await sleep(200);

  // ---- S17: right-click, "Explain with Tuntun" ----
  const dup = await sw.evaluate(() => new Promise((res) => chrome.contextMenus.create({ id: 'tt-explain', title: 'x', contexts: ['selection'] }, () => res(chrome.runtime.lastError?.message || 'created'))));
  check(/duplicate id/i.test(dup), `S17: the "Explain with Tuntun" menu item exists (${dup})`);
  await sw.evaluate(() => chrome.storage.session.clear());
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:The contact person.] This is the officer to call in office hours.'] });
  await prepare(sw);
  await portal.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('contact')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  const tabId = await sw.evaluate(async (o2) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o2))?.id, origin);
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:explain' }, { frameId: 0 }), tabId); // what the menu click sends
  o = await waitOverlay(portal, (x) => x.bubble?.kind === 'thinking', 3000);
  check(!!o, 'S17: the thinking pill shows at the bottom centre while the selection is explained');
  o = await waitOverlay(portal, (x) => x.marks && x.bubble?.text === 'The contact person.', 8000);
  await sleep(450); // the marks close in for 250 ms
  o = await overlay(portal);
  const sel = await portal.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  check(!!o && Math.abs(o.marks.l - (sel.l - 6)) <= 2 && Math.abs(o.marks.r - (sel.r + 6)) <= 2 && Math.abs(o.marks.t - (sel.t - 6)) <= 2 && Math.abs(o.marks.b - (sel.b + 6)) <= 2, 'S17: the corner marks frame the selection (+6 px)');
  check(o && (!o.bubble || !hit(o.bubble, { l: sel.l - 8, t: sel.t - 8, r: sel.r + 8, b: sel.b + 8 })), 'S17: the bubble stays off the selection');
  const asked = JSON.stringify((await local('mockChatLog')).mockChatLog[0]?.at(-1));
  check(/Explain this text/.test(asked) && /Pegawai bertugas: Ahmad bin Ali/.test(asked) && !asked.includes('[redacted]') && !/900101|ahmad@example/.test(asked), 'S17: the selected text is redacted before it is sent (the IC and email are gone, no marker is left)');
  info(`explain question sent: ${asked.slice(0, 200)}`);
  // CR-03 S17: a reply that states a fact but leaves out [SRC:page] still counts as this page when the number is in the selected text.
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:clear', all: true }, { frameId: 0 }), tabId);
  await sw.evaluate(() => chrome.storage.session.clear());
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:Daily limit.] Individuals can pay up to RM5,000 a day.'] });
  await portal.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('limit')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:explain' }, { frameId: 0 }), tabId);
  o = await waitOverlay(portal, (x) => x.marks && x.bubble?.kind === 'text', 8000);
  check(o?.bubble?.text === 'Daily limit.' && !/couldn't find/.test(o.bubble.all), `S17: an explain reply with a fact and no source tag is shown, not "couldn't find" (${o?.bubble?.all})`);
  await portal.keyboard.press('Escape');

  // ---- S20 and S21: "Alt + T" is drawn as keys, like in the S01 hint, in both languages ----
  const keysIn = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(`${s} kbd`)].map((k) => k.textContent).join('+'), sel);
  const bubbleKeys = () => portal.evaluate(() => [...document.getElementById('__tt_overlay').shadowRoot.querySelectorAll('.bubble kbd')].map((k) => k.textContent).join('+'));
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:clear' }, { frameId: 0 }), tabId);
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:error', kind: 'nospeech' }, { frameId: 0 }), tabId);
  await waitOverlay(portal, (x) => /didn't hear/.test(x.bubble?.text || ''), 3000);
  check((await bubbleKeys()) === 'Alt+T', `S20: the no-speech bubble draws the keys as <kbd> (${await bubbleKeys()})`);
  await setLocal({ lang: 'ms' });
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:error', kind: 'nospeech' }, { frameId: 0 }), tabId);
  await waitOverlay(portal, (x) => /tidak dengar/.test(x.bubble?.text || ''), 3000);
  check((await bubbleKeys()) === 'Alt+T', `S20 (Malay): the keys are <kbd> too (${await bubbleKeys()})`);
  await portal.keyboard.press('Escape');
  await setLocal({ lang: 'en' });
  const setup = await context.newPage();
  await setup.goto(url('setup.html'));
  await sleep(300);
  check((await keysIn(setup, '#body')) === 'Alt+T', `S21: the setup text draws the keys as <kbd> (${await keysIn(setup, '#body')})`);
  if (await setup.locator('#allow').isVisible()) await setup.click('#allow'); // already granted when the fake-ui flag allowed it before
  await setup.locator('#ready').waitFor({ state: 'visible', timeout: 8000 });
  check((await keysIn(setup, '#ready')) === 'Alt+T' && /press Alt \+ T, or use the Tuntun tab on the left edge\.$/.test(await setup.locator('#ready').innerText()), `S21: the ready line draws the keys as <kbd> (${await keysIn(setup, '#ready')})`);
  check(/Lora/.test(await setup.locator('#ready').evaluate((e) => getComputedStyle(e).fontFamily)), 'm7: the ready line is in the body font (Lora)');
  const denied = await setup.evaluate(() => { const p = document.querySelector('[data-i18n=setupDeniedSteps]'); return { icon: !!p.querySelector('svg'), text: p.textContent }; });
  check(denied.icon && !/[\u{1F512}\u{1F6E1}]|\[tune\]/u.test(denied.text), `M5: the denied steps show the tune icon as an SVG, no padlock emoji and no raw marker (${denied.text.slice(0, 40)})`);
  await setLocal({ lang: 'ms' });
  await sleep(300);
  check((await keysIn(setup, '#ready')) === 'Alt+T' && /Sudah sedia/.test(await setup.locator('#ready').innerText()), 'S21 (Malay): the ready line is Malay and still draws <kbd>');
  await setLocal({ lang: 'en' });
  await setup.close();
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  server.close();
}
done();

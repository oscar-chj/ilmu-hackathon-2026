// UI test (C5): manifest without a side panel, install tab, toolbar popup, unsupported pages, floating button,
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
  check((await pop.locator('#voice').isChecked()) && !(await pop.locator('#captions').isChecked()) && (await pop.locator('#buddy').isChecked()) && (await pop.getAttribute('#lang-en', 'aria-pressed')) === 'true', 'S18: defaults are English, voice on, captions off, buddy on');
  const smallText = await pop.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((f) => f < 16));
  check(smallText.length === 0, 'S18: no popup text is smaller than 16 px');
  const buddyOpacity = async () => (await overlay(portal)).buddy.opacity;
  check((await buddyOpacity()) > 0.9, 'the buddy is on the page');
  await pop.click('.toggle:has(#buddy)');
  check((await local('buddyOn')).buddyOn === false && await pop.locator('#buddy-state').innerText() === 'Off', 'S18: the Buddy switch is stored (buddyOn=false) and reads "Off"');
  check(!!(await until(async () => (await buddyOpacity()) < 0.02, 2500)), 'buddy off applies to the open page at once, with no reload');
  await pop.click('.toggle:has(#buddy)');
  check(!!(await until(async () => (await buddyOpacity()) > 0.9, 2500)), 'buddy on brings it back');
  await pop.click('.toggle:has(#voice)');
  await pop.click('.toggle:has(#captions)');
  const st = await local(['voiceOn', 'captionsOn']);
  check(st.voiceOn === false && st.captionsOn === true && await pop.locator('#voice-state').innerText() === 'Off' && await pop.locator('#captions-state').innerText() === 'On', 'S18: Voice and Captions switches are stored (voiceOn=false, captionsOn=true)');
  await setLocal({ voiceOn: true, captionsOn: false });
  await pop.click('#lang-ms');
  check((await local('lang')).lang === 'ms', 'S18: the language control stores lang=ms');
  await pop.click('#lang-en');

  // ---- S18 (QA item 18): the Voice, Captions and Buddy switches survive closing the popup and reloading the page ----
  await pop.click('.toggle:has(#voice)'); // voice on -> off
  await pop.click('.toggle:has(#captions)'); // captions off -> on
  await pop.click('.toggle:has(#buddy)'); // buddy on -> off
  await pop.close();
  const pop3 = await context.newPage();
  await pop3.addInitScript(() => { chrome.tabs.query = async () => [{ url: 'https://www.hasil.gov.my/en' }]; });
  await pop3.goto(url('popup.html'));
  await pop3.locator('#voice-state').waitFor();
  const sw3 = async () => [await pop3.locator('#voice').isChecked(), await pop3.locator('#captions').isChecked(), await pop3.locator('#buddy').isChecked(), await pop3.locator('#voice-state').innerText(), await pop3.locator('#captions-state').innerText(), await pop3.locator('#buddy-state').innerText()].join(',');
  check((await until(async () => ((await sw3()) === 'false,true,false,Off,On,Off' ? true : null), 2000)) === true, `S18: a reopened popup shows Voice off, Captions on, Buddy off (${await sw3()})`);
  await portal.reload();
  await portal.bringToFront();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')));
  await sleep(700);
  check((await overlay(portal)).buddy.opacity < 0.02, 'S18: after a page reload the idle buddy is still off');
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:Short line.] The longer spoken sentence.'] });
  await askTyped(portal, sw, origin, 'persist?');
  const o1 = await waitOverlay(portal, (x) => x.bubble?.kind === 'text', 8000);
  check(o1?.bubble.text === 'The longer spoken sentence.', `S18: after the reload, voice off and captions on still show the spoken text in the bubble (${o1?.bubble?.text})`);
  await portal.keyboard.press('Escape');
  await pop3.click('.toggle:has(#voice)');
  await pop3.click('.toggle:has(#captions)');
  await pop3.click('.toggle:has(#buddy)');
  await pop3.close();
  const back = await local(['voiceOn', 'captionsOn', 'buddyOn']);
  check(back.voiceOn === true && back.captionsOn === false && back.buddyOn === true, 'S18: the switches go back to the defaults (voice on, captions off, buddy on)');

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

  // ---- S16: floating button ----
  await portal.hover('.fab');
  const tip = await portal.evaluate(() => { const t = document.getElementById('__tt_overlay').shadowRoot.querySelector('.tip'); return { shown: getComputedStyle(t).display !== 'none', text: t.textContent, size: parseFloat(getComputedStyle(t).fontSize) }; });
  check(tip.shown && tip.text === 'Ask Tuntun (Alt + T)' && tip.size >= 16, `S16: hovering the button shows the tooltip "${tip.text}"`);
  const buddyOp = async () => (await overlay(portal)).buddy.opacity;
  check(!!(await until(async () => ((await buddyOp()) < 0.02 ? true : null), 600)), 'S16: while the pointer is on the floating button the buddy fades out (so two arrowheads never overlap)');
  await portal.mouse.move(700, 300);
  check(!!(await until(async () => ((await buddyOp()) > 0.98 ? true : null), 1200)), 'S16: and it fades back in when the pointer leaves');
  await portal.hover('.fab');
  await portal.locator('.fab').click();
  let o = await waitOverlay(portal, (x) => x.bubble?.kind === 'listening', 3000);
  check(!!o, 'S16: clicking the button is the same as Alt+T: the buddy starts listening');
  await portal.keyboard.press('Escape');
  check((await overlay(portal)).bubble === null, 'Esc stops it');

  // ---- S17: right-click, "Explain with Tuntun" ----
  const dup = await sw.evaluate(() => new Promise((res) => chrome.contextMenus.create({ id: 'tt-explain', title: 'x', contexts: ['selection'] }, () => res(chrome.runtime.lastError?.message || 'created'))));
  check(/duplicate id/i.test(dup), `S17: the "Explain with Tuntun" menu item exists (${dup})`);
  await sw.evaluate(() => chrome.storage.session.clear());
  await setLocal({ mockIndex: 0, mockChatLog: [], mockScript: ['[SHOW:The contact person.] This is the officer to call in office hours.'] });
  await prepare(sw);
  await portal.evaluate(() => { const r = document.createRange(); r.selectNodeContents(document.getElementById('contact')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); });
  const tabId = await sw.evaluate(async (o2) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o2))?.id, origin);
  await sw.evaluate((id) => chrome.tabs.sendMessage(id, { type: 'tt:explain' }, { frameId: 0 }), tabId); // what the menu click sends
  o = await waitOverlay(portal, (x) => x.bubble?.kind === 'looking', 3000);
  check(!!o && /Looking at the page/.test(o.bubble.all), 'S17: the buddy goes to the selection and shows "Looking at the page"');
  o = await waitOverlay(portal, (x) => x.ring && x.bubble?.text === 'The contact person.', 8000);
  await sleep(450); // the ring scales in for 300 ms
  o = await overlay(portal);
  const sel = await portal.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
  check(!!o && Math.abs(o.ring.l - (sel.l - 6)) <= 2 && Math.abs(o.ring.r - (sel.r + 6)) <= 2 && Math.abs(o.ring.t - (sel.t - 6)) <= 2 && Math.abs(o.ring.b - (sel.b + 6)) <= 2, 'S17: the ring wraps the selection (+6 px)');
  check(o && !hit(o.bubble, { l: sel.l - 8, t: sel.t - 8, r: sel.r + 8, b: sel.b + 8 }), 'S17: the bubble stays off the selection');
  const asked = JSON.stringify((await local('mockChatLog')).mockChatLog[0]?.at(-1));
  check(/Explain this text/.test(asked) && /Pegawai bertugas: Ahmad bin Ali/.test(asked) && asked.includes('[redacted]') && !/900101|345 6789|ahmad@example/.test(asked), 'S17: the selected text is redacted before it is sent (the IC, phone and email are gone)');
  info(`explain question sent: ${asked.slice(0, 200)}`);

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
  check((await keysIn(setup, '#ready')) === 'Alt+T' && /press Alt \+ T\.$/.test(await setup.locator('#ready').innerText()), `S21: the ready line draws the keys as <kbd> (${await keysIn(setup, '#ready')})`);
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

// Settings link test: the TTS voice sits under Advanced (closed by default) and still saves; a 401 access-code error bubble has an
// "Open settings" button that asks the service worker to open the options page. Mock ILMU answers every chat with 401.
// Run from tuntun/: node tests/settings-link.test.mjs
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { reporter, until } from './_harness/util.mjs';
import { prepare, overlay, waitOverlay, askTyped } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));

const mock = http.createServer((req, res) => {
  res.writeHead(401, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { message: "Access code missing or wrong. Add it in Tuntun's options." } }));
});
await new Promise((r) => mock.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${mock.address().port}/v1`;

const { server, origin } = await serveDir(fixDir);
const { context, sw, extensionId } = await launchWithExtension(extDir);
const ext = (p) => `chrome-extension://${extensionId}/${p}`;
const optionsTabs = () => context.pages().filter((p) => /options\.html$/.test(p.url())).length;

try {
  // ---- options page: the voice field is under Advanced, and Advanced is closed ----
  const opts = await context.newPage();
  await opts.goto(ext('options.html'));
  await opts.evaluate(() => chrome.storage.local.get({})); // the page fills its fields from storage after load: wait for that read first
  check(await opts.locator('details#advanced').evaluate((d) => !d.open), 'options: Advanced is closed by default');
  check((await opts.locator('details#advanced #voice').count()) === 1 && (await opts.locator('.prefs #voice').count()) === 0, 'options: the TTS voice field is inside Advanced, not in the main preferences');
  check((await opts.locator('details#advanced label[for=voice]').textContent()) === 'TTS voice', 'options: the TTS voice label is in English under Advanced');
  await opts.click('summary');
  await opts.fill('#voice', 'test-voice-id');
  await opts.click('#save');
  const saved = await until(async () => (await sw.evaluate(() => chrome.storage.local.get({ voice: '' }))).voice === 'test-voice-id');
  check(!!saved, 'options: the TTS voice still saves with Save (voice = test-voice-id)');
  await opts.reload();
  await opts.evaluate(() => chrome.storage.local.get({})); // wait for the page's storage read after the reload
  check((await opts.locator('#voice').inputValue()) === 'test-voice-id', 'options: the TTS voice loads back after a reload');
  await opts.close();

  // ---- 401 on the page: the access-code error bubble has an "Open settings" button ----
  await prepare(sw, { provider: 'openai-compatible', baseUrl: BASE, accessCode: '' });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(origin + '/bayaran.html');
  await page.bringToFront();
  await until(() => page.evaluate(() => !!document.getElementById('__tt_overlay')));
  await askTyped(page, sw, origin, 'what is the fee?');
  const o = await waitOverlay(page, (x) => x.bubble?.err, 12000);
  check(!!o && /Add your access code/.test(o.bubble.text), `401: the error bubble shows the access-code message (${JSON.stringify(o?.bubble?.text)})`);
  check(!!o && o.bubble.buttons.length === 1 && o.bubble.buttons[0] === 'Open settings', `401: the bubble shows one button, "Open settings" (${JSON.stringify(o?.bubble?.buttons)})`);

  const inRoot = await page.evaluate(() => {
    const host = document.getElementById('__tt_overlay');
    const btn = host.shadowRoot.querySelector('.bubble .btn');
    return { inShadow: btn.getRootNode() === host.shadowRoot, type: btn.tagName, disabled: btn.disabled, tabIndex: btn.tabIndex };
  });
  check(inRoot.inShadow && inRoot.type === 'BUTTON' && !inRoot.disabled && inRoot.tabIndex >= 0, '401: the button is a real <button> inside the overlay shadow root, not disabled, in the tab order');

  // Keyboard: focus the button and press Enter; the options page opens.
  const before = optionsTabs();
  const focused = await page.evaluate(() => {
    const sr = document.getElementById('__tt_overlay').shadowRoot;
    const btn = sr.querySelector('.bubble .btn');
    btn.focus();
    return sr.activeElement === btn;
  });
  check(focused, '401: the button takes keyboard focus');
  await page.keyboard.press('Enter');
  check(!!(await until(() => optionsTabs() > before, 6000)), '401: Enter on the focused button opens the options page');

  // Mouse: a second 401 and a click on the button also open the options page. Chrome reuses an open options tab, so close the first one.
  for (const p of context.pages().filter((q) => /options\.html$/.test(q.url()))) await p.close();
  await page.bringToFront();
  await askTyped(page, sw, origin, 'and the deadline?');
  await waitOverlay(page, (x) => x.bubble?.err, 12000);
  const before2 = optionsTabs();
  await page.locator('.bubble .btn').dispatchEvent('click');
  check(!!(await until(() => optionsTabs() > before2, 6000)), '401: clicking the button opens the options page');
  info(`options tabs opened: ${optionsTabs()}`);
} finally {
  await context.close();
  server.close();
  mock.close();
}
done();

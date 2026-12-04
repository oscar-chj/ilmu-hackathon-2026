// Check connection test: the popup and the options page call GET /models through a mock proxy. Run from tuntun/: node tests/check-connection.test.mjs
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { reporter, until } from './_harness/util.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));

// Mock proxy. The access code decides the answer, as the real proxy does. 'slow' waits, so the disabled button can be seen.
const seen = [];
const server = http.createServer((req, res) => {
  const code = req.headers['x-tuntun-code'] || '';
  seen.push({ path: req.url, code, install: req.headers['x-tuntun-install'] || '' });
  const send = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.url !== '/v1/models') return send(404, { error: { message: 'Not found' } });
  if (code === 'slow') return setTimeout(() => send(200, { data: [{ id: 'ilmu-glm-5.3-flash' }] }), 800);
  if (code === 'plain') return send(200, { data: [{ id: 'other-model' }] });
  if (code === 'busy') return send(429, { error: { message: 'Rate limit exceeded, try again in a minute' } });
  if (code !== 'good') return send(401, { error: { message: "Access code missing or wrong. Add it in Tuntun's options." } });
  send(200, { data: [{ id: 'ilmu-glm-5.3-flash' }, { id: 'ilmu-tts-v2.1' }] });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/v1`;

const { context, sw, extensionId } = await launchWithExtension(extDir);
const ext = (p) => `chrome-extension://${extensionId}/${p}`;
const setCfg = (accessCode, baseUrl = BASE) => sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'openai-compatible', baseUrl, accessCode, apiKey: '' });
// Waits until the status line shows the answer of this check: not "Checking...", and not the text from the previous check (prev).
const waitStatus = async (page, prev = '') => {
  await page.waitForFunction((p) => { const t = document.getElementById('conn').textContent; return t && !/^Checking/.test(t) && t !== p; }, prev);
  return page.locator('#conn').innerText();
};

try {
  // ---- options page: the access code is the first field; Save runs Check connection; Advanced is closed ----
  await setCfg('', BASE);
  const opts = await context.newPage();
  await opts.goto(ext('options.html'));
  check((await opts.locator('input').first().getAttribute('id')) === 'accessCode', 'options: the access code is the first input on the page');
  check(await opts.locator('details').evaluate((d) => !d.open), 'options: Advanced is closed by default');
  check((await opts.locator('#needCode').isVisible()) && /^Add your access code to start\.$/.test(await opts.locator('#needCode').innerText()), 'options: with no code saved, the "Add your access code to start." prompt shows');
  await opts.fill('#accessCode', 'good');
  await opts.click('#save');
  const saveOk = await waitStatus(opts);
  check(/^Connected to ILMU, chat model ilmu-glm-5\.3-flash/.test(saveOk) && seen.at(-1).code === 'good', `options: Save saves the typed code, then runs Check connection: "${saveOk}"`);
  check(await opts.locator('#needCode').isHidden(), 'options: the prompt is gone once a code is saved');
  await opts.fill('#accessCode', 'wrong');
  await opts.click('#check');
  const optAuth = await waitStatus(opts, saveOk);
  check(optAuth === 'Access code missing or wrong.', `options: Check connection with a wrong code: "${optAuth}"`);

  // Advanced still works and still saves: its fields are in the DOM and go out with Save.
  await opts.click('summary');
  await opts.fill('#chatModel', 'typed-model');
  await opts.fill('#accessCode', 'good');
  await opts.click('#save');
  check(await until(async () => (await sw.evaluate(() => chrome.storage.local.get({ chatModel: '' }))).chatModel === 'typed-model'), 'options: a field under Advanced (chat model) still saves with Save');
  await opts.close();

  // ---- setup tab: one button opens the settings page; once a code is saved it says so ----
  await setCfg('');
  const setup = await context.newPage();
  await setup.goto(ext('setup.html'));
  check((await setup.locator('#openSettings').isVisible()) && (await setup.locator('#codeDone').isHidden()), 'setup: with no code saved, the "Add access code" button shows');
  await setup.click('#openSettings');
  check(!!(await until(() => context.pages().some((p) => /options\.html$/.test(p.url())))), 'setup: "Add access code" opens the settings page');
  await setCfg('good', BASE);
  await setup.reload();
  check((await setup.locator('#openSettings').isHidden()) && (await setup.locator('#codeDone').innerText()) === 'Access code added', 'setup: with a code saved, the button is replaced by "Access code added"');
  info(`checked ${seen.length} requests to the mock proxy`);
} finally {
  await context.close();
  server.close();
}
done();

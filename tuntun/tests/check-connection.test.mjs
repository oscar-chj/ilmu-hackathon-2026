// Check connection test: the popup and the options page call GET /models through a mock proxy. Run from tuntun/: node tests/check-connection.test.mjs
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));

// Mock proxy. The access code decides the answer, as the real proxy does. 'slow' waits, so the disabled button can be seen.
const seen = [];
const server = http.createServer((req, res) => {
  const code = req.headers['x-tuntun-code'] || '';
  seen.push({ path: req.url, code, install: req.headers['x-tuntun-install'] || '' });
  const send = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.url !== '/v1/models') return send(404, { error: { message: 'Not found' } });
  if (code === 'slow') return setTimeout(() => send(200, { data: [{ id: 'ilmu-v3.1' }] }), 800);
  if (code === 'plain') return send(200, { data: [{ id: 'other-model' }] });
  if (code === 'busy') return send(429, { error: { message: 'Rate limit exceeded, try again in a minute' } });
  if (code !== 'good') return send(401, { error: { message: "Access code missing or wrong. Add it in Tuntun's options." } });
  send(200, { data: [{ id: 'ilmu-v3.1' }, { id: 'ilmu-tts-v2.1' }] });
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
  // ---- popup ----
  await setCfg('slow');
  const popup = await context.newPage();
  await popup.goto(ext('popup.html'));
  await popup.click('#connCheck');
  const busyNow = await popup.locator('#connCheck').isDisabled();
  const ok200 = await waitStatus(popup);
  check(busyNow && !(await popup.locator('#connCheck').isDisabled()), 'popup: the button is disabled while the check runs, and enabled after');
  check(/^Connected to ILMU, chat model ilmu-v3\.1 \(\d+ ms\)\.$/.test(ok200) && (await popup.locator('#conn a').count()) === 0, `popup, 200: "${ok200}"`);
  const sent = seen.at(-1);
  check(sent.code === 'slow' && /^[0-9a-f-]{36}$/.test(sent.install) && sent.path === '/v1/models', 'popup check sends the saved access code and an install id to GET /v1/models');

  await setCfg('wrong');
  await popup.reload();
  await popup.click('#connCheck');
  const ok401 = await waitStatus(popup);
  const link = popup.locator('#conn a');
  check(ok401.startsWith('Access code missing or wrong.') && (await link.count()) === 1 && (await link.innerText()) === 'Open settings', `popup, 401: "${ok401}" with a link to options`);

  await setCfg('busy');
  await popup.reload();
  await popup.click('#connCheck');
  check((await waitStatus(popup)).startsWith('Busy right now.'), 'popup, 429: busy message');

  await setCfg('plain');
  await popup.reload();
  await popup.click('#connCheck');
  check(/^Connected to ILMU \(\d+ ms\)\.$/.test(await waitStatus(popup)), 'popup, 200 without the pinned chat model: no model name in the line');

  await setCfg('good', 'http://127.0.0.1:1/v1');
  await popup.reload();
  await popup.click('#connCheck');
  check((await waitStatus(popup)).startsWith("Can't reach the Tuntun proxy."), 'popup, network error: "can\'t reach the proxy"');

  // ---- options page: the typed code is saved, then sent ----
  const opts = await context.newPage();
  await opts.goto(ext('options.html'));
  await opts.fill('#baseUrl', BASE);
  await opts.fill('#accessCode', 'good');
  await opts.click('#check');
  const optOk = await waitStatus(opts);
  check(/^Connected to ILMU, chat model ilmu-v3\.1/.test(optOk) && seen.at(-1).code === 'good', `options, 200 with the typed code saved and sent: "${optOk}"`);
  await opts.fill('#accessCode', 'wrong');
  await opts.click('#check');
  const optAuth = await waitStatus(opts, optOk);
  check(optAuth === 'Access code missing or wrong.', `options, 401: "${optAuth}"`);

  // ---- setup page: the first-run tab has the access code box, and it saves the code ----
  const setup = await context.newPage();
  await setup.goto(ext('setup.html'));
  await setup.fill('#accessCode', 'good');
  await setup.click('#codeSave');
  const saved = await sw.evaluate(() => chrome.storage.local.get({ accessCode: '' }));
  check(saved.accessCode === 'good' && (await setup.locator('#codeMsg').innerText()) === 'Saved. Tuntun uses this code from now on.', 'setup page: the access code box saves the code and says so');
  await setup.reload();
  check((await setup.locator('#accessCode').inputValue()) === 'good', 'setup page: the saved code is filled in on the next visit');
  info(`checked ${seen.length} requests to the mock proxy`);
} finally {
  await context.close();
  server.close();
}
done();

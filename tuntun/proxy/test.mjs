// Proxy test: runs the Worker locally with `wrangler dev` in front of a mock ILMU, then drives P6 through it.
// No real ILMU key is needed. Run from proxy/: node test.mjs
import http from 'node:http';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from '../tests/_harness/launch.mjs';
import { prepare, askTyped, until } from '../tests/_harness/onpage.mjs';

const SECRET = 'test-secret-not-real';
const PORT = 8799; // not 8787, so a running `npm run dev` does not clash
const PROXY = `http://127.0.0.1:${PORT}/v1`;
const CODE = 'judge-test-a'; // two codes, to check the comma split; the second one is CODE_B
const CODE_B = 'judge-test-b';
const CODE_WRONG = 'judge-test-x';
const INSTALL = crypto.randomUUID(); // fresh per run: a fixed id kept hitting the 30/min limit left over from the previous run
let failures = 0;
const check = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) failures++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- mock ILMU: checks the key, records what it was sent ----
const seen = [];
const wav = Buffer.alloc(44 + 800); wav.write('RIFF', 0); wav.write('WAVE', 8);
const upstream = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const rec = { method: req.method, path: req.url, auth: req.headers.authorization, type: req.headers['content-type'] || '', body };
  seen.push(rec);
  if (rec.auth !== `Bearer ${SECRET}`) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"error":"bad key"}'); }
  if (req.url === '/v1/models') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'chat-a' }, { id: 'tts-a' }] })); }
  if (req.url === '/v1/chat/completions') {
    const j = JSON.parse(body);
    rec.model = j.model; rec.stream = j.stream;
    // Like a real model, answer from the page map the extension sent (never from the page itself).
    const last = j.messages.at(-1).content;
    const id = last.split('\n').find((l) => / link "Perkhidmatan e-Filing"/.test(l))?.split(' ')[0];
    const content = id ? `Tekan menu ini dahulu. [POINT:${id}] [DONE]` : 'Saya tidak nampak menu itu. [DONE]';
    if (j.stream) { // two SSE events 400 ms apart, to prove the proxy does not buffer; the extension reads the reply from them
      const cut = Math.ceil(content.length / 2), ev = (s) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`;
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write(`: open\n\n${ev(content.slice(0, cut))}`);
      return setTimeout(() => res.end(`${ev(content.slice(cut))}data: [DONE]\n\n`), 400);
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }));
  }
  if (req.url === '/v1/audio/speech') {
    rec.json = JSON.parse(body);
    if (rec.json.stream) { res.writeHead(200, { 'content-type': 'audio/pcm' }); res.write(Buffer.alloc(9601)); return setTimeout(() => res.end(Buffer.alloc(9599)), 100); } // 0.2 s of silence in two chunks, split mid-sample
    res.writeHead(200, { 'content-type': 'audio/wav' }); return res.end(wav);
  }
  if (req.url === '/v1/audio/transcriptions') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"text":"mana borang BE"}'); }
  res.writeHead(404); res.end();
});
await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
const UP = `http://127.0.0.1:${upstream.address().port}/v1`;

// ---- start the Worker ----
const proxyDir = fileURLToPath(new URL('.', import.meta.url));
const vars = { ILMU_BASE_URL: UP, ILMU_API_KEY: SECRET, CHAT_MODEL: 'chat-pinned', TTS_MODEL: 'tts-pinned', TTS_VOICE: 'voice-pinned', STT_MODEL: 'stt-pinned', MAX_BODY_BYTES: '200000', JUDGE_CODES: `${CODE},${CODE_B}` };
// Starts `wrangler dev` on a port with the given vars. Returns a stop() and the log so far.
function startWorker(port, v) {
  const cmd = ['npx', 'wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(port), ...Object.entries(v).map(([k, x]) => `--var ${k}:${x}`)].join(' ');
  const p = spawn(cmd, { cwd: proxyDir, shell: true, stdio: ['ignore', 'pipe', 'pipe'] }); // values are test constants with no spaces
  const out = { log: '' };
  p.stdout.on('data', (d) => (out.log += d)); p.stderr.on('data', (d) => (out.log += d));
  out.stop = () => { try { execSync(`taskkill /pid ${p.pid} /T /F`, { stdio: 'ignore' }); } catch { p.kill(); } };
  return out;
}
const wr = startWorker(PORT, vars);
const stop = () => wr.stop();
const waitUp = async (port) => { for (let i = 0; i < 120; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).status === 404) return true; } catch { await sleep(500); } } return false; };

const call = (path, init = {}) => fetch(PROXY + path, { ...init, headers: { 'x-tuntun-install': INSTALL, 'x-tuntun-code': CODE, ...(init.headers || {}) } });
try {
  let up = await waitUp(PORT);
  check(up, 'wrangler dev is serving the Worker');
  if (!up) throw new Error('wrangler did not start:\n' + wr.log.slice(-2000));

  // ---- judge access code (JUDGE_CODES): every route but OPTIONS needs a listed code ----
  let r = await fetch(PROXY + '/models', { headers: { 'x-tuntun-install': INSTALL } });
  check(r.status === 401 && (await r.json()).error.message === "Access code missing or wrong. Add it in Tuntun's options.", `no access code gives 401 (${r.status})`);
  r = await fetch(PROXY + '/models', { headers: { 'x-tuntun-install': INSTALL, 'x-tuntun-code': CODE_WRONG } });
  check(r.status === 401, `a wrong access code gives 401 (${r.status})`);
  r = await fetch(PROXY + '/models', { headers: { 'x-tuntun-install': INSTALL, 'x-tuntun-code': CODE_B } });
  check(r.status === 200, `the second listed code passes (${r.status})`);
  r = await fetch(PROXY + '/chat/completions', { method: 'POST', headers: { 'x-tuntun-install': INSTALL, 'content-type': 'application/json' }, body: '{}' });
  check(r.status === 401, `the code check covers POST routes too (${r.status})`);
  check((await fetch(PROXY + '/nope')).status === 404, 'an unknown route is still 404 without a code (the code check is after the route lookup)');

  // ---- CORS: the extension's chrome-extension origin may read responses; a web page may not ----
  const EXT = 'chrome-extension://nhjkdhojcajogmcpaknbdgpmmnobplln';
  r = await fetch(PROXY + '/chat/completions', { method: 'OPTIONS', headers: { origin: EXT, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type,x-tuntun-install' } });
  check(r.status === 204 && r.headers.get('access-control-allow-origin') === EXT && /POST/.test(r.headers.get('access-control-allow-methods') || '')
    && r.headers.get('access-control-allow-headers') === 'content-type, x-tuntun-install, x-tuntun-code' && r.headers.get('access-control-max-age') === '86400',
  `a preflight from the extension, with no code and no install id, gets 204 with the CORS headers (${r.status})`);
  r = await fetch(PROXY + '/chat/completions', { method: 'OPTIONS', headers: { origin: 'https://example.gov.my' } });
  check(r.status === 204 && !r.headers.get('access-control-allow-origin'), `a preflight from a non-extension origin gets no Allow-Origin (${r.status})`);
  r = await fetch(PROXY + '/models', { headers: { origin: 'https://example.gov.my', 'x-tuntun-install': INSTALL } });
  check(r.status === 401 && !r.headers.get('access-control-allow-origin'), `a 401 for a non-extension origin gets no Allow-Origin (${r.status})`);
  r = await fetch(PROXY + '/models', { headers: { origin: EXT, 'x-tuntun-install': INSTALL } });
  check(r.status === 401 && r.headers.get('access-control-allow-origin') === EXT && r.headers.get('access-control-expose-headers') === 'Server-Timing',
    `a 401 for the extension still carries Allow-Origin and Expose-Headers (${r.status})`);

  // ---- direct checks ----
  r = await call('/models', { headers: { authorization: 'Bearer leaked-client-key' } });
  check(r.status === 200 && (await r.json()).data.length === 2, 'GET /v1/models relayed');
  check(seen.at(-1).auth === `Bearer ${SECRET}`, 'proxy sends its own key upstream and drops the client authorization header');
  r = await fetch(PROXY + '/models', { headers: { 'x-tuntun-code': CODE } });
  check(r.status === 400, `missing install id rejected (${r.status})`);
  r = await call('/nope');
  check(r.status === 404, `unknown route 404 (${r.status})`);
  r = await call('/models', { method: 'POST' });
  check(r.status === 405, `wrong method 405 (${r.status})`);
  r = await call('/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'x', messages: [{ role: 'user', content: 'a'.repeat(300000) }] }) });
  check(r.status === 413, `body over MAX_BODY_BYTES rejected (${r.status})`);
  r = await call('/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'expensive-model', messages: [{ role: 'user', content: 'hai' }] }) });
  check(r.status === 200 && seen.at(-1).model === 'chat-pinned', `chat model pinned by env (upstream got ${seen.at(-1).model})`);
  check(/^upstream;dur=\d+$/.test(r.headers.get('server-timing') || ''), `Server-Timing header on the response (${r.headers.get('server-timing')})`);

  // ---- knowledge pack (C6): static, no upstream call, matched by the agency's registrable domain ----
  const seenBefore = seen.length;
  r = await call('/pack?host=www.hasil.gov.my');
  let pk = await r.json();
  check(r.status === 200 && pk.entries.length >= 3 && pk.entries.every((e) => new URL(e.url).hostname.endsWith('hasil.gov.my') && /^\d{4}-\d{2}-\d{2}$/.test(e.fetchedAt) && e.facts.length > 0),
    `GET /v1/pack?host=www.hasil.gov.my returns only hasil.gov.my entries, each with its URL and fetch date (${pk.entries.length} entries)`);
  check(pk.tasks.some((t) => t.helpUrl.startsWith('https://www.hasil.gov.my/')) && !JSON.stringify(pk).includes('"quotes"') && !JSON.stringify(pk).includes('"raw"'),
    'the pack reply names the help link and leaves out quotes and local file paths');
  r = await call('/pack?host=imigresen-online.imi.gov.my');
  pk = await r.json();
  check(pk.entries.some((e) => e.id === 'imi-myonline-pasport') && pk.entries.some((e) => e.id === 'imi-contact'), 'a sub-domain matches its agency (imigresen-online.imi.gov.my gets the imi.gov.my entries)');
  r = await call('/pack?host=nobody.gov.my');
  check(r.status === 200 && (await r.json()).entries.length === 0, 'a *.gov.my host with no pack entries gets an empty list');
  check((await call('/pack?host=example.com')).status === 400 && (await call('/pack')).status === 400, 'a host outside *.gov.my, or no host, is rejected (400)');
  check((await fetch(`${PROXY}/pack?host=www.hasil.gov.my`, { headers: { 'x-tuntun-code': CODE } })).status === 400, 'the pack route also needs the install id');
  check(seen.length === seenBefore, 'the pack route makes no call to ILMU');

  // ---- logging (L1): one JSON line per request, no body text; streams still pass through ----
  const SECRET_Q = 'zxq-secret-question-' + Date.now();
  r = await call('/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ messages: [{ role: 'user', content: SECRET_Q }] }) });
  await r.text();
  const t0 = Date.now();
  r = await call('/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stream: true, messages: [{ role: 'user', content: 'hai' }] }) });
  const reader = r.body.getReader();
  await reader.read();
  const firstAt = Date.now() - t0;
  while (!(await reader.read()).done);
  const totalAt = Date.now() - t0;
  check(totalAt - firstAt >= 250, `streamed reply is relayed chunk by chunk (first chunk at ${firstAt} ms, end at ${totalAt} ms)`);
  await sleep(500);
  const lines = wr.log.split('\n').map((l) => { const i = l.indexOf('{"t":'); try { return i >= 0 ? JSON.parse(l.slice(i)) : null; } catch { return null; } }).filter(Boolean);
  const chatLines = lines.filter((l) => l.route === '/v1/chat/completions' && l.status === 200);
  const fields = ['t', 'route', 'status', 'upstream_ms', 'total_ms', 'req_bytes', 'res_bytes', 'stream'];
  check(chatLines.length >= 3 && chatLines.every((l) => fields.every((f) => f in l)), `each request logs ${fields.join(', ')} (${chatLines.length} chat lines)`);
  const streamed = chatLines.find((l) => l.stream === true);
  check(!!streamed && streamed.total_ms - streamed.upstream_ms >= 250 && streamed.res_bytes > 0, `the streamed request's total_ms covers the whole body (${JSON.stringify(streamed)})`);
  check(chatLines.some((l) => l.stream === false && l.req_bytes > 0 && l.res_bytes > 0 && l.upstream_ms >= 0), 'a plain request logs byte counts and upstream_ms');
  check(!wr.log.includes(SECRET_Q) && !wr.log.includes(INSTALL) && !wr.log.includes('hai"'), 'log output holds no question text and no install id');
  const form = new FormData();
  form.append('file', new Blob([Buffer.alloc(2000)], { type: 'audio/webm' }), 'speech.webm');
  form.append('model', 'client-choice'); form.append('language', 'ms');
  r = await call('/audio/transcriptions', { method: 'POST', body: form });
  const stt = seen.at(-1);
  check(r.status === 200 && (await r.json()).text === 'mana borang BE', 'STT multipart relayed');
  check(/multipart\/form-data; boundary=/.test(stt.type) && stt.body.includes('stt-pinned') && !stt.body.includes('client-choice') && stt.body.length > 2000,
    'STT upstream got multipart with the audio and the pinned model');

  // ---- end to end: P6 extension -> proxy -> mock ILMU ----
  const extDir = fileURLToPath(new URL('../extension', import.meta.url));
  const fixDir = fileURLToPath(new URL('../tests/fixtures', import.meta.url));
  const { server, origin } = await serveDir(fixDir);
  const { context, sw } = await launchWithExtension(extDir);
  try {
    await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'openai-compatible', baseUrl: PROXY, accessCode: CODE, apiKey: '', chatModel: '', ttsModel: '', voice: '' });
    await prepare(sw, { provider: 'openai-compatible', baseUrl: PROXY, accessCode: CODE });
    const portal = context.pages()[0] || (await context.newPage());
    await portal.goto(origin + '/index.html');
    await portal.bringToFront();
    await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')));
    const before = seen.length;
    await askTyped(portal, sw, origin, 'Macam mana nak isi borang BE?'); // the dock's Type circle, Enter
    let diff = null;
    for (let i = 0; i < 80 && (diff == null || diff > 4); i++) {
      await sleep(100);
      diff = await portal.evaluate(() => {
        const ring = document.getElementById('__tt_overlay')?.shadowRoot?.querySelector('.marks');
        if (!ring || ring.hidden) return null;
        const a = ring.getBoundingClientRect(), b = document.getElementById('efiling').getBoundingClientRect(), p = 6; // the corner marks sit 6 px outside the element
        return Math.max(Math.abs(a.left - (b.left - p)), Math.abs(a.top - (b.top - p)), Math.abs(a.width - (b.width + 2 * p)), Math.abs(a.height - (b.height + 2 * p)));
      });
    }
    const mine = seen.slice(before);
    const chatReq = mine.find((x) => x.path === '/v1/chat/completions');
    check(chatReq && chatReq.auth === `Bearer ${SECRET}`, 'extension chat went through the proxy, with no key in the extension');
    check(diff != null && diff <= 4, `corner marks on "Perkhidmatan e-Filing" from the proxied reply (diff ${diff} px)`);
    let ttsReq;
    for (let i = 0; i < 50 && !ttsReq; i++) { await sleep(100); ttsReq = seen.slice(before).find((x) => x.path === '/v1/audio/speech'); }
    check(ttsReq && ttsReq.json.model === 'tts-pinned' && ttsReq.json.voice === 'voice-pinned' && /menu/.test(ttsReq.json.input),
      `reply text went to TTS through the proxy with pinned model and voice (${ttsReq && JSON.stringify(ttsReq.json)})`);
    check(chatReq?.stream === true && ttsReq?.json.stream === true && ttsReq.json.response_format === 'pcm', 'the extension streams: chat with stream:true, speech as a PCM stream through the proxy');
    let row;
    for (let i = 0; i < 50 && !((row?.ms.audioPlaying != null || row?.noAudio) && row.ms.ring != null); i++) {
      await sleep(100);
      row = (await sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || [])).at(-1);
    }
    check(row && ['chat', 'speech'].every((k) => Number.isFinite(row.up[k])) && ['release', 'reply', 'replyDone', 'ttsRequest', 'audioPlaying', 'ring'].every((k) => Number.isFinite(row.ms[k])),
      `the extension's latency row has every stage (the mock streams 0.2 s of PCM silence, which plays) and the proxy's Server-Timing for chat and speech (${JSON.stringify(row && { ms: row.ms, up: row.up })})`);
    const id = await sw.evaluate(() => chrome.storage.local.get('installId'));
    check(/^[0-9a-f-]{36}$/.test(id.installId || ''), 'extension made an install id for rate limiting');
  } finally { await context.close(); server.close(); }

  // ---- rate limit (approximate per Cloudflare location; local simulation) ----
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await call('/models')).status);
  check(codes.includes(429), `rate limit returns 429 after ~30 calls/min per install (${codes.filter((c) => c === 429).length} of 40 limited)`);

  // ---- JUDGE_CODES unset: no check, so local `wrangler dev` works without a code ----
  const { JUDGE_CODES: _unset, ...noCodes } = vars;
  const open = startWorker(PORT + 1, noCodes);
  try {
    check(await waitUp(PORT + 1), 'a second wrangler dev started without JUDGE_CODES');
    const ro = await fetch(`http://127.0.0.1:${PORT + 1}/v1/models`, { headers: { 'x-tuntun-install': crypto.randomUUID() } }); // fresh id: local rate-limit state is shared between wrangler runs
    check(ro.status === 200, `with JUDGE_CODES unset, a request with no code passes (${ro.status})`);
  } finally { open.stop(); }
} catch (e) {
  failures++; console.log('FAIL', e.message);
} finally {
  stop(); upstream.close();
}
console.log(failures ? `FAIL (${failures})` : 'PASS');
process.exit(failures ? 1 : 0);


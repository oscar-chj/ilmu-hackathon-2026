// C3 streaming, against a local mock ILMU that streams like the real one (eval/c3-streaming.md): chat as server-sent events cut at
// odd places, speech as raw 48 kHz PCM in chunks that split samples. Drives the real extension: chat with stream:true, the voice
// starting after the first complete sentence, the PCM played by the offscreen document, SHOW arriving in pieces, the fallbacks.
// Run from tuntun/: node tests/stream.test.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchWithExtension } from './_harness/launch.mjs';
import { reporter } from './_harness/util.mjs';
import { prepare, askTyped, overlay, waitOverlay, until, sleep } from './_harness/onpage.mjs';

const { check, info, done } = reporter();
const extDir = fileURLToPath(new URL('../extension', import.meta.url));
const fixDir = fileURLToPath(new URL('./fixtures', import.meta.url));
const RATE = 48000;

// ---- the page server ----
const pages = http.createServer((req, res) => {
  const file = path.join(fixDir, new URL(req.url, 'http://x').pathname);
  if (!file.startsWith(fixDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => pages.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${pages.address().port}`;

// ---- the mock ILMU ----
const chatReqs = [], ttsReqs = [];
let replies = [], chatMs = 60, failTts = false, ttsSec = [1.0, 0.6];
const wavFile = (sec = 0.3, rate = 8000) => {
  const n = Math.round(rate * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin((2 * Math.PI * 440 * i) / rate)), 44 + i * 2);
  return b;
};
const tone = (sec, hz) => {
  const n = Math.round(RATE * sec), b = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * hz * i) / RATE)), i * 2);
  return b;
};
const api = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const url = new URL(req.url, 'http://x');
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString() || '{}') : {};
  if (url.pathname === '/v1/pack') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"tasks":[],"entries":[]}'); }
  if (url.pathname === '/v1/chat/completions') {
    const rec = { at: Date.now(), body, endAt: 0, firstAt: 0 };
    chatReqs.push(rec);
    const reply = replies[chatReqs.length - 1] ?? 'no reply scripted';
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
    const events = `: open\n\n${[...reply].reduce((a, ch, i) => (i % 8 ? (a[a.length - 1] += ch, a) : (a.push(ch), a)), []).map((c) => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`).join('')}data: [DONE]\n\n`;
    // network chunks of 11 bytes: events and tags are cut in the middle
    for (let i = 0; i < events.length; i += 11) {
      res.write(events.slice(i, i + 11));
      if (!rec.firstAt) rec.firstAt = Date.now();
      if ((i / 11) % 3 === 2) await sleep(chatMs);
    }
    rec.endAt = Date.now();
    return res.end();
  }
  if (url.pathname === '/v1/audio/speech') {
    const rec = { at: Date.now(), body, bytes: 0, endAt: 0 };
    ttsReqs.push(rec);
    if (body.stream && failTts) { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"stream failed","code":"tts.streaming_format_unsupported"}}'); }
    if (!body.stream) { rec.mp3 = true; res.writeHead(200, { 'content-type': 'audio/wav' }); return res.end(wavFile()); }
    const pcm = tone(ttsSec[ttsReqs.filter((x) => x.body.stream).length - 1] ?? 0.5, 300 + 100 * ttsReqs.length);
    res.writeHead(200, { 'content-type': 'audio/pcm' });
    for (let i = 0; i < pcm.length; i += 4801) { // odd chunks: a chunk can end inside a sample
      const part = pcm.subarray(i, Math.min(pcm.length, i + 4801));
      res.write(part); rec.bytes += part.length;
      await sleep(25);
    }
    rec.endAt = Date.now();
    return res.end();
  }
  res.writeHead(404); res.end();
});
await new Promise((r) => api.listen(0, '127.0.0.1', r));
const baseUrl = `http://127.0.0.1:${api.address().port}/v1`;

const { context, sw } = await launchWithExtension(extDir, { extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const setLocal = (o) => sw.evaluate((s) => chrome.storage.local.set(s), o);
const latLog = () => sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || []);
const audioEvents = () => sw.evaluate(() => self.tt.audioEvents.slice());

try {
  await prepare(sw, { provider: 'openai-compatible', baseUrl, apiKey: '', chatModel: '', ttsModel: '', voice: '' });
  const portal = context.pages()[0] || (await context.newPage());
  await portal.setViewportSize({ width: 1280, height: 720 });
  await portal.goto(`${origin}/portal.html`);
  await portal.bringToFront();
  await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')), 8000);
  const tabId = await sw.evaluate(async (o) => (await chrome.tabs.query({})).find((t) => t.url?.startsWith(o)).id, origin);
  const map = await until(() => sw.evaluate((t) => self.tt.getMap(t), tabId));
  const btn = map.text.split('\n').find((l) => / button "Hantar"/.test(l)).split(' ')[0];

  const run = async (reply, question, { waitFor = (o) => o.ring && o.bubble?.text } = {}) => {
    chatReqs.length = 0; ttsReqs.length = 0; replies = Array.isArray(reply) ? reply : [reply];
    await sw.evaluate(() => { chrome.storage.session.remove('guide'); self.tt.audioEvents.length = 0; });
    await askTyped(portal, sw, origin, question);
    return waitOverlay(portal, waitFor, 15000);
  };

  // ---- 1. chat streams, the voice starts after the first sentence, the cursor follows the voice ----
  const FIRST = 'This box is for your monthly income.', REST = 'Take all the time you need.';
  const reply = `[SHOW:Fill this in.] ${FIRST} ${REST} [POINT:${btn}]`;
  let o = await run(reply, 'where do I put my income');
  const c = chatReqs[0], t1 = ttsReqs.find((x) => x.body.stream), t2 = ttsReqs.filter((x) => x.body.stream)[1];
  check(c?.body.stream === true && Array.isArray(c.body.messages), 'the chat request asks for a stream (stream: true)');
  check(!!t1 && t1.body.response_format === 'pcm' && t1.body.stream === true && !('voice' in t1.body) && !('model' in t1.body), `speech is requested as a stream of raw PCM (${JSON.stringify({ ...t1?.body, input: undefined })})`);
  check(t1?.body.input === FIRST, `the first speech request holds only the first sentence ("${t1?.body.input}")`);
  check(t1 && c.endAt && t1.at < c.endAt - 150, `the voice was asked for ${c?.endAt - t1?.at} ms before the chat stream ended`);
  check(!t2 && !ttsReqs.some((x) => x.body.input === REST), `an element reply speaks only its first sentence (D8): the rest is not requested (streams: ${ttsReqs.filter((x) => x.body.stream).length})`);
  check(!ttsReqs.some((x) => /SHOW|POINT|Fill this in/.test(x.body.input)), 'no tag text and no SHOW text is spoken');
  check(o?.bubble?.text === 'Click this' && !o.card, `the streamed reply points at an element, so the bubble shows its label (D7) ("${o?.bubble?.text}")`);
  const ev = await until(async () => { const e = await audioEvents(); return e.some((x) => x.ev === 'ended') ? e : null; }, 12000) || await audioEvents();
  const play = ev.find((x) => x.ev === 'playing'), end = ev.find((x) => x.ev === 'ended');
  check(play?.stream === true && end?.stream === true, 'the offscreen document played the streamed PCM (playing and ended carry stream: true)');
  const sent = ttsReqs.filter((x) => x.body.stream).reduce((n, x) => n + x.bytes, 0);
  check(end?.bytes === sent && sent % 2 === 0 && sent === Math.round(RATE * 1.0) * 2, `every PCM byte reached the player, chunks split mid-sample or not (${end?.bytes} of ${sent})`);
  const played = (end?.at - play?.at) / 1000;
  check(played > 0.8 && played < 1.3, `the first sentence (1.0 s of 48 kHz audio) plays for ${played.toFixed(2)} s, at the right rate`);
  let row = await until(async () => (await latLog()).at(-1)?.ms.ring != null ? (await latLog()).at(-1) : null, 8000);
  const stages = ['release', 'reply', 'replyDone', 'ttsRequest', 'audioPlaying', 'audioEnded', 'ring'];
  check(!!row && stages.every((s) => typeof row.ms[s] === 'number'), `the latency log has every stage (${JSON.stringify(row?.ms)})`);
  check(row.ms.reply <= row.ms.ttsRequest && row.ms.ttsRequest < row.ms.replyDone && row.ms.ttsRequest <= row.ms.audioPlaying && row.ms.audioPlaying < row.ms.replyDone && row.ms.audioPlaying <= row.ms.ring,
    `the voice (request ${row.ms.ttsRequest} ms, first audio ${row.ms.audioPlaying} ms) begins before the reply is complete (${row.ms.replyDone} ms)`);
  const gap = row.ms.ring - row.ms.replyDone;
  check(gap >= 450 && gap < 1100, `the pointing tag came last, yet the buddy flew at once: the ring is ${gap} ms after the reply ended, not 1.2 s + 600 ms (the voice had started earlier)`);

  // ---- 2. voice off: SPEAK grows in the bubble as the reply arrives ----
  await setLocal({ voiceOn: false, captionsOn: true }); // voice-off reply text shows only with the Captions setting on
  const seen = [];
  const sampler = setInterval(async () => { const s = await overlay(portal).catch(() => null); const t = s?.bubble?.kind === 'text' ? s.bubble.text : null; if (t && seen.at(-1) !== t) seen.push(t); }, 40);
  chatMs = 120;
  o = await run(`[SHOW:Fill this in.] ${FIRST} ${REST} [POINT:none]`, 'again please', { waitFor: (x) => x.bubble?.text === `${FIRST} ${REST}` }); // no element: the whole SPEAK streams (D8 speaks one sentence only for an element)
  await sleep(300);
  clearInterval(sampler); chatMs = 60;
  const fin = `${FIRST} ${REST}`;
  check(o?.bubble?.text === fin && seen.at(-1) === fin, `voice off: the bubble ends with all of SPEAK ("${seen.at(-1)}")`);
  check(seen.length >= 3 && seen.every((s, i) => i === 0 || s.startsWith(seen[i - 1])) && seen[0].length < fin.length / 2, `voice off: the text grew in the bubble, each step extending the last (${seen.length} steps, first "${seen[0]}")`);
  check(ttsReqs.length === 0, 'voice off: no speech request');
  await setLocal({ voiceOn: true, captionsOn: false });

  // ---- 3. answers with no source are never spoken, not even their first sentence ----
  o = await run('[NOSRC]', 'what is the penalty', { waitFor: (x) => x.bubble?.text?.startsWith("I couldn't find") });
  await sleep(500);
  check(ttsReqs.filter((x) => x.body.stream).length === 1 && /^I couldn't find that on the official pages\./.test(ttsReqs[0].body.input), `a not-found reply speaks only the not-found sentence (${ttsReqs.map((x) => x.body.input)})`);
  o = await run('[SRC:https://www.hasil.gov.my/en/made-up|2026-01-01][SHOW:Fee][SHOW:RM99] The fee is RM99. Pay it today. Thank you.', 'how much is the fee', { waitFor: (x) => x.bubble?.text?.startsWith("I couldn't find") });
  await sleep(500);
  check(ttsReqs.length >= 1 && ttsReqs.every((x) => !/RM99|fee is|Pay it/.test(x.body.input)), `a first sentence that cites an unlisted source is not spoken (${ttsReqs.map((x) => x.body.input.slice(0, 40))})`);

  // ---- 4. the stream fails: the whole reply is spoken once, as MP3, and the user is not told it failed ----
  failTts = true;
  o = await run(reply, 'and now with a broken stream');
  await until(async () => (await audioEvents()).some((x) => x.ev === 'ended'), 10000);
  const evs = await audioEvents();
  const mp3 = ttsReqs.filter((x) => !x.body.stream);
  check(ttsReqs[0].body.stream === true && mp3.length === 1 && mp3[0].body.response_format === 'mp3' && mp3[0].body.input === FIRST, `a failed stream falls back to one MP3 request with the whole text (${ttsReqs.map((x) => (x.body.stream ? 'pcm' : 'mp3')).join(', ')})`);
  check(evs.some((x) => x.ev === 'playing' && x.stream === false) && !evs.some((x) => x.ev === 'error') && !(await overlay(portal)).bubble?.small, 'the fallback audio plays and there is no "Voice unavailable" note');
  check(o?.ring && o.bubble?.text === 'Click this', 'the buddy still points, with the label (D7)');
  failTts = false;
  info(`chat requests: ${chatReqs.length}, speech requests: ${ttsReqs.length}`);
} catch (e) {
  check(false, `exception: ${e.stack || e}`);
} finally {
  await context.close();
  api.close(); pages.close();
}
done();

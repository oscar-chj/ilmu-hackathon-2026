// C3 streaming probe: does ILMU, through tuntun/proxy, support stream:true for chat and a streamed /audio/speech body?
// NOT RUN YET. It needs the proxy running with the owner's key (cd tuntun/proxy; npm run dev, port 8787).
//
//   node eval/stream-probe.mjs --model <chat model id> --tts-model <tts model id> [--voice <id>] [--proxy http://127.0.0.1:8787]
//
// Makes 5 calls in total (the proxy allows 30 per minute per install, so no pacing is needed):
//   1. chat, stream:false          baseline latency
//   2. chat, stream:true           expects text/event-stream, "data: {...}" chunks, a final "data: [DONE]"
//   3. chat, stream:true, again    checks the first run was not a fluke and that delta text joins to a full reply
//   4. speech, mp3                 default body: is it sent in several chunks (chunked) or as one block?
//   5. speech, mp3, stream:true    does the extra flag change anything (ILMU may reject unknown fields: HTTP 4xx is a result)
// Verdict per feature: STREAMS when the first byte arrives well before the last (first < 60% of total) in more than one chunk.
// The proxy relays the upstream body without buffering (proxy/src/index.js relay()), so a buffered result here means ILMU buffers.
// Writes eval/results/stream-probe-<time>.json. Never prints or stores the key; it is only in the proxy.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(`--${k}`); return i >= 0 ? a[i + 1] : undefined; };
const proxy = (arg('proxy') || 'http://127.0.0.1:8787').replace(/\/+$/, '');
const model = arg('model'), ttsModel = arg('tts-model'), voice = arg('voice');
if (!model || !ttsModel) { console.log('Usage: node eval/stream-probe.mjs --model <chat id> --tts-model <tts id> [--voice <id>] [--proxy url]'); process.exit(2); }
const hdr = { 'x-tuntun-install': crypto.randomUUID(), 'content-type': 'application/json' };
const blocked = (m) => { console.log(`BLOCKED: ${m}`); process.exit(3); };

// Reads a response body chunk by chunk and records when each chunk arrived.
async function timed(path_, body) {
  const t0 = performance.now();
  let res;
  try { res = await fetch(proxy + path_, { method: 'POST', headers: hdr, body: JSON.stringify(body) }); }
  catch (e) { blocked(`proxy not reachable at ${proxy} (${e.cause?.code || e.message})`); }
  const headMs = Math.round(performance.now() - t0);
  const out = { status: res.status, contentType: res.headers.get('content-type'), transferEncoding: res.headers.get('transfer-encoding'), contentLength: res.headers.get('content-length'), headersMs: headMs, chunks: [], bytes: 0 };
  const chunks = [];
  if (res.body) {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      out.bytes += value.length;
      out.chunks.push({ ms: Math.round(performance.now() - t0), bytes: value.length });
    }
  }
  out.totalMs = Math.round(performance.now() - t0);
  out.firstByteMs = out.chunks[0]?.ms ?? null;
  out.chunkCount = out.chunks.length;
  out.chunks = out.chunks.slice(0, 6); // keep the log short
  out.body = Buffer.concat(chunks);
  out.streams = out.chunkCount > 1 && out.firstByteMs !== null && out.firstByteMs < out.totalMs * 0.6;
  return out;
}
const strip = ({ body, ...rest }) => rest;

const messages = [{ role: 'user', content: 'Say hello to a Malaysian grandmother in one short sentence.' }];
const results = {};

// 1. baseline
const plain = await timed('/v1/chat/completions', { model, messages });
if (plain.status === 500 && /missing ILMU_API_KEY/i.test(plain.body.toString())) blocked('proxy returned 500 "missing ILMU_API_KEY". Copy the key file into tuntun/proxy/.dev.vars (never paste it in chat).');
results.chatPlain = { ...strip(plain), sample: plain.body.toString().slice(0, 300) };

// 2 and 3. streamed chat
for (const name of ['chatStream1', 'chatStream2']) {
  const r = await timed('/v1/chat/completions', { model, messages, stream: true });
  const text = r.body.toString();
  const events = text.split(/\r?\n\r?\n/).map((e) => e.replace(/^data:\s?/m, '').trim()).filter(Boolean);
  let joined = '', parseErrors = 0;
  for (const e of events) {
    if (e === '[DONE]') continue;
    try { joined += JSON.parse(e).choices?.[0]?.delta?.content ?? ''; } catch { parseErrors++; }
  }
  results[name] = { ...strip(r), sse: /event-stream/i.test(r.contentType || ''), events: events.length, endsWithDone: events.at(-1) === '[DONE]', parseErrors, joinedText: joined.slice(0, 200), sample: text.slice(0, 300) };
}

// 4 and 5. speech
const sp = { model: ttsModel, input: 'Selamat pagi. Sila tekan butang ini untuk meneruskan.', response_format: 'mp3', ...(voice && { voice }) };
for (const [name, extra] of [['speechPlain', {}], ['speechStreamFlag', { stream: true }]]) {
  const r = await timed('/v1/audio/speech', { ...sp, ...extra });
  const head = r.body.subarray(0, 4);
  results[name] = { ...strip(r), looksLikeMp3: (head[0] === 0xff && (head[1] & 0xe0) === 0xe0) || head.toString('latin1').startsWith('ID3'), errorText: r.status >= 400 ? r.body.toString().slice(0, 300) : undefined };
}

const verdict = {
  chatStreaming: results.chatStream1.status === 200 && results.chatStream1.sse && results.chatStream1.endsWithDone && results.chatStream1.joinedText.length > 0
    ? (results.chatStream1.streams ? 'SUPPORTED, chunks arrive early' : 'SUPPORTED but arrives buffered (no early chunks)') : `NOT SUPPORTED or unclear (status ${results.chatStream1.status})`,
  chatFirstTokenMs: { stream: results.chatStream1.firstByteMs, nonStream: results.chatPlain.totalMs },
  speechStreaming: results.speechPlain.status === 200 ? (results.speechPlain.streams ? 'chunked body, usable before it finishes' : 'single block (buffered)') : `error ${results.speechPlain.status}`,
  speechFirstByteMs: results.speechPlain.firstByteMs, speechTotalMs: results.speechPlain.totalMs,
  speechStreamFlag: results.speechStreamFlag.status === 200 ? (results.speechStreamFlag.streams ? 'stream:true streams' : 'accepted, no change') : `rejected ${results.speechStreamFlag.status}`,
};
console.log(JSON.stringify(verdict, null, 2));
const dir = path.join(here, 'results'); fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `stream-probe-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), proxy, model, ttsModel, voice: voice ?? null, verdict, results }, null, 2));
console.log(`wrote ${path.relative(process.cwd(), file)}`);

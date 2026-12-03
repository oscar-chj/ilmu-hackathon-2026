// C3 extras, run against a tuntun/proxy instance whose model and voice pins are blanked (wrangler dev --var CHAT_MODEL: ...),
// so each request picks its own model and voice. One call per step. Usage:
//   node eval/c3-extra.mjs <proxy base url> <step> [args]
//   chat <model> [n]           stream:true chat, n tries (default 3), time to first content token vs done
//   tts <model> <voice|-> <format|-> [stream]   one speech call, prints status, bytes, timing, first bytes
//   stt <model> <language|->   one transcription of experiments/.../p2-voice-loop/fixtures/speech-en.wav
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const [base, step, ...rest] = process.argv.slice(2);
const install = crypto.randomUUID();
const hdr = { 'x-tuntun-install': install };
const J = { ...hdr, 'content-type': 'application/json' };

async function read(res, t0, onChunk) {
  const out = []; let first = null, n = 0;
  const reader = res.body.getReader();
  for (;;) { const { done, value } = await reader.read(); if (done) break; if (first === null) first = Math.round(performance.now() - t0); n++; out.push(value); onChunk?.(value); }
  return { buf: Buffer.concat(out), firstByteMs: first, totalMs: Math.round(performance.now() - t0), chunks: n };
}

if (step === 'chat') {
  const [model, tries = '3'] = rest;
  for (let i = 0; i < Number(tries); i++) {
    const t0 = performance.now();
    const res = await fetch(base + '/v1/chat/completions', { method: 'POST', headers: J, body: JSON.stringify({ model, stream: true, messages: [{ role: 'user', content: 'In two short sentences, where do I click to pay income tax online in Malaysia?' }] }) });
    const headersMs = Math.round(performance.now() - t0);
    let firstTok = null, buf = '', usedModel = null, firstSentence = null, text = '';
    const dec = new TextDecoder();
    const r = await read(res, t0, (v) => {
      buf += dec.decode(v, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n\n')) >= 0) {
        const ev = buf.slice(0, idx); buf = buf.slice(idx + 2);
        const m = ev.match(/^data:\s?(.*)$/m); if (!m || m[1].trim() === '[DONE]') continue;
        try { const j = JSON.parse(m[1]); usedModel ||= j.model; const c = j.choices?.[0]?.delta?.content; if (c) { text += c; if (firstTok === null) firstTok = Math.round(performance.now() - t0); if (firstSentence === null && /[.!?]\s/.test(text)) firstSentence = Math.round(performance.now() - t0); } } catch {}
      }
    });
    console.log(JSON.stringify({ try: i + 1, status: res.status, ct: res.headers.get('content-type'), model: usedModel, headersMs, firstContentTokenMs: firstTok, firstSentenceMs: firstSentence, doneMs: r.totalMs, chunks: r.chunks, text: text.trim().slice(0, 160) }));
  }
} else if (step === 'tts') {
  const [model, voice, format, stream] = rest;
  const body = { model, input: 'Selamat pagi. Sila tekan butang ini untuk meneruskan. Selepas itu, isi nombor kad pengenalan anda.', ...(voice !== '-' && { voice }), ...(format !== '-' && { response_format: format }), ...(stream && { stream: true }) };
  const t0 = performance.now();
  const res = await fetch(base + '/v1/audio/speech', { method: 'POST', headers: J, body: JSON.stringify(body) });
  const headersMs = Math.round(performance.now() - t0);
  const r = await read(res, t0);
  const head = r.buf.subarray(0, 12);
  console.log(JSON.stringify({ body: { ...body, input: '(BM 2 sentences)' }, status: res.status, ct: res.headers.get('content-type'), contentLength: res.headers.get('content-length'), headersMs, firstByteMs: r.firstByteMs, totalMs: r.totalMs, chunks: r.chunks, bytes: r.buf.length, magic: head.toString('latin1').replace(/[^\x20-\x7e]/g, '.'), err: res.status >= 400 ? r.buf.toString().slice(0, 400) : undefined }));
  if (res.status === 200 && process.env.SAVE) fs.writeFileSync(path.join(here, 'results', process.env.SAVE), r.buf);
} else if (step === 'stt') {
  const [model, language] = rest;
  const wav = path.resolve(here, '../../experiments/reference-extension-browser-only/prototypes/p2-voice-loop/fixtures/speech-en.wav');
  const form = new FormData();
  form.set('file', new Blob([fs.readFileSync(wav)], { type: 'audio/wav' }), 'speech-en.wav');
  form.set('model', model);
  if (language !== '-') form.set('language', language);
  const t0 = performance.now();
  const res = await fetch(base + '/v1/audio/transcriptions', { method: 'POST', headers: hdr, body: form });
  const text = await res.text();
  console.log(JSON.stringify({ model, language, status: res.status, ms: Math.round(performance.now() - t0), body: text.slice(0, 400) }));
}

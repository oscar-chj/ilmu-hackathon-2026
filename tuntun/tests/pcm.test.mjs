// PCM format of streamed speech (C3). Offline: the decoder in extension/pcm.js. Live (needs the proxy with the real ILMU key on port 8787):
//   node tests/pcm.test.mjs --live [--proxy http://127.0.0.1:8787]
// The live check asks for the SAME sentence twice, once as a WAV (its header states the sample rate) and once as a PCM stream, and compares
// how long each is. If the PCM stream is 48 kHz mono 16-bit, its byte count / 2 / 48000 matches the WAV's duration. It also checks that the
// stream is real speech (loud enough, not noise), and writes tests/_out/pcm-live.json. It makes 3 speech calls.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../extension/pcm.js';
import { reporter } from './_harness/util.mjs';

const { check, info, done } = reporter();
const { RATE, toFloat, seconds } = globalThis.TT_PCM;

// ---- offline ----
check(RATE === 48000, 'the streamed PCM rate is 48000 Hz');
const s16 = (...v) => { const b = new Uint8Array(v.length * 2), dv = new DataView(b.buffer); v.forEach((x, i) => dv.setInt16(i * 2, x, true)); return b; };
let r = toFloat(s16(0, 16384, -16384, 32767, -32768), null);
check(r.samples.length === 5 && r.rest === null && r.samples[1] === 0.5 && r.samples[2] === -0.5 && r.samples[4] === -1 && Math.abs(r.samples[3] - 0.99997) < 1e-4, 'signed 16-bit little-endian to -1..1');
const all = s16(100, -200, 300, -400, 500), a = all.slice(0, 3), b = all.slice(3, 4), c = all.slice(4); // cut inside samples 2 and 3
let out = [], carry = null;
for (const chunk of [a, b, c]) { const x = toFloat(chunk, carry); carry = x.rest; out.push(...x.samples); }
check(out.length === 5 && out.every((v, i) => v === [100, -200, 300, -400, 500][i] / 32768) && carry === null, 'a sample split across network chunks is rejoined (no click, no lost byte)');
check(toFloat(new Uint8Array(0), null).samples.length === 0 && toFloat(new Uint8Array([7]), null).rest?.length === 1, 'an empty chunk and a one-byte chunk are handled');
check(Math.abs(seconds(583680) - 6.08) < 1e-9, '583680 bytes (the size seen in eval/c3-streaming.md) is 6.08 s');

// ---- live ----
const argv = process.argv.slice(2);
if (argv.includes('--live')) {
  const proxy = (argv[argv.indexOf('--proxy') + 1]?.startsWith('http') ? argv[argv.indexOf('--proxy') + 1] : 'http://127.0.0.1:8787').replace(/\/+$/, '');
  const headers = { 'x-tuntun-install': crypto.randomUUID(), 'content-type': 'application/json' };
  const TEXT = 'This is the MyTax login link. You will need your IC number and your password.';
  const speak = (extra) => fetch(`${proxy}/v1/audio/speech`, { method: 'POST', headers, body: JSON.stringify({ input: TEXT, ...extra }) });
  const rows = [];
  for (let i = 0; i < 2; i++) {
    const t0 = Date.now();
    const wav = Buffer.from(await (await speak({ response_format: 'wav' })).arrayBuffer());
    const hdr = { channels: wav.readUInt16LE(22), rate: wav.readUInt32LE(24), bits: wav.readUInt16LE(34) };
    let dataAt = 12; while (dataAt < wav.length && wav.toString('ascii', dataAt, dataAt + 4) !== 'data') dataAt += 8 + wav.readUInt32LE(dataAt + 4);
    const wavSec = wav.readUInt32LE(dataAt + 4) / (hdr.rate * hdr.channels * hdr.bits / 8);
    const t1 = Date.now();
    const res = await speak({ response_format: 'pcm', stream: true });
    const reader = res.body.getReader(); const parts = []; let firstMs = 0;
    for (;;) { const { done: d, value } = await reader.read(); if (d) break; if (!firstMs) firstMs = Date.now() - t1; parts.push(Buffer.from(value)); }
    const pcm = Buffer.concat(parts);
    const { samples } = toFloat(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), null);
    let sum = 0, peak = 0, zc = 0;
    for (let k = 0; k < samples.length; k++) { sum += samples[k] * samples[k]; peak = Math.max(peak, Math.abs(samples[k])); if (k && (samples[k] < 0) !== (samples[k - 1] < 0)) zc++; }
    const rms = Math.sqrt(sum / samples.length), pcmSec = seconds(pcm.length);
    rows.push({ try: i + 1, status: res.status, contentType: res.headers.get('content-type'), wavHeader: hdr, wavSec: +wavSec.toFixed(3), pcmBytes: pcm.length, pcmSecAt48k: +pcmSec.toFixed(3), ratio: +(pcmSec / wavSec).toFixed(3),
      pcmSecIf24k: +(pcmSec * 2).toFixed(3), firstChunkMs: firstMs, chunks: parts.length, rms: +rms.toFixed(4), peak: +peak.toFixed(3), zeroCrossingsPerSec: Math.round(zc / pcmSec), wavMs: t1 - t0 });
    check(res.status === 200 && /pcm/.test(res.headers.get('content-type') || ''), `try ${i + 1}: the speech stream answers 200 audio/pcm`);
    check(hdr.rate === 48000 && hdr.channels === 1 && hdr.bits === 16, `try ${i + 1}: the WAV of the same text says ${hdr.rate} Hz, ${hdr.channels} channel, ${hdr.bits} bit`);
    check(Math.abs(pcmSec / wavSec - 1) < 0.2, `try ${i + 1}: the PCM lasts ${pcmSec.toFixed(2)} s at 48 kHz mono 16-bit; the WAV lasts ${wavSec.toFixed(2)} s (ratio ${(pcmSec / wavSec).toFixed(2)}; at 24 kHz it would be ${(pcmSec * 2).toFixed(2)} s)`);
    check(rms > 0.01 && peak < 1 && zc / pcmSec < 4000, `try ${i + 1}: the samples look like speech, not noise (rms ${rms.toFixed(3)}, peak ${peak.toFixed(2)}, ${Math.round(zc / pcmSec)} zero crossings/s)`);
    check(pcm.length % 2 === 0, `try ${i + 1}: an even number of bytes (${pcm.length})`);
  }
  const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '_out');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'pcm-live.json'), JSON.stringify({ at: new Date().toISOString(), proxy, text: TEXT, rows }, null, 2));
  info(JSON.stringify(rows));
}
done();

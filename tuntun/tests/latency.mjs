// Latency run (C7): spoken questions through the real extension and the real ILMU, via the local proxy.
// Playwright Chromium + the extension, a fixture page, recorded question clips as the fake microphone.
//   node tests/latency.mjs [--n 10] [--label <text>] [--proxy http://127.0.0.1:8787]
// Reads the extension's own latency log (chrome.storage.session `latencyLog`, written by background.js) and prints median and
// p90 of each stage, measured from the moment the question ended. It appends a section to qa/latency.md and raw rows
// to qa/latency-runs.jsonl. Start the proxy first: cd proxy; npm run dev.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launchWithExtension, serveDir } from './_harness/launch.mjs';
import { sleep, until } from './_harness/util.mjs';
import { command } from './_harness/onpage.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : dflt; };
const N = Math.max(1, parseInt(arg('n', '10'), 10) || 10);
const LABEL = arg('label', '');
const PROXY = arg('proxy', 'http://127.0.0.1:8787').replace(/\/+$/, '');
const COMMAND = `node tests/latency.mjs ${argv.join(' ')}`.trim();
const extDir = here('../extension'), fixDir = here('./fixtures'), audioDir = here('./fixtures/audio'), qaDir = here('../qa');

// Questions about tests/fixtures/index.html. Spoken in English, one clip each (made with Windows SAPI on first run).
const QUESTIONS = [
  'Where do I start with e-Filing?',
  'How can I contact the helpdesk?',
  'When is the deadline for Form BE?',
  'Where can I check the status of my application?',
  'Where are the announcements?',
];

function die(msg) { console.error(msg); process.exit(1); }

// ---------- preflight: the proxy must be up ----------
try {
  const r = await fetch(`${PROXY}/v1/models`, { headers: { 'x-tuntun-install': crypto.randomUUID() }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) die(`The proxy at ${PROXY} answered HTTP ${r.status} to GET /v1/models. Is ILMU_API_KEY set in proxy/.dev.vars?`);
} catch (e) {
  die(`The proxy is not reachable at ${PROXY} (${e.cause?.code || e.message}). Start it first: cd tuntun/proxy; npm run dev`);
}

// ---------- question clips: 0.6 s silence, speech, 0.4 s silence (16 kHz mono 16-bit) ----------
function readPcm(file) {
  const b = fs.readFileSync(file);
  for (let off = 12; off < b.length;) {
    const id = b.toString('ascii', off, off + 4), len = b.readUInt32LE(off + 4);
    if (id === 'data') return b.subarray(off + 8, off + 8 + len);
    off += 8 + len + (len & 1);
  }
  throw new Error(`no data chunk in ${file}`);
}
const BYTES_PER_S = 32000;
function makeClip(text, out) {
  const tmp = `${out}.tmp.wav`;
  const ps = "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; " +
    "$s.SetOutputToWaveFile($env:TT_OUT, (New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000,'Sixteen','Mono'))); $s.Speak($env:TT_TEXT); $s.Dispose()";
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, TT_OUT: tmp, TT_TEXT: text }, encoding: 'utf8' });
  if (r.status !== 0 || !fs.existsSync(tmp)) die(`Could not make the question clip with Windows SAPI: ${r.stderr || r.error}`);
  const pcm = Buffer.concat([Buffer.alloc(BYTES_PER_S * 0.6), readPcm(tmp), Buffer.alloc(BYTES_PER_S * 0.4)]);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(16000, 24); h.writeUInt32LE(BYTES_PER_S, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(out, Buffer.concat([h, pcm]));
  fs.rmSync(tmp);
  return pcm.length / BYTES_PER_S;
}
fs.mkdirSync(audioDir, { recursive: true });
const clips = QUESTIONS.map((text, i) => {
  const file = path.join(audioDir, `q${i + 1}.wav`);
  if (!fs.existsSync(file)) { makeClip(text, file); console.log(`made ${path.relative(process.cwd(), file)}`); }
  return { text, file, seconds: (fs.statSync(file).size - 44) / BYTES_PER_S };
});

// ---------- runs ----------
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.max(0, Math.ceil(p * s.length) - 1)] : null; };
const rows = [], failures = [];
const turnsPerQuestion = clips.map((_, i) => Math.floor(N / clips.length) + (i < N % clips.length ? 1 : 0));
const { server, origin } = await serveDir(fixDir);

for (const [qi, clip] of clips.entries()) {
  const reps = turnsPerQuestion[qi];
  if (!reps) continue;
  // The fake microphone plays this one clip once (%noloop) each time the offscreen document opens the mic.
  const { context, sw } = await launchWithExtension(extDir, {
    extraArgs: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${clip.file}%noloop`],
  });
  try {
    const portal = context.pages()[0] || (await context.newPage());
    await portal.setViewportSize({ width: 1280, height: 720 });
    await sw.evaluate((s) => chrome.storage.local.set(s), { provider: 'openai-compatible', baseUrl: `${PROXY}/v1`, apiKey: '', chatModel: '', sttModel: '', ttsModel: '', voice: '', lang: 'en' });
    await sw.evaluate(() => chrome.storage.session.set({ hintShown: true }));
    await portal.goto(origin + '/index.html');
    await portal.bringToFront(); // the setup tab opened at install would otherwise be in front
    await until(() => portal.evaluate(() => !!document.getElementById('__tt_overlay')));
    const log = () => sw.evaluate(async () => (await chrome.storage.session.get('latencyLog')).latencyLog || []);

    for (let rep = 0; rep < reps; rep++) {
      // A fresh install id per turn, so the proxy's per-install rate limit (30/min, audio counts 2) does not slow a batch.
      await sw.evaluate(async () => { await chrome.storage.local.set({ installId: crypto.randomUUID() }); await chrome.storage.session.remove('guide'); });
      const seen = new Set((await log()).map((r) => r.turnId));
      // Alt+T, then hold Space: the recording stops at the key release, as the button release did before round 1b, so the numbers compare.
      await command(sw, origin);
      await portal.keyboard.down('Space');
      await sleep(Math.round(clip.seconds * 1000) + 200); // the clip ends with 0.4 s of silence, so release lands after the speech
      await portal.keyboard.up('Space');
      const finished = (r) => r && r.ms.reply != null && (r.ms.ring != null || r.noRing) && (r.ms.audioPlaying != null || r.noAudio);
      let row = await until(async () => { const r = (await log()).find((x) => !seen.has(x.turnId) && x.kind === 'voice'); return finished(r) ? r : null; }, 40000);
      if (!row) row = (await log()).find((x) => !seen.has(x.turnId) && x.kind === 'voice');
      const tag = `q${qi + 1} rep ${rep + 1}`;
      if (!row) { failures.push(`${tag}: no turn was logged (Alt+T and Space never produced a turn)`); continue; }
      const out = { ts: new Date().toISOString(), label: LABEL, q: qi + 1, turnId: row.turnId, ms: row.ms, up: row.up, noRing: !!row.noRing, noAudio: !!row.noAudio, sttChars: row.ms.transcript != null ? 1 : 0, complete: !!finished(row) };
      rows.push(out);
      if (!out.complete) failures.push(`${tag}: incomplete after 40 s (${JSON.stringify(row.ms)})`);
      if (!out.sttChars) failures.push(`${tag}: no transcript was logged (speech-to-text failed or came back empty)`);
      if (out.noAudio) failures.push(`${tag}: no audio played (TTS failed or was not playable)`);
      if (out.noRing && out.complete) failures.push(`${tag}: the reply had nothing to point at (no ring)`);
      console.log(`${tag}: ${JSON.stringify(row.ms)} up ${JSON.stringify(row.up)}`);
      // Let this turn's speech finish, so the next turn's audio does not cut it off.
      await until(async () => (await log()).find((x) => x.turnId === row.turnId)?.ms.audioEnded != null, 20000);
      await sleep(400);
    }
  } catch (e) {
    failures.push(`q${qi + 1}: ${e.message}`);
  } finally {
    await context.close();
  }
}
server.close();

// ---------- report ----------
const STAGES = [
  ['release to transcript', (r) => r.ms.transcript],
  ['release to first reply text', (r) => r.ms.reply],
  ['release to whole reply', (r) => r.ms.replyDone],
  ['release to TTS request sent', (r) => r.ms.ttsRequest],
  ['release to first audio', (r) => r.ms.audioPlaying],
  ['release to ring', (r) => r.ms.ring],
  ['proxy upstream: transcribe', (r) => r.up.transcribe],
  ['proxy upstream: chat', (r) => r.up.chat],
  ['proxy upstream: speech', (r) => r.up.speech],
];
const table = ['| stage (ms) | median | p90 | n |', '|---|---|---|---|'];
for (const [name, get] of STAGES) {
  const xs = rows.map(get).filter((x) => Number.isFinite(x));
  table.push(`| ${name} | ${xs.length ? Math.round(pct(xs, 0.5)) : '-'} | ${xs.length ? Math.round(pct(xs, 0.9)) : '-'} | ${xs.length} |`);
}
const when = new Date().toISOString().slice(0, 16).replace('T', ' ');
const section = [
  `## ${when} ${LABEL || '(no label)'}`, '',
  `Command: \`${COMMAND}\``,
  `${rows.length} of ${N} turns logged, ${rows.filter((r) => r.complete).length} complete. Proxy ${PROXY}. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).`, '',
  ...table, '',
  `Failures: ${failures.length ? '' : 'none'}`, ...failures.map((f) => `- ${f}`), '', '',
].join('\n');
console.log('\n' + section);
fs.mkdirSync(qaDir, { recursive: true });
const md = path.join(qaDir, 'latency.md');
if (!fs.existsSync(md)) fs.writeFileSync(md, '# Tuntun latency log\n\nOne section per run of `node tests/latency.mjs`. Medians and p90 in ms from the end of the question.\n\n');
fs.appendFileSync(md, section);
fs.appendFileSync(path.join(qaDir, 'latency-runs.jsonl'), rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : ''));
console.log(`appended to ${path.relative(process.cwd(), md)} and qa/latency-runs.jsonl`);
process.exit(rows.some((r) => r.complete) ? 0 : 1);

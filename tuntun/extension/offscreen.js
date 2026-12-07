// Offscreen document: the only place that touches the microphone or plays audio (ported from P7 onpage-voice/offscreen.js).
// Only chrome.runtime exists here (https://developer.chrome.com/docs/extensions/reference/api/offscreen), so the service worker
// does the network calls and this page gets and returns base64 audio. It reports the mic level about every 50 ms for the meter.
const SILENCE_MS = 1200, RMS_SPEECH = 0.01, NO_SPEECH_MS = 8000, MAX_TOGGLE_MS = 15000, MAX_HOLD_MS = 60000, TICK_MS = 50;
let stream = null, recorder = null, chunks = [], ctx = null, timer = null;
let starting = null, pendingStop = null, startedAt = 0, vadOn = false, holding = false, heard = false, quietSince = 0, rmsMax = 0;

chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m.target !== 'offscreen') return false;
  const fn = { start, stop, cancel, hold, play, stopPlay, 'audio-state': audioState, 'speak-stream': speakStream, 'speak-end': speakEnd, 'speak-stop': speakStop }[m.type];
  if (!fn) return false;
  Promise.resolve(fn(m)).then(reply, (e) => reply({ error: errInfo(e) }));
  return true;
});

const errInfo = (e) => ({ name: e?.name ?? 'Error', message: e?.message ?? String(e) });
const up = (msg) => chrome.runtime.sendMessage({ from: 'offscreen', ...msg }).catch(() => {});
const permState = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { return `query failed: ${e.message}`; } };
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error(`getUserMedia did not settle in ${ms} ms`), { name: 'Timeout' })), ms))]);

// vad: stop by itself after 1.2 s of quiet that follows speech, or after 8 s with no speech at all.
function start({ vad }) {
  if (recorder || starting) return { ok: true, already: true };
  starting = (async () => {
    const perm = await permState();
    try { stream = await timeout(navigator.mediaDevices.getUserMedia({ audio: true }), 8000); }
    catch (e) { return { error: errInfo(e), perm }; }
    chunks = [];
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '';
    recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.start(250);
    startedAt = Date.now(); vadOn = !!vad; holding = false; heard = false; quietSince = startedAt; rmsMax = 0;
    await startMeter();
    return { ok: true, perm, track: stream.getAudioTracks()[0]?.label };
  })();
  return starting.finally(() => {
    starting = null;
    if (pendingStop) { const r = pendingStop; pendingStop = null; finish(r.reason, r.cancelled); }
  });
}

async function startMeter() {
  ctx = new AudioContext();
  if (ctx.state !== 'running') await ctx.resume().catch(() => {});
  const an = ctx.createAnalyser();
  an.fftSize = 2048;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Float32Array(an.fftSize);
  timer = setInterval(() => {
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const x of buf) sum += x * x;
    const rms = Math.sqrt(sum / buf.length), now = Date.now();
    rmsMax = Math.max(rmsMax, rms);
    up({ type: 'rms', v: rms });
    if (rms > RMS_SPEECH) { heard = true; quietSince = now; }
    if (vadOn && !holding) {
      if (heard && now - quietSince >= SILENCE_MS) finish('silence');
      else if (!heard && now - startedAt >= NO_SPEECH_MS) finish('nospeech');
    }
    if (now - startedAt > (holding ? MAX_HOLD_MS : MAX_TOGGLE_MS)) finish('max');
  }, TICK_MS);
}

// Space is held: keep recording until stop(), whatever the room sounds like.
function hold() { holding = true; return { ok: true }; }

function stop({ reason }) {
  if (starting) { pendingStop = { reason: reason || 'release' }; return { ok: true, deferred: true }; }
  finish(reason || 'release');
  return { ok: true };
}
function cancel() {
  if (starting) { pendingStop = { reason: 'cancel', cancelled: true }; return { ok: true, deferred: true }; }
  finish('cancel', true);
  return { ok: true };
}

function finish(stopReason, cancelled = false) {
  if (!recorder) return;
  const r = recorder, tStop = Date.now(), info = { rmsMax, heard };
  recorder = null;
  clearInterval(timer); timer = null;
  r.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    ctx?.close(); ctx = null;
    const skip = cancelled || stopReason === 'nospeech'; // nothing worth sending to speech-to-text
    const blob = new Blob(chunks, { type: r.mimeType });
    const base64 = skip ? '' : await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1] || ''); f.readAsDataURL(blob); });
    up({ type: 'rec-done', base64, mime: blob.type, size: blob.size, durMs: tStop - startedAt, stopReason, tStop, cancelled, vad: info });
  };
  r.stop();
}

// Reply audio. A new reply cuts off the one still playing. The worker is told when it starts and when it ends.
let audioEl = null;
async function play({ base64, mime, turnId, tabId, rate }) {
  speakStop(); // a streamed reply still playing is cut off too
  if (audioEl && !audioEl.paused && !audioEl.ended) audioEl.pause();
  const a = (audioEl = new Audio(`data:${mime};base64,${base64}`));
  a.playbackRate = rate || 1;
  a.onplaying = () => up({ type: 'audio', ev: 'playing', turnId, tabId, at: Date.now() });
  a.onended = () => up({ type: 'audio', ev: 'ended', turnId, tabId, at: Date.now() });
  a.onerror = () => up({ type: 'audio', ev: 'error', turnId, tabId, message: a.error?.message || String(a.error?.code) });
  try { await a.play(); } catch (e) { return { error: errInfo(e) }; }
  return { ok: true };
}
let lastStop = null;
function stopPlay() { audioEl?.pause(); speakStop(); return { stoppedAt: (lastStop = Date.now()) }; }
// What the audio is doing now, for the tests (the worker's self.tt.audioState): booleans and a timestamp, no audio data.
function audioState() { return { playing: !!audioEl && !audioEl.paused && !audioEl.ended, streams: sess ? 1 : 0, stoppedAt: lastStop }; }

// ---------- streamed speech (C3) ----------
// The worker sends each part of a reply (the first sentence, then the rest) as a request for raw PCM. This document makes the
// request itself, so the audio never passes through the worker, and schedules every chunk on the Web Audio clock the moment it
// arrives. A part's request starts at once, but its body is read only after the part before it has been read, so the audio keeps
// its order. 'playing' is sent when the first chunk is scheduled. 'ended' is sent when the last scheduled chunk has played, after
// speak-end says no more parts are coming. A failure before any audio played is sent as 'stream-failed', and the worker then
// falls back to the whole reply as one MP3 request.
let actx = null, sess = null;
const audioCtx = () => (actx ??= new AudioContext({ sampleRate: globalThis.TT_PCM.RATE }));

function speakStream({ turnId, tabId, url, init, rate }) {
  if (!sess || sess.turnId !== turnId) {
    speakStop();
    sess = { turnId, tabId, abort: new AbortController(), sources: new Set(), nextAt: 0, played: false, noMore: false, pending: 0, chain: Promise.resolve(), dead: false, endTimer: 0, bytes: 0, chunks: 0, rate: 1 };
  }
  const s = sess;
  s.rate = rate || 1;
  s.pending++;
  const res = fetch(url, { ...init, signal: s.abort.signal });
  res.catch(() => {}); // handled below, when this part's turn to be read comes
  s.chain = s.chain.then(() => readPart(s, res)).catch(() => {}).finally(() => { s.pending--; maybeEnd(s); });
  return { ok: true };
}

async function readPart(s, resP) {
  try {
    const ctx = audioCtx();
    if (ctx.state !== 'running') await ctx.resume().catch(() => {});
    if (ctx.state !== 'running') throw Object.assign(new Error(`audio context is ${ctx.state}`), { name: 'NotAllowedError' });
    const res = await resP;
    if (!res.ok) throw new Error(`speech HTTP ${res.status}`);
    const m = !s.timed && /upstream;dur=([\d.]+)/.exec(res.headers.get('server-timing') || ''); // the proxy's own time, for the latency log
    if (m) { s.timed = true; up({ type: 'audio', ev: 'timing', turnId: s.turnId, tabId: s.tabId, what: 'speech', ms: Math.round(+m[1]) }); }
    const reader = res.body.getReader();
    let carry = null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done || s.dead) break;
      s.bytes += value.length; s.chunks++;
      const { samples, rest } = globalThis.TT_PCM.toFloat(value, carry);
      carry = rest;
      if (samples.length) schedule(s, samples);
    }
  } catch (e) {
    if (s.dead) return;
    up({ type: 'audio', ev: 'stream-failed', turnId: s.turnId, tabId: s.tabId, played: s.played, message: `${e?.name}: ${e?.message}` });
    if (!s.played) kill(s); // nothing was heard: the worker plays the whole reply the old way
  }
}

function schedule(s, samples) {
  const ctx = audioCtx();
  const buf = ctx.createBuffer(1, samples.length, globalThis.TT_PCM.RATE);
  buf.copyToChannel(samples, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = s.rate;
  src.connect(ctx.destination);
  const at = Math.max(s.nextAt, ctx.currentTime + 0.03); // behind the last chunk; after a gap, a few ms from now
  src.start(at);
  s.nextAt = at + buf.duration / s.rate; // a slower chunk takes longer on the clock
  s.sources.add(src);
  src.onended = () => s.sources.delete(src);
  if (!s.played) { s.played = true; up({ type: 'audio', ev: 'playing', turnId: s.turnId, tabId: s.tabId, at: Date.now(), stream: true }); }
}

function speakEnd({ turnId }) {
  if (sess?.turnId === turnId) { sess.noMore = true; maybeEnd(sess); }
  return { ok: true };
}

function maybeEnd(s) {
  if (s.dead || !s.noMore || s.pending > 0 || s.ending) return;
  s.ending = true;
  if (!s.played) return void up({ type: 'audio', ev: 'stream-failed', turnId: s.turnId, tabId: s.tabId, played: false, message: 'the stream held no audio' });
  s.endTimer = setTimeout(() => { if (!s.dead) up({ type: 'audio', ev: 'ended', turnId: s.turnId, tabId: s.tabId, at: Date.now(), stream: true, bytes: s.bytes, chunks: s.chunks }); }, Math.max(0, (s.nextAt - audioCtx().currentTime) * 1000));
}

function kill(s) {
  s.dead = true;
  clearTimeout(s.endTimer);
  s.abort.abort();
  for (const x of s.sources) { try { x.stop(); } catch { /* already stopped */ } }
  s.sources.clear();
}
function speakStop() { if (sess) { kill(sess); sess = null; } return { ok: true }; }

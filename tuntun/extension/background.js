// Tuntun service worker: Alt+T, recording through the offscreen document, guide turns, reply speech, session memory,
// the right-click menu. Guide turns adapted from p3-dom-grounded-guide/extension/background.js;
// recording and playback ported from p7-onpage-voice/extension/background.js.
import { chat, speech, speechStreamRequest, transcribe, pack, parseReply, replyForHistory, systemPrompt, sourcesBlock, groundCheck, firstSentence, oneSentence, actionableKinds, SPEED, replyLang, PINNED_CHAT, PROXY_REASONING_EFFORT } from './llm.js';
import { record } from './observe.js';
import { fetchLinked, rankLinks, packSources, packHelp, site } from './sources.js';
import './i18n.js';
import './redact.js';
const { t: tr, getLang, getPrefs } = globalThis.TT_I18N; // named tr: t is used as a tab variable below
const { redact, redactPrivate } = globalThis.TT_REDACT;

const HOSTS = [/^http:\/\/127\.0\.0\.1[:/]/, /^https:\/\/([a-z0-9-]+\.)*gov\.my\//i]; // = content_scripts matches
const onHost = (u) => !!u && HOSTS.some((r) => r.test(u));
const HISTORY = 10, AUTO_CAP = 5;

// Memory: chrome.storage.session (in memory, survives worker restarts, cleared when the browser closes).
const getS = async () => (await chrome.storage.session.get('guide')).guide || null;
const setS = async (guide) => { await chrome.storage.session.set({ guide }); pushFlow(guide); }; // every save updates the flow chip on the page (D4)
const cleanUrl = (u) => { try { const x = new URL(u); return redactPrivate(x.origin + x.pathname); } catch { return ''; } }; // no query: may hold personal data
const cleanAsk = (s, max = 500) => redactPrivate(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, max);
const toTab = (tabId, type, extra, frameId = 0) => chrome.tabs.sendMessage(tabId, { type, ...extra }, { frameId }).catch(() => null);
const tabFrames = new Map(); // tabId -> Set<frameId> of active *.gov.my subframes (no webNavigation permission needed)
chrome.tabs.onRemoved.addListener((tabId) => { tabFrames.delete(tabId); cancelTurn(tabId, 'tabclose', null); forgetTab(tabId); });
// A navigation (reload, link, Back) cancels the tab's turn when the tab starts loading, so it does not rely on the page's pagehide message [B2].
// Only the tab that owns a running turn, or the tab whose reply is playing (audioTab), is cancelled. Another tab loading leaves Tuntun's voice alone.
const ownsTurnOrAudio = (tabId) => running.has(tabId) || audioTab === tabId;
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading' && ownsTurnOrAudio(tabId)) cancelTurn(tabId, 'navigate', null);
});

// The thinking pill's status words (docs/ux-spec.md S07). Each is sent when its pipeline event happens, never from a timer, and logged with
// the event's name so a test can tell the words came from real events. The page reports back what it showed (tt:word).
//   hearing = the speech-to-text request is sent, reading = the page map is being read, checking = a pack or linked page is really being fetched,
//   thinking = the chat request is sent (the model is reasoning), answering = the first answer text arrived, newpage = an automatic turn starts after navigation.
const wordLog = []; // { event, word, t } as sent, { kind: 'shown', word, t } as shown by the page
const altLog = []; // one row per Alt+T or dock use, from the page: { path, result, ms, ... }
const note = (log, row) => { log.push(row); if (log.length > 60) log.shift(); };
const sayWord = (tabId, word, event = word) => { note(wordLog, { event, word, t: Date.now() }); return toTab(tabId, 'tt:status', { kind: 'word', word }); };

// Do not depend on window focus (a focused DevTools or popup window broke this in P3).
async function pickTab() {
  const s = await getS();
  const tabs = (await chrome.tabs.query({ active: true, windowType: 'normal' })).filter((t) => onHost(t.url));
  const t = tabs.find((x) => x.id === s?.tabId) ?? tabs[0];
  if (!t) throw new Error(tr(await getLang(), 'noTab'));
  return t;
}

async function getMap(tabId) {
  let top;
  try { top = await chrome.tabs.sendMessage(tabId, { type: 'tt:map' }, { frameId: 0 }); }
  catch (e) { throw new Error(tr(await getLang(), 'notLoaded', { msg: e.message })); }
  const subs = [...(tabFrames.get(tabId) || [])];
  if (!subs.length) return top;
  const subMaps = [];
  for (const frameId of subs) {
    const map = await chrome.tabs.sendMessage(tabId, { type: 'tt:map' }, { frameId }).catch(() => null);
    if (map?.text) subMaps.push({ frameId, map });
    else tabFrames.get(tabId)?.delete(frameId);
  }
  if (!subMaps.length) return top;
  const frameRoutes = new Map();
  let nextId = (top.count || 0) + (top.textCount || 0);
  const topLines = top.text.split('\n').filter((l) => !/^f\d+ iframe cross-origin /.test(l));
  let budget = Math.max(0, 16000 - topLines.join('\n').length);
  for (const { frameId, map } of subMaps) {
    for (const line of map.text.split('\n').slice(1)) {
      const m = /^(\d+) (.*)$/.exec(line);
      if (!m) continue;
      const globalId = String(++nextId);
      const out = `${globalId} ${m[2]}`;
      if (out.length + 1 > budget) break;
      budget -= out.length + 1;
      topLines.push(out);
      frameRoutes.set(globalId, { frameId, localId: m[1] });
    }
  }
  return {
    ...top,
    text: topLines.join('\n'),
    authGate: !!(top.authGate || subMaps.some((x) => x.map.authGate)),
    links: [...(top.links || []), ...subMaps.flatMap((x) => x.map.links || [])].slice(0, 400),
    frameRoutes,
  };
}

// One queue for every model call. Each ask captures the tab's epoch when it is queued (see ask); this queue itself has no cancel.
let queue = Promise.resolve();
function serial(fn) { const p = queue.then(fn); queue = p.catch(() => {}); return p; }

// ---------- cancel (D1) ----------
// epoch[tabId] goes up by one on every cancel. It is kept in memory only, so a missing value counts as 0 [hunt N8].
// Each running turn has a context: its epoch, one AbortController, and stale(), which is true once either has changed.
const epoch = {};
const epochOf = (tabId) => epoch[tabId] || 0;
const running = new Map(); // tabId -> Set of the turn contexts that are running now
const cancelLog = []; // { tabId, reason, keyAt, stoppedAt }, newest last (self.tt.cancelLog)
let audioTab = null; // the tab whose reply was last sent to the speaker; audio is global, so this tab owns it until a cancel stops it
const abortErr = () => new DOMException('cancelled', 'AbortError');
const CANCEL_REASONS = new Set(['esc', 'abandon', 'newask', 'click', 'navigate', 'dismiss']); // the reasons a page may send
function openCtx(tabId, ep = epochOf(tabId)) {
  const ctrl = new AbortController();
  const ctx = { tabId, epoch: ep, ctrl, signal: ctrl.signal, reason: null, stale: () => ctrl.signal.aborted || epochOf(tabId) !== ep };
  if (!running.has(tabId)) running.set(tabId, new Set());
  running.get(tabId).add(ctx);
  return ctx;
}
function closeCtx(ctx) {
  const set = running.get(ctx.tabId);
  if (!set) return;
  set.delete(ctx);
  if (!set.size) running.delete(ctx.tabId);
}
// Throws once a cancel has come in. The turn stops at its next await, and sends nothing after that point.
const check = (ctx) => { if (ctx.stale()) throw abortErr(); };
// Stop all Tuntun audio now. It goes straight to the offscreen document: a cancel must never start that document.
const stopAudio = () => chrome.runtime.sendMessage({ target: 'offscreen', type: 'stopPlay' }).catch(() => null);
// Cancel the tab's turn, and all Tuntun audio (audio is global). The first two steps run before any await.
function cancelTurn(tabId, reason, keyAt) {
  epoch[tabId] = epochOf(tabId) + 1;
  const sentAt = Date.now();
  const stopped = stopAudio();
  chrome.tts.stop();
  for (const ctx of running.get(tabId) || []) { ctx.reason = reason; ctx.ctrl.abort(); }
  audioTab = null; // the stop above silences all audio
  const entry = { tabId, reason, keyAt, stoppedAt: null };
  cancelLog.push(entry);
  if (cancelLog.length > 50) cancelLog.shift();
  if (reason === 'abandon' || reason === 'dismiss') endFlow(tabId);
  if (reason === 'dismiss') dropCard(tabId); // the chip's ✕ drops the checklist card too (D4)
  stopped.then((r) => { entry.stoppedAt = r?.stoppedAt ?? sentAt; console.log('[tt-cancel] ' + JSON.stringify(entry)); });
  return entry;
}
// The flow ends: no more automatic turns. The checklist card stays (only the card's own close drops it).
async function endFlow(tabId) {
  const s = await getS();
  if (!s || s.tabId !== tabId) return;
  s.done = true;
  delete s.expectNav;
  await setS(s);
  toTab(tabId, 'tt:flow', { active: false });
}
// A closed tab drops its card. It drops the flow only when the flow was on that tab (B4).
async function forgetTab(tabId) {
  if ((await getS())?.tabId === tabId) await chrome.storage.session.remove('guide');
  await dropCard(tabId);
}
async function dropCard(tabId) {
  const { cards = {} } = await chrome.storage.session.get('cards');
  if (cards[tabId]) { delete cards[tabId]; await chrome.storage.session.set({ cards }); }
}

// ---------- step flow (Phase 2, D4) ----------
// s.flow is true while a flow runs. The chip shows its text on the flow's tab. Every save sends the page the chip only when it changed.
const FLOW_CUT = 28;
const cut = (x) => (x.length > FLOW_CUT ? x.slice(0, FLOW_CUT) + '…' : x);
const pausedNow = (s) => !!(s.paused && s.expectNav && Date.now() - s.expectNav.at < s.expectNav.ttl);
async function flowView(s) {
  if (!s || s.done || !s.flow) return { active: false };
  const lang = await getLang();
  if (pausedNow(s)) return { active: true, n: null, total: null, text: tr(lang, 'authWait'), paused: true };
  if (s.step) return { active: true, n: s.step.n, total: s.step.total, text: `${tr(lang, 'stepOf', { n: s.step.n, total: s.step.total })} · ${cut(s.step.text)}`, paused: false };
  return { active: true, n: null, total: null, text: [s.chip?.label, s.chip?.name && cut(s.chip.name)].filter(Boolean).join(' · '), paused: false };
}
let flowQ = Promise.resolve(), lastFlow = null; // lastFlow: { tabId, key } of the chip the page was last sent
function pushFlow(s) {
  flowQ = flowQ.then(async () => {
    const tabId = s?.tabId ?? null, next = await flowView(s), key = JSON.stringify(next);
    if (lastFlow && lastFlow.tabId !== tabId) toTab(lastFlow.tabId, 'tt:flow', { active: false }); // the flow moved to another tab
    if (tabId == null) return void (lastFlow = null);
    if (lastFlow?.tabId === tabId && lastFlow.key === key) return;
    lastFlow = { tabId, key };
    toTab(tabId, 'tt:flow', next);
  }).catch((e) => console.warn('[tuntun] flow:', e?.message));
}
// An interactive pointer starts the flow and sets the chip's label. A reply with no such pointer is a miss; two misses in a row end the flow (D4).
async function flowAfter(tabId, pointed) {
  const s = await getS();
  if (!s || s.tabId !== tabId) return;
  if (pointed?.ok && pointed.interactive) { s.flow = true; s.misses = 0; s.chip = { label: pointed.label || '', name: pointed.name || '' }; }
  else { s.misses = (s.misses || 0) + 1; if (s.flow && s.misses >= 2) { s.flow = false; s.done = true; } }
  await setS(s);
}
// Reads the page map line of a POINT id: an element line, or a text line ("12 text ...").
const isElementLine = (mapText, id) => { const l = String(mapText || '').split('\n').find((x) => x.startsWith(`${id} `)); return !!l && !l.startsWith(`${id} text `); };
// Every ask and automatic turn runs here, in the queue. Its epoch is read when it is queued, so a cancel that comes while it waits
// makes it return at once and it never blocks the queue [hunt A3].
function ask(tabId, fn) {
  const ep = epochOf(tabId);
  return serial(async () => {
    if (epochOf(tabId) !== ep) return;
    const ctx = openCtx(tabId, ep);
    try { return await fn(ctx); }
    catch (e) { if (!ctx.stale()) await reportError(tabId, e); } // an aborted turn is not an error (A3)
    finally { closeCtx(ctx); }
  });
}

// ---------- latency log (L1) ----------
// Every turn has a turnId. Stages are stored as ms since the user finished asking (Space released, silence, Alt+T again, or Enter),
// so the log holds stage names and numbers only: no question, transcript or reply text. The last 50 turns are kept.
//   transcript   speech-to-text came back (voice turns only)
//   reasoning    the first reasoning (thinking) text arrived from the model, before any answer text
//   reply        the first text of the chat reply arrived (the reply streams in; it is still being written)
//   replyDone    the whole chat reply has arrived (the last of up to two passes)
//   ttsRequest   the first text-to-speech request was sent (after the first complete sentence, when speech streams)
//   audioPlaying the audio started: the element fired 'playing', or the first PCM chunk was scheduled (the buddy starts its flight then)
//   audioEnded   the speech ended (the bubble fades 4 s later)
//   ring         the buddy landed and the corner marks were drawn on the page (the stage keeps its CR-02 name so old logs compare)
// up.{transcribe,chat,speech} = the proxy's own "upstream" time from its Server-Timing header.
const ONCE = new Set(['reply', 'ttsRequest', 'reasoning']); // with two passes or two speech parts, only the first time counts
const newTurnId = () => crypto.randomUUID().slice(0, 8);
let latQ = Promise.resolve();
function lat(turnId, stage, { at = Date.now(), kind, up } = {}) {
  if (!turnId) return;
  latQ = latQ.then(async () => {
    const { latencyLog = [] } = await chrome.storage.session.get('latencyLog');
    let r = latencyLog.find((x) => x.turnId === turnId);
    if (!r) {
      r = { turnId, kind: kind || '', t0: at, ms: {}, up: {} };
      latencyLog.push(r);
      if (latencyLog.length > 50) latencyLog.shift();
    }
    if (kind) r.kind = kind;
    if (up) Object.assign(r.up, up);
    if (stage === 'release') { r.t0 = at; r.ms.release = 0; }
    else if (stage === 'noRing' || stage === 'noAudio') r[stage] = true; // nothing to wait for: no target, or voice off or failed
    else if (stage) { if (ONCE.has(stage) && r.ms[stage] != null) return; r.ms[stage] = at - r.t0; }
    if (!r.logged && (r.ms.ring != null || r.noRing) && (r.ms.audioPlaying != null || r.noAudio)) {
      r.logged = true;
      console.info('[tuntun-latency]', JSON.stringify(r));
    }
    await chrome.storage.session.set({ latencyLog });
  }).catch((e) => console.error('latency log', e));
}
const upTo = (turnId) => (what, ms) => lat(turnId, null, { up: { [what]: ms } }); // the proxy's own upstream time

// ---------- errors (S20, S23-S25) ----------
// The page shows one of: network (cannot reach, 5xx), ratelimit (429), generic. Never the raw message.
async function reportError(tabId, e) {
  console.warn('[tuntun]', e?.message || e);
  const status = e?.status;
  const kind = status === 429 ? 'ratelimit' : status === 401 ? 'access' : (e instanceof TypeError || status >= 500 || e?.name === 'TimeoutError') ? 'network' : 'generic';
  await toTab(tabId, 'tt:error', { kind, retryAfter: status === 429 ? e.retryAfter || 60 : 0 });
}

// ---------- reply speech ----------
// The reply text goes to text-to-speech the moment it arrives. The offscreen document plays it; when the audio element fires
// 'playing' the page is told to fly the buddy (C2). If speech fails, the page shows the spoken text and chrome.tts reads it.
async function toBase64(blob) {
  const u8 = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
// The overlay's look: tokens.css and the bundled fonts, read from the extension package and sent to the content script, which draws them in
// its shadow root. They go through a message, not web_accessible_resources, so no web page can load or probe them.
const FONTS = [['Tuntun Poppins', '400', 'Poppins-Regular.woff2'], ['Tuntun Poppins', '500', 'Poppins-Medium.woff2'], ['Tuntun Poppins', '600', 'Poppins-SemiBold.woff2'], ['Tuntun Lora', '400 700', 'Lora-wght.woff2']];
let assetsP = null;
const assets = () => (assetsP ??= (async () => {
  const get = (f) => fetch(chrome.runtime.getURL(f));
  const css = await (await get('tokens.css')).text();
  const fonts = await Promise.all(FONTS.map(async ([family, weight, file]) => ({ family, weight, b64: await toBase64(await (await get(`fonts/${file}`)).blob()) })));
  return { css, fonts };
})().catch((e) => { assetsP = null; throw e; }));

// Voice speed (options page, voiceSpeed) is SPEED in llm.js.
const speedRate = async () => SPEED[(await chrome.storage.local.get({ voiceSpeed: 'fast' })).voiceSpeed] ?? 1;

async function speakReply(text, turnId, tabId, lang, ctx) {
  try {
    lat(turnId, 'ttsRequest');
    const blob = await speech(text, { onTiming: upTo(turnId), signal: ctx.signal });
    check(ctx);
    audioTab = tabId;
    const r = await toOff({ type: 'play', base64: await toBase64(blob), mime: blob.type || 'audio/mpeg', turnId, tabId, rate: await speedRate() });
    if (ctx.stale()) { stopAudio(); throw abortErr(); } // the play message may have landed after a cancel
    if (r?.error) throw new Error(`${r.error.name}: ${r.error.message}`);
  } catch (e) {
    if (ctx.stale()) throw abortErr(); // a cancelled reply is never spoken: no fallback, no chrome.tts (A3)
    console.warn('[tuntun] speech failed:', e.message);
    audioFailed(turnId, tabId);
    chrome.tts.speak(text, { lang: tr(lang, 'ttsLang') });
  }
}
function audioFailed(turnId, tabId) {
  lat(turnId, 'noAudio');
  toTab(tabId, 'tt:audio-failed', { turnId });
}

// ---------- streamed speech (C3) ----------
// One speech object per reply. While the reply streams in, feed() starts the voice with the first complete sentence; finish() sends
// the rest. The offscreen document plays both as raw PCM, back to back. Without a speech stream (the mock provider) or when it fails
// before anything was heard, finish() falls back to speakReply(): the whole text as one MP3 request. A part that fails after
// the voice has started is dropped: the card and the bubble hold everything the user must act on (C8), the voice only adds to it.
// Below the Fast speed no stream starts at all: Web Audio changes pitch with speed, so the reply waits and plays as one MP3 (speakReply).
const speeches = new Map(); // turnId -> speech object; the last few
function makeSpeech(turnId, tabId, lang, selText = null, ctx) {
  const st = { turnId, tabId, first: '', parts: 0, played: false, failed: false, noStream: false, fellBack: false, full: null, dead: false, q: Promise.resolve() };
  speeches.set(turnId, st);
  if (speeches.size > 5) speeches.delete(speeches.keys().next().value);
  const fallBack = () => {
    if (st.fellBack || st.dead || ctx.stale()) return;
    st.fellBack = true;
    if (st.parts) toOff({ type: 'speak-stop' }).catch(() => {}); // only if a stream was started
    speakReply(st.full, turnId, tabId, lang, ctx).catch(() => {}); // a cancelled reply rejects here, on purpose: nothing else to do
  };
  st.send = (text) => (st.q = st.q.then(async () => {
    if (st.dead || st.noStream || st.failed || ctx.stale()) return;
    const rate = await speedRate();
    if (ctx.stale()) return;
    if (rate !== 1) { st.noStream = true; return; } // below Fast, Web Audio would change the pitch: the reply waits for one MP3
    const req = await speechStreamRequest(text);
    if (ctx.stale()) return;
    if (!req) { st.noStream = true; return; }
    lat(turnId, 'ttsRequest');
    audioTab = tabId;
    await toOff({ type: 'speak-stream', turnId, tabId, part: st.parts++, url: req.url, init: req.init, rate: await speedRate() });
    if (ctx.stale()) stopAudio(); // a cancel that came during the request: the stream it started is stopped
  }).catch((e) => { if (ctx.stale()) return; console.warn('[tuntun] speech stream request failed:', e?.message); st.failed = true; }));
  // Called with the reply so far, as it grows. Starts the voice once the first sentence is whole and the reply is grounded.
  st.feed = (raw, sources) => {
    if (st.first || st.dead || ctx.stale()) return;
    const sentence = firstSentence(raw);
    if (!sentence || !groundCheck(parseReply(raw.replace(/\[[^\]]*$/, '')), sources, undefined, selText).ok) return;
    st.first = sentence;
    st.send(sentence);
  };
  st.finish = async (full) => {
    st.full = full;
    if (ctx.stale()) return;
    if (!st.first) st.send(full);
    else { const rest = full.startsWith(st.first) ? full.slice(st.first.length).trim() : ''; if (rest) st.send(rest); }
    await st.q;
    if (st.dead || ctx.stale()) return;
    if (st.noStream || (st.failed && !st.played)) return fallBack();
    await toOff({ type: 'speak-end', turnId });
  };
  st.streamFailed = (played) => { // the offscreen document reports a failed stream
    if (played) return void console.warn('[tuntun] the speech stream broke after the voice had started');
    st.failed = true;
    if (st.full != null) fallBack(); // finish() has already run; otherwise finish() sees st.failed
  };
  st.cancel = () => { // this reply is not going to be shown (ungrounded): stop whatever has started
    st.dead = true;
    if (st.parts) toOff({ type: 'speak-stop' }).catch(() => {});
  };
  return st;
}

// ---------- offscreen document: microphone and playback ----------
let creating = null;
async function ensureOffscreen() {
  if ((await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length) return;
  creating ??= chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: ['USER_MEDIA', 'AUDIO_PLAYBACK'],
    justification: 'Record the question after the user presses Alt+T, and play the spoken reply, without opening a tab.',
  }).finally(() => { creating = null; });
  await creating;
}
// The offscreen document may exist a moment before its script listens, so a message that finds no receiver is tried again.
async function toOff(msg) {
  await ensureOffscreen();
  for (let i = 0; ; i++) {
    try { return await chrome.runtime.sendMessage({ target: 'offscreen', ...msg }); }
    catch (e) { if (i >= 8 || !/Receiving end does not exist/.test(e?.message)) throw e; await new Promise((r) => setTimeout(r, 100)); }
  }
}

let rec = null; // { tabId } while the microphone is open
let recQ = Promise.resolve(); // start, hold and stop run in the order they were sent
const recSerial = (fn) => (recQ = recQ.then(fn, fn));

const fromOffscreen = (sender) => sender.id === chrome.runtime.id && !!sender.url?.startsWith(chrome.runtime.getURL('offscreen.html'));

function onOffscreen(m) {
  if (m.type === 'rms') { if (rec) toTab(rec.tabId, 'tt:rms', { v: m.v }); }
  else if (m.type === 'rec-done') {
    const r = rec; rec = null;
    if (!r || m.cancelled) return;
    if (m.stopReason === 'nospeech') return void toTab(r.tabId, 'tt:error', { kind: 'nospeech' });
    toTab(r.tabId, 'tt:stopped'); // the page may still show 'listening' (silence stopped the recorder, not the user)
    voiceTurn(r.tabId, m);
  } else if (m.type === 'audio') {
    audioEvents.push({ ev: m.ev, turnId: m.turnId, at: m.at ?? Date.now(), stream: !!m.stream, bytes: m.bytes, chunks: m.chunks, message: m.message, played: m.played });
    if (audioEvents.length > 40) audioEvents.shift();
    if (m.ev === 'playing') { if (m.stream) { const st = speeches.get(m.turnId); if (st) st.played = true; } toTab(m.tabId, 'tt:go', { turnId: m.turnId }); lat(m.turnId, 'audioPlaying', { at: m.at }); }
    else if (m.ev === 'ended') { toTab(m.tabId, 'tt:speech-end', { turnId: m.turnId }); lat(m.turnId, 'audioEnded', { at: m.at }); }
    else if (m.ev === 'timing') lat(m.turnId, null, { up: { [m.what]: m.ms } });
    else if (m.ev === 'stream-failed') { console.warn('[tuntun] speech stream failed:', m.message); speeches.get(m.turnId)?.streamFailed(!!m.played); }
    else if (m.ev === 'error') audioFailed(m.turnId, m.tabId);
  }
}
const audioEvents = []; // the last audio events from the offscreen document (tests read them through self.tt)

const b64ToBlob = (b64, mime) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: mime });

// A recorded question: speech-to-text, then a guide turn. The latency clock starts when the recording stopped.
function voiceTurn(tabId, m) {
  const turnId = newTurnId();
  lat(turnId, 'release', { at: m.tStop, kind: 'voice' });
  ask(tabId, async (ctx) => {
    sayWord(tabId, 'hearing', 'stt-request');
    const text = cleanAsk(await transcribe(b64ToBlob(m.base64, m.mime), { onTiming: upTo(turnId), signal: ctx.signal }), Infinity);
    check(ctx);
    lat(turnId, 'transcript');
    if (!text) return void (await toTab(tabId, 'tt:error', { kind: 'nospeech' }));
    await toTab(tabId, 'tt:status', { kind: 'thinking' });
    check(ctx);
    await remember({ question: text, tabId, mode: 'voice' });
    check(ctx);
    return turn({ question: text, tabId, turnId, mode: 'voice', ctx });
  });
}

// "Try again" after a network error resends the last question without recording again.
const remember = (ask) => chrome.storage.session.set({ lastAsk: ask });

// ---------- sources (C6) ----------
// A reply may state a fact only from: (1) the page (its map and text), (2) official pages the page links to, on the same host,
// (3) the knowledge pack. The first pass gives the model the page and the pack, which cost no waiting. Only when that pass finds no
// answer does the worker fetch the linked pages (second pass), so a question the page already answers never waits for a fetch.
const hostOfUrl = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };

// The pack for a host, kept for the session so only the first turn waits for it. A failed fetch is not retried for a minute.
async function getPackFor(host, onFetch, ctx) {
  if (!host) return null;
  const mock = (await chrome.storage.local.get({ provider: 'openai-compatible' })).provider === 'mock'; // tests change the mock pack between turns
  check(ctx);
  const { packCache = {} } = mock ? {} : await chrome.storage.session.get('packCache');
  check(ctx);
  const hit = packCache[host];
  if (hit && Date.now() - hit.at < (hit.pk ? 600000 : 60000)) return hit.pk;
  // The status word is for a real fetch: against the mock provider, only a run that has a mock pack to load.
  if (!mock || (await chrome.storage.local.get({ mockPack: null })).mockPack) onFetch();
  let pk = null, fromFallback = false;
  try { pk = await pack(host, { signal: ctx.signal }); } catch (e) { check(ctx); console.warn('[tuntun] knowledge pack:', e.message); } // a cancelled fetch is not cached as a failure
  check(ctx);
  if (!mock && site(host) === 'hasil.gov.my' && !pk?.entries?.some((e) => e.id === 'lhdn-be-reliefs')) {
    try {
      const fb = await (await fetch(chrome.runtime.getURL('pack-fallback.json'))).json();
      if (!pk?.entries?.length) { pk = fb; fromFallback = true; }
      else { const have = new Set(pk.entries.map((e) => e.id)); pk.entries.push(...fb.entries.filter((e) => !have.has(e.id))); }
    } catch (e) { console.warn('[tuntun] pack fallback:', e.message); }
  }
  check(ctx);
  if (!mock && !fromFallback) {
    const cur = (await chrome.storage.session.get('packCache')).packCache || {};
    check(ctx);
    cur[host] = { at: Date.now(), pk };
    await chrome.storage.session.set({ packCache: cur });
  }
  return pk;
}

// ---------- one guide turn ----------
// question = user's words; sel = explain the selected text (ring on it).
// Every turn is recorded once in the diagnostics log (observe.js), on every exit: a reply, not found, a reset or an error.
async function turn(args) {
  const ctx = args.ctx ?? openCtx(args.tabId); // a direct call (tests) gets its own context
  const obs = {
    id: args.turnId ?? null, time: new Date().toISOString(), mode: args.mode || (args.sel ? 'explain' : 'typed'), input: args.question ?? null,
    model: null, reasoningEffort: PROXY_REASONING_EFFORT, replyLang: null, sttLang: null, speakLang: null,
    page: null, intent: null, raw: null, parsed: null, timing: null, errors: [], passes: 0,
  };
  try { return await runTurn({ ...args, ctx }, obs); }
  catch (e) {
    if (ctx.stale()) obs.cancelled = ctx.reason || 'stale'; // a cancelled turn is not an error (N4)
    else obs.errors.push(String(e?.message || e));
    throw e;
  }
  finally { record(obs); if (!args.ctx) closeCtx(ctx); } // never rejects: observe.js catches its own errors, so the reply is never held up
}

// The source ids of a reply: S1 or S2 (a listed source), page, url:<host> (a link that is not listed), or bad.
const srcIds = (s) => (!s ? [] : s.ref ? [s.ref] : s.page ? ['page'] : s.url ? [`url:${hostOfUrl(s.url)}`] : ['bad']);
// The page map line of the id the reply pointed at: its role and accessible name (or text), 80 characters at most.
function pointTarget(mapText, id) {
  if (id == null) return { role: null, label: null };
  const line = String(mapText || '').split('\n').find((l) => l.startsWith(`${id} `)) || '';
  const m = /^\d+ (\S+)(?: "([^"]*)")?/.exec(line);
  return m ? { role: m[1], label: (m[2] ?? '').slice(0, 80) } : { role: null, label: null };
}
function parsedForLog(p, grounded, mapText) {
  return {
    view: p.view, viewTag: p.viewTag, srcIds: srcIds(p.src),
    point: { id: p.point?.id ?? null, ...pointTarget(mapText, p.point?.id), pointTag: p.pointTag, resolved: null },
    noSrc: p.noSrc, grounded: grounded.ok ? 'yes' : grounded.why,
    backstop: p.backstops ? 'yes' : 'no', backstopKinds: p.backstopKinds,
  };
}

async function runTurn({ question, tabId, turnId, sel = false, mode, ctx }, obs) {
  const lang = await getLang(); check(ctx);
  const reply = await replyLang(); check(ctx); // the reply text, the reply voice (replyLang, popup); the menu language `lang` stays for the UI strings
  const prefs = await getPrefs(); check(ctx);
  const tab = tabId != null ? await chrome.tabs.get(tabId) : await pickTab(); check(ctx);
  const host = hostOfUrl(tab.url);
  sayWord(tab.id, 'reading', 'read-page');
  const [map, pk] = await Promise.all([getMap(tab.id), getPackFor(host, () => sayWord(tab.id, 'checking', 'fetch-pack'), ctx)]); check(ctx);
  const cfgNow = await chrome.storage.local.get({ provider: 'openai-compatible', chatModel: '' }); check(ctx);
  obs.model = cfgNow.provider === 'mock' ? 'mock' : cfgNow.chatModel || PINNED_CHAT; // an empty chatModel means the proxy's pinned model
  obs.replyLang = reply; obs.sttLang = obs.mode === 'voice' ? reply : null; obs.speakLang = prefs.voice ? reply : null;
  obs.page = { host, chars: map.text.length };
  let s = await getS(); check(ctx);
  if (!s || s.done) {
    s = { goal: question, turns: s?.turns ?? [], step: null, done: false, autoCount: 0 }; // new goal keeps earlier turns as history
  }
  // Asks from the page bring their own turnId and release time.
  if (!turnId) { turnId = newTurnId(); lat(turnId, 'release', { kind: sel ? 'explain' : 'direct' }); }
  obs.id = turnId;
  s.tabId = tab.id;
  s.lastDoc = map.doc;
  if (mode !== 'auto') s.autoCount = 0;
  if ((mode === 'auto' || mode === 'next') && map.authGate) {
    // Sign-in is the user's to do: no bubble and no voice. The chip says so, and a navigation off this page resumes the flow (D6).
    s.paused = 'auth';
    s.expectNav = { at: Date.now(), ttl: 600000, href: '', fromUrl: bare(map.url), tabId: tab.id };
    await setS(s); check(ctx);
    await toTab(tab.id, 'tt:clear'); // the status word of this automatic turn goes too: the page stays quiet
    lat(turnId, 'noAudio'); lat(turnId, 'noRing');
    return { paused: 'auth' };
  }
  delete s.paused; // a turn that runs is not paused
  const url = cleanUrl(map.url), title = map.title;
  const text = question;
  if (!sel) { await toTab(tab.id, 'tt:status', { kind: 'thinking' }); check(ctx); }
  const selText = sel ? question : null; // an explain turn: the selected text is part of the question, and counts as this page
  const history = s.turns.filter((t) => t.role === 'user' || t.role === 'assistant').slice(-HISTORY)
    .map((t) => ({ role: t.role, content: t.role === 'assistant' ? t.raw ?? t.text : t.text }));
  s.turns.push({ role: 'user', text, url, title, ts: Date.now() }); // never the page map
  await setS(s); check(ctx);
  const messagesFor = (sources) => [
    { role: 'system', content: systemPrompt(reply) }, ...history,
    { role: 'user', content: `PAGE: ${title} ${url}\nPAGE MAP:\n${map.text}\n\n${sourcesBlock(sources)}\n\n${text}` },
  ];

  // Pass 1: the page and the pack. Pass 2 (only if pass 1 found no answer): linked pages first, then the pack.
  const packSrc = packSources(pk);
  let sources = packSrc, p = null, speaker = null, grounded = null;
  for (let pass = 1; pass <= 2; pass++) {
    speaker = prefs.voice ? makeSpeech(turnId, tab.id, reply, selText, ctx) : null;
    const live = livePartial(tab.id, turnId, prefs, selText);
    let answering = false; // the first answer text of this pass switches the word from thinking to answering
    sayWord(tab.id, 'thinking', 'chat-request');
    const passT0 = Date.now(), passFirst = { at: 0 }; // the log's timing: from this pass's chat request
    obs.passes = pass;
    try {
      const raw = await chat(messagesFor(sources), {
        onTiming: upTo(turnId),
        onReasoning: () => lat(turnId, 'reasoning'),
        onDelta: (soFar) => {
          lat(turnId, 'reply');
          passFirst.at ||= Date.now();
          if (!answering && soFar.trim()) { answering = true; sayWord(tab.id, 'answering', 'first-content'); }
          speaker?.feed(soFar, sources); live(soFar, sources);
        },
        signal: ctx.signal,
      });
      check(ctx);
      p = parseReply(raw);
      obs.raw = raw; obs.intent = p.intent;
      obs.timing = { firstTokenMs: passFirst.at ? passFirst.at - passT0 : null, fullMs: Date.now() - passT0 };
      lat(turnId, 'replyDone'); // the end of the last pass: the whole reply is here
    } catch (e) { speaker?.cancel(); if (!ctx.stale()) await toTab(tab.id, 'tt:clear'); throw e; } // a cancelled turn never clears a newer answer
    await partialQ; check(ctx); // a partial bubble update must not arrive after the answer
    grounded = groundCheck(p, sources, map.text, selText); // the page map tells groundCheck whether the pointer is on a text line
    if (grounded.ok) break;
    speaker?.cancel();
    if (pass === 2) break;
    const picks = rankLinks(map.links, question, tab.url);
    if (!picks.length) break;
    sayWord(tab.id, 'checking', 'fetch-linked'); // while the linked pages are fetched
    const linked = await fetchLinked(map.links, question, tab.url, { signal: ctx.signal });
    check(ctx);
    if (!linked.length) break;
    sources = [...linked, ...packSrc];
  }

  obs.parsed = parsedForLog(p, grounded, map.text);
  if (!grounded.ok) {
    return notFound({ s, tab, lang, prefs, turnId, host, pk, url, title, sel, obs, ctx });
  }
  // The source the card or the bubble shows (S12): our date, the source's title and never its address, never the model's.
  let shownSrc = null;
  if (grounded.src) {
    const used = grounded.src.url ? sources.find((x) => x.url === grounded.src.url) : null;
    shownSrc = used?.title ? { ...grounded.src, title: shortTitle(used.title) } : grounded.src;
  }
  if (p.backstops) console.info('[tuntun] view backstop: highlight forced to card (' + p.backstopKinds.join(', ') + ')');
  if (p.card && shownSrc) p.card.src = shownSrc;
  // An element pointer (D7, B1, D8): the bubble shows the label, a fact goes to a card with its source, and the spoken part is one sentence.
  const elPoint = !sel && !!p.point && isElementLine(map.text, p.point.id);
  // B1 (owner decision 2026-12-07): a card needs a real fact in SHOW (amount, date, duration, %, document list) or more than one SHOW line. A step alone makes no card; the flow chip carries it.
  if (elPoint) {
    const fact = p.show.length > 1 || actionableKinds(p.show, null).length > 0;
    if (!fact) { p.card = null; p.view = 'label'; } // the bubble shows the label, not a card
    else if (!p.card) p.card = { title: p.show[0] || '', items: p.show.slice(1), src: shownSrc };
    p.speak = oneSentence(p.speak);
  }

  // Voice leads (C2): the voice is already on its way (it starts with the first sentence); this sends the rest of the reply.
  if (prefs.voice && p.speak) speaker.finish(p.speak).catch((e) => console.warn('[tuntun] speech:', e?.message)); else lat(turnId, 'noAudio');
  s = await getS(); check(ctx);
  if (!s) return { reset: true }; // the conversation was reset during the call
  // text = what is spoken (SPEAK); raw = the reply in SHOW/SPEAK form, so later turns see the format. No pointing tags, no page map.
  s.turns.push({ role: 'assistant', text: p.speak, raw: replyForHistory(p, grounded?.src), show: p.show, turnId, url, title, ts: Date.now(), ...(p.step && { step: p.step }), ...(p.done && { done: true }) });
  if (p.step) s.step = p.step; // the chip shows the last reply's step; a reply without one clears it
  else s.step = null;
  if (p.done) { s.done = true; s.flow = false; }
  await setS(s); check(ctx);
  // What the page draws: SHOW or SPEAK in the bubble (content.js picks by the voice and captions settings), and a card. With no card, src is the source line the bubble ends with.
  const present = { turnId, voice: prefs.voice && !!p.speak, showText: p.showText, speak: p.speak, card: p.card, view: p.view, step: p.step, ...(p.submenu && { submenu: p.submenu }), src: p.card || elPoint ? null : shownSrc };
  let pointed = null;
  const route = !sel && p.point ? map.frameRoutes?.get(String(p.point.id)) : null;
  if (route) {
    pointed = await toTab(tab.id, 'tt:point', { ...p.point, id: route.localId, ...present, voice: false, card: null, showText: '', speak: '' }, route.frameId) ?? { ok: false, error: 'no answer from the frame' };
    check(ctx);
    await toTab(tab.id, 'tt:say', present);
  } else if (!sel && p.point) {
    pointed = await toTab(tab.id, 'tt:point', { ...p.point, ...present }) ?? { ok: false, error: 'no answer from the page' };
    check(ctx);
    if (!pointed.ok) await toTab(tab.id, 'tt:say', present);
  } else await toTab(tab.id, 'tt:say', { ...present, sel }); // nothing to point at: show the words (and ring the selection, for an explain turn)
  if (pointed) obs.parsed.point.resolved = pointed.ok; // the page found the element or text line the reply pointed at
  if (!(pointed?.ok || sel)) lat(turnId, 'noRing'); // otherwise the page reports 'landed' when the buddy arrives
  if (!p.done) await flowAfter(tab.id, pointed);
  return { parsed: p, pointed };
}

// While the reply streams in, a reader who has voice off or captions on sees the spoken text grow in the bubble (S11).
// Only text that is already allowed (grounded so far) is shown, and at most about 12 updates a second.
let partialQ = Promise.resolve();
function livePartial(tabId, turnId, prefs, selText = null) {
  if (prefs.voice && !prefs.captions) return () => {};
  let last = '', at = 0;
  return (soFar, sources) => {
    const p = parseReply(soFar.replace(/\[[^\]]*$/, ''));
    if (!p.spoken || p.spoken === last || p.view !== 'label' || Date.now() - at < 80 || !groundCheck(p, sources, undefined, selText).ok) return;
    last = p.spoken; at = Date.now();
    partialQ = partialQ.then(() => toTab(tabId, 'tt:partial', { turnId, text: p.spoken }));
  };
}

// The name a card shows for its source: the page title up to its first ": " or " - " or " | ", cut at a word if still over 60 characters.
function shortTitle(title) {
  const t = String(title).split(/:\s|\s[-–|]\s/)[0].trim();
  return t.length <= 60 ? t : t.slice(0, 60).replace(/\s+\S*$/, '') + '…';
}

// S15: no source supports an answer. Say so in the words the page speaks, and point at the page's own help or contact link.
// With no such link, show the agency's help page from the pack as a link the user can click. Never a guess from memory.
async function notFound({ s, tab, lang, prefs, turnId, host, pk, url, title, sel, obs, ctx }) {
  const help = await toTab(tab.id, 'tt:find-help'); check(ctx);
  const hp = packHelp(pk);
  const agency = hp?.agency || host.replace(/^www\./, '');
  const line = tr(lang, 'notFound');
  // A page link rings the help link; no link but a pack page shows it on the card, and the second sentence says what the card is (S15).
  const spoken = help ? `${line} ${tr(lang, 'helpLink', { agency })}` : hp ? `${line} ${tr(lang, 'cardHelp', { agency })}` : line;
  if (prefs.voice) makeSpeech(turnId, tab.id, lang, null, ctx).finish(spoken).catch((e) => console.warn('[tuntun] speech:', e?.message)); else lat(turnId, 'noAudio');
  s = await getS(); check(ctx);
  if (!s) return { reset: true };
  s.turns.push({ role: 'assistant', text: spoken, raw: spoken, turnId, url, title, ts: Date.now() });
  await setS(s); check(ctx);
  const present = { turnId, voice: prefs.voice, view: 'label', showText: spoken, speak: spoken, step: null,
    card: !help && hp ? { title: tr(lang, 'cardHelpTitle', { agency: hp.agency }), items: [], src: { page: false, title: hp.agency, date: '' }, link: { label: hp.label, url: hp.url } } : null };
  let pointed = null;
  if (help && !sel) {
    pointed = await toTab(tab.id, 'tt:point', { id: help.id, label: help.label, plain: true, ...present }) ?? { ok: false };
    check(ctx);
    if (!pointed.ok) await toTab(tab.id, 'tt:say', present);
  } else await toTab(tab.id, 'tt:say', { ...present, sel });
  if (obs?.parsed) { // the log: this reply is a not-found; the element pointed at is the help link, when there is one
    obs.parsed.notFound = true;
    obs.parsed.point = { id: help?.id ?? null, role: help ? 'link' : null, label: help?.label ?? null, pointTag: obs.parsed.point.pointTag, resolved: pointed ? pointed.ok : null };
  }
  if (!pointed?.ok) lat(turnId, 'noRing');
  return { notFound: true, pointed };
}

async function reset() {
  const s = await getS();
  await chrome.storage.session.remove(['guide', 'lastAsk']); // the latency log is not conversation memory, so it stays
  await chrome.storage.session.remove('cards');
  if (s?.tabId != null) await toTab(s.tabId, 'tt:clear', { all: true });
}

// ---------- Alt+T ----------
async function onCommand(cmd, tab) {
  if (cmd !== 'tuntun-ask') return;
  tab ??= (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (tab?.id == null) return;
  ensureOffscreen().catch(() => {}); // start creating the recorder now: it loads while the page shows the buddy
  // tab.url is only known on hosts we may read, so an unknown url means "not a .gov.my page".
  const r = onHost(tab.url) ? await chrome.tabs.sendMessage(tab.id, { type: 'tt:cmd' }, { frameId: 0 }).catch(() => null) : null;
  if (!r) { // S19: not a supported page (or opened before the install: reload it)
    chrome.action.setBadgeBackgroundColor({ color: '#C2410C', tabId: tab.id });
    chrome.action.setBadgeText({ text: '?', tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: '', tabId: tab.id }).catch(() => {}), 3000);
  }
}
chrome.commands.onCommand.addListener((cmd, tab) => onCommand(cmd, tab));

// ---------- install, right-click menu ----------
const MENU = 'tt-explain';
async function buildMenu() {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: MENU, title: tr(await getLang(), 'explainMenu'), contexts: ['selection'],
    documentUrlPatterns: ['https://*.gov.my/*', 'http://127.0.0.1/*'], // = content_scripts matches
  });
}
chrome.runtime.onInstalled.addListener(({ reason }) => {
  buildMenu();
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') }); // S21: the one-time microphone grant
});
chrome.contextMenus.onClicked.addListener((info, tab) => { if (info.menuItemId === MENU && tab?.id != null) toTab(tab.id, 'tt:explain'); });
chrome.storage.onChanged.addListener(async (ch, area) => {
  if (area === 'local' && ch.lang) chrome.contextMenus.update(MENU, { title: tr(await getLang(), 'explainMenu') }).catch(() => {});
});

// A top-frame page announced itself. Whatever the tab's turn was doing is for the page that just went away, so it is cancelled first [B2].
async function onReady(tabId, doc, url) {
  const s = await getS();
  if (doc && s?.lastDoc === doc) return false; // the same page announced again: nothing changed, so nothing is cancelled
  if (ownsTurnOrAudio(tabId)) cancelTurn(tabId, 'navigate', null); // a new page: the tab's turn was for the page that went away [B2]; another tab's page leaves this tab's voice alone
  if (!s || s.done || !doc) return false;
  const nav = s.expectNav;
  // A followed link that opened a new tab moves the flow there (D3 additions, B6).
  const moved = s.tabId !== tabId && !!nav?.newTab && nav.tabId === s.tabId && Date.now() - nav.at < nav.ttl && bare(url).startsWith(nav.href);
  if (s.tabId !== tabId && !moved) return false;
  if (moved) s.tabId = tabId;
  s.lastDoc = doc;
  // An automatic turn runs only after the user followed Tuntun's pointer into this navigation, within its TTL, with the flow active (D3).
  const followed = !!nav && (nav.tabId === tabId || moved) && Date.now() - nav.at < nav.ttl && bare(url) !== nav.fromUrl;
  if (followed || !s.paused) delete s.expectNav; // a paused flow keeps its expectation through reloads of the sign-in page
  if (!followed || !s.flow) { await setS(s); return false; }

  const [lang, reply] = await Promise.all([getLang(), replyLang()]);
  if ((s.autoCount || 0) >= AUTO_CAP) {
    await setS(s);
    const msg = tr(lang, 'autoCap', { max: AUTO_CAP });
    await toTab(tabId, 'tt:say', { turnId: newTurnId(), voice: false, view: 'label', showText: msg, speak: msg, notice: true, step: s.step, src: null });
    return false;
  }
  s.autoCount = (s.autoCount || 0) + 1;
  await setS(s);
  sayWord(tabId, 'newpage', 'tt:ready');
  return ask(tabId, async (ctx) => {
    const tab = await chrome.tabs.get(tabId);
    check(ctx);
    return turn({ question: tr(reply, 'autoPrompt', { title: redact(tab.title || ''), url: cleanUrl(tab.url) }), tabId, mode: 'auto', ctx });
  });
}

// The page's pointer was followed: a click or Enter on the element Tuntun pointed at (D3). Its href is '' for a button. Only a link to another
// host gets the long TTL, so a page that opens another agency's site is still followed when the user comes back [A12].
const bare = (u) => { try { const x = new URL(u); x.search = ''; if (!/^#[/!]/.test(x.hash)) x.hash = ''; return x.href; } catch { return ''; } }; // a hash route (#/x, #!x) is a page of its own [B7]
async function followed(tabId, href, pageUrl, newTab = false) {
  const s = await getS();
  if (!s || s.done || !s.flow || s.tabId !== tabId) return;
  s.expectNav = { at: Date.now(), ttl: href && !onHost(href) ? 600000 : 30000, href: bare(href), fromUrl: bare(pageUrl), tabId, ...(newTab && { newTab: true }) };
  await setS(s);
}


// ---------- messages ----------
const FRAME_MSGS = new Set(['tt:followed', 'tt:step-done', 'tt:cancel']); // from a same-host subframe too (D3 additions)
chrome.runtime.onMessage.addListener((m, sender, send) => {
  if (m.target === 'offscreen') return false;
  if (m.from === 'offscreen') { if (fromOffscreen(sender)) onOffscreen(m); return false; }
  if (m.type === 'tt:ready' && sender.tab && sender.frameId != null && onHost(sender.url)) {
    if (sender.frameId === 0) onReady(sender.tab.id, m.doc, typeof m.url === 'string' ? m.url : sender.url); // the page's own address: sender.url lags behind a same-page route change
    else { let s = tabFrames.get(sender.tab.id); if (!s) tabFrames.set(sender.tab.id, s = new Set()); s.add(sender.frameId); }
    return false;
  }
  if (m.type === 'tt:landed' && sender.tab && onHost(sender.url)) { lat(String(m.turnId), 'ring', { at: Number.isFinite(m.at) ? m.at : Date.now() }); return false; }
  // The page's own messages come from the top frame. A step, a followed click or an Esc may also come from a same-host subframe (D3 additions).
  const tabId = sender.tab && (sender.frameId === 0 || (FRAME_MSGS.has(m.type) && onHost(sender.url))) ? sender.tab.id : null;
  if (tabId == null) return false;
  switch (m.type) {
    case 'tt:assets': assets().then(send, () => send(null)); return true; // the overlay's tokens and bundled fonts
    case 'tt:word': note(wordLog, { kind: 'shown', word: m.word, t: m.t }); return false;
    case 'tt:altt': note(altLog, { path: m.path, result: m.result, ms: m.ms, menuMs: m.menuMs, barMs: m.barMs, keyBarMs: m.keyBarMs, t: Date.now() }); return false;
    case 'tt:card-save': // the user's checklist follows the tab through navigation (S11); in memory only, gone when Chrome closes
      chrome.storage.session.get('cards').then(({ cards = {} }) => { if (m.state) cards[tabId] = m.state; else delete cards[tabId]; return chrome.storage.session.set({ cards }); });
      return false;
    case 'tt:card-load': chrome.storage.session.get('cards').then(({ cards = {} }) => send({ state: cards[tabId] || null })); return true;
    case 'tt:rec-start':
      recSerial(async () => {
        rec = { tabId };
        const r = await toOff({ type: 'start', vad: m.mode === 'toggle' });
        if (r?.error) rec = null;
        return r;
      }).then(send, (e) => send({ error: { name: 'Error', message: String(e) } }));
      return true;
    case 'tt:rec-hold': recSerial(() => toOff({ type: 'hold' })); return false;
    case 'tt:rec-stop': recSerial(() => toOff({ type: 'stop', reason: String(m.reason || 'release') })); return false;
    case 'tt:rec-cancel': recSerial(() => { rec = null; return toOff({ type: 'cancel' }); }); return false;
    case 'tt:followed': followed(tabId, m.href, sender.url, !!m.newTab); return false;
    case 'tt:flow-load': getS().then(async (s) => send(s?.tabId === tabId ? await flowView(s) : { active: false })); return true; // the chip after a reload
    case 'tt:step-done': // the user used the step's element (D5). A reply or speech still running is a new ask.
      getS().then((s) => {
        if (!s || s.done || !s.flow || s.tabId !== tabId) return;
        if (running.has(tabId) || audioTab === tabId) cancelTurn(tabId, 'newask', null);
        const step = s.step ? s.step.text : [s.chip?.label, s.chip?.name].filter(Boolean).join(' · ');
        ask(tabId, async (ctx) => { const q = tr(await replyLang(), 'nextPrompt', { step }); check(ctx); return turn({ question: q, tabId, mode: 'next', ctx }); });
      });
      return false;
    case 'tt:cancel': // Esc, a click, a new ask or a navigation from the page. dropCancel is a test hook that loses the message on purpose [B2].
      if (!CANCEL_REASONS.has(m.reason) || self.tt?.dropCancel?.has(m.reason)) return false;
      cancelTurn(tabId, m.reason, Number.isFinite(m.keyAt) ? m.keyAt : null);
      return false;
    case 'tt:ask-text': {
      const text = cleanAsk(m.text);
      if (!text) return false;
      const turnId = newTurnId();
      lat(turnId, 'release', { kind: 'typed' });
      ask(tabId, async (ctx) => { await remember({ question: text, tabId, mode: 'typed' }); check(ctx); return turn({ question: text, tabId, turnId, mode: 'typed', ctx }); });
      return false;
    }
    case 'tt:ask-selection': {
      const text = redact(String(m.text || '')).replace(/\s+/g, ' ').trim().slice(0, 500); // redacted again here: never trust the sender
      if (!text) return false;
      ask(tabId, async (ctx) => {
        const q = { question: tr(await getLang(), 'explainPrompt', { text }), tabId, sel: true };
        check(ctx);
        await remember(q);
        check(ctx);
        return turn({ ...q, ctx });
      });
      return false;
    }
    case 'tt:retry':
      chrome.storage.session.get('lastAsk').then(({ lastAsk }) => {
        if (!lastAsk) return;
        const turnId = newTurnId();
        lat(turnId, 'release', { kind: 'retry' });
        ask(tabId, (ctx) => turn({ ...lastAsk, tabId, turnId, ctx }));
      });
      return false;
    case 'tt:open-setup': chrome.tabs.create({ url: chrome.runtime.getURL('setup.html') }); return false;
    case 'tt:open-options': chrome.runtime.openOptionsPage(); return false; // the access-code error bubble (ask.js)
  }
  return false;
});

self.tt = { getMap, pickTab, turn, getS, onCommand, onReady, reset, ensureOffscreen, audioEvents, speeches, wordLog, altLog,
  cancelTurn, cancelLog, followed, dropCancel: new Set(), audioState: () => chrome.runtime.sendMessage({ target: 'offscreen', type: 'audio-state' }).catch(() => ({ playing: false, streams: 0, stoppedAt: null })) }; // for tests through sw.evaluate

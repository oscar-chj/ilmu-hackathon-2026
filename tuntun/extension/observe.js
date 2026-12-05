// Observability: one record per model turn, kept on this device only (chrome.storage.local, key observeLog).
// Nothing is sent anywhere. A record holds the user's words, the raw reply and what the extension did with it. It never holds the
// API key, the judge access code or the knowledge pack text, and for the page it keeps the host and the size of the page map only.
// Storage is a ring buffer of the last 200 turns. Each turn is capped at 8 KB. Every call here fails soft: a storage error is logged
// to the console and never reaches the reply.
// Module: background.js (one record per turn) and options.js (the Diagnostics section). Classic code, no DOM.
import './redact.js';
const { redact } = globalThis.TT_REDACT;

export const LOG_KEY = 'observeLog';
export const ON_KEY = 'observeOn';
export const MAX_TURNS = 200;
export const MAX_BYTES = 8192;
export const RAW_CAP = 4096;

const enc = new TextEncoder();
const bytes = (s) => enc.encode(s).length;

// Cut a string to at most n bytes (UTF-8). Cuts whole characters: a surrogate pair is never split.
function clip(s, n) {
  let x = String(s ?? '');
  if (bytes(x) <= n) return x;
  x = x.slice(0, n);
  while (bytes(x) > n) x = x.slice(0, -1);
  return x;
}
const size = (rec) => bytes(JSON.stringify(rec));

// Makes one turn fit in MAX_BYTES. Steps, in order: shorten the raw reply and the input, drop the raw reply, shorten the input
// further. The record is marked truncated when any step ran.
export function fitTurn(rec) {
  if (size(rec) <= MAX_BYTES) return rec;
  const steps = [
    (r) => ({ ...r, raw: clip(r.raw, 1024), input: clip(r.input, 2048) }),
    (r) => { const { raw, ...rest } = r; return { ...rest, rawDropped: true }; },
    (r) => ({ ...r, input: clip(r.input, 1024), intent: clip(r.intent, 100) }),
    (r) => ({ ...r, input: clip(r.input, 256), parsed: { ...r.parsed, point: null, srcIds: [] } }),
  ];
  let out = { ...rec, truncated: true };
  for (const step of steps) {
    out = step(out);
    if (size(out) <= MAX_BYTES) return out;
  }
  // Last resort: the metadata only.
  const { id, time, mode, model, reasoningEffort, replyLang, sttLang, speakLang, page, timing, errors, passes } = rec;
  return { id, time, mode, model, reasoningEffort, replyLang, sttLang, speakLang, page: { host: clip(page?.host, 100), chars: page?.chars ?? null }, passes, timing, errors, truncated: true, tooLarge: true };
}

// Each record is built from the turn fields in the spec. Missing fields become null or an empty value, so every row has the same keys.
export function shape(turn) {
  const raw = turn.raw == null ? null : clip(turn.raw, RAW_CAP);
  return {
    id: String(turn.id || crypto.randomUUID().slice(0, 8)),
    time: turn.time || new Date().toISOString(),
    mode: turn.mode ?? null, // 'voice' | 'typed' | 'explain'
    model: turn.model ?? null,
    reasoningEffort: turn.reasoningEffort ?? null,
    replyLang: turn.replyLang ?? null,
    sttLang: turn.sttLang ?? null,
    speakLang: turn.speakLang ?? null,
    // Redacted: the Export file can leave the device, so personal data the user typed (IC, phone, email) must not reach it.
    input: turn.input == null ? null : redact(String(turn.input)),
    page: { host: turn.page?.host ?? null, chars: turn.page?.chars ?? null },
    intent: turn.intent ?? null,
    raw,
    parsed: turn.parsed ?? null,
    passes: turn.passes ?? null, // 1, or 2 when the linked pages or the pack were fetched and asked again
    timing: { firstTokenMs: turn.timing?.firstTokenMs ?? null, fullMs: turn.timing?.fullMs ?? null },
    errors: (turn.errors || []).map((e) => clip(e, 300)),
  };
}

// Queue: writes happen one after another, so two turns never overwrite each other's row.
let queue = Promise.resolve();

// record(turn): appends one turn. Resolves when written (or skipped). Never rejects.
export function record(turn) {
  queue = queue.then(async () => {
    const { [ON_KEY]: on = true } = await chrome.storage.local.get({ [ON_KEY]: true });
    if (!on) return;
    const row = fitTurn(shape(turn));
    const { [LOG_KEY]: log = [] } = await chrome.storage.local.get({ [LOG_KEY]: [] });
    await chrome.storage.local.set({ [LOG_KEY]: [...log, row].slice(-MAX_TURNS) });
  }).catch((e) => console.warn('[tuntun] observe: not recorded:', e?.message || e));
  return queue;
}

export async function getLog() {
  try {
    const { [LOG_KEY]: log = [] } = await chrome.storage.local.get({ [LOG_KEY]: [] });
    return log;
  } catch (e) {
    console.warn('[tuntun] observe: cannot read the log:', e?.message || e);
    return [];
  }
}

export async function clearLog() {
  await chrome.storage.local.remove(LOG_KEY);
}

// The whole log as JSON text, the file the Export button saves.
export async function exportJson() {
  return JSON.stringify(await getLog(), null, 2);
}

export async function isEnabled() {
  const { [ON_KEY]: on = true } = await chrome.storage.local.get({ [ON_KEY]: true });
  return !!on;
}

export async function setEnabled(on) {
  await chrome.storage.local.set({ [ON_KEY]: !!on });
}

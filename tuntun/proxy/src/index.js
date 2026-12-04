// Tuntun proxy: a Cloudflare Worker that holds the ILMU API key so the extension never ships it.
// Shape adapted from farzaa/clicky worker/src/index.ts (MIT): add the secret, forward, pass errors through.
// Added here: OpenAI-compatible routes for ILMU, model override from env, body cap, rate limits, install id.
//
// Routes (same paths as ILMU, so the extension only changes its base URL):
//   POST /v1/chat/completions      JSON
//   POST /v1/audio/speech          JSON, returns audio
//   POST /v1/audio/transcriptions  multipart/form-data (file, model, language)
//   GET  /v1/models
//   GET  /v1/pack?host=<hostname>  the knowledge pack (src/pack.json) entries for that agency's site, no upstream call
//
// env: ILMU_API_KEY and JUDGE_CODES (secrets), ILMU_BASE_URL, CHAT_MODEL, STT_MODEL, TTS_MODEL, TTS_VOICE, MAX_BODY_BYTES (vars),
//      INSTALL_LIMITER and GLOBAL_LIMITER (rate-limit bindings, optional).
//
// Logging: one JSON line per request, after the response body is done (see withTiming). It holds the route, status,
// timings and byte counts only. Never bodies, transcripts, questions or the install id.

import pack from './pack.json'; // copy of tuntun/eval/knowledge/pack.json (C6 source 3)

const ROUTES = {
  'POST /v1/chat/completions': chat,
  'POST /v1/audio/speech': speech,
  'POST /v1/audio/transcriptions': transcriptions,
  'GET /v1/models': models,
  'GET /v1/pack': packRoute,
};
const INSTALL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (status, obj) =>
  new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json' } });
const fail = (status, message) => json(status, { error: { message } });

export default {
  async fetch(request, env) {
    // ctx.upstreamAt is set by relay() when ILMU's response headers arrive; ctx.stream by chat() and speech().
    const ctx = { start: Date.now(), upstreamAt: 0, stream: false };
    return withTiming(await handle(request, env, ctx), request, ctx);
  },
};

// Adds `Server-Timing: upstream;dur=<ms>` and logs one JSON line when the body has been sent. The body goes through a
// TransformStream, so streamed replies (SSE, PCM audio) still pass chunk by chunk.
function withTiming(res, request, ctx) {
  const path = new URL(request.url).pathname;
  const route = Object.keys(ROUTES).some((r) => r.endsWith(` ${path}`)) ? path : '(other)';
  const upstreamMs = ctx.upstreamAt ? ctx.upstreamAt - ctx.start : null;
  let resBytes = 0, firstAt = null, logged = false;
  const log = () => {
    if (logged) return;
    logged = true;
    console.log(JSON.stringify({
      t: new Date().toISOString(), route, status: res.status, upstream_ms: upstreamMs, total_ms: Date.now() - ctx.start,
      first_byte_ms: firstAt ? firstAt - ctx.start : null,
      req_bytes: Number(request.headers.get('content-length') || 0), res_bytes: resBytes, stream: ctx.stream,
      model: ctx.model ?? null, voice: ctx.voice ?? null, format: ctx.format ?? null, language: ctx.language ?? null,
    }));
  };
  const headers = new Headers(res.headers);
  if (upstreamMs != null) headers.set('server-timing', `upstream;dur=${upstreamMs}`);
  // Only the extension may read these responses: its chrome-extension origin is echoed, and a web page gets no Allow-Origin.
  const origin = request.headers.get('origin') || '';
  if (origin.startsWith('chrome-extension://')) {
    headers.set('access-control-allow-origin', origin);
    headers.set('access-control-expose-headers', 'Server-Timing');
  }
  if (!res.body) { log(); return new Response(null, { status: res.status, headers }); }
  const count = new TransformStream({
    transform(chunk, out) { if (firstAt == null) firstAt = Date.now(); resBytes += chunk.byteLength; out.enqueue(chunk); },
    flush: log,
    cancel: log, // client went away mid-body (ignored by runtimes without transformer cancel)
  });
  return new Response(res.body.pipeThrough(count), { status: res.status, headers });
}

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const known = Object.keys(ROUTES).some((r) => r.endsWith(` ${url.pathname}`));
  // CORS preflight, sent by Chrome before the extension's POST. It is answered before the code and install checks and the
  // rate limits, so it needs neither and counts nowhere. withTiming adds Allow-Origin.
  if (request.method === 'OPTIONS') {
    return known
      ? new Response(null, { status: 204, headers: {
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        'access-control-allow-headers': 'content-type, x-tuntun-install, x-tuntun-code',
        'access-control-max-age': '86400',
      } })
      : fail(404, 'Not found');
  }
  const handler = ROUTES[`${request.method} ${url.pathname}`];
  if (!handler) return known ? fail(405, 'Method not allowed') : fail(404, 'Not found');
  // Judge access code (JUDGE_CODES, comma-separated). Unset or empty means no check, so local `wrangler dev` works.
  // Checked before anything else, so a caller without the code learns nothing about the config. OPTIONS never reaches here.
  const codes = (env.JUDGE_CODES || '').split(',').map((c) => c.trim()).filter(Boolean);
  if (codes.length && !(await sameCode(request.headers.get('x-tuntun-code') || '', codes))) {
    return fail(401, "Access code missing or wrong. Add it in Tuntun's options.");
  }
  if (!env.ILMU_API_KEY) return fail(500, 'Proxy is missing ILMU_API_KEY');

  // The install id is a random UUID the extension makes once. It is not authentication (anyone can
  // send one); it gives the rate limiter a stable per-user key, as Cloudflare recommends over IPs.
  const install = request.headers.get('x-tuntun-install') || '';
  if (!INSTALL_ID.test(install)) return fail(400, 'Missing or invalid x-tuntun-install header');

  const max = Number(env.MAX_BODY_BYTES || 5_000_000);
  if (Number(request.headers.get('content-length') || 0) > max) return fail(413, `Body over ${max} bytes`);

  // Speech-to-text uploads count more, because audio costs more upstream.
  const delta = url.pathname.startsWith('/v1/audio/') ? 2 : 1;
  for (const [limiter, key] of [[env.INSTALL_LIMITER, install], [env.GLOBAL_LIMITER, 'all']]) {
    if (limiter && !(await limiter.limit({ key, delta })).success) return fail(429, 'Rate limit exceeded, try again in a minute');
  }

  try {
    return await handler(request, env, max, ctx);
  } catch (e) {
    // Never log request bodies: they hold the user's questions and voice.
    console.error(`[${url.pathname}] ${e?.message || e}`);
    return fail(e?.status || 502, e?.status ? e.message : 'Upstream request failed');
  }
}

// Constant-time match: both sides are hashed first, so the time does not depend on how much of a code matches or on its length.
// Every code is compared, with no early exit.
async function sameCode(given, codes) {
  const digest = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const g = await digest(given);
  let found = false;
  for (const code of codes) {
    const c = await digest(code);
    let diff = 0;
    for (let i = 0; i < g.length; i++) diff |= g[i] ^ c[i];
    if (diff === 0) found = true;
  }
  return found;
}

const upstream = (env, path) => `${(env.ILMU_BASE_URL || 'https://api.ilmu.ai/v1').replace(/\/+$/, '')}${path}`;
const auth = (env) => ({ authorization: `Bearer ${env.ILMU_API_KEY}` });

async function readJson(request, max) {
  const text = await request.text();
  if (text.length > max) throw Object.assign(new Error(`Body over ${max} bytes`), { status: 413 });
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Body is not JSON'), { status: 400 }); }
}

// Pass the upstream status, content type and body (streamed) back; drop every other header.
// Marks the moment ILMU's response headers arrived, for the log line and the Server-Timing header.
const relay = (res, ctx) => {
  if (ctx) ctx.upstreamAt = Date.now();
  return new Response(res.body, {
    status: res.status,
    headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'cache-control': 'no-store' },
  });
};

async function chat(request, env, max, ctx) {
  const body = await readJson(request, max);
  if (env.CHAT_MODEL) body.model = env.CHAT_MODEL;
  if (env.CHAT_REASONING_EFFORT) body.reasoning_effort = env.CHAT_REASONING_EFFORT;
  ctx.stream = body.stream === true;
  ctx.model = body.model ?? null;
  return relay(await fetch(upstream(env, '/chat/completions'), {
    method: 'POST', headers: { ...auth(env), 'content-type': 'application/json' }, body: JSON.stringify(body),
  }), ctx);
}

async function speech(request, env, max, ctx) {
  const body = await readJson(request, max);
  if (env.TTS_MODEL) body.model = env.TTS_MODEL;
  if (env.TTS_VOICE) body.voice = env.TTS_VOICE;
  ctx.stream = body.stream === true;
  Object.assign(ctx, { model: body.model ?? null, voice: body.voice ?? null, format: body.response_format ?? null });
  return relay(await fetch(upstream(env, '/audio/speech'), {
    method: 'POST', headers: { ...auth(env), 'content-type': 'application/json' }, body: JSON.stringify(body),
  }), ctx);
}

async function transcriptions(request, env, max, ctx) {
  const form = await request.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw Object.assign(new Error('Missing audio file'), { status: 400 });
  if (file.size > max) throw Object.assign(new Error(`Audio over ${max} bytes`), { status: 413 });
  if (env.STT_MODEL) form.set('model', env.STT_MODEL);
  Object.assign(ctx, { model: form.get('model') || null, language: form.get('language') || null });
  // fetch() writes a fresh multipart boundary for the FormData body.
  return relay(await fetch(upstream(env, '/audio/transcriptions'), { method: 'POST', headers: auth(env), body: form }), ctx);
}

async function models(_request, env, _max, ctx) {
  return relay(await fetch(upstream(env, '/models'), { headers: auth(env) }), ctx);
}

// Knowledge pack (C6): static facts from official pages, each entry with its URL and fetch date. The caller sends only a
// host name, never page text. Entries match when the registrable *.gov.my domain is the same (www.hasil.gov.my = hasil.gov.my).
const site = (host) => {
  const parts = String(host).toLowerCase().split('.').filter(Boolean);
  return parts.slice(-3).join('.'); // x.gov.my: the agency's own domain
};
async function packRoute(request) {
  const host = new URL(request.url).searchParams.get('host') || '';
  if (!/^[a-z0-9.-]{3,253}$/i.test(host) || !/\.gov\.my$/i.test(host)) return fail(400, 'host must be a *.gov.my host name');
  const want = site(host);
  const entries = pack.entries
    .filter((e) => site(new URL(e.url).hostname) === want)
    .map((e) => ({ id: e.id, task: e.task, url: e.url, fetchedAt: e.fetchedAt, pageUpdated: e.pageUpdated, title: e.title, lang: e.lang,
      facts: e.facts.map((f) => ({ id: f.id, kind: f.kind, text: f.text })) }));
  const taskIds = new Set(entries.map((e) => e.task));
  const tasks = pack.tasks.filter((t) => taskIds.has(t.id)).map((t) => ({ id: t.id, title: t.title, agency: t.agency, helpUrl: t.helpUrl, helpLabel: t.helpLabel }));
  return new Response(JSON.stringify({ schema: pack.schema, builtAt: pack.builtAt, host: want, tasks, entries }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' },
  });
}

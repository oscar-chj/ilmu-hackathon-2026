// Measures how ILMU's chat stream behaves at reasoning_effort low, high and max, so we can pick one where the user
// hears an answer within 5 seconds.
//
//   node eval/effort-probe.mjs        (run from tuntun/)
//
// Reads ILMU_API_KEY and ILMU_BASE_URL from proxy/.dev.vars. The key is never printed or written.
// Messages are built like eval/score-grounded.mjs live(): system prompt from extension/llm.js, user message = page
// title and URL, page map, and the knowledge-pack sources for the page host (extension/sources.js packSources).
// Writes qa/effort-probe.md (summary) and qa/effort-probe-runs.json (every run).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemPrompt, sourcesBlock } from '../extension/llm.js';
import { packSources } from '../extension/sources.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const read = (p) => fs.readFileSync(p, 'utf8');

const MODEL = 'ilmu-glm-5.3-flash';
const EFFORTS = ['low', 'high', 'max'];
const RUNS = 3;
const PAUSE_MS = 1000;
const TIMEOUT_MS = 60000;
// [case id, system prompt language]. Two English cases, one Bahasa Melayu answer, one link.
const PICK = [['g01', 'en'], ['g08', 'en'], ['p02', 'ms'], ['j01', 'en']];

function parseDevVars(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const env = parseDevVars(read(path.join(root, 'proxy', '.dev.vars')));
const key = env.ILMU_API_KEY;
if (!key) {
  console.error('ILMU_API_KEY is missing or empty in proxy/.dev.vars');
  process.exit(2);
}
const base = (env.ILMU_BASE_URL || 'https://api.ilmu.ai/v1').replace(/\/+$/, '');
const scrub = (s) => String(s).split(key).join('[key]');

const casesFile = JSON.parse(read(path.join(here, 'grounded-cases.json')));
const packByHost = JSON.parse(read(path.join(here, 'knowledge', 'pack-by-host.json')));

// Same message shape as score-grounded.mjs live(): system prompt, then page + page map + sources + question.
function messagesFor(caseId, lang) {
  const c = casesFile.cases.find((x) => x.id === caseId);
  const pg = casesFile.pages[c.page];
  const sources = packSources(packByHost[new URL(pg.url).hostname]);
  return [
    { role: 'system', content: systemPrompt(lang) },
    { role: 'user', content: `PAGE: ${pg.title} ${pg.url}\nPAGE MAP:\n${read(path.join(here, pg.map))}\n\n${sourcesBlock(sources)}\n\n${c.q}` },
  ];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ms = (t0) => Math.round(performance.now() - t0);

// One streamed call. Times are ms from the request start.
async function runOnce(messages, effort) {
  const t0 = performance.now();
  const rec = {
    effort, httpStatus: null, headersMs: null, firstReasoningMs: null, firstContentMs: null, endMs: null,
    reasoningChars: 0, contentChars: 0, reasoningFields: [], error: null,
  };
  const fields = new Set();
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ model: MODEL, messages, stream: true, reasoning_effort: effort }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    rec.httpStatus = res.status;
    rec.headersMs = ms(t0);
    if (!res.ok) {
      rec.error = scrub(`HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
      return rec;
    }
    if (!/event-stream/i.test(res.headers.get('content-type') || '')) {
      rec.error = `not an event stream, content-type ${res.headers.get('content-type')}`;
      return rec;
    }

    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = '', finished = false;
    const onLine = (raw) => {
      const l = raw.replace(/\r$/, '');
      if (!l.startsWith('data:')) return;
      const data = l.slice(5).trim();
      if (data === '[DONE]') { finished = true; return; }
      let j;
      try { j = JSON.parse(data); } catch { rec.error ??= 'bad JSON in stream'; return; }
      if (j.error) { rec.error ??= scrub(`stream error: ${j.error.message || JSON.stringify(j.error)}`); return; }
      const d = j.choices?.[0]?.delta ?? {};
      for (const f of ['reasoning_content', 'reasoning']) {
        if (typeof d[f] === 'string' && d[f]) {
          fields.add(f);
          rec.firstReasoningMs ??= ms(t0);
          rec.reasoningChars += d[f].length;
        }
      }
      if (typeof d.content === 'string' && d.content) {
        rec.firstContentMs ??= ms(t0);
        rec.contentChars += d.content.length;
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      buf += dec.decode(value || new Uint8Array(), { stream: !done });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) { onLine(buf.slice(0, nl)); buf = buf.slice(nl + 1); }
      if (done && buf) onLine(buf);
      if (done || finished) break;
    }
    reader.cancel().catch(() => {});
    rec.endMs = ms(t0);
  } catch (e) {
    rec.error = scrub(`${e.name}: ${e.message}`);
  }
  rec.reasoningFields = [...fields];
  return rec;
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};
const p90 = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.9 * s.length) - 1)];
};
const fmt = (x) => (x == null ? 'n/a' : `${x} ms`);

// Interleave efforts inside each case and run, so low/high/max see the same time of day and rate-limit state.
// --report-only rebuilds qa/effort-probe.md from the saved runs file without calling ILMU.
const reportOnly = process.argv.includes('--report-only');
const saved = reportOnly ? JSON.parse(read(path.join(root, 'qa', 'effort-probe-runs.json'))) : null;
const runs = reportOnly ? saved.runs : [];
let firstCall = true;
for (const [caseId, lang] of reportOnly ? [] : PICK) {
  for (let k = 1; k <= RUNS; k++) {
    for (const effort of EFFORTS) {
      if (!firstCall) await sleep(PAUSE_MS);
      firstCall = false;
      const messages = messagesFor(caseId, lang);
      const r = await runOnce(messages, effort);
      runs.push({ caseId, lang, run: k, ...r });
      console.log(`${effort.padEnd(4)} ${caseId} #${k} status=${r.httpStatus} headers=${r.headersMs} reasoning1=${r.firstReasoningMs} content1=${r.firstContentMs} end=${r.endMs} rchars=${r.reasoningChars} cchars=${r.contentChars} fields=${r.reasoningFields.join(',') || '-'}${r.error ? ` ERROR ${r.error}` : ''}`);
    }
  }
}

const date = reportOnly ? saved.date : new Date().toISOString();
if (!reportOnly) {
  fs.writeFileSync(path.join(root, 'qa', 'effort-probe-runs.json'), JSON.stringify({ model: MODEL, base, date, runs }, null, 2));
}

const stats = EFFORTS.map((effort) => {
  const rs = runs.filter((r) => r.effort === effort);
  const ok = rs.filter((r) => !r.error);
  const content = ok.map((r) => r.firstContentMs).filter((x) => x != null);
  const total = ok.map((r) => r.endMs).filter((x) => x != null);
  const reason = ok.map((r) => r.firstReasoningMs).filter((x) => x != null);
  const fields = [...new Set(ok.flatMap((r) => r.reasoningFields))];
  const errors = rs.filter((r) => r.error).map((r) => `${r.caseId} #${r.run}: ${r.error}`);
  return {
    effort, runs: rs.length, ok: ok.length, fields, errors,
    contentMed: median(content), contentP90: p90(content),
    totalMed: median(total), totalP90: p90(total),
    reasonRuns: reason.length, reasonMed: median(reason), reasonP90: p90(reason),
    reasonChars: median(ok.map((r) => r.reasoningChars)), contentChars: median(ok.map((r) => r.contentChars)),
  };
});

const allFields = [...new Set(runs.flatMap((r) => r.reasoningFields))];
const errorLines = stats.flatMap((s) => s.errors.map((e) => `- ${s.effort}: ${e}`));
const md = [
  '# Effort probe: ilmu-glm-5.3-flash',
  '',
  `- Date: ${date}`,
  '- Command: `node eval/effort-probe.mjs` (run from `tuntun/`)',
  `- Endpoint: ${base}/chat/completions, called directly (no proxy)`,
  `- Cases: ${PICK.map(([id, lang]) => `${id} (system ${lang})`).join(', ')}. ${RUNS} runs each, per effort, streamed, 1 s pause between calls.`,
  `- Reasoning field seen in the stream: ${allFields.length ? allFields.map((f) => `\`delta.${f}\``).join(', ') : 'none'}`,
  '',
  '## Latency per effort (ms from request start)',
  '',
  '| reasoning_effort | ok / runs | first content median | first content p90 | total median | total p90 | runs with reasoning | first reasoning median | first reasoning p90 |',
  '|---|---|---|---|---|---|---|---|---|',
  ...stats.map((s) => `| ${s.effort} | ${s.ok} / ${s.runs} | ${fmt(s.contentMed)} | ${fmt(s.contentP90)} | ${fmt(s.totalMed)} | ${fmt(s.totalP90)} | ${s.reasonRuns} / ${s.ok} | ${fmt(s.reasonMed)} | ${fmt(s.reasonP90)} |`),
  '',
  'Reasoning and content size, median per run: ' + stats.map((s) => `${s.effort} ${s.reasonChars} reasoning chars, ${s.contentChars} content chars`).join('; ') + '.',
  '',
  '## Errors',
  '',
  errorLines.length ? errorLines.join('\n') : 'None. Every run returned HTTP 200 with an event stream.',
  '',
  '## Eval scores (step 3)',
  '',
  'Not run. `eval/score-grounded.mjs` only calls the local proxy (`--proxy`, default http://127.0.0.1:8787) and has no effort option. Per the task, that rules out the step.',
  '',
  'Raw per-run data: `qa/effort-probe-runs.json`.',
  '',
].join('\n');
fs.writeFileSync(path.join(root, 'qa', 'effort-probe.md'), md);
console.log('\n' + md);

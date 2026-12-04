// Summarises qa/calls.jsonl (written by `npm run dev` in proxy/): one row per route and model, with
// count, errors, and median/p90 ms to ILMU's headers, to the first byte, and to the last byte.
// Usage, from tuntun/: npm run calls [-- --since 2026-12-03T10:00] [-- --last 50]
import { readFileSync, existsSync } from 'node:fs';

const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const file = new URL('../qa/calls.jsonl', import.meta.url);
if (!existsSync(file)) { console.error('No qa/calls.jsonl yet. Start the proxy with: cd proxy; npm run dev'); process.exit(1); }

let rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const since = arg('--since');
if (since) rows = rows.filter((r) => r.t >= since);
const last = Number(arg('--last'));
if (last) rows = rows.slice(-last);

const pct = (xs, p) => {
  const v = xs.filter((x) => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.ceil((p / 100) * v.length) - 1)] : '-';
};
const groups = new Map();
for (const r of rows) {
  const k = `${r.route} | ${r.model ?? '-'}${r.voice ? ` | ${r.voice}` : ''}${r.stream ? ' | stream' : ''}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(r);
}

console.log(`${rows.length} calls${rows.length ? `, ${rows[0].t} to ${rows.at(-1).t}` : ''}\n`);
console.log('| route | model | n | errors | upstream ms p50/p90 | first byte p50/p90 | total p50/p90 |');
console.log('|---|---|---|---|---|---|---|');
for (const [k, g] of [...groups].sort()) {
  const [route, ...rest] = k.split(' | ');
  const errors = g.filter((r) => r.status >= 400).length;
  const f = (key) => `${pct(g.map((r) => r[key]), 50)} / ${pct(g.map((r) => r[key]), 90)}`;
  console.log(`| ${route} | ${rest.join(' · ')} | ${g.length} | ${errors} | ${f('upstream_ms')} | ${f('first_byte_ms')} | ${f('total_ms')} |`);
}

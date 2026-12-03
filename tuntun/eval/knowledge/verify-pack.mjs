// Checks that every quote fragment in pack.json is a real substring of the fetched page text. Run: node eval/knowledge/verify-pack.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const norm = (s) => s.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&#8211;/g, '-').replace(/\s+/g, ' ').trim();
const pack = JSON.parse(fs.readFileSync(path.join(dir, 'pack.json'), 'utf8'));
let bad = 0, n = 0;
const ids = new Set();
for (const e of pack.entries) {
  if (!/^https:\/\/([a-z0-9-]+\.)*gov\.my\//.test(e.url)) { console.log('NOT gov.my', e.url); bad++; }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.fetchedAt)) { console.log('bad fetchedAt', e.id); bad++; }
  const raw = norm(fs.readFileSync(path.join(dir, e.raw), 'utf8'));
  for (const f of e.facts) {
    if (ids.has(f.id)) { console.log('duplicate fact id', f.id); bad++; } ids.add(f.id);
    for (const q of f.quotes) { n++; if (!raw.includes(norm(q))) { bad++; console.log(`MISSING [${e.id}] ${f.id}: ${q}`); } }
  }
}
for (const t of pack.tasks) for (const id of t.entries) if (!pack.entries.some((e) => e.id === id)) { bad++; console.log('task entry missing', id); }
console.log(`${pack.entries.length} entries, ${ids.size} facts, ${n} quote fragments checked, ${bad} problems`);
process.exit(bad ? 1 : 0);

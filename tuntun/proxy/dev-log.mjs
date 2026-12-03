// `npm run dev`: runs `wrangler dev` on 127.0.0.1:8787 and appends every call's log line to ../qa/calls.jsonl.
// The Worker prints one JSON line per request (src/index.js withTiming): route, model, status and ms, never bodies.
// Report: from tuntun/, `npm run calls`.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'qa', 'calls.jsonl');
mkdirSync(dirname(out), { recursive: true });

const port = Number(process.env.PORT) || 8787; // PORT lets a test run a second copy beside the real one
const wr = spawn(`npx wrangler dev --ip 127.0.0.1 --port ${port}`, { cwd: here, shell: true, stdio: ['inherit', 'pipe', 'pipe'] });
let n = 0;
const tee = (stream, sink) => {
  let buf = '';
  stream.on('data', (d) => {
    sink.write(d);
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const line of lines) {
      const i = line.indexOf('{"t":"');
      if (i < 0) continue;
      try { JSON.parse(line.slice(i)); appendFileSync(out, line.slice(i) + '\n'); n++; } catch { /* not a call log line */ }
    }
  });
};
tee(wr.stdout, process.stdout);
tee(wr.stderr, process.stderr);
console.log(`[dev-log] writing call logs to ${out}`);
const stop = () => { console.log(`[dev-log] ${n} calls logged`); wr.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
wr.on('exit', (code) => { console.log(`[dev-log] wrangler exited (${code}), ${n} calls logged`); process.exit(code ?? 0); });

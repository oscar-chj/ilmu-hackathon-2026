// Diagnostics log (extension/observe.js) and the intent tag (extension/llm.js). No ILMU, no browser: chrome.storage.local is a fake.
// Run from tuntun/: node tests/observe.test.mjs
import { record, getLog, clearLog, exportJson, setEnabled, isEnabled, MAX_TURNS, MAX_BYTES, RAW_CAP, LOG_KEY } from '../extension/observe.js';
import { parseReply, systemPrompt } from '../extension/llm.js';
import { reporter } from './_harness/util.mjs';

const { check, done } = reporter();

// A fake chrome.storage.local: the only part of chrome that observe.js uses. failSet makes the next writes throw.
const store = {};
let failSet = false;
globalThis.chrome = {
  storage: {
    local: {
      async get(defaults) {
        const out = {};
        for (const k of Object.keys(defaults)) out[k] = structuredClone(k in store ? store[k] : defaults[k]);
        return out;
      },
      async set(o) {
        if (failSet) throw new Error('QUOTA_BYTES quota exceeded');
        for (const [k, v] of Object.entries(o)) store[k] = structuredClone(v);
      },
      async remove(k) { delete store[k]; },
    },
  },
};

const sample = (over = {}) => ({
  id: 't1', mode: 'voice', model: 'ilmu-glm-5.3-flash', reasoningEffort: 'low', replyLang: 'en', sttLang: 'en', speakLang: 'en',
  input: 'how do I log in?', page: { host: 'mytax.hasil.gov.my', chars: 1234 }, intent: 'find the login link',
  raw: '[SRC:page][VIEW:label][INTENT:find the login link][SHOW:This is the login link.] Use it. [POINT:5]',
  parsed: { view: 'label', viewTag: 'label', srcIds: ['page'], point: { id: '5', role: 'link', label: 'Login', pointTag: 'ref', resolved: true }, noSrc: false, grounded: 'yes', backstop: 'no', backstopKinds: [] },
  passes: 1, timing: { firstTokenMs: 420, fullMs: 1800 }, errors: [], ...over,
});

// 1. A turn is recorded with every field.
await clearLog();
await record(sample({ apiKey: 'SECRET-KEY', accessCode: 'JUDGE-CODE', knowledgePack: 'PACK TEXT' }));
const [row] = await getLog();
const FIELDS = ['id', 'time', 'mode', 'model', 'reasoningEffort', 'replyLang', 'sttLang', 'speakLang', 'input', 'page', 'intent', 'raw', 'parsed', 'passes', 'timing', 'errors'];
check(FIELDS.every((k) => k in row), `a turn holds every field (${FIELDS.filter((k) => !(k in row)).join(', ') || 'none missing'})`);
check(row.id === 't1' && row.mode === 'voice' && row.input === 'how do I log in?' && row.intent === 'find the login link', 'id, mode, input and intent come back as recorded');
check(row.page.host === 'mytax.hasil.gov.my' && row.page.chars === 1234, 'page holds the host and the page-context size only');
check(row.parsed.point.resolved === true && row.parsed.srcIds[0] === 'page' && row.parsed.backstop === 'no', 'parsed holds the point, source and backstop');
check(row.timing.firstTokenMs === 420 && row.timing.fullMs === 1800 && row.passes === 1, 'timing and passes come back as recorded');
check(!isNaN(Date.parse(row.time)), `time is an ISO string (${row.time})`);
const priv = JSON.stringify(row);
check(!/SECRET-KEY|JUDGE-CODE|PACK TEXT/.test(priv), 'the API key, judge code and knowledge pack text are never stored');

// 2. Ring buffer: 205 turns leave the last 200.
await clearLog();
for (let i = 0; i < 205; i++) await record(sample({ id: `r${i}` }));
const ring = await getLog();
check(MAX_TURNS === 200 && ring.length === 200 && ring[0].id === 'r5' && ring.at(-1).id === 'r204', `the ring keeps the last 200 turns (${ring.length} kept, first ${ring[0]?.id}, last ${ring.at(-1)?.id})`);

// 3. The 8 KB cap per turn, and the 4 KB cap on the raw reply.
await clearLog();
await record(sample({ id: 'big', raw: 'x'.repeat(20000), input: 'y'.repeat(9000) }));
await record(sample({ id: 'mid', raw: 'z'.repeat(6000), input: 'short' }));
await record(sample({ id: 'multi', input: '界'.repeat(3000) })); // 9000 bytes of 3-byte characters
const [big, mid, multi] = await getLog();
const size = (r) => Buffer.byteLength(JSON.stringify(r));
check(size(big) <= MAX_BYTES && big.truncated === true, `a 29 KB turn is cut to ${size(big)} bytes (cap ${MAX_BYTES}) and marked truncated`);
check(mid.raw.length === RAW_CAP && !mid.truncated, `a 6000-character raw reply is kept at ${RAW_CAP} characters, not marked truncated`);
check(size(multi) <= MAX_BYTES && multi.input.length > 0, `a 9000-byte input of 3-byte characters fits the cap (${size(multi)} bytes)`);

// 4. The intent tag: stored, and stripped from the shown and spoken text.
const reply = '[SRC:page][VIEW:label][INTENT:find the MyTax login link][SHOW:This is the MyTax login link.] Click it to sign in. [POINT:5]';
const p = parseReply(reply);
check(p.intent === 'find the MyTax login link', `the intent is parsed (${JSON.stringify(p.intent)})`);
check(!/INTENT/.test(p.speak) && !/INTENT/.test(p.text) && !p.show.some((l) => /INTENT/.test(l)), 'the intent tag is stripped from the spoken and shown text');
check(p.show[0] === 'This is the MyTax login link.' && p.point?.id === '5' && p.view === 'label', 'the rest of the reply parses as before');
const nosrc = parseReply('[NOSRC][INTENT:pay by cheque][POINT:none]');
check(nosrc.intent === 'pay by cheque' && nosrc.noSrc === true && nosrc.speak === '', 'the intent is kept in a NOSRC reply, and the reply stays silent');
check(parseReply('[SRC:page][SHOW:Hi] Hi. [POINT:3]').intent === null, 'a reply without an intent tag has intent null');
const cut = parseReply('[SRC:page][INTENT:find the log');
check(cut.intent === null && !/INTENT/.test(cut.speak), 'a cut-off intent tag is dropped while the reply streams');
check(systemPrompt('en').includes('[INTENT:') && systemPrompt('ms').includes('[INTENT:'), 'the system prompt asks for the intent tag in both languages');

// 5. The toggle: off records nothing, on records again.
await clearLog();
await setEnabled(false);
check((await isEnabled()) === false, 'the toggle reads off after setEnabled(false)');
await record(sample({ id: 'off' }));
check((await getLog()).length === 0, 'with the toggle off, nothing is recorded');
await setEnabled(true);
await record(sample({ id: 'on' }));
const log = await getLog();
check(log.length === 1 && log[0].id === 'on', 'with the toggle on, the turn is recorded');

// 6. Export returns the log as JSON.
const exported = JSON.parse(await exportJson());
check(Array.isArray(exported) && exported.length === 1 && exported[0].id === 'on', 'exportJson returns the log as a JSON array');

// 7. A storage failure is caught: record resolves, earlier turns stay.
failSet = true;
let threw = false;
try { await record(sample({ id: 'fail' })); } catch { threw = true; }
failSet = false;
check(!threw, 'a storage failure is caught, so record() resolves and the reply goes on');
check((await getLog()).length === 1, 'the failed turn is not stored and the earlier turn stays');

// 8. Clear empties the log.
await clearLog();
check((await getLog()).length === 0 && !(LOG_KEY in store), 'clearLog empties the log');

// 9. The input is redacted before it is stored, so the Export file holds no IC number.
await clearLog();
await record(sample({ id: 'ic', input: 'my IC is 900101-14-5678' }));
const [icRow] = await getLog();
check(!/\d{8,}/.test(icRow.input) && icRow.input.startsWith('my IC is') && !icRow.input.includes('[redacted]'), `the input has its IC removed before it is stored (${JSON.stringify(icRow.input)})`);

done();

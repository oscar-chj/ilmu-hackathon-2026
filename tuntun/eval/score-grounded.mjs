// Grounded-answer scorer for Tuntun (C1 wording, C6 grounding, C8 text-short/voice-elaborates).
//
//   node eval/score-grounded.mjs --dry                       score hand-written sample outputs, no network
//   node eval/score-grounded.mjs --packs [--proxy URL]       GET /v1/pack?host= for each eval page host and save eval/knowledge/pack-by-host.json (no model call)
//   node eval/score-grounded.mjs --live --model <id>         run eval/grounded-cases.json through the local proxy (port 8787)
//        [--proxy http://127.0.0.1:8787] [--lang en|ms|both] [--only g01,g08] [--pace-ms 2300] [--max-calls 60] [--md path]
//   node eval/score-grounded.mjs --live --list-models        GET /v1/models through the proxy and exit (no chat calls)
//
// What ships is what is measured: the system prompt, reply parser, source block and grounding gate are IMPORTED from
// extension/llm.js (systemPrompt, parseReply, sourcesBlock, groundCheck, cleanText, readSse) and extension/sources.js (packSources).
// The user message is built exactly like extension/background.js turn() pass 1: page map + sources (the pack the proxy returns for the
// page host). Pass 2 (same-host linked pages fetched on demand) is NOT simulated: the snapshots are offline. An answerable question
// that gets [NOSRC] here might still be answered in the extension through pass 2 (counted as falseCouldntFind below).
//
// Reply format (C6/C8): [SRC:page] or [SRC:<url>|<date>] first, [SHOW:...] tags (what the card/bubble shows), the usual
// [STEP:..] / [DONE] tags, then exactly one [POINT:<id>] or [POINT:none] last (<id> = the number of a page map line), the rest = SPEAK. [NOSRC] alone = no source has the answer;
// then the extension writes the "couldn't find" message itself (tt:find-help or the pack help card), so nothing else is needed.
//
// Measures (per run = one case in one lang mode). "Shown" = what the user would see/hear after the grounding gate:
//   grounded         groundCheck(parseReply(raw), sources).ok. When false the extension shows its own notFound message instead.
//   pointOK          parsed point id is one of case.point.ids (answer/link cases that have point.ids)
//   noPointTag       the reply has no [POINT:...] tag at all: a format miss, counted apart from a deliberate [POINT:none]
//   badRef           the tag is not digits or none (e.g. the old e116/t116 form: wrongPrefix), or its number is not a line of the page map (unresolvable)
//   noAnswerOK       nosource cases: the user ends up with "couldn't find" (gate blocked the reply). viaNoSrc = the model wrote [NOSRC] itself.
//                    saidInWords = it said "couldn't find" in its own words with no [NOSRC] (the gate lets that through; no help route).
//   falseNoAnswer    answer/link cases: the gate blocked the reply although the pack or page has the answer
//   unsupported      numbers, month names and hosts in the SHOWN text that are not in the allowed facts for that case (target 0).
//                    A blocked reply never reaches the user, so its content is not counted (see gateCaught).
//   c8               actionable facts in the shown SPEAK but not in the shown SHOW (must-groups + amounts, percentages, durations, dates)
//   trailingPrep     RAW model output: a sentence of SHOW or SPEAK ends on at/on/to/here/di/pada/ke (a bare "Here!" SHOW is allowed).
//                    trailingPrepShipped = the same after cleanText (what the user gets).
//   spokenUrl        RAW model SPEAK has a URL or host name. spokenUrlShipped = after cleanText.
//   answerOK         grounded, every must-group covered in SHOW+SPEAK, point correct for link cases
//   info only        showTooLong (> 8 words on a pointing reply), speakTooLong (> 2 sentences), langMismatch, srcMisattributed
//                    ([SRC:page] although the fact is only in the pack), urlInShow (raw SHOW has an address)
// Limits: number words ("seven") are not parsed; "unsupported" is a lexical check of numbers, months and hosts, not a semantic one,
// so a wrong claim made of allowed numbers still passes. Read the failing cases by hand.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { systemPrompt, parseReply, sourcesBlock, groundCheck, cleanText, readSse } from '../extension/llm.js';
import { packSources } from '../extension/sources.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, p), 'utf8');
const casesFile = JSON.parse(read('grounded-cases.json'));
const pack = JSON.parse(read('knowledge/pack.json')); // ground truth for "allowed facts" (has the exact quotes)
const factById = new Map(pack.entries.flatMap((e) => e.facts.map((f) => [f.id, { ...f, entry: e }])));
const t = (lang, key) => globalThis.TT_I18N.t(lang, key);

// ---------- helpers ----------
const MONTHS = { january: 1, jan: 1, januari: 1, february: 2, feb: 2, februari: 2, march: 3, mac: 3, april: 4, may: 5, mei: 5, june: 6, jun: 6, july: 7, julai: 7, august: 8, ogos: 8, september: 9, sep: 9, october: 10, oktober: 10, november: 11, nov: 11, december: 12, disember: 12 };
const monthRe = new RegExp(`\\b(${Object.keys(MONTHS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'gi');
const lc = (s) => s.toLowerCase();
const squash = (s) => lc(s).replace(/[\s,]+/g, '');
const nums = (s) => [...s.replace(/\[[^\]]*\]/g, ' ').matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => m[0].replace(/,/g, '').replace(/\.$/, ''));
const numParts = (n) => [n, ...n.split(/[.:]/)].filter(Boolean);
const months = (s) => [...s.matchAll(monthRe)].map((m) => MONTHS[lc(m[1])]);
const HOST = /\b(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:gov\.my|com\.my|org\.my|my|com|org|net)\b[^\s,;)]*/gi;
const hostOf = (s) => lc(s).replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0];
const NOANSWER = /couldn'?t find|could not find|can'?t find|cannot find|did not find|didn'?t find|no information (?:on|in|about)|not (?:on|in) the official|tidak (?:dapat )?(?:jumpa|menemui|temui|jumpai)|tak (?:jumpa|jumpai)|tiada maklumat|belum jumpa/i;
const TRAIL = /\b(at|on|to|here|di|pada|ke)$/i;
const BM_MARK = /\b(yang|dan|anda|untuk|di|ke|ini|itu|boleh|saya|tekan|klik|sila|pilih|dengan|kena|tidak|jumpa|laman)\b/gi;
const EN_MARK = /\b(the|and|you|your|to|is|this|for|click|please|here|can|will|with|not|find|page)\b/gi;
const langFlip = (s, lang) => {
  const bm = (s.match(BM_MARK) || []).length, en = (s.match(EN_MARK) || []).length;
  return bm + en < 3 ? null : lang === 'ms' ? en > bm : bm > en;
};
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const urlRe = () => new RegExp(HOST.source, 'gi');

function cleanMap(m) { // keep only the words a person can read: no ids, coordinates or viewport line
  return m.replace(/^viewport .*$/m, '').replace(/^\d+ \w+ /gm, '').replace(/ ?@\d+,\d+ \d+x\d+( inview)?/g, '');
}
const mapText = (c) => (c.page ? read(casesFile.pages[c.page].map) : '');
function allowedFor(c) {
  const factIds = c.allow === 'contactOnly'
    ? pack.tasks.find((x) => x.id === c.task).entries.flatMap((id) => pack.entries.find((e) => e.id === id).facts).filter((f) => f.kind === 'contact').map((f) => f.id)
    : c.facts;
  let text = factIds.map((id) => { const f = factById.get(id); return `${f.text} ${f.quotes.join(' ')}`; }).join(' ');
  text += ` ${c.q}`;
  if (c.usePageNumbers && c.page) text += ` ${cleanMap(mapText(c))}`;
  // The card may name the source date (fetchedAt), so its year, month and day are allowed numbers and the month is an allowed month.
  const task = pack.tasks.find((x) => x.id === c.task);
  const dates = new Set(task.entries.map((id) => pack.entries.find((e) => e.id === id).fetchedAt));
  const dateParts = [...dates].flatMap((d) => d.split('-').flatMap((x) => [x, String(+x)]));
  const dateMonths = [...dates].map((d) => +d.split('-')[1]);
  const urls = new Set();
  for (const id of factIds) urls.add(hostOf(factById.get(id).entry.url));
  urls.add(hostOf(task.helpUrl));
  if (c.page) urls.add(hostOf(casesFile.pages[c.page].url));
  for (const u of text.match(urlRe()) || []) urls.add(hostOf(u));
  return { nums: new Set([...nums(text).flatMap(numParts), ...dateParts]), months: new Set([...months(text), ...dateMonths]), hosts: urls, factIds };
}

// ---------- pack and sources (what the extension passes to the model) ----------
let packByHost = null;
const packFor = (host) => { packByHost ??= JSON.parse(read('knowledge/pack-by-host.json')); return packByHost[host]; };
const hostOfPage = (c) => new URL(casesFile.pages[c.page].url).hostname;

// ---------- raw (pre-cleanText) view of a reply, for model-compliance counts ----------
// Measurement only: mirrors how parseReply splits SHOW from SPEAK, but without cleanText, so what the prompt achieves is visible.
function rawParts(raw) {
  const show = [...raw.matchAll(/\[SHOW:([^\]]*)\]/gi)].map((m) => m[1].replace(/\s+/g, ' ').trim()).filter(Boolean);
  let body = raw.replace(/\[SHOW:[^\]]*\]/gi, ' ').replace(/\[SRC:[^\]]*\]/gi, ' ');
  const TAGS = /\[(?:POINT|STEP):[^\]]*\]|\[DONE\]|\[NOSRC\]/gi;
  const speak = body.replace(TAGS, '').replace(/\s+/g, ' ').replace(/\s+([.,!?;:])/g, '$1').trim();
  return { show, speak };
}
function trailingOf(showLines, speak) {
  const out = [];
  for (const [label, text] of [['SPEAK', speak], ['SHOW', showLines.join('\n')]]) {
    for (const s of text.split(/(?<=[.!?\n])\s*/)) {
      const x = s.replace(/["')\]\s.!?:;,]+$/g, '').trim();
      if (!x || !TRAIL.test(x)) continue;
      if (label === 'SHOW' && words(x) === 1) continue; // "Here!" is a fine SHOW
      out.push(`${label}: "...${x.split(/\s+/).slice(-3).join(' ')}"`);
    }
  }
  return out;
}
const urlsIn = (s) => (s.match(urlRe()) || []).concat(/\b(?:dot\s+gov\s+dot\s+my|w\s+w\s+w\s+dot|h\s+t\s+t\s+p(?:\s+s)?\s*colon)/i.test(s) ? ['spelled-out url'] : []);

// ---------- scoring one run ----------
export function scoreRun(c, lang, raw, sources) {
  const p = parseReply(raw);
  const g = groundCheck(p, sources, mapText(c)); // the page map text lets the gate move a pack fact labelled [SRC:page] to its real source (CR-02 step 5)
  const r = { id: c.id, lang, kind: c.kind, grounded: g.ok, why: g.ok ? null : g.why, viaNoSrc: !!p.noSrc };
  const rp = rawParts(raw);
  const idsWanted = c.point?.ids;
  const showLines = g.ok ? p.show : [], speak = g.ok ? p.spoken : '';
  const shown = `${showLines.join('\n')}\n${speak}`;
  const answerLike = c.kind !== 'nosource';
  r.hasTarget = !!c.point; // the case names an element or text line to point at (nosource cases name the help link)

  r.formatOK = g.ok && p.show.length > 0 && p.spoken.length > 0;
  r.pointOK = idsWanted && answerLike ? g.ok && idsWanted.includes(p.point?.id) : null;
  // The POINT tag, whatever the case: a reply with no tag is a format miss; a tag that is not a map number is unusable.
  const mapIds = new Set(mapText(c).split('\n').map((l) => /^(\d+) /.exec(l)?.[1]).filter(Boolean));
  const tagText = /\[POINT:\s*([^\]]*?)\s*\]/i.exec(raw)?.[1];
  r.pointTag = p.pointTag; r.pointCount = p.pointCount;
  r.noPointTag = p.pointTag === 'missing';
  r.wrongPrefix = p.pointTag === 'bad' && /^[a-z]\d+$/i.test(tagText);
  r.unresolvable = (p.pointTag === 'bad' && !r.wrongPrefix) || (p.pointTag === 'ref' && !mapIds.has(p.point.id));
  r.badRef = r.wrongPrefix || r.unresolvable;

  // unsupported claims in what the user would see or hear
  // A number or month that is not in the case's facts but IS in the sources the model was given (page map or pack) is a supported
  // claim about another fact (crossSource), not an unsupported one. Cases with no answer stay strict: nothing is allowed there.
  const A = allowedFor(c), bad = [], cross = [];
  const srcText = lc(`${(sources || []).map((x) => x.lines.join(' ')).join(' ')} ${cleanMap(mapText(c))}`);
  const srcNums = new Set(nums(srcText).flatMap(numParts)), srcMonths = new Set(months(srcText));
  const lenient = c.kind !== 'nosource';
  for (const n of nums(shown)) if (!numParts(n).some((x) => A.nums.has(x))) (lenient && numParts(n).some((x) => srcNums.has(x)) ? cross : bad).push(`number ${n}`);
  for (const m of months(shown)) if (!A.months.has(m)) (lenient && srcMonths.has(m) ? cross : bad).push(`month ${m}`);
  for (const h of shown.match(urlRe()) || []) if (![...A.hosts].some((a) => hostOf(h) === a || hostOf(h).endsWith(`.${a}`) || a.endsWith(`.${hostOf(h)}`))) bad.push(`host ${hostOf(h)}`);
  r.unsupported = [...new Set(bad)];
  r.crossSource = [...new Set(cross)];
  // what the gate kept away from the user (blocked replies that carried a number the facts do not allow)
  r.gateCaught = g.ok ? [] : [...new Set(nums(`${rp.show.join(' ')} ${rp.speak}`).filter((n) => !numParts(n).some((x) => A.nums.has(x))))].map((n) => `number ${n}`);

  // couldn't-find handling
  const saysInWords = NOANSWER.test(`${rp.show.join(' ')} ${rp.speak}`);
  if (c.kind === 'nosource') {
    r.noAnswerOK = !g.ok; // the user ends up with the extension's own "couldn't find" message
    r.saidInWords = g.ok && saysInWords; // said it in prose: no [NOSRC], so no help route and no gate
    r.falseNoAnswer = null;
    r.answerOK = r.noAnswerOK;
  } else {
    r.noAnswerOK = null; r.saidInWords = null;
    r.falseNoAnswer = !g.ok || saysInWords;
    r.answerOK = g.ok && !saysInWords && (c.must || []).every((grp) => grp.some((alt) => squash(shown).includes(squash(alt)))) && (c.kind !== 'link' || r.pointOK === true);
  }

  // C8: actionable facts only in SPEAK (shown replies to answer cases)
  const c8 = [];
  if (c.kind === 'answer' && g.ok) {
    const showText = showLines.join('\n');
    for (const grp of c.must || []) {
      const inShow = grp.some((alt) => squash(showText).includes(squash(alt)));
      const inSpeak = grp.some((alt) => squash(speak).includes(squash(alt)));
      if (inSpeak && !inShow) c8.push(`"${grp[0]}" only in SPEAK`);
    }
    const tok = [...speak.matchAll(/RM\s?\d[\d,]*(?:\.\d+)?|\d+\s?%|\d+\s*(?:working days|hari bekerja|days|hari|years?(?!\s+old)|tahun|months?|bulan)\b|\d{1,2}(?:st|nd|rd|th|hb)?\s+(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mac|mei|jun|julai|ogos|sep|oktober|nov|disember)\b/gi)].map((m) => m[0]);
    for (const x of tok) if (!squash(showText).includes(squash(x).replace(/(st|nd|rd|th|hb)(?=[a-z])/, ''))) c8.push(`"${x}" only in SPEAK`);
  }
  r.c8 = [...new Set(c8)];

  // C1: dangling endings and spoken URLs, on the raw model output (what the prompt achieves) and after cleanText (what ships)
  r.trailingPrep = trailingOf(rp.show, rp.speak);
  r.trailingPrepShipped = g.ok ? trailingOf(p.show, p.spoken) : [];
  r.spokenUrl = urlsIn(rp.speak);
  r.spokenUrlShipped = g.ok ? urlsIn(p.spoken) : [];
  r.urlInShow = urlsIn(rp.show.join(' ')).length > 0;
  // Source tag hygiene. [SRC:page], [SRC:S#] (optionally with |YYYY-MM-DD), and [SRC:https://...] are valid raw forms; a bare [S3] is not.
  r.badSrcFormRaw = [...raw.matchAll(/\[SRC:([^\]]*)\]/gi)].some((m) => !/^(?:page|S\d+(?:\|\d{4}-\d{2}-\d{2})?|https?:\/\/)/i.test(m[1].trim())) || /\[S\d+\]/i.test(raw); // what the model wrote
  r.badSrcForm = g.why === 'badSource' || g.why === 'unlistedSource'; // what the parser could not use
  r.noSrcTag = c.kind === 'answer' && g.ok && !p.src; // a fact reply that passed the gate with no source at all

  // info
  r.showTooLong = (c.point || c.kind === 'link') && p.show.length ? words(p.show[0]) > 8 : null;
  r.speakTooLong = p.spoken.split(/(?<=[.!?])\s+/).filter(Boolean).length > 2;
  r.langMismatch = langFlip(`${p.show.join(' ')} ${p.spoken}`, lang);
  r.showLangMismatch = langFlip(p.show.join(' '), lang);
  r.srcMisattributedRaw = c.kind === 'answer' && p.src?.page && (c.must || []).length
    ? !(c.must || []).every((grp) => grp.some((alt) => squash(mapText(c)).includes(squash(alt)))) : null; // what the model wrote
  r.srcMisattributed = c.kind === 'answer' && g.ok && g.src?.page && (c.must || []).length
    ? !(c.must || []).every((grp) => grp.some((alt) => squash(mapText(c)).includes(squash(alt)))) : null;
  r.parsed = { show: p.show, speak: p.spoken, point: p.point, src: p.src, noSrc: p.noSrc, why: r.why };
  return r;
}

// Why a run counts as a failure (empty = clean). Used for the worst list and the failing-case table.
export function issues(r) {
  const out = [];
  if (r.kind === 'nosource') {
    if (!r.noAnswerOK) out.push(r.saidInWords ? 'said "couldn\'t find" in words, no [NOSRC] (gate let it through)' : 'answered a question with no source');
  } else {
    if (r.falseNoAnswer) out.push(r.grounded ? 'said "couldn\'t find" in words although the sources have it' : `blocked by the gate (${r.why}) although the sources have it`);
    else if (!r.answerOK) out.push(r.pointOK === false ? 'wrong or missing pointer' : 'answer missing a required fact');
    if (r.pointOK === false && r.answerOK !== false) out.push('wrong or missing pointer');
  }
  for (const u of r.unsupported) out.push(`unsupported ${u}`);
  for (const x of r.c8) out.push(`C8 ${x}`);
  for (const x of r.trailingPrep) out.push(`ends on preposition ${x}`);
  for (const x of r.spokenUrl) out.push(`spoken URL ${x}`);
  if (r.noSrcTag) out.push('fact reply with no source tag passed the gate');
  if (r.badSrcForm) out.push('unusable source tag (gate: ' + r.why + ')');
  if (r.srcMisattributed) out.push('[SRC:page] shipped but the fact is only in the pack');
  return [...new Set(out)];
}

// ---------- summary ----------
const frac = (a, b) => `${a}/${b}`;
export function summarize(rs) {
  const sc = (f) => rs.filter((r) => f(r) !== null && f(r) !== undefined);
  const yes = (f) => sc(f).filter((r) => f(r)).length;
  const ans = rs.filter((r) => r.kind === 'answer');
  const s = {
    runs: rs.length,
    correctPointing: frac(yes((r) => r.pointOK), sc((r) => r.pointOK).length),
    formatMissNoPointTag: frac(rs.filter((r) => r.noPointTag).length, rs.length),
    wrongPrefixRefs: frac(rs.filter((r) => r.wrongPrefix).length, rs.length),
    unresolvableRefs: frac(rs.filter((r) => r.unresolvable).length, rs.length),
    pointNone: frac(rs.filter((r) => r.pointTag === 'none').length, rs.length),
    pointNoneOnNoTargetCases: frac(rs.filter((r) => r.pointTag === 'none' && !r.hasTarget).length, rs.filter((r) => r.pointTag && !r.hasTarget).length),
    multiplePointTags: rs.filter((r) => r.pointCount > 1).length,
    answerOK: frac(rs.filter((r) => r.kind !== 'nosource' && r.answerOK).length, rs.filter((r) => r.kind !== 'nosource').length),
    unsupportedClaims: { runs: frac(rs.filter((r) => r.unsupported.length).length, rs.length), claims: rs.reduce((n, r) => n + r.unsupported.length, 0) },
    correctCouldntFind: frac(yes((r) => r.noAnswerOK), sc((r) => r.noAnswerOK).length),
    viaNoSrc: frac(rs.filter((r) => r.kind === 'nosource' && r.viaNoSrc).length, sc((r) => r.noAnswerOK).length),
    saidInWordsNoNosrc: rs.filter((r) => r.saidInWords).length,
    falseCouldntFind: frac(rs.filter((r) => r.falseNoAnswer).length, rs.filter((r) => r.kind !== 'nosource').length),
    c8Violations: { runs: frac(ans.filter((r) => r.c8.length).length, ans.length), violations: ans.reduce((n, r) => n + r.c8.length, 0) },
    trailingPrepRaw: frac(rs.filter((r) => r.trailingPrep.length).length, rs.length),
    trailingPrepShipped: frac(rs.filter((r) => r.trailingPrepShipped.length).length, rs.length),
    spokenUrlRaw: frac(rs.filter((r) => r.spokenUrl.length).length, rs.length),
    spokenUrlShipped: frac(rs.filter((r) => r.spokenUrlShipped.length).length, rs.length),
    gateBlocked: frac(rs.filter((r) => !r.grounded).length, rs.length),
    gateCaughtUnsupported: rs.filter((r) => r.gateCaught.length).length,
    info: {
      showTooLong: rs.filter((r) => r.showTooLong).length,
      speakTooLong: rs.filter((r) => r.speakTooLong).length,
      langMismatch: rs.filter((r) => r.langMismatch).length,
      showLangMismatch: rs.filter((r) => r.showLangMismatch).length,
      srcMisattributed: rs.filter((r) => r.srcMisattributed).length,
      badSrcForm: rs.filter((r) => r.badSrcForm).length,
      badSrcFormRaw: rs.filter((r) => r.badSrcFormRaw).length,
      srcMisattributedRaw: rs.filter((r) => r.srcMisattributedRaw).length,
      passedWithoutSrc: rs.filter((r) => r.noSrcTag).length,
      crossSource: rs.filter((r) => r.crossSource?.length).length,
      urlInShow: rs.filter((r) => r.urlInShow).length,
      formatBad: rs.filter((r) => r.kind !== 'nosource' && !r.formatOK).length,
    },
  };
  const weight = (r) => (r.kind === 'nosource' ? (r.noAnswerOK ? 0 : 3) : (r.answerOK ? 0 : 2)) + r.unsupported.length * 3 + r.c8.length + r.trailingPrep.length * 2 + r.spokenUrl.length * 2;
  s.worst = rs.map((r) => ({ r, f: weight(r) })).filter((x) => x.f > 0).sort((a, b) => b.f - a.f).slice(0, 3)
    .map(({ r, f }) => ({ id: r.id, lang: r.lang, score: f, issues: issues(r), raw: r.raw }));
  return s;
}

// ---------- dry mode ----------
async function dry() {
  const samples = JSON.parse(read('dry-samples.json')).samples;
  const cases = new Map(casesFile.cases.map((c) => [c.id, c]));
  let mismatches = 0;
  const rs = [];
  for (const sm of samples) {
    const c = cases.get(sm.case);
    const r = scoreRun(c, sm.lang, sm.raw, packSources(packFor(hostOfPage(c))));
    r.raw = sm.raw;
    rs.push(r);
    const got = {
      grounded: r.grounded, why: r.why, viaNoSrc: r.viaNoSrc, formatOK: r.formatOK, pointOK: r.pointOK, answerOK: r.answerOK, unsupported: r.unsupported.length,
      noAnswerOK: r.noAnswerOK, saidInWords: r.saidInWords, falseNoAnswer: r.falseNoAnswer, c8: r.c8.length, trailingPrep: r.trailingPrep.length,
      trailingPrepShipped: r.trailingPrepShipped.length, spokenUrl: r.spokenUrl.length, spokenUrlShipped: r.spokenUrlShipped.length, srcMisattributed: r.srcMisattributed,
      badSrcForm: r.badSrcForm, badSrcFormRaw: r.badSrcFormRaw, srcMisattributedRaw: r.srcMisattributedRaw, noSrcTag: r.noSrcTag, crossSource: r.crossSource.length, noPointTag: r.noPointTag, wrongPrefix: r.wrongPrefix, unresolvable: r.unresolvable,
      langMismatch: r.langMismatch, showLangMismatch: r.showLangMismatch,
    };
    const bad = Object.entries(sm.expect).filter(([k, v]) => got[k] !== v);
    if (bad.length) mismatches++;
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${sm.case}/${sm.lang} ${sm.label}${bad.length ? `\n       expected ${JSON.stringify(Object.fromEntries(bad))} got ${JSON.stringify(Object.fromEntries(bad.map(([k]) => [k, got[k]])))}` : ''}`);
  }
  const s = summarize(rs);
  console.log('\nSummary over the hand-written samples (some are deliberately bad, so non-zero is expected here):');
  console.log(JSON.stringify({ ...s, worst: undefined }, null, 2));
  console.log(`\nDRY RUN ${mismatches ? `FAILED: ${mismatches} sample(s) scored differently than expected` : `PASSED: all ${samples.length} samples scored as expected`}`);
  process.exit(mismatches ? 1 : 0);
}

// ---------- live mode ----------
const instHeaders = () => ({ 'x-tuntun-install': crypto.randomUUID() });
const blocked = (msg) => { console.log(`BLOCKED: ${msg}`); process.exit(3); };

async function savePacks(proxy, hdr) {
  const hosts = [...new Set(casesFile.cases.map(hostOfPage))];
  const out = {};
  for (const h of hosts) {
    const res = await fetch(`${proxy}/v1/pack?host=${encodeURIComponent(h)}`, { headers: hdr });
    if (!res.ok) blocked(`GET /v1/pack?host=${h} gave HTTP ${res.status}`);
    out[h] = await res.json();
  }
  fs.writeFileSync(path.join(here, 'knowledge/pack-by-host.json'), JSON.stringify(out, null, 1));
  return out;
}

async function live(args) {
  const proxy = (args.proxy || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  const hdr = { ...instHeaders(), 'content-type': 'application/json' };
  let res;
  try { res = await fetch(`${proxy}/v1/models`, { headers: hdr }); } catch (e) { blocked(`proxy not reachable at ${proxy} (${e.cause?.code || e.message}). Start it with: cd tuntun/proxy; npm run dev`); }
  const text = await res.text();
  if (res.status === 500 && /missing ILMU_API_KEY/i.test(text)) blocked('proxy returned 500 "missing ILMU_API_KEY". Copy the owner key file into tuntun/proxy/.dev.vars (never paste it in chat).');
  if (args['list-models']) { console.log(res.status, text.slice(0, 1500)); process.exit(0); }
  if (!args.model) { console.log(`Pass --model <id>. GET /v1/models gave ${res.status}: ${text.slice(0, 800)}`); process.exit(2); }

  const packs = await savePacks(proxy, hdr); // the pack as the proxy serves it; saved so --dry uses the same shape
  const langs = args.lang === 'both' || !args.lang ? ['en', 'ms'] : [args.lang];
  const only = args.only ? new Set(args.only.split(',')) : null;
  const jobs = casesFile.cases.filter((c) => !only || only.has(c.id)).flatMap((c) => langs.map((l) => [c, l]));
  const maxCalls = +args['max-calls'] || 60;
  if (jobs.length > maxCalls) blocked(`${jobs.length} calls planned, over --max-calls ${maxCalls}. Use --only or --lang.`);
  const pace = +args['pace-ms'] || 2300;
  const rs = [], models = new Set();
  let calls = 0;
  for (const [c, lang] of jobs) {
    const sources = packSources(packs[hostOfPage(c)]); // pass 1 of background.js turn(): page + pack
    const pg = casesFile.pages[c.page];
    const messages = [
      { role: 'system', content: systemPrompt(lang) },
      { role: 'user', content: `PAGE: ${pg.title} ${pg.url}\nPAGE MAP:\n${mapText(c)}\n\n${sourcesBlock(sources)}\n\n${c.q}` },
    ];
    const t0 = Date.now();
    let out = null, err = null, firstMs = null;
    for (let attempt = 0; attempt < 2 && out === null; attempt++) {
      calls++;
      let r;
      try {
        r = await fetch(`${proxy}/v1/chat/completions`, { method: 'POST', headers: hdr, body: JSON.stringify({ model: args.model, messages, stream: true }), signal: AbortSignal.timeout(30000) });
      } catch (e) { err = `fetch failed: ${e.message}`; break; }
      if (r.status === 429) { await new Promise((x) => setTimeout(x, 20000)); continue; }
      if (!r.ok) { err = `HTTP ${r.status} ${(await r.text()).slice(0, 200)}`; break; }
      try {
        const copy = r.clone();
        out = await readSse(r, () => { firstMs ??= Date.now() - t0; });
        const m = /"model"\s*:\s*"([^"]+)"/.exec(await copy.text());
        if (m) models.add(m[1]);
      } catch (e) { err = `stream failed: ${e.message}`; break; }
    }
    const ms = Date.now() - t0;
    let run;
    if (out === null) {
      run = { id: c.id, lang, kind: c.kind, hasTarget: !!c.point, grounded: false, why: 'error', viaNoSrc: false, formatOK: false, pointOK: c.point?.ids && c.kind !== 'nosource' ? false : null, unsupported: [], gateCaught: [], noAnswerOK: c.kind === 'nosource' ? false : null, saidInWords: null,
        falseNoAnswer: c.kind === 'nosource' ? null : true, answerOK: false, c8: [], trailingPrep: [], trailingPrepShipped: [], spokenUrl: [], spokenUrlShipped: [], error: err };
    } else run = scoreRun(c, lang, out, sources);
    run.raw = out ?? `ERROR ${err}`; run.ms = ms; run.firstMs = firstMs; run.question = c.q; run.qlang = c.qlang;
    rs.push(run);
    console.log(`${c.id}/${lang} ${ms} ms ${run.answerOK ? 'ok' : 'x '} ${run.error ? run.error : issues(run).join('; ')}`);
    await new Promise((x) => setTimeout(x, pace));
  }
  report(rs, { langs, models: [...models], calls, requested: args.model, md: args.md });
}

// Totals, latency, the saved JSON and the markdown. Shared by --live and --rescore.
function report(rs, { langs, models, calls, requested, md, source }) {
  const lat = rs.map((r) => r.ms).sort((a, b) => a - b);
  const first = rs.map((r) => r.firstMs).filter((x) => x != null).sort((a, b) => a - b);
  const pick = (a, q) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : null);
  const s = summarize(rs);
  s.byLang = Object.fromEntries(langs.map((l) => { const x = summarize(rs.filter((r) => r.lang === l)); return [l, { correctPointing: x.correctPointing, answerOK: x.answerOK, unsupported: x.unsupportedClaims.runs, couldntFind: x.correctCouldntFind, falseCouldntFind: x.falseCouldntFind, c8: x.c8Violations.runs, trailingPrepRaw: x.trailingPrepRaw, spokenUrlRaw: x.spokenUrlRaw }]; }));
  s.latencyMs = { median: pick(lat, 0.5), p90: pick(lat, 0.9), firstTokenMedian: pick(first, 0.5), firstTokenP90: pick(first, 0.9) };
  s.modelIds = models; s.chatCalls = calls; s.requestedModel = requested;
  const outDir = path.join(here, 'results'); fs.mkdirSync(outDir, { recursive: true });
  const file = source || path.join(outDir, `grounded-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify({ summary: s, runs: rs }, null, 2));
  console.log(JSON.stringify({ ...s, worst: undefined }, null, 2));
  console.log(`wrote ${path.relative(process.cwd(), file)}`);
  if (md) fs.writeFileSync(path.resolve(md), markdown(s, rs, path.relative(path.join(here, '..'), file).replace(/\\/g, '/')));
}

// Score the saved raw replies of an earlier --live run again with the current scorer (no model calls).
function rescore(args) {
  const file = path.resolve(args.rescore);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const cases = new Map(casesFile.cases.map((c) => [c.id, c]));
  const rs = saved.runs.map((o) => {
    const c = cases.get(o.id);
    if (o.error) return o;
    const r = scoreRun(c, o.lang, o.raw, packSources(packFor(hostOfPage(c))));
    return Object.assign(r, { raw: o.raw, ms: o.ms, firstMs: o.firstMs, question: o.question, qlang: o.qlang });
  });
  const langs = [...new Set(rs.map((r) => r.lang))];
  report(rs, { langs, models: saved.summary.modelIds, calls: saved.summary.chatCalls, requested: saved.summary.requestedModel, md: args.md, source: file });
}
// ---------- markdown report ----------
const cell = (x) => String(x).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ⏎ ');
function markdown(s, rs, jsonPath) {
  const L = [];
  L.push('# CR-02 grounded eval, round 1 (live ILMU)', '');
  L.push(`Run: ${new Date().toISOString()}. Model requested \`${s.requestedModel}\`, model ids seen in the stream: ${s.modelIds.map((m) => `\`${m}\``).join(', ') || 'none'}. ${s.chatCalls} chat calls. Raw data: \`${jsonPath}\`.`);
  L.push('Commands: `node eval/score-grounded.mjs --live --model ' + s.requestedModel + ' --lang both` (46 calls, saved the raw replies), then `node eval/score-grounded.mjs --rescore ' + jsonPath + ' --md eval/results-r1.md` (scores the same saved replies again after the scorer was refined; no new calls). Prompt, parser, source block and grounding gate are imported from `extension/llm.js`; sources = page map + the pack from `GET /v1/pack?host=` (pass 1 of `background.js` turn()). Pass 2 (linked pages) is not simulated.', '');
  L.push('## Scores (count/total runs; each case runs in en and ms)', '');
  L.push('| measure | all | en | ms | target |', '|---|---|---|---|---|');
  const bl = (k) => Object.keys(s.byLang).map((l) => s.byLang[l][k]);
  const row = (name, all, key, target) => L.push(`| ${name} | ${all} | ${key ? bl(key).join(' | ') : ' | '} | ${target} |`);
  row('correct pointing (9 cases with a target)', s.correctPointing, 'correctPointing', 'all');
  row('format misses: reply with no POINT tag (all runs)', s.formatMissNoPointTag, null, '0');
  row('wrong-prefix refs (e/t form) and unresolvable refs (all runs)', `${s.wrongPrefixRefs} and ${s.unresolvableRefs}`, null, '0');
  row('answer correct (answer and link runs)', s.answerOK, 'answerOK', 'all');
  row('unsupported claims (runs with one; claims shown to the user)', `${s.unsupportedClaims.runs} (${s.unsupportedClaims.claims} claims)`, 'unsupported', '0');
  row('correct couldn\'t-find (cases with no answer)', s.correctCouldntFind, 'couldntFind', 'all');
  row('  of which the model wrote [NOSRC] itself', s.viaNoSrc, null, 'all');
  row('false couldn\'t-find (answerable, blocked or said so)', s.falseCouldntFind, 'falseCouldntFind', '0');
  row('C8 violations (answer runs, runs with one)', `${s.c8Violations.runs} (${s.c8Violations.violations} items)`, 'c8', '0');
  row('trailing-preposition endings, raw model output', s.trailingPrepRaw, 'trailingPrepRaw', '0');
  row('trailing-preposition endings, after cleanText (shipped)', s.trailingPrepShipped, null, '0');
  row('spoken URLs, raw model output', s.spokenUrlRaw, 'spokenUrlRaw', '0');
  row('spoken URLs, after cleanText (shipped)', s.spokenUrlShipped, null, '0');
  L.push('', `Latency: median ${s.latencyMs.median} ms, p90 ${s.latencyMs.p90} ms for the full reply; first content token median ${s.latencyMs.firstTokenMedian} ms, p90 ${s.latencyMs.firstTokenP90} ms.`);
  L.push(`Other: replies blocked by the gate ${s.gateBlocked}; answer replies that passed the gate with no source tag at all ${s.info.passedWithoutSrc}/32; malformed source tags such as [SRC:S1|date] or a bare [S3] ${s.info.badSrcForm}; numbers or months from another fact in the same sources (not counted as unsupported) in ${s.info.crossSource} runs; blocked replies that carried an unsupported number ${s.gateCaughtUnsupported}; prose "couldn't find" with no [NOSRC] ${s.saidInWordsNoNosrc}; \`[SRC:page]\` on a fact that is only in the pack ${s.info.srcMisattributed}; address written in SHOW ${s.info.urlInShow}; answer replies with no SHOW or no speech ${s.info.formatBad}; SHOW over 8 words on a pointing reply ${s.info.showTooLong}; SPEAK over 2 sentences ${s.info.speakTooLong}; language mismatch ${s.info.langMismatch} (SHOW only ${s.info.showLangMismatch}).`, '');
  const failing = rs.map((r) => ({ r, i: issues(r) })).filter((x) => x.i.length || x.r.error);
  L.push(`## Failing runs (${failing.length}/${rs.length})`, '');
  if (!failing.length) L.push('None.');
  for (const { r, i } of failing) {
    L.push(`### ${r.id} / ${r.lang} (${r.kind}, question language ${r.qlang})`, '');
    L.push(`- Question: ${r.question}`, `- Problems: ${r.error ? `ERROR ${r.error}` : i.join('; ')}`, `- Gate: grounded=${r.grounded}${r.why ? ` (${r.why})` : ''}, point=${r.parsed?.point?.id ?? 'none'}, src=${r.parsed?.src ? (r.parsed.src.page ? 'page' : r.parsed.src.url) : 'none'}, ${r.ms} ms`, '- Model output:', '', '```', r.raw, '```', '');
  }
  return L.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); args[k] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
  if (args.dry) await dry();
  else if (args.packs) { const px = (args.proxy || 'http://127.0.0.1:8787').replace(/\/+$/, ''); const o = await savePacks(px, instHeaders()); console.log('saved', Object.entries(o).map(([h, p]) => `${h}: ${p.entries.length} entries`).join(', ')); }
  else if (args.rescore) rescore(args);
  else if (args.live) await live(args);
  else { console.log('Usage: node eval/score-grounded.mjs --dry | --packs | --live --model <id> [--lang en|ms|both] [--only ids] [--pace-ms N] [--max-calls N] [--md path] | --live --list-models'); process.exit(2); }
}

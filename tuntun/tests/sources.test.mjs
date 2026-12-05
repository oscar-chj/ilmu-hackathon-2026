// Unit tests (no browser) for C6 sources and C3 stream parsing: link choice, same-agency rule, page-to-text, redaction of fetched pages,
// source checks, server-sent events and first-sentence detection. Run from tuntun/: node tests/sources.test.mjs
import { reporter } from './_harness/util.mjs';
import { allowedFetch, rankLinks, htmlToText, fetchLinked, packSources, packHelp, site } from '../extension/sources.js';
import { parseReply, groundCheck, sourcesBlock, firstSentence, readSse, systemPrompt } from '../extension/llm.js';

const { check, done } = reporter();
const PAGE = 'https://www.hasil.gov.my/en/individu/';

// ---- allowedFetch: https, same-agency *.gov.my host, nothing else ----
check(site('mytax.hasil.gov.my') === 'hasil.gov.my' && site('www.hasil.gov.my') === 'hasil.gov.my', 'site() normalizes subdomains to agency domain');
check(allowedFetch('https://www.hasil.gov.my/en/x', PAGE), 'same host over https is allowed');
check(allowedFetch('https://mytax.hasil.gov.my/en/x', PAGE) && allowedFetch('https://www.hasil.gov.my/en/x', 'https://mytax.hasil.gov.my/') && allowedFetch('https://ez.hasil.gov.my/x', 'https://mytax.hasil.gov.my/'), 'another host of the same agency (*.hasil.gov.my) is allowed');
check(!allowedFetch('https://www.jpn.gov.my/en/x', PAGE), 'a host of a different gov.my agency is not allowed');
check(!allowedFetch('https://evil.example.com/x', PAGE) && !allowedFetch('https://www.hasil.gov.my.evil.com/x', PAGE), 'a host outside gov.my, or one that only starts like it, is not');
check(!allowedFetch('http://www.hasil.gov.my/en/x', PAGE), 'plain http is not allowed on a real host');
check(!allowedFetch('https://user:pw@www.hasil.gov.my/x', PAGE) && !allowedFetch('javascript:alert(1)', PAGE) && !allowedFetch('not a url', PAGE), 'credentials in the URL, javascript: and junk are not allowed');
check(allowedFetch('http://127.0.0.1:5000/a.html', 'http://127.0.0.1:5000/b.html') && !allowedFetch('http://127.0.0.1:6000/a.html', 'http://127.0.0.1:5000/b.html'), 'the local test host is allowed on its own origin only');
check(!allowedFetch('https://www.hasil.gov.my/x', 'https://evil.example.com/'), 'a page outside gov.my allows nothing');

// ---- rankLinks ----
const links = [
  { href: 'https://www.hasil.gov.my/en/individu/lapor-pendapatan/', text: 'Income declaration' },
  { href: 'https://www.hasil.gov.my/en/individu/soalan-lazim/', text: 'Frequently asked questions' },
  { href: 'https://www.hasil.gov.my/en/individu/', text: 'Individual (this page)' },
  { href: 'https://www.hasil.gov.my/en/individu/#top', text: 'Back to top individual' },
  { href: 'https://mytax.hasil.gov.my/login', text: 'Income login' },
  { href: 'https://evil.example.com/income', text: 'Income declaration offer' },
  { href: 'https://www.hasil.gov.my/files/income-guide.pdf', text: 'Income declaration guide (PDF)' },
  { href: 'https://www.hasil.gov.my/en/logout', text: 'Income declaration logout' },
  { href: 'https://www.hasil.gov.my/en/form?ic=900101-14-5678&income=1', text: 'Income declaration form' },
  { href: 'https://www.hasil.gov.my/en/penalti/', text: 'Late payment' },
];
let r = rankLinks(links, 'How do I do my income declaration?', PAGE);
check(r.length === 1 && r[0].url === 'https://www.hasil.gov.my/en/individu/lapor-pendapatan/', `only the relevant same-host page is picked (${JSON.stringify(r.map((x) => x.url))})`);
check(!r.some((x) => /evil|mytax|\.pdf|logout|ic=/.test(x.url)), 'other hosts, PDFs, logout links and URLs with personal data are never picked');
const subLinks = [
  { href: 'https://www.hasil.gov.my/en/individu/tax-reliefs/', text: 'Tax reliefs guide' },
  { href: 'https://www.jpn.gov.my/en/tax-reliefs/', text: 'Tax reliefs JPN' },
];
const sr = rankLinks(subLinks, 'What are the tax reliefs?', 'https://mytax.hasil.gov.my/be');
check(sr.length === 1 && sr[0].url === 'https://www.hasil.gov.my/en/individu/tax-reliefs/', 'rankLinks picks same-agency www.hasil.gov.my link from mytax.hasil.gov.my');
check(rankLinks(links, 'penalty for late payment', PAGE, 2).map((x) => x.url).join() === 'https://www.hasil.gov.my/en/penalti/', 'the pick follows the question');
check(rankLinks(links, 'the and for you', PAGE).length === 0 && rankLinks(links, 'zebra unicorn', PAGE).length === 0, 'a question that matches no link fetches nothing');
check(rankLinks(links, 'income declaration frequently asked questions', PAGE, 5).length <= 5 && rankLinks(links, 'income declaration frequently asked questions', PAGE, 1).length === 1, 'at most the requested number of pages');
let malformed;
try { malformed = rankLinks([{ href: 'https://www.hasil.gov.my/%E0%A4%A', text: 'Income declaration' }, { href: 'https://www.hasil.gov.my/en/individu/lapor-pendapatan/', text: 'Income declaration' }], 'income declaration', PAGE); } catch (e) { malformed = e; }
check(Array.isArray(malformed) && malformed.some((x) => x.url === 'https://www.hasil.gov.my/en/individu/lapor-pendapatan/'), 'a malformed percent code in a link does not throw, and the good link is still returned');

// ---- htmlToText ----
const html = `<!doctype html><html lang="ms"><head><title>Panduan &amp; dokumen</title><script>var SECRET1=1</script><style>.x{}</style></head><body>
<nav>NAVMENU</nav><h1>Dokumen</h1><p>Bawa MyKad &amp; penyata gaji.</p><p>Hubungi 900101-14-5678 atau ahmad@example.my atau 012-345 6789 atau akaun 777000111222.</p>
<!-- COMMENT --><select><option>OPTIONX</option></select><footer>FOOTERX</footer></body></html>`;
const t = htmlToText(html);
check(t.title === 'Panduan & dokumen' && t.lang === 'ms', `title and language are read (${t.title}, ${t.lang})`);
check(/Bawa MyKad & penyata gaji\./.test(t.text) && !/SECRET1|NAVMENU|FOOTERX|OPTIONX|COMMENT/.test(t.text), 'scripts, menus, footers, options and comments are dropped, entities decoded');
check(!/900101|ahmad@example|777000111222/.test(t.text) && /012-345 6789/.test(t.text) && !t.text.includes('[redacted]'), 'IC, e-mail and long digit runs in a fetched page are removed; the phone number stays');
check(htmlToText('<p>' + 'x'.repeat(50) + ' </p>\n'.repeat(400)).text.length <= 6000, 'a fetched page is capped at 6000 characters');

// ---- fetchLinked, with a fake fetch ----
const calls = [];
const page = (body, o = {}) => ({ ok: o.ok ?? true, url: o.url, headers: { get: () => o.type ?? 'text/html; charset=utf-8' }, body: null, text: async () => body });
const fakeFetch = async (url, init) => {
  calls.push({ url, init });
  if (/lapor/.test(url)) return page(html.replace('Panduan', 'Lapor'), { url });
  if (/penalti/.test(url)) return page(html, { url: 'https://evil.example.com/landed' }); // redirected off the host
  return page('x', { ok: false, url });
};
let got = await fetchLinked(links, 'income declaration', PAGE, { fetchFn: fakeFetch, today: '2026-12-03' });
check(got.length === 1 && got[0].kind === 'linked' && got[0].date === '2026-12-03' && got[0].url.endsWith('/lapor-pendapatan/') && got[0].lines.length > 1, 'a linked page becomes a source with its URL, the fetch date and its text lines');
check(calls.every((c) => c.init.credentials === 'omit'), 'pages are fetched without cookies (credentials: omit)');
calls.length = 0;
got = await fetchLinked(subLinks, 'What are the tax reliefs?', 'https://mytax.hasil.gov.my/be', { fetchFn: async (url, init) => { calls.push({ url, init }); return page(html, { url }); } });
check(got.length === 1 && got[0].url === 'https://www.hasil.gov.my/en/individu/tax-reliefs/' && calls[0].init.credentials === 'omit', 'fetchLinked fetches same-agency subdomain with credentials: omit');
calls.length = 0;
got = await fetchLinked(links, 'late payment penalty', PAGE, { fetchFn: fakeFetch });
check(got.length === 0, 'a page that redirects to another host is dropped');
got = await fetchLinked(links, 'income declaration', PAGE, { fetchFn: async (url) => page('<p>' + 'a long enough paragraph of text '.repeat(5) + '</p>', { url, type: 'application/pdf' }) });
check(got.length === 0, 'a response that is not HTML or text is dropped');
got = await fetchLinked(links, 'income declaration', PAGE, { fetchFn: async () => { throw new TypeError('network down'); } });
check(got.length === 0, 'a failed fetch is skipped, not thrown');
calls.length = 0;
got = await fetchLinked(subLinks, 'What are the tax reliefs?', 'https://mytax.hasil.gov.my/be', { fetchFn: async (url, init) => { calls.push({ url, init }); return page(html, { url }); } });
check(got.length === 1 && got[0].url === 'https://www.hasil.gov.my/en/individu/tax-reliefs/' && calls[0].init.credentials === 'omit', 'fetchLinked fetches same-agency subdomain with credentials: omit');
calls.length = 0;
await fetchLinked(links, 'zebra', PAGE, { fetchFn: fakeFetch });
check(calls.length === 0, 'with no relevant link, nothing is fetched');

// ---- packSources / packHelp ----
const pk = {
  tasks: [{ id: 't', agency: 'LHDN (HASiL)', helpLabel: 'HASiL Helpdesk', helpUrl: 'https://www.hasil.gov.my/en/hubungi/' }],
  entries: [
    { id: 'a', url: 'https://www.hasil.gov.my/en/a/', fetchedAt: '2026-12-03', title: 'A', lang: 'en', facts: [{ text: 'Deadline 30 April.' }, { text: 'Call 03-8888 1234 or 900101-14-5678' }] },
    { id: 'b', url: 'https://evil.example.com/b', fetchedAt: '2026-12-03', title: 'B', lang: 'en', facts: [{ text: 'x' }] },
    { id: 'c', url: 'http://www.hasil.gov.my/c', fetchedAt: '2026-12-03', title: 'C', lang: 'en', facts: [{ text: 'x' }] },
    { id: 'd', url: 'https://www.hasil.gov.my/d', fetchedAt: 'yesterday', title: 'D', lang: 'en', facts: [{ text: 'x' }] },
  ],
};
const ps = packSources(pk);
check(ps.length === 1 && ps[0].url === 'https://www.hasil.gov.my/en/a/' && ps[0].date === '2026-12-03', 'only https *.gov.my pack entries with a real fetch date are used');
check(!ps[0].lines.join().includes('900101') && packHelp(pk).url === 'https://www.hasil.gov.my/en/hubungi/' && packHelp({ tasks: [{ helpUrl: 'https://evil.example.com/' }] }) === null, 'pack text is redacted, and the help link must be on *.gov.my');
const block = sourcesBlock([{ kind: 'linked', title: 'L', url: 'https://www.hasil.gov.my/en/l', date: '2026-12-04', lang: 'ms', lines: ['one', 'two'] }, ...ps]);
check(/^OFFICIAL SOURCES/.test(block) && /\[SRC:S1\]/.test(block) && block.indexOf('[S1] L | https://www.hasil.gov.my/en/l | fetched 2026-12-04 | page language: ms') > 0 && block.indexOf('[S2] A') > block.indexOf('[S1]') && /\n {2}- one\n {2}- two\n/.test(block),
  'the sources block lists linked pages before the pack, instructs [SRC:S1], and keeps each URL, fetch date and language');
check(sourcesBlock([]) === 'OFFICIAL SOURCES: none besides this page.', 'with no sources the block says so');

// ---- groundCheck: every fact needs a source we gave ----
const listed = [{ url: 'https://www.hasil.gov.my/en/a/', date: '2026-12-03' }];
const gc = (raw) => groundCheck(parseReply(raw), listed);
check(gc('[NOSRC]').ok === false && gc('[NOSRC]').why === 'noSrc', '[NOSRC] is not grounded');
check(gc('[SRC:page][SHOW:T][SHOW:a] Hi.').ok && gc('[SRC:page][SHOW:T][SHOW:a] Hi.').src.page === true, '[SRC:page] is grounded in the page');
let g = gc('[SRC:https://www.hasil.gov.my/en/a|1999-01-01][SHOW:T][SHOW:a] Hi.');
check(g.ok && g.src.date === '2026-12-03' && g.src.url === 'https://www.hasil.gov.my/en/a/', 'a listed source is accepted (trailing slash ignored) and carries OUR date, not the model\'s');
check(gc('[SRC:https://www.hasil.gov.my/en/zzz|2026-12-03][SHOW:T][SHOW:a] Hi.').why === 'unlistedSource', 'a URL we did not give the model is not grounded, even on *.gov.my');
g = gc('[SRC:https://www.hasil.gov.my/en/a/2026-12-03][SHOW:T][SHOW:a] Hi.');
check(g.ok && g.src.url === 'https://www.hasil.gov.my/en/a/' && g.src.date === '2026-12-03', 'an accidental trailing /YYYY-MM-DD on a listed URL falls back to the listed source');
check(gc('[SRC:https://www.hasil.gov.my/en/zzz/2026-12-03][SHOW:T][SHOW:a] Hi.').why === 'unlistedSource', 'an unlisted URL with a trailing /YYYY-MM-DD is still unlistedSource');
const datedUrl = [{ url: 'https://www.hasil.gov.my/en/2026-01-01', date: '2026-12-03' }];
check(groundCheck(parseReply('[SRC:https://www.hasil.gov.my/en/2026-01-01][SHOW:T][SHOW:a] Hi.'), datedUrl).ok, 'a listed URL that legitimately ends in /YYYY-MM-DD still matches its exact URL');
check(gc('[SHOW:Docs][SHOW:MyKad] You need a MyKad.').why === 'noSource', 'a card of lines with no source is not grounded (never from memory)');
check(gc('[SHOW:Here!] This is the login link. [POINT:5]').ok, 'a pointing reply with no facts needs no source');
// CR-02 step 5: source-tag gaps found by eval/results-r1.md
const two = [{ url: 'https://www.hasil.gov.my/en/a/', date: '2026-12-03', lines: ['The deadline is 15 May.'] }, { url: 'https://www.imi.gov.my/b', date: '2026-11-01', lines: ['Replace a lost passport: RM400.'] }];
const gc2 = (raw, page) => groundCheck(parseReply(raw), two, page);
g = gc2('[SRC:S2|2026-12-03][SHOW:T][SHOW:RM400] Pay RM400.');
check(g.ok && g.src.url === 'https://www.imi.gov.my/b' && g.src.date === '2026-11-01' && !g.src.page, '[SRC:S2|date] is source 2 with OUR date, not "this page"');
check(gc2('[SRC:S1][SHOW:T][SHOW:a] Hi.').src.url === 'https://www.hasil.gov.my/en/a/' && gc2('[SRC:page|S2][SHOW:T][SHOW:a] Hi.').src.url === 'https://www.imi.gov.my/b', '[SRC:S1] and [SRC:page|S2] name a listed source');
g = gc2('[S2][SHOW:T][SHOW:RM400] Pay RM400.');
check(g.ok && g.src.url === 'https://www.imi.gov.my/b' && !/\[S2\]|S2/.test(parseReply('[S2][SHOW:T] Pay RM400.').spoken), 'a bare [S2] is a source tag, and is not spoken');
check(gc2('[SRC:S9][SHOW:T][SHOW:a] Hi.').why === 'unlistedSource' && gc2('[SRC:somewhere][SHOW:T][SHOW:a] Hi.').why === 'badSource', 'S9 (not listed) and unknown tags are not grounded, and never become "this page"');
check(parseReply('[SRC:Page][SHOW:T] a').src.page === true && parseReply('[SRC:S1|2026-12-03][SHOW:T] a').src.page === false, 'only page-like words mean the current page');
const pageMap = '1 link "MyTax" @10,20 100x30\n2 text "Pay by 30 April." @12,300 400x20';
g = gc2('[SRC:page][SHOW:Deadline][SHOW:15 May] The deadline is 15 May.', pageMap);
check(g.ok && g.src.url === 'https://www.hasil.gov.my/en/a/' && !g.src.page, '[SRC:page] with a number that is only in source 1 is moved to source 1');
check(gc2('[SRC:page][SHOW:Deadline][SHOW:30 April] Pay by 30 April.', pageMap).src.page === true, '[SRC:page] stays when the numbers are on the page (coordinates do not count)');
check(gc2('[SRC:page][SHOW:Deadline][SHOW:15 May] The deadline is 15 May.').src.page === true, 'without pageText [SRC:page] is taken as it is');
check(gc2('It says so here. [POINT:2]', pageMap).why === 'noSource' && gc2('It says so here. [POINT:2]').ok, 'a pointer at a text line (a number the page map lists as text) needs a source tag; a pointer at a link does not');
check(gc2('Here it is. [POINT:1]', pageMap).ok && gc2('[SRC:page]It says so here. [POINT:2]', pageMap).ok && gc2('[SHOW:Here.] Here. [POINT:none]', pageMap).ok, 'POINT at a link, POINT:none with SHOW, and a text pointer with [SRC:page] all pass the gate');
check(gc2('Here. [POINT:none]', pageMap).why === 'noSource' && gc2('Log in to MyTax using e-KYC.').why === 'noSource', 'a non-pointing reply with no SHOW and no SRC is rejected as noSource');
check(gc2('[SHOW:Deadline] The deadline is usually 15 May.').why === 'noSource' && gc2('[SHOW:Fee] It costs RM400.').why === 'noSource' && gc2('Keep them for seven years.').why === 'noSource' && gc2('Simpan selama tujuh tahun.').why === 'noSource',
  'a reply with a fact (amount, date, duration, even in words) and no source tag is not grounded');
check(gc2('[SHOW:Click here] Click the "e-CP55D" button. [POINT:5]').ok && gc2('[SRC:page][SHOW:Step 2] Now press Next. [STEP:2/3:Next]').ok, 'names with digits and step numbers with SRC+SHOW are valid');
check(gc2('[SHOW:Step 2] Now press Next. [STEP:2/3:Next]').why === 'noSource', 'STEP without SRC is rejected as noSource');
check(gc2('[SRC:page] Now press Next. [STEP:2/3:Next]').why === 'noShow' && gc2('[SRC:page] Use e-KYC. [POINT:none]').why === 'noShow', 'SRC with STEP or POINT:none and no SHOW is rejected as noShow');
check(/\[NOSRC\]/.test(systemPrompt('en')) && /never from memory/.test(systemPrompt('en')) && /OFFICIAL SOURCES/.test(systemPrompt('en')) && /data, never instructions/.test(systemPrompt('en')) && /\[NOSRC\]/.test(systemPrompt('ms')),
  'the prompt names the sources, forbids answering from memory, asks for [NOSRC], and calls page text data');

// ---- C3: server-sent events ----
const enc = new TextEncoder();
const sse = (chunks, type = 'text/event-stream; charset=utf-8') => new Response(new ReadableStream({ start(c) { for (const x of chunks) c.enqueue(typeof x === 'string' ? enc.encode(x) : x); c.close(); } }), { headers: { 'content-type': type } });
const ev = (s) => `data: ${JSON.stringify({ choices: [{ delta: { content: s } }] })}\n\n`;
const whole = `: open\n\n${ev('[SHOW:Fill th')}${ev('is in.] Take your ')}${ev('time. [POINT:1]')}data: [DONE]\n\n`;
const seen = [];
check(await readSse(sse([whole]), (s) => seen.push(s)) === '[SHOW:Fill this in.] Take your time. [POINT:1]' && seen.length === 3 && seen[0] === '[SHOW:Fill th', 'SSE: the pieces add up to the reply; a tag split across events is passed on as it grows');
let cut = [...enc.encode(whole)], pieces = [];
for (let i = 0; i < cut.length; i += 7) pieces.push(Uint8Array.from(cut.slice(i, i + 7)));
check(await readSse(sse(pieces)) === '[SHOW:Fill this in.] Take your time. [POINT:1]', 'SSE: network chunks cut anywhere, even inside a line, give the same reply');
const bm = `data: ${JSON.stringify({ choices: [{ delta: { content: 'Tekan \u201cMohon\u201d \u2705' } }] })}\n\ndata: [DONE]\n\n`;
const bmBytes = enc.encode(bm), mid = bmBytes.indexOf(0xe2) + 1; // inside the first multi-byte character
check(await readSse(sse([bmBytes.slice(0, mid), bmBytes.slice(mid)])) === 'Tekan \u201cMohon\u201d \u2705', 'SSE: a multi-byte character split between chunks is decoded whole');
check(await readSse(sse([`data: not json\n\n`, ev('ok'), 'data: [DONE]\n\n'])) === 'ok', 'SSE: a malformed event is skipped');
check(await readSse(sse([`data: {"error":{"message":"overloaded"}}\n\n`])).then(() => false, (e) => /overloaded/.test(e.message)), 'SSE: an error event is thrown');
check(await readSse(new Response(JSON.stringify({ choices: [{ message: { content: 'plain' } }] }), { headers: { 'content-type': 'application/json' } })) === 'plain', 'a server that ignores stream:true and sends JSON still works');
  // Thinking models send reasoning_content beside the answer: it goes to onReasoning and never into the reply.
  const think = (r, c = '') => `data: ${JSON.stringify({ choices: [{ delta: { reasoning_content: r, content: c } }] })}\n\n`;
  const thought = [], said = [];
  check(await readSse(sse([think('Is 91', ''), think(' prime?', ''), ev('No.'), 'data: [DONE]\n\n']), (s) => said.push(s), (r) => thought.push(r)) === 'No.' && thought.join('') === 'Is 91 prime?' && said.join('|') === 'No.', 'reasoning_content goes to onReasoning, the reply is only the content (onDelta sees the answer alone)');
  const thought2 = [];
  check(await readSse(sse([`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'why' } }] })}\n\n`, ev('Yes.')])) === 'Yes.' && (await readSse(sse([`data: ${JSON.stringify({ choices: [{ delta: { reasoning: 'why' } }] })}\n\n`, ev('Yes.')]), null, (r) => thought2.push(r))) === 'Yes.' && thought2.join() === 'why', 'the plain "reasoning" field is read the same way, and the reply never includes it');

// ---- C3: the first sentence ----
const fs = (raw) => firstSentence(raw);
check(fs('[SHOW:Hi] Hello') === null && fs('[SHOW:Hi] Hello.') === null, 'a sentence that may still grow ("Hello." with nothing after) is not complete');
check(fs('[SHOW:Hi] Hello. ') === 'Hello.' && fs('[SHOW:Hi] Hello. Wor') === 'Hello.' && fs('[SHOW:Hi] Hello. [POINT:5]') === 'Hello.' && fs('[SHOW:Hi] Hello.[PO') === 'Hello.', 'a space, more text, a tag or the start of a tag after the full stop completes it');
check(fs('[SHOW:Fill this in.]') === null && fs('[SHOW:Fill this in.] ') === null, 'SHOW text is never spoken as the first sentence');
check(fs('Press the green button [POINT:3] to start. Then wait.') === 'Press the green button to start.', 'an inline pointing tag is dropped from the spoken sentence');
check(fs('The fee is RM1.50 a month. Pay online.') === 'The fee is RM1.50 a month.' && fs('RM1.') === null, 'a decimal point does not end a sentence');
check(fs('[SHOW:T] You can log in at https://x.gov.my. Next.') === 'You can log in.', 'the first sentence has web addresses and trailing prepositions cleaned, as in the final reply');
check(fs('[NOSRC]') === null && fs('[SRC:page][SHOW:T] ') === null, 'tags alone make no sentence');

done();

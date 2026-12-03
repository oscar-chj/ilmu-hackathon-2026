// C6 sources the service worker gathers for a turn, besides the page itself:
//   linked pages: official pages that the current page links to, on the SAME host, fetched on demand
//   the knowledge pack: static facts from the proxy (see llm.js pack())
// Everything here is redacted and capped before it can reach the model. A module for the service worker; tests import it in Node.
import './redact.js';
const { redact } = globalThis.TT_REDACT;

export const MAX_LINKED = 2, PAGE_CHARS = 6000, FETCH_MS = 4000, FETCH_BYTES = 400000;

const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
export const isGovHost = (h) => /(^|\.)gov\.my$/i.test(h);

// May the worker fetch `href` while the user is on `pageUrl`? Only https, on the page's own *.gov.my host. The local test host
// (http://127.0.0.1, same origin only) mirrors the manifest's local-testing entry and goes away with it before release.
export function allowedFetch(href, pageUrl) {
  let u, p;
  try { u = new URL(href); p = new URL(pageUrl); } catch { return false; }
  if (u.origin === p.origin && p.protocol === 'http:' && p.hostname === '127.0.0.1') return true;
  return u.protocol === 'https:' && p.protocol === 'https:' && isGovHost(u.hostname) && u.hostname.toLowerCase() === p.hostname.toLowerCase() && !u.username && !u.password;
}

const STOP = new Set(('the and for you your how what when where which who with from that this are can does did not any have has will would about into over need want please tell show give get '
  + 'yang dan untuk dengan dari ini itu boleh nak macam mana apa bila bagaimana adakah saya anda kita tak tidak ada pada ke di satu').split(' '));
const SHORT_OK = new Set(['ic', 'be', 'ea', 'ep']);
const words = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').split(' ')
  .filter((w) => (w.length >= 3 || SHORT_OK.has(w)) && !STOP.has(w));
const SKIP_LINK = /\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|jpe?g|png|gif|svg|mp[34]|csv)(?:[?#]|$)|log-?(?:in|out)|sign-?(?:in|out)|logout|keluar|daftar-masuk/i;
const SYN_GROUPS = [
  ['fee', 'fees', 'bayaran', 'yuran', 'kadar', 'charge', 'cost', 'harga'],
  ['deadline', 'deadlines', 'due', 'tarikh', 'akhir', 'tamat'],
  ['late', 'lewat', 'lambat', 'penalty', 'penalties', 'penalti', 'denda', 'kenaikan'],
  ['appeal', 'rayuan'],
  ['hours', 'operating', 'waktu', 'operasi', 'masa'],
  ['branch', 'branches', 'office', 'offices', 'cawangan', 'pejabat', 'lokasi', 'address', 'alamat'],
  ['contact', 'hubungi', 'help', 'helpdesk', 'bantuan', 'meja', 'enquiry', 'enquiries', 'pertanyaan'],
  ['faq', 'soalan', 'lazim'],
  ['document', 'documents', 'dokumen', 'syarat'],
  ['passport', 'pasport'],
  ['lost', 'loss', 'hilang', 'kehilangan'],
  ['replace', 'replacement', 'ganti', 'gantian', 'penggantian'],
  ['tax', 'cukai', 'income', 'pendapatan', 'declaration', 'declare', 'lapor'],
  ['relief', 'pelepasan', 'medical', 'perubatan'],
  ['refund', 'balik', 'lebihan'],
  ['register', 'registration', 'daftar', 'pendaftaran'],
  ['counter', 'kaunter'],
  ['child', 'children', 'kanak', 'anak'],
  ['ic', 'mykad', 'identity', 'pengenalan'],
  ['form', 'borang'],
];
const SYN = new Map();
for (const g of SYN_GROUPS) for (const w of g) SYN.set(w, [...(SYN.get(w) || []), ...g.filter((x) => x !== w)]);

// The links worth fetching for this question: same host, not the current page, scored by the question's words (and bilingual
// EN/MS synonyms) found in the link text and path. Score 0 is dropped, so a question that matches no link fetches nothing.
export function rankLinks(links, question, pageUrl, max = MAX_LINKED) {
  const q = new Set(words(question));
  if (!q.size) return [];
  const qSyn = new Set([...q].flatMap((w) => SYN.get(w) || []));
  const here = (() => { try { const u = new URL(pageUrl); u.hash = ''; return u.href; } catch { return ''; } })();
  const seen = new Set(), scored = [];
  for (const l of Array.isArray(links) ? links.slice(0, 400) : []) {
    let u;
    try { u = new URL(String(l?.href)); } catch { continue; }
    u.hash = '';
    if (u.href === here || seen.has(u.href) || u.href.length > 300 || SKIP_LINK.test(u.href)) continue;
    if (!allowedFetch(u.href, pageUrl)) continue;
    if (redact(u.search) !== u.search) continue; // a query with personal data in it is never fetched
    seen.add(u.href);
    const hay = new Set(words(`${String(l.text || '').slice(0, 120)} ${decodeURIComponent(u.pathname)}`));
    let score = 0;
    for (const w of q) if (hay.has(w)) score += 2;
    for (const w of qSyn) if (!q.has(w) && hay.has(w)) score += 1;
    if (score) scored.push({ url: u.href, text: String(l.text || '').slice(0, 80), score });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, max);
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"' };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, d, h, n) => {
  if (n) return ENT[n.toLowerCase()] ?? m;
  const c = d ? +d : parseInt(h, 16);
  return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
});

// A service worker has no DOMParser, so this strips tags by pattern. Menus, footers, scripts and styles go; line breaks stay at
// block boundaries and table cells keep " | ". Output: { title, lang, text } with the text redacted and capped.
export function htmlToText(html, cap = PAGE_CHARS) {
  const src = String(html);
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(src)?.[1] || '').replace(/\s+/g, ' ').trim()).slice(0, 120);
  const lang = (/<html[^>]*\blang=["']?([a-z]{2})/i.exec(src)?.[1] || '').toLowerCase();
  let body = src.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template|svg|nav|footer|aside|select|textarea)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/(?:td|th)\s*>\s*<(?:td|th)\b[^>]*>/gi, ' | ')
    .replace(/<\/(?:p|div|li|tr|h[1-6]|section|article|table|ul|ol|dd|dt|blockquote|header)\s*>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  body = decode(body);
  const lines = [];
  for (const raw of body.split('\n')) {
    const l = raw.replace(/\s+/g, ' ').trim();
    if (l.length >= 3 && l !== lines.at(-1)) lines.push(l);
  }
  let text = '';
  for (const l of lines) { if (text.length + l.length + 1 > cap) break; text += (text ? '\n' : '') + redact(l); }
  return { title: redact(title), lang, text };
}

// Fetch up to MAX_LINKED relevant linked pages in parallel. No cookies are sent (credentials omit), so a logged-in user's personal
// version of a page is never what we read. Each response must stay on the same host after redirects and be HTML or plain text.
// Returns sources: [{ kind: 'linked', title, url, date, lang, lines }]. A page that fails is skipped.
export async function fetchLinked(links, question, pageUrl, { fetchFn = fetch, today = new Date().toISOString().slice(0, 10) } = {}) {
  const picks = rankLinks(links, question, pageUrl);
  const got = await Promise.all(picks.map(async ({ url }) => {
    try {
      const res = await fetchFn(url, { credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(FETCH_MS), headers: { accept: 'text/html,text/plain;q=0.8' } });
      if (!res.ok || !allowedFetch(res.url || url, pageUrl)) return null;
      if (!/text\/(?:html|plain)|xhtml/i.test(res.headers.get('content-type') || '')) return null;
      const html = await readCapped(res, FETCH_BYTES);
      const { title, lang, text } = htmlToText(html);
      if (text.length < 40) return null;
      return { kind: 'linked', title: title || hostOf(url), url: res.url || url, date: today, lang, lines: text.split('\n') };
    } catch { return null; }
  }));
  return got.filter(Boolean);
}

async function readCapped(res, max) {
  if (!res.body) return (await res.text()).slice(0, max);
  const reader = res.body.getReader(), dec = new TextDecoder();
  let out = '', n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    out += dec.decode(value, { stream: true });
    if (n >= max) { reader.cancel().catch(() => {}); break; }
  }
  return out;
}

// The proxy's pack reply as sources. Only https *.gov.my entries are used, whatever the reply says.
export function packSources(pk) {
  return (pk?.entries || [])
    .filter((e) => { try { const u = new URL(e.url); return u.protocol === 'https:' && isGovHost(u.hostname) && /^\d{4}-\d{2}-\d{2}$/.test(e.fetchedAt) && Array.isArray(e.facts); } catch { return false; } })
    .map((e) => ({ kind: 'pack', title: String(e.title || e.id).slice(0, 120), url: e.url, date: e.fetchedAt, lang: e.lang || '', lines: e.facts.map((f) => redact(String(f.text)).slice(0, 400)) }));
}

// The agency's help page from the pack (S15 fallback card), or null.
export function packHelp(pk) {
  const t = pk?.tasks?.find((x) => { try { const u = new URL(x.helpUrl); return u.protocol === 'https:' && isGovHost(u.hostname); } catch { return false; } });
  return t ? { agency: String(t.agency).slice(0, 80), label: String(t.helpLabel).slice(0, 80), url: t.helpUrl } : null;
}

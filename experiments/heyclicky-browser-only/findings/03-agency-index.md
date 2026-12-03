# 03 Agency index from sitemaps

1. Feasible for 6 of 10 hosts: HASiL, JPN, JPJ, Imigresen, PERKESO and MyGOV publish XML sitemaps (604 to 2,307 URLs each), and their sampled pages have content in raw HTML.
2. Blocked or not indexable: KWSP returned 403 to every request except robots.txt; MyTax is a JS-only Angular login shell; STR (bantuantunai) and SARA have no sitemap but only a handful of public pages.
3. A full "route + summary" index of those 6 hosts is about 6,300 page fetches (~1.8 h at 1 req/s) and ~4.0M input + ~0.6M output tokens (estimate).
4. A headings-only index is 78k to 579k chars per agency (~20k to 145k tokens): too big to send every turn, so keyword search first, then send the top ~10 entries.
5. v0.1: JPN + HASiL, built once by a script, shipped as static JSON in the proxy; a weekly Cron Trigger is enough for refresh later.

Data: `03-agency-index-data.json` (per-host robots, sitemap files, URL counts, lastmod stats, samples, estimates).
Surveyed 2026-12-02, Node `fetch`, one request at a time, â‰¥1.2 s apart, UA `TuntunResearch/0.1 (student hackathon research project, ILMU Hackathon 2026; ...)`. No logins. No browser rendering.

## Hosts

STR host from search: `bantuantunai.hasil.gov.my` (title "Portal Rasmi STR 2027"); SARA has its own host `sara.gov.my` (title "Sumbangan Asas Rahmah (SARA)"). Bare `kwsp.gov.my`, `jpn.gov.my`, `imi.gov.my`, `jpj.gov.my` do not resolve (ENOTFOUND); `www.` works. Bare `hasil.gov.my` timed out; `malaysia.gov.my` failed TLS verification. Source: `hosts[].tried`, `hosts[].robots` in the JSON.

| Host | robots.txt | Sitemap lines in robots | `*` Disallow | Crawl-delay |
|---|---|---|---|---|
| www.hasil.gov.my | 200 | sitemap_index.xml | none (empty) | none |
| mytax.hasil.gov.my | 200 but serves the HTML app shell | â€“ | â€“ | â€“ |
| bantuantunai.hasil.gov.my | 404 | â€“ | â€“ | â€“ |
| www.kwsp.gov.my | 200 | none | `*` Allow `/`; 31 named bots disallowed `/` incl. ClaudeBot, GPTBot, anthropic-ai, CCBot, Google-Extended | none |
| www.jpn.gov.my | 200 | wp-sitemap.xml | /wp-admin/ | none |
| www.imi.gov.my | 200 (14 bytes, no rules) | none | none | none |
| www.jpj.gov.my | 200 | sitemap.xml, sitemap.rss | /wp-admin/ | none |
| perkeso.gov.my | 200 | none | Joomla system dirs, /component/finder/, `/*search.html?q=` | none |
| sara.gov.my | 404 | â€“ | â€“ | â€“ |
| www.malaysia.gov.my | 200 | none | /portal, /portal-protected, /service-protected | none |

## Sitemaps

| Host | Sitemap found at | URLs | lastmod share | Newest lastmod | Changed â‰¤7d / â‰¤30d | Lang by path |
|---|---|---|---|---|---|---|
| hasil | /sitemap_index.xml (Yoast-style, 3 children) | 780 | 100% | 2026-12-02 | 28 / 71 | no /ms/ or /en/ (all 780 unprefixed) |
| jpn | /wp-sitemap.xml (WP core, 10 children incl. /en/ copies) | 991 | 98% | 2026-12-01 | 16 / 65 | 708 default (ms), 283 /en/ |
| imi | /wp-sitemap.xml (WP core, 28 children) | 1,157 | 0% | â€“ | â€“ | all unprefixed |
| jpj | /sitemap.xml (All in One SEO, 9 children) | 604 | 100% | 2026-11-25 | 0 / 10 | 362 default, 242 /en/ |
| perkeso | /sitemap.xml (flat) | 500 | 100% | 2026-08-19 | 0 / 0 | 402 default, 98 /en/ |
| malaysia.gov.my | /sitemap.xml (flat) | 2,307 | 100% | 2026-11-13 | 0 / 2,274 | 1,154 /my/, 1,152 /en/ |
| kwsp | /sitemap.xml, /sitemap_index.xml, /wp-sitemap.xml all 403 | â€“ | â€“ | â€“ | â€“ | â€“ |
| mytax | all paths return the same ~9.9 KB HTML shell | â€“ | â€“ | â€“ | â€“ | â€“ |
| bantuantunai, sara | all 404 | â€“ | â€“ | â€“ | â€“ | â€“ |

Notes, each from `hosts[].urls_by_sitemap_file` or `lastmod` in the JSON:
- No sitemap had `hreflang` alternates (`urls_with_hreflang_alternates` = 0 everywhere), so pairing ms/en pages must use paths.
- imi: 722 of 1,157 URLs are press clippings (`keratan-akhbar`); only 132 are pages. jpn: 410 pages, 230 announcements, 205 branch offices.
- jpj has one `1970-01-01` lastmod (bad data); jpj lastmod is in CDATA, which my first parser missed, so I re-read its 9 files.
- perkeso has exactly 500 URLs. Inference: the generator may cap at 500, so the sitemap may be incomplete.
- malaysia.gov.my: 2,274 of 2,307 lastmods fall in the last 30 days but none in the last 7. Inference: a bulk regeneration, not real edits.

## Samples (title / h1, raw HTML)

"Raw" = an h1 or h2 plus >800 chars of non-script body text are in the raw HTML. Inference: that page needs no JS for its main content. All samples were robots-allowed.

| Host | Sample | Title | h1 | Raw |
|---|---|---|---|---|
| hasil | / | Lembaga Hasil Dalam Negeri Malaysia | none | yes |
| hasil | /e-invois/.../soalan-lazim/ | Soalan Lazim | none (16 h2) | yes |
| hasil | /muat-turun-borang/muat-turun-borang-tuntutan-galakan/ | Muat Turun Borang Tuntutan Galakan | none | yes |
| hasil | 2 webinar pages | Webinar e-Invois Anjuran HASiL Selangor / Sarawak | none | yes |
| mytax | / | MyTax | none, 0 chars body text, Angular | **JS-only** |
| bantuantunai | / | Utama - Portal Rasmi STR 2027 | Sumbangan Tunai Rahmah | yes (1,426 chars) |
| bantuantunai | /Info/PerkhidmatanKaunter, MaklumatTerkiniSistem, NotisAmaranSistem, HebahanInfografikSistem | "<h1> - Portal Rasmi STR 2027" | Perkhidmatan Kaunter / Maklumat Terkini / Notis Amaran / Hebahan Infografik | yes (infografik page is 29 MB) |
| kwsp | / | 403 | â€“ | **blocked** |
| jpn | / | Portal Jabatan Pendaftaran Negara â€“ Rakyat Di Hati JPN | none | yes |
| jpn | /en/services/death/application-to-correct-... | Application to Correct Information Under Section 27(2) in the Death Certificate ... | same as title | yes |
| jpn | /en/corporate/chief-digital-officer-cdo/ | Chief Digital Officer (CDO) â€“ ... | Chief Digital Officer (CDO) | yes |
| jpn | /direktori-cawangan-pejabat/daerah-kulim/ | Daerah Kulim â€“ ... | Daerah Kulim | yes |
| jpn | /pengumuman/makluman-penutupan-sementara-... | Makluman Penutupan Sementara JPN Daerah Kulai ... | same as title | yes |
| imi | / | Jabatan Imigresen Malaysia | none | yes |
| imi | 4 news/clipping pages | e.g. "About 140 foreigners denied entry every day â€“ ..." | nav items first: "F.A.Q", "Hubungi Kami", "SISPAA" | yes |
| jpj | / | Landing Page - Portal Rasmi JPJ | none, 0 h2 | no (thin landing page) |
| jpj | /sistem-perantara-berdaftar-spb/, /pusat-media-3/soalan-lazim/soalan-lazim-teknikal/, /dasar-privasi/, /en/melaka-ngv-workshops/ | "<page> - Portal Rasmi JPJ" | none (5 h2 each) | yes |
| perkeso | / | Pertubuhan Keselamatan Sosial (PERKESO) | 11 h1s incl. footer ("Online Services", "Policies") | yes |
| perkeso | /perkhidmatan-kami/perlindungan/pekerjaan-sendiri.html | Skim Keselamatan Sosial Pekerjaan Sendiri | Pekerjaan Sendiri (LINDUNG KENDIRI) + 14 more | yes |
| perkeso | /pemerkasa/..., /en/our-services/other-services/belanjawan-2023.html, /en/e-penyertaan/polisi-e-penyertaan.html | Pengekalan Pekerjaan & Insentif Penggajian / Belanjawan 2026 / Policy e-Participation | page h1 plus footer h1s | yes |
| sara | /, /en/home.html | Sumbangan Asas Rahmah (SARA) | SARA Bulanan dan/and SARA Untuk Semua | yes |
| malaysia.gov.my | / (â†’ /my) | MyGovernment - Portal Rasmi Kerajaan Malaysia | "Perkhidmatan Digital Kerajaan" Ã—15 | yes |
| malaysia.gov.my | /my/digital-services/semakan-status-permohonan-khidmat-nasihat-sppim, /en/digital-services/sppim-document-copy-application-status-check | Semakan Status Permohonan Khidmat Nasihat (SPPIM) / SPPIM Document Copy Application Status Check | none | yes |
| malaysia.gov.my | /my/e-penyertaan/sistem-penyampaian-... | MyGovernment - Portal Rasmi Kerajaan Malaysia (generic) | none | yes |

The homepage of malaysia.gov.my was fetched twice by a script bug (with and without trailing slash), so it has 4 unique samples.

Heading quality varies. HASiL and JPJ use no h1; the title is the best label. PERKESO and Imigresen put nav and footer text in h1. Inference: the builder must use the title first and drop headings that repeat across most pages of a host.

## Terms / copyright links (found by link text on the homepage; not interpreted)

- MyGOV: https://www.malaysia.gov.my/my/policy/notis-hak-cipta, /my/policy/penafian, /my/policy/dasar-privasi
- JPN: https://www.jpn.gov.my/penafian/, /dasar-privasi/, /dasar-keselamatan/
- HASiL: https://www.hasil.gov.my/polisi-portal/dasar-privasi/, /polisi-portal/polisi-keselamatan/
- JPJ: https://www.jpj.gov.my/dasar-privasi/ (a sample page)
- Imigresen: https://www.imi.gov.my/wp-content/uploads/2025/02/TermaSyaratESP.pdf (linked as terms; looks service-specific)
- PERKESO, SARA, STR, KWSP, MyTax: none found by link-text match.

## 1. Is a sitemap index feasible?

Yes for **HASiL, JPN, JPJ, Imigresen, PERKESO, MyGOV**: each has an XML sitemap and raw-HTML content in the samples (tables above).
- **KWSP is blocked** for this client: 403 on sitemaps and homepage (`hosts[kwsp].sitemap_files`, `samples`). Its robots.txt also names ClaudeBot, GPTBot and other AI bots with `Disallow: /`. Inference: whether the 403 is by UA or by IP is unknown; a Cloudflare Worker would likely see the same. Don't try to get around it. KWSP guidance must come from the live page DOM in the user's own browser (P3 approach).
- **MyTax is JS-only and a login portal**: robots.txt, sitemap paths and `/` all return the same Angular shell with 0 chars of body text. Not indexable without a browser, and the useful parts sit behind login.
- **STR and SARA have no sitemap**, but their public content is in raw HTML and small (STR: 5 info pages seen; SARA: 2 language homepages). Inference: hand-list their URLs instead.

## 2. Cost of "route + summary"

- Pages to fetch: 6,339 sitemap URLs across the 6 feasible hosts (780 + 991 + 1,157 + 604 + 500 + 2,307). At 1 req/s that is ~1.8 h. Filtering out news, galleries and tenders cuts it sharply (for example, imi drops from 1,157 to ~435 without clippings).
- Tokens, estimated: per page, input = title + h1/h2 text + first 1,500 chars of body text, measured on the samples at 1,613 to 1,751 chars, then chars/4 â‰ˆ 400 to 440 tokens, plus 200 tokens of instructions, and 100 output tokens. Totals: ~4.0M input + ~0.63M output tokens (`hosts[].estimates`). MyGOV alone is ~1.46M input.
- Inference: chars/4 is an English rule of thumb; Malay text may tokenize differently on ILMU. ILMU's price per token was not checked.

## 3. Cheaper index: URL + title + h1 + h2s

Measured as the JSON length of `{url,title,h1,headings}` on the samples, times the URL count (`hosts[].estimates`):

| Host | Avg entry | Total chars | ~Tokens (chars/4) |
|---|---|---|---|
| perkeso | 156 | 78k | 20k |
| jpj | 211 | 127k | 32k |
| hasil | 269 | 210k | 52k |
| jpn | 298 | 295k | 74k |
| imi | 308 | 356k | 89k |
| malaysia.gov.my | 251 | 579k | 145k |

Too big to send per turn. The P3 page map for the current page is ~366 tokens (`00-verdict.md:15`), so even the smallest agency index is ~50x a turn's page context. ILMU's context window was not checked. Recommendation: keyword search (BM25, for example MiniSearch) in the Worker over title + headings + URL slug, then send the top ~10 entries (~2.5k chars, ~600 tokens) to the model. Inference: Malay/English keyword overlap (such as "cukai" vs "tax") is the weak spot. Add embeddings only if the eval set shows keyword misses, because the ms and en pages already exist side by side for JPN, JPJ and MyGOV.

## 4. Refresh

- Change rate (lastmod): HASiL 28 URLs in 7 days and 71 in 30; JPN 16 and 65; JPJ 0 and 10; PERKESO 0 in 30 days (newest 2026-08-19); Imigresen has no lastmod at all; MyGOV looks bulk-regenerated (section 2 notes). Weekly is enough for all of them. Daily would only matter for HASiL e-Invois webinar pages, which are events and not routes users need.
- Cloudflare limits ([Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)): cron runs in UTC. Free plan: 5 Cron Triggers per account, 10 ms CPU per Cron invocation, 50 subrequests per invocation. Paid plan: 1,000 triggers, up to 5 min CPU (30 s default; 15 min for intervals of 1 h or more), 10,000 subrequests. Cron wall time is 15 min per invocation on both plans.
- Inference: on the Free plan, a weekly run fits a sitemap diff (2 agencies is about 15 sitemap files) and re-fetching ~30 changed pages, but not a full rebuild. Do full rebuilds with the local script. Imigresen has no lastmod, so a diff there can only catch new or removed URLs.

## 5. Recommended v0.1 scope

- **Agencies: JPN + HASiL.** Both are WordPress sites with raw-HTML content, have sitemaps with â‰¥98% lastmod coverage, and cover common citizen tasks (IC and birth records, tax forms). JPN also has /en/ pages. JPJ is the next pick.
- **Build once** with a local Node script: read the sitemaps, keep `page` (and JPN `cawangan`) sitemap URLs, drop news, webinars, galleries and tenders. Fetch â‰¤1 req/s with the same UA. Estimate: ~1,200 pages, ~20 min, ~330 KB JSON (inference from 280 chars/entry). No summaries in v0.1.
- **Ship** as static JSON imported by the proxy Worker (Worker size limit is 64 MiB, per the limits page). Add a `/route?q=&host=` endpoint that returns the top 10 keyword matches. Hand-add the STR and SARA URLs. Mark KWSP and MyTax as "live DOM only".
- **Later:** a weekly Cron sitemap diff, `summary` only for the top-hit pages, then JPJ, PERKESO and MyGOV.

Schema (one entry per URL):

```json
{
  "host": "www.jpn.gov.my",
  "url": "https://www.jpn.gov.my/en/corporate/chief-digital-officer-cdo/",
  "lang": "en",
  "title": "Chief Digital Officer (CDO)",
  "h1": "Chief Digital Officer (CDO)",
  "headings": ["..."],
  "summary": null,
  "lastmod": "2026-..",
  "fetched_at": "2026-12-02T13:54:04Z"
}
```

Field rules: `lang` from the path (`/en/` â†’ en, `/my/` or none â†’ ms; this is an inference, since no hreflang exists). `title` has the site suffix (" â€“ Portal Jabatan ...", " - Portal Rasmi JPJ") stripped. `headings` are h2s minus those repeated on >50% of the host's pages. `summary` is optional and filled later.


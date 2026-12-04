# CR-02 grounded eval, round 2 (live ILMU, `ilmu-v3.1`)

Same 23 cases x `en` and `ms` = 46 chat calls per run, same scorer (`eval/score-grounded.mjs`), proxy `127.0.0.1:8787`, model id seen in the stream: `ilmu-v3.1`. Prompt, parser and gate are imported from `extension/llm.js`.
This resumed run used 92 real calls: iteration 3 (46) and the final run (46). Earlier cancelled run: iteration 1 and 2 (92 calls, not counted here).
Raw data: `eval/results/grounded-2026-12-03T05-30-11-681Z.json` (iter 3), `eval/results/grounded-2026-12-03T05-34-32-575Z.json` (final). Scorer output: `eval/results/final-scorer.md` (live, code as run), `eval/results/final-rescored.md` (same replies, shipped `llm.js`, no new calls). `llm.js` snapshots: `llm.js snapshot removed from the tree; see commit 708dc69:tuntun/eval/results/llm.iter3.js`, `llm.js snapshot removed from the tree; see commit 708dc69:tuntun/eval/results/llm.final.js`.

## Before and after

"Final live" is the code that produced the replies. "Final shipped" scores the same replies with the `llm.js` now in `extension/` (two gate fixes made after the live run, see below). The replies themselves come from the final prompt.

| measure | r1 baseline | iter 2 (old run) | iter 3 | final live | final shipped | target |
|---|---|---|---|---|---|---|
| correct pointing (9 cases) | 15/18 | 15/18 | 16/18 | 15/18 | 16/18 | 18/18 |
| answer correct (36) | 33/36 | 31/36 | 32/36 | 33/36 | 33/36 | 36/36 |
| unsupported claims | 1/46 | 1/46 | 0/46 | **0/46** | **0/46** | 0 |
| correct couldn't-find (10) | 9/10 | 8/10 | 10/10 | **10/10** | **10/10** | 10/10 |
| false couldn't-find (36) | 1/36 | 3/36 | 2/36 | 2/36 | 2/36 | 0 |
| C8 violations (32 answer runs) | 11/32 | 4/32 | 4/32 | **3/32** | **3/32** | 0 |
| C8 violations, Malay mode | 8/16 | 2/16 | 2/16 | 3/16 | 2/16 | 0 |
| spoken URL, raw model output | 1/46 | 3/46 | 1/46 | 2/46 | 2/46 | 0 |
| spoken URL after cleanText (shipped) | 0/46 | 0/46 | 0/46 | 0/46 | 0/46 | 0 |
| trailing preposition after cleanText | 0/46 | 0/46 | 0/46 | 0/46 | 0/46 | 0 |
| fact reply with no source tag passed the gate | 6/32 | 0/32 | 1/32 | 1/32 | **0/32** | 0 |
| malformed source tags ([SRC:S1\|date], bare [S3]) | 6 | 0 | 0 | 1 | 0 | 0 |
| `[SRC:page]` on a pack-only fact | 7 | 1 | 1 | 0 | 0 | 0 |
| language mismatch | 2 | 3 | 1 | 1 | 1 | 0 |
| latency, median / p90 (ms) | 667 / 1076 | 825 / 1122 | 824 / 1140 | 810 / 1153 | | |

The model is not deterministic. Between runs 3 to 5 cases flip, so a one-run difference of 1 or 2 is noise. The robust gains are unsupported 0, couldn't-find 10/10 (with `[NOSRC]` written by the model every time), C8 11 -> 3, and no source-less fact reaching the user.

## What changed (all in `tuntun/extension/llm.js`)

Already done by the cancelled run, checked here with a direct script: `parseSrc` (`llm.js:~150`) reads `[SRC:S1|date]`, `[SRC:S1]`, `[SRC:page|S1]` and a bare `[S1]` as the listed source and gives a malformed tag `bad` (never "page"). `groundCheck` moves a `[SRC:page]` reply to the pack source when its numbers are only there. A reply with a fact and no source tag becomes `noSource` (couldn't-find).

New in this run:
- `llm.js:78` language: every word, SHOW lines included, in the `lang` language; never ask the user a question back.
- `llm.js:85` exactly one POINT tag, on the line that holds the answer (the figure row, not the heading).
- `llm.js:91` SHOW also holds service/option names (MyTax, e-KYC, "counter"); "how do I" and "can I" questions are facts; digits for numbers in SHOW and in speech.
- `llm.js:93-94` a question about something the sources never mention is `[NOSRC]`; yes/no, steps and "which option" count as facts and need the source tag.
- `llm.js:98` last line of the prompt: reply starts with `[SRC:...]` whenever it states anything.
- `llm.js:49-53, 68-70` new few-shots (en and ms): a yes/no rule answer with `[SRC:page]` + `POINT_TEXT`, and a second `[NOSRC]` near miss.
- `llm.js:103` the parser drops invented tags (`[POINT_TITLE:...]`) and bracketed notes (`[Tidak boleh]`) so they are never spoken.
- `llm.js:105,178` `REFUSAL`: a reply that says in words "cannot tell / does not mention / it depends / tidak dapat cari" is `noSrc` (couldn't-find) even without `[NOSRC]`. Fixes the n01, n04, n05 style answers.
- `llm.js:218,248` (after the final live run) gate: a source url with the right host and path but no query string matches the listed source (p02/en was blocked for that). `llm.js:253`: a reply that points at page text (`POINT_TEXT`) with no source tag is `noSource` (j02/ms).

## Remaining failures (final run, scored with shipped `llm.js`; 10 runs)

| run | what is wrong |
|---|---|
| g03/ms | MyTax name only in SPEAK; SHOW line "Log masuk https://mytax.hasil.gov.my" holds an address |
| g04/en | SHOW has "e-CP55D or e-KYC" but not the words "digital certificate" the scorer wants (content is right) |
| g08/en, g09/en | the model writes the URL as the POINT_EL label; `cleanText` removes it before the user sees it (shipped 0/46) |
| p02/en | "10 years" only in SPEAK (the source tag date was 2025, we replace it with ours) |
| p03/ms | "10 tahun" only in SPEAK (scorer is strict: the SHOW has "13 tahun ke bawah") |
| p04/en | pointed at t19 (1-month rule) instead of t8 (size and white background) |
| p05/ms | model sent `[NOSRC]` although the pack has RM400 (false couldn't-find) |
| j01/en | pointed at t25 (row header) instead of t26 (the RM110 total) |
| j02/ms | blocked before the shipped fix; with it the reply becomes couldn't-find (false couldn't-find), because the model wrote no source tag |

Worst raw outputs:

p05 / ms, question "How much to replace a lost adult passport the first time, 5 year validity?":
```
[NOSRC]
```
j01 / en:
```
[SRC:page][SHOW:First-time lost MyKad fee][SHOW:RM110] The fee for the first instance of a lost MyKad is RM110, and I have pointed at the table for you. [POINT_TEXT:t25:"First Instance | 10.00 | 100.00 | 110.00"]
```
j02 / ms (no source tag, two pointers):
```
Anda perlu bawa salinan laporan polis jika hilang akibat jenayah, dan bil utiliti untuk pengesahan alamat. [POINT_TEXT:t19:"Need submit a police report ..."] [POINT_TEXT:t23:"For the verification of address, ..."]
```
Full outputs for every failing run: `eval/results/final-rescored.md`.

## Not fixed, and why

- Skipped source tag (3 runs in iter 3, 1 in the final run): the model sometimes starts with SHOW. The gate turns it into couldn't-find, as required. The prompt cannot make it 0; a lenient gate (accept when every number is on the page) would contradict the rule, so it is left strict.
- Two-sentence limit and "Here!" SHOW: no violations in the final run.
- Pass 2 (linked pages) is not simulated by the scorer, so pass-1-only facts are what is measured.

## Tests (from `tuntun/`)

`answer.test.mjs`, `grounded.test.mjs`, `stream.test.mjs`, `parse.test.mjs`: PASS after the last `llm.js` edit. No test was changed; none encoded the old behaviour. `grounded.test.mjs` failed once on "S15: the ring is on the page's own Hubungi Kami link" (a ring geometry check) and passed in 4 reruns; `overlay.js` and `content.js` were being edited at 13:24 by the builder, so treat it as flaky or from that work, not from `llm.js`.

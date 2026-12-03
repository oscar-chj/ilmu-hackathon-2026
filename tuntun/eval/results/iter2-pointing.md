# CR-02 grounded eval, iteration 2: one POINT tag, one id space

Run 2026-12-03, `node eval/score-grounded.mjs --live --model ilmu-v3.1 --lang both`, 46 chat calls through the local proxy (port 8787), model id seen in the stream: `ilmu-v3.1`. Raw data: `eval/results/grounded-2026-12-03T06-28-13-027Z.json`. Before = `eval/results/iter1.md` (raw data `grounded-2026-12-03T05-12-50-626Z.json`). One run per side, no repeats.

## What changed

- Every reply ends with exactly one tag: `[POINT:<id>]` or `[POINT:none]`. It replaces `POINT_EL` and `POINT_TEXT` in the prompt (`extension/llm.js`), the parser (`parseReply`, which now returns `pointTag`: `ref`, `none`, `bad` or `missing`) and the content script (`extension/content.js`, `point()`). `[NOSRC]` replies are `[NOSRC][POINT:none]`.
- One id space: every page-map line (element or text line) has its own plain number, elements first (`1..N`), then text lines (`N+1..`). A number never means two things, and there is no `e` or `t` prefix to get wrong. `point()` looks the number up in the element registry, then the text registry. Chosen over "keep prefixes and ignore them" because then a wrong prefix cannot exist at all, and it needs no extra resolve rule.
- A reply with no POINT tag is a format miss in the scorer (`noPointTag`), counted apart from `[POINT:none]`. A tag that is not digits or `none` (such as `e116`) is `wrongPrefix`; a number that is not a map line is `unresolvable`.
- A text pointer now rings the whole text line. The quote is gone, so the exact-words highlight inside a line is gone too.

## Scores (count/total; each case runs in en and ms)

| measure | before all | after all | before en / ms | after en / ms | target |
|---|---|---|---|---|---|
| correct pointing (9 cases with a target) | 12/18 | **17/18** | 6/9 / 6/9 | 9/9 / 8/9 | above 12/18 |
| format misses: no POINT tag, 9 target cases (18 runs) | 3/18 | **0/18** | | | 0 |
| format misses: no POINT tag, all 46 runs (1) | 27/46 | **0/46** | | | 0 |
| wrong-prefix refs (`t116` for `e116`), all runs | 2/46 (g03 en, g07 ms) | **0/46** | | | 0 |
| unresolvable refs, all runs | 0/46 | **0/46** | | | 0 |
| `[POINT:none]` emitted, all runs | n/a | 22/46 (15 of the 22 runs on cases that have no target) | | | |
| two POINT tags in one reply | n/a | 0 | | | |
| answer correct (answer and link runs) | 32/36 | 34/36 | 15/18 / 17/18 | 16/18 / 18/18 | no regression (32/36) |
| unsupported claims (runs; claims) | 0/46 (0) | 0/46 (0) | 0/23 / 0/23 | 0/23 / 0/23 | 0 |
| correct couldn't-find (cases with no answer) | 9/10 | 10/10 | 5/5 / 4/5 | 5/5 / 5/5 | all |
| of which the model wrote `[NOSRC]` itself | 9/10 | 10/10 | | | all |
| false couldn't-find (answerable, blocked or said so) | 3/36 | **0/36** | 2/18 / 1/18 | 0/18 / 0/18 | at most 3/36 |
| C8 violations (answer runs with one; items) | 5/32 (6) | 2/32 (3) | 1/16 / 4/16 | 0/16 / 2/16 | at most 5/32 |
| trailing-preposition endings, raw / shipped | 0/46 / 0/46 | 0/46 / 0/46 | | | 0 |
| spoken URLs, raw / shipped | 0/46 / 0/46 | 0/46 / 0/46 | | | 0 |
| gate blocked | 12/46 | 10/46 | | | |
| latency, full reply: median / p90 | 784 / 1181 ms | 711 / 1068 ms | | | |
| latency, first content token: median / p90 | 264 / 490 ms | 227 / 396 ms | | | |

(1) The old format had no `none` tag, so 27 of its 46 runs had no tag and most of them were right not to point. The like-for-like figure is the 9 target cases: 3/18 before, 0/18 after.

Done-means check: correct pointing 17/18 (above 12/18), 0 runs with a missing tag, 0 wrong-prefix or unresolvable refs, no regression on any of the four guard measures. All targets were met on the first live run, so there were no extra prompt iterations.

## Failing runs (4/46)

- g04 / ms, pointing: the model wrote `[POINT:none]` for the first-login question, where the target is line 116 (the MyTax link). The same question in en pointed at 116 (g04 / en), but that reply left out the digital-certificate step, so it fails on content, not on pointing.
- j02 / en, content: the reply lists a welfare card, a village-head certificate and a utility bill, and leaves out the police report that the case requires. It is also written in Malay although `lang` is en (the question was in BM), which is the one language-mismatch run.
- j01 / ms, C8: the spoken part adds RM10 and RM100, which are not in the SHOW card.

## Setup notes and limits

- The page maps are the iter1 maps renumbered into the new id format (`eval/renumber-map.mjs`: elements keep their number, text line `tK` becomes `N+K`), so before and after see the same page content and only the ids differ. The same rule applied to a map built by the current `content.js` gives identical ids on all 409 lines the two maps share (`node eval/build-maps.mjs` output, kept in `eval/results/_freshmaps/`). A fresh `build-maps` run now gives larger maps (LHDN 322 lines against 213) because `content.js` has a bigger text cap since iter1; that map was not evaluated, and a later run on it would not compare with iter1.
- `eval/grounded-cases.json` target ids were renumbered the same way (`e116` is `116`; `t28` on the passport page is `61`; `t8` is `41`; `t26` and `t27` on the MyKad page are `119` and `120`; the Helpdesk and Contact Us links keep their numbers).
- The "label stays in the sentence" safety net (a tag in a sentence became its label, and a sentence ending on "click on" got the label back) is removed, because the tag has no label. The prompt rule "name what to click in the sentence" stays. The raw-output measures show 0 dangling endings and 0 spoken URLs, and `cleanText` still strips trailing prepositions.
- `background.js:309` now passes the page map text to `groundCheck`, so the gate can tell a text-line pointer (which needs a source tag) from a link pointer. It also turns on the gate's "move a pack fact labelled `[SRC:page]` to its source" step in the extension, which the eval scorer already used.
- `eval/dry-samples.json`: the n05 sample said "I couldn't find that", which `REFUSAL` in `llm.js` already caught before this change (the dry run failed on it before I started); I reworded it so the sample still tests prose that has no `[NOSRC]`. Five samples for the new measures were added.
- Still UNVERIFIED about ILMU (not touched by this run): voices, `mp3`, `language=ms` for speech. Only chat was called.

## Tests

Counts of `ok` lines per suite from `npm test` order, all PASS: redact 23, parse 53, sources 58, pcm 5, guide 21, text 39, lang 31, answer 33, grounded 30, stream 21, motion 41, voice 26, ui 38, proxy/test.mjs 30. Total 449, 0 failures. `node eval/score-grounded.mjs --dry`: all 31 samples as expected.

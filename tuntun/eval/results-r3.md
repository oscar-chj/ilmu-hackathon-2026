# CR-03 `[FOR:]` prompt change, live grounded eval, round 3 (`ilmu-v3.1`)

**Result: reverted.** `srcMisattributed` got worse by 2 (0 -> 2), more than the 1-case limit. `extension/llm.js` is back to its pre-change text (no `[FOR:` in it). The prompt as tried is saved in `llm.js snapshot removed from the tree; see commit bba094d:tuntun/eval/results/llm.r3-with-for.js`.

Change tried: one sentence after the "Steps go in SHOW too" line, plus `[FOR:...]` after the SHOW tags in the "What to bring" and "replacement fee" few-shots, en and ms (4 example lines). Nothing else touched.
Run: same 23 cases x `en`,`ms` = 46 real calls, proxy `127.0.0.1:8787`, model `ilmu-v3.1`, same scorer. Raw: `eval/results/grounded-2026-12-03T09-30-15-331Z.json`; scorer output `eval/results/r3-scorer.md`, `eval/results/r3-rescored.md`.
r2 column = "final shipped" of `results-r2.md`. The model is not deterministic, so a swing of 1 is noise.

| measure | r2 | r3 | change |
|---|---|---|---|
| correct pointing (18) | 16 | 15 | -1 |
| answer correct (36) | 33 | 34 | +1 |
| unsupported claims (46) | 0 | 0 | 0 |
| correct couldn't-find (10) | 10 | 10 | 0 |
| false couldn't-find (36) | 2 | 2 | 0 |
| C8 violations (32) | 3 | 4 | +1 |
| C8, Malay mode (16) | 2 | 3 | +1 |
| spoken URL, shipped | 0 | 0 | 0 |
| spoken URL, raw | 2 | 0 | -2 |
| trailing preposition, shipped | 0 | 0 | 0 |
| fact reply with no source tag passed the gate | 0 | 1 (g04/en) | +1 |
| malformed source tags, shipped | 0 | 1 | +1 |
| `[SRC:page]` on a pack-only fact, shipped (raw) | 0 | **2 (3)** | **+2 (+3)** |
| language mismatch | 1 | 1 | 0 |
| latency median / p90 (ms) | 810 / 1153 | 806 / 1155 | -4 / +2 |

## `[FOR:]` use

Card-like replies (2 or more SHOW lines, not `[NOSRC]`): 31. Carried `[FOR:]`: 4 (13%). All 4:

| run | tag | problem |
|---|---|---|
| g03/en | `submitting Form BE` | fine |
| g03/ms | `hantar borang BE` | fine |
| g05/ms | `sembang pendapatan` | wrong word, means "chat about income" |
| j02/en | `ganti kad pengenalan` | Malay tag in an English reply |

The model mostly ignores the optional tag, and when it writes one the language is wrong in 2 of 4. The `srcMisattributed` rise is g05/en, g05/ms (both shipped) and g01/ms (raw only). It cannot be shown that the `[FOR:]` sentence caused it; the rule asks for a revert anyway.

## Tests (from `tuntun/`, after the revert)

`answer.test.mjs`, `grounded.test.mjs`, `parse.test.mjs`: PASS.

## If you want to retry

The parser already handles `[FOR:]` (`llm.js:155-156`). A prompt change that fixes the language needs a second run to separate it from noise; this run used 46 of the 60 calls.

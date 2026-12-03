# Tuntun CR-02 round 3 QA

Summary: `npm test` FAILS in both runs (exit 1). The failure is item 4: Alt+T to the Listening bubble took 156 ms and 205 ms against a 150 ms budget. The chain stops at `voice.test.mjs` because the script uses `&&`, so `ui.test.mjs` and `proxy/test.mjs` did not run inside `npm test`. I ran both separately: both pass. Auto items: 13 PASS, 1 FAIL (item 4), 4 PARTIAL or UNVERIFIED (items 2, 9, 17, 18). Mechanical checks: 3 of 3 PASS. Round 1 item 7 is fixed.

Logs: `qa/round-3-logs/` (npm-test-run1.log, npm-test-run2.log, screens.log, ui.test.log, proxy-test.log). Commands ran from `tuntun/`.

## Test runs

| Run | Command | Exit | `ok` lines | `FAIL` lines | Notes |
|---|---|---|---|---|---|
| 1 | `npm test` | 1 | 368 | 2 (the item 4 line and `FAIL (1)`) | Stops at `voice.test.mjs`. Round 1 had 409 `ok` lines and exit 0. |
| 2 | `npm test` | 1 | 368 | 2 | Same stop point. The item 4 timing was 205 ms. |
| 3 | `node tests/screens.mjs` | 0 | 113 | 0 | 29 English and 29 Malay PNGs. Ends with `PASS`. |
| 4 | `node tests/ui.test.mjs` (run separately) | 0 | 38 | 0 | Not reached by `npm test`. |
| 5 | `node proxy/test.mjs` (run separately) | 0 | 30 | 0 | Not reached by `npm test`. |

Line 366 of run 1 (`npm-test-run1.log`): `FAIL Alt+T to the Listening bubble: 156 ms (budget 150 ms)`. Source: `tests/voice.test.mjs:68`.

## Checklist (spec section 6)

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | `screens.mjs` writes S01 to S26 PNGs | PASS | `qa/screens/` has 58 PNGs: 29 English and 29 Malay (`.ms.png`). All 26 state IDs are present. S09, S15 and S21 each have a second PNG (`screens.log`: "captured 29 English and 29 Malay PNGs"). |
| 2 | Overlay text computed font-size 16 px or more | PARTIAL | `screens.log` scan lines cover S01, S02, S04 to S17, S20, S23 to S26, in English and Malay. No scan line for S03, S19, S21 or S22. S18 (popup) was not in these logs this round. |
| 3 | Contrast: text 4.5:1, ring and buddy 3:1 | PASS (computed) | Not in the test suite. I recomputed WCAG ratios from the hex values in `docs/ux-spec.md` section 2: ink on white 15.8, muted 6.39, link 6.39, orange button with white text 5.18, error ink 6.57, orange on white 3.58, orange on ink 4.41. The spec now says 15.8, which matches (round 1 flagged 16.8). |
| 4 | Alt+T to Listening bubble within 150 ms; to meter moving within 400 ms | **FAIL** | Bubble: `npm-test-run1.log` line 366, "Alt+T to the Listening bubble: 156 ms (budget 150 ms)". Run 2: "205 ms (budget 150 ms)". Meter: 112 ms (run 1) and 122 ms (run 2), budget 400 ms, PASS. Round 1 bubble was 53 ms. |
| 5 | Meter bars change at least 5 times in speech; 6 px in silence | PASS | Run 1: "the middle bar changes height at least 5 times ... (96 different heights, max 22 px)". Run 2: "(3 frames in the first 400 ms)" stay at 6 px. Source: `tests/voice.test.mjs`. |
| 6 | Flight starts within 50 ms of audio `playing`; buddy at target 600 ms plus or minus 50 ms | PASS | Run 1: "within 50 ms of the audio 'playing' event (15 ms)"; ring "617 ms (+-80)". Run 2: "(9 ms)"; ring "610 ms". The test tolerance is plus or minus 80 ms. Both values also fall inside the spec's plus or minus 50 ms. |
| 7 | TTS delayed 3 s: ring and text at 1.2 s plus or minus 100 ms; buddy at target 1.8 s | PASS | Run 1: text 1229 ms, ring 1229 ms, buddy 1830 ms. Run 2: text 1223 ms, ring 1223 ms, buddy 1823 ms. Round 1 ring was 1849 ms (FAIL). This is fixed. |
| 8 | Bubble opacity 0 at 4.0 to 4.5 s after audio `ended`; ring stays; gone by 20.5 s | PASS | Run 1: "fade starts 4 s after the speech ends (4027 ms)"; "bubble is gone 4.0-4.5 s after the speech ends (4344 ms)"; "ring goes 20 s after it appeared (20030 ms)". Run 2: fade 4033 ms, ring 20008 ms. |
| 9 | Bubble and card never intersect the target rect on every S08 to S17 PNG | UNVERIFIED | Checks exist for S09 ("the bubble does not cover the ring"; bubble top 102, ring bottom 62), S12 and S15 ("the card covers neither the ring nor the bubble"), and S17 ("the bubble stays off the selection"). No check for S08, S10, S11, S13, S14 or S16. |
| 10 | Voice off: bubble equals SPEAK; voice on, captions off: bubble equals SHOW | PASS | "voice on, captions off: the bubble shows SHOW (\"Fill this in.\")"; "voice off: the bubble shows SPEAK". |
| 11 | Reply with documents, steps, amounts or dates shows S12 with a source and date | PASS | "S12: a pack answer names its source and OUR date, as a link (Source: Late payment, HASiL, 3 Dec 2025)". |
| 12 | Not-found case shows S15, no factual claim, ring on a contact link | PASS | "S15: the ring is on the page's own \"Hubungi Kami\" link"; "a not-found reply speaks only the not-found sentence". |
| 13 | Keydown in an input fades buddy within 200 ms; returns 1.5 s after last key | PASS | "S03: typing in a field fades the buddy, bubble and button out within 200 ms ... (139 ms)" (run 1), (140 ms) (run 2). "they return 1.5 s after the last key (1864 ms)" (run 2). The return time includes the 400 ms fade-in, so the fade starts at 1.5 s. |
| 14 | Reduced motion: no transition over 150 ms; no buddy path positions in between | PASS | "S26: no CSS transition or animation longer than 150 ms (longest 120 ms)"; "S26: the buddy's path has no intermediate positions (2 distinct: 322,272 | 352,68)". |
| 15 | Buddy and button only on `*.gov.my` hosts | PASS | `extension/manifest.json` content script matches `https://*.gov.my/*` plus `http://127.0.0.1/*` (see note below). "no buddy and no button on a host that is not *.gov.my (localhost fixture)". |
| 16 | `lang=ms` changes every string in S01 to S25; no English left | PASS | `screens.log`: all 29 Malay PNGs show "no English string of the string table is on screen". Also "every Malay string differs from its English string (same: [])". This checks the string table only, not every word on screen. |
| 17 | No SHOW/SPEAK ends with a banned preposition; none has `http` or `www` (eval) | PARTIAL | Unit tests pass: `tests/parse.test.mjs` "C1 prompt bans web addresses and trailing prepositions", "C1 www host: \"Sign in.\"". The eval set was not run this round. |
| 18 | Popup toggles persist in `chrome.storage.local` and apply without reload | PARTIAL | Language is checked: "the popup language control stores lang=ms in chrome.storage.local"; "popup switches to Malay without a reload". Voice, captions and buddy controls appear ("popup: Voice, Captions, Buddy"), but no log line checks that their values persist. |

Human items 19 to 25 were not run. They need the owner or a parent.

## Mechanical checks

| Check | Result | Evidence |
|---|---|---|
| No `sidePanel` in manifest | PASS | `extension/manifest.json` `permissions`: `["storage", "tts", "offscreen", "contextMenus"]`. No `sidePanel` string in the file. |
| Every manifest permission is in `PERMISSIONS.md` | PASS | `storage`, `tts`, `offscreen`, `contextMenus` each have a row. `commands` and `action.default_popup` are also listed. The host permissions `https://*.gov.my/*`, `https://api.ilmu.ai/*` and `http://127.0.0.1/*` are listed. |
| No API key strings in `tuntun/extension` | PASS | No match for `ILMU_API_KEY`. The `sk-` hits are `ask-` substrings in `ask.js:78`, `ask.js:155`, `background.js:464` and `background.js:472`, not keys. `llm.js:22` builds `` `Bearer ${c.apiKey}` `` from a variable. `llm.js:8` default is `apiKey: ''`. `options.html:23` is a password input. |
| Malay string-table check in `screens.mjs` ran and passed | PASS | `screens.log` ends with `PASS`, has 0 `FAIL` lines, and has 29 "no English string of the string table is on screen" lines (one per Malay PNG). |

## Failures (full text)

1. Item 4, `npm-test-run1.log` line 366: `FAIL Alt+T to the Listening bubble: 156 ms (budget 150 ms)`. Run 2 (`npm-test-run2.log`): `FAIL Alt+T to the Listening bubble: 205 ms (budget 150 ms)`. Source `tests/voice.test.mjs:68`. The bubble budget passed in round 1 at 53 ms.
2. `npm test` exits 1 in both runs with `FAIL (1)` after the item 4 line. The `&&` chain then skips `ui.test.mjs` and `proxy/test.mjs`. Run separately, both pass (see test runs 4 and 5).

## Notes

- Manifest still lists `http://127.0.0.1/*` in `host_permissions` and content script `matches`. `PERMISSIONS.md` says to remove it before release. This is not a checklist failure.
- Round 1 compared to round 3: item 7 FAIL to PASS; item 16 UNVERIFIED to PASS; item 4 PASS to FAIL (regression); items 2, 9, 17, 18 unchanged or still partial.

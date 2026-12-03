# Tuntun CR-02 round 1 QA

Summary: auto items 1 to 18: 14 PASS, 1 FAIL (item 7), 3 UNVERIFIED (items 9, 16, 18). Mechanical checks: 3 of 3 PASS. Human items 19 to 25 were not run.

Logs: `qa/round-1-logs/` (npm-test-run1.log, npm-test-run2.log, screens.log). Commands ran from `tuntun/`.

## Test runs

| Run | Command | Exit | `ok` lines | `FAIL` lines |
|---|---|---|---|---|
| 1 | `npm test` | 0 | 409 | 0 |
| 2 | `npm test` | 0 | 409 | 0 |
| 3 | `node tests/screens.mjs` | 0 | 26 states, 28 PNGs | 0 |

- The earlier run that exited 1 did not reproduce. Both runs exited 0.
- The earlier `motion.test.mjs` 90 ms timing failure did not reproduce. It passed in both runs (`npm-test-run1.log`, `npm-test-run2.log`).
- Run 1 shows a PowerShell `NativeCommandError` block. It wraps the `npm notice` line that npm writes to stderr. It is not a test failure.

## Checklist (spec section 6)

| # | Item | Result | Evidence |
|---|---|---|---|
| 1 | Screens S01 to S26 PNGs, named per section 4 | PASS | All 26 IDs from section 4 match a file in `qa/screens/`. S15 and S21 each have an extra PNG (`S15-not-found-card.png`, `S21-setup-tab-ready.png`). |
| 2 | Overlay text 16 px or more | PASS (partial scan) | `screens.log`: "all overlay text is 16 px or more" for S01, S02, S04 to S17, S20, S23 to S26. `npm-test-run2.log`: "S18: no popup text is smaller than 16 px". S03, S19, S21, S22 have no scan line. |
| 3 | Contrast: text pairs at least 4.5:1, ring and buddy at least 3:1 | PASS (computed, not in the test suite) | No test checks contrast. I computed WCAG ratios from the hex values in `docs/ux-spec.md` section 2: ink on white 15.8, muted on white 6.39, link 6.39, button with white text 5.18, error ink 6.57, orange on white 3.58, orange on ink 4.41. The spec says ink is 16.8:1; the computed value is 15.8:1. The pass does not depend on it. |
| 4 | Alt+T to bubble 150 ms; to meter moving 400 ms | PASS | `npm-test-run2.log`: "Alt+T to the Listening bubble: 53 ms (budget 150 ms)"; "Alt+T to the meter moving: 194 ms (budget 400 ms)". |
| 5 | Meter bars change at least 5 times during speech; 6 px in silence | PASS | "S04: the five bars stay at 6 px while nothing is said (8 frames in the first 400 ms)"; "the middle bar changes height at least 5 times ... (92 different heights)". |
| 6 | Flight starts within 50 ms of audio `playing`; buddy at target 600 ± 50 ms later | PASS | "starts the answer ... within 50 ms of the audio 'playing' event (14 ms)"; "the ring appears 600 ms (+-80) after the audio starts (631 ms)" (run 2). Run 1: 614 ms. |
| 7 | TTS delayed 3 s: ring and text show at 1.2 s ± 100 ms | **FAIL** | `npm-test-run2.log`: "audio 3 s late: the text shows 1.2 s after the reply (1216 ms)" (PASS). "audio 3 s late: the ring is there 1.2 s + 600 ms after the reply (1849 ms)" (ring at 1849 ms, outside 1.2 s ± 100 ms). Run 1: ring 1841 ms. The test asserts 1750 to 2050 ms (`tests/motion.test.mjs:136`). The spec conflicts with itself: section 3 says ring at audio `playing` + 650 ms, while C2 says "ring + text show anyway" at 1.2 s. Owner or UX must decide which is correct. |
| 8 | Bubble fades to 0 between 4.0 and 4.5 s after audio `ended`; ring present then; gone by 20.5 s | PASS | "fade starts 4 s after the speech ends (4027 ms)"; "bubble is gone 4.0-4.5 s after the speech ends (4344 ms)"; "ring is still there when the bubble has gone"; "ring goes 20 s after it appeared (20014 ms)". |
| 9 | Bubble and card never intersect the target rect on every S08 to S17 PNG | UNVERIFIED | Checks exist for the ring on S09, the card on S12 and S15, and the selection on S17 (`npm-test-run2.log`: "the bubble does not cover the ring", "the card covers neither the ring nor the bubble", "S17: the bubble stays off the selection"). No check covers S08, S10, S11, S13, S14 or S16 explicitly. |
| 10 | Voice off: bubble = SPEAK. Voice on, captions off: bubble = SHOW | PASS | "voice on, captions off: the bubble shows SHOW"; "voice off: the bubble shows SPEAK". |
| 11 | Reply with documents, steps, amounts or dates shows S12 with source and date | PASS | "card names its source and date, as a link (Source: www.imi.gov.my · 20 Nov 2025)"; "S12: a pack answer names its source and OUR date, as a link (Source: www.hasil.gov.my · 3 Dec 2025)". |
| 12 | Not-found case shows S15, makes no factual claim, ring on a contact link if present | PASS | "S15: the ring is on the page's own 'Hubungi Kami' link"; "a not-found reply speaks only the not-found sentence". |
| 13 | Keydown in an input fades buddy within 200 ms; returns 1.5 s after last key | PASS | "S03: ... fades the buddy, bubble and button out within 200 ms ... (146 ms)"; "they return 1.5 s after the last key (1883 ms)". |
| 14 | Reduced motion: no transition over 150 ms; buddy path has no intermediate positions | PASS | "S26: no CSS transition or animation longer than 150 ms (longest 120 ms)"; "S26: the buddy's path has no intermediate positions (2 distinct: 322,272 | 352,68)". |
| 15 | Buddy and button only on `*.gov.my` hosts | PASS | `manifest.json` content_scripts `matches` is `https://*.gov.my/*` (plus the local test host). Run 2: "no buddy and no button on a host that is not *.gov.my (localhost fixture)". "the content scripts run only on *.gov.my" (`tests/ui.test`). |
| 16 | `lang=ms` changes every string in S01 to S25; no English left | UNVERIFIED | Only a string-table check: "every Malay string differs from its English string (same: [])". No check scans the Malay screens for English text. |
| 17 | No SHOW/SPEAK ends with a banned preposition; none contains `http` or `www` (eval) | PASS (unit tests only) | `tests/parse.test.mjs:51`: "C1 prompt bans web addresses and trailing prepositions"; "C1 a web address in SHOW is removed too"; "C1 www host: 'Sign in.'". The eval set was not run this round. |
| 18 | Popup toggles persist in `chrome.storage.local` and apply without reload | UNVERIFIED | Language persistence is checked: "the popup language control stores lang=ms in chrome.storage.local"; "popup switches to Malay without a reload". Voice, captions and buddy persistence have no check in the log. |

Human items 19 to 25 were not run. They need the owner or a parent.

## Mechanical checks

| Check | Result | Evidence |
|---|---|---|
| Manifest has no `sidePanel` permission | PASS | `extension/manifest.json` `permissions`: `["storage", "tts", "offscreen", "contextMenus"]`. `sidePanel` appears only in `PERMISSIONS.md:20`, which says it was removed. |
| Every manifest permission is in `PERMISSIONS.md` | PASS | `storage` (row 1), `tts` (row 2), `offscreen` (row 3), `contextMenus` (row 4), plus `commands` and `action`. Host permissions for `gov.my`, `api.ilmu.ai` and `127.0.0.1` also have rows. |
| No API key strings in `tuntun/extension` | PASS | `Select-String` for `sk-`, `Bearer` and `ILMU_API_KEY` finds no key. `extension/llm.js:22` builds `` `Bearer ${c.apiKey}` `` from a variable. The default is `apiKey: ''` at `extension/llm.js:8`. `options.html:23` is a password input the user fills in. |

## Failures (full text)

1. Item 7, ring timing: `audio 3 s late: the ring is there 1.2 s + 600 ms after the reply (1849 ms)`. Spec item 7 asks for 1.2 s ± 100 ms. Run 1 gave 1841 ms.

## Notes for the owner

- Item 7 is a spec conflict. Decide whether the ring waits for the 600 ms flight after a late audio start, then fix the spec or the code to match.
- The spec's ink contrast (16.8:1) is 15.8:1 by computation. Correct the number in `docs/ux-spec.md` section 2.

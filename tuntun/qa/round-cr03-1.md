# CR-03 round 1 QA

Summary: 16 auto items PASS, 2 FAIL (A5, A13), 2 BLOCKED (A6, A20). Static checks: 6 PASS, 1 FAIL (glow, same cause as A13).

Scope: `ux-spec.md` section 8 auto items A1-A20, plus the static checks the owner listed. `npm test` was not rerun. Test evidence is from `qa/round-cr03-npm-test-run1.log` (run2 has the same PASS result and the same 536 `ok` lines; only timings differ). Nothing outside `tuntun/qa/` was edited.

## Test runs

| Run | Log | Result |
|---|---|---|
| npm test, run 1 | `qa/round-cr03-npm-test-run1.log` | PASS, 536 `ok`, 0 failing lines, exit 0 |
| npm test, run 2 | `qa/round-cr03-npm-test-run2.log` | PASS, same result |

The first log line is a benign `npm notice` printed to stderr.

## Section 8 auto items

| Item | Result | Evidence |
|---|---|---|
| A1 PNGs S01-S26 in EN and MS | PASS | `qa/screens/_captured.json`: 32 names, 64 PNG files at 1366x768. All spec states present (S04c, S10b, S10c included). Caveat: S15, S17 and S20 were injected, not reached by the real flow (`_captured.json` "injected"). |
| A2 overlay text >= 16 px | PASS | run1 log: "all overlay text is 16 px or more (16,40,18)" |
| A3 contrast pairs within 0.1 | PASS | Recomputed from sRGB luminance for all 10 pairs in `ux-spec.md` section 2. Every ratio matched the spec within 0.1 (for example ink on cream 17.50, spec 17.4). |
| A4 rest shows only the dock | PASS | run1 log: "S01: at rest the dock is the only thing on the page"; "no dock and nothing else on a host that is not *.gov.my" |
| A5 latency within section 1 budgets | FAIL | The press-to-bar test checks against a 300 ms budget (`tests/menu.test.mjs:36-37`). The spec budget is 100 ms (`ux-spec.md` section 1 table). The log reports "Alt+T to the speaking bar: 142 ms (budget 300)" (run1 log line 225). Other stages (hold to menu 304 ms vs 350; mic open 0 ms vs 400) pass. |
| A6 press, hold, no-focus paths | BLOCKED | Press (logged `press`, bar 124 ms) and hold (logged `hold`, menu 304 ms) PASS. The no-focus path is "not testable in headless Chromium" (run1 log line 427). The press test used a 100 ms key-up, not the spec's 120 ms (`tests/menu.test.mjs:47`). |
| A7 hold drops the audio | PASS | run1 log: "the recording of a hold is dropped: no speech-to-text request"; "none of the cancelled holds sent anything" |
| A8 sectors, release, cancel | PASS | run1 log: 60 px in each sector selects its option; Esc, right-click and return-to-centre cancel; centre release with no movement starts Speak |
| A9 waveform | PASS | run1 log: "the middle bar changes height ... (103 different heights, max 24 px)"; "bars sit at 4 px" in silence |
| A10 status words order and timing | PASS | run1 log: words in event order, each at least 400 ms (404 ms); "checking" only on the fetch run |
| A11 flight timing | PASS | run1 log: flight 17 ms after `playing`; marks 637 ms after start (600 +/- 80); late audio flight at 1219 ms |
| A12 no buddy in S10b, no arrow once marks show | PASS | run1 log: "the arrow is gone once the marks show". The no-buddy check for S10b is not asserted in the log. |
| A13 no glow, filter or gradient; blur <= 12 px | FAIL | `extension/tokens.css:69` `--tt-shadow-card` has a 24 px blur, applied to the card at `extension/overlay.js:118`. The spec sets no exemption. The test passes only because it skips `.card` (`tests/motion.test.mjs:224`). No filter or gradient found. |
| A14 bubble fade, marks timing | PASS | run1 log: bubble gone at 4316 ms (window 4.0-4.5 s); marks gone at 20011 ms |
| A15 rects clear of target + 8 px | PASS | run1 log: bubble 8 px off the marks; card covers no control on 6 pages at 1366x768 and 1280x720 |
| A16 ticks, shrink, survive navigation, Esc | PASS | run1 log: tick fills rgb(120, 140, 93) = `#788c5d`; "1 of 3 done"; card survives same-tab navigation; Esc leaves card open |
| A17 official-page button | PASS | run1 log: button only for an allowlisted pack host; model-written URL renders no button; new tab only on click |
| A18 lang=ms string diff | PASS | run1 log: "every Malay string differs from its English string (same: [])"; 93 keys in each table |
| A19 reduced motion | PASS | run1 log: "longest 150 ms"; "the buddy never flies" |
| A20 no non-extension requests | BLOCKED | No network log in the run. Static grep found no external URL loaded by the extension (see below). |

## Static checks

| Check | Result | Evidence |
|---|---|---|
| No glow (shadow or filter with coloured blur) | FAIL | Card shadow blur 24 px (`tokens.css:69`). Other shadows are neutral ink at 0.10 alpha with blur 12 px or less (`tokens.css:68`). No `filter` in extension CSS or JS. |
| Fonts from `extension/fonts`, OFL files present | PASS | Poppins-Regular, -Medium, -SemiBold and Lora-wght `.woff2` present, plus `Poppins-OFL.txt` and `Lora-OFL.txt`. Loaded by `FontFace` at `overlay.js:211`. |
| No CDN URLs | PASS | Only doc links in comments (`tokens.css:4, 9-10`) and the test fixture host. Fonts are local. |
| No sidePanel | PASS | Not in `manifest.json`; not in any extension file. Only `PERMISSIONS.md:22` mentions it as removed. |
| Every manifest permission in PERMISSIONS.md | PASS | Manifest permissions `storage, tts, offscreen, contextMenus` (`manifest.json:8`) and all three host permissions are documented in `PERMISSIONS.md`. |
| No API key strings in extension | PASS | `llm.js:8` default `apiKey: ''`; `llm.js:22` sends `Bearer ${c.apiKey}` (a variable, no literal); no `sk-` or `ilmu_` strings. |
| Status words lowercase in `i18n.js`, EN and MS | PASS | EN lines 9-14 (`listening`, `wordHearing`, `wordReading`, `wordChecking`, `wordAnswering`, `wordNewPage`); MS lines 111-116 all start lowercase. |

## Failures

1. **A5**: the press-to-bar budget is checked at 300 ms, not the spec's 100 ms (`tests/menu.test.mjs:36-37`; `ux-spec.md` section 1).
2. **A13 and glow**: `--tt-shadow-card` has a 24 px blur (`extension/tokens.css:69`), used by the card (`extension/overlay.js:118`). The test exempts `.card` (`tests/motion.test.mjs:224`), which the spec does not allow.

## Blocked

- **A6**: the no-focus path cannot run in headless Chromium (run1 log line 427).
- **A20**: no runtime network log for this round.

## Notes

- A1: three states were injected rather than reached by the real flow (S15, S17, S20). Their PNGs are valid, but the real paths are not proven by screenshot.
- Human items H1-H8 are not in scope for this round.

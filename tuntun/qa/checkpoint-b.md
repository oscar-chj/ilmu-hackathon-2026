# CR-02 checkpoint B (2026-12-03)

## Latency, real ILMU via tuntun/proxy, n=10 each (tuntun/qa/latency.md)
Release = Space released after Alt+T (baseline: button release).

| stage (ms, median / p90) | baseline (after r1a, before C2/C3) | after round 3 + tuning |
|---|---|---|
| release to transcript | 538 / 634 | 571 / 657 |
| release to first reply text | 1042 / 1209 | 802 / 933 |
| release to first audio | 2298 / 2875 | 1398 / 1604 |
| release to ring | 1049 / 1223 | 1501 / 2213 |

The ring is later by design (C2): it now waits for the voice to start, then flies for 600 ms.

## Grounded eval, ilmu-v3.1, 46 calls en+ms (tuntun/eval/results-r1.md -> results-r2.md)
- Unsupported claims: 1/46 -> 0/46
- C8 violations (fact only in voice): 11/32 -> 3/32
- Correct "I couldn't find that": 9/10 -> 10/10
- Correct pointing: 15/18 -> 15/18 live (16/18 when the shipped parser rescored the same replies)
- Trailing prepositions: 0/46. Spoken URLs after cleanup: 0/46.

## Tests
- `npm test`: 14 suites PASS on my run (exit 0).
- Flaky: `voice.test.mjs` "Alt+T to the Listening bubble" failed 2 of my 3 solo runs (196 and 206 ms vs a 150 ms budget, 57 ms on the passing run) and both QA runs (tuntun/qa/round-3.md).

## UX (tuntun/qa/ux-review-3.md): CHANGES, no blockers for the real-page test
- S17 major: "Explain with Tuntun" can answer "I couldn't find that", because groundCheck drops a reply with no [SRC:page] even though the selected text is the source.
- Minor: S25 "wait a minute" vs "40 seconds"; Malay mock "Isi ini." should be "Isi di sini.".

## Screenshots to look at first (tuntun/qa/screens/)
S01-buddy-first-appear.png, S04-listening.png, S09-landed-field.png, S12-source-card.png (each also as .ms.png)

## Not verified
Branded Chrome with a real Alt+T, the real mic permission prompt, VAD with a real mic, PCM autoplay in branded Chrome, any real *.gov.my page.

# CR-03 owner checkpoint (2026-12-03)

## Tests
- `npm test`: 16 suites PASS. The builder ran it twice after each round, and the orchestrator reran it after each round (exit 0).
- `tests/screens.mjs`: 33 EN + 33 MS PNGs in tuntun/qa/screens/.

## UX (tuntun/qa/ux-review-cr03-2.md, round 3 fixed its N1, N2, m2 and m3)
- Fixed in round 3: the Malay steps card shows all rows, and the card line names the task, not the portal.
- Not done: N4-N8 (minors in ux-review-cr03-2.md).
- The "For your <task>" line is blank with the real model. Teaching the prompt the [FOR:] tag raised misattributed sources from 0 to 2, so guide-eval reverted it (tuntun/eval/results-r3.md).

## Latency, real ILMU, n=10 (tuntun/qa/latency.md)
| stage (median / p90 ms) | after CR-02 | after CR-03 |
|---|---|---|
| release to transcript | 571 / 657 | 782 / 940 |
| release to first reply text | 802 / 933 | 1106 / 1296 |
| release to first audio | 1398 / 1604 | 1731 / 2414 |
| release to ring | 1501 / 2213 | 2382 / 3052 |

The rise starts at transcription: the proxy's own upstream time for transcribe went from 543 to 748 ms median. That's ILMU's STT time, measured at the proxy, and looks like upstream variance rather than CR-03 code. Ring: one run in 10 had nothing to point at.

## Unverified
- Real Alt+T press vs hold in branded Chrome (headless can't send the key-up).
- The no-focus Alt+T path (A6).
- Offscreen recording and PCM playback in branded Chrome.

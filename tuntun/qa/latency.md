# Tuntun latency log

One section per run of `node tests/latency.mjs`. Medians and p90 in ms from the end of the question.

## 2026-12-03 02:20 smoke

Command: `node tests/latency.mjs --n 2 --label smoke`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (button released).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 517 | 533 | 2 |
| release to first reply text | 921 | 1098 | 2 |
| release to TTS request sent | 926 | 1104 | 2 |
| release to first audio | 2211 | 2805 | 2 |
| release to ring | 931 | 1108 | 2 |
| proxy upstream: transcribe | 483 | 490 | 2 |
| proxy upstream: chat | 367 | 514 | 2 |
| proxy upstream: speech | 942 | 1532 | 2 |

Failures: none

## 2026-12-03 02:25 baseline (after r1a, before C2/C3)

Command: `node tests/latency.mjs --n 10 --label baseline (after r1a, before C2/C3)`
10 of 10 turns logged, 10 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (button released).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 538 | 634 | 10 |
| release to first reply text | 1042 | 1209 | 10 |
| release to TTS request sent | 1050 | 1216 | 10 |
| release to first audio | 2298 | 2875 | 10 |
| release to ring | 1049 | 1223 | 10 |
| proxy upstream: transcribe | 504 | 580 | 10 |
| proxy upstream: chat | 406 | 530 | 10 |
| proxy upstream: speech | 1046 | 1649 | 10 |

Failures: none

## 2026-12-03 03:09 smoke-r1b

Command: `node tests/latency.mjs --n 2 --label smoke-r1b`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (button released).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 552 | 965 | 2 |
| release to first reply text | 1071 | 1555 | 2 |
| release to TTS request sent | 1071 | 1555 | 2 |
| release to first audio | 2022 | 2279 | 2 |
| release to ring | 2630 | 2911 | 2 |
| proxy upstream: transcribe | 516 | 930 | 2 |
| proxy upstream: chat | 482 | 546 | 2 |
| proxy upstream: speech | 630 | 789 | 2 |

Failures: none

## 2026-12-03 04:08 smoke-r1c

Command: `node tests/latency.mjs --n 2 --label smoke-r1c`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 525 | 562 | 2 |
| release to first reply text | 762 | 825 | 2 |
| release to TTS request sent | 945 | 1672 | 2 |
| release to first audio | 1281 | 2020 | 2 |
| release to ring | 1902 | 2632 | 2 |
| proxy upstream: transcribe | 497 | 536 | 2 |
| proxy upstream: chat | 104 | 120 | 2 |
| proxy upstream: speech | 327 | 335 | 2 |

Failures: none

## 2026-12-03 04:12 smoke-r1c

Command: `node tests/latency.mjs --n 2 --label smoke-r1c`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 541 | 544 | 2 |
| release to first reply text | 764 | 895 | 2 |
| release to whole reply | 1041 | 1067 | 2 |
| release to TTS request sent | 892 | 998 | 2 |
| release to first audio | 1226 | 1272 | 2 |
| release to ring | 1839 | 1896 | 2 |
| proxy upstream: transcribe | 507 | 514 | 2 |
| proxy upstream: chat | 115 | 129 | 2 |
| proxy upstream: speech | 264 | 324 | 2 |

Failures: none

## 2026-12-03 04:17 after round 1 (C2+C3 in)

Command: `node tests/latency.mjs --n 10 --label "after round 1 (C2+C3 in)"`
10 of 10 turns logged, 10 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 542 | 705 | 10 |
| release to first reply text | 803 | 898 | 10 |
| release to whole reply | 963 | 1322 | 10 |
| release to TTS request sent | 897 | 1131 | 10 |
| release to first audio | 1313 | 1710 | 10 |
| release to ring | 1713 | 2121 | 10 |
| proxy upstream: transcribe | 508 | 675 | 10 |
| proxy upstream: chat | 113 | 170 | 10 |
| proxy upstream: speech | 277 | 641 | 10 |

Failures: none

## 2026-12-03 04:47 smoke-r2

Command: `node tests/latency.mjs --n 2 --label smoke-r2`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 513 | 548 | 2 |
| release to first reply text | 708 | 1040 | 2 |
| release to whole reply | 959 | 1373 | 2 |
| release to TTS request sent | 811 | 1213 | 2 |
| release to first audio | 1376 | 1697 | 2 |
| release to ring | 2006 | 2302 | 2 |
| proxy upstream: transcribe | 481 | 518 | 2 |
| proxy upstream: chat | 107 | 419 | 2 |
| proxy upstream: speech | 292 | 474 | 2 |

Failures: none

## 2026-12-03 05:41 smoke-r3

Command: `node tests/latency.mjs --n 2 --label smoke-r3`
2 of 2 turns logged, 2 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 456 | 597 | 2 |
| release to first reply text | 712 | 860 | 2 |
| release to whole reply | 1032 | 1256 | 2 |
| release to TTS request sent | 932 | 1147 | 2 |
| release to first audio | 1377 | 1493 | 2 |
| release to ring | 1984 | 2117 | 2 |
| proxy upstream: transcribe | 419 | 565 | 2 |
| proxy upstream: chat | 116 | 128 | 2 |
| proxy upstream: speech | 234 | 434 | 2 |

Failures: none

## 2026-12-03 05:48 after round 3 + prompt tuning

Command: `node tests/latency.mjs --n 10 --label after round 3 + prompt tuning`
10 of 10 turns logged, 10 complete. Proxy http://127.0.0.1:8787. Page tests/fixtures/index.html. Questions spoken by Windows SAPI (tests/fixtures/audio). Times are ms from the end of the question (Space released after Alt+T).

| stage (ms) | median | p90 | n |
|---|---|---|---|
| release to transcript | 571 | 657 | 10 |
| release to first reply text | 802 | 933 | 10 |
| release to whole reply | 1094 | 1234 | 10 |
| release to TTS request sent | 1012 | 1162 | 10 |
| release to first audio | 1398 | 1604 | 10 |
| release to ring | 1501 | 2213 | 10 |
| proxy upstream: transcribe | 543 | 633 | 10 |
| proxy upstream: chat | 127 | 150 | 10 |
| proxy upstream: speech | 391 | 634 | 10 |

Failures: none


# Effort probe: ilmu-glm-5.3-flash

- Date: 2026-12-04T08:20:16.309Z
- Command: `node eval/effort-probe.mjs` (run from `tuntun/`)
- Endpoint: https://api.ilmu.ai/v1/chat/completions, called directly (no proxy)
- Cases: g01 (system en), g08 (system en), p02 (system ms), j01 (system en). 3 runs each, per effort, streamed, 1 s pause between calls.
- Reasoning field seen in the stream: `delta.reasoning_content`

## Latency per effort (ms from request start)

| reasoning_effort | ok / runs | first content median | first content p90 | total median | total p90 | runs with reasoning | first reasoning median | first reasoning p90 |
|---|---|---|---|---|---|---|---|---|
| low | 12 / 12 | 1162 ms | 1662 ms | 1979 ms | 2572 ms | 1 / 12 | 1328 ms | 1328 ms |
| high | 12 / 12 | 1466 ms | 2524 ms | 2461 ms | 3133 ms | 9 / 12 | 1209 ms | 2084 ms |
| max | 12 / 12 | 4334 ms | 10622 ms | 5673 ms | 11799 ms | 12 / 12 | 1002 ms | 2099 ms |

Reasoning and content size, median per run: low 0 reasoning chars, 177 content chars; high 38 reasoning chars, 201 content chars; max 583 reasoning chars, 212 content chars.

## Errors

None. Every run returned HTTP 200 with an event stream.

## Eval scores (step 3)

Not run. `eval/score-grounded.mjs` only calls the local proxy (`--proxy`, default http://127.0.0.1:8787) and has no effort option. Per the task, that rules out the step.

Raw per-run data: `qa/effort-probe-runs.json`.

# Build round 1a: latency logging, latency.mjs, C1, C8

Read tuntun/BRIEF.md, tuntun/prompts/cr-02-companion.md (C1, C7, C8) and tuntun/docs/ux-spec.md section 5 (text rules). The owner approved the spec, the 20 s ring and "captions on shows SPEAK even with voice on". `tuntun/proxy` is running on 127.0.0.1:8787 with the real key; never read tuntun/proxy/.dev.vars.

This round must NOT change the voice/cursor timing (C2) or add streaming (C3). The latency baseline is measured after this round, before C2 and C3.

## L1. Automatic latency logging (owner request: every request and response logs its ms)
- **Proxy** (`tuntun/proxy/src/index.js`): for every request, log one JSON line to console after the response is done:
  `{"t":<iso>,"route":"/v1/chat/completions","status":200,"upstream_ms":<to upstream headers>,"total_ms":<to last body byte>,"req_bytes":n,"res_bytes":n,"stream":bool}`.
  Measure `total_ms` with a TransformStream on the relayed body so streams still pass through. Add a `Server-Timing: upstream;dur=<ms>` header. Never log bodies, transcripts, questions or the install id.
- **Extension**: every turn gets a `turnId`. Record timestamps for: release (or Enter), transcript received, first reply text, TTS request sent, first audio 'playing', ring shown. Keep the last 50 turns in `chrome.storage.session` key `latencyLog`, and `console.info('[tuntun-latency]', JSON)` each turn. Only stage names and ms; no text.
- **Tests**: assert that the proxy log line has the fields and no body text, and that a mock turn writes all stages to `latencyLog`.

## L2. tuntun/tests/latency.mjs (C7)
Playwright Chromium with the extension, a fixture page, recorded question WAVs through the fake mic file (`--use-file-for-fake-audio-capture`; reuse or generate fixtures like P7's `speech-then-silence.wav`), real ILMU through 127.0.0.1:8787. Flags: `--n <count>` (default 10), `--label <text>`. It reads the extension's `latencyLog` and the proxy's Server-Timing, and prints median and p90 for release-to-transcript, to first reply text, to first audio, to ring. It appends a section (date, label, command, table, failures) to `tuntun/qa/latency.md` and writes raw rows to `tuntun/qa/latency-runs.jsonl`. Exit 1 if the proxy is not reachable, with a clear message. Add `"latency": "node tests/latency.mjs"` to tuntun/package.json. Run it once with `--n 2` to prove it works.

## C1. Companion wording
As in cr-02 C1: the model knows the user sees it pointing ("This is the MyTax login link"), never speaks URLs, never ends on at/on/to/here/di/pada/ke. Add few-shot examples, a post-processing cleanup for trailing prepositions and spoken URLs, and unit tests including "can you give me the link to mytax?".

## C8. SHOW / SPEAK
As in cr-02 C8: the model returns a `[SHOW:...]` tag plus spoken text. Parse it robustly (missing tag, tag at end, Malay). SHOW goes in the bubble, SPEAK goes to TTS. With voice off, audio failed, or captions on, the bubble shows SPEAK. Actionable facts (documents, steps, amounts, limits, deadlines) go in a card with source, never only in SPEAK (the card UI itself can be a minimal version now; C6 completes it). Tests: parsing, the voice-off fallback, captions-on.

The eval format guide-eval assumed is in `tuntun/eval/score-grounded.mjs` (it appends a C8 addendum to the prompt); match it or tell me what differs.

## Done when
`npm test` passes in tuntun/, `node tests/latency.mjs --n 2 --label smoke` writes to `tuntun/qa/latency.md`. Reply in under 12 lines: files changed, test results, the smoke latency table, anything not done.

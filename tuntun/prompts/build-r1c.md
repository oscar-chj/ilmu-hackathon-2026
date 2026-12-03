# Build round 1c: C6 grounded answers, C3 streaming

Read tuntun/BRIEF.md, tuntun/prompts/cr-02-companion.md (C3, C6, C8) and tuntun/docs/ux-spec.md (S07, S12, S15 and the text rules). Rounds 1a and 1b are done; keep all their tests and the latency logging working. `tuntun/proxy` runs on 127.0.0.1:8787 with the real key; never read tuntun/proxy/.dev.vars. Do not build parked items (full sitemap index, "go there" chip, cursor emotions).

## C6. Grounded answers
Allowed sources, in order:
1. The current page's full text, including field hints, aria-describedby and tooltips. Raise the 160-char block cap and keep the redaction rules (tuntun/extension/redact.js).
2. Official pages linked from the current page, on the same *.gov.my host, fetched on demand by the service worker. Redact and cap them too. Justify any new permission in PERMISSIONS.md and keep host access as narrow as possible.
3. The knowledge pack: copy tuntun/eval/knowledge/pack.json into tuntun/proxy (static JSON served by the Worker, for example GET /v1/pack or a lookup route), with each entry's URL and fetch date. Extend proxy/test.mjs for the new route.

Every fact shown names its source and date in the card (S12). With no source, Tuntun says "I couldn't find that on the official pages" and points at the agency's help or contact link (S15). It never answers a procedure or document question from model memory alone. Show 👀 "Checking official pages" (S07) while fetching. Match the [SRC:url|date] format already in llm.js and tuntun/eval/score-grounded.mjs. Tests: source order, same-host only, redaction of fetched pages, the couldn't-find path, card shows source and date.

## C3. Streaming (verified supported: tuntun/eval/c3-streaming.md)
- Chat: stream:true, SSE through the proxy. Stream the reply into the bubble and start TTS after the first complete sentence of SPEAK. SHOW must still be parsed correctly when the tag arrives in chunks.
- TTS: stream:true with response_format "pcm" (mp3 with stream returns 400). Play PCM with Web Audio in the offscreen document; confirm the sample rate from c3-streaming.md and by checking the actual stream, and test it. 'playing' for C2 timing = first PCM chunk scheduled. Keep the non-streamed path as a fallback if streaming fails.
- The latency log must still record every stage.
- Tests with a mock that streams SSE and PCM in chunks.

## Done when
`npm test` passes, `node tests/screens.mjs` captures S15 and a real-data S07 and S12 too, and `node tests/latency.mjs --n 2 --label smoke-r1c` works. Reply in under 12 lines: files changed, test results, anything not done or unverified.

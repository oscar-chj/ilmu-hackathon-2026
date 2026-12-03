# Build round 2: UX review fixes

Read tuntun/qa/ux-review-1.md (ranked issues with exact fixes) and tuntun/qa/round-1.md (QA). The spec tuntun/docs/ux-spec.md was updated for item 7; reread its C2 timing section.

Fix, in this order:
1. Everything in ux-review-1.md: the blocker, the 3 majors, the 4 minors.
   - Blocker: tests/screens.mjs also runs a Malay pass (lang=ms) and saves `<state>.ms.png` next to each English PNG.
2. QA item 7 per the updated spec: on the 1.2 s audio fallback the ring shows at 1.2 s at the target, and the text stays in the bubble flying with the buddy. Update the test so it asserts ring at 1.2 s ± 100 ms.
3. QA item 18 (unverified): add a test that voice, captions and buddy toggles in the popup persist across a popup reopen and a page reload.

Do not edit the system prompt or few-shot examples in tuntun/extension/llm.js; tuntun-guide-eval is evaluating them in parallel. Code changes elsewhere in llm.js only if a fix needs it, and say which lines.

Done when `npm test` passes, `node tests/screens.mjs` writes English and Malay PNGs, and `node tests/latency.mjs --n 2 --label smoke-r2` works. Reply in under 10 lines: each issue fixed or not, test results.

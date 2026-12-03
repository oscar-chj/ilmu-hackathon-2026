# Build round 3 (last): UX review 2 fixes

Read tuntun/qa/ux-review-2.md and the updated tuntun/docs/ux-spec.md. Fix both majors and all 5 minors:
- R2-M1: build the field ring from the label's text rects plus the control, not the label's block box. Add a screenshot state that shows where the buddy lands on a field.
- R2-M2: idle buddy path `M13 1 L21 25 L13 19 L5 25 Z` (or the spec's final version).
- The minors, including the 4 Malay copy fixes.

Do NOT edit tuntun/extension/llm.js: tuntun-guide-eval is tuning it right now. Malay copy lives in i18n.js; if a fix needs llm.js, describe it instead.

Done when `npm test` passes, `node tests/screens.mjs` writes English and Malay PNGs, and `node tests/latency.mjs --n 2 --label smoke-r3` works. Reply in under 8 lines: each issue fixed or not, test results.

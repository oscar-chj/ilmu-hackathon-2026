# CR-03 build round 3 (last)

Fix every open item in tuntun/qa/ux-review-cr03-2.md: N1, N2, the rest of M2, m2 and m3. Reread the updated tuntun/docs/ux-spec.md S11 and A16.

- N1: a list of 6 or fewer items never scrolls. The card grows to fit within the viewport. Test it with the Malay steps card (S14).
- N2: the line under the big fact names the task ("For your licence renewal"), not the portal. If the task can't be found, leave the line out rather than use the portal name.

Don't change the model prompt in llm.js. Done when `npm test` passes twice in a row, `node tests/screens.mjs` writes the PNGs, and `node tests/latency.mjs --n 2 --label smoke-cr03-r3` works. Reply in under 8 lines.

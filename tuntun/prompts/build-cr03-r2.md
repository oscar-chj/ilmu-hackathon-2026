# CR-03 build round 2

Fix everything in tuntun/qa/ux-review-cr03-1.md and the failures in tuntun/qa/round-cr03-1.md. Reread tuntun/docs/ux-spec.md, which UX updated: A13 now allows a 24 px card shadow, and the bubble rule changed.

Card placement:
- **Never** bottom-right, which is the agency chatbot corner. Prefer top-right, *below* the page header, so the card doesn't cover the top nav. In round 1, top-right in the mock covered the nav and the "Maklumat" sidebar.
- If top-right would cover a link or heading, use the least-covering spot on the left side, above the dock.
- The shrunk pill stays in the card's own corner. Test both rules.

Also:
- A5: test press-to-bar against the spec's budget. If 100 ms isn't reachable in headless runs, report the measured numbers instead of loosening the test.
- Remove the `.card` exemption from the glow/shadow test now that A13 allows 24 px.
- Fix the Malay card header wrap, the card title ("For your …" line instead of the generic "Checklist"), and corner marks clamped to 12-16 px arms.

Done when `npm test` passes twice in a row, `node tests/screens.mjs` writes the PNGs, and `node tests/latency.mjs --n 2 --label smoke-cr03-r2` works. Reply in under 10 lines.

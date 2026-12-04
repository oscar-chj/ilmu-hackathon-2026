# CR-03 build round 1

Read tuntun/prompts/cr-03-quiet-companion.md, the revised tuntun/docs/ux-spec.md (tokens section 2, states section 4, challenges section 7, checklist section 8), tuntun/docs/tokens.css, and the mocks in tuntun/docs/mocks/cr03/ (rendered PNGs in out/). Keep CR-02 behaviour that CR-03 doesn't change: grounding, C8, streaming, latency logging. `tuntun/proxy` runs on 127.0.0.1:8787; never read tuntun/proxy/.dev.vars. Don't build journeys.md (design only), the sitemap index or cursor emotions.

Implement in this order:
1. **Tokens and look.** Copy tokens.css into the extension as the single source of colours, fonts, radii, shadows and timings, so the brand can replace it later. Bundle Poppins and Lora (both SIL OFL) as woff2 in tuntun/extension/fonts/ with their licence files, downloaded from the official google/fonts GitHub repo, and load them inside the shadow root. No CDN. Remove the orange glow, the ring and the side tint everywhere.
2. **Hidden until asked.** Only the left dock is visible before the user acts. Everything else leaves after the answer is done (bubble fade timing as in the spec).
3. **Speaking bar and thinking pill**, bottom-centre. The lowercase status words come from real pipeline events, EN and MS, and each stays at least 400 ms.
4. **Buddy flight and corner marks.** The arrow shows only in flight, then four corner marks frame the target. No glow.
5. **Checklist card:** tick items, shrink to a pill and reopen, a quiet source line, and an "open the official page" button. The button opens only URLs from page links or the pack, only on the *.gov.my allowlist, and only on the user's click.
6. **Left dock with Speak and Type hover circles.** Keep the visible labels.
7. **Radial menu on Alt+T hold**, with Alt+T press as talk. Follow the spec's hold detection, including the challenge in §7: a release in the centre with no mouse movement starts Speak. Right-click and Esc cancel. Log which detection path fired.

Fix these issues from the orchestrator's check of the mocks:
- m4: the reply bubble covered the Kata Laluan field next to the target. The bubble must not cover any form control or label near the target either. Try right, then below, then above, and test it.
- m5: the card covered the portal's nav links and its "Maklumat" sidebar. Dock the card where it covers the least page content, such as bottom-left above the dock, or below the header with the page's main column kept clear. Test that it covers no link or heading in the fixtures.

Update all tests and tests/screens.mjs (EN and MS, one PNG per new state; drop the removed states). Raise the flaky voice.test "Alt+T to Listening" budget from 150 to 300 ms, which the spec now uses for the speaking bar. Fix S17: "Explain with Tuntun" counts the selected text as [SRC:page] even when the model leaves out the tag (llm.js groundCheck or background.js, with a test). Fix the minors from tuntun/qa/ux-review-3.md: S25 wait wording, and Malay "Isi di sini.".

Done when `npm test` passes twice in a row, `node tests/screens.mjs` writes the PNGs, and `node tests/latency.mjs --n 2 --label smoke-cr03` works. Reply in under 12 lines: what was done, test results, and anything unverified.

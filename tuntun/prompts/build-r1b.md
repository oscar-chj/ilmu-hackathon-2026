# Build round 1b: C2, C5, C4

Read tuntun/BRIEF.md, tuntun/prompts/cr-02-companion.md (owner decisions, C2, C4, C5) and tuntun/docs/ux-spec.md (all states). The owner approved the spec, the 20 s ring, and "captions on shows SPEAK even with voice on". r1a is done: C1, C8, latency logging and tests/latency.mjs. Keep the latency logging working through every change. `tuntun/proxy` runs on 127.0.0.1:8787 with the real key; never read tuntun/proxy/.dev.vars.

Do NOT build parked items: full sitemap index, the "go there" chip, cursor emotions. Do not add streaming or the knowledge pack yet (round 1c).

## C5. On-page interaction (port from P7, reference only: experiments/reference-extension-browser-only/prototypes/p7-onpage-voice/; don't edit it)
- Alt+T, then hold Space or stop on silence (P7 VAD). Recording and playback in an offscreen document.
- One-time mic setup tab at install, and the setup button on mic errors (spec S23).
- Floating button as fallback (spec S16).
- Right-click "Explain with Tuntun" on selected text.
- Remove the side panel (manifest, sidepanel.html/js) and add the action popup (spec S18): language (English default, Malay), voice, captions, buddy toggles, shortcut tip. No history. Move whatever tests used the side panel onto the on-page flow.
- Update PERMISSIONS.md for every manifest change. Close the shadow root in production but keep a test hook.

## C2. Voice leads, cursor follows
Request TTS as soon as the reply arrives. Start the flight on audio 'playing' and land in about 600 ms. If audio hasn't started after 1.2 s, show the ring and text anyway. Bubble stays still once landed, fades 4 s after speech ends (or after text shown with voice off); the ring stays 20 s or until the target is clicked or focused.

## C4. Buddy motion
Triangle buddy per spec. Follows the mouse with spring lag. First appearance at bottom-right if the mouse hasn't moved. Flies in an arc to the target with Clicky's timing (experiments/reference-extension-browser-only/vendor/clicky OverlayWindow.swift:508-522, MIT; attribute it in a code comment), waits, returns when the mouse moves. Fades while the user types in a field. Appears only on supported hosts. Honours prefers-reduced-motion. Bubble states 👂 Listening (live mic meter fed from the offscreen recorder's RMS), 🤔 Thinking, 👀 Looking.

## Tests
- Tests for each change, including: flight starts on 'playing', 1.2 s fallback, 4 s fade, 20 s ring, typing fade, reduced motion, popup toggles, context menu, no side panel in the manifest.
- `tests/screens.mjs`: one PNG per spec state S01-S26 that exists after this round, saved to tuntun/qa/screens/ with the state name in the filename. Skip states that need round 1c (source card with real pack data, couldn't-find, streaming) and list them.

## Done when
`npm test` passes in tuntun/, `node tests/screens.mjs` writes the PNGs, `node tests/latency.mjs --n 2 --label smoke-r1b` still works. Reply in under 12 lines: files changed, test results, states captured and skipped, anything not done.

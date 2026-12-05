# Tuntun v0.1: team brief (every Tuntun agent reads this first)

## Product in one line
Tuntun is a Chrome extension that guides a Malaysian through a government website by voice or text, in English by default with Malay as a setting. It points at the next field, button or piece of text on the page, says what to do, and never clicks or submits for the user.

## Goal of v0.1
The owner uses Tuntun on a real government portal and it feels natural: one shortcut, say the question, and the page answers with a ring, a short BM bubble and a voice, within a few seconds. **UX is the top priority.** Features come second.

Judging context (`p9-panel/brief.md`): working product 40%, real-world usefulness 30% (a real user must use it), creativity 20%, demo 10%. Target users are parents, retirees and first-time users, not power users. The owner is the first tester. A parent is the second.

## Starting point (already built and tested, do not rebuild from zero)
- `experiments/reference-extension-browser-only/prototypes/p6-tuntun-v0/`: the side panel (type or hold-to-talk), page map, rings that follow scrolling, session memory, auto-continue after navigation, ILMU STT and TTS calls. Test: `node p6-tuntun-v0/test.mjs`, run from `prototypes/`.
- `experiments/reference-extension-browser-only/proxy/`: the Cloudflare Worker proxy that holds the ILMU key. Test: `node test.mjs`, run from `proxy/`.
- Feasibility findings: `experiments/reference-extension-browser-only/findings/00-verdict.md`. Per-prototype limits are in each `NOTES.md`, section 4.
- Test harness: `experiments/reference-extension-browser-only/prototypes/_harness/launch.mjs` (Playwright Chromium; branded Chrome ignores `--load-extension`).

v0.1 lives in `tuntun/` at the repo root:
```
tuntun/
  BRIEF.md          this file
  docs/ux-spec.md   owned by tuntun-ux
  extension/        owned by tuntun-builder (copied from P6, then improved)
  proxy/            owned by tuntun-builder (copied from experiments/.../proxy)
  tests/            owned by tuntun-builder; tests/screens.mjs captures named UX states as PNGs
  qa/               owned by tuntun-qa (reports, screenshots)
  eval/             owned by tuntun-guide-eval (page-map eval set, results)
```

## Hard rules
- Never click, type into, or submit a government form for the user. Pointing and speaking only.
- Never send input values (IC, income, passwords, OTP) to the model. The page map holds only `filled` or `empty`.
- No API keys in the extension. All model calls go through the proxy.
- Memory stays in `chrome.storage.session`, so nothing persists on a shared family PC after Chrome closes.
- Language (owner decision 2026-12-02): English is the default for every UI string, the overlay, replies and speech. Malay is a setting (`chrome.storage.local` key `lang`, values `en` or `ms`) that switches all of them together. Questions in English, BM or Manglish must work in either mode. Replies are 1 or 2 short sentences.
- Page text sent to the model (for pointing at text) is redacted first: IC numbers, e-mail addresses and digit runs of 8 or more are removed, and the field name stays so a reply can name it (owner decision 2026-12-05). Phone numbers and money are not removed, because official pages publish them and answers need them. So a balance on a logged-in page reaches the model as plain text. It is capped in size, and text inside form fields is never included.
- Navigation (owner decision 2026-12-02): Tuntun may open another page only when the user clicks its own "go there" control. The URL must come from a link on the current page or from the agency index, and the host must be on an allowlist of `*.gov.my` hosts. Never open a URL the model wrote itself.
- Least privilege. Every manifest permission is justified in `tuntun/extension/PERMISSIONS.md`.
- Do not copy code from `experiments/reference-extension-browser-only/targets/` (the proprietary reference-extension extension).
- Every claim in a report carries its source: file:line, a command and its output, or a URL.

## Known platform limits (verified or cited; design within them)
- `chrome.commands`: shortcuts must include Ctrl or Alt. Global shortcuts are limited to Ctrl+Shift+[0-9]. There is only `onCommand`, with no key-up, so a command can start but cannot detect "released" (`findings/02-capability-matrix.md` row 1; https://developer.chrome.com/docs/extensions/reference/api/commands).
- A content script on the page can see keydown and keyup while the page has focus, so hold-to-talk on the portal page itself is possible. Recording must happen in an extension context (an offscreen document with reason USER_MEDIA, or the side panel), not in the content script, which would ask for mic permission under the government site's origin.
- `chrome.sidePanel.open()` must be called from a user action (https://developer.chrome.com/docs/extensions/reference/api/sidePanel). Whether a command shortcut counts as a user action is UNVERIFIED.
- Mic permission for an extension page needs a one-time grant on a visible extension page (`p2-voice-loop/NOTES.md`).
- ILMU routes `/v1/chat/completions`, `/v1/audio/speech` and `/v1/audio/transcriptions` exist. Probing without a key gave 401, against 404 for an unknown route. ILMU's model ids, voices, `mp3` support and `language=ms` support are UNVERIFIED until a run with a real key.
- This Windows PC has no Malay system voice, so the `chrome.tts` fallback reads BM with an English voice (`p2-voice-loop/NOTES.md`).

## UX direction (owner feedback 2026-12-02: the side panel feels clunky)
Interaction should happen on the page, not in a side panel. Working direction, for tuntun-ux to confirm: a small floating Tuntun button on supported pages (visible, so parents find it), plus a shortcut that opens an on-page ask bar already listening. The answer appears on the page as a spotlight or ring plus a bubble near the target, and is spoken. When the answer is on another page, a "go there" chip appears on the cursor. Right-clicking selected text gives "Explain with Tuntun". The side panel is kept only for history and settings. Recording must run in an extension context such as an offscreen document. Whether that works without the side panel is being checked in `experiments/reference-extension-browser-only/prototypes/p7-onpage-voice/`.

## Definition of done for v0.1
1. `tuntun/tests` pass with the mock ILMU, and the proxy test passes.
2. One real-ILMU run through the local proxy on `tuntun/eval` pages, with pointing accuracy and latency reported.
3. tuntun-ux signs off on every state in `docs/ux-spec.md` from the `tests/screens.mjs` screenshots.
4. The owner completes one real task on a real `*.gov.my` page using only the shortcut and voice, and says it feels natural. This step is human-only.

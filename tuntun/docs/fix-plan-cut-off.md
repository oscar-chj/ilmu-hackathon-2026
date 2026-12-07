# Fix plan: cut-off, cancel, and step flow (v0.1.2)

## Status

- Version: v2, 2026-12-07. Replaces v1 of this file.
- Hunt: 47 findings from `tuntun/docs/fix-plan-hunt.md` are merged (A1-A17, B1-B14, C1-C5, D1-D3, N1-N8). B11 is closed by an owner call.
- Owner calls applied: D9 dropped and T22 removed, so `SILENCE_MS` stays 1200. Esc-abandon ends the flow and keeps the card, and only the chip ✕ drops it. Mixed-language chip accepted. Malay waiting text is "Menunggu anda log masuk", and "Guiding you" is removed. Version 0.1.2, with 0.1.1 skipped. The ux-spec update and sign-off happen after the build, by a separate reviewer.
- Owner calls 2026-12-07: B3 (epoch on worker-to-page UI messages) is dropped, see Phase 1, D1. Phase 2 D4: a flow starts on any reply whose POINT resolves to an interactive element, not only on `[STEP]`.
- Work split: Phase 1 "Cut-off" ships first. Phase 2 "Step flow" starts only after Phase 1 is merged. The live eval runs before and after the prompt change. If `video/.env` lacks `ILMU_API_KEY`, stop and report. Never print the key or the access code.
- Open questions: none; every decision has a test.

## Why

Owner's bug clip (`video/ref/bugclip/`, transcript `transcript.txt`):
- Tuntun keeps speaking after the user clicks a link (0:22-0:24). No UI path stops audio (map §2.11).
- Esc does nothing while thinking (map §2.2). A new question queues behind the running one (map §2.5).
- A reload starts an automatic turn, because every new content script has a new `DOC` (map §3.2).
- "Next" re-asks the model on the same page and repeats itself (map §4.5). On the sign-in page, Next is a dead end (map §4.2).
- Filling a field does not move the step on; nothing watches it (map §4.6).
- Pointer bubbles carry "Source: This page · date", which the owner does not want on a link (map §5.2).
- Replies repeat the step in 2-3 sentences (clip 0:25-0:39).

## What the owner sees when done

On https://www.hasil.gov.my/en/individu/lapor-pendapatan/ the user asks "Where do I submit my income tax form online?". Corner brackets land on the MyTax link with the label "Click this". A flow chip at the left edge reads "Click this · MyTax ✕", because the reply had no `[STEP]` tag (the form with a step number is in Phase 2, D4). Clicking the link stops the voice at once. MyTax loads and the next step appears by itself. Choosing an ID type moves the step on. Pressing Hantar takes MyTax to the next page, and the next step appears by itself. On the password page the chip reads "Waiting for you to sign in" and Tuntun stays quiet. Esc stops any reply and its voice at once. Double Esc ends the flow and the chip, and the checklist card stays. A reload brings nothing back.

## Out of scope

- Deploying the proxy, and passing the client abort through to ILMU in `proxy/src/index.js`. Aborted requests still reach ILMU and count toward the proxy rate limit (map §2.10). The worker writes a note in the report only [hunt N5].
- Bubble placement changes beyond D6. The top-centre auth bubble is gone.
- Reworking the card's position (`ux-spec.md:99` vs `overlay.js:119`).
- The video project in `video/`.
- The listening tail stays at 1200 ms (`offscreen.js:4`). D9 is dropped [hunt B11, owner call].

---

## Phase 1: Cut-off (ship first)

One worker does this whole phase. Phase 1 ships without the flow chip and without pointer labels. After Phase 1, Esc and click stop audio at once, a new ask cancels the old turn, and a reload starts no turn.

### Files touched

- `tuntun/extension/background.js`, `content.js`, `ask.js`, `offscreen.js`, `llm.js`, `sources.js`, `manifest.json`
- `tuntun/tests/cutoff.test.mjs` (new). `tuntun/tests/guide.test.mjs` (change only the asserts named below). `tuntun/package.json` (add the new file to `npm test`).
- Repo `.gitignore`, and `CHANGELOG.md` or `README.md`.

### D1. One cancel path, per tab

- Add `cancelTurn(tabId, reason, keyAt)` in `background.js`. It runs these steps in this order:
  1. Add one to the tab's epoch: `epoch[tabId]++`. Keep it in memory only. A missing value counts as 0 [hunt N8].
  2. Before any `await`, send `chrome.runtime.sendMessage({ target: 'offscreen', type: 'stopPlay' }).catch(() => {})` and call `chrome.tts.stop()`. Do not call `toOff` or `ensureOffscreen`. `stopPlay` covers both the MP3 element and the stream, so no separate `speak-stop` is sent [hunt A2]. The `stopPlay` reply is `{ stoppedAt: Date.now() }` (`offscreen.js:109`).
  3. Abort the tab's current `AbortController` with `ctrl.abort()` and no argument. This covers chat, transcribe, speech, pack and linked-page fetches [hunt A3].
  4. Drop queued turns for the tab. Each queued item captures the epoch at enqueue and returns at once if the epoch changed. Keep one global `serial`. A stale item returns at once, so it never blocks [hunt A3, original D1].
  5. Write one cancel log entry, `{ tabId, reason, keyAt, stoppedAt }`. Keep it in memory as `self.tt.cancelLog`, and also `console.log('[tt-cancel] ' + JSON.stringify(entry))`. Replay times come from this line. Set `obs.cancelled = reason` in diagnostics and do not push to `obs.errors` [hunt N4].
  6. When the reason is `abandon` or `dismiss`, send `tt:flow { active: false }` to `s.tabId`. The page ignores it until Phase 2.
- `cancelTurn` never sends `tt:clear`. The page clears itself before it sends `tt:cancel` (see Speed below) [hunt A1].
- Each turn creates one `AbortController` and passes its `signal` to every fetch in `llm.js` (`chat`, `transcribe`, `speech`, `pack`) and `sources.js`. Combine the signal with the existing timeouts using `AbortSignal.any([...])`. This needs Chrome 116 or later, and Playwright's Chromium is newer, so no change is needed [hunt N5].
- Define `stale()` as `signal.aborted || epoch[tabId] !== myEpoch`. After every `await` in `voiceTurn`, `runTurn`, `notFound`, `speakReply`, `st.send` and `getPackFor`, run `if (stale()) throw new DOMException('cancelled', 'AbortError')` [hunt A3].
- `speakReply`, `st.send`, `getPackFor` and `fetchLinked` (`sources.js:84-97`) rethrow an `AbortError`. For an abort they never cache, never fall back to MP3, never call `chrome.tts.speak`, and never return `[]` or `null` [hunt A3].
- `guarded` (`background.js:132`) shows nothing when `stale()` is true, whatever the error name. A turn aborted by the user is not an error [hunt A3, original D1].
- Every message the turn sends (`tt:say`, `tt:point`, `tt:status`, `sayWord`, speech feed) first checks that the turn's epoch is current. It sends nothing if the turn is stale.
- DROPPED by owner decision, 2026-12-07 [hunt B3]: no `epoch` on worker-to-page UI messages, and no page-side drop. A service-worker restart resets the in-memory epoch, so the page would drop new answers. The worker already checks staleness before every send (the bullet above). B3 only covered a millisecond race.
- Cancel scope is global for audio. Any cancel stops all Tuntun audio. On tab close, the worker deletes `guide` only if `s.tabId` is that tab. It always deletes `cards[tabId]` [hunt B4]. The `tabs.onRemoved` handler is `background.js:23`.

### D2. What cancels

| Trigger | Reason | Clears UI | Ends flow | Drops card |
|---|---|---|---|---|
| Esc, in any state (listening, thinking, answering, speaking) | `esc` | Yes | No | No |
| A second Esc whose keydown is 2000 ms or less after the previous Esc keydown (page clock) | `abandon` | Yes | Yes | No |
| Alt+T, typed question, menu option, or explain, while a turn runs | `newask` | Yes, then the new turn starts | No | No |
| Click on any `a[href]`, `button`, `[role=button]`, `[role=link]` or `input[type=submit]` in the top frame, while Tuntun speaks or thinks | `click` | Yes | No | No |
| `pagehide` in the top frame (navigation, reload, close) | `navigate` | Page is going away | No | No |
| Tab closed (`tabs.onRemoved`, `background.js:23`) | `tabclose` | n/a | Only if `s.tabId` is that tab | Yes, `cards[tabId]` always |

- Esc rules [hunt A11]:
  - `ask.js` owns Esc in the top frame. The Esc branch in `content.js:922` only clears the page in the top frame.
  - Every Esc sends `tt:cancel { reason: 'esc', keyAt }`. The second Esc within 2000 ms sends `abandon` instead.
  - Esc inside a page field (`ask.js:198-204` editable guard) sends `esc` only. It does not call `preventDefault`, and it never starts or completes an abandon.
  - After Esc, the page sets `C.state = 'idle'` and hides the thinking pill.
- Abandon ends the flow and keeps the checklist card. Only the chip ✕ drops the card (Phase 2, D4). This is an owner call.
- Click cancel [hunt B12]: on every click in the top frame on `a[href]`, `button`, `[role=button]`, `[role=link]` or `input[type=submit]`, where `e.target` is not the overlay host, the page sends `tt:cancel { reason: 'click', keyAt }`. The worker's `cancelTurn` is a cheap no-op when nothing runs or plays. It never touches an open recording.
- Speed: on Esc and click, the page clears its bubble, marks and buddy synchronously (`clearAnswer`, `content.js:763`). Then it sends `tt:cancel`. It does not wait for a reply. The worker stops audio as its first action, before any `await`.
- Target: audio is silent and the overlay is clear within 150 ms of the key or click.
- The stop button while recording keeps today's behaviour, which is to stop and send (map §2.3).
- Esc keeps the checklist card, as today (`card.test.mjs:69-71`).

### D3. No automatic turn on reload; auto only after following Tuntun

- Content script: on a click or Enter on the element Tuntun pointed at (`content.js:929-935`), send `tt:followed { href }` before the page unloads. Use `sendMessage` without awaiting.
- Worker: store `s.expectNav = { at: Date.now(), ttl, href, fromUrl, tabId }` in the guide session. Set `ttl` to 30000 for a followed link. Set it to 600000 for a followed link to a host outside `HOSTS` [hunt A12]. The auth-pause value is in Phase 2, D6.
- `onReady(tabId, doc, url)`, where `url` is `sender.url` [hunt A12]. It runs an auto turn only if all of these hold:
  - the flow is active: `s.done` is not set, and `s.step` is set in Phase 1 (`background.js:458`). Phase 2, D4 replaces this test with `s.flow`,
  - `s.expectNav` is set, `s.expectNav.tabId === tabId`, and `Date.now() - s.expectNav.at` is less than `ttl`,
  - and the new top-frame URL differs from `s.expectNav.fromUrl`. Remove the query and the hash before comparing. The hash rule for `#/` routes is in Phase 2 (D3 additions).

  It then clears `s.expectNav`. Keep the existing `lastDoc` check. `AUTO_CAP` stays 5 [hunt A12].
- A reload, Back, or a link the user found without Tuntun does not start a turn. The flow stays in the session.
- SPA route changes (`content.js:982-993`) follow the same rule.
- Remove the `newpage` status word from reloads. It shows only when an auto turn really runs.
- Backup cancel [hunt B2]:
  - When a top-frame `tt:ready` arrives with a new `doc`, the worker calls `cancelTurn(tabId, 'navigate', null)` before the auto-turn check, only if the tab owns a running turn or the audio (the rule in the next bullet).
  - On `tabs.onUpdated` with `status === 'loading'`, the worker calls `cancelTurn(tabId, 'navigate', null)` only when the loading tab owns a running turn (`running`) or the playing audio (`audioTab`, the tab whose reply was last sent to the speaker). Another tab loading leaves Tuntun's voice alone [owner call, 2026-12-07]. The same check guards the `tt:ready` cancel above. This needs no new permission.
  - On `pageshow` with `event.persisted`, the page clears its answer and sends `tt:ready`. Phase 2 (D4) also sends `tt:flow-load`.
- Test update: the AUTO_CAP and dedupe tests (`guide.test.mjs:164-172`) set `s.expectNav` and pass a new URL before each `self.tt.onReady` call [hunt A12].

### Tests (Playwright, mock provider)

New file `tests/cutoff.test.mjs`. Add it to `npm test` in `package.json`.

Mock and hook rules:
- Mock speech length: add `mockTtsMs` (default 250), passed to `wavBlob(ms)` (`llm.js`, end of file). T2, T3 and T5 set it to 6000 [hunt A5].
- Offscreen answers `tt:audio-state` always, with `{ playing, streams, stoppedAt }` only. Booleans and a timestamp, nothing private. Tests read it through `self.tt.audioState()` in the worker, like the existing `self.tt` hooks [hunt A4].
- Mock `chat`, `pack`, `transcribe` and `speech` take `signal`. While waiting, they reject with `AbortError` when the signal aborts, and they append `{ aborted: true }` to `mockChatLog` [hunt C5].

Timing method [hunt C1]:
- The page stamps `keyAt = Date.now()` in the Esc or click handler.
- Offscreen stamps `stoppedAt = Date.now()` in `stopPlay`.
- The page stamps `clearedAt = Date.now()` in a `requestAnimationFrame` after `clearAnswer`.
- Pass when `stoppedAt - keyAt <= 150` and `clearedAt - keyAt <= 150`. All three use the same machine clock.

| # | Case | Pass when |
|---|---|---|
| T1 | Esc while thinking (mock chat delayed 3 s) | Within 150 ms the overlay is clear. The chat fetch's signal is aborted (logged in `mockChatLog`). No `tt:say` arrives later. |
| T2 | Esc while speaking (`mockTtsMs` 6000) | `playing` is false within 150 ms, and the bubble and marks are gone |
| T3 | Typed question while the previous reply is still streaming (`mockTtsMs` 6000) | The first turn's audio stops. Only the second reply is shown. The mock chat log shows the first request aborted. |
| T4 | Reload mid-reply, with a flow active | No auto turn (`mockChatLog` count is unchanged after `tt:ready`), no audio, and the flow stays in the session (the flow is still active: `s.step` set in Phase 1, `s.flow` from Phase 2). Phase 2 adds the chip restore check. |
| T5 | Click the pointed link, which navigates to a second fixture page (`mockTtsMs` 6000) | Audio stops before unload. One auto turn runs on the new page. |
| T6 | Navigate to a page by a link Tuntun did not point at | No auto turn |
| T11 | Tab closed mid-turn [hunt C4] | The mock chat's signal is aborted after the tab closes. `guide` is removed only if `s.tabId` was that tab. `cards[tabId]` is gone. |
| T13 | Esc during streamed speech, using the streaming mock ILMU from `stream.test.mjs` [hunt C2] | `streams === 0` within 150 ms, and the stream fetch was aborted |
| T14 | SPA route change after a followed click [hunt C3] | One auto turn runs. With no follow, none runs. |
| T15 | `s.expectNav` older than its TTL (30 s for a followed link) [hunt C3] | No turn runs |
| T19 | Two Esc presses within 2000 ms. Then two Esc presses 2.5 s apart. [hunt C3] | The first pair sets `s.done` and keeps the card. The second pair leaves the flow unchanged. |
| T20 | Alt+T (voice) and a menu option, each pressed while thinking [hunt C3] | Each aborts the first turn. Only the new turn's reply is shown. |
| T25 | Cancel during `fetchLinked` [hunt C3] | Nothing is spoken, and `chrome.tts` is not called |
| T44 | Esc while focus is in a page text field during speech [hunt A11] | Audio stops (`stoppedAt - keyAt` ≤ 150). The field keeps its text, the Esc is not `preventDefault`ed, and a second Esc there does not abandon the flow. |
| T45 | The pagehide message is lost (test hook drops it), then the tab starts loading the next page [hunt B2] | `tabs.onUpdated` `loading` runs `cancelTurn(tabId, 'navigate')` only because this tab owns the running turn or the audio (see T48): `stoppedAt` is set, and no `tt:point` from the old turn reaches the new page |
| T46 | Back to a bfcache-restored page (`pageshow` with `persisted`) [hunt B2] | The page clears its old answer and sends `tt:flow-load` and `tt:ready`. No stale bubble is shown, and no auto turn runs unless `expectNav` is set. |
| T47 | Followed link to a host outside `HOSTS`, coming back after 5 min [hunt A12] | `expectNav.ttl` is 600000, and one auto turn runs. The same return after 11 min runs none. |
| T48 | Another tab loads while Tuntun speaks in tab A [owner call, 2026-12-07] | Tab A's reply is still playing (`audioState` `playing` is true) after tab B starts and finishes loading, and no `cancelLog` entry for tab A is written in that time (`tabId` is A) |

Update existing tests: change the asserts in `guide.test.mjs` that break under D3 (reload or SPA auto turns without a follow) and the AUTO_CAP and dedupe asserts (`guide.test.mjs:164-172`). Change each assert to the new rule. Do not delete a test.

### Done means (Phase 1)

1. `npm test` in `tuntun/` passes fully, including T1-T6, T11, T13-T15, T19, T20, T25, T45 and T48. Paste the summary line of each suite.
2. Real-conditions replay on the live LHDN page (`https://www.hasil.gov.my/en/individu/lapor-pendapatan/`), with the extension loaded, the deployed proxy, and the access code from `video/.env` read into environment variables and never printed:
   - ask the beat-2 question, press Esc during speech,
   - ask again, click the MyTax link during speech,
   - reload MyTax.

   Use a fresh browser profile and a headed browser: Playwright Chromium from `tests/_harness/launch.mjs`, or Chrome with the unpacked extension loaded by hand [hunt D1]. Capture only that browser window: `ffmpeg -f gdigrab -i "title=<window title>"` into `tuntun/qa/cutoff-replay.mp4`. The video has no audio unless the owner names a loopback device. In that case add `-f dshow`. Otherwise the report says "video without audio" [hunt D1]. Enter no IC number and no other personal data.
   Take the times from the `[tt-cancel]` lines in the worker console, not from the video. Report key to silence and click to silence, in ms, from `keyAt` and `stoppedAt`. Also confirm the reload logged a `navigate` cancel, with no auto turn and no audio.
3. `tuntun/qa/*.mp4` is in `.gitignore`, and the video is not committed [hunt D1].
4. `manifest.json` version is 0.1.2 (`tuntun/extension/manifest.json`). Add a `CHANGELOG.md` or `README.md` note of the behaviour changes. 0.1.1 is skipped on purpose [hunt N2].
5. Report every decision the worker could not follow, and why.

---

## Phase 2: Step flow (after Phase 1 is merged)

One worker does this whole phase. It assumes Phase 1 is merged. Phase 2 assumes Phase 1's cancelTurn, epoch and expectNav exist. They are `cancelTurn(tabId, reason, keyAt)` (`background.js`), `epoch[tabId]` (in memory), and `s.expectNav = { at, ttl, href, fromUrl, tabId }`. The epoch is the cancel epoch only. B3 (a message epoch) is dropped, so Phase 2 needs no message epoch.

### Files touched

- `tuntun/extension/content.js`, `background.js`, `llm.js`, `i18n.js`, `overlay.js` (chip markup and CSS), `bubble.js` (layout blocker)
- `tuntun/tests/stepflow.test.mjs` (new, added to `npm test`). `tuntun/tests/guide.test.mjs`, `menu.test.mjs`, `answer.test.mjs` or `grounded.test.mjs` (change the asserts named below). `tuntun/tests/screens.mjs` (S27-S29). `tuntun/eval/results/iter3-cutoff.md` (new).
- Read only: `video/.env`, `video/BRAND.md`.
- Do not edit `ux-spec.md`.

### D4. Flow chip at the left edge; no Next button

REMOVED by owner 2026-12-07. The chip's markup, CSS, ✕, the `tt:flow` and `tt:flow-load` messages, the `dismiss` cancel reason, the chip-only strings (`authWait`, `stopGuiding`), the chip as a bubble blocker, and screen S27 are gone. The sign-in pause shows nothing. The flow state stays: `s.flow`, `s.misses`, `s.expectNav`, `s.chip` (the step prompt reads its label), step advance on use, the auto turn after a followed navigation, the sign-in pause, and double-Esc abandon. The text below is the original design, kept for history.

- Trigger [owner decision, 2026-12-07]: a flow starts on any reply whose POINT resolves to an interactive element: a link, button, input, select, textarea, checkbox, radio, or an interactive role from D7. The reply does not need `[STEP]`. Live LHDN replies carried no `[STEP]` (Phase 1 replay). A reply whose POINT is text, or that has no POINT, does not start a flow.
- State: `s.flow` is true while a flow runs. `s.step` keeps its meaning, the `[STEP:n/total:text]` of the last reply, or null. It no longer decides whether a flow exists. `s.misses` counts replies in a row whose POINT does not resolve to an interactive element, automatic and step-done replies included. An interactive pointer resets it to 0. At 2, the flow ends: `s.done` is set and `tt:flow { active: false }` is sent. The flow also ends on `[DONE]` (`background.js:560`), on the chip ✕, and on double-Esc abandon (D2).
- Name: the "flow chip", class `.flow` [hunt A9]. The pill name is reserved for the thinking pill (S07) and the shrunk card (S13).
- Position: `left: 0`, with `top: calc(50% + var(--tt-dock-h) / 2 + 8px)`. Max width 360 px. Right corners radius 14. `pointer-events: auto` [hunt A9].
- `bubble.layout` treats the chip as a hard blocker. While the marks box intersects it, the chip is hidden. It shows when the Side button setting is off too [hunt A9].
- Style: ink background, cream Poppins Medium 16 px (`video/BRAND.md` tokens).
- Text, in two forms. The step text is cut to 28 characters plus an ellipsis when longer. Then the ✕ button (below).
  - With `[STEP:n/total:text]`: "Step {n} of {total} · {step text}". Malay: "Langkah {n} daripada {total} · {step text}" (the existing `stepOf` string) [hunt B14].
  - With no step number: the D7 label for the pointed element, then the target's accessible name, cut to 28 characters. For example "Click this · MyTax". Malay: "Klik sini · MyTax".
  - The "Guiding you" case is removed [hunt N1, owner call].
- ✕: a 44 px `button` that Tab reaches, with a 3 px focus ring. Its aria-label is "Stop guiding" / "Berhenti bimbing". The chip is not `aria-live`; only the bubble announces [hunt N6].
- ✕ calls `cancelTurn(tabId, 'dismiss', null)`. It sets `s.done = true`, clears `s.expectNav`, and removes the chip and the card. The reason `dismiss` is new. The card is dropped only here [owner call, hunt A11].
- When `s.expectNav` expires, the chip goes back to its normal text [hunt N7].
- The chip survives navigation [hunt A10]:
  - On ready, the top frame sends `tt:flow-load`. The worker answers `{ active, n, total, text, paused }`. `n` and `total` are null when the reply had no `[STEP]`, and `text` is the chip text. This follows the card restore pattern (`tt:card-load`, `content.js:392`).
  - After every `setS` that changes `flow`, `step`, `done` or `paused`, the worker pushes `tt:flow { active, n, total, text, paused }` to `s.tabId`.
  - The pause is stored as `s.paused = 'auth'`. The next turn that is not paused clears it.
- The chip shows only in `s.tabId` [hunt B4].
- Remove the Next button from the bubble (`content.js:563-566`, the `tt:next-section` button only). Remove the ArrowRight branch for `tt:next-section` and the `tt:next-section` handler (`background.js:644-647`). Keep the submenu advance button and its ArrowRight key. They do not call the model [hunt A7]. Keep the radial menu "What's next?" option. It is an explicit question.
- Malay strings go in `i18n.js` next to the English ones.

### D5. Steps move on when the user does them (no model call to detect it)

- The page keeps `stepTarget`: the elements (entry plus `more`) of the last interactive element pointer (D4). It does not depend on marks or `answer`. It survives the marks timeout (`MARKS_MS`, `content.js:376`), Esc, and `clearAnswer` (`content.js:763-771`, which sets `target = null`). The next interactive element pointer replaces it. It is cleared when the flow ends. A click on any of those elements counts [hunt A6].
- Watch with document-level capture listeners for `click`, `change` and `keydown` (Enter), matched by `composedPath()`. The page does not use listeners on the marked elements, because a page can re-render them [hunt B8].
- If the step target is disconnected, re-find it once by tag and accessible name. If it is not found, stop watching. The chip stays, and the user can ask [hunt B8].
- Done rules:

| Target kind | Done when | Then |
|---|---|---|
| Link | Clicked | Navigation leads to an auto turn (D3). If no `pagehide` follows within 1.5 s, it counts as a button row below. |
| Button, `[role=button]`, `input[type=submit]`, or a submit inside a form | Clicked, then no navigation within 1.5 s | Send `tt:step-done`. The worker runs mode `next`. |
| `select` | `change` | `tt:step-done` at once [hunt B9] |
| Text input or textarea | `change` with `value.length > 0` (at blur), sent at once. Enter waits 1.5 s, then sends. | `tt:step-done` [hunt B9] |
| Checkbox or radio | `change` | `tt:step-done` at once [hunt B9] |
| `[role=combobox]` or `[role=listbox]` (custom dropdown) | Click on an `[role=option]` inside the element, or listed in its `aria-controls` | `tt:step-done` at once [hunt B8] |

- Read only `value.length > 0`, locally. Send nothing about the value [hunt N3, original D5].
- A form submit that navigates is handled by D3. A click on any `button`, `[role=button]` or `input[type=submit]` in the top frame, and any `submit` event, sets `s.expectNav` with `ttl` 30000 while the flow is active. Links count only when they are the step target [hunt A13].
- The page cancels a pending step-done if `location.href` changes [hunt B9].
- `tt:step-done` runs a turn whose prompt names the finished step. `{step}` is the `[STEP]` text when there is one, otherwise the D7 label and the target's name (for example "Click this · MyTax"). English: "I just did this step: {step}. Look at the page now. If it shows an error, tell me how to fix it. Otherwise, what is the next action on this page?" Malay: "Saya baru buat langkah ini: {step}. Lihat halaman sekarang. Jika ada ralat, beritahu cara membetulkannya. Jika tiada, apakah tindakan seterusnya di halaman ini?" This replaces `nextPrompt` (`i18n.js:29`). It uses `replyLang` [hunt B9, B13].
- A `tt:step-done` that arrives while a turn runs is a `newask` [hunt B9].
- Debounce: one `step-done` per step.

### D3 additions (Phase 2)

- Followed click on a link with `target=_blank`, a modifier key, or `auxclick`: the page sends `tt:followed { href, newTab: true }`, and no step-done. The next top-frame `tt:ready` from any tab, within the TTL, whose URL starts with `expectNav.href` (query and hash removed) becomes `s.tabId`, and it runs the auto turn [hunt B6].
- Hash routes [hunt B7]: when comparing URLs in `onReady`, remove the hash only when it does not start with `#/` or `#!`. Otherwise keep it. This is the Phase 2 change to the Phase 1 comparison in D3.
- Subframes [hunt B5]: the worker accepts `tt:followed`, `tt:step-done` and `tt:cancel` from any frame of the tab whose host is in `onHost`. A subframe's `content.js` sends `tt:cancel { reason: 'esc', keyAt }` on Esc. In the top frame, `ask.js` sends it (D2), and `content.js` sends nothing. Only a top-frame `pagehide` cancels for navigation.

### D6. Sign-in pause

- When `map.authGate` is set (`background.js:380-386`, `hasAuthGate` `content.js:276-284`), show no bubble and no speech. The pause applies only to `auto` and step-done turns. Typed, voice, menu and explain turns on an auth page call the model as today [hunt A14].
- The chip text becomes "Waiting for you to sign in" ("Menunggu anda log masuk"). The chip has the ✕ and no Next button [owner call].
- When the pause starts, set `s.expectNav` with `ttl` 600000. The next top-frame navigation to a page with no auth gate resumes with an auto turn. Store `s.paused = 'auth'` [original D3, hunt A10].
- When `s.expectNav` expires while paused, the chip goes back to its normal text [hunt N7].
- This replaces the `authPause` bubble text "Complete sign-in, then press Next" (`i18n.js:155`). Delete that string if nothing else reads it.

### D7. Pointer bubble: bracket plus a fixed label, no source line

- The label comes from the first element of the pointer [hunt A17]. The label uses the UI `lang`:
  - `a`, `[role=link]`, `button`, `[role=button|tab|menuitem]`, `summary`, `input[type=submit|button]`: "Click this" / "Klik sini".
  - Text `input`, `textarea`, `[role=textbox|searchbox]`: "Type here" / "Taip di sini".
  - `select`, `[role=combobox|listbox]`: "Choose here" / "Pilih di sini".
  - Checkbox, radio, `[role=checkbox|radio|switch]`: "Tick this" / "Tanda ini".
  - Anything else: "Look here" / "Lihat sini".
  - `notFound`'s help link keeps its own text.
- An element pointer from `runTurn` always shows the label bubble beside the marks, whatever the view tag. A card, if any, still shows [hunt A16].
- Do not render the source line on element pointers. Pass `src: null` for them at `background.js:462` [original D7].
- An element-pointer reply that has a fact is different. A card is built only when SHOW carries a fact: an amount, date, duration, percentage, or document list, or more than one SHOW line. The worker then shows the fact as a card with its `src`, and the bubble still shows the label [hunt B1]. Owner decision 2026-12-07: a step alone makes no card. The flow chip carries the step (T51).
- Facts keep their source line. These are text-line pointers, cards, and replies with no pointer (map §5.2-5.4). The grounding gate (`groundCheck`) is unchanged.
- Fade: remove `canNext` from `present`. Step bubbles fade 4 s after audio `ended`, like any reply. The chip carries the step. Rewrite `guide.test.mjs:196-201` to assert the chip is still showing after 4.3 s [hunt A15].
- The spoken reply still says the one-sentence step (D8). Captions-only mode shows the label.

### D8. One sentence per guide step

- In `systemPrompt` (`llm.js:86`, `:98`), the rule for replies that carry a POINT tag at an element is: speak exactly one sentence of 15 words or fewer, and do not restate the step in other words. Fact replies keep "1-2 short sentences" [original D8].
- In `systemPrompt`, change the sign-in sentence at `llm.js:90` to: tell the user to complete sign-in themselves; Tuntun continues by itself [hunt A8].
- Rewrite every example that points at an element (`llm.js:41-78`) so its spoken part is one sentence of 15 words or fewer, in `en` and `ms` [hunt A8].
- Code guard: add `oneSentence(speak)` next to `firstSentence` (`llm.js:250-256`), and use it for this guard. Leave `firstSentence` as it is. `oneSentence` does not split after `No.`, `Dr.`, `Sdn.`, `Bhd.`, `e.g.` or `i.e.`. It returns the whole text when it finds no split [hunt B10].
- When a reply points at an element, keep only the first sentence of the spoken text. `st.finish` sends nothing after it, and captions show only that sentence [hunt B10].
- Check the live eval does not regress (Done means, item 3).

### Tests (Playwright, mock provider)

New file `tests/stepflow.test.mjs`. Add it to `npm test`. It uses the Phase 1 mock hooks.

| # | Case | Pass when |
|---|---|---|
| T4 | Phase 1 T4, plus the chip restore check | The chip is restored from `tt:flow-load` after reload |
| T7 | `change` on the pointed select | Exactly one `step-done` turn. The prompt contains the step text and no field value. |
| T8 | Auth fixture page (password input) after following | No bubble and no speech. The chip shows "Waiting for you to sign in". Navigating to a non-auth page runs one auto turn. |
| T9 | Chip ✕ | The flow ends (`s.done`). Further navigation runs no turn. The chip and the card are removed. |
| T10 | Element pointer bubble | Label is "Click this", with no source line. A fact reply still has a source line. An element-pointer reply with a fact shows a card with its source. |
| T12 | Element-pointer reply with a 3-sentence mock text | The spoken text and the speech request contain only the first sentence. Add a case whose first sentence contains "No. Pengenalan": the spoken text keeps it whole [hunt B10]. |
| T16 | Button click with no navigation [hunt C3] | One `step-done`, sent after 1.5 s |
| T17 | Text input `change`, and Enter in a text input [hunt C3] | One `step-done` each. No field value in `mockChatLog`. |
| T18 | Checkbox `change` [hunt C3] | One `step-done` |
| T21 | `lang=ms` [hunt C3] | The Malay chip, label and ✕ aria-label are shown |
| T23 | Click on the pointed element 25 s after the reply (marks already cleared) [hunt C3] | It still counts as followed |
| T24 | Hantar (not pointed) after a pointed select, then navigation [hunt C3] | One auto turn runs |
| T26 | Esc keeps the step target [hunt A6]. T23 covers the 20 s marks timeout; this row covers Esc. | After Esc, a click on the step button, with no navigation, sends exactly one `step-done`, 1.5 s after the click. `stepTarget` still holds the button after Esc. |
| T27 | Flow chip placement and blocking [hunt A9] | With a flow active and the dock shown, the chip has `left` 0 and its top is at or below the dock's bottom edge. While the marks box intersects the chip rect, the chip is hidden (`display: none`). A bubble placed by `bubble.layout` never intersects the chip rect. |
| T28 | Typed question on an auth page, and an auto turn there [hunt A14] | With a flow active, a typed "I forgot my password" on the password fixture makes `mockChatLog` grow by 1 and shows a reply bubble. Then a new top-frame `tt:ready` with a new doc on that page, with `expectNav` set: `mockChatLog` does not grow. |
| T29 | Step bubble fade, with the chip kept [hunt A15] | After the step's audio `ended`, the bubble is still shown at 3.5 s and hidden by 4.3 s. The flow chip is visible at 4.3 s and at 10 s. |
| T30 | Element pointer with `[VIEW:card]` [hunt A16] | The "Click this" label bubble is visible, and its rect does not intersect the marks rect. The card is visible too. |
| T31 | Label for a link or button pointer [hunt A17] | The pointer is an `a` or `button`. The label is "Click this" with lang en and "Klik sini" with lang ms. |
| T32 | Label for a text input pointer [hunt A17] | The pointer is a text `input`. The label is "Type here" with lang en and "Taip di sini" with lang ms. |
| T33 | Label for a select or combobox pointer [hunt A17] | The pointer is a `select` or `[role=combobox]`. The label is "Choose here" with lang en and "Pilih di sini" with lang ms. |
| T34 | Label for a checkbox pointer [hunt A17] | The pointer is an `input[type=checkbox]`. The label is "Tick this" with lang en and "Tanda ini" with lang ms. |
| T35 | Label for any other pointer [hunt A17] | The pointer is a plain `h2`. The label is "Look here" with lang en and "Lihat sini" with lang ms. |
| T36 | Element-pointer reply with a fact [hunt B1] | The reply's SHOW line is "Fee is RM 10" with a POINT tag. A card shows "RM 10" with a source line. The bubble shows "Click this". |
| T37 | Step-done from a subframe [hunt B5] | The step button sits in a same-host iframe that is in `onHost`. Clicking it sends one `step-done`, and `mockChatLog` grows by 1. |
| T38 | Link with `target=_blank` [hunt B6] | The pointed link opens a new tab. No `step-done` is sent within 1.5 s of the click. The new tab's top-frame `tt:ready` within the TTL makes `s.tabId` the new tab's id, and exactly one auto turn runs. |
| T39 | Hash route change counts as navigation [hunt B7] | After a followed click, a change from `/#/a` to `/#/b` runs one auto turn. A change from `/page` to `/page#section` runs none. |
| T40 | Custom combobox option counts as done [hunt B8] | On a pointed `[role=combobox]` with `[role=option]` children, a click on an option sends one `step-done` within 300 ms. |
| T41 | Re-rendered step target is re-found once [hunt B8] | The step button is replaced by a new node with the same tag and name. Clicking the new node re-finds the target exactly once and sends one `step-done` after 1.5 s. |
| T42 | Enter in a text input, then navigation at once [hunt B9] | Pressing Enter in a text input, which submits a form that navigates within 1.5 s, sends no `step-done`. One auto turn runs on the new page. |
| T43 | Malay UI with English replies (lang ms, replyLang en) [hunt B13, B14] | The chip frame reads "Langkah 1 daripada 3", the step text is in English, and the ✕ aria-label is "Berhenti bimbing". |
| T49 | Element pointer with no `[STEP]` starts a flow [D4 trigger] | A reply whose POINT resolves to the MyTax link (`a`, name "MyTax") has no `[STEP]` tag. The flow starts (`s.flow` is true), and the chip reads "Click this · MyTax" with a ✕. The bubble shows the label. |
| T50 | Two replies in a row with no interactive pointer end the flow [D4 state] | After a pointed reply starts the flow, one reply with no POINT keeps it (`s.done` not set, chip still shown). A second such reply sets `s.done`, sends `tt:flow { active: false }`, and removes the chip. The card stays. |
| T51 | Element pointer with a step and a one-line SHOW makes no card [B1, owner 2026-12-07] | A reply with `[STEP:1/2:Buka MyTax]`, a POINT tag and one SHOW line "Klik ini" shows the "Click this" bubble, no card, and the chip "Step 1 of 2 · Buka MyTax". |

Covered by existing rows, so no new row: A13 by T24, B10 by T12 (its "No. Pengenalan" case and its drop of the second sentence), and A6's marks timeout by T23.

Update existing tests (change each assert to the new rule; do not delete a test):
- `guide.test.mjs:158-209`: Next, auth pause, SPA Next.
- Any existing test that expects no chip or no `step-done` for a reply with no `[STEP]`: change it to the D4 trigger rule.
- `guide.test.mjs:196-201`: fade (see D7).
- `menu.test.mjs:66-72`, if affected.
- `answer.test.mjs` or `grounded.test.mjs`: source-line asserts on element pointers.

### Done means (Phase 2)

1. `npm test` in `tuntun/` passes fully, including T4, T7-T10, T12, T16-T18, T21, T23, T24, T26-T43, T49 and T50 and every updated test. Paste the summary line of each suite.
2. `node eval/score-grounded.mjs --dry` passes.
3. Live eval, before and after the prompt change:
   - Write `tuntun/proxy/.dev.vars` from `ILMU_API_KEY` in `video/.env`. Never commit it, and never print the key or the access code.
   - Run `node eval/score-grounded.mjs --live --model ilmu-glm-5.3-flash --lang both` once before editing `systemPrompt`, and once after.
   - Pass: correct pointing is at least 15/18, with 0 unsupported claims.
   - Write both runs to `eval/results/iter3-cutoff.md`. Include `speakTooLong` and the number of element-pointer replies with more than one spoken sentence [hunt D2].
   - The scorer imports only `llm.js`. It does not measure the D8 code guard or the D7 labels. Say so in the report [hunt D2].
   - If `ILMU_API_KEY` is missing from `video/.env`, stop and report.
4. Screens: add states S27 `flow-chip`, S28 `auth-wait` and S29 `label-pointer` to `tuntun/tests/screens.mjs`, in EN and MS, and render them [hunt D3].
5. Do not edit `ux-spec.md`. After this build, a separate reviewer updates `ux-spec.md` (S10, S15 and S27-S29) and signs off from those PNGs before release [hunt D3, owner call].
6. Report every decision the worker could not follow, and why.

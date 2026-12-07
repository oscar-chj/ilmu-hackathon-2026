# Hunt: missing assumptions in `fix-plan-cut-off.md`

Reviewer: tuntun-ux (hunt partner). Read: the plan, `fix-map.md`, `extension/{background,content,ask,bubble,offscreen,llm,i18n,overlay,sources}.js`, `manifest.json`, `tests/guide.test.mjs`, `package.json`, `eval/score-grounded.mjs`, `ux-spec.md`, `video/BRAND.md`, the bug clip transcript and sheets 02-03. Nothing was run. Line numbers marked `~` are counted by function position, not exact.

Each finding gives what is missing, the evidence, and the sentence to add to the plan. Severity: **BLOCKER** (the worker must guess or the plan contradicts the code), **SHOULD**, **NIT**.

---

## A. Places where the worker must guess, or the plan contradicts the code

### A1. BLOCKER: `tt:clear` in cancelTurn wipes the new ask
- Missing: D1 step 5 sends `tt:clear` for `esc`, `click` and `newask`. For `newask`, the page has already drawn the thinking pill or type bar. `tt:clear` then runs `clearAnswer()`, and `clearAnswer()` calls `bub.hide()`, which removes it.
- Evidence: `content.js:972` (`tt:clear` → `clearAnswer`), `content.js:763-771` (`bub.hide()` unless `keepBubble`), `ask.js:186-191` (thinking shown before `tt:ask-text` is sent).
- Add: "cancelTurn never sends `tt:clear`. The page clears itself before it sends `tt:cancel` (D2 Speed). Abandon sends `tt:flow { active: false }` to `s.tabId` instead."

### A2. BLOCKER: "stop audio before any await" is impossible through `toOff`
- Missing: `toOff` first awaits `ensureOffscreen()`, which awaits `runtime.getContexts` and creates an offscreen document if none exists. A cancel would create a document just to stop it.
- Evidence: `background.js` `toOff` / `ensureOffscreen` (~:228-247); `offscreen.js:109` `stopPlay` already calls `speakStop()`.
- Add: "cancelTurn first runs, synchronously: `chrome.runtime.sendMessage({ target: 'offscreen', type: 'stopPlay' }).catch(() => {})` and `chrome.tts.stop()`. It does not call `toOff` or `ensureOffscreen`. `stopPlay` covers both the MP3 element and the stream, so a separate `speak-stop` is not sent."

### A3. BLOCKER: aborts are swallowed and become fallback speech, a not-found reply, or a bad cache entry
- Missing: D1 adds signals, but existing catch blocks turn an abort into another action:
  - `speakReply` catches any error and calls `chrome.tts.speak(text)`, so the reply is spoken after the cancel.
  - `st.send` catches the error, sets `failed`, and `finish` then falls back to MP3.
  - `getPackFor` catches the error, then caches `pk: null` for 60 s.
  - `fetchLinked` catches every error and returns `[]`, so the turn runs `notFound`, which speaks.
- Evidence: `background.js:157-168` (speakReply), `~:192-199` (st.send), `:207-215` (finish), `:301-325` (getPackFor cache write), `sources.js:84-97` (fetchLinked `catch { return null; }`).
- Add: "Add `stale()` = `signal.aborted || epoch[tabId] !== myEpoch`. After every `await` in `voiceTurn`, `runTurn`, `notFound`, `speakReply`, `st.send` and `getPackFor`, run `if (stale()) throw new DOMException('cancelled', 'AbortError')`. `speakReply`, `st.send`, `getPackFor` and `fetchLinked` rethrow an `AbortError`. For an abort they never cache, never fall back, and never call `chrome.tts.speak`. `guarded` shows nothing when `stale()` is true, whatever the error name. Call `ctrl.abort()` with no argument."

### A4. BLOCKER: the offscreen document cannot read `ttTest`
- Missing: the test hook `tt:audio-state` is "answered when `ttTest` is set". The offscreen document has only `chrome.runtime`, so it cannot read `chrome.storage.local`.
- Evidence: `offscreen.js:2` comment; https://developer.chrome.com/docs/extensions/reference/api/offscreen.
- Add: "Offscreen answers `audio-state` always, with `{ playing, streams, stoppedAt }` only (booleans and a timestamp, nothing private). Tests read it through `self.tt.audioState()` in the worker, like the existing `self.tt` hooks."

### A5. BLOCKER: mock speech is 250 ms, and the plan gives no way to make it 5 s
- Evidence: `llm.js` `wavBlob(ms = 250)` (end of file). `speech()` in the mock calls `wavBlob()` with no length.
- Add: "Add the mock setting `mockTtsMs` (default 250), passed to `wavBlob(ms)`. T2, T3 and T5 set it to 6000."

### A6. BLOCKER: the step watcher dies after 20 s or after Esc
- Missing: D3 and D5 reuse the click and focus listeners. Those listeners return early unless `marksShown`, and marks clear after 20 s, on Esc, and on focus. `clearAnswer` also sets `target = null`. So a user who clicks the link 25 s later, or after pressing Esc, is not followed. Seniors often wait for the whole voice before acting.
- Evidence: `content.js:929-935` (`if (!marksShown ...) return`), `:376` (`MARKS_MS = 20000`), `:763-771` (`target = null`).
- Add: "The page keeps `stepTarget` = the elements (entry plus `more`) of the last `tt:point` whose message has a `step`. It does not depend on marks or `answer`. It survives the marks timeout, Esc and `clearAnswer`. The next element `tt:point` with a step replaces it, and it is cleared when the flow ends. A click on any of those elements counts."

### A7. BLOCKER: "Remove the Next button" has two readings
- Missing: the bubble's button code and the `submenuNext` label also drive the submenu advance (`advanceSubmenu`, no model call). ArrowRight serves both too.
- Evidence: `content.js:563-566` (`buttons`: submenu watch first, then canNext), `content.js:924-926`.
- Add: "Keep the submenu advance button and its ArrowRight key. Remove only the `tt:next-section` button, its ArrowRight branch, and the worker handler."

### A8. BLOCKER: the prompt still tells users to "press Next", and the examples still use 2 spoken sentences
- Evidence: `llm.js:90` ("tell the user ... to complete sign-in and press Next"). In the examples at `llm.js:41-78`, the element pointers speak 2 sentences ("It takes you to the sign-in page, where you will need…", "This box is for your monthly income. Take your time.").
- Add: "In `systemPrompt`, change the sign-in sentence to 'tell the user to complete sign-in themselves; Tuntun continues by itself'. Rewrite every example that points at an element so its spoken part is one sentence of 15 words or fewer, in `en` and `ms`."

### A9. BLOCKER: "pill" is already two other things, and its position is undefined
- Missing: `.pill` is the thinking pill (`overlay.js` S07) and "pill" is also the shrunk card (S13). "Next to the dock" can mean above, below or right. To the right, it collides with Speak/Type, which slide out on hover. The bubble's layout does not avoid it. A left-edge chip can cover a gov site's left nav, and the clip's LHDN page has its left menu there (sheet02).
- Evidence: `overlay.js` `.pill`, `.mini`, `.dockopts`; `ux-spec.md:144` ("nothing ever covers the target").
- Add: "Call it the **flow chip** (class `.flow`). Place it at `left: 0`, with its top 8 px below the dock (`top: calc(50% + var(--tt-dock-h) / 2 + 8px)`). Max width 360 px, right corners radius 14, `pointer-events: auto`. `bubble.layout` treats it as a hard blocker. While the marks box intersects it, it is hidden. It shows when the Side button setting is off too."

### A10. BLOCKER: who draws the chip after navigation, and where the pause state lives
- Missing: the plan says "drawn from the session on `tt:ready`, the same way the card is restored". The card is restored by a page-initiated `tt:card-load`. The `tt:ready` handler sends no reply. No session field says "waiting for sign-in".
- Evidence: `content.js:392` (`tt:card-load`), `background.js` onMessage `tt:ready` returns `false` (~:591-594).
- Add: "At ready, the top frame sends `tt:flow-load`. The worker answers `{ active, n, total, text, paused }`. After every `setS` that changes `step`, `done` or `paused`, the worker pushes `tt:flow` to `s.tabId`. The pause is stored as `s.paused = 'auth'` and is cleared by the next turn that is not paused."

### A11. BLOCKER: Esc has two owners, and "double Esc" has two readings
- Missing:
  - `content.js` and `ask.js` both handle Esc, and `ask.js` ignores Esc inside page fields.
  - "Esc again within 2 s with no reply showing" is ambiguous: after the first Esc, no reply is ever showing.
  - Abandon drops the card, which contradicts S11 ("Esc does not close it") and `card.test.mjs:69-71`.
  - A senior who double-taps Esc in panic would lose the whole flow and checklist.
- Evidence: `content.js:922`, `ask.js:198-204` (`editable` guard), `ux-spec.md:106`.
- Add: "`ask.js` owns Esc in the top frame. The `content.js` Esc branch only clears the page. Every Esc sends `tt:cancel { reason: 'esc' }`. A second Esc whose keydown is 2000 ms or less after the previous Esc keydown (page clock) sends `abandon`. Esc-abandon ends the flow and the chip and keeps the card. Only the chip's ✕ also drops the card. Esc inside a page field cancels the turn and audio, does not call `preventDefault`, and never counts toward abandon. After Esc, the page sets `C.state = 'idle'` and hides the thinking pill."

### A12. BLOCKER: `onReady` lacks the URL, and `expectNav` has one TTL for two windows
- Missing: `onReady(tabId, doc)` has no URL. `expectNav` must expire in 30 s (D3) and in 10 min (D6). The existing AUTO_CAP and dedupe tests call `self.tt.onReady(tabId, 'doc-n')` on the same URL, so under D3 they cannot pass unchanged.
- Evidence: `background.js:567-569`; `guide.test.mjs:164-172`.
- Add: "`onReady(tabId, doc, url)`, where `url` = `sender.url`. `expectNav = { at, ttl, href, fromUrl, tabId }`, with `ttl` 30000 for a followed link or button and 600000 for an auth pause or a followed link to a host outside `HOSTS`. Keep the `lastDoc` check. AUTO_CAP stays 5. The AUTO_CAP test sets `expectNav` and passes a new URL before each call."

### A13. BLOCKER: the owner's own scenario dead-ends on "Hantar"
- Missing: the step is "pick ID type" (a select). `change` starts a step-done turn. The user then presses Hantar, which Tuntun never pointed at. That click cancels the turn (D2). The navigation that follows has no `expectNav`, because only the pointed element sets it, so no auto turn runs. "Set expectNav on submit" does not cover an Angular button with no `submit` event.
- Evidence: plan "What the owner sees"; `content.js:929-935`; sheet03 at 0:30 (MyTax ID-type form and Hantar button).
- Add: "While a flow is active, a click on any `button`, `[role=button]` or `input[type=submit]` in the top frame, and any `submit` event, sets `expectNav` with a 30 s TTL. Links still count only when they are the step target."

### A14. BLOCKER: the auth pause has no stated mode scope
- Missing: "When `map.authGate` is set, show no bubble and no speech". Read literally, a typed "I forgot my password" on a login page gets silence.
- Evidence: today only modes `auto` and `next` pause (`background.js:380-386`).
- Add: "The pause applies only to `auto` and step-done turns. Typed, voice, menu and explain turns on an auth page call the model as today."

### A15. BLOCKER: the fade rule after Next is removed is undefined
- Missing: step bubbles never fade while `canNext` is set, and a test asserts it. With Next gone, the "Click this" bubble would stay up until Esc.
- Evidence: `content.js` `go()` (`if (pause==='auth' || canNext || submenuWatch) fadeMs = null`), `audioEnded`; `guide.test.mjs:196-201`.
- Add: "Remove `canNext` from `present`. Step bubbles fade 4 s after audio `ended`, like any reply. The flow chip carries the step. Rewrite `guide.test.mjs:196-201` to assert the chip is still showing after 4.3 s."

### A16. BLOCKER: the "Click this" label never shows for card-view replies
- Missing: with voice on, `paintBubble` hides the bubble for `view === 'card'`. The prompt's own MyTax example is `[VIEW:card]…[STEP]…[POINT:5]`, so the beat-2 answer is likely a card with no label.
- Evidence: `content.js` `paintBubble` (`a.msg.view === 'card'` → hide); `llm.js` EXAMPLES "first time" case.
- Add: "An element pointer from `runTurn` always shows the label bubble beside the marks, whatever the view tag. A card, if any, still shows."

### A17. BLOCKER: D7's element kinds do not cover the map's roles
- Missing: the map points at headings, `summary`, `[role=tab|menuitem|combobox]`, `input[type=submit]` and multi-element pointers (`target.more`). The label language is not stated, but the code has two language settings (see C7).
- Evidence: `content.js:11-13` (`SEL`, `INTERACTIVE_ROLE`); `point()` (`more`).
- Add: "The label comes from the first element:
  - `a`, `[role=link]`, `button`, `[role=button|tab|menuitem]`, `summary`, `input[type=submit|button]`: Click this / Klik sini.
  - Text `input`, `textarea`, `[role=textbox|searchbox]`: Type here / Taip di sini.
  - `select`, `[role=combobox|listbox]`: Choose here / Pilih di sini.
  - Checkbox, radio, `[role=checkbox|radio|switch]`: Tick this / Tanda ini.
  - Anything else: Look here / Lihat sini.

  The label uses the UI `lang`. `notFound`'s help link keeps its own text."

---

## B. Missing real-user cases

### B1. SHOULD: an element pointer that carries a fact loses the fact
- Missing: replacing SHOW with "Click this" and dropping `src` removes a fee or date from the screen. That breaks C8 ("anything to act on goes on screen with its source").
- Evidence: `llm.js` `actionableKinds`, `ux-spec.md:138`.
- Add: "When an element-pointer reply has a fact (`actionableKinds(show, step)` is not empty, or SHOW has more than one line), the worker shows it as a card with its `src`, and the bubble shows the label."

### B2. SHOULD: `pagehide` delivery and bfcache are unverified
- Missing:
  - Whether `runtime.sendMessage` from `pagehide` reaches the worker is UNVERIFIED.
  - With bfcache, Back restores the old page without re-running the content script, so the chip and answer are stale and no `tt:ready` is sent.
  - If the cancel is lost, the old turn's `tt:point` lands on the new page with different map ids, and points at a wrong element.
- Evidence: `content.js:31` (`DOC` per script run), `:981`; https://developer.chrome.com/docs/web-platform/bfcache.
- Add: "Backup cancel: the worker calls `cancelTurn(tabId, 'navigate')` when a top-frame `tt:ready` arrives with a new `doc`, before the auto-turn check, and on `tabs.onUpdated` with `status === 'loading'` (no new permission). On `pageshow` with `persisted`, the page clears its answer and sends `tt:flow-load` and `tt:ready`."

### B3. SHOULD: late UI messages race past Esc
- Missing: the worker checks the epoch, then sends a message. The page may already have pressed Esc when it arrives, and `tt:status` has no turnId, so the thinking pill comes back.
- Evidence: `ask.js:272-279`.
- Add: "The reply to `tt:cancel` carries the new epoch. Every worker-to-page UI message (`tt:status`, `tt:say`, `tt:point`, `tt:partial`, `tt:go`) carries `epoch`. The page drops any message with an older epoch."

### B4. SHOULD: the plan says "per tab", but audio, the queue and the flow are global
- Missing: the offscreen audio, `serial` and the `guide` session are single, global objects. "Delete the tab's flow" on close would delete another tab's flow.
- Evidence: `background.js:17-18` (one `guide` key, `s.tabId`), `:82-83`; `offscreen.js` (one `audioEl`, one `sess`).
- Add: "Any cancel stops all Tuntun audio. On tab close, the worker deletes `guide` only if `s.tabId` is that tab, and always deletes `cards[tabId]`. The chip shows only in `s.tabId`. When `s.tabId` changes, the worker sends `tt:flow { active: false }` to the old tab."

### B5. SHOULD: subframes are dropped
- Missing: an element in a gov subframe gets its `tt:point` in that frame. The worker ignores every message that is not from frame 0, so `tt:followed`, `tt:step-done` and Esc from that frame are lost.
- Evidence: `background.js` onMessage (`tabId = sender.frameId === 0 ? … : null`, ~:597); `ask.js:6` (top frame only).
- Add: "The worker accepts `tt:followed`, `tt:step-done` and `tt:cancel` from any `onHost` frame of the tab. `content.js` in a subframe forwards Esc as `tt:cancel`. Only a top-frame `pagehide` cancels for navigation."

### B6. SHOULD: links that open a new tab
- Missing: with `target=_blank`, Ctrl-click or middle-click there is no `pagehide`. D5's 1.5 s rule then sends a step-done turn in the old tab, and `onReady` ignores the new tab (`s.tabId !== tabId`).
- Add: "A followed click on a link with `target=_blank`, a modifier key, or `auxclick` sends `tt:followed { newTab: true }` and no step-done. The next top-frame `tt:ready` from any tab within the TTL whose URL starts with `expectNav.href` (query and hash removed) becomes `s.tabId` and runs the auto turn."

### B7. SHOULD: hash routing
- Missing: D3 removes the hash before comparing URLs, so an SPA with `#/route` URLs never "differs".
- Add: "Remove the hash only when it does not start with `#/` or `#!`."

### B8. SHOULD: custom dropdowns and re-rendered elements
- Missing: MyTax's "Sila Pilih Jenis Pengenalan" may be a custom combobox, which fires no `change` (UNVERIFIED, sheet03 at 0:30). Sites also re-render elements, and a listener on a detached node never fires.
- Add: "Watch with document-level capture listeners (`click`, `change`, `keydown` Enter) matched by `composedPath()`. For `[role=combobox|listbox]`, done = a click on an `[role=option]` inside the element or listed in its `aria-controls`. If the step target is disconnected, re-find it once by tag and accessible name. If it is not found, stop watching. The chip stays and the user can ask."

### B9. SHOULD: validation errors, and the timing of step-done
- Missing:
  - After Hantar fails validation, "I did: {step}" tells the model the step succeeded.
  - Enter in a text input sends step-done immediately, then the form submits.
  - An SPA `tt:ready` (up to about 1 s, `content.js:988-992`) can also race the 1.5 s timer.
- Add:
  - "Step-done prompt: 'I just did this step: {step}. Look at the page now. If it shows an error, tell me how to fix it. Otherwise, what is the next action on this page?' Malay: 'Saya baru buat langkah ini: {step}. Lihat halaman sekarang. Jika ada ralat, beritahu cara membetulkannya. Jika tiada, apakah tindakan seterusnya di halaman ini?'"
  - "Enter and click wait 1.5 s. `select`, checkbox and blur-`change` send at once. The page cancels a pending step-done if `location.href` changes."
  - "A step-done arriving while a turn runs is a `newask`."

### B10. SHOULD: `firstSentence` would cut "No. Pengenalan" on MyTax
- Missing:
  - The guard keeps text up to the first period. On the clip's MyTax page the field is "No. Pengenalan" (sheet03 at 0:30), so the spoken text would become "Fill in No."
  - `firstSentence` returns `null` for finished text that ends with a period and no tag after it.
  - With streaming, `finish` still sends "the rest".
- Evidence: `llm.js` `firstSentence` (`movedOn` check), `background.js:207-215`.
- Add: "Use a new `oneSentence(speak)`: it does not split after `No.`, `Dr.`, `Sdn.`, `Bhd.`, `e.g.` or `i.e.`, and returns the whole text when no split is found. For element pointers, `st.finish` sends nothing after the first sentence, and captions show only that sentence."

### B11. SHOULD: a 900 ms silence stop will cut off retirees
- Challenge: older speakers pause mid-question longer than 900 ms. Hold-to-talk with Space is a hidden feature they will not know. The spec and the setup copy say 1.2 s.
- Evidence: `ux-spec.md:12`; `offscreen.js:4`, `:21` comment.
- Add: "D9 is deferred. `SILENCE_MS` stays 1200 until a parent test shows that 900 does not cut questions off. If the owner keeps 900, update `ux-spec.md` §1 and the `offscreen.js:21` comment."

### B12. SHOULD: the click-cancel trigger has no owner or scope
- Missing: the page cannot tell "speaking" from idle once Esc has cleared `answer`. Clicks on Tuntun's own overlay (card rows, chip ✕) must not count.
- Add: "On every click in the top frame on `a[href]`, `button`, `[role=button|link]` or `input[type=submit]`, where `e.target` is not the overlay host, the page sends `tt:cancel { reason: 'click' }`. The worker's cancelTurn is a cheap no-op when nothing runs or plays, and it never touches an open recording."

### B13. SHOULD: two language settings
- Missing: the UI uses `lang` (local), but replies and prompts use `replyLang` (sync, `en|ms|zh`). BRIEF says one setting switches everything.
- Evidence: `i18n.js` `getLang`; `llm.js` `replyLang`; `background.js:572-583` uses both.
- Add: "The chip frame, labels and ✕ use `lang`. The step-done prompt and the step text use `replyLang`. A mixed chip ('Step 1 of 3 · Buka MyTax') is accepted for v0.1.2."

### B14. SHOULD: Malay strings the plan does not give
- Add: "'Guiding you' = 'Sedang membimbing anda'. Chip frame = the existing `stepOf` ('Langkah {n} daripada {total}'). 'Waiting for you to sign in' = 'Menunggu anda log masuk'. The plan's 'Tunggu anda log masuk' is abrupt; H5 confirms."

---

## C. Test gaps

### C1. BLOCKER: "within 150 ms" cannot be measured as written
- Missing: a Playwright `evaluate` round trip adds its own delay.
- Add: "The page stamps `keyAt = Date.now()` on the Esc or click handler (test hook). Offscreen stamps `stoppedAt = Date.now()` in `stopPlay`. The page stamps `clearedAt` in a `requestAnimationFrame` after `clearAnswer`. Pass = `stoppedAt - keyAt ≤ 150` and `clearedAt - keyAt ≤ 150`. All three are the same machine clock."

### C2. SHOULD: the stream stop path is untested
- Missing: the mock's `speechStreamRequest` returns `null` (`llm.js`), so `speakStop` on a live PCM stream never runs in T1-T12.
- Add: "T13: Esc during streamed speech, using the local streaming mock ILMU from `stream.test.mjs`. Pass when `streams === 0` within 150 ms and the stream fetch was aborted."

### C3. SHOULD: decisions with no test
- Add these tests:
  - T14: an SPA route change after a followed click runs one auto turn. One with no follow runs none.
  - T15: `expectNav` older than 30 s runs no turn.
  - T16: a button click with no navigation sends step-done once, after 1.5 s.
  - T17: a text input `change` and Enter each give one step-done, with no field value in `mockChatLog`.
  - T18: a checkbox `change` gives one step-done.
  - T19: double Esc within 2 s abandons; Esc 2.5 s apart does not.
  - T20: Alt+T (voice) and the menu option, each pressed while thinking, abort the first turn.
  - T21: `lang=ms` shows the Malay chip, label and ✕ aria-label.
  - T22: `SILENCE_MS`, if changed.
  - T23: a click on the pointed element 25 s after the reply (after the marks cleared) still counts as followed.
  - T24: Hantar (not pointed) after a select step, then navigation, runs one auto turn.
  - T25: a cancel during `fetchLinked` speaks nothing and does not call `chrome.tts`.

### C4. SHOULD: T11 checks nothing
- Missing: `toTab` already swallows every error (`background.js:21`), so "no `tt:say` error thrown" always passes.
- Add: "T11 passes when the mock chat's signal is aborted after the tab closes, `guide` is removed only if `s.tabId` was that tab, and `cards[tabId]` is gone."

### C5. SHOULD: the mock chat does not take a signal
- Missing: T1 and T3 need "the request aborted", but the mock `chat` ignores the signal and keeps sleeping through `mockDelayMs`.
- Evidence: `llm.js` mock branch of `chat`.
- Add: "Mock `chat`, `pack`, `transcribe` and `speech` take `signal`. They reject with `AbortError` while waiting and append `{ aborted: true }` to `mockChatLog`."

---

## D. Done-means risks

### D1. SHOULD: the replay video cannot show "key to silence"
- Missing:
  - `gdigrab` records no audio.
  - Branded Chrome ignores `--load-extension` (BRIEF).
  - `tuntun/qa/cutoff-replay.mp4` is not in `.gitignore`.
  - A desktop capture can include other windows, notifications, the taskbar and the options page with the access code.
- Add:
  - "Take the times from the C1 stamps, logged in the worker's cancel log, not from the video."
  - "Record only the browser window (`-f gdigrab -i title=<window title>`) in a fresh profile. If the owner names a loopback device, add system audio with `-f dshow`; otherwise state 'video without audio'."
  - "Use headed Playwright Chromium (`tests/_harness/launch.mjs`), or Chrome with the extension loaded unpacked by hand."
  - "Add `tuntun/qa/*.mp4` to `.gitignore` and do not commit the video."

### D2. SHOULD: the live eval has unchecked inputs and does not test D7 or D8
- Missing:
  - That `video/.env` holds `ILMU_API_KEY` and an access code is UNVERIFIED. This review did not open it.
  - The scorer imports only `llm.js` (`score-grounded.mjs:9-12`), so the D8 code guard in `background.js` and the D7 labels are not measured.
  - "Does not regress" has no baseline for `ilmu-glm-5.3-flash`. The only baseline seen is 16/18 on `ilmu-v3.1` (`eval/results/final-rescored.md:9`).
- Add: "Run `--live --model ilmu-glm-5.3-flash --lang both` before the prompt change and after it, and report both. Also report `speakTooLong` and the number of element-pointer replies with more than one spoken sentence. If `.env` lacks a key, stop and report."

### D3. SHOULD: the spec and screenshots are not part of Done
- Missing: the plan changes UX states (flow chip, waiting for sign-in, label bubble, no Next), but neither `ux-spec.md` (S15 auto-continue, S10 fade) nor `screens.mjs` is in scope. BRIEF's definition of done, item 3, needs tuntun-ux sign-off from screenshots.
- Add: "The worker adds `screens.mjs` states S27 `flow-chip`, S28 `auth-wait` and S29 `label-pointer` in EN and MS. tuntun-ux updates `ux-spec.md` and signs off from those PNGs before release."

---

## E. Nits

- N1. NIT: "With no step number, it shows 'Guiding you'" can never happen, because D4 defines a flow by `s.step`. Add: "Remove the 'Guiding you' case."
- N2. NIT: the manifest is at 0.1.0 (`manifest.json:4`), and the plan jumps to 0.1.2. Add: "Bump to 0.1.2; 0.1.1 is skipped on purpose."
- N3. NIT: D5 "never read a field's value" contradicts the "non-empty" check. Add: "The page reads only `value.length > 0`, locally, and sends nothing about the value."
- N4. NIT: a cancelled turn is recorded as an error in the diagnostics log (`turn()` `finally`). Add: "Set `obs.cancelled = reason` and do not push to `obs.errors`."
- N5. NIT: `AbortSignal.any` needs Chrome 116 or later (https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static). Playwright ^1.65 (`package.json`) ships a newer Chromium, so no change is needed. Aborted requests still reach ILMU and count toward the proxy rate limit, because the proxy does not pass the abort on (out of scope, map §2.10).
- N6. NIT: keyboard users. Add: "The chip's ✕ is a 44 px `button` that Tab can reach, with the 3 px focus ring. The chip is not `aria-live`; only the bubble announces."
- N7. NIT: when the 10 min sign-in wait expires, the chip says "waiting" forever. Add: "When `expectNav` expires, the chip goes back to the step text."
- N8. NIT: the epoch is in memory, so a worker restart resets it. Add: "A missing `epoch[tabId]` counts as 0."

---

## Count

| Severity | Count |
|---|---|
| BLOCKER | 18 (A1-A17, C1) |
| SHOULD | 21 (B1-B14, C2-C5, D1-D3) |
| NIT | 8 (N1-N8) |

# Tuntun fix map: how the code works today

Read-only map of the current working tree. Paths are relative to `tuntun/`. Line numbers are 1-based. Every statement cites the line that decides it. The tests were read, not run, because they write PNGs and logs into `qa/`.

"Worker" means `extension/background.js`. "Page" means the content scripts (`content.js`, `ask.js`, `bubble.js`, `buddy.js`, `menu.js`, `overlay.js`). "Offscreen" means `extension/offscreen.js`.

---

## 1. Turn lifecycle

### 1.1 How a turn starts

**Voice (Alt+T press or the dock's Speak circle)**
- `ask.js:70-85` (`trigger`) clears the answer (`C.clearAnswer()`, line 78), sets `C.state = 'listening'` (line 81), and calls `openMic()` (line 82). `openMic` sends `tt:rec-start` (`ask.js:147-149`). The dock uses `dockStart` (`ask.js:54-62`) and `startListening` (`ask.js:152-158`).
- The worker handles `tt:rec-start` at `background.js:607-614`, inside `recSerial` (`background.js:249-250`). It sends `{ type: 'start', vad: m.mode === 'toggle' }` to the offscreen document (`background.js:610`).
- Offscreen `start({ vad })` (`offscreen.js:22-41`) calls `getUserMedia` (line 26) and starts a MediaRecorder with 250 ms chunks (line 32).
- Recording ends with `rec-done` (`offscreen.js:91`). The worker's `onOffscreen` (`background.js:254-261`) ignores it when cancelled (line 258) and otherwise calls `voiceTurn` (line 261).
- `voiceTurn` (`background.js:277-288`): `const turnId = newTurnId();` (278), `serial(...)` (280), `sayWord(tabId, 'hearing', 'stt-request')` (281), `transcribe(...)` (282), `tt:status` kind `thinking` (285), `remember(...)` (286), `turn({ ..., mode: 'voice' })` (287).

**Typed**
- `ask.js:186-191` (`submitText`): `C.clearAnswer({ keepBubble: true })` (line 187), `C.state = 'busy'` (line 188), `send({ type: 'tt:ask-text', text })` (line 190).
- Worker `background.js:618-624`: `newTurnId()` (line 621), then `serial(... turn({ question, tabId, turnId, mode: 'typed' }))` (line 623).

**Radial menu (Alt+T held)**
- Options and their directions: `menu.js:7-8` (`OPTS`, `DIR`).
- `ask.js:140-144` (`choose`): Speak starts listening, Type opens the type bar, and the other two options call `submitText(t(lang(), opt === 'next' ? 'askNext' : 'askExplain'))` (`ask.js:143`). So "What's next?" and "Explain this page" are typed turns.
- Their text: `i18n.js:28` (askNext: "What is the next step on this page?") and `i18n.js:30` (askExplain: "Explain this page simply."). Malay: `i18n.js:176` and `i18n.js:178`.

**Explain selected text (right-click)**
- `ask.js:251-262` (`explain`): sets `C.selection` (line 257), calls `C.clearAnswer()` (line 258), and sends `tt:ask-selection`.
- Worker `background.js:626-635` builds `{ question: explainPrompt, tabId, sel: true }` and calls `turn(ask)` inside `serial` (line 629). Prompt text: `i18n.js:58`.

**Bubble Next button and ArrowRight key**
- `content.js:563-566` adds a Next button when `canNext` is true. Its click handler sends `{ type: 'tt:next-section' }`.
- `content.js:924-926`: ArrowRight sends the same message when `answer.msg.pause === 'auth' || answer.msg.canNext`.
- Worker `background.js:644-647`: returns unless `s && !s.done && s.tabId === tabId`, then runs `turn({ question: nextPrompt, tabId, mode: 'next' })` inside `serial`.

**Retry**: `background.js:636-643` replays `lastAsk` with a new turnId. `remember` (`background.js:292`) stores `lastAsk`.

**Automatic turn after navigation**: `background.js:567-587` (`onReady`). See section 3.

**Mode default**: `background.js:331` sets `mode: args.mode || (args.sel ? 'explain' : 'typed')`.

### 1.2 Queue

- `background.js:82-83`: `let queue = Promise.resolve();` and `function serial(fn) { const p = queue.then(fn); queue = p.catch(() => {}); return p; }`.
- Every turn that the page can start goes through `serial`: voice `background.js:280`, typed `:623`, explain `:629`, retry `:641`, next `:647`, automatic `:581`.
- `guarded` (`background.js:132`) catches errors and calls `reportError` (`:126-131`). That sends `tt:error` with a kind of network, ratelimit, access or generic.
- The queue has no cancel, no timeout and no way to drop an item. A queued turn runs even if its tab has closed.
- Recording uses its own queue, `recSerial` (`background.js:249-250`).
- Status words, `tt:say` and `tt:point` go straight to the page. They do not wait in the queue.

### 1.3 turnId

- Created in `voiceTurn` (`background.js:278`), `tt:ask-text` (`:621`), `tt:retry` (`:639`), and `runTurn` when the caller gave none (`:375`). Explain, Next and automatic turns get theirs in `runTurn`.
- `newTurnId` (`background.js:98`) returns `crypto.randomUUID().slice(0, 8)`.
- The turnId tags the latency log (`background.js:100-120`), the `tt:say` and `tt:point` payloads (`background.js:462`), the page's answer (`content.js:773-775`, `begin`), and audio events (`content.js:840`, `mine`).

### 1.4 States

Status words are sent with `sayWord` (`background.js:32`). Its second argument is the event name.

| Word | Sent at | Event name |
|---|---|---|
| hearing | `background.js:281` | `stt-request` |
| reading | `background.js:364` | `read-page` |
| checking | `background.js:365` and `:308` | `fetch-pack`, only for a real pack fetch |
| thinking | `background.js:407` | `chat-request`, once per pass |
| answering | `background.js:417` | `first-content`, first non-empty streamed text |
| checking | `background.js:433` | `fetch-linked`, before linked pages, pass 1 only |
| newpage | `background.js:580` | `tt:ready` |

- Word table on the page: `bubble.js:11`. Minimum display time 400 ms: `bubble.js:8`. Newest word waits for the current one: `bubble.js:39-45`. Cross-fade 150 ms: `bubble.js:35`.
- The worker also sends `tt:status` kind `thinking` at `background.js:285` (voice) and `:389` (not explain).
- Page handler `ask.js:272-279`: ignored while the user is listening (line 274). Otherwise it clears the answer (line 275), sets `busy` (line 276), and shows the thinking pill and word (lines 277-278).
- Page states: `C.state` is `idle`, `listening` or `busy` (`content.js:374`). Bubble kinds are `listening`, `input`, `thinking`, `reply` and `error` (`bubble.js:16`).
- Answer object: `content.js:378` declares it. `begin` (`content.js:773-786`) creates it.

### 1.5 How a turn ends

- `runTurn` returns `{ paused: 'auth' }` (`background.js:385`), `notFound` (`:441`, returns `:523`), `{ reset: true }` (`:455` and `:508`), or `{ parsed, pointed }` (`:473`).
- `turn()` runs `record(obs)` in a `finally` block (`background.js:337`).
- A chat error reaches the catch at `background.js:425`: `speaker?.cancel(); await toTab(tab.id, 'tt:clear'); throw e;`. Then `guarded` reports it (`:132`).
- The turn does not wait for audio. See 2.12.

---

## 2. Cancellation

### 2.1 Summary table

"Abort" means an AbortController or `signal` on a fetch. "Stream" is the chat reply stream. "Queue" is the `serial` queue.

| Path | Abort | Stream | Audio stopped | Bubble, marks, card | Queue |
|---|---|---|---|---|---|
| Esc on the page, with an answer or marks up | No | No | No | Bubble and marks cleared. Card kept. | Not affected |
| Esc while listening | No turn to abort | n/a | n/a | Bubble hidden (`ask.js:173`) | Recording dropped (`ask.js:171`, `background.js:617`, `offscreen.js:74-78`) |
| Esc during thinking | No branch matches | No | No | No change | Not affected |
| Stop button (recording) | n/a | n/a | n/a | Bar becomes thinking (`ask.js:164`) | Recording is sent, not dropped |
| Alt+T held into menu, then released on centre | n/a | n/a | n/a | Menu closes | Recording dropped (`ask.js:94`, `offscreen.js:74-78`, `background.js:258`) |
| Alt+T while listening | n/a | n/a | n/a | Bar becomes thinking | Recording sent (`ask.js:76`) |
| Alt+T while a turn runs | No | No | No | Answer cleared (`ask.js:78-79`) | New turn queued behind the running one (`background.js:280`) |
| Typed, explain, Next or menu Next while a turn runs | No | No | No | Answer cleared (`ask.js:187`, `:258`) | New turn queued |
| Tab closed | No | No | No | Page gone. Worker calls to the tab fail silently (`background.js:21`). | Running turn continues. Only `tabFrames` is cleaned (`background.js:23`). |
| Navigation or reload in the tab | No | No | No | Page state gone. Card restored later (`content.js:392`). | Running turn continues. Its messages go to the tab id (`background.js:21`). |
| Chat error | n/a | Stream stopped if it had started (`background.js:221-223`) | Same as stream stop | Bubble cleared (`background.js:425`, `content.js:972`) | Turn ends with the error |
| Reset (`reset`) | No | No | No | `tt:clear` with `all` drops the card (`background.js:530`, `content.js:972`) | Running turn returns early at `:455` or `:508`, after speech has started (`:453`) |

### 2.2 Esc on the page

- `content.js:922-923`: `if (e.key === 'Escape' && (answer || marksShown)) clearAnswer();`
- `clearAnswer` (`content.js:763-771`): stops the submenu watch, clears timers, calls `clearMarks()` (`content.js:498`), calls `buddy.cancel()` (`buddy.js:73`), sets `answer = null` and `target = null`, and calls `bub.hide()`. The card is dropped only when `dropCard` is set (line 768). Esc does not set it.
- `ask.js:201-203`: `if (cancel() || bub.current()?.kind === 'error' || bub.current()?.kind === 'reply') { bub.hide(); ... }`. `cancel()` (`ask.js:168-175`) acts only when `C.state === 'listening'`.
- Esc during thinking: `content.js:922` needs `answer` or `marksShown`. `tt:status` clears `answer` (`ask.js:275`, `content.js:763`). So the condition is false. `ask.js:201-203` has no branch for kind `thinking`. Esc does nothing.
- Esc never sends anything to the worker, except `tt:rec-cancel` from `cancel()` while listening.
- The card is kept: `content.js:921` comment, and `card.test.mjs:69-71` checks it.

### 2.3 Stop button

- The button is drawn only while listening (`bubble.js:48-58`). Click handler: `ui.stop.onclick = () => onStop?.();` (`bubble.js:54`), and `ask.js:150` passes `onStop: () => stop('click')`.
- `stop(reason)` (`ask.js:160-166`) sends `tt:rec-stop` with `reason: 'click'` (line 165).
- Worker `background.js:616` calls offscreen `stop`. `offscreen.js:69-73` calls `finish(reason)`. `finish` (`offscreen.js:80-94`) keeps the audio unless cancelled or no-speech (line 88). So the question is sent to speech-to-text. It is not cancelled.

### 2.4 `tt:rec-cancel`

- Sent from `ask.js:94` (Alt+T held into the menu), `ask.js:171` (`cancel()`, from Esc while listening or the type bar's cancel at `ask.js:183`), and `ask.js:179` (`openType` while recording).
- Worker `background.js:617`: sets `rec = null`, then sends offscreen `cancel`.
- Offscreen `cancel()` (`offscreen.js:74-78`): if the mic is still opening, it queues the cancel (line 75). Otherwise `finish('cancel', true)` (line 76). Its `onstop` skips the audio blob (line 88) and sends `rec-done` with `cancelled: true` (line 91).
- Worker `onOffscreen` ignores `rec-done` when cancelled (`background.js:258`).
- This path never touches a running turn. Once `rec-done` has been sent, `transcribe` has no signal (`llm.js:417-432`). A cancel that arrives after that point does not stop speech-to-text.

### 2.5 New question while a turn runs

- Alt+T: `ask.js:70-85` blocks only when the menu is open (line 74), when rate limited (line 75), or when already listening (line 76). It does not check for a running turn. It calls `C.clearAnswer()` (line 78) and `bub.hide()` (line 79), then opens the mic (line 82).
- Worker `tt:rec-start` (`background.js:607-614`) also does not check for a running turn.
- The new turn waits in `serial` (`background.js:280`, `:623`, `:629`, `:647`).
- The running turn keeps going: chat (`background.js:411`), speech (`background.js:404`, `:418`), and its point and say messages (`:462-473`).
- While the user records, the running turn's `tt:point` and `tt:say` are rejected: `content.js:967-968` returns `{ ok: false, error: 'superseded' }` when `core.state === 'listening'`.
- Its audio continues until the next reply's audio starts. Then offscreen `play` calls `speakStop()` (`offscreen.js:99`), which kills the old stream (`offscreen.js:196`). `play` also pauses the old MP3 element (`offscreen.js:100`). `speakStreamRequest` for another turn also calls `speakStop()` (`offscreen.js:123`).
- `ux-spec.md:61` says "Alt+T during thinking or answering = cancel and start a new ask." The code above does not cancel the running turn.

### 2.6 Tab close

- The only `tabs.onRemoved` listener removes the tab's frame set: `background.js:23`.
- Nothing aborts the running turn. The chat and speech requests keep running.
- Audio plays from the offscreen document, which has no tab check (`offscreen.js:98-108`, `:121-133`).
- The session state stays: `guide` (`background.js:17-18`) and `cards[tabId]` (`background.js:603-605`). Nothing removes them on tab close.

### 2.7 Navigation and reload

- The page's answer, marks and bubble are module state in the content script (`content.js:376-378`, `bubble.js:16-17`). They are lost when the page unloads.
- `toTab` sends to a tab id, not to a document (`background.js:21`). A turn that started on the old page can therefore deliver to the new page if the new content script is loaded. Nothing compares the document.
- Audio and the chat stream are not affected (see 2.5).

### 2.8 Reset

- `reset()` (`background.js:526-531`) removes `guide`, `lastAsk` and `cards` (lines 528-529), then sends `tt:clear` with `all: true` to the saved tab (line 530).
- Who calls it: `self.tt` (`background.js:656`) and `screens.mjs:128`. No UI code calls it. Not found: any `tt:reset` message or a `reset()` caller in `extension/`.
- A running turn does not stop. It calls `speaker.finish` at `background.js:453` (speech starts), then `getS()` at `:455`. If the session is gone, it returns `{ reset: true }` and does not send the reply to the page. The same happens in `notFound` at `:508`.

### 2.9 Timers that clear the answer

- Marks: 20 s (`content.js:376` `MARKS_MS`), timers at `content.js:755` and `:831`.
- Fade: `scheduleFade` (`content.js:799-806`). Bubble fades 4 s after audio ends (`FADE_AFTER_MS`, `content.js:376`).
- Arm timer: 1.2 s, then `go('late')` (`content.js:376`, `:790`).
- Safety fade: 45 s (`content.js:850`).
- Error bubbles: a 10 s timer (`ask.js:215`).
- None of these stops the turn or the audio.

### 2.10 Fetch and stream aborts

- AbortController exists only in offscreen: `offscreen.js:124` (one per stream), `:129` (`fetch(url, { ...init, signal: s.abort.signal })`), and `:192` (`kill`).
- `kill(s)` (`offscreen.js:189-195`) runs from `speakStop` (`offscreen.js:196`), from `readPart` when no audio was heard (`offscreen.js:157`), and from `speakStop` calls. `speakStop` is called by the worker's `speak-stop` message (`background.js:188` fallback, `:223` cancel).
- Fetches with no signal: transcribe (`llm.js:417-432`), speech (`llm.js:434-452`), speech stream request from offscreen (`offscreen.js:129`, which has a signal).
- Chat has `AbortSignal.timeout(30000)` only (`llm.js:355`). Linked pages have `AbortSignal.timeout(FETCH_MS)` with `FETCH_MS = 4000` (`sources.js:8`, `:89`). Pack has `timeout(5000)` (`llm.js:404`).
- The proxy's upstream fetches pass no signal: `proxy/src/index.js:162-164`, `:173-175`, `:186`, `:190`. Client disconnects are only logged: `proxy/src/index.js:67-70` (`cancel: log`).

### 2.11 Audio stop messages

- The worker sends `speak-stop` only at `background.js:188` (fallback after a stream started) and `background.js:223` (`st.cancel`, for an ungrounded or failed reply).
- The offscreen dispatch map includes `stopPlay` (`offscreen.js:10`, defined at `:109`). Not found: any sender of `stopPlay` in `extension/`.
- Audio elements: MP3 replies use `new Audio(data:...)` (`offscreen.js:101`). Streamed PCM uses a Web Audio context (`offscreen.js:119`, `:161-175`). Fallback uses `chrome.tts.speak` (`background.js:166`, manifest permission `tts`, `manifest.json:8`).
- Not found: any `Audio`, `AudioContext` or `speechSynthesis` use in `content.js`, `ask.js` or `bubble.js`.

### 2.12 Does audio end block the queue?

No. Each step below returns without waiting for `ended`.

- `runTurn` calls `speaker.feed` (`background.js:418`) and `speaker.finish(p.speak).catch(...)` (`background.js:453`) without `await`.
- `st.finish` (`background.js:207-215`) waits for its own send chain `st.q`, then sends `speak-end` (`:214`). It does not wait for `ended`.
- `speakReply` (`background.js:157-168`) awaits `speech(text)` (`:160`) and the offscreen `play` message (`:161`). Offscreen `play` returns after `a.play()` resolves (`offscreen.js:106`). That is the start of playback, not its end. `speakReply` runs only in the MP3 fallback, from `fallBack` (`background.js:185-190`), which is not awaited.
- The notFound speech (`background.js:506`) is not awaited.
- The `ended` event reaches the page as `tt:speech-end` (`background.js:266`). That is only a visual fade trigger.

---

## 3. Navigation and reload

### 3.1 How the worker learns about a page

- Manifest permissions: `storage`, `tts`, `offscreen`, `contextMenus` (`manifest.json:8`). No `webNavigation`, no `tabs`.
- The page announces each content script start with `tt:ready`: `content.js:981`, sent in every frame with `doc: DOC` and `top: IS_TOP`.
- The top frame also announces SPA route changes: `content.js:982-993`. `checkSpa` (`content.js:984-989`) waits 500 ms (`:988`) and sends `doc: \`${DOC}:${++spaSeq}\``. Listeners: `popstate` (`:990`), `hashchange` (`:991`), and `setInterval(checkSpa, 500)` (`:992`).
- The worker receives `tt:ready` at `background.js:591-594`. A top-frame message calls `onReady` (`:592`). A subframe adds its id to `tabFrames` (`:593`).
- `DOC` is a new random id for each content script instance: `content.js:31`.
- Not found: `webNavigation`, `tabs.onUpdated`, `tabs.onActivated`, `tabs.onReplaced`, `pagehide`, `beforeunload`, `unload`, `visibilitychange` (searched in `extension/`).

### 3.2 What triggers the automatic turn

`onReady(tabId, doc)` (`background.js:567-587`):
- Returns `false` unless: `s` exists, `!s.done`, `s.tabId === tabId`, `doc` is set, and `doc !== s.lastDoc` (line 569).
- If `s.autoCount >= AUTO_CAP` (`AUTO_CAP = 5`, `background.js:14`), it shows the `autoCap` notice (`:572-576`) and returns.
- Otherwise: `s.autoCount++` (`:578`), save (`:579`), `sayWord(tabId, 'newpage', 'tt:ready')` (`:580`), then `serial(... turn({ question: autoPrompt, mode: 'auto' }))` (`:581-583`).
- `autoPrompt` (`i18n.js:57`, Malay `:204`): "The user is now on the page: {title} {url}. Continue with the next step." The title is redacted and the URL has its query removed (`background.js:583`, `cleanUrl` at `:19`).
- A reload of the same URL triggers it, because the new content script has a new `DOC` (`content.js:31`) and `onReady` compares only `doc`, not the URL.
- An SPA change triggers it the same way, with `doc` set to `${DOC}:${n}` (`content.js:988`).
- `autoCount` resets to 0 on any turn that is not `auto` (`background.js:379`).
- Automatic turns run only if a guide session exists and is not done (`background.js:569`).

### 3.3 What survives navigation

| Key or state | Where | Survives navigation | Survives tab close | Cleared by |
|---|---|---|---|---|
| `guide` (goal, turns, step, done, autoCount, tabId, lastDoc) | `chrome.storage.session`, `background.js:17-18` | Yes | Yes. Not removed on tab close. | `reset` (`background.js:528`), browser close (`PERMISSIONS.md:7`) |
| `lastAsk` | `background.js:292` | Yes | Yes | `reset` (`:528`) |
| `cards[tabId]` (checklist) | `background.js:603-606` | Yes. Restored by `content.js:392` and `restoreCard` (`content.js:608-611`). | Yes | Card closed (`content.js:647` sets null, `background.js:604` deletes), `reset` (`:529`) |
| `packCache` | `background.js:301-325`, session | Yes | Yes | Not cleared by `reset` |
| `latencyLog` | `background.js:100-120`, session | Yes | Yes | Not cleared by `reset` (comment at `:528`) |

- Conversation history: `s.turns`. The last `HISTORY = 10` turns are sent (`background.js:14`, `:391-392`). An assistant turn is sent as `t.raw ?? t.text`.
- `replyForHistory` (`llm.js:260-263`) writes the `[SRC]` and `[SHOW]` tags and the spoken text only. The `[STEP]` and `[POINT]` tags are not written into history.
- The current step: `s.step` is set at `background.js:458` and kept in `s`. It is not in the message list (`background.js:395-398`). Not found: any other place where `s.step` reaches the prompt.
- Page-side state is not kept. The answer, target, marks and bubble start empty on a new page (`content.js:376-378`).

---

## 4. Guide flow: steps, Next, auth

### 4.1 Meanings

- `p.step`: from `[STEP:n/total:text]` (`llm.js:204`). Parsed at `llm.js:221`: `{ n, total, text }`. `total` grows to the card's item count when that is larger (`llm.js:221`).
- `s.step`: the last step in the session. Set at `background.js:458`. Reset to `null` on a new goal (`background.js:372`).
- `p.card`: built when `view === 'card'` and there are SHOW lines (`llm.js:220`): `{ title: show[0], items: show.slice(1), src, task }`.
- `canNext`: `background.js:462`: `canNext: !p.done && !sel && (!!p.step || mode === 'auto' || mode === 'next')`. So a menu "What's next?" turn gets a Next button only when the model wrote a STEP tag.
- `pause`: `[PAUSE:auth]` is parsed at `llm.js:241` (`pause: /\[PAUSE:auth\]/i.test(body) ? 'auth' : null`). It is sent when `!p.done && (p.pause || map.authGate)` (`background.js:462`).
- `p.done`: `[DONE]` (`llm.js:242`). Sets `s.done` (`background.js:459`), which stops automatic turns and Next.

### 4.2 Auth gate

- `hasAuthGate()` (`content.js:276-284`): true for a visible `input[type="password"]` (`content.js:279`), a visible text input whose name, id, placeholder or label matches the OTP/TAC pattern (`content.js:274`), or a visible CAPTCHA element or iframe (`content.js:275`, `:283`).
- `buildMap` returns `authGate: hasAuthGate()`. The worker merges it with subframe maps at `background.js:75`.
- Pre-check (`background.js:380-386`): for modes `auto` and `next`, when `map.authGate` is set, the worker sends a `tt:say` with `pause: 'auth'`, the `authPause` text (`i18n.js:155`, Malay `:297`: "Complete sign-in, then press Next"), and `step`. It returns `{ paused: 'auth' }` without calling the model.
- Other modes call the model. The model is told to emit `[PAUSE:auth]` (`llm.js:90`).
- Page behaviour with `pause === 'auth'`: the Next button shows (`content.js:563`, `:566`). The bubble is kept when voice is off (`content.js:562`). The bubble does not fade (`content.js:820`, `:852`). ArrowRight sends Next (`content.js:926`).

### 4.3 Steps card

- Card kind: `cardSteps` when a step is set (`content.js:588-589`). The eyebrow reads "Steps" (`i18n.js:43`, Malay `:190`).
- Fact: `factOf` (`content.js:618`) returns "Step n of total" (`i18n.js:39`, Malay `:186`).
- Current row: class `now` when `c.items.length === s.step.total && i === s.step.n - 1` (`content.js:659`).
- Done count: `doneSet` (`content.js:613-617`) counts the steps before the current one as done when `items.length === total`.
- Ticks change only when the user clicks a row: `row.onclick` toggles `s.ticks` (`content.js:664`), then `saveCard` (`:582`).

### 4.4 The Next button

- The Next button is in the bubble only, not on the card. Button label: `submenuNext` (`i18n.js:154`, Malay `:296`).
- `content.js:563-566`: when `canNext` is true and no submenu watch is active, the button sends `{ type: 'tt:next-section' }`. With a submenu watch active, it calls `advanceSubmenu()`.
- The bubble is hidden when voice and captions are both off (`content.js:562`). Then there is no Next button. ArrowRight still works (`content.js:924-926`).
- Not found: a literal "Next step:" string in `tuntun/` (searched all `.js`, `.mjs`, `.md`, `.html` and `.json` files, excluding `qa/` and `results/`).

### 4.5 What Next sends

- Worker `background.js:644-647` sends `nextPrompt` (`i18n.js:29`): "I have completed that step. What is the next unfilled field or action on this page?". Malay: `i18n.js:177`.
- Mode `next`. The prompt does not name the step. The model sees the history only.

### 4.6 Step-completion watchers

- Not found: any `input`, `change` or `submit` listener in `extension/` that feeds the guide. `onchange` appears only in `popup.js:82-84` and `options.js:78` (settings).
- `content.js:929-935` (`click`): when the target is clicked, `clearMarks()` runs (`:933-934`). Nothing is sent to the worker. A click on a target that is not an element pointer does nothing (`:934`).
- `content.js:936-941` (`focusin`): same behaviour on focus.
- Submenu watch (`content.js:773-797`, `:709-716`): a `MutationObserver` (`:782`) and `mouseenter`, `focusin` and `transitionend` on the menu container. It only moves the marks to the next menu item.
- No code marks a step as done without a user click on a checklist row (`content.js:664`).

---

## 5. Pointer card rendering

### 5.1 Source line

- `sourceLine(src, { first, link })` (`content.js:543-556`):
  - Name: `t(lang, 'thisPage')` for page sources (`content.js:545`; `i18n.js:37` "This page", Malay `:184`). Otherwise `src.title`, or the hostname (`content.js:545`).
  - Date: for page sources, today's date (`content.js:546`, `new Date().toISOString().slice(0, 10)`). Otherwise `fmtDate(lang, src.date)`.
  - Template: `t(lang, 'sourceLine')` (`content.js:548`). `i18n.js:36`: "Source: {name} · {date}" with a middle dot (U+00B7). Malay `i18n.js:183`: "Sumber: ...".
  - Link: `sourceHref` (`content.js:541`) gives a link only for a `*.gov.my` URL that is not the page (`govUrl`, `content.js:509`).

### 5.2 Element or text pointer, no card

- The worker sets `src: p.card ? null : shownSrc` (`background.js:462`).
- `paintBubble` (`content.js:574`): `const foot = a.msg.src ? sourceLine(a.msg.src, { link: true }) : null;`.
- `bubble.js:114`: `if (s.foot) el.append(s.foot);`, so the source line is the last child of the bubble.
- Voice off and captions off: `paintBubble` hides the bubble and returns (`content.js:562`). No source line is drawn.

### 5.3 Card

- `background.js:450`: `if (p.card && shownSrc) p.card.src = shownSrc;`.
- `content.js:688`: `if (c.src) el.append(sourceLine(c.src, { first: !(href || total) }));`.
- The card's open button (`content.js:681`): `const href = govUrl(c.link?.url) || sourceHref(c.src);`. It opens a tab only on click.

### 5.4 Facts with no pointer

- `tt:say` with the same `present` object (`background.js:471` and `:517`). The page's `say` (`content.js:916-919`) calls `begin`, which uses the same bubble path.

### 5.5 Where `shownSrc` comes from

- `groundCheck` (`llm.js:301-331`) returns `src`:
  - `[SRC:S#]`: the listed source at that index (`llm.js:306-308`).
  - `[SRC:page]`: `{ page: true }` (`llm.js:310-317`, `okWith` at `:303`).
  - A listed URL: `{ url, date, page: false }` (`llm.js:318-325`, `listed` at `:304`).
  - An explain turn with the selected text: `{ page: true }` (`llm.js:326-328`).
  - No fact, no source tag: `src: null` (`llm.js:330-331`).
- `background.js:445-447`: `shownSrc` takes the title of the source the reply used. The title is shortened by `shortTitle` (`background.js:492-497`, 60 characters). The date is the worker's own date for that source, not the model's.

### 5.6 The `[SRC:page]` path

- `parseSrc` (`llm.js:148-158`): `PAGE_WORD` (`llm.js:146`) matches "page", "this page", "halaman ini" and similar. That gives `{ url: '', date, page: true }`.
- `parseReply` reads the tag at `llm.js:212` (`const src = parseSrc(srcRaw)`).
- `groundCheck` (`llm.js:310-317`): if `pageText` is given, it checks that every number in the SHOW lines and spoken text is in the page map text. If some number is not on the page but is in a listed source, the reply is re-pointed to that source (`listed(hit)`). Otherwise it returns `okWith(s)`.
- The worker passes `map.text` (`background.js:427`). The stream check passes `undefined` (`background.js:203`), so the stream never re-points.
- `okWith` (`llm.js:303`): a reply with no SHOW lines and a step or point is not grounded (`noShow`).

### 5.7 Placement

- Target box: `markBox()` (`content.js:457-460`) is the target rect plus `PAD = 6` (`content.js:376`). `targetRect` (`content.js:445-455`) covers elements (with their labels: `elementBox` at `:441-444`, `labelBox` at `:421-439`), text lines (`unionOfRanges`, `:413-419`), or the selection.
- The bubble gets the box and blockers: `content.js:573-576`. `box = markBox()` when the marks are up (`:573`), `blockers = pageRects(box)` (`:575-576`, `pageRects` at `:516-536`), and `follow: markBox` (`:576`).
- `layout` (`bubble.js:141-172`):
  - Order: above, below, then the two sides, the side with more room first (`bubble.js:149-151`).
  - Candidates: centred offsets 0, ±40, ±80, … ±240 px (`bubble.js:153`).
  - Cost: a hit on the box plus 8 px (`bubble.js:159`) is forbidden. A hit on a blocker plus 4 px adds a large cost (`bubble.js:161-162`).
  - Choice: the first candidate with zero cost (`bubble.js:164`), or the lowest cost (`bubble.js:165`).
  - Clamped to an 8 px margin (`bubble.js:147`, `:166`). Tail toward the marks (`bubble.js:168-169`).
- Follow: `follow()` (`bubble.js:174-179`) keeps the offset from the box. It runs every frame from the buddy tick (`bubble.js:194-195`, `buddy.js:52`), and on resize (`bubble.js:203`, `content.js:389`).
- No target: the bubble is centred at the top (`bubble.js:143` adds `centre`; `overlay.js:100`).
- Card: fixed at the bottom right, 16 px from the edges (`overlay.js:119`). Mini pill at the same corner (`overlay.js:151`). `placeCard` clears any inline position (`content.js:697-703`). The card never follows the target. The comment at `content.js:693` says so.
- Spec mismatch, stated as fact: `ux-spec.md:99` says "Docked top-right, 24 px from the right edge". The code uses the bottom right (`overlay.js:119`).

---

## 6. Reply length

### 6.1 System prompt rules

Source: `llm.js:81` (`systemPrompt(lang)`). Rules as they read:
- `llm.js:86`: "Reply in ${language}, 1-2 short sentences."
- `llm.js:98`: "Every reply has two parts. First, [SHOW:...] tags: the text that stays on screen. Then, after the tags, what you say aloud: 1-2 short sentences that may add friendly context."
- `llm.js:98`: "The spoken part only repeats or softens SHOW: it adds no figure, exception or advice that SHOW lacks."
- `llm.js:99`: "When you only point and state no fact, SHOW is 6 words or fewer."
- `llm.js:100`: "When you state a fact, SHOW carries it: the first SHOW line is a short title and each next line is one fact". Also: "Give only what was asked".
- `llm.js:100`: steps go in SHOW, one line per step, without "Step 1:" prefixes.
- `llm.js:93`: `[STEP:<n>/<total>:<what to do now>]`.
- `llm.js:113`: layout: source tag, view tag, SHOW lines, then 1-2 spoken sentences, then STEP and DONE, then POINT last.
- Examples: `llm.js:41-60` (English), `llm.js:61-78` (Malay).
- Not found: `max_tokens`, `max_completion_tokens` or any token limit in `extension/` or `proxy/` (the chat body at `llm.js:354-355` has model, messages and stream only). `proxy/wrangler.toml:11` sets `CHAT_REASONING_EFFORT = "low"`.

### 6.2 Post-processing

- `cleanText` (`llm.js:133-143`): removes web addresses (`URLS`, `llm.js:128`), empty parentheses, extra spaces, and a preposition left at the end of a sentence (`BAD_END`, `llm.js:129`, up to three passes).
- `parseReply` (`llm.js:185-244`):
  - SHOW lines pass through `cleanText` and lose a leading "Step n:" or "Langkah n:" (`llm.js:190-191`).
  - `const spoken = cleanText(text);` (`llm.js:209`).
  - `syncShowWithSpeak(show, spoken)` (`llm.js:210`, function at `:161-171`) appends any amount, percentage, duration or date from the spoken text that SHOW lacks. The token regex is `C8_TOK` (`llm.js:158`).
  - `const speak = spoken || show.join(' ');` (`llm.js:211`).
  - `showText: show[0] || speak` (`llm.js:227`).
- `TAGS` (`llm.js:117`) removes tags from the spoken text.
- `REFUSAL` (`llm.js:119`): a reply that says it could not find the answer is marked `noSrc` (`llm.js:243`). `groundCheck` returns `ok: false` (`llm.js:302`). The worker then runs `notFound` (`background.js:440-441`).
- `firstSentence` (`llm.js:250-256`) gives the first complete sentence for speech streaming. The worker feeds it at `background.js:200-206`.
- Length caps in code: intent 100 characters (`llm.js:195`), task 50 (`llm.js:207`), submenu 80 (`llm.js:240`), card title 60 (`background.js:492-497`), question 500 (`background.js:20`, `:627`). Not found: any cap on SHOW lines or on the spoken text.

---

## 7. Voice end of speech

Constants at `offscreen.js:4`:

| Name | Value | Used at |
|---|---|---|
| `SILENCE_MS` | 1200 | `offscreen.js:59`: silence after speech ends the recording |
| `RMS_SPEECH` | 0.01 | `offscreen.js:57`: a frame above this counts as speech |
| `NO_SPEECH_MS` | 8000 | `offscreen.js:60`: no speech after this ends the recording |
| `MAX_TOGGLE_MS` | 15000 | `offscreen.js:62`: maximum for Alt+T recording |
| `MAX_HOLD_MS` | 60000 | `offscreen.js:62`: maximum while Space is held |
| `TICK_MS` | 50 | `offscreen.js:50`, `:63`: level check every 50 ms |

- `getUserMedia` timeout: 8000 ms (`offscreen.js:19`, `:26`).
- `startMeter` (`offscreen.js:43-64`) runs the loop. Each tick posts `rms` (`offscreen.js:56`). The stop rules are at `offscreen.js:58-62`:
  - `if (vadOn && !holding)`: silence stop after speech (`finish('silence')`, line 59), or no-speech stop (`finish('nospeech')`, line 60).
  - Max stop (`finish('max')`, line 62).
- `vadOn` comes from `start({ vad })` (`offscreen.js:33`). The worker sends `vad: m.mode === 'toggle'` (`background.js:610`). The page always sends mode `toggle` (`ask.js:148`).
- Space held: `ask.js:207` sends `tt:rec-hold`. Worker `background.js:615` calls offscreen `hold()` (`offscreen.js:67`), which sets `holding = true`. So the silence stop is off during the hold.
- Other stop reasons: Space released (`ask.js:210`, reason `release`), blur (`ask.js:212`, `blur`), Alt+T while listening (`ask.js:76`, `command`), dock Speak (`ask.js:57`, `dock`), stop button (`ask.js:150`, `click`).
- No-speech: `finish` skips the blob (`offscreen.js:88`) and the worker shows `nospeech` (`background.js:259`).
- Silence and max stops send the recording to speech-to-text (`background.js:260-261`). `tt:stopped` tells the page to show thinking (`background.js:260`, `ask.js:267-271`).
- The blob is base64 in the `rec-done` message (`offscreen.js:89-91`). It is not stored.
- The page's meter threshold is 0.008 (`bubble.js:192`). It affects only the bars.

---

## 8. Tests, mocks, and `npm test`

### 8.1 `npm test`

`package.json:1` runs these in order with `&&`:
redact, parse, sources, pcm, guide, text, lang, answer, grounded, stream, motion, voice, menu, card, ui, check-connection, settings-link, then `node proxy/test.mjs`.

Not in `npm test`: `tests/observe.test.mjs`, `tests/placement.test.mjs`, `tests/submenu.test.mjs`, `tests/screens.mjs` (writes PNGs into `qa/screens/`), `tests/latency.mjs` (`npm run latency`, real ILMU through the proxy), and `tests/calls-report.mjs` (`npm run calls`).

`pcm.test.mjs` runs offline unless `--live` is given (`tests/pcm.test.mjs:1-2`).

`npm test` needs Playwright and Chromium for most files. `proxy/test.mjs:1` runs `wrangler dev`.

### 8.2 Harness

- `tests/_harness/launch.mjs:11-24` (`launchWithExtension`): Playwright `launchPersistentContext`, `channel: 'chromium'` (line 15), `--load-extension` (line 17).
- `tests/_harness/onpage.mjs:9-13` (`prepare`): sets `provider: 'mock'` and `ttTest: true` (open shadow root, `ask.js` and `content.js` tests rely on it).
- `tests/_harness/onpage.mjs:19-29` (`command`): calls `self.tt.onCommand` (line 22), then sends the key-up of T (line 26). A held Alt+T is `command(..., { hold: true })`.
- Helpers in `onpage.mjs`: `overlay` (line 37), `askTyped` (line 96), `waitOverlay` (line 104), `pageRects` (line 109).

### 8.3 How the mock works

- With `provider === 'mock'`, `llm.js` returns before any network call. Branches: `chat` (`llm.js:337-352`), `pack` (`llm.js:398-402`), `transcribe` (`llm.js:420-423`), `speech` (`llm.js:436-443`), and `speechStreamRequest` (`llm.js:456`, returns `null`, so no streamed speech in the mock).
- Chat mock: replies come from `mockScript[mockIndex]`, and `mockIndex` increases (`llm.js:340-344`). The reply is sent to `onDelta` in pieces of `mockChunk` (default 9) characters (`llm.js:346-350`).
- Transcript: `mockTranscript` (`llm.js:423`). Pack: `mockPack` (`llm.js:399`, returned at `:402`). Speech: a generated WAV, with the text logged in `mockTtsLog` (`llm.js:436-443`).
- Worker: `getPackFor` (`background.js:303`, `:308`). The mock does not cache packs (`background.js:318-320`, the cache write is skipped when `mock` is set).
- No key is needed in the mock path. `headers()` (`llm.js:23-29`) is used only by real calls.
- Example setup: `card.test.mjs:41`: `setLocal({ mockIndex: 0, mockChatLog: [], mockScript: [reply], mockPack: PACK, voiceOn: true })`.
- Proxy test: `proxy/test.mjs:23` (mock ILMU HTTP server) and `:54` (listen).

### 8.4 Tests that touch the topics

| Topic | Where |
|---|---|
| Esc ends marks and bubble, keeps the checklist | `answer.test.mjs:108-111`; `card.test.mjs:69-71`; `motion.test.mjs:154-156` |
| Menu cancel (Esc, right-click, centre release) | `menu.test.mjs:104-152` (menu only, no turn) |
| Menu "What's next?" asks the next-step question | `menu.test.mjs:66-72` |
| Auth gate: pause, Next, resume | `guide.test.mjs:158-196` (`:189`, `:193`, `:196`) |
| SPA route change, bubble with Next stays up | `guide.test.mjs:198-209` |
| Automatic turn, AUTO_CAP, doc dedupe | `guide.test.mjs:158-161` (header comment) |
| Card follows navigation | `card.test.mjs:73-77` |
| Steps card | `card.test.mjs:129-142`; `answer.test.mjs:115-116` |
| Source line text | `answer.test.mjs:87`, `:100`; `grounded.test.mjs:92`, `:97`, `:101`, `:120`, `:154`; `card.test.mjs:54` |
| Placement | `placement.test.mjs:1-4` (not in `npm test`) |
| Tag parsing, PAUSE, S17 selection, step prefixes | `parse.test.mjs:110-113`, `:118-122`, `:148-155` |
| Voice: Alt+T, meter, silence, Space held, Esc, no speech, mic blocked | `voice.test.mjs:1-3` (header) |
| Streaming speech and chat | `stream.test.mjs:1-4` (local mock ILMU that streams) |
| Latency with real ILMU | `latency.mjs:1-3` (not in `npm test`) |

Not found in `tests/`: a test that cancels a running turn, a test that closes a tab during a turn, a test that sends `tt:rec-cancel` while a turn runs, and a test that checks the stop of an in-flight fetch. Searched: `rec-cancel`, `tt:cancel`, `tabs.remove`, `close()`, `reload(`, `cancel`.

---

## 9. ux-spec.md sections

| Topic | Section and lines |
|---|---|
| Alt+T press and hold; cancel rule | §3, `ux-spec.md:53-61`. Line 61: "Alt+T during listening = stop and send. Alt+T during thinking or answering = cancel and start a new ask. Esc cancels anything except a kept card." |
| Menu cancel | S04c, `ux-spec.md:74` |
| "What's next?" question | S04, `ux-spec.md:73` |
| Status words per event | S07, `ux-spec.md:79-88` (table rows at 83-87) |
| Bubble and marks timing, Esc | S10, `ux-spec.md:94` |
| Target placement | S09, `ux-spec.md:93` |
| Bubble with no target | S10b, `ux-spec.md:95` |
| Card, source line, Esc does not close | S11, `ux-spec.md:99-106`; source line item 5 at `:105`; Esc at `:106` |
| Card ticks | S12, `ux-spec.md:107` |
| Steps card | S14, `ux-spec.md:109` |
| Card follows navigation | `ux-spec.md:110` |
| Page changed, auto-continue | S15, `ux-spec.md:113` |
| Not found | S16, `ux-spec.md:114` |
| Error bubbles | `ux-spec.md:126` ("stay until Esc, the next Alt+T, or 10 s") |
| Card placement below the header | §5, `ux-spec.md:132` |
| Text rules: SHOW 6 words, SPEAK 1-2 sentences | §6, `ux-spec.md:136` |
| Auth pause | Not found. No section defines a sign-in pause. Searched for "auth", "sign-in", "PAUSE" and "pause". "login" appears only at `:93` and `:132`, in other contexts. |

---

## 10. Not found

Searched in `tuntun/extension/` unless noted.

- `AbortController` in `background.js`, `content.js`, `ask.js`, `bubble.js`, `llm.js`. Only `offscreen.js:124, 129, 192`.
- `webNavigation` and `tabs` permissions: not in `manifest.json:8`.
- `tabs.onUpdated`, `tabs.onActivated`, `tabs.onReplaced`: not found.
- `pagehide`, `beforeunload`, `unload`, `visibilitychange`: not found in the page scripts.
- `input`, `change`, `submit` listeners that feed the guide: not found.
- Literal "Next step:" string: not found in `tuntun/`, outside `qa/` and `results/`.
- A sender of `stopPlay`: not found (`offscreen.js:10` and `:109` only).
- `tt:reset` or a UI caller of `reset()`: not found.
- Token limit (`max_tokens`) in `extension/` or `proxy/`: not found.
- Code that reads `prompts/*.md` at runtime: not found in `extension/` or `tests/`.
- Auth pause section in `docs/ux-spec.md`: not found.
- Audio playback in `content.js`, `ask.js` or `bubble.js`: not found.
- A test that cancels a running turn: not found (see 8.4).

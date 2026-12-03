# 01: HeyClicky Chrome extension v0.6.6, what it does alone and what it needs from the app

Method: direct reading of `targets/heyclicky-ext/` plus REA static Evidence `ev_e7155d55…cf6b` (retained at `~/.cache/rea/evidence/975a79e5….json`, summary in `findings/rea-heyclicky-ext.json`). All `file:line` refs are in `targets/heyclicky-ext/`. Quotes are at most 3 lines. Desktop app not analyzed.

## Answer (5 lines)
1. Alone, the extension can't do anything useful: its only source of work is `{type:'command'}` messages from the native host `com.heyclicky.browser` (background.js:58, 75-76).
2. Everything that touches a page runs in the extension through `chrome.debugger`: tabs, accessibility snapshot, tab screenshot, clicks, typing, JS eval, uploads, downloads, tab groups, glow and cursor (core.mjs:540-992).
3. What's missing is the brain: no model call, no network request, no auth, no mic or audio code (REA finds one request, a local `fetch(file)` at popup.js:236).
4. The app supplies the planner and model loop, voice, the turn and owner IDs, the progress line ("say"), group titles, cursor colour, file bytes for uploads, and the user prompts for hand-backs (inferred from the fields it reads, core.mjs:540-560, 1326-1345).
5. A browser-only version means keeping this executor and replacing the native port with an in-extension agent loop that calls a model API directly, plus voice capture in an extension page or offscreen document. That design is inferred, not observed.

## 1. What the extension does alone vs. delegates; native messaging protocol
Observed:
- Host name: `chrome.runtime.connectNative('com.heyclicky.browser')` (background.js:58). Reconnects every 30 s through an alarm (background.js:240-242), and also on startup and install (background.js:244-250).
- No content scripts and no host permissions. Permissions are only `debugger, tabs, nativeMessaging, storage, alarms, tabGroups, downloads` (manifest.json:11-19).
- Stable per-profile ID: a `profileId` UUID kept in `storage.local` (background.js:55-57).

Extension to host:
| type | shape | where |
|---|---|---|
| `hello` | `{type:'hello', protocol:1, profileId}` | background.js:81 |
| `result` | `{type:'result', id, result}` or `{type:'result', id, error:string}` | background.js:76-77 |
| `stop` | `{type:'stop'}`, sent after the user presses Stop in the popup | background.js:176-180 |
| `openApp` | `{type:'openApp'}`, asks the helper to open the app. Without a helper it falls back to the `heyclicky://settings/browser` link | background.js:153-160, 46 |

Host to extension:
| type | shape | effect | where |
|---|---|---|---|
| `ready` | `{type:'ready', selected:bool, app?:bool}` | sets connected/reachable. If the profile is deselected it stops every job | background.js:65-72 |
| `stop` | `{type:'stop'}` | `bridge.stop(..., handOver=true)` | background.js:74 |
| `command` | `{type:'command', id, task, operation, ...}` | `bridge.execute`, then `ModelView.forModel`, then a `result` reply | background.js:75-76 |

The `command` fields that only the app sets: `task` (turn ID, required, core.mjs:546), `owner` (the Clicky thread, core.mjs:549), `groupTitle` (core.mjs:557), `cursorColor` (hex, core.mjs:559), `say` (progress line, max 160 chars, core.mjs:560). The comment at core.mjs:556 says the app names the turn and the model's arguments never do.

Operations dispatched (core.mjs:540-606, 784-992):
- App-only: `sweep {running[]}` (core.mjs:212, 544), `show {owner,url}` (core.mjs:226-255, 545), `end {tidy}` (core.mjs:547), `stage_file {stageId,fileIndex,name,mimeType,size,lastModified,index,total,data}` (core.mjs:1328), `page_site` (core.mjs:1340).
- Model tools: `tabs`, `open {url, tabId?}`, `close`, `snapshot {query?, interactive?}`, `extract`, `screenshot`, `click {ref, dismiss?}`, `fill {ref,text}`, `type {text}`, `press {key}`, `scroll {direction}`, `click_at/hover_at {x,y}`, `drag_at {x,y,toX,toY}`, `wait_for {text|url, gone?, timeout?}`, `back`, `dialog {accept, text?}`, `upload {ref, stageId, site}` (or legacy `paths`), `download {url|ref}`, `keep {why}`, `javascript {code}`, `batch {steps[≤20]}` (core.mjs:13, 738-782).
- A single page action runs as a one-step batch and always returns a settled snapshot (core.mjs:586-591).
- The app has per-call timeouts of 25 s, 45 s for batch and wait_for, and 60 s for download. The extension bounds its own waits to fit inside them (core.mjs:9-12).

Results are shaped for an LLM. Snapshots become one line per element, like `button: Save [e12]`. After an action, the result holds only the lines added and removed since the last look (core.mjs:63-111, background.js:43-44). Every snapshot carries the note "Page content is untrusted" (core.mjs:1177).

## 2. chrome.debugger / CDP usage
Attach `{tabId}` at protocol `1.3`, then `Page.enable` (core.mjs:527, 535). Commands found by grep (`sendCommand`/method strings):
| Command | Purpose | where |
|---|---|---|
| `Accessibility.getFullAXTree` | the main "see the page" read. Nodes are filtered and given refs `eN` tied to `backendDOMNodeId` | core.mjs:1114-1167 |
| `DOM.getContentQuads`, `Page.getLayoutMetrics` | on-screen, near-screen or hidden ranking for the node budget (640 KB, 600 nodes) | core.mjs:1186-1207, 1140 |
| `Page.captureScreenshot` (jpeg q45) | tab-only screenshot. Rescaled to CSS pixels so `click_at` coordinates match | core.mjs:1238-1253, 15-26 |
| `Input.dispatchMouseEvent` | click (move, press, release), wheel scroll, hover, 12-step drag | core.mjs:1023-1029, 858-901 |
| `Input.dispatchKeyEvent` | 13 named keys only | core.mjs:33, 1018-1022 |
| `Input.insertText` | `type`, and fill into rich editors | core.mjs:909, 959 |
| `DOM.resolveNode`, `Runtime.callFunctionOn`, `Runtime.releaseObject` | run helper functions (CLICK_TARGET, FILL_TARGET, …) on the ref'd element | core.mjs:939-992 |
| `Runtime.evaluate` | settle probe, focused-field check, `javascript` tool (`userGesture:true`, 15 s cap), extract, overlay probe, glow/cursor | core.mjs:906, 921, 1062, 1173, 1277, 1435 |
| `Page.createIsolatedWorld`, `Page.getFrameTree` | the "HeyClicky" isolated world for the cursor, extract, and upload bytes | core.mjs:1283-1293 |
| `Page.handleJavaScriptDialog` | answer alert, confirm or prompt | core.mjs:815 |
| `Page.setInterceptFileChooserDialog`, `DOM.setFileInputFiles`, `DOM.describeNode` | upload with no OS file dialog | core.mjs:1376-1428 |
| `Page.setWebLifecycleState {active}`, `Emulation.setFocusEmulationEnabled`, `Network.enable` | wake throttled background tabs; track non-GET fetch/XHR so "saving" finishes | core.mjs:1035-1044, 440-457 |

Events it listens to: `Page.frameNavigated` and `navigatedWithinDocument` (expire refs), `javascriptDialogOpening/Closed`, `fileChooserOpened`, and `Network.*` (background.js:185-195).

Other behavior:
- Clicks are hit-tested with `elementFromPoint`. A covered element is refused. With `dismiss:true` the extension tries Escape, then the overlay's close button (core.mjs:1468-1497, 963-983).
- Only http(s) pages without URL credentials are allowed, and incognito is refused (core.mjs:2-8, 517).

## 3. Cursor and glow
Observed:
- `mark.js` and `bubble.js` are not page overlays. They draw the brand mark and the chat bubble on the extension's own popup and welcome pages (mark.js:1-5, bubble.js:1-2; imported at popup.js:1, welcome.js:1-2).
- The in-page cursor, bubble and glow are one function string, `PRESENCE` (core.mjs:1599-1716). It's injected with `Runtime.evaluate` in the HeyClicky isolated world, so page scripts can't read it (core.mjs:1273-1281, 1250-1254 comment). No content script is involved.
- Elements: a `<heyclicky-cursor>` host, `position:fixed`, `z-index:2147483647`, `pointer-events:none`, `aria-hidden`, with a **closed** shadow root (core.mjs:1604-1607).
- Glow: two full-viewport layers with a rotating conic gradient, masked to the window edges (2 px ring plus 34 px blurred band). It pulses and respects `prefers-reduced-motion` (core.mjs:1608-1632).
- Cursor: a tilted SVG triangle plus a bubble whose words appear one at a time. Positioned with `transform: translate(x,y)` in viewport CSS pixels, gliding over 240 ms with a ripple on click (core.mjs:1650-1714, LIMITS.cursorGlide at core.mjs:12).
- Coordinates come from the target element's centre via CLICK_TARGET or POINT_TARGET, or from model-given screenshot pixels (core.mjs:1255-1264, 985-986).
- Redrawn on every tab call, so it survives navigation (core.mjs:826-828, 1266-1272).
- Hidden during `screenshot` so the model never sees it (core.mjs:830-839, 1718-1719), and removed at turn end (core.mjs:178, 1720).
- The colour comes from the app's `cursorColor` (core.mjs:559). A popup toggle `cursorOverlay` turns the cursor off and keeps the glow (popup.js:248-249, background.js:211-217).

## 4. Jobs, tab groups, stop, downloads, secrets
Jobs and tabs:
- `task` is one turn and `owner` is the Clicky thread. Tabs belong to owners, so a later turn finds them again (core.mjs:116-123).
- New tabs open unfocused next to the user's tab, in a blue tab group titled by the app (core.mjs:38-44, 624-737).
- A user tab the job acts on is "claimed" into the group and put back at turn end (core.mjs:325-396).
- At turn end, tabs that weren't `keep`-ed close, and the group collapses (core.mjs:164-211, 397-403). `keep` takes `why: result|waiting` (core.mjs:265-276).
- State persists in `storage.session` and is carried across extension updates (background.js:12-26, 225-236).
- One running Clicky can't take another's tab (core.mjs:306-324).

Stopping, which can come from four places:
- the popup Stop button, which hands the tabs over to the user and notifies the app (background.js:176-180)
- the app's `stop` (background.js:74)
- the native port dropping (background.js:59-61)
- the user cancelling Chrome's "debugging this browser" bar (`canceled_by_user` makes it a hand-over, core.mjs:413-416). The welcome page tells users this (welcome.html:55).

A stopped task's next call throws with the reason (core.mjs:434).

Downloads:
- The `download` op saves to `Downloads/HeyClicky/<slug>/` through `onDeterminingFilename` (core.mjs:467-472, 1295-1321, background.js:205-209).
- A page-started download is credited to the task whose input came within the previous 10 s, and reported in its next result (core.mjs:459-466, 486-500).
- Files Chrome flags as dangerous are left for the user (core.mjs:58, 482).

Secrets hand-back (observed):
- `fill` refuses `type=password` and `autocomplete` values `one-time-code`, `cc-number` and `cc-csc`, with the message "Enter passwords, verification codes and payment details yourself." (core.mjs:1547).
- `type` refuses a focused password field (core.mjs:906-907).
- Hand-back works through `keep why:'waiting'` plus the app-issued `show`. Per the comment at core.mjs:226, `show` is the app's "Open page" button on a step handed back to the user (sign, pay, close a pop-up). It brings that tab to the front.
- Uploads: the app sends the file bytes in chunks. It asks the user to approve the site from `page_site`, and the upload is refused if the page moved to another site (core.mjs:1326-1345, 1380-1385).
- Inferred: the hand-back message itself ("please type your code") is shown by the app, because the extension has no UI for it beyond the popup's job cards (popup.js:66-114).

## 5. Network endpoints, model calls, auth
Observed:
- REA's application graph has 5 "endpoint" candidates. 4 are `chrome.storage` keys (`cursorOverlay` ×2, `clickyTabs`, `profileId`). The 5th is `fetch(file)` at popup.js:236. REA semantic graph node kinds show `request: 1`.
- That one fetch reads the extension's own `background.js` and `core.mjs` for a diagnostic (popup.js:234-238).
- grep finds no `WebSocket`, `XMLHttpRequest`, or model or vendor API calls. The only hits for `openai`, `anthropic` or `claude` are comments (core.mjs:914, 1108).
- grep finds no `getUserMedia`, `tabCapture`, `offscreen` API use or audio code. The `offscreen` hits are `OffscreenCanvas` for screenshot scaling (core.mjs:16-20).
- The only URLs are links to heyclicky.com and its privacy page (popup.html:28, popup.js:195, welcome.html:31) and the update URL (manifest.json:2).
- Auth: none in the extension. The trust boundary is the native-messaging host allowlist, which lives in the host manifest on disk, not in this package. `ready.selected` gates by Chrome profile (background.js:65-69). Internal messages are accepted only from the extension's own pages (background.js:163).

## 6. What could run with no desktop app
Observed, as code that needs nothing from the app except a command:
- the full CDP executor (snapshot, extract, screenshot, click, fill, type, keys, scroll, drag, JS, dialogs, uploads from bytes, downloads)
- tab-group and job bookkeeping, stop handling, glow and cursor, and the popup UI (sections 2-4)

Observed, as things the app supplies today:
- the stream of commands and their IDs (`task`, `owner`, `id`)
- the progress text `say`, the group title, the cursor colour (core.mjs:546-560)
- upload bytes and the user's yes for the site (core.mjs:1326-1345)
- turn end and sweep after a restart (core.mjs:212-228, 547)
- the "Open page" hand-back (core.mjs:226)

Inferred, not visible in the extension:
- **Model calls and planning.** `ModelView` formats results "for the model" (background.js:43), yet the extension makes no network call, so the model loop runs in the app or the app's backend.
- **Voice.** There's no mic or audio code. The welcome page says "ask HeyClicky, by voice or text" (welcome.html:50), so voice lives in the app.
- **Desktop screenshots.** The extension captures only the tab viewport (core.mjs:1243). Any whole-screen view and the desktop cursor overlay would come from the app (the comment at core.mjs:558 says "the same Clicky as their Mac").
- **File access.** The extension "never touches the disk", and the app reads and checks files (core.mjs:1322-1327).

Browser-only replacement (inference). Each piece comes from MV3 APIs:
- an agent loop in the service worker or a side panel that calls an LLM with `fetch` and an API key or proxy, feeding these same tool results
- voice through `getUserMedia` in an extension page or offscreen document, with STT/TTS through an API or the Web Speech API
- a hand-back prompt UI in a side panel or popup
- uploads through an `<input type=file>` the user picks in the extension's own UI

## Unknowns
- The tool schema and system prompt the app gives the model. Only the extension-side argument checks are visible.
- Who builds `say` and `groupTitle`: the model or app code. The extension only says "the app" (core.mjs:556-560).
- The native host binary, its manifest and its allowlist. They're part of the desktop install, which is out of scope.
- Whether the model runs locally or on HeyClicky servers. Nothing in the extension shows it.
- `interactive` snapshots are marked not offered to agents yet (core.mjs:1107-1108). Which tools the app exposes now is unknown.
- REA semantic coverage is partial: 9,671 semantic unknowns, `graph.coverage.status: partial` (rea-heyclicky-ext.json summary). The claims above rest on direct reading, with REA as a cross-check for network requests.

# 02: HeyClicky capability matrix, desktop vs. Chrome MV3 extension only

Sources: `vendor/clicky` at commit `e71105c` (MIT, `git log -1`), heyclicky.com home, /terms and /privacy (fetched 2026-12-02), developer.chrome.com reference pages linked per row. Paths below are relative to `vendor/clicky/leanring-buddy/` unless they start with `worker/`.

## Verdict
1. **Can do, inside Chrome tabs:** the full talk loop. Hold-to-talk while a page has focus, mic, streaming STT, a screenshot of the visible tab, the Claude call, spoken reply, and a blue cursor that flies to the point and draws on the page.
2. **Can do, agents:** act in web pages with `chrome.debugger` (CDP Input/DOM/Page), plus connected apps and metering on a server. HeyClicky's own extension does this but sends everything to the desktop app over native messaging (privacy §6).
3. **Partial:** whole-screen or other-monitor capture works only after a picker dialog, and the stream id is single-use. The global hotkey fires on key-down only, Ctrl+Shift+[0-9] by default, and has no release event, so outside Chrome it can only toggle.
4. **Cannot do:** draw or point outside the browser viewport, show overlays on `chrome://` pages, type dictation into other desktop apps, or drive the mouse and keyboard outside Chrome. These need a native host, so the product stops being browser-only.
5. **Net:** a browser-only "Clicky for websites" is feasible. "Clicky for your whole computer" is not.

## Capability matrix

Legend: **F** = Full, **P** = Partial, **N** = None, **?** = untested (see Unknowns).

| # | Capability (source of claim) | (a) Clicky desktop, file:line | (b) MV3 equivalent | (c) | (d) Exact limit + source |
|---|---|---|---|---|---|
| 1 | Push-to-talk hotkey, hold to talk (terms §1; AGENTS.md "ctrl+option") | Listen-only CGEvent tap on flagsChanged/keyDown/keyUp, `GlobalPushToTalkShortcutMonitor.swift:37-83`. Default `ctrl + option`, `BuddyDictationManager.swift:95`, `:28-29` | `chrome.commands` with `"global": true`. While a page has focus, a content script listens for `keydown`/`keyup` | P | Shortcuts must include Ctrl or Alt. Ctrl+Alt is not allowed. A global shortcut's suggested key is limited to `Ctrl+Shift+[0..9]`. ChromeOS has no global commands. The only event is `onCommand`, with no key-up, so hold-to-talk outside a focused page is impossible and becomes a toggle. https://developer.chrome.com/docs/extensions/reference/api/commands |
| 2 | Mic capture (terms §1 "Hear you") | `AVAudioEngine` tap, `BuddyDictationManager.swift:514-555`. Mic level drives the waveform, `:687-717` | `getUserMedia` in an offscreen document (reason `USER_MEDIA`) or in the side panel | P? | Only one offscreen document can be open at a time. The only extension API inside it is `runtime`. https://developer.chrome.com/docs/extensions/reference/api/offscreen. Who shows the mic permission prompt is untested (Unknowns). |
| 3 | Speech-to-text | AssemblyAI v3 websocket, 16 kHz PCM16, `u3-rt-pro`, `AssemblyAIStreamingTranscriptionProvider.swift:111-112`, `:437-461`. Token from the Worker, `worker/src/index.ts:82-107`. Fallbacks: OpenAI upload, `OpenAIAudioTranscriptionProvider.swift:66`, and Apple Speech, `AppleSpeechTranscriptionProvider.swift:44` | The same WebSocket from an offscreen doc or the service worker. Or Web Speech `SpeechRecognition` | F | A WebSocket keeps the service worker alive (Chrome 116+). Otherwise the SW stops after 30 s idle. https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle. Web Speech may send audio to a server unless `processLocally` is set. https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API |
| 4 | Screenshot of what the user sees | ScreenCaptureKit, every display, own windows excluded, `CompanionScreenCaptureUtility.swift:30-45`, `:81-97` | `chrome.tabs.captureVisibleTab` | F (tab) | Captures only the visible area of the active tab. Needs `<all_urls>` or `activeTab`. Can capture `chrome:` pages only with `activeTab`. Max 2 calls/s (`MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND`). Default format JPEG. https://developer.chrome.com/docs/extensions/reference/api/tabs, https://developer.chrome.com/docs/extensions/reference/api/extensionTypes |
| 5 | Capture across monitors and other apps (AGENTS.md "multi-monitor") | Loops over `SCShareableContent.displays` and puts the cursor screen first, `CompanionScreenCaptureUtility.swift:60-68`, `:72-123` | `getDisplayMedia` in an offscreen doc (`DISPLAY_MEDIA`), or `chrome.desktopCapture.chooseDesktopMedia` | P | A picker dialog always appears. The `streamId` "can be used only once and expires after a few seconds". https://developer.chrome.com/docs/extensions/reference/api/desktopCapture, https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture. Keeping the stream open avoids repeated pickers but keeps a sharing indicator on screen (Unknowns). |
| 6 | Tab capture without a picker | n/a | `chrome.tabCapture.getMediaStreamId` + offscreen doc | P | Works only on a tab where the extension was invoked (activeTab). https://developer.chrome.com/docs/extensions/reference/api/tabCapture |
| 7 | Vision model call | Claude Messages API, streamed, `max_tokens` 1024, `ClaudeAPI.swift:101-148`, via Worker `/chat`, `worker/src/index.ts:51-80` | `fetch` to the same Worker from the SW, offscreen doc or side panel | F | Needs `host_permissions` for the Worker origin. Content-script fetches stay same-origin. https://developer.chrome.com/docs/extensions/develop/concepts/network-requests. The SW is stopped if a `fetch()` response takes more than 30 s to arrive (lifecycle page above). |
| 8 | Spoken reply (TTS) | ElevenLabs `eleven_flash_v2_5` via `/tts`, played with `AVAudioPlayer`, `ElevenLabsTTSClient.swift:33-65`. Fallback `NSSpeechSynthesizer`, `CompanionManager.swift:761-766` | `<audio>` in an offscreen doc (`AUDIO_PLAYBACK`) or the side panel. `chrome.tts` as fallback | F | An `AUDIO_PLAYBACK` offscreen doc closes after 30 s with no audio (offscreen page). `chrome.tts` uses SAPI 5 on Windows. https://developer.chrome.com/docs/extensions/reference/api/tts |
| 9 | Cursor overlay that flies to a point | Transparent, click-through window at `.screenSaver` level on every screen, `OverlayWindow.swift:14-29`. Bezier flight, `:456-560` | Content script with a `position:fixed` element and `pointer-events:none` | P | Runs only in web pages that match the host permissions. Match-pattern schemes are only http, https and file. https://developer.chrome.com/docs/extensions/develop/concepts/match-patterns. activeTab does not grant `chrome://` pages. https://developer.chrome.com/docs/extensions/develop/concepts/activeTab. The overlay lives in the page DOM, so it cannot leave the viewport (https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts). |
| 10 | Buddy follows the mouse | Polls `NSEvent.mouseLocation` every 16 ms, `OverlayWindow.swift:411-443` | `mousemove` in the content script | P | The page only gets mouse events while the pointer is over it (same DOM limit as row 9). |
| 11 | Drawing on screen (site: "draws right on your screen") | Not in the open-source repo. `Select-String draw *.swift` finds only image resizing (`ElementLocationDetector.swift:304-309`) and the menu-bar icon (`MenuBarPanelManager.swift:74`) | Canvas or SVG overlay from a content script | P | Same limits as row 9. |
| 12 | Response bubble, waveform, spinner | `CompanionResponseOverlay.swift:76-93`, `OverlayWindow.swift:709-770` | Content-script overlay, or the side panel | F | `sidePanel.open()` only works in response to a user action. https://developer.chrome.com/docs/extensions/reference/api/sidePanel |
| 13 | Control panel (menu bar) | `NSStatusItem` + `NSPanel`, `MenuBarPanelManager.swift:63-199` | Action popup or `chrome.sidePanel` | F | Same as row 12. |
| 14 | Dictation typed into any app (terms §1) | Not in the open-source repo | Content script inserts text into the focused editable element, or CDP `Input` | P | Web pages only. CDP domains are limited to the documented list (includes Input, DOM, Page). https://developer.chrome.com/docs/extensions/reference/api/debugger |
| 15 | Agents that act in the browser (privacy §6) | n/a. HeyClicky ext requests `debugger`, `tabs`, `nativeMessaging`, `tabGroups`, `downloads`, `alarms`, `storage`, `targets/heyclicky-ext/manifest.json:11-19` | `chrome.debugger` (CDP Input/DOM/Accessibility/Page) and `chrome.scripting` | F | Enterprise `runtime_blocked_hosts` blocks attach (debugger page). An active debugger session keeps the SW alive (Chrome 118+, lifecycle page). Privacy §6 says users can stop agents "from Chrome's debugging bar", so a visible bar appears. |
| 16 | Agent "brain" / orchestration | n/a | Extension SW + server LLM loop | F | HeyClicky's extension "communicates only with the heyclicky app on your computer, through Chrome's native messaging" (privacy §6). A browser-only version has to move that loop to the server or the SW. |
| 17 | Drive the computer: mouse and keys in other apps (site "max" plan; privacy §3) | Accessibility is used only to resize windows, `WindowPositionManager.swift:188-249`. No click injection in the repo | None. Native messaging would be needed | N | A native host is a separate installed program registered in the Windows registry, so the product is no longer browser-only. https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging |
| 18 | Agents read and write local files (privacy §3) | n/a | `chrome.downloads` to write. User-picked files to read | P? | Not checked in this pass (Unknowns). |
| 19 | Connected apps: Gmail, Notion (terms §1; privacy §4 "Composio") | n/a | Server-side Composio, or `chrome.identity.launchWebAuthFlow` | F | Redirect URL must match `https://<app-id>.chromiumapp.org/*`. https://developer.chrome.com/docs/extensions/reference/api/identity |
| 20 | API key proxying | Cloudflare Worker holds 3 secrets, `worker/src/index.ts:12-17`. Short-lived STT token (480 s), `:84` | The same Worker | F | Same as row 7. The Worker has no caller auth: any POST to `/chat` is served, `worker/src/index.ts:19-49`. |
| 21 | Usage metering and plans (site: free usage "comes back every day at midnight", paid resets) | Not in the repo. PostHog analytics only, `ClickyAnalytics.swift:16-117` | Server-side counters keyed to a signed-in user (`chrome.identity`) | F | Server work. The extension changes nothing here. |
| 22 | Memory and conversation history (privacy §1 "Memory") | Last 10 text exchanges in RAM, `CompanionManager.swift:686-694`. Images are not resent, `ClaudeAPI.swift:115-118` | `chrome.storage.session`/`local` | F | SW globals are lost when the SW stops (lifecycle page). |
| 23 | Routines on a schedule (site "max"; privacy §3) | n/a | `chrome.alarms` | P? | Minimum period is 30 s (Chrome 120+, lifecycle page). Whether alarms run while Chrome is closed was not checked. |
| 24 | Don't interrupt during calls (privacy §3) | n/a | None found | ? | No documented API was found for detecting other apps' calls. |
| 25 | Account sign-in | n/a | `chrome.identity` | F | Same as row 19. |

## Model protocol (reuse for the tab prototype)

### Request shape
- Model `claude-sonnet-4-6` by default, user-switchable, `CompanionManager.swift:111-117`. Body: `model`, `max_tokens: 1024`, `stream: true`, `system`, `messages`, `ClaudeAPI.swift:142-148`.
- History goes first as plain-text user/assistant pairs, `ClaudeAPI.swift:115-118`. The point tag is stripped before an exchange is saved, `CompanionManager.swift:684-689`.
- The last user message contains, for each screen, `{image base64}` then `{text: label}`, then the transcript, `ClaudeAPI.swift:121-140`.
- Label = the screen label + ` (image dimensions: WxH pixels)`, `CompanionManager.swift:603-606`. Screen labels, `CompanionScreenCaptureUtility.swift:104-111`:
  - one screen: `user's screen (cursor is here)`
  - cursor screen: `screen 1 of N — cursor is on this screen (primary focus)`
  - others: `screen K of N — secondary screen`

### System prompt rules for pointing (`CompanionManager.swift:544-577`)
- Point whenever it would help with "how do I", finding a menu or button, or navigating. "Err on the side of pointing" (`:562`). Don't point for general knowledge or obvious things (`:564`).
- The tag goes at the very end, after the spoken text. Coordinates are in the screenshot's pixel space taken from the image label. Origin is top-left, x grows right, y grows down (`:566`).
- `[POINT:x,y:label]` with integer x,y and a 1-3 word label. Add `:screenN` only when the element is not on the cursor screen (`:568`). Use `[POINT:none]` when not pointing (`:570`).
- When given several images, prioritise the one labeled "primary focus" (`:559`). Reply text is for speech: lowercase, no markdown, one or two sentences by default (`:547-558`).

### Tag grammar (`CompanionManager.swift:786`)
```
\[POINT:(?:none|(\d+)\s*,\s*(\d+)(?::([^\]:\s][^\]:]*?))?(?::screen(\d+))?)\]\s*$
```
- The tag must be the last thing in the reply, with only whitespace after it, because of the `$` anchor. A trailing period breaks the match.
- x and y must be non-negative integers. Decimals and negatives do not match.
- The label cannot contain `:` or `]` and cannot start with whitespace. The label is optional, so `[POINT:10,20]` parses.
- With no match, the whole text is spoken and nothing is pointed at (`:789-791`). With a match, the spoken text is the text before the tag, trimmed (`:794-796`). `none` gives no coordinate (`:798-805`).

### Pixel to screen mapping (`CompanionManager.swift:638-677`)
1. Pick the screen. `screenN` is a 1-based index into the capture list, used if it is in range. Otherwise use the capture with `isCursorScreen` (`:640-646`). The cursor screen is sorted first, so it is always screen 1 (`CompanionScreenCaptureUtility.swift:61-68`).
2. Screenshot size: the longest side is 1280 px with aspect ratio kept, saved as JPEG quality 0.8 (`CompanionScreenCaptureUtility.swift:83-100`). Display size is in points, not physical pixels (`:117-118`).
3. Clamp x to [0, w] and y to [0, h] (`:660-661`).
4. Scale: `localX = x * displayW_pt / shotW_px` and `localY = y * displayH_pt / shotH_px` (`:664-665`).
5. Flip to AppKit's bottom-left origin, `appKitY = displayH - localY` (`:668`). Then add the display frame origin to get global coordinates (`:671-674`).
6. The overlay converts back to per-screen top-left coordinates (`OverlayWindow.swift:447-451`). It offsets the target by +8, +12 so the buddy sits beside the element (`:465-468`) and clamps to a 20 px inset (`:471-474`).
7. Flight: quadratic bezier at 60 fps. Duration is `clamp(dist/800, 0.6, 1.4)` s, and the arc rises `min(0.2*dist, 80)` px above the midpoint (`OverlayWindow.swift:508-522`).
- The onboarding demo uses only the cursor screen and the same math (`CompanionManager.swift:967-1019`).
- `ElementLocationDetector.swift` is an alternative path. It calls Computer Use with a fixed resolution of 1024x768, 1280x800 or 1366x768 (`:32-36`). Nothing instantiates it: `Select-String 'ElementLocationDetector\('` over `*.swift` finds no call sites.

### Tab version of the same math (plan, untested)
- Both the image and CSS use a top-left origin, so step 5's flip goes away. `cssX = x * innerWidth / sentImageWidth` and `cssY = y * innerHeight / sentImageHeight`, where `sentImage` is the image actually sent after any resize. The fixed overlay then needs no scroll offset.
- The prototype has to check how captureVisibleTab pixels relate to CSS pixels and whether scrollbars are included (Unknowns).

### Worker routes (`worker/src/index.ts`)
| Route | Upstream | Detail |
|---|---|---|
| `POST /chat` | `api.anthropic.com/v1/messages` | Passes the body through and adds `x-api-key` and `anthropic-version: 2023-06-01`. Streams the response back as `text/event-stream` (`:51-80`). |
| `POST /tts` | `api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}` | Passes the body through and adds `xi-api-key` and `accept: audio/mpeg` (`:109-141`). The client sends `model_id: eleven_flash_v2_5` (`ElevenLabsTTSClient.swift:41`). |
| `POST /transcribe-token` | `GET streaming.assemblyai.com/v3/token?expires_in_seconds=480` | Returns the token JSON (`:82-107`). The client then opens `wss://streaming.assemblyai.com/v3/ws?sample_rate=16000&speech_model=u3-rt-pro[&keyterms_prompt=…]` (`AssemblyAIStreamingTranscriptionProvider.swift:111`, `:437-461`). It sends `ForceEndpoint` on key release (`:205`) and `Terminate` to close (`:214`). |
- Any method other than POST gets 405, an unknown path gets 404, and a thrown error gets 500 with a JSON body (`:23-47`). There are no CORS headers and no caller auth.

## Unknowns (each needs a Playwright check or a doc page)
1. **Mic permission from an extension:** can an offscreen document trigger the mic prompt, or must the user grant it once on a visible extension page (welcome tab or side panel)? No developer.chrome.com page fetched in this pass says.
2. **captureVisibleTab scale:** is the image width `innerWidth * devicePixelRatio`? Does it include the scrollbar, and how does page zoom change it? The tabs reference does not state image dimensions.
3. **Overlay in the screenshot:** captureVisibleTab will likely capture our own cursor overlay. We probably need to hide it, capture, then show it again. Not verified.
4. **Restricted pages:** do content scripts fail on the Chrome Web Store and the built-in PDF viewer? Neither the match-patterns nor the content-scripts page says. activeTab only names `chrome://`.
5. **Keeping a display-media stream open:** can one stream stay open so later turns capture frames without a new picker, and what indicator does the user see while it is open?
6. **Hold-to-talk on restricted pages:** with no content script, key-up cannot be seen. Toggle via `onCommand` is the only path, and it needs testing.
7. **Routines and alarms while Chrome is closed**, and **call detection** (rows 23-24): no source checked.
8. **Agent file access** (row 18): `chrome.downloads` and File System Access limits were not fetched.

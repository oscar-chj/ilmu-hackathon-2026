# 00: Verdict. Can HeyClicky work as a browser extension only?

Date: 2026-12-02. Inputs: `01-heyclicky-extension.md` (REA analysis of the public extension), `02-capability-matrix.md` (Clicky source and Chrome docs), and prototypes P1 to P5 in `../prototypes/`. All five tests pass when rerun from `prototypes/` (`node pN-*/test.mjs`, exit 0 each, 2026-12-02).

## Answer
- **Inside the browser: yes.** Seeing the tab, voice in and out, a cursor that flies to a point and draws, and an agent that acts in tabs all ran in a plain MV3 extension (P1 to P4).
- **Whole computer: no.** An extension cannot draw over other apps or browser toolbars, or type and click outside Chrome. It can see other windows only after a screen-share picker each session (P5; `02-capability-matrix.md` rows 5, 9, 17).
- **HeyClicky's own extension is only the hands.** It takes commands from the desktop app over native messaging (host `com.heyclicky.browser`). It makes no model calls and has no voice code (`01-heyclicky-extension.md`, answer lines 1 to 4). A browser-only version moves that "brain" into the extension or a server.

## What each prototype proved
| Prototype | HeyClicky feature | Result | Key number or limit |
|---|---|---|---|
| P1 see-and-point | screenshot, vision model, cursor flies to point, draws | PASS at DPR 1, DPR 2 and 150% zoom | cursor 0.2 to 0.7 CSS px from target; `captureVisibleTab` 315 to 1149 ms, and Chrome caps it at 2 per second |
| P2 voice-loop | hold to talk, STT, reply, TTS | PASS (mock STT and model) | true hold-to-talk only works in a focused extension page; global shortcuts fire on key-down only. No Malay TTS voice on this Windows machine |
| P3 dom-grounded-guide | pointing, but from the DOM instead of pixels | PASS | 0 px error, stays aligned through scroll and resize; whole-page map ~366 tokens vs ~1,100 to 1,229 for one viewport screenshot; typed IC values never sent |
| P4 browser-agent | background jobs acting in tabs (what HeyClicky's extension does) | PASS (mock planner) | CDP clicks and typing work; code-level rails block password fields and "Hantar/Submit/Bayar" buttons; Stop detaches the debugger |
| P5 beyond-the-tab | see the whole desktop | PASS on the capture path | one picker covers many questions, but needs a share picker and a "sharing your screen" bar each session; pointing outside the tab falls back to a marked thumbnail |

Not verified anywhere: a real model (none available here; all prototypes use a scripted mock), branded Chrome, real side-panel and toolbar gestures, the "is debugging this browser" infobar, and Chrome Web Store review of the `debugger` permission. Each prototype's `NOTES.md` section 4 lists its own gaps.

## Architectures (high level)

### A. Extension only, with a thin cloud proxy (recommended for P9)
```
 Chrome
 ┌──────────────────────────────────────────────────────────────┐
 │ Side panel            Service worker             Content script (each page)
 │ - talk button,  <--->  - orchestrator      <--->  - page map (DOM, labels, rects)
 │   mic, STT              - calls proxy              - overlay: cursor, ring, bubble,
 │ - TTS playback          - state in                   drawings (Shadow DOM)
 │ - chat transcript         storage.session        
 │                         - captureVisibleTab (fallback for canvas pages)
 │ Offscreen doc (optional): audio when the panel is closed, display media
 └──────────────────────────────┬───────────────────────────────┘
                                │ HTTPS / WebSocket
                     Cloudflare Worker proxy (keys, auth, rate limit)
                                │
                 LLM (ILMU)   STT   TTS (Malay voice)
```
- Pointing uses the DOM page map first (P3) and screenshot coordinates only for canvas pages or images (P1).
- No `debugger` permission, so no scary infobar and a lighter store review. The extension never clicks or submits for the user.
- Limits: works only on http and https pages that the extension can access; hold-to-talk needs the side panel focused, or the hotkey toggles instead.

### B. Extension as executor, with the agent loop on a server
```
 Chrome extension (P4-style executor: chrome.debugger, tab groups, cursor, glow)
        │ WebSocket (replaces HeyClicky's native messaging port)
 Agent server (planner + model calls + job state + connected apps)
```
- This matches HeyClicky's real extension protocol (`01-heyclicky-extension.md` section 1), with the desktop app swapped for a server.
- Long jobs survive service-worker restarts because state lives on the server.
- Costs: page snapshots leave the device for every step, and the `debugger` permission makes Chrome show its debugging bar.

### C. Extension plus native helper (what HeyClicky actually ships)
```
 Chrome extension  <-- native messaging -->  desktop app (screen capture of all monitors,
                                              global hotkey with key-up, overlay over every app,
                                              mouse and keyboard control, voice, model calls)
```
- Needed only for whole-computer features. It is not browser-only: users must install a desktop program.

## What this means for Tuntun (P9)
- Use architecture A. Government portals are web pages, so the browser-only limits do not block the P9 use case.
- Core mechanism: DOM-grounded pointing (P3). It is exact, cheap, follows scrolling, and does not send typed IC numbers to the model. That differs from I9's screen-aware assistant and from HeyClicky's pixel pointing.
- Leave out the P4 agent. The P9 brief forbids submitting forms for the user (`../../../p9-panel/brief.md`, Constraints).
- Open risks before a demo: Malay TTS needs a cloud voice (P2); real-model pointing accuracy on MyTax and i-Akaun is untested; cross-origin iframes on the portals need `all_frames` content scripts (P3 NOTES).

# Tuntun v0.1 UX spec (CR-02: companion, grounded answers)

Owner: tuntun-ux. Covers BRIEF.md, the owner decisions and C1 to C8 in `prompts/cr-02-companion.md`.
Not specced (parked): full sitemap index, the "go there" chip, cursor emotions.
Platform claims marked UNVERIFIED have not been run in branded Chrome.

## 1. Teardown of Clicky (design reference only, no assets copied)

Frames: `docs/ref/reference-extension-frames/` (macOS desktop app, so on-page web constraints differ). Code: `experiments/reference-extension-browser-only/vendor/clicky/leanring-buddy/OverlayWindow.swift` (MIT, Farza). Motion timings below are adapted from it, with attribution in the builder's code comment.

| Item | Clicky (observed) | Tuntun's take |
|---|---|---|
| Colour | One saturated blue (about `#2F6BFF` from pixels) for buddy, glow, bubble (f004-6.2s, f028-42.2s). | Gov portals are already blue (links, headers), so blue gets lost. Tuntun uses **Tuntun orange `#E8590C`** with a white outline. |
| Buddy shape | Plain 16×16 filled triangle, resting at −35° like a pointer (`Triangle()` in `BlueCursorView`; f012-18.2s). | 26×26 **notched arrowhead** (triangle with a V cut in its base), rounded joins, resting at −30°. Path `M13 1 L21 25 L13 19 L5 25 Z` (16 px base, 24 px tall, 6 px notch), so the tip is clearly the longest point at any angle (review 2: the wider 21 px base read as pointing right at −30°). Reads as "pointer that guides", and the notch makes it Tuntun's own. |
| Stroke and glow | No stroke, blue glow radius 8, rising to 14 in flight. On a photo it nearly disappears (f064-96.2s). | 2 px white stroke plus a 1 px `#7A2E06` outer hairline, and glow `0 0 10px rgba(232,89,12,.45)`. Visible on white forms and on photo banners. |
| Offset from mouse | About +39,+18 px in frame f004-6.2s; code uses +35,+25 (`startTrackingCursor`). | +22,+22 px. Close enough to read as "with me", far enough never to hide the click point. |
| Listening | Buddy is replaced by 5 small blue bars (f020-30.2s, f034-51.2s). | Buddy stays (users keep their anchor). The **bubble** shows 👂 plus a 5-bar meter. |
| Thinking | Buddy replaced by a small open-arc spinner (f024-36.2s, f048-72.2s). | Bubble shows 🤔 Thinking with 3 dots. No spinner: parents read words faster than icons. |
| Highlight on target | None. The buddy just sits beside the target (f028-42.2s, f040-60.2s). | **Ring** around the target. A 60-year-old needs to see the exact box, not infer it from a 16 px arrow. |
| Bubble | Blue pill, white 11 pt medium text, radius 6, padding 8/4, right-below the buddy (f028-42.2s). Copy is lowercase and playful ("found it!", "this one!", `navigationPointerPhrases`). | White card bubble, dark 18 px text, radius 12, **above** the buddy (owner decision). Copy in sentence case, calm, no exclamation stacks. |
| Text entrance | Characters stream at 30-60 ms each (f039-58.7s shows "this o"), bubble pops 0.5→1.0 with a spring and a glow flare. | SHOW text (≤6 words) appears whole with a 180 ms pop from 0.92. Streaming is only for SPEAK text when C3 is on. |
| Flight | Quadratic bezier, control point raised `min(0.2·d, 80)` px, smoothstep `3t²−2t³`, duration `clamp(d/800, 0.6, 1.4)` s, rotates to the curve tangent, scale `1+0.3·sin(πt)` (OverlayWindow.swift:508-522 and `animateBezierFlightArc`). | Same curve and easing. Duration **600 ms fixed** (owner: land in about 600 ms), arc `min(0.15·d, 60)`, scale pulse 0.12. Calmer for older users. |
| Hold and return | Holds 3 s after text, fades 0.5 s, flies back; return cancels if the mouse moves >100 px (`startPointingAtElement`). Bubble fades as the user moves to the target (f041-61.7s). | Bubble fades 4 s after speech ends. Buddy stays at the target until the mouse moves >48 px, then flies back. The ring stays longer (see S10). |

## 2. Tokens (all states use these)

- Font: `"Segoe UI", system-ui, -apple-system, Roboto, "Noto Sans", sans-serif`; emoji `"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji"`.
- Text sizes: bubble 18 px/1.35, weight 600 for status, 500 for replies. Card title 18 px/700, card body 16 px/1.5, footer 16 px. Nothing below 16 px.
- Colours: orange `#E8590C` (graphics only, 3.6:1 on white, passes WCAG 1.4.11 non-text 3:1), orange dark `#7A2E06`, ink `#1F2328` (15.8:1 on white), muted `#57606A` (6.4:1), surface `#FFFFFF`, border `#D0D7DE`, link `#0B57D0` (6.4:1), button orange `#C2410C` (5.2:1 with white text), error ink `#B42318` (6.5:1), error tint `#FEF3F2`.
- Shadow: `0 6px 20px rgba(31,35,40,.18), 0 1px 3px rgba(31,35,40,.12)`.
- Overlay: one closed Shadow DOM root, `position:fixed`, `z-index:2147483647`, `pointer-events:none` except card, buttons and links.
- Durations: fast 150 ms, base 180 ms, fade 400 ms, flight 600 ms. Easing `cubic-bezier(.2,.8,.2,1)` for UI; smoothstep for flight.

## 3. Primary loop and latency budget

Alt+T (or the floating button) → buddy beside the pointer, 👂 Listening → stop by silence (1.2 s), Alt+T again, or releasing Space if the user held it → 🤔 → 👀 if fetching sources → reply arrives → TTS requested at once → on audio `playing` the buddy flies (600 ms) and the ring appears → bubble shows SHOW → speech ends → bubble fades after 4 s.

| Stage | Budget (ms, p90) | Measured by `tests/latency.mjs` |
|---|---|---|
| Alt+T to buddy + 👂 bubble visible | 150 | yes |
| Alt+T to mic open (meter moves) | 400 | yes |
| End of speech to transcript | 1500 | release→transcript |
| Transcript to first reply text (bubble leaves 🤔) | 2000 | →first reply |
| Reply to audio `playing` | 1200 hard cap (C2) | →first audio |
| Audio `playing` to ring visible | 650 (600 flight + 50) | →ring |

Late audio (C2 fallback): if audio is not `playing` 1200 ms after the reply, the ring appears at the target and the bubble shows SHOW at 1200 ms, and the buddy starts its 600 ms flight at the same moment (lands at 1800 ms). The ring does not wait for the landing, because the user has already waited. When audio starts later it just plays, with no second flight. If audio fails, S11 applies.
| Total release to ring | ≤ 4500 | sum |

Speech input: Alt+T is a toggle (chrome.commands has no key-up: https://developer.chrome.com/docs/extensions/reference/api/commands). Holding Space while listening is the hold-to-talk path (content script sees keyup, P7 NOTES §3). Choice for parents: toggle plus silence stop is the default because parents should not need to hold two keys while thinking. Space hold exists for noisy rooms where silence detection fails. No speech for 8 s → S20.

## 4. States

Each state is one PNG from `tests/screens.mjs`, named `<id>-<name>.png` at 1366×768 (a common laptop). The mock page is a `*.gov.my`-style fixture. Copy: EN default, MS when `lang=ms`.

### Buddy
- **S01 `buddy-first-appear`**. Supported host loaded, buddy toggle on, mouse not yet moved on the page. Buddy tip at (vw−110, vh−130), just above-left of the floating button. Fades in 0→1 over 400 ms. Once per browser session a hint bubble shows for 5 s: EN "Press Alt + T to ask me" / MS "Tekan Alt + T untuk bertanya". Keys drawn as `<kbd>`: 1 px `#D0D7DE` border, radius 6, padding 0 6px.
- **S02 `buddy-follow`**. Buddy at pointer +22,+22, rotation −30°, no bubble. Spring follow: stiffness 170, damping 26, mass 1 (settles in about 250 ms, no visible overshoot). Clicky's spring (response 0.2, damping 0.6) wobbles; older users read wobble as "broken".
- **S03 `buddy-typing-faded`**. On keydown in `input`, `textarea`, `select` or `[contenteditable]`: buddy and any status bubble fade to 0 in 150 ms. They return (fade 400 ms) 1500 ms after the last keystroke or on blur. A ring already shown stays. Never shown on unsupported hosts (no content script there).

### Asking
- **S04 `listening`**. Bubble above buddy: 👂 "Listening" / "Mendengar" plus a meter of 5 bars, 4 px wide, 3 px gap, radius 2, colour `#E8590C`, height 6-22 px from mic RMS (offscreen doc posts RMS every 50 ms; bar *i* = level × [0.6,0.85,1,0.85,0.6][i], smoothed attack 50 ms, release 150 ms). Second line, muted 16 px: "Stops when you pause · Esc to cancel" / "Berhenti bila anda diam · Esc untuk batal". Link "Type instead" / "Taip saja" turns the bubble into a 280 px text field with Enter to send.
- **S05 `thinking`**. 🤔 "Thinking" / "Sedang berfikir" with 3 dots pulsing (opacity .3→1, 900 ms loop, staggered 150 ms). Below, muted 16 px, the transcript in quotes, max 2 lines with ellipsis, so the user sees they were heard.
- **S06 `looking-page`**. 👀 "Looking at the page" / "Melihat halaman ini". Shown while the page map and page text are read.
- **S07 `looking-sources`**. 👀 "Checking official pages" / "Menyemak laman rasmi". Shown while the service worker fetches linked same-host pages or the knowledge pack (C6).
- Status rule: each status stays at least 400 ms; a status that would last under 150 ms is skipped. Status changes cross-fade in 150 ms; bubble width animates 180 ms.

### Answering
- **S08 `flying`**. Reply arrived, audio `playing` (or 1.2 s cap hit). Buddy flies 600 ms along the arc; the bubble travels with it, already showing SHOW text. No ring yet, except in the late-audio fallback (§3), where the ring is already at the target during the flight. Rotation follows the tangent (+90° offset, as Clicky), back to −30° on landing.
- **S09 `landed-ring`**. Buddy rests outside the ring's bottom-right corner, tip toward the target, 6 px gap (flips to bottom-left, then top-right, if off-screen). Ring: target rect + 6 px padding, where for `input`, `select` and `textarea` the target rect is the union of the control and its label's **text** (the label's text-node client rects via a Range, not the label element box, which can be full-width), radius 10, `box-shadow: 0 0 0 2px #fff, 0 0 0 5px #E8590C, 0 0 20px 6px rgba(232,89,12,.35)`. Entrance: scale 1.08→1 and opacity 0→1 over 300 ms, one pulse only. Ring follows scroll (P6 behaviour). Bubble shows SHOW, for example "This is the MyTax login link." / "Ini pautan log masuk MyTax." Bubble placement (all states): bottom-left corner 12 px right of the buddy tip and 8 px above the buddy, tail at left 10 px, so it never covers the user's pointer. Try in order: above-right, above-left, below-right, below-left; take the first that fits the viewport (8 px margin) and does not intersect the target rect + 8 px. Never on the target.
- **S10 `reply-faded`**. 4 s after audio `ended` (or 4 s after text shown when voice is off), bubble fades over 400 ms. **The ring stays for 20 s** or until the target is clicked or focused, the user asks again, or presses Esc. Reason: parents look away to find their IC card, and a vanished highlight makes them start over. Buddy returns (600 ms arc) once the mouse moves >48 px.
- **S11 `reply-speak-text`**. Voice off, captions on, or audio failed: bubble shows SPEAK (1-2 sentences, max width 340 px) instead of SHOW. If audio failed, a muted 16 px line under it: "🔇 Voice unavailable" / "🔇 Suara tidak tersedia". When C3 streaming is on, SPEAK text appends as it arrives with no per-character animation.
- **S12 `source-card`**. When the reply holds anything to act on or remember (documents, steps, amounts, limits, deadlines), a card shows. Width 360 px, padding 16, radius 12, white, border `#D0D7DE`, 4 px orange left bar, shadow. Docked to the viewport corner farthest from the ring, 24 px margin (bottom 96 px in the bottom-right corner, to clear the floating button), so it never covers the target. Content: title (SHOW, 18/700), then a numbered list (16/1.5, max 6 items, more behind "Show all N"), then footer "Source: {name} · {d MMM yyyy}" / "Sumber: {name} · {d MMM yyyy}" in muted 16 px, name a link to the source URL. Page text source name: "This page" / "Halaman ini". MS months: Jan Feb Mac Apr Mei Jun Jul Ogo Sep Okt Nov Dis. Close button 36×36 "×", `aria-label` "Close" / "Tutup". Card does **not** fade; it stays until closed, Esc, or the next answer. Entrance: translateY 8→0, opacity 0→1, 180 ms.
- **S13 `multi-step`**. A card for a task with steps shows "Step 2 of 4" / "Langkah 2 daripada 4" above the title, the current step in ink 700, done steps muted with ✓.
- **S14 `page-changed`**. After navigation within a task (P6 auto-continue), buddy appears at the last pointer spot with 👀 "New page. Finding the next step" / "Halaman baharu. Mencari langkah seterusnya", then continues to S08.
- **S15 `not-found`**. No source supports an answer (C6). Bubble: "I couldn't find that on the official pages." / "Saya tidak jumpa maklumat itu di laman rasmi." If the page has a help or contact link (text matches help, contact, hubungi, bantuan, aduan, FAQ), the buddy flies there and rings it, bubble adds "This link reaches {agency} help." / "Pautan ini untuk bantuan {agency}." If not, a card shows the agency's contact link from the agency index as a plain link (opened only by the user's click, allowlisted `*.gov.my`). Never a guess from model memory.

### Entry points and settings
- **S16 `floating-button`**. 56 px circle, bottom-right, 24 px margin, white, border `#D0D7DE`, shadow, orange arrowhead icon 26 px. Hover/focus: 3 px orange focus ring, tooltip "Ask Tuntun (Alt + T)" / "Tanya Tuntun (Alt + T)". Click = Alt+T, buddy starts at the button. Always shown on supported hosts (it is the fallback when Alt+T is taken or the user forgets it); hidden while typing (S03).
- **S17 `context-explain`**. Right-click on selected text: menu item "Explain with Tuntun" / "Terangkan dengan Tuntun" (chrome.contextMenus, contexts `selection`, https://developer.chrome.com/docs/extensions/reference/api/contextMenus). Selection is redacted before sending. Buddy flies to the selection's end, then S07 → S09/S12. The ring wraps the selection's bounding rect. The selected text is the source: an explain reply with no source tag counts as "this page" when every number in it is in the selected text, so a missed `[SRC:page]` never turns into S15 around the very words the user asked about (review 3, R3-M1).
- **S18 `popup`**. Toolbar click. 320 px wide, padding 16, 16 px text. Rows: Language segmented control [English | Bahasa Melayu]; toggles "Voice" / "Suara", "Captions" / "Sari kata", "Buddy" / "Teman" (switch 44×24, on = `#E8590C` track, label left, state text "On/Off" / "Hidup/Mati"); tip "Shortcut: Alt + T. Change it in chrome://extensions/shortcuts" / "Pintasan: Alt + T. Tukar di chrome://extensions/shortcuts". Defaults: English, voice on, captions off, buddy on. Buddy off means no idle buddy; it still appears for an ask and leaves after S10. All changes apply at once.
- **S19 `popup-unsupported`**. Popup on a non-`gov.my` tab adds a top note: "Tuntun works on Malaysian government websites (.gov.my)." / "Tuntun berfungsi di laman web kerajaan Malaysia (.gov.my)." Alt+T there sets badge text "?" for 3 s (`chrome.action.setBadgeText`); opening the popup from the command is UNVERIFIED (https://developer.chrome.com/docs/extensions/reference/api/action#method-openPopup).

### First run and errors
- **S20 `no-speech`**. 8 s with no speech, or STT returns empty: bubble "I didn't hear anything. Press Alt + T and try again." / "Saya tidak dengar apa-apa. Tekan Alt + T dan cuba lagi." Fades after 6 s.
- **S21 `setup-tab`**. Opens once on install (P7). One screen, centred column 520 px. H1 32 px "Let Tuntun hear you" / "Benarkan Tuntun mendengar". Body 18 px: "Tuntun listens only after you press Alt + T. Nothing is recorded otherwise." / "Tuntun hanya mendengar selepas anda tekan Alt + T. Selain itu, tiada apa-apa yang dirakam." Primary button 48 px high, orange fill `#C2410C` with white text (5.2:1): "Allow microphone" / "Benarkan mikrofon". Language switch top-right. After grant: "✓ Ready. Open a .gov.my page and press Alt + T." / "✓ Sudah sedia. Buka laman .gov.my dan tekan Alt + T." plus a "Test voice" button that speaks one line.
- **S22 `setup-denied`**. Grant refused: error tint panel, ink `#B42318`: "The microphone is blocked. You can still type your questions." / "Mikrofon disekat. Anda masih boleh menaip soalan." Steps: "Click the 🔒 icon left of the address, set Microphone to Allow, then press Try again." / "Klik ikon 🔒 di kiri alamat, tetapkan Mikrofon kepada Benarkan, kemudian tekan Cuba lagi." Button "Try again" / "Cuba lagi".
- **S23 `mic-denied-onpage`**. Alt+T when the offscreen doc gets NotAllowedError: bubble in error style (tint bg, 1 px `#B42318` border): "Tuntun can't use the microphone." / "Tuntun tidak dapat guna mikrofon." Buttons: "Set up microphone" / "Sediakan mikrofon" (opens S21) and "Type instead" / "Taip saja".
- **S24 `network-error`**. Proxy unreachable or 5xx: "Can't reach Tuntun right now. Check your internet and try again." / "Tuntun tidak dapat dihubungi sekarang. Semak sambungan internet anda dan cuba lagi." Button "Try again" / "Cuba lagi" resends the last transcript (no re-recording).
- **S25 `rate-limited`**. HTTP 429: "Too many questions at once. Please wait a moment." / "Terlalu banyak soalan serentak. Sila tunggu sebentar." (review 3: "a minute" clashed with the "40 seconds" countdown) No button; Alt+T works again after `Retry-After` (default 60 s), and the bubble counts down "Try again in 42 seconds" / "Cuba lagi dalam 42 saat".
- Error bubbles stay until Esc, the next Alt+T, or 10 s.

### Reduced motion (`prefers-reduced-motion: reduce`)
- **S26 `reduced-motion-landed`**. No spring (buddy jumps to pointer offset each frame), no flight (fade out 120 ms, fade in at target 120 ms), no ring pulse, no dot pulse, no bubble pop. The meter still moves (it is information), with no easing.

## 5. Text rules (C1, C8)
- SHOW ≤ 6 words when pointing; a short title for cards. SPEAK 1-2 short sentences.
- Never show or speak a URL. Never end SHOW or SPEAK on "at, on, to, here, di, pada, ke". Bad: "You can log into the MyTax system at." Good: "This is the MyTax login link."
- Anything to act on or remember is in the card with its source, never only in SPEAK.
- One emoji per status bubble, none in replies.

## 6. Acceptance checklist

Auto (tuntun-qa, from tests, logs or PNGs):
1. `screens.mjs` writes S01-S26 PNGs, one per state, named as in §4.
2. All overlay text computed `font-size` ≥ 16 px (scan shadow root).
3. Text/background pairs listed in §2 have contrast ≥ 4.5:1; ring and buddy ≥ 3:1 against white and against `#1F2328`.
4. Alt+T to 👂 bubble visible ≤ 150 ms; to meter moving ≤ 400 ms (latency log).
5. Meter bar heights change at least 5 times during the fake-mic speech clip and stay at 6 px during silence.
6. Flight starts within 50 ms after audio `playing`; buddy at target 600 ±50 ms later.
7. With TTS delayed 3 s by the mock, ring and text show at 1.2 s ±100 ms after the reply, and the buddy is at the target at 1.8 s ±100 ms.
8. Bubble opacity reaches 0 between 4.0 and 4.5 s after audio `ended`; ring still present at that time and gone by 20.5 s.
9. Bubble rect and card rect never intersect the target rect (checked on every S08-S17 PNG's DOM).
10. Voice off: bubble text equals SPEAK. Voice on, captions off: bubble text equals SHOW.
11. A reply containing documents, steps, amounts or dates renders S12 with a source name and a date.
12. A not-found eval case renders S15 and makes no factual claim; if the fixture has a contact link, the ring is on it.
13. Keydown in an input sets buddy opacity 0 within 200 ms; it returns 1.5 s after the last key.
14. With `reducedMotion: 'reduce'`, no CSS transition or animation over 150 ms runs and the buddy's path has no intermediate positions.
15. Buddy and button exist only on `*.gov.my` fixture hosts; none on a non-gov fixture.
16. `lang=ms` changes every string in S01-S25; no English left (string table diff).
17. No SHOW/SPEAK ends with a banned preposition, and none contains `http` or `www` (eval).
18. Popup toggles persist in `chrome.storage.local` and apply without reload.

Human (owner, then a parent):
19. The buddy reads as Tuntun's own, not a Clicky copy (owner).
20. A parent spots the ring within 2 s on a real gov page, unprompted.
21. Flight feels calm, not jumpy (parent).
22. The bubble and card are readable at arm's length on a 14" laptop (parent, 60+).
23. Malay copy sounds natural to a native speaker.
24. The 4 s fade and 20 s ring feel right during a real task (owner, parent).
25. Real Alt+T and the real mic prompt work in branded Chrome on Windows (UNVERIFIED so far).

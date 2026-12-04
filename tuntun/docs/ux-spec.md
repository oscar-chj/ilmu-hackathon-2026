# Tuntun v0.1 UX spec (CR-03: quiet companion)

Owner: tuntun-ux. Covers BRIEF.md, CR-02 (`prompts/cr-02-companion.md`) and CR-03 decisions 1-8 (`prompts/cr-03-quiet-companion.md`).
Unchanged from CR-02 and not repeated: grounding and sources (C6), text rules (C1, C8, kept in §6), streaming (C3), latency logging, redaction, memory in `chrome.storage.session`.
Removed in CR-03: the idle cursor-following buddy, the 👂 bubble, the bottom-right floating button, the ring and every glow. Parked: full sitemap index, cursor emotions, cross-portal journeys (`docs/journeys.md`).
Mocks: `docs/mocks/cr03/m1-m5.html`, rendered by `docs/mocks/cr03/render.mjs`. UNVERIFIED means not run in branded Chrome.

## 1. Primary loop

Nothing of Tuntun is on the page except the docked button (S01). Alt+T press (or the dock's speak circle) → speaking bar bottom-centre (S05) → user pauses 1.2 s, presses Alt+T again, or clicks stop → the bar becomes the thinking pill with status words from real events (S07) → reply arrives, TTS requested at once → on audio `playing` the buddy flies out of the pill to the target (S08) and becomes corner marks (S09), the bubble shows SHOW → speech ends → bubble fades after 4 s, corner marks after 20 s (S10) → only the dock, plus any checklist the user kept (S11-S14).
With nothing to point at, no buddy: the pill turns into a bubble in place, bottom-centre (S10b).

| Stage | Budget (ms, p90) | Log event |
|---|---|---|
| Alt+T keyup (press) to speaking bar visible | 100 | `press→bar` |
| `onCommand` to mic open (offscreen doc) | 400 | `cmd→mic` |
| `onCommand` to radial menu visible (hold) | 350 | `cmd→menu` |
| Dock circle click to bar visible | 150 | `dock→bar` |
| End of speech to transcript | 1500 | `release→transcript` |
| Transcript to first reply text | 2000 | `→first reply` |
| Reply to audio `playing` | 1200 cap (C2) | `→first audio` |
| Audio `playing` to corner marks visible | 650 (600 flight + 50) | `→marks` |
| Total release to corner marks | ≤ 4500 | sum |

The mic opens at `onCommand`, before press or hold is known, so the first word is not lost. If it turns out to be a hold, the recording is stopped and dropped in the offscreen doc and never sent. Late audio (CR-02 C2 fallback, kept): at 1200 ms after the reply with no `playing`, the buddy flies anyway and the bubble shows SHOW; audio plays when it comes, with no second flight.

## 2. Tokens

All values live in `docs/tokens.css` as `--tt-*` custom properties. Components use only these names, so `tuntun/brand/` can replace the file. Palette source: https://github.com/anthropics/skills/blob/main/skills/brand-guidelines/SKILL.md. Contrast ratios below are computed from sRGB luminance by tuntun-ux; QA re-checks them (A3).

| Token | Value | Use |
|---|---|---|
| `--tt-ink` | `#141413` | text, pills, primary buttons (17.4:1 with cream) |
| `--tt-cream` | `#faf9f5` | card, bubble, popup, setup surfaces; text on ink |
| `--tt-gray-500` | `#b0aea5` | outer border of bubble and shrunk pill; unticked circle |
| `--tt-gray-300` | `#e8e6dc` | dividers, hover fill |
| `--tt-accent` | `#d97757` | decoration **on ink only**: waveform, thinking dots, buddy (5.9:1 on ink; 3.0:1 on cream, so never on cream) |
| `--tt-green` | `#788c5d` | ticked circle fill (3.5:1 on cream) |
| `--tt-blue` | `#6a9bcc` | reserved, unused |
| `--tt-accent-strong` | `#c15f3c` derived | corner marks, focus ring (4.2:1 white, 4.0:1 cream, 4.4:1 ink) |
| `--tt-muted` | `#5e5d59` derived | secondary text on cream (6.3:1) |
| `--tt-muted-on-ink` | `#b0aea5` | secondary text on ink (8.3:1) |
| `--tt-error` / `--tt-error-tint` | `#b42318` / `#fdf1ee` | error text and border / error surface (6.2:1) |
| `--tt-line` | `rgba(20,20,19,.12)` | hairline card edge |

- Fonts: `--tt-font-head` Poppins (status words, labels, titles, the big fact), `--tt-font-body` Lora (checklist items, captions, source line, setup body). Bundle Poppins Regular, Medium, SemiBold (https://github.com/google/fonts/tree/main/ofl/poppins) and Lora variable (https://github.com/google/fonts/tree/main/ofl/lora) as woff2 in `extension/fonts/` with each `OFL.txt`; both are SIL Open Font License 1.1. No CDN. Register from the content script with `document.fonts.add(new FontFace("Tuntun Poppins", ...))` so the page's own fonts are untouched; `@font-face` inside a shadow root is not applied (UNVERIFIED here). Fallbacks: Arial, Georgia.
- Sizes: `--tt-text-sm` 16 (floor), `-md` 18, `-lg` 20, `-xl` 28, `-fact` 28. Line height 1.15 for titles, 1.45 for text.
- Radius: pill 999, card 20, bubble 14, button 12, kbd 6. Space: 4, 8, 12, 16, 24, 32; viewport edge 24.
- Shadow: `--tt-shadow-float` for pills, dock, bubble; `--tt-shadow-card` for cards. Both under 0.12 alpha. No glow, gradient or coloured side stripe anywhere.
- Motion: ease `cubic-bezier(.2,.8,.2,1)`; fast 150, base 200, settle 250, fade 400, flight 600, dots cycle 1000, hold threshold 300, status minimum 400, dock hover in 120 / out 400 ms.
- Overlay: one closed shadow root, `position:fixed`, `z-index:2147483647`, `pointer-events:none` except dock, menu, bar, pill controls, card and buttons.

## 3. Alt+T press and hold (decision 2)

- Manifest suggests `Alt+T`; rebind at `chrome://extensions/shortcuts`. `chrome.commands` gives `onCommand` only, with no key-up (https://developer.chrome.com/docs/extensions/reference/api/commands).
- Detection in the content script, window capture listeners for `keydown`/`keyup`:
  - Path `page`: the page sees `keydown` Alt+T (UNVERIFIED whether Chrome passes it on when the command fires). Path `command`: the `onCommand` message arrives. Whichever comes first starts a 300 ms timer; the second is ignored for 500 ms.
  - A `keyup` of T or Alt before 300 ms → **press**. No keyup by 300 ms → **hold**, radial menu opens; the next keyup of T or Alt → **release**.
  - If `document.hasFocus()` is false at `onCommand` (focus in the omnibox), no keyup can arrive: treat as **press**.
  - Log `{path, result: press|hold|nofocus-press, ms}` for every Alt+T. Branded-Chrome keyboard check is human item H7.
- Alt+T during listening = stop and send. Alt+T during thinking or answering = cancel and start a new ask. Esc cancels anything except a kept card.

## 4. States

One PNG per state from `tests/screens.mjs`, `<id>-<name>.png` and `<id>-<name>.ms.png`, 1366×768, on the `*.gov.my`-style fixture. EN / MS copy given as "EN" / "MS".

### Resting
- **S01 `dock`**. The only thing on a supported page at rest. A tab docked to the left edge at 50% height: 28×64 at rest, widening to 40 px over 120 ms on hover or focus, so it covers little page text on edge-to-edge layouts (its 28 px width is the one exception to the 44 px hit rule; WCAG 2.5.8 asks for 24 px). `--tt-ink`, right corners radius 14, left corners 0, `--tt-shadow-float`. Icon: the buddy arrowhead, 20 px, `--tt-accent`. Hidden on hosts where the content script does not run. Popup toggle "Side button" / "Butang tepi" turns it off (Alt+T still works). It does not hide while typing (it sits in the margin).
- **S02 `dock-hover`**. After 120 ms hover or on keyboard focus, two 44 px circles slide out 8 px to the right of the dock (one 30 px above its centre line, one 30 px below), cream with 1 px `--tt-gray-500`, ink icons (mic, keyboard). Each has a visible label beside it, Poppins 500 16 px ink on a cream chip: "Speak" / "Cakap", "Type" / "Taip". Labels, not tooltips: parents do not read icons alone. They stay 400 ms after the mouse leaves, and a 16 px invisible bridge joins them to the dock so a slow mouse path does not close them. Clicking the dock itself = Speak. Hover circle: fill `--tt-gray-300`. Focus: 3 px `--tt-accent-strong` outline, 2 px offset.

### Radial menu (Alt+T hold)
- **S03 `menu-open`**. Centred on the pointer (or the viewport centre if the pointer is unknown), shifted inward so every option is 8 px inside the viewport. Four options: top and bottom pills centred 104 px above and below the centre, left and right pills with their inner edge 104 px from it. Each is a pill 48 px high, cream, 1 px `--tt-gray-500`, `--tt-shadow-float`, icon + Poppins 500 20 px label: top "Speak" / "Cakap", right "Type" / "Taip", bottom "What's next?" / "Apa seterusnya?", left "Explain this page" / "Terangkan halaman ini". Centre: 56 px ink circle with the arrowhead in `--tt-accent`; beneath the wheel, 16 px muted on a cream chip: "Release to choose · Esc to cancel" / "Lepaskan untuk pilih · Esc untuk batal". Opens with opacity 0→1 and scale .96→1 over 200 ms. Page behind is not dimmed.
- **S04 `menu-hover`**. Pointer more than 28 px from the centre selects the option in its 90° sector, at any distance. Selected: ink fill, cream text, scale 1.04, and a 3 px `--tt-accent-strong` arc segment on the centre circle facing it. Release picks it: Speak → S05, Type → S06, What's next? → S07 with the question "What is the next step on this page?" in the current language, Explain → S07 with "Explain this page simply."
- **S04c `menu-cancelled`**. Right-click, Esc, or release in the centre zone after the pointer has left it: wheel scales to .96 and fades in 150 ms, nothing else happens. **Release in the centre without ever leaving it = Speak** (see challenge C1).

### Asking
- **S05 `speaking-bar`**. Replaces the 👂 bubble. Ink pill, 56 px high, bottom-centre, 24 px above the viewport bottom, `--tt-shadow-float`. Left to right: 14 waveform bars (3 px wide, 3 px gap, radius 2, `--tt-accent`, height 4-24 px from mic RMS posted every 50 ms; bar *i* = level × a fixed bell curve, attack 50 ms, release 150 ms; 4 px in silence), the word "listening…" / "sedang mendengar…" in Poppins 500 18 px cream, then a 40 px stop button (cream square icon, `aria-label` "Stop and send" / "Berhenti dan hantar"). Appears with translateY 8→0 and fade in 150 ms. No speech for 8 s → S20.
- **S06 `type-bar`**. Same place. Cream pill 56 px, 1 px `--tt-gray-500`, 480 px wide, input Lora 18 px, placeholder "Ask about this page" / "Tanya tentang halaman ini" (muted), 40 px ink send button with a cream arrow. Enter sends, Esc closes. Opens focused.
- **S07 `thinking`**. The bar morphs into this pill in place (width animates 200 ms). Ink pill: three 8 px `--tt-accent` dots bouncing (translateY 0→−6 px→0, 1000 ms cycle, 120 ms stagger), then one status word, Poppins 500 18 px cream, all lowercase. Second line inside the pill, Lora 16 px `--tt-muted-on-ink`, the transcript in quotes, 1 line with ellipsis, max pill width 560 px. Words, each tied to one pipeline event:

| Event | EN | MS |
|---|---|---|
| STT request sent (voice only) | hearing you… | memahami suara anda… |
| page map + page text read starts | reading the page… | membaca halaman… |
| a linked same-host page or the knowledge pack is fetched (only then) | checking official pages… | menyemak laman rasmi… |
| chat request sent | answering… | sedang menjawab… |
| after navigation, auto-continue starts (S15) | new page, finding the next step… | halaman baharu, mencari langkah seterusnya… |

Rules: a word appears only when its event fires, never from a timer. Each shows at least 400 ms; if newer events arrived meanwhile, jump to the newest. Word changes cross-fade 150 ms. Log `{word, event, t}` for each.

### Answering
- **S08 `buddy-flight`**. On audio `playing` (or the 1200 ms cap), the middle dot grows into the buddy: the notched arrowhead from CR-02 (path `M13 1 L21 25 L13 19 L5 25 Z`, 26 px), fill `--tt-accent`, 2 px cream stroke, 1 px ink hairline, no glow. The pill fades out in 150 ms as it leaves. Flight: quadratic bezier, arc `min(0.15·d, 60)` px, smoothstep, 600 ms, rotation follows the tangent (this is the only time the arrow exists, so it never sits at an odd angle at the target), scale pulse 0.12. The bubble does not travel with it; it appears on landing.
- **S09 `landed-marks`**. On landing the buddy splits into four L-shaped corner marks at the target rect + 6 px (for `input`, `select`, `textarea`: the union of the control and its label's text rects, as CR-02). Arm = clamp(12 px, 25% of the shorter side, 16 px), so marks stay readable on short nav links and text selections; stroke 3 px `--tt-accent-strong`, round caps, over a 7 px cream stroke (2 px halo each side, an outline, not a glow). Settle: marks start at +14 px padding and close to +6 px over 250 ms, once. Marks follow scroll. Reply bubble: cream, 1 px `--tt-gray-500`, radius 14, padding 12/16, `--tt-shadow-float`, max width 340, Poppins 500 20 px ink SHOW text (for example "This is the MyTax login link." / "Ini pautan log masuk MyTax."), 8 px tail toward the nearest mark. Placement: try above-right, above-left, below-right, below-left of the marks, 12 px away; take the first that fits the viewport with 8 px margin, does not touch target + 8 px, and does not cover any visible `input`, `select`, `textarea`, `button`, `a` or `[role=button]` rect + 4 px. Then try right and left of the marks, vertically centred. If every spot covers a control, take the one with the smallest covered area.
- **S10 `answer-fading`**. Bubble fades 400 ms, starting 4 s after audio `ended` (4 s after shown when voice is off). Marks stay 20 s, or until the target is clicked or focused, a new ask, or Esc. Then the page is back to S01 (decision 1).
- **S10b `answer-no-target`**. Reply with nothing to point at: no buddy. The thinking pill morphs into the same bubble, bottom-centre, 24 px above the bottom, then S10 timing.
- **S10c `captions`**. Voice off, captions on, or audio failed: bubble shows SPEAK (Lora 18 px, 1-2 sentences, max 340 px) instead of SHOW. Audio failed adds a 16 px muted line "Voice unavailable" / "Suara tidak tersedia". C3 streaming appends text with no per-character effect.

### Checklist card (decision 8)
- **S11 `card-open`**. Shown when the reply holds anything to act on or remember (documents, steps, amounts, limits, deadlines). 320 px wide, cream, radius 16, padding 18/20, 1 px `--tt-line`, `--tt-shadow-card`; no side tint. Docked top-right, 24 px from the right edge and 16 px below the page's top header (24 px from the top if there is none); it moves left only if it would cover a link, heading, control or target + 8 px; never in the bottom-right 400×200 px (CR-03 round 2, builder's rule accepted). Max height = viewport height − card top − 24 px. Layout, top to bottom:
  1. Eyebrow, Poppins 500 16 px muted: the card kind, "What to bring" / "Apa perlu dibawa", "Steps" / "Langkah-langkah", "Fee" / "Bayaran", "Deadline" / "Tarikh akhir". Right of it, the shrink (–) and close (×) icons, 44 px hit areas, muted, `aria-label` "Shrink" / "Kecilkan", "Close" / "Tutup".
  Progress ("1 of 4 done") always sits on its own line under the kind, with no "·" separator, in both languages, so EN and MS look the same.
  2. **The one big fact**, Poppins 600 40 px/1.15 ink, up to 2 lines, for example "3 documents" / "3 dokumen", "RM 20". Only if it needs a 3rd line at 40 px, it drops to 28 px (max 3 lines). When the reply has no single fact, the title takes this slot at 28 px. One line under it, Lora 18 px muted: the task the fact is about ("For your passport collection" / "Untuk kutipan pasport anda"). Never fill it with the portal or source name; with no task, omit the line.
  3. 24 px gap, then the checklist: rows of min 44 px, 28 px circle (1.5 px `--tt-gray-500`) + Lora 16 px ink text, max 6 items, more behind "Show all {n}" / "Tunjuk semua {n}". Up to 6 items never scroll and are never cut off; the card grows instead. The list scrolls only when the max height is reached, and then the cut-off row is at least half visible above a 16 px muted "Scroll for more" / "Tatal untuk lagi". The whole row is the hit area.
  4. Optional button, full width, 48 px, ink fill, cream Poppins 500 18 px: "Open the official page" / "Buka laman rasmi". Only when the URL comes from a link on the current page or the knowledge pack and its host matches the `*.gov.my` allowlist; it opens only on this click (BRIEF.md navigation rule). Never a model-written URL.
  5. Hairline `--tt-gray-300`, then the quiet source line, Lora 16 px muted: "Source: {name} · {d MMM yyyy}" / "Sumber: {name} · {d MMM yyyy}"; page text = "This page" / "Halaman ini"; MS months Jan Feb Mac Apr Mei Jun Jul Ogo Sep Okt Nov Dis.
  Entrance translateY 8→0 + fade, 200 ms. It stays until × or the next card; **Esc does not close it**, because the user keeps it while working.
- **S12 `card-ticked`**. Clicking a row ticks it: circle fills `--tt-green` with a cream check (150 ms), text turns muted, no strike-through, no reordering. The eyebrow gains "1 of 4 done" / "1 daripada 4 selesai". Ticks are saved in `chrome.storage.session` by card id.
- **S13 `card-pill`**. Shrink: the card collapses to a pill in the same corner over 250 ms. Cream, 48 px high, 1 px `--tt-gray-500`, `--tt-shadow-float`, Poppins 500 18 px ink: a small progress ring (green arc for done share) + the big fact + " · 1 of 4" / " · 1 daripada 4". Click or Enter reopens it.
- **S14 `card-steps`**. A steps card shows "Step 2 of 4" / "Langkah 2 daripada 4" as the big fact; the current step row is Poppins 500, done steps are ticked.
- Kept card or pill is restored after navigation in the same tab (from `chrome.storage.session`), so the checklist follows the user through the task.

### Page change, not found, context menu
- **S15 `page-changed`**. After navigation within a task (P6 auto-continue), the thinking pill appears with "new page, finding the next step…", then S08.
- **S16 `not-found`**. No source supports an answer (C6): S10b bubble "I couldn't find that on the official pages." / "Saya tidak jumpa maklumat itu di laman rasmi." If the page has a help or contact link (help, contact, hubungi, bantuan, aduan, FAQ), the buddy flies there, marks it, and the bubble adds "This link reaches {agency} help." / "Pautan ini untuk bantuan {agency}." Otherwise a card: big fact "{agency} help" / "Bantuan {agency}", button "Open the official page" to the agency contact link from the agency index. Never a guess.
- **S17 `context-explain`**. Right-click selection → "Explain with Tuntun" / "Terangkan dengan Tuntun" (https://developer.chrome.com/docs/extensions/reference/api/contextMenus). Thinking pill at bottom-centre, then corner marks around the selection's bounding rect and the bubble or a card. CR-02 R3-M1 source rule kept.

### Settings, first run, errors
- **S18 `popup`**. 320 px, cream, tokens fonts. Language [English | Bahasa Melayu]; toggles "Voice" / "Suara", "Captions" / "Sari kata", "Side button" / "Butang tepi" (switch 44×24, on = ink track with cream knob); tip "Press Alt + T to talk. Hold Alt + T for more." / "Tekan Alt + T untuk bercakap. Tahan Alt + T untuk pilihan lain." and "Change it in chrome://extensions/shortcuts" / "Tukar di chrome://extensions/shortcuts". Defaults: English, voice on, captions off, side button on.
- **S19 `popup-unsupported`**. On a page where the content script cannot run (non-`gov.my`, `chrome://`, Web Store, PDF viewer, pages open before install): popup top note "Tuntun works on Malaysian government websites (.gov.my)." / "Tuntun berfungsi di laman web kerajaan Malaysia (.gov.my)." Alt+T there sets badge "?" for 3 s (https://developer.chrome.com/docs/extensions/reference/api/action#method-setBadgeText). For a page opened before install, the note reads "Reload this page to use Tuntun." / "Muat semula halaman ini untuk guna Tuntun."
- **S20 `no-speech`**. S10b bubble: "I didn't hear anything. Press Alt + T and try again." / "Saya tidak dengar apa-apa. Tekan Alt + T dan cuba lagi." Fades after 6 s.
- **S21 `setup-tab`**. Opens once on install; the only setup screen. Cream page, centred 520 px column. H1 Poppins 600 32 px "Let Tuntun hear you" / "Benarkan Tuntun mendengar". Lora 18 px: "Tuntun listens only after you press Alt + T. Nothing is recorded otherwise." / "Tuntun hanya mendengar selepas anda tekan Alt + T. Selain itu, tiada apa-apa yang dirakam." Button 48 px ink, cream text: "Allow microphone" / "Benarkan mikrofon". After grant: "Ready. On a .gov.my page, press Alt + T, or use the Tuntun tab on the left edge." / "Sudah sedia. Di laman .gov.my, tekan Alt + T, atau guna tab Tuntun di tepi kiri." plus "Test voice" / "Uji suara". Language switch top-right.
- **S22 `setup-denied`**. Error tint panel, `--tt-error` text: "The microphone is blocked. You can still type your questions." / "Mikrofon disekat. Anda masih boleh menaip soalan." Steps: "Click the icon left of the address, set Microphone to Allow, then press Try again." / "Klik ikon di kiri alamat, tetapkan Mikrofon kepada Benarkan, kemudian tekan Cuba lagi." Button "Try again" / "Cuba lagi". With the mic denied, Speak opens S23 and Type works as normal.
- **S23 `mic-denied-onpage`**. Error bubble bottom-centre (error tint, 1 px `--tt-error`): "Tuntun can't use the microphone." / "Tuntun tidak dapat guna mikrofon." Buttons "Type instead" / "Taip saja" (opens S06, primary) and "Set up microphone" / "Sediakan mikrofon" (opens S21).
- **S24 `network-error`**. Error bubble: "Can't reach Tuntun right now. Check your internet and try again." / "Tuntun tidak dapat dihubungi sekarang. Semak sambungan internet anda dan cuba lagi." Button "Try again" / "Cuba lagi" resends the last transcript.
- **S25 `rate-limited`**. HTTP 429: "Too many questions at once. Please wait a moment." / "Terlalu banyak soalan serentak. Sila tunggu sebentar." plus a live line "Try again in {n} seconds" / "Cuba lagi dalam {n} saat" from `Retry-After` (default 60). No button.
- Error bubbles stay until Esc, the next Alt+T, or 10 s.
- **S26 `reduced-motion`** (`prefers-reduced-motion: reduce`). No buddy flight: marks fade in at the target in 120 ms. No mark settle, no dot bounce (dots static at full opacity; words still change), no menu scale, no card slide or shrink animation. The waveform still moves; it is information.

## 5. Visual rules
- Text ≥ 16 px everywhere, WCAG AA (4.5:1) for text, 3:1 for marks, dots and controls. Hit targets ≥ 44 px.
- Accent orange `#d97757` appears only on ink. On cream or white, use `--tt-accent-strong`.
- Nothing ever covers the target: bubble, card, pill and menu rects stay off target + 8 px. The bubble also never covers any form field, meaning its input and its label text. The card and the shrunk pill sit below the site header (the first fixed or sticky band, or the top 96 px if there is none), never over its login or navigation links; the bar and pill sit bottom-centre, away from agency chat widgets (usually bottom-right) and the dock (left).
- One shadow level per surface, no glows, gradients, blur or coloured side stripes.

## 6. Text rules (C1, C8, unchanged)
- SHOW ≤ 6 words when pointing; the big fact or a short title for cards. SPEAK 1-2 short sentences.
- Never show or speak a URL. Never end SHOW or SPEAK on "at, on, to, here, di, pada, ke".
- Anything to act on or remember goes on the card with its source, never only in SPEAK.
- Status words lowercase with "…"; everything else sentence case. No emoji in the overlay.

## 7. Challenges to the owner
- **C1** Release-in-centre cancels (decision 2) would make a slow Alt+T press, common for older users, open the menu and then do nothing; the spec makes a centre release without movement = Speak, and cancel stays on Esc, right-click, or returning to the centre.
- **C2** Icon-only hover circles (decision 7) are hard for parents to read; the spec adds visible "Speak" / "Type" labels.

## 8. Acceptance checklist

Auto (tuntun-qa):
- A1. `screens.mjs` writes one PNG per state S01-S26 (with S04c, S10b, S10c) in EN and MS.
- A2. Every overlay text node has computed `font-size` ≥ 16 px (shadow root scan).
- A3. The pairs in §2 meet their stated ratio within 0.1; text ≥ 4.5:1, marks and dots ≥ 3:1 against white and `#141413`.
- A4. At rest on a supported fixture, the shadow root shows only the dock (no buddy, bar, pill, bubble or marks); none at all on a non-gov fixture.
- A5. Latency log meets the §1 budgets with the mock ILMU.
- A6. A simulated Alt+T with keyup at 120 ms logs `press` and opens S05; with no keyup by 300 ms logs `hold` and opens S03; with `document.hasFocus()` false logs `nofocus-press`.
- A7. In a hold, the recorded audio is dropped: no STT request is made (proxy mock log).
- A8. Pointer at 60 px in each sector selects that option; release picks it; Esc, right-click and return-to-centre release cancel; release in the centre with no movement opens S05.
- A9. Waveform bar heights change at least 5 times during the fake-mic clip and sit at 4 px in silence.
- A10. Status words appear in event order, each ≥ 400 ms, and each matches a logged pipeline event; "checking official pages…" appears only on runs that fetched.
- A11. Flight starts ≤ 50 ms after audio `playing`; marks visible 600 ±50 ms later; with TTS delayed 3 s, the flight starts at 1200 ±100 ms after the reply.
- A12. No buddy element exists in S10b or S16-without-link runs; no arrow element exists once marks are shown.
- A13. Exactly 4 corner mark elements. Every `box-shadow` in the overlay uses `rgba(20,20,19,a)` with a ≤ 0.12 and a y-offset > 0; blur ≤ 12 px, except `--tt-shadow-card` (cards only) ≤ 24 px. No `filter`, gradient or coloured shadow. (CR-03 round 1: 24 px kept for cards; a neutral offset shadow is lift, not glow.)
- A14. Bubble opacity 0 between 4.0 and 4.5 s after audio `ended`; marks present then and gone by 20.5 s.
- A15. Bubble, card, pill and menu rects never intersect target + 8 px (every S03-S17 PNG's DOM). On a dense-form fixture (the m4 mock layout) the bubble covers no input, field label, button or link, and the card and pill cover nothing in the site header. The card and pill never sit in the bottom-right 400×200 px, where a fixture "Tanya Kami" chat widget lives.
- A16. Card: ticking sets the circle fill to `#788c5d` and the "n of m done" text; shrink then reopen keeps ticks; ticks and the card survive a same-tab navigation; Esc leaves the card open. A 6-step MS card with a 3-line fact at 1366×768 shows every row fully, with no scrollbar.
- A17. "Open the official page" only renders for an allowlisted host from page links or the pack, and opens a tab only on click (a test with a model-written URL renders no button).
- A18. `lang=ms` leaves no English string on screen in any state (string-table diff).
- A19. With `reducedMotion: 'reduce'`, no transition or animation over 150 ms runs except the waveform, and no flight positions are recorded.
- A20. No font or other request goes to a non-extension, non-proxy origin (network log).

Human (owner, then a parent):
- H1. The look reads as calm and premium on a real gov page, not like a generic AI widget (owner).
- H2. A parent finds the left-edge tab unprompted within 10 s.
- H3. A parent spots the corner marks within 2 s.
- H4. The card's big fact can be read at arm's length on a 14" laptop by a 60+ reader.
- H5. Malay copy, including the lowercase status words, sounds natural to a native speaker.
- H6. The radial menu feels like a ping wheel, and accidental holds are harmless (owner).
- H7. Real Alt+T press and hold in branded Chrome on Windows, with the logged path (UNVERIFIED so far).
- H8. Bundled Poppins and Lora render in the overlay on a real gov page (UNVERIFIED so far).

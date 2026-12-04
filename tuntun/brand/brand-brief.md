# Tuntun brand brief

Owner: tuntun-brand. Built on `docs/ux-spec.md` (CR-03), `prompts/cr-03-quiet-companion.md` and **`extension/tokens.css`, which is the source of truth for colour, type, radii, shadows and timings**. Owner decisions of 2026-12-03: the mark is the penunjuk arrowhead; the look is the extension's current tokens.css look; Malay is casual and friendly everywhere.

## Figma pages

File: https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design

| Page | Contents | Link |
|---|---|---|
| Tuntun · 01 Brand & logo | positioning, name, the penunjuk mark at 16/32/128 px on white, cream, ink and portal blue with measured contrast, lockups, dock, the "Proportions" study (1 : 1 chosen, 1 : 1.1 and 1.15 : 1 as alternatives), one "explored, not chosen" row, the in-page buddy on a mock portal | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=5-2 |
| Tuntun · 02 Colour | every tokens.css colour with its role, WCAG table computed in the file, rules, ILMU and Claude notes | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=7-2 |
| Tuntun · 03 Typography | Poppins and Lora with licences, type scale by token in EN and MS, measured Malay length check | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=8-2 |
| Tuntun · 04 Components | buttons and product controls in 5 states, cards, bubble, speaking bar, thinking pill (now with Cancel), dock, radial menu, spacing, motion; annotations name tokens | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=10-2 |
| Tuntun · 05 Screens | S02, S03, S05, S07, S09, S11, S13 in EN and MS on a mock JPN page, 1366×768 | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=13-2 |
| Tuntun · 06 Status copy | rotation rule, the thinking pill per event in EN and MS, every variant measured in Poppins Medium 18 | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=21-2 |
| Tuntun · 07 Landing | desktop 1440 and mobile 390 in English, plus the hero and CTA in Malay at both widths | https://www.figma.com/design/AAw9U1qfEfy3J7ZHDAzklZ/Design?node-id=47-2 |

## 1. Positioning

**Line:** Tuntun holds your hand through a government website. It points at the next step and says it out loud.

**Audience:** Malaysian parents, retirees and first-time users who must finish a task on a `.gov.my` portal and get lost on dense pages (BRIEF.md).

**Personality:**
- **Sabar (patient).** It never rushes you and never shows a timer.
- **Jelas (clear).** It gives one step per sentence and one big fact per card.
- **Hormat (respectful).** You stay in control. It points and speaks, and never clicks for you.

**Tuntun is not** a chatbot you read, an autopilot (it never clicks or submits), a government service, or an ILMU look-alike.

## 2. Name and mark

- **Pronunciation:** /tun.tun/, said "TOON-toon", two equal syllables.
- **Meaning:** *menuntun* means "to help someone walk by holding their hand, to lead" (Kamus Dewan Edisi Keempat, https://prpm.dbp.gov.my/cari1?keyword=tuntun).
- **Casing:** "Tuntun" in sentences. The wordmark is lowercase "tuntun" in Poppins SemiBold at −2% tracking, beside the mark.

**The mark is the penunjuk (pointer) arrowhead at 1 : 1** (owner feedback 2026-12-03: shorter and wider). Path `M13 2 L24 24 L13 18.5 L2 24 Z` on a 26 grid: 22 × 22, notch 5.5 deep (25% of the height), and a 0.41-unit radius on the tip (2 px at 128 px). The toolbar icon, the dock and the pointer that flies to the target are one object.

**Why 1 : 1:** at 16 px it is the widest shape that still reads as a pointer; 1.15 : 1 starts to read as a caret or a tent. Beside "tuntun" it sits as a square block matching the lowercase x-height rhythm. **Alternatives** 1 : 1.1 (20 × 22) and 1.15 : 1 (23 × 20) stay on page 01, section "Proportions", for switching.

| Surface | Fill | Edge | Measured (page 01, WCAG 2.1 formula) |
|---|---|---|---|
| white, cream (toolbar, popup, lockup) | `--tt-accent-strong` | none | 4.23:1 on white, 4.01:1 on cream: passes 3:1 for graphics |
| ink (dock, dark toolbar) | `--tt-accent` | none | 5.90:1 on ink |
| portal blue `#0B3D91` | `--tt-accent-strong` | `--tt-cream` halo, 2 grid units outside with a round join: 1.2 px at 16, 2.5 px at 32, 9.8 px at 128 | fill alone 2.38:1 fails; the cream halo is 9.53:1 |

Page 01 shows each case at 16, 32 and 128 px. At 16 px the arrowhead is a 13.5 × 13.5 px solid shape with a 3.4 px notch.

**The buddy** is the penunjuk in a 26 px box (`--tt-buddy`), drawn 22 × 22, `--tt-accent-strong` with a 2 px cream halo, tilted toward its target in flight. On landing it becomes the corner marks.

**Explored, not chosen:** star drafts 1–4, D Beriring, E Pimpin, F Anyam, and A Titik, B Jejak, C Kata. They are one text row on page 01.

## 3. Colour

All values are from `extension/tokens.css`. The palette comes from Anthropic's published brand colours (tokens.css header, https://github.com/anthropics/skills/blob/main/skills/brand-guidelines/SKILL.md); the owner chose this look knowingly.

| Role | Token | Hex | Use |
|---|---|---|---|
| text | `--tt-ink` | `#141413` | text, pills, primary buttons, dock |
| surface | `--tt-cream` | `#faf9f5` | card, bubble, menu, popup; text on ink |
| accent | `--tt-accent` | `#d97757` | decoration on ink only: waveform, thinking dots, dock mark |
| highlight | `--tt-accent-strong` | `#c15f3c` | corner marks, buddy, logo on light, focus ring |
| success | `--tt-green` | `#788c5d` | ticked checkbox fill; never text |
| warning | none | | tokens.css has no warning colour and v0.1 has no warning state. A caution is ink text on a `--tt-gray-300` panel. |
| error | `--tt-error` on `--tt-error-tint` | `#b42318` on `#fdf1ee` | error text, border and bubble |
| secondary text | `--tt-muted` / `--tt-muted-on-ink` | `#5e5d59` / `#b0aea5` | on cream / on ink |
| borders | `--tt-gray-500`, `--tt-gray-300`, `--tt-line` | `#b0aea5`, `#e8e6dc`, `rgba(20,20,19,.12)` | decorative outer border; dividers and hover fill; hairline card edge |
| other | `--tt-white`, `--tt-blue` | `#ffffff`, `#6a9bcc` | page white; reserved, unused |

**Contrast** uses the WCAG 2.1 ratio (L1 + 0.05) / (L2 + 0.05) on sRGB relative luminance (https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio), computed by the page-02 build script. AA is 4.5:1 for text (SC 1.4.3). UI is 3:1 for large text, marks and controls (SC 1.4.11). `line` is composited at 12% first.

| Token | on white | on `#faf9f5` | on `#0B3D91` | intended pair |
|---|---|---|---|---|
| ink | 18.43 AA | 17.50 AA | 1.84 fail | cream on ink 17.50 AA |
| cream | 1.05 fail | 1.00 fail | 9.53 AA | cream on ink 17.50 AA |
| gray-500 | 2.22 fail | 2.11 fail | 4.52 AA | decorative only |
| gray-300 | 1.25 fail | 1.19 fail | 8.03 AA | ink on gray-300 14.73 AA |
| accent | 3.12 UI | 2.96 fail | 3.22 UI | accent on ink 5.90 |
| accent-strong | 4.23 UI | 4.01 UI | 2.38 fail | on ink 4.36 UI |
| green | 3.68 UI | 3.49 UI | 2.73 fail | tick on cream 3.49 UI |
| muted | 6.59 AA | 6.26 AA | 1.52 fail | on cream 6.26 AA |
| muted-on-ink | 2.22 fail | 2.11 fail | 4.52 AA | on ink 8.29 AA |
| error | 6.57 AA | 6.24 AA | 1.53 fail | on error-tint 5.95 AA |
| error-tint | 1.11 fail | 1.05 fail | 9.09 AA | error text on it 5.95 AA |
| white | 1.00 fail | 1.05 fail | 10.04 AA | ink on white 18.43 AA |
| line | 1.29 fail | 1.28 fail | 1.10 fail | decorative only |
| blue | 2.93 fail | 2.78 fail | 3.43 UI | unused |

Rules that follow:
- **Coral `--tt-accent` never carries meaning on a light surface** (2.96:1 on cream). It decorates ink.
- **Marks and focus use `--tt-accent-strong`** with the 2 px cream halo (`--tt-corner-halo`), so they read on white and on blue banners.
- **Dark pills carry a 1.5 px cream edge**, because ink on portal blue is 1.84:1.
- **Progress text ("1 of 3 done") is `--tt-muted`.** Green is only the tick fill.
- **Controls that must be seen** (unticked circles, dock circles, menu options) take a `--tt-muted` border, because gray-500 is 2.22:1 on white.

**ILMU:** ILMU's site uses the gradient `#0954df` to `#052e79` and link blue `#015ffd` (https://www.ilmu.ai/_astro/SiteHeader.BO-DDPyi.css). Tuntun uses no ILMU blue, because a blue widget disappears on blue portals. The tie is said in words: "Built on ILMU" on the landing page.

**Claude:** the palette and the Poppins + Lora pair are Claude's published ones. Tuntun stays its own through the penunjuk mark (no spark), the lowercase wordmark, coral kept off light surfaces, and casual Malay-first copy.

## 4. Typography

| Token | Family | Licence | Source |
|---|---|---|---|
| `--tt-font-head` | Poppins 400, 500, 600 | SIL OFL 1.1 | https://github.com/google/fonts/tree/main/ofl/poppins |
| `--tt-font-body` | Lora variable 400–700 | SIL OFL 1.1 | https://github.com/google/fonts/tree/main/ofl/lora |

Both are bundled as woff2 in `extension/fonts/` with their `OFL.txt`, never from a CDN (tokens.css lines 8–17). Fallbacks are Arial and Georgia.

Poppins is for headings, labels, buttons, status words and the wordmark. Lora is for body, checklist items, captions, the source line, the transcript and the landing headline.

**Type scale** (minimum 16 px, page 03):

| Token | Style | Example EN / MS |
|---|---|---|
| `--tt-text-fact` 40 | Poppins SemiBold, `--tt-lh-tight` | 3 documents / 3 dokumen |
| `--tt-text-xl` 28 | Poppins SemiBold | Renew your MyKad / Tukar MyKad baru |
| `--tt-text-lg` 20 | Poppins SemiBold (bubble, menu) | This is the login button. / Ni butang log masuk. |
| `--tt-text-md` 18 | Poppins Medium (status) | reading the page… / tengah baca page ni… |
| `--tt-text-md` 18 | Lora Regular (checklist, captions), `--tt-lh-text` | Police report, if it was lost / Laporan polis, kalau hilang |
| `--tt-text-sm` 16 | Lora Regular (source, hints) | Source: JPN · 3 Dec 2026 / Sumber: JPN · 3 Dis 2026 |
| `--tt-text-sm` 16 | Poppins SemiBold (eyebrow) | What to bring / Apa nak bawa |

**Malay length check** (measured in Figma at each string's real style, page 03): the widest ratio is 1.67× ("listening…" 89 px, "tengah dengar…" 149 px). "1 dah siap, 2 lagi" is 1.56× "1 of 3 done". "Tambah ke Chrome" is 1.32× "Add to Chrome". "Buka laman rasmi" is narrower than "Open the official page" (0.84×). Pills, chips and menu options hug their text; only the card (380) and bubble (max 340) are fixed.

## 5. Shape, iconography and motion

- **Radii:** `--tt-radius-pill` 999, `-card` 20, `-bubble` 14, `-button` 12, `-kbd` 6.
- **Shadows:** `--tt-shadow-float` for pills and bubbles, `--tt-shadow-card` for the card. Soft and short, never a glow.
- **Strokes:** icons 2 px, round caps, 20 px grid. Hairline edges use `--tt-line`. The pill edge is 1.5 px cream.
- **Buddy:** `--tt-buddy` 26 px box; the 1 : 1 arrowhead inside is 22 × 22 px with a 2 px `--tt-cream` halo, so its full footprint is 26 × 26.
- **Corner marks:** four L shapes around the target + `--tt-corner-pad` 6. Arm min(`--tt-corner-arm` 16, 25% of the shorter side). 3 px `--tt-accent-strong` (`--tt-corner-stroke`) over a 2 px cream halo (`--tt-corner-halo`), round caps. They settle over `--tt-dur-settle` 250 ms.
- **Speaking bar:** ink pill, `--tt-pill-h` 56, padding 6 6 6 20, gap 14. 14 `--tt-accent` bars (3 wide, 3 apart, 4–24 px), the status word in cream, then **Cancel / Batal** (ghost, 1.5 px `--tt-muted-on-ink` border, drops the recording, same as Esc) and **Done / Siap** (cream fill, sends), each 44 high, 8 apart.
- **Thinking pill:** ink, padding 12 14 12 24, radius 28, max 560. Three 8 px `--tt-accent` dots bouncing 6 px over `--tt-dur-dots` 1000 ms with a 120 ms stagger, one lowercase word, the transcript in Lora 16 `--tt-muted-on-ink`, then **Cancel / Batal** (the same ghost button), which stops the request. Esc does the same.
- **Card placement:** top-right, `--tt-edge` 24 in, top = site header bottom + 16. If that spot covers a link, field or button, the card slides left along the same top line to the first clear spot. If none exists, it opens as the shrunk pill. On page 05 S11 it sits at x 520, between the form inputs and "Pautan pantas".
- **Bubble placement:** never over a form field's input or label; try right of the marks first and step past links in that row.
- **Buttons:** 48 high, padding 0 × 20, label Poppins SemiBold 18, radius 12. Primary ink, secondary cream with a 1.5 px ink border, ghost no fill. Hover fills `--tt-gray-300` (primary goes to 86% ink), pressed scales to 0.98, focus is a 3 px `--tt-accent-strong` ring 2 px out (cream on ink), disabled text `--tt-gray-500`.

**Motion:** one thing moves at a time; things leave the way they came; ease-out only (`--tt-ease`); only the waveform and dots loop, and only while busy. Timings by token: `--tt-hover-in` 120, `--tt-dur-fast` 150, `--tt-dur-base` 200, `--tt-dur-settle` 250, `--tt-hold-ms` 300, `--tt-status-min` 400, `--tt-hover-out` 400, `--tt-dur-fade` 400, `--tt-dur-flight` 600, `--tt-dur-dots` 1000 ms. Reduced motion uses the tokens.css overrides (base, settle and flight 0, fade 120).

## 6. Voice and tone

The voice is a helpful anak saudara beside a pakcik or makcik at the family PC: warm, plain, brief, respectful and truthful. **Casual and friendly, always, in both languages**, on every screen. No puns, no "oops", no emoji. SHOW is at most 6 words; SPEAK is 1 or 2 sentences. Status words are lowercase with "…", at most 22 characters.

**English**

| Do | Don't |
|---|---|
| This is the login button. | Great question! To log in, you'll want to locate the button labelled… |
| Type your MyKad number here. | Please input your 12-digit NRIC into the designated field. |
| reading the page… | Reading The Page… / Processing your request |
| Sorry, I couldn't find that. Try JPN's help page, here. | Sorry, something went wrong! 😅 |
| Bring 3 documents. They're on the card. | You may need several documents, such as… |

**Bahasa Melayu** (no "anda"; "pakcik" or "makcik" only if the user used it; never "awak", "kau" or "kamu")

| Do | Don't |
|---|---|
| Ni butang log masuk. | Sila klik pada butang yang tertera "Log Masuk" untuk meneruskan. |
| Taip nombor MyKad kat sini. | Sila masukkan nombor MyKad anda di ruangan yang disediakan. |
| tengah baca page ni… | Membaca Halaman… / Sedang memproses permintaan anda |
| Maaf, tak jumpa yang tu. Cuba page bantuan JPN, kat sini. | Maaf, ralat telah berlaku! 😅 |
| Bawa 3 dokumen ya. Senarai ada kat kad. | Anda mungkin perlu membawa beberapa dokumen seperti… |

Malay UI strings now on page 05: Cakap, Taip, Lepas ni apa?, Terangkan page ni, Lepas untuk pilih · Esc untuk batal, tengah dengar…, tengah baca page ni…, Batal, Siap, Tekan ni untuk semak kelayakan., Apa nak bawa, 1 dah siap, 2 lagi, Untuk tukar MyKad baru, Laporan polis, kalau hilang, 3 dokumen · 1 dah siap. Gov-page text in the mocks stays in the portal's own formal Malay. Native-speaker review is still human item H5.

### Status copy (page 06)

**Limits:** at most 22 characters and 240 px at Poppins Medium 18. Remeasured after the switch to Poppins: the widest English word is "new page, one moment…" at 228 px and the widest Malay is "susun jawapan ringkas…" at 223 px. The earlier 220 px limit assumed Plus Jakarta Sans.

**Rotation rule:**
1. A new event shows its first (plainest) word at once.
2. While the same event runs, switch words every 2.5 s with the 150 ms cross-fade. A new event always replaces the rotation.
3. Never repeat a word twice in a row; pick at random from those not yet shown.
4. Every word stays at least `--tt-status-min` 400 ms.
5. No word may name a step that has not started. Screen readers hear only the first word per event (aria-live polite).

**Not-found and error tone:** say what happened, then one next step ("I didn't catch that. Press Alt + T and try again." / "Tak dengar apa-apa tadi. Tekan Alt + T, cuba lagi ya."). Tuntun owns the problem ("Sorry, I couldn't find that." / "Maaf, tak jumpa yang tu."). When nothing is found, point to the agency's own help link.

**Strings for `i18n.js`:**

```json
{
  "hearing": {
    "en": ["hearing you…", "getting your words…", "catching that…", "noting what you said…"],
    "ms": ["tengah dengar…", "kejap, nak dengar…", "dengar elok-elok…", "nak faham betul-betul…"]
  },
  "reading": {
    "en": ["reading the page…", "having a look…", "looking over the page…", "looking at each box…"],
    "ms": ["tengah baca page ni…", "kejap, tengok page…", "tengok kotak-kotak…", "baca elok-elok…"]
  },
  "checking": {
    "en": ["checking the source…", "looking it up…", "double-checking…", "opening a linked page…"],
    "ms": ["semak sumber rasmi…", "kejap ya, nak cari…", "pastikan betul dulu…", "buka page berkaitan…"]
  },
  "answering": {
    "en": ["working it out…", "finding your answer…", "putting it simply…", "one moment…"],
    "ms": ["tengah fikir…", "kejap ya, nak jawab…", "fikir jawapan dulu…", "susun jawapan ringkas…"]
  },
  "newpage": {
    "en": ["new page, one moment…", "you’re on a new page…", "reading the new page…", "finding the next step…"],
    "ms": ["page baru, kejap ya…", "dah masuk page baru…", "baca page baru ni…", "cari langkah lepas ni…"]
  }
}
```

## 7. What Tuntun shares with Claude, and where it differs

| Shared (by owner choice) | Tuntun's own |
|---|---|
| ink, cream and coral palette; Poppins + Lora | the penunjuk mark instead of a spark; lowercase "tuntun" wordmark |
| calm, generous whitespace, soft short shadows | coral only on ink; marks in accent-strong with a cream halo for blue portals |
| streaming, unhurried text | status words tied to real pipeline events, casual Malay first, voice leads |

## 8. Design tokens

This JSON maps 1:1 to `extension/tokens.css`: each key is the CSS custom property without `--tt-`, with the same value. No keys are added or removed.

```json
{
  "ink": "#141413",
  "cream": "#faf9f5",
  "gray-500": "#b0aea5",
  "gray-300": "#e8e6dc",
  "accent": "#d97757",
  "blue": "#6a9bcc",
  "green": "#788c5d",
  "accent-strong": "#c15f3c",
  "muted": "#5e5d59",
  "muted-on-ink": "#b0aea5",
  "white": "#ffffff",
  "error": "#b42318",
  "error-tint": "#fdf1ee",
  "line": "rgba(20, 20, 19, 0.12)",

  "font-head": "\"Tuntun Poppins\", Poppins, Arial, sans-serif",
  "font-body": "\"Tuntun Lora\", Lora, Georgia, serif",
  "text-sm": "16px",
  "text-md": "18px",
  "text-lg": "20px",
  "text-xl": "28px",
  "text-fact": "40px",
  "lh-tight": 1.15,
  "lh-text": 1.45,
  "weight-regular": 400,
  "weight-medium": 500,
  "weight-semibold": 600,

  "space-1": "4px",
  "space-2": "8px",
  "space-3": "12px",
  "space-4": "16px",
  "space-5": "24px",
  "space-6": "32px",
  "edge": "24px",

  "radius-pill": "999px",
  "radius-card": "20px",
  "radius-bubble": "14px",
  "radius-button": "12px",
  "radius-kbd": "6px",

  "shadow-float": "0 1px 2px rgba(20, 20, 19, 0.10), 0 4px 12px rgba(20, 20, 19, 0.10)",
  "shadow-card": "0 1px 2px rgba(20, 20, 19, 0.06), 0 8px 24px rgba(20, 20, 19, 0.08)",

  "hit": "44px",
  "dock-w": "40px",
  "dock-rest": "28px",
  "dock-h": "64px",
  "pill-h": "56px",
  "menu-radius": "104px",
  "menu-dead": "28px",
  "card-w": "380px",
  "corner-arm": "16px",
  "corner-stroke": "3px",
  "corner-halo": "2px",
  "corner-pad": "6px",
  "buddy": "26px",

  "ease": "cubic-bezier(.2, .8, .2, 1)",
  "dur-fast": "150ms",
  "dur-base": "200ms",
  "dur-settle": "250ms",
  "dur-fade": "400ms",
  "dur-flight": "600ms",
  "dur-dots": "1000ms",
  "hold-ms": "300ms",
  "status-min": "400ms",
  "hover-in": "120ms",
  "hover-out": "400ms"
}
```

Values the designs use that have no token: the 1.5 px pill edge, the 80 ms press, the 86% ink hover and the 2.5 s status rotation. They are written as literals in this brief; add tokens only if tuntun-builder needs them.

## 9. Changes for tuntun-ux and tuntun-builder

1. **Mark and buddy.** The toolbar icons use the penunjuk: `--tt-accent-strong` on light toolbars, `--tt-accent` on ink, with a cream halo on blue. The buddy uses the new 1 : 1 path (§2), not the spec's old 16 × 24 arrow, in `--tt-accent-strong` with a 2 px cream halo.
2. **Thinking pill gets Cancel / Batal** (new i18n key `cancel`, shared with the speaking bar). It stops the request, like Esc.
3. **Card placement rule** (§5): slide left to the first clear spot, else open shrunk. Fixes S11 covering "Pautan pantas".
4. **Progress text** uses `--tt-muted`, not green.
5. **Control borders that need 3:1** use `--tt-muted`, not gray-500.
6. **Status word limit** is 240 px in Poppins Medium 18 (§6). `wordChecking` "checking official pages…" (24 characters) and `wordNewPage` (32 and 43 characters) in `extension/i18n.js` still break the 22-character limit.
7. **Malay copy** follows §6 everywhere; the strings listed there replace the formal ones.

## 10. Figma agent prompt

```
You are working in Figma file AAw9U1qfEfy3J7ZHDAzklZ. Call create_session first and reuse the sessionId.
Read pages "Tuntun · 01" to "Tuntun · 07" before drawing. Add new pages only; never edit or delete existing nodes.
Brand: Tuntun, a Chrome extension that points at the next step on Malaysian government sites and speaks it.
Tokens: use only tuntun/extension/tokens.css. ink #141413 (text, dark pills), cream #faf9f5 (surfaces),
accent #d97757 (decoration on ink only), accent-strong #c15f3c (marks, focus, logo on light), muted #5e5d59,
muted-on-ink #b0aea5, gray-300 #e8e6dc, green #788c5d (tick fill only), error #b42318 on #fdf1ee, line rgba(20,20,19,.12).
Fonts: Poppins (headings, labels, status), Lora (body). Minimum 16 px. Radii 999/20/14/12/6.
Mark: the penunjuk arrowhead at 1:1 (path M13 2 L24 24 L13 18.5 L2 24 Z on 26, tip rounded 2 px at 128), accent-strong on light, accent on ink, cream halo on blue.
Reuse the components on page 04 (tt/card-open, tt/card-pill, tt/source-card, tt/bubble, tt/speaking-bar,
tt/thinking-pill, tt/dock, tt/dock-hover, tt/radial-menu) as instances and override text by layer name.
Screens are 1366x768 on the mock JPN page from page 05, one English and one Malay frame per state.
Rules: no glow or gradient; status words lowercase with "…" from page 06; copy casual and friendly in both languages, Malay with no "anda";
nothing covers the target + 8 px; the bubble never covers a form field's input or label; card and pill top = header bottom + 16;
the card slides left if top-right covers a link, field or button; speaking bar and thinking pill end with Cancel/Batal (and Done/Siap on the bar);
bar and pill bottom-centre 24 px up; dock at the left edge, mid-height. Copy for each state is in tuntun/docs/ux-spec.md section 4.
After each page, call get_screenshot and fix any overlap, clipped text or contrast failure before moving on.
```

## 11. Landing page (Figma page 07, design only)

**Link target for every CTA:** `https://github.com/oscar-chj/ilmu-hackathon-2026/releases/latest` (set as the hyperlink on each "Add to Chrome" label). The footer links to the repo.

**Frames:** desktop 1440 English, mobile 390 English, and desktop and mobile Malay frames with the hero and CTA only. Cream background, Lora headlines, Poppins labels, mock portals instead of photos.

**Section order and copy (English):**

1. **Nav:** lockup · "How it works" · "Trust" · [Add to Chrome].
2. **Hero.** Eyebrow "For gov.my websites · in English and Bahasa Melayu". Headline "Lost on a government website? Tuntun shows you where." Sub "A Chrome extension that guides you through Malaysian government pages. Ask out loud, and it points at the exact link or line, then says the answer." [Add to Chrome]. Product shot: the mock JPN page with the dock, corner marks on "Temu janji dalam talian" and the bubble "Book your slot here." placed left of the link, clear of the form.
3. **The pain point.** Eyebrow "The problem". "Makcik Rosnah, 62, just wants to renew her MyKad." / "The page has dozens of links, three menus and a notice about maintenance. Nothing says where to start, so her cursor wanders." Visual: a dense mock portal with her cursor's dotted wandering path. Cards: "Call the hotline: She waits on hold, then writes the steps on the back of an envelope." "Ask the kids: Her son talks her through it on WhatsApp after work. Maybe tomorrow." "Queue at the counter: She takes half a day off to stand in line for something she could do at home." Closing line: "Every workaround costs someone else's time. Tuntun gives her the next step, right on the page, in her own words."
4. **What Tuntun does.** "It points. It speaks. You stay in charge." Tiles:
   - 01 "Ask out loud": "Press Alt + T or the button on the left, then just ask, in Malay, English or a mix." The visual is the speaking bar.
   - 02 "It points at the spot": "Corner marks land on the exact link, field or line, with a short note beside it."
   - 03 "It reads the answer aloud": "One or two short sentences, spoken and shown, with the official source underneath."
   - 04 "It never clicks for you": "Tuntun points and speaks. You press the button yourself, so you stay in charge."
5. **Trust.** "Answers come from the page, or it says it couldn't find one."
   - "From the page or an official source": "Tuntun answers from the page you're on or from official agency pages, and shows which one."
   - "Honest when it doesn't know": "If the answer isn't on the page or an official source, it says so and points to the agency's own help."
   - "Private details stay private": "IC numbers, phone numbers, emails and long digit runs are redacted before anything is sent. What you type in a form is never sent."
   - "Built on ILMU.": "Speech, answers and voice run on ILMU's models through Tuntun's own proxy, so no API key lives in the extension."

   These claims come from BRIEF.md hard rules.
6. **Final CTA.** "Next time, she can do it herself." / "Free. Made for the ILMU Hackathon 2026." [Add to Chrome].
7. **Under every big CTA:** "Not on the Chrome Web Store yet: download, unzip, then Load unpacked", then 1 "Download the zip from the latest GitHub release." 2 "Unzip it into a folder you can find again." 3 "Open chrome://extensions, turn on Developer mode, click Load unpacked and pick that folder."
8. **Footer:** lockup · github.com/oscar-chj/ilmu-hackathon-2026.

**Malay (hero and CTA):** "Untuk laman gov.my · dalam BM dan English" / "Tak tahu nak tekan mana? Tuntun tunjukkan." / "Extension Chrome yang bantu kita guna laman kerajaan. Tanya je kuat-kuat, dia tunjuk link atau ayat yang betul, lepas tu sebut jawapannya." / [Tambah ke Chrome] / bubble "Tempah slot kat sini." / "Lepas ni, boleh buat sendiri." / "Percuma. Dibuat untuk ILMU Hackathon 2026." / "Belum ada kat Chrome Web Store lagi: muat turun, unzip, lepas tu Load unpacked" / 1 "Muat turun fail zip dari GitHub release terkini." 2 "Unzip dalam satu folder yang senang dicari." 3 "Buka chrome://extensions, hidupkan Developer mode, tekan Load unpacked dan pilih folder tu."

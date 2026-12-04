# UX review: CR-03 build round 1

Reviewer: tuntun-ux. Inputs: `docs/ux-spec.md` (CR-03), mocks `docs/mocks/cr03/out/m1-dock.png`, `m2-menu.png`, `m4-marks.png`, `m5-card.png` (the m3 file name was not found), and all 64 PNGs in `qa/screens/` listed in `_captured.json` (32 EN, 32 MS). Each PNG was opened.

## Verdict: CHANGES

The look is close. It is calm and cream, with no glow, and the big fact gives the card real weight. Two issues block sign-off. The card docks in the agency chatbot corner, and the Malay card header breaks apart.

## Answers to the five questions
- **Card impact.** It is mostly there. The 40 px fact, the spacing and the quiet source line read as Apple-like (`S11-card-open.png`). It still falls short of `m5-card.png` in three ways: the eyebrow says the generic "Checklist" instead of the card kind, the "For your …" line under the fact is missing or empty ("Your steps"), and the Malay header wraps into two columns. Fixes M1 and M2 below.
- **Glow.** None left. Every shadow is neutral ink at low alpha, and there are no gradients or filters. The closest thing to a glow is the 3 px orange focus ring around the type bar (m4 below).
- **Corner marks.** They are clear on white when the target is tall (`S09-landed-field.png`). They are weak on the navy header and on text selections (`S09-landed-marks.png`, `S17-context-explain.png`). On those 30-36 px targets the arm shrinks to about 8 px, and the cream halo makes the marks read as pale peach. On navy, `#c15f3c` itself is about 2.7:1 (my sRGB calculation), so only the halo carries them. Fix M3.
- **Bubble vs nearby controls.** In every build PNG the bubble sits clear of links and fields. The spec only protects the target, though, and the spec's own mock `m4-marks.png` puts the bubble on the password field. The sparse fixtures hide this. Fix M4 (spec updated).
- **Dock vs chatbots.** The dock (left, mid-height) and the bottom-centre pills are clear. The **card is not**: it docks bottom-right in the build. That is where `m5-card.png` shows the agency "Tanya Kami" chatbot. Blocker B1.

## Builder's shadow question (A13 vs 24 px)
Keep 24 px for cards. `docs/tokens.css` (`--tt-shadow-card: … 0 8px 24px rgba(20,20,19,.08)`) already says 24, so A13 conflicted with the spec's own token. A neutral shadow with a y-offset gives lift, not glow. A13 is revised in `docs/ux-spec.md` §8: blur ≤ 12 px for everything else, ≤ 24 px for `--tt-shadow-card` only, ink-coloured at alpha ≤ 0.12 with y-offset > 0, and no filter, gradient or coloured shadow.

## Issues, ranked by user impact

### Blocker
- **B1 · S11, S12, S13, S14, S16-card · card and pill in the wrong corners.** The card docks bottom-right (x 962-1341, bottom 743 in `S11-card-open.png`), which is the agency chatbot corner. The shrunk pill jumps to bottom-left beside the dock (`S13-card-pill.png`). Bottom anchoring also makes the card jump up 24 px when the eyebrow wraps (`S12-card-ticked.ms.png`, top 262 vs 286). **Fix:** use `top:24px; right:24px`, or `top:24px; left:24px` only when target + 8 px would touch it (spec S11). The pill collapses into the same corner the card used. Add a fixed "Tanya Kami" widget (bottom-right, like `m5-card.png`) to the `screens.mjs` fixtures so A15 catches this.

### Major
- **M1 · S12, S14 (MS) · eyebrow breaks into two wrapped columns.** In `S12-card-ticked.ms.png`, "Senarai / semak" and "· 1 daripada 3 / selesai" stack side by side. In `S14-card-steps.ms.png`, "Langkah- / langkah" is hyphen-broken, and the big fact drops below 40 px. **Fix:** eyebrow `display:flex; flex-wrap:wrap; column-gap:8px`, with `white-space:nowrap` on the kind and on the progress, so the progress drops to its own line when it does not fit. The big fact stays at 40 px and wraps to at most 2 lines instead of shrinking (spec S11 updated).
- **M2 · S11, S14, S16-card · the card has no context line, and the kind is generic.** The eyebrow shows "Checklist" / "Senarai semak". The spec asks for the kind: "What to bring" / "Apa perlu dibawa", "Steps" / "Langkah-langkah", and "Help" / "Bantuan" for S16. The line under the fact is missing in S11 and says only "Your steps" in S14. The S16 card also lacks its source line and the word "help". **Fix:** use the kind as the eyebrow. Add the Lora 18 px muted line "For your {task}" / "Untuk {task} anda" (`m5-card.png`: "For your driving licence renewal"). In S16, show the big fact "{agency} help" / "Bantuan {agency}" plus a source line naming the agency index entry.
- **M3 · S09, S10, S10c, S14, S16, S17 · corner marks too small on short targets.** The arm is about 8 px on header links and text selections. **Fix:** arm = clamp(12 px, 25% of the shorter side, 16 px). Keep the 3 px `--tt-accent-strong` stroke and the 2 px cream halo (spec S09 updated).
- **M4 · S09 placement (spec gap) · the bubble may cover the next control.** `m4-marks.png` puts the bubble on the "Kata Laluan" input. The build would do the same on a dense form, because placement only avoids the target. **Fix:** reject any spot that covers a visible `input, select, textarea, button, a, [role=button]` rect + 4 px. Then try right and left of the marks. If every spot covers a control, take the one with the smallest covered area. Add a dense-form fixture to A15 (spec S09 and A15 updated).
- **M5 · S22 (EN and MS) · padlock emoji.** The copy says "Click the 🔒 icon". Chrome replaced the padlock with a "tune" icon in Chrome 117 (https://blog.chromium.org/2023/05/an-update-on-lock-icon.html), so a parent will look for a lock that is not there. **Fix:** use the spec copy without the emoji, plus an inline 18 px ink SVG of the tune icon (two sliders).

### Minor
- **m1 · S01, S02, S17 · the dock covers page text on edge-to-edge layouts.** It hides the left 16 px of the "Bantuan" card and the "K" of "Kad debit" (`S17-context-explain.png`). **Fix:** 28×64 at rest, widening to 40 px over 120 ms on hover or focus (spec S01 updated).
- **m2 · S04 · the selection arc is missing.** `m2-menu.png` shows a 3 px `--tt-accent-strong` arc on the centre circle facing the selected option. The build has none. **Fix:** add the arc as in the mock.
- **m3 · S11, S14 · the bubble repeats the card or says nothing.** "3 documents" repeats the big fact, and "Your steps" and "This one." do not name the target. **Fix:** when a card opens, the bubble names the target, for example "Passport collection details." / "Maklumat kutipan pasport.", and never repeats the big fact. Give the mock replies in `screens.mjs` realistic SHOW text so the screenshots show real widths.
- **m4 · S06 · the focus ring reads as an orange halo.** The 3 px accent ring with a 2 px offset is the loudest thing on the page. **Fix:** when the type bar has focus, show a 1.5 px `--tt-ink` border and no outline. Keep the accent ring for `:focus-visible` on buttons.
- **m5 · S18, S19 · the "Off" switch is under 3:1.** The `#b0aea5` track on cream is about 2.1:1 (my sRGB calculation; WCAG 1.4.11 asks for 3:1). **Fix:** off track cream with a 1.5 px `--tt-muted` border and a `--tt-muted` knob.
- **m6 · S18, S19 · the popup is cut off at the bottom.** "Change it in chrome://extensions/shortcuts" is cut off (320×330 and 320×400). This is probably the capture viewport. **Fix:** capture at the body's `scrollHeight`. If the real popup is also clipped, remove its fixed height.
- **m7 · S21 ready · wrong body font.** The "Ready…" text is Poppins. **Fix:** Lora 18 px, as in S21 before the grant.

## Per-state result
| State | EN | MS | Note |
|---|---|---|---|
| S01 dock | CHANGES | CHANGES | m1 |
| S02 dock-hover | PASS | PASS | |
| S03 menu-open | PASS | PASS | |
| S04 menu-hover | CHANGES | CHANGES | m2 |
| S04c menu-cancelled | PASS | PASS | |
| S05 speaking-bar | PASS | PASS | waveform motion: `human`/A9 |
| S06 type-bar | CHANGES | CHANGES | m4 |
| S07 thinking | PASS | PASS | word timing: A10 |
| S08 buddy-flight | PASS | PASS | flight path: A11 |
| S09 landed-marks / field | CHANGES | CHANGES | M3, M4 (the field shot passes) |
| S10 answer-fading | PASS | PASS | |
| S10b answer-no-target | PASS | PASS | |
| S10c captions | PASS | PASS | |
| S11 card-open | CHANGES | CHANGES | B1, M2, m3 |
| S12 card-ticked | CHANGES | CHANGES | B1, M1 |
| S13 card-pill | CHANGES | CHANGES | B1 |
| S14 card-steps | CHANGES | CHANGES | B1, M1, M2 |
| S15 page-changed | PASS | PASS | |
| S16 not-found (link) | PASS | PASS | |
| S16 not-found (card) | CHANGES | CHANGES | B1, M2 |
| S17 context-explain | CHANGES | CHANGES | M3 |
| S18 popup | CHANGES | CHANGES | m5, m6 |
| S19 popup-unsupported | CHANGES | CHANGES | m5, m6 |
| S20 no-speech | PASS | PASS | |
| S21 setup-tab / ready | CHANGES | CHANGES | m7 (ready only) |
| S22 setup-denied | CHANGES | CHANGES | M5 |
| S23 mic-denied-onpage | PASS | PASS | |
| S24 network-error | PASS | PASS | |
| S25 rate-limited | PASS | PASS | |
| S26 reduced-motion | PASS | PASS | a still cannot show motion: A19 |

Cannot be judged from screenshots (`human`): motion and timing (H6, A11, A14, A19), real Alt+T (H7), bundled fonts on a real gov page (H8), Malay naturalness (H5), and whether a parent finds the dock (H2).

## Spec changes made in this review (`docs/ux-spec.md`)
A13 shadow rule; S09 arm clamp and control-avoiding placement; S11 eyebrow wrapping and 2-line big fact; S01 dock rest width 28 px; A15 dense-form and chat-widget fixtures.

## The 4 PNGs the owner should look at
1. `qa/screens/S11-card-open.png`: does the card feel impactful, and see it sitting in the chatbot corner (B1).
2. `qa/screens/S12-card-ticked.ms.png`: the broken Malay header (M1).
3. `qa/screens/S09-landed-marks.png`: the small, pale marks on the blue header (M3).
4. `qa/screens/S09-landed-field.png`: how the marks should read once M3 is fixed.

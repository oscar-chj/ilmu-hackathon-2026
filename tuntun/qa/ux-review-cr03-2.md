# UX review: CR-03 build round 2

Reviewer: tuntun-ux. Inputs: `docs/ux-spec.md`, round 1 review `qa/ux-review-cr03-1.md`, the builder's notes, and all 66 PNGs in `qa/screens/` listed in `_captured.json` (33 EN, 33 MS, captured 2026-12-03T08:59Z). I opened every PNG.

## Verdict: CHANGES

Round 1's blocker and four of its five majors are fixed. The card now sits clear of the "Tanya Kami" widget and looks like `m5-card.png`. One new major remains: the Malay steps card cuts off its last step ("Semak dan hantar") even though there is about 200 px of free space below the card.

## Blocks the owner's real-keyboard test (H7)?
None. The keyboard test uses S03-S07, and all of them pass. Fix **N1** before the parent test (H2-H4), because a parent reading a steps card would miss the final "check and send" step.

## Round 1 issues
| Id | Status | Evidence |
|---|---|---|
| B1 card/pill corner | FIXED | `S11-card-open.png`: card top-right, top about 88 px (header ends at 72). `S13-card-pill.png`: the pill is in the same corner. The "Tanya Kami" fixture sits bottom-right and is clear in every card shot. |
| M1 MS eyebrow split | FIXED, small leftover N4 | `S12-card-ticked.ms.png`: the kind and the progress no longer split into columns. `S14-card-steps.ms.png`: "Langkah 2 daripada 4" stays at 40 px over 2 lines. |
| M2 card kind and context line | PARTLY | The kinds are right ("What to bring", "Steps", "Help"). S16 has its fact and source line. The context line names the portal instead of the task, see N2. |
| M3 short-target marks | FIXED | `S09-landed-marks.png` and `S17-context-explain.png`: the arms read clearly on the navy header and on the selection. QA should measure the clamp (A13). |
| M4 bubble over controls | FIXED | `S09-landed-dense.png`: the bubble sits right of the marks and clear of every input and button. |
| M5 padlock emoji | FIXED | `S22-setup-denied.png` uses the tune icon. |
| m1 dock width | FIXED | 28 px at rest. In `S17` the "K" of "Kad debit" is now visible. |
| m2 menu selection arc | NOT FIXED | `S04-menu-hover.png`: the centre circle has no arc. |
| m3 bubble names target | NOT FIXED | "This one." / "Yang ini." (`S09-landed-marks`, `S10`, `S26`), "Type it.", "Fill this in.". See N3. |
| m4 type-bar focus | FIXED | `S06-type-bar.png`: thin ink border, no orange halo. |
| m5 Off switch contrast | FIXED | `S18`, `S19`: outlined track and muted knob. |
| m6 popup clipped | FIXED | The popup is captured at 320×800 and nothing is cut off. |
| m7 S21 ready font | FIXED | `S21-setup-tab-ready.png` uses Lora. |

## Builder's rules: decisions
- **Card 16 px below the header, moves left only to avoid links, headings or controls, never in the bottom-right 400×200 px.** Accepted. It is better than my 24 px rule because it never covers the agency's nav. Spec S11 is updated. Whether header detection works on tall sticky headers on real portals is UNVERIFIED; the owner checks it during H7.
- **The 40 px fact shrinks past 26 characters.** Accepted with a limit. At a 324 px content width, 26 characters is about where the fact needs a 3rd line, so the rule now reads: 40 px for up to 2 lines, otherwise 28 px for up to 3 lines (spec S11). No screenshot exercises it yet ("LHDN (HASiL) help" is 17 characters). Add one fixture fact of 30 or more characters.
- **Long step lists scroll with a partly cut-off last row.** Rejected for 6 items or fewer, see N1. Spec S11 and A16 are updated.

## New issues, ranked by user impact

### Major
- **N1 · S14 (MS) · the last step is cut off.** In `S14-card-steps.ms.png`, "Semak dan hantar" is cut in half and the card ends at about y 567 of 768. A parent would read 3 steps and miss the submit step. **Fix:** card max height = viewport height − card top − 24 px (656 px here). Lists of 6 items or fewer never scroll; the card grows instead. The list scrolls only past that height, and then it shows a 16 px muted "Scroll for more" / "Tatal untuk lagi" line (spec S11).
- **N2 · S11, S12, S14 · the context line names the portal, not the task.** The cards read "For your MyOnline Pasport", "For your Portal Hasil Rakyat" and "Untuk Portal Hasil Rakyat anda". These lines are ungrammatical and repeat the source line. **Fix:** use the task from the reply, for example "For your passport collection" / "Untuk kutipan pasport anda" or "For your Form BE" / "Untuk Borang BE anda". If the reply names no task, omit the line. Never fall back to the portal or source name.

### Minor
- **N3 · S09, S10, S26 · bubbles don't name the target (round 1 m3).** Use "This is the e-Filing link." / "Ini pautan e-Filing.", "Type your password here." / "Taip kata laluan di sini." and "Type your taxable income here." / "Taip pendapatan bercukai di sini." EN "Type it." and MS "Taip di sini." also say different things. Make the `screens.mjs` mock strings match across languages.
- **N4 · S12, S14 · the progress line starts with "·".** MS shows "· 1 daripada 3 selesai" at the start of a line. EN shows a double gap before the dot ("What to bring  · 1 of 3 done"). **Fix:** always put the progress on its own line under the kind, with no separator, in both languages (spec S11).
- **N5 · S10c · colour emoji in the overlay.** A pink 🔇 sits before "Voice unavailable" / "Suara tidak tersedia", which breaks §6 ("No emoji in the overlay"). **Fix:** a 16 px inline SVG speaker-off icon in `--tt-muted`, or no icon.
- **N6 · S04 · the selection arc is still missing (round 1 m2).** Add a 3 px `--tt-accent-strong` arc on the centre circle, facing the selected option.
- **N7 · S17 · "Daily limit." / "Had harian." leaves out the number.** The selection says RM5,000 a day, so SHOW should say "RM5,000 a day." / "RM5,000 sehari.". Amounts belong in SHOW or on a card, never only in SPEAK (§6).
- **N8 · S16 card · the source line has no date.** It reads "Source: LHDN (HASiL)". **Fix:** "Source: LHDN (HASiL) · {agency index date}", using the S11 format.

## Per-state result
| State | EN | MS | Note |
|---|---|---|---|
| S01 dock | PASS | PASS | |
| S02 dock-hover | PASS | PASS | |
| S03 menu-open | PASS | PASS | |
| S04 menu-hover | CHANGES | CHANGES | N6 |
| S04c menu-cancelled | PASS | PASS | |
| S05 speaking-bar | PASS | PASS | motion: A9 |
| S06 type-bar | PASS | PASS | |
| S07 thinking | PASS | PASS | |
| S08 buddy-flight | PASS | PASS | path: A11 |
| S09 landed-marks | CHANGES | CHANGES | N3 |
| S09 landed-field / dense | CHANGES | CHANGES | N3 (copy only; placement passes) |
| S10 answer-fading | PASS | PASS | |
| S10b answer-no-target | PASS | PASS | |
| S10c captions | CHANGES | CHANGES | N5 |
| S11 card-open | CHANGES | CHANGES | N2 |
| S12 card-ticked | CHANGES | CHANGES | N2, N4 |
| S13 card-pill | PASS | PASS | |
| S14 card-steps | CHANGES | CHANGES | N1 (MS), N2, N4 |
| S15 page-changed | PASS | PASS | |
| S16 not-found (link) | PASS | PASS | |
| S16 not-found (card) | CHANGES | CHANGES | N8 |
| S17 context-explain | CHANGES | CHANGES | N7 |
| S18 popup | PASS | PASS | |
| S19 popup-unsupported | PASS | PASS | |
| S20 no-speech | PASS | PASS | |
| S21 setup-tab / ready | PASS | PASS | |
| S22 setup-denied | PASS | PASS | |
| S23 mic-denied-onpage | PASS | PASS | |
| S24 network-error | PASS | PASS | |
| S25 rate-limited | PASS | PASS | |
| S26 reduced-motion | CHANGES | CHANGES | N3 only; motion: A19 |

Cannot be judged from screenshots (`human`): motion and timing (A11, A14, A19, H6), real Alt+T (H7), card placement under real sticky headers (H7), bundled fonts on a real gov page (H8), Malay naturalness (H5), and whether a parent finds the dock (H2).

## Spec changes in this review (`docs/ux-spec.md`)
- S11: the builder's placement rule; max height tied to the viewport; progress always on its own line; the fact-size rule; the context line names the task or is omitted; no scrolling for 6 items or fewer.
- A16: a 6-step MS card shows every row.

## The 4 PNGs the owner should look at
1. `qa/screens/S11-card-open.png`: the card at its best, clear of "Tanya Kami" (B1 fixed).
2. `qa/screens/S14-card-steps.ms.png`: the cut-off last step (N1).
3. `qa/screens/S09-landed-dense.png`: the bubble now avoids the form controls (M4 fixed).
4. `qa/screens/S12-card-ticked.ms.png`: the leading "·" and the portal-name context line (N2, N4).

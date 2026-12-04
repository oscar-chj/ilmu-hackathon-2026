# Tuntun brand and UI: heuristic review

Reviewer: tuntun-ux. Inputs: `docs/brand-review/01-05*.png`, `brand/brand-brief.md`, `BRIEF.md`. Method: Nielsen's 10 heuristics (https://www.nngroup.com/articles/ten-usability-heuristics/), severity 0-4 (https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/).
Bias note: I wrote `docs/ux-spec.md`. Where the spec causes a problem, the finding says "spec".
Screen refs use the page number, the state id and the language, for example "05 S09 en". Page 05 shows the 1366 px frames scaled to about 41%, so pixel sizes come from the brief and the spec, not from my eye.

## Verdict

**Overall: 6.5 / 10.** The visual system is calm, high-contrast and legible. But the two surfaces that carry the answer, the bubble (05 S09) and the card (05 S11, S13), cover the page the user is trying to use. On top of that, the error states a first-time user will hit are not designed at all.

## Your issue: bubble on 05 S09

**Confirmed, and it is worse than reported.** In 05 S09 en, "This checks if you qualify." sits over the "Tarikh lahir" label (only "Ta" shows at its left edge). It also appears to cover the top-left of the Tarikh lahir input, since only the right end of that input is visible. 05 S09 ms has the same problem with "Ini menyemak kelayakan anda.".
- Covering the input breaks the spec's own placement rule (`ux-spec.md` §4 S09: "does not cover any visible `input`…").
- Covering the label is a **spec** gap. The placement rule protects controls but not their labels, so even a correct build could hide "Tarikh lahir".
- There is free space to the right of "Set semula" inside the form card (about 400 px at full size), so the rule's "right of the marks" fallback would have fit.

## Scores by heuristic

| # | Heuristic | Score |
|---|---|---|
| 1 | Visibility of system status | 8 |
| 2 | Match between system and the real world | 7 |
| 3 | User control and freedom | 5 |
| 4 | Consistency and standards | 7 |
| 5 | Error prevention | 5 |
| 6 | Recognition rather than recall | 7 |
| 7 | Flexibility and efficiency of use | 8 |
| 8 | Aesthetic and minimalist design | 8 |
| 9 | Help users recognise, diagnose and recover from errors | 4 (provisional) |
| 10 | Help and documentation | 5 |

**1. Visibility of system status: 8.** The waveform with "listening…" (05 S05) and the dots, status word and quoted transcript (05 S07 en "How do I renew my MyKad?") tell the user that Tuntun heard them and what it is doing. The corner marks on "Semak kelayakan" (05 S09) show where to act.
- Main issue: at rest, the dock (every 05 frame) does not show whether Tuntun is ready or working on this page. This is minor.

**2. Match with the real world: 7.** The copy is plain and in the page's own words ("This checks if you qualify.", "3 documents", "Apa perlu dibawa"), and "anda" is the right register (brief §6).
- Main issue: the brand mark is an upward arrow on a dark tab at the page edge (01 "dock 40×64", 05 dock). On websites, that pattern usually means "back to top", and the same shape is the Google Maps navigation arrow. A parent has no cue that it means "ask for help".

**3. User control and freedom: 5.** Tuntun never clicks or submits, which keeps the user in charge. But the screens give no visible way out of an ask.
- Main issue: the speaking bar's only control is a square stop icon (05 S05, 04 "Stop button"). In the spec, stop means "send" (§4 S05 `aria-label` "Stop and send"), so a user who presses it to cancel sends the question instead. The thinking pill (05 S07) has no control at all. Cancel exists only as Esc, which is invisible (**spec**).

**4. Consistency and standards: 7.** The same pine and santan pills, radii and type roles appear on every component (04), and EN and MS frames match in layout (05).
- Main issue: in 05 S03 en and ms, "What's next?" is pine-filled when the menu first opens, which is the "selected" style from 04 "Radial option, hover". A user reads it as already chosen. This is minor.

**5. Error prevention: 5.** Centre-release counts as Speak (spec C1), and Tuntun never acts on the page, so the worst errors are avoided.
- Main issue: Tuntun's own surfaces hide parts of the page the user needs.
  - The bubble on 05 S09 covers "Tarikh lahir", as described above.
  - The card on 05 S11 en and ms covers the header nav, including "Log masuk", and the right half of "Pautan pantas", the column that holds "Senarai dokumen diperlukan".
  - The pill on 05 S13 en and ms sits on the header over "Hubungi" and "Log masuk".
  - The dock-hover chips on 05 S02 sit over "No. MyKad" and "Nama penuh". This one is brief, so it is minor.

**6. Recognition rather than recall: 7.** The dock-hover circles carry visible "Speak" / "Type" labels (05 S02), and the card keeps what to bring on screen with ticks (05 S11).
- Main issue: the stop button is icon-only (05 S05), and the radial menu depends on remembering to hold Alt+T. The menu is fine as an accelerator, but a first-time user will never find it.

**7. Flexibility and efficiency: 8.** There are four routes to the same action, from novice to expert: the dock click, an Alt+T press, an Alt+T hold with the radial menu (05 S03), and right-click "Explain". The spec also keeps the card through navigation.
- No major issue is visible.

**8. Aesthetic and minimalist design: 8.** At rest only the dock is on the page. There is one accent colour, no glows, and cards hold one 40 px fact (04 "Cards", 05 S11). The page-02 table backs the contrast claims: pine on santan 13.22, kunyit on pine 7.70, muted-on-pine 7.09.
- Main issue: the 380 px card is large for a 1366 px laptop page (05 S11). This is acceptable only if it stops covering page controls (see H5).

**9. Error recognition and recovery: 4 (provisional).** No error state is designed. Page 05 has no S16 not-found, S20 no-speech, S22/S23 mic denied, S24 network or S25 rate-limited frame. Only the error and warning tokens exist (02 "warning", "error"). The spec's copy for these states is plain and gives a next step, so this score would rise if the frames were drawn to it. The score reflects the design as delivered.
- Main issue: the mic-denied and no-speech states are the ones a 60+ first-time user is most likely to see, and neither has a design.

**10. Help and documentation: 5.** The in-context help is the dock labels and the radial hint "Release to choose · Esc to cancel" (05 S03). Neither the setup tab (S21) nor the popup (S18) is in the Figma pages.
- Main issue: nothing on the page tells a first-time user what Tuntun is or that it listens. The only first-run help is the setup tab, which is not designed.

## Top 5 changes, ranked by impact on a 60-year-old first-time user

**1. Keep the reply bubble off the field and its label.** This breaks H5 (error prevention). Severity 3.
- Problem: on 05 S09 en and ms, the bubble hides "Tarikh lahir" and part of its input. That is the next thing the user must read and type into.
- Change in `ux-spec.md` §4 S09: add the label text rect of every form row to the "do not cover" set, so the protected area is the union of control and label, plus 4 px. When the target sits in a form column, try "right of the marks, vertically centred" first.
- Change in the Figma frames 05 S09 en and ms: move the bubble to the right of "Set semula", centred on the "Semak kelayakan" row, with its tail pointing left.

**2. Stop the card and pill from covering the header and quick links.** This breaks H5 and H8. Severity 3.
- Problem: on 05 S11 and S13 (en and ms), the card and pill sit on the blue header over "Log masuk" and the nav, and the card hides most of "Pautan pantas". The spec says the card goes 16 px below the header (§4 S11), so these frames break the spec.
- On dense pages the spec's "move left if it covers a link" rule has no free spot to move to (**spec**).
- Change in the frames: set the card and pill top to header bottom + 16 px.
- Change in the spec: when no position avoids links, open the card as the S13 pill below the header and let the user expand it, instead of covering links.

**3. Give the speaking bar a labelled send and a visible cancel.** This breaks H3 and H6. Severity 3.
- Problem: the square stop icon on 05 S05 actually sends the question, and neither the bar nor the thinking pill (05 S07) has a visible cancel (**spec**).
- Change in 04 "Stop button" and `ux-spec.md` §4 S05: replace the icon with a 44 px-high labelled button, "Done" / "Siap", that sends. Add a 44 px "×" button with a visible "Cancel" / "Batal" label to both the speaking bar and the thinking pill. Keep Esc as a shortcut.

**4. Make the dock say what it is.** This breaks H2 and H10. Severity 3.
- Problem: the dock is a dark tab with an up arrow at the page edge (05, every frame). It reads as "back to top" or as part of the portal, and the dock is the only visible way in for someone who doesn't know Alt+T. H2 in the spec, "a parent finds the tab unprompted within 10 s", is at risk.
- Change in 04 "Dock" and `ux-spec.md` §4 S01: use the brand's 40×64 at rest instead of the spec's 28 px. For the first 3 page loads after install, show a santan chip beside the dock reading "Ask Tuntun" / "Tanya Tuntun" (Jakarta SemiBold 16, pine text, 1 px edge), then collapse it.

**5. Let slow readers re-hear and re-read the answer.** This breaks H3 and H6. Severity 2.
- Problem: the bubble fades 4 s after speech ends (spec §4 S10, brief §5 "fade"), and the only way to get the answer back is to ask again. Many 60+ users read slowly or miss the first hearing.
- Change in 04 "Reply bubble" and spec §4 S10: add a 44 px "Say again" / "Ulang" button with a speaker icon inside the bubble. Keep the bubble for as long as the marks stay (20 s), not 4 s.

Also worth fixing:
- Design the error frames S20, S22, S23 and S24 on page 05 (see H9).
- Show "What's next?" unselected when the menu opens (05 S03). Severity 1.

## What the screenshots can't show (not scored)

- **Motion:** the buddy flight, the mark settle, the dot bounce, the card shrink, the 150 ms text-chunk fade, and the reduced-motion behaviour (S26).
- **Timing:** the status minimum of 400 ms, the 300 ms hold threshold, the 1.2 s silence auto-stop, the bubble and mark lifetimes, and the latency budget (spec §1).
- **Keyboard:** focus order, and whether the focus ring actually appears on the page. Page 04 shows the ring as a static state only.
- **Screen reader:** names, roles, live-region announcements of status words, and whether the closed shadow root is reachable.
- **Real rendering:** text size at real scale on a 14" laptop (the 05 frames are about 41% scale), the bundled fonts on a real portal (spec H8), and the santan pill edge over real dark footers.
- **Audio:** the TTS voice quality and the Malay voice. This PC has no Malay system voice (BRIEF.md).
- **Native Malay naturalness** (spec H5) and the real Alt+T behaviour in branded Chrome (spec H7). Both are human checks, UNVERIFIED.
- **Missing frames:** S01, S04, S06, S08, S10, S10b, S10c, S12, S14-S26 are not on page 05.

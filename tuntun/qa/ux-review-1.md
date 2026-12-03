# Tuntun CR-02 build round 1: UX review

Reviewer: tuntun-ux. Inputs: the 28 PNGs in `qa/screens/` (all opened), `qa/screens/_captured.json`, `qa/round-1.md`, `docs/ux-spec.md`.
Pixel positions below are read from the 1366×768 PNGs, ±3 px.

Verdict: **CHANGES**. 1 blocker, 3 major, 4 minor.

## Blocker

### B1. No Malay screenshots exist (all states)
- What: `tests/screens.mjs` never sets `lang: 'ms'`, and `_captured.json` lists 28 English captures only. No Malay PNG exists, so Malay copy, Malay line wrapping and checklist item 16 cannot be reviewed. Spec §4 asks for EN and MS per state, and DoD 3 needs sign-off on every state.
- Fix: run the portal and microphone blocks of `screens.mjs` a second time with `chrome.storage.local.set({ lang: 'ms' })` before the first state, write `<id>-<name>.ms.png`, and list them in `_captured.json` under `captured_ms`. Then add a check that the overlay's visible text on every `.ms` state contains none of the English strings from the string table (item 16).

## Major

### M1. The ring cuts through the field label (`S03-buddy-typing-faded.png`)
- What: the ring around the income box (≈14-330, 231-282) runs through its label "Pendapatan Bercukai (RM)", which becomes unreadable. The label is what tells a parent what to type.
- Fix (spec §4 S09, ring rect): for `input`, `select` and `textarea` targets, the ring rect is the union of the control and its label (`label[for=id]`, a wrapping `<label>`, or `aria-labelledby`), then + 6 px padding. The buddy and bubble placement use this union rect as the target rect.

### M2. The not-found card covers the page's own content (`S15-not-found-card.png`)
- What: with no ring, the card docks top-left (≈26-383, 24-111) over the page heading and its first line ("H…", "Tia…"). The bubble is at the bottom-right (≈905-1243, 560-630), so the eye has to cross the whole screen, and the bubble does not say what the card is.
- Fix: when there is no ring, dock the card bottom-left, 24 px from the left and bottom edges. Add a second sentence to the bubble: EN "Here is {agency} help." / MS "Ini bantuan {agency}." (here: "Here is LHDN (HASiL) help.").

### M3. The answer bubble covers the next nav links (`S09-landed-ring.png`, `S12-source-card.png`, `S13-multi-step.png`, `S26-reduced-motion-landed.png`)
- What: for a target in the top bar, the above-right bubble (≈365-466, 14-60) hides "Semakan Status" (S09, S26) and part of "Hubungi Kami" (S12, S13). Top-bar links are the most common target on gov portals, and a parent scanning the menu loses those links for the 4 s the bubble stays.
- Fix (spec §4 S09, placement order): if the target's top is under 120 px from the viewport top, try below-right first, then below-left, above-right, above-left. S11 and S15 already land below-right and look right.

## Minor

### m1. The idle buddy points the wrong way (`S01`, `S02`, `S04`-`S07`, `S14`, `S16`, `S20`, `S23`-`S25`)
- What: at rest the arrowhead points right / down-right. After landing (`S09`, `S10`) it points up-left, as specified. It looks like the +90° tangent offset is applied at rest too.
- Fix: rest transform `rotate(-30deg)` with no offset. Auto-check: the buddy's computed transform at rest equals −30° ±2°. If the computed value is already −30°, ignore this item and the shape needs a second look by the owner (item 19).

### m2. The source footer shows a host name and splits the date (`S12-source-card.png`)
- What: "Source: imigresen-online.imi.gov.my · 3 Dec / 2026". The host reads as a web address (spec §5: never show a URL), and "2026" wraps onto its own line.
- Fix: use the pack entry's `title` or the agency short name as `{name}` (for example "Imigresen MyOnline Pasport"), keep the link on it, and wrap the date in a span with `white-space: nowrap`.

### m3. The buddy sits on the floating button (`S16-floating-button.png`)
- What: hovering the button puts the buddy (≈1275-1305, 715-745) over the button's orange focus ring, so two arrowheads overlap.
- Fix: while the pointer is over the floating button, fade the buddy to 0 in 150 ms; fade it back in 400 ms on `pointerleave`.

### m4. Keys are plain text outside S01 (`S20-no-speech.png`, `S21-setup-tab.png`, `S21-setup-tab-ready.png`)
- What: "Press Alt + T" is plain text, while S01 draws the keys as `<kbd>`. Parents learn the key shape from S01 and should see it again here.
- Fix: render Alt and T with the S01 `<kbd>` style in S20, S21 and S21-ready (both languages).

## Fixture note (not a build issue)
Some mock replies do not match the question (`S12`: a passport question rings the e-Filing link; `S17`: a transaction-limit sentence is explained as "The contact person."). Fix the mock scripts so the screenshots make sense for the demo and for item 22 reviews.

## States

| State | PNG | Result |
|---|---|---|
| S01 | S01-buddy-first-appear.png | PASS (m1) |
| S02 | S02-buddy-follow.png | PASS (m1); spring feel is `human` |
| S03 | S03-buddy-typing-faded.png | CHANGES (M1) |
| S04 | S04-listening.png | PASS (m1); meter motion is `auto` (item 5) |
| S05 | S05-thinking.png | PASS |
| S06 | S06-looking-page.png (injected) | PASS |
| S07 | S07-looking-sources.png | PASS |
| S08 | S08-flying.png | PASS; arc feel is `human` (item 21) |
| S09 | S09-landed-ring.png | CHANGES (M3) |
| S10 | S10-reply-faded.png | PASS |
| S11 | S11-reply-speak-text.png | PASS |
| S12 | S12-source-card.png | CHANGES (M3, m2) |
| S13 | S13-multi-step.png | CHANGES (M3) |
| S14 | S14-page-changed.png (injected) | PASS |
| S15 | S15-not-found.png | PASS |
| S15 card | S15-not-found-card.png | CHANGES (M2) |
| S16 | S16-floating-button.png | CHANGES (m3) |
| S17 | S17-context-explain.png (injected) | PASS |
| S18 | S18-popup.png | PASS |
| S19 | S19-popup-unsupported.png | PASS |
| S20 | S20-no-speech.png (injected) | PASS (m4) |
| S21 | S21-setup-tab.png, S21-setup-tab-ready.png | PASS (m4) |
| S22 | S22-setup-denied.png | PASS |
| S23 | S23-mic-denied-onpage.png | PASS |
| S24 | S24-network-error.png | PASS |
| S25 | S25-rate-limited.png | PASS |
| S26 | S26-reduced-motion-landed.png | CHANGES (M3); the PNG is byte-identical in size to S09 (35209 bytes), as expected for a static frame. Absence of motion is `auto` (item 14), not judgeable here. |
| All, Malay | none | CHANGES (B1) |

Not judgeable from PNGs (`human`): audio, motion feel, readability at arm's length (item 22), Malay naturalness (item 23).

## Checklist ticks

- **Item 9: PASS (ticked)**, from the PNGs, target rect + 8 px against bubble and card:
  - S08: target e-Filing link ≈195-340, 37-57; bubble ≈343-445, 350-395. Clear.
  - S09, S12, S13, S26: bubble starts at x≈365, target + 8 ends at x≈348. Clear by ≈17 px. Cards S12/S13 ≈983-1341, 458-670. Clear.
  - S11: bubble ≈365-703, 103-198, below the target (ends y≈65). Clear.
  - S15: target Hubungi Kami ≈474-582, 30-62; bubble ≈600-938, 103-196. Clear.
  - S17: selection + 8 ≈16-741, 164-202; bubble ≈758-946, 152-197. Clear by ≈17 px.
  - S10, S14, S15-card, S16: no bubble or no target on screen.
- **Item 16: not ticked.** No Malay PNGs exist (B1).

## Item 7 decision (QA conflict)

Accepted with one adjustment. At the 1.2 s fallback, the ring appears at the target and the SHOW text appears at 1.2 s, and the buddy starts its 600 ms flight then and lands at 1.8 s. Adjustment: the text stays in the bubble that rides with the buddy, as in every other answer, instead of waiting alone at the target. One bubble behaviour is easier to learn than two, and the ring already marks the target from 1.2 s. When the audio starts later it only plays; there is no second flight.

Spec fixed in `docs/ux-spec.md`: §3 (latency table and a new "Late audio" paragraph), §4 S08, and §6 item 7, which now reads "ring and text at 1.2 s ±100 ms after the reply, buddy at the target at 1.8 s ±100 ms". The build's text timing (1216 ms) already passes. The ring must move from 1849 ms to 1200 ms, and `tests/motion.test.mjs:136` must assert 1100-1300 ms for the ring.
Also fixed: the ink contrast in §2 now reads 15.8:1, as QA computed.

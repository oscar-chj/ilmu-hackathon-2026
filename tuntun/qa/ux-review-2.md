# Tuntun CR-02 build round 2: UX review

Reviewer: tuntun-ux. Inputs: all 56 PNGs in `qa/screens/` (28 EN + 28 `.ms`, all opened), `qa/screens/_captured.json` (`captured_ms` lists all 28), `qa/ux-review-1.md`, `docs/ux-spec.md`, `extension/i18n.js`, `extension/overlay.js:103-107`, `extension/buddy.js:10-30`.
Pixel positions are read from the 1366×768 PNGs, ±3 px. No `qa/round-2.md` exists, so the auto string-table diff for item 16 was not seen running.

Verdict: **CHANGES**. 0 blocker, 2 major, 5 minor.

## Round 1 issues

| Id | Result | Evidence |
|---|---|---|
| B1 Malay screenshots | **Fixed** | 28 `.ms.png` exist and match `captured_ms`. |
| M1 ring cuts the label | **Partly fixed**, see R2-M1 | `S03-buddy-typing-faded.png`: the ring now encloses "Pendapatan Bercukai (RM)", but it runs from x≈14 to x≈1352. |
| M2 not-found card placement and copy | **Fixed** | `S15-not-found-card(.ms).png`: the card is docked bottom-left (≈24-383, 657-743). The bubble reads "…Here is LHDN (HASiL) help." / "…Ini bantuan LHDN (HASiL)." |
| M3 bubble covers the nav links | **Fixed** | `S09`, `S12`, `S13`, `S26` (EN and MS): the bubble is below-right (≈365-510, 103-147), and "Semakan Status" and "Hubungi Kami" are visible. |
| m1 idle buddy direction | **Not fixed**, see R2-M2 | The rotation is −30° as specced, but the shape still reads as pointing right. |
| m2 source footer | **Fixed** | `S12-source-card.png`: "Source: MyOnline Pasport · 3 Dec 2026" sits on one line, with no host name. |
| m3 buddy on the floating button | **Fixed** | `S16-floating-button(.ms).png`: no buddy is drawn over the button. |
| m4 keys as `<kbd>` | **Fixed** | `S20`, `S21`, `S21-ready`, `S22` (EN and MS) draw Alt and T as keys. |
| Fixture note | **Fixed** | `S12` is about the passport and rings "Kutipan Pasport". `S17` says "Daily limit." / "Had harian." for the limit sentence. |
| Item 7 | Not judgeable from PNGs | Timing is `auto`; QA should confirm it from `tests/motion.test.mjs`. |

## Major

### R2-M1. The field ring spans the whole page width (`S03-buddy-typing-faded.png`, `.ms`)
- What: the ring is the union of the input (≈24-320) and the label *element*. The label is a block, so the ring stretches to x≈1352. A parent sees a page-wide band, not a box around one field. Spec S09 also places the buddy at the ring's bottom-right corner, so on a field answer the buddy would land about 1000 px from the input. That last point is predicted from the spec and UNVERIFIED, because no PNG shows a landing on a field.
- Fix (spec §4 S09, updated): build the label part of the rect from the label's text-node client rects (`range.selectNodeContents(label); range.getClientRects()`), not from `label.getBoundingClientRect()`. Expected ring here: ≈14-330, 216-282. Add a `screens.mjs` state `S09-landed-field` that rings the income box, so the landing spot can be checked.

### R2-M2. The idle buddy still reads as pointing right (`S01`, `S02`, `S04`-`S07`, `S14`, `S15-card`, `S20`, `S23`-`S25`, EN and MS)
- What: the code applies −30° (`buddy.js:10`, `apply()` at `buddy.js:29`). At that angle the 21 px-wide base of `M13 1 L23.5 23 L13 17.5 L2.5 23 Z` (`overlay.js:103`) puts the right wing about 15 px from the centre, against about 11 px for the tip. The right wing becomes the point the eye follows, so the buddy looks like a ▶ pointing at empty page to its right. In S01, the first thing a parent sees, the arrow points away from the "Press Alt + T" hint. The angle is correct; the shape is wrong. After landing (`S09`, `S15`, `S17`) the steeper angle reads correctly.
- Fix (spec §1, updated): change `ARROW` to `M13 1 L21 25 L13 19 L5 25 Z` (16 px base, 24 px tall, 6 px notch), keep `transform-origin: 13px 1px` and −30°. The floating-button icon uses the same path and stays upright. Recheck: `human`, item 19, plus a 4× crop of the S02 buddy in the next round.

## Minor

1. **Key combo splits across lines** (`S20-no-speech.png`). The text reads "Press [Alt] +" and then "[T] and try again." on the next line. Fix: in `withKeys` (`i18n.js`), wrap `<kbd>Alt</kbd> + <kbd>T</kbd>` in a `<span style="white-space:nowrap">`.
2. **Malay status reads clipped** (`S05-thinking.ms.png`). "Sedang fikir" sounds like casual speech with a word dropped. Fix: "Sedang berfikir" (`i18n.js` `ms.thinking`, spec S05 updated).
3. **Malay setup copy is stiff** (`S21-setup-tab.ms.png`, `S21-setup-tab-ready.ms.png`). Fix: change `setupBody` to "Tuntun hanya mendengar selepas anda tekan Alt + T. Selain itu, tiada apa-apa yang dirakam." and `setupReady` to "✓ Sudah sedia. Buka laman .gov.my dan tekan Alt + T." (spec S21 updated). Also change `networkError` to "…Semak sambungan internet anda dan cuba lagi." (spec S24 updated).
4. **"40 s" is a unit older users may not read** (`S25-rate-limited(.ms).png`). Fix: "Try again in 40 seconds" / "Cuba lagi dalam 40 saat" (`retryIn`, spec S25 updated).
5. **Mock Malay replies read as translated** (`S11-reply-speak-text.ms.png`, `S12-source-card.ms.png`). These come from the mock, not the string table, but they are what the demo shows. Fixes:
   - Change "Ini pautan e-Filing, dan ia membuka halaman log masuk." to "Pautan e-Filing ini membawa anda ke halaman log masuk."
   - Change "Pasport semasa anda" to "Pasport lama anda".
   - Change "Resit bayaran bercetak" to "Resit bayaran yang telah dicetak".
   - Add one line to the MS system prompt: "Jangan guna 'ia' untuk benda; ulang nama benda itu."

Malay copy that reads naturally and should stay: Mendengar, Taip saja, Melihat halaman ini, Menyemak laman rasmi, Yang ini, Langkah 2 daripada 4, Halaman baharu, Saya tidak dengar apa-apa, Sediakan mikrofon, Mikrofon disekat, Teman, Sari kata, Hidup/Mati, Sumber · 3 Dis 2026. A native speaker still judges this in item 23 (`human`).

## States (EN and MS)

| State | Result |
|---|---|
| S01, S02, S04-S07, S14, S20, S23-S25 | CHANGES (R2-M2; S20 also minor 1; S05 minor 2; S24-S25 minors 3-4) |
| S03 | CHANGES (R2-M1) |
| S08, S09, S10, S13, S16, S17, S18, S19, S22, S26 | PASS |
| S11, S12 | PASS (minor 5, mock copy) |
| S15, S15 card | PASS |
| S21, S21 ready | PASS (minor 3) |

`human`: audio, motion feel, readability at arm's length (item 22), Malay naturalness (item 23).

## Checklist ticks

- **Item 9: PASS (ticked)**, measured as target + 8 px against the bubble and card, in both languages:
  - S09, S26: target e-Filing ≈180-356, 18-73; bubble ≈365-466 (MS ≈365-462), 103-147.
  - S11: bubble ≈365-703, 103-198.
  - S12: target ≈222-359, 19-73; bubble ≈368-584, 103-147; card ≈983-1341, 505-670.
  - S13: bubble ≈365-508, 103-147; card ≈983-1341, 458-670.
  - S15: target ≈466-592, 20-72; bubble ≈600-938, 103-196.
  - S17: selection + 8 ends x≈749; bubble starts x≈758 (MS ≈758-879).
  - S08 is mid-flight, far from the target. S10, S14 and S15-card have no bubble or no target.
- **Item 16: PASS (ticked)**. Every `.ms` PNG (S01-S26, popup and setup) shows Malay UI text. The only English left is proper names (e-Filing, MyOnline Pasport, HASiL Helpdesk), "Esc", the "English" language option, and the fixture page's own text. Every `en` key in `i18n.js` has an `ms` entry. The automated string-table diff was not seen running (no round-2 QA report), so tuntun-qa should attach its output.

## Spec edits made (`docs/ux-spec.md`)
- §1 buddy row: the new arrowhead path.
- S09: the label part of the ring is the label text's rects.
- S05, S21, S24, S25: the copy from minors 2-4.

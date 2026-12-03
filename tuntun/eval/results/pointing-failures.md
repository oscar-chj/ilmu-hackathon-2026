# Pointing failures, grounded eval round 1

Source run: `eval/results/grounded-2026-12-03T05-12-50-626Z.json` (46 runs, 0-based `runs[i]` indexes below). Scorer: `eval/score-grounded.mjs`. Snapshots: `eval/pages/*.map.txt`, which the scorer sends as the PAGE MAP (line 330) and the proxy did not change.

Count check: 9 cases with a target (g03, g04, g08, g09, p01, p02, p04, j01, j03), 18 runs, 12 correct, so 6 failures. This matches `eval/results/iter1.md` line 10. The three nosource cases (n01, n02, n05) have point ids but are not scored for pointing.

## Failed pointing runs

| Case / lang | Expected ref and label (map) | What the model emitted, and that ref's label | Bucket | Evidence |
|---|---|---|---|---|
| g03 / en | e116, link "https://mytax.hasil.gov.my" (`lhdn-income-declaration.map.txt` line 117) | `[POINT_TEXT:t116:"https://mytax.hasil.gov.my"]`. No t116 exists in the map (text refs stop at t31, lines 190-213). | D | `runs[4].raw` has the tag; `extension/llm.js:152` parses it as id t116; `extension/content.js:603` sends t-ids to `pointText`, which finds no block for t116 and returns a stale error (about line 648). The model used the e116 number with a t prefix. |
| g04 / ms | e116, link "https://mytax.hasil.gov.my" (map line 117) | none. The reply has no POINT tag. | B | `runs[7].raw` has no POINT tag; `runs[7].parsed.point` is null. |
| p01 / en | t28, text "a. Pemohon ... 18 tahun ... 59 tahun - 5 Tahun (RM200), 10 Tahun (RM350)" (`imi-myonline-pasport.map.txt` line 68) | none. The reply has no POINT tag. | B | `runs[22].raw` ends with the SHOW and speech lines and no POINT tag. The same question in ms (`runs[23].raw`) emitted `[POINT_TEXT:t28]`. |
| p04 / en | t8, text "Gambar bersaiz 35mm x 50mm berlatar belakang PUTIH..." (map line 42) | none. The reply has no POINT tag. | B | `runs[28].raw` has no POINT tag; `runs[28].parsed.point` is null. |
| p04 / ms | t8, text as above (map line 42) | `[POINT_EL:e17:Setuju]`. e17 is button "Setuju" (map line 18), the consent button. | A | `runs[29].raw` emits the POINT_EL tag. The spoken line points to "Setuju" as the first step, not to the photo specification. |
| j01 / ms | t26, text "First Instance \| 10.00 \| 100.00 \| 110.00" (`jpn-lost-mykad.map.txt` line 120) | `[POINT_EL:e25:"First Instance \| 10.00 \| 100.00 \| 110.00"]`. e25 is link "Identity Card" (map line 26). | A | `runs[37].raw` copies the fee row text as the label of e25, a different element. The en run (`runs[36].raw`) pointed correctly with `POINT_TEXT:t26`. |

## Count per bucket

| Bucket | Meaning | Count |
|---|---|---|
| A | wrong element picked | 2 (p04 ms, j01 ms) |
| B | no point tag emitted | 3 (g04 ms, p01 en, p04 en) |
| C | expected element missing or cut off | 0 |
| D | malformed tag or parser failure | 1 (g03 en) |
| E | scorer issue | 0 |

No C cases: all six expected refs are in the page map the model received, and the maps are not cut off (the largest map has 213 lines, with e-ids up to e170 and t-ids up to t45).

## What the pattern suggests

Four of the six failures target a text line (t8, t26, t28), and the model pointed right or wrong at a text line in the other runs. The text-line targets failed in 4 of 8 runs, and the element targets failed in 2 of 8 runs. Only 2 of the 4 text-line failures came from the same question (p04), so this is a weak pattern. The main guess: the model often writes no POINT tag at all on answers that are numbers or specifications. The prompt asks for a POINT_TEXT tag on those (`extension/llm.js` line 85), and it is not always followed. The g03 en failure shows that the model can mix up the e and t id prefixes, so the id checks are a second guess to test. Both guesses need more runs to confirm.

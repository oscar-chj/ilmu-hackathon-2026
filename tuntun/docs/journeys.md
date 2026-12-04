# Cross-portal journeys (proposal, design only, not in v0.1)

Owner decides later. Source: CR-03 "Not in this CR" (`prompts/cr-03-quiet-companion.md`).

## Problem
Many tasks span portals. Example (illustrative, to be checked against the pack): renewing road tax needs valid insurance first, then payment on a JPJ channel. After a redirect, Tuntun today starts from zero on each page, so a parent loses the thread exactly when the site changes under them.

## Proposal in one line
A journey is a known, ordered list of stages, each tied to one allowlisted host and a "you are here" signal; Tuntun shows where the user is and asks before every hop to another portal.

## Data (from the knowledge pack, not the model)
```
journey { id, title, stages: [ { id, host, match, doneWhen, nextHop?: { label, urlFromPack } } ] }
```
- `match`: URL path pattern or page-map landmark that says "this stage". `doneWhen`: a landmark on the page (for example a receipt heading), never a form value.
- Hop URLs come from the pack or a link on the page, on the `*.gov.my` allowlist (BRIEF.md). A few required non-gov hosts (an insurer, a payment gateway) would need an explicit, reviewed allowlist entry each; until then Tuntun says "this step happens on another site" and does not offer a link.
- Journey state lives in `chrome.storage.session`: journey id, stage id, card ticks. Nothing persists after Chrome closes.

## What the user sees
1. Ask "how do I renew road tax?" → a steps card (S14) titled with the journey, stages as rows, the current one in Poppins 500.
2. On a stage's last page, the card's button reads "Next: open MyJPJ" / "Seterusnya: buka MyJPJ".
3. **Confirmation before each hop.** Clicking it shows a small confirm sheet in the card: big fact "Go to MyJPJ?" / "Pergi ke MyJPJ?", one line "jpj.gov.my · opens in a new tab" and two buttons, "Go" / "Pergi" (ink) and "Not now" / "Bukan sekarang". Only "Go" opens the tab. A redirect the site itself does is not a hop; Tuntun just recognises the new stage.
4. On the new portal, the restored card moves the current-stage row and the thinking pill says "new portal, finding your step…" / "portal baharu, mencari langkah anda…", then points.
5. If the page matches no stage, Tuntun says "This page isn't part of your road tax steps." / "Halaman ini bukan sebahagian daripada langkah cukai jalan anda." and offers "Back to MyJPJ" (confirm sheet again).

## Rules kept
Never clicks, types or submits for the user; only the user's click opens a hop. No form values leave the page. Every stage fact on the card has its source line.

## Risks
- Stage detection breaks when a portal redesigns; `match` needs a landmark fallback and an eval case per stage.
- Logins and OTP pages are the most stressful stage; Tuntun should point at them but say nothing about the values.
- Scope: start with 2 journeys the owner has done for real, not a catalogue.

## Smallest test if approved
One journey (2 portals) in the pack, the confirm sheet as an HTML mock, and an eval that loads both fixture portals in order and checks the current stage is right on each.

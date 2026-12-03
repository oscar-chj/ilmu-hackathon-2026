# Tuntun CR-02 build round 3: UX review (final round)

Reviewer: tuntun-ux. Inputs: all 58 PNGs in `qa/screens/` (29 EN + 29 `.ms`, every one opened), `qa/screens/_captured.json`, `qa/round-3.md`, `qa/round-3-logs/screens.log`, `qa/ux-review-2.md`, `tests/screens.mjs`, `extension/ask.js`, `extension/background.js` (`turn`, `tt:ask-selection`), `extension/llm.js` (`groundCheck`, `systemPrompt`).
Pixel positions are read from the 1366×768 PNGs, ±3 px.

Verdict: **CHANGES**, for one state only (S17). Nothing blocks the owner's real-page test.

## Round 2 issues

| Id | Result | Evidence |
|---|---|---|
| R2-M1 field ring spans the page | **Fixed** | `S09-landed-field(.ms).png`: the ring is ≈14-330, 211-282 around "Pendapatan Bercukai (RM)" and its box. The buddy sits at its bottom-right corner (≈330-358, 280-298). The bubble is at ≈345-455, 231-275, clear of the ring. `S03-buddy-typing-faded(.ms).png` shows the same ring. `screens.log`: "ring right 326, input right 320" and "the buddy landed within 60 px of the field ring's bottom-right corner". |
| R2-M2 idle buddy reads as pointing right | **Fixed** | `S01`, `S02`, `S04`-`S07`, `S14`, `S15-not-found-card`, `S20`, `S23`-`S25` (EN and MS): the tip now leads up-left like a normal pointer. In `S01` it sits under the hint's tail. Whether it reads as Tuntun's own stays `human` (item 19). |
| m1 key combo splits | **Fixed** | `S20-no-speech(.ms).png`: "[Alt] + [T] and try again." / "[Alt] + [T] dan cuba lagi." stays on one line. |
| m2 "Sedang fikir" | **Fixed** | `S05-thinking.ms.png`: "Sedang berfikir". |
| m3 stiff setup and network copy | **Fixed** | `S21-setup-tab.ms.png`, `S21-setup-tab-ready.ms.png`, `S22-setup-denied.ms.png`, `S24-network-error.ms.png` show the review 2 copy word for word. |
| m4 "40 s" | **Fixed** | `S25-rate-limited(.ms).png`: "Try again in 40 seconds" / "Cuba lagi dalam 40 saat". |
| m5 mock Malay replies | **Fixed** | `S11-reply-speak-text.ms.png`: "Pautan e-Filing ini membawa anda ke halaman log masuk." `S12-source-card.ms.png`: "Pasport lama anda", "Resit bayaran yang telah dicetak". I did not check the MS system prompt line ("Jangan guna 'ia'…") in `llm.js`. |

## New issues, ranked by user impact

### R3-M1 (major). Explain shows "couldn't find that" around the text the user selected (`S17-context-explain(.ms).png`)
- What: the bubble says "I couldn't find that on the official pages." / "Saya tidak jumpa maklumat itu di laman rasmi." while the ring sits on "Had transaksi individu ialah RM5,000 sehari…". Round 2's S17 showed "Daily limit." / "Had harian.". A parent who asks about the words in front of them sees Tuntun claim it can't find them.
- Cause (read from the code; I did not run it): the S17 mock reply in `tests/screens.mjs` (`'[SHOW:Daily limit.] Individuals can pay up to RM5,000 a day.'`) has no `[SRC:page]`. `groundCheck` in `llm.js` (its last line) rejects any reply that states a fact (`RM5,000`) without a source tag (`why: 'noSource'`), and `turn` in `background.js` then calls `notFound`. The prompt tells the real model to start explain replies with `[SRC:page]`, but the prompt notes that the model mislabels sources about 1 time in 6, so the real model can hit this too.
- Fix:
  1. Fixture: prefix both S17 mock replies with `[SRC:page]`, and add a `screens.mjs` check that the S17 bubble does not match `/couldn't find|tidak jumpa/`.
  2. Product (spec S17, updated): on a `sel` turn, a reply with no source tag counts as "this page" when every number in it is in the selected text. Pass the selection text to `groundCheck` as `pageText`.
- Blocks the owner's test: **no**. Definition of done step 4 uses only the shortcut and voice, and explain needs a right-click. It does block sign-off of S17.

### R3-m1 (minor). Rate-limit copy contradicts itself (`S25-rate-limited(.ms).png`)
- What: "Please wait a minute." sits above "Try again in 40 seconds". An older reader who sees both numbers can't tell which one to trust.
- Fix: `i18n.js` `rateLimited` becomes "Too many questions at once. Please wait a moment." / "Terlalu banyak soalan serentak. Sila tunggu sebentar." (spec S25 updated).
- Blocks: no.

### R3-m2 (minor, mock copy). "Isi ini." reads clipped (`S09-landed-field.ms.png`)
- What: the mock's Malay SHOW is "Isi ini.". The Malay prompt example in `llm.js` already uses "Isi di sini.", so the real model is likely fine.
- Fix: change the S03/S09 field mock in `tests/screens.mjs` to `[SHOW:Isi di sini.]`, so the demo PNG matches the copy the real model is given.
- Blocks: no.

### Outside the screenshots: item 4 latency (`qa/round-3.md`)
Alt+T to the Listening bubble took 156 ms and 205 ms in the two runs, against a 150 ms budget (53 ms in round 1). Users will hardly notice 205 ms, so this does **not** block the owner's test. The builder should still find the regression. If the real run in branded Chrome shows more than 300 ms, it becomes a blocker, because the shortcut would feel ignored. The `npm test` `&&` chain that skips `ui.test.mjs` and `proxy/test.mjs` is a QA fix, not a UX one.

## States (EN and MS)

| State | Result |
|---|---|
| S01, S02, S03, S04, S05, S06, S07, S08, S09-landed-ring, S09-landed-field, S10, S11, S12, S13, S14, S15, S15-card, S16, S18, S19, S20, S21, S21-ready, S22, S23, S24, S26 | PASS |
| S25 | PASS (R3-m1, copy only) |
| S17 | **CHANGES** (R3-M1) |

`human`, which no PNG can show: audio, motion feel (21, 24), readability at arm's length (22), Malay naturalness (23), the buddy's identity (19), and real Alt+T in branded Chrome (25).

## Before the owner's real-page test: open these 4 PNGs
1. `S01-buddy-first-appear.png`: the first thing he sees, and the new arrow shape.
2. `S04-listening.png`: what Alt+T should look like.
3. `S09-landed-field.png`: the ring and buddy on a form field, the round 3 fix.
4. `S12-source-card.png`: an answer with a card and its source.

## Spec edits made (`docs/ux-spec.md`)
- S17: an explain reply with no source tag counts as this page when its numbers are all in the selection.
- S25: "Please wait a moment." / "Sila tunggu sebentar."

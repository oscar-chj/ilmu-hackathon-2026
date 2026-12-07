# Changelog

## Unreleased

- The flow chip is removed (owner, 2026-12-07). Steps still advance when you use the pointed element, a sign-in page still pauses the flow with no bubble and no text, and two Esc presses still end it. The chip's ✕ is gone, so the checklist card now stays until you close it or close the tab.

## 0.1.2 (Phase 1: cut-off, Phase 2: step flow)

Behaviour changes:

- Esc stops Tuntun's voice and its running reply at once, and clears the bubble and marks. The checklist card stays.
- Two Esc presses within 2 seconds end the step flow. The checklist card stays. Esc in a text field stops the voice and never ends the flow.
- Clicking a link or button while Tuntun speaks or thinks stops the voice and the reply.
- A new question (voice, typed, the radial menu, or Explain) cancels the reply that is still running.
- A reload, a Back navigation, or a link Tuntun did not point at starts no automatic reply. After you follow Tuntun's pointer, the next page may start one automatic reply. An automatic reply still runs at most 5 times per session.
- Closing a tab cancels its reply and removes its checklist card. It ends the step flow only when the flow was on that tab.
- A reply that points at a link, button, field or other control starts a step flow. A flow chip at the left edge shows the step ("Step 1 of 2 · Open e-Filing") or, with no [STEP] in the reply, the pointer label and the element's name ("Click this · MyTax").
- Two replies in a row that point at no control end the flow.
- The chip's ✕ ends the flow and removes the chip and the checklist card. A reload restores the chip and starts no turn.
- The Next button is gone. A step moves on when you use its element: a button or link click (with no navigation within 1.5 seconds), a change in a select, checkbox or text field, Enter in a field, or an option of a dropdown. The field's value is never sent.
- On a sign-in page Tuntun stays quiet, and the chip reads "Waiting for you to sign in". Leaving that page for one without a sign-in starts one automatic reply.
- A pointer at an element shows its label beside the marks ("Click this", "Type here", "Choose here", "Tick this", "Look here", and the Malay words), with no source line. A fact in that reply goes to the card, with its source.
- A reply that points at an element speaks one sentence of 15 words or fewer.
- A hash route change (#/page) counts as a navigation.
- A reply that points at an element gets a card only when its SHOW holds a fact (an amount, date, duration, percentage, document list, or two or more SHOW lines). A step alone makes no card; the flow chip shows the step.

0.1.1 is skipped on purpose.


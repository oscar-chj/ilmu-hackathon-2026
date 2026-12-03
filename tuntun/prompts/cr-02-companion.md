Orchestrate Tuntun v0.1 change request 02 ("feel like a companion, answer from sources").

Read tuntun/BRIEF.md, tuntun/ORCHESTRATION.md and experiments/reference-extension-browser-only/prototypes/p7-onpage-voice/NOTES.md. All work goes into tuntun/. P7 is reference only: port its approach, don't edit it. Subagents: tuntun-ux, tuntun-builder, tuntun-guide-eval, tuntun-qa. Log every step in tuntun/qa/log.md. Rerun tests yourself before reporting a pass. Check that tuntun/proxy/.dev.vars exists (never read it). If it's missing, ask me to copy it and skip real-ILMU steps until then. Do not build parked items: the full sitemap index, the "go there" chip, cursor emotions. Write any prompt, plan or report you produce to a file and give me its path, instead of pasting it into chat.

## Step 0: set up the latency agent
Create .kiro/agents/tuntun-latency.json (model claude-haiku-5.5, tools read/write/shell, writes only to tuntun/qa/, shell allowed for "node *"). It runs `node tuntun/tests/latency.mjs` and appends the results to tuntun/qa/latency.md. If the agent registry doesn't list it, run the script yourself and tell me a reload will enable the agent.

## Owner decisions (already made)
- Alt+T works in branded Chrome. Cut the side panel. Left-clicking the toolbar icon opens a small popup: language (English default, Malay), voice on/off, captions on/off, buddy on/off, shortcut tip. No history in v0.1.
- Alt+T makes the Tuntun buddy appear beside the mouse pointer and start listening immediately. If the mouse hasn't moved on the page yet, it appears at the bottom-right.
- Buddy: a triangle with Tuntun's own colour and details, not reference-extension's. Above it, a small white bubble shows the state as an emoji plus a word:
  - 👂 Listening, with a live mic level meter that moves with the voice.
  - 🤔 Thinking.
  - 👀 Looking at the page or official sources.
  The bubble then shows the reply text. Once the buddy lands at the target, the bubble stays still, then fades 4 s after speech ends.
- Voice leads, the cursor follows. Request TTS as soon as the reply arrives. Start the flight when audio fires 'playing', and land in about 600 ms. If audio hasn't started after 1.2 s, show the ring and text anyway.
- Text short, voice elaborates (see C8).

## Changes
C1 **Companion wording.** The prompt says the user sees you pointing, so say "This is the MyTax login link". Never speak URLs, and never end on "at/on/to/here/di/pada/ke". Add few-shot examples, a cleanup for trailing prepositions, and eval cases, including "can you give me the link to mytax?". That case must not produce "You can log into the MyTax system at."

C2 **Voice-then-cursor timing**, as described in the decisions above.

C3 **Streaming.** guide-eval checks whether ILMU supports stream:true for chat and streamed /audio/speech through tuntun/proxy. If it does, stream the reply into the bubble and start TTS after the first sentence. If not, skip this and record why.

C4 **Buddy motion.**
- Follows the mouse with spring lag.
- Flies in an arc to the target using Clicky's timing (vendor/clicky OverlayWindow.swift:508-522, MIT; attribute it), waits there, and returns when the mouse moves.
- Fades while the user types in a field, appears only on supported hosts, and honours reduced motion.

C5 **On-page interaction**, ported from P7:
- Alt+T, then hold Space or stop on silence.
- Recording and playback in an offscreen document.
- A one-time mic setup tab at install.
- The floating button as a fallback.
- Right-click "Explain with Tuntun" on selected text.
- Remove the side panel and add the action popup.

C6 **Grounded answers.** Allowed sources, in order:
  1. The current page's full text, including field hints, aria-describedby and tooltips. Raise the 160-char block cap and keep the redaction rules.
  2. Official pages linked from the current page, on the same *.gov.my host, fetched on demand by the service worker.
  3. A knowledge pack for 2 or 3 demo tasks, built from official pages and shipped as static JSON in tuntun/proxy. guide-eval picks the tasks, for example e-Filing BE, KWSP i-Akaun registration or passport renewal. Each entry has its URL and fetch date.

  Every fact shown names its source and date. With no source, Tuntun says "I couldn't find that on the official pages" and points at the agency's help or contact link. It never answers a procedure or document question from model memory alone.

C7 **Latency.** The builder writes tuntun/tests/latency.mjs: Playwright Chromium, a recorded question through the fake mic file, and real ILMU via tuntun/proxy on port 8787. It times release-to-transcript, to first reply text, to first audio, and to the ring. tuntun-latency runs at least 10 questions before and after C2 and C3, and records median and p90.

C8 **Text short, voice elaborates.** The model returns two parts, for example a `[SHOW:...]` tag plus spoken text.
- **SHOW** is what the bubble displays. It is at most about 6 words when pointing ("Here!", "This one.", "Fill this in."), or a short title for a card.
- **SPEAK** is what the voice says. It is 1 or 2 short sentences and may add context the user doesn't need to act on, such as "This logs you into MyTax; you'll need your IC and password."
- **Rule: anything the user must act on or remember stays visible.** That covers documents to prepare, procedure steps, amounts, limits and deadlines. It goes in a card with its source, never only in the voice, because nobody remembers a spoken list of five documents.
- **When voice is off or audio fails,** the bubble shows SPEAK instead of SHOW, so no information is lost.
- **Add tests** for SHOW/SPEAK parsing, the voice-off fallback, and an eval rule that flags actionable facts that appear only in SPEAK.

## Order
1. **In parallel:**
   - **tuntun-latency:** run the baseline (C7). If latency.mjs isn't ready yet, run it right after the first build round in step 3.
   - **tuntun-guide-eval:**
     - Do the C3 streaming check.
     - Pick the C6 demo tasks and build the knowledge pack.
     - Add a grounded-answer eval: document and procedure questions with answers taken from official pages, plus questions that have no answer.
     - Score correct pointing, unsupported claims (target 0), correct "I couldn't find that", and C8 violations.
   - **You:** get still frames of reference-extension's public demo videos (reference-extension.com) with ffmpeg if it's installed. Otherwise, ask me for 4 screenshots. These are a design reference only; never copy assets.
2. **tuntun-ux** writes tuntun/docs/ux-spec.md covering all decisions and C1 to C8. It starts with a visual teardown of the reference-extension frames (colour, stroke, glow, highlight shape, motion curves) and gives Tuntun's own take on each.
   **Owner checkpoint A:** show me the buddy, bubble and card design as 3 or 4 mock screenshots, with your recommendation.
3. **tuntun-builder** implements in this order: C1, C8, C2, C5, C4, C6, then C3 if it's supported. Add tests, and tests/screens.mjs with one PNG per spec state.
4. **tuntun-qa** runs everything, and **tuntun-ux** reviews the screenshots. At most 3 build rounds. tuntun-latency runs after each round.
5. **tuntun-guide-eval** reruns the eval and tunes the prompt only, after the builder is done with llm.js.
6. **Owner checkpoint B:** I do one real task on a real *.gov.my page. First show me:
   - latency (median and p90 per stage, before and after),
   - the unsupported-claim count and the C8 violation count,
   - the screenshots.
   Then ask me the 3 questions that matter most, each with your recommended answer.

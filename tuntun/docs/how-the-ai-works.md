# How Tuntun's AI works (for whoever improves accuracy)

Read this, run the setup in the root `README.md`, then run the eval once. That takes about 30 minutes.

## The one thing to know first

The model does all the choosing. Tuntun's code doesn't search the page for the answer. It sends the model the whole page as a numbered list, and the model replies with speech plus a tag holding a number: `[POINT:116]`. The code then flies the pointer to item 116.

So accuracy depends on three things: what's in the list, what the prompt tells the model, and what the checker lets through. The proxy (`proxy/src/index.js`) only forwards calls to ILMU and holds the key, so changing it won't change accuracy.

## One question, start to finish

Everything below happens in `turn()`, `extension/background.js:278`.

1. **Pick the tab.** Tuntun reads the active tab (`pickTab`).
2. **Build the page map.** `extension/content.js` walks the DOM and writes one line per link, button, heading or text block, each with its own number, its position, and `inview` if it's on screen. Personal data is redacted first (`redact.js`). The map is capped at 16,000 characters (`content.js:124`).
   ```
   1 link "Skip to content" @0,3 106x17 inview
   116 link "https://mytax.hasil.gov.my" @213,13001 169x17
   200 text "Global Minimum Tax (GMT)" @86,5105 195x17
   ```
3. **Fetch the pack.** At the same time, the proxy's `GET /v1/pack?host=` returns facts we checked by hand for that agency's site (`proxy/src/pack.json`).
4. **Ask the model.** One chat call to ILMU, through the proxy's `POST /v1/chat/completions`, carrying:
   - the system prompt (`systemPrompt()`, `extension/llm.js:73`)
   - recent chat history
   - the page title and URL, the page map, the sources block (the pack), and the question
5. **Read the reply.** `parseReply()` (`llm.js:140`) splits it into spoken text, `[SHOW:…]` lines for the card, `[SRC:…]` (where the answer came from), and exactly one `[POINT:n]` or `[POINT:none]`.
6. **Check the answer** (the gate). `groundCheck()` (`llm.js:231`) rejects a reply when its claims don't come from the page or a source, or when it points at something that doesn't exist.
7. **Second pass, only if the gate rejects the first.** Tuntun fetches the most relevant linked pages (`sources.js`, `fetchLinked`) and asks the model again. If that also fails, Tuntun says it couldn't find the answer instead of guessing.
8. **Show it.** The pointer flies to item `n`, the bubble shows the text, and text-to-speech reads it aloud.

## Where accuracy can be improved

| Lever | File | Example of a change |
|---|---|---|
| What the model sees | `extension/content.js` (the map) | Fewer junk lines, better labels, a smarter cut at the 16,000-character cap |
| What the model is told | `extension/llm.js` (`systemPrompt`) | Clearer rules or better examples |
| What gets through | `extension/llm.js` (`groundCheck`) | Fewer correct answers blocked, no wrong ones let through |
| Extra knowledge | `proxy/src/pack.json`, `extension/sources.js` | More checked facts, better choice of linked pages |

## How to tell whether a change helped

Never judge from one question. Run the eval:

```powershell
cd tuntun
node eval/score-grounded.mjs --dry               # offline: is the scorer itself still fine?
node eval/score-grounded.mjs --live --model <id> # 46 ILMU calls: 23 questions, in English and Malay
```

- The questions are in `eval/grounded-cases.json` and the saved page maps are in `eval/pages/*.map.txt`.
- Compare your numbers with `eval/results/iter2-pointing.md`. The current scores are 17/18 correct pointing, 34/36 correct answers, and 0 unsupported claims.
- Keep a change only if it beats those numbers without breaking another measure, and `npm test` still passes.
- Each run is noisy, so a difference of one run may be luck. Run twice before you believe a small gain.

## Good first tasks

1. **The one remaining pointing miss.** For case g04 in Malay, the model wrote `[POINT:none]` when it should have pointed at the MyTax link. Find out why.
2. **Answers correct: 34/36.** Look at the two failed runs in `eval/results/grounded-2026-12-03T06-28-13-027Z.json`.
3. **The eval uses old maps.** The saved maps were renumbered, not rebuilt. A fresh `node eval/build-maps.mjs` gives bigger maps (LHDN goes from 213 lines to 322). Rebuild them, rerun the eval, and set that as the new baseline.

## Background

Why one `[POINT:n]` tag, and why plain numbers: `eval/results/pointing-failures.md` and `eval/results/iter2-pointing.md`.

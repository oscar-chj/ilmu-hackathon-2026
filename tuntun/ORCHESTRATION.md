# Tuntun v0.1: orchestration plan (for the main session)

Agents are in `.kiro/agents/`, with prompts in `.kiro/agents/prompts/`. All of them read `tuntun/BRIEF.md`.

| Agent | Model | Why this model | Writes to |
|---|---|---|---|
| tuntun-ux | claude-opus-5.5 | UX judgment and screenshot review are the top priority and the hardest to get right | `tuntun/docs/` |
| tuntun-builder | claude-sonnet-5.5 | Most of the work is code; Sonnet is strong at code and cheaper per iteration | `tuntun/` |
| tuntun-guide-eval | claude-sonnet-5.5 | Prompt tuning is measured against an eval set, so the numbers check it | `tuntun/eval/`, `tuntun/extension/llm.js` |
| tuntun-qa | claude-haiku-5.5 | Runs commands and compares results to a checklist, which is mechanical | `tuntun/qa/` |

Effort is not an agent-config field (https://kiro.dev/docs/models/effort.md). Set it per session with `/effort`. Each agent's description states the intended effort.

## Order
0. **Owner gate, about 10 min.** Put the ILMU key in `tuntun/proxy/.dev.vars` (or `experiments/reference-extension-browser-only/proxy/.dev.vars` before step 2 copies it), run `npm run dev`, and do one real P6 round trip. This settles ILMU's model ids, voice, speech latency and Malay quality. Everything after this depends on it.
1. **tuntun-ux** writes `docs/ux-spec.md`. The orchestrator checks it against BRIEF.md limits. **Owner checkpoint:** approve or change the shortcut and the primary loop.
2. **tuntun-builder** implements the spec, plus `tests/screens.mjs`. In parallel, **tuntun-guide-eval** builds the eval set (no key needed until it runs).
3. **tuntun-qa** runs everything. **tuntun-ux** reviews the screenshots and the QA report.
4. Loop steps 2 and 3, at most 3 rounds. Each builder task contains only that round's ranked UX issues and QA failures.
5. **tuntun-guide-eval** runs real ILMU and tunes the prompt. Then tuntun-qa runs once more.
6. **Owner checkpoint (definition of done, item 4):** a real task on a real `*.gov.my` page, using the shortcut and voice. The owner's notes go to the tuntun-ux agent for one last round.

## Rules for the orchestrator
- Run two agents in parallel only when their write paths do not overlap. Builder and guide-eval both touch `llm.js`, so guide-eval's prompt edits wait until the builder round is done.
- Rerun tests yourself before reporting a pass to the owner.
- Stop and ask the owner at each checkpoint, or when an agent needs a key, a login, a deploy, or a change to the hard rules.
- Log each step in `tuntun/qa/log.md` as one line: timestamp, agent, result, file.

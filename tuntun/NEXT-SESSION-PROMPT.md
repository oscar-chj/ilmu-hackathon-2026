Orchestrate the Tuntun v0.1 build.

Read tuntun/BRIEF.md and tuntun/ORCHESTRATION.md first. The subagents are tuntun-ux, tuntun-builder, tuntun-guide-eval and tuntun-qa, defined in .kiro/agents/. Follow the order in ORCHESTRATION.md.

Before step 1, check whether step 0 is done: does tuntun/proxy/.dev.vars or experiments/reference-extension-browser-only/proxy/.dev.vars exist? Check only that the file exists; never read the key. If neither exists, tell me exactly what to do for step 0 in 3 lines, then continue with steps 1 and 2 (UX spec and eval set), which don't need the key.

Stop at each owner checkpoint and show me only what I need to decide, with your recommended answer. Rerun the tests yourself before telling me something passes. Log every step in tuntun/qa/log.md.

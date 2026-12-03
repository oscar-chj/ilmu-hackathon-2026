# ILMU Hackathon 2026: Tuntun

Tuntun is a Chrome extension that guides people through Malaysian government websites. You ask by voice or text, and a small pointer flies to the link or line on the page that answers you. It runs on ILMU through a Cloudflare Worker proxy.

- `tuntun/`: the extension, the proxy, the tests and the pointing eval.
- `experiments/reference-extension-browser-only/`: the research behind the design (README and findings only).

## Prior work and credit

Tuntun's pointer interaction is modelled on [Clicky](https://github.com/farzaa/clicky) (MIT) and the reference-extension product:

- **Clicky (MIT):** we read its source to learn the pointing pattern. That pattern is a single `[POINT:…]` tag at the end of each reply, plus the pointer's flight animation (`tuntun/docs/ux-spec.md` cites it).
- **reference-extension Chrome extension:** we studied the public extension's behaviour and cite it by file and line in `experiments/reference-extension-browser-only/findings/`. None of its code is in this repo.

The parts that are ours:
- grounding every answer in the page or an official source, with a gate that blocks unsourced claims
- Bahasa Melayu and English support
- the government-site page maps
- the eval, `tuntun/eval/`

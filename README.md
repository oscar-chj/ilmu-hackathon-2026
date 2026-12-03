# ILMU Hackathon 2026: Tuntun

Tuntun is a Chrome extension that guides people through Malaysian government websites. You ask by voice or text, and a small pointer flies to the link or line on the page that answers you. It runs on ILMU through a Cloudflare Worker proxy.

- `tuntun/`: the extension, the proxy, the tests and the pointing eval.
- `experiments/reference-extension-browser-only/`: the research behind the design (README and findings only).

## How to run

You need Chrome, Node.js (the repo was run on Node 24.15.0; `package.json` sets no `engines`), and an ILMU API key.

1. Load the extension. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the folder `tuntun\extension`. Chrome opens Tuntun's setup page. Click **Allow microphone**.

2. Add your access code. Open Tuntun's options page, type the access code in **Access code**, and click **Save**. The extension uses the deployed proxy (`https://tuntun-proxy.229285.workers.dev/v1`) by default, so no key or model setup is needed. The access code is on the submission form. It is not in this README.

   To run your own proxy instead, see `tuntun\proxy\README.md`. Then click **Use local proxy (127.0.0.1:8787)** on the options page. A local proxy needs no access code.

3. Try it. Open https://www.hasil.gov.my/en/individu/lapor-pendapatan/, an LHDN page the eval uses. Press **Alt + T** or click Tuntun's floating button, then ask:
   - English: "When is the deadline to file the BE form online?" The reply includes **15 May**.
   - Bahasa Melayu (choose it in the toolbar popup first): "Macam mana nak hantar borang BE secara dalam talian?" The reply names **MyTax**, and the pointer lands on the MyTax link.

   The live page may have changed since the eval snapshot (2026-12-03), so the wording can differ.

4. Run the tests from `tuntun\`:

   ```powershell
   npm test                              # 14 suites; the proxy test uses a mock ILMU, no key
   node eval/score-grounded.mjs --dry    # offline check of 31 saved replies
   ```

   The live eval needs the proxy running. It makes 46 ILMU calls (23 cases, each in English and Malay).

   ```powershell
   node eval/score-grounded.mjs --live --model <model id>
   ```

   The last recorded run pointed at the right line in 17 of 18 runs. Details: `tuntun/eval/results/iter2-pointing.md`.

## Prior work and credit

Tuntun's pointer interaction is modelled on [Clicky](https://github.com/farzaa/clicky) (MIT) and the reference-extension product:

- **Clicky (MIT):** we read its source to learn the pointing pattern. That pattern is a single `[POINT:…]` tag at the end of each reply, plus the pointer's flight animation (`tuntun/docs/ux-spec.md` cites it).
- **reference-extension Chrome extension:** we studied the public extension's behaviour and cite it by file and line in `experiments/reference-extension-browser-only/findings/`. None of its code is in this repo.

The parts that are ours:
- grounding every answer in the page or an official source, with a gate that blocks unsourced claims
- Bahasa Melayu and English support
- the government-site page maps
- the eval, `tuntun/eval/`

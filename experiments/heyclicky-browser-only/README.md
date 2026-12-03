# Experiment: can HeyClicky work as a browser extension only?

Question: can HeyClicky's features (see the screen, hear the user, talk back, point and draw, act in the browser) run in a Chrome MV3 extension with no desktop app? What would the architecture look like?

## Scope and legal boundary
- Analyzed: the public HeyClicky Chrome extension v0.6.6 (`targets/heyclicky-ext/`, unpacked from the Web Store CRX), the MIT-licensed open-source repo `farzaa/clicky` (`vendor/clicky/`), and HeyClicky's public website, terms and privacy pages.
- Not analyzed: the HeyClicky desktop app. Its terms say "Don't reverse engineer, resell, or redistribute the desktop app" (https://www.heyclicky.com/terms, section 4).
- Prototypes contain only our own code, or code adapted from MIT `farzaa/clicky` with attribution. No code is copied from the HeyClicky extension; findings describe its behavior and cite file:line.
- `vendor/` and `targets/` are gitignored.

## Layout
- `vendor/rea/`: Reverse Engineer Anything (https://github.com/morluto/rea), shallow clone.
- `vendor/node-v24.23.0-win-x64/`: portable Node. REA needs Node >= 24.22.1; the system Node is 24.15.0.
- `vendor/clicky/`: farzaa/clicky, shallow clone.
- `targets/heyclicky-ext/`: unpacked HeyClicky extension (CRX3 header stripped).
- `findings/`: start with `00-verdict.md` (answer and architectures). `01-heyclicky-extension.md` is the REA analysis of the extension, and `02-capability-matrix.md` maps each HeyClicky feature to Chrome APIs. `rea-heyclicky-ext.json` is the raw REA Evidence.
- `prototypes/`: throwaway MV3 extensions, each with a Playwright test and a `NOTES.md`. Rules are in `prototypes/CONVENTIONS.md`.
  - `p1-see-and-point`: screenshot, vision model, cursor flies to the point and draws.
  - `p2-voice-loop`: hold to talk, speech-to-text, reply, text-to-speech.
  - `p3-dom-grounded-guide`: points at elements from the DOM instead of screenshot pixels.
  - `p4-browser-agent`: chrome.debugger job runner with safety rails and Stop.
  - `p5-beyond-the-tab`: screen-share capture and pointing outside the tab.
  - `_harness/launch.mjs`: launches Playwright Chromium with one unpacked extension, and serves fixture pages.
- `proxy/`: Cloudflare Worker that holds the ILMU key (see `proxy/README.md`). `node test.mjs` checks it with a mock ILMU and drives P6 through it.

## How to run REA here (PowerShell)
```powershell
$env:PATH = "$PWD\vendor\node-v24.23.0-win-x64;$env:PATH"
npx -y rea-agents@latest analyze-javascript-application "$PWD\targets\heyclicky-ext" --json > findings\rea-heyclicky-ext.json
```

## How to run a prototype test
```powershell
cd prototypes; npm install; npx playwright install chromium
node <prototype>/test.mjs
```
Branded Google Chrome 137+ ignores `--load-extension`, so tests use Playwright's Chromium. To try a prototype by hand: `chrome://extensions`, Developer mode, Load unpacked.

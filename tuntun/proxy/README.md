# Tuntun proxy (Cloudflare Worker)

Holds the ILMU API key so the extension ships without it. It forwards ILMU's own OpenAI-compatible routes, so the extension only changes its base URL. Shape adapted from MIT `farzaa/clicky` `worker/src/index.ts`.

| Route | Upstream |
|---|---|
| `POST /v1/chat/completions` | `{ILMU_BASE_URL}/chat/completions` |
| `POST /v1/audio/speech` | `{ILMU_BASE_URL}/audio/speech` |
| `POST /v1/audio/transcriptions` | `{ILMU_BASE_URL}/audio/transcriptions` (multipart) |
| `GET /v1/models` | `{ILMU_BASE_URL}/models` |

Guards: every request needs an `x-tuntun-install` UUID (a rate-limit key, not authentication). There are two rate limits, 30 per minute per install and 300 per minute overall, and audio counts 2. Bodies over 5 MB are rejected. The client's `authorization` header is dropped. Models and voice can be pinned with `CHAT_MODEL`, `STT_MODEL`, `TTS_MODEL` and `TTS_VOICE`. Request bodies are never logged. Each request logs one JSON line after the body is sent (`t`, `route`, `status`, `upstream_ms`, `total_ms`, `req_bytes`, `res_bytes`, `stream`), and each response carries `Server-Timing: upstream;dur=<ms>`. No question, transcript or install id is in the line.

## Run locally (no Cloudflare account needed)
```powershell
cd tuntun\proxy
npm install
Copy-Item .dev.vars.example .dev.vars   # then put your ILMU key in .dev.vars
npm run dev                             # http://127.0.0.1:8787
```
In the Tuntun extension: Options, then **Use local proxy (127.0.0.1:8787)**. This sets the base URL and clears the key from the extension.

## Test (mock ILMU, no key)
`node test.mjs` starts `wrangler dev` on port 8799 in front of a mock ILMU, checks the guards, then drives the Tuntun extension (`../extension`) through it.

## Deploy (needs your Cloudflare login)
```powershell
npx wrangler login
npx wrangler secret put ILMU_API_KEY
npx wrangler deploy
```
Then add the `https://tuntun-proxy.<you>.workers.dev/*` host to the extension's `host_permissions` and set it as the base URL. Before sharing the URL, set a Workers spending limit (https://developers.cloudflare.com/workers/platform/limits/). The rate limits are approximate and apply per Cloudflare location (https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/).

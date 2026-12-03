**stream chat: yes** (SSE through the proxy, first token 120 to 345 ms on ilmu-v3.1). **stream TTS: yes, but only as raw PCM** (`stream:true` + `response_format:"pcm"`, first audio at ~0.3 s); mp3 is buffered by ILMU, not by the proxy. **language=ms: accepted (HTTP 200), effect UNVERIFIED.** The proxy needs no change.

Run 2026-12-02, real ILMU, 21 calls in total. Key never read or printed. Raw probe log: `tuntun/eval/results/stream-probe-2026-12-02T17-36-30-503Z.json`. Extra probe script: `tuntun/eval/c3-extra.mjs`.

## Setup
- Port 8787 was already taken by a different proxy: `workerd.exe` (PID 8692) started from `experiments/reference-extension-browser-only/proxy/node_modules/...` (`Get-CimInstance Win32_Process -Filter "ProcessId=8692"`). Not tuntun/proxy, so I did not use it and did not stop it.
- I ran `npx wrangler dev` in `tuntun/proxy` on two other ports, then stopped both:
  - 8788: as configured. It pins `CHAT_MODEL` to `ilmu-v3.1`, seen in the response `model` field. `wrangler dev` prints the vars from `.dev.vars` as `(hidden)`, so the pinned TTS and STT ids and the voice are unknown.
  - 8789: `--var CHAT_MODEL: --var TTS_MODEL: --var TTS_VOICE: --var STT_MODEL:` (empty). The proxy only overrides when a var is non-empty (`proxy/src/index.js:78,86,87,98`), so each request chose its own model and voice. This is the only way to test `ilmu-glm-5.3-flash` through the proxy, because a pinned `CHAT_MODEL` overrides `body.model`.
- `GET /v1/models` lists: ilmu-mini-v3.3, ilmu-v3.1, bge-reranker, bge-m3, ilmu-glm-5.3-flash, ilmu-tts-v2, ilmu-tts-v2.1, ilmu-glm-5.3, ilmu-asr-v4.2, ilmu-embedding-v1, ilmu-vision-v1.3.

## 1. Chat, `stream:true`
Command: `node eval/stream-probe.mjs --model ilmu-v3.1 --tts-model ilmu-tts-v2.1 --proxy <8788>` and `node eval/c3-extra.mjs <proxy> chat <model> 3`.

Response is `text/event-stream; charset=utf-8`, chunked, begins with `: open`, then `data: {...chat.completion.chunk...}` events with `delta.content`, and ends with `data: [DONE]`. The joined deltas form the full reply. The probe's `parseErrors:1` is the `: open` comment line, not a bad chunk.

| model | try | first content token | first sentence | full reply |
|---|---|---|---|---|
| ilmu-v3.1 (pinned) | 1 (probe, "hello nenek") | 124 ms | n/a | 286 ms |
| ilmu-v3.1 | 2 (probe) | 120 ms | n/a | 291 ms |
| ilmu-v3.1 | 3 (income-tax question, 2 sentences) | 345 ms | 513 ms | 702 ms |
| ilmu-glm-5.3-flash | 1 | 4670 ms (headers 4350, cold) | 5712 ms | 6515 ms |
| ilmu-glm-5.3-flash | 2 | 1302 ms | 2445 ms | 2857 ms |
| ilmu-glm-5.3-flash | 3 | 1444 ms | 2508 ms | 3009 ms |

- Non-streamed `ilmu-v3.1` for the "hello nenek" prompt: 453 ms total. Streaming moves the first text from 453 ms to ~120 ms, but the reply is short, so the saving is small. The bigger gain is for long replies and for starting TTS after the first sentence.
- `ilmu-glm-5.3-flash` is 4 to 12 times slower to the first token than `ilmu-v3.1` and returns long replies with markdown (`**"e-Payment"**`). Keep the pinned `ilmu-v3.1` for guiding.
- Tries 1 and 2 on `ilmu-v3.1` used a different prompt from try 3, and `glm` used the income-tax prompt for all three.

## 2. TTS (`/v1/audio/speech`)
Body used: a 2-sentence BM text, `ilmu-tts-v2.1` unless noted. Command: `node eval/c3-extra.mjs <8789> tts <model> <voice|-> <format|-> [stream]`.

| request | status | content-type | headers / first byte / total | bytes | chunks |
|---|---|---|---|---|---|
| probe, mp3, pinned model (8788) | 200 | audio/mpeg, content-length 52269 | 700 / 701 / 805 ms | 52269 | 10 |
| mp3, no voice | 200 | audio/mpeg, content-length 95661 | 836 / 839 / 1021 ms | 95661 | 26 |
| wav, no voice | 200 | audio/wav, content-length 571388 | 748 / 751 / 940 ms | 571388 | 27 |
| opus, no voice | 200 | audio/opus (Ogg) | 806 / 810 / 818 ms | 59314 | 2 |
| `stream:true`, `response_format:"pcm"` | 200 | audio/pcm, no content-length | 367 / 369 / 1037 ms | 583680 | 81 |
| `stream:true`, format omitted, `voice_1` | 200 | audio/pcm, no content-length | 302 / 305 / 1003 ms | 583680 | 61 |
| probe, `stream:true` + `response_format:"mp3"` | 400 | json | 95 ms | 190 | 1 |

- **mp3 works but is not progressive.** ILMU sends headers only after it has the whole file (`content-length` is set and first byte ≈ headers time, 0.7 to 0.84 s), then the body arrives in a burst. Same for wav and opus.
- **`stream:true` works only with PCM.** With mp3 it returns 400: `Streaming output is PCM; set 'response_format' to 'pcm' or omit it.` (`code: tts.streaming_format_unsupported`). PCM bytes arrive from ~0.3 s and finish at ~1.0 s.
- PCM format is not documented in the response. A `wav` sample has a header of 1 channel, 48000 Hz, 16 bit (read from bytes 22 to 35 of the file). So PCM is most likely 48 kHz mono signed 16-bit little-endian. 583680 bytes at that rate is 6.08 s of speech, which fits the 1.0 s total (faster than real time). UNVERIFIED for PCM itself: I did not play it.
- **Voices** (from the 400 error for voice `zzz`): ash, echo, nova, onyx, sage, alloy, cedar, coral, fable, marin, verse, ballad, shimmer, voice_1, voice_2, voice_3, voice_4, voice_5. Calls with no voice, `nova` (wav) and `voice_1` (pcm stream) returned 200. No other voice was tried, and I did not listen to any audio, so BM pronunciation quality is UNVERIFIED. I did not compare `ilmu-tts-v2` with `v2.1`.
- **Proxy passes the stream through.** `relay()` returns `new Response(res.body, ...)` (`proxy/src/index.js:70-74`), `speech()` forwards the whole JSON body including `stream` and `response_format` (`:84-91`), and `chat()` does the same (`:76-82`). The results above, taken through the proxy, show chunked PCM and SSE, so it does not buffer. **No line in `index.js` needs to change.**

What the builder must change in the extension (not the proxy):
1. Chat: send `stream:true`, read the SSE with `res.body.getReader()`, ignore lines starting with `:`, stop at `data: [DONE]`.
2. TTS for streaming: send `response_format:"pcm"` and `stream:true`, and play with Web Audio (`AudioContext` at 48000 Hz, convert s16le to float32 and schedule `AudioBufferSourceNode`s). `<audio>` and `decodeAudioData` cannot play headerless PCM. Keep mp3 (non-stream) as the fallback.
3. Audio calls count 2 against the 30-per-minute install limit (`proxy/src/index.js:45`). Splitting a reply into one TTS call per sentence uses the limit fast.

## 3. STT (`/v1/audio/transcriptions`, `ilmu-asr-v4.2`)
Input: `experiments/reference-extension-browser-only/prototypes/p2-voice-loop/fixtures/speech-en.wav` (English, 4 s). Command: `node eval/c3-extra.mjs <8789> stt ilmu-asr-v4.2 <language>`.

| language | status | ms | text |
|---|---|---|---|
| ms | 200 | 737 | "Hello, can you help me fill in this form?" |
| en | 200 | 435 | same |
| xx (bogus) | 200 | 438 | same |

`language=ms` is accepted, but ILMU also accepts the made-up code `xx`, so it does not validate the field and a 200 does not show that it uses it. I had no Malay audio, so whether `ms` improves BM transcription is UNVERIFIED. To settle it, record one BM sentence (and one Manglish one) and run it with `ms`, `en` and no `language`.

## Leftovers
- Temp helper scripts I could not delete (the shell blocks `Remove-Item`): `tuntun/eval/.start-proxy.ps1`, `.run-probe.ps1`, `.x.ps1`, `.stop.ps1`, `.probe-out.txt`, `.proxy-8788.log`, `.proxy-8789.log`, `results/c3-tts-sample.wav`. Safe to delete.
- The old experiments proxy is still running on 8787. tuntun/proxy is not running.

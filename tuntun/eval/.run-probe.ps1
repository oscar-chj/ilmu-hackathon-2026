Set-Location (Join-Path $PSScriptRoot '..')
node eval/stream-probe.mjs --model ilmu-v3.1 --tts-model ilmu-tts-v2.1 --proxy 'http://127.0.0.1:8788' 2>&1 | Out-File -Encoding utf8 eval/.probe-out.txt

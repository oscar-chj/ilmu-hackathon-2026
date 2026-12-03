Set-Location (Join-Path $PSScriptRoot '..\proxy')
# Second instance with the model/voice pins blanked, so each request chooses its own (the proxy only overrides when the var is non-empty).
Start-Process -FilePath cmd.exe -ArgumentList '/c', 'npx wrangler dev --ip 127.0.0.1 --port 8789 --var CHAT_MODEL: --var TTS_MODEL: --var TTS_VOICE: --var STT_MODEL: > ..\eval\.proxy-8789.log 2>&1' -WindowStyle Hidden

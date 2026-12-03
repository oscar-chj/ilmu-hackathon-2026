Set-Location (Join-Path $PSScriptRoot '..')
$base = 'http://127.0.0.1:' + $(if ($env:XPORT) { $env:XPORT } else { '8789' })
node eval/c3-extra.mjs $base @args

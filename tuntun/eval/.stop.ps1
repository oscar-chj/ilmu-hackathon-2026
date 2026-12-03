Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'port 878[89]|entry=127\.0\.0\.1:878[89]' -and $_.ProcessId -ne $PID } | ForEach-Object { "$($_.ProcessId) $($_.Name)"; taskkill /PID $_.ProcessId /T /F | Out-Null }
Start-Sleep 2
Get-NetTCPConnection -State Listen -LocalPort 8787, 8788, 8789 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess

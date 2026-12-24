# Deletes the temporary --data-dir of a showcase or test host (Update-Showcase.ps1, Test-Fit.ps1, Test-Layout.ps1,
# Test-Studio.ps1, Test-UI.ps1) once every WebView2 process of that folder has ended. They outlive the host for a moment
# and keep files open, so a delete right after closing the host failed quietly and left EmberDeck-showcase-* folders in
# %TEMP%. Waits for them, then tries a few times. Only this folder is touched; older folders are never deleted
# automatically.
param([Parameter(Mandatory)][string]$Path, [int]$WaitSeconds = 20)
if (-not (Test-Path -LiteralPath $Path)) { return }
$full = (Resolve-Path -LiteralPath $Path).Path
# A host that had to be killed (Close-Host.ps1) leaves its frame measurement running in Windows: one ETW session per data
# folder, named as in FpsService.SessionName. Stopped here; without one this does nothing.
$hash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($full.ToLowerInvariant()))).Replace('-', '').Substring(0, 8)
$stop = Start-Process -FilePath "$env:SystemRoot\System32\logman.exe" -ArgumentList 'stop', "EmberDeck-FPS-$hash", '-ets' -WindowStyle Hidden -PassThru
$null = $stop.WaitForExit(10000)
$ours = {
    @(Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.IndexOf($full, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
}
$deadline = (Get-Date).AddSeconds($WaitSeconds)
while (@(& $ours).Count -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
# Still running after the wait: they belong to the closed host's own temporary folder, nothing else.
foreach ($process in @(& $ours)) { Stop-Process -Id $process.ProcessId -Force -ErrorAction SilentlyContinue }
for ($attempt = 1; $attempt -le 5; $attempt++) {
    try { Remove-Item -LiteralPath $full -Recurse -Force -ErrorAction Stop; return }
    catch { Start-Sleep -Seconds 1 }
}
Write-Warning "The temporary host data folder could not be deleted: $full (delete it by hand once no test host runs)."

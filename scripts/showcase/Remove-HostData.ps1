# Deletes the temporary --data-dir of a showcase or test host (Update-Showcase.ps1, Test-Fit.ps1, Test-Layout.ps1)
# once every WebView2 process of that folder has ended. They outlive the host for a moment and keep files open, so a
# delete right after closing the host failed quietly and left EmberDeck-showcase-* folders in %TEMP%. Waits for them,
# then tries a few times. Only this folder is touched; older folders are never deleted automatically.
param([Parameter(Mandatory)][string]$Path, [int]$WaitSeconds = 20)
if (-not (Test-Path -LiteralPath $Path)) { return }
$full = (Resolve-Path -LiteralPath $Path).Path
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

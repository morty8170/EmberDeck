# The "Phone & Tablet" window on the REAL EmberDeck host with demo data (src/ui/showcase/studio.showcase.ts): how it looks in
# every window size, design, brightness and text size, in German and English, that nothing moves when the device turns, a card
# is chosen or a page changes, every step with mouse, finger and keyboard, everything a device could be set to and arranged with
# before there was this window, every widget in three sizes, and how smoothly it runs. Fails on any finding; summary.txt,
# report.json and a picture per case are in artifacts/qa/studio-<language>/. Uses its own empty --data-dir per host, like the
# showcase; the real profile is never touched and nothing is published.
#   -SkipBuild   reuse the last build   -Quick   a look in between, about a minute: the usual window, what moves, a short way
#                (with -Only: those parts in a few sizes and designs)
#   -Language both|de|en   both: at the same time, each on hosts of its own
#   -Only look,calm   only these parts: self, look, calm, way, kept, kinds, fluid
#   -Match "classic-dark-1 .* 800x480"   only the cases whose name this expression finds, to look at a few again: look <look>
#                <group> <size>, calm <look> halves|shelf|moves <size>, way <input> <form> <size>, kept <part>,
#                kinds <form> <kind>, kinds settings <look> <kind> <size>
#   -Shards 2   that many hosts per language (ports -Port, -Port+1, ...) share the work
#   -Shards 12 -Share 3   only the third of twelve shares, on one host per language, for a PC that others use too: the first
#                         one starts a new report, the others add to it
# How smoothly it runs is measured last, one language after the other, while nothing else of this check runs.
param([switch]$SkipBuild, [switch]$Quick, [string]$Only, [string]$Match, [int]$Port = 9870, [ValidateSet('both', 'de', 'en')][string]$Language = 'both', [ValidateRange(1, 40)][int]$Shards = 1, [ValidateRange(0, 40)][int]$Share = 0)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$parts = @(($Only -split ',') | ForEach-Object { $_.Trim() } | Where-Object { $_ })
$few = if (-not $Quick) { '' } elseif ($parts) { '1' } else { 'brief' }
if ($few -eq 'brief') { $parts = 'look', 'calm', 'way'; $Shards = 1; $Share = 0 }
if (-not $parts) { $parts = 'self', 'look', 'calm', 'way', 'kept', 'kinds', 'fluid' }
$first = @($parts | Where-Object { $_ -ne 'fluid' })
if (-not $first -and -not $Share) { $Shards = 1 }
if ($Share -gt $Shards) { throw "There are only $Shards shares." }
if (-not $Share -and $Shards -gt 4) { throw 'At most four hosts per language at the same time; -Share runs one share after the other.' }
$shares = if ($Share) { @($Share) } else { 1..$Shards }
Push-Location -LiteralPath $root
$hosts = @()
$failures = @()
$names = 'EMBERDECK_SHOWCASE_PORT', 'EMBERDECK_SHOWCASE_LANG', 'EMBERDECK_STUDIO_SHARD', 'EMBERDECK_STUDIO_QUICK', 'EMBERDECK_STUDIO_ONLY', 'EMBERDECK_STUDIO_MATCH', 'EMBERDECK_QA_OUT'
try {
    if (-not $SkipBuild) {
        npm run build --prefix src/ui
        if ($LASTEXITCODE) { throw 'UI build failed' }
        dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
        if ($LASTEXITCODE) { throw 'Host build failed' }
    }
    $hostPath = Join-Path $root 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
    $languages = if ($Language -eq 'both') { @('de', 'en') } else { @($Language) }
    foreach ($lang in $languages) {
        # Fresh results: old pictures must not look like new findings.
        $folder = Join-Path $root "artifacts/qa/studio-$lang"
        if ($Share -le 1 -or -not (Test-Path (Join-Path $folder "of-$Shards"))) { Remove-Item -Recurse -Force $folder -ErrorAction SilentlyContinue }
        else { Remove-Item -Recurse -Force (Join-Path $folder "share-$Share") -ErrorAction SilentlyContinue }
        if ($Share) { New-Item -ItemType File -Force (Join-Path $folder "of-$Shards") | Out-Null }
        foreach ($n in $shares) {
            $p = $Port + $hosts.Count
            for ($wait = 0; $wait -lt 30 -and (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue); $wait++) { Start-Sleep -Milliseconds 500 }
            if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) { throw "Port $p is in use." }
            $data = Join-Path $env:TEMP ('EmberDeck-studio-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
            New-Item -ItemType Directory -Force $data | Out-Null
            # --no-agents: the check never asks Codex or Claude with this PC's accounts.
            $process = Start-Process -FilePath $hostPath -ArgumentList "--inspect-ui=$p", "--data-dir=$data", "--language=$lang", '--no-agents' -WindowStyle Hidden -PassThru
            $hosts += [pscustomobject]@{ lang = $lang; share = $n; port = $p; data = $data; process = $process; run = $null; stopped = $false; log = (Join-Path $env:TEMP "EmberDeck-studio-$lang-$n-$PID.log") }
        }
    }
    foreach ($h in $hosts) {
        $ready = $false
        for ($i = 0; $i -lt 120; $i++) {
            try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$($h.port)/json/version" -TimeoutSec 1 -UseBasicParsing; $ready = $true; break }
            catch { Start-Sleep -Milliseconds 250 }
        }
        if (-not $ready) { throw "The host on port $($h.port) did not open its DevTools port." }
    }
    function Start-Part($h, [string[]]$which) {
        $env:EMBERDECK_SHOWCASE_PORT = "$($h.port)"; $env:EMBERDECK_SHOWCASE_LANG = $h.lang; $env:EMBERDECK_STUDIO_SHARD = "$($h.share)/$Shards"
        $env:EMBERDECK_QA_OUT = Join-Path $root "artifacts/qa/studio-$($h.lang)/share-$($h.share)"
        $env:EMBERDECK_STUDIO_QUICK = $few; $env:EMBERDECK_STUDIO_ONLY = $which -join ','; $env:EMBERDECK_STUDIO_MATCH = $Match
        $command = "npx playwright test -c playwright.showcase.config.ts studio\.showcase\.ts --output ../../artifacts/showcase/test-results-studio-$($h.lang)-$($h.share) >> `"$($h.log)`" 2>&1"
        $h.run = Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList '/d', '/c', $command -WorkingDirectory (Join-Path $root 'src/ui') -WindowStyle Hidden -PassThru
        $null = $h.run.Handle   # keeps the exit code readable after the process ended (Windows PowerShell 5.1)
    }
    function Wait-Part($h) { $h.run.WaitForExit(); if ($h.run.ExitCode) { $h.stopped = $true } }
    # One Playwright run per host, all at the same time.
    if ($first) {
        foreach ($h in $hosts) { Start-Part $h $first }
        foreach ($h in $hosts) { Wait-Part $h }
    }
    if ($parts -contains 'fluid') { foreach ($h in $hosts | Where-Object { $_.share -eq 1 }) { Start-Part $h 'fluid'; Wait-Part $h } }
    foreach ($h in $hosts) {
        Write-Host "-- $($h.lang), share $($h.share)/$Shards (port $($h.port))"
        Get-Content -LiteralPath $h.log -Encoding utf8 -ErrorAction SilentlyContinue | Where-Object { $_ -match '^\s+(ok|x|-)\s+\d|passed|failed|skipped|Error:' } | ForEach-Object { Write-Host $_ }
        if ($h.run -and -not $h.stopped) { New-Item -ItemType File -Force (Join-Path $root "artifacts/qa/studio-$($h.lang)/share-$($h.share)/done") | Out-Null }
    }
    foreach ($lang in $languages) {
        node (Join-Path $PSScriptRoot 'studio-report.mjs') (Join-Path $root "artifacts/qa/studio-$lang") $Shards $Share
        if ($LASTEXITCODE) { $failures += $lang }
        Write-Host "Findings ($lang): artifacts/qa/studio-$lang/summary.txt"
    }
} finally {
    foreach ($h in $hosts) {
        if ($h.run -and -not $h.run.HasExited) { Stop-Process -Id $h.run.Id -ErrorAction SilentlyContinue }
        # A hidden host has no main window to close: it is stopped at once.
        if ($h.process -and -not $h.process.HasExited -and -not ($h.process.CloseMainWindow() -and $h.process.WaitForExit(5000))) { Stop-Process -Id $h.process.Id }
        & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $h.data
        Copy-Item -LiteralPath $h.log -Destination (Join-Path $root "artifacts/qa/studio-$($h.lang)/log-$($h.share).txt") -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $h.log -ErrorAction SilentlyContinue
    }
    foreach ($name in $names) { Remove-Item "Env:$name" -ErrorAction SilentlyContinue }
    Pop-Location
}
if ($failures.Count) { Write-Host "FAIL  Phone & Tablet window: see the findings ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
Write-Host 'PASS  Phone & Tablet window: looks right, stays still and does what it says.' -ForegroundColor Green

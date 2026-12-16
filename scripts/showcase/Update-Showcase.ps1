# Renews the public screenshots and clips (docs/media) from the REAL EmberDeck host with invented demo data.
#   1. builds the UI and the Debug host (only Debug builds offer the DevTools port --inspect-ui)
#   2. starts a separate host with an empty, temporary --data-dir (own instance lock; the installed EmberDeck and its
#      profile, autostart and data stay untouched) and --no-agents (no Codex or Claude check with this PC's accounts)
#   3. runs src/ui/showcase/capture.showcase.ts: the bridge shim shows demo data instead of this PC's data, answers
#      every action with an outside effect locally and aborts if private text from the host would be captured
#   4. closes that host, deletes its data folder, encodes clips and optimises images (ffmpeg, no metadata)
#   The setup's pages (installer-rights) come from the setup's own preview mode instead (Capture-Installer.ps1).
# Tools: scripts/release/Install-ReleaseTools.ps1 (ffmpeg).
#   -Only overview,gaming   capture a subset (scene name prefixes; single clips too, e.g. clip-views)
#   -SkipBuild              reuse the last build
#   -KeepRaw                keep artifacts/showcase (raw PNG/JPEG frames)
#   -Language en|de         interface language of the pictures (default en: README and docs are English). English runs
#                           list German left-overs in artifacts/showcase/german-leftovers.txt.
param([string]$Only, [switch]$SkipBuild, [switch]$KeepRaw, [int]$Port = 9230, [ValidateSet('en', 'de')][string]$Language = 'en')
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Push-Location -LiteralPath $root
$hostProcess = $null
$data = Join-Path $env:TEMP ('EmberDeck-showcase-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$raw = Join-Path $root 'artifacts/showcase'
# The setup's pictures (Capture-Installer.ps1) need no host; "-Only installer-rights" alone starts none.
$onlyList = @(if ($Only) { $Only -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ } })
$installerScenes = @('installer-rights' | Where-Object { $scene = $_; -not $Only -or ($onlyList | Where-Object { $scene.StartsWith($_) }) })
$hostWanted = -not $Only -or ($onlyList | Where-Object { $_ -notlike 'installer*' })
try {
    if ($installerScenes) {
        & (Join-Path $PSScriptRoot 'Capture-Installer.ps1') -Raw $raw -Language $Language -Scenes $installerScenes -SkipBuild:$SkipBuild
    }
    if ($hostWanted) {
        if (-not $SkipBuild) {
            npm run build --prefix src/ui
            if ($LASTEXITCODE) { throw 'UI build failed' }
            dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
            if ($LASTEXITCODE) { throw 'Host build failed' }
        }
        $hostPath = Join-Path $root 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
        if (-not (Test-Path $hostPath)) { throw "Debug host missing: $hostPath" }
        if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { throw "Port $Port is in use." }
        New-Item -ItemType Directory -Force $data | Out-Null
        $hostProcess = Start-Process -FilePath $hostPath -ArgumentList "--inspect-ui=$Port", "--data-dir=$data", '--no-agents' -WindowStyle Hidden -PassThru
        $ready = $false
        for ($i = 0; $i -lt 60; $i++) {
            try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/json/version" -TimeoutSec 1 -UseBasicParsing; $ready = $true; break }
            catch { Start-Sleep -Milliseconds 250 }
        }
        if (-not $ready) { throw 'Showcase host did not open its DevTools port.' }
        $env:EMBERDECK_SHOWCASE_PORT = "$Port"
        $env:EMBERDECK_SHOWCASE_OUT = $raw
        $env:EMBERDECK_SHOWCASE_LANG = $Language
        if ($Only) { $env:EMBERDECK_SHOWCASE_ONLY = $Only } else { Remove-Item Env:EMBERDECK_SHOWCASE_ONLY -ErrorAction SilentlyContinue }
        Push-Location src/ui
        try { npx playwright test -c playwright.showcase.config.ts capture.showcase.ts; $failed = $LASTEXITCODE } finally { Pop-Location }
        if ($failed) { throw 'Showcase capture failed (nothing was published to docs/media).' }
    }
} finally {
    if ($hostProcess -and -not $hostProcess.HasExited) {
        $null = $hostProcess.CloseMainWindow()
        if (-not $hostProcess.WaitForExit(5000)) { Stop-Process -Id $hostProcess.Id }
    }
    # Only after its WebView2 processes have ended (they keep files open for a moment), with retries.
    & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $data
    Remove-Item Env:EMBERDECK_SHOWCASE_PORT, Env:EMBERDECK_SHOWCASE_OUT, Env:EMBERDECK_SHOWCASE_ONLY, Env:EMBERDECK_SHOWCASE_LANG -ErrorAction SilentlyContinue
    Pop-Location
}

# Encode and optimise into docs/media (only files of this run), then the brand images, which use the new overview
# capture (no host needed; installed Microsoft Edge, headless). Both steps end with the metadata check.
& (Join-Path $PSScriptRoot 'Optimize-Media.ps1') -Raw $raw -Out (Join-Path $root 'docs/media') -Part media
if ($LASTEXITCODE) { throw 'Media optimisation failed.' }
if (-not $Only -or $Only -match 'brand|views|overview') {
    $env:EMBERDECK_SHOWCASE_OUT = $raw
    Push-Location (Join-Path $root 'src/ui')
    try { npx playwright test -c playwright.showcase.config.ts brand.showcase.ts; $failed = $LASTEXITCODE } finally { Pop-Location; Remove-Item Env:EMBERDECK_SHOWCASE_OUT -ErrorAction SilentlyContinue }
    if ($failed) { throw 'Brand render failed.' }
    & (Join-Path $PSScriptRoot 'Optimize-Media.ps1') -Raw $raw -Out (Join-Path $root 'docs/media') -Part brand
    if ($LASTEXITCODE) { throw 'Brand image optimisation failed.' }
}
$leftovers = Join-Path $raw 'german-leftovers.txt'
if ($Language -eq 'en' -and (Test-Path $leftovers) -and (Get-Content $leftovers | Where-Object { $_.Trim() })) {
    Copy-Item $leftovers (Join-Path $root 'artifacts/german-leftovers.txt') -Force
    Write-Warning 'German text in English pictures: see artifacts/german-leftovers.txt.'
}
if (-not $KeepRaw) { Remove-Item -Recurse -Force $raw -ErrorAction SilentlyContinue }
Write-Host 'Showcase updated: docs/media. Review every image before committing (docs/screenshots.md).'

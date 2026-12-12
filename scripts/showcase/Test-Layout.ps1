# Layout matrix of the newer widgets on the REAL EmberDeck host with demo data (src/ui/showcase/layout.showcase.ts):
# many screen sizes, portrait, bars and Windows scaling, smallest to largest widget sizes, both languages. Reports content
# that does not fit, page scroll and small touch targets in artifacts/qa/<language>/summary.txt and report.json, with a
# screenshot per layout and screen. Uses its own empty --data-dir, like the showcase; nothing is published.
#   -SkipBuild   reuse the last build   -Only small,medium   layouts by name prefix ("themes" for the light themes)
#   -Language en|de|both
param([switch]$SkipBuild, [string]$Only, [int]$Port = 9231, [ValidateSet('en', 'de', 'both')][string]$Language = 'both')
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Push-Location -LiteralPath $root
try {
    if (-not $SkipBuild) {
        npm run build --prefix src/ui
        if ($LASTEXITCODE) { throw 'UI build failed' }
        dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
        if ($LASTEXITCODE) { throw 'Host build failed' }
    }
    $hostPath = Join-Path $root 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
    $languages = if ($Language -eq 'both') { @('en', 'de') } else { @($Language) }
    foreach ($lang in $languages) {
        $data = Join-Path $env:TEMP ('EmberDeck-qa-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
        New-Item -ItemType Directory -Force $data | Out-Null
        # The previous language's WebView needs a moment to release its DevTools port.
        for ($wait = 0; $wait -lt 30 -and (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue); $wait++) { Start-Sleep -Milliseconds 500 }
        if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { throw "Port $Port is in use." }
        # --no-agents: the check never asks Codex or Claude with this PC's accounts.
        $hostProcess = Start-Process -FilePath $hostPath -ArgumentList "--inspect-ui=$Port", "--data-dir=$data", "--language=$lang", '--no-agents' -WindowStyle Hidden -PassThru
        try {
            $ready = $false
            for ($i = 0; $i -lt 60; $i++) {
                try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/json/version" -TimeoutSec 1 -UseBasicParsing; $ready = $true; break }
                catch { Start-Sleep -Milliseconds 250 }
            }
            if (-not $ready) { throw 'QA host did not open its DevTools port.' }
            $env:EMBERDECK_SHOWCASE_PORT = "$Port"; $env:EMBERDECK_SHOWCASE_LANG = $lang
            if ($Only) { $env:EMBERDECK_QA_ONLY = $Only } else { Remove-Item Env:EMBERDECK_QA_ONLY -ErrorAction SilentlyContinue }
            Push-Location src/ui
            try { npx playwright test -c playwright.showcase.config.ts layout.showcase.ts; $failed = $LASTEXITCODE } finally { Pop-Location }
            if ($failed) { throw "Layout run ($lang) failed." }
            Write-Host "Findings ($lang): artifacts/qa/$lang/summary.txt"
        } finally {
            if ($hostProcess -and -not $hostProcess.HasExited) {
                $null = $hostProcess.CloseMainWindow()
                if (-not $hostProcess.WaitForExit(5000)) { Stop-Process -Id $hostProcess.Id }
            }
            & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $data
            Remove-Item Env:EMBERDECK_SHOWCASE_PORT, Env:EMBERDECK_SHOWCASE_LANG, Env:EMBERDECK_QA_ONLY -ErrorAction SilentlyContinue
        }
    }
} finally { Pop-Location }

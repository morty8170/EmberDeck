# Screen fit on the REAL EmberDeck host with demo data (src/ui/showcase/fit.showcase.ts): every dashboard template and
# fixed view at many screen sizes, landscape and portrait, with Windows scaling and EmberDeck's display size. Fails when
# anything sticks out of the window; details in artifacts/qa/fit-<language>/summary.txt and report.json, a screenshot per
# failure. Uses its own empty --data-dir, like the showcase; the real profile is never touched and nothing is published.
#   -SkipBuild   reuse the last build   -Quick   only 100 %, 150 % and 200 % (faster; used by Prepare-Release)
#   -Language en|de|both
#   -Only minimal,views   only these templates (id prefix) or "views" for the fixed views
param([switch]$SkipBuild, [switch]$Quick, [string]$Only, [int]$Port = 9232, [ValidateSet('en', 'de', 'both')][string]$Language = 'en')
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Push-Location -LiteralPath $root
$failures = @()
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
        # Fresh results: old screenshots must not look like new failures.
        Remove-Item -Recurse -Force (Join-Path $root "artifacts/qa/fit-$lang") -ErrorAction SilentlyContinue
        $data = Join-Path $env:TEMP ('EmberDeck-fit-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
        New-Item -ItemType Directory -Force $data | Out-Null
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
            if (-not $ready) { throw 'Fit host did not open its DevTools port.' }
            $env:EMBERDECK_SHOWCASE_PORT = "$Port"; $env:EMBERDECK_SHOWCASE_LANG = $lang
            if ($Quick) { $env:EMBERDECK_FIT_QUICK = '1' } else { Remove-Item Env:EMBERDECK_FIT_QUICK -ErrorAction SilentlyContinue }
            if ($Only) { $env:EMBERDECK_FIT_ONLY = $Only } else { Remove-Item Env:EMBERDECK_FIT_ONLY -ErrorAction SilentlyContinue }
            Push-Location src/ui
            try { npx playwright test -c playwright.showcase.config.ts fit.showcase.ts; $failed = $LASTEXITCODE } finally { Pop-Location }
            if ($failed) { $failures += $lang }
            Write-Host "Findings ($lang): artifacts/qa/fit-$lang/summary.txt"
        } finally {
            if ($hostProcess -and -not $hostProcess.HasExited) {
                $null = $hostProcess.CloseMainWindow()
                if (-not $hostProcess.WaitForExit(5000)) { Stop-Process -Id $hostProcess.Id }
            }
            & (Join-Path $PSScriptRoot 'Remove-HostData.ps1') -Path $data
            Remove-Item Env:EMBERDECK_SHOWCASE_PORT, Env:EMBERDECK_SHOWCASE_LANG, Env:EMBERDECK_FIT_QUICK, Env:EMBERDECK_FIT_ONLY -ErrorAction SilentlyContinue
        }
    }
} finally { Pop-Location }
if ($failures.Count) { Write-Host "FAIL  Screen fit: something sticks out of the window ($($failures -join ', '))." -ForegroundColor Red; exit 1 }
Write-Host 'PASS  Screen fit: every template and view fits the window at every tested size.' -ForegroundColor Green

# Host end-to-end tests (Playwright over DevTools) against the real Debug host and real Windows data. Both hosts run
# with their own empty, temporary data folder (--data-dir), so the tests never read, change or restore the normal
# profile in %LOCALAPPDATA%\EmberDeck, and with --no-agents: an automatic run never asks Codex or Claude with this
# PC's accounts (decision QA-951).
#   9223  dashboard tests (e2e/dashboard.spec.ts): the spec sets up the default dashboard and refuses a host that is
#         not isolated. Its two tests with real Codex tasks are opt-in (EMBERDECK_E2E_CODEX=1 with a host of your own
#         that keeps the agents, see docs/development.md) and are skipped here.
#   9224  first-run tests (e2e/onboarding.spec.ts)
# After a successful run the tested content is recorded for Publish-Release.ps1 (scripts/release/TestRecord.ps1).
param([switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
Push-Location -LiteralPath $projectRoot
$hostProcess = $null
$onboardingProcess = $null
$dashboardData = Join-Path $env:TEMP ("EmberDeck-e2e-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$onboardingData = Join-Path $env:TEMP ("EmberDeck-e2e-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
try {
    $running = Get-Process -Name EmberDeck -ErrorAction SilentlyContinue | Where-Object { $_.Path -notlike "*\Programs\EmberDeck Test\*" }
    if ($running) { throw 'Close existing EmberDeck instances before running UI tests.' }
    if (!$SkipBuild) {
        npm run build --prefix src/ui
        if ($LASTEXITCODE) { throw 'UI build failed' }
        dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
        if ($LASTEXITCODE) { throw 'Windows build failed' }
    }
    $hostPath = Join-Path $projectRoot 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
    $hostProcess = Start-Process -FilePath $hostPath -ArgumentList '--inspect-ui=9223', "`"--data-dir=$dashboardData`"", '--no-agents' -WindowStyle Hidden -PassThru
    $ready = $false
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        try { $null = Invoke-WebRequest -Uri 'http://127.0.0.1:9223/json/version' -TimeoutSec 1 -UseBasicParsing; $ready=$true; break }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if (!$ready) { throw 'EmberDeck diagnostic WebView did not become ready.' }
    # Second host with an empty data folder for the first-run tests.
    $onboardingProcess = Start-Process -FilePath $hostPath -ArgumentList '--inspect-ui=9224', "`"--data-dir=$onboardingData`"", '--no-agents' -WindowStyle Hidden -PassThru
    for ($attempt=0; $attempt -lt 40; $attempt++) {
        try { $null = Invoke-WebRequest -Uri 'http://127.0.0.1:9224/json/version' -TimeoutSec 1 -UseBasicParsing; break }
        catch { Start-Sleep -Milliseconds 250 }
    }
    # The Codex tests stay skipped even if the variable is set in this shell: these hosts have no agents.
    $codexOptIn = $env:EMBERDECK_E2E_CODEX
    Remove-Item Env:EMBERDECK_E2E_CODEX -ErrorAction SilentlyContinue
    try { npm run test:e2e --prefix src/ui } finally { if ($codexOptIn) { $env:EMBERDECK_E2E_CODEX = $codexOptIn } }
    if ($LASTEXITCODE) { throw 'UI tests failed' }
} finally {
    foreach ($process in @($onboardingProcess, $hostProcess)) {
        if ($process -and !$process.HasExited) {
            $null = $process.CloseMainWindow()
            if (!$process.WaitForExit(5000)) { Stop-Process -Id $process.Id }
        }
    }
    Remove-Item -Recurse -Force $onboardingData, $dashboardData -ErrorAction SilentlyContinue
    Pop-Location
}
& (Join-Path $PSScriptRoot 'release/TestRecord.ps1') -Kind ui -Write

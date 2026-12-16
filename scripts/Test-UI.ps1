# Host end-to-end tests (Playwright over DevTools) against the real Debug host and real Windows data. Both hosts run
# with their own empty, temporary data folder (--data-dir), so the tests never read, change or restore the normal
# profile in %LOCALAPPDATA%\EmberDeck, and with --no-agents: an automatic run never asks Codex or Claude with this
# PC's accounts (decision QA-951).
#   9223  dashboard tests (e2e/dashboard.spec.ts): the spec sets up the default dashboard and refuses a host that is
#         not isolated. Its two tests with real Codex tasks are opt-in (EMBERDECK_E2E_CODEX=1 with a host of your own
#         that keeps the agents, see docs/development.md) and are skipped here.
#   9224  first-run tests (e2e/onboarding.spec.ts)
# After a successful run the tested content is recorded for Publish-Release.ps1 (scripts/release/TestRecord.ps1).
#
# -Remote  phone and tablet display instead (e2e/remote.spec.ts): one Debug host with its own temporary data folder and
#          the Debug-only switch --remote-loopback-test, so its local server runs on 127.0.0.1 only (no LAN address, no
#          firewall rule, no adb) and confirms pairings by itself. Checks the settings "Handy & Tablet", the device
#          centre and the phone page over loopback (Microsoft Edge with the Pixel 7 profile; WebKit with the iPhone 15
#          profile when Playwright's WebKit is installed, otherwise skipped). Free ports are chosen at run time; other
#          EmberDeck instances may keep running (only this run's own host is started and closed). Writes no test record:
#          it is not the full UI run.
param([switch]$SkipBuild, [switch]$Remote)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
Push-Location -LiteralPath $projectRoot
$hostPath = Join-Path $projectRoot 'src/EmberDeck/bin/Debug/net10.0-windows10.0.19041.0/EmberDeck.exe'
function Build-Hosts {
    npm run build --prefix src/ui
    if ($LASTEXITCODE) { throw 'UI build failed' }
    dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
    if ($LASTEXITCODE) { throw 'Windows build failed' }
}
function Wait-DevTools([int]$port, [int]$seconds = 30) {
    $deadline = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $deadline) {
        try { $null = Invoke-WebRequest -Uri "http://127.0.0.1:$port/json/version" -TimeoutSec 1 -UseBasicParsing; return $true }
        catch { Start-Sleep -Milliseconds 250 }
    }
    return $false
}
function Close-Host($process) {
    if ($process -and !$process.HasExited) {
        $null = $process.CloseMainWindow()
        if (!$process.WaitForExit(5000)) { Stop-Process -Id $process.Id }
    }
}

if ($Remote) {
    $remoteProcess = $null
    $remoteData = Join-Path $env:TEMP ("EmberDeck-e2e-remote-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
    $failed = $false
    try {
        if (!$SkipBuild) { Build-Hosts }
        # Two free ports on 127.0.0.1: the panel's DevTools and the phone page's server. Both listeners stay open until
        # both ports are known, so Windows cannot hand out the same port twice.
        $listeners = @(1, 2 | ForEach-Object { $l = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0); $l.Start(); $l })
        try { $cdpPort, $phonePort = $listeners | ForEach-Object { $_.LocalEndpoint.Port } }
        finally { $listeners | ForEach-Object { $_.Stop() } }
        $remoteProcess = Start-Process -FilePath $hostPath -ArgumentList "--inspect-ui=$cdpPort", "`"--data-dir=$remoteData`"", '--no-agents', "--remote-loopback-test=$phonePort" -WindowStyle Hidden -PassThru
        if (!(Wait-DevTools $cdpPort)) { throw 'EmberDeck diagnostic WebView did not become ready.' }
        $env:EMBERDECK_E2E_REMOTE_CDP = "$cdpPort"
        $env:EMBERDECK_E2E_REMOTE_PORT = "$phonePort"
        Push-Location -LiteralPath (Join-Path $projectRoot 'src/ui')
        try { npx playwright test e2e/remote.spec.ts; $failed = $LASTEXITCODE -ne 0 } finally { Pop-Location }
        if ($failed) { throw 'Phone and tablet UI tests failed' }
    } finally {
        Remove-Item Env:EMBERDECK_E2E_REMOTE_CDP, Env:EMBERDECK_E2E_REMOTE_PORT -ErrorAction SilentlyContinue
        Close-Host $remoteProcess
        & (Join-Path $PSScriptRoot 'showcase/Remove-HostData.ps1') -Path $remoteData
        Pop-Location
    }
    return
}

$hostProcess = $null
$onboardingProcess = $null
$dashboardData = Join-Path $env:TEMP ("EmberDeck-e2e-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
$onboardingData = Join-Path $env:TEMP ("EmberDeck-e2e-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
try {
    # An instance with its own --data-dir (a developer's Debug host, another test run) has its own profile and its own
    # single-instance lock, so it may keep running; the normal profile's instance (installed or not) may not. Neither
    # may hold the fixed DevTools ports, or the specs would talk to a host this run did not start.
    $running = Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -notlike "*\Programs\EmberDeck Test\*" -and "$($_.CommandLine)" -notmatch '--data-dir=' }
    if ($running) { throw 'Close existing EmberDeck instances before running UI tests.' }
    $busy = @(Get-NetTCPConnection -State Listen -LocalPort 9223, 9224 -ErrorAction SilentlyContinue)
    if ($busy) { throw "DevTools port $(($busy | ForEach-Object { $_.LocalPort } | Sort-Object -Unique) -join ', ') is already in use (another host with --inspect-ui?)." }
    if (!$SkipBuild) { Build-Hosts }
    $hostProcess = Start-Process -FilePath $hostPath -ArgumentList '--inspect-ui=9223', "`"--data-dir=$dashboardData`"", '--no-agents' -WindowStyle Hidden -PassThru
    if (!(Wait-DevTools 9223)) { throw 'EmberDeck diagnostic WebView did not become ready.' }
    # Second host with an empty data folder for the first-run tests.
    $onboardingProcess = Start-Process -FilePath $hostPath -ArgumentList '--inspect-ui=9224', "`"--data-dir=$onboardingData`"", '--no-agents' -WindowStyle Hidden -PassThru
    $null = Wait-DevTools 9224
    # The Codex tests stay skipped even if the variable is set in this shell: these hosts have no agents. The phone and
    # tablet tests (e2e/remote.spec.ts) run only with -Remote.
    $codexOptIn = $env:EMBERDECK_E2E_CODEX
    Remove-Item Env:EMBERDECK_E2E_CODEX, Env:EMBERDECK_E2E_REMOTE_CDP, Env:EMBERDECK_E2E_REMOTE_PORT -ErrorAction SilentlyContinue
    try { npm run test:e2e --prefix src/ui } finally { if ($codexOptIn) { $env:EMBERDECK_E2E_CODEX = $codexOptIn } }
    if ($LASTEXITCODE) { throw 'UI tests failed' }
} finally {
    foreach ($process in @($onboardingProcess, $hostProcess)) { Close-Host $process }
    Remove-Item -Recurse -Force $onboardingData, $dashboardData -ErrorAction SilentlyContinue
    Pop-Location
}
& (Join-Path $PSScriptRoot 'release/TestRecord.ps1') -Kind ui -Write

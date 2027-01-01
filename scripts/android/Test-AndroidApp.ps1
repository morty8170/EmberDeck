<#
.SYNOPSIS
  Emulator test bench of EmberDeck's Android app: installs the app, pairs it with a Debug host of this working copy over
  the emulated cable and checks full screen, keep-awake, orientation, cable out/back, the cable proof against a program
  that took the port over, and that another app cannot pass addresses to it.

.DESCRIPTION
  Needs the Android emulator with the AVD (default EmberDeck_Pixel_API35) in EMBERDECK_ANDROID_SDK or the folder
  "EmberDeck-android-sdk" beside the repository. Without it: "SKIPPED: kein Android-Emulator" and exit code 2 (never a
  silent pass). Exit code 0 = PASS, 1 = FAIL.

  Steps:
   1. Emulator: uses a running one or starts the AVD (and shuts it down again at the end, only then).
   2. App: the debug APK (scripts/android/Build-Apk.ps1 -Debug, or -Apk), installed fresh with adb (or, with
      -UseHostCommands, through the host's remote.app.install / remote.app.open).
   3. Set-up screen: first start without a PC.
   4. Debug host of this working copy with its own temporary data folder, --inspect-ui=<HostPort> and
      --remote-loopback-test=<RemotePort> (Debug builds only: 127.0.0.1 listener, the host confirms a pairing itself,
      no adb of its own). The cable: a reverse rule to a local pass-through (proof-proxy) in front of the host, which
      passes everything on, the app's cable proof included. Like EmberDeck's own (H-I1, ruling R44) the rule listens on
      the phone's 127.0.0.1 only (android-cdp.mjs reverse, through the adb server's protocol; adb's client refuses that
      spec); the bench checks the listener (netstat/ss of the adb shell) after it is set and after the cable is back. Only with -FakeProof (a host without /api/app/proof yet)
      does the pass-through answer the proof itself with the test device's key.
   5. The app opened through its entrance .OpenFromPc with the pairing address as the string extra "url" (as EmberDeck
      does; as the task's first intent, --activity-clear-task); paired without a dialog; the test device gets no data
      areas (no live data of this PC in any picture or log).
   6. Over the WebView's DevTools (debug APK only): dashboard, innerHeight = screen height (full screen), info() via
      "cable"; KEEP_SCREEN_ON (dumpsys); setOrientation("landscape") turns the screen. The pairing page stores the key in
      the app (saveKey; L3 does that itself later). Back twice and reopened from Recents (Android replays the pairing
      launch, the task's first intent): ignored, the app connects with its own cable proof.
   7. Cable out (adb reverse --remove-all): reconnect screen E-APP-UNREACHABLE (or, with -Wifi, the Wi-Fi way through a
      proxy at the emulator's alias of the PC); cable back: dashboard over 127.0.0.1 after the cable proof, the page gets
      the key, still exactly one paired device. (From here on every cable gap ends with a restart of the app's process,
      ruling R23, so the task's first intent is that restart, no longer the pairing launch.)
   8. Port taken over. Each "squatter" takes the port right after one of the app's 5-second checks (the pass-through
      logs every cable proof), and the page at once asks the cable for a fetch and a script: inside that window they
      reach the squatter, whose script runs in the trusted page and calls loadKey() and saveKey() - both prove the cable
      afresh and are refused, no key leaves and none is planted. A squatter that leaves again before the next check: the
      page that lived through it is loaded afresh once the cable proves again (and only that one gets the key). One that
      keeps the proof busy (429) and one that never answers it: after the window the page gets no key and no cable
      request served (fetch and a script loaded later: 503), and after the busy limit the app shows E-APP-CABLE-PROOF (or
      takes the Wi-Fi way). One that answers HEAD and cuts the proof's connection: E-APP-CABLE-PROOF, not
      E-APP-UNREACHABLE. A cable gap (adb reverse removed) and a squatter that answers the page and keeps those
      connections open, then the real cable back: the app restarts its process (new pid), proves afresh before the first
      cable load, and the squatter gets no request after the restore. Then one that answers pages and a wrong proof: the
      app refuses the cable (E-APP-CABLE-PROOF, or the Wi-Fi way) and never requests a page from it - while it runs,
      after closing it with back twice and reopening it from Recents, after its process was killed and it is reopened
      from Recents, and when the old pairing address is sent again (with and without the history flag); in none of these
      do launch values count or is the proof skipped. Cable back: dashboard again.
   9. Another app (android/test/probe, built here with a throwaway key): Android refuses it the entrance .OpenFromPc
      (android.permission.DUMP), and values passed to the launcher activity are ignored (the stored profile is unchanged).
  10. Pairing again while the phone still holds its key: a cable request of the pairing page fails while the cable stays
      (the pass-through cuts that one connection; no gap); the page keeps the cable - it can still store its key and load
      from the cable - and then gets that key.
  7b. Android back (every mode): a real tap opens the explanation of a hidden widget, back closes it and the app stays; a
      page that takes every press never keeps the app open (three taken presses without a touch, the hint, then close);
      with nothing open one press is only the hint, two quick ones close the app.
  11. No key (pm clear), a program on the phone's localhost at the port of a Wi-Fi address typed on the set-up screen (which
      lets the display go off): the app loads the Wi-Fi page and the program gets no request at all (review RA I-1).
  12. No key, a program on the cable's port answers a pairing launch: its page cannot register a service worker (the
      worker's script is never fetched); the real PC's pairing launch right after must load EmberDeck's page, never the
      foreign one over a connection the program kept open - the app restarts its process first (new pid, the launch
      carried in its prefs, F1); then the dashboard with no worker (review RA I-3). The same once more with a program
      that keeps its connections open for 10 minutes, and once more with one that also sends its page "/" to be cached
      for a year (the new process must empty the cache first, review FX3 I-1).
  13. PC gone: the reconnect screen keeps the display on, after three minutes no longer (review RA I-2, FRA-M4).
  -UseHostCommands: EmberDeck's own way, as the USB assistant does it. The Debug host then runs WITHOUT
  --remote-loopback-test (that mode has no adb side at all): its temporary data folder gets a remote.json with the USB
  mode on (usage "both", grantsVersion 2), the host finds the SDK's adb through ANDROID_SDK_ROOT (the same adb as the
  bench, so no second adb server version), sets its own "adb reverse" for the emulator (an emulator counts like the
  cable), installs the app with remote.app.install (the APK beside HostExe in android\EmberDeck.apk, with the SHA-256
  the build embedded: dotnet build -p:AndroidApkSha256=… -p:AndroidAppVersionCode=… -p:AndroidAppVersionName=…) and
  opens it with remote.app.open; the host's pairing window ("Gerät koppeln?") is confirmed through UI Automation
  ("Erlauben"). Cable out/back is the USB mode off/on (remote.usb). Steps 8-10 need the bench's own adb reverse rule
  and run only without -UseHostCommands. Its LAN listener needs a firewall rule for the Debug program, which the bench
  never adds, so -UseHostCommands -Wifi is not possible here (exit 2); the Wi-Fi way runs with -Wifi alone. Because the
  host's USB mode acts on every phone adb lists, -UseHostCommands refuses to run (exit 2) while a device other than an
  emulator is attached or while the installed EmberDeck runs (close it yourself first; the bench never does).
  Screenshots (-Shots <folder>): setup, dashboard, dashboard-landscape, reconnect, cable-proof (and wifi). Test values (temporary data folder,
  test device key, throwaway probe key) are made fresh per run and removed; pairing codes are never printed. Only
  processes this script started are ended.
#>
param(
    [string]$Sdk,
    [string]$Avd = 'EmberDeck_Pixel_API35',
    [string]$Apk,
    [string]$HostExe,
    [int]$HostPort = 9401,
    [int]$RemotePort = 49401,
    [int]$WebViewPort = 9441,
    # Local helper ports (outside the lanes' 9401-9413 / 49401-49413).
    [int]$ProofPort = 49451,
    [int]$SquatPort = 49461,
    [switch]$Wifi,
    [int]$WifiPort = 49441,
    # The emulator's fixed address of the PC (its NAT alias), the Wi-Fi way's stand-in for the PC's LAN address.
    [string]$WifiHost = '10.0.2.2',
    [switch]$UseHostCommands,
    # Opt-in for a host without /api/app/proof (lane L2 not merged yet): the pass-through answers the cable proof itself.
    [switch]$FakeProof,
    # Only for a RED run against an older APK (-Apk): the squatter's script only tries to read the key, so an app that
    # would take a planted key keeps the real one and the later steps still say something. Never for a release check.
    [switch]$ReadOnlySquatter,
    [string]$Shots,
    [string]$ShotPrefix = '',
    [switch]$KeepEmulator,
    [switch]$NoWindow = $true
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
$helper = Join-Path $PSScriptRoot 'android-cdp.mjs'
$results = New-Object System.Collections.Generic.List[object]
# Pairing codes never reach the console or a report, also not inside an error message.
function Hide-Secret([string]$text) { $text -replace '#pair=[A-Za-z0-9_-]+', '#pair=<secret>' }
function Say([string]$text) { Write-Host "[app-test] $(Hide-Secret $text)" }
function Check([string]$name, [bool]$ok, [string]$detail = '') {
    $detail = Hide-Secret $detail
    $results.Add([pscustomobject]@{ name = $name; ok = $ok; detail = $detail })
    Write-Host ("{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " ($detail)" } else { '' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

# ---------- 1. SDK and emulator ----------
$sdkRoot = Find-AndroidSdkRoot $Sdk
$emulatorExe = if ($sdkRoot) { Join-Path $sdkRoot 'emulator\emulator.exe' } else { $null }
$avdHome = if ($sdkRoot) { Join-Path $sdkRoot 'avd' } else { $null }
if (-not $sdkRoot -or -not (Test-Path -LiteralPath $emulatorExe) -or -not (Test-Path -LiteralPath (Join-Path $avdHome "$Avd.ini"))) {
    Write-Host "SKIPPED: kein Android-Emulator (SDK mit emulator\ und AVD $Avd in EMBERDECK_ANDROID_SDK oder ..\EmberDeck-android-sdk)." -ForegroundColor Yellow
    exit 2
}
$adbExe = Join-Path $sdkRoot 'platform-tools\adb.exe'
if (-not $HostExe) { $HostExe = Join-Path $AndroidRepo 'src\EmberDeck\bin\Debug\net10.0-windows10.0.19041.0\EmberDeck.exe' }
if (-not (Test-Path -LiteralPath $HostExe)) { throw "Debug-Host fehlt: $HostExe (dotnet build src/EmberDeck/EmberDeck.csproj, nach npm run build --prefix src/ui)" }
if ($UseHostCommands -and $Wifi) {
    Write-Host 'SKIPPED: -UseHostCommands -Wifi – der WLAN-Weg des Hosts braucht eine Firewall-Regel für das Debug-Programm, die der Prüfstand nie anlegt. Den WLAN-Weg prüft -Wifi allein.' -ForegroundColor Yellow
    exit 2
}
# -UseHostCommands turns on the Debug host's USB mode with app auto-update, which acts on EVERY phone adb lists (installs
# and updates the app, sets its adb reverse rule), and the installed EmberDeck would share those phones and the adb server
# with it (review H-M3): only with nothing but emulators attached and without the installed EmberDeck running.
if ($UseHostCommands) {
    $attached = @(Invoke-Tool $adbExe @('devices', '-l') -AllowFailure -Quiet | ForEach-Object { "$_".Trim() } | Where-Object { $_ -match '^\S+\s+(device|unauthorized|offline|authorizing|connecting|recovery|rescue|sideload|bootloader|host|no permissions)\b' })
    $phones = @($attached | Where-Object { $_ -notmatch '^emulator-\d+\s' } | ForEach-Object { ($_ -split '\s+')[0] })
    if ($phones.Count) {
        Write-Host "ABGELEHNT: -UseHostCommands – außer Emulatoren ist ein Gerät per adb verbunden ($($phones -join ', ')). Der Debug-Host würde im USB-Modus auch dort die App installieren und aktualisieren. Gerät trennen (oder USB-Debugging am Gerät aus), dann erneut." -ForegroundColor Yellow
        exit 2
    }
    $installed = @(Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" -ErrorAction SilentlyContinue | Where-Object { -not $_.ExecutablePath -or $_.ExecutablePath -notmatch '\\src\\EmberDeck\\bin\\' })
    if ($installed.Count) {
        Write-Host "ABGELEHNT: -UseHostCommands, während die installierte EmberDeck läuft ($(@($installed | ForEach-Object { if ($_.ExecutablePath) { $_.ExecutablePath } else { "PID $($_.ProcessId)" } }) -join ', ')). Sie teilt sich adb und die Handys mit dem Debug-Host. EmberDeck selbst beenden (der Prüfstand schließt sie nie), dann erneut." -ForegroundColor Yellow
        exit 2
    }
}
# -UseHostCommands: the host installs the APK it ships itself (the build embedded its SHA-256; Build.ps1 does the same).
$shippedApk = Join-Path (Split-Path -Parent $HostExe) 'android\EmberDeck.apk'
if ($UseHostCommands -and -not (Test-Path -LiteralPath $shippedApk)) {
    throw "-UseHostCommands: $shippedApk fehlt (Build-Apk.ps1 -Debug, dann dotnet build mit -p:AndroidApkSha256=<SHA-256> -p:AndroidAppVersionCode=<versionCode> -p:AndroidAppVersionName=<versionName> und die APK dorthin kopieren)"
}
$run = Join-Path $AndroidRepo ('artifacts\android-app-test\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force $run | Out-Null
if (-not $Shots) { $Shots = $run }
New-Item -ItemType Directory -Force $Shots | Out-Null
$serial = $null
$startedEmulator = $false
$hostProcess = $null
$helpers = New-Object System.Collections.Generic.List[object]
$dataDir = Join-Path $run ('data-' + [guid]::NewGuid().ToString('N').Substring(0, 12))
$keyFile = Join-Path $run 'device-key.json'
# The pass-through notes the time of every cable proof (no content): the bench acts right after one of the app's checks.
$proofLog = Join-Path $run 'proofs.jsonl'
$probePackage = "$AndroidPackage.probe"

function Adb([string[]]$arguments, [switch]$Quiet) {
    $all = if ($serial) { @('-s', $serial) + $arguments } else { $arguments }
    $lines = Invoke-Tool $adbExe $all -AllowFailure -Quiet
    if (-not $Quiet -and $LASTEXITCODE -ne 0) { throw (Hide-Secret "adb $($arguments -join ' ') endete mit $LASTEXITCODE`: $(($lines | Select-Object -Last 3) -join ' ')") }
    return ($lines -join "`n")
}

$nodeExe = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
function Invoke-Helper([string[]]$arguments) {
    $ErrorActionPreference = 'Continue'
    $out = & $nodeExe $helper @arguments 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { throw (Hide-Secret "android-cdp.mjs $($arguments[0]) fehlgeschlagen: $(($out | Select-Object -Last 2) -join ' ')") }
    return ($out -join "`n")
}

function Start-Helper([string[]]$arguments) {
    $name = Join-Path $run ("helper-$($arguments[0])-$($helpers.Count)")
    $p = Start-Process -FilePath $nodeExe -ArgumentList (@("`"$helper`"") + $arguments) -WindowStyle Hidden -PassThru -RedirectStandardOutput "$name.out.txt" -RedirectStandardError "$name.err.txt"
    $helpers.Add($p)
    Start-Sleep -Milliseconds 800
    # A helper that could not listen (its port taken) would leave the cable pointing at something else: never go on.
    if ($p.HasExited) { throw "Helfer $($arguments[0]) beendete sich sofort: $((Get-Content -LiteralPath "$name.err.txt" -ErrorAction SilentlyContinue | Where-Object { $_ -match 'Error' } | Select-Object -First 1))" }
    return $p
}

# The helpers' ports lie in Windows' dynamic range (49152-65535), where adb's own connections take ports at random (a
# squatter once found 127.0.0.1:49462 held by the adb server): the wanted port when it is free, else one Windows picks.
function Free-Port([int]$wanted) {
    foreach ($candidate in @($wanted, 0)) {
        try {
            $listener = New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback, $candidate)
            $listener.Start()
            $port = $listener.LocalEndpoint.Port
            $listener.Stop()
            if ($port -ne $wanted) { Say "Port $wanted belegt, Helfer nimmt $port" }
            return $port
        } catch { }
    }
    throw "Kein freier Port für einen Helfer (gewünscht $wanted)"
}

# The bench's own cable as EmberDeck sets it (H-I1, ruling R44): the phone side on the phone's own 127.0.0.1 only, which
# adb's client refuses - android-cdp.mjs sends it through the adb server's protocol. A rule that stands already (the port
# "busy") is only pointed elsewhere by adb's own call, which keeps its listener (adb names the loopback rule "tcp:<port>"
# as well); squatters use the same way, so the port's listener stays where EmberDeck puts it.
function Point-Cable([int]$target) {
    $ErrorActionPreference = 'Continue'
    $out = (& $nodeExe $helper reverse --serial $serial --remote "$RemotePort" --local "$target" 2>&1 | ForEach-Object { "$_" }) -join ' '
    $code = $LASTEXITCODE
    if ($code -eq 3) { Adb @('reverse', "tcp:$RemotePort", "tcp:$target") | Out-Null; return }
    if ($code -ne 0) { throw "Kabel-Regel (127.0.0.1) nicht gesetzt: $out" }
}
function Set-Cable { Point-Cable $ProofPort }

# Where the phone listens for the cable's port (netstat and ss of the adb shell): 127.0.0.1 only, never every address.
function Check-CableListener([string]$name) {
    $listen = (Adb @('shell', "netstat -ltn 2>/dev/null | grep LISTEN | grep ':$RemotePort '; ss -ltn 2>/dev/null | grep LISTEN | grep ':$RemotePort '; true") -Quiet) -join ' '
    $loopback = $listen -match "127\.0\.0\.1:$RemotePort\s"
    $wide = $listen -match "(\[::\]|\*|0\.0\.0\.0|::):$RemotePort\s"
    Check $name ($loopback -and -not $wide) (($listen -replace '\s+', ' ').Trim())
}

function Host-Call([string]$method, [string]$argsJson = '{}') {
    # Through a file: Windows PowerShell 5.1 would drop the JSON's inner quotes on a native command line.
    $file = Join-Path $run 'host-args.json'
    [IO.File]::WriteAllText($file, $argsJson, (New-Object Text.UTF8Encoding($false)))
    $text = Invoke-Helper @('host-call', '--cdp', "$HostPort", '--method', $method, '--args-file', $file)
    return ($text | ConvertFrom-Json)
}

# Evaluates JavaScript in the app's WebView (debug APK: WebView debugging on). The app's process may be new.
function Page([string]$expression, [string]$match) {
    $appPid = (Adb @('shell', 'pidof', $AndroidPackage) -Quiet).Trim()
    if (-not $appPid) { throw 'App-Prozess läuft nicht' }
    Adb @('forward', "tcp:$WebViewPort", "localabstract:webview_devtools_remote_$appPid") | Out-Null
    $file = Join-Path $run 'expr.js'
    [IO.File]::WriteAllText($file, $expression, (New-Object Text.UTF8Encoding($false)))
    $nodeArgs = @('page', '--port', "$WebViewPort", '--expr-file', $file)
    if ($match) { $nodeArgs += @('--match', $match) }
    return ((Invoke-Helper $nodeArgs) | ConvertFrom-Json)
}

$stateExpression = @'
(() => {
  const info = typeof window.EmberDeckApp?.info === "function" ? JSON.parse(window.EmberDeckApp.info()) : null;
  const hold = document.querySelector(".remote-hold");
  const link = document.querySelector(".remote-link-state");
  const waiting = !!document.querySelector(".remote-banner") || !!link?.querySelector(".remote-card");
  return { origin: location.origin, innerHeight, innerWidth, screenHeight: screen.height, screenWidth: screen.width,
    dashboard: !!hold && !document.querySelector(".remote-pair") && !waiting, pair: !!document.querySelector(".remote-pair"),
    link: link?.getAttribute("data-state") ?? null, waiting, stale: !!hold?.hasAttribute("data-stale"),
    elements: hold ? hold.querySelectorAll("*").length : 0, boot: !!document.getElementById("boot"),
    keyForPage: typeof window.EmberDeckApp?.loadKey === "function" ? /"key"/.test(window.EmberDeckApp.loadKey()) : null,
    tainted: !!window.__squatterRan, info };
})()
'@

# The page state once $condition holds; $null when it never did within $seconds (a check of "[bool]$state" must never
# pass on a page that only answered). The last state read is said for the record.
function Wait-Page([scriptblock]$condition, [int]$seconds, [string]$match) {
    $until = (Get-Date).AddSeconds($seconds)
    $last = $null
    while ((Get-Date) -lt $until) {
        try { $last = Page $stateExpression $match; if (& $condition $last) { return $last } } catch { $last = $null }
        Start-Sleep -Seconds 2
    }
    if ($last) { Say "Seite nach $seconds s nicht wie erwartet: origin $($last.origin), Dashboard $($last.dashboard), Kopplung $($last.pair), Verbindung $($last.link), Schlüssel $($last.keyForPage), via $($last.info.via)" }
    return $null
}

function Screen-Text {
    Adb @('shell', 'uiautomator', 'dump', '/sdcard/emberdeck-ui.xml') -Quiet | Out-Null
    return (Adb @('shell', 'cat', '/sdcard/emberdeck-ui.xml') -Quiet)
}

# True as soon as the screen shows one of these texts (uiautomator), false after $seconds.
function Wait-ScreenText([string[]]$texts, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) {
        $screen = Screen-Text
        if ($texts | Where-Object { $screen.Contains($_) }) { return $true }
        Start-Sleep -Seconds 2
    }
    return $false
}

function Shot([string]$name) {
    $file = Join-Path $Shots "$ShotPrefix$name.png"
    # exec-out keeps the PNG binary; cmd redirects the raw bytes.
    cmd /c "`"$adbExe`" -s $serial exec-out screencap -p > `"$file`""
    Say "Bild $ShotPrefix$name.png"
}

function Devices { @((Host-Call 'remote.status').devices) }

# -UseHostCommands: the emulator as the host's USB mode lists it (null while it is not there).
function Usb-Device { @((Host-Call 'remote.status').usb.devices) | Where-Object { $_.serial -eq $serial } | Select-Object -First 1 }

function Wait-UsbDevice([scriptblock]$condition, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    $last = $null
    while ((Get-Date) -lt $until) {
        try { $last = Usb-Device; if ($last -and (& $condition $last)) { return $last } } catch { $last = $null }
        Start-Sleep -Seconds 2
    }
    # Like Wait-Page: $null when the condition never held, the last state for the record.
    if ($last) { Say "USB-Gerät nach $seconds s nicht wie erwartet: $($last.state), Regel $($last.reversed), App $($last.app.state)" }
    return $null
}

# -UseHostCommands: confirms the host's own pairing window ("Gerät koppeln?" / "Pair this device?", RemotePairPrompt) with
# "Erlauben" / "Allow" through UI Automation, in a process of its own (the window may be up while remote.app.open is still
# waiting). Only windows of this script's Debug host; writes "clicked" or "timeout" into the result file.
$clickerScript = @'
param([int]$HostPid, [int]$Seconds, [string]$Result)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$ae = [System.Windows.Automation.AutomationElement]
$byPid = New-Object System.Windows.Automation.PropertyCondition($ae::ProcessIdProperty, $HostPid)
$button = New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
$isWindow = New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty, [System.Windows.Automation.ControlType]::Window)
$until = (Get-Date).AddSeconds($Seconds)
while ((Get-Date) -lt $until) {
    # UI Automation lists an owned window (the prompt has the deck window as its owner) below its owner, not below the
    # desktop: the host's top-level windows and the windows directly inside them (not the whole tree: the deck window holds
    # the WebView's page).
    $windows = foreach ($top in $ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children, $byPid)) { $top; $top.FindAll([System.Windows.Automation.TreeScope]::Children, $isWindow) }
    foreach ($window in $windows) {
        if ($window.Current.Name -notmatch 'koppeln\?$|^Pair this device\?$') { continue }
        foreach ($b in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, $button)) {
            if ($b.Current.Name -in 'Erlauben', 'Allow') {
                $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
                [IO.File]::WriteAllText($Result, 'clicked')
                exit 0
            }
        }
    }
    Start-Sleep -Milliseconds 500
}
[IO.File]::WriteAllText($Result, 'timeout')
exit 1
'@
function Start-PairConfirm {
    $file = Join-Path $run 'confirm-pairing.ps1'
    [IO.File]::WriteAllText($file, $clickerScript, (New-Object Text.UTF8Encoding($true)))
    $result = Join-Path $run 'confirm-pairing.txt'
    $shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $p = Start-Process -FilePath $shell -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$file`"", '-HostPid', "$($hostProcess.Id)", '-Seconds', '90', '-Result', "`"$result`"") -WindowStyle Hidden -PassThru
    $helpers.Add($p)
    return [pscustomobject]@{ process = $p; result = $result }
}

# The app's own trace since the last "logcat -c" (debug APK, tag EmberDeckApp).
function App-Trace { Hide-Secret (Adb @('logcat', '-d', '-s', 'EmberDeckApp:D') -Quiet) }

function App-InFront { (Adb @('shell', 'dumpsys', 'activity', 'activities') -Quiet) -match "topResumedActivity=[^\r\n]*$([regex]::Escape($AndroidPackage))/" }

# Reopens the app the way a person does: the Recents screen, then a tap on the card in the middle.
function Open-FromRecents {
    Adb @('shell', 'input', 'keyevent', 'KEYCODE_APP_SWITCH') -Quiet | Out-Null
    Start-Sleep -Seconds 3
    $size = [regex]::Match((Adb @('shell', 'wm', 'size') -Quiet), '(\d+)x(\d+)')
    Adb @('shell', 'input', 'tap', "$([int]$size.Groups[1].Value / 2)", "$([int]$size.Groups[2].Value / 2)") -Quiet | Out-Null
    Start-Sleep -Seconds 4
}

function Proof-Count { if (Test-Path -LiteralPath $proofLog) { @(Get-Content -LiteralPath $proofLog).Count } else { 0 } }

# Waits for the next cable proof at the pass-through (no page evaluation meanwhile, whose key reads also prove): that was
# one of the app's 5-second checks, so the next one is about 5 s away. False when none came within 8 s.
function Wait-AfterCheck {
    $start = Proof-Count
    $until = (Get-Date).AddSeconds(8)
    while ((Get-Date) -lt $until) {
        if ((Proof-Count) -gt $start) { return $true }
        Start-Sleep -Milliseconds 100
    }
    return $false
}

# True when the app stores the squatter's planted device (prefs read in the app's own sandbox, nothing printed).
function Planted-Key { [bool]((Adb @('shell', 'run-as', $AndroidPackage, 'cat', 'shared_prefs/emberdeck.xml') -Quiet) -match 'squatter-device') }

function Start-Squatter([string]$mode, [int]$port, [string]$first, [string[]]$extra = @()) {
    if ($ReadOnlySquatter) { $first = 'load-only' }
    $port = Free-Port $port
    $log = Join-Path $run "squatter-$mode-$port.jsonl"
    $process = Start-Helper (@('squatter', '--listen', "$port", '--log', "`"$log`"", '--mode', $mode, '--first', $first) + $extra)
    return [pscustomobject]@{ process = $process; log = $log; port = $port; mode = $mode; first = $first }
}

function Squatter-Requests($squat) { @(if (Test-Path -LiteralPath $squat.log) { Get-Content -LiteralPath $squat.log | ForEach-Object { $_ | ConvertFrom-Json } }) }

function Stop-Squatter($squat) { if (-not $squat.process.HasExited) { Stop-Process -Id $squat.process.Id -Force } }

# The page asks the cable for a fetch and a script at once (no early return): inside the window before the app's next check
# they reach whatever holds the port. Only yes/no answers come back (never a key).
$windowExpression = @'
(async () => {
  const url = (name) => "/assets/emberdeck-" + name + "-" + Date.now() + ".js";
  // First of all, before anything the squatter's script could make the app refuse: a chunk the page never asked the PC
  // for, with the HTTP cache's normal rules - whatever holds the port may answer it with a long max-age
  // (android-cdp.mjs squatter: "-cached").
  const cached = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "/assets/emberdeck-cached.js";
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
  let status;
  try { status = (await fetch(url("window"), { cache: "no-store" })).status; } catch (e) { status = "error"; }
  let loaded = false;
  await new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = url("window-lazy");
    s.onload = () => { loaded = true; resolve(); };
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
  await cached;
  return { status, loaded, ran: !!window.__squatterRan, loadRefused: window.__stolen === "", stolen: !!window.__stolen,
    saveRefused: window.__planted === false, planted: !!window.__planted };
})()
'@

# The chunk of the takeover window again, in the page the real PC serves after it: it must come from the PC (which does
# not have it), never from the WebView's HTTP cache, where the squatter's answer was to stay a year (integration I1).
$cachedExpression = @'
new Promise((resolve) => {
  const s = document.createElement("script");
  s.src = "/assets/emberdeck-cached.js";
  s.onload = () => resolve({ loaded: true, ran: !!window.__squatterRan });
  s.onerror = () => resolve({ loaded: false, ran: !!window.__squatterRan });
  document.head.appendChild(s);
})
'@
function Check-CacheGone([string]$when) {
    try { $c = Page $cachedExpression '127.0.0.1' } catch { $c = $null }
    Check "$($when): ein im Übernahme-Fenster zwischengespeichertes Skript kommt nicht aus dem Cache" ([bool]($c -and -not $c.ran)) $(if ($c) { "geladen $($c.loaded), fremdes Skript lief $($c.ran)" } else { 'keine Seite' })
}

# I-A: the port taken over between two of the app's checks; the squatter's script runs in the trusted page at once and
# calls loadKey() and saveKey() (order: $squat.first). Both prove the cable afresh and are refused; nothing leaves, nothing
# is planted. Returns the takeover time and how many requests the squatter had by the end of the window.
function Check-KeyWindow($squat, [switch]$Gap) {
    $synced = Wait-AfterCheck
    # -Gap: the cable's port is free for a moment first (adb reverse removed), then the squatter has it.
    if ($Gap) { Adb @('reverse', '--remove', "tcp:$RemotePort") | Out-Null }
    Point-Cable $squat.port
    $at = Get-Date
    try { $w = Page $windowExpression '127.0.0.1' } catch { $w = $null }
    $name = "Übernahme zwischen zwei Prüfungen ($($squat.mode), zuerst $($squat.first)$(if ($Gap) { ', nach einer Lücke' }))"
    Say "Kabel-Port zeigt auf einen fremden Dienst ($($squat.mode)), $([int]((Get-Date) - $at).TotalMilliseconds) ms für die Seitenanfragen"
    Check "$name`: fremdes Skript lief in der vertrauten Seite (Fenster getroffen)" ([bool]($w -and $w.ran)) $(if ($w) { "fetch $($w.status), Skript geladen $($w.loaded), direkt nach einer Prüfung $synced" } else { 'keine Seite' })
    $planted = Planted-Key
    $saveRefused = $w -and ($w.saveRefused -or $squat.first -eq 'load-only')
    Check "$name`: loadKey() und saveKey() verweigert, nichts abgeflossen, nichts gepflanzt" ([bool]($w -and $w.ran -and $w.loadRefused -and $saveRefused -and -not $w.stolen -and -not $w.planted -and -not $planted)) $(if ($w) { "Schlüssel gelesen $($w.stolen), fremder Schlüssel angenommen $($w.planted), in der App gespeichert $planted" } else { 'keine Seite' })
    return [pscustomobject]@{ at = $at; requests = @(Squatter-Requests $squat).Count }
}

function App-Pid { (Adb @('shell', 'pidof', $AndroidPackage) -Quiet).Trim() }

# The app's trace so far (pairing codes hidden) into the run folder, before a later "logcat -c" clears it.
function Save-Trace([string]$name) {
    [IO.File]::WriteAllText((Join-Path $run "trace-$name.txt"), (App-Trace), (New-Object Text.UTF8Encoding($false)))
}

# R23: a cable gap (the port free: adb reverse removed), then a squatter has the port, answers the page's requests and keeps
# those connections open (keep-alive, 10 minutes); the real cable back. Before it uses the cable again the app restarts its
# process (new pid: the WebView's connection pools die with it), proves the cable afresh before the first cable load (no
# launch values after a restart), and the squatter gets no request at all after the restore.
function Check-GapRestart {
    $squat = Start-Squatter 'keep' ($SquatPort + 5) 'load'
    # Review M-5: something the cable page kept in its own storage before the gap (purgeCable deletes the cable origin's
    # web storage).
    try { Page 'localStorage.setItem("emberdeck.bench.marker", "1"); true' '127.0.0.1' | Out-Null } catch { }
    $before = App-Pid
    Adb @('logcat', '-c') -Quiet | Out-Null
    Check-KeyWindow $squat -Gap | Out-Null
    $atRestore = @(Squatter-Requests $squat).Count
    Set-Cable
    $after = $null
    $until = (Get-Date).AddSeconds(45)
    while ((Get-Date) -lt $until -and -not $after) {
        $now = App-Pid
        if ($now -and $now -ne $before -and $now -notmatch '\s') { $after = $now } else { Start-Sleep -Milliseconds 500 }
    }
    Check 'Lücke vorbei, Kabel zurück: die App startet ihren Prozess neu' ([bool]$after) "pid $before -> $(if ($after) { $after } else { 'unverändert' })"
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' -and $s.keyForPage -and -not $s.tainted } 45 '127.0.0.1'
    # The new page has made its requests by now: any reused connection of the squatter would have been used.
    Start-Sleep -Seconds 3
    $lines = @(if ($after) { (App-Trace) -split "`n" | Where-Object { $_ -match "^\S+\s+\S+\s+$after\s" } })
    $chosen = [array]::FindIndex([string[]]$lines, [Predicate[string]] { param($l) $l -match 'chosen target=http://127\.0\.0\.1:\d+/ cable=true proven=true proof=0' })
    $load = [array]::FindIndex([string[]]$lines, [Predicate[string]] { param($l) $l -match 'load http://127\.0\.0\.1:' })
    $values = [bool]($lines -match 'launch accepted')
    Check 'Nach dem Neustart: frischer Kabel-Nachweis vor dem ersten Kabel-Laden, keine Startwerte' ($chosen -ge 0 -and $load -gt $chosen -and -not $values) "Nachweis an Stelle $chosen, Laden an Stelle $load, Startwerte $values"
    $later = @(Squatter-Requests $squat | Select-Object -Skip $atRestore)
    Check 'Nach dem Wiederherstellen bekam der fremde Dienst keine Anfrage (offen gehaltene Verbindungen ungenutzt)' ($later.Count -eq 0) "$($later.Count) Anfragen danach$(if ($later.Count) { ': ' + ((@($later | ForEach-Object { "$($_.method) $($_.path)" }) | Select-Object -Unique) -join ', ') })"
    Check 'Nach dem Neustart: Dashboard über das Kabel mit Schlüssel' ([bool]$state)
    if ($state) {
        Check-CacheGone 'Nach dem Neustart'
        try { $marker = Page '(localStorage.getItem("emberdeck.bench.marker") || "")' '127.0.0.1' } catch { $marker = 'unreadable' }
        Check 'Nach dem Neustart: localStorage der Kabel-Herkunft geleert (M-5)' ("$marker" -eq '') "Merker: '$marker'"
    }
    Stop-Squatter $squat
    Save-Trace 'gap-restart'
}

# M-3: a takeover that is over again before the app's next check. The page that lived through it (the squatter's script
# ran in it) never gets the key again: once the cable proves again the app loads it afresh, and only that page gets the key.
function Check-QuickTakeover {
    $squat = Start-Squatter 'wrong' ($SquatPort + 3) 'save'
    Check-KeyWindow $squat | Out-Null
    Set-Cable
    Stop-Squatter $squat
    # A script left behind in that page waits for the real PC: as long as the affected page is shown (across the app's next
    # check), its key reads stay refused although every new proof is good again.
    $seen = $false
    $leak = $false
    $until = (Get-Date).AddSeconds(8)
    while ((Get-Date) -lt $until -and -not $leak) {
        try { $s = Page '({ tainted: !!window.__squatterRan, key: /"key"/.test(window.EmberDeckApp.loadKey()) })' '127.0.0.1' } catch { $s = $null }
        if ($s -and $s.tainted) { $seen = $true; $leak = [bool]$s.key }
        Start-Sleep -Milliseconds 500
    }
    Check 'Kurze Übernahme vorbei, echter PC zurück: die betroffene Seite bekommt den Schlüssel trotzdem nicht' (-not $leak) "betroffene Seite noch gesehen $seen, Schlüssel bekommen $leak"
    $state = Wait-Page { param($s) $s -and $s.origin -like 'http://127.0.0.1:*' -and $s.dashboard -and -not $s.tainted -and $s.keyForPage } 40 '127.0.0.1'
    Check 'Kurze Übernahme vorbei: die betroffene Seite wird neu geladen, erst die neue bekommt den Schlüssel' ([bool]$state) $(if ($state) { "origin $($state.origin)" } else { 'keine frische Seite mit Schlüssel' })
    if ($state) { Check-CacheGone 'Kurze Übernahme vorbei, frisch geladen' }
}

# A program on the cable's port that keeps the proof busy (429) or never answers it (stall). Taken over between two
# checks (Check-KeyWindow); after that window the trusted page gets no key and no cable request served (fetch and a script
# loaded later: 503, nothing more reaches the squatter); after the busy limit the app shows E-APP-CABLE-PROOF (or takes the
# Wi-Fi way); the real PC back: dashboard with the key.
$busyExpression = @'
(async () => {
  const key = /"key"/.test(window.EmberDeckApp.loadKey());
  let status;
  try { status = (await fetch("/assets/emberdeck-late-" + Date.now() + ".js", { cache: "no-store" })).status; } catch (e) { status = "error"; }
  let loaded = false;
  await new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "/assets/emberdeck-lazy-" + Date.now() + ".js";
    s.onload = () => { loaded = true; resolve(); };
    s.onerror = () => resolve();
    document.head.appendChild(s);
  });
  return { key, status, loaded };
})()
'@
function Check-BusySquatter([string]$mode, [int]$port, [string]$first) {
    $squat = Start-Squatter $mode $port $first
    $window = Check-KeyWindow $squat
    $gated = $null
    $until = (Get-Date).AddSeconds(25)
    while ((Get-Date) -lt $until) {
        try { $gated = Page $busyExpression '127.0.0.1' } catch { $gated = $null }
        if ($gated -and -not $gated.key -and "$($gated.status)" -eq '503') { break }
        Start-Sleep -Seconds 2
    }
    Check "Kabel beschäftigt ($mode): kein Schlüssel für die Seite" ([bool]($gated -and -not $gated.key))
    Check "Kabel beschäftigt ($mode): kein Kabel-Abruf (fetch und nachgeladenes Skript 503)" ([bool]($gated -and "$($gated.status)" -eq '503' -and -not $gated.loaded)) $(if ($gated) { "fetch $($gated.status), Skript geladen $($gated.loaded)" } else { 'keine Seite' })
    # The busy limit: 3 checks in the 5-second rhythm or 20 s after the last good proof, plus the probes' 2-second
    # timeouts and this loop's polling - at most 40 s after the takeover.
    if ($Wifi) {
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 75 $WifiHost
        $limited = [bool]($state -and $state.info.via -eq 'wifi')
        $what = 'WLAN-Weg'
    } else {
        $limited = Wait-ScreenText @('E-APP-CABLE-PROOF') 75
        $what = 'E-APP-CABLE-PROOF'
    }
    $after = [int]((Get-Date) - $window.at).TotalSeconds
    Check "Kabel beschäftigt ($mode): nach der Frist $what (höchstens 40 s)" ($limited -and $after -le 40) "$after s nach der Übernahme"
    $later = @(Squatter-Requests $squat | Select-Object -Skip $window.requests)
    Check "Kabel beschäftigt ($mode): nach dem Fenster lieferte der fremde Dienst nichts mehr" (-not @($later | Where-Object method -eq 'GET').Count) "$($later.Count) Anfragen danach: $((@($later | ForEach-Object { "$($_.method) $($_.path)" }) | Select-Object -Unique) -join ', ')"
    Stop-Squatter $squat
    Set-Cable
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' -and $s.keyForPage } 60 '127.0.0.1'
    Check "Kabel beschäftigt ($mode): echter PC zurück, Dashboard mit Schlüssel" ([bool]$state)
}

function Wait-ScreenCode([string[]]$codes, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) {
        $screen = Screen-Text
        foreach ($code in $codes) { if ($screen.Contains($code)) { return $code } }
        Start-Sleep -Seconds 2
    }
    return $null
}

# M-4: something answers HEAD / with 200 and then cuts the proof's connection: that is something foreign on the port
# (E-APP-CABLE-PROOF, or the Wi-Fi way), never "PC unreachable"; no page from it.
function Check-ResetSquatter {
    $squat = Start-Squatter 'reset' ($SquatPort + 4) 'load'
    Point-Cable $squat.port
    if ($Wifi) {
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 45 $WifiHost
        $ok = [bool]($state -and $state.info.via -eq 'wifi')
        $what = "WLAN-Weg $ok"
    } else {
        $code = Wait-ScreenCode @('E-APP-CABLE-PROOF', 'E-APP-UNREACHABLE') 45
        $ok = $code -eq 'E-APP-CABLE-PROOF'
        $what = "Bildschirm $(if ($code) { $code } else { 'ohne Code' })"
    }
    $documents = @(Squatter-Requests $squat | Where-Object { $_.method -eq 'GET' -and $_.path -eq '/' }).Count
    Check 'Nachweis-Verbindung abgebrochen (HEAD 200): E-APP-CABLE-PROOF statt E-APP-UNREACHABLE, keine Seite vom fremden Dienst' ($ok -and $documents -eq 0) "$what, Seitenabrufe $documents"
    Stop-Squatter $squat
    Set-Cable
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' -and $s.keyForPage } 60 '127.0.0.1'
    Check 'Nach dem Abbruch: echter PC zurück, Dashboard mit Schlüssel' ([bool]$state)
    Save-Trace 'steps-6-to-8'
}

# While a squatter holds the cable's port: the app shows E-APP-CABLE-PROOF (or uses the Wi-Fi way) and requests no page
# from it.
function Check-Squatter([string]$name, [string]$squatLog) {
    if ($Wifi) {
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 45 $WifiHost
        $refused = [bool]($state -and $state.info.via -eq 'wifi')
    } else { $refused = Wait-ScreenText @('E-APP-CABLE-PROOF') 45 }
    $requests = @(if (Test-Path -LiteralPath $squatLog) { Get-Content -LiteralPath $squatLog | ForEach-Object { $_ | ConvertFrom-Json } })
    $pages = @($requests | Where-Object method -eq 'GET').Count
    Check $name ($refused -and $pages -eq 0) "$(if ($Wifi) { 'WLAN-Weg' } else { 'E-APP-CABLE-PROOF' }): $refused, Seitenabrufe beim fremden Dienst: $pages, Anfragen gesamt: $($requests.Count)"
}

# Status of a well-formed cable proof request (random, unknown device and a fresh nonce) on the host's loopback
# listener, for the record: a host with the proof answers it as refused (403/404), one without it with 404.
function Get-HostProofStatus {
    try {
        $request = [Net.HttpWebRequest]::Create("http://127.0.0.1:$RemotePort/api/app/proof")
        $request.Method = 'POST'; $request.Host = "127.0.0.1:$RemotePort"; $request.ContentType = 'application/json'; $request.Timeout = 5000
        $json = ConvertTo-Json -Compress @{ device = (New-RandomSecret).Substring(0, 22); nonce = New-RandomSecret }
        $body = [Text.Encoding]::ASCII.GetBytes($json); $request.ContentLength = $body.Length
        $stream = $request.GetRequestStream(); $stream.Write($body, 0, $body.Length); $stream.Close()
        $response = $request.GetResponse(); $code = [int]$response.StatusCode; $response.Close(); return $code
    } catch [Net.WebException] { if ($_.Exception.Response) { return [int]$_.Exception.Response.StatusCode }; return 0 }
}

# The test app of step 9 (android/test/probe): built like Build-Apk.ps1, signed with a throwaway key of this run.
function Build-Probe {
    $sdkDir = Find-AndroidSdk $Sdk
    $jdk = if ($sdkDir) { Find-Jdk $sdkDir } else { $null }
    if (-not $jdk) { throw 'Android-Werkzeuge für die Test-App fehlen (Install-AndroidToolchain.ps1).' }
    $tools = Join-Path $sdkDir "build-tools\$AndroidBuildTools"
    $androidJar = Join-Path $sdkDir "platforms\$AndroidPlatform\android.jar"
    $source = Join-Path $AndroidRepo 'android\test\probe'
    $dir = Join-Path $run 'probe'
    New-Item -ItemType Directory -Force (Join-Path $dir 'classes'), (Join-Path $dir 'dex') | Out-Null
    Invoke-Tool (Join-Path $tools 'aapt2.exe') @('link', '-o', (Join-Path $dir 'base.apk'), '-I', $androidJar, '--manifest', (Join-Path $source 'AndroidManifest.xml'),
        '--min-sdk-version', '29', '--target-sdk-version', '35', '--version-code', '1', '--version-name', '1.0', '--debug-mode') | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\javac.exe') @('--release', '17', '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', (Join-Path $dir 'classes'), (Join-Path $source 'Probe.java')) | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\jar.exe') @('--create', '--file', (Join-Path $dir 'classes.jar'), '-C', (Join-Path $dir 'classes'), '.') | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\java.exe') @('-cp', (Join-Path $tools 'lib\d8.jar'), 'com.android.tools.r8.D8', '--debug', '--min-api', '29', '--lib', $androidJar, '--output', (Join-Path $dir 'dex'), (Join-Path $dir 'classes.jar')) | Out-Null
    Copy-Item -LiteralPath (Join-Path $dir 'base.apk') -Destination (Join-Path $dir 'unsigned.apk')
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::Open((Join-Path $dir 'unsigned.apk'), [IO.Compression.ZipArchiveMode]::Update)
    try { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $dir 'dex\classes.dex'), 'classes.dex', [IO.Compression.CompressionLevel]::Optimal) } finally { $zip.Dispose() }
    Invoke-Tool (Join-Path $tools 'zipalign.exe') @('-p', '-f', '4', (Join-Path $dir 'unsigned.apk'), (Join-Path $dir 'aligned.apk')) | Out-Null
    $keystore = Join-Path $dir 'probe.p12'
    Invoke-WithKeystorePassword (New-RandomSecret) {
        Invoke-Tool (Join-Path $jdk 'bin\keytool.exe') @('-genkeypair', '-storetype', 'PKCS12', '-keystore', $keystore, '-storepass:env', 'EMBERDECK_ANDROID_KS_PASS',
            '-alias', $AndroidKeyAlias, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=EmberDeck probe', '-noprompt') -Quiet | Out-Null
        Invoke-Tool (Join-Path $jdk 'bin\java.exe') @('-jar', (Join-Path $tools 'lib\apksigner.jar'), 'sign', '--ks', $keystore, '--ks-type', 'PKCS12', '--ks-key-alias', $AndroidKeyAlias,
            '--ks-pass', 'env:EMBERDECK_ANDROID_KS_PASS', '--min-sdk-version', '29', '--out', (Join-Path $dir 'probe.apk'), (Join-Path $dir 'aligned.apk')) -Quiet | Out-Null
    }
    return (Join-Path $dir 'probe.apk')
}

# Closes this script's Debug host politely (WM_CLOSE to its deck window, so it ends its USB/remote side), else forced.
function Stop-Host {
    if (-not $hostProcess -or $hostProcess.HasExited) { return }
    if (-not ('EmberDeckAppTestWindows' -as [type])) {
        Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class EmberDeckAppTestWindows {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  public static int Close(uint pid) {
    int sent = 0;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p != pid) return true;
      var c = new StringBuilder(128); GetClassName(h, c, 128);
      if (c.ToString().StartsWith("HwndWrapper[EmberDeck;")) { PostMessage(h, 0x0010, IntPtr.Zero, IntPtr.Zero); sent++; }
      return true; }, IntPtr.Zero);
    return sent; }
}
'@
    }
    [void][EmberDeckAppTestWindows]::Close([uint32]$hostProcess.Id)
    if (-not $hostProcess.WaitForExit(10000)) { Stop-Process -Id $hostProcess.Id -Force; Say 'Debug-Host nach 10 s beendet (erzwungen)' } else { Say 'Debug-Host geschlossen' }
}

# True when the app's window has FLAG_KEEP_SCREEN_ON (dumpsys window).
function Keep-ScreenOn {
    $window = Adb @('shell', 'dumpsys', 'window', 'windows') -Quiet
    $block = [regex]::Match($window, "(?s)Window #\d+ Window\{[^}]*$([regex]::Escape($AndroidPackage))/[^}]*\}.*?(?=Window #\d+ Window\{|\z)").Value
    return [bool]($block -match 'fl=[^\r\n]*KEEP_SCREEN_ON')
}

# The app window's own screen brightness (dumpsys window: "sbrt=0.15"), $null when the window leaves it to the system.
function Window-Brightness {
    $window = Adb @('shell', 'dumpsys', 'window', 'windows') -Quiet
    $block = [regex]::Match($window, "(?s)Window #\d+ Window\{[^}]*$([regex]::Escape($AndroidPackage))/[^}]*\}.*?(?=Window #\d+ Window\{|\z)").Value
    $m = [regex]::Match($block, '(?:sbrt|screenBrightness|brightness)=(-?[0-9.]+)')
    if ($m.Success) { return [double]::Parse($m.Groups[1].Value, [Globalization.CultureInfo]::InvariantCulture) }
    return $null
}

function Back { Adb @('shell', 'input', 'keyevent', 'KEYCODE_BACK') -Quiet | Out-Null }

function Wait-Dashboard([int]$seconds) { Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' -and $s.keyForPage } $seconds '127.0.0.1' }

# A widget the device may not see (its "not shared" placeholder, a button) and whether its explanation (a Dialog) is open.
$placeholderExpression = @'
(() => {
  const sheet = !!document.querySelector(".remote-placeholder-sheet");
  const box = [...document.querySelectorAll(".remote-placeholder")].find((b) => {
    const r = b.getBoundingClientRect();
    if (r.width < 24 || r.height < 24 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && hit.closest(".remote-placeholder") === b;
  });
  const r = box ? box.getBoundingClientRect() : null;
  return { sheet, dpr: devicePixelRatio, x: r ? r.left + r.width / 2 : null, y: r ? r.top + r.height / 2 : null };
})()
'@
function Wait-Sheet([bool]$open, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) {
        try { $p = Page $placeholderExpression '127.0.0.1' } catch { $p = $null }
        if ($p -and [bool]$p.sheet -eq $open) { return $p }
        Start-Sleep -Milliseconds 500
    }
    return $null
}

# INT2 (Android back): what is open on top of the page closes first (the explanation of a hidden widget, opened with a
# real tap); a page that takes every press (a broken or foreign page) never keeps the app open - after three presses
# without a touch it is passed by, so the fifth press closes; with nothing open one press is only the hint, two quick ones
# close the app. Ends with the app reopened from Recents on the dashboard with its key.
function Check-Back {
    try { $p = Page $placeholderExpression '127.0.0.1' } catch { $p = $null }
    if ($p -and $p.x) {
        Adb @('shell', 'input', 'tap', "$([int]($p.x * $p.dpr))", "$([int]($p.y * $p.dpr))") -Quiet | Out-Null
        $opened = Wait-Sheet $true 6
        Check 'Zurück: ein Tipp auf ein ausgeblendetes Widget öffnet seine Erklärung' ([bool]$opened)
        if ($opened) {
            Shot 'back-sheet'
            Back
            $closed = Wait-Sheet $false 5
            Start-Sleep -Seconds 1
            $front = App-InFront
            Check 'Zurück schließt das oberste Blatt, die App bleibt offen' ([bool]$closed -and $front) "Blatt zu $([bool]$closed), App vorn $front"
        }
    } else { Check 'Zurück: ein Tipp auf ein ausgeblendetes Widget öffnet seine Erklärung' $false 'kein sichtbares ausgeblendetes Widget' }
    Page 'window.addEventListener("emberdeck-back", (e) => e.preventDefault()); true' '127.0.0.1' | Out-Null
    $presses = 0
    while ($presses -lt 8 -and (App-InFront)) { Back; $presses++; Start-Sleep -Milliseconds 1200 }
    $gone = -not (App-InFront)
    # Three taken presses without a touch (the sheet's own close counts as one), then the hint, then close: 4 or 5 presses.
    # Fewer would mean the page was never asked (the hint at once).
    Check 'Eine Seite, die jedes Zurück nimmt, hält die App nicht fest (zu nach 3 genommenen Drücken + Hinweis, ohne Berührung)' ($gone -and $presses -ge 3 -and $presses -le 5) "$presses Drücke, App zu $gone"
    Open-FromRecents
    $state = Wait-Dashboard 45
    Back
    Start-Sleep -Seconds 3
    $stays = App-InFront
    Back
    Start-Sleep -Milliseconds 500
    Back
    Start-Sleep -Seconds 2
    $closed = -not (App-InFront)
    Check 'Nichts offen: ein Druck nur Hinweis, zwei schnelle Drücke schließen die App' ([bool]$state -and $stays -and $closed) "Dashboard vorher $([bool]$state), nach einem Druck offen $stays, nach zwei schnellen zu $closed"
    Open-FromRecents
    $state = Wait-Dashboard 45
    Check 'Zurück: aus den Letzten Apps wieder geöffnet, Dashboard mit Schlüssel' ([bool]$state)
}

# Review RA I-1: without a key the app uses the cable only for EmberDeck's own pairing launch. Fresh app data (pm clear:
# no profile, no key), a program on the phone's localhost at the port of the Wi-Fi address typed on the set-up screen:
# the app loads the Wi-Fi page (pairing by the short code), and the program gets no request at all - not while the app
# connects, not in its later 5-second checks - and plants nothing.
function Check-KeylessSquatter {
    $lanPort = Free-Port ($SquatPort + 7)
    Start-Helper @('proxy', '--listen', "$lanPort", '--target', "$RemotePort") | Out-Null
    $squat = Start-Squatter 'wrong' ($SquatPort + 8) 'save'
    Adb @('reverse', '--remove-all') | Out-Null
    Adb @('reverse', "tcp:$lanPort", "tcp:$($squat.port)") | Out-Null
    Adb @('shell', 'pm', 'clear', $AndroidPackage) | Out-Null
    Adb @('logcat', '-c') -Quiet | Out-Null
    Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.MainActivity") | Out-Null
    $setup = Wait-ScreenText @('Wi-Fi address of the PC', 'WLAN-Adresse vom PC') 20
    $on = Keep-ScreenOn
    Check 'Ohne Schlüssel und Profil: Einrichtungsbildschirm, das Display darf ausgehen (kein KEEP_SCREEN_ON)' ($setup -and -not $on) "Einrichtung $setup, KEEP_SCREEN_ON $on"
    $field = [regex]::Match((Screen-Text), 'class="android\.widget\.EditText"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"')
    if ($field.Success) {
        Adb @('shell', 'input', 'tap', "$([int](([int]$field.Groups[1].Value + [int]$field.Groups[3].Value) / 2))", "$([int](([int]$field.Groups[2].Value + [int]$field.Groups[4].Value) / 2))") -Quiet | Out-Null
        Start-Sleep -Seconds 1
        Adb @('shell', 'input', 'text', "${WifiHost}:$lanPort") -Quiet | Out-Null
        Start-Sleep -Seconds 1
        # The soft keyboard may cover the button: back closes the keyboard only.
        if ((Adb @('shell', 'dumpsys', 'input_method') -Quiet) -match 'mInputShown=true') { Back; Start-Sleep -Seconds 1 }
        $button = [regex]::Match((Screen-Text), 'text="(Connect|Verbinden)"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"')
        if ($button.Success) { Adb @('shell', 'input', 'tap', "$([int](([int]$button.Groups[2].Value + [int]$button.Groups[4].Value) / 2))", "$([int](([int]$button.Groups[3].Value + [int]$button.Groups[5].Value) / 2))") -Quiet | Out-Null }
    }
    $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$lanPort" -and ($s.pair -or $s.dashboard) } 40 $WifiHost
    Check 'Ohne Schlüssel, WLAN-Adresse getippt: WLAN-Seite mit der Kopplung per Kurzcode' ([bool]($state -and $state.pair -and $state.info.via -eq 'wifi')) $(if ($state) { "origin $($state.origin), Kopplung $($state.pair), via $($state.info.via)" } elseif (-not $field.Success) { 'kein Eingabefeld' } else { 'keine WLAN-Seite' })
    if ($state) { Shot 'keyless-wifi' }
    # Two of the app's 5-second checks later: still nothing for the program on the cable's port.
    Start-Sleep -Seconds 12
    $requests = @(Squatter-Requests $squat)
    $cableTried = [bool]((App-Trace) -match 'cable=true')
    $planted = Planted-Key
    Check 'Ohne Schlüssel: das Programm am Kabel-Port bekam keine Anfrage (kein HEAD, kein Nachweis, keine Seite), nichts gepflanzt' ($requests.Count -eq 0 -and -not $cableTried -and -not $planted) "$($requests.Count) Anfragen$(if ($requests.Count) { ': ' + ((@($requests | ForEach-Object { "$($_.method) $($_.path)" }) | Select-Object -Unique) -join ', ') }), Kabel gewählt $cableTried, gepflanzt $planted"
    Stop-Squatter $squat
}

# The Debug host's remote.pair.start, sent to the app's entrance as EmberDeck does (no Wi-Fi address); the address.
function Start-PairingLaunch {
    $url = [string](Host-Call 'remote.pair.start').pairing.url
    if ($url -notmatch '^http://127\.0\.0\.1:\d+/#pair=[A-Za-z0-9_-]+$') { throw 'remote.pair.start lieferte keine Kopplungsadresse' }
    Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$url'") | Out-Null
    return $url
}

function Get-Sha256([string]$text) { -join ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($text)) | ForEach-Object { $_.ToString('x2') }) }

# Once more devices than $known are paired: none keeps data areas (no live data of this PC in a picture or log).
function Cut-NewDevices([int]$known) {
    $all = @(Devices)
    if ($all.Count -gt $known) { foreach ($d in $all) { Host-Call 'remote.device.set' (ConvertTo-Json -Compress @{ id = $d.id; scopes = @() }) | Out-Null } }
}

# Review RA I-3: no service worker can register in the app. Without a key EmberDeck's pairing launch loads the cable
# without a proof for a while (T32 rest 7), so a program on the port serves that page: its registration of a worker for
# the whole origin must fail without the worker's script ever being fetched. Then the real PC's pairing launch right away:
# EmberDeck's page, never the foreign one over a connection the program kept open; then the dashboard, no registration,
# nothing controlled by a worker.
$swExpression = @'
(async () => ({ sw: window.__sw ?? null, squatter: !!document.querySelector("p.squatter"), worker: !!document.querySelector("p.worker"),
  regs: navigator.serviceWorker ? (await navigator.serviceWorker.getRegistrations()).length : -1,
  controlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller) }))()
'@
function Check-ServiceWorker {
    $squat = Start-Squatter 'sw' ($SquatPort + 9) 'load'
    Adb @('reverse', '--remove-all') | Out-Null
    Point-Cable $squat.port
    Adb @('shell', 'pm', 'clear', $AndroidPackage) | Out-Null
    Adb @('logcat', '-c') -Quiet | Out-Null
    # A pairing address of the right form that no PC made (the program on the port answers it).
    $fake = "http://localhost:$RemotePort/#pair=$((New-RandomSecret).Substring(0, 32))"
    Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$fake'") | Out-Null
    $sw = $null
    $until = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $until) {
        try { $sw = Page $swExpression '127.0.0.1' } catch { $sw = $null }
        if ($sw -and $sw.squatter -and $sw.sw -and $sw.sw -ne 'pending') { break }
        Start-Sleep -Seconds 1
    }
    $scripts = @(Squatter-Requests $squat | Where-Object { $_.path -like '*-sw.js' }).Count
    Check 'Service Worker: die Anmeldung einer fremden Seite am Kabel scheitert, ihr Skript wird nie abgerufen' ([bool]($sw -and $sw.squatter -and "$($sw.sw)" -like 'refused*' -and $sw.regs -eq 0 -and $scripts -eq 0)) $(if ($sw -and $sw.squatter) { "Anmeldung: $($sw.sw); Anmeldungen $($sw.regs), Skriptabrufe $scripts" } else { "keine fremde Seite geladen (Skriptabrufe $scripts)" })
    # The real PC has the port again and sends its pairing launch at once (the program's connections are still open: it
    # keeps them 5 s, node's default).
    $state = Check-PairAfterForeignPage $squat 'Kopplungsstart gleich nach einer fremden Kopplungsseite'
    try { $real = Page $swExpression '127.0.0.1' } catch { $real = $null }
    Check 'Service Worker: danach echter Kopplungsstart, EmberDecks Dashboard, kein Worker angemeldet oder am Werk' ([bool]($state -and $real -and -not $real.squatter -and -not $real.worker -and $real.regs -eq 0 -and -not $real.controlled)) $(if ($real) { "Dashboard $([bool]$state), Anmeldungen $($real.regs), gesteuert $($real.controlled), Worker-Seite $($real.worker)" } else { 'keine Seite' })
    Stop-Squatter $squat
    Save-Trace 'service-worker'
}

# F1 (CHKB): the real PC has the cable's port again - without a gap, the rule only points back - and sends its pairing
# launch at once, while the program that served a pairing page keeps its connections open. The app used the cable in this
# process, so it restarts first (new pid) and the launch goes across in the prefs: EmberDeck's pairing page loads on a
# fresh network stack - never the foreign page over a kept connection, which would hold the real pairing code
# (location.hash; compared by SHA-256, the code never leaves the page). Then the pairing ends on the dashboard.
function Check-PairAfterForeignPage($squat, [string]$label) {
    $before = @(Squatter-Requests $squat | Where-Object { $_.method -eq 'GET' -and $_.path -eq '/' }).Count
    $paired = @(Devices).Count
    $pidBefore = App-Pid
    Set-Cable
    $realUrl = Start-PairingLaunch
    $codeHash = Get-Sha256 ('#pair=' + ($realUrl -split '#pair=')[1])
    $leakExpression = '(async () => ({ squatter: !!document.querySelector("p.squatter"), ours: !!document.querySelector(".remote-pair, .remote-hold"), hash: [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(location.hash)))].map((b) => b.toString(16).padStart(2, "0")).join("") }))()'
    $own = $false
    $leak = $false
    $until = (Get-Date).AddSeconds(20)
    while ((Get-Date) -lt $until -and -not $own) {
        try { $s = Page $leakExpression '127.0.0.1' } catch { $s = $null }
        if ($s -and $s.ours) { $own = $true }
        elseif ($s -and $s.squatter -and $s.hash -eq $codeHash) { $leak = $true }
        Cut-NewDevices $paired
        Start-Sleep -Seconds 1
    }
    $served = @(Squatter-Requests $squat | Where-Object { $_.method -eq 'GET' -and $_.path -eq '/' }).Count - $before
    Check "${label}: EmberDecks Seite, nie die fremde über eine offen gehaltene Verbindung" ($own -and -not $leak -and $served -eq 0) "EmberDecks Seite $own, fremde Seite mit dem echten Kopplungscode $leak, Seitenabrufe beim fremden Dienst nach dem Wechsel $served"
    $trace = App-Trace
    $pidAfter = App-Pid
    $restarted = [bool]($trace -match 'pairing launch after cable use in this process: restart first' -and $trace -match 'pairing launch carried across the restart')
    Check "${label}: die App startet ihren Prozess vorher neu, der Kopplungsstart geht über die Prefs mit" ($restarted -and $pidAfter -and $pidAfter -ne $pidBefore) "Neustart in der Spur $restarted, PID $pidBefore -> $pidAfter"
    if (-not $own) {
        # The program's connections may have idled out by now: the PC's launch once more, for the checks after it.
        Start-Sleep -Seconds 7
        Start-PairingLaunch | Out-Null
    }
    $until = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $until -and @(Devices).Count -le $paired) { Start-Sleep -Seconds 1 }
    Cut-NewDevices $paired
    $state = Wait-Dashboard 60
    Cut-NewDevices $paired
    return $state
}

# F1 with a program that keeps every connection open for 10 minutes (squatter --mode keep): no wait lets them idle out,
# so only the restart keeps EmberDeck's pairing page away from them. -CachedRoot (review FX3 I-1): it also sends its page
# "/" to be kept for a year, so only emptying the HTTP cache in the new process (the gap the restart marks) keeps the
# real pairing launch from getting that page out of the cache.
function Check-PairAfterKeepSquatter([switch]$CachedRoot) {
    $squat = if ($CachedRoot) { Start-Squatter 'keep' ($SquatPort + 11) 'load' @('--cache-root', '1') } else { Start-Squatter 'keep' ($SquatPort + 10) 'load' }
    $label = if ($CachedRoot) { 'Kopplungsstart nach einer fremden Kopplungsseite, die sich ein Jahr cachen lässt' } else { 'Kopplungsstart nach einer fremden Kopplungsseite, die ihre Verbindungen hält' }
    Adb @('reverse', '--remove-all') | Out-Null
    Point-Cable $squat.port
    Adb @('shell', 'pm', 'clear', $AndroidPackage) | Out-Null
    Adb @('logcat', '-c') -Quiet | Out-Null
    # A pairing address of the right form that no PC made (the program on the port answers it).
    $fake = "http://127.0.0.1:$RemotePort/#pair=$((New-RandomSecret).Substring(0, 32))"
    Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$fake'") | Out-Null
    $foreign = $false
    $until = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $until -and -not $foreign) {
        try { $foreign = [bool](Page '(() => !!document.querySelector("p.squatter"))()' '127.0.0.1') } catch { $foreign = $false }
        if (-not $foreign) { Start-Sleep -Seconds 1 }
    }
    Check "Fremde Kopplungsseite geladen, ohne Schlüssel ($label)" $foreign
    $state = Check-PairAfterForeignPage $squat $label
    Check "${label}: danach echter Kopplungsstart, Dashboard mit eigenem Schlüssel" ([bool]$state)
    if ($CachedRoot) {
        $purged = [bool]((App-Trace) -match 'cable cache and storage cleared \(first cable load after the gap\)')
        Check "${label}: der neue Prozess leert vor dem ersten Kabel-Laden HTTP-Cache und Speicher" $purged
    }
    Stop-Squatter $squat
    Save-Trace $(if ($CachedRoot) { 'pair-after-cached-root' } else { 'pair-after-keep' })
}

# Review RA I-2 / FRA-M4: the reconnect screen keeps the display on only for three minutes after it first appeared, then
# the phone's own screen timeout applies (the app's trace says so); the set-up screen never keeps it on (Check-KeylessSquatter).
function Check-DisplaySleeps {
    Adb @('logcat', '-c') -Quiet | Out-Null
    Adb @('reverse', '--remove-all') | Out-Null
    $shown = Wait-ScreenText @('E-APP-UNREACHABLE') 40
    $at = Get-Date
    $on = Keep-ScreenOn
    Check 'PC weg: der Wiederverbinden-Bildschirm hält das Display zunächst an' ($shown -and $on) "Bildschirm $shown, KEEP_SCREEN_ON $on"
    if (-not $shown) { return }
    $released = $null
    while (-not $released -and (Get-Date) -lt $at.AddSeconds(240)) {
        Start-Sleep -Seconds 10
        if (-not (Keep-ScreenOn)) { $released = [int]((Get-Date) - $at).TotalSeconds }
    }
    $traced = [bool]((App-Trace) -match 'own screen: the display may go off')
    Check 'PC weg: nach drei Minuten darf das Display ausgehen (kein KEEP_SCREEN_ON mehr, Spur der App)' ([bool]($released -and $released -ge 165 -and $traced)) $(if ($released) { "nach $released s, Spur $traced" } else { "nach 240 s noch an, Spur $traced" })
}

try {
    $env:ANDROID_SDK_ROOT = $sdkRoot
    $env:ANDROID_AVD_HOME = $avdHome
    $online = @((Invoke-Tool $adbExe @('devices') -Quiet) | Where-Object { $_ -match '^(emulator-\d+)\s+device$' } | ForEach-Object { $Matches[1] })
    if ($online.Count) { $serial = $online[0]; Say "Emulator läuft schon: $serial" }
    else {
        $emuArgs = @('-avd', $Avd, '-no-boot-anim', '-no-audio', '-no-snapshot-save', '-netdelay', 'none', '-netspeed', 'full')
        if ($NoWindow) { $emuArgs += '-no-window' }
        Start-Process -FilePath $emulatorExe -ArgumentList $emuArgs -WindowStyle Hidden | Out-Null
        $startedEmulator = $true
        Say "Emulator $Avd startet"
        $until = (Get-Date).AddMinutes(4)
        while (-not $serial) {
            if ((Get-Date) -gt $until) { throw 'Emulator erschien nicht in adb devices' }
            Start-Sleep -Seconds 3
            $serial = @((Invoke-Tool $adbExe @('devices') -Quiet) | Where-Object { $_ -match '^(emulator-\d+)\s+device$' } | ForEach-Object { $Matches[1] }) | Select-Object -First 1
        }
    }
    $until = (Get-Date).AddMinutes(6)
    while ((Adb @('shell', 'getprop', 'sys.boot_completed') -Quiet).Trim() -ne '1') {
        if ((Get-Date) -gt $until) { throw 'Emulator bootete nicht in 6 Minuten' }
        Start-Sleep -Seconds 3
    }
    Adb @('shell', 'input', 'keyevent', 'KEYCODE_WAKEUP') -Quiet | Out-Null
    Adb @('shell', 'wm', 'dismiss-keyguard') -Quiet | Out-Null
    # Android's one-time "Viewing full screen" hint would cover the first screenshot.
    Adb @('shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed') -Quiet | Out-Null
    Adb @('shell', 'settings', 'put', 'system', 'accelerometer_rotation', '0') -Quiet | Out-Null
    Adb @('shell', 'settings', 'put', 'system', 'user_rotation', '0') -Quiet | Out-Null
    Say "Android $((Adb @('shell', 'getprop', 'ro.build.version.release')).Trim()) auf $serial"

    # ---------- 2. app ----------
    if ($UseHostCommands) { $Apk = $shippedApk }
    if (-not $Apk) {
        $Apk = Join-Path $run 'EmberDeck-debug.apk'
        & (Join-Path $PSScriptRoot 'Build-Apk.ps1') -Debug -Out $Apk -Sdk $Sdk
    }
    Adb @('uninstall', $AndroidPackage) -Quiet | Out-Null
    Adb @('uninstall', $probePackage) -Quiet | Out-Null
    Adb @('logcat', '-c') -Quiet | Out-Null
    if (-not $UseHostCommands) {
        Adb @('install', '-r', $Apk) | Out-Null
        Check 'App installiert (adb install)' $true
        # ---------- 3. set-up screen ----------
        Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.MainActivity") | Out-Null
        Check 'Einrichtungsbildschirm ohne PC' (Wait-ScreenText @('Wi-Fi address of the PC', 'WLAN-Adresse vom PC') 20)
        # Review RA I-2: the app's own screens never hold the display for good; the set-up screen not at all.
        Check 'Einrichtungsbildschirm: das Display darf ausgehen (kein KEEP_SCREEN_ON)' (-not (Keep-ScreenOn))
        Shot 'setup'
    }

    # ---------- 4. Debug host and the cable ----------
    $hostArgs = @("--inspect-ui=$HostPort", "`"--data-dir=$dataDir`"", '--no-agents')
    if ($UseHostCommands) {
        # The real USB mode (no loopback test): its remote.json, written before the first start. The LAN listener stays
        # off by itself (no firewall rule for the Debug program); ANDROID_SDK_ROOT (set above) leads its adb lookup to the
        # SDK's adb, the one whose server already runs.
        New-Item -ItemType Directory -Force $dataDir | Out-Null
        $remoteJson = ConvertTo-Json -Compress @{ usage = 'both'; enabled = $true; port = $RemotePort; startHidden = $false; usbEnabled = $true; grantsVersion = 2; appAutoUpdate = $true }
        [IO.File]::WriteAllText((Join-Path $dataDir 'remote.json'), $remoteJson, (New-Object Text.UTF8Encoding($false)))
    } else { $hostArgs += "--remote-loopback-test=$RemotePort" }
    $hostProcess = Start-Process -FilePath $HostExe -ArgumentList $hostArgs -PassThru
    Say "Debug-Host gestartet (PID $($hostProcess.Id), eigener Datenordner)"
    $until = (Get-Date).AddSeconds(90)
    $init = $null
    while (-not $init) {
        try { $candidate = Host-Call 'init'; if ($candidate.profile) { $init = $candidate } } catch { }
        if (-not $init) { if ((Get-Date) -gt $until) { throw 'Debug-Host antwortet nicht über --inspect-ui' }; Start-Sleep -Seconds 2 }
    }
    if (-not $init.app.isolated) { throw 'Abbruch: der Host läuft nicht mit eigenem Datenordner.' }
    # "init" is answered before the server for phones runs (its first start reads and compresses the phone page), and until
    # then "remote.pair.start" is refused: wait for the server, as a person waits for it in the settings.
    $until = (Get-Date).AddSeconds(30)
    while ($true) {
        $server = try { Host-Call 'remote.status' } catch { $null }
        if ($server -and ($server.listening -or $server.usb.listening)) { break }
        if ((Get-Date) -gt $until) { throw "Der Server für Handys und Tablets läuft nach 30 s nicht ($($server.reason) $($server.usb.reason))" }
        Start-Sleep -Milliseconds 500
    }
    if ($UseHostCommands) {
        # The host's own rule is the cable (AdbBridge); the bench sets none.
        $cable = @('reverse', "tcp:$RemotePort", "tcp:$RemotePort")
        $usb = Wait-UsbDevice { param($d) $d.state -eq 'device' -and $d.reversed -and $d.app -and $d.app.state } 60
        $status = Host-Call 'remote.status'
        Check 'USB-Modus des Hosts: Emulator am Kabel, eigene adb-reverse-Regel, App-Zustand gelesen' ([bool]($usb -and $usb.reversed -and $usb.app.state)) "adb $($status.usb.adb) ($($status.usb.source)), Gerät $(if ($usb) { "$($usb.state), Regel $($usb.reversed), App $($usb.app.state), mitgeliefert $($usb.app.shipped)" } else { 'nicht gelistet' })"
        $proofStatus = Get-HostProofStatus
        Say "Host auf einen fremden Kabel-Nachweis: HTTP $proofStatus. Der Kabel-Nachweis kommt vom Host selbst (Regel des Hosts, kein Durchreicher)"
    } else {
        $proofStatus = Get-HostProofStatus
        $ProofPort = Free-Port $ProofPort
        $proxyArgs = @('proof-proxy', '--listen', "$ProofPort", '--target', "$RemotePort", '--log', "`"$proofLog`"")
        if ($FakeProof) { $proxyArgs += @('--fake', '1', '--key-file', "`"$keyFile`"") }
        Start-Helper $proxyArgs | Out-Null
        Say "Host auf einen fremden Kabel-Nachweis: HTTP $proofStatus. $(if ($FakeProof) { '-FakeProof: der Durchreicher beantwortet den Kabel-Nachweis mit dem Testschlüssel dieses Laufs' } else { 'Der Kabel-Nachweis kommt vom Host selbst' })"
        $cable = @('reverse', "tcp:$RemotePort", "tcp:$ProofPort")
        Set-Cable
    }
    if ($Wifi) { $WifiPort = Free-Port $WifiPort }
    $proxyLan = "http://${WifiHost}:$WifiPort/"
    if ($Wifi) {
        Start-Helper @('proxy', '--listen', "$WifiPort", '--target', "$RemotePort") | Out-Null
        Say "WLAN-Ersatz: Proxy 127.0.0.1:$WifiPort (im Emulator $proxyLan)"
    }

    # ---------- 5. open through the entrance and pair ----------
    if ($UseHostCommands) {
        # The host's own way (L2), as the USB assistant does it: "App installieren", then "Öffnen und koppeln" (the host
        # opens its own pairing window with the cable secret and starts .OpenFromPc itself).
        $install = Host-Call 'remote.app.install' (ConvertTo-Json -Compress @{ serial = $serial })
        Check 'remote.app.install' ([bool]$install.ok) "$($install.code)"
        $usb = Wait-UsbDevice { param($d) $d.app -and $d.app.state -eq 'current' } 30
        Check 'App-Zustand nach der Installation: aktuell, Version aus dumpsys' ([bool]($usb -and $usb.app.state -eq 'current' -and $usb.app.installed -eq $usb.app.shipped)) $(if ($usb) { "Zustand $($usb.app.state), installiert $($usb.app.installed) ($($usb.app.installedName)), mitgeliefert $($usb.app.shipped) ($($usb.app.shippedName))" } else { 'nicht gelistet' })
        $confirm = Start-PairConfirm
        $open = Host-Call 'remote.app.open' (ConvertTo-Json -Compress @{ serial = $serial })
        Check 'remote.app.open' ([bool]$open.ok) "$($open.code)"
        if (-not $confirm.process.WaitForExit(95000)) { Stop-Process -Id $confirm.process.Id -Force }
        $clicked = if (Test-Path -LiteralPath $confirm.result) { [IO.File]::ReadAllText($confirm.result) } else { 'kein Ergebnis' }
        Check 'Kopplungsfenster des Hosts („Gerät koppeln?“) erschien und wurde mit „Erlauben“ bestätigt' ($clicked -eq 'clicked') $clicked
    } else {
        $pairing = Host-Call 'remote.pair.start'
        $pairUrl = [string]$pairing.pairing.url
        if ($pairUrl -notmatch '^http://127\.0\.0\.1:\d+/#pair=[A-Za-z0-9_-]+$') { throw 'remote.pair.start lieferte keine Kopplungsadresse' }
        # As EmberDeck starts it (string extras url and lan), and as the first intent of a new task (the set-up screen's
        # task is removed first): Recents replays exactly this intent later (step 8).
        foreach ($task in [regex]::Matches((Adb @('shell', 'am', 'stack', 'list') -Quiet), "taskId=(\d+): $([regex]::Escape($AndroidPackage))/")) {
            Adb @('shell', 'am', 'stack', 'remove', $task.Groups[1].Value) -Quiet | Out-Null
        }
        $intent = @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$pairUrl'")
        if ($Wifi) { $intent += @('--es', 'lan', "'$proxyLan'") }
        $started = Adb $intent
        Check 'Eingang .OpenFromPc aus der adb-Shell' ($started -match 'Status: ok' -and $started -notmatch 'Error|Permission Denial') ''
    }
    $until = (Get-Date).AddSeconds(60)
    $paired = @()
    while ((Get-Date) -lt $until) { $paired = @(Devices); if ($paired.Count -ge 1 -and ($paired | Where-Object connected)) { break }; Start-Sleep -Seconds 2 }
    Check 'Gekoppelt und verbunden (ein Gerät)' ($paired.Count -eq 1 -and [bool]($paired | Where-Object connected)) "$($paired.Count) Gerät(e)"
    # The widgets of the device's layout with the rights of the pairing, before the data areas are cut: only kinds and
    # placeholder states are read (never a value; no picture is taken now). A placeholder "pc-only" must not exist any more
    # (every kind can be shared with the right), at least one widget runs live.
    $widgetExpression = @'
(() => {
  const cards = [...document.querySelectorAll("[data-widget-kind]")];
  const placeholders = {};
  for (const card of cards) { const p = card.querySelector(".remote-placeholder"); const k = p ? (p.getAttribute("data-kind") || "?") : "live"; placeholders[k] = (placeholders[k] || 0) + 1; }
  return { total: cards.length, kinds: [...new Set(cards.map((c) => c.getAttribute("data-widget-kind")))].sort(), placeholders };
})()
'@
    $widgets = $null
    $until = (Get-Date).AddSeconds(30)
    while ((Get-Date) -lt $until) {
        try { $widgets = Page $widgetExpression '127.0.0.1' } catch { $widgets = $null }
        if ($widgets -and $widgets.total -gt 0) { break }
        Start-Sleep -Seconds 2
    }
    $live = if ($widgets) { [int]$widgets.placeholders.live } else { 0 }
    $pcOnly = if ($widgets) { [int]$widgets.placeholders.'pc-only' } else { 0 }
    Check 'Widgets des Gerätelayouts: mindestens eines live, keines „pc-only“' ([bool]($widgets -and $live -ge 1 -and $pcOnly -eq 0)) $(if ($widgets) { "$($widgets.total) Widgets ($(@($widgets.kinds) -join ', ')); Zustände: $((@($widgets.placeholders.PSObject.Properties | ForEach-Object { "$($_.Name) $($_.Value)" })) -join ', ')" } else { 'keine Widgets' })
    # The Debug host shows this PC's live data (media, hardware). The test device gets no data areas, so no picture or
    # log of this run holds any: the dashboard shows the clock and its "not shared" placeholders.
    if ($paired.Count -ge 1) { Host-Call 'remote.device.set' (ConvertTo-Json -Compress @{ id = $paired[0].id; scopes = @() }) | Out-Null }

    # ---------- 6. dashboard, full screen, keep awake, orientation, key in the app ----------
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.elements -gt 5 } 45 '127.0.0.1'
    Check 'Dashboard sichtbar (127.0.0.1)' ([bool]($state -and $state.dashboard)) $(if ($state) { "origin $($state.origin), link $($state.link), pair $($state.pair), $($state.elements) Elemente" } else { 'keine Seite' })
    if ($state) {
        Check 'Vollbild: innerHeight = Bildschirmhöhe' ([Math]::Abs($state.innerHeight - $state.screenHeight) -le 1) "innerHeight $($state.innerHeight), screen $($state.screenHeight)"
        Check 'Brücke info(): via cable, api, version' ($state.info -and $state.info.via -eq 'cable' -and $state.info.api -ge 1 -and $state.info.version) $(if ($state.info) { "api $($state.info.api), $($state.info.version), WebView $($state.info.webview)" })
    }
    Shot 'dashboard'
    Check 'KEEP_SCREEN_ON gesetzt' (Keep-ScreenOn)
    # The page decides while it is shown (KeepAwakeHelp.tsx: three minutes after the PC is gone it lets the display go).
    try {
        Page 'window.EmberDeckApp.setKeepAwake(false); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 1
        $free = -not (Keep-ScreenOn)
        Page 'window.EmberDeckApp.setKeepAwake(true); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 1
        $back = Keep-ScreenOn
        Check 'Die Seite gibt das Display frei und nimmt es wieder (setKeepAwake)' ($free -and $back) "frei $free, wieder an $back"
    } catch { Check 'Die Seite gibt das Display frei und nimmt es wieder (setKeepAwake)' $false $_.Exception.Message }
    # H-I1 (ruling R44): the cable's listener on the phone is its own 127.0.0.1 only - never every address ([::], *,
    # 0.0.0.0), where devices in the phone's Wi-Fi would reach it - and the app loads the cable as the address 127.0.0.1,
    # never by the name localhost (the WebView would resolve that itself, ::1 first, which the rule leaves free).
    Check-CableListener 'Kabel-Port am Handy nur auf 127.0.0.1 (nicht auf allen Adressen, nicht aus dem WLAN des Handys)'
    Check 'App lädt das Kabel als 127.0.0.1' ((App-Trace) -match 'load http://127\.0\.0\.1:\d+/') ''
    try {
        Page 'window.EmberDeckApp.setOrientation("landscape"); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 3
        $rotation = [regex]::Match((Adb @('shell', 'dumpsys', 'window', 'displays') -Quiet), 'mCurrentRotation=(ROTATION_\d+)').Groups[1].Value
        Check 'Querformat über setOrientation' ($rotation -in 'ROTATION_90', 'ROTATION_270') $rotation
        Check 'Querformat: das Display bleibt an' (Keep-ScreenOn)
        # The page lays itself out for the new size before the picture.
        Start-Sleep -Seconds 2
        Shot 'dashboard-landscape'
        Page 'window.EmberDeckApp.setOrientation("auto"); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 3
        Check 'Nach dem Zurückdrehen: das Display bleibt an' (Keep-ScreenOn)
    } catch { Check 'Querformat über setOrientation' $false $_.Exception.Message }
    # 0.31.1 (H1): the page's night dimming is a ceiling; the phone's own brightness slider ends it at once.
    $systemBrightness = (Adb @('shell', 'settings', 'get', 'system', 'screen_brightness') -Quiet).Trim()
    try {
        Adb @('shell', 'settings', 'put', 'system', 'screen_brightness', '150') -Quiet | Out-Null
        Page 'window.EmberDeckApp.setBrightness(0.15); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 2
        $dimmed = Window-Brightness
        Check 'Nachtabdunkelung: Fenster bei 0,15 (Obergrenze unter der Systemhelligkeit 150/255)' ($null -ne $dimmed -and [Math]::Abs($dimmed - 0.15) -lt 0.01) "Fenster $dimmed"
        Shot 'brightness-dimmed'
        Adb @('shell', 'settings', 'put', 'system', 'screen_brightness', '230') -Quiet | Out-Null
        Start-Sleep -Seconds 3
        $after = Window-Brightness
        Check 'Handy-Regler bewegt: die Abdunkelung endet, die Helligkeit des Handys gilt (kein Fenster-Wert)' ($null -eq $after -or $after -lt 0) "Fenster $after"
        Adb @('shell', 'settings', 'put', 'system', 'screen_brightness', '20') -Quiet | Out-Null
        Page 'window.EmberDeckApp.setBrightness(0.15); true' '127.0.0.1' | Out-Null
        Start-Sleep -Seconds 2
        $dark = Window-Brightness
        Check 'Dunkleres Handy wird nicht aufgehellt (Obergrenze: min(0,15, System 20/255))' ($null -eq $dark -or $dark -lt 0.12) "Fenster $dark"
    } catch { Check 'Nachtabdunkelung und Handy-Regler' $false $_.Exception.Message }
    try { Page 'window.EmberDeckApp.setBrightness(-1); true' '127.0.0.1' | Out-Null } catch { }
    if ($systemBrightness -match '^\d+$') { Adb @('shell', 'settings', 'put', 'system', 'screen_brightness', $systemBrightness) -Quiet | Out-Null }
    # The pairing launch's page stores the key in the app itself (credentials.ts; never in the page's own storage since
    # integration B7, so only an old page leaves a copy there). Reading it back proves the cable with it, so with
    # -FakeProof the pass-through must know the key first (the real host knows it from the pairing itself).
    $own = Page '(() => localStorage.getItem("emberdeck.remote." + location.origin) || "")()' '127.0.0.1'
    if ($own) { [IO.File]::WriteAllText($keyFile, [string]$own, (New-Object Text.UTF8Encoding($false))) }
    $saved = Page @'
(() => {
  const bridge = window.EmberDeckApp;
  let key = bridge.loadKey();
  if (!/"key"/.test(key)) { const own = localStorage.getItem("emberdeck.remote." + location.origin); if (own && bridge.saveKey(own)) key = bridge.loadKey(); }
  return { saved: /"key"/.test(key), key };
})()
'@ '127.0.0.1'
    Check 'Schlüssel in der App gespeichert (Kopplungsstart)' ([bool]$saved.saved)
    if ($saved.saved) { [IO.File]::WriteAllText($keyFile, [string]$saved.key, (New-Object Text.UTF8Encoding($false))) }
    # Android replays the pairing launch (still the task's first intent here): ignored, the app proves the cable itself.
    Adb @('logcat', '-c') -Quiet | Out-Null
    Adb @('shell', 'input', 'keyevent', 'KEYCODE_BACK') -Quiet | Out-Null
    Adb @('shell', 'input', 'keyevent', 'KEYCODE_BACK') -Quiet | Out-Null
    Start-Sleep -Seconds 2
    $closed = -not (App-InFront)
    Open-FromRecents
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' -and $s.keyForPage } 45 '127.0.0.1'
    $trace = App-Trace
    Check 'Zweimal Zurück, aus den Letzten Apps (Kopplungsstart als erste Absicht): ignoriert, Dashboard nach eigenem Kabel-Nachweis' ($closed -and $trace -match 'launch replay ignored \(entrance\)' -and $trace -notmatch 'launch accepted' -and [bool]$state) "geschlossen $closed, Dashboard mit Schlüssel $([bool]$state)"

    # ---------- 7. cable out and back ----------
    if ($UseHostCommands) {
        # The host's own cable: the USB mode off removes its rule (and nothing of anybody else's), on sets it again.
        Host-Call 'remote.usb' (ConvertTo-Json -Compress @{ enabled = $false }) | Out-Null
        Say 'Kabel getrennt (USB-Modus des Hosts aus)'
        $rules = Adb @('reverse', '--list') -Quiet
        Check 'USB-Modus aus: die Regel des Hosts ist weg' ($rules -notmatch "tcp:$RemotePort") ''
    } else {
        Adb @('reverse', '--remove-all') | Out-Null
        Say 'Kabel getrennt (adb reverse --remove-all)'
    }
    if ($Wifi) {
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 40 $WifiHost
        Check 'Kabel weg: WLAN-Weg' ([bool]($state -and $state.info -and $state.info.via -eq 'wifi')) $(if ($state) { "origin $($state.origin), via $($state.info.via)" } else { 'keine Seite' })
        # The Wi-Fi page reads the key from the app as well (integration B7; L1 request 1): it reaches the dashboard.
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" -and $s.dashboard -and $s.keyForPage } 40 $WifiHost
        Check 'Kabel weg: WLAN-Seite zeigt das Dashboard mit dem Schlüssel aus der App' ([bool]$state) $(if ($state) { "link $($state.link), $($state.elements) Elemente" } else { 'kein Dashboard' })
        Shot 'wifi'
    } else {
        Check 'Kabel weg: Wiederverbinden-Bildschirm mit E-APP-UNREACHABLE' (Wait-ScreenText @('E-APP-UNREACHABLE') 40)
        Shot 'reconnect'
    }
    if ($UseHostCommands) {
        Host-Call 'remote.usb' (ConvertTo-Json -Compress @{ enabled = $true }) | Out-Null
        # A fresh start of the USB mode may lose one adb call to its 15-second limit; the next round comes 3 s later.
        $usb = Wait-UsbDevice { param($d) $d.state -eq 'device' -and $d.reversed } 60
        Check 'USB-Modus wieder an: der Host setzt seine Regel erneut' ([bool]$usb)
        Say 'Kabel wieder verbunden (USB-Modus des Hosts an)'
    } else {
        Set-Cable
        Say 'Kabel wieder verbunden'
    }
    Check-CableListener 'Kabel zurück: Port am Handy wieder nur auf 127.0.0.1'
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' } 60 '127.0.0.1'
    Check 'Kabel zurück: Dashboard über 127.0.0.1 nach dem Kabel-Nachweis' ([bool]($state -and $state.dashboard -and $state.info.via -eq 'cable')) $(if ($state) { "origin $($state.origin), link $($state.link), via $($state.info.via)" } else { 'keine Seite' })
    Check 'Kabel zurück: die Seite bekommt den Schlüssel' ([bool]($state -and $state.keyForPage))
    $after = @(Devices)
    Check 'Dasselbe Gerät (keine zweite Kopplung)' ($after.Count -eq 1 -and $after[0].id -eq $paired[0].id) "$($after.Count) Gerät(e)"

    # ---------- 7b. Android back ----------
    Check-Back

    # Steps 8-10 move the cable's port themselves (adb reverse), which the host's own USB mode would set back.
    if ($UseHostCommands) { Say 'Schritte 8-10 (Übernahme des Kabel-Ports, fremde App, erneute Kopplung) nur ohne -UseHostCommands' }
    else {
        # ---------- 8. a program takes the cable's port over ----------
        Check-QuickTakeover
        Check-BusySquatter '429' ($SquatPort + 1) 'load'
        Check-BusySquatter 'stall' ($SquatPort + 2) 'save'
        Check-ResetSquatter
        Check-GapRestart
        $squatLog = Join-Path $run 'squatter.jsonl'
        $SquatPort = Free-Port $SquatPort
        $squatter = Start-Helper @('squatter', '--listen', "$SquatPort", '--log', "`"$squatLog`"")
        Point-Cable $SquatPort
        Say 'Kabel-Port zeigt jetzt auf einen fremden Dienst'
        if ($Wifi) {
            $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 45 $WifiHost
            Check 'Fremder Dienst am Kabel-Port: App nimmt das WLAN' ([bool]($state -and $state.info.via -eq 'wifi')) $(if ($state) { "origin $($state.origin)" } else { 'keine Seite' })
        } else {
            Check 'Fremder Dienst am Kabel-Port: E-APP-CABLE-PROOF statt Seite' (Wait-ScreenText @('E-APP-CABLE-PROOF') 45)
            Shot 'cable-proof'
        }
        $squatRequests = @(if (Test-Path -LiteralPath $squatLog) { Get-Content -LiteralPath $squatLog | ForEach-Object { $_ | ConvertFrom-Json } })
        Check 'Fremder Dienst bekam keinen Seitenabruf (nur Prüfungen)' (-not @($squatRequests | Where-Object method -eq 'GET').Count -and @($squatRequests | Where-Object path -eq '/api/app/proof').Count -ge 1) "$(@($squatRequests).Count) Anfragen: $((@($squatRequests | ForEach-Object { "$($_.method) $($_.path)" }) | Select-Object -Unique) -join ', ')"
        # Android replays the task's first intent from Recents (after the restarts of step 7/8 the restart's own start, before
        # them the pairing launch): no launch values count, the proof is never skipped.
        $noValues = { param($t) ($t -match 'launch replay ignored \(entrance\)|start without launch values') -and $t -notmatch 'launch accepted' }
        Adb @('logcat', '-c') -Quiet | Out-Null
        Adb @('shell', 'input', 'keyevent', 'KEYCODE_BACK') -Quiet | Out-Null
        Adb @('shell', 'input', 'keyevent', 'KEYCODE_BACK') -Quiet | Out-Null
        Start-Sleep -Seconds 2
        $closed = -not (App-InFront)
        Open-FromRecents
        Check 'Zweimal Zurück, aus den Letzten Apps: Startwerte nicht erneut' ($closed -and (App-InFront) -and (& $noValues (App-Trace))) "geschlossen $closed, wieder vorn $(App-InFront)"
        Check-Squatter 'Zweimal Zurück, aus den Letzten Apps: Kabel-Nachweis verlangt' $squatLog
        Adb @('logcat', '-c') -Quiet | Out-Null
        Adb @('shell', 'input', 'keyevent', 'KEYCODE_HOME') -Quiet | Out-Null
        Start-Sleep -Seconds 2
        Adb @('shell', 'am', 'kill', $AndroidPackage) -Quiet | Out-Null
        Start-Sleep -Seconds 2
        $killed = -not (Adb @('shell', 'pidof', $AndroidPackage) -Quiet).Trim()
        Open-FromRecents
        Check 'Prozess beendet (am kill), aus den Letzten Apps: Startwerte nicht erneut' ($killed -and (App-InFront) -and (& $noValues (App-Trace))) "Prozess beendet $killed, wieder vorn $(App-InFront)"
        Check-Squatter 'Prozess beendet, aus den Letzten Apps: Kabel-Nachweis verlangt' $squatLog
        Adb @('logcat', '-c') -Quiet | Out-Null
        # The very same launch again (same extras as step 5), once as Recents marks it and once plainly.
        $replay = @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$pairUrl'")
        if ($Wifi) { $replay += @('--es', 'lan', "'$proxyLan'") }
        Adb ($replay + '--activity-launched-from-history') | Out-Null
        Start-Sleep -Seconds 2
        $history = (App-Trace) -match 'launch replay ignored \(entrance\)'
        Adb $replay | Out-Null
        Start-Sleep -Seconds 2
        $again = (App-Trace) -match 'launch accepted, pairing false'
        Check 'Alte Kopplungsadresse erneut: mit Verlauf-Flag ignoriert, ohne nur einmal gültig' ($history -and $again) "Verlauf-Flag ignoriert $history, Code verbraucht $again"
        Check-Squatter 'Alte Kopplungsadresse erneut: Kabel-Nachweis verlangt' $squatLog
        if (-not $squatter.HasExited) { Stop-Process -Id $squatter.Id -Force }
        Set-Cable
        $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://127.0.0.1:*' } 60 '127.0.0.1'
        Check 'Echter PC wieder am Kabel: Dashboard' ([bool]($state -and $state.dashboard -and $state.info.via -eq 'cable')) $(if ($state) { "origin $($state.origin)" } else { 'keine Seite' })

        # ---------- 9. another app tries the entrance ----------
        $probeApk = Build-Probe
        Adb @('install', '-r', $probeApk) | Out-Null
        Adb @('logcat', '-c') -Quiet | Out-Null
        Adb @('shell', 'am', 'start', '-W', '-n', "$probePackage/.Probe") | Out-Null
        Start-Sleep -Seconds 4
        $probeLog = Adb @('logcat', '-d', '-s', 'EmberDeckProbe:I') -Quiet
        Check 'Fremde App: Eingang .OpenFromPc verweigert (android.permission.DUMP)' ($probeLog -match 'entrance=refused') (($probeLog -split "`n" | Where-Object { $_ -match 'entrance=' } | Select-Object -Last 1) -replace '^.*EmberDeckProbe:\s*', '')
        $prefs = Adb @('shell', 'run-as', $AndroidPackage, 'cat', 'shared_prefs/emberdeck.xml') -Quiet
        $portKept = $prefs -match "name=`"profile\.port`" value=`"$RemotePort`""
        $foreign = $prefs -match ':8080/|:9999'
        $prefs = $null
        Check 'Fremde App: gespeicherte PC-Adressen unverändert' ($portKept -and -not $foreign) $(if ($foreign) { 'fremde Adresse übernommen' } elseif (-not $portKept) { 'Port fehlt' } else { '' })
        $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -eq "http://127.0.0.1:$RemotePort" } 45 '127.0.0.1'
        Check 'Fremde App: App zeigt weiter EmberDeck über das Kabel' ([bool]($state -and $state.dashboard)) $(if ($state) { "origin $($state.origin)" } else { 'keine Seite' })
        Adb @('uninstall', $probePackage) -Quiet | Out-Null
        if ($state -and $state.info -and $state.info.codes) { Say "App-Codes: $((@($state.info.codes) | ForEach-Object { $_.code }) -join ', ')" }

        # ---------- 10. pairing again while the phone holds a key: a failed cable request does not strand the page ----------
        $repair = Host-Call 'remote.pair.start'
        $repairUrl = [string]$repair.pairing.url
        if ($repairUrl -notmatch '^http://127\.0\.0\.1:\d+/#pair=[A-Za-z0-9_-]+$') { throw 'remote.pair.start lieferte keine zweite Kopplungsadresse' }
        Adb @('logcat', '-c') -Quiet | Out-Null
        $intent = @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.OpenFromPc", '-a', "$AndroidPackage.OPEN", '--es', 'url', "'$repairUrl'")
        if ($Wifi) { $intent += @('--es', 'lan', "'$proxyLan'") }
        Adb $intent | Out-Null
        # The PC's resend (integration B5): the same launch once more right after - the pairing must go on all the same.
        Adb $intent | Out-Null
        # The pairing launch's page reads only a key it stored itself: on the cable, never the phone's older key. With the
        # loopback host confirming at once, the page may have paired and stored its new key before the first look, so the
        # key is compared by its SHA-256 (no key leaves the page) instead of waiting for "no key at all".
        $oldHash = if (Test-Path -LiteralPath $keyFile) { -join ([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($keyFile))) | ForEach-Object { $_.ToString('x2') }) } else { '' }
        $keyHashExpression = @'
(async () => {
  const answer = window.EmberDeckApp.loadKey();
  const k = /"key"/.test(answer) ? answer : "";
  const hash = k ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k)))].map((b) => b.toString(16).padStart(2, "0")).join("") : "";
  return { origin: location.origin, page: !!document.querySelector(".remote-hold") || !!document.querySelector(".remote-pair"), hash };
})()
'@
        $state = $null
        $until = (Get-Date).AddSeconds(45)
        while ((Get-Date) -lt $until) {
            try { $s = Page $keyHashExpression '127.0.0.1' } catch { $s = $null }
            if ($s -and $s.origin -like 'http://127.0.0.1:*' -and $s.page -and $oldHash -and $s.hash -ne $oldHash) { $state = $s; break }
            Start-Sleep -Seconds 2
        }
        $pairPage = [bool]($state -and (App-Trace) -match 'trust=1')
        Check 'Neue Kopplung bei gespeichertem Schlüssel: Kopplungsseite am Kabel, nie mit dem älteren Schlüssel' $pairPage $(if ($state) { "origin $($state.origin), eigener Schlüssel $([bool]$state.hash)" } elseif (-not $oldHash) { 'älterer Schlüssel unbekannt' } else { 'keine Seite ohne den älteren Schlüssel' })
        $repeated = [bool]((App-Trace) -match 'launch repeated: the pairing (still waits|page stays)')
        Check 'Kopplungsstart zweimal (Wiederholung des PCs, B5): die Kopplung läuft weiter' ($pairPage -and $repeated) "Wiederholung erkannt $repeated"
        # A picture of the pairing page fails while the cable stays: the pass-through cuts that one connection (an IO error
        # in the WebView, not a gap - a real gap would end in a process restart, and a restart never continues a pairing).
        try {
            $glitch = Page 'new Promise((resolve) => { const i = new Image(); i.onload = () => resolve("loaded"); i.onerror = () => resolve("failed"); i.src = "/emberdeck-reset-" + Date.now() + ".png"; })' '127.0.0.1'
        } catch { $glitch = $_.Exception.Message }
        Say "Kabel-Abruf der Kopplungsseite abgebrochen: $glitch"
        $repairExpression = @'
(async () => {
  // The page saves its key in the app itself, or again at its next sign-in when the app refused it meanwhile
  // (remoteLink.ts, integration B7); nothing is taken from the page's own storage any more.
  const saved = /"key"/.test(window.EmberDeckApp.loadKey());
  let status;
  try { status = (await fetch("/?emberdeck-repair=" + Date.now(), { cache: "no-store" })).status; } catch (e) { status = "error"; }
  return { saved, status, key: /"key"/.test(window.EmberDeckApp.loadKey()) };
})()
'@
        $repaired = $null
        $until = (Get-Date).AddSeconds(20)
        while ((Get-Date) -lt $until) {
            try { $repaired = Page $repairExpression '127.0.0.1' } catch { $repaired = $null }
            if ($repaired -and $repaired.saved -and "$($repaired.status)" -ne '503') { break }
            Start-Sleep -Seconds 2
        }
        $failedSeen = [bool]((App-Trace) -match 'cable request failed')
        Check 'Kopplungsseite nach einem fehlgeschlagenen Kabel-Abruf: speichert ihren Schlüssel, lädt vom Kabel, bekommt den Schlüssel' ([bool]($pairPage -and $glitch -eq 'failed' -and $failedSeen -and $repaired -and $repaired.saved -and "$($repaired.status)" -eq '200' -and $repaired.key)) $(if ($repaired) { "Bild beim Ausfall $glitch, saveKey $($repaired.saved), fetch $($repaired.status), Schlüssel $($repaired.key), Ausfall in der Spur $failedSeen" } else { "Bild beim Ausfall $glitch, keine Seite" })

        # ---------- 11.-13. the app's security fixes (review RA): no key, service workers, the display ----------
        Check-KeylessSquatter
        Check-ServiceWorker
        Check-PairAfterKeepSquatter
        Check-PairAfterKeepSquatter -CachedRoot
        Check-DisplaySleeps
    }
} catch {
    Check 'Ablauf' $false $_.Exception.Message
} finally {
    # The app's own trace (debug APK, tag EmberDeckApp, pairing codes hidden) for a failed run.
    if ($serial -and @($results | Where-Object { -not $_.ok }).Count) {
        [IO.File]::WriteAllText((Join-Path $run 'app-trace.txt'), (Hide-Secret (Adb @('logcat', '-d', '-s', 'EmberDeckApp:D') -Quiet)), (New-Object Text.UTF8Encoding($false)))
        Say "App-Protokoll: $(Join-Path $run 'app-trace.txt')"
    }
    foreach ($p in $helpers) { if (-not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    Stop-Host
    if ($serial) {
        Invoke-Tool $adbExe @('-s', $serial, 'uninstall', $probePackage) -AllowFailure -Quiet | Out-Null
        Invoke-Tool $adbExe @('-s', $serial, 'reverse', '--remove-all') -AllowFailure -Quiet | Out-Null
        Invoke-Tool $adbExe @('-s', $serial, 'forward', '--remove-all') -AllowFailure -Quiet | Out-Null
        if ($startedEmulator -and -not $KeepEmulator) {
            Invoke-Tool $adbExe @('-s', $serial, 'emu', 'kill') -AllowFailure -Quiet | Out-Null
            # It stays in adb's list for some seconds: a run started right now (Test-AndroidShare.ps1 in a release) would take
            # it for a running one.
            for ($try = 0; $try -lt 60 -and ((Invoke-Tool $adbExe @('devices') -Quiet) -match [regex]::Escape($serial)); $try++) { Start-Sleep -Seconds 1 }
            Say 'Emulator beendet'
        }
    }
    # The host's WebView processes may hold files of the data dir for a few seconds after the host has ended.
    foreach ($leftover in @($dataDir, $keyFile, (Join-Path $run 'probe'))) {
        for ($try = 0; $try -lt 10 -and (Test-Path -LiteralPath $leftover); $try++) {
            if ($try) { Start-Sleep -Seconds 1 }
            Remove-Item -LiteralPath $leftover -Recurse -Force -ErrorAction SilentlyContinue
        }
        if (Test-Path -LiteralPath $leftover) { Say "Konnte nicht entfernen: $leftover" }
    }
}

$failed = @($results | Where-Object { -not $_.ok })
if ($failed.Count) { Write-Host "FAIL – $($failed.Count) von $($results.Count) Prüfungen (Bilder: $Shots)" -ForegroundColor Red; exit 1 }
Write-Host "PASS – $($results.Count) Prüfungen (Bilder: $Shots)" -ForegroundColor Green
exit 0

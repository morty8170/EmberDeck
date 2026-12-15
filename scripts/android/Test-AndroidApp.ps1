<#
.SYNOPSIS
  Emulator test bench of EmberDeck's Android app: installs the app, pairs it with a Debug host of this working copy over
  the emulated cable and checks full screen, keep-awake, orientation and what happens when the cable goes and comes back.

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
      no adb of its own); "adb reverse" is the cable.
   5. The app opened with the pairing address (explicit component, action OPEN); paired without a dialog.
   6. Over the WebView's DevTools (debug APK only): the dashboard is shown, innerHeight = screen height (full screen),
      the bridge answers info() with via "cable"; dumpsys shows KEEP_SCREEN_ON; setOrientation("landscape") turns the
      screen (dumpsys rotation).
   7. Cable out (adb reverse --remove-all): the app's reconnect screen with E-APP-UNREACHABLE (or, with -Wifi, the Wi-Fi
      way through a local proxy at the emulator's alias of the PC); cable back: the dashboard again over localhost and
      still exactly one paired device (no second pairing).
  Screenshots (-Shots <folder>): setup, dashboard, reconnect (and wifi). Test values (temporary data folder) are made
  fresh per run; the pairing secret is never printed. Only processes this script started are ended.
#>
param(
    [string]$Sdk,
    [string]$Avd = 'EmberDeck_Pixel_API35',
    [string]$Apk,
    [string]$HostExe,
    [int]$HostPort = 9401,
    [int]$RemotePort = 49401,
    [int]$WebViewPort = 9441,
    [switch]$Wifi,
    [int]$WifiPort = 49402,
    # The emulator's fixed address of the PC (its NAT alias), the Wi-Fi way's stand-in for the PC's LAN address.
    [string]$WifiHost = '10.0.2.2',
    [switch]$UseHostCommands,
    [string]$Shots,
    [string]$ShotPrefix = '',
    [switch]$KeepEmulator,
    [switch]$NoWindow = $true
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
$helper = Join-Path $PSScriptRoot 'android-cdp.mjs'
$results = New-Object System.Collections.Generic.List[object]
function Say([string]$text) { Write-Host "[app-test] $text" }
function Check([string]$name, [bool]$ok, [string]$detail = '') {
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
$run = Join-Path $AndroidRepo ('artifacts\android-app-test\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force $run | Out-Null
if (-not $Shots) { $Shots = $run }
New-Item -ItemType Directory -Force $Shots | Out-Null
$serial = $null
$startedEmulator = $false
$hostProcess = $null
$proxyProcess = $null
$dataDir = Join-Path $run ('data-' + [guid]::NewGuid().ToString('N').Substring(0, 12))

function Adb([string[]]$arguments, [switch]$Quiet) {
    $all = if ($serial) { @('-s', $serial) + $arguments } else { $arguments }
    $lines = Invoke-Tool $adbExe $all -AllowFailure -Quiet
    if (-not $Quiet -and $LASTEXITCODE -ne 0) { throw "adb $($arguments -join ' ') endete mit $LASTEXITCODE`: $(($lines | Select-Object -Last 3) -join ' ')" }
    return ($lines -join "`n")
}

$nodeExe = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
function Invoke-Helper([string[]]$arguments) {
    $ErrorActionPreference = 'Continue'
    $out = & $nodeExe $helper @arguments 2>&1 | ForEach-Object { "$_" }
    if ($LASTEXITCODE -ne 0) { throw "android-cdp.mjs $($arguments[0]) fehlgeschlagen: $(($out | Select-Object -Last 2) -join ' ')" }
    return ($out -join "`n")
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
    elements: hold ? hold.querySelectorAll("*").length : 0, boot: !!document.getElementById("boot"), info };
})()
'@

function Wait-Page([scriptblock]$condition, [int]$seconds, [string]$match) {
    $until = (Get-Date).AddSeconds($seconds)
    $last = $null
    while ((Get-Date) -lt $until) {
        try { $last = Page $stateExpression $match; if (& $condition $last) { return $last } } catch { $last = $null }
        Start-Sleep -Seconds 2
    }
    return $last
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
    if (-not $Apk) {
        $Apk = Join-Path $run 'EmberDeck-debug.apk'
        & (Join-Path $PSScriptRoot 'Build-Apk.ps1') -Debug -Out $Apk -Sdk $Sdk
    }
    Adb @('uninstall', $AndroidPackage) -Quiet | Out-Null
    if (-not $UseHostCommands) {
        Adb @('install', '-r', $Apk) | Out-Null
        Check 'App installiert (adb install)' $true
        # ---------- 3. set-up screen ----------
        Adb @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.MainActivity") | Out-Null
        Check 'Einrichtungsbildschirm ohne PC' (Wait-ScreenText @('Wi-Fi address of the PC', 'WLAN-Adresse vom PC') 20)
        Shot 'setup'
    }

    # ---------- 4. Debug host ----------
    $hostArgs = @("--inspect-ui=$HostPort", "`"--data-dir=$dataDir`"", '--no-agents', "--remote-loopback-test=$RemotePort")
    $hostProcess = Start-Process -FilePath $HostExe -ArgumentList $hostArgs -PassThru
    Say "Debug-Host gestartet (PID $($hostProcess.Id), eigener Datenordner)"
    $until = (Get-Date).AddSeconds(90)
    $init = $null
    while (-not $init) {
        try { $candidate = Host-Call 'init'; if ($candidate.profile) { $init = $candidate } } catch { }
        if (-not $init) { if ((Get-Date) -gt $until) { throw 'Debug-Host antwortet nicht über --inspect-ui' }; Start-Sleep -Seconds 2 }
    }
    if (-not $init.app.isolated) { throw 'Abbruch: der Host läuft nicht mit eigenem Datenordner.' }
    Adb @('reverse', "tcp:$RemotePort", "tcp:$RemotePort") | Out-Null
    $proxyLan = "http://${WifiHost}:$WifiPort/"
    if ($Wifi) {
        $proxyProcess = Start-Process -FilePath $nodeExe -ArgumentList @("`"$helper`"", 'proxy', '--listen', "$WifiPort", '--target', "$RemotePort") -WindowStyle Hidden -PassThru
        Say "WLAN-Ersatz: Proxy 127.0.0.1:$WifiPort (im Emulator $proxyLan)"
    }

    # ---------- 5. open and pair ----------
    $pairing = Host-Call 'remote.pair.start'
    $pairUrl = [string]$pairing.pairing.url
    if ($pairUrl -notmatch '^http://localhost:\d+/#pair=[A-Za-z0-9_-]+$') { throw 'remote.pair.start lieferte keine Kopplungsadresse' }
    if ($UseHostCommands) {
        # The host's own way (L2): install and open through EmberDeck itself.
        $install = Host-Call 'remote.app.install' (ConvertTo-Json -Compress @{ serial = $serial })
        Check 'remote.app.install' ([bool]$install.ok) "$($install.code)"
        $open = Host-Call 'remote.app.open' (ConvertTo-Json -Compress @{ serial = $serial })
        Check 'remote.app.open' ([bool]$open.ok) "$($open.code)"
    } else {
        $intent = @('shell', 'am', 'start', '-W', '-n', "$AndroidPackage/.MainActivity", '-a', "$AndroidPackage.OPEN", '-d', "'$pairUrl'")
        if ($Wifi) { $intent += @('--es', 'lan', "'$proxyLan'") }
        Adb $intent | Out-Null
        Say 'App mit der Kopplungsadresse geöffnet (explizite Komponente, Aktion OPEN)'
    }
    $until = (Get-Date).AddSeconds(60)
    $paired = @()
    while ((Get-Date) -lt $until) { $paired = @(Devices); if ($paired.Count -ge 1 -and ($paired | Where-Object connected)) { break }; Start-Sleep -Seconds 2 }
    Check 'Gekoppelt und verbunden (ein Gerät)' ($paired.Count -eq 1 -and [bool]($paired | Where-Object connected)) "$($paired.Count) Gerät(e)"
    # The Debug host shows this PC's live data (media, hardware). The test device gets no data areas, so no picture or
    # log of this run holds any: the dashboard shows the clock and its "not shared" placeholders.
    if ($paired.Count -ge 1) { Host-Call 'remote.device.set' (ConvertTo-Json -Compress @{ id = $paired[0].id; scopes = @() }) | Out-Null }

    # ---------- 6. dashboard, full screen, keep awake, orientation ----------
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.elements -gt 5 } 45 'localhost'
    Check 'Dashboard sichtbar (localhost)' ([bool]($state -and $state.dashboard)) $(if ($state) { "origin $($state.origin), link $($state.link), pair $($state.pair), $($state.elements) Elemente" } else { 'keine Seite' })
    if ($state) {
        Check 'Vollbild: innerHeight = Bildschirmhöhe' ([Math]::Abs($state.innerHeight - $state.screenHeight) -le 1) "innerHeight $($state.innerHeight), screen $($state.screenHeight)"
        Check 'Brücke info(): via cable, api, version' ($state.info -and $state.info.via -eq 'cable' -and $state.info.api -ge 1 -and $state.info.version) $(if ($state.info) { "api $($state.info.api), $($state.info.version), WebView $($state.info.webview)" })
    }
    Shot 'dashboard'
    $window = Adb @('shell', 'dumpsys', 'window', 'windows') -Quiet
    $block = [regex]::Match($window, "(?s)Window #\d+ Window\{[^}]*$([regex]::Escape($AndroidPackage))/[^}]*MainActivity\}.*?(?=Window #\d+ Window\{|\z)").Value
    Check 'KEEP_SCREEN_ON gesetzt' ($block -match 'fl=[^\r\n]*KEEP_SCREEN_ON')
    try {
        Page 'window.EmberDeckApp.setOrientation("landscape"); true' 'localhost' | Out-Null
        Start-Sleep -Seconds 3
        $rotation = [regex]::Match((Adb @('shell', 'dumpsys', 'window', 'displays') -Quiet), 'mCurrentRotation=(ROTATION_\d+)').Groups[1].Value
        Check 'Querformat über setOrientation' ($rotation -in 'ROTATION_90', 'ROTATION_270') $rotation
        Page 'window.EmberDeckApp.setOrientation("auto"); true' 'localhost' | Out-Null
        Start-Sleep -Seconds 3
    } catch { Check 'Querformat über setOrientation' $false $_.Exception.Message }

    # ---------- 7. cable out and back ----------
    Adb @('reverse', '--remove-all') | Out-Null
    Say 'Kabel getrennt (adb reverse --remove-all)'
    if ($Wifi) {
        $state = Wait-Page { param($s) $s -and $s.origin -eq "http://${WifiHost}:$WifiPort" } 40 $WifiHost
        Check 'Kabel weg: WLAN-Weg' ([bool]($state -and $state.info -and $state.info.via -eq 'wifi')) $(if ($state) { "origin $($state.origin), via $($state.info.via)" } else { 'keine Seite' })
        Shot 'wifi'
    } else {
        $reconnect = Wait-ScreenText @('E-APP-UNREACHABLE') 40
        Check 'Kabel weg: Wiederverbinden-Bildschirm mit E-APP-UNREACHABLE' $reconnect
        Shot 'reconnect'
    }
    Adb @('reverse', "tcp:$RemotePort", "tcp:$RemotePort") | Out-Null
    Say 'Kabel wieder verbunden'
    $state = Wait-Page { param($s) $s -and $s.dashboard -and $s.origin -like 'http://localhost:*' } 60 'localhost'
    Check 'Kabel zurück: Dashboard wieder über localhost' ([bool]($state -and $state.dashboard -and $state.info.via -eq 'cable')) $(if ($state) { "origin $($state.origin), link $($state.link), pair $($state.pair), via $($state.info.via)" } else { 'keine Seite' })
    $after = @(Devices)
    Check 'Dasselbe Gerät (keine zweite Kopplung)' ($after.Count -eq 1 -and $after[0].id -eq $paired[0].id) "$($after.Count) Gerät(e)"
    if ($state -and $state.info -and $state.info.codes) { Say "App-Codes: $((@($state.info.codes) | ForEach-Object { $_.code }) -join ', ')" }
} catch {
    Check 'Ablauf' $false $_.Exception.Message
} finally {
    if ($proxyProcess -and -not $proxyProcess.HasExited) { Stop-Process -Id $proxyProcess.Id -Force }
    Stop-Host
    if ($serial) {
        Invoke-Tool $adbExe @('-s', $serial, 'reverse', '--remove-all') -AllowFailure -Quiet | Out-Null
        Invoke-Tool $adbExe @('-s', $serial, 'forward', '--remove-all') -AllowFailure -Quiet | Out-Null
        if ($startedEmulator -and -not $KeepEmulator) {
            Invoke-Tool $adbExe @('-s', $serial, 'emu', 'kill') -AllowFailure -Quiet | Out-Null
            Say 'Emulator beendet'
        }
    }
    if (Test-Path -LiteralPath $dataDir) { Remove-Item -LiteralPath $dataDir -Recurse -Force -ErrorAction SilentlyContinue }
}

$failed = @($results | Where-Object { -not $_.ok })
if ($failed.Count) { Write-Host "FAIL – $($failed.Count) von $($results.Count) Prüfungen (Bilder: $Shots)" -ForegroundColor Red; exit 1 }
Write-Host "PASS – $($results.Count) Prüfungen (Bilder: $Shots)" -ForegroundColor Green
exit 0

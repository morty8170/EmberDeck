<#
.SYNOPSIS
  Emulator test bench of the Android app's sharing (app 1.2): notifications on the PC, "Share to EmberDeck", and Android's
  photo picker for the page. Beside Test-AndroidApp.ps1, which checks the page, the cable and the pairing.

.DESCRIPTION
  Needs the Android emulator like Test-AndroidApp.ps1 (without it: "SKIPPED" and exit code 2, never a silent pass). Exit
  code 0 = PASS, 1 = FAIL. No EmberDeck runs here: a stand-in for the PC (android/test/.../FakePc.java, the one the PC tests
  use, written after the contracts of /api/upload and /api/app/notify and pinned by the shared vectors) answers on
  127.0.0.1 only; the emulator reaches it over "adb reverse" (the cable) and its alias of the PC (the Wi-Fi way). A small
  test app (android/test/probe/share) posts notifications of every kind and offers files, honest and hostile ones. Every
  text that must never leave the phone holds one word, and everything the PC could read is searched for it.

  Android's own access page is used as a person does (a tap on the switch, a tap on "Allow"). Test values are made fresh
  per run; no key is printed. Only processes this script started are ended.

  -Pictures <folder>  also takes pictures of the app's own screens: light and dark, German and English, small and large
                      phones, a tablet, turned, large text.
  -Reboot             also restarts the emulated phone and checks that notifications go on without opening the app.
#>
param(
    [string]$Sdk,
    [string]$Avd = 'EmberDeck_Pixel_API35',
    [string]$Apk,
    [int]$Port = 49501,
    [int]$SteerPort = 49502,
    [int]$WebViewPort = 49503,
    [string]$Pictures,
    [switch]$OnlyPictures,
    [switch]$Reboot,
    [switch]$KeepEmulator
)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
$results = New-Object System.Collections.Generic.List[object]
# adb hands texts over as UTF-8 (typographic quotes, umlauts), whatever code page this console has.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
function Say([string]$text) { Write-Host "[share-test] $text" }
function Check([string]$name, [bool]$ok, [string]$detail = '') {
    $results.Add([pscustomobject]@{ name = $name; ok = $ok })
    Write-Host ("{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " ($detail)" } else { '' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}

$sdkRoot = Find-AndroidSdkRoot $Sdk
$emulatorExe = if ($sdkRoot) { Join-Path $sdkRoot 'emulator\emulator.exe' } else { $null }
$avdHome = if ($sdkRoot) { Join-Path $sdkRoot 'avd' } else { $null }
if (-not $sdkRoot -or -not (Test-Path -LiteralPath $emulatorExe) -or -not (Test-Path -LiteralPath (Join-Path $avdHome "$Avd.ini"))) {
    Write-Host "SKIPPED: kein Android-Emulator (SDK mit emulator\ und AVD $Avd in EMBERDECK_ANDROID_SDK oder ..\EmberDeck-android-sdk)." -ForegroundColor Yellow
    exit 2
}
$adbExe = Join-Path $sdkRoot 'platform-tools\adb.exe'
$sdkDir = Find-AndroidSdk $Sdk
$jdk = Find-Jdk $sdkDir
$tools = Join-Path $sdkDir "build-tools\$AndroidBuildTools"
$androidJar = Join-Path $sdkDir "platforms\$AndroidPlatform\android.jar"
$helper = Join-Path $PSScriptRoot 'android-cdp.mjs'
$nodeExe = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$run = Join-Path $AndroidRepo ('artifacts\android-share-test\' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force $run | Out-Null
$utf8 = New-Object Text.UTF8Encoding($false)
# Not below EmberDeck's own name: the app refuses files of everybody who looks like itself.
$probe = 'io.github.morty8170.shareprobe'
$listener = "$AndroidPackage/$AndroidPackage.NoticeListener"
$serial = $null
$startedEmulator = $false
$fakePc = $null

function Adb([string[]]$arguments, [switch]$Quiet) {
    $all = if ($serial) { @('-s', $serial) + $arguments } else { $arguments }
    $lines = Invoke-Tool $adbExe $all -AllowFailure -Quiet
    if (-not $Quiet -and $LASTEXITCODE -ne 0) { throw "adb $($arguments[0]) endete mit $LASTEXITCODE`: $(($lines | Select-Object -Last 3) -join ' ')" }
    return ($lines -join "`n")
}
function Shell([string]$command) { Adb @('shell', $command) -Quiet }

# The stand-in PC's steering ("/shown", "/away?true" …): text.
function Pc([string]$path) {
    $web = New-Object Net.WebClient
    $web.Encoding = [Text.Encoding]::UTF8
    try { return $web.DownloadString("http://127.0.0.1:$SteerPort$path") } finally { $web.Dispose() }
}
function Wait-Until([scriptblock]$condition, [int]$seconds) {
    $until = (Get-Date).AddSeconds($seconds)
    while ((Get-Date) -lt $until) { if (& $condition) { return $true }; Start-Sleep -Milliseconds 700 }
    return [bool](& $condition)
}

# ---------- the screen ----------
# The old file goes first: while something moves, uiautomator writes none, and an old one would show what was before.
function Screen { Shell 'rm -f /sdcard/share-ui.xml; uiautomator dump /sdcard/share-ui.xml >/dev/null 2>&1; cat /sdcard/share-ui.xml 2>/dev/null' }
# The first node whose text or description is one of these (or starts with it, -Prefix); $null after $seconds.
function Find-Node([string[]]$texts, [int]$seconds = 10, [switch]$Prefix, [string]$Class) {
    $until = (Get-Date).AddSeconds($seconds)
    do {
        try { $xml = [xml](Screen) } catch { $xml = $null }
        if ($xml) {
            foreach ($node in $xml.SelectNodes('//node')) {
                if ($Class -and $node.class -notlike "*$Class") { continue }
                foreach ($t in $texts) {
                    foreach ($value in $node.text, $node.'content-desc') {
                        if ($value -and ($value -eq $t -or ($Prefix -and $value.StartsWith($t)))) { return $node }
                    }
                }
            }
        }
        Start-Sleep -Milliseconds 500
    } while ((Get-Date) -lt $until)
    return $null
}
function Tap-Node($node) {
    $b = [regex]::Match($node.bounds, '\[(\d+),(\d+)\]\[(\d+),(\d+)\]')
    Shell "input tap $([int](([int]$b.Groups[1].Value + [int]$b.Groups[3].Value) / 2)) $([int](([int]$b.Groups[2].Value + [int]$b.Groups[4].Value) / 2))" | Out-Null
}
function Tap([string[]]$texts, [int]$seconds = 10, [switch]$Prefix, [string]$Class) {
    $node = Find-Node $texts $seconds -Prefix:$Prefix -Class $Class
    if ($node) { Tap-Node $node; Start-Sleep -Milliseconds 700; return $true }
    Say "nicht gefunden: $($texts -join ' / ')"
    return $false
}
# Everything readable on the screen, for the record of a failed check.
function Texts { try { @(([xml](Screen)).SelectNodes('//node') | ForEach-Object { $_.text } | Where-Object { $_ }) -join ' | ' } catch { '' } }
function Shot([string]$file) { cmd /c "`"$adbExe`" -s $serial exec-out screencap -p > `"$file`"" }
function Front { [regex]::Match((Shell 'dumpsys activity activities'), 'topResumedActivity=[^\r\n]* ([\w.]+/[\w.]+)').Groups[1].Value }
function Page([string]$expression) {
    $appPid = (Shell "pidof $AndroidPackage").Trim()
    if (-not $appPid) { return $null }
    Adb @('forward', "tcp:$WebViewPort", "localabstract:webview_devtools_remote_$appPid") | Out-Null
    $file = Join-Path $run 'expr.js'
    [IO.File]::WriteAllText($file, $expression, $utf8)
    $ErrorActionPreference = 'Continue'
    $out = (& $nodeExe $helper page --port $WebViewPort --expr-file $file --match 'http://1' 2>&1 | ForEach-Object { "$_" }) -join "`n"
    if ($LASTEXITCODE -ne 0) { return $null }
    try { return ($out | ConvertFrom-Json) } catch { return $null }
}
function Do-Probe([string]$what) { Shell "am start -W -n $probe/.Probe --es do '$what'" | Out-Null; Start-Sleep -Milliseconds 600 }
function Open-App { Shell "am start -W -n $AndroidPackage/.MainActivity" | Out-Null }
function Process-Id([string]$name) { (Shell "pidof '$name'").Trim() }
function Shown { @((Pc "/shown?$device") -split "`n" | Where-Object { $_ }) }
function Sharing-File { Shell "run-as $AndroidPackage cat no_backup/sharing.json" }

# Byte p of a test file: (p + p / 251 + 3) mod 256, as the test app makes it.
function Pattern-Sha([long]$size) {
    if (-not ('EmberDeckSharePattern' -as [type])) {
        Add-Type -TypeDefinition 'using System; using System.Security.Cryptography; public static class EmberDeckSharePattern { public static string Sha(long size) { using (var s = SHA256.Create()) { var b = new byte[65536]; for (long at = 0; at < size;) { int n = (int)Math.Min(b.Length, size - at); for (int i = 0; i < n; i++) { long p = at + i; b[i] = (byte)(p + p / 251 + 3); } s.TransformBlock(b, 0, n, b, 0); at += n; } s.TransformFinalBlock(b, 0, 0); return BitConverter.ToString(s.Hash).Replace("-", "").ToLowerInvariant(); } } }'
    }
    return [EmberDeckSharePattern]::Sha($size)
}
function Pieces { @((Pc '/requests') -split "`n" | Where-Object { $_ -match '/api/upload 200' }).Count }
function Received { @((Pc '/received') -split "`n" | Where-Object { $_ } | ForEach-Object { $p = $_ -split "`t"; [pscustomobject]@{ name = $p[0]; size = [long]$p[1]; sha = $p[2] } }) }
function File-Uri([string]$name, [long]$size, [string]$extra = '') { "content://$probe.files/$([Uri]::EscapeDataString($name))?size=$size$extra" }

function Build-ShareProbe {
    $source = Join-Path $AndroidRepo 'android\test\probe\share'
    $dir = Join-Path $run 'probe'
    New-Item -ItemType Directory -Force (Join-Path $dir 'classes'), (Join-Path $dir 'dex') | Out-Null
    Invoke-Tool (Join-Path $tools 'aapt2.exe') @('link', '-o', (Join-Path $dir 'base.apk'), '-I', $androidJar, '--manifest', (Join-Path $source 'AndroidManifest.xml'),
        '--min-sdk-version', '29', '--target-sdk-version', '35', '--version-code', '1', '--version-name', '1.0', '--debug-mode') | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\javac.exe') (@('--release', '17', '-encoding', 'UTF-8', '-classpath', $androidJar, '-d', (Join-Path $dir 'classes')) + @(Get-ChildItem -LiteralPath $source -Filter *.java | ForEach-Object FullName)) | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\jar.exe') @('--create', '--file', (Join-Path $dir 'classes.jar'), '-C', (Join-Path $dir 'classes'), '.') | Out-Null
    Invoke-Tool (Join-Path $jdk 'bin\java.exe') @('-cp', (Join-Path $tools 'lib\d8.jar'), 'com.android.tools.r8.D8', '--debug', '--min-api', '29', '--lib', $androidJar, '--output', (Join-Path $dir 'dex'), (Join-Path $dir 'classes.jar')) | Out-Null
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::Open((Join-Path $dir 'base.apk'), [IO.Compression.ZipArchiveMode]::Update)
    try { [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $dir 'dex\classes.dex'), 'classes.dex', [IO.Compression.CompressionLevel]::Optimal) } finally { $zip.Dispose() }
    Invoke-Tool (Join-Path $tools 'zipalign.exe') @('-p', '-f', '4', (Join-Path $dir 'base.apk'), (Join-Path $dir 'aligned.apk')) | Out-Null
    Invoke-WithKeystorePassword (New-RandomSecret) {
        Invoke-Tool (Join-Path $jdk 'bin\keytool.exe') @('-genkeypair', '-storetype', 'PKCS12', '-keystore', (Join-Path $dir 'probe.p12'), '-storepass:env', 'EMBERDECK_ANDROID_KS_PASS',
            '-alias', $AndroidKeyAlias, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '2', '-dname', 'CN=EmberDeck probe', '-noprompt') -Quiet | Out-Null
        Invoke-Tool (Join-Path $jdk 'bin\java.exe') @('-jar', (Join-Path $tools 'lib\apksigner.jar'), 'sign', '--ks', (Join-Path $dir 'probe.p12'), '--ks-type', 'PKCS12', '--ks-key-alias', $AndroidKeyAlias,
            '--ks-pass', 'env:EMBERDECK_ANDROID_KS_PASS', '--min-sdk-version', '29', '--out', (Join-Path $dir 'probe.apk'), (Join-Path $dir 'aligned.apk')) -Quiet | Out-Null
    }
    return (Join-Path $dir 'probe.apk')
}

# The stand-in PC as a program of its own, from the sources the PC tests use.
function Start-FakePc([string]$device, [string]$key) {
    $classes = Join-Path $run 'pc'
    New-Item -ItemType Directory -Force $classes, (Join-Path $run 'received') | Out-Null
    $app = Join-Path $AndroidRepo 'android'
    $sources = @(Get-ChildItem -LiteralPath (Join-Path $app 'src') -Recurse -Filter *.java | Where-Object { [IO.File]::ReadAllText($_.FullName) -notmatch '(?m)^\s*import\s+android\.' }) +
        @(Get-ChildItem -LiteralPath (Join-Path $app 'test\io') -Recurse -Filter *.java | Where-Object Name -in 'FakePc.java', 'ModelPc.java', 'SlowPc.java', 'Expect.java')
    $list = Join-Path $run 'pc-sources.txt'
    [IO.File]::WriteAllLines($list, @($sources | ForEach-Object { '"' + $_.FullName.Replace('\', '/') + '"' }), $utf8)
    Invoke-Tool (Join-Path $jdk 'bin\javac.exe') @('--release', '17', '-encoding', 'UTF-8', '-d', $classes, "@$list") | Out-Null
    $page = Join-Path $run 'page.html'
    [IO.File]::WriteAllText($page, [IO.File]::ReadAllText((Join-Path $app 'test\bench.html')).Replace('KEY', "{`"device`":`"$device`",`"key`":`"$key`"}"), $utf8)
    $script:fakePc = Start-Process -FilePath (Join-Path $jdk 'bin\java.exe') -ArgumentList @('-cp', "`"$classes`"", 'io.github.morty8170.emberdeck.FakePc', $Port, $SteerPort, "`"$(Join-Path $run 'received')`"", "`"$page`"") `
        -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $run 'pc.out.txt') -RedirectStandardError (Join-Path $run 'pc.err.txt')
    if (-not (Wait-Until { try { (Pc '/hellos') -ne $null } catch { $false } } 20)) { throw "Der PC-Ersatz startete nicht: $(Get-Content -LiteralPath (Join-Path $run 'pc.err.txt') -TotalCount 2)" }
    Pc "/pair?$device,$key" | Out-Null
}
function Set-Cable { Adb @('reverse', "tcp:$Port", "tcp:$Port") | Out-Null }

# The emulated phone's gateway is the emulator's alias of this PC: the stand-in for its Wi-Fi address.
function Get-WifiAddress { [regex]::Match((Shell 'ip route show table all'), 'default via (\d+(?:\.\d+){3}) dev wlan').Groups[1].Value }

# The PC's launch with a pairing; the bench's page stores the key in the app itself.
function Pair-App([switch]$Lan) {
    $alias = Get-WifiAddress
    if ($Lan -and -not $alias) { throw 'Der Emulator hat kein WLAN' }
    $extra = if ($Lan) { " --es lan 'http://${alias}:$Port/'" } else { '' }
    Shell "am start -W -n $AndroidPackage/.OpenFromPc -a $AndroidPackage.OPEN --es url 'http://127.0.0.1:$Port/#pair=$((New-RandomSecret).Substring(0, 32))'$extra" | Out-Null
    return (Wait-Until { (Shell "run-as $AndroidPackage cat shared_prefs/emberdeck.xml") -match 'key\.device' } 30)
}

$textOn = @('Show on the PC', 'Am PC zeigen')
$textPc = @('Notifications on the PC', 'Mitteilungen am PC')

try {
    # ---------- emulator ----------
    $env:ANDROID_SDK_ROOT = $sdkRoot
    $env:ANDROID_AVD_HOME = $avdHome
    $online = @((Invoke-Tool $adbExe @('devices') -Quiet) | Where-Object { $_ -match '^(emulator-\d+)\s+device$' } | ForEach-Object { $Matches[1] })
    if ($online.Count) { $serial = $online[0]; Say "Emulator läuft schon: $serial" }
    else {
        Start-Process -FilePath $emulatorExe -ArgumentList @('-avd', $Avd, '-no-boot-anim', '-no-audio', '-no-snapshot-save', '-no-window') -WindowStyle Hidden | Out-Null
        $startedEmulator = $true
        Say "Emulator $Avd startet"
        if (-not (Wait-Until { $script:serial = @((Invoke-Tool $adbExe @('devices') -Quiet) | Where-Object { $_ -match '^(emulator-\d+)\s+device$' } | ForEach-Object { $Matches[1] }) | Select-Object -First 1; [bool]$script:serial } 240)) { throw 'Emulator erschien nicht in adb devices' }
    }
    if (-not (Wait-Until { (Shell 'getprop sys.boot_completed').Trim() -eq '1' } 360)) { throw 'Emulator bootete nicht in 6 Minuten' }
    Shell 'input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard; settings put secure immersive_mode_confirmations confirmed; wm user-rotation lock 0' | Out-Null
    Say "Android $((Shell 'getprop ro.build.version.release').Trim()) auf $serial"

    # ---------- app, test app, PC ----------
    if (-not $Apk) {
        $Apk = Join-Path $run 'EmberDeck-debug.apk'
        & (Join-Path $PSScriptRoot 'Build-Apk.ps1') -Debug -Out $Apk -Sdk $Sdk
    }
    foreach ($p in $AndroidPackage, $probe) { Adb @('uninstall', $p) -Quiet | Out-Null }
    Adb @('install', '-r', $Apk) | Out-Null
    Adb @('install', '-r', (Build-ShareProbe)) | Out-Null
    Shell "pm grant $probe android.permission.POST_NOTIFICATIONS" | Out-Null
    # Android keeps the access of an app that was uninstalled: from an earlier run it would answer the question by itself.
    Shell "cmd notification disallow_listener $listener" | Out-Null
    $device = 'bench-' + (New-RandomSecret).Substring(0, 16)
    Start-FakePc $device (New-RandomSecret)
    Set-Cable
    Check 'Gekoppelt: die Seite hat den Schlüssel in der App gespeichert' (Pair-App -Lan)

    if (-not $OnlyPictures) {
        # ---------- the page can ask for the screen, never answer it ----------
        $bridge = Page '({ methods: ["openNotificationSetup", "info"].every((m) => typeof window.EmberDeckApp[m] === "function"), info: JSON.parse(window.EmberDeckApp.info()) })'
        Check 'Brücke: openNotificationSetup und info().notices = off' ([bool]($bridge -and $bridge.methods -and $bridge.info.notices -eq 'off' -and $bridge.info.api -eq 2)) "api $($bridge.info.api), notices $($bridge.info.notices)"
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Check 'Der eigene Bildschirm der App öffnet sich' ([bool](Find-Node $textPc 10))
        Check 'Nichts ist geteilt, bevor jemand Ja sagt' (-not ((Sharing-File) -match '"on"'))
        $direct = Shell "am start -n $AndroidPackage/.NoticeSetupActivity"
        Check 'Eine fremde App kann ihn nicht öffnen (nicht exportiert)' ($direct -match 'not exported|Permission Denial|SecurityException') ''

        # ---------- Android's own access, as a person gives it ----------
        Tap $textOn | Out-Null
        $settings = Wait-Until { (Front) -match 'settings' } 10
        Check 'Der Schalter führt auf Androids eigene Seite' $settings (Front)
        $restricted = Shell "appops get $AndroidPackage ACCESS_RESTRICTED_SETTINGS"
        Say "ACCESS_RESTRICTED_SETTINGS nach adb install: $(($restricted -split "`n")[0])"
        Tap @('Allow notification access', 'Benachrichtigungszugriff erlauben', 'Zugriff auf Benachrichtigungen erlauben') 8 | Out-Null
        $allow = Tap @('Allow', 'Zulassen') 8
        Check 'Android fragt nach und erlaubt es (kein „eingeschränkt“ nach der Installation per adb)' ($allow -and (Wait-Until { (Shell 'settings get secure enabled_notification_listeners') -match 'NoticeListener' } 8))
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Check 'Zurück in der App: eingeschaltet, noch ohne App' ([bool](Find-Node @('On. Choose at least one app below.', 'An. Wähle unten mindestens eine App.') 10))
        Check 'Der Zuhörer läuft im eigenen Prozess' ([bool](Process-Id "${AndroidPackage}:listener"))
        Do-Probe 'post|Familie=GEHEIM noch nicht gewählt'
        Start-Sleep 4
        Check 'Ohne gewählte App geht nichts an den PC' ((Shown).Count -eq 0) "$((Shown) -join ' / ')"

        # ---------- choose the app ----------
        Open-App
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Find-Node $textPc 10 | Out-Null
        Tap @('Search for an app', 'App suchen') | Out-Null
        Shell 'input text Chat; input keyevent KEYCODE_BACK' | Out-Null
        Start-Sleep 1
        Check 'Die Test-App lässt sich suchen und ankreuzen' (Tap @('Chat') 10 -Class 'CheckedTextView')
        Check 'Sofort beim PC: nur der Name der App (Anfangswert)' (Wait-Until { (Shown) -contains 'Chat|null|null' } 10) "$((Shown) -join ' / ')"
        Shell 'input swipe 500 700 500 2000 200; input swipe 500 700 500 2000 200' | Out-Null
        Tap @('Sender and text', 'Absender und Text') 8 -Prefix | Out-Null
        Do-Probe 'drop|Familie'
        Do-Probe 'post|Familie=Essen um sieben?'
        Check 'Absender und Text gewählt: beides ist am PC' (Wait-Until { (Shown) -contains 'Chat|Familie|Essen um sieben?' } 10) "$((Shown) -join ' / ')"
        Check 'Der Bildschirm sagt, dass es verschlüsselt geht' ([bool](Find-Node @('On. Encrypted on the way to your PC.', 'An. Auf dem Weg zum PC verschlüsselt.') 8))

        # ---------- what never leaves the phone ----------
        Pc '/clear' | Out-Null
        Do-Probe 'post|code|longcode|secret|ongoing|progress|local|summary|silent|call|media|long'
        $long = Wait-Until { (Shown) -contains 'Chat|long|Langer Text' } 12
        Start-Sleep 5
        $log = Pc '/log'
        # Android 15 hides the text of codes from listeners itself: then the app cannot see that it is one, and says only that
        # something arrived ("Chat|null|null"), never a text.
        $others = @(Shown | Where-Object { $_ -notin 'Chat|Familie|Essen um sieben?', 'Chat|long|Langer Text', 'Chat|null|null' })
        Check 'Code, versteckt, laufend, Fortschritt, nur lokal, Gruppe, lautlos, Anruf, Musik: nichts davon erreicht den PC' ($long -and $log -notmatch 'GEHEIM|123456' -and -not $others.Count -and (Shown).Count -le 4) "$((Shown) -join ' / ')"
        Do-Probe 'post|Familie=GEHEIM Dein Code: 998877'
        Check 'Wird aus einer gezeigten Mitteilung eine mit Code, verschwindet sie am PC' (Wait-Until { -not ((Shown) -match 'Familie') } 10)
        Do-Probe 'dropall'
        Check 'Weggewischt am Handy: weg am PC' (Wait-Until { (Shown).Count -eq 0 } 10)
        # The lock screen. That it shows no notifications at all says nothing about a single one; hiding one kind of one app does.
        Shell 'settings put secure lock_screen_show_notifications 0' | Out-Null
        Do-Probe 'post|Familie=Ohne Sperrbildschirm'
        Check 'Der Sperrbildschirm zeigt gar keine Mitteilungen: am PC kommen sie trotzdem an' (Wait-Until { (Shown) -match 'Ohne Sperrbildschirm' } 10) "$((Shown) -join ' / ')"
        Shell 'settings put secure lock_screen_show_notifications 1; locksettings set-pin 1470' | Out-Null
        Shell "am start -W -a android.settings.CHANNEL_NOTIFICATION_SETTINGS --es android.provider.extra.APP_PACKAGE $probe --es android.provider.extra.CHANNEL_ID hidden" | Out-Null
        # The choice is there only with a safe lock screen, so the phone has a PIN for a moment; it stands further down.
        Shell 'input swipe 500 1900 500 500 300; input swipe 500 1900 500 500 300' | Out-Null
        Start-Sleep 1
        $hides = (Tap @('Lock screen', 'Sperrbildschirm') 10) -and (Tap @('Don', 'Keine Benachrichtigungen', 'Benachrichtigungen nicht') 6 -Prefix)
        if (-not $hides) { Shot (Join-Path $run 'sperrbildschirm.png') }
        Shell 'locksettings clear --old 1470; input keyevent KEYCODE_HOME' | Out-Null
        Pc '/clear' | Out-Null
        Do-Probe 'post|hidden|Oma=Danach'
        $after = Wait-Until { (Shown) -match 'Danach' } 10
        Check 'Für eine App auf dem Sperrbildschirm ausgeblendet: bleibt auf dem Handy' ($hides -and $after -and (Pc '/log') -notmatch 'GEHEIM') "ausgeblendet $hides, danach gesendet $after"
        Do-Probe 'dropall'
        # Another user's notifications (a work profile) are looked at as well where the image lets one be made.
        $made = Shell 'pm create-user --profileOf 0 --managed Work'
        if ($made -match 'user id (\d+)') {
            $work = $Matches[1]
            Shell "am start-user -w $work" | Out-Null
            Shell "pm install-existing --user $work $probe; pm grant --user $work $probe android.permission.POST_NOTIFICATIONS" | Out-Null
            Pc '/clear' | Out-Null
            # A new profile takes a while: only a notification that is really shown there proves anything.
            $posted = Wait-Until {
                Shell "am start -W --user $work -n $probe/.Probe --es do 'post|GEHEIM=GEHEIM'" | Out-Null
                Start-Sleep 2
                [bool]((Shell 'dumpsys notification --noredact') -match "NotificationRecord.*UserHandle\{$work\}")
            } 40
            Start-Sleep 5
            Check 'Arbeitsprofil: seine Mitteilungen bleiben auf dem Handy' ($posted -and (Pc '/log') -notmatch 'GEHEIM' -and (Shown).Count -eq 0) "dort gezeigt $posted"
            Shell "pm remove-user $work" | Out-Null
        } else { Say "kein Arbeitsprofil möglich: $made" }

        # ---------- a launch from another PC that proves nothing ----------
        # Its addresses fill the fields of the set-up screen; a tap on "Connect" must not send the notifications there.
        # Another place in the emulator's own network, where nobody answers.
        $foreign = "$((Get-WifiAddress) -replace '\d+
        Shell "am start -W -n $AndroidPackage/.OpenFromPc -a $AndroidPackage.OPEN --es url 'http://127.0.0.1:$($Port + 10)/' --es lan 'http://$foreign/'" | Out-Null
        $tapped = (Tap @('Change Wi-Fi address', 'WLAN-Adresse ändern') 90) -and [bool](Find-Node @($foreign) 10) -and (Tap @('Connect', 'Verbinden') 10)
        Start-Sleep 3
        $file = Sharing-File
        Check 'Start von einem fremden PC, dann „Verbinden“: die Mitteilungen gehen weiter nur an den eigenen' ($tapped -and $file -match '"on"' -and $file -notmatch [regex]::Escape($foreign)) "getippt $tapped, fremde Adresse in der Datei $($file -match [regex]::Escape($foreign))"
        Pair-App -Lan | Out-Null
        Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90 | Out-Null

        # ---------- without the app ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 1
        # Android ends only a process it counts as background by now, so this is asked until it does.
        $gone = Wait-Until { Shell "am kill $AndroidPackage" | Out-Null; Start-Sleep 1; -not (Process-Id $AndroidPackage) } 30
        Do-Probe 'post|Oma=Bis gleich'
        Check 'App geschlossen, ihr Prozess weg: Mitteilungen kommen weiter an' ($gone -and (Wait-Until { (Shown) -contains 'Chat|Oma|Bis gleich' } 12)) "Prozess weg $gone"
        Adb @('reverse', '--remove-all') | Out-Null
        Do-Probe 'post|Opa=Ohne Kabel'
        Check 'Ohne Kabel: über das WLAN' (Wait-Until { (Shown) -contains 'Chat|Opa|Ohne Kabel' } 12)
        Shell 'dumpsys battery unplug; input keyevent KEYCODE_SLEEP; dumpsys deviceidle enable; dumpsys deviceidle force-idle' | Out-Null
        $idle = (Shell 'dumpsys deviceidle get deep').Trim()
        Shell "cmd notification post -t 'Doze' doze 'egal'" | Out-Null
        Shell "am start -n $probe/.Probe --es do 'post|Tante=Im Schlaf'" | Out-Null
        $doze = Wait-Until { (Shown) -contains 'Chat|Tante|Im Schlaf' } 25
        Check 'Schlafendes Handy (Doze erzwungen, WLAN): die Mitteilung geht durch' ($doze -and $idle -eq 'IDLE') "Zustand $idle"
        Shell 'dumpsys deviceidle unforce; dumpsys battery reset; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard' | Out-Null
        Set-Cable

        # ---------- the PC says no, goes away, comes back ----------
        Pc "/right?$device,false" | Out-Null
        # The first change after it still goes out (encrypted; the PC refuses it): only the answer tells the phone.
        Do-Probe 'post|Neu=Recht aus'
        $told = Wait-Until { (Pc '/log') -match '(?m)^off ' } 12
        Pc '/clear' | Out-Null
        Do-Probe 'post|Neu2=Recht aus'
        Start-Sleep 5
        Check 'Recht am PC aus: nach der ersten Antwort keine Inhalte mehr' ($told -and (Pc '/log') -notmatch '"app"')
        Open-App
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Check 'Der Bildschirm sagt, wo es am PC eingeschaltet wird' ([bool](Find-Node @('Still off on the PC.', 'Am PC noch aus.') 15 -Prefix))
        Pc "/right?$device,true" | Out-Null
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 11
        Open-App
        Check 'Recht wieder an und die App geöffnet: alles ist wieder da' (Wait-Until { (Shown) -match 'Recht aus' } 15) "$((Shown) -join ' / ')"
        Pc '/restart' | Out-Null
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 11
        Open-App
        Check 'EmberDeck neu gestartet, App geöffnet: die Liste ist wieder da, ohne neue Mitteilung' (Wait-Until { (Shown).Count -ge 3 } 15) "$((Shown).Count)"

        # ---------- the restart after a cable gap meets no listener ----------
        $lost = 0
        $listenerPid = Process-Id "${AndroidPackage}:listener"
        for ($i = 0; $i -lt 5; $i++) {
            $before = Process-Id $AndroidPackage
            Adb @('reverse', '--remove-all') | Out-Null
            Start-Sleep 8
            Do-Probe "post|Gap$i"
            Open-App
            Set-Cable
            $new = Wait-Until { $now = Process-Id $AndroidPackage; $now -and $now -ne $before -and (Front) -match 'MainActivity' } 75
            # The new process must have loaded the page over the cable before the next gap.
            $new = $new -and (Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 40)
            if (-not $new) { $lost++ }
        }
        Check 'Fünfmal Kabel weg und zurück bei laufendem Zuhörer: die App startet neu und steht wieder vorn' ($lost -eq 0) "$lost von 5 ohne App, Zuhörer derselbe Prozess $($listenerPid -eq (Process-Id "${AndroidPackage}:listener"))"
        Check 'Der Neustart traf den Zuhörer nicht' ($listenerPid -and $listenerPid -eq (Process-Id "${AndroidPackage}:listener"))

        # ---------- share files ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Do-Probe "share|$(File-Uri 'Urlaub am See.jpg' 3000000)"
        Check 'Teilen: erst die Frage, mit Name und Größe' ([bool]((Find-Node @('Send to your PC?', 'An deinen PC senden?') 10) -and (Find-Node @('Urlaub am See.jpg') 5 -Prefix)))
        Check 'Vor dem Tipp geht nichts an den PC' ((Received).Count -eq 0 -and (Pc '/requests') -notmatch 'files|/api/session')
        Tap @('Send', 'Senden') | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 30
        $file = @(Received)[0]
        Check 'Eine Datei: Byte für Byte am PC, und erst dann „angekommen“' ([bool]($done -and $file -and $file.size -eq 3000000 -and $file.sha -eq (Pattern-Sha 3000000))) "$($file.name) $($file.size)"
        Check 'Origin geht mit (der PC lehnt sonst ab)' ((Pc '/requests') -match 'POST /api/session 200')
        Check 'Der Prozess für das Teilen ist ein eigener' ([bool](Process-Id "${AndroidPackage}:share"))
        Tap @('Done', 'Fertig') | Out-Null
        Do-Probe "share|$(File-Uri 'a.jpg' 10)|$(File-Uri 'leer.jpg' 0)|$(File-Uri 'ohne Größe.jpg' 700000 '&says=none')|$(File-Uri 'lügt.jpg' 700000 '&says=5')|$(File-Uri 'gone' 5)|$(File-Uri 'f.jpg' 20)"
        Tap @('Send', 'Senden') 10 | Out-Null
        $partly = Find-Node @('Not everything was sent', 'Nicht alles gesendet') 40
        $names = @(Received | ForEach-Object name)
        $right = @(Received | Where-Object { $_.sha -eq (Pattern-Sha $_.size) }).Count
        Check 'Mehrere Dateien: leere, ohne Größe, falsche Größe; eine unlesbare hält die anderen nicht auf und wird genannt' ([bool]($partly -and $names.Count -eq 6 -and $right -eq 6 -and (Find-Node @('“gone” cannot be read on the phone.', '„gone“ lässt sich auf dem Handy nicht lesen.') 5))) "$($names -join ', '), richtig $right; Bildschirm: $(Texts)"
        Tap @('Close', 'Schließen') | Out-Null
        # Hostile: a path of the app's own key file, the app's own authority, another user's pictures, nothing at all.
        $before = (Received).Count
        $prefsPath = "file:///data/data/$AndroidPackage/shared_prefs/emberdeck.xml"
        $refusedAll = $true
        foreach ($bad in $prefsPath, "content://$AndroidPackage.files/x?size=1", 'content://10@media/external/images/media/1', 'http://example.com/x.jpg') {
            Do-Probe "share|$bad"
            if (-not (Find-Node @('There is no file here that EmberDeck can send.', 'Hier ist keine Datei dabei, die EmberDeck senden kann.') 10)) { $refusedAll = $false; Say "angenommen: $bad" }
            Tap @('Close', 'Schließen') | Out-Null
        }
        Check 'Pfade, eigene und fremde Adressen, Netzadressen: nichts davon wird gelesen' ($refusedAll -and (Received).Count -eq $before)
        # The PC goes away in the middle and comes back.
        Do-Probe "share|$(File-Uri 'gross.jpg' 250000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep -Milliseconds 400
        # Still on its way when the PC goes? Otherwise this would prove nothing.
        $during = Pieces
        $before = (Received).Count
        Pc '/away?true' | Out-Null
        $waits = Find-Node @('Connection interrupted. It continues by itself.', 'Verbindung unterbrochen. Geht von selbst weiter.') 15
        if (-not $waits) { Shot (Join-Path $run 'unterbrochen.png') }
        $half = (Received).Count -eq $before
        Pc '/away?false' | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 90
        $big = @(Received | Where-Object name -eq 'gross.jpg')[0]
        Check 'PC mitten im Senden weg und wieder da: geht von selbst weiter, die Datei stimmt' ([bool]($waits -and $half -and $done -and $big.sha -eq (Pattern-Sha 250000000))) "gewartet $([bool]$waits), angekommen $([bool]$done), $($big.size) Bytes, PC weg nach $during Stücken, noch unfertig $half"
        Tap @('Done', 'Fertig') | Out-Null
        # Two ways out: back twice while it is moving, and the button while the PC is away.
        Do-Probe "share|$(File-Uri 'abbruch.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Start-Sleep -Milliseconds 300
        $stays = (Front) -match 'ShareActivity'
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_BACK' | Out-Null
        $back = Wait-Until { (Front) -notmatch 'ShareActivity' } 8
        Do-Probe "share|$(File-Uri 'abbruch2.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Pc '/away?true' | Out-Null
        $button = Tap @('Cancel', 'Abbrechen') 20
        $button = $button -and (Wait-Until { (Front) -notmatch 'ShareActivity' } 8)
        Pc '/away?false' | Out-Null
        Check 'Abbrechen: einmal Zurück ist nur ein Hinweis, zweimal bricht ab, der Knopf auch ohne PC; nichts Halbes kommt an' ($stays -and $back -and $button -and -not (@(Received | ForEach-Object name) -match 'abbruch')) "Hinweis $stays, Zurück $back, Knopf $button"
        # Android builds the window anew when light turns to dark or the text size changes: the same transfer, seen and ended there.
        Shell 'cmd uimode night no' | Out-Null
        Do-Probe "share|$(File-Uri 'nacht.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Shell 'cmd uimode night yes' | Out-Null
        Start-Sleep 2
        $first = Pieces
        $goesOn = Wait-Until { (Pieces) -gt $first } 5
        # Nothing can be read off the screen while the percentage moves, so the PC goes away for the tap on "Cancel".
        Pc '/away?true' | Out-Null
        $same = Find-Node @('Connection interrupted. It continues by itself.', 'Verbindung unterbrochen. Geht von selbst weiter.') 15
        $screen = Texts
        Tap @('Cancel', 'Abbrechen') 5 | Out-Null
        $gone = Wait-Until { (Front) -notmatch 'ShareActivity' } 8
        $then = Pieces
        Pc '/away?false' | Out-Null
        # A transfer nobody sees would find the PC again within some seconds.
        Start-Sleep 12
        $after = Pieces
        Check 'Dunkel geschaltet mitten im Senden: dasselbe Senden steht da, und Abbrechen beendet es' ([bool]($goesOn -and $same -and $gone -and $after -eq $then)) "Stücke $first, nach dem Abbrechen $then und 12 s später $after; Bildschirm: $screen"
        $before = (Received).Count
        Do-Probe "share|$(File-Uri 'abend.jpg' 250000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep -Milliseconds 700
        $size = (Shell 'settings get system font_scale').Trim()
        Shell 'cmd uimode night no; settings put system font_scale 1.3' | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 90
        Shell "cmd uimode night yes; settings put system font_scale $(if ($size -match '^[\d.]+$') { $size } else { '1.0' })" | Out-Null
        Start-Sleep 3
        $still = Find-Node @('Arrived on the PC', 'Am PC angekommen') 5
        $evening = @(Received | Select-Object -Skip $before)
        Check 'Hell, dunkel und Schriftgröße gewechselt: die Datei kommt einmal an, und „angekommen“ bleibt stehen' ([bool]($done -and $still -and $evening.Count -eq 1 -and $evening[0].sha -eq (Pattern-Sha 250000000))) "angekommen $([bool]$done), danach noch da $([bool]$still), $($evening.Count) Datei(en); Bildschirm: $(Texts)"
        Tap @('Done', 'Fertig') | Out-Null
        Shell 'cmd uimode night no' | Out-Null
        Wait-Until { (Front) -notmatch 'ShareActivity' } 8 | Out-Null
        Pc '/files?false' | Out-Null
        Do-Probe "share|$(File-Uri 'recht.jpg' 10)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Check 'Ohne Recht: der Satz sagt, wo es eingeschaltet wird' ([bool](Find-Node @('This device may not send files.', 'Dieses Gerät darf keine Dateien senden.') 15 -Prefix))
        Tap @('Close', 'Schließen') | Out-Null
        Pc '/files?true' | Out-Null
        $time = Measure-Command { Do-Probe "share|$(File-Uri 'tempo.jpg' 200000000)"; Tap @('Send', 'Senden') 10 | Out-Null; Find-Node @('Arrived on the PC', 'Am PC angekommen') 180 | Out-Null }
        Say "200 MB in $([int]$time.TotalSeconds) s über die nachgebaute Verbindung (kein Maß für ein echtes Handy)"
        Tap @('Done', 'Fertig') | Out-Null

        # ---------- files for the page ----------
        $picture = Join-Path $run 'bild.png'
        Add-Type -AssemblyName System.Drawing
        $bitmap = New-Object Drawing.Bitmap 320, 240
        $g = [Drawing.Graphics]::FromImage($bitmap); $g.Clear([Drawing.Color]::Teal); $g.FillEllipse([Drawing.Brushes]::Gold, 60, 40, 180, 150); $g.Dispose()
        $bitmap.Save($picture, [Drawing.Imaging.ImageFormat]::Png); $bitmap.Dispose()
        Adb @('push', $picture, '/sdcard/Pictures/bild.png') | Out-Null
        Shell 'am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/bild.png; content call --method scan_volume --uri content://media --arg external_primary' | Out-Null
        $sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $picture).Hash.ToLowerInvariant()
        Open-App
        Wait-Until { (Page 'document.readyState') -eq 'complete' } 30 | Out-Null
        function Tap-Input([string]$id) {
            $at = Page "(() => { const r = document.getElementById('$id').getBoundingClientRect(); return { x: (r.left + Math.min(60, r.width / 2)) * devicePixelRatio, y: (r.top + r.height / 2) * devicePixelRatio }; })()"
            Shell "input tap $([int]$at.x) $([int]$at.y)" | Out-Null
            Start-Sleep 3
        }
        Tap-Input 'media'
        $picker = Front
        $photo = $null
        try { $photo = ([xml](Screen)).SelectNodes('//node') | Where-Object { $_.'content-desc' -match '^(Photo|Foto)' } | Select-Object -First 1 } catch { }
        if ($photo) { Tap-Node $photo; Start-Sleep 1; Tap @('Add', 'Hinzufügen', 'Done', 'Fertig') 6 -Prefix | Out-Null }
        Wait-Until { $null -ne (Page 'window.chosen') } 10 | Out-Null
        $chosen = @(Page 'window.chosen')
        Check 'Fotos für die Seite: Androids Fotoauswahl, genau das gewählte Bild kommt an (setAllowContentAccess bleibt aus)' ([bool]($chosen.Count -eq 1 -and $chosen[0].sha -eq $sha)) "Auswahl $picker, $($chosen.Count) Datei(en)"
        Page 'window.chosen = null; true' | Out-Null
        Tap-Input 'media'
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Start-Sleep 2
        Tap-Input 'files'
        $documents = Front
        Check 'Nach einer abgebrochenen Auswahl geht die nächste wieder auf (Dateien: Androids Dateiauswahl)' ($documents -match 'documentsui|DocumentsActivity|PickActivity') $documents
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_BACK' | Out-Null
        Open-App
        $dialogs = Page '(() => { alert("x"); return confirm("y"); })()'
        Check 'Die Seite bekommt keine eigenen Fenster (alert, confirm)' ($dialogs -eq $false)

        # ---------- taking the yes back ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Do-Probe 'dropall'
        Do-Probe 'post|Familie=Noch da'
        Wait-Until { (Shown) -match 'Noch da' } 12 | Out-Null
        Pc '/away?true' | Out-Null
        Open-App
        # The PC is away: the way to the screen is the app's own "PC not reachable".
        $away = Tap $textPc 60
        Check 'PC weg: der Bildschirm „PC nicht erreichbar“ führt zum Ausschalten' $away
        Tap $textOn | Out-Null
        Check 'Ausgeschaltet: der Satz über die 24 Stunden steht da' ([bool](Find-Node @('What is already on the PC disappears', 'Was schon auf dem PC steht') 8 -Prefix))
        Check 'In der Datei bleibt nur der Abschied, keine App' ((Sharing-File) -match '"bye"' -and (Sharing-File) -notmatch '"on"|shareprobe')
        Pc '/clear' | Out-Null
        Pc '/away?false' | Out-Null
        Do-Probe 'post|Familie=GEHEIM nach dem Ausschalten'
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Check 'PC wieder da: der Abschied kommt an, kein Inhalt mehr' ((Wait-Until { (Shown).Count -eq 0 } 30) -and (Pc '/log') -notmatch 'GEHEIM')
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Check 'Danach ist die Datei weg' (Wait-Until { (Sharing-File) -notmatch 'bye' } 10)

        # Android's access taken away: the next opening of the app says goodbye, and nothing else.
        function Switch-On {
            Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
            Find-Node $textPc 10 | Out-Null
            Tap $textOn | Out-Null
            Tap @('Search for an app', 'App suchen') | Out-Null
            Shell 'input text Chat; input keyevent KEYCODE_BACK' | Out-Null
            Start-Sleep 1
            Tap @('Chat') 10 -Class 'CheckedTextView' | Out-Null
            Shell 'input keyevent KEYCODE_BACK' | Out-Null
        }
        Switch-On
        $there = Wait-Until { (Shown).Count -ge 1 } 15
        Shell "cmd notification disallow_listener $listener; input keyevent KEYCODE_HOME" | Out-Null
        Start-Sleep 2
        Pc '/clear' | Out-Null
        Open-App
        Check 'Androids Zugriff entzogen: beim nächsten Öffnen verschwindet alles am PC, sonst wird nichts gesendet' ($there -and (Wait-Until { (Shown).Count -eq 0 } 20) -and (Pc '/log') -notmatch '"app"') "vorher da $there"
        Shell "cmd notification allow_listener $listener" | Out-Null

        # Something that sends one byte a second holds the cable's port while the person switches it off.
        Switch-On
        $there = Wait-Until { (Shown).Count -ge 1 } 15
        # The page is on the cable first, so the app's own check of the cable is what meets it.
        $cable = Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Adb @('reverse', '--remove-all') | Out-Null
        Adb @('reverse', "tcp:$Port", "tcp:$(Pc '/slow')") | Out-Null
        Start-Sleep 2
        Open-App
        $wifi = $cable -and (Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -match '^\d' -and (Page 'location.hostname') -ne '127.0.0.1' } 60)
        Check 'Etwas Fremdes tropft am Kabel: die Seite kommt trotzdem über das WLAN' $wifi "vorher am Kabel $cable; $(Texts)"
        if ($wifi) { Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null }
        Tap $textOn 10 | Out-Null
        Check 'Dabei ausgeschaltet: der Abschied kommt über das WLAN an' ($there -and (Wait-Until { (Shown).Count -eq 0 } 25)) "vorher da $there, jetzt $((Shown).Count)"
        Adb @('reverse', '--remove-all') | Out-Null
        Set-Cable
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90 | Out-Null

        # No room on the phone: switching off must work all the same, and the screen says what became of it.
        Switch-On
        Wait-Until { (Shown).Count -ge 1 } 15 | Out-Null
        $on = (Sharing-File) -match '"on"'
        # A folder where the new file should go: nothing can be written, the old file can still be deleted.
        Shell "run-as $AndroidPackage mkdir -p no_backup/sharing.json.new/x" | Out-Null
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Find-Node $textPc 10 | Out-Null
        Tap $textOn | Out-Null
        $told = Find-Node @('Off. The phone', 'Aus. Der Speicher') 8 -Prefix
        if ($Pictures) { Shot (Join-Path $run 'speicher-voll.png') }
        Check 'Speicher voll, ausgeschaltet: es ist aus, und der Bildschirm sagt, was am PC stehen bleibt' ([bool]($on -and $told -and (Sharing-File) -notmatch '"on"')) "vorher an $on; $(Texts)"
        Shell "run-as $AndroidPackage rm -r no_backup/sharing.json.new; input keyevent KEYCODE_BACK" | Out-Null

        # Another PC: no yes goes along.
        Switch-On
        Wait-Until { (Shown).Count -ge 1 } 15 | Out-Null
        $second = 'bench-' + (New-RandomSecret).Substring(0, 16)
        $secondKey = New-RandomSecret
        Pc "/pair?$second,$secondKey" | Out-Null
        Page "window.EmberDeckApp.saveKey(JSON.stringify({ device: '$second', key: '$secondKey' }))" | Out-Null
        $file = Sharing-File
        Check 'Mit einem anderen PC gekoppelt: das Teilen ist aus, der alte PC bekommt den Abschied' ($file -notmatch '"on"' -and (Wait-Until { (Shown).Count -eq 0 } 20)) ''

        if ($Reboot) {
            Switch-On
            Wait-Until { (Pc "/log") -match 'ok' } 15 | Out-Null
            Adb @('reboot') | Out-Null
            Start-Sleep 15
            Wait-Until { (Shell 'getprop sys.boot_completed').Trim() -eq '1' } 300 | Out-Null
            Start-Sleep 20
            Set-Cable
            Pc '/clear' | Out-Null
            Do-Probe 'post|Familie=Nach dem Neustart'
            Check 'Handy neu gestartet, App nie geöffnet: die Mitteilung kommt an' (Wait-Until { (Pc '/log') -match 'ok .*"app":"Chat"' } 60)
        }
        $crash = Shell "logcat -d -b crash"
        Check 'Kein Absturz der App in diesem Lauf' ($crash -notmatch "Process: $([regex]::Escape($AndroidPackage))") (($crash -split "`n" | Where-Object { $_ -match 'Exception' } | Select-Object -First 1))
        $logcat = Shell 'logcat -d'
        Check 'Kein Text einer Mitteilung und kein Schlüssel im Protokoll des Handys (Prozesse der App)' (-not (($logcat -split "`n") | Where-Object { $_ -match 'EmberDeck' -and $_ -match 'GEHEIM|Essen um sieben' }))
    }

    if ($Pictures) { . (Join-Path $PSScriptRoot 'Get-AndroidPictures.ps1') }
} catch {
    Check 'Ablauf' $false "$($_.Exception.Message) (Zeile $($_.InvocationInfo.ScriptLineNumber))"
} finally {
    if ($serial -and @($results | Where-Object { -not $_.ok }).Count) {
        [IO.File]::WriteAllText((Join-Path $run 'app-trace.txt'), (Shell 'logcat -d -s EmberDeckApp:D AndroidRuntime:E ShareProbe:I'), $utf8)
        [IO.File]::WriteAllText((Join-Path $run 'screen.xml'), (Screen), $utf8)
        Shot (Join-Path $run 'last.png')
        Say "Protokoll und letztes Bild: $run"
    }
    if ($fakePc -and -not $fakePc.HasExited) { Stop-Process -Id $fakePc.Id -Force -ErrorAction SilentlyContinue }
    if ($serial) {
        Shell 'settings put system font_scale 1.0; cmd uimode night no; wm size reset; wm density reset; wm user-rotation lock 0; wm fixed-to-user-rotation default' | Out-Null
        foreach ($p in $probe, $AndroidPackage) { Invoke-Tool $adbExe @('-s', $serial, 'uninstall', $p) -AllowFailure -Quiet | Out-Null }
        Invoke-Tool $adbExe @('-s', $serial, 'reverse', '--remove-all') -AllowFailure -Quiet | Out-Null
        Invoke-Tool $adbExe @('-s', $serial, 'forward', '--remove-all') -AllowFailure -Quiet | Out-Null
        if ($startedEmulator -and -not $KeepEmulator) {
            Invoke-Tool $adbExe @('-s', $serial, 'emu', 'kill') -AllowFailure -Quiet | Out-Null
            # It stays in adb's list for some seconds: a run started right now would take it for a running one.
            Wait-Until { -not ((Invoke-Tool $adbExe @('devices') -Quiet) -match [regex]::Escape($serial)) } 60 | Out-Null
            Say 'Emulator beendet'
        }
    }
    foreach ($leftover in 'probe', 'pc', 'received', 'page.html') { Remove-Item -LiteralPath (Join-Path $run $leftover) -Recurse -Force -ErrorAction SilentlyContinue }
}
$failed = @($results | Where-Object { -not $_.ok })
if ($failed.Count) { Write-Host "FAIL – $($failed.Count) von $($results.Count) Prüfungen ($run)" -ForegroundColor Red; exit 1 }
Write-Host "PASS – $($results.Count) Prüfungen ($run)" -ForegroundColor Green
exit 0
, '77'):$($Port + 10)"
        Shell "am start -W -n $AndroidPackage/.OpenFromPc -a $AndroidPackage.OPEN --es url 'http://127.0.0.1:$($Port + 10)/' --es lan 'http://$foreign/'" | Out-Null
        $tapped = (Tap @('Change Wi-Fi address', 'WLAN-Adresse ändern') 90) -and [bool](Find-Node @($foreign) 10) -and (Tap @('Connect', 'Verbinden') 10)
        Start-Sleep 3
        $file = Sharing-File
        Check 'Start von einem fremden PC, dann „Verbinden“: die Mitteilungen gehen weiter nur an den eigenen' ($tapped -and $file -match '"on"' -and $file -notmatch [regex]::Escape($foreign)) "getippt $tapped, fremde Adresse in der Datei $($file -match [regex]::Escape($foreign))"
        Pair-App -Lan | Out-Null
        Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90 | Out-Null

        # ---------- without the app ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 1
        # Android ends only a process it counts as background by now, so this is asked until it does.
        $gone = Wait-Until { Shell "am kill $AndroidPackage" | Out-Null; Start-Sleep 1; -not (Process-Id $AndroidPackage) } 30
        Do-Probe 'post|Oma=Bis gleich'
        Check 'App geschlossen, ihr Prozess weg: Mitteilungen kommen weiter an' ($gone -and (Wait-Until { (Shown) -contains 'Chat|Oma|Bis gleich' } 12)) "Prozess weg $gone"
        Adb @('reverse', '--remove-all') | Out-Null
        Do-Probe 'post|Opa=Ohne Kabel'
        Check 'Ohne Kabel: über das WLAN' (Wait-Until { (Shown) -contains 'Chat|Opa|Ohne Kabel' } 12)
        Shell 'dumpsys battery unplug; input keyevent KEYCODE_SLEEP; dumpsys deviceidle enable; dumpsys deviceidle force-idle' | Out-Null
        $idle = (Shell 'dumpsys deviceidle get deep').Trim()
        Shell "cmd notification post -t 'Doze' doze 'egal'" | Out-Null
        Shell "am start -n $probe/.Probe --es do 'post|Tante=Im Schlaf'" | Out-Null
        $doze = Wait-Until { (Shown) -contains 'Chat|Tante|Im Schlaf' } 25
        Check 'Schlafendes Handy (Doze erzwungen, WLAN): die Mitteilung geht durch' ($doze -and $idle -eq 'IDLE') "Zustand $idle"
        Shell 'dumpsys deviceidle unforce; dumpsys battery reset; input keyevent KEYCODE_WAKEUP; wm dismiss-keyguard' | Out-Null
        Set-Cable

        # ---------- the PC says no, goes away, comes back ----------
        Pc "/right?$device,false" | Out-Null
        # The first change after it still goes out (encrypted; the PC refuses it): only the answer tells the phone.
        Do-Probe 'post|Neu=Recht aus'
        $told = Wait-Until { (Pc '/log') -match '(?m)^off ' } 12
        Pc '/clear' | Out-Null
        Do-Probe 'post|Neu2=Recht aus'
        Start-Sleep 5
        Check 'Recht am PC aus: nach der ersten Antwort keine Inhalte mehr' ($told -and (Pc '/log') -notmatch '"app"')
        Open-App
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Check 'Der Bildschirm sagt, wo es am PC eingeschaltet wird' ([bool](Find-Node @('Still off on the PC.', 'Am PC noch aus.') 15 -Prefix))
        Pc "/right?$device,true" | Out-Null
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 11
        Open-App
        Check 'Recht wieder an und die App geöffnet: alles ist wieder da' (Wait-Until { (Shown) -match 'Recht aus' } 15) "$((Shown) -join ' / ')"
        Pc '/restart' | Out-Null
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Start-Sleep 11
        Open-App
        Check 'EmberDeck neu gestartet, App geöffnet: die Liste ist wieder da, ohne neue Mitteilung' (Wait-Until { (Shown).Count -ge 3 } 15) "$((Shown).Count)"

        # ---------- the restart after a cable gap meets no listener ----------
        $lost = 0
        $listenerPid = Process-Id "${AndroidPackage}:listener"
        for ($i = 0; $i -lt 5; $i++) {
            $before = Process-Id $AndroidPackage
            Adb @('reverse', '--remove-all') | Out-Null
            Start-Sleep 8
            Do-Probe "post|Gap$i"
            Open-App
            Set-Cable
            $new = Wait-Until { $now = Process-Id $AndroidPackage; $now -and $now -ne $before -and (Front) -match 'MainActivity' } 75
            # The new process must have loaded the page over the cable before the next gap.
            $new = $new -and (Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 40)
            if (-not $new) { $lost++ }
        }
        Check 'Fünfmal Kabel weg und zurück bei laufendem Zuhörer: die App startet neu und steht wieder vorn' ($lost -eq 0) "$lost von 5 ohne App, Zuhörer derselbe Prozess $($listenerPid -eq (Process-Id "${AndroidPackage}:listener"))"
        Check 'Der Neustart traf den Zuhörer nicht' ($listenerPid -and $listenerPid -eq (Process-Id "${AndroidPackage}:listener"))

        # ---------- share files ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Do-Probe "share|$(File-Uri 'Urlaub am See.jpg' 3000000)"
        Check 'Teilen: erst die Frage, mit Name und Größe' ([bool]((Find-Node @('Send to your PC?', 'An deinen PC senden?') 10) -and (Find-Node @('Urlaub am See.jpg') 5 -Prefix)))
        Check 'Vor dem Tipp geht nichts an den PC' ((Received).Count -eq 0 -and (Pc '/requests') -notmatch 'files|/api/session')
        Tap @('Send', 'Senden') | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 30
        $file = @(Received)[0]
        Check 'Eine Datei: Byte für Byte am PC, und erst dann „angekommen“' ([bool]($done -and $file -and $file.size -eq 3000000 -and $file.sha -eq (Pattern-Sha 3000000))) "$($file.name) $($file.size)"
        Check 'Origin geht mit (der PC lehnt sonst ab)' ((Pc '/requests') -match 'POST /api/session 200')
        Check 'Der Prozess für das Teilen ist ein eigener' ([bool](Process-Id "${AndroidPackage}:share"))
        Tap @('Done', 'Fertig') | Out-Null
        Do-Probe "share|$(File-Uri 'a.jpg' 10)|$(File-Uri 'leer.jpg' 0)|$(File-Uri 'ohne Größe.jpg' 700000 '&says=none')|$(File-Uri 'lügt.jpg' 700000 '&says=5')|$(File-Uri 'gone' 5)|$(File-Uri 'f.jpg' 20)"
        Tap @('Send', 'Senden') 10 | Out-Null
        $partly = Find-Node @('Not everything was sent', 'Nicht alles gesendet') 40
        $names = @(Received | ForEach-Object name)
        $right = @(Received | Where-Object { $_.sha -eq (Pattern-Sha $_.size) }).Count
        Check 'Mehrere Dateien: leere, ohne Größe, falsche Größe; eine unlesbare hält die anderen nicht auf und wird genannt' ([bool]($partly -and $names.Count -eq 6 -and $right -eq 6 -and (Find-Node @('“gone” cannot be read on the phone.', '„gone“ lässt sich auf dem Handy nicht lesen.') 5))) "$($names -join ', '), richtig $right; Bildschirm: $(Texts)"
        Tap @('Close', 'Schließen') | Out-Null
        # Hostile: a path of the app's own key file, the app's own authority, another user's pictures, nothing at all.
        $before = (Received).Count
        $prefsPath = "file:///data/data/$AndroidPackage/shared_prefs/emberdeck.xml"
        $refusedAll = $true
        foreach ($bad in $prefsPath, "content://$AndroidPackage.files/x?size=1", 'content://10@media/external/images/media/1', 'http://example.com/x.jpg') {
            Do-Probe "share|$bad"
            if (-not (Find-Node @('There is no file here that EmberDeck can send.', 'Hier ist keine Datei dabei, die EmberDeck senden kann.') 10)) { $refusedAll = $false; Say "angenommen: $bad" }
            Tap @('Close', 'Schließen') | Out-Null
        }
        Check 'Pfade, eigene und fremde Adressen, Netzadressen: nichts davon wird gelesen' ($refusedAll -and (Received).Count -eq $before)
        # The PC goes away in the middle and comes back.
        Do-Probe "share|$(File-Uri 'gross.jpg' 250000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep -Milliseconds 400
        # Still on its way when the PC goes? Otherwise this would prove nothing.
        $during = Pieces
        $before = (Received).Count
        Pc '/away?true' | Out-Null
        $waits = Find-Node @('Connection interrupted. It continues by itself.', 'Verbindung unterbrochen. Geht von selbst weiter.') 15
        if (-not $waits) { Shot (Join-Path $run 'unterbrochen.png') }
        $half = (Received).Count -eq $before
        Pc '/away?false' | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 90
        $big = @(Received | Where-Object name -eq 'gross.jpg')[0]
        Check 'PC mitten im Senden weg und wieder da: geht von selbst weiter, die Datei stimmt' ([bool]($waits -and $half -and $done -and $big.sha -eq (Pattern-Sha 250000000))) "gewartet $([bool]$waits), angekommen $([bool]$done), $($big.size) Bytes, PC weg nach $during Stücken, noch unfertig $half"
        Tap @('Done', 'Fertig') | Out-Null
        # Two ways out: back twice while it is moving, and the button while the PC is away.
        Do-Probe "share|$(File-Uri 'abbruch.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Start-Sleep -Milliseconds 300
        $stays = (Front) -match 'ShareActivity'
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_BACK' | Out-Null
        $back = Wait-Until { (Front) -notmatch 'ShareActivity' } 8
        Do-Probe "share|$(File-Uri 'abbruch2.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Pc '/away?true' | Out-Null
        $button = Tap @('Cancel', 'Abbrechen') 20
        $button = $button -and (Wait-Until { (Front) -notmatch 'ShareActivity' } 8)
        Pc '/away?false' | Out-Null
        Check 'Abbrechen: einmal Zurück ist nur ein Hinweis, zweimal bricht ab, der Knopf auch ohne PC; nichts Halbes kommt an' ($stays -and $back -and $button -and -not (@(Received | ForEach-Object name) -match 'abbruch')) "Hinweis $stays, Zurück $back, Knopf $button"
        # Android builds the window anew when light turns to dark or the text size changes: the same transfer, seen and ended there.
        Shell 'cmd uimode night no' | Out-Null
        Do-Probe "share|$(File-Uri 'nacht.jpg' 900000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep 1
        Shell 'cmd uimode night yes' | Out-Null
        Start-Sleep 2
        $first = Pieces
        $goesOn = Wait-Until { (Pieces) -gt $first } 5
        # Nothing can be read off the screen while the percentage moves, so the PC goes away for the tap on "Cancel".
        Pc '/away?true' | Out-Null
        $same = Find-Node @('Connection interrupted. It continues by itself.', 'Verbindung unterbrochen. Geht von selbst weiter.') 15
        $screen = Texts
        Tap @('Cancel', 'Abbrechen') 5 | Out-Null
        $gone = Wait-Until { (Front) -notmatch 'ShareActivity' } 8
        $then = Pieces
        Pc '/away?false' | Out-Null
        # A transfer nobody sees would find the PC again within some seconds.
        Start-Sleep 12
        $after = Pieces
        Check 'Dunkel geschaltet mitten im Senden: dasselbe Senden steht da, und Abbrechen beendet es' ([bool]($goesOn -and $same -and $gone -and $after -eq $then)) "Stücke $first, nach dem Abbrechen $then und 12 s später $after; Bildschirm: $screen"
        $before = (Received).Count
        Do-Probe "share|$(File-Uri 'abend.jpg' 250000000)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Start-Sleep -Milliseconds 700
        $size = (Shell 'settings get system font_scale').Trim()
        Shell 'cmd uimode night no; settings put system font_scale 1.3' | Out-Null
        $done = Find-Node @('Arrived on the PC', 'Am PC angekommen') 90
        Shell "cmd uimode night yes; settings put system font_scale $(if ($size -match '^[\d.]+$') { $size } else { '1.0' })" | Out-Null
        Start-Sleep 3
        $still = Find-Node @('Arrived on the PC', 'Am PC angekommen') 5
        $evening = @(Received | Select-Object -Skip $before)
        Check 'Hell, dunkel und Schriftgröße gewechselt: die Datei kommt einmal an, und „angekommen“ bleibt stehen' ([bool]($done -and $still -and $evening.Count -eq 1 -and $evening[0].sha -eq (Pattern-Sha 250000000))) "angekommen $([bool]$done), danach noch da $([bool]$still), $($evening.Count) Datei(en); Bildschirm: $(Texts)"
        Tap @('Done', 'Fertig') | Out-Null
        Shell 'cmd uimode night no' | Out-Null
        Wait-Until { (Front) -notmatch 'ShareActivity' } 8 | Out-Null
        Pc '/files?false' | Out-Null
        Do-Probe "share|$(File-Uri 'recht.jpg' 10)"
        Tap @('Send', 'Senden') 10 | Out-Null
        Check 'Ohne Recht: der Satz sagt, wo es eingeschaltet wird' ([bool](Find-Node @('This device may not send files.', 'Dieses Gerät darf keine Dateien senden.') 15 -Prefix))
        Tap @('Close', 'Schließen') | Out-Null
        Pc '/files?true' | Out-Null
        $time = Measure-Command { Do-Probe "share|$(File-Uri 'tempo.jpg' 200000000)"; Tap @('Send', 'Senden') 10 | Out-Null; Find-Node @('Arrived on the PC', 'Am PC angekommen') 180 | Out-Null }
        Say "200 MB in $([int]$time.TotalSeconds) s über die nachgebaute Verbindung (kein Maß für ein echtes Handy)"
        Tap @('Done', 'Fertig') | Out-Null

        # ---------- files for the page ----------
        $picture = Join-Path $run 'bild.png'
        Add-Type -AssemblyName System.Drawing
        $bitmap = New-Object Drawing.Bitmap 320, 240
        $g = [Drawing.Graphics]::FromImage($bitmap); $g.Clear([Drawing.Color]::Teal); $g.FillEllipse([Drawing.Brushes]::Gold, 60, 40, 180, 150); $g.Dispose()
        $bitmap.Save($picture, [Drawing.Imaging.ImageFormat]::Png); $bitmap.Dispose()
        Adb @('push', $picture, '/sdcard/Pictures/bild.png') | Out-Null
        Shell 'am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/bild.png; content call --method scan_volume --uri content://media --arg external_primary' | Out-Null
        $sha = (Get-FileHash -Algorithm SHA256 -LiteralPath $picture).Hash.ToLowerInvariant()
        Open-App
        Wait-Until { (Page 'document.readyState') -eq 'complete' } 30 | Out-Null
        function Tap-Input([string]$id) {
            $at = Page "(() => { const r = document.getElementById('$id').getBoundingClientRect(); return { x: (r.left + Math.min(60, r.width / 2)) * devicePixelRatio, y: (r.top + r.height / 2) * devicePixelRatio }; })()"
            Shell "input tap $([int]$at.x) $([int]$at.y)" | Out-Null
            Start-Sleep 3
        }
        Tap-Input 'media'
        $picker = Front
        $photo = $null
        try { $photo = ([xml](Screen)).SelectNodes('//node') | Where-Object { $_.'content-desc' -match '^(Photo|Foto)' } | Select-Object -First 1 } catch { }
        if ($photo) { Tap-Node $photo; Start-Sleep 1; Tap @('Add', 'Hinzufügen', 'Done', 'Fertig') 6 -Prefix | Out-Null }
        Wait-Until { $null -ne (Page 'window.chosen') } 10 | Out-Null
        $chosen = @(Page 'window.chosen')
        Check 'Fotos für die Seite: Androids Fotoauswahl, genau das gewählte Bild kommt an (setAllowContentAccess bleibt aus)' ([bool]($chosen.Count -eq 1 -and $chosen[0].sha -eq $sha)) "Auswahl $picker, $($chosen.Count) Datei(en)"
        Page 'window.chosen = null; true' | Out-Null
        Tap-Input 'media'
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Start-Sleep 2
        Tap-Input 'files'
        $documents = Front
        Check 'Nach einer abgebrochenen Auswahl geht die nächste wieder auf (Dateien: Androids Dateiauswahl)' ($documents -match 'documentsui|DocumentsActivity|PickActivity') $documents
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_BACK' | Out-Null
        Open-App
        $dialogs = Page '(() => { alert("x"); return confirm("y"); })()'
        Check 'Die Seite bekommt keine eigenen Fenster (alert, confirm)' ($dialogs -eq $false)

        # ---------- taking the yes back ----------
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Do-Probe 'dropall'
        Do-Probe 'post|Familie=Noch da'
        Wait-Until { (Shown) -match 'Noch da' } 12 | Out-Null
        Pc '/away?true' | Out-Null
        Open-App
        # The PC is away: the way to the screen is the app's own "PC not reachable".
        $away = Tap $textPc 60
        Check 'PC weg: der Bildschirm „PC nicht erreichbar“ führt zum Ausschalten' $away
        Tap $textOn | Out-Null
        Check 'Ausgeschaltet: der Satz über die 24 Stunden steht da' ([bool](Find-Node @('What is already on the PC disappears', 'Was schon auf dem PC steht') 8 -Prefix))
        Check 'In der Datei bleibt nur der Abschied, keine App' ((Sharing-File) -match '"bye"' -and (Sharing-File) -notmatch '"on"|shareprobe')
        Pc '/clear' | Out-Null
        Pc '/away?false' | Out-Null
        Do-Probe 'post|Familie=GEHEIM nach dem Ausschalten'
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Check 'PC wieder da: der Abschied kommt an, kein Inhalt mehr' ((Wait-Until { (Shown).Count -eq 0 } 30) -and (Pc '/log') -notmatch 'GEHEIM')
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Check 'Danach ist die Datei weg' (Wait-Until { (Sharing-File) -notmatch 'bye' } 10)

        # Android's access taken away: the next opening of the app says goodbye, and nothing else.
        function Switch-On {
            Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
            Find-Node $textPc 10 | Out-Null
            Tap $textOn | Out-Null
            Tap @('Search for an app', 'App suchen') | Out-Null
            Shell 'input text Chat; input keyevent KEYCODE_BACK' | Out-Null
            Start-Sleep 1
            Tap @('Chat') 10 -Class 'CheckedTextView' | Out-Null
            Shell 'input keyevent KEYCODE_BACK' | Out-Null
        }
        Switch-On
        $there = Wait-Until { (Shown).Count -ge 1 } 15
        Shell "cmd notification disallow_listener $listener; input keyevent KEYCODE_HOME" | Out-Null
        Start-Sleep 2
        Pc '/clear' | Out-Null
        Open-App
        Check 'Androids Zugriff entzogen: beim nächsten Öffnen verschwindet alles am PC, sonst wird nichts gesendet' ($there -and (Wait-Until { (Shown).Count -eq 0 } 20) -and (Pc '/log') -notmatch '"app"') "vorher da $there"
        Shell "cmd notification allow_listener $listener" | Out-Null

        # Something that sends one byte a second holds the cable's port while the person switches it off.
        Switch-On
        $there = Wait-Until { (Shown).Count -ge 1 } 15
        # The page is on the cable first, so the app's own check of the cable is what meets it.
        $cable = Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90
        Shell 'input keyevent KEYCODE_HOME' | Out-Null
        Adb @('reverse', '--remove-all') | Out-Null
        Adb @('reverse', "tcp:$Port", "tcp:$(Pc '/slow')") | Out-Null
        Start-Sleep 2
        Open-App
        $wifi = $cable -and (Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -match '^\d' -and (Page 'location.hostname') -ne '127.0.0.1' } 60)
        Check 'Etwas Fremdes tropft am Kabel: die Seite kommt trotzdem über das WLAN' $wifi "vorher am Kabel $cable; $(Texts)"
        if ($wifi) { Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null }
        Tap $textOn 10 | Out-Null
        Check 'Dabei ausgeschaltet: der Abschied kommt über das WLAN an' ($there -and (Wait-Until { (Shown).Count -eq 0 } 25)) "vorher da $there, jetzt $((Shown).Count)"
        Adb @('reverse', '--remove-all') | Out-Null
        Set-Cable
        Shell 'input keyevent KEYCODE_BACK; input keyevent KEYCODE_HOME' | Out-Null
        Open-App
        Wait-Until { (Page '(document.readyState === "complete" && location.hostname)') -eq '127.0.0.1' } 90 | Out-Null

        # No room on the phone: switching off must work all the same, and the screen says what became of it.
        Switch-On
        Wait-Until { (Shown).Count -ge 1 } 15 | Out-Null
        $on = (Sharing-File) -match '"on"'
        # A folder where the new file should go: nothing can be written, the old file can still be deleted.
        Shell "run-as $AndroidPackage mkdir -p no_backup/sharing.json.new/x" | Out-Null
        Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
        Find-Node $textPc 10 | Out-Null
        Tap $textOn | Out-Null
        $told = Find-Node @('Off. The phone', 'Aus. Der Speicher') 8 -Prefix
        if ($Pictures) { Shot (Join-Path $run 'speicher-voll.png') }
        Check 'Speicher voll, ausgeschaltet: es ist aus, und der Bildschirm sagt, was am PC stehen bleibt' ([bool]($on -and $told -and (Sharing-File) -notmatch '"on"')) "vorher an $on; $(Texts)"
        Shell "run-as $AndroidPackage rm -r no_backup/sharing.json.new; input keyevent KEYCODE_BACK" | Out-Null

        # Another PC: no yes goes along.
        Switch-On
        Wait-Until { (Shown).Count -ge 1 } 15 | Out-Null
        $second = 'bench-' + (New-RandomSecret).Substring(0, 16)
        $secondKey = New-RandomSecret
        Pc "/pair?$second,$secondKey" | Out-Null
        Page "window.EmberDeckApp.saveKey(JSON.stringify({ device: '$second', key: '$secondKey' }))" | Out-Null
        $file = Sharing-File
        Check 'Mit einem anderen PC gekoppelt: das Teilen ist aus, der alte PC bekommt den Abschied' ($file -notmatch '"on"' -and (Wait-Until { (Shown).Count -eq 0 } 20)) ''

        if ($Reboot) {
            Switch-On
            Wait-Until { (Pc "/log") -match 'ok' } 15 | Out-Null
            Adb @('reboot') | Out-Null
            Start-Sleep 15
            Wait-Until { (Shell 'getprop sys.boot_completed').Trim() -eq '1' } 300 | Out-Null
            Start-Sleep 20
            Set-Cable
            Pc '/clear' | Out-Null
            Do-Probe 'post|Familie=Nach dem Neustart'
            Check 'Handy neu gestartet, App nie geöffnet: die Mitteilung kommt an' (Wait-Until { (Pc '/log') -match 'ok .*"app":"Chat"' } 60)
        }
        $crash = Shell "logcat -d -b crash"
        Check 'Kein Absturz der App in diesem Lauf' ($crash -notmatch "Process: $([regex]::Escape($AndroidPackage))") (($crash -split "`n" | Where-Object { $_ -match 'Exception' } | Select-Object -First 1))
        $logcat = Shell 'logcat -d'
        Check 'Kein Text einer Mitteilung und kein Schlüssel im Protokoll des Handys (Prozesse der App)' (-not (($logcat -split "`n") | Where-Object { $_ -match 'EmberDeck' -and $_ -match 'GEHEIM|Essen um sieben' }))
    }

    if ($Pictures) { . (Join-Path $PSScriptRoot 'Get-AndroidPictures.ps1') }
} catch {
    Check 'Ablauf' $false "$($_.Exception.Message) (Zeile $($_.InvocationInfo.ScriptLineNumber))"
} finally {
    if ($serial -and @($results | Where-Object { -not $_.ok }).Count) {
        [IO.File]::WriteAllText((Join-Path $run 'app-trace.txt'), (Shell 'logcat -d -s EmberDeckApp:D AndroidRuntime:E ShareProbe:I'), $utf8)
        [IO.File]::WriteAllText((Join-Path $run 'screen.xml'), (Screen), $utf8)
        Shot (Join-Path $run 'last.png')
        Say "Protokoll und letztes Bild: $run"
    }
    if ($fakePc -and -not $fakePc.HasExited) { Stop-Process -Id $fakePc.Id -Force -ErrorAction SilentlyContinue }
    if ($serial) {
        Shell 'settings put system font_scale 1.0; cmd uimode night no; wm size reset; wm density reset; wm user-rotation lock 0; wm fixed-to-user-rotation default' | Out-Null
        foreach ($p in $probe, $AndroidPackage) { Invoke-Tool $adbExe @('-s', $serial, 'uninstall', $p) -AllowFailure -Quiet | Out-Null }
        Invoke-Tool $adbExe @('-s', $serial, 'reverse', '--remove-all') -AllowFailure -Quiet | Out-Null
        Invoke-Tool $adbExe @('-s', $serial, 'forward', '--remove-all') -AllowFailure -Quiet | Out-Null
        if ($startedEmulator -and -not $KeepEmulator) {
            Invoke-Tool $adbExe @('-s', $serial, 'emu', 'kill') -AllowFailure -Quiet | Out-Null
            # It stays in adb's list for some seconds: a run started right now would take it for a running one.
            Wait-Until { -not ((Invoke-Tool $adbExe @('devices') -Quiet) -match [regex]::Escape($serial)) } 60 | Out-Null
            Say 'Emulator beendet'
        }
    }
    foreach ($leftover in 'probe', 'pc', 'received', 'page.html') { Remove-Item -LiteralPath (Join-Path $run $leftover) -Recurse -Force -ErrorAction SilentlyContinue }
}
$failed = @($results | Where-Object { -not $_.ok })
if ($failed.Count) { Write-Host "FAIL – $($failed.Count) von $($results.Count) Prüfungen ($run)" -ForegroundColor Red; exit 1 }
Write-Host "PASS – $($results.Count) Prüfungen ($run)" -ForegroundColor Green
exit 0

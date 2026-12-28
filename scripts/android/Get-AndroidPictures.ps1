# Pictures of the Android app's own screens (part of Test-AndroidShare.ps1 -Pictures <folder>, which dot-sources this file
# with its emulator, test app and stand-in PC): every state in light and dark, German and English, on a small and an
# ordinary phone, turned, on a tablet and with large text. One file per picture plus one sheet per state. Demo data only.
Add-Type -AssemblyName System.Drawing
New-Item -ItemType Directory -Force $Pictures | Out-Null
Get-ChildItem -LiteralPath $Pictures -Filter *.png | Remove-Item -Force

# name; pixels; density; night; language; text size; rotation. In dp: 412 x 915, 360 x 640, 800 x 1280.
$phone = @('1080x2400', 420); $small = @('720x1280', 320); $tablet = @('1600x2560', 320)
$looks = @(
    @('phone-light-en', $phone, 'no', 'en-US', '1.0', 0), @('phone-dark-de', $phone, 'yes', 'de-DE', '1.0', 0),
    @('small-dark-en', $small, 'yes', 'en-US', '1.0', 0), @('small-light-de', $small, 'no', 'de-DE', '1.0', 0),
    @('small-dark-de-140', $small, 'yes', 'de-DE', '1.4', 0), @('small-light-de-200', $small, 'no', 'de-DE', '2.0', 0),
    @('small-light-de-turned', $small, 'no', 'de-DE', '1.0', 1), @('phone-dark-de-turned-140', $phone, 'yes', 'de-DE', '1.4', 1),
    @('tablet-light-de', $tablet, 'no', 'de-DE', '1.0', 0), @('tablet-dark-en-turned', $tablet, 'yes', 'en-US', '1.0', 1)
)
# The home screen sets the rotation back to upright when it comes to the front, and now and then it stays so: held here.
function Set-Look($look) {
    Shell "wm size $($look[1][0]); wm density $($look[1][1]); cmd uimode night $($look[2]); settings put system font_scale $($look[4]); wm user-rotation lock $($look[5]); wm fixed-to-user-rotation $(if ($look[5]) { 'enabled' } else { 'default' }); cmd locale set-app-locales $AndroidPackage --locales $($look[3])" | Out-Null
    Start-Sleep 2
}
# A picture says itself whether the screen was turned: a phone that stayed upright must not count as looked at turned.
function Take([string]$state, [string]$look) {
    Start-Sleep -Milliseconds 700
    $file = Join-Path $Pictures "$state--$look.png"
    Shot $file
    $image = [Drawing.Image]::FromFile($file)
    try { $wide = $image.Width -gt $image.Height } finally { $image.Dispose() }
    if ($wide -ne ($look -like '*turned*')) { Check "Bild: $state, $look steht richtig herum" $false }
}
function Open-Setup {
    Shell "input keyevent KEYCODE_HOME" | Out-Null
    Open-App
    if (-not (Wait-Until { (Page 'typeof window.EmberDeckApp') -eq 'object' } 30)) { Say 'keine Seite'; return $false }
    Page 'window.EmberDeckApp.openNotificationSetup(); true' | Out-Null
    return [bool](Find-Node $textPc 12)
}
# The app somebody shares from; the launcher itself never turns, so for the turned looks Android's settings lie below.
function Go-Below($look) {
    Shell 'input keyevent KEYCODE_HOME' | Out-Null
    if ($look[5]) { Shell 'am start -W -a android.settings.SETTINGS' | Out-Null; Start-Sleep 2 }
}
function Scroll-Down { Shell 'input swipe 300 900 300 250 250' | Out-Null; Start-Sleep -Milliseconds 800 }

# ---------- notifications: off ----------
foreach ($look in $looks) {
    Set-Look $look
    if (Open-Setup) {
        Take 'mitteilungen-1-aus' $look[0]
        Scroll-Down
        Take 'mitteilungen-2-aus-weiter' $look[0]
    } else { Check "Bild: Mitteilungen aus, $($look[0])" $false }
}
# ---------- Android said no ----------
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-light-en', 'small-light-de', 'small-light-de-200' }) {
    Set-Look $look
    if (Open-Setup) {
        Tap $textOn | Out-Null
        Start-Sleep 2
        Shell 'input keyevent KEYCODE_BACK' | Out-Null
        Find-Node $textPc 8 | Out-Null
        Take 'mitteilungen-3-nicht-erlaubt' $look[0]
    }
}
# ---------- on, with apps ----------
Shell "cmd notification allow_listener $listener" | Out-Null
Set-Look $looks[0]
if (Open-Setup) {
    Tap $textOn | Out-Null
    Take 'mitteilungen-4-an-keine-app' $looks[0][0]
    Tap @('Search for an app', 'App suchen') | Out-Null
    Shell 'input text Chat; input keyevent KEYCODE_BACK' | Out-Null
    Start-Sleep 1
    Take 'mitteilungen-5-suche' $looks[0][0]
    Tap @('Chat') 10 -Class 'CheckedTextView' | Out-Null
}
foreach ($look in $looks) {
    Set-Look $look
    if (Open-Setup) {
        Start-Sleep 2
        Take 'mitteilungen-6-an' $look[0]
        Scroll-Down
        Take 'mitteilungen-7-an-weiter' $look[0]
    }
}
Pc "/right?$device,false" | Out-Null
Do-Probe 'post|Familie'
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-dark-de', 'small-dark-en', 'small-light-de-200' }) {
    Set-Look $look
    if (Open-Setup) { Find-Node @('Still off on the PC.', 'Am PC noch aus.') 20 -Prefix | Out-Null; Take 'mitteilungen-8-am-pc-aus' $look[0] }
}
Pc "/right?$device,true" | Out-Null
# ---------- the phone has no room, a fault in the app ----------
Shell "run-as $AndroidPackage cp no_backup/sharing.json no_backup/kept.json" | Out-Null
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-light-en', 'small-dark-de-140', 'small-light-de-200', 'phone-dark-de-turned-140' }) {
    Set-Look $look
    # Every look begins with sharing on and one app chosen, as it was before this part.
    Shell "run-as $AndroidPackage cp no_backup/kept.json no_backup/sharing.json" | Out-Null
    if (-not (Open-Setup)) { Check "Bild: Mitteilungen, $($look[0])" $false; continue }
    Start-Sleep 4
    $block = "run-as $AndroidPackage mkdir no_backup/sharing.json.new"; $free = "run-as $AndroidPackage rmdir no_backup/sharing.json.new"
    # What the listener writes when EmberDeck could not read the app twice.
    Shell "run-as $AndroidPackage sh -c 'echo eyJzdGF0ZSI6ImJhZCJ9 | base64 -d > no_backup/sharing-note.json'" | Out-Null
    if (Find-Node @('Paused because of a fault', 'Wegen eines Fehlers') 8 -Prefix) { Take 'mitteilungen-9-stoerung' $look[0] } else { Check "Bild: Störung, $($look[0])" $false }
    Shell "$block" | Out-Null
    Tap $textOn | Out-Null
    if (Find-Node @('Off. The phone', 'Aus. Der Speicher') 8 -Prefix) { Take 'mitteilungen-10-aus-ohne-platz' $look[0] } else { Check "Bild: ohne Platz aus, $($look[0])" $false }
    Tap $textOn | Out-Null
    if (Find-Node @('Off. The phone', 'Aus. Der Speicher') 8 -Prefix) { Take 'mitteilungen-11-nicht-gespeichert' $look[0] } else { Check "Bild: nicht gespeichert, $($look[0])" $false }
    Shell "$free" | Out-Null
    # Neither written nor deleted: the folder itself is closed.
    Tap $textOn | Out-Null
    Shell "run-as $AndroidPackage chmod 500 no_backup" | Out-Null
    Tap $textOn | Out-Null
    if (Find-Node @('This could not be saved', 'Das ließ sich nicht') 8 -Prefix) { Take 'mitteilungen-12-geht-nicht-aus' $look[0] } else { Check "Bild: geht nicht aus, $($look[0])" $false }
    Shell "run-as $AndroidPackage chmod 700 no_backup" | Out-Null
}

# ---------- share ----------
$one = "share|$(File-Uri 'Urlaub am See 2026-08-14.jpg' 3400000)"
$many = "share|$(File-Uri 'Urlaub am See 2026-08-14.jpg' 3400000)|$(File-Uri 'Video vom Hafenfest mit einem sehr langen Namen, der nicht in eine Zeile passt.mp4' 48000000)|" +
    "$(File-Uri 'Rechnung.pdf' 180000)|$(File-Uri 'IMG_0001.jpg' 2900000)|$(File-Uri 'IMG_0002.jpg' 2900000)|$(File-Uri 'IMG_0003.jpg' 2900000)|$(File-Uri 'IMG_0004.jpg' 2900000)"
foreach ($look in $looks) {
    Set-Look $look
    Go-Below $look
    Do-Probe $one
    if (Find-Node @('Send to your PC?', 'An deinen PC senden?') 12) { Start-Sleep 1; Take 'teilen-1-eine' $look[0] } else { Check "Bild: Teilen, $($look[0])" $false }
    Tap @('Send', 'Senden') 8 | Out-Null
    Find-Node @('Arrived on the PC', 'Am PC angekommen') 30 | Out-Null
    Take 'teilen-4-angekommen' $look[0]
    Tap @('Done', 'Fertig') 8 | Out-Null
    Do-Probe $many
    Find-Node @('Send to your PC?', 'An deinen PC senden?') 12 | Out-Null
    Start-Sleep 1
    Take 'teilen-2-mehrere' $look[0]
    Tap @('Cancel', 'Abbrechen') 8 | Out-Null
    Wait-Until { (Front) -notmatch 'ShareActivity' } 6 | Out-Null
}
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-light-en', 'phone-dark-de', 'small-light-de-200', 'small-light-de-turned' }) {
    Set-Look $look
    Go-Below $look
    Do-Probe "share|$(File-Uri 'Video vom Hafenfest.mp4' 900000000)|$(File-Uri 'IMG_0002.jpg' 2900000)"
    Tap @('Send', 'Senden') 12 | Out-Null
    Start-Sleep 2
    Take 'teilen-3-unterwegs' $look[0]
    Pc '/away?true' | Out-Null
    Find-Node @('Connection interrupted. It continues by itself.', 'Verbindung unterbrochen. Geht von selbst weiter.') 20 | Out-Null
    Take 'teilen-5-unterbrochen' $look[0]
    Pc '/away?false' | Out-Null
    Tap @('Cancel', 'Abbrechen') 10 | Out-Null
    Start-Sleep 3
    Do-Probe "share|$(File-Uri 'a.jpg' 20)|$(File-Uri 'gone' 20)"
    Tap @('Send', 'Senden') 12 | Out-Null
    Find-Node @('Not everything was sent', 'Nicht alles gesendet') 30 | Out-Null
    Take 'teilen-6-nicht-alles' $look[0]
    Tap @('Close', 'Schließen') 8 | Out-Null
    Pc '/files?false' | Out-Null
    Do-Probe $one
    Tap @('Send', 'Senden') 12 | Out-Null
    Find-Node @('Not sent', 'Nicht gesendet') 30 | Out-Null
    Take 'teilen-7-kein-recht' $look[0]
    Tap @('Close', 'Schließen') 8 | Out-Null
    Pc '/files?true' | Out-Null
}
# ---------- the screens that were there before ----------
Pc '/away?true' | Out-Null
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-light-en', 'small-dark-de-140', 'small-light-de-200', 'tablet-light-de' }) {
    Set-Look $look
    Shell 'input keyevent KEYCODE_HOME' | Out-Null
    Open-App
    Find-Node @('PC not reachable', 'PC nicht erreichbar') 60 | Out-Null
    Take 'pc-nicht-erreichbar' $look[0]
}
Pc '/away?false' | Out-Null
foreach ($look in $looks | Where-Object { $_[0] -in 'phone-light-en', 'small-dark-de-140', 'small-light-de-200', 'small-light-de-turned' }) {
    Shell "pm clear $AndroidPackage" | Out-Null
    Set-Look $look
    Go-Below $look
    Open-App
    Find-Node @('Connect to your PC', 'Mit dem PC verbinden') 20 | Out-Null
    Take 'einrichten' $look[0]
}
Set-Look $looks[0]

# ---------- one sheet per state ----------
foreach ($group in Get-ChildItem -LiteralPath $Pictures -Filter *--*.png | Group-Object { ($_.BaseName -split '--')[0] }) {
    $height = 900; $gap = 16; $font = New-Object Drawing.Font 'Segoe UI', 13
    $images = @($group.Group | ForEach-Object { [pscustomobject]@{ name = ($_.BaseName -split '--')[1]; image = [Drawing.Image]::FromFile($_.FullName) } })
    $width = $gap
    foreach ($i in $images) { $width += [int]($i.image.Width * $height / $i.image.Height) + $gap }
    $sheet = New-Object Drawing.Bitmap $width, ($height + 60)
    $g = [Drawing.Graphics]::FromImage($sheet)
    $g.InterpolationMode = 'HighQualityBicubic'
    $g.Clear([Drawing.Color]::FromArgb(120, 124, 132))
    $x = $gap
    foreach ($i in $images) {
        $w = [int]($i.image.Width * $height / $i.image.Height)
        $g.DrawImage($i.image, $x, 40, $w, $height)
        $g.DrawString($i.name, $font, [Drawing.Brushes]::White, $x, 10)
        $x += $w + $gap
        $i.image.Dispose()
    }
    $g.Dispose()
    $sheet.Save((Join-Path $Pictures "bogen-$($group.Name).png"), [Drawing.Imaging.ImageFormat]::Png)
    $sheet.Dispose()
}
Say "$(@(Get-ChildItem -LiteralPath $Pictures -Filter *--*.png).Count) Bilder in $Pictures"

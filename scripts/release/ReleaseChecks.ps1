# Checks for Prepare-Release.ps1 that only look at git numbers and file texts (dot-sourced; tested by
# tests/EmberDeck.Tests/ReleaseChecksTests.cs): the what's-new tour and the Android app's version.

# A visible interface change: stylesheets, components and the dock, grid, layout and preset code of the interface.
# Not translations, "what's new", the what's-new tour itself or tests.
$ReleaseLayoutPattern = '^src/ui/src/(?!locales/|onboarding/(whatsNew|newsTour)\.ts$).*(\.css|\.tsx|(dock|grid|layout|preset)[^/]*\.ts)$'

# Files and changed lines of the interface layout in "git diff --numstat" lines (added<TAB>removed<TAB>path).
function Get-LayoutChange([string[]]$NumStat) {
    $files = 0; $lines = 0
    foreach ($row in $NumStat) {
        if (-not $row) { continue }
        $added, $removed, $path = $row -split "`t", 3
        if ($path -notmatch $ReleaseLayoutPattern -or $path -match '\.test\.tsx?$') { continue }
        $files++; $lines += [int]("0$added" -replace '\D') + [int]("0$removed" -replace '\D')
    }
    [pscustomobject]@{ files = $files; lines = $lines; visible = ($lines -ge 100 -or $files -ge 8) }
}

# The versions that have a what's-new tour in src/ui/src/onboarding/newsTour.ts: entries '"x.y.z": [' of the tours
# table and later assignments 'tours["x.y.z"] = ...' (a fix release that shows its feature release's tour).
function Get-TourVersions([string]$Source) {
    $found = @([regex]::Matches($Source, '(?m)^\s*"(\d+\.\d+\.\d+)"\s*:\s*\[') | ForEach-Object { $_.Groups[1].Value }) +
        @([regex]::Matches($Source, 'tours\[\s*"(\d+\.\d+\.\d+)"\s*\]\s*=') | ForEach-Object { $_.Groups[1].Value })
    @($found | Select-Object -Unique)
}

# The tour a version shows, like hasNewsTour() in newsTour.ts: the newest tour of the same minor version up to this
# version (0.25.2 shows the 0.25 tour). $null when the minor version has none.
function Find-TourForVersion([string[]]$Tours, [string]$Version) {
    $minor = ($Version -split '\.')[0..1] -join '.'
    @($Tours | Where-Object { (($_ -split '\.')[0..1] -join '.') -eq $minor -and [version]$_ -le [version]$Version } |
        Sort-Object { [version]$_ }) | Select-Object -Last 1
}

# A release whose interface changed visibly since the last tag needs a what's-new tour for its minor version, unless
# the maintainer says why not (-NoTour "<reason>"). Patch versions may reuse the tour of their minor version.
function Test-ReleaseTour([string]$Version, $Change, [string[]]$Tours, [string]$NoTour, [string]$Since) {
    $tour = Find-TourForVersion $Tours $Version
    $minor = (($Version -split '\.')[0..1] -join '.')
    $what = "$($Change.files) layout files, $($Change.lines) lines since $Since"
    if (-not $Change.visible) { return [pscustomobject]@{ ok = $true; needed = $false; tour = $tour; message = "no visible interface change that needs a tour ($what)" } }
    if ($tour) { return [pscustomobject]@{ ok = $true; needed = $true; tour = $tour; message = "what's-new tour $tour covers $Version ($what)" } }
    if ($NoTour) { return [pscustomobject]@{ ok = $true; needed = $true; tour = $null; message = "no what's-new tour for $minor on purpose ($what): $NoTour" } }
    [pscustomobject]@{ ok = $false; needed = $true; tour = $null; message = "The interface changed visibly ($what), but $minor has no what's-new tour. Add one to src/ui/src/onboarding/newsTour.ts (tours[`"$Version`"], German texts with msg() and their English entries), or run again with -NoTour `"<reason>`" if this release deliberately has none." }
}

# versionCode of an android/version.properties text, or $null when it has none.
function Get-AndroidVersionCode([string]$Properties) {
    $m = [regex]::Match("$Properties", '(?m)^\s*versionCode\s*=\s*([1-9]\d{0,8})\s*$')
    if ($m.Success) { return [int]$m.Groups[1].Value }
    return $null
}

# bridgeApi of an android/version.properties text (it goes into the app's BuildInfo), or '' when it has none.
function Get-AndroidBridgeApi([string]$Properties) {
    [regex]::Match("$Properties", '(?m)^\s*bridgeApi\s*=\s*(\S+)\s*$').Groups[1].Value
}

# The Android app (android/) ships inside EmberDeck, and EmberDeck updates it on a phone only when its versionCode rises
# (an equal one counts as installed, a lower one Android refuses). So a release whose app changed since the last tag
# needs a higher versionCode in android/version.properties than the tag had ($OldProperties; empty when the app is
# new). $Changed: "git diff --name-only <tag> -- android scripts/android/Build-Apk.ps1 scripts/android/AndroidTools.ps1":
# the app's files (its tests in android/test aside), the two build steps that shape the APK, and a new bridgeApi.
function Test-AndroidVersion([string[]]$Changed, [string]$OldProperties, [string]$NewProperties, [string]$Since) {
    $app = @($Changed | Where-Object { ($_ -match '^android/' -and $_ -notmatch '^android/(test/|out/|version\.properties$)') -or $_ -match '^scripts/android/(Build-Apk|AndroidTools)\.ps1$' })
    if ($OldProperties -and (Get-AndroidBridgeApi $OldProperties) -ne (Get-AndroidBridgeApi $NewProperties)) { $app += 'android/version.properties (bridgeApi)' }
    $old = Get-AndroidVersionCode $OldProperties
    $new = Get-AndroidVersionCode $NewProperties
    if ($null -eq $new) { return [pscustomobject]@{ ok = $false; message = 'android/version.properties has no valid versionCode.' } }
    if ($null -ne $old -and $new -lt $old) { return [pscustomobject]@{ ok = $false; message = "android/version.properties lowers versionCode from $old ($Since) to $new; Android never installs a lower one over an installed app." } }
    if (-not $app.Count) { return [pscustomobject]@{ ok = $true; message = "the Android app did not change since $Since (versionCode $new)" } }
    if ($null -eq $old) { return [pscustomobject]@{ ok = $true; message = "the Android app is new since $Since (versionCode $new)" } }
    if ($new -gt $old) { return [pscustomobject]@{ ok = $true; message = "Android app versionCode $old -> $new covers $($app.Count) changed files since $Since" } }
    [pscustomobject]@{ ok = $false; message = "The Android app changed since $Since ($($app.Count) changed: $(($app | Select-Object -First 3) -join ', ')), but android/version.properties still has versionCode $new. Raise versionCode (and versionName), otherwise EmberDeck never updates the app on the phones." }
}

# Android installs an update only over the same signing key: once a release shipped the app, android/release-cert.sha256
# ($OldCertificate at the last tag; empty when the app is new) must stay exactly as it was.
function Test-AndroidCertificate([string]$OldCertificate, [string]$NewCertificate, [string]$Since) {
    $old = "$OldCertificate".Trim().ToLowerInvariant()
    $new = "$NewCertificate".Trim().ToLowerInvariant()
    if ($new -notmatch '^[0-9a-f]{64}$') { return [pscustomobject]@{ ok = $false; message = 'android/release-cert.sha256 is missing or not a SHA-256.' } }
    if (-not $old) { return [pscustomobject]@{ ok = $true; message = "the Android release certificate is new since $Since" } }
    if ($old -eq $new) { return [pscustomobject]@{ ok = $true; message = "the Android release certificate is the one of $Since" } }
    [pscustomobject]@{ ok = $false; message = "android/release-cert.sha256 differs from $Since. A new signing key cuts every installed app off from updates: restore the release key (scripts/android/AndroidSigningKey.ps1 -ImportBackup) and put the file back." }
}

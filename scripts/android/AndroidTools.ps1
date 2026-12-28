# Shared helpers of the Android scripts (dot-sourced by Build-Apk.ps1, AndroidSigningKey.ps1, Test-AndroidLogic.ps1,
# Test-AndroidApp.ps1 and Install-AndroidToolchain.ps1): where the Android SDK and the JDK are, running their tools,
# android/version.properties, the DPAPI-protected keystore passwords and reading a built APK back.
# No downloads here (Install-AndroidToolchain.ps1 does that, with pinned checksums). Windows PowerShell 5.1 compatible.
$AndroidRepo = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$AndroidPlatform = 'android-35'
$AndroidBuildTools = '35.0.0'
$AndroidPackage = 'io.github.morty8170.emberdeck'
$AndroidKeyAlias = 'emberdeck'
# The only permissions the app may ask for (Build-Apk.ps1 and the release artifact check refuse any other).
$AndroidPermissions = @('android.permission.INTERNET', 'android.permission.ACCESS_NETWORK_STATE')
# Everything in the app that Android can start, and whether other apps may (read back from the built APK, so nothing slips
# in unseen): the launcher's activity, the adb entrance, "Share to EmberDeck"; the rest is the app's or the system's own.
$AndroidComponents = @('activity MainActivity exported', 'activity NoticeSetupActivity', 'activity Restart', 'activity ShareActivity exported',
    'activity-alias OpenFromPc exported', 'receiver NoticePoke', 'service NoticeListener')

# The SDK folder with platforms\android-35 and build-tools\35.0.0: -Sdk, EMBERDECK_ANDROID_SDK, the folder
# "EmberDeck-android-sdk" beside the repository, then ANDROID_HOME / ANDROID_SDK_ROOT (GitHub's Windows runners).
# An -Sdk or EMBERDECK_ANDROID_SDK that lacks them is not silently replaced by another folder: $null.
function Find-AndroidSdk([string]$Sdk) {
    $explicit = @($Sdk, $env:EMBERDECK_ANDROID_SDK) | Where-Object { $_ } | Select-Object -First 1
    $candidates = if ($explicit) { @($explicit) } else { @((Join-Path (Split-Path $AndroidRepo -Parent) 'EmberDeck-android-sdk'), $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT) }
    foreach ($c in $candidates | Where-Object { $_ }) {
        if ((Test-Path -LiteralPath (Join-Path $c "platforms\$AndroidPlatform\android.jar")) -and (Test-Path -LiteralPath (Join-Path $c "build-tools\$AndroidBuildTools\aapt2.exe"))) {
            return [IO.Path]::GetFullPath($c)
        }
    }
    return $null
}

# The SDK folder itself (for the emulator and adb, which need no build tools): like Find-AndroidSdk, but only
# platform-tools\adb.exe must exist.
function Find-AndroidSdkRoot([string]$Sdk) {
    $explicit = @($Sdk, $env:EMBERDECK_ANDROID_SDK) | Where-Object { $_ } | Select-Object -First 1
    $candidates = if ($explicit) { @($explicit) } else { @((Join-Path (Split-Path $AndroidRepo -Parent) 'EmberDeck-android-sdk'), $env:ANDROID_HOME, $env:ANDROID_SDK_ROOT) }
    foreach ($c in $candidates | Where-Object { $_ }) { if (Test-Path -LiteralPath (Join-Path $c 'platform-tools\adb.exe')) { return [IO.Path]::GetFullPath($c) } }
    return $null
}

# Major version of a JDK folder from its "release" file (JAVA_VERSION="21.0.13"); 0 when unreadable.
function Get-JdkMajor([string]$Jdk) {
    $release = Join-Path $Jdk 'release'
    if (-not (Test-Path -LiteralPath $release)) { return 0 }
    $m = [regex]::Match([IO.File]::ReadAllText($release), 'JAVA_VERSION="(\d+)')
    if ($m.Success) { return [int]$m.Groups[1].Value }
    return 0
}

# A JDK 17 or newer with javac: <sdk>\jdk-21 (Install-AndroidToolchain.ps1), then JAVA_HOME_21_X64 / JAVA_HOME_17_X64
# (GitHub's runners), then JAVA_HOME.
function Find-Jdk([string]$Sdk) {
    $candidates = @()
    if ($Sdk) { $candidates += (Join-Path $Sdk 'jdk-21') }
    $candidates += @($env:JAVA_HOME_21_X64, $env:JAVA_HOME_17_X64, $env:JAVA_HOME)
    foreach ($c in $candidates | Where-Object { $_ }) {
        if ((Test-Path -LiteralPath (Join-Path $c 'bin\javac.exe')) -and (Get-JdkMajor $c) -ge 17) { return [IO.Path]::GetFullPath($c) }
    }
    return $null
}

# Runs a native tool; its output (stdout and stderr) comes back as lines. A non-zero exit code throws with the last
# lines, unless -AllowFailure (then $LASTEXITCODE tells). Windows PowerShell 5.1 turns stderr into error records,
# which must not end the script here.
function Invoke-Tool([string]$Exe, [string[]]$Arguments, [switch]$AllowFailure, [switch]$Quiet) {
    $ErrorActionPreference = 'Continue'
    $lines = @(& $Exe @Arguments 2>&1 | ForEach-Object { "$_" })
    $code = $LASTEXITCODE
    if (-not $Quiet -and $env:EMBERDECK_ANDROID_VERBOSE -eq '1') { $lines | ForEach-Object { Write-Host "    $_" -ForegroundColor DarkGray } }
    if ($code -ne 0 -and -not $AllowFailure) {
        $tail = ($lines | Select-Object -Last 15) -join "`n"
        throw "$(Split-Path $Exe -Leaf) failed (exit code $code):`n$tail"
    }
    $global:LASTEXITCODE = $code
    return , $lines
}

# android/version.properties: versionCode (whole number >= 1), versionName (x.y.z), bridgeApi (whole number >= 1).
function Read-AndroidVersion($Text) {
    if ($null -eq $Text) { $Text = [IO.File]::ReadAllText((Join-Path $AndroidRepo 'android\version.properties')) }
    $values = @{}
    foreach ($line in $Text -split "`r?`n") {
        $t = $line.Trim()
        if (-not $t -or $t.StartsWith('#')) { continue }
        $i = $t.IndexOf('=')
        if ($i -gt 0) { $values[$t.Substring(0, $i).Trim()] = $t.Substring($i + 1).Trim() }
    }
    if ($values['versionCode'] -notmatch '^[1-9]\d{0,8}$') { throw "android/version.properties: versionCode fehlt oder ist ungültig: '$($values['versionCode'])'" }
    if ($values['versionName'] -notmatch '^\d+\.\d+\.\d+$') { throw "android/version.properties: versionName fehlt oder ist ungültig: '$($values['versionName'])'" }
    if ($values['bridgeApi'] -notmatch '^[1-9]\d{0,3}$') { throw "android/version.properties: bridgeApi fehlt oder ist ungültig: '$($values['bridgeApi'])'" }
    [pscustomobject]@{ versionCode = [int]$values['versionCode']; versionName = $values['versionName']; bridgeApi = [int]$values['bridgeApi'] }
}

# ---------- keystore passwords (DPAPI, this Windows account) ----------
if (-not ('System.Security.Cryptography.ProtectedData' -as [type])) { Add-Type -AssemblyName System.Security }
$AndroidKeyEntropy = [Text.Encoding]::UTF8.GetBytes('EmberDeck Android signing key v1')

# 32 random bytes as base64url (43 characters): a keystore password nobody types.
function New-RandomSecret {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
    [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

function Protect-AndroidSecret([string]$Secret, [string]$File) {
    $blob = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($Secret), $AndroidKeyEntropy, 'CurrentUser')
    New-Item -ItemType Directory -Force (Split-Path $File) | Out-Null
    [IO.File]::WriteAllBytes($File, $blob)
}

function Unprotect-AndroidSecret([string]$File) {
    if (-not (Test-Path -LiteralPath $File)) { throw "Passwortdatei fehlt: $(Split-Path $File -Leaf)" }
    [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($File), $AndroidKeyEntropy, 'CurrentUser'))
}

# Runs a block with a keystore password in the environment variable EMBERDECK_ANDROID_KS_PASS (keytool -storepass:env,
# apksigner --ks-pass env:), never on a command line; the variable is removed afterwards.
function Invoke-WithKeystorePassword([string]$Password, [scriptblock]$Block) {
    $env:EMBERDECK_ANDROID_KS_PASS = $Password
    try { & $Block } finally { Remove-Item Env:\EMBERDECK_ANDROID_KS_PASS -ErrorAction SilentlyContinue }
}

# The keystore of a variant in .security-local: "release" (must exist: AndroidSigningKey.ps1; never created here) or
# "debug" (created once with a random DPAPI-protected password; never used for a release). @{ keystore; passFile }.
function Get-SigningKey([string]$Variant, [string]$Jdk) {
    $local = Join-Path $AndroidRepo '.security-local'
    $keystore = Join-Path $local "android-$Variant.p12"
    $passFile = Join-Path $local "android-$Variant.pass.bin"
    if (-not (Test-Path -LiteralPath $keystore)) {
        if ($Variant -ne 'debug') { throw 'Release-Signaturschlüssel fehlt (.security-local/android-release.p12): auf dem Release-PC bauen (in einer Arbeitskopie über die .security-local-Junction) oder ihn mit scripts/android/AndroidSigningKey.ps1 -ImportBackup <Sicherung> wiederherstellen. Kein neuer Schlüssel: android/release-cert.sha256 legt ihn fest.' }
        Write-Host '[apk] erzeuge Debug-Schlüssel (.security-local/android-debug.p12)'
        New-Item -ItemType Directory -Force $local | Out-Null
        $password = New-RandomSecret
        Protect-AndroidSecret $password $passFile
        Invoke-WithKeystorePassword $password {
            Invoke-Tool (Join-Path $Jdk 'bin\keytool.exe') @('-genkeypair', '-storetype', 'PKCS12', '-keystore', $keystore, '-storepass:env', 'EMBERDECK_ANDROID_KS_PASS',
                '-alias', $AndroidKeyAlias, '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10950', '-dname', 'CN=EmberDeck Debug', '-noprompt') -Quiet | Out-Null
        }
    }
    @{ keystore = $keystore; passFile = $passFile }
}

# SHA-256 of the certificate in a PKCS12 keystore (lower-case hex), the same value apksigner prints as
# "certificate SHA-256 digest". The password comes from EMBERDECK_ANDROID_KS_PASS.
function Get-KeystoreCertSha256([string]$Jdk, [string]$Keystore) {
    $pem = Invoke-Tool (Join-Path $Jdk 'bin\keytool.exe') @('-exportcert', '-rfc', '-alias', $AndroidKeyAlias, '-keystore', $Keystore, '-storetype', 'PKCS12', '-storepass:env', 'EMBERDECK_ANDROID_KS_PASS') -Quiet
    $m = [regex]::Match(($pem -join "`n"), '-----BEGIN CERTIFICATE-----([A-Za-z0-9+/=\s]+)-----END CERTIFICATE-----')
    if (-not $m.Success) { throw 'keytool lieferte kein Zertifikat.' }
    $der = [Convert]::FromBase64String(($m.Groups[1].Value -replace '\s', ''))
    $sha = [Security.Cryptography.SHA256]::Create()
    try { -join ($sha.ComputeHash($der) | ForEach-Object { $_.ToString('x2') }) } finally { $sha.Dispose() }
}

# ---------- reading an APK back ----------
# What aapt2 and apksigner say about an APK: package, versions, SDK levels, permissions, debuggable, the signer's
# certificate SHA-256 (or $null when the signature does not verify) and whether resources.arsc is stored uncompressed.
function Get-ApkFacts([string]$SdkDir, [string]$Jdk, [string]$Apk) {
    $tools = Join-Path $SdkDir "build-tools\$AndroidBuildTools"
    $badging = (Invoke-Tool (Join-Path $tools 'aapt2.exe') @('dump', 'badging', $Apk) -Quiet) -join "`n"
    $package = [regex]::Match($badging, "package: name='([^']+)' versionCode='(\d+)' versionName='([^']*)'")
    $verify = Invoke-Tool (Join-Path $Jdk 'bin\java.exe') @('-jar', (Join-Path $tools 'lib\apksigner.jar'), 'verify', '--print-certs', '--min-sdk-version', '29', $Apk) -AllowFailure -Quiet
    $verified = $LASTEXITCODE -eq 0
    $certs = @([regex]::Matches(($verify -join "`n"), 'Signer #\d+ certificate SHA-256 digest: ([0-9a-f]{64})') | ForEach-Object { $_.Groups[1].Value })
    # The manifest as it is in the APK: "E: service (line=…)" followed by its attributes, one per line.
    $components = New-Object System.Collections.Generic.List[string]
    $kind = $null; $name = ''; $exported = $false
    $tree = (Invoke-Tool (Join-Path $tools 'aapt2.exe') @('dump', 'xmltree', '--file', 'AndroidManifest.xml', $Apk) -Quiet) + 'E: end'
    foreach ($line in $tree) {
        if ($line -match '^\s*E: (\S+)') {
            if ($kind) { $components.Add(("$kind $name" + $(if ($exported) { ' exported' } else { '' }))) }
            $kind = if ($Matches[1] -in 'activity', 'activity-alias', 'service', 'receiver', 'provider') { $Matches[1] } else { $null }
            $name = ''; $exported = $false
        } elseif ($kind -and $line -match ':name\(0x[0-9a-f]+\)="([^"]+)"') { $name = $Matches[1].Replace("$AndroidPackage.", '').TrimStart('.') }
        elseif ($kind -and $line -match ':exported\(0x[0-9a-f]+\)=true') { $exported = $true }
    }
    Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($Apk)
    try {
        $arsc = $zip.Entries | Where-Object FullName -eq 'resources.arsc' | Select-Object -First 1
        $arscStored = $arsc -and $arsc.CompressedLength -eq $arsc.Length
        $dex = [bool]($zip.Entries | Where-Object FullName -eq 'classes.dex')
    } finally { $zip.Dispose() }
    [pscustomobject]@{
        package     = $package.Groups[1].Value
        versionCode = if ($package.Success) { [int]$package.Groups[2].Value } else { 0 }
        versionName = $package.Groups[3].Value
        # aapt2 says minSdkVersion, aapt (v1) said sdkVersion.
        minSdk      = [regex]::Match($badging, "(?m)^(?:min)?[sS]dkVersion:'(\d+)'").Groups[1].Value
        targetSdk   = [regex]::Match($badging, "(?m)^targetSdkVersion:'(\d+)'").Groups[1].Value
        permissions = @([regex]::Matches($badging, "(?m)^uses-permission: name='([^']+)'") | ForEach-Object { $_.Groups[1].Value })
        components  = @($components | Sort-Object)
        debuggable  = $badging -match '(?m)^application-debuggable'
        verified    = $verified
        certSha256  = if ($verified -and $certs.Count -eq 1) { $certs[0] } else { $null }
        arscStored  = [bool]$arscStored
        hasDex      = $dex
        sha256      = (Get-FileHash -Algorithm SHA256 -LiteralPath $Apk).Hash.ToLowerInvariant()
    }
}

# Problems of a built APK (an empty list when it is fine): the fixed package and SDK levels, only the two allowed
# permissions, a verified signature with one signer, resources.arsc stored uncompressed, classes.dex present. With
# -Release also: not debuggable, the signer is android/release-cert.sha256, versionCode as in version.properties.
function Test-ApkFacts($Facts, $Version, [switch]$Release) {
    $problems = New-Object System.Collections.Generic.List[string]
    if ($Facts.package -ne $AndroidPackage) { $problems.Add("Paketname ist '$($Facts.package)', erwartet $AndroidPackage") }
    if ($Facts.minSdk -ne '29') { $problems.Add("minSdk ist '$($Facts.minSdk)', erwartet 29") }
    if ($Facts.targetSdk -ne '35') { $problems.Add("targetSdk ist '$($Facts.targetSdk)', erwartet 35") }
    $extra = @($Facts.permissions | Where-Object { $_ -notin $AndroidPermissions })
    if ($extra.Count) { $problems.Add("Nicht erlaubte Berechtigung: $($extra -join ', ')") }
    $parts = @(Compare-Object $AndroidComponents @($Facts.components) | ForEach-Object { "$(if ($_.SideIndicator -eq '=>') { 'zu viel' } else { 'fehlt' }): $($_.InputObject)" })
    if ($parts.Count) { $problems.Add("Bestandteile der App anders als erwartet: $($parts -join ', ')") }
    if (-not $Facts.verified -or -not $Facts.certSha256) { $problems.Add('Signatur ungültig oder nicht genau ein Unterzeichner (apksigner verify)') }
    if (-not $Facts.arscStored) { $problems.Add('resources.arsc ist komprimiert (Android 11+ verweigert die Installation)') }
    if (-not $Facts.hasDex) { $problems.Add('classes.dex fehlt') }
    if ($Version -and $Facts.versionCode -ne $Version.versionCode) { $problems.Add("versionCode ist $($Facts.versionCode), android/version.properties sagt $($Version.versionCode)") }
    if ($Version -and $Facts.versionName -ne $Version.versionName) { $problems.Add("versionName ist '$($Facts.versionName)', android/version.properties sagt $($Version.versionName)") }
    if ($Release) {
        if ($Facts.debuggable) { $problems.Add('APK ist debuggable') }
        $certFile = Join-Path $AndroidRepo 'android\release-cert.sha256'
        $expected = if (Test-Path -LiteralPath $certFile) { ([IO.File]::ReadAllText($certFile)).Trim().ToLowerInvariant() } else { '' }
        if ($expected -notmatch '^[0-9a-f]{64}$') { $problems.Add('android/release-cert.sha256 fehlt oder ist ungültig') }
        elseif ($Facts.certSha256 -ne $expected) { $problems.Add('Zertifikat passt nicht zu android/release-cert.sha256') }
    }
    return , $problems
}

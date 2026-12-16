<#
.SYNOPSIS
  Release signing key of EmberDeck's Android app (android/, built by scripts/android/Build-Apk.ps1 -Release).

.DESCRIPTION
  Android installs an update of the app only over a copy signed with the same key; with another key the phone must
  remove the app first and pair again. The key therefore never changes and stays on the release PC only:
  .security-local/android-release.p12 (PKCS12, RSA 4096, valid 30 years) with a random password that only Windows DPAPI
  of this account can read (.security-local/android-release.pass.bin). .security-local/ is ignored by git and refused
  by the security gate; the password never appears on a command line (keytool/apksigner read it from an environment
  variable of their own process) or in a log. Only the certificate's SHA-256 is public: android/release-cert.sha256,
  which Build-Apk.ps1 -Release and the release artifact check compare with every release APK.

    -New                 creates the very first key; refuses when android/release-cert.sha256 already names one (then
                         restore it with -ImportBackup or use the release PC's .security-local junction) or when
                         .security-local/android-release.p12 exists.
    -ExportBackup <file> password-protected copy of key and password (AES-256-CBC + HMAC-SHA256, PBKDF2-SHA256
                         300 000) for an offline backup. Only when the maintainer asks for it; never into the repository.
    -ImportBackup <file> restores key and password from such a backup on this PC (refuses when a key exists or when
                         the backup's certificate is not the one in android/release-cert.sha256).
    -Check               compares the local key's certificate with android/release-cert.sha256.
#>
param([switch]$New, [string]$ExportBackup, [string]$ImportBackup, [switch]$Check, [string]$Sdk)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'AndroidTools.ps1')
$local = Join-Path $AndroidRepo '.security-local'
$keystore = Join-Path $local 'android-release.p12'
$passFile = Join-Path $local 'android-release.pass.bin'
$certFile = Join-Path $AndroidRepo 'android\release-cert.sha256'
$jdk = Find-Jdk (Find-AndroidSdk $Sdk)
if (-not $jdk) { throw 'Kein JDK 17+ gefunden: scripts/android/Install-AndroidToolchain.ps1 ausführen.' }
$keytool = Join-Path $jdk 'bin\keytool.exe'
$utf8 = New-Object Text.UTF8Encoding($false)

function Write-CertFile([string]$sha256) { [IO.File]::WriteAllText($certFile, "$sha256`n", $utf8) }
function Expected-Cert { if (Test-Path -LiteralPath $certFile) { ([IO.File]::ReadAllText($certFile)).Trim().ToLowerInvariant() } else { '' } }

# A backup file must not land in the repository (it would be one "git add -f" away from being published).
function Assert-OutsideRepo([string]$file) {
    $full = [IO.Path]::GetFullPath($file)
    $repo = [IO.Path]::GetFullPath($AndroidRepo).TrimEnd('\') + '\'
    if ($full.StartsWith($repo, [StringComparison]::OrdinalIgnoreCase)) { throw 'Die Sicherung gehört nicht in das Repository (z. B. auf einen USB-Stick).' }
    return $full
}

function Get-BackupKey([Security.SecureString]$password, [byte[]]$salt) {
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($password)
    try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
    $kdf = New-Object Security.Cryptography.Rfc2898DeriveBytes($plain, $salt, 300000, [Security.Cryptography.HashAlgorithmName]::SHA256)
    try { $kdf.GetBytes(64) } finally { $kdf.Dispose(); $plain = $null }
}

if ($New) {
    # The app has a release key once android/release-cert.sha256 names one: a new key would cut every installed app off
    # from updates, so -New is only for the very first key (the file is then empty or missing).
    if ((Expected-Cert) -match '^[0-9a-f]{64}$') { throw 'android/release-cert.sha256 nennt schon den Release-Schlüssel der App; kein neuer Schlüssel. Auf diesem PC wiederherstellen: AndroidSigningKey.ps1 -ImportBackup <Sicherung>, oder in einer Arbeitskopie die .security-local-Junction des Release-PCs nutzen.' }
    if (Test-Path -LiteralPath $keystore) { throw "Der Android-Signaturschlüssel existiert bereits (.security-local/android-release.p12). Ein neuer Schlüssel würde jedes installierte EmberDeck auf den Handys von Updates abschneiden." }
    New-Item -ItemType Directory -Force $local | Out-Null
    $password = New-RandomSecret
    Protect-AndroidSecret $password $passFile
    try {
        Invoke-WithKeystorePassword $password {
            Invoke-Tool $keytool @('-genkeypair', '-storetype', 'PKCS12', '-keystore', $keystore, '-storepass:env', 'EMBERDECK_ANDROID_KS_PASS',
                '-alias', $AndroidKeyAlias, '-keyalg', 'RSA', '-keysize', '4096', '-validity', '10950', '-dname', 'CN=EmberDeck', '-noprompt') -Quiet | Out-Null
            $script:sha = Get-KeystoreCertSha256 $jdk $keystore
        }
    } catch {
        Remove-Item -LiteralPath $keystore, $passFile -ErrorAction SilentlyContinue
        throw
    }
    Write-CertFile $script:sha
    Write-Host 'Android-Signaturschlüssel erzeugt: .security-local/android-release.p12 (Passwort per DPAPI, nur dieses Windows-Konto).' -ForegroundColor Green
    Write-Host "Zertifikat-SHA-256 nach android/release-cert.sha256 geschrieben: $($script:sha)"
    Write-Host 'Bitte eine Offline-Sicherung anlegen (nur du): scripts/android/AndroidSigningKey.ps1 -ExportBackup <Datei auf einem USB-Stick>' -ForegroundColor Yellow
    exit 0
}

if ($Check) {
    if (-not (Test-Path -LiteralPath $keystore)) { Write-Host 'Kein Android-Signaturschlüssel auf diesem PC.' -ForegroundColor Yellow; exit 1 }
    Invoke-WithKeystorePassword (Unprotect-AndroidSecret $passFile) { $script:sha = Get-KeystoreCertSha256 $jdk $keystore }
    if ($script:sha -eq (Expected-Cert)) { Write-Host 'PASS  Schlüssel passt zu android/release-cert.sha256.' -ForegroundColor Green; exit 0 }
    Write-Host 'FAIL  Schlüssel passt NICHT zu android/release-cert.sha256.' -ForegroundColor Red; exit 1
}

if ($ExportBackup) {
    $target = Assert-OutsideRepo $ExportBackup
    if (Test-Path -LiteralPath $target) { throw 'Die Zieldatei existiert bereits; bitte einen neuen Namen wählen.' }
    if (-not (Test-Path -LiteralPath $keystore)) { throw 'Kein Android-Signaturschlüssel auf diesem PC.' }
    $first = Read-Host 'Passwort für die Sicherung (mindestens 16 Zeichen)' -AsSecureString
    $second = Read-Host 'Passwort wiederholen' -AsSecureString
    if ($first.Length -lt 16) { throw 'Passwort zu kurz.' }
    $b1 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($first); $b2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($second)
    try { $same = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b1) -ceq [Runtime.InteropServices.Marshal]::PtrToStringBSTR($b2) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b1); [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b2) }
    if (-not $same) { throw 'Die Passwörter stimmen nicht überein.' }
    $secret = [Text.Encoding]::UTF8.GetBytes((Unprotect-AndroidSecret $passFile))
    $p12 = [IO.File]::ReadAllBytes($keystore)
    $length = [BitConverter]::GetBytes([int]$secret.Length); if ([BitConverter]::IsLittleEndian) { [Array]::Reverse($length) }
    $plain = [byte[]]($length + $secret + $p12)
    $salt = New-Object byte[] 16; $iv = New-Object byte[] 16
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); try { $rng.GetBytes($salt); $rng.GetBytes($iv) } finally { $rng.Dispose() }
    $material = Get-BackupKey $first $salt
    $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = [byte[]]$material[0..31]; $aes.IV = $iv
    try { $cipher = $aes.CreateEncryptor().TransformFinalBlock($plain, 0, $plain.Length) } finally { $aes.Dispose() }
    $body = [byte[]]($salt + $iv + $cipher)
    $hmac = New-Object Security.Cryptography.HMACSHA256 (, [byte[]]$material[32..63])
    try { $mac = $hmac.ComputeHash($body) } finally { $hmac.Dispose() }
    [IO.File]::WriteAllText($target, "EMBERDECK-ANDROID-KEY-1`n" + [Convert]::ToBase64String([byte[]]($body + $mac)) + "`n", $utf8)
    Write-Host "Sicherung geschrieben: $target (Passwort getrennt aufbewahren)." -ForegroundColor Green
    exit 0
}

if ($ImportBackup) {
    if (Test-Path -LiteralPath $keystore) { throw 'Auf diesem PC gibt es schon einen Android-Signaturschlüssel; nichts überschrieben.' }
    $lines = [IO.File]::ReadAllText([IO.Path]::GetFullPath($ImportBackup)) -split "`r?`n"
    if ($lines[0] -ne 'EMBERDECK-ANDROID-KEY-1') { throw 'Keine Sicherung eines EmberDeck-Android-Schlüssels.' }
    $all = [Convert]::FromBase64String($lines[1])
    if ($all.Length -lt 16 + 16 + 16 + 32) { throw 'Sicherung beschädigt.' }
    $body = [byte[]]$all[0..($all.Length - 33)]; $mac = [byte[]]$all[($all.Length - 32)..($all.Length - 1)]
    $password = Read-Host 'Passwort der Sicherung' -AsSecureString
    $material = Get-BackupKey $password ([byte[]]$body[0..15])
    $hmac = New-Object Security.Cryptography.HMACSHA256 (, [byte[]]$material[32..63])
    try { $expectedMac = $hmac.ComputeHash($body) } finally { $hmac.Dispose() }
    if ([Convert]::ToBase64String($expectedMac) -ne [Convert]::ToBase64String($mac)) { throw 'Falsches Passwort oder beschädigte Sicherung.' }
    $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = [byte[]]$material[0..31]; $aes.IV = [byte[]]$body[16..31]
    try { $plain = $aes.CreateDecryptor().TransformFinalBlock($body, 32, $body.Length - 32) } finally { $aes.Dispose() }
    $lengthBytes = [byte[]]$plain[0..3]; if ([BitConverter]::IsLittleEndian) { [Array]::Reverse($lengthBytes) }
    $length = [BitConverter]::ToInt32($lengthBytes, 0)
    $secret = [Text.Encoding]::UTF8.GetString($plain, 4, $length)
    New-Item -ItemType Directory -Force $local | Out-Null
    [IO.File]::WriteAllBytes($keystore, [byte[]]$plain[(4 + $length)..($plain.Length - 1)])
    Protect-AndroidSecret $secret $passFile
    Invoke-WithKeystorePassword $secret { $script:sha = Get-KeystoreCertSha256 $jdk $keystore }
    $expected = Expected-Cert
    if ($expected -and $script:sha -ne $expected) {
        Remove-Item -LiteralPath $keystore, $passFile -Force
        throw 'Diese Sicherung enthält einen anderen Schlüssel als android/release-cert.sha256 nennt; nichts übernommen.'
    }
    if (-not $expected) { Write-CertFile $script:sha }
    Write-Host 'Android-Signaturschlüssel wiederhergestellt (.security-local, Passwort per DPAPI).' -ForegroundColor Green
    exit 0
}

Write-Host 'Aufruf: AndroidSigningKey.ps1 -New | -Check | -ExportBackup <Datei> | -ImportBackup <Datei>'
exit 2

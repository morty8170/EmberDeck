# Release signing key for the in-app updater (docs/RELEASE.md, "Automatic updates").
# EmberDeck only installs an update whose SHA256SUMS.txt carries a valid signature (SHA256SUMS.txt.sig, ECDSA P-256 over
# SHA-256) from this key; the public half is built into src/EmberDeck/Services/UpdateService.cs. The private half
# stays on this PC: .security-local/update-signing-key.bin, protected with Windows DPAPI for the current account
# (.security-local/ is ignored by git and refused by the security gate). It never goes into the repository, CI or a log.
#   -New                 creates the key (refuses to replace an existing one) and writes the public key into UpdateService.cs
#   -Sign <release dir>  writes SHA256SUMS.txt.sig next to SHA256SUMS.txt and verifies it against UpdateService.cs
#   -Verify <dir>        checks SHA256SUMS.txt.sig against the public key in UpdateService.cs (no private key needed)
#   -ExportBackup <file> password-protected copy of the private key (AES-256 + PBKDF2) for an offline backup
#   -ImportBackup <file> restores the key from such a backup on this PC (DPAPI again)
#   -NewReserve <file>   creates the offline reserve key: only a password-protected backup in <file> (put it on removable
#                        media), never a copy on this PC; its public half goes into ReservePublicKey in UpdateService.cs
# The app accepts a signature of either built-in key (docs/security/UPDATES.md, "Reserveschlüssel"). Without a reserve
# key, losing the key means users update once by hand from GitHub (a new key ships with it).
param(
    [switch]$New,
    [string]$Sign,
    [string]$Verify,
    [string]$ExportBackup,
    [string]$ImportBackup,
    [string]$NewReserve
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Security
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$keyFile = Join-Path $root '.security-local/update-signing-key.bin'
$serviceFile = Join-Path $root 'src/EmberDeck/Services/UpdateService.cs'
$entropy = [Text.Encoding]::UTF8.GetBytes('EmberDeck update signing key v1')
$curve = [Security.Cryptography.CngAlgorithm]::ECDsaP256

function Read-PrivateBlob {
    if (-not (Test-Path -LiteralPath $keyFile)) { throw "No signing key on this PC ($keyFile). Create it with -New or restore it with -ImportBackup." }
    [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyFile), $entropy, 'CurrentUser')
}
function Save-PrivateBlob([byte[]]$blob) {
    New-Item -ItemType Directory -Force (Split-Path $keyFile) | Out-Null
    [IO.File]::WriteAllBytes($keyFile, [Security.Cryptography.ProtectedData]::Protect($blob, $entropy, 'CurrentUser'))
}
function Get-EmbeddedPublicKey {
    $m = [regex]::Match([IO.File]::ReadAllText($serviceFile), 'internal const string PublicKey = "([A-Za-z0-9+/=]*)";')
    if (-not $m.Success -or -not $m.Groups[1].Value) { throw "No public key in $serviceFile (run -New once)." }
    [Convert]::FromBase64String($m.Groups[1].Value)
}
# The active key and, once created, the reserve key: a signature of either is accepted by the app.
function Get-EmbeddedPublicKeys {
    $keys = New-Object System.Collections.Generic.List[object]
    $keys.Add([byte[]](Get-EmbeddedPublicKey))
    $m = [regex]::Match([IO.File]::ReadAllText($serviceFile), 'internal const string ReservePublicKey = "([A-Za-z0-9+/=]*)";')
    if ($m.Success -and $m.Groups[1].Value) { $keys.Add([byte[]][Convert]::FromBase64String($m.Groups[1].Value)) }
    , $keys.ToArray()
}
# BCRYPT_ECCPUBLIC_BLOB for P-256: magic "ECS1", key length 32, then X and Y.
function New-PublicBlob([byte[]]$xy) {
    if ($xy.Length -ne 64) { throw 'The public key must be 64 bytes (X and Y).' }
    [byte[]](0x45, 0x43, 0x53, 0x31, 0x20, 0x00, 0x00, 0x00) + $xy
}
function Test-Signature([string]$dir) {
    $sums = Join-Path $dir 'SHA256SUMS.txt'; $sig = Join-Path $dir 'SHA256SUMS.txt.sig'
    if (-not (Test-Path -LiteralPath $sums) -or -not (Test-Path -LiteralPath $sig)) { return $false }
    $signature = [Convert]::FromBase64String(([IO.File]::ReadAllText($sig)).Trim())
    $data = [IO.File]::ReadAllBytes($sums)
    foreach ($xy in (Get-EmbeddedPublicKeys)) {
        $key = [Security.Cryptography.CngKey]::Import((New-PublicBlob $xy), [Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
        $ecdsa = New-Object Security.Cryptography.ECDsaCng $key
        try { $ecdsa.HashAlgorithm = [Security.Cryptography.CngAlgorithm]::Sha256; if ($ecdsa.VerifyData($data, $signature)) { return $true } }
        finally { $ecdsa.Dispose(); $key.Dispose() }
    }
    return $false
}
# Password-protected backup of a private key blob (AES-256-CBC + HMAC-SHA256, PBKDF2 300 000).
function Write-KeyBackup([byte[]]$blob, [string]$file) {
    $password = Read-Host 'Password for the backup (at least 16 characters)' -AsSecureString
    if ($password.Length -lt 16) { throw 'Password too short.' }
    $salt = New-Object byte[] 16; $iv = New-Object byte[] 16
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($salt); $rng.GetBytes($iv)
    $material = Get-BackupKey $password $salt
    $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = $material[0..31]; $aes.IV = $iv
    $cipher = $aes.CreateEncryptor().TransformFinalBlock($blob, 0, $blob.Length)
    $body = [byte[]]$salt + $iv + $cipher
    $mac = (New-Object Security.Cryptography.HMACSHA256 (, [byte[]]$material[32..63])).ComputeHash($body)
    [IO.File]::WriteAllText($file, "EMBERDECK-UPDATE-KEY-1`n" + [Convert]::ToBase64String($body + $mac) + "`n")
}
function Get-BackupKey([Security.SecureString]$password, [byte[]]$salt) {
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($password))
    try { (New-Object Security.Cryptography.Rfc2898DeriveBytes($plain, $salt, 300000, [Security.Cryptography.HashAlgorithmName]::SHA256)).GetBytes(64) }
    finally { $plain = $null }
}

if ($New) {
    if (Test-Path -LiteralPath $keyFile) { throw "A signing key already exists ($keyFile). Replacing it would make every installed copy refuse future updates." }
    $parameters = New-Object Security.Cryptography.CngKeyCreationParameters
    $parameters.ExportPolicy = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
    $key = [Security.Cryptography.CngKey]::Create($curve, $null, $parameters)
    try {
        Save-PrivateBlob $key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob)
        $public = $key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
    } finally { $key.Dispose() }
    $xy = [Convert]::ToBase64String($public[8..71])
    $source = [IO.File]::ReadAllText($serviceFile)
    $updated = [regex]::Replace($source, 'internal const string PublicKey = "[A-Za-z0-9+/=]*";', "internal const string PublicKey = `"$xy`";")
    if ($updated -eq $source) { throw "PublicKey constant not found in $serviceFile." }
    [IO.File]::WriteAllText($serviceFile, $updated, (New-Object Text.UTF8Encoding($false)))
    Write-Host "Signing key created: $keyFile (DPAPI, this Windows account)." -ForegroundColor Green
    Write-Host "Public key written to src/EmberDeck/Services/UpdateService.cs. Make an offline backup: -ExportBackup <file>." -ForegroundColor Yellow
    exit 0
}
if ($Sign) {
    $sums = Join-Path $Sign 'SHA256SUMS.txt'
    if (-not (Test-Path -LiteralPath $sums)) { throw "SHA256SUMS.txt missing in $Sign." }
    $key = [Security.Cryptography.CngKey]::Import((Read-PrivateBlob), [Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob)
    $ecdsa = New-Object Security.Cryptography.ECDsaCng $key
    try { $ecdsa.HashAlgorithm = [Security.Cryptography.CngAlgorithm]::Sha256; $signature = $ecdsa.SignData([IO.File]::ReadAllBytes($sums)) }
    finally { $ecdsa.Dispose(); $key.Dispose() }
    [IO.File]::WriteAllText((Join-Path $Sign 'SHA256SUMS.txt.sig'), [Convert]::ToBase64String($signature) + "`n", (New-Object Text.UTF8Encoding($false)))
    if (-not (Test-Signature $Sign)) { throw 'The new signature does not match the public key in UpdateService.cs (wrong key on this PC?).' }
    Write-Host 'PASS  SHA256SUMS.txt signed (update signature verified against the key in the app).' -ForegroundColor Green
    exit 0
}
if ($Verify) {
    if (Test-Signature $Verify) { Write-Host 'PASS  Update signature valid.' -ForegroundColor Green; exit 0 }
    Write-Host 'FAIL  SHA256SUMS.txt.sig missing or not valid for the key in UpdateService.cs.' -ForegroundColor Red; exit 1
}
if ($ExportBackup) {
    Write-KeyBackup (Read-PrivateBlob) $ExportBackup
    Write-Host "Backup written: $ExportBackup. Keep it offline, the password separately." -ForegroundColor Green
    exit 0
}
if ($NewReserve) {
    $source = [IO.File]::ReadAllText($serviceFile)
    $m = [regex]::Match($source, 'internal const string ReservePublicKey = "([A-Za-z0-9+/=]*)";')
    if (-not $m.Success) { throw "ReservePublicKey constant not found in $serviceFile." }
    if ($m.Groups[1].Value) { throw 'A reserve key is already built in. Replacing it would make its offline backup useless.' }
    if (Test-Path -LiteralPath $NewReserve) { throw "$NewReserve already exists." }
    $parameters = New-Object Security.Cryptography.CngKeyCreationParameters
    $parameters.ExportPolicy = [Security.Cryptography.CngExportPolicies]::AllowPlaintextExport
    $key = [Security.Cryptography.CngKey]::Create($curve, $null, $parameters)
    try {
        # Only the password-protected backup holds the private half; nothing is stored on this PC.
        Write-KeyBackup $key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob) $NewReserve
        $public = $key.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
    } finally { $key.Dispose() }
    $xy = [Convert]::ToBase64String($public[8..71])
    $updated = [regex]::Replace($source, 'internal const string ReservePublicKey = "[A-Za-z0-9+/=]*";', "internal const string ReservePublicKey = `"$xy`";")
    [IO.File]::WriteAllText($serviceFile, $updated, (New-Object Text.UTF8Encoding($false)))
    Write-Host "Reserve key created. Its only copy is the backup $($NewReserve). Keep it offline, the password separately." -ForegroundColor Green
    Write-Host 'Public half written to ReservePublicKey in src/EmberDeck/Services/UpdateService.cs; ship it with the next version.' -ForegroundColor Yellow
    exit 0
}
if ($ImportBackup) {
    if (Test-Path -LiteralPath $keyFile) { throw "A signing key already exists ($keyFile); remove it first if you really mean to replace it." }
    $lines = [IO.File]::ReadAllLines($ImportBackup)
    if ($lines[0] -ne 'EMBERDECK-UPDATE-KEY-1') { throw 'Not an EmberDeck key backup.' }
    $all = [Convert]::FromBase64String($lines[1])
    $body = $all[0..($all.Length - 33)]; $mac = $all[($all.Length - 32)..($all.Length - 1)]
    $password = Read-Host 'Password of the backup' -AsSecureString
    $material = Get-BackupKey $password ([byte[]]$body[0..15])
    $expected = (New-Object Security.Cryptography.HMACSHA256 (, [byte[]]$material[32..63])).ComputeHash([byte[]]$body)
    if ([Convert]::ToBase64String($expected) -ne [Convert]::ToBase64String([byte[]]$mac)) { throw 'Wrong password or damaged backup.' }
    $aes = [Security.Cryptography.Aes]::Create(); $aes.Key = $material[0..31]; $aes.IV = [byte[]]$body[16..31]
    $cipher = [byte[]]$body[32..($body.Length - 1)]
    Save-PrivateBlob ($aes.CreateDecryptor().TransformFinalBlock($cipher, 0, $cipher.Length))
    Write-Host "Signing key restored: $keyFile." -ForegroundColor Green
    exit 0
}
Write-Host 'Usage: -New | -Sign <release dir> | -Verify <release dir> | -ExportBackup <file> | -ImportBackup <file> | -NewReserve <file>'
exit 2

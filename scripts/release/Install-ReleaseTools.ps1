# Installs the release and showcase tools into .tools/ (git-ignored), from the official release pages:
#   gh      GitHub CLI         https://github.com/cli/cli               (repository, releases, settings)
#   lychee  link checker       https://github.com/lycheeverse/lychee    (README and docs links)
#   ffmpeg  video/GIF encoder  https://github.com/BtbN/FFmpeg-Builds    (Windows builds linked from ffmpeg.org)
# Portable archives only: no administrator rights, no change to PATH or the registry. Every archive is checked against
# the SHA-256 pinned below (copied from the project's own checksum file when the pin was set); a mismatch aborts.
# Update a tool: change version, url and sha256 together after checking the release's checksum file. BtbN removes old
# dated builds after a while; if the ffmpeg URL is gone, pin the newest dated "autobuild-*" release the same way.
# Nothing here uploads project data. Scanners (gitleaks, TruffleHog, OSV, syft, Semgrep) come from
# scripts/security/Install-SecurityTools.ps1.
# The Android toolchain for the app (JDK, SDK, emulator; every release ships the APK) comes from
# scripts/android/Install-AndroidToolchain.ps1, which this script calls last (it does its own checks and pins).
#   -Only gh,lychee   install a subset (name "android" for the toolchain)      -Force   reinstall
param([string[]]$Only, [switch]$Force)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$tools = Join-Path $root '.tools'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$pins = @(
    @{ name = 'gh'; version = '2.106.1'; dir = 'gh'; exe = 'bin/gh.exe'
       url = 'https://github.com/cli/cli/releases/download/v2.106.1/gh_2.106.1_windows_amd64.zip'
       sha256 = '13a7ffb0aee8d0a172a6749916dd6d7b6b5013d4c3b08ef0533c6be769f61425' },
    @{ name = 'lychee'; version = '0.24.2'; dir = 'lychee'; exe = 'lychee.exe'
       url = 'https://github.com/lycheeverse/lychee/releases/download/lychee-v0.24.2/lychee-x86_64-pc-windows-msvc.zip'
       sha256 = '32975d1493ee1a975d6bb41e4fb56fe419cb442ded628bb772ba2e614acfacad' },
    @{ name = 'ffmpeg'; version = '8.1.4 (BtbN autobuild-2026-12-07-13-42)'; dir = 'ffmpeg'; exe = 'bin/ffmpeg.exe'
       url = 'https://github.com/BtbN/FFmpeg-Builds/releases/download/autobuild-2026-12-07-13-42/ffmpeg-n8.1.4-4-g49be4137df-win64-gpl-8.1.zip'
       sha256 = '3b8ad3b790ce2672c424683a000f81d2ad61d9880049a620c24b72cc3d4e79e3' }
)

foreach ($pin in $pins) {
    if ($Only -and $Only -notcontains $pin.name) { continue }
    $target = Join-Path $tools $pin.dir
    $exe = Join-Path $target $pin.exe
    if ((Test-Path $exe) -and -not $Force) { Write-Host "$($pin.name) $($pin.version) already installed"; continue }
    $file = Join-Path $env:TEMP ('ed-tool-' + [guid]::NewGuid().ToString('N').Substring(0, 8) + '.zip')
    $unpack = Join-Path $env:TEMP ('ed-tool-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    try {
        Invoke-WebRequest -Uri $pin.url -OutFile $file -UseBasicParsing -TimeoutSec 600
        $hash = (Get-FileHash -Algorithm SHA256 $file).Hash.ToLowerInvariant()
        if ($hash -ne $pin.sha256) { throw "Checksum mismatch for $($pin.name): $hash (expected $($pin.sha256))" }
        Expand-Archive -Path $file -DestinationPath $unpack -Force
        # Archives either hold the files directly or one top-level folder; take the folder that contains the exe.
        $found = Get-ChildItem $unpack -Recurse -File -Filter ([IO.Path]::GetFileName($pin.exe)) | Select-Object -First 1
        if (-not $found) { throw "$($pin.exe) not found in the $($pin.name) archive" }
        $base = $found.Directory.FullName
        $depth = ($pin.exe -split '/').Count - 1
        for ($i = 0; $i -lt $depth; $i++) { $base = Split-Path $base -Parent }
        if (Test-Path $target) { Remove-Item -Recurse -Force $target }
        New-Item -ItemType Directory -Force (Split-Path $target -Parent) | Out-Null
        Move-Item $base $target
        Write-Host "$($pin.name) $($pin.version) installed (SHA-256 verified) -> .tools/$($pin.dir)"
    } finally {
        Remove-Item $file -Force -ErrorAction SilentlyContinue
        Remove-Item $unpack -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# Android toolchain (the release always builds and tests the app).
if (-not $Only -or $Only -contains 'android') {
    & (Join-Path $PSScriptRoot '..\android\Install-AndroidToolchain.ps1')
    if ($LASTEXITCODE) { throw 'Android toolchain installation failed.' }
}

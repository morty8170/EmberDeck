# Installs the security scanners into .tools/security (git-ignored), from the official GitHub releases and PyPI.
# Every downloaded archive is checked against the SHA-256 pinned below (taken from the project's published checksum
# file when the pin was set). A mismatch aborts. Update a tool: change version and hash together after checking the
# release's own checksum file. .github/workflows/security.yml pins the Linux builds of gitleaks and TruffleHog in the same
# versions: change them there too. Nothing here uploads project data.
#   -SkipPython  only the binary scanners (gitleaks, TruffleHog, OSV, syft), e.g. for the release build in CI
param([switch]$Force, [switch]$SkipPython)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$tools = Join-Path $root '.tools/security'
New-Item -ItemType Directory -Force $tools | Out-Null
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# name, version, url, sha256, file inside the archive
$pins = @(
    @{ name = 'gitleaks';    version = 'v8.30.1';   url = 'https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_windows_x64.zip';   sha256 = 'd29144deff3a68aa93ced33dddf84b7fdc26070add4aa0f4513094c8332afc4e';   exe = 'gitleaks.exe' },
    @{ name = 'trufflehog';  version = 'v3.100.1'; url = 'https://github.com/trufflesecurity/trufflehog/releases/download/v3.100.1/trufflehog_3.100.1_windows_amd64.tar.gz'; sha256 = 'c09bf4660d3d38adb270932bb5cd58ee572867b315cf70dccfe3d217654016ea'; exe = 'trufflehog.exe' },
    @{ name = 'osv-scanner'; version = 'v2.7.1';        url = 'https://github.com/google/osv-scanner/releases/download/v2.7.1/osv-scanner_windows_amd64.exe';        sha256 = '7121dcf420aefbbf89a7f0050c4d3094e079ff93afd334dfc96f16b02ec85800';        exe = 'osv-scanner.exe' },
    @{ name = 'syft';        version = 'v1.57.2';       url = 'https://github.com/anchore/syft/releases/download/v1.57.2/syft_1.57.2_windows_amd64.zip';       sha256 = '0a10e03ffd124c304fd7e7491262dba2e5f68eb12378b106d7525146675b2e3a';       exe = 'syft.exe' }
)
$pythonPins = @('semgrep==1.188.0', 'zizmor==1.33.1')

foreach ($pin in $pins) {
    $target = Join-Path $tools $pin.exe
    if ((Test-Path $target) -and -not $Force) { Write-Host "$($pin.name) $($pin.version) vorhanden"; continue }
    $file = Join-Path $env:TEMP ([IO.Path]::GetFileName(([uri]$pin.url).AbsolutePath))
    Invoke-WebRequest -Uri $pin.url -OutFile $file -UseBasicParsing
    $hash = (Get-FileHash -Algorithm SHA256 $file).Hash.ToLowerInvariant()
    if ($hash -ne $pin.sha256) { Remove-Item $file -Force; throw "Prüfsumme falsch für $($pin.name): $hash (erwartet $($pin.sha256))" }
    if ($file.EndsWith('.zip')) { Expand-Archive -Path $file -DestinationPath (Join-Path $tools "_$($pin.name)") -Force; Copy-Item (Get-ChildItem (Join-Path $tools "_$($pin.name)") -Recurse -Filter $pin.exe | Select-Object -First 1).FullName $target -Force }
    elseif ($file.EndsWith('.tar.gz')) { $x = Join-Path $tools "_$($pin.name)"; New-Item -ItemType Directory -Force $x | Out-Null; tar -xzf $file -C $x; Copy-Item (Get-ChildItem $x -Recurse -Filter $pin.exe | Select-Object -First 1).FullName $target -Force }
    else { Copy-Item $file $target -Force }
    Remove-Item $file -Force
    Write-Host "$($pin.name) $($pin.version) installiert (SHA-256 geprüft)"
}

if ($SkipPython) { return }
$venv = Join-Path $tools 'venv'
if (-not (Test-Path (Join-Path $venv 'Scripts/python.exe')) -or $Force) { python -m venv $venv }
& (Join-Path $venv 'Scripts/python.exe') -m pip install --disable-pip-version-check --quiet --upgrade @pythonPins
if ($LASTEXITCODE) { throw 'Python-Werkzeuge konnten nicht installiert werden.' }
Write-Host "semgrep/zizmor installiert ($($pythonPins -join ', '))"

# Publishes a prepared EmberDeck version to GitHub. Run it ONLY after the maintainer has explicitly approved this
# version in words ("publish 0.18.0"): every run needs -Approved, and nothing here happens on a schedule or in CI.
#   default        checks everything, pushes the branch and creates a DRAFT release for that commit with the release
#                  files and notes. No tag is pushed: GitHub creates v<version> only when the draft is published, so a
#                  draft can still be deleted and redone without burning the version.
#   -MakePublic    publishes the existing draft as the latest release (separate approval: look at the draft first)
#   -PreRelease    marks the release as a pre-release (release candidates only; "latest" links then skip it)
# Before anything is sent: GitHub CLI signed in, clean working tree, on the default branch, release gate PASSED for
# exactly this commit and version (artifacts/release-notes/v<version>.gate.txt), successful runs of scripts/Test-UI.ps1
# and scripts/Test-Installer.ps1 on this code (scripts/release/TestRecord.ps1), files present and matching
# SHA256SUMS.txt, release notes present, no repository placeholder left. Never force-pushes, never rewrites history.
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [Parameter(Mandatory = $true)][switch]$Approved,
    [switch]$MakePublic,
    [switch]$PreRelease
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $root
# Windows PowerShell 5.1 turns redirected stderr of native programs into errors (fatal under Stop): run them here.
function Invoke-Native([scriptblock]$Command) {
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $Command 2>&1 | ForEach-Object { "$_" } } finally { $ErrorActionPreference = $previous }
}
if (-not $Approved) { throw 'Not approved. Publishing needs the explicit approval of the maintainer (-Approved).' }
$gh = (Get-Command gh -ErrorAction SilentlyContinue).Source
if (-not $gh) { $gh = Join-Path $root '.tools/gh/bin/gh.exe' }
if (-not (Test-Path $gh)) { throw 'GitHub CLI missing: scripts/release/Install-ReleaseTools.ps1' }
$null = Invoke-Native { & $gh auth status }
if ($LASTEXITCODE) { throw 'GitHub CLI is not signed in. The maintainer runs: gh auth login --web' }
$tag = "v$Version"

if ($MakePublic) {
    # Plain JSON, read here: Windows PowerShell 5.1 strips the double quotes of a jq string literal on the command line.
    $json = Invoke-Native { & $gh release view $tag --json isDraft,assets }
    if ($LASTEXITCODE) { throw "No release $tag found on GitHub ($($json -join ' '))." }
    $state = ($json -join "`n") | ConvertFrom-Json
    $assetNames = @($state.assets | ForEach-Object { $_.name })
    if (-not $state.isDraft) { Write-Host "$tag is already published."; exit 0 }
    if ($assetNames.Count -lt 5) { throw "Draft $tag has only $($assetNames.Count) files; expected installer, silent installer, SBOMs, checksums and signature." }
    if ($assetNames -notcontains 'EmberDeck-Setup.exe') { throw "Draft $tag has no EmberDeck-Setup.exe: the README's download button (releases/latest/download/EmberDeck-Setup.exe) would lead to a 404." }
    $publishArgs = @('release', 'edit', $tag, '--draft=false')
    if (-not $PreRelease) { $publishArgs += '--latest' }
    $out = Invoke-Native { & $gh @publishArgs }
    if ($LASTEXITCODE) { throw "Publishing the draft failed: $($out -join ' ')" }
    $null = Invoke-Native { git fetch origin --tags }
    Write-Host "Published $tag (GitHub created the tag)." -ForegroundColor Green
    if ([IO.File]::ReadAllText((Join-Path $root 'README.md')) -match 'releases/download/v\d') {
        Write-Host 'Note: the README download button still points at a versioned setup. Prepare-Release.ps1 switches it to releases/latest/download/EmberDeck-Setup.exe with the next version (ReleaseChecks.ps1, Update-DownloadLink).'
    }
    exit 0
}

# ---------- checks before anything leaves the PC ----------
$problems = @()
if (git status --porcelain) { $problems += 'working tree has uncommitted changes' }
$branch = (git rev-parse --abbrev-ref HEAD).Trim()
$head = (git rev-parse HEAD).Trim()
$default = Invoke-Native { & $gh repo view --json defaultBranchRef --jq .defaultBranchRef.name }
if ($LASTEXITCODE) { $problems += 'repository not found on GitHub (is origin set?)' }
elseif ($branch -ne "$default".Trim()) { $problems += "not on the default branch ($branch, expected $default)" }
$existing = Invoke-Native { & $gh release view $tag --json isDraft }
if (-not $LASTEXITCODE) { $problems += "a release $tag already exists on GitHub" }
$csprojVersion = ([xml](Get-Content src/EmberDeck/EmberDeck.csproj -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
if ($csprojVersion -ne $Version) { $problems += "EmberDeck.csproj has version $csprojVersion" }
$release = Join-Path $root "artifacts/release/$Version"
$notes = Join-Path $root "artifacts/release-notes/v$Version.md"
$stamp = Join-Path $root "artifacts/release-notes/v$Version.gate.txt"
if (-not (Test-Path $notes)) { $problems += "release notes missing ($notes); run Prepare-Release.ps1" }
if (-not (Test-Path $stamp)) { $problems += 'no record of a PASSED release gate for this version (run Prepare-Release.ps1)' }
else {
    $gate = Get-Content $stamp | ConvertFrom-StringData
    if ($gate.version -ne $Version) { $problems += "gate record is for version $($gate.version)" }
    if ($gate.android -ne 'passed' -and $gate.android -ne 'e2e-skipped') { $problems += 'the gate record has no passed Android checks (run Prepare-Release.ps1 again)' }
    if ($gate.iphone -ne 'passed' -and $gate.iphone -ne 'skipped') { $problems += 'the gate record has no result of the iPhone test (run Prepare-Release.ps1 again)' }
if ($gate.iphone -eq 'skipped') { Write-Warning "The phone page was NOT tested on iOS for this release: $($gate.iphoneSkipReason)" }
if ($gate.android -eq 'e2e-skipped') { Write-Warning "The Android app was NOT tested on the emulator for this release: $($gate.androidE2ESkipReason)" }
    $headTree = (git rev-parse 'HEAD^{tree}').Trim()
    if ($gate.tree -ne $headTree) { $problems += 'the committed content differs from what passed the release gate (run Prepare-Release.ps1 again)' }
}
# Host end-to-end and installer tests need a desktop and are not in the gate: each successful run leaves a record, and
# the committed code must be what they tested (only changelog, docs, "what's new", version numbers and files the run
# provably does not test may differ; scripts/security/GateScope.ps1).
foreach ($kind in 'ui', 'installer') {
    $result = & (Join-Path $PSScriptRoot 'TestRecord.ps1') -Kind $kind -Check
    if ($LASTEXITCODE) { $problems += "test record ($kind): $($result -join ' ')" } else { Write-Host "OK  $($result -join ' ')" }
}
$files = @(Get-ChildItem $release -File -ErrorAction SilentlyContinue)
$versionedSetup = $files | Where-Object Name -eq "EmberDeck-Setup-$Version.exe"
if (-not $versionedSetup) { $problems += "installer missing in $release" }
# The README's "Download for Windows" button links releases/latest/download/EmberDeck-Setup.exe: without this exact
# file (a copy of the versioned installer, made by scripts/Build.ps1 -Installer) it leads to a 404.
$fixedSetup = $files | Where-Object Name -eq 'EmberDeck-Setup.exe'
if (-not $fixedSetup) { $problems += "EmberDeck-Setup.exe missing in $release (download button; rebuild with scripts/Build.ps1 -Installer)" }
elseif ($versionedSetup -and (Get-FileHash -Algorithm SHA256 $fixedSetup.FullName).Hash -ne (Get-FileHash -Algorithm SHA256 $versionedSetup.FullName).Hash) { $problems += 'EmberDeck-Setup.exe differs from the versioned installer' }
$sums = Join-Path $release 'SHA256SUMS.txt'
if (Test-Path $sums) {
    foreach ($line in Get-Content $sums) {
        if ($line -notmatch '^([0-9a-fA-F]{64})\s+\*?(.+)$') { continue }
        $f = Join-Path $release $Matches[2].Trim()
        if (-not (Test-Path $f) -or (Get-FileHash -Algorithm SHA256 $f).Hash -ne $Matches[1].ToUpperInvariant()) { $problems += "checksum mismatch: $($Matches[2])" }
    }
} else { $problems += 'SHA256SUMS.txt missing' }
# The in-app updater installs only a release whose SHA256SUMS.txt carries a valid signature (UpdateSigningKey.ps1).
& (Join-Path $PSScriptRoot 'UpdateSigningKey.ps1') -Verify $release | Out-Null
if ($LASTEXITCODE) { $problems += 'update signature SHA256SUMS.txt.sig missing or invalid (signing key on this PC? run Prepare-Release.ps1 again)' }
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/release/Test-Docs.ps1 -RequireSlug
if ($LASTEXITCODE) { $problems += 'documentation checks failed' }
if ($problems) { $problems | ForEach-Object { Write-Host "BLOCKED  $_" -ForegroundColor Red }; exit 1 }

# ---------- push the branch, create the draft ----------
$out = Invoke-Native { git push origin $branch }
if ($LASTEXITCODE) { throw "Pushing the branch failed (the pre-push security gate may have blocked it): $($out -join ' ')" }
$upload = @($files | Where-Object { $_.Name -match "^EmberDeck-(Setup-)?$([regex]::Escape($Version))" -or $_.Name -in 'EmberDeck-Setup.exe', 'SHA256SUMS.txt', 'SHA256SUMS.txt.sig', 'CHANGELOG.md' } | ForEach-Object FullName)
$ghArgs = @('release', 'create', $tag, '--draft', '--target', $head, '--title', "EmberDeck $Version", '--notes-file', $notes)
if ($PreRelease) { $ghArgs += '--prerelease' }
$out = Invoke-Native { & $gh @ghArgs @upload }
if ($LASTEXITCODE) { throw "Creating the draft release failed: $($out -join ' ')" }
Write-Host ''
Write-Host "Draft release $tag created for $($head.Substring(0, 10)) with $($upload.Count) files. Check it on GitHub (Releases)," -ForegroundColor Green
Write-Host "then - after approval - run: scripts/release/Publish-Release.ps1 -Version $Version -Approved -MakePublic"

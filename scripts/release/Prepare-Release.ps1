# Prepares a new EmberDeck version locally. Nothing is pushed, tagged or uploaded.
#   1. sets the version (src/EmberDeck/EmberDeck.csproj, src/ui/package.json, package-lock.json)
#   2. moves CHANGELOG.md "## [Unreleased]" into "## [<version>] - <date>" (or uses an existing section) and checks
#      that src/ui/src/onboarding/whatsNew.ts has an entry for the version (German and English, for people; by hand);
#      before anything changes: an interface that changed visibly since the last tag needs a what's-new tour for the
#      minor version (src/ui/src/onboarding/newsTour.ts) or a reason with -NoTour
#   3. runs the release security gate: secrets, privacy, history, dependencies, SAST, tests and the installer build
#      with artifact checks and SBOM (scripts/security/Invoke-SecurityAudit.ps1 -Mode Release)
#   4. checks docs (markdownlint, links) and media metadata
#   5. writes the release notes to artifacts/release-notes/v<version>.md (from the changelog, the template and the
#      checksums) and prints the next steps
# Usage:  powershell -File scripts/release/Prepare-Release.ps1 -Version 0.18.0
#         -NotesOnly   only (re)write the release notes for an existing build
#         -RecordGate  only record that the gate passed for the current (committed or staged) content
#         -SkipGate    skip step 3 (only for trying the script; a release must not be published without the gate)
#         -NoTour "<reason>"   release without a what's-new tour although the interface changed visibly (step 2)
# The gate blocks on purpose while the history contains private commit identities. See docs/RELEASE.md.
param(
    [Parameter(Mandatory = $true)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [switch]$NotesOnly,
    [switch]$RecordGate,
    [switch]$SkipGate,
    # Leaves out the screen-fit check (scripts/showcase/Test-Fit.ps1 -Quick); only for an urgent fix, with a warning.
    [switch]$SkipFit,
    # Why this release has no what's-new tour although its interface changed visibly; kept in
    # artifacts/release-notes/v<version>.no-tour.txt.
    [string]$NoTour
)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$utf8 = New-Object Text.UTF8Encoding($false)
Set-Location $root
. (Join-Path $PSScriptRoot 'ReleaseChecks.ps1')
function Step([string]$text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan }
function Read-Text([string]$path) { [IO.File]::ReadAllText((Join-Path $root $path), $utf8) }
function Write-Text([string]$path, [string]$text) { [IO.File]::WriteAllText((Join-Path $root $path), $text, $utf8) }

function Get-RepoSlug {
    # "git remote" lists names on stdout only; asking for a missing remote would write to stderr (fatal in PS 5.1).
    if (@(git remote) -contains 'origin') {
        $url = git remote get-url origin
        if ($url -match 'github\.com[:/]([^/]+/[^/.]+?)(\.git)?$') { return $Matches[1] }
    }
    $readme = Read-Text 'README.md'
    if ($readme -match 'github\.com/([A-Za-z0-9-]+/[A-Za-z0-9._-]+)/actions') { return $Matches[1] }
    return 'OWNER/EmberDeck'
}

function Get-ChangelogSection([string]$v) {
    $log = Read-Text 'CHANGELOG.md'
    $m = [regex]::Match($log, "(?ms)^## \[$([regex]::Escape($v))\][^\n]*\n(.*?)(?=^## |\z)")
    if (-not $m.Success) { return $null }
    return ($m.Groups[1].Value -replace '(?m)^\[[^\]]+\]:.*$', '').Trim()
}

function Write-ReleaseNotes([string]$v) {
    $release = Join-Path $root "artifacts/release/$v"
    $sums = Join-Path $release 'SHA256SUMS.txt'
    if (-not (Test-Path $sums)) { throw "No build for $v ($sums missing)." }
    $section = Get-ChangelogSection $v
    if (-not $section) { throw "CHANGELOG.md has no section [$v]." }
    $lead = (($section -split "`n`n")[0]).Trim()
    $changes = if ($lead -notmatch '^###') { ($section.Substring($lead.Length)).Trim() } else { $section }
    $changes = $changes -replace '(?m)^### ', '#### '
    # Links relative to the repository (fine in CHANGELOG.md) do not work on the release page: point them at the tag.
    $changes = [regex]::Replace($changes, '\]\((?!https?://|#)([^)\s]+)\)', { param($m) "](https://github.com/$(Get-RepoSlug)/blob/v$v/$($m.Groups[1].Value))" })
    $preview = [int]($v.Split('.')[0]) -lt 1
    $intro = if ($preview) { "EmberDeck $v is a **public preview** of a free touch dashboard for small second screens on Windows." } else { "EmberDeck ${v}: a free touch dashboard for small second screens on Windows." }
    if ($lead -and $lead -notmatch '^###') { $intro += " $lead" }
    $whatsNew = Read-Text 'src/ui/src/onboarding/whatsNew.ts'
    # release("x.y.z", [German items], [English items]): the German list goes into the German part of the notes.
    $entry = [regex]::Match($whatsNew, "(?s)release\(`"$([regex]::Escape($v))`",\s*\[(.*?)\],\s*\[")
    $german = if ($entry.Success) { (([regex]::Matches($entry.Groups[1].Value, '"((?:[^"\\]|\\.)*)"') | ForEach-Object { $_.Groups[1].Value }) -join ' ') } else { '' }
    $notes = (Read-Text 'scripts/release/release-notes.template.md').
        Replace('{{INTRO}}', $intro).Replace('{{CHANGES}}', $changes).Replace('{{VERSION}}', $v).
        Replace('{{REPO}}', (Get-RepoSlug)).Replace('{{CHECKSUMS}}', ([IO.File]::ReadAllText($sums, $utf8)).Trim()).
        Replace('{{GERMAN}}', $german)
    $dir = Join-Path $root 'artifacts/release-notes'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $file = Join-Path $dir "v$v.md"
    [IO.File]::WriteAllText($file, $notes, $utf8)
    return $file
}

# Records which version and which content (git tree of the staged state) passed the release gate. The version step stages
# its files, so committing them ("Release <version>") yields exactly this tree; Publish-Release.ps1 compares it with HEAD.
function Write-GateRecord([string]$v) {
    $report = Get-ChildItem (Join-Path $root 'artifacts/security') -Filter 'gate-release-*.md' | Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $report -or -not (Select-String -Path $report.FullName -Pattern '\*\*PASSED\*\*' -Quiet)) { throw 'No PASSED release gate report found.' }
    $dir = Join-Path $root 'artifacts/release-notes'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $tree = (git write-tree).Trim()
    [IO.File]::WriteAllText((Join-Path $dir "v$v.gate.txt"), "version=$v`ntree=$tree`nreport=$($report.Name)`n", $utf8)
}

if ($NotesOnly) { Write-Host "Release notes: $(Write-ReleaseNotes $Version)"; exit 0 }
if ($RecordGate) { Write-GateRecord $Version; Write-Host "Gate record written for $Version."; exit 0 }

# What's-new tour, checked before anything changes: an interface that changed visibly since the last tag (the same
# measure as the full screen-fit advice in step 4) needs a tour for the new minor version in newsTour.ts, or a reason
# (-NoTour). A patch version may show its minor version's tour.
$lastTag = git describe --tags --abbrev=0 --match 'v*' 2>$null
$layoutChange = if ($lastTag) { Get-LayoutChange @(git diff --numstat $lastTag -- src/ui/src) } else { [pscustomobject]@{ files = 0; lines = 0; visible = $false } }
$tour = Test-ReleaseTour $Version $layoutChange (Get-TourVersions (Read-Text 'src/ui/src/onboarding/newsTour.ts')) $NoTour $(if ($lastTag) { $lastTag } else { 'the start' })
if (-not $tour.ok) { throw $tour.message }
if ($NoTour -and $tour.needed -and -not $tour.tour) {
    Write-Warning "Released without a what's-new tour: $NoTour"
    $dir = Join-Path $root 'artifacts/release-notes'; New-Item -ItemType Directory -Force $dir | Out-Null
    [IO.File]::WriteAllText((Join-Path $dir "v$Version.no-tour.txt"), "version=$Version`nsince=$lastTag`nlayoutFiles=$($layoutChange.files)`nlayoutLines=$($layoutChange.lines)`nreason=$NoTour`n", $utf8)
} elseif ($NoTour) { Write-Host "-NoTour is not needed: $($tour.message)" }

Step "1/5 Version $Version"
$csproj = Read-Text 'src/EmberDeck/EmberDeck.csproj'
$current = [regex]::Match($csproj, '<Version>([^<]+)</Version>').Groups[1].Value
if ([version]$Version -lt [version]$current) { throw "Version $Version is lower than the current version $current." }
Write-Text 'src/EmberDeck/EmberDeck.csproj' ($csproj -replace '<Version>[^<]+</Version>', "<Version>$Version</Version>")
$pkg = Read-Text 'src/ui/package.json'
Write-Text 'src/ui/package.json' ([regex]::Replace($pkg, '("version":\s*")[^"]+(")', "`${1}$Version`${2}", 'None', [TimeSpan]::FromSeconds(1)))
$lock = (Read-Text 'src/ui/package-lock.json') -split "`n"
for ($i = 0; $i -lt [Math]::Min(15, $lock.Count); $i++) { if ($lock[$i] -match '^\s*"version": "[^"]+",') { $lock[$i] = $lock[$i] -replace '"version": "[^"]+"', "`"version`": `"$Version`"" } }
Write-Text 'src/ui/package-lock.json' ($lock -join "`n")
git add -- src/EmberDeck/EmberDeck.csproj src/ui/package.json src/ui/package-lock.json
Write-Host "$current -> $Version"

Step '2/5 Changelog and "what is new"'
$log = Read-Text 'CHANGELOG.md'
if (-not (Get-ChangelogSection $Version)) {
    $unreleased = [regex]::Match($log, "(?ms)^## \[Unreleased\][^\n]*\n(.*?)(?=^## |\z)")
    if (-not $unreleased.Success -or -not $unreleased.Groups[1].Value.Trim()) { throw 'CHANGELOG.md: no entries under "## [Unreleased]" and no section for this version. Describe the changes first.' }
    $date = Get-Date -Format 'yyyy-MM-dd'
    $log = $log.Remove($unreleased.Index, $unreleased.Length).Insert($unreleased.Index, "## [Unreleased]`n`n## [$Version] - $date`n`n$($unreleased.Groups[1].Value.Trim())`n`n")
    $slug = Get-RepoSlug
    $log = $log -replace '(?m)^\[Unreleased\]:.*$', "[Unreleased]: https://github.com/$slug/compare/v$Version...HEAD`n[$Version]: https://github.com/$slug/releases/tag/v$Version"
    Write-Text 'CHANGELOG.md' $log
    git add -- CHANGELOG.md
    Write-Host "CHANGELOG.md: Unreleased -> [$Version] - $date"
} else { Write-Host "CHANGELOG.md: section [$Version] present" }
if ((Read-Text 'src/ui/src/onboarding/whatsNew.ts') -notmatch "release\(`"$([regex]::Escape($Version))`",\s*\[") {
    throw "src/ui/src/onboarding/whatsNew.ts has no entry for $Version. Add a short summary for people in German and English (1-3 items), then run again."
}
Write-Host 'whatsNew.ts: entry present'
Write-Host "newsTour.ts: $($tour.message)"

Step '3/5 Release security gate (tests, scans, installer build, artifact checks, SBOM)'
if ($SkipGate) { Write-Warning 'Gate skipped (-SkipGate). Do not publish this build.' }
else {
    if (git status --porcelain -- . ':!src/EmberDeck/EmberDeck.csproj' ':!src/ui/package.json' ':!src/ui/package-lock.json' ':!CHANGELOG.md') {
        throw 'Commit your other changes first: the gate and the build must match one commit.'
    }
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/security/Invoke-SecurityAudit.ps1 -Mode Release
    if ($LASTEXITCODE) { throw 'Release gate BLOCKED. Fix the failing checks (report in artifacts/security/) and run again.' }
    Write-GateRecord $Version
}

Step '4/5 Documentation and media'
$docArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/release/Test-Docs.ps1')
if ((Get-RepoSlug) -ne 'OWNER/EmberDeck') { $docArgs += '-RequireSlug' }
powershell @docArgs
if ($LASTEXITCODE) { throw 'Documentation checks failed.' }
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/showcase/Optimize-Media.ps1 -Check
if ($LASTEXITCODE) { throw 'Media metadata check failed.' }
# Screen fit: every template and fixed view must stay inside the window on every screen size, orientation and scaling
# (a community report showed a portrait panel cut off on the right). Real host, demo data, its own data folder.
if ($SkipFit) { Write-Warning 'Screen-fit check skipped (-SkipFit). Run scripts/showcase/Test-Fit.ps1 before the next release.' }
else {
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/showcase/Test-Fit.ps1 -Quick
    if ($LASTEXITCODE) { throw 'Screen fit failed: something sticks out of the window (artifacts/qa/fit-en/summary.txt).' }
}
# The quick check covers English at 100/150/200 % only (a few minutes); the full one (all scalings, English and
# German) takes over 20 minutes. Recommend it explicitly when much of the layout changed since the last release.
$fitAdvice = $null
if ($lastTag) {
    # The measure of a visible interface change (scripts/release/ReleaseChecks.ps1), the same as for the tour above.
    $layoutChange = Get-LayoutChange @(git diff --numstat $lastTag -- src/ui/src)
    if ($layoutChange.visible) {
        $fitAdvice = "Much layout changed since ${lastTag} ($($layoutChange.files) files, $($layoutChange.lines) lines): please also run the full screen test " +
            "(scripts/showcase/Test-Fit.ps1 -Language both, over 20 minutes) - the quick check only covers English at " +
            "100/150/200 % and can miss content cut off at other scalings or by longer German texts."
        Write-Warning $fitAdvice
    }
}

Step '5/5 Release notes'
$notes = Write-ReleaseNotes $Version
Write-Host "Release notes: $notes"
Write-Host ''
Write-Host "Prepared EmberDeck $Version. Files: artifacts/release/$Version" -ForegroundColor Green
if ($fitAdvice) { Write-Host "RECOMMENDED before publishing: $fitAdvice" -ForegroundColor Yellow }
foreach ($kind in 'ui', 'installer') {
    $record = & (Join-Path $PSScriptRoot 'TestRecord.ps1') -Kind $kind -Check
    if ($LASTEXITCODE) { Write-Host "NEEDED before publishing: $($record -join ' ')" -ForegroundColor Yellow }
}
Write-Host 'Next: review the staged diff, the release notes and the files, commit them ("Release <version>"), then - only after the'
Write-Host "maintainer's explicit approval - run: scripts/release/Publish-Release.ps1 -Version $Version -Approved"

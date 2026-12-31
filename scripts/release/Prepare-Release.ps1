# Prepares a new EmberDeck version locally. Nothing is pushed, tagged or uploaded.
#   1. sets the version (src/EmberDeck/EmberDeck.csproj, src/ui/package.json, package-lock.json)
#   2. moves CHANGELOG.md "## [Unreleased]" into "## [<version>] - <date>" (or uses an existing section) and checks
#      that src/ui/src/onboarding/whatsNew.ts has an entry for the version (German and English, for people; by hand);
#      before anything changes: an interface that changed visibly since the last tag needs a what's-new tour for the
#      minor version (src/ui/src/onboarding/newsTour.ts) or a reason with -NoTour
#   3. runs the release security gate: secrets, privacy, history, dependencies, SAST, tests and the installer build
#      with artifact checks and SBOM (scripts/security/Invoke-SecurityAudit.ps1 -Mode Release)
#   4. checks docs (markdownlint, links), media metadata and the screen fit (reused when neither interface nor host
#      changed since its last successful run, scripts/release/TestRecord.ps1 -Kind fit)
#   5. writes the release notes to artifacts/release-notes/v<version>.md (from the changelog, the template and the
#      checksums) and prints the next steps and the time every step took
# Usage:  powershell -File scripts/release/Prepare-Release.ps1 -Version 0.18.0
#         -NotesOnly   only (re)write the release notes for an existing build
#         -RecordGate  only record that the gate passed for the current (committed or staged) content; needs an existing
#                      record of this version with a passed Android check (step 3b) for the same tree, which it carries
#                      over - otherwise a full run is needed
#         -SkipGate    skip step 3 (only for trying the script; a release must not be published without the gate)
#         -NoTour "<reason>"   release without a what's-new tour although the interface changed visibly (step 2)
#         -SkipAndroidE2E "<reason>"   no emulator test of the Android app (step 3b); without an emulator the release
#                      is blocked instead of passing silently. The app's four checks: APK built and signed with the
#                      release certificate, versionCode raised (certificate unchanged), Test-AndroidLogic.ps1 green,
#                      Test-AndroidApp.ps1 and Test-AndroidShare.ps1 green. -DryRun lists and runs them as well.
#         -SkipIPhone "<reason>"   no test of the phone page on the virtual iPhone (step 3c, scripts/iphone/Test-IPhone.ps1);
#                      without a virtual iPhone the release is blocked instead of passing silently. The run is reused while
#                      the phone page is unchanged; with enough free memory it runs at the same time as the Android
#                      emulator, otherwise after it (scripts/TestRoom.ps1).
#         -Fresh       reuse nothing: every test and the screen fit run again
#         -DryRun      trial run without -Version: sets no version, moves no changelog, stages and commits nothing,
#                      writes no gate record and no release notes; the gate builds into artifacts/dry-run/ (without
#                      update signature) and the step times go to artifacts/dry-run/timing.txt
# The gate blocks on purpose while the history contains private commit identities. See docs/RELEASE.md.
param(
    [ValidatePattern('^(\d+\.\d+\.\d+)?$')][string]$Version,
    [switch]$NotesOnly,
    [switch]$RecordGate,
    [switch]$SkipGate,
    # Leaves out the screen-fit check (scripts/showcase/Test-Fit.ps1 -Quick); only for an urgent fix, with a warning.
    [switch]$SkipFit,
    # Why this release has no what's-new tour although its interface changed visibly; kept in
    # artifacts/release-notes/v<version>.no-tour.txt.
    [string]$NoTour,
    [switch]$Fresh,
    # Why the app was not tested on the Android emulator (step 3b), for example "no emulator on this PC, tested on a
    # real phone". Without it a missing emulator blocks the release; the reason is kept in
    # artifacts/release-notes/v<version>.no-android-e2e.txt.
    [string]$SkipAndroidE2E,
    # Why the phone page was not tested on the virtual iPhone (step 3c); kept in
    # artifacts/release-notes/v<version>.no-iphone.txt.
    [string]$SkipIPhone,
    [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
if ($DryRun -and ($Version -or $NotesOnly -or $RecordGate)) { throw '-DryRun sets no version: use it without -Version, -NotesOnly and -RecordGate.' }
if (-not $DryRun -and -not $Version) { throw 'Give the new version: -Version x.y.z (or -DryRun for a trial run).' }
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$utf8 = New-Object Text.UTF8Encoding($false)
Set-Location $root
. (Join-Path $PSScriptRoot 'ReleaseChecks.ps1')
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'security/GateScope.ps1')
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'TestRoom.ps1')
# Time of every step, printed at the end (and kept for a dry run).
$timings = New-Object System.Collections.Generic.List[object]
$stepWatch = [Diagnostics.Stopwatch]::StartNew(); $allWatch = [Diagnostics.Stopwatch]::StartNew(); $stepName = 'Pre-check (what''s-new tour)'
function Step([string]$text) {
    $timings.Add([pscustomobject]@{ step = $stepName; seconds = [Math]::Round($stepWatch.Elapsed.TotalSeconds, 1) })
    $script:stepName = $text; $stepWatch.Restart()
    Write-Host ''; Write-Host "== $text" -ForegroundColor Cyan
}
function Write-Timings {
    $timings.Add([pscustomobject]@{ step = $stepName; seconds = [Math]::Round($stepWatch.Elapsed.TotalSeconds, 1) })
    $lines = @($timings | ForEach-Object { '{0,8:N1} s  {1}' -f $_.seconds, $_.step }) + ('{0,8:N1} s  total' -f $allWatch.Elapsed.TotalSeconds)
    Write-Host ''; Write-Host 'Time per step:'; $lines | ForEach-Object { Write-Host $_ }
    $lines
}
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
function Write-GateRecord([string]$v, [string]$androidExtra = '') {
    $report = Get-ChildItem (Join-Path $root 'artifacts/security') -Filter 'gate-release-*.md' | Sort-Object LastWriteTime | Select-Object -Last 1
    if (-not $report -or -not (Select-String -Path $report.FullName -Pattern '\*\*PASSED\*\*' -Quiet)) { throw 'No PASSED release gate report found.' }
    $dir = Join-Path $root 'artifacts/release-notes'
    New-Item -ItemType Directory -Force $dir | Out-Null
    $tree = (git write-tree).Trim()
    [IO.File]::WriteAllText((Join-Path $dir "v$v.gate.txt"), "version=$v`ntree=$tree`nreport=$($report.Name)`n$androidExtra", $utf8)
}

if ($NotesOnly) { Write-Host "Release notes: $(Write-ReleaseNotes $Version)"; exit 0 }
if ($RecordGate) {
    # Re-records an already green gate for the current content without running it again, but never invents an Android
    # result: the existing record must carry a passed (or skipped-with-reason) Android check for exactly this tree.
    $old = Join-Path $root "artifacts/release-notes/v$Version.gate.txt"
    $carry = Get-AndroidGateCarry $(if (Test-Path -LiteralPath $old) { [IO.File]::ReadAllText($old, $utf8) } else { '' }) (git write-tree).Trim()
    if (-not $carry.ok) { throw $carry.message }
    Write-GateRecord $Version $carry.lines; Write-Host "Gate record written for $Version (Android result carried over: $($carry.android))."; exit 0
}

# What's-new tour, checked before anything changes: an interface that changed visibly since the last tag (the same
# measure as the full screen-fit advice in step 4) needs a tour for the new minor version in newsTour.ts, or a reason
# (-NoTour). A patch version may show its minor version's tour.
$lastTag = git describe --tags --abbrev=0 --match 'v*' 2>$null
$layoutChange = if ($lastTag) { Get-LayoutChange @(git diff --numstat $lastTag -- src/ui/src) } else { [pscustomobject]@{ files = 0; lines = 0; visible = $false } }
if ($DryRun) { $tour = [pscustomobject]@{ ok = $true; message = 'not checked in a dry run (no new version)' } }
else { $tour = Test-ReleaseTour $Version $layoutChange (Get-TourVersions (Read-Text 'src/ui/src/onboarding/newsTour.ts')) $NoTour $(if ($lastTag) { $lastTag } else { 'the start' }) }
if (-not $tour.ok) { throw $tour.message }
if ($NoTour -and $tour.needed -and -not $tour.tour) {
    Write-Warning "Released without a what's-new tour: $NoTour"
    $dir = Join-Path $root 'artifacts/release-notes'; New-Item -ItemType Directory -Force $dir | Out-Null
    [IO.File]::WriteAllText((Join-Path $dir "v$Version.no-tour.txt"), "version=$Version`nsince=$lastTag`nlayoutFiles=$($layoutChange.files)`nlayoutLines=$($layoutChange.lines)`nreason=$NoTour`n", $utf8)
} elseif ($NoTour) { Write-Host "-NoTour is not needed: $($tour.message)" }

# Android app, checked before anything changes as well: a release whose app (android/ or the build steps that shape the
# APK) changed since the last tag needs a higher versionCode in android/version.properties, otherwise EmberDeck never
# updates the app on the phones; and the release certificate never changes once a release shipped the app.
$androidSince = $(if ($lastTag) { $lastTag } else { 'the start' })
$androidChanged = if ($lastTag) { @(git diff --name-only $lastTag -- android scripts/android/Build-Apk.ps1 scripts/android/AndroidTools.ps1) } else { @() }
$androidBefore = ''
if ($lastTag -and (git ls-tree --name-only $lastTag -- android/version.properties)) { $androidBefore = (git show "${lastTag}:android/version.properties") -join "`n" }
$certificateBefore = ''
if ($lastTag -and (git ls-tree --name-only $lastTag -- android/release-cert.sha256)) { $certificateBefore = (git show "${lastTag}:android/release-cert.sha256") -join "`n" }
foreach ($android in @((Test-AndroidVersion $androidChanged $androidBefore (Read-Text 'android/version.properties') $androidSince),
        (Test-AndroidCertificate $certificateBefore (Read-Text 'android/release-cert.sha256') $androidSince))) {
    if (-not $android.ok) { if ($DryRun) { Write-Warning $android.message } else { throw $android.message } }
    else { Write-Host "Android app: $($android.message)" }
}

if ($DryRun) {
    $Version = ([regex]::Match((Read-Text 'src/EmberDeck/EmberDeck.csproj'), '<Version>([^<]+)</Version>')).Groups[1].Value
    Step "1-2/5 Dry run with the current version ${Version}: no version set, no changelog moved, nothing staged"
} else {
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
# Download button: from a versioned setup to releases/latest/download/EmberDeck-Setup.exe once the last published release
# carries that file (ReleaseChecks.ps1, Update-DownloadLink).
$lastPublishScript = if ($lastTag -and (git ls-tree --name-only $lastTag -- scripts/release/Publish-Release.ps1)) { (git show "${lastTag}:scripts/release/Publish-Release.ps1") -join "`n" } else { '' }
foreach ($doc in 'README.md', 'README.de.md', 'docs/getting-started.md') {
    $text = Read-Text $doc
    $linked = Update-DownloadLink $text $lastPublishScript
    if ($linked -ne $text) { Write-Text $doc $linked; git add -- $doc; Write-Host "Download button in ${doc}: releases/latest/download/EmberDeck-Setup.exe" }
}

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
}

Step '3/5 Release security gate (tests, scans, installer build, artifact checks, SBOM)'
# The gate record is written only after step 3b (Android) passed; an older record of this version never stays valid.
if (-not $DryRun) { Remove-Item -LiteralPath (Join-Path $root "artifacts/release-notes/v$Version.gate.txt") -Force -ErrorAction SilentlyContinue }
if ($SkipGate) { Write-Warning 'Gate skipped (-SkipGate). Do not publish this build.' }
else {
    if (git status --porcelain -- . ':!src/EmberDeck/EmberDeck.csproj' ':!src/ui/package.json' ':!src/ui/package-lock.json' ':!CHANGELOG.md') {
        if (-not $DryRun) { throw 'Commit your other changes first: the gate and the build must match one commit.' }
        Write-Warning 'Dry run with uncommitted changes: the gate checks the working tree as it is.'
    }
    $gateArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/security/Invoke-SecurityAudit.ps1', '-Mode', 'Release')
    if ($Fresh) { $gateArgs += '-Fresh' }
    if ($DryRun) { $gateArgs += '-DryRun' }
    powershell @gateArgs
    if ($LASTEXITCODE) { throw 'Release gate BLOCKED. Fix the failing checks (report in artifacts/security/) and run again.' }
}

Step '3b/5 Android app (APK, logic tests, emulator test)'
# The four Android checks of every release (the version and certificate checks ran before step 1):
#   1. APK built and signed with the release certificate (Build.ps1 -Installer + the gate's artifact check)
#   2. versionCode raised when android/** or the APK build steps changed since the last tag; certificate unchanged
#   3. scripts/android/Test-AndroidLogic.ps1 green
#   4. scripts/android/Test-AndroidApp.ps1 (page, cable, pairing) and Test-AndroidShare.ps1 (notifications, files, with a
#      restart of the phone) green on the emulator (or -SkipAndroidE2E "<reason>", never a silent pass)
$apkPath = 'artifacts/android/EmberDeck.apk'
$apkFile = Join-Path $root $apkPath
$apkShipped = Join-Path $root 'artifacts/publish/android/EmberDeck.apk'
$apkBuilt = Test-AndroidApkBuilt (Test-Path -LiteralPath $apkFile) $apkPath `
    $(if (Test-Path -LiteralPath $apkFile) { (Get-FileHash -Algorithm SHA256 -LiteralPath $apkFile).Hash } else { '' }) `
    $(if (Test-Path -LiteralPath $apkShipped) { (Get-FileHash -Algorithm SHA256 -LiteralPath $apkShipped).Hash } else { '-' })
if ($SkipGate) { Write-Warning 'Android check 1 (APK build and signature) belongs to the gate, which was skipped.' }
elseif (-not $apkBuilt.ok) { throw $apkBuilt.message }
else { Write-Host "Android 1/4 APK: $($apkBuilt.message)" -ForegroundColor Green }
Write-Host "Android 2/4 version and certificate: checked before step 1 (versionCode raised when the app changed since $androidSince; certificate unchanged)"
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android/Test-AndroidLogic.ps1
$logicRun = Test-AndroidLogicRun $LASTEXITCODE
if (-not $logicRun.ok) { throw $logicRun.message }
Write-Host "Android 3/4 logic tests: $($logicRun.message)" -ForegroundColor Green
$skipE2E = $PSBoundParameters.ContainsKey('SkipAndroidE2E')
$e2eRun = $null
# The iPhone test (step 3c) starts here already when both phones fit into the memory at the same time.
# Not named like the parameter: PowerShell does not tell upper from lower case and would overwrite the reason.
$withoutIPhone = $PSBoundParameters.ContainsKey('SkipIPhone')
$iphoneState = if ($withoutIPhone -or $Fresh -or $env:EMBERDECK_GATE_FRESH -eq '1') { $null } else { Test-GateRecord $root 'iphone' (Get-GateWorkingTree $root) }
$iphoneNeeded = -not $withoutIPhone -and -not ($iphoneState -and $iphoneState.ok)
$iphoneBeside = $null
$iphoneArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/iphone/Test-IPhone.ps1')
if ($skipE2E) { $e2eRun = Test-AndroidE2ERun 0 $SkipAndroidE2E }
else {
    # Test-AndroidApp.ps1 runs the Debug host of this working copy as it is. The gate's .NET tests built that host before
    # its release build rebuilt the interface, so it still served a page of the old version; a page whose version
    # differs from the host's is "outdated" and never connects (0.31.0). Build both again, as Test-UI.ps1 and
    # Test-Fit.ps1 do, so host and page carry the new version.
    npm run build --prefix src/ui
    if ($LASTEXITCODE) { throw 'Interface build for the Android emulator test failed.' }
    dotnet build src/EmberDeck/EmberDeck.csproj --nologo -v:q
    if ($LASTEXITCODE) { throw 'Debug host build for the Android emulator test failed.' }
    if ($iphoneNeeded) {
        $plan = Get-TestPlan @('android', 'iphone') (Get-FreeTestMemory) ([Environment]::ProcessorCount)
        Write-Host "Phones: $($plan.message)"
        if ($plan.plan -eq 'together') {
            $iphoneLog = Join-Path $root 'artifacts/iphone/test.log'
            New-Item -ItemType Directory -Force (Split-Path $iphoneLog) | Out-Null
            $iphoneBeside = Start-Process powershell -ArgumentList ($iphoneArgs + '-SkipBuild') -WorkingDirectory $root -WindowStyle Hidden -PassThru -RedirectStandardOutput $iphoneLog -RedirectStandardError "$iphoneLog.err"
            $null = $iphoneBeside.Handle # keeps its exit code readable
        }
    }
    # One after the other, each with an emulator of its own; Test-AndroidShare.ps1 needs no EmberDeck (a stand-in PC).
    try {
        powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android/Test-AndroidApp.ps1
        $e2eRun = Test-AndroidE2ERun $LASTEXITCODE $null 'Test-AndroidApp.ps1'
        if ($e2eRun.ok) {
            powershell -NoProfile -ExecutionPolicy Bypass -File scripts/android/Test-AndroidShare.ps1 -Reboot
            $e2eRun = Test-AndroidE2ERun $LASTEXITCODE $null 'Test-AndroidShare.ps1'
            if ($e2eRun.ok) { $e2eRun.message = 'Test-AndroidApp.ps1 and Test-AndroidShare.ps1 passed on the emulator' }
        }
    } finally {
        # Never left behind: the run shuts its iPhone down itself.
        if ($iphoneBeside) { $iphoneBeside.WaitForExit() }
    }
}
if (-not $e2eRun.ok) { throw $e2eRun.message }
if ($e2eRun.skipped) {
    Write-Warning "Android 4/4 emulator test: $($e2eRun.message)"
    if (-not $DryRun) {
        $dir = Join-Path $root 'artifacts/release-notes'; New-Item -ItemType Directory -Force $dir | Out-Null
        [IO.File]::WriteAllText((Join-Path $dir "v$Version.no-android-e2e.txt"), "version=$Version`nreason=$($SkipAndroidE2E.Trim())`n", $utf8)
    }
} else { Write-Host "Android 4/4 emulator test: $($e2eRun.message)" -ForegroundColor Green }

Step '3c/5 iPhone (the phone page on a real iOS)'
$iphoneRun = $null
if ($withoutIPhone) { $iphoneRun = Test-IPhoneRun 0 $SkipIPhone }
elseif (-not $iphoneNeeded) {
    $iphoneRun = Test-IPhoneRun 0 $null
    $iphoneRun.message = "passed on $("$($iphoneState.record.commit)".Substring(0, 10)) ($($iphoneState.record.time)); phone page unchanged since then - result reused"
}
else {
    $iphoneCode = 1
    if ($iphoneBeside) {
        $iphoneCode = $iphoneBeside.ExitCode
        Get-Content -LiteralPath $iphoneLog -Encoding UTF8 | Select-Object -Last 25 | ForEach-Object { Write-Host "  $_" }
    }
    # Alone, when it had no company, and once more when it failed beside the emulator: a busy PC is no fault of the page.
    if (-not $iphoneBeside -or $iphoneCode) {
        if ($iphoneBeside) { Write-Warning "The iPhone test did not pass beside the emulator (exit code $iphoneCode): once more alone." }
        powershell @iphoneArgs
        $iphoneCode = $LASTEXITCODE
    }
    $iphoneRun = Test-IPhoneRun $iphoneCode $null
}
if (-not $iphoneRun.ok) { throw $iphoneRun.message }
if ($iphoneRun.skipped) {
    Write-Warning "iPhone: $($iphoneRun.message)"
    if (-not $DryRun) {
        $dir = Join-Path $root 'artifacts/release-notes'; New-Item -ItemType Directory -Force $dir | Out-Null
        [IO.File]::WriteAllText((Join-Path $dir "v$Version.no-iphone.txt"), "version=$Version`nreason=$($SkipIPhone.Trim())`n", $utf8)
    }
} else { Write-Host "iPhone: $($iphoneRun.message)" -ForegroundColor Green }
# Only now (gate passed, every Android check and the iPhone test passed or were skipped with a reason) does the release get its
# gate record; Publish-Release.ps1 shows the skip reasons.
if (-not $DryRun -and -not $SkipGate) {
    $androidRecord = "android=$(if ($e2eRun.skipped) { 'e2e-skipped' } else { 'passed' })`n"
    if ($e2eRun.skipped) { $androidRecord += "androidE2ESkipReason=$((("$SkipAndroidE2E".Trim()) -replace '[\r\n\\]+', ' '))`n" }
    $androidRecord += "iphone=$(if ($iphoneRun.skipped) { 'skipped' } else { 'passed' })`n"
    if ($iphoneRun.skipped) { $androidRecord += "iphoneSkipReason=$((("$SkipIPhone".Trim()) -replace '[\r\n\\]+', ' '))`n" }
    Write-GateRecord $Version $androidRecord
}

Step '4/5 Documentation and media'
$docArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/release/Test-Docs.ps1')
if ((Get-RepoSlug) -ne 'OWNER/EmberDeck') { $docArgs += '-RequireSlug' }
powershell @docArgs
if ($LASTEXITCODE) { throw 'Documentation checks failed.' }
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/showcase/Optimize-Media.ps1 -Check
if ($LASTEXITCODE) { throw 'Media metadata check failed.' }
Step '4b/5 Screen fit'
# Screen fit: every template and fixed view must stay inside the window on every screen size, orientation and scaling
# (a community report showed a portrait panel cut off on the right). Real host, demo data, its own data folder.
# Reused when git proves that nothing it depends on (interface, host, the check itself) changed since its last
# successful run on this checkout (scripts/security/GateScope.ps1, kind "fit"; release bookkeeping does not count).
$fitState = if ($SkipFit -or $Fresh -or $env:EMBERDECK_GATE_FRESH -eq '1') { $null } else { Test-GateRecord $root 'fit' (Get-GateWorkingTree $root) }
if ($SkipFit) { Write-Warning 'Screen-fit check skipped (-SkipFit). Run scripts/showcase/Test-Fit.ps1 before the next release.' }
elseif ($fitState -and $fitState.ok) {
    Write-Host "Screen fit: passed on $("$($fitState.record.commit)".Substring(0, 10)) ($($fitState.record.time)); interface and host unchanged since then - result reused" -ForegroundColor Green
}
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

if ($DryRun) {
    $timing = Write-Timings
    $dir = Join-Path $root 'artifacts/dry-run'; New-Item -ItemType Directory -Force $dir | Out-Null
    [IO.File]::WriteAllLines((Join-Path $dir 'timing.txt'), @("Dry run $(Get-Date -Format 'yyyy-MM-dd HH:mm') on $(git rev-parse --short HEAD) (version $Version)") + $timing, $utf8)
    Write-Host ''
    Write-Host "Dry run finished: nothing was staged or committed, no release notes, no gate record. Build: artifacts/dry-run/release/$Version" -ForegroundColor Green
    if ($fitAdvice) { Write-Host "Note: $fitAdvice" -ForegroundColor Yellow }
    exit 0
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
    else { Write-Host "Not needed again: $($record -join ' ')" }
}
$null = Write-Timings
Write-Host 'Next: review the staged diff, the release notes and the files, commit them ("Release <version>"), then - only after the'
Write-Host "maintainer's explicit approval - run: scripts/release/Publish-Release.ps1 -Version $Version -Approved"

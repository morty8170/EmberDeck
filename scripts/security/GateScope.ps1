# Which content a check depends on, and whether that content is unchanged since a recorded successful run. Dot-sourced
# by Invoke-SecurityAudit.ps1 (reuse of test results), scripts/release/TestRecord.ps1 (records of the host UI, installer
# and screen-fit runs) and Prepare-Release.ps1. A result is reused only when git shows that nothing the check depends on
# changed since its recorded run (compared as git trees of the tested content, like TestRecord always did).
#
# Rule: every check lists the paths that provably cannot change its result (it never reads them, they are not part of
# what it builds or runs); every other change counts. A new or unknown file therefore always runs the check again.
# Version numbers (EmberDeck.csproj, package.json, package-lock.json) count as unchanged when nothing but the version
# differs. Records live in artifacts/test-records/<kind>.json (git-ignored, local to this checkout).

# Public documentation that no test, build or check of the program reads (DESIGN_SYSTEM.md and THIRD_PARTY_NOTICES.md
# are read by UI tests and stay out of this list).
$GateDocs = @('^docs/', '^(README|README\.de|CHANGELOG|BUGS|CONTRIBUTING|CODE_OF_CONDUCT|SECURITY)\.md$', '^\.markdownlint-cli2\.jsonc$', '^lychee\.toml$')
# Release bookkeeping for the desktop test runs (unchanged rule of TestRecord.ps1): Markdown at the top level, docs/
# and the "what's new" texts, which no host, installer or screen-fit test opens.
$GateBookkeeping = @('^[^/]+\.md$', '^docs/', '^src/ui/src/onboarding/whatsNew\.ts$')
# The secret scanner's list: only scripts/security reads it, which the interface, screen-fit and iPhone runs never open. The
# installer run counts it, because its test build is scanned with it.
$GateScannerList = @('^\.gitleaks\.toml$')
# How the virtual iPhone is started and stopped: only the iPhone run opens this folder. scripts/TestRoom.ps1 stays outside of it.
$GateIPhoneScripts = @('^scripts/iphone/')
$GateVersionFiles = @('src/EmberDeck/EmberDeck.csproj', 'src/ui/package.json', 'src/ui/package-lock.json')

$GateScopes = @{
    # Vitest reads src/ui and, outside it, the host sources, scripts/showcase, scripts/Test-UI.ps1, DESIGN_SYSTEM.md,
    # THIRD_PARTY_NOTICES.md and tests/EmberDeck.Tests/local-addresses.json; it never reads the rest of these.
    vitest = @{ label = 'UI-Tests (Vitest)'; ignore = $GateDocs + @('^tests/(?!EmberDeck\.Tests/local-addresses\.json$)', '^installer/', '^src/EmberDeck\.Setup/', '^\.github/', '^scripts/(security|release)/', '^licenses/') }
    # The .NET tests read almost the whole repository (sources of every project, scripts, workflows, installer); only
    # documentation and the Vitest files (RepositorySourceTests skips *.test.ts) stay out.
    dotnet = @{ label = '.NET-Tests'; ignore = $GateDocs + @('\.test\.tsx?$') }
    # Semgrep scans src, tests, scripts, installer and .github; its rules come from the registry, so a result is
    # reused for at most a week.
    semgrep = @{ label = 'Semgrep'; ignore = @('^(?!(src|tests|scripts|installer|\.github)/)', '(^|/)docs/'); maxAgeDays = 7 }
    # Desktop runs (records written by the scripts themselves after a successful run). They close and clean up their hosts
    # with Close-Host.ps1 and Remove-HostData.ps1 from scripts/showcase; the rest of that folder they never open.
    ui = @{ label = 'scripts/Test-UI.ps1'; ignore = $GateBookkeeping + $GateScannerList + $GateIPhoneScripts + @('^tests/', '^installer/', '^src/EmberDeck\.Setup/', '^\.github/', '^scripts/(security|release)/', '^scripts/showcase/(?!(Close-Host|Remove-HostData)\.ps1$)', '^scripts/(Build|Test-Installer)\.ps1$', '\.test\.tsx?$', '^src/ui/showcase/', '^licenses/') }
    # The installer run covers what the test build packs and how it installs: never the interface code, the tests or the
    # release bookkeeping scripts (Build.ps1 uses only code-signing.json, Test-CodeSigning.ps1 and UpdateSigningKey.ps1
    # from scripts/release).
    installer = @{ label = 'scripts/Test-Installer.ps1'; ignore = $GateBookkeeping + $GateIPhoneScripts + @('^tests/', '^src/ui/', '^\.github/', '^scripts/security/', '^scripts/showcase/(?!Close-Host\.ps1$)', '^scripts/Test-UI\.ps1$', '^scripts/release/((Prepare|Publish)-Release|ReleaseChecks|TestRecord|Test-Docs|Install-ReleaseTools)\.ps1$', '^scripts/release/release-notes\.template\.md$') }
    # The virtual iPhone opens the built phone page with the tests' own demo PC: neither the host nor the Android app takes part.
    iphone = @{ label = 'scripts/iphone/Test-IPhone.ps1'; ignore = $GateBookkeeping + $GateScannerList + @('^tests/', '^installer/', '^android/', '^src/EmberDeck/(?!EmberDeck\.csproj$)', '^src/EmberDeck\.Setup/', '^\.github/', '^scripts/(?!iphone/|TestRoom\.ps1$)', '^src/ui/e2e/(?!(iphone|iphoneControl|demoPc|demoServer)(\.spec)?\.ts$)', '^src/ui/showcase/(?!(shim|demo-data)\.ts$)', '\.test\.tsx?$', '^licenses/') }
    fit = @{ label = 'scripts/showcase/Test-Fit.ps1'; ignore = $GateBookkeeping + $GateScannerList + $GateIPhoneScripts + @('^tests/', '^installer/', '^src/EmberDeck\.Setup/', '^\.github/', '^scripts/(security|release)/', '^scripts/(Build|Test-UI|Test-Installer)\.ps1$', '^src/ui/e2e/', '\.test\.tsx?$', '^licenses/') }
}

# git in $Root; Windows PowerShell 5.1 turns stderr of native programs into errors (fatal under Stop), so warnings such
# as line ending notes are dropped and only the exit code counts.
function Invoke-GateGit([string]$Root) {
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        $output = & git -C $Root -c core.quotePath=false @args 2>$null
        if ($LASTEXITCODE) { throw "git $($args -join ' ') failed ($LASTEXITCODE)" }
        $output
    } finally { $ErrorActionPreference = $previous }
}

# Content of the working tree as git would commit it with "git add -A": a copy of the index (keeps git's file cache,
# so only changed files are read) with every change and new file added. The real index stays untouched.
function Get-GateWorkingTree([string]$Root) {
    $index = Invoke-GateGit $Root rev-parse --git-path index
    if (-not [IO.Path]::IsPathRooted($index)) { $index = Join-Path $Root $index }
    $copy = Join-Path ([IO.Path]::GetTempPath()) ('emberdeck-index-' + [guid]::NewGuid().ToString('N'))
    $previous = $env:GIT_INDEX_FILE
    try {
        if (Test-Path -LiteralPath $index) { Copy-Item -LiteralPath $index -Destination $copy }
        $env:GIT_INDEX_FILE = $copy
        if (-not (Test-Path -LiteralPath $copy)) { Invoke-GateGit $Root read-tree HEAD | Out-Null }
        Invoke-GateGit $Root add -A -- . | Out-Null
        "$(Invoke-GateGit $Root write-tree)".Trim()
    } finally {
        $env:GIT_INDEX_FILE = $previous
        Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
    }
}

# What changed between two trees, split into paths that matter for a check and paths it ignores. known = $false when
# git no longer has the older tree (then nothing can be proven and the check runs again).
function Get-GateChanges([string]$Root, [string]$From, [string]$To, [string[]]$Ignore) {
    $result = [pscustomobject]@{ known = $true; relevant = @(); ignored = @() }
    if ($From -eq $To) { return $result }
    try { $changed = @(Invoke-GateGit $Root diff --name-only $From $To) } catch { $result.known = $false; return $result }
    foreach ($path in $changed) {
        if ($Ignore | Where-Object { $path -match $_ }) { $result.ignored += $path; continue }
        if ($GateVersionFiles -contains $path -and (Test-GateVersionOnly $Root $From $To $path)) { $result.ignored += $path; continue }
        $result.relevant += $path
    }
    $result
}

# Whether a version file differs only in its version number: the changed lines are equal once it is blanked out.
function Test-GateVersionOnly([string]$Root, [string]$From, [string]$To, [string]$Path) {
    $diff = @(Invoke-GateGit $Root diff -U0 $From $To -- $Path) | Where-Object { $_ -match '^[+-]' -and $_ -notmatch '^(\+\+\+|---) ' }
    $normalize = { param($lines) @($lines | ForEach-Object { ($_.Substring(1) -replace '<Version>[^<]*</Version>', '<Version/>') -replace '^(\s*"version":\s*)"[^"]*"', '$1""' } | Sort-Object) -join "`n" }
    (& $normalize @($diff | Where-Object { $_.StartsWith('-') })) -eq (& $normalize @($diff | Where-Object { $_.StartsWith('+') }))
}

function Get-GateRecordFile([string]$Root, [string]$Kind) { Join-Path $Root "artifacts/test-records/$Kind.json" }

# Records a successful run of a check for the given content (tree) and definition (command, tool versions).
function Write-GateRecord([string]$Root, [string]$Kind, [string]$Tree, [string]$Definition = '') {
    $record = [ordered]@{
        kind = $Kind
        commit = "$(Invoke-GateGit $Root rev-parse HEAD)".Trim()
        tree = $Tree
        time = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    if ($Definition) { $record.definition = $Definition }
    $file = Get-GateRecordFile $Root $Kind
    New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null
    [IO.File]::WriteAllText($file, ($record | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
}

# Whether the recorded successful run still holds for this content: state is 'none', 'definition', 'age', 'unknown',
# 'changed' (relevant lists what changed) or 'exact' / 'unchanged' (ok = $true; ignored lists what changed besides).
function Test-GateRecord([string]$Root, [string]$Kind, [string]$Tree, [string]$Definition = '') {
    $scope = $GateScopes[$Kind]
    $file = Get-GateRecordFile $Root $Kind
    $result = [pscustomobject]@{ ok = $false; state = 'none'; record = $null; relevant = @(); ignored = @() }
    if (-not (Test-Path -LiteralPath $file)) { return $result }
    $record = [IO.File]::ReadAllText($file, (New-Object Text.UTF8Encoding($false))) | ConvertFrom-Json
    $result.record = $record
    if ("$($record.definition)" -ne $Definition) { $result.state = 'definition'; return $result }
    if ($scope.maxAgeDays) {
        $time = $record.time
        if ($time -isnot [DateTime]) { $time = [DateTime]::Parse("$time", [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]'AdjustToUniversal, AssumeUniversal') }
        if (([DateTime]::UtcNow - $time.ToUniversalTime()).TotalDays -gt $scope.maxAgeDays) { $result.state = 'age'; return $result }
    }
    if ($record.tree -eq $Tree) { $result.ok = $true; $result.state = 'exact'; return $result }
    $changes = Get-GateChanges $Root $record.tree $Tree $scope.ignore
    if (-not $changes.known) { $result.state = 'unknown'; return $result }
    $result.relevant = $changes.relevant; $result.ignored = $changes.ignored
    if ($changes.relevant.Count) { $result.state = 'changed'; return $result }
    $result.ok = $true; $result.state = 'unchanged'
    $result
}

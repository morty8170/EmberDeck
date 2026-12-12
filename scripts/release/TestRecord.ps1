# Record of the manual test runs a release needs: scripts/Test-UI.ps1 (host end-to-end tests, isolated data folders)
# and scripts/Test-Installer.ps1 (install, repair and uninstall of the test variant). Both need a desktop session and
# are not part of the automatic gate, so each writes this record after a successful run and Publish-Release.ps1 checks
# it: a release is never published with code these runs have not tested.
#   -Write   after a successful run: kind, commit and the content tested (git tree of the working tree, new files
#            included) in artifacts/test-records/<kind>.json
#   -Check   exit 0 when the recorded content equals HEAD apart from release bookkeeping (CHANGELOG.md and other
#            Markdown, docs/, "what's new", version numbers), otherwise exit 1 with the reason
param(
    [Parameter(Mandatory = $true)][ValidateSet('ui', 'installer')][string]$Kind,
    [switch]$Write,
    [switch]$Check,
    # Repository root (default: this repository). Tests point it at a scratch repository.
    [string]$Root
)
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
if ($Write -eq $Check) { throw 'Use exactly one of -Write or -Check.' }
$utf8 = New-Object Text.UTF8Encoding($false)
$script = @{ ui = 'scripts/Test-UI.ps1'; installer = 'scripts/Test-Installer.ps1' }[$Kind]
$file = Join-Path $Root "artifacts/test-records/$Kind.json"

# Windows PowerShell 5.1 turns stderr of native programs into errors (fatal under Stop): git warnings such as line
# ending notes must not end the script.
function Invoke-Git {
    $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
        $output = & git -C $Root @args 2>$null
        if ($LASTEXITCODE) { throw "git $($args -join ' ') failed ($LASTEXITCODE)" }
        $output
    } finally { $ErrorActionPreference = $previous }
}

# Content of the working tree as git would commit it with "git add -A": a copy of the index (keeps git's file cache,
# so only changed files are read) with every change and new file added. The real index stays untouched.
function Get-WorkingTree {
    $index = Invoke-Git rev-parse --git-path index
    if (-not [IO.Path]::IsPathRooted($index)) { $index = Join-Path $Root $index }
    $copy = Join-Path ([IO.Path]::GetTempPath()) ("emberdeck-index-" + [guid]::NewGuid().ToString('N'))
    $previous = $env:GIT_INDEX_FILE
    try {
        if (Test-Path -LiteralPath $index) { Copy-Item -LiteralPath $index -Destination $copy }
        $env:GIT_INDEX_FILE = $copy
        if (-not (Test-Path -LiteralPath $copy)) { Invoke-Git read-tree HEAD | Out-Null }
        Invoke-Git add -A -- . | Out-Null
        "$(Invoke-Git write-tree)".Trim()
    } finally {
        $env:GIT_INDEX_FILE = $previous
        Remove-Item -LiteralPath $copy -Force -ErrorAction SilentlyContinue
    }
}

if ($Write) {
    $record = [ordered]@{
        kind = $Kind
        commit = "$(Invoke-Git rev-parse HEAD)".Trim()
        tree = Get-WorkingTree
        time = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    }
    New-Item -ItemType Directory -Force (Split-Path $file) | Out-Null
    [IO.File]::WriteAllText($file, ($record | ConvertTo-Json), $utf8)
    Write-Host "Test record written: artifacts/test-records/$Kind.json"
    exit 0
}

if (-not (Test-Path -LiteralPath $file)) { Write-Output "no successful run of $script recorded (run it on this commit)"; exit 1 }
$record = [IO.File]::ReadAllText($file, $utf8) | ConvertFrom-Json
$head = "$(Invoke-Git rev-parse 'HEAD^{tree}')".Trim()
if ($record.tree -eq $head) { Write-Output "$script passed on exactly this content ($($record.time))"; exit 0 }
try { $changed = @(Invoke-Git diff --name-only $record.tree $head) }
catch { Write-Output "the content $script tested is no longer known to git (run it again)"; exit 1 }

# Release bookkeeping may change after the test runs; code, tests, scripts and the installer may not.
$bookkeeping = '^([^/]+\.md|docs/.+|src/ui/src/onboarding/whatsNew\.ts)$'
$versionFiles = @('src/EmberDeck/EmberDeck.csproj', 'src/ui/package.json', 'src/ui/package-lock.json')
function Get-Normalized([string[]]$lines) {
    @($lines | ForEach-Object { ($_.Substring(1) -replace '<Version>[^<]*</Version>', '<Version/>') -replace '^(\s*"version":\s*)"[^"]*"', '$1""' } | Sort-Object)
}
$untested = @()
foreach ($path in $changed) {
    if ($path -match $bookkeeping) { continue }
    if ($versionFiles -contains $path) {
        # Only the version number may differ: the changed lines are equal once the version is blanked out.
        $diff = @(Invoke-Git diff -U0 $record.tree $head -- $path) | Where-Object { $_ -match '^[+-]' -and $_ -notmatch '^(\+\+\+|---) ' }
        $removed = Get-Normalized @($diff | Where-Object { $_.StartsWith('-') })
        $added = Get-Normalized @($diff | Where-Object { $_.StartsWith('+') })
        if (($removed -join "`n") -eq ($added -join "`n")) { continue }
    }
    $untested += $path
}
if ($untested) {
    $list = ($untested | Select-Object -First 5) -join ', '
    if ($untested.Count -gt 5) { $list += ", ... ($($untested.Count) files)" }
    Write-Output "$script ran on $($record.commit.Substring(0, 10)); changed since then: $list (run it again)"
    exit 1
}
Write-Output "$script passed on $($record.commit.Substring(0, 10)) ($($record.time)); since then only release bookkeeping changed"
exit 0

# Record of the test runs a release needs that are not part of the automatic gate: scripts/Test-UI.ps1 (host
# end-to-end tests, isolated data folders) and scripts/Test-Installer.ps1 (install, repair and uninstall of the test
# variant) need a desktop session; scripts/showcase/Test-Fit.ps1 (screen fit) and scripts/iphone/Test-IPhone.ps1 (the phone
# page on a virtual iPhone) run for minutes. Each writes this record after a successful run; Publish-Release.ps1 checks the
# first two and Prepare-Release.ps1 reuses the screen-fit and the iPhone run,
# so a release is never published with code these runs have not tested.
#   -Write   after a successful run: kind, commit and the content tested (git tree of the working tree, new files
#            included) in artifacts/test-records/<kind>.json
#   -Check   exit 0 when nothing this run depends on changed since then, otherwise exit 1 with the reason. What a run
#            does not depend on is listed per kind in scripts/security/GateScope.ps1: release bookkeeping (Markdown,
#            docs/, "what's new", version numbers) for all of them, plus e.g. the .NET tests and the installer for the
#            host UI run, or the interface for the installer run. Every other change needs a new run.
param(
    [Parameter(Mandatory = $true)][ValidateSet('ui', 'installer', 'fit', 'iphone')][string]$Kind,
    [switch]$Write,
    [switch]$Check,
    # Repository root (default: this repository). Tests point it at a scratch repository.
    [string]$Root
)
$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
if ($Write -eq $Check) { throw 'Use exactly one of -Write or -Check.' }
. (Join-Path (Split-Path $PSScriptRoot -Parent) 'security/GateScope.ps1')
$script = $GateScopes[$Kind].label

if ($Write) {
    Write-GateRecord $Root $Kind (Get-GateWorkingTree $Root)
    Write-Host "Test record written: artifacts/test-records/$Kind.json"
    exit 0
}

$head = "$(Invoke-GateGit $Root rev-parse 'HEAD^{tree}')".Trim()
$state = Test-GateRecord $Root $Kind $head
$record = $state.record
switch ($state.state) {
    'none' { Write-Output "no successful run of $script recorded (run it on this commit)"; exit 1 }
    'unknown' { Write-Output "the content $script tested is no longer known to git (run it again)"; exit 1 }
    'exact' { Write-Output "$script passed on exactly this content ($($record.time))"; exit 0 }
    'changed' {
        $list = ($state.relevant | Select-Object -First 5) -join ', '
        if ($state.relevant.Count -gt 5) { $list += ", ... ($($state.relevant.Count) files)" }
        Write-Output "$script ran on $($record.commit.Substring(0, 10)); changed since then: $list (run it again)"
        exit 1
    }
}
if (-not $state.ok) { Write-Output "the recorded run of $script no longer counts ($($state.state); run it again)"; exit 1 }
# Only paths this run does not depend on changed: say whether that was release bookkeeping alone.
$other = @($state.ignored | Where-Object { $path = $_; -not ($GateBookkeeping | Where-Object { $path -match $_ }) -and $GateVersionFiles -notcontains $path })
if ($other.Count) {
    $list = ($other | Select-Object -First 3) -join ', '
    if ($other.Count -gt 3) { $list += ", ... ($($other.Count) files)" }
    Write-Output "$script passed on $($record.commit.Substring(0, 10)) ($($record.time)); since then only release bookkeeping and files it does not test changed ($list)"
} else { Write-Output "$script passed on $($record.commit.Substring(0, 10)) ($($record.time)); since then only release bookkeeping changed" }
exit 0

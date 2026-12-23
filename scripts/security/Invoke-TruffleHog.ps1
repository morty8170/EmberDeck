# TruffleHog over the git history, without verification, with the reviewed exceptions of trufflehog-exceptions.json.
# One script for the local gate (Invoke-SecurityAudit.ps1) and CI (.github/workflows/security.yml): both drop exactly
# the same reviewed false positives and nothing else. Findings are printed masked (detector, file, line, commit, the
# first 4 characters); TruffleHog's raw output contains the secret and is never printed or stored.
#   -Since <commit> -Branch <commit>   only the commits after -Since up to -Branch (CI: the pushed commits); without
#                                      them every branch and its whole history
#   -Log <file>                        keep TruffleHog's own log (stderr: progress and errors, no secret values)
#   -PassThru                          return the result as an object (the gate) instead of printing it and setting the
#                                      exit code (CI: 1 on a finding or when TruffleHog itself fails)
# Runs under Windows PowerShell 5.1 and PowerShell 7 (Linux runners).
param(
    [Parameter(Mandatory = $true)][string]$Executable,
    [string]$Repository,
    [string]$Since,
    [string]$Branch,
    [string]$Log,
    [switch]$PassThru
)
$ErrorActionPreference = 'Stop'
# Windows PowerShell 5.1 leaves $PSScriptRoot empty in parameter defaults of a script started with -File.
if (-not $Repository) { $Repository = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent }
# Full paths: a started process resolves relative ones against .NET's current folder, not PowerShell's location.
$Executable = (Resolve-Path -LiteralPath $Executable).Path
$Repository = (Resolve-Path -LiteralPath $Repository).Path

function Get-TruffleHogExceptions {
    $file = Join-Path $PSScriptRoot 'trufflehog-exceptions.json'
    @(([IO.File]::ReadAllText($file, (New-Object Text.UTF8Encoding($false))) | ConvertFrom-Json).exceptions)
}

# Whether a finding is one of the reviewed exceptions: detector, repository path and raw value must all match.
function Test-TruffleHogException($finding, $exceptions) {
    $file = "$($finding.SourceMetadata.Data.Git.file)"
    foreach ($e in $exceptions) {
        if ($finding.DetectorName -ne $e.detector -or -not $file -or $file -notmatch $e.file) { continue }
        if (-not $e.raw -or "$($finding.Raw)" -match $e.raw) { return $true }
    }
    return $false
}

# --trust-local-git-config: scan the repository in place. Without it TruffleHog first copies the whole repository with
# "git clone file://..." into the temp folder (10-25 s here) and deletes it again; that clone was the step that failed
# now and then in the pre-push hook ("Code 1" without a finding, fine on the next try). The repository's own git
# configuration is trusted anyway: the hooks and every git command of this gate run with it.
$arguments = @('git', ('file://' + $Repository.Replace('\', '/')), '--no-verification', '--json', '--no-update', '--trust-local-git-config')
if ($Since) { $arguments += @('--since-commit', $Since) }
if ($Branch) { $arguments += @('--branch', $Branch) }
# A process with redirected streams: stdout (one JSON object per finding) stays in memory, stderr is TruffleHog's log.
$start = New-Object Diagnostics.ProcessStartInfo $Executable
$start.Arguments = ($arguments | ForEach-Object { if ($_ -match '[\s"]') { '"' + $_.Replace('"', '\"') + '"' } else { $_ } }) -join ' '
$start.UseShellExecute = $false; $start.CreateNoWindow = $true
$start.RedirectStandardOutput = $true; $start.RedirectStandardError = $true
$start.StandardOutputEncoding = [Text.Encoding]::UTF8; $start.StandardErrorEncoding = [Text.Encoding]::UTF8
$watch = [Diagnostics.Stopwatch]::StartNew()
# TruffleHog starts git itself, and a very busy PC now and then refuses the new process: the run then ends at once with
# code 1, without a finding and without an error in its log. That says nothing either way, so the whole scan runs once
# more; a second failure stays a failure, and a run with a finding is never repeated.
foreach ($attempt in 1, 2) {
    $process = [Diagnostics.Process]::Start($start)
    $errors = $process.StandardError.ReadToEndAsync()
    $output = $process.StandardOutput.ReadToEnd()
    $process.WaitForExit()
    $stderr = $errors.Result
    if (-not $process.ExitCode -or $output -match '"DetectorName"') { break }
    if ($attempt -eq 1) { Start-Sleep -Seconds 5 }
}
# TruffleHog's own log (progress and errors, no secret values) for a failure that needs a closer look.
if ($Log) { [IO.File]::WriteAllText($Log, $stderr, (New-Object Text.UTF8Encoding($false))) }

$exceptions = Get-TruffleHogExceptions
$findings = @(); $excepted = 0
foreach ($line in ($output -split "`r?`n")) {
    if (-not $line.StartsWith('{')) { continue }
    try { $j = $line | ConvertFrom-Json } catch { continue }
    if (-not $j.DetectorName) { continue }
    if (Test-TruffleHogException $j $exceptions) { $excepted++; continue }
    $git = $j.SourceMetadata.Data.Git
    $raw = "$($j.Raw)"
    $findings += [pscustomobject]@{ detector = "$($j.DetectorName)"; file = "$($git.file)"; line = $git.line; commit = "$($git.commit)"
        masked = if ($raw) { $raw.Substring(0, [Math]::Min(4, $raw.Length)) + '...' } else { '' } }
}
# The last error TruffleHog logged (message and error text only), for a failure without a finding.
$problem = ''
foreach ($entry in ($stderr -split "`r?`n")) {
    if (-not $entry.StartsWith('{')) { continue }
    try { $j = $entry | ConvertFrom-Json } catch { continue }
    if ("$($j.level)" -eq 'error' -or ($process.ExitCode -and $j.error)) { $problem = (("$($j.msg)", "$($j.error)") | Where-Object { $_ }) -join ': ' }
}
$result = [pscustomobject]@{ exitCode = $process.ExitCode; findings = $findings; excepted = $excepted; problem = $problem; seconds = [Math]::Round($watch.Elapsed.TotalSeconds, 1) }
if ($PassThru) { return $result }

foreach ($f in $findings) { Write-Host "FINDING  $($f.detector) in $($f.file):$($f.line) (commit $($f.commit), $($f.masked), unverified)" }
$range = if ($Since -or $Branch) { "commits $(if ($Since) { $Since.Substring(0, [Math]::Min(10, $Since.Length)) } else { '(start)' })..$(if ($Branch) { $Branch.Substring(0, [Math]::Min(10, $Branch.Length)) } else { 'HEAD' })" } else { 'all branches, whole history' }
Write-Host "TruffleHog ($range): $($findings.Count) finding(s), $excepted reviewed exception(s), exit code $($process.ExitCode), $($result.seconds) s"
if ($process.ExitCode) { Write-Host "TruffleHog failed: $(if ($problem) { $problem } else { 'no error in its log' })"; exit 1 }
if ($findings.Count) { exit 1 }
exit 0

# EmberDeck security gate. One command for every level:
#   -Mode Commit   staged changes: secrets (gitleaks), privacy, forbidden files                 (pre-commit hook, seconds)
#   -Mode Push     + full history (gitleaks, TruffleHog), privacy of all tracked files, commit identities,
#                    SAST (Semgrep), workflows (zizmor + policy), dependencies (OSV, npm audit), build policy (pre-push hook)
#   -Mode Full     + unit tests (Vitest, .NET)
#   -Mode Release  + release build with artifact checks and SBOM (or -SkipBuild to check an existing release)
# Every check reports PASS / FAIL; a missing or crashing tool is FAIL, never PASS. Exit code 1 when anything fails.
# A sanitized report (no secrets, masked matches, the time of every check) goes to artifacts/security/ (git-ignored).
# Speed without leaving anything out:
#   - The scanners and the two test suites run at the same time as background jobs; the release build follows them
#     (it reinstalls node_modules and restores the host project, which the tests use).
#   - Vitest, the .NET tests and Semgrep reuse their last PASS when git proves that nothing they depend on changed
#     since (scripts/security/GateScope.ps1: per check the paths that cannot change its result; Semgrep at most 7 days,
#     because its rules come from the registry). The report says so for every reused result. -Fresh (or
#     EMBERDECK_GATE_FRESH=1) runs everything again. Secret scans, privacy, dependency advisories, the policies and the
#     release build never reuse anything; the history scans always cover the whole history (seconds).
#   -DryRun (Release)  builds into artifacts/dry-run/ without update signature and writes gate-dryrun-*.md: for
#                      measuring and trying, nothing a release can use
# Override for the history check only (e.g. pushing the existing private history to a PRIVATE remote):
#   $env:EMBERDECK_HISTORY_REVIEWED = '1'   – prints a warning, never applies to -Mode Release.
param(
    [ValidateSet('Commit', 'Push', 'Full', 'Release')][string]$Mode = 'Full',
    [string]$PushRange,
    [switch]$ReadPushRefs,      # pre-push hook: read "<local ref> <local sha> <remote ref> <remote sha>" lines from stdin
    [switch]$SkipBuild,
    [switch]$Fresh,
    [switch]$DryRun
)
$ErrorActionPreference = 'Continue'
$gateWatch = [Diagnostics.Stopwatch]::StartNew()
# Git output (file names with umlauts) is read as UTF-8; lists use -z and core.quotePath=false, so no name is quoted.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
function GitList([string[]]$arguments) { @(((& git -c core.quotePath=false @arguments -z 2>$null) -join "`n") -split "`0" | Where-Object { $_ }) }
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $root
$tools = Join-Path $root '.tools/security'
$reportDir = Join-Path $root 'artifacts/security'; New-Item -ItemType Directory -Force $reportDir | Out-Null
$results = New-Object System.Collections.Generic.List[object]
$level = @{ Commit = 0; Push = 1; Full = 2; Release = 3 }[$Mode]
function Add-Result([string]$check, [bool]$ok, [string]$detail = '', $seconds = $null) {
    $results.Add([pscustomobject]@{ check = $check; status = $(if ($ok) { 'PASS' } else { 'FAIL' }); detail = $detail; seconds = $seconds })
    $time = if ($null -ne $seconds) { " ({0:N1} s)" -f $seconds } else { '' }
    Write-Host ("{0}  {1}{2}{3}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $check, $time, $(if ($detail) { " – $detail" } else { '' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}
$timer = [Diagnostics.Stopwatch]::new()
function Lap { $s = [Math]::Round($timer.Elapsed.TotalSeconds, 1); $timer.Restart(); $s }

# Background checks: each runs in its own PowerShell process (Start-Job) in the repository folder and returns its exit
# code, the last lines of its output and its own duration.
$jobs = @{}
function Start-Check([string]$name, [scriptblock]$block, [object[]]$arguments = @()) {
    $jobs[$name] = Start-Job -Name $name -ArgumentList (@($root, $block.ToString()) + $arguments) -ScriptBlock {
        param($root, $code)
        Set-Location -LiteralPath $root
        [Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
        $ErrorActionPreference = 'Continue'
        $watch = [Diagnostics.Stopwatch]::StartNew()
        $global:LASTEXITCODE = 0
        $output = @(& ([scriptblock]::Create($code)) @args 2>&1 | ForEach-Object { "$_" })
        [pscustomobject]@{ exit = $LASTEXITCODE; output = @($output | Select-Object -Last 40); seconds = [Math]::Round($watch.Elapsed.TotalSeconds, 1) }
    }
}
function Wait-Check([string]$name) {
    $job = $jobs[$name]
    $null = Wait-Job $job
    $r = @(Receive-Job $job -ErrorAction SilentlyContinue | Where-Object { $_ -and $_.PSObject.Properties['exit'] }) | Select-Object -Last 1
    Remove-Job $job -Force
    if ($r) { return $r }
    [pscustomobject]@{ exit = -1; output = @('Die Hintergrundprüfung lieferte kein Ergebnis.'); seconds = $null }
}
# Reuse of an earlier PASS (GateScope.ps1): only when git proves that nothing the check depends on changed since.
$reuse = @{}
function Get-Reuse([string]$kind, [string]$definition) {
    if ($Fresh -or $env:EMBERDECK_GATE_FRESH -eq '1' -or -not $tree) { return $null }
    $state = Test-GateRecord $root $kind $tree $definition
    if (-not $state.ok) { return $null }
    $reuse[$kind] = $state
    $state
}
function Reused([object]$state) {
    $since = "unverändert seit $("$($state.record.commit)".Substring(0, 10)) ($($state.record.time))"
    if ($state.ignored.Count) { $since += ", geändert nur: $((@($state.ignored) | Select-Object -First 3) -join ', ')$(if ($state.ignored.Count -gt 3) { ' …' })" }
    "$since – Ergebnis wiederverwendet"
}
function Tool([string]$name) { $p = Join-Path $tools $name; if (Test-Path $p) { return $p }; Add-Result "Werkzeug $name" $false 'fehlt (scripts/security/Install-SecurityTools.ps1)'; return $null }
$gitleaks = Tool 'gitleaks.exe'
$config = Join-Path $root '.gitleaks.toml'

# ---------- secrets and privacy in what is being committed ----------
if ($Mode -eq 'Commit') {
    if ($gitleaks) {
        & $gitleaks git $root --pre-commit --staged --config $config --redact --no-banner --exit-code 3 2>$null | Out-Null
        Add-Result 'Secrets (gestagte Änderungen, gitleaks)' ($LASTEXITCODE -eq 0) $(if ($LASTEXITCODE -eq 3) { 'Fund – mit "gitleaks git --pre-commit --staged --redact" ansehen' } elseif ($LASTEXITCODE) { "gitleaks Code $LASTEXITCODE" })
    }
    $staged = @(GitList @('diff', '--cached', '--name-only', '--diff-filter=ACMR'))   # @(): one file stays an array
    # The staged contents (what is committed, not the working files): git writes them into a temporary folder.
    $tmp = Join-Path $env:TEMP ('ed-staged-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    New-Item -ItemType Directory $tmp | Out-Null
    for ($i = 0; $i -lt $staged.Count; $i += 100) { git checkout-index -f "--prefix=$($tmp.Replace('\', '/'))/" -- @($staged[$i..([Math]::Min($i + 99, $staged.Count - 1))]) 2>$null }
    $copies = @($staged | ForEach-Object { Join-Path $tmp $_ })
    # -Base: findings are reported under their repository paths; a staged file that could not be written is a finding.
    $found = @(if ($copies.Count) { & (Join-Path $PSScriptRoot 'Test-TrackedFiles.ps1') -Paths $copies -Base $tmp })
    Remove-Item $tmp -Recurse -Force
    $forbidden = @($found | Where-Object kind -eq 'forbidden'); $hits = @($found | Where-Object kind -eq 'privacy')
    Add-Result 'Keine verbotenen Dateien' (-not $forbidden.Count) (($forbidden | ForEach-Object file) -join ', ')
    Add-Result 'Persönliche Daten (gestagte Dateien)' (-not $hits.Count) (($hits | Select-Object -First 5 | ForEach-Object { "$($_.file):$($_.detail)" }) -join '; ')
}

if ($level -ge 1) {
    . (Join-Path $PSScriptRoot 'GateScope.ps1')
    $timer.Restart()
    # The tested content as a git tree (what "git add -A" would commit): the key for reusing earlier results.
    $tree = try { Get-GateWorkingTree $root } catch { $null }
    $deleted = @(GitList @('ls-files', '-d'))
    $tracked = @(GitList @('ls-files', '-co', '--exclude-standard') | Where-Object { $deleted -notcontains $_ })
    $prepareSeconds = Lap

    # ---------- start the background checks ----------
    if ($gitleaks) {
        Start-Check 'gitleaks-history' { param($exe, $config, $report) & $exe git . --config $config --log-opts="--all" --redact --no-banner --exit-code 3 --report-format json --report-path $report } @($gitleaks, $config, (Join-Path $reportDir 'gate-gitleaks-history.json'))
    }
    $th = Tool 'trufflehog.exe'
    if ($th) {
        # Reviewed false positives (artificial test addresses) are listed once in trufflehog-exceptions.json; CI
        # (security.yml) uses the same list through the same script.
        # In place (no temporary clone); TruffleHog's own log stays in artifacts/security/gate-trufflehog.log.
        Start-Check 'trufflehog' { param($script, $exe, $repo, $log) & $script -Executable $exe -Repository $repo -Log $log -PassThru | ConvertTo-Json -Depth 5 -Compress } @((Join-Path $PSScriptRoot 'Invoke-TruffleHog.ps1'), $th, $root, (Join-Path $reportDir 'gate-trufflehog.log'))
    }
    $semgrep = Join-Path $tools 'venv/Scripts/semgrep.exe'
    $semgrepVersion = (Get-ChildItem (Join-Path $tools 'venv/Lib/site-packages') -Filter 'semgrep-*.dist-info' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1).Name
    $semgrepDefinition = "$semgrepVersion p/csharp p/typescript p/javascript p/react p/secrets p/github-actions"
    if ((Test-Path $semgrep) -and -not (Get-Reuse 'semgrep' $semgrepDefinition)) {
        Start-Check 'semgrep' {
            param($exe, $report)
            $env:SEMGREP_SEND_METRICS = 'off'; $env:PYTHONUTF8 = '1'
            & $exe scan --metrics=off --error --quiet --config p/csharp --config p/typescript --config p/javascript --config p/react --config p/secrets --config p/github-actions `
                --exclude node_modules --exclude bin --exclude obj --exclude artifacts --exclude graphify-out --exclude docs --exclude .tools `
                --json --output $report src tests scripts installer .github
        } @($semgrep, (Join-Path $reportDir 'gate-semgrep.json'))
    }
    $zizmor = Join-Path $tools 'venv/Scripts/zizmor.exe'
    if (Test-Path $zizmor) { Start-Check 'zizmor' { param($exe) $env:PYTHONUTF8 = '1'; & $exe --offline --min-severity medium --quiet .github/workflows } @($zizmor) }
    $osv = Tool 'osv-scanner.exe'
    if ($osv) { Start-Check 'osv' { param($exe, $report) & $exe scan source --lockfile src/ui/package-lock.json --lockfile src/EmberDeck/packages.lock.json --lockfile src/EmberDeck.CpuSensor/packages.lock.json --format json --output $report } @($osv, (Join-Path $reportDir 'gate-osv.json')) }
    Start-Check 'npm-audit' { npm audit --prefix src/ui --audit-level=high }
    if ($level -ge 2) {
        # The two test suites at the same time; each reuses its last PASS when nothing it depends on changed.
        $vitestDefinition = "npm test --prefix src/ui | node $(node --version 2>$null)"
        $dotnetDefinition = "dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj | sdk $(dotnet --version 2>$null)"
        if (-not (Get-Reuse 'vitest' $vitestDefinition)) { Start-Check 'vitest' { npm test --prefix src/ui } }
        if (-not (Get-Reuse 'dotnet' $dotnetDefinition)) { Start-Check 'dotnet' { dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj --nologo -v:q } }
    }
    $startSeconds = Lap

    # ---------- in the foreground meanwhile ----------
    # Secrets in the working tree (tracked + new files).
    if ($gitleaks) {
        $tmp = Join-Path $env:TEMP ('ed-tree-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
        foreach ($f in $tracked) { if (Test-Path -LiteralPath $f -PathType Leaf) { $d = Join-Path $tmp $f; New-Item -ItemType Directory -Force (Split-Path $d) | Out-Null; Copy-Item -LiteralPath $f $d } }
        & $gitleaks dir $tmp --config $config --redact --no-banner --exit-code 3 --report-format json --report-path (Join-Path $reportDir 'gate-gitleaks-tree.json') 2>$null | Out-Null
        Add-Result 'Secrets im Arbeitsbaum (gitleaks)' ($LASTEXITCODE -eq 0) $(if ($LASTEXITCODE -eq 3) { 'Funde, siehe artifacts/security/gate-gitleaks-tree.json (redigiert)' } elseif ($LASTEXITCODE) { "Code $LASTEXITCODE" }) (Lap)
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }
    # Privacy: every tracked file, and the identities in commit metadata.
    $found = @(& (Join-Path $PSScriptRoot 'Test-TrackedFiles.ps1') -Paths $tracked)
    $forbidden = @($found | Where-Object kind -eq 'forbidden'); $hits = @($found | Where-Object kind -eq 'privacy')
    $privacySeconds = Lap
    Add-Result 'Keine verbotenen Dateien im Bestand' (-not $forbidden.Count) (($forbidden | ForEach-Object file) -join ', ') $privacySeconds
    Add-Result 'Persönliche Daten im versionierten Bestand' (-not $hits.Count) (($hits | Select-Object -First 5 | ForEach-Object { "$($_.file):$($_.detail)" }) -join '; ')
    # Identities of the commits being pushed (pre-push), of a given range, or of the whole history.
    $identities = @()
    if ($ReadPushRefs) {
        $commits = @()
        foreach ($line in ([Console]::In.ReadToEnd() -split "`r?`n")) {
            $parts = $line.Trim() -split '\s+'; if ($parts.Count -lt 4 -or $parts[1] -match '^0+$') { continue }
            $commits += if ($parts[3] -match '^0+$') { git rev-list $parts[1] --not --remotes 2>$null } else { git rev-list "$($parts[3])..$($parts[1])" 2>$null }
        }
        if ($commits) { $identities = @(git log --no-walk=unsorted --format='%an|%ae|%cn|%ce' @($commits | Select-Object -Unique) 2>$null | Sort-Object -Unique) }
    } else {
        $range = if ($PushRange) { $PushRange } else { '--all' }
        $identities = @(git log $range --format='%an|%ae|%cn|%ce' 2>$null | Sort-Object -Unique)
    }
    $private = @()
    $patterns = Get-Content (Join-Path $root '.security-local/private-patterns.txt') -ErrorAction SilentlyContinue | Where-Object { $_ -and -not $_.StartsWith('#') }
    foreach ($id in $identities) { foreach ($p in $patterns) { if ($id -match "(?i)$p") { $private += $id; break } } }
    $identityOk = -not $private.Count
    if (-not $identityOk -and $env:EMBERDECK_HISTORY_REVIEWED -eq '1' -and $Mode -ne 'Release') { Write-Host 'WARN  Commit-Identitäten mit persönlichen Kennungen bewusst akzeptiert (private Remotes)' -ForegroundColor Yellow; $identityOk = $true }
    Add-Result 'Commit-Metadaten ohne private Kennungen' $identityOk $(if ($private.Count) { "$($private.Count) Identität(en) mit privater Kennung (Name/E-Mail); vor einer Veröffentlichung nur die GitHub-noreply-Adresse verwenden" }) (Lap)
    if (-not $patterns) { Add-Result 'Lokale Datenschutz-Kennungen' $false '.security-local/private-patterns.txt fehlt (siehe scripts/security/private-patterns.example.txt)' }

    # Workflow security policy (zizmor runs in the background).
    $policy = @()
    foreach ($wf in Get-ChildItem .github/workflows -Filter *.yml) {
        $t = Get-Content $wf.FullName -Raw
        if ($t -notmatch '(?m)^permissions:') { $policy += "$($wf.Name): keine Workflow-Rechte gesetzt" }
        if ($t -match 'pull_request_target') { $policy += "$($wf.Name): pull_request_target" }
        foreach ($m in [regex]::Matches($t, '(?m)uses:\s*([^\s#]+)')) { if ($m.Groups[1].Value -notmatch '@[0-9a-f]{40}$' -and $m.Groups[1].Value -notmatch '^\./') { $policy += "$($wf.Name): nicht gepinnt $($m.Groups[1].Value)" } }
    }
    Add-Result 'Workflow-Richtlinie (Rechte, SHA-Pins, kein pull_request_target)' (-not $policy) ($policy -join '; ') (Lap)

    # Build and runtime security policy (cheap invariants that must not regress).
    $build = @()
    if ((Get-Content Directory.Build.props -Raw) -notmatch '<DebugType>none</DebugType>') { $build += 'Release ohne DebugType none (Build-Pfade/PDB im Release)' }
    if ((Get-Content src/ui/index.html -Raw) -notmatch "script-src 'self'") { $build += 'CSP ohne script-src self' }
    # MainWindow is one partial class over MainWindow.xaml.cs and MainWindow.*.cs (bridge, WebView …): read all parts.
    $mw = (Get-ChildItem src/EmberDeck -Filter 'MainWindow.*.cs' | Sort-Object Name | ForEach-Object { Get-Content $_.FullName -Raw }) -join "`n"
    # The predicates live in UiSecurity (unit-tested); the host must use them, and they must keep the exact origin.
    $uiSecurity = Get-Content src/EmberDeck/Services/UiSecurity.cs -Raw
    if ($mw -notmatch 'if \(!UiSecurity\.IsTrustedSource\(e\.Source\)' -or $uiSecurity -notmatch 'DashboardOrigin = "https://emberdeck\.local/";' -or $uiSecurity -notmatch 'IsTrustedSource\(string\? source\) => source != null && source\.StartsWith\(DashboardOrigin, StringComparison\.Ordinal\)') { $build += 'Herkunftsprüfung der Host-Nachrichten fehlt' }
    # With the message, the command dispatcher checks origin and size again before parsing it (BridgeDispatcher.Admit, unit-tested).
    $bridge = Get-Content src/EmberDeck/Services/BridgeDispatcher.cs -Raw
    if ($mw -notmatch '_bridge\.ReceiveAsync\(e\.Source, e\.WebMessageAsJson\)' -or $bridge -notmatch '!UiSecurity\.IsTrustedSource\(source\) \? Admission\.Ignore' -or $bridge -notmatch 'raw\.Length > WebMessageLimit\.MaxLength \? Admission\.TooLarge' -or $bridge -notmatch 'switch \(Admit\(source, raw\)\)') { $build += 'Herkunfts-/Größenprüfung im Befehlsverteiler fehlt' }
    if ($mw -notmatch 'UiSecurity\.IsAllowedNavigation\(e\.Uri\)' -or $mw -notmatch 'UiSecurity\.IsAllowedFrame\(e\.Uri\)') { $build += 'Navigationsprüfung der Oberfläche fehlt' }
    # The device center's preview frame (remote.html#preview) is of the dashboard's own origin: the frame rule keeps its
    # exact path (and is the only addition to the wallpaper frames), the dispatcher ignores it before the origin check, and
    # the CSP frames nothing else of that origin.
    if ($uiSecurity -notmatch 'IsAllowedFrame\(string\? uri\) => uri != null && \(BackgroundService\.IsWallpaperFrame\(uri\) \|\| IsPreviewFrame\(uri\)\);' -or $uiSecurity -notmatch 'PreviewPage = "https://emberdeck\.local/remote\.html";' -or $uiSecurity -notmatch 'IsPreviewFrame\(string\? uri\) => uri != null && \(uri == PreviewPage \|\| uri\.StartsWith\(PreviewPage \+ "#", StringComparison\.Ordinal\)\);' -or $bridge -notmatch 'UiSecurity\.IsPreviewFrame\(source\) \? Admission\.Ignore\s*:\s*!UiSecurity\.IsTrustedSource\(source\) \? Admission\.Ignore') { $build += 'Vorschau-Frame nicht eng begrenzt oder nicht ignoriert' }
    $frameSources = @(([regex]::Match((Get-Content src/ui/index.html -Raw), 'frame-src ([^;"]*)').Groups[1].Value -split '\s+') | Where-Object { $_ })
    if (-not $frameSources.Count -or @($frameSources | Where-Object { $_ -cnotin @('https://wallpaper.emberdeck.local', 'https://myprojects.emberdeck.local', 'https://emberdeck.local/remote.html') }).Count) { $build += 'CSP frame-src erlaubt mehr als Web-Hintergründe und Vorschau' }
    if ($mw -notmatch '(?s)#else\s+string\? debugArg = null;.*?UiSecurity\.ClearWebViewOverrides\(\).*?#endif') { $build += 'WEBVIEW2_*-Variablen im Release nicht entfernt' }
    if ($mw -match 'AreDevToolsEnabled\s*=\s*true') { $build += 'DevTools immer an' }
    if ($mw -notmatch '--remote-debugging-address=127\.0\.0\.1') { $build += 'Remote-Debugging nicht auf 127.0.0.1 begrenzt' }
    if ($mw -notmatch '(?s)#if DEBUG\s+//[^\r\n]*\r?\n(\s*//[^\r\n]*\r?\n)*\s*var debugArg') { $build += '--inspect-ui nicht auf Debug-Builds beschränkt' }
    if ((Get-Content src/EmberDeck/App.xaml.cs -Raw) -notmatch '(?s)#if DEBUG(?:(?!#endif).)*Diagnostics\.RunAsync') { $build += '--self-test nicht auf Debug-Builds beschränkt' }
    # Tripwires for regressions (not a proof): cheap patterns over host and setup code.
    $hostCode = (Get-ChildItem src/EmberDeck, src/EmberDeck.Setup -Recurse -Filter *.cs | Where-Object FullName -notmatch '\\(bin|obj)\\' | ForEach-Object { Get-Content $_.FullName -Raw }) -join "`n"
    if ($hostCode -match 'HostResourceAccessKind\.Allow\b') { $build += 'Virtueller Host mit Allow (fremde Ursprünge dürfen lesen)' }
    if ($hostCode -match '(ProcessStartInfo\(|Process\.Start\(|FileName\s*=)\s*"(powershell|pwsh|cmd|explorer|notepad|shutdown|rundll32|reg|sc)(\.exe)?"' -or $hostCode -match '"powershell\.exe -') { $build += 'Systemprogramm ohne vollen Pfad gestartet' }
    if ((Get-Content src/EmberDeck/Agents/ClaudeAdapter.cs -Raw) -notmatch '"--setting-sources", "user", "--strict-mcp-config"') { $build += 'Headless-Claude lädt Projekt-Hooks/MCP' }
    if ((Get-Content scripts/Configure-Claude.ps1 -Raw) -notmatch "WindowsPowerShell\\v1\.0\\powershell\.exe") { $build += 'Claude-Hooks ohne absoluten PowerShell-Pfad' }
    Add-Result 'Build-/Laufzeit-Richtlinie' (-not $build) ($build -join '; ') (Lap)

    # ---------- results of the background checks ----------
    if ($jobs['gitleaks-history']) {
        $r = Wait-Check 'gitleaks-history'
        $historyOk = $r.exit -eq 0
        $count = if (Test-Path (Join-Path $reportDir 'gate-gitleaks-history.json')) { @((Get-Content (Join-Path $reportDir 'gate-gitleaks-history.json') -Raw | ConvertFrom-Json)).Count } else { 0 }
        if (-not $historyOk -and $env:EMBERDECK_HISTORY_REVIEWED -eq '1' -and $Mode -ne 'Release') { Write-Host "WARN  Historie: $count Fund(e), per EMBERDECK_HISTORY_REVIEWED bewusst akzeptiert (nur für private Remotes)" -ForegroundColor Yellow; $historyOk = $true }
        Add-Result 'Secrets/private Daten in der Git-Historie (gitleaks)' $historyOk $(if (-not $historyOk) { if ($r.exit -eq 3) { "$count Fund(e), siehe artifacts/security/gate-gitleaks-history.json (redigiert)" } else { "Code $($r.exit)" } }) $r.seconds
    }
    if ($jobs['trufflehog']) {
        $r = Wait-Check 'trufflehog'
        $t = $null; $json = @($r.output | Where-Object { $_ -like '{*' }) | Select-Object -Last 1
        if ($json) { try { $t = $json | ConvertFrom-Json } catch { $t = $null } }
        if (-not $t) { Add-Result 'Secrets in der Git-Historie (TruffleHog, ohne Verifikation)' $false "kein Ergebnis: $((@($r.output) | Select-Object -Last 2) -join ' ')" $r.seconds }
        else {
            $found = @($t.findings | Where-Object { $_ })
            Add-Result 'Secrets in der Git-Historie (TruffleHog, ohne Verifikation)' ($t.exitCode -eq 0 -and -not $found.Count) $(if ($found.Count) { ($found | ForEach-Object { "$($_.detector) in $($_.file)" } | Select-Object -Unique) -join ', ' } elseif ($t.exitCode) { "Code $($t.exitCode)$(if ($t.problem) { ": $($t.problem)" }) (Log: artifacts/security/gate-trufflehog.log)" } else { "ganze Historie, $($t.excepted) geprüfte Ausnahme(n)" }) $r.seconds
        }
    }
    if ($reuse['semgrep']) { Add-Result 'Statische Analyse (Semgrep)' $true (Reused $reuse['semgrep']) 0 }
    elseif ($jobs['semgrep']) {
        $r = Wait-Check 'semgrep'
        $n = if (Test-Path (Join-Path $reportDir 'gate-semgrep.json')) { @((Get-Content (Join-Path $reportDir 'gate-semgrep.json') -Raw -Encoding utf8 | ConvertFrom-Json).results).Count } else { -1 }
        $semgrepOk = $r.exit -eq 0 -and $n -eq 0
        Add-Result 'Statische Analyse (Semgrep)' $semgrepOk $(if ($n -gt 0) { "$n Fund(e), siehe artifacts/security/gate-semgrep.json" } elseif ($r.exit) { "Code $($r.exit)" }) $r.seconds
        if ($semgrepOk -and $tree) { Write-GateRecord $root 'semgrep' $tree $semgrepDefinition }
    } else { Add-Result 'Statische Analyse (Semgrep)' $false 'semgrep fehlt' }
    if ($jobs['zizmor']) { $r = Wait-Check 'zizmor'; Add-Result 'GitHub-Workflows (zizmor)' ($r.exit -eq 0) $(if ($r.exit) { 'Funde – zizmor --offline .github/workflows' }) $r.seconds }
    else { Add-Result 'GitHub-Workflows (zizmor)' $false 'zizmor fehlt' }
    if ($jobs['osv']) { $r = Wait-Check 'osv'; Add-Result 'Bekannte Schwachstellen in Abhängigkeiten (OSV)' ($r.exit -eq 0) $(if ($r.exit -eq 1) { 'Funde, siehe artifacts/security/gate-osv.json' } elseif ($r.exit) { "Code $($r.exit)" }) $r.seconds }
    $r = Wait-Check 'npm-audit'; Add-Result 'npm audit (high/critical)' ($r.exit -eq 0) '' $r.seconds
}

if ($level -ge 2) {
    if ($reuse['vitest']) { Add-Result 'UI-Tests (Vitest, inkl. Sicherheitsregeln)' $true (Reused $reuse['vitest']) 0 }
    else {
        $r = Wait-Check 'vitest'
        $summary = @($r.output | Where-Object { $_ -match '^\s*(Test Files|Tests)\s' } | ForEach-Object { $_.Trim() }) -join ', '
        Add-Result 'UI-Tests (Vitest, inkl. Sicherheitsregeln)' ($r.exit -eq 0) $summary $r.seconds
        if ($r.exit -eq 0 -and $tree) { Write-GateRecord $root 'vitest' $tree $vitestDefinition }
    }
    if ($reuse['dotnet']) { Add-Result '.NET-Tests (inkl. Sicherheitstests)' $true (Reused $reuse['dotnet']) 0 }
    else {
        $r = Wait-Check 'dotnet'
        $summary = @($r.output | Where-Object { $_ -match '(Bestanden|Passed|Fehler|Failed)!' } | ForEach-Object { ($_ -replace '\s+', ' ').Trim() }) | Select-Object -Last 1
        Add-Result '.NET-Tests (inkl. Sicherheitstests)' ($r.exit -eq 0) "$summary" $r.seconds
        if ($r.exit -eq 0 -and $tree) { Write-GateRecord $root 'dotnet' $tree $dotnetDefinition }
    }
}

if ($level -ge 3) {
    if (-not $SkipBuild) {
        # Always built and checked fresh, never reused: installer, checksums, update signature, SBOM, artifact checks.
        $timer.Restart()
        $buildArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'scripts/Build.ps1', '-Installer')
        if ($DryRun) { $buildArgs += '-DryRun' }
        powershell @buildArgs
        Add-Result $(if ($DryRun) { 'Release-Build mit Artefaktprüfung und SBOM (Trockenlauf, artifacts/dry-run)' } else { 'Release-Build mit Artefaktprüfung und SBOM' }) ($LASTEXITCODE -eq 0) '' (Lap)
    } else {
        $version = ([xml](Get-Content src/EmberDeck/EmberDeck.csproj -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
        powershell -NoProfile -ExecutionPolicy Bypass -File scripts/security/Test-ReleaseArtifacts.ps1 -Release "artifacts/release/$version" -CpuPublish artifacts/cpu-publish
        Add-Result "Release-Artefakte $version" ($LASTEXITCODE -eq 0)
    }
}

$failed = @($results | Where-Object status -eq 'FAIL')
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
# A dry run never writes a gate-release-* report: Prepare-Release.ps1 records only those for a release.
$name = if ($DryRun -and $Mode -eq 'Release') { 'dryrun' } else { $Mode.ToLower() }
$total = [Math]::Round($gateWatch.Elapsed.TotalSeconds)
$lines = @("# EmberDeck Security Gate – $Mode$(if ($name -eq 'dryrun') { ' (Trockenlauf)' }) – $stamp", '', '| Prüfung | Ergebnis | Dauer | Hinweis |', '| --- | --- | --- | --- |') +
    ($results | ForEach-Object { "| $($_.check) | $($_.status) | $(if ($null -ne $_.seconds) { '{0:N1} s' -f $_.seconds }) | $($_.detail -replace '\|', '/') |" }) +
    @('', "Gesamtdauer: $total s$(if ($level -ge 1) { ' (Hintergrundprüfungen parallel; Vorbereitung {0:N1} s)' -f $prepareSeconds }).", '', $(if ($failed.Count) { "**BLOCKED** – $($failed.Count) Prüfung(en) nicht bestanden." } else { '**PASSED** – alle Prüfungen bestanden.' }))
[IO.File]::WriteAllLines((Join-Path $reportDir "gate-$name-$stamp.md"), $lines, (New-Object Text.UTF8Encoding($false)))
Write-Host ''
if ($failed.Count) { Write-Host "BLOCKED – $($failed.Count) von $($results.Count) Prüfungen nicht bestanden, $total s (Bericht: artifacts/security/gate-$name-$stamp.md)" -ForegroundColor Red; exit 1 }
Write-Host "PASSED – $($results.Count) Prüfungen in $total s (Bericht: artifacts/security/gate-$name-$stamp.md)" -ForegroundColor Green
exit 0

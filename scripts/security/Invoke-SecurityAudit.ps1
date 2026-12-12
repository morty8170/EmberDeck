# EmberDeck security gate. One command for every level:
#   -Mode Commit   staged changes: secrets (gitleaks), privacy, forbidden files                 (pre-commit hook, seconds)
#   -Mode Push     + full history (gitleaks, TruffleHog), privacy of all tracked files, commit identities,
#                    SAST (Semgrep), workflows (zizmor + policy), dependencies (OSV, npm audit), build policy (pre-push hook)
#   -Mode Full     + unit tests (Vitest, .NET)
#   -Mode Release  + release build with artifact checks and SBOM (or -SkipBuild to check an existing release)
# Every check reports PASS / FAIL; a missing or crashing tool is FAIL, never PASS. Exit code 1 when anything fails.
# A sanitized report (no secrets, masked matches) goes to artifacts/security/ (git-ignored).
# Override for the history check only (e.g. pushing the existing private history to a PRIVATE remote):
#   $env:EMBERDECK_HISTORY_REVIEWED = '1'   – prints a warning, never applies to -Mode Release.
param(
    [ValidateSet('Commit', 'Push', 'Full', 'Release')][string]$Mode = 'Full',
    [string]$PushRange,
    [switch]$ReadPushRefs,      # pre-push hook: read "<local ref> <local sha> <remote ref> <remote sha>" lines from stdin
    [switch]$SkipBuild
)
$ErrorActionPreference = 'Continue'
# Git output (file names with umlauts) is read as UTF-8; lists use -z and core.quotePath=false, so no name is quoted.
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
function GitList([string[]]$arguments) { @(((& git -c core.quotePath=false @arguments -z 2>$null) -join "`n") -split "`0" | Where-Object { $_ }) }
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $root
$tools = Join-Path $root '.tools/security'
$reportDir = Join-Path $root 'artifacts/security'; New-Item -ItemType Directory -Force $reportDir | Out-Null
$results = New-Object System.Collections.Generic.List[object]
$level = @{ Commit = 0; Push = 1; Full = 2; Release = 3 }[$Mode]
function Add-Result([string]$check, [bool]$ok, [string]$detail = '') {
    $results.Add([pscustomobject]@{ check = $check; status = $(if ($ok) { 'PASS' } else { 'FAIL' }); detail = $detail })
    Write-Host ("{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $check, $(if ($detail) { " – $detail" } else { '' })) -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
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
    $deleted = @(GitList @('ls-files', '-d'))
    $tracked = @(GitList @('ls-files', '-co', '--exclude-standard') | Where-Object { $deleted -notcontains $_ })
    # Secrets: working tree (tracked + new files) and the whole history.
    if ($gitleaks) {
        $tmp = Join-Path $env:TEMP ('ed-tree-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
        foreach ($f in $tracked) { if (Test-Path -LiteralPath $f -PathType Leaf) { $d = Join-Path $tmp $f; New-Item -ItemType Directory -Force (Split-Path $d) | Out-Null; Copy-Item -LiteralPath $f $d } }
        & $gitleaks dir $tmp --config $config --redact --no-banner --exit-code 3 --report-format json --report-path (Join-Path $reportDir 'gate-gitleaks-tree.json') 2>$null | Out-Null
        Add-Result 'Secrets im Arbeitsbaum (gitleaks)' ($LASTEXITCODE -eq 0) $(if ($LASTEXITCODE -eq 3) { 'Funde, siehe artifacts/security/gate-gitleaks-tree.json (redigiert)' } elseif ($LASTEXITCODE) { "Code $LASTEXITCODE" })
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
        & $gitleaks git $root --config $config --log-opts="--all" --redact --no-banner --exit-code 3 --report-format json --report-path (Join-Path $reportDir 'gate-gitleaks-history.json') 2>$null | Out-Null
        $historyOk = $LASTEXITCODE -eq 0
        $count = if (Test-Path (Join-Path $reportDir 'gate-gitleaks-history.json')) { @((Get-Content (Join-Path $reportDir 'gate-gitleaks-history.json') -Raw | ConvertFrom-Json)).Count } else { 0 }
        if (-not $historyOk -and $env:EMBERDECK_HISTORY_REVIEWED -eq '1' -and $Mode -ne 'Release') { Write-Host "WARN  Historie: $count Fund(e), per EMBERDECK_HISTORY_REVIEWED bewusst akzeptiert (nur für private Remotes)" -ForegroundColor Yellow; $historyOk = $true }
        Add-Result 'Secrets/private Daten in der Git-Historie (gitleaks)' $historyOk $(if (-not $historyOk) { "$count Fund(e), siehe artifacts/security/gate-gitleaks-history.json (redigiert)" })
    }
    $th = Tool 'trufflehog.exe'
    if ($th) {
        $out = & $th git "file://$($root.Replace('\', '/'))" --no-verification --json --no-update 2>$null
        $code = $LASTEXITCODE
        $found = @($out | Where-Object { $_ -like '{*' } | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.DetectorName })
        # Reviewed false positive: artificial user:password URL in SafetyTests (see .gitleaks.toml).
        $found = @($found | Where-Object { -not ($_.DetectorName -eq 'URI' -and $_.SourceMetadata.Data.Git.file -eq 'tests/EmberDeck.Tests/SafetyTests.cs') })
        # Reviewed false positive: test files that prove user:password URLs are refused use the documentation domains
        # example.com/.org/.net (RFC 2606), which can never hold a real account. Only URI findings on exactly those hosts,
        # with or without an explicit port (the widget export test proves that user, password and port handling are separate).
        $found = @($found | Where-Object { -not ($_.DetectorName -eq 'URI' -and $_.SourceMetadata.Data.Git.file -match '\.test\.ts$|Tests\.cs$' -and "$($_.Raw)" -match '^https?://[^/@\s]+@example\.(com|org|net)(:\d{1,5})?(/|$)') })
        # Reviewed false positive: one earlier commit of the share-export test (profileSafety.test.ts) used an artificial
        # address with user "user" and password "PROBEPASS" on the host "nas" (port 5001) before it moved to example.com
        # like the rule above, and the first version of this exception quoted it. Only exactly that address, in those two
        # files; the pattern is split so this file does not contain the address any more.
        $probe = '^https://user:' + 'PROBEPASS' + '@nas(:5001)?(/|$)'
        $probeFiles = @('src/ui/src/profileSafety.test.ts', 'scripts/security/Invoke-SecurityAudit.ps1')
        $found = @($found | Where-Object { -not ($_.DetectorName -eq 'URI' -and $probeFiles -contains $_.SourceMetadata.Data.Git.file -and "$($_.Raw)" -match $probe) })
        Add-Result 'Secrets in der Git-Historie (TruffleHog, ohne Verifikation)' ($code -eq 0 -and -not $found.Count) $(if ($found.Count) { ($found | ForEach-Object { "$($_.DetectorName) in $($_.SourceMetadata.Data.Git.file)" } | Select-Object -Unique) -join ', ' } elseif ($code) { "Code $code" })
    }
    # Privacy: every tracked file, and the identities in commit metadata.
    $found = @(& (Join-Path $PSScriptRoot 'Test-TrackedFiles.ps1') -Paths $tracked)
    $forbidden = @($found | Where-Object kind -eq 'forbidden'); $hits = @($found | Where-Object kind -eq 'privacy')
    Add-Result 'Keine verbotenen Dateien im Bestand' (-not $forbidden.Count) (($forbidden | ForEach-Object file) -join ', ')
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
    Add-Result 'Commit-Metadaten ohne private Kennungen' $identityOk $(if ($private.Count) { "$($private.Count) Identität(en) mit privater Kennung (Name/E-Mail); vor einer Veröffentlichung nur die GitHub-noreply-Adresse verwenden" })
    if (-not $patterns) { Add-Result 'Lokale Datenschutz-Kennungen' $false '.security-local/private-patterns.txt fehlt (siehe scripts/security/private-patterns.example.txt)' }

    # SAST and workflow security.
    $semgrep = Join-Path $tools 'venv/Scripts/semgrep.exe'
    if (Test-Path $semgrep) {
        $env:SEMGREP_SEND_METRICS = 'off'; $env:PYTHONUTF8 = '1'
        & $semgrep scan --metrics=off --error --quiet --config p/csharp --config p/typescript --config p/javascript --config p/react --config p/secrets --config p/github-actions `
            --exclude node_modules --exclude bin --exclude obj --exclude artifacts --exclude graphify-out --exclude docs --exclude .tools `
            --json --output (Join-Path $reportDir 'gate-semgrep.json') src tests scripts installer .github 2>$null | Out-Null
        $code = $LASTEXITCODE
        $n = if (Test-Path (Join-Path $reportDir 'gate-semgrep.json')) { @((Get-Content (Join-Path $reportDir 'gate-semgrep.json') -Raw -Encoding utf8 | ConvertFrom-Json).results).Count } else { -1 }
        Add-Result 'Statische Analyse (Semgrep)' ($code -eq 0 -and $n -eq 0) $(if ($n -gt 0) { "$n Fund(e), siehe artifacts/security/gate-semgrep.json" } elseif ($code) { "Code $code" })
    } else { Add-Result 'Statische Analyse (Semgrep)' $false 'semgrep fehlt' }
    $zizmor = Join-Path $tools 'venv/Scripts/zizmor.exe'
    if (Test-Path $zizmor) { $env:PYTHONUTF8 = '1'; & $zizmor --offline --min-severity medium --quiet .github/workflows 2>$null | Out-Null; Add-Result 'GitHub-Workflows (zizmor)' ($LASTEXITCODE -eq 0) $(if ($LASTEXITCODE) { 'Funde – zizmor --offline .github/workflows' }) }
    else { Add-Result 'GitHub-Workflows (zizmor)' $false 'zizmor fehlt' }
    $policy = @()
    foreach ($wf in Get-ChildItem .github/workflows -Filter *.yml) {
        $t = Get-Content $wf.FullName -Raw
        if ($t -notmatch '(?m)^permissions:') { $policy += "$($wf.Name): keine Workflow-Rechte gesetzt" }
        if ($t -match 'pull_request_target') { $policy += "$($wf.Name): pull_request_target" }
        foreach ($m in [regex]::Matches($t, '(?m)uses:\s*([^\s#]+)')) { if ($m.Groups[1].Value -notmatch '@[0-9a-f]{40}$' -and $m.Groups[1].Value -notmatch '^\./') { $policy += "$($wf.Name): nicht gepinnt $($m.Groups[1].Value)" } }
    }
    Add-Result 'Workflow-Richtlinie (Rechte, SHA-Pins, kein pull_request_target)' (-not $policy) ($policy -join '; ')

    # Dependencies.
    $osv = Tool 'osv-scanner.exe'
    if ($osv) {
        & $osv scan source --lockfile src/ui/package-lock.json --lockfile src/EmberDeck/packages.lock.json --lockfile src/EmberDeck.CpuSensor/packages.lock.json --format json --output (Join-Path $reportDir 'gate-osv.json') 2>$null | Out-Null
        Add-Result 'Bekannte Schwachstellen in Abhängigkeiten (OSV)' ($LASTEXITCODE -eq 0) $(if ($LASTEXITCODE -eq 1) { 'Funde, siehe artifacts/security/gate-osv.json' } elseif ($LASTEXITCODE) { "Code $LASTEXITCODE" })
    }
    npm audit --prefix src/ui --audit-level=high 2>$null | Out-Null
    Add-Result 'npm audit (high/critical)' ($LASTEXITCODE -eq 0)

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
    Add-Result 'Build-/Laufzeit-Richtlinie' (-not $build) ($build -join '; ')
}

if ($level -ge 2) {
    npm test --prefix src/ui 2>$null | Out-Null; Add-Result 'UI-Tests (Vitest, inkl. Sicherheitsregeln)' ($LASTEXITCODE -eq 0)
    dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj --nologo -v:q 2>$null | Out-Null; Add-Result '.NET-Tests (inkl. Sicherheitstests)' ($LASTEXITCODE -eq 0)
}

if ($level -ge 3) {
    if (-not $SkipBuild) {
        powershell -NoProfile -ExecutionPolicy Bypass -File scripts/Build.ps1 -Installer
        Add-Result 'Release-Build mit Artefaktprüfung und SBOM' ($LASTEXITCODE -eq 0)
    } else {
        $version = ([xml](Get-Content src/EmberDeck/EmberDeck.csproj -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1
        powershell -NoProfile -ExecutionPolicy Bypass -File scripts/security/Test-ReleaseArtifacts.ps1 -Release "artifacts/release/$version" -CpuPublish artifacts/cpu-publish
        Add-Result "Release-Artefakte $version" ($LASTEXITCODE -eq 0)
    }
}

$failed = @($results | Where-Object status -eq 'FAIL')
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$lines = @("# EmberDeck Security Gate – $Mode – $stamp", '', '| Prüfung | Ergebnis | Hinweis |', '| --- | --- | --- |') + ($results | ForEach-Object { "| $($_.check) | $($_.status) | $($_.detail -replace '\|', '/') |" }) + @('', $(if ($failed.Count) { "**BLOCKED** – $($failed.Count) Prüfung(en) nicht bestanden." } else { '**PASSED** – alle Prüfungen bestanden.' }))
[IO.File]::WriteAllLines((Join-Path $reportDir "gate-$($Mode.ToLower())-$stamp.md"), $lines, (New-Object Text.UTF8Encoding($false)))
Write-Host ''
if ($failed.Count) { Write-Host "BLOCKED – $($failed.Count) von $($results.Count) Prüfungen nicht bestanden (Bericht: artifacts/security/gate-$($Mode.ToLower())-$stamp.md)" -ForegroundColor Red; exit 1 }
Write-Host "PASSED – $($results.Count) Prüfungen (Bericht: artifacts/security/gate-$($Mode.ToLower())-$stamp.md)" -ForegroundColor Green
exit 0

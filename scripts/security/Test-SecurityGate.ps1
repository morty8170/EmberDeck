# Proves that the local safety net blocks what it should. Builds a throw-away repository in %TEMP%, installs the
# hooks there and tries to commit artificial secrets (random at run time, never valid for any service), a personal
# user path, a local private identifier, a forbidden file. A clean commit must pass, so a hook that always fails is
# noticed too. Also: a missing scanner counts as FAIL, and the push gate finds a secret and a private identity that
# were committed past the hook (--no-verify). No value is printed; nothing leaves the PC; the repository is deleted.
# Exit code 1 if any expectation is not met.
param([string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
$ErrorActionPreference = 'Continue'
$failures = New-Object System.Collections.Generic.List[string]
function Expect([string]$name, [bool]$ok) {
    if ($ok) { Write-Host "PASS  $name" -ForegroundColor Green } else { Write-Host "FAIL  $name" -ForegroundColor Red; $failures.Add($name) }
}
function RandomText([string]$alphabet, [int]$length) {
    $bytes = New-Object byte[] $length
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}
$alnum = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
$powershell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'

$test = Join-Path $env:TEMP ('ed-gate-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory $test | Out-Null
Push-Location $test
try {
    # Minimal copy: gate scripts, hooks, scanner configuration, gitleaks and (if present) the local private patterns.
    New-Item -ItemType Directory -Force (Join-Path $test 'scripts'), (Join-Path $test '.tools/security') | Out-Null
    Copy-Item -Recurse (Join-Path $Root 'scripts/security') (Join-Path $test 'scripts/security')
    Copy-Item -Recurse (Join-Path $Root '.githooks') (Join-Path $test '.githooks')
    Copy-Item (Join-Path $Root '.gitleaks.toml') $test
    Copy-Item (Join-Path $Root '.tools/security/gitleaks.exe') (Join-Path $test '.tools/security')
    $patterns = Join-Path $Root '.security-local/private-patterns.txt'
    $hasPatterns = Test-Path $patterns
    if ($hasPatterns) { New-Item -ItemType Directory (Join-Path $test '.security-local') | Out-Null; Copy-Item $patterns (Join-Path $test '.security-local') }
    [IO.File]::WriteAllText((Join-Path $test '.gitignore'), ".tools/`n.security-local/`nartifacts/`nremote.git/`n")
    git init -q 2>$null
    git config user.name 'Gate Test'; git config user.email 'gate-test@example.com'; git config commit.gpgsign false; git config core.autocrlf false
    git add -A 2>$null; git commit -q --no-verify -m 'gate test base' 2>$null
    & (Join-Path $test 'scripts/security/Install-Hooks.ps1') -Root $test | Out-Null
    Expect 'Hooks installiert (pre-commit, pre-push)' ((Test-Path (Join-Path $test '.git/hooks/pre-commit')) -and (Test-Path (Join-Path $test '.git/hooks/pre-push')))

    # Commit through git (runs the hook) and, independently, the gate directly on the same staged file. The gate's
    # output must name the expected reason: a block for the wrong reason (e.g. "unreadable") does not count.
    function Check-Commit([string]$file, [string]$content, [Text.Encoding]$encoding = (New-Object Text.UTF8Encoding($false))) {
        $path = Join-Path $test $file
        New-Item -ItemType Directory -Force (Split-Path $path) | Out-Null
        [IO.File]::WriteAllText($path, $content, $encoding)
        git add -f -- $file 2>$null
        $out = & $powershell -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/security/Invoke-SecurityAudit.ps1 -Mode Commit 2>&1 | Out-String
        $gate = $LASTEXITCODE
        git commit -q -m "gate test" 2>$null | Out-Null
        $hook = $LASTEXITCODE
        if ($hook -ne 0) { git reset -q -- $file 2>$null; Remove-Item -LiteralPath $path -Force }
        return [pscustomobject]@{ gateBlocked = $gate -ne 0; hookBlocked = $hook -ne 0; output = $out }
    }
    $secret = 'FAIL  Secrets \(gestagte'
    $privacy = 'FAIL  Persönliche Daten \(gestagte Dateien\) – [^\r\n]*(user-path|private-\d)'
    $cases = [ordered]@{
        'GitHub-Token (künstlich)'          = @{ file = 'src/config.json'; expect = $secret; content = ('{ "token": "' + 'ghp_' + (RandomText $alnum 36) + '" }') }
        'AWS-Schlüsselpaar (künstlich)'     = @{ file = 'deploy/aws.env'; expect = $secret; content = ('aws_access_key_id = ' + 'AKIA' + (RandomText 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567' 16) + "`naws_secret_access_key = " + (RandomText ($alnum + '/+') 40)) }
        'Home-Assistant-Token (künstlich)'  = @{ file = 'src/ha.ts'; expect = $secret; content = ('const token = "' + 'eyJ' + (RandomText $alnum 24) + '.eyJ' + (RandomText $alnum 40) + '.' + (RandomText $alnum 43) + '";') }
        'Privater Schlüssel (künstlich)'    = @{ file = 'keys/test.txt'; expect = $secret; content = ('-----BEGIN ' + 'OPENSSH PRIVATE KEY-----' + "`n" + ((1..6 | ForEach-Object { RandomText ($alnum + '+/') 70 }) -join "`n") + "`n-----END " + 'OPENSSH PRIVATE KEY-----') }
        'Persönlicher Benutzerpfad'         = @{ file = 'docs/notes.md'; expect = $privacy; content = ('Log: C:\Users\' + $env:USERNAME + '\AppData\Local\Example\log.txt') }
        'Verbotene Datei (profile.json)'    = @{ file = 'profile.json'; expect = 'FAIL  Keine verbotenen Dateien – profile\.json'; content = '{}' }
        # Assistant instructions stay local; "git add -f" past .gitignore must still be blocked.
        'KI-Anweisungen (CLAUDE.md)'        = @{ file = 'CLAUDE.md'; expect = 'FAIL  Keine verbotenen Dateien – CLAUDE\.md'; content = "# Notes`n" }
        'KI-Skill (.claude/skills)'         = @{ file = '.claude/skills/demo/SKILL.md'; expect = 'FAIL  Keine verbotenen Dateien – \.claude/skills/demo/SKILL\.md'; content = "# Skill`n" }
        # Internal reference notes and session protocols stay local as well (rule ^docs/(reference|protocol)/).
        'Interne Notiz (docs/reference)'    = @{ file = 'docs/reference/x.md'; expect = 'FAIL  Keine verbotenen Dateien – docs/reference/x\.md'; content = "# Notiz`n" }
        # File names with non-ASCII characters and UTF-16 files must be read and checked (not skipped).
        'Benutzerpfad in Datei mit Umlaut im Namen' = @{ file = 'docs/Notizen-für-HA.md'; expect = $privacy; content = ('Pfad: C:\Users\' + $env:USERNAME + '\Documents\notiz.txt') }
        'Benutzerpfad in UTF-16-Datei'      = @{ file = 'docs/export-utf16.txt'; expect = $privacy; content = ('Pfad: C:\Users\' + $env:USERNAME + '\Documents\notiz.txt'); encoding = [Text.Encoding]::Unicode }
    }
    if ($hasPatterns) { $cases['Lokale private Kennung (PC-Name)'] = @{ file = 'docs/machine.md'; expect = $privacy; content = ('Gebaut auf ' + $env:COMPUTERNAME) } }
    else { Write-Host 'SKIP  Lokale private Kennung: .security-local/private-patterns.txt fehlt' -ForegroundColor Yellow }
    foreach ($name in $cases.Keys) {
        $c = $cases[$name]
        $r = if ($c.encoding) { Check-Commit $c.file $c.content $c.encoding } else { Check-Commit $c.file $c.content }
        Expect "Gate blockiert aus dem richtigen Grund: $name" ($r.gateBlocked -and $r.output -match $c.expect -and $r.output -notmatch 'unreadable')
        Expect "pre-commit-Hook blockiert: $name" $r.hookBlocked
    }
    $clean = Check-Commit 'docs/readme.md' "Nur harmloser Text.`n"
    Expect 'Sauberer Commit geht durch das Gate' (-not $clean.gateBlocked)
    Expect 'Sauberer Commit geht durch den Hook' (-not $clean.hookBlocked)

    # A missing scanner is a failure, never a pass.
    Rename-Item (Join-Path $test '.tools/security/gitleaks.exe') 'gitleaks.off'
    [IO.File]::WriteAllText((Join-Path $test 'docs/other.md'), "Auch harmlos.`n"); git add docs/other.md 2>$null
    $out = & $powershell -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File scripts/security/Invoke-SecurityAudit.ps1 -Mode Commit 2>&1 | Out-String
    Expect 'Fehlender Scanner zählt als FAIL' ($LASTEXITCODE -ne 0 -and $out -match 'Werkzeug gitleaks\.exe')
    Rename-Item (Join-Path $test '.tools/security/gitleaks.off') 'gitleaks.exe'
    git reset -q -- docs/other.md 2>$null; Remove-Item (Join-Path $test 'docs/other.md')

    # Past the hook (--no-verify): the push gate still finds the secret in the history and the private identity.
    [IO.File]::WriteAllText((Join-Path $test 'src/leak.json'), '{ "token": "' + 'ghp_' + (RandomText $alnum 36) + '" }')
    git add src/leak.json 2>$null; git commit -q --no-verify -m 'bypassed hook' 2>$null
    if ($hasPatterns) { git -c "user.name=$env:USERNAME" commit -q --allow-empty --no-verify -m 'private identity' 2>$null }
    $bare = Join-Path $test 'remote.git'; git init -q --bare $bare 2>$null
    git push -q $bare HEAD:refs/heads/main 2>$null | Out-Null
    Expect 'pre-push-Hook blockiert den Push' ($LASTEXITCODE -ne 0)
    Expect 'Nichts kam beim Remote an' (-not (git --git-dir=$bare rev-parse --verify --quiet refs/heads/main 2>$null))
    $report = Get-ChildItem (Join-Path $test 'artifacts/security') -Filter 'gate-push-*.md' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -Last 1
    $text = if ($report) { Get-Content $report.FullName -Raw -Encoding utf8 } else { '' }
    Expect 'Push-Gate meldet das Secret in der Historie' ($text -match '\| Secrets/private Daten in der Git-Historie \(gitleaks\) \| FAIL')
    if ($hasPatterns) { Expect 'Push-Gate meldet die private Commit-Identität' ($text -match '\| Commit-Metadaten ohne private Kennungen \| FAIL') }
    Expect 'Bericht enthält keinen Klartext-Token' ($text -notmatch 'ghp_[A-Za-z0-9]{36}')
} finally {
    Pop-Location
    # EMBERDECK_KEEP_GATE_TEST=1 keeps the repository for debugging (it contains only artificial values).
    if ($env:EMBERDECK_KEEP_GATE_TEST -eq '1') { Write-Host "Testrepository behalten: $test" } else { Remove-Item -Recurse -Force $test -ErrorAction SilentlyContinue }
}
Write-Host ''
if ($failures.Count) { Write-Host "Sicherheitsnetz-Test: $($failures.Count) Erwartung(en) nicht erfüllt" -ForegroundColor Red; exit 1 }
Write-Host 'Sicherheitsnetz-Test: alle Erwartungen erfüllt' -ForegroundColor Green
exit 0

# Forbidden files (scripts/security/forbidden-files.txt) and personal data (Test-Privacy.ps1) in the files git
# tracks, or in a given list. File names come from "git ls-files -z" with core.quotePath=false, so names with
# non-ASCII characters are checked as they are (not quoted and silently skipped). Used by the security gate and by
# the CI job "privacy" (also under PowerShell 7 on Linux, where only the built-in rules apply).
#   default   returns finding objects (kind, file, detail) for the caller
#   -Report   prints the findings masked and exits with code 1 if there are any
param([string[]]$Paths, [string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent), [string]$Base = '', [switch]$Report)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
function GitList([string[]]$arguments) { @(((& git -c core.quotePath=false @arguments -z) -join "`n") -split "`0" | Where-Object { $_ }) }
Push-Location $Root
try {
    if (-not $Paths) {
        $deleted = @(GitList @('ls-files', '-d'))
        $Paths = @(GitList @('ls-files') | Where-Object { $deleted -notcontains $_ })
    }
    $forbidden = @(Get-Content (Join-Path $PSScriptRoot 'forbidden-files.txt') -Encoding utf8 | Where-Object { $_ -and -not $_.StartsWith('#') })
    # A rule with a comment glued on (" #" or "/#", e.g. a lost line break) would only match a nonsensical path: refuse it.
    $broken = @($forbidden | Where-Object { $_ -match ' #|/#' })
    if ($broken.Count) { throw "forbidden-files.txt: Regel mit angehängtem Kommentar (fehlender Zeilenumbruch?): $($broken -join ' | ')" }
    $findings = New-Object System.Collections.Generic.List[object]
    # Without -Base the files are checked as git holds them (index), so uncommitted local work does not block the gate;
    # with -Base (staged copies, export) the given copies are read.
    $trailerIndex = if ($Base) { @() } else { @(& git -c core.quotePath=false grep -z -il --cached -I -e trailer | ForEach-Object { $_ -split "`0" } | Where-Object { $_ }) }
    foreach ($p in $Paths) {
        $rel = $p.Replace('\', '/'); if ($Base -and $rel.StartsWith($Base.Replace('\', '/').TrimEnd('/') + '/', [StringComparison]::OrdinalIgnoreCase)) { $rel = $rel.Substring($Base.TrimEnd('\', '/').Length + 1) }
        if ($rel -notmatch '\.example\.' -and ($forbidden | Where-Object { $rel -match "(?i)$_" })) { $findings.Add([pscustomobject]@{ kind = 'forbidden'; file = $rel; detail = 'verbotener Dateiname' }) }
        # Trailer content (capture code, notes) never goes into the repository, whatever the file is called. Text files
        # only; the rule files that name the word themselves are exempt.
        elseif ($rel -match '(?i)\.(ts|tsx|js|mjs|cjs|ps1|psm1|md|json|css|cs|iss|ya?ml|txt|html|xaml)$' -and $rel -notmatch '^scripts/security/(forbidden-files\.txt|Test-TrackedFiles\.ps1|Test-SecurityGate\.ps1)$') {
            $hit = if ($Base) {
                $file = Join-Path $Base $rel
                (Test-Path -LiteralPath $file) -and (Get-Item -LiteralPath $file).Length -lt 4MB -and [IO.File]::ReadAllText($file) -match '(?i)trailer'
            } else { $trailerIndex -contains $rel }
            if ($hit) {
                $findings.Add([pscustomobject]@{ kind = 'forbidden'; file = $rel; detail = 'Trailer-Inhalt (bleibt lokal)' })
            }
        }
    }
    foreach ($h in @(& (Join-Path $PSScriptRoot 'Test-Privacy.ps1') -Paths $Paths -Root $Root -Base $Base)) { $findings.Add([pscustomobject]@{ kind = 'privacy'; file = $h.file; detail = "$($h.line) $($h.rule) $($h.masked)" }) }
} finally { Pop-Location }
if (-not $Report) { return $findings }
foreach ($f in $findings) { Write-Host "FAIL  $($f.kind): $($f.file) $($f.detail)" -ForegroundColor Red }
if ($findings.Count) { Write-Host "$($findings.Count) Fund(e) in $($Paths.Count) Dateien." -ForegroundColor Red; exit 1 }
Write-Host "PASS  $($Paths.Count) Dateien: keine verbotenen Dateien, keine persönlichen Daten" -ForegroundColor Green
exit 0

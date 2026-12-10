# Privacy scan for EmberDeck: personal identifiers that secret scanners do not know about.
#  - absolute Windows user paths (C:\Users\<name>\…)
#  - e-mail addresses (except example/no-reply domains)
#  - personal identifiers from the LOCAL, git-ignored file .security-local/private-patterns.txt
#    (one regular expression per line: your user name, private e-mail, PC name, HA host, …). The file is never
#    committed, so the identifiers it protects are not published by the check itself.
# Text files are read as UTF-8; with -Binary also binaries (ASCII and UTF-16 strings). Matches are printed masked.
# Returns objects (file, line, rule, masked); the caller decides whether that fails.
param(
    [string[]]$Paths = @(),
    [switch]$Binary,
    [switch]$Staged,            # read the staged blob (git index) instead of the working file
    [string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent),
    [string]$Base = ''          # folder of a copy (staged files, export): paths are reported and allowlisted relative to it
)
$ErrorActionPreference = 'Stop'
$rules = [ordered]@{
    'user-path' = '(?i)\b[A-Z]:[\\/]{1,2}Users[\\/]{1,2}(?!(?:<user>|%USERNAME%|Public|Default|runneradmin)[\\/])[A-Za-z0-9._ -]{2,40}[\\/]'
    'email'     = '(?i)\b[A-Z0-9._%+-]+@(?!(?:example\.(?:com|org|net)|users\.noreply\.github\.com|anthropic\.com|noreply\.)[^\s"''<>]*)(?![A-Z0-9-]+\.(?:dll|exe|sys)\b)[A-Z0-9.-]+\.[A-Z]{2,}\b'
}
$localFile = Join-Path $Root '.security-local/private-patterns.txt'
if (Test-Path $localFile) {
    $i = 0
    foreach ($line in Get-Content -LiteralPath $localFile -Encoding utf8) {
        $p = $line.Trim(); if (-not $p -or $p.StartsWith('#')) { continue }
        $rules["private-$((++$i))"] = "(?i)$p"
    }
}
# Path + rule exceptions, each with a reason (scripts/security/privacy-allowlist.txt: "path-regex<TAB>rule<TAB>reason").
$allow = @()
$allowFile = Join-Path $PSScriptRoot 'privacy-allowlist.txt'
if (Test-Path $allowFile) {
    foreach ($l in Get-Content -LiteralPath $allowFile -Encoding utf8) { if ($l -and -not $l.StartsWith('#')) { $parts = $l -split "`t"; if ($parts.Count -ge 2) { $allow += @{ path = $parts[0]; rule = $parts[1] } } } }
}
function CompressedNoise([byte[]]$bytes, [string]$text, $match, [bool]$utf16) {
    # The printable run is measured on the raw bytes: the ASCII decoder turns every byte above 127 into "?", which is
    # printable and made random compressed bytes look like a long string. In UTF-16 a character is printable only with
    # a zero high byte.
    $step = if ($utf16) { 2 } else { 1 }
    $printable = { param($i) $i -ge 0 -and $i + $step - 1 -lt $bytes.Length -and $bytes[$i] -ge 32 -and $bytes[$i] -le 126 -and (-not $utf16 -or $bytes[$i + 1] -eq 0) }
    $l = $match.Index * $step; while (& $printable ($l - $step)) { $l -= $step }
    $r = ($match.Index + $match.Length) * $step; while (& $printable $r) { $r += $step }
    if (($r - $l) / $step -ge 8) { return $false }
    # Shannon entropy of the 512 bytes around the match; compressed or encrypted data is close to 8 bits per byte.
    $offset = if ($utf16) { $match.Index * 2 } else { $match.Index }
    $from = [Math]::Max(0, $offset - 256); $to = [Math]::Min($bytes.Length, $offset + 256)
    $counts = New-Object int[] 256; for ($i = $from; $i -lt $to; $i++) { $counts[$bytes[$i]]++ }
    $entropy = 0.0; $n = $to - $from
    foreach ($c in $counts) { if ($c) { $p = $c / $n; $entropy -= $p * [Math]::Log($p, 2) } }
    return $entropy -ge 7.0
}
function Mask([string]$value) { if ($value.Length -le 6) { return '***' } return $value.Substring(0, 3) + '…' + $value.Substring($value.Length - 2) }

$baseFull = if ($Base) { [IO.Path]::GetFullPath($Base).TrimEnd('\') + '\' } else { '' }
foreach ($path in $Paths) {
    $rel = $path.Replace('\', '/')
    if ($baseFull -and [IO.Path]::IsPathRooted($path) -and $path.StartsWith($baseFull, [StringComparison]::OrdinalIgnoreCase)) { $rel = $path.Substring($baseFull.Length).Replace('\', '/') }
    # A listed file that cannot be read is a finding, never a silent pass (fail closed).
    try {
        if ($Staged) { $bytes = [byte[]](& git -C $Root show ":$rel" 2>$null | ForEach-Object { [Text.Encoding]::UTF8.GetBytes($_ + "`n") } | ForEach-Object { $_ }) }
        else {
            $full = if ([IO.Path]::IsPathRooted($path)) { $path } else { Join-Path $Root $path }
            if (-not (Test-Path -LiteralPath $full -PathType Leaf)) { [pscustomobject]@{ file = $rel; line = 0; rule = 'unreadable'; masked = '(Datei fehlt)' }; continue }
            $bytes = [IO.File]::ReadAllBytes($full)
        }
    } catch { [pscustomobject]@{ file = $rel; line = 0; rule = 'unreadable'; masked = '(nicht lesbar)' }; continue }
    if (-not $bytes) { continue }
    # UTF-16 text (with BOM, or without: zero high bytes at odd positions) is text, not binary.
    $nul = [Array]::IndexOf($bytes, [byte]0)
    $utf16 = $null
    if ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFF -and $bytes[1] -eq 0xFE) { $utf16 = [Text.Encoding]::Unicode }
    elseif ($bytes.Length -ge 2 -and $bytes[0] -eq 0xFE -and $bytes[1] -eq 0xFF) { $utf16 = [Text.Encoding]::BigEndianUnicode }
    elseif ($nul -ge 0 -and $nul -lt 8000) {
        $n = [Math]::Min($bytes.Length, 4096); $n -= $n % 2; $odd = 0; $even = 0
        for ($i = 0; $i -lt $n; $i += 2) { if ($bytes[$i] -eq 0) { $even++ }; if ($bytes[$i + 1] -eq 0) { $odd++ } }
        if ($n -ge 8 -and $odd -ge ($n / 2) * 0.4 -and $even -le ($n / 2) * 0.02) { $utf16 = [Text.Encoding]::Unicode }
    }
    $isBinary = -not $utf16 -and $nul -ge 0 -and $nul -lt 8000
    if ($isBinary -and -not $Binary) { continue }
    # @(): one text must stay an array (PowerShell unrolls a single item; indexing would then pick characters).
    $texts = @(if ($utf16) { $utf16.GetString($bytes) } elseif ($isBinary) { [Text.Encoding]::ASCII.GetString($bytes); [Text.Encoding]::Unicode.GetString($bytes) } else { [Text.Encoding]::UTF8.GetString($bytes) })
    foreach ($name in $rules.Keys) {
        # In binaries (often compressed) e-mail-like byte sequences are noise; paths and personal identifiers still count.
        if ($isBinary -and $name -eq 'email') { continue }
        if ($allow | Where-Object { $rel -match $_.path -and ($_.rule -eq $name -or $_.rule -eq '*') }) { continue }
        for ($t = 0; $t -lt $texts.Count; $t++) {
            $text = $texts[$t]
            foreach ($m in [regex]::Matches($text, $rules[$name])) {
                # Compressed data (setup payloads) contains short letter sequences by chance. A match there counts only if
                # it is part of a real string: skipped when it stands alone (printable run under 8 characters) inside
                # high-entropy bytes. Paths and addresses are longer strings and are always reported.
                if ($isBinary -and (CompressedNoise $bytes $text $m ($t -eq 1))) { continue }
                $line = if ($isBinary) { 0 } else { ($text.Substring(0, $m.Index) -split "`n").Count }
                [pscustomobject]@{ file = $rel; line = $line; rule = $name; masked = Mask $m.Value }
            }
        }
    }
}

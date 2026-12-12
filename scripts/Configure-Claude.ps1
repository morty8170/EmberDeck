param(
    [Parameter(Mandatory=$true)][string]$BridgeDirectory,
    [string]$PipeName = '',
    [string]$SettingsPath = (Join-Path $env:USERPROFILE '.claude/settings.json'),
    [switch]$Disable
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
if (-not $PipeName) {
    # Same name as ClaudeAdapter.ObservationPipe (SHA-256 of the account SID), so the uninstaller can call -Disable.
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $hash = [Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($sid))
    $PipeName = 'EmberDeck.Claude.Observe.' + (-join ($hash | ForEach-Object { $_.ToString('X2') })).Substring(0, 24)
}
$settings = if (Test-Path -LiteralPath $SettingsPath) {
    Get-Content -LiteralPath $SettingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
} else { [pscustomobject]@{} }
if ($settings -isnot [pscustomobject]) { throw 'Claude settings must be a JSON object.' }
$before = $settings | ConvertTo-Json -Depth 100 -Compress
$bridgeScript = Join-Path ([IO.Path]::GetFullPath($BridgeDirectory)) 'Claude-Observe.ps1'
# PowerShell by full, quoted path: Claude runs hooks in the project folder, where a bare "powershell.exe" could
# resolve to a program from the project. Must stay identical to ClaudeAdapter.ObserverCommand.
$powerShell = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\v1.0\powershell.exe'
# "-ExecutionPolicy Bypass": on Windows' default policy (Restricted) the observer script would not run at all.
function ObserverCommand([string]$mode, [switch]$Legacy, [switch]$NoPolicy) {
    $code = "& '" + $bridgeScript.Replace("'", "''") + "' -PipeName '" + $PipeName.Replace("'", "''") + "' -Mode $mode"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($code))
    $exe = if ($Legacy) { 'powershell.exe' } else { '"' + $powerShell + '"' }
    $policy = if ($Legacy -or $NoPolicy) { '' } else { ' -ExecutionPolicy Bypass' }
    return "$exe -NoLogo -NoProfile -NonInteractive$policy -WindowStyle Hidden -EncodedCommand $encoded"
}
$hookCommand = ObserverCommand 'Hook'
$lineCommand = ObserverCommand 'StatusLine'
# Entries written by older versions (before 0.15 a bare powershell.exe, until 0.25 without an execution policy) are
# EmberDeck's own and are replaced or removed with the others.
$legacyHooks = @((ObserverCommand 'Hook' -Legacy), (ObserverCommand 'Hook' -NoPolicy))
$legacyLines = @((ObserverCommand 'StatusLine' -Legacy), (ObserverCommand 'StatusLine' -NoPolicy))
if (!$Disable) {
    New-Item -ItemType Directory -Path $BridgeDirectory -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Claude-Observe.ps1') -Destination $bridgeScript -Force
}
if (!$settings.hooks) { $settings | Add-Member -NotePropertyName hooks -NotePropertyValue ([pscustomobject]@{}) -Force }
if ($settings.hooks -isnot [pscustomobject]) { throw 'Claude hooks must be a JSON object.' }
$events = @('SessionStart','SessionEnd','UserPromptSubmit','PreToolUse','PostToolUse','PostToolUseFailure','PermissionRequest','Stop','StopFailure','Notification')
foreach ($eventName in $events) {
    $entries = @()
    foreach ($entry in @($settings.hooks.$eventName)) {
        if (!$entry) { continue }
        $remaining = @($entry.hooks | Where-Object { $_.command -ne $hookCommand -and $legacyHooks -notcontains $_.command })
        if ($remaining.Count -gt 0) {
            $entry.hooks = $remaining
            $entries += $entry
        }
    }
    if (!$Disable) { $entries += [pscustomobject]@{hooks=@([pscustomobject]@{type='command';command=$hookCommand;timeout=3})} }
    if ($entries.Count -gt 0) { $settings.hooks | Add-Member -NotePropertyName $eventName -NotePropertyValue $entries -Force }
    else { $settings.hooks.PSObject.Properties.Remove($eventName) }
}
if (@($settings.hooks.PSObject.Properties).Count -eq 0) { $settings.PSObject.Properties.Remove('hooks') }
$statusLineInstalled = $false
$preservedStatusLine = $false
if ($settings.statusLine -and $legacyLines -contains $settings.statusLine.command) { $settings.PSObject.Properties.Remove('statusLine') }
if ($Disable) {
    if ($settings.statusLine.command -eq $lineCommand) { $settings.PSObject.Properties.Remove('statusLine') }
} elseif (!$settings.statusLine) {
    $settings | Add-Member -NotePropertyName statusLine -NotePropertyValue ([pscustomobject]@{type='command';command=$lineCommand}) -Force
    $statusLineInstalled = $true
} elseif ($settings.statusLine.command -eq $lineCommand) {
    $statusLineInstalled = $true
} else {
    # Never replace another status line. It can forward its JSON to Claude-Observe.ps1 explicitly.
    $preservedStatusLine = $true
}
$after = $settings | ConvertTo-Json -Depth 100 -Compress
$backup = $null
if ($before -ne $after) {
    $parent = Split-Path -Parent ([IO.Path]::GetFullPath($SettingsPath))
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    $temporary = Join-Path $parent ([IO.Path]::GetRandomFileName())
    try {
        [IO.File]::WriteAllText($temporary, ($settings | ConvertTo-Json -Depth 100), [Text.UTF8Encoding]::new($false))
        if (Test-Path -LiteralPath $SettingsPath) {
            $backup = $SettingsPath + '.emberdeck-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffffff') + '.bak'
            [IO.File]::Replace($temporary, [IO.Path]::GetFullPath($SettingsPath), $backup)
            # Keep only EmberDeck's three newest backups: settings.json can hold credentials in "env", and every
            # switch on or off would otherwise leave another unencrypted copy (the name sorts by time).
            Get-ChildItem -LiteralPath $parent -Filter ((Split-Path -Leaf $SettingsPath) + '.emberdeck-*.bak') -File |
                Sort-Object Name -Descending | Select-Object -Skip 3 | Remove-Item -Force
        } else { [IO.File]::Move($temporary, [IO.Path]::GetFullPath($SettingsPath)) }
    } finally { if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary } }
}
[pscustomobject]@{enabled=(!$Disable);statusLineInstalled=$statusLineInstalled;preservedStatusLine=$preservedStatusLine;backupPath=$backup} | ConvertTo-Json -Compress

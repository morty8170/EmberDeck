# Build and runtime security policy of the gate ("Build-/Laufzeit-Richtlinie" in Invoke-SecurityAudit.ps1): cheap
# invariants over the sources that must not regress. Returns one German line per violation (nothing when all hold).
# Every file it needs must be readable: a missing file or any other error stops the script (the gate then reports
# the policy as FAIL, never as PASS). Test-SecurityGate.ps1 runs it on a copy of these files to prove that a planted
# wildcard address in Services/Remote is blocked.
param([string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $Root
try {
    $build = @()
    function ReadFile([string]$path) { [IO.File]::ReadAllText((Join-Path $Root $path)) }
    if ((ReadFile 'Directory.Build.props') -notmatch '<DebugType>none</DebugType>') { $build += 'Release ohne DebugType none (Build-Pfade/PDB im Release)' }
    $index = ReadFile 'src/ui/index.html'
    if ($index -notmatch "script-src 'self'") { $build += 'CSP ohne script-src self' }
    # MainWindow is one partial class over MainWindow.xaml.cs and MainWindow.*.cs (bridge, WebView …): read all parts.
    $mw = (Get-ChildItem src/EmberDeck -Filter 'MainWindow.*.cs' | Sort-Object Name | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
    # The predicates live in UiSecurity (unit-tested); the host must use them, and they must keep the exact origin.
    $uiSecurity = ReadFile 'src/EmberDeck/Services/UiSecurity.cs'
    if ($mw -notmatch 'if \(!UiSecurity\.IsTrustedSource\(e\.Source\)' -or $uiSecurity -notmatch 'DashboardOrigin = "https://emberdeck\.local/";' -or $uiSecurity -notmatch 'IsTrustedSource\(string\? source\) => source != null && source\.StartsWith\(DashboardOrigin, StringComparison\.Ordinal\)') { $build += 'Herkunftsprüfung der Host-Nachrichten fehlt' }
    # With the message, the command dispatcher checks origin and size again before parsing it (BridgeDispatcher.Admit, unit-tested).
    $bridge = ReadFile 'src/EmberDeck/Services/BridgeDispatcher.cs'
    if ($mw -notmatch '_bridge\.ReceiveAsync\(e\.Source, e\.WebMessageAsJson\)' -or $bridge -notmatch '!UiSecurity\.IsTrustedSource\(source\) \? Admission\.Ignore' -or $bridge -notmatch 'raw\.Length > WebMessageLimit\.MaxLength \? Admission\.TooLarge' -or $bridge -notmatch 'switch \(Admit\(source, raw\)\)') { $build += 'Herkunfts-/Größenprüfung im Befehlsverteiler fehlt' }
    if ($mw -notmatch 'UiSecurity\.IsAllowedNavigation\(e\.Uri\)' -or $mw -notmatch 'UiSecurity\.IsAllowedFrame\(e\.Uri\)') { $build += 'Navigationsprüfung der Oberfläche fehlt' }
    # The device center's preview frame (remote.html#preview) is of the dashboard's own origin: the frame rule keeps its
    # exact path (and is the only addition to the wallpaper frames), the dispatcher ignores it before the origin check, and
    # the CSP frames nothing else of that origin.
    if ($uiSecurity -notmatch 'IsAllowedFrame\(string\? uri\) => uri != null && \(BackgroundService\.IsWallpaperFrame\(uri\) \|\| IsPreviewFrame\(uri\)\);' -or $uiSecurity -notmatch 'PreviewPage = "https://emberdeck\.local/remote\.html";' -or $uiSecurity -notmatch 'IsPreviewFrame\(string\? uri\) => uri != null && \(uri == PreviewPage \|\| uri\.StartsWith\(PreviewPage \+ "#", StringComparison\.Ordinal\)\);' -or $bridge -notmatch 'UiSecurity\.IsPreviewFrame\(source\) \? Admission\.Ignore\s*:\s*!UiSecurity\.IsTrustedSource\(source\) \? Admission\.Ignore') { $build += 'Vorschau-Frame nicht eng begrenzt oder nicht ignoriert' }
    # frame-src: exactly the web wallpapers and the preview page; never 'self', * or a scheme such as https:.
    $frameSources = @(([regex]::Match($index, 'frame-src ([^;"]*)').Groups[1].Value -split '\s+') | Where-Object { $_ })
    if (-not $frameSources.Count -or @($frameSources | Where-Object { $_ -cnotin @('https://wallpaper.emberdeck.local', 'https://myprojects.emberdeck.local', 'https://emberdeck.local/remote.html') }).Count) { $build += 'CSP frame-src erlaubt mehr als Web-Hintergründe und Vorschau' }
    if ($mw -notmatch '(?s)#else\s+string\? debugArg = null;.*?UiSecurity\.ClearWebViewOverrides\(\).*?#endif') { $build += 'WEBVIEW2_*-Variablen im Release nicht entfernt' }
    if ($mw -match 'AreDevToolsEnabled\s*=\s*true') { $build += 'DevTools immer an' }
    if ($mw -notmatch '--remote-debugging-address=127\.0\.0\.1') { $build += 'Remote-Debugging nicht auf 127.0.0.1 begrenzt' }
    if ($mw -notmatch '(?s)#if DEBUG\s+//[^\r\n]*\r?\n(\s*//[^\r\n]*\r?\n)*\s*var debugArg') { $build += '--inspect-ui nicht auf Debug-Builds beschränkt' }
    if ((ReadFile 'src/EmberDeck/App.xaml.cs') -notmatch '(?s)#if DEBUG(?:(?!#endif).)*Diagnostics\.RunAsync') { $build += '--self-test nicht auf Debug-Builds beschränkt' }
    # Tripwires for regressions (not a proof): cheap patterns over host and setup code.
    $hostFiles = @(Get-ChildItem src/EmberDeck, src/EmberDeck.Setup -Recurse -Filter *.cs | Where-Object FullName -notmatch '\\(bin|obj)\\')
    $hostCode = ($hostFiles | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"
    if ($hostCode -match 'HostResourceAccessKind\.Allow\b') { $build += 'Virtueller Host mit Allow (fremde Ursprünge dürfen lesen)' }
    if ($hostCode -match '(ProcessStartInfo\(|Process\.Start\(|FileName\s*=)\s*"(powershell|pwsh|cmd|explorer|notepad|shutdown|rundll32|reg|sc|netsh|adb)(\.exe)?"' -or $hostCode -match '"powershell\.exe -') { $build += 'Systemprogramm ohne vollen Pfad gestartet' }
    if ((ReadFile 'src/EmberDeck/Agents/ClaudeAdapter.cs') -notmatch '"--setting-sources", "user", "--strict-mcp-config"') { $build += 'Headless-Claude lädt Projekt-Hooks/MCP' }
    if ((ReadFile 'scripts/Configure-Claude.ps1') -notmatch "WindowsPowerShell\\v1\.0\\powershell\.exe") { $build += 'Claude-Hooks ohne absoluten PowerShell-Pfad' }

    # ---------- phone and tablet display (local server, Services/Remote) ----------
    # Code without comment lines: the documentation may name what the code must not do.
    function CodeOnly([string]$text) { ($text -split "`r?`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n" }
    $remoteFiles = @(Get-ChildItem src/EmberDeck/Services/Remote -Recurse -Filter *.cs | Where-Object FullName -notmatch '\\(bin|obj)\\')
    if (-not $remoteFiles.Count) { throw 'src/EmberDeck/Services/Remote enthält keine Quelldateien.' }
    $remoteText = @{}; foreach ($f in $remoteFiles) { $remoteText[$f.Name] = [IO.File]::ReadAllText($f.FullName) }
    $remoteAll = $remoteText.Values -join "`n"
    $remoteCode = CodeOnly $remoteAll
    # Never a wildcard address: the server binds one private LAN address or 127.0.0.1 (RemoteSecurity.IsLanBindable).
    if ($remoteAll -match 'IPAddress\.(Any|IPv6Any)\b|ListenAnyIP|"0\.0\.0\.0"|https?://(\*|\+|0\.0\.0\.0|\[::\])[:/]') { $build += 'Fernanzeige: Platzhalteradresse (IPAddress.Any/IPv6Any, ListenAnyIP, 0.0.0.0) in Services/Remote' }
    # No CORS anywhere in the local server; in the whole host only the cover host's answer to the dashboard's own origin.
    if ($remoteAll -match 'Access-Control-Allow-') { $build += 'Fernanzeige: CORS-Header (Access-Control-Allow-) im lokalen Server' }
    # Whole lines (anchored at the line start, so the search stays linear over the host's code).
    $cors = @([regex]::Matches($hostCode, '(?m)^[^\r\n]*Access-Control-Allow-[^\r\n]*') | ForEach-Object { $_.Value })
    if (@($cors | Where-Object { $_ -notmatch 'Access-Control-Allow-Origin: \{Origin\}\\n' }).Count -or ($cors.Count -and (ReadFile 'src/EmberDeck/Services/CoverStore.cs') -notmatch 'private const string Origin = "https://emberdeck\.local";')) { $build += 'CORS-Header im Host außerhalb des Cover-Hosts für die eigene Oberfläche' }
    # The panel's command path stays the panel's: exactly one call of the dispatcher, in the WebView2 message handler after
    # the origin check; the remote path never uses it and never trusts the dashboard's origin (SR-18).
    $receives = [regex]::Matches($hostCode, '_bridge\.ReceiveAsync\(').Count
    $onMessage = [regex]::Match((ReadFile 'src/EmberDeck/MainWindow.Bridge.cs'), '(?s)void OnMessage\(object\? sender, CoreWebView2WebMessageReceivedEventArgs e\)\r?\n    \{(.*?)\r?\n    \}').Groups[1].Value
    if ($receives -ne 1 -or $onMessage -notmatch '(?s)if \(!UiSecurity\.IsTrustedSource\(e\.Source\)\) return;\s*await _bridge\.ReceiveAsync\(e\.Source, e\.WebMessageAsJson\);') { $build += '_bridge.ReceiveAsync nicht genau einmal in OnMessage nach der Herkunftsprüfung' }
    $remotePath = $remoteCode + "`n" + (CodeOnly ((Get-ChildItem src/EmberDeck -Filter 'MainWindow.Remote*.cs' | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"))
    if ($remotePath -match '_bridge\b|BridgeDispatcher|DashboardOrigin|IsTrustedSource|IsDashboardReferrer|IsAllowedNavigation') { $build += 'Fernanzeige nutzt den Befehlsweg oder die Herkunft der Oberfläche' }
    # emberdeck.local in the server's code only as the picture domain suffix and the host the scrubber rewrites, never as
    # an origin it trusts or serves.
    $local = @([regex]::Matches($remoteCode, '(?m)^[^\r\n]*emberdeck\.local[^\r\n]*') | ForEach-Object { $_.Value })
    if (@($local | Where-Object { (($_ -replace '"\.emberdeck\.local"', '') -replace '== "emberdeck\.local"', '') -match 'emberdeck\.local' }).Count) { $build += 'Fernanzeige: emberdeck.local in Services/Remote außerhalb der Bilddomäne' }
    # System programs by full path: netsh only as %SystemRoot%\System32\netsh.exe, adb only through AdbLocator.Start.
    foreach ($m in [regex]::Matches($hostCode, '(?m)^[^\r\n]*"netsh(\.exe)?"[^\r\n]*')) {
        if ($m.Value -notmatch 'Path\.Combine\(Environment\.(SystemDirectory|GetFolderPath\(Environment\.SpecialFolder\.Windows\), "System32"), "netsh\.exe"\)') { $build += 'netsh nicht über %SystemRoot%\System32\netsh.exe'; break }
    }
    $firewall = $remoteText['FirewallRule.cs']
    if (-not $firewall -or $firewall -notmatch 'Netsh \{ get; \} = Path\.Combine\(Environment\.GetFolderPath\(Environment\.SpecialFolder\.Windows\), "System32", "netsh\.exe"\);' -or $firewall -match 'new ProcessStartInfo\((?!Netsh,)') { $build += 'Firewall-Regel startet netsh nicht über den vollen Pfad' }
    $adb = $remoteText['AdbLocator.cs']
    if (-not $adb -or $adb -match 'new ProcessStartInfo\((?!tool\.ExePath\))' -or $adb -notmatch 'new ProcessStartInfo\(tool\.ExePath\)') { $build += 'adb wird nicht über AdbLocator mit vollem Pfad gestartet' }
    $starters = @($remoteFiles | Where-Object { $_.Name -notin 'FirewallRule.cs', 'AdbLocator.cs' -and (CodeOnly $remoteText[$_.Name]) -match 'Process\.Start\(|new ProcessStartInfo\b|new Process\(' } | ForEach-Object Name)
    if ($starters.Count) { $build += "Fernanzeige startet Programme außerhalb von FirewallRule/AdbLocator: $($starters -join ', ')" }
    # The phone page's answers: header CSP without frames, scripts only from itself; every answer of the server carries it.
    $headers = [regex]::Match($remoteText['RemoteSecurity.cs'], '(?s)\["Content-Security-Policy"\] = (.*?)",\r?\n').Groups[1].Value -replace '"\s*\+\s*\$?"', ''
    $directives = @{}; foreach ($d in ($headers.Trim('"', '$', ' ') -split ';')) { $parts = @($d.Trim() -split '\s+' | Where-Object { $_ }); if ($parts.Count) { $directives[$parts[0]] = @($parts | Select-Object -Skip 1) } }
    if ("$($directives['frame-ancestors'])" -cne "'none'" -or "$($directives['script-src'])" -cne "'self'" -or "$($directives['default-src'])" -cne "'none'" -or "$($directives['object-src'])" -cne "'none'" -or $headers -match 'unsafe-eval' -or $remoteText['RemoteSecurity.cs'] -notmatch '\["X-Frame-Options"\] = "DENY"') { $build += "Fernanzeige: Header-CSP ohne frame-ancestors 'none' / script-src 'self'" }
    if ((CodeOnly (($remoteFiles | Where-Object Name -like 'RemoteServer*.cs' | ForEach-Object { $remoteText[$_.Name] }) -join "`n")) -notmatch 'RemoteSecurity\.Headers\(') { $build += 'Fernanzeige: Antworten ohne Sicherheits-Header (RemoteSecurity.Headers)' }
    $remoteCsp = [regex]::Match((ReadFile 'src/ui/remote.html'), 'http-equiv="Content-Security-Policy" content="([^"]+)"').Groups[1].Value
    $remoteScripts = [regex]::Match($remoteCsp, "script-src ([^;]*)").Groups[1].Value.Trim()
    if ($remoteScripts -cne "'self'" -or $remoteCsp -notmatch "object-src 'none'" -or $remoteCsp -notmatch "frame-src 'none'") { $build += "remote.html ohne script-src 'self' (allein), object-src/frame-src 'none'" }
    # Debug-only test switches never reach a release build: outside "#if DEBUG … #else/#endif" no host code names them.
    $releaseCode = [regex]::Replace($hostCode, '(?s)#if DEBUG\b.*?(?=#else\b|#endif\b)', '')
    if ($releaseCode -match '"--remote-loopback-test') { $build += 'Testschalter der Fernanzeige (--remote-loopback-test) außerhalb von #if DEBUG' }
    $build
} finally { Pop-Location }

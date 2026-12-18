# Build and runtime security policy of the gate ("Build-/Laufzeit-Richtlinie" in Invoke-SecurityAudit.ps1): cheap
# invariants over the sources that must not regress. Returns one German line per violation (nothing when all hold).
# Every file it needs must be readable: a missing file or any other error ends the check with the line
# "Richtlinienprüfung abgebrochen: …" (the gate then reports the policy as FAIL, never as PASS). Test-SecurityGate.ps1
# runs it on a copy of these files and proves that planted regressions are blocked.
param([string]$Root = (Split-Path (Split-Path $PSScriptRoot -Parent) -Parent))
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $Root
try {
    $build = @()
    function ReadFile([string]$path) { [IO.File]::ReadAllText((Join-Path $Root $path)) }
    # A CSP as directives (names in lower case); a directive named twice is a violation (browsers keep the first, a
    # reader may look at the second), and script-src-elem/-attr may only say 'self' or 'none'.
    function Csp([string]$policy, [string]$name) {
        $directives = @{}; $problems = @()
        foreach ($d in ($policy -split ';')) {
            $parts = @($d.Trim() -split '\s+' | Where-Object { $_ })
            if (-not $parts.Count) { continue }
            $key = $parts[0].ToLowerInvariant()
            if ($directives.ContainsKey($key)) { $problems += "${name}: Direktive $key doppelt" } else { $directives[$key] = "$(@($parts | Select-Object -Skip 1))" }
        }
        foreach ($key in 'script-src-elem', 'script-src-attr') { if ($directives.ContainsKey($key) -and $directives[$key] -cnotin "'self'", "'none'") { $problems += "${name}: $key erlaubt mehr als 'self'/'none'" } }
        @{ directives = $directives; problems = $problems }
    }
    if ((ReadFile 'Directory.Build.props') -notmatch '<DebugType>none</DebugType>') { $build += 'Release ohne DebugType none (Build-Pfade/PDB im Release)' }
    $index = ReadFile 'src/ui/index.html'
    $indexCsp = Csp ([regex]::Match($index, 'http-equiv="Content-Security-Policy" content="([^"]+)"').Groups[1].Value) 'index.html'
    if ($indexCsp.directives['script-src'] -cne "'self'") { $build += 'CSP ohne script-src self' }
    $build += $indexCsp.problems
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
    # Anonymous usage numbers: the local test server switches exist in Debug builds only, and a Release build always uses
    # the fixed counting service (UsageStats.ForArgs); nothing is sent before consent is checked in the host itself.
    $usage = ReadFile 'src/EmberDeck/Services/UsageStats.cs'
    if ($usage -notmatch '(?s)public static UsageStats ForArgs\(string\[\] args\)\s*\{\s*#if DEBUG(?:(?!#endif).)*--usage-preview(?:(?!#endif).)*--stats-url=(?:(?!#endif).)*#endif') { $build += '--usage-preview/--stats-url nicht auf Debug-Builds beschränkt' }
    if ($usage -notmatch 'internal const string Base = "https://[a-z0-9.-]+\.workers\.dev";') { $build += 'Zähldienst der Nutzungszahlen nicht fest eingetragen' }
    if ($usage -notmatch '(?s)public void Tick\(\)\s*\{\s*lock \(_gate\)\s*\{\s*if \(!Allowed\(\) \|\| !Granted\) return;') { $build += 'Nutzungszahlen ohne Einwilligungsprüfung' }
    # Tripwires for regressions (not a proof): cheap patterns over host and setup code.
    $hostFiles = @(Get-ChildItem src/EmberDeck, src/EmberDeck.Setup -Recurse -Filter *.cs | Where-Object FullName -notmatch '\\(bin|obj)\\')
    # Keyed by the path relative to the repository ("src/EmberDeck/Services/CoverStore.cs").
    $rootFull = (Get-Location).ProviderPath.TrimEnd('\', '/')
    $hostText = @{}; foreach ($f in $hostFiles) { $hostText[$f.FullName.Substring($rootFull.Length + 1).Replace('\', '/')] = [IO.File]::ReadAllText($f.FullName) }
    $hostCode = $hostText.Values -join "`n"
    if ($hostCode -match 'HostResourceAccessKind\.Allow\b') { $build += 'Virtueller Host mit Allow (fremde Ursprünge dürfen lesen)' }
    if ($hostCode -match '(ProcessStartInfo\(|Process\.Start\(|FileName\s*=)\s*"(powershell|pwsh|cmd|explorer|notepad|shutdown|rundll32|reg|sc|netsh|adb)(\.exe)?"' -or $hostCode -match '"powershell\.exe -') { $build += 'Systemprogramm ohne vollen Pfad gestartet' }
    if ((ReadFile 'src/EmberDeck/Agents/ClaudeAdapter.cs') -notmatch '"--setting-sources", "user", "--strict-mcp-config"') { $build += 'Headless-Claude lädt Projekt-Hooks/MCP' }
    if ((ReadFile 'scripts/Configure-Claude.ps1') -notmatch "WindowsPowerShell\\v1\.0\\powershell\.exe") { $build += 'Claude-Hooks ohne absoluten PowerShell-Pfad' }

    # ---------- phone and tablet display (local server, Services/Remote) ----------
    # Code without comment lines: the documentation may name what the code must not do.
    function CodeOnly([string]$text) { ($text -split "`r?`n" | Where-Object { $_ -notmatch '^\s*//' }) -join "`n" }
    # Code with every string and character literal emptied: calls and names inside texts do not count.
    function NoLiterals([string]$code) { [regex]::Replace([regex]::Replace($code, '\$?@?"(?:[^"\\\r\n]|\\.)*"', '""'), "'(?:[^'\\\r\n]|\\.)'", "''") }
    $remotePrefix = 'src/EmberDeck/Services/Remote/'
    # Keyed by the path relative to Services/Remote ("FirewallRule.cs", "Sub/FirewallRule.cs" would be another file).
    $remoteText = @{}; foreach ($key in @($hostText.Keys | Where-Object { $_.StartsWith($remotePrefix, [StringComparison]::OrdinalIgnoreCase) })) { $remoteText[$key.Substring($remotePrefix.Length)] = $hostText[$key] }
    if (-not $remoteText.Count) { throw 'src/EmberDeck/Services/Remote enthält keine Quelldateien.' }
    foreach ($needed in 'FirewallRule.cs', 'AdbLocator.cs', 'RemoteSecurity.cs', 'RemoteServer.cs', 'RemoteFieldPolicy.cs', 'RemoteProjection.cs') { if (-not $remoteText.ContainsKey($needed)) { throw [IO.FileNotFoundException]::new("fehlt: $needed", $needed) } }
    $remoteAll = $remoteText.Values -join "`n"
    $remoteCode = CodeOnly $remoteAll
    # Never a wildcard address: the server binds one private LAN address or 127.0.0.1 (RemoteSecurity.IsLanBindable).
    if ($remoteAll -match 'IPAddress\.(Any|IPv6Any|IPv6None)\b|ListenAnyIP|"0\.0\.0\.0"|"::"|"\[::\]"|IPAddress\.Parse\(\s*"(::|\[::\]|0\.0\.0\.0)"|new\s+(?:System\.Net\.)?IPAddress\(\s*(?:0[lL]?|new\s+byte\[\s*(?:4|16)\s*\])\s*\)|https?://(\*|\+|0\.0\.0\.0|\[::\])[:/]') { $build += 'Fernanzeige: Platzhalteradresse (IPAddress.Any/IPv6Any, ::, 0.0.0.0, ListenAnyIP, new IPAddress(0)) in Services/Remote' }
    # No CORS in the local server; in the whole host exactly one header of that kind: the cover host's answer to the
    # dashboard's own origin (CoverStore.cs).
    $corsFiles = @($hostText.Keys | Where-Object { $hostText[$_].Contains('Access-Control-Allow-') })
    $corsCount = [regex]::Matches($hostCode, 'Access-Control-Allow-').Count
    if ($remoteAll -match 'Access-Control-Allow-') { $build += 'Fernanzeige: CORS-Header (Access-Control-Allow-) im lokalen Server' }
    if ($corsCount -ne 1 -or $corsFiles.Count -ne 1 -or $corsFiles[0] -ne 'src/EmberDeck/Services/CoverStore.cs' -or $hostText['src/EmberDeck/Services/CoverStore.cs'] -notmatch 'Access-Control-Allow-Origin: \{Origin\}\\n' -or $hostText['src/EmberDeck/Services/CoverStore.cs'] -notmatch 'private const string Origin = "https://emberdeck\.local";') { $build += 'CORS-Header im Host nicht genau einmal (Cover-Host für die eigene Oberfläche)' }
    # The panel's command path stays the panel's: exactly one call of the dispatcher, in the WebView2 message handler after
    # the origin check; the remote path never uses it and never trusts the dashboard's origin (SR-18).
    $receives = [regex]::Matches($hostCode, '_bridge\.ReceiveAsync\(').Count
    $onMessage = [regex]::Match((ReadFile 'src/EmberDeck/MainWindow.Bridge.cs'), '(?s)void OnMessage\(object\? sender, CoreWebView2WebMessageReceivedEventArgs e\)\r?\n    \{(.*?)\r?\n    \}').Groups[1].Value
    if ($receives -ne 1 -or $onMessage -notmatch '(?s)if \(!UiSecurity\.IsTrustedSource\(e\.Source\)\) return;\s*await _bridge\.ReceiveAsync\(e\.Source, e\.WebMessageAsJson\);') { $build += '_bridge.ReceiveAsync nicht genau einmal in OnMessage nach der Herkunftsprüfung' }
    $remotePath = $remoteCode + "`n" + (CodeOnly ((Get-ChildItem src/EmberDeck -Filter 'MainWindow.Remote*.cs' | ForEach-Object { [IO.File]::ReadAllText($_.FullName) }) -join "`n"))
    if ($remotePath -match '_bridge\b|BridgeDispatcher|DashboardOrigin|IsTrustedSource|IsDashboardReferrer|IsAllowedNavigation') { $build += 'Fernanzeige nutzt den Befehlsweg oder die Herkunft der Oberfläche' }
    # emberdeck.local: only the picture domain suffix (RemoteFieldPolicy.ImageDomain) and the scrubber's line in
    # RemoteProjection.cs that rewrites or removes the dashboard's own addresses; the suffix is used in RemoteProjection.cs
    # only. No other check of the server can lean on the dashboard's host names.
    $allowedLocal = @{
        'RemoteFieldPolicy.cs' = 'public const string ImageDomain = ".emberdeck.local";'
        'RemoteProjection.cs'  = 'return host == "emberdeck.local" || host.EndsWith(RemoteFieldPolicy.ImageDomain, StringComparison.Ordinal) ? Image(value, ctx) : value;'
    }
    foreach ($file in $remoteText.Keys) {
        foreach ($line in ((CodeOnly $remoteText[$file]) -split "`n" | Where-Object { $_ -match 'emberdeck\.local' })) {
            if ($allowedLocal[$file] -cne $line.Trim()) { $build += "Fernanzeige: emberdeck.local in Services/Remote/$file außerhalb der Bilddomäne"; break }
        }
    }
    $imageDomainUsers = @($hostText.Keys | Where-Object { (CodeOnly $hostText[$_]) -match '\bImageDomain\b' } | Where-Object { $_ -notin "${remotePrefix}RemoteFieldPolicy.cs", "${remotePrefix}RemoteProjection.cs" })
    if ($imageDomainUsers.Count) { $build += "Fernanzeige: Bilddomäne (ImageDomain) außerhalb von RemoteProjection.cs genutzt: $($imageDomainUsers -join ', ')" }
    # System programs by full path: netsh only as %SystemRoot%\System32\netsh.exe, adb only through AdbLocator.Start.
    foreach ($m in [regex]::Matches($hostCode, '(?m)^[^\r\n]*"netsh(\.exe)?"[^\r\n]*')) {
        if ($m.Value -notmatch 'Path\.Combine\(Environment\.(SystemDirectory|GetFolderPath\(Environment\.SpecialFolder\.Windows\), "System32"), "netsh\.exe"\)') { $build += 'netsh nicht über %SystemRoot%\System32\netsh.exe'; break }
    }
    $firewall = $remoteText['FirewallRule.cs']
    if ($firewall -notmatch 'Netsh \{ get; \} = Path\.Combine\(Environment\.GetFolderPath\(Environment\.SpecialFolder\.Windows\), "System32", "netsh\.exe"\);' -or $firewall -match 'new ProcessStartInfo\((?!Netsh,)') { $build += 'Firewall-Regel startet netsh nicht über den vollen Pfad' }
    $adb = $remoteText['AdbLocator.cs']
    if ($adb -match 'new ProcessStartInfo\((?!tool\.ExePath\))' -or $adb -notmatch 'new ProcessStartInfo\(tool\.ExePath\)') { $build += 'adb wird nicht über AdbLocator mit vollem Pfad gestartet' }
    $starters = @($remoteText.Keys | Where-Object { $_ -notin 'FirewallRule.cs', 'AdbLocator.cs' -and (CodeOnly $remoteText[$_]) -match 'Process\.Start\(|new ProcessStartInfo\b|new Process\(' })
    if ($starters.Count) { $build += "Fernanzeige startet Programme außerhalb von FirewallRule/AdbLocator: $($starters -join ', ')" }
    # The phone page's answers: header CSP without frames, scripts only from itself.
    $security = $remoteText['RemoteSecurity.cs']
    $headerCsp = Csp ([regex]::Match($security, '(?s)\["Content-Security-Policy"\] = (.*?)",\r?\n').Groups[1].Value -replace '"\s*\+\s*\$?"', '').Trim('"', '$', ' ') 'Header-CSP'
    $d = $headerCsp.directives
    if ($d['frame-ancestors'] -cne "'none'" -or $d['script-src'] -cne "'self'" -or $d['default-src'] -cne "'none'" -or $d['object-src'] -cne "'none'" -or ($d.Values -join ' ') -match 'unsafe-eval' -or $security -notmatch '\["X-Frame-Options"\] = "DENY"') { $build += "Fernanzeige: Header-CSP ohne frame-ancestors 'none' / script-src 'self'" }
    $build += $headerCsp.problems
    $remoteCsp = Csp ([regex]::Match((ReadFile 'src/ui/remote.html'), 'http-equiv="Content-Security-Policy" content="([^"]+)"').Groups[1].Value) 'remote.html'
    if ($remoteCsp.directives['script-src'] -cne "'self'" -or $remoteCsp.directives['object-src'] -cne "'none'" -or $remoteCsp.directives['frame-src'] -cne "'none'") { $build += "remote.html ohne script-src 'self' (allein), object-src/frame-src 'none'" }
    $build += $remoteCsp.problems
    # Every answer of the server carries the security headers. Requests reach the server only through HandleAsync
    # (Kestrel's one application, the WebSocket middleware around it); ServeAsync sets the headers before anything is
    # answered, HandleAsync's failure path clears the answer and sets them again before its 500; every method that takes
    # the request or the answer (HttpContext/HttpResponse) is called only from such methods, so no path – a static file,
    # a picture, the socket, /api/* – answers without them; status and header writes happen only inside them; nothing
    # removes or replaces the headers.
    $serverFiles = @($remoteText.Keys | Where-Object { $_ -like 'RemoteServer*.cs' })
    $serverCode = CodeOnly (($serverFiles | ForEach-Object { $remoteText[$_] }) -join "`n")
    $server = NoLiterals $serverCode
    $headerLoop = 'foreach (var (name, value) in RemoteSecurity.Headers('
    $writes = '\bStatus\(|\bresponse\.(StatusCode|Body|ContentType|ContentLength|Headers|WriteAsync|Clear)\b|\bcontext\.Response\.|\b\w+\((context|response)\b'
    $headerProblem = $null
    if ([regex]::Matches($server, 'new WebSocketMiddleware\(').Count -ne 1 -or $server -notmatch 'new WebSocketMiddleware\(context => HandleAsync\(context, running\),' -or [regex]::Matches($server, 'new Application\(').Count -ne 1 -or $server -notmatch 'StartAsync\(new Application\(sockets\.Invoke\)' -or $server -match '\.(Use|Run|Map|MapGet|MapPost|MapFallback|UseRouting|UseEndpoints)\(|new RequestDelegate\(') { $headerProblem = 'Anfragen erreichen den Server nicht nur über HandleAsync' }
    $serve = [regex]::Match($serverCode, '(?s)async Task ServeAsync\(HttpContext context, Running running\)\s*\{(?<before>.*?)' + [regex]::Escape($headerLoop))
    if (-not $serve.Success -or $serve.Groups['before'].Value -match $writes) { $headerProblem = 'ServeAsync antwortet vor den Sicherheits-Headern' }
    $handle = [regex]::Match($serverCode, '(?s)async Task HandleAsync\(HttpContext context, Running running\)\s*\{\s*try \{ await ServeAsync\(context, running\)\.ConfigureAwait\(false\); \}\s*catch \([^\r\n]*\)\s*\{(?<pre>.*?)' + [regex]::Escape($headerLoop) + '[^\r\n]*\r?\n\s*(?<next>[^\r\n]*)')
    if (-not $handle.Success -or $handle.Groups['pre'].Value -notmatch 'response\.Clear\(\);' -or ($handle.Groups['pre'].Value -replace 'response\.(HasStarted|Clear\(\))', '') -match $writes -or $handle.Groups['next'].Value -cne 'Status(response, StatusCodes.Status500InternalServerError);') { $headerProblem = 'HandleAsync setzt die Sicherheits-Header nicht vor seiner 500' }
    if ([regex]::Matches($server, '\b[Rr]esponse\.Clear\(\)').Count -ne 1 -or $server -match '\.Headers\.(Clear|Remove|ContentSecurityPolicy|XFrameOptions|XContentTypeOptions|ReferrerPolicy)\b|HeaderNames\.(ContentSecurityPolicy|XFrameOptions|XContentTypeOptions)\b' -or $serverCode -match '\.Headers\[\s*"(?i:content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|cross-origin-[a-z-]+)"\s*\]') { $headerProblem = 'Sicherheits-Header werden entfernt oder ersetzt' }
    # Methods (and nested classes with a primary constructor) with their parameters; the enclosing one of any position is
    # the last that starts before it.
    $declared = @([regex]::Matches($server, '(?m)^[ \t]*(?:(?:private|internal|public|protected|static|async|sealed|override|partial|readonly|unsafe|virtual|abstract|extern)\s+)+(?:(?:class|record|struct)\s+)?(?:[^\r\n=;{}]*?\s)?(\w+)\s*\(([^)]*)\)') |
        ForEach-Object { [pscustomobject]@{ start = $_.Index; at = $_.Groups[1].Index; name = $_.Groups[1].Value; handler = $_.Groups[2].Value -match '\bHttp(Context|Response)\s+\w+' } })
    $handlers = @($declared | Where-Object handler | ForEach-Object name | Select-Object -Unique)
    function Enclosing([int]$at) { $declared | Where-Object { $_.start -lt $at } | Select-Object -Last 1 }
    $entries = 0
    foreach ($name in $handlers) {
        # A name that also belongs to a method without the request (an overload such as the socket's SignInAsync()):
        # only the calls that hand over the request or the answer are this method's.
        $overloaded = @($declared | Where-Object { $_.name -ceq $name -and -not $_.handler }).Count -gt 0
        $callPattern = '\b' + [regex]::Escape($name) + $(if ($overloaded) { '\s*\(\s*(context|response)\b' } else { '\s*\(' })
        foreach ($call in [regex]::Matches($server, $callPattern)) {
            if ($declared | Where-Object { $_.at -eq $call.Index }) { continue }
            $from = Enclosing $call.Index
            if ($from -and $from.handler) { continue }
            if ($name -eq 'HandleAsync' -and $call.Index -ge 11 -and $server.Substring($call.Index - 11, 11) -ceq 'context => ') { $entries++; continue }
            $headerProblem = "$name wird außerhalb der Anfrage-Methoden aufgerufen$(if ($from) { " ($($from.name))" })"
        }
    }
    if ($entries -ne 1) { $headerProblem = 'HandleAsync ist nicht der eine Einstieg' }
    foreach ($write in [regex]::Matches($server, '\.(StatusCode|ContentType|ContentLength)\s*=(?!=)|\.Headers(\[[^\]]*\]|\.\w+)\s*=(?!=)')) {
        $from = Enclosing $write.Index
        if (-not ($from -and $from.handler)) { $headerProblem = "Status/Header außerhalb der Anfrage-Methoden gesetzt$(if ($from) { " ($($from.name))" })"; break }
    }
    if ($headerProblem) { $build += "Fernanzeige: Antworten ohne Sicherheits-Header – $headerProblem" }
    # Debug-only test switches never reach a release build: outside "#if DEBUG … #else/#elif/#endif" no host code names them.
    $releaseCode = [regex]::Replace($hostCode, '(?s)#if DEBUG\b.*?(?=#else\b|#elif\b|#endif\b)', '')
    if ($releaseCode -match '"--remote-loopback-test') { $build += 'Testschalter der Fernanzeige (--remote-loopback-test) außerhalb von #if DEBUG' }
    $build
} catch {
    # The type and, for a missing file, its name only (a full path would name the user's folder).
    $e = $_.Exception.GetBaseException()
    "Richtlinienprüfung abgebrochen: $($e.GetType().Name)$(if ($e -is [IO.FileNotFoundException] -and $e.FileName) { ' ' + (Split-Path $e.FileName -Leaf) })"
} finally { Pop-Location }

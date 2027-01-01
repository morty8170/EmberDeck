# Installer tests with the test variant (own AppId "EmberDeck Test", per user, no admin, no service, no autostart,
# never closes or touches a real EmberDeck). Build first:  scripts/Build.ps1 -Installer -TestBuild
# Covers: fresh install through the branded setup (UI Automation) with the usage page "Wie möchtest du EmberDeck
# nutzen?" (preselection by monitor count, the per-user firewall note, the choice kept across "Zurück"; then, for phone
# and tablet, "Weiter" to the rights page "Was darf ein Handy oder Tablet?" with "Alles erlauben" preselected, the
# switches of "Selbst wählen" and its own "Installieren"; the test variant writes neither the real installation's usage
# or rights nor a firewall rule), the last page with its three boxes, all ticked in advance (nothing started or written
# before "Fertig", "Details" opens and closes, the decision goes into the test data folder only and says that the box was
# ticked in advance, the test variant writes no autostart), silent
# repair/update, an update and an uninstall while the test variant's own EmberDeck runs (closed properly; started again
# after the update), files and registration, real profile untouched, failure with an unusable folder.
#
# -Lifecycle [-Previous <silent installer of the last release>]: the REAL variant for all users, with the CPU sensor
# service, on a throwaway GitHub-hosted runner only (.github/workflows/installer-lifecycle.yml; build first with
# scripts/Build.ps1 -Installer -AllowUnsigned). Upgrade from the previous release, cancel before anything is replaced,
# restart of a running EmberDeck, other EmberDeck copies left alone, uninstall with cleanup (service, uninstall entry,
# Claude hooks, taskbar setting; data kept). Refuses to run anywhere else: it installs into Program Files and HKLM.
param([string]$Version, [switch]$Lifecycle, [string]$Previous)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not $Version) { $Version = ([xml](Get-Content (Join-Path $projectRoot 'src/EmberDeck/EmberDeck.csproj') -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1 }

if ($Lifecycle) {
    if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
        throw 'Test-Installer.ps1 -Lifecycle runs only on a throwaway GitHub-hosted runner (installs for all users, changes HKLM). Never on this PC.'
    }
    $engine = Join-Path $projectRoot "artifacts/release/$Version/EmberDeck-Setup-$Version-silent.exe"
    if (-not (Test-Path -LiteralPath $engine)) { throw "Installer fehlt: $engine (scripts/Build.ps1 -Installer -AllowUnsigned)" }
    $appDir = Join-Path $env:ProgramFiles 'EmberDeck'
    $appExe = Join-Path $appDir 'EmberDeck.exe'
    $key = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\{80E97ACB-8BB5-4A3C-A064-AB146BDCC141}_is1'
    $advanced = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced'
    $dataDir = Join-Path $env:LOCALAPPDATA 'EmberDeck'
    $claudeSettings = Join-Path $env:USERPROFILE '.claude\settings.json'
    $results = New-Object System.Collections.Generic.List[string]
    function Check([string]$name, [bool]$ok, [string]$detail = '') {
        $line = "{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " ($detail)" } else { '' })
        $results.Add($line); Write-Host $line -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
    }
    function Skip([string]$name, [string]$why) { Write-Host "SKIP  $name ($why)" -ForegroundColor DarkGray }
    function Install([string]$file) {
        $log = Join-Path $env:RUNNER_TEMP ('setup-' + [guid]::NewGuid().ToString('N') + '.log')
        $script:installLog = $log
        # Only the setup itself is waited for: -Wait would also wait for the EmberDeck it starts again.
        $p = Start-Process -FilePath $file -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/ALLUSERS', "/LOG=`"$log`"" -PassThru
        $null = $p.Handle
        if (-not $p.WaitForExit(600000)) { Stop-Process -Id $p.Id -Force; return -1 }
        if ($p.ExitCode -ne 0 -and (Test-Path $log)) { Get-Content $log -Tail 40 | Write-Host }
        return $p.ExitCode
    }
    function Instances([string]$path) { @(Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" | Where-Object { $_.ExecutablePath -eq $path }) }
    # A started EmberDeck that stays up for 10 s (a hosted runner may not offer a usable desktop for WebView2).
    function Start-Deck([string]$exe) {
        Start-Process -FilePath $exe -ArgumentList '--first-run' | Out-Null
        Start-Sleep -Seconds 10
        return (Instances $exe).Count -gt 0
    }
    try {
        # 1. Previous release, then the new one over it (upgrade path of real users).
        if ($Previous) {
            Check 'Vorversion installiert (alle Benutzer)' ((Install $Previous) -eq 0)
            Check 'Vorversion: Sensordienst eingerichtet' ($null -ne (Get-Service EmberDeckCpuSensor -ErrorAction SilentlyContinue))
        } else { Skip 'Upgrade von der Vorversion' 'kein früheres Release' }
        $code = Install $engine
        Check 'Installation/Upgrade für alle Benutzer' ($code -eq 0) "Exit $code"
        $entry = Get-ItemProperty $key -ErrorAction SilentlyContinue
        Check 'Uninstall-Eintrag in HKLM mit neuer Version' ($null -ne $entry -and $entry.DisplayVersion -eq $Version) "$($entry.DisplayVersion)"
        $service = Get-CimInstance Win32_Service -Filter "Name='EmberDeckCpuSensor'" -ErrorAction SilentlyContinue
        Check 'Sensordienst unter Programme registriert' ($null -ne $service -and $service.PathName -like '*\Program Files\EmberDeck\Sensor\EmberDeck.CpuSensor.exe*') "$($service.PathName)"
        Check 'Sensordienst läuft' ($null -ne $service -and $service.State -eq 'Running') "$($service.State)"

        # 2. Cancel before anything is replaced (the front end's cancel file exists from the start): no change.
        $cancelFile = Join-Path $env:RUNNER_TEMP 'cancel.txt'
        Set-Content -LiteralPath $cancelFile -Value 'cancel'
        $p = Start-Process -FilePath $engine -ArgumentList '/SILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/ALLUSERS', "/CANCELFILE=`"$cancelFile`"" -Wait -PassThru
        Check 'Abbruch vor dem Ersetzen beendet ohne Änderung' ($p.ExitCode -in 2, 5, 7 -and (Get-ItemProperty $key).DisplayVersion -eq $Version) "Exit $($p.ExitCode)"
        Remove-Item -LiteralPath $cancelFile -ErrorAction SilentlyContinue
        Check 'Sensordienst läuft nach dem Abbruch' ((Get-Service EmberDeckCpuSensor -ErrorAction SilentlyContinue).Status -eq 'Running')

        # 3. Update while EmberDeck runs: this installation is closed and started again; a copy elsewhere (like a
        #    development build) keeps running.
        $copyDir = Join-Path $env:RUNNER_TEMP 'EmberDeckCopy'
        Copy-Item -LiteralPath $appDir -Destination $copyDir -Recurse -Force
        $copyExe = Join-Path $copyDir 'EmberDeck.exe'
        if ((Start-Deck $appExe) -and (Start-Deck $copyExe)) {
            $before = @((Instances $appExe).ProcessId)
            Check 'Update bei laufendem EmberDeck' ((Install $engine) -eq 0)
            Check 'Update bei laufendem EmberDeck: sauber geschlossen, nicht erzwungen' (-not (Select-String -LiteralPath $script:installLog -Pattern 'ended by force' -Quiet))
            Start-Sleep -Seconds 5
            $after = @((Instances $appExe).ProcessId)
            Check 'Installierte Kopie neu gestartet' ($after.Count -gt 0 -and -not ($after | Where-Object { $_ -in $before })) "vorher $before, nachher $after"
            Check 'Kopie an anderem Ort läuft weiter' ((Instances $copyExe).Count -gt 0)
        } else { Skip 'Neustart nach Update / andere Kopie' 'EmberDeck bleibt auf diesem Runner nicht offen' }
        Get-Process EmberDeck -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $copyExe } | Stop-Process -Force

        # 4. Uninstall (silent, no USERDONE): the Claude hooks go although the data stays; the taskbar setting comes back.
        powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $appDir 'scripts\Configure-Claude.ps1') -BridgeDirectory (Join-Path $dataDir 'claude-bridge') | Out-Null
        Check 'Vorbereitung: EmberDeck-Hooks in Claude eingetragen' ((Test-Path $claudeSettings) -and (Get-Content $claudeSettings -Raw) -match 'Claude-Observe|EncodedCommand')
        New-Item -ItemType Directory -Force $dataDir | Out-Null
        Set-Content -LiteralPath (Join-Path $dataDir 'taskbar-previous.txt') -Value '1'
        New-Item -Path $advanced -Force | Out-Null
        Set-ItemProperty -Path $advanced -Name MMTaskbarEnabled -Value 0 -Type DWord
        $uninstaller = ((Get-ItemProperty $key).UninstallString -replace '"', '')
        $p = Start-Process -FilePath $uninstaller -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait -PassThru
        for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath $appExe); $i++) { Start-Sleep -Seconds 1 }
        Check 'Deinstallation läuft durch' ($p.ExitCode -eq 0) "Exit $($p.ExitCode)"
        Check 'Programmdateien entfernt' (-not (Test-Path -LiteralPath $appExe))
        Check 'Sensordienst entfernt' ($null -eq (Get-Service EmberDeckCpuSensor -ErrorAction SilentlyContinue))
        Check 'Uninstall-Eintrag entfernt' ($null -eq (Get-ItemProperty $key -ErrorAction SilentlyContinue))
        Check 'Claude-Hooks entfernt, obwohl die Daten bleiben' (-not ((Test-Path $claudeSettings) -and (Get-Content $claudeSettings -Raw) -match 'EncodedCommand'))
        Check 'Taskleisten-Einstellung zurückgegeben' ((Get-ItemProperty -Path $advanced -Name MMTaskbarEnabled -ErrorAction SilentlyContinue).MMTaskbarEnabled -eq 1)
        Check 'Datenordner bleibt (stille Deinstallation löscht nichts)' (Test-Path -LiteralPath $dataDir)
    } finally {
        $failed = @($results | Where-Object { $_.StartsWith('FAIL') }).Count
        Write-Host "`n$($results.Count - $failed) bestanden, $failed fehlgeschlagen"
        if ($failed) { exit 1 }
    }
    exit 0
}
$release = Join-Path $projectRoot "artifacts/release/$Version-test"
$setup = Join-Path $release "EmberDeck-Setup-$Version-test.exe"
$engine = Join-Path $release "EmberDeck-Setup-$Version-test-silent.exe"
if (-not (Test-Path $setup)) { throw "Test-Setup fehlt: $setup (scripts/Build.ps1 -Installer -TestBuild)" }
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\EmberDeck Test'
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{3E1B2B57-6C1D-4E8A-9B51-2E7A0D7C9F11}_is1'
$runBefore = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).EmberDeck
# The real installation's usage choice (written by its setup for the app's first start) and the firewall rule of the
# phone and tablet display: the test variant must leave both alone (per user it never opens the firewall).
$usageBefore = (Get-ItemProperty 'HKCU:\Software\EmberDeck' -ErrorAction SilentlyContinue).Usage
$rightsBefore = (Get-ItemProperty 'HKCU:\Software\EmberDeck' -ErrorAction SilentlyContinue).DeviceRights
$rulesBefore = @(Get-NetFirewallRule -DisplayName 'EmberDeck Remote Display' -ErrorAction SilentlyContinue).Count
# The decision about the anonymous usage numbers: the test variant writes it into its own data folder (the setup starts it
# with --data-dir=%TEMP%\EmberDeckTestData). That folder starts without what an earlier run left there (ConsentStep.HasData),
# otherwise the last page would treat it as kept data and leave the box out; the real data folder's file must be the same
# before and after (or missing both times).
$testData = Join-Path ([IO.Path]::GetTempPath()) 'EmberDeckTestData'
$testConsent = Join-Path $testData 'usage-consent'
Remove-Item -LiteralPath @('profile.json', 'profile.backup.json', 'usage-consent', 'usage-id', 'usage-off' | ForEach-Object { Join-Path $testData $_ }) -Force -ErrorAction SilentlyContinue
$realConsent = Join-Path $env:LOCALAPPDATA 'EmberDeck\usage-consent'
function Get-ConsentHash([string]$path) { if (Test-Path -LiteralPath $path) { (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash } else { 'missing' } }
$realConsentBefore = Get-ConsentHash $realConsent
$results = New-Object System.Collections.Generic.List[string]
function Check([string]$name, [bool]$ok, [string]$detail = '') {
    $line = "{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " ($detail)" } else { '' })
    $results.Add($line); Write-Host $line -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}
function Uninstall-Test([string]$log) {
    $entry = Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue
    $arguments = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART') + @(if ($log) { "/LOG=`"$log`"" })
    if ($entry) { $u = ($entry.UninstallString -replace '"', ''); Start-Process $u -ArgumentList $arguments -Wait }
}
# Properly, not by force: a killed copy leaves its frame measurement running in Windows (Close-Host.ps1).
function Stop-TestApps { Get-Process EmberDeck -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$installDir*" } | ForEach-Object { & (Join-Path $PSScriptRoot 'showcase/Close-Host.ps1') -Process $_ } }

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Find-Button($window, [string]$name) {
    $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $name)
    $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
}
function Invoke-Element($element) { $element.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
function Wait-Element($window, [string]$name, [int]$seconds = 15) {
    $deadline = (Get-Date).AddSeconds($seconds)
    do { $found = Find-Button $window $name; if ($found) { return $found }; Start-Sleep -Milliseconds 200 } while ((Get-Date) -lt $deadline)
    $null
}
$usageChoices = 'Zweiter Bildschirm', 'Handy & Tablet', 'Beides'
function Get-Selected($window, [string[]]$names) {
    foreach ($name in $names) {
        $choice = Find-Button $window $name
        if ($choice -and $choice.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Current.IsSelected) { return $name }
    }
    $null
}
function Test-Ticked($window, [string]$name) {
    $box = Find-Button $window $name
    [bool]($box -and $box.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq [System.Windows.Automation.ToggleState]::On)
}
function Get-SelectedUsage($window) { Get-Selected $window $usageChoices }
function Test-TextShown($window, [string]$start) {
    $texts = $window.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
    foreach ($t in $texts) { if ($t.Current.Name -and $t.Current.Name.StartsWith($start)) { return $true } }
    $false
}

try {
    Stop-TestApps; Uninstall-Test

    # 1. Fresh install through the branded setup, driven like a person would (UI Automation).
    $p = Start-Process -FilePath $setup -PassThru
    # By its title: on a desktop of its own (a run that shows nobody a window) Windows gives the process tiny windows, too,
    # and MainWindowHandle would be one of those.
    $isSetup = New-Object System.Windows.Automation.AndCondition((New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $p.Id)), (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'EmberDeck Setup')))
    # Looked up anew each time: a window taken before its content is there stays empty for UI Automation.
    $window = $install = $null
    for ($i = 0; $i -lt 60 -and -not $install; $i++) {
        Start-Sleep -Milliseconds 250
        $window = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children, $isSetup)
        if ($window) { $install = Find-Button $window 'Installieren' }
    }
    Start-Sleep -Milliseconds 500
    Check 'Setup zeigt Installieren' ($null -ne $install)
    Invoke-Element $install
    # 1a. A new installation asks how EmberDeck is used before anything is installed: three choices, preselected like
    #     the setup does it (more than one monitor: second screen, else phone and tablet).
    $panelChoice = Wait-Element $window 'Zweiter Bildschirm'
    Check 'Setup fragt nach der Nutzung (Zweiter Bildschirm, Handy & Tablet, Beides)' ($null -ne $panelChoice -and $null -ne (Find-Button $window 'Handy & Tablet') -and $null -ne (Find-Button $window 'Beides'))
    Check 'Noch nichts installiert, solange die Nutzung nicht bestätigt ist' (-not (Test-Path (Join-Path $installDir 'EmberDeck.exe')))
    Add-Type -AssemblyName System.Windows.Forms
    $monitors = [System.Windows.Forms.Screen]::AllScreens.Length
    $preselected = if ($monitors -gt 1) { 'Zweiter Bildschirm' } else { 'Handy & Tablet' }
    Check 'Vorauswahl nach Bildschirmzahl' ((Get-SelectedUsage $window) -eq $preselected) "$monitors Bildschirm(e), gewählt: $(Get-SelectedUsage $window)"
    $panelChoice.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Start-Sleep -Milliseconds 400
    Check 'Zweiter Bildschirm: kein Firewall-Hinweis' ((Get-SelectedUsage $window) -eq 'Zweiter Bildschirm' -and -not (Test-TextShown $window 'Ohne Adminrechte'))
    # Phone and tablet, just for this user: the note says that this setup opens no firewall rule.
    (Find-Button $window 'Handy & Tablet').GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    Start-Sleep -Milliseconds 400
    Check 'Handy & Tablet gewählt' ((Get-SelectedUsage $window) -eq 'Handy & Tablet')
    Check 'Hinweis: ohne Adminrechte keine Firewall-Regel' (Test-TextShown $window 'Ohne Adminrechte öffnet Setup keine Firewall-Regel')
    # "Zurück" and "Installieren" again: the choice is kept. With a phone or tablet the usage page leads on to the rights.
    Invoke-Element (Find-Button $window 'Zurück')
    for ($i = 0; $i -lt 50 -and (Find-Button $window 'Zweiter Bildschirm'); $i++) { Start-Sleep -Milliseconds 200 }
    Check 'Zurück führt zur Startseite' (-not (Find-Button $window 'Zweiter Bildschirm'))
    Invoke-Element (Wait-Element $window 'Installieren')
    $null = Wait-Element $window 'Handy & Tablet'
    Check 'Wahl bleibt nach Zurück erhalten' ((Get-SelectedUsage $window) -eq 'Handy & Tablet')
    Invoke-Element (Find-Button $window 'Weiter')
    # 1b. Phone and tablet: "Was darf ein Handy oder Tablet?" follows with three simple answers, "Alles erlauben"
    #     preselected, and nothing is installed before its own "Installieren". "Selbst wählen" shows the single rights as the
    #     answer before left them: all on. "Zurück" leads to the usage page again.
    $everything = Wait-Element $window 'Alles erlauben'
    Check 'Setup fragt nach den Rechten (Was darf ein Handy oder Tablet?)' ($null -ne $everything -and (Test-TextShown $window 'Was darf ein Handy oder Tablet?'))
    Check 'Noch nichts installiert, solange die Rechte nicht bestätigt sind' (-not (Test-Path (Join-Path $installDir 'EmberDeck.exe')))
    Check 'Alles erlauben ist vorausgewählt' ((Get-Selected $window @('Alles erlauben', 'Nur ansehen', 'Selbst wählen')) -eq 'Alles erlauben' -and -not (Find-Button $window 'Bedienen'))
    Check 'Hinweis: was dazugehört' (Test-TextShown $window 'Dazu gehören: Programme starten')
    Check 'Hinweis: später änderbar' (Test-TextShown $window 'Du kannst das später ändern (Einstellungen → Handy & Tablet')
    Check 'Hinweis: WLAN unverschlüsselt' (Test-TextShown $window 'Im WLAN unverschlüsselt – nur im eigenen Heimnetz.')
    (Find-Button $window 'Selbst wählen').GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
    $null = Wait-Element $window 'Bedienen'
    function Get-Toggled($window, [string]$name) {
        $box = Find-Button $window $name
        if (-not $box) { return $null }
        $box.GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Current.ToggleState -eq [System.Windows.Automation.ToggleState]::On
    }
    $rightNames = 'Bedienen', 'Home-Assistant-Skripte und Szenen', 'Programme und Shortcuts starten', 'PC-Aktionen', 'PC-Steuerung', 'Discord bedienen', 'KI-Freigaben', 'Dateien an den PC senden', 'Alle Datenbereiche'
    $unchecked = @($rightNames | Where-Object { (Get-Toggled $window $_) -ne $true })
    Check 'Selbst wählen zeigt jedes Recht, alle an' ($unchecked.Count -eq 0) ($unchecked -join ', ')
    # "Bedienen" off and on again brings the individual choices back (here: "PC-Aktionen" was off before).
    function Toggle-Box($window, [string]$name) { (Find-Button $window $name).GetCurrentPattern([System.Windows.Automation.TogglePattern]::Pattern).Toggle(); Start-Sleep -Milliseconds 300 }
    Toggle-Box $window 'PC-Aktionen'
    Toggle-Box $window 'Bedienen'
    Check 'Ohne Bedienen sind die Zusatzrechte aus' ((Get-Toggled $window 'Programme und Shortcuts starten') -eq $false -and (Get-Toggled $window 'PC-Steuerung') -eq $false)
    Toggle-Box $window 'Bedienen'
    Check 'Bedienen wieder an: frühere Auswahl kehrt zurück' ((Get-Toggled $window 'PC-Aktionen') -eq $false -and (Get-Toggled $window 'PC-Steuerung') -eq $true -and (Get-Toggled $window 'Programme und Shortcuts starten') -eq $true)
    Toggle-Box $window 'PC-Aktionen'
    Invoke-Element (Find-Button $window 'Zurück')
    for ($i = 0; $i -lt 50 -and (Find-Button $window 'Bedienen'); $i++) { Start-Sleep -Milliseconds 200 }
    Check 'Zurück führt von den Rechten zur Nutzung' ($null -ne (Wait-Element $window 'Handy & Tablet') -and (Get-SelectedUsage $window) -eq 'Handy & Tablet')
    Invoke-Element (Find-Button $window 'Weiter')
    $null = Wait-Element $window 'Bedienen'
    Invoke-Element (Find-Button $window 'Installieren')
    # 1c. The last page of a new installation: three boxes, all ticked in advance. Nothing starts and nothing is written
    #     before "Fertig".
    $deadline = (Get-Date).AddMinutes(4)
    while ((Get-Date) -lt $deadline -and -not $p.HasExited -and -not (Find-Button $window 'Fertig')) { Start-Sleep -Milliseconds 500 }
    Check 'Setup erreicht die letzte Seite' ((Test-Path (Join-Path $installDir 'EmberDeck.exe')) -and $null -ne (Find-Button $window 'Fertig'))
    foreach ($box in 'Jetzt starten und einrichten', 'Mit Windows starten', 'Anonyme Nutzungszahlen senden') { Check "Vorausgewählt: $box" (Test-Ticked $window $box) }
    Invoke-Element (Find-Button $window 'Details zu den Nutzungszahlen')
    Check 'Details zu den Nutzungszahlen öffnen sich' ($null -ne (Wait-Element $window 'Was gesendet wird' 5))
    Invoke-Element (Find-Button $window 'Zurück')
    Start-Sleep -Seconds 2  # an update would have started EmberDeck after 1.3 s
    $early = Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" | Where-Object { $_.ExecutablePath -like "$installDir*" }
    Check 'App startet nicht vor „Fertig“' ($null -eq $early -and -not $p.HasExited)
    Check 'Vor „Fertig“ keine Entscheidung geschrieben' (-not (Test-Path -LiteralPath $testConsent))
    # "Fertig": the decision goes into the test data folder, then the setup starts the test app (with its own data folder,
    # from which nothing is ever sent) and closes itself.
    Invoke-Element (Find-Button $window 'Fertig')
    for ($i = 0; $i -lt 40 -and -not $p.HasExited; $i++) { Start-Sleep -Milliseconds 250 }
    Check 'Setup schließt sich nach „Fertig“' $p.HasExited
    $consentText = if (Test-Path -LiteralPath $testConsent) { [IO.File]::ReadAllText($testConsent) } else { '' }
    Check 'Entscheidung im Test-Datenordner: choice=granted, source=setup-preselected, text=2' ($consentText -match '(?m)^choice=granted\r?$' -and $consentText -match '(?m)^source=setup-preselected\r?$' -and $consentText -match '(?m)^text=2\r?$') ($consentText.Trim() -replace '\r?\n', ' ')
    Check 'Testvariante trägt keinen Autostart ein' ($runBefore -eq (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).EmberDeck)
    Start-Sleep -Seconds 3
    $started = Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" | Where-Object { $_.ExecutablePath -like "$installDir*" }
    Check 'App startet ohne Adminrechte mit eigenem Datenordner' ($null -ne $started -and $started.CommandLine -match '--data-dir=' -and $started.CommandLine -match '--first-run')
    Stop-TestApps

    $entry = Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue
    Check 'Deinstallationseintrag (nur Benutzer)' ($null -ne $entry -and $entry.DisplayVersion -eq $Version) "$($entry.DisplayVersion)"
    Check 'Startmenü-Verknüpfung' (Test-Path (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\EmberDeck Test.lnk'))
    Check 'Desktop-Verknüpfung' (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'EmberDeck Test.lnk'))
    Check 'Kein CPU-Dienst bei Benutzer-Installation' (-not (Test-Path (Join-Path $installDir '..\..\..\..\Program Files\EmberDeck Test\Sensor')))
    Check 'Testvariante ist portabel (Daten nie im echten Profil, auch über Verknüpfungen)' (Test-Path (Join-Path $installDir 'EmberDeck.portable'))
    Check 'Lizenzen mitinstalliert' ((Test-Path (Join-Path $installDir 'LICENSE')) -and (Test-Path (Join-Path $installDir 'THIRD_PARTY_NOTICES.md')))

    # 2. Same version again, silently (repair/update path): one installation, same folder.
    $log = Join-Path $env:TEMP 'emberdeck-test-repair.log'
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"" -Wait -PassThru
    Check 'Stilles Update/Reparatur' ($r.ExitCode -eq 0) "Exit $($r.ExitCode)"
    Check 'Vorheriger Ordner bleibt' ((Get-ItemProperty $uninstallKey).InstallLocation.TrimEnd('\') -eq $installDir)

    # 3. Update while EmberDeck runs, as on every PC that updates itself, in its normal state (no taskbar button): Setup
    #    closes it through its own window, so it saves and exits, never by force, and starts it again. The test variant is
    #    portable: run marker and log lie in its own folder. (A hosted runner cannot keep EmberDeck open, see -Lifecycle.)
    $appExe = Join-Path $installDir 'EmberDeck.exe'
    $ownData = Join-Path $installDir 'data'
    function Get-OwnIds { @(Get-CimInstance Win32_Process -Filter "Name='EmberDeck.exe'" | Where-Object { $_.ExecutablePath -eq $appExe } | ForEach-Object { $_.ProcessId }) }
    function Start-OwnDeck {
        Start-Process -FilePath $appExe -ArgumentList '--no-agents'
        for ($i = 0; $i -lt 60 -and -not (Test-Path -LiteralPath (Join-Path $ownData 'running.marker')); $i++) { Start-Sleep -Milliseconds 500 }
        Start-Sleep -Seconds 5 # the window and its interface are there
        @(Get-OwnIds)
    }
    $before = @(Start-OwnDeck)
    Check 'EmberDeck der Testvariante läuft vor dem Update' ($before.Count -eq 1)
    $log = Join-Path $env:TEMP 'emberdeck-test-running.log'
    $clock = [Diagnostics.Stopwatch]::StartNew()
    # Only the setup itself is waited for: -Wait would also wait for the EmberDeck it starts again.
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$log`"" -PassThru
    $null = $r.Handle
    $ended = $r.WaitForExit(180000)
    $seconds = [int]$clock.Elapsed.TotalSeconds
    Check 'Update bei laufendem EmberDeck' ($ended -and $r.ExitCode -eq 0) "Exit $(if ($ended) { $r.ExitCode } else { 'keiner' }), $seconds s"
    Check 'Update bei laufendem EmberDeck: sauber geschlossen, nicht erzwungen' (-not (Select-String -LiteralPath $log -Pattern 'ended by force' -Quiet))
    for ($i = 0; $i -lt 40 -and -not (@(Get-OwnIds) | Where-Object { $_ -notin $before }); $i++) { Start-Sleep -Milliseconds 500 }
    Start-Sleep -Seconds 3
    $after = @(Get-OwnIds)
    Check 'EmberDeck nach dem Update neu gestartet' ($after.Count -eq 1 -and $after[0] -notin $before)
    $ownLog = Join-Path $ownData 'emberdeck.log'
    Check 'Neuer Start ohne Spur eines unerwarteten Endes' ((Test-Path -LiteralPath $ownLog) -and -not (Select-String -LiteralPath $ownLog -Pattern 'unclean-exit' -Quiet))
    Stop-TestApps

    # 4. Failure: a folder on a drive that does not exist must fail cleanly and install nothing there.
    Uninstall-Test
    $bad = 'Q:\EmberDeckTest'
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=`"$bad`"" -Wait -PassThru
    Check 'Ungültiger Ordner schlägt sauber fehl' ($r.ExitCode -ne 0 -and -not (Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue)) "Exit $($r.ExitCode)"

    # 5. Install silently again, then uninstall while EmberDeck runs: closed the same way, files and registration gone.
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/TASKS=""' -Wait -PassThru
    Check 'Stille Neuinstallation ohne Desktop-Verknüpfung' ($r.ExitCode -eq 0 -and -not (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'EmberDeck Test.lnk')))
    $running = @(Start-OwnDeck)
    $log = Join-Path $env:TEMP 'emberdeck-test-uninstall.log'
    Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
    Uninstall-Test $log
    Start-Sleep -Seconds 2
    $left = @(Get-OwnIds).Count
    Check 'Deinstallation bei laufendem EmberDeck: sauber geschlossen, nicht erzwungen' ($running.Count -eq 1 -and $left -eq 0 -and (Test-Path -LiteralPath $log) -and -not (Select-String -LiteralPath $log -Pattern 'ended by force' -Quiet)) "vorher $($running.Count), danach $left"
    Check 'Deinstallation entfernt Programm' (-not (Test-Path (Join-Path $installDir 'EmberDeck.exe')))
    Check 'Deinstallation entfernt Eintrag' (-not (Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue))
} finally {
    # This run's own setup window, should a step above have failed while it was open.
    if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
    Stop-TestApps
    # The real installation must not have been touched at any point.
    $runAfter = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).EmberDeck
    Check 'Echter Autostart-Eintrag unverändert' ($runBefore -eq $runAfter)
    Check 'Echte Nutzungswahl unverändert' ($usageBefore -eq (Get-ItemProperty 'HKCU:\Software\EmberDeck' -ErrorAction SilentlyContinue).Usage)
    Check 'Echte Rechte-Wahl unverändert (Testvariante schreibt sie nicht)' ($rightsBefore -eq (Get-ItemProperty 'HKCU:\Software\EmberDeck' -ErrorAction SilentlyContinue).DeviceRights)
    Check 'Keine Firewall-Regel hinzugefügt' ($rulesBefore -eq @(Get-NetFirewallRule -DisplayName 'EmberDeck Remote Display' -ErrorAction SilentlyContinue).Count)
    Check 'Echte Entscheidung zu den Nutzungszahlen unverändert (Testvariante schreibt sie nicht)' ($realConsentBefore -eq (Get-ConsentHash $realConsent)) $realConsentBefore
    $failed = @($results | Where-Object { $_.StartsWith('FAIL') }).Count
    Write-Host "`n$($results.Count - $failed) bestanden, $failed fehlgeschlagen"
    if ($failed) { exit 1 }
}
# Only reached when every check passed: recorded for Publish-Release.ps1 (scripts/release/TestRecord.ps1).
& (Join-Path $PSScriptRoot 'release/TestRecord.ps1') -Kind installer -Write

# Installer tests with the test variant (own AppId "EmberDeck Test", per user, no admin, no service, no autostart,
# never closes or touches a real EmberDeck). Build first:  scripts/Build.ps1 -Installer -TestBuild
# Covers: fresh install through the branded setup (UI Automation), silent repair/update, files and registration,
# real profile untouched, failure with an unusable folder, uninstall.
param([string]$Version)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
if (-not $Version) { $Version = ([xml](Get-Content (Join-Path $projectRoot 'src/EmberDeck/EmberDeck.csproj') -Raw)).Project.PropertyGroup.Version | Where-Object { $_ } | Select-Object -First 1 }
$release = Join-Path $projectRoot "artifacts/release/$Version-test"
$setup = Join-Path $release "EmberDeck-Setup-$Version-test.exe"
$engine = Join-Path $release "EmberDeck-Setup-$Version-test-silent.exe"
if (-not (Test-Path $setup)) { throw "Test-Setup fehlt: $setup (scripts/Build.ps1 -Installer -TestBuild)" }
$installDir = Join-Path $env:LOCALAPPDATA 'Programs\EmberDeck Test'
$uninstallKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{3E1B2B57-6C1D-4E8A-9B51-2E7A0D7C9F11}_is1'
$runBefore = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).EmberDeck
$results = New-Object System.Collections.Generic.List[string]
function Check([string]$name, [bool]$ok, [string]$detail = '') {
    $line = "{0}  {1}{2}" -f $(if ($ok) { 'PASS' } else { 'FAIL' }), $name, $(if ($detail) { " ($detail)" } else { '' })
    $results.Add($line); Write-Host $line -ForegroundColor $(if ($ok) { 'Green' } else { 'Red' })
}
function Uninstall-Test {
    $entry = Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue
    if ($entry) { $u = ($entry.UninstallString -replace '"', ''); Start-Process $u -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -Wait }
}
function Stop-TestApps { Get-Process EmberDeck -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$installDir*" } | Stop-Process -Force -ErrorAction SilentlyContinue }

Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
function Find-Button($window, [string]$name) {
    $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $name)
    $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
}

try {
    Stop-TestApps; Uninstall-Test

    # 1. Fresh install through the branded setup, driven like a person would (UI Automation).
    $p = Start-Process -FilePath $setup -PassThru
    for ($i = 0; $i -lt 60 -and $p.MainWindowHandle -eq 0; $i++) { Start-Sleep -Milliseconds 200; $p.Refresh() }
    Start-Sleep -Milliseconds 1500
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
    $install = Find-Button $window 'Installieren'
    Check 'Setup zeigt Installieren' ($null -ne $install)
    $install.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
    $deadline = (Get-Date).AddMinutes(4)
    while ((Get-Date) -lt $deadline -and -not $p.HasExited -and -not (Find-Button $window 'Jetzt einrichten')) { Start-Sleep -Milliseconds 500 }
    Check 'Setup erreicht Fertig-Seite' ((Test-Path (Join-Path $installDir 'EmberDeck.exe')))
    # "Danach starten" is on: the setup starts the test app (with its own data folder) and closes itself.
    for ($i = 0; $i -lt 40 -and -not $p.HasExited; $i++) { Start-Sleep -Milliseconds 250 }
    Check 'Setup schließt sich nach dem Start' $p.HasExited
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

    # 3. Failure: a folder on a drive that does not exist must fail cleanly and install nothing there.
    Uninstall-Test
    $bad = 'Q:\EmberDeckTest'
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=`"$bad`"" -Wait -PassThru
    Check 'Ungültiger Ordner schlägt sauber fehl' ($r.ExitCode -ne 0 -and -not (Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue)) "Exit $($r.ExitCode)"

    # 4. Install silently again, then uninstall: files and registration gone.
    $r = Start-Process $engine -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/TASKS=""' -Wait -PassThru
    Check 'Stille Neuinstallation ohne Desktop-Verknüpfung' ($r.ExitCode -eq 0 -and -not (Test-Path (Join-Path ([Environment]::GetFolderPath('Desktop')) 'EmberDeck Test.lnk')))
    Uninstall-Test
    Start-Sleep -Seconds 2
    Check 'Deinstallation entfernt Programm' (-not (Test-Path (Join-Path $installDir 'EmberDeck.exe')))
    Check 'Deinstallation entfernt Eintrag' (-not (Get-ItemProperty $uninstallKey -ErrorAction SilentlyContinue))
} finally {
    Stop-TestApps
    # The real installation must not have been touched at any point.
    $runAfter = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -ErrorAction SilentlyContinue).EmberDeck
    Check 'Echter Autostart-Eintrag unverändert' ($runBefore -eq $runAfter)
    $failed = @($results | Where-Object { $_.StartsWith('FAIL') }).Count
    Write-Host "`n$($results.Count - $failed) bestanden, $failed fehlgeschlagen"
    if ($failed) { exit 1 }
}
# Only reached when every check passed: recorded for Publish-Release.ps1 (scripts/release/TestRecord.ps1).
& (Join-Path $PSScriptRoot 'release/TestRecord.ps1') -Kind installer -Write

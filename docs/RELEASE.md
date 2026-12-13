# Release bauen, testen, signieren, aktualisieren

## Neue Version vorbereiten und veröffentlichen (ab 0.17)

1. Änderungen unter `## [Unreleased]` in `CHANGELOG.md` (Englisch) beschreiben, Kurzfassung für Menschen in
   `src/ui/src/onboarding/whatsNew.ts` (Deutsch), betroffene Anleitungen in `docs/` und die READMEs anpassen; bei
   sichtbaren UI-Änderungen Bilder erneuern (`scripts/showcase/Update-Showcase.ps1 -Only <Szenen>`) und eine
   Neuigkeiten-Tour für die neue Minor-Version anlegen (`src/ui/src/onboarding/newsTour.ts`, `tours["x.y.0"]`; eine
   Patch-Version zeigt die Tour ihrer Minor-Version). `Prepare-Release.ps1` bricht vor jeder Änderung ab, wenn sich die
   Oberfläche seit dem letzten Tag sichtbar geändert hat (Stylesheets, Komponenten, Dock-/Raster-/Layout-Code: ab 100
   Zeilen oder 8 Dateien, dasselbe Maß wie die Empfehlung des vollen Test-Fit) und die Minor-Version keine Tour hat.
   Bewusst ohne Tour: `-NoTour "<Begründung>"`; die Begründung steht danach in
   `artifacts/release-notes/v<x.y.z>.no-tour.txt`.
2. `powershell -File scripts/release/Prepare-Release.ps1 -Version <x.y.z>`: Version setzen, Changelog-Abschnitt
   anlegen, Release-Gate (Tests, Scanner, Installer, Artefaktprüfung, SBOM), Doku- und Medienprüfung, Release Notes
   nach `artifacts/release-notes/v<x.y.z>.md`. Pusht nichts.
3. Diff, Release Notes und Dateien prüfen, `Release <x.y.z>` committen. `scripts/Test-UI.ps1` und
   `scripts/Build.ps1 -Installer -TestBuild` + `scripts/Test-Installer.ps1` müssen auf diesem Code erfolgreich gelaufen
   sein (davor oder danach): Jeder erfolgreiche Lauf hält in `artifacts/test-records/` fest, welchen Inhalt er geprüft
   hat (`scripts/release/TestRecord.ps1`). `Publish-Release.ps1` verweigert sonst; danach dürfen sich nur Changelog,
   Markdown/Doku, `whatsNew.ts` und Versionsnummern geändert haben.
4. Nur nach ausdrücklicher Freigabe: `scripts/release/Publish-Release.ps1 -Version <x.y.z> -Approved` → Branch und Tag
   pushen und **Entwurf** auf GitHub mit allen Dateien anlegen. Der Tag `v<x.y.z>` entsteht erst beim Veröffentlichen;
   ein Entwurf lässt sich also löschen und neu anlegen. Veröffentlicht wird als normales „latest“-Release (auch vor 1.0,
   damit der Download-Link `releases/latest` funktioniert); `-PreRelease` nur für echte Vorabversionen.
5. Entwurf auf GitHub ansehen; nur nach erneuter Freigabe: `... -Approved -MakePublic`.

Warum kein Release Drafter oder release-please: beide bauen auf Pull Requests mit Labels bzw. Conventional Commits auf.
EmberDeck wird von einer Person meist direkt auf dem Hauptzweig entwickelt, und die Installer-Tests brauchen einen
Windows-Desktop, den GitHub-Runner nicht haben. Deshalb: lokaler, geprüfter Build + `gh release create --draft`.
Der Workflow `build.yml` baut bei Tags `v*` zusätzlich eine unabhängige Gegenprobe als Workflow-Artefakt.

## Überblick

| Datei in `artifacts/release/<version>/` | Zweck |
| --- | --- |
| `EmberDeck-Setup-<version>.exe` | Installer für Menschen: gebrandete Oberfläche (WPF, .NET Framework 4.8, auf jedem Windows 10/11 vorhanden), enthält die Inno-Engine, startet EmberDeck danach ohne Adminrechte in die Einrichtung. |
| `EmberDeck-Setup-<version>-silent.exe` | Die Inno-Setup-Engine allein, für stille Installationen und IT (`/VERYSILENT`, `/CURRENTUSER`, `/ALLUSERS`, `/DIR=`, `/TASKS=desktopicon,autostart`, `/LOG=`). |
| `EmberDeck-<version>-sbom.cdx.json` | Software-Stückliste (CycloneDX) des Programmordners, erzeugt mit syft. |
| `SHA256SUMS.txt` | Prüfsummen aller Dateien. Prüfen: `Get-FileHash -Algorithm SHA256 <Datei>`. |
| `SHA256SUMS.txt.sig` | Signatur der Prüfsummenliste (ECDSA P-256 über SHA-256, Base64) mit dem Update-Schlüssel; der Updater in der App installiert nur damit. |
| `CHANGELOG.md` | Änderungen. |

Installationsarten:

- **Für alle Benutzer** (Standard, einmal UAC): `C:\Program Files\EmberDeck` (nur unterhalb von „Programme“ erlaubt, sonst könnten alle Konten die Programmdateien ändern), EmberDeck-Dienst für CPU-Temperatur und FPS (kein Konto braucht die Gruppe „Leistungsprotokollbenutzer“), `EmberDeckCpuSensor` (LocalSystem, Programmdateien fest unter `Program Files\EmberDeck\Sensor`).
- **Nur für mich** (ohne Adminrechte): `%LOCALAPPDATA%\Programs\EmberDeck`, kein Dienst; die CPU-Package-Temperatur fehlt, FPS lassen sich einmal freischalten (Gruppe „Leistungsprotokollbenutzer“, wirkt ab der nächsten Anmeldung; Knopf in Einrichtung, Hilfe & Info und Gaming-Seite).

Benutzerdaten liegen immer in `%LOCALAPPDATA%\EmberDeck` (Profil, tägliche Sicherungen, Profile, HA-Token per DPAPI) und bleiben bei Update und Deinstallation erhalten; die interaktive Deinstallation fragt, ob sie gelöscht werden sollen (Standard: Nein).

## Bauen

Voraussetzungen: .NET SDK laut `global.json`, Node.js 24, Inno Setup 7 (`.tools/InnoSetup/ISCC.exe` oder im PATH), .NET-Framework-4.8-Targeting-Pack (mit Visual Studio Build Tools).

```powershell
powershell -ExecutionPolicy Bypass -File scripts/Build.ps1 -Installer
```

Der Build endet erst erfolgreich, wenn `scripts/security/Test-ReleaseArtifacts.ps1` bestanden ist: nur erlaubte Dateien im Programm- und Release-Ordner, keine Debug-Symbole/Source-Maps/XML-Dokumentation, keine Build-Pfade oder persönlichen Kennungen in Dateien und Binärdateien, keine Secrets (gitleaks, TruffleHog), Prüfsummen stimmen. Dafür und für die SBOM müssen die Scanner installiert sein (`scripts/security/Install-SecurityTools.ps1`). Vor einer Veröffentlichung zusätzlich `scripts/security/Invoke-SecurityAudit.ps1 -Mode Release`.

Der gebrandete Setup prüft die eingebettete Engine vor dem Start per SHA-256 (von `Build.ps1` in `payload.txt` geschrieben) und hält sie bis zum Ende gegen Änderungen gesperrt.

Die Version steht nur in `src/EmberDeck/EmberDeck.csproj` (`<Version>`); `src/ui/package.json` muss gleich sein, sonst bricht der Build ab. Host (`AppInfo.Version`), Installer und Setup lesen sie von dort.

Für eine neue Version: `<Version>` und `package.json` erhöhen, `CHANGELOG.md` und `src/ui/src/onboarding/whatsNew.ts` (Kurzfassung für „Was ist neu“) ergänzen, bauen, testen.

## Testen

```powershell
npm test --prefix src/ui
npm run lint --prefix src/ui                                          # Hook-Regeln (oxlint), Ratsche: keine neuen Warnungen
dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj
powershell -ExecutionPolicy Bypass -File scripts/Test-UI.ps1          # echter Host, beide Instanzen mit eigenem temporärem Datenordner (nie das echte Profil)
powershell -ExecutionPolicy Bypass -File scripts/showcase/Test-Fit.ps1 # passt alles ins Fenster? alle Vorlagen und Ansichten, viele Bildschirme und Skalierungen (Prepare-Release führt -Quick aus)
powershell -ExecutionPolicy Bypass -File scripts/showcase/Test-Fit.ps1 -Language both # voller Test (>20 min); Prepare-Release empfiehlt ihn ausdrücklich bei vielen Layout-Änderungen seit dem letzten Tag
powershell -ExecutionPolicy Bypass -File scripts/Build.ps1 -Installer -TestBuild
powershell -ExecutionPolicy Bypass -File scripts/Test-Installer.ps1   # Testvariante: eigene AppId, nur Benutzer, berührt keine echte Installation
```

`Test-UI.ps1` verlangt, dass kein EmberDeck läuft (der Debug-Host sperrt sonst Dateien). Die Ersteinrichtung lässt sich jederzeit ohne Risiko ansehen: `EmberDeck.exe --data-dir=%TEMP%\EmberDeckProbe` startet eine Kopie mit leerem Datenordner (eigene Instanzsperre, ändert den Windows-Autostart nicht).

Die Testvariante (`-TestBuild`) heißt „EmberDeck Test“, installiert nur für den Benutzer, legt keinen Dienst und keinen Autostart an, schließt keine laufende EmberDeck-Instanz und startet die installierte Kopie mit eigenem Datenordner.

## Signieren und SmartScreen

Ohne Zertifikat sind die Dateien unsigniert; Windows SmartScreen zeigt dann „Der Computer wurde durch Windows geschützt“ (→ „Weitere Informationen“ → „Trotzdem ausführen“), und eine eingeschaltete Intelligente App-Steuerung blockiert sie ganz. Die Signierung ist für ein Certum-Open-Source-Zertifikat (SimplySign) vorbereitet und standardmäßig aus; eingeschaltet wird sie mit `-Sign` oder `EMBERDECK_SIGN=1` (dann signiert auch das Release-Gate):

```powershell
$env:EMBERDECK_SIGN_THUMBPRINT = '<SHA1-Fingerabdruck des Zertifikats im Benutzerspeicher>'
$env:EMBERDECK_SIGN = '1'                       # oder scripts/Build.ps1 -Installer -Sign
powershell -File scripts/release/Test-CodeSigning.ps1
```

Signiert werden alle unsignierten EXE und DLL des Programm- und Dienstordners, Inno-Engine und Uninstaller (Inno `SignTool`, `SignedUninstaller=yes`) und der gebrandete Setup, danach entstehen Prüfsummen und Update-Signatur. Reihenfolge, Zeitstempel, Prüfung und die Schritte nach dem Zertifikatskauf: [security/CODE_SIGNING.md](security/CODE_SIGNING.md). Mangels Zertifikat ist nur die Bereitschaftsprüfung **praktisch geprüft**.

## Updates

Ein Update ist eine neue Setup-Datei: Der Setup erkennt die vorhandene Installation (Version, Ordner, Installationsart), aktualisiert an Ort und Stelle, beendet eine laufende Instanz vorher sauber und startet sie danach wieder. Profil, Sicherungen und Zugangsdaten bleiben unverändert; neue Profilfelder sind optional (Profilversion bleibt 1). Nach dem Update zeigt EmberDeck einmal „Was ist neu“.

Ab 0.17 bringt EmberDeck das Update selbst (`src/EmberDeck/Services/UpdateService.cs`): Es fragt `api.github.com` nach dem neuesten stabilen Release (`/releases/latest`, also nie Entwürfe oder Vorabversionen; abschaltbar), meldet „Update verfügbar“ und lädt im Standardmodus „Automatisch“ nach einem Hinweis mit 60-Sekunden-Countdown (nie während eines Spiels), im Modus „Manuell“ erst auf „Jetzt aktualisieren“ `EmberDeck-Setup-<v>-silent.exe`, `SHA256SUMS.txt` und `SHA256SUMS.txt.sig` nur von `github.com/<Repo>/releases/download/v<v>/`. Installiert wird nur, wenn die Signatur zum öffentlichen Schlüssel in `UpdateService.cs` passt und der Installer zu seiner Prüfsumme; dann läuft die Engine mit `/VERYSILENT` (eigener Update-Bildschirm der Oberfläche statt Setup-Fenster) in der Installationsart der vorhandenen Installation (bei „Für alle Benutzer“ einmal UAC). Ein Release ohne gültige Signatur bekommt also niemand automatisch.

### Update-Signaturschlüssel

- Einmal anlegen: `powershell -File scripts/release/UpdateSigningKey.ps1 -New`. Der private Schlüssel liegt danach DPAPI-geschützt (nur dieses Windows-Konto) in `.security-local/update-signing-key.bin`, der öffentliche wird in `UpdateService.cs` eingetragen (committen).
- `Build.ps1 -Installer` signiert `SHA256SUMS.txt` automatisch, wenn der Schlüssel auf dem PC liegt; `Test-ReleaseArtifacts.ps1` prüft die Signatur, `Publish-Release.ps1` verweigert ein Release ohne gültige Signatur. CI baut ohne Schlüssel und damit ohne Signatur (nichts davon wird veröffentlicht).
- Sicherung: `-ExportBackup <Datei>` schreibt eine passwortgeschützte Kopie (AES-256, PBKDF2); offline aufbewahren, Passwort getrennt. Wiederherstellen auf einem neuen PC: `-ImportBackup <Datei>`.
- Geht der Schlüssel verloren, kann kein Update mehr signiert werden: Dann einen neuen anlegen (vorher die alte Datei entfernen), und alle Nutzer aktualisieren dieses eine Mal von Hand. Wird er kompromittiert, genauso, und im Release darauf hinweisen.
- Der private Schlüssel gehört nie ins Repository, in CI, in Logs oder zu externen Diensten.

Abbrechen: Der gebrandete Setup startet die Engine mit `/SILENT /HIDDENUI=1` (Inno-Fenster vorhanden, aber durchsichtig, klickdurchlässig, ohne Taskleiste; nur so beachtet Inno einen Abbruch und rollt zurück) und `/CANCELFILE=<Datei>`. „Abbrechen“ legt die Datei an: vor dem Kopieren beendet `PrepareToInstall` ohne Änderungen (Exit 7), bei einer Neuinstallation (`/ALLOWCANCEL=1`) bricht `CheckCancel` nach jeder Programmdatei ab und Inno rollt zurück (Exit 5). Ein Update wird beim Kopieren nicht abgebrochen. Der Silent-Installer für den In-App-Updater nutzt weiter `/VERYSILENT`.

Grenzen: Bei einem Fehler mitten im Kopieren eines Updates stellt Inno die vorherigen Dateien nicht vollständig wieder her; erneutes Ausführen des Setups repariert die Installation, Benutzerdaten sind davon nie betroffen.

## CI

`.github/workflows/build.yml` baut und testet auf `windows-latest` (Hook-Lint, Vitest mit Abdeckungsbericht, UI-Build, .NET-Tests mit TRX- und Abdeckungsbericht, Release-Builds von Setup (net48) und CPU-Sensordienst; Warnungen sind dort Fehler; Zeitlimit 20 Minuten) und hängt die Berichte als Artefakt `test-results` an. Bei Tags `v*` folgt der Release-Build ohne Signatur, der Release-Ordner wird als Artefakt hochgeladen. Es veröffentlicht nichts. Jeder Schritt führt nur einen Befehl aus, weil ein mehrzeiliger PowerShell-Schritt nur am Exit-Code des letzten Befehls scheitert. Tests am echten Host und am Installer brauchen eine Windows-Sitzung mit Desktop und laufen lokal. Inno Setup 7.1.1 kommt als offizieller Installer von GitHub (`jrsoftware/issrc`) mit fest eingetragener SHA-256-Prüfsumme (Chocolatey bietet nur Inno Setup 6; das Skript nutzt Funktionen ab Version 7, z. B. den dunklen Assistenten). Der Installer-Lebenszyklus (`installer-lifecycle.yml`) holt Inno Setup mit demselben Schritt. Bei einem Inno-Update Version, URL und Prüfsumme in beiden Workflows gemeinsam ändern; `InstallerScriptTests` vergleicht sie.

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
   anlegen, Release-Gate (Tests, Scanner, Installer, Artefaktprüfung, SBOM), Doku-, Medien- und Bildschirmprüfung,
   Release Notes nach `artifacts/release-notes/v<x.y.z>.md`, am Ende die Dauer jedes Schritts. Pusht nichts. Was davon
   wiederverwendet wird, steht unten unter [Release-Gate: was wann läuft](#release-gate-was-wann-läuft); `-Fresh`
   verwendet nichts wieder. Probelauf ohne Version: `Prepare-Release.ps1 -DryRun` (siehe dort).
   **Schritt 3b „Android-App“** (nach dem Gate, auch im Probelauf) prüft die App, die zu jedem Release gehört: (1) die
   APK ist gebaut und mit dem Release-Zertifikat signiert (die Artefaktprüfung des Gates verlangt sie, ihr SHA-256 muss
   im Programm stehen), (2) `android/version.properties` ist erhöht, wenn sich `android/**` oder die APK prägenden
   Eingaben (`Build-Apk.ps1`, `AndroidTools.ps1`) seit dem letzten Tag geändert haben, und das Zertifikat ist das vom
   letzten Tag, (3) `scripts/android/Test-AndroidLogic.ps1`, (4) im Emulator nacheinander
   `scripts/android/Test-AndroidApp.ps1` (Seite, Kabel, Kopplung) und `scripts/android/Test-AndroidShare.ps1 -Reboot`
   (Mitteilungen und Dateien, auch nach einem Neustart des Handys). Ohne Emulator wird das Release blockiert, nie still bestanden; nur `-SkipAndroidE2E "<Begründung>"` lässt es weiter, die
   Begründung steht danach in `artifacts/release-notes/v<x.y.z>.no-android-e2e.txt` und im Gate-Nachweis
   (`android=passed|e2e-skipped`), den `Publish-Release.ps1` verlangt. Einzelheiten unter [Android-App](#android-app).
   **Schritt 3c „iPhone“** prüft die Handy-Seite auf einem echten iOS: `scripts/iphone/Test-IPhone.ps1` öffnet sie im
   virtuellen iPhone in Safari und vom Home-Bildschirm. Reicht der freie Speicher für beide Handys (zusammen 20 GB, dazu
   genug Prozessorkerne), läuft das iPhone gleichzeitig mit dem Android-Emulator, sonst danach (`scripts/TestRoom.ps1`).
   Ein Fehlschlag neben dem Emulator wird einmal allein wiederholt. Das Ergebnis wird wiederverwendet, solange sich die
   Handy-Seite nicht geändert hat (`artifacts/test-records/iphone.json`). Ohne virtuelles iPhone oder ohne genug Speicher
   (allein 14 GB) wird das Release blockiert; nur `-SkipIPhone "<Begründung>"` lässt es weiter, die Begründung steht danach
   in `artifacts/release-notes/v<x.y.z>.no-iphone.txt` und im Gate-Nachweis (`iphone=passed|skipped`).
3. Diff, Release Notes und Dateien prüfen, `Release <x.y.z>` committen. `scripts/Test-UI.ps1` und
   `scripts/Build.ps1 -Installer -TestBuild` + `scripts/Test-Installer.ps1` müssen auf diesem Code erfolgreich gelaufen
   sein (davor oder danach): Jeder erfolgreiche Lauf hält in `artifacts/test-records/` fest, welchen Inhalt er geprüft
   hat (`scripts/release/TestRecord.ps1`). `Publish-Release.ps1` verweigert sonst; danach dürfen sich nur Changelog,
   Markdown/Doku, `whatsNew.ts`, Versionsnummern und Dateien geändert haben, die der jeweilige Lauf nachweislich nicht
   prüft (z. B. .NET-Tests und Installer für `Test-UI.ps1`, die Oberfläche für `Test-Installer.ps1`). `Prepare-Release.ps1`
   sagt am Ende, welcher der beiden Läufe noch nötig ist.
4. Nur nach ausdrücklicher Freigabe: `scripts/release/Publish-Release.ps1 -Version <x.y.z> -Approved` → Branch und Tag
   pushen und **Entwurf** auf GitHub mit allen Dateien anlegen. Der Tag `v<x.y.z>` entsteht erst beim Veröffentlichen;
   ein Entwurf lässt sich also löschen und neu anlegen. Veröffentlicht wird als normales „latest“-Release (auch vor 1.0,
   damit `releases/latest` und der Direktlink des README-Buttons `releases/latest/download/EmberDeck-Setup.exe`
   funktionieren); `-PreRelease` nur für echte Vorabversionen. `Publish-Release.ps1` verweigert ein Release (und
   `-MakePublic` einen Entwurf) ohne `EmberDeck-Setup.exe`, sonst führt der Button ins Leere (404).

**Download-Button „Download for Windows“** (README.md, README.de.md, docs/getting-started.md): startet den Download
sofort. Veröffentlichte Releases sind unveränderlich (GitHub „immutable releases“), deshalb ließ sich `EmberDeck-Setup.exe`
an 0.31.1 nicht nachreichen; bis ein veröffentlichtes Release die Datei trägt, zeigt der Button auf
`releases/download/v0.31.1/EmberDeck-Setup-0.31.1.exe` (bleibt gültig). `Prepare-Release.ps1` stellt in Schritt 1
automatisch auf `releases/latest/download/EmberDeck-Setup.exe` um, sobald das `Publish-Release.ps1` des letzten Tags
Releases ohne die Datei verweigert, also das veröffentlichte Vorgänger-Release sie hat (`Update-DownloadLink` in
`ReleaseChecks.ps1`). Früher umzustellen hieße: Zwischen Push und Veröffentlichen zeigt der Button auf ein Release ohne
die Datei (404).
5. Entwurf auf GitHub ansehen; nur nach erneuter Freigabe: `... -Approved -MakePublic`.

**Manueller Rauchtest Android per USB** (vor dem ersten Release mit der Handy- und Tablet-Anzeige und wenn sich
`AdbDownloader`, `AdbLocator` oder Googles Paket ändern; die automatischen Tests nutzen nachgestellte Daten): in einer
Testkopie mit eigenem Datenordner (`--data-dir`, nie dem echten Profil) **USB-Verbindung erlauben** einschalten, ohne
installiertes `adb`. Erwartet: Download nur von `dl.google.com`, Größe und Prüfsumme aus dem echten
`repository2-3.xml` passen, die Authenticode-Signatur von `adb.exe` wird als „Google LLC“ erkannt, `tools\platform-tools`
enthält genau `adb.exe`, die zwei DLLs und `NOTICE.txt`, `remote.json` hält die drei SHA-256-Werte. Danach mit einem
echten Android-Gerät am Kabel: Weiterleitung aktiv, der Schritt **EmberDeck-App** installiert die App, **Öffnen und
koppeln** öffnet sie (nie den Browser; `adb shell ss -ltn` zeigt den Port nur auf `127.0.0.1`), Kopplung mit Vergleichscode, Ausschalten entfernt die Regel und beendet den eigenen adb-Server. Ergebnis in
`BUGS.md` nachtragen.

**Manueller Rauchtest EmberDeck-App** (vor dem ersten Release mit der App und bei Änderungen an `android/**` oder der
Installation, in einer Testkopie mit eigenem Datenordner): echtes Android-Handy am Kabel, im USB-Assistenten
**App installieren** (Play Protect, Xiaomi „Über USB installieren“, Samsung „Auto Blocker“ beobachten), **Öffnen und
koppeln** mit Vergleichscode, Vollbild und Wachhalten, Kabel ab (WLAN-Weg oder `E-APP-UNREACHABLE`) und wieder an
(zurück ohne neue Kopplung), ein älteres APK meldet sich auch im WLAN mit dem Update-Hinweis und wird am Kabel mit **App
automatisch aktualisieren** ersetzt, eine neue WLAN-Adresse des PCs kommt am Kabel ohne neue Kopplung an. Dazu die Update-Prüfung
der Rechte: von der Vorversion auf den Kandidaten in einem frischen Datenordner mit (a) gekoppeltem „Nur ansehen“-Gerät,
(b) Nutzung „Zweiter Bildschirm“ ohne Geräte, (c) ohne `remote.json` – danach alles erlaubt, Hinweis nur bei (a), ein
zweiter Start ändert nichts mehr; einmal über den stillen In-App-Updater wiederholen. Ergebnis in `BUGS.md` nachtragen.

## Release-Gate: was wann läuft

Ziel: ein normales Release in etwa 10 Minuten, kleine Nachbesserungen deutlich schneller, ohne eine Prüfung
wegzulassen. Messung vorher/nachher am Stand 0.26.0 (gleicher PC):

| Schritt | vorher | nachher |
| --- | --- | --- |
| Push-Gate (pre-push) | 58 s nacheinander | 18 s parallel; nur Doku geändert 7 s |
| Full-Gate | 94 s | 26-37 s (Tests laufen); nur Doku geändert 7,5 s |
| Release-Gate (Full + Installer-Build) | etwa 3,5 min | 2 min (Build 86 s statt 109 s) |
| Bildschirmprüfung `Test-Fit -Quick` | etwa 9-10 min | 3,5 min mit Build (zwei Hosts, Warten bis das Layout steht); 0 s ohne Änderung an Oberfläche/Host |
| `Prepare-Release.ps1` gesamt | etwa 13,5 min (0.26.0) | 5,6 min mit allem frisch (Trockenlauf) |
| TruffleHog über die ganze Historie | 10-25 s (Temp-Klon) | 1,7 s (im Repository) |

Was je nach Änderung seit dem letzten geprüften Stand läuft:

| Änderung | Was läuft |
| --- | --- |
| nur Doku oder Bilder | Doku-Prüfung, Medien-Metadaten, Secret-Scans, Datenschutz, Abhängigkeiten, Richtlinien; Tests, Semgrep, Bildschirmprüfung und die Desktop-Läufe werden wiederverwendet |
| nur Tests | die betroffene Testsuite (Vitest bzw. .NET), Semgrep, alle Scans; kein neuer Installer-Test, keine Bildschirmprüfung |
| Oberflächen-Code | Vitest, .NET-Tests (sie lesen die UI-Quellen), Semgrep, alle Scans, Build, Bildschirmprüfung und `Test-UI.ps1`; kein neuer Installer-Test |
| Host, Installer, Sicherheit | alles; Scanner und Tests parallel, Ergebnisse für nachweislich unveränderte Teile wiederverwendet |

Regeln, die immer gelten:

- Release-Dateien (Installer, Prüfsummen, Update-Signatur, SBOM, Artefaktprüfung) entstehen bei jedem Release frisch
  aus `Build.ps1 -Installer`; ein Release braucht weiter ein PASSED-Gate auf genau dem gestagten Stand.
- Kein Scanner wird abgeschaltet. gitleaks und TruffleHog prüfen immer die ganze Historie (zusammen etwa 3 s, seit
  TruffleHog im Repository statt in einem Temp-Klon scannt), dazu Arbeitsbaum, Datenschutz aller Dateien,
  Commit-Identitäten, OSV, npm audit, zizmor und die Build-/Laufzeit-Richtlinie. Diese Prüfungen verwenden nie etwas
  wieder (OSV und npm audit hängen an täglich neuen Meldungen).
- Wiederverwendet werden nur Testergebnisse (Vitest, .NET-Tests), Semgrep (höchstens 7 Tage, weil seine Regeln aus der
  Registry kommen), die Bildschirmprüfung und die Desktop-Läufe `Test-UI.ps1`/`Test-Installer.ps1`, und nur, wenn git
  beweist, dass sich nichts geändert hat, wovon die Prüfung abhängt: Jeder erfolgreiche Lauf hält den geprüften Inhalt
  als git-Baum fest (`artifacts/test-records/<art>.json`), der nächste Lauf vergleicht mit `git diff`. Pro Prüfung
  listet `scripts/security/GateScope.ps1` die Pfade, die ihr Ergebnis nachweislich nicht ändern können (sie liest sie
  nie, sie gehören nicht zu dem, was sie baut oder startet); jede andere Änderung, auch eine neue oder unbekannte Datei,
  lässt sie neu laufen. Versionsnummern zählen als unverändert, wenn sich sonst nichts geändert hat. Befehl und
  Werkzeugversion (Node, .NET-SDK, Semgrep) gehören zum Eintrag; ändern sie sich, läuft die Prüfung neu.
- Im Bericht (`artifacts/security/gate-*.md`) steht bei jedem wiederverwendeten Ergebnis, seit welchem Stand es gilt und
  was sich seitdem geändert hat, dazu die Dauer jeder Prüfung. `-Fresh` (oder `EMBERDECK_GATE_FRESH=1`) lässt alles neu
  laufen.
- Scanner und Testsuiten laufen gleichzeitig als Hintergrundaufträge; der Installer-Build folgt danach, weil er
  `node_modules` neu installiert und das Host-Projekt neu wiederherstellt, das die Tests benutzen.
- Die Bildschirmprüfung verteilt Vorlagen und feste Ansichten auf zwei Hosts (`Test-Fit.ps1 -Shards`, zusammen genau
  dieselben Prüfungen) und wartet nach jeder Größenänderung, bis das Layout steht (gewünschte Größe, zwei gezeichnete
  Bilder, 150 ms unverändert, höchstens 3 s), statt fest 500 ms. Unter Last meldete die feste Pause falsche Funde.

**Trockenlauf:** `powershell -File scripts/release/Prepare-Release.ps1 -DryRun` läuft wie eine Vorbereitung mit der
aktuellen Version, setzt aber keine Version, verschiebt keinen Changelog, stagt und committet nichts, schreibt keinen
Gate-Nachweis und keine Release Notes. Der Build landet in `artifacts/dry-run/release/<version>` ohne Update-Signatur
(der Schlüssel signiert nur echte Releases), der Bericht heißt `gate-dryrun-*.md`, die Dauer je Schritt steht in
`artifacts/dry-run/timing.txt`.

Warum kein Release Drafter oder release-please: beide bauen auf Pull Requests mit Labels bzw. Conventional Commits auf.
EmberDeck wird von einer Person meist direkt auf dem Hauptzweig entwickelt, und die Installer-Tests brauchen einen
Windows-Desktop, den GitHub-Runner nicht haben. Deshalb: lokaler, geprüfter Build + `gh release create --draft`.
Der Workflow `build.yml` baut bei Tags `v*` zusätzlich eine unabhängige Gegenprobe als Workflow-Artefakt.

## Überblick

| Datei in `artifacts/release/<version>/` | Zweck |
| --- | --- |
| `EmberDeck-Setup-<version>.exe` | Installer für Menschen: gebrandete Oberfläche (WPF, .NET Framework 4.8, auf jedem Windows 10/11 vorhanden), enthält die Inno-Engine, startet EmberDeck danach ohne Adminrechte in die Einrichtung. |
| `EmberDeck-Setup.exe` | Byte-gleiche Kopie von `EmberDeck-Setup-<version>.exe` mit festem Namen. Der Button „Download for Windows“ in beiden READMEs zeigt auf `releases/latest/download/EmberDeck-Setup.exe`, damit der Download sofort startet; GitHub leitet diese Adresse nur bei gleichbleibendem Dateinamen auf das neueste Release um. Nur in echten Releases (nicht `-TestBuild`). |
| `EmberDeck-Setup-<version>-silent.exe` | Die Inno-Setup-Engine allein, für stille Installationen und IT (`/VERYSILENT`, `/CURRENTUSER`, `/ALLUSERS`, `/DIR=`, `/TASKS=desktopicon,autostart`, `/LOG=`; für Handy und Tablet `/REMOTE=1` und `/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data` bzw. `view`, nur bei einer Neuinstallation; der Wert landet in `HKCU` des Kontos, das die Engine ausführt – erhöht von einem anderen Administrator gestartet also in dessen Registry, und EmberDeck des Nutzers startet mit allen Rechten, BUGS.md). |
| `EmberDeck-<version>-sbom.cdx.json` | Software-Stückliste (CycloneDX) des Programmordners, erzeugt mit syft. |
| `SHA256SUMS.txt` | Prüfsummen aller Dateien. Prüfen: `Get-FileHash -Algorithm SHA256 <Datei>`. |
| `SHA256SUMS.txt.sig` | Signatur der Prüfsummenliste (ECDSA P-256 über SHA-256, Base64) mit dem Update-Schlüssel; der Updater in der App installiert nur damit. |
| `CHANGELOG.md` | Änderungen. |

Die Android-App ist keine eigene Release-Datei: Die signierte APK liegt im Installer und wird nach
`<Programmordner>\android\EmberDeck.apk` installiert; die SBOM führt sie als „EmberDeck Android app“ ohne
Fremdkomponenten.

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

### Android-App

- Werkzeuge außerhalb des Repos: `scripts/android/Install-AndroidToolchain.ps1` lädt Microsoft Build of OpenJDK 21 und
  Googles Kommandozeilenwerkzeuge (feste URLs und SHA-256), dann genau `platforms;android-35` und `build-tools;35.0.0`,
  nach `-Sdk`, `EMBERDECK_ANDROID_SDK` oder `EmberDeck-android-sdk` neben dem Repository (kein PATH, keine Registry,
  keine Adminrechte). `scripts/release/Install-ReleaseTools.ps1` ruft es mit auf (`-Only android` allein).
- Bauen ohne Gradle: `scripts/android/Build-Apk.ps1 -Release` (Release-Schlüssel, nicht debugfähig, bricht ab, wenn das
  Zertifikat nicht `android/release-cert.sha256` ist) bzw. `-Debug` (eigener Debug-Schlüssel, nie für ein Release).
  `scripts/Build.ps1` baut die Release-APK mit und bettet ihren SHA-256, `versionCode` und `versionName` in EmberDeck ein.
- Version der App unabhängig von EmberDeck in `android/version.properties` (`versionCode`, `versionName`, `bridgeApi`):
  `versionCode` erhöhen, sobald sich die App für ein Release ändert, sonst aktualisiert EmberDeck sie auf keinem Handy;
  `bridgeApi` erhöhen, wenn die Brücke `EmberDeckApp` Methoden gewinnt oder ändert.
- Signaturschlüssel: nur `.security-local/android-release.p12` mit einem zufälligen Passwort, das nur DPAPI dieses Kontos
  lesen kann (`.security-local/android-release.pass.bin`); öffentlich nur der Zertifikat-SHA-256
  `android/release-cert.sha256`. `scripts/android/AndroidSigningKey.ps1 -New` legt den allerersten Schlüssel an und
  verweigert, sobald `android/release-cert.sha256` einen nennt; `-ExportBackup <Datei>` schreibt eine passwortgeschützte
  Offline-Sicherung, `-ImportBackup <Datei>` stellt sie auf einem neuen PC wieder her, `-Check` vergleicht. **Nie neu
  erzeugen:** Android nimmt ein Update nur mit demselben Schlüssel an; ohne ihn muss jedes Handy die App entfernen und
  neu koppeln.
- Prüfungen: `scripts/android/Test-AndroidLogic.ps1` (reine Java-Tests, auch in CI), `scripts/android/Test-AndroidApp.ps1`
  (Emulator-Prüfstand mit Debug-Host und eigenem Datenordner; `-Wifi`, `-UseHostCommands`),
  `scripts/android/Test-AndroidShare.ps1` (Emulator-Prüfstand für Mitteilungen am PC, „An den PC“ und die Dateiauswahl der
  Seite, mit einem nachgebauten PC statt EmberDeck; `-Reboot`, `-Pictures <Ordner>`). Bei beiden heißt Exit 2: kein
  Emulator, nie ein stilles Bestehen. Die Artefaktprüfung (`Test-ReleaseArtifacts.ps1`) verlangt das festgelegte Zertifikat, eine
  nicht debugfähige APK, den `versionCode` aus `version.properties` und dass das Programm genau den SHA-256 der APK
  nennt; `Prepare-Release.ps1` hält an, wenn das Zertifikat vom letzten Tag abweicht oder sich die Eingaben der APK
  ohne höheren `versionCode` geändert haben (Schritt 3b oben).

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

Ab 0.17 bringt EmberDeck das Update selbst (`src/EmberDeck/Services/UpdateService.cs`): Es fragt `api.github.com` nach dem neuesten stabilen Release (`/releases/latest`, also nie Entwürfe oder Vorabversionen; seit 0.32 nicht mehr abschaltbar) und lädt in beiden Modi im Hintergrund `EmberDeck-Setup-<v>-silent.exe`, `SHA256SUMS.txt` und `SHA256SUMS.txt.sig` nur von `github.com/<Repo>/releases/download/v<v>/`; danach installiert der Standardmodus „Automatisch“ nach einem Hinweis mit 60-Sekunden-Countdown (nie während eines Spiels), der Modus „Manuell“ meldet „Update verfügbar“ bei jedem Start und installiert auf „Jetzt aktualisieren“. Installiert wird nur, wenn die Signatur zum öffentlichen Schlüssel in `UpdateService.cs` passt und der Installer zu seiner Prüfsumme; dann läuft die Engine mit `/VERYSILENT` (eigener Update-Bildschirm der Oberfläche statt Setup-Fenster) in der Installationsart der vorhandenen Installation (bei „Für alle Benutzer“ einmal UAC). Ein Release ohne gültige Signatur bekommt also niemand automatisch.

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

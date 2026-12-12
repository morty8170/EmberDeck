# Code-Signierung (Authenticode) – vorbereitet, nicht aktiv

EmberDeck ist noch nicht mit einem öffentlich vertrauenswürdigen Code-Signing-Zertifikat signiert. Geplant ist ein
**Certum Open Source Code Signing**-Zertifikat, das über **SimplySign** (Schlüssel in Certums Cloud-HSM) genutzt wird.
Build und Release sind darauf vorbereitet; ohne ausdrückliches Einschalten signiert nichts.

## Warum das wichtig ist

Die Intelligente App-Steuerung (Smart App Control) von Windows 11 prüft jede EXE und DLL, die Windows lädt. Unbekannte,
unsignierte Dateien blockiert sie. Das trifft bei EmberDeck den Setup, den Start der App, den CPU-Sensordienst, die
Deinstallation, Updates und jede unsignierte DLL. SmartScreen warnt zusätzlich vor dem ersten Start heruntergeladener
unsignierter Dateien. Eine gültige Signatur mit Zeitstempel löst beides dauerhaft; die App erkennt sie selbst
(Einstellungen → Sicherheit & Kompatibilität) und nimmt die Hinweise auf die fehlende Signatur von allein zurück.

## Was signiert wird (Reihenfolge)

`scripts/Build.ps1` signiert in dieser Reihenfolge, jede Datei mit SHA-256 und RFC-3161-Zeitstempel, und prüft jede
Signatur sofort (`Get-AuthenticodeSignature`: gültig und mit Zeitstempel):

1. **Programmordner** `artifacts/publish`: alle noch unsignierten EXE und DLL, also `EmberDeck.exe`, `EmberDeck.dll` und
   die mitgelieferten Open-Source-Bibliotheken (NAudio, LibreHardwareMonitorLib, HidSharp, BlackSharp.Core,
   DiskInfoToolkit, RAMSPDToolkit-NDD). Dateien von Microsoft (Laufzeit, WebView2) behalten ihre Signatur.
2. **CPU-Sensordienst** `artifacts/cpu-publish`: `EmberDeck.CpuSensor.exe`, `EmberDeck.CpuSensor.dll` und seine Bibliotheken.
3. **Inno-Engine** über `SignTool`/`SignedUninstaller=yes` in `installer/EmberDeck.iss`: die Engine (zugleich der stille
   Installer für den eingebauten Updater) und `unins000.exe`. Erst danach berechnet Build.ps1 die Prüfsumme der Engine,
   die der gebrandete Setup vor dem Start kontrolliert.
4. **Gebrandeter Setup** `EmberDeck-Setup-<version>.exe` (enthält die signierte Engine).
5. **`SHA256SUMS.txt`** über die signierten Dateien, danach die **Update-Signatur** `SHA256SUMS.txt.sig`
   (`scripts/release/UpdateSigningKey.ps1`).

Zum Schluss verlangt `scripts/security/Test-ReleaseArtifacts.ps1 -ExpectSigned` für jede EXE/DLL im Programmordner, im
Dienstordner und für die Setups eine gültige Signatur mit Zeitstempel; eigene Dateien müssen das Zertifikat aus
`EMBERDECK_SIGN_THUMBPRINT` tragen. Ohne Signierung meldet dieselbe Prüfung nur, wie viele Dateien unsigniert sind.

## Verhältnis zur Update-Signatur

Die vorhandene Update-Signatur (eigener Schlüssel in `.security-local/`, siehe [UPDATES.md](UPDATES.md)) bleibt
unverändert und weiter Pflicht. Sie beweist dem Updater, dass ein Release von hier stammt; die Authenticode-Signatur
beweist es Windows. Beide ergänzen sich, keine ersetzt die andere. Weil die Prüfsummen erst nach der Code-Signierung
entstehen, passen beide Signaturen zu denselben Dateien.

## GitHub Actions und Automatisierung

Die CI baut und testet weiterhin **ohne** Signierung; dort liegen keine Signier-Zugangsdaten. Certum-SimplySign verlangt
eine Anmeldung mit Einmalcode (App). Werkzeuge, die das mit einem hinterlegten TOTP-Seed automatisieren, würden den
vollen Zugriff auf den Signierschlüssel in die CI legen; das ist hier bewusst nicht vorgesehen. Signiert wird wie heute
die Update-Signatur: auf dem Release-PC, im Release-Gate.

## Umgang mit Zugangsdaten

- Kein Passwort, keine PIN, kein Einmalcode und kein Schlüssel gelangt in das Repository, in Skripte, Logs oder die CI.
- `EMBERDECK_SIGN_THUMBPRINT` ist nur der öffentliche Fingerabdruck des Zertifikats (steht in jeder signierten Datei);
  er wird als Benutzer-Umgebungsvariable gesetzt, nicht im Repository.
- Die Anmeldung bei SimplySign Desktop macht der Maintainer selbst; die Skripte fragen nie nach Zugangsdaten.

## Schritte nach dem Erwerb des Zertifikats

1. Certum Open Source Code Signing bestellen und die Identitätsprüfung abschließen; das Zertifikat in SimplySign aktivieren.
2. **SimplySign Desktop** installieren und anmelden (Einmalcode aus der SimplySign-App). Das Zertifikat erscheint dann im
   Benutzerzertifikatspeicher (`certmgr.msc` → Eigene Zertifikate).
3. Windows SDK mit „Signing Tools for Desktop Apps“ installieren, falls `signtool.exe` fehlt.
4. Fingerabdruck als Benutzervariable setzen (PowerShell, einmalig; danach neues Terminal):

   ```powershell
   [Environment]::SetEnvironmentVariable('EMBERDECK_SIGN_THUMBPRINT', '<SHA1-Fingerabdruck>', 'User')
   ```

5. Bereitschaft prüfen, ohne etwas zu signieren, dann mit Probesignatur einer Kopie:

   ```powershell
   powershell -File scripts/release/Test-CodeSigning.ps1
   powershell -File scripts/Build.ps1
   powershell -File scripts/release/Test-CodeSigning.ps1 -TrySign
   ```

6. Signierung für das Release einschalten (nur in diesem Terminal) und wie gewohnt vorbereiten:

   ```powershell
   $env:EMBERDECK_SIGN = '1'
   powershell -File scripts/release/Prepare-Release.ps1 -Version <x.y.z>
   ```

   Das Gate baut dann signiert und lehnt jede unsignierte oder zeitstempellose Datei ab. Funktioniert das, in
   `scripts/release/code-signing.json` `"requiredForReleases": true` setzen und committen: Ab dann verweigert
   `Build.ps1 -Installer` (und damit das Release-Gate) ein unsigniertes Release, auch wenn `EMBERDECK_SIGN` vergessen
   wurde. Testvarianten (`-TestBuild`) und die CI-Prüfungen (`-AllowUnsigned`, dort gibt es keine Zugangsdaten) bauen
   weiter unsigniert; veröffentlicht wird von dort nichts.
7. Nach dem Veröffentlichen auf einem PC mit eingeschalteter Intelligenter App-Steuerung prüfen: Setup startet, App
   startet erneut, der Dienst startet nach einem Neustart, Einstellungen → Sicherheit & Kompatibilität zeigt
   „Signiert von …“ und keine Blockade.
8. `BUGS.md`, `README.md`, `README.de.md`, `SECURITY.md`, die Seiten zur Windows-Sicherheit in `docs/` und die Website
   anpassen: „nicht signiert“ entfernen. Die App selbst braucht keine Änderung.
9. Der Updater prüft dann von selbst zusätzlich, dass der heruntergeladene Installer gültig vom selben Herausgeber
   signiert ist wie die laufende Version ([UPDATES.md](UPDATES.md), Schritt 5); dafür ist nichts einzutragen. Deshalb
   müssen ab dem ersten signierten Release alle Releases signiert sein (Schritt 6, `requiredForReleases`), sonst lehnen
   die signierten Versionen das Update ab und es bleibt nur die Installation von Hand.

## Grenzen

- Ohne Zertifikat ist der Signierpfad nur bis zur Bereitschaftsprüfung getestet (signtool gefunden, fehlendes Zertifikat
  erkannt); echte Signaturen wurden noch nicht erzeugt. Die Pflicht für signierte Releases
  (`scripts/release/code-signing.json`) ist vorbereitet und aus.
- Auch signiert baut SmartScreen Reputation erst mit der Zeit auf; die Intelligente App-Steuerung akzeptiert eine gültige
  Signatur einer vertrauenswürdigen Zertifizierungsstelle dagegen sofort.
- Läuft das Zertifikat ab, bleiben signierte Dateien dank Zeitstempel gültig; neue Releases brauchen ein gültiges Zertifikat.

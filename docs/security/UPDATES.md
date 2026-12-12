# Automatische Updates (ab 0.17)

EmberDeck bringt Updates selbst, ohne eigenen Server: Quelle sind die GitHub-Releases dieses Repositorys. Umsetzung:
`src/EmberDeck/Services/UpdateService.cs`, Tests: `tests/EmberDeck.Tests/UpdateTests.cs`, Signatur:
`scripts/release/UpdateSigningKey.ps1`, Bedienung: [docs/user-guide.md](../user-guide.md#updates),
Datenschutz: [docs/PRIVACY.md](../PRIVACY.md#update-check).

## Ablauf

1. Kurz nach dem Start und danach etwa alle 12 Stunden (Profilfeld `updateMode` `auto`/`manual`, nicht bei `off`; nie automatisch in
   Kopien mit eigenem Datenordner) und auf „Jetzt suchen“ fragt EmberDeck
   `https://api.github.com/repos/<owner>/<repo>/releases/latest` ab. Diese Adresse liefert nur das neueste
   veröffentlichte, stabile Release: keine Entwürfe, keine Vorabversionen. Gezählt wird nur ein Tag `vX.Y.Z`, das neuer
   als die installierte Version ist (kein Downgrade).
2. „Update verfügbar“ erscheint als Hinweis und unter Hilfe & Info. Im Modus `auto` (Standard; fehlendes Feld =
   `auto`) startet die Oberfläche danach selbst die Installation: Hinweis mit 60 Sekunden Countdown, nie während eines
   Spiels, „Später“ verschiebt um 6 Stunden. Im Modus `manual` wird ohne „Jetzt aktualisieren“ nichts geladen.
3. Auf „Jetzt aktualisieren“ (bzw. nach dem Countdown, über denselben Befehl `update.install`) lädt EmberDeck `EmberDeck-Setup-X.Y.Z-silent.exe`, `SHA256SUMS.txt` und
   `SHA256SUMS.txt.sig` des Releases in einen neuen Ordner mit zufälligem Namen unter `%LOCALAPPDATA%\EmberDeck\updates`
   (ältere Update-Ordner werden vorher entfernt), mit Größengrenzen (Installer 300 MB, Liste 64 KB, Signatur 1 KB).
4. Prüfung: Die Signatur von `SHA256SUMS.txt` muss zum fest eingebauten öffentlichen Schlüssel passen (ECDSA P-256
   über SHA-256, IEEE-P1363-Format, Base64). Danach wird der Installer gegen Änderungen gesperrt und seine SHA-256 mit
   der Zeile in der Liste verglichen. Schlägt etwas fehl, läuft nichts und die Oberfläche sagt, warum.
5. Start der Engine mit `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /LANG=… /ALLUSERS|/CURRENTUSER` passend zur
   Installationsart der vorhandenen Installation. Bei „Für alle Benutzer“ fragt Windows einmal (UAC). Die Engine beendet EmberDeck, aktualisiert
   an Ort und Stelle und startet es wieder. Portable Kopien und Kopien mit eigenem Datenordner aktualisieren sich nicht
   selbst; sie zeigen den Hinweis mit Link.
   Ab 0.20.0: `/VERYSILENT` statt `/SILENT` (kein Setup-Fenster; die Oberfläche zeigt einen eigenen Update-Bildschirm)
   und **ohne** `runas`. Die Engine erhöht sich selbst (UAC) und kennt so weiter den angemeldeten Benutzer: EmberDeck
   startet danach ohne Adminrechte. Bis 0.19.0 lief die Engine schon erhöht und EmberDeck kam mit Adminrechten zurück,
   wo die Eigentümerprüfung der Discord-Pipe die Verbindung ablehnte. Endet die Engine, während EmberDeck noch läuft
   (UAC abgelehnt, Fehler), meldet die Oberfläche das.

## Regeln

- Nur HTTPS, nur fest eingetragene Hosts (`api.github.com`, `github.com`, `objects.githubusercontent.com`,
  `release-assets.githubusercontent.com`) auf dem Standardport. Weiterleitungen folgt EmberDeck selbst und nur zu diesen
  Hosts (höchstens fünf).
- Download-Adressen müssen genau `https://github.com/<Repo>/releases/download/v<Version>/<Datei>` sein; die Release-Seite
  wird nur geöffnet, wenn sie im Repository liegt.
- Signierte Metadaten sind Pflicht; eine gültige TLS-Verbindung allein reicht nicht. Eine EmberDeck-Version ohne
  eingebauten Schlüssel installiert nichts.
- Fehler sichtbar melden, nie still auf eine unsichere Variante ausweichen.
- Umschaltbar in den Einstellungen (Automatisch, Manuell, Aus); die Abfrage enthält keine Profil- oder Nutzungsdaten
  (User-Agent `EmberDeck/<Version>`). Auch der automatische Modus installiert nur über dieselbe Prüfung und zeigt
  vorher den Countdown; ohne gültige Signatur läuft nichts.
- Der private Schlüssel liegt nur auf dem Release-PC (DPAPI, `.security-local/`), nie im Repository, in CI oder in Logs;
  Sicherung nur passwortgeschützt (`-ExportBackup`). Veröffentlicht wird nur mit gültiger Signatur (`Publish-Release.ps1`).

## Offene Punkte

- Kein eingebauter Reserveschlüssel: Geht der Schlüssel verloren oder wird er kompromittiert, kommt ein neuer Schlüssel
  mit einer Version, die alle einmal von Hand installieren (siehe docs/RELEASE.md).
- Releases sind nicht Authenticode-signiert; ist ein Zertifikat vorhanden, sollte der Updater zusätzlich den
  erwarteten Herausgeber prüfen.

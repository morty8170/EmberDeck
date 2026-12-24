# Automatische Updates (ab 0.17)

EmberDeck bringt Updates selbst, ohne eigenen Server: Quelle sind die GitHub-Releases dieses Repositorys. Umsetzung:
`src/EmberDeck/Services/UpdateService.cs` und `src/ui/src/onboarding/updatePolicy.ts`, Tests:
`tests/EmberDeck.Tests/UpdateTests.cs`, `tests/EmberDeck.Tests/UpdateFlowTests.cs`, `src/ui/src/autoUpdate.test.ts`,
Signatur: `scripts/release/UpdateSigningKey.ps1`, Bedienung: [docs/user-guide.md](../user-guide.md#updates),
Datenschutz: [docs/PRIVACY.md](../PRIVACY.md#update-check).

## Ablauf

1. Kurz nach dem Start und danach alle 30 Minuten (Profilfeld `updateMode` `auto`/`manual`; den Modus `off` gibt es seit
   0.32.0 nicht mehr, ältere Profile mit `off` oder der alten abgeschalteten Prüfung werden zu `manual`; nie automatisch
   in Kopien mit eigenem Datenordner) und auf „Jetzt suchen“ fragt EmberDeck
   `https://api.github.com/repos/<owner>/<repo>/releases/latest` ab. Diese Adresse liefert nur das neueste
   veröffentlichte, stabile Release: keine Entwürfe, keine Vorabversionen. Gezählt wird nur ein Tag `vX.Y.Z`, das neuer
   als die installierte Version ist (kein Downgrade). Schlägt die Abfrage fehl (offline, GitHub nicht erreichbar), folgt
   der nächste Versuch nach 30 Minuten, danach verdoppelt bis 4 Stunden; bei einer Ratenbegrenzung (403/429) frühestens
   nach einer Stunde. Nach dem Aufwachen aus dem Standby prüft EmberDeck nach einer Minute einmal neu. Die Prüfung, die
   von selbst kommt (`CheckQuietlyAsync`), fragt mit dem ETag der letzten Antwort nur nach Neuerem und ändert nichts an
   einem Update, das gerade lädt, bereitliegt oder herunterzählt; erst eine neuere Version tritt an seine Stelle, oder
   keine, wenn GitHub die bekannte zweimal hintereinander nicht mehr nennt (zurückgezogenes Release).
2. Ab 0.32.0 lädt EmberDeck eine bekannte neuere Version in beiden Modi im Hintergrund (`UpdateService.PrepareAsync`,
   angestoßen über `PrepareDue` aus dem regelmäßigen Poll): dieselben drei Dateien wie in Schritt 4, dieselbe Prüfung
   wie in Schritt 5. Der Zustand steht im Snapshot-Feld `prepared` (`loading`, `ready`, `failed`). Ein Fehlschlag wird
   still nach 30 Minuten wiederholt, danach verdoppelt bis 4 Stunden. Kopien mit eigenem Datenordner laden nichts. Erst
   nach `ready` erscheinen Hinweis bzw. Countdown; nach `failed` erscheinen sie trotzdem, und „Jetzt aktualisieren“ lädt
   dann wie bisher im Vordergrund. Während `loading` ist „Jetzt aktualisieren“ gesperrt. Modus „Manuell“: „Update
   verfügbar“ erscheint als Hinweis bei jedem Start und unter Hilfe & Info; „Später“ blendet ihn nur bis zum nächsten
   Start aus (bis 0.31 blendete es die Version dauerhaft aus). Installiert wird erst auf „Jetzt aktualisieren“.
3. Modus „Automatisch“: Der Countdown beginnt frühestens 30 Minuten nach `published_at` des Releases (Zeit, ein
   fehlerhaftes Release zurückzuziehen; bis 0.35.1 waren es 3 Stunden); ohne `published_at` nie von selbst. Bei einer
   Installation für alle Benutzer beginnt er nur, wenn in den letzten zwei Minuten jemand den PC bedient hat, damit die
   UAC-Abfrage nicht unbeaufsichtigt das Panel sperrt. Nie während eines Spiels; der Host prüft das nach Download und
   Prüfung unmittelbar vor dem Start noch einmal (`update.install` mit `automatic`) und wartet sonst
   (`deferred: "game"`). Von Hand geht alles sofort.
4. Im Hintergrund (Schritt 2) oder, falls dort noch nichts geladen ist, auf „Jetzt aktualisieren“ lädt EmberDeck
   `EmberDeck-Setup-X.Y.Z-silent.exe`, `SHA256SUMS.txt` und
   `SHA256SUMS.txt.sig` des Releases in einen neuen Ordner mit zufälligem Namen unter `%LOCALAPPDATA%\EmberDeck\updates`
   (ältere Update-Ordner werden vorher entfernt), mit Größengrenzen (Installer 300 MB, Liste 64 KB, Signatur 1 KB). Ein
   vollständiger Download derselben Version (aus dem Hintergrund, nach einem Fehlschlag oder einem wegen eines Spiels
   verschobenen Update) bleibt liegen und wird ohne neuen Download verwendet, aber direkt vor dem Start genauso neu
   geprüft.
5. Prüfung: Die Signatur von `SHA256SUMS.txt` muss zu einem fest eingebauten öffentlichen Schlüssel passen (aktiver
   Schlüssel oder Reserveschlüssel; ECDSA P-256 über SHA-256, IEEE-P1363-Format, Base64). Danach wird der Installer
   gegen Änderungen gesperrt und seine SHA-256 mit der Zeile in der Liste verglichen. Die Sperre (`FileShare.Read`) hält,
   bis der Installer beendet ist, also auch über den erhöhten Neustart nach der UAC-Abfrage. Schlägt etwas fehl, läuft
   nichts, der Download wird verworfen (der nächste Versuch lädt neu) und die Oberfläche sagt, warum.
   Zweite, unabhängige Prüfung, sobald EmberDeck code-signiert ist ([CODE_SIGNING.md](CODE_SIGNING.md)): Trägt die
   laufende `EmberDeck.exe` eine gültige Authenticode-Signatur, muss der Installer gültig (Sperrprüfung der ganzen Kette)
   von genau demselben Herausgeber signiert sein (Organisation und Common Name als Zertifikatsattribute,
   `src/Shared/Authenticode.cs`, dieselbe Prüfung wie im Setup für WebView2 und PawnIO). Solange EmberDeck nicht signiert
   ist, entfällt sie und die signierte Prüfsummenliste entscheidet allein. Sind die Sperrlisten der Zertifizierungsstelle
   nicht erreichbar, läuft das Update nicht; die neue Version lässt sich dann von Hand installieren.
   Ein zweiter Tipp auf „Jetzt aktualisieren“ (oder der Countdown) während Download, Prüfung oder Installation ändert
   nichts und ist kein Fehler.
6. Vor dem Start schreibt EmberDeck `updates/attempt.json` (Zielversion, Zeit, Zähler). Start der Engine mit
   `/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /NOCANCEL /LANG=… /ALLUSERS|/CURRENTUSER` passend zur Installationsart
   (aus dem Uninstall-Eintrag von Inno Setup in HKCU bzw. HKLM; die Ordnerregel nur als Rückfall). Ohne `/LOG`-Pfad:
   Die erhöhte Engine schreibt nicht in den benutzerbeschreibbaren Update-Ordner, Inno legt sein Protokoll („Setup Log …“)
   selbst im Temp-Ordner an. Bei „Für alle Benutzer“ fragt Windows einmal (UAC). Die Engine beendet EmberDeck,
   aktualisiert an Ort und Stelle und startet es wieder. Portable Kopien und Kopien mit eigenem Datenordner aktualisieren
   sich nicht selbst; sie zeigen den Hinweis mit Link.
   Ab 0.20.0: `/VERYSILENT` statt `/SILENT` (kein Setup-Fenster; die Oberfläche zeigt einen eigenen Update-Bildschirm)
   und **ohne** `runas`. Die Engine erhöht sich selbst (UAC) und kennt so weiter den angemeldeten Benutzer: EmberDeck
   startet danach ohne Adminrechte. Bis 0.19.0 lief die Engine schon erhöht und EmberDeck kam mit Adminrechten zurück,
   wo die Eigentümerprüfung der Discord-Pipe die Verbindung ablehnte.
7. Erfolgskontrolle: Beim nächsten Start vergleicht EmberDeck `attempt.json` mit der eigenen Version. Angekommen:
   Vermerk und Download werden gelöscht. Nicht angekommen (oder endet die Engine mit Fehler, während EmberDeck noch
   läuft): Die Version gilt als fehlgeschlagen (`failedVersion`), der Modus „Automatisch“ versucht sie nicht erneut, die
   Oberfläche nennt den Grund und „Jetzt aktualisieren“ führt den aufbewahrten, neu geprüften Installer als Reparatur
   aus. Eine neuere Version hebt das auf.

## Regeln

- Nur HTTPS, nur fest eingetragene Hosts (`api.github.com`, `github.com`, `objects.githubusercontent.com`,
  `release-assets.githubusercontent.com`) auf dem Standardport. Weiterleitungen folgt EmberDeck selbst und nur zu diesen
  Hosts (höchstens fünf).
- Download-Adressen müssen genau `https://github.com/<Repo>/releases/download/v<Version>/<Datei>` sein; die Release-Seite
  wird nur geöffnet, wenn sie im Repository liegt.
- Signierte Metadaten sind Pflicht; eine gültige TLS-Verbindung allein reicht nicht. Eine EmberDeck-Version ohne
  eingebauten Schlüssel installiert nichts.
- Fehler sichtbar melden, nie still auf eine unsichere Variante ausweichen.
- Umschaltbar in den Einstellungen (Automatisch, Manuell); abschalten lässt sich die Prüfung seit 0.32.0 nicht mehr
  (nur per Firewall). Die Abfrage enthält keine Profil- oder Nutzungsdaten (User-Agent `EmberDeck/<Version>`). Auch der automatische Modus installiert nur über dieselbe Prüfung und zeigt
  vorher den Countdown; ohne gültige Signatur läuft nichts.
- Der private Schlüssel liegt nur auf dem Release-PC (DPAPI, `.security-local/`), nie im Repository, in CI oder in Logs;
  Sicherung nur passwortgeschützt (`-ExportBackup`). Veröffentlicht wird nur mit gültiger Signatur (`Publish-Release.ps1`).

## Reserveschlüssel

Die App nimmt eine Signatur des aktiven Schlüssels (`PublicKey`) oder des Reserveschlüssels (`ReservePublicKey`) an.
Der Reserveschlüssel wird einmal erzeugt und nur offline aufbewahrt:

1. `powershell -File scripts/release/UpdateSigningKey.ps1 -NewReserve <Datei auf einem Wechseldatenträger>` erzeugt
   ihn, schreibt nur eine passwortgeschützte Sicherung (wie `-ExportBackup`) und trägt den öffentlichen Teil in
   `UpdateService.cs` ein. Auf dem Release-PC bleibt kein privater Teil.
2. Die nächste Version mit diesem Eintrag ganz normal veröffentlichen; ab dann akzeptieren alle aktualisierten Kopien
   beide Schlüssel.
3. Ist der aktive Schlüssel verloren oder kompromittiert: alten Schlüssel aus `.security-local/` entfernen, den
   Reserveschlüssel mit `-ImportBackup` einspielen, damit die nächste Version signieren (`-Sign` und `-Verify` prüfen
   gegen beide eingebauten Schlüssel) und in dieser Version einen neuen Reserveschlüssel eintragen; der kompromittierte
   Schlüssel fliegt aus `PublicKey` (der bisherige Reserveschlüssel wird `PublicKey`).

## Offene Punkte

- Der Reserveschlüssel ist vorbereitet, aber noch nicht erzeugt (`ReservePublicKey` leer): Bis dahin bedeutet ein
  verlorener oder kompromittierter Schlüssel eine Version, die alle einmal von Hand installieren (siehe docs/RELEASE.md).
- Releases sind nicht Authenticode-signiert. Die Herausgeberprüfung im Updater ist eingebaut (Schritt 5) und greift von
  selbst ab der ersten signierten Version; bis dahin entscheidet allein die signierte Prüfsummenliste.

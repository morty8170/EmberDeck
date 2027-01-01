# Datenschutz und Datenflüsse

English version: [PRIVACY.md](PRIVACY.md).

Diese Seite beschreibt, was EmberDeck speichert und wohin es Verbindungen aufbaut. Das meiste davon ist technisch
beschrieben. Die [anonymen Nutzungszahlen](#anonyme-nutzungszahlen) sind das Einzige, was EmberDeck an das Projekt
sendet, und das nur, solange sie eingeschaltet sind. Auf der letzten Seite einer Neuinstallation ist ihr Häkchen schon
gesetzt; nimm es heraus, wenn du sie nicht möchtest. Ihr Abschnitt nennt auch, wer verantwortlich ist, auf welcher
Grundlage, wie lange Daten bleiben, wer sie erhält und welche Rechte du hast.

## Grundsätze

- EmberDeck läuft lokal unter Windows. Es gibt kein Konto, keinen Cloud-Dienst für deine Daten, keine Absturzberichte
  an Dritte und keine Werbung. Das Einzige, was EmberDeck an das Projekt senden kann, sind
  [anonyme Nutzungszahlen](#anonyme-nutzungszahlen): eine zufällige Installations-ID und die Version, sonst nichts, und
  nur, solange sie eingeschaltet sind. Im Installer ist ihr Häkchen schon gesetzt, gesendet wird aber nichts, bevor du dort
  **Fertig** drückst; ohne Entscheidung wird nichts gesendet, und es gibt keine ID. Der einzige Server, den
  EmberDeck betreibt, ist ein freiwilliger lokaler in deinem eigenen Netz für die
  [Handy- und Tablet-Anzeige](#handy-und-tablet-freiwilliger-lokaler-server), standardmäßig aus.
- Verbindungen nach außen entstehen durch Funktionen, die du einrichtest, durch Programme, die bereits installiert und
  angemeldet sind (Claude Code, Codex, Steam-Cover), durch die Latenzmessung des Netzwerks, durch einen Speedtest, den
  du startest, durch die anonymen
  Nutzungszahlen (nur, solange sie eingeschaltet sind; die Community-Zahlen in EmberDeck werden ohne ID abgerufen) und durch die
  Update-Prüfung samt Download neuer Versionen (Tabelle unten).
- Zugangsdaten liegen nie im Profil oder in Exporten und erscheinen nicht in Logs, Diagnose- oder Problemberichten.

## Was lokal gespeichert wird

Standardordner `%LOCALAPPDATA%\EmberDeck` (Testkopien: eigener Ordner über `--data-dir`).

| Datei / Ordner | Inhalt | Schutz |
| --- | --- | --- |
| `profile.json`, `backups\`, `profiles\` | Layouts, Darstellung, Shortcuts (Pfade, Argumente), Widget-Einstellungen, Sicherungen | Benutzerprofil (NTFS-Rechte des Kontos) |
| `remote.json` | Nur mit der freiwilligen Handy- und Tablet-Anzeige: wie du EmberDeck nutzt (zweiter Bildschirm, Handy und Tablet, beides), ob der Server an ist, sein Port und ob du ihn gewählt hast, der gewählte Netzwerkadapter (seine Windows-Kennung, nur wenn du einen gewählt hast), ob es unsichtbar startet, ob die USB-Verbindung erlaubt ist und welches `adb` EmberDeck nutzt: der von dir gewählte Ordner oder der seines eigenen Downloads (`tools\platform-tools`), mit den SHA-256-Prüfsummen von `adb.exe` und seinen zwei DLLs; die Standardrechte für neue Geräte, ob die EmberDeck-App automatisch aktualisiert wird, sowie Marke und Kartenzähler der einmaligen Anhebung der Rechte. Nie Teil von `profile.json`, Exporten, Sicherungen oder Berichten | Benutzerprofil |
| `remote-grants.json` | Nur mit der freiwilligen Handy- und Tablet-Anzeige: die Standardrechte für neue Geräte und welchen Stand der Rechte der Datenordner kennt (damit die einmalige Anhebung nie zweimal läuft, auch nach dem Zurückgehen auf eine ältere Version). Kein Geheimnis. Nie Teil von `profile.json`, Exporten, Sicherungen oder Berichten | Benutzerprofil |
| `remote-devices.bin` | Nur mit der freiwilligen Handy- und Tablet-Anzeige: die gekoppelten Geräte mit Name, Art (Handy oder Tablet), Schlüssel, Rechten und Datenbereichen (und welchen Stand der Rechte die Liste kennt), Layout-Zuordnung, dem dafür gewählten Design und der Ausrichtung, die dieser PC zuerst zeigt, der zuletzt gemeldeten Plattform (iOS oder Android) und dem zuletzt gemeldeten Bildschirm (Größe, Größe und freie Ränder der Seite im Hoch- und im Querformat und ob Leisten eines Browsers um sie stehen), der letzten Client-Zeile des Geräts (zum Beispiel „app 1.0.0 · WebView 124“, nur zur Anzeige), der WLAN-Adresse des PCs, die die Android-App zuletzt über das Kabel bekam, und wann sie gekoppelt und zuletzt gesehen wurden | Windows DPAPI (nur dieses Konto auf diesem PC) |
| `tools\` | Nur auf deinen Wunsch, mit **Android-Werkzeug laden**, mit **Jetzt laden** unter **Gerät koppeln** oder wenn du die USB-Verbindung selbst erlaubst (**USB-Verbindung erlauben**) und kein `adb` gefunden wird: Googles Android SDK Platform-Tools für den USB-Modus (`tools\platform-tools`: `adb.exe`, seine zwei DLLs und Googles Hinweisdatei), geprüft und festgehalten wie [unten](#handy-und-tablet-freiwilliger-lokaler-server) beschrieben. Wird beim Deinstallieren entfernt | Benutzerprofil |
| `remote-files.json` | Nur wenn du einen anderen Ordner für Dateien von Handys und Tablets gewählt hast (Einstellungen → Handy & Tablet oder in den Einstellungen der Karte „Vom Handy“): dieser Ordner. Nie Teil von `profile.json`, Exporten, Sicherungen oder Berichten | Benutzerprofil |
| `tray-hint.txt` | Nur das Wort „shown“: Die einmalige Windows-Mitteilung, dass EmberDeck im Infobereich weiterläuft (Fenster geschlossen, während Handys und Tablets bedient werden), wurde gezeigt | Benutzerprofil |
| `home-assistant.json` | Adresse, gewählte Entitäten, Zustandsregeln und, falls du eines bestätigt hast, der SHA-256-Fingerabdruck des Zertifikats deines Home Assistant mit dessen Adresse | Benutzerprofil |
| `ha-token.bin` | Home-Assistant-Token, an die Adresse gebunden | Windows DPAPI (nur dieses Konto auf diesem PC) |
| Windows-Anmeldeinformationsverwaltung `EmberDeck/discord-id`, `discord-secret`, `discord-rpc-token`, `steamgriddb-key` | Discord-Anwendung und -Zugang, SteamGridDB-Schlüssel | Windows Credential Manager |
| Windows-Anmeldeinformationsverwaltung `EmberDeck/github-token`, `coingecko-key`, `twelvedata-key`, `steam-key`, `spotify-refresh` | Nur wenn eingerichtet: GitHub-Token, CoinGecko- und Twelve-Data-Schlüssel, Steam-Web-API-Schlüssel, Spotify-Zugang (Refresh-Token) | Windows Credential Manager |
| `steam.json`, `spotify.json`, `photos.json` | Von Hand eingetragene SteamID (sonst aus Steam gelesen), Spotify-Client-ID, für Bilderrahmen gewählte Ordner und Bilder | Benutzerprofil |
| `capture.json`, `captures.json`, `captures\` | Nur mit der Karte **Aufnahme**, den Aufnahme-Tasten der Ansichten Gaming und Discord oder einem Tastenkürzel dafür: deine Einstellungen (Ordner, Kopieren, Kürzel, wann die letzten Sekunden bereitgehalten werden, Qualität und Ton), zufällige Kennungen der gewählten Bildschirme mit deren Windows-Kennung und die zufälligen Kennungen der gekoppelten Geräte, die **Letzte 30 s** ihrer Gaming- oder Discord-Ansicht benutzen, damit der PC für sie Sekunden bereithält, sobald du Clips erlaubt hast; die letzten 24 Aufnahmen mit Pfad, Zeit und Größe; Vorschauen davon, bis 1920 Pixel breit. Mit **Letzte Sekunden bereithalten** (aus, bis du es einschaltest) hält EmberDeck das Bild eines ganzen Bildschirms und den Ton des PCs im Arbeitsspeicher, auch private Fenster und Nachrichten auf diesem Bildschirm und Stimmen aus Gesprächen; das Mikrofon wird nicht aufgenommen. Ein Zeichen in der Menüleiste und das Symbol im Infobereich zeigen, wann Sekunden bereitliegen. Geschrieben wird davon nichts, bis du tippst; Windows kann Arbeitsspeicher in seine Auslagerungsdatei verschieben. Sperren, Standby und Benutzerwechsel werfen es weg; nur ein Clip, für den du getippt hast und der sich nicht speichern ließ, wartet bis zu zehn Minuten. Die Screenshots und Clips selbst sind gewöhnliche PNG- und MP4-Dateien in den gewählten Ordnern (sonst `Bilder\EmberDeck` und `Videos\EmberDeck`) und bleiben dort, wenn du EmberDeck deinstallierst. Jeder Screenshot trägt den Vermerk „EmberDeck screenshot“ in der Datei, sonst nichts über dich oder deinen PC. EmberDeck lädt nichts hoch; einen Ordner, der mit OneDrive abgeglichen wird, lädt Windows hoch. Ein gekoppeltes Gerät bekommt weder Bild noch Ton, Namen oder Ordner; mit dem Recht **PC-Steuerung** kann es am PC eine Aufnahme auslösen, die letzten Sekunden ausschalten und, wenn sie am PC schon jemand erlaubt hat, wieder einschalten, über die Karte auf seinem Dashboard und auch ohne sie mit den Tasten **Letzte 30 s** und **Screenshot** seiner Gaming- und seiner Discord-Ansicht; es erfährt nur, wie die Tasten stehen und ob es geklappt hat | Benutzerprofil |
| `github-history.json` | Ein Wert pro Tag mit Sternen und Downloads der Repositories in deinen GitHub-Widgets | Benutzerprofil |
| `speedtest-history.json` | Erst nach einem Speedtest: die letzten 50 Ergebnisse, je mit Zeit, Download, Upload, Ping, Jitter, Ping unter Last, der Art der Verbindung (Kabel, WLAN oder Mobilfunk) und dem Messdienst (Cloudflare oder LibreSpeed). Keine IP-Adresse, kein Adapter- oder Netzwerkname, nichts von dem, was der Dienst über deinen Standort antwortet | Benutzerprofil |
| `notifications.json` | Verlauf der Meldungen (Titel, Text, Quelle). Mit eingeschalteten **Discord-Textkanälen** landen Erwähnungen und Direktnachrichten, die Discord meldet, hier als Meldung mit Discords Titel (meist der Absender) und bis zu 300 Zeichen Text | Benutzerprofil, Klartext |
| `pending-requests.json` | Offene Freigaben von Codex/Claude und für etwa 10 Minuten solche mit unklarem Ausgang: Agent, Sitzung, Projekt, Art der Anfrage, Zeit und eine kurze Zusammenfassung (Befehle und Dateipfade, höchstens etwa 2000 Zeichen). Die vollständige Anfrage (z. B. der Inhalt einer zu schreibenden Datei) bleibt nur im Arbeitsspeicher; nach einem Neustart stehen nur Anfragen unter 10 Minuten noch als **Ausgang unklar** da, ältere werden aus der Datei entfernt | Benutzerprofil, Klartext |
| `codex-managed.json` | Die letzten 50 aus EmberDeck gestarteten Codex-Aufgaben: Titel, Projektordner, Status, Plan, Token-Zahlen, Fehler und die letzte Ausgabe (bis 12 000 Zeichen), damit sie nach einem Neustart noch in der Liste stehen | Benutzerprofil, Klartext |
| `%USERPROFILE%\.claude\settings.json.emberdeck-*.bak` | Sicherung deiner Claude-Code-Einstellungen, angelegt bei jedem Eintragen oder Entfernen der EmberDeck-Hooks; nur die drei neuesten bleiben | Benutzerprofil |
| `emberdeck.log` | Fehlertyp, Bereich, Zeit, die Stelle in EmberDecks eigenem Code (bis zu drei Methodennamen, ohne Dateipfade) und bei einem fehlgeschlagenen Befehl dessen Name; eine Stufe, eine zufällige Sitzungsnummer je Programmlauf, eine Startzeile mit Version, Installationsart und Windows-Build sowie die Anzahl von Wiederholungen; bei Fehlern der Oberfläche zusätzlich eine kurze Beschreibung (höchstens 120 Zeichen, ohne Pfade und fremde Adressen, höchstens zehn pro Minute), sonst höchstens ein kurzes technisches Detail (Pfade, Benutzername, E-Mail-Adressen und tokenartige Zeichenfolgen entfernt); keine Prompts, Befehle oder Zugangsdaten. Wenn ein gekoppeltes Handy oder Tablet sich verbindet, etwas startet, eine PC-Aktion auslöst, die PC-Steuerung ändert, ein Mikrofon einschaltet, Discord bedient oder eine KI-Anfrage beantwortet: eine Zeile mit den ersten 8 Zeichen der zufälligen Kennung, die EmberDeck diesem Gerät gegeben hat, und der Art der Aktion (zum Beispiel `device AbCd1234: shortcut.start script`), nie Gerätename, Titel, Beschriftung, Pfad, Fenster oder Kanal. Höchstens 20 Zeilen pro Bereich und Minute (weitere werden nur gezählt); Logdateien, die älter als 14 Tage sind, werden gelöscht. Nach einem schweren Fehler eine Zeile mit den letzten Schritten von EmberDecks eigener Arbeit (nur eigene Namen und Zustände). Mit **Ausführliches Protokoll für die nächste Sitzung** (Einstellungen → Problem melden) schreibt EmberDeck mehr eigene Schritte, ohne fremde Texte, bis diese Sitzung endet (höchstens 24 Stunden); das Log beginnt dann erst bei 10 MB statt 2 MB eine neue Datei | Benutzerprofil |
| `verbose-log.json`, `running.marker` | Bis wann das ausführliche Protokoll an ist; Zufallsnummer, Startzeit und Version der laufenden Sitzung (damit der nächste Start ein normales von einem unerwarteten Ende unterscheiden kann) | Benutzerprofil |
| `usage-consent` | Deine Entscheidung zu den [anonymen Nutzungszahlen](#anonyme-nutzungszahlen): an, aus oder noch nicht entschieden; bei einer Entscheidung außerdem die Version des Textes, den du gesehen hast, wann sie fiel (UTC), wo (Installer, Frage, Einstellungen oder in 0.32.0 abgeschaltet; ein schon gesetztes Häkchen hat einen eigenen Namen) und die EmberDeck-Version, die ihn gezeigt hat. Nie Teil von `profile.json`, Exporten oder Sicherungen | Benutzerprofil |
| `usage-id` | Nur, solange die anonymen Nutzungszahlen eingeschaltet sind: die zufällige Installations-ID (32 Hexadezimalzeichen, aus nichts abgeleitet). Wird beim Ausschalten gelöscht; beim erneuten Einschalten entsteht eine neue | Benutzerprofil |
| `usage-off` | Nur ein Rest aus 0.32.0 (das Wort „off“: dort abgeschaltet). Der erste Start einer neueren Version hält es als „aus“ in `usage-consent` fest und löscht es | Benutzerprofil |
| `updates\` | Installer, Prüfsummenliste und Signatur einer neueren Version (im Hintergrund geladen oder von dir gestartet) sowie `attempt.json` (welche Version installiert werden sollte); entfernt, sobald diese Version läuft, für eine Reparatur behalten, wenn sie nicht ankam | Benutzerprofil |
| `backgrounds\`, `backgrounds.json`, `wallpaper-online.json` | Kopien gewählter Hintergrundbilder/-videos (bleiben, solange ein Profil, eine Tagessicherung oder ein aufbewahrtes unlesbares Profil sie nutzt, mindestens 24 Stunden), Pfad des Diashow-Ordners, IDs der Web-Wallpaper mit erlaubtem Online-Zugriff | Benutzerprofil |
| `artwork\`, `discord-icons\`, `media-last.json` | Spielcover, Discord-Symbole, zuletzt gespielte Medienquelle (Cache) | Benutzerprofil |
| `claude-bridge\`, `claude-hooks\`, `claude-limits-mcp.json` | Hook-Skripte und kurzlebige Plugin-Ordner für Claude Code | Benutzerprofil |
| `webview\` | Cache und Speicher der eingebetteten Oberfläche (WebView2) | Benutzerprofil |
| `taskbar-previous.txt` | Vorheriger Windows-Wert „Taskleiste auf allen Bildschirmen“ | Benutzerprofil |
| `discord-moved.json` | Fensterkennung, Prozess-ID und Startzeit eines von EmberDeck verschobenen Discord-Fensters, bis es zurückgelegt ist (damit ein Absturz es nicht „immer im Vordergrund“ lässt) | Benutzerprofil |
| `game-launch-confirmed.json` | Spiele, deren erratene Startdatei du bestätigt hast, mit dem Pfad dieser Datei | Benutzerprofil |
| `foreign-steps.json` | Nur, wenn du eine fremde Datei übernommen hast: welchen ihrer Aktionen du noch nicht zugestimmt hast, damit sie vor dem ersten Start fragen. Je ein nicht umkehrbarer Fingerabdruck (HMAC-SHA-256), keine Pfade, Tasten oder Texte; nach deinem Ja steht dort, dass du zugestimmt hast, und er verschwindet, sobald kein Profil und keine Sicherung die Aktion mehr enthält. Den Schlüssel dafür schützt Windows für dein Benutzerkonto (DPAPI) | Benutzerprofil |
| `sleep-volumes.json` | Nur während der Sleep-Timer die Musik ausblendet: die Lautstärke jeder App, die leiser wird, und ihr Ausgabegerät, geordnet nach der Audiositzungskennung von Windows (sie enthält den Programmpfad), damit die Lautstärken zurückgesetzt werden können. Nach dem Ausblenden gelöscht; bleibt nur liegen, wenn EmberDeck währenddessen endet, und wird dann beim nächsten Start genutzt und gelöscht | Benutzerprofil |
| `view-brightness.json` | Nur solange eine Ansicht mit eigener Panel-Helligkeit zu sehen ist (etwa ein dunkler Standby): die Windows-Gerätekennung dieses Monitors, seine Helligkeit von vorher und die von EmberDeck gesetzte, damit die frühere Helligkeit zurückkommen kann. Gelöscht, sobald sie zurück ist; bleibt nur liegen, wenn EmberDeck in so einer Ansicht endet, und wird dann beim nächsten Start genutzt | Benutzerprofil |
| `running.marker` | Die Prozessnummer des laufenden EmberDeck. Beim normalen Beenden gelöscht; liegt sie beim nächsten Start noch da, endete der letzte Lauf nicht normal | Benutzerprofil |

Ist der Spiele-Launcher „Console“ installiert (Ordner `%LOCALAPPDATA%\io.local.consolelauncher`), liest EmberDeck
dessen Spielebibliothek und Artwork-Cache nur lesend und kann dessen in der Windows-Anmeldeinformationsverwaltung
hinterlegte Discord-Anwendung mitbenutzen, solange keine eigene eingetragen ist.

Die Hardware-Details behalten etwa die letzte Stunde einer festen Auswahl von Hardware-Werten (Prozessor, Grafikkarte,
Arbeitsspeicher, Netzwerk-Raten und Ping) und der Bildrate eines laufenden Spiels nur im Arbeitsspeicher, nie auf der
Platte; sie beginnt mit jedem Start von EmberDeck neu. Die Top-Programme (Programmnamen mit Prozessoranteil, Arbeitsspeicher und Grafiklast) werden nur
gelesen, solange eine solche Ansicht offen ist, und nur bis zur nächsten Messung behalten; nie Pfade, Befehlszeilen
oder Fenstertitel.

Wann Codex und Claude Code gearbeitet, auf dich gewartet, etwas beendet oder angehalten haben, merkt sich EmberDeck zwei
Stunden lang, nur als Zeiten und nie mit einem Text der Aufgabe; nur im Arbeitsspeicher, nie auf der Platte, im Protokoll
oder in einem Fehlerbericht. Wer in einem Discord-Sprachkanal sitzt, in dem du nicht bist (Name, Bild, stumm oder taub),
fragt es die Discord-App auf deinem PC nur, solange etwas es zeigt, und vergisst es nach ein bis zwei Minuten; nur die
Bilder bleiben im Bilder-Cache (`discord-icons\`, Tabelle oben) wie die der Personen in deinen Gesprächen.

Für den **Audiomixer** sieht EmberDeck viermal pro Sekunde nach, wie laut jedes Programm mit laufendem Ton gerade ist.
Das ist eine Zahl je Programm, die Windows liefert, nie der Ton selbst; EmberDeck merkt sich nur, ob und wann etwas zu
hören war, für ein paar Minuten und nur im Arbeitsspeicher. Dass du ein Programm in EmberDeck stummgeschaltet hast, merkt
es sich, bis du es wieder laut stellst oder schließt, damit es im Mixer stehen bleibt; auch das nur im Arbeitsspeicher und
höchstens, bis EmberDeck endet. Um ein Gespräch zu erkennen, sieht es außerdem, ob ein Programm ein Mikrofon benutzt, nie
was das Mikrofon aufnimmt. Nichts davon wird gespeichert oder protokolliert.

**Akku-Abfragen.** Solange ein Widget **Akkus** zu sehen ist oder eines davon vor leeren Akkus warnt, liest EmberDeck die
Stände, die Windows kennt. Kennt Windows keinen, kann EmberDeck Akku-Abfragen an unterstützte Funkempfänger und Geräte an
diesem PC senden (Logitech, gelistete Razer-Mäuse, Flydigi-Controller, einige Funktastaturen): höchstens alle 5 Minuten,
solange das Widget zu sehen ist, und alle 30 Minuten für die Warnungen; ein Gerät, das nicht geantwortet hat, etwas
früher. Die Abfragen lesen nur den Stand und ändern keine Einstellung des Geräts. **Akkustand von Funkempfängern
abfragen** in den Einstellungen des Widgets schaltet sie ab. Nichts davon verlässt den PC.

**Die letzten Sekunden als Clip.** Nur wenn du für die Karte **Aufnahme** oder die Taste **Letzte 30 s** der Gaming- oder Discord-Ansicht den Schalter **Letzte Sekunden bereithalten**
einschaltest, hält EmberDeck das Bild eines ganzen Bildschirms und den Ton des PCs im Arbeitsspeicher, auch private Fenster und
Nachrichten auf diesem Bildschirm und Stimmen aus Gesprächen. Das Mikrofon wird nicht aufgenommen. Mit **Nur in Spielen** gilt das,
solange das Spiel läuft, auch wenn es minimiert ist, und bis zu zwei Sekunden länger. Solange Sekunden bereitliegen, steht auf jeder
Seite ein Zeichen in der Menüleiste, das zum Schalter führt; mit der Nutzung **Handy & Tablet** allein steht es oben im Fenster. Auf die Platte schreibt EmberDeck erst, wenn du tippst; Windows selbst kann Arbeitsspeicher in seine Auslagerungsdatei verschieben.
Sperren, Standby und Benutzerwechsel verwerfen, was bereitliegt; nur ein Clip, für den du getippt hast und der sich nicht speichern ließ, etwa weil
das Laufwerk voll ist, wartet bis zu zehn Minuten, auch über eine Sperre hinweg, bis du Clips am PC ausschaltest. Ein gespeicherter Clip ist eine gewöhnliche Videodatei im gewählten Ordner und
bleibt dort, wenn du EmberDeck deinstallierst. EmberDeck lädt nichts hoch; einen Ordner, der mit OneDrive abgeglichen wird, lädt
Windows hoch. Die Wahl gehört zu diesem PC und ist nie Teil eines Profils, eine fremde Datei kann sie also nicht einschalten. Das erste Ja gibst du immer am PC; danach kann ein gekoppeltes Gerät mit dem Recht **PC-Steuerung** sie aus- und wieder einschalten, mit einer Karte Aufnahme auf
seinem Dashboard oder, auch ohne sie, mit der Taste seiner Gaming- oder Discord-Ansicht. Dein Profil merkt sich nur, dass du die Taste der Gaming-Ansicht am PC benutzt hast; das reist nie
mit einer Datei, weder beim Teilen eines Profils noch beim Importieren. Bringt eine
Datei eine Clip-Taste mit, während du keine eigene nutzt, geht eine von früher eingeschaltete Wahl aus, und das nächste Tippen fragt dich wieder.

Claude-Code-Sitzungen (Titel = Anfang der Aufgabe, Projektordner, gekürzte Ausgabe und bei Aufgaben aus EmberDeck, was du
und Claude geschrieben habt, höchstens die letzten 60.000 Zeichen) liegen nur im Arbeitsspeicher; aus EmberDeck gestartete
Codex-Aufgaben stehen in `codex-managed.json` (siehe oben). Öffnest du ein Codex-Gespräch, liest EmberDeck es aus Codex und
speichert nichts davon. Nur im Arbeitsspeicher liegen auch
Discord-Nachrichten, Nachrichten-Einträge, Kurse, Steam-Freunde und Spotify-Listen. Der Text der Widgets **Notizen**
und **Checkliste**, Feed-Adressen, beobachtete Symbole, GitHub-Repositories und von Hand hinzugefügte Spiele sind
Widget-Einstellungen: Sie stehen in `profile.json`, in dessen Sicherungen und in einem Profil-Export. Bilder im
Bilderrahmen bleiben, wo sie sind; EmberDeck zeigt sie nur der eigenen Oberfläche und nur aus den gewählten Ordnern
und Dateien.
Eine im Terminal gestartete Claude-Aufgabe wird direkt an Claude übergeben und nicht als Datei abgelegt.

Das Setup schreibt ein eigenes Protokoll nur, wenn ein optionaler Schritt oder das Aufräumen fehlschlägt:
`EmberDeck-Setup-errors-<Zeit>.log` im Temp-Ordner von Windows (`%TEMP%`), je Fehler eine Zeile mit Zeit, Schritt,
Fehlerart und Fehlercode, ohne Meldungstext, Pfade oder Namen. Das eigene Protokoll von Inno Setup
(`Setup Log <Datum>.txt`, gleicher Ordner) nennt den Installationsordner.

Codex und Claude Code melden sich selbst an. EmberDeck startet das nur auf deinen Klick: Es öffnet die Seite von OpenAI, die
Codex nennt, oder ein Fenster mit der eigenen Anmeldung von Claude Code, und sieht oder speichert nie ein Passwort, einen
Schlüssel oder ein Token. Der Einmalcode, den Codex stattdessen nutzen kann, steht nur am Panel, in keiner Datei, keinem Log,
keinem Bericht und auf keinem Handy oder Tablet.

Außerhalb des Datenordners schreibt EmberDeck in diesen Fällen:

- `%USERPROFILE%\.claude\settings.json`: Hooks und Statuszeile für die Claude-Anzeige (nur, wenn du sie einschaltest: Einstellungen →
  KI-Agenten → „Gespräche hier zeigen“), vorher wird eine Sicherung `settings.json.emberdeck-<Zeit>.bak` angelegt
  (nur die drei neuesten bleiben, weil die Datei Zugangsdaten enthalten kann). Abschalten entfernt nur EmberDecks Einträge.
  Nur wenn du **Freigaben hier beantworten** einschaltest (Standard aus), kommt ein
  weiterer Hook dazu: Er schickt bei einer Freigabeanfrage Sitzungs-ID, Projektordner, Werkzeugname und die Eingabe
  des Werkzeugs (zum Beispiel den Befehl) an EmberDeck auf diesem PC, über eine Pipe, die nur dein Windows-Konto
  öffnen kann. Die Anfrage liegt wie jede andere Freigabe in `pending-requests.json`; sonst wird nichts von Claude
  weitergegeben (kein Transkript, kein Prompt).
- Windows-Autostart (`HKCU\…\Run`), solange **Mit Windows starten** eingeschaltet ist. Auf der letzten Seite einer
  Neuinstallation ist das Häkchen dafür schon gesetzt und gilt mit **Fertig**, nur für die angemeldete Person; nimm es
  heraus, oder schalte den Autostart später in den Einstellungen aus. Ein Update, eine Reparatur, eine stille Installation
  und eine Neuinstallation über behaltene Daten schalten ihn nie ein.
- Installation für alle Benutzer: EmberDeck-Dienst (`EmberDeck CPU-Sensor`, LocalSystem). Er liest die CPU-Temperatur und
  zählt, solange EmberDeck danach fragt, die Bilder pro Sekunde laufender Programme (Grafik-Ereignisse von Windows). Er gibt
  nur Prozessnummern und Bildzahlen über eine lokale Verbindung an angemeldete Benutzer weiter; nichts verlässt den PC.
- Nur mit der freiwilligen Handy- und Tablet-Anzeige: die Windows-Firewall-Regel **EmberDeck Remote Display**
  (TCP-Port `47823` oder der stattdessen benutzte, privates Profil, nur lokales Subnetz, nur EmberDecks Programm). EmberDeck
  legt sie nach **Freigeben** und einer Windows-Abfrage an; der Installer legt sie an, wenn du für alle Benutzer
  installierst und ein Handy oder Tablet wählst. Das Deinstallieren entfernt sie (siehe
  [unten](#handy-und-tablet-freiwilliger-lokaler-server)).

## Verbindungen nach außen

| Ziel | Wann | Was wird übertragen |
| --- | --- | --- |
| `speed.cloudflare.com` (Speedtest-Server von Cloudflare) | Nur wenn du in der Netzwerk-Ansicht der Hardware-Details einen Speedtest mit dem Messdienst **Cloudflare** (Standard) startest (**Speedtest starten**), am PC oder von einem Handy oder Tablet, das bedienen darf; nie von selbst oder nach Zeitplan. Bei einer Verbindung, die Windows als getaktet zählt, fragt EmberDeck vorher | Kleine Anfragen für die Latenz, dann Downloads und Uploads von Fülldaten (die Grenze richtet sich nach der gemessenen Geschwindigkeit: etwa 50 MB hinunter und 25 MB hinauf bei langsameren Leitungen, bis zu etwa 250 MB hinunter und 100 MB hinauf bei schnellen, also höchstens etwa 350 MB; oft weniger, weil der Test endet, sobald die Geschwindigkeit stabil ist). Cloudflare sieht deine IP-Adresse und die Messung, und seine Antworten nennen deinen ungefähren Standort; EmberDeck liest und behält das nicht, sondern nur das Ergebnis ([gespeichert](#was-lokal-gespeichert-wird)). Nur öffentliche Adressen, keine Cookies, keine Kompression |
| `fra.speedtest.clouvider.net` (ein öffentlicher LibreSpeed-Server in Frankfurt, betrieben vom Hosting-Unternehmen Clouvider) | Nur wenn du unter **Messdienst** selbst **LibreSpeed** gewählt hast und dann einen Test startest, am PC oder von einem Handy oder Tablet, das bedienen darf. Die Wahl gilt, bis EmberDeck beendet wird; EmberDeck wechselt nie von selbst zu diesem Server, auch nicht, wenn Cloudflare eine Messung ablehnt | Dieselben kleinen Anfragen und Fülldaten wie oben, mit derselben Grenze (höchstens etwa 350 MB). Clouvider sieht die IP-Adresse des PCs, die Zeit und die Datenmenge. EmberDeck fragt den Server sonst nichts (keine Abfrage deiner Adresse oder deines Anbieters, keine Serverliste, keine Telemetrie) und schickt ihm das Ergebnis nicht. HTTPS, nur öffentliche Adressen, keine Weiterleitungen, keine Cookies, keine Kompression |
| Deine Home-Assistant-Instanz (eingetragene Adresse) | Home Assistant verbunden | Token, Abfragen von Zuständen und Ereignissen, Umschalten von Entitäten. Bei `http://` unverschlüsselt im lokalen Netz (die Oberfläche weist darauf hin). Mit `https://` und eigenem Zertifikat von Home Assistant geht der Token erst raus, nachdem du dessen Fingerabdruck bestätigt hast; **Zertifikat prüfen** liest nur das Zertifikat und sendet nichts |
| `1.1.1.1` (Cloudflare, ICMP-Ping; unter Einstellungen → Darstellung → Formate → **Ping-Ziel** änderbar auf `8.8.8.8`, `9.9.9.9` oder eine eigene IP-Adresse) und dein Router | alle 5 Sekunden, nur solange ein Ping angezeigt wird (Netzwerk-Widget, der Ping in der Gaming-Ansicht oder ein gebautes Widget mit Ping-Wert); sonst nie | ein Ping ohne Inhalt; misst Latenz und Paketverlust |
| `api.open-meteo.com`, `geocoding-api.open-meteo.com` | Wetter-Widget | gewählter Ort bzw. Koordinaten |
| `discord.com` (OAuth) und Discord Desktop (lokale Pipe) | Discord eingerichtet | Client-ID und -Secret für den Zugang; Steuerbefehle nur lokal an Discord. Außerdem fragt EmberDeck die Discord-App nach deiner Serverliste, nur um auf dem PC zu sehen, ob du schon auf dem EmberDeck-Community-Server bist; im Profil bleibt nur, dass die Einladung erledigt ist |
| `cdn.discordapp.com` | Discord-Symbole | Abruf öffentlicher Bilder |
| `www.steamgriddb.com` und seine Bildserver | Spielebibliothek und laufendes Spiel, nur mit eigenem Schlüssel, für Spiele ohne gespeichertes Bild | dein SteamGridDB-Schlüssel mit den Titeln von Spielen aus anderen Launchern (Suche), deren SteamGridDB-IDs und den App-IDs der Steam-Spiele, für die weder der lokale Steam-Cache noch Steams Bildserver ein Bild hat. Gefundene Bilder bleiben auf diesem PC |
| `cdn1.epicgames.com`, `cdn2.unrealengine.com` (Bildserver von Epic) | Spielebibliothek und laufendes Spiel mit Spielen aus dem Epic Games Launcher, einmal je Spiel, für das noch kein Bild gespeichert ist | Abruf des öffentlichen Covers und des breiten Bildes, deren Adressen der Launcher in seinen eigenen Dateien auf diesem PC nennt; ohne Konto, Schlüssel und Cookies. Epics Server sehen deine IP-Adresse und welche Bilder abgerufen werden. Die Bilder bleiben auf diesem PC |
| `cdn.cloudflare.steamstatic.com` | Spielebibliothek (Steam-Spiele) | Steam-App-IDs; Abruf öffentlicher Cover |
| Anthropic über die installierte Claude-CLI | Claude angemeldet: wenn du die Limits aktualisierst, und nur mit eingeschaltetem **Limits von selbst aktualisieren** (Standard aus) alle 15 Minuten, solange ein Limits- oder Agent-Widget, die Ansicht **Development** oder das KI-Center offen ist | eine minimale Anfrage („.“, kleines Modell, ohne Werkzeuge), nur um die Kontingent-Anzeige zu aktualisieren; selbst gestartete Aufgaben mit deinem Text |
| Microsofts Paketquelle für winget und die Adressen, die sie nennt (Veröffentlichungen von OpenAI auf GitHub, `downloads.claude.ai`) | nur wenn du EmberDeck Codex oder Claude Code installieren lässt: Die Paketverwaltung von Windows läuft dann in einem eigenen Fenster | was winget bei jeder Installation überträgt; EmberDeck fügt nichts hinzu |
| `auth.openai.com`, `chatgpt.com` in deinem Browser oder die Anmeldeseite von Claude Code | nur wenn du auf Anmelden bei Codex oder Claude Code klickst; die Anmeldung gehört zu diesem Programm, nicht zu EmberDeck | was du auf dieser Seite eingibst; EmberDeck sieht nichts davon |
| Codex (lokaler App-Server der installierten CLI) | Codex installiert und angemeldet: beim Start, bei **Aktualisieren** und jede Minute nur, solange ein Agent- oder Limits-Widget, die Ansicht **Development** oder das KI-Center zu sehen ist oder eine eigene Aufgabe läuft | wie bei der normalen Codex-Nutzung |
| `api.github.com` | alle 30 Minuten, solange EmberDeck läuft, und bei „Jetzt suchen“ ([Update-Prüfung](#update-prüfung)) | Abfrage des neuesten Releases von `morty8170/EmberDeck`; die Anfrage nennt die EmberDeck-Version (`User-Agent: EmberDeck/<Version>`) und, wie jede Verbindung, deine IP-Adresse |
| `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | sobald die Update-Prüfung eine neuere Version findet: von selbst im Hintergrund, in beiden Update-Modi („Automatisch“ und „Manuell“); erneut auf „Jetzt aktualisieren“, falls der Hintergrund-Download fehlschlug. Nie in Kopien mit eigenem Datenordner | Download von Silent-Installer, `SHA256SUMS.txt` und `SHA256SUMS.txt.sig` des Releases |
| `emberdeck-stats.emsoc-afcd4d.workers.dev` (ein Cloudflare Worker des EmberDeck-Projekts): `/v1/ping`, `/v1/forget` | nur, solange die anonymen Nutzungszahlen eingeschaltet sind (**Anonyme Nutzungszahlen senden**): etwa 1 Minute nach dem Start bzw. nach dem Einschalten, danach alle 30 Minuten, solange EmberDeck läuft; beim Ausschalten noch einmal ([Details](#anonyme-nutzungszahlen)) | eine zufällige Installations-ID und die EmberDeck-Version, sonst nichts; beim Ausschalten nur die ID mit der Bitte, ihren Eintrag zu löschen. Wie jede Verbindung zeigt sie Cloudflare beim Transport deine IP-Adresse |
| `emberdeck-stats.emsoc-afcd4d.workers.dev/v1/community` | ob die Nutzungszahlen an oder aus sind: solange EmberDecks Frage danach oder **Einstellungen → Hilfe & Info** zu sehen ist; höchstens alle 5 Minuten (nach einem Fehlschlag jede Minute) | nichts über dich: ein einfacher Abruf der [Community-Zahlen](#die-community-zahlen), ohne ID, Cookies oder Version (User-Agent `EmberDeck`); wie jede Verbindung zeigt sie Cloudflare beim Transport deine IP-Adresse |
| `api.github.com`, `github.com`, `avatars.githubusercontent.com` | ein Widget **GitHub** ist sichtbar oder du nutzt **Fehler melden oder Funktion wünschen** | Abfragen der eingetragenen Repositories (mit deinem Token, falls hinterlegt). Ein Issue entsteht erst nach Vorschau und Bestätigung; ohne Token öffnet sich das Formular von GitHub im Browser |
| deine Feed-Adressen und die Bildadressen ihrer Einträge | ein Widget **Nachrichten** ist sichtbar (Bilder nur mit **Vorschaubilder**) | einfache Abrufe der Feeds und Bilder. Adressen, die aus einem Feed stammen, dürfen nie dein lokales Netzwerk erreichen |
| `api.coingecko.com`, `api.twelvedata.com` | ein Widget **Kurse** ist sichtbar, und einmal beim Speichern eines Schlüssels mit **Speichern und prüfen** | beobachtete Symbole und Währung; deine Schlüssel, falls hinterlegt. Beim Speichern eine Testanfrage nur mit diesem Schlüssel |
| `api.steampowered.com`, Steams Avatar-Server | ein Widget **Steam-Freunde** ist sichtbar oder die Spielebibliothek mit Steam-Schlüssel | Web-API-Schlüssel und SteamID, um Freundesliste und eigene Spiele zu lesen |
| `accounts.spotify.com`, `api.spotify.com`, Spotifys Bildserver | Spotify verbunden, und solange eine Medienansicht am PC, Handy oder Tablet Spotify zeigt oder die Spotify-Bibliothek offen ist; ein Handy oder Tablet, das eine Medienansicht öffnet, fragt außerdem einmal, ob das Konto antwortet | Anmeldung (PKCE), Zugangstoken und die Abfragen, was gerade läuft, nach dessen großem Cover, ob es in deinen Lieblingssongs ist und was als Nächstes kommt, dazu für Bibliothek, Suche oder Gerät, die du nutzt. Nur während der Anmeldung wartet EmberDeck auf deinem PC unter `127.0.0.1:43819` |
| Discord Desktop (lokale Pipe) | **Discord-Textkanäle** eingeschaltet und die Karte offen | Abfragen von Servern, Kanälen und Nachrichten; an Discords Server sendet EmberDeck dafür nichts außer dem Zugangsabruf wie oben |
| `dl.google.com` (Googles Android-SDK-Repository) | nur, wenn du unter **Einstellungen → Handy & Tablet → Per USB (Android)** auf **Android-Werkzeug laden** bzw. **Werkzeug aktualisieren** oder unter **Gerät koppeln** auf **Jetzt laden** tippst oder die USB-Verbindung an einer der beiden Stellen selbst erlaubst und kein `adb` gefunden wird; nie von selbst (dass der Schalter von Anfang an an ist, lädt nichts), nie bei ausgeschaltetem Schalter | Download von Googles Repository-Liste und der Android SDK Platform-Tools für Windows (ca. 8 MB; Größe, Prüfsumme und Googles Signatur geprüft). Wie jede Verbindung zeigt sie deine IP-Adresse; über dich oder deine Geräte wird nichts gesendet |
| **Eingehend:** gekoppelte Handys und Tablets im eigenen Netz, an TCP-Port `47823` dieses PCs (oder dem stattdessen benutzten) | nur mit eingeschalteter freiwilliger Handy- und Tablet-Anzeige, solange das Netzwerk Privat ist | die Daten, die das Gerät zeigen darf, und die Befehle, die es geben darf, wie [unten](#handy-und-tablet-freiwilliger-lokaler-server) beschrieben; unverschlüsselt (HTTP). Nichts geht ins Internet |
| **Eingehend über dein privates VPN:** deine eigenen Geräte in deinem Tailscale-Netz, an denselben TCP-Port an der Adresse dieses PCs in diesem Netz | nur mit eingeschaltetem freiwilligem [Fernzugriff](remote-access.md) (**Auch unterwegs erreichbar**, standardmäßig aus) und seiner eigenen Firewall-Regel | dasselbe wie bei der Handy- und Tablet-Anzeige im WLAN; HTTP innerhalb des VPN, das die Verbindung verschlüsselt. EmberDeck selbst baut keine Verbindung zu Tailscale auf |
| **Nur lokal:** `127.0.0.1:47823` (USB-Modus) und der `adb`-Server unter `127.0.0.1:5037` | nur mit eingeschalteter freiwilliger Handy- und Tablet-Anzeige und **USB-Verbindung erlauben** (an, solange du es nicht ausschaltest): ein zweiter Listener an der eigenen Loopback-Adresse dieses PCs für das Handy am Kabel (über `adb reverse`), egal wie Windows das Netzwerk führt, und, wenn auf diesem PC ein `adb` gefunden wird, der `adb`-Server, den EmberDeck startet, wenn keiner läuft | Nichts verlässt den PC: Die Anfragen des Handys kommen über das USB-Kabel. Andere Programme auf diesem PC erreichen beide Adressen; der Listener verlangt trotzdem den Schlüssel eines gekoppelten Geräts oder eine am PC bestätigte Kopplung |
| `go.microsoft.com` | nur im Setup, wenn WebView2 fehlt und du „Jetzt installieren“ wählst | Download des Microsoft-Installers |
| `github.com` (Release von `namazso/PawnIO.Setup`) | nur im Setup „Für alle Benutzer“ auf PCs mit Intel- oder AMD-Ryzen-Prozessor, wenn der Treiber für die CPU-Temperatur fehlt (standardmäßig an; du kannst es unter „Optionen“ ausschalten) | Download des offiziellen PawnIO-Installers (Version 2.2.0, Prüfsumme und Signatur geprüft) |

## Handy und Tablet (freiwilliger lokaler Server)

Das ist standardmäßig aus. Wenn du es einschaltest (in der Einrichtung oder unter **Einstellungen → Handy & Tablet**),
nimmt EmberDeck Verbindungen aus deinem eigenen Heimnetz an. Beschrieben ist es in
[Handy und Tablet als Anzeige](phone-and-tablet.de.md).

- **Wo es lauscht:** an einer privaten Adresse eines echten Netzwerkadapters (nie eines VPN- oder virtuellen Adapters)
  und einem Port (Standard `47823`), nur solange Windows das Netzwerk als **Privat** führt; sonst stoppt es binnen
  5 Sekunden. Bekommt der PC eine neue Adresse, zieht der Server dorthin um, und die Einstellungen sagen, dass
  iPhone und iPad ein neues Symbol und eine neue Kopplung brauchen und ein Android-Handy einmal ans Kabel muss. Eine Windows-Firewall-Regel **EmberDeck Remote Display** erlaubt
  diesen TCP-Port nur für das private Profil und das lokale Subnetz, nur für EmberDecks Programm. EmberDeck legt sie
  nach deiner Bestätigung an (oder der Installer bei „für alle Benutzer“, wenn du „Handy & Tablet“ gewählt hast).
- **Die Seite im Browser:** Der Browser eines Handys oder Tablets darf EmberDecks Seite behalten (Startseite, Skripte und
  Manifest, keine deiner Daten). Das soll das Symbol auch dann öffnen, wenn der PC aus ist. Ein Foto des
  Kopplungscodes wird auf dem Gerät gelesen und nie verschickt.
- **Keine Verschlüsselung:** Die Verbindung ist einfaches HTTP im Heimnetz, auch wenn ein Handy statt der
  Live-Verbindung die langsamere HTTP-Verbindung nutzt (Safari). Kopplung und jeder Befehl sind signiert, aber den
  Inhalt, den das Handy zeigt, kann mitlesen, wer deinen WLAN-Verkehr lesen kann.
- **Was ans Gerät geht:** Ein Gerät bekommt nur, was es zeigt, als feste Liste erlaubter Daten (eine Allowlist, keine
  Kopie von EmberDecks Zustand), zugeschnitten auf die **Datenbereiche**, die du für dieses Gerät erlaubst (System,
  Medien, Wetter, Spiele, Smart Home, KI-Agenten, Kalender, Notizen, Fotos, Meldungen, Discord-Sprachkanal,
  Steam-Freunde, Fenster). Einstellungen, Zugangsdaten, Tokens, Dateipfade und das Profil selbst werden nie gesendet.
  KI-Agenten erscheinen mit ihrem Zustand, der Zahl ihrer Sitzungen, den Zeiten, in denen sie in den letzten zwei Stunden
  gearbeitet oder gewartet haben, samt Ausgang (nie, welche Aufgabe es war), und ihrem 5-Stunden- und Wochenlimit (nie
  Tarif, Guthaben oder Konto); die offenen Anfragen eines Agenten (Befehl, Datei oder Adresse, Grund, Projektordner) gehen
  nur an ein Gerät mit dem Recht **KI-Freigaben**. **Discord-Sprachkanal** sendet die Personen im Gespräch des PCs, Name und
  Logo des Servers, auf dem es stattfindet (auch wenn er nicht zu deinen Favoriten gehört), und zu einem anderen Sprachkanal, den das Gerät bekommen hat, wer darin sitzt: Name, Bild, stumm oder taub; zusammen mit **Medien** auch, welches Mikrofon des PCs Discord nutzt, als Stellvertreter und ohne Namen. Deine übrigen Discord-Server (Name und Bild) und die Sprachkanäle und Bühnen
  eines Servers, den du öffnest (Name), gehen nur an ein Gerät mit dem Recht **Discord bedienen** und dem Datenbereich
  **Discord-Sprachkanal**, und zwar dann, wenn du dort einen Kanal suchst; Discords eigene Kennungen, Textkanäle, Themen
  und Nachrichten nie. **Meldungen** sendet Titel, Text und Quelle der Meldungen von EmberDeck nur zusammen mit dem
  eigenen Datenbereich der Quelle; Meldungen von Windows und von EmberDeck selbst, Texte mit einem Pfad, einer Adresse
  oder einem Token und alle Bilder bleiben am PC. Damit erfährt die Ansicht Standby des Geräts auch, wann die
  Küchentimer enden, die am PC laufen, und wie lang sie sind, nie ihren Namen (Timer auf den eigenen Seiten des Geräts
  kommen wie bisher ohne diesen Bereich). **Steam-Freunde** sendet, wer online ist und was gespielt wird, mit
  den Favoriten; **Fenster** sendet die Titel offener Fenster für einen Fensterwechsler auf dem Dashboard des Geräts
  und, nur zusammen mit **System** und solange eine Hardware-Detail-Ansicht offen ist, die Namen der Programme mit der
  meisten Prozessor-, Speicher- und Grafiklast (Programmnamen verraten wie Fenstertitel, was jemand tut). Zu **Medien**
  gehören die in Windows offenen Player, bekannte Musik-Apps mit Namen, damit du am Gerät einen wählen kannst, und die
  Programme im Audiomixer: Name, Symbol, Lautstärke und ob sie eben zu hören waren, und die Namen derer, die
  du in einem Mixer behalten oder aus ihm fernhalten willst, aber nie, dass ein Programm das Mikrofon benutzt, und welches
  dein Spiel ist, nur zusammen mit **Spiele**. Monitore,
  Fenster, Anfragen und Discords Server und Kanäle werden nur über Platzhalter benannt, die nur diese Sitzung nutzen
  kann. Bilder wie Album-Cover und Spielgrafiken kommen über Adressen, die nur diese Sitzung nutzen kann.
  **Standardmäßig bekommt ein neues Gerät jeden Datenbereich** (in Installer und Kopplungsdialog lässt sich **Alle
  Datenbereiche** ausschalten; dann bekommt es System, Medien, Wetter, Spiele, Smart Home und KI-Agenten oder die
  Bereiche, die du als Standard gewählt hast; in Einrichtung und Einstellungen hat jeder Bereich seinen eigenen
  Schalter). Videos und Web-Wallpaper werden nicht gesendet.
- **Datenbereich System:** Gesendet werden Modellnamen von Prozessor, Grafikkarte, Arbeitsspeicher und Laufwerken, der
  belegte Arbeits- und Grafikspeicher, Laufwerksbuchstaben und die Art der Netzwerkverbindung (WLAN oder Kabel). Sensor-Kennungen
  behalten ihren Aufbau aus festen Wörtern und kleinen Zahlen (zum Beispiel `/gpu-nvidia/0/load/0`), damit die
  Hardware-Karte Prozessor, Grafikkarte und Arbeitsspeicher unterscheiden kann; ein Gerätepfad oder Laufwerksbuchstabe
  darin wird durch einen zufälligen Platzhalter ersetzt. Die Hardware-Details senden außerdem die letzte Stunde der
  Hardware-Werte (die der Bildrate eines Spiels nur zusammen mit **Spiele**), den Fortschritt des Speedtests und seine gespeicherten Ergebnisse (Zeit, Raten, Ping, Kabel, WLAN
  oder Mobilfunk). Namen, die du deinen Laufwerken gegeben hast, der Name deiner
  Netzwerkverbindung (WLAN-Name) und die Namen von Akku-Geräten (oft Bluetooth-Namen) werden nie gesendet; die
  Akku-Karte am Gerät nennt sie nach ihrer Art (Maus, Tastatur, Headset, Controller …).
- **Was ein Gerät darf:** standardmäßig alles, solange du in Installer, Einrichtung oder Kopplungsdialog nicht weniger
  wählst; eingestellt und geändert nur am PC (**Handy & Tablet → Gerät → Einstellungen → Rechte** und **Einstellungen →
  Handy & Tablet → Standardrechte für neue Geräte**). Die Rechte: **Bedienen** (Musik samt Spotify, Lautstärke und
  Stummschalten, Audiogerät, Sleep-Timer, Starten und Abbrechen des Speedtests am PC, Aufgaben hinzufügen und abhaken
  und Notizen hinzufügen, wenn der Datenbereich Notizen an ist, sowie Lichter, Schalter, Eingabe-Schalter, Ventilatoren,
  Abdeckungen und Mediaplayer in Home Assistant), **Home-Assistant-Skripte und Szenen**, **Programme und Shortcuts
  starten** (jede Art gespeicherter Shortcut-Kachel, eigene Widgets, Spiele, Musik-Apps, Steam), **PC-Aktionen**
  (Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu starten, Herunterfahren), **PC-Steuerung**
  (Monitorhelligkeit, Nicht stören, Energieplan, OLED-Schutz, Küchentimer, Fenster nach vorne holen, HDR, Aufnahme),
  **Discord bedienen** (Mikrofon, Ton, eine Person im Gespräch nur für den PC stummschalten,
  deine Server und ihre Sprachkanäle ansehen, einem Kanal beitreten oder ihn verlassen, Lieblings-Sprachkanäle merken und entfernen), **KI-Freigaben**
  (Anfragen von Claude Code und Codex annehmen oder ablehnen) und **Dateien an den PC senden** (Fotos und andere Dateien,
  nur in einen eigenen Ordner). Ob der PC die Mitteilungen eines Handys zeigt, gehört nicht dazu: ein eigener Schalter je
  Gerät, aus, bis du ihn einschaltest, in keinem Standard und von keinem Update eingeschaltet. Ohne **Bedienen** sieht ein Gerät nur zu (**Nur
  ansehen**). Der PC zeigt keine Windows-Mitteilung, wenn ein Gerät etwas auslöst, auch nicht beim Einschalten des
  Mikrofons. Starts, PC-Aktionen, PC-Steuerung (Helligkeitsregler und der Knopf **Eine Minute mehr** des Timers
  gebündelt innerhalb von 30 Sekunden), Discord-Aktionen, Antworten auf KI-Anfragen, neue Aufgaben, Haken und Notizen,
  das Einschalten eines Mikrofons sowie Bausteine eigener Widgets, die ein Audioprofil, das Mikrofon, den Sleep-Timer
  oder Smart Home schalten, hinterlassen stattdessen eine Zeile im lokalen `emberdeck.log`, mit gekürzter zufälliger
  Gerätekennung und nie mit einem Namen oder einem Text; Musik, Lautstärke, Stummschalten, Audiogerät, das Ansehen von
  Discord-Servern und ihren Kanälen sowie Sleep-Timer und Smart Home aus ihren eigenen Widgets hinterlassen keine. Soll
  ein Gerät etwas nicht dürfen, nimm ihm am PC das Recht oder entferne es. Über WLAN gehen diese Befehle wie alles dort
  unverschlüsselt. Der erste Start der Version, die diese Rechte brachte, hat jedem gekoppelten Gerät einmalig alle
  gegeben und das gesagt; **Dateien an den PC senden** kam später und ging nur an Geräte, die alles durften. Nie vom Gerät: Einstellungen, alles andere im Profil, Zugangsdaten, Updates (außer eines zu
  installieren, das am PC bereitliegt), Dateien (außer welche mit diesem Recht zu senden), Kopplung und Rechte; keine Thermostate, Schlösser, Alarmanlagen oder
  Kameras.
- **Was ein Handy schickt:** Dateien kommen nur in einen Ordner auf diesem PC (`Downloads\EmberDeck`, solange du keinen
  anderen wählst), als von außen gekommen markiert, und bleiben dort, bis du sie löschst; EmberDeck öffnet keine. Die kleinen
  Bilder der Karte „Vom Handy“ entstehen im Arbeitsspeicher, solange eine Karte sie zeigt. Mitteilungen eines Handys liegen nur
  im Arbeitsspeicher, höchstens 32 je Handy und höchstens 24 Stunden: nie auf der Festplatte, im Protokoll, in einem
  Problembericht, einem Export oder auf einem anderen Gerät. Ist Windows gesperrt oder sein Zustand unbekannt, zeigt die Karte
  nur App-Namen und Anzahl. Sie sind weg, sobald du EmberDeck beendest, das Recht entziehst, das Gerät entfernst oder die
  Handy- und Tablet-Anzeige ausschaltest.
- **Die eigenen Rechte des Geräts:** Beim Verbinden erfährt ein Gerät seinen am PC gespeicherten Namen und was es darf
  (seine Rechte und Datenbereiche), damit es sie im Geräte-Blatt zeigen und sagen kann, wo am PC etwas Abgelehntes
  freigegeben wird. Nichts über andere Geräte. Im WLAN ist der Name wie alles dort
  mitlesbar; ein Gerätename ohne deinen echten Namen ist deshalb sinnvoll.
- **Was wo liegt:** die Servereinstellungen in `remote.json` und die gekoppelten Geräte in `remote-devices.bin` (Windows
  DPAPI, siehe Tabelle oben); beides nur in deinem Datenordner. Layouts je Gerät (ausgeblendete Widgets, Anordnung,
  eigene Seiten, Textgröße und Standby-Einstellungen; keine Geheimnisse) gehören zu `profile.json` und können in einem
  Profil-Export stehen. Das Handy selbst behält den Schlüssel seiner eigenen Kopplung im Browserspeicher dieser Seite
  oder im eigenen Speicher der EmberDeck-App, um sich neu zu verbinden (wer das Handy benutzt, kann die Kopplung nutzen,
  bis du das Gerät am PC entfernst), und dort auch, was du in seinem Menü ausschaltest; die Einstellungen deines PCs liegen dort nicht. Beim Senden von Dateien an den PC
  liest die Seite nur, was du ausgewählt hast. Bis alles da ist oder ihr Tab geschlossen wird, merkt sie sich für den Fall,
  dass sie neu geladen wird: eine Zufallsnummer zur unfertigen Datei, wie viele Dateien es sind und wie viele angekommen
  sind, und von jeder angekommenen die Größe und eine kurze Prüfsumme, nie einen Namen oder einen Teil der Datei. Der Installer legt seine
  Rechte-Wahl in deiner Windows-Registry ab (`HKCU\Software\EmberDeck`, Wert `DeviceRights`, eine Wortliste), bis
  EmberDecks erster Start sie übernimmt und entfernt. Nichts davon geht ins Internet.
- **Die EmberDeck-App (Android, freiwillig):** Die App sammelt nichts und spricht nur mit deinem PC: Sie lädt nichts als
  EmberDecks eigene Seite (am Kabel `127.0.0.1`, im WLAN eine private Adresse deines PCs). Von Android verlangt sie nur
  das Netzwerk und seinen Zustand. Die Safe-Browsing-Abfragen der WebView (die die Adresse des PCs an Google schicken
  würden) und ihre Nutzungsdaten sind abgeschaltet. Auf dem Handy bewahrt sie Port und WLAN-Adresse des PCs, den
  Kopplungsschlüssel des Geräts und ein paar Zustandsmarken (eine Kabel-Lücke, die Zeit ihres letzten Neustarts) in
  ihrem eigenen App-Speicher auf, nie in einer Cloud-Sicherung und nie auf ein anderes Handy übertragen; bis zu fünf
  eigene Fehlercodes mit Uhrzeit hält sie nur im Arbeitsspeicher. Beim Anmelden nennt sie dem PC ihre eigene Version und
  die Hauptversion des Android System WebView (EmberDeck sagt damit Bescheid, wenn die App ihr Update braucht, und
  **Problem melden** nennt sie; für Rechte zählen sie nie). EmberDeck installiert und aktualisiert sie nur per USB-Kabel
  mit `adb`; die App-Datei liegt EmberDeck bei und wird vor jeder Installation gegen eine in EmberDeck eingebaute
  Prüfsumme geprüft. Seriennummern und Modelle der Geräte bleiben am PC. Mitteilungen liest sie nur, wenn du das in der
  App und in Android erlaubst; dann bewahrt sie die Auswahl deiner Apps, die Adressen des PCs und einen eigenen, vom
  Kopplungsschlüssel abgeleiteten Schlüssel auf, nie den Text einer Mitteilung. Dateien liest sie nur, wenn du sie
  auswählst oder teilst, und bewahrt keine auf.
- **Problembericht:** Sein Abschnitt **Handy & Tablet** enthält nur feste Wörter und Zahlen, zum Beispiel Nutzungsart,
  an oder aus, die Art der Bindung (keine, Heimnetz, Loopback), Zustand und Grund, Firewall-Regel, Netzwerkkategorie, ob
  die Adresse gewechselt hat, den Zustand von USB und `adb`, woher `adb` stammt (gewählter Ordner, EmberDecks Download,
  Android SDK, eine Installation oder `PATH`, nie der Ordner selbst), ob die Weiterleitung aktiv ist, USB-Geräte je
  Zustand, Geräte je Recht, verbundene Geräte (sicher und unsicher) und wie viele Geräte-Layouts die Seiten vom PC oder
  eine eigene Anordnung zeigen, dazu für die EmberDeck-App ihren Zustand am Kabel, die Versionen von App und WebView und
  ihre Codes; nie Adressen, Ports, Adapter- oder Gerätenamen, Seriennummern, Modelle, Kopplungscodes oder Layoutnamen.
- **Router:** Leite den Port nie im Router weiter. EmberDeck öffnet selbst nie Ports am Router (kein UPnP).
- **Fernzugriff über ein privates VPN (freiwillig, standardmäßig aus):** Mit **Auch unterwegs erreichbar** unter
  **Einstellungen → Handy & Tablet → Unterwegs** und seiner Firewall-Regel **EmberDeck Remote Access (VPN)** (nur TCP
  an EmberDecks Port, nur für EmberDecks Programm, nur Adressen des Tailscale-Netzes) lauscht EmberDeck ein drittes Mal,
  an der Adresse dieses PCs in deinem Tailscale-Netz. Diese Adresse findet es in der Liste der Netzwerkadapter von
  Windows; es installiert, startet oder fragt Tailscale nie und sendet nichts an Tailscale. Deinen gekoppelten Geräten
  nennt es diese Adresse (und den Tailscale-Namen, falls eingetragen) über ihre angemeldete Verbindung. Solange der
  Fernzugriff läuft, steht sie auch in den Sicherheitsregeln von EmberDecks Startseite in deinem WLAN, weil der Browser sie
  dort braucht; wer in deinem WLAN ist, kann sie lesen, erreichbar ist sie aber nur in deinem Tailscale-Netz und ohne ein
  gekoppeltes Gerät nutzlos. Geräte auf
  diesem Weg bekommen dieselben Daten und Rechte wie im WLAN ([Fernzugriff](remote-access.md), Englisch). `remote.json`
  speichert den Schalter und, nur wenn du ihn einträgst, den Tailscale-Namen des PCs (`….ts.net`). Die EmberDeck-App
  speichert die Adresse für unterwegs neben ihrer WLAN-Adresse, eine gekoppelte Browserseite ebenso im Speicher dieser
  Seite neben ihrem Kopplungsschlüssel, bis du den Fernzugriff ausschaltest. Solange er an ist, darf der Browser auch die
  EmberDeck-Seite selbst behalten, damit ihr Symbol unterwegs aufgeht; in dieser Seite stehen keine Daten von dir. Wird
  der PC aktualisiert, während das Handy unterwegs ist, öffnet sich die Seite an der VPN-Adresse mit einer einmaligen
  Übergabe, die nur kurz in der Adresse steht und sofort entfernt wird, und speichert dort einen eigenen Zugang desselben
  Geräts. „Problem melden“ enthält dazu nur Zustände und Ja/Nein-Angaben, nie die Adresse oder den Namen.
- **Per USB (Android):** **USB-Verbindung erlauben** ist an, solange du es nicht ausschaltest, und wirkt nur bei
  eingeschalteter Handy- und Tablet-Anzeige (nie beim zweiten Bildschirm allein). Ohne weiteren Klick sucht EmberDeck
  dann `adb` (Googles Werkzeug) auf diesem PC, fragt es alle 3 Sekunden nach Handys am Kabel, leitet `127.0.0.1` eines
  Handys, das diesem PC USB-Debugging erlaubt hat, über das Kabel an diesen PC weiter (nur am Handy selbst erreichbar)
  und aktualisiert eine ältere EmberDeck-App dort (**App automatisch aktualisieren**). Erst nach deinem Klick lädt es
  `adb` bei Google oder öffnet am Handy die EmberDeck-App (beim Öffnen bekommt die App Port und private WLAN-Adresse des
  PCs und einen Einmal-Kopplungscode). Zum ersten Mal installiert es die App nur, während du ein Android-Gerät koppelst,
  oder nach deinem Klick, und nach ihrem Update startet es sie wieder, wenn sie offen war, ohne Adresse und ohne Code.
  Eine schon gekoppelte App bekommt eine neue WLAN-Adresse des PCs von selbst, solange sie am Kabel offen ist, ohne
  Code; die zuletzt übergebene Adresse steht in `remote-devices.bin`. Dafür lauscht EmberDeck ein zweites Mal, an
  `127.0.0.1` und demselben Port, egal wie Windows das Netzwerk führt (dafür ist keine Firewall-Regel nötig), und
  startet den `adb`-Server an `127.0.0.1:5037`, wenn keiner läuft. Endet der USB-Modus, wird die Weiterleitung entfernt,
  der Listener stoppt und ein von EmberDeck gestarteter `adb`-Server wird beendet (der eines anderen Werkzeugs läuft
  weiter). Wird kein `adb` gefunden, lädt EmberDeck nichts, bis du es willst (der Knopf oder das Einschalten von Hand):
  dann kommen Googles Platform-Tools in den Datenordner (`tools\platform-tools`), geprüft und mit ihren
  SHA-256-Prüfsummen in `remote.json` festgehalten. Seriennummern und Modelle der Geräte bleiben auf diesem PC (in den
  Einstellungen sichtbar, nie protokolliert oder gesendet).
- **Deinstallation:** Kopplungsdaten (`remote-devices.bin`, auch eine beiseitegelegte beschädigte Kopie und ein
  unfertiger Schreibvorgang) und der ganze Ordner der geladenen Android-Werkzeuge (`tools`) werden immer entfernt;
  Layouts nur, wenn du auch die Daten löschen lässt. Auch die Firewall-Regel (und, falls angelegt, die VPN-Regel des
  Fernzugriffs) wird entfernt; bei einer Installation
  **Nur für mich** fragt Windows vorher nach der Erlaubnis, und lehnst du ab, sagt eine Meldung, dass die Regel bleibt
  und wo du sie entfernst. Die EmberDeck-App bleibt auf dem Handy; du entfernst sie dort wie jede App (ihre Kopplung
  geht mit).

## Update-Prüfung

EmberDeck fragt kurz nach dem Start und danach alle 30 Minuten bei GitHub nach dem neuesten stabilen Release. Die
Anfrage geht an `api.github.com` und enthält keine Profildaten, keine Nutzungsdaten und keine Kennung; GitHub sieht deine
IP-Adresse und die EmberDeck-Version. Testkopien mit eigenem Datenordner prüfen nur auf „Jetzt suchen“.
Die Update-Prüfung lässt sich nicht abschalten (den Update-Modus „Aus“ gibt es seit 0.32.0 nicht mehr; Profile, die
ihn hatten, nutzen jetzt „Manuell“). Wer nicht möchte, dass EmberDeck GitHub erreicht, sperrt es in der Firewall.

Sobald eine neuere Version bekannt ist, lädt EmberDeck in beiden Update-Modi Installer, Prüfsummenliste und Signatur im
Hintergrund und prüft sie. Bei „Automatisch“ (Standard) wird sie dann frühestens 30 Minuten nach ihrem Erscheinen nach
einem 60-Sekunden-Countdown, den du verschieben kannst, installiert; bei „Manuell“ erscheint der Hinweis „Update
verfügbar“ bei jedem Start, und installiert wird erst, wenn du „Jetzt aktualisieren“ wählst, oder „Jetzt installieren“
an einem Handy oder Tablet mit dem Recht „PC-Aktionen“. Das Gerät erfährt von deinem PC nur die Version und ob sie
bereit ist. Ein fehlgeschlagener Hintergrund-Download wird ohne Meldung nach 30 Minuten wiederholt, danach seltener (bis
alle 4 Stunden). Kopien mit eigenem Datenordner laden nichts. EmberDeck installiert ein Update nur, wenn die
Prüfsummenliste eine gültige Signatur eines in der App hinterlegten EmberDeck-Release-Schlüssels trägt und der Installer
zu seiner Prüfsumme passt (geprüft nach dem Download und noch einmal direkt vor dem Start). Nach einer fehlgeschlagenen
Prüfung fragt es nach 30 Minuten erneut, danach seltener. Der geladene Installer, seine Prüfsummenliste und eine kleine
Notiz, welche Version ein Update installieren sollte (`attempt.json`), bleiben in `%LOCALAPPDATA%\EmberDeck\updates`,
bis das Update angekommen ist; davon wird nichts gesendet.

## Anonyme Nutzungszahlen

Das Projekt möchte wissen, wie viele Installationen in Gebrauch sind und welche Versionen noch laufen. Solange die
Nutzungszahlen eingeschaltet sind, sendet EmberDeck dafür eine zufällige Installations-ID und seine Version. **Auf der
letzten Seite einer Neuinstallation ist ihr Häkchen schon gesetzt. Möchtest du sie nicht, nimm es heraus: Bevor du Fertig
drückst, wird nichts gesendet.** Später schaltest du sie unter **Einstellungen → Hilfe & Info → Nutzungszahlen** aus. Ohne
Entscheidung wird nichts gesendet, und es gibt keine Installations-ID. Den genauen Wortlaut, den EmberDeck zeigt, hält
[Texte zu den Nutzungszahlen](usage-consent-text.md) fest.

„Anonym“ beschreibt, was das Projekt zu sehen bekommt: Summen, nie eine einzelne Installation. Die Installations-ID
selbst ist eher pseudonym als anonym, weil der Zähldienst über sie dieselbe Installation wiedererkennt; diese Seite
behandelt sie deshalb als personenbezogenes Datum.

### Wo das entschieden wird

- **Im Installer:** Die letzte Seite einer Neuinstallation zeigt drei Häkchen, alle schon gesetzt: jetzt starten und
  einrichten, mit Windows starten und **Anonyme Nutzungszahlen senden**, daneben **Details**. **Fertig** hält fest, was das
  Häkchen zeigt: gesetzt ist an, nicht gesetzt ist aus. Das Fenster zu schließen hält nichts fest. Bei einem Update oder
  einer Reparatur gibt es das Häkchen nicht, und auch nicht bei einer Neuinstallation über behaltene Daten: Eine
  vorhandene Entscheidung wird nie geändert. Eine stille Installation entscheidet nichts. Installer bis 0.36.1 fragten
  **Unterstütze EmberDeck** mit zwei gleichwertigen Knöpfen, nichts war vorausgewählt; diese Antworten bleiben.
- **Einmal in EmberDeck,** als Frage **Unterstütze EmberDeck** mit den zwei gleichwertigen Knöpfen **Nein, danke** und
  **Ja, gerne unterstützen**, nichts vorausgewählt, wenn es noch keine Entscheidung gibt: nach dem Update von 0.32.0, nach
  einer stillen Installation oder wenn die Seite des Installers geschlossen wurde. Die Frage kommt nach der
  Ersteinrichtung und ihrer Tour, vor **Neu in EmberDeck**, und endet nur mit einer Antwort (wird EmberDeck geschlossen,
  kommt sie beim nächsten Start wieder). Ein Update hält sie nie auf.
- **0.32.0 hat automatisch mitgezählt,** außer es war abgeschaltet. Das gilt nicht als Zustimmung: Diese
  Installationen werden ebenfalls gefragt, und die Frage sagt, dass bis zur Entscheidung nichts gesendet wird. Hattest
  du die Nutzungszahlen in 0.32.0 abgeschaltet, gilt das als **Nein**, und du wirst nicht noch einmal gefragt.
- **Noch einmal in 0.33.1** für alle, die in 0.33.0 in der Frage oder auf der Seite des Installers **Nein, danke**
  gewählt haben: Dieselbe Frage kommt einmal direkt nach dem Update. Vor einem **Ja** wird nichts gesendet, und nach
  dieser Antwort fragt EmberDeck nicht mehr. Wer zugestimmt oder die Nutzungszahlen in den Einstellungen oder in 0.32.0
  ausgeschaltet hat, wird nicht gefragt.
- **Nie** in der Ersteinrichtung, auf Handys und Tablets und in Kopien, die nie senden: portable Kopien, Test- und
  Showcase-Kopien mit `--data-dir`, Debug-Builds.
- **Später jederzeit** unter **Einstellungen → Hilfe & Info → Nutzungszahlen**: mit dem Schalter **Anonyme
  Nutzungszahlen senden**. Der Bereich zeigt außerdem den Stand, die Community-Zahlen und **Mehr zum Datenschutz**.

### Was gesendet wird, solange sie an sind

- **Zwei Felder, sonst nichts:** etwa 1 Minute nach dem Start (bzw. nach dem Einschalten) und danach alle 30
  Minuten, solange EmberDeck läuft, ein `POST` an `https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/ping` mit einer
  zufälligen Installations-ID und der EmberDeck-Version. Keine Namen, Pfade, Hardware, Widgets, Spiele, Einstellungen
  oder anderen Nutzungsdaten, keine Cookies. Wie jede Anfrage von EmberDeck trägt sie den User-Agent
  `EmberDeck/<Version> (+https://github.com/morty8170/EmberDeck)`.
- **Die Installations-ID:** 16 Zufallsbytes (32 Hexadezimalzeichen) in der Datei `usage-id` im Datenordner, erzeugt
  bei der ersten Meldung. Sie wird nicht aus Hardware, Windows-Konto, Netzwerk oder sonst etwas
  abgeleitet.
- **Offline oder gesperrt:** keine Fehlermeldung; EmberDeck versucht es 2 Minuten später erneut (nach einer Ablehnung
  durch den Dienst erst nach den regulären 30 Minuten).
- Handys, Tablets und die EmberDeck-App für Android senden nichts.

### Die Community-Zahlen

Die Frage in EmberDeck und die Einstellungen zeigen, wie viele Installationen mitmachen: aktiv in den letzten 30 Tagen und
gerade online (aktiv in den letzten 40 Minuten) oder, wenn gerade niemand online ist, aktiv in den letzten 7 Tagen. Gezählt
werden nur Installationen, die Nutzungszahlen senden. EmberDeck ruft diese Summen mit einem einfachen `GET` an
`…/v1/community` ab, ob die Nutzungszahlen an oder aus sind: ohne ID, ohne Cookies, mit dem User-Agent nur `EmberDeck` ohne
Version, und das Anzeigen zählt nichts mit. Der Dienst erneuert die Summen alle 5 Minuten, EmberDeck behält sie 5 Minuten.
Ohne Verbindung sagt eine ruhige Zeile, dass sie gerade nicht erreichbar sind. Der Installer ruft sie nicht ab.

### Meinung ändern

Schalte **Anonyme Nutzungszahlen senden** jederzeit aus. EmberDeck hört dann sofort auf (eine Meldung unterwegs wird
abgebrochen), löscht `usage-id` und bittet den Zähldienst einmal, den Eintrag dieser Installation zu löschen (ein
`POST` an `…/v1/forget` mit der ID). Kommt diese Bitte nicht an (offline oder ein älterer Dienst), läuft der Eintrag 31
Tage nach seiner letzten Meldung ab. Schaltest du es später wieder ein, beginnt es mit einer neuen ID. Vorher gesendete
Meldungen werden dadurch nicht zurückgenommen.

### Wo deine Entscheidung liegt

In der Datei `usage-consent` im Datenordner, nie im Profil: an oder aus, die Version des Textes, den du gesehen hast, wann
das entschieden wurde (UTC), wo (Installer, Frage, Einstellungen oder in 0.32.0 abgeschaltet) und die EmberDeck-Version, die
ihn gezeigt hat. Das hält fest, wie die Entscheidung zustande kam: Ein Ja aus dem schon gesetzten Häkchen im Installer
hat einen eigenen Namen (`source=setup-preselected`) und ist so immer von einem gegebenen Ja zu unterscheiden. Weil sie nicht im Profil liegt, kann ein
Profilwechsel, ein Profilimport oder eine wiederhergestellte Sicherung die Nutzungszahlen nie einschalten; das alte
Profilfeld `usageStats` aus 0.32.0 wird aus den Profilen entfernt. Ist die Entscheidungsdatei beschädigt, wird nichts
gesendet, und EmberDeck fragt nicht von selbst; der Schalter in den Einstellungen hält eine neue Entscheidung fest.

Nach **Ja, gerne unterstützen** in EmberDecks Frage bietet eine Dankeseite **Zum Discord-Server** an. Sie öffnet nur den
Einladungslink in deinem Browser oder in der Discord-App (dort gilt die Datenschutzerklärung von Discord); EmberDeck
sendet dazu nichts. Installer bis 0.36.1 boten dasselbe an und hinterließen den Wert `Community` = `joined` unter
`HKCU\Software\EmberDeck`; der erste Start von EmberDeck übernimmt und entfernt einen solchen Wert weiterhin.

### Zähldienst und Cloudflare

- **Der Zähldienst** ist ein kleiner Cloudflare Worker des EmberDeck-Projekts. Er speichert einen gesalzenen
  SHA-256-Hash der ID (nicht die ID selbst), die Version und wann diese Installation zuletzt gesehen wurde, sonst
  nichts. EmberDeck speichert keine IP-Adressen; Workers Logs und Logpush sind für den Worker abgeschaltet.
- **Cloudflare** (Cloudflare, Inc.) betreibt den Worker als Auftragsverarbeiter nach seinem Data Processing Addendum;
  Übermittlungen in die USA stützen sich auf das EU-US Data Privacy Framework und Standardvertragsklauseln. Wie bei jeder
  Verbindung verarbeitet Cloudflare deine IP-Adresse beim Transport und bei `/v1/ping` und `/v1/forget` kurz als
  Schlüssel einer Ratenbegrenzung gegen Missbrauch (ein Fenster von 60 Sekunden, nur im Arbeitsspeicher). Für die
  Sicherheit seines Netzes verarbeitet Cloudflare Verbindungsdaten außerdem nach seiner eigenen
  [Datenschutzerklärung](https://www.cloudflare.com/de-de/privacypolicy/).
- **Was veröffentlicht wird:** nur Summen (aktive Installationen gerade, in den letzten 24 Stunden, 7 und 30 Tagen;
  das Projekt sieht außerdem, welche Versionen laufen). Eine einzelne Installation ist darin nicht zu erkennen.

### Verantwortung, Rechtsgrundlage und deine Rechte

- **Verantwortlich:** der Maintainer von EmberDeck, einem privaten, nicht-kommerziellen Open-Source-Projekt
  (GitHub-Konto `morty8170`). Fragen zum Datenschutz: [Issue anlegen](../../../issues/new/choose).
- **Rechtsgrundlage:** Schaltest du die Nutzungszahlen selbst ein, mit **Ja, gerne unterstützen** oder mit dem Schalter in
  den Einstellungen, ist es deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, für das Speichern und Lesen der ID auf deinem
  PC zusätzlich § 25 Abs. 1 TDDDG) für die Installations-ID und die Meldungen. Auf der letzten Seite des Installers ist das
  Häkchen schon gesetzt: Wer es so lässt und **Fertig** drückt, hat es nicht selbst gesetzt, und diese Seite nennt das
  nicht Einwilligung. Der Abruf der Community-Zahlen greift nicht auf dein Gerät zu; die IP-Adresse, die jede Verbindung
  trägt, wird nur beim Transport verarbeitet, gestützt auf das berechtigte Interesse, die Summen anzuzeigen (Art. 6 Abs. 1
  lit. f DSGVO).
- **Deine Rechte:** Du kannst die Nutzungszahlen jederzeit ausschalten (siehe oben) und hast die Rechte auf Auskunft, Löschung,
  Einschränkung und, wo es greift, Widerspruch sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde.
  Das Projekt hat nur einen Hash und findet deinen Eintrag ohne deine ID nicht; das Ausschalten der Nutzungszahlen
  sendet die ID mit der Löschbitte und ist der schnellste Weg, ihn löschen zu lassen.

| Was | Wo | Wie lange |
| --- | --- | --- |
| `usage-id` | dein PC | ab der ersten Meldung, bis du die Nutzungszahlen ausschaltest oder den Datenordner löschst |
| `usage-consent` | dein PC | bis du den Datenordner löschst; eine neue Entscheidung ersetzt sie |
| Hash der ID, Version, Zeit der letzten Meldung | Zähldienst | 31 Tage nach der letzten Meldung (tägliche Bereinigung) oder bis die Löschbitte beim Ausschalten den Dienst erreicht |
| IP-Adresse | Cloudflare | beim Transport; als Schlüssel der Ratenbegrenzung 60 Sekunden im Arbeitsspeicher; Cloudflares eigene Sicherheitsverarbeitung nach seiner Erklärung |
| Community-Zahlen | Zähldienst, EmberDeck | keine personenbezogenen Daten; alle 5 Minuten erneuert |

**Alles löschen:** zuerst die Nutzungszahlen ausschalten (das löscht `usage-id` und bittet um Löschung des Eintrags),
dann, wenn du magst, mit **Auch Einstellungen, Dashboards und gespeicherte Zugangsdaten löschen** deinstallieren; das
entfernt `usage-consent` mit dem Datenordner. Wer deinstalliert, ohne vorher auszuschalten, lässt den Eintrag beim
Dienst bis zu seinem Ablauf stehen.

## Export, Diagnose, Löschen

- Profilexport: Layouts, Darstellung, Shortcuts. Ohne Token und ohne Home-Assistant-Verbindung. Mit **Persönliches
  weglassen** (Standard) zusätzlich ohne Wetterort, Monitor-ID, Tastenkürzel, Spieleprozesse, Programmpfade, Argumente
  und Adressen der Shortcuts, Notizen, Checklisten, Bilderordner (Bilderrahmen und Hintergrund von Standby), eine eigene
  Ping-Adresse, Feed-Adressen, GitHub-Repositories, Steam- und Discord-Favoriten, Namen und Kennungen der Audiogeräte in Audioprofilen, für ein Widget gewählte Akku-Geräte,
  für einen Audiomixer ausgewählte Apps, Home-Assistant-Entitäten (auch in eigenen Widgets, Widget-Vorlagen und Lang-Drücken-Aktionen),
  Spielebibliothek-Einstellungen, eigenen Hintergrund und das, was das Profil über dich weiß und nicht über sein Aussehen: wie weit Einrichtung
  und Touren gekommen sind, weggetippte Hinweise, ob du die Clip-Taste der Gaming-Ansicht benutzt hast, ob Discord-Textkanäle gezeigt werden, ob sich
  die Claude-Limits von selbst aktualisieren und wie Updates installiert werden; Webadressen in eigenen Widgets, Vorlagen und
  Lang-Drücken-Aktionen behalten nur Schema, Host und Pfad. Ein Name, den EmberDeck einer Taste nach einem Ordner, einer Datei, einem Skript,
  einem Audio- oder Home-Assistant-Gerät gegeben hat, wird allgemein („Ordner öffnen“). Selbst vergebene Namen (Seiten, Shortcuts, Audioprofile) und
  die App-Namen in Audioprofilen bleiben; solange Home Assistant nicht antwortet, werden alle Namen von Tasten für dessen Geräte allgemein. Ausgeschaltet ist der Export eine vollständige Kopie des
  Profils mit all diesen Werten. Ein Import übernimmt das, was dich betrifft, nie aus einer Datei: Dieser PC behält, was du hier gewählt hast. Nur wo sich
  das eigene Profil dieses PCs nicht lesen lässt, sagt eine Datei noch, wie weit die Einrichtung war und wie Updates installiert werden; der Rest davon ist aus.
- **Problem melden** (Einstellungen, und **Problem melden** im Menü des Symbols im Infobereich): nur wenn du ihn
  anforderst, als Textdatei in deinem Ordner **Downloads** gespeichert und im Explorer gezeigt; nichts wird hochgeladen
  oder gesendet. Die Vorschau zeigt genau den Text der Datei. Er entsteht aus festen Feldern (Versionen, Zustände,
  Anzahlen, Fehlertypen und -codes, EmberDecks eigene Fehler- und Einstellungsnamen), nie aus fremden Texten wie
  Fehlermeldungen von Windows oder anderen Programmen, Texten der Ereignisanzeige oder Antworten von Home Assistant und
  anderen Diensten. Dein Windows-Benutzername, der Name von PC und Domäne, deine Profil- und OneDrive-Pfade, die
  Sicherheitskennung deines Kontos, die Home-Assistant-Adresse, Geräte-, Raum- und Entitätsnamen sowie Medien-, Spiele-
  und Kontonamen werden in jeder Schreibweise ersetzt; Pfade, Web- und Netzwerkadressen, E-Mail-Adressen und
  tokenartige Zeichenfolgen ebenso, und eine letzte Prüfung entfernt jede Zeile, die noch einen dieser Werte enthält
  (die Vorschau nennt die Anzahl). Zeiten stehen relativ („vor 12 min“), der Erstellungszeitpunkt nur auf die Stunde.
  Was du selbst eintippst, wird genauso geprüft. Der Bericht enthält außerdem die Verdachtsursachen, die EmberDeck
  gefunden hat, deine letzten Schritte in EmberDeck (Bereich, Seitennummer, Ansicht, nie Seitennamen), Anzahlen von
  EmberDecks Abstürzen und Hängern, die Windows aufgezeichnet hat (Anwendungs- und Systemprotokoll, nur für
  EmberDeck.exe gelesen und nur beim Erstellen eines Berichts oder nach einem unerwarteten Ende: Fehlercode und Art des
  fehlerhaften Moduls, nie Meldungen oder Pfade) und eine zweisekündige Messung von EmberDecks Prozessor- und
  Speicherverbrauch. Keine Speicherabbilder, Rohlogs, Profile oder Einstellungsdateien.
- Diagnosebericht (Sicherheit & Kompatibilität): derselbe Textbericht ohne Fragen. Er enthält den Zustand des Windows-Schutzes (Intelligente App-Steuerung, SmartScreen, Code-Signatur,
  welche EmberDeck-Teile wann blockiert sind), ohne Programm- oder Ordnernamen, und für Kompatibilitätsfragen
  Windows-Edition und -Build, Architektur, Hersteller von Prozessor und Grafikchip (nur Hersteller, keine Modelle oder
  Seriennummern) sowie ob Touch vorhanden und einem Monitor zugeordnet ist. Der Datenordner erscheint nur als Art
  (Standard, portabel, eigener Ordner), Menüleisten-Einträge und Discord-Zustände nur als EmberDecks eigene Werte.
- Prüfung „Sicherheit & Kompatibilität“: liest lokal den Zustand der Intelligenten App-Steuerung (Status von Microsoft
  Defender), die Ereignisprotokolle von Code Integrity und Dienstverwaltung für EmberDeck-eigene Dateien und startet die
  eigenen Programmdateien probeweise angehalten. Keine Verbindung, keine Adminrechte; ändert keine Windows-Einstellung.
- Home-Assistant-Token löschen: Einstellungen → Home Assistant → „Token löschen und trennen“.
- Schlüssel der Online-Dienste löschen: Einstellungen → Integrationen → Online-Dienste (optional) → „Entfernen“ bzw.
  „Trennen und löschen“ auf der jeweiligen Karte.
- Deinstallation: Die Claude-Hooks werden immer entfernt. Der Deinstaller fragt, ob auch Einstellungen, Dashboards und
  Zugangsdaten gelöscht werden sollen; mit „Ja“ werden der Datenordner und die Windows-Anmeldeinformationen von
  EmberDeck entfernt. Ohne „Ja“ (und bei stiller Deinstallation) bleiben sie für eine spätere Neuinstallation erhalten.
  Läuft der Deinstaller mit dem Kennwort eines anderen Administratorkontos, räumt er dessen Profil auf, nicht deins;
  „Einstellungen → Hilfe & Info → EmberDeck vollständig entfernen“ räumt als du auf und startet danach den
  Deinstaller; Zugangsdaten und Datenordner (wenn gewählt) löscht es erst, wenn EmberDeck wirklich entfernt ist.
  Lehnst du die Windows-Abfrage ab, kommen Autostart und Claude-Hooks zurück und nichts wird gelöscht. Zwei
  Systemänderungen bleiben bewusst (der Bestätigungsdialog in der App und die Abschlussmeldung des Deinstallers nennen
  sie): der PawnIO-Treiber, falls das Setup ihn installiert hat, und die
  Mitgliedschaft deines Kontos in der Windows-Gruppe „Leistungsprotokollbenutzer“, falls du FPS freigeschaltet hast.
  Die Gruppe verlässt du in der „Computerverwaltung → Lokale Benutzer und Gruppen“ oder in PowerShell als Administrator
  mit `Remove-LocalGroupMember -SID S-1-5-32-559 -Member <dein Konto>`.

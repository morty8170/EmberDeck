# Integrationen – geprüfte Fakten und Grenzen

Bestandsaufnahme: 6. Dezember 2026. Keine Proxmox-, Tailscale-, Container- oder Remote-Agent-Konfiguration wurde gelesen oder geändert.

## Lokaler PC

- Referenz-Testsystem: Windows 11 x64 (Build 26200), Intel-Desktop-CPU der 13. Generation (für die MSR-Temperatur), dedizierte AMD-GPU plus integrierte Intel-GPU, Ultrawide-Hauptmonitor und ein 10"-Touchpanel als Zweitbildschirm.
- .NET SDK 10.0.301, Runtime 10.0.9; Node.js 24.16.0.
- WebView2 Runtime 158.0.4370.61.
- Codex CLI 0.154.0 und Claude Code 2.1.207 / Claude Desktop, jeweils mit einem eigenen Konto angemeldet (EmberDeck speichert keine Anbieter-Zugangsdaten; Anmeldung erfolgt in den Originalprogrammen).

## Funktionsmatrix

| Modul | Umsetzung | Nachweis / verbleibende Grenze |
| --- | --- | --- |
| Sensoren | gemeinsamer Windows-/LibreHardwareMonitor-Katalog; automatischer CPU-Sensordienst (Intel, AMD ab Zen); GPU-Vorauswahl nach meistem Grafikspeicher | echte CPU-Package-Werte über vorhandenen PawnIO-Treiber nach Installation des Dienstes; einzelne Kern-/Mainboardwerte können weiterhin fehlen; keine Treiberinstallation |
| Audio | Geräte, Master, Programmsitzungen aller aktiven Ausgabegeräte, Mikrofonlautstärke, Mute (Standard- und Kommunikationsmikrofon); Änderungen über Core-Audio-Ereignisse, Vollabfrage nur alle 30 s als Sicherheitsnetz | echte Enumeration und idempotenter Schreibtest; Standardausgabe wird über offizielle Windows-Audioeinstellungen gewählt. Ereignisse, getrenntes Kommunikationsmikrofon und Apps auf anderen Ausgaben nur mit Fakes getestet, nicht mit echten Geräten |
| Medien | GSMTC-Sitzungen, Cover, Transport, Seek, Shuffle/Repeat nach Capabilities | Schnittstelle erreichbar; zum Testzeitpunkt keine aktive Sitzung; Transportprüfung mit echter Wiedergabe noch offen |
| Wetter | Open-Meteo, aktuelle Werte, Stunden- und Tagesdaten | echter Abruf mit Testkoordinaten Berlin; privater Standort wird erst nach Konfiguration verwendet |
| Helligkeit | DDC/CI-Abfrage und Hardwarewert | gezielter Geräteversuch offen; keine Softwareabdunkelung als Hardwarewert |
| OLED | eigener UI-Thread im App-Prozess, Monitorgrenze, Hotkey, Heartbeat | Schutz desselben Monitors wird verweigert; tatsächliche Zwei-Monitor-Prüfung offen |
| Codex | App Server über stdio, Accountlimits, Modellkatalog, Threads, Turns, Ereignisse | echte Verbindung, echte Limits und Text-Turn geprüft; eigener Sitzungsverlauf lokal gespeichert |
| Codex-Freigaben | Command/File Change, einmalig/sitzungsbezogen/ablehnen/abbrechen; strukturierte Rückfragen | Routing, Mehrfachantworten und Verbindungsverlust getestet; echte interaktive Toolfreigaben zusätzlich abnehmen |
| MCP-Elicitations | Sichtbarkeit und sichere Ablehnung/Abbruch | Annahme komplexer Form-/URL-Verifikation noch nicht implementiert; keine erfundene Unterstützung |
| Claude | Native Print-Mode-Sitzungen (`claude -p --output-format stream-json`) mit Freigaben über PreToolUse; Terminalstart optional; lokale Desktop-/CLI-Beobachtung über Hooks und Statuszeile; Accountlimits aus `rate_limit_event` (Mini-Abfrage bei "Aktualisieren", automatisch alle 15 Minuten nur mit Einstellung `claudeLimitsAuto` und sichtbarem Bedarf; ~1.600 Tokens) | Echte Desktop-Textantwort, Status und Abschlussmeldung geprüft. Echte CLI-5-Stunden-/Wochenlimits samt Resetzeiten, Modell und Kontext über Statuszeile geprüft; Desktop 5.11492.5.0 lieferte selbst keine Statuszeilendaten |
| Home Assistant | Lokale WebSocket-Verbindung (Token per DPAPI): Ereignis `emberdeck_notification` (tag/clear), Zustandsabgleich beim Verbinden (eine Regel-Meldung wird nur gelöscht, wenn alle Entitäten einen bekannten Zustand haben und keine aktiv ist; „unknown“, „unavailable“ oder fehlend lässt sie stehen), Live-Zustände schaltbarer Entitäten (light, switch, input_boolean, fan, scene, script, cover ohne garage/gate/door, climate, media_player) samt den für die Feinsteuerung nötigen Attributen für das Home-Schalter-Widget (`ha.toggle`; Feinsteuerung `ha.call` mit fester Allowlist Domain/Aktion/Feld und Wertprüfung gegen die gemeldeten Attribute, `HomeAssistantControls.cs`; Feinsteuerung nicht live geprüft), Kalendertermine über `/api/calendars` (`ha.events`) | Echte Verbindung, Testmeldung, Abgleich und Pop-up geprüft |
| Netzwerk | Durchsatz des Adapters, den Windows fürs Internet nutzt (sonst des schnellsten), aus Windows-Statistiken; Ping zum Router und alle 5 Sekunden zu 1.1.1.1 (Cloudflare; Profileinstellung `pingTarget`: nur IP-Adressen, keine Namen, sonst Standard) für Internet-Latenz und Verlust | Nur solange ein Ping angezeigt wird: Die Oberfläche fordert ihn mit `network.ping` an und verlängert alle 5 s; ohne Verlängerung endet er nach 15 s |
| Fenster | Sichtbare Programmfenster (ohne Tool-/Popup-Fenster), nach vorn holen, auf einen Monitor maximieren | Kein Schließen von Fenstern |
| Audiogerät | Windows-Standardgerät (alle Rollen) über IPolicyConfig, wie die Windows-Soundeinstellungen; danach wird das Standardgerät je Rolle zurückgelesen („Windows hat das Audiogerät nicht übernommen.“) | Pfad mit dem aktuellen Standardgerät getestet; Rücklese-Prüfung mit Fakes |
| Discord | Console-Desktop-RPC, Konto, Sprachkanal, Teilnehmer und Audiozustand, Kanalauswahl, Core Audio und Fensterübernahme | Echte Zustandsabfrage über die vorhandene Console-Anbindung geprüft. Gesprächsänderungen mit Testdaten geprüft. |
| Automatische Modi | Prozessnamen, Agent-Sitzungen, Editor im Vordergrund, eigene Programme, Sprachkanal, Discord im Vordergrund, Medien, Inaktivität; Reihenfolge, An/Aus je Modus und Rückfallansicht einstellbar (`settings.modeRules`) | Logiktests vorhanden; automatische Streamfenster-Erkennung offen |
| Energiepläne | powrprof (`PowerEnumerate`, `PowerGetActiveScheme`, `PowerSetActiveScheme`), Namen von Windows, gleiche Namen mit „(2)“ | Echte Liste auf dem Referenz-PC (3 Pläne, davon ein eigener mit Höchstleistungs-GUID) gelesen; Umschalten nur mit unbekannter GUID (Fehlerfall) und in der Oberfläche mit Demodaten geprüft, der Plan des Nutzers wurde nicht geändert |
| Laufwerke | `MSFT_PhysicalDisk`/`MSFT_Partition` (Typ, Bus, Zustand), `DriveInfo` (Belegung), `Win32_PerfRawData_PerfDisk_LogicalDisk` (Tempo); Temperatur/Lebensdauer aus dem Sensorkatalog per Modellname | Echt geprüft: NVMe- und SATA-SSD mit Belegung, Tempo, Zustand „gesund“; Temperatur/Lebensdauer im isolierten Testlauf leer (ohne Sensorleser). HDD und USB nur mit Demodaten |
| Akkus | Bluetooth-PnP-Akkueigenschaft, `Windows.Gaming.Input`, Systemakku, Logitech HID++ 2.0 (Empfänger und Kabel) | Referenz-PC: Logitech-Empfänger und -Headset gefunden, antworten nicht über HID++ (als „nicht lesbar“ mit Grund angezeigt), ein 2,4-GHz-Fremdempfänger als herstellereigen erkannt; keine Bluetooth-Akkugeräte vorhanden. HID++-Antworten mit aufgezeichneten Bytes getestet; echter Akkuwert eines Peripheriegeräts noch nicht gesehen |
| Feeds | RSS 2.0, Atom, RDF; XML ohne DTD; lokale Feeds nur auf ausdrückliche Adresse, ohne Weiterleitungen | Echt geprüft mit zwei öffentlichen Nachrichten-Feeds (Atom und RSS, 120 Einträge, Vorschaubilder) |
| Kurse | CoinGecko (ohne Schlüssel 15 min, Demo-Schlüssel 5 min), Twelve Data (Aktien/ETFs/Indizes, Schlüssel nötig) | CoinGecko echt geprüft (Suche, Kurse, Verlauf); Twelve Data nur ohne Schlüssel (verständliche Meldung) |
| GitHub | REST ohne Anmeldung (60/h) oder Fine-grained-Token; Releases, Actions, Issue-Vorlagen, Issue-URL, Issue anlegen nach Vorschau | Echt geprüft ohne Token am öffentlichen EmberDeck-Repository (Releases, Downloads, Läufe, Vorlagen, vorausgefüllte Issue-URL); mit Token und Anlegen nicht live geprüft |
| Steam-Freunde | Steam Web API (`GetFriendList`, `GetPlayerSummaries`, `GetOwnedGames`), SteamID aus `loginusers.vdf` | SteamID-Erkennung echt geprüft; Freundesliste mangels Schlüssel nicht live geprüft |
| Spotify | Web API mit PKCE, Loopback 127.0.0.1:43819 nur während der Anmeldung; Regeln ab Februar 2026 (Entwicklungsmodus: 5 Nutzer, Premium des Inhabers, Suche max. 10, Playlist-Inhalt nur eigener/gemeinsam bearbeiteter Playlists; Kontingent je Entwicklerkonto, 429 mit `QUOTA_EXCEEDED`) | Nicht live geprüft (kein Konto/keine App im Test) |
| Discord-Textkanäle | RPC `GET_GUILDS`/`GET_CHANNELS`/`GET_CHANNEL`, `SUBSCRIBE MESSAGE_*`, `NOTIFICATION_CREATE`, Scope `messages.read` nur bei eingeschalteter Option; nur lesen | Kanalfilter mit Testdaten geprüft; `messages.read` erfordert Tester-/Entwicklerstatus der Anwendung, live nicht geprüft |
| Spielebibliothek | Steam, Epic, GOG, EA app, Battle.net, Rockstar, Ubisoft, Windows-Spieleliste, manuell | Echt: 7 Spiele aus Steam, Epic Games und EA app; GOG, Battle.net, Rockstar und Ubisoft auf dem Referenz-PC nicht installiert |

## CPU-Temperatur auf diesem PC

Der vorhandene PawnIO-Treiber stammt aus einer anderen installierten Hardware-Software. Der normale EmberDeck-Prozess erhält beim Gerätezugriff Win32-Fehler 5. Der Nutzer hat den begrenzten erhöhten CPU-Leser zum Live-Test freigegeben; echte Package-Werte wurden anschließend gelesen. Die DLL-Erfolgsrückgabe allein genügt nicht: Nullregister ohne gesetztes Thermal-Gültigkeitsbit werden verworfen.

Ab 0.1.1 installiert das Setup den Windows-Dienst EmberDeckCpuSensor. Er liest bei Intel die MSRs `0x1A2` und `0x1B1`, bei AMD ab Zen (ab dieser Version) das SMN-Register `0x00059800` über das PawnIO-Modul `AmdFamily17` (noch nicht an echter AMD-Hardware abgenommen). FPS kommen herstellerunabhängig aus ETW (DXGI, D3D9, DxgKrnl wie PresentMon); eine PresentMon-Abhängigkeit ist dafür nicht nötig. Ein flüchtiger, für Desktopnutzer lesbarer HKLM-Wert enthält Zeitstempel und Package-Temperatur. Windows startet den Dienst automatisch. Das Dashboard übernimmt den Wert auch nach einem Neustart ohne erneute Zustimmung.

Verwendete SDK-Version: LibreHardwareMonitor 0.9.6. Referenzen: [PawnIo](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/blob/v0.9.6/LibreHardwareMonitorLib/PawnIo/PawnIo.cs), [IntelMsr](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/blob/v0.9.6/LibreHardwareMonitorLib/PawnIo/IntelMsr.cs) und [IntelCpu](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/blob/v0.9.6/LibreHardwareMonitorLib/Hardware/Cpu/IntelCpu.cs).

## Codex

Versionsquelle ist das Protokoll von Codex 0.154.0 (lokal erzeugbar mit `codex app-server generate-json-schema --out <ordner>`); die aktuelle GitHub-README kann bereits weitere Funktionen enthalten.

Verwendet werden `initialize`, `initialized`, `account/read`, `account/rateLimits/read`, `model/list`, `thread/list`, `thread/start`, `thread/fork`, `thread/resume`, `thread/unsubscribe`, `turn/start` und `turn/interrupt`. Ereignisse für Turnstatus, Text, Plan und Tokenverbrauch werden verarbeitet (Kontextanzeige aus `tokenUsage.last` ohne Reasoning-Ausgabe, `total` nur als Thread-Summe). `serverRequest/resolved` macht die zugehörige Freigabe veraltet (Zuordnung JSON-RPC-ID → Broker-Schlüssel); nicht unterstützte Server-Anfragen werden mit -32601 abgelehnt und als Mitteilung gezeigt. Gespeicherte fremde Threads folgen genau der letzten `thread/list`-Antwort, eigene bleiben bis 50. Statusänderungen gehen gedrosselt (≈3/s, `Coalescer`) als `patch` an die Oberfläche. Tests laufen gegen einen simulierten App-Server (`CodexAdapter.AttachForTest`). Alte Antworten werden nie auf eine neue Verbindung übertragen. Die Wiederaufnahme nach einem vollständigen Host-Neustart wurde mit derselben Thread-ID geprüft. Ein zusätzlicher Zwei-Turn-Test bestätigt, dass nach Freigabe der inaktiven MCP-Prozesse der tatsächliche Gesprächsinhalt erhalten bleibt.

Die vorhandene lokale Standardmodellkonfiguration verwies im ersten echten Texttest auf `gpt-6.1-sol`, das das angemeldete Konto zurückwies. EmberDeck wählt deshalb ein tatsächlich angebotenes Standardmodell aus `model/list`. Die globale Codex-Konfiguration blieb unverändert. API-Key-Anmeldung wird für neue Aufgaben in dieser Fassung abgewiesen.

Quelle: https://github.com/openai/codex/tree/main/codex-rs/app-server.

## Claude Code

Die aktuelle Agent-SDK-Dokumentation untersagt Drittanbietern ohne vorherige Freigabe, claude.ai-Anmeldung oder -Limits über ihre SDK-Produkte anzubieten; die normale SDK-Empfehlung ist API-Authentifizierung. Da keine zusätzliche API-Abrechnung erlaubt ist, wird das SDK nicht ausgeliefert.

Stattdessen startet EmberDeck die unveränderte lokale CLI in einem sichtbaren Terminal: `claude.exe` direkt in einer neuen Konsole (`ProcessStartInfo.ArgumentList`, Aufgabe höchstens 30.000 Zeichen), ohne PowerShell-Startskript; endet der Prozess, wird die Sitzung `ended` und der Plugin-Ordner gelöscht. Ein temporäres `--plugin-dir` ergänzt dokumentierte Hooks. Plugin-Hooks werden laut Hooks-Dokumentation mit Nutzer- und Projekthooks kombiniert. Die CLI behält ihre eigene Anmeldung und Richtlinien. PermissionRequest bietet im Deck einmaliges Erlauben oder Ablehnen; freie AskUserQuestion-Antworten erfolgen im Terminal. Ohne Antwort aus dem Deck (Zeitablauf, EmberDeck beendet, Verbindungsfehler) liefert der Hook im Terminal **keine** Entscheidung (`-Interactive`), damit Claude seinen eigenen Dialog zeigt; Headless-Sitzungen lehnen ab (`-FailClosed`). Headless-Plugins registrieren nur `PreToolUse` und `Notification`; Status, Werkzeug und Ergebnis kommen aus stream-json. Schließt der Hook die Pipe, während die Anfrage offen ist, wird genau diese Anfrage veraltet (`RequestBroker.InvalidateKey`); die Antwort schreibt der Broker-Rückruf selbst, ein Schreibfehler erscheint als „Antwortübertragung fehlgeschlagen“. Erwartete Abweisungen fremder Sitzungen (`ClaudeSessionRejectedException`) werden nicht geloggt.

Im Agent-Center kann die zusätzliche lokale Beobachtung eingerichtet und entfernt werden. Beobachtet werden nur `SessionStart`, `SessionEnd`, `UserPromptSubmit`, `Stop`, `StopFailure` und `Notification` (jeder Hook kostet einen PowerShell-Start, auf den Claude wartet); Einträge früherer Versionen in den Werkzeugereignissen und `PermissionRequest` werden beim nächsten Aktualisieren entfernt. `Configure-Claude.ps1` ergänzt ausschließlich eigene Hook-Einträge in `~/.claude/settings.json`, sichert die vorherige Datei bei Änderungen und erhält andere Einstellungen, Hooks und Plugins. Eine eigene Statuszeile wird nur eingetragen, wenn noch keine existiert. Eine fremde Statuszeile bleibt unverändert; zur Limitweitergabe muss sie ihr empfangenes JSON selbst an `Claude-Observe.ps1 -Mode StatusLine -PipeName <lokaler Pipe-Name>` weiterleiten. Entfernen löscht nur unveränderte EmberDeck-Einträge. Die ausführbare Beobachterskript-Kopie liegt unter `%LOCALAPPDATA%/EmberDeck/claude-bridge`, unabhängig vom Installationsordner.

Desktop und CLI teilen laut offizieller Dokumentation lokale Einstellungen und Hooks, aber nicht ihre Anmeldung. Die Beobachtung übernimmt keine Desktop-Sitzung: PermissionRequest-/Notification-Ereignisse werden angezeigt, Entscheidungen und freie Rückfragen bleiben in der ursprünglichen Sitzung. Der Beobachter gibt nie Freigaben oder Blockierentscheidungen zurück. Bei geschlossenem EmberDeck beendet er sich nach kurzem Verbindungsversuch ohne Ausgabe. Nur vom Deck gestartete CLI-Sitzungen behalten den bereits vorhandenen, getrennten Freigabekanal.

Die Statuszeile kann dokumentierte `rate_limits.five_hour`/`seven_day` mit Prozentwerten und Unix-Resetzeiten melden. Jedes Fenster ist optional, fehlt üblicherweise vor der ersten Antwort und wird nach dem Reset nicht weiter angezeigt. Fehlende Werte sind nicht null Prozent. `context_window` und Modell werden separat pro Sitzung geführt; API-Kosten werden nicht als Accountlimit verwendet. Alter und Zeitpunkt der Daten bleiben sichtbar. Limit erreicht, Antwortende, Anbieterfehler und Rückfragen erzeugen deduplizierte Meldungen. `Stop` bedeutet Ende einer Antwort, keine unabhängige Bestätigung des Aufgabenerfolgs.

Geprüft mit einer angemeldeten lokalen Sitzung in Claude Desktop (Verbindungstest über den Stop-Hook samt Abschlussmeldung) und mit der Original-CLI (werkzeugfreier Limittest mit echten Statuszeilendaten: 5-Stunden- und Wochenfenster mit Resetzeiten, Modell und Kontextanteil). Claude Desktop führt die konfigurierte Statuszeile nicht aus; dort angezeigte Prozente werden nicht ausgelesen oder nachgebildet. Die Oberfläche rundet Prozentwerte nur für die Darstellung auf höchstens eine Nachkommastelle. Neuere optionale Gateway-/Spend-Felder werden nicht benötigt.

Quellen: https://code.claude.com/docs/en/hooks, https://code.claude.com/docs/en/statusline, https://code.claude.com/docs/en/desktop#shared-configuration, https://code.claude.com/docs/en/legal-and-compliance, https://platform.claude.com/docs/en/agent-sdk/overview.

## Discord und OLED Aegis

Die aktuelle offizielle RPC-Dokumentation beschränkt nicht freigegebene Apps auf genehmigte Tester und verlangt für authentifizierte Funktionen den dokumentierten OAuth-Ablauf. Ein Client-ID-/App-Freigabeprozess liegt nicht vor. Das Social SDK ist eine Spieleintegration und liefert nicht automatisch uneingeschränkte Kontrolle über beliebige private Discord-Sitzungen. Deshalb werden fehlende Statusfunktionen ausdrücklich benannt.

Quellen: https://docs.discord.com/developers/topics/rpc, https://discord.com/developers/social-sdk, https://support.discord.com/hc/en-us/articles/360040816151-Go-Live-and-Screen-Share.

OLED Aegis wurde als existierender Ansatz geprüft: https://github.com/spenserlee/oled_aegis. Das Projekt verwendet ebenfalls schwarze Fenster pro Monitor. Die Repository-API meldete keine eindeutige SPDX-Lizenz. Es wurde kein Quellcode übernommen. EmberDeck besitzt eine eigene kleine Umsetzung mit separatem Watchdog-Verhalten.

## Home Assistant

Nur konfigurierte Entitäts-IDs werden ausgewertet. Das Ereignis `state_changed` liefert Originalzustand und vorhandenen friendly_name. Kein Serviceaufruf und keine Veränderung von Automationen. WebSocket-Ping/Pong überwacht die Verbindung; Wiederverbindung erfolgt mit begrenztem Backoff. Öffentliche HTTP-Adressen sind verboten, lokale LAN-Adressen können unverschlüsselt verwendet werden. Token sind DPAPI-geschützt und an den Server gebunden.

Eigenes (selbst signiertes) HTTPS-Zertifikat: `ha.certificate` (`{ url }`) liest das Zertifikat der Adresse (`{ address, sha256, trusted, subject, issuer, validUntil }`, ohne Token, nichts wird gesendet); `ha.trust` (`{ url, sha256 | null }`) speichert bzw. entfernt die Bestätigung als `certificate: { address, sha256 }` in `home-assistant.json` (nur für die gespeicherte Adresse, nur `https`) und verbindet neu. WebSocket und Kalender-REST nehmen dann ein von Windows vertrautes Zertifikat oder genau dieses (SHA-256 des ganzen Zertifikats) an; ein anderes ergibt den Status „Home Assistant: Das Zertifikat hat sich geändert …“, bevor der Token gesendet wird. Zustandsereignisse (`state_changed`, `subscribe_entities`) lösen `ControlsChanged` nur aus, wenn sich Zustand, Name oder ein behaltenes Attribut ändert, gebündelt in 250 ms.

Quelle: https://developers.home-assistant.io/docs/api/websocket/.

## Console-Bibliothek und Discord ab 0.1.2

Die vorhandene Bibliothek unter dem lokalen Console-Datenordner wird mit Windows SQLite im Lesemodus geöffnet. Laufende Programme werden anhand installierter Spielpfade zugeordnet. Artworkdateien werden ausschließlich aus dem vorhandenen Console-Artworkcache übernommen. Für geschützte Prozesse dient eine eindeutige bekannte ausführbare Datei als zusätzliche Zuordnung.

Die Discord-Anbindung verwendet die bereits registrierte Console-Anwendung aus dem Windows-Anmeldeinformationsspeicher. Eine eigene Verbindung zum offiziellen lokalen Discord-RPC liefert Sprachkanal und Audiozustand. Ein erforderlicher Anwendungstoken wird über den dokumentierten OAuth-Endpunkt angefordert und im Arbeitsspeicher gehalten. Die Benutzeroberfläche erhält die Anzeige- und Gesprächsdaten.

### Live-Ereignisse ab 0.5.0

Je Pipe-Verbindung liest eine Aufgabe dauerhaft alle Rahmen: Antworten werden über die Nonce ihrer Anfrage zugeordnet, Ereignisse (`DISPATCH`) sofort verarbeitet. Abonniert werden `VOICE_CHANNEL_SELECT` sowie für den gewählten Sprachkanal `SPEAKING_START`, `SPEAKING_STOP`, `VOICE_STATE_CREATE`, `VOICE_STATE_UPDATE` und `VOICE_STATE_DELETE` (Bereich `rpc.voice.read`). Beim Kanalwechsel werden die alten Abos beendet und neue angelegt.

- Sprechen: Der Host hält die Menge der gerade sprechenden Nutzer-IDs und schickt sie als Patch `discordSpeaking` (String-Array) sofort an die Oberfläche; der 2-Sekunden-Snapshot enthält dasselbe Feld.
- Beitreten, Verlassen, Stummschalten, Kanalwechsel: Die Oberfläche bekommt den neu gelesenen `discord`-Zustand als Patch, gebündelt, wenn mehrere Ereignisse kurz nacheinander kommen.
- Avatare: Für Teilnehmer mit Discord-Avatar lädt der Host das Bild einmal von `cdn.discordapp.com` (96 px), speichert es wie die Server-Logos unter `discord-icons` und liefert es als `voice.voice_states[].user.avatarData` (Data-URI). Ohne Avatar zeigt die Oberfläche Initialen.
- Lehnt Discord ein Abo ab, wird das einmal je Kanal protokolliert; Teilnehmerliste und Audiozustand laufen dann weiter über die Abfrage alle zwei Sekunden, nur die Sprech-Anzeige fehlt.

## Ab 0.7.0

- Spiel-Artwork: `games.hero` liefert ein breites Titelbild. Reihenfolge: lokaler Steam-Cache, Steams `library_hero.jpg`, `header.jpg`, erst danach SteamGridDB-Hero (nur mit eigenem API-Schlüssel, der im Windows-Anmeldeinformationsspeicher liegt). Cover (`games.cover`) und das Artwork des laufenden Spiels folgen derselben Regel: SteamGridDB erfährt Steam-App-IDs nur, wenn Steam kein Bild hat, und Titel nur für Spiele anderer Launcher. Bilder werden verkleinert im lokalen Cache gehalten.
- FPS: ETW-Sitzung `EmberDeck-FPS` (DXGI Ereignis 42, D3D9 Ereignis 1, DxgKrnl 168/184/252). Windows verlangt Administratorrechte oder die Gruppe „Leistungsprotokollbenutzer“ (S-1-5-32-559). `fps.permit` fügt das angemeldete Konto per UAC-bestätigtem PowerShell-Aufruf hinzu; wirksam nach erneutem Anmelden. Ohne Berechtigung zeigt die Oberfläche den Grund, keine geschätzten Werte.
- Musik-Apps: `media.apps` listet installierte Apps, `media.launch` startet eine davon (Desktop-Apps minimiert), `media.resume` spielt die laufende Sitzung weiter oder startet die App des letzten Titels und schickt ihr nach Erscheinen der Mediensitzung „Wiedergabe“ (bis 20 s). Der letzte Titel liegt lokal in `media-last.json`.
- Randgesten: Das EmberDeck-Fenster setzt `PKEY_EdgeGesture_DisableTouchWhenFullscreen`; Windows-Randwische (Taskleiste, Infocenter) sind nur im Vollbild von EmberDeck aus.

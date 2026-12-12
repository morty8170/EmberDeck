# EmberDeck – Threat Model

Stand 0.15.0, ergänzt um die optionalen Online-Dienste und Widgets nach 0.22.1. Grundlage für Audit, Härtung und Release-Gate (`scripts/security/Invoke-SecurityAudit.ps1`). Öffentlich, ohne vertrauliche Details.

## System und Vertrauensgrenzen

```
 ┌───────────────────────────── Windows-Benutzersitzung (normale Rechte) ─────────────────────────────┐
 │  EmberDeck.exe (WPF-Host, .NET 10)                                                                 │
 │   ├─ WebView2  https://emberdeck.local  (eigene UI, CSP)  ──postMessage {id,method,args}──► Host    │  B1
 │   │     └─ iframe: Wallpaper-Engine-Web-Hintergrund (fremder Inhalt, sandbox)                        │  B2
 │   ├─ Startet Programme/Skripte/URLs (Shortcuts, Widget-Aktionen, Spiele)                            │  B3
 │   ├─ Liest/schreibt %LOCALAPPDATA%\EmberDeck (Profil, Sicherungen, Caches, HA-Token per DPAPI)      │  B4
 │   ├─ Netzwerk: Home Assistant (LAN, WebSocket), Open-Meteo, SteamGridDB, Ping 1.1.1.1               │  B5
 │   │     optional: GitHub, Feeds, CoinGecko, Twelve Data, Steam Web API, Spotify (SafeHttp)           │  B5
 │   ├─ Spotify-Anmeldung: Loopback-Listener 127.0.0.1:43819 nur während der Anmeldung                 │  B5
 │   ├─ Lokale Prozesse: Codex app-server (stdio), Claude Code CLI, Discord-RPC (Named Pipe)            │  B6
 │   ├─ HID-Geräte (Logitech HID++, nur Akku-Abfragen), WMI/Storage, Energieverwaltung (powrprof)      │  B6
 │   └─ Liest flüchtigen HKLM-Wert des CPU-Dienstes                                                     │
 └────────────────────────────────────────────────────────────────────────────────────────────────────┘
 ┌──────── LocalSystem ────────┐   ┌──────── elevated (UAC) ────────┐   ┌──── Release-Kette ────┐
 │ EmberDeckCpuSensor-Dienst    │B7 │ Inno-Engine (Installation)       │B8 │ Build.ps1, GitHub     │ B9
 │ (Program Files\…\Sensor)     │   │ gestartet vom Setup aus %TEMP%   │   │ Actions, Abhängigkeiten│
 └──────────────────────────────┘   └──────────────────────────────────┘   └────────────────────────┘
```

## Schützenswerte Werte

| Wert | Ort | Schutzbedarf |
| --- | --- | --- |
| Home-Assistant-Token (Vollzugriff auf das HA-Konto) | `ha-token.bin`, DPAPI, an HA-Adresse gebunden | hoch |
| Weitere Zugangsdaten (SteamGridDB-Key, Discord-RPC-App, optional GitHub-Token, CoinGecko-/Twelve-Data-/Steam-Schlüssel, Spotify-Refresh-Token) | Windows-Anmeldeinformationen (`EmberDeck/<name>`) | mittel (GitHub-Token mit Schreibrecht: hoch) |
| Notizen, Checklisten, Bildordner | `profile.json`, `photos.json` | mittel (Privatsphäre) |
| Fähigkeit, Programme/Skripte zu starten | Shortcuts, Widget-Aktionen | hoch (Codeausführung als Benutzer) |
| KI-Agenten mit Datei-/Befehlszugriff (Codex, Claude) | lokale CLIs, Freigaben über EmberDeck | hoch |
| Profil (Layouts, Shortcuts, Orte) | `profile.json`, Sicherungen | mittel (Privatsphäre) |
| Systemrechte des CPU-Dienstes und der Installation | Dienst, Installer | hoch |
| Integrität ausgelieferter Dateien | Setup, stille Engine (auch für Updates) | hoch |

## Angreifer und Eingänge

| Quelle (nicht vertrauenswürdig) | Erreicht | Grenze |
| --- | --- | --- |
| Importierte Profile, Themes, Widget-Vorlagen (fremde Datei) | Shortcuts, Aktionen, Hintergründe | B3/B4 |
| Wallpaper-Engine-Workshop-Inhalte (Web/Video, Projektdateien) | iframe, Dateizugriff über virtuellen Host | B2/B4 |
| Home-Assistant-Antworten, Kalender, Entitätsnamen | UI-Anzeige, Mitteilungen | B5 |
| Discord-RPC-Daten (Namen, Avatare), Spielebibliotheken (SQLite/JSON anderer Launcher) | UI-Anzeige, Spielstart | B6/B3 |
| Ausgaben von Codex/Claude (Modellantworten, Freigabeanfragen) | Freigabedialoge, Mitteilungen | B6 |
| Netzwerk (Open-Meteo, SteamGridDB, Ping, WebView2-Download im Setup) | Anzeige, Caches | B5/B8 |
| RSS-/Atom-Feeds, GitHub-, Kurs-, Steam- und Spotify-Antworten (Texte, Links, Bildadressen, Weiterleitungen) | Anzeige, Bildabrufe, Links im Browser | B5/B3 |
| Discord-Nachrichten fremder Personen (Text, Anhänge, Einbettungen) | Anzeige in der Textkanal-Karte | B6 |
| Lokale Prozesse, die den Spotify-Rückrufport ansprechen | Spotify-Anmeldung | B5 |
| Andere Prozesse desselben Benutzers | Datenordner, %TEMP%, CDP-Port bei `--inspect-ui` (nur Debug) | B4/B8 |
| Andere Windows-Konten auf demselben PC | vorhersagbare Pipe-Namen, Programmordner außerhalb von „Programme“ | B6/B8 |
| Fremde Projektordner (geklonte Repositorys) | Claude-Hintergrundaufgaben, Startordner von Programmen | B3/B6 |
| Manipulierte Abhängigkeiten / Actions | Build | B9 |

Nicht im Modell: Angreifer mit Adminrechten auf dem PC (hat ohnehin alles), physischer Zugriff.

## Hauptbedrohungen und Gegenmaßnahmen

| ID | Bedrohung | Gegenmaßnahme (Soll) |
| --- | --- | --- |
| T1 | Fremder Inhalt (iframe, navigierte Seite) ruft Host-Befehle | Herkunftsprüfung je Nachricht (`https://emberdeck.local/`), Navigation/neue Fenster blockiert, CSP, Wallpaper-iframe sandboxed; Prüfungen als getestete Funktionen in `UiSecurity` (Herkunft, Navigation, Frames, Referer), das Gate prüft ihre Verwendung |
| T2 | Importierte Datei startet Programme/Skripte ohne Zustimmung | Validierung; Ausführung nur nach ausdrücklicher Bedienung; Programme mit Argumenten, Skripte, Aktionsketten, fremde Startordner und Netzwerkordner mit Bestätigung; Tastenkombinationen einmal je Kombination und Programmlauf (nur im Speicher; Tasten starten nichts selbst, die Bestätigung bei jedem Tippen nahm dem Zielprogramm den Fokus); importierte Shortcuts und importierte, von Hand hinzugefügte Spiele (`settings.games.manual[].confirm`) immer mit Bestätigung; die Bestätigung ist ein eigener Host-Dialog (`LaunchConfirmation`) mit festen Feldern (Art, Programm mit vollem Pfad, vollständige Argumente, Startordner, Herkunft), Beschriftung nur klein „vom Profil“, Steuer-/Bidi-/unsichtbare Zeichen als `[U+XXXX]`, Nicht-ASCII hervorgehoben, „Abbrechen“ vorausgewählt; UNC-/Gerätepfade vor jedem Dateizugriff abgelehnt (kein NTLM-Abfluss), auch beim Lesen von Programm-Icons (`icon.fromFile`). Bewusst erlaubt: Diashow-Ordner und Projektordner der KI-Agenten dürfen nach eigener Wahl im Ordnerdialog Netzwerkpfade sein (kein Importweg setzt sie) |
| T3 | Path Traversal und Querzugriff über virtuelle Hosts/Dateiauswahl | Media- und Slides-Host nur mit Referer `https://emberdeck.local/` (`BackgroundService.OnRequest`, sonst 403: kein Sondieren durch Web-Wallpaper); Seiten von Web-Wallpapern (Workshop-Host `wallpaper.emberdeck.local` und eigene Projekte `myprojects.emberdeck.local`) mit CSP `connect-src 'self'; img-src 'self' data: blob:` (abschaltbar je Wallpaper, `wallpaper-online.json`); Mappings nur auf gewählte Ordner, `DenyCors` (kein fetch aus anderen Ursprüngen, z. B. Web-Wallpaper → Diashow), Kanonisierung, Größenlimits |
| T4 | Token-Abfluss (Logs, Diagnose, Export, Profil, Release) | DPAPI/Credential Manager, Logs nur Bereich/Typ/Code, Diagnose als Allowlist, Secret-Scans in Hooks/CI/Release |
| T5 | KI-Agent führt ungefragt Befehle aus (Prompt Injection, Projekt-Hooks) | Keine automatische Freigabe; jede Freigabe einzeln durch den Menschen; Ausgaben nur als Text; Hintergrundaufgaben ohne Projekt-Einstellungen/MCP (`--setting-sources user --strict-mcp-config`); PowerShell nur mit vollem Pfad; Hook-Pipes nur an dieses Konto (Eigentümerprüfung, `FirstPipeInstance`) |
| T6 | Rechteausweitung über Dienst/Installer | Dienst mit genau einer, kleinen Eingabe (FPS-Anfrage über lokale Pipe: max. 2 KB, max. 64 Prozess-IDs, eine Anfrage je Verbindung, Zeitlimit; angemeldete Benutzer dürfen fragen, aber keine Pipe-Instanzen anlegen; Netzwerk gesperrt; erste Instanz exklusiv; Antworten nur zu Prozessen der Windows-Sitzung des Anfragenden), Binärdateien nur in Program Files; Installation für alle nur unter „Programme“; Engine-Datei nach dem Entpacken gesperrt und per SHA-256 geprüft; PawnIO-Treiber nur in einer fest gepinnten Version (SHA-256 im Setup und in der Engine, Signatur des Herausgebers), gesperrt bis zur Ausführung, von der Engine in ihren erhöht angelegten `{tmp}`-Ordner kopiert und dort geprüft und gestartet (keine DLL aus dem Benutzer-Temp-Ordner); kein `/LOG`-Pfad für die erhöhte Engine (Inno legt sein Protokoll selbst neu an); Fortschritts- und Abbruchdatei nur im Ordner der gesperrten `engine.exe` (nicht umbenennbar, solange sie offen ist); Inno 7 schaltet RedirectionGuard ein (keine Junctions/Symlinks nicht erhöhter Prozesse); Rest: Fortschritt/Abbruch weiter über Dateien statt Fensternachricht/benanntem Ereignis; WebView2-Download mit Signatur- und Sperrlistenprüfung |
| T7 | Manipulierte Updates/Releases | Updater (`UpdateService.cs`): nur `/releases/latest` (stabil, keine Entwürfe/Vorabversionen), nur neuere Versionen (kein Downgrade), Downloads nur von `github.com/<Repo>/releases/download/v<Version>/` mit Größengrenzen; `SHA256SUMS.txt` muss eine gültige ECDSA-P-256-Signatur eines in der App eingebauten Release-Schlüssels tragen (aktiv oder offline gelagerter Reserveschlüssel), der Installer muss zur Prüfsumme passen und bleibt gesperrt, bis er beendet ist (auch über den erhöhten Neustart nach der UAC-Abfrage); sonst wird nichts ausgeführt. Kein `/LOG`-Pfad im benutzerbeschreibbaren Update-Ordner. Privater Schlüssel nur lokal (DPAPI, `.security-local/`, Sicherung passwortgeschützt). Rest-Risiko: Kompromittierung von Schlüssel **und** GitHub-Konto des Maintainers; im Update-Modus „Automatisch“ (Standard) installierte sich ein so signiertes Release frühestens 24 Stunden nach Veröffentlichung nach dem Countdown ohne weitere Bestätigung (Gegenmaßnahmen: Schlüssel nur lokal und offline gesichert, Zwei-Faktor-Anmeldung für das GitHub-Konto); Releases weiterhin ohne Authenticode-Signatur (docs/security/UPDATES.md, docs/RELEASE.md) |
| T8 | Private Daten im öffentlichen Repo/Release | Datenschutz-Scan (eigene Regeln), Allowlist für Release-Dateien, keine Build-Pfade in Binärdateien, saubere Veröffentlichung ohne private Historie |
| T9 | Supply Chain (npm/NuGet/Actions) | Lockfiles, OSV-Scanner, npm audit, SHA-gepinnte Actions, minimale Workflow-Rechte, Dependabot |
| T11 | Gefälschte FPS-Daten über eine fremde Pipe gleichen Namens | Die App nimmt Antworten nur an, wenn die Pipe LocalSystem oder den Administratoren gehört (ein normales Konto kann das nicht fälschen) |
| T10 | Debug-Schnittstelle | `--inspect-ui` existiert nur in Debug-Builds (Release ignoriert den Schalter), bindet nur an 127.0.0.1 und nur auf ausdrücklichen Startparameter; Release-Builds entfernen vor dem Start von WebView2 alle `WEBVIEW2_*`-Umgebungsvariablen im eigenen Prozess (sonst könnte z. B. `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` einen DevTools-Port öffnen) und protokollieren deren Namen. Rest: Richtlinien in der Registry (HKLM) bleiben Sache der Administratoren |
| T12 | SSRF: Feed-Inhalte, Bildadressen oder Weiterleitungen bringen EmberDeck dazu, Router, Heimnetz oder diesen PC anzusprechen | Alle Online-Integrationen über `SafeHttp`: „nur öffentlich“-Clients prüfen jede Zieladresse nach DNS-Auflösung im `ConnectCallback` (auch nach Weiterleitungen; Loopback, private, Link-Local-, CGNAT-, Multicast- und Dokumentationsbereiche abgelehnt; IPv6-Formen mit eingebetteter IPv4 – NAT64 `64:ff9b::/96`, 6to4, IPv4-kompatibel – nach der eingebetteten Adresse; lokales NAT64, Teredo und `100::/64` abgelehnt). Nur eine vom Menschen eingetragene oder bestätigte lokale Feed-Adresse nutzt einen lokalen Client, ohne Weiterleitungen (lokale Feeds aus einem importierten Profil markiert `markImportedActions` mit `confirm`; das Widget ruft nichts ab, bis der Mensch „Abrufen erlauben“ drückt); Bilder aus Feeds, Spiel-Artwork (SteamGridDB-Adressen) und Discord-Bilder immer nur öffentlich; Update- und Home-Assistant-Client aus derselben Fabrik (ohne automatische Weiterleitungen). Zeit- und Größenlimits je Antwort. **System-Proxy:** Die Verbindung geht dann zum Proxy (oft lokal: Filter, VPN, Firmen-Agent); er selbst ist erlaubt, geprüft wird stattdessen das Ziel (keine lokalen Namen/IP-Literale, DNS-Antwort dieses PCs nicht im Heimnetz; nicht auflösbare Namen überlässt EmberDeck dem Proxy). Rest: Der Proxy löst selbst auf (kein Schutz gegen DNS-Rebinding über den Proxy); unverschlüsselte HTTP-Anfragen und Weiterleitungen über eine schon offene Proxy-Verbindung werden nicht erneut geprüft. Einmaliger Logeintrag „System-Proxy erkannt“ |
| T13 | Feed-/XML-Angriffe (externe Entitäten, Entity-Expansion, HTML/Skript im Text) | XML ohne DTD-Verarbeitung und ohne Resolver, Größenlimit; Texte werden zu reinem Text, Links nur `http(s)`, Bilder serverseitig zu JPEG-Vorschauen neu kodiert (kein fremdes SVG/HTML in der UI); CSP der UI erlaubt keine fremden Abrufe |
| T14 | Spotify-Anmeldung abgefangen oder untergeschoben (lokaler Prozess auf dem Rückrufport) | PKCE ohne Client-Secret, zufälliger `state` je Anmeldung, Listener nur auf 127.0.0.1 und nur während einer laufenden Anmeldung (höchstens 5 Minuten), nur der Pfad `/callback`; Refresh-Token im Credential Manager. Rest-Risiko: ein lokaler Prozess desselben Benutzers könnte den Port vorher belegen (dann schlägt die Anmeldung sichtbar fehl) |
| T15 | Ungewollte Schreibaktionen bei GitHub oder Discord | GitHub-Issues nur nach Vorschau und Bestätigung, ohne Token nur als vorausgefülltes Formular im Browser; Discord-Textkanäle nur lesend (keine Sende-Befehle im Host-Vertrag), Kanäle öffnen über `discord://` |
| T16 | Bilderrahmen liest beliebige Dateien | Host `photos.emberdeck.local` über `WebResourceRequested`: nur Anfragen mit Referer `https://emberdeck.local/` (kein Web-Wallpaper), keine CORS-Header; nur registrierte Quellen-IDs, Ordnerpfade kanonisiert und auf den gewählten Ordner begrenzt (kein `..`, keine absoluten Pfade), Einzelbilder nur per Index, nur Bildendungen; gewählte Ordner und Dateien ohne UNC-/Gerätepfade (`RequireDrivePath`); große Bilder neu kodiert |
| T17 | Album-Cover-Host liefert fremde oder beliebige Inhalte | Host `cover.emberdeck.local` (`CoverStore`) über `WebResourceRequested`: liefert nur Bilder aus dem Arbeitsspeicher, die die Windows-Mediensteuerung selbst gemeldet hat (PNG/JPEG/WebP/GIF, höchstens 3 MB, die letzten 12), adressiert über einen SHA-256-Präfix; kein Dateizugriff, kein Netzabruf. Nur Anfragen mit Referer `https://emberdeck.local/`; CORS nur für genau diese Herkunft (damit der automatische Akzent die Farben lesen kann), `nosniff`. In der CSP nur unter `img-src`. Ebenso Host `icons.emberdeck.local` (`IconStore`) für Programmsymbole des Fensterwechslers: nur PNG-Symbole, die der Host selbst aus den Programmdateien der offenen Fenster gelesen hat (unter 200 KB, höchstens 200 Programme), SHA-256-Präfix, nur Referer `https://emberdeck.local/`, ohne CORS, `nosniff`, nur `img-src` |
| T18 | Fremde Discord-Pipe gleichen Namens erhält das Discord-Zugriffstoken | Verbindung zu `discord-ipc-N` nur, wenn der Eigentümer der Pipe das angemeldete Windows-Konto selbst ist (User-SID) oder der Standardbesitzer des eigenen Tokens (`DiscordConnection.OwnedByThisAccount`); erst danach gehen Handshake und Token raus. Bis 0.23 nur über `PipeOptions.CurrentUserOnly` (nur Standardbesitzer; bei Adminrechten die Administratorengruppe): Das normal laufende Discord wurde dann abgelehnt. Ein Programm eines anderen Standardkontos kann keinen der beiden Besitzer erzeugen; eine Pipe der Administratorengruppe wird nur angenommen, wenn EmberDeck selbst mit Adminrechten läuft (wie bis 0.23) |

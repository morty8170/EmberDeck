<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark-de.webp">
    <img src="docs/assets/banner-light-de.webp" width="100%" alt="EmberDeck-Logo und Name neben einem kleinen Touchpanel mit dem EmberDeck-Dashboard (Uhr, Wetter, Musik, CPU-, GPU- und RAM-Auslastung, Lautstärke und Shortcuts) und einem Handy in einem allgemeinen Rahmen mit demselben Dashboard">
  </picture>
</p>

<h3 align="center">Dein zweiter Bildschirm bekommt eine Aufgabe.</h3>

<p align="center">
  EmberDeck macht aus einem kleinen Touchscreen oder einem übrigen Monitor ein Live-Dashboard für deinen Windows-PC:
  Leistung, Musik, Audio, Spiele und Shortcuts auf einen Blick, alles nur einen Tipp entfernt.
  <br>
  <b>Auch auf Handy und Tablet:</b> iPhone und iPad als Home-Bildschirm-App, Android mit der EmberDeck-App
  – nur in deinem Heimnetz, ohne App Store und ohne Konto.
</p>

<p align="center">
  <a href="../../releases/latest/download/EmberDeck-Setup.exe"><img src="docs/assets/download-en.png" width="300" alt="Download EmberDeck for Windows (EmberDeck für Windows herunterladen)"></a>
  <br>
  Noch nicht signiert: Warnt Windows SmartScreen, <b>Weitere Informationen → Trotzdem ausführen</b> wählen.
  <br>
  Für Windows 10 und 11 (64 Bit) · <a href="../../releases/latest">Versionshinweise und alle Dateien</a>
</p>

<p align="center">
  <a href="https://discord.gg/T2rCt2Tjvh"><img src="docs/assets/discord-de.png" width="300" alt="Der EmberDeck-Community auf Discord beitreten"></a>
  <br>
  Fragen, Ideen, Fehlermeldungen und Neuigkeiten zu Versionen
</p>

<p align="center">
  <a href="docs/getting-started.md">Erste Schritte</a> ·
  <a href="docs/README.md">Dokumentation</a> ·
  <a href="../../issues/new/choose">Problem melden</a> ·
  <a href="https://discord.gg/T2rCt2Tjvh">Community auf Discord</a> ·
  <a href="README.md">English</a>
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/morty8170/EmberDeck?include_prereleases&label=release&color=ff7a59" alt="Aktuelle Version"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20(x64)-3a2f40" alt="Windows 10 und 11, 64 Bit">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3a2f40" alt="MIT-Lizenz"></a>
  <a href="https://discord.gg/T2rCt2Tjvh"><img src="https://img.shields.io/badge/Discord-Community-5865F2?logo=discord&logoColor=white" alt="EmberDeck-Community auf Discord"></a>
  <a href="../../actions/workflows/build.yml"><img src="https://github.com/morty8170/EmberDeck/actions/workflows/build.yml/badge.svg" alt="Build-Status"></a>
</p>

> [!NOTE]
> EmberDeck ist eine **öffentliche Vorschau** (Version 0.x), kostenlos und quelloffen. Die App spricht **Deutsch und
> Englisch**; die Sprache wählst du gleich im ersten Schritt der Einrichtung. Die ausführliche Dokumentation unter
> `docs/` ist auf Englisch und nennt die englischen Bedienelemente; einige Anleitungen gibt es auch auf Deutsch. Die
> Bilder zeigen die englische Oberfläche.

## Warum EmberDeck

Viele haben neben dem Monitor einen kleinen zweiten Bildschirm: ein 7- oder 10-Zoll-Touchpanel, ein Leistendisplay
oder einen alten Monitor. EmberDeck gibt ihm eine Aufgabe. Es zeigt, was dein PC gerade tut, und legt das, wonach du
am häufigsten greifst, einen Tipp entfernt bereit – ohne ein Spiel oder eine Vollbild-App verlassen zu müssen.

- **Für kleine Bildschirme, per Touch oder Maus.** Große Bedienflächen, Wischgesten, eine feste Menüleiste und Layouts,
  geprüft bei 800 × 480, 1024 × 600 und 1280 × 720, mit eigener Anordnung für Hochformat-Bildschirme. Alles geht genauso
  mit Maus und Tastatur; beim Antippen eines Touchpanels bleibt der Mauszeiger auf dem Hauptmonitor.
- **Auch in deiner Hand.** Kein zweiter Monitor? Dein iPhone, iPad oder Android-Handy oder -Tablet kann dasselbe
  Dashboard zeigen, mit eigenem Layout und Rechten, die du pro Gerät festlegst. Dein PC stellt es nur im Heimnetz
  bereit; standardmäßig aus. Mehr unter [Handy und Tablet](#handy-und-tablet-freiwillig).
- **Folgt dem, was du tust, wenn du willst.** Mit den automatischen Ansichten wechselt EmberDeck von selbst: Gaming,
  wenn ein Spiel läuft, Medien bei Musik, Development, wenn KI-Agenten arbeiten, Standby, wenn du weg bist.
  Standardmäßig aus; jede Regel lässt sich ändern, und jede Ansicht kann Programmen oder Uhrzeiten deiner Wahl folgen.
- **Ganz nach deinem Geschmack.** Fertige Vorlage wählen, dann Widgets verschieben, vergrößern und ergänzen, eigene
  Widgets ohne Code direkt auf dem Dashboard bauen und zwischen zwei Designs wählen, **Classic** mit ruhigen, deckenden Flächen und **Glass** mit
  Lichtbrechung am Kartenrand, dazu zehn Themes in Hell und Dunkel. Auch Standby gestaltest du selbst: sechs
  Vorlagen mit Live-Vorschau, eigener Hintergrund und jedes Widget.
- **Lokal und ehrlich.** Kein Konto, kein Cloud-Dienst für deine Daten; anonyme Nutzungszahlen (eine zufällige ID und
  die Version), die du abschalten kannst, im Installer und jederzeit später. Fehlende Werte werden als nicht verfügbar gezeigt, nie erfunden. Smart Home,
  KI-Agenten und Discord sind freiwillige Erweiterungen.

## Einblicke

<p align="center">
  <img src="docs/media/clip-views.webp" width="88%" alt="Wechsel zwischen den Ansichten Start, Gaming, Medien und Standby von EmberDeck auf einem Panel mit 1280 × 720">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/view-gaming.webp" alt="Gaming-Ansicht: die Bildrate groß auf dem Bild des laufenden Spiels, die Linie der letzten zehn Minuten, Grafikkarte, Prozessor und RAM, die Leute eines Discord-Gesprächs und eine Reihe großer Tasten"></td>
    <td width="50%"><img src="docs/media/view-media.webp" alt="Medien-Ansicht: das Cover als Schallplatte mit einem Ring als Zeitleiste, daneben die offenen Player, Titel, Tasten, Musik-Apps, Lautstärke und Ausgabegerät"></td>
  </tr>
  <tr>
    <td><b>Gaming</b>: FPS mit den letzten zehn Minuten, Grafikkarte, Prozessor und RAM, dein Discord-Gespräch (optional) und deine Spielebibliothek.</td>
    <td><b>Medien</b>: das Cover als Schallplatte zum Antippen und Ziehen, dazu deine offenen Player und Musik-Apps.</td>
  </tr>
  <tr>
    <td><img src="docs/media/view-development.webp" alt="Development-Ansicht: was Codex und Claude Code gerade tun, auf zwei großen Karten mit ihren Nutzungslimits, darunter die letzte Stunde"></td>
    <td><img src="docs/media/view-standby.webp" alt="Standby-Ansicht: eine sehr große Uhr auf Schwarz, klein darum der nächste Termin, das Wetter und der Weg zurück"></td>
  </tr>
  <tr>
    <td><b>Development</b>: was Codex und Claude Code (beide optional) gerade tun, und die letzte Stunde.</td>
    <td><b>Standby</b>: eine Sache ganz groß: meist die Uhr, sonst was gerade ansteht oder wer auf dich wartet.</td>
  </tr>
  <tr>
    <td><img src="docs/media/dashboard-evening.webp" alt="Eine Start-Seite für einen Spieleabend: Uhr, HDR-Schalter für zwei Bildschirme, neun Shortcuts, Musik, Knöpfe für Screenshots und Clips, „Vom Handy“ und der Audiomixer (englische Oberfläche)"></td>
    <td><img src="docs/media/shortcut-editor.webp" alt="Der Editor der Shortcuts-Karte: links das Regal mit offenen Programmen, Spielen und Apps, rechts die echte Karte mit neun Knöpfen (englische Oberfläche)"></td>
  </tr>
  <tr>
    <td><b>Deine eigene Seite</b>: hier mit Audiomixer, HDR, Aufnahmen und dem, was dein Handy schickt (optional).</td>
    <td><b>Shortcuts</b>: Drück lange auf die Karte und wähle, was ein Knopf tun soll.</td>
  </tr>
</table>

Weitere Bilder, alle Themes, die Uhrendesigns, die Hardware-Details und die Einrichtung:
[Bildergalerie](docs/screenshots.md).

## Funktionen

| Bereich | Was du bekommst |
| --- | --- |
| **Dashboard** | Bis zu 12 wischbare Start-Seiten im feinen 24 × 12-Raster (im Hochformat 12 × 24, automatisch oder selbst angeordnet; zwei gröbere Raster zur Wahl), dazu feste Ansichten Gaming, Medien, Development, Discord und Standby, die auch von selbst wechseln können (standardmäßig aus; etwa nach Spiel, Programm im Vordergrund oder Uhrzeit). Rückgängig/Wiederholen, ganze Bearbeitung verwerfen, Position und Größe auch per Tastatur; automatisches Speichern. |
| **37 Widget-Arten** | Uhr (14 Designs von digital und Flip bis Wortuhr und Tagesbogen, jede Zeitzone), Wetter, Hardware-Sensoren, Laufwerke, Akkus kabelloser Geräte, Energiepläne, Netzwerk, Medien, Audiomixer, Audiogerät, Lautstärke, Mikro stumm, Nicht stören, PC-Steuerung, PC-Aktionen, HDR (ein Schalter für jeden Bildschirm, der es kann, auch vom Handy oder Tablet), **Aufnahme** (ein Screenshot von jedem Bildschirm mit einem Tipp und, wenn du es einschaltest, die letzten 5 Sekunden bis 5 Minuten als Clip), Shortcuts, Fenster, Timer (eigene Zeit, wiederholter Alarm) und Musik-Sleep-Timer, Notizen, Checklisten, Bilderrahmen, Nachrichten (RSS/Atom), Spiele, Steam-Freunde, OLED-Schutz, Meldungen, **Vom Handy** (die Mitteilungen deines Android-Handys und die Fotos und Dateien, die deine Geräte schicken), Kalender, Home-Schalter, Discord, KI-Center, Nutzungslimits, Kurse, GitHub und **eigene Widgets**, direkt auf dem Dashboard zusammengestellt, aus fertigen oder Teil für Teil. Kleine Karten zeigen das Wichtigste, große zusätzlich Verläufe und Bedienung. |
| **Systemüberwachung** | CPU-, GPU- und RAM-Auslastung, GPU-Temperatur und VRAM, CPU-Package-Temperatur bei Intel- und AMD-Ryzen-Prozessoren, Laufwerke (Belegung, Lese- und Schreibtempo, Zustand, Temperatur, soweit das Laufwerk sie meldet; SATA-Laufwerke unter Windows 10 nur, wenn EmberDeck als Administrator läuft), Akkustand kabelloser Mäuse, Tastaturen, Headsets und Controller (alles, was Windows kennt, Logitech-Empfänger sowie Listen von Razer-Mäusen, Flydigi-Controllern und Funktastaturen), Windows-Energiesparpläne mit einem Tipp wechseln, Netzwerkdurchsatz, Ping und Paketverlust, mit Verläufen und Warnschwellen, auf Wunsch mit Tiefst- und Höchstwert jeder Temperatur seit dem Start. Ein Tipp auf die Hardware-Karte öffnet Detailansichten: die letzte Stunde, Takt und Temperaturen je Bauteil und die Programme mit der größten Prozessor-, Grafik- oder Speicherlast (nur mit Namen). Ein Speedtest in der Netzwerk-Ansicht, den nur du startest, misst deinen Anschluss gegen die Server von Cloudflare oder, wenn du es wählst, einen LibreSpeed-Server in Frankfurt. |
| **Shortcuts** | Ein Tipp startet eine App oder ein Spiel, öffnet eine Webseite, einen Ordner oder eine Windows-Einstellung, drückt Tasten, tippt einen Text oder macht einen Screenshot und schaltet Musik, Ton, HDR, Helligkeit, Nicht stören, Energieplan, Ansicht oder Theme, auch mehreres nacheinander. Du baust sie direkt auf dem Dashboard, aus einem Regal mit einer Suche, die Alltagswörter versteht. Auf Wunsch zeigt die Karte andere Knöpfe, solange ein bestimmtes Programm vorne ist (standardmäßig aus). Mit Discord, Home Assistant, Claude Code und Codex kommen weitere dazu (alles freiwillig). |
| **Gaming** | Erkennt laufende Spiele (auch mit Anti-Cheat oder fremden Launchern), misst FPS, 1-%- und 0,1-%-Lows und Frametime, zeichnet die letzten zehn Minuten als Linie, zeigt Grafikkarte, Prozessor und RAM groß daneben und markiert hohe Temperaturen, startet Spiele aus Steam, Epic Games, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games und von Windows erkannte Spiele. Bibliotheksansicht mit Suche, Filtern, Favoriten, eigenen Namen, ausgeblendeten und selbst hinzugefügten Spielen; optional Steam-Freunde. |
| **Audio und Medien** | Steuert jede Windows-Mediensitzung, wechselt zwischen offenen Playern und öffnet deine Musik-Apps. Jede Lautstärke ist ein großer Regler, für die Ausgabe, jede App und das Mikrofon: irgendwo darauf ziehen, zum Stummschalten antippen. Der Mixer zeigt dein Spiel und was du wirklich hörst, jede App einmal, und behält die Apps, die du anheftest. EmberDeck wechselt mit einem Tipp zwischen Headset und Lautsprechern; speichert Audioprofile (Ausgabe, Mikrofon und Lautstärken mit einem Tipp, auf Wunsch je Ansicht); ein Sleep-Timer pausiert die Musik (mit eigener Zeit, auf Wunsch über 1, 3 oder 5 Minuten langsam leiser). Optionale Spotify-Erweiterung mit Warteschlange, Playlists (öffnen und ab jedem Titel abspielen), Lieblingssongs und Geräten. |
| **Alltag** | Notizen und Checklisten direkt auf dem Dashboard (im Profil und in den Sicherungen gespeichert), ein Bilderrahmen für einen Ordner oder ausgewählte Bilder, Nachrichten aus eigenen Feeds. |
| **Individualisierung** | Zwei Designs (**Classic**, **Glass**), elf Dashboard-Vorlagen, zehn Themes in Hell und Dunkel (darunter ein schlichtes, flaches ohne Glas) und ein weihnachtliches vom 1. Dezember bis 6. Januar, ein Theme-Editor für eigene Farben (Karten, Fenster, Partikel, Farbton), merkbare Akzentfarben, acht gezeichnete Hintergründe oder eigenes Bild, Video, Diashow oder Wallpaper-Engine-Element, jede installierte Schrift, Kartenstile, mehrere Profile und tägliche Sicherungen. Der Start ist ruhig: „Bewegung reduzieren“ ist standardmäßig an, ein Schalter bringt Partikel und Animationen. |
| **Komfort** | Oberfläche auf Deutsch oder Englisch, fehlertolerante Suche in Einstellungen und Widget-Bibliothek, Einstellungen öffnen dort, wo du sie verlassen hast, Anleitungsseiten für die optionalen Integrationen, geführte Ersteinrichtung mit Live-Vorschau, interaktive Tour (und eine kurze zu den Neuheiten nach einem Update), globale Tastenkürzel, läuft im Infobereich statt in der Taskleiste, Autostart nur bei angeschlossenem Panel, OLED-Schutz für einen anderen Monitor, eigene Meldungen mit Nicht stören. |
| **Handy & Tablet** (freiwillig, standardmäßig aus) | Ein iPhone, iPad oder Android-Handy bzw. -Tablet im Heimnetz kann das Dashboard statt oder neben einem zweiten Monitor zeigen (auf einem PC mit nur einem Monitor wählt der Installer **Handy & Tablet** vor), einmal gekoppelt mit einem Vergleichscode, den du am PC bestätigst. Unter Android zeigt die **EmberDeck-App** es im Vollbild und hält den Bildschirm an; EmberDeck installiert und koppelt sie einmal per USB-Kabel, danach läuft sie auch über WLAN (Updates kommen über das Kabel). iPhone und iPad koppelst du per QR-Code: scannen, Seite zum Home-Bildschirm hinzufügen, dort denselben QR-Code fotografieren (oder den kurzen Code eintippen). Gestaltet wird am PC im Fenster **Handy & Tablet**, mit der echten Seite des Geräts in der Mitte: Du behältst die Seiten deines PC-Dashboards oder ziehst Widgets auf eigene Seiten. Hoch- oder Querformat ordnest du an, das andere ordnet sich von selbst. Aussehen, Standby und Rechte stellst du je Gerät ein. Jedes Widget passt auf dem Handy in seine Karte, ohne darin zu scrollen, und auf dem Handy ist der Inhalt der Knopf (Avatar, Cover oder Lampe antippen und ziehen; was nicht passt, öffnet sich in einem Blatt; Tablets behalten die Knöpfe). **Standardmäßig darf ein neues Gerät alles**, und du kannst im Installer, in der Einrichtung, beim Koppeln oder später je Gerät weniger erlauben: **Bedienen** (Musik, Lautstärke, Smart Home), Programme und jede Art Shortcut starten, **PC-Aktionen** (Sperren, Neu starten, Herunterfahren …), **PC-Steuerung** (Helligkeit, Nicht stören, Energieplan, OLED-Schutz, HDR, Küchentimer, Fenster), Discord-Knöpfe (freiwillige Discord-Anbindung), KI-Freigaben (freiwillig: Codex oder Claude Code), Dateien an den PC senden und jeden Datenbereich. Der PC zeigt keine Mitteilung, wenn ein Gerät etwas auslöst; Starts, PC-Aktionen, PC-Steuerung, Discord-Aktionen und KI-Antworten hinterlassen eine Zeile in seinem lokalen Protokoll. Fotos und Dateien schickst du vom Gerät direkt in einen Ordner auf deinem PC, ohne Kabel und ohne Cloud. Der PC kann auch die Mitteilungen eines Android-Handys zeigen, von den Apps, die du dort wählst (EmberDeck-App; aus, bis du es an beiden erlaubst). **Es klappt nicht?** prüft am PC, warum sich ein Gerät nicht verbindet. Die WLAN-Verbindung ist nicht verschlüsselt (mit Rechten, die am PC wirken, könnte jemand sie auslösen, der deinen WLAN-Verkehr verändern kann), und ausprobiert ist es bisher nur auf einem iPhone und in einem Android-Emulator. Voraussetzungen und Grenzen: [Handy und Tablet als Anzeige](docs/phone-and-tablet.de.md). |
| **Updates** | Installiert neue Releases von GitHub nach einem kurzen Countdown selbst (oder meldet sie nur, wenn du willst), nur mit gültiger Release-Signatur, mit Update-Bildschirm auf dem Panel statt Setup-Fenster; Einstellungen und Dashboards bleiben. |

### Freiwillige Integrationen

Nichts davon ist nötig, um EmberDeck zu nutzen. Einrichten jederzeit unter **Einstellungen**. Für Home Assistant
und Discord gibt es in der Einrichtung und in den Einstellungen eine aufklappbare Schritt-für-Schritt-Anleitung,
ausführlich auch als [deutsche Anleitung](docs/integrations.de.md).

| Integration | Was sie bringt | Was du brauchst |
| --- | --- | --- |
| [Home Assistant](docs/integrations.de.md#home-assistant) | Lichter, Steckdosen und Szenen schalten, Licht dimmen, Rollläden, Thermostate und Lautsprecher einstellen (geprüft gegen das, was das Gerät meldet), Termine, Haushaltsmeldungen | Adresse deines Home Assistant (HTTPS auch mit eigenem Zertifikat, nachdem du seinen Fingerabdruck bestätigt hast) und ein Long-Lived Access Token |
| [Wetter](docs/integrations.md#weather) | Aktuell, stündlich und mehrere Tage (Open-Meteo) | Einen selbst gewählten Ort |
| [Discord](docs/integrations.de.md#discord) | Eine Ansicht wie Discord selbst: die Kanäle mit den Leuten darin, das Gespräch mit großen Gesichtern und auf Wunsch deine Textkanäle (schreiben bleibt in Discord). Ein Tipp auf ein Gesicht schaltet jemanden für dich stumm; eine große Mikrofon-Taste sagt, ob dich die anderen hören; einen Stream im Pop-out-Fenster aufs Panel holen | Discord-Desktop-App und eine eigene, kostenlose Discord-Anwendung |
| [Codex und Claude Code](docs/integrations.md#ai-coding-agents-codex-and-claude-code) | Aufgaben mit dem ganzen Gespräch im KI-Center, Freigaben und Auswahlfragen von Claude am Panel (auf Wunsch auch für Claude-Sitzungen im eigenen Terminal), Nutzungslimits mit Prognose bis zum Reset | Ein ChatGPT-Konto (auch ein kostenloses) oder ein bezahltes Claude-Konto; [Installieren und Anmelden](docs/integrations.md#connecting-codex-or-claude-code) beginnen mit einem Knopf in den Einstellungen |
| [Besseres Spiel-Artwork](docs/integrations.md#games-and-fps) | Cover und breite Bilder von SteamGridDB | Einen kostenlosen SteamGridDB-API-Schlüssel |
| [GitHub](docs/integrations.de.md#github) | Sterne, Downloads je Release, Issues, Pull Requests und Actions-Builds beliebiger Repositories; Fehler oder Wünsche melden | Für öffentliche Repositories nichts; ein Token für mehr Abfragen, private Repositories und direktes Anlegen von Issues |
| [Nachrichten](docs/integrations.de.md#nachrichten-feeds) | Schlagzeilen aus selbst hinzugefügten RSS- und Atom-Feeds | Feed-Adressen |
| [Kurse](docs/integrations.de.md#kurse) | Kryptowährungen und Aktien mit Verlauf und Kurswarnung, nur zum Beobachten | Für Krypto nichts (ein kostenloser CoinGecko-Schlüssel aktualisiert öfter); ein kostenloser Twelve-Data-Schlüssel für Aktien |
| [Steam-Freunde](docs/integrations.de.md#steam-freunde) | Wer online ist und was gespielt wird; Bibliothekseinträge für gekaufte, nicht installierte Spiele | Einen kostenlosen Steam-Web-API-Schlüssel und eine öffentliche Freundesliste |
| [Spotify](docs/integrations.de.md#spotify) | Herz für den laufenden Titel, Warteschlange, Playlists, Lieblingssongs, zuletzt gehört und Geräte in der Medienansicht | Eine eigene Spotify-App und Spotify Premium |

## Anpassen

<p align="center">
  <img src="docs/media/clip-edit.webp" width="88%" alt="Bearbeitungsmodus: Widget verschieben, Änderung rückgängig machen und Widget-Bibliothek öffnen">
</p>

**Einstellungen → Layout anpassen** öffnen, dann Widgets an ihren Platz ziehen, an der Ecke vergrößern und neue aus der
Bibliothek hinzufügen. Beim Vergrößern zeigt jede Karte schon, wie sie danach aussieht, und ein Nachbar-Widget rückt zur
Seite, wenn dort Platz ist. Die Widget-Bibliothek zeigt jedes Widget vor dem Hinzufügen live mit deinen eigenen Daten,
in fertigen Größen oder deiner eigenen und mit einer Schnellauswahl wie dem Design einer Uhr. Kurse, GitHub und
Nachrichten richtest du direkt auf der Karte ein. Im normalen Betrieb ist das Layout gesperrt, ein Tipp verschiebt also
nie aus Versehen etwas. Bei **Handy & Tablet** allein heißt der Knopf **Handy-Layout anpassen** und öffnet das eigene
Layout des Handys; bei **Beides** fragt **Layout anpassen …**, ob du den PC-Bildschirm oder ein Gerät meinst.

<p align="center">
  <img src="docs/media/theme-ocean.webp" width="32%" alt="Übersicht im Theme Tiefsee mit Quallen und Lichtstrahlen">
  <img src="docs/media/theme-sakura-light.webp" width="32%" alt="Übersicht im hellen Theme Kirschblüte">
  <img src="docs/media/theme-cyber.webp" width="32%" alt="Übersicht im Theme Neon-Horizont mit Neonraster und Skyline">
</p>

## Handy und Tablet (freiwillig)

<p align="center">
  <img src="docs/media/phone-portrait.webp" width="24%" alt="Das EmberDeck-Dashboard auf einem Handy im Hochformat in einem allgemein gezeichneten Handy-Rahmen: Uhr, Wetter, die bis zur Lautstärke gefüllte Kachel, Audiogerät, Hardware, Mikro stumm und Shortcut-Kacheln, alles erfundene Demodaten (englische Oberfläche)">
  <img src="docs/media/clip-phone.webp" width="72%" alt="Koppeln im Fenster Handy und Tablet am PC: Gerät koppeln fragt, welches Gerät es ist, und führt durch die Schritte, das Demo-Handy ist gekoppelt, und das Fenster zeigt seine echte Seite (Demodaten; der Vergleichscode wird in einem eigenen Windows-Dialog bestätigt, nicht im Bild; englische Oberfläche)">
</p>

Kein zweiter Monitor, oder das Dashboard auch in der Hand? Ein iPhone, iPad oder Android-Handy bzw. -Tablet im Heimnetz
kann es zeigen, ohne App aus dem Store, ohne Konto und ohne Cloud-Dienst: Dein PC liefert die Seite selbst, nur im
eigenen Netz. Standardmäßig ist es **aus**. iPhone und iPad scannen einen QR-Code, legen die Seite auf den
Home-Bildschirm und fotografieren dort denselben QR-Code; danach startet sie wie eine App. Android nutzt die **EmberDeck-App**; sie zeigt das Dashboard im Vollbild und hält den Bildschirm
an, solange der PC verbunden ist: EmberDeck installiert sie einmal per USB-Kabel (adb) und koppelt sie; danach geht sie als dasselbe Gerät auch über
WLAN und sagt Bescheid, wenn ein Update auf das Kabel wartet. Ein Gerät koppelst du einmal und bestätigst am PC einen
Vergleichscode.

Gestalten und einstellen kannst du ein Gerät am PC, im Fenster **Handy & Tablet**. Es zeigt das Gerät mit seiner echten
Seite: Du behältst die Seiten deines PC-Dashboards oder ziehst Widgets auf eigene Seiten, änderst ihre Größe und
sortierst die Seiten. Hoch- oder Querformat ordnest du an, das andere ordnet sich von selbst. Jedes Widget passt auf dem
Handy in seine Karte. Aussehen, Standby und Rechte stellst du je Gerät ein.

Auf dem Handy bedienst du eine Karte an ihrem Inhalt – auf deinen Avatar in der Discord-Karte tippen schaltet das
Mikrofon stumm, aufs Cover tippen pausiert, auf einer Lampe ziehen dimmt sie –, und **+N** öffnet, was nicht passt, in
einem Blatt; Tablets behalten die Knöpfe (eine Einstellung je Gerät ändert das). **Was ein Gerät darf, legst du fest**:
Standardmäßig darf ein neues Gerät alles – Musik und Smart Home bedienen, Programme und jede Art Shortcut starten,
PC-Aktionen und PC-Steuerung, Discord-Knöpfe (freiwillige Discord-Anbindung), KI-Freigaben (freiwillig: Codex oder
Claude Code), jeden Datenbereich. **Nur ansehen** oder eine eigene Auswahl ist im Installer, in der Einrichtung und
später je Gerät ein Tipp; beim Koppeln bestätigst du die Rechte am PC. Der PC zeigt keine Mitteilung, wenn ein Gerät
etwas auslöst: Starts, PC-Aktionen, PC-Steuerung, Discord-Aktionen und Antworten auf KI-Anfragen hinterlassen eine Zeile
in seinem lokalen Protokoll, mit gekürzter Geräte-Kennung. Die Einrichtung fragt, welches Gerät du verbindest, und zeigt
den passenden Weg; verbindet sich ein Gerät nicht, prüft **Es klappt nicht?** am PC die üblichen Ursachen und nennt den
nächsten Schritt.

**Unterwegs (freiwillig, standardmäßig aus).** Unter **Einstellungen → Handy & Tablet → Unterwegs (über Tailscale)** den
Schalter **Auch unterwegs erreichbar** einschalten, dann erreichen die schon gekoppelten Geräte EmberDeck über dein
eigenes, privates Tailscale-Netz, mit derselben Kopplung und denselben Rechten. Tailscale installierst und meldest du
selbst am PC und am Handy an; EmberDeck installiert und ruft es nie auf, öffnet keinen Port im Router und antwortet nur
im Tailscale-Netz, über eine eigene Firewall-Regel. Die Android-App und die Seite auf iPhone oder iPad lernen den Weg von
selbst und wechseln ohne Nachfrage zwischen zu Hause und unterwegs, mit demselben Symbol; öffne EmberDeck nach dem
Einschalten nur einmal zu Hause. Geprüft ist das mit automatischen Tests und mit der App im Android-Emulator, noch nicht
mit jedem Handy über ein echtes VPN. Siehe [Fernzugriff](docs/remote-access.md) (Englisch).

Grenzen: Die WLAN-Verbindung ist nicht verschlüsselt (einfaches HTTP im Heimnetz) – mit Rechten, die am PC wirken,
könnte jemand sie auslösen, der deinen WLAN-Verkehr mitlesen und verändern kann; nutze sie also nur im eigenen Netz oder
per Kabel. Ein iPhone oder iPad bleibt nur mit seiner eigenen Einstellung zur Bildschirmsperre wach. Aufgaben abhaken
und neue Aufgaben und Notizen hinzufügen geht auch am Gerät, bearbeiten und löschen nur am PC. Ausprobiert ist bisher
nur eine Vorabversion auf einem iPhone und der Android-Weg samt App in einem Android-Emulator (sonst automatische Tests,
auch für die direkte Bedienung); ein echtes Android-Gerät noch nicht. Voraussetzungen, Rechte und alle Grenzen: [Handy
und Tablet als Anzeige](docs/phone-and-tablet.de.md).

## Installation

**Voraussetzungen:** Windows 10 ab Version 2004 oder Windows 11, 64 Bit (x64). Das Setup prüft die Microsoft Edge
WebView2 Runtime und bietet die Installation an. Ein Touchscreen ist optional; Maus und Tastatur funktionieren überall.

1. Oben auf **Download for Windows** (Für Windows herunterladen) klicken: Das Setup wird sofort heruntergeladen. Es
   liegt auch im [aktuellen Release](../../releases/latest), zusammen mit den Versionshinweisen.
2. Starten. Oben rechts wählt **Deutsch | English** die Sprache. **Für alle Benutzer** beibehalten: Windows fragt einmal
   nach Adminrechten, danach misst ein kleiner EmberDeck-Dienst die FPS und bei Intel- und AMD-Ryzen-Prozessoren die
   CPU-Temperatur. Dafür lädt das Setup bei Bedarf den signierten PawnIO-Treiber von der offiziellen Quelle
   (standardmäßig an; du kannst es unter **Optionen** ausschalten). Oder unter **Optionen** **Nur für mich** wählen, um
   ohne Adminrechte zu installieren. **Abbrechen** stoppt die Installation; eine Neuinstallation entfernt dabei die
   schon kopierten Dateien wieder.
3. Die letzte Seite hat drei Häkchen, alle schon gesetzt: EmberDeck jetzt starten, mit Windows starten und [anonyme
   Nutzungszahlen](docs/PRIVACY.de.md#anonyme-nutzungszahlen) senden. Nimm heraus, was du nicht möchtest, und drücke
   **Fertig**.
4. EmberDeck startet mit einer kurzen Einrichtung: Sprache, Bildschirm und Ausrichtung, Interessen und Dashboard-Vorlage
   wählen. Überspringen geht, wiederholen jederzeit unter **Einstellungen → Hilfe & Info**.

> [!IMPORTANT]
> Das Setup ist noch nicht signiert. Der Browser meldet eventuell, dass die Datei selten heruntergeladen wird, und
> Windows SmartScreen zeigt beim ersten Start *„Der Computer wurde durch Windows geschützt“*: **Weitere Informationen →
> Trotzdem ausführen**. Optional die Datei mit `SHA256SUMS.txt` aus dem Release vergleichen. Ist unter Windows 11 die
> *Intelligente App-Steuerung* aktiv, lassen sich unsignierte Programme gar nicht installieren, und ein installiertes
> EmberDeck kann beim nächsten Start blockiert werden. Setup und **Einstellungen → Sicherheit & Kompatibilität** prüfen
> das und zeigen, was Windows wirklich blockiert; EmberDeck ändert nie selbst eine Windows-Sicherheitseinstellung. Bitte
> SmartScreen oder den Virenschutz nicht abschalten. Details: [Windows-Sicherheit und
> EmberDeck](docs/windows-security.de.md).

Spätere Versionen installieren sich selbst: EmberDeck lädt das neue Release im Hintergrund, prüft Signatur und
Prüfsumme, zählt 60 Sekunden herunter (mit **Später**) und installiert es. Im Installer oder unter **Einstellungen →
Hilfe & Info** lässt sich das auf **Manuell** stellen: Der Download wird genauso vorbereitet, und ein Hinweis fragt bei
jedem Start, bis du installierst. Die Update-Prüfung selbst lässt sich nicht abschalten. Schritt für Schritt mit
Bildern: [Erste Schritte](docs/getting-started.md).

## Datenschutz und Sicherheit

- Alles läuft auf deinem PC. Es gibt kein Konto, keinen Cloud-Dienst für deine Daten und keine Werbung. Das
  Einzige, was EmberDeck an das Projekt senden kann, sind die anonymen Nutzungszahlen: eine zufällige Installations-ID und
  die Version, alle 30 Minuten, damit aktive Installationen gezählt werden können. Auf der letzten Seite einer
  Neuinstallation ist ihr Häkchen schon gesetzt; nimm es heraus, wenn du sie nicht möchtest. Bevor du dort **Fertig**
  drückst, wird nichts gesendet, und ohne Entscheidung fragt EmberDeck einmal in der App, ohne Vorauswahl. Ändern jederzeit
  unter **Einstellungen → Hilfe & Info → Nutzungszahlen** ([Details](docs/PRIVACY.de.md#anonyme-nutzungszahlen)). Die
  freiwillige [Handy- und Tablet-Anzeige](docs/phone-and-tablet.de.md) ist ein lokaler Server in deinem eigenen Netz,
  standardmäßig aus; unterwegs ist sie nur erreichbar, wenn du den freiwilligen [Fernzugriff](docs/remote-access.md)
  über dein eigenes Tailscale-Netz einschaltest; die freiwillige EmberDeck-App für Android sammelt nichts und spricht
  nur mit deinem PC (Safe-Browsing-Abfragen und Nutzungsdaten ihrer WebView sind aus).
- Verbindungen ins Internet entstehen durch Funktionen, die du einrichtest, durch Programme, die du schon nutzt (Anzeige
  der Nutzungslimits eines angemeldeten Claude Code oder Codex, nur geprüft, solange sie zu sehen ist; eine winzige
  Claude-Anfrage bei **Aktualisieren** oder, wenn du es einschaltest, alle 15 Minuten; Cover deiner Steam- und Epic-Spiele), durch
  den Speedtest nur, wenn du ihn startest (Cloudflare oder, wenn du LibreSpeed wählst, Clouvider in Frankfurt sieht
  deine IP-Adresse und die Messung), durch die Latenzmessung des Netzwerks (ein Ping an `1.1.1.1` oder ein gewähltes
  Ping-Ziel alle 5 Sekunden, nur solange ein Ping angezeigt wird) und durch die Update-Prüfung bei GitHub (alle 30
  Minuten) samt Download einer neuen Version. Nachrichten, Kurse, GitHub, Steam-Freunde und Spotify verbinden sich erst,
  wenn du sie einem Widget hinzufügst oder einrichtest, und nur solange sie gebraucht werden. Die vollständige Liste:
  [docs/PRIVACY.de.md](docs/PRIVACY.de.md).
- EmberDeck nimmt nichts von selbst auf. Nur wenn du im Widget **Aufnahme** Clips einschaltest, hält es die letzten Sekunden
  des Bildschirms und den Ton des PCs im Arbeitsspeicher; auf die Platte kommen sie erst, wenn du tippst, und
  EmberDeck lädt sie nie hoch.
- Tokens und Schlüssel liegen in Windows DPAPI oder der Windows-Anmeldeinformationsverwaltung, nie im Profil, in
  Exporten, Logs oder Berichten. Ein Profil-Export lässt Persönliches standardmäßig weg (**Persönliches
  weglassen**), und **Einstellungen → Hilfe & Info → EmberDeck vollständig entfernen** nimmt EmberDecks Änderungen an
  Windows zurück, bevor es deinstalliert.
- **Einstellungen → Problem melden** sucht bekannte Ursachen und speichert, falls das nicht hilft, einen Textbericht
  für eine Fehlermeldung: Namen, Pfade, Adressen und Tokens werden ersetzt, die Vorschau zeigt jede Zeile, und nichts
  wird hochgeladen.
- Jede Änderung durchläuft Secret-, Datenschutz-, Abhängigkeits- und statische Code-Prüfungen; Releases enthalten
  SHA-256-Prüfsummen, eine Signatur der Prüfsummenliste, die der Updater in der App prüft, und eine
  Software-Stückliste (SBOM). Sicherheitslücken bitte vertraulich melden: [SECURITY.md](SECURITY.md).

## Stand und bekannte Grenzen

EmberDeck läuft täglich auf dem PC des Entwicklers, ist aber noch eine Vorschau:

- Die Oberfläche gibt es auf Deutsch und Englisch; weitere Sprachen sind noch nicht übersetzt.
- Touch ist auf einem echten Panel getestet. OLED-Schutz über zwei Monitore sowie andere Bildschirmgrößen und
  Skalierungen wurden erst an einem Aufbau ausprobiert. Die Oberfläche wird mit automatischen Tests in der echten
  Windows-App geprüft.
- Das Design **Glass** braucht mit eingeschalteten Animationen des Themes deutlich mehr Rechenleistung als **Classic**;
  mit „Bewegung reduzieren“ (Standard) ist der Unterschied klein.
- Neu in 0.37: Eine frühere Testversion lief auf einem echten Touchpanel: die Ansichten Gaming und Medien, ein Discord-Gespräch, Standby
  mit Home Assistant und der Audiomixer. Was danach umgebaut wurde, ist nur mit Demodaten und automatischen Tests geprüft. Noch nicht
  ausprobiert: die neuen Ansichten auf einem echten Handy oder Tablet und Codex oder Claude Code aus EmberDeck heraus zu installieren oder
  anzumelden.
- Neu in 0.36 und bisher nur kurz ausprobiert: HDR umschalten und Screenshots auf einem PC mit zwei Bildschirmen, und ein
  iPhone mit einem Foto des QR-Codes koppeln. Clips neben einem echten Spiel sind noch nicht ausprobiert (geprüft mit
  Testfenstern).
- Die Mitteilungen eines Android-Handys am PC und das Senden von Fotos und Dateien sind nur mit dem Android-Emulator und mit
  der Technik der Browser am PC ausprobiert, noch nicht mit einem echten Handy.
- Hochformat-Anordnung und CPU-Temperatur bei AMD Ryzen hat der Entwickler noch nicht an einem echten Hochformat-Panel
  bzw. AMD-Prozessor ausprobiert.
- Discord-Sprachfunktionen brauchen eine eigene Discord-Anwendung, weil Discord seine lokale Schnittstelle begrenzt.
  Textkanäle lassen sich nur lesen; einen erlaubten Weg zum Senden bietet Discord für EmberDeck nicht.
- Akkustände kommen nur von Geräten, die sie Windows melden (Bluetooth, Controller), die Logitechs HID++ sprechen oder
  auf einer Liste von Razer-Mäusen, Flydigi-Controllern und Funktastaturen stehen (Abfragen nach Protokollbeschreibungen
  aus der Community, erst mit wenigen echten Geräten geprüft); andere Funkgeräte (etwa weitere Razer-Geräte, Corsair,
  SteelSeries) erscheinen als „nicht lesbar“, statt geschätzt zu werden.
- Die neuen Widgets und Integrationen sind mit automatischen Layout-Tests und Demodaten geprüft; GitHub, Feeds, Kurse,
  Steam, Spotify und Discord-Textkanäle brauchen noch Prüfungen mit echten Konten (siehe [BUGS.md](BUGS.md)).
- Releases sind noch nicht signiert (ein öffentlich vertrauenswürdiges Zertifikat ist in Arbeit, noch ohne Termin). Mit
  eingeschalteter Intelligenter App-Steuerung kann Windows EmberDeck blockieren; das erklärt
  [Windows-Sicherheit und EmberDeck](docs/windows-security.de.md).
- Handy- und Tablet-Anzeige (freiwillig): bisher nur auf einem iPhone und in einem Android-Emulator ausprobiert, auch
  die EmberDeck-App (sonst automatische Tests); die WLAN-Verbindung ist unverschlüsselt (einfaches HTTP im Heimnetz),
  auch für die Rechte, die am PC wirken und die ein neues Gerät standardmäßig hat; die App wird nur per USB-Kabel
  installiert und aktualisiert; ein iPhone oder iPad bleibt nur mit seiner eigenen Einstellung wach; kein Vollbild auf dem
  iPhone; braucht iOS bzw. iPadOS 17 oder Android 10 mit Android System WebView 122. Details:
  [Grenzen](docs/phone-and-tablet.de.md#grenzen).
- Unterwegs über Tailscale (freiwillig): Der Wechsel zwischen zu Hause und unterwegs ist mit automatischen Tests, in
  Safaris Technik und im Android-Emulator geprüft, nicht mit jeder Art von Handy; eine Browserseite muss vorher einmal zu
  Hause offen gewesen sein; unterstützt wird nur Tailscale. Details: [Grenzen](docs/remote-access.md#limits) (Englisch).
- Der Speedtest kann auf sehr schnellen Anschlüssen (etwa ab 1 Gbit/s) etwas zu niedrig messen, weil sein Datenlimit
  eine Richtung nach wenigen Sekunden beendet; der Verlauf der Hardware-Details beginnt mit jedem Start von EmberDeck
  neu.

Vollständige Liste: [BUGS.md](BUGS.md) (Englisch). Fragen: [FAQ](docs/faq.md) (Englisch).

## Dokumentation

| Anleitung | Inhalt |
| --- | --- |
| [Erste Schritte](docs/getting-started.md) | Herunterladen, installieren, Einrichtung |
| [Benutzerhandbuch](docs/user-guide.md) | Ansichten, Widgets und Widget-Bibliothek, eigene Widgets, Uhrendesigns, Hardware-Details und Speedtest, Bearbeiten, Shortcuts, Themes, Einstellungen, Touch |
| [Integrationen](docs/integrations.de.md) | Home Assistant, Discord, SteamGridDB, GitHub, Nachrichten, Kurse, Steam-Freunde, Spotify; Wetter, KI-Agenten, Spiele und Sensoren [auf Englisch](docs/integrations.md) |
| [Handy und Tablet](docs/phone-and-tablet.de.md) | Freiwillige Anzeige auf iPhone, iPad oder Android: Einrichtung, Koppeln, Gestalten und Einstellen, Rechte, Grenzen |
| [Fernzugriff](docs/remote-access.md) | Freiwillig: gekoppelte Geräte unterwegs über dein eigenes Tailscale-Netz, mit den ehrlichen Grenzen |
| [Fehlerbehebung](docs/troubleshooting.md) | Häufige Probleme und Lösungen |
| [FAQ](docs/faq.md) | Kurze Antworten |
| [Entwicklung](docs/development.md) | Bauen, testen, Architektur, Releases |

Auf Deutsch gibt es die Anleitungen zu Integrationen, Handy und Tablet, Windows-Sicherheit und Datenschutz, die übrigen
auf Englisch.

## Mitmachen und Hilfe

Fehlerberichte und Ideen sind willkommen: [Issue öffnen](../../issues/new/choose), gern auf Deutsch, und bitte ohne
Tokens, Adressen oder persönliche Daten. EmberDeck wird von einer Person in der Freizeit gepflegt; Antworten können
dauern. Für Code-Beiträge: [CONTRIBUTING.md](CONTRIBUTING.md) und [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Fragen und Setups passen auch in die freiwillige [EmberDeck-Community auf Discord](https://discord.gg/T2rCt2Tjvh). Die
App verlinkt sie unter **Einstellungen → Hilfe & Info → Community** und bietet sie einmal von selbst an, nie wenn sie
sieht, dass du schon Mitglied bist ([Details](docs/user-guide.md#community), Englisch).

## Lizenz und Dank

EmberDeck steht unter der [MIT-Lizenz](LICENSE). Es baut auf .NET, WPF und WebView2, React, TypeScript, GridStack,
Lucide-Symbolen, LibreHardwareMonitor, NAudio, TraceEvent und Inno Setup auf; Wetterdaten kommen von
[Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Alle Drittanbieter-Lizenzen:
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

EmberDeck ist ein unabhängiges Projekt ohne Verbindung zu Microsoft, Valve, Epic Games, Discord, Home Assistant,
OpenAI oder Anthropic. Produktnamen dienen nur der Beschreibung der Kompatibilität.

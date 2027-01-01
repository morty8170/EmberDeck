# Home Assistant, Discord und Online-Dienste verbinden

[English](integrations.md) · Deutsch

Alle Verbindungen sind **freiwillig**. EmberDeck funktioniert ohne sie; Widgets, die eine fehlende Verbindung
brauchen, sagen das, statt Werte zu erfinden. Diese Seite beschreibt Home Assistant, Discord, SteamGridDB und die
Online-Dienste GitHub, Nachrichten-Feeds, Kurse, Steam-Freunde und Spotify. Wetter, Codex und Claude Code, Spiele,
Sensoren, Akkus und Laufwerke stehen in der [englischen Anleitung](integrations.md).

**In der App:** Dieselbe Anleitung gibt es aufklappbar unter **Anleitung: Home Assistant verbinden** bzw.
**Anleitung: Discord verbinden**: in der Ersteinrichtung (Schritt *Verbindungen*), unter **Einstellungen → Home
Assistant**, unter **Einstellungen → Integrationen** und in den Einstellungen der Widgets **Home-Schalter**. Widgets
ohne Verbindung haben einen großen Knopf **Anleitung und Einrichtung**; er öffnet eine eigene Anleitungsseite mit den
Schritten, den Feldern an der richtigen Stelle und dem Live-Status.
**Einstellungen → Hilfe & Info → Verbindungen prüfen** zeigt den Stand jeder Verbindung.

- [Home Assistant](#home-assistant)
- [Discord](#discord)
- [SteamGridDB (Spielcover)](#steamgriddb-spielcover)
- [GitHub](#github)
- [Nachrichten-Feeds](#nachrichten-feeds)
- [Kurse](#kurse)
- [Steam-Freunde](#steam-freunde)
- [Spotify](#spotify)

Die Online-Dienste ab **GitHub** richtest du unter **Einstellungen → Integrationen → Online-Dienste (optional)** ein.
Jede Karte zeigt ihren Stand, verlinkt die Seite, auf der du den Schlüssel erstellst, und hat **Speichern und prüfen**
sowie **Entfernen** bzw. **Trennen und löschen** (beide fragen vorher nach, weil der Schlüssel danach von diesem PC
weg ist). Schlüssel und Tokens liegen in der
Windows-Anmeldeinformationsverwaltung, nie im Profil, in einer Sicherung oder einem Export.

## Home Assistant

**Was du bekommst:** Lichter, Steckdosen, Ventilatoren, Szenen und Skripte im Widget **Home-Schalter** schalten,
die nächsten Termine im Widget **Kalender** und in der Standby-Ansicht sehen und Meldungen aus dem Haushalt auf dem
Panel bekommen. EmberDeck verbindet sich nur mit deinem eigenen Home Assistant in deinem Netzwerk und ändert nie
deine Automationen.

**Du brauchst:** die Adresse deines Home Assistant (zum Beispiel `http://homeassistant.local:8123`) und einen
*langlebigen Zugangstoken* (Long-lived access token). Das dauert etwa zwei Minuten.

1. Home Assistant im Browser öffnen, unten links auf deinen Namen tippen (Profil) und oben den Reiter
   **Sicherheit** wählen.
2. Ganz unten bei den langlebigen Zugangstoken **Token erstellen** wählen, einen Namen wie „EmberDeck“ vergeben und
   den Token kopieren. Home Assistant zeigt ihn nur dieses eine Mal.
3. In EmberDeck unter **Einstellungen → Home Assistant** den Schalter **Home Assistant verbinden** einschalten, die
   Adresse eintragen, den Token einfügen und **Verbindung speichern** wählen. In der Ersteinrichtung genügen Adresse,
   Token und **Verbinden**. **Testmeldung senden** prüft den Rückweg: Sie startet das Skript `emberdeck_test` in Home
   Assistant, das EmberDecks Ereignis auslöst (siehe unten). Fehlt das Skript noch, sagt EmberDeck das und zeigt es zum
   Kopieren.
4. Ein Widget **Home-Schalter** hinzufügen und unter **Layout anpassen** mit **Einstellen** Lichter, Schalter oder
   Szenen wählen. Termine zeigt das Widget **Kalender**, sobald in Home Assistant ein Kalender eingerichtet ist.

**Feinsteuerung:** Langes Drücken auf ein Licht oder einen Ventilator in **Home-Schalter** öffnet die Feinsteuerung:
Helligkeit, Farbtemperatur oder Stufe. Rollläden, Thermostate und Mediaplayer öffnen sie mit einem Tipp: öffnen,
anhalten, schließen und Position; Zieltemperatur und Modus; Wiedergabe/Pause, Springen und Lautstärke. EmberDeck bietet
nur an, was Home Assistant für das Gerät meldet (unterstützte Funktionen, Temperaturbereich und Schrittweite, Modi), und
prüft jeden Wert vor dem Aufruf noch einmal; ein leerer Wert wird abgelehnt statt zu 0 zu werden. Garagentore, Tore und
Türen (Rollläden mit dieser Geräteklasse), Schlösser und Alarmanlagen werden nie angeboten. Raumgruppen aus den
Bereichen von Home Assistant gibt es noch nicht.

**Sicherheit:**

- Der Token wird mit Windows DPAPI für dein Windows-Konto verschlüsselt und an die Adresse gebunden. Änderst du die
  Adresse später, wird er nicht an die neue gesendet.
- `https://` ist vorzuziehen. Einfaches `http://` funktioniert nur für Adressen im lokalen Netzwerk (private
  IP-Adressen, Kurznamen und Namen mit `.local`, `.lan`, `.home.arpa`, `.internal`, `.localdomain` oder `.fritz.box`;
  EmberDeck weist darauf hin); öffentliche `http://`-Adressen werden abgelehnt.
- **Eigenes (selbst signiertes) Zertifikat:** Windows vertraut ihm nicht, die Verbindung meldet deshalb *Zertifikat
  nicht vertraut*. Unter **Einstellungen → Home Assistant** zeigt **Zertifikat prüfen** den SHA-256-Fingerabdruck des
  Zertifikats. Vergleiche ihn mit dem, den dein Browser für Home Assistant zeigt (Schloss-Symbol), und wähle
  **Diesem Zertifikat vertrauen** nur, wenn er genau übereinstimmt. EmberDeck nimmt dann genau dieses Zertifikat für
  genau diese Adresse an; ein neues Zertifikat (etwa nach einer Erneuerung) wird mit *Das Zertifikat hat sich
  geändert* abgelehnt, bis du es erneut bestätigst. **Bestätigung entfernen** macht es rückgängig. Zertifikate, denen
  Windows vertraut, brauchen keine Bestätigung.
- **Token löschen und trennen** entfernt den Token von deinem PC. Um ihn ganz zu widerrufen, lösche ihn zusätzlich in
  Home Assistant.

**Meldungen aus Home Assistant:** Lass eine Automation das Ereignis `emberdeck_notification` auslösen:

```yaml
actions:
  - event: emberdeck_notification
    event_data:
      tag: waschmaschine     # gleicher Tag = ersetzt die vorige Meldung
      title: Waschmaschine fertig
      message: Das Programm ist durch.
      priority: normal       # oder "high"
```

Mit `tag` und `clear: true` verschwindet die Meldung wieder. EmberDeck kann außerdem jede Zustandsänderung von
Entitäten melden, die du unter **Einstellungen → Home Assistant** einträgst (eine Entitäts-ID pro Zeile).

**Rolle des Tokens:** Home Assistant erlaubt nur Administratoren, ein eigenes Ereignis wie `emberdeck_notification` zu
abonnieren. Mit dem Token eines Benutzers ohne Administratorrechte funktionieren Schalter, Kalender, Zustandsregeln und
die eingetragenen Entitäten wie gewohnt, Meldungen deiner Automationen kommen aber nicht an; EmberDeck bleibt dann
verbunden und zeigt einmal die Meldung *Meldungen aus Home Assistant nicht abonniert*. Für diese Meldungen den
Token als Administrator-Benutzer anlegen.

EmberDeck verfolgt nur die Entitäten live, die es nutzt (Schalter, Szenen, Skripte, Kalender, die eingetragenen
Entitäten und die der Zustandsregeln); viel beschäftigte Sensoren anderswo in Home Assistant kosten nichts. Später in
Home Assistant hinzugefügte Entitäten erscheinen nach der nächsten Verbindung (zum Beispiel **Speichern** in den
Einstellungen).

**Testskript** für **Testmeldung senden**:

```yaml
# scripts.yaml (oder ein neues Skript mit der ID emberdeck_test, alles ab "alias")
emberdeck_test:
  alias: EmberDeck test
  sequence:
    - event: emberdeck_notification
      event_data:
        tag: emberdeck_test
        title: EmberDeck
        message: Test from Home Assistant
```

**Häufige Probleme:** falsche Adresse oder falscher Port, ein Token eines anderen Benutzers oder ein gelöschter Token,
Home Assistant nur über VPN oder Reverse Proxy erreichbar, ein Zertifikat, dem Windows nicht vertraut. Der Status in
den Einstellungen nennt die Ursache (Adresse nicht gefunden, Verbindung verweigert, Zertifikat nicht vertraut,
Zeitüberschreitung, Token ungültig). Siehe [Fehlerbehebung](troubleshooting.md#home-assistant-is-not-reachable)
(Englisch).

## Discord

**Was du bekommst:** die Ansicht **Discord**, aufgebaut wie Discord selbst. Hochkant steht das Gespräch oben und der Rest darunter.

- **Kanäle:** zuerst der Server deines Gesprächs mit allen Sprachkanälen, dann deine Favoriten und die zuletzt genutzten Kanäle anderer
  Server, und unter jedem die Leute, die darin sitzen. Ein Tipp tritt bei oder wechselt. Sagt Discord nicht, wer da ist, bietet die Zeile
  **Beitreten** oder **Wechseln** an und behauptet nie, der Kanal sei leer. EmberDeck fragt alle zehn
  Sekunden nach höchstens zwölf Kanälen. Hat ein Server mehr, wechseln sie sich ab, die sichtbaren und die mit Leuten darin öfter; bei
  einer Zeile weiter unten kann es also eine Minute dauern, bis dort steht, wer da ist. Ohne Gespräch stehen deine Kanäle auch groß in der Mitte.
- **Das Gespräch** mit Logo und Namen des Servers und der Dauer: Jeder ist ein großes rundes Gesicht, mit grünem Ring, solange er
  spricht. **Tippe auf ein Gesicht**, um jemanden für dich stummzuschalten, noch einmal, um ihn wieder zu hören. Das gilt nur in deinem
  Discord, genau wie das Rechtsklick-Menü dort; die anderen hören keinen Unterschied. Dein eigenes Gesicht ist dein Mikrofon. Wie laut
  jemand für dich ist, stellst du in Discord selbst ein, und EmberDeck lässt das, wie es ist.
- **Der Chat**, sobald du deine [Textkanäle](#textkanäle) eingeschaltet hast; die Lautstärken der wichtigsten Programme liegen dann unter
  den Gesichtern. Bis dahin stehen dort der Audiomixer, was gerade läuft und zwei Tasten: **Nicht stören** und die letzten 30 Sekunden als
  Clip, wenn der PC sie bereithält, sonst **Screenshot**.
- **Die große Taste** unten ist dein Mikrofon. **Mikro an** steht dort nur, wenn die anderen dich wirklich hören können:
  Schaltet Discord, der ausgeschaltete Ton, der Server oder Windows dich stumm, steht dort **Stumm** und warum, und ein Tipp
  hebt genau das auf. Kann EmberDeck nicht erkennen, welches Mikrofon Discord nutzt, und sind nicht alle im selben
  Zustand, steht dort **In Discord an**, ohne Aussage über Windows. Daneben liegen **Ton aus** und, vom Mikrofon getrennt, **Verlassen**; die Meldung danach bietet
  **Wieder beitreten**.
- **Alle Server** öffnet das Fenster **Discord**, im Gespräch auch ein Tipp auf seinen Namen im Widget: jeder Server mit seinen
  Sprachkanälen, der Stern, der einen Kanal als Favorit merkt (höchstens 12; der Stern neben einem
  Favoriten entfernt ihn wieder, auch wenn es Kanal oder Server nicht mehr gibt), und wie laut dein Mikrofon und Discord
  selbst sind. Liefert Discord die Server gerade nicht, steht das dort, mit **Erneut versuchen**.

Das Widget zeigt dasselbe in seiner Größe: die Leute im Gespräch als runde Gesichter (ein Tipp schaltet sie für dich stumm), ohne
Gespräch die Kanäle mit den Leuten darin.

Discord lässt nur Anwendungen, die es freigegeben hat, oder deren eigene Entwickler an seine lokale Schnittstelle.
Deshalb legst du einmal eine eigene, kostenlose Discord-Anwendung an. Das dauert etwa drei Minuten.

1. Im [Discord Developer Portal](https://discord.com/developers/applications) **mit demselben Konto anmelden, das in
   deiner Discord-App angemeldet ist**, und **New Application** wählen. Der Name ist frei, zum Beispiel „EmberDeck“.
2. Links **OAuth2** öffnen. Die **Client ID** kopieren, bei **Client Secret** auf **Reset Secret** tippen und den
   neuen Schlüssel kopieren.
3. In EmberDeck unter **Einstellungen → Integrationen → Discord-Anwendung** beide Werte einfügen und
   **Discord verbinden** wählen. In der Ersteinrichtung erscheinen die Felder, wenn du die Anleitung aufklappst.
4. Die Discord-App auf diesem PC geöffnet lassen. EmberDeck verbindet sich dann innerhalb weniger Sekunden von
   selbst, ohne Neustart.

Die Gesprächsdauer zählt ab deinem Beitritt, egal was EmberDeck gerade zeigt. Discord verrät nicht, seit wann du in einem
Gespräch bist: Lief es schon, als EmberDeck startete, zählt es ab dann.

**Anleitung und Einrichtung** im Discord-Widget öffnet eine eigene Anleitungsseite mit diesen Schritten, den Feldern
und dem Live-Status.

> [!NOTE]
> Die eigene Anwendung für das eigene Konto ist ein üblicher Weg zur lokalen Schnittstelle. Offiziell behält Discord
> sie aber freigegebenen Anwendungen vor und kann eine Anwendung sperren. Im Developer Portal stehen dann der Grund und
> der Weg zum Einspruch. EmberDeck fragt bei Discord nur einen Zugang für deine Anwendung ab und spricht danach mit der
> Discord-App auf deinem PC; es verschickt keine Nachrichten und nutzt keinen Bot.

**Sicherheit:** Client-ID und Secret liegen in der Windows-Anmeldeinformationsverwaltung. EmberDeck spricht mit
Discord nur über die lokale Verbindung auf deinem PC (und prüft, dass sie zu deinem Windows-Konto gehört) und mit
`discord.com`, um den Zugang abzurufen, und das nur, solange die Discord-App läuft. Dein persönlicher Discord-Zugang
wird nie verwendet, und nichts geht an andere Dienste. Lehnt Discord die Anwendung wiederholt ab, wartet EmberDeck
zwischen den Versuchen länger (bis zu 10 Minuten); erneutes Speichern der Verbindung versucht es sofort.
**Entfernen** löscht die gespeicherte Anwendung; im Developer Portal kannst du sie ebenfalls löschen.

**Grenzen:** Ohne Anwendung kann EmberDeck Discord öffnen, zeigt aber keinen Sprachkanal. (Ist der Spiele-Launcher
*Console* installiert und hat er eine eigene Discord-Anwendung in Windows gespeichert, nutzt EmberDeck diese, bis du
deine einträgst.) Bildschirmübertragung („Go Live“) lässt sich über die Discord-Schnittstelle nicht steuern. Die
Lautstärke deines Mikrofons und von Discord selbst und das Stummschalten einer Person für dich nutzen die Sprachberechtigung, die
EmberDeck ohnehin anfragt (keine neue Zustimmung), sind aber weitere schreibende Nutzung einer Anwendung, die Discord nicht freigegeben hat (siehe Hinweis oben).

**Auf Handy oder Tablet** (freiwillige [Handy- und Tablet-Anzeige](phone-and-tablet.de.md#rechte-und-datenschutz)): Mit
dem Datenbereich **Discord-Sprachkanal** zeigt die Discord-Karte den Sprachkanal, und mit dem Recht **Discord
bedienen** schaltet sie Mikrofon und Ton des PCs, verlässt das Gespräch und tritt einem Sprachkanal bei: einem deiner
Favoriten oder jedem Sprachkanal deiner Server, den du am Gerät heraussuchst und dort auch als Favorit merken kannst. Die
Ansicht **Discord** ist auf dem Gerät dieselbe Seite wie am PC: das Gespräch mit seinen runden Gesichtern, die Kanäle mit den Leuten
darin und die große Taste; auf dem Handy immer eins davon, hinter den Reitern **Gespräch** und **Kanäle**, auf dem Tablet alles zugleich, mit
Mixer und Musik. Textkanäle und Streams bleiben am PC. Du tippst auf dich, um das Mikrofon des PCs
stummzuschalten, und auf eine andere Person, um sie für dich am PC stummzuschalten (die anderen hören keinen Unterschied), und nach dem Verlassen
tritt **Wieder beitreten** binnen 60 Sekunden demselben Gespräch wieder bei
([direkte Bedienung](phone-and-tablet.de.md#direkte-bedienung)). Der PC zeigt dafür keine Mitteilung; jede Aktion
hinterlässt eine Zeile im lokalen Protokoll.

### Streams aufs Panel

Discord gibt Streams nicht an andere Programme weiter, aber ein Stream lässt sich in ein eigenes Fenster lösen, und
dieses Fenster kann EmberDeck verschieben:

1. In Discord den Stream öffnen und oben rechts **Pop-out** wählen.
2. In der Ansicht **Discord** von EmberDeck in der Zeile des Gesprächs **Stream** antippen, oder im Discord-Fenster den Reiter **Stream**
   öffnen, und das neue Fenster wählen. Auf dem
   Dashboard-Monitor liegt es über EmberDeck und lässt die Menüleiste frei; auf jedem anderen Monitor füllt es diesen.
   Minimierte oder maximierte Fenster werden vorher wiederhergestellt.
3. **Stream zurücklegen** (unten links, solange ein Stream über dem Dashboard liegt, oder im selben Dialog) bringt das
   Fenster an seinen alten Platz. Beim Beenden von EmberDeck passiert das auch.

EmberDeck verschiebt nur das Fenster; es liest keine Discord-Zugänge und greift nicht in den Stream ein. Das
Verschieben kann einem Spiel den Fokus nehmen.

### Textkanäle

**Was du bekommst (freiwillig):** Schalte **Einstellungen → Integrationen → Discord-Textkanäle → Textkanäle in EmberDeck
zeigen** ein, oder tippe in der Discord-Ansicht auf **Chat einschalten**. Danach steht der **Chat** neben dem Gespräch, auf kleinen
Bildschirmen hinter einem Reiter, und das Discord-Fenster hat den Reiter **Chat**: die letzten Nachrichten des gewählten Kanals
und neue live. Die Zeile darüber mit dem Namen des Kanals führt zu deinen anderen Servern und Textkanälen, und der Stern dort heftet einen an; Erwähnungen kommen als Meldung. Direkt nach dem Einschalten
meldet sich Discord mit der Leseberechtigung neu an; schlägt die erste Anfrage dabei fehl, fragt EmberDeck selbst noch einmal, und **Erneut
versuchen** lädt die Kanäle neu.

- **Nur lesen.** Die lokale Discord-Schnittstelle bietet Anwendungen wie deiner keinen Weg zum Senden; EmberDeck
  schreibt also nie. **In Discord antworten** öffnet den Kanal in der Discord-App.
- Discord erlaubt das Lesen von Nachrichten (`messages.read`) nur Anwendungen, bei denen du Entwickler oder **Tester**
  bist. Lehnt Discord ab, sagt das Fenster das, statt eine leere Liste zu zeigen. Discord kann diese Regeln ändern.
- Beim Einschalten fragt Discord noch einmal um Erlaubnis; ausgeschaltet gilt wieder nur der Zugang für Sprachkanäle.
- Nichts wird gespeichert: Nachrichten erscheinen, solange das Fenster offen ist, und werden weder abgelegt noch
  protokolliert noch weitergegeben.

**Häufige Probleme:** Die Anwendung gehört zu einem anderen Discord-Konto als dem, das in der App angemeldet ist, oder
das Client Secret wurde inzwischen neu erstellt. Dann im Developer Portal ein neues Secret erzeugen und erneut
eintragen. Bis Version 0.19.0 konnte EmberDeck nach einem automatischen Update mit Adminrechten neu starten; dann
lehnt die lokale Verbindung ab. EmberDeck einmal schließen und normal starten (ab 0.20.0 behoben).

## SteamGridDB (Spielcover)

**Was du bekommst:** Cover und breite Bilder für Spiele, für die der eigene Launcher kein Bild hat, zum Beispiel aus der
EA app oder von Hand hinzugefügte. Optional: Steam-Spiele haben ihre Bilder auch ohne, Epic-Spiele bekommen das offizielle
Cover von Epics Bildservern (der Launcher nennt es in seinen eigenen Dateien), GOG-Spiele das, das GOG Galaxy auf diesem PC
ablegt. Ein Spiel ganz ohne Cover zeigt das Symbol seines Programms und seinen Namen.

1. Auf [steamgriddb.com](https://www.steamgriddb.com/) mit deinem Steam-Konto anmelden.
2. Unter **Profil → Preferences → API** einen Schlüssel erstellen und kopieren.
3. In EmberDeck unter **Einstellungen → Integrationen** (oder über **Anleitung: Spielcover von SteamGridDB**) einfügen
   und **Schlüssel speichern** wählen.

Fehlende Cover erscheinen danach nach und nach von selbst. SteamGridDB muss das Spiel unter demselben Titel kennen; sonst
versucht EmberDeck den Titel ohne Untertitel und nimmt ihn nur, wenn genau ein Spiel so heißt. Der Schlüssel liegt nur in der
Windows-Anmeldeinformationsverwaltung. Mit deinem Schlüssel erfährt SteamGridDB die Titel deiner Spiele aus anderen
Launchern (und deren SteamGridDB-IDs) und die App-IDs von Steam-Spielen nur dann, wenn weder der lokale Steam-Cache
noch Steams Bildserver ein Bild hat. Gefundene Bilder bleiben auf diesem PC und werden nicht erneut abgefragt.

## GitHub

**Was du bekommst:** Das Widget **GitHub** für beliebige Repositories: Sterne, Forks, Beobachter, offene Issues und
Pull Requests, die neueste Version, Downloads pro Version und gesamt, die letzten Commits und den Stand von GitHub
Actions. Ein Tipp öffnet die Details mit **Übersicht**, **Issues**, **Pull Requests**, **Releases** und **Builds**.
Ein neues Widget startet mit dem Repository von EmberDeck; **+** (**Repository hinzufügen**) auf der Karte fügt
weitere hinzu, als `besitzer/name` oder GitHub-Link. **Fehler melden oder Funktion wünschen** unter **Einstellungen →
Hilfe & Info** nutzt dieselbe Verbindung für EmberDeck selbst.

**Ohne Konto:** Öffentliche Repositories gehen ohne Anmeldung. GitHub erlaubt dann 60 Abfragen pro Stunde für deinen
Internetanschluss; EmberDeck merkt sich Antworten, aktualisiert im gewählten Abstand (höchstens alle 5 Minuten) und
zeigt, wie viele Abfragen übrig sind und ab wann es neue gibt. Ist das Limit erreicht, bleibt der letzte bekannte
Stand sichtbar und ist so gekennzeichnet.

**Freiwilliges Token** für 5.000 Abfragen pro Stunde, private Repositories, **Meine Issues** und direktes Anlegen von
Issues:

1. Auf GitHub **Settings → Developer settings → Fine-grained tokens** öffnen (**Token auf GitHub erstellen** führt
   dorthin).
2. Die Repositories wählen. Für Issues *Issues: Read and write* geben, sonst reicht Lesen.
3. Das Token unter **Einstellungen → Integrationen → GitHub-Token** einfügen und **Speichern und prüfen** wählen.

**Verlauf:** GitHub liefert nur die aktuellen Downloadzahlen. EmberDeck speichert ab dem Tag, an dem du ein Repository
hinzufügst, einen Wert pro Tag (in `github-history.json` im Datenordner von EmberDeck); der Downloadverlauf wächst
also mit der Zeit. **Vollständigen Sterne-Verlauf laden** baut den Sterne-Verlauf einmalig und nur auf Wunsch aus den
Daten von GitHub.

**Fehlerberichte und Wünsche:** Das Issue-Formular im Widget und **Fehler melden oder Funktion wünschen** nutzen die
Issue-Vorlagen des Repositories. EmberDeck zeigt zuerst eine Vorschau und weist darauf hin, dass Issues öffentlich
sind. Ohne Token öffnet sich das Formular von GitHub vorausgefüllt im Browser; abgeschickt wird erst dort. Mit Token
legt **Direkt auf GitHub anlegen** das Issue erst nach **Vorschau prüfen** an.

## Nachrichten-Feeds

**Was du bekommst:** Das Widget **Nachrichten** mit eigenen RSS- und Atom-Feeds als Liste, Karten oder Ticker, mit
Kategorien, **Nur Ungelesenes**, **Alle als gelesen markieren** und auf Wunsch Vorschaubildern. **Feed hinzufügen**
auf der Karte (oder **Feed-Adresse** in den Einstellungen des Widgets) nimmt eine RSS- oder Atom-Adresse; EmberDeck
prüft sie vor dem Speichern.

- EmberDeck holt die Feeds auf deinem PC im eingestellten Abstand (5 Minuten bis 24 Stunden, sonst alle 30 Minuten)
  und nur, solange ein Widget **Nachrichten** sichtbar ist. Angefragt werden nur deine Feed-Adressen und, wenn
  **Vorschaubilder** an ist, die Bilder der Einträge.
- Feeds im eigenen Netzwerk (zum Beispiel ein eigener Feed-Reader unter `http://nas.local/…`) funktionieren. Links
  und Bilder aus dem Internet können EmberDeck nie dazu bringen, Adressen in deinem Netzwerk anzusprechen.
- Feed-Texte erscheinen als reiner Text; Skripte, Stile und eingebettete Inhalte werden entfernt. Links öffnen sich im
  Browser.

## Kurse

**Was du bekommst:** Das Widget **Kurse** für Kryptowährungen sowie Aktien, ETFs und Indizes, mit Veränderung, Verlauf
(1 Tag, 7 Tage, 30 Tage, 1 Jahr) und auf Wunsch Meldungen bei **Kurswarnung über** bzw. **Kurswarnung unter**. Nur
zum Beobachten: kein Handel, kein Konto, keine Anlageberatung. **Kurse auswählen** auf der Karte öffnet die Suche:
Treffer erscheinen schon beim Tippen, jeweils mit aktuellem Kurs und Veränderung; **+** übernimmt einen Wert.

- **Kryptowährungen** kommen von [CoinGecko](https://www.coingecko.com/): ohne Schlüssel höchstens alle 15 Minuten, mit
  kostenlosem Demo-Schlüssel (**CoinGecko-Schlüssel (optional)**) alle 5 Minuten.
- **Aktien, ETFs und Indizes** kommen von [Twelve Data](https://twelvedata.com/) und brauchen einen kostenlosen
  Schlüssel (**Twelve-Data-Schlüssel**). Der kostenlose Plan gilt für die persönliche Nutzung und umfasst vor allem
  US-Börsen; Kurse können verzögert sein. Das Widget nennt Quelle und Zeitpunkt jedes Werts und kennzeichnet
  verzögerte Kurse und geschlossene Börsen.
- **Speichern und prüfen** schickt mit dem neuen Schlüssel eine kostenlose Testanfrage (bei CoinGecko die
  Statusabfrage, bei Twelve Data die Nutzungsabfrage, die keine Credits kostet) und speichert ihn nur, wenn der Dienst
  ihn annimmt; bei Twelve Data nennt die Meldung die heute noch verfügbaren Abfragen. Ohne Internetverbindung lässt
  sich ein neuer Schlüssel nicht speichern.
- Kurswarnungen werden nur geprüft, solange das Widget angezeigt wird (auf der aktuellen Seite und Ansicht) und
  aktualisiert; sie ersetzen keine Warnung deines Brokers. Das steht auch in den Einstellungen.
- Eine Kurswarnung erscheint als Meldung der Quelle **Kurse** mit normaler Priorität: als Banner (nicht bei **Nicht
  stören**) und unter **Meldungen**.

## Steam-Freunde

**Was du bekommst:** Das Widget **Steam-Freunde**: wer online, abwesend oder beschäftigt ist, wer was spielt, Avatare, Favoriten
und Schnellaktionen, die das Steam-Profil oder den Chat in Steam öffnen. In der Ansicht **Gaming** steht das Bild eines Freundes
auf dem Spiel, das er gerade spielt.

1. Auf [Steams Seite für Web-API-Schlüssel](https://steamcommunity.com/dev/apikey) einen kostenlosen Schlüssel anlegen
   (als Domain genügt zum Beispiel `localhost`).
2. Unter **Einstellungen → Integrationen → Steam-Web-API-Schlüssel** einfügen und **Speichern und prüfen** wählen. Die
   SteamID liest EmberDeck aus dem Steam-Client auf diesem PC; sonst **SteamID64 (optional)** eintragen.
3. In Steam unter **Profil → Privatsphäre** die Freundesliste auf *Öffentlich* stellen; sonst liefert Steams Web-API
   keine Freunde.

**Grenzen:** Freundesgruppen (Kategorien) gibt es nur im Steam-Client, nicht über Steams Web-API; EmberDeck bietet
stattdessen Favoriten. Der Status wird jede Minute aktualisiert, solange das Widget sichtbar ist. Derselbe Schlüssel
zeigt in der Spielebibliothek auch Steam-Spiele, die du besitzt, aber nicht installiert hast.

**Auf Handy oder Tablet** (freiwillige [Handy- und Tablet-Anzeige](phone-and-tablet.de.md#rechte-und-datenschutz)): Mit
dem Datenbereich **Steam-Freunde** zeigt das Widget, wer online ist und was gespielt wird, mit den Favoriten; mit
**Programme und Shortcuts starten** und dem Datenbereich **Spiele** öffnet sich Chat oder Profil eines Freunds am PC.
Favoriten und Schlüssel änderst du nur am PC.

## Spotify

**Was du bekommst:** Die Medienansicht funktioniert mit jedem Player über die Windows-Mediensteuerung. Mit der
freiwilligen Spotify-Verbindung fügt ein Herz neben dem laufenden Spotify-Titel (Medienansicht und Widget **Medien**)
ihn zu den Lieblingssongs hinzu oder entfernt ihn, und **Spotify-Bibliothek öffnen** zeigt zusätzlich **Warteschlange**,
**Playlists** mit Covern, **Lieblingssongs** (abspielen, einreihen, entfernen; ein angetippter Song spielt mit den
folgenden weiter), **Zuletzt gehört**, die Suche und den Wechsel des Wiedergabegeräts. Ein Tipp auf eine Playlist
(unter **Playlists** oder in der Suche) öffnet sie: **Alles abspielen** spielt die ganze Playlist, ein angetippter Titel
spielt innerhalb der Playlist, sodass Weiter, Zurück und Zufall wie in der Spotify-App funktionieren. Die Liste zeigt die
ersten 200 Titel und hat ein Filterfeld. In der Medienansicht kommt auch das Cover von Spotify, in einer schärferen Größe. Auf dem Widget **Medien** erscheint das, wo die Karte Platz hat: das Herz ab 240 px
Breite, der Knopf für die Bibliothek ab 320 px und auf großen Karten (640 px hoch) die nächsten drei Titel der
Warteschlange.

Spotify erlaubt das nur über eine selbst angelegte App:

1. Im [Spotify-Entwicklerbereich](https://developer.spotify.com/dashboard) eine App mit **Web API** erstellen.
2. Als **Redirect URI** genau `http://127.0.0.1:43819/callback` eintragen (EmberDeck zeigt die Adresse zum Kopieren),
   mit **Add** übernehmen und unten mit **Save** speichern; es muss die App sein, deren Client-ID du in EmberDeck
   einträgst.
3. Unter **User Management** derselben App dein eigenes Spotify-Konto eintragen (das, mit dem du hörst).
4. Die **Client-ID** der App unter **Einstellungen → Integrationen → Spotify** einfügen und **Mit Spotify verbinden**
   wählen. Ein Client Secret ist nicht nötig. Spotify öffnet sich im Browser; dort zustimmen, danach verbindet sich
   EmberDeck.

**Klappt das Verbinden nicht**, nennt EmberDeck unter **Einstellungen → Integrationen → Spotify** statt eines nackten
Fehlers die wahrscheinliche Ursache, mit **Ursache:** und einer Checkliste: **Web API** angehakt, die
Weiterleitungsadresse genau wie oben (mit Kopierknopf), die App, deren Client-ID mit den gezeigten Zeichen beginnt, dein
Konto unter **User Management**, Premium für den Besitzer der App und dass neue Entwicklerkonten nur eine App haben
dürfen. Diese Ursachen unterscheidet es:

| Angezeigte Ursache | Was sie bedeutet |
| --- | --- |
| Client-ID nicht 32 Zeichen | Die Client-ID ist falsch kopiert; neu aus dem Entwicklerbereich kopieren. EmberDeck merkt das, bevor der Browser aufgeht. |
| Unbekannte Weiterleitungs-URI („redirect_uri: Not matching configuration“) | Die Weiterleitungs-URI fehlt oder weicht ab in der Spotify-App mit dieser Client-ID: genau eintragen, **Add**, **Save**. |
| Unbekannte Client-ID („INVALID_CLIENT: Invalid client“) | Spotify kennt diese Client-ID nicht; im Entwicklerbereich prüfen. |
| Konto nicht freigegeben | Dein Spotify-Konto steht nicht unter **User Management** (höchstens 5 Personen). |
| Besitzer ohne Premium | Spotify lehnt die App ab, weil das Konto, das sie angelegt hat, kein Premium hat. |
| Anmeldung abgelehnt, nicht rechtzeitig abgeschlossen | Noch einmal verbinden und in Spotify **Zustimmen** wählen. |
| Port belegt | Ein anderes Programm nutzt den Port `43819`, auf dem Spotify EmberDeck antwortet; das Programm beenden und noch einmal verbinden. |
| Spotify bittet um eine Pause | Etwas warten, dann noch einmal versuchen. |

**Spotify prüft die Weiterleitungs-URI erst nach der Anmeldung**, EmberDeck kann eine falsche also nicht vorher sehen.
Bringt die Anmeldung nach 45 Sekunden keine Antwort, sagen die Einstellungen, was Spotifys eigene Fehlertexte bedeuten
(„redirect_uri: Not matching configuration“ oder „INVALID_CLIENT: Invalid redirect URI“: die Weiterleitungs-URI;
„INVALID_CLIENT: Invalid client“: die Client-ID). **Spotify-Einstellungen prüfen** führt die Prüfungen aus, die keine
Anmeldung brauchen.

**Sicherheit:** EmberDeck nutzt Spotifys Anmeldung für Apps ohne Secret (PKCE). Nur während der Anmeldung wartet es
auf deinem PC unter `127.0.0.1:43819` auf die Antwort und nimmt nur die Antwort auf die eigene Anfrage an. Der
Zugang (Refresh-Token) liegt in der Windows-Anmeldeinformationsverwaltung. **Trennen und löschen** entfernt ihn; in
deinem Spotify-Konto kannst du der App den Zugriff zusätzlich entziehen.

**Grenzen (von Spotify vorgegeben):** Apps im Entwicklungsmodus können höchstens 5 Personen nutzen, die du im
Entwicklerbereich einträgst (**User Management**), die Inhaberin oder der Inhaber der App braucht **Spotify Premium**,
und neue Entwicklerkonten können nur eine App haben. Abspielen,
Warteschlange und Gerätewechsel brauchen Premium auch für das hörende Konto. Die Suche zeigt höchstens 10 Treffer je
Art. Seit Februar 2026 zeigt Spotify solchen Apps die Titel nur von Playlists, die dir gehören oder an denen du
mitarbeitest; bei anderen Playlists (auch Spotifys eigenen redaktionellen) sagt EmberDeck das und bietet **Alles
abspielen** an. Spotify hat seine Web-API für solche Apps 2026 geändert und kann sie wieder ändern. Spotify zählt
Anfragen je Entwicklerkonto und veröffentlicht die Grenzen nicht. Um dieses Kontingent zu schonen, teilen sich Herz,
Widget **Medien** und Bibliothek eine Abfrage für den laufenden Titel und die Warteschlange (10 Sekunden lang
wiederverwendet), die Titel einer Playlist werden erst beim Öffnen gelesen (eine Minute lang gemerkt), und bei
verborgenem Deck wird nichts abgefragt. Antwortet Spotify nicht, bleibt das
Herz einfach weg, statt alle 30 Sekunden einen Fehler zu zeigen.

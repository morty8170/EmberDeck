# Handy und Tablet als Anzeige

[English](phone-and-tablet.md) · Deutsch

EmberDeck kann sein Dashboard auf einem iPhone, iPad oder Android-Handy bzw. -Tablet zeigen, statt oder neben einem
zweiten Monitor. Das ist **freiwillig und standardmäßig aus**. EmberDeck läuft weiter auf deinem Windows-PC; das Handy
zeigt das Dashboard nur über dein Heimnetz an und bedient, wenn du es erlaubst, ein paar Dinge. Eingerichtet wird alles
am PC.

> [!IMPORTANT]
> Die Verbindung über WLAN ist **unverschlüsselt** (einfaches HTTP im Heimnetz). Sie ist für ein Netz gedacht, dem du
> vertraust. Lies [Rechte und Datenschutz](#rechte-und-datenschutz) und [Grenzen](#grenzen), bevor du sie nutzt. Bisher
> ist eine Vorabversion auf einem iPhone ausprobiert und der Android-Weg in einem Android-Emulator mit Chrome; ein
> echtes Android-Gerät ist noch nicht ausprobiert, alles andere ist nur mit automatischen Tests geprüft.

<p align="center"><img src="media/phone-portrait.webp" width="34%" alt="Das EmberDeck-Dashboard auf einem Handy im Hochformat in einem allgemein gezeichneten Handy-Rahmen ohne Marke: Audio-Insel im Streifen über den Karten, Uhr, Wetter, Lautstärke-Kachel mit Regler, Audiogerät, Systemwerte, Mikro stumm und Shortcut-Kacheln in zwei Spalten (Demogerät mit „Programme starten“), aus erfundenen Demodaten (englische Oberfläche)"></p>

- [So funktioniert es](#so-funktioniert-es)
- [Voraussetzungen](#voraussetzungen)
- [Einrichtung](#einrichtung)
- [Gerät koppeln](#gerät-koppeln)
- [Die Gerätezentrale](#die-gerätezentrale)
- [Rechte und Datenschutz](#rechte-und-datenschutz)
- [Umschalten](#umschalten)
- [Bildschirm wach halten](#bildschirm-wach-halten)
- [Kiosk-Betrieb](#kiosk-betrieb)
- [OLED und Akku](#oled-und-akku)
- [Android per USB](#android-per-usb)
- [Es klappt nicht?](#es-klappt-nicht)
- [Fehlerbehebung](#fehlerbehebung)
- [Grenzen](#grenzen)

## So funktioniert es

Wenn du es einschaltest, startet EmberDeck einen kleinen Webserver auf deinem PC. Er hört an **einer** privaten Adresse
deines Heimnetzes auf einem Port (Standard `47823`, änderbar) und nur, solange Windows das Netzwerk als **Privat**
einstuft. Du öffnest auf dem Handy eine Seite, koppelst es einmal, und danach zeigt das Handy dein Dashboard und
verbindet sich von selbst neu.

- Kopplungseintrag, Rechte, Datenbereiche und Layouts je Gerät werden **am PC** gespeichert; das Handy behält nur
  seinen eigenen Geräteschlüssel (im Speicher dieser Seite in seinem Browser).
- Das Handy zeigt eine Kopie der Daten, die der PC ohnehin liest. EmberDeck liest keine Kontakte, Fotos oder Dateien vom
  Handy.
- Die Hardware-Karte zeigt am Handy dasselbe wie die Vorschau in der Gerätezentrale: Prozessor, Grafikkarte und
  Arbeitsspeicher mit Modell und den belegten RAM (Laufwerksnamen, der WLAN-Name und die Namen von Akku-Geräten bleiben
  am PC; die Akku-Karte nennt sie nach ihrer Art, etwa **Maus** oder **Headset**). **+N** im Audiomixer und der Name
  der Kachel **Lautstärke** öffnen am Handy den Mixer als Liste; der Balken der Lautstärke-Kachel stellt die
  Lautstärke ein (Antippen oder seitlich ziehen; Scrollen über einen Balken ändert nichts).
  Lautstärke ändern braucht **Bedienen**; mit **Nur ansehen** zeigen Kachel und Mixer, auch in der Vorschau, die Werte
  mit einem Schloss, und ein Antippen sagt, wo es sich freigeben lässt. Die Karte **Audiogerät** zeigt nur ganze
  Einträge, jeden Namen auf bis zu zwei Zeilen; passen nicht alle, blättert **+N weitere** durch sie.
- Ist der PC aus oder schläft, sagt das Handy es ruhig (zum Beispiel **PC schläft oder ist aus · zuletzt verbunden
  22:14**) und versucht es weiter; ist der PC zurück, geht es ohne Zutun weiter.
- Nach einem EmberDeck-Update lädt das Handy selbst neu (**EmberDeck wurde aktualisiert – lädt neu in 5 s**).
- Normalerweise hält das Handy eine Live-Verbindung (WebSocket) zum PC. Lässt sie sich nicht öffnen (Safari auf iPhone
  und iPad lässt sie manchmal hängen), wechselt die Seite von selbst auf eine langsamere Verbindung über einfache
  HTTP-Anfragen und versucht die Live-Verbindung eine Minute später und bei jeder Rückkehr in den Vordergrund erneut.
  Einzurichten ist dabei nichts, und beide Wege sind gleich unverschlüsselt.

## Voraussetzungen

| | |
| --- | --- |
| **PC** | EmberDeck unter Windows 10 (2004 oder neuer) oder Windows 11, in einem Heimnetz (WLAN oder Kabel), das Windows als **Privat** führt. Der PC muss an sein und darf nicht schlafen. |
| **iPhone / iPad** | iOS bzw. iPadOS **17** oder neuer (empfohlen ab 18.4). |
| **Android** | Android 10 oder neuer mit Chrome **122** oder neuer. |
| **Gleiches Netz** | Handy und PC im selben Heimnetz (gleiches Subnetz). Gast-WLAN, VPN oder mobile Daten funktionieren nicht (siehe [Fehlerbehebung](#fehlerbehebung)). |
| **Firewall** | Eine Windows-Firewall-Regel **EmberDeck Remote Display** für TCP-Port `47823`, nur privates Netz und lokales Subnetz, nur für EmberDecks Programm. Der Installer legt sie an, wenn du für alle Benutzer installierst und Handy oder Tablet wählst; sonst legt **Freigeben** in EmberDeck sie nach einer Windows-Abfrage an. |
| **USB (Android, freiwillig)** | Ein Datenkabel und USB-Debugging am Handy. Googles Platform-Tools (`adb`) werden am PC gefunden oder auf deinen Klick von Google geladen. Siehe [Android per USB](#android-per-usb). |

Es braucht kein Konto, keinen Cloud-Dienst und keine App aus einem Store auf dem Handy.

## Einrichtung

### Im Installer

Eine Neuinstallation zeigt die Seite **Wie möchtest du EmberDeck nutzen?** mit drei Karten:

- **Zweiter Bildschirm**: EmberDeck läuft auf einem zweiten oder kleinen Bildschirm an diesem PC.
- **Handy & Tablet**: Ein Handy oder Tablet in deinem Heimnetz zeigt das Dashboard.
- **Beides**: Ein Bildschirm am PC und zusätzlich Handy oder Tablet.

Vorbelegt ist **Zweiter Bildschirm**, wenn Windows mehr als einen Monitor meldet, sonst **Handy & Tablet**. Du kannst
das jederzeit unter **Einstellungen → Anzeige & Geräte** ändern. Bei **Für alle Benutzer** und einer Handy-Wahl legt der
Installer die Firewall-Freigabe gleich mit an (er hat dann ohnehin Administratorrechte). Bei **Nur für mich** fragt
EmberDeck später einmal per Windows-Abfrage. Updates fragen nichts neu. Der stille Installer nimmt `/REMOTE=1` für
dieselbe Wirkung.

### Erster Start

Die Einrichtung übernimmt die Wahl. Ihr erster Schritt nach der Begrüßung ist dieselbe Frage, auch bei nur einem
Monitor; dort kannst du sie ändern:

<p align="center"><img src="media/setup-usage.webp" width="80%" alt="Einrichtungsschritt „Wie möchtest du EmberDeck nutzen?“ mit den Karten Zweiter Bildschirm, Handy & Tablet (markiert) und Beides (englische Oberfläche)"></p>

Für **Handy & Tablet** folgen diese Schritte:

1. **Welches Gerät?**: **Android-Handy oder -Tablet**, **iPhone** oder **iPad**. iPhone und iPad verbinden sich nur über
   das WLAN: Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel. Ohne Auswahl geht es mit dem WLAN
   weiter.
2. **Wie verbinden?** (nur Android): **WLAN** (empfohlen: kein Kabel, keine Entwickleroptionen), **USB-Kabel** (geht
   auch ohne gemeinsames WLAN, etwa im Gäste-Netz, und braucht USB-Debugging am Handy) oder **Beides** (erst per WLAN
   koppeln, dann zusätzlich das Kabel einrichten).
3. **Netzwerk prüfen** (WLAN-Weg): grüne Haken oder klare Hilfe: Das Netzwerk ist **Öffentlich** (Knopf **In Windows
   auf Privat stellen**), die Firewall-Freigabe fehlt (Knopf **Freigeben**) oder es wurde kein WLAN bzw. LAN gefunden.
   **Trotzdem weiter** geht ohne sie weiter.
4. **Gerät koppeln** (WLAN-Weg): ein großer QR-Code, darunter Adresse und kurzer Code, siehe
   [Gerät koppeln](#gerät-koppeln). **Später koppeln** überspringt das.
5. **Per USB-Kabel verbinden** (Kabel-Weg): der Assistent aus [Android per USB](#android-per-usb) direkt in der
   Einrichtung. Ein Gerät, das er koppelt, gilt als das Gerät dieser Einrichtung; **Später koppeln** überspringt das.
6. **So sieht es aus**: eine Live-Vorschau in einem gezeichneten Geräterahmen, in der typischen Größe der gewählten
   Geräteart, bis das Gerät seine eigene meldet. Wähle **Wie mein PC-Dashboard (automatisch)** oder eine Vorlage und
   drehe die Vorschau mit **Drehen**.
7. **Wach halten** (**Schnell einrichten** lässt es bei **Handy & Tablet** allein weg): Hinweise für die gewählte
   Geräteart, siehe [Bildschirm wach halten](#bildschirm-wach-halten). Ohne Auswahl schließt EmberDeck aus dem Namen,
   den sich das Gerät gegeben hat, auf iPhone und iPad oder Android und zeigt beides, wenn der Name nichts verrät.
8. **Alles bereit**: eine Zusammenfassung mit **Gerätetyp** und Verbindungsweg. EmberDeck läuft jetzt im Infobereich;
   mit dem Schalter **Mit Windows starten (unsichtbar im Infobereich)** startet es mit Windows, ohne Fenster.

Kommt der Netzwerk-, Kopplungs- oder Kabel-Schritt nicht weiter (der PC ist nicht erreichbar, noch kein Gerät
gekoppelt), bietet er **Es klappt nicht?** an, siehe [Es klappt nicht?](#es-klappt-nicht).

Bei **Selbst einrichten** folgen wie gewohnt Interessen, Design und Verbindungen (das Layout des Geräts ersetzt die
Dashboard-Vorlage). Bei **Beides** kommt zuerst der Bildschirm-Schritt, dann Schritt 1 bis 7. **Später einrichten**
übernimmt trotzdem die Wahl aus dem Installer und schaltet den Server ein; ein Gerät koppelst du dann unter
**Einstellungen → Handy & Tablet**.

Danach bietet EmberDeck eine kurze Tour an. Bei **Handy & Tablet** erklärt sie die Gerätezentrale, die dann das
PC-Fenster ist: **Gerät koppeln**, die Live-Vorschau im Geräterahmen, Anpassen und Ausblenden, **Rechte** und
**Datenbereiche** und zuletzt **Einstellungen → Handy & Tablet**. Bei **Beides** folgt sie auf die Tour des Panels. Unter
**Einstellungen → Hilfe & Info** steht sie als Kapitel **Handy & Tablet**.

### Nach einem Update

Nutzt du EmberDeck schon auf einem zweiten Bildschirm, ändert sich nichts von selbst: Die Nutzungsart bleibt, der Server
bleibt aus. Nach dem Update erscheint oben rechts die Karte **Neu: EmberDeck auf Handy oder Tablet**, bis du sie
beantwortest, nach den Neuigkeiten und nie während Tour, Einrichtung, Layout-Bearbeitung, Standby oder OLED-Schutz.
**Einrichten** startet nur die Handy-und-Tablet-Schritte von oben; vorbelegt ist **Beides**, wenn EmberDeck im Vollbild
auf einem Panel läuft, sonst **Handy & Tablet**. EmberDeck sichert vorher dein Profil, und **Abbrechen** stellt alles
zurück. Dein PC-Dashboard bleibt, wie es ist: Eine Vorlage aus dem Vorschau-Schritt wird ein eigenes Layout für das in
diesem Durchlauf gekoppelte Gerät und ersetzt dessen bisheriges Layout (ohne gekoppeltes Gerät bietet EmberDeck sie beim
Koppeln an). **Später** zeigt die Karte nach 7 Tagen noch einmal, **Später** auf dieser Karte beendet sie; **Kein
Interesse** blendet sie dauerhaft aus. **Einstellungen → Handy & Tablet** gibt es immer.

## Gerät koppeln

Beim Koppeln verbindest du ein Handy oder Tablet mit diesem PC. Das machst du einmal je Gerät.

<p align="center"><img src="media/remote-settings-pair.webp" width="80%" alt="Kopplungsdialog am PC mit QR-Code, Restlaufzeit, Adresse 192.0.2.10 Port 47823, kurzem Code für die Home-Bildschirm-App des iPhones, dem Hinweis zum Koppeln per USB-Kabel auf der localhost-Seite und dem Knopf Per USB-Kabel (Android) (Demowerte, englische Oberfläche)"></p>

1. Öffne am PC **Einstellungen → Handy & Tablet** und wähle **Gerät koppeln**, oder nimm **Gerät koppeln…** im Menü des
   EmberDeck-Symbols neben der Uhr oder denselben Knopf in der Gerätezentrale.
2. **Android:** Scanne den QR-Code mit der Handy-Kamera und öffne den Link. Der QR-Code trägt ein einmaliges Geheimnis;
   er gilt **120 Sekunden** (der Dialog zählt herunter) und funktioniert einmal; **Neuen Code zeigen** erzeugt einen
   neuen.
3. **iPhone und iPad:** Füge die Seite zuerst dem Home-Bildschirm hinzu. Öffne die Adresse in Safari, wähle **Teilen →
   Zum Home-Bildschirm** und öffne EmberDeck von dort; die Seite erklärt das selbst (**Erst zum Home-Bildschirm**).
   Gekoppelt wird dann in dieser Home-Bildschirm-App mit dem **kurzen Code**, den der PC zeigt; er gilt **10 Minuten**.
   Koppele nicht in Safari selbst: Die Home-Bildschirm-App teilt keine Daten mit dem Browser, eine dort gemachte
   Kopplung bliebe nicht erhalten.
4. Das Handy zeigt seinen Namen (änderbar) und einen **Vergleichscode**. Der PC öffnet einen Windows-Dialog **Gerät
   koppeln?** mit Name, Art des Geräts, Kopplungsweg und demselben Code. Vergleiche die Codes, wähle die Rechte (**Nur
   ansehen**, vorausgewählt, oder **Bedienen**: Musik, Lautstärke und Smart Home auch vom Gerät aus) und das Layout
   (**Neues automatisches Layout** oder ein vorhandenes) und bestätige mit **Zulassen**. Vorausgewählt ist
   **Abbrechen**. Erst nach dieser Bestätigung wird das Gerät gespeichert. Was jede Stufe genau erlaubt, steht unter
   [Rechte und Datenschutz](#rechte-und-datenschutz).
5. Danach zeigt das Handy das Dashboard. Rechte, Layout und Datenbereiche änderst du jederzeit in der Gerätezentrale.

Nach mehreren falschen Versuchen schließt sich das Kopplungsfenster, nach wiederholt gescheiterten Fenstern ist das
Koppeln für eine Weile gesperrt.

## Die Gerätezentrale

In der Gerätezentrale richtest du Handys und Tablets ein, **am PC**. Im Modus nur **Handy & Tablet** wird das
EmberDeck-Fenster am PC zur Gerätezentrale; bei **Beides** öffnet sie sich als großer Dialog
(**Einstellungen → Handy & Tablet → Geräte & Layouts öffnen** oder **Geräte & Layouts…** im Infobereich-Menü).

<p align="center"><img src="media/device-center.webp" width="88%" alt="Gerätezentrale am PC: Geräteleiste mit Demo-iPhone, Demo-iPad und Demo-Pixel, Live-Vorschau der Handy-Seite im neutralen Rahmen eines gekoppelten Geräts sowie Name, Layout und ausgeblendete Widgets des gewählten Geräts (englische Oberfläche)"></p>

- **Geräteleiste:** jedes gekoppelte Gerät mit Name, Symbol (Handy oder Tablet), Verbindungspunkt und Abzeichen
  **Automatisch** oder **Angepasst**. Dazu **Gerät koppeln** und **Vorschau ohne Gerät**: Sie zeigt ein typisches
  iPhone, großes iPhone, Android-Handy, kleines Android-Handy, iPad, großes iPad oder Android-Tablet, damit du planen
  kannst, bevor ein Gerät gekoppelt ist.
- **Live-Vorschau:** die echte Handy-Seite mit echten Daten in echter Größe, in einem gezeichneten Geräterahmen. Der
  Rahmen ist allgemein gezeichnet (ohne Marke); eine typische Größe zeigt ihn im Stil ihrer Plattform, ein gekoppeltes
  Gerät in einem neutralen Rahmen, weil EmberDeck dessen Plattform nicht kennt. **Größe: wie Gerät** nutzt die vom Gerät gemeldete Größe;
  **Drehen** dreht die Vorschau, und **Identifizieren** lässt ein verbundenes Gerät 5 Sekunden lang seinen Namen
  zeigen.
- **Layout, je Gerät:**
  - **Automatisch (wie PC)** (Standard): Das Gerät zeigt das Start-Dashboard deines PCs, automatisch angeordnet, im
    Hochformat in der Hochformat-Anordnung. Neue Widgets, die du am PC hinzufügst, erscheinen von selbst auf dem Gerät.
    Um ein Widget nur auf einem Gerät auszublenden, tippe es in der Vorschau an und wähle **Auf diesem Gerät
    ausblenden** (gleich danach mit **Rückgängig**), oder schalte es in der Liste **Ausgeblendet** aus (dort holst du
    es auch zurück); das Gerät bleibt automatisch.
  - Nutzen mehrere Geräte dasselbe Layout, steht dort **gilt für 2 Geräte**; **Eigenes Layout für dieses Gerät** trennt
    es mit einer Kopie. Unter **Layout verwenden** wählst du, welches Layout ein Gerät nutzt. Neben einem Layout, das
    kein Gerät nutzt, steht **Layout löschen**; EmberDeck fragt vorher und bietet gleich danach **Rückgängig**. Es sind
    bis zu 8 Geräte-Layouts möglich.
  - **Anpassen** (bei einem gekoppelten Gerät): kopiert die aktuelle Anordnung in eigene Seiten des Geräts
    (**Angepasst**), und die Vorschau wird bearbeitbar: Widgets direkt dort verschieben und in der Größe ändern, über das
    Zahnrad die Einstellungen eines Widgets öffnen und die Werkzeuge über der Vorschau nutzen: **Rückgängig** und
    **Wiederholen** (auch Strg+Z und Strg+Y), **Verwerfen** (zurück zum Anfang dieser Bearbeitung), **Widget** (fügt nur
    diesem Layout ein Widget hinzu), **Seite** (fügt eine Seite hinzu), **Löschen** (die gezeigte Seite) und
    **Fertig**. **In der Vorschau bearbeiten** startet das Bearbeiten später wieder. Dein PC-Dashboard ändert sich dabei
    nie. Solange der Layout-Editor des PCs offen ist, startet der der Gerätezentrale nicht, und das Öffnen der
    Gerätezentrale beendet den des PCs.
  - **Wieder automatisch**: sichert dein Profil zuerst als automatische Profil-Sicherung (benannt nach dem Layout,
    „… eigene Seiten …“, unter **Einstellungen → Seiten & Profile**), danach folgt das Gerät wieder dem Start-Dashboard
    des PCs; die Meldung gleich danach bietet **Rückgängig**. Automatische Sicherungen rotieren: Nur die fünf neuesten
    bleiben.
  - **Neu vom PC**: Ein Widget, das du später zum Start-Dashboard des PCs hinzufügst, wird einem angepassten Layout
    einmal angeboten: **hinzufügen** legt eine Kopie auf die Seiten des Geräts, **ignorieren** lässt es dauerhaft weg.
  - **Layout übernehmen von …**: kopiert die Seiten eines anderen Geräte-Layouts in dieses (mit **Rückgängig** gleich
    danach).
- **Weiteres je Gerät:** Name, **Textgröße**, **Ausrichtung** (automatisch, Hochformat, Querformat), **Automatische
  Ansichten** (an oder aus), **Startseite**, **Nacht abdunkeln** (22 bis 7 Uhr), **Bildschirmschoner** (aus, Uhr oder
  Schwarz) nach einer Anzahl Minuten, **Pixelverschiebung**, **Rechte**, **Datenbereiche** und **Gerät entfernen**.
  Eine Knopfreihe oben in den Einstellungen des Geräts springt direkt zu **Rechte**, **Datenbereiche**, **Layout**,
  **Anzeige** und **Standby**.
- **Ausrichtung:** **Automatisch** folgt dem Gerät, wie du es hältst. Mit **Hochformat** oder **Querformat** zeigt ein
  anders gehaltenes Gerät statt eines gequetschten Layouts einen ruhigen Hinweis über den ganzen Bildschirm, zum
  Beispiel **Ins Querformat drehen**, mit einem Tipp zur Drehsperre; er verschwindet, sobald du das Gerät drehst. Eine
  Webseite kann den Bildschirm nicht selbst drehen. Die Ausrichtung des PCs gilt nie für Handy oder Tablet.

Ausgeblendete Widgets und Geräte-Layouts gehören zum Profil (ohne Geheimnisse) und können deshalb in einem
Profil-Export stehen; die Kopplungsschlüssel nie.

<p align="center"><img src="media/tablet-landscape.webp" width="80%" alt="Das EmberDeck-Dashboard auf einem Tablet im Querformat in einem allgemein gezeichneten Tablet-Rahmen ohne Marke, mit erfundenen Demodaten (englische Oberfläche)"></p>

## Rechte und Datenschutz

EmberDeck hält das bewusst klein.

<p align="center"><img src="media/device-rights.webp" width="80%" alt="Gerätezentrale, Rechte des Demo-iPhones: Bedienen gewählt, darunter Programme starten angeboten, Home-Assistant-Skripte aus und PC-Aktionen eingeschaltet mit dem Hinweis auf die unverschlüsselte WLAN-Verbindung (Demowerte, englische Oberfläche)"></p>

- **Was das Gerät darf** (in den **Rechten** des Geräts): Ein neues Gerät bekommt **Nur ansehen**: Es zeigt das
  Dashboard und bedient nichts. **Bedienen**, je Gerät freigegeben, erlaubt zusätzlich genau das: Musik (Wiedergabe,
  Pause, Titel springen, Player wählen, Spotify), Lautstärke und Stummschalten, Audiogerät wechseln, den Sleep-Timer
  sowie in Home Assistant Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer (auch deren
  Helligkeit, Stufe oder Position). **Home-Assistant-Skripte** ist ein eigener Schalter für Skripte und Szenen.
  **Programme starten** (standardmäßig aus) erlaubt zusätzlich genau das: gespeicherte Verknüpfungskacheln, die der PC
  ohne Rückfrage startet, Spiele, eine Musik-App starten oder fortsetzen und das Steam-Fenster öffnen – über WLAN
  ebenso wie per USB-Kabel, nie bei gesperrtem Windows, immer mit Mitteilung am PC. Beim Einschalten erscheint der
  Hinweis **Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.**
- **PC-Aktionen** (eigener Schalter unter **Rechte**, standardmäßig aus, wirkt ab **Bedienen**): Das Gerät darf dann das
  Widget **PC-Aktionen** wie am Panel benutzen: Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu
  starten und Herunterfahren – auch über WLAN. Nie mehr, als Windows selbst anbietet: Bei gesperrtem Windows alles außer
  **Abmelden** (der Sperrbildschirm bietet kein Abmelden); ist deine Sitzung nicht am Bildschirm (jemand anderes per
  schnellem Benutzerwechsel angemeldet, eine getrennte Remotesitzung) oder ihr Zustand nicht lesbar, nur **Sperren** und
  **Bildschirme aus**. Alles andere sagt **Der PC ist gesperrt.** Jede Aktion außer **Bildschirme aus** fragt vorher am
  Gerät nach, genau wie am Panel, und eine Windows-Mitteilung am PC nennt das Gerät (zum Beispiel „„Neu starten“ –
  ausgelöst von „iPhone“.“); bei gesperrtem PC oder nach einem Neustart sieht diese Mitteilung niemand. Ohne den
  Schalter sagt das Widget, wo man ihn einschaltet. Zurück auf **Nur ansehen** schaltet ihn (und
  **Home-Assistant-Skripte**) aus; er bleibt aus, wenn du danach wieder **Bedienen** wählst.
- **Nie vom Handy:** Einstellungen, Zugangsdaten, Freigaben der KI-Agenten, Updates, Dateien, Fenster und die übrige
  Steuerung des PCs selbst: Energiesparplan, Monitorhelligkeit, OLED-Schutz und Nicht stören.
- **Home Assistant vom Handy:** nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer.
  Skripte und Szenen nur mit **Home-Assistant-Skripte** für dieses Gerät. Thermostate werden angezeigt, aber nicht
  bedient; keine Schlösser, Alarmanlagen oder Kameras.
- **Discord:** Der Sprachkanal lässt sich anzeigen, Stummschalten und die anderen Discord-Knöpfe gehen aber nur am PC.
  Ohne Gespräch zeigt die Karte, wer am PC angemeldet ist, ob Mikrofon und Ton an sind (nur lesend) und dass die
  Teilnehmer erscheinen, sobald du am PC in Discord einem Sprachkanal beitrittst.
- **Datenbereiche** je Gerät: **System**, **Medien**, **Wetter**, **Spiele**, **Smart Home**, **KI-Agenten**,
  **Kalender**, **Notizen**, **Fotos**, **Mitteilungen** und **Discord-Sprachkanal**. Ein neues Gerät bekommt die ersten
  sechs; **Kalender, Notizen, Fotos, Mitteilungen und der Discord-Sprachkanal sind standardmäßig aus.**
  **Mitteilungen** wirkt noch nicht: Mitteilungen bleiben in dieser Version am PC. Was ausgeschaltet ist, verlässt den
  PC nicht. Nie leere oder erfundene Werte.
- **Was abgelehnt wird, sagt am Handy, wo man es freigibt.** Ein Widget oder Knopf, dessen Recht oder Datenbereich aus
  ist, zeigt **Für dieses Gerät nicht freigegeben** und den Weg, zum Beispiel **Am PC unter Geräte & Layouts →
  „iPhone“ → Datenbereiche → Discord-Sprachkanal freigeben.** Ein Widget, das nur am PC funktioniert, zeigt **Auf dem
  PC verfügbar** mit dem Grund, zum Beispiel dass Mitteilungen oder Steam-Freunde aus Datenschutzgründen am PC bleiben.
- Videos und Web-Wallpaper werden auf dem Handy nicht gezeigt.
- Das Handy zeigt einen kleinen Punkt für den Verbindungszustand und einen dezenten Hinweis **Unverschlüsselt (WLAN)**
  in einem schmalen Streifen über den Karten. Läuft am PC Musik, sitzt die Audio-Insel als kleine schwarze Kapsel in
  der Mitte dieses Streifens; antippen zeigt den Titel und mit **Bedienen** Wiedergabe, Pause und Titelsprung.
- Langes Drücken auf den Rand des Handy-Bildschirms (oder der Knopf **Dieses Gerät** für Tastatur und Screenreader)
  öffnet das **Geräte-Blatt**: Seite oder Ansicht wählen, sehen, was der PC diesem Gerät erlaubt (Rechte, PC-Aktionen,
  Home-Assistant-Skripte und Datenbereiche, nur lesend, mit dem Weg zum Ändern), Hilfe zum Wachhalten, **Gerät
  vergessen**. Alles Weitere richtest du am PC ein.

Was gespeichert und gesendet wird, steht in [Datenschutz](PRIVACY.de.md#handy-und-tablet-freiwilliger-lokaler-server).
Kurz: Die Servereinstellungen in `remote.json` und die Kopplungsdaten in `remote-devices.bin` (Windows DPAPI) sind nie Teil
von Profil, Export, Sicherung oder Bericht; Geräte-Layouts (ohne Geheimnisse) gehören zum Profil und können exportiert
werden. Nichts verlässt dein Heimnetz.

**Leite den Port nie im Router weiter.** EmberDeck öffnet selbst nie Ports am Router (kein UPnP), und die Anzeige ist nur
für dein Heimnetz gedacht.

**Sicherheitshinweise.** Die Verbindung ist einfaches HTTP: Wer deinen WLAN-Verkehr mitlesen kann, sieht, was das Handy
zeigt. Der Geräteschlüssel wird aus dem Kopplungsgeheimnis und öffentlichen Werten abgeleitet: Wer QR-Code bzw. Code
sieht (auch auf einem Foto des Bildschirms) **und** die Kopplung mitschneidet, kann den Schlüssel berechnen; beim
manuellen Code ist eine Offline-Suche mit 80 bit möglich (sehr aufwendig, aber nicht unmöglich). Koppele nur in einem
Netz und zu einem Zeitpunkt, denen du vertraust. Ein verlorenes Gerät entfernst du am PC (**Einstellungen → Handy &
Tablet** oder **Gerät entfernen** in der Gerätezentrale); es wird sofort getrennt. Mehr im
[Bedrohungsmodell](security/THREAT_MODEL.md).

## Umschalten

**Einstellungen → Anzeige & Geräte** (früher **Windows & Monitor**) hat **EmberDeck zeigen auf**: **Zweiter
Bildschirm**, **Handy & Tablet** oder **Beides**. Der Wechsel wirkt sofort und sagt, was passiert (zum Beispiel
**Handy & Tablet eingestellt. Der Server startet, das PC-Fenster wird zur Gerätezentrale.**).

- **Zweiter Bildschirm:** wie bisher; der Server ist aus, gekoppelte Geräte sind pausiert.
- **Handy & Tablet:** Der Server ist an, das PC-Fenster ist die Gerätezentrale, EmberDeck startet unsichtbar im
  Infobereich. Die Panel-Pflege für einen zweiten Monitor (Deck auf dem Panel halten, Taskleiste) ist aus.
  Das PC-Fenster hat die normale Windows-Titelleiste zum Verschieben, Minimieren, Maximieren und Schließen; ihr
  Schließen-Knopf blendet es nur aus, der Server läuft weiter (beim ersten Mal sagt das eine Windows-Mitteilung).
  Beenden mit **EmberDeck beenden** im Menü des Symbols im Infobereich.
- **Beides:** Das Panel arbeitet wie bisher und der Server ist an; die Gerätezentrale öffnet sich als Dialog. Im
  Fenstermodus (Vollbild aus) blendet der Schließen-Knopf das Fenster ebenfalls nur aus.

Es geht nichts verloren, wenn du zu **Zweiter Bildschirm** zurückwechselst: Gekoppelte Geräte bleiben (pausiert) mit
ihren Layouts.

<p align="center"><img src="media/remote-settings.webp" width="80%" alt="Einstellungen, Bereich Handy & Tablet: bereit, Adresse für den Browser des Geräts, Hinweis auf das unverschlüsselte WLAN, Gerät koppeln, Geräte & Layouts öffnen und die ersten zwei gekoppelten Geräte (Demowerte, englische Oberfläche)"></p>

**Einstellungen → Handy & Tablet** hat: den Schalter **Handy & Tablet** mit Status und Grund, die **Adresse für den
Browser des Geräts**, **Gerät koppeln**, **Geräte & Layouts öffnen**, die gekoppelten Geräte (Name, Art, verbunden oder
zuletzt gesehen, Rechte, entfernen), die Firewall-Freigabe, **Per USB (Android)** (siehe [Android per
USB](#android-per-usb)), **Unsichtbar im Infobereich starten** und **Erweitert: Port und Netzwerkadapter**. Das Menü
des EmberDeck-Symbols neben der Uhr hat **Handy & Tablet** (mit Haken, wenn an), **Gerät koppeln…** und **Geräte &
Layouts…**. **Einrichtung erneut starten** umfasst die Wahl.

## Bildschirm wach halten

Ein Handy, das dunkel wird, ist kein Dashboard. Über WLAN kann eine Webseite den Bildschirm **nicht** wach halten (die
Wake-Lock-Funktion des Browsers braucht eine sichere Verbindung oder `localhost`). EmberDeck tut nicht so, als ginge es;
nutze die Einstellungen des Handys. Der Einrichtungsschritt **Wach halten** und das Geräte-Blatt zeigen dieselben
Hinweise für das Gerät.

| Gerät | Was tun |
| --- | --- |
| **iPhone / iPad** | **Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie**. **Geführter Zugriff** (**Einstellungen → Bedienungshilfen → Geführter Zugriff**; in EmberDeck dreimal die Seitentaste drücken) hält nur EmberDeck im Vordergrund: Stelle in den Optionen des Geführten Zugriffs die automatische Sperre ebenfalls auf **Nie**, sonst geht der Bildschirm trotzdem aus. |
| **Android** | **Aktiv lassen** (beim Laden) in den Entwickleroptionen einschalten, oder den Bildschirm-Timeout in den Anzeigeeinstellungen auf den längsten Wert stellen. **App fixieren** (**Einstellungen → Sicherheit → App fixieren**; Namen je Hersteller verschieden) hält nur EmberDeck im Vordergrund, nicht den Bildschirm an. |

Per USB (Android) hält die Seite den Bildschirm von selbst wach, siehe [Android per USB](#android-per-usb).

## Kiosk-Betrieb

Für eine Dauer-Anzeige nutze die Sperre des Systems: **Geführter Zugriff** auf iPhone und iPad, **App fixieren** auf
Android. Sie verhindern versehentliches Herauswischen aus der Seite (den Bildschirm hältst du wie oben an). Auf dem
iPhone ist die Home-Bildschirm-App der Weg zu einer Seite ohne Leisten des Browsers, denn das iPhone hat keine
Vollbild-Funktion für Webseiten.

## OLED und Akku

- Nachts dunkelt das Handy ab (**Nacht abdunkeln**), und nach einer Zeit ohne Berührung kann es eine Uhr oder Schwarz
  zeigen (**Bildschirmschoner**); ein Tippen weckt es. Eine langsame Pixelverschiebung bewegt das Bild ein wenig. Das
  erledigt die Seite per CSS auf jedem Gerät; die echte Helligkeit des Handys ändert sie nicht (das bleibt deine
  Sache), und der OLED-Schutz und die Monitorhelligkeit (DDC/CI) des PCs wirken nie auf ein Handy.
- Ein Handy, das den ganzen Tag an und am Ladegerät ist, altert den Akku. Viele Handys bieten in den Akku-Einstellungen
  eine **Ladegrenze** (zum Beispiel 80 %); nutze sie. Halte das Handy kühl und aus der direkten Sonne.
- Ein heller Bildschirm kann sich bei einem OLED-Handy einbrennen. Nutze das Abdunkeln, einen schwarzen
  Bildschirmschoner und eine niedrige Helligkeit.

## Android per USB

**Einstellungen → Handy & Tablet → Per USB (Android)** verbindet ein Android-Handy oder -Tablet über ein USB-Kabel statt
über das WLAN. Wie die ganze Handy- und Tablet-Anzeige ist das **freiwillig und standardmäßig aus**.

Mit dem Kabel öffnet EmberDeck einen privaten Weg vom Handy zum PC (`adb reverse`). Das Handy öffnet dann
`http://localhost:47823`, was der Browser als sicheren Kontext behandelt: Die Seite hält den Bildschirm von selbst wach,
die Verbindung nutzt dein WLAN gar nicht, und Programme lassen sich per Kachel starten, sobald du das für das Gerät
erlaubst. **Das gilt nur für Android: Ein iPhone lässt sich nicht per Kabel anbinden, nur per WLAN.**

**Der Assistent.** Schalte unter **Einstellungen → Handy & Tablet → Per USB (Android)** oder in der Gerätezentrale unter
**Gerät koppeln → Per USB-Kabel (Android)** den Schalter **USB-Verbindung erlauben** ein. Das ist der eine Klick am PC;
danach geht eine Live-Checkliste von selbst weiter:

<p align="center"><img src="media/remote-settings-usb.webp" width="80%" alt="Einstellungen, Abschnitt Per USB (Android): USB-Verbindung erlauben eingeschaltet, Hinweis auf Googles Lizenzbedingungen, Zustand „Bereit für ein Android-Gerät am USB-Kabel“ und die Checkliste mit allen Schritten abgehakt, im letzten die Meldung, dass Demo-Pixel per USB verbunden ist (Demowerte, englische Oberfläche)"></p>

1. **Android-Werkzeug (adb)**: EmberDeck sucht `adb` – einen früher gewählten Ordner oder den eigenen Download, das SDK
   von Android Studio (auch `ANDROID_HOME`, `ANDROID_SDK_ROOT`), Installationen über winget, scoop oder Chocolatey
   (platform-tools oder scrcpy), dann `PATH`. Findet es keins, ist das Einschalten deine Zustimmung, Googles Android SDK
   Platform-Tools zu laden (ca. 8 MB, unter Googles [Lizenzbedingungen](https://developer.android.com/studio/terms), wie
   es am Schalter steht). EmberDeck lädt sie nur von `dl.google.com`, vergleicht Größe und Prüfsumme mit Googles Liste,
   prüft, dass `adb.exe` von Google signiert ist, behält nur `adb.exe`, die beiden DLLs und die Lizenzhinweise in seinem
   Datenordner (`tools\platform-tools`) und merkt sich ihre Prüfsummen. Ein Fortschrittsbalken zeigt den Download,
   **Abbrechen** stoppt ihn, ein Fehler sagt, warum (offline, Prüfsumme, Signatur …), mit **Erneut versuchen**; nichts
   halb Geladenes bleibt liegen. EmberDeck lädt nie etwas ohne deinen Klick und liefert die Werkzeuge nicht mit.
2. **Handy per USB-Kabel verbinden**: am Handy Entwickleroptionen und **USB-Debugging** einschalten (die Hinweise für
   Samsung, Google Pixel, Xiaomi/Redmi und andere klappen darunter auf) und ein **Datenkabel** anschließen (ein reines
   Ladekabel reicht nicht). Wird nach 20 Sekunden kein Handy erkannt, nennt der Schritt die üblichen Ursachen und
   verlinkt die USB-Treiberseiten der Hersteller (zum Beispiel Samsungs); EmberDeck installiert keinen Treiber.
3. **Am Handy zulassen**: Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll; tippe auf **Zulassen** (am
   besten mit **Immer von diesem Computer zulassen**).
4. **Seite am Handy öffnen und koppeln**: EmberDeck leitet `localhost` des Handys an den PC weiter und öffnet
   `http://localhost:47823` selbst im Browser des Handys, mit einem Einmal-Code zum Koppeln (2 Minuten gültig, einmal,
   nur über das Kabel). Das Handy koppelt ohne Eintippen; den Vergleichscode bestätigst du wie immer am PC. Der Schritt
   sagt, was wirklich passiert ist:
   - **Die Seite ist am Handy aufgerufen. Warte, bis sie den PC erreicht …**: Android hat den Link angenommen; EmberDeck
     wartet, bis die Seite ankommt.
   - **Eine Seite hat den PC über das Kabel erreicht. Koppelt sich das Handy, fragt der PC gleich nach dem
     Vergleichscode.** Hängen mehrere Geräte am Kabel, ergänzt er, dass du die Adresse am richtigen Handy von Hand
     eintippst, falls keine Abfrage kommt, und lässt Adresse und kurzen Code stehen.
   - **Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und
     bestätige erst dann.** erscheint erst, wenn eine Kopplung mit dem Einmal-Code genau dieser Öffnung ankommt. Statt
     des Browsers könnte eine andere App am Handy, die Weblinks annimmt, den Link bekommen haben; bestätige deshalb nur,
     wenn das Handy EmberDecks Seite im Browser mit demselben Code zeigt.
   - **Vom Handy ist nichts am PC angekommen.**: Vielleicht hat der Browser den Aufruf blockiert, oder eine andere App
     hat den Link geöffnet. EmberDeck richtet die Weiterleitung neu ein; die Seite erneut öffnen oder **Adresse zum
     Abtippen anzeigen** nutzen. Kommt die Seite später doch (etwa nach der Wahl des Browsers), geht es von selbst
     weiter.
   - **EmberDeck hat die Seite am Handy abgewiesen (Grund: …)** mit einem Satz zum Grundcode (siehe
     [Fehlercodes](#fehlercodes)) und der Adresse zum Abtippen.
   - Öffnet Android die Seite gar nicht, zeigt der Schritt Adresse und kurzen Code.
   - Ein Handy, das bei offenem Assistenten schon per Kabel verbunden war und wieder eingesteckt wird: Seine Seite am
     Handy verbindet sich von selbst wieder. Der Schritt sagt **Das Handy ist wieder am Kabel. Wartet kurz, ob sich die
     Seite am Handy von selbst wieder verbindet …** und öffnet eine neue Kopplungsseite erst, wenn die Seite nicht
     innerhalb von 15 Sekunden zurückkommt (eine neue Kopplung würde das Handy ein zweites Mal hinzufügen). **Erneut am
     Handy öffnen** öffnet sie sofort.

   Adresse von Hand: am Handy `http://localhost:47823` öffnen und **auf der localhost-Seite mit dem kurzen Code
   koppeln, nicht per QR** (ein QR-Code der WLAN-Adresse würde die WLAN-Seite koppeln). **Gerät koppeln** geht auch,
   wenn nur das Kabel bereit ist. **Es klappt nicht? Hilfe für das USB-Kabel** unter der Checkliste öffnet
   [Es klappt nicht?](#es-klappt-nicht) für das Kabel.
5. **Fertig**: die Seite am Handy auf den Startbildschirm legen (Chrome-Menü → **Zum Startbildschirm hinzufügen**). Der
   Schalter **Programme starten** (standardmäßig aus) lässt sich gleich dort einschalten.

Die Seite auf `localhost` ist für das Handy eine neue Adresse: Es koppelt sich noch einmal und erscheint in der
Gerätezentrale als eigenes Gerät. Der Abschnitt listet außerdem jedes Gerät, das `adb` sieht – **verbunden**, **Am Handy
erlauben**, **offline**, **Nur per USB-Kabel.** (ein über das Netz gekoppeltes Gerät) – und ob die Weiterleitung aktiv
ist. **Erweitert: eigenes adb verwenden** enthält **adb-Ordner wählen** für ein eigenes `adb`; seine Dateien werden per
Prüfsumme geprüft, und ändern sie sich, sagt EmberDeck das und startet nichts, bis du den Ordner erneut wählst. Trifft
EmberDecks eigene Kopie auf einen neueren `adb`-Server eines anderen Werkzeugs, lädt **Werkzeug aktualisieren** die
aktuelle Version auf demselben Weg.

**Programme vom Handy starten.** In der Gerätezentrale hat jedes Gerät die Stufe **Programme starten**, standardmäßig
aus. Mit ihr – über WLAN ebenso wie per Kabel – starten die Shortcut-Kacheln und die Spielebibliothek am Handy etwas am
PC:

- Nur gespeicherte Kacheln, die der PC ohne Rückfrage startet: Programme, Ordner und Webseiten ohne Argumente und ohne
  abweichenden Startordner. Importierte Einträge, Skripte, Tastenkürzel und Aktionsketten bleiben am PC; eine solche
  Kachel zeigt **Nur am PC möglich.**, statt zu starten.
- Das Handy schickt nur die Kennung der Kachel; Ziel und Startordner nimmt der PC aus seinem gespeicherten Profil.
- Nie, solange Windows gesperrt ist (**Der PC ist gesperrt.**).
- Am PC erscheint eine Windows-Mitteilung, was gestartet wurde und von welchem Gerät.
- Am Handy stehen die Kacheln einer halbbreiten Karte in zwei Spalten; passt der Name einer Kachel nicht in ihre Zeile,
  zeigt sie nur ihr Symbol (der Name bleibt Tooltip und das, was ein Screenreader vorliest), und die Karte scrollt, wenn
  sie mehr Kacheln hat, als hineinpassen.

Im WLAN ist die Verbindung unverschlüsselt: Beim Einschalten der Stufe erscheint **Im WLAN ist die Verbindung
unverschlüsselt. Nur im eigenen Heimnetz einschalten.** Für ein verbundenes Gerät zeigt die Gerätezentrale **per USB**
oder **WLAN (unverschlüsselt)**.

Bitte beachten:

- **Schalte USB-Debugging nach dem Gebrauch wieder ab** (und lass es nicht an einem Handy, das du verlieren könntest).
  Mit eingeschaltetem USB-Debugging könnte eine Person am PC das Handy über das Kabel steuern.
- Banking- und andere Apps verweigern manchmal den Dienst oder warnen, solange Entwickleroptionen oder USB-Debugging an
  sind.
- **„Wireless Debugging“ wird nicht unterstützt.** Für drahtloses Debugging gekoppelte (oder mit `adb connect`
  verbundene) Geräte stehen als **Nur per USB-Kabel.** in der Liste und bekommen nie die Weiterleitung, also nie eine
  sichere Verbindung. Ein Android-Emulator auf demselben PC zählt wie das Kabel.
- Solange keine Weiterleitung steht (Kabel ab, USB-Modus aus), könnte eine andere App auf dem Handy unter
  `http://localhost:47823` eine eigene Seite ausliefern, den dort im Browser gespeicherten Geräteschlüssel lesen und
  sich später über das Kabel als dieses Gerät anmelden. Sie kann dann nur, was das Gerät darf: mit **Programme
  starten** nur gespeicherte Kacheln ohne Rückfrage, nur bei entsperrtem PC, immer mit Mitteilung am PC; mit
  **PC-Aktionen** die Aktionen des Widgets **PC-Aktionen**, ebenfalls mit Mitteilung am PC. Ein Gerät, dem du nicht mehr
  traust, entfernst du am PC. Einzelheiten im [Bedrohungsmodell](security/THREAT_MODEL.md).
- Öffnet EmberDeck die Seite am Handy, könnte dort eine App, die Weblinks annimmt, den Link mit dem Einmal-Code statt
  des Browsers bekommen und sich an seiner Stelle koppeln; sie zeigte sogar den richtigen Vergleichscode, der PC kann
  sie also nicht unterscheiden. Bestätige am PC nur, wenn das Handy EmberDecks Seite im Browser zeigt, und entferne ein
  Gerät, das du nicht kennst.
- Die Deinstallation von EmberDeck entfernt auch den ganzen Ordner `tools` im Datenordner (die geladenen Werkzeuge,
  auch einen abgebrochenen Download).
- Der Kabel-Weg (Weiterleitung, Öffnen der Seite, Koppeln, Dashboard) ist in einem Android-Emulator mit Chrome 124
  ausprobiert; ein echtes Android-Handy, Samsung Internet und Googles echter Download noch nicht. Der Download ist mit
  automatischen Tests und einem nachgestellten Download-Server geprüft.

## Es klappt nicht?

**Es klappt nicht?** ist die Hilfe am PC für ein Handy oder Tablet, das sich nicht verbindet. Du findest sie unter
**Einstellungen → Handy & Tablet**, unter dem USB-Assistenten (**Es klappt nicht? Hilfe für das USB-Kabel**), im
Kopplungsdialog, in der Gerätezentrale und in Einrichtungsschritten, die nicht weiterkommen. Hat ein Handy zuletzt einen
Startfehler gemeldet, sagt die Gerätezentrale **Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es
liegt.**

1. **Wie ist das Gerät verbunden?**: **WLAN** oder **USB-Kabel (Android)**, dazu welches Gerät. iPhone und iPad
   verbinden sich nur per WLAN.
2. **Was siehst du am Handy?**: **Zugriff verweigert**, **Schwarzer oder leerer Bildschirm**, **Seite lädt nicht /
   Zeitüberschreitung**, **Fehlermeldung mit Code** (den Code dann unter **Code am Handy** wählen), **Kopplung läuft ab
   oder wird abgelehnt**, **Handy wird am PC nicht erkannt (Kabel)** oder **PC antwortet nicht**.
3. **Prüfungen starten**: EmberDeck führt seine Prüfungen aus und zeigt jede live als **in Ordnung**, **Hinweis**,
   **Problem** oder **nicht geprüft**. Die Prüfungen lesen nur; sie ändern nichts:

   | Prüfung | Was sie ansieht |
   | --- | --- |
   | **Netzwerkprofil** | Ob Windows das Netzwerk als **Privat**, **Öffentlich**, Firmennetz oder noch ohne Profil führt. |
   | **Firewall-Freigabe** | EmberDecks eigene Regel, neu gelesen; auch ob die letzte Windows-Abfrage dafür abgelehnt oder geschlossen wurde. |
   | **Blockierende Firewall-Regeln** | Regeln der Windows-Firewall, die EmberDeck oder seinen Port im privaten Netz sperren, **Alle eingehenden Verbindungen blockieren**, und ob ein anderes Firewall-Produkt an ist (dessen Regeln sind nicht lesbar). |
   | **Netzwerkadapter**, **Virtueller Adapter** | Ein virtueller oder VPN-Adapter in Benutzung, die Adresse des PCs nur auf einem virtuellen Adapter, ein VPN daneben oder mehrere Netze am PC. |
   | **Server im Heimnetz**, **Port** | Ob der Server lauscht und ob der Port belegt oder reserviert ist. |
   | **Server antwortet** | Der PC fragt seinen eigenen Server über die WLAN-Adresse an. Das geht weder durch die Firewall noch durchs WLAN: „in Ordnung“ heißt, der Server antwortet dort, nicht, dass ein Handy durchkommt. |
   | **Android-Werkzeug (adb)**, **Handy am Kabel**, **USB-Weiterleitung** | Der Kabel-Weg: adb bereit, ein Handy erkannt und zugelassen, die Weiterleitung steht. |
   | **Anfrage vom Handy** | Ob überhaupt eine Anfrage eines Handys am PC ankam, die Seite ausgeliefert wurde oder der Server sie abgewiesen hat (mit Grundcode). |
   | **Start der Handy-Seite** | Startfehler, die Handys gemeldet haben (nur Codes, siehe [Fehlercodes](#fehlercodes)). |

4. Das Ergebnis ist eine geordnete Liste von Schritten. Wo EmberDeck einen Schritt selbst erledigen kann, hat er einen
   Knopf: **Firewall freigeben**, **Netzwerk in Windows öffnen**, **Netzwerkadapter wählen**, **USB-Assistent
   öffnen**, **Kopplung neu starten**, **Adresse zum Abtippen anzeigen**, **Erneut am Handy öffnen** oder
   **Erneut prüfen**. Was der PC nicht sehen kann, etwa ein Gäste-WLAN oder eine Isolation im Router, ist mit **Bitte
   prüfen** markiert. Die Hilfe schaltet das USB-Kabel nie selbst ein: Ist es aus, führt sein Schritt zum
   USB-Assistenten, wo der Schalter **USB-Verbindung erlauben** sagt, was EmberDeck dann von Google lädt.
5. Hilft nichts davon: **Problem melden** erstellt einen Bericht ohne persönliche Daten
   ([so funktioniert es](troubleshooting.md#reporting-a-problem)). Er enthält die Prüfungen, die Abweisungen des Servers
   und die Startmeldungen der Handys als feste Codes.

### Diagnose am Handy

Jeder Startfehler-Hinweis am Handy hat **Diagnose anzeigen**, und die Adresse der Seite mit `#diag` am Ende (zum
Beispiel `http://<Adresse des PCs>:47823/#diag`) öffnet dieselbe Ansicht. Sie zeigt Browser und Version, **Browser
aktuell genug**, **Sicherer Kontext** (**nein (im WLAN normal)**), USB-Kabel oder WLAN, ob die **Verbindung zum PC
(WebSocket)** erreichbar ist, und unter **Gespeicherte Fehler** die Codes mit Stufe und Zeit. Sie koppelt nichts, meldet
nichts an und sendet nichts (sie öffnet nur die Verbindung zum PC und schließt sie sofort wieder) und läuft auch auf
Browsern, die für das Dashboard zu alt sind. **Zurück zu EmberDeck** verlässt sie. Das Handy behält höchstens fünf
Codes, nur Code, Stufe und Zeit, und schickt sie nach der nächsten erfolgreichen Anmeldung an den PC.

## Fehlerbehebung

Fang mit [Es klappt nicht?](#es-klappt-nicht) an: Es führt die Prüfungen aus und nennt die Schritte für deinen Fall.
Nach Symptom:

| Was du siehst | Ursache und Abhilfe |
| --- | --- |
| **Die Seite bleibt leer oder dunkel, ohne Logo und Text, dann kommt die Fehlerseite des Browsers** | Vom PC kommt nichts am Handy an: Die Anfrage kommt nicht durch (Firewall, Gäste-WLAN, Isolation im Router, anderes Netz, VPN). EmberDecks Seite kann hier nichts zeigen, weil nichts ankommt. Am PC prüft **Es klappt nicht?** das (**Anfrage vom Handy**: nichts angekommen). |
| **Logo und „EmberDeck lädt …“ bleiben stehen, dann ein Hinweis mit Code** | Die Seite kam an, ist aber nicht gestartet. Siehe [Fehlercodes](#fehlercodes). |
| **Der Browser zeigt „403“ oder EmberDecks Seite „EmberDeck hat diese Seite abgewiesen“** | Der Server hat die Seite abgewiesen; die Seite nennt einen Grundcode, siehe [Fehlercodes](#fehlercodes). Meist hilft es, die Adresse von Hand in die Adresszeile des Browsers einzutippen. |
| **Dieselbe Seite mit dem Grund `host-mismatch` (421)** | Die Adresse kam in anderer Form an, als EmberDeck erwartet (ein anderer Name für den PC, eine alte Adresse). Tippe die Adresse genau so ein, wie EmberDeck sie zeigt. |
| **PC antwortet nicht** am Handy | Die Verbindung steht, aber EmberDeck am PC antwortet nicht. Tippe auf **Neu verbinden**; bleibt es so, starte EmberDeck am PC neu. |
| **PC schläft oder ist aus** | Der PC ist nicht erreichbar: Wecke ihn; das Handy verbindet sich von selbst. |
| Das Handy erreicht den PC nicht | Der PC muss an sein und wach, und EmberDeck muss laufen. **Einstellungen → Handy & Tablet** zeigt den Status und nennt den Grund. |
| **Das Netzwerk ist in Windows „Öffentlich“** | EmberDeck bedient nur ein **privates** Netz und schaltet den Server binnen 5 Sekunden ab, wenn das Netz öffentlich wird. Nutze **Netzwerk in Windows öffnen**, oder öffne in Windows **Einstellungen → Netzwerk und Internet**, dein WLAN bzw. Ethernet, und setze **Netzwerkprofil** auf **Privat**. EmberDeck startet dann von selbst. Ein Firmennetz (Domäne) wird nie bedient. |
| **Firewall-Freigabe fehlt** | Nutze **Freigeben** in der Einrichtung oder unter **Einstellungen → Handy & Tablet**; Windows fragt einmal nach Administratorrechten; hast du diese Abfrage abgelehnt oder geschlossen, sagen die Einstellungen **Windows hat die Firewall-Freigabe nicht erlaubt** mit **Erneut freigeben**. Die Regel heißt **EmberDeck Remote Display**. Die Firewall eines anderen Sicherheitsprogramms braucht eventuell eine eigene Regel für TCP-Port `47823`; EmberDeck sieht, dass eine solche Firewall an ist, aber nicht ihre Regeln. Eine Windows-Firewall-Regel, die den Port **sperrt** (von dir oder einem anderen Programm), ändert den Status in den Einstellungen nicht (der Server gilt weiter als bereit); **Es klappt nicht?** findet sie (**Blockierende Firewall-Regeln**). |
| Ein VPN ist an | Ein VPN auf PC oder Handy leitet lokalen Verkehr oft woandershin. Schalte es auf beiden aus oder erlaube den Zugriff auf das lokale Netz. EmberDeck nutzt nie die Adresse eines VPN-Adapters. |
| Gast-WLAN, „AP-Isolation“ | Gast-Netze und Router mit Client-Isolation hindern Geräte daran, miteinander zu sprechen. Setze beide in das Hauptnetz oder schalte die Isolation aus. |
| Mesh-WLAN mit mehreren Subnetzen | Bekommen Handy und PC Adressen aus verschiedenen Bereichen, reichen Firewall-Regel (nur lokales Subnetz) und Server nicht hinüber. Verbinde beide mit demselben Router bzw. Knoten, oder nutze USB bei Android. |
| Mobile Daten | Das Handy muss das WLAN deines Heimnetzes nutzen; der PC ist aus dem Internet absichtlich nicht erreichbar. |
| **Adresse geändert** | Der Server hört an einer Adresse. Bekommt der PC eine neue, startet der Server von selbst an der neuen Adresse, aber gekoppelte Handys suchen noch die alte: **Koppele sie neu** (oder scanne den neuen QR-Code; auf dem iPhone in der Home-Bildschirm-App mit dem Code). Gerätezentrale und Einstellungen sagen das bis zur nächsten Kopplung. Eine feste Adresse für den PC im Router vermeidet das. |
| **Kein WLAN oder LAN gefunden** | EmberDeck nutzt nur private Adressen echter Netzwerkadapter, nie virtueller (Hyper-V, WSL, Docker, VPN). Teilt der PC seine Netzwerkkarte über einen externen Hyper-V-Switch, liegt seine Adresse auf einem virtuellen Adapter, und EmberDeck findet keine; das ist eine bekannte Grenze. |
| Das iPhone koppelt nicht | Nutze die Home-Bildschirm-App und den kurzen Code, nicht den Link aus dem Browser. Siehe [Gerät koppeln](#gerät-koppeln). |
| Das Handy wird dunkel | Siehe [Bildschirm wach halten](#bildschirm-wach-halten). |
| Der Port ist belegt oder reserviert | Ein anderes Programm nutzt `47823`, oder Windows hat ihn reserviert. EmberDeck nennt das und weicht nicht von selbst auf einen anderen Port aus; ändere den Port unter **Erweitert: Port und Netzwerkadapter** in **Einstellungen → Handy & Tablet**, gib die Firewall-Regel danach erneut frei (**Freigeben**: die Regel gilt für einen Port) und koppele die Geräte neu. |
| USB: **Am Handy erlauben** | Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll. Bestätige dort (**Immer zulassen**). Erscheint gar nichts: ein Datenkabel nutzen und prüfen, ob USB-Debugging an ist. |
| USB: schon ein `adb` in anderer Version | Ein anderes Werkzeug (zum Beispiel Android Studio) betreibt einen eigenen `adb`-Server. Schließe es oder wähle mit **adb-Ordner wählen** dessen `adb`-Ordner; bei EmberDecks eigener Kopie lädt **Werkzeug aktualisieren** die aktuelle. |
| USB: Handy wird nicht erkannt | Datenkabel nutzen, prüfen, ob USB-Debugging an ist, einen anderen USB-Anschluss versuchen. Manche Hersteller brauchen ihren USB-Treiber (der Assistent verlinkt die Treiberseiten nach 20 Sekunden). |

### Fehlercodes

Das Handy zeigt auf seinem Hinweis einen Startcode (**Code: …**); eine abgewiesene Seite zeigt einen Grundcode
(**Grund / Reason: …**). Wähle den Code in **Es klappt nicht?** unter **Fehlermeldung mit Code**, dann bekommst du die
Schritte dazu. Ein Starthinweis (`E-BOOT-…`, `E-BROWSER-OLD`) entfernt den Einmal-Code eines QR-Links aus der Adresse,
damit er nicht im Browserverlauf bleibt; nach **Neu laden** mit dem kurzen Code koppeln oder einen neuen QR-Code
scannen.

| Code | Was das Handy sagt | Bedeutung | Was tun |
| --- | --- | --- | --- |
| `E-BOOT-ERROR` | **EmberDeck konnte nicht starten.** | Die Seite ist angekommen, aber ihr Start ist im Browser gescheitert. | Neu laden. Hilft das nicht: Browser aktualisieren, Werbeblocker oder Datensparmodus für die Seite ausschalten oder einen anderen Browser versuchen (unter Android Chrome). |
| `E-BOOT-TIMEOUT` | **EmberDeck lädt nicht.** | Die Seite kam an, ihre Dateien aber nicht binnen 15 Sekunden; meist ist die Verbindung schwach oder hängt. Startet die Seite doch noch, erfährt der PC nichts davon. | Neu laden. Im WLAN: Handy und PC im selben WLAN, näher an den Router. Per Kabel: Kabel steckt, **Per USB (Android)** am PC an. Läuft EmberDeck? |
| `E-BROWSER-OLD` | **Dieser Browser ist zu alt für EmberDeck.** | Dem Browser fehlt, was die Seite braucht. | Browser aktualisieren (auf iPhone und iPad: iOS bzw. iPadOS) und neu laden. Unterstützt sind Chrome ab 122 unter Android und iOS ab 17. |
| `E-LOAD-TIMEOUT` | **EmberDeck lädt ungewöhnlich lange.** | Die Hauptdatei des Dashboards ist nach 15 Sekunden noch nicht da; die Seite wartet weiter. Kommt sie doch noch und startet die Seite, erfährt der PC nichts davon (ein langsamer Start ist kein Fehler). | **Neu laden** hilft oft. Im WLAN: Handy und PC im selben Netz, meist ist das WLAN schwach. Am Kabel: Steckt es noch? |
| `E-LOAD-FAILED` | **EmberDeck ließ sich nicht laden. Bitte die Seite neu laden.** | Die Dateien des Dashboards ließen sich nicht laden, auch nachdem die Seite selbst neu geladen hat. | Neu laden. Bleibt es so, ist die Verbindung unzuverlässig: im WLAN das WLAN prüfen, am Kabel das Kabel und **Per USB (Android)** am PC. |
| `E-INIT-TIMEOUT` | **PC antwortet nicht** | Die Verbindung zum PC steht, aber EmberDeck am PC hat binnen 15 Sekunden keine Daten geschickt. | **Neu verbinden** tippen. Hat der PC gerade erst gestartet, kurz warten; sonst EmberDeck am PC neu starten. |
| `fetch-site` | **EmberDeck hat diese Seite abgewiesen** | Der Browser hat die Seite als Aufruf aus einer anderen App oder Seite gemeldet; das lässt EmberDeck nur für einen echten Seitenaufruf zu. | Adresse von Hand in die Adresszeile des Browsers eintippen. |
| `host-mismatch` (421), `host-missing` | **EmberDeck hat diese Seite abgewiesen** (nur bei 421) | Die Adresse kam in anderer Form an als erwartet, zum Beispiel ein anderer Name für den PC. | Adresse genau so eintippen, wie EmberDeck sie zeigt. |
| `origin`, `ws-origin`, `api-origin` | **EmberDeck hat diese Seite abgewiesen** oder keine Verbindung | Die Anfrage kam von einer anderen Seite. | Adresse direkt öffnen, nicht aus einer anderen Seite heraus. Browser-Erweiterungen oder ein Proxy am Handy können das ebenfalls auslösen. |
| `revoked` | – | Das Gerät wurde am PC entfernt. | Neu koppeln. |
| `auth`, `mac` | – | Der Schlüssel des Handys passt nicht zu diesem PC, etwa nach einer Neuinstallation oder auf einem anderen PC. | Neu koppeln. |
| `rate` | – | Zu viele Versuche in kurzer Zeit. | Eine Minute warten, dann die Seite am Handy neu laden. |
| `busy` | – | Der PC nimmt keine weitere Verbindung an (höchstens 16 zugleich). | Die Seite auf anderen Geräten schließen, kurz warten und neu laden. |

Hilft das nicht: **Einstellungen → Problem melden** ([so funktioniert es](troubleshooting.md#reporting-a-problem)).

## Grenzen

Ehrliche Liste dessen, was diese Funktion nicht kann (auch in [BUGS.md](../BUGS.md)):

- Bisher nur eine Vorabversion auf einem iPhone ausprobiert und der Android-Weg (Kabel und WLAN) in einem
  Android-Emulator mit Chrome 124. Noch nicht ausprobiert: ein echtes Android-Gerät, Samsung Internet, iPads, andere
  Router (Client-Isolation, Mesh) oder VPNs. Im Emulator war der WLAN-Weg über einen Proxy nachgestellt; der echte
  Heimnetz-Listener und die Firewall waren dabei nicht Teil der Prüfung. Der Rest ist mit automatischen Tests und einem
  Test-Client geprüft. Rückmeldungen von echten Handys und Tablets sind willkommen.
- **Es klappt nicht?** sieht nicht alles: Gäste-WLAN oder Isolation im Router, die Regeln der Firewall eines anderen
  Sicherheitsprogramms und von einer Firma gesetzte Firewall-Regeln (Gruppenrichtlinie) erkennt es nicht; die Hilfe
  markiert sie mit **Bitte prüfen**. Ob der PC in mehreren Netzen hängt, ist eine Schätzung aus den ersten drei Teilen
  der Adressen. Erreicht das Handy den PC gar nicht, zeigt es nur die eigene Seite des Browsers.
- Die Seite startet ab etwa Chrome 98 bzw. Samsung Internet 18; darunter sagt sie, dass der Browser zu alt ist. Ihre
  Farben stimmen erst ab Chromium 119 (etwa Samsung Internet 25), und die unterstützte Mindestversion bleibt Chrome
  122.
- Die WLAN-Verbindung ist **unverschlüsselt** (HTTP). HTTPS gibt es nicht.
- Kein automatisches Wachhalten über WLAN (kein Wake Lock), kein Service Worker, keine echte Android-Installation der
  Seite, keine Zwischenablage.
- Keine Vollbild-Funktion auf dem iPhone; die Bildschirmausrichtung lässt sich unter iOS nicht sperren (nutze die
  Rotationssperre des Systems).
- Ein iPhone lässt sich nur per WLAN anbinden, nicht per Kabel.
- Programme starten vom Handy braucht die Stufe **Programme starten** für dieses Gerät (nur gespeicherte Kacheln und
  Spiele, die der PC ohne Rückfrage startet, Musik-Apps und das Steam-Fenster). Über WLAN gehen diese Befehle wie alles
  dort unverschlüsselt: Wer deinen WLAN-Verkehr verändern kann, könnte die Seite verändern und sie mit dem Schlüssel
  dieses Geräts senden. Schalte die Stufe nur im eigenen Heimnetz ein.
- Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren brauchen den Schalter
  **PC-Aktionen** für dieses Gerät (mit **Bedienen**); derselbe WLAN-Hinweis gilt. Energiesparplan, Helligkeit,
  OLED-Schutz und Nicht stören gehen nie vom Handy.
- Discord lässt sich auf dem Handy nur anzeigen; Stummschalten und die anderen Discord-Knöpfe gehen nur am PC.
- Home Assistant vom Handy: nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer; Skripte und
  Szenen nur mit deiner Freigabe; Thermostate nur zum Ansehen; keine Schlösser, Alarmanlagen oder Kameras.
- Kalender, Notizen, Fotos, Mitteilungen und der Discord-Sprachkanal sind je Gerät standardmäßig aus; der Datenbereich
  **Mitteilungen** wirkt noch nicht (Mitteilungen bleiben am PC). Videos und Web-Wallpaper werden auf dem Handy nicht
  gezeigt.
- Eine Windows-Firewall-Regel, die den Port sperrt, ändert den Status in den Einstellungen nicht (nur **Es klappt
  nicht?** findet sie), und eine über einen externen Hyper-V-Switch geteilte Netzwerkkarte liefert EmberDeck keine
  nutzbare Adresse.
- Ein gekoppeltes Gerät zeigt die Vorschau der Gerätezentrale immer in einem neutralen Rahmen (EmberDeck kennt seine
  Plattform nicht); nur die Einrichtung nutzt die unter **Welches Gerät?** gewählte Art.
- Braucht iOS bzw. iPadOS 17 (empfohlen 18.4) oder Chrome 122 unter Android 10.
- `adb` wird nicht mitgeliefert (EmberDeck findet deins oder lädt Googles auf deinen Klick); „Wireless Debugging“ wird
  nicht unterstützt. USB ist in einem Android-Emulator ausprobiert, noch nicht mit einem echten Android-Handy.
- Bis zu 16 Verbindungen zugleich und bis zu 8 Geräte-Layouts. Ein Handy kann mit mehreren PCs gekoppelt sein (getrennt
  gespeichert je Adresse).

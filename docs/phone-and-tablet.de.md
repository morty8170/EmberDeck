# Handy und Tablet als Anzeige

[English](phone-and-tablet.md) · Deutsch

EmberDeck kann sein Dashboard auf einem iPhone, iPad oder Android-Handy bzw. -Tablet zeigen, statt oder neben einem
zweiten Monitor. Das ist **freiwillig und standardmäßig aus**. EmberDeck läuft weiter auf deinem Windows-PC; das Handy
zeigt das Dashboard nur über dein Heimnetz an und bedient, wenn du es erlaubst, ein paar Dinge.

> [!IMPORTANT]
> Die Verbindung über WLAN ist **unverschlüsselt** (einfaches HTTP im Heimnetz). Sie ist für ein Netz gedacht, dem du
> vertraust. Lies [Rechte und Datenschutz](#rechte-und-datenschutz) und [Grenzen](#grenzen), bevor du sie nutzt.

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
- [Fehlerbehebung](#fehlerbehebung)
- [Grenzen](#grenzen)

## So funktioniert es

Wenn du es einschaltest, startet EmberDeck einen kleinen Webserver auf deinem PC. Er hört an **einer** privaten Adresse
deines Heimnetzes auf einem Port (Standard `47823`, änderbar) und nur, solange Windows das Netzwerk als **Privat**
einstuft. Du öffnest auf dem Handy eine Seite, koppelst es einmal, und danach zeigt das Handy dein Dashboard und
verbindet sich von selbst neu.

- Kopplungseintrag, Rechte und Layouts je Gerät werden **am PC** gespeichert; das Handy behält nur seinen eigenen
  Geräteschlüssel.
- Das Handy zeigt eine Kopie der Daten, die der PC ohnehin liest. EmberDeck liest keine Kontakte, Fotos oder Dateien vom
  Handy.
- Ist der PC aus oder schläft, sagt das Handy es ruhig („PC schläft oder ist aus · zuletzt verbunden 22:14“) und
  versucht es weiter; ist der PC zurück, geht es ohne Zutun weiter.
- Nach einem EmberDeck-Update lädt das Handy selbst neu („EmberDeck wurde aktualisiert – lädt neu in 5 s“).

## Voraussetzungen

| | |
| --- | --- |
| **PC** | EmberDeck unter Windows 10 (2004 oder neuer) oder Windows 11, in einem Heimnetz (WLAN oder Kabel), das Windows als **Privat** führt. Der PC muss an sein und darf nicht schlafen. |
| **iPhone / iPad** | iOS bzw. iPadOS **17** oder neuer (empfohlen ab 18.4). |
| **Android** | Android 10 oder neuer mit Chrome **122** oder neuer. |
| **Gleiches Netz** | Handy und PC im selben Heimnetz (gleiches Subnetz). Gast-WLAN, VPN oder mobile Daten funktionieren nicht (siehe [Fehlerbehebung](#fehlerbehebung)). |
| **Firewall** | Eine Windows-Firewall-Regel **EmberDeck Remote Display** für TCP-Port `47823`, nur privates Netz und lokales Subnetz. Der Installer legt sie an, wenn du es wählst; sonst fragt EmberDeck einmal. |
| **USB (Android, freiwillig)** | Ein Datenkabel und USB-Debugging am Handy. Googles Platform-Tools (`adb`) werden am PC gefunden oder auf deinen Klick von Google geladen. Siehe [Android per USB](#android-per-usb). |

Es braucht kein Konto, keinen Cloud-Dienst und keine App aus einem Store auf dem Handy.

## Einrichtung

### Im Installer

Eine Neuinstallation zeigt die Seite **Wie möchtest du EmberDeck nutzen?** mit drei Karten:

- **Zweiter Bildschirm**: ein kleiner Monitor oder Touch-Panel neben dem PC.
- **Handy & Tablet**: iPhone, iPad oder Android im selben WLAN. Kein zweiter Monitor nötig.
- **Beides**.

Vorbelegt ist **Zweiter Bildschirm**, wenn Windows mehr als einen Monitor meldet, sonst **Handy & Tablet**. Du kannst
das jederzeit unter **Einstellungen → Anzeige & Geräte** ändern. Bei **Für alle Benutzer** und einer Handy-Wahl legt der
Installer die Firewall-Freigabe gleich mit an (er hat dann ohnehin Administratorrechte). Bei **Nur für mich** fragt
EmberDeck später einmal per Windows-Abfrage. Updates fragen nichts neu. Der stille Installer nimmt `/REMOTE=1` für
dieselbe Wirkung.

### Erster Start

Die Einrichtung übernimmt die Wahl (im ersten Schritt änderbar, auch bei nur einem Monitor). Für **Handy & Tablet**
kommen diese Schritte dazu:

1. **Wie nutzen?**: die Wahl aus dem Installer.
2. **Netzwerk prüfen**: grüne Haken oder klare Hilfe: Das Netzwerk ist **Öffentlich** (mit Knopf, es in Windows auf
   Privat zu stellen), die Firewall-Freigabe fehlt (Knopf **Freigeben**) oder es wurde kein WLAN bzw. LAN gefunden.
3. **Gerät koppeln**: ein großer QR-Code, darunter Adresse und Code. Siehe [Gerät koppeln](#gerät-koppeln).
4. **So sieht es aus**: eine Live-Vorschau im Geräterahmen. Wähle **Wie mein PC-Dashboard (automatisch)** oder eine
   Vorlage (**Kompakt**, **Medien**, **System**, **Smart Home**) und drehe die Vorschau.
5. **Wach halten**: Hinweise passend zum erkannten Gerät, siehe [Bildschirm wach halten](#bildschirm-wach-halten).
6. **Fertig**: EmberDeck läuft jetzt im Infobereich. Mit dem Schalter **Mit Windows starten (unsichtbar im
   Infobereich)** startet es mit Windows.

Bei **Beides** kommt zuerst der bekannte Bildschirm-Schritt, dann Schritt 2 bis 5.

### Nach einem Update

Nutzt du EmberDeck schon auf einem zweiten Bildschirm, ändert sich nichts von selbst: Die Nutzungsart bleibt, der Server
bleibt aus. Nach dem Update erscheint oben rechts die Karte **Neu: EmberDeck auf Handy oder Tablet**, bis du sie
beantwortest, nach den Neuigkeiten und nie während Tour, Einrichtung, Layout-Bearbeitung, Standby oder OLED-Schutz.
**Einrichten** startet nur die Schritte 1 bis 6 von oben; vorbelegt ist **Beides**, wenn EmberDeck im Vollbild auf einem
Panel läuft, sonst **Handy oder Tablet**. EmberDeck sichert vorher dein Profil, und **Abbrechen** stellt alles zurück.
Dein PC-Dashboard bleibt, wie es ist: Eine Vorlage aus Schritt 4 wird ein eigenes Layout für das in Schritt 3 gekoppelte
Gerät (ohne Gerät bietet EmberDeck es beim Koppeln an). **Später** zeigt die Karte nach 7 Tagen noch einmal, **Später**
auf dieser Karte beendet sie; **Kein Interesse** blendet sie dauerhaft aus. **Einstellungen → Handy & Tablet** gibt es
immer.

## Gerät koppeln

Beim Koppeln verbindest du ein Handy oder Tablet mit diesem PC. Das machst du einmal je Gerät.

1. Öffne am PC **Einstellungen → Handy & Tablet** und tippe **Gerät koppeln**, oder nimm denselben Eintrag im Menü des
   EmberDeck-Symbols neben der Uhr.
2. **Android (und andere Browser):** scanne den QR-Code mit der Handy-Kamera und öffne den Link. Der QR-Code
   trägt ein einmaliges Geheimnis; er gilt **120 Sekunden** und funktioniert einmal. Auf iPhone und iPad koppelst du
   nicht in Safari: Eine dort gemachte Kopplung übernimmt die Home-Bildschirm-App nicht. Gehe stattdessen nach Schritt 3
   vor.
3. **iPhone und iPad:** füge die Seite zuerst dem Home-Bildschirm hinzu. In Safari: **Teilen → Zum Home-Bildschirm**,
   dann EmberDeck von dort öffnen. Gekoppelt wird in dieser Home-Bildschirm-App mit dem **kurzen Code**, den der PC
   zeigt; er gilt **10 Minuten**. (Die Home-Bildschirm-App teilt keine Daten mit dem Browser, deshalb funktioniert der
   gescannte Link dort nicht.)
4. Das Handy zeigt seinen Namen und einen **Vergleichscode**. Der PC zeigt denselben Code in einem Windows-Dialog:
   Vergleiche beide und bestätige dort. Erst nach dieser Bestätigung wird das Gerät gespeichert. Vorausgewählt ist im
   Dialog **Abbrechen**.
5. Wähle Rechte und Layout für das Gerät (siehe unten). Danach zeigt das Handy das Dashboard.

Ein neues Gerät darf zuerst nur **ansehen**; **Bedienen** schaltest du je Gerät frei. Nach mehreren falschen Versuchen
schließt sich das Kopplungsfenster, nach wiederholt gescheiterten Fenstern ist das Koppeln für eine Weile gesperrt.

## Die Gerätezentrale

In der Gerätezentrale richtest du Handys und Tablets ein, **am PC**. Im Modus nur **Handy & Tablet** wird das
EmberDeck-Fenster am PC zur Gerätezentrale; bei **Beides** öffnet sie sich als großer Dialog (**Einstellungen → Handy &
Tablet → Geräte & Layouts öffnen** oder derselbe Eintrag im Infobereich-Menü).

- **Geräteleiste:** jedes gekoppelte Gerät mit Name, Symbol (Handy oder Tablet), Verbindungspunkt und Abzeichen
  **Automatisch** oder **Angepasst**. Dazu **Gerät koppeln** und **Vorschau ohne Gerät**: Sie zeigt ein typisches
  iPhone, großes iPhone, Android-Handy, kleines Android-Handy, iPad, großes iPad oder Android-Tablet, damit du planen
  kannst, bevor ein Gerät gekoppelt ist.
- **Live-Vorschau:** die echte Seite mit echten Daten im echten Seitenverhältnis. **Größe: wie Gerät** nutzt die vom
  Gerät gemeldete Größe; du kannst die Vorschau drehen oder das Gerät 5 Sekunden lang seinen Namen zeigen lassen
  (**Identifizieren**).
- **Layout, je Gerät:**
  - **Automatisch (wie PC)** (Standard): Das Gerät zeigt das Start-Dashboard deines PCs, automatisch angeordnet. Im
    Hochformat nutzt es die Hochformat-Anordnung. Neue Widgets, die du am PC hinzufügst, erscheinen von selbst auf dem
    Gerät. Um ein Widget nur auf einem Gerät auszublenden, tippe es in der Vorschau an und wähle **Auf diesem Gerät
    ausblenden**, oder schalte es in der Liste **Ausgeblendet** aus (dort holst du es auch zurück); das Gerät bleibt
    automatisch.
  - Nutzen mehrere Geräte dasselbe Layout, steht dort **gilt für 2 Geräte**; **Eigenes Layout für dieses Gerät** trennt
    es mit einer Kopie. Unter **Layout verwenden** wählst du, welches Layout ein Gerät nutzt.
  - **Anpassen** (bei einem gekoppelten Gerät): kopiert die aktuelle Anordnung in eigene Seiten des Geräts
    (**Angepasst**), und die Vorschau wird bearbeitbar: Widgets direkt dort verschieben und in der Größe ändern, über das
    Zahnrad die Einstellungen eines Widgets öffnen und die Werkzeuge über der Vorschau nutzen: die beiden Pfeile
    **Rückgängig** / **Wiederholen** (auch Strg+Z und Strg+Y), **Verwerfen** (zurück zum Anfang dieser Bearbeitung),
    **Widget** (fügt nur diesem Layout ein Widget hinzu), **Seite** (fügt eine Seite hinzu), **Löschen** (die gezeigte
    Seite) und **Fertig**. **In der Vorschau bearbeiten** startet das Bearbeiten später wieder. Dein PC-Dashboard ändert
    sich dabei nie. Solange der Layout-Editor des PCs offen ist, startet der der Gerätezentrale nicht, und das Öffnen der
    Gerätezentrale beendet den des PCs.
  - **Wieder automatisch**: sichert dein Profil zuerst als automatische Profil-Sicherung (benannt nach dem Layout,
    „… eigene Seiten …“, unter **Einstellungen → Seiten & Profile**), danach folgt das Gerät wieder dem Start-Dashboard
    des PCs; die Meldung gleich danach bietet **Rückgängig**. Automatische Sicherungen rotieren: Nur die fünf neuesten
    bleiben.
  - **Neu vom PC**: Ein Widget, das du später zum Start-Dashboard des PCs hinzufügst, wird einem angepassten Layout
    einmal angeboten: **hinzufügen** legt eine Kopie auf die Seiten des Geräts, **ignorieren** lässt es dauerhaft weg.
  - **Layout übernehmen von …**: kopiert die Seiten eines anderen Geräte-Layouts in dieses (mit **Rückgängig** gleich
    danach).
- **Weiteres je Gerät:** Name, Textgröße, Ausrichtung (automatisch, hoch, quer), automatische Ansichten an oder aus,
  Startseite, **Nacht abdunkeln**, Bildschirmschoner (aus, Uhr oder Schwarz) nach einer Anzahl Minuten,
  Pixelverschiebung, Rechte und Datenbereiche.

Ausgeblendete Widgets und Geräte-Layouts gehören zum Profil (ohne Geheimnisse) und können deshalb in einem
Profil-Export stehen; die Kopplungsschlüssel nie.

## Rechte und Datenschutz

EmberDeck hält das bewusst klein.

- Ein neues Gerät darf nur **ansehen** (**Nur ansehen**). **Bedienen** erlaubt Musik, Lautstärke und Smart-Home-Schalten,
  je Gerät. Die Stufe zum Starten von Programmen, **Programme starten (nur per USB)**, wirkt nur über das USB-Kabel, nie
  über WLAN (siehe [Android per USB](#android-per-usb)).
- **Nie vom Handy:** Einstellungen, Zugangsdaten, Freigaben der KI-Agenten, Updates, Dateien, Fenster.
- **Home Assistant vom Handy:** nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer.
  Skripte und Szenen nur, wenn du sie für dieses Gerät freigibst. Keine Schlösser, Alarmanlagen oder Kameras.
- **Discord:** Stummschalten geht nur am PC.
- **Datenbereiche je Gerät:** Ein Gerät bekommt nur die Datenbereiche, die du erlaubst. **Kalender, Notizen, Fotos und
  Mitteilungen sind je Gerät standardmäßig aus.** Ein Widget, dessen Bereich aus ist, zeigt eine ruhige Fläche „Auf dem PC
  verfügbar“, nie leere oder erfundene Werte.
- Videos und Web-Wallpaper werden auf dem Handy nicht gezeigt.
- Das Handy zeigt einen kleinen Punkt für den Verbindungszustand und einen dezenten Hinweis **WLAN · unverschlüsselt**.
- Langes Drücken auf den Rand des Handy-Bildschirms öffnet das **Geräte-Blatt**: Seite oder Ansicht wählen, Hilfe zum
  Wachhalten, **Gerät vergessen**. Alles Weitere richtest du am PC ein.

Was gespeichert und gesendet wird, steht in [Datenschutz](PRIVACY.de.md#handy-und-tablet-freiwilliger-lokaler-server).
Kurz: Die Servereinstellungen in `remote.json` und die Kopplungsdaten in `remote-devices.bin` (Windows DPAPI) sind nie Teil
von Profil, Export, Sicherung oder Bericht; Geräte-Layouts (ohne Geheimnisse) gehören zum Profil und können exportiert
werden. Nichts verlässt dein Heimnetz.

**Leite den Port nie im Router weiter.** EmberDeck öffnet selbst nie Ports am Router (kein UPnP), und die Anzeige ist nur
für dein Heimnetz gedacht.

**Sicherheitshinweise.** Die Verbindung ist einfaches HTTP: Wer deinen WLAN-Verkehr mitlesen kann, sieht, was das Handy
zeigt. Der Geräteschlüssel wird aus dem Kopplungsgeheimnis und öffentlichen Werten abgeleitet: Wer QR-Code bzw. Code
sieht **und** die Kopplung mitschneidet, kann den Schlüssel berechnen; beim manuellen Code ist eine Offline-Suche mit
80 bit möglich (sehr aufwendig, aber nicht unmöglich). Koppele nur in einem Netz und zu einem Zeitpunkt, denen du
vertraust. Ein verlorenes Gerät entfernst du am PC (**Einstellungen → Handy & Tablet**); es wird sofort getrennt. Mehr im
[Bedrohungsmodell](security/THREAT_MODEL.md).

## Umschalten

**Einstellungen → Anzeige & Geräte** (früher **Windows & Monitor**) hat **EmberDeck zeigen auf**: **Zweiter
Bildschirm**, **Handy & Tablet** oder **Beides**. Der Wechsel wirkt sofort und sagt, was passiert (zum Beispiel „Der
Server startet, das PC-Fenster wird zur Gerätezentrale“).

- **Zweiter Bildschirm:** wie bisher; der Server ist aus, gekoppelte Geräte sind pausiert.
- **Handy & Tablet:** Der Server ist an, das PC-Fenster ist die Gerätezentrale, EmberDeck startet unsichtbar im
  Infobereich. Die Panel-Pflege für einen zweiten Monitor (Deck auf dem Panel halten, Taskleiste) ist aus.
  Das PC-Fenster hat die normale Windows-Titelleiste; ihr Schließen-Knopf blendet es nur aus, der Server läuft weiter
  (beim ersten Mal sagt das eine Windows-Mitteilung). Beenden mit **EmberDeck beenden** im Menü des Symbols im
  Infobereich.
- **Beides:** Das Panel arbeitet wie bisher und der Server ist an; die Gerätezentrale ist ein Dialog. Im Fenstermodus
  (Vollbild aus) blendet der Schließen-Knopf das Fenster ebenfalls nur aus.

Es geht nichts verloren, wenn du zu **Zweiter Bildschirm** zurückwechselst: Gekoppelte Geräte bleiben (pausiert) mit
ihren Layouts.

**Einstellungen → Handy & Tablet** hat: an/aus mit Status und Grund, die Geräteliste (Name, verbunden, Rechte,
entfernen), **Gerät koppeln**, **Geräte & Layouts öffnen**, die Firewall-Regel und **Per USB (Android)**. Das Menü des
EmberDeck-Symbols neben der Uhr hat **Handy & Tablet** (mit Haken, wenn an), **Gerät koppeln…** und **Geräte &
Layouts…**. **Einrichtung erneut starten** umfasst die neue Wahl.

## Bildschirm wach halten

Ein Handy, das dunkel wird, ist kein Dashboard. Über WLAN kann eine Webseite den Bildschirm **nicht** wach halten (die
Wake-Lock-Funktion des Browsers braucht eine sichere Verbindung oder `localhost`). EmberDeck tut nicht so, als ginge es;
nutze die Einstellungen des Handys.

| Gerät | Was tun |
| --- | --- |
| **iPhone / iPad** | **Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie**, oder **Geführter Zugriff** (**Einstellungen → Bedienungshilfen → Geführter Zugriff**; Seitentaste dreimal drücken), um die App zu fixieren und den Bildschirm an zu lassen. |
| **Android** | **Aktiv lassen** (beim Laden) in den Entwickleroptionen einschalten, oder die Bildschirmzeit in den Anzeigeeinstellungen verlängern, oder **App fixieren** nutzen (**Einstellungen → Sicherheit → App fixieren**; Namen je Hersteller verschieden). |

Per USB (Android) hält die Seite den Bildschirm von selbst wach, siehe [Android per USB](#android-per-usb).

## Kiosk-Betrieb

Für eine Dauer-Anzeige nutze die Sperre des Systems: **Geführter Zugriff** auf iPhone und iPad, **App fixieren** auf
Android. Sie verhindern versehentliches Herauswischen aus der Seite. Auf dem iPhone ist die Home-Bildschirm-App der Weg
zu einer Seite ohne Leisten des Browsers, denn das iPhone hat keine Vollbild-Funktion für Webseiten.

## OLED und Akku

- Nachts dunkelt das Handy ab (**Nacht abdunkeln**), und nach einer Zeit ohne Berührung kann es eine Uhr oder Schwarz
  zeigen (Bildschirmschoner); ein Tippen weckt es. Eine langsame Pixelverschiebung bewegt das Bild ein wenig. Das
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
   nur über das Kabel). Das Handy koppelt ohne Eintippen; den Vergleichscode bestätigst du wie immer am PC. Öffnet das
   Handy die Seite nicht, zeigt der Schritt Adresse und kurzen Code: am Handy öffnen und **auf der localhost-Seite mit
   dem kurzen Code koppeln, nicht per QR** (ein QR-Code der WLAN-Adresse würde die WLAN-Seite koppeln). **Gerät
   koppeln** geht auch, wenn nur das Kabel bereit ist.
5. **Fertig**: die Seite am Handy auf den Startbildschirm legen (Chrome-Menü → **Zum Startbildschirm hinzufügen**). Der
   Schalter **Programme starten (nur per USB)** (standardmäßig aus) lässt sich gleich dort einschalten.

Die Seite auf `localhost` ist für das Handy eine neue Adresse: Es koppelt sich noch einmal und erscheint in der
Gerätezentrale als eigenes Gerät. Der Abschnitt listet außerdem jedes Gerät, das `adb` sieht – **verbunden**, **Am Handy
erlauben**, **offline**, **Nur per USB-Kabel.** (ein über das Netz gekoppeltes Gerät) – und ob die Weiterleitung aktiv
ist. **Erweitert: eigenes adb verwenden** enthält **adb-Ordner wählen** für ein eigenes `adb`; seine Dateien werden per
Prüfsumme geprüft, und ändern sie sich, sagt EmberDeck das und startet nichts, bis du den Ordner erneut wählst. Trifft
EmberDecks eigene Kopie auf einen neueren `adb`-Server eines anderen Werkzeugs, lädt **Werkzeug aktualisieren** die
aktuelle Version auf demselben Weg.

**Programme vom Handy starten.** In der Gerätezentrale hat jedes Gerät die Stufe **Programme starten (nur per USB)**,
standardmäßig aus. Mit ihr, und nur solange das Gerät per Kabel verbunden ist, starten die Shortcut-Kacheln und die
Spielebibliothek am Handy etwas am PC:

- Nur gespeicherte Kacheln, die der PC ohne Rückfrage startet: Programme, Ordner und Webseiten ohne Argumente und ohne
  abweichenden Startordner. Importierte Einträge, Skripte, Tastenkürzel und Aktionsketten bleiben am PC; eine solche
  Kachel zeigt **Nur am PC möglich.**, statt zu starten.
- Das Handy schickt nur die Kennung der Kachel; Ziel und Startordner nimmt der PC aus seinem gespeicherten Profil.
- Nie, solange Windows gesperrt ist (**Der PC ist gesperrt.**).
- Am PC erscheint eine Windows-Mitteilung, was gestartet wurde und von welchem Gerät.

Über WLAN lässt sich die Stufe einstellen, wirkt aber nicht; die Gerätezentrale sagt dann **Wirkt nur, wenn das Gerät
per USB verbunden ist.** Für ein verbundenes Gerät zeigt sie **per USB** oder **WLAN (unverschlüsselt)**.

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
  sich später über das Kabel als dieses Gerät anmelden. Sie kann dann nur, was das Gerät darf: mit **Programme starten
  (nur per USB)** nur gespeicherte Kacheln ohne Rückfrage, nur bei entsperrtem PC, immer mit Mitteilung am PC. Ein
  Gerät, dem du nicht mehr traust, entfernst du am PC. Einzelheiten im [Bedrohungsmodell](security/THREAT_MODEL.md).
- Öffnet EmberDeck die Seite am Handy, könnte dort eine App, die Weblinks annimmt, den Link mit dem Einmal-Code statt
  des Browsers bekommen und sich an seiner Stelle koppeln; sie zeigte sogar den richtigen Vergleichscode, der PC kann
  sie also nicht unterscheiden. Bestätige am PC nur, wenn das Handy EmberDecks Seite im Browser zeigt, und entferne ein
  Gerät, das du nicht kennst.
- Die Deinstallation von EmberDeck entfernt auch den ganzen Ordner `tools` im Datenordner (die geladenen Werkzeuge,
  auch einen abgebrochenen Download).
- USB-Verbindung, Assistent und Download sind mit automatischen Tests, nachgestellten `adb`-Ausgaben und einem
  nachgestellten Download-Server geprüft, aber noch nicht mit einem echten Android-Handy und Googles echtem Download.

## Fehlerbehebung

| Symptom | Ursache und Abhilfe |
| --- | --- |
| Das Handy erreicht den PC nicht | Der PC muss an sein und wach, und EmberDeck muss laufen. **Einstellungen → Handy & Tablet** zeigt den Status und nennt den Grund. |
| **Netzwerk ist „Öffentlich“** | EmberDeck bedient nur ein **privates** Netz und schaltet den Server binnen 5 Sekunden ab, wenn das Netz öffentlich wird. Öffne in Windows **Einstellungen → Netzwerk und Internet**, dein WLAN bzw. Ethernet, und setze **Netzwerkprofil** auf **Privat**. |
| **Firewall-Freigabe fehlt** | Nutze **Freigeben** in der Einrichtung oder unter **Einstellungen → Handy & Tablet**; Windows fragt einmal nach Administratorrechten. Die Regel heißt **EmberDeck Remote Display**. Die Firewall eines anderen Sicherheitsprogramms braucht eventuell eine eigene Regel für TCP-Port `47823`. |
| Ein VPN ist an | Ein VPN auf PC oder Handy leitet lokalen Verkehr oft woandershin. Schalte es auf beiden aus oder erlaube den Zugriff auf das lokale Netz. |
| Gast-WLAN, „AP-Isolation“ | Gast-Netze und Router mit Client-Isolation hindern Geräte daran, miteinander zu sprechen. Setze beide in das Hauptnetz oder schalte die Isolation aus. |
| Mesh-WLAN mit mehreren Subnetzen | Bekommen Handy und PC Adressen aus verschiedenen Bereichen, reichen Firewall-Regel (nur lokales Subnetz) und Server nicht hinüber. Verbinde beide mit demselben Router bzw. Knoten, oder nutze USB bei Android. |
| Mobile Daten | Das Handy muss das WLAN deines Heimnetzes nutzen; der PC ist aus dem Internet absichtlich nicht erreichbar. |
| Die Adresse des PCs hat sich geändert | Der Server ist an eine Adresse gebunden und stoppt binnen 5 Sekunden, wenn sie sich ändert. Ein mit der alten Adresse gekoppeltes Handy muss **neu gekoppelt** werden (auch die Home-Bildschirm-App eines iPhones). Eine feste Adresse für den PC im Router vermeidet das. |
| Das iPhone koppelt nicht | Nutze die Home-Bildschirm-App und den kurzen Code, nicht den Link aus dem Browser. Siehe [Gerät koppeln](#gerät-koppeln). |
| Das Handy wird dunkel | Siehe [Bildschirm wach halten](#bildschirm-wach-halten). |
| Der Port ist belegt | Ein anderes Programm nutzt `47823`. EmberDeck nennt das und weicht nicht von selbst auf einen anderen Port aus; ändere den Port unter **Einstellungen → Handy & Tablet**. Kann sich das Handy danach nicht neu verbinden, koppele es erneut. |
| USB: **Am Handy erlauben** | Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll. Bestätige dort (**Immer zulassen**). Erscheint gar nichts: ein Datenkabel nutzen und prüfen, ob USB-Debugging an ist. |
| USB: schon ein `adb` in anderer Version | Ein anderes Werkzeug (zum Beispiel Android Studio) betreibt einen eigenen `adb`-Server. Schließe es oder wähle mit **adb-Ordner wählen** dessen `adb`-Ordner; bei EmberDecks eigener Kopie lädt **Werkzeug aktualisieren** die aktuelle. |
| USB: Handy wird nicht erkannt | Datenkabel nutzen, prüfen, ob USB-Debugging an ist, einen anderen USB-Anschluss versuchen. Manche Hersteller brauchen ihren USB-Treiber (der Assistent verlinkt die Treiberseiten nach 20 Sekunden). |

Hilft das nicht: **Einstellungen → Problem melden** ([so funktioniert es](troubleshooting.md#reporting-a-problem)).

## Grenzen

Ehrliche Liste dessen, was diese Funktion nicht kann (auch in [BUGS.md](../BUGS.md)):

- Die WLAN-Verbindung ist **unverschlüsselt** (HTTP). Optionales HTTPS ist geplant, aber nicht Teil dieser Version.
- Kein automatisches Wachhalten über WLAN (kein Wake Lock), kein Service Worker, keine echte Android-Installation der
  Seite, keine Zwischenablage.
- Keine Vollbild-Funktion auf dem iPhone; die Bildschirmausrichtung lässt sich unter iOS nicht sperren (nutze die
  Rotationssperre des Systems).
- Ein iPhone lässt sich nur per WLAN anbinden, nicht per Kabel.
- Programme starten vom Handy geht nur per USB (Android, mit der Stufe **Programme starten (nur per USB)**, nur
  gespeicherte Kacheln, die der PC ohne Rückfrage startet) oder später mit HTTPS, nicht über einfaches WLAN.
- Discord stummschalten geht nur am PC.
- Home Assistant vom Handy: nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer; Skripte und
  Szenen nur mit deiner Freigabe; keine Schlösser, Alarmanlagen oder Kameras.
- Kalender, Notizen, Fotos und Mitteilungen sind je Gerät standardmäßig aus. Videos und Web-Wallpaper werden auf dem
  Handy nicht gezeigt.
- Braucht iOS bzw. iPadOS 17 (empfohlen 18.4) oder Chrome 122 unter Android 10.
- `adb` wird nicht mitgeliefert (EmberDeck findet deins oder lädt Googles auf deinen Klick); „Wireless Debugging“ wird
  nicht unterstützt. USB ist noch nicht mit einem echten Android-Handy ausprobiert.
- Bis zu 16 Verbindungen zugleich. Ein Handy kann mit mehreren PCs gekoppelt sein (getrennt gespeichert je Adresse).
- Mit automatischen Tests geprüft; Rückmeldungen von echten Handys und Tablets sind willkommen.

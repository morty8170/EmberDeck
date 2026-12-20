# Handy und Tablet als Anzeige

[English](phone-and-tablet.md) · Deutsch

EmberDeck kann sein Dashboard auf einem iPhone, iPad oder Android-Handy bzw. -Tablet zeigen, statt oder neben einem
zweiten Monitor. Das ist **freiwillig und standardmäßig aus**. EmberDeck läuft weiter auf deinem Windows-PC; das Handy
zeigt das Dashboard über dein Heimnetz oder ein USB-Kabel an und bedient es mit den Rechten, die du anlässt, wie das
Panel. Eingerichtet wird alles am PC. Unter Android kannst du die **EmberDeck-App** nutzen, die EmberDeck per USB-Kabel
installiert; iPhone und iPad nutzen die Seite als Home-Bildschirm-App. Unterwegs nutzen die gekoppelten Geräte auf
Wunsch den [Fernzugriff über ein privates VPN](remote-access.md) (Tailscale, **Einstellungen → Handy & Tablet →
Unterwegs**, Anleitung auf Englisch), mit derselben Kopplung.

> [!IMPORTANT]
> Die Verbindung über WLAN ist **unverschlüsselt** (einfaches HTTP im Heimnetz). Sie ist für ein Netz gedacht, dem du
> vertraust. Neue Geräte dürfen standardmäßig **alles** (du wählst ab, was ein Gerät nicht darf), und mit Rechten, die am
> PC wirken, könnte jemand sie auslösen, der deinen WLAN-Verkehr mitlesen **und** verändern kann. Lies
> [Rechte und Datenschutz](#rechte-und-datenschutz) und [Grenzen](#grenzen), bevor du sie nutzt. Bisher ist eine
> Vorabversion auf einem iPhone ausprobiert und der Android-Weg (Browser und EmberDeck-App) in einem Android-Emulator;
> ein echtes Android-Gerät ist noch nicht ausprobiert, alles andere ist nur mit automatischen Tests geprüft.

<p align="center"><img src="media/phone-portrait.webp" width="34%" alt="Das EmberDeck-Dashboard auf einem Handy im Hochformat in einem allgemein gezeichneten Handy-Rahmen ohne Marke: Audio-Insel im Streifen über den Karten, Uhr, Wetter, Lautstärke-Kachel mit Regler, Audiogerät, Systemwerte, Mikro stumm und Shortcut-Kacheln in zwei Spalten (Demogerät mit „Programme starten“), aus erfundenen Demodaten (englische Oberfläche)"></p>

- [So funktioniert es](#so-funktioniert-es)
- [Voraussetzungen](#voraussetzungen)
- [Einrichtung](#einrichtung)
- [Gerät koppeln](#gerät-koppeln)
- [Die Gerätezentrale](#die-gerätezentrale)
- [Direkte Bedienung](#direkte-bedienung)
- [Rechte und Datenschutz](#rechte-und-datenschutz)
- [Umschalten](#umschalten)
- [Bildschirm wach halten](#bildschirm-wach-halten)
- [Kiosk-Betrieb](#kiosk-betrieb)
- [OLED und Akku](#oled-und-akku)
- [Die EmberDeck-App (Android)](#die-emberdeck-app-android)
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
  seinen eigenen Geräteschlüssel (im Speicher dieser Seite in seinem Browser oder im eigenen Speicher der
  EmberDeck-App).
- Das Handy zeigt eine Kopie der Daten, die der PC ohnehin liest. EmberDeck liest keine Kontakte, Fotos oder Dateien vom
  Handy.
- Die Hardware-Karte zeigt am Handy dasselbe wie die Vorschau in der Gerätezentrale: Prozessor, Grafikkarte und
  Arbeitsspeicher mit Modell und den belegten RAM (Laufwerksnamen, der WLAN-Name und die Namen von Akku-Geräten bleiben
  am PC; die Akku-Karte nennt sie nach ihrer Art, etwa **Maus** oder **Headset**). Ein Tipp auf eine ihrer Zeilen
  öffnet die Hardware-Details in einem Blatt: die letzte Stunde, wie der PC sie mitschreibt, die Top-Programme (nur mit
  dem Datenbereich **Fenster**, sonst sagt das Blatt, wo das freigegeben wird) und in der Netzwerk-Ansicht den
  Speedtest. Der Speedtest misst immer die Leitung des PCs, wie das Blatt sagt (**Gemessen wird die Leitung des PCs,
  nicht die dieses Geräts.**); Starten und Abbrechen braucht **Bedienen**. Mit den Knöpfen (auf einem Tablet
  oder mit **Knöpfe wie am PC**) öffnen **+N** im Audiomixer und der Name der Kachel **Lautstärke** am Handy den Mixer
  als Liste; der Balken der Lautstärke-Kachel stellt die Lautstärke ein (Antippen oder seitlich ziehen; Scrollen über
  einen Balken ändert nichts). Lautstärke ändern braucht **Bedienen**; mit **Nur ansehen** zeigen Kachel und Mixer, auch
  in der Vorschau, die Werte mit einem Schloss, und ein Antippen sagt, wo es sich freigeben lässt. Die Karte
  **Audiogerät** zeigt nur ganze Einträge, jeden Namen auf bis zu zwei Zeilen; passen nicht alle, blättert **+N
  weitere** durch sie.
- **Jedes Widget passt in seine Karte.** Auf Handy und Tablet ist nichts abgeschnitten, und nichts scrollt innerhalb
  einer Karte: Listen zeigen ganze Einträge seitenweise hinter **+N** (Shortcut-Kacheln blättern mit Punkten darunter),
  eine flache Karte lässt ihre Titelzeile weg, und was trotzdem nicht passt, wird etwas kompakter. Die Discord-Karte im
  Sprachkanal zeigt eine Kopfzeile und so viele Avatare, wie passen, mit **+N** für den Rest; ein Platzhalter zeigt so
  viel, wie passt, und ein Antippen zeigt den ganzen Text. Jedes Widget hat auf Handy und Tablet eine kleinste Größe:
  Das automatische Layout schiebt, was nicht passt, auf die nächste Seite, ein Handy kann also mehr Seiten haben als der
  PC.
- **Auf dem Handy ist der Inhalt der Knopf.** Du tippst auf den eigenen Avatar, das Cover oder die Lampe selbst statt
  auf eine Knopfreihe, und **+N** öffnet, was nicht passt, in einem Blatt. Tablets zeigen die Knöpfe wie am PC. Siehe
  [Direkte Bedienung](#direkte-bedienung).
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
| **Android** | Android 10 oder neuer mit Chrome **122** oder neuer. Die [EmberDeck-App](#die-emberdeck-app-android) braucht Android 10 oder neuer und Android System WebView **122** oder neuer. |
| **Gleiches Netz** | Handy und PC im selben Heimnetz (gleiches Subnetz). Gast-WLAN, VPN oder mobile Daten funktionieren hier nicht (siehe [Fehlerbehebung](#fehlerbehebung)). Für unterwegs gibt es den freiwilligen [Fernzugriff über ein privates VPN](remote-access.md). |
| **Firewall** | Eine Windows-Firewall-Regel **EmberDeck Remote Display** für TCP-Port `47823`, nur privates Netz und lokales Subnetz, nur für EmberDecks Programm. Der Installer legt sie an, wenn du für alle Benutzer installierst und Handy oder Tablet wählst; sonst legt **Freigeben** in EmberDeck sie nach einer Windows-Abfrage an. |
| **USB (Android, freiwillig)** | Ein Datenkabel und USB-Debugging am Handy. Googles Platform-Tools (`adb`) werden am PC gefunden oder auf deinen Klick von Google geladen. Siehe [Android per USB](#android-per-usb). Nur so wird die EmberDeck-App installiert und aktualisiert. |

Es braucht kein Konto, keinen Cloud-Dienst und keine App aus einem Store auf dem Handy. Die EmberDeck-App für Android
liegt EmberDeck bei und wird per USB-Kabel installiert.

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

Bei **Handy & Tablet** oder **Beides** fragt die nächste Seite **Was darf ein Handy oder Tablet?**: die Rechte aus der
[Rechte-Liste](#rechte-und-datenschutz) und **Alle Datenbereiche**, alles angehakt. Nimm weg, was ein Gerät nicht
dürfen soll; ohne **Bedienen** kann ein Gerät nur ansehen. Die Wahl wird der Standard für jedes Gerät, das du koppelst,
im WLAN oder per USB-Kabel, und lässt sich später ändern (**Geräte & Layouts → Gerät → Rechte** und **Einstellungen →
Handy & Tablet → Standardrechte für neue Geräte**, das die Seite nennt). Die Seite sagt außerdem **Im WLAN
unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.** Eine stille
Installation nimmt
`/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,data` mit den gewünschten Rechten (`view`
für keines davon); EmberDeck übernimmt den Wert beim ersten Start. Der Wert bleibt beim Windows-Konto, das den
Installer ausführt: Startet ein Administrator, der nicht der Nutzer ist, die stille Installation, liegt er bei dessen
Konto, und EmberDeck des Nutzers startet mit allen Rechten angehakt. Nur eine Neuinstallation fragt danach oder nutzt
ihn; ein Update lässt die Rechte, wie sie sind. Eine Neuinstallation über behaltene EmberDeck-Daten übernimmt die Wahl
als Standard für neue Geräte; schon gekoppelte Geräte behalten ihre Rechte.

### Erster Start

Die Einrichtung übernimmt die Wahl. Ihr erster Schritt nach der Begrüßung ist dieselbe Frage, auch bei nur einem
Monitor; dort kannst du sie ändern:

<p align="center"><img src="media/setup-usage.webp" width="80%" alt="Einrichtungsschritt „Wie möchtest du EmberDeck nutzen?“ mit den Karten Zweiter Bildschirm, Handy & Tablet (markiert) und Beides (englische Oberfläche)"></p>

Für **Handy & Tablet** folgen diese Schritte:

1. **Welches Gerät?**: **Android-Handy oder -Tablet**, **iPhone** oder **iPad**. iPhone und iPad verbinden sich nur über
   das WLAN: Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel. Ohne Auswahl geht es mit dem WLAN
   weiter.
2. **Was darf das Gerät?**: die Rechte, die jedes ab jetzt gekoppelte Gerät bekommt, vorbelegt mit der Wahl aus dem
   Installer (sonst alles erlaubt). Schon gekoppelte Geräte behalten ihre Rechte. Wie die Seite im Installer sagt der
   Schritt, dass die WLAN-Verbindung unverschlüsselt ist, und nennt **Einstellungen → Handy & Tablet → Standardrechte
   für neue Geräte** für spätere Änderungen.
3. **Wie verbinden?** (nur Android): **WLAN** (empfohlen: kein Kabel, keine Entwickleroptionen), **USB-Kabel** (geht
   auch ohne gemeinsames WLAN, etwa im Gäste-Netz, braucht USB-Debugging am Handy und bringt die EmberDeck-App mit) oder
   **Beides** (erst per WLAN koppeln, dann zusätzlich das Kabel einrichten).
4. **Netzwerk prüfen** (WLAN-Weg): grüne Haken oder klare Hilfe: Das Netzwerk ist **Öffentlich** (Knopf **In Windows
   auf Privat stellen**), die Firewall-Freigabe fehlt (Knopf **Freigeben**) oder es wurde kein WLAN bzw. LAN gefunden.
   **Trotzdem weiter** geht ohne sie weiter.
5. **Gerät koppeln** (WLAN-Weg): ein großer QR-Code, darunter Adresse und kurzer Code, siehe
   [Gerät koppeln](#gerät-koppeln). **Später koppeln** überspringt das.
6. **Per USB-Kabel verbinden** (Kabel-Weg): der Assistent aus [Android per USB](#android-per-usb) direkt in der
   Einrichtung, mit der EmberDeck-App als erster Wahl. Ein Gerät, das er koppelt, gilt als das Gerät dieser
   Einrichtung; **Später koppeln** überspringt das.
7. **So sieht es aus**: eine Live-Vorschau in einem gezeichneten Geräterahmen, in der typischen Größe der gewählten
   Geräteart, bis das Gerät seine eigene meldet. Wähle **Wie mein PC-Dashboard (automatisch)** oder eine Vorlage und
   drehe die Vorschau mit **Drehen**.
8. **Wach halten** (**Schnell einrichten** lässt es bei **Handy & Tablet** allein weg): Hinweise für die gewählte
   Geräteart, siehe [Bildschirm wach halten](#bildschirm-wach-halten). Ohne Auswahl schließt EmberDeck aus dem Namen,
   den sich das Gerät gegeben hat, auf iPhone und iPad oder Android und zeigt beides, wenn der Name nichts verrät.
9. **Alles bereit**: eine Zusammenfassung mit **Gerätetyp** und Verbindungsweg. EmberDeck läuft jetzt im Infobereich;
   mit dem Schalter **Mit Windows starten (unsichtbar im Infobereich)** startet es mit Windows, ohne Fenster.

Kommt der Netzwerk-, Kopplungs- oder Kabel-Schritt nicht weiter (der PC ist nicht erreichbar, noch kein Gerät
gekoppelt), bietet er **Es klappt nicht?** an, siehe [Es klappt nicht?](#es-klappt-nicht).

Bei **Selbst einrichten** folgen wie gewohnt Interessen, Design und Verbindungen (das Layout des Geräts ersetzt die
Dashboard-Vorlage). Bei **Beides** kommt zuerst der Bildschirm-Schritt, dann Schritt 1 bis 8. **Später einrichten**
übernimmt trotzdem die Wahl aus dem Installer und schaltet den Server ein; ein Gerät koppelst du dann unter
**Einstellungen → Handy & Tablet**.

Danach bietet EmberDeck eine kurze Tour an. Bei **Handy & Tablet** erklärt sie die Gerätezentrale, die dann das
PC-Fenster ist: **Gerät koppeln**, die Live-Vorschau im Geräterahmen, Anpassen und Ausblenden, **Rechte** und
**Datenbereiche** und zuletzt **Einstellungen → Handy & Tablet**. Bei **Beides** folgt sie auf die Tour des Panels.
Unter **Einstellungen → Hilfe & Info** steht sie als Kapitel **Handy & Tablet**.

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

### Rechte nach dem Update auf diese Version

Handys und Tablets dürfen ab dieser Version standardmäßig alles, **auch die schon gekoppelten**. Beim ersten Start nach
dem Update gibt EmberDeck jedem gekoppelten Gerät einmalig jedes Recht und jeden Datenbereich und macht das zum Standard
für neue Geräte. Eine Windows-Mitteilung und eine Karte in **Geräte & Layouts** sagen es: **Handys und Tablets dürfen
jetzt alles**, mit **Zu den Rechten**. Einschränken kannst du ein Gerät unter **Geräte & Layouts → Gerät → Rechte**, den
Standard für neue Geräte unter **Einstellungen → Handy & Tablet → Standardrechte für neue Geräte**. Das passiert nur
einmal: Was du danach einschränkst, bleibt, auch nach Neustarts und weiteren Updates. Konnte EmberDeck es beim Start
nicht abschließen (etwa weil die Geräteliste nicht lesbar war), sagen Rechte ändern, Koppeln und Standard ändern **Die
Rechte der Geräte werden gerade aktualisiert. Bitte versuche es gleich noch einmal.**, bis es erledigt ist; ein Gerät
entfernen geht immer.

## Gerät koppeln

Beim Koppeln verbindest du ein Handy oder Tablet mit diesem PC. Das machst du einmal je Gerät.

<p align="center"><img src="media/remote-settings-pair.webp" width="80%" alt="Kopplungsdialog am PC mit QR-Code, Restlaufzeit, Adresse 192.0.2.10 Port 47823, kurzem Code für die Home-Bildschirm-App des iPhones, dem Hinweis zum Koppeln per USB-Kabel auf der localhost-Seite und dem Knopf Per USB-Kabel (Android) (Demowerte, englische Oberfläche)"></p>

1. Öffne am PC **Einstellungen → Handy & Tablet** und wähle **Gerät koppeln**, oder nimm **Gerät koppeln…** im Menü des
   EmberDeck-Symbols neben der Uhr oder denselben Knopf in der Gerätezentrale.
2. **Android mit der EmberDeck-App:** Verbinde das Handy per USB-Kabel und nimm **Öffnen und koppeln** im
   USB-Assistenten, siehe [Die EmberDeck-App](#die-emberdeck-app-android). **Android im Browser:** Scanne den QR-Code
   mit der Handy-Kamera und öffne den Link. Der QR-Code trägt ein einmaliges Geheimnis;
   er gilt **120 Sekunden** (der Dialog zählt herunter) und funktioniert einmal; **Neuen Code zeigen** erzeugt einen
   neuen.
3. **iPhone und iPad:** Füge die Seite zuerst dem Home-Bildschirm hinzu. Öffne die Adresse in Safari, wähle **Teilen →
   Zum Home-Bildschirm** und öffne EmberDeck von dort; die Seite erklärt das selbst (**Erst zum Home-Bildschirm**).
   Gekoppelt wird dann in dieser Home-Bildschirm-App mit dem **kurzen Code**, den der PC zeigt; er gilt **10 Minuten**.
   Koppele nicht in Safari selbst: Die Home-Bildschirm-App teilt keine Daten mit dem Browser, eine dort gemachte
   Kopplung bliebe nicht erhalten.
4. Das Handy zeigt seinen Namen (änderbar) und einen **Vergleichscode**. Der PC öffnet einen Windows-Dialog **Gerät
   koppeln?** mit Name, Art des Geräts, Kopplungsweg (zum Beispiel **EmberDeck-App (USB-Kabel)**) und demselben Code.
   Vergleiche die Codes. Unter **Was darf dieses Gerät?** listet der Dialog jedes Recht und **Alle Datenbereiche**,
   angehakt nach den Standardrechten: Nimm weg, was dieses Gerät nicht darf. Wähle das Layout (**Neues automatisches
   Layout** oder ein vorhandenes) und bestätige mit **Zulassen**. Vorausgewählt ist **Abbrechen**. Erst nach dieser
   Bestätigung wird das Gerät gespeichert. Was jedes Recht genau erlaubt, steht unter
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
  **Automatisch** oder **Angepasst**; ein verbundenes Gerät zeigt, wie es verbunden ist, bei der EmberDeck-App etwa
  **per USB (App)** oder **WLAN (App, unverschlüsselt)**. Dazu **Gerät koppeln** und **Vorschau ohne Gerät**: Sie zeigt
  ein typisches iPhone, großes iPhone, Android-Handy, kleines Android-Handy, iPad, großes iPad oder Android-Tablet,
  damit du planen kannst, bevor ein Gerät gekoppelt ist.
- **Live-Vorschau:** die echte Handy-Seite mit echten Daten in echter Größe, in einem gezeichneten Geräterahmen. Der
  Rahmen ist allgemein gezeichnet (ohne Marke); eine typische Größe zeigt ihn im Stil ihrer Plattform, ein gekoppeltes
  Gerät in einem neutralen Rahmen, weil EmberDeck dessen Plattform nicht kennt. **Größe: wie Gerät** nutzt die vom Gerät
  gemeldete Größe; **Drehen** dreht die Vorschau, und **Identifizieren** lässt ein verbundenes Gerät 5 Sekunden lang
  seinen Namen zeigen.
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
    (**Angepasst**), und die Vorschau wird bearbeitbar: Widgets direkt dort verschieben und in der Größe ändern, über
    das Zahnrad die Einstellungen eines Widgets öffnen und die Werkzeuge über der Vorschau nutzen: **Rückgängig** und
    **Wiederholen** (auch Strg+Z und Strg+Y), **Verwerfen** (zurück zum Anfang dieser Bearbeitung), **Widget** (fügt nur
    diesem Layout ein Widget hinzu), **Seite** (fügt eine Seite hinzu), **Löschen** (die gezeigte Seite) und **Fertig**.
    **In der Vorschau bearbeiten** startet das Bearbeiten später wieder. Dein PC-Dashboard ändert sich dabei nie.
    Solange der Layout-Editor des PCs offen ist, startet der der Gerätezentrale nicht, und das Öffnen der Gerätezentrale
    beendet den des PCs. Die Größe lässt sich nur bis zur kleinsten Größe verringern, die ein Widget auf diesem Gerät
    braucht (**Kleiner passt „…“ auf diesem Gerät nicht.**). Bei **Handy & Tablet** allein führt **Einstellungen →
    Handy-Layout anpassen** direkt hierher (bei mehreren Geräten fragt es, welches); bei **Beides** fragt **Layout
    anpassen …** **Was möchtest du anpassen?**: den PC-Bildschirm oder ein Gerät.
  - **Wieder automatisch**: sichert dein Profil zuerst als automatische Profil-Sicherung (benannt nach dem Layout,
    „… eigene Seiten …“, unter **Einstellungen → Seiten & Profile**), danach folgt das Gerät wieder dem Start-Dashboard
    des PCs; die Meldung gleich danach bietet **Rückgängig**. Automatische Sicherungen rotieren: Nur die fünf neuesten
    bleiben.
  - **Neu vom PC**: Ein Widget, das du später zum Start-Dashboard des PCs hinzufügst, wird einem angepassten Layout
    einmal angeboten: **hinzufügen** legt eine Kopie auf die Seiten des Geräts, **ignorieren** lässt es dauerhaft weg.
  - **Layout übernehmen von …**: kopiert die Seiten eines anderen Geräte-Layouts in dieses (mit **Rückgängig** gleich
    danach).
- **Weiteres je Gerät:** Name, **Textgröße**, **Ausrichtung** (automatisch, Hochformat, Querformat), **Bedienung**
  (siehe [Direkte Bedienung](#direkte-bedienung)), **Audio-Insel** (**Wie am PC**, **An** oder **Aus**), **Automatische
  Ansichten** (an oder aus), **Startseite**, **Nacht abdunkeln** (22 bis 7 Uhr, aus, bis du es einschaltest), **Bildschirmschoner** (aus, Uhr oder
  Schwarz) nach einer Anzahl Minuten, mit Design und Zeilen der Uhr (siehe [Der Uhr-Bildschirmschoner](#der-uhr-bildschirmschoner)),
  **Pixelverschiebung**, **Rechte**, **Datenbereiche** und **Gerät entfernen**.
  Eine Knopfreihe oben in den Einstellungen des Geräts springt direkt zu **Rechte**, **Datenbereiche**, **Layout**,
  **Anzeige** und **Standby**.
- **Ausrichtung:** **Automatisch** folgt dem Gerät, wie du es hältst. Mit **Hochformat** oder **Querformat** zeigt ein
  anders gehaltenes Gerät statt eines gequetschten Layouts einen ruhigen Hinweis über den ganzen Bildschirm, zum
  Beispiel **Ins Querformat drehen**, mit einem Tipp zur Drehsperre; er verschwindet, sobald du das Gerät drehst. Eine
  Webseite kann den Bildschirm nicht selbst drehen. Die Ausrichtung des PCs gilt nie für Handy oder Tablet.

Ausgeblendete Widgets und Geräte-Layouts gehören zum Profil (ohne Geheimnisse) und können deshalb in einem
Profil-Export stehen; die Kopplungsschlüssel nie.

<p align="center"><img src="media/tablet-landscape.webp" width="80%" alt="Das EmberDeck-Dashboard auf einem Tablet im Querformat in einem allgemein gezeichneten Tablet-Rahmen ohne Marke, mit erfundenen Demodaten (englische Oberfläche)"></p>

## Direkte Bedienung

Auf dem Handy ist der Inhalt einer Karte der Knopf („das Ding selbst ist der Knopf“): Du tippst auf den eigenen
Avatar, das Cover oder die Lampe statt auf eine Knopfreihe, und was nicht passt, wird **+N**. Der eigene Bildschirm des
PCs (das Panel) ändert sich nie.

**Wann eine Karte direkt bedient wird**, stellst du je Gerät in der Gerätezentrale unter **Anzeige** → **Bedienung**
ein:

| Wahl | Auf einem Handy | Auf einem Tablet |
| --- | --- | --- |
| **Automatisch (nach Gerät)** (Standard) | Direkte Bedienung; eine sehr große Karte zeigt die Knöpfe | Die Knöpfe wie am PC, solange sie in die Karte passen |
| **Direkt (für kleine Bildschirme)** | Direkte Bedienung | Direkte Bedienung |
| **Knöpfe wie am PC** | Die Knöpfe, solange sie in die Karte passen | Die Knöpfe, solange sie in die Karte passen |

Eine Karte, die für ihre Knöpfe zu klein ist, wird immer direkt bedient. „Sehr groß“ heißt mindestens anderthalbmal so
viel Platz, wie die Knöpfe brauchen, in beiden Richtungen. Die Einstellung steht im Layout des Geräts, Geräte mit
demselben Layout teilen sie also, und die Live-Vorschau zeigt eine Änderung sofort.

- **+N und Blätter.** Was nicht in eine Karte passt, wird **+N** (für Screenreader **3 weitere anzeigen**). Ein Tipp
  öffnet ein Blatt mit allem: der einzige Teil der Geräteseite, der scrollt. Es kommt auf dem Handy und auf einem
  hochkant gehaltenen Tablet von unten, auf einem quer gehaltenen Tablet als Leiste von rechts. Darin gelten dieselben
  Tipps; ein Wert, den du dort ziehst, geht seitwärts, weil das Blatt selbst hoch und runter scrollt. Es schließt mit
  **Schließen**, einem Tipp daneben, Escape oder der Zurück-Taste (im Browser das Zurück des Browsers, in der
  EmberDeck-App die Zurück-Taste des Handys, siehe [Die EmberDeck-App](#die-emberdeck-app-android)).
- **Hinter jeder Geste steht ein Knopf.** Tastatur und Screenreader erreichen dieselbe Aktion über einen echten Knopf
  oder Regler mit Namen: Ein langes Drücken hat auch einen sichtbaren Knopf, ein Wischen Knöpfe wie **Vorheriger
  Titel** und **Nächster Titel**, und ein Wert folgt den Pfeiltasten.
- **Dieselben Rechte wie die Knöpfe.** Eine Geste sendet denselben Befehl wie der Knopf, für den sie steht, und braucht
  dasselbe Recht. Ohne das Recht sagt ein Tipp, wo es sich am PC freigeben lässt, und sendet nichts. Die Vorschau der
  Gerätezentrale zeigt die direkte Bedienung, sendet aber nie etwas an den PC. Im WLAN gehen diese Befehle wie alles
  dort unverschlüsselt (siehe die Warnung unter [Rechte und Datenschutz](#rechte-und-datenschutz)).
- **Einmal-Hinweise.** Beim ersten Mal erklärt ein kurzer Hinweis in der Kopfzeile der Karte oder in einer eigenen Zeile
  die Geste, zum Beispiel **Tippe auf dich, um dein Mikrofon stummzuschalten.** Er verdeckt nie den Inhalt und
  verschwindet, sobald du ihn antippst oder die Geste nutzt, einmal je Gerät.

Was jedes Widget direkt bedient:

| Widget | Direkte Bedienung |
| --- | --- |
| **Discord** (freiwillig, Recht **Discord bedienen**) | Auf dich tippen: Mikrofon des PCs aus oder an. Auf eine andere Person tippen: für dich am PC stummschalten (Discords lokale Stummschaltung, die anderen hören sie weiter; noch einmal tippen, um sie zu hören). Die Kopfzeile hat den Ton-Schalter und einen kleinen roten Knopf zum Verlassen; die Meldung danach bietet **Wieder beitreten**, und etwa eine Minute lang zeigt die Karte einen Chip **… wieder beitreten** mit dem Namen des Gesprächs. **+N** öffnet alle, mit denselben Tipps. Ohne Gespräch: Schalter für Mikrofon und Ton und die am PC gemerkten Lieblings-Sprachkanäle als Chips zum Beitreten (ohne Favoriten **Favoriten merkst du am PC.**; antwortet der PC nicht, **Favoriten nicht geladen – erneut versuchen**). Ohne das Recht bleiben die Leute sichtbar, und ein Tipp sagt, wo es sich freigeben lässt. |
| **Medien** (Recht **Bedienen**) | Cover antippen: Wiedergabe oder Pause. Über die Karte wischen: nächster oder vorheriger Titel. Titel oder den Knopf **⋯** daneben (**Mehr**) antippen: ein Blatt mit Album und App, Zeitleiste, Zufall und Wiederholen, wo der Player sie anbietet, und mit der freiwilligen Spotify-Anbindung Herz, **Als Nächstes** und **Spotify-Bibliothek**. Lautstärke und Windows-Ausgabegerät bleiben bei den Widgets **Lautstärke**, **Audiomixer** und **Audiogerät**. |
| **Lautstärke** (Recht **Bedienen**) | Auf der Kachel hoch oder runter ziehen: die Lautstärke. Lautsprecher-Symbol antippen: Ausgabe aus oder an. Sonst antippen: der Mixer in einem Blatt. |
| **Audiomixer** (Recht **Bedienen**) | Eine Kachel je Kanal: darauf ziehen für die Lautstärke, das runde Symbol antippen, um diese App stummzuschalten (Windows liefert keine App-Symbole, daher zeigt es den Anfangsbuchstaben der App). **+N** öffnet alle Kanäle. |
| **Mikro stumm** (Recht **Bedienen**) | Die ganze Kachel ist der Schalter. |
| **Audiogerät** (Recht **Bedienen**) | Eine Ausgabe oder ein Mikrofon antippen: wird Standard. **+N** listet alle. |
| **Home-Schalter** (freiwillig Home Assistant; Recht **Bedienen** und Datenbereich **Smart Home**) | Jedes Gerät ist eine Kachel: antippen schaltet, hoch oder runter ziehen dimmt ein Licht, bewegt eine Abdeckung oder stellt die Stufe eines Ventilators bzw. die Lautstärke eines Players, lange drücken zeigt Details. Ein Skript oder eine Szene startet mit einem Tipp (mit **Home-Assistant-Skripte und Szenen**). **+N** öffnet alle Geräte. Thermostate nur zum Ansehen. |
| **PC-Steuerung** (Recht **PC-Steuerung**) | Auf der Helligkeits-Kachel ziehen; **Nicht stören** oder OLED-Schutz antippen; den Energiesparplan antippen für den nächsten, lange drücken (oder **Alle Energiepläne**) für die Liste. Die Lautstärke-Kachel folgt **Bedienen**, und Sperren, Energiesparen, Neu starten und Herunterfahren brauchen **PC-Aktionen** und fragen weiter vorher. **+N** öffnet die Kacheln, die nicht passen. |
| **Timer** und der Musik-Sleep-Timer | Am Ring drehen stellt die Minuten (eine Umdrehung ist eine Stunde, wie bei einem Küchenwecker; der Sleep-Timer geht in 5-Minuten-Schritten), die Mitte antippen startet oder pausiert; der kleine Knopf setzt den Küchentimer zurück bzw. beendet den Sleep-Timer. Solange ein Timer läuft, wartet der Ring. Der Küchentimer braucht **PC-Steuerung**, der Sleep-Timer **Bedienen**. |
| **Notizen** | Die Notiz antippen und im Blatt ganz lesen; weitere Notizen hinter **+N**. Auf dem Gerät nur lesend. |
| **Checkliste** | Die Einträge, die passen, **+N** für alle. Ein Tipp auf einen Eintrag sagt **Abhaken geht nur am PC.** |
| **Hardware** | Eine Zeile antippen: ihre Detail-Ansicht im Blatt (Prozessor, Grafikkarte, Arbeitsspeicher, Laufwerke, Netzwerk oder Temperaturen, mit der letzten Stunde, wie der PC sie mitschreibt, den Top-Programmen und dem Speedtest); die Reiter oben wechseln die Ansicht. |
| **Laufwerke**, **Akkus** | Einträge als Kacheln: ein Laufwerk oder einen Akku antippen für Details; **+N** öffnet alle. |
| **Netzwerk** | Download, Upload oder Ping antippen: Verlauf und Details der Verbindung. |
| **Wetter** | Die Karte antippen: **Nächste Stunden** und **Nächste Tage**. |
| **Nachrichten**, **Kurse**, **GitHub** | Ganze Zeilen, **+N** für den Rest. Eine Zeile antippen für Details: die ganze Überschrift und Zusammenfassung mit **Im Browser öffnen** (öffnet den Artikel im Browser des Geräts), ein Kurs mit Verlauf und Quelle, die Detailansicht des Repositorys. |
| **Spiele** | Die Bibliothek als Zeilen: ein Spiel antippen startet es am PC (mit **Programme und Shortcuts starten**). Das laufende Spiel antippen zeigt Details. |
| **Uhr & Datum**, **KI-Center**, **Nutzungslimits** | Die Uhr im Design, das am PC gewählt ist (der Tagesbogen braucht den Datenbereich **Wetter**, ohne ihn zeigt das Gerät nur die Uhrzeit). Antippen zeigt Details: die Uhr mit Sekunden, Datum und Kalenderwoche (die Weltuhr mit ihren Orten); Sitzungen und Limits eines Agenten; beide Limitfenster mit Rücksetzzeit und Prognose. Mit **KI-Freigaben** zeigt die Agenten-Karte stattdessen die offenen Anfragen (siehe [Rechte und Datenschutz](#rechte-und-datenschutz)). |
| **Bilderrahmen** | Antippen: das Bild groß. Seitwärts wischen: nächstes oder vorheriges Bild (die Pfeile des Rahmens bleiben). |
| **Fenster** (Recht **PC-Steuerung**, Datenbereich **Fenster**) | Ein Fenster antippen: Es kommt am PC nach vorne. **+N** öffnet alle Fenster. |
| **Mitteilungen**, **Steam-Freunde**, **Kalender** | Einen Eintrag antippen: ganzer Text oder Details (das Spiel eines Freunds oder wann er zuletzt online war, Zeit und Ort eines Termins). **+N** öffnet alle. |

Abhaken in einer Checkliste und Notizen bearbeiten bleiben am PC: Ein Gerät ändert nie das Profil, und dort liegen
Listen und Notizen.

## Rechte und Datenschutz

Jedes Handy und Tablet hat eigene Rechte und Datenbereiche. Sie werden **nur am PC** eingestellt: im Kopplungsdialog,
in der Gerätezentrale unter **Rechte** und **Datenbereiche** des Geräts und für neue Geräte unter **Einstellungen →
Handy & Tablet → Standardrechte für neue Geräte**. Ein Gerät kann seine eigenen Rechte und den Standard nie ändern.

<p align="center"><img src="media/device-rights.webp" width="80%" alt="Gerätezentrale, Rechte des Demo-iPhones: Bedienen gewählt, darunter Programme starten angeboten, Home-Assistant-Skripte aus und PC-Aktionen eingeschaltet mit dem Hinweis auf die unverschlüsselte WLAN-Verbindung (Demowerte, englische Oberfläche)"></p>

**Was darf dieses Gerät?** Installer, Einrichtung, Kopplungsdialog, Gerätezentrale und Einstellungen nennen dieselben
Rechte in dieser Reihenfolge:

| Recht | Was es auf dem Gerät erlaubt |
| --- | --- |
| **Bedienen** | Musik (Wiedergabe, Pause, Titel springen, Player wählen, Spotify), Lautstärke und Stummschalten, Audiogerät, Sleep-Timer, Starten und Abbrechen des Speedtests am PC sowie in Home Assistant Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer (auch deren Helligkeit, Stufe oder Position). Ohne dieses Recht kann das Gerät nur ansehen: **Nur ansehen**. |
| **Home-Assistant-Skripte und Szenen** | Skripte und Szenen aus den Smart-Home-Kacheln. |
| **Programme und Shortcuts starten** | Jede Art gespeicherter Shortcut-Kachel, die Blöcke eigener Widgets, Spiele, eine Musik-App starten oder fortsetzen, das Steam-Fenster und Chat oder Profil eines Steam-Freunds, siehe [Programme vom Handy starten](#programme-vom-handy-starten). |
| **PC-Aktionen** | Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren, siehe unten. |
| **PC-Steuerung** | Helligkeit der Monitore des PCs, **Nicht stören**, Energiesparplan, OLED-Schutz, Küchentimer und Fenster des PCs nach vorne holen. |
| **Discord bedienen** | Mikrofon und Ton des PCs in Discord, eine Person im Gespräch nur für den PC stummschalten, das Gespräch verlassen (und binnen 60 Sekunden wieder beitreten) und einem Lieblings-Sprachkanal beitreten. |
| **KI-Freigaben** | Anfragen von Claude Code und Codex annehmen oder ablehnen. |

Jedes Recht außer **Bedienen** braucht **Bedienen**: Wer eines einschaltet, schaltet **Bedienen** mit ein, und
**Bedienen** aus ist **Nur ansehen**, das jedes andere Recht ausschaltet (die Datenbereiche bleiben, wie sie sind).
**Alles erlauben** und **Nur ansehen** stehen oben über der Liste. **Standardmäßig darf ein neues Gerät alles**:
Installer und Einrichtung beginnen mit jedem Recht und jedem Datenbereich angehakt, und der Kopplungsdialog hakt die
Standardrechte vor, sodass du dort abwählst, was ein Gerät nicht darf. Das Update auf diese Version hat jedes
gekoppelte Gerät einmal hochgesetzt, siehe [Rechte nach dem Update](#rechte-nach-dem-update-auf-diese-version).

> [!WARNING]
> Über WLAN ist die Verbindung unverschlüsselt. Mit Rechten, die am PC wirken (Programme und Shortcuts starten,
> PC-Aktionen, PC-Steuerung, Discord, KI-Freigaben), kann jemand, der deinen WLAN-Verkehr mitlesen **und** verändern
> kann, die Seite verändern und sie mit dem Schlüssel dieses Geräts auslösen: Tastenkürzel, Skripte, PC-Aktionen und
> KI-Freigaben. Über das USB-Kabel geht nichts durchs WLAN, und die EmberDeck-App prüft das Kabel, bevor sie ihren
> Schlüssel nutzt; ohne Kabel nutzt die App das WLAN wie ein Browser. Nutze solche Rechte nur im eigenen Heimnetz und
> wähle ab, was ein Gerät nicht braucht. Die Gerätezentrale zeigt **Im WLAN ist die Verbindung unverschlüsselt. Nur im
> eigenen Heimnetz einschalten.**, solange ein solches Recht an ist, und **KI-Freigaben** ergänzt, dass Befehle und
> Pfade der Anfragen im WLAN unverschlüsselt übers Netz gehen.

- **Welche Aktionen eine Mitteilung am PC zeigen.** Eine Windows-Mitteilung mit dem Gerätenamen kommt bei Starts vom
  Gerät (**Vom Gerät gestartet**), PC-Aktionen (**PC-Aktion vom Gerät**), PC-Steuerung (**PC-Steuerung vom Gerät**;
  Helligkeitsregler und der Knopf **Eine Minute mehr** des Timers gebündelt einmal je Gerät und Monitor bzw. Timer
  innerhalb von 30 Sekunden), Discord-Aktionen (**Discord vom Gerät**) und Antworten auf KI-Anfragen (**KI-Freigabe vom
  Gerät**). Die Blöcke Smart Home, Audioprofil, Mikrofon und Sleep-Timer eigener Widgets zählen als Start und zeigen
  ebenfalls **Vom Gerät gestartet**; der Mikrofon-Block sagt, ob er das Mikrofon stummgeschaltet oder eingeschaltet hat.
  Was **Bedienen** erlaubt – Musik, Lautstärke, Audiogerät, Sleep-Timer und Smart Home – und die Musiktasten eigener
  Widgets wirken ohne Mitteilung, wie am Panel. Bei gesperrtem PC oder nach einem Neustart sieht eine Mitteilung
  niemand. Starts, PC-Steuerung, Discord-Aktionen und **Zulassen** einer KI-Anfrage laufen nie bei gesperrtem Windows
  (**Der PC ist gesperrt.**).
- **PC-Aktionen:** Das Gerät darf das Widget **PC-Aktionen** wie am Panel benutzen: Sperren, Bildschirme aus,
  Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren – auch über WLAN. Nie mehr, als Windows selbst
  anbietet: Bei gesperrtem Windows alles außer **Abmelden** (der Sperrbildschirm bietet kein Abmelden); ist deine
  Sitzung nicht am Bildschirm (jemand anderes per schnellem Benutzerwechsel angemeldet, eine getrennte Remotesitzung)
  oder ihr Zustand nicht lesbar, nur **Sperren** und **Bildschirme aus**. Alles andere sagt **Der PC ist gesperrt.**
  Jede Aktion außer **Bildschirme aus** fragt vorher am Gerät nach, genau wie am Panel, und die Mitteilung am PC nennt
  das Gerät (zum Beispiel „„Neu starten“ – ausgelöst von „iPhone“.“). Ohne das Recht sagen das Widget und die Kacheln
  Sperren, Energiesparen, Neu starten und Herunterfahren der **PC-Steuerung**, wo man es einschaltet.
- **PC-Steuerung:** Das Gerät ändert die Helligkeit jedes Monitors am PC (DDC/CI, die Kachel **Helligkeit** des Widgets
  **PC-Steuerung**), **Nicht stören**, den Energiesparplan und den OLED-Schutz, bedient den Küchentimer und holt mit
  dem Fensterwechsler Fenster des PCs nach vorne (Fenstertitel nur mit dem Datenbereich **Fenster**). Fenster zwischen
  Monitoren verschieben bleibt am PC. Welchen Monitor der OLED-Schutz abdeckt, seine Notfalltaste und ob der Küchentimer
  **Nicht stören** einschaltet, kommen aus den Einstellungen des Widgets am PC. Der Helligkeitsregler und der Knopf
  **Eine Minute mehr** des Timers melden sich einmal je Gerät und Monitor bzw. Timer innerhalb von 30 Sekunden; jede
  andere Änderung jedes Mal. Der
  Küchentimer läuft in EmberDeck selbst: Panel und jedes Gerät zeigen denselben Timer, er klingelt am PC, und ein Gerät,
  das ihn zeigt, zeigt den Alarm ebenfalls (einen Ton nur, wo der Browser es erlaubt, etwa nach einem Antippen des
  Timers auf dem iPhone).
- **Discord bedienen** (freiwillige Discord-Anbindung): Die Discord-Karte auf dem Gerät schaltet Mikrofon und Ton des
  PCs, verlässt das Gespräch und tritt einem Sprachkanal bei, den du am PC als Favorit gemerkt hast (im Discord-Widget
  am PC lange auf einen Sprachkanal drücken); andere Kanäle lassen sich vom Gerät aus nicht betreten, außer dem
  Gespräch, das das Gerät gerade verlassen hat, einmal und binnen 60 Sekunden (**Wieder beitreten**; nicht, wenn der PC
  inzwischen in einem anderen Gespräch ist: **Der PC ist schon in einem Gespräch.**). Außerdem kann sie eine Person im
  Gespräch des PCs nur für den PC stummschalten: Discords lokale Stummschaltung, die für die anderen nichts ändert. Das
  kann das Mikrofon des PCs einschalten. Ohne Gespräch zeigt die Karte, wer am PC angemeldet ist, ob Mikrofon und Ton an
  sind und dass die Teilnehmer erscheinen, sobald du einem Sprachkanal beitrittst. Wie die Karte auf dem Handy bedient
  wird: [Direkte Bedienung](#direkte-bedienung).
- **KI-Freigaben** (freiwillige Anbindung von Codex oder Claude Code; braucht **Bedienen** und den Datenbereich
  **KI-Agenten**): Die Agenten-Karte auf dem Gerät zeigt die offenen Anfragen ihres Agenten mit derselben Übersicht wie
  der PC (was, Befehl, Datei oder Adresse, warum, wo) und bietet **Ablehnen** und **Zulassen**. **Zulassen** geht nur
  für Befehle, Webseiten und Suchen, die das Gerät vollständig zeigt: Ein Text, der nicht passt, öffnet sich zuerst in
  einem Blatt (**Ganzen Text zeigen**). Es zählt erst nach einem Moment, fragt bei einer außerhalb von EmberDeck
  gestarteten Claude-Sitzung ein zweites Mal (**Wirklich zulassen?**) und braucht einen entsperrten PC.
  Dateiänderungen und andere Werkzeuge werden am PC geprüft und zugelassen (**Prüfen und zulassen am PC.**), ebenso
  Anfragen mit Einstellungen, die das Gerät nicht zeigt; ablehnen kann das Gerät sie. Rückfragen, die Vorschau der
  Änderung und „für diese Sitzung erlauben“ bleiben am PC. Hat der PC zuerst geantwortet, wird die Antwort des Geräts
  abgelehnt (**Diese Anfrage ist nicht mehr offen: Sie wurde schon beantwortet oder ist abgelaufen.**). Es ist so
  gebaut, dass es in der EmberDeck-App und in Safari auf iPhone oder iPad gleich funktioniert (vor einem Release in der
  Safari-Engine geprüft).
- **Home Assistant vom Handy:** nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer.
  Skripte und Szenen nur mit **Home-Assistant-Skripte und Szenen** für dieses Gerät. Thermostate werden angezeigt, aber
  nicht bedient; keine Schlösser, Alarmanlagen oder Kameras.
- **Datenbereiche** je Gerät: **System**, **Medien**, **Wetter**, **Spiele**, **Smart Home**, **KI-Agenten** (mit dem
  5-Stunden- und dem Wochenlimit von Codex und Claude Code), **Kalender**, **Notizen**, **Fotos**, **Mitteilungen**,
  **Discord-Sprachkanal**, **Steam-Freunde** und **Fenster** (Fenstertitel für den Fensterwechsler und, zusammen mit
  **System**, die Namen der Top-Programme in den Hardware-Details: Programmnamen verraten wie Fenstertitel, was jemand am
  PC tut). Standardmäßig
  bekommt ein neues Gerät alle (**Alle Datenbereiche** in Installer, Einrichtung und Kopplungsdialog); ohne diese Wahl
  die ersten sechs. Was ausgeschaltet ist, verlässt den PC nicht. Nie leere oder erfundene Werte.
- **Mitteilungen:** Das Mitteilungen-Widget auf dem Gerät zeigt Titel, Text und Quelle der Mitteilungen von EmberDeck,
  die neueste zuerst, nur lesend. Jede braucht zusätzlich den Datenbereich ihrer Quelle (**System** für Akkus, Laufwerke
  und Sensoren, **Medien**, **Smart Home**, **KI-Agenten**, **Discord-Sprachkanal**); Home-Assistant-Meldungen nur für
  das, was das Dashboard des Geräts zeigt, Kurswarnungen nur mit einem Kurse-Widget. Meldungen von Windows und von
  EmberDeck selbst bleiben am PC, Texte mit einem Pfad, einer Adresse oder einem Token bleiben am PC, Bilder werden nie
  gesendet, Akkus heißen nach ihrer Art, und Meldungen der Agenten und von Discord zeigen nur eine feste Überschrift.
- **Steam-Freunde** (freiwillig, eigener Steam-Web-API-Schlüssel): wer online ist und was gespielt wird, mit den
  Favoriten. Mit **Programme und Shortcuts starten** und dem Datenbereich **Spiele** öffnet sich Chat oder Profil eines
  Freunds in Steam am PC. Favoriten und die Steam-Einrichtung änderst du nur am PC.
- **Nie vom Handy:** Einstellungen, das Profil, Zugangsdaten, Updates, Dateien, Kopplung und Rechte.
- **Was abgelehnt wird, sagt am Handy, wo man es freigibt.** Ein Widget oder Knopf, dessen Recht oder Datenbereich aus
  ist, zeigt **Für dieses Gerät nicht freigegeben** und den Weg, zum Beispiel **Am PC unter Geräte & Layouts →
  „iPhone“ → Datenbereiche → Discord-Sprachkanal freigeben.** Jedes Dashboard-Widget funktioniert auf einem Gerät
  hinter seinem Recht oder Datenbereich; nur ein Teil, der zur Verwaltung von EmberDeck gehört, sagt **Dieser Teil
  bleibt am PC.**
- Videos und Web-Wallpaper werden auf dem Handy nicht gezeigt.
- Das Handy zeigt einen kleinen Punkt für den Verbindungszustand und einen dezenten Hinweis **Unverschlüsselt (WLAN)**
  in einem schmalen Streifen über den Karten; über den [Fernzugriff](remote-access.md) heißt er **Über VPN –
  verschlüsselt durch das VPN**, am USB-Kabel gibt es keinen Hinweis. Läuft am PC Musik, sitzt die Audio-Insel als kleine schwarze Kapsel in
  der Mitte dieses Streifens; antippen zeigt den Titel und mit **Bedienen** Wiedergabe, Pause und Titelsprung. Der
  Streifen behält seine Zeile überall, wo die Insel erscheinen kann, auch solange nichts läuft, damit die Karten nie
  springen, wenn Musik startet oder endet. Er klappt nur weg (der Punkt sitzt dann in der oberen Ecke), wo keine Insel
  erscheinen kann und sonst nichts in ihm steht: mit ausgeschalteter Audio-Insel oder auf Seiten und Ansichten, die sie
  nie zeigen (die Ansichten Medien, Standby, Entwicklung und Discord, eine Start-Seite mit dem Medien-Widget). Jedes
  Gerät hat seine eigene Wahl in der Gerätezentrale unter **Anzeige** → **Audio-Insel**: **Wie am PC** folgt
  **Einstellungen → Darstellung → Audio-Insel** am PC, **An** und **Aus** gelten nur für dieses Gerät, egal was am PC
  eingestellt ist. Die Live-Vorschau zeigt die Änderung sofort. Für mehr Platz in der EmberDeck-App am Kabel die
  Audio-Insel dieses Geräts auf **Aus** stellen.
- Langes Drücken auf den Rand des Handy-Bildschirms (oder der Knopf **Dieses Gerät** für Tastatur und Screenreader)
  öffnet das **Geräte-Blatt**: Seite oder Ansicht wählen, sehen, was der PC diesem Gerät erlaubt (Rechte und
  Datenbereiche, nur lesend, mit dem Weg zum Ändern), Hilfe zum Wachhalten, **Gerät vergessen**. Alles Weitere richtest
  du am PC ein.

Was gespeichert und gesendet wird, steht in [Datenschutz](PRIVACY.de.md#handy-und-tablet-freiwilliger-lokaler-server).
Kurz: Die Servereinstellungen in `remote.json`, die Standardrechte in `remote-grants.json` und die Kopplungsdaten in
`remote-devices.bin` (Windows DPAPI) sind nie Teil von Profil, Export, Sicherung oder Bericht; Geräte-Layouts (ohne
Geheimnisse) gehören zum Profil und können exportiert werden. Nichts verlässt dein Heimnetz.

**Leite den Port nie im Router weiter.** EmberDeck öffnet selbst nie Ports am Router (kein UPnP), und die Anzeige ist
nur für dein Heimnetz gedacht.

**Sicherheitshinweise.** Die Verbindung ist einfaches HTTP: Wer deinen WLAN-Verkehr mitlesen kann, sieht, was das Handy
zeigt, und wer ihn auch verändern kann, kann im Rahmen der Rechte des Geräts handeln (siehe die Warnung oben). Der
Geräteschlüssel wird aus dem Kopplungsgeheimnis und öffentlichen Werten abgeleitet: Wer QR-Code bzw. Code sieht (auch
auf einem Foto des Bildschirms) **und** die Kopplung mitschneidet, kann den Schlüssel berechnen; beim manuellen Code ist
eine Offline-Suche mit 80 bit möglich (sehr aufwendig, aber nicht unmöglich). Koppele nur in einem Netz und zu einem
Zeitpunkt, denen du vertraust. Ein verlorenes Gerät entfernst du am PC (**Einstellungen → Handy & Tablet** oder **Gerät
entfernen** in der Gerätezentrale); es wird sofort getrennt. Mehr im [Bedrohungsmodell](security/THREAT_MODEL.md).

### Programme vom Handy starten

Mit **Programme und Shortcuts starten** – über WLAN ebenso wie per Kabel – starten die Shortcut-Kacheln, eigene
Widgets, die Spielebibliothek, eine ruhende Medienkarte (**Weiterhören** und die Musik-Apps des PCs) und die Karte
Steam-Freunde Dinge am PC:

- **Jede Art gespeicherter Shortcut-Kachel:** Programme (auch mit Argumenten oder anderem Startordner), Ordner,
  Webseiten, Tastenkürzel, Skripte, Aktionsketten, Windows-Einstellungen und importierte Einträge sowie die Blöcke
  eigener Widgets (jeder Block nach den Regeln seines eigenen Widgets). Das Handy sendet nur IDs; Ziel, Argumente,
  Startordner, Skript, Tasten und Schritte nimmt der PC aus seinem eigenen gespeicherten Profil.
- **Markierte Kacheln fragen am Gerät.** Eine Kachel mit **Vor dem Ausführen bestätigen** und jeder importierte Eintrag
  fragen zuerst am Gerät, mit denselben Angaben wie die Rückfrage des PCs (Programm, Argumente, Startordner, Adresse,
  Schritte einer Kette, Herkunft; versteckte und richtungsändernde Zeichen sichtbar), zum Beispiel **Aktion
  ausführen?**. Die Antwort gilt einmal und nur kurz. Andere Skripte, Tastenkürzel, Argumente und Ketten starten vom
  Gerät ohne Rückfrage am PC: Die Person steht am Gerät.
- **Bleibt am PC:** Netzwerkordner und ein markierter Eintrag, dessen Angaben eine Adresse von EmberDeck selbst oder
  eine `file:`-Adresse enthielten; eine solche Kachel sagt **Nur am PC möglich.**
- Nie bei gesperrtem Windows (**Der PC ist gesperrt.**). Der PC zeigt vor dem Start eine Mitteilung, was gestartet wird
  und von welchem Gerät.
- Auf dem Handy stehen die Kacheln einer halb breiten Karte in zwei Spalten; eine Kachel, deren Name nicht in ihre Zeile
  passt, zeigt nur ihr Symbol (der Name bleibt Tooltip und Name für Screenreader), und Kacheln, die nicht mehr passen,
  liegen auf weiteren Seiten mit Punkten darunter.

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
zuletzt gesehen, Rechte, entfernen), **Standardrechte für neue Geräte** (siehe
[Rechte und Datenschutz](#rechte-und-datenschutz)), die Firewall-Freigabe, **Per USB (Android)** (siehe [Android per
USB](#android-per-usb), mit **App automatisch aktualisieren**, sobald ein Handy am Kabel die App nehmen kann),
**Unsichtbar im Infobereich starten** und **Erweitert: Port und Netzwerkadapter**. Das Menü
des EmberDeck-Symbols neben der Uhr hat **Handy & Tablet** (mit Haken, wenn an), **Gerät koppeln…** und **Geräte &
Layouts…**. **Einrichtung erneut starten** umfasst die Wahl.

## Bildschirm wach halten

Ein Handy, das dunkel wird, ist kein Dashboard. Über WLAN kann eine Webseite den Bildschirm **nicht** wach halten (die
Wake-Lock-Funktion des Browsers braucht eine sichere Verbindung oder eine Loopback-Adresse wie `127.0.0.1`). EmberDeck tut nicht so, als ginge es;
nutze die Einstellungen des Handys. Der Einrichtungsschritt **Wach halten** und das Geräte-Blatt zeigen dieselben
Hinweise für das Gerät.

| Gerät | Was tun |
| --- | --- |
| **iPhone / iPad** | **Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie**. **Geführter Zugriff** (**Einstellungen → Bedienungshilfen → Geführter Zugriff**; in EmberDeck dreimal die Seitentaste drücken) hält nur EmberDeck im Vordergrund: Stelle in den Optionen des Geführten Zugriffs die automatische Sperre ebenfalls auf **Nie**, sonst geht der Bildschirm trotzdem aus. |
| **Android** | **Aktiv lassen** (beim Laden) in den Entwickleroptionen einschalten, oder den Bildschirm-Timeout in den Anzeigeeinstellungen auf den längsten Wert stellen. **App fixieren** (**Einstellungen → Sicherheit → App fixieren**; Namen je Hersteller verschieden) hält nur EmberDeck im Vordergrund, nicht den Bildschirm an. |

Per USB (Android) hält die Seite den Bildschirm von selbst wach, siehe [Android per USB](#android-per-usb). In der
[EmberDeck-App](#die-emberdeck-app-android) bleibt der Bildschirm per Kabel und über WLAN gleichermaßen an, solange sie
das Dashboard zeigt; ihre eigenen Bildschirme lassen ihn ausgehen (**PC nicht erreichbar** nach 3 Minuten).

## Kiosk-Betrieb

Für eine Dauer-Anzeige nutze die Sperre des Systems: **Geführter Zugriff** auf iPhone und iPad, **App fixieren** auf
Android. Sie verhindern versehentliches Herauswischen aus der Seite (den Bildschirm hältst du wie oben an). Auf dem
iPhone ist die Home-Bildschirm-App der Weg zu einer Seite ohne Leisten des Browsers, denn das iPhone hat keine
Vollbild-Funktion für Webseiten. Unter Android zeigt die EmberDeck-App das Dashboard im Vollbild; die Systemleisten
kommen mit einem Wischen vom Rand zurück.

## OLED und Akku

- Nachts kann das Handy abdunkeln (**Nacht abdunkeln**; standardmäßig aus, einschalten unter **Geräte & Layouts →
  Gerät → Standby**), und nach einer Zeit ohne Berührung kann es eine Uhr oder Schwarz
  zeigen (**Bildschirmschoner**); ein Tippen weckt es. Eine langsame Pixelverschiebung bewegt das Bild ein wenig. Das
  erledigt die Seite per CSS auf jedem Gerät; im Browser ändert sie die echte Helligkeit des Handys nicht (das bleibt
  deine Sache). In der EmberDeck-App senkt **Nacht abdunkeln** stattdessen die echte Helligkeit des Handys und gibt sie
  tagsüber dem System zurück. Der OLED-Schutz und die Monitorhelligkeit (DDC/CI) des PCs wirken nie auf ein Handy.
- Ein Handy, das den ganzen Tag an und am Ladegerät ist, altert den Akku. Viele Handys bieten in den Akku-Einstellungen
  eine **Ladegrenze** (zum Beispiel 80 %); nutze sie. Halte das Handy kühl und aus der direkten Sonne.
- Ein heller Bildschirm kann sich bei einem OLED-Handy einbrennen. Nutze das Abdunkeln, einen schwarzen
  Bildschirmschoner und eine niedrige Helligkeit.

### Der Uhr-Bildschirmschoner

Steht **Bildschirmschoner** auf **Uhr**, bietet die Gerätezentrale unter **Geräte & Layouts → Gerät → Standby** mehr
dafür:

- **Uhr des Bildschirmschoners**: **Nur Uhrzeit** (die schlichte, gedimmte Uhrzeit wie bisher, der Standard) oder eines
  der Uhrendesigns des Uhr-Widgets (Digital, Flip, Wortuhr, Retro-LED und weitere), als dieselben kleinen Vorschauen wie
  in dessen Einstellungen (jedes Design außer der Weltuhr). Die Uhr bleibt gedimmt auf Schwarz.
- **Unter der Uhr**, jeweils standardmäßig aus: **Datum**, **Wetter** (Temperatur und Himmel am Wetterstandort des PCs)
  und **Nächster Termin** (der nächste Termin aus den Kalendern in [Home Assistant](integrations.de.md#home-assistant),
  optional).
- **So sieht der Bildschirmschoner aus**: eine Vorschau in der Form des Gerätebildschirms, mit den Daten des PCs.

Eine Zeile zeigt nur, was das Gerät sehen darf: das Wetter braucht den Datenbereich **Wetter**, der nächste Termin
**Smart Home** und **Kalender** (**Datenbereiche**). Ohne sie bleibt die Zeile auf dem Gerät leer, und die
Gerätezentrale sagt, welcher Datenbereich aus ist. Eine Zeile bleibt auch leer, solange der PC nichts zu zeigen hat
(kein Wetterstandort, kein Termin in den nächsten sieben Tagen): Es wird nichts geraten. Das Gerät fragt den PC alle 15
Minuten nach dem Wetter und alle 5 Minuten nach den Terminen, und nur, solange der Bildschirmschoner zu sehen ist. Die
Termine beantwortet der PC ohne Kalender-Widget auf dem Dashboard des Geräts nur für ein Layout, dessen
Uhr-Bildschirmschoner **Nächster Termin** zeigt.

## Die EmberDeck-App (Android)

Die EmberDeck-App ist eine kleine Android-App von EmberDeck selbst. Sie zeigt dieselbe Handy-Seite wie der Browser,
aber im Vollbild und ohne die Leisten des Browsers, und sie ist der Weg, den der USB-Assistent unter Android zuerst
anbietet. Sie ist **freiwillig**: Der Browser funktioniert weiter, und iPhone und iPad nutzen die Seite weiter als
Home-Bildschirm-App (Apple bietet keinen vergleichbaren Weg); bis auf die eigenen Extras der App ist dort alles so
gebaut, dass es gleich funktioniert (vor einem Release in der Safari-Engine geprüft). Die App ist bisher nur im
Android-Emulator ausprobiert, noch nicht auf einem echten Handy, mit Google Play Protect oder mit Installationssperren
der Hersteller.

**Was die App anders macht:**

- **Vollbild**, die Systemleisten bleiben verborgen, bis du vom Rand wischst.
- **Die Zurück-Taste schließt zuerst, was offen ist:** ein Blatt (**+N**, Details eines Widgets), einen Dialog darüber,
  die Erklärung eines nicht freigegebenen Widgets, den ganzen Text einer KI-Anfrage, das Geräte-Blatt oder die
  geöffnete Audio-Insel, das oberste zuerst. Erst wenn nichts offen ist, sagt sie **Zum Beenden noch einmal drücken**;
  ein zweiter Druck binnen 2 Sekunden beendet die App. Eine Seite kann dich nicht in der App festhalten: Nach drei
  Drücken, die nur etwas geschlossen haben, ohne Berührung dazwischen, kommt Zurück direkt zu dieser Frage. Im Browser
  schließt Zurück zuerst ein offenes Blatt, danach gilt das Zurück des Browsers.
- **Der Bildschirm bleibt an**, per Kabel und über WLAN, solange die App das Dashboard zeigt; die Ausrichtung, die das
  Layout des Geräts vorgibt, hält die App selbst (kein Hinweis zum Drehen), und **Nacht abdunkeln** senkt die echte
  Helligkeit. Die eigenen Bildschirme der App geben die Helligkeit an das System zurück und lassen das Display ausgehen:
  **PC nicht erreichbar** hält es 3 Minuten an, danach gilt die normale Bildschirm-Zeitsperre des Handys (Handy antippen
  weckt es, die App verbindet sich neu), und der Einrichtungsbildschirm und **Android System WebView ist zu alt** halten
  es nie an.
- **Ein Gerät für Kabel und WLAN.** Die App bewahrt ihre Kopplung im eigenen Speicher auf, nicht je Seitenadresse. Am
  Kabel nutzt sie das Kabel; ohne Kabel die WLAN-Adresse des PCs, die EmberDeck ihr über das Kabel gegeben hat (nur eine
  private Adresse). In der Gerätezentrale ist sie ein Gerät mit einem Satz Rechte. Wieder eingestecktes Kabel schaltet
  ohne neue Kopplung zurück. Über WLAN ist die Verbindung unverschlüsselt, wie im Browser. Seit App 1.1 lernt sie
  außerdem die **Adresse für unterwegs** des [Fernzugriffs über ein privates VPN](remote-access.md#on-the-phone) selbst
  vom PC und versucht sie nach Kabel und WLAN, mit derselben Kopplung.
- **Eigene Bildschirme statt Fehlerseiten des Browsers:** **PC nicht erreichbar** mit dem Code `E-APP-UNREACHABLE`,
  **Jetzt erneut versuchen** und **WLAN-Adresse ändern**; sie versucht es von selbst alle 5 Sekunden erneut. Ohne
  bekannten PC zeigt die App **Mit dem PC verbinden** (ohne Code) mit dem Feld **WLAN-Adresse vom PC**. Eine dort
  eingetippte Adresse, die von der abweicht, die EmberDeck der App gegeben hat, ist für sie ein neuer PC: Die App
  koppelt sich mit dem kurzen Code neu.
- **Ohne Kopplung vertraut sie keinem Programm am Kabel.** Eine App ohne Kopplungsschlüssel nutzt das USB-Kabel nur für
  EmberDecks eigenes **Öffnen und koppeln** vom PC; sonst nutzt sie die WLAN-Adresse des PCs (dort mit dem kurzen Code
  koppeln), und ohne diese zeigt sie **Mit dem PC verbinden**: die App über EmberDeck am PC öffnen oder die WLAN-Adresse
  eintippen. Hat die App ihren Schlüssel, aber das Kabel noch nicht bewiesen, zeigt die Seite, dass sie verbindet
  (nicht den Kopplungsbildschirm), und fragt alle 5 Sekunden erneut.

**Installieren.** Verbinde das Handy wie unter [Android per USB](#android-per-usb) per USB-Kabel. Erreicht der Assistent
seinen Schritt **EmberDeck-App** mit einem Handy ohne App, installiert er sie von selbst, einmal je Handy (manche Handys
fragen vorher; am Handy bestätigen); scheitert das, nennt der Schritt den Code, und **App installieren** versucht es
erneut. **Öffnen und koppeln** startet sie dann mit einem Einmal-Geheimnis: Die App koppelt sich von selbst, und den
Vergleichscode bestätigst du wie immer am PC (**Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich
nach dem Vergleichscode: erst bestätigen, wenn er auf beiden Bildschirmen gleich ist.**). Der Kopplungsdialog zeigt
**EmberDeck-App (USB-Kabel)**. **Stattdessen im Browser öffnen** nimmt den Browser-Weg. Hat das Handy schon eine
EmberDeck-App mit anderer Signatur, bietet der Assistent nach einer Rückfrage **Entfernen und neu installieren** an; die
Kopplung auf dem Handy geht dabei verloren.

**Aktualisieren.** Die App wird **nur per USB-Kabel** installiert und aktualisiert – nie über das WLAN und nie von
selbst aus dem Internet. **App automatisch aktualisieren** (standardmäßig an, unter den Schritten des Assistenten)
spielt die neue Version auf, wenn das Handy am Kabel hängt und seine App älter ist als die mitgelieferte; ohne Kabel
ändert sich nichts. Ein gescheitertes Update einer Version wird je Handy einmal versucht; **App aktualisieren** oder
**App installieren** versucht es erneut. Solange dieser Schalter an ist, zeigt ein Handy mit älterer App einen Hinweis,
es per USB-Kabel zu verbinden (**Hinweis schließen** blendet ihn aus). Das automatische Update installiert nie eine
fehlende App; das tut nur der Schritt des Assistenten (siehe oben). Vor jeder Installation prüft EmberDeck die App-Datei
gegen eine in EmberDeck eingebaute Prüfsumme.

**Nach einer Kabel-Lücke.** War das Kabel ab oder hat etwas anderes als EmberDeck darauf geantwortet, kann sich die App
einmal neu starten, sobald das Kabel wieder geht (kurz schwarzer Bildschirm). Eine Kopplung, die beim Abziehen lief,
startest du am PC neu (**Öffnen und koppeln**); führt der PC das Gerät schon, obwohl das Handy keine Kopplung hat,
entferne den Rest unter **Geräte & Layouts → Gerät → Gerät entfernen**. Ein am PC entferntes Gerät zeigt am Kabel
`E-APP-CABLE-PROOF`; **Öffnen und koppeln** koppelt es neu. Hat die App das Kabel schon benutzt, startet sie sich vor
einem neuen **Öffnen und koppeln** ebenfalls einmal neu und leert ihren Zwischenspeicher: So kommt die Kopplungsseite frisch über das Kabel.

**Was die App am Handy darf.** Sie fragt nur nach dem Netzwerk und seinem Zustand (Android-Berechtigungen **Internet**
und Netzwerkstatus). Sie lädt nichts als die eigene Seite des PCs (am Kabel `http://127.0.0.1:<Port>`, nie über den
Namen `localhost`; im WLAN eine private Adresse; unterwegs die Adresse oder der `.ts.net`-Name des PCs in deinem
privaten VPN),
schaltet die Safe-Browsing-Abfragen und Nutzungsdaten der WebView ab, und nichts von ihr wird gesichert oder auf ein
anderes Handy übertragen. Der Kopplungsschlüssel liegt im eigenen Speicher der App, nie im Speicher der Seite. EmberDeck
öffnet sie über einen Eingang, den nur die adb-Shell starten kann; eine andere App am Handy kann ihr also keine Adresse
und keinen Kopplungscode unterschieben. Am Kabel gibt die App der Seite ihren Schlüssel erst, nachdem EmberDeck mit dem
Schlüssel dieses Geräts bewiesen hat, dass es wirklich der PC am anderen Ende ist. Einzelheiten im
[Bedrohungsmodell](security/THREAT_MODEL.md); was die App speichert, in
[Datenschutz](PRIVACY.de.md#handy-und-tablet-freiwilliger-lokaler-server).

### Die Codes der App

**Es klappt nicht?** hat unter **Was siehst du am Handy?** den Punkt **Die EmberDeck-App (Android)**, mit dem Code, den
die App zeigt. Die Codes und wo sie erscheinen (der eigene Bildschirm der App oder der PC: USB-Assistent und **Es
klappt nicht?**):

| Code | Angezeigt | Bedeutung | Was tun |
| --- | --- | --- | --- |
| `E-APP-MISSING` | PC | Diese EmberDeck-Installation enthält die App nicht, oder ihre Datei ist beschädigt. | EmberDeck neu installieren, oder das Handy vorerst im Browser verbinden. |
| `E-APP-INSTALL-RESTRICTED` | PC | Das Handy erlaubt keine Installation per USB. | Xiaomi, Redmi und Poco: Entwickleroptionen → **Über USB installieren** einschalten. Samsung: **Auto Blocker** ausschalten (Einstellungen → Sicherheit und Datenschutz). Dann erneut installieren. |
| `E-APP-INSTALL-VERIFY` | PC | Google Play Protect hat die Installation abgelehnt. | Am Handy **Trotzdem installieren** wählen, oder in den Entwickleroptionen **Über USB installierte Apps überprüfen** ausschalten. Dann erneut installieren. |
| `E-APP-INSTALL-SIGNATURE` | PC | Eine andere EmberDeck-App mit anderer Signatur ist installiert. | Entfernen (**Entfernen und neu installieren**); die Kopplung auf dem Handy geht verloren. |
| `E-APP-INSTALL-ANDROID` | PC | Das Android des Handys ist älter als 10. | Dieses Handy im Browser verbinden. |
| `E-APP-INSTALL-STORAGE` | PC | Auf dem Handy ist zu wenig Speicher frei. | Speicher freigeben, dann erneut installieren. |
| `E-APP-INSTALL-TIMEOUT` | PC | Am Handy kam binnen 2 Minuten keine Bestätigung. | Display einschalten, die Abfrage am Handy bestätigen und erneut installieren. |
| `E-APP-INSTALL-FAILED` | PC | Android hat die App nicht installiert und keinen genaueren Grund genannt. Ein Handy mit einer neueren App als dieses EmberDeck behält sie: Der Schritt sagt dann **Sie ist neuer als die mitgelieferte.** | Kabel prüfen und erneut versuchen, sonst im Browser verbinden. |
| `E-APP-UNREACHABLE` | App-Bildschirm, PC | Die App bekam weder über das Kabel noch über das WLAN eine Antwort. | Läuft EmberDeck? Kabel und USB-Weiterleitung prüfen, und ob Handy und PC im selben WLAN sind. |
| `E-APP-CABLE-PROOF` | App-Bildschirm, PC | Am USB-Kabel hat etwas geantwortet, das sich nicht als EmberDeck auf diesem PC ausweisen konnte (oder der PC kennt dieses Gerät nicht mehr). | Kabel neu verbinden, oder die App über EmberDeck mit **Öffnen und koppeln** öffnen. |
| `E-APP-HTTP` | App-Bildschirm, PC | EmberDeck auf dem PC hat die Seite für dieses Handy abgelehnt (mit dem HTTP-Status). | Siehe [Fehlercodes](#fehlercodes) und **Es klappt nicht?** am PC. |
| `E-APP-WEBVIEW-OLD` | App-Bildschirm, PC | Das Android System WebView des Handys ist älter als 122. | Im Play Store **Android System WebView** (und Chrome) aktualisieren (**Play Store öffnen**), dann die App neu öffnen. |
| `E-APP-RENDERER` | PC | Die Anzeige der App ist abgestürzt; die App hat sie von selbst neu gestartet (ohne eigenen Bildschirm). | Die App schließen und neu öffnen; kommt es wieder vor, das Android System WebView aktualisieren. |

**Es klappt nicht?** am PC kennt jeden Code dieser Tabelle mit seinen Schritten: einen am Handy abgelesenen Code unter
**Fehlermeldung mit Code** wählen; die Installationscodes nennt der PC selbst. Ohne PC-Adresse zeigt die App
**Mit dem PC verbinden** (ohne Code).

## Android per USB

**Einstellungen → Handy & Tablet → Per USB (Android)** verbindet ein Android-Handy oder -Tablet über ein USB-Kabel statt
über das WLAN. Wie die ganze Handy- und Tablet-Anzeige ist das **freiwillig und standardmäßig aus**.

Mit dem Kabel öffnet EmberDeck einen privaten Weg vom Handy zum PC (`adb reverse`, nur am Handy selbst erreichbar).
Das Handy öffnet dann `http://127.0.0.1:47823`, was der Browser als sicheren Kontext behandelt: Die Seite hält den
Bildschirm von selbst wach, die Verbindung nutzt dein WLAN gar nicht, und Programme lassen sich per Kachel starten,
sobald du das für das Gerät erlaubst. Browser und freiwillige EmberDeck-App nutzen dieselbe Adresse. **Das gilt nur für
Android: Ein iPhone lässt sich nicht per Kabel anbinden, nur per WLAN.**

**Schon früher im Browser per USB gekoppelt?** Der Browser-Weg nutzte bisher `http://localhost:47823`; jetzt öffnet er
`http://127.0.0.1:47823`, und die alte Adresse lädt EmberDeck nicht mehr. Für den Browser ist das eine neue Seite, das
Handy koppelt sich also einmal neu: unten **Seite am Handy öffnen und koppeln** wählen (oder die neue Adresse eintippen)
und danach das alte Gerät unter **Geräte & Layouts → Gerät → Gerät entfernen** löschen: Sein Schlüssel bleibt im
Browser unter der alten Adresse, die nicht mehr EmberDeck gehört, und eine andere App auf dem Handy könnte ihn dort
lesen. Eine alte Verknüpfung auf `localhost` funktioniert nicht mehr; die neue Seite auf den Startbildschirm legen. Die EmberDeck-App betrifft das
nicht.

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
4. **EmberDeck-App**: Bei einem Handy, auf das dieses EmberDeck seine App installieren kann, kommt dieser Schritt
   zuerst: Er installiert eine fehlende App von selbst, einmal je Handy (**App installieren** versucht es erneut), und
   **Öffnen und koppeln** startet sie, siehe [Die EmberDeck-App](#die-emberdeck-app-android).
   **Stattdessen im Browser öffnen** wechselt zum Browser-Schritt unten, **Stattdessen die EmberDeck-App verwenden**
   zurück.

   **Seite am Handy öffnen und koppeln** (der Browser-Weg): EmberDeck leitet `127.0.0.1` des Handys an den PC weiter und
   öffnet `http://127.0.0.1:47823` selbst im Browser des Handys, mit einem Einmal-Code zum Koppeln (2 Minuten gültig,
   einmal, nur über das Kabel). Das Handy koppelt ohne Eintippen; den Vergleichscode bestätigst du wie immer am PC. Der
   Schritt sagt, was wirklich passiert ist:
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

   Adresse von Hand: am Handy `http://127.0.0.1:47823` öffnen und **auf dieser Seite mit dem kurzen Code koppeln, nicht
   per QR** (ein QR-Code der WLAN-Adresse würde die WLAN-Seite koppeln). **Gerät koppeln** geht auch,
   wenn nur das Kabel bereit ist. **Es klappt nicht? Hilfe für das USB-Kabel** unter der Checkliste öffnet
   [Es klappt nicht?](#es-klappt-nicht) für das Kabel.
5. **Fertig**: Das Gerät ist per USB verbunden. Im Browser die Seite am Handy auf den Startbildschirm legen
   (Chrome-Menü → **Zum Startbildschirm hinzufügen**); die App braucht keine Verknüpfung. Der Schalter **Programme und
   Shortcuts starten** lässt sich gleich dort ändern.

Im Browser ist die Seite auf `127.0.0.1` für das Handy eine neue Adresse: Es koppelt sich noch einmal und erscheint in
der Gerätezentrale als eigenes Gerät; die EmberDeck-App ist ein Gerät für Kabel und WLAN. Unter den Schritten erscheint
**App automatisch aktualisieren**, sobald ein Handy am Kabel die App nehmen kann. Der Abschnitt listet außerdem jedes
Gerät, das `adb` sieht – **verbunden**, **Am Handy erlauben**, **offline**, **Nur per USB-Kabel.** (ein über das Netz
gekoppeltes Gerät) – und ob die Weiterleitung aktiv ist. **Erweitert: eigenes adb verwenden** enthält **adb-Ordner
wählen** für ein eigenes `adb`; seine Dateien werden per Prüfsumme geprüft, und ändern sie sich, sagt EmberDeck das und
startet nichts, bis du den Ordner erneut wählst. Trifft EmberDecks eigene Kopie auf einen neueren `adb`-Server eines
anderen Werkzeugs, lädt **Werkzeug aktualisieren** die aktuelle Version auf demselben Weg.

Für ein verbundenes Gerät zeigt die Gerätezentrale **per USB** oder **WLAN (unverschlüsselt)**, bei der EmberDeck-App
mit **(App)**. Programme starten geht über WLAN ebenso wie per Kabel, siehe
[Programme vom Handy starten](#programme-vom-handy-starten).

Bitte beachten:

- **Schalte USB-Debugging nach dem Gebrauch wieder ab** (und lass es nicht an einem Handy, das du verlieren könntest).
  Mit eingeschaltetem USB-Debugging könnte eine Person am PC das Handy über das Kabel steuern.
- Banking- und andere Apps verweigern manchmal den Dienst oder warnen, solange Entwickleroptionen oder USB-Debugging an
  sind.
- **„Wireless Debugging“ wird nicht unterstützt.** Für drahtloses Debugging gekoppelte (oder mit `adb connect`
  verbundene) Geräte stehen als **Nur per USB-Kabel.** in der Liste und bekommen nie die Weiterleitung, also nie eine
  sichere Verbindung. Ein Android-Emulator auf demselben PC zählt wie das Kabel.
- **Die Weiterleitung ist nur am Handy selbst erreichbar.** EmberDeck setzt seine `adb reverse`-Regel für `127.0.0.1`
  des Handys; solange das Kabel steckt, erreichen andere Geräte im WLAN des Handys den PC darüber nicht. Kann das
  Android-Werkzeug eines Handys das nicht, nimmt EmberDeck die gewöhnliche Weiterleitung (auf allen Adressen des Handys)
  und **Es klappt nicht?** sagt es: **USB-Weiterleitung auch im WLAN des Handys erreichbar**. Gekoppelte Geräte bleiben
  durch ihren Schlüssel geschützt, aber jemand in diesem WLAN könnte Kopplungsversuche und die Kabelprüfung der App
  bremsen; dann das WLAN des Handys ausschalten, solange es am Kabel hängt, oder sein Android aktualisieren.
- **Browser-Weg:** Solange keine Weiterleitung steht (Kabel ab, USB-Modus aus), könnte eine andere App auf dem Handy
  unter `http://127.0.0.1:47823` eine eigene Seite ausliefern, den dort im Browser gespeicherten Geräteschlüssel lesen
  und sich später über das Kabel als dieses Gerät anmelden. Sie kann dann, was das Gerät darf – mit allen Rechten also
  auch Shortcuts und Skripte starten, PC-Aktionen, PC-Steuerung, Discord und KI-Freigaben, immer mit Mitteilung am PC
  und nur bei entsperrtem PC. Schränke die Rechte eines Browser-Geräts am Kabel ein, und entferne ein Gerät, dem du
  nicht mehr traust, am PC. Die **EmberDeck-App** hat diese Lücke nicht: Sie gibt ihren Schlüssel einer Seite am Kabel
  erst, nachdem EmberDeck sich mit dem Schlüssel dieses Geräts ausgewiesen hat. Einzelheiten im
  [Bedrohungsmodell](security/THREAT_MODEL.md).
- Öffnet EmberDeck die Seite am Handy im Browser, könnte dort eine App, die Weblinks annimmt, den Link mit dem
  Einmal-Code statt des Browsers bekommen und sich an seiner Stelle koppeln; sie zeigte sogar den richtigen
  Vergleichscode, der PC kann sie also nicht unterscheiden. Bestätige am PC nur, wenn das Handy EmberDecks Seite im
  Browser zeigt, und entferne ein Gerät, das du nicht kennst.
- Die Deinstallation von EmberDeck entfernt auch den ganzen Ordner `tools` im Datenordner (die geladenen Werkzeuge,
  auch einen abgebrochenen Download).
- Der Kabel-Weg (Weiterleitung, Öffnen der Seite, Koppeln, Dashboard) ist in einem Android-Emulator mit Chrome 124
  ausprobiert, die EmberDeck-App (Installieren, Öffnen, Koppeln, Kabel und WLAN) in einem Android-Emulator; ein echtes
  Android-Handy, Samsung Internet und Googles echter Download noch nicht. Der Download ist mit
  automatischen Tests und einem nachgestellten Download-Server geprüft.

## Es klappt nicht?

**Es klappt nicht?** ist die Hilfe am PC für ein Handy oder Tablet, das sich nicht verbindet. Du findest sie unter
**Einstellungen → Handy & Tablet**, unter dem USB-Assistenten (**Es klappt nicht? Hilfe für das USB-Kabel**), im
Kopplungsdialog, in der Gerätezentrale und in Einrichtungsschritten, die nicht weiterkommen. Hat ein Handy zuletzt einen
Startfehler gemeldet, sagt die Gerätezentrale **Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es
liegt.**

1. **Wie ist das Gerät verbunden?**: **WLAN**, **USB-Kabel (Android)** oder **Unterwegs (VPN)** (siehe
   [Fernzugriff](remote-access.md#state-and-checks)), dazu welches Gerät. iPhone und iPad verbinden sich per WLAN oder
   unterwegs per VPN.
2. **Was siehst du am Handy?**: **Zugriff verweigert**, **Schwarzer oder leerer Bildschirm**, **Seite lädt nicht /
   Zeitüberschreitung**, **Fehlermeldung mit Code** (den Code dann unter **Code am Handy** wählen), **Die
   EmberDeck-App (Android)** (nur Android; dann den Code der App wählen, siehe [Die Codes der App](#die-codes-der-app)),
   **Kopplung läuft ab oder wird abgelehnt**, **Handy wird am PC nicht erkannt (Kabel)** oder **PC antwortet nicht**.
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
   | **EmberDeck-App auf dem Handy**, **Letzte App-Installation**, **Start der App** | Die EmberDeck-App am Kabel: installiert und aktuell, der Code einer gescheiterten Installation und die Codes, die die App selbst gemeldet hat. |
   | **Tailscale-Adapter**, **Netzwerkprofil des VPN-Adapters**, **Firewall-Freigabe für VPN**, **Server im VPN**, **Server antwortet über VPN** | Nur für **Unterwegs (VPN)**: der [Fernzugriff](remote-access.md#state-and-checks) – Tailscales Adapter und seine Adresse, sein Profil, die VPN-Regel, der Listener und eine Anfrage an EmberDecks eigene VPN-Adresse. |
   | **Anfrage vom Handy** | Ob überhaupt eine Anfrage eines Handys am PC ankam, die Seite ausgeliefert wurde oder der Server sie abgewiesen hat (mit Grundcode). |
   | **Start der Handy-Seite** | Startfehler, die Handys gemeldet haben (nur Codes, siehe [Fehlercodes](#fehlercodes)). |

4. Das Ergebnis ist eine geordnete Liste von Schritten. Wo EmberDeck einen Schritt selbst erledigen kann, hat er einen
   Knopf: **Firewall freigeben**, **Netzwerk in Windows öffnen**, **Netzwerkadapter wählen**, **USB-Assistent
   öffnen**, **Kopplung neu starten**, **Adresse zum Abtippen anzeigen**, **Erneut am Handy öffnen**,
   **Unterwegs-Einstellungen öffnen**, **Firewall für VPN freigeben** oder **Erneut prüfen**. Was der PC nicht sehen kann, etwa ein Gäste-WLAN oder eine Isolation im Router, ist mit **Bitte
   prüfen** markiert. Die Hilfe schaltet das USB-Kabel nie selbst ein: Ist es aus, führt sein Schritt zum
   USB-Assistenten, wo der Schalter **USB-Verbindung erlauben** sagt, was EmberDeck dann von Google lädt.
5. Hilft nichts davon: **Problem melden** erstellt einen Bericht ohne persönliche Daten
   ([so funktioniert es](troubleshooting.md#reporting-a-problem)). Er enthält die Prüfungen, die Abweisungen des Servers
   und die Startmeldungen der Handys als feste Codes und für die EmberDeck-App ihren Zustand, die Versionen von App und
   WebView und ihre Codes.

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
| Ein VPN ist an | Zu Hause: Ein VPN, das allen Verkehr woandershin leitet, kann verhindern, dass das Handy die WLAN-Adresse des PCs erreicht. Erlaube darin den Zugriff auf das lokale Netz oder schalte es an PC und Handy aus. Der Heimnetz-Weg nutzt nie die Adresse eines VPN-Adapters. Mit Tailscale auf beiden geht stattdessen der freiwillige [Fernzugriff](remote-access.md), zu Hause und unterwegs. |
| Gast-WLAN, „AP-Isolation“ | Gast-Netze und Router mit Client-Isolation hindern Geräte daran, miteinander zu sprechen. Setze beide in das Hauptnetz oder schalte die Isolation aus. |
| Mesh-WLAN mit mehreren Subnetzen | Bekommen Handy und PC Adressen aus verschiedenen Bereichen, reichen Firewall-Regel (nur lokales Subnetz) und Server nicht hinüber. Verbinde beide mit demselben Router bzw. Knoten, oder nutze USB bei Android. |
| Mobile Daten | Das Handy muss das WLAN deines Heimnetzes nutzen; der PC ist aus dem Internet absichtlich nicht erreichbar. Unterwegs erreicht der freiwillige [Fernzugriff über ein privates VPN](remote-access.md) den PC, ohne ihn ins Internet zu öffnen. |
| **Adresse geändert** | Der Server hört an einer Adresse. Bekommt der PC eine neue, startet der Server von selbst an der neuen Adresse, aber gekoppelte Handys suchen noch die alte: **Koppele sie neu** (oder scanne den neuen QR-Code; auf dem iPhone in der Home-Bildschirm-App mit dem Code). Gerätezentrale und Einstellungen sagen das bis zur nächsten Kopplung. Eine feste Adresse für den PC im Router vermeidet das. |
| **Kein WLAN oder LAN gefunden** | EmberDeck nutzt nur private Adressen echter Netzwerkadapter, nie virtueller (Hyper-V, WSL, Docker, VPN). Teilt der PC seine Netzwerkkarte über einen externen Hyper-V-Switch, liegt seine Adresse auf einem virtuellen Adapter, und EmberDeck findet keine; das ist eine bekannte Grenze. |
| Das iPhone koppelt nicht | Nutze die Home-Bildschirm-App und den kurzen Code, nicht den Link aus dem Browser. Siehe [Gerät koppeln](#gerät-koppeln). |
| Das Handy wird dunkel | Siehe [Bildschirm wach halten](#bildschirm-wach-halten). |
| Der Port ist belegt oder reserviert | Ein anderes Programm nutzt `47823`, oder Windows hat ihn reserviert. EmberDeck nennt das und weicht nicht von selbst auf einen anderen Port aus; ändere den Port unter **Erweitert: Port und Netzwerkadapter** in **Einstellungen → Handy & Tablet**, gib die Firewall-Regel danach erneut frei (**Freigeben**: die Regel gilt für einen Port) und koppele die Geräte neu. |
| USB: **Am Handy erlauben** | Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll. Bestätige dort (**Immer zulassen**). Erscheint gar nichts: ein Datenkabel nutzen und prüfen, ob USB-Debugging an ist. |
| USB: schon ein `adb` in anderer Version | Ein anderes Werkzeug (zum Beispiel Android Studio) betreibt einen eigenen `adb`-Server. Schließe es oder wähle mit **adb-Ordner wählen** dessen `adb`-Ordner; bei EmberDecks eigener Kopie lädt **Werkzeug aktualisieren** die aktuelle. |
| USB: Handy wird nicht erkannt | Datenkabel nutzen, prüfen, ob USB-Debugging an ist, einen anderen USB-Anschluss versuchen. Manche Hersteller brauchen ihren USB-Treiber (der Assistent verlinkt die Treiberseiten nach 20 Sekunden). |
| Die EmberDeck-App zeigt **PC nicht erreichbar** | Weder Kabel noch WLAN noch die Adresse für unterwegs antworten. Läuft EmberDeck am PC? Am Kabel: **Per USB (Android)** an und die Weiterleitung aktiv; im WLAN: dasselbe Netz; unterwegs: Tailscale am Handy verbunden und **Auch unterwegs erreichbar** ([Fernzugriff](remote-access.md)) am PC an. Die App versucht es alle 5 Sekunden erneut. Siehe [Die Codes der App](#die-codes-der-app). |
| Die EmberDeck-App wird kurz schwarz | War das Kabel ab oder hat etwas anderes darauf geantwortet, startet die App einmal neu, bevor sie das Kabel wieder nutzt. Eine Kopplung, die dabei lief, mit **Öffnen und koppeln** neu starten. |
| Das Display geht aus, während die App **PC nicht erreichbar** zeigt | Gewollt: Die eigenen Bildschirme der App halten das Display höchstens 3 Minuten an, danach gilt die Zeitsperre des Handys. Handy antippen weckt es; die App verbindet sich von selbst neu. |
| Zurück schließt ein Blatt statt der App | Gewollt: Zurück schließt zuerst, was über der Seite offen ist. Ist nichts offen, sagt es **Zum Beenden noch einmal drücken**. |
| Die EmberDeck-App lässt sich nicht installieren | Der Assistent nennt den Code (`E-APP-INSTALL-…`) und was zu tun ist, siehe [Die Codes der App](#die-codes-der-app); **Stattdessen im Browser öffnen** geht immer. |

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

- Bisher nur eine Vorabversion auf einem iPhone ausprobiert und der Android-Weg (Kabel und WLAN) und die EmberDeck-App
  in einem Android-Emulator. Noch nicht ausprobiert: ein echtes Android-Gerät (auch mit der App), Samsung Internet,
  iPads, andere Router (Client-Isolation, Mesh), VPNs oder der [Fernzugriff](remote-access.md) mit einem echten Handy. Im Emulator war der WLAN-Weg über einen Proxy nachgestellt;
  der echte Heimnetz-Listener und die Firewall waren dabei nicht Teil der Prüfung. Der Rest ist mit automatischen Tests
  und einem Test-Client geprüft. Rückmeldungen von echten Handys und Tablets sind willkommen.
- **Es klappt nicht?** sieht nicht alles: Gäste-WLAN oder Isolation im Router, die Regeln der Firewall eines anderen
  Sicherheitsprogramms und von einer Firma gesetzte Firewall-Regeln (Gruppenrichtlinie) erkennt es nicht; die Hilfe
  markiert sie mit **Bitte prüfen**. Ob der PC in mehreren Netzen hängt, ist eine Schätzung aus den ersten drei Teilen
  der Adressen. Erreicht das Handy den PC gar nicht, zeigt es nur die eigene Seite des Browsers.
- Die Seite startet ab etwa Chrome 98 bzw. Samsung Internet 18; darunter sagt sie, dass der Browser zu alt ist. Ihre
  Farben stimmen erst ab Chromium 119 (etwa Samsung Internet 25), und die unterstützte Mindestversion bleibt Chrome
  122.
- Die WLAN-Verbindung ist **unverschlüsselt** (HTTP). HTTPS gibt es nicht. Neue Geräte dürfen standardmäßig alles;
  mit Rechten, die am PC wirken, kann jemand, der deinen WLAN-Verkehr mitlesen **und** verändern kann, mit dem
  Schlüssel dieses Geräts Tastenkürzel, Skripte, PC-Aktionen, PC-Steuerung, Discord-Aktionen und KI-Freigaben
  auslösen. Über das USB-Kabel gilt das nicht; die EmberDeck-App nutzt ohne Kabel das WLAN wie ein Browser.
- Im Browser: kein automatisches Wachhalten über WLAN (kein Wake Lock), kein Service Worker, keine echte
  Android-Installation der Seite, keine Zwischenablage. Die EmberDeck-App hält den Bildschirm an.
- **Die EmberDeck-App** wird nur per USB-Kabel installiert und aktualisiert (nie über das WLAN), kennt jeweils einen
  PC, startet nicht von selbst beim Einschalten des Handys und braucht Android 10 und Android System WebView 122. Ihre
  Zurück-Taste ist mit automatischen Tests geprüft, noch nicht im Emulator oder auf einem echten Handy.
- **Die direkte Bedienung** ist mit automatischen Tests geprüft (ihr gemeinsamer Gesten-Teil auch mit nachgestellter
  Berührung in der Safari-Engine, WebKit, und in Edge am PC), noch nicht mit dem Finger auf einem echten iPhone, iPad
  oder Android-Gerät. Die Kartengrößen, bei denen ein Widget zwischen seinen Knöpfen und der direkten Bedienung
  wechselt, sind erste Werte; noch nicht alle sind auf dem Prüfstand für die Handy-Passform gemessen.
- Abhaken in einer Checkliste und Notizen bearbeiten gehen nur am PC: Ein Gerät ändert nie das Profil, daher sind
  Listen und Notizen dort nur lesend (**Abhaken geht nur am PC.**). Der Verlauf in den Blättern von Hardware und
  Netzwerk umfasst nur die Zeit, in der die Karte zu sehen war.
- Keine Vollbild-Funktion auf dem iPhone; die Bildschirmausrichtung lässt sich unter iOS nicht sperren (nutze die
  Rotationssperre des Systems).
- Ein iPhone lässt sich nur per WLAN anbinden, nicht per Kabel.
- Ein Gerät mit **Programme und Shortcuts starten** startet Skripte, Tastenkürzel und Aktionsketten ohne die Rückfrage
  des PCs (markierte und importierte Kacheln fragen am Gerät). Netzwerkordner starten nie vom Gerät. Beschriftungen,
  Werte und Datenquellen eines eigenen Widgets (nie seine Ziele) erreichen auch ein Gerät ohne dieses Recht, das das
  Widget dann nur als Platzhalter zeigt.
- Fenster zwischen Monitoren verschieben, Rückfragen der KI-Agenten, Dateiänderungen und andere Werkzeuge in
  KI-Anfragen sowie „für diese Sitzung erlauben“ bleiben am PC; Discord tritt nur Sprachkanälen bei, die am PC als
  Favorit gemerkt sind.
- **Nicht stören** vom Handy braucht die laufende Oberfläche von EmberDeck am PC, und ein vom Handy gestarteter
  Küchentimer entscheidet **Nicht stören** nach dem zuletzt gespeicherten Profil. Ein laufender Küchentimer übersteht
  einen Neustart von EmberDeck erst, wenn die Oberfläche des Panels wieder geladen ist; ein am Handy gestarteter Timer
  läuft und klingelt, solange EmberDeck läuft.
- Home Assistant vom Handy: nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer; Skripte
  und Szenen nur mit deiner Freigabe; Thermostate nur zum Ansehen; keine Schlösser, Alarmanlagen oder Kameras.
- Videos und Web-Wallpaper werden auf dem Handy nicht gezeigt.
- Eine Windows-Firewall-Regel, die den Port sperrt, ändert den Status in den Einstellungen nicht (nur **Es klappt
  nicht?** findet sie), und eine über einen externen Hyper-V-Switch geteilte Netzwerkkarte liefert EmberDeck keine
  nutzbare Adresse.
- Ein gekoppeltes Gerät zeigt die Vorschau der Gerätezentrale immer in einem neutralen Rahmen (EmberDeck kennt seine
  Plattform nicht); nur die Einrichtung nutzt die unter **Welches Gerät?** gewählte Art.
- Braucht iOS bzw. iPadOS 17 (empfohlen 18.4) oder Chrome 122 unter Android 10.
- `adb` wird nicht mitgeliefert (EmberDeck findet deins oder lädt Googles auf deinen Klick); „Wireless Debugging“ wird
  nicht unterstützt. USB ist in einem Android-Emulator ausprobiert, noch nicht mit einem echten Android-Handy.
- Bis zu 16 Verbindungen zugleich und bis zu 8 Geräte-Layouts. Im Browser kann ein Handy mit mehreren PCs gekoppelt sein
  (getrennt gespeichert je Adresse); die EmberDeck-App kennt einen PC.
- Der Kopplungsdialog am PC scrollt auf kleinen oder stark skalierten Bildschirmen (seine Knöpfe bleiben sichtbar).

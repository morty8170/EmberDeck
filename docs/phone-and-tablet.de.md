# Handy und Tablet als Anzeige

[English](phone-and-tablet.md) · Deutsch

EmberDeck kann sein Dashboard auf einem iPhone, iPad oder Android-Handy bzw. -Tablet zeigen, statt oder neben einem
zweiten Monitor. Das ist **freiwillig und standardmäßig aus**. EmberDeck läuft weiter auf deinem Windows-PC; das Handy
zeigt das Dashboard über dein Heimnetz oder ein USB-Kabel an und bedient es mit den Rechten, die du anlässt, wie das
Panel. Eingerichtet wird alles am PC. Unter Android läuft die **EmberDeck-App**, die EmberDeck einmal per USB-Kabel
installiert und die danach über dein WLAN läuft; iPhone und iPad nutzen die Seite als Home-Bildschirm-App. Unterwegs
nutzen die gekoppelten Geräte auf Wunsch den [Fernzugriff über ein privates VPN](remote-access.md) (Tailscale,
**Einstellungen → Handy & Tablet → Unterwegs**, Anleitung auf Englisch), mit derselben Kopplung.

> [!IMPORTANT]
> Die Verbindung über WLAN ist **unverschlüsselt** (einfaches HTTP im Heimnetz). Sie ist für ein Netz gedacht, dem du
> vertraust. Neue Geräte dürfen standardmäßig **alles** (du kannst weniger erlauben), und mit Rechten, die am PC wirken,
> könnte jemand sie auslösen, der deinen WLAN-Verkehr mitlesen **und** verändern kann. Lies [Rechte und
> Datenschutz](#rechte-und-datenschutz) und [Grenzen](#grenzen), bevor du sie nutzt. Bisher ist eine Vorabversion auf
> einem iPhone ausprobiert und der Android-Weg (die EmberDeck-App) in einem Android-Emulator; ein echtes Android-Gerät
> ist noch nicht ausprobiert, alles andere ist nur mit automatischen Tests geprüft.

<p align="center"><img src="media/phone-portrait.webp" width="34%" alt="Das EmberDeck-Dashboard auf einem Handy im Hochformat in einem allgemein gezeichneten Handy-Rahmen ohne Marke: Uhr, Wetter, die bis zur Lautstärke gefüllte Kachel, Audiogerät, Systemwerte, Mikro stumm und Shortcut-Kacheln, aus erfundenen Demodaten (englische Oberfläche)"></p>

- [So funktioniert es](#so-funktioniert-es)
- [Voraussetzungen](#voraussetzungen)
- [Einrichtung](#einrichtung)
- [Gerät koppeln](#gerät-koppeln)
- [Gerät gestalten und einstellen](#gerät-gestalten-und-einstellen)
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
einstuft. Du koppelst das Handy einmal (Android in der EmberDeck-App, iPhone und iPad auf der Seite), und danach zeigt
es dein Dashboard und verbindet sich von selbst neu.

- Kopplungseintrag, Rechte, Datenbereiche und Layouts je Gerät werden **am PC** gespeichert; das Handy behält nur
  seinen eigenen Geräteschlüssel (im Speicher dieser Seite in seinem Browser oder im eigenen Speicher der
  EmberDeck-App).
- Das Handy zeigt eine Kopie der Daten, die der PC ohnehin liest. EmberDeck liest keine Kontakte, Fotos oder Dateien vom
  Handy.
- Die Hardware-Karte zeigt Prozessor, Grafikkarte und Arbeitsspeicher des PCs mit Modell, den belegten RAM und, wo Platz
  ist, den belegten Grafikspeicher (VRAM). Ein Tipp
  auf einen dieser Teile öffnet die Hardware-Details in einem Blatt: die letzte Stunde, wie der PC sie mitschreibt, die
  Top-Programme (nur mit dem Datenbereich **Fenster**, sonst sagt das Blatt, wo das freigegeben wird) und in der
  Netzwerk-Ansicht den Speedtest. Der Speedtest misst immer die Leitung des PCs, wie das Blatt sagt (**Gemessen wird die
  Leitung des PCs, nicht die dieses Geräts.**); Starten und Abbrechen braucht **Bedienen**. Laufwerksnamen, der
  WLAN-Name und die Namen von Akku-Geräten bleiben am PC; die Akku-Karte nennt sie nach ihrer Art, etwa **Maus** oder
  **Headset**.
- **Jedes Widget passt in seine Karte.** Auf Handy und Tablet ist nichts abgeschnitten, und nichts scrollt innerhalb
  einer Karte. Sie zeigt so viele ganze Einträge oder gleich große Kacheln, wie hineinpassen; eine größere zeigt mehr
  davon oder zeigt sie größer, und **+N** führt zum Rest. Eine flache Karte lässt ihre Titelzeile weg, und was trotzdem
  nicht passt, wird etwas kompakter. Die Discord-Karte im Sprachkanal zeigt eine Kopfzeile und so viele Personen, wie
  passen, mit **+N** für den Rest; ein Platzhalter zeigt so viel, wie passt, und ein Antippen zeigt den ganzen Text.
  Jedes Widget hat auf Handy und Tablet eine kleinste Größe, im Hoch- und Querformat dieselbe. Eine Seite vom PC bleibt
  auf dem Gerät eine Seite, solange ihre Karten so hineinpassen; der Rest kommt auf eine weitere Seite, ein Handy kann
  also mehr Seiten haben als der PC.
- **Auf dem Handy ist der Inhalt der Knopf.** Du tippst auf den eigenen Avatar, das Cover oder die Lampe selbst statt
  auf eine Knopfreihe, und **+N** öffnet, was nicht passt, in einem Blatt. Tablets zeigen die Knöpfe wie am PC. Siehe
  [Direkte Bedienung](#direkte-bedienung).
- Ist der PC aus oder schläft, sagt das Handy es ruhig (zum Beispiel **PC schläft oder ist aus · zuletzt verbunden
  22:14**) und versucht es weiter; ist der PC zurück, geht es ohne Zutun weiter. **Erneut versuchen** versucht es
  sofort. Das Symbol auf iPhone und iPad soll EmberDeck auch öffnen, solange der PC aus ist: Hast du EmberDeck zu Hause
  einmal vom Home-Bildschirm geöffnet, darf iOS die Seite behalten. (Es darf sie auch jederzeit löschen; dann steht dort
  seine eigene Fehlerseite, bis der PC zurück ist.)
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
| **Android** | Android 10 oder neuer und Android System WebView **122** oder neuer, für die [EmberDeck-App](#die-emberdeck-app-android). Für die erste Installation: ein USB-Datenkabel und USB-Debugging am Handy. |
| **Gleiches Netz** | Handy und PC im selben Heimnetz (gleiches Subnetz). Gast-WLAN, VPN oder mobile Daten funktionieren hier nicht (siehe [Fehlerbehebung](#fehlerbehebung)). Für unterwegs gibt es den freiwilligen [Fernzugriff über ein privates VPN](remote-access.md). |
| **Firewall** | Eine Windows-Firewall-Regel **EmberDeck Remote Display** für EmberDecks TCP-Port (meist `47823`), nur privates Netz und lokales Subnetz, nur für EmberDecks Programm. Der Installer legt sie an, wenn du für alle Benutzer installierst und Handy oder Tablet wählst; sonst legt **Freigeben** in EmberDeck sie nach einer Windows-Abfrage an. |
| **USB (Android)** | Ein Datenkabel und USB-Debugging am Handy, einmal für die Installation der EmberDeck-App und später für ihre Updates; dazwischen läuft die App über WLAN, auf Wunsch auch am Kabel. Googles Platform-Tools (`adb`) werden am PC gefunden oder auf deinen Klick von Google geladen. Siehe [Android per USB](#android-per-usb). |

Es braucht kein Konto, keinen Cloud-Dienst und keine App aus einem Store auf dem Handy. Die EmberDeck-App für Android
liegt EmberDeck bei und wird per USB-Kabel installiert.

## Einrichtung

### Im Installer

Eine Neuinstallation zeigt die Seite **Wie möchtest du EmberDeck nutzen?** mit drei Karten:

- **Zweiter Bildschirm**: EmberDeck läuft auf einem zweiten oder kleinen Bildschirm an diesem PC.
- **Handy & Tablet**: Ein Handy oder Tablet in deinem Heimnetz zeigt das Dashboard.
- **Beides**: Ein Bildschirm am PC und zusätzlich Handy oder Tablet.

Unter den Karten steht **So geht es nach der Installation weiter** mit dem nächsten Schritt für deine Wahl. Vorbelegt
ist **Zweiter Bildschirm**, wenn Windows mehr als einen Monitor meldet, sonst **Handy & Tablet**. Du kannst das
jederzeit unter **Einstellungen → Anzeige & Geräte** ändern. Bei **Für alle Benutzer** und einer Handy-Wahl legt der
Installer die Firewall-Freigabe gleich mit an (er hat dann ohnehin Administratorrechte). Bei **Nur für mich** fragt
EmberDeck später einmal per Windows-Abfrage. Updates fragen nichts neu. Der stille Installer nimmt `/REMOTE=1` für
dieselbe Wirkung.

Bei **Handy & Tablet** oder **Beides** fragt die nächste Seite **Was darf ein Handy oder Tablet?**, mit denselben drei
Antworten wie die App:

- **Alles erlauben** ist schon gewählt.
- **Nur ansehen** zeigt dein Dashboard mit allen Daten, ändert aber nichts.
- **Selbst wählen** öffnet einen Schalter für jedes der [Rechte](#rechte-und-datenschutz) und einen für **Alle
  Datenbereiche**. Ohne **Bedienen** kann ein Gerät nur ansehen.

Unter den ersten beiden steht, was sie umfassen. Deine Antwort wird der Standard für jedes Gerät, das du koppelst, im
WLAN oder per USB-Kabel. Später änderst du ihn unter **Einstellungen → Handy & Tablet → Standardrechte für neue
Geräte**, das die Seite nennt, und für ein einzelnes Gerät unter **Handy & Tablet → Gerät → Einstellungen → Rechte**.
Die Seite sagt außerdem **Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der
EmberDeck-App.** Eine stille Installation nimmt
`/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data` mit den gewünschten Rechten (`view`
für keines davon); EmberDeck übernimmt den Wert beim ersten Start. Der Wert bleibt beim Windows-Konto, das den Installer
ausführt: Startet ein Administrator, der nicht der Nutzer ist, die stille Installation, liegt er bei dessen Konto, und
beim Nutzer ist zu Beginn alles erlaubt. Nur eine Neuinstallation fragt danach oder nutzt ihn; ein Update lässt die
Rechte, wie sie sind. Eine Neuinstallation über behaltene EmberDeck-Daten übernimmt die Wahl als Standard für neue
Geräte; schon gekoppelte Geräte behalten ihre Rechte.

### Erster Start

Die Einrichtung übernimmt die Wahl. Ihr erster Schritt nach der Begrüßung ist dieselbe Frage, auch bei nur einem
Monitor; dort kannst du sie ändern:

<p align="center"><img src="media/setup-usage.webp" width="80%" alt="Einrichtungsschritt „Wie möchtest du EmberDeck nutzen?“ mit den Karten Zweiter Bildschirm, Handy & Tablet (markiert) und Beides (englische Oberfläche)"></p>

Für **Handy & Tablet** folgen diese Schritte:

1. **Welches Gerät?**: **iPhone**, **iPad**, **Android-Handy** oder **Android-Tablet**. iPhone und iPad verbinden sich
   per QR-Code, und zwar nur über das WLAN: Apple erlaubt Webseiten wie dieser keine Verbindung über das USB-Kabel.
   Android bekommt die EmberDeck-App einmal per USB-Kabel und ist danach kabellos. Noch nicht sicher? Geh ohne Auswahl
   weiter, EmberDeck fragt beim Koppeln noch einmal.
2. **Was darf das Gerät?**: **Alles erlauben**, **Nur ansehen** oder **Selbst wählen**, wie auf der Seite im Installer
   und von dort vorbelegt (sonst ist alles erlaubt). Das gilt für jedes Gerät, das du ab jetzt koppelst; schon
   gekoppelte Geräte behalten ihre Rechte. Der Schritt nennt **Einstellungen → Handy & Tablet → Standardrechte für neue
   Geräte** für spätere Änderungen.
3. **Android: die App per Kabel.** Das sind die Schritte aus [Gerät koppeln](#mit-android-handy-oder--tablet), einer
   nach dem anderen. Mit dem Gerät, das du hier koppelst, geht die Einrichtung weiter. Ist schon ein Android-Gerät mit
   der App gekoppelt, sagt die Seite **Schon gekoppelt**; dann gehst du weiter oder koppelst noch eines. Gerade kein
   Kabel da? **App später einrichten** geht weiter, und du holst es später nach: **Handy & Tablet → Gerät koppeln**.
4. **Android: Danach ohne Kabel**, **iPhone und iPad: Netzwerk prüfen**: Der Schritt sagt **Dein PC ist bereit** oder
   was fehlt, mit dem Knopf, der hilft. Das Netzwerk ist **Öffentlich**: **In Windows auf Privat stellen**. Die
   Firewall-Freigabe fehlt: **Freigeben**. Oder es wurde kein WLAN bzw. LAN gefunden. **Trotzdem weiter** geht ohne sie
   weiter. Bei Android sagt der Schritt auch, wann du das Kabel abziehen kannst. Klappt es mit dem Heimnetz nicht, geht
   es mit **Ich nutze nur das Kabel** ohne weiter.
5. **iPhone und iPad: koppeln.** Auch das sind die Schritte aus [Gerät koppeln](#mit-iphone-oder-ipad), einer nach dem
   anderen: Code scannen, EmberDeck auf den Home-Bildschirm legen, es dort öffnen und den QR-Code fotografieren. **Später
   koppeln** überspringt das. **Weiteres Gerät koppeln** koppelt gleich nach dem ersten das nächste.
6. **So sieht es aus**: Wähle, was das Gerät zeigt: **Wie am PC** (bei **Handy & Tablet** allein heißt es
   **Standardseiten**) oder eine Vorlage. Daneben siehst du das Gerät mit seiner echten Seite, in der typischen Größe
   seiner Art, bis es seine eigene meldet; **Hochformat** und **Querformat** drehen es. Bei **Beides** bekommt auch dein
   PC die Seiten der Vorlage. Die Einrichtung übernimmt die Wahl erst am Ende; **Abbrechen** lässt das Gerät, wie es
   war.
7. **Wach halten** (**Schnell einrichten** lässt es bei **Handy & Tablet** allein weg): die eine Einstellung, die den
   Bildschirm anlässt, und **Mehr Tipps**, siehe [Bildschirm wach halten](#bildschirm-wach-halten). EmberDeck richtet
   sich nach dem, was das Gerät gemeldet hat, sonst nach der gewählten Geräteart, nie nach dem Namen; ohne beides zeigt
   es beides.
8. **Alles bereit**: eine Zusammenfassung mit **Gerätetyp** und Verbindungsweg; eine Antwort antippen ändert sie.
   EmberDeck läuft jetzt im Infobereich; mit dem Schalter **Mit Windows starten (unsichtbar im Infobereich)** startet es
   mit Windows, ohne Fenster.

Kommt der App-, Netzwerk- oder Kopplungs-Schritt nicht weiter (noch kein Gerät gekoppelt, der PC ist nicht erreichbar),
bietet er **Es klappt nicht?** an, siehe [Es klappt nicht?](#es-klappt-nicht). Eine Einrichtung einer früheren Version,
die beim Schritt **Wie verbinden?** stehen blieb, geht beim jetzt passenden Schritt weiter.

Bei **Selbst einrichten** folgen wie gewohnt Interessen, Design und Verbindungen (das Layout des Geräts ersetzt die
Dashboard-Vorlage). Bei **Beides** kommt zuerst der Bildschirm-Schritt, dann Schritt 1 bis 7. **Später einrichten**
übernimmt trotzdem die Wahl aus dem Installer und schaltet den Server ein; ein Gerät koppelst du dann unter
**Einstellungen → Handy & Tablet**.

Danach geht es im Fenster **Handy & Tablet** mit dem Gerät weiter, das du gerade gekoppelt hast: bei **Handy & Tablet**
allein sofort, denn es ist dann das PC-Fenster, bei **Beides**, sobald du es das erste Mal öffnest. Dort [gestaltest du
das Gerät und stellst es ein](#gerät-gestalten-und-einstellen). EmberDeck bietet dazu eine kurze Tour an, die dieses
Fenster erklärt; bei **Beides** folgt dieser Teil auf die Tour des Panels. Unter **Einstellungen → Hilfe & Info** steht
sie als Kapitel **Handy & Tablet**.

### Nach einem Update

Nutzt du EmberDeck schon auf einem zweiten Bildschirm, ändert sich nichts von selbst: Die Nutzungsart bleibt, der Server
bleibt aus. Nach dem Update erscheint oben rechts die Karte **Neu: EmberDeck auf Handy oder Tablet**, bis du sie
beantwortest, nach den Neuigkeiten und nie während Tour, Einrichtung, Layout-Bearbeitung, Standby oder OLED-Schutz.
**Einrichten** startet nur die Handy-und-Tablet-Schritte von oben; vorbelegt ist **Beides**, wenn EmberDeck im Vollbild
auf einem Panel läuft, sonst **Handy & Tablet**. EmberDeck sichert vorher dein Profil, und **Abbrechen** stellt alles
zurück. Dein PC-Dashboard bleibt, wie es ist: Eine Vorlage aus dem Vorschau-Schritt wird ein eigenes Layout für das in
diesem Durchlauf gekoppelte Gerät und ersetzt dessen bisheriges Layout (ohne gekoppeltes Gerät bietet EmberDeck sie beim
Koppeln an). Am Ende öffnet sich das Fenster **Handy & Tablet** mit dem gekoppelten Gerät. **Später** zeigt die Karte
nach 7 Tagen noch einmal, **Später** auf dieser Karte beendet sie; **Kein Interesse** blendet sie dauerhaft aus.
**Einstellungen → Handy & Tablet** gibt es immer.

### Rechte nach dem Update von einer Version vor 0.36

Version 0.36 bringt das Recht **Dateien an den PC senden**. Beim ersten Start bekommt es ein schon gekoppeltes Gerät nur,
wenn es alles durfte: jedes Recht und jeden Datenbereich. Dasselbe gilt für den Standard für neue Geräte. Hast du etwas
eingeschränkt, bleibt alles genau, wie es ist, und du schaltest das neue Recht selbst ein, unter **Handy & Tablet →
Gerät → Einstellungen → Rechte**. Das passiert einmal: Was du danach ausschaltest, bleibt aus.

### Rechte nach dem Update von einer Version vor 0.31

Seit Version 0.31 dürfen Handys und Tablets standardmäßig alles, **auch die vorher gekoppelten**. Beim ersten Start nach
einem solchen Update gibt EmberDeck jedem gekoppelten Gerät einmalig jedes Recht und jeden Datenbereich und macht das
zum Standard für neue Geräte. Eine Windows-Mitteilung und eine Karte in den Einstellungen des Geräts sagen es: **Handys
und Tablets dürfen jetzt alles**, mit **Zu den Rechten**. Einschränken kannst du ein Gerät unter **Handy & Tablet →
Gerät → Einstellungen → Rechte**, den Standard für neue Geräte unter **Einstellungen → Handy & Tablet → Standardrechte
für neue Geräte**. Das passiert nur einmal: Was du danach einschränkst, bleibt, auch nach Neustarts und weiteren
Updates. Konnte EmberDeck es beim Start nicht abschließen (etwa weil die Geräteliste nicht lesbar war), sagen Rechte
ändern, Koppeln und Standard ändern **Die Rechte der Geräte werden gerade aktualisiert. Bitte versuche es gleich noch
einmal.**, bis es erledigt ist; ein Gerät entfernen geht immer.

## Gerät koppeln

Beim Koppeln verbindest du ein Handy oder Tablet mit diesem PC. Das machst du einmal je Gerät.

<p align="center"><img src="media/remote-settings-pair.webp" width="80%" alt="Kopplungsdialog am PC für ein iPhone, Schritt 1 von 4, Code scannen: ein QR-Code und die Adresse 192.0.2.10 Port 47823, die man stattdessen in Safari eintippt (Demowerte, englische Oberfläche)"></p>

Wähle am PC **Gerät koppeln** unter **Einstellungen → Handy & Tablet**, **Gerät koppeln…** im Menü des
EmberDeck-Symbols neben der Uhr oder **+** im Fenster **Handy & Tablet**.

Der Dialog fragt zuerst **Welches Gerät möchtest du nutzen?**: **iPhone**, **iPad**, **Android-Handy** oder
**Android-Tablet**. Hängt schon ein Android-Gerät am Kabel, steht es ganz oben: **Gleich damit weitermachen**. Danach
siehst du immer nur einen Schritt, und der Dialog geht von selbst weiter, wo er kann. **Zurück** und **Es klappt
nicht?** stehen immer unten. Ist **Handy & Tablet** aus, etwa weil EmberDeck nur auf dem zweiten Bildschirm zeigt,
bietet der Dialog **Einschalten** an. Dein Dashboard am PC bleibt, wie es ist.

### Mit iPhone oder iPad

Du brauchst kein Kabel; PC und Gerät müssen im selben WLAN sein.

1. **Code scannen**: Halte die Kamera auf den QR-Code und tippe auf den Link, oder tippe die Adresse daneben in Safari
   ein.
2. **Zum Home-Bildschirm**: Die Seite am Gerät (**Erst zum Home-Bildschirm**) nennt die Knöpfe seines Browsers. In
   Safari ab iOS 26: Tippe auf **…**, dann auf **Teilen**, dann auf **Mehr anzeigen** (oder scrolle nach unten)
   und **Zum Home-Bildschirm**, lass **Als Web-App
   öffnen** an und tippe auf **Hinzufügen**. Bei iOS 17 und 18 steht **Teilen** in der Leiste unten, am iPad oben. Öffne
   EmberDeck danach vom Home-Bildschirm. Koppele nicht in Safari selbst: Die Home-Bildschirm-App teilt keine Daten mit
   dem Browser, eine dort gemachte Kopplung bliebe nicht erhalten.
3. **QR-Code fotografieren**: Der PC zeigt denselben QR-Code noch einmal, jetzt mit einem Rahmen darum. Tippe in EmberDeck auf
   dem Gerät auf **QR-Code fotografieren** und mache ein Bild vom Quadrat im Rahmen (oder wähle eines aus); ein kleines Bild
   über dem Knopf zeigt, was aufs Foto gehört. Das Bild wird auf dem Gerät gelesen und verlässt es nie. Der geschriebene
   **kurze Code** daneben lässt sich nicht vom Foto lesen: Den tippst du ein.

<p align="center"><img src="media/phone-pair-photo.webp" width="30%" alt="EmberDeck auf einem iPhone, zum ersten Mal vom Home-Bildschirm geöffnet, in einem allgemein gezeichneten Handy-Rahmen: „Mit dem PC koppeln“ mit einem kleinen Bild davon, was aufs Foto gehört, und dem Knopf „QR-Code fotografieren“, darunter das Feld für den kurzen Code und der Name des Geräts (englische Oberfläche)"></p>

Beide Codes gelten **10 Minuten** und funktionieren einmal; **Neuen Code zeigen** erzeugt neue. Solange der Dialog offen
ist, blättert er zu der Seite, bei der das Gerät gerade ist.

Geht EmberDeck im Browser auf statt als App, wurde das Symbol ohne **Als Web-App öffnen** hinzugefügt: Lösche es und füge
es noch einmal hinzu.

### Mit Android-Handy oder -Tablet

Android bekommt die EmberDeck-App einmal per USB-Kabel; danach läuft sie über das WLAN. Nur App-Updates brauchen das
Kabel wieder.

1. **USB-Debugging einschalten**: Wähle die Marke, und der Dialog zeigt, wo du am Gerät tippst.
2. **PC vorbereiten**: Diesen Schritt siehst du nur, wenn dem PC noch etwas fehlt, meist ein kleines Werkzeug von
   Google. **Jetzt laden** holt es, siehe [Android per USB](#android-per-usb).
3. **Kabel anstecken**: Das Gerät fragt nach USB-Debugging; tippe dort auf **Zulassen**. Hängen mehrere Handys am Kabel,
   fragt der Dialog zuerst, welches du meinst, und installiert vorher nichts.
4. **App installieren**: Das passiert von selbst. Danach startet **Öffnen und koppeln** die App und koppelt sie, siehe
   [Die EmberDeck-App](#die-emberdeck-app-android).

Für Android gibt es keinen QR-Code, und ein Browser koppelt dort kein neues Gerät: Er zeigt den Weg zur App
(**EmberDeck-App für Android**). Ein Gerät, das du früher in einem Android-Browser gekoppelt hast, läuft unverändert
weiter, mit einem Hinweis auf die App, den du einmal schließt. Ein kleiner Linux-Rechner mit Touchscreen kann wie ein
Android-Tablet aussehen: Dort bietet die Seite zusätzlich **Kein Android-Gerät? Mit Code koppeln** an.

### Zahlen vergleichen

Das Gerät zeigt seinen Namen (änderbar) und einen **Vergleichscode**. Der PC öffnet einen Windows-Dialog **Gerät
koppeln?** mit Name, Art des Geräts, Kopplungsweg (zum Beispiel **EmberDeck-App (USB-Kabel)**) und demselben Code.

1. Vergleiche die Codes. Sind sie verschieden, wähle **Abbrechen**; das ist auch die Vorauswahl.
2. Unter **Was darf dieses Gerät?** listet der Dialog jedes Recht und **Alle Datenbereiche**, angehakt nach den
   Standardrechten. Nimm weg, was dieses Gerät nicht darf, siehe [Rechte und Datenschutz](#rechte-und-datenschutz).
3. Wähle das Layout: **Wie am PC** (nur mit Handys und Tablets heißt es **Standardseiten**) oder ein vorhandenes, das
   dann geteilt wird, siehe [Die Seiten vom PC oder eigene](#die-seiten-vom-pc-oder-eigene).
4. Wähle **Erlauben**. Erst danach wird das Gerät gespeichert.

Der Dialog hat die Farben deines Themes und passt auf den Bildschirm, auf dem er aufgeht. Auf einem kleinen scrollst du
den Inhalt mit Finger, Mausrad oder Tastatur; die beiden Knöpfe bleiben immer zu sehen.

Wählst du **Abbrechen** oder antwortet niemand, wird nichts gespeichert: Der Kopplungsdialog in EmberDeck sagt sofort
**Nicht gekoppelt** und bietet einen neuen Versuch an.

### Gekoppelt

Das Gerät zeigt das Dashboard, und der Dialog sagt **Verbunden**. Dort kannst du dem Gerät einen anderen Namen geben.
Hat ein anderes Gerät eigene Seiten, bietet **Womit soll es anfangen?** eine Kopie davon an. **Jetzt gestalten** öffnet
das neue Gerät im Fenster **Handy & Tablet**, siehe [Gerät gestalten und einstellen](#gerät-gestalten-und-einstellen).

Nach mehreren falschen Versuchen schließt sich das Kopplungsfenster, nach wiederholt gescheiterten Fenstern ist das
Koppeln für eine Weile gesperrt.

## Gerät gestalten und einstellen

Handys und Tablets gestaltest du **am PC**, im Fenster **Handy & Tablet**, und dort stellst du sie auch ein. Im Modus
nur **Handy & Tablet** ist das EmberDeck-Fenster am PC dieses Fenster. Bei **Beides** öffnet es sich über deinem
Dashboard: aus **Einstellungen → Handy & Tablet** oder mit **Handy & Tablet…** im Menü des EmberDeck-Symbols neben der
Uhr.

<p align="center"><img src="media/device-center.webp" width="88%" alt="Das Fenster „Handy & Tablet“ am PC, Hälfte „Gestalten“: oben die gekoppelten Demogeräte, links die Widgets zum Hinzufügen, in der Mitte das Handy mit seiner echten Seite, rechts seine Seiten und unten der Schalter für Hoch- und Querformat mit den Werkzeugen der gewählten Karte (englische Oberfläche)"></p>

Alles hat seinen festen Platz:

- **Oben:** deine Geräte, **+** zum Koppeln eines weiteren, der Umschalter **Gestalten** / **Einstellungen**, dazu
  **Rückgängig**, **Wiederholen** und das Menü **⋯** (**Weitere Aktionen**).
- **Mitte:** das Gerät mit seiner echten Seite und echten Daten. Das Bild zeigt nur an; es sendet nie etwas an den PC.
- **Links:** bei **Gestalten** die Widgets zum Hinzufügen, bei **Einstellungen** die Einstellungen dieses Geräts.
- **Rechts:** die Seiten.
- **Unten:** der Schalter **Hochformat** / **Querformat** und die Werkzeuge der gewählten Karte.

Es gibt keinen Bearbeiten-Modus und keinen Speichern-Knopf: Jede Änderung gilt sofort, und bei **Gestalten** nimmst du
jeden Schritt einzeln zurück. Ansehen, Drehen und Blättern ändern nichts. Solange kein Gerät gekoppelt ist, zeigt das
Fenster ein Handy und ein Tablet **Zum Ausprobieren**; was du dort machst, wird nicht aufgehoben. Knöpfe in eigenen
Widgets, die mehr tun als die fertigen Aktionen, brauchen ein gekoppeltes Gerät.

### Karten und Seiten

Das alles machst du bei **Gestalten**. Dein PC-Dashboard ändert sich dabei nie.

- **Widget hinzufügen:** Zieh es von links auf das Gerät. Es landet genau dort, und die anderen Karten machen Platz.
  Oder tippe es an: Es nimmt den ersten freien Platz; hat diese Seite keinen, kommt es auf eine andere oder eine neue
  Seite, und eine Meldung sagt es.
- **Größe vorher wählen:** **Klein**, **Mittel** oder **Groß** über den Widgets zeigt sie alle so, wie sie aussehen
  werden.
- **Widget finden:** Sie sind sortiert nach **Zeit & Info**, **Medien**, **System**, **Steuern** und **Mehr**, und es
  gibt eine Suche. Bei **Beides** stehen unter **Mein PC** die Widgets deines PC-Dashboards, so eingestellt wie dort.
  Ein Haken zeigt, was das Gerät schon hat. Eine Karte **Shortcuts** oder **Eigenes Widget** aus den anderen Gruppen startet
  leer und öffnet ihren Editor.
- **Karte verschieben:** Zieh sie, die anderen weichen aus. Am Touchscreen hältst du sie zuerst kurz. Lässt du neben dem
  Gerät los oder drückst Escape, ändert sich nichts.
- **Karte auf eine andere Seite legen:** Zieh sie rechts auf diese Seite, oder tippe die Karte an und wähle **Mehr → Auf
  andere Seite**.
- **Größe ändern:** Tippe die Karte an und wähle unten **Klein**, **Mittel** oder **Groß**, oder zieh an einem ihrer
  Ränder oder einer Ecke. Die Karten daneben machen Platz und werden kleiner, wenn es sein muss. Keine Karte wird
  kleiner, als ihr Inhalt braucht, und diese kleinste Größe ist im Hoch- und Querformat dieselbe.
- **Karte einstellen:** Klicke sie doppelt an, oder tippe sie an und wähle **Einstellen**. Die Einstellungen öffnen sich
  links an Stelle der Widgets, und das Gerät zeigt jede Änderung sofort. Bei einer Checkliste steht dort auch **Aufgaben
  bearbeiten**, bei Notizen **Notizen bearbeiten**: Die Karte öffnet sich, wie der PC sie zeigt, zum Umbenennen,
  Sortieren und Löschen. Die Karte Aufnahme hat dort ihre Bildschirme und Längen, Steam-Freunde **Favoriten wählen**. Eine
  Zeile darunter nennt, was es nur bei Karten am PC gibt.
- **Karte kopieren oder entfernen:** Tippe sie an und wähle **Mehr → Duplizieren** oder **Entfernen**. Auch wenn du sie
  links zu den Widgets zurückziehst, ist sie weg.
- **Seiten:** **Neue Seite** rechts fügt eine hinzu, bis zu 12 je Gerät. Zieh eine Seite, um sie zu sortieren. Die drei
  Punkte an der gezeigten Seite öffnen ihr Menü: **Umbenennen**, **Nach oben**, **Nach unten**, **Lücken schließen** und
  **Seite löschen**.
- **Zurücknehmen:** **Rückgängig** und **Wiederholen** oben, oder Strg+Z und Strg+Y, solange du bei **Gestalten** und
  diesem Gerät bleibst. **Änderungen verwerfen** im Menü **⋯** stellt alles wieder her, wie es beim Öffnen war.
- **Mit der Tastatur:** Tab geht zu einer Karte. Die Pfeiltasten verschieben sie, Umschalt mit den Pfeiltasten ändert
  ihre Größe, Bild auf und Bild ab legen sie auf eine andere Seite, Enter öffnet ihre Einstellungen, Entf entfernt sie.

**Einstellungen → Handy-Layout anpassen** führt ebenfalls hierher. Bei **Beides** heißt der Knopf **Layout anpassen …**
und fragt **Was möchtest du anpassen?**: den PC-Bildschirm oder ein Gerät. Bearbeiten lässt sich immer nur eines von
beiden.

### Hoch- und Querformat

Jede Seite hat im Hoch- und im Querformat dieselben Karten. **Du ordnest eine der beiden Lagen, die andere ordnet
EmberDeck von selbst.** Der Schalter unter dem Gerät dreht es und sagt für jede Lage, wer sie ordnet: **Von dir** oder
**Von selbst**.

Verschiebst du eine Karte in der Lage, die sich von selbst ordnet, oder änderst dort ihre Größe, dann ordnest du diese
Lage ab jetzt selbst. Eine Meldung sagt es, mit **Rückgängig**. Hinter dem Pfeil neben dem Schalter (**Wer ordnet die
Karten an?**) steht **Ordnet sich von selbst**; das gibt die Lage an EmberDeck zurück. Seiten, die du vor Version 0.35
geordnet hast, bleiben in beiden Lagen, wie sie sind, bis du das wählst. Für alle Seiten auf einmal gibt es **Querformat
von selbst ordnen** unter **Einstellungen → Layout**, bei einem Tablet **Hochformat von selbst ordnen**.

Eine Ausnahme, einmalig: Lagen die Karten so einer Seite im Querformat winzig nebeneinander, hat das Update auf 0.35 das
Querformat neu geordnet. Das Hochformat ist gleich geblieben. Ein Hinweis nennt die Seite, mit **Rückgängig** und **So
lassen**.

Eine Seite, die du vor 0.35 im Hochformat geordnet hast, kann so voll sein, dass das Handy eine Karte weglassen muss.
Das Fenster nennt dann Karte und Seite, zum Beispiel **Im Hochformat passt „Wetter“ nicht auf „Seite 2“.**, mit **Platz
machen** und **Auf eine neue Seite**.

### Die Seiten vom PC oder eigene

Bei **Beides** zeigt ein neues Gerät die Seiten deines PCs (**Wie am PC**), und Widgets, die du am PC hinzufügst,
erscheinen dort von selbst. Mit deiner ersten Änderung bei **Gestalten** bekommt das Gerät eigene Seiten (**Eigene
Anordnung**), und eine Meldung mit **Rückgängig** sagt es. Bei **Handy & Tablet** allein beginnt ein Gerät stattdessen
mit den **Standardseiten**.

Checklisten und Notizen sind auf eigenen Seiten dieselben wie am PC: Was du auf einem Gerät einträgst oder abhakst oder
am PC änderst oder löschst, gilt überall, wo diese Liste oder Notiz steht, auch auf deinen anderen Geräten. Nur eine
Karte, die beim Kopieren noch leer war, bleibt für sich.

Zwischen beidem wählst du unter **Einstellungen → Layout**. Dort kannst du auch:

- **zurück zu den Seiten vom PC:** Wähle **Wie am PC**, oder im Menü **⋯** **Wieder wie am PC**. EmberDeck sichert die
  eigenen Seiten des Geräts vorher in einer automatischen Profil-Sicherung (**Einstellungen → Seiten & Profile**; die
  fünf neuesten bleiben), und die Meldung bietet **Rückgängig**.
- **ein Widget nur auf diesem Gerät ausblenden**, solange es die Seiten vom PC zeigt: Schalte es in der Liste
  **Ausgeblendet** aus.
- **übernehmen, was am PC neu ist:** Einem Gerät mit eigenen Seiten bietet **Neu vom PC** jedes Widget einmal an, das du
  am PC hinzufügst: **Hinzufügen** oder **Ignorieren**. Bei **Gestalten** stehen dieselben Widgets unter **Mein PC**
  ganz oben.
- **die Seiten eines anderen Geräts kopieren** mit **Seiten übernehmen von**.
- **zwei Geräte gemeinsam einstellen** mit **Gleich wie ein anderes Gerät** (unter **Mehr anzeigen**). Aussehen, Standby
  und Seiten sind dann auf beiden gleich, und das Fenster sagt, für wie viele Geräte eine Änderung gilt. **Nur für
  dieses Gerät** neben diesem Hinweis gibt einem Gerät wieder eine eigene Kopie, und die Meldung bietet **Rückgängig**.
- **Layouts aufräumen, die kein Gerät mehr nutzt**, unter **Nicht mehr benutzt**. Es sind bis zu 8 Geräte-Layouts
  möglich.

### Die Einstellungen eines Geräts

**Einstellungen** oben hat fünf Gruppen. Jede sagt, wie sie eingestellt ist, und das Gerät daneben zeigt jede Änderung:

| Gruppe | Was du dort einstellst |
| --- | --- |
| **Aussehen** | Das **Design** dieses Geräts (**Wie am PC**, **Classic** oder **Glass**), bei **Glass** auch die **Glasstärke** (gilt für den PC und alle Geräte), die **Textgröße** und **Beim Drehen**: **Automatisch**, **Hochformat** oder **Querformat**. Unter **Mehr anzeigen**: **Hier am PC zuerst zeigen**, die [Bedienung](#direkte-bedienung) der Karten, die **Audio-Insel** eines Tablets, **Automatische Ansichten**, **Hardware in der Gaming-Ansicht** und die **Startseite**. |
| **Standby** | Was das Gerät zeigt, **Wenn es gerade niemand benutzt**: das Dashboard, eine Uhr oder Schwarz, und nach wie vielen Minuten. Dazu [Design und Zeilen der Uhr](#der-uhr-bildschirmschoner), **Nacht abdunkeln** (22 bis 7 Uhr, aus, bis du es einschaltest) und **Pixelverschiebung**. |
| **Rechte** | **Alles erlauben**, **Nur ansehen** oder **Selbst wählen**, siehe [Rechte und Datenschutz](#rechte-und-datenschutz). |
| **Layout** | Die Seiten vom PC oder eigene, siehe oben. |
| **Gerät** | Sein Name, was für ein Gerät EmberDeck erkannt hat, wie es verbunden ist und wann es zuletzt da war, **Name am Gerät zeigen** (5 Sekunden lang, um es zu erkennen), die Kennung, unter der das lokale Protokoll des PCs es führt, **Einstellungen zurücksetzen** (Name und Rechte bleiben) und **Gerät entfernen**. |

- **Hochformat oder Querformat:** Anders gehalten zeigt das Gerät statt eines gequetschten Layouts einen ruhigen Hinweis
  über den ganzen Bildschirm, zum Beispiel **Ins Querformat drehen**, mit einem Tipp zur Drehsperre. Er verschwindet,
  sobald du das Gerät drehst. Eine Webseite kann den Bildschirm nicht selbst drehen, die EmberDeck-App für Android
  schon. Die Ausrichtung des PCs gilt nie für Handy oder Tablet.
- **Die App des Geräts braucht einmal das Kabel:** Ist die EmberDeck-App eines Handys älter als die, die dieses
  EmberDeck mitbringt, sagt **Gerät** **App-Update: Handy per USB anstecken**, und das Handy sagt dasselbe, siehe
  [Aktualisieren](#aktualisieren). Kennt die App die aktuelle WLAN-Adresse des PCs noch nicht, steht dort **Für das
  WLAN: Handy einmal per USB anstecken**.
- **Das Bild des Geräts** richtet sich nach deinem Gerät: ein iPhone, ein iPad, ein Android-Handy oder ein
  Android-Tablet, ohne Marke gezeichnet, in seiner eigenen Größe im Hoch- und im Querformat, mit seiner
  Kamera-Aussparung oder seinem runden Knopf. Läuft die Seite in einem Browser, zeigt das Bild dessen Leisten als ruhige
  Streifen. EmberDeck leitet das aus dem ab, was das Gerät über seinen Bildschirm sagt; das Modell erfährt es nie.
  **Bildschirmgröße der Vorschau** im Menü **⋯** hat andere Größen zum Ansehen.

Geräte-Layouts und ausgeblendete Widgets gehören zum Profil (ohne Geheimnisse) und können deshalb in einem Profil-Export
stehen; die Kopplungsschlüssel nie.

<p align="center"><img src="media/tablet-landscape.webp" width="80%" alt="Das EmberDeck-Dashboard auf einem Tablet im Querformat in einem allgemein gezeichneten Tablet-Rahmen ohne Marke, mit erfundenen Demodaten (englische Oberfläche)"></p>

## Direkte Bedienung

Auf dem Handy ist der Inhalt einer Karte der Knopf („das Ding selbst ist der Knopf“): Du tippst auf den eigenen
Avatar, das Cover oder die Lampe statt auf eine Knopfreihe, und was nicht passt, wird **+N**. Der eigene Bildschirm des
PCs (das Panel) ändert sich nie.

**Wann eine Karte direkt bedient wird**, stellst du je Gerät am PC ein, unter **Handy & Tablet → Gerät → Einstellungen →
Aussehen → Mehr anzeigen → Bedienung**:

| Wahl | Auf einem Handy | Auf einem Tablet |
| --- | --- | --- |
| **Automatisch** (Standard) | Direkte Bedienung; eine sehr große Karte zeigt die Knöpfe | Die Knöpfe wie am PC, solange sie in die Karte passen |
| **Direkt** | Direkte Bedienung | Direkte Bedienung |
| **Knöpfe** | Die Knöpfe, solange sie in die Karte passen | Die Knöpfe, solange sie in die Karte passen |

Eine Karte, die für ihre Knöpfe zu klein ist, wird immer direkt bedient. „Sehr groß“ heißt mindestens anderthalbmal so
viel Platz, wie die Knöpfe brauchen, in beiden Richtungen. Karten, die vor allem etwas zeigen, zum Beispiel Wetter,
Kalender, Spiele, Notizen, Netzwerk oder Akkus, sehen mit **Automatisch** auf Handy und Tablet gleich aus. Das Bild des
Geräts neben der Einstellung zeigt eine Änderung sofort.

- **+N und Blätter.** Was nicht in eine Karte passt, wird **+N** (für Screenreader **3 weitere anzeigen**). Ein Tipp
  öffnet ein Blatt mit allem: der einzige Teil der Geräteseite, der scrollt. Es kommt auf dem Handy und auf einem
  hochkant gehaltenen Tablet von unten, auf einem quer gehaltenen Tablet als Leiste von rechts. Darin gelten dieselben
  Tipps; ein Wert, den du dort ziehst, geht seitwärts, weil das Blatt selbst hoch und runter scrollt. Es schließt mit
  **Schließen**, einem Tipp daneben, Escape oder der Zurück-Taste (im Browser das Zurück des Browsers, in der
  EmberDeck-App die Zurück-Taste des Handys, siehe [Die EmberDeck-App](#die-emberdeck-app-android)).
- **Hinter jeder Geste steht ein Knopf.** Tastatur und Screenreader erreichen dieselbe Aktion über einen echten Knopf
  oder Regler mit Namen, zum Beispiel **Vorheriger Titel** und **Nächster Titel** statt des Wischens; ein Wert folgt den
  Pfeiltasten.
- **Dieselben Rechte wie die Knöpfe.** Eine Geste sendet denselben Befehl wie der Knopf, für den sie steht, und braucht
  dasselbe Recht. Ohne das Recht sagt ein Tipp, wo es sich am PC freigeben lässt, und sendet nichts. Das Bild des Geräts
  am PC zeigt die direkte Bedienung, sendet aber nie etwas. Im WLAN gehen diese Befehle wie alles dort unverschlüsselt
  (siehe die Warnung unter [Rechte und Datenschutz](#rechte-und-datenschutz)).
- **Einmal-Hinweise.** Beim ersten Mal erklärt ein kurzer Hinweis in der Kopfzeile der Karte oder in einer eigenen Zeile
  die Geste, zum Beispiel **Tippen: für dich stumm**. Er verdeckt nie den Inhalt und verschwindet, sobald du
  ihn antippst oder die Geste nutzt, einmal je Gerät.

Was jedes Widget direkt bedient:

| Widget | Direkte Bedienung |
| --- | --- |
| **Discord** (freiwillig, Recht **Discord bedienen**) | Der Kanal, die Personen im Gespräch und drei Tasten, die nie wandern: Die große ist das Mikrofon des PCs, mit deinem Bild, und sagt, ob die anderen dich hören, daneben **Ton aus** und **Verlassen**. Alle anderen sind runde Gesichter, so groß, wie die Karte es zulässt, mit grünem Ring, solange sie sprechen. Tippe auf ein Gesicht, um die Person für dich stummzuschalten (Discords lokale Stummschaltung, die anderen hören sie weiter), noch einmal, um sie zu hören. **+N** öffnet alle. Die Meldung nach dem Verlassen bietet **Wieder beitreten**, und etwa eine Minute lang steht das verlassene Gespräch als Erstes bei den Favoriten. Ohne Gespräch: deine Lieblings-Sprachkanäle zum Beitreten, mit den Leuten darin. Der Name oben öffnet das Discord-Menü, in jeder Größe und auch im Gespräch; ebenso **Alle Server** neben den Favoriten und die dritte Taste, **Beitreten**. Das Menü zeigt das Gespräch, deine Favoriten und alle deine Server (ab 13 mit **Server suchen**). Ein Server führt zu seinen Sprachkanälen: Ein Tipp tritt bei oder wechselt, und der Stern merkt einen Kanal als Favorit oder entfernt ihn, auch direkt neben dem Favoriten (**Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.**). **Favoriten nicht geladen** heißt: Der PC hat nicht geantwortet, ein Tipp versucht es noch einmal. Die Ansicht **Discord** hat das alles auf einer Seite: auf dem Handy hinter den Reitern **Gespräch** und **Kanäle**, mit den Lautstärken der wichtigsten Programme unter den Gesichtern; auf dem Tablet alles zugleich, mit Mixer, Musik und den Tasten **Nicht stören** und **Letzte 30 s** oder **Screenshot** (Recht **PC-Steuerung**). Ohne das Recht bleiben die Personen sichtbar, ohne die Tasten und das Menü, und ein Tipp auf eine sagt, wo es sich freigeben lässt. |
| **Medien** (Recht **Bedienen**) | Cover antippen: Wiedergabe oder Pause. Über die Karte wischen: nächster oder vorheriger Titel. Das Cover ist rund, und die Musik bewegt sich darum, so wie du es in den Optionen der Karte am PC wählst (**Visualizer**). Eine Karte mit Platz hat eine Zeitleiste: daran ziehen für eine andere Stelle im Titel. Titel oder den Knopf **⋯** (**Mehr**) antippen: ein Blatt mit dem Player der Ansicht **Medien**: ein Knopf je Player, wenn am PC mehrere offen sind (etwa ein Video im Browser und Spotify; **Automatisch** lässt Windows wieder wählen), die Schallplatte mit ihrem Ring, 5 Sekunden zurück und vor, Zufall und Wiederholen, wo der Player sie anbietet, der Sleep-Timer, die Lautstärke des Programms, das spielt, das Ausgabegerät mit seiner eigenen Lautstärke und mit der freiwilligen Spotify-Anbindung Herz, **Als Nächstes** und **Spotify-Bibliothek**. **Apps** öffnet deine anderen Musik-Apps am PC (Recht **Programme und Shortcuts starten**; ohne es sagt ein Tipp, wo es sich freigeben lässt). Mit **Tasten für 5 Sekunden zurück und vor** in den Optionen der Karte am PC stehen die beiden auch auf der Karte, wo sie Platz hat. Die automatische Ansicht **Medien** ist dieser Player auf dem ganzen Bildschirm, über dem weichen Cover. |
| **Lautstärke** (Recht **Bedienen**) | Die ganze Karte ist der [Regler](user-guide.md#setting-a-volume), derselbe wie am PC: darauf ziehen für die Lautstärke (hoch und runter, auf einer breiten Karte seitwärts), antippen zum Stummschalten, halten für den Mixer. Die Zahl steht beim Ziehen in einer Blase über dem Finger. Wo Platz ist, hat der Mixer einen eigenen Knopf. Mit **Knöpfe** hat die Karte statt des Tippens die Knöpfe −, Stumm, + und Mixer. |
| **Audiomixer** (Recht **Bedienen**) | Jeder Kanal ist derselbe Regler: darauf ziehen für die Lautstärke, antippen zum Stummschalten, halten für alle Kanäle in einem Blatt. Er zeigt dasselbe wie am PC: die Ausgabe, dein Spiel (mit dem Datenbereich **Spiele**), was du hörst und immer zuletzt das Mikrofon. So viele, wie passen, stehen ganz da, **+N** öffnet alle. Mit **Knöpfe** hat jeder Kanal einen eigenen Stumm-Knopf. Welche Apps er zeigt, wählst du am PC in den Einstellungen der Karte unter **Handy & Tablet**. Auch die Ansicht **Discord** hat diesen Mixer; **Medien** hat die Lautstärke der Ausgabe unter den Tasten. |
| **Mikro stumm** (Recht **Bedienen**), **Nicht stören** und **OLED-Schutz** (Recht **PC-Steuerung**) | Die ganze Karte ist der Schalter. |
| **Audiogerät** (Recht **Bedienen**) | Jede Ausgabe ist eine Kachel, die aktive trägt ein Häkchen: eine andere antippen, und sie wird der Windows-Standard. Wo Platz ist, stehen auch die Mikrofone da. Die kleinste Karte wechselt mit einem Tipp zwischen zwei Ausgaben; bei mehr öffnet sie die Liste. Halten oder **+N** zeigt alle Ausgaben und Mikrofone. |
| **Home-Schalter** (freiwillig Home Assistant; Recht **Bedienen** und Datenbereich **Smart Home**) | Jedes Gerät ist eine Kachel: antippen schaltet, hoch oder runter ziehen dimmt ein Licht, bewegt eine Abdeckung oder stellt die Stufe eines Ventilators bzw. die Lautstärke eines Players, lange drücken zeigt Details. Ein Skript oder eine Szene startet mit einem Tipp (mit **Home-Assistant-Skripte und Szenen**). **+N** öffnet alle Geräte. Thermostate nur zum Ansehen. |
| **Aufnahme** (Recht **PC-Steuerung**) | Ein Tipp macht den Screenshot oder speichert die letzten Sekunden als Clip, am PC, und die Taste sagt **Am PC gespeichert**. Die Datei bleibt dort, die Zwischenablage des PCs, wie sie ist: Kein Bild, kein Name und kein Ordner geht an das Gerät. Die Taste sagt, ob gerade Sekunden bereitliegen (**Hebt 30 s auf**). Hat am PC schon jemand Clips erlaubt, schaltet ein Tipp auf die Taste sie wieder ein, und gedrückt halten schaltet sie aus; beides fragt vorher nach. Vorher erklärt der Tipp, wie es geht, und **Am PC fragen** bringt die Frage dort auf das Dashboard, immer nur eine und für zwei Minuten; ohne Ja kann dieses Gerät erst nach zehn Minuten wieder fragen. Einen Bereich wählen, Aufnahmen ansehen und alle Einstellungen gibt es nur am PC, und nichts davon geht, solange Windows gesperrt ist. Je Gerät geht eine Aufnahme pro Sekunde, 120 Screenshots und 30 Clips pro Stunde, und auf dem Laufwerk muss 1 GB frei bleiben. Die Tasten **Letzte 30 s** und **Screenshot** der [Gaming-Ansicht](#die-gaming-ansicht-auf-einem-gerät) tun dasselbe für den Hauptbildschirm, auch auf einem Gerät ohne diese Karte; auf einem Tablet steht eine davon auch in der Ansicht **Discord**. |
| **HDR** (Recht **PC-Steuerung**) | Ein Schalter für jeden Bildschirm des PCs, der HDR kann, mit dem Namen aus den Windows-Einstellungen (**Monitor 1**, **Monitor 2**). Bei nur einem ist die ganze Karte der Schalter. **+N** öffnet die Bildschirme, die nicht passen. |
| **PC-Steuerung** (Recht **PC-Steuerung**) | Gleich große Kacheln. Auf Helligkeit oder Lautstärke ziehen stellt sie ein; Helligkeit antippen öffnet alle Monitore, Lautstärke antippen schaltet stumm, halten öffnet den Mixer; **Nicht stören** oder OLED-Schutz antippen schaltet; den Energieplan antippen für den nächsten, lange drücken (oder **Alle Energiepläne**) für die Liste. Die Lautstärke-Kachel folgt **Bedienen**, und Sperren, Energiesparen, Neu starten und Herunterfahren brauchen **PC-Aktionen** und fragen weiter vorher. **+N** öffnet die Kacheln, die nicht passen. |
| **Energieplan** (Recht **PC-Steuerung**) | Jeder Plan ist ein Knopf, der aktive trägt ein Häkchen. Eine Karte mit Platz für nur einen Knopf wechselt mit einem Tipp zum nächsten Plan; halten zeigt alle. |
| **Timer** und der Musik-Sleep-Timer | Den Ring antippen: starten, anhalten oder fortsetzen. Vor dem Start daran drehen: die Minuten (eine Umdrehung ist eine Stunde, wie bei einem Küchenwecker; der Sleep-Timer geht in 5-Minuten-Schritten). Eine Karte mit Platz hat Knöpfe neben oder unter dem Ring: **Starten** und **Eigene Zeit**, während der Timer läuft **Pause** und **Zurücksetzen** (beim Sleep-Timer **Beenden**), auf größeren Karten auch Zeiten zur Auswahl und weitere Minuten. Auf einer kleinen Karte ist die ganze Karte der Knopf; lange drücken zeigt alle Knöpfe in einem Blatt. **Eigene Zeit** öffnet ein Blatt für eine Länge auf die Sekunde genau (beim Sleep-Timer Stunden und Minuten) mit deinen letzten fünf eigenen Zeiten, die ein Tipp wieder startet. Ist am PC **Alarm wiederholen, bis ich ihn beende** eingeschaltet, wiederholt ein abgelaufener Küchentimer seinen Ton, bis du die Karte antippst (**Alarm beenden**) oder 30 Minuten vergangen sind (das Beenden braucht **PC-Steuerung**; ohne sie verstummt nur dieses Gerät). Der Küchentimer braucht **PC-Steuerung**, der Sleep-Timer **Bedienen**. |
| **Notizen** (Hinzufügen: Recht **Bedienen**) | Die Notiz antippen und im Blatt ganz lesen; weitere Notizen hinter **+N**. Das **+** auf der Karte legt eine neue Notiz an: Überschrift, wenn du magst, der Text, dann **Speichern**. |
| **Checkliste** (Hinzufügen und Abhaken: Recht **Bedienen**) | Die Einträge, die passen, **+N** für alle. Einen Eintrag antippen hakt ihn ab, noch einmal antippen nimmt den Haken zurück. Das **+** auf der Karte öffnet ein Feld für neue Aufgaben: **Hinzufügen** oder Enter setzt die Aufgabe ans Ende der Liste, und das Feld bleibt für die nächste offen. Eine Karte ohne Liste bekommt mit der ersten Aufgabe eine. Ohne das Recht sagt ein Tipp auf einen Eintrag, wo es sich am PC freigeben lässt. |
| **Hardware** | Einen Wert antippen: seine Detail-Ansicht im Blatt (Prozessor, Grafikkarte, Arbeitsspeicher, Laufwerke, Netzwerk oder Temperaturen, mit der letzten Stunde, wie der PC sie mitschreibt, den Top-Programmen und dem Speedtest); die Reiter oben wechseln die Ansicht. |
| **Laufwerke**, **Akkus** | Jeder Eintrag mit Wert und Balken: ein Laufwerk oder einen Akku antippen für Details; **+N** öffnet alle. |
| **Netzwerk** | Download, Upload oder Ping antippen: Verlauf und Details der Verbindung. |
| **Wetter** | Die Karte antippen: das Wetter jetzt mit gefühlter Temperatur, die nächsten 24 Stunden als eine Reihe zum seitlichen Wischen, mit Regenwahrscheinlichkeit, Sonnenaufgang und Sonnenuntergang, und eine Zeile je Tag, deren Balken vom Tiefst- zum Höchstwert reicht. |
| **Nachrichten**, **Kurse**, **GitHub** | Ganze Schlagzeilen, Kurse und Repositorys, **+N** für den Rest. Antippen für Details: die ganze Überschrift und Zusammenfassung mit **Im Browser öffnen** (öffnet den Artikel im Browser des Geräts), ein Kurs mit Verlauf und Quelle, die Detailansicht des Repositorys. |
| **Spiele** | Die Bibliothek als Bilder: ein Spiel antippen startet es am PC (mit **Programme und Shortcuts starten**; ohne das Recht zeigt ein Tipp Details und wo es sich freigeben lässt); **+N** öffnet alle Spiele. Das laufende Spiel antippen zeigt Details. |
| **Uhr & Datum**, **KI-Center**, **Nutzungslimits** | Die Uhr im Design, das am PC gewählt ist (der Tagesbogen braucht den Datenbereich **Wetter**, ohne ihn zeigt das Gerät nur die Uhrzeit). Die Uhrzeit ist so groß, wie die Karte es erlaubt; Ort, Datum und Sekunden kommen dazu, sobald Platz ist. Antippen zeigt Details: die Uhr mit Sekunden, Datum und Kalenderwoche (die Weltuhr mit ihren Orten); Sitzungen und Limits eines Agenten; beide Limitfenster mit Rücksetzzeit und Prognose. Die Ansicht **Development** zeigt die Agenten, die du nutzt, groß, darunter die letzte Stunde (mit **System** auch die Last des Prozessors, mit einer GitHub-Karte auf diesem Gerät deren Builds) und, solange es keinen Agenten gibt, mit **PC-Steuerung** den Fokus-Timer. Mit **KI-Freigaben** steht eine offene Anfrage auf der Agenten-Karte an erster Stelle (siehe [Rechte und Datenschutz](#rechte-und-datenschutz)). |
| **Bilderrahmen** | Das Bild füllt die ganze Karte. Antippen: das Bild groß. Seitwärts wischen: nächstes oder vorheriges Bild; Karten mit Platz haben dafür auch Pfeile. |
| **Fenster** (Recht **PC-Steuerung**, Datenbereich **Fenster**) | Ein Fenster antippen: Es kommt am PC nach vorne. **+N** öffnet alle Fenster. |
| **Kalender** | Der nächste Termin steht zuerst und am größten da: wann, was und wo. Weitere kommen dazu, solange sie ganz hineinpassen. Einen antippen für Details; **+N** öffnet alle, Tag für Tag. |
| **Meldungen**, **Steam-Freunde** | Einen Eintrag antippen: ganzer Text oder Details (das Spiel eines Freunds oder wann er zuletzt online war). **+N** öffnet alle. |

Listen und Notizen liegen am PC. Ein Gerät schickt nur den Text oder den Haken; dein PC trägt ihn in die Karte ein und
speichert, und wenn das nicht klappt, sagt es das Gerät. Ändern, Umbenennen, Sortieren und Löschen bleiben am PC.

### Die Gaming-Ansicht auf einem Gerät

Ein Gerät zeigt dieselbe [Gaming-Ansicht](user-guide.md#the-gaming-view) wie der PC, mit dem Cover des Spiels als Bild: die
Bildrate mit 1 % Low und ihrer Linie, Grafikkarte, Prozessor und RAM, die Leute eines Discord-Gesprächs und eine Reihe großer Tasten. Die
Zeile unter den Tasten sagt in Worten das Wichtigste, zum Beispiel, dass das Mikrofon stumm ist. Ein Tipp auf einen
Wert oder auf die Leute öffnet ein Blatt. Ansicht und Blätter haben für Hoch- und Querformat je eine eigene Anordnung, und
ein Blatt bleibt beim Drehen offen. Ein Tablet hat oben außerdem **Nicht stören** und den OLED-Schutz (Recht
**PC-Steuerung**) und die **Bibliothek**. **Hardware in der Gaming-Ansicht** in den Einstellungen des Geräts ergänzt jede
Auslastung um einen Balken oder die letzten zehn Minuten.

| Teil | Braucht |
| --- | --- |
| Das Spiel, die Cover und die Bildrate | Datenbereich **Spiele** |
| Grafikkarte, Prozessor, RAM und die Linie | Datenbereich **System**, die Linie der Bildrate auch **Spiele** |
| Das Mikrofon | Recht **Bedienen**; was Windows über das Mikrofon sagt, auch den Datenbereich **Medien** |
| **Letzte 30 s** und **Screenshot** (vom Hauptbildschirm des PCs; die Datei bleibt am PC) | Recht **PC-Steuerung**; eine Karte Aufnahme braucht das Gerät dafür nicht. Sobald du mit **Letzte 30 s** Clips einschaltest, danach fragst oder einen speicherst, hält der PC für diese Taste 30 Sekunden bereit, auch wenn dort sonst nichts Clips speichert. Das endet, wenn das Gerät das Recht oder seine automatischen Ansichten verliert oder entfernt wird |
| Die Leute im Gespräch | Datenbereich **Discord-Sprachkanal** |
| **Ton aus**, **Verlassen** und einem Kanal beitreten | Recht **Discord bedienen** |
| **Weiterspielen** und die Cover | Recht **Programme und Shortcuts starten** |
| Das Bild eines Freundes auf einem Cover | Datenbereich **Steam-Freunde** |

Was ein Gerät nicht sehen darf, fehlt, und eine Zeile sagt, wo es sich freigeben lässt. Eine Taste ohne ihr Recht bleibt mit
einem Schloss an ihrem Platz; ein Tipp sagt, wo es sich freigeben lässt. Wie lange du ein Spiel gespielt hast und das Bild
einer Aufnahme gehen nie an ein Gerät.

## Rechte und Datenschutz

Jedes Handy und Tablet hat eigene Rechte und Datenbereiche. Sie werden **nur am PC** eingestellt: im Kopplungsdialog,
später unter **Handy & Tablet → Gerät → Einstellungen → Rechte** und für neue Geräte unter **Einstellungen → Handy &
Tablet → Standardrechte für neue Geräte**. Ein Gerät kann seine eigenen Rechte und den Standard nie ändern.

<p align="center"><img src="media/device-rights.webp" width="60%" alt="Die Gruppe „Rechte“ in den Einstellungen eines Demo-Handys, in ihren zwei Teilen nebeneinander: „Was darf dieses Gerät?“ mit den Antworten „Alles erlauben“, „Nur ansehen“ und „Selbst wählen“ und den Schaltern für das, was es tun darf, zuletzt „Dateien an den PC senden“; daneben die Datenbereiche, die es zeigen darf, und „Mitteilungen dieses Handys zeigen“ (Demowerte, englische Oberfläche)"></p>

**Was darf dieses Gerät?** Darauf gibt es drei Antworten:

- **Alles erlauben**: Das Gerät steuert den PC und zeigt alle Daten.
- **Nur ansehen**: Das Gerät zeigt dein Dashboard, ändert aber nichts. Welche Daten es zeigt, kannst du trotzdem wählen.
- **Selbst wählen**: Du bestimmst jedes Recht und jeden Datenbereich.

Das sind die Rechte, in der Reihenfolge, in der sie überall stehen:

| Recht | Was es auf dem Gerät erlaubt |
| --- | --- |
| **Bedienen** | Musik (Wiedergabe, Pause, Titel springen, Player wählen, Spotify), Lautstärke und Stummschalten, Audiogerät, Sleep-Timer, Starten und Abbrechen des Speedtests am PC, Aufgaben hinzufügen und abhaken und Notizen hinzufügen (mit dem Datenbereich **Notizen**) sowie in Home Assistant Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer (auch deren Helligkeit, Stufe oder Position). Ohne dieses Recht kann das Gerät nur ansehen: **Nur ansehen**. |
| **Home-Assistant-Skripte und Szenen** | Skripte und Szenen aus den Smart-Home-Kacheln. |
| **Programme und Shortcuts starten** | Jede Art gespeicherter Shortcut-Kachel, die Blöcke eigener Widgets, Spiele, eine Musik-App starten oder fortsetzen, das Steam-Fenster und Chat oder Profil eines Steam-Freunds, siehe [Programme vom Handy starten](#programme-vom-handy-starten). |
| **PC-Aktionen** | Sperren, Bildschirme aus, Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren, siehe unten; außerdem [ein EmberDeck-Update installieren](#ein-emberdeck-update-vom-gerät-installieren), das am PC bereitliegt. |
| **PC-Steuerung** | Helligkeit der Monitore des PCs, **Nicht stören**, Energieplan, OLED-Schutz, Küchentimer und Fokus-Timer der Development-Ansicht, Fenster des PCs nach vorne holen, HDR und Aufnahme (mit der Karte Aufnahme und, auch ohne sie, mit den Tasten **Letzte 30 s** und **Screenshot** der Gaming-Ansicht und, auf einem Tablet, der Discord-Ansicht). |
| **Discord bedienen** | Mikrofon und Ton des PCs in Discord, eine Person im Gespräch stummschalten (nur für den PC), deine Server und ihre Sprachkanäle ansehen, einem davon oder einem Favoriten beitreten, das Gespräch verlassen (und binnen 60 Sekunden wieder beitreten) und Favoriten merken oder entfernen. |
| **KI-Freigaben** | Anfragen von Claude Code und Codex annehmen oder ablehnen. |
| **Dateien an den PC senden** | Fotos und andere Dateien an den PC senden, nur in einen eigenen Ordner. |

Jedes Recht außer **Bedienen** braucht **Bedienen**: Wer eines einschaltet, schaltet **Bedienen** mit ein, und
**Bedienen** aus ist **Nur ansehen**, das jedes andere Recht ausschaltet (die Datenbereiche bleiben, wie sie sind).
**Standardmäßig darf ein neues Gerät alles**: In Installer und Einrichtung ist zuerst alles erlaubt, und der
Kopplungsdialog hakt die Standardrechte vor; dort wählst du ab, was ein Gerät nicht darf. Was ein Update mit schon
gekoppelten Geräten macht: [Rechte nach dem Update](#rechte-nach-dem-update-von-einer-version-vor-036).

**Mitteilungen dieses Handys zeigen** steht für sich, unter diesen Antworten in den Einstellungen eines Geräts, das die
EmberDeck-App nutzt. Es ist bei jedem Gerät aus, bis du es dort für dieses eine Gerät einschaltest. Installer,
Einrichtung und Kopplungsdialog fragen nicht danach, **Alles erlauben** schließt es nicht ein, und kein Update schaltet
es ein. Es braucht **Bedienen**, und **Nur ansehen** schaltet es aus.

> [!WARNING]
> Über WLAN ist die Verbindung unverschlüsselt. Mit Rechten, die am PC wirken (Programme und Shortcuts starten,
> PC-Aktionen, PC-Steuerung, Discord, KI-Freigaben, Dateien senden), kann jemand, der deinen WLAN-Verkehr mitlesen **und** verändern
> kann, die Seite verändern und sie mit dem Schlüssel dieses Geräts auslösen: Tastenkürzel, Skripte, PC-Aktionen und
> KI-Freigaben. Über das USB-Kabel geht nichts durchs WLAN, und die EmberDeck-App prüft das Kabel, bevor sie ihren
> Schlüssel nutzt; ohne Kabel nutzt die App das WLAN wie ein Browser. Nutze solche Rechte nur im eigenen Heimnetz und
> schalte ab, was ein Gerät nicht braucht. Die Rechte des Geräts zeigen **Im WLAN ist die Verbindung unverschlüsselt.
> Nur im eigenen Heimnetz einschalten.**, solange ein solches Recht an ist, und **KI-Freigaben** ergänzt, dass Befehle
> und Pfade der Anfragen im WLAN unverschlüsselt übers Netz gehen.

- **Was der PC zeigt, wenn ein Gerät etwas auslöst.** Es klappt nichts auf: Der PC zeigt für Aktionen eines Geräts keine
  Windows-Mitteilung; die Antwort gehört auf das Gerät, das gefragt hat. Stattdessen schreibt EmberDeck eine Zeile in
  sein lokales Protokoll (`emberdeck.log`) mit einer verkürzten, zufälligen Geräte-Kennung und der Art der Aktion, nie
  mit dem Gerätenamen, einem Titel oder einem Pfad (siehe [Datenschutz](PRIVACY.de.md)). Willst du eine Aktion
  verhindern, nimm das Recht weg oder entferne das Gerät; beides wirkt sofort. Starts, PC-Steuerung, Discord-Aktionen
  und **Erlauben** einer KI-Anfrage laufen nie bei gesperrtem Windows (**Der PC ist gesperrt.**).
- **PC-Aktionen:** Das Gerät darf das Widget **PC-Aktionen** wie am Panel benutzen: Sperren, Bildschirme aus,
  Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren – auch über WLAN. Nie mehr, als Windows selbst
  anbietet: Bei gesperrtem Windows alles außer **Abmelden** (der Sperrbildschirm bietet kein Abmelden); ist deine
  Sitzung nicht am Bildschirm (jemand anderes per schnellem Benutzerwechsel angemeldet, eine getrennte Remotesitzung)
  oder ihr Zustand nicht lesbar, nur **Sperren** und **Bildschirme aus**. Alles andere sagt **Der PC ist gesperrt.**
  Jede Aktion außer **Bildschirme aus** fragt vorher am Gerät nach, genau wie am Panel. Ohne das Recht sagen das Widget
  und die Kacheln Sperren, Energiesparen, Neu starten und Herunterfahren der **PC-Steuerung**, wo man es einschaltet.
- **PC-Steuerung:** Das Gerät ändert die Helligkeit jedes Monitors am PC (DDC/CI, die Kachel **Helligkeit** des Widgets
  **PC-Steuerung**), **Nicht stören**, den Energieplan und den OLED-Schutz, bedient den Küchentimer und holt mit dem
  Fensterwechsler Fenster des PCs nach vorne (Fenstertitel nur mit dem Datenbereich **Fenster**). Fenster zwischen
  Monitoren verschieben bleibt am PC. Welchen Monitor der OLED-Schutz abdeckt, seine Notfalltaste und ob der Küchentimer
  **Nicht stören** einschaltet, kommen aus den Einstellungen des Widgets am PC. Der Küchentimer läuft in EmberDeck
  selbst: Panel und jedes Gerät zeigen denselben Timer, er klingelt am PC, und ein Gerät, das ihn zeigt, zeigt den Alarm
  ebenfalls (einen Ton nur, wo der Browser es erlaubt, etwa nach einem Antippen des Timers auf dem iPhone).
- **Discord bedienen** (freiwillige Discord-Anbindung): Die Discord-Karte auf dem Gerät schaltet Mikrofon und Ton des
  PCs, verlässt das Gespräch und tritt einem Sprachkanal bei: einem deiner Favoriten oder jedem Sprachkanal deiner
  Server, den du am Gerät heraussuchst. Während du suchst, schickt der PC dem Gerät Namen und Bilder deiner Server und
  die Namen der Sprachkanäle und Bühnen des Servers, den du öffnest; Textkanäle, ihre Themen und Nachrichten verlassen
  den PC nie. Der Beitritt zu so einem Kanal holt den PC auch aus einem anderen Gespräch. Einen herausgesuchten Kanal
  kannst du als Favorit merken oder wieder entfernen: Es ist dieselbe Liste wie am PC, mit höchstens 12 Kanälen (am PC:
  der Stern neben einem Sprachkanal unter **Alle Server**). Dem Gespräch, das das Gerät gerade verlassen hat, kann es
  außerdem einmal und binnen 60 Sekunden wieder beitreten (**Wieder beitreten**); ist der Kanal weder Favorit noch
  herausgesucht, nicht, wenn der PC inzwischen in einem anderen Gespräch ist (**Der PC ist schon in einem Gespräch.**).
  Außerdem kann das Gerät eine Person im Gespräch des PCs nur für den PC stummschalten:
  Discords lokale Stummschaltung, die für die anderen nichts ändert. Dieses Recht kann das Mikrofon des PCs einschalten. Ohne
  Gespräch zeigt die Karte, wer am PC angemeldet ist, ob Mikrofon und Ton an sind und dass die Teilnehmer erscheinen, sobald du einem Sprachkanal
  beitrittst. Wie die Karte auf dem Handy bedient wird: [Direkte Bedienung](#direkte-bedienung).
- **KI-Freigaben** (freiwillige Anbindung von Codex oder Claude Code; braucht **Bedienen** und den Datenbereich
  **KI-Agenten**): Die Agenten-Karte auf dem Gerät zeigt die offenen Anfragen ihres Agenten mit derselben Übersicht wie
  der PC (was, Befehl, Datei oder Adresse, warum, wo) und bietet **Ablehnen** und **Erlauben**. **Erlauben** geht nur
  für Befehle, Webseiten und Suchen, die das Gerät vollständig zeigt: Ein Text, der nicht passt, öffnet sich zuerst in
  einem Blatt (**Ganzen Text zeigen**). Es zählt erst nach einem Moment, fragt bei einer außerhalb von EmberDeck
  gestarteten Claude-Sitzung ein zweites Mal (**Wirklich erlauben?**) und braucht einen entsperrten PC.
  Dateiänderungen und andere Werkzeuge werden am PC geprüft und erlaubt (**Prüfen und erlauben am PC.**), ebenso
  Anfragen mit Einstellungen, die das Gerät nicht zeigt; ablehnen kann das Gerät sie. Rückfragen, die Vorschau der
  Änderung und „für diese Sitzung erlauben“ bleiben am PC. Hat der PC zuerst geantwortet, wird die Antwort des Geräts
  abgelehnt (**Diese Anfrage ist nicht mehr offen: Sie wurde schon beantwortet oder ist abgelaufen.**). Es ist so
  gebaut, dass es in der EmberDeck-App und in Safari auf iPhone oder iPad gleich funktioniert (vor einem Release in der
  Safari-Engine geprüft).
- **Home Assistant vom Handy:** nur Licht, Schalter, Eingabe-Schalter, Ventilatoren, Abdeckungen und Mediaplayer.
  Skripte und Szenen nur mit **Home-Assistant-Skripte und Szenen** für dieses Gerät. Thermostate werden angezeigt, aber
  nicht bedient; keine Schlösser, Alarmanlagen oder Kameras.
- **Datenbereiche** je Gerät, unter **Das darf es zeigen**: **System**, **Medien**, **Wetter**, **Spiele** (mit
  **System** auch die letzte Stunde der Bildrate eines Spiels), **Smart Home**, **KI-Agenten** (mit den Nutzungslimits von
  Codex und Claude Code und den Zeiten, in denen sie in den letzten zwei Stunden gearbeitet oder gewartet haben, nie welche
  Aufgabe), **Kalender**, **Notizen**, **Fotos**, **Meldungen**, **Discord-Sprachkanal** (die Personen
  im Gespräch des PCs, Name und Logo seines Servers und wer in einem anderen Sprachkanal sitzt, den das Gerät bekommen hat), **Steam-Freunde** und **Fenster** (Fenstertitel für den
  Fensterwechsler und, zusammen mit **System**, die Namen der Top-Programme in den Hardware-Details: Programmnamen
  verraten wie Fenstertitel, was jemand am PC tut). Standardmäßig bekommt ein neues Gerät alle (**Alle Datenbereiche**
  in Installer und Kopplungsdialog; in Einrichtung und Einstellungen hat jeder seinen eigenen Schalter); ohne diese Wahl
  die ersten sechs oder die Bereiche, die du als Standard gewählt hast. Was ausgeschaltet ist, verlässt den PC nicht.
  Nie leere oder erfundene Werte.
- **Meldungen:** Das Widget **Meldungen** auf dem Gerät zeigt Titel, Text und Quelle der Meldungen von EmberDeck,
  die neueste zuerst, nur lesend. Jede braucht zusätzlich den Datenbereich ihrer Quelle (**System** für Akkus, Laufwerke
  und Sensoren, **Medien**, **Smart Home**, **KI-Agenten**, **Discord-Sprachkanal**); Home-Assistant-Meldungen nur für
  das, was das Dashboard des Geräts zeigt, Kurswarnungen nur mit einem Kurse-Widget. Meldungen von Windows und von
  EmberDeck selbst bleiben am PC, Texte mit einem Pfad, einer Adresse oder einem Token bleiben am PC, Bilder werden nie
  gesendet, Akkus heißen nach ihrer Art, und Meldungen der Agenten und von Discord zeigen nur eine feste Überschrift.
- **Steam-Freunde** (freiwillig, eigener Steam-Web-API-Schlüssel): wer online ist und was gespielt wird, mit den
  Favoriten. Mit **Programme und Shortcuts starten** und dem Datenbereich **Spiele** öffnet sich Chat oder Profil eines
  Freunds in Steam am PC. Favoriten und die Steam-Einrichtung änderst du nur am PC.
- **Nie vom Handy:** Einstellungen, das Profil, Zugangsdaten, Updates (außer
  [eines installieren, das am PC bereitliegt](#ein-emberdeck-update-vom-gerät-installieren)), Dateien (außer
  welche zu senden, mit **Dateien an den PC senden**), Kopplung und Rechte.
- **Was abgelehnt wird, sagt am Handy, wo man es freigibt.** Ein Widget oder Knopf, dessen Recht oder Datenbereich aus
  ist, zeigt **Für dieses Gerät nicht freigegeben** und den Weg dorthin am PC: **Handy & Tablet**, der Name des Geräts,
  **Einstellungen**, **Rechte** und der Name des Rechts oder Datenbereichs. Jedes Dashboard-Widget funktioniert auf
  einem Gerät hinter seinem Recht oder Datenbereich, außer der Karte **Vom Handy**, die am PC bleibt; ein
  Teil, der zur Verwaltung von EmberDeck gehört, sagt **Dieser Teil bleibt am PC.**
- Videos und Web-Wallpaper werden auf dem Handy nicht gezeigt.
- Das Handy zeigt einen kleinen Punkt für den Verbindungszustand: in der oberen Ecke, in der App vom iPhone-Home-Bildschirm am
  Menüknopf. Wie es verbunden ist, steht in seinem Menü unten links unter **Verbindung**: **Unverschlüsselt (Heimnetz)**, über den
  [Fernzugriff](remote-access.md) **Über VPN – verschlüsselt durch das VPN**, am USB-Kabel **Über das USB-Kabel**.
- **Audio-Insel (nur Tablets):** Läuft am PC Musik, sitzt auf einem Tablet eine kleine schwarze Kapsel in der Mitte
  des Streifens über den Karten; antippen zeigt den Titel und mit **Bedienen** Wiedergabe, Pause und Titelsprung. Der Streifen behält
  dort seine Zeile überall, wo die Insel erscheinen kann, auch solange nichts läuft, damit die Karten nie springen (nie
  in den Ansichten Medien, Standby, Development und Discord und auf einer Start-Seite mit dem Medien-Widget). Jedes
  Tablet hat seine eigene Wahl am PC (**Handy & Tablet → Gerät → Einstellungen → Aussehen → Mehr anzeigen →
  Audio-Insel**): **Wie am PC** folgt **Einstellungen → Darstellung → Audio-Insel** am PC, **An** und **Aus** gelten nur
  für dieses Gerät. Handys haben keine Audio-Insel, der Platz gehört dort den Karten.
- Langes Drücken auf den Rand des Handy-Bildschirms (oder der Knopf **Dieses Gerät** für Tastatur und Screenreader)
  öffnet das **Geräte-Blatt**: Seite oder Ansicht wählen, sehen, was der PC diesem Gerät erlaubt (Rechte und
  Datenbereiche, nur lesend, mit dem Weg zum Ändern), die
  [**Bestätigung nach dem Tippen**](#bestätigung-nach-dem-tippen) ein- oder ausschalten, Hilfe zum Wachhalten,
  **Gerät vergessen**. Die letzte Zeile nennt den Weg zu den Einstellungen einer Karte am PC.

### Bestätigung nach dem Tippen

Hat ein Tipp geklappt, sagt das Gerät es kurz: **… wird gestartet**, ein Fenster am PC nach vorne geholt, OLED-Schutz ein
oder aus, ein Sleep-Timer gestartet, eine PC-Aktion ausgelöst, ein Titel bei Spotify gemerkt oder in der Warteschlange, Clips
aus, ein Update auf morgen verschoben. Stört dich das, schalte im Menü des Geräts unten links
**Bestätigung nach dem Tippen** aus; ein Screenreader hört es weiterhin. Den Schalter hat jedes Gerät mit **Bedienen** oder mehr. Er gilt
nur für dieses Gerät und je einmal für jeden Weg, auf dem es sich verbindet (Kabel, zu Hause, unterwegs).

Was du lesen musst, erscheint immer: Fehler, ein fehlendes Recht und der Weg dorthin, Grenzen, Meldungen mit einem Knopf wie
**Rückgängig** oder **Wieder beitreten**, ein abgelaufener Timer und Ergebnisse, die sonst nirgends stehen, etwa
**… am PC gespeichert**, was aus gesendeten Dateien wurde und wie du Clips wieder ausschaltest.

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
entfernen** in den Einstellungen des Geräts); es wird sofort getrennt. Mehr im
[Bedrohungsmodell](security/THREAT_MODEL.md).

### Programme vom Handy starten

Mit **Programme und Shortcuts starten** – über WLAN ebenso wie per Kabel – starten die Shortcut-Kacheln, eigene
Widgets, die Spielebibliothek, die Medienkarte (**Weiterhören**, solange nichts läuft, und die Musik-Apps des
PCs, dann auf der Karte und jederzeit hinter **⋯**; welche, wählst du in den Optionen der Karte unter **Musik-Apps**) und
die Karte Steam-Freunde Dinge am PC:

- **Jede Art gespeicherter Shortcut-Kachel:** Programme (auch mit Argumenten oder anderem Startordner), Ordner,
  Webseiten, Tastenkürzel, Skripte, mehrere Schritte nacheinander, Windows-Einstellungen und importierte Einträge sowie die Blöcke
  eigener Widgets (jeder Block nach den Regeln seines eigenen Widgets). Das Handy sendet nur IDs; Ziel, Argumente,
  Startordner, Skript, Tasten und Schritte nimmt der PC aus seinem eigenen gespeicherten Profil.
- **Was du selbst gebaut hast, startet sofort.** Eine Kachel mit **Jedes Mal fragen** und eine aus einer Datei vor ihrem
  ersten Start fragen am Gerät, mit denselben Angaben wie die Frage des PCs (was passiert, Programm, Argumente, Startordner,
  Adresse, jeder Schritt; versteckte und richtungsändernde Zeichen sichtbar) und dem Grund. Bildschirme, Audiogeräte, Spiele
  und Kanäle stehen dort mit ihrem Namen, von einem Text zum Eintippen nur die Länge, weil im WLAN jemand mitlesen könnte. Die
  Antwort gilt einmal und nur kurz; bei einer Kachel aus einer Datei genügt ein Ja am Gerät für immer. **Jedes Mal fragen**
  schaltest du nur am PC ein und aus.
- **Ein Shortcut braucht die Rechte jedes Schritts.** Musik und Ton brauchen den Datenbereich **Medien**; Helligkeit, HDR,
  OLED-Schutz, **Nicht stören**, Energieplan, Ansicht, Timer und Fenster brauchen **PC-Steuerung**; Sperren und
  Herunterfahren brauchen **PC-Aktionen**, und so weiter, wie in den Widgets, die dasselbe tun. Fehlt eines, startet nichts
  davon. Entfernst du das Gerät oder änderst seine Rechte, während ein Shortcut läuft, hört er auf.
- **Ein Screenshot oder Clip,** den ein Shortcut oder ein Knopf macht, bleibt am PC, wie bei der Karte **Aufnahme**; kein Bild kommt
  auf das Gerät. Es sagt Bescheid, sobald die Datei da ist (**… am PC gespeichert**).
- **Nach einem Tipp, der etwas gestartet hat,** sagt das Gerät es kurz. Stört dich das, schalte die
  [**Bestätigung nach dem Tippen**](#bestätigung-nach-dem-tippen) aus.
- **Einen Shortcut anhalten, den ein Gerät gestartet hat:** Schalte am PC den Zugang aus, über den das Gerät kam: Handys und
  Tablets insgesamt, das USB-Kabel oder den VPN-Zugang. Er endet vor seinem nächsten Schritt, in einer Pause innerhalb einer
  Sekunde. Eine nur getrennte Verbindung hält ihn nicht an, weil auch ein Handy sie trennt, das einschläft.
- **Bleibt am PC:** Netzwerkordner, das Theme wechseln, EmberDeck ein- oder ausblenden, Aufgaben für Claude Code oder Codex,
  ein Text zum Eintippen aus einer fremden Datei (lies ihn zuerst am PC) und ein Eintrag, der fragt und
  dessen Angaben eine Adresse von EmberDeck selbst oder eine `file:`-Adresse enthielten; eine solche Kachel sagt **Nur am PC möglich.**
- Nie bei gesperrtem Windows (**Der PC ist gesperrt.**). Der PC zeigt dafür keine Mitteilung; eine Zeile im lokalen
  Protokoll nennt die Art des Starts und eine verkürzte Geräte-Kennung, dazu je eine Zeile für jeden Schritt, der ein eigenes
  Recht braucht.
- Alle Kacheln einer Karte sind gleich groß und füllen sie, mit lesbaren Namen. Was nicht hineinpasst, liegt hinter
  **+N**; ein Tipp darauf öffnet alle.

### Ein EmberDeck-Update vom Gerät installieren

Wer EmberDeck nur am Handy oder Tablet nutzt, sieht den Update-Hinweis am PC nie. Deshalb sagt es das Gerät: Hat der PC
eine neue Version geladen und geprüft, die nicht von selbst kommt, erscheint mitten auf dem Bildschirm eine Karte, zum
Beispiel **EmberDeck 1.2.3 ist bereit**. Bis du antwortest, ist das Dashboard dahinter dunkler und unscharf.

- **Jetzt installieren** installiert genau diese Version; der PC prüft vorher noch einmal Signatur und Prüfsumme.
  EmberDeck startet dabei neu, das Gerät sagt **EmberDeck wird aktualisiert …** und verbindet sich danach von selbst.
- **Später** oder ein Tipp neben die Karte räumt sie auf diesem Gerät bis zum nächsten Morgen weg. Eine neuere Version zeigt sich sofort.

Die Karte braucht das Recht **PC-Aktionen**. Nicht von selbst kommt eine Version, wenn Updates auf **Manuell** stehen,
wenn EmberDeck für alle Benutzer installiert ist oder wenn der letzte Versuch mit ihr nicht geklappt hat; sonst
installiert der PC sie allein, und das Gerät bleibt still. Bei einer Installation für alle Benutzer fragt Windows einmal
am PC nach: Dort muss also jemand sein, und Windows muss entsperrt sein. Läuft am PC ein Spiel, wartet die Karte.

Klappt es nicht, sagt die Karte, warum, und bietet die Version noch einmal an. Eine Push-Nachricht gibt es nicht: Die
Karte erscheint nur, solange EmberDeck auf dem Gerät offen ist, im Browser oder in der App. Updates suchen, den
Update-Modus ändern und die Versionshinweise lesen geht nur am PC. Mehr zu [Updates](user-guide.md#updates) (Anleitung
auf Englisch).

### Fotos und Dateien an den PC senden

Fotos und Dateien gehen vom Handy oder Tablet direkt an deinen PC, ohne Kabel, Cloud oder Konto. Öffne unten links das
Menü und tippe auf **An den PC senden**. **Fotos** und **Dateien** öffnen die Auswahl des Geräts, auf iPhone und iPad die
von Apple; du kannst mehrere auf einmal wählen. EmberDeck liest nur, was du auswählst.

<p align="center"><img src="media/phone-send.webp" width="30%" alt="Das Blatt „An den PC senden“ auf einem Handy in einem allgemein gezeichneten Handy-Rahmen: 2 von 4 gesendet, zwei Fotos sind angekommen, ein Video ist mit Fortschrittsbalken unterwegs, eine Datei wartet (Demodateien, englische Oberfläche)"></p>

- Jede Datei hat eine Zeile mit Name, Größe, Fortschritt und **Abbrechen**. Sie gehen nacheinander.
- Du kannst das Blatt schließen, während Dateien unterwegs sind. Ein kleiner Ring unten rechts zeigt den Fortschritt und
  öffnet das Blatt wieder.
- **Lass EmberDeck offen und den Bildschirm an**, bis alles da ist; ein iPhone sperrt sich nach einer Weile selbst.
  Schläft das Handy ein, ist das WLAN weg oder startet EmberDeck am PC neu, macht das Senden Pause und geht von selbst
  weiter, sobald sich beide wieder sehen.
- Wurde die Seite selbst neu geladen, zum Beispiel weil das Handy den Speicher brauchte, sind die ausgewählten Dateien dort
  weg. Sie sagt dann, wie viele angekommen sind, und bittet dich, die übrigen noch einmal auszuwählen. Du kannst einfach
  alle auswählen: Was schon am PC ist, wird ausgelassen.
- Am Ende nennt das Blatt den Ordner am PC. Das sagt EmberDeck erst, wenn der PC die ganze Datei bestätigt hat.
- Was nicht angekommen ist, sagt warum, mit **Noch mal**. Es bleibt stehen, auch wenn du das Blatt schließt, bis du es
  noch einmal sendest oder auf **Fertig** tippst.

Die Dateien liegen am PC in einem eigenen Ordner, `Downloads\EmberDeck`, wenn du unter **Einstellungen → Handy & Tablet →
Ordner für Empfangenes** keinen anderen wählst. EmberDeck kennzeichnet sie als von außen kommend, öffnet sie nie und überschreibt nie eine, die schon da ist. Eine Datei darf bis zu
4 GB groß sein, und am PC bleibt immer 1 GB frei. Es geht auch, während Windows gesperrt ist.

Das Gerät braucht das Recht **Dateien an den PC senden**; ohne es sagt das Menü, wo du es am PC einschaltest. Im WLAN sind
die Dateien **nicht verschlüsselt**, wie alles andere dort. Unterwegs kann ein iPhone oder iPad mit der Seite von zu Hause
keine Dateien senden: Das sagt es, bevor du etwas auswählst, und Dateien, die schon unterwegs waren, warten, bis du zurück
bist. In der EmberDeck-App geht es auch unterwegs.

## Umschalten

**Einstellungen → Anzeige & Geräte** (früher **Windows & Monitor**) hat **EmberDeck zeigen auf**: **Zweiter
Bildschirm**, **Handy & Tablet** oder **Beides**. Der Wechsel wirkt sofort, und eine Meldung sagt, was passiert.

- **Zweiter Bildschirm:** wie bisher; der Server ist aus, gekoppelte Geräte sind pausiert.
- **Handy & Tablet:** Der Server ist an, im PC-Fenster [gestaltest du deine Geräte und stellst sie
  ein](#gerät-gestalten-und-einstellen), und EmberDeck startet unsichtbar im Infobereich. Die Panel-Pflege für einen
  zweiten Monitor (Deck auf dem Panel halten, Taskleiste) ist aus. Das PC-Fenster hat die normale Windows-Titelleiste
  zum Verschieben, Minimieren, Maximieren und Schließen; ihr Schließen-Knopf blendet es nur aus, der Server läuft weiter
  (beim ersten Mal sagt das eine Windows-Mitteilung). Beenden mit **EmberDeck beenden** im Menü des Symbols im
  Infobereich.
- **Beides:** Das Panel arbeitet wie bisher und der Server ist an; das Fenster **Handy & Tablet** öffnet sich darüber.
  Im Fenstermodus (Vollbild aus) blendet der Schließen-Knopf das Fenster ebenfalls nur aus.

Es geht nichts verloren, wenn du zu **Zweiter Bildschirm** zurückwechselst: Gekoppelte Geräte bleiben (pausiert) mit
ihren Layouts.

<p align="center"><img src="media/remote-settings.webp" width="80%" alt="Einstellungen, Bereich Handy & Tablet: der Schalter mit dem Zustand „Bereit“, die Knöpfe „Handy & Tablet öffnen“ und „Es klappt nicht?“, die gekoppelten Demogeräte als Karten mit „Gerät koppeln“ und die ersten Punkte unter „Weitere Einstellungen“ (Demowerte, englische Oberfläche)"></p>

**Einstellungen → Handy & Tablet** ist der Ort für alles rund um deine Geräte:

- Oben schaltest du Handys und Tablets ein oder aus. Die Zeile darunter sagt, ob sich Geräte verbinden können, und wenn
  nicht, warum. Wo ein Knopf hilft, steht er daneben: **Freigeben** für die Firewall-Regel, **Freien Port nehmen** für
  einen belegten Port.
- **Handy & Tablet öffnen** öffnet das Fenster zum [Gestalten und Einstellen](#gerät-gestalten-und-einstellen).
- **Gekoppelte Geräte** zeigt jedes Gerät als Karte. Tippe sie an, um seine Seiten zu gestalten. Das Menü **⋯** an der
  Karte hat **Rechte ändern**, **Einstellungen öffnen** und **Entfernen**. Die letzte Karte ist **Gerät koppeln**.
- **Weitere Einstellungen** hat eingeklappt, was du selten brauchst. Jeder Teil sagt, wie er gerade steht:
  - **Standardrechte für neue Geräte**, siehe [Rechte und Datenschutz](#rechte-und-datenschutz).
  - **Ordner für Empfangenes**: wohin Fotos und Dateien vom Handy kommen, und warum er vielleicht nichts annimmt.
  - **Per USB (Android)**, siehe [Android per USB](#android-per-usb). Dort steht auch **App automatisch aktualisieren**,
    sobald ein Handy am Kabel die App nehmen kann oder ein gekoppeltes Gerät sie hat.
  - **Unterwegs (über Tailscale)**, freiwillig, siehe [Remote access](remote-access.md) (Anleitung auf Englisch).
  - **Adresse und Verschlüsselung** mit der **Adresse für iPhone und iPad (Safari)**.
  - **Firewall-Freigabe**, **Erweitert: Port und Netzwerkadapter** und **Unsichtbar im Infobereich starten**.

Das Menü des EmberDeck-Symbols neben der Uhr hat **Geräte dürfen sich verbinden** (mit Haken, solange Handys und Tablets
an sind), **Gerät koppeln…** und **Handy & Tablet…**, das das Fenster öffnet. **Einrichtung erneut starten** umfasst die
Wahl.

## Bildschirm wach halten

Ein Handy, das dunkel wird, ist kein Dashboard, und eines, das nach dem Ausschalten des PCs an bleibt, läuft leer. In der
EmberDeck-App für Android gilt für beides eine Regel, und einzustellen ist nichts: **Der Bildschirm bleibt an, solange das
Gerät mit dem PC verbunden ist. Ist der PC etwa drei Minuten weg, darf sich das Gerät wieder selbst sperren**, nach seiner
eigenen Zeitsperre. Ein Neustart des PCs oder ein kurzer Aussetzer zählt nicht. Ist der PC wieder da und das Gerät noch
nicht gesperrt, bleibt der Bildschirm wieder an; ein gesperrtes weckst du selbst. Drehen, Bildschirmschoner und **Nacht abdunkeln**
ändern daran nichts. Ein Browser unter Android hält sich am Kabel an dieselbe Regel.

Über WLAN kann eine Webseite den Bildschirm **nicht** wach halten (die Wake-Lock-Funktion des Browsers braucht eine sichere
Verbindung oder eine Loopback-Adresse wie `127.0.0.1`). EmberDeck tut nicht so, als ginge es: Auf iPhone und iPad nutzt du
die Einstellungen des Geräts. Der Einrichtungsschritt **Wach halten** und das Geräte-Blatt zeigen die Hinweise für das Gerät.

| Gerät | Was tun |
| --- | --- |
| **iPhone / iPad** | **Einstellungen → Anzeige & Helligkeit → Automatische Sperre → Nie**. **Geführter Zugriff** (**Einstellungen → Bedienungshilfen → Geführter Zugriff**; in EmberDeck dreimal die Seitentaste drücken) hält nur EmberDeck im Vordergrund: Stelle in den Optionen des Geführten Zugriffs die automatische Sperre ebenfalls auf **Nie**, sonst geht der Bildschirm trotzdem aus. |
| **Android** | Nichts einzustellen: Die [EmberDeck-App](#die-emberdeck-app-android) hält den Bildschirm an, solange sie mit dem PC verbunden ist, am Kabel und im WLAN. (Ein noch im Browser gekoppeltes Gerät: **Aktiv lassen** (beim Laden) in den Entwickleroptionen einschalten oder den längsten Bildschirm-Timeout wählen.) **App fixieren** (**Einstellungen → Sicherheit → App fixieren**; Namen je Hersteller verschieden) hält nur EmberDeck im Vordergrund, nicht den Bildschirm an. |

**Ein iPhone oder iPad, das sich trotzdem sperren soll, wenn der PC aus ist:** Steht die automatische Sperre auf **Nie**,
bleibt es an, auch wenn ein Ladegerät am PC keinen Strom mehr gibt. Der Stromsparmodus ist stärker als diese Einstellung: In
ihm sperrt iOS nach etwa 30 Sekunden. Apples App **Kurzbefehle** kann ihn von selbst schalten. Lege zwei persönliche
Automationen mit dem Auslöser **Ladegerät** an, beide ohne Nachfrage: **Getrennt wird** schaltet den Stromsparmodus ein,
**Verbunden wird** schaltet ihn wieder aus. Sie gelten für jedes Ladegerät, also auch, wenn du das Handy abziehst und
mitnimmst. (Dass der Stromsparmodus vor **Nie** geht, ist auf einem virtuellen iPhone mit iOS 27 geprüft; die Automationen
sind nicht ausprobiert.)

Die eigenen Bildschirme der App halten sich an dieselbe Regel: **PC nicht erreichbar** lässt das Display nach drei Minuten
ausgehen, der Einrichtungsbildschirm sofort.

## Kiosk-Betrieb

Für eine Dauer-Anzeige nutze die Sperre des Systems: **Geführter Zugriff** auf iPhone und iPad, **App fixieren** auf
Android. Sie verhindern versehentliches Herauswischen aus der Seite (den Bildschirm hältst du wie oben an). Auf dem
iPhone ist die Home-Bildschirm-App der Weg zu einer Seite ohne Leisten des Browsers, denn das iPhone hat keine
Vollbild-Funktion für Webseiten. Unter Android zeigt die EmberDeck-App das Dashboard im Vollbild; die Systemleisten
kommen mit einem Wischen vom Rand zurück.

## OLED und Akku

- Nachts kann das Handy abdunkeln (**Nacht abdunkeln**; standardmäßig aus, einschalten unter **Handy & Tablet → Gerät →
  Einstellungen → Standby**), und nach einer Zeit ohne Berührung kann es eine Uhr oder Schwarz zeigen (der
  Bildschirmschoner, **Wenn es gerade niemand benutzt**); ein Tippen weckt es. Eine langsame Pixelverschiebung bewegt
  das Bild ein wenig. Das erledigt die Seite per CSS auf jedem Gerät; im Browser ändert sie die echte Helligkeit des
  Handys nicht (das bleibt deine Sache). In der EmberDeck-App senkt **Nacht abdunkeln** stattdessen die echte Helligkeit
  des Handys (nie heller, als das Handy eingestellt ist) und gibt sie tagsüber dem System zurück. Bewegst du den
  Helligkeitsregler des Handys, endet das Abdunkeln sofort. Der OLED-Schutz und die Monitorhelligkeit (DDC/CI) des PCs wirken
  nie auf ein Handy.
- Ein Handy, das den ganzen Tag an und am Ladegerät ist, altert den Akku. Viele Handys bieten in den Akku-Einstellungen
  eine **Ladegrenze** (zum Beispiel 80 %); nutze sie. Halte das Handy kühl und aus der direkten Sonne.
- Ein heller Bildschirm kann sich bei einem OLED-Handy einbrennen. Nutze das Abdunkeln, einen schwarzen
  Bildschirmschoner und eine niedrige Helligkeit.

### Die Ansicht Standby

Die Ansicht **Standby** eines Handys oder Tablets ist die Seite **Klassisch** des PCs: auf Schwarz immer eine Sache ganz
groß, meist die Uhrzeit, sonst der nächste Termin ab 15 Minuten vorher, **Claude wartet** (oder Codex) oder die letzten
fünf Minuten eines Timers, alles andere klein. Sie zählt nach der Uhr des PCs. Was das Gerät nicht sehen darf, ist
einfach nicht da:

| Zeile | Braucht |
| --- | --- |
| Wetter | **Wetter** |
| Termine | **Smart Home** und **Kalender** |
| Ein Agent wartet (nur, dass er wartet, nichts über die Aufgabe) | **KI-Agenten**; der Knopf **Freigabe ansehen** führt zur Karte des Agenten und braucht **KI-Freigaben** |
| Meldungen (die Überschrift, nie der Text); eine neue ist kurz hervorgehoben, eine wichtige von Home Assistant, bis sie gelesen ist, und keine verdeckt die Uhr | **Meldungen** und den Datenbereich ihrer Quelle |
| Timer | die der eigenen Seiten des Geräts immer; die anderen, die am PC laufen, mit **Meldungen** und ohne Namen |
| Musik, Gespräch | **Medien**, **Discord-Sprachkanal** |
| OLED-Schutz | **PC-Steuerung** und einen zweiten Monitor am PC |

**Claude wartet** bleibt nach der neuesten Anfrage zehn Minuten groß, wie am PC; dann gehört der Platz wieder der Uhr, und
die Zeile darunter sagt es weiter. Ein Tippen auf eine Zeile führt zu ihrer Sache, ein Tippen daneben zurück zur Ansicht von vorher. Von 22 bis 7 Uhr ist die
Seite in dunklen, warmen Farben. Der Bildschirmschoner nach einigen Minuten ohne Berührung ist etwas Eigenes:

### Der Uhr-Bildschirmschoner

Steht **Wenn es gerade niemand benutzt** auf **Uhr**, bietet **Handy & Tablet → Gerät → Einstellungen → Standby** mehr
dafür:

- **Uhr**: **Nur Uhrzeit** (die schlichte, gedimmte Uhrzeit wie bisher, der Standard) oder eines der Uhrendesigns des
  Uhr-Widgets (Digital, Flip, Wortuhr, Retro-LED und weitere), als dieselben kleinen Vorschauen wie in dessen
  Einstellungen (jedes Design außer der Weltuhr). Die Uhr bleibt gedimmt auf Schwarz, von
  22 bis 7 Uhr in den warmen Farben des Standby.
- **Unter der Uhr** (hinter **Mehr anzeigen**), jeweils standardmäßig aus: **Datum**, **Wetter** (Temperatur und Himmel
  am Wetterstandort des PCs und was als Nächstes kommt) und **Nächster Termin** (der nächste Termin aus den Kalendern in [Home
  Assistant](integrations.de.md#home-assistant), optional).
- Eine Vorschau zeigt den Bildschirmschoner in der Form des Gerätebildschirms, mit den Daten des PCs.

Eine Zeile zeigt nur, was das Gerät sehen darf: das Wetter braucht den Datenbereich **Wetter**, der nächste Termin
**Smart Home** und **Kalender** (**Datenbereiche**). Ohne sie bleibt die Zeile auf dem Gerät leer, und die
Einstellungen sagen, welcher Datenbereich aus ist. Eine Zeile bleibt auch leer, solange der PC nichts zu zeigen hat
(kein Wetterstandort, kein Termin in den nächsten sieben Tagen): Es wird nichts geraten. Das Gerät fragt den PC alle 15
Minuten nach dem Wetter und alle 5 Minuten nach den Terminen (war die Verbindung gerade weg, sobald sie wieder da ist),
und nur, solange der Bildschirmschoner zu sehen ist; das zuletzt bekommene Wetter steht sofort da. Die Termine
beantwortet der PC ohne Kalender-Widget auf dem Dashboard des Geräts nur für die Ansicht **Standby** und für ein Layout,
dessen Uhr-Bildschirmschoner **Nächster Termin** zeigt.

## Die EmberDeck-App (Android)

Die EmberDeck-App ist eine kleine Android-App von EmberDeck selbst und der Weg, EmberDeck unter Android zu nutzen. Sie
zeigt die Handy-Seite im Vollbild, ohne die Leisten eines Browsers. EmberDeck installiert sie **einmal per USB-Kabel**;
danach läuft sie **über dein WLAN**, ohne neue Kopplung. iPhone und iPad nutzen die Seite weiter als Home-Bildschirm-App
(Apple bietet keinen vergleichbaren Weg); bis auf die eigenen Extras der App ist dort alles so gebaut, dass es gleich
funktioniert (vor einem Release in der Safari-Engine geprüft). Die App ist bisher nur im Android-Emulator ausprobiert,
noch nicht auf einem echten Handy, mit Google Play Protect oder mit Installationssperren der Hersteller.

**Schon früher in einem Android-Browser gekoppelt?** Dieses Gerät läuft unverändert weiter, mit seinen Rechten und
seinem Layout. Es zeigt einen ruhigen Hinweis auf die App, der nach dem Schließen wegbleibt. EmberDeck installiert die
App auf so einem Handy nie ungefragt: Der USB-Assistent bietet **App installieren** an. Die App ist dann ein eigenes
Gerät; entferne den alten Eintrag des Browsers unter **Handy & Tablet → Gerät → Einstellungen → Gerät → Gerät
entfernen**, wenn du ihn nicht mehr nutzt.

**Was die App anders macht:**

- **Vollbild**, die Systemleisten bleiben verborgen, bis du vom Rand wischst.
- **Die Zurück-Taste schließt zuerst, was offen ist:** ein Blatt (**+N**, Details eines Widgets), einen Dialog darüber,
  die Erklärung eines nicht freigegebenen Widgets, den ganzen Text einer KI-Anfrage, das Geräte-Blatt oder die
  geöffnete Audio-Insel, das oberste zuerst. Erst wenn nichts offen ist, sagt sie **Zum Beenden noch einmal drücken**;
  ein zweiter Druck binnen 2 Sekunden beendet die App. Eine Seite kann dich nicht in der App festhalten: Nach drei
  Drücken, die nur etwas geschlossen haben, ohne Berührung dazwischen, kommt Zurück direkt zu dieser Frage. Im Browser
  schließt Zurück zuerst ein offenes Blatt, danach gilt das Zurück des Browsers.
- **Der Bildschirm bleibt an**, per Kabel und über WLAN, solange die App mit dem PC verbunden ist ([die
  Regel](#bildschirm-wach-halten)); die Ausrichtung, die das Layout des Geräts vorgibt, hält die App selbst (kein Hinweis
  zum Drehen), und **Nacht abdunkeln** senkt die echte Helligkeit. Die eigenen Bildschirme der App geben die Helligkeit an das System zurück und lassen das Display ausgehen:
  **PC nicht erreichbar** hält es 3 Minuten an, danach gilt die normale Bildschirm-Zeitsperre des Handys (Handy antippen
  weckt es, die App verbindet sich neu), und der Einrichtungsbildschirm und **Android System WebView ist zu alt** halten
  es nie an.
- **Ein Gerät für Kabel und WLAN.** Die App bewahrt ihre Kopplung im eigenen Speicher auf, nicht je Seitenadresse. Am
  Kabel nutzt sie das Kabel; ohne Kabel die WLAN-Adresse des PCs, die EmberDeck ihr über das Kabel gegeben hat (nur eine
  private Adresse). War das Heimnetz in diesem Moment nicht bereit oder bekommt der PC später eine neue Adresse, gibt
  EmberDeck sie weiter, sobald die App das nächste Mal am Kabel offen ist, ohne neue Kopplung. Am PC ist sie ein Gerät
  mit einem Satz Rechte. Wieder eingestecktes Kabel schaltet ohne neue Kopplung zurück. Über WLAN ist die Verbindung
  unverschlüsselt, wie im Browser. Seit App 1.1 lernt sie außerdem die **Adresse für unterwegs** des [Fernzugriffs über
  ein privates VPN](remote-access.md#on-the-phone) selbst vom PC und versucht sie nach Kabel und WLAN, mit derselben
  Kopplung.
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

**Installieren.** Verbinde das Handy wie unter [Android per USB](#android-per-usb) per USB-Kabel. Während du ein Handy
koppelst, im Kopplungsdialog oder in der ersten Einrichtung, installiert EmberDeck die App von selbst, einmal je Handy
(manche Handys fragen vorher; am Handy bestätigen). In den Einstellungen wartet es auf deinen Klick: Dort bietet der
Schritt **EmberDeck-App** des Assistenten **App installieren** an, damit ein Handy, das am PC nur lädt, nichts ungefragt
bekommt. Scheitert eine Installation, nennt der Schritt den Code, und du kannst es erneut versuchen. **Öffnen und
koppeln** startet die App dann mit einem Einmal-Geheimnis: Sie koppelt sich von selbst, und den Vergleichscode
bestätigst du wie immer am PC (**Die App ist am Handy geöffnet. Koppelt sie sich, fragt der PC gleich nach dem
Vergleichscode: erst bestätigen, wenn er auf beiden Bildschirmen gleich ist.**). Der Kopplungsdialog zeigt
**EmberDeck-App (USB-Kabel)**. Hat das Handy schon eine EmberDeck-App mit anderer Signatur, bietet der Assistent nach
einer Rückfrage **Andere App entfernen und neu installieren** an; die Kopplung auf dem Handy geht dabei verloren.

### Aktualisieren

Die App wird **nur per USB-Kabel** installiert und aktualisiert – nie über das WLAN und nie von selbst aus dem Internet.
Bringt ein EmberDeck-Update eine neuere App mit, sagt die App das auch im WLAN und unterwegs: **Eine neue App-Version
ist da. Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an) …** Die alte App läuft bis dahin weiter.
**Hinweis schließen** blendet den Hinweis aus, bis die App neu geöffnet wird; nach dem Update verschwindet er von
selbst. Die Einstellungen des Geräts am PC sagen dasselbe, bis die App nach dem Update einmal offen war. Sie sagen auch,
wenn dort **USB-Verbindung erlauben** aus ist oder das Android-Werkzeug fehlt, denn dann bewirkt das Anstecken nichts.

Was am Kabel passiert, hängt am Schalter **App automatisch aktualisieren** (standardmäßig an, unter den Schritten des
Assistenten):

- **An:** EmberDeck spielt die neue Version auf, sobald das Handy am Kabel hängt, und startet die App wieder, wenn sie
  offen war.
- **Aus:** Wähle am PC **App aktualisieren**, in den Einstellungen des Geräts oder im USB-Assistenten.

Für das Update muss USB-Debugging an sein; schalte es danach wieder ab. Ein gescheitertes Update einer Version wird je
Handy einmal versucht; **App aktualisieren** oder **App installieren** versucht es erneut. Das automatische Update
installiert nie eine fehlende App; das passiert nur beim Koppeln oder nach deinem Klick (siehe oben). Vor jeder
Installation prüft EmberDeck die App-Datei gegen eine in EmberDeck eingebaute Prüfsumme.

### Nach einer Kabel-Lücke

War das Kabel ab oder hat etwas anderes als EmberDeck darauf geantwortet, kann sich die App einmal neu starten, sobald
das Kabel wieder geht (kurz schwarzer Bildschirm). Eine Kopplung, die beim Abziehen lief, startest du am PC neu
(**Öffnen und koppeln**); führt der PC das Gerät schon, obwohl das Handy keine Kopplung hat, entferne den Rest unter
**Handy & Tablet → Gerät → Einstellungen → Gerät → Gerät entfernen**. Ein am PC entferntes Gerät zeigt am Kabel
`E-APP-CABLE-PROOF`; **Öffnen und koppeln** koppelt es neu. Hat die App das Kabel schon benutzt, startet sie sich vor
einem neuen **Öffnen und koppeln** ebenfalls einmal neu und leert ihren Zwischenspeicher: So kommt die Kopplungsseite
frisch über das Kabel.

### Mitteilungen des Handys am PC

Seit App 1.2 kann der PC zeigen, was auf dem Handy ankommt. Das ist aus, bis du dreimal Ja sagst: am PC (das Recht
**Mitteilungen dieses Handys zeigen** des Geräts), auf dem eigenen Bildschirm der App **Mitteilungen am PC** und auf der
Seite von Android, die fragt, ob EmberDeck Mitteilungen lesen darf. Zum Bildschirm der App kommst du über das Menü unten
links auf der Seite: **Mitteilungen am PC zeigen**.

<p align="center"><img src="media/widget-phone.webp" width="70%" alt="Das Widget „Vom Handy“ am PC: eine Nachricht von der Familie, eine von einem Paketdienst und drei Fotos, die am PC sind (Demowerte, englische Oberfläche)"></p>

- **Du wählst die Apps**; am Anfang ist keine gewählt. Zuerst geht nur der Name der App an den PC; **Absender und Text**
  wählst du selbst. Lautlose Mitteilungen gehen nur, wenn du **Auch lautlose** einschaltest.
- **Was auf dem Handy bleibt:** Einmalcodes und Passwörter, alles von Apps, deren Name sagt, dass sie für Codes oder
  Passwörter da sind, dein Arbeitsprofil, Musik, Anrufe und andere laufende Anzeigen, was eine App als geheim oder nur
  für dieses Handy kennzeichnet, und was du in Androids Einstellungen für eine einzelne App auf dem Sperrbildschirm
  ausblendest. Codes erkennt die App an Wörtern: Einer kann durchrutschen, und eine harmlose
  Nachricht kann zurückbleiben. Eine App für Codes oder Passwörter, die nur einen Markennamen trägt, sieht in der Liste
  aus wie jede andere: Wähle sie nicht.
- Alles geht **verschlüsselt** an den PC, über das Kabel, das WLAN oder das private VPN, auch bei geschlossener App. Im
  Mobilfunk versucht die App die WLAN-Adresse des PCs nicht. Die App hebt nichts auf: Was du liest oder wegwischst,
  verschwindet auch am PC, und was du weggewischt hast, während der PC aus war, kommt nie an.
- **Es gilt für einen PC.** Koppelst du das Handy mit einem anderen PC oder vergisst du die Kopplung, ist es wieder aus,
  und die Auswahl der Apps ist weg.
- **Ausschalten** geht auch ohne den PC: Ist er nicht erreichbar, führt **PC nicht erreichbar** zum selben Bildschirm.
  Was schon auf dem PC steht, verschwindet dort, sobald dein Handy ihn wieder erreicht, spätestens nach 24 Stunden.

Am PC stehen sie auf der Karte **Vom Handy**. Eine neue erscheint außerdem als ruhige Meldung von EmberDeck, ohne Ton, aber
nicht, solange **Nicht stören** an ist oder ein Spiel läuft. Löschst du eine am PC, bleibt sie auf dem Handy.

Der Bildschirm sagt, wie es steht, zum Beispiel, dass das Recht am PC noch aus ist. Ist der Schalter auf der Seite von
Android grau, öffne die App-Info von EmberDeck, tippe oben rechts auf das Menü und wähle **Eingeschränkte Einstellungen
zulassen**; hat EmberDeck die App über das Kabel installiert, ist das nicht nötig. Android 10 erlaubt es auf Handys mit
wenig Arbeitsspeicher nicht.

### Dateien vom Handy an den PC

**Teilen → An den PC** schickt Fotos, Videos und andere Dateien aus jeder App an den gekoppelten PC, auch wenn die Seite
von EmberDeck zu ist. Die App zeigt erst Namen und Größen und sendet erst nach einem Tipp auf **Senden**. Nach einer
kurzen Unterbrechung geht es von selbst weiter, und **Am PC angekommen** steht erst da, wenn der PC bewiesen hat, dass
er jedes Byte hat. Lass das Fenster bis dahin offen. Das Gerät braucht das Recht, Dateien zu senden. Links und bloße
Texte sind keine Dateien, dafür wird EmberDeck nicht angeboten. Auf der Seite öffnet sich wie im Browser die Fotoauswahl
oder die Dateiauswahl von Android. Im WLAN sind Dateien nicht verschlüsselt, wie alles andere dort; am Kabel bleiben sie
zwischen Handy und PC.

### Was die App am Handy darf

Sie fragt nur nach dem Netzwerk und seinem Zustand (Android-Berechtigungen **Internet** und Netzwerkstatus). Das Lesen
von Mitteilungen gehört nicht dazu: Das erlaubst nur du, in den Einstellungen von Android. Von deinen Dateien sieht sie
nur, was du auswählst oder teilst. Die Namen der Apps in deinem App-Menü sieht sie, damit du wählen kannst; die Liste
verlässt das Handy nie. Sie lädt
nichts als die eigene Seite des PCs (am Kabel `http://127.0.0.1:<Port>`, nie über den Namen `localhost`; im WLAN eine
private Adresse; unterwegs die Adresse oder der `.ts.net`-Name des PCs in deinem privaten VPN), schaltet die
Safe-Browsing-Abfragen und Nutzungsdaten der WebView ab, und nichts von ihr wird gesichert oder auf ein anderes Handy
übertragen. Der Kopplungsschlüssel liegt im eigenen Speicher der App, nie im Speicher der Seite. EmberDeck öffnet sie
über einen Eingang, den nur die adb-Shell starten kann; eine andere App am Handy kann ihr also keine Adresse und keinen
Kopplungscode unterschieben. Am Kabel gibt die App der Seite ihren Schlüssel erst, nachdem EmberDeck mit dem Schlüssel
dieses Geräts bewiesen hat, dass es wirklich der PC am anderen Ende ist. Einzelheiten im
[Bedrohungsmodell](security/THREAT_MODEL.md); was die App speichert, in
[Datenschutz](PRIVACY.de.md#handy-und-tablet-freiwilliger-lokaler-server).

### Die Codes der App

**Es klappt nicht?** hat unter **Was siehst du am Handy?** den Punkt **Die EmberDeck-App (Android)**, mit dem Code, den
die App zeigt. Die Codes und wo sie erscheinen (der eigene Bildschirm der App oder der PC: USB-Assistent und **Es
klappt nicht?**):

| Code | Angezeigt | Bedeutung | Was tun |
| --- | --- | --- | --- |
| `E-APP-MISSING` | PC | Diese EmberDeck-Installation enthält die App nicht, oder ihre Datei ist beschädigt. | EmberDeck am PC neu installieren; deine Einstellungen bleiben. |
| `E-APP-INSTALL-RESTRICTED` | PC | Das Handy erlaubt keine Installation per USB. | Xiaomi, Redmi und Poco: Entwickleroptionen → **Über USB installieren** einschalten. Samsung: **Auto Blocker** ausschalten (Einstellungen → Sicherheit und Datenschutz). Dann erneut installieren. |
| `E-APP-INSTALL-VERIFY` | PC | Google Play Protect hat die Installation abgelehnt. | Am Handy **Trotzdem installieren** wählen, oder in den Entwickleroptionen **Über USB installierte Apps überprüfen** ausschalten. Dann erneut installieren. |
| `E-APP-INSTALL-SIGNATURE` | PC | Eine andere EmberDeck-App mit anderer Signatur ist installiert. | Entfernen (**Andere App entfernen und neu installieren**); die Kopplung auf dem Handy geht verloren. |
| `E-APP-INSTALL-ANDROID` | PC | Das Android des Handys ist älter als 10. | Gibt es für das Handy ein Android-Update, danach erneut versuchen; sonst ein anderes Gerät verwenden. |
| `E-APP-INSTALL-STORAGE` | PC | Auf dem Handy ist zu wenig Speicher frei. | Speicher freigeben, dann erneut installieren. |
| `E-APP-INSTALL-TIMEOUT` | PC | Am Handy kam binnen 2 Minuten keine Bestätigung. | Display einschalten, die Abfrage am Handy bestätigen und erneut installieren. |
| `E-APP-INSTALL-FAILED` | PC | Android hat die App nicht installiert und keinen genaueren Grund genannt. Ein Handy mit einer neueren App als dieses EmberDeck behält sie: Der Schritt sagt dann **Sie ist neuer als die mitgelieferte.** | Kabel prüfen, das Handy entsperren und erneut versuchen. |
| `E-APP-UNREACHABLE` | App-Bildschirm, PC | Die App bekam weder über das Kabel noch über das WLAN eine Antwort. | Läuft EmberDeck? Kabel und USB-Weiterleitung prüfen, und ob Handy und PC im selben WLAN sind. |
| `E-APP-CABLE-PROOF` | App-Bildschirm, PC | Am USB-Kabel hat etwas geantwortet, das sich nicht als EmberDeck auf diesem PC ausweisen konnte (oder der PC kennt dieses Gerät nicht mehr). | Kabel neu verbinden, oder die App über EmberDeck mit **Öffnen und koppeln** öffnen. |
| `E-APP-HTTP` | App-Bildschirm, PC | EmberDeck auf dem PC hat die Seite für dieses Handy abgelehnt (mit dem HTTP-Status). | Siehe [Fehlercodes](#fehlercodes) und **Es klappt nicht?** am PC. |
| `E-APP-WEBVIEW-OLD` | App-Bildschirm, PC | Das Android System WebView des Handys ist älter als 122. | Im Play Store **Android System WebView** (und Chrome) aktualisieren (**Play Store öffnen**), dann die App neu öffnen. |
| `E-APP-RENDERER` | PC | Die Anzeige der App ist abgestürzt; die App hat sie von selbst neu gestartet (ohne eigenen Bildschirm). | Die App schließen und neu öffnen; kommt es wieder vor, das Android System WebView aktualisieren. |
| `E-APP-NOTICE` | App-Bildschirm, PC | EmberDeck am PC konnte die Mitteilungen der App zweimal nicht lesen; die App sendet vorerst keine. | Handy anstecken, damit die App aktualisiert wird, dann in der App **Mitteilungen am PC** aus- und wieder einschalten. |

**Es klappt nicht?** am PC kennt jeden Code dieser Tabelle mit seinen Schritten: einen am Handy abgelesenen Code unter
**Fehlermeldung mit Code** wählen; die Installationscodes nennt der PC selbst. Ohne PC-Adresse zeigt die App
**Mit dem PC verbinden** (ohne Code).

## Android per USB

**Einstellungen → Handy & Tablet → Per USB (Android)** bringt die EmberDeck-App auf ein Android-Handy oder -Tablet und
koppelt sie. Die App läuft auch am Kabel, zum Beispiel ohne gemeinsames WLAN. Die ganze Handy- und Tablet-Anzeige ist
**freiwillig und standardmäßig aus**; nutzt du sie, ist **USB-Verbindung erlauben** von Anfang an **eingeschaltet**. Das
allein lädt nichts: Googles Werkzeug (`adb`) kommt erst nach deinem Klick.

Mit dem Kabel öffnet EmberDeck einen privaten Weg vom Handy zum PC (`adb reverse`, nur am Handy selbst erreichbar).
Die App nutzt dann `http://127.0.0.1:47823`, und die Verbindung nutzt dein WLAN gar nicht. **Das gilt nur für
Android: Ein iPhone lässt sich nicht per Kabel anbinden, nur per WLAN.**

**Schon früher im Browser per USB gekoppelt?** Dieses Gerät läuft unter `http://127.0.0.1:47823` weiter, solange das
Kabel steckt. Noch ältere Kopplungen unter `http://localhost:47823` laden nicht mehr: Richte stattdessen die App ein und
entferne das alte Gerät unter **Handy & Tablet → Gerät → Einstellungen → Gerät → Gerät entfernen**: Sein Schlüssel
bleibt im Browser unter der alten Adresse, die nicht mehr EmberDeck gehört, und eine andere App auf dem Handy könnte ihn
dort lesen.

**Der Assistent.** Er steht unter **Einstellungen → Handy & Tablet → Per USB (Android)**, als Live-Checkliste, die von
selbst weitergeht. **Gerät koppeln** und die Einrichtung machen dasselbe Schritt für Schritt, siehe [Mit Android-Handy
oder -Tablet](#mit-android-handy-oder--tablet).

<p align="center"><img src="media/remote-settings-usb.webp" width="80%" alt="Einstellungen, Abschnitt Per USB (Android): USB-Verbindung erlauben eingeschaltet, Hinweis auf Googles Lizenzbedingungen, Zustand „Bereit für ein Android-Gerät am USB-Kabel“ und die Checkliste mit allen Schritten abgehakt, im letzten die Meldung, dass Demo-Pixel per USB verbunden ist (Demowerte, englische Oberfläche)"></p>

1. **Android-Werkzeug (adb)**: EmberDeck sucht `adb` – einen früher gewählten Ordner oder den eigenen Download, das SDK
   von Android Studio (auch `ANDROID_HOME`, `ANDROID_SDK_ROOT`), Installationen über winget, scoop oder Chocolatey
   (platform-tools oder scrcpy), dann `PATH`. Findet es keins, lädt **Android-Werkzeug laden (von Google, ca. 8 MB)**
   Googles Android SDK Platform-Tools unter Googles [Lizenzbedingungen](https://developer.android.com/studio/terms);
   dasselbe tut es, wenn du **USB-Verbindung erlauben** von Hand einschaltest. EmberDeck lädt sie nur von
   `dl.google.com`, vergleicht Größe und Prüfsumme mit Googles Liste, prüft, dass `adb.exe` von Google signiert ist,
   behält nur `adb.exe`, die beiden DLLs und die Lizenzhinweise in seinem Datenordner (`tools\platform-tools`) und merkt
   sich ihre Prüfsummen. Ein Fortschrittsbalken zeigt den Download, **Abbrechen** stoppt ihn, ein Fehler sagt, warum
   (offline, Prüfsumme, Signatur …), mit **Erneut versuchen**; nichts halb Geladenes bleibt liegen. EmberDeck lädt nie
   etwas ohne deinen Klick und liefert die Werkzeuge nicht mit.
2. **Handy per USB-Kabel verbinden**: am Handy Entwickleroptionen und **USB-Debugging** einschalten (die Hinweise für
   Samsung, Google Pixel, Xiaomi/Redmi und andere klappen darunter auf) und ein **Datenkabel** anschließen (ein reines
   Ladekabel reicht nicht). Wird nach 20 Sekunden kein Handy erkannt, nennt der Schritt die üblichen Ursachen und
   verlinkt die USB-Treiberseiten der Hersteller (zum Beispiel Samsungs); EmberDeck installiert keinen Treiber.
3. **Am Handy erlauben**: Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll; tippe auf **Zulassen** (am
   besten mit **Immer von diesem Computer zulassen**).
4. **EmberDeck-App**: **App installieren** bringt eine fehlende App aufs Handy, und **Öffnen und koppeln** startet sie
   mit einem Einmal-Code zum Koppeln (2 Minuten gültig, einmal, nur über das Kabel). Die App koppelt sich ohne
   Eintippen; den Vergleichscode bestätigst du wie immer am PC. Der Schritt sagt, was wirklich passiert ist:
   - **Die App wird am Handy geöffnet …**, dann **Die App ist am Handy geöffnet. …**
   - **Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein Handy, und
     bestätige erst dann.** erscheint erst, wenn eine Kopplung mit dem Einmal-Code genau dieser Öffnung ankommt.
   - **Vom Handy kam noch nichts an. Entsperre es und tippe noch einmal auf „Öffnen und koppeln“.**: Vielleicht ist das
     Handy gesperrt. EmberDeck hat die App schon ein zweites Mal gestartet und die Weiterleitung neu eingerichtet;
     antwortet die App doch noch, geht der Schritt von selbst weiter.
   - **EmberDeck hat die App gerade abgewiesen (Grund: …).** mit dem Grundcode, siehe [Fehlercodes](#fehlercodes), oder
     dass sich die App nicht öffnen ließ.

   **Es klappt nicht? Hilfe für das USB-Kabel** unter der Checkliste öffnet [Es klappt nicht?](#es-klappt-nicht) für das
   Kabel.
5. **Fertig**: Das Gerät ist per USB verbunden, und der Schritt sagt, wann du das Kabel abziehen kannst. **Hier am PC
   zuerst zeigen** und der Schalter **Programme und Shortcuts starten** lassen sich gleich dort ändern.

Die EmberDeck-App ist ein Gerät für Kabel und WLAN. Unter den Schritten erscheint **App automatisch aktualisieren**,
sobald ein Handy am Kabel die App nehmen kann oder ein gekoppeltes Gerät sie hat. Der Abschnitt listet außerdem jedes
Gerät, das `adb` sieht – **verbunden**, **Am Handy erlauben**, **offline**, **Nur per USB-Kabel.** (ein über das Netz
gekoppeltes Gerät) – und ob die Weiterleitung aktiv ist. **Erweitert: eigenes adb verwenden** enthält **adb-Ordner
wählen** für ein eigenes `adb`; seine Dateien werden per Prüfsumme geprüft, und ändern sie sich, sagt EmberDeck das und
startet nichts, bis du den Ordner erneut wählst. Trifft EmberDecks eigene Kopie auf einen neueren `adb`-Server eines
anderen Werkzeugs, lädt **Werkzeug aktualisieren** die aktuelle Version auf demselben Weg.

Die Einstellungen eines verbundenen Geräts zeigen **per USB** oder **WLAN (unverschlüsselt)**, bei der EmberDeck-App mit
**(App)**. Programme starten geht über WLAN ebenso wie per Kabel, siehe [Programme vom Handy
starten](#programme-vom-handy-starten).

Bitte beachten:

- **Schalte USB-Debugging nach dem Gebrauch wieder ab** und für ein App-Update kurz wieder ein (und lass es nicht an
  einem Handy, das du verlieren könntest). Mit eingeschaltetem USB-Debugging könnte eine Person am PC das Handy über das
  Kabel steuern.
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
- **Ein früher im Browser am Kabel gekoppeltes Gerät:** Solange keine Weiterleitung steht (Kabel ab, USB-Modus aus),
  könnte eine andere App auf dem Handy unter `http://127.0.0.1:47823` eine eigene Seite ausliefern, den dort im Browser
  gespeicherten Geräteschlüssel lesen und sich später über das Kabel als dieses Gerät anmelden. Sie kann dann, was das
  Gerät darf – mit allen Rechten also auch Shortcuts und Skripte starten, PC-Aktionen, PC-Steuerung, Discord und
  KI-Freigaben; der PC hinterlässt dabei nur eine Zeile im Protokoll, und das meiste davon läuft nur bei entsperrtem PC.
  Schränke die Rechte eines solchen Geräts ein oder ersetze es durch die App, und entferne ein Gerät, dem du nicht mehr
  traust, am PC. Die **EmberDeck-App** hat diese Lücke nicht: Sie gibt ihren Schlüssel einer Seite am Kabel
  erst, nachdem EmberDeck sich mit dem Schlüssel dieses Geräts ausgewiesen hat. Einzelheiten im
  [Bedrohungsmodell](security/THREAT_MODEL.md).
- Die Deinstallation von EmberDeck entfernt auch den ganzen Ordner `tools` im Datenordner (die geladenen Werkzeuge,
  auch einen abgebrochenen Download).
- Die EmberDeck-App (Installieren, Öffnen, Koppeln, Kabel und WLAN) ist in einem Android-Emulator ausprobiert; ein
  echtes Android-Handy und Googles echter Download noch nicht. Der Download ist mit automatischen Tests und einem
  nachgestellten Download-Server geprüft.

## Es klappt nicht?

**Es klappt nicht?** ist die Hilfe am PC für ein Handy oder Tablet, das sich nicht verbindet. Du findest sie unter
**Einstellungen → Handy & Tablet**, unter dem USB-Assistenten (**Es klappt nicht? Hilfe für das USB-Kabel**), im
Kopplungsdialog, in Einrichtungsschritten, die nicht weiterkommen, und im Fenster **Handy & Tablet**, wenn etwas nicht
stimmt. Hat ein Handy zuletzt einen Startfehler gemeldet, sagt dieses Fenster **Ein Gerät kam zuletzt nicht durch.
EmberDeck kann prüfen, woran es liegt.**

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
   Knopf: **Firewall freigeben**, **Netzwerk in Windows öffnen**, **Netzwerkadapter wählen**, **USB-Assistent öffnen**,
   **Kopplung neu starten** (iPhone und iPad), **Adresse zum Abtippen anzeigen**, **App installieren**,
   **Unterwegs-Einstellungen öffnen**, **Firewall für VPN freigeben** oder **Erneut prüfen**. Was der PC nicht sehen
   kann, etwa ein Gäste-WLAN oder eine Isolation im Router, ist mit **Bitte prüfen** markiert. Bei Android führen die
   Schritte zur EmberDeck-App und zum USB-Assistenten, nie in einen Browser. Die Hilfe schaltet das USB-Kabel nie selbst
   ein: Ist es aus, führt sein Schritt zum USB-Assistenten, wo der Schalter **USB-Verbindung erlauben** sagt, was
   EmberDeck dann von Google lädt.
5. Hilft nichts davon: **Problem melden** erstellt einen Bericht ohne persönliche Daten ([so funktioniert
   es](troubleshooting.md#reporting-a-problem)). Er enthält die Prüfungen, die Abweisungen des Servers und die
   Startmeldungen der Handys als feste Codes und für die EmberDeck-App ihren Zustand, die Versionen von App und WebView
   und ihre Codes.

### Diagnose am Handy

Jeder Startfehler-Hinweis am Handy hat **Diagnose anzeigen**, und die Adresse der Seite mit `#diag` am Ende (zum
Beispiel `http://<Adresse des PCs>:47823/#diag`) öffnet dieselbe Ansicht. Sie zeigt Browser und Version, **Browser
aktuell genug**, ob sie **Vom Home-Bildschirm geöffnet** wurde, die Größe von Seite und Bildschirm, die **Freien
Ränder**, **Sicherer Kontext** (**nein (im WLAN normal)**), USB-Kabel oder WLAN, ob die **Verbindung zum PC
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
| Mesh-WLAN mit mehreren Subnetzen | Bekommen Handy und PC Adressen aus verschiedenen Bereichen, reichen Firewall-Regel (nur lokales Subnetz) und Server nicht hinüber. Verbinde beide mit demselben Router bzw. Knoten, oder nutze die Android-App am USB-Kabel. |
| Mobile Daten | Das Handy muss das WLAN deines Heimnetzes nutzen; der PC ist aus dem Internet absichtlich nicht erreichbar. Unterwegs erreicht der freiwillige [Fernzugriff über ein privates VPN](remote-access.md) den PC, ohne ihn ins Internet zu öffnen. |
| **Adresse geändert** | Der Server hört an einer Adresse. Bekommt der PC eine neue, startet der Server von selbst an der neuen Adresse, aber gekoppelte Handys suchen noch die alte. **iPhone und iPad:** das EmberDeck-Symbol löschen und neu koppeln; ein Symbol behält die Adresse, mit der es entstanden ist. **Android-App:** das Handy einmal per USB anstecken und die App öffnen, dann bekommt sie die neue Adresse ohne neue Kopplung. Das Fenster **Handy & Tablet** und die Einstellungen sagen es. Eine feste Adresse für den PC im Router vermeidet das. |
| **Kein WLAN oder LAN gefunden** | EmberDeck nutzt nur private Adressen echter Netzwerkadapter, nie virtueller (Hyper-V, WSL, Docker, VPN). Teilt der PC seine Netzwerkkarte über einen externen Hyper-V-Switch, liegt seine Adresse auf einem virtuellen Adapter, und EmberDeck findet keine; das ist eine bekannte Grenze. |
| Das iPhone koppelt nicht | Koppele in der Home-Bildschirm-App, mit einem Foto des QR-Codes oder dem getippten kurzen Code, nicht im Browser. Siehe [Mit iPhone oder iPad](#mit-iphone-oder-ipad). |
| Safari warnt vor einer nicht sicheren Verbindung | Im Heimnetz gibt es kein HTTPS, deshalb ist das bei EmberDecks Adresse normal. Dort trotzdem fortfahren, in fremden Netzen nicht. |
| **Dieser Code gehört zu einer anderen Adresse** | Das Symbol entstand mit einer anderen Adresse des PCs, oder der Code gehört zu einem anderen PC. Lösche das Symbol und scanne den Code mit der Kamera-App. |
| Das Handy wird dunkel | Siehe [Bildschirm wach halten](#bildschirm-wach-halten). |
| Der Port ist belegt oder reserviert | Solange kein Gerät gekoppelt ist, nimmt EmberDeck von selbst einen freien Port. Mit einem gekoppelten Gerät oder einem selbst eingetippten Port behält es ihn, nennt, wer ihn benutzt, und macht von selbst weiter, sobald er frei ist. **Freien Port nehmen** in **Einstellungen → Handy & Tablet** nimmt einen anderen: Gib danach die Firewall-Regel erneut frei (**Freigeben**: die Regel gilt für einen Port) und koppele die Geräte neu. Ist nur das USB-Kabel oder nur Tailscale betroffen, steht das in diesem Teil der Einstellungen, und das WLAN läuft weiter; ein anderer Port würde es anhalten, bis du die Firewall neu freigibst. |
| USB: **Am Handy erlauben** | Das Handy fragt, ob es USB-Debugging von diesem PC erlauben soll. Bestätige dort (**Immer zulassen**). Erscheint gar nichts: ein Datenkabel nutzen und prüfen, ob USB-Debugging an ist. |
| USB: schon ein `adb` in anderer Version | Ein anderes Werkzeug (zum Beispiel Android Studio) betreibt einen eigenen `adb`-Server. Schließe es oder wähle mit **adb-Ordner wählen** dessen `adb`-Ordner; bei EmberDecks eigener Kopie lädt **Werkzeug aktualisieren** die aktuelle. |
| USB: Handy wird nicht erkannt | Datenkabel nutzen, prüfen, ob USB-Debugging an ist, einen anderen USB-Anschluss versuchen. Manche Hersteller brauchen ihren USB-Treiber (der Assistent verlinkt die Treiberseiten nach 20 Sekunden). |
| Die EmberDeck-App zeigt **PC nicht erreichbar** | Weder Kabel noch WLAN noch die Adresse für unterwegs antworten. Läuft EmberDeck am PC? Am Kabel: **USB-Verbindung erlauben** am PC an und die Weiterleitung aktiv; im WLAN: dasselbe Netz; unterwegs: Tailscale am Handy verbunden und **Auch unterwegs erreichbar** ([Fernzugriff](remote-access.md)) am PC an. Die App versucht es alle 5 Sekunden erneut. Siehe [Die Codes der App](#die-codes-der-app). |
| Die EmberDeck-App wird kurz schwarz | War das Kabel ab oder hat etwas anderes darauf geantwortet, startet die App einmal neu, bevor sie das Kabel wieder nutzt. Eine Kopplung, die dabei lief, mit **Öffnen und koppeln** neu starten. |
| Das Display geht aus, während die App **PC nicht erreichbar** zeigt | Gewollt: Die eigenen Bildschirme der App halten das Display höchstens 3 Minuten an, danach gilt die Zeitsperre des Handys. Handy antippen weckt es; die App verbindet sich von selbst neu. |
| Zurück schließt ein Blatt statt der App | Gewollt: Zurück schließt zuerst, was über der Seite offen ist. Ist nichts offen, sagt es **Zum Beenden noch einmal drücken**. |
| Die EmberDeck-App lässt sich nicht installieren | Der Assistent nennt den Code (`E-APP-INSTALL-…`) und was zu tun ist, siehe [Die Codes der App](#die-codes-der-app). |
| Ein Android-Browser zeigt **EmberDeck-App für Android** statt der Kopplung | Gewollt: Ein neues Android-Gerät nutzt die App. Wähle am PC **Gerät koppeln** und dann dein Android-Gerät, siehe [Mit Android-Handy oder -Tablet](#mit-android-handy-oder--tablet). |

### Fehlercodes

Das Handy zeigt auf seinem Hinweis einen Startcode (**Code: …**); eine abgewiesene Seite zeigt einen Grundcode
(**Grund / Reason: …**). Wähle den Code in **Es klappt nicht?** unter **Fehlermeldung mit Code**, dann bekommst du die
Schritte dazu. Ein Starthinweis (`E-BOOT-…`, `E-BROWSER-OLD`) entfernt den Einmal-Code eines QR-Links aus der Adresse,
damit er nicht im Browserverlauf bleibt; nach **Neu laden** den QR-Code noch einmal scannen oder mit dem kurzen Code
koppeln.

| Code | Was das Handy sagt | Bedeutung | Was tun |
| --- | --- | --- | --- |
| `E-BOOT-ERROR` | **EmberDeck konnte nicht starten.** | Die Seite ist angekommen, aber ihr Start ist im Browser gescheitert. | Neu laden. Hilft das nicht: Browser aktualisieren und Werbeblocker oder Datensparmodus für die Seite ausschalten; unter Android die [EmberDeck-App](#die-emberdeck-app-android) nutzen. |
| `E-BOOT-TIMEOUT` | **EmberDeck lädt nicht.** | Die Seite kam an, ihre Dateien aber nicht binnen 15 Sekunden; meist ist die Verbindung schwach oder hängt. Oder der Browser hatte die Seite behalten, und der PC antwortet nicht. Startet die Seite doch noch, erfährt der PC nichts davon. | Neu laden. Im WLAN: Handy und PC im selben WLAN, näher an den Router. Per Kabel: Kabel steckt, **USB-Verbindung erlauben** am PC an. Läuft EmberDeck? |
| `E-BROWSER-OLD` | **Dieser Browser ist zu alt für EmberDeck.** Auf iPhone und iPad: **Das System dieses Geräts ist zu alt für EmberDeck.** | Dem Browser fehlt, was die Seite braucht, oder er kann ihre Dateien nicht lesen. Auf iPhone und iPad hängt jeder Browser am System. | iPhone und iPad: auf iOS bzw. iPadOS 17 oder neuer aktualisieren (**Einstellungen → Allgemein → Softwareupdate**) und neu laden. Ein Gerät, das sich nicht auf Version 17 aktualisieren lässt, etwa ein iPad, das bei iPadOS 15 endet, kann EmberDeck nicht anzeigen. Andere: Browser aktualisieren (Chrome 122 oder neuer) und neu laden; unter Android die [EmberDeck-App](#die-emberdeck-app-android) nutzen. |
| `E-LOAD-TIMEOUT` | **EmberDeck lädt ungewöhnlich lange.** | Die Hauptdatei des Dashboards ist nach 15 Sekunden noch nicht da; die Seite wartet weiter. Kommt sie doch noch und startet die Seite, erfährt der PC nichts davon (ein langsamer Start ist kein Fehler). | **Neu laden** hilft oft. Im WLAN: Handy und PC im selben Netz, meist ist das WLAN schwach. Am Kabel: Steckt es noch? |
| `E-LOAD-FAILED` | **EmberDeck ließ sich nicht laden. Bitte die Seite neu laden.** | Die Dateien des Dashboards ließen sich nicht laden, auch nachdem die Seite selbst neu geladen hat. | Neu laden. Bleibt es so, ist die Verbindung unzuverlässig: im WLAN das WLAN prüfen, am Kabel das Kabel und **USB-Verbindung erlauben** am PC. |
| `E-INIT-TIMEOUT` | **PC antwortet nicht** | Die Verbindung zum PC steht, aber EmberDeck am PC hat binnen 15 Sekunden keine Daten geschickt. | **Neu verbinden** tippen. Hat der PC gerade erst gestartet, kurz warten; sonst EmberDeck am PC neu starten. |
| `fetch-site` | **EmberDeck hat diese Seite abgewiesen** | Der Browser hat die Seite als Aufruf aus einer anderen App oder Seite gemeldet; das lässt EmberDeck nur für einen echten Seitenaufruf zu. | Adresse von Hand in die Adresszeile des Browsers eintippen. |
| `host-mismatch` (421), `host-missing` | **EmberDeck hat diese Seite abgewiesen** (nur bei 421) | Die Adresse kam in anderer Form an als erwartet, zum Beispiel ein anderer Name für den PC. | Adresse genau so eintippen, wie EmberDeck sie zeigt. |
| `origin`, `ws-origin`, `api-origin` | **EmberDeck hat diese Seite abgewiesen** oder keine Verbindung | Die Anfrage kam von einer anderen Seite. | Adresse direkt öffnen, nicht aus einer anderen Seite heraus. Browser-Erweiterungen oder ein Proxy am Handy können das ebenfalls auslösen. |
| `revoked` | – | Das Gerät wurde am PC entfernt. | Neu koppeln (Android: **Öffnen und koppeln** im USB-Assistenten). |
| `auth`, `mac` | – | Der Schlüssel des Handys passt nicht zu diesem PC, etwa nach einer Neuinstallation oder auf einem anderen PC. | Neu koppeln (Android: **Öffnen und koppeln** im USB-Assistenten). |
| `rate` | – | Zu viele Versuche in kurzer Zeit. | Eine Minute warten, dann die Seite am Handy neu laden. |
| `busy` | – | Der PC nimmt keine weitere Verbindung an (höchstens 16 zugleich). | Die Seite auf anderen Geräten schließen, kurz warten und neu laden. |

Hilft das nicht: **Einstellungen → Problem melden** ([so funktioniert es](troubleshooting.md#reporting-a-problem)).

## Grenzen

Ehrliche Liste dessen, was diese Funktion nicht kann (auch in [BUGS.md](../BUGS.md)):

- Bisher nur eine Vorabversion auf einem iPhone ausprobiert und der Android-Weg (Kabel und WLAN) und die EmberDeck-App
  in einem Android-Emulator. Noch nicht ausprobiert: ein echtes Android-Gerät (auch mit der App), Samsung Internet,
  iPads, andere Router (Client-Isolation, Mesh), VPNs oder der [Fernzugriff](remote-access.md) mit einem echten Handy.
  Im Emulator war der WLAN-Weg über einen Proxy nachgestellt; der echte Heimnetz-Listener und die Firewall waren dabei
  nicht Teil der Prüfung. Der Rest ist mit automatischen Tests und einem Test-Client geprüft. Rückmeldungen von echten
  Handys und Tablets sind willkommen.
- **Es klappt nicht?** sieht nicht alles: Gäste-WLAN oder Isolation im Router, die Regeln der Firewall eines anderen
  Sicherheitsprogramms und von einer Firma gesetzte Firewall-Regeln (Gruppenrichtlinie) erkennt es nicht; die Hilfe
  markiert sie mit **Bitte prüfen**. Ob der PC in mehreren Netzen hängt, ist eine Schätzung aus den ersten drei Teilen
  der Adressen. Erreicht das Handy den PC gar nicht, zeigt es nur die eigene Seite des Browsers.
- Ein neues Android-Gerät koppelt sich nur in der EmberDeck-App; für die erste Installation braucht es ein USB-Kabel,
  USB-Debugging und Googles Android-Werkzeug am PC. Früher gekoppelte Android-Browser laufen ab etwa Chrome 98 bzw.
  Samsung Internet 18 weiter (ihre Farben stimmen erst ab Chromium 119); die unterstützte Mindestversion bleibt Chrome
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
- **Die Ansichten, der Regler für jede Lautstärke und das Drehen eines Geräts,** während etwas offen ist, sind mit automatischen
  Tests geprüft, auch gegen das echte Programm, und die App vom Home-Bildschirm unter iOS 27 in einem virtuellen iPhone vor den
  letzten Änderungen der Ansichten. Noch nicht ausprobiert auf einem echten Handy oder Tablet.
- **Die direkte Bedienung** ist mit automatischen Tests geprüft (ihr gemeinsamer Gesten-Teil auch mit nachgestellter
  Berührung in der Safari-Engine, WebKit, und in Edge am PC), noch nicht mit dem Finger auf einem echten iPhone, iPad
  oder Android-Gerät. Die Kartengrößen, bei denen ein Widget zwischen seinen Knöpfen und der direkten Bedienung
  wechselt, sind erste Werte; noch nicht alle sind auf dem Prüfstand für die Handy-Passform gemessen.
- Ein Gerät fügt Aufgaben und Notizen hinzu und hakt Aufgaben ab. Ändern, Umbenennen, Sortieren und Löschen gehen nur am
  PC: dort auf der Karte oder in **Handy & Tablet** unter [**Einstellen**](#gerät-gestalten-und-einstellen).
- Der Verlauf der Netzwerk-Karte umfasst nur die Zeit, in der sie zu sehen war.
- Keine Vollbild-Funktion auf dem iPhone; die Bildschirmausrichtung lässt sich unter iOS nicht sperren (nutze die
  Rotationssperre des Systems).
- Ein iPhone lässt sich nur per WLAN anbinden, nicht per Kabel.
- Das Koppeln mit einem Foto des QR-Codes ist auf einem iPhone ausprobiert, noch nicht auf einem iPad. Der Start vom
  Home-Bildschirm bei ausgeschaltetem PC, die Startbilder und die schnellere Rückkehr nach dem Sperrbildschirm sind mit
  automatischen Tests und in der Safari-Engine (WebKit) am PC geprüft, noch nicht auf einem echten iPhone oder iPad.
- HDR am PC vom Gerät aus umzuschalten ist mit nachgestellten Bildschirmen geprüft, noch nicht mit einem echten.
- Die Mitteilungen eines Handys am PC (nur mit der EmberDeck-App) und das Senden von Fotos und Dateien sind im Emulator mit
  Android 15 und mit der Technik der Browser am PC ausprobiert, noch nicht mit einem echten Handy oder Tablet.
- Ein Gerät mit **Programme und Shortcuts starten** startet sofort, was du selbst gebaut hast, auch Skripte, Tastenkürzel und
  mehrere Schritte nacheinander. Nur eine Kachel mit **Jedes Mal fragen** und eine aus einer Datei vor ihrem ersten Start
  fragen, am Gerät. Netzwerkordner starten nie vom Gerät. Beschriftungen, Werte und Datenquellen eines eigenen Widgets (nie
  seine Ziele) erreichen auch ein Gerät ohne dieses Recht, das das Widget dann nur als Platzhalter zeigt. Knöpfe zum Sperren,
  Energiesparen, Abmelden, Neustarten oder Herunterfahren, die es vor 0.36 schon gab, fragen weiter, bis du am PC **Nicht mehr
  fragen** wählst.
- Fenster zwischen Monitoren verschieben, Rückfragen der KI-Agenten, Dateiänderungen und andere Werkzeuge in
  KI-Anfragen, „für diese Sitzung erlauben“ sowie Textkanäle, Nachrichten und Streams von Discord und die Lautstärke von
  Discord selbst bleiben am PC.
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
- Handys und Tablets richtest du nur am PC ein; ein Gerät ändert nie sein eigenes Layout oder seine Einstellungen.
- Das Bild eines Geräts am PC ist eine Zeichnung: EmberDeck kennt seinen Bildschirm, nicht sein Modell. Ecken, Rand und
  Kamera können deshalb etwas anders aussehen als am echten Gerät. Ein vor Version 0.35 gekoppeltes Gerät kann einen
  neutralen Rahmen haben, bis es sich wieder verbindet. Teilt sich EmberDeck den Bildschirm des Geräts mit einer anderen
  App, kann das Bild seinen Teil für den ganzen Bildschirm halten.
- Braucht iOS bzw. iPadOS 17 (empfohlen 18.4) oder Android 10 mit Android System WebView 122. Ein iPhone oder iPad unter
  Version 16.4 kann die Seite gar nicht starten und zeigt `E-BROWSER-OLD`; ab 16.4 bis vor 17 ist es nicht unterstützt
  und nicht getestet.
- `adb` wird nicht mitgeliefert (EmberDeck findet deins oder lädt Googles auf deinen Klick); „Wireless Debugging“ wird
  nicht unterstützt. USB ist in einem Android-Emulator ausprobiert, noch nicht mit einem echten Android-Handy.
- Bis zu 16 Verbindungen zugleich und bis zu 8 Geräte-Layouts. Im Browser kann ein Handy mit mehreren PCs gekoppelt sein
  (getrennt gespeichert je Adresse); die EmberDeck-App kennt einen PC.
- Der Windows-Dialog **Gerät koppeln?** scrollt auf kleinen oder stark skalierten Bildschirmen (seine Knöpfe bleiben
  sichtbar).

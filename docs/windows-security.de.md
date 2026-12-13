# Windows-Sicherheit und EmberDeck

EmberDeck ist kostenlos, quelloffen und wird vor jedem Release von einer automatischen Sicherheitsprüfung kontrolliert,
ist aber **noch nicht mit einem öffentlich vertrauenswürdigen Zertifikat signiert**. An einer dauerhaften Lösung wird
gearbeitet; ein Termin steht noch nicht fest. Bis dahin behandeln manche Windows-Schutzfunktionen EmberDeck wie jedes
andere neue, unsignierte Programm. Diese Seite erklärt, was du sehen kannst, wie du es prüfst und welche Möglichkeiten du
hast. EmberDeck ändert nie selbst eine Windows-Sicherheitseinstellung.

English version: [windows-security.md](windows-security.md)

## Welcher Schutz was macht

| Schutz | Was er mit EmberDeck macht | Was du siehst | Was hilft |
| --- | --- | --- | --- |
| Microsoft Defender SmartScreen | Warnt einmal vor dem ersten Start eines heruntergeladenen Programms | „Der Computer wurde durch Windows geschützt“ | **Weitere Informationen → Trotzdem ausführen** |
| Intelligente App-Steuerung | Blockiert unbekannte Programme ohne vertrauenswürdige Signatur vollständig, jedes Mal | „Die intelligente App-Steuerung hat eine App blockiert …“, kein „Trotzdem ausführen“ | Siehe [Intelligente App-Steuerung](#intelligente-app-steuerung) |
| Microsoft Defender Antivirus | Entfernt Dateien, die er für gefährlich hält (selten ein Fehlalarm) | Ein Hinweis in der Windows-Sicherheit, eine Datei fehlt | Windows-Sicherheit → Schutzverlauf; Fehlalarme an Microsoft melden |
| App Control for Business, AppLocker | Richtlinien einer Organisation (Arbeits- oder Schul-PC) | Meldung, dass eine Richtlinie das Programm blockiert | Die IT-Abteilung fragen |

## Intelligente App-Steuerung

Die Intelligente App-Steuerung (Windows 11, englisch *Smart App Control*) hat drei Zustände, angezeigt in der
Windows-Sicherheit:

- **Ein:** Windows blockiert Programme, die es weder kennt noch an einer vertrauenswürdigen Signatur erkennt. Das kann bei
  EmberDeck den Setup betreffen, einen erneuten Start, den Dienst für CPU-Temperatur und FPS, die Deinstallation und Updates.
- **Auswertung:** Windows beobachtet nur und blockiert noch nichts; es kann sie später selbst einschalten.
- **Aus:** Windows prüft Programme nicht auf diese Weise.

Unter Windows 10 und frühen Windows-11-Versionen gibt es sie nicht. Sie kann sich auch selbst ändern: Auf dem PC des
Entwicklers schaltete ein Neustart für ein Windows-Update die strenge Prüfung ein, und EmberDeck ließ sich erst wieder
starten, als sie aus war. Ein bereits geöffnetes Fenster lief weiter.

### Wenn Windows den Setup blockiert

Die Intelligente App-Steuerung kann den Setup blockieren, bevor EmberDeck etwas erklären kann. Deine Möglichkeiten sind
dieselben wie unten: auf die signierte Version warten oder selbst entscheiden, ob du die Einstellung änderst. Lade
EmberDeck bitte nur von den [Releases](https://github.com/morty8170/EmberDeck/releases) und vergleiche die Datei mit
`SHA256SUMS.txt`.

Startet der Setup, prüft er die Intelligente App-Steuerung selbst. Ist sie ein oder im Auswertungsmodus, zeigt
**Installieren** zuerst einen kurzen Hinweis, was betroffen sein kann, dazu eine eigene **Anleitung** zur Einstellung.
**Trotzdem installieren** fragt in einem kleinen Fenster noch einmal nach und installiert dann; was nicht betroffen ist,
funktioniert normal.

### Zustand prüfen

1. **Windows-Sicherheit** öffnen (Start → „Windows-Sicherheit“) oder in EmberDeck **Windows-Sicherheit öffnen** tippen.
2. **App- & Browsersteuerung** wählen.
3. **Einstellungen für intelligente App-Steuerung** öffnen. Fehlt der Eintrag, bietet Windows sie auf diesem PC gerade
   nicht an.
4. Den Zustand ansehen: Ein, Auswertung oder Aus. Ob du etwas änderst, entscheidest du.

### Bevor du sie ausschaltest

- Ausschalten senkt den Schutz für **alle Programme auf diesem PC**, nicht nur für EmberDeck.
- EmberDeck braucht keinen ausgeschalteten Schutz, um grundsätzlich zu funktionieren; betroffen sind nur die Teile, die
  Windows blockiert.
- **Wieder einschalten** hängt von der Windows-Version ab. Seit dem Update vom April 2026 (Windows 11 24H2 ab Build
  26100.8116, 25H2 ab 26200.8116, 26H1 ab 28000.1896) geht das in der Windows-Sicherheit. Auf älteren Versionen nur durch
  Zurücksetzen oder Neuinstallieren von Windows. Siehe Microsofts
  [Häufige Fragen zur intelligenten App-Steuerung](https://support.microsoft.com/de-de/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions).

## In EmberDeck: Einstellungen → Sicherheit & Kompatibilität

**Einstellungen → Sicherheit & Kompatibilität** zeigt:

<p align="center"><img src="media/settings-security.webp" width="80%" alt="Sicherheit und Kompatibilität mit Demodaten: Windows blockiert den CPU-Sensordienst (bestätigt), EmberDeck starten ist erlaubt"></p>

- **EmberDeck-Teile:** ob Windows jeden Teil starten lässt (EmberDeck starten, CPU-Sensordienst, Deinstallation und nach
  einem echten Versuch Update-Installer, Bibliotheken oder Programme aus Kacheln). **Bestätigt** heißt Nachweis: Windows
  hat einen Probestart verweigert, die Dienstverwaltung hat die Blockade protokolliert oder ein echter Start ist
  gescheitert. **Vermutet** heißt, es passt nur zu einer Blockade, etwa weil Windows es früher blockiert hat.
- Den Zustand der **Intelligenten App-Steuerung** und von **SmartScreen**, die **Code-Signatur** deiner Kopie und die
  Windows-Version.
- **Erneut prüfen**, **Windows-Sicherheit öffnen**, eine kurze Anleitung und **Diagnosebericht speichern** (der
  Textbericht von **Problem melden** ohne Fragen, im Ordner **Downloads**; nur Zustände und Zeitpunkte, keine Programm-
  oder Ordnernamen).

EmberDeck prüft das etwa 30 Sekunden nach dem Start, nach einer Blockade, wenn sich die Intelligente App-Steuerung ändert,
und jedes Mal, wenn du die Seite öffnest. Der Probestart legt den Prozess angehalten an und beendet ihn sofort, es läuft
also kein Code davon; Adminrechte sind nicht nötig, und es wird nichts gesendet. Für einen nachweislich blockierten Teil
gibt es einen Eintrag in der Mitteilungszentrale (Quelle „Windows“, kein Pop-up, außer du schaltest diese Quelle unter
**Einstellungen → Mitteilungen** ein); er verschwindet von selbst, wenn der Teil wieder funktioniert. Startet eine
Shortcut-Kachel ein Programm, das Windows verweigert, hat die Meldung eine Taste **Details**.

## Wenn etwas nicht geht

- **EmberDeck startet nach einem Windows-Update oder Neustart nicht mehr:** Wahrscheinlich ist die Intelligente
  App-Steuerung jetzt ein. Zustand wie oben prüfen. Solange EmberDeck noch offen ist, zeigt **Sicherheit &
  Kompatibilität** „EmberDeck starten: bestätigt“; EmberDeck bis zu deiner Entscheidung geöffnet lassen.
- **CPU-Temperatur und FPS fehlen:** Zeigt die Übersicht den CPU-Sensordienst als blockiert, startet Windows den Dienst
  nicht. Alles andere funktioniert.
- **„Update nicht installiert: Windows hat den Installer blockiert“:** Der Update-Installer ist noch nicht signiert. Deine
  installierte Version bleibt, wie sie ist.
- **Deinstallieren scheitert:** Mit eingeschalteter Intelligenter App-Steuerung kann Windows auch den Deinstaller blockieren.
- **Eine Datei von EmberDeck fehlt:** Vielleicht hat ein Virenschutz sie entfernt; Schutzverlauf prüfen und den Setup
  erneut ausführen (er repariert die Installation).

## Sobald EmberDeck signiert ist

EmberDeck erkennt eine gültige Signatur selbst: Die Hinweise auf die fehlende Signatur verschwinden, echte Blockaden werden
weiter angezeigt, und ist die Intelligente App-Steuerung aus, erwähnt die Übersicht einmal, dass EmberDeck das nicht mehr
braucht (mit dem Weg, sie auf deiner Windows-Version wieder einzuschalten).

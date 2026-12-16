# EmberDeck Design System

## Grundlage

Visuelle Richtung: dunkles, warmes Anthrazit, pfirsichfarbene Orange-/Amber-Akzente, abgerundete Karten, dezenter Glaseindruck, große kräftige Uhr, klare Mediensteuerung und gut lesbare Hardwarekacheln. In der Umsetzung bestimmt die Glasschicht den Grundton: kühles Blauschwarz mit Glasscheiben über dem Motiv, warm bleiben Akzent und Hintergrundmotive (Werte unter „Tokens“).

Rückmeldungen aus der Nutzung verlangten größere Touchflächen, verständliche Navigation, sichtbare optische Glaswirkung und mehrere farblich anpassbare Hintergründe. Die ruhige Landschaft gehört deshalb jetzt zum gesamten Dashboard. Keine RGB-, Science-Fiction-, Parallax- oder Daueranimationen.

Der gewünschte Liquid-Glass-Skill ([haider-nawaz/liquid-glass-skill](https://github.com/haider-nawaz/liquid-glass-skill)) ist ohne Lizenz veröffentlicht und deshalb nicht Teil dieses Repositorys. Er beschreibt SwiftUI-APIs für Apple-Systeme. Windows/WebView2 übernimmt seine Materialregeln in CSS, nicht die nativen Apple-APIs: Glas für schwebende Navigation und Kontrollen, ruhige Inhaltsflächen, wenige überlagerte Materialien, klare Kontraste und reduzierte Bewegung/Transparenz.

## Themes (ab 0.9)

Ember ist das Hauptdesign und bleibt ruhig wie oben beschrieben. Auf ausdrücklichen Nutzerwunsch gibt es daneben vollständige Themes (Honigbär, Kaminabend, Neon-Horizont, Katzencafé, Winterzauber, Kirschblüte, Tiefsee, Sternennacht). Sie sind Opt-in und dürfen, was Ember nicht tut: helle Oberflächen, Science-Fiction-Optik, sichtbare leichte Daueranimationen (Partikel, Maskottchen, Szenen), Kartenverzierungen. Regeln dafür:

- Ein Theme gilt global: Farben kommen aus dem Build-Farbumbau (`themableColors.ts`), nicht aus einzelnen Überschreibungen. Neue Farben im Stylesheet werden automatisch mitgenommen; Glanzlichter des Glases bleiben weiß (`/* keep-color */`).
- Verzierungen liegen hinter dem Inhalt der Karte (`.surface-decor`, `z-index: -1`) und nehmen keine Eingaben an; Partikel und Maskottchen liegen über dem Dashboard, aber unter jedem Fenster, ohne Zeigerereignisse. Maskottchen sitzen nur in den freien Ecken neben der Menüleiste.
- Ebenen über dem Dashboard folgen einer Skala in `:root` (`styles/base.css`, aufsteigend): `--z-overlay` (Musikinsel, OLED-Hinweis), `--z-banner` (Mitteilungen), `--z-hint` (Hinweiskarten), `--z-dialog` (alle Dialoge), `--z-approval` (Freigabedialog über allen anderen Dialogen, Klasse am eigenen Hintergrund), `--z-pending` (Pille „Freigabe wartet“), `--z-toast`, darüber Tour, Einrichtung, Anleitung und Dialoge, die die Einrichtung öffnet (siehe „Ebenen“), und Update-Bildschirm. Mitteilungen verdecken nie ein offenes Fenster; ist die Pille sichtbar, rücken Banner unter sie. Hinweiskarten (`HintCard.tsx`, Inhalte in `shell/HintCards.tsx`: Tour-Angebot, Neuigkeiten, Update, Community) sind keine Dialoge: benannte Region mit `aria-live="polite"`, sie nehmen keinen Fokus, Escape in der Karte wirkt wie ihr erster ruhiger Knopf („Später“, „Schließen“). „Neu in EmberDeck“ schließt sich nach 25 s wie mit „Schließen“: Die Restzeit zeigt eine 2 px dünne Linie in Akzentfarbe am unteren Innenrand, die abläuft (`transform: scaleX`, keine Zahl); sie steht, solange Zeiger oder Fokus auf der Karte sind oder EmberDeck verborgen ist, und springt bei reduzierter Bewegung in fünf Schritten. Die Karte beschreibt das per `aria-describedby`. Im Freigabedialog sind „Erlauben“-Knöpfe erst nach 1 s scharf (sichtbare Füllung) und zählen nur einen Druck, der auf ihnen begonnen hat; Fokus startet auf „Ablehnen“.
- Bewegung nur über `transform` und `opacity` (Compositor). Partikel pausieren beim Spielen und im Standby, ab 0.26 auch im Akkubetrieb und nach 5 Minuten ohne Eingabe am PC; „Bewegung reduzieren“ und `prefers-reduced-motion` schalten Partikel, Feedback und Animationen ab. „Bewegung reduzieren“ ist nach 0.26.0 Standard (neues Profil, „Alles zurücksetzen“, Einrichtung; bestehende Profile einmalig per Migration 3, `profile.ts`). Rückmeldungen bleiben dabei sichtbar, nur die Bewegung entfällt: Knöpfe hellen beim Drücken auf (helle Themes: abdunkeln) statt zu schrumpfen, der Standby-Pixelversatz gegen Einbrennen springt statt zu gleiten, Ladesymbole stehen. Deko wird in `decorThrottle.ts` mit 24 Schritten/s geführt, der Hintergrund unter den Glaskarten mit 8 (jeder Schritt dort lässt alle Karten neu weichzeichnen); eigene Compositor-Ebene (`contain: strict`). Läuft ein Spiel (`.app.game-running`), stehen Puls-Punkte, Cover-Drehung und Kartenverzierung, Übergänge entfallen.
- Glasqualität (`glass.ts`): Bleibt die Bildrate nach dem Start in zwei Messungen niedrig, nutzen die Karten einfaches Glas (Weichzeichnung ohne Lichtbrechung); dauerhaft pro PC, in Themes angezeigt mit „Volles Glas verwenden“.
- Lesbarkeit: Helle Themes dunkeln die Akzentfarbe ab, dunkle hellen sie auf (`readableAccent`). Textschatten entfallen in hellen Themes.
- Bedienfeedback für alle Themes: Federn beim Drücken (`scale`), kurzer Sprung bei Auswahl, Schalterknopf dehnt sich, Reglerknopf wächst mit Lichthof, Tipp-Welle mit Theme-Symbolen in einer eigenen Ebene (keine Layoutänderung).
- Sekundärtext (`--muted`) wird nicht umgerechnet, sondern nimmt seine Helligkeit aus der Palette (`--tc-ml`, `themePacks.ts`): helle Themes 0,08 über der Tinte, dunkle 0,11 darunter, Winterzauber 0,9 (Schnee und Frost hellen das Glas auf); Ember dunkel behält `#b6c0d0`. Sekundäre Texte in Widgets (Einheiten, Zeiten, Quellen, Zustände) nutzen `var(--muted)` statt eigener Grauwerte und erreichen so auf den Glaskarten 4,5:1; Abgedimmtes (alte Limits, minimierte Fenster) blendet nur Grafik und Symbol aus, nie den Text. Helle Overrides mit Farbliteralen (`[data-scheme="light"]`) nur mit `/* keep-color */`, sonst kehrt der Farbumbau sie ins Dunkle (`themableColors.test.ts`).

## Tokens

Die Tabelle nennt die Werte, die in Ember (dunkel) tatsächlich wirken. Den Grundton bestimmt die Glasschicht (`styles/glass.css`): Sie legt den App-Hintergrund `#0b111c` über den Seitenhintergrund und macht jede Widgetfläche zu einer halbtransparenten Glasscheibe über dem Hintergrundmotiv. Die ursprünglich warmen Grundwerte (Hintergrund `#100e11`, Fläche `#242025`, Haupttext `#fff5ee`, Sekundärtext `#bcb3bd`, Kontur `#51464e`) wirken nur noch an einzelnen Stellen: `#100e11` als Seitenhintergrund unter `.app`, `#242025` als Grundlage der Eingabefelder (`--surface`, `--field-bg`), `#fff5ee` auf Zifferblättern und großen Ziffern, `#51464e` als Rand von Listen, Chips und Karten in Dialogen.

| Rolle | Wert | Herkunft |
| --- | --- | --- |
| App-Hintergrund | `#0b111c` | `.app` in `glass.css` |
| Inhaltsfläche (Widget) | Glasscheibe: `#17181f` mit Deckkraft 0,29 + Glasdeckkraft × 0,31 (Standard 0,53) über dem Motiv, darüber ein heller Verlauf; ohne Transparenz `#20232c` | `--pane-fill` in `glass.css` |
| Haupttext | `#f3f5fa` (gerendert `#f9f3f5`, siehe unten) | `:root` in `base.css` |
| Sekundärtext | `#b6c0d0` | `--muted` in `base.css` |
| Linie | `#ffffff20`; Rand der Widgetscheiben `#fff4e030` | `--line` in `base.css`, `--pane-edge` in `glass.css` |
| Akzent | `#ffb47a` | `--accent` |
| Schrift auf dem Akzent | `#21160d`, sonst Schwarz oder Weiß (je Akzent berechnet) | `--accent-ink` |
| Kartenradius | `22px` | `--card-radius` |
| Kartenabstand | `12px` | |
| Glasdeckkraft | `0.78` | `--glass-opacity` |
| Glasbrechung | SVG-Displacement `7`, geometrieabhängige Randtextur | |
| Glasunschärfe | `1.25` im optischen Filter; Blur-Fallback vor Texturerzeugung | |
| Schrift | Segoe UI Variable, Segoe UI, sans-serif | |

Alle festen Farben laufen beim Build durch den Farbumbau der Themes (`themableColors.ts`). Ohne Theme-Variablen bleibt eine Farbe gleich; bei fast neutralem Grau verliert Chromium dabei den Farbton, deshalb erscheint der Haupttext `#f3f5fa` gerendert als `#f9f3f5` (gemessen mit Showcase-Shim und Demodaten, Edge headless). `--muted` bleibt `#b6c0d0`.

`--accent`, `--font-scale`, `--card-radius` und `--glass-opacity` sind zentral konfigurierbar. Tabellen und Messwerte verwenden tabellarische Ziffern. Status wird zusätzlich als Text angegeben. Jede Schrift und jedes Symbol auf einer Akzentfläche nutzt `--accent-ink`: Primärknöpfe, die Reihenfolge-Nummern (Menüleiste, automatische Ansichten, Kacheln der PC-Steuerung), Abzeichen (Dock-Zähler, „Aktiv“, 12 px fett), Schrittnummern der Anleitungen, Wiedergabeknöpfe, der aktive Modus im Mixer und die Pille „Freigabe wartet“. Die Fläche dahinter ist dann genau `var(--accent)`. App setzt `--accent-ink` je Akzent (`inkOnAccent` in `color.ts`) auf die dunkle Tinte `#21160d`, solange sie 4,5:1 erreicht, sonst auf Schwarz oder Weiß. Gemessen in allen zehn Themes, hell und dunkel: mindestens 4,68:1 (Schlicht hell), vorher in hellen Themes 2,8–4,4:1, weil eine feste dunkle Schriftfarbe dort hell umgerechnet wurde. `shellTokens.test.ts` sichert die Regel. Nicht verfügbare Werte („—“) bleiben ruhiger als echte Werte, erreichen aber WCAG AA.

Aus den Hexwerten berechnete WCAG-Kontraste auf dem App-Hintergrund `#0b111c` / auf der Widgetscheibe über diesem Hintergrund (`#11151e`) / ohne Transparenz (`#20232c`): Haupttext 17,3 / 16,7 / 14,4:1, Sekundärtext 10,3 / 10,0 / 8,6:1, Akzent 10,9 / 10,5 / 9,0:1. Über hellen Stellen des Motivs ist die Scheibe heller; Verlaufsflächen und die Uhr sind deshalb gerendert zu beurteilen.

## Layout und Eingaben

- Eine feste Leiste am unteren Rand enthält standardmäßig Ansichten, Mixer, KI-Center, Meldungen und Einstellungen; welche Einträge (auch Energieaktionen) sie zeigt, ist einstellbar (`dockItems`). Ihre Position bleibt beim Ansichtswechsel gleich. Passen nicht alle Namen, zeigt sie nur Symbole (`dockFit.ts`), die Namen bleiben als zugängliche Beschriftung. In der Layoutbearbeitung stehen dort die Werkzeuge und Fertig.
- Standardraster: 12 Spalten, 6 Zeilen; im Hochformat 6 Spalten, 12 Zeilen mit eigener Anordnung (`portrait.ts`). Zielauflösungen der visuellen Softwareprüfung: 1280 × 720, 1024 × 600, 800 × 480.
- Feste Ansichten im Hochformat: Medien (Container `np-page`) und Discord Stream stapeln, Cover bzw. Gespräch oben, Bedienung darunter. Auf Leisten (sehr breit und flach) stehen die Player-Tasten neben Titel und Zeitleiste und die Discord-Karten nebeneinander. `layout.showcase.ts` („fixed views“) prüft alle festen Ansichten auf abgeschnittene Bedienelemente.
- Das Startraster hat zwei gleich hohe Reihen. Oben belegen Uhr, kompakte Wiedergabe und persönliche Shortcuts jeweils vier Spalten. Unten teilen sich Hardware und PC-Steuerung die zwölf Spalten. Die ersten zwei Shortcuts sind direkt erreichbar, Alle öffnet die vollständige Liste.
- Medien zeigen nur die tatsächliche Windows-Mediensitzung. Kein Spotify-Logo, Albumcover, Titel oder Favoritenstatus wird ohne echte Daten vorgetäuscht. CPU-/GPU-Temperaturen und RAM-Größen erscheinen nur bei verfügbaren Messwerten.
- Direkt unter Lautstärke liegen OLED-Schutz, Mikro stumm und Nicht stören. Das Mikrofon ist der Windows-Standardaufnahmeendpunkt. Der OLED-Schalter verwendet den expliziten Zielmonitor oder das einzige andere angeschlossene Display. Die bestehende Hardwarehelligkeitsabfrage liegt in den Monitoreinstellungen.
- Kein Scrollen der normalen Dashboard-Seite. Lange Einstellungen, Sensorlisten und Agent-Verläufe scrollen innerhalb eines Dialogs. Das Bearbeitungsraster darf bei geringer Höhe scrollen, damit Griffe bedienbar bleiben. Die Seitenwahl ist bei nur einer Seite ausgeblendet; mehrere Seiten erhalten eine Punktreihe (`page-dots`) ohne sichtbaren Text, jeder Punkt trägt „Seite n: Name“ als zugängliche Beschriftung. Jeder Punkt hat eine Trefferfläche von 44 × 44 CSS-px (Abstand 44 px; von der 6-px-Reihe 21 px nach oben in Kartenrand und -innenabstand, 17 px über den oberen Rand der Leiste).
- Einstellungen: 17 Bereiche unter fünf Überschriften (Aussehen, Dashboard, System, Verbindungen, Hilfe & Sicherheit); die Bereichs-IDs bleiben für Tour, Suche und Links gleich. Die Schnellaktionen stehen über der Bereichsliste (kleine Panels: auf der Übersicht), die Suche öffnet die Lupe in der Titelleiste. So bekommt der offene Bereich bei 1280 × 720 die volle Höhe (gemessen 553 statt 381 px). In den Widget-Einstellungen steht das Eigene des Widgets zuerst, „Aussehen“ (Beschriftung, Kartenstil, Akzentfarbe, Titelzeile) ist ein aufklappbarer Abschnitt, „Bedienung“ (Lang drücken) folgt darunter.
- Container Queries reduzieren Details bei kleinen Widgets. Sie entfernen keine zentrale Sicherheitsaktion.
- Hauptaktionen und Schrittasten erhalten mindestens 56 CSS-px, Ansichten- und Menükacheln mindestens 76 CSS-px Höhe. Kleine Symbolknöpfe in Karten und Listen (`icon-button small`, z. B. Notiz löschen) haben ein kleines Symbol, aber mindestens 44 CSS-px Trefferfläche, und sind nur für Nebenaktionen gedacht. Die Showcase-Layoutprüfung (`layout.showcase.ts`, Test „shell“ mit `shellChecks.ts`) meldet in Hülle und Dialogen Ziele unter 44 px und Text unter WCAG AA. Regler besitzen 30-px-Griffe, eine 10-px-Spur und große Minus-/Plus-Aktionen in 1-%-Schritten. Zusätzliche Medien- und Mixeraktionen liegen in großen Dialogen. CSS-Maße sind keine Bestätigung der physischen Größe am noch nicht angeschlossenen Display.
- In Widgetkarten keine Schrift unter 12 CSS-px: Einheiten neben Werten, Fußzeilen und kleine Beschriftungen skalieren mit der Karte, haben aber eine Untergrenze (`max(12px, …)`); fehlt der Platz, blenden Container Queries Text aus, statt ihn zu verkleinern. Listenzeilen, Voreinstellungen und Textknöpfe in Karten sind mindestens 44 CSS-px hoch. Gemessen wird mit Demodaten in Standard- und Mindestgröße bei 1280 × 720, 1024 × 600 und 800 × 480.
- Im Bedienmodus kein Widget-Drag. **Einstellungen → Layout anpassen** aktiviert den sichtbaren Bearbeitungsmodus. Dort folgt Touch-Drag der kurzen GridStack-Halteverzögerung. Keine versteckte Langdruckaktion zum Eintritt in die Bearbeitung.
- Tastaturfokus bleibt sichtbar. Dialoge begrenzen die Tab-Reihenfolge und unterstützen Escape. Jede modale Ebene (`Dialog`, damit auch die Anleitungsseiten, und die Einrichtung) meldet sich im Overlay-Stapel an (`overlayStack.ts`); nur die oberste reagiert auf Tab und Escape, beim Schließen kehrt der Fokus zurück. Die Einrichtung hält Tab wie ein Dialog in sich (`keepTabInside`), hat aber selbst keine Escape-Taste; ein Dialog, der hinter ihr offen blieb (Einstellungen beim erneuten Durchlauf), reagiert erst nach ihr wieder. Der Untertitel ist die Beschreibung des Dialogs (`aria-describedby`). Auswahlchips und -listen (`ChoiceChips`, `ChoiceList`, Shortcut-Typen, Notfall-Hotkey und alle Radiogruppen der Einrichtung: Bildschirm, Vorlagen, „Wie übernehmen“, Theme und die Umschalter) sind Radiogruppen mit einem Tab-Halt; Pfeiltasten, Pos1 und Ende wählen (`radioGroup.ts`). Noch ohne dieses Muster (ein Tab-Halt je Option): Akzentfarbe und Bild im Hintergrund in Themes, Audio, GitHub, Home-Assistant-Feinsteuerung und Systemwidgets. Beschriftungen müssen auch dann vorhanden sein, wenn sichtbarer Text bei kleinen Fenstern entfällt.

### Ebenen

Von unten nach oben (`z-index` in `src/ui/src/styles/`, Skala `--z-…` in `base.css`): Dashboard und Widgets (0–5, nur innerhalb des Rasters), Musikinsel und OLED-Hinweis (15, `--z-overlay`), Meldungsbanner und Mitteilungs-Popup (30, `--z-banner`; die Nachtabdunklung über dem Dashboard liegt ebenfalls bei 30), Hinweiskarten (35, `--z-hint`), Blatt eines Widgets auf Handy und Tablet (38, `--z-sheet`; `widgets/sheet/WidgetSheet.tsx`, eine Rückfrage daraus liegt darüber), Dialog-Hintergrund und Dialoge (40, `--z-dialog`), Freigabe-Anfragen der KI (50, `--z-approval`), Pille „Freigabe wartet“ (60, `--z-pending`; „Stream zurücklegen“ ebenfalls 60), Toasts (80, `--z-toast`), Tour (1200, `--z-tour`), Einrichtung (1500, `--z-setup`), Anleitungsseiten und Dialoge, die ein Einrichtungsschritt öffnet (1600, `--z-guide`, über der Einrichtung; FPS-Erklärung über `backdropClassName="setup-backdrop"`), Update- und Startbildschirm (2000, `--z-system`). Neue Ebenen ordnen sich hier ein; Freigaben und Updates liegen über allem, was Bedienung nur anzeigt.

### Bestätigungen

- Regel: **Unumkehrbares fragt, Umkehrbares bietet „Rückgängig“.**
- Unumkehrbares braucht eine Bestätigung im Fenster: `ConfirmDialog` (`ConfirmDialog.tsx`, ein `Dialog` mit `ConfirmActions` aus `dialogs/Dialog.tsx`). Der Titel ist die Frage, der Untertitel sagt, was verloren geht; „Abbrechen“ hat den Fokus, die Bestätigung wird erst nach 900 ms aktiv, damit ein doppeltes Tippen nicht versehentlich bestätigt. Gefährliches ist als `danger` markiert. Beispiele: Profil löschen, gespeicherten Schlüssel oder Token entfernen (`SavedSecret`), Home Assistant oder Spotify trennen, alle Mitteilungen löschen, Zurücksetzen und „EmberDeck vollständig entfernen“ unter Hilfe & Info, „EmberDeck beenden“ in den Einstellungen (`QuitDialog.tsx`), Energieaktionen.
- Umkehrbares geschieht sofort; die Meldung bietet „Rückgängig“ (Toast mit Aktion, 12 s): eine einzelne Mitteilung (der Host löscht sie erst nach Ablauf, `pendingDeletes.ts`), ein eigenes Theme samt seiner Zuordnung zu Ansichten, eine Baukasten-Vorlage.
- In der Layoutbearbeitung genügt ein zweistufiger Knopf („Löschen“ → „Wirklich?“, z. B. für eine Seite), weil Rückgängig bereitsteht.
- Was Rückgängig erlaubt (Widgets verschieben, entfernen, Seiten anlegen), wird nicht zusätzlich bestätigt.
- Native Fragen des Hosts (WPF, nicht die Weboberfläche) nutzen `NativeDialog.cs`: Seitenhintergrund `#100e11` mit dunkler DWM-Titelleiste (`NativeFrame.Dark`), Infos auf einer ruhigen Karte, Auswahl als Karten mit Punkt wie `ChoiceList` (Radiogruppe mit einem Tab-Halt, Pfeiltasten, Pos1/Ende; Rechte „vorsichtig“ wie `radioGroup.ts`), Hauptaktion auf `--accent` mit `--accent-ink`, „Abbrechen“ ist Standard- und Abbrechen-Knopf und hat den Startfokus; Tastaturfokus als Akzentring. Bei einem Windows-Kontrastdesign nimmt der Dialog die Systemfarben und die normale Titelleiste. Umgesetzt im Kopplungsdialog (`RemotePairPrompt`); die Startbestätigung (`LaunchConfirmation`) ist noch im hellen Windows-Standard.

### Benennung

Die Oberfläche ist deutsch, Englisch kommt aus `src/ui/src/locales/en.ts`. Feste Begriffe: **Widget** (eine Karte im Raster), **Seite** (ein Raster einer Ansicht), **Ansicht** (Standard, Gaming, Entwicklung, Medien, Discord, Standby), **Leiste** (untere Menüleiste), **Layout anpassen** (Bearbeitungsmodus), **KI-Center**, **Meldungen**, **Hilfe & Info**, **Profil** (gespeicherter Gesamtzustand). Bedienelemente in Doku und Hilfetexten werden wörtlich zitiert.

Glossar für Begriffe, die mehrfach vorkommen (Deutsch → Englisch):

| Begriff | Englisch | Gilt für |
| --- | --- | --- |
| KI-Center | AI Center | Leistenknopf, Fenster mit Codex und Claude Code, Widget im Katalog, Seitenname der Vorlage; nicht „Agent-Center“ oder „AI Development Center“ |
| Kontolimits | Account limits | 5-Stunden- und Wochenfenster eines KI-Kontos; nicht „Accountlimits“ |
| Nutzungslimits | Usage limits | Widget mit den Kontolimits |
| Ton aus | Deafen | Discord-Knopf (Aktion, kein Zustand); aktiv mit durchgestrichenem Kopfhörer |

Zahlen und Uhrzeiten folgen der Sprache: `num()` und `hourLabel()` in `numberFormat.ts` statt `toFixed()` oder „Uhr“ als Einheit.

## Hintergründe und Material

`Backgrounds.tsx` bietet acht unterschiedliche statische SVG-Motive: Dämmerung (`dusk`), Berge (`peaks`), Dünen (`dunes`), Nebel (`mist`), Seide (`silk`), Lichtbögen (`arcs`), Geometrie (`facets`) und Graphit (`graphite`). Die Galerie zeigt große Vorschauen; die Farbstimmung folgt dem gewählten Akzent. Acht Akzentvorgaben sind direkt auswählbar.

Profilfelder: `background` (Standard `dusk`), `backgroundBrightness` (`.9`, Bereich `.35..1.4`), `backgroundTint` (`.72`, Bereich `0..1`), `backgroundDim` (`.25`, Bereich `0...75`). Alte v1-Profile erhalten diese Felder bei der Validierung, ohne persönliche Layouts zu ersetzen. Die separate Landschaft innerhalb der Uhr entfällt.

`GlassSurface.tsx` und `glass.ts` erzeugen eine zur abgerundeten Oberfläche passende Normalentextur. `feDisplacementMap` bricht den tatsächlichen Hintergrund vor allem am Rand; die Mitte bleibt ruhig. Feine Konturen, gerichtete Lichtreflexe, Schatten und Druckfeedback ergänzen das Material. Jede Widgetfläche erhält dasselbe Material. Messwertspalten teilen sich einen getönten Untergrund. Die Navigation und die Dialoge nutzen dasselbe Licht und dieselbe Randform. Die Brechung klingt an beiden Seiten des zehn Pixel breiten Randes aus. Bei geöffnetem Dialog werden die darunterliegenden Glasfilter deaktiviert, damit sich die Materialien nicht gegenseitig abtasten.

Die Textur wird nur bei Größenänderungen erzeugt und auf maximal 512 Pixel an der längsten Seite begrenzt. Es gibt keine kontinuierliche Refraktionsanimation. Dies ist eine optische Windows/WebView2-Umsetzung der Materialregeln, keine native SwiftUI-Liquid-Glass-API.

## Barrierefreiheit und Performance

`prefers-reduced-motion`, reduzierte Transparenz und Windows Forced Colors werden berücksichtigt. Einstellungen bieten zusätzliche Optionen für reduzierte Bewegung und Transparenz. Keine permanente Morphing-, Refraktions- oder Parallaxanimation. SVG-Icons stammen aus Lucide; Datenkarten erhalten keine Blur-Ebene.

Die Umsetzung ist die Basis für die weitere Feinarbeit, keine pixelgenaue Kopie. Renderprüfungen liegen bei allen drei Zielauflösungen vor. Die acht Motive wurden mit Amber und zusätzlich Seide mit Blau gerendert; nicht jede Farb-/Helligkeitskombination wurde einzeln abgenommen. Vor der endgültigen Freigabe Schriftlesbarkeit auf dem 7-Zoll-Panel, DPI-Skalierung und physische Touch-Trefferflächen prüfen.

Quellen: der Liquid-Glass-Skill (siehe oben) und [Applying Liquid Glass to custom views](https://developer.apple.com/documentation/swiftui/applying-liquid-glass-to-custom-views). Die aktuellen Apple-Unterlagen wurden während der Umsetzung abgerufen.

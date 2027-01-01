// Short release notes shown in Hilfe & Info and once after an update. Keep in step with CHANGELOG.md
// (this is the in-app summary, written for people, not the full list). Every entry in German and English;
// `items` returns the list in the interface language.
import { language } from "../i18n";
import { inSeason, packById } from "../themePacks";
import { compareVersions } from "./newsTour";

// `details` (from 0.20.0 on) is the full list for Hilfe & Info, grouped like the changelog: new, changed, fixed.
export interface ReleaseDetails { added?: string[]; changed?: string[]; fixed?: string[] }
// `quiet` (from 0.33.1 on, rare): no "Neu in EmberDeck" card after the update to this version, it is only counted as
// seen and listed in Hilfe & Info (shell/useTour.ts). 0.33.1 only brings the question about the usage numbers once more,
// and nothing else should pop up.
export interface Release { version: string; de: string[]; en: string[]; details?: { de: ReleaseDetails; en: ReleaseDetails };
  quiet: boolean; readonly items: string[]; readonly sections: ReleaseDetails | undefined }
// A point about the Christmas theme is marked with `inChristmas("…")`: `items` and `sections` leave it out while that theme is not
// there (themePacks.ts), so whoever updates later never reads of something they cannot find. The lists `de` and `en` keep it;
// scripts/release/Prepare-Release.ps1 reads the German one from this file (every text in quotes between its brackets).
const christmas = new Set<string>();
const inChristmas = (text: string) => { christmas.add(text); return text; };
const shown = (list: string[]) => inSeason(packById("xmas")) ? list : list.filter((text) => !christmas.has(text));
const release = (version: string, de: string[], en: string[], details?: { de: ReleaseDetails; en: ReleaseDetails }, options?: { quiet?: boolean }): Release =>
  ({ version, de, en, details, quiet: options?.quiet === true, get items() { return shown(language() === "en" ? this.en : this.de); },
    get sections() {
      const all = this.details && (language() === "en" ? this.details.en : this.details.de);
      return all?.added ? { ...all, added: shown(all.added) } : all;
    } });

export const releases: Release[] = [
  release("0.37.0", [
    "Fünf neue Ansichten: Gaming, Medien, Development, Discord und Standby sehen neu aus, am PC, am Handy und am Tablet, hoch und quer.",
    "Lautstärke einstellen geht jetzt überall gleich: Die ganze Säule ist der Regler. Ziehen stellt ein, antippen schaltet stumm.",
    "Codex und Claude Code (optional) verbindest du mit einem Knopf, unter Einstellungen → KI-Agenten. Im KI-Center liest du das ganze Gespräch und schreibst dort weiter.",
    "Die Medienkarte öffnet jetzt auch am PC deine Musik-Apps. Mit „⋯“ wechselst du zwischen offenen Playern, auch am Handy.",
    "Dreh dein Handy oder Tablet, wann du willst: Was offen ist, bleibt offen.",
    "Neu für das Design „Glass“: Mit der Glasstärke bestimmst du, wie viel vom Hintergrund durch die Karten scheint, von klar bis dicht.",
  ], [
    "Five new views: Gaming, Media, Development, Discord and Standby have a new look, on the PC, your phone and your tablet, in portrait and landscape.",
    "Setting a volume now works the same everywhere: the whole column is the fader. Drag to set it, tap to mute.",
    "Connect Codex and Claude Code (optional) with a button, under Settings → AI agents. In the AI Center you read the whole conversation and go on writing there.",
    "The media card now opens your music apps on the PC, too. With “⋯” you switch between open players, also on your phone.",
    "Turn your phone or tablet whenever you like: what is open stays open.",
    "New for the design “Glass”: with the glass strength you decide how much of the background shows through the cards, from clear to dense.",
  ], {
    de: {
      added: [
        "KI-Agenten verbinden (optional): Einstellungen → KI-Agenten zeigt für Codex und Claude Code, was noch fehlt, und erledigt den nächsten Schritt: installieren oder anmelden. Du meldest dich bei OpenAI oder Anthropic an. Dein Passwort sieht EmberDeck nie.",
        "Aufgabe starten, ohne zu tippen: Ordner antippen, Vorschlag wählen, los. Mit „Gründlichkeit“ bestimmst du, wie lange ein Agent nachdenkt.",
        "Fertige Aufgaben nimmst du von der Liste. Mit „Rückgängig“ holst du sie zurück.",
        "„25 Min. Fokus“ in der Development-Ansicht: So lange bleiben Mitteilungen stumm.",
        "Musik-Apps am PC: Läuft nichts, spielt die Medienkarte den letzten Titel weiter oder öffnet eine deiner Musik-Apps. Welche dort stehen, wählst du in den Einstellungen der Karte, für jedes Gerät einzeln. In der Medienansicht geht das mit dem Stift.",
        "Musik behält ihren Platz: Spielt Spotify oder eine andere Musik-App, verdrängt ein Stream oder Video im Browser sie nicht mehr. Pausierst du die Musik, erscheint das Video.",
        "Player wechseln am Handy und Tablet: „⋯“ auf der Medienkarte zeigt alle Player, die am PC offen sind, dazu Lautstärke, Ausgabegerät und Sleep-Timer.",
        "5 Sekunden zurück und vor: hinter „⋯“, wenn der Player das Springen erlaubt. In den Einstellungen der Medienkarte schaltest du dafür auch Tasten auf der Karte ein.",
        "Discord (optional): Du siehst, wer gerade in den anderen Sprachkanälen sitzt, soweit Discord das sagt.",
        "Gaming am Handy und Tablet: „Letzte 30 s“ und „Screenshot“ stehen gleich auf der Ansicht. Dafür braucht das Gerät das Recht „PC-Steuerung“. Die Datei bleibt am PC.",
        "Die Hardware-Details zeigen bei der Grafikkarte auch die Bildrate der letzten Stunde.",
        "Glasstärke unter Einstellungen → Themes: Klar, Normal, Milchig oder Dicht. Sie gilt am PC und auf jedem Handy oder Tablet mit dem Design „Glass“.",
      ],
      changed: [
        "Gaming: die Bildrate groß auf dem Bild des Spiels, mit dem 1-%-Low und den letzten zehn Minuten als Linie. Grafikkarte, Prozessor und RAM stehen groß darunter, die Tasten sind klein. Hohe Temperaturen werden rot.",
        "Spiele zeigen nur noch ihre Cover, größer und ganz, in der Gaming-Ansicht und auf jeder Spiele-Karte. Die letzte Kachel öffnet alle Spiele mit Namen. Spiele von Epic haben jetzt ihr offizielles Cover.",
        "Medien: Das Cover ist eine Schallplatte. Antippen spielt oder pausiert, am Ring ziehst du zu einer anderen Stelle. Die Lautstärke regelt jetzt das Programm, das spielt, wie im Mixer. Die Ausgabe selbst regelst du hinter dem Ausgabegerät. Das Cover liegt auch groß und weich hinter der Ansicht; unter Einstellungen → Hintergründe schaltest du das aus.",
        "Medien-Widget: Das Cover ist rund, und die Musik bewegt sich darum, als Säulen, Linie, Blöcke oder Welle. Das Aussehen wählst du in den Einstellungen der Karte, dort schaltest du es auch aus.",
        "Die Zeitleiste läuft ruhig, statt jede Sekunde zu springen.",
        "Development: oben groß, was Codex und Claude gerade tun, unten die letzte Stunde. Nutzt du einen Agenten nicht, siehst du nur einen kleinen Hinweis und kannst ihn für immer ausblenden.",
        "Discord (optional) ist aufgebaut wie Discord selbst: Kanäle mit den Leuten darin, das Gespräch mit großen runden Gesichtern und am PC der Chat. Tippe auf ein Gesicht, um jemanden für dich stummzuschalten, noch einmal, um ihn wieder zu hören. Ohne Chat stehen dort Mixer, Musik und zwei Tasten.",
        "Im Discord-Gespräch siehst du überall Logo und Namen des Servers. Die große Mikrofon-Taste sagt dir, ob dich die anderen hören, auch wenn Windows dich stummschaltet.",
        "Die Lautstärke einzelner Leute in Discord gibt es in EmberDeck nicht mehr, nur noch stumm oder nicht. Was du in Discord eingestellt hast, bleibt dort.",
        "Standby: immer eine Sache ganz groß, meist die Uhr. Sonst ein Timer kurz vor dem Ende, dein nächster Termin oder dass Claude oder Codex auf dich wartet. Ein Tippen bringt dich zurück zur Ansicht von vorher. Von 22 bis 7 Uhr leuchtet alles in dunklen, warmen Farben.",
        "Alles sieht jetzt gleich aus: Fenster, Einstellungen und Meldungen, am PC, Handy und Tablet, hoch und quer. Auch mit großer Schrift bleiben Namen und Überschriften ganz, und 12 oder 24 Stunden gilt überall.",
        "Audiomixer: Die Apps stehen ohne Lücken nebeneinander, das Mikrofon immer ganz rechts. Lange Namen stehen auf zwei Zeilen, statt abgeschnitten zu werden. Die Zahl siehst du beim Ziehen, über deinem Finger. Auf der Lautstärke-Kachel öffnet der Knopf mit den drei Reglern den Mixer.",
        "KI-Center: ein Fenster für beide Agenten, links alle Aufgaben mit Suche, daneben das Gespräch.",
        "Ruht ein Agent, sagt seine Karte, was EmberDeck nicht sieht, zum Beispiel Codex in der eigenen App. Bei Claude führt sie zum Schalter „Gespräche hier zeigen“.",
        "Die Schalter für Claude heißen jetzt „Gespräche hier zeigen“, „Bei jeder Antwort melden“, „Freigaben hier beantworten“ und „Limits von selbst aktualisieren“. Die Suche findet auch die alten Namen.",
        "Freigaben klappen im Standby nicht mehr auf. Du siehst, wer wartet, und öffnest sie mit einem Tippen.",
        "Meldungen verdecken im Standby nicht mehr die Uhr. Neue stehen kurz hervorgehoben unten, wichtige von Home Assistant, bis du sie gelesen hast.",
        "„Bestätigung nach dem Tippen“: Ein Schalter im Menü des Handys oder Tablets blendet alle Meldungen aus, die nur sagen, dass ein Tipp geklappt hat. Fehler siehst du weiterhin.",
        "Wie ein Handy oder Tablet verbunden ist, steht jetzt in seinem Menü unter „Verbindung“. Über den Karten ist dadurch mehr Ruhe.",
        "Android-App: Der Bildschirm bleibt an, solange der PC verbunden ist. Ist der PC etwa drei Minuten weg, darf sich das Handy wieder sperren.",
        "iPhone: Die Zeile mit dem Menü sitzt tiefer, die Karten haben mehr Platz. Die Anleitung „Erst zum Home-Bildschirm“ kennt den neuen Knopf von iOS 27.",
        "Der Installer endet mit einer ruhigen Seite. „Jetzt starten und einrichten“, „Mit Windows starten“ und „Anonyme Nutzungszahlen senden“ sind dort bei neuen Installationen vorausgewählt; nimm heraus, was du nicht möchtest. Bei Updates bleibt alles, wie es ist.",
        "Ein importiertes Profil lässt deine Entscheidungen an diesem PC in Ruhe, zum Beispiel für Discord-Textkanäle, Claude-Limits und Updates.",
      ],
      fixed: [
        "Freigaben: Nach dem Drehen wartet „Erlauben“ wieder einen Moment, damit nichts aus Versehen erlaubt wird. Alle unsichtbaren Zeichen in einem Befehl sind jetzt markiert.",
        "Stummschalten im Mixer gilt auch für Anrufe, wenn Windows dafür ein anderes Mikrofon benutzt.",
        "WhatsApp und andere Apps aus dem Microsoft Store haben im Mixer und in der Fensterliste ihren richtigen Namen und ihr Bild.",
        "Das Tipp-Feedback ist auch in den Einstellungen, in allen Fenstern und beim Anpassen des Layouts zu sehen. Sind die Animationen in Windows aus, leuchtet es kurz auf, und die Einstellungen sagen warum.",
        "EmberDeck auf dem iPhone: Vom Home-Bildschirm geöffnet, stehen die Karten gleich richtig unter der Uhr.",
        "Drehen von Handy, Tablet oder Bildschirm: Offene Fenster, getippter Text und ein gezogener Regler bleiben erhalten.",
        "Zeiten auf Handy und Tablet stimmen auch, wenn die Uhr des Geräts anders geht als die des PCs.",
        "Die Stelle im Titel stimmt auch, nachdem du zu einem anderen Player gewechselt hast.",
        "Der Visualizer bewegt sich auch, wenn der Player leise gestellt ist.",
        "Codex und Claude Code: EmberDeck sagt, warum ein Agent nicht verbunden ist, findet auch frisch installierte Programme und nimmt im Claude-Terminal das Modell, das du gewählt hast.",
        "Claude gilt erst als fertig, wenn auch seine Helfer im Hintergrund fertig sind. Codex arbeitet weiter, solange ein Helfer noch etwas tut.",
        "Codex: Umlaute und andere besondere Buchstaben in Titeln und Antworten sind jetzt richtig zu lesen.",
        "Discord: Antwortet Discord nicht, steht das dort, mit „Erneut versuchen“. Sind schon 12 Favoriten gemerkt, sagt EmberDeck das.",
        "Timer: Wer ihn direkt nach dem Start pausiert, sieht ihn auch als pausiert. „Nicht stören“ geht wieder an, wenn du gleich danach neu startest.",
        "Mit „Bewegung reduzieren“ gleitet jetzt auch der HDR-Schalter nicht mehr, und während eines Spiels bleiben auch kleine Teile der Karten ruhig.",
      ],
    },
    en: {
      added: [
        "Connect AI agents (optional): Settings → AI agents shows what is still missing for Codex and Claude Code and does the next step: install or sign in. You sign in at OpenAI or Anthropic. EmberDeck never sees your password.",
        "Start a task without typing: tap a folder, choose a suggestion, go. With “Thoroughness” you decide how long an agent thinks.",
        "Take finished tasks off the list. “Undo” brings them back.",
        "“25 min focus” on the Development view: notifications stay silent for that long.",
        "Music apps on the PC: while nothing plays, the media card goes on with the last track or opens one of your music apps. You choose which ones in the card's settings, for each device on its own. On the Media view, the pencil does this.",
        "Music keeps its place: while Spotify or another music app plays, a stream or a video in the browser no longer takes over. Pause the music and the video shows.",
        "Switch players on your phone and tablet: “⋯” on the media card shows every player that is open on the PC, with the volume, the output device and the sleep timer.",
        "5 seconds back and forward: behind “⋯” when the player allows skipping. In the media card's settings you can also put buttons for it on the card.",
        "Discord (optional): you see who is in the other voice channels right now, as far as Discord says so.",
        "Gaming on your phone and tablet: “Last 30 s” and “Screenshot” are right there on the view. The device needs the right “PC controls” for them. The file stays on the PC.",
        "The hardware details of the graphics card also show the frame rate of the last hour.",
        "Glass strength under Settings → Themes: Clear, Normal, Frosted or Dense. It applies to the PC and to every phone or tablet with the design “Glass”.",
      ],
      changed: [
        "Gaming: the frame rate large on the game's picture, with its 1% low and the last ten minutes as a line. Graphics card, processor and RAM stand large below, the keys are small. High temperatures turn red.",
        "Games show only their covers, whole and larger, on the Gaming view and on every Games card. The last tile opens all games with their names. Epic games now have their official cover.",
        "Media: the cover is a record. Tap it to play or pause, pull the ring to another place in the track. The volume now sets the program that plays, as in the mixer. The output itself is behind the output device. The cover also lies large and soft behind the view; you switch that off under Settings → Backgrounds.",
        "Media widget: the cover is round, and the music moves around it, as bars, line, blocks or wave. You choose the look in the card's settings, and switch it off there, too.",
        "The timeline runs smoothly instead of jumping every second.",
        "Development: what Codex and Claude are doing right now, large, with the last hour below. If you do not use an agent, you only see a small hint you can hide for good.",
        "Discord (optional) is arranged like Discord itself: channels with the people in them, the call with large round faces and, on the PC, the chat. Tap a face to mute that person for you, tap again to hear them. Without the chat, the mixer, your music and two keys stand there.",
        "In a Discord call you see the server's logo and name everywhere. The large microphone key tells you whether the others hear you, even when Windows mutes you.",
        "The volume of single people in Discord is gone from EmberDeck: you mute somebody for yourself or you do not. What you set in Discord stays there.",
        "Standby: always one thing, very large, mostly the clock. Otherwise a timer about to end, your next appointment, or that Claude or Codex is waiting for you. One tap takes you back to the view you came from. From 10 pm to 7 am everything glows in dark, warm colours.",
        "Everything has one look now: windows, settings and messages, on the PC, phone and tablet, in portrait and landscape. With large text, too, names and headings stay whole, and 12 or 24 hours applies everywhere.",
        "Audio mixer: the apps stand side by side without gaps, the microphone always at the far right. Long names stand on two lines instead of being cut off. You see the number while you drag, above your finger. On the volume tile, the button with the three sliders opens the mixer.",
        "AI Center: one window for both agents, with all tasks and a search on the left and the conversation beside them.",
        "When an agent rests, its card says what EmberDeck does not see, for example Codex in its own app. For Claude it leads to the switch “Show conversations here”.",
        "The switches for Claude are now called “Show conversations here”, “Notify me about every answer”, “Answer approvals here” and “Refresh the limits automatically”. The search finds the old names, too.",
        "Approvals no longer pop up over Standby. You see who is waiting and open the request with a tap.",
        "Messages no longer cover the clock in Standby. New ones are highlighted at the bottom for a moment, urgent ones from Home Assistant until you have read them.",
        "“Confirmation after a tap”: one switch in the phone's or tablet's menu hides every message that only says a tap worked. You still see errors.",
        "How a phone or tablet is connected is now in its menu under “Connection”. It is calmer above the cards.",
        "Android app: the screen stays on while the PC is connected. Once the PC has been gone for about three minutes, the phone may lock again.",
        "iPhone: the row with the menu sits lower, so the cards have more room. The guide “First to the Home Screen” knows the new button of iOS 27.",
        "The installer ends with one calm page. “Start and set up now”, “Start with Windows” and “Send anonymous usage numbers” are preselected there for new installations; take out what you do not want. Updates change nothing.",
        "An imported profile leaves your decisions on this PC alone, for example about Discord text channels, Claude limits and updates.",
      ],
      fixed: [
        "Approvals: after turning, “Allow” waits for a moment again, so nothing is allowed by accident. Every invisible character in a command is marked now.",
        "Muting in the mixer also counts for calls when Windows uses another microphone for them.",
        "WhatsApp and other apps from the Microsoft Store have their proper name and picture in the mixer and the window list.",
        "The tap feedback shows in the settings, in every window and while you customise the layout, too. With animations switched off in Windows it lights up briefly, and the settings say why.",
        "EmberDeck on the iPhone: opened from the Home Screen, the cards are in the right place below the clock at once.",
        "Turning a phone, tablet or screen: open windows, typed text and a pulled slider stay.",
        "Times on phones and tablets are right even when the device's clock differs from the PC's.",
        "The place in the track is right after you switched to another player, too.",
        "The visualizer also moves when the player is turned down low.",
        "Codex and Claude Code: EmberDeck says why an agent is not connected, finds freshly installed programs, too, and uses the model you chose in the Claude terminal.",
        "Claude only counts as finished once its helpers in the background are done. Codex goes on working while a helper is still busy.",
        "Codex: umlauts and other special letters in titles and answers are now readable.",
        "Discord: when Discord does not answer, EmberDeck says so and offers “Try again”. When 12 favourites are kept already, it says that.",
        "Timer: pausing right after the start shows it as paused, and “Do not disturb” comes on again when you restart it straight away.",
        "With “Reduce motion” the HDR switch no longer glides, either, and during a game small parts of the cards stay still, too.",
      ],
    },
  }),
  release("0.36.1", [
    "Die Lautstärke lässt sich vom Handy und Tablet wieder einstellen. Seit 0.36.0 sprang jeder Regler dort zurück.",
    "Audioprofile mit gespeicherter Lautstärke und Shortcuts für die Lautstärke gehen wieder, auch am PC.",
    "Neu im Menü auf Handy und Tablet: Stört dich die Meldung „… wird gestartet“, schalte sie dort aus. Fehler siehst du weiter.",
    "Macht ein Shortcut vom Handy einen Screenshot, steht danach da, dass er am PC gespeichert ist.",
  ], [
    "You can set the volume from your phone and tablet again. Since 0.36.0 every slider there jumped back.",
    "Audio profiles with a saved volume and shortcuts for the volume work again, on the PC too.",
    "New in the menu on phones and tablets: if the message “Starting …” bothers you, switch it off there. You still see errors.",
    "When a shortcut takes a screenshot from your phone, it now says that the picture is saved on the PC.",
  ], {
    de: {
      added: [
        "Meldung beim Starten: Der Schalter steht am Handy und Tablet im Menü unten links und gilt nur für dieses Gerät. Du siehst ihn, wenn das Gerät Programme und Shortcuts starten darf. Am Anfang ist die Meldung an.",
      ],
      changed: [
        "Screenshots und Clips, die ein Shortcut oder ein Knopf in einem eigenen Widget vom Handy auslöst: Das Gerät sagt „am PC gespeichert“, sobald die Datei da ist. Vorher stand dort nur „… wird gestartet“.",
      ],
      fixed: [
        "Jeder Lautstärkeregler auf Handy und Tablet sprang mit „Ungültige Anfrage: volume“ zurück.",
        "Audioprofile mit gespeicherter Lautstärke brachen mit derselben Meldung ab, auch am PC.",
        "Shortcuts für die Lautstärke (fester Wert, lauter, leiser, stumm) brachen mit einem Fehler ab.",
        "Der Sleep-Timer als Knopf in einem eigenen Widget startete nicht vom Handy.",
      ],
    },
    en: {
      added: [
        "Message when something starts: the switch is in the menu at the bottom left on your phone or tablet and applies to that device only. You see it when the device may start programs and shortcuts. The message is on at first.",
      ],
      changed: [
        "Screenshots and clips that a shortcut or a button of your own widget takes from a phone: the device says “saved on the PC” once the file is there. Before, it only said “Starting …”.",
      ],
      fixed: [
        "Every volume slider on phones and tablets jumped back with “Invalid request: volume”.",
        "Audio profiles with a saved volume stopped with the same message, on the PC too.",
        "Shortcuts for the volume (a fixed value, louder, quieter, mute) stopped with an error.",
        "The sleep timer as a button of your own widget did not start from a phone.",
      ],
    },
  }),
  release("0.36.0", [
    "Fotos und Dateien schickst du jetzt vom Handy direkt an deinen PC. Das neue Widget „Vom Handy“ zeigt sie, und auch die Mitteilungen deines Android-Handys.",
    "Neues Widget „Aufnahme“: ein Screenshot von jedem Bildschirm mit einem Tipp. Auf Wunsch speichert es auch, was gerade passiert ist, als Clip.",
    "Shortcuts können jetzt fast alles, was EmberDeck kann, auch mehreres nacheinander, und starten sofort. Du baust sie direkt auf dem Dashboard.",
    "Eigene Widgets baust du jetzt direkt auf dem Dashboard: lang drücken, „Widget bearbeiten“, dann antippen, was du sehen willst. Sie sehen auch ruhiger aus.",
    "Neues Widget „HDR“: Schalte HDR für jeden Bildschirm mit einem Tipp an und aus, auch vom Handy oder Tablet.",
    "Der Audiomixer zeigt nur noch dein Spiel und was du wirklich hörst, jede App genau einmal. Soll eine immer da sein, tippe oben rechts am Mixer und dann auf die App.",
  ], [
    "Send photos and files from your phone straight to your PC. The new “From your phone” widget shows them, and the notifications of your Android phone, too.",
    "New “Capture” widget: a screenshot of any screen with one tap. If you like, it also saves what just happened as a clip.",
    "Shortcuts can now do almost everything EmberDeck can, also several things in a row, and start at once. You build them right on the dashboard.",
    "Build your own widgets right on the dashboard: hold one, tap “Edit widget”, then tap what you want to see. They look calmer, too.",
    "New “HDR” widget: switch HDR of each screen on and off with one tap, also from your phone or tablet.",
    "The audio mixer now shows only your game and what you actually hear, every app just once. To keep one there all the time, tap the button at the top right of the mixer, then the app.",
  ], {
    de: {
      added: [
        "An den PC senden: Öffne am Handy unten links das Menü, wähle „An den PC senden“ und such die Fotos aus. Schläft das Handy ein, geht es danach von selbst weiter. Alles landet am PC in einem eigenen Ordner, und EmberDeck öffnet nichts davon. Musst du noch einmal auswählen, nimm ruhig alles: Was schon am PC ist, bleibt weg.",
        "In der EmberDeck-App für Android geht es auch aus jeder anderen App: Teilen, dann „An den PC“.",
        "Vom Handy: Das Widget zeigt die neuesten Fotos, ein Tipp öffnet den Ordner. Welche Apps Mitteilungen schicken, wählst du in der EmberDeck-App. Ein Tipp auf eine Mitteilung zeigt den ganzen Text. Einmalcodes und dein Arbeitsprofil bleiben auf dem Handy; Codes erkennt die App an Wörtern, also nicht jeden. EmberDeck speichert keine Mitteilung, und bei gesperrtem Windows siehst du nur App-Namen und Anzahl.",
        "Mitteilungen vom Handy sind aus, bis du sie am PC, in der App und in Android erlaubst. Am Handy findest du sie unten links im Menü unter „Mitteilungen am PC zeigen“. Stecke das Handy vorher einmal per USB-Kabel an, dann bekommt die App ihr Update.",
        "Aufnahme: Wähl in der Karte deine Bildschirme, jeder wird eine eigene Taste. Die letzten Aufnahmen siehst du auf dem Deck und kannst sie kopieren, öffnen oder löschen. Ordner und Tastenkürzel stehen in den Einstellungen unter „Aufnahme“. EmberDeck lädt nichts hoch.",
        "Clips: Ein Tipp speichert die letzten 5 Sekunden bis 5 Minuten, so lang du willst: den ganzen Bildschirm und den Ton vom PC, auch mit Stimmen aus Gesprächen, aber ohne dein Mikrofon. Das ist aus, bis du es einschaltest, nur in Spielen oder immer. Ein Zeichen in der Leiste zeigt, wann es läuft, und führt zum Schalter. Bis zum Tipp bleibt alles im Arbeitsspeicher. Es braucht Windows 11 und eine passende Grafikkarte.",
        "Mit der Taste „Bereich“ nimmst du am PC nur einen Ausschnitt oder ein Fenster auf, im Spiel den ganzen Bildschirm.",
        "Aufnahme am Handy oder Tablet: Mit dem Recht „PC-Steuerung“ löst du Screenshots und Clips aus, die Dateien bleiben am PC. Hast du Clips am PC einmal erlaubt, schaltest du sie auch am Handy ein und aus. Welche Tasten es zeigt, wählst du am PC unter „Handy & Tablet“: auf die Karte tippen, dann „Einstellen“.",
        "Shortcuts: Apps und Spiele starten, Seiten, Ordner und Windows-Einstellungen öffnen, Tasten drücken, Text eintippen, Musik, Ton, HDR, Helligkeit, Ansicht, Theme, Timer und mehr. Discord, Home Assistant, Claude Code und Codex kommen dazu, wenn du sie eingerichtet hast (freiwillig).",
        "Auf Wunsch zeigt die Shortcuts-Karte andere Knöpfe, solange ein bestimmtes Programm vorne ist. Das ist aus, bis du es beim Bearbeiten für die ganze Karte einschaltest, und geht nur am PC.",
        "HDR: Das neue Widget zeigt für jeden Bildschirm einen Schalter. Kann ein Bildschirm kein HDR, steht das da. Beim Umschalten kann er kurz dunkel werden, das macht Windows. Ein Handy oder Tablet braucht dafür das Recht „PC-Steuerung“.",
        "Eigene Widgets: acht fertige zum Loslegen, eine Suche, die Alltagswörter versteht, und Symbole für deine Knöpfe. Zustände stehen auf Wunsch in Worten da statt als 1 und 0.",
        "Knöpfe in eigenen Widgets können jetzt alles, was ein Shortcut kann: Programme starten, Tasten drücken, mehreres nacheinander.",
        "Die Hardware-Karte sagt bei der Grafikkarte jetzt auch, wie voll ihr Speicher (VRAM) ist, wo Platz dafür ist. Du musst nichts einschalten.",
        "iPhone und iPad koppeln: Fotografiere in EmberDeck einfach den QR-Code am PC. Abtippen geht weiter. Das Foto bleibt auf dem Gerät.",
        "Die Seite zeigt dir Schritt für Schritt, wie EmberDeck auf den Home-Bildschirm kommt.",
      ],
      changed: [
        "Drück lange auf die Shortcuts-Karte, tippe „Shortcuts bearbeiten“ und wähle links aus, was der Knopf tun soll. Name und Symbol kommen von selbst. Ein Tastenkürzel drückst du einfach, und mehrere Schritte sortierst du als Karten. Mit „Ausprobieren“ siehst du gleich, ob es klappt. Deine Shortcuts und Gruppen bleiben.",
        "Eigene Widgets bearbeiten: Links steht alles zur Auswahl, rechts dein echtes Widget. Tippe an, was du sehen willst, tippe ein Teil an, um es zu ändern, und zieh, um zu sortieren. Gespeichert wird sofort, und jeder Schritt lässt sich zurücknehmen. Das ersetzt den Baukasten, deine Widgets und Vorlagen bleiben.",
        "Neue Shortcuts-Karten und eigene Widgets starten leer und zeigen dir gleich, wie du sie füllst. Fertige Widgets findest du dort auch. Was du schon hast, bleibt.",
        "Eigene Widgets sehen am PC ruhiger aus, auch die, die du schon hast: Werte in der Mitte, ohne Kästen, Zahlen in der Textfarbe. Deine eigenen Farben bleiben.",
        "Was du selbst baust, startet sofort, ob Shortcut oder Knopf in einem eigenen Widget. Mit „Jedes Mal fragen“ siehst du vorher, was gleich passiert. Knöpfe zum Sperren, Neustarten oder Herunterfahren, die du schon hast, fragen weiter, bis du „Nicht mehr fragen“ anhakst.",
        "Was aus einer fremden Datei kommt, fragt einmal, vor dem ersten Start, und zeigt alles, was es tut. Shortcuts, die schon vorher gefragt haben, fragen weiter, bis du „Nicht mehr fragen“ anhakst.",
        "Shortcuts mit mehreren Schritten: Klappt ein Schritt nicht, sagt die Meldung welcher, und danach läuft nichts mehr.",
        "Shortcuts vom Handy: Das Gerät braucht die Rechte für jeden Schritt. Nimmst du ihm ein Recht, hört der Shortcut auf.",
        "Deine Bildschirme heißen jetzt überall wie in Windows: Monitor 1, Monitor 2.",
        "Audiomixer: Die Ausgabe steht immer vorn, das Mikrofon hinten, und solange du ihn berührst, wechselt nichts den Platz. Eine App, die du dort stumm schaltest, bleibt stehen, bis du sie wieder laut stellst oder schließt.",
        "Audiomixer: Hat dein Headset eine eigene Ausgabe für Gespräche, sagt der erste Regler, welche er stellt.",
        "Der Sleep-Timer blendet Musik jetzt auf jedem Ausgabegerät aus, Gespräche nie.",
        "Neues Recht „Dateien an den PC senden“: Schon gekoppelte Geräte bekommen es nur, wenn sie bisher alles durften. Hast du etwas eingeschränkt, bleibt alles, wie es ist.",
        "Der QR-Code für iPhone und iPad gilt jetzt 10 Minuten.",
        "Benutzt ein anderes Programm den Port für Handy & Tablet, nimmt EmberDeck von selbst einen freien. Ist schon ein Gerät gekoppelt, sagt EmberDeck dir, wer ihn benutzt.",
        "Wechselst du später einmal zu einer älteren Version zurück, bleibt mehr erhalten: Neuere Kacheln, Tastenkürzel und Shortcuts warten im Profil. Dort steht dann „Braucht ein neueres EmberDeck.“",
        "Nur 0.35.3 und älter können das noch nicht: Dort verschwinden die neuen Widgets und Shortcuts mit neuen Schritten für immer. Exportiere vorher dein Profil.",
      ],
      fixed: [
        "Sicherheit: Discord-Knöpfe in einem Widget aus einer fremden Datei fragten nie. Jetzt fragen sie vor dem ersten Start.",
        "Sicherheit: Stellst du dein Profil aus einer Datei wieder her, sind ihre Tastenkürzel zuerst ausgeschaltet.",
        "Der OLED-Schutz endete, wenn sich nur HDR, Farben oder Bildrate eines Bildschirms änderten.",
        "Audiomixer: Auf niedrigen Karten sprang die Lautstärke beim Antippen. Jetzt geht sie mit deinem Finger mit.",
        "Verbinden sich Kopfhörer, während du die Lautstärke ziehst oder stumm schaltest, behalten sie ihre eigene.",
        "Ein größeres eigenes Widget konnte weniger zeigen als ein kleineres. Aktionen auf Ringen, Balken und Verläufen taten nichts.",
        "Mit der Maus kommst du jetzt in jeder Reihe bis ans Ende, zum Beispiel in den Einstellungen auf kleinen Bildschirmen: Mausrad drehen oder ziehen.",
        "Warnungen zu Akkus und Laufwerken kommen jetzt auch, wenn die Karte nur auf dem Handy oder Tablet liegt.",
        "EmberDeck steht nicht mehr selbst im Audiomixer.",
        "Die VRAM-Kachel der Gaming-Ansicht zeigt jetzt, wie voll der Grafikspeicher ist.",
        "Lehnt Windows, Discord oder Home Assistant etwas ab, liest du jetzt den Grund.",
        "Mit großer Schrift war der Code zum Koppeln von iPhone und iPad abgeschnitten.",
        "Android-App: Nach dem Drehen des Handys waren zwei Bildschirme an den Seiten abgeschnitten.",
        "Der Speedtest zeigte manchmal 0 Mbit/s, wenn alle Daten auf einmal durchgingen.",
        "Ein abgeschnittenes Emoji in einem Namen oder einer Notiz konnte verhindern, dass dein Profil gespeichert wird.",
        "Ein Timer konnte stumm bleiben, wenn im selben Moment ein anderer angehalten wurde.",
      ],
    },
    en: {
      added: [
        "Send to the PC: on your phone, open the menu at the bottom left, choose “Send to the PC” and pick the photos. If the phone goes to sleep, it continues by itself afterwards. Everything goes into a folder of its own on the PC, and EmberDeck opens none of it. If you have to choose again, simply take everything: what is on the PC already is left out.",
        "With the EmberDeck app for Android it works from any other app, too: Share, then “To the PC”.",
        "From your phone: the widget shows the newest photos, and a tap opens the folder. You choose in the EmberDeck app which apps send notifications. A tap on a notification shows the whole text. One-time codes and your work profile stay on the phone; the app recognises codes by their wording, so not every one. EmberDeck saves no notification, and while Windows is locked you see only app names and how many there are.",
        "Notifications from your phone are off until you allow them on the PC, in the app and in Android. On the phone you find them in the menu at the bottom left under “Show notifications on the PC”. Plug the phone in with a USB cable once before, then the app gets its update.",
        "Capture: choose your screens on the card, and each becomes a key of its own. The deck shows the last captures, and you can copy, open or delete them there. Folder and keyboard shortcut are in the settings under “Capture”. EmberDeck uploads nothing.",
        "Clips: one tap saves the last 5 seconds to 5 minutes, as long as you like: the whole screen and the PC's sound, voices from calls included, but not your microphone. This is off until you switch it on, only in games or always. A sign in the bar shows when it is running and leads to the switch. Until you tap, everything stays in memory. It needs Windows 11 and a suitable graphics card.",
        "With the “Area” key you capture only a part of the screen or a window on the PC, in a game the whole screen.",
        "Capture on a phone or tablet: with the right “PC controls” you trigger screenshots and clips; the files stay on the PC. Once you have allowed clips on the PC, you can switch them on and off on your phone, too. Which keys it shows you choose on the PC under “Phone & tablet”: tap the card, then “Set up”.",
        "Shortcuts: start apps and games, open pages, folders and Windows settings, press keys, type a text, music, sound, HDR, brightness, view, theme, timer and more. Discord, Home Assistant, Claude Code and Codex join in once you have set them up (optional).",
        "If you like, the shortcuts card shows other buttons while a certain program is in front. This is off until you switch it on for the whole card while you edit it, and works on the PC only.",
        "HDR: the new widget shows a switch for every screen. If a screen has no HDR, it says so. The screen can go dark for a moment while Windows switches. A phone or tablet needs the right “PC controls” for it.",
        "Your own widgets: eight ready-made ones to start from, a search that understands everyday words, and symbols for your buttons. If you like, states stand there in words instead of 1 and 0.",
        "Buttons in your own widgets can now do everything a shortcut can: start programs, press keys, several things in a row.",
        "The hardware card now also says how full your graphics card's memory (VRAM) is, where there is room. There is nothing to switch on.",
        "Pairing an iPhone or iPad: in EmberDeck, just photograph the QR code on the PC. Typing the short code still works. The photo stays on the device.",
        "The page shows you step by step how EmberDeck gets onto the Home Screen.",
      ],
      changed: [
        "Hold the shortcuts card, tap “Edit shortcuts” and choose at the left what the button should do. Name and symbol come by themselves. You simply press a key combination, and you sort several steps as cards. “Try it out” shows at once whether it works. Your shortcuts and groups stay.",
        "Editing your own widgets: everything to choose from is at the left, your real widget at the right. Tap what you want to see, tap a part to change it, and drag to sort. It is saved at once, and every step can be undone. This replaces the builder; your widgets and templates stay.",
        "New shortcuts cards and widgets of your own start empty and show you at once how to fill them. Ready-made widgets are there, too. What you already have stays.",
        "Your own widgets look calmer on the PC, also those you already have: values in the middle, without boxes, numbers in the colour of the text. Your own colours stay.",
        "What you build yourself starts at once, a shortcut as well as a button in your own widget. With “Ask every time” you see beforehand what is about to happen. Buttons for locking, restarting or shutting down that you have already go on asking until you tick “Don't ask again”.",
        "What comes from somebody else's file asks once, before its first start, and shows everything it does. Shortcuts that asked before go on asking until you tick “Don't ask again”.",
        "Shortcuts with several steps: if a step does not work, the message says which one, and nothing runs after it.",
        "Shortcuts from your phone: the device needs the rights for every step. If you take a right away, the shortcut stops.",
        "Your screens now have the same names everywhere as in Windows: Monitor 1, Monitor 2.",
        "Audio mixer: the output is always first and the microphone last, and nothing changes places while you touch it. An app you mute there stays until you unmute or close it.",
        "Audio mixer: if your headset has an output of its own for calls, the first fader says which one it moves.",
        "The sleep timer now fades music on every output, but never a call.",
        "New right “Send files to the PC”: devices you paired before get it only if they were allowed everything. If you restricted anything, all of it stays as it is.",
        "The QR code for iPhone and iPad is now valid for 10 minutes.",
        "If another program uses the port for phones and tablets, EmberDeck takes a free one by itself. If a device is paired already, EmberDeck tells you who uses it.",
        "If you ever go back to an older version later, more stays: newer tiles, hotkeys and shortcuts wait in your profile. They then say “Needs a newer EmberDeck.”",
        "Only 0.35.3 and older cannot do that yet: there the new widgets and shortcuts with new steps disappear for good. Export your profile first.",
      ],
      fixed: [
        "Security: Discord buttons in a widget from somebody else's file never asked. Now they ask before their first start.",
        "Security: when you restore your profile from a file, its hotkeys are switched off at first.",
        "OLED protection ended when only HDR, the colours or the refresh rate of a screen changed.",
        "Audio mixer: on low cards the volume jumped when you tapped. Now it goes with your finger.",
        "If headphones connect while you drag the volume or mute it, they keep their own.",
        "A larger widget of your own could show less than a smaller one. Actions on rings, bars and graphs did nothing.",
        "With a mouse you now get to the end of every row, for example in the settings on small screens: turn the wheel or drag.",
        "Warnings about batteries and drives now also come when the card is only on your phone or tablet.",
        "EmberDeck no longer shows up in the audio mixer itself.",
        "The VRAM tile of the gaming view now shows how full the graphics memory is.",
        "When Windows, Discord or Home Assistant refuses something, you now read the reason.",
        "With large print, the code for pairing an iPhone or iPad was cut off.",
        "Android app: after turning the phone, two screens were cut off at the sides.",
        "The speed test sometimes showed 0 Mbit/s when all data went through in one go.",
        "An emoji that was cut off in a name or a note could keep your profile from being saved.",
        "A timer could stay silent when another one was paused at the same moment.",
      ],
    },
  }),
  release("0.35.3", [
    "Nach dem Tippen bleibt kein Rahmen mehr stehen, weder um Widgets und Kacheln noch um die Menüleiste. Auch nicht auf Handy und Tablet.",
    "Updates beenden EmberDeck jetzt sauber. Danach steht nicht mehr „EmberDeck wurde nicht normal beendet“ da, obwohl alles in Ordnung war.",
    "Shortcuts mit mehreren Schritten starten auch vom Handy. Startet etwas nicht, steht da, warum.",
    "Importierte Shortcuts mit mehreren Schritten fragen jetzt immer nach, am PC und am Handy.",
    "Ein iPhone oder iPad, das zu alt für EmberDeck ist, sagt das jetzt klar und nennt, was nötig ist.",
  ], [
    "No frame stays after a tap any more, neither around widgets and tiles nor around the menu bar. On phones and tablets too.",
    "Updates now close EmberDeck properly. It no longer says “EmberDeck did not close normally” afterwards although nothing was wrong.",
    "Shortcuts with several steps start from your phone too. When something does not start, it says why.",
    "Imported shortcuts with several steps now always ask, on the PC and on your phone.",
    "An iPhone or iPad that is too old for EmberDeck now says so clearly and names what is needed.",
  ], {
    de: {
      changed: [
        "Zu alter Browser (E-BROWSER-OLD): Die Meldung nennt, was nötig ist. Auf iPhone und iPad ist das iOS oder iPadOS 17, auf Android Chrome 122 oder die EmberDeck-App. „Es klappt nicht?“ am PC sagt dasselbe.",
        "Bilderrahmen am PC: Die Pfeile sind bei Berührung nur zu sehen, solange der Finger auf dem Bild liegt. Links oder rechts tippen blättert weiter wie bisher.",
        "Mitgelieferte Bausteine aktualisiert (WebView2, Audio, Symbole).",
      ],
      fixed: [
        "Sicherheit: Eine Art importierter Kachel mit mehreren Schritten konnte ohne Nachfrage von einem gekoppelten Handy starten. Sie fragt jetzt immer, auch in Profilen, die du schon hast.",
        "„Persönliches weglassen“ beim Export lässt jetzt auch die Namen deiner Audiogeräte, gewählte Akku-Geräte, den Bilderordner von Standby und eine eigene Ping-Adresse weg.",
        "Nach dem Tippen blieb oft ein Rahmen oder eine hellere Fläche um ein Widget, eine Kachel oder die Menüleiste stehen. Mit der Tastatur siehst du den Rahmen weiter.",
        "Das Setup beendete EmberDeck bei jedem Update mit Gewalt, wenn kein Knopf in der Taskleiste war. Jetzt speichert EmberDeck und schließt sich selbst, und das Update dauert etwa 20 Sekunden kürzer.",
        "Shortcuts mit mehreren Schritten ohne eigenes Ziel sagten am Handy „Nur am PC möglich.“",
        "Beim Auswählen eines Programms siehst du nur noch Dateien, die starten können. Fehlt ein Programm, Skript oder Ordner, steht das da. „Abbrechen“ vor dem Start zeigt keinen Fehler mehr.",
        "„Sicherheit & Kompatibilität“ zeigt jeden Start, den Windows blockiert hat, auch vom Handy.",
        "iPhone und iPad ab iOS 15.4 bis 16.4 zeigten nur „Bitte die Seite neu laden“ (E-LOAD-FAILED), was nie half.",
        "Die kleinste Discord-Karte schnitt auf einem quer gehaltenen kleinen Handy im Browser den Namen des Kanals ab.",
        "PC-Steuerung: Der Name von „Nicht stören“ war auf niedrigen Kacheln auf Englisch abgeschnitten.",
      ],
    },
    en: {
      changed: [
        "Browser too old (E-BROWSER-OLD): the message names what is needed. That is iOS or iPadOS 17 on iPhone and iPad, and Chrome 122 or the EmberDeck app on Android. “Not working?” on the PC says the same.",
        "Photo frame on the PC: when you touch it, the arrows show only while your finger is on the picture. Tapping left or right still turns the pictures as before.",
        "Updated bundled components (WebView2, audio, icons).",
      ],
      fixed: [
        "Security: one kind of imported tile with several steps could start from a paired phone without a question. It now always asks, also in profiles you already have.",
        "“Leave out personal data” in an export now also leaves out the names of your audio devices, chosen battery devices, the picture folder of Standby and an own ping address.",
        "After a tap, a frame or a lighter background often stayed around a widget, a tile or the menu bar. With the keyboard you still see the frame.",
        "The setup ended EmberDeck by force at every update when it had no taskbar button. Now EmberDeck saves and closes itself, and the update takes about 20 seconds less.",
        "Shortcuts with several steps and no target of their own said “Only possible on the PC.” on a phone.",
        "When you choose a program you now only see files that can start. If a program, script or folder is missing, it says so. “Cancel” before a start no longer shows an error.",
        "“Security & compatibility” shows every start that Windows blocked, also from a phone.",
        "iPhone and iPad from iOS 15.4 up to 16.4 only showed “Please reload the page” (E-LOAD-FAILED), which never helped.",
        "The smallest Discord card cut off the channel's name on a small phone turned sideways in a browser.",
        "PC controls: the name “Do not disturb” was cut off on low tiles.",
      ],
    },
  }),
  release("0.35.2", [
    "Discord am Handy: Tippe oben in der Karte auf den Namen. Dort siehst du alle deine Server, trittst einem Sprachkanal bei und merkst ihn mit dem Stern als Favorit.",
    "Das Wetter ist am Handy sofort da. Tippe darauf und wische durch die Stunden mit Regen, Sonnenaufgang und Sonnenuntergang.",
    "Unterwegs über Tailscale: Dein Handy wechselt jetzt von selbst, mit demselben Symbol und ohne Nachfrage. Öffne EmberDeck nach dem Update einmal zu Hause.",
    "Feste Seiten am Handy: Codex, Claude Code, Kalender und OLED-Schutz funktionieren jetzt, wenn das Gerät die Rechte hat. Auf der Discord-Seite stellst du jede App einzeln ein.",
    "Updates kommen schneller, und dein Handy sagt Bescheid, wenn eins bereit ist. Ein Tipp installiert es.",
  ], [
    "Discord on your phone: tap the name at the top of the card. There you see all your servers, join a voice channel and keep it as a favourite with the star.",
    "The weather is there at once on your phone. Tap it and swipe through the hours with rain, sunrise and sunset.",
    "On the road through Tailscale: your phone now changes over by itself, with the same icon and without asking. Open EmberDeck once at home after the update.",
    "Fixed pages on your phone: Codex, Claude Code, the calendar and OLED protection now work when the device has the rights. On the Discord page you set every app on its own.",
    "Updates arrive sooner, and your phone tells you when one is ready. One tap installs it.",
  ], {
    de: {
      added: [
        "Discord am Handy und Tablet (freiwillig, Recht „Discord bedienen“): Ein Tipp auf den Namen, „Alle Server“ oder „Beitreten“ öffnet ein Menü mit dem Gespräch, deinen Favoriten und allen Servern samt Sprachkanälen. Beitreten, wechseln oder mit dem Stern als Favorit merken. Textkanäle und Nachrichten bleiben am PC.",
        "Ist ein Update fertig geladen und kommt es nicht von selbst, zeigen Handy und Tablet „Jetzt installieren“ und „Später“. Das Gerät braucht dafür das Recht „PC-Aktionen“.",
      ],
      changed: [
        "Neues Wetter-Blatt am Handy und Tablet: die Stunden als eine Reihe zum Wischen, mit Regen, Sonnenaufgang und Sonnenuntergang, darunter jeder Tag mit einem Balken von der tiefsten bis zur höchsten Temperatur.",
        "Die Seite „Discord Stream“ hat am Handy und Tablet den ganzen Audiomixer: Discord, Spotify, dein Spiel und andere Apps einzeln.",
        "Unterwegs über Tailscale (freiwillig): Seite und Symbol bleiben dieselben, der Wechsel geht von selbst, zu Hause und zurück.",
        "EmberDeck sucht alle 30 Minuten nach einer neuen Version. „Automatisch“ installiert sie frühestens 30 Minuten nach dem Erscheinen statt nach 3 Stunden.",
      ],
      fixed: [
        "iPhone und iPad unterwegs: „Auch unterwegs nutzen?“ kam bei jedem Öffnen wieder, und nach dem Tippen erschienen die Leisten des Browsers.",
        "„Wetter nicht erreichbar“ stand am Handy bis zu 15 Minuten da, wenn es geschlafen oder das Netz gewechselt hatte. Auch Kalender, Nachrichten, Kurse, GitHub, Bilderrahmen, Spiele und Steam-Freunde sind nach einer Unterbrechung jetzt sofort wieder da.",
        "Codex, Claude Code, Kalender und OLED-Schutz sagten auf den festen Seiten „Für dieses Gerät nicht freigegeben“, obwohl alles erlaubt war.",
        "Eine große Spielebibliothek (ab etwa 80 Spielen) konnte die Verbindung zum Handy trennen. Die Cover laden jetzt nach und nach und sind nach dem Aufwachen wieder da.",
        "Ein Gerät mit eigenen Seiten und ohne automatische Ansichten sagte „EmberDeck ist am PC noch nicht eingerichtet.“",
        "Die Android-App vergaß den Weg für unterwegs, wenn EmberDeck zu Hause beendet oder aktualisiert wurde.",
        "Discord-Seite am PC: Eine stumme App behält Regler und Namen, und Leisten-Bildschirme zeigen dort auch Apps.",
      ],
    },
    en: {
      added: [
        "Discord on phones and tablets (optional, right “Control Discord”): a tap on the name, “All servers” or “Join” opens a menu with the call, your favourites and all servers with their voice channels. Join, switch, or keep one as a favourite with the star. Text channels and messages stay on the PC.",
        "When an update is downloaded and does not come by itself, phones and tablets show “Install now” and “Later”. The device needs the right “PC actions” for it.",
      ],
      changed: [
        "New weather sheet on phones and tablets: the hours as one row to swipe, with rain, sunrise and sunset, and below them every day with a bar from its lowest to its highest temperature.",
        "The “Discord Stream” page has the whole audio mixer on phones and tablets: Discord, Spotify, your game and other apps on their own.",
        "On the road through Tailscale (optional): page and icon stay the same, and the change goes by itself, home and back.",
        "EmberDeck looks for a new version every 30 minutes. “Automatic” installs it at the earliest 30 minutes after its release instead of 3 hours.",
      ],
      fixed: [
        "iPhone and iPad on the road: “Use on the road too?” came back every time you opened EmberDeck, and after a tap the browser's bars appeared.",
        "“Weather not reachable” stayed for up to 15 minutes on a phone that had slept or changed its network. The calendar, news, prices, GitHub, the photo frame, games and Steam friends are now back at once after an interruption, too.",
        "Codex, Claude Code, the calendar and OLED protection said “Not shared with this device” on the fixed pages although everything was allowed.",
        "A large game library (from about 80 games) could cut the connection to the phone. Covers now load bit by bit and are back after the device wakes up.",
        "A device with pages of its own and without automatic views said “EmberDeck is not set up on the PC yet.”",
        "The Android app forgot the way for the road when EmberDeck closed or updated while the phone was at home.",
        "Discord page on the PC: a muted app keeps its fader and name, and bar screens show apps there, too.",
      ],
    },
  }),
  release("0.35.1", [
    "Handy koppeln: Das Fenster am PC passt jetzt auf jeden Bildschirm, auch auf einen kleinen neben dem PC. Passt nicht alles darauf, scrollst du mit Finger, Mausrad oder Tastatur.",
    "Dieses Fenster und die Frage vor einem Programmstart haben jetzt die Farben deines Themes, hell oder dunkel.",
    "Vorhandene Layouts stehen beim Koppeln nebeneinander statt in einer langen Liste.",
  ], [
    "Pairing a phone: the window on the PC now fits every screen, also a small one beside the PC. If not everything fits, scroll with your finger, the wheel or the keyboard.",
    "This window and the question before a program starts now have the colours of your theme, light or dark.",
    "Existing layouts stand side by side when you pair a device, not in a long list.",
  ], {
    de: {
      changed: [
        "Eigene Fenster von EmberDeck nehmen die Farben deines Themes: „Gerät koppeln?“ und die Frage, bevor etwas aus einem Profil startet, hell oder dunkel, unter Windows 11 auch die Titelleiste. Jeder Text bleibt gut lesbar. Mit einem Windows-Kontrastdesign gelten dessen Farben.",
        "Beim Koppeln stehen Rechte und Layouts auf breiten Bildschirmen nebeneinander, die Layouts in höchstens zwei Reihen. So siehst du alles auf einmal, auch auf einem niedrigen Touch-Bildschirm.",
        "Kommst du von einer älteren Version direkt auf 0.35.1, zeigt die Karte „Neu in EmberDeck“ die Neuheiten von 0.35.",
      ],
      fixed: [
        "„Gerät koppeln?“ richtete seine Höhe nach dem Hauptmonitor. Auf einem kleinen Bildschirm neben dem PC standen „Zulassen“ und „Abbrechen“ dadurch unter dem Rand, und scrollen ging nicht. Jetzt bleibt das Fenster ganz auf seinem Bildschirm, und die Knöpfe sind immer zu sehen. Die Frage vor einem Programmstart hatte denselben Fehler.",
        "Installer: Kann eine vorhandene Installation nicht aktualisiert werden, weil sie außerhalb von „Programme“ liegt, kündigt die erste Seite keinen Treiber mehr an und passt auf 800 × 480 ohne Scrollen.",
      ],
    },
    en: {
      changed: [
        "EmberDeck's own windows take the colours of your theme: “Pair this device?” and the question before something from a profile starts, light or dark, on Windows 11 the title bar too. Every text stays easy to read. With a Windows contrast theme its colours apply.",
        "When you pair a device, rights and layouts stand beside each other on wide screens, the layouts in two rows at most. So you see everything at once, on a low touch screen too.",
        "If you come from an older version straight to 0.35.1, the “New in EmberDeck” card shows what is new in 0.35.",
      ],
      fixed: [
        "“Pair this device?” took its height from the main monitor. On a small screen beside the PC, “Allow” and “Cancel” stood below the edge, and scrolling was not possible. Now the window stays on its screen as a whole, and the buttons are always in sight. The question before a program starts had the same fault.",
        "Installer: if an existing installation cannot be updated because it is outside “Program Files”, the first page no longer announces a driver and fits on 800 × 480 without scrolling.",
      ],
    },
  }),
  release("0.35.0", [
    "Zwei Designs: Classic mit ruhigen, deckenden Flächen oder Glass, durch das du den Hintergrund siehst. Dein Layout, deine Farben und dein Theme bleiben.",
    "„Handy & Tablet“ ist ganz neu: Zieh Widgets aus dem Regal auf dein Gerät. Hoch und quer passen von selbst, und jede Änderung gilt sofort.",
    inChristmas("Neues Theme „Weihnachtsabend“: geschmückter Baum, Kerzen und ein verschneites Dorf vor dem Fenster. Du findest es unter Einstellungen › Aussehen › Themes. Es bleibt bis zum 6. Januar."),
    "Widgets tauschen: Zieh eins auf die Mitte eines anderen, und beide wechseln den Platz. Alle Seiten liegen jetzt im sehr feinen Raster und sehen aus wie vorher.",
    "Widgets passen ihren Inhalt an jede Größe an. Aufgaben und Notizen fügst du mit „+“ direkt auf der Karte hinzu, auch am Handy.",
    "EmberDeck startet bis zu zwei Sekunden schneller, und der Speedtest misst auch schnelle Leitungen wieder. Dazu der Akkustand von mehr Funkgeräten.",
  ], [
    "Two designs: Classic with calm, solid surfaces, or Glass, which shows the background through the cards. Your layout, colours and theme stay.",
    "“Phone & tablet” is all new: drag widgets from the shelf onto your device. Portrait and landscape fit by themselves, and every change counts at once.",
    inChristmas("New theme “Christmas Eve”: a decorated tree, candles and a snowed-in village outside the window. You find it under Settings › Look › Themes. It stays until 6 January."),
    "Swap widgets: drag one onto the middle of another, and the two change places. All pages are in the extra fine grid now and look as before.",
    "Widgets fit their content to any size. With “+” you add tasks and notes right on the card, on your phone too.",
    "EmberDeck starts up to two seconds faster, and the speed test works on fast lines again. Plus the battery level of more wireless devices.",
  ], {
    de: {
      added: [
        inChristmas("Theme „Weihnachtsabend“: geschmückter Tannenbaum, Geschenke, Kerzenbogen und ein verschneites Dorf vor dem Fenster, hell und dunkel, in Classic und in Glass. Es ist jedes Jahr vom 1. Dezember bis zum 6. Januar da. Danach kommt dein vorheriges Design von selbst zurück."),
        "Layout-Editor: Zieh ein Widget auf die Mitte eines anderen, und beide tauschen den Platz, auch wenn sie verschieden groß sind. Am Rand eines Widgets machen die anderen Platz. Du siehst vorher, was passiert.",
        "Designs Classic und Glass unter Einstellungen › Aussehen › Themes, unabhängig von Theme, Hell/Dunkel, Farben und Kartenstil. Nach dem Update fragt EmberDeck einmal; ohne Wahl siehst du Classic. „Schlicht“ und „Transparenz reduzieren“ bleiben in beiden deckend.",
        "„Handy & Tablet“ ist ganz neu: links alle Widgets, in der Mitte dein Gerät mit deinen echten Daten, rechts seine Seiten. Zieh ein Widget darauf oder tippe es an, die anderen Karten machen Platz.",
        "Hoch- und Querformat: Du ordnest eine Ausrichtung, die andere ordnet sich von selbst. Verschiebst du dort eine Karte, ordnest du auch diese selbst.",
        "Seiten eines Geräts: Du benennst und sortierst sie und ziehst Karten von einer auf die andere.",
        "Eigenes Design je Gerät: Unter „Einstellungen“ → „Aussehen“ wählst du für jedes Handy oder Tablet Classic oder Glass.",
        "Checkliste und Notizen: „+“ auf der Karte fügt eine Aufgabe oder Notiz hinzu, am PC und auf Geräten, die bedienen dürfen. Dort hakst du Aufgaben auch ab. Eine Liste ist überall dieselbe: Was du am Handy einträgst, steht gleich auch am PC.",
        "Widget-Bibliothek: Neben den festen Größen stellst du mit „Frei wählen“ Breite und Höhe selbst ein und siehst vorher, wo die Karte auf der Seite landet.",
        "Akkus: EmberDeck liest mehr Quellen aus Windows und Bluetooth, dazu ausgewählte Funkempfänger von Mäusen, Tastaturen, Headsets und Controllern. Geschätzte Werte tragen ein „≈“; einige Geräte melden ihren Stand weiter nur der Software des Herstellers. Empfänger fragt EmberDeck nur, wenn Windows den Wert nicht kennt; abschalten kannst du das in den Einstellungen der Akku-Karte.",
        "Speedtest: Unter „Messdienst“ wählst du zwischen Cloudflare (Standard) und LibreSpeed in Frankfurt. Der Betreiber Clouvider sieht dabei deine IP-Adresse und die übertragene Datenmenge. EmberDeck wechselt nie von selbst.",
        "Handy und Tablet: Die Gaming-Ansicht zeigt Hardware als Verlauf; in den Einstellungen des Geräts stellst du auf „Werte & Balken“ oder „Zahlenwerte“ um.",
        "Neue Version der Android-App: Handy und PC sagen Bescheid, auch wenn das Handy im WLAN läuft. Zum Aktualisieren steckst du es einmal per USB-Kabel an.",
      ],
      changed: [
        "Alle Seiten liegen jetzt im sehr feinen Raster (24 × 12), auch die von Handy und Tablet. Dabei hat sich nichts verschoben, du kannst nur feiner anordnen. Gröbere Raster findest du weiter unter Seiten & Profile.",
        "Laufwerke zeigen ihre Temperatur jetzt ohne Administratorrechte, auch auf kleinen Karten mit Platz. Nur SATA-Laufwerke unter Windows 10 brauchen die Rechte weiterhin.",
        "Meldungen von Claude und Codex räumen sich selbst auf: Erledigte Anfragen und abgelaufene Hinweise verschwinden von allein.",
        "EmberDeck startet bis zu zwei Sekunden schneller, und auch das Bild deines Geräts in „Handy & Tablet“ erscheint früher.",
        "Ohne eigene Wahl sind die Karten jetzt deckend (Classic). Kartenstil, eigene Farben, eigener Hintergrund und die Deckkraft der Menüleiste gelten weiter.",
        "Ein anderes Theme lässt Hell oder Dunkel, wie du es eingestellt hast.",
        "Handy und Tablet: Was du änderst, gilt sofort. „Bearbeiten“ und „Speichern“ gibt es nicht mehr, und beim Gestalten kannst du jeden Schritt zurücknehmen.",
        "Einstellungen und Rechte eines Geräts stehen an einem Ort. „Was darf dieses Gerät?“ hat drei einfache Antworten; was du erlaubt hast, bleibt.",
        "„Gerät koppeln“ fragt zuerst nach deinem Gerät und zeigt dann einen Schritt nach dem anderen, mit Bild.",
        "Auf Handy und Tablet zeigt jede Karte ihren Inhalt ganz, in jeder Größe. Was nicht hineinpasst, öffnet ein Tipp.",
        "Am PC enden Kalender, Fenster, Nachrichten und andere Listen unter einem ganzen Eintrag, und breite Karten zeigen mehrere Spalten.",
        "Deine eigenen Geräteseiten bleiben, wie sie sind. Nur wo das Querformat ein Streifen winziger Karten war, ordnet es sich einmal neu. Das Hochformat bleibt gleich, und du kannst es zurücknehmen.",
        "„Layout anpassen“ ist klarer: Die Leiste sagt, was du bearbeitest, Punkte zeigen das Raster, und am runden Griff einer Karte änderst du ihre Größe. Tippst du eine Karte an, stehen ihr Name, ihre Einstellungen und der Papierkorb daneben; ziehen kannst du sie an jeder Stelle.",
        "Neue Android-Geräte verbinden sich über die EmberDeck-App: einmal per USB-Kabel eingerichtet, läuft sie danach auch über WLAN, ohne neues Koppeln. Im Browser geht das nicht mehr; ein dort schon gekoppeltes Gerät läuft weiter. iPhone und iPad bleiben beim WLAN.",
        "„USB-Verbindung erlauben“ ist mit Handy & Tablet von Anfang an eingeschaltet. Hast du es ausgeschaltet, bleibt es aus. Das Android-Werkzeug von Google lädt EmberDeck weiter nur, wenn du es anforderst.",
        "Keine Windows-Mitteilung mehr am PC, wenn du etwas am Handy antippst. Rechte und Rückfragen gelten wie bisher, und das lokale Protokoll hält jede Aktion ohne Gerätenamen fest.",
        "Die Audio-Insel entfällt auf Handys. Am PC liegt sie nicht mehr über den Karten, sondern hat auf Start-Seiten ohne Medien-Widget eine eigene Zeile. Ausgeschaltet braucht sie keinen Platz.",
        "Einstellungen: Die Gruppen stehen links, die Bereiche oben; auf kleinen Panels bleibt die Übersicht. Innerhalb von fünf Minuten öffnen sie sich wieder an derselben Stelle. Die Menüleiste sortierst du per Ziehen, mit den Pfeiltasten oder über die Position.",
        "Verbindungen zeigen klarer, was läuft: Grün ist verbunden, Rot ein Fehler, neutral nicht eingerichtet. Verbundenes steht oben.",
        "Die Discord-Ansicht zeigt den Audiomixer. Textkanäle liest du im Fenster „Server & Kanäle“.",
        "Hardware-Details zeigen den durchschnittlichen Takt und den schnellsten Kern, Temperaturen stehen je Gerät zusammen; „Alle Sensoren zeigen“ nennt jeden Wert. Die Balken „Auslastung je Kern“ entfallen.",
        "Bevor ein Widget vom Dashboard oder ein Shortcut verschwindet, fragt EmberDeck nach. Rückfragen lassen sich nach knapp einer halben Sekunde bestätigen statt nach fast einer.",
      ],
      fixed: [
        "Der Speedtest brach auf schnellen Leitungen nach wenigen Sekunden ab. Jetzt misst er wieder, und lehnt ein Messdienst ab, nennt EmberDeck Dienst und Grund.",
        "Mit manchen VPNs und Routern kamen Wetter, Nachrichten, Kurse und der Speedtest nicht durch. Jetzt probiert EmberDeck jede Adresse eines Dienstes.",
        "Die Schriftgröße änderte auf vielen Karten nichts. Jetzt wirkt sie überall, und kleine Karten begrenzen sie, damit nichts abgeschnitten wird.",
        "Spotify galt als verbunden, obwohl im Profil keine gültige Client-ID stand.",
        "Ein Klick auf das Symbol im Infobereich blendete EmberDeck aus, wenn es hinter einem anderen Fenster lag. Jetzt kommt es nach vorn.",
        "Discord: Die Gesprächszeit zählt ab deinem Beitritt, egal welche Ansicht offen ist.",
        "Claude-Limits zeigen nur noch die Zeiträume, die dein Tarif hat. Die leere Zeile für 5 Stunden ist weg.",
        "Codex-Limits konnten den Restwert eines einzelnen Modells statt des ganzen Kontos zeigen.",
        "Beschädigte Cover im Steam-Ordner verhinderten ein besseres Bild; EmberDeck nimmt jetzt das nächste passende.",
        "Laufwerke: Belegung und freier Platz erscheinen sofort, Details folgen mit sichtbarem Ladehinweis.",
        "GitHub galt als angemeldet, obwohl der Schlüssel nicht mehr gültig war.",
        "Nach dem Koppeln sagte die Einrichtung, das Gerät dürfe erst nur anzeigen. Jetzt nennt sie die Rechte, die es wirklich hat.",
        "Auf Geräten ohne das Recht dafür sprangen die Kacheln für Mikrofon und Nicht stören kurz um. Jetzt sagen sie, wo du es erlaubst.",
        "Startete EmberDeck nach einem Update versteckt im Infobereich, hielt der Neuheiten-Hinweis das nächste automatische Update auf.",
        "Hilfe & Info: „Tour fortsetzen“ macht dort weiter, wo du warst, auch in einem wiederholten Kapitel. Links zu anderen Bereichen öffnen sich jetzt jedes Mal.",
        "iPhone und iPad mit iOS 17: Die Unschärfe hinter Karten und Fenstern fehlte.",
        "Installation: Autostart, Updates und Start konnten hinter dem Installieren-Knopf verschwinden. Jetzt ist alles sichtbar, auch auf niedrigen oder stark vergrößerten Bildschirmen.",
        "Auf Englisch waren einige Texte noch deutsch, zum Beispiel auf kleinen Karten des KI-Centers und im Problembericht.",
      ],
    },
    en: {
      added: [
        inChristmas("Theme “Christmas Eve”: a decorated tree, presents, a candle arch and a snowed-in village outside the window, light and dark, in Classic and in Glass. It is there from 1 December to 6 January, every year. After that your previous design comes back by itself."),
        "Layout editor: drag a widget onto the middle of another, and the two change places, also when their sizes differ. At the edge of a widget the others make room. You see beforehand what happens.",
        "Designs Classic and Glass under Settings › Look › Themes, independent of theme, light/dark, colours and card style. After the update EmberDeck asks once; without a choice you see Classic. “Flat dark” and “Reduce transparency” stay solid in both.",
        "“Phone & tablet” is all new: every widget on the left, your device with your real data in the middle, its pages on the right. Drag a widget onto it or tap one, and the other cards make room.",
        "Portrait and landscape: you arrange one orientation, and the other one arranges itself. Move a card there, and you arrange that one yourself, too.",
        "Pages of a device: you rename and sort them, and drag cards from one to another.",
        "A design of its own per device: under “Settings” → “Look” you choose Classic or Glass for each phone or tablet.",
        "Checklist and notes: “+” on the card adds a task or a note, on the PC and on devices that may control it. There you tick tasks off, too. A list is the same everywhere: what you add on the phone is on the PC at once.",
        "Widget library: besides the fixed sizes, “Custom” lets you set width and height yourself, and you see beforehand where the card lands on the page.",
        "Batteries: EmberDeck reads more sources from Windows and Bluetooth, plus selected wireless receivers of mice, keyboards, headsets and controllers. Estimated values carry a “≈”; some devices still report their level only to their maker's software. EmberDeck asks receivers only when Windows does not know the value; you can switch that off in the settings of the battery card.",
        "Speed test: “Test provider” lets you choose between Cloudflare (default) and LibreSpeed in Frankfurt. Its operator, Clouvider, sees your IP address and the amount of data transferred. EmberDeck never switches by itself.",
        "Phone and tablet: the Gaming view shows the history of your hardware; in the device's settings you switch it to “Values & bars” or “Numbers”.",
        "New version of the Android app: the phone and the PC say so, also while the phone runs over Wi-Fi. To update it, you plug it in once with a USB cable.",
      ],
      changed: [
        "All pages are in the extra fine grid (24 × 12) now, those of phones and tablets too. Nothing has moved, you can only arrange more finely. The coarser grids are still under Pages & profiles.",
        "Drives now show their temperature without administrator rights, also on small cards with room for it. Only SATA drives on Windows 10 still need those rights.",
        "Notifications from Claude and Codex tidy themselves up: settled requests and expired notices disappear on their own.",
        "EmberDeck starts up to two seconds faster, and the picture of your device in “Phone & tablet” appears sooner, too.",
        "Without a choice of your own the cards are now solid (Classic). Card style, your own colours, your own background and the opacity of the menu bar still apply.",
        "Another theme keeps light or dark the way you set it.",
        "Phone and tablet: what you change counts at once. “Edit” and “Save” are gone, and while designing you can undo every step.",
        "A device's settings and rights are in one place. “What may this device do?” has three simple answers; what you allowed stays.",
        "“Pair a device” asks for your device first, then shows one step after the other, with a picture.",
        "On phones and tablets every card shows its content whole, at any size. A tap opens what does not fit.",
        "On the PC, the calendar, windows, news and other lists end below a whole entry, and wide cards show several columns.",
        "Your own device pages stay as they are. Only where landscape was a strip of tiny cards does it rearrange itself once. Portrait stays the same, and you can undo it.",
        "“Customise layout” is clearer: the bar says what you are customising, dots show the grid, and the round grip of a card changes its size. Tap a card, and its name, its settings and the bin stand beside it; you can drag it by any part of the card.",
        "New Android devices connect with the EmberDeck app: set up once over a USB cable, it then also works over Wi-Fi, without pairing again. The browser is no longer a way to do that; a device already paired there keeps working. iPhone and iPad stay on Wi-Fi.",
        "“Allow the USB connection” is on from the start with Phone & tablet. If you switched it off, it stays off. EmberDeck still downloads Google's Android tool only when you ask for it.",
        "No Windows notification on the PC any more when you tap something on the phone. Rights and confirmations apply as before, and the local log keeps a line per action, without the device's name.",
        "The audio island is gone on phones. On the PC it no longer lies over the cards but has a row of its own on Start pages without a media widget. Switched off, it takes no room.",
        "Settings: the groups are on the left, the sections at the top; small panels keep the overview. Within five minutes they open at the same place again. You sort the menu bar by dragging, with the arrow keys or by position.",
        "Connections say more clearly what works: green is connected, red an error, neutral not set up. Connected ones come first.",
        "The Discord view shows the audio mixer. You read text channels in the window “Servers & channels”.",
        "Hardware details show the average clock and the fastest core, and temperatures are grouped by device; “Show all sensors” lists every value. The “Load per core” bars are gone.",
        "EmberDeck asks before it removes a widget from the dashboard or a shortcut. You can confirm after just under half a second instead of almost one.",
      ],
      fixed: [
        "The speed test stopped after a few seconds on fast lines. Now it measures again, and if a provider refuses, EmberDeck names the provider and the reason.",
        "With some VPNs and routers, weather, news, prices and the speed test did not get through. Now EmberDeck tries every address of a service.",
        "The font size changed nothing on many cards. Now it works everywhere, and small cards limit it so that nothing is cut off.",
        "Spotify counted as connected although the profile had no valid client ID.",
        "A click on the icon in the notification area hid EmberDeck when it was behind another window. Now it comes to the front.",
        "Discord: the call time counts from the moment you join, whichever view is open.",
        "Claude limits show only the periods your plan has. The empty row for 5 hours is gone.",
        "Codex limits could show what was left for a single model instead of the whole account.",
        "Damaged covers in the Steam folder kept a better picture away; EmberDeck now takes the next one that fits.",
        "Drives: used and free space appear at once, details follow with a visible loading note.",
        "GitHub counted as signed in although the key was no longer valid.",
        "After pairing, the setup said the device could only look at first. Now it names the rights the device really has.",
        "On devices without the right, the tiles for microphone and do not disturb flipped for a moment. Now they say where you allow it.",
        "When EmberDeck started hidden in the notification area after an update, the note about what's new held up the next automatic update.",
        "Help & info: “Continue tour” picks up where you left off, even in a chapter you are repeating. Links to other sections now open every time.",
        "iPhone and iPad with iOS 17: the blur behind cards and windows was missing.",
        "Installation: autostart, updates and start could disappear behind the install button. Now everything is visible, also on low or strongly scaled screens.",
        "In English some texts were still German, for example on small AI Center cards and in the problem report.",
      ],
    },
  }),
  release("0.34.0", [
    "Die Widget-Bibliothek zeigt jedes Widget vorher live mit deinen Daten, in drei Größen. Die Uhr hat 14 Designs mit eigenen Optionen, von Flip und Wortuhr bis Tagesbogen.",
    "Ein Tipp auf die Hardware-Karte öffnet Details: letzte Stunde, jeder Kern, Programme mit der größten Last. In der Netzwerk-Ansicht misst ein Speedtest (nur auf deinen Tipp, über Cloudflare) deinen Anschluss.",
    "Neu und freiwillig: Unterwegs über Tailscale erreichen gekoppelte Geräte EmberDeck auch außerhalb deines WLANs. Aus, bis du es einschaltest; bisher nur mit automatischen Tests geprüft.",
    "Timer: eigene Zeit und ein Alarm, der sich wiederholt, bis du ihn beendest; der Sleep-Timer hat eine eigene Zeit und „Leiser werden“. Die Audiogerät-Karte schneidet kein Gerät mehr ab.",
    "Standby zum Gestalten: sechs Vorlagen mit Live-Vorschau (Klassisch, Nachttisch, Uhr + Wetter, Info-Wand, Minimal OLED, Fotorahmen), eigene Hintergründe und jedes Widget nachträglich. „Klassisch“ bleibt Standard.",
  ], [
    "The widget library shows each widget live with your own data before you add it, in three sizes. The clock has 14 designs with their own options, from flip and word clock to day arc.",
    "A tap on the hardware card opens details: the last hour, every core, the programs with the highest load. In the network view a speed test (only when you tap it, through Cloudflare) measures your line.",
    "New and optional: on the road through Tailscale, paired devices reach EmberDeck outside your Wi-Fi too. Off until you switch it on; so far checked with automated tests only.",
    "Timer: your own time and an alarm that repeats until you end it; the sleep timer has a time of your own and “Fade out”. The audio device card no longer cuts off a device.",
    "Design your Standby: six templates with live previews (Classic, Bedside, Clock + weather, Info wall, Minimal OLED, Photo frame), your own backgrounds and any widget afterwards. “Classic” stays the default.",
  ], {
    de: {
      added: [
        "Widget-Bibliothek mit Live-Vorschau: das echte Widget mit deinen Daten im aktuellen Theme, in dem Format, das es in deinem Raster bekommt; Suche, Kategorien, drei Größen („Klein“, „Mittel“, „Groß“, sonst „Passend“) mit einer kleinen Karte, wohin es kommt, und eine Schnellauswahl bei manchen Widgets (zum Beispiel das Uhrdesign). Fehlt eine Verbindung, zeigt die Vorschau den echten „nicht verbunden“-Zustand, und „Einrichten“ öffnet die passenden Einstellungen.",
        "14 Uhrendesigns: Digital, Flip, Wortuhr, Retro-LED, LCD, Punktmatrix, Minimal, Kontur, Gestapelt, Ringe, Analog (sechs Zifferblätter), Binär, Tagesbogen und Weltuhr, jedes mit kleiner Vorschau. Eine Uhr aus einer älteren Version bleibt die digitale Uhr, die sie war.",
        "Optionen je Uhr: Farbe, Schrift, 12 oder 24 Stunden, Sekunden, Datum mit Wochentag und Kalenderwoche, Leuchten und Animation; die Wortuhr auch auf Englisch, die Weltuhr mit bis zu vier Orten. Der Flip animiert immer, auch mit „Bewegung reduzieren“. Der Tagesbogen nutzt Sonnenauf- und -untergang aus der Wetterabfrage.",
        "Hardware-Details: Ein Tipp auf eine Zeile der Hardware-Karte öffnet die Reiter CPU, GPU, RAM, Laufwerke, Netzwerk und Temperaturen mit der letzten Stunde als Verlauf, der Last jedes Kerns und den fünf Programmen mit der größten Prozessor-, Grafik- oder Speicherlast (nur Namen). Netzwerkverkehr je Programm zeigt EmberDeck nicht. Auf Handy und Tablet öffnet es im Blatt der Karte; die Programmlisten brauchen dort den Datenbereich „Windows“.",
        "Speedtest in der Netzwerk-Ansicht („Speedtest starten“): Ping, Jitter, Download, Upload und Ping unter Last in 10 bis 30 Sekunden, nur auf deinen Tipp, mit Rückfrage bei getakteter Verbindung. Die Datenmenge richtet sich nach der gemessenen Geschwindigkeit (höchstens etwa 350 MB). Die Server gehören Cloudflare und sehen deine IP-Adresse und das Ergebnis; die letzten 50 Ergebnisse bleiben auf dem PC. Handys und Tablets mit dem Recht „Bedienen“ können ihn starten; er misst den Anschluss des PCs.",
        "Unterwegs über Tailscale (freiwillig, standardmäßig aus): Unter Einstellungen › Handy & Tablet › „Unterwegs (über Tailscale)“ schaltest du „Auch unterwegs erreichbar“ ein, und schon gekoppelte Geräte erreichen EmberDeck mit derselben Kopplung und denselben Rechten über dein privates Tailscale-Netz. Tailscale installierst und meldest du selbst an; EmberDeck installiert und ruft es nie auf, öffnet keinen Router-Port und antwortet nur im Tailscale-Netz über eine eigene Firewall-Regel. Die Android-App lernt den Weg selbst (App 1.1), ein Browser braucht zu Hause einen Tipp auf „Auch unterwegs nutzen“. Bisher nur mit automatischen Tests geprüft; eine iPhone-Home-Bildschirm-App braucht eventuell eine Kopplung mit dem kurzen Code.",
        "Timer: „Eigene Zeit“ (1 Sekunde bis 24 Stunden, die letzten fünf zum Wiederstarten) und „Alarm wiederholen, bis ich ihn beende“ mit einem großen „Alarm beenden“ (spätestens nach 30 Minuten ist Schluss).",
        "Musik-Sleep-Timer: eigene Zeit (bis 12 Stunden, die letzten fünf gemerkt) und „Leiser werden“ mit „Aus“, „1“, „3“ oder „5 Min“ direkt auf der Karte.",
        "Standby zum Gestalten (Einstellungen › Feste Seiten › Standby): Vorlage mit Live-Vorschau wählen („Klassisch“, „Nachttisch“, „Uhr + Wetter“, „Info-Wand“, „Minimal OLED“, „Fotorahmen“), dann mit „Anpassen“ im Layout-Editor beliebige Widgets hinzufügen. „Klassisch“ ist der Standard und sieht aus wie bisher; was eine nicht eingerichtete Integration braucht, fehlt einfach.",
        "Standby-Hintergründe: „Wie Theme“, „Schwarz“, „Farbverlauf“ aus deiner Akzentfarbe oder deine „Fotos“ als Diashow (alle 30 Sekunden bis 15 Minuten; die Bilder bleiben, wo sie sind), auf Wunsch mit dem unscharfen Albumcover, solange Musik läuft.",
        "„Langsam wandern“ als freiwillige Ergänzung zur Pixelverschiebung (bei „Minimal OLED“ an); Vorlagen, die OLED-Bildschirme dunkel halten, tragen „OLED-schonend“.",
        "Handy und Tablet: Der Bildschirmschoner „Uhr“ kann jedes Uhrendesign nutzen und darunter Datum, Wetter und den nächsten Termin aus Home Assistant zeigen (jeweils nur mit den Datenbereichen des Geräts), mit Vorschau in den Einstellungen des Geräts.",
        "Frühere Neuheiten-Touren: Unter Einstellungen › Hilfe & Info stehen die Touren, die du noch nicht gesehen hast (etwa nach einem Update ohne Karte), jede startbar; „Liste ausblenden“ räumt auf.",
      ],
      changed: [
        "Die Karte „Neu in EmberDeck“ hängt höchstens eine kurze übersprungene Tour an; waren es mehr, verweist eine Zeile auf Hilfe & Info.",
        "Die Wetterabfrage fragt bei Open-Meteo auch Sonnenaufgang, -untergang und Tageslänge ab (dieselbe Anfrage).",
        "Die Widget-Bibliothek zeigt auf kleinen und Hochformat-Bildschirmen zuerst die Liste; Pfeiltasten und Enter gehen durch die Liste und fügen hinzu.",
        "Falsche Kopplungsversuche sperren die Adresse, von der sie kommen, statt alle auf einmal; für alle Adressen zusammen gilt zusätzlich ein Limit.",
        "Beim Deinstallieren entfernt EmberDeck auch die Firewall-Regel für unterwegs, falls du sie angelegt hast.",
      ],
      fixed: [
        "Die Audiogerät-Karte schnitt bei kleineren Karten das zweite Gerät ab (Meldung aus der Community). Die Zeilen sind jetzt kompakt, und reicht auch das nicht, blättert „+N weitere“ durch den Rest.",
      ],
    },
    en: {
      added: [
        "Widget library with a live preview: the real widget with your data in the current theme, at the size it gets in your grid; search, categories, three sizes (“Small”, “Medium”, “Large”, otherwise “Fitting”) with a small map of where it goes, and a quick option for some widgets (for example a clock's design). If a connection is missing, the preview shows the real “not connected” state, and “Set up” opens the matching settings.",
        "14 clock designs: Digital, Flip, Word clock, Retro LED, LCD, Dot matrix, Minimal, Outline, Stacked, Rings, Analog (six dials), Binary, Day arc and World clock, each with a small preview. A clock from an earlier version stays the digital clock it was.",
        "Options for each clock: colour, font, 12 or 24 hours, seconds, date with weekday and calendar week, glow and animation; the word clock also in English, the world clock with up to four places. The flip always animates, also with “Reduce motion”. The day arc uses sunrise and sunset from the weather request.",
        "Hardware details: a tap on a row of the hardware card opens the tabs CPU, GPU, RAM, Drives, Network and Temperatures with the last hour as a chart, the load of every core and the five programs with the highest processor, graphics or memory load (names only). EmberDeck does not show network traffic per program. On phones and tablets it opens in the card's sheet; the program lists need the data area “Windows” there.",
        "Speed test in the network view (“Start speed test”): ping, jitter, download, upload and ping under load in 10 to 30 seconds, only when you tap it, with a question on a metered connection. The amount of data follows the measured speed (about 350 MB at most). The servers belong to Cloudflare and see your IP address and the result; the last 50 results stay on the PC. Phones and tablets with the right “Control” can start it; it measures the PC's line.",
        "On the road through Tailscale (optional, off by default): under Settings › Phone & tablet › “On the road (via Tailscale)” you switch on “Reachable on the road too”, and devices you already paired reach EmberDeck with the same pairing and rights through your private Tailscale network. You install Tailscale and sign in yourself; EmberDeck never installs or calls it, opens no router port and answers only on the Tailscale network through a firewall rule of its own. The Android app learns the way by itself (app 1.1), a browser needs one tap on “Use on the road too” at home. So far checked with automated tests only; an iPhone Home Screen app may need one pairing with the short code.",
        "Timer: “Own time” (1 second to 24 hours, the last five to start again) and “Repeat the alarm until I end it” with a large “End alarm” (it stops by itself after 30 minutes).",
        "Music sleep timer: a time of your own (up to 12 hours, the last five kept) and “Fade out” with “Off”, “1”, “3” or “5 min” right on the card.",
        "Design your Standby (Settings › Fixed pages › Standby): choose a template with a live preview (“Classic”, “Bedside”, “Clock + weather”, “Info wall”, “Minimal OLED”, “Photo frame”), then add any widget with “Customise” in the layout editor. “Classic” is the default and looks as before; what needs an integration you have not set up is simply left out.",
        "Standby backgrounds: “Like theme”, “Black”, a “Gradient” from your accent colour or your “Photos” as a slideshow (every 30 seconds to 15 minutes; the pictures stay where they are), optionally with the blurred album cover while music plays.",
        "“Drift slowly” as an optional addition to the pixel shift (on with “Minimal OLED”); templates that keep OLED screens dark are marked “Easy on OLED”.",
        "Phones and tablets: the “Clock” screensaver can use any clock design and show the date, the weather and the next Home Assistant appointment below it (each only with the device's data areas), with a preview in the device's settings.",
        "Earlier what's-new tours: under Settings › Help & info you find the tours you have not seen yet (for example after an update without a card), each one startable; “Hide list” tidies up.",
      ],
      changed: [
        "The “New in EmberDeck” card adds at most one short skipped tour; if more were skipped, one line points to Help & info.",
        "The weather request also asks Open-Meteo for sunrise, sunset and the length of the day (the same request).",
        "On small and portrait screens the widget library shows the list first; the arrow keys and Enter move through the list and add.",
        "Wrong pairing attempts lock out the address they come from instead of everyone at once; a limit for all addresses together applies as well.",
        "Uninstalling EmberDeck also removes the firewall rule for the road, if you created it.",
      ],
      fixed: [
        "The audio device card cut off the second device on smaller cards (community report). Rows are now compact, and when even that does not fit, “+N more” pages through the rest.",
      ],
    },
  }),
  release("0.33.1", [
    "Die Frage „Unterstütze EmberDeck“ kommt nach diesem Update einmal direkt, auch wenn du in 0.33.0 „Nein, danke“ gewählt hast. Wer schon zugestimmt hat, wird nicht gefragt. Danach fragt EmberDeck nicht mehr.",
  ], [
    "The question “Support EmberDeck” comes once right after this update, also if you chose “No, thanks” in 0.33.0. Whoever has agreed already is not asked. After that EmberDeck does not ask again.",
  ], {
    de: {
      changed: [
        "Die Frage zu den anonymen Nutzungszahlen kommt nach dem Update auf 0.33.1 einmal direkt: für alle, die noch nicht entschieden haben, und einmal noch für alle, die in 0.33.0 in der Frage oder im Installer „Nein, danke“ gewählt haben. Wer zugestimmt hat, wird nicht gefragt, und wer die Nutzungszahlen in 0.32.0 oder in den Einstellungen selbst ausgeschaltet hat, auch nicht. Nach dieser Antwort fragt EmberDeck nicht mehr.",
        "Nach diesem Update kommt keine Karte „Neu in EmberDeck“, nur die Frage.",
        "Nach einer Antwort auf die Frage warten die anderen Karten, bis die kurze Bestätigung unten verschwunden ist, damit nichts ihre Knöpfe verdeckt.",
      ],
    },
    en: {
      changed: [
        "The question about the anonymous usage numbers comes once right after the update to 0.33.1: for everyone who has not decided yet, and once more for everyone who chose “No, thanks” in 0.33.0, in the question or in the installer. Whoever has agreed is not asked, nor is whoever switched the usage numbers off in 0.32.0 or in the settings. After this answer EmberDeck does not ask again.",
        "After this update there is no “New in EmberDeck” card, only the question.",
        "After an answer to the question, the other cards wait until the short confirmation at the bottom has gone, so nothing covers their buttons.",
      ],
    },
  }, { quiet: true }),
  release("0.33.0", [
    "Anonyme Nutzungszahlen gibt es jetzt nur mit deiner Zustimmung: EmberDeck fragt einmal, und erst nach deinem Ja wird etwas gesendet. Ändern kannst du das jederzeit unter Einstellungen › Hilfe & Info › Nutzungszahlen.",
    "Neu: die Community-Zahlen. Sie zeigen, wie viele Installationen in den letzten 30 Tagen aktiv waren und wie viele gerade online sind.",
  ], [
    "Anonymous usage numbers now need your consent: EmberDeck asks once, and only after your yes is anything sent. Change it any time under Settings › Help & info › Usage numbers.",
    "New: community numbers show how many installations were active in the last 30 days and how many are online right now.",
  ], {
    de: {
      added: [
        "„Unterstütze EmberDeck“: Neue Installationen fragen auf der letzten Seite des Installers, bestehende einmal in EmberDeck, vor „Neu in EmberDeck“. „Nein, danke“ und „Ja, gerne unterstützen“ sind gleichwertig, nichts ist vorausgewählt, und Updates laufen unabhängig davon weiter.",
        "Community-Zahlen im Installer, in der Frage und unter Einstellungen › Hilfe & Info › Nutzungszahlen: aktive Installationen der letzten 30 Tage und wer gerade online ist. Gezählt werden nur Installationen, die Nutzungszahlen senden; abgerufen werden die Zahlen ohne ID, und das Anzeigen zählt nichts mit.",
        "„Mehr zum Datenschutz“ erklärt direkt an Ort und Stelle, was gesendet wird, wann, wie lange es bleibt und welche Rolle Cloudflare spielt, mit einem Link zur vollständigen Datenschutzerklärung.",
        "Ausschalten unter Einstellungen › Hilfe & Info › Nutzungszahlen wirkt sofort: EmberDeck löscht die ID auf deinem PC und bittet den Zähldienst, deinen Eintrag zu löschen. Schaltest du es später wieder ein, gibt es eine neue ID.",
      ],
      changed: [
        "Anonyme Nutzungszahlen nur mit Zustimmung: Bis zu deinem Ja wird nichts gesendet und keine ID erzeugt. Das automatische Mitzählen aus 0.32.0 gilt nicht als Zustimmung, deshalb fragt EmberDeck einmal nach; wer die Nutzungszahlen abgeschaltet hatte, wird nicht gefragt, sie bleiben aus. Deine Entscheidung liegt auf diesem PC (Datei „usage-consent“), nie im Profil, sodass Profilwechsel, Sicherung oder Import sie nie ändern.",
        "Die Frage hat jetzt ihren eigenen Moment: Der Schalter in der Zusammenfassung der Einrichtung und die Zeile auf der Karte „Neu in EmberDeck“ sind entfallen; der Schalter bleibt unter Einstellungen › Hilfe & Info › Nutzungszahlen.",
      ],
    },
    en: {
      added: [
        "“Support EmberDeck”: new installations ask on the installer's last page, existing ones once in EmberDeck, before “New in EmberDeck”. “No, thanks” and “Yes, happy to support” are equal choices, nothing is preselected, and updates carry on independently.",
        "Community numbers in the installer, in the question and under Settings › Help & info › Usage numbers: active installations in the last 30 days and who is online right now. Only installations that send usage numbers are counted; the numbers are fetched without any ID, and showing them counts nothing.",
        "“More about privacy” explains right where you are what is sent, when, how long it is kept and what Cloudflare's part is, with a link to the full privacy policy.",
        "Switching off under Settings › Help & info › Usage numbers takes effect at once: EmberDeck deletes the ID on your PC and asks the counting service to delete your entry. If you switch it on again later, you get a new ID.",
      ],
      changed: [
        "Anonymous usage numbers only with consent: until your yes, nothing is sent and no ID is created. The automatic counting of 0.32.0 is not taken as consent, so EmberDeck asks once; whoever had switched the usage numbers off is not asked, and they stay off. Your decision is kept on this PC (file “usage-consent”), never in the profile, so a profile switch, a backup or an import never changes it.",
        "The question now has its own moment: the switch in the setup's summary and the line on the “New in EmberDeck” card are gone; the switch stays under Settings › Help & info › Usage numbers.",
      ],
    },
  }),
  release("0.32.0", [
    "Updates laden jetzt im Hintergrund: Erst wenn die neue Version fertig geladen und geprüft ist, kommt der Countdown oder der Hinweis, und die Installation startet sofort.",
    "Updates lassen sich nicht mehr ganz abschalten. Statt „Aus“ gibt es „Manuell“: EmberDeck erinnert dann bei jedem Start an das Update und installiert erst auf deinen Tipp.",
    "Neu: anonyme Nutzungszahlen. Alle 10 Minuten nur eine zufällige ID und die Version, keine persönlichen Daten. Abschaltbar unter Einstellungen › Hilfe & Info › Nutzungszahlen.",
  ], [
    "Updates now download in the background: the countdown or the notice only appears once the new version is downloaded and checked, and installing starts at once.",
    "Updates can no longer be switched off completely. Instead of “Off” there is “Manual”: EmberDeck then reminds you of the update at every start and installs only when you tap.",
    "New: anonymous usage numbers. Every 10 minutes only a random ID and the version, no personal data. Switch them off under Settings › Help & info › Usage numbers.",
  ], {
    de: {
      added: [
        "Updates im Hintergrund: Sobald eine neue Version bekannt ist, lädt EmberDeck Installer, Prüfsummenliste und Signatur leise herunter und prüft sie (direkt vor dem Start noch einmal). Erst dann kommt bei „Automatisch“ der Countdown und bei „Manuell“ der Hinweis; die Installation wartet auf keinen Download mehr. Den Fortschritt zeigt Einstellungen › Hilfe & Info › Updates. Klappt ein Download nicht, versucht EmberDeck es leise nach 30 Minuten und danach seltener wieder; „Jetzt aktualisieren“ geht wie bisher.",
        "Anonyme Nutzungszahlen, damit das Projekt zählen kann, wie viele EmberDeck nutzen und welche Versionen laufen, ohne jemanden doppelt zu zählen: Alle 10 Minuten gehen eine zufällige Installations-ID (Datei „usage-id“, aus nichts abgeleitet) und die Version an einen kleinen Zähler des Projekts. Keine Namen, Pfade, Widgets, Spiele oder Einstellungen; IP-Adressen werden nicht gespeichert, Einträge nach 31 Tagen gelöscht. Standardmäßig an, abschaltbar unter Einstellungen › Hilfe & Info › Nutzungszahlen und in der Einrichtung; abgeschaltet bleibt es auf diesem PC aus, auch nach Profilwechsel, Sicherung oder Import. Kopien mit eigenem Datenordner, Handys, Tablets und die Android-App senden nichts.",
      ],
      changed: [
        "Updates lassen sich nicht mehr abschalten: Der Modus „Aus“ ist weg, wer ihn hatte, steht jetzt auf „Manuell“. EmberDeck sucht immer kurz nach dem Start und etwa alle 12 Stunden und lädt eine neue Version auch bei „Manuell“ selbst herunter, auch über eine getaktete Verbindung.",
        "„Manuell“ erinnert bei jedem Start: Der Hinweis „Update verfügbar“ kommt, sobald der Download fertig ist, und bei jedem Start wieder; „Später“ blendet ihn nur bis zum nächsten Start aus, statt die Version ganz zu überspringen.",
        "Bei „Automatisch“ holt ein kurzer Verbindungsabbruch nicht mehr den großen Installationsbildschirm: Es wird erst leise im Hintergrund wiederholt.",
        "Der Knopf „Download for Windows“ im README startet den Download direkt, statt die Release-Seite zu öffnen; darunter steht, was bei einer SmartScreen-Warnung zu tun ist.",
      ],
    },
    en: {
      added: [
        "Updates in the background: as soon as a new version is known, EmberDeck quietly downloads its installer, checksum list and signature and checks them (once more right before it runs). Only then does “Automatic” show its countdown and “Manual” its notice; installing no longer waits for a download. Settings › Help & info › Updates shows the progress. If a download fails, EmberDeck quietly tries again after 30 minutes and then less often; “Update now” works as before.",
        "Anonymous usage numbers, so the project can count how many people use EmberDeck and which versions run, without counting anyone twice: every 10 minutes a random installation ID (file “usage-id”, derived from nothing) and the version go to a small counter run by the project. No names, paths, widgets, games or settings; IP addresses are not stored, entries are deleted after 31 days. On by default, switch it off under Settings › Help & info › Usage numbers and in the setup; switched off, it stays off on this PC, also after a profile switch, a backup or an import. Copies with their own data folder, phones, tablets and the Android app send nothing.",
      ],
      changed: [
        "Updates can no longer be switched off: the mode “Off” is gone, whoever had it now uses “Manual”. EmberDeck always checks shortly after start and about every 12 hours and downloads a new version by itself also in “Manual”, also over a metered connection.",
        "“Manual” reminds you at every start: the notice “Update available” appears once the download is ready and again at each start; “Later” hides it only until the next start instead of skipping that version for good.",
        "In “Automatic”, a short drop of the connection no longer brings up the full-screen install screen: it is retried quietly in the background first.",
        "The “Download for Windows” button in the README starts the download right away instead of opening the release page; a line below it says what to do when SmartScreen warns.",
      ],
    },
  }),
  release("0.31.1", [
    "Android-App: Die Helligkeit des Handys funktioniert nachts wieder. „Nacht abdunkeln“ ist jetzt standardmäßig aus, einmalig auch auf schon gekoppelten Geräten.",
    "Kleine Musikkarten auf Handy und Tablet haben einen „⋯“-Knopf neben dem Titel: Warteschlange, Lieblingssongs und Spotify-Bibliothek (optional).",
    "Die Hardware-Karte zeigt auf Geräten wieder Auslastungsbalken und Temperaturen, kein falsches „nicht normal beendet“ nach dem Herunterfahren mehr, und die Audiogerät-Karte hat keinen Scrollbalken mehr.",
  ], [
    "Android app: the phone's brightness works again at night. “Dim at night” is now off by default, once also on devices already paired.",
    "Small music cards on phones and tablets have a “⋯” button beside the title: queue, liked songs and the Spotify library (optional).",
    "The hardware card shows load bars and temperatures on devices again, no false “did not end normally” after shutting down, and the audio device card has no scroll bar any more.",
  ], {
    de: {
      changed: [
        "Handys und Tablets: „Nacht abdunkeln“ ist jetzt standardmäßig aus, mit diesem Update einmalig auch auf schon gekoppelten Geräten (es senkte den Bildschirm jede Nacht von selbst auf 15 %). Einschalten unter Handy & Tablet › Gerät › Einstellungen › Standby › Nacht abdunkeln; wieder eingeschaltet bleibt es an.",
        "Kleine Musikkarten auf Handy und Tablet haben neben dem Titel einen sichtbaren „⋯“-Knopf, der das Blatt mit Warteschlange, Lieblingssongs und Spotify-Bibliothek öffnet (Spotify optional); ein Tipp auf den Titel geht weiter. Der einmalige Hinweis zeigt jetzt darauf. Das Panel am PC bleibt gleich.",
      ],
      fixed: [
        "Android-App: Die eigene Helligkeit des Handys funktioniert nachts wieder. „Nacht abdunkeln“ hielt den Bildschirm fest auf 15 % und überging den Helligkeitsregler des Handys. Jetzt ist die Abdunklung eine Obergrenze (nie heller als am Handy eingestellt), und den Regler des Handys zu bewegen beendet sie sofort. Dafür braucht es die App-Version 1.0.1: EmberDeck installiert sie, sobald das Handy das nächste Mal am USB-Kabel hängt (mit „App automatisch aktualisieren“, standardmäßig an); über das WLAN kommen nie Updates.",
        "Spotify auf kleinen Musikkarten von Handy und Tablet: Herz, nächste Titel und Spotify-Bibliothek fehlten im Blatt, wenn die erste Prüfung des Spotify-Kontos scheiterte oder die Kennung des Players nur als Handle ankam. Die Prüfung wird wiederholt, bis das Konto antwortet, und auch der App-Name erkennt Spotify.",
        "Die Hardware-Karte auf Handy und Tablet zeigt CPU, RAM und GPU wieder mit Auslastungsbalken (oder Verläufen) und Temperaturen wie am PC; 0.31.0 hatte daraus Kacheln gemacht. Auf einer kleinen Karte stuft die Handy-Seite dieselbe Ansicht kleiner, statt abzuschneiden oder zu scrollen; veraltete und fehlgeschlagene Werte bleiben sichtbar.",
        "Kein „EmberDeck wurde nicht normal beendet“ mehr nach normalem Herunterfahren, Neustarten oder Abmelden. Windows konnte EmberDeck beenden, bevor es fertig geschlossen hatte. Echte Abstürze und Hänger werden weiter gemeldet.",
        "Die Audiogerät-Karte zeigt mit zwei oder mehr Ausgängen keinen Scrollbalken mehr; die Liste scrollt weiter mit Mausrad, Finger und Tastatur.",
      ],
    },
    en: {
      changed: [
        "Phones and tablets: “Dim at night” is now off by default, with this update once also on devices already paired (it lowered the screen to 15 % every night on its own). Switch it on under Phone & tablet › device › Settings › Standby › Dim at night; once switched on again, it stays on.",
        "Small music cards on phones and tablets have a visible “⋯” button beside the title that opens the sheet with the queue, liked songs and the Spotify library (Spotify optional); tapping the title still works. The one-time hint now points to it. The PC's panel is unchanged.",
      ],
      fixed: [
        "Android app: the phone's own brightness works again at night. “Dim at night” held the screen at a fixed 15 % and ignored the phone's brightness slider. The dimming is now a ceiling (never brighter than the phone is set to), and moving the phone's slider ends it at once. This needs app version 1.0.1: EmberDeck installs it the next time the phone is on the USB cable (with “Update the app automatically” on, the default); updates never come over the Wi-Fi.",
        "Spotify on small music cards of phones and tablets: the heart, the next titles and the Spotify library were missing in the sheet when the first check of the Spotify account failed or the player's id arrived only as a handle. The check is repeated until the account answers, and the app's name also identifies Spotify.",
        "The hardware card on phones and tablets shows CPU, RAM and GPU again with load bars (or graphs) and temperatures, as on the PC; 0.31.0 had turned them into tiles. On a small card the phone page steps the same look down instead of cutting or scrolling it; stale and failed readings stay visible.",
        "No more “EmberDeck did not end normally” after a normal Windows shutdown, restart or sign-out. Windows could end EmberDeck before it had finished closing. Real crashes and hangs are still reported.",
        "The audio device card no longer shows a scroll bar with two or more outputs; the list still scrolls by wheel, touch and keyboard.",
      ],
    },
  }),
  release("0.31.0", [
    "Neu für Android: Die EmberDeck-App zeigt das Dashboard im Vollbild, ohne Browserleisten. EmberDeck installiert sie per USB-Kabel und öffnet sie gleich gekoppelt; auch Updates kommen nur per Kabel. Bisher nur im Android-Emulator getestet.",
    "Auf dem Handy ist der Inhalt der Knopf (auf Tablets wählbar unter „Bedienung“): Cover antippen spielt oder pausiert, ein Tipp auf eine Person im Discord-Gespräch (optional) schaltet sie nur für dich stumm, und „+N“ öffnet ein Blatt mit dem Rest.",
    "Handys und Tablets dürfen jetzt standardmäßig alles – einmalig auch die schon gekoppelten. Einschränken kannst du das unter Handy & Tablet › Gerät › Einstellungen › Rechte. Die WLAN-Verbindung ist unverschlüsselt, nutze sie nur im eigenen Heimnetz.",
  ], [
    "New for Android: the EmberDeck app shows the dashboard full screen, without the browser's bars. EmberDeck installs it over the USB cable and opens it already paired; updates also come over the cable only. Tested only in the Android emulator so far.",
    "On a phone the thing itself is the button (on tablets a choice under “Controls”): tap the cover to play or pause, tap a person in a Discord call (optional) to mute them just for you, and “+N” opens a sheet with the rest.",
    "Phones and tablets may now do everything by default – once also those already paired. Restrict it under Phone & tablet › device › Settings › Rights. The Wi-Fi connection is unencrypted, so use it only in your own home network.",
  ], {
    de: {
      added: [
        "EmberDeck-App für Android (Teil der freiwilligen Handy- und Tablet-Anzeige): Sie zeigt die Handy-Seite im Vollbild, ohne Browserleisten, und kommt mit EmberDeck. Der USB-Assistent installiert sie in seinem Schritt „EmberDeck-App“ über das Kabel (adb), einmal je Handy, und „Öffnen und koppeln“ startet sie gleich gekoppelt; der Browser bleibt als „Stattdessen im Browser öffnen“. Die App ist ein Gerät für Kabel und WLAN, hält den Bildschirm an, solange sie das Dashboard zeigt, und zeigt bei unerreichbarem PC einen eigenen Bildschirm (E-APP-UNREACHABLE). Braucht Android 10 und Android System WebView 122. Nur im Android-Emulator getestet, noch nicht auf echten Handys und nicht mit Google Play Protect oder Installationssperren der Hersteller.",
        "„App automatisch aktualisieren“ (standardmäßig an): Hängt ein Handy mit älterer App am Kabel, installiert EmberDeck die neue Version. Installiert und aktualisiert wird nur über das USB-Kabel, nie über das WLAN; vor jeder Installation prüft EmberDeck die App-Datei gegen eine eingebaute Prüfsumme.",
        "„Es klappt nicht?“ kennt die App: „Die EmberDeck-App (Android)“ mit ihren Codes (E-APP-…) und den Schritten dazu, am Kabel drei Prüfungen. „Problem melden“ nennt Zustand und Versionen der App, nie Seriennummern, Modelle oder Namen.",
        "Direkte Bedienung auf dem Handy: Der Inhalt einer Karte ist der Knopf – den eigenen Avatar antippen schaltet das Mikrofon des PCs stumm, Cover antippen spielt oder pausiert, auf einer Lampe ziehen dimmt sie, den Ring des Timers drehen stellt die Minuten. Was nicht passt, wird zu „+N“ und öffnet ein Blatt, den einzigen Teil der Seite, der scrollt. Hinter jeder Geste bleibt ein echter Knopf für Tastatur und Screenreader, mit demselben Recht. Geprüft mit automatischen Tests und nachgestellter Berührung, noch nicht mit dem Finger auf echten Geräten.",
        "„Bedienung“ je Gerät unter Handy & Tablet › Gerät › Einstellungen › Aussehen: „Automatisch“ (Handys direkt, Tablets mit Knöpfen), „Direkt“ oder „Knöpfe“. Dazu die „Audio-Insel“ je Gerät: „Wie am PC“, „An“ oder „Aus“.",
        "Discord auf dem Handy (optional, Recht „Discord bedienen“): Mikrofon und Ton des PCs schalten, das Gespräch verlassen und gespeicherten Favoriten-Kanälen beitreten. Ein Tipp auf eine Person schaltet sie nur für dich stumm (die anderen hören sie weiter); nach dem Verlassen bietet die Karte etwa eine Minute lang „Wieder beitreten“. Jede Aktion meldet sich am PC.",
        "Neue Rechte „PC-Steuerung“ (Helligkeit der Monitore, Nicht stören, Energieplan, OLED-Schutz, Küchentimer, Fenster nach vorn holen), „Discord bedienen“ und „KI-Freigaben“ (optional, Codex und Claude Code) sowie die Datenbereiche „Steam-Freunde“ und „Fenster“. Jede Änderung vom Gerät meldet sich am PC; bei gesperrtem Windows passiert nichts.",
        "Vom Handy startet jede Art von Shortcut-Kachel (Programme mit Argumenten, Tastenkombinationen, Skripte, Aktionsketten, Windows-Einstellungen) mit „Programme und Shortcuts starten“. Markierte und importierte Kacheln fragen am Gerät nach, jeder Start meldet sich vorher am PC.",
        "Mitteilungen, Steam-Freunde (optional), die Nutzungslimits von Codex und Claude Code und KI-Freigaben auf Handy und Tablet. „Zulassen“ gibt es nur für Befehle, Webseiten und Suchen, die das Gerät vollständig zeigt, und nur bei entsperrtem PC.",
        "Jedes Widget passt in seine Karte: Auf Handy und Tablet wird nichts mehr abgeschnitten und nichts scrollt in einer Karte; Listen blättern hinter „+N“, und was nicht passt, kommt auf die nächste Seite.",
        "Zurück-Taste in der App: Sie schließt zuerst, was offen ist (Blatt, Dialog, Audio-Insel), und erst dann heißt es „Zum Beenden noch einmal drücken“.",
        "Rechte in Installer und Einrichtung („Was darf ein Handy oder Tablet?“, „Was darf das Gerät?“, alles angehakt) und „Standardrechte für neue Geräte“ unter Einstellungen › Handy & Tablet.",
      ],
      changed: [
        "Handys und Tablets dürfen standardmäßig alles, auch schon gekoppelte: Beim ersten Start dieser Version bekommt jedes gekoppelte Gerät einmalig alle Rechte und Datenbereiche, und das wird der Standard für neue Geräte. Eine Mitteilung und eine Karte in „Handy & Tablet“ sagen es. Einschränken unter Handy & Tablet › Gerät › Einstellungen › Rechte, den Standard für neue Geräte unter Einstellungen › Handy & Tablet; spätere Einschränkungen bleiben. Die WLAN-Verbindung ist unverschlüsselt: Wer deinen WLAN-Verkehr mitlesen und verändern kann, könnte darüber Shortcuts, Skripte, PC-Aktionen und KI-Freigaben auslösen. Nutze sie nur im eigenen Heimnetz, schalte ab, was ein Gerät nicht braucht, oder nimm das USB-Kabel mit der App.",
        "Eine Rechteliste überall: Kopplungsdialog, „Handy & Tablet“, Einstellungen, Installer, Einrichtung und USB-Assistent nutzen dieselben Rechte mit denselben Worten. Der Kopplungsdialog zeigt alle Rechte zum Abwählen vor „Zulassen“; die Rechte eines Geräts haben oben „Alles erlauben“ und „Nur ansehen“.",
        "Kein Widget bleibt „nur am PC“: Jedes Dashboard-Widget geht auf Handy und Tablet hinter seinem Recht oder Datenbereich. Nur das Verwalten von EmberDeck (Einstellungen, Profil, Zugangsdaten, Updates, Kopplung, Rechte) bleibt am PC.",
        "USB-Kabel im Browser: Die Adresse ist jetzt http://127.0.0.1:47823 statt http://localhost:47823. Ein Handy, das im Browser über das Kabel gekoppelt war, muss einmal neu koppeln (Einstellungen › Handy & Tablet › Per USB (Android) › „Seite am Handy öffnen und koppeln“) und das alte Gerät entfernen. Die App und das WLAN sind nicht betroffen.",
        "„Layout anpassen“ und die Einstellungen folgen deiner Nutzung: Mit Handy & Tablet allein heißt es „Handy-Layout anpassen“ und öffnet die Seiten des Geräts; Optionen nur fürs Panel werden ausgeblendet, nichts wird gelöscht.",
        "Der Küchentimer läuft in EmberDeck selbst: Panel und Geräte zeigen denselben Timer, er läuft beim Neuladen weiter und klingelt am PC.",
        "Die Einstellungen öffnen wieder dort, wo du warst. Beim Bearbeiten eines Geräte-Layouts bekommt die Vorschau mehr Platz (ein aufrechtes Handy etwa doppelt so hoch).",
        "Sicherheit: Am Kabel gibt die App der Seite ihren Schlüssel erst, wenn EmberDeck sich mit dem Schlüssel des Geräts als der PC ausgewiesen hat; die USB-Weiterleitung lauscht nur noch auf dem Handy selbst (127.0.0.1); die Handy-Seite vertraut der Begrüßung des PCs nur mit einem Code aus dem Geräteschlüssel. Geräte mit „Programme und Shortcuts starten“ starten ohne die Rückfrage am PC (markierte Kacheln fragen am Gerät); das Bedrohungsmodell beschreibt das.",
      ],
      fixed: [
        "„Handy & Tablet“ ist in jedem Design lesbar: Die Szene eines Designs (etwa „Honigbär“) schien durch und machte Name und Status des Geräts schwer lesbar.",
        "Die Discord-Karte auf Handy und Tablet wird im Gespräch nicht mehr abgeschnitten: eine Kopfzeile und so viele Avatare, wie passen, der Rest hinter „+N“.",
        "Platzhalter auf Handy und Tablet zeigen so viel, wie passt; ein Tipp zeigt den ganzen Text.",
        "Die Handy- und Tablet-Seite stürzte mit einer Karte unter ihrer Mindestgröße ab („Die Oberfläche hat einen Fehler“, etwa auf einem iPad quer).",
        "Spotify-Verbindung (optional) scheiterte ohne Grund: EmberDeck nennt jetzt die wahrscheinliche Ursache und zeigt eine Checkliste mit der genauen Weiterleitungsadresse; „Spotify-Einstellungen prüfen“ prüft, was ohne Anmeldung geht.",
        "„Neu in EmberDeck“ war in nicht sehr hohen Fenstern abgeschnitten. Die kleinen Karten oben rechts enden jetzt über dem Dock, ihre Knöpfe bleiben ganz.",
      ],
    },
    en: {
      added: [
        "EmberDeck app for Android (part of the optional phone and tablet display): it shows the phone page full screen, without the browser's bars, and comes with EmberDeck. The USB assistant installs it in its step “EmberDeck app” over the cable (adb), once per phone, and “Open and pair” starts it already paired; the browser stays available as “Open in the browser instead”. The app is one device for the cable and the Wi-Fi, keeps the screen on while it shows the dashboard and shows its own screen when the PC cannot be reached (E-APP-UNREACHABLE). Needs Android 10 and Android System WebView 122. Tested in the Android emulator only, not yet on real phones and not with Google Play Protect or makers' installation blocks.",
        "“Update the app automatically” (on by default): when a phone with an older app is on the cable, EmberDeck installs the new version. The app is installed and updated only over the USB cable, never over the Wi-Fi; before every installation EmberDeck checks the app file against a checksum built into EmberDeck.",
        "“Not working?” knows the app: “The EmberDeck app (Android)” with its codes (E-APP-…) and the steps for each, and three checks on the cable. “Report a problem” lists the app's state and versions, never serial numbers, models or names.",
        "Direct controls on a phone: a card's content is the button – tap your own avatar to mute the PC's microphone, tap the cover to play or pause, drag on a lamp to dim it, turn the timer's ring to set the minutes. What does not fit becomes “+N” and opens a sheet, the only part of the page that scrolls. Every gesture keeps a real button for keyboards and screen readers, with the same right. Checked with automated tests and simulated touch, not yet with a finger on real devices.",
        "“Controls” per device under Phone & tablet › device › Settings › Look: “Automatic” (phones direct, tablets with buttons), “Direct” or “Buttons”. Plus the “Audio island” per device: “Same as the PC”, “On” or “Off”.",
        "Discord on a phone (optional, right “Control Discord”): switch the PC's microphone and sound, leave the call and join saved favourite channels. Tap a person to mute them just for you (the others still hear them); after leaving, the card offers “Rejoin” for about a minute. Every action shows a notification on the PC.",
        "New rights “PC controls” (monitor brightness, do not disturb, power plan, OLED protection, kitchen timer, bringing windows to the front), “Control Discord” and “AI approvals” (optional, Codex and Claude Code), and the data areas “Steam friends” and “Windows”. Every change from a device shows a notification on the PC; nothing happens while Windows is locked.",
        "A phone starts every kind of shortcut tile (programs with arguments, key combinations, scripts, action chains, Windows settings) with “Start programs and shortcuts”. Marked and imported tiles ask on the device first, and every start shows a notification on the PC before it runs.",
        "Notifications, Steam friends (optional), the usage limits of Codex and Claude Code, and AI approvals on phones and tablets. “Allow” is offered only for commands, web pages and searches the device shows completely, and only while the PC is unlocked.",
        "Every widget fits its card: on phones and tablets nothing is cut off and nothing scrolls inside a card any more; lists turn pages behind “+N”, and what does not fit moves to the next page.",
        "Back button in the app: it closes whatever is open first (sheet, dialog, audio island), and only then says “Press back again to exit”.",
        "Rights in the installer and the setup (“What may a phone or tablet do?”, “What may the device do?”, everything ticked) and “Default rights for new devices” under Settings › Phone & tablet.",
      ],
      changed: [
        "Phones and tablets may do everything by default, also those already paired: on the first start of this version every paired device gets every right and data area once, and that becomes the default for new devices. A notification and a card in “Phone & tablet” say so. Restrict a device under Phone & tablet › device › Settings › Rights and the default for new devices under Settings › Phone & tablet; restrictions you make later stay. The Wi-Fi connection is unencrypted: someone who can read and change your Wi-Fi traffic could trigger shortcuts, scripts, PC actions and AI approvals through it. Use it only in your own home network, switch off what a device does not need, or use the USB cable with the app.",
        "One list of rights everywhere: the pairing dialog, “Phone & tablet”, the settings, the installer, the setup and the USB assistant use the same rights with the same words. The pairing dialog lists every right to untick before “Allow”; a device's rights have “Allow everything” and “View only” on top.",
        "No widget stays “PC only”: every dashboard widget works on phones and tablets behind its right or data area. Only managing EmberDeck (settings, profile, credentials, updates, pairing, rights) stays on the PC.",
        "USB cable in the browser: the address is now http://127.0.0.1:47823 instead of http://localhost:47823. A phone paired in the browser over the cable must pair once more (Settings › Phone & tablet › Over USB (Android) › “Open the page on the phone and pair”) and the old device should be removed. The app and the Wi-Fi are not affected.",
        "“Customise layout” and the settings follow how you use EmberDeck: with Phone & tablet alone it is called “Customise phone layout” and opens the device's pages; panel-only options are hidden, nothing is deleted.",
        "The kitchen timer runs in EmberDeck itself: the panel and every device show the same timer, it keeps running when the page reloads, and it rings on the PC.",
        "The settings reopen where you left them. While you edit a device layout the preview gets more room (an upright phone about twice as tall).",
        "Security: on the cable the app hands the page its key only after EmberDeck proved with the device's key that it is the PC; the USB forwarding listens on the phone itself only (127.0.0.1); the phone page trusts the PC's greeting only with a code made with the device's key. Devices with “Start programs and shortcuts” start without the PC's confirmation (marked tiles ask on the device); the threat model describes this.",
      ],
      fixed: [
        "“Phone & tablet” is readable in every theme: a theme's scene (for example “Honey bear”) showed through and made the device's name and status hard to read.",
        "The Discord card on phones and tablets is no longer cut off in a call: one head line and as many avatars as fit, the rest behind “+N”.",
        "Placeholders on phones and tablets show as much as fits; a tap shows the whole text.",
        "The phone and tablet page crashed with a card below its smallest size (“The interface ran into an error”, for example on an iPad turned sideways).",
        "Spotify connection (optional) failed without a reason: EmberDeck now names the likely cause and shows a checklist with the exact redirect address; “Check Spotify settings” runs the checks that need no sign-in.",
        "“New in EmberDeck” was cut off in windows that are not very tall. The small cards top right now end above the dock, and their buttons always stay whole.",
      ],
    },
  }),
  release("0.30.0", [
    "Feineres Raster (Wunsch aus der Community): Unter Seiten & Profile › Raster gibt es „24 Spalten · sehr fein“ mit 24 × 12 Zellen. Uhr, Hardware und Netzwerk lassen sich niedriger setzen. Bestehende Dashboards bleiben, wie sie sind, bis du umschaltest.",
    "Hardware-Widget: „Min/Max-Temperatur zeigen“ nennt Tiefst- und Höchstwert jeder Temperatur seit dem Start. Media-Widget: ein eigener Visualizer hinter Titel und Tasten, als Säulen, Linie, Blöcke oder Welle, auch mit „Bewegung reduzieren“.",
    "Discord: Lehnt Discord den gespeicherten Zugang ab, holt EmberDeck selbst einen neuen statt bis zum Neustart zu hängen. Automatische Updates warten nach einem Release nur noch 3 statt 24 Stunden.",
  ], [
    "Finer grid (a community wish): under Pages & profiles › Grid there is “24 columns · extra fine” with 24 × 12 cells. Clock, hardware and network can be lower. Existing dashboards stay as they are until you switch.",
    "Hardware widget: “Show min/max temperature” names the lowest and highest value of each temperature since start. Media widget: its own visualizer behind title and buttons, as bars, line, blocks or wave, also with “Reduce motion”.",
    "Discord: when Discord refuses the saved access, EmberDeck fetches a new one by itself instead of hanging until a restart. Automatic updates now wait only 3 instead of 24 hours after a release.",
  ], {
    de: {
      added: [
        "Raster „24 Spalten · sehr fein“ (Einstellungen › Seiten & Profile › Raster): 24 × 12 Zellen, im Hochformat 12 × 24, jede halb so breit und halb so hoch. Widgets lassen sich in halben Schritten setzen; Uhr, Hardware, Netzwerk, Lautstärke, Mikro stumm und Nicht stören auch niedriger. Das Umschalten rechnet die Start-Seiten exakt um, sie sehen gleich aus; zurück werden die Plätze halbiert, Widgets auf halben Zellen werden genannt und lassen sich automatisch einpassen. Das Update selbst ändert kein bestehendes Dashboard.",
        "Hardware-Widget: „Min/Max-Temperatur zeigen“ (standardmäßig aus) zeigt etwa „↓ 38 · ↑ 81“ unter der CPU- und GPU-Temperatur und unter selbst gewählten Temperaturen, seit dem Start von EmberDeck. „Min/Max zurücksetzen“ in den Einstellungen des Widgets beginnt neu. Handy und Tablet zeigen dieselben Werte.",
        "Media-Widget: „Visualizer“ (standardmäßig aus) zeigt das Live-Spektrum hinter Titel und Tasten in den Farben des Covers. Widget und Medien-Seite können Säulen, Linie, Blöcke oder Welle; die Medien-Seite stellst du unter Feste Seiten ein.",
      ],
      changed: [
        "Automatische Updates installieren schon 3 statt 24 Stunden nach einem Release (weiter nach 60 Sekunden Hinweis und nie während eines Spiels); „Jetzt aktualisieren“ geht sofort.",
        "Das Live-Spektrum (Medien-Seite, Media-Widget, Audio-Insel) läuft jetzt auch mit „Bewegung reduzieren“.",
      ],
      fixed: [
        "Discord-Widget: „Discord lehnt den gespeicherten Zugang ab“ blieb bis zum Neustart stehen, weil jeder neue Versuch denselben abgelehnten Zugang schickte. Jetzt holt EmberDeck einen neuen und verbindet sich von selbst; der Hinweis auf ein anderes Konto kommt nur, wenn auch der neue abgelehnt wird.",
        "Hardware-Widget auf niedrigen Karten: CPU, GPU und RAM als Liste verloren die erste Zeile, jetzt scrollen sie in der Karte; als Kacheln drückt der Verlauf die Temperatur nicht mehr aus Karten bis 150 Pixel Höhe.",
        "Die Auswahl unter „Raster“ war auch in der englischen Oberfläche deutsch.",
      ],
    },
    en: {
      added: [
        "Grid “24 columns · extra fine” (Settings › Pages & profiles › Grid): 24 × 12 cells, 12 × 24 in portrait, each half as wide and half as high. Widgets can be placed in half steps; clock, hardware, network, volume, mute mic and do not disturb can also be lower. Switching converts the Start pages exactly, they look the same; going back halves the places, widgets on half cells are named and can be fitted automatically. The update itself changes no existing dashboard.",
        "Hardware widget: “Show min/max temperature” (off by default) shows for example “↓ 38 · ↑ 81” under the CPU and GPU temperature and under temperatures you picked, since EmberDeck started. “Reset min/max” in the widget's settings starts over. Phones and tablets show the same values.",
        "Media widget: “Visualizer” (off by default) shows the live spectrum behind title and buttons in the colours of the cover. Widget and media page offer bars, line, blocks or wave; the media page's style is under Fixed pages.",
      ],
      changed: [
        "Automatic updates install 3 instead of 24 hours after a release (still after the 60-second notice and never during a game); “Update now” works at once.",
        "The live spectrum (media page, media widget, audio island) now also runs with “Reduce motion”.",
      ],
      fixed: [
        "Discord widget: “Discord refuses the saved access” stayed until a restart, because every retry sent the same refused access. EmberDeck now fetches a new one and connects by itself; the hint about another account only comes when the new one is refused too.",
        "Hardware widget on low cards: CPU, GPU and RAM as a list lost their first row, now they scroll inside the card; as tiles, the graph no longer pushes the temperature out of cards up to 150 pixels high.",
        "The choices under “Grid” were German in the English interface too.",
      ],
    },
  }),
  release("0.29.0", [
    "Handy & Tablet: Android koppelt wieder per USB-Kabel (kein „403“ mehr), und die Handy-Seite bleibt nie mehr schwarz – klappt der Start nicht, zeigt sie einen Hinweis mit Code.",
    "Neue Einrichtung nach Gerät (Android, iPhone, iPad; bei Android WLAN, Kabel oder beides) und „Es klappt nicht?“: EmberDeck prüft am PC Netzwerk, Firewall, Adapter und Kabel und nennt den nächsten Schritt.",
    "Das Deck auf dem Panel bleibt sichtbar, auch nach einem Grafiktreiber-Reset; zwei EmberDeck-Kopien stören sich nicht mehr, und der CPU-Sensordienst startet nach einem Update wieder.",
  ], [
    "Phone & tablet: Android pairs over the USB cable again (no more “403”), and the phone page never stays black – if the start fails, it shows a notice with a code.",
    "New setup by device (Android, iPhone, iPad; for Android Wi-Fi, cable or both) and “Not working?”: EmberDeck checks network, firewall, adapter and cable on the PC and names the next step.",
    "The deck on the panel stays visible, also after a graphics driver reset; two EmberDeck copies no longer disturb each other, and the CPU sensor service starts again after an update.",
  ], {
    de: {
      added: [
        "Handy & Tablet: Die Einrichtung fragt zuerst „Welches Gerät?“ (Android, iPhone, iPad) und bei Android „Wie verbinden?“ (WLAN, USB-Kabel oder beides). Der USB-Assistent läuft direkt in der Einrichtung; iPhone und iPad nehmen das WLAN, weil Apple keine Kabelverbindung für diese Seite erlaubt.",
        "„Es klappt nicht?“ unter Einstellungen › Handy & Tablet, im USB-Assistenten, beim Koppeln und bei deinen Geräten: Du wählst, was das Handy zeigt, EmberDeck prüft Netzwerkprofil, Firewall-Regel (auch eine abgelehnte Windows-Abfrage), blockierende Regeln, Adapter, Port, Kabel und ob das Handy den PC erreicht hat, und nennt die Schritte – mit Knopf, wo EmberDeck einen Schritt selbst erledigen kann. Die Prüfungen lesen nur.",
        "Das Handy meldet einen gescheiterten Start nach der nächsten Anmeldung an den PC (nur Code, Stufe und Zeit). Die Adresse mit „#diag“ zeigt am Handy eine kleine Diagnose ohne Kopplung.",
      ],
      changed: [
        "„Problem melden“ enthält jetzt auch die Handy-Verbindung: letzte Öffnung über das Kabel, Abweisungen des Servers, Prüfergebnisse und Startmeldungen der Handys – nur als feste Codes.",
        "Eine abgewiesene Handy-Seite erklärt sich mit einer kurzen Seite und einem Grund-Code statt der nackten Fehlerseite des Browsers.",
      ],
      fixed: [
        "Android per USB-Kabel bekam „403 – Zugriff verweigert“: Androids Browser melden eine Seite, die eine andere App öffnet, als „von einer anderen Website“, und EmberDeck wies das ab. Eine echte Seitennavigation auf die Startadresse wird jetzt angenommen; alles andere bleibt streng geprüft.",
        "Die Handy-Seite konnte schwarz oder leer bleiben. Jetzt erscheinen sofort Logo und „EmberDeck lädt …“, und ein Start, der nicht klappt, nennt einen Code (E-BOOT-ERROR, E-BOOT-TIMEOUT, E-BROWSER-OLD, E-LOAD-TIMEOUT, E-LOAD-FAILED, E-INIT-TIMEOUT) mit „Neu laden“.",
        "Der USB-Assistent meldete „Am Handy geöffnet“, sobald Android den Link annahm. Jetzt wartet er, bis die Seite wirklich am PC ankommt; kommt nichts an, sagt er das und zeigt die Adresse zum Abtippen.",
        "Das Deck auf dem Panel konnte leer werden (nur der dunkle Hintergrund), wenn auf dem Hauptmonitor ein Fenster maximiert wurde, die automatisch ausgeblendete Taskleiste hereinglitt, ein anderes Programm den Fokus bekam oder ein Overlay über den ganzen Desktop legte. Der eingebettete Browser entscheidet nicht mehr selbst, dass das Deck verdeckt ist.",
        "Nach einem Grafiktreiber-Reset oder -Update (zum Beispiel Win+Strg+Umschalt+B) blieb das Deck weiß, bis EmberDeck neu startete. Jetzt zeichnet es sich kurz danach neu, höchstens ein paar Mal, damit ein immer wieder abstürzender Treiber es nicht endlos neu laden lässt.",
        "Ein Deck im Vollbild auf dem Panel erscheint beim Start (auch nach einem Update) gleich dort statt kurz als leeres Fenster auf dem Hauptmonitor; ohne angeschlossenes Panel wartet es mit dem gewohnten Hinweis im Infobereich.",
        "Zwei EmberDeck-Kopien gleichzeitig (etwa eine Test- oder portable Kopie im Fenster neben dem installierten Deck) kommen sich nicht mehr in die Quere: Nur die Kopie im Vollbild auf ihrem Panel stellt die eigene Helligkeit einer Ansicht (DDC/CI) ein, startet den OLED-Schutz von Standby, hält den Touch-Cursor und blendet die Taskleiste des Panels aus. Eine Kopie im Fenster dunkelt den Hauptmonitor nicht mehr ab, und der Fokus wird nie zwischen zwei Kopien hin- und hergereicht. Im Fenstermodus setzen Ansichten deshalb keine eigene Helligkeit mehr, und Standby startet dort den OLED-Schutz nicht mehr von selbst.",
        "CPU-Temperatur: Ein Update konnte den CPU-Sensordienst gestoppt zurücklassen. Das Setup startet ihn jetzt wieder, egal wie es endet, versucht einen fehlgeschlagenen Start bis zu drei Mal und vermerkt ihn für „Problem melden“. Ist der Dienst gestoppt, sagt „Sensorstatus“ das und bietet „Dienst starten“ an (Windows fragt nach Administratorrechten).",
      ],
    },
    en: {
      added: [
        "Phone & tablet: the setup first asks “Which device?” (Android, iPhone, iPad) and, for Android, “How to connect?” (Wi-Fi, USB cable or both). The USB assistant runs right inside the setup; iPhone and iPad take Wi-Fi, because Apple allows no cable connection for this page.",
        "“Not working?” under Settings › Phone & tablet, in the USB assistant, when pairing and beside your devices: you choose what the phone shows, EmberDeck checks the network profile, the firewall rule (also a declined Windows prompt), blocking rules, adapter, port, cable and whether the phone reached the PC, and lists the steps – with a button where EmberDeck can do a step itself. The checks only read.",
        "The phone reports a failed start to the PC after its next sign-in (only code, stage and time). The address with “#diag” shows a small diagnostics view on the phone without pairing.",
      ],
      changed: [
        "“Report a problem” now also covers the phone connection: the last opening over the cable, the server's refusals, the check results and the phones' start reports – as fixed codes only.",
        "A refused phone page explains itself with a short page and a reason code instead of the browser's bare error page.",
      ],
      fixed: [
        "Android over the USB cable got “403 – access denied”: Android's browsers report a page another app opens as coming “from another site”, and EmberDeck refused it. A real page navigation to the start address is now accepted; everything else stays strictly checked.",
        "The phone page could stay black or empty. Now the logo and “Loading EmberDeck …” appear at once, and a start that fails names a code (E-BOOT-ERROR, E-BOOT-TIMEOUT, E-BROWSER-OLD, E-LOAD-TIMEOUT, E-LOAD-FAILED, E-INIT-TIMEOUT) with “Reload”.",
        "The USB assistant said “opened on the phone” as soon as Android took the link. It now waits until the page really reaches the PC; if nothing arrives, it says so and shows the address to type.",
        "The deck on the panel could go blank (only the dark background) when a window was maximised on the main monitor, the auto-hidden taskbar slid in, another program took the focus or laid an overlay over the whole desktop. The embedded browser no longer decides on its own that the deck is covered.",
        "After a graphics driver reset or update (for example Win+Ctrl+Shift+B) the deck stayed white until EmberDeck was restarted. It now draws itself anew a moment later, a few times at most, so a driver that keeps resetting never makes it reload over and over.",
        "A deck full screen on the panel appears there right at start (also after an update) instead of briefly as an empty window on the main monitor; without the panel connected it waits in the notification area with the usual notice.",
        "Two EmberDeck copies at once (for example a test or portable copy in a window next to the installed deck) no longer get in each other's way: only the copy full screen on its panel sets a view's own brightness (DDC/CI), starts Standby's OLED protection, keeps the touch cursor and hides the panel's taskbar. A copy in a window no longer dims the main monitor, and the focus is never handed between two copies. So in window mode, views no longer set their own brightness and Standby no longer starts OLED protection by itself.",
        "CPU temperature: an update could leave the CPU sensor service stopped. The setup now starts it again however it ends, tries a failing start up to three times and records it for “Report a problem”. When the service is stopped, “Sensor status” says so and offers “Start service” (Windows asks for administrator rights).",
      ],
    },
  }),
  release("0.28.0", [
    "Neu (freiwillig, standardmäßig aus): EmberDeck auf Handy oder Tablet im Heimnetz. Einmal per QR-Code koppeln, am PC mit Live-Vorschau einrichten; ein neues Gerät darf erst nur ansehen. Die WLAN-Verbindung ist unverschlüsselt, auf echten Geräten ist es noch nicht ausprobiert.",
    "Die Einrichtung fragt zuerst, wie du EmberDeck nutzt: zweiter Bildschirm, Handy & Tablet oder beides. „Windows & Monitor“ heißt jetzt „Anzeige & Geräte“.",
    "Die Lautstärke-Kachel stellt die Lautstärke jetzt selbst ein, und das Wetter hat einen eigenen Schalter „Wetter anzeigen“.",
  ], [
    "New (optional, off by default): EmberDeck on a phone or tablet in your home network. Pair once with a QR code and set it up on the PC with a live preview; a new device may only look at first. The Wi-Fi connection is not encrypted, and it has not been tried on real devices yet.",
    "The setup first asks how you use EmberDeck: second screen, phone & tablet, or both. “Windows & monitor” is now called “Display & devices”.",
    "The Volume tile now sets the volume itself, and the weather has its own switch “Show weather”.",
  ], {
    de: {
      added: [
        "Handy & Tablet (freiwillig, standardmäßig aus): Ein iPhone, iPad oder Android-Gerät im Heimnetz zeigt das Dashboard, statt oder neben einem zweiten Monitor. Gekoppelt wird per QR-Code (oder kurzem Code) und einem Vergleichscode, den du am PC bestätigst. Der kleine Server läuft nur an einer privaten Adresse, solange Windows das Netz „Privat“ nennt. Noch nicht auf echten Handys und Tablets ausprobiert.",
        "Ein eigenes Fenster für deine Geräte mit Live-Vorschau im gezeichneten Gerät: automatisch wie dein PC-Dashboard, mit je Gerät ausgeblendeten Widgets, oder ein eigenes Layout je Gerät, direkt in der Vorschau bearbeitet. Dazu Textgröße, Ausrichtung, Startseite und Standby je Gerät.",
        "Rechte je Gerät: Ein neues Gerät darf nur ansehen. „Bedienen“ (Musik, Lautstärke, Audiogerät, Sleep-Timer, Smart-Home-Schalter), „PC-Aktionen“ und „Programme starten“ gibst du je Gerät frei, die beiden letzten standardmäßig aus und mit Mitteilung am PC. Kalender, Notizen, Fotos, Mitteilungen und Discord bleiben aus, bis du sie erlaubst.",
        "Android per USB-Kabel (freiwillig): Ein Assistent findet „adb“ oder lädt Googles Platform-Tools (geprüft) und koppelt das Handy über das Kabel; dort bleibt der Bildschirm von selbst an.",
        "Installer und Einrichtung fragen, wie du EmberDeck nutzt. Nach dem Update erscheint die Karte „Neu: EmberDeck auf Handy oder Tablet“, bis du sie beantwortest; nichts schaltet sich von selbst ein. „Problem melden“ hat einen Abschnitt „Handy & Tablet“ ohne Adressen und Namen.",
      ],
      changed: [
        "Die Lautstärke-Kachel stellt die Lautstärke selbst ein: Leiste antippen oder ziehen, auf breiten Kacheln auch − und + (5-%-Schritte). Ihr Name öffnet weiter den Mixer.",
        "Wetter: In der Einrichtung und unter Einstellungen → Wetter gibt es den Schalter „Wetter anzeigen“; ein gewählter Ort schaltet das Wetter nicht mehr von selbst ein. Eingeschaltetes Wetter bleibt an.",
        "„Windows & Monitor“ heißt „Anzeige & Geräte“ und hat „EmberDeck zeigen auf“. Neu ist der Bereich „Handy & Tablet“. Im Fenster hat EmberDeck jetzt eine normale Windows-Titelleiste.",
        "Datenschutz: „Kein EmberDeck-Server im Internet; ein freiwilliger lokaler Server im eigenen Netz, standardmäßig aus.“ Servereinstellungen und Kopplungsdaten stehen nie im Profil, in Exporten, Sicherungen oder Berichten.",
      ],
      fixed: [
        "Claude Code (optional): Eine Freigabe externer Sitzungen, die gleich nach dem Erscheinen der Karte beantwortet wurde, ging auf einem ausgelasteten PC manchmal verloren.",
      ],
    },
    en: {
      added: [
        "Phone & tablet (optional, off by default): an iPhone, iPad or Android device in your home network shows the dashboard, instead of or next to a second monitor. Pairing uses a QR code (or a short code) and a comparison code that you confirm on the PC. The small server runs only on a private address while Windows calls the network Private. Not yet tried on real phones and tablets.",
        "A window of its own for your devices, with a live preview in a drawn device: automatic like your PC dashboard, with widgets hidden per device, or an own layout per device, edited right in the preview. Plus text size, orientation, start page and standby per device.",
        "Rights per device: a new device may only look. “Control” (music, volume, audio device, sleep timer, smart home switches), “PC actions” and “Launch programs” are granted per device, the last two off by default and with a notice on the PC. Calendar, notes, photos, notifications and Discord stay off until you allow them.",
        "Android over a USB cable (optional): an assistant finds “adb” or loads Google's Platform-Tools (checked) and pairs the phone over the cable; there the screen stays on by itself.",
        "The installer and the setup ask how you use EmberDeck. After the update, the card “New: EmberDeck on a phone or tablet” appears until you answer it; nothing switches on by itself. “Report a problem” has a section “Phone & tablet” without addresses or names.",
      ],
      changed: [
        "The Volume tile sets the volume itself: tap or drag its bar, on wider tiles also − and + (5 % steps). Its name still opens the mixer.",
        "Weather: the setup and Settings → Weather have the switch “Show weather”; choosing a place no longer switches the weather on by itself. Weather that is on stays on.",
        "“Windows & monitor” is now “Display & devices” with “Show EmberDeck on”. The new section “Phone & tablet” is next to it. In a window, EmberDeck now has a normal Windows title bar.",
        "Privacy: “No EmberDeck server on the internet; an optional local server in your own network, off by default.” Server settings and pairing data are never part of the profile, exports, backups or reports.",
      ],
      fixed: [
        "Claude Code (optional): an approval of an external session answered right after its card appeared could get lost on a busy PC.",
      ],
    },
  }),
  release("0.27.0", [
    "Neu: Einstellungen → Problem melden sucht bekannte Ursachen und erstellt einen Bericht ohne persönliche Daten für das Discord-Forum. Hochgeladen wird nichts.",
    "„Bewegung reduzieren“ ist jetzt standardmäßig an, und die Helligkeit des Panels kommt nach einer Ansicht mit eigener Helligkeit (z. B. Standby) zurück.",
    "Claude Code (optional): Multiple-Choice-Fragen lassen sich am Panel beantworten; die Optionen aus dem KI-Center stehen auch unter Einstellungen → KI-Agenten.",
  ], [
    "New: Settings → Report a problem looks for known causes and creates a report without personal data for the Discord forum. Nothing is uploaded.",
    "“Reduce motion” is now on by default, and the panel's brightness comes back after a view with its own brightness (for example Standby).",
    "Claude Code (optional): multiple-choice questions can be answered on the panel; the AI Center's options are also under Settings → AI agents.",
  ], {
    de: {
      added: [
        "Problem melden (Einstellungen): Bereich wählen, in einer Zeile sagen, was passiert ist. EmberDeck prüft bekannte Ursachen (z. B. Intelligente App-Steuerung, abgelehnter Home-Assistant-Token, fehlender Bildschirm, veraltetes WebView2) und bietet die Lösung an.",
        "Hilft das nicht, entsteht ein Textbericht für das Discord-Forum oder GitHub: oben eine Kurzfassung für eine Nachricht, darunter die Details, gespeichert in „Downloads“ und im Explorer gezeigt. Namen, Pfade, Adressen und Tokens werden ersetzt; die Vorschau zeigt jede Zeile.",
        "„Problem melden“ im Menü des Symbols neben der Uhr speichert einen Bericht auch, wenn die Oberfläche nicht reagiert; Fehlermeldungen eigener Aktionen haben „Bericht erstellen“.",
        "„Ausführliches Protokoll für die nächste Sitzung“ hilft bei seltenen Fehlern und schaltet sich danach selbst ab, spätestens nach 24 Stunden.",
        "Nach einem unerwarteten Ende unterscheidet EmberDeck einen eigenen Absturz von einem Stromausfall. „Neu in EmberDeck“ schließt sich nach 25 Sekunden von selbst.",
      ],
      changed: [
        "„Bewegung reduzieren“ ist standardmäßig an (einmalig auch für bestehende Profile); Knöpfe leuchten beim Drücken auf, statt zu schrumpfen.",
        "Diagnosebericht, Systemübersicht und „Protokoll öffnen“ sind von Hilfe & Info nach „Problem melden“ umgezogen.",
        "Automatische Modi öffnen deine Audioprofile, Integrationen die Spielebibliothek. Das Protokoll schreibt höchstens 20 Zeilen pro Bereich und Minute und löscht Dateien nach 14 Tagen.",
      ],
      fixed: [
        "Home Assistant (optional): Die Live-Aktualisierung bleibt verbunden; seit 0.26.0 verband sich EmberDeck etwa alle halbe Minute neu.",
        "Die Tour zu 0.26 wird beim Update nachgeholt; die Tourkarte verdeckt hohe markierte Bereiche nicht mehr.",
        "Die Helligkeit des Panels kommt nach Standby und anderen Ansichten mit eigener Helligkeit zurück, auch nach Beenden, Absturz oder Ruhezustand („Wie vorher“).",
        "CPU-Temperatur: unmögliche Werte (z. B. 0 °C) erscheinen als fehlend mit Grund.",
        "Einstellungen → KI-Agenten zeigt die Optionen aus dem KI-Center; die Suche findet Optionen einzelner Karten. Claude-Limits sagen, wenn die automatische Aktualisierung aus ist.",
        "Codex (optional) erscheint pausiert als bereit; Multiple-Choice-Fragen von Claude Code (optional) lassen sich am Panel beantworten.",
      ],
    },
    en: {
      added: [
        "Report a problem (Settings): pick what it is about and say in one line what happened. EmberDeck checks known causes (for example Smart App Control, a refused Home Assistant token, a missing screen, an outdated WebView2) and offers the fix.",
        "If that does not help, it creates a text report for the Discord forum or GitHub: a summary for one message at the top, the details below, saved to “Downloads” and shown in Explorer. Names, paths, addresses and tokens are replaced; the preview shows every line.",
        "“Report a problem” in the menu of the icon next to the clock saves a report even when the interface does not respond; error messages of your own actions have “Create report”.",
        "“Detailed log for the next session” helps with rare errors and switches itself off afterwards, at the latest after 24 hours.",
        "After an unexpected end, EmberDeck tells a crash of its own from a power cut. “New in EmberDeck” closes by itself after 25 seconds.",
      ],
      changed: [
        "“Reduce motion” is on by default (once also for existing profiles); buttons light up while pressed instead of shrinking.",
        "The diagnostic report, the system overview and “Open log” moved from Help & info to “Report a problem”.",
        "Automatic modes open your audio profiles, Integrations the game library. The log writes at most 20 lines per area and minute and deletes files after 14 days.",
      ],
      fixed: [
        "Home Assistant (optional): live updates stay connected; since 0.26.0 EmberDeck connected again about every half minute.",
        "The tour of 0.26 is offered with the update; the tour card no longer covers tall highlighted areas.",
        "The panel's brightness comes back after Standby and other views with their own brightness, also after quitting, a crash or sleep (“As before”).",
        "CPU temperature: impossible values (for example 0 °C) show as missing with their reason.",
        "Settings → AI agents shows the AI Center's options; the search finds options of single cards. Claude limits say when the automatic refresh is off.",
        "A paused Codex (optional) shows as ready; multiple-choice questions from Claude Code (optional) can be answered on the panel.",
      ],
    },
  }),
  release("0.26.0", [
    "Zuverlässiger: Änderungen kurz vor dem Beenden, beim Importieren oder beim Profilwechsel gehen nicht mehr verloren, und ein fehlerhaftes Widget legt nicht mehr das ganze Dashboard lahm.",
    "Neu: Audioprofile im Mixer, eigene Auslöser für automatische Ansichten (Programm oder Uhrzeit) und feinere Steuerung für Home Assistant (optional).",
    "Deutlich weniger Last im Hintergrund, besser geschützte Updates und bessere Bedienung mit Touch, Tastatur und Screenreader.",
  ], [
    "More reliable: changes made just before quitting, while importing or when switching profiles are no longer lost, and one faulty widget no longer takes down the whole dashboard.",
    "New: audio profiles in the Mixer, own triggers for automatic views (program or time of day) and finer control for Home Assistant (optional).",
    "Far less load in the background, better protected updates, and better use with touch, keyboard and screen readers.",
  ], {
    de: {
      added: [
        "Audioprofile: Ausgabe, Mikrofon, Geräte- und App-Lautstärken im Mixer unter einem Namen speichern und per Tipp, mit einer Ansicht, als Knopf, Langdruck oder Schritt eines Shortcuts anwenden.",
        "Eigene Auslöser für automatische Ansichten: Programme im Vordergrund und ein tägliches Zeitfenster, auch über Mitternacht.",
        "Home Assistant (optional): Helligkeit, Farbtemperatur und Lüfterstufe per Langdruck, Rollläden, Thermostate und Mediaplayer per Tipp; Garagentore, Tore, Türen und Schlösser werden nie angeboten. HTTPS mit dem eigenen Zertifikat, nachdem du seinen Fingerabdruck verglichen hast.",
        "Spotify (optional): Playlists öffnen und ab jedem Titel abspielen oder „Alles abspielen“. Discord (optional): Lautstärke für Mikrofon, Lautsprecher und jedes Gesprächsmitglied.",
        "Codex und Claude Code (optional): Die Nutzungslimits zeigen, ob sie bis zum Reset reichen. Freigaben von Claude-Sitzungen aus Terminal oder IDE lassen sich am Panel beantworten (standardmäßig aus).",
        "„EmberDeck vollständig entfernen“ unter Hilfe & Info nimmt zuerst zurück, was EmberDeck in Windows geändert hat, und löscht gewählte Daten erst, wenn EmberDeck wirklich entfernt ist.",
        "Profil-Export mit „Persönliches weglassen“ (standardmäßig an) für eine Datei, die du teilen kannst; ausgeschaltet bleibt er eine vollständige Sicherung.",
        "Bearbeiten: „Position und Größe“ ohne Ziehen, „Verwerfen“ für die ganze Bearbeitung; im Hochformat eine Liste der Widgets, die nicht passen.",
        "Medienansicht: Player wählen, wenn mehrere gleichzeitig laufen. Widget-Baukasten: Der Import zeigt vorher, was eine Datei enthält und tut.",
        "Außerdem: wählbares Ping-Ziel, mehr Tasten für Tastenkombinationen, Akkus einer Liste kabelloser Razer-Mäuse (noch nicht mit einer echten Maus ausprobiert), „Bericht kopieren“ und „Protokoll öffnen“ unter Hilfe & Info.",
      ],
      changed: [
        "Deutlich weniger Last: Ausgeblendet oder bei abgeschalteten Bildschirmen aktualisiert EmberDeck alle 10 statt alle 2 Sekunden; Sensoren, Laufwerke, Netzwerk, Discord und KI-Agenten werden nur oft gelesen, solange etwas sie zeigt, und nur geänderte Widgets werden neu gezeichnet.",
        "Eine Regel fürs Löschen: Was sich nicht zurücknehmen lässt, fragt vorher in einem kleinen Fenster; was sich zurücknehmen lässt, bietet „Rückgängig“. „EmberDeck beenden“ fragt jetzt nach.",
        "Freigabe-Dialoge (optional Codex, Claude Code) starten auf „Ablehnen“; „Erlauben“ wirkt erst nach einer Sekunde.",
        "Widget-Einstellungen wirken sofort, „Übernehmen“ heißt jetzt „Fertig“. Die Einstellungen sind in fünf Gruppen sortiert, die Suche sitzt in der Titelleiste.",
        "Profile aus neueren Versionen öffnen sich (Unbekanntes wird weggelassen und genannt); ein Import behält Monitor, Tastenkürzel und Wetterort dieses PCs.",
        "Automatische Updates installieren frühestens 24 Stunden nach einem Release; ein fehlgeschlagenes Update wird gemeldet und nicht von selbst wiederholt.",
        "Das Setup installiert nicht mehr auf Windows on ARM. Die Deinstallation entfernt immer die Claude-Code-Hooks.",
        "Sicherer: Web-Hintergründe von Wallpaper Engine bleiben offline, wenn du es nicht erlaubst; importierte Feeds ins Heimnetz warten auf deine Zustimmung; Update-Installer und Setup-Ordner sind gegen andere Programme gesperrt.",
        "Besser lesbar: keine Widget-Schrift unter 12 px, 44-px-Tippflächen und ausreichender Kontrast in jedem Theme.",
      ],
      fixed: [
        "Änderungen kurz vor dem Beenden, einem Update oder einem Windows-Neustart gehen nicht mehr verloren; ein Stromausfall leert kein Profil mehr.",
        "Ein fehlgeschlagener Start, Profilwechsel oder Import überschreibt kein Profil mehr; Hintergründe anderer Profile bleiben erhalten.",
        "Ein Absturz des eingebetteten Browsers oder ein fehlerhaftes Widget lässt das Dashboard nicht mehr leer; beides erholt sich von selbst.",
        "Tippen aufs Panel nimmt einem Spiel nicht mehr den Fokus; Tastenkombinationen kommen beim Programm im Vordergrund an.",
        "Vollbild passt auf kleine, hochkant und flache Panels; ein Panel an einem anderen Anschluss wird wiedergefunden.",
        "„Mikro stumm“ schaltet auch ein eigenes Gesprächsmikrofon stumm.",
        "Fenster und Anleitungen halten die Tab-Taste bei sich, Auswahlknöpfe reagieren auf Pfeiltasten, Farben und Knöpfe haben Namen für Screenreader.",
        "Deutsche Reste in der englischen Oberfläche, Dezimalpunkte in der deutschen und schwer lesbarer Text in hellen Themes.",
        "Kalender, Wetter, Nachrichten, GitHub und Kurse: falsche Tage, kaputte Karten und fehlende oder veraltete Werte.",
      ],
    },
    en: {
      added: [
        "Audio profiles: save output, microphone, device and app volumes under a name in the Mixer and apply them by tap, with a view, as a button, long press or step of a shortcut.",
        "Own triggers for automatic views: programs in the foreground and a daily time window, also past midnight.",
        "Home Assistant (optional): brightness, colour temperature and fan speed by long press, covers, thermostats and media players by tap; garage doors, gates, doors and locks are never offered. HTTPS with its own certificate after you compared its fingerprint.",
        "Spotify (optional): open playlists and play from any song, or “Play all”. Discord (optional): volume for microphone, speakers and each member of a call.",
        "Codex and Claude Code (optional): usage limits show whether they last until the reset. Approvals of Claude sessions from a terminal or IDE can be answered on the panel (off by default).",
        "“Remove EmberDeck completely” in Help & info first takes back what EmberDeck changed in Windows and deletes chosen data only once EmberDeck is really removed.",
        "Profile export with “Leave out personal data” (on by default) for a file you can share; switched off it stays a complete backup.",
        "Editing: “Position and size” without dragging, “Discard” for the whole editing session; in portrait a list of widgets that do not fit.",
        "Media view: choose the player when several play at once. Widget builder: the import first shows what a file contains and does.",
        "Also: a ping target to choose, more keys for key combinations, batteries of a list of wireless Razer mice (not yet tried with a real mouse), “Copy report” and “Open log” in Help & info.",
      ],
      changed: [
        "Much less load: hidden or with the screens off, EmberDeck updates every 10 instead of every 2 seconds; sensors, drives, network, Discord and AI agents are only read often while something shows them, and only changed widgets are redrawn.",
        "One rule for deleting: what cannot be undone asks in a small window first; what can be undone offers “Undo”. “Quit EmberDeck” now asks first.",
        "Approval dialogs (optional Codex, Claude Code) start on “Decline”; “Allow” only works after one second.",
        "Widget settings apply at once, “Apply” is now “Done”. The settings are sorted into five groups, with the search in the title bar.",
        "Profiles from newer versions open (unknown parts are left out and named); an import keeps this PC's monitor, hotkeys and weather place.",
        "Automatic updates install at the earliest 24 hours after a release; a failed update is reported and not retried by itself.",
        "The setup no longer installs on Windows on ARM. Uninstalling always removes the Claude Code hooks.",
        "Safer: Wallpaper Engine web backgrounds stay offline unless you allow it; imported feeds into the home network wait for your OK; the update installer and setup folders are locked against other programs.",
        "More readable: no widget text below 12 px, 44 px touch targets and enough contrast in every theme.",
      ],
      fixed: [
        "Changes made just before quitting, an update or a Windows restart are no longer lost; a power cut no longer empties a profile.",
        "A failed start, profile switch or import no longer overwrites a profile; other profiles' backgrounds are kept.",
        "A crash of the embedded browser or one faulty widget no longer leaves the dashboard empty; both recover by themselves.",
        "Tapping the panel no longer takes a game's focus; key combinations reach the program in front.",
        "Full screen fits small, portrait and bar panels; a panel on another port is found again.",
        "“Mute mic” also mutes a separate call microphone.",
        "Windows and guides keep Tab inside, choice buttons take arrow keys, colours and buttons have names for screen readers.",
        "German leftovers in the English interface, decimal points in the German one and hard-to-read text in light themes.",
        "Calendar, weather, news, GitHub and markets: wrong days, broken cards and missing or stale values.",
      ],
    },
  }),
  release("0.25.2", [
    "EmberDeck passt auf jeden Bildschirm: Hochkant-Panels mit anderer Windows-Skalierung werden nicht mehr abgeschnitten, und auf kleinen oder flachen Bildschirmen zeigt die Menüleiste nur Symbole, statt Namen abzuschneiden.",
    "Spotify-Lieblingssongs: Spotify hatte die Abfrage stundenlang gesperrt, weil EmberDeck zu oft nachgefragt hat. Jetzt fragt EmberDeck viel seltener und zeigt den echten Grund samt Uhrzeit.",
    "Lange Songtitel schieben die Steuerung in der Medienansicht nicht mehr aus der Karte.",
  ], [
    "EmberDeck fits every screen: portrait panels with another Windows scaling are no longer cut off, and on small or flat screens the menu bar shows icons only instead of cut names.",
    "Spotify liked songs: Spotify had blocked the request for hours because EmberDeck asked too often. EmberDeck now asks far less and shows the real reason and until when.",
    "Long song titles no longer push the controls out of the media view's card.",
  ], {
    de: {
      fixed: [
        "Auf einem Hochkant-Panel (z. B. 1080 × 1920) mit anderer Windows-Skalierung als der Hauptmonitor ragte EmberDeck über den Bildschirmrand. EmberDeck prüft jetzt nach dem Platzieren, bei jeder Skalierungs- oder Auflösungsänderung und alle zwei Sekunden, dass es genau sein Panel abdeckt.",
        "Auf kleinen, schmalen oder flachen Bildschirmen zeigt die Menüleiste nur Symbole, wenn nicht alle Namen passen; Wetter, Termin, Bilderrahmen, Discord-Gesprächsdauer und Medienknöpfe werden nicht mehr abgeschnitten. Geprüft mit allen Vorlagen und Ansichten auf 111 Bildschirmgrößen.",
        "Spotify: Lieblingssongs und Zuletzt gehört zeigten nur „nicht erreichbar“. EmberDeck fragt den Herz-Status jetzt nur einmal pro Song ab, hält Listen eine Minute vor und wartet Spotifys Pause ab; die Bibliothek nennt den Grund und zeigt die zuletzt geladene Liste.",
        "Medienansicht: Ein langer Songtitel schob die Steuerung unter den Kartenrand.",
      ],
    },
    en: {
      fixed: [
        "On a portrait panel (for example 1080 × 1920) with another Windows scaling than the main monitor, EmberDeck stuck out of the screen. EmberDeck now checks that it covers exactly its panel after placing itself, after every change of scaling or resolution and every two seconds.",
        "On small, narrow or flat screens the menu bar shows icons only when not every name fits; weather, appointment, picture frame, Discord call time and media buttons are no longer cut off. Checked with every template and view on 111 screen sizes.",
        "Spotify: liked songs and recently played only said “not reachable”. EmberDeck now checks the heart once per song, keeps lists for a minute and waits out Spotify's pause; the library names the reason and shows the last list.",
        "Media view: a long song title pushed the controls below the card's edge.",
      ],
    },
  }),
  release("0.25.1", [
    "Die Neuheiten-Tour blieb am letzten Schritt hängen und verdunkelte alles; jetzt lässt sie sich bis zum Ende durchgehen.",
    "Die Tour zeigt noch einmal alles aus 0.25: Modellnamen im Hardware-Widget, das Theme „Schlicht“, die abschaltbare Audio-Insel und den OLED-Schutz im Standby.",
    "Mit 0.25 kamen außerdem: Epic-Games-Spiele mit dem neuen Launcher, der Mauszeiger bleibt beim Tippen aufs Panel stehen.",
  ], [
    "The tour of what's new got stuck on its last step and darkened everything; now it runs to the end.",
    "The tour shows everything from 0.25 again: model names in the hardware widget, the flat dark theme, the audio island you can turn off and OLED protection in Standby.",
    "Also new since 0.25: Epic Games games with the new launcher, and the mouse cursor stays put when you tap the panel.",
  ], {
    de: {
      fixed: [
        "Die Neuheiten-Tour blieb am letzten Schritt hinter einer bildschirmfüllenden Abdunklung hängen, weil ihre Karte außerhalb des Bildschirms lag; nur ein Neustart half. Die Karte bleibt jetzt immer sichtbar, und der markierte Eintrag wird ins Bild gescrollt.",
      ],
    },
    en: {
      fixed: [
        "The tour of what's new got stuck on its last step behind a full-screen shade, because its card lay off screen; only a restart helped. The card now always stays visible and the highlighted entry is scrolled into view.",
      ],
    },
  }),
  release("0.25.0", [
    "Epic-Games-Spiele wie Fortnite sind mit dem neuen Epic-Launcher wieder in der Bibliothek und starten.",
    "Wünsche aus der Community: Modellnamen im Hardware-Widget, das Theme „Schlicht“, abschaltbare Audio-Insel und auf Wunsch OLED-Schutz im Standby.",
    "Tippen aufs Touchpanel zieht den Mauszeiger nicht mehr weg; „OLED-Schutz beenden“ verdeckt keine Dialoge mehr.",
  ], [
    "Epic Games games such as Fortnite are back in the library and start again with Epic's new launcher.",
    "Wished for in the community: model names in the hardware widget, the flat dark theme, an audio island you can turn off and, if you like, OLED protection in Standby.",
    "Tapping the touch panel no longer pulls the mouse cursor away; “End OLED protection” no longer covers dialogs.",
  ], {
    de: {
      added: [
        "Modellnamen im Hardware-Widget: CPU, GPU und RAM zeigen etwa „Ryzen 7 7800X3D“, „RTX 4070“ oder „32 GB DDR5-6000“; kleinere Karten kürzen nach ganzen Wörtern. Lokal ausgelesen, abschaltbar mit „Modellnamen zeigen“.",
        "Standby kann den OLED-Schutz einschalten („Auch OLED-Schutz einschalten“, standardmäßig aus): nicht, solange Musik oder ein Video läuft, etwas im Vollbild offen ist oder Gaming, Medien oder Discord zutrifft; jede Eingabe beendet ihn.",
        "Neues Theme „Schlicht“: fast schwarze Karten mit feinem Rand, ein oranger Akzent, kein Glas und keine Effekte.",
        "Die Audio-Insel lässt sich unter Einstellungen → Darstellung abschalten.",
      ],
      changed: [
        "„OLED-Schutz beenden“ über der Menüleiste erscheint nur noch, wenn die Seite keine OLED-Kachel hat, und liegt nie über Dialogen oder den Einstellungen.",
        "Der Hinweis auf dem schwarzen Bildschirm bleibt die ganze Zeit sichtbar, gedimmt und langsam wandernd, damit nichts einbrennt.",
      ],
      fixed: [
        "Epic-Games-Spiele fehlten seit dem neuen Epic-Launcher in der Bibliothek und ließen sich nicht starten; ein noch gelistetes Spiel verschwand beim Start.",
        "Tippen aufs Touchpanel zog den Mauszeiger dorthin; er sprang zurück, blieb aber unsichtbar.",
        "Ein angetippter Spotify-Lieblingssong spielte allein statt mit den folgenden weiter.",
        "Discord wurde abgelehnt, wenn EmberDeck und Discord beide mit Administratorrechten liefen.",
      ],
    },
    en: {
      added: [
        "Model names in the hardware widget: CPU, GPU and RAM show for example “Ryzen 7 7800X3D”, “RTX 4070” or “32 GB DDR5-6000”; smaller cards shorten by whole words. Read locally, switch off with “Show model names”.",
        "Standby can turn on OLED protection (“Also turn on OLED protection”, off by default): not while music or a video plays, something runs full screen or Gaming, Media or Discord applies; any input ends it.",
        "New flat dark theme: near-black cards with a thin border, one orange accent, no glass and no effects.",
        "The audio island can be switched off under Settings → Appearance.",
      ],
      changed: [
        "“End OLED protection” above the menu bar only appears when the page has no OLED tile and never covers dialogs or the settings.",
        "The hint on the black screen stays visible the whole time, dim and slowly drifting so nothing burns in.",
      ],
      fixed: [
        "Epic Games games were missing from the library since Epic's new launcher and could not be started; a game still listed disappeared when started.",
        "Tapping the touch panel pulled the mouse cursor onto it; it jumped back but stayed invisible.",
        "A tapped Spotify liked song played alone instead of continuing with the following songs.",
        "Discord was refused when EmberDeck and Discord both ran with administrator rights.",
      ],
    },
  }),
  release("0.24.0", [
    "Deutlich weniger Rechenlast: ruhigere Theme-Animationen, Album-Cover werden nur noch einmal übertragen, und ein hängender Teil hält die Aktualisierung nicht mehr an.",
    "Verbundene Integrationen sehen verbunden aus: grüner Haken, „Ersetzen“ und „Entfernen“ statt leerer Felder; Spotify im Medien-Widget und Discord-Textkanäle mit einem Tipp in der Discord-Ansicht.",
    "Nach einem Update mit neuen Funktionen zeigt eine kurze, freiwillige Tour, wo das Neue zu finden ist.",
  ], [
    "Much less computing load: calmer theme motion, album covers are sent only once, and a hanging part no longer stops the update.",
    "Connected integrations look connected: a green tick, “Replace” and “Remove” instead of empty fields; Spotify on the Media widget and Discord text channels with one tap in the Discord view.",
    "After an update with new features, a short optional tour shows where to find what's new.",
  ], {
    de: {
      added: [
        "Neuheiten-Tour nach Updates: Die Karte „Neu in EmberDeck“ bietet bei Versionen mit neuen Funktionen oder geänderten Menüs „Neuheiten zeigen“ an; reine Fehlerbehebungen haben keine Tour. Wiederholbar unter Einstellungen → Hilfe & Info.",
        "Spotify im Medien-Widget, wo es passt: Herz ab 240 px Breite, Knopf für die Spotify-Bibliothek ab 320 px, auf großen Karten die nächsten drei Titel.",
        "Discord-Textkanäle lassen sich direkt in der Discord-Ansicht mit „Textkanäle einschalten“ einschalten.",
        "Hilfe & Info zeigt im Funktionsstatus auch die optionalen Online-Dienste.",
      ],
      changed: [
        "Verbundene Integrationen zeigen ihren Zustand: Ein gespeicherter Schlüssel ist eine Zeile mit „Ersetzen“ und „Entfernen“ statt eines leeren Felds; Home Assistant, SteamGridDB, die Discord-Anwendung und Spotify zeigen „verbunden“ deutlich.",
        "Hintergrund, Partikel und Maskottchen bewegen sich mit 24 Bildern pro Sekunde statt mit der Bildrate des Monitors: auf dem Referenz-PC rund ein Viertel der Last.",
        "Album-Cover gehen als kurze lokale Adresse an das Dashboard statt als Bild in jeder Medien-Aktualisierung.",
        "Jeder langsame Teil der regelmäßigen Aktualisierung hat eine Zeitgrenze; Hänger landen im Log.",
        "Discord-Textkanäle bekommen mehr Platz in der Discord-Ansicht.",
      ],
      fixed: [
        "„Windows-Daten sind veraltet. Verbindung wird geprüft.“ blieb nach einer einzigen Pause für immer stehen.",
        "Eine hängende Windows-Mediensitzung (etwa bei Spotify) legte Aktualisierung und Medientasten lahm.",
        "Die Oberfläche wurde über Stunden langsamer und Listen luden scheinbar endlos.",
        "Spotify verbinden meldete „Windows-Aktion hat nicht rechtzeitig geantwortet“, wenn die Anmeldung im Browser länger als 90 Sekunden dauerte; Spotify-Meldungen hatten kaputte Umlaute.",
        "Discord fehlte nach einem Update bis zum nächsten Start, wenn EmberDeck mit Administratorrechten lief.",
        "Listen der Discord-Textkanäle blieben nach einer fehlgeschlagenen Anfrage leer.",
      ],
    },
    en: {
      added: [
        "Tour of what's new after updates: for versions with new features or changed menus, the “New in EmberDeck” card offers “Show what's new”; fix-only versions have no tour. Repeat it under Settings → Help & info.",
        "Spotify on the Media widget where it fits: the heart from 240 px width, a Spotify library button from 320 px, the next three tracks on large cards.",
        "Discord text channels can be turned on right in the Discord view with “Turn on text channels”.",
        "Help & info also lists the optional online services in the status check.",
      ],
      changed: [
        "Connected integrations show their state: a saved key is a row with “Replace” and “Remove” instead of an empty field; Home Assistant, SteamGridDB, the Discord application and Spotify show “connected” clearly.",
        "Background, particles and mascot move at 24 frames per second instead of the monitor's rate: about a quarter of the load on the reference PC.",
        "Album covers reach the dashboard as a short local address instead of a picture inside every media update.",
        "Every slow part of the regular update has a time limit; hangs are written to the log.",
        "Discord text channels get more room in the Discord view.",
      ],
      fixed: [
        "“Windows data is out of date. Checking the connection.” stayed for good after a single gap.",
        "A hanging Windows media session (for example with Spotify) froze the update and the media buttons.",
        "The interface slowed down over hours and lists seemed to load forever.",
        "Connecting Spotify reported “Windows action did not answer in time” when the browser sign-in took longer than 90 seconds; Spotify messages had broken umlauts.",
        "Discord was missing after an update until the next start when EmberDeck ran with administrator rights.",
        "Discord text channel lists stayed empty after one failed request.",
      ],
    },
  }),
  release("0.23.0", [
    "Zehn neue Widgets: Notizen, Checkliste, Bilderrahmen, Laufwerke, Akkus, Energieplan, Nachrichten, Kurse, GitHub und Steam-Freunde. Dazu eine analoge Uhr mit Zeitzonen und ein Einschlaftimer für Musik.",
    "Spielebibliothek mit GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games und selbst hinzugefügten Spielen; optionale Online-Dienste wie GitHub, Kurse, Steam-Freunde, Spotify (mit Herz für Lieblingssongs) und Discord-Textkanäle.",
    "Beim Vergrößern im Layout-Modus zeigt jede Karte schon, wie sie danach aussieht, und ein Nachbar-Widget rückt zur Seite, wenn dort Platz ist.",
  ], [
    "Ten new widgets: notes, checklist, picture frame, drives, batteries, power plan, news, markets, GitHub and Steam friends. Plus an analog clock with time zones and a sleep timer for music.",
    "Game library with GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games and games you add yourself; optional online services such as GitHub, markets, Steam friends, Spotify (with a heart for liked songs) and Discord text channels.",
    "While you resize in layout mode, each card already shows how it will look, and a neighbouring widget moves aside when there is room.",
  ], {
    de: {
      added: [
        "Die Discord-Community in der App: Einstellungen → Hilfe & Info → Community und die Anleitungen der optionalen Integrationen öffnen den optionalen EmberDeck-Server. Ein paar Tage nach der Einrichtung bietet eine kleine Karte ihn einmal an; mit der optionalen Discord-Verbindung prüft EmberDeck nur auf deinem PC, ob du schon dabei bist.",
        "Zehn neue Widgets: Notizen (mehrere Notizen, Kästchen mit „- [ ]“), Checkliste (mehrere Listen, Fortschrittsbalken), Bilderrahmen (Ordner oder einzelne Bilder als Diashow), Laufwerke (Belegung, Typ, Lese- und Schreibtempo, Zustand, Warnschwelle), Akkus (kabellose Mäuse, Tastaturen, Headsets, Controller), Energieplan, Nachrichten (eigene RSS- und Atom-Feeds), Kurse (Krypto und mit kostenlosem Schlüssel Aktien, nur zum Beobachten), GitHub und Steam-Freunde.",
        "Analoge Uhr mit mehreren Zifferblättern und Zeigern; jede Uhr kann ihre eigene Zeitzone mit Ortsnamen zeigen.",
        "Einschlaftimer für Musik in der Medienansicht und im Timer-Widget: feste Zeiten, eigene Dauer oder „Nach diesem Titel“, „10 Minuten länger“ und langsames Ausblenden in der letzten Minute.",
        "Windows-Energiepläne im Energieplan-Widget und als Kachel in den PC-Steuerungen umschalten.",
        "Akkus kabelloser Geräte über Bluetooth, Controller, Logitech-Empfänger und den PC-Akku; Geräte ohne Meldung stehen als „nicht lesbar“ da statt mit einem geschätzten Wert.",
        "Spielebibliothek mit GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games und der Windows-Spieleliste neben Steam und Epic Games: Suche, Filter, Favoriten, Umbenennen, Ausblenden und „Spiel selbst hinzufügen“.",
        "Optionale Online-Dienste unter Einstellungen → Integrationen: GitHub, CoinGecko und Twelve Data, Steam Web API, Spotify und Discord-Textkanäle (nur lesen). Schlüssel liegen in der Windows-Anmeldeinformationsverwaltung und lassen sich jederzeit entfernen.",
        "Spotify-Bibliothek in der Medienansicht (Warteschlange, Playlists, Lieblingssongs, zuletzt gehört, Suche, Gerät) und ein Herz für den laufenden Titel im Player und im Medien-Widget.",
        "Discord: Textkanäle und Erwähnungen mitlesen (schreiben bleibt in Discord) und „Stream aufs Panel“ holt einen Stream im Pop-out-Fenster über das Dashboard.",
        "Fehler melden oder Wünsche einreichen direkt aus Einstellungen → Hilfe & Info.",
        "Vorlage „Alltag“, neue Hotkey-Aktionen (Einschlaftimer, nächster Energieplan) und neue System-Werte im Widget-Baukasten.",
        "Kurse, GitHub und Nachrichten richtest du direkt auf der Karte ein; die Kurssuche zeigt Ergebnisse mit aktuellem Preis schon beim Tippen.",
      ],
      changed: [
        "Beim Vergrößern zeigt die Karte schon ihre endgültige Größe und Darstellung; ein Nachbar rückt zur Seite, wenn dort Platz ist, sonst wird der Rahmen rot mit „Kein Platz“. Geprüft für alle 34 Widget-Typen.",
        "Notizen schreibst du in einem großen Editor statt in der Karte.",
        "Das Medien-Widget zeigt im Leerlauf nicht mehr von selbst das Wetter; ein Schalter auf der Karte schaltet es ein.",
        "Das Laufwerke-Widget nutzt seinen Platz besser, Widget-Titel enden mit „…“ statt abgeschnitten zu werden, und Laufwerke, Akkus und Energiepläne werden nur gelesen, solange etwas sie zeigt.",
      ],
      fixed: [
        "Eine Karte konnte nach dem Vergrößern oder Verschieben eine andere Größe haben als gezeigt, wenn Windows den ruhenden Mauszeiger an anderer Stelle meldete, etwa beim Ziehen mit dem Finger am Touch-Panel.",
        "Ein Discord-Stream-Fenster auf einen Monitor zu verschieben tat nichts Sichtbares; minimierte oder maximierte Fenster werden jetzt zuerst wiederhergestellt.",
        "Spieletitel auf den Covern der Gaming-Ansicht bleiben in hellen Themes hell, und das englische KI-Widget sagt „Reset at“.",
      ],
    },
    en: {
      added: [
        "The Discord community in the app: Settings → Help & info → Community and the guides of the optional integrations open the optional EmberDeck server. A few days after the setup a small card offers it once; with the optional Discord connection EmberDeck checks only on your PC whether you are already in.",
        "Ten new widgets: Notes (several notes, tick boxes with “- [ ]”), Checklist (several lists, progress bar), Picture frame (a folder or single pictures as a slideshow), Drives (usage, type, read and write speed, health, warning threshold), Batteries (wireless mice, keyboards, headsets, controllers), Power plan, News (your own RSS and Atom feeds), Markets (crypto and, with a free key, shares; for watching only), GitHub and Steam friends.",
        "Analog clock with several dials and hands; every clock can show its own time zone with a place name.",
        "Music sleep timer in the media view and the Timer widget: fixed times, your own duration or “After this track”, “10 minutes longer” and a slow fade-out in the last minute.",
        "Switch Windows power plans in the Power plan widget and as a tile in the PC controls.",
        "Batteries of wireless devices via Bluetooth, controllers, Logitech receivers and the PC battery; devices that report nothing are shown as “not readable” instead of an estimate.",
        "Game library with GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games and the Windows games list next to Steam and Epic Games: search, filters, favourites, renaming, hiding and “Add a game yourself”.",
        "Optional online services under Settings → Integrations: GitHub, CoinGecko and Twelve Data, Steam Web API, Spotify and Discord text channels (read-only). Keys are kept in the Windows Credential Manager and can be removed at any time.",
        "Spotify library in the media view (queue, playlists, liked songs, recently played, search, device) and a heart for the playing track in the player and on the Media widget.",
        "Discord: read text channels and mentions (writing stays in Discord), and “Stream to the panel” puts a popped-out stream over the dashboard.",
        "Report bugs or request features right from Settings → Help & info.",
        "“Everyday” template, new hotkey actions (sleep timer, next power plan) and new system values in the widget builder.",
        "Markets, GitHub and news are set up right on the card; the market search shows results with their current price while you type.",
      ],
      changed: [
        "While resizing, the card already shows its final size and layout; a neighbour moves aside when there is room, otherwise the frame turns red with “No room”. Checked for all 34 widget types.",
        "Notes are written in a large editor instead of inside the card.",
        "The Media widget no longer shows the weather by itself while idle; a switch on the card turns it on.",
        "The Drives widget uses its space better, widget titles end with “…” instead of being cut off, and drives, batteries and power plans are only read while something shows them.",
      ],
      fixed: [
        "A card could end up in another size than shown after resizing or moving when Windows reported the resting mouse cursor elsewhere, for example while dragging with a finger on a touch panel.",
        "Moving a Discord stream window to a monitor did nothing visible; minimised or maximised windows are now restored first.",
        "Game titles on the covers of the Gaming view stay light in light themes, and the English AI widget says “Reset at”.",
      ],
    },
  }),
  release("0.22.1", [
    "Der OLED-Schutz bleibt vorne: Fenster, die später aufgehen, etwa eine Windows-Fehlermeldung, verdecken den schwarzen Bildschirm nicht mehr.",
  ], [
    "OLED protection stays in front: windows that open later, such as a Windows error message, no longer cover the black screen.",
  ], {
    de: {
      fixed: [
        "Ein Fenster, das bei aktivem OLED-Schutz aufging, etwa eine Windows-Fehlermeldung („git.exe – Application Error“) oder der Dialog eines anderen Programms, lag über dem schwarzen Bildschirm und blieb dort. Jetzt kommt der schwarze Bildschirm innerhalb einer halben Sekunde wieder nach vorne, ohne den Fokus zu nehmen.",
      ],
    },
    en: {
      fixed: [
        "A window that opened while OLED protection was on, such as a Windows error message (“git.exe - Application Error”) or another program's dialog, appeared above the black screen and stayed there. The black screen now moves back in front within half a second, without taking the focus.",
      ],
    },
  }),
  release("0.22.0", [
    "Neu unter Einstellungen → Sicherheit & Kompatibilität: EmberDeck zeigt, ob Windows einzelne Teile blockiert, etwa durch die Intelligente App-Steuerung, und ob das bestätigt oder nur vermutet ist.",
    "Mit einer Anleitung und einer Taste, die direkt die richtige Seite der Windows-Sicherheit öffnet. EmberDeck selbst ändert nie eine Windows-Sicherheitseinstellung.",
    "Das Setup erklärt eine eingeschaltete Intelligente App-Steuerung vor der Installation; installieren kannst du trotzdem.",
  ], [
    "New under Settings → Security & compatibility: EmberDeck shows whether Windows blocks any of its parts, for example through Smart App Control, and whether that is confirmed or only suspected.",
    "With a guide and a button that opens the right page in Windows Security. EmberDeck itself never changes a Windows security setting.",
    "The setup explains Smart App Control before installing if it is on; you can install anyway.",
  ], {
    de: {
      added: [
        "Einstellungen → Sicherheit & Kompatibilität zeigt, welche EmberDeck-Teile Windows wirklich blockiert (EmberDeck starten, CPU-Sensordienst, Deinstallation und nach einem echten Versuch Update-Installer, Bibliotheken oder Programme aus Kacheln) und ob das bestätigt oder nur vermutet ist. Dazu der Zustand von Intelligenter App-Steuerung und SmartScreen, die Code-Signatur, eine Anleitung, „Windows-Sicherheit öffnen“, „Erneut prüfen“ und ein Diagnosebericht.",
        "Ein nachweislich blockierter Teil bekommt einen Eintrag in der Mitteilungszentrale (Quelle „Windows“, ohne Pop-up), der von selbst verschwindet, wenn der Teil wieder geht. Ein blockierter Programmstart oder ein blockiertes Update bietet „Details“; „Hilfe & Info“ zeigt den Windows-Schutz bei den Verbindungen.",
        "Das Setup prüft die Intelligente App-Steuerung: Ist sie ein, zeigt „Installieren“ zuerst einen kurzen Hinweis, dazu eine eigene Anleitung; „Trotzdem installieren“ fragt einmal nach und installiert dann.",
        "Neue Anleitung „Windows-Sicherheit und EmberDeck“ (Deutsch und Englisch).",
      ],
      changed: [
        "Das Release kann alle Programmdateien, den Dienst, Installer, Deinstaller und Setup mit einem Code-Signing-Zertifikat signieren und prüft jede Signatur. Das bleibt aus, bis ein Zertifikat da ist.",
      ],
    },
    en: {
      added: [
        "Settings → Security & compatibility shows which EmberDeck parts Windows actually blocks (starting EmberDeck, the CPU sensor service, uninstalling, and after a real attempt the update installer, libraries or programs from tiles) and whether that is confirmed or only suspected. Also the state of Smart App Control and SmartScreen, the code signature, a guide, “Open Windows Security”, “Check again” and a diagnostic report.",
        "A part proven blocked gets one notice in the notification centre (source “Windows”, no pop-up) that disappears by itself when the part works again. A blocked program start or update offers “Details”; Help & info lists Windows protection among the connections.",
        "The setup checks Smart App Control: if it is on, Install first shows a short note with a separate guide; Install anyway asks once and then installs.",
        "New guide “Windows security and EmberDeck” (English and German).",
      ],
      changed: [
        "The release can sign every program file, the service, installer, uninstaller and setup with a code-signing certificate and checks each signature. It stays off until a certificate exists.",
      ],
    },
  }),
  release("0.21.1", [
    "Der OLED-Schutz funktioniert wieder, auch wenn die Intelligente App-Steuerung von Windows eingeschaltet ist: Der schwarze Bildschirm läuft jetzt in EmberDeck selbst statt in einem zweiten Programm.",
    "Blockiert Windows einen Programmstart (zum Beispiel über eine Starter-Kachel oder beim Update), sagt EmberDeck das jetzt verständlich statt mit der rohen Windows-Meldung.",
  ], [
    "OLED protection works again when Windows Smart App Control is on: the black screen now runs inside EmberDeck itself instead of in a second program.",
    "When Windows blocks a program from starting (for example from a shortcut tile or during an update), EmberDeck now says so in plain words instead of Windows' raw message.",
  ], {
    de: {
      changed: [
        "Blockiert Windows einen Programmstart (Intelligente App-Steuerung, App Control for Business oder AppLocker), erklären Dashboard, Update und Setup das in verständlichen Worten statt mit der rohen Windows-Meldung.",
      ],
      fixed: [
        "Der OLED-Schutz startet kein zweites EmberDeck mehr. Bei eingeschalteter Intelligenter App-Steuerung konnte Windows diesen zweiten Start verweigern („Eine Anwendungssteuerungsrichtlinie hat diese Datei blockiert“), und der Monitor blieb hell. Klicken, Esc, der Notfall-Hotkey und die Sicherheitsabschaltung nach fünf Sekunden funktionieren wie bisher.",
        "Der Hinweis auf dem schwarzen Bildschirm nennt jetzt den gewählten Notfall-Hotkey, und ein schon belegter Hotkey wird gemeldet, statt dass der Schutz still nicht startet.",
      ],
    },
    en: {
      changed: [
        "When Windows blocks a program from starting (Smart App Control, App Control for Business or AppLocker), the dashboard, the update and the setup now explain it in plain words instead of showing Windows' raw message.",
      ],
      fixed: [
        "OLED protection no longer starts a second copy of EmberDeck. With Smart App Control on, Windows could refuse that second start (“An Application Control policy has blocked this file”) and the monitor stayed lit. Click, Esc, the emergency hotkey and the five-second safety stop work as before.",
        "The hint on the black screen now names the emergency hotkey you chose, and a hotkey that is already taken is reported instead of the protection silently not starting.",
      ],
    },
  }),
  release("0.21.0", [
    "Sperren, Energiesparen, Neu starten und Herunterfahren fragen jetzt überall vorher nach, auch in der Menüleiste; ein versehentlicher Doppeltipp kann nichts mehr auslösen.",
    "EmberDeck läuft im Infobereich neben der Uhr statt in der Taskleiste. Ein Klick auf das Symbol zeigt oder versteckt das Deck.",
    "Der große Mixer zeigt nur die Apps, die du im Mixer-Widget ausgewählt hast; die Hardwarewerte sind in jeder Widgetgröße groß und werden nicht mehr abgeschnitten.",
  ], [
    "Lock, sleep, restart and shut down now ask first everywhere, also in the menu bar; an accidental double tap can no longer trigger anything.",
    "EmberDeck runs in the notification area next to the clock instead of the taskbar. Clicking its icon shows or hides the deck.",
    "The large mixer shows only the apps chosen in the mixer widget; the hardware values are large in every widget size and no longer cut off.",
  ], {
    de: {
      added: [
        "EmberDeck läuft im Infobereich neben der Uhr (eventuell unter „Ausgeblendete Symbole“) statt mit einer Schaltfläche in der Taskleiste. Ein Klick auf das Symbol zeigt oder versteckt das Deck, das Menü des Symbols bietet „EmberDeck anzeigen“ und „EmberDeck beenden“.",
        "Wer die Taskleisten-Schaltfläche behalten möchte: Einstellungen → Windows & Monitor → „Auch in der Taskleiste anzeigen“.",
        "EmberDeck erneut starten (Startmenü, Desktop) holt ein verstecktes Deck zurück, statt nichts zu tun.",
        "Im großen Mixer zeigt „Alle Apps zeigen“ bei Bedarf auch die ausgeblendeten Apps.",
      ],
      changed: [
        "Sperren, Energiesparen, Ruhezustand, Abmelden, Neu starten und Herunterfahren fragen immer vorher nach: in der Menüleiste, im Widget „PC-Aktionen“, in der PC-Steuerung und bei Bausteinen aus dem Widget-Baukasten. Nur „Bildschirme aus“ läuft sofort (jede Eingabe weckt sie).",
        "Die Bestätigung lässt sich erst nach einem kurzen Moment drücken, und „Abbrechen“ ist vorausgewählt. So kann ein doppelter Tipp auf die Schaltfläche nichts mehr auslösen. Der globale Hotkey zum Sperren bleibt sofort (wie Win+L).",
        "Hardware-Widget: Werte, Temperatur und Speicher richten sich nach dem Platz jeder einzelnen CPU-, GPU- und RAM-Karte und sind dadurch in jeder Widgetgröße groß. Die Temperatur darf in eine zweite Zeile umbrechen, statt abgeschnitten zu werden. Auch die Listenansicht mit eigenen Sensoren hat größere Werte.",
        "Neuigkeiten in Hilfe & Info sind ausführlicher: neben der Kurzfassung alle Änderungen, sortiert nach Neu, Geändert und Behoben.",
        "Die festen Ansichten (Gaming, Medien, Entwicklung, Discord Stream, Standby) nutzen die etwas größere Schrift aus 0.20 jetzt ebenfalls durchgehend.",
      ],
      fixed: [
        "Die Rückfrage vor Herunterfahren, Neustart und Co. ist gegen schnelle Doppeltipps abgesichert: Ein zweiter Tipp kann sie weder bestätigen noch unbemerkt wieder schließen.",
        "Das Mixer-Widget zeigte bei „+2“ im großen Mixer alle Apps, auch die im Widget abgewählten.",
        "Das Discord-Logo für Server ohne eigenes Logo saß in der Kanalliste nicht in der Mitte.",
      ],
    },
    en: {
      added: [
        "EmberDeck runs in the notification area next to the clock (perhaps under “Show hidden icons”) instead of with a taskbar button. Clicking the icon shows or hides the deck; its menu offers “Show EmberDeck” and “Quit EmberDeck”.",
        "To keep the taskbar button: Settings → Windows & monitor → “Also show in the taskbar”.",
        "Starting EmberDeck again (Start menu, desktop) brings a hidden deck back instead of doing nothing.",
        "In the large mixer, “Show all apps” shows the hidden apps as well when you need them.",
      ],
      changed: [
        "Lock, sleep, hibernate, sign out, restart and shut down always ask first: in the menu bar, in the PC actions widget, in the PC controls and in blocks from the widget builder. Only “Screens off” runs at once (any input wakes them).",
        "The confirm button only works after a short moment and Cancel is preselected, so a double tap on the button can no longer trigger anything. The global lock hotkey stays immediate (like Win+L).",
        "Hardware widget: values, temperature and memory follow the space of each CPU, GPU and RAM card, so they are large in every widget size. The temperature may wrap onto a second line instead of being cut off. The list layout with your own sensors has larger values too.",
        "What's new in Help & info is more detailed: besides the summary, every change, sorted into new, changed and fixed.",
        "The fixed views (Gaming, Media, Development, Discord Stream, Standby) now use the slightly larger text from 0.20 throughout as well.",
      ],
      fixed: [
        "The question before shutting down, restarting and the like is protected against quick double taps: a second tap can neither confirm it nor close it again unseen.",
        "With “+2” on the mixer widget, the large mixer showed every app, including those deselected in the widget.",
        "The Discord logo for servers without their own logo was off-centre in the channel list.",
      ],
    },
  }),
  release("0.20.0", [
    "Suche in den Einstellungen und in der Widget-Bibliothek, auch bei Tippfehlern; eigene Anleitungsseiten für Discord, Home Assistant und SteamGridDB.",
    "Theme-Editor für eigene Farben von Karten, Fenstern, Partikeln und Farbton; eigene Akzentfarben merken; PC-Steuerung mit frei wählbaren Kacheln; Power-Aktionen in der Leiste.",
    "Updates ohne Setup-Fenster, und EmberDeck startet danach wieder ohne Adminrechte (Discord verbindet sich wieder). Der automatische Ansichtswechsel ist jetzt standardmäßig aus.",
  ], [
    "Search in the settings and the widget library, also with typos; guide pages for Discord, Home Assistant and SteamGridDB.",
    "Theme editor for your own colours of cards, windows, particles and tint; keep your own accent colours; PC controls with your choice of tiles; PC actions in the menu bar.",
    "Updates without a setup window, and EmberDeck comes back without administrator rights (Discord connects again). The automatic view switch is now off by default.",
  ], {
    de: {
      added: [
        "Suche in den Einstellungen: findet jede Einstellung, auch mit Tippfehlern, ohne Umlaute und mit anderen Wörtern auf Deutsch und Englisch. Ein Treffer öffnet den Bereich und hebt die Einstellung hervor.",
        "Widget-Bibliothek alphabetisch und mit Suchfeld, das auch die Beschreibungen durchsucht.",
        "Eigene Anleitungsseiten für Discord, Home Assistant und SteamGridDB mit nummerierten Schritten, den Eingabefeldern direkt beim passenden Schritt und dem Live-Status.",
        "Theme-Editor (Einstellungen → Themes → Eigenes Theme): eigene Farben für Karten, Fenster und Menüleiste, Partikel und den Farbton der ganzen Oberfläche, über jedem Theme.",
        "„Farbe merken“ legt eine mit dem Farbrad gewählte Akzentfarbe zu den Farbpunkten.",
        "PC-Steuerung mit frei wählbaren Kacheln (Lautstärke, OLED-Schutz, Mikro stumm, Nicht stören, Sperren, Energiesparen, Neu starten, Herunterfahren); die Kacheln füllen die Karte.",
        "Sperren, Energiesparen, Neu starten und Herunterfahren lassen sich einzeln in die Menüleiste legen.",
        "Mixer-Widget zeigt standardmäßig nur, was man regelt (Ausgabe, Spiel, Sprachchat, Musik, Browser, was gerade spielt, Mikrofon); das Zahnrad blendet einzelne Apps ein oder aus, „+N“ öffnet den großen Mixer, das Mausrad ändert die Lautstärke.",
        "Update-Bildschirm in der App statt eines Setup-Fensters.",
        "Passende Symbole in Fenstern: die spielende App bei Medien, das Serverlogo bei Discord.",
      ],
      changed: [
        "Der automatische Ansichtswechsel ist standardmäßig aus und wird in der Einrichtung erklärt; für bestehende Profile wurde er einmalig ausgeschaltet.",
        "Etwas größere Schrift überall; Temperatur- und Speicherwerte im Hardware-Widget deutlich größer.",
        "„Anleitung und Einrichtung“ in Widgets ohne Verbindung ist eine große, hervorgehobene Schaltfläche.",
        "Der Musik-Visualizer nutzt die Farben des Albumcovers.",
        "Die Monitorhelligkeit folgt dem Regler live.",
        "Albumcover (vor allem Spotify) erscheinen etwa eine Sekunde nach dem Titelwechsel statt nach bis zu 15 Sekunden.",
        "Widget-Einstellungen: die eigenen Optionen des Widgets zuerst; Entfernen, Duplizieren und Übernehmen bleiben unten sichtbar.",
      ],
      fixed: [
        "Nach einem automatischen Update startete EmberDeck mit Adminrechten neu, und Discord verweigerte die Verbindung, bis EmberDeck von Hand neu gestartet wurde.",
        "Versehentlich eingeschalteter OLED-Schutz konnte einen Bildschirm ohne sichtbaren Rückweg schwarz lassen. Jetzt erklärt der schwarze Bildschirm den Ausweg, das Deck zeigt „OLED-Schutz beenden“, und Entfernen des Widgets beendet ihn.",
        "Ein Widget an eine Stelle ohne Platz zu ziehen meldete nur einen Fehler; jetzt springt das Layout zurück, das Widget wird rot markiert und eine Meldung sagt warum.",
        "Das Mixer-Widget zeigte am Rand einen halb abgeschnittenen Regler.",
        "In kleinen Discord-Widgets fehlte der Weg zur Einrichtung.",
        "Die Akzentfarbpunkte waren in den Einstellungen oval.",
      ],
    },
    en: {
      added: [
        "Search in the settings: finds every setting, also with typos, without umlauts and with other words in German and English. A hit opens its section and highlights the setting.",
        "Widget library in alphabetical order with a search field that also searches the descriptions.",
        "Guide pages for Discord, Home Assistant and SteamGridDB with numbered steps, the fields right at the step where they are needed and the live status.",
        "Theme editor (Settings → Themes → Own theme): your own colours for cards, windows and the menu bar, the particles and the tint of the whole interface, on top of any theme.",
        "“Keep this colour” adds an accent colour picked with the colour wheel to the colour dots.",
        "PC controls with your choice of tiles (volume, OLED protection, mute mic, do not disturb, lock, sleep, restart, shut down); the tiles fill the card.",
        "Lock, sleep, restart and shut down can be added to the menu bar one by one.",
        "The mixer widget shows only what you adjust by default (output, game, voice chat, music, browsers, whatever is playing, microphone); the gear shows or hides single apps, “+N” opens the large mixer, the mouse wheel changes the volume.",
        "Update screen in the app instead of a setup window.",
        "Fitting symbols in windows: the playing app for media, the server logo for Discord.",
      ],
      changed: [
        "The automatic view switch is off by default and explained in the setup; it was switched off once for existing profiles.",
        "Slightly larger text everywhere; the temperature and memory values in the hardware widget are much larger.",
        "“Guide and setup” in widgets without their connection is a large, highlighted button.",
        "The music visualizer uses the colours of the album cover.",
        "Monitor brightness follows the slider live.",
        "Album covers (Spotify in particular) appear about a second after a track change instead of after up to 15 seconds.",
        "Widget settings: the widget's own options first; Remove, Duplicate and Apply stay visible at the bottom.",
      ],
      fixed: [
        "After an automatic update EmberDeck restarted with administrator rights, and Discord refused the connection until EmberDeck was restarted by hand.",
        "OLED protection switched on by accident could leave a screen black with no visible way back. Now the black screen explains the way out, the deck shows “End OLED protection”, and removing the widget ends it.",
        "Dragging a widget to a place without room only reported an error; now the layout goes back, the widget is marked red and a message says why.",
        "The mixer widget showed a strip cut in half at its edge.",
        "In small Discord widgets the way to the setup was missing.",
        "Accent colour dots were oval in the settings.",
      ],
    },
  }),
  release("0.19.0", [
    "Hochformat: Auf hohen Bildschirmen bekommen die Start-Seiten eine eigene Anordnung, die du unabhängig vom Querformat anpassen kannst. Die Ausrichtung wählst du in der Einrichtung oder unter Einstellungen → Seiten & Profile.",
    "CPU-Temperatur jetzt auch bei AMD Ryzen, und neben einer integrierten Grafik zeigt EmberDeck die richtige Grafikkarte.",
    "Das Setup lässt sich während der Installation abbrechen; der Ping zur Netzwerkmessung läuft nur noch, solange er angezeigt wird.",
  ], [
    "Portrait: on tall screens the Home pages get their own arrangement, which you can adjust independently of landscape. Choose the orientation in the setup or under Settings → Pages & profiles.",
    "CPU temperature now also on AMD Ryzen, and next to integrated graphics EmberDeck shows the right graphics card.",
    "The setup can be cancelled while it installs; the network ping only runs while it is on screen.",
  ]),
  release("0.18.0", [
    "Neue Schritt-für-Schritt-Anleitungen für Home Assistant und Discord, ganz freiwillig zum Aufklappen: in der Einrichtung, unter Einstellungen → Home Assistant und Einstellungen → Integrationen.",
    "Widgets ohne Verbindung (Home-Schalter, Kalender, Discord) führen mit einem Tipp direkt zur passenden Einstellung samt Anleitung.",
    "In der Einrichtung lässt sich die eigene Discord-Anwendung jetzt gleich auf der Discord-Karte eintragen.",
  ], [
    "New step-by-step guides for Home Assistant and Discord, entirely optional to unfold: in the setup, under Settings → Home Assistant and Settings → Integrations.",
    "Widgets without their connection (Home switches, Calendar, Discord) take you straight to the matching setting and its guide with one tap.",
    "In the setup, you can now enter your own Discord application right on the Discord card.",
  ]),
  release("0.17.0", [
    "EmberDeck spricht jetzt auch Englisch: Die Sprache wählst du in der Einrichtung oder unter Einstellungen → Darstellung.",
    "Updates kommen automatisch über GitHub: nach einem kurzen Countdown, nur mit gültiger Signatur; umschaltbar unter Hilfe & Info.",
    "Erste öffentliche Vorschau: Anleitungen, Bilder und Downloads gibt es jetzt auf GitHub, dort kannst du auch Fehler und Ideen melden.",
    "Die kleine Musik-Insel oben verdeckt auf den Seiten Development und Discord Stream keine Kartentitel mehr.",
  ], [
    "EmberDeck now speaks English: choose the language in the setup or under Settings → Appearance.",
    "Updates arrive automatically through GitHub: after a short countdown, only with a valid signature; switchable in Help & info.",
    "First public preview: guides, pictures and downloads are now on GitHub, where you can also report bugs and ideas.",
    "The small music island at the top no longer covers card titles on the Development and Discord Stream pages.",
  ]),
  release("0.16.1", [
    "Setup installiert auf Wunsch den Treiber für die CPU-Temperatur (PawnIO) gleich mit, geprüft von der offiziellen Quelle.",
    "Einrichtung und Hilfe & Info sagen klar, warum die CPU-Temperatur fehlt und wie sie kommt.",
  ], [
    "Setup can install the CPU temperature driver (PawnIO) along the way, verified from the official source.",
    "Setup and Help & info say clearly why the CPU temperature is missing and how to get it.",
  ]),
  release("0.16.0", [
    "FPS ohne Windows-Einstellungen: Bei der Installation für alle Benutzer misst der EmberDeck-Dienst sie direkt, ohne Neuanmeldung.",
    "Hilfe & Info und die Einrichtung zeigen, ob FPS bereit sind, und helfen beim Freischalten.",
  ], [
    "FPS without Windows settings: with the installation for all users, the EmberDeck service measures them directly, without signing in again.",
    "Help & info and the setup show whether FPS are ready and help to enable them.",
  ]),
  release("0.15.1", [
    "Spiele werden jetzt zuverlässig erkannt, auch mit Anti-Cheat oder über einen anderen Launcher gestartet, und bleiben erkannt, solange sie laufen.",
    "FPS für jedes erkannte Spiel; dazu Spiele von Ubisoft, Battle.net, EA, Xbox und unbekannte Vollbildspiele.",
  ], [
    "Games are now detected reliably, also with anti-cheat or started from another launcher, and stay detected while they run.",
    "FPS for every detected game; plus games from Ubisoft, Battle.net, EA, Xbox and unknown fullscreen games.",
  ]),
  release("0.15.0", [
    "Sicherheit: importierte Shortcuts und Widget-Aktionen fragen vor dem Ausführen nach; Netzwerkpfade werden nicht mehr geöffnet, ohne dass du sie siehst.",
    "Home Assistant: Token jederzeit löschen, Hinweis bei unverschlüsselten http-Adressen.",
    "Claude-Aufgaben im Hintergrund laden keine Hooks oder Server aus fremden Projektordnern mehr.",
    "Setup prüft seine Installationsdateien vor dem Start; „für alle Benutzer“ nur noch unter „Programme“.",
  ], [
    "Security: imported shortcuts and widget actions ask before they run; network paths are no longer opened without you seeing them.",
    "Home Assistant: delete the token at any time, warning for unencrypted http addresses.",
    "Claude tasks in the background no longer load hooks or servers from other project folders.",
    "Setup checks its installation files before it starts; “for all users” only under “Program Files”.",
  ]),
  release("0.14.0", [
    "Ersteinrichtung: Bildschirm, Interessen, Dashboard, Design und Verbindungen in wenigen Schritten, mit Live-Vorschau.",
    "Zehn Dashboard-Vorlagen von Gaming bis Smart Home; fehlt eine Verbindung, springt ein passendes Widget ein.",
    "Kurze Tour über die echte Oberfläche, jederzeit pausier- und wiederholbar.",
    "Hilfe & Info: Verbindungen prüfen, Diagnosebericht speichern, Design oder Dashboard zurücksetzen (mit Sicherung).",
    "Neuer Installer: auch ohne Adminrechte für dich allein, Ordner wählbar, startet direkt in die Einrichtung.",
  ], [
    "First-run setup: display, interests, dashboard, design and connections in a few steps, with a live preview.",
    "Ten dashboard templates from gaming to smart home; if a connection is missing, a suitable widget steps in.",
    "Short tour over the real interface, can be paused and repeated at any time.",
    "Help & info: check connections, save a diagnostic report, reset the design or dashboard (with a backup).",
    "New installer: also without admin rights just for you, folder of your choice, starts straight into the setup.",
  ]),
  release("0.13.0", [
    "Hintergründe bewegen sich wieder flüssig, Fenster blenden weich ein.",
    "Seiten zum Wischen mit kleinen Punkten; volle Seite legt automatisch eine neue an.",
    "Buntes Live-Spektrum in der Medienansicht, größere Audio-Insel.",
  ], [
    "Backgrounds move smoothly again, windows fade in softly.",
    "Swipeable pages with small dots; a full page automatically creates a new one.",
    "Colourful live spectrum in the media view, larger audio island.",
  ]),
];
export const releaseFor = (version: string) => releases.find((r) => r.version === version);
/** What the "Neu in EmberDeck" card tells of an update from `seen`: the version's own notes, or, for whoever skipped the
 * feature release this one only fixes (0.34 to 0.35.1), the notes of that release: what is new to them, not what was wrong
 * in a version they never had. */
export function cardRelease(seen: string | undefined, version: string): Release | undefined {
  const feature = `${version.split(".").slice(0, 2).join(".")}.0`;
  return (seen && compareVersions(seen, feature) >= 0 ? undefined : releaseFor(feature)) ?? releaseFor(version);
}

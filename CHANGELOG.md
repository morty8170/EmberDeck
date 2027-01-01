# Changelog

All notable changes to EmberDeck are listed here. The format follows [Keep a
Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/). Until
1.0.0, a minor version (0.x.0) may change behaviour; a patch version (0.x.y) only fixes things.

## [Unreleased]

## [0.37.0] - 2027-01-01

The views **Gaming**, **Media**, **Development**, **Discord** and **Standby** are new, on the PC, phones and tablets. Every
volume is one large fader. Codex and Claude Code (both optional) connect with a button, and the **AI Center** shows whole
conversations. An earlier test version was used on a real touch panel: the Gaming and Media views, a Discord call, Standby with Home
Assistant and the audio mixer. What was rebuilt after that was tried with demo data and automatic tests only, and no real phone or
tablet has shown this version yet ([known limits](BUGS.md)).

### Added

- **AI agents** (optional: Codex, Claude Code)
  - **Connect them with a button:** **Settings → AI agents** (**KI-Agenten**) says for each one what is missing and does the next step:
    install, sign in or try again. No terminal needed.
    [Connecting Codex or Claude Code](docs/integrations.md#connecting-codex-or-claude-code).
  - You sign in at OpenAI or Anthropic; EmberDeck never sees your password. Codex works with every ChatGPT plan, also the free one;
    Claude Code needs a paid Claude plan or a Console account.
  - **Read whole conversations** in the **AI Center** (**KI-Center**), with formatted answers and code to copy, and go on writing there.
    Answers stay text: no pictures, no HTML, and a link shows its real address.
  - **Start a task without typing:** your latest project folders, three ready-made sentences and the Windows touch keyboard.
  - **Thoroughness** (**Gründlichkeit**) sets how much an agent thinks, in the steps it offers.
  - **Take finished tasks off the list,** with **Undo** (**Rückgängig**).
  - **25 min focus** (**25 Min. Fokus**) on the Development view: a timer that keeps EmberDeck's notifications silent until it ends.
- **Media**
  - **Switch players from your phone or tablet:** **⋯** on the media card shows every player that is open on the PC, for example
    a video in the browser and Spotify, with volume, output device and sleep timer.
  - **Music apps on the PC's media card:** while nothing plays, it goes on with the last track and opens your music apps. During
    music, **⋯** opens the other ones, on phones and tablets too.
  - **Choose which music apps you see:** in the options of every media card under **Music apps** (**Musik-Apps**), on the Media view
    with the pencil beside them.
  - **5 seconds back and forward:** always behind **⋯** when the player allows skipping. **Buttons for 5 seconds back and forward**
    (**Tasten für 5 Sekunden zurück und vor**, off by default) puts them on the card. Quick taps add up.
  - **A sharper cover** on the Media view while Spotify is connected (optional).
- **Covers of your games:** Epic games get their official cover from Epic's picture servers, GOG games the one GOG Galaxy keeps on this
  PC. SteamGridDB (optional) also finds games that stand there without their subtitle. [Privacy](docs/PRIVACY.md).
- **Discord** (optional)
  - **Who is in the other voice channels** stands below each channel, with their pictures, as far as Discord says so.
- **Gaming**
  - **The frame rate of the last hour** in the hardware details of the graphics card.
  - **Last 30 s** (**Letzte 30 s**) and **Screenshot** stand on the Gaming view of a phone or tablet with the right **PC controls**
    (**PC-Steuerung**), without a **Capture** card. The file stays on the PC.
- **Glass strength** (**Glasstärke**) under **Settings → Themes**, with the **Glass** design: **Clear** (**Klar**), **Normal**, **Frosted**
  (**Milchig**) or **Dense** (**Dicht**). It sets how much of the background shows through, on the PC, phones and tablets.

### Changed

- **The views**, each with an arrangement of its own for portrait and landscape
  - **Gaming:** the frame rate large on the game's picture with its 1 % low, the last ten minutes as a line with the lowest point
    marked. Below it graphics card, processor and RAM, large, and beside them large keys: microphone, last 30 seconds, sound, leave. The
    people of your Discord call stand on the line (optional). [Details](docs/user-guide.md#the-gaming-view).
  - **Media:** the cover is a record with the music around it. Tap it to play or pause, pull the ring to another place in the track. The
    fader below the buttons sets the volume of the program that plays, like its column in the mixer; the output's own volume is behind
    the output device beside it. The cover also lies large and soft behind the view (**Settings → Backgrounds → Album cover as
    background**, **Albumcover als Hintergrund**). [Details](docs/user-guide.md#the-media-view).
  - **Music keeps its place:** while a music app plays (Spotify, Apple Music, iTunes, Amazon Music, TIDAL, Deezer and others), a stream
    or a video in the browser no longer takes over the media card. Pause the music and the video shows; play it again and the music is
    back. You can still pick any open player yourself.
  - **Development:** what your agents do right now, large, and below it the last hour: when each one worked or waited, your GitHub
    builds and the load of the PC. An agent you do not use is only a small hint you can hide for good.
    [Details](docs/user-guide.md#development-view).
  - **Discord** (optional) is arranged like Discord itself: the channels with the people in them, the call with large round faces, and
    on the PC the chat. Tap a face to mute that person for you, tap again to hear them. Without the chat, the mixer, your music and two
    quick keys stand there. [Details](docs/integrations.md#discord).
  - **Standby:** one thing at a time, very large on black: mostly the clock, else a timer about to end, an appointment from
    15 minutes before, or that Claude or Codex waits for you. [Details](docs/user-guide.md#one-thing-at-a-time).
  - **High temperatures** turn red, from 88 °C for the processor and from 90 °C for the graphics card, on the Gaming view and in the
    hardware details.
  - **Games to start** show only their covers, whole and larger, on the Gaming view and on every **Games** (**Spiele**) card. The last
    tile opens all games with their names.
  - **Phones and tablets** show the same five views as the PC. On their Gaming view the cards for the network and the microphone are
    gone; the ping can be one of the small values.
- **Media cards,** on the PC, phones and tablets: the cover is round, and the music moves around it as bars, a line, blocks or a wave.
  - You choose the look under **Visualizer** in the card's settings. It is on now, as a wave, also on cards that had none; **Off**
    (**Aus**) takes it away. On the Media view, too, the wave is there until you choose another look.
  - The timeline runs smoothly instead of jumping every second, here and on the Media view.
- **One look everywhere:** windows, sheets, settings and messages have the same form on the PC, phones and tablets, in portrait and
  landscape.
  - With large text, names and headings stay whole.
  - The 12-hour or 24-hour choice applies to the times throughout the interface.
  - There is one slim scroll bar everywhere instead of the grey one of Windows.
  - A card a device may not use always shows a lock.
  - One word for one thing. New names: the view **Discord** was **Discord Stream**, **Home** (**Start**) was called **Übersicht** in some
    places in German, and the German button for a request is **Erlauben** everywhere.
- **One fader for every volume,** on the PC, phones and tablets. [Setting a volume](docs/user-guide.md#setting-a-volume)
  - The whole column or card is the fader: drag anywhere on it, tap it to mute.
  - The number shows only while you set it, in a bubble above your finger.
  - **Audio mixer:** the apps stand side by side without gaps, a new one comes after the last, the microphone is always at the far right.
    Long names stand on two lines instead of ending in the middle.
  - **Volume tile:** a tap mutes. Its button, or holding it, opens the mixer. − and + are gone; on a phone or tablet they come back with
    **Buttons** (**Knöpfe**) under **Controls** (**Bedienung**).
- **AI agents** (optional)
  - The **AI Center** is one window for both agents: all tasks in a list with a search, the conversation beside it.
  - Cards, usage limits, approvals and questions have one look everywhere, and limits are always bars.
  - Plainer names for the Claude options: **Show conversations here** (**Gespräche hier zeigen**), **Notify me about every answer**
    (**Bei jeder Antwort melden**), **Answer approvals here** (**Freigaben hier beantworten**), **Refresh the limits automatically**
    (**Limits von selbst aktualisieren**). The search still finds the old ones.
  - **The card of an agent at rest** says what EmberDeck does not see: Codex in its own app or in a terminal, and Claude there while
    **Show conversations here** is off. Claude's card leads to that switch.
  - A task you continue keeps its title.
  - When an approval waits, **AI Center** in the menu bar turns into **Approval waiting** (**Freigabe wartet**), and a tap opens it. In a
    menu bar without it, **Notifications** (**Meldungen**) does the same.
    Nothing moves and no card is covered. **View in the AI Center** (**Im KI-Center ansehen**) leads from the approval to its
    conversation; the approval goes on waiting.
- **Standby**
  - A tap leads back to the view you came from, with every template.
  - From 10 pm to 7 am everything is in dark, warm colours.
  - An approval no longer opens over it. Standby says who waits and opens the request at a tap.
  - Messages no longer cover the clock, with every template, on the PC, phones and tablets. A new one stands highlighted in the line at
    the bottom, an urgent Home Assistant alert until you have read it. A timer's alarm is ended in the same line.
- **Discord** (optional)
  - The large microphone key says whether the others really hear you, also when Windows or the server mutes you, and one tap undoes
    what can be undone.
  - During a call you see the server's name and logo everywhere. The faces are sharper, and a new picture shows during the call, too.
  - The star adds and removes favourites; a long press is no longer needed.
- **Phones and tablets**
  - **Confirmation after a tap** (**Bestätigung nach dem Tippen**) replaces the switch for "Starting …". It covers every message that only
    says a tap worked; errors and missing rights always show. Your choice is kept.
    [Confirmation after a tap](docs/phone-and-tablet.md#confirmation-after-a-tap).
  - **Unencrypted (home network)** (**Unverschlüsselt (Heimnetz)**) moved from above the cards into the menu at the bottom left, under
    **Connection** (**Verbindung**). The small dot stays.
  - **EmberDeck app for Android:** the screen stays on while the PC is connected and may turn off about three minutes after the PC is
    gone, also on the pairing page. Nothing to set. An Android browser on the USB cable follows the same rule.
  - **iPhone and iPad:** the help explains how the device can still lock once the PC is off, although Auto-Lock is set to Never.
  - **On an iPhone** (Home Screen app, held upright) the row with the menu sits lower, and the dot stands at the menu button.
  - **First to the Home Screen** (**Erst zum Home-Bildschirm**) names the button **View More** (**Mehr anzeigen**) of iOS 27.
- **Installer**
  - It ends with one page and three boxes: **Start and set up now** (**Jetzt starten und einrichten**), **Start with Windows** (**Mit
    Windows starten**) and **Send anonymous usage numbers** (**Anonyme Nutzungszahlen senden**). All three are ticked in advance; take out
    what you do not want. Nothing happens before **Done** (**Fertig**). [Installation](docs/getting-started.md#2-install).
  - This is about new installations: an update changes neither the start with Windows nor the usage numbers. The numbers are a random ID
    and the version; the switch is under **Settings → Help & info**. [Privacy](docs/PRIVACY.md#anonymous-usage-numbers).
- **Importing a profile** no longer changes what you allowed or dismissed on this PC: Discord text channels, refreshing the Claude limits,
  how updates are installed, tours and hints.

### Removed

- **Discord** (optional): the volume of single people in the Discord window. You mute somebody for yourself or you do not. What you set
  in Discord stays there.

### Fixed

- **Sound**
  - The microphone in the audio mixer now mutes the one Windows uses for calls as well. It could say **Muted** (**Stumm**) while a call
    still heard you.
  - Apps from the Microsoft Store have their name and picture in the mixer and the window list, and the Windows media player its picture
    on the media card. WhatsApp was called "WhatsApp.Root".
  - The place in a track could be wrong after switching to another player.
  - With a player turned down low, the visualizer was almost flat.
- **Less movement**
  - With **Reduce motion** on, the visualizer kept its costly animation beside a game, and the HDR switch and the progress of a file from
    your phone still glided.
  - While a game runs, small parts of the cards no longer move.
- **Tap feedback**
  - It shows in the settings, in other windows and while you customise the layout again. Since 0.35.0 it was there on the dashboard only.
  - With animation effects off in Windows it lights up briefly without movement, and the settings say why. It used to stay away without
    a word.
- **AI agents** (optional)
  - EmberDeck says why an agent is not connected: not installed, not signed in or not started.
  - Codex installed with a current npm version was not found, nor was a program installed while EmberDeck runs.
  - Umlauts and other special letters in Codex's titles and answers were garbled ("Ã¼" instead of "ü").
  - A very long Codex conversation could end the connection to Codex.
  - The model you chose was ignored when a task started in the Claude terminal.
  - A watched Claude session that summed up its conversation in the middle of a task was shown as idle.
  - A Claude session counted as finished while its agents still worked in the background, and the report of such an agent could become
    its title.
  - EmberDeck could end Codex's background program while an agent of a task still worked.
  - On small screens an approval opened scrolled past what it asks for.
- **Discord** (optional)
  - "Discord reports no servers" also came when Discord had not answered. EmberDeck now says so and offers **Try again** (**Erneut
    versuchen**).
  - A 13th favourite was reported as saved but not kept.
  - After a reconnect Discord could count as not reachable for half a minute although it had just answered.
- **Games**
  - A game without a cover showed a tiny, blurred icon.
  - A game that two libraries know could stand in the list twice, and an installed Unreal Engine was listed as a game.
- **Home switches** (optional: Home Assistant): the list of all switches cut the names, so lamps with similar names looked the same.
- **Timer:** paused in its first second it looked as if it had never started, and **Do not disturb** could stay off when you started it
  again right away.
- **Phones and tablets**
  - Turning the device, or a panel, closed an open sheet, lost text you were typing and let a pulled slider jump back.
  - A device whose clock differs from the PC's showed wrong times: the place in a track, sleep timer, appointments, news, notifications,
    usage limits and weather.
  - **EmberDeck on an iPhone, opened from the Home Screen:** the cards slid under the clock and left a gap at the bottom until the
    keyboard had been open once. Checked on iOS 27 in a virtual iPhone.
  - Headings on an iPhone reached into the strip that iOS blurs below its status bar.
  - Sending a file: the progress bar jumped instead of moving smoothly.

### Security

- **Approvals:** when a phone, tablet or panel is turned while a request is open, **Allow** (**Erlauben**)
  waits a moment again. The first tap after turning could allow a request that had just moved under your finger.
- **Approvals:** hidden characters in a command are recognised completely. Some rare ones were not marked before.
- **Claude Code:** a follow-up sent in the very moment a task ended could run without EmberDeck's approval question; Claude then went by
  the rules in your own Claude settings.
- **Discord** (optional): EmberDeck's requests to Discord (sign-in and pictures) no longer follow a redirect to another address.

## [0.36.1] - 2026-12-30

### Added

- **Switch off "Starting …" on a phone or tablet.** Its menu at the bottom left has the new switch **Message when something
  starts** (**Meldung beim Starten**), for that device only. Errors are still shown. The switch is there on devices that may
  start programs and shortcuts; the message is on until you switch it off.
  [Starting programs from the phone](docs/phone-and-tablet.md#starting-programs-from-the-phone).

### Changed

- **A shortcut or a button of your own widget that takes a screenshot or saves a clip** now says on the phone or tablet that the
  file is **saved on the PC** (**am PC gespeichert**), once it is. Until now a shortcut only said "Starting …", although
  everything was done, and nothing told you that the picture stays on the PC.

### Fixed

- **The volume from a phone or tablet:** since 0.36.0 every volume slider there jumped back with **Invalid request: volume**
  (**Ungültige Anfrage: volume**).
- **Audio profiles with saved volumes** stopped with the same message since 0.36.0, on the PC as well.
- **Shortcut buttons for the volume** (a fixed value, louder, quieter, mute) failed since they came with 0.36.0.
- **The sleep timer as a button of your own widget** did not start from a phone or tablet.

## [0.36.0] - 2026-12-29

### Added

- **Your Android phone's notifications on the deck.** The new card **From your phone** (**Vom Handy**) shows what arrives on
  the phone, and a new notification also appears as a quiet message of EmberDeck, not while **Do not disturb** (**Nicht
  stören**) is on or a game runs. You choose the apps in the EmberDeck app; one-time codes as far as the app recognises them,
  your work profile and hidden notifications stay on the phone. Everything is encrypted on the way and kept in memory only,
  and while Windows is locked the card shows only app names and numbers. Off until you allow it on the PC, in the app and in
  Android; the app's page is in the menu at the bottom left, **Show notifications on the PC** (**Mitteilungen am PC
  zeigen**). It needs app 1.2: plug the phone in once by USB cable, and the app gets its update.
  [Notifications of the phone on the PC](docs/phone-and-tablet.md#notifications-of-the-phone-on-the-pc).
- **Send photos and files from a phone or tablet to the PC.** Open the menu at the bottom left and tap **Send to the PC** (**An
  den PC senden**); in the EmberDeck app for Android, **Share → To the PC** (**Teilen → An den PC**) works from any app, too.
  No cable, no cloud, no account. If the phone sleeps or the Wi-Fi drops, it goes on by itself; if the page was loaded anew,
  choose the files again, and what is on the PC already is left out. Everything goes into a folder
  of its own (`Downloads\EmberDeck` unless you choose another one under **Settings → Phone & tablet → Folder for received
  files**, **Einstellungen → Handy & Tablet → Ordner für Empfangenes**), marked as coming from outside, up to 4 GB for each file.
  EmberDeck never opens a file and never overwrites one. The card **From your phone** (**Vom Handy**) shows the newest photos,
  and a tap opens the folder. Over Wi-Fi the files are not encrypted; an iPhone or iPad can send them at home only.
  [Sending photos and files to the PC](docs/phone-and-tablet.md#sending-photos-and-files-to-the-pc).
- **Screenshots with one tap.** The new **Capture** widget (**Aufnahme**) takes a picture of a whole screen. Every screen you
  choose becomes a key of its own. The picture is saved as a PNG file and copied, so you can paste it right away; the last 24
  captures can be copied, opened, shown in their folder or deleted on the deck. A keyboard shortcut, the long press of a card
  and the buttons of your own widgets can take one as well. Folder, copying and keyboard shortcut are under **Settings →
  Capture** (**Einstellungen → Aufnahme**) and belong to this PC, never to a profile or an export. EmberDeck uploads nothing.
  [Screenshots](docs/user-guide.md#screenshots).
- **Save what just happened as a clip.** On request the **Capture** widget (**Aufnahme**) keeps the last seconds of a screen
  ready, from 5 seconds to 5 minutes as you like, with the PC's sound, and one tap saves them as a video file (MP4). It is
  off until you switch it on, **Only in games** (**Nur in Spielen**) or **Always** (**Immer**). Until you tap, everything stays
  in memory; locking Windows or sleep throws it away, and EmberDeck uploads nothing. A clip shows the whole screen, private
  windows and messages too, also when you leave the game for a moment; the PC's sound includes voices from calls, so let the
  others know. The microphone is not recorded. A sign in the menu bar shows on every page when seconds are being kept, and a tap on it leads to
  the switch. Clips need Windows 11 and a graphics card that can encode H.264.
  [The last seconds as a clip](docs/user-guide.md#the-last-seconds-as-a-clip).
- **A screenshot of an area or a window.** The key **Area** (**Bereich**) freezes the PC's screens: drag for an area, click for
  a window, Escape cancels. In a game it takes the whole screen instead, so the game stays in front.
- **Take a screenshot or save a clip from a phone or tablet** with the right **PC controls** (**PC-Steuerung**), also from a
  device that had this right before the update. The files stay on the PC: the device sees no picture, no name and no folder.
  The first yes to clips is given at the PC; **Ask on the PC** (**Am PC fragen**) on the device brings up the question there.
  After that, hold the clip key on the device to switch clips off, and tap it to switch them on again. Which
  keys a device shows you choose on the PC under **Phone & tablet** (**Handy & Tablet**): tap the card, then **Set up**
  (**Einstellen**).
- **Shortcuts can do almost everything EmberDeck can.** Start an installed app or a game, open a web page, a folder, a file or a
  Windows setting, bring a window to the front, press keys or type a text, take a screenshot, control music, volume,
  microphone and audio device, HDR, brightness, OLED protection, do not disturb and power plan, lock or shut down the PC,
  change the view or the theme, start a timer or a speed test. With Discord, Home Assistant, Claude Code or Codex set up (all
  optional), their actions are there as well.
- **Other buttons while a certain program is in front** (optional, off by default). While you edit the card, switch on
  **Shortcuts of their own for programs** (**Eigene Shortcuts je Programm**) under **Set up the whole card** (**Ganze Karte
  einstellen**) and choose the programs. It works on the PC; phones and tablets show the card's normal buttons.
- **HDR with one tap.** The new **HDR** widget has a switch for every screen that supports it. A phone or tablet
  with the right **PC controls** (**PC-Steuerung**) can use it as well, also one that had this right before the update.
  A screen without HDR, one with a mirrored picture or one whose HDR Windows holds back says so. The screen can go dark for a
  moment while Windows switches.
  [Pages and widgets](docs/user-guide.md#pages-and-widgets).
- **Buttons of your own widgets can do everything a shortcut can,** also several things in a row, on a tap or a long press. A
  button that starts a program shows its icon, on a phone or tablet as well.
  [Your own widgets](docs/user-guide.md#your-own-widgets).
- **Eight ready-made widgets to start from** when you build your own, a search that understands everyday words, and symbols
  for your buttons. States such as do not disturb can stand there in words instead of 1 and 0.
  [Your own widgets](docs/user-guide.md#your-own-widgets).
- **Pair an iPhone or iPad with a photo of the QR code.** The page shows step by step how EmberDeck gets onto the Home Screen,
  with the names of the buttons in your browser. In EmberDeck there, tap **Photograph the QR code** (**QR-Code
  fotografieren**) and take a picture of the QR code on the PC; a frame there and a small picture on the device show what
  belongs on it. Typing the short code still works. The photo is read on the device and not sent anywhere. Tried on
  one iPhone so far, not yet on an iPad.
  [On an iPhone or iPad](docs/phone-and-tablet.md#on-an-iphone-or-ipad).
- **How full your graphics card's memory (VRAM) is** stands in the GPU part of the **Hardware** card, as "VRAM 5.0 / 12 GB" or,
  with less room, as "VRAM 42%", on the PC, phone and tablet. Cards you already have show it too, with nothing to switch on,
  unless you chose their sensors yourself: there, and in your own widgets, you can pick it.
- **Favourites for the Steam friends of a phone or tablet** (optional): **Choose favourites** (**Favoriten wählen**) in the
  settings of the card under **Phone & tablet** (**Handy & Tablet**).

### Changed

- **You set up shortcuts right on the dashboard,** the same way as your own widgets: hold the **Shortcuts** card, tap **Edit
  shortcuts** (**Shortcuts bearbeiten**) and choose from the shelf at the left, and the button is on your card. Name and
  symbol come by themselves and can be changed. You press a key combination instead of typing its name, several steps in a
  row are cards you sort, with a pause between them if you like, and **Try it out** (**Ausprobieren**) shows which step does
  not work. Every card has its own choice of buttons, and a new one appears only on the card you add it to. This replaces the
  old list with its action chains in code; your shortcuts and groups stay.
  [Shortcuts](docs/user-guide.md#shortcuts-pc-actions-and-hotkeys).
- **You build your own widgets right on the dashboard.** Hold a custom widget and tap **Edit widget** (**Widget
  bearbeiten**): everything it can show stands on a shelf at the left, your real widget at the right. Tap to add, tap a part
  to change it, drag to sort. Every change is saved at once, and undo goes back step by step. It works for the widgets of a
  phone or tablet in **Phone & tablet** (**Handy & Tablet**) too. This replaces the widget builder; your widgets and
  templates stay.
- **A new Shortcuts card and a new custom widget start empty and show how to fill them.** The editor opens at once, with three
  small pictures of how it goes. Left empty, the card on the dashboard keeps one large button, **Add a button** (**Knopf
  hinzufügen**) or **Add a value** (**Wert hinzufügen**). Ready-made widgets and the buttons you already have are one tap away.
  Cards you already have stay as they are.
- **The categories of the widget library are always in sight,** no longer behind a button.
- **Your own widgets look calmer on the PC, also those you already have.** Values stand in the middle of the card without
  boxes, numbers have the colour of the text, the unit stands below and a ring has its name under it. Colours you chose
  yourself stay.
- **What you build yourself starts at once.** Shortcuts with several steps, scripts, key combinations and programs with
  arguments no longer ask, and neither do new buttons of your own widgets. To see before every start what is about to happen,
  switch on **Ask every time** (**Jedes Mal fragen**) for that shortcut or button. Buttons and long presses that lock the PC,
  sleep, hibernate, sign out, restart or shut down and are there already go on asking, until you tick **Don't ask again**
  (**Nicht mehr fragen**). The **PC actions** widget, the **PC controls** and the menu bar ask as before.
  [Shortcuts](docs/user-guide.md#shortcuts-pc-actions-and-hotkeys).
- **What comes from somebody else's file asks once**, before its first start, and shows everything it does. Steps that can
  do no harm, such as music or volume, do not ask. Shortcuts marked before this version (imported ones, and those with
  **Confirm before running**, **Vor dem Ausführen bestätigen**) go on asking every time until you tick **Don't ask again**
  (**Nicht mehr fragen**).
- **The question before a start is clearer.** It says in plain words why it asks and what happens, and marks names that come
  with the profile and steps that come from a file. On a phone or tablet it opens at its first line, with the answers always
  in sight.
- **Shortcuts with several steps** are checked as a whole before the first step runs. When a step fails, the message names it
  and nothing after it runs. A shortcut that is still running does not start a second time.
- **Shortcuts from a phone or tablet** need the rights of every step. They stop when you remove the device, change its rights
  or switch off, at the PC, the way it came in by (home network, cable or VPN).
- **The Audio mixer shows only what counts right now:** the output, your running game, every app you hear or heard in the
  last five minutes, and the microphone. Every app stands there once, with its name and icon, also when it runs in several
  parts or plays on several outputs, and one fader moves all of it. The output is always first, the microphone last, and
  nothing changes places while you touch the mixer. The Discord Stream view and phones and tablets show the same choice.
- **You decide which apps stay.** The button at the top right of the mixer opens the list of apps beside the card: tap one to
  keep it there (**Pinned**, **Angeheftet**) or to keep it away (**Stays hidden**, **Bleibt weg**). An app you mute in the
  mixer stays there until you unmute or close it. [Pages and widgets](docs/user-guide.md#pages-and-widgets).
- **The mixer with a headset that has an output of its own for calls:** the first fader says which output it moves, and
  choosing another output leaves the one for calls alone. How many more apps there are stands in the title as **+N**, and the
  large mixer links to the Windows volume mixer.
- **The sleep timer** also fades music on other outputs than the usual one, but never a call.
- **Every screen has the same name everywhere,** the one from Windows: **Monitor 1**, **Monitor 2**, with the number Windows
  shows under **Settings → System → Display → Identify**. Before, it was **Display 2** in one place and **Screen 2** in another.
- **The settings of a card on a phone or tablet** show only what has an effect there, and a line below names what only cards on
  the PC have, such as the long press on a card. The menu on the device names the way to a card's settings on the PC.
- **EmberDeck finds a free port for phones and tablets by itself.** If another program uses the usual one and no device is
  paired yet, EmberDeck takes the next free one. With a paired device it keeps the port, says who uses it, goes on
  by itself once it is free and offers **Use a free port** (**Freien Port nehmen**); all devices then have to be paired again.
  [Troubleshooting](docs/phone-and-tablet.md#troubleshooting).
- **A new right for phones and tablets: Send files to the PC** (**Dateien an den PC senden**). A device you paired before gets
  it only if it was allowed everything. If you restricted anything, all of it stays as it is, and you switch the new right on
  yourself. [Rights after updating](docs/phone-and-tablet.md#rights-after-updating-from-a-version-before-036).
- **The QR code for an iPhone or iPad is valid for 10 minutes**, like the short code. The window on the PC says until when,
  and turns to the next step as the device gets there.
- **While the PC is off**, the page on an iPhone or iPad says what to check and offers **Try again** (**Erneut versuchen**).
  The icon on the Home Screen is meant to open EmberDeck even then, and after the phone was locked the connection should
  return sooner; neither has been tried on a real device yet.
- **A screenshot of a screen under OLED protection** shows what is on it instead of a black picture.
- **Going back to an older version costs less from now on.** A tile, a part of your own widget, a hotkey or a shortcut that
  only a newer version knows stays in the profile and waits for it; there EmberDeck says **Needs a newer EmberDeck.**
  (**Braucht ein neueres EmberDeck.**). Before, the whole card, shortcut or all hotkeys were lost.
- **Going back to 0.35.3 still costs something, for good:** it does not know the new cards (HDR, Capture, From your phone),
  shortcuts with a new kind of step and buttons that take a screenshot, and takes them out. Export your profile under
  **Settings → Pages & profiles** (**Seiten & Profile**) before you go back.
- **An export with Leave out personal data (Persönliches weglassen)** also empties what the steps of a shortcut hold (texts,
  files, devices, homes and people) and leaves out the apps you chose for an audio mixer.

### Fixed

- **OLED protection** ended when only HDR, the colours or the refresh rate of a screen changed. It stays on now, and the black
  picture goes back to its screen if Windows moves it.
- **Audio mixer:** on low cards a tap on a fader jumped to another volume; the level now goes with your finger. An app with
  several audio sessions needed several drags and taps. When nothing played, the Discord Stream view and phones and tablets
  showed every app. EmberDeck listed itself while its visualizer listened to the PC's sound, and the sleep timer took that for
  music. The sleep timer and audio profiles leave the alarm of EmberDeck's own timer alone now.
- **Headphones that connect while you drag the volume or tap mute, − or +** got what was meant for the speakers. They keep their
  own volume now, in the mixer, on the volume tile and on a phone or tablet, and a tap that mutes a microphone never opens
  another one that takes over at that moment.
- **Gaming view:** the **VRAM** tile showed how busy the memory of an AMD card was, not how full it is; on NVIDIA it could show
  the memory controller. It shows the memory in use now, also in GB.
- **Hardware card:** other sensors you chose showed only with the card's next reading, up to ten seconds later.
- **While you customise the layout,** the first tap on a card's button after a long press did nothing.
- **With a mouse** you could not move rows that go on sideways, such as the sections of the settings on a small screen or game
  covers. The wheel and dragging move them now, and the end fades where more follows.
- **Low battery messages and the warning level of drives** never came for a card that stands only on a phone or tablet.
- **Window switcher:** the program icons were blurred.
- **Custom widgets:** a larger card could show less than a smaller one, with names cut off and rings or switches missing. An
  action chosen for a ring, bar or graph did nothing. In English, a microphone switch read "on" while the microphone was
  open.
- **When something does not work, you read why:** a PC action Windows refuses inside a shortcut (for example hibernation that
  is switched off), something Discord (optional) refuses, or a connection to Home Assistant (optional) that is lost during a
  tap.
- **Pairing an iPhone or iPad:** with large print, the window on the PC and the first-run setup cut off the code or had to be
  scrolled. A pairing that hangs because Safari holds the connection goes on by itself. Correcting a character in the middle
  of the code no longer moves the cursor to the end, and with the phone held sideways, what went wrong stands beside the form.
- **EmberDeck app for Android:** the set-up screen and **PC not reachable** (**PC nicht erreichbar**) were cut off on both
  sides after the phone was turned back upright.
- **A timer** could stay silent in the rare case that another one was paused or ended at the same moment.
- **Saving** could fail for a moment while another program read the profile.
- **An export with Leave out personal data** (**Persönliches weglassen**) could still hold notes and addresses from pages of a
  phone or tablet layout that are no longer shown.
- **A text with half an emoji**, for example cut off by another program, kept the profile from being saved or a file from being
  imported.
- **Frame rate measurement:** ending it at a bad moment could close EmberDeck.
- **Speed test:** an upload, or a line, that moved all its data in one go showed 0 Mbit/s.
- **Agents and home switches** (both optional) reached the panel late after the PC's clock was set back, by as much as it was
  set back.
- **Large photos stand upright in the picture frame** and behind Standby. A photo of more than 6 MB that was taken with the
  phone held upright lay on its side.
- **The tour's card** jumped a few pixels when a window opened, and in large print it could cover what it explains or cut off
  its text. After the tour of what's new, the view and the page you came from are back.

### Security

- **Several steps out of somebody else's file ask once even if you have every single one of them already**, because their order
  came from the file.
- **Discord buttons (mute, deafen) of a widget from somebody else's file ask** before their first start. Until now they never
  did.
- **Hotkeys out of a file you import in the recovery dialog come switched off**, because a key press asks nobody.
- **A script that is exchanged while the question is open on a phone or tablet** no longer starts.
- **A profile or widget file that gives a field twice** is refused.

## [0.35.3] - 2026-12-28

### Security

- **Shortcuts from an imported profile always ask before they run several steps**, on the PC and on a phone or tablet.
  One kind of imported tile was not marked as imported, and a paired phone or tablet could start its steps without a
  question. Profiles that already contain such a tile are made safe when EmberDeck loads them: the tile stays and asks.
- **An export with Leave out personal data (Persönliches weglassen) leaves out more:** the names and ids of your audio
  devices, the battery devices chosen for a widget, the picture folder behind Standby and an own ping address. Audio
  profiles stay in the file; on the other PC their refresh button fills in the devices there.

### Changed

- **A phone or tablet that is too old names what it needs** (`E-BROWSER-OLD`): iOS or iPadOS 17 on iPhone and iPad, Chrome
  122 or the EmberDeck app on Android. **Not working?** (**Es klappt nicht?**) on the PC says the same.
- **Updated components:** WebView2 SDK 1.0.4402.50, NAudio 3.4.0 (Windows audio), Lucide icons 1.94.0 and @noble/hashes
  2.5.1; the interface is built with Vite 8.4.4 and TypeScript 7.1.2.

- **The arrows of the photo card on the PC** show for a finger only while it touches the picture. A tap on the left or right
  side still changes the picture.

### Fixed

- **Nothing stays highlighted after a tap.** A frame or a lighter background often stayed around a tapped widget, tile or
  menu bar button, also after the window it opened was closed again. This is gone on the PC, on phones and tablets, in the
  settings and in the **Phone & Tablet** (**Handy & Tablet**) window. With the keyboard the frame shows as before. A game that
  is starting looks paler for a few seconds instead of getting a frame.
- **Updates close EmberDeck properly.** Without a taskbar button, which is the default, the setup did not reach
  EmberDeck's window: it waited, ended EmberDeck by force, and the next start said **EmberDeck did not close normally**
  (**EmberDeck wurde nicht normal beendet**) although nothing was wrong. The setup now asks EmberDeck itself, which saves,
  says goodbye to phones and tablets and closes; an update takes about 20 seconds less. Removing EmberDeck works the same
  way. The message now comes after an update only if there really was a crash, a hang or a power cut before it.
- **An iPhone or iPad that is too old says so.** A device from iOS or iPadOS 15.4 up to 16.4, such as an iPad that ends at
  iPadOS 15, showed `E-LOAD-FAILED` and only offered to reload the page, which never helped.
- **Shortcuts with several steps** saved the normal way, without a target of their own, start from a phone or tablet
  instead of saying **Only possible on the PC.** (**Nur am PC möglich.**), and a **Windows** tile with steps does the same
  on the PC as on a device.
- **A shortcut that does not start says why.** Choosing a program offers only files that can start (`.exe`); existing tiles
  with a link (`.lnk`, `.url`) or a batch file (`.bat`, `.cmd`) say what to choose instead, and a missing program, script
  or folder is named as such. **Cancel** (**Abbrechen**) in the question before a start shows a short message, no longer an
  error with a code and the offer to create a report.
- **Settings → Security & compatibility** lists a start that Windows blocked under programs for every kind of start, also
  from a phone or tablet.
- **The smallest Discord card** no longer cuts off the channel's name on a small phone turned sideways in a browser.
- **PC controls:** the name of the do not disturb button is never cut off on a low tile, also in English.

## [0.35.2] - 2026-12-24

### Added

- **Discord on a phone or tablet: every server and voice channel** (optional Discord integration). Tap the name at the
  top of the Discord card, **All servers** (**Alle Server**) or **Join** (**Beitreten**): a menu shows the call with its
  people, your favourites and all your servers with their voice channels. Join one, switch to another, or keep it as a
  favourite with the star; from 13 servers on a field searches them. The fixed page **Discord Stream** has the same card.
  This needs the right **Control Discord** (**Discord bedienen**); text channels and messages stay on the PC.
  [Direct controls](docs/phone-and-tablet.md#direct-controls).
- **Install an update from your phone or tablet.** When the PC has downloaded and checked a new version that does not come
  by itself (update mode **Manual** (**Manuell**), or EmberDeck installed for all users), the device shows it with **Install
  now** (**Jetzt installieren**) and **Later** (**Später**). It needs the right **PC actions** (**PC-Aktionen**). The device
  confirms exactly the version the PC has ready; the PC checks signature and checksum again before it installs. Looking for
  updates and the update mode stay on the PC.

### Changed

- **The weather sheet on phones and tablets is new.** Tap the weather: the hours are one row to swipe, from **Now**
  (**Jetzt**) on, with the chance of rain and with sunrise and sunset at their time, and each day has a line with a bar
  from its lowest to its highest temperature. It also says what it feels like. The PC asks Open-Meteo for these values in
  the same request; still only your chosen place is sent.
- **The full audio mixer on the Discord Stream view of a phone or tablet.** Discord, Spotify, the game and every other
  app that matters has its own volume and mute there, not only the overall volume.
- **Home and road with one page and one icon** (optional [remote access](docs/remote-access.md) through Tailscale). A page
  in the browser or a Home Screen app now changes to the road and back by itself, as the EmberDeck app for Android does,
  and keeps its address, its icon and its look. Open EmberDeck once at home after this update.
- **Updates arrive sooner.** EmberDeck looks for a new version every 30 minutes instead of every 12 hours, and
  **Automatic** (**Automatisch**) installs it at the earliest 30 minutes after its release instead of 3 hours. A check never
  disturbs an update that is being downloaded or waits for you.

### Fixed

- **On the road with an iPhone or iPad:** **Use on the road too?** (**Auch unterwegs nutzen?**) came back at every start of
  the Home Screen app, and answering it put the browser's bars around EmberDeck. The question is gone: what is switched on
  at the PC works on the device.
- **Weather on phones and tablets** could say **Weather not reachable** (**Wetter nicht erreichbar**) for up to 15 minutes
  after the phone had slept or changed its network. It is there as soon as a view opens, and is asked for again as soon as
  the connection is back.
- **Calendar, news, prices and GitHub on phones and tablets** stayed at **Events could not be fetched** (**Termine nicht
  abrufbar**) or **Prices could not be fetched** (**Kurse nicht abrufbar**) for minutes after a short break in the
  connection. They ask again as soon as it is back. The same goes for the photo frame, games, music apps, Steam friends
  and recent speed tests, which looked empty until then.
- **Large game libraries on phones and tablets:** opening the list of all games with about 80 covers or more could cut the
  connection to the PC. Covers now load a few at a time, the ones in view first, and they are back after the device has
  slept.
- **Fixed pages on phones and tablets:** Codex, Claude Code, the calendar and OLED protection said **Not shared with this
  device** (**Für dieses Gerät nicht freigegeben**) although the device was allowed everything. They work with the rights
  the device has, and the calendar says when Home Assistant is not set up on the PC.
- **A device with pages of its own and without the automatic views** said **EmberDeck is not set up on the PC yet.**
  (**EmberDeck ist am PC noch nicht eingerichtet.**) instead of showing its pages.
- **EmberDeck app for Android on the road:** when EmberDeck closed or updated while the phone was connected at home, the
  app forgot the address it uses away from home and could not reach the PC until it had been on the home Wi-Fi again. It
  now keeps the address.
- **Discord Stream view on the PC:** a muted app keeps its fader and its name in the mixer, and bar screens show apps there
  too. During a call, a tap on the name in the Discord widget opens the Discord window on low cards and on cards without a
  title as well.

## [0.35.1] - 2026-12-23

### Changed

- **EmberDeck's own windows follow your theme.** The question before a phone or tablet is paired (**Pair this device?**,
  **Gerät koppeln?**) and the one before something from a profile starts take the colours of the theme on screen, light
  or dark, on Windows 11 the title bar too. EmberDeck checks the colours itself and keeps every text readable; with a
  Windows contrast theme its own colours stay.
- **Pairing at a glance:** on a wide screen the device, its rights and the layouts stand beside each other, existing
  layouts in two rows at most instead of a long list. A panel as low as 720 px shows everything at once.
- **Coming from an older version:** whoever goes from 0.34 or earlier straight to this version sees the news of 0.35 on
  the card **New in EmberDeck** (**Neu in EmberDeck**).

### Fixed

- **Pairing a phone on a small screen beside the PC.** The question took its height from the main monitor, so on a low
  panel **Allow** (**Zulassen**) and **Cancel** (**Abbrechen**) stood below the edge and nothing scrolled. The window now
  stays on the screen it opens on as a whole; what does not fit scrolls with a finger, the wheel and the keyboard, and
  the buttons are always in sight. The question before a start had the same fault.
- **Installer:** for an existing installation that cannot be updated because it is outside **Program Files**, the first
  page no longer says that the driver for the CPU temperature is installed too, and it fits an 800 × 480 screen without
  scrolling.

## [0.35.0] - 2026-12-23

### Added

- **Two designs: Classic and Glass.** **Settings → Themes → Interface design** (**Oberflächendesign**) switches with
  one tap: **Classic** has calm, solid surfaces, **Glass** shows the background through the cards and bends it at their
  edges. The choice is independent of theme, light or dark, colours and card style, and also part of the first-run
  setup. After the update EmberDeck asks once; layout, colours and settings stay as they are, and without a choice you
  see Classic. **Flat dark** and **Reduce transparency** stay solid in both.
  [Themes and backgrounds](docs/user-guide.md#themes-and-backgrounds).
- **A Christmas theme.** **Christmas Eve** (**Weihnachtsabend**) under **Settings → Themes** shows a room with a
  decorated tree, presents, a candle arch and a snowed-in village outside the window: in the evening (dark) or on the
  morning after (light). With **Reduce motion** switched off, snow with golden sparks falls. The scene is also available
  on its own as the background **Christmas room** (**Weihnachtszimmer**). Both are there from 1 December to 6 January,
  every year. After that they go by themselves, and if you use them then, the design you had before comes back.
- **A new window for phones and tablets.** On the PC it is called **Phone & tablet** (**Handy & Tablet**): your devices
  at the top, the widgets at the left, the device with its real page and your data in the middle, its pages at the
  right. **Design** (**Gestalten**) arranges it, **Settings** (**Einstellungen**) sets it up. There is no edit mode and
  no save button any more: every change counts at once, and each step in **Design** can be undone. Your PC dashboard
  never changes. [Arranging and setting up a device](docs/phone-and-tablet.md#arranging-and-setting-up-a-device).
- **Drag a widget onto the phone.** It lands where you let go, and the other cards make room; a tap puts it into the
  first free place. Cards are moved, made larger or smaller, copied and dragged to another page the same way, with the
  mouse, a finger or the keyboard.
- **Portrait and landscape: you arrange one, EmberDeck arranges the other.** Change something on the side that arranges
  itself, and that side is yours. Pages you arranged before this version stay as they are on both sides; **Arranges
  itself** (**Ordnet sich von selbst**) switches a page over. [Portrait and
  landscape](docs/phone-and-tablet.md#portrait-and-landscape).
- **Pages of a device can be renamed and sorted**, and **Close gaps** (**Lücken schließen**) tidies one up.
- **The shelf says what a widget needs first.** Home Assistant, a place for the weather, Discord, Codex or Claude Code
  (all optional): a small sign on the shelf, and **Set up** (**Einrichten**) in the widget's settings. Your own widget
  templates can be deleted right there, with **Undo** (**Rückgängig**).
- **A design of its own for each phone or tablet:** **Phone & tablet → device → Settings → Look** (**Aussehen**) offers
  **Same as the PC** (**Wie am PC**), **Classic** or **Glass**.
- **The picture of a device follows the device:** iPhone, iPad, Android phone or Android tablet, in its own size in
  portrait and in landscape, with its camera cut-out or round button and, in a browser, the browser's bars. EmberDeck
  works it out from the screen the device reports and never learns the model.
- **Reset settings** (**Einstellungen zurücksetzen**) sets a device up like a new one; its name and rights stay.
- **Add tasks and notes right on the card**, from a phone or tablet too. The **+** on **Checklist** (**Checkliste**) and
  **Notes** (**Notizen**) opens a field to type in, and a tap on a task ticks it off. On a device this needs the right
  **Control** (**Bedienen**) and the data area **Notes**; changing, renaming, sorting and deleting stay on the PC, for a
  card that is only on a device in **Phone & tablet** (**Edit tasks**, **Aufgaben bearbeiten**). A list or note is the
  same one on the PC and on every device, also on a device with pages of its own.
  [Direct controls](docs/phone-and-tablet.md#direct-controls).
- **The widget library adds a widget at any size.** Beside the ready sizes, **Custom** (**Frei wählen**) sets width and
  height in cells, and you see beforehand where the card lands on the page. The list shows a small picture of every
  widget; pictures of widgets that would have to ask an online service first are drawn.
  [The widget library](docs/user-guide.md#the-widget-library).
- **Battery levels of more devices.** EmberDeck reads more of what Windows knows about wireless devices and asks more
  receivers: some wireless keyboards on a 2.4 GHz receiver, the Flydigi Vader 5 Pro, Apex 5 and Apex 6, and some
  Logitech headsets. Estimates carry a "≈". The Flydigi and keyboard queries follow community descriptions of the
  protocols. **Ask wireless receivers for battery levels** (**Akkustand von Funkempfängern abfragen**) in the battery
  card's settings, on by default, turns all such queries off.
  [Which devices](docs/integrations.md#hardware-sensors).
- **A second provider for the speed test.** **Test provider** (**Messdienst**) offers LibreSpeed on a server in
  Frankfurt run by Clouvider, beside Cloudflare (the default). It is used only if you choose it, and EmberDeck never
  switches by itself; the operator sees your IP address and the amount of data.
  [Privacy](docs/PRIVACY.md#connections-to-the-outside).
- **Phones and tablets: hardware history in the Gaming view.** The hardware card there shows graphs; **Hardware in
  Gaming view** (**Hardware in der Gaming-Ansicht**) in the device's settings switches to **Values & bars** or
  **Numbers**.
- **The Android app says when it needs an update**, over Wi-Fi and on the road too, and so do the device's settings on
  the PC. It is still updated over the USB cable only.
- **A new Wi-Fi address of the PC reaches the Android app over the cable** the next time it is plugged in and open,
  without pairing again.
- **Hardware details:** **Show all sensors** (**Alle Sensoren zeigen**) lists every temperature of each part, and
  without a sensor driver the processor's clock comes from Windows' performance counters (otherwise it is labelled as an
  estimate).
- **A short tour of what's new** in this version, for the panel and for phones and tablets.
- **For contributors:** `scripts/showcase/Test-Studio.ps1` checks the window **Phone & tablet** in German and English.
  [Tests](docs/development.md#test).

### Changed

- **Cards are solid without a choice of your own** (Classic). Card style, your own colours, your own background and the
  menu bar's opacity still apply, and **Glass** brings the see-through cards back in a new form.
- **Clear glass, readable text:** in **Glass** you can make out the background behind the cards and the menu bar. Where it
  is very bright, a card lets less of its light through, so every text stays readable, with lively themes and your own
  photos too. In both designs buttons and boxes in windows have a clear edge, hint cards are solid, and the figures of a
  theme stand beside the menu bar instead of on it.
- **Every page is in the extra fine grid now, and looks as before.** The update puts all Home pages and the pages of
  phones and tablets into the grid of 24 × 12 cells (**24 columns · extra fine**, **24 Spalten · sehr fein**) once. Every
  card keeps its place and its size; from now on it can be moved and sized in smaller steps. The coarser grids are still
  under **Settings → Pages & profiles → Grid** (**Raster**). [Pages and
  widgets](docs/user-guide.md#pages-and-widgets).
- **Widgets can change places, even on a full page.** Drop a widget on the middle of another one and the two swap place
  and size (**Swap**, **Tauschen**). If one of them would get too small for that, both keep their size and the others make
  room. Drop it at the edge and it goes in beside it at its own size. On free space only the widget itself moves. You see
  the result before you let go; if there is no room, EmberDeck says so and nothing changes. [Editing the
  layout](docs/user-guide.md#editing-the-layout).
- **Swap places without dragging.** If exactly one widget is in the way under **Position and size** (**Position und
  Größe**), **Swap places** (**Plätze tauschen**) appears below the fields.
- **Dots instead of lines** show the grid while you customise the layout on the PC, as in the window for phones and
  tablets.
- **Drives show their temperature without administrator rights.** The **Drives** widget (**Laufwerke**) shows it for NVMe
  drives and, on Windows 11, for SATA drives, also on small cards where there is room; the hardware widget offers the same
  values. With **Health and lifetime** (**Zustand und Lebensdauer**) switched on, NVMe drives also show their remaining
  life. EmberDeck does not wake a sleeping drive for this, and when no drive has a temperature, the card says why.
- **Notifications and requests from Claude Code and Codex** (both optional) **go away by themselves** once they are over:
  an answered or withdrawn request at once, *limit reached* when the limit resets, a finished answer or an error once you
  have read it, after 24 hours at the latest. A request whose outcome is unclear stays for about 10 minutes as **Outcome
  unclear** (**Ausgang unklar**). Notifications from other sources stay as before.
- **EmberDeck starts up to two seconds faster.** The embedded browser no longer looks for EmberDeck's own pages in the
  network before it shows them. The picture of a device in **Phone & tablet** opens faster for the same reason.
- **Custom widgets keep every block readable on the PC.** The arrangement you built stays as long as it fits; on a
  flatter or narrower card the blocks move into other rows, in the same order, instead of being cut off. A single value,
  text or ring stands large in the middle.
- **The media card on the PC uses its whole size:** a long flat card shows cover, title, timeline and buttons in one
  row, a tall one a large cover, and a larger card never shows less than a smaller one.
- **Lists on the PC end below a whole entry** and use columns on wide cards: calendar, open windows, Steam friends,
  news, prices, checklists and notifications. News tiles always show their title, prices are never shortened, and notes
  and checklists show whole names in their tab row.
- **Discord** and **Codex and Claude** (all optional) on the PC are laid out for their card: channels stand in whole
  rows, a flat card shows name, channels and switches side by side, the title of a session is no longer cut in half, and
  the usage limits stand beside it where there is room.
- **Power plan and audio device on the PC:** narrow, high and very wide power plan cards show the other plans as well,
  and the audio device card says in its title line how many microphones it has no room for; a click opens the mixer.
- **Home switches** (optional) on the PC fill their card with tiles of one size: names stand whole, and names, symbols and
  states grow with the card.
- **Widgets fit their content to any size, and some can be smaller:** the **AI Center** from 4 × 2, **Batteries** from
  2 × 1, and in the 24-column grid the AI Center, drives, power plan, picture frame, weather and OLED protection are as
  low as three small rows.
- **Small cards say more:** **Usage limits** (optional) are a small table with one row per agent and one column per
  period (**Week**, **Woche**, written out); very flat cards show only the numbers. **Batteries** show the charge first,
  and what cannot be read is behind a question mark. **Drives** name the drive letter at any size and leave out
  details instead of scrolling when there is little room. **PC controls** show name and state on small cards too.
- **Percentages follow the language:** “62 %” in German, “62%” in English.
- **Customise layout is easier to understand.** The bar says what you are customising, and its buttons keep their names on
  small screens too. A dashed line shows every widget you can move, a round grip on its corner changes the size, and three
  short lines tell you how when you open it. The cards look as on the dashboard: tap one and its name, settings and bin
  appear beside it; drag it anywhere on the card, not only by a title bar. The bin and **Remove** in a widget's settings
  ask first and can be undone.
- **Settings, better organised:** the five groups are on the left, their sections at the top; small panels keep the
  overview. Opened again within five minutes, the settings are back at the same place. The menu bar is sorted by
  dragging, with the arrow keys or by position.
- **The settings search** puts the setting of that name first, opens the part it is folded into and also finds places by
  their earlier names. **Fixed pages** (**Feste Seiten**) names the standby of phones and tablets and opens it, and
  **Change port** (**Port ändern**) stands next to the status when another program uses the port.
- **Settings of a card opened from Phone & tablet** lead back to it, to the same device, page and card. Long lists in a
  card's settings start short; **Show all** (**Alle zeigen**) brings the rest.
- **Connections say more clearly what works:** green is connected, red an error, neutral not set up; connected ones come
  first. When reading the Claude limits fails (optional), the reason is named.
- **The settings of a device stand in five groups:** **Look** (**Aussehen**), **Standby**, **Rights** (**Rechte**),
  **Layout** and **Device** (**Gerät**), each saying what it is set to. [The settings of a
  device](docs/phone-and-tablet.md#the-settings-of-a-device).
- **Settings shared by several devices** name the other devices before you change anything, not only how many there are.
  The way to a copy of its own is now called **Only for this device** (**Nur für dieses Gerät**) and offers **Undo**
  (**Rückgängig**).
- **What may this device do?** (**Was darf dieses Gerät?**) has three simple answers: **Allow everything** (**Alles
  erlauben**), **View only** (**Nur ansehen**) or **Let me choose** (**Selbst wählen**), which opens every single right
  and data area. The rights you set stay. A hint about a missing right names the way there: **Phone & tablet → device →
  Settings → Rights** (**Handy & Tablet → Gerät → Einstellungen → Rechte**). [Rights and
  privacy](docs/phone-and-tablet.md#rights-and-privacy).
- **The installer asks the same simple question** for new devices, and so does **Default rights for new devices**
  (**Standardrechte für neue Geräte**).
- **Settings → Phone & tablet is much shorter.** Every paired device is a card, and a tap opens it in the new window.
  What you rarely need is folded away under **More settings** (**Weitere Einstellungen**), each part with its state.
  [Switching the mode](docs/phone-and-tablet.md#switching-the-mode).
- **Pair a device** (**Gerät koppeln**) asks first which device you have, then shows one step at a time with a picture
  and one sentence. An Android phone that is already on the cable goes straight on; with several on the cable the dialog
  asks which one you mean before it installs anything. If **Phone & tablet** is off, it offers **Switch on**
  (**Einschalten**), and your dashboard on the PC stays as it is. At the end you name the device and choose what it
  starts with. [Pairing a device](docs/phone-and-tablet.md#pairing-a-device).
- **The first-run setup for phones and tablets is simpler:** pictures of the devices, the same three answers for the
  rights, one clear line that says whether the PC is ready, pairing one step at a time as in **Pair a device**, and the
  device with its real page while you choose what it shows. It can pair another device right after the first one, and in
  the summary a tap on an answer changes it. Afterwards the new window opens with the device you paired.
  [First start](docs/phone-and-tablet.md#first-start).
- **On phones and tablets every card shows its content whole, at every size.** Nothing is cut off and nothing scrolls
  inside a card; what does not fit is one tap away behind **+N**. Each widget has one smallest size, the same in
  portrait and in landscape. Many cards are new:
  - Shortcuts, PC controls, PC actions, power plans and home switches (optional) are tiles of equal size that fill the
    card and keep readable names. Mute mic, do not disturb and OLED protection are one large button each, and the whole
    card lights up while it is on.
  - The volume card is one large slider and every channel of the audio mixer has its own: drag for the volume, tap to
    mute. Every audio output is a tile, a tap switches to it.
  - Media is one player at every size; larger cards add the timeline, shuffle, repeat and the album. While nothing
    plays, it offers the last title and the PC's music apps.
  - Discord (optional) shows the people in the call and three buttons that never move: microphone, sound and leave.
  - The calendar puts the next appointment first, with time and place, and adds as many further ones as fit.
  - Drives and batteries have a bar each; network shows download, upload and ping with a graph each. Hardware values are
    equal cells, also for sensors you picked by hand, and the graphs go on after the phone is turned.
  - Notes, tasks, notifications, open windows, games, Steam friends, news, prices and GitHub show as many whole entries
    as the card holds, side by side on a wide one.
  - The AI card (optional) shows as much of an open approval as there is room for, and its buttons keep their words;
    larger cards add the sessions and the usage limits.
  - A clock is as large as its card allows: tall cards can put the hours above the minutes, the date is never cut off,
    and AM/PM stays with the time. A picture fills its card, the timer's ring is its button, and the game library shows
    covers.
  - Custom widgets are arranged for their card: numbers grow with it, and buttons and switches share one size that a
    finger hits.
- **The weather uses its whole card**, on the PC as on phones and tablets: as many of the coming hours and days as fit,
  on large cards with a line for the hours and a bar for each day. What a small card leaves out is in its tooltip on the
  PC and one tap away on a device.
- **New Android devices connect with the EmberDeck app.** The setup and **Pair a device** install it once over the USB
  cable; afterwards it also runs over Wi-Fi, without pairing again. An Android browser is no longer a way to pair a new
  device; one paired there before keeps working. iPhone and iPad stay on Wi-Fi as a Home Screen app.
- **Allow the USB connection** (**USB-Verbindung erlauben**) is on from the start once phones and tablets are in use. A
  saved "off" stays off, Google's Android tool is still only downloaded after you ask for it, and the settings put the
  app on a phone only when you choose **Install app** (**App installieren**).
- **The PC shows no Windows notification any more when a device does something.** Each start, PC action, PC control,
  Discord action, AI answer, added task or note or switched-on microphone leaves a line in the local log instead, with a
  shortened random device ID and never a name. Rights and confirmations are unchanged.
  [What the PC shows](docs/phone-and-tablet.md#rights-and-privacy).
- **The audio island is gone on phones** and has a row of its own on the PC: on Start pages without a media widget it no
  longer lies over the cards, and nothing moves when music starts or stops. Switched off, it takes no room.
- **The Discord Stream view shows the audio mixer.** Text channels (optional) are in the window **Servers & channels**
  (**Server & Kanäle**).
- **Hardware details:** the bars for the load of each core are gone; average clock and fastest core stay. Temperatures
  are grouped by part, and the sensor you tapped comes first.
- **Battery queries are gentler:** Windows' own value comes first; a receiver is asked only when Windows has none, every
  5 minutes while a battery card is shown and every 30 minutes for low-battery notices.
- **Phone and tablet pages whose landscape was only a strip of tiny cards are arranged anew once** by this update, after
  the portrait side, which stays as it is. A note in the new window names the page and can undo it.
- **A hardware card without a chosen look shows the graph on phones.**
- **The menu of the icon next to the clock** has clearer words for phones and tablets: **Devices may connect** (**Geräte
  dürfen sich verbinden**) is the switch, and **Phone & tablet…** opens the window.
- **Confirmations can be tapped after about half a second** instead of almost one (approvals for AI agents keep their
  longer pause); a press that began earlier or a held key never confirms. Deleting a shortcut asks first.
- **All** on a **Shortcuts** card opens only that card's group.
- **The guided tour leads through the new window for phones and tablets**, and its card stands beside the device instead
  of on it. What's-new tours leave out what a window does not have.
- **Messages on a phone** use the width of the screen instead of half of it.
- **Setup looks and reads like EmberDeck's own first steps** and says what comes after the installation for the use you
  chose. Its options are switches, a line sums up the chosen rights for phones and tablets, an update shows what is
  installed instead of greyed-out choices, and the setup says why **Install** is greyed out when "for all users" needs a
  folder under "Program Files".
- Game covers from SteamGridDB (optional) are portrait posters where there are any, square pictures otherwise.
- **Less processing power with an animated Discord avatar:** its frames made EmberDeck draw every card again up to 15
  times a second, even when nothing else moved. The avatar now moves together with the theme and stands still with
  **Reduce motion** (**Bewegung reduzieren**, the default), while gaming and while nobody is at the PC.

### Fixed

- **Layout editor:** widgets could not be moved on a page without free space. A widget let go outside the window stuck to
  the pointer; it now goes back to its place. Another finger, pen or mouse no longer moves or drops the widget you are
  holding, Escape while dragging puts it back and keeps the editor open, and the editor no longer fails when the page
  changes during a drag.
- **Themes keep light or dark.** Going through the themes no longer switches from dark to light or back; only **Light**
  (**Hell**) and **Dark** (**Dunkel**) do. **Theme per view** (**Theme je Ansicht**) has the same choice for each view.
- **Setup:** autostart, updates and "Start and set up afterwards" could be hidden behind the **Install** button; the
  window now also fits low or strongly scaled screens, for example 1920 × 1080 at 200 %. It says clearly when there is
  too little free space.
- **A click on the notification area icon** hid EmberDeck when it was behind another window; it now comes to the front.
- **Automatic updates** waited for the what's-new card when EmberDeck had started hidden in the notification area.
- **Spotify** (optional) counted as connected although the profile had no valid client ID, and a failed attempt to
  connect again dropped the working connection.
- **GitHub** (optional) counted as signed in although the token was no longer accepted.
- **Codex** (optional): the limits could show what was left for a single model instead of the account, and a message
  EmberDeck did not know ended the connection.
- **Steam games:** a damaged picture in Steam's folder kept a better one away, and the blurred version of a game's
  background could be shown instead of the sharp one.
- **Drives:** used and free space appear at once instead of after the slow details.
- **The speed test failed on fast lines** after a few seconds with "The measurement server refused the measurement"
  (**Der Messserver hat die Messung abgelehnt**): once a line was fast enough, EmberDeck asked Cloudflare for a download
  size that Cloudflare refuses. It now asks only for sizes that are served, and takes a smaller one if a size is
  refused. A single failed request no longer ends the whole test, uploads on slow lines are no longer read too high, and
  a refusal names the provider and the reason.
- **Connections to online services** (weather, news, prices, the speed test and others) tried only the first address of
  a server. With an IPv6 connection that leads nowhere, as with some VPNs and routers, they failed; now the next address
  is tried.
- **Two graphics cards or two drives of the same model** showed the same temperature.
- **Font size** (**Schriftgröße**) did not change the text of many cards; it now does everywhere, and small cards limit
  it so that nothing is cut off.
- **Small cards on low panels** cut off or left out titles, names and values, for example in the calendar, timer,
  batteries, network, hardware, game list, audio device and PC control cards.
- **Cards without content** cut off their text or button, for example the media card while nothing plays, or showed
  nothing: the game library's **Add a game yourself** (**Spiel selbst hinzufügen**) lay outside its card, and in
  **Usage limits** (optional) an agent without data now says so in its row.
- **PC controls:** the names on the tiles stayed small beside the shortcuts and ignored the font size.
- **Home switches** showed one switch and **+N** although a second row had room.
- **Phones and tablets:** narrow calendar and switch cards cut names short, and low network cards cut off their arrows.
- **Audio mixer:** a taller card could show fewer channels than a lower one.
- **Calendar on the PC:** the list ended in the middle of an appointment, and "All day" broke into two lines at large
  text sizes.
- **A phone or tablet whose Wi-Fi was gone for a moment** could keep an empty card until its page was loaded again. The
  card now says so and asks again by itself.
- **Pairing:** the dialog kept waiting when a device was not allowed on the PC; it now says so at once and offers
  another try.
- **First-run setup:** running it again emptied the list of earlier what's-new tours; the question about another
  EmberDeck app on the phone lay hidden behind it; in light designs the chosen language and the **Recommended**
  (**Empfohlen**) marks were hard to read; with large text, descriptions ran over their cards.
- **Tours:** **Continue tour** (**Tour fortsetzen**) in **Help & info** goes on where the tour was paused, also in a
  repeated chapter; a step whose control is missing no longer flashes, and arrow keys no longer turn the tour's pages
  while another control uses them.
- **Restoring a backup:** **Undo** (**Rückgängig**) brings back exactly the state before, or says where to find it if
  something was changed since.
- **Exporting a profile without personal data** kept the file name of your own background picture when one of your own
  themes uses it.
- **Discord** (optional): joining a favourite did not work right after the phone was unlocked or the network changed.
- **The time of a Discord call** (optional) counts from the moment you join, whatever EmberDeck is showing. Before, it
  started when you opened the Discord view and began again after every change of the view.
- **Usage limits of Claude Code** (optional): only the periods your plan has are shown. Claude no longer reports a 5-hour
  limit for every plan, and its row stayed empty. A new session that has not asked Claude anything yet no longer clears
  the known limits, an older value from another open session no longer replaces the current one, and a period that has
  just ended says **Reset** (**Zurückgesetzt**) instead of disappearing.
- **Sessions of Claude Code** (optional): once a session had changed its folder (`cd`), EmberDeck turned away everything
  else it reported. Its state stood still, its notices stayed, and a task without a terminal could not use its tools any
  more. It now goes on with its project, and an approval names the folder its command runs in. The approval of an agent
  in the background no longer disappears when the main agent has finished, and a question that Claude asks in its own
  window keeps its notice until it is answered there.
- **AI card** (optional): it said "1 sessions", and a usage limit that had just started again lost its name.
- **Less work while the mouse moves** over large windows: only the light at the pointer is drawn again, not everything
  inside the window.
- **Flip clock:** AM/PM was cut off when the seconds were shown.
- **English interface:** some texts were still German: a status on small **AI Center** cards (optional), the names of
  sensor groups in the settings and in custom widgets, the check of the Home Assistant rules (optional), a setting's
  name in the notices a phone shows when its page does not start, and in the problem report the state of the optional
  connections (Home Assistant, Codex, Claude Code, Discord), the sensors, audio and media. What Claude Code (optional)
  says after your answer in EmberDeck now follows the interface's language too.
- **Home Assistant** (optional): the check of the notification rules names every entity it cannot find; one without a
  name of its own was only counted.
- **Phones and tablets:** undoing a change in a device's layout brings it back exactly (small cards from older versions
  grew or moved to a new page); the mute mic and do not disturb tiles no longer flip for a moment on a device without
  the right and say where to allow it; after pairing, the setup names the rights the device really has.
- **Checklists and notes on a device's own pages** stayed as they were on the day those pages were made. They now say the
  same as on the PC, and the update brings the ones left behind up to date once.
- **iPhone and iPad with iOS 17:** the blur behind cards and windows was missing.
- **iPhone and iPad:** typing into a field, for example your own timer length, enlarged the whole page, and commands in
  AI requests (optional) stood in a thin typewriter font.
- **Details of drives, network and sensors on phones and tablets:** large values stuck to their units. With more than
  eight pages, the dot of the current page lay outside the screen.
- **Keyboard and contrast:** the focus ring was nearly invisible on accent-coloured buttons, Windows contrast themes hid
  button edges and the selected option, and small text could shrink below 12 pixels at small text sizes.
- **Screen readers and voice control:** the names of tiles and lists contain the text they show, and the menu bar
  settings keep the keyboard focus while entries move.
- **Hardware card with graphs:** temperature and memory are no longer cut off on flat or narrow cards, at any font size,
  and CPU, GPU and RAM line up: names, values and graphs stand at the same height.

## [0.34.0] - 2026-12-20

### Added

- **The widget library shows each widget live before you add it.** The right half is the real widget with your own data
  in the current theme, at the size it will get in your grid; on the left are the search and the categories (**Time &
  info**, **System**, **Media & audio**, **Control**, **Smart home**, **Games**, **AI & development** and
  **Custom**). Pick a size (**Small**, **Medium**, **Large**, or **Fitting** when only a smaller one fits) with a small
  map of where the widget goes, and choose one quick option for some widgets (for example the hardware card's look, the
  timer's kind or a clock's design). A widget whose connection is missing shows its real "not connected" state, and
  **Set up** (**Einrichten**) opens the matching settings. [The widget library](docs/user-guide.md#the-widget-library).
- **14 clock designs.** **Clock & date** has a **Design** (**Design**) with a small preview of each: Digital (as
  before), Flip, Word clock (**Wortuhr**), Retro LED, LCD, Dot matrix (**Punktmatrix**), Minimal, Outline (**Kontur**),
  Stacked (**Gestapelt**), Rings (**Ringe**), Analog (six dials), Binary (**Binär**), Day arc (**Tagesbogen**) and World
  clock (**Weltuhr**). A clock from an earlier version stays the digital clock it was; phones and tablets show the same
  designs. [Clock designs](docs/user-guide.md#clock-designs).
- **Options for each clock:** colour, font, 12 or 24 hours, seconds, date with weekday and calendar week, glow and
  animation for this clock only; the word clock also in German or English, the world clock with up to four places. The
  **Flip** always animates, also with **Reduce motion**, because the falling flap is the design.
- **Hardware details.** A tap on a row of the **Hardware** card opens a detail view with the tabs **CPU**, **GPU**,
  **RAM**, **Drives** (**Laufwerke**), **Network** (**Netzwerk**) and **Temperatures** (**Temperaturen**): the last hour
  as small charts, the load of every core, and the five programs that use the most processor, graphics (with video
  memory) or memory. Programs are listed by name only and read only while the view is open; network traffic per program
  is not shown. On phones and tablets the view opens in the card's sheet, and the program lists there need the data area
  **Windows**. Values the PC does not report read **Not available** (**Nicht verfügbar**).
  [Hardware details and speed test](docs/user-guide.md#hardware-details-and-speed-test).
- **A speed test in the network view.** **Start speed test** (**Speedtest starten**) measures the PC's internet line:
  ping and jitter, download, upload and the ping under load, in about 10 to 30 seconds, with **Cancel**
  (**Abbrechen**). It runs only when you start it, never on a schedule, and asks first on a connection Windows counts as
  metered. The amount of data follows the measured speed (about 350 MB in total at most). The test uses Cloudflare's
  speed test servers, which see your IP address and the result; the last 50 results stay on the PC. A phone or tablet
  with the right **Control** (**Bedienen**) can start it, and it measures the PC's line, not the phone's.
  [Privacy](docs/PRIVACY.md#connections-to-the-outside).
- **Optional: reach EmberDeck on the road through Tailscale.** Under **Settings → Phone & tablet → On the road (via
  Tailscale)** (**Einstellungen → Handy & Tablet → Unterwegs (über Tailscale)**) the switch **Reachable on the road
  too** (**Auch unterwegs erreichbar**) is off by default. Once it is on, devices you already paired use the same
  pairing and rights through your private Tailscale network: the Android app learns the way by itself, a browser needs
  one tap on **Use on the road too** (**Auch unterwegs nutzen**) at home. You install Tailscale and sign in on the PC
  and on the phone yourself; EmberDeck never installs or calls it, opens no port in your router and answers only on
  your Tailscale network, through a firewall rule of its own (**EmberDeck Remote Access (VPN)**) that you allow once.
  [Remote access](docs/remote-access.md). So far checked with automated tests only, not with a real phone over a VPN.
- **Android app 1.1** learns the address for the road from the PC and switches between cable, Wi-Fi and the road by
  itself. It is installed and updated as before, over the USB cable only.
- **Help for the road in "Not working?"** (**Es klappt nicht?**): it names the usual causes (the switch is off,
  Tailscale is not connected on the PC, the firewall rule is missing) and the next step.
- **Timer: your own time.** The **Timer** widget has an **Own time** button (**Eigene Zeit**) for any length from 1
  second to 24 hours, with your last five own times to start again; the PC and every phone or tablet offer the same five.
- **Timer: a repeating alarm.** **Repeat the alarm until I end it** (**Alarm wiederholen, bis ich ihn beende**) in the
  widget's settings lets the alarm sound again and again until you tap the large **End alarm** (**Alarm beenden**), on
  the timer or, on the PC, at the bottom of every page and view. It stops by itself after 30 minutes.
- **Music sleep timer: your own time and a fade-out you can see.** Hours and minutes of your own (up to 12 hours, the
  last five kept) next to the presets, and **Fade out** (**Leiser werden**: **Off**, **1**, **3** or **5 min**) as one
  choice on the card, in the picker and in the widget's settings.
  [Kitchen timer and sleep timer](docs/user-guide.md#kitchen-timer-own-time-and-repeating-alarm).
- **Standby can be designed.** Under **Settings → Fixed pages → Standby** (**Einstellungen → Feste Seiten → Standby**)
  choose a template with a live preview: **Classic** (**Klassisch**, the default, looks as before), **Bedside**
  (**Nachttisch**), **Clock + weather** (**Uhr + Wetter**), **Info wall** (**Info-Wand**), **Minimal OLED** or **Photo
  frame** (**Fotorahmen**). **Customise** (**Anpassen**) opens the layout editor on the Standby page, where any widget
  can be added, moved and resized. A part that needs an optional integration is left out when it is not set up.
  [Standby](docs/user-guide.md#standby).
- **Standby backgrounds:** **Like theme** (**Wie Theme**), **Black** (**Schwarz**), a **Gradient** (**Farbverlauf**) from
  your accent colour, or your **Photos** (**Fotos**) as a slideshow (a folder or single pictures, changing every 30
  seconds to 15 minutes; the pictures stay where they are). **Album cover with music** (**Albumcover bei Musik**, off by
  default) lays the blurred cover behind everything while music plays.
- **Optional slow drift for Standby** (**Langsam wandern**) on top of the pixel shift, on with **Minimal OLED**;
  templates that keep an OLED screen mostly dark are marked **Easy on OLED** (**OLED-schonend**).
- **Phones and tablets: the clock screensaver can use any clock design** (**Uhr des Bildschirmschoners**) and show the
  date, the weather and the next Home Assistant appointment (**Unter der Uhr**), each only with the device's data areas,
  with a preview in the device centre. [The clock screensaver](docs/phone-and-tablet.md#the-clock-screensaver).
- **Skipped what's-new tours.** **Settings → Help & info** lists **Earlier what's-new tours** (**Frühere
  Neuheiten-Touren**) you have not seen yet, for example after a release without a card such as 0.33.1, each one
  startable; a started tour leaves the list, and **Hide list** (**Liste ausblenden**) clears it.

### Changed

- **The "New in EmberDeck" card adds at most one short skipped tour** to the current version's tour; if more were
  skipped, one line points to **Help & info**. Steps of older tours whose control no longer exists are left out.
- **The weather request also asks Open-Meteo for sunrise, sunset and the length of the day** (the same request, no
  extra connection); the **Day arc** clock uses them.
- **The widget library on small and portrait screens** shows the list first, and a tap opens the preview as a page of
  its own. The arrow keys move through the list and <kbd>Enter</kbd> adds the widget.
- **Wrong pairing attempts lock out the address that sent them** instead of everyone at once, with a limit for all
  addresses together as a backstop.
- **Uninstalling EmberDeck also removes the VPN firewall rule** if you created it.

### Fixed

- **The audio device widget cut off the second device** on smaller cards (community report). Rows are now compact
  one-liners, and when even those do not all fit, **+N more** (**+N weitere**) pages through the rest.
- **Settings:** the actions in the left column (for example **Quit EmberDeck**, **EmberDeck beenden**) wrap onto a
  second line instead of adding a small horizontal scrollbar in German.

### Documentation

- Both READMEs name the phone and tablet display (iPhone, iPad, Android) right in the opening text and under
  **Why EmberDeck**, and show a **Join our Discord** button below the download button.

## [0.33.1] - 2026-12-18

### Changed

- **The question "Support EmberDeck" comes once more, right after this update.** Whoever chose **No, thanks**
  (**Nein, danke**) in 0.33.0, in the question or on the installer's page, is asked once again; installations without
  a decision are asked as before. Nothing is sent before a **Yes**, and after this answer EmberDeck does not ask again.
  Whoever agreed is not asked (it stays yes), nor is whoever switched the usage numbers off in the settings or in
  0.32.0.
- **No "New in EmberDeck" card after this update:** only the question comes. The next version shows its card as
  always.
- After an answer to the question, the other cards wait until the short confirmation at the bottom has gone (7
  seconds), so nothing covers their buttons.

## [0.33.0] - 2026-12-18

### Added

- **"Support EmberDeck" on the installer's last page.** A new installation whose data folder holds no decision yet
  asks once whether EmberDeck may send the anonymous usage numbers: **No, thanks** (**Nein, danke**) or **Yes, happy to
  support** (**Ja, gerne unterstützen**), two equal buttons with nothing preselected. Both finish the installation and
  start EmberDeck as chosen; closing the window decides nothing, and EmberDeck then asks once at its first start.
- **A one-time question in EmberDeck** in the same design, for installations without a decision: existing ones after
  this update, and setups closed on the question. It comes after the first-run setup and its tour, before **New in
  EmberDeck**, and ends only with an answer; it never holds back an update and never appears on phones and tablets or
  in copies with their own data folder. Installations that counted automatically in 0.32.0 see a line saying so and
  that nothing is sent until they decide.
- **Community numbers** on the installer's page, in the question and under **Settings → Help & info → Usage numbers**
  (**Einstellungen → Hilfe & Info → Nutzungszahlen**): active installations in the last 30 days and how many are online
  right now (otherwise the last 7 days). Only installations that send usage numbers are counted. They are fetched
  without any ID, cookie or version and count nothing; without a connection a calm line says they cannot be reached.
- **Privacy details** behind **More about privacy** (**Mehr zum Datenschutz**) in all three places: what is sent, how
  an installation is recognised, when, how long it is kept, Cloudflare's part, how to withdraw and what the community
  numbers count, with a link to the full privacy policy. The exact consent text is kept in
  [docs/usage-consent-text.md](docs/usage-consent-text.md).
- **Withdrawing deletes the ID and asks for the entry to be deleted.** Switching **Send anonymous usage numbers**
  (**Anonyme Nutzungszahlen senden**) off stops at once (a message on its way is cancelled), deletes `usage-id` and
  asks the counting service once to delete this installation's entry; if that request does not arrive, the entry
  expires 31 days after its last message. Switching on again starts with a new ID.
- **A thank-you after "Yes" with the way to the community.** After **Yes, happy to support** the installer and the
  question in EmberDeck say thank you and offer **Go to the Discord server** (**Zum Discord-Server**). Opened from the
  installer, EmberDeck does not invite to the server again later; members are not invited at all.

### Changed

- **New in EmberDeck** (**Neu in EmberDeck**) is now a large card in the middle of the deck instead of the small card
  in the top right corner: the version's points in larger type, a dimmed deck behind it. As before it closes by itself
  after 25 seconds (it waits while the pointer or the focus is on it), and a tap beside it closes it like **Close**.
- The answers of the question become active after a moment (both together), so a double tap on whatever was in front
  of it can never answer it.
- With consent, EmberDeck sends its usage message every 30 minutes instead of every 10 (fewer requests); "online right
  now" in the community numbers means active in the last 40 minutes.

- **Download for Windows** in both READMEs and the getting-started guide now always fetches the newest setup
  (`releases/latest/download/EmberDeck-Setup.exe`) instead of a fixed version.
- **Anonymous usage numbers are now opt-in.** Nothing is sent and no installation ID exists until you agree. The
  automatic counting of 0.32.0 is not taken as consent, so existing installations are asked once; installations that
  had switched it off stay off and are not asked. The decision is kept on this PC in the file `usage-consent` (choice,
  consent text version, time, where it was made and the app version that asked), never in the profile, so switching or
  importing a profile or restoring a backup can never switch it on; the profile field `usageStats` of 0.32.0 is
  removed. Details in [docs/PRIVACY.md](docs/PRIVACY.md#anonymous-usage-numbers).

### Removed

- The switch **Send anonymous usage numbers** in the summary step of the first-run setup, and the line about the usage
  numbers on the **New in EmberDeck** card. The question has its own moment now, and the switch stays under
  **Settings → Help & info → Usage numbers**.

## [0.32.0] - 2026-12-18

### Added

- **Updates download in the background.** As soon as a newer version is known, EmberDeck downloads its installer,
  checksum list and signature in the background and checks them (again right before it runs); only then does the
  notice or the countdown appear, and installing starts without waiting for a download. Settings → Help & info →
  Updates shows the progress. A failed background download is retried quietly (after 30 minutes, then less often);
  **Update now** still works as before. Copies with their own data folder download nothing.
- **Anonymous usage numbers**, so the project can count active installations and versions without counting anyone
  twice. Every 10 minutes while EmberDeck runs it sends exactly a random installation ID (file `usage-id`, not derived
  from hardware or account) and the version to a small counter run by the project; no names, paths, widgets, games or
  settings, IP addresses are not stored, entries are deleted after 31 days. On by default and switchable off under
  **Settings → Help & info → Usage numbers** (**Einstellungen → Hilfe & Info → Nutzungszahlen**) and in the setup's
  summary step; switched off, it stays off on this PC even after a profile switch, a restored backup or an import.
  Nothing is sent before the what's-new card or the setup has told you, from portable or test copies
  with their own data folder, or from phones, tablets and the Android app. Details in
  [docs/PRIVACY.md](docs/PRIVACY.md#anonymous-usage-numbers).

### Changed

- **Updates can no longer be switched off.** The update mode **Off** was removed; profiles that had it (or the old
  "update check off") now use **Manual**. EmberDeck always checks GitHub shortly after start and about every 12 hours,
  and downloads a new version (about the size of the setup) by itself also in **Manual**, also on a metered
  connection. In **Automatic**, a short drop of the connection no longer brings up the full-screen download: it is
  retried quietly first.
- **Manual updates remind you at every start.** The notice **Update available** appears once the download is ready
  and comes back at each start of EmberDeck; **Later** hides it only until the next start instead of skipping that
  version for good.
- **Download for Windows in the README starts the download right away** instead of opening the release page, where
  many visitors did not find the right file. A short line under the button says what to do when SmartScreen warns
  (the setup is not code-signed yet) and links the release notes with all files. Releases now also carry
  `EmberDeck-Setup.exe`, the same installer under a fixed name; once a published release has it, the button always
  fetches the newest version.

## [0.31.1] - 2026-12-17

### Changed

- **Phones and tablets: Dim at night is now off by default**, also on existing devices once with this update (it had
  lowered the screen to 15 % every night on its own). Switch it on under **Devices & layouts → device → Standby → Dim
  at night** (**Geräte & Layouts → Gerät → Standby → Nacht abdunkeln**); once switched on again, it stays on.
- **Small music cards on phones and tablets have a visible "⋯" button** beside the title that opens the sheet with the
  queue, liked songs and the Spotify library (Spotify optional); tapping the title still works. The one-time hint now
  points to it. The PC's panel is unchanged.

### Fixed

- **Android app: the phone's own brightness works again at night.** **Dim at night** held the screen at a fixed 15 %
  and ignored the phone's brightness slider. The dimming is now a ceiling (never brighter than the phone is set to),
  and moving the phone's slider ends it at once. This needs app version 1.0.1: EmberDeck installs it the next time the
  phone is on the USB cable (with **Update the app automatically** on, the default); updates never come over the Wi-Fi.
- **Spotify on small music cards of phones and tablets:** the liked-songs heart, the next titles and the Spotify library in
  the title's sheet were missing when the first check of the Spotify account failed (the link was not open yet) or the
  player's id reached the device only as a handle. The check is repeated until the account answers, and the app's name
  also identifies Spotify.
- **Hardware card on phones and tablets** shows CPU, RAM and GPU again with their load bars (or graphs) and
  temperatures, as on the PC; 0.31.0 had turned them into tiles. On a small card the phone page steps the same look
  down to smaller levels instead of cutting or scrolling it; stale and failed readings stay visible.
- **No more "EmberDeck wurde nicht normal beendet" ("EmberDeck did not end normally") after a normal Windows
  shutdown, restart or sign-out.** Windows could end EmberDeck before it had finished closing, so the next start
  reported an unexpected end. EmberDeck now notes the normal end as soon as Windows announces it, and a normal
  shutdown recorded by Windows after the last run no longer counts as one. Real crashes and hangs are still reported.
- **Audio device card ("Audiogerät") without a scroll bar:** with two or more outputs a small card showed a vertical
  scroll bar. The list still scrolls by wheel, touch and keyboard; only the bar is hidden.

## [0.31.0] - 2026-12-16

### Added

- **EmberDeck app for Android** (part of the optional phone and tablet display): a small app of EmberDeck's own that
  shows the phone page full screen, without the browser's bars. It comes with EmberDeck, and EmberDeck installs it over
  the USB cable (adb) and opens it already paired: when the USB assistant reaches its step **EmberDeck app**
  (*EmberDeck-App*) with a phone that has no app, it installs the app by itself, once per phone (the phone may ask
  first; **Install app**, *App installieren*, tries again), and **Open and pair** (*Öffnen und koppeln*) starts it; the
  browser stays available as **Open in the browser instead** (*Stattdessen im Browser öffnen*). The app is one device
  for the cable and the Wi-Fi: on the cable it uses the cable, without it the PC's Wi-Fi address, with the same pairing.
  In the app the screen stays on while it shows the dashboard (over Wi-Fi too), the device's orientation is held by the
  app instead of a note to turn the phone, and **Dim at night** lowers the real brightness. When the PC cannot be
  reached, the app shows its own screen with the code `E-APP-UNREACHABLE` instead of a browser error page and tries
  again every 5 seconds. Needs Android 10 and Android System WebView 122 or later. **Tested in the Android emulator
  only:** not yet on a real phone, and not yet with Google Play Protect or makers' installation blocks (Samsung **Auto
  Blocker**, Xiaomi **Install via USB**). iPhone and iPad keep the Home Screen web app; everything else in this release
  is built to work the same there.
- **Update the app automatically** (*App automatisch aktualisieren*, on by default): when a phone is on the cable and
  its app is older than the one that comes with EmberDeck, EmberDeck installs the new version; a failed update of a
  version is tried once per phone, **Install app** tries again. The app is installed and updated **only over the USB
  cable**, never over the Wi-Fi; while automatic updates are on, a phone with an older app shows a note that plugging in
  the cable brings the update. The automatic update never installs a missing app; only the USB assistant's step does
  (see above). EmberDeck checks the app file against a checksum built into EmberDeck before every installation.
- **The app in the diagnosis:** **Not working?** (*Es klappt nicht?*) has **The EmberDeck app (Android)** (*Die
  EmberDeck-App (Android)*) with the app's codes (`E-APP-…`, for example a phone that does not allow installing over
  USB, Google Play Protect or another EmberDeck app with a different signature) and the steps for each, and on the cable
  three checks: **EmberDeck app on the phone** (*EmberDeck-App auf dem Handy*), **Last app installation** (*Letzte
  App-Installation*) and **App start** (*Start der App*). **Report a problem** (*Problem melden*) lists the app's state,
  the app and WebView versions and the codes – never serial numbers, models or names. The device bar and the device line
  show **App** for a device that uses it.
- **Rights in the installer:** a new installation with **Phone & tablet** or **Both** shows the page **What may a phone
  or tablet do?** (*Was darf ein Handy oder Tablet?*) with every right and **All data areas** (*Alle Datenbereiche*),
  everything checked; untick what a device should not do. The page says that the Wi-Fi connection is unencrypted, that
  the choice covers devices paired over Wi-Fi or the USB cable, and where to change it later (**Settings → Phone &
  tablet → Default rights for new devices**). Silent installations take
  `/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,data` (`view` for nothing); updates
  never ask or change it. A reinstall over kept EmberDeck data takes the choice as the default for new devices; devices
  that are already paired keep their rights.
- **Rights in the setup:** the phone and tablet part of the setup has the step **What may the device do?** (*Was darf
  das Gerät?*) after **Which device?** (*Welches Gerät?*); it sets the rights every newly paired device gets, starts
  from the installer's choice and, like the installer's page, says that the Wi-Fi connection is unencrypted.
- **Default rights for new devices** (*Standardrechte für neue Geräte*) under **Settings → Phone & tablet**: the rights
  the pairing window on the PC ticks first.
- **New rights and data areas:** **PC controls** (*PC-Steuerung*), **Control Discord** (*Discord bedienen*, for the
  optional Discord integration) and **AI approvals** (*KI-Freigaben*, for the optional Codex and Claude Code
  integrations), and the data areas **Steam friends** (*Steam-Freunde*) and **Windows** (*Fenster*,
  window titles). Each needs **Control** (*Bedienen*); switching one on switches **Control** on, and **View only** (*Nur
  ansehen*) switches all of them off.
- **PC controls from a phone or tablet:** with **PC controls**, a device changes the brightness of the PC's monitors,
  **Do not disturb**, the power plan and OLED protection, runs the kitchen timer and brings PC windows to the front
  (window titles only with the data area **Windows**). Every change shows a Windows notification **PC control from a
  device** (*PC-Steuerung vom Gerät*) naming the device (the brightness slider and the timer's **One more minute**,
  *Eine Minute mehr*, once per device and target within 30 seconds), and nothing changes while Windows is locked.
  Moving windows between monitors stays on the PC.
- **Brightness tile** (*Helligkeit*) for the **PC controls** widget: one slider per monitor (DDC/CI); a monitor that
  does not support DDC/CI says so.
- **Every shortcut from a phone:** with **Start programs and shortcuts** (*Programme und Shortcuts starten*, formerly
  *Programme starten*), a device starts every kind of saved shortcut tile – programs with arguments or another start
  folder, key combinations, scripts, action chains, Windows settings and imported entries – and the blocks of built
  widgets. Tiles marked **Confirm before running** (*Vor dem Ausführen bestätigen*) and imported ones ask on the device
  first, with the same details the PC's question shows. Network folders stay on the PC. Every start shows a notification
  **Started from a device** (*Vom Gerät gestartet*) on the PC first, also the smart home, audio profile, microphone and
  sleep timer blocks of built widgets (the microphone block says whether it mutes the microphone or switches it on;
  music keys act without one, like the music widget); nothing starts while Windows is locked.
- **Music on an idle phone card:** an idle media card on a device offers **Keep listening** (*Weiterhören*) and the PC's
  music apps (with **Start programs and shortcuts**).
- **Discord on a phone** (optional Discord integration): with **Control Discord**, the Discord card on a device
  switches the PC's microphone and sound, leaves the call and joins one of the voice channels you saved as favourites on
  the PC (press and hold a voice channel in the PC's Discord widget). With the direct controls, tap another person to
  mute them for you on the PC (Discord's local mute: the others still hear them; tap again to hear them) and tap
  yourself to mute the PC's microphone; the head line has the sound switch and a small red button to leave, and the
  notice after leaving offers **Rejoin** (*Wieder beitreten*), which the card keeps as a chip for about a minute.
  Outside a call the favourites are chips to join (a failed read of them says so). Tablets and roomy cards keep the
  buttons **Mute mic** (*Mikro stumm*), **Deafen** (*Ton aus*) and **Leave call** (*Gespräch verlassen*). Each action
  shows the notification **Discord from a device** (*Discord vom Gerät*) on the PC.
- **Notifications, Steam friends, usage limits and AI approvals on a phone:** with the data area **Notifications**
  (*Mitteilungen*) the notifications widget works on a device (title, text and source, read-only; texts with a path, an
  address or a token and every picture stay on the PC). **Steam friends** (optional, own Steam Web API key) shows who is
  online and what they play; with **Start programs and shortcuts** and **Games** a friend's chat or profile opens on the
  PC. **AI agents** now includes the 5-hour and weekly limits of Codex and Claude Code. With **AI approvals** (optional
  Codex or Claude Code integration) the agents card shows the open requests with the PC's summary and offers **Decline**
  (*Ablehnen*) and **Allow** (*Zulassen*): **Allow** only for commands, web pages and searches the device shows
  completely, armed after a moment, asked a second time for Claude sessions started outside EmberDeck, and only while
  the PC is unlocked; file changes, other tools, questions and "allow for this session" stay on the PC. Every answer
  from a device shows a notification on the PC.
- **Phone and tablet: every widget fits its card.** On a phone or tablet nothing is cut off and nothing scrolls inside a
  card any more: lists show whole entries page by page behind **+N** (shortcut tiles turn pages with dots), a flat card
  leaves out its title row, and what still does not fit becomes a little more compact. Cards on a device have a smallest
  size: the automatic layout moves what does not fit to the next page (a phone may get more pages than the PC), and the
  device centre's editor stops resizing there (**… does not fit any smaller on this device.**, *Kleiner passt „…“ auf
  diesem Gerät nicht.*).
- **Direct controls on phones and tablets** ("the thing itself is the button", part of the optional phone and tablet
  display): on a phone a card is controlled on its content – tap your own avatar to mute the PC's microphone, tap the
  cover to play or pause, drag on a lamp to dim it, turn the timer's ring. What does not fit a card becomes **+N** and
  opens a sheet with everything, the only part of a device's page that scrolls (from the bottom, as a side panel on a
  tablet held across); it closes with its close button, a tap beside it, Escape or the back button. Every gesture keeps
  a real button or slider for keyboards and screen readers and needs the same right as the button it stands for
  (without it, a tap says where to allow it; the device centre's preview never sends anything), and a one-time hint in
  the card explains it. The PC's panel is unchanged. Checked with automated tests and simulated touch, not yet with a
  finger on real phones and tablets. What each widget does: [Direct controls](docs/phone-and-tablet.md#direct-controls).
- **Controls** (*Bedienung*) per device, in the device centre under **Display** (*Anzeige*): **Automatic (by device)**
  (*Automatisch (nach Gerät)*, the default: phones use the direct controls, tablets the buttons as on the PC), **Direct
  (for small screens)** (*Direkt (für kleine Bildschirme)*) or **Buttons as on the PC** (*Knöpfe wie am PC*). A card
  too small for its buttons is always controlled directly, and on **Automatic** a very large phone card shows the
  buttons. The setting is stored with the device's layout, and the live preview shows it at once.
- **The widgets' direct controls:** Discord (see above); **Media** (tap the cover to play or pause, swipe across the
  card for the next or previous track, tap the title for a sheet with the timeline, shuffle and repeat where the player
  offers them and, with the optional Spotify connection, the heart, the queue and the library); **Volume** and **Audio
  mixer** (drag on a tile to set the volume, tap an app's symbol to mute it); **Mute mic** (the whole tile is the
  switch); **Audio device** (tap a device to make it the default, **+N** lists every output and microphone); **Home
  switches** (tap to switch, drag up or down to dim a light, move a cover or set a fan's speed or a player's volume,
  hold for details; thermostats stay read-only; optional Home Assistant); **PC controls** (drag on brightness or volume,
  tap **Do not disturb** or OLED protection, tap the power plan for the next one and hold it for **All power plans**,
  *Alle Energiepläne*; PC actions still ask first); **Timer** and the music sleep timer (turn the ring to set the
  minutes, tap the middle to start or pause); **Notes** (tap to read a note in full); **Checklist** (the entries that
  fit, the rest behind **+N**); **Hardware**, **Drives**, **Batteries**, **Network** and **Weather** (tap a value or an
  entry for its history or details); **News**, **Markets**, **GitHub** and **Games** (tap an entry for its details; a
  game starts with **Start programs and shortcuts**); **Clock & date**, **AI Center**, **Usage limits** and the game
  being played (tap for details); **Picture frame** (tap for the picture large, swipe for the next one); **Windows**
  (tap a window to bring it to the front on the PC); **Notifications**, **Steam friends** and **Calendar** (tap an entry
  for its full text or details). Checklists and notes stay read-only on a device: ticking off works on the PC (**Ticking
  off only works on the PC.**, *Abhaken geht nur am PC.*).
- **Audio island per device:** each phone or tablet shows or hides the audio island on its own, in the device centre
  under **Display** → **Audio island** (*Audio-Insel*): **Same as the PC** (*Wie am PC*, the default, follows **Settings
  → Appearance → Audio island**), **On** (*An*) or **Off** (*Aus*). With **Off** the strip above the cards folds away
  where nothing else is in it, which gives the cards more room.
- **Back button in the EmberDeck app:** it closes whatever is open on top of the page first – a sheet, a dialog such as
  the explanation of a widget that is not shared, the device sheet, the full text of an AI request or the opened audio
  island – and only when nothing is open does it show **Press back again to exit** (*Zum Beenden noch einmal drücken*).
  A page can never keep you in the app: after three presses that only closed something, without a touch in between,
  back offers to close the app. In a browser, back closes an open sheet first.

### Changed

- **Phones and tablets may do everything by default – also those already paired.** On the first start of this version
  EmberDeck gives every paired phone and tablet every right and every data area, once, and makes that the default for
  new devices. A Windows notification and a card in **Devices & layouts** (*Geräte & Layouts*) say so (**Phones and
  tablets may now do everything**, *Handys und Tablets dürfen jetzt alles*). Restrict a device under **Devices & layouts
  → device → Rights** (*Rechte*), and the default for new devices under **Settings → Phone & tablet → Default rights
  for new devices**. It happens once: restrictions you make afterwards stay through restarts and further updates. On a
  new installation the installer's choice is the default instead, and a reinstall over kept data takes it as the
  default for new devices while paired devices keep their rights. **Please note:** the Wi-Fi connection is unencrypted;
  with these rights, someone who can read **and** change your Wi-Fi traffic can trigger shortcuts, scripts, PC actions
  and AI approvals through it. Use it only in your own home network, restrict what a device does not need, or use the
  USB cable with the EmberDeck app.
- **One list of rights everywhere:** the pairing dialog on the PC, the device centre, the settings, the installer, the
  setup and the USB assistant use the same rights with the same words: **Control**, **Home Assistant scripts and
  scenes**, **Start programs and shortcuts**, **PC actions**, **PC controls**, **Control Discord**, **AI approvals** and
  the data areas. The pairing dialog lists every right, ticked from the default rights, so you can untick something
  before **Allow** (*Zulassen*); **Cancel** (*Abbrechen*) stays the default button. The device's **Rights** have **Allow
  everything** (*Alles erlauben*) and **View only** (*Nur ansehen*) on top.
- **No widget stays "PC only" on a device:** every dashboard widget works on a phone or tablet behind its right or data
  area; without it, the card says where on the PC to allow it (a widget that needs a data area and a right names both).
  Only what belongs to managing EmberDeck stays on the PC: settings, profile, credentials, updates, files, pairing and
  rights.
- **Customise layout follows how EmberDeck is used:** with a second screen, **Settings → Customise layout** opens the
  panel's layout editor as before. With **Phone & tablet** alone it is called **Customise phone layout**
  (*Handy-Layout anpassen*) and opens the device's editor in the device centre (an automatic layout is copied into pages
  of its own first; the PC's pages stay untouched). With **Both** it is called **Customise layout …** (*Layout anpassen
  …*) and asks **What do you want to customise?** (*Was möchtest du anpassen?*): the PC screen or a device. Without a
  paired device it says to pair one first.
- **Settings follow how EmberDeck is used:** with **Phone & tablet** alone, the panel-only options under **Settings →
  Display & devices** (dashboard monitor, full screen, hidden taskbar, mouse cursor, monitor brightness) are hidden with
  a note. Nothing is switched off or deleted; they are back with **Second screen** or **Both**.
- **The kitchen timer runs in EmberDeck itself:** the panel and every device show the same timer, it keeps running when
  the page reloads, and it still rings on the PC. A phone or tablet showing it shows the alarm as well (a tone only
  where the browser allows it, for example after touching the timer on an iPhone).
- **Do not disturb switched by the kitchen timer** is an automatic change and no longer appears as an undo step.
- **USB assistant: the app first.** On an Android phone the assistant's fourth step is the EmberDeck app; the page in
  the browser stays a choice. The switch in its last step is now **Start programs and shortcuts**.
- **USB cable in the browser: the address is now `http://127.0.0.1:47823`** instead of `http://localhost:47823` (see
  Security). **A phone paired in the browser over the USB cable before must pair once more:** for the browser the new
  address is a new page, and EmberDeck no longer loads the old one. Under **Settings → Phone & tablet → Over USB
  (Android)** use **Open the page on the phone and pair** (*Seite am Handy öffnen und koppeln*) or type
  `http://127.0.0.1:47823` on the phone, then remove the old device under **Devices & layouts → device → Remove device**
  (*Gerät entfernen*): its key stays in the browser under the old address, which no longer belongs to EmberDeck, so
  another app on the phone could read it there. The EmberDeck app and the Wi-Fi way are not affected.
- **Settings reopen where you left them:** closing and opening the settings again shows the last section (on small
  panels also the overview of tiles) at the same scroll position, instead of starting at the top each time. A touch or
  key while it scrolls back stops it, so nothing moves under your finger. It lasts until EmberDeck is closed. The tour,
  help links and **Report a problem** (*Problem melden*) still open their own section at the top.
- **Larger preview while editing a device layout:** in **Devices & layouts** (*Geräte & Layouts*) the preview gets the
  room while you edit: the device bar folds away behind the phone symbol at the start of the tools (**Devices**,
  *Geräte*; one tap opens it again), the tools stay in one row with **Done** (*Fertig*) at its end, the details column
  is narrower, and an upright phone has **Rotate**, **Size** and **Identify** beside it. At the window's first size an
  upright phone shows about twice as tall as before (266 → 520 pixels), a turned one about 1.5 times; in narrower
  windows the tools show their symbols only. Connection hints stay visible while editing.

### Fixed

- **Device centre readable in every theme:** a theme's scene (for example the honey sun and the bear's honey pot of
  **Honey bear**) showed through the device centre and made the device's name and status hard to read. The device
  centre now has a calm surface of its own; the scene stays behind it.
- **Discord card cut off on phones:** in a call the Discord card on a phone or tablet (especially a phone turned in a
  browser) used the panel's three rows, scrolled and was cut off. It now shows one head line and as many avatars as fit,
  with **+N** for the rest.
- **Placeholders cut off on phones:** a card that shows a placeholder instead of the widget (for example a right that is
  off) shows as much of it as fits, and a tap shows the whole text. A wide but flat media card keeps its title.
- **Phone and tablet page crashed with a card below its smallest size:** the page showed **The interface ran into an
  error** when a card stored smaller than its widget's smallest size sat next to another card in a full row (seen on an
  iPad turned sideways, with the **AI Center** card beside the Discord card). The grid now never makes such a card
  larger by itself.
- **Spotify connection failed without a reason** (optional Spotify integration): EmberDeck now names the likely cause –
  an unknown redirect address, an unknown client ID, an account that is not listed under **User Management**, an app
  owner without Premium, a port in use or no answer – and shows a checklist with the exact redirect address (with a copy
  button) and the start of the client ID. After 45 seconds without an answer it explains what Spotify's own error pages
  (“redirect_uri: Not matching configuration”, “INVALID_CLIENT”) mean. **Check Spotify settings**
  (*Spotify-Einstellungen prüfen*) runs the checks that need no sign-in. Spotify checks the redirect address only after
  you sign in, so EmberDeck cannot warn about it earlier.
- **“New in EmberDeck” cut off in a window that is not very tall:** after an update the card **New in EmberDeck**
  (*Neu in EmberDeck*) grew with its text over the dock and past the bottom edge of the window, so its main button
  (**Show what's new**, *Neuheiten zeigen*) was cut in half and could not be reached (seen at 1293 × 803). The card and
  the other small cards top right (tour offer, update notices, phone and tablet, community, Claude limits) now end above
  the dock at any window size: their text gets shorter and scrolls inside the card, the buttons always stay whole and
  wrap to a second row on a narrow window. The tour's card also stays inside a short window, with its text scrolling.

### Security

- **The app's trust boundary:** EmberDeck opens the app through an entrance that only the adb shell may start
  (protected by `android.permission.DUMP`); another app on the phone cannot hand it an address or a pairing code. On the
  cable the app gives the page its key only after EmberDeck proved, with this device's key, that it really is the PC on
  the other end, and it proves this again for every access to the key. After the cable was out or something else
  answered on it, the app clears its cache and the cable page's storage and restarts itself once before it uses the
  cable again. Without a pairing key the app uses the cable only for EmberDeck's own **Open and pair** from the PC, and
  only for as long as that pairing can take on the PC (about 4 minutes); otherwise it takes the PC's Wi-Fi address and
  the short code, or its set-up screen. Within those minutes the pairing page cannot prove who answers on the cable: if
  EmberDeck's cable rule ended meanwhile without unplugging (USB mode off, EmberDeck closed) and another app took the
  port, that app could plant its own key (threat model T32). The key lives only in the app's own storage, never in the
  page's storage; nothing of the app is backed up or moved to another phone. The app loads nothing but the PC's own
  page, refuses every service worker, and Safe Browsing lookups and WebView metrics are off. Its own screens let the
  display go off: **PC not reachable** (*PC nicht erreichbar*) keeps it on for 3 minutes, then the phone's screen
  timeout applies (a tap wakes it and the app connects again); the set-up screen and **Android System WebView is too
  old** never keep it on.
- **The USB forwarding listens on the phone itself only:** EmberDeck's `adb reverse` rule now listens on the phone's own
  `127.0.0.1`, so while the cable is in, other devices in the phone's Wi-Fi can no longer reach EmberDeck through the
  phone (before, they could, and could use up EmberDeck's limits for pairing attempts and the app's cable check; paired
  devices stayed protected by their keys). The browser on the cable uses `127.0.0.1` as well, so no other app on the
  phone can catch it on `localhost`. If a phone's Android tools cannot limit the forwarding this way, EmberDeck uses the
  ordinary forwarding and **Not working?** (*Es klappt nicht?*) says so: **USB forwarding also reachable from the
  phone's Wi-Fi** (*USB-Weiterleitung auch im WLAN des Handys erreichbar*). The rule's address was measured in the
  Android emulator with EmberDeck's own code; the whole USB mode with it and a real phone are not tried yet.
- **Open and pair loads its page fresh in the app:** if the app has used the cable before (for example for a page that
  another app put on the cable's port), it restarts itself once and empties its cache before it loads a new **Open and
  pair** (*Öffnen und koppeln*). The pairing page then comes through the cable as EmberDeck has just set it up – never
  over a connection or from a cached copy of a page that another app served there before.
- **The PC signs its greeting:** the phone page now trusts the PC's ready frame only with a code made with the device's
  key, and a bare "removed" or "wrong key" from the connection no longer deletes the pairing on the device unless the PC
  proved itself in that connection. A phone that meets an older EmberDeck reloads that PC's own page instead of trying
  again forever.
- **Devices start without the PC's question:** a device with **Start programs and shortcuts** starts scripts, key
  combinations, arguments and action chains without the confirmation dialog on the PC (marked and imported tiles ask on
  the device; the PC shows a notification before every start). The threat model describes this and the Wi-Fi risk of
  the new default rights ([threat model](docs/security/THREAT_MODEL.md), German).

## [0.30.0] - 2026-12-15

### Added

- **Finer grid: 24 columns** (*24 Spalten · sehr fein*) under **Settings → Pages & profiles → Grid**: 24 × 12 cells
  (12 × 24 in portrait), each half as wide and half as high, so widgets can be placed and sized in half steps. The clock,
  hardware, network, volume, mute mic and do not disturb cards can be lower than before. Switching converts the Start
  pages exactly, so they look the same until you change them; going back halves the places again and offers to fit
  widgets that would sit on half cells. **The update itself changes no existing dashboard**: pages stay in 12 × 6 until
  you choose 24 columns. Phone and tablet layouts made from such pages keep the finer grid.

- **Min/max temperature in the hardware widget:** **Show min/max temperature** (*Min/Max-Temperatur zeigen*, off by
  default) shows the lowest and highest value of each temperature since EmberDeck started, for example “↓ 38 · ↑ 81”,
  under the CPU and GPU temperature and under temperatures you picked yourself. **Reset min/max** (*Min/Max
  zurücksetzen*) in the widget's settings starts over. Phones and tablets show the same values.
- **Visualizer in the media widget and four styles:** the media widget can show the live spectrum behind its title and
  buttons while music plays (**Visualizer**, off by default), in the colours of the cover. Widget and media page offer
  **Bars** (*Säulen*), **Line** (*Linie*), **Blocks** (*Blöcke*) and **Wave** (*Welle*); the media page's style is set
  under **Settings → Fixed pages** and stays bars unless you change it. The live spectrum (media page, widget, audio
  island) now also runs with **Reduce motion** (*Bewegung reduzieren*); before, it stood still there.

### Changed

- **Automatic updates wait 3 hours instead of 24** after a release before they install (still after the 60-second
  notice and never during a game); **Update now** still installs at once.

### Fixed

- **Hardware widget on low cards:** CPU, GPU and RAM as a list (values or bars) lost their first row on a card too low
  for all three; they now scroll inside the card like sensors you picked. As tiles, the graph no longer pushes the
  temperature out of cards up to 150 pixels high.
- **Grid setting in English:** the choices under **Grid** were shown in German.
- **Discord widget stuck on “Discord refuses the saved access”** (*Discord lehnt den gespeicherten Zugang ab*): when
  Discord stopped accepting the access token EmberDeck had kept (optional Discord integration with your own
  application), every retry sent that same token again, so the message stayed until EmberDeck was restarted. EmberDeck
  now drops a refused token, fetches a new one and connects again by itself; the hint about another Discord account only
  appears when the new token is refused too.

## [0.29.0] - 2026-12-15

### Added

- **Phone and tablet: setup by device** (optional feature): the setup's phone and tablet part now starts with **Which
  device?** (*Welches Gerät?*: Android, iPhone or iPad). An Android device then picks **How to connect?** (*Wie
  verbinden?*: Wi-Fi, recommended, USB cable or both); the cable runs the USB assistant right inside the setup as
  **Connect by USB cable** (*Per USB-Kabel verbinden*). iPhone and iPad take the Wi-Fi way, and the chosen kind decides
  the preview size and the keep-awake tips instead of a guess from the device's name.
- **Phone and tablet: “Not working?”** (*Es klappt nicht?*): help on the PC for a device that does not connect, in
  **Settings → Phone & tablet**, the USB assistant, the pairing dialog, the device centre and on setup steps that do not
  get on. You choose the device, the connection and what the phone shows (for example **Black or empty screen**,
  *Schwarzer oder leerer Bildschirm*, or the code it names); EmberDeck then runs its checks and lists the steps in order,
  with a button where it can do a step itself. What the PC cannot see is marked **Please check** (*Bitte prüfen*).
- **Automatic checks on the PC** behind that help: the Windows network profile, EmberDeck's firewall rule (also a
  declined Windows prompt), Windows Firewall rules that block the port or block all incoming connections, another
  firewall product that is on, a virtual or VPN adapter and several networks, the port, whether the server answers at
  its own Wi-Fi address, the cable (adb, device, forwarding) and whether a phone's request reached the PC at all. They
  only read and change no setting.
- **The phone reports start errors to the PC:** a phone that could not start keeps the code (code, stage, time;
  nothing else) and sends it after its next successful sign-in. The device centre then says **A device recently did not
  get through. EmberDeck can check why.** (*Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es
  liegt.*).
- **Diagnostics view on the phone:** the page's address with `#diag`, or **Show diagnostics** (*Diagnose anzeigen*) on a
  start notice, shows the browser and its version, whether it is recent enough, secure context, cable or Wi-Fi, whether
  the PC's connection answers and the codes kept on the phone. It pairs nothing and sends nothing, and it also works on
  browsers too old for the dashboard.

### Changed

- **Report a problem** (*Problem melden*) now also covers the phone and tablet connection: the last opening over the
  cable, the server's refusals by code, the results of the checks and the phones' start reports, as fixed codes only.
- **A refused phone page explains itself:** a refusal of the page (403) and a wrong address (421) show a short page in
  German and English with a reason code instead of the browser's bare error page. It names no address, path or header.

### Fixed

- **Android over the USB cable no longer gets “403”:** Android's browsers report a page opened by another app (the
  assistant's link or a camera app's QR link) as coming from another site, and EmberDeck refused that. A real page
  navigation to the start address is now accepted; everything else keeps the strict same-origin check.
- **The phone page no longer stays black or empty:** it shows the logo and **Loading EmberDeck …** (*EmberDeck lädt …*)
  at once, on a dark background also with a browser's own dark mode, and a start that fails says so with a code and
  **Reload** (*Neu laden*): `E-BOOT-ERROR`, `E-BOOT-TIMEOUT` (after 15 seconds), `E-BROWSER-OLD`, `E-LOAD-TIMEOUT`,
  `E-LOAD-FAILED`, and `E-INIT-TIMEOUT` when the connection is up but the PC sends no data. If the phone does not reach
  the PC at all, only the browser's own page can show; **Not working?** on the PC finds that case.
- **The USB assistant confirms only a real arrival:** it no longer says the page is open as soon as Android takes the
  link. It waits until the page reached the PC and counts the phone as opened only once it pairs with that opening's own code. If nothing arrives, it
  says **Nothing from the phone reached the PC.** (*Vom Handy ist nichts am PC angekommen.*) and offers **Show the
  address to type** (*Adresse zum Abtippen anzeigen*); a refused page names its reason, and with several phones on the
  cable the address and short code stay in view.
- **White deck after a graphics driver reset:** after a driver reset or update (for example Win+Ctrl+Shift+B) the deck
  could stay white until EmberDeck was restarted. It now draws itself anew a moment later, a few times at most, so a
  driver that keeps resetting never makes it reload over and over.
- **The deck on the panel could go blank** (only the dark background, no dashboard) when another window was maximised,
  the auto-hidden Windows taskbar slid in on the main monitor, another program took the focus or laid its overlay over
  the whole desktop; it came back only while EmberDeck itself had the focus. The embedded browser no longer decides on its own that the deck is covered and stops
  drawing it.
- **No empty window on the main monitor at start:** a deck set to full screen on its panel (also after an update) is
  placed on the panel before it appears; if the panel is not connected, it waits in the notification area with the
  usual notice instead of showing a window first.
- **Two EmberDeck copies at once** (for example a test or portable copy with its own data folder in a window next to the
  installed deck on the panel) no longer get in each other's way: only the copy that is full screen on its panel sets a
  view's own brightness (DDC/CI), starts the Standby OLED protection, keeps the touch cursor and hides the panel's
  taskbar. A copy in a window no longer dims the main monitor, never blacks out the monitor another copy's deck is on,
  does not give back the taskbar setting the panel deck holds, and the focus is never handed between two copies. This
  also means: in window mode, views no longer set their own brightness and Standby no longer starts OLED protection by
  itself. A brightness chosen for the panel's view right at start is set as soon as the deck is on the panel.
- **CPU temperature after an update:** an update could leave the CPU sensor service stopped, and the dashboard only
  said the temperature was missing. The setup now starts the service again however it ends (an error, a cancel), tries
  a failing start up to three times and records a start that did not work for **Report a problem**. When the service
  is stopped, **Sensor status** says so and offers **Start service** (*Dienst starten*): Windows asks for administrator
  rights and starts exactly the EmberDeck service. The hint no longer claims the setup sets the service up by itself,
  and an installation just for you says that only the setup for all users installs it.

## [0.28.0] - 2026-12-14

### Added

- **Phone and tablet display (optional, off by default):** an iPhone, iPad or Android phone or tablet in your home
  network can show the EmberDeck dashboard, instead of or next to a second monitor. EmberDeck runs a small local
  server only on one private address of a real network adapter, only while Windows calls the network Private, behind
  a Windows Firewall rule (**EmberDeck Remote Display**) limited to the local subnet; when the PC's address changes, the
  server moves to the new one and says that paired devices need pairing again. Pairing uses a QR code (or a short code
  for the iPhone's Home Screen app) and a comparison code that you confirm in a dialog on the PC, in EmberDeck's dark
  look (system colours with a Windows contrast theme). A new device
  may only look (**View only**, *Nur ansehen*); **Control** (*Bedienen*), granted per device, allows music, volume,
  the audio device, the sleep timer and Home Assistant lights, switches, input switches, fans, covers and media players
  (scripts and scenes only with **Home Assistant scripts**, *Home-Assistant-Skripte*). **PC actions** (*PC-Aktionen*),
  a switch of its own per device (off by default, from **Control** on), lets the device use the **PC actions** widget
  (lock, displays off, sleep, hibernate, sign out, restart, shut down) with the same confirmations as on the panel and a
  notice on the PC naming the device, never more than Windows itself offers: also while Windows is locked, except sign
  out, and only lock and displays off while someone else may be using the PC. Turning off **Control** turns both own
  switches off for good. The power plan, brightness, OLED protection, do not disturb and thermostats are
  never operated from a device. Data areas per device: calendar, notes, photos, notifications and the Discord voice
  channel are off by default. A widget or button that a right or data area keeps from a device says **Not shared with
  this device** (*Für dieses Gerät nicht freigegeben*) and where to allow it ("… on the PC under Devices & layouts →
  the device's name → Data areas → …"), a widget that stays on the PC says why, and the device sheet shows the
  device's rights read only. If Safari leaves the live connection hanging, the page switches to a slower HTTP
  connection by itself. Links in widgets open in the phone's own browser;
  nothing is set up on a device (empty widgets say **Set up on the PC.**, *Am PC einrichten.*). The Wi-Fi connection
  is not encrypted, and the feature has not been tried on real phones and tablets yet. See
  [Phone and tablet display](docs/phone-and-tablet.md) for requirements and limits.
- **The setup asks how you want to use EmberDeck:** **Second screen** (*Zweiter Bildschirm*), **Phone & tablet**
  (*Handy & Tablet*) or **Both** (*Beides*), in the installer and as the first step of the first-run setup; for all
  users, the installer also creates the firewall rule if you choose a phone or tablet. The page says that the choice
  can be changed any time under **Settings → Display & devices**, and every way through the installer, also past a
  Smart App Control notice, shows it on a new installation. The first-run setup has matching steps (network check,
  pairing, preview in a device frame, keeping the screen awake). Uninstalling always removes the pairing data and the
  downloaded Android tools, and the firewall rule (for **Just for me** after a Windows prompt; if you decline, a message
  says that it stays and where to remove it).
- **Existing users decide for themselves:** after the update, a card **New: EmberDeck on a phone or tablet** (*Neu:
  EmberDeck auf Handy oder Tablet*) explains the feature until you answer it; nothing switches on by itself.
  **Set up** (*Einrichten*) runs only the phone and tablet steps of the setup (your profile is saved first, **Cancel**
  restores it); a template picked there becomes a layout for the phone or tablet and leaves your PC dashboard as it is.
  **Later** (*Später*) shows the card once more after 7 days, and **Later** on that card ends it; **Not interested**
  (*Kein Interesse*) hides it for good. Before it, the short tour of what's new (also in **Help & info**) points at
  **Settings → Phone & tablet**, **Display & devices** and the volume tile.
- **Device centre on the PC** (*Geräte & Layouts*): with **Phone & tablet** alone it is the PC window, with **Both** a
  large dialog. A live preview shows what a phone or tablet shows, in its real size inside a generic drawn phone
  or tablet (iOS style with a pill-shaped camera cut-out, Android style with a round camera hole, a neutral frame for a
  paired device of unknown platform) that turns with the device and keeps the dashboard clear of the drawn cut-out and
  bars. Per device: an automatic layout that follows your PC dashboard, with widgets you hide by tapping them in the
  preview; text size, orientation, automatic views, start page, dimming at night, a screensaver, pixel shift, **Rights**
  (*Rechte*) and **Data areas** (*Datenbereiche*), each one tap away from the top of the device's settings. **Preview
  without a device** shows typical phones and tablets before one is paired. Everything is stored on the PC.
- **On the phone or tablet itself:** a slim strip above the cards holds the connection dot and **Unencrypted
  (Wi-Fi)** (*Unverschlüsselt (WLAN)*), never on a card, and steps aside while a sheet or dialog is open; while music
  plays, the audio island sits in it as a small black capsule like a phone's own island (tap it for the title and, with
  **Control**, playback). **Orientation** (*Ausrichtung*) **Automatic** follows how the device is held and never takes
  the PC's orientation; with a fixed orientation, a device held the other way shows a note to turn it, where to change
  it on the PC and a hint about the rotation lock. Discord outside a call shows that it is connected, microphone and
  sound read only, and that a call appears once you join a voice channel on the PC. The **Audio device** (*Audiogerät*)
  card shows whole entries and pages through the rest with **+N more** (*+N weitere*).
- **A tour that fits the usage:** after the setup with **Phone & tablet**, the short tour explains the device centre
  (pairing, the live preview in its frame, customising and hiding widgets, rights and data areas, **Settings → Phone &
  tablet**) instead of the panel's menu bar and pages, which that window does not show; with **Both** it follows the
  panel's tour; for **Second screen** it stays as it was. **Help & info** lists the chapter **Phone & tablet**
  (*Handy & Tablet*) and, with **Phone & tablet** alone, no chapters about the panel's menu bar.
- **Android over USB (optional, off by default):** **Settings → Phone & tablet → Over USB (Android)** (*Per USB
  (Android)*) connects an Android phone or tablet through a USB cable (`adb reverse` to `localhost`) instead of the
  Wi-Fi; over the cable the page keeps the screen awake by itself. Switching on **Allow the USB connection**
  (*USB-Verbindung erlauben*) is the one click: a live assistant then finds `adb` (Android SDK, winget, scoop,
  Chocolatey, `PATH`) or, with your consent given by that switch, loads Google's Platform-Tools from `dl.google.com`
  (about 8 MB; size, checksum and Google's signature checked, pinned, removed with EmberDeck; never while the switch is
  off), waits for the phone on the cable (vendor hints, a driver hint after 20 seconds), asks you to allow it on the
  phone, opens the pairing page on the phone itself with a one-time code, and you confirm on the PC. The same assistant
  is in **Pair device → Over a USB cable (Android)** (*Gerät koppeln → Per USB-Kabel (Android)*). **Choose adb folder**
  (*adb-Ordner wählen*) moved under **Advanced** (*Erweitert*). Devices paired for wireless debugging are listed as
  **USB cable only.** (*Nur per USB-Kabel.*) and never forwarded. Pairing works while only the cable is ready.
- **Starting programs from a phone:** the device centre shows how a device is connected (**over USB**, *per USB*, or
  **Wi-Fi (unencrypted)**, *WLAN (unverschlüsselt)*) and has the level **Launch programs** (*Programme starten*), off
  by default; turning it on warns that the Wi-Fi connection is unencrypted. With it, over Wi-Fi as well as over the
  cable, the shortcut tiles and the game library on a phone start saved entries that the PC starts without asking,
  never while Windows is locked, with a notice on the PC; other tiles say **Only possible on the PC.** (*Nur am PC
  möglich.*). Not yet tried on real phones. See [Android over USB](docs/phone-and-tablet.md#android-over-usb).
- **Own layout per device, edited right in the preview:** **Customise** (*Anpassen*) copies what the device shows into
  pages of its own; then you move and resize widgets in the live preview and add widgets, change their settings and add
  or remove pages for that device only, with undo, redo and **Discard** (*Verwerfen*) as in the PC's layout editor.
  Your PC dashboard never changes. **Automatic again** (*Wieder automatisch*) saves your profile as an automatic
  profile backup first (the newest five are kept) and offers undo; **New from the PC** (*Neu vom PC*) offers widgets
  added on the PC once (**add** · **ignore**); **Copy layout from …** (*Layout übernehmen von …*) copies the pages of
  another device layout; a layout no device uses can be deleted (with undo).
- **Problem report:** with the phone and tablet display, a report has a section **Phone & tablet** with fixed words
  and counts only (for example usage, kind of binding, state and reason, firewall rule, network category, USB and `adb`
  state, devices per right, connected devices and layouts), never addresses, ports, adapter or device names, serial
  numbers, codes or layout names.

### Changed

- **Weather switch in the setup and in Settings → Weather:** both have the same switch **Show weather** (*Wetter
  anzeigen*, before **Fetch weather**, *Wetter abrufen*, which stayed locked without a place); the place search and the
  unit (in the settings also the coordinates) appear once it is on. Choosing or typing a place no longer switches the
  weather on by itself, and the switch says whether the weather is off, on for a place, or still waiting for one.
  Weather that is on stays on after the update.
- **Setup, step Connections:** the cards share one grid: rows of the same height (while a guide is open, every card
  keeps its own height), and a card left alone in the last row takes the full width. Coordinates are only in
  **Settings → Weather**.
- **Volume tile** (*Lautstärke*): sets the volume itself. Tap or drag its bar, on wider tiles also **−** and **+**
  (5 % steps); a change unmutes a muted output, as in Windows. Its name still opens the mixer. On a phone or tablet the
  name and **+N** on the audio mixer open the mixer as a list, the mixer's single strip is compact, and changing a
  volume needs **Control** (*Bedienen*): with **View only** the tile and the mixer show the levels with a lock and a
  touch says where to allow it (also in the device centre's preview); scrolling over a bar changes nothing. The
  hardware card on a phone or tablet now shows the same as the preview (model names, RAM in use); drive names, the
  Wi-Fi name and the names of battery devices are never sent to a device (its batteries card names them by their
  kind, such as **Mouse**, *Maus*, or **Headset**).
- The settings area **Windows & monitor** is now **Display & devices** (*Anzeige & Geräte*) and has the choice
  **Show EmberDeck on** (*EmberDeck zeigen auf*): second screen, phone and tablet, or both. The new area **Phone &
  tablet** (*Handy & Tablet*) manages the server and paired devices; the menu of the notification area icon has
  **Phone & tablet**, **Pair a device…** and **Devices & layouts…**.
- **Privacy:** the statement "There is no EmberDeck server" now reads "no EmberDeck server on the internet; an
  optional local server in your own network, off by default". The server settings and the pairing data are
  never part of the profile, exports, backups or reports; device layouts (no secrets) are, and can be exported.
- **Window mode has a real Windows title bar:** when EmberDeck does not run full screen on a chosen screen (the setup
  before a screen is chosen, **Phone & tablet** with the device centre, or full screen switched off), the window has the
  normal dark Windows title bar to move, minimise, maximise and close it, instead of a thin strip at the top.
  Full screen on the panel stays without a title bar and starts there directly, as before. With **Phone & tablet** or
  **Both**, the close button only hides the window and the server keeps running in the notification area (a Windows
  notification says so once); quit with **Quit EmberDeck** (*EmberDeck beenden*) in the icon's menu.

### Fixed

- **Claude Code (optional), approvals of external sessions:** an answer given on the panel right after the card
  appeared could get lost on a busy PC; Claude then asked in its own dialog. EmberDeck now confirms the request to
  Claude before it shows the card.

## [0.27.0] - 2026-12-13

### Added

- **Settings → Report a problem** (*Problem melden*): pick what it is about and say in one line what happened.
  EmberDeck checks known causes on your PC and in its own state (for example Smart App Control blocking it, a refused
  Home Assistant token, a missing screen, an outdated WebView2, a crash after a graphics driver error) and offers the
  fix. If that does not help, it creates a text report for the Discord bug forum or a GitHub issue: a short summary that
  fits one Discord message, the details below, saved to **Downloads** and shown in Explorer. Nothing is uploaded.
- The report contains no personal data: it is built from fixed fields, never from foreign error texts; user name, PC
  name, paths, addresses, device, media and account names and tokens are replaced, and the preview shows every line.
- **Report a problem** in the menu of EmberDeck's icon next to the clock saves a report even when the interface does not
  respond. Error messages of actions you started have a **Create report** button.
- **Detailed log for the next session** (*Ausführliches Protokoll für die nächste Sitzung*) under Report a problem helps
  with rare errors and switches itself off after that session, at the latest after 24 hours.
- After an unexpected end, EmberDeck tells a crash of its own from Windows going off (for example a power cut) and
  points to Report a problem. It notices when its interface does not respond for 5 seconds or more.
- **New in EmberDeck** closes by itself after 25 seconds, as with **Close**: a thin line along its bottom edge runs out
  instead of a countdown, and it waits while you point at or focus the card. With reduced motion the line jumps in steps.

### Changed

- **Reduce motion is on by default:** new installations, **Reset everything and set up again** and the setup start
  without particles, touch feedback and animations; this update switches it on once for existing profiles. To get the
  motion back, switch off **Settings → Appearance → Reduce motion**, tap **Turn motion on** under **Settings →
  Themes**, or pick a level under **Animations** in the setup. Switched off, it stays off.
- With reduced motion, buttons light up while pressed instead of shrinking, and Standby still moves its content a few
  pixels every minute against burn-in (it jumps instead of gliding).
- **Settings → Automatic modes** opens your **Audio profiles**, and **Settings → Integrations** the **Game library**.
- The diagnostic report, the system overview and **Open log** moved from **Help & info** to **Report a problem**;
  **Save diagnostic report** (Security & compatibility) now saves the text report to **Downloads**.
- The log keeps at most 20 lines per area and minute (more are counted) and deletes log files older than 14 days.

### Fixed

- **Home Assistant (optional):** since 0.26.0 Home Assistant refused EmberDeck's live subscription (its message numbers
  have to count upwards), so the connection started again about every half minute and switches briefly showed "not
  connected". Live updates now stay connected; if Home Assistant refuses a subscription, the log names its error code.
- 0.26.0 came without a tour of what's new. Updating from 0.26.0 or older now offers it, and **Help & info** repeats it:
  settings groups and search, **Quit EmberDeck** asking first, own triggers, audio profiles, **Leave out personal data**,
  Home Assistant over HTTPS (optional) and **Remove EmberDeck completely**.
- The tour card goes beside a tall highlighted area, such as the settings' section list, instead of covering it.
- **Panel brightness per view:** a view with its own brightness (for example Standby at 40 %) left the panel that dark.
  The brightness from before now comes back when such a view ends, also after quitting, a crash or the PC's sleep; a
  brightness you changed yourself in the meantime stays. The choice **Do not change** is now called **As before**.
- **CPU temperature:** an impossible value (0 °C or below, above 125 °C), also from the EmberDeck service, now shows as
  missing with its reason instead of "0 °C"; the first Ryzen X models show the die temperature instead of Tctl.
- Options only found in the AI Center are also under **Settings → AI agents** (optional Claude Code), found by search.
- The settings search finds options of single cards and opens that card's settings; card style, fonts and menu bar
  hits open the right section again.
- Claude limits (optional Claude Code): the widget and the AI Center say when the automatic refresh is off, with a
  way to switch it on; profiles from before 0.26.0 get a one-time card about it. It stays off by default.
- **Help & info** and the setup showed a paused Codex (optional) as not connected while the AI Center showed it ready.
- **Claude Code (optional):** multiple-choice questions from Claude only showed that Claude was waiting. The panel now
  shows every question with all options and their descriptions and sends your choice back to Claude; terminal and IDE
  sessions can still be answered in the terminal.

### Security

- The self-test (`--self-test`) no longer keeps error messages of Windows or other programs, device ids, titles or
  account details; failed checks keep only the error type and code.

## [0.26.0] - 2026-12-12

A quality release. Saving, importing, switching profiles and quitting are much safer, EmberDeck does far less work in
the background, updates and the setup are better protected, and touch, keyboard and screen readers work better
throughout. New on top: audio profiles, own triggers for automatic views and finer Home Assistant control (optional).

### Added

- **Audio profiles:** save devices and volumes in the **Mixer**; apply them by tap, with a view, a button or a shortcut.
- **Own triggers for automatic views:** programs in the foreground or a daily time window, also past midnight.
- **Home Assistant (optional):** finer control of lights, fans, covers, thermostats and players; never locks or gates.
- **Home Assistant (optional):** HTTPS with its own certificate, trusted only after you compared its fingerprint.
- **Spotify (optional):** open a playlist and play it from any song, or **Play all**.
- **Discord (optional):** volume for your microphone and speakers, and volume and mute for each member of a call.
- **Usage limits** of Codex and Claude Code (optional) forecast whether they last until the reset.
- **Claude Code (optional):** answer approvals of terminal and IDE sessions on the panel (off by default).
- **Remove EmberDeck completely** (Help & info) undoes its Windows changes and deletes chosen data only once it is gone.
- **Profile export:** **Leave out personal data** (on by default) makes a file you can share; off, it is a full backup.
- **Edit mode:** **Position and size** without dragging, **Discard** for the session; portrait lists hidden widgets.
- **Media view:** choose which player to show and control when several play at once.
- **Widget builder:** **Import** shows what a file contains and does before loading it and refuses suspicious files.
- **Batteries:** a list of wireless Razer mice (read-only; not yet tried with a real Razer mouse).
- **Help & info:** **Copy report** and **Open log**; after an unexpected end, the next start says so once.
- A failed save stays marked and is retried; the recovery dialog also offers the previous file and your other profiles.
- Also new: a **Ping target**, more shortcut keys, own Wallpaper Engine projects, Twelve Data credits on **Markets**.
- Contrast themes outline level bars and mark switches that are on; new profiles follow Windows' animation and clock.
- The setup warns when touch is mapped to another screen; the settings search finds many more settings.
- AI Center (optional Claude Code): refresh limits automatically and report every answer, both off by default.

### Changed

- **Much less background load:** hidden or with the screens off, EmberDeck updates every 10 s instead of 2 and rests.
- Sensors, drives, network, Discord and AI agents are read often only while shown; FPS only in games and full screen.
- Only changed widgets are redrawn; theme motion pauses on battery, in games and when idle; slow PCs use simple glass.
- Audio changes made outside EmberDeck show at once; the **Mixer** lists apps on other outputs with their device.
- **One rule for deleting:** what cannot be undone asks in a small window first; what can be undone offers **Undo**.
- **Quit EmberDeck**, deleting a profile and removing widgets or pages with content now ask first.
- Approval dialogs (optional Codex, Claude Code) start on **Decline**; **Allow** only works after one second.
- Widget settings apply while you change them; **Apply** is now **Done**, and closing the window keeps the changes.
- **Settings** come in five groups with the search in the title bar; widget settings show their own options first.
- Profiles from newer versions open (unknown parts left out); imports keep this PC's monitor, hotkeys and weather place.
- Restores, resets and new setups first keep the current state as an automatic profile; restores offer **Undo**.
- Automatic updates install at the earliest 24 hours after a release; **Update now** still installs at once.
- A failed update is reported and not retried by itself (**Update now** repairs it); failed checks retry sooner.
- The setup no longer installs on Windows on ARM (EmberDeck is built for x64) and says so beforehand.
- Uninstalling always removes the Claude Code hooks; EmberDeck gives the taskbar setting back whenever it closes.
- Home Assistant (optional) accepts local names such as `.lan` and names the cause when a connection fails.
- Game artwork comes from Steam's own pictures first; SteamGridDB (optional) is asked only for the rest.
- Widgets keep their last values with their time when a refresh fails, instead of an error message.
- **Weather:** more precise conditions with day and night symbols; the position goes out rounded to about 1 km.
- Claude Code (optional): the usage check runs by itself only when switched on; tools no longer wait for hooks.
- Claude Code (optional): when EmberDeck does not answer in time, a terminal session asks in the terminal instead.
- File approvals of Codex and Claude Code (optional) show the changed lines, old in red and new in green.
- Messages stack up to three with a counter; banners have an **X** and wait while you point at them.
- Readability: no widget text below 12 px, 44 px touch targets and secondary text at 4.5:1 in every theme.
- **Enable FPS** (just for you) explains the Windows group first and reports whether it really worked.
- Suggested hotkeys are now Ctrl+Alt+Shift+M and +E; recording warns when Ctrl+Alt would block an AltGr character.
- The log and diagnostic report say where errors happened, count repeats and leave out paths, names and tokens.
- Development: new start parameter `--no-agents` (connects no Codex or Claude); host tests never touch your profile.

### Fixed

- Changes made just before quitting, an update or a Windows restart are saved; a power cut no longer empties a profile.
- A failed start, profile switch or import no longer overwrites a profile; an unreadable profile file is kept.
- Switching profiles no longer deletes other profiles' backgrounds; large icons no longer stop all saving.
- A crashed embedded browser or one failing widget no longer leaves the deck empty; both recover by themselves.
- A failing or hanging part (drive, sensors, storage) no longer freezes or throws away the whole update.
- Start problems (missing WebView2, files or write access) are named instead of an empty window or hidden process.
- Tapping the deck no longer takes a game's focus; shortcut keys reach the program in front, asking once per run.
- Full screen fits small, portrait and bar panels; a panel on another port is found; the taskbar hides only there.
- After standby EmberDeck renews its mouse hook and frame-rate measurement and reloads a frozen interface.
- **Mute mic** also mutes a separate call microphone; choosing an audio device checks that Windows applied it.
- Windows and guide pages keep Tab inside, choice buttons take arrow keys, and colours and buttons have names.
- German leftovers in the English interface, decimal points in the German one and hard-to-read light-theme text.
- Cut-off content on small and portrait screens: Media and Discord Stream views, PC controls, mixer, AI Center.
- **Calendar**, **Weather**, **News**, **GitHub** and **Markets**: wrong days, broken cards and missing or stale data.
- A **Timer** reports its end on time whatever is shown; sensor warnings no longer flood the notifications.
- Game library: different games with similar names were merged; guessed start files now ask before they start.
- **Batteries** keep a chosen controller after a restart and no longer merge two equal devices into one.
- Home Assistant (optional): a damaged settings file, a huge installation or a non-admin token no longer block it.
- Spotify and Discord (optional): repeated error messages, double token renewals and a pop-out stuck on top.
- Codex and Claude Code (optional): hooks run on Windows' default policy; a retrying Codex task is no longer stopped.
- Updates and setup: **Cancel** works, only this installation is closed, EmberDeck restarts as you, never mid-game.
- Online services work behind a proxy; hostile feeds and huge pictures no longer freeze EmberDeck or eat memory.

### Security

- The dashboard's internal picture addresses never leave EmberDeck as a name lookup in your network.
- Background Claude Code tasks (optional) decline a tool request EmberDeck cannot answer instead of running it.
- Setup and updates: the downloaded installer and the elevated installer's folders are locked against other programs.
- The PawnIO driver installer runs from a protected folder after its checksum check; signers are checked exactly.
- Online answers and downloads have size limits; no service can make EmberDeck keep more than 16 MB of one answer.
- Home network protection also catches IPv6 forms of local IPv4 addresses; Discord pictures load only from public hosts.
- Wallpaper Engine web backgrounds stay offline unless you allow it; imported home network feeds wait for your OK.
- Shortcut confirmations show program, full path and arguments with hidden characters marked; imported games ask once.
- Release builds ignore `WEBVIEW2_*` settings and `--self-test`; icons are never read from network paths.
- The service answers FPS requests only for your own session; credentials use names the uninstaller always removes.
- Waiting approvals are stored as a short summary; only the three newest backups of Claude's settings file are kept.
- The updater will also require the same publisher's Windows signature once EmberDeck is code-signed (not yet).

## [0.25.2] - 2026-12-12

### Fixed

- On narrow cards (portrait panels, high scaling) the Media widget's buttons ran past the card's edge, and in the
  English interface the timer kept its "+1 minute" button on small cards: two rules that make room only worked with
  the German button names. They now work in every language, and narrow media cards keep play, next and the heart.
- Small, narrow or flat screens (portrait panels, bar panels, high Windows scaling): the menu bar shows only its icons
  when not every name fits (instead of "Vi…" or names on two lines); the weather temperature, the next appointment,
  the picture frame's start text, the Discord call time and the quick-join hint are no longer cut off. Checked for every
  dashboard template and view on 24 screens from 480 × 800 to 3840 × 2160 at 100-250 % scaling, in English and German.
- The deck could stick out of its screen, for example cut off on the right on a portrait 1080 × 1920 panel. When the
  panel uses a different Windows scaling than the main monitor, Windows resized the window during the move onto it.
  EmberDeck now checks that it covers exactly its panel after placing itself, right after Windows reports a new
  scaling or resolution, and every two seconds as a safety net, and puts itself back. If Windows does not accept the
  size, it stops trying until the monitors change instead of fighting Windows. Reported in the community.
- Media view: a long song title pushed the play controls below the edge of the player card. The title now also
  follows the card's height, uses two lines where there is room and one line with "…" otherwise; the controls always
  stay inside the card.
- Spotify: **Liked songs** and **Recently played** only said "Spotify is not reachable right now". Spotify had blocked
  these parts of the library for the app for about 12 hours, because EmberDeck checked whether the playing song is a
  liked one with every player refresh (every 15-30 s, all day). The check now happens once per song (again after 10
  minutes), library lists are kept for a minute instead of being asked for on every tab change, and during a pause
  EmberDeck no longer asks Spotify at all. The library names the real reason and until when Spotify pauses, and shows
  the last list it loaded meanwhile.

## [0.25.1] - 2026-12-11

### Fixed

- The tour of what's new could get stuck on its last step: the whole screen went dark and nothing could be tapped, so
  EmberDeck had to be restarted. The step's card was placed off screen when the highlighted entry ("Help & info" at
  the end of the settings list) was scrolled out of view. The card now always stays on screen and the highlighted
  entry is scrolled into view. The 0.25 tour is offered again with this version.

## [0.25.0] - 2026-12-11

### Added

- **Model names in the hardware widget:** CPU, GPU and RAM show what they are, for example "Ryzen 7 7800X3D",
  "RTX 4070" or "32 GB DDR5-6000". Smaller cards shorten the name by whole words, the smallest show CPU, GPU and RAM.
  Read locally (registry and Windows' memory information); switch it off with **Show model names** (**Modellnamen
  zeigen**) in the widget settings. Wished for in the community.
- **Standby can turn on OLED protection:** **Also turn on OLED protection** (**Auch OLED-Schutz einschalten**) under
  Settings → Automatic modes → Standby, off by default. It does not start while music or a video plays, while a game or
  another full-screen app is open, or while the Gaming, Media or Discord view applies; any input ends it.
- **Flat dark theme** (**Schlicht**): near-black cards with a thin border, one orange accent, a black background and
  no glass, particles or decoration. Wished for in the community.
- **The audio island can be switched off:** **Settings → Appearance → Audio island** (**Audio-Insel**), for people who
  already run their own dynamic island. Wished for in the community.

### Changed

- OLED protection: **End OLED protection** (**OLED-Schutz beenden**) above the menu bar is now only the fallback when
  the page has no OLED tile, and it never covers dialogs or the settings. The hint on the black screen stays visible
  the whole time, dim and slowly drifting so nothing burns in, and brighter while the mouse moves.

### Fixed

- **Epic Games:** since Epic's new launcher, Epic games such as Fortnite were missing from the game library and could
  not be started (a game still listed disappeared with "Game not found"). EmberDeck now reads the new launcher's own
  files as well as the classic ones and starts games with the full app ID the new launcher expects.
- Tapping the touch panel no longer pulls the mouse cursor away from the main monitor. Before, it jumped onto the panel
  and came back invisible; now touches on the deck do not move it at all, and where it still has to be moved back it
  stays visible (**Mouse cursor stays on the main monitor**, on by default).
- Spotify: a song tapped in **Liked songs** played alone; it now plays on with the songs after it, like in the Spotify
  app.
- Since 0.24.0, Discord's local connection was refused when EmberDeck **and** Discord both ran with admin rights (0.23
  accepted it). The check now accepts a connection that belongs to your Windows account or to EmberDeck's own
  rights, so both the normal case after an update and this one work.

## [0.24.0] - 2026-12-11

### Added

- **Tour of what's new after an update.** For a version that adds something or moves a menu, the **New in EmberDeck**
  card offers **Show what's new**: a short tour points at the new places on the dashboard. Versions with fixes only have
  no tour, and skipped versions are shown together. **Settings → Help & info → Tour of what's new** repeats it.
- **Spotify on the Media widget**, where it fits: with the optional Spotify connection the card shows the heart from
  240 px width, a button for the Spotify library (queue, playlists, liked songs, devices) from 320 px, and large cards
  the next three tracks. Before, these were only in the media view.
- **Discord text channels can be turned on in the Discord view** with **Turn on text channels**, instead of only in
  the settings.
- **Help & info** lists the optional online services (Spotify, GitHub, markets, Steam friends) in the status check.

### Changed

- **Connected integrations look connected.** A saved key or token is now a row saying what is saved, with **Replace**
  and **Remove**, instead of an empty input field. Home Assistant shows **Home Assistant is connected** with its
  address and **Change connection** / **Disconnect**; SteamGridDB, the Discord application and Spotify show their state
  the same way.
- **Calmer theme motion, much less load.** The background scene, particles and mascot move at 24 frames per second
  instead of the display's rate; at that rate every frame repainted and blurred the whole dashboard behind the glass
  cards. Measured on the reference PC in a 3440 × 1440 window: interface and GPU process from about 75 % to about 21 %
  of a CPU core each when idle, and from 85 % / 75 % to about 22 % / 20 % while music plays (four-minute average).
  The interface's memory stayed level during that test instead of growing about 7 MB a minute.
- **Album covers are sent once.** The dashboard gets a short local address for the cover instead of the picture
  (about 140 KB) inside every media update, which happened several times a minute and twice per change. Measured while
  music played: from about 1.3 MB to about 1 KB of media updates per 12 seconds.
- Every slow part of the regular update (sensors, media, game detection, activity) has a time limit; a part that
  hangs keeps its last value and is written to the log instead of stopping the whole update.
- Discord text channels get more room in the Discord view when they are on, and long channel and server names stay on
  one line.

### Fixed

- **"Windows data is out of date. Checking the connection." stayed for good** after a single gap of more than 12
  seconds, even when data flowed again; it now disappears with the next update.
- A Windows media session that stopped answering (seen with Spotify) froze the whole update and the media buttons
  ("Windows action did not answer in time"); every media request now gives up after 3 seconds and the next one starts
  afresh.
- Connecting Spotify ended with "Windows action did not answer in time" when the sign-in in the browser took longer
  than 90 seconds, although EmberDeck still finished it in the background.
- Spotify messages showed broken umlauts ("UngÃ¼ltige …") and were not translated into English.
- **Discord disappeared after an update** and came back only with the next start: while EmberDeck ran with admin
  rights, the check that Discord's local connection belongs to your Windows account compared it with the
  Administrators group and refused it. It now compares with your account itself.
- Discord text channels: a server or channel list that failed once (for example right after turning text channels on,
  while Discord signs in again) stayed empty for good; it is now asked for again, with **Try again** for channels. The
  message for switched-off text channels pointed to "the Discord settings" instead of EmberDeck's integrations.

## [0.23.0] - 2026-12-11

### Added

- **The Discord community in the app.** **Settings → Help & info → Community** and the guide pages for the optional
  integrations open the optional EmberDeck server on Discord. A few days after the setup, a small card offers it once:
  **Go to the Discord server** or **I'm already in** ends it, **Later** brings it back one last time after two weeks.
  With the optional Discord connection set up, EmberDeck checks on your PC whether your account is already on the
  server and then never shows the card; nothing is sent anywhere for this.
- **Ten new widgets.** **Notes** (several notes, saved as you type, tick boxes with `- [ ]`), **Checklist** (several
  lists, reorder, progress bar), **Picture frame** (a folder or single pictures as a slideshow with fade, slide or
  zoom; the pictures stay where they are), **Drives** (usage, NVMe/SSD/HDD/USB, read and write speed, health, and
  temperature and remaining life where the sensor reader provides them, with a warning threshold), **Batteries**
  (wireless mice, keyboards, headsets and controllers, with a low-battery notice), **Power plan**, **News** (your own
  RSS and Atom feeds as a list, cards or ticker), **Markets** (cryptocurrencies and, with a free key, shares, ETFs and
  indices, with history and price alerts; for watching only), **GitHub** and **Steam friends**. All of them come in
  small, medium, wide and tall sizes and in every theme.
- **Analog clock:** the **Clock** widget can show a dial (classic, plain, ring or dots; all, four or no numbers;
  classic, slim or bold hands; optional second hand). Every clock, digital or analog, can show its own time zone with
  a place name, so several clocks make a world clock.
- **Music sleep timer** in the media view and as a mode of the **Timer** widget: 15, 30, 45, 60 or 90 minutes, an own
  duration or
  **After this track**, pause, **10 minutes longer**, stop, and **Fade out slowly** in the last minute (the volume is
  restored afterwards). Works with every player that Windows' media controls reach.
- **Power plans:** see and switch Windows power plans in the **Power plan** widget and as a tile in the PC controls;
  plans you create in Windows appear automatically.
- **Wireless device batteries** from Bluetooth (the level Windows shows), controllers, Logitech receivers and cables
  (HID++) and the PC's own battery. Devices that do not report a level are listed as not readable instead of getting
  an estimated value.
- **Game library:** **Library** in the Gaming view and on the **Games** widget opens a full library with GOG, EA app,
  Ubisoft Connect, Battle.net, Rockstar Games and games from the Windows games list next to Steam and Epic Games.
  Search, filters, sorting, grouping by launcher, favourites, renaming and hiding, duplicates merged, and **Add a game
  yourself** by EXE or a one-time search of one folder. With the optional Steam key, owned but not installed Steam
  games appear with **Install**.
- **Optional online services** under **Settings → Integrations → Online services (optional)**: GitHub (public
  repositories without an account, optional token), CoinGecko and Twelve Data keys, Steam Web API key, Spotify (own
  app, PKCE sign-in) and Discord text channels (read-only). Keys and tokens are stored in the Windows Credential
  Manager and can be removed at any time. See [optional integrations](docs/integrations.md).
- **Spotify library** in the media view with the optional Spotify connection: queue, playlists, liked songs (add and
  remove), last played, search and playback device. The media view keeps working without Spotify.
- **Discord text channels (optional, read-only):** servers, text channels, the latest messages, live updates and
  mentions in the Discord Stream view. Writing stays in Discord; **Reply in Discord** opens the channel there.
- **Feedback from the app:** **Settings → Help & info → Report a bug or request a feature** fills EmberDeck's own
  issue forms with a preview; without a GitHub token it opens GitHub's form in the browser.
- **Everyday** template with analog clock, notes, checklist, picture frame, drives and batteries.
- New hotkey actions **Sleep timer 30 minutes on/off** and **Next power plan**; the widget builder gets **System**
  values (drive usage and free space, battery level, power plan, sleep timer); the settings and widget search know the
  new widgets.
- **Set up on the card:** the **Markets**, **GitHub** and **News** widgets offer **Choose markets**, **Add
  repository** and **Add feed** right on the card (also when empty), without edit mode. The symbol search shows
  results while you type, each with its current price and change, and the chosen symbols with their prices. A new
  GitHub widget starts with EmberDeck's own repository.
- **Liked songs in the player:** with the optional Spotify connection, a heart next to the playing Spotify track in
  the Media view and on the **Media** widget adds it to or removes it from your liked songs; the liked list in the
  Spotify library can remove songs too. While Spotify plays without a connection, the Media view offers **Connect
  Spotify**.
- **Stream to the panel:** **Stream to the panel** in the Discord Stream view puts a Discord stream that you popped out
  over the dashboard (the menu bar stays free) or onto any monitor; **Put stream back** returns it.

### Changed

- Drives, batteries and power plans are only read while something on the screen shows them.
- Widget titles that do not fit end with "…" instead of being cut off.
- **Resizing a widget shows the result:** while you drag a corner, the card snaps to the size it will have and shows
  its content as it will look after you let go. Widening a card into its neighbour moves the neighbour aside when there
  is room next to it. If there is no room, the frame turns red with **No room** instead of showing a size that then
  jumps back. All 34 widget types were checked this way; the **Media** widget (large player) and the **Audio device**
  widget (microphones) now choose their layout by the card's real size instead of its stored grid size.
- Notes are written in a large editor over the whole screen instead of inside the card.
- The **Media** widget no longer shows the weather by default while nothing plays. The idle card offers **Show weather
  while nothing plays** (or **Choose a weather location**) as a one-tap switch.
- The **Drives** widget uses its space better: compact rows with letter, bar and free space where full rows do not
  fit, the ring only on narrow cards.

### Fixed

- The English **AI Development** widget said "Reset um 22:05"; it now says "Reset at 22:05".
- Game titles on the covers of the Gaming view were dark on dark in light themes; they stay light now.
- A widget being resized or moved could end up in another size or place than shown when Windows reported the resting
  mouse cursor elsewhere on the screen (for example while resizing with a finger on a touch panel). Cursor moves
  without a pressed button are now ignored during such a gesture.
- Moving a Discord stream window to a monitor did nothing visible: the list also offered Discord's invisible overlay,
  and minimised or maximised windows were not restored first.

## [0.22.1] - 2026-12-10

### Added

- Official [EmberDeck community on Discord](https://discord.gg/T2rCt2Tjvh) (optional, English and German): help forum,
  bug reports, feature requests with voting, setup showcase and a Beta Lab. Linked from both READMEs, the docs, the FAQ
  and the issue chooser. Published releases are announced there automatically.

### Fixed

- **OLED protection** now stays in front. A window that opened later, such as a Windows error message ("git.exe -
  Application Error") or another program's dialog, appeared above the black screen and stayed there. The black screen
  now moves back in front within half a second, without taking the focus.

## [0.22.0] - 2026-12-10

### Added

- **Settings → Security & compatibility** shows which parts of EmberDeck Windows actually blocks (starting EmberDeck,
  the CPU sensor service, uninstalling, and after a real attempt the update installer, libraries or programs from
  tiles), and whether that is confirmed or only suspected. It also shows the state of Smart App Control and SmartScreen,
  the code signature of your copy, opens the right page in Windows Security and saves a diagnostic report. EmberDeck only
  reads these states; it never changes a Windows security setting.
- A part Windows proves to block gets one notice in the notification centre (source *Windows*, no pop-up by default);
  it disappears by itself when the part works again. A blocked start from a shortcut tile or the updater offers
  **Details**. **Help & info** lists *Windows protection* among the connection checks.
- The setup checks Smart App Control. If it is on or evaluating, **Install** first shows a short note: why parts may be
  blocked and what may be affected. A separate **Guide** shows the way to the setting step by step with a direct button,
  what turning it off means and how it can be turned on again on your Windows version. **Install anyway** asks once more
  in a small dialog and then installs; nothing is refused because of the protection.
- New guide [Windows security and EmberDeck](docs/windows-security.md) (also in German).

### Changed

- The release build can sign every program file, the service, the installer, the uninstaller and the setup with a
  code-signing certificate and checks every signature and timestamp. It stays off until a certificate exists.

## [0.21.1] - 2026-12-10

### Changed

- When Windows blocks a program from starting (Smart App Control, App Control for Business or AppLocker), the
  dashboard, the update and the setup now say so in plain words instead of showing Windows' raw error text.

### Fixed

- **OLED protection** no longer starts a second copy of `EmberDeck.exe`. With Windows Smart App Control on, that
  second start could be refused ("An Application Control policy has blocked this file") and the monitor was not
  blacked out. The black screen now runs inside EmberDeck itself; click, <kbd>Esc</kbd>, the emergency hotkey and the
  five-second safety stop work as before. The hint on the black screen now names the emergency hotkey you chose, and
  a hotkey that is already taken is reported instead of the black screen closing silently.

## [0.21.0] - 2026-12-10

### Added

- **EmberDeck runs from the notification area.** Instead of a taskbar button, EmberDeck has an icon next to the clock
  (Windows may put it under **Show hidden icons**). Clicking it shows or hides the deck; its menu offers **Show
  EmberDeck** and **Quit EmberDeck**. **Minimise** and the show/hide hotkey hide the deck there too. To keep the
  taskbar button, turn on **Settings → Windows & monitor → Also show in the taskbar**.
- Starting EmberDeck while it already runs (Start menu, desktop) brings the running deck back instead of doing
  nothing.
- **Show all apps** in the large mixer shows the apps that are hidden in the mixer widget.
- **Help & info** lists every change of a version, sorted into new, changed and fixed, below the short summary.

### Changed

- **Lock, sleep, hibernate, sign out, restart and shut down always ask first**: in the menu bar, the **PC actions**
  widget, the **PC controls** and buttons from the widget builder. Locking used to run at once; now it asks too. The
  confirm button only works after a short moment and **Cancel** is preselected, and a tap next to the question only
  closes it after a moment, so a double tap can neither confirm nor make the question vanish unseen. Only **Screens
  off** runs at once; a global lock hotkey stays immediate (like Win+L).
- The large mixer shows the app choice of the mixer widget it was opened from (from the menu bar: the mixer widget on
  the current page).
- **Hardware** widget: values, temperatures and memory size themselves to each CPU, GPU and RAM card, so they are
  large in small widgets too, and the temperature wraps instead of being cut off. In very narrow cards the memory line
  shows only the memory in use. The list layout with your own sensors has larger values as well.
- The fixed views use larger secondary text: temperatures and FPS lows in the Gaming view, reset times in the
  Development view and the status lines in the Standby view.

### Fixed

- The Discord logo of servers without their own logo was off-centre in the server and channel list.
- With **+N** on the mixer widget, the large mixer showed every app, including those hidden in the widget.

## [0.20.0] - 2026-12-09

### Added

- **Search in the settings.** A search field at the top of **Settings** finds every setting, also with typos, without
  umlauts and with other words in German and English ("ton" finds the volume, "theme" the colours). A hit opens its
  section, scrolls to the setting and highlights it.
- **Search and alphabetical order in the widget library.** **Add widget** lists the widgets alphabetically and has a
  search field that also looks at the descriptions.
- **Guide pages for Discord, Home Assistant and SteamGridDB.** One page per integration with numbered steps, the
  fields right at the step where they are needed and the live status. **Guide and setup** in widgets without their
  connection, in the settings and in the setup opens it.
- **Theme editor.** Under **Settings → Themes → Own theme**: your own colours for cards, windows and the menu bar, the
  particles and the tint of the whole interface, on top of any theme. Switched off, the theme's colours apply again;
  saved with **Save current design** it becomes a theme of your own.
- **Keep your own accent colours.** **Keep this colour** adds a colour picked with the colour wheel to the accent
  dots.
- **PC controls with your choice of tiles.** The **PC controls** widget can show volume, OLED protection, mute mic,
  do not disturb, lock, sleep, restart and shut down, in any order; the tiles arrange themselves to fill the card.
- **PC actions in the menu bar.** Lock, sleep, restart and shut down can be added to the menu bar one by one
  (**Settings → Menu bar**); actions that end the session ask first.
- **Mixer widget made for what you adjust.** By default it shows the output, the running game, voice chat, music
  players, browsers, whatever is playing and the microphone, not background tools such as RGB or wallpaper software.
  The gear on the widget shows or hides single apps. It only shows strips that fit completely; **+N** opens the full
  mixer. The mouse wheel changes the volume.
- **Update screen in the app.** An update now runs without a setup window on the main screen: the deck shows
  "Installing update", EmberDeck closes for a moment and starts again.
- **Fitting symbols.** Windows show their own symbol instead of the EmberDeck mark: the playing app for media, the
  server logo for Discord (the Discord logo for servers without one), and symbols for the mixer, AI centre,
  notifications and widget settings.

### Changed

- **The automatic view switch is off by default** and explained in the first-run setup (step **Summary**), where it
  can be switched on. It is switched off once for existing profiles as well; turning it on again afterwards stays.
- Text is a little larger everywhere; the temperature and memory values in the hardware widget are much larger, and
  the memory line never wraps.
- **Guide and setup** in widgets that still need their integration is a large, highlighted button.
- The music visualizer uses the colours of the album cover instead of a rainbow.
- Monitor brightness follows the slider live instead of only after letting go.
- Album covers (Spotify in particular) appear within about a second after a track change instead of after up to 15
  seconds.
- Widget settings: the widget's own options come first (tiles for **PC controls**, apps for the mixer), and
  **Remove**, **Duplicate** and **Apply** stay visible at the bottom.

### Fixed

- After an automatic update EmberDeck restarted with administrator rights. In that state the Discord connection was
  refused ("not connected" until EmberDeck was restarted by hand). The updater no longer starts the installer
  elevated; Windows asks once and EmberDeck comes back without administrator rights.
- OLED protection switched on by accident could leave a screen black with no visible way back, for example after
  removing the widget. The black screen now explains how to end it (click, Esc or Ctrl+Alt+Shift+O), the deck shows
  **End OLED protection** while it runs, and removing the widget ends it.
- Moving or resizing a widget into a place without room only reported "Invalid widget position or size". The layout
  now goes back, the widget is marked red and a message says why.
- The mixer widget showed a strip cut in half at its edge.
- In small Discord widgets the way to the setup and its guide was missing.
- Accent colour dots were oval in the settings.

## [0.19.0] - 2026-12-09

### Added

- **Portrait layout for Home pages.** On a portrait screen the Home pages get their own 6 × 12 grid instead of the
  landscape grid squeezed into the width. The arrangement is made automatically from the landscape layout (top row
  first, half or full width); **Customise layout** in portrait changes only the portrait arrangement and never the
  landscape one. Choose **Automatic**, **Landscape** or **Portrait** in the first-run setup (steps **Screen**,
  **Design** and **Summary**) or under **Settings → Pages & profiles**, where **Rearrange portrait** starts the
  automatic arrangement again.
- **CPU temperature on AMD Ryzen.** The EmberDeck service now also reads the CPU temperature of AMD processors from
  Zen (Ryzen, Threadripper and EPYC of family 17h and later) through the same signed PawnIO driver and the same
  temperature register that Linux and LibreHardwareMonitor use. The setup offers the driver on these PCs as well.
- **Cancelling the installation.** The installer shows **Cancel** while it installs. A new installation can be
  cancelled until all files are copied; everything copied so far is removed again. An update or repair can be
  cancelled until it starts replacing files, so the installed version always stays complete. A cancelled
  installation ends on its own page with **Install again** and **Close**.

### Changed

- The network latency check (a ping to your router and to `1.1.1.1`) now only runs while a ping is on screen: the
  **Network** widget, the ping tile of the Gaming view or a built widget with a ping value. Without one, EmberDeck
  sends no pings.
- On PCs with an integrated Radeon or Intel GPU next to a graphics card, the hardware widgets now show the graphics
  card (the adapter with the most video memory) instead of the first adapter Windows lists.
- First-run setup on small panels (800 × 480, 1024 × 600): in the **Dashboard** and **Design** steps the title moves
  above the choices, so the live preview is about two and a half times as large.

### Fixed

- **Customise layout**: the title bar of the hardware widget no longer covers the CPU, GPU and RAM labels; the same
  applies to **PC controls** and **Shortcuts**.
- The installer's error page named the wrong reason for some Inno Setup exit codes (a cancelled installation was
  reported as "Windows must restart").

## [0.18.0] - 2026-12-09

### Added

- Optional step-by-step guides for Home Assistant and Discord inside the app, in English and German. They stay
  folded until you open them: in the first-run setup (step **Connections**), under **Settings → Home Assistant**,
  under **Settings → Integrations** and in the settings of the **Home switches** widget. **Full guide in the
  browser** opens the online guide in the interface language; the Discord guide also opens the Discord Developer
  Portal.
- In the first-run setup, the Discord card explains that voice features need your own free Discord application and
  takes its Client ID and secret right there, once you open the guide.
- A German guide for Home Assistant and Discord: [docs/integrations.de.md](docs/integrations.de.md).

### Changed

- The **Home switches** and **Calendar** widgets without Home Assistant, and the **Discord** widget without a
  connection, now lead straight to the matching settings and their guide (**Set up**, **Guide and setup**).
- The EmberDeck service (CPU temperature, FPS) uses the current Windows service library (10.0.16).

### Fixed

- The **Discord** widget shows its connection message in English when the interface is English.

## [0.17.0] - 2026-12-08

The first version published on GitHub.

### Added

- **English interface.** EmberDeck now speaks English and German. The first screen of the setup asks for the language
  (preselected from the installer or the Windows language); **Settings → Appearance → Sprache · Language** switches it
  at any time. Dates, numbers and key names follow the language. The installer is bilingual as well.
- **Automatic updates from GitHub.** EmberDeck checks for a new stable release about every 12 hours and, by default,
  installs it by itself: a card counts down 60 seconds (**Later** makes it wait 6 hours), never while a game runs.
  It only runs the release's silent installer if `SHA256SUMS.txt` carries a valid signature from the release key built
  into the app and the installer matches its checksum; the installer closes EmberDeck, updates it in place and starts
  it again. **Manual** only shows **Update available**, **Off** stops the automatic check; the installer and
  **Settings → Help & info → Updates** offer the choice. An installation for all users asks Windows for permission.
  Releases now include `SHA256SUMS.txt.sig`.
- Public documentation in English with a German README: getting started, user guide, integrations, troubleshooting,
  FAQ, screenshot gallery and development guide.
- Screenshots and short clips of the real application with invented demonstration data, reproducible with
  `scripts/showcase/Update-Showcase.ps1`.
- Release tooling: `scripts/release/Prepare-Release.ps1` (version, tests, security gate, installer, checksums, release
  notes) and `scripts/release/Publish-Release.ps1` (draft release on GitHub, only after explicit approval).
- Issue forms for bugs, ideas and integration problems, a code of conduct and a documentation link check.

### Changed

- A test copy started with `--data-dir` (tests, showcase pictures, trying things out) no longer sends the small
  Claude Code request that refreshes the usage display.
- Releases no longer include a portable ZIP: the setup's **Just for me** installs without administrator rights, and
  only installed copies update themselves.
- Third-party notices are now in English, with the Inno Setup licence terms stated correctly; the installation now
  also contains the MIT licence text of the bundled TraceEvent, diagnostics client and Mono.Posix packages.
- The privacy overview lists every automatic connection, including the network widget's latency check (a ping to
  `1.1.1.1` every 5 seconds), and the read-only use of the *Console* game launcher's library if it is installed.

### Fixed

- The small music island at the top no longer covers card titles in the Development and Discord Stream views.
- In small AI Development widgets, the output of the current task no longer runs over the usage limit labels.
- Home switches use the full width of their widget, so names are no longer cut short when there is room; scenes
  are labelled "Start" instead of "Start scene" to leave room for their name.
- Tile titles (for example "Do not disturb") wrap onto a second line instead of being cut off.
- In a short PC actions widget, the tiles show icon and name only instead of cutting both off.
- The Notifications widget no longer hides the newest message under its title when the card is short.
- The Shortcuts widget shows only as many tiles as fit with their full name; the rest are under **All**.
- The recommended dashboard template in the setup shows its name in full, with the **Recommended** badge above it.

## Before 0.17.0

Highlights of the private development versions, in short.

- **0.16** FPS for every account through the EmberDeck service; optional download of the PawnIO driver for the Intel
  CPU temperature during setup.
- **0.15** Security audit and hardening, release checks with SBOM, game detection with anti-cheat and other launchers.
- **0.14** Branded installer (all users or just me), first-run setup, ten dashboard templates, guided tour,
  Help & info.
- **0.8 to 0.13** Themes with light and dark variants, own backgrounds and Wallpaper Engine, widget builder, global
  hotkeys, PC actions, profiles and daily backups, media view with live spectrum, swipeable pages.
- **0.1 to 0.7** Touch dashboard with fixed views for Gaming, Media, Development, Discord Stream and Standby, Codex
  and Claude Code integration with approvals, Home Assistant, OLED protection, automatic views.

[Unreleased]: https://github.com/morty8170/EmberDeck/compare/v0.37.0...HEAD
[0.37.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.37.0
[0.36.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.36.1
[0.36.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.36.0
[0.35.3]: https://github.com/morty8170/EmberDeck/releases/tag/v0.35.3
[0.35.2]: https://github.com/morty8170/EmberDeck/releases/tag/v0.35.2
[0.35.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.35.1
[0.35.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.35.0
[0.34.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.34.0
[0.33.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.33.1
[0.33.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.33.0
[0.32.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.32.0
[0.31.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.31.1
[0.31.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.31.0
[0.30.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.30.0
[0.29.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.29.0
[0.28.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.28.0
[0.27.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.27.0
[0.26.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.26.0
[0.25.2]: https://github.com/morty8170/EmberDeck/releases/tag/v0.25.2
[0.25.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.25.1
[0.25.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.25.0
[0.24.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.24.0
[0.23.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.23.0
[0.22.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.22.1
[0.22.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.22.0
[0.21.1]: https://github.com/morty8170/EmberDeck/releases/tag/v0.21.1
[0.21.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.21.0
[0.20.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.20.0
[0.19.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.19.0
[0.18.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.18.0
[0.17.0]: https://github.com/morty8170/EmberDeck/releases/tag/v0.17.0

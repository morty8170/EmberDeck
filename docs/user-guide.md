# User guide

How EmberDeck works once it is set up. New here? Start with [Getting started](getting-started.md).
Interface labels are quoted as they appear in the English interface; the German interface uses the German labels
quoted in the [German README](../README.de.md).

- [Language](#language)
- [Views](#views)
- [Pages and widgets](#pages-and-widgets)
- [Hardware details and speed test](#hardware-details-and-speed-test)
- [Editing the layout](#editing-the-layout)
- [Your own widgets](#your-own-widgets)
- [Themes and backgrounds](#themes-and-backgrounds)
- [Automatic views](#automatic-views)
- [Shortcuts, PC actions and hotkeys](#shortcuts-pc-actions-and-hotkeys)
- [Audio, media and notifications](#audio-media-and-notifications)
- [AI Center](#ai-center)
- [Screens, touch and OLED protection](#screens-touch-and-oled-protection)
- [Profiles, backups and resetting](#profiles-backups-and-resetting)
- [Updates](#updates)
- [Settings overview](#settings-overview)

## Language

EmberDeck's interface is available in **English** and **German**. The setup asks first (preselected from the
installer or your Windows language). To change it later, open **Settings → Appearance → Sprache · Language**; the
interface switches at once and the settings stay open. Dates and numbers follow the chosen language. Names you gave
things yourself (pages, shortcuts, widgets) stay as you wrote them.

## Views

**Views** in the menu bar switches between six views:

| View | What it shows |
| --- | --- |
| **Home** | Your own pages with widgets. Up to 12 pages; swipe left or right to change, or tap a dot above the menu bar. |
| **Gaming** | The frame rate large on the running game's picture, its last ten minutes, graphics card, processor and RAM, and the people of your Discord call; without a game, your last one and your library ([details](#the-gaming-view)). |
| **Media** | The cover of whatever plays in Windows as a record you tap and pull; beside it the open players, the buttons, your other music apps, the volume and the output device ([details](#the-media-view)). |
| **Development** | What your AI agents do right now, large, and the last hour below it ([Development view](#development-view)). Also useful without an agent: a focus timer, the builds of your GitHub project and the load of the PC. |
| **Discord** | Arranged like Discord itself: the channels with the people in them and **All servers** (**Alle Server**), the call with large round faces (a tap mutes somebody for you) and its time, a large microphone key that says whether the others hear you, **Stream** for a stream you popped out in Discord ([details](integrations.md#streams-on-the-panel)), and the **Chat** with your [text channels](integrations.md#text-channels), if you switched it on. Without the chat, the audio mixer, your music and two quick keys stand there. Needs the [Discord integration](integrations.md#discord). |
| **Standby** | What the panel shows while you are away: by default [one thing, very large, on black](#one-thing-at-a-time), mostly the clock; or one of the other [Standby templates](#standby), customised with any widget. Shown after a while without activity. |

The fixed views can be tuned in **Settings → Fixed pages**, for example which values the Gaming view shows (up to six; a
number shows the order) or how Standby looks.

### The Gaming view

**While a game runs** its frame rate stands large on the game's picture. The picture ends at a line: the frame rate of the
last ten minutes. A drop is a valley in it, and the lowest point is marked with its time and value. EmberDeck reads the frame
rate about every two seconds, so a very short drop can be missing there.

Beside the number stands the measured **1% low** (**1 % Low**). Below the line are the **graphics card** (**Grafikkarte**), the **processor**
(**Prozessor**) and the **RAM**, each with its load large. Small below it stand the temperature and the memory in use (graphics card), the
temperature and the clock (processor), and how much is in use (RAM). What your PC does not measure is left out. A temperature turns red
and gets a warning sign from 88 °C on for the processor and from 90 °C on for the graphics card. These marks are the same for every model; they say nothing
about what yours is built for. A tap on a part opens the hardware details.

Which values you see is set under **Settings → Fixed pages → Gaming**. The frame rate, graphics card, processor and RAM have their large
places; the others (frame time, ping, and the 0.1 % low) stand small below the game's name. A part you took off there stays away.

The keys fill the room beside the values and follow what is going on. They stand in one row, or in two where that makes them larger.
Each is a symbol, and the line below them says in words what matters most right now, for example **Mic muted** (**Mikro stumm**)
and where:

- **The microphone** mutes your Windows microphone for all programs. If something else keeps you silent, for example
  Discord alone, the line says so, and a tap undoes it.
- **The last 30 seconds** (**Last 30 s**, **Letzte 30 s**) saves [a clip](#the-last-seconds-as-a-clip). Nothing is kept before you
  have used it or a **Capture** card.
- In a Discord call: **Deafen** (**Ton aus**) and, as the last one, **Leave** (**Verlassen**). Without one: **Screenshot** and your first
  favourite voice channel, which keeps its name.

The people of a Discord call stand on the line, whoever speaks with a green ring and their name (on an upright screen the ring
alone while a game runs). A tap on them opens the Discord window. The call's name and time stand at the top with the server's logo,
where there is room. If you never set up the [Discord integration](integrations.md#discord), nothing about it shows.

**Without a game** the last one you played is there with **Keep playing** (**Weiterspielen**), next to it the covers of more games
to start right away, and **All games** (**Alle Spiele**) where you can read every name. If a [Steam friend](integrations.md#steam-friends) is playing one of them, their picture stands on it.

If Windows does not let EmberDeck measure the frame rate yet, the view shows the graphics card's load instead, and the button
**Enable FPS** (**FPS freischalten**) ([how it works](integrations.md#games-and-fps)).

On a portrait screen the same parts stand below each other. A very high, narrow one gives graphics card, processor and RAM a
row each and shows more covers.

### The Media view

Whatever plays in Windows, from a music app to a video in the browser, stands here with its cover:

- **The cover is a record.** Tap it to play or pause. Pull the ring around it to another place in the track. Between the two the
  music moves. A video in the browser shows as a wide picture with a plain timeline.
- **In its corners** stand the [sleep timer](#music-sleep-timer), the heart (with [Spotify](integrations.md#spotify), optional),
  shuffle and repeat, as far as the player offers them.
- **Beside it** are the open players, one button each, then title and artist, the buttons, and right below them the
  [volume](#setting-a-volume) with the output device in the same row. The fader is that of the program that plays, the same as its column
  in the mixer (in a browser the whole browser): pull sideways to set it, tap it to mute. Tap the device to set the volume of the output
  itself or to choose another device. If Windows does not say clearly which program plays, the fader is the output's and says **Output**
  (**Ausgabe**). Then come **Up next** (**Als Nächstes**) and your other apps, if there are any besides the ones that play.
  The pencil beside the apps (**Choose music apps**, **Musik-Apps auswählen**) picks which of them stand there; **+N** opens
  those without a place.
- **When nothing plays,** it offers to go on with the last track.

The cover also lies large and soft behind the whole view and gives it its colour. **Settings → Backgrounds → Album cover as
background** (**Albumcover als Hintergrund**, on by default) switches that off; then the colour of your theme stays. How the
music around the record looks is set under **Settings → Fixed pages → Visualizer on the media page** (**Visualizer auf der
Medien-Seite**): **Bars** (**Säulen**), **Line** (**Linie**), **Blocks** (**Blöcke**) or **Wave** (**Welle**, the default).

### Development view

The upper half is the present. Each agent you use ([Codex or Claude Code](integrations.md#ai-coding-agents-codex-and-claude-code),
both optional) has a large card: its task, since when it works, what it does right now, its last sentence, the plan (Codex)
and the usage limits with the time they start anew. A tap on the task opens the [AI Center](#ai-center) at exactly that
task. When an agent waits for your permission, its card turns warm and says what it asks for; **View and decide**
(**Ansehen und entscheiden**) opens the approval window. While an agent rests, the card says what ended last and offers
sentences to start with, **New task** (**Neue Aufgabe**) and **25 min focus** (**25 Min. Fokus**), a timer that keeps
EmberDeck's notifications silent until it ends.

**No task in EmberDeck** (**In EmberDeck läuft nichts**) means exactly that: EmberDeck cannot see whether Codex works in its own app or in
a terminal, and of Claude it only sees that while **Show conversations here** (**Gespräche hier zeigen**) is on. Claude's card then has a
button that leads to this switch.

The lower half is the last hour: when each agent worked and waited, the builds of the project in your GitHub card (without
such a card there is no row for it) and the load of the processor. EmberDeck keeps these times in memory only; right after
the start the hour is still empty and says so.

An agent you have not set up takes no room. A small hint at the top right leads to its setup, and **Do not show again**
(**Nicht mehr zeigen**) takes it away for good; **Settings → Fixed pages → Development** brings it back. As soon as an
agent is set up, it has its card.

On a tall screen (a panel standing upright, a tablet) the focus timer has a card of its own below a single agent.

For a Claude session in your own terminal EmberDeck knows less: it then says **Probably waiting for you** (**Wartet wohl
auf dich**), and a session that reports nothing for a long time fades. A Claude session counts as finished only once its agents in
the background are done, too. If their last word gets lost, it counts as working for up to two hours.

### Standby

**Settings → Fixed pages → Standby** (**Feste Seiten → Standby**) designs the Standby view. **Standby template**
(**Standby-Vorlage**) shows every template as a live preview with your real widgets and data:

| Template | What it shows |
| --- | --- |
| **Classic** (**Klassisch**) | The default: on black always [one thing, very large](#one-thing-at-a-time), mostly the clock. Its four switches (seconds, weather, appointments, status) are below the templates |
| **Bedside** (**Nachttisch**) | A large, thin clock with the date on black, with the weather and the next appointment below |
| **Clock + weather** (**Uhr + Wetter**) | A large flip clock and the weather on a gradient from your accent colour |
| **Info wall** (**Info-Wand**) | Clock, weather and appointments, the music playing and the hardware at a glance |
| **Minimal OLED** | An outline clock alone on black that slowly drifts |
| **Photo frame** (**Fotorahmen**) | Your photos as a slideshow with a small clock |

A part that needs an optional integration is left out when it is not set up: the weather without a [weather
location](integrations.md#weather), the next appointment without a calendar in [Home
Assistant](integrations.md#home-assistant) (optional). EmberDeck never invents an appointment. **Clock + weather** keeps
its weather card, which then says how to choose a location. **Easy on OLED** (**OLED-schonend**) marks the templates
that keep an OLED screen mostly dark. The clock of each template is a normal **Clock & date** widget in a fitting
[design](#clock-designs).

#### One thing at a time

**Classic** is made to be read from across the room. Exactly one thing is huge:

| What | When |
| --- | --- |
| A kitchen timer | in its last five minutes, counting down |
| An appointment | from 15 minutes before until it begins ("12 min") |
| **Claude is waiting** (**Claude wartet**), or Codex | for ten minutes after its newest request; **See the request** (**Freigabe ansehen**) opens the approval |
| The time | whenever none of these is the case |

If a timer and an appointment are due, the one that comes first is shown. A thing stays for at least ten seconds, nothing
changes while your finger is on the screen, and nothing blinks. An appointment that lasts all day never counts down. An agent
that waits for longer than ten minutes gives the place back to the clock and stays as a warm line below: **Claude has been
waiting since 14:31** (**Claude wartet seit 14:31**). A new request makes it huge again.

Small around it: the date and the weather with what comes next ("Rain from 6 PM"), the next appointment, what else waits
(**2 more**, **2 weitere**, opens the list), the way back to the view you came from, and OLED protection. A tap on a line
leads to its thing, a tap beside everything back. Without a weather
location there is no weather, and without a calendar the page never claims that the day is free.

**A new message** never covers the clock. It stands first in the line at the bottom, highlighted and with its text, for as long as a
pop-up stands elsewhere; then the line is calm again. An urgent Home Assistant alert stays highlighted until you have read it or it is
over, and a timer that has run out stands there with **End alarm** (**Alarm beenden**). Of a message on your phone and of Discord
only who wrote or the headline is shown, never the words.

- **Seconds**, **Weather**, **Appointments** and **Status** switch these parts. **Status** means waiting agents,
  notifications, music and the call (with the server's logo); a running timer always shows, and so does a message while it is new.
- While Standby is shown, a new approval does not open its dialog over it: Standby names who waits, and the dialog opens at
  a tap, or by itself once Standby ends. This is so with every template.
- From 10 pm to 7 am all of Standby, whatever the template, is in dark, warm colours.

The other templates show the same line for a new message, a timer that has run out and an agent that waits, in a place where it lies on no
clock, and after a touch the same way back.

<p align="center"><img src="media/standby-templates.webp" width="80%" alt="Settings, Fixed pages, Standby: the six templates Classic, Bedside, Clock plus weather, Info wall, Minimal OLED and Photo frame as live previews"></p>

**Customise** (**Anpassen**) opens the layout editor on the Standby page, in the extra fine grid (24 × 12, portrait
12 × 24) whatever grid your Home pages use: add any widget from the [library](#the-widget-library), move and resize
widgets and change their settings as on Home. The Standby is one page, so the editor offers no **Page** button there.
From **Classic** the page starts with a clock, weather, calendar, notifications and OLED protection as widgets on black;
leaving the editor without a change (or after **Discard**) brings the fixed page back. Once changed, the picker shows **Customised** (**Eigene Anpassung**); choosing a
template again replaces your page, and the message offers **Undo** (**Rückgängig**). In normal use nothing on the
Standby page can be moved; editing starts only from the settings.

<p align="center"><img src="media/standby-editor.webp" width="70%" alt="The layout editor on the Standby page: a large thin clock with the date, the weather and the calendar, with the edit bar below"></p>

- **Standby background** (**Hintergrund im Standby**): **Like theme** (**Wie Theme**, the default of the templates made of
  widgets), **Black** (**Schwarz**, pure black also in light themes, the default of **Classic**), **Gradient** (**Farbverlauf**, from the accent colour) or **Photos**
  (**Fotos**): a folder or single pictures as a slideshow (**Change every** 30 seconds to 15 minutes). The pictures stay
  where they are, as in the picture frame widget; a Standby with photos but no pictures chosen says so and offers
  **Choose folder** (**Ordner wählen**) and **Choose pictures** (**Bilder wählen**) right there. On black the menu bar
  recedes until you use it.
- **Album cover with music** (**Albumcover bei Musik**, off by default): while music plays, its cover lies blurred
  behind everything; with **Reduce transparency** only its colour.
- **Drift slowly** (**Langsam wandern**, on with **Minimal OLED**): the whole content wanders a little over the minutes,
  on top of the pixel shift. The pixel shift (a few pixels every minute) and the dark, warm colours from 10 pm to 7 am always
  run in Standby; with **Reduce motion** the drift jumps once a minute instead of gliding, like the pixel shift.
- **When Standby starts** (**Wann Standby kommt**): **After inactivity** (**Nach Inaktivität**) and **Also turn on OLED
  protection**, the same switches as under [Automatic views](#automatic-views); without **Switch views automatically**
  the section says so and opens **Automatic modes**. The panel's brightness in Standby is set under **Panel brightness
  per view** just below.
- **Phones and tablets** show the same page as their [Standby view](phone-and-tablet.md#the-standby-view), and have a
  screensaver of their own, set with the device ([the clock
  screensaver](phone-and-tablet.md#the-clock-screensaver)). If you use EmberDeck on them, **Open a device's standby**
  (**Standby eines Geräts öffnen**) leads there.

Standby reads only what its widgets need, and only while it is shown: the photos when it appears and every ten
minutes, one picture per interval.

<p align="center"><img src="media/view-discord.webp" width="70%" alt="Discord view during a call: on the left the channels with the people in them, in the middle the call with round faces, the person speaking with a green ring, and the large microphone key, on the right the chat"></p>

## Pages and widgets

The Home view is a grid. **Settings → Pages & profiles → Grid** (**Raster**) offers three sizes:

- **24 columns · extra fine** (**24 Spalten · sehr fein**), the default: 24 × 12 cells. Widgets can be placed and sized
  in small steps, and many cards can be lower than on the coarser grids (three of the small rows instead of four): clock,
  weather, hardware, network, drives, power plan, picture frame, volume, mute mic, do not disturb, OLED protection and AI
  Center.
- **12 columns · fine** (**12 Spalten · fein**): 12 × 6 cells, each twice as wide and twice as high.
- **6 columns · coarse** (**6 Spalten · grob**) for very small panels.

Switching to a finer grid converts your Start pages exactly: they look the same as before until you change them. Going
back from 24 columns halves the places again. Widgets that would land on half cells of the coarser grid are named, and
**Adjust automatically** (**Automatisch anpassen**) fits them; the same happens for widgets on half cells of the 6-column
grid, and a template with half cells switches back to 12 columns. Every widget is its own instance with its own settings,
so you can have two hardware widgets showing different sensors.

EmberDeck 0.35 puts the pages of earlier versions into the extra fine grid once, with every card at the same place and in
the same size. A coarser grid you choose afterwards stays.

### Portrait screens

On a screen that is taller than wide, the Home pages use their own grid of 12 × 24 cells (6 × 12 in the 12-column
grid). EmberDeck arranges it from the landscape layout: top row first, each widget at half or full width. **Customise layout** in portrait moves and
resizes only the portrait arrangement; the landscape layout stays as it is, so one profile works on both. A dense page
with many small tiles is arranged at their smallest widths so that every widget that fits is shown. If a widget still
does not fit, edit mode lists it with **Configure** (**Einstellen**), so it can be removed or moved to another page.

**Orientation** (**Ausrichtung**) is **Automatic** by default (by the window shape). **Landscape** or **Portrait** fix
it, for example for a panel that is rotated later. You find it in the first-run setup (screen step) and under
**Settings → Pages & profiles**, together with **Rearrange portrait** (**Hochformat neu anordnen**), which drops your
portrait changes and arranges the pages automatically again.

<p align="center"><img src="media/overview-portrait-600x1024.webp" width="34%" alt="Home page on a portrait screen: clock and weather side by side, then media and hardware, with the PC controls and the shortcuts below"></p>

| Widget | Notes |
| --- | --- |
| **Clock & date** | Fourteen [designs](#clock-designs): digital, Flip, word clock, retro LED, LCD, dot matrix, minimal, outline, stacked, rings, analog (six dials), binary, day arc and world clock. Per clock: colour, font, 12 or 24 hours, seconds, a short or long date with weekday and calendar week, glow; any time zone with a place name |
| **Weather** | The weather now and as many of the coming hours and days as fit whole; a large card adds a line for the hours and a bar for each day, from its lowest to its highest temperature. What a small card leaves out is in its tooltip. Needs a location ([weather](integrations.md#weather)) |
| **Hardware** | Pick any sensor; numbers, bars or graph; **Warning threshold for % and °C** (clock, fan and other units never warn). Many sensors scroll inside the card; other GPU sensors are named by themselves, for example "GPU Core · Temperature"; when the sensors fail, the card says why. Values and temperatures grow with the size of each CPU, GPU and RAM card. CPU, GPU and RAM show the model, for example "Ryzen 7 7800X3D", "RTX 4070" or "32 GB DDR5-6000", shortened by whole words on smaller cards (**Show model names**, **Modellnamen zeigen**, on by default; read locally). The GPU part also says how full the graphics card's memory is, as "VRAM 5.0 / 12 GB" or, with less room, as "VRAM 42%"; a chip without memory of its own and a card too narrow for it show nothing extra. It never warns there. On a card whose sensors you chose yourself, pick **VRAM used** (**VRAM belegt**), which then warns like the others. **Show min/max temperature** (**Min/Max-Temperatur zeigen**, off by default) adds the lowest and highest value of each temperature since EmberDeck started, for example "↓ 38 · ↑ 81"; **Reset min/max** (**Min/Max zurücksetzen**) in the same settings starts over. While no card with sensors is on screen, the sensors are read only every 15 seconds, so a short peak in between can be missed; the values are kept in memory only and start over with every start of EmberDeck. **Show every** (**Anzeige alle**) 2, 4, 6 or 10 seconds only thins out the display; while the card is shown the sensors are measured every 2 seconds. Values older than 10 seconds (a sensor reading that hangs) are greyed and dated. A tap on a row opens its [detail view](#hardware-details-and-speed-test) |
| **Network** | Download, upload, ping and packet loss (the ping only runs while it is on screen; its target is set under **Settings → Appearance → Formats → Ping target**). On the PC the card's title opens the network's [detail view with the speed test](#hardware-details-and-speed-test) |
| **Media** | Any Windows media session. The card takes the colour of the cover, which is round with the music moving around it, in its colours. A tap on the cover, or on **⋯** where the card has room for it, opens the [media controls](#audio-media-and-notifications) with every open player and your other music apps. While nothing plays, the card goes on with the last track (**Keep listening**, **Weiterhören**) and opens your installed music apps; which ones, you choose in the card's settings under **Music apps** (**Musik-Apps**). **Buttons for 5 seconds back and forward** (**Tasten für 5 Sekunden zurück und vor**, off by default) stand beside play when the player allows skipping and the card has room. Optionally the weather while nothing plays (**Show weather while nothing plays**, off by default, also offered on larger idle cards). **Visualizer** in the card's settings is the look of the music: **Bars** (**Säulen**), **Line** (**Linie**), **Blocks** (**Blöcke**), **Wave** (**Welle**, the default) or **Off** (**Aus**). A video keeps its square picture, with the music behind the title and buttons. Like on the Media view and in the audio island, it also moves with **Reduce motion** |
| **Audio mixer** | Output, your game, what you hear and, always at the far right, the microphone. Every column is the [fader](#setting-a-volume): drag anywhere on it for the volume, tap it to mute. The button at the top right pins or hides apps, the title opens the full mixer. Muting the microphone also mutes the one Windows uses for calls; its fader moves the default one |
| **Audio device** | Switch the default output with one tap. A row is never cut off at the card's edge: a small card shows compact one-line rows, and when even those do not all fit, **+N more** (**+N weitere**) pages through the rest |
| **Volume**, **Mute mic**, **Do not disturb** | Single tiles. **Volume** is one large [fader](#setting-a-volume): drag anywhere on the card, tap it to mute; a change unmutes a muted output. The button with the three sliders opens the mixer, and so does holding the card. **Mute mic** also mutes the microphone Windows uses for calls (communications device) when it is a different one, and shows **On** only when both are muted |
| **PC controls** | Your choice of tiles: volume, OLED protection, mute mic, do not disturb, lock, sleep, restart, shut down, power plan, brightness (**Brightness**, **Helligkeit**: one slider per monitor over DDC/CI; a monitor without DDC/CI says so) |
| **PC actions** | Lock, sleep, screens off, hibernate, sign out, restart, shut down; narrow tiles use a shorter name instead of breaking a word |
| **Shortcuts** | Your buttons: apps, games, pages, folders, keys, texts, sound, screens, PC and more, also several steps in a row ([shortcuts](#shortcuts-pc-actions-and-hotkeys)). Each card can have its own choice, and on request other buttons while a certain program is in front |
| **Windows** | Bring open programs to the front or move them to a screen |
| **Capture** (**Aufnahme**) | A screenshot of a whole screen with one tap; every screen you choose in the card's settings becomes a key of its own, called **Monitor 1**, **Monitor 2** as in Windows' settings ([screenshots](#screenshots)). If you switch it on, the last seconds as a clip ([clips](#the-last-seconds-as-a-clip)) |
| **Timer** | Countdown with presets (5, 15, 25 and 45 minutes, **+** adds a minute), an [own time](#kitchen-timer-own-time-and-repeating-alarm) down to the second, optionally with do not disturb and a repeating alarm, or the [music sleep timer](#music-sleep-timer). The countdown runs in EmberDeck itself: it reports when it runs out even while another view or page is shown or the interface reloads, and a phone or tablet shows the same timer. No Pomodoro cycle with breaks |
| **Games** | Installed games, the running game; **Library** opens the [game library](#game-library) |
| **Notes** | Several notes, saved as you type; a tap on the text or the pencil in the corner opens a large editor over the whole screen. `- [ ]` makes a tick box, `-` a list, `#` a heading; ticks can be set right on the card |
| **Checklist** | Several lists; add, tick, reorder and delete tasks, with a progress bar. A small card has a **+** for a new task instead of the text field; on very small cards, the progress ring opens the list |
| **Picture frame** | A folder or single pictures as a slideshow (fade, slide, zoom or none; in order or random). The pictures stay where they are |
| **Drives** | Usage, free space, NVMe/SSD/HDD/USB, read and write speed, health, and temperature and remaining life where available; notice above a usage threshold. With less room the details give way first, the temperature last (a warning stays longest), then the free space; small cards show letter, bar and percentage, the lowest ones how many more drives there are |
| **Batteries** | Battery level of wireless mice, keyboards, headsets and controllers that report one ([which devices](integrations.md#hardware-sensors)); notice below a threshold. The widget reads what Windows knows every minute while it is shown. A wireless receiver is asked only when Windows has no value: every 5 minutes while the widget is shown, every 30 minutes for the notice, and a device that slept again soon after you are back. **Ask wireless receivers for battery levels** (**Akkustand von Funkempfängern abfragen**, on by default, for all battery cards) turns that off. "≈" marks an estimate. Small cards show the charge first; a question mark opens the list of devices that cannot be read |
| **Power plan** | The Windows power plans; one tap switches. Small cards show the active plan and open the choice |
| **News** | Your own RSS and Atom feeds as a list, cards or ticker; **Add feed** right on the card ([news feeds](integrations.md#news-feeds)) |
| **Markets** | Cryptocurrencies and, with a free key, shares, ETFs and indices, with history and price alerts (checked while the widget is shown); **Choose markets** on the card searches while you type, with live prices ([market prices](integrations.md#market-prices)); for watching only |
| **GitHub** | Stars, downloads, issues, pull requests and builds of any repositories; starts with EmberDeck's repository, **+** adds more ([GitHub](integrations.md#github)) |
| **Steam friends** | Who is online and what they play; needs a free Steam key ([Steam friends](integrations.md#steam-friends)) |
| **OLED protection** | Blacks out another monitor |
| **HDR** | One switch per screen that supports HDR, called **Monitor 1**, **Monitor 2** with the number Windows shows under **Settings → System → Display → Identify**. One such screen: the whole card is the switch. A screen without HDR, one with a mirrored picture or one whose HDR Windows holds back, for example on battery, says so; some screens report HDR only after it is switched on in their own menu. The screen can go dark for a moment while Windows switches. A [shortcut](#shortcuts-pc-actions-and-hotkeys) can switch HDR as well, and so can a phone or tablet with the right [PC controls](phone-and-tablet.md#rights-and-privacy) |
| **Notifications** | Recent notifications |
| **From your phone** (**Vom Handy**) | What your phone sends: its notifications (EmberDeck app for Android) and photos and files. A tap on a notification shows its whole text, a tap on the photos opens their folder; nothing in it is ever opened for you. In its settings you choose which of the two it shows and the folder. Needs a [paired phone](phone-and-tablet.md) with the matching [right](phone-and-tablet.md#rights-and-privacy). It stays on the PC: no phone or tablet shows it, and while Windows is locked it shows only app names and numbers |
| **Calendar**, **Home switches** | Need [Home Assistant](integrations.md#home-assistant). When not all chosen switches fit, **+N** opens a list of all of them; when the events cannot be fetched, the calendar keeps the last ones marked "not updated" |
| **Discord** | Needs the [Discord integration](integrations.md#discord) |
| **AI Center**, **Usage limits** | Need [Codex or Claude Code](integrations.md#connecting-codex-or-claude-code) (optional); while one is not ready, the card says why and **Set up** leads to the next step. The **AI Center** card shows its agent like the [Development view](#development-view): the task, what it does right now, its last sentence and the limits, as much as fits. **Usage limits** shows a bar for every period with the time it starts anew, one row per agent. Approvals of Claude sessions in your own terminal can optionally be answered on the panel too. **AI Center** is at least 4 × 2; lower cards leave out the task text and then the limits, the open button always stays |
| **Custom widget** | See [your own widgets](#your-own-widgets) |

<p align="center">
  <img src="media/widget-hdr.webp" width="49%" alt="The HDR widget with one switch for each screen: Monitor 1 with HDR on, Monitor 3 with HDR off, and the note that Monitor 2 has no HDR (demo values)">
  <img src="media/widget-phone.webp" width="49%" alt="The widget From your phone: a message from Family, one from a parcel service, and three photos that are on the PC (demo values)">
</p>

If a widget's data source is missing, the widget says so and how to fix it. It never shows invented values. Widgets
that need an optional integration show a large **Guide and setup** (**Anleitung und Einrichtung**) button that opens
its [guide page](integrations.md).

The **Audio mixer** widget shows only what counts right now: the output, your running game, every app you hear or have
heard in the last five minutes (an app in a call counts, too, while nobody speaks) and the microphone. An app that is
merely open stays out, and so do background programs such as RGB or wallpaper tools. Every app is there once, with its own
name and icon, however many outputs it plays on; its fader moves all of them together. The apps stand side by side after the
output, without gaps: a new one comes after the last one, and when one leaves, the row closes. While you touch the mixer
nothing on it changes places. An app you muted here stays until you unmute it or close it, so you find it again.

The button at the top right of the widget (**Choose apps in the mixer**, **Apps im Mixer wählen**) opens the list of
apps beside the card. Tap an app to keep it there all the time (**Pinned**, **Angeheftet**) or, if it is on the card, to
keep it away (**Stays hidden**, **Bleibt weg**); the next tap goes back to automatic. **Essentials only**
(**Nur Wichtiges**) is the choice described above, **All apps** (**Alle Apps**) shows every app that can make sound. The
same list is in the widget's settings, also for the mixer of a phone or tablet.

The output is always first, the microphone always at the far right once there is room for three columns. How many apps have no room says **+N**
in the title, which opens the full mixer; there **Show all apps** (**Alle Apps zeigen**) shows the hidden ones as well,
and a second line names the outputs an app plays on if that is not only the usual one. Opened from the menu bar, it uses
the choice of the mixer widget on the current page. If Windows sends calls to another output, as headset software often
sets it up, the first fader says which one it moves, for example "Gaming only". Changes made outside EmberDeck (volume keys,
Windows settings, an app that starts playing) show up right away.

<p align="center"><img src="media/widget-mixer.webp" width="60%" alt="The Audio mixer widget during a game: the output Speakers, the game Skyline Drift, Chat, Music and the microphone, each column one fader (demo values)"></p>

### Setting a volume

Every volume in EmberDeck works the same way: in the mixer, on the **Volume** card, for a Home Assistant player and on a phone
or tablet. The whole surface is the fader. The coloured part shows how loud it is, the line at its top is the level.

- **Drag** anywhere on it, up and down, or sideways where it lies on its side. The level goes with your finger from where it
  is and never jumps to it.
- The number shows **only while you set it**, in a bubble above your finger.
- **Tap** to mute, tap again to hear it. Muted means a crossed symbol and stripes, and where there is room the word **Muted** (**Stumm**).
- With a **mouse**, the wheel changes the volume by 2 % per notch. With a **keyboard**, the arrow keys change it by 1 %, Page Up
  and Page Down by 10 %, Home and End go to 0 and 100 %. Screen readers read the name and the percentage.
- With more apps than fit, the full mixer scrolls sideways, and the microphone stays in sight at the right.
- **Turning** the device or the panel while you drag lets go of the fader: the last value stays.

### Clock designs

The **Clock & date** widget's settings start with **Design** (**Design**): a small preview of every design at 10:09,
then a live preview of the chosen one, then only the options that design uses. A new clock and every clock from an
earlier version stay the digital clock they were until you pick another design.

<p align="center"><img src="media/clock-designs.webp" width="80%" alt="Twelve clock designs side by side on one page: flip, word clock, retro LED, LCD, dot matrix, minimal, outline, stacked, rings, analog with orbit dial, day arc and world clock"></p>
<p align="center"><img src="media/clock-editor.webp" width="80%" alt="The clock's settings with the design picker: a small preview of every design and the Word clock chosen"></p>

| Design | What it shows |
| --- | --- |
| **Digital** | The clock as before: time, date line, place name |
| **Flip** | Hours and minutes (and seconds) on split-flap cards; the upper flap falls at every change |
| **Word clock** (**Wortuhr**) | A grid of letters in which the time's words light up, in five-minute steps ("IT IS TWENTY FIVE PAST TWO", "ES IST FÜNF NACH HALB DREI"); four dots count the minutes in between. On a card too small for the grid, the lit words alone |
| **Retro LED** (**Retro-LED**) | Glowing seven-segment digits with the unlit segments faintly visible |
| **LCD** | A calculator or alarm clock display: slanted digits on a panel, the weekdays with today lit, AM/PM and the date in digits |
| **Dot matrix** (**Punktmatrix**) | Digits of 5 × 7 dots |
| **Minimal** | Very thin, airy digits |
| **Outline** (**Kontur**) | Only the outline of the digits: few lit pixels, kind to OLED screens |
| **Stacked** (**Gestapelt**) | Hours above minutes, large; on a wide card the date beside them |
| **Rings** (**Ringe**) | Rings that fill up: the hours (over 24 hours, over 12 with 12 h), the minutes and, with seconds, the seconds; the time in the middle |
| **Analog** | A dial: **Classic** (**Klassisch**), **Minimal**, **Ring**, **Dots** (**Punkte**), **Orbit** (**Umlauf**: hour and minute as planets on their orbits) or **Sector** (**Sektor**: the twelfth of the current hour lights up); **Numbers** (**Zahlen**) and **Hands** (**Zeiger**) as before |
| **Binary** (**Binär**) | One column of dots per digit (8, 4, 2, 1), the digits below on larger cards |
| **Day arc** (**Tagesbogen**) | The sun on its arc from sunrise to sunset at your [weather location](integrations.md#weather), below the horizon at night, with the time, both sun times and the daylight left. Polar day and polar night are named as such |
| **World clock** (**Weltuhr**) | Two to four places side by side (as rows on narrow cards), each with its time, the day (yesterday, today, tomorrow) and its offset to this PC |

Options, each only where the design uses it:

- **Colour** (**Farbe**): **Like theme** (**Wie Theme**), **Accent colour** (**Akzentfarbe**, the widget's own accent
  from **Look** (**Aussehen**), else the theme's) or **Custom** (**Eigene**) with a colour picker. Light themes darken
  the colour, dark ones lighten it, so it stays readable.
- **Font** (**Schrift**): any font installed on the PC, or **Like theme** for the theme's clock font.
- **Time** (**Uhrzeit**): **As in the settings** (**Wie Einstellungen**, the 12/24 h choice under **Settings →
  Appearance → Formats**), **12 h** or **24 h** for this clock only.
- **Show seconds** (**Sekunden anzeigen**; analog: **Second hand**, **Sekundenzeiger**). Only then does the clock wake
  every second; otherwise once a minute.
- **Date** (**Datum**): **Off** (**Aus**), **Short** (**Kurz**) or **Long** (**Lang**), with **Weekday** (**Wochentag**)
  and **Calendar week** (**Kalenderwoche**).
- **Glow** (**Leuchten**): lit digits, words and dots glow in their colour; dark themes only.
- **Animation**: **As in the settings** follows **Reduce motion** (**Bewegung reduzieren**, on by default); **On**
  (**An**) and **Off** (**Aus**) decide for this clock. Changing digits roll in, words and dots fade, rings fill
  smoothly. The **Flip** always animates, also with **Reduce motion**: the falling flap is the design.
- Word clock: **Language of the words** (**Sprache der Wörter**: like the interface, German or English), **Minute dots**
  (**Minutenpunkte**), and for German **"viertel drei" and "dreiviertel drei"** for 2:15 and 2:45 as said in parts of
  Germany and Austria.
- World clock: **First place** (**Erster Ort**) is the widget's own time zone (this PC's by default); **More places**
  (**Weitere Orte**) adds up to three with **Add place** (**Ort hinzufügen**), each with an own name.
- **Time zone** (**Zeitzone**) and **Place name** (**Ortsname**) as before.

The day arc reads sunrise and sunset with the weather of your location (Open-Meteo, the same request the weather
widget uses). Without a weather location it shows the time and says so instead of guessing times. Phones and tablets
show the same designs; a tap on a clock there still opens its details. Screen readers hear each clock as its time and
date (the world clock as each place with its time); the letter grid, rings and dots are decoration. A clock never
announces the time by itself.

## Hardware details and speed test

A tap on a row of a **Hardware** card opens its detail view: on the PC in a window, on a phone or tablet in the card's
sheet. The tabs **CPU**, **GPU**, **RAM**, **Drives** (**Laufwerke**), **Network** (**Netzwerk**) and **Temperatures**
(**Temperaturen**) switch between the views without closing it (the arrow keys work too, Home and End jump to the first
and last). On a phone they stay in one row that you swipe sideways. On the PC the title of a
**Network** card opens the network view, and **Sensor status** in the settings opens the temperatures.

<p align="center"><img src="media/hardware-details.webp" width="80%" alt="Detail view Processor: load, average clock and fastest core, temperature, power draw, cores and threads, and the history of the last hour"></p>
<p align="center">
  <img src="media/hardware-details-gpu.webp" width="49%" alt="Detail view Graphics card with video memory, temperatures, clocks, power draw and fan, and the last hour as charts, the frame rate too">
  <img src="media/hardware-details-ram.webp" width="49%" alt="Detail view Memory with the last hour and the five programs with the most memory, by name only">
</p>
<p align="center">
  <img src="media/hardware-details-drives.webp" width="49%" alt="Detail view Drives with usage, read and write speed, temperature and health of three demo drives">
  <img src="media/hardware-details-temps.webp" width="49%" alt="Detail view Temperatures, grouped by part, with the current, lowest and highest values">
</p>

| View | Shows |
| --- | --- |
| **CPU** | Load, average clock and fastest core, temperature, power draw, the number of cores (and of threads where a core runs two), the last hour, the programs with the most processor load. Without a sensor driver the clock comes from Windows' performance counter, as in the Task Manager; where that is missing too, it reads **Clock (estimate)** (**Takt (Schätzung)**) |
| **GPU** | Load, video memory in GB and percent, temperature and hot spot, core and memory clock, power draw and fan; with more than one graphics adapter a choice at the top. The last hour, the programs with the most graphics load and their video memory |
| **RAM** | Used, free and total memory and the memory type, the last hour, the programs with the most memory |
| **Drives** | Each drive's usage and free space, read and write speed, temperature, health and remaining life where the drive reports them |
| **Network** | Download and upload, cable or Wi-Fi, link speed, ping to the internet and to the router, packet loss, the last hour, and the speed test |
| **Temperatures** | Grouped by part (parts of the same model are numbered): the main temperature of each part (graphics cards also the hot spot), the sensor you tapped first and marked, and every other sensor with **Show all sensors** (**Alle Sensoren zeigen**); each with its lowest and highest value since EmberDeck started (or the last **Reset min/max**). Below, the sensor status: the last reading, why a CPU temperature is missing and **Start service** where that helps |

A value the PC does not report reads **Not available** (**Nicht verfügbar**), never an invented one.

**The last hour.** EmberDeck keeps about an hour of these values in memory and draws them as small charts with the
lowest, average and highest value. Where nothing was read (the PC slept, EmberDeck was closed) the line has a gap. The
values are read every 2 seconds while a hardware card or detail view is on screen, otherwise every 15 seconds. Nothing
is written to disk; the history starts over with every start of EmberDeck.

**Top programs.** The views **CPU**, **GPU** and **RAM** list the five programs that use the most. They are read only
while such a view is open (every 2 seconds), by program name; processes of one program are added up ("browser · 9
processes"). Memory is the private working set, like **Memory** in the Task Manager. Graphics load is the busiest
graphics engine of a program across all graphics adapters, with its video memory; it comes from Windows' performance
counters, and a graphics driver without them says so ([details](integrations.md#hardware-sensors)). Paths, command
lines and window titles are never read, and no administrator rights are needed. Network traffic per program is not
shown.

### Speed test

In the **Network** view, **Start speed test** (**Speedtest starten**) measures the PC's internet line: ping and jitter,
download and upload (several connections at once; the data limit follows the measured speed, about 50 MB down and 25 MB
up on slower lines and up to about 250 MB down and 100 MB up on fast ones, so at most about 350 MB in total; it stops
earlier once the speed is steady; the view always says that a test transfers up to about 350 MB) and the ping under
load. A test takes about 10 to 30 seconds and shows its phase and the current speed; **Cancel** (**Abbrechen**) stops
it. Only one test runs at a time, and only when you start it, never on a schedule. On a connection that Windows counts
as metered (for example a mobile hotspot), EmberDeck first asks whether to measure anyway (**Measure anyway**,
**Trotzdem messen**).

**Test provider** (**Messdienst**) chooses who measures. **Cloudflare** (`speed.cloudflare.com`) is the default: it sees
your IP address and the result. **LibreSpeed** is a public server in Frankfurt run by Clouvider
(`fra.speedtest.clouvider.net`): the operator sees your IP address and the amount of data transferred. It is useful when
Cloudflare refuses a test or you want a second opinion. The choice holds until you close EmberDeck; it never switches by
itself, and a refused test names the provider and the reason ([privacy](PRIVACY.md#connections-to-the-outside)). The
last 50 results (time, download, upload, ping, jitter, ping under load, cable, Wi-Fi or mobile, provider) are kept in
`speedtest-history.json` in the data folder and shown below the button with a small chart. The result depends on the
server (with LibreSpeed the way to Frankfurt) and on what else uses the line; as the data limit ends a direction after a
few seconds on very fast lines (around 1 Gbit/s and more), they can still be measured somewhat lower than they are.

<p align="center">
  <img src="media/speedtest.webp" width="49%" alt="The network view with a finished speed test: download, upload, ping, jitter and ping under load, and the recent measurements with two small charts">
  <img src="media/speedtest-running.webp" width="49%" alt="A speed test in progress: the phase Measuring download with the current speed, a progress bar and Cancel, above it the charts of the last hour">
</p>
<p align="center"><img src="media/phone-hardware-sheet.webp" width="30%" alt="The same processor details in a phone's sheet, in a generic phone frame, with the tabs in one row that swipes sideways"></p>

## Editing the layout

<p align="center"><img src="media/edit-mode.webp" width="80%" alt="Edit mode: dots show the grid, a dashed line and a round grip mark every widget, the chosen one has its name, settings and bin beside it, and the bar at the bottom says Customise layout and offers Undo, Redo, Discard, Widget, Page and Done"></p>

1. Open **Settings** and tap **Customise layout** (**Layout anpassen**). EmberDeck switches to the Home view. The button
   follows how EmberDeck is used: with a second screen it opens this editor. With **Phone & tablet** alone it is called
   **Customise phone layout** (**Handy-Layout anpassen**) and opens the device in the window **Phone & tablet**, see
   [arranging and setting up a device](phone-and-tablet.md#arranging-and-setting-up-a-device); nothing you do there
   changes the PC's pages. Without a paired device it says to pair one first. With **Both** it is called **Customise
   layout …** (**Layout anpassen …**) and asks **What do you want to customise?** (**Was möchtest du anpassen?**): **PC
   screen** (**PC-Bildschirm**) or one of the devices. In the editor the bar at the bottom says what you are customising
   and whether it is saved, dots show the grid, and a dashed line marks every widget you can move. Three short lines tell
   you what to do; they go when you touch something.
2. **Move** a widget by dragging it anywhere on the card. What lies under your finger or pointer decides: in the **middle
   of another widget** the two swap place and size (**Swap**, **Tauschen**), or, if one of them would get too small for
   that, both keep their size and the others make room; at its **edge** the widget goes in beside it and the others make
   room; on **free space** only this widget moves. You see the result before you let go, and <kbd>Esc</kbd> puts
   everything back. If there is no room, EmberDeck says so and nothing changes. **Resize** a widget with the round grip on
   its corner at the bottom right. On touch, simply drag; there is no need to hold first. While you resize, the card snaps
   to the size it will get and shows its content as it will look; a dashed frame follows your finger. A neighbour in the
   way moves aside when there is room next to it (cards below move down). If there is no room, the frame turns red with
   **No room**.
3. **Widget** opens the library, **Add widget** (**Widget hinzufügen**). See [The widget library](#the-widget-library)
   below.
4. **Page** (**Seite**) adds a page. With more than one, **Delete page** (**Seite löschen**) removes the page you see; if
   it has widgets, a second tap confirms. An empty page offers to delete it again.
5. Tap a widget: its name, the settings icon and the bin appear beside it. The settings icon offers its options, the bin
   removes it after a question. The widget's own choices come first (for **PC controls** the tiles: tap to add or
   remove, the order follows your taps), then **Look** (label, card style, accent colour, title row; tap to open),
   **Interaction** (the long press on the card), **Position and size** (column, row, width and height in steps, for the
   keyboard or instead of dragging; if exactly one widget is in the way, **Swap places** (**Plätze tauschen**) appears
   below) and moving to another page, which then shows that page. Changes take effect right
   away, also when you close the window with Escape, the X or a tap beside it; **Undo** takes them back. **Remove**,
   **Duplicate** and **Done** stay at the bottom of the window. **Remove** asks first; afterwards the message offers
   **Undo**. A copy or a moved widget that had to be made smaller to fit says so.
6. **Undo** / **Redo**, or <kbd>Ctrl</kbd>+<kbd>Z</kbd> and <kbd>Ctrl</kbd>+<kbd>Y</kbd>. They cover the changes made
   since edit mode was opened; changes from before (an accent colour, a note) stay, and changes EmberDeck makes by
   itself are never undone. **Discard** (**Verwerfen**, second tap confirms) brings back the Home pages as they were
   when you started editing.
7. **Done** locks the layout again. Everything is saved automatically.

If there is no room where you resize a widget, the layout springs back, the widget is marked red and a
message says why. Outside edit mode, widgets cannot be moved, so tapping a busy panel never rearranges it.

### The widget library

The library shows each widget before you add it, as it will look on your dashboard:

- **Find a widget.** On the left are the search field (typos and other words are fine, for example "lautstarke" or
  "sound"; opened with the mouse or the keyboard, the field takes the cursor), below it the categories
  **All** (**Alle**),
  **Custom** (**Eigene**: your own templates first, then **Custom widget**), **Time & info**
  (**Zeit & Info**), **System**, **Media & audio** (**Medien & Audio**), **Control** (**Steuerung**), **Smart home**
  (**Smart Home**), **Games** (**Spiele**) and **AI & development** (**KI & Entwicklung**), and the list. Widgets that use
  an optional service say so (for example **Optional: Home Assistant**). The largest free area of the page is given in
  cells of the grid you see (in portrait, of the portrait grid).
- **See it live.** The small pictures in the list read no live data; some are drawings. On the right is the chosen
  widget itself: the real widget with your own data in the current theme, at the size it will get in your grid
  (landscape or portrait, 12 or 24 columns). It is scaled down to fit, never enlarged, and you cannot tap into it. Only
  this one widget runs; it stops when you choose another one or close the library. **Shortcuts** and **Custom widget** show an
  example there; on your dashboard they start empty.
- **Pick a size.** **Small** (**Klein**) is the smallest size the widget works at, **Medium** (**Mittel**) its usual
  size and **Large** (**Groß**) up to half again as large, as large as the page still has room for. When only a smaller
  size fits, **Fitting** (**Passend**) fills the free room. **Custom** (**Frei wählen**) sets the width and height
  yourself. Sizes are given in cells of your grid. A size with a small page symbol goes onto a new page. The small map
  beside the sizes shows where the widget goes, and the line under the preview says the same in words. If your screen
  stands in portrait and only the page's landscape arrangement is too full, **Add here** (**Hier hinzufügen**) says that
  the cards there will move or shrink, and the message offers **Undo**.
- **Quick options.** Some widgets offer one choice right there, for example **Hardware** (**Appearance**: values and
  bars, numbers or history), **Timer** (kitchen timer or music sleep timer), **AI Center** (Codex or Claude Code),
  **Usage limits**, **PC actions** (the group or one action), **Audio mixer** and **Clock & date** (the
  [design](#clock-designs), shown as small clocks). The preview follows at once, and the
  choice goes into the new widget. Everything else stays in the widget's settings.
- **Missing connection.** If a widget needs something that is not set up yet (Home Assistant, Discord, a weather
  location, Codex or Claude Code), the preview shows the widget's real "not connected" state, never made-up data.
  **Set up** (**Einrichten**) closes the library and opens the matching settings section.
- **Add** (**Hinzufügen**) puts the widget on the page at the chosen size; if it does not fit there, **Add on a new
  page** (**Auf neuer Seite hinzufügen**) creates a page right after this one and shows it. **Undo** takes it back.

Keyboard: the arrow keys move through the list (the preview follows), <kbd>Enter</kbd> adds the chosen widget, and
<kbd>↑</kbd> on the first entry goes back to the search. On small or portrait screens (for example 800 × 480 or a panel
in portrait) the list comes first; tapping a widget opens its preview as a page of its own with a back arrow. For a
phone or tablet you do not need the library: in the window **Phone & tablet** all widgets stand at the left, ready to
drag onto the device, see [cards and pages](phone-and-tablet.md#cards-and-pages).

<p align="center"><img src="media/widget-library.webp" width="80%" alt="Widget library: search, categories and list on the left, the chosen widget live with its sizes and quick option on the right"></p>
<p align="center">
  <img src="media/widget-library-setup.webp" width="49%" alt="The library with Home switches chosen while Home Assistant is not connected: the preview shows the real not-connected state and a Set up button">
  <img src="media/widget-library-small.webp" width="40%" alt="The library on a small 800 by 480 panel: the preview of the Timer as a page of its own with sizes, the page map and a size of your own">
</p>

## Your own widgets

**Custom widget** (**Eigenes Widget**) shows what you choose and does what you choose, without code. You edit it on the
PC's dashboard, or for one device in the window **Phone & tablet**; a phone or tablet itself never edits.

<p align="center"><img src="media/widget-editor.webp" width="80%" alt="The editor of a custom widget: at the left the shelf with the PC's values, at the right the real widget My PC with three rings, the download as a history and the button Mute mic"></p>

**Ways in.** In everyday use the dashboard has no edit buttons:

- Hold the widget, right-click it or press the menu key, then tap **Edit widget** (**Widget bearbeiten**). If the card or
  one of its parts has a long press of its own, that one runs instead; use one of the other ways then.
- While you [customise the layout](#editing-the-layout), a pencil stands on the card.
- The card's settings have **Edit widget**, too.
- A new one from **Add widget** (**Widget hinzufügen**) starts empty and opens at once. **See ready-made ones** (**Fertige
  ansehen**) leads to the templates. An empty widget on the dashboard opens with a tap.

**How it works.** The dashboard steps back, your real widget stands at the right, the shelf at the left. On an upright
screen, and for a very wide widget, the widget is above and the shelf below.

- **Tap something on the shelf** and it is in the widget. The tiles show what the value is right now. The search
  understands everyday words in English and German.
- **Tap a part of the widget** to change it: its name, its look (**Number**, **Ring**, **Bar**, **History**), its size,
  or **Red when it gets too much** (**Rot, wenn es zu viel wird**) with a limit you set with − and +. **More settings**
  (**Mehr einstellen**) has the value it reads, unit, decimals, range, colour, what a tap and a long press do, and rules
  that show another colour or hide the part. A part whose look has no room on this card says so and shows its number.
- **Button or switch** (**Knopf oder Schalter**, under **More settings**): a switch shows whether something is on, and its tap
  may do something else than what it shows, for example show a lamp and open a web page.
- **Ask every time** (**Jedes Mal fragen**) is under **More settings**, and in sight as soon as a button does several things or
  would end your Windows session. What you build starts at once, also a restart; with this switch EmberDeck shows before every
  run what is about to happen, for the tap and for the long press separately. It is on for buttons that lock, sleep, sign out,
  restart or shut down the PC and were there before 0.36.
- **Drag** to put something in a certain place, to sort the parts, or onto **Let go here to remove it** (**Hier loslassen
  zum Entfernen**). Nothing needs dragging: the arrows and the bin of an open part do the same.
- **With the keyboard** arrows go from tile to tile, Enter adds, Shift and the arrows sort a part, Delete removes it,
  Ctrl+Z goes a step back and Escape closes one thing after the other.
- On and off are shown in words (**On**, **Muted**), also on a button, inside a text and for who speaks in Discord. A
  widget from before 0.36 keeps its 1 and 0 until you switch on **In words** (**In Worten**) for that part.
- Everything counts at once and is saved by itself. Undo goes back step by step, but never behind the moment you opened
  the editor. If you empty a widget that had something in it when you opened it, the one from before stays. A new one may stay
  empty.

**Values and buttons:** sensors, network, media, sound, Discord, the running game, time, EmberDeck itself, drives,
battery, power plan, sleep timer, Home Assistant and a value you calculate yourself; buttons and switches for EmberDeck,
music, the PC, Discord, your shortcuts, [audio profiles](#audio-profiles), Home Assistant and web pages; text and pictures.
Under **Buttons** (**Knöpfe**), **Apps, keys and more** (**Apps, Tasten und mehr**) has everything a
[shortcut](#shortcuts-pc-actions-and-hotkeys) can do: start apps and games, open folders and pages, press keys, type a text,
set the sound or HDR. **Do something else after it** (**Danach noch etwas tun**) adds more steps, for a long press as well. A
button that starts a program shows the program's icon. A widget holds up to twelve parts.

**The whole widget** (the button beside **Done**): the arrangement (**Anordnung**), **Side by side** (**Nebeneinander**),
**Stacked** (**Untereinander**) or **Grid** (**Raster**). It stays as long as every part has room in it. On a card too flat
or too narrow for that, the parts move into other rows, in the same order, instead of being cut off.

**Templates.** Eight ready-made widgets and your own ones. Where you have already built something, a template first only
shows itself. **Apply** (**Übernehmen**), **Done** (**Fertig**) or simply going on with it takes it, **Back** (**Zurück**)
leaves it. A message then says that your widget was replaced, and **Undo** in it brings yours back, also after **Done**.
**Keep as a template** (**Als Vorlage merken**) keeps the widget as it is now.

**Files.** Save a widget as `*.emberdeck-widget.json` or load one:

- **Save as a file** (**Als Datei sichern**) shortens web links to their address and path: parameters after `?`, anchors
  after `#` and a name or password before the host are left out, so a shared file does not carry access keys. A message
  says how many links were shortened.
- The file also holds what your buttons do. Programs, folders and addresses are missing in it, because they belong to your PC;
  choose them again on the other one.
- **Load from a file** (**Aus Datei laden**) first shows a preview: the widget's name, its parts, the data it reads
  (sensors, media, Home Assistant entities …) and every action with what it does (switch a Home Assistant entity, open a
  web page, a PC action, an EmberDeck action, a shortcut or audio profile that is missing on this PC). Nothing is in your
  widget until you tap **Load** (**Laden**), and loading runs nothing.
- A file is refused, not loaded in part, when it is not a valid template, when a text contains hidden control or
  direction characters, when a web address has a name or password before the host, or when a Home Assistant entity
  is not a valid entity ID.
- Actions from a file that could do harm (Home Assistant, web pages, Discord, PC actions that end the session and the like)
  ask once, before their first run; the preview says which ones. After **Run** (**Ausführen**) they count as your own.

## Themes and backgrounds

**Settings → Themes** starts with **Interface design** (**Oberflächendesign**): **Classic** has calm, solid surfaces;
**Glass** shows the background through the cards and bends it at their edges; where it is very bright, a card lets less
light through, so the text stays readable. A tap applies it at once. The choice is independent of theme, light or dark,
colours and card style, and your layout stays as it is. Without a choice you see **Classic**; the first-run setup offers
the same two, and after the update to the version that brought them EmberDeck asks once. Phones and tablets follow the PC unless a device has [its own
design](phone-and-tablet.md#arranging-and-setting-up-a-device). **Flat dark** and **Reduce transparency** (also when it
is set in Windows) keep the cards solid in both. **Glass** with the theme's animations switched on needs noticeably more
computing power than **Classic**; with **Reduce motion** (the default) the difference is small.

With **Glass** you also choose the **Glass strength** (**Glasstärke**): **Clear** (**Klar**), **Normal**, **Frosted**
(**Milchig**) or **Dense** (**Dicht**), from a sharp view of the background to hardly any. It applies wherever **Glass** is
shown, on the PC, phones and tablets.

Below it are ten themes, each with a light and a dark variant: Ember (the default), Honey bear, Fireside evening, Neon
horizon, Cat café, Winter magic, Cherry blossom, Deep sea, Starry night and Flat dark (**Schlicht**). A theme changes the
whole interface: colours, the drawn background with gentle animation, particles, card decoration and touch feedback. Flat
dark is the calm exception: near-black cards with a thin border, one orange accent, a black background and no glass,
particles or decoration.

From 1 December to 6 January there is one more: **Christmas Eve** (**Weihnachtsabend**), with its scene as the
background **Christmas room** (**Weihnachtszimmer**). When 6 January is over, both leave every list by themselves. If you
use the theme then, also as a [theme per view](#automatic-views), the design you had before comes back in the brightness
you have chosen, and a short message says so. Your own themes made from it are only hidden until the next December.

<p align="center">
  <img src="media/theme-winter.webp" width="32%" alt="Overview in the Winter magic theme with a snowy forest">
  <img src="media/theme-bear-light.webp" width="32%" alt="Overview in the light Honey bear theme">
  <img src="media/settings-themes.webp" width="32%" alt="Theme settings with the choice between Classic and Glass and a card for every theme">
</p>

Each theme can be adjusted: accent colour (**Keep this colour** adds a colour from the colour wheel to the dots),
background picture, kind and amount of particles, animation strength, touch feedback, mascot and card decoration.
Particles, animations and touch feedback only show with **Reduce motion** switched off (see below); while it is on,
the theme settings say so and **Turn motion on** (**Bewegung einschalten**) switches it off. The **Tap feedback**
(**Tipp-Feedback**) answers every tap on a button, on the dashboard as in the settings: **With theme symbols** (**Mit
Theme-Symbolen**), **Wave only** (**Nur Welle**) or **Off** (**Aus**); right below it you can try it out.

**Own theme** (**Eigenes Theme**) adds your own colours on top of any theme: the card colour, windows and menu bar, the
particle colour and the tint and colour strength of the whole interface. Switch **Use own colours** off to return to
the theme's colours; every colour can be reset on its own. Save the result as your own theme, export or import it as
`*.emberdeck-theme.json`, and give each view its own theme (for example a darker one for Standby).

**Settings → Backgrounds** uses one of the drawn scenes or your own picture or GIF, a video, a slideshow from a folder
or a Wallpaper Engine item (optional: subscribed Workshop items and your own projects; video and web wallpapers play
live, scene wallpapers show their preview; while a game runs, in Standby and with reduced motion videos pause, a web
wallpaper shows its preview and a GIF its first frame). Wallpaper Engine installed while EmberDeck runs is found when
you open the choice. Web wallpapers may not fetch data from the internet or your network; for one that shows online
data (weather, news), tick **Allow online access for this web background**. Brightness, tint,
dimming and blur are adjustable. **Appearance** sets the language, display size, text size, spacing, corner radius,
card style (glass, solid, no fill or outline only), fonts and reduced motion or transparency. A card style, an own card
colour or an own background you chose goes before the design. The text size applies to every card; small cards limit it
so that nothing is cut off.

**Reduce motion** (**Bewegung reduzieren**, under **Appearance**) is **on by default**: in a new installation, after
**Reset everything and set up again** (**Alles zurücksetzen und neu einrichten**), and once for existing profiles
with the update after 0.26.0. It turns off particles, touch feedback and the animations of themes, backgrounds and
windows, and pauses video wallpapers; the start animation shows only the logo. What you need to see stays: buttons
light up while pressed instead of shrinking, and Standby still moves its content a few pixels every minute against
burn-in (it jumps instead of gliding). To get the motion back, switch **Reduce motion** off, tap **Turn motion on**
under **Settings → Themes**, or choose **Calm**, **Gentle** or **Lively** under **Animations** in the setup. Once
switched off, it stays off; the theme's motion still pauses by itself while a game runs, in Standby, on battery and
after a few minutes without input at the PC.

Windows has a switch of its own, **Settings → Accessibility → Visual effects → Animation effects** (**Einstellungen →
Barrierefreiheit → Visuelle Effekte → Animationseffekte**), and EmberDeck follows it: while it is off, particles and
animations stay off here too, and the tap feedback only lights up briefly, without movement. The theme settings and
**Appearance** then say so, and **Open the Windows setting** (**Windows-Einstellung öffnen**) leads there. A phone or
tablet follows its own switch for less motion in the same way.

## Automatic views

EmberDeck can switch views by itself (**Settings → Automatic modes** → **Switch views automatically**). This is **off**
by default; the first-run setup explains it in the last step and lets you switch it on.

| View | Switches on when |
| --- | --- |
| Gaming | A game runs (Steam, Epic Games, Ubisoft Connect, games from the Windows games list, typical game folders, unknown full-screen games) or a program you added |
| Development | A Codex or Claude Code task is active, or a code editor is in the foreground |
| Discord | You join a voice channel or Discord is in the foreground |
| Media | Music or video plays |
| Standby | Nothing happens for a while (10 minutes by default) |

You can turn each rule on or off, change their order and pick the view to return to. Choosing a view yourself pauses
the automatic switching until your activity changes; it can be turned back on in the settings.

**Own triggers** (**Eigene Auslöser**, under each rule) add your own reasons for a view:

- **Programs in the foreground**: process names, one per line (for example `vlc` for Media or `obs64` for Discord
  Stream), compared like Development's **More programs**: the program you work in, with or without `.exe`, in any
  case. Development keeps its own list.
- **At set times** (**zu festen Uhrzeiten**): a daily window in whole hours, also past midnight (for example Standby
  from 23 to 7). The end hour is outside the window; the same hour for both never applies.

A trigger only makes its view apply. When several views apply, the higher one in the list still wins, and the switch
delay applies as for every rule. Standby's OLED protection still starts only after the idle time, not from a time
window or program.

**Also turn on OLED protection** (**Auch OLED-Schutz einschalten**, under the Standby rule, off by default) blacks out
the other screen as well when Standby starts after the idle time, like the OLED tile. It waits while music or a video
plays, while a game or another full-screen app is open (Windows reports full screen, presentation or "busy") and while
the Gaming, Media or Discord view would apply. Any click, tap or key ends it. It starts only while EmberDeck is full
screen on its panel, never from a window (a second EmberDeck copy in a window never blacks out the panel).

## Shortcuts, PC actions and hotkeys

You set up shortcuts on the PC's dashboard, in the same way as [your own widgets](#your-own-widgets): hold the **Shortcuts**
card, right-click it or press the menu key, then tap **Edit shortcuts** (**Shortcuts bearbeiten**). While you [customise the
layout](#editing-the-layout), a pencil stands on the card, and a **+** in a free place. A new card starts empty and opens at
once: tap at the left what its first button should do. If you have buttons on other cards already, **View** (**Ansehen**) puts
those first on the shelf. **Settings → Shortcuts** lists your
cards of every view and of your devices. A shortcut **On no card** (**Auf keiner Karte**), for example one that only starts on a
long press, is listed below them: tap it to change it. The card of a phone or tablet is edited in the window **Phone &
tablet**; the device itself never edits.

<p align="center"><img src="media/shortcut-editor.webp" width="80%" alt="The editor of the shortcuts card: at the left the shelf with the search, the areas Apps, Open, Keys, Capture, PC and Several and the open programs, games and apps, at the right the real card with nine buttons"></p>

- **Choose from the shelf.** A tap puts a button onto the card:
  - **Apps**: what is open now, your games and all installed apps. A program that is not there you choose as a file.
  - **Open** (**Öffnen**): web pages, folders, files, scripts, Windows tools and settings, and bringing a window to the front.
  - **Keys** (**Tasten**): **Your own keys** (**Eigene Tasten**) takes the combination as you press it. Without a keyboard
    choose **Tap on the screen** (**Auf dem Bildschirm tippen**) and tap the keys in any order, F13 to F24 as well. There are
    also ready-made ones such as **Copy** (**Kopieren**), and a text EmberDeck types for you.
  - **Capture** (**Aufnahme**): [screenshots](#screenshots) and [the last seconds as a clip](#the-last-seconds-as-a-clip). With several screens you choose at the button which one a
    screenshot takes: **Where you are working** (**Wo du gerade arbeitest**) or **Always the same one** (**Immer derselbe**).
    For a clip you choose **How much** (**Wie viel**): everything that is being kept, or a length.
  - **PC**: music and sound, screens, the PC, EmberDeck and, if they are set up, Discord, Home Assistant, Spotify, Claude Code
    and Codex (all optional).
  - **Several** (**Mehreres**): ready-made sequences such as **Good night** (**Gute Nacht**), or put one together yourself.

  The search goes through all of them and understands everyday words in English and German.
- **Tap a button on the card** to change it. Name and symbol come by themselves: a program shows its own icon, everything else
  a line symbol. Both can be changed, also to a picture of your own.
- **Several things in a row:** **Do something else after it** (**Danach noch etwas tun**) adds a step. The steps are cards you
  sort, twelve at most, with pauses of 60 seconds in all. Locking, sleeping, restarting, shutting down and turning the
  screens off always stay the last step.
- **Try it out** (**Ausprobieren**) runs the button right there and shows at each step whether it worked; after a mistake it
  goes on from that step. Sleep, hibernate, sign out, restart and shut down are left out then; the editor says which step it
  leaves out.
- **Every card has its own choice of buttons.** A new button appears only on the card you add it to. If a card should show
  every shortcut, also ones that come later, choose **All shortcuts** (**Alle Shortcuts**) under **Set up the whole card**
  (**Ganze Karte einstellen**), beside **Done**; your own choice is kept meanwhile. A button that stands in several places is
  one shortcut: change it once, and it changes everywhere. The editor says so.
- **Shortcuts of their own for programs** (**Eigene Shortcuts je Programm**, off by default) is under **Set up the whole
  card** as well. While a program you choose is in front, the card shows the buttons you set up for it and, where it has room,
  the program's name above them. **All other programs** (**Alle anderen Programme**) stands for the usual buttons. It works on
  the PC; phones and tablets show the usual ones.
- **More settings** (**Mehr einstellen**) has the group, the place on the card and, for programs and scripts, start arguments
  and start folder. **Ask every time** (**Jedes Mal fragen**) is there as well, and in sight as soon as a button does several
  things or would end your Windows session.

What starts, and when EmberDeck asks:

- Programs and scripts you choose as a file need a full path on a local drive; network and device paths are refused. Such a
  program is always an `.exe` file: EmberDeck does not start link files (`.lnk`, `.url`), and batch files (`.bat`, `.cmd`) belong under
  **Script** (**Skript**).
- What you built yourself starts at once, whatever it does. To see every time what is about to happen, switch on **Ask every
  time** (**Jedes Mal fragen**) in the shortcut. The question on the PC then has a box **Don't ask again** (**Nicht mehr
  fragen**): tick it and choose **Run** (**Ausführen**), and the switch is off again.
- Several steps are checked together before the first one runs (for example whether the file, the game or the smart home
  device is there), and if the shortcut asks, it asks one question for all of them. The steps then run in order; the
  first one that fails ends the run, and the message names it. A shortcut that is still running does not start a second
  time; only louder, quieter and the next or previous one count every quick tap.
- An **HDR** step (**HDR on or off**, **HDR an oder aus**) switches one screen or all of them. To turn all of them over: if
  every screen that supports HDR is on, all go off, otherwise all go on. Screens that cannot are passed over; only if none
  can does the step fail. A chosen screen that is off or not connected ends the shortcut with a message, and no other screen
  is switched instead. After you moved it to another port, choose it again in the shortcut.
- Keys go to the program you used before EmberDeck (for example the game or editor in front), not to EmberDeck.
- A shortcut from a file asks once, before its first start, on the PC or on the phone or tablet you start it from, and shows
  everything it does. After **Run** (**Ausführen**) it counts as your own, in all your profiles; after **Cancel**
  (**Abbrechen**) it asks again next time. Steps that can do no harm (music, volume, brightness, HDR, a view, a timer, a
  Windows page and the like) do not ask.
- A step or shortcut you move or copy takes this along; one you change is your own. Several steps that you have already, but
  in an order or combination that came from the file, ask as well.
- EmberDeck cannot see who made a file or who built a step. So a file you saved yourself asks once, too, when you read it on
  another PC, and so does something you build that does exactly the same as a step from a file you have not agreed to yet.
  What you deleted counts for this until no profile and no daily backup holds it any more.
- Shortcuts marked before 0.36 (imported ones, and those with the old **Confirm before running**) go on asking every time.
  EmberDeck cannot tell the two apart; **Don't ask again** (**Nicht mehr fragen**) ends it with one tap.
- Buttons and long presses that lock the PC, sleep, hibernate, sign out, restart or shut down and were there before 0.36 go on
  asking every time, as they always did. **Don't ask again** (**Nicht mehr fragen**) ends it for that button; new ones start at
  once. A Discord button (mute, deafen) that came from a file before 0.36 counts as your own: EmberDeck cannot tell the two apart.
- Games that were added by hand in an imported profile ask before their first start.
- The question says why it asks and lists what happens, the program with its full path, the complete arguments and the
  start folder. Where only some of the steps came from a file, those are marked **(from the file)** (**(aus der Datei)**).
  Names and words that come with the profile, such as its label, an audio profile, a theme or a Discord channel, are marked
  **(from the profile)** (**(vom Profil)**). In a text that is typed, `[Enter]` marks where the Enter key is pressed.
- Hidden or direction-changing characters are shown as `[U+…]`. In paths, addresses and arguments every character outside
  plain ASCII is highlighted; in a text to type, only a letter of another alphabet that stands in for a Latin one.
  **Cancel** (**Abbrechen**) is preselected; after it nothing starts, and a short message says so.
- News feeds of an imported profile that point into your home network (a name without a dot, `.local` and similar, or
  a private IP address) are not fetched until you press **Allow fetching** in the widget.

A key combination has up to five keys, for example `Ctrl+Shift+M`, `Alt+Left` or `RCtrl+Num7`.
Allowed are letters, digits, `F1`–`F24`, `Ctrl`/`Alt`/`Shift`/`Win` (also `RCtrl`, `RAlt`, `RShift`), the arrow keys
`Up`/`Down`/`Left`/`Right`, `Home`/`End`/`PgUp`/`PgDn`, `Ins`/`Del`, `Tab`, `Space`, `Backspace`, `Enter`, `Esc`,
`PrintScreen`, `Pause`, `ScrollLock`, the number pad `Num0`–`Num9`, `NumPlus`, `NumMinus`, `NumMultiply`, `NumDivide`, `NumDecimal`
and the media keys `PlayPause`, `NextTrack`, `PrevTrack`, `Stop`, `VolumeUp`, `VolumeDown`, `Mute`. Punctuation keys are
left out because they sit in different places on different keyboard layouts. EmberDeck sends the keys with their real
scan codes, so games that read the keyboard directly see them too. Windows does not let keys through to a window that
runs as administrator; EmberDeck then says so instead of failing silently.

On the full-screen panel, tapping or clicking the deck does not take the keyboard from the program in front, so a game
keeps its focus. Only while a text field or a window of the deck is open does the deck take the keyboard, and it gives
it back afterwards. In window mode EmberDeck behaves like any other window: it has the normal dark Windows title bar
with minimise, maximise and close; drag it by the title bar to move it and resize it at its edges. Window mode is the
setup before you choose a screen, the window **Phone & tablet** when EmberDeck runs for phones and tablets only, and
full screen switched off; full screen on the panel stays without a title bar and starts there directly.

**PC actions** can lock the PC, sleep, turn the screens off, hibernate, sign out, restart and shut down. Lock, sleep,
hibernate, sign out, restart and shut down always ask first in the **PC actions** widget, the
**PC controls** and the menu bar; a shortcut and a button of your own widgets ask only with **Ask every time**, which is on
for buttons from before 0.36. The
confirm button only works after about half a second and **Cancel** (**Abbrechen**) is preselected, so a double tap cannot
confirm by accident. Only **Displays off** (**Bildschirme aus**) runs at once, because any input wakes the screens. A
global lock hotkey stays immediate, like <kbd>Win</kbd>+<kbd>L</kbd>.

**Settings → Hotkeys** turns global hotkeys on (they are off by default) and assigns key combinations, for example to
mute the microphone, toggle do not disturb or OLED protection, control media, mute Discord, switch views, show and
hide EmberDeck, **Sleep timer 30 minutes on/off** or **Next power plan**. Combinations already used by Windows or other
programs are flagged. Hotkeys can be turned off completely.

### Screenshots

The **Capture** card (**Aufnahme**) takes a picture of a whole screen, also of the one EmberDeck is on. It is saved as a PNG
file in full size and copied, so you can paste it right away. The key says what became of it, and larger cards show the
last picture with **Copy** (**Kopieren**), **Open** (**Öffnen**), **Show in folder** (**Im Ordner zeigen**) and **Delete**
(**Löschen**). A tap on it leads to the last 24 captures. Locking Windows clears the card: earlier captures are then only
behind **Recent captures** (**Letzte Aufnahmen**).

<p align="center"><img src="media/widget-capture.webp" width="60%" alt="The Capture card with the keys Screenshot, Area and Last 30 s, the last one with its accent edge because the last seconds are being kept; below them the clip just saved with its length, time and size and a screenshot from before (demo pictures)"></p>

If Windows does not let EmberDeck save, for example because the drive is full, the picture is kept for ten minutes, up to three
of them together. Tap the key to try again, to choose another folder or to throw them away; that tap takes the next picture as
well. Without a capture card on the page EmberDeck shows a message with the way to another folder. If you quit EmberDeck in the
meantime, it saves the picture to its own folder in your pictures if it can.

**Settings → Capture** (**Einstellungen → Aufnahme**) holds the two folders (**Pictures › EmberDeck** for screenshots and
**Videos › EmberDeck** for clips, unless you choose others), **Copy right away** (**Gleich kopieren**) and a keyboard shortcut
for the screen you are working on, which also works in a game. All of it belongs to this PC and is never part of a profile or an
export. Own widgets, the long press of a card and the buttons of a shortcut card can take a screenshot too.

Protected videos stay black in a screenshot, and there are none over Remote Desktop. What a phone or tablet can do with the card:
[direct controls](phone-and-tablet.md#direct-controls).

### An area or a window

**Area** (**Bereich**) is one more key for the **Capture** card (**Aufnahme**). The PC's screens freeze: drag for an area or click
a window. <kbd>Esc</kbd>, the right mouse button or a second tap on the key cancels. While a game is in front, the key takes the
whole screen instead, so the game stays in front.

### The last seconds as a clip

The **Capture** card (**Aufnahme**) can also save what just happened. This is off until you switch it on, and needs Windows 11
and a graphics card that can encode H.264; if yours cannot, the card says so.

- **Choose the length beforehand** in the card's settings: the last 15 or 30 seconds, 1, 2 or 5 minutes, or **Own …** (**Eigene
  …**) from 5 seconds to 5 minutes. Every length becomes a key of its own, beside those for screenshots, six keys at most.
- **The first tap asks once** whether EmberDeck may keep the last seconds ready: **Only in games** (**Nur in Spielen**),
  **Always** (**Immer**) or **Not now** (**Nicht jetzt**). Then the key fills up until it says **Keeping 30 s** (**Hebt 30 s auf**),
  and each further tap saves a clip.
- **What is in it:** the picture of the whole screen, private windows and messages on it too, and the sound of the PC, so also
  voices from calls. Let the others know. Your microphone is not recorded.
- **Only in games** holds for as long as the game runs, also while it is minimised and you are on the desktop, and up to two seconds
  longer. After a game you have a minute to save its end.
- **Until you tap, everything stays in memory.** Locking Windows, sleep and switching users throw it away. The clip is an ordinary
  MP4 file in the folder you chose (by default `Videos\EmberDeck`). EmberDeck uploads nothing.
- If a clip cannot be saved, for example because the drive is full, it waits for ten minutes, up to three captures together, also when
  Windows is locked meanwhile, because you asked for it. Tap the key to try again, to choose another folder or to throw them away; that
  tap saves the new moment as well. Switching clips off on the PC throws waiting clips away too;
  switched off from a phone or tablet, they stay.

**You always see when seconds are being kept:** a sign stands at the end of the menu bar on every page (with the usage **Phone &
tablet**, **Handy & Tablet**, alone at the top of the window), and the icon in the notification area says **Clips ready** (**Clips bereit**).
There are several ways to switch it off:

- tap that sign: it opens **Settings → Capture** (**Einstellungen → Aufnahme**) with the choice **Keep the last seconds ready**
  (**Letzte Sekunden bereithalten**);
- tap the last picture on the card, or its empty place: the same switch stands below the captures;
- hold a clip key on the card, also on a [phone or tablet](phone-and-tablet.md#direct-controls) with the right **PC controls**
  (**PC-Steuerung**);
- **Keep clips ready** (**Clips bereithalten**) in the menu of the icon in the notification area.

The settings also have the memory it needs, which screen is kept, the quality, the sound, the folder and a keyboard shortcut with the
length it saves. All of it belongs to this PC: an imported profile or widget can never switch it on. If one brings a clip key
while you use none of your own, clips go off, and the next tap asks you again. While clips are off or wait for a game, the
shortcut says so instead of saving. The shortcut editor offers the last seconds as a button as well (**Capture**, **Aufnahme**).

## Game library

**Library** in the Gaming view or on the **Games** widget, or **Settings → Integrations → Open game library**, opens
the **Game library** with every game EmberDeck knows:
installed games from Steam, Epic Games, GOG, EA app, Ubisoft Connect, Battle.net and Rockstar Games, games from the
Windows games list and games you added yourself.

- **Search**, filter (all, installed, available, favourites, hidden), sort (name, last played, play time, launcher)
  and **Group by launcher**. A game listed by two sources is shown once.
- Tap a game to start it. **Rename or hide** corrects a name or hides a tool that is not a game; hidden games can be
  shown again under **Hidden**. For games EmberDeck can only start through a file it guessed (EA app, Battle.net and
  games from the Windows list), it shows that file once and asks before starting; the answer is remembered.
- **Add a game yourself:** **Choose EXE**, or **Search folder** looks through one folder you choose, once. EmberDeck
  never searches your drives on its own.
- **Read the library again** picks up games you installed while EmberDeck was running.
- With the optional Steam Web API key, Steam games you own but have not installed appear as **available** with
  **Install** ([details](integrations.md#games-and-fps)).

## Audio, media and notifications

- **Mixer** in the menu bar: a fader for the output, each app and the microphone, below them the output devices,
  microphones, [audio profiles](#audio-profiles) and a link to the Windows volume mixer. Every volume is set
  [the same way](#setting-a-volume).
- **Media:** any app that reports to Windows (music players, browsers, video players) can be controlled. Shuffle,
  repeat and seeking appear when the player supports them. With several players at once (for example Spotify and a
  video in the browser), the Media view and the window **Media controls** (**Mediensteuerung**) show one button per
  player. Music comes first by itself: while a music app plays, a stream or a video in the browser does not take its place;
  pause the music and a few seconds later the video shows. Tap a player to show and control that one instead
  (**Automatic**, **Automatisch**, goes back). Your choice lasts until that player closes, or stops while another one plays.
  Music in a browser tab counts as a video, because Windows only names the browser. The window opens from the cover or the **⋯** of a media widget. It also skips 5 seconds
  back and forward (several quick taps add up) and opens another music app, less those you took off that widget. The
  Media view has its own choice of apps (the pencil beside them), which also counts for the window when no widget
  opened it. The window is the Media view's player in a window, with the volume of the program that plays and the output device. On the PC the
  button of another player says in its tooltip what it plays, and a dot marks one that is playing right now. A music app
  that starts has no player in Windows until something was played in it. While music plays, a
  small *audio island* at the top of the Home and Gaming views gives quick access to the player. On Start pages without
  a media widget it has a row of its own above the cards, also while nothing plays, so nothing moves when music starts;
  on a page with a media widget it does not appear. If you already use your own dynamic island, switch it
  off under **Settings → Appearance → Audio island** (**Audio-Insel**); then it takes no room.
- **Track time:** every player shows the position and the length of the track. Tap the length to see the time left
  instead (**Show time left**, **Restzeit anzeigen**); the choice applies to every player and is kept on this PC. The
  timeline (the ring of the Media view, too) also works with the keyboard: arrow keys jump 5 seconds, Page Up and
  Page Down 30 seconds, Home and End to the start and the end.
- **Notifications:** EmberDeck collects notifications from hardware warnings, Home Assistant and AI tasks. Those from AI
  tasks leave the list by themselves once they are over. Delete the others one by one or all at once. **Do not disturb** pauses pop-ups. Sources, pop-up time and sound are set in
  **Settings → Notifications**. A pop-up stays while the mouse is over it; its **X** (or a swipe up) hides it and keeps
  it in the list, a swipe to the right deletes it, and **Undo** in the message at the bottom brings it back. In Standby there are no
  pop-ups: a new message stands in [the line at the bottom](#one-thing-at-a-time) instead.
- **Spotify library (optional):** with the [Spotify connection](integrations.md#spotify), **Up next** in the Media view
  (while another player is shown the button with the list symbol, **Open Spotify library**) shows the queue, playlists, liked songs, last played, search and
  the playback devices. A song tapped in **Liked songs** plays on with the songs after it, as in the Spotify app.
  Tapping a playlist opens its songs: **Play all**, or tap a song to play the playlist from there (Spotify shows own
  apps the songs only of playlists you own or collaborate on). Without Spotify, the Media view works as before with
  every player.

### Audio profiles

An audio profile saves a whole audio situation, for example "Headset" (headset as output and microphone, Discord a
little quieter) or "Speakers". Open the **Mixer** in the menu bar; below the devices, **Audio profiles**
(**Audioprofile**) lists your profiles. Tap one to apply it. **Create audio profile** (**Audioprofil anlegen**) or
**Manage** (**Verwalten**) saves the current state under a name; choose what it contains: **Output device**,
**Microphone**, **Device volumes** (output and microphone) and **App volumes** (the apps the mixer shows).
**Settings → Automatic modes → Audio profiles** opens the same list, since a profile can come with a view.

- A profile sets the output and the microphone as Windows default for everything, including calls, then the volumes.
- **With view** (**Bei Ansicht**) applies a profile automatically when the dashboard switches to that view, for
  example a headset profile for **Gaming**. Each view can have one profile; nothing changes when EmberDeck starts.
- In your own widgets, and for a long press on any card, **Audio profile** is available as an action.
- In a [shortcut](#shortcuts-pc-actions-and-hotkeys), **Apply an audio profile** (**Audioprofil anwenden**) is a step like any
  other. This does not ask; devices that were missing are named after the chain has run. A chain that names a deleted profile does not start.
- A device that is not connected is skipped and named, and so is an app that has no sound at that moment. A device
  whose Windows ID changed (for example after a driver update) is found by its exact name.
- The refresh button saves the current state into an existing profile; deleting asks once more.

### Kitchen timer: own time and repeating alarm

Besides the presets, the **Timer** widget has an **Own time** button (**Eigene Zeit**; on small cards a round timer icon
beside start and reset). It opens a window with hours, minutes and seconds: type a number (a phone shows its number
keyboard) or step with **−** and **+** (hours and minutes by 1, seconds by 5; stepping carries over, 55 seconds plus a
step is a minute). **Start** sets that length, from 1 second up to 24 hours, and starts the timer; **Enter** does the
same, **Escape** or **Cancel** (**Abbrechen**) leaves the timer unchanged. Under the fields, **Recently used**
(**Zuletzt benutzt**) lists your last five own times, newest first; one tap starts one again. The list is kept by
EmberDeck, so the PC and every phone or tablet that shows the timer offer the same five.

In the widget's settings, **Repeat the alarm until I end it** (**Alarm wiederholen, bis ich ihn beende**) makes the
alarm sound again and again once the countdown has run out: a short Windows sound every few seconds on the PC, and the
tone on every phone or tablet that shows the timer. **End alarm** (**Alarm beenden**) stops it everywhere. The button is
on the timer itself and, on the PC, also at the bottom of the window on every page and view, so the alarm can be ended
when the timer is not in view. Starting or changing the timer ends the alarm too. As a safety cutoff the alarm stops by
itself after 30 minutes. Without this setting the timer rings once, as before.

### Music sleep timer

The moon button in the Media view, or a **Timer** widget set to **Music sleep timer**, pauses the music after a while:
15, 30, 45, 60 or 90 minutes, an **Own time** (**Eigene Zeit**: hours and minutes, up to 12 hours, with your last five
own times to start again with one tap) or **After this track**. While it runs you can pause it, add **10 minutes
longer** or stop it. **Fade out** (**Leiser werden**: **Off**, **1**, **3** or **5 min**, one tap on the card, in the
picker or in the widget's settings; 1 minute by default) lowers the volume of the playing apps in the chosen time before
the end, never longer than the timer runs, and restores it afterwards. The timer works with every player that Windows'
media controls reach. On small cards, one tap starts 30 minutes and **+** (or a tap on the running timer) opens all
choices; on the narrowest cards the single button opens them.

## AI Center

**AI Center** (**KI-Center**) in the menu bar is the window for tasks you give to Codex or Claude Code. Both are
optional and need their own programs and accounts ([connecting them](integrations.md#connecting-codex-or-claude-code));
an agent that is not ready shows its next step here instead of a field. While a request of an agent waits that nothing
else on the screen shows, the entry in the menu bar reads **Approval waiting** (**Freigabe wartet**) and opens it. In a
menu bar without **AI Center**, **Notifications** (**Meldungen**) stands for the request until it is answered.

**The list** on the left holds all tasks: what waits for you and what is running first, then by day. The search looks at
titles and folder names. On a small window the list is a page of its own (**All tasks**, **Alle Aufgaben**, the button at
the top left). Below the list both agents show their state; a tap opens the agent's page with account, limits and the way
to its settings.

**A new task:** choose the agent, describe what to do and choose the project folder. EmberDeck offers the folders of your
latest tasks; **Other folder** (**Anderer Ordner**) opens Windows' own dialog or takes a path. **Explain project**
(**Projekt erklären**), **Find bugs** (**Fehler suchen**) and **Fix tests** (**Tests reparieren**) put a complete sentence
into the field, so you can start without a keyboard; the keyboard button opens the one of Windows. **Model** and
**Thoroughness** (**Gründlichkeit**) stay as you chose them last time. Claude Code can also start in a window of its own
(**In the terminal**, **Im Terminal**). `Ctrl+Enter` starts the task. A text you have not sent yet is still there after you
closed the window or looked at another task, until EmberDeck ends.

**While it runs** you read the answer as it is written. The view follows the end only while you are there; when you
scroll up it stays where you are, and **To the end** (**Zum Ende**) brings you back. Below stands what the agent does right
now, its plan if it has one, and **Cancel task**. When it needs you, the request stands there and **View and decide**
(**Ansehen und entscheiden**) opens the approval window; nothing is approved from the list itself.

**Afterwards** you go on writing in the same conversation. Three kinds behave differently, and each one says so:

- **Saved Codex conversations** from other programs go on in a copy of their own; the old one stays as it is.
- **Claude sessions from a terminal or an editor** are only shown. You answer where you started them.
- **Tasks in the terminal** go on in their own window. You can remove them once that window is closed.

**Remove** (**Entfernen**) takes a finished task you started here off the list; **Undo** brings it back for a few seconds.
When a conversation leaves the list because of another program, a text you had begun there moves to **New task**.
The **i** button shows folder, model, times and how full the context is.

**Links and code:** answers are shown as text. EmberDeck loads no pictures from them and never runs anything in them. A
link shows its real address and opens in your browser when you tap it; if the address is too long to be shown completely,
EmberDeck first shows it as a whole and asks. Code has a **Copy** button (**Kopieren**), and
characters in it that you normally cannot see are written out as ⟦U+…⟧.

**The limits** of your plan stand at the bottom, with the time they start anew. A tap opens them with **Refresh** for
Codex and, for Claude, **Refresh now** and the switch for the automatic refresh, because each reading uses a little of
your Claude plan.

## Screens, touch and OLED protection

**Settings → Display & devices** (**Anzeige & Geräte**, formerly *Windows & monitor*) chooses the screen, full
screen, autostart, the hardware brightness of the panel (DDC/CI, also per view) and whether the Windows taskbar is
hidden on the panel. At its top, **Show EmberDeck on** (**EmberDeck zeigen auf**) picks **Second screen**, **Phone &
tablet** or **Both**; the change takes effect at once and says what happens. With **Phone & tablet** alone there is no
panel, so the panel-only options of this area (dashboard monitor, full screen, hidden taskbar on the panel, mouse
cursor, monitor brightness) are hidden with the note **Only for a screen at the PC – switch to “Second screen” or
“Both” above under “Show EmberDeck on”.**; nothing is switched off or deleted, and they come back with **Second
screen** or **Both**.

- **Phone and tablet (optional):** **Settings → Phone & tablet** (**Handy & Tablet**) turns on a local server on your
  home network so that an iPhone, iPad or Android device can show the dashboard. There you see whether devices can
  connect, and your paired devices as cards with **Pair a device** (**Gerät koppeln**) beside them. Below, folded away
  under **More settings** (**Weitere Einstellungen**), are **Default rights for new devices** (**Standardrechte für neue
  Geräte**), **Over USB (Android)** (**Per USB (Android)**, an Android device on a USB cable instead of the Wi-Fi, with
  the EmberDeck app, see [Android over USB](phone-and-tablet.md#android-over-usb)), the address, the firewall rule, port
  and network adapter, and starting hidden. **Open Phone & tablet** (**Handy & Tablet öffnen**) opens the window where
  you arrange a device's pages on its real picture and set up the device: its look, how its cards are controlled (on a
  phone the content of a card is the control, a tablet shows the buttons as on the PC, see [Direct
  controls](phone-and-tablet.md#direct-controls)), Standby, rights and data areas. It is off by default, the Wi-Fi
  connection is not encrypted, and a new device may do everything unless you restrict it. Pairing, the window, rights
  and limits: [Phone and tablet display](phone-and-tablet.md).

- **Panel brightness per view:** **Settings → Fixed pages → Panel brightness per view** (**Feste Seiten →
  Panel-Helligkeit je Ansicht**) gives single views their own hardware brightness, for example a dark Standby. When such
  a view ends, views set to **As before** (**Wie vorher**) get the brightness from before back, also after quitting, a
  crash or the PC's sleep. If you changed the brightness yourself in the meantime (monitor buttons, another tool or the
  slider in the settings), your value stays. A view sets its own brightness only while EmberDeck is full screen on its
  panel; in a window (also a second EmberDeck copy) it only gives a brightness back, so the main monitor is never dimmed.

- **Notification area:** EmberDeck runs from the notification area next to the clock (it may be under **Show hidden
  icons**) instead of the taskbar. Click the icon to show or hide the deck; a window that lies behind another one comes
  to the front. Its menu offers **Show EmberDeck**
  (**EmberDeck anzeigen**) and **Quit EmberDeck** (**EmberDeck beenden**). **Minimise** (**Minimieren**), the minimise
  button of the title bar and the show/hide hotkey hide the deck there as well, and starting EmberDeck again brings it
  back. To keep a taskbar button, turn on **Also show in the taskbar** (**Auch in der Taskleiste anzeigen**). With
  **Phone & tablet** or **Both** the close button of the title bar (and <kbd>Alt</kbd>+<kbd>F4</kbd> in window mode)
  only hides the window: the server keeps running for your devices, and the first time a Windows notification says so.
  Quit with **Quit EmberDeck** in the icon's menu or in the settings. **Quit EmberDeck** in the settings asks
  first (**Quit**, **Beenden**). Before it closes, EmberDeck saves a change made a moment ago (when Windows signs out,
  as soon as Windows announces it). While the deck is hidden or Windows has turned the screens off, EmberDeck updates
  its data every 10 seconds instead of every 2 and its interface rests; showing it updates at once.

- **Touch:** main controls are at least 56 pixels, small symbol buttons and the page dots at least 44. Swipe down from
  the top edge for notifications and up from the menu bar for the views. In full screen, Windows' own edge swipes are
  disabled on the panel. Touching the deck leaves your mouse pointer where it was, visible on the main monitor (**Mouse
  pointer stays on the main monitor**, on by default).
- **Touch on the wrong screen:** Windows sometimes maps a touch panel to the main monitor. Use
  **Help & info → Assign touch to the screen**.
- **Autostart** starts EmberDeck when you sign in, but only if the chosen panel is connected. If the panel is unplugged
  while EmberDeck runs, it minimises and comes back when the panel returns.
- **OLED protection** blacks out *another* monitor, for example your main OLED screen while you listen to music.
  Click or tap the black screen, press <kbd>Esc</kbd> or the emergency hotkey
  <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd> to end it. The black screen always says so in dim
  text that drifts slowly across it (so nothing burns in) and gets brighter when the mouse moves. On the deck, tap the
  OLED tile again; if the page has none, **End OLED protection** (**OLED-Schutz beenden**) appears above the menu bar
  (it never covers dialogs or the settings). Removing the widget that started it ends it as well. Windows that
  open later, such as error messages, cannot cover the black screen: it moves back in front within half a second. If
  EmberDeck closes, the black screen goes with it; if EmberDeck stops responding, the black screen disappears by itself
  after five seconds. EmberDeck never blacks out the only active screen.

## Profiles, backups and resetting

- **Settings → Pages & profiles**: keep several complete setups side by side (for example one per person), switch,
  rename and delete them (deleting asks first). Removing a page with widgets there takes a second tap (**Really?**).
  Export and import a profile as a file; exports never contain tokens or passwords.
  **Leave out personal data** (on by default) makes an export for sharing without weather location, monitor, hotkeys,
  program paths and addresses of shortcuts, notes, checklists, picture folders, feed addresses, repositories,
  favourites, what you have seen or allowed (setup, tours, hints you put away, Discord text channels, refreshing the Claude limits
  by itself, how updates are installed), an own ping address, the names of your audio devices, the battery devices chosen for a widget, the apps chosen for an audio mixer and Home Assistant devices (also
  in built widgets, templates and long-press actions, whose web addresses keep only scheme, host and path); switched
  off, the export is a complete backup for yourself. A button EmberDeck named after a folder, a file, a script or a device gets a general name in
  the shared file; names you typed stay. [Audio profiles](#audio-profiles) stay in the shared file with
  their name, view and volumes; on the other PC, set the devices as wanted and press the refresh button of the profile.
  An import keeps
  this PC's panel monitor, full screen, hotkeys, game processes and weather location, and your own choices for Discord text channels,
  for refreshing the Claude limits by itself and for updates, and says so. The setup, tours and hints also stay as they are here.
- EmberDeck keeps a **daily backup** for 14 days, which you can restore from the same place. Each one is the state at
  the end of a day you used EmberDeck (made at the first save of the next day). Before restoring, the current state is
  saved as the profile "Before restoring …", and the message offers **Undo**. **Restore default layouts** also keeps
  the current state as an automatic profile first.
- **Help & info** can reset the design, the home dashboard or everything; a small window asks first. The current state
  is saved as a profile first, so a reset can be undone. These automatic profiles (before a reset, a new setup or a
  restore) are marked **automatic**; EmberDeck keeps the five newest, and they do not count towards the twelve own
  profiles. Even **Reset everything** keeps connections and credentials (Home Assistant, Discord, Spotify, Steam, API
  keys); remove them under **Settings → Integrations**.
- A profile, backup or import with values this version does not know (for example from a newer version) still opens:
  unknown widgets and dock entries are left out, invalid settings go back to their defaults, and a message
  says how many entries were changed. The original file is kept as `profile.unreadable-….json` in the data folder.
  Smaller things a newer version added stay in the profile and wait for it: a tile of the PC controls is not shown, a
  block of a built widget and a hotkey say **Needs a newer EmberDeck.** (on a card too small for the words the block
  shows an arrow in a circle), a shortcut keeps its tile and says so when tapped, and an action chain with such a step
  does not start at all.
  A setting that is missing altogether gets its default; a message about an invalid profile names the view, page,
  widget and field. A profile saved by a newer version says so once at start.
- **Help & info → Remove EmberDeck → Remove EmberDeck completely** (installed copies only, asks first and names the
  PawnIO driver and the FPS unlock that stay) takes back what EmberDeck changed for your Windows account (taskbar
  setting, autostart, Claude Code hooks) and then starts the uninstaller. Settings, dashboards and saved credentials
  are deleted only if you chose so and only once EmberDeck is really removed; if you decline the Windows prompt,
  autostart and hooks come back.
- If a profile file cannot be read (for example after a disk problem), EmberDeck does not overwrite it. When the
  previous version of the file can be read, it loads that one, says so and keeps the unreadable file. Otherwise it
  offers the previous version, the daily backups, your other profiles, **Import file …** or a fresh start. Hotkeys from
  such a file come switched off, because a key press asks nobody. If the
  interface itself could not finish starting, it saves nothing and offers **Reload** (**Neu laden**).
- If saving fails (for example a full disk), **Settings** in the menu bar shows a red mark until a save works again;
  EmberDeck tries again every 30 seconds.

## Updates

**Settings → Help & info → Updates** shows the installed version and whether a newer one is out.

- **Updates**: **Automatic** (default) or **Manual**; also offered in the installer (**Install updates
  automatically**) and at the end of the setup. The update check cannot be switched off: EmberDeck asks GitHub shortly
  after start and then every 30 minutes for the latest stable release (profiles that had the former mode **Off**
  now use **Manual**). If a check fails (for example the PC started without network), EmberDeck tries again after
  30 minutes, then less often, and once more shortly after the PC wakes from sleep.
- **Download in the background**: as soon as a newer version is known, EmberDeck downloads it in both modes in the
  background and checks its signature and checksum; only then does a notice or countdown appear. While it loads, the
  status line says **Version X is downloading in the background … N %** and **Update now** is unavailable; afterwards
  it says **Version X is downloaded and ready**. If the download fails, EmberDeck tries again quietly after 30 minutes,
  then less often (up to every 4 hours); the notice still appears and **Update now** then downloads it as before.
- **Automatic**: a new version is installed by itself at the earliest 30 minutes after it was released (time to withdraw
  a faulty release first); until then the notice says from when, and **Update now** installs it right away. Then a card
  on the dashboard counts down 60 seconds and installs it straight away, with no waiting for a download. **Update now**
  starts at once, **Later** waits 6 hours. It never starts during a game, during the setup, the tour or while you edit
  the layout. With an installation for all users, Windows asks for permission, so the countdown only starts while
  someone is using the PC.
- **On a phone or tablet**: a ready version that does not come by itself (**Manual**, or an installation for all users)
  shows there as well, with **Install now** (**Jetzt installieren**) and **Later** (**Später**), when the device has the
  right **PC actions** (**PC-Aktionen**); see
  [Installing an EmberDeck update from the device](phone-and-tablet.md#installing-an-emberdeck-update-from-the-device).
- If an update does not arrive (the installer fails, or EmberDeck comes back with the old version), EmberDeck says so
  and does not install that version by itself again. **Update now** tries once more as a repair, using the installer it
  already checked; a newer version installs automatically as usual.
- An update consists of the release's silent installer, its checksum list and the signature of that list. EmberDeck
  checks them after the download and again right before it runs, and installs only when the signature matches the
  release key built into EmberDeck and the installer matches its checksum; otherwise nothing runs and it says why. The
  deck then shows **Update is being installed** while the installer runs without a window, closes EmberDeck, updates it
  in place and starts it again without administrator rights. An installation for all users asks Windows for permission
  once.
- **View on GitHub** opens the release page with the full notes.
- **Manual**: once the update is downloaded, a small card **Update available** on the dashboard offers **Update now**,
  **Details** and **Later**. It comes back at every start of EmberDeck until you install the version; **Later** hides
  it only until the next start.
- Test copies with their own data folder (`--data-dir`) do not update themselves and download nothing; they show the
  notice and the link.
- **Usage numbers** (**Help & info**): while the switch **Send anonymous usage numbers** is on, EmberDeck sends a random
  installation ID and the EmberDeck version every 30 minutes, nothing else, so the project can count active installations;
  off, nothing is sent. After a new installation it is on unless you took the tick out on the installer's last page, where
  the box is ticked in advance. Below the switch: where things stand, the community numbers (active installations in the
  last 30 days and how many are online right now; only installations that send usage numbers are counted) and **More about
  privacy**. Without a decision EmberDeck asks once in the app (**Support EmberDeck**), with nothing preselected; never
  during the first-run setup or on phones and tablets. 0.33.1 asked once more whoever had chosen **No, thanks** in 0.33.0
  (in the question or on the installer's page). Switching off deletes the ID on this PC and asks the counting service to
  delete the entry; switching on again makes a new ID. Copies with their own data folder never send. Details:
  [Privacy](PRIVACY.md#anonymous-usage-numbers).
- After an update a large **New in EmberDeck** (**Neu in EmberDeck**) card in the middle of the deck sums up the
  version once, with the deck dimmed behind it; a tap beside the card closes it like **Close**. If EmberDeck still has
  to ask about the usage numbers, that question comes first. When the version adds something or moves a
  menu, **Show what's new** starts a short tour to those places (skipped versions are shown together); versions with
  fixes only have no tour. **Settings → Help & info → Tour of what's new** repeats it. The tour of 0.26 (settings
  groups and search, own triggers, audio profiles, **Leave out personal data**, Home Assistant over HTTPS (optional),
  **Remove EmberDeck completely**) is offered by the first update after 0.26.0.
- The card closes by itself after 25 seconds, as if you had tapped **Close**: the version counts as seen, and the tour
  stays in **Help & info**. A thin line along the bottom edge of the card shows the time left (with **Reduce motion**
  it jumps in steps instead of moving). It waits while the pointer or the keyboard focus is on the card and while
  EmberDeck is hidden.

What the check sends is described in the [privacy notes](PRIVACY.md#update-check).

## Community

**Settings → Help & info → Community → Open the Discord server** opens the optional EmberDeck server on Discord in
your browser; the guide pages for the integrations have the same link (**Help on the Discord server**). A few days
after the setup, a small card offers it once by itself:

- **Go to the Discord server** or **I'm already in**: the card never comes back.
- **Later**: it comes back one last time after two weeks; then it says **No, thanks** instead of **Later**.
- With the optional [Discord connection](integrations.md#discord) set up, EmberDeck sees on your PC whether your
  account is already on the server. Then the card never appears and **Help & info** says you are already there.
  Nothing is sent anywhere for this.

## Settings overview

The magnifier in the settings opens the search. It finds any setting, also with typos, without umlauts
and with other words ("ton" finds the volume, "theme" the colours). A hit opens its section and highlights the setting;
Escape closes the search. Options that every card has for itself (for example **Apps in the mixer** or the OLED
**Emergency hotkey**) are found too: the hit names the card, opens the settings of such a card on your Start pages and
says that the option applies to that card only. Without such a card, it says how to add one. The quick actions are
**Customise layout** (named by the usage as described in [Editing the layout](#editing-the-layout)), **Sensor status**
(the temperatures of the [hardware details](#hardware-details-and-speed-test)), **Minimise** and **Quit EmberDeck**.

On a large screen the five groups are on the left and the sections of the open group at the top; on small panels an
overview shows all of them as tiles. Closed and opened again within five minutes, the settings come back to the section
you left, scrolled to the same place (on small panels also the overview). A touch or a key while it scrolls back stops
it there. Later, or after a restart of EmberDeck, they start at the beginning. The tour, help links and **Report a
problem** (**Problem melden**) still open their own section at the top.

The groups and their sections:

| Group | Section | Contents |
| --- | --- | --- |
| Look | Themes | Interface design (Classic or Glass), glass strength, theme, light/dark, accent and kept colours, particles, own colours (theme editor), own themes, theme per view |
| Look | Appearance | Language, display size, text size, spacing, card style, fonts, reduced motion and transparency |
| Look | Backgrounds | Drawn scene, picture, video, slideshow, Wallpaper Engine; the album cover behind the Media view |
| Dashboard | Pages & profiles | Pages, profiles, backups, export and import |
| Dashboard | Fixed pages | What the Gaming, Media, Discord and Development views show, the panel's brightness per view; the Standby's template, **Customise**, background and drift |
| Dashboard | Menu bar | Which 2 to 7 buttons the bottom bar shows, including lock, sleep, restart and shut down; sorted by dragging, with the arrow keys or by position |
| Dashboard | Shortcuts | The way to the shortcuts of your cards, and those that stand on no card; files on the PC always stay |
| System | Display & devices | Where EmberDeck shows (second screen, phone & tablet, or both), screen, full screen, brightness, taskbar button, taskbar on the panel, autostart |
| System | Phone & tablet | Optional, off by default: on/off, status with its reason, the way to the window **Phone & tablet**, paired devices, pairing; under **More settings**: default rights for new devices, **Over USB (Android)** (**Per USB (Android)**, [guide](phone-and-tablet.md#android-over-usb)), on the road, address, firewall rule, port and network adapter, start hidden ([guide](phone-and-tablet.md)) |
| System | Hotkeys | Global key combinations |
| System | Capture | [Screenshots](#screenshots) and [clips](#the-last-seconds-as-a-clip): copy right away, keep the last seconds ready, screen, quality and sound of clips, folders, keyboard shortcuts, recent captures |
| System | Automatic modes | When which view appears; [audio profiles](#audio-profiles) (the same list as in the mixer) |
| Connections | Integrations | SteamGridDB key, **Open game library**, Discord application, optional online services. Green is connected, red an error, neutral not set up; connected ones come first |
| Connections | AI agents | Codex and Claude Code (both optional): their state and the one next step to [connect them](integrations.md#connecting-codex-or-claude-code) (install, sign in, try again), **Open AI Center**. For Claude also: **Show conversations here** (from the terminal and editor), **Notify me about every answer**, **Answer approvals here**, when the limits were read, **Refresh now** and **Refresh the limits automatically** (these two are also in the [AI Center](#ai-center), behind the limits) |
| Connections | Home Assistant | Address, token, entities, test |
| Connections | Weather | **Show weather** first, then location, unit and coordinates |
| Connections | Notifications | Sources, pop-ups, sound, do not disturb |
| Help & security | Security & compatibility | Which EmberDeck parts Windows blocks (confirmed or suspected), Smart App Control and SmartScreen state, code signature, Windows Security, diagnostic report ([details](windows-security.md)) |
| Help & security | Report a problem | Looks for known causes and creates a text report without personal data for the Discord bug forum ([how it works](troubleshooting.md#reporting-a-problem)), detailed log for the next session, system overview (installation, sensors, this PC's values, log) |
| Help & security | Help & info | Tour, setup, community server on Discord, what's new (summary, every change and a tour of what's new), updates, connection check including the optional online services, reset, data folder, licences, removing EmberDeck completely |

<p align="center"><img src="media/settings-help.webp" width="80%" alt="Help and info: continue the tour, run the setup again, chapters to explain single areas, and what is new in this version"></p>

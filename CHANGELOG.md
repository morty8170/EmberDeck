# Changelog

All notable changes to EmberDeck are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor version (0.x.0) may change
behaviour; a patch version (0.x.y) only fixes things.

## [Unreleased]

### Added

- Home Assistant: **Send test notification** now reports whether Home Assistant ran the test script. If the script
  `emberdeck_test` does not exist yet, the settings show it ready to copy (also in the guide).
- **Markets** widget: shows today's used and allowed Twelve Data credits.
- Key combination shortcuts know more keys: arrow keys, Home/End/Page Up/Page Down, Insert/Delete, Tab, Space,
  Backspace, the number pad, the right-hand modifier keys and the media keys. The shortcut dialog lists them.
- Discord (optional): **Discord on your deck** has **Volume** controls for your microphone and speakers and, in a call,
  a volume slider and a mute button for each member (local to your Discord, as in Discord itself). No new Discord
  permission is needed.
- **Batteries** widget: battery level and charging state of a list of wireless Razer mice (Mamba Wireless, Viper
  Ultimate, Viper V2 Pro, DeathAdder V2 Pro and V3 Pro, Basilisk X HyperSpeed, Basilisk Ultimate, Basilisk V3 Pro,
  Naga Pro). EmberDeck only asks for the battery, never changes a setting, and has not been able to try this with a real
  Razer mouse yet.
- Home Assistant (optional): finer control in **Home switches**. A long press on a light or fan sets brightness, colour
  temperature or speed; covers, thermostats and media players open their controls with a tap (position, target
  temperature and mode, play/pause, skip, volume). Only what the device reports is offered, every value is checked
  before Home Assistant is called, and garage doors, gates, doors and locks are never offered.

### Changed

- Home Assistant accepts local addresses such as `http://homeassistant:8123` and names ending in `.lan`,
  `.home.arpa` or `.internal` without HTTPS, with the same rules the news feeds use. The status names the cause of a
  failed connection (address not found, connection refused, certificate not trusted, time-out). After a refused token
  EmberDeck stops retrying until a new one is saved, and after other failures it waits longer between attempts instead
  of every 4 seconds. EmberDeck now follows only the entities it uses; entities added in Home Assistant later appear
  after the next connection.
- **Calendar**: all calendars load at the same time and are sorted by their real time; calendars that could not be
  read are named instead of silently missing.
- **News**: headlines appear at once and pictures follow; a picture that failed is tried again after 10 minutes.
- **Markets**: while the exchange is closed, share prices are asked for hourly and charts every three hours, which
  saves Twelve Data credits.
- Weather, place search, feeds, markets, GitHub and Home Assistant explain failures with the same readable reasons in
  both languages instead of raw messages.
- Shortcut tiles send key combinations in one go with the left modifier keys and real scan codes, so games and voice
  chat programs that read raw input recognise them. When the window in front runs as administrator, EmberDeck says so
  instead of silently losing the keys.
- SteamGridDB: the key is checked when it is saved. A key SteamGridDB refuses later shows a warning in the settings,
  and EmberDeck stops asking SteamGridDB until a new key is saved.
- Discord: setup errors name Discord's reason (unknown client ID, signed in with another account, missing permission).
- **GitHub**: a repository can be added with any GitHub link (with or without `https://`, with sub-pages). When GitHub
  asks for a pause, the widget keeps the last values and says until when. "Downloads" names it when only the 30 newest
  versions are counted.
- **Markets**: when CoinGecko or Twelve Data does not answer, the last prices stay with the time they are from; each
  share shows the time of its price, and "Exchange closed" is no longer mixed up with "delayed". The symbol search, its
  preview and the widgets share the prices they already have.
- **Spotify**: when Spotify does not say whether a song is liked (for example during one of its pauses), the heart is
  dimmed and cannot be tapped, instead of showing "not liked". Only Spotify's own reason marks an account as without
  Premium. Disconnecting or signing in with another account forgets the old account's lists. Tapping **Connect** again
  while the browser sign-in waits opens the same page instead of failing with "port in use".
- Home Assistant: an entity whose every change is reported notifies at most once a minute; further changes follow in
  one notice with the latest state.
- Media: Apple Music and Amazon Music are named as such instead of "Media player"; the position bar can be moved with
  the arrow keys (5 s), Home and End.
- Discord: a followed text channel keeps receiving new messages after a quiet reconnect; cached avatars are limited in
  memory and deleted after 90 days without use.
- **Batteries** widget: when one source fails (for example Bluetooth), the widget names it instead of its devices
  silently missing; disconnected devices no longer warn from their last level.
- **Picture frame**: large photos are scaled while they are read (much less memory); in folders with more than 5000
  pictures the frame says that it shows 5000.
- Game artwork comes first from Steam's own cache on this PC; SteamGridDB covers are only taken for a matching title;
  old artwork of games no longer installed is cleaned up after 30 days.
- Network widget: shows the adapter Windows uses for the internet (not the one with the fastest link, for example
  with a VPN); "network total" no longer counts virtual adapters twice.
- Sleep timer: "after this track" says when the track length is unknown (up to 1 hour); if EmberDeck ends during a
  fade, the apps get their volume back at the next start.
- Window switcher: a window of a program with higher rights (for example Task Manager) reports that Windows does not
  let EmberDeck control it, instead of silently doing nothing.
- The sensor choice marks sensors without a value ("no value", needs administrator rights); the documentation names
  the sensors EmberDeck does not read (mainboard, fans, voltages).
- **Weather**: the position goes to Open-Meteo rounded to about 1 km, and the place search waits for a short pause in
  typing.
- **Drives** widget: when no drive reports temperature or remaining life, the widget now says that both currently need
  EmberDeck started as administrator. The documentation wrongly promised them for the installation for all users.

### Fixed

- Batteries widget: a chosen controller was lost after every restart because its id changed with each start. Two equal
  controllers (or a "MX Master" next to a "MX Master 3") were shown as one, so the lower battery and its warning were
  hidden. A device driver that hangs no longer holds the battery list, and EmberDeck checks a device's vendor before
  it opens it.
- Sensor warnings: a value that swings around its threshold no longer floods the notifications. An alarm ends only 5 %
  below the threshold, and each sensor reports at most once every 10 minutes.
- An unreachable network drive could stall the hardware sensor update.
- AMD Ryzen: an in-process CPU temperature of 0 °C could hide the real value from the EmberDeck service.
- Home Assistant: switching an entity or sending the test notification looked successful even when Home Assistant
  refused it; the reason now appears.
- **Calendar**: all-day appointments could appear on the wrong day or last too long, depending on the time zone.
- **Weather**: a single failed refresh replaced the weather with an English error. The widget keeps the last values
  and shows "As of 14:05 · update failed".
- **Steam friends**: while Steam was unreachable the last online states looked current, and friends silently went
  missing when part of the list failed. Old lists are marked with their time, incomplete ones say so.
- A feed or picture server that sends its data very slowly could keep the news widget loading for good; game artwork
  and update downloads that stall now end as well.
- Games library: different games with similar names (for example "Age of Empires II" and "Age of Empires II:
  Definitive Edition") were merged into one entry, and one of them was missing.
- Picture frame: pictures with two dots in their name (for example `Holiday...2024.png`) were listed but never shown,
  and a folder in which no picture can be read made the frame skip from error to error without a pause.
- A feed at a public IPv6 address was treated like an address in the home network.
- **News**: a single HTML entity such as `&nbsp;` made a whole feed fail; an entry dated in the future stayed at the
  top for good; feed addresses whose host starts with "http" (for example `httpbin.org/rss`) were refused.
- **GitHub**: one repository with an unexpected answer broke the whole widget; a failed avatar stayed missing until
  restart.
- **Markets**: a missing 30-day or 1-year history silently showed the 7-day chart; old price-alert markers piled up.
- Automatic modes: a moment without a foreground window counted as a program called "Idle".
- Games found by Windows in a drive root or a collection folder could make every program from there count as that game.
- Wallpaper Engine installed after EmberDeck started was only found after a restart.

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

[Unreleased]: https://github.com/morty8170/EmberDeck/compare/v0.25.2...HEAD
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

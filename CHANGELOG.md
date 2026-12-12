# Changelog

All notable changes to EmberDeck are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/). Until 1.0.0, a minor version (0.x.0) may change
behaviour; a patch version (0.x.y) only fixes things.

## [Unreleased]

### Added

- Profile export: **Leave out personal data** (on by default) makes a file you can share without your weather
  location, monitor, hotkeys, game processes, program paths and addresses of shortcuts, notes, checklists, picture
  folders, feed addresses, repositories, favourites and Home Assistant devices, also those in built widgets, widget
  templates and long-press actions, whose web addresses keep only scheme, host and path. Switched off, the export
  stays a complete backup.
- **Settings → Help & info → Remove EmberDeck completely**: EmberDeck first takes back, for your Windows account, what
  it changed (taskbar setting, autostart, Claude Code hooks), and then starts the uninstaller. Settings, dashboards and
  saved credentials are deleted, if you choose so, only once EmberDeck is really removed; if you decline the Windows
  prompt, autostart and hooks come back and nothing is deleted. The confirmation names what stays on purpose (the PawnIO
  driver, the FPS unlock) and how to remove it. This also works when Windows asks for another administrator's password,
  where the uninstaller alone would clean up the other account's profile.
- Home Assistant: **Send test notification** now reports whether Home Assistant ran the test script. If the script
  `emberdeck_test` does not exist yet, the settings show it ready to copy (also in the guide).
- **Markets** widget: shows today's used and allowed Twelve Data credits.
- **Help & info:** **Copy report** puts the diagnostic report on the clipboard for a bug report, and **Open log** opens
  EmberDeck's error log.
- After EmberDeck ended unexpectedly (crash, power cut, ended in the Task Manager), the next start says so once in the
  notifications and points to **Settings → Help & info → Save diagnostic report** for a bug report.
- Spotify (optional): tapping a playlist in the library or the search opens its songs. **Play all** plays the whole
  playlist; a tapped song plays inside the playlist, so next, previous and shuffle work as in the Spotify app. Spotify
  shows own apps the songs only of playlists you own or collaborate on; for others EmberDeck says so.
- Audio profiles: save output device, microphone, device volumes and app volumes under a name in the **Mixer** and
  apply them with one tap, automatically when switching to a chosen view, or as a button or long-press action. Missing
  devices and apps without sound are skipped and named.
- Shortcuts: an audio profile can also be a step of a multi-step action (**Settings → Shortcuts → Advanced → Step
  "Audio profile"**). Devices that were missing are named once the chain has run; a chain that names a deleted audio
  profile does not start.
- **Automatic modes:** every automatic view can have its own triggers: programs in the foreground (like Development's
  program list) and a daily time window, also past midnight (for example Standby from 23:00 to 7:00). When several views
  apply, their order still decides; Standby's OLED protection still starts only after the idle time.
- Widget builder: **Import** first shows what a widget file contains (name, blocks, data sources and every action:
  Home Assistant entities, web pages, PC actions, missing shortcuts) and loads it only after **Load into the builder**.
  Files with hidden control characters, web addresses with a name or password before the host, or invalid Home
  Assistant entities are refused. **Export** shortens web links to their address and path (no parameters, anchors or
  sign-in data) and says so.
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
- Home Assistant (optional): HTTPS with Home Assistant's own (self-signed) certificate. **Settings → Home Assistant →
  Check certificate** shows its SHA-256 fingerprint; after you compared it, **Trust this certificate** lets EmberDeck
  accept exactly this certificate for exactly this address, so the token no longer has to cross the home network over
  plain `http://`. A changed certificate is refused until you confirm it again; there is no general "ignore certificate
  errors".
- Edit mode: **Discard** in the menu bar brings back the Home pages as they were when editing began (a second tap
  confirms).
- Widget settings: **Position and size** moves and resizes a widget in steps (column, row, width, height), with the
  keyboard or by tapping instead of dragging, also in portrait. A place that is taken, past the edge or below the
  widget's smallest size is refused with a reason.
- Portrait: edit mode lists the widgets that do not fit on the page, each with **Settings**, so they can be removed or
  moved to another page without switching the orientation.
- Settings → Appearance → Formats → **Ping target**: the internet ping can go to Cloudflare (`1.1.1.1`, default), Google
  (`8.8.8.8`), Quad9 (`9.9.9.9`) or an IP address of your own, for networks where `1.1.1.1` does not answer.
- The recovery dialog for an unreadable profile also offers the previous version of the file, your other profiles and
  **Import file …**, not only the daily backups.
- A failed save stays visible: a red mark on **Settings** in the menu bar until saving works again, with a new attempt
  every 30 seconds.
- Recording a hotkey with Ctrl+Alt warns when that combination types a character on your keyboard layout (AltGr, for
  example "€" or "@"), because the hotkey would block that character everywhere.
- The settings search also finds formats, the ping target, profiles, automatic backups, quick switches, pop-up
  duration and sources, card style, fonts and themes per view.
- Setup: the screen step warns when Windows maps the touch to another screen than the chosen panel, with the link to
  Windows' touch assignment right there.
- The troubleshooting report also names the Windows edition, build, processor and system architecture, the makers of
  the processor and graphics chip (makers only, no models) and whether a touch screen is mapped to each monitor.
- Windows contrast themes: level bars (drives, batteries, checklists, meters, playback progress) get an outline and the
  system highlight colour, and switches look different when on; before, levels could disappear and switches looked
  the same either way.
- A new profile starts with **Reduce motion** on when Windows' animation effects are off, and with a 12-hour clock
  where the region uses one. Existing profiles are not changed.
- Wallpaper Engine (optional): your own projects (made or imported in Wallpaper Engine) appear next to the subscribed
  Workshop items, and Wallpaper Engine installed while EmberDeck runs is found when you open the choice.
- Media view: with several players at once (for example Spotify and a video in the browser), one button per player
  lets you show and control another one than the player Windows picked, as long as it stays open.
- AI Center (optional Claude Code): **Refresh Claude limits automatically** and **Report every answer of observed
  sessions**, both off by default.
- Usage limits of Codex and Claude Code (optional) show a pace forecast: **Lasts until reset**, **Tight until reset**
  or **Full in ~1 h 20 min**, with a mark on the limit rings where the use will be at the reset. A straight-line
  estimate from the values EmberDeck already has; no extra requests.
- AI Center (optional Claude Code): **Answer approvals of external Claude sessions on the panel**, off by default.
  Claude sessions you start in a terminal or an IDE then ask on the panel too: allow once or decline, with session,
  project and the full command (hidden characters marked) and a second tap for tools that change something. Without a
  decision within 2 minutes, after a decision in the terminal or with EmberDeck closed, Claude asks in its own dialog.
- Approval dialogs mark invisible and direction-changing characters in commands as ⟦U+…⟧.
- The setup writes a short error log when cleaning up or an optional step fails (`EmberDeck-Setup-errors-<time>.log`
  in the Windows temp folder): only the step, the error type and its code, no messages, paths or names.
- Widget library: widgets that use an optional service say so on their card, for example **Optional: Home Assistant**
  or **Optional: Weather location (Open-Meteo)**.

### Changed

- While EmberDeck is hidden (notification area, minimised) or Windows has turned the screens off, it updates its data
  every 10 seconds instead of every 2 and the interface rests (its timers, readers and theme motion); showing it again
  updates at once. On battery it updates every 5 seconds. The panel position and the taskbar are still checked every
  2 seconds.
- Hardware sensors are read every 2 seconds only while something shows them (hardware widget, Gaming view,
  **Sensor status**, a built widget with a sensor); otherwise every 15 seconds, which keeps sensor warnings working.
- Hardware widget: the interval is now **Show every** 2, 4, 6 or 10 seconds and says that it only changes the display,
  not the measuring; other stored values use the nearest step.
- Discord (optional): the voice state comes from Discord's own events (channel, members, speaking, mute and deafen)
  and is checked again every 30 seconds only while something shows Discord (Discord widget or view, a built widget
  with Discord values, the Discord settings and status pages, the automatic Discord view, text channels), instead of
  two requests every 2 seconds. Opening one of them checks at once; closing Discord shows at once.
- FPS: EmberDeck counts graphics events only while a game runs (all sources) or a program covers its screen in the
  foreground (only the kernel's events, enough to notice an unknown full-screen game). The EmberDeck service is no
  longer asked every 2 seconds and can stop its own measurement while nothing runs full screen. An unknown full-screen
  game is now detected a few seconds after it starts.
- Home Assistant (optional): **Home switches** are only updated when a device changed in what EmberDeck shows (state,
  name, brightness and the other values of the finer control); changes such as a light's colour or a timestamp no
  longer send anything to the interface. A change arrives at once; further changes within a quarter of a second
  follow as one update. Only the entities your widgets show (home switches, built widgets with Home Assistant values)
  and the calendars go to the dashboard instead of every controllable entity of the installation; the entity pickers
  read the full list when they open.
- The regular update prepares the parts that report their changes (Home Assistant, Codex and Claude Code, Discord)
  only after a change or every 30 seconds, and the running game processes for the automatic views are only looked up
  while game process names are set, from the list game detection read in the last seconds.

- Daily backups are now the state at the end of each day you used EmberDeck (saved at the first save of the next day),
  not the state after the first change of a day; a damaged backup of that day is replaced.
- A profile setting that is missing altogether (an older or hand-made file) gets its default instead of making the
  profile unreadable; only wrong values are rejected.
- Profile check messages name the place: view, page, widget and field (for example "Invalid widget configuration.
  (View Gaming, Page 1, Widget Hardware, Field title)"), never the content.
- A request to the Windows part that lacks a value or has one of the wrong type now says which one ("Invalid request:
  id") instead of a general error with a code.
- The suggested hotkeys for **Mute mic** and **Show/hide EmberDeck** are now Ctrl+Alt+Shift+M and
  Ctrl+Alt+Shift+E; Ctrl+Alt+M and Ctrl+Alt+E typed "µ" and "€" on German keyboards. Bindings you already have stay.
- **Restore default layouts** first keeps the current state as an automatic profile, and its question says that widget
  content such as notes is replaced too.
- **Fetch weather** can only be switched on once a place is chosen; profiles where it was on without a place switch it
  off.
- Profiles now record which EmberDeck version saved them; opening one from a newer version says so once.

- Portrait: dense pages with many small tiles show every widget that fits; before, a page full of 2 × 2 tiles showed
  only 12 of 18.
- Widget library: the largest free area is given in cells of the grid you see (coarse grid, portrait), and a page with
  less room than the smallest widget says it is full. In portrait a widget that portrait would hide goes onto a new
  page.
- Switching to the 6-column grid names the widgets on half cells and offers **Adjust automatically**; only the Home
  pages count, no longer the hidden old layouts of the fixed views.
- **Settings → Pages & profiles** always edits the Home pages, also when opened from another view (it edited that
  view's old layout, which is never shown). Page names are saved when you leave the field (one undo step instead of
  one per key); an empty name becomes "Page N" again.
- Removing a notes, checklist or builder widget with content takes a second tap.
- Moving a widget to another page shows that page; a copy or moved widget that had to be made smaller says so.
- Loading a profile with overlapping widgets or widgets past the edge moves them to free room (or a new page) instead
  of leaving them out; a widget kind this version does not know is named as such.
- Hardware warning thresholds count only on the Home pages; a threshold left in an old layout of a fixed view (from
  before 0.17) no longer warns without a visible setting.

- Codex and Claude Code (optional) are only checked every minute while an agent or limits widget or the AI Center is
  on screen or a task you started is running; otherwise only on start, when the AI Center opens and on **Refresh**.
  Before, EmberDeck started the Codex app server and `claude auth status` every minute, also during games. The Claude
  sign-in is asked at most every 20 minutes, and a missing Codex no longer writes an error to the log every minute.
  Codex installed through npm is now found.
- The Claude usage check (a tiny request on your Claude plan) now only runs by itself when you switch it on; **Refresh**
  always works, and the AI Center shows while it is checking. Old limit values are dimmed in the widgets and show
  their time ("As of 14:05"); the AI Center uses the same rule instead of calling Claude limits old after 3 minutes.
- Finished answers of Claude sessions you run outside EmberDeck only become a notification after a turn of a minute or
  longer; questions and errors are always reported.
- Helper processes EmberDeck starts for Codex and Claude Code end together with EmberDeck, also after a crash, and a
  command-line tool that hangs is ended after its time limit instead of staying in the background.
- Claude Code (optional): the status observation no longer hooks every tool call, so Claude no longer waits about half
  a second per tool for EmberDeck; existing entries are updated once. Tasks started from EmberDeck only run the
  approval and question hooks and show the tokens of their latest turn in the AI Center.
- File approvals of Codex and Claude Code (optional) show the changed lines (old in red, new in green) above the full
  details. Files without a readable preview are still listed, more than 20 files are counted, and lines inside a
  change that look like diff headers (`--- x`, `+++ y`) stay visible. Requests Codex makes that EmberDeck does not support are still declined, now with a notification, and a
  Codex request settled elsewhere is marked out of date on the panel.
- Agent status and answers appear on the panel right away instead of with the next 2-second update; the lists of
  agent sessions no longer grow over days of uptime, and observed Claude sessions send only the end of their last
  answer to the panel.
- Claude Code terminal start: when EmberDeck does not answer an approval in time, is closed or loses the connection,
  Claude now asks in the terminal itself instead of getting a "decline". Background tasks still decline.

- A profile, backup, other profile or import with values this version does not know (for example from a newer
  version) now opens: unknown widgets, dock entries and shortcuts are left out, invalid settings go back to their
  defaults, and a message says how many entries changed. Before, one unknown value made the whole profile and its
  backups unreadable. The original file is kept in the data folder first.
- Importing a profile keeps this PC's panel monitor, full screen, hotkeys, game processes and weather location and
  says which ones it kept. Before, another PC's monitor made the deck hide itself after the next start.
- Widget settings take effect while you change them, like all other settings; **Apply** is now **Done**. Before,
  closing the window with Escape, the X or a tap beside it silently threw the changes away.
- Restoring a daily backup first keeps the current state as the profile "Before restoring …", and the message offers
  **Undo** (it pointed to an arrow that is only there in edit mode).
- Deleting a profile asks first, and removing a page with widgets in the settings takes a second tap, like in the dock.
- Settings: the 16 sections are grouped under **Look**, **Dashboard**, **System**, **Connections** and **Help &
  security**. The search moved behind a magnifier in the title bar and the quick actions (**Customise layout**,
  **Sensor status**, **Minimise**, **Quit EmberDeck**) above the list of sections (on small panels: the overview), so
  an open section gets the full height: 553 instead of 381 pixels on a 1280 × 720 panel.
- Widget settings: the widget's own options come first. Label, card style, accent colour and title row are under
  **Look** (tap to open), the long press under **Interaction**. The accent colour has a visible heading, so its **Like
  theme** is no longer mistaken for the card style's. The hint about moving to another page no longer sends you to
  edit mode, where you already are.
- Widget library: a widget that goes onto a new page carries a small page symbol instead of the same pink sentence on
  every card; the explanation stands once at the top. Opened with the mouse or the keyboard, the search field takes the
  cursor (before, it never did); after a touch it does not.
- **Appearance** no longer shows a developer note about the glass effect.
- One rule for deleting: what cannot be taken back asks in a small window first, with **Cancel** focused and the
  confirmation active only after a moment: removing a saved key or token, disconnecting Home Assistant, **Disconnect and
  delete** for Spotify, **Delete all** notifications, the resets and **Remove EmberDeck completely** under **Help &
  info** (these used a second tap that ran out silently). What can be taken back goes at once and the message offers
  **Undo**: a single notification (deleted for good only when the message is gone), an own theme (also for the views
  that used it) and a template from the widget builder.
- The approval dialog for Codex and Claude Code (optional) opens by itself; its **Allow** buttons now arm after one
  second (they fill up visibly) and only count a press that started on them, and the focus starts on **Decline**, so a
  tap that was already on its way cannot approve a command. Declining works at once.
- Notification banners and hint cards no longer lie above open windows: a banner covered the title of the approval
  dialog, and the "Approval waiting" pill and a banner overlapped at the top. The approval dialog now lies above every
  other window.
- **Quit EmberDeck** in the settings asks first, like the PC actions: **Cancel** has the focus and **Quit** only counts
  after a moment, so a stray tap on the panel no longer closes the dashboard.
- Hint cards (tour offer, what's new, update, community invitation) are announced to screen readers when they appear
  instead of being dialogs without focus, and Escape inside a card answers like its first button (**Later**, **Close**).
- Touch: each page dot above the menu bar now has a 44 × 44 px touch area (the dots sit a little further apart), and
  the small symbol buttons in the settings (rename or delete a profile, remove a hotkey, order of the Gaming values,
  own themes) and the tour's close button are 44 px wide.
- Readability (WCAG AA): values that are not available ("—" on the Gaming page) and **Delete** behind a swiped
  notification read more clearly, and badges (**Active** on a theme, the count in the menu bar) use 12 px and a text
  colour that stays readable on the darker accent of light themes.
- Automatic profiles (before a reset, a new setup or a restore) are marked **automatic**; the five newest are kept and
  they no longer count towards the twelve own profiles, so after about twelve resets a reset is no longer blocked.
- Uninstalling EmberDeck always removes its Claude Code hooks, also when you keep your data or uninstall silently;
  before, every Claude Code event kept starting PowerShell for nothing.
- EmberDeck gives the Windows taskbar setting back whenever it closes and applies it again at the next start.
- If the Microsoft Edge WebView2 Runtime is missing, EmberDeck now explains that at start and offers to open
  Microsoft's download page instead of showing a technical error.
- Web backgrounds from Wallpaper Engine can no longer connect to the internet or your network (requests, WebSockets,
  outside pictures) and no longer load EmberDeck's own background pictures and slideshow files. For a web background
  that needs online data (weather, news), **Allow online access for this web background** lifts the rule for it.
- "What's new in …" in **Help & info → Updates** shows the release notes as headings and lists instead of raw
  Markdown.
- Approvals that wait after a restart are stored only as a short summary (commands and paths), no longer with the full
  content of files or changes; a disk problem no longer stops an approval.
- Going back one step in the tour into the previous chapter restores what that chapter showed (for example edit mode)
  instead of a dark screen without a highlighted control.
- Update downloads of the installed version or older are removed at start, also after updating with the setup by
  hand; only one installer of EmberDeck runs at a time.
- Automatic updates install a new version at the earliest 24 hours after its release, so a faulty release can be
  withdrawn first. Until then the update notice says from when; **Update now** still installs at once.
- With an installation for all users, the automatic update's countdown only starts while someone is using the PC:
  Windows asks for permission, and the panel no longer waits locked behind an unanswered prompt.
- If an update does not arrive (the installer fails, or EmberDeck comes back with the old version), EmberDeck now says
  so after the next start and does not install that version by itself again. **Update now** retries it as a repair
  with the installer it already downloaded and checked; a newer version installs automatically as usual.
- After a failed update check (for example when the PC starts before the network), EmberDeck tries again after 30
  minutes instead of 12 hours, then less often, and once more shortly after the PC wakes from sleep.
- The app accepts updates signed with a second, offline reserve key once one is built in, so a lost or leaked release
  key no longer has to mean a manual reinstall.
- **Edit layout:** widening a card now pushes a whole row of neighbours to the right (each just as far as needed), not
  only the first one; it still refuses when a card would leave the screen.
- **Help & info:** below the reset buttons a note says that connections and credentials are kept.
- **News:** feeds of an imported profile that point into your home network are no longer fetched on their own; the
  widget shows their address and waits until you press **Allow fetching**.
- Small widget state kept in the app's local storage (a timer's run, the chosen note or list, read news, price alert
  marks) is cleared at start for alerts of earlier days and for widgets that no saved profile has any more, including
  your other profiles and the backups; switching back to another profile keeps its chosen note and running timer.
- The diagnostic report names the data folder only by its kind (default, portable or own folder) and lists only
  EmberDeck's own menu bar entries and Discord states.
- The setup no longer installs on Windows on ARM. EmberDeck is built for x64 only; under emulation the CPU temperature
  driver cannot load and the rest is untested, so the setup now stops with a message instead.
- Connecting the local Claude Code keeps only the three newest backups of Claude's `settings.json`
  (`settings.json.emberdeck-<time>.bak`) instead of adding two more with every switch on and off; the file can hold
  credentials.
- Development: the host end-to-end tests (`scripts/Test-UI.ps1`) now run entirely in temporary data folders and never
  read or change your own profile. Publishing a release requires a recorded successful run of the host and installer
  tests on exactly the code being released.
- Less background load: the activity reader and game detection share one list of running programs per update, and
  game detection only opens programs it has not seen before.
- Drive sensors (temperature, remaining life) follow the 2-second update only while a **Drives** widget or a built widget
  with drive values is on screen; otherwise they are read once a minute, which is enough for the temperature warnings. The sensor reader and the
  network widget share one reading of the network adapters.
- The CPU sensor service measures the CPU temperature and writes it to the registry only while EmberDeck asks for it
  (renewed every 10 seconds), instead of every 2 seconds around the clock. An EmberDeck copy older than this version
  (for example a portable one) next to the new service shows the temperature as outdated.
- Games: the launcher libraries are read every 20 minutes instead of every minute, and again when a game ends or is
  started from EmberDeck; **Read the library again** still reads them at once.
- The error log removes drive and network paths, the Windows user name, e-mail addresses, web address queries and
  token-like strings from the short detail a log line may carry.
- The developer switch `--self-test` (a raw diagnostic dump without the redaction of the diagnostic report) only exists
  in debug builds; release builds ignore it.
- Development: CI also checks the React hook rules, runs component tests, builds the setup and the CPU sensor service,
  treats compiler warnings as errors, attaches test results and coverage reports, and installs a checksum-pinned
  Inno Setup 7.1.1 for release builds. Build tools are pinned to exact versions.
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
- Spotify (optional): when Spotify refuses the access token before it runs out (for example after its permissions
  changed), EmberDeck renews it once and asks again; "Please connect again" only appears when Spotify refuses the new
  token too.
- Media: Apple Music and Amazon Music are named as such instead of "Media player"; the position bar can be moved with
  the arrow keys (5 s), Home and End.
- Discord: a followed text channel keeps receiving new messages after a quiet reconnect; cached avatars are limited in
  memory and deleted after 90 days without use.
- Discord (optional): EmberDeck first looks for the running Discord app and only then asks discord.com for access, so
  a closed Discord costs no request. When Discord keeps refusing the application (wrong client ID or secret, another
  account), each new attempt waits longer, up to 10 minutes; saving the Discord connection again tries at once.
- **Batteries** widget: when one source fails (for example Bluetooth), the widget names it instead of its devices
  silently missing; disconnected devices no longer warn from their last level.
- **Picture frame**: large photos are scaled while they are read (much less memory); in folders with more than 5000
  pictures the frame says that it shows 5000.
- Game artwork comes first from Steam's own cache on this PC; SteamGridDB covers are only taken for a matching title;
  old artwork of games no longer installed is cleaned up after 30 days.
- Game artwork (optional SteamGridDB key): Steam games now take Steam's own public pictures before SteamGridDB, which
  is asked only for Steam games Steam has no picture for and for games of other launchers. The settings and
  documentation said SteamGridDB only learned the names of games without a cover, while it was asked for nearly every
  installed Steam game; they now say what SteamGridDB learns.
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
- `emberdeck.log` now also says where in EmberDeck's own code an error happened (up to three method names, no file paths
  or values) and which command failed, so a bug report with the log can be traced. Unknown command names are written as
  "unbekannt".
- `emberdeck.log` marks expected states as warnings or notes instead of errors, starts each run with a line naming the
  version, kind of installation and Windows build, numbers the lines of one run, and writes a problem that repeats only
  once every 10 minutes with the number of repeats. The diagnostic report now sums the log up per problem (how often,
  first and last time) instead of attaching the last 200 raw lines.
- `emberdeck.log` also records failures EmberDeck works around without a message, such as a game library, a wallpaper
  project, an avatar or a stock chart that could not be read, or an old update download that could not be removed:
  each kind at most once an hour, with the number of repeats, so a part that is quietly missing can be traced.
- The CPU sensor service (installation for all users) now records its last read failure; EmberDeck names it in the CPU
  temperature hint and in the diagnostic report instead of only showing no value.
- Audio: volume, mute, default device and app changes made outside EmberDeck (volume keys, Windows settings, an app
  that starts playing) now show up right away instead of up to two seconds later. EmberDeck listens to Windows for
  them and reads all audio devices only every 30 seconds as a safety net (every 2 seconds as before if Windows'
  notifications are not available).
- Mixer: apps that Windows plays on another output (Windows app volume settings, for example Discord on a headset)
  now appear with that device below their name, and their faders change that device. Before, only apps on the default
  output were listed.
- Spotify (optional): the heart, the **Media** widget and the library share one request for the playing track and the
  queue (reused for 10 seconds), so Spotify's allowance for own apps lasts longer.
- Spotify, news, market prices, GitHub, calendar, the window list and Steam friends no longer reload while the deck is
  hidden; they load once when it is visible again.
- The live frequency bars of the Media view and the audio island are drawn directly instead of re-rendering the whole
  page about 20 times a second, which takes less processor time while music plays.
- The dashboard does less work for each update from Windows (every two seconds): only widgets and windows whose data
  changed are drawn again. Before, every update redrew every widget and an open settings window, even when only the
  clock time had changed. Sensor cards redraw only when one of their own values changes.
- The media, mixer and audio parts, the Media, Gaming, Discord Stream, Development and Standby views, the AI Center and
  the notifications follow only their own data as well: an update of the time or the sensors no longer redraws them,
  and on the Gaming view only the stat cards follow the sensors. In a test with demo data one such update redrew 7
  instead of 41 parts with the Media template and 58 instead of 199 on the Gaming view.
- Clocks, track positions and timers wake only when what they show changes: a clock without seconds once a minute
  instead of every second, positions and running timers once a second instead of two to four times. A small Media
  card without a timeline no longer redraws while music plays.
- Every player shows the total length of the track; a tap on it shows the time left in every player and is kept on
  this PC. Before, the Media view showed the time left and the Media widget the length.
- The **Timer** widget is described as what it is, a countdown with presets (5 to 45 minutes) and optional do not
  disturb; it was listed as Pomodoro, which has no breaks or rounds.
- The gear on the **Audio mixer** widget is a full 44-pixel touch target.
- Calmer theme motion costs less: the drawn background under the cards moves in 8 steps per second (it moves a few
  pixels per second, so it looks the same), the interface no longer searches all animations 24 times a second, and
  nothing is stepped at all while the motion is paused. The motion now also pauses by itself on battery and after five
  minutes without input at the PC; **Settings → Themes** says so.
- On a PC whose frame rate stays low with the glass cards, the cards switch to simple glass (a soft blur without the
  light refraction) by themselves; **Settings → Themes** says so and offers **Use full glass**.
- While a game runs, pulsing dots, the spinning cover and card decoration stand still, values that change every two
  seconds jump instead of gliding, and the Gaming page redraws its graphs only when their values changed.
- The light reflex that follows the mouse over a card is drawn at most once per frame and not at all with reduced
  motion.
- While the EmberDeck window is minimised or hidden, the ping and the readers for drives, batteries and power plans
  pause and the theme motion stops; they resume at once when the window shows again.
- Undo and Redo in edit mode cover only the changes made since edit mode was opened. Before, they could also take back
  older settings and changes EmberDeck had made by itself (which it then made again), and up to 31 copies of the
  profile stayed in memory all the time.
- Messages at the bottom stack up to three instead of replacing each other, the same message shows once with a counter
  (×3), and a message with a button (for example **Details**) is not pushed out by plain ones.
- When the Windows part of EmberDeck does not answer at the start, the interface tries three times for 15 seconds each
  and then shows the start error with **Load again**; before, it waited 90 seconds without a word. The start animation no
  longer redraws while it waits.
- **Enable FPS** (installation just for you) first explains which Windows group your account joins, what the group may
  do and that the membership stays after uninstalling (and how to remove it), and asks Windows only after **Ask
  Windows**. Afterwards it says whether it worked: granted, declined, or Windows has not answered yet.
- Background refreshes of the weather, calendar, window switcher and markets no longer put up a message when they
  fail. The widget shows it instead: the last values stay with their time ("As of 14:05 · not updated"), and without
  any values it says what could not be fetched.
- **Weather**: more precise conditions (mostly clear, partly cloudy, overcast, drizzle, freezing rain) with a matching
  symbol for day and night. Kept weather after failed refreshes is shown for at most three hours. Every card size names
  the source (Open-Meteo, CC BY 4.0) as tooltip and for screen readers; the weather settings name the licence too.
- **Hardware**: a GPU sensor other than the graphics card's load (memory, temperature, clock, fan) is named by itself,
  for example "GPU Core · Temperature", instead of repeating the card's name. The warning threshold is now **Warning
  threshold for % and °C**. When the sensors fail, the card says why, with **Details**.
- **Home switches**: when not all chosen switches fit, the last place shows **+N** and opens a list of all of them.
- **Markets**: the settings say that price alerts only come while the widget is shown.
- Game covers load as short addresses the browser caches, instead of each cover being sent as text and kept in
  memory; the widget and the library dialog ask for a cover only once.
- Notification banners have a visible **X** that hides them (they stay in the list) and wait while the mouse is over
  them or they have the keyboard focus. Deleting one with a swipe to the right can be undone with **Undo** in the message
  that follows.
- One name for the agents' window and widget: **AI Center** (the window was called "AI Development Center", the widget
  "AI Development"). The German interface says "Kontolimits" instead of "Accountlimits".
- Setup: **Next** on the screen step uses the marked screen (in full screen); **Use as a window** is an option there
  instead of a second button, and a note says when EmberDeck will move. The chosen template's description is shown in
  full under the preview, **Orientation** appears only once (on the screen step, or on the design step with a single
  screen), and the weather coordinates appear once a place is chosen.
- Input fields in the setup and on guide pages use the warm field colour of the dialogs instead of navy.
- Discord (optional): the English **Deafen** button was labelled "Deafened", which read like a state; it shows crossed-out
  headphones while it is on.
- The dialog for an unreadable profile (and the start error) no longer shows a close button that did nothing, ignores
  Escape and taps beside it, and darkens the dashboard behind it.
- **AI Center** widgets are at least 4 × 3. A smaller saved card grows to that size where there is room, otherwise
  it moves to free room on its page or onto a new page.
- **PC actions**: the group's tiles fill the whole card (no title row, like **PC controls**), and narrow tiles use a
  shorter name instead of breaking a word (German "Ruhe" for "Energiesparen"); the confirmation keeps the full name.
- Widgets: no text below 12 px (units next to values, captions and footers on small panels); timer presets, checklist
  rows and **Library** in the games widget are at least 44 px high.
- Notes: a pencil button in the corner opens the editor (tapping the text still does); the ticks of a note are separate
  controls for the keyboard and screen readers.
- Widget builder: rules for on/off values (playing, muted, do not disturb) offer **on (1)** and **off (0)**.
- Light themes: notification previews in widgets use the theme's secondary text colour, and a low battery shows in a
  darker red that stays readable.
- Secondary text (times, units, sources, states) follows each theme and keeps a contrast of at least 4.5:1 on its
  cards: darker in light themes, brighter in the dark themes with a picture behind the glass (strongest in **Winter
  magic**). Weather hours, sensor units, the sensor source, mixer and widget builder units, price changes, Steam
  friends in a game and minimised windows use it too; old usage limits fade their rings, not their numbers. Measured
  with demo data at 1280 × 720: 41 widget texts below 4.5:1 across the ten themes instead of 176 (Honey bear 6 instead
  of 53); the rest are texts in the accent colour, the faded avatars of muted Discord members and a few small units.
- Setup: the screen, template, "how to take over" and theme choices are one Tab stop each; the arrow keys, Home and
  End choose.
- The **Clock: Analog** dial "Plain" is called **Minimal**.

### Fixed

- The hardware widget showed old values as live when the sensor reading hung. Values older than 10 seconds are now
  greyed and dated (**Out of date · as of …**).
- **Sensor status** showed the time of the last update as the last sensor reading.
- A hardware widget interval of 4 seconds showed new values only every 6 seconds.
- Standby's optional OLED protection could stay off after a tap on the deck if Windows reported EmberDeck's own
  full-screen deck as busy; the deck in front now counts as normal.
- **Mute mic**: when Windows uses a different microphone for calls (communications device, for example a headset for
  Discord or Teams), the tile, the hotkey and the widget builder only muted the default microphone and showed **On**
  while calls still heard the other one. They now mute both and show muted only when both are.
- The live frequency bars stayed flat after switching the default output (for example from speakers to a headset)
  until they were hidden once. They now follow the new device.
- On portrait panels the Media view pushed its controls past the edge (600 × 1024, 480 × 800) and the Discord Stream
  view cut its text channel card. Both now stack: the cover or the call on top, the rest below. On bar screens the
  player's controls sit beside the title, the Discord Stream cards side by side, and the Development view's limit
  rings leave room for their reset times.
- A **Timer** widget only reported that it ran out while it was on screen; on another view or page, or left out in
  portrait, the notification came only after going back. The alarm and the end of do not disturb now come on time
  whatever is shown.
- Narrow **Audio mixer** cards (for example on an 800 × 480 panel) showed the microphone but not the output. The
  output now always stays, the microphone from three strips on.
- Sliders: the minus button kept its German name in the English interface, and after a change the slider jumped back
  to the old value for a moment before Windows or the player confirmed it.
- The timeline of the Media view and the audio island could keep showing the finger's position after an interrupted
  gesture. Page Up and Page Down now jump 30 seconds (the arrow keys 5).
- A program that ended at the moment EmberDeck read the audio state made the whole audio display "not available" for
  one update; now only that program's entry is left out.
- Choosing a default audio device reported success even if Windows did not apply it (EmberDeck has to use the
  undocumented interface behind the Windows sound settings). It now reads the result back and says
  "Windows did not apply the audio device." otherwise.
- Spotify (optional): error answers that are not JSON (for example an HTML page during an outage) showed a technical
  parser message and no list. They now show "Spotify is not reachable right now." for server errors and keep the last
  loaded list.
- Spotify (optional): while Spotify did not answer (offline, or a pause Spotify asked for), the heart showed an error
  message every 30 seconds. It now simply stays away until Spotify answers; errors appear only after tapping it.
- Spotify (optional): a search text longer than 100 characters broke the library window ("This part could not be
  shown."). Such a search now simply finds nothing.
- **Markets** (optional keys): **Save and check** stored CoinGecko and Twelve Data keys without checking them, so a
  typo only showed up later in the widget. Saving now sends one free test request with the new key and stores it only
  when the provider accepts it; for Twelve Data the message says how many requests are left today.
- When `profile.json` could not be read and the previous version was loaded, nothing said so and two saves later the
  unreadable file (perhaps from a newer version) was gone; now a message names the time of the loaded state and the
  file is kept as `profile.unreadable-…json`.
- A profile saved just under the size limit could be refused at the next start, because the file on disk is indented
  and larger; the limit for reading now matches what is written.
- The profile file is flushed to the disk before it replaces the old one, so a power cut no longer leaves it empty.
- A damaged profile list (cut off by a crash) no longer hides your other profiles: the list is rebuilt from the profile
  files ("Profile 1", "Profile 2", …), and the list and profile files are written in one piece.
- Restoring a damaged daily backup showed the raw parser error; it now says the backup is damaged.
- A notification that could not be written to disk (full disk, locked file) no longer disturbed the part that sent it.
- The recovery dialog showed the reason and the default profile name "Mein Profil" in German in the English interface.
- With **Fetch weather** on but no place chosen, the weather of a point in the Atlantic (0° N, 0° E) was shown as "My
  location".
- With the 6-column grid, resetting the Home dashboard, the first-run setup or an import placed widgets on half cells
  that could no longer be moved or resized. Such layouts now switch to 12 columns, and the reset says so.
- Claude Code terminal start (optional): a task with quotation marks arrived split apart and long tasks failed on
  Windows PowerShell 5.1. Claude Code now starts directly in its own console window with the task unchanged (at most
  30,000 characters). Closing the terminal ends the session on the panel instead of leaving it "running".
- Claude Code (optional): an approval whose Claude request had already ended stayed open on the panel and its answer
  was reported as delivered. It is now marked out of date, and an answer that cannot reach Claude is reported as
  failed.
- Expected hook events of other Claude sessions no longer fill the log with errors.
- Codex (optional): the context window in the AI Center showed the token total of the whole thread, which grows past
  the window; it now shows the latest call and the thread total separately.
- The command-line self-test no longer writes the Claude account e-mail and limits into its report, and no longer
  overwrites the open approvals of a running EmberDeck.
- A Wallpaper Engine web wallpaper kept running while a game ran, in Standby and with reduced motion; it now shows its
  preview picture meanwhile and starts again afterwards. Animated GIF backgrounds stand still on their first frame, and
  video backgrounds also pause while the window is hidden.
- A newly chosen slideshow folder for the background only showed after a restart (the old file names were looked up
  in the new folder); a picture that cannot be loaded now leaves the slideshow instead of staying empty.
- Live data from Windows with an unexpected shape (for example a field missing after a partial update) no longer
  empties the interface: the value falls back to "not available" and the rest keeps working.
- News: a feed entry with many unclosed `<script>` tags could keep EmberDeck busy for minutes, and the whole app froze
  meanwhile. Entry texts are now limited, cleaned with a time limit (an entry that takes too long simply has no
  summary) and away from the interface thread.
- News, game covers, GitHub avatars: a small picture file describing a huge picture (for example 40,000 × 40,000
  pixels) took gigabytes of memory. The size is now read first; pictures over 16 megapixels are skipped and the others
  are decoded straight at thumbnail size, away from the interface thread.
- Spotify (optional): when the access token expired, two parts asking at the same moment (player and queue when the
  library opens) renewed it twice, which could end the connection. They now share one renewal.
- Home Assistant (optional): reconnecting while entities were still "unavailable" or not loaded (for example right
  after a Home Assistant restart) removed state-rule notices such as "washing machine done". A notice is now only
  removed when every entity of its rule reports a known state and none is active.
- Picture frame: when no picture could be loaded (a disconnected drive, deleted or damaged files), the frame requested
  pictures without pause. It now stops after each picture failed once (at most five), shows **Pictures cannot be
  read** with **Read again** and a folder choice, tries again by itself after five minutes, and continues after a
  picture loads.
- Claude Code (optional): on Windows' default PowerShell execution policy (Restricted), connecting local Claude, the
  status hooks, the approval hook and the terminal start failed, because EmberDeck's scripts were not allowed to run.
  They now start with `-ExecutionPolicy Bypass`; existing hook entries are updated once. A policy enforced by Group
  Policy still wins.
- Claude Code (optional): a task started in the background could run tools without asking when EmberDeck was closed,
  crashed or could not handle the request, if your own Claude settings allowed them; the approval hook gave no answer
  instead of declining. It now declines in that case, as the documentation always said.
- Codex (optional): when Codex reported an error it retries itself, EmberDeck marked the task as failed, and the next
  idle check up to a minute later stopped the Codex app server in the middle of the task. Such errors are now only a
  hint, and the app server is never paused while a task is still running.
- If the embedded browser behind the interface crashed (for example after a graphics driver reset or a WebView2
  update), the deck stayed empty until EmberDeck was restarted. It now loads the interface again by itself, or
  replaces the browser when its main process ended; after three attempts in five minutes it stops and explains what
  to do. The kind of failure is written to `emberdeck.log`.
- An error in a single widget (for example an unusual answer from a weather or GitHub service) emptied the whole
  interface until EmberDeck was restarted. Now only that widget, card or dialog shows "This widget could not be
  shown" with **Try again**; if the interface as a whole fails, it offers **Load again**. Such errors are written to
  `emberdeck.log` (short, without paths, at most ten a minute), and a failing part no longer stops updates for the
  others.
- If the interface could not finish starting, it saved the default dashboard over your profile half a second later.
  It now saves nothing and offers **Load again**.
- Closing EmberDeck right after a change (a note typed a moment ago, a setting just changed) lost up to about a second
  of it, also when an update or Windows closed EmberDeck. EmberDeck now saves before the window closes (waiting at most
  1.5 seconds); when Windows signs out or restarts, it saves as soon as Windows announces that.
- Edit mode: the **Widget** button in the menu bar had no name for screen readers when the bar showed only symbols.
- Switching profiles: if the dashboard could not take the other profile over, the next switch overwrote that profile
  with the one still shown. The switch is now only completed once the dashboard has taken the profile over.
- A few large shortcut icons could make the profile larger than the 2 MB EmberDeck saves; from then on nothing was
  saved, and EmberDeck only reported a timeout after 90 seconds. Picked icons are now scaled to 256 pixels (widget
  builder pictures to 384), pictures up to 20 MB can be chosen, a change that would exceed 2 MB is refused at once
  with the reason, and data too large for EmberDeck is reported immediately instead of after the timeout.
- Own backgrounds (copied pictures and videos) and picture frame folders of other profiles were removed when you
  switched profiles, restored a backup or started over: the clean-up only looked at the profile being saved. It now
  keeps everything any profile, daily backup or kept unreadable profile still uses, waits 24 hours before removing a
  fresh choice, runs at most once an hour and removes nothing when one of these files cannot be read.
- An automatic update could still start when a game was launched while the update was downloading; it now waits until
  the game has ended.
- **Just for me** installed into a folder of your own was updated as an installation for all users (with a Windows
  prompt and possibly a second copy under Program Files). The type of installation now comes from where Setup
  registered it.
- Updates and the setup closed every program called EmberDeck.exe on the PC, including development copies and, with
  administrator rights, other accounts' sessions; an update "just for me" failed while another account had EmberDeck
  open. Only the EmberDeck of the installation being updated is closed now, and started again only if it was yours.
- **Cancel** while the setup closed a running EmberDeck had no effect; the update went on. It now stops before any file
  is replaced and starts EmberDeck and the CPU sensor service again.
- If the CPU sensor service could not be started after an update, EmberDeck was not started again and the panel stayed
  dark. EmberDeck now always restarts; the setup shows a note that CPU temperature and FPS through the service are
  missing.
- A setup started with **Run as administrator** started EmberDeck with administrator rights; it now starts it as the
  signed-in user.
- The uninstaller now closes a running EmberDeck of this installation first, so no program file stays in use and the
  taskbar setting is not changed again afterwards.
- The analog clock (and its digital time and date) switched to the new minute up to 15 seconds late; it now changes
  exactly on the minute.
- The window switcher marked minimised windows with the German "minimiert" in the English interface. It also loads each
  program icon only once instead of sending all icons again with every refresh (every 4 seconds).
- The network widget showed very small rates as "< 0,01" with a German decimal comma in the English interface.
- Notification banners said "jetzt" instead of "now" in the English interface; a few host messages (weather, media,
  Home Assistant, GitHub, Claude) appeared in German there too.
- Menu bar settings: the buttons that reorder the entries told screen readers "left" and "right" in German, also in the
  English interface, although their arrows move the entry up and down the list. They now say "Move … up/down".
- Picture frame: a folder holding no supported pictures (for example only HEIC or TIFF photos) was reported as moved or
  renamed; the frame now says that the pictures have a format it cannot show and lists the supported ones.
- Portrait screens: AI Development and Home switches get one more row, so the session button and the third and fourth
  switch are no longer cut off at their standard size.
- Built widgets: a value with an action can now be reached and run with the keyboard and a screen reader.
- The small sleep timer button told screen readers "on/off" although it only starts a 30-minute timer.
- Guide pages (Discord, Home Assistant, SteamGridDB) now work like every other window: the keyboard focus moves into
  them, Tab stays inside, Escape closes only the guide and the focus goes back to where it was. Before, Tab and Escape
  went to the settings hidden behind the guide. Opened from the first-run setup, the guide lay hidden behind the setup.
- Windows keep Tab inside also for links and expandable sections (for example the exact action in the approval
  dialog), skip disabled lists, and screen readers read a window's subtitle as its description.
- The first-run setup keeps Tab inside like every window: when it runs again from the settings, Tab no longer moves on
  into the settings left open behind it.
- Choice buttons in the settings, the widget settings and the setup (for example **Font size**, the monitor list or the
  emergency hotkey A-Z) are one Tab stop per group; the arrow keys, Home and End choose, as screen readers expect. Before,
  every option was its own Tab stop (26 for the hotkey) and the arrow keys did nothing.
- Screen readers now hear which settings section is open, and the settings search announces the number of hits; the
  hits no longer pretend to be a selectable list.
- Screen readers heard accent colours (in the widget settings and under **Themes**) as hex codes and ten list buttons
  all called "Remove". Colours now have names (for example "Turquoise"), and the remove and move buttons of Home Assistant devices, feeds, markets,
  repositories and pages name their item; the Home Assistant device search has a name.
- **Edit layout** on touch screens: when Windows cancels a touch (for example palm rejection), a card being moved
  returns to its place instead of being dropped where the finger last was.
- Sleep timer: with slow media queries two of its half-second checks could run at once during the fade and remember
  an already lowered volume as the original one.
- The third-party notices named an outdated version of the Lucide icons. The release build now takes the licences of
  the bundled interface packages and the WebView2 SDK from the project files, so an update cannot leave them behind.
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
- Picture frame: pictures with two dots in their name (for example `Holiday...2024.png`) were listed but never shown.
- A feed at a public IPv6 address was treated like an address in the home network.
- **News**: a single HTML entity such as `&nbsp;` made a whole feed fail; an entry dated in the future stayed at the
  top for good; feed addresses whose host starts with "http" (for example `httpbin.org/rss`) were refused.
- **GitHub**: one repository with an unexpected answer broke the whole widget; a failed avatar stayed missing until
  restart.
- **Markets**: a missing 30-day or 1-year history silently showed the 7-day chart; old price-alert markers piled up.
- If EmberDeck could not build its window at start (for example when its data folder cannot be written to), it stayed
  behind as an invisible process, and every further start seemed to do nothing. It now explains the cause in a message
  and closes, so the next start works again.
- A log file that could not be written (read-only, missing rights) could make an error report end EmberDeck instead of
  being skipped. Failures of background work are now written to `emberdeck.log` instead of getting lost.
- The check of Windows protection (Security & compatibility) ran again every two seconds when it kept failing. It now
  waits 15 minutes, and the diagnostic report says that the last check failed.
- At start EmberDeck now checks that its interface files, a writable data folder and the WebView2 runtime are there and
  names what is missing with the way out (run the setup again to repair it), instead of an empty window or a technical
  message. If the interface page does not load, or the embedded browser cannot be set up, EmberDeck says so and closes
  instead of leaving an empty window.
- Home Assistant (optional): a damaged settings file (for example after a power cut while saving) blocked connecting,
  disconnecting and the settings until it was deleted by hand. It is now set aside as `home-assistant.json.broken`, the
  status says **Settings damaged**, and Home Assistant can simply be set up again. A token that cannot be read (for
  example a portable copy on another PC) or a missing one no longer shows "EmberDeck could not start" at every start
  while everything runs; it is shown as the Home Assistant status. Disconnecting no longer leaves a configuration that
  is switched on without a token.
- Settings files (Home Assistant, notifications, profiles list, Steam, Spotify, picture frame, music, backgrounds,
  GitHub history) are now written completely or not at all, so a power cut cannot leave half a file behind.
- One part of the regular update that failed (for example a drive that disappears while it is read, or a locked
  notifications file) threw away the whole update, so every widget kept old values. Each part now fails on its own, is
  logged, and the rest stays current. A part that keeps failing or hanging is marked: the sensors say "The sensors are
  not responding", the Drives widget says that drive data is not answering right now.
- The drive reading had no time limit, so a hanging Windows storage provider could freeze all Windows data while the
  Drives widget was visible. It now has the same 8-second limit as the sensors, and every storage query gives up after 5
  seconds.
- Audio devices and network values are now read in the background with a time limit instead of on the interface thread,
  and network values only while a network widget, a ping or a built widget with network values is shown. Copying a large
  video as background, reading game covers and pictures, starting a game and searching a games folder no longer make the
  deck stall.
- A media, audio or Discord change that arrived while the regular update was reading could be replaced a moment later by
  the older value, so for example the previous track flashed up again. The newer value now stays.
- A file or folder dialog (background, pictures, icons, profile import and export, diagnostic report, games folder) that
  stayed open longer than 90 seconds made the interface report a time-out although the dialog was still waiting. The
  interface now waits up to 10 minutes for these dialogs.
- A failed action could show a raw technical message from Windows or .NET (in English, sometimes with a file path). Such
  errors now appear as a short sentence in the interface language (for example "The file is locked right now or cannot
  be read"), otherwise as a neutral sentence with the action and an error code.
- The "last played" track was written to disk every two seconds while a track without a cover played; it is now only
  written when the track changes or its cover arrives. The GitHub widget's local history is only written when the
  numbers change, completely or not at all, with the previous file kept as a backup.
- When updating, the setup's options no longer show a **Desktop shortcut** tick that had no effect, and they explain
  why the installation type is locked and how to switch (uninstall first, your settings stay).
- The setup's PawnIO tick and the uninstaller's final message now say that the PawnIO driver stays when EmberDeck is
  removed; the final message also explains how to leave the Windows group *Performance Log Users* after unlocking FPS.
- The setup orders versions like the update check, so a pre-release counts as older than the final version of the same
  number.
- Behind a proxy on this PC or in the home network (filter, VPN or company software), every online service (GitHub,
  feeds, markets, Steam, Spotify) failed with "Addresses in the local network are not allowed". EmberDeck now uses
  the proxy and checks the target address instead.
- Picture frame: a damaged list of picture sources is kept as `photos.json.broken` instead of being replaced by an empty
  one, and a list that is only locked for a moment is no longer overwritten, so the frames do not lose their folders.
- Home Assistant (optional): a very large installation whose state list was larger than 8 MB was retried every few
  seconds without end. The limit is now 48 MB; a larger answer says so in the status and is only tried again after five
  minutes.
- Home Assistant (optional): after disconnecting, or after the connection was down for 30 seconds, built widgets and the
  switch list kept showing the last states as if they were current. They are now cleared. Reconnecting, disconnecting or
  closing could let the old connection put its status or connection back over the new one; the old connection is now
  ended first.
- Updates: tapping **Update now** again (or the countdown ending) while an update downloads or installs no longer says
  "No update available.", and a damaged download is thrown away at once, so the next attempt downloads it again instead
  of failing a second time.
- Setup: cancelling while it downloaded the CPU temperature driver left the download in the temp folder.
- Setup: the screen marked as recommended was not used after **Next**; the summary said "Not chosen yet" and EmberDeck
  stayed on the old monitor.
- English interface: the evening profile showed "21 Uhr" (now a time such as 21:00 or 9:00 pm, following the 12/24-hour
  setting), the hardware warning threshold "Aus", and screen readers heard German for accent colours, mode buttons and
  the theme export.
- German interface: RAM, data rates, sensor values and the host figures in **Help & info** use a decimal comma
  ("15,3 GB", "14,2 MB/s").
- **AI Center** widget: **Open sessions** (or the open requests) was pushed out of the card in its standard size.
  The button now always stays at the bottom; lower cards leave out the reset lines, then the task text, then the
  limits (the **Usage limits** widget shows them in full).
- Widget builder: titles, artists, games, voice channels and power plans made of digits ("1999", "007") were shown as
  numbers ("1.999", "7"), and texts like "0x10" were read as numbers. State words (playing, paused, muted, nobody) and
  PC action names were German in the English interface; a text rule such as "= pausiert" now also matches after a
  language change.
- Light themes: text on accent-coloured surfaces was hard to read (2.8 to 4.4:1 instead of at least 4.5:1): primary
  buttons, the order numbers of **Your menu bar**, of the automatic views and of the **PC controls** tiles, the steps of
  the guides, play buttons and the **Approval waiting** pill. It now uses a dark or light ink chosen for the accent and
  reaches at least 4.5:1 in every theme; the order numbers are now filled with the accent.
- **PC controls** at the smallest size (3 × 2): the state of the lower tiles was cut off ("Off" under **Mute mic**).
  Flat tiles from about 130 pixels wide now show the symbol beside name and state, so both are complete.
- **Markets**: price alerts appeared in the notification centre as **Hardware** with high priority (**Important**).
  They now come from **Markets** with normal priority; the banner still appears, except with do not disturb.
- Light themes: in **Integrations** and **Home Assistant** the rows for a saved key or token and "… is connected" were
  dark boxes with dark text, together with **Replace**, **Remove** and **Disconnect**.
- Messages at start (profile repaired, profile from the previous version) came in the language of the last session
  instead of the profile's language.
- **Development** view: the agent cards did not keep the agents up to date (their limits froze) and showed old limits
  as current; they now refresh like the widgets and show old values dimmed with "As of …". The approval button read
  "2 Approvaln open" in English.
- Spotify library: while Spotify did not answer, an error message came every 15 seconds; the tabs already say why.
- A dashboard without Spotify wrote a Spotify error to the log at start.
- The **Flat dark** theme was called "Plain" in the English interface.
- A **Shortcuts** widget showing a group without shortcuts (renamed, or its last shortcut deleted) was an empty card;
  it now says so and leads to the shortcut settings.
- Setup: the description of the recommended template ran over the card's edge. **Settings**: the section list kept an
  older scroll position, so its top entry was cut in half. The **Notifications** widget cut its last entry at the
  card's edge; it now shows only entries that fit (on low cards without the source line).
- The German download button in the README broke onto two lines.

### Security

- The internal picture addresses of the dashboard (picture frame, album covers, game covers, program icons) are never
  looked up in the network any more. Before, only picture loads were answered inside EmberDeck; another kind of
  request for these names went out as a name lookup in the home network. Now every request for them stays inside
  EmberDeck: pictures are served as before, anything else is refused.
- Updates: once EmberDeck is code-signed, the updater also requires the installer to carry a valid Windows signature of
  exactly the publisher of the running version, in addition to the signed checksum list. EmberDeck is not code-signed
  yet, so nothing changes until then.
- Setup for all users: from before the Windows permission prompt until the installation ends, other programs running
  under your account can no longer place or change files in the setup's temporary engine folder, where the elevated
  installer writes its progress.

- The downloaded update installer stays locked against changes until it has finished, including the moment Windows
  restarts it with administrator rights after the permission prompt.
- The elevated update installer no longer writes its log into EmberDeck's user-writable update folder, and the setup no
  longer gives the elevated installer a log path in a folder it created beforehand.
- The CPU temperature driver's installer (PawnIO) now runs from the installer's own protected temporary folder, after
  its checksum is checked there, instead of next to the download in your temp folder.
- Signed releases can be made mandatory once the code-signing certificate exists (`scripts/release/code-signing.json`);
  until then nothing changes.
- The update check reads GitHub's answer with a size limit as it arrives instead of loading it completely first; the
  setup's WebView2 download has a size limit and its temporary folder is removed also after a failure, and a leftover
  empty WebView2 registry entry no longer counts as installed. An installed pre-release counts as older than the final
  version of the same number.
- The setup checks the signer of the WebView2 and PawnIO downloads by the certificate's name attributes instead of
  splitting its subject text, so a crafted organisation name with commas cannot pass as Microsoft or the PawnIO author.
- EmberDeck only stores Windows credentials under the names the uninstaller knows, so "delete my data" always removes
  all of them.
- The protection against requests into the home network also recognises IPv6 addresses that carry a local IPv4
  address (NAT64 as in IPv6-only networks and some mobile hotspots, 6to4, the old IPv4-compatible form) and refuses
  Teredo. Discord avatars and activity pictures now load only from public addresses, like the other online services.
- Weather, place search, SteamGridDB answers and Discord's access token are now read with a size limit as they
  arrive, also when the server does not say how large the answer is, and no online service can make EmberDeck keep
  more than 16 MB of one answer in memory.
- WebView2 settings from environment variables (`WEBVIEW2_*`, for example a debugging port set for development) are
  ignored by the published app, so they cannot open a way for other programs to control the interface.
- The EmberDeck service answers FPS requests only about programs of the asking account's own Windows session.
- Program icons are no longer read from network or device paths (opening one could log in to another computer).
- The confirmation before a shortcut or action chain runs is now EmberDeck's own window with fixed fields: kind,
  program with its full path, the complete arguments, start folder and whether it came from an imported profile,
  instead of the raw profile text whose wording and order the profile decided. Hidden and direction-changing
  characters stay visible, characters outside plain ASCII are highlighted, and umlauts in labels are readable again.
- Games added by hand that come with an imported profile now ask once before they start, like imported shortcuts.
- Automatic modes: a moment without a foreground window counted as a program called "Idle".
- Games found by Windows in a drive root or a collection folder could make every program from there count as that game.
- Full screen now covers panels smaller than 800 × 480 pixels at their Windows scaling: portrait panels such as
  600 × 1024, bar panels lower than 480 and small panels at 150-300 % scaling got a window that stuck out of the
  screen. The 800 × 480 minimum now only applies in window mode.
- **Screens off** (power tile) could freeze the dashboard when another program on the PC did not respond, because
  EmberDeck waited for every window. It now sends the command through its own window and does not wait.
- Starting OLED protection no longer holds up the dashboard while the black window opens (up to five seconds when it
  fails).
- Display brightness (DDC/CI): moving the slider quickly on a slow monitor could end on an older value. Changes now go
  to each monitor one at a time and the newest value always wins.
- After standby or hibernation EmberDeck now checks itself: the cursor guard's mouse hook is set again (Windows can drop
  it silently, and the cursor then jumped to the panel again), a frame-rate measurement that ended starts again, and an
  interface that does not answer within five seconds is reloaded. The mouse hook is also renewed after display changes.
- A panel moved to another port or graphics card is found again by its model, and a notice says so; before, the deck
  stayed hidden until the screen was chosen again. Two identical panels are not guessed.
- Started by hand without its panel, EmberDeck hid itself without a word. It now shows a Windows notification
  **Panel not found** once; clicking it shows the deck on the current screen.
- **Hide the taskbar on the panel** no longer removes the taskbar from other additional screens: the global Windows
  setting is only turned off when the panel is the only second screen, otherwise only the panel's taskbar is hidden.
  A taskbar hidden on the panel comes back when EmberDeck closes.
- Tapping the full-screen deck took the focus from the program in front: a game lost its focus, and keyboard shortcut
  tiles typed into EmberDeck instead of the program they were meant for. The panel now leaves the keyboard where it
  is; only while a text field or a window of the deck is open does it take the keyboard, and gives it back
  afterwards. Keyboard shortcut tiles send their keys to the program you used before EmberDeck and ask once per key
  combination each time EmberDeck runs instead of on every tap (multi-step actions and tiles set to
  **Confirm before running** still ask every time).
- **Enable** FPS (installation just for you) reported success as soon as Windows' permission prompt was confirmed,
  even when adding the account to "Performance Log Users" failed (seen with some Microsoft and work accounts). The
  account is now added by its ID, the membership is checked, and a failure says so and points to the installation for
  all users.
- Discord (optional, text channels): many mentions in a short time created one notification each. Mentions from the
  same channel within half an hour now update one notification with a count.
- Discord (optional): if EmberDeck ended unexpectedly while a Discord pop-out was moved onto the panel, the window stayed
  "always on top". The next start puts it back to normal.
- Game library: games without artwork were looked up again on every start, while a short network outage left covers
  empty until EmberDeck restarted. A game without artwork is now only looked up again after a day (or with **Read
  again**, or a new SteamGridDB key), and a cover that failed to load is tried again after ten minutes.
- Game library: EA app, Battle.net and Windows-listed games start through a guessed file (the largest program in the
  game folder), which could be a benchmark or launcher. EmberDeck now shows that file once and asks before starting;
  the answer is remembered per game and file.
- Automatic views no longer receive the names of every program running on the PC; the host only reports which of
  your listed game processes run.
- **Calendar**: a failed request showed "No events. Nothing coming up in the next 7 days.", also when every calendar
  failed.
  It now keeps the last events marked "not updated", or says the events could not be fetched.
- The window switcher showed "No open windows" and **Markets** kept loading when their request failed.
- **Hardware**: a clock (MHz) or fan (RPM) was always above the warning threshold and raised a high-priority
  notification at once; many chosen sensors cut off the first rows at the top of the card (they now scroll).
- **Usage limits**: after the reset time a Codex window kept showing its old use (for example "95 % · reset 14:00"
  after 14:00); it now shows **Reset**.
- **Weather**: an unexpected answer from the weather service could break the card; it now counts as a failed refresh.
- Game library: two different games of the same launcher with exactly the same name were still shown as one entry.
  Only the same game from two sources (for example a launcher and Windows) is merged now.
- Game library: with a SteamGridDB key, a game without a cover (shown with its program icon) was looked up again on
  every start. It now keeps its icon for a day before EmberDeck asks again (**Read again** asks at once).
- CPU temperature: without the PawnIO driver, or on a processor the service does not read, **Sensor status**, **Help &
  info** and the setup mostly said that the service's last value was out of date instead of naming the cause and the
  fix.
- **News:** a feed of an imported profile at a `.fritz.box` address was fetched without asking. The interface now uses
  exactly the home network rules of EmberDeck's network protection, also for IPv6 addresses with an IPv4 address inside.
- Setup: on Windows on ARM the setup only failed after the Windows prompt with "Setup could not start". Its check list
  now says beforehand that ARM devices are not supported, and **Install** stays off.
- Home Assistant (optional): with the token of a user without administrator rights, the whole connection failed again
  and again because Home Assistant refused EmberDeck's notification event. Switches, calendars and rules now stay
  connected, and one notification explains that notifications from Home Assistant need an administrator's token.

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

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-dark.webp">
    <img src="docs/assets/banner-light.webp" width="100%" alt="EmberDeck logo and name next to a small touch panel showing the EmberDeck dashboard (clock, weather, music player, CPU, GPU and RAM load, volume and shortcuts) and a phone in a generic frame showing the same dashboard">
  </picture>
</p>

<h3 align="center">Your second screen, put to work.</h3>

<p align="center">
  EmberDeck turns a small touchscreen or a spare monitor into a live dashboard for your Windows PC: performance,
  music, audio, games and shortcuts at a glance, each one tap or click away.
  <br>
  <b>Also on your phone or tablet:</b> iPhone and iPad as a Home Screen app, Android with the EmberDeck app
  – on your own home network, no app store and no account.
</p>

<p align="center">
  <a href="../../releases/latest/download/EmberDeck-Setup.exe"><img src="docs/assets/download-en.png" width="300" alt="Download EmberDeck for Windows"></a>
  <br>
  Not code-signed yet: if Windows SmartScreen warns, choose <b>More info → Run anyway</b>.
  <br>
  For Windows 10 and 11 (64-bit) · <a href="../../releases/latest">Release notes and all files</a>
</p>

<p align="center">
  <a href="https://discord.gg/T2rCt2Tjvh"><img src="docs/assets/discord-en.png" width="300" alt="Join the EmberDeck community on Discord"></a>
  <br>
  Questions, ideas, bug reports and release news
</p>

<p align="center">
  <a href="docs/getting-started.md">Get started</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="../../issues/new/choose">Report a problem</a> ·
  <a href="https://discord.gg/T2rCt2Tjvh">Community on Discord</a> ·
  <a href="README.de.md">Deutsch</a>
</p>

<p align="center">
  <a href="../../releases/latest"><img src="https://img.shields.io/github/v/release/morty8170/EmberDeck?include_prereleases&label=release&color=ff7a59" alt="Latest release"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20(x64)-3a2f40" alt="Windows 10 and 11, 64-bit">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3a2f40" alt="MIT license"></a>
  <a href="https://discord.gg/T2rCt2Tjvh"><img src="https://img.shields.io/badge/Discord-community-5865F2?logo=discord&logoColor=white" alt="EmberDeck community on Discord"></a>
  <a href="../../actions/workflows/build.yml"><img src="https://github.com/morty8170/EmberDeck/actions/workflows/build.yml/badge.svg" alt="Build status"></a>
</p>

> [!NOTE]
> EmberDeck is a **public preview** (version 0.x). It is free and open source. The app speaks **English and German**:
> you choose the language on the first screen of the setup. This page and the documentation are in English, with a
> [German README](README.de.md).

## Why EmberDeck

Many people have a small second screen next to their monitor: a 7- or 10-inch touch panel, a bar display or an old
monitor. EmberDeck gives it a job. It shows what your PC is doing right now and puts the things you reach for most
often one tap away, without alt-tabbing out of a game or a full-screen app.

- **Made for small screens, by touch or mouse.** Large touch targets, swipe gestures, a fixed menu bar and layouts
  checked at 800 × 480, 1024 × 600 and 1280 × 720, with an own arrangement for portrait screens. Everything works with
  mouse and keyboard as well; tapping a touch panel leaves your mouse cursor on the main monitor.
- **Also in your hand.** No second monitor? Your iPhone, iPad or Android phone or tablet can show the same dashboard,
  with its own layout and rights you choose per device. Your PC serves it only on your home network; off by default.
  More under [Phone and tablet](#phone-and-tablet-optional).
- **Follows what you do, if you want.** Switch on the automatic views and EmberDeck changes on its own: Gaming while a
  game runs, Media while music plays, Development while AI coding agents work, Standby when you step away. Off by
  default; every rule can be changed, and any view can follow programs or times of day you choose.
- **Yours to arrange.** Pick a ready-made dashboard, then move, resize and add widgets, build your own right on
  the dashboard without code, and choose between two designs, **Classic** with calm, solid surfaces and **Glass** with light bending at
  the edges of the cards, and ten themes in light and dark. Even Standby is yours to design: six templates with live
  previews, your own background and any widget.
- **Local and honest.** No account, no cloud service for your data; anonymous usage numbers (a random ID and the
  version) that you can switch off, in the installer and any time later. Values that are not available are shown as unavailable, never made up. Smart home, AI
  agents and Discord are optional add-ons, not requirements.

## A look around

<p align="center">
  <img src="docs/media/clip-views.webp" width="88%" alt="Switching between the Home, Gaming, Media and Standby views of EmberDeck on a 1280 by 720 panel">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/view-gaming.webp" alt="Gaming view: the frame rate large on the running game's picture, the line of the last ten minutes, graphics card, processor and RAM, the people of a Discord call and a row of large keys"></td>
    <td width="50%"><img src="docs/media/view-media.webp" alt="Media view: the cover as a record with a ring for the timeline, beside it the open players, title, buttons, music apps, volume and output device"></td>
  </tr>
  <tr>
    <td><b>Gaming</b>: FPS with the last ten minutes, graphics card, processor and RAM, your Discord call (optional) and your game library.</td>
    <td><b>Media</b>: the cover of whatever plays as a record you tap and pull, with your open players and music apps.</td>
  </tr>
  <tr>
    <td><img src="docs/media/view-development.webp" alt="Development view: what Codex and Claude Code do right now on two large cards with their usage limits, and the last hour below them"></td>
    <td><img src="docs/media/view-standby.webp" alt="Standby view: a very large clock on black, with the next appointment, the weather and the way back small around it"></td>
  </tr>
  <tr>
    <td><b>Development</b>: what Codex and Claude Code (both optional) do right now, and the last hour.</td>
    <td><b>Standby</b>: one thing, very large: mostly the clock, otherwise what is coming up or who is waiting for you.</td>
  </tr>
  <tr>
    <td><img src="docs/media/dashboard-evening.webp" alt="A Home page for a game evening: clock, HDR switches for two screens, nine shortcuts, music, keys for screenshots and clips, From your phone and the audio mixer"></td>
    <td><img src="docs/media/shortcut-editor.webp" alt="The editor of the shortcuts card: the shelf with open programs, games and apps at the left, the real card with nine buttons at the right"></td>
  </tr>
  <tr>
    <td><b>Your own page</b>: here with the audio mixer, HDR, captures and what your phone sends (optional).</td>
    <td><b>Shortcuts</b>: hold the card and choose what a button should do.</td>
  </tr>
</table>

More pictures, every theme, the clock designs, the hardware details and the setup: [screenshot
gallery](docs/screenshots.md).

## Features

| Area | What you get |
| --- | --- |
| **Dashboard** | Up to 12 swipeable Home pages on a fine 24 × 12 grid (12 × 24 in portrait, arranged automatically or by you; two coarser grids to choose from), plus fixed Gaming, Media, Development, Discord and Standby views, which can also switch on by themselves (off by default; for example by game, program in the foreground or time of day). Undo and redo, discarding a whole editing session, position and size also by keyboard; changes save automatically. |
| **37 widget types** | Clock (14 designs from digital and flip to word clock and day arc, any time zone), weather, hardware sensors, drives, wireless batteries, power plans, network, media, audio mixer, audio device, volume, mic mute, do not disturb, PC controls, PC actions, HDR (one switch per screen that supports it, also from your phone or tablet), **Capture** (a screenshot of any screen with one tap and, if you switch it on, the last 5 seconds to 5 minutes as a clip), shortcuts, open windows, timer (own time, repeating alarm) and music sleep timer, notes, checklists, picture frame, news (RSS/Atom), games, Steam friends, OLED protection, notifications, **From your phone** (your Android phone's notifications, and the photos and files your devices send), calendar, home switches, Discord, AI Center, usage limits, market prices, GitHub and **your own widgets**, put together right on the dashboard from ready-made ones or piece by piece. Small cards show the essentials, large ones add charts and controls. |
| **System monitoring** | CPU, GPU and RAM load, GPU temperature and VRAM, CPU package temperature on Intel and AMD Ryzen processors, drives (usage, read and write speed, health, and temperature where the drive reports it; SATA drives on Windows 10 only when EmberDeck runs as administrator), battery levels of wireless mice, keyboards, headsets and controllers (whatever Windows knows, Logitech receivers, and lists of Razer mice, Flydigi controllers and wireless keyboards), Windows power plans with one-tap switching, network throughput, ping and packet loss, with graphs and optional warning thresholds, and optionally each temperature's lowest and highest value since start. A tap on the hardware card opens detail views: the last hour, clocks and temperatures by part, and the programs that use the most processor, graphics or memory (by name only). A speed test in the network view, started only by you, measures your line against Cloudflare's servers or, if you choose it, a LibreSpeed server in Frankfurt. |
| **Shortcuts** | One tap starts an app or a game, opens a page, a folder or a Windows setting, presses keys, types a text or takes a screenshot, and switches music, sound, HDR, brightness, do not disturb, power plan, view or theme, also several things in a row. You build them right on the dashboard from a shelf with a search that understands everyday words. On request the card shows other buttons while a certain program is in front (off by default). Discord, Home Assistant, Claude Code and Codex add more (all optional). |
| **Gaming** | Detects running games (also with anti-cheat or third-party launchers), measures FPS, 1 % and 0.1 % lows and frame time, draws the last ten minutes as a line, shows graphics card, processor and RAM large beside it and marks high temperatures, and starts games from Steam, Epic Games, GOG, EA app, Ubisoft Connect, Battle.net, Rockstar Games and games Windows recognises. A library view with search, filters, favourites, own names, hidden games and games added by hand; optional Steam friends. |
| **Audio and media** | Controls any Windows media session, switches between open players and opens your music apps. Every volume is one large fader, for the output, each app and the microphone: drag anywhere on it, tap to mute. The mixer shows your game and what you actually hear, every app once, and keeps the apps you pin. EmberDeck also switches between headset and speakers with one tap, saves audio profiles (output, microphone and volumes in one tap, optionally per view), and pauses the music with a sleep timer (a time of your own, optionally fading out over 1, 3 or 5 minutes). Optional Spotify extension with queue, playlists (open one and play from any song), liked songs and devices. |
| **Everyday** | Notes and checklists written right on the dashboard (saved in your profile and backups), a picture frame for a folder or chosen pictures, news from your own feeds. |
| **Personalisation** | Two designs (**Classic**, **Glass**), eleven dashboard templates, ten themes with light and dark variants (among them a flat dark one without glass) and a Christmas one from 1 December to 6 January, a theme editor for your own colours (cards, windows, particles, tint), accent colours you can keep, eight drawn backgrounds or your own picture, video, slideshow or Wallpaper Engine item, any installed font, card styles, multiple profiles and daily backups. It starts calm: **Reduce motion** is on by default, and one switch brings particles and animations. |
| **Comfort** | English or German interface, a forgiving search in the settings and the widget library, settings that reopen where you left them, guide pages for the optional integrations, guided first-run setup with a live preview, an interactive tour (and a short one of what's new after an update), global hotkeys, runs from the notification area instead of the taskbar, autostart only when the panel is connected, OLED burn-in protection for another monitor, and a notification centre with do not disturb. |
| **Phone & tablet** (optional, off by default) | An iPhone, iPad or Android phone or tablet on your home network can show the dashboard instead of or next to a second monitor (on a PC with one monitor the installer preselects **Phone & tablet**), paired once with a comparison code you confirm on the PC. On Android, the **EmberDeck app** shows it full screen with the screen kept on; EmberDeck installs and pairs it once over a USB cable, then it also runs over Wi-Fi (updates come over the cable). iPhone and iPad pair with a QR code: scan it, add the page to the Home Screen, then photograph the same QR code there (or type the short code). You arrange it on the PC in the window **Phone & tablet**, with the device's real page in the middle: keep the pages of your PC dashboard, or drag widgets onto pages of its own. You arrange portrait or landscape, and the other one arranges itself. Look, Standby and rights are set per device. Every widget fits its card on a phone without scrolling inside it, and on a phone the content is the control (tap or drag the avatar, cover or lamp; what does not fit opens in a sheet; tablets keep the buttons). **By default a new device may do everything**, and you can allow less in the installer, the setup, when you pair it or later per device: **Control** (music, volume, smart home), starting programs and every kind of shortcut, **PC actions** (lock, restart, shut down …), **PC controls** (brightness, do not disturb, power plan, OLED protection, HDR, kitchen timer, windows), Discord buttons (optional Discord integration), AI approvals (optional Codex or Claude Code), sending files to the PC and every data area. The PC shows no notification for what a device does; starts, PC actions, PC controls, Discord actions and AI answers leave a line in its local log. Photos and files go from the device straight to a folder on your PC, without a cable or a cloud. The PC can also show an Android phone's notifications, from the apps you choose there (EmberDeck app; off until you allow it on both). **Not working?** (**Es klappt nicht?**) on the PC checks why a device does not connect. The Wi-Fi connection is not encrypted (with rights that act on the PC, someone who can change your Wi-Fi traffic could trigger them), and it has been tried on one iPhone and in an Android emulator only. See [Phone and tablet display](docs/phone-and-tablet.md) for requirements and limits. |
| **Updates** | Installs new releases from GitHub by itself after a short countdown (or only reports them, if you prefer), only with a valid release signature, with an update screen on the panel instead of a setup window; settings and dashboards stay. |

### Optional integrations

None of these is needed to use EmberDeck. Set them up later in **Settings** if you want them. For Home Assistant and
Discord, the setup and the settings include an optional step-by-step guide (in English or German, like the app).

| Integration | What it adds | What you need |
| --- | --- | --- |
| [Home Assistant](docs/integrations.md#home-assistant) | Switch lights, plugs and scenes, dim lights, move blinds, set thermostats and speaker volume (checked against what each device reports), see appointments, get household notifications | Your Home Assistant address (HTTPS also with its own certificate, after you confirm its fingerprint) and a long-lived access token |
| [Weather](docs/integrations.md#weather) | Current conditions, hourly and daily forecast (Open-Meteo) | A location you choose |
| [Discord](docs/integrations.md#discord) | A view arranged like Discord itself: the channels with the people in them, the call with large faces, and your text channels if you want them (writing stays in Discord). Tap a face to mute that person for you; a large microphone key says whether the others hear you; a popped-out stream onto the panel | Discord desktop app and your own free Discord application |
| [Codex and Claude Code](docs/integrations.md#ai-coding-agents-codex-and-claude-code) | Tasks with their whole conversation in the AI Center, approvals and Claude's multiple-choice questions on the panel (optionally also for Claude sessions in your own terminal), usage limits with a forecast until the reset | A ChatGPT account (a free one is enough) or a paid Claude account; [installing and signing in](docs/integrations.md#connecting-codex-or-claude-code) start with a button in the settings |
| [Better game art](docs/integrations.md#games-and-fps) | Covers and wide artwork from SteamGridDB | A free SteamGridDB API key |
| [GitHub](docs/integrations.md#github) | Stars, downloads per release, issues, pull requests and Actions builds of any repository; report bugs or wishes | Nothing for public repositories; a token for more requests, private repositories and creating issues directly |
| [News](docs/integrations.md#news-feeds) | Headlines from RSS and Atom feeds you add | Feed addresses |
| [Market prices](docs/integrations.md#market-prices) | Cryptocurrencies and shares with charts and price alerts, for watching only | Nothing for crypto (a free CoinGecko key updates more often); a free Twelve Data key for shares |
| [Steam friends](docs/integrations.md#steam-friends) | Who is online and what they play; library entries for games you own but have not installed | A free Steam Web API key and a public friends list |
| [Spotify](docs/integrations.md#spotify) | A heart for the playing track, queue, playlists, liked songs, recently played and devices in the media view | Your own Spotify app and Spotify Premium |

## Make it yours

<p align="center">
  <img src="docs/media/clip-edit.webp" width="88%" alt="Edit mode: moving a widget, undoing the change and opening the widget library">
</p>

Open **Settings → Customise layout**, then drag widgets where you want them, resize them from the corner and add new
ones from the library. While you resize, each card already shows how it will look, and a neighbour in the way moves
aside when there is room. The widget library shows each widget live, with your own data, before you add it, in ready
sizes or one of your own and with a quick choice such as a clock's design. Markets, GitHub and news widgets are set up
right on the card. In normal use the layout is locked, so a tap never moves anything by accident. With **Phone &
tablet** alone the button is called **Customise phone layout** and opens the phone's own layout; with **Both**,
**Customise layout …** asks whether you mean the PC screen or a device.

<p align="center">
  <img src="docs/media/theme-ocean.webp" width="32%" alt="Overview in the Deep sea theme with jellyfish and light rays">
  <img src="docs/media/theme-sakura-light.webp" width="32%" alt="Overview in the light Cherry blossom theme">
  <img src="docs/media/theme-cyber.webp" width="32%" alt="Overview in the Neon horizon theme with a neon grid and skyline">
</p>

## Phone and tablet (optional)

<p align="center">
  <img src="docs/media/phone-portrait.webp" width="24%" alt="The EmberDeck dashboard on a phone in portrait, in a generic drawn phone frame: clock, weather, the volume tile filled up to its level, the audio device, hardware, mute mic and shortcut tiles, all invented demo data">
  <img src="docs/media/clip-phone.webp" width="72%" alt="Pairing in the window Phone and tablet on the PC: Pair a device asks which device it is and leads through the steps, the demo phone is paired, and the window shows its real page (demo data; the comparison code is confirmed in a Windows dialog of its own, not shown)">
</p>

No second monitor, or want the dashboard in your hand as well? An iPhone, iPad or Android phone or tablet on your home
network can show it, without an app store app, an account or a cloud service: your PC serves the page itself, only in
your own network. It is **off by default**. iPhone and iPad scan a QR code, add the page to the Home
Screen and photograph the same QR code there; from then on it opens like an app.
Android uses the **EmberDeck app**, which shows it full screen and keeps the screen on while the PC is connected: EmberDeck installs it once over
a USB cable (adb) and pairs it; afterwards it also works over Wi-Fi as the same device, and it says when an update waits
for the cable. You pair a device once and confirm a comparison code on the PC.

You arrange and set up a device on the PC, in the window **Phone & tablet**. It shows the device with its real page:
keep the pages of your PC dashboard, or drag widgets onto pages of its own, change their size and sort the pages. You
arrange portrait or landscape, and the other one arranges itself. Every widget fits its card on a phone. The look,
Standby and the rights are set per device.

On a phone you control a card on its content – tap your avatar in the Discord card to mute the microphone, tap the cover
to pause, drag on a lamp to dim it – and **+N** opens what does not fit in a sheet; tablets keep the buttons (a setting
per device changes that). **What a device may do is up to you**: by default a new device may do everything – control
music and smart home, start programs and every kind of shortcut, PC actions and PC controls, Discord buttons (optional
Discord integration), AI approvals (optional Codex or Claude Code), every data area. **View only** or a choice of your
own is one tap in the installer, the setup and later per device; when you pair, you confirm the rights on the PC. The PC
shows no notification for what a device does: starts, PC actions, PC controls, Discord actions and answers to AI
requests leave a line in its local log with a shortened device ID. The setup asks which device you connect and shows the
way that fits; if a device does not connect, **Not working?** (**Es klappt nicht?**) on the PC checks the usual causes
and names the next step.

**Away from home (optional, off by default).** Under **Settings → Phone & tablet → On the road (via Tailscale)**,
switch on **Reachable on the road too**, and the devices you already paired reach EmberDeck through your own private
Tailscale network, with the same pairing and the same rights. You install Tailscale and sign in on the PC and the
phone yourself; EmberDeck never installs or calls it, opens no port in your router, and answers only on your Tailscale
network through a firewall rule of its own. The Android app and the page on an iPhone or iPad learn the way by themselves
and switch between home and the road without asking, with the same icon; just open EmberDeck once at home after turning it
on. This was checked with automated tests and the app in the Android emulator, not yet with every phone over a real VPN.
See [Remote access](docs/remote-access.md).

Limits: the Wi-Fi connection is not encrypted (plain HTTP on your home network) – with rights that act on the PC,
someone who can read and change your Wi-Fi traffic could trigger them, so use it only on your own network or over the
cable. An iPhone or iPad stays awake only with its own auto-lock setting. On a device you can tick off tasks and add
tasks and notes; editing and deleting them stays on the PC. So far a pre-release build was tried on one iPhone and the
Android way, including the app, in an Android emulator only (otherwise automated tests, also for the direct controls); a
real Android device has not been tried yet. Requirements, rights and all limits: [Phone and tablet
display](docs/phone-and-tablet.md).

## Installation

**Requirements:** Windows 10 version 2004 or later, or Windows 11, 64-bit (x64). The setup checks for the Microsoft
Edge WebView2 Runtime and offers to install it. A touchscreen is optional; mouse and keyboard work everywhere.

1. Click **Download for Windows** at the top of this page: the setup downloads right away. It is also in the
   [latest release](../../releases/latest), together with the release notes.
2. Run it. **Deutsch | English** at the top right picks the language. Keep **For all users**: Windows asks once for
   administrator rights, and a small EmberDeck service then measures FPS and, on Intel and AMD Ryzen processors, the CPU
   temperature. For the temperature the setup also downloads the signed PawnIO driver from its official source if it is
   missing (on by default; you can switch it off under **Options**). Or choose **Just for me** under **Options** to
   install without administrator rights. **Cancel** stops the installation; a new installation removes the files it
   already copied.
3. The last page has three boxes, all ticked in advance: start EmberDeck now, start it with Windows, and send [anonymous
   usage numbers](docs/PRIVACY.md#anonymous-usage-numbers). Take out what you do not want, then press **Done**.
4. EmberDeck starts with a short setup: language, screen and orientation, your interests and a dashboard template. You
   can skip it and run it again later from **Settings → Help & info**.

> [!IMPORTANT]
> The setup is not code-signed yet. Your browser may say the file is not commonly downloaded, and Windows SmartScreen
> shows *"Windows protected your PC"* the first time: choose **More info → Run anyway**. Optionally compare the file
> with `SHA256SUMS.txt` from the release. With Windows 11 *Smart App Control* switched on, unsigned programs cannot be
> installed at all, and an installed EmberDeck may be refused the next time it starts. The setup and
> **Settings → Security & compatibility** check this and show what Windows actually blocks; EmberDeck never changes a
> Windows security setting. Please do not turn off SmartScreen or your antivirus. Details:
> [Windows security and EmberDeck](docs/windows-security.md).

Later versions install themselves: EmberDeck downloads the new release in the background, checks its signature and
checksum, counts down 60 seconds (with **Later**) and installs it. In the installer or under **Settings → Help & info**
you can switch to **Manual**: the download is prepared the same way, and a notice asks you at every start until you
install it. The update check itself cannot be switched off.
Step-by-step guide with pictures: [Getting started](docs/getting-started.md).

## Privacy and security

- Everything runs on your PC. There is no account, no cloud service for your data and no advertising. The only
  thing EmberDeck can send to the project are the anonymous usage numbers: a random installation ID and the version, every
  30 minutes, so active installations can be counted. On the last page of a new installation their box is ticked in
  advance; take the tick out if you do not want them. Nothing is sent before you press **Done** there, and without a
  decision EmberDeck asks once in the app, with nothing preselected. Change it any time under **Settings → Help & info →
  Usage numbers** ([details](docs/PRIVACY.md#anonymous-usage-numbers)). The optional [phone and tablet
  display](docs/phone-and-tablet.md) is a local server on your own network, off by default; on the road it is reachable
  only if you switch on the optional [remote access](docs/remote-access.md) over your own Tailscale network; the
  optional EmberDeck app for Android collects nothing and talks only to your PC (its WebView's Safe Browsing lookups and
  metrics are off).
- Connections to the internet come from features you set up, from tools you already use (usage displays of a signed-in
  Claude Code or Codex, checked only while shown; a tiny Claude request on **Refresh** or, if you switch it on, every 15
  minutes; covers of your Steam and Epic games), from the speed test only when you start it (Cloudflare, or Clouvider in
  Frankfurt if you choose LibreSpeed, sees your IP address and the measurement), from a network latency check (a ping to
  `1.1.1.1` or a ping target you choose, every 5 seconds, only while a ping is on screen) and from the update check on
  GitHub (every 30 minutes) with the download of a new version. News, market prices, GitHub, Steam friends and
  Spotify only connect once you add them to a widget or set them up, and only while needed. The full list is in
  [docs/PRIVACY.md](docs/PRIVACY.md).
- EmberDeck records nothing by itself. Only if you switch clips on in the **Capture** widget does it keep the last seconds of
  the screen and the PC's sound in memory; they are written to disk only when you tap, and
  EmberDeck never uploads them.
- Tokens and keys are stored with Windows DPAPI or the Windows Credential Manager, never in your profile, exports,
  logs or reports. A profile export leaves out personal data by default (**Leave out personal data**), and
  **Settings → Help & info → Remove EmberDeck completely** takes back EmberDeck's Windows changes before uninstalling.
- **Settings → Report a problem** looks for known causes and, if that does not help, saves a text report for a bug
  report: names, paths, addresses and tokens are replaced, the preview shows every line, and nothing is uploaded.
- Every change runs through secret, privacy, dependency and static-analysis scans; releases ship with SHA-256
  checksums, a signature of the checksum list that the in-app updater verifies, and a software bill of materials
  (SBOM). Please report vulnerabilities privately: [SECURITY.md](SECURITY.md).

## Status and known limitations

EmberDeck is used daily on the developer's own PC, but it is still a preview:

- The interface is available in English and German; other languages are not translated yet.
- Touch is tested on a real panel. OLED protection across two monitors and other screen sizes and scaling have only
  been tried on one setup. The interface is checked with automated tests in the real Windows app.
- The design **Glass** with the theme's animations switched on needs noticeably more computing power than **Classic**;
  with **Reduce motion** (the default) the difference is small.
- New in 0.37: an earlier test version was used on a real touch panel: the Gaming and Media views, a Discord call, Standby with Home
  Assistant and the audio mixer. What was rebuilt after that was tried with demo data and automatic tests only. Not tried yet: the
  new views on a real phone or tablet, and installing or signing in to Codex and Claude Code from EmberDeck.
- New in 0.36 and tried only briefly so far: switching HDR and taking screenshots on one PC with two screens, and pairing one
  iPhone with a photo of the QR code. Clips beside a real game are not tried yet (tested with test windows).
- The notifications of an Android phone on the PC, and sending photos and files to the PC, were tried with the Android emulator
  and with browser engines on the PC only, not yet with a real phone.
- The portrait layout and the CPU temperature on AMD Ryzen are not yet tried on a real portrait panel or AMD processor
  by the developer.
- Discord voice features need your own Discord application, because Discord restricts its local API. Text channels can
  only be read; Discord offers no allowed way for EmberDeck to send messages.
- Battery levels come only from devices that report them to Windows (Bluetooth, controllers), speak Logitech's HID++ or
  are on a list of Razer mice, Flydigi controllers and wireless keyboards (queries from community descriptions of the
  protocols, tried with few real devices); other wireless gear (for example other Razer devices, Corsair, SteelSeries) is
  listed as not readable instead of guessed.
- The new widgets and integrations were checked with automated layout tests and demo data; GitHub, feeds, market data,
  Steam, Spotify and Discord text channels still need checks with real accounts (see [BUGS.md](BUGS.md)).
- Releases are not code-signed yet (a publicly trusted certificate is being worked on, no date yet). With Smart App
  Control on, Windows may block EmberDeck; [Windows security and EmberDeck](docs/windows-security.md) explains it.
- Phone and tablet display (optional): so far tried on one iPhone and in an Android emulator only, also the EmberDeck
  app (otherwise automated tests); the Wi-Fi connection is unencrypted (plain HTTP on your home network), also for the
  rights that act on the PC, which a new device has by default; the app is installed and updated only over a USB
  cable; an iPhone or iPad stays awake only with its own auto-lock setting; no full screen on the iPhone; needs iOS or
  iPadOS 17, or Android 10 with Android System WebView 122. Details: [Limits](docs/phone-and-tablet.md#limits).
- On the road through Tailscale (optional): changing between home and the road is checked with automated tests, in
  Safari's engine and in the Android emulator, not on every kind of phone; a browser page needs to have been open once at
  home first; only Tailscale is supported. Details: [Limits](docs/remote-access.md#limits).
- The speed test can read somewhat low on very fast lines (around 1 Gbit/s and more), because its data limit ends a
  direction after a few seconds; the history of the hardware details starts over with every start of EmberDeck.

The full list is in [BUGS.md](BUGS.md). Questions: [FAQ](docs/faq.md).

## Documentation

| Guide | For |
| --- | --- |
| [Getting started](docs/getting-started.md) | Download, install, first setup |
| [User guide](docs/user-guide.md) | Views, widgets and the widget library, your own widgets, clock designs, hardware details and speed test, editing, shortcuts, themes, settings, touch |
| [Integrations](docs/integrations.md) | Home Assistant, weather, Discord, Codex and Claude Code, games, sensors, GitHub, news, markets, Steam friends, Spotify |
| [Phone and tablet](docs/phone-and-tablet.md) · [Deutsch](docs/phone-and-tablet.de.md) | Optional display on an iPhone, iPad or Android device: setup, pairing, arranging and setting up a device, rights, limits |
| [Remote access](docs/remote-access.md) | Optional: your paired devices on the road through your own Tailscale network, with the honest limits |
| [Troubleshooting](docs/troubleshooting.md) | Common problems and how to fix them |
| [FAQ](docs/faq.md) | Short answers |
| [Development](docs/development.md) | Build, test, architecture and releases |

## Contributing and support

Bug reports and ideas are welcome: [open an issue](../../issues/new/choose) and please leave out tokens, addresses
and personal data. EmberDeck is maintained by one person in their spare time, so answers can take a while. Code
contributions: [CONTRIBUTING.md](CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Questions and setups also fit the optional [EmberDeck community on Discord](https://discord.gg/T2rCt2Tjvh). The app
links it under **Settings → Help & info → Community** and offers it once by itself, never when it sees that you are
already a member ([details](docs/user-guide.md#community)).

## License and credits

EmberDeck is released under the [MIT License](LICENSE). It builds on .NET, WPF and WebView2, React, TypeScript,
GridStack, Lucide icons, LibreHardwareMonitor, NAudio, TraceEvent and Inno Setup; weather data comes from
[Open-Meteo](https://open-meteo.com/) (CC BY 4.0). All third-party licences:
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

EmberDeck is an independent project and is not affiliated with Microsoft, Valve, Epic Games, Discord, Home
Assistant, OpenAI or Anthropic. Product names are used only to describe compatibility.

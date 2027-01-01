# Privacy and data flows

German version: [PRIVACY.de.md](PRIVACY.de.md).

This page describes what EmberDeck stores and which connections it makes. Most of it is a technical description. The
[anonymous usage numbers](#anonymous-usage-numbers) are the only data EmberDeck sends to the project, and only while they
are switched on. On the last page of a new installation their box is ticked in advance; take the tick out if you do not
want them. Their section also says who is responsible, on what basis, how long data is kept, who receives it and what
your rights are.

## Principles

- EmberDeck runs locally on Windows. There is no account, no cloud service for your data, no crash reports to third
  parties and no advertising. The only thing EmberDeck can send to the project are
  [anonymous usage numbers](#anonymous-usage-numbers): a random installation ID and the version, nothing else, and only
  while they are switched on. In the installer their box is ticked in advance, but nothing is sent before you press
  **Done** (**Fertig**) there; without a decision nothing is sent and no ID exists. The only server EmberDeck runs is an
  optional local one on your own network for the
  [phone and tablet display](#phone-and-tablet-optional-local-server), off by default.
- Connections leave your PC for features you set up, for programs that are already installed and signed in (Claude
  Code, Codex, Steam covers), for the network latency check, for a speed test you start, for the anonymous usage numbers (only
  while they are switched on; the community totals shown in EmberDeck are fetched without any ID) and for the update check and the download
  of new versions (table below).
- Credentials are never stored in your profile or in exports, and never appear in logs, diagnostic reports or problem
  reports.

## What is stored on your PC

Default folder: `%LOCALAPPDATA%\EmberDeck` (test copies: their own folder via `--data-dir`).

| File or folder | Contents | Protection |
| --- | --- | --- |
| `profile.json`, `backups\`, `profiles\` | Layouts, appearance, shortcuts (paths, arguments), widget settings, backups | Your Windows user profile |
| `remote.json` | Only with the optional phone and tablet display: how you use EmberDeck (second screen, phone and tablet, both), whether the server is on, its port and whether you chose it, the network adapter you chose (its Windows id, only if you chose one), whether it starts hidden, whether the USB connection is allowed and the `adb` EmberDeck uses: the folder you chose or that of its own download (`tools\platform-tools`), with the SHA-256 checksums of `adb.exe` and its two DLLs; the default rights for new devices, whether the EmberDeck app is updated automatically, and the marker and card count of the one-time raise of the rights. Never part of `profile.json`, exports, backups or reports | Your Windows user profile |
| `remote-grants.json` | Only with the optional phone and tablet display: the default rights for new devices and which state of the rights the data folder has seen (so the one-time raise never runs twice, also after going back to an older version). No secret. Never part of `profile.json`, exports, backups or reports | Your Windows user profile |
| `remote-devices.bin` | Only with the optional phone and tablet display: the paired devices with name, kind (phone or tablet), key, rights and data areas (and which state of the rights the list has seen), layout assignment, the look you chose for it and the side this PC shows first, the platform (iOS or Android) and the screen the device last reported (its size, the size and the free edges of the page in portrait and in landscape, and whether a browser's bars stand around it), the last client line it sent (for example "app 1.0.0 · WebView 124", display only), the PC's Wi-Fi address last given to the Android app over the cable, and when it was paired and last seen | Windows DPAPI (only this account on this PC) |
| `tools\` | Only after you asked for it, with **Load the Android tool** (**Android-Werkzeug laden**), with **Download** (**Jetzt laden**) in **Pair a device** (**Gerät koppeln**), or by allowing the USB connection yourself (**Allow the USB connection**, **USB-Verbindung erlauben**) while no `adb` was found: Google's Android SDK Platform-Tools for the USB mode (`tools\platform-tools`: `adb.exe`, its two DLLs and Google's notice file), checked and pinned as described [below](#phone-and-tablet-optional-local-server). Removed when EmberDeck is uninstalled | Your Windows user profile |
| `remote-files.json` | Only if you chose another folder for files from phones and tablets (**Settings → Phone & tablet**, or the settings of the card **From your phone**): that folder. Never part of `profile.json`, exports, backups or reports | Your Windows user profile |
| `tray-hint.txt` | Only the word "shown": the one-time Windows notification that EmberDeck keeps running in the notification area (its window closed while phones and tablets are served) was shown | Your Windows user profile |
| `home-assistant.json` | Address, chosen entities, state rules and, if you confirmed one, the SHA-256 fingerprint of your Home Assistant's certificate with its address | Your Windows user profile |
| `ha-token.bin` | Home Assistant token, bound to its address | Windows DPAPI (only this account on this PC) |
| Windows Credential Manager entries `EmberDeck/…` | Discord application and access, SteamGridDB key, and only if you set them up: GitHub token, CoinGecko and Twelve Data keys, Steam Web API key, Spotify refresh token | Windows Credential Manager |
| `steam.json`, `spotify.json`, `photos.json` | SteamID you entered (if not read from Steam), Spotify client ID, folders and pictures chosen for picture frames | Your Windows user profile |
| `capture.json`, `captures.json`, `captures\` | Only with the **Capture** card (**Aufnahme**), the capture keys of the Gaming and Discord views or a keyboard shortcut for them: your choices (folders, copying, shortcuts, when the last seconds are kept, quality and sound), random keys for the screens you chose with Windows' id of each, and the random ids of the paired devices that use **Last 30 s** of their Gaming or Discord view, so the PC keeps seconds for them once you have allowed clips; the last 24 captures with path, time and size; previews of them, up to 1920 pixels wide. With **Keep the last seconds ready** (**Letzte Sekunden bereithalten**, off until you switch it on) EmberDeck holds the picture of one whole screen and the sound of the PC in memory, including private windows and messages on that screen and voices from calls; the microphone is not recorded. A sign in the menu bar and the icon in the notification area show whenever seconds are being kept. Nothing of it is written until you tap; Windows may move memory to its page file. Locking, sleep and switching users throw it away; only a clip you tapped for that could not be saved waits for up to ten minutes. The screenshots and clips themselves are ordinary PNG and MP4 files in the folders you chose (by default `Pictures\EmberDeck` and `Videos\EmberDeck`) and stay there when EmberDeck is uninstalled. Each screenshot carries the note "EmberDeck screenshot" in the file, nothing else about you or your PC. EmberDeck uploads nothing; a folder that syncs with OneDrive is uploaded by Windows. A paired device gets no picture, sound, name or folder; with the right **PC controls** it can take a capture at the PC, switch the last seconds off and, once somebody at the PC has allowed them, on again, from the card on its dashboard and also without one with the keys **Last 30 s** and **Screenshot** of its Gaming and Discord views; it learns only how the keys stand and whether it worked | Your Windows user profile |
| `github-history.json` | One point per day with stars and downloads of the repositories in your GitHub widgets | Your Windows user profile |
| `speedtest-history.json` | Only after a speed test: the last 50 results, each with its time, download, upload, ping, jitter, ping under load, the kind of connection (cable, Wi-Fi or mobile) and the provider (Cloudflare or LibreSpeed). No IP address, no adapter or network name, nothing the provider answers about your location | Your Windows user profile |
| `notifications.json` | Notification history (title, text, source). With **Discord text channels** on, mentions and direct messages that Discord reports arrive here as notifications with Discord's title (usually the sender) and up to 300 characters of text | Your Windows user profile, plain text |
| `pending-requests.json` | Open approvals from Codex or Claude Code, and for about 10 minutes those with an unclear outcome: agent, session, project, kind of request, time and a short summary (commands and file paths, at most about 2,000 characters). The full request (for example the content of a file to be written) stays in memory only; after a restart only requests younger than 10 minutes are still shown, as **Outcome unclear**, and older ones are removed from the file | Your Windows user profile, plain text |
| `codex-managed.json` | The last 50 Codex tasks started from EmberDeck: title, project folder, status, plan, token counts, errors and the last output (up to 12,000 characters), so they are still listed after a restart | Your Windows user profile, plain text |
| `%USERPROFILE%\.claude\settings.json.emberdeck-*.bak` | Backup of your Claude Code settings, made each time EmberDeck adds or removes its hooks; only the three newest are kept | Your Windows user profile |
| `emberdeck.log` | Error type, area and time, where in EmberDeck's own code it happened (up to three method names, no file paths) and, for a failed command, its name; a level, a random session number per run, a start line with version, kind of installation and Windows build, and a count of repeats; for interface errors also a short description (at most 120 characters, paths and foreign addresses removed, at most ten a minute), otherwise at most a short technical detail (paths, user name, e-mail addresses and token-like strings removed); no prompts, commands or credentials. When a paired phone or tablet connects, starts something, runs a PC action, changes a PC control, switches a microphone on, controls Discord or answers an AI request: one line with the first 8 characters of the random id EmberDeck gave that device and the kind of action (for example `device AbCd1234: shortcut.start script`), never the device's name, a title, a label, a path, a window or a channel. At most 20 lines per area and minute (more are only counted); log files older than 14 days are deleted. After a serious error, one line with the last steps of EmberDeck's own work (own names and states only). With **Detailed log for the next session** (Settings → Report a problem) more of EmberDeck's own steps are written, without foreign texts, until that session ends (at most 24 hours); the log then starts a new file at 10 MB instead of 2 MB | Your Windows user profile |
| `verbose-log.json`, `running.marker` | Until when the detailed log is on; the running session's random number, start time and version (to tell a normal end from an unexpected one at the next start) | Your Windows user profile |
| `usage-consent` | Your decision about the [anonymous usage numbers](#anonymous-usage-numbers): on, off or not decided yet; for a decision also the version of the text you saw, when it was made (UTC), where (installer, question, settings, or switched off in 0.32.0; a box that was ticked in advance has a name of its own) and the EmberDeck version that showed it. Never part of `profile.json`, exports or backups | Your Windows user profile |
| `usage-id` | Only while the anonymous usage numbers are switched on: the random installation ID (32 hexadecimal characters, not derived from anything). Deleted when you switch them off; switching on again makes a new one | Your Windows user profile |
| `usage-off` | Only left over from 0.32.0 (the word "off": switched off there). The first start of a newer version records it as "off" in `usage-consent` and deletes it | Your Windows user profile |
| `updates\` | The installer, checksum list and signature of a newer version (downloaded in the background or when you started the update) and `attempt.json` (which version it was meant to install); removed once that version runs, kept for a repair if it did not arrive | Your Windows user profile |
| `backgrounds\`, `artwork\`, `discord-icons\`, `media-last.json` | Copies of chosen backgrounds (kept as long as any profile, daily backup or kept unreadable profile still uses them, at least 24 hours), game covers, Discord icons, last played track (cache) | Your Windows user profile |
| `claude-bridge\`, `claude-hooks\` | Hook scripts and short-lived plug-in folders for Claude Code | Your Windows user profile |
| `webview\` | Cache and storage of the embedded interface (WebView2) | Your Windows user profile |
| `backgrounds.json`, `wallpaper-online.json`, `taskbar-previous.txt`, `claude-limits-mcp.json` | Slideshow folder path, IDs of web wallpapers you allowed online access, your previous Windows taskbar setting, an empty tool list for the Claude usage check | Your Windows user profile |
| `discord-moved.json` | Window handle, process id and start time of a Discord window EmberDeck moved, until it is put back (so a crash does not leave it "always on top") | Your Windows user profile |
| `game-launch-confirmed.json` | Games whose guessed start file you confirmed, with that file's path | Your Windows user profile |
| `foreign-steps.json` | Only after you took over somebody else's file: which of its actions you have not agreed to yet, so that they ask before their first start. A one-way fingerprint (HMAC-SHA-256) each, no paths, keys or texts; with your yes it says that you agreed, and it goes when no profile or backup holds the action any more. Windows protects the key for it for your user account (DPAPI) | Your Windows user profile |
| `sleep-volumes.json` | Only while the sleep timer fades the music out: the volume of each app that fades and the output it plays on, keyed by Windows' audio session identifier (it contains the program's path), so the volumes can be put back. Deleted after the fade; left behind only if EmberDeck ends during the fade, then used and deleted at the next start | Your Windows user profile |
| `view-brightness.json` | Only while a view with its own panel brightness is shown (for example a dark Standby): Windows' device id of that monitor, its brightness from before and the one EmberDeck set, so the earlier brightness can come back. Deleted once it is back; left behind only if EmberDeck ends in such a view, then used at the next start | Your Windows user profile |
| `running.marker` | The process number of the running EmberDeck. Deleted when it ends normally; still there at the next start means the last run did not end normally | Your Windows user profile |

If the game launcher *Console* is installed (folder `%LOCALAPPDATA%\io.local.consolelauncher`), EmberDeck reads its game
library and artwork cache (read-only) and can reuse the Discord application it stored in the Windows Credential Manager,
as long as you have not entered your own.

The hardware detail views keep about the last hour of a fixed set of hardware values (processor, graphics card,
memory, network rates and ping) and the frame rate of a running game in memory only, never on disk; they start over with
every start of EmberDeck. The top programs (program names with their processor share, memory and graphics load) are read
only while such a view is open and only kept for the next reading; never paths, command lines or window titles.

When Codex and Claude Code worked, waited for you, finished or stopped, EmberDeck remembers for two hours, as times only
and never with a text of the task; in memory only, never on disk, in the log or in a problem report. Who sits in a Discord
voice channel you are not in (name, picture, muted or deafened) it asks the Discord app on your PC only while something
shows it, and forgets it after a minute or two; only the pictures stay in the picture cache (`discord-icons\`, table
above), like those of the people in your calls.

For the **Audio mixer** EmberDeck looks at how loud each program with a running audio stream is, four times a second. It
is one number per program that Windows provides, never the sound itself; EmberDeck only notes whether something could be
heard and when, for a few minutes and in memory only. That you muted a program in EmberDeck it remembers until you unmute
or close the program, so that it stays in the mixer; also in memory only, and at the latest until EmberDeck ends. To
recognise a call it also sees whether a program is using a microphone, never what the microphone picks up. Nothing of
this is saved or logged.

**Battery queries.** While a **Batteries** widget is shown, or one of them warns about low batteries, EmberDeck reads the
levels Windows knows. Where Windows has none, it may send battery queries to supported wireless receivers and devices on
this PC (Logitech, listed Razer mice, Flydigi controllers, some wireless keyboards): at most every 5 minutes while the
widget is shown and every 30 minutes for the warnings, a device that did not answer somewhat sooner. The queries only read the level and change no setting of the device. **Ask
wireless receivers for battery levels** (**Akkustand von Funkempfängern abfragen**) in the widget's settings turns them
off. Nothing about this leaves the PC.

**The last seconds as a clip.** Only if you switch on **Keep the last seconds ready** (**Letzte Sekunden bereithalten**) for the
**Capture** card (**Aufnahme**) or the key **Last 30 s** (**Letzte 30 s**) of the Gaming or Discord view does EmberDeck keep the picture of one whole screen and the sound of the PC in memory, including
private windows and messages on that screen and voices from calls. The microphone is not recorded. With **Only in games** (**Nur in
Spielen**) that is for as long as the game runs, also while it is minimised, and up to two seconds longer. While seconds are being
kept, a sign stands in the menu bar on every page and leads to the switch; with the usage **Phone & tablet** (**Handy & Tablet**) alone
it stands at the top of the window. EmberDeck writes nothing to disk until you tap; Windows itself may move memory to its page file. Locking Windows,
sleep and switching users throw it away; only a clip you tapped for that could not be saved, for example because the drive is full, waits
for up to ten minutes, also over a lock, until you switch clips off on the PC. A saved clip is an ordinary video file in the folder you chose and stays there when
EmberDeck is uninstalled. EmberDeck uploads nothing; a folder that syncs with OneDrive is uploaded by Windows. The choice belongs
to this PC and is never part of a profile, so nobody else's file can switch it on. The first yes is always given at the PC; after
that a paired device with the right **PC controls** (**PC-Steuerung**) can switch it off and on again, with a Capture card on its
dashboard or, also without one, with the key of its Gaming or Discord view. Your profile only notes that you have used the key of the Gaming view on the PC; the note never travels
with a file, neither when you share a profile nor when you import one. If a file brings a clip key while you use none of your
own, a choice left on from earlier goes off, and the next tap asks you again.

Claude Code sessions (task title, project folder, shortened output, and of tasks started from EmberDeck what you and
Claude wrote, at most the last 60,000 characters) are only kept in memory; Codex tasks started from EmberDeck are kept in
`codex-managed.json` (see above). When you open a Codex conversation, EmberDeck reads it from Codex and stores nothing of it. Discord messages, news entries, prices, Steam friends and
Spotify lists are only kept in memory as well. The text of **Notes** and **Checklist** widgets, feed addresses,
watched symbols, GitHub repository names and games you added by hand are widget settings: they are part of
`profile.json`, its backups and a profile export. Pictures in a picture frame stay where they are; EmberDeck shows them
only to its own interface, only from the folders and files you chose.

The setup writes a log of its own only when an optional step or a clean-up fails: `EmberDeck-Setup-errors-<time>.log`
in the Windows temp folder (`%TEMP%`), one line per failure with the time, the step, the error type and its code, no
messages, paths or names. Inno Setup's own log (`Setup Log <date>.txt`, same folder) names the installation folder.

Codex and Claude Code sign in themselves. EmberDeck only starts that when you click: it opens the OpenAI page Codex names,
or a window with Claude Code's own sign-in, and never sees or stores a password, key or token. The one-time code Codex
can use instead is only shown on the panel; it is in no file, log, report, phone or tablet.

Outside its folder EmberDeck writes in these cases:

- `%USERPROFILE%\.claude\settings.json`: hooks and status line for the Claude Code display (only if you switch it on: **Settings →
  AI agents → Show conversations here**).
  A backup is made first (`settings.json.emberdeck-<time>.bak`; only the three newest are kept, because the file can
  hold credentials); switching it off removes only EmberDeck's entries. Only if you switch on **Answer
  approvals here** (off by default) is one more hook added: it sends the session
  ID, project folder, tool name and the tool's input (for example the command) of a permission request to EmberDeck on
  this PC, through a pipe only your Windows account can open. Such a request is kept in `pending-requests.json` like
  any other approval; nothing else from Claude (no transcript, no prompt) is passed on.
- Windows autostart (`HKCU\…\Run`), while **Start with Windows** (**Mit Windows starten**) is on. On the last page of a new
  installation its box is ticked in advance and takes effect with **Done** (**Fertig**), for the signed-in person only;
  take the tick out, or switch it off later in the settings. An update, a repair, a silent installation and a new
  installation over data you kept never switch it on.
- Installation for all users: the EmberDeck service (LocalSystem). It reads the CPU temperature and, while EmberDeck
  asks for it, counts the frames per second of running programs from Windows graphics events. It passes only process
  numbers and frame counts to signed-in users over a local connection; nothing leaves the PC.
- Only with the optional phone and tablet display: the Windows Firewall rule **EmberDeck Remote Display** (TCP port
  `47823` or the port in use instead, private profile, local subnet only, EmberDeck's program only). EmberDeck creates it
  after **Allow** (**Freigeben**) and a Windows prompt; the installer creates it when you install for all users and
  choose a phone or tablet. Uninstalling removes it (see [below](#phone-and-tablet-optional-local-server)).

## Connections to the outside

| Destination | When | What is sent |
| --- | --- | --- |
| `1.1.1.1` (Cloudflare, ICMP ping; changeable under Settings → Appearance → Formats → **Ping target** to `8.8.8.8`, `9.9.9.9` or an IP address of your own) and your router | Every 5 seconds, only while a ping is on screen (the **Network** widget, the ping on the Gaming view or a built widget with a ping value); otherwise never | An empty ping, to measure latency and packet loss |
| `speed.cloudflare.com` (Cloudflare's speed test endpoints) | Only when you start a speed test with the test provider **Cloudflare** (the default) in the network detail view (**Start speed test**, **Speedtest starten**) on the PC or from a phone or tablet that may control; never by itself or on a schedule. On a connection Windows counts as metered EmberDeck asks first | Small requests for the latency, then downloads and uploads of filler data (the limit follows the measured speed: about 50 MB down and 25 MB up on slower lines, up to about 250 MB down and 100 MB up on fast ones, so at most about 350 MB; often less, as the test stops once the speed is steady). Cloudflare sees your IP address and the measurement, and its answers name your approximate location; EmberDeck does not read or keep that, and keeps only the result ([stored](#what-is-stored-on-your-pc)). Public addresses only, no cookies, no compression |
| `fra.speedtest.clouvider.net` (a public LibreSpeed server in Frankfurt, run by the hosting company Clouvider) | Only when you chose **LibreSpeed** under **Test provider** (**Messdienst**) yourself and then start a test, on the PC or from a phone or tablet that may control. The choice lasts until EmberDeck is closed; EmberDeck never switches to this server by itself, also not when Cloudflare refuses a test | The same small requests and filler data as above, with the same limit (at most about 350 MB). Clouvider sees the PC's IP address, the time and the amount of data. EmberDeck asks the server for nothing else (no look-up of your address or provider, no list of servers, no telemetry) and does not send it the result. HTTPS, public addresses only, no redirects, no cookies, no compression |
| Your Home Assistant instance | Home Assistant connected | Token, state and event queries, switching entities. Plain text if you use an `http://` address on your local network (the app warns about it); public `http://` addresses are refused. With `https://` and Home Assistant's own certificate, the token is sent only after you confirmed that certificate's fingerprint; **Check certificate** only reads the certificate and sends nothing |
| `api.open-meteo.com`, `geocoding-api.open-meteo.com` | Weather widget with a location | The chosen place or coordinates |
| `discord.com` (OAuth) and the Discord desktop app (local pipe) | Discord set up | Client ID and secret to get access; commands go only to Discord on your PC. EmberDeck also asks the Discord app for your server list, only to see on your PC whether you are already on the EmberDeck community server; the profile keeps just that the invitation is done |
| `cdn.discordapp.com` | Discord icons and avatars | Requests for public images |
| `cdn.cloudflare.steamstatic.com` | Game library with Steam games | Steam app IDs, to fetch public cover images |
| `cdn1.epicgames.com`, `cdn2.unrealengine.com` (Epic's picture servers) | Game library and running game with games from the Epic Games launcher, once per game for which no picture is stored yet | Requests for the public cover and wide picture whose addresses the launcher keeps in its own files on this PC; no account, no key, no cookies. Epic's servers see your IP address and which pictures are asked for. The pictures stay on this PC |
| `www.steamgriddb.com` and its image servers | Game library and running game, only with your own key, for games without a stored picture | Your SteamGridDB key with the titles of games from other launchers (search), their SteamGridDB IDs, and the app IDs of Steam games for which neither Steam's local cache nor Steam's image server has a picture. Pictures that were found stay on this PC |
| Anthropic, through the installed Claude Code CLI | Claude Code signed in: when you refresh the limits, and only with **Refresh the limits automatically** switched on (off by default) every 15 minutes while a limits or agent widget, the **Development** view or the AI Center is open | A minimal request (".", small model, no tools) only to refresh the usage display; tasks you start yourself with your text |
| Microsoft's package source for winget and the addresses it names (OpenAI's releases on GitHub, `downloads.claude.ai`) | Only when you let EmberDeck install Codex or Claude Code: Windows' package manager then runs in a window of its own | What winget sends for every installation; EmberDeck adds nothing |
| `auth.openai.com`, `chatgpt.com` in your browser, or Claude Code's sign-in page | Only when you click to sign in to Codex or Claude Code; the sign-in belongs to that program, not to EmberDeck | What you enter on that page; EmberDeck sees none of it |
| Codex, through the installed CLI's local app server | Codex installed and signed in: on start, on **Refresh**, and every minute only while an agent or limits widget, the **Development** view or the AI Center is on screen or an own task runs | The same as normal Codex use |
| `api.github.com` | Every 30 minutes while EmberDeck runs, and when you tap **Check now** ([update check](#update-check)) | A request for the latest release of `morty8170/EmberDeck`; the request shows the EmberDeck version (`User-Agent: EmberDeck/<version>`) and, like every connection, your IP address |
| `github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com` | As soon as the update check finds a newer version: by itself in the background, in both update modes (**Automatic** and **Manual**); again on **Update now** if the background download failed. Never in copies with their own data folder | Download of the release's silent installer, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig` |
| `emberdeck-stats.emsoc-afcd4d.workers.dev` (a Cloudflare Worker run by the EmberDeck project): `/v1/ping`, `/v1/forget` | Only while the anonymous usage numbers are switched on (**Send anonymous usage numbers**, **Anonyme Nutzungszahlen senden**): about 1 minute after start or after switching on, then every 30 minutes while EmberDeck runs; once more when you switch them off ([details](#anonymous-usage-numbers)) | A random installation ID and the EmberDeck version, nothing else; when you switch them off only the ID with the request to delete its entry. Like every connection it shows your IP address to Cloudflare in transit |
| `emberdeck-stats.emsoc-afcd4d.workers.dev/v1/community` | Whether the usage numbers are on or off: while EmberDeck's question about them or **Settings → Help & info** is on screen; at most every 5 minutes (after a failure every minute) | Nothing about you: a plain request for the [community totals](#the-community-numbers), without ID, cookies or version (user agent `EmberDeck`); like every connection it shows your IP address to Cloudflare in transit |
| `api.github.com`, `github.com`, `avatars.githubusercontent.com` | A **GitHub** widget is shown, or you use **Report a bug or request a feature** | Requests for the repositories you entered (with your token, if you stored one). An issue is only created after your preview and confirmation; without a token GitHub's form opens in your browser |
| The feed addresses you entered, and the picture addresses in their entries | A **News** widget is shown (pictures only with **Preview pictures**) | Plain requests for the feeds and pictures. Addresses that come from a feed are never allowed to reach your local network |
| `api.coingecko.com`, `api.twelvedata.com` | A **Markets** widget is shown, and once when you save a key with **Save and check** | The watched symbols and the currency; your keys, if you stored them. Saving a key sends one test request with only that key |
| `api.steampowered.com`, Steam's avatar servers | A **Steam friends** widget is shown, or the game library with a Steam key | Your Web API key and SteamID, to read your friends list and owned games |
| `accounts.spotify.com`, `api.spotify.com`, Spotify's image servers | Spotify connected, and while a media view on the PC, a phone or a tablet shows Spotify or the Spotify library is open; a phone or tablet that opens a media view also asks once whether the account answers | Sign-in (PKCE), your access token and the requests for what is playing, its large cover, whether it is among your liked songs and what comes next, and for the library, search or device you use. During sign-in only, EmberDeck listens on `127.0.0.1:43819` on your PC |
| Discord desktop app (local pipe) | **Discord text channels** switched on and the card open | Requests for servers, channels and messages; nothing is sent to Discord's servers by EmberDeck except getting access as above |
| `dl.google.com` (Google's Android SDK repository) | Only when you tap **Load the Android tool** (**Android-Werkzeug laden**) or **Update the tool** (**Werkzeug aktualisieren**) under **Settings → Phone & tablet → Over USB (Android)** (**Einstellungen → Handy & Tablet → Per USB (Android)**) or **Download** (**Jetzt laden**) in **Pair a device** (**Gerät koppeln**), or allow the USB connection in either place yourself while no `adb` is found; never by itself (that the switch is on from the start loads nothing), never while the switch is off | Download of Google's repository list and the Android SDK Platform-Tools for Windows (about 8 MB; size, checksum and Google's signature checked). Like every connection it shows your IP address; nothing about you or your devices is sent |
| **Incoming:** paired phones and tablets on your own network, to TCP port `47823` (or the one in use instead) on this PC | Only with the optional phone and tablet display turned on, while the network is Private | The data the device is allowed to show and the commands it is allowed to give, as described [below](#phone-and-tablet-optional-local-server); unencrypted (HTTP). Nothing goes to the internet |
| **Incoming over your private VPN:** your own devices in your Tailscale network, to the same TCP port on this PC's address in that network | Only with the optional [remote access](remote-access.md) on (**Reachable on the road too**, **Auch unterwegs erreichbar**, off by default) and its own firewall rule created | The same as for the phone and tablet display over Wi-Fi; HTTP inside the VPN, which encrypts it. EmberDeck itself makes no connection to Tailscale |
| **Local only:** `127.0.0.1:47823` (USB mode) and the `adb` server at `127.0.0.1:5037` | Only with the optional phone and tablet display turned on and **Allow the USB connection** on (it is on unless you switch it off): a second listener on this PC's own loopback address for the phone on the cable (through `adb reverse`), whatever Windows calls the network, and, if an `adb` is found on this PC, the `adb` server that EmberDeck starts if none runs | Nothing leaves the PC: the phone's requests come through the USB cable. Other programs on this PC can reach both addresses; the listener still needs a paired device's key or a pairing you confirm on the PC |
| `go.microsoft.com` | Setup only, if WebView2 is missing and you choose to install it | Download of Microsoft's installer |
| `github.com` (release of `namazso/PawnIO.Setup`) | Setup "for all users" on PCs with an Intel or AMD Ryzen processor only, if the CPU temperature driver is missing (on by default; you can switch it off under **Options**) | Download of the official PawnIO installer (version 2.2.0, checksum and signature verified) |

## Phone and tablet (optional local server)

This is off by default. When you turn it on (in the setup or under **Settings → Phone & tablet**), EmberDeck listens
for connections from your own home network. It is described in [Phone and tablet display](phone-and-tablet.md).

- **Where it listens:** on one private address of a real network adapter (never a VPN or virtual adapter) and one port
  (default `47823`), only while Windows calls that network **Private**; it stops within 5 seconds otherwise. When the
  PC gets a new address, the server moves to it and the settings say that iPhone and iPad need a new icon and pairing again and an Android phone needs the cable once. A Windows
  Firewall rule named **EmberDeck Remote Display** allows that TCP port for the private profile and the local subnet
  only, for EmberDeck's program. EmberDeck creates it after you confirm (or the installer, for all users, if you chose
  a phone or tablet).
- **The page in the browser:** the browser of a phone or tablet may keep EmberDeck's page (its start page, scripts and
  manifest, none of your data). It is meant to let the icon open while the PC is off. A photo of the pairing code is
  read on the device and never sent.
- **No encryption:** the connection is plain HTTP on your home network, also when a phone uses the slower HTTP
  connection instead of the live one (Safari). Pairing and every command are signed, but the content that the phone
  shows can be read by anyone who can read your Wi-Fi traffic.
- **What goes to a device:** a device gets only what it is shown, as a fixed list of allowed data (an allowlist, not a
  copy of EmberDeck's state), cut by the **data areas** you allow for that device (system, media, weather, games, smart
  home, AI agents, calendar, notes, photos, notifications, Discord voice channel, Steam friends, windows). Settings,
  credentials, tokens, file paths and the profile itself are never sent. AI agents appear as their state, the number of
  their sessions, the times they worked or waited in the last two hours with how each ended (never which task it was) and
  their 5-hour and weekly limits (never plan, credits or account); the open requests of an agent
  (command, file or address, reason, project folder) only go to a device with the right **AI approvals**. **Discord voice
  channel** sends the people in the PC's call, the name and logo of the server the call is on (also when it is none of your
  favourites) and, for another voice channel this device was given, who sits in it: name,
  picture, muted or deafened; together with **Media** also which of the PC's microphones Discord uses, as a stand-in and
  without its name. Your other Discord
  servers (name and picture) and the voice channels and stages of a server you open (name) only go to a device with the
  right **Control Discord** and the data area **Discord voice channel**, when you look for a channel there; Discord's
  own ids, text channels, topics and messages never do. **Notifications** sends title, text and source of EmberDeck's
  notifications only together with the source's own data area; notices from Windows and EmberDeck itself, texts with a
  path, an address or a token, and every picture stay on the PC. With it the device's Standby view also learns when the
  kitchen timers that run on the PC end and how long they are, never their name (timers on the device's own pages come
  without this area, as before). **Steam friends** sends who is online and what they
  play, with the favourites; **Windows** sends the titles of open windows for a window switcher on the device's
  dashboard and, only together with **System** and while a hardware detail view is open, the names of the programs with
  the most processor, memory and graphics load (program names tell what someone does, like window titles). **Media**
  includes the players that are open in Windows, known music apps by name, so that you can choose one on the device,
  and the programs in the audio mixer: name, icon, volume and whether they were heard just now, and the names of
  those you chose to keep in a mixer or away from it, but never that a program uses the microphone, and which one is your
  game only together with **Games**. Monitors,
  windows, requests and Discord's servers and channels are named only by stand-ins that only that session can use.
  Pictures such as album covers and game art are served through addresses that only that session can use. **By default a
  new device gets every data area** (you can turn off **All data areas** in the installer and the pairing dialog; then
  it gets system, media, weather, games, smart home and AI agents, or the areas you set as the default; in the setup and
  the settings each area has its own switch). Videos and web wallpapers are not sent.
- **System data area:** model names of processor, graphics card, memory and drives, the RAM and video memory in use, drive letters and
  the kind of network connection (Wi-Fi or cable) are sent. Sensor ids keep their structure of fixed words and small
  numbers (for example `/gpu-nvidia/0/load/0`), so the hardware card can tell processor, graphics card and memory
  apart; a device path or drive letter in a sensor id is replaced by a random stand-in. The hardware detail views also
  send the last hour of the hardware values (that of a game's frame rate only together with **Games**), the speed test's
  progress and its stored results (time, rates, ping, cable, Wi-Fi or mobile). Names you gave your drives, the
  name of your network connection (Wi-Fi name) and the names of battery devices (often Bluetooth names) are never sent;
  the batteries card on a device names them by their kind (mouse, keyboard, headset, controller …).
- **What a device may do:** by default everything, unless you choose less in the installer, the setup or the pairing
  dialog; set and changed only on the PC (**Phone & tablet → device → Settings → Rights**, and **Settings → Phone &
  tablet → Default rights for new devices**). The rights: **Control** (**Bedienen**: music including Spotify, volume and
  mute, the audio device, the sleep timer, starting and cancelling the PC's speed test, adding and ticking off tasks and
  adding notes where the data area notes is on, and lights, switches, input switches, fans, covers and media players in
  Home Assistant), **Home Assistant scripts and scenes**, **Start programs and shortcuts** (every kind of saved shortcut
  tile, built widgets, games, music apps, Steam), **PC actions** (lock, displays off, sleep, hibernate, sign out,
  restart, shut down), **PC controls** (monitor brightness, do not disturb, power plan, OLED protection, kitchen timer,
  bringing windows to the front, HDR, capture), **Control Discord** (microphone, sound, muting a person in the call for the PC only, looking through your servers and their voice channels, joining or leaving one, saving and removing favourite voice
  channels), **AI approvals** (allowing or declining requests of Claude Code and Codex) and **Send files to the PC** (photos
  and other files, only into a folder of their own). Whether the PC shows a phone's notifications is none of these: a
  switch of its own per device, off until you turn it on, in no default and never switched on by an update. Without **Control** a device
  only looks (**View only**, **Nur ansehen**). The PC shows no Windows notification for what a device does, not even
  when it switches the microphone on. Starts, PC actions, PC controls (the brightness slider and the timer's **One more
  minute** button bundled within 30 seconds), Discord actions, answers to AI requests, new tasks, ticks and notes,
  switching a microphone on, and built-widget blocks that switch an audio profile, the microphone, the sleep timer or
  smart home leave a line in the local `emberdeck.log` instead, with a shortened random device id and never a name or a
  text; music, volume, muting, the audio device, looking through Discord's servers and channels, and the sleep timer and
  smart home from their own widgets leave none. If a device should not do something, take that right away from it or
  remove it on the PC. Over Wi-Fi these commands travel unencrypted like everything else there. The first start of the
  version that brought these rights gave every paired device all of them once and said so; **Send files to the PC** came
  later and went only to devices that were allowed everything. Never from a device:
  settings, anything else in the profile, credentials, updates (apart from installing one the PC has ready), files (apart
  from sending some with that right), pairing and rights; no thermostats, locks, alarms or cameras.
- **What a phone sends:** files go only into one folder on this PC (`Downloads\EmberDeck` unless you choose another), marked
  as coming from outside, and stay there until you delete them; EmberDeck opens none. The small pictures the card **From your
  phone** (**Vom Handy**) shows are made in memory while a card shows them. A phone's notifications are kept in memory only,
  at most 32 per phone for at most 24 hours: never on disk, in a log, a problem report, an export or on another device. While
  Windows is locked, or its state is not known, the card shows only app names and numbers. They are gone when you
  close EmberDeck, take the right away, remove the device or switch the phone and tablet display off.
- **The device's own rights:** when it connects, a device is told its own name as stored on the PC and what it may
  do (its rights and data areas), so it can show them in its sheet and say where on the PC something refused is
  allowed. Nothing about other devices. Over Wi-Fi the name can be read like everything
  else there, so a device name without your real name is a good idea.
- **What is stored where:** the server's settings in `remote.json` and the paired devices in `remote-devices.bin`
  (Windows DPAPI, see the table above); both are only in your data folder. Layouts per device (hidden widgets,
  arrangement, own pages, text size and standby settings; no secrets) are part of `profile.json` and may appear in a
  profile export. The phone itself keeps the key of its own pairing in the browser storage of that page, or in the
  EmberDeck app's own storage, so that it can reconnect (anyone who uses that phone can use the pairing until you remove
  the device on the PC), and there also what you switch off in its menu; your PC's settings are not stored there. While you send files to the PC, the page reads only
  what you picked. Until everything has arrived, or its tab is closed, it keeps in case it is loaded anew: a random number
  for the unfinished file, how many files there are and how many have arrived, and of each arrived one its size and a short
  checksum, never a name or a part of the file. The installer leaves its rights choice in your
  Windows registry (`HKCU\Software\EmberDeck`, value `DeviceRights`, a list of words) until EmberDeck's first start
  takes it over and removes it. Nothing about this is sent to the internet.
- **The EmberDeck app (Android, optional):** the app collects nothing and talks only to your PC: it loads nothing but
  EmberDeck's own page (over the cable `127.0.0.1`, over Wi-Fi a private address of your PC). It asks Android only for
  the network and its state. The WebView's Safe Browsing lookups (which would send the PC's address to Google) and its
  usage metrics are switched off. On the phone it keeps the PC's port and Wi-Fi address, the device's pairing key and a
  few state markers (a cable gap, the time of its last restart) in its own app storage, never backed up to the cloud and
  never moved to another phone; up to five of its own error codes with their time are kept in memory only. When it signs
  in, it tells the PC its own version and the main version of the Android System WebView (EmberDeck uses them to say
  when the app needs its update, and **Report a problem** names them; they are never used for rights). EmberDeck
  installs and updates it only over the USB cable with `adb`; the app file ships with EmberDeck and is checked against a
  checksum built into EmberDeck before every installation. Device serial numbers and models stay on the PC. It reads
  notifications only if you allow it in the app and in Android; then it keeps your choice of apps, the PC's addresses
  and a key of its own that follows from the pairing key, never the text of a notification. It reads files only when you
  choose or share them, and keeps none.
- **Problem report:** its section **Phone & tablet** holds only fixed words and counts, for example the usage, on or
  off, the kind of binding (none, home network, loopback), state and reason, firewall rule, network category, whether
  the address changed, the USB and `adb` state, where `adb` was found (chosen folder, EmberDeck's download, Android SDK,
  an installation or `PATH`, never the folder itself), whether the forwarding is active, USB devices per state, devices
  per right, connected devices (secure and insecure) and how many device layouts show the PC's pages or an arrangement
  of their own, plus the connection diagnosis: how often the server refused a request per fixed reason code, the last
  refusal (code, kind of request, listener, how long ago), how long ago each listener served the page, the state of the
  last opening over USB, the result of each automatic check (id, state, code and fixed detail words) and the phones'
  start reports (code, stage, how long ago; a phone only as "device 1", "device 2"), and for the EmberDeck app its state
  on the cable, the app and WebView versions and its codes; never addresses, hosts, ports, adapter or device names,
  serial numbers, models, paths, pairing codes or layout names.
- **Router:** never forward the port in your router. EmberDeck never opens router ports itself (no UPnP).
- **Remote access over a private VPN (optional, off by default):** with **Reachable on the road too** (**Auch unterwegs
  erreichbar**) under **Settings → Phone & tablet → On the road** and its firewall rule **EmberDeck Remote Access (VPN)**
  (only TCP to EmberDeck's port, only for EmberDeck's program, only addresses of the Tailscale network), EmberDeck
  listens a third time, on this PC's address in your Tailscale network. It finds that address in Windows' list of
  network adapters; it never installs, starts or asks Tailscale and sends nothing to Tailscale. It tells your paired
  devices that address (and the Tailscale name, if you entered one) over their signed-in connection. While the remote access
  runs, the security rules of EmberDeck's start page on your Wi-Fi name it too, because the browser asks for it there;
  whoever is on your Wi-Fi can read it, but it can be reached only inside your Tailscale network and is worth nothing without
  a paired device. Devices that connect this way get the same data and rights as over Wi-Fi ([remote
  access](remote-access.md)). `remote.json` keeps
  the switch and, only if you enter it, the PC's Tailscale name (`….ts.net`). The EmberDeck app keeps the address for on
  the road beside its Wi-Fi address, and so does a paired page in a browser, in that page's storage beside its pairing key,
  until you turn the remote access off. The page the browser keeps opens away from home, too; it holds none of your
  data. If the PC is updated while the phone is on the road, the page
  opens at the VPN address with a one-time handover, which lives in the address for a moment and is removed at once, and
  keeps a separate credential of the same device there. The problem report holds only states and yes/no flags for all
  this, never the address or the name.
- **Over USB (Android):** **Allow the USB connection** (**USB-Verbindung erlauben**) is on unless you switch it off, and
  works only while the phone and tablet display is on (never with the second screen alone). Without another click
  EmberDeck then looks for `adb` (Google's tool) on this PC, asks it every 3 seconds which phones are on the cable,
  forwards the `127.0.0.1` of a phone that has allowed USB debugging for this PC to this PC over the cable (reachable on
  the phone itself only) and updates an older EmberDeck app it finds there (**Update the app automatically**). Only
  after your click it loads `adb` from Google or opens the EmberDeck app on the phone (opening it hands the app the PC's
  port, its private Wi-Fi address and a one-time pairing code). It installs the app for the first time only while you
  pair an Android device or after your click, and starts an app that was open again after its update, without an address
  or a code. An app that is paired already gets a new Wi-Fi address of the PC by itself while it is open on the cable,
  without a code; the address last given is kept in `remote-devices.bin`. For this EmberDeck listens a second time, on
  `127.0.0.1` and the same port, whatever Windows calls the network (no firewall rule is needed for it), and starts the
  `adb` server on `127.0.0.1:5037` if none runs. When the USB mode ends, the forwarding is removed, the listener stops
  and an `adb` server EmberDeck started is ended (one of another tool keeps running). If no `adb` is found, nothing is
  loaded until you ask for it (the button, or switching the option on yourself): then Google's Platform-Tools go into
  the data folder (`tools\platform-tools`), checked and pinned by their SHA-256 checksums in `remote.json`. Device
  serial numbers and models stay on this PC (they are shown in the settings, never logged or sent anywhere).
- **Uninstalling:** the pairing data (`remote-devices.bin`, also a damaged copy set aside and an unfinished write) and
  the whole folder of the downloaded Android tools (`tools`) are always removed; layouts only if you also choose to
  delete the data. The firewall rule (and the remote access's VPN rule, if you created it) is removed as well; for an installation **Just for me** Windows asks for
  permission first, and if you decline, a message says that the rule stays and where to remove it. The EmberDeck app
  stays on the phone; remove it there like any app (its pairing goes with it).

## Update check

EmberDeck asks GitHub for its latest stable release shortly after it starts and then every 30 minutes. The request
goes to `api.github.com` and contains no profile data, no usage data and no identifier; GitHub sees your IP address and
the EmberDeck version. Test copies with their own data folder only check when you tap **Check now**.
The update check cannot be switched off (the update mode **Off** was removed in 0.32.0; profiles that had it now use
**Manual**). If you do not want EmberDeck to contact GitHub, block it in your firewall.

As soon as a newer version is known, EmberDeck downloads its installer, checksum list and signature in the background
and checks them, in both update modes. In **Automatic** (default) it is then installed at the earliest 30 minutes after
its release, after a 60-second countdown that you can postpone; in **Manual** the notice **Update available** appears at
every start and nothing is installed until you tap **Update now**, or **Install now** on a phone or tablet with the
right **PC actions**. The device learns only the version and whether it is ready, from your PC. A failed background
download is retried after 30 minutes, then less often (up to every 4 hours), without a message. Copies with their own
data folder download nothing. EmberDeck installs an update only if the checksum list carries a valid signature from an
EmberDeck release key built into the app and the installer matches its checksum (checked after the download and again
right before it runs). After a failed check it asks again after 30 minutes, then less often. The downloaded installer,
its checksum list and a small note of which version an update was meant to install (`attempt.json`) stay in
`%LOCALAPPDATA%\EmberDeck\updates` until the update has arrived; nothing from it is sent.

## Anonymous usage numbers

The project would like to know how many installations are in use and which versions still run. While the usage numbers
are switched on, EmberDeck sends a random installation ID and its version for that. **On the last page of a new
installation their box is ticked in advance. If you do not want them, take the tick out: nothing is sent before you press
Done (Fertig).** You switch them off later under **Settings → Help & info → Usage numbers** (**Einstellungen → Hilfe &
Info → Nutzungszahlen**). Without a decision nothing is sent and no installation ID exists. The exact words EmberDeck
shows are kept in [Texts about the usage numbers](usage-consent-text.md).

"Anonymous" describes what the project gets to see: totals, never a single installation. The installation ID itself
is pseudonymous rather than anonymous, because it lets the counting service recognise the same installation; this page
therefore treats it as personal data.

### Where it is decided

- **In the installer:** the last page of a new installation shows three boxes, all ticked in advance: start and set
  EmberDeck up now, start it with Windows, and **Send anonymous usage numbers** (**Anonyme Nutzungszahlen senden**) with
  **Details** beside it. **Done** (**Fertig**) records what the box shows: ticked is on, not ticked is off. Closing the
  window records nothing. The box is not there for an update or a repair, and not for a new installation over data you
  kept: a decision that exists is never changed. A silent installation decides nothing. Installers up to 0.36.1 asked
  **Support EmberDeck** (**Unterstütze EmberDeck**) with two equal buttons and nothing preselected; those answers stay.
- **Once in EmberDeck,** as the question **Support EmberDeck** with the two equal buttons **No, thanks** (**Nein, danke**)
  and **Yes, happy to support** (**Ja, gerne unterstützen**), nothing preselected, when there is no decision yet: after the
  update from 0.32.0, after a silent installation, or when the installer's page was closed. It comes after the first-run
  setup and its tour, before **New in EmberDeck**, and ends only with an answer (closing EmberDeck keeps it for the next
  start). It never holds back an update.
- **0.32.0 counted automatically** unless it was switched off. That is not taken as consent: those installations are
  asked too, and the question says that nothing is sent until you decide. If you had switched the usage numbers off in
  0.32.0, that counts as **No** and you are not asked again.
- **Once more in 0.33.1** for whoever chose **No, thanks** in 0.33.0, in the question or on the installer's page: the
  same question comes once right after the update. Nothing is sent before a **Yes**, and after this answer EmberDeck
  does not ask again. Whoever agreed, or switched the usage numbers off in the settings or in 0.32.0, is not asked.
- **Never** in the first-run setup, on phones and tablets, or in copies that never send: portable copies, `--data-dir`
  test and showcase copies, Debug builds.
- **Any time later** under **Settings → Help & info → Usage numbers** (**Einstellungen → Hilfe & Info →
  Nutzungszahlen**): the switch **Send anonymous usage numbers** (**Anonyme Nutzungszahlen senden**). The
  section also shows where things stand, the community numbers and **More about privacy** (**Mehr zum Datenschutz**).

### What is sent while they are on

- **Two fields, nothing else:** about 1 minute after start (or after switching on) and then every 30 minutes while
  EmberDeck runs, one `POST` to `https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/ping` with a random installation
  ID and the EmberDeck version. No names, paths, hardware, widgets, games, settings or other usage data, no cookies.
  Like every EmberDeck request it carries the user agent `EmberDeck/<version> (+https://github.com/morty8170/EmberDeck)`.
- **The installation ID:** 16 random bytes (32 hexadecimal characters) in the file `usage-id` in the data folder,
  created at the first message. It is not derived from your hardware, your Windows account, the network or anything else.
- **Offline or blocked:** no error is shown; EmberDeck tries again 2 minutes later (after a refusal by the service only
  at the regular 30 minutes).
- Phones, tablets and the EmberDeck app for Android send nothing.

### The community numbers

The question in EmberDeck and the settings show how many installations take part: active in the last 30 days, and online
right now (active in the last 40 minutes) or, if nobody is, active in the last 7 days. Only installations that send usage
numbers are counted. EmberDeck fetches these totals with a plain `GET` to `…/v1/community`, whether the usage numbers are
on or off: no ID, no cookies, a user agent of just `EmberDeck` without the version, and looking at them counts nothing. The
service refreshes the totals every 5 minutes, and EmberDeck keeps them for 5 minutes. Without a connection a calm line says
they cannot be reached. The installer does not fetch them.

### Changing your mind

Switch **Send anonymous usage numbers** off at any time. EmberDeck then stops at once (a message on its way is
cancelled), deletes `usage-id` and asks the counting service once to delete this installation's entry (a `POST` to
`…/v1/forget` with the ID). If that request does not arrive (offline, or an older service), the entry expires 31 days
after its last message. Switching on again later starts with a new ID. Messages sent before that are not taken back.

### Where your decision is kept

In the file `usage-consent` in the data folder, never in your profile: on or off, the version of the text you saw, when it
was decided (UTC), where (installer, question, settings, or switched off in 0.32.0) and the EmberDeck version that showed
it. This is the record of how the decision came about: a yes from the installer's box, which is ticked in advance, says so
(`source=setup-preselected`), so it can always be told from a yes somebody gave. Because it is not part of the profile,
switching or importing a profile or restoring a backup can never switch the usage numbers on; the old profile field
`usageStats` of 0.32.0 is removed from profiles. If the decision file is damaged, nothing is sent and EmberDeck does not ask by itself; the
switch in the settings records a new decision.

After **Yes, happy to support** in EmberDeck's question a thank-you page offers **Go to the Discord server** (**Zum
Discord-Server**). It only opens the invite link in your browser or Discord app (Discord's own privacy policy applies
there); EmberDeck sends nothing about it. Installers up to 0.36.1 offered the same and left the value `Community` =
`joined` under `HKCU\Software\EmberDeck`; EmberDeck's first start still takes such a value over and removes it.

### Counting service and Cloudflare

- **The counting service** is a small Cloudflare Worker run by the EmberDeck project. It stores a salted SHA-256 hash
  of the ID (not the ID itself), the version and when that installation was last seen, nothing else. EmberDeck stores
  no IP addresses; Workers Logs and Logpush are switched off for the worker.
- **Cloudflare** (Cloudflare, Inc.) runs the worker as a processor under its Data Processing Addendum; transfers to
  the US rely on the EU-US Data Privacy Framework and Standard Contractual Clauses. As with every connection, Cloudflare
  processes your IP address in transit and, for `/v1/ping` and `/v1/forget`, briefly as the key of a rate limit
  against abuse (a 60-second window, kept in memory). For the security of its network Cloudflare also processes
  connection data under its own [privacy policy](https://www.cloudflare.com/privacypolicy/).
- **What is published:** only totals (active installations right now, in the last 24 hours, 7 and 30 days; the
  project also sees which versions run). No single installation can be seen in them.

### Responsibility, legal basis and your rights

- **Responsible:** the maintainer of EmberDeck, a private, non-commercial open-source project (GitHub account
  `morty8170`). Questions about privacy: [open an issue](../../../issues/new/choose).
- **Legal basis:** where you switch the usage numbers on yourself, with **Yes, happy to support** or with the switch in the
  settings, your consent (Art. 6(1)(a) GDPR, and §25(1) TDDDG for storing and reading the ID on your PC) for the
  installation ID and the messages. On the installer's last page the box is ticked in advance: whoever leaves it so and
  presses **Done** did not tick it, and this page does not call that consent. Fetching the community numbers does not
  access your device; the IP address that every connection carries is processed only in transit, based on the legitimate
  interest in showing the totals (Art. 6(1)(f) GDPR).
- **Your rights:** you can switch the usage numbers off at any time (see above), and you have the rights of access, erasure,
  restriction and, where it applies, objection, and may complain to a data protection supervisory authority. The project only holds
  a hash and cannot find your entry without your ID; switching the usage numbers off sends the ID with the deletion
  request, which is the quickest way to have it deleted.

| What | Where | How long |
| --- | --- | --- |
| `usage-id` | Your PC | From the first message until you switch the usage numbers off or delete the data folder |
| `usage-consent` | Your PC | Until you delete the data folder; a new decision replaces it |
| Hash of the ID, version, time of the last message | Counting service | 31 days after the last message (a daily clean-up), or until your request to delete it, sent when you switch them off, reaches the service |
| IP address | Cloudflare | In transit; as rate-limit key for 60 seconds in memory; Cloudflare's own security processing under its policy |
| Community totals | Counting service, EmberDeck | No personal data; refreshed every 5 minutes |

**Deleting it all:** switch the usage numbers off first (that deletes `usage-id` and asks for the entry to be deleted),
then, if you like, uninstall with **Also delete settings, dashboards and saved credentials**, which removes
`usage-consent` with the data folder. Uninstalling without switching off leaves the service's entry until it expires.

## Export, diagnostics, deletion

- **Profile export:** layouts, appearance, shortcuts. Without tokens and without the Home Assistant connection. With
  **Leave out personal data** (default) also without weather location, monitor id, hotkeys, game processes, program
  paths, arguments and addresses of shortcuts, notes, checklists, picture folders (picture frame and the background of
  Standby), an own ping address, news feed addresses, GitHub
  repositories, Steam and Discord favourites, names and ids of the audio devices in audio profiles, battery devices
  chosen for a widget, the apps chosen for an audio mixer, Home Assistant entities (also in built widgets, widget templates and long-press actions), game
  library settings, an own background, and what the profile knows of you rather than of its look: how far the setup and the tours
  came, hints you put away, whether you have used the clip key of the Gaming view, whether Discord text channels are shown, whether the Claude limits
  refresh by themselves and how updates are installed; web addresses in built widgets, templates and long-press actions keep only
  scheme, host and path. A name EmberDeck gave a button after a folder, a file, a script, an audio device or a Home Assistant device becomes
  a general one ("Open a folder"). Names you gave yourself (pages, shortcuts, audio profiles) and the app names in audio profiles
  stay; while Home Assistant does not answer, all names of buttons for its devices become general ones. Switched off, the export is a complete copy of the profile with all of these.
  An import never takes the ones about you from a file: this PC keeps what you chose here. Only where this PC's own profile cannot be read does a file
  still say how far the setup came and how updates are installed; everything else of it starts switched off.
- **Report a problem** (*Problem melden*, Settings, and **Report a problem** in the tray icon's menu): only when you
  ask for it, saved as a text file in your **Downloads** folder and shown in Explorer; nothing is uploaded or sent.
  The preview shows exactly the text of the file. It is built from fixed fields (versions, states, counts, error types
  and codes, EmberDeck's own error and setting names), never from foreign texts such as error messages of Windows or
  other programs, event log texts or answers of Home Assistant and other services. Your Windows user name, the PC's and
  domain's name, your profile and OneDrive paths, your account's security id, the Home Assistant address, device, room
  and entity names and media, game and account names are replaced in every spelling; paths, web and network addresses,
  e-mail addresses and token-like strings are replaced as well, and a last check removes any line that still contains
  one of these values (the preview says how many). Times are relative ("12 min ago"), the creation time only to the
  hour. What you type yourself is checked the same way. The report also contains the suspected causes EmberDeck found,
  your last steps in EmberDeck (section, page number, view, never page names), counts of EmberDeck's crashes and hangs
  that Windows recorded (Application and System event logs, read only for EmberDeck.exe and only while a report is
  made or after an unexpected end: error code and the kind of the failing module, never messages or paths) and a
  two-second measurement of EmberDeck's processor and memory use. No memory dumps, raw logs, profiles or settings files.
- **Diagnostic report** (Security & compatibility): the same text report without questions. It includes the Windows protection state (Smart App Control, SmartScreen, code signature, which
  EmberDeck parts are blocked and when), without program or folder names, and for compatibility questions the Windows
  edition and build, the architecture, the makers of processor and graphics chip (makers only, no models or serial
  numbers) and whether touch is present and mapped to a monitor. The data folder appears only as its kind (default,
  portable or own folder); menu bar entries and Discord states only as EmberDeck's own values.
- **Security & compatibility check:** reads locally the Smart App Control state (Microsoft Defender status), the Code
  Integrity and service manager event logs for EmberDeck's own files and test-starts its own executables suspended. No
  connection, no administrator rights; it changes no Windows setting.
- **Delete the Home Assistant token:** Settings → Home Assistant → **Delete token and disconnect**.
- **Delete online service keys:** Settings → Integrations → Online services (optional) → **Remove** or **Disconnect
  and delete** on each card.
- **Uninstall:** the Claude Code hooks are always removed. The uninstaller asks whether to delete settings, dashboards
  and credentials too; if you agree, the data folder and EmberDeck's Windows credentials are removed. Otherwise (and
  for silent uninstalls) they stay for a later reinstall. An uninstaller that Windows runs with another administrator
  account's password cleans up that account's profile, not yours; **Settings → Help & info → Remove EmberDeck
  completely** does the cleanup as you and then starts the uninstaller; credentials and the data folder (if you chose
  so) are deleted only once EmberDeck is really removed. If you decline the Windows prompt, autostart and the Claude
  hooks come back and nothing is deleted. Two system changes stay on purpose (the confirmation in the app and the final
  message of the uninstaller name them): the PawnIO
  driver, if the setup installed it, and the membership of your account in the Windows group *Performance Log Users*,
  if you unlocked FPS. Leave the group under **Computer Management → Local Users and Groups** or with
  `Remove-LocalGroupMember -SID S-1-5-32-559 -Member <your account>` in PowerShell as administrator.

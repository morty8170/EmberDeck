# Known limitations and fixed bugs

## Open

| Priority | Finding | Effect / what is still missing |
| --- | --- | --- |
| Medium | OLED protection across two monitors and different scaling (DPI) only tried on one setup | Touch works on a real panel; other panels, scaling factors and monitor combinations are not checked yet |
| Medium | Claude Desktop does not provide status line data | Account limits, reset times and context come from the separately signed-in Claude Code CLI; without its data the values stay unavailable or old |
| Low | The limit forecast is a straight-line estimate, and there is no daily token statistic | It assumes the pace so far continues; no forecast in the first 5 % of a window, values older than 30 minutes are marked uncertain. A daily token count for Claude would need its transcripts, which EmberDeck deliberately does not read |
| Medium | Approvals of external Claude sessions (optional, off by default) not yet tried with a real Claude session | Hook, pipe, fallbacks and the script are tested with test pipes and a test settings file. Whether Claude shows its terminal dialog while the hook waits (and ends the hook when you answer there) is not checked live yet; in the worst case the terminal waits up to 2 minutes before asking. Codex sessions started outside EmberDeck cannot be answered on the panel |
| Medium | Interactive Claude Code CLI approvals not yet tried live | Observation, session isolation, the answer through the hook and the terminal start's argument passing are tested with test pipes; the actual way back of a permission request, and that Claude shows its own terminal dialog when EmberDeck gives no decision, still need a live check |
| Medium | Media transport actions not tried with every player | Media control uses Windows media sessions; players that do not report their controls cannot be controlled |
| Medium | Home Assistant not tried against a real installation in the published tests | The connection code is there and tested with fixtures; no smart home events are claimed as verified |
| Medium | MCP form/URL elicitation not fully supported | Only a visible decline or cancel; never accepted automatically |
| Medium | Discord voice features need your own Discord application | Without it, no voice, mute or participant status is shown; the pop-out is experimental. Discord officially reserves its local interface for approved applications and may suspend an own application (the Developer Portal shows why) |
| Low | Discord stream notification (someone starts "Go Live") not built | Checked: whether Discord reports stream starts over the local interface needs a live test; watching cannot be started from outside Discord, a stream window could only be moved and sized once opened, and only all of Discord can be muted |
| Low | Theme editor colours, the mixer app choice and the in-app update screen tried in the browser preview and the showcase | The update screen and the non-elevated restart after an update need a real update from 0.20.0 to a later version to be seen end to end |
| Medium | On Home pages the music island sits at the top centre, over widgets (for example the "Claude Code" title in the AI & development template, values in the system monitor) | On fixed views it was moved in 0.17; it can now be switched off (**Settings → Appearance → Audio island**). Idea: only show it when no widget is at the top centre, or as part of the menu bar |
| Medium | Touching the deck no longer moves the mouse cursor (touch-promoted mouse input on the dashboard window is dropped) | Built and unit-tested; not yet tried on the real touch panel. Touches on other windows on the panel still move the cursor briefly; it then comes back visibly |
| Medium | Notifications from other Windows apps (for example WhatsApp) cannot be shown on the deck | Windows hands its notification list (`UserNotificationListener`) only to packaged apps with an identity (signed MSIX); EmberDeck is a classic, unsigned desktop app. Possible once EmberDeck ships signed and packaged |
| Low | Standby's optional OLED protection relies on what Windows reports | It waits for media sessions, playing audio, detected games and Windows' full-screen/presentation/busy state. A borderless game that Windows does not report and EmberDeck does not detect could be blacked out after the idle time; any input ends it |
| Low | The new Epic Games launcher is read from its own local files | Their format (`installations.jsonl`, `library-cache.json`, `last-played.json`) is not documented and may change; checked against the real files on the reference PC with Fortnite. The classic launcher's manifests are still read too |
| Low | Spotify liked songs play on only within the loaded list | The library loads the latest 50 liked songs; a tapped song plays on to the end of that list (Spotify has no public way to start the whole liked-songs collection at a position) |
| Low | Portrait layout tried in the browser preview and the showcase at 600 × 1024 and 480 × 800; a community report showed a real 1080 × 1920 portrait panel | The automatic arrangement uses half or full width; fixed views (Gaming, Media …) keep their own responsive layout. The layout itself was measured without overflow at 17 sizes from 480 × 800 to 3840 × 2160 and 100-150 % scaling. The fix for a window larger than its panel (different scaling per monitor) was tried by distorting the window on a 100 % panel, not on a panel with another scaling |
| Low | AMD CPU temperature (Zen) implemented after Linux k10temp and LibreHardwareMonitor, but not yet tried on a real AMD processor | The reference PC has an Intel CPU; please report wrong or missing values. Older AMD processors (before Zen) get no CPU temperature |
| Low | Only German and English; the English texts were translated without a native speaker's review | Feedback on wording is welcome; another language needs a catalog next to `src/ui/src/locales/en.ts` |
| Low | No backup key for update signatures | Losing or leaking the key means one manually installed version with a new key (docs/security/UPDATES.md) |
| High | No code-signing certificate | The setup is unsigned; SmartScreen warns the first time. With Windows 11 Smart App Control on, Windows blocks unsigned EmberDeck files completely (error 4551): the setup and updates, and it can also start blocking an installed EmberDeck (restart, autostart, the CPU-temperature service at boot, the uninstaller). A window that is already open keeps working. **Settings → Security & compatibility** and the setup show what Windows blocks. The signing path (`Build.ps1 -Sign` or `EMBERDECK_SIGN=1`, all EXE and DLL files, Certum timestamp, signature check) is prepared and off; only its readiness check is tried (docs/security/CODE_SIGNING.md) |
| Medium | Security & compatibility: some states only tried on one PC | Checked on Windows 11 26300 with Smart App Control off (real) and with simulated states in tests. A real block with Smart App Control on was seen before the feature existed, not with it. On this build the direct link to the Smart App Control page lands on the Windows Security start page while it is off, so EmberDeck then opens App & browser control. Smart App Control in evaluation mode, another antivirus (no Defender status) and App Control/AppLocker policies are only simulated |
| Low | An update or repair cannot be cancelled once it replaces files | Inno Setup does not restore replaced files, so the setup only offers **Cancel** until then (a new installation until all files are copied). If an update fails halfway, running the setup again repairs it (user data untouched) |
| Low | Recovery after a crash of the embedded browser (WebView2) not seen with a real crash | Reloading after a renderer crash and replacing the browser after its main process ended are built on WebView2's crash event and the restart limit is tested; a real graphics driver reset or runtime update has not been tried yet |
| Low | Switching the installation type (all users ↔ just me) | The setup keeps the existing type; switching needs an uninstall first |
| Medium | Wireless device batteries only for devices that report a level | Bluetooth (the level Windows shows), controllers through Windows, Logitech receivers and cables (HID++) and the PC battery. Devices with their own protocol (many Razer, Corsair, SteelSeries devices, some Logitech headsets) are listed as not readable. On the reference PC a Logitech receiver and headset were found but did not answer over HID++ (device asleep or own protocol), so no real level from a peripheral has been seen yet. The HID++ answers are tested with recorded bytes; Bluetooth batteries and controllers were not tried with a real device. Older Logitech devices that only report a voltage get a level from the voltage, marked with ≈ |
| Medium | Drive temperature and remaining life need the sensor reader | Without the installation for all users (or when the drive does not report them) both stay empty; usage, type, speed and health come from Windows and were checked on NVMe and SATA SSDs, not yet on a hard disk or a USB drive |
| Medium | Steam friends, GitHub tokens, Twelve Data and parts of Spotify not tried with real accounts | The code follows the official interfaces; liking a song, playing from the library, device switching, the friends list and share prices still need a live check with an account. Checked live: the Spotify sign-in, the playing track, the heart's state and the library opening from the Media widget; reading a Discord text channel and following its new messages; GitHub without a token (a public repository, its releases, Actions and issue templates), RSS/Atom feeds and CoinGecko |
| Low | The calmer theme motion (24 frames per second) measured on one PC | Load figures in the changelog come from the reference PC (3440 × 1440 window); a panel with another resolution or a slower graphics chip saves a different amount. Settings previews keep the display's rate |
| Medium | Spotify limits set by Spotify | Own app in development mode: at most 5 people, the app owner needs Premium; playing, queue and device switching need Premium; search at most 10 results per kind. Spotify also limits how often such an app may read parts of the library (liked songs, recently played, the liked check, the profile); when that is used up it pauses them for hours (seen: about 12 h). EmberDeck waits for that time, shows the last list and the end of the pause; during a pause the heart shows "not liked". Spotify may change these rules |
| Medium | Discord text channels only for applications you are a tester of, and read-only | Discord grants `messages.read` only to its own testers and developers; EmberDeck cannot send messages through the local interface and opens the channel in Discord instead |
| Low | Steam friend groups are not available | Steam's Web API has no friend categories; EmberDeck offers favourites. The friends list must be public for the Web API |
| Low | Market data coverage and delays | Twelve Data's free plan covers mainly US exchanges and may be delayed; CoinGecko without a key updates at most every 15 minutes. Price alerts are only checked while the widget refreshes |
| Low | GitHub without a token: 60 requests per hour for the whole internet connection | EmberDeck caches and shows the remaining requests; several repositories with short intervals can reach the limit. The download history starts the day a repository is added |
| Medium | Discord streams on the panel need Discord's own pop-out window | EmberDeck can only move the window Discord opens with "Pop out" (it cannot show a stream itself). Window detection and moving were checked against Discord's real windows (overlay and minimised main window are handled), but not yet with a live stream pop-out |
| Low | Games of launchers other than Steam: only installed games | GOG, EA app, Ubisoft Connect, Battle.net and Rockstar Games do not give other programs a list of owned games; Battle.net, EA app and Rockstar Games were not installed on the reference PC and are tested with fixtures only |

## Fixed

- Unreleased: A news feed entry with many unclosed `<script>` tags kept the whole app busy for minutes (quadratic text
  clean-up on the interface thread).
- Unreleased: A small picture file with huge dimensions (from a news feed) took gigabytes of memory when decoded.
- Unreleased: Two Spotify requests at the same moment renewed the access token twice, which could end the connection.
- Unreleased: Home Assistant state-rule notices were removed on reconnect while entities were still unavailable.
- Unreleased: A picture frame whose pictures could not be loaded requested them endlessly.
- Unreleased: The approval dialog opened by itself with **Allow** active at once, so a tap that was already on its way
  could approve an agent's command.
- Unreleased: A notification banner covered the title of the approval dialog and other windows; the "Approval waiting"
  pill and a banner overlapped.
- Unreleased: Claude Code hooks, setup and terminal start did not run on Windows' default execution policy
  (Restricted).
- Unreleased: Without EmberDeck, the approval hook of background Claude Code tasks gave no answer, so tools your own
  Claude settings allowed ran without asking.
- Unreleased: A Codex error that Codex retries itself marked the task as failed, and the idle check then stopped the
  Codex app server in the middle of the task.
- Unreleased: The Codex app server and `claude auth status` were started every minute, also in games and without any
  agent view; without Codex an error went to the log every minute.
- Unreleased: The Claude usage check spent a request on the Claude plan every 15 minutes without being asked for, and
  limits counted as old after 3 minutes in the AI Center but never in the widgets.
- Unreleased: Codex installed through npm was shown as not installed.
- Unreleased: A hanging Claude command-line call stayed in the background after its time limit, and helper processes
  (Codex app server, background Claude tasks) kept running after an EmberDeck crash.
- Unreleased: Every answer of an observed Claude session became a notification.
- Unreleased: The Claude terminal start split tasks with quotation marks apart (Windows PowerShell 5.1) and failed on
  long tasks; terminal sessions stayed "running" after the terminal was closed.
- Unreleased: A terminal approval that ran out of time or met a closed EmberDeck was declined instead of leaving the
  decision to Claude's own dialog.
- Unreleased: An approval whose Claude hook had already ended stayed open and its answer was reported as delivered.
- Unreleased: Every Claude tool call waited for EmberDeck's observation hooks (about half a second each), and tasks
  started from EmberDeck started a PowerShell for every status event.
- Unreleased: Expected rejections of other Claude sessions filled the log (91 % of all lines).
- Unreleased: The Codex context window showed the thread's token total instead of the current use.
- Unreleased: Codex approvals settled elsewhere stayed open on the panel; unsupported Codex requests were declined
  silently.
- Unreleased: Agent session lists grew until a restart; agent changes waited for the next 2-second update.
- Unreleased: The command-line self-test wrote the Claude account e-mail into its report and overwrote the open
  approvals of a running EmberDeck.
- Unreleased: A crash of the embedded browser (WebView2) left the deck empty until a restart, without a log entry.
- Unreleased: An error in one widget emptied the whole interface (no dock, no settings) until a restart, and interface
  errors left no trace in the log.
- Unreleased: Widget settings were lost without a word when the window was closed with Escape, the X or a tap beside it.
- Unreleased: Restoring a backup replaced the profile with one tap, and its message pointed to an undo arrow that only
  exists in edit mode.
- Unreleased: A profile (for example another person's) was deleted with one tap, without asking; a page with widgets
  was removed in the settings with one tap.
- Unreleased: After about twelve resets or new setups all profile places were taken by automatic backups and the next
  reset stopped with "At most 12 profiles."
- Unreleased: Four shortcut icons near the 500 KB limit made the profile larger than 2 MB; nothing was saved any more
  and the interface only showed a timeout after 90 seconds.
- Unreleased: A failed interface start saved the default dashboard over the real profile.
- Unreleased: One unknown widget, dock entry or setting (for example from a newer version) made the whole profile and
  its backups unreadable; only "Start over" was left.
- Unreleased: An imported profile brought the other PC's monitor id, so the deck hid itself after the next start.
- Unreleased: A profile switch the dashboard could not complete let the next switch overwrite the other profile.
- Unreleased: A profile export meant for sharing contained the weather location, monitor id, program paths, notes and
  feed addresses.
- Unreleased: Switching profiles, restoring a backup or starting over deleted the own backgrounds (copied pictures and
  videos) and forgot the picture frame folders of the other profiles; the clean-up only looked at the profile being
  saved.
- Unreleased: Narrow Media widgets let their buttons run past the card's edge, and in English the timer kept "+1
  minute" on small cards; two CSS rules matched the German button labels only.
- Unreleased: The deck stuck out of a portrait 1080 × 1920 panel (cut off on the right) when that panel used another
  Windows scaling than the main monitor; Windows resized the window while it moved onto the panel.
- Unreleased: In the media view a long song title pushed the play controls below the edge of the player card.
- Unreleased: Spotify liked songs and recently played only showed "not reachable": Spotify had paused them for about
  12 hours because the heart asked "is this song liked?" with every player refresh; the real reason was hidden.
- Unreleased (0.25.1): The tour of what's new froze on its last step behind a full-screen shade, because its card was
  placed off screen when the highlighted settings entry was scrolled out of view.
- Unreleased: Epic Games games (for example Fortnite) were missing from the library and could not be started since
  Epic's new launcher; it keeps its game list per user and no longer writes the classic manifests. Starting a game
  that was still listed made it disappear with "Game not found".
- Unreleased: Tapping the touch panel pulled the mouse cursor onto it; it jumped back after a moment but stayed
  invisible until the real mouse moved.
- Unreleased: While OLED protection was on, the notice **End OLED protection** lay above every dialog and the settings
  and also appeared next to the OLED tile; the hint on the black screen vanished after 10 seconds.
- Unreleased: A song tapped in Spotify **Liked songs** played alone instead of continuing with the following songs.
- Unreleased: "Windows data is out of date. Checking the connection." stayed for good after a single gap of more than
  12 seconds; only the very first full update set the connection back. It now disappears with the next update.
- Unreleased: A Windows media session that stopped answering (seen with Spotify) froze the regular update and the
  media buttons; every media request now has a 3-second limit, and every slow part of the update has its own limit.
- Unreleased: The interface process grew and slowed down over hours (on the reference PC about 1 GB and half a CPU
  core after 1.5 hours), so lists and checks seemed to load forever; causes were the theme motion at the display's
  rate behind the glass cards and the album cover resent inside every media update.
- Unreleased: Connecting Spotify reported "Windows action did not answer in time" when the browser sign-in took longer
  than 90 seconds; Spotify messages had broken umlauts.
- Unreleased: Discord was refused after an update while EmberDeck ran with admin rights (pipe owner compared with the
  Administrators group instead of the account) and came back only after the next start.
- Unreleased: Discord text channel lists stayed empty for good after one failed request; the switched-off message
  pointed to the wrong settings.
- Unreleased: Connected integrations (Home Assistant, SteamGridDB, the Discord application, online services) looked
  like they still needed setting up, because a saved key showed only as an empty input field.
- Unreleased: A window that opened while OLED protection was on (for example a Windows error message) appeared above
  the black screen and stayed there; the black screen now moves back in front within half a second.
- Unreleased: OLED protection failed with "An Application Control policy has blocked this file" when Smart App
  Control refused the second `EmberDeck.exe` it started; the black screen now runs inside EmberDeck itself, and the app
  no longer starts any of its own files.
- Unreleased: After an automatic update EmberDeck came back with administrator rights and the Discord connection was
  refused until a manual restart; the updater no longer starts the installer elevated.
- Unreleased: OLED protection could leave a screen black with no visible way back (for example after removing the
  widget); the black screen explains how to end it and the deck always offers **End OLED protection**.
- Unreleased: Dragging a widget into a place without room only reported "Invalid widget position or size"; the layout
  springs back and the widget is marked red with a reason.
- Unreleased: The mixer widget showed a half strip at its edge and listed background tools; it shows whole strips and
  only the apps people adjust (adjustable on the widget).
- Unreleased: Small Discord widgets had no way to the setup; accent dots were oval; album covers took up to 15 s.

- Unreleased: Home pages get their own portrait grid (6 × 12) instead of being scaled; selectable in the setup.
- Unreleased: The setup can be cancelled while installing (a new installation until all files are copied, with roll
  back) and ends on its own page.
- Unreleased: The setup step "Design" at 800 × 480 shows a large preview (title above the choices).
- Unreleased: In "Customise layout" the title bar no longer covers the labels of the hardware, PC controls and
  shortcuts widgets.
- Unreleased: The ping to `1.1.1.1` only runs while a ping is shown.
- Unreleased: CPU temperature on AMD Ryzen through the EmberDeck service; the graphics card is preferred over an
  integrated GPU.
- 0.17.0: In short cards, PC actions, notifications and shortcuts no longer cut off their content; the recommended
  setup template shows its full name.
- 0.17.0: Home switches shortened names even in wide widgets; a few switches now share the full width.
- 0.17.0: In small "AI Development" widgets the output of the running session ran over the limit labels.
- 0.17.0: The music island covered card titles in the Development and Discord Stream views; it now appears only on
  Home and Gaming.
- The CPU temperature needs a Windows permission that the EmberDeck service (installation for all users) provides;
  the dashboard then reads it on every start.
- The narrow side bar, an unclear automatic main button and page arrows with only one page were removed; labelled
  touch actions, the view picker and "Customise layout" replace them. Picking a view by hand pauses the automatic
  switch visibly.
- Volume sliders have larger handles, thicker tracks, larger step buttons and labels; settings, mixer and dialog
  actions were enlarged.
- Sensor warnings are checked in the host for every configured sensor widget, whichever page is visible, without
  repeating until the value drops again.
- Undo and redo keep the layout engine in sync, not only the interface.
- Codex picks a model the provider actually offers instead of a configured one that is unavailable.
- An answer from an old Codex connection is never written to a new connection; approvals that failed unclearly are
  not repeated.
- Home Assistant tokens are bound to their server, so changing the address never sends a stored token elsewhere.
- Programs with start arguments also ask for confirmation, so a script cannot slip through as an ordinary shortcut.

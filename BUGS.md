# Known limitations and fixed bugs

## Open

| Priority | Finding | Effect / what is still missing |
| --- | --- | --- |
| Medium | OLED protection across two monitors and different scaling (DPI) only tried on one setup | Touch works on a real panel; other panels, scaling factors and monitor combinations are not checked yet |
| Medium | Claude Desktop does not provide status line data | Account limits, reset times and context come from the separately signed-in Claude Code CLI; without its data the values stay unavailable or old |
| Low | Muting yourself with the microphone in the Windows taskbar during a call is not shown | That button asks the calling app (for example Teams) to mute you; the microphone itself stays on, and Windows tells other programs nothing about it. EmberDeck therefore still says **On** (**An**). Muting in EmberDeck, in the Windows sound settings or with a key that mutes the microphone itself is shown everywhere. Concluded from Microsoft's description, not tried with every calling app |
| Low | The limit forecast is a straight-line estimate, and there is no daily token statistic | It assumes the pace so far continues; no forecast in the first 5 % of a window, values older than 30 minutes are marked uncertain. A daily token count for Claude would need its transcripts, which EmberDeck deliberately does not read |
| Medium | Approvals of external Claude sessions (optional, off by default; **Answer approvals here**, **Freigaben hier beantworten**) not yet tried with a real Claude session | Hook, pipe, fallbacks and the script are tested with test pipes and a test settings file. Whether Claude shows its terminal dialog while the hook waits (and ends the hook when you answer there) is not checked live yet; in the worst case the terminal waits up to 2 minutes before asking. Codex sessions started outside EmberDeck cannot be answered on the panel |
| Medium | Answering Claude's multiple-choice questions on the panel not yet tried with a real Claude session | The documented way back (Claude Code hooks reference: "allow" with the original input plus `answers`) is tested with simulated hook input and test pipes for background tasks, terminal tasks and external sessions. Whether Claude passes questions of terminal and IDE sessions to the approval hook, and offers the question tool to background tasks at all, still needs a live check; if not, the question stays in Claude as before. A custom answer ("Other") is only possible in the terminal. Sessions you only observe (without **Answer approvals here**) still only show that Claude is waiting |
| Medium | Interactive Claude Code CLI approvals not yet tried live | Observation, session isolation, the answer through the hook and the terminal start's argument passing are tested with test pipes; the actual way back of a permission request, and that Claude shows its own terminal dialog when EmberDeck gives no decision, still need a live check |
| Medium | Installing Codex and Claude Code and signing in to them from EmberDeck not yet tried for real | The installer window, both ways to sign in to Codex (browser and code), Claude Code's own window, **Cancel** (**Abbrechen**) and the time limit of ten minutes are tested with stand-ins for the programs. That both are recognised once they are signed in was seen with real accounts on one PC. Still open: a real installation with and without Windows' developer mode, a real sign-in, and Claude's window in Windows Terminal. With administrator rights EmberDeck installs nothing and starts no sign-in; it says so |
| Medium | **AI Center**: a new task not yet tried for real | Real saved Codex conversations were opened on one PC. Starting, going on, cancelling and removing tasks are tested with recreated conversations of Codex and Claude Code only, and so are agents of a task that work on in the background. The Windows touch keyboard in the text field was not tried in the running app. Of a Claude session you run in a terminal or an editor EmberDeck knows only the last answer |
| Low | Claude sessions in your own terminal: EmberDeck knows only what they report | After Esc the end arrives about a minute later, and an action you allowed in the terminal counts as waiting until the next event. The **Development** view therefore says **Probably waiting for you** (**Wartet wohl auf dich**), and a session that stays silent for long fades. If the last word about agents in the background gets lost, the session counts as working for up to two hours |
| Low | Codex in its own app or in a terminal: EmberDeck cannot see whether it works | Only the conversations Codex has saved are in the list. The card of Codex therefore says **No task in EmberDeck** (**In EmberDeck läuft nichts**), not that Codex rests. The same is true of Claude while **Show conversations here** (**Gespräche hier zeigen**) is off |
| Low | **Development**: the last hour starts empty with every start of EmberDeck | When the agents worked and waited is kept in memory only, for two hours at most. The builds need a **GitHub** card |
| Low | Anonymous usage numbers are approximate | Only installations with the usage numbers switched on are counted, not everyone who uses EmberDeck; switched off, undecided, offline or blocked installations are missing. From 0.33.0 to 0.36.1 nothing was preselected; since then the box on the installer's last page is ticked in advance, so new installations are counted unless somebody takes the tick out, and the totals before and after cannot be compared directly. Counted per data folder, not per person: someone using EmberDeck on two PCs counts twice, and a reinstall that deletes the data folder, or switching off and on again (a new ID), counts as a new installation. Entries of 0.32.0 (counted without asking) expire 31 days after their last message; somebody who agreed after 0.32.0 has a new ID and may count twice in the 30-day number for that time. The counting service runs on Cloudflare's free plan (about 100,000 requests and 100,000 database writes a day; with one message every 30 minutes and at most one write every 25 minutes per installation, roughly 1,700 installations running around the clock); more than that would exceed the plan's daily limit and leave the counts incomplete. Anyone can send made-up pings, so the totals are an estimate |
| Medium | Media transport actions not tried with every player | Media control uses Windows media sessions; players that do not report their controls cannot be controlled |
| Low | **Media**: players, volume and the music around the cover | **5 seconds back and forward** appear only when the player reports that it allows skipping. A music app you open has no player in Windows until something was played in it. The volume is that of the program that plays only if Windows names it clearly: with two versions of Firefox open, or without a column for the program in the mixer, it is the output's and says **Output** (**Ausgabe**). In a browser it is the volume of the whole browser. An earlier test version of the Media view was used on a real touch panel. Which program belongs to which player, the looks around the cover, skipping, switching players and pulling the ring were tested with demo data and recreated players only, not yet with every real player and not on a real phone |
| Medium | Home Assistant not tried against a real installation in the published tests | The connection is tested against a local test server (sign-in, refused token, back-off, live subscription with `subscribe_entities`, a refused notification event as with a token without administrator rights, service results, calendars) and with fixtures; no smart home events are claimed as verified. That Home Assistant refuses EmberDeck's notification event to users without administrator rights follows its permission model and was not tried against a real installation. Entities added in Home Assistant after connecting appear after the next connection |
| Medium | MCP form/URL elicitation not fully supported | Only a visible decline or cancel; never accepted automatically |
| Medium | Discord voice features need your own Discord application | Without it, no voice, mute or participant status is shown; the pop-out is experimental. Discord officially reserves its local interface for approved applications and may suspend an own application (the Developer Portal shows why) |
| Low | Discord stream notification (someone starts "Go Live") not built | Checked: whether Discord reports stream starts over the local interface needs a live test; watching cannot be started from outside Discord, a stream window could only be moved and sized once opened, and only all of Discord can be muted |
| Low | HTTPS with Home Assistant's own certificate not yet tried against a real installation | Reading the certificate, confirming its fingerprint, connecting with it and refusing a changed one are tested against local TLS test servers with a self-signed certificate. Comparing the fingerprint is up to you; plain `http://` on the local network stays possible (with a warning) |
| Medium | Home Assistant finer control (brightness, colour temperature, fan speed, covers, thermostats, media players) not yet tried against a real installation | Services and checks follow Home Assistant's documented services and attributes and are tested with fixtures. Room groups from Home Assistant areas are not built; a room still needs one tile per device |
| Low | Discord: the new view, window and cards not yet tried in a real call | They were rebuilt after an earlier test version had been used in one. The channels with their people, muting a person with a tap, the server's logo and the larger pictures were tried with demo data only. The volume of your microphone and of Discord itself and muting a person, also from a phone or tablet, follow Discord's documented voice commands and are tested for their checked values only; muting a person applies only to your own Discord |
| Low | Discord: the large microphone key with a microphone of its own in Discord | The key says **Muted** (**Stumm**) when the microphone Discord uses is muted in Windows. If Discord uses another microphone than Windows' usual one, EmberDeck recognises it by the ID Windows gives it. That is tested with recreated data, not yet with a second real microphone. If EmberDeck cannot tell, the key says **On in Discord** (**In Discord an**) and claims nothing about Windows |
| Low | Discord: who is in a channel | Discord tells this only when asked, one channel at a time. EmberDeck asks for at most twelve channels every ten seconds while something shows them. On a server with more voice channels they take turns, the ones you see and those with people in them more often, so a row further down can be about a minute behind. Until a channel has had its turn, and where Discord says nothing about it, the row only offers to join it or to switch to it, never that it is empty |
| Low | A program chosen as a file needs its `.exe` | Installed apps are in the list. Links (`.lnk`, `.url`) are not resolved and batch files (`.bat`, `.cmd`) belong under **Script** (**Skript**); the file dialog offers only what can start, and older tiles of this kind say what to choose |
| Low | Key combination shortcuts: punctuation keys and the number pad's Enter are not available | Their virtual keys differ between keyboard layouts. Keys never reach a window that runs as administrator (Windows UIPI); EmberDeck reports that instead |
| Low | Theme editor colours, the mixer app choice and the in-app update screen tried in the browser preview and the showcase | The update screen and the non-elevated restart after an update need a real update from 0.20.0 to a later version to be seen end to end |
| Medium | **Glass** with the theme's animations switched on needs clearly more computing power | Measured on the reference PC with **Reduce motion** off: more than half a processor core each for the interface and for its graphics process. With **Reduce motion** on (the default) it is about 4 %, and **Classic** has no such effects. The motion pauses during games, in Standby, on battery and after five minutes without input; a PC that stays slow falls back to simple glass by itself. Other PCs and panel resolutions were not measured |
| Low | Going back to a version before the designs loses the choice per device | An older version drops the design, the side the PC shows first (**Show first on this PC**, **Hier am PC zuerst zeigen**) and the reported platform of a paired phone or tablet. The rights stay |
| Medium | **HDR** (widget and shortcut step): switching tried on one PC only | A first trial switched HDR on one real screen. How long a screen stays dark, several screens, mirrored screens, battery, remote sessions, Windows 10 and Windows 11 before 24H2 are tested with simulated answers. While Windows switches, a screen can go dark for a moment. Windows offers no HDR while two screens show the same picture and can hold it back on battery; some screens report HDR only after it is switched on in their own menu. The card names screens by the number Windows shows for them (**Settings → System → Display → Identify**), not by maker or model. Windows has no official way to ask for that number, so EmberDeck counts the screens in the order Windows gives them; if one has another number in Windows' settings, please report it. A shortcut switches exactly the screen you chose: after you moved it to another port, choose it again (brightness and OLED protection find a moved screen by its model) |
| Medium | **Capture** (screenshots): tried on one PC only | Screenshots worked in a first trial on a PC with two screens; the rest is tested with test windows and demo data. Still open: a screenshot of a real HDR screen beside the original, a tap while a game runs in exclusive full screen, a keyboard shortcut in a game, and folders that Windows protects or that sync with OneDrive |
| Low | **Capture**: what a screenshot cannot show | Protected videos stay black, and the card says so. Old games in exclusive full screen sometimes give no picture; "borderless window" in the game mostly helps. There are no screenshots over Remote Desktop, and none of an HDR screen whose brightness Windows does not report. Captures that could not be saved are kept for ten minutes, the latest three. A phone or tablet only triggers captures: it shows none of them, cannot choose an area and cannot give the first yes to clips. The picture frame of a phone or tablet leaves out screenshots taken with EmberDeck; one that you rename or save again with another program and move out of the screenshot folder counts as an ordinary picture |
| Medium | **Capture** (clips): not yet tried beside a real game | Clips of 30 seconds, 2 and 5 minutes with sound were saved whole and checked picture by picture on one PC with an AMD and an Intel graphics chip, but of a test window only. Still open: a real game and its frame rate, HDR, NVIDIA, laptops with two graphics chips, hours of running, whether the PC still goes to sleep by itself, Bluetooth headphones, and playing the clips on phones and in chats |
| Low | **Capture**: limits of clips | Clips need Windows 11 and a graphics card that can encode H.264; on Windows 10 there are screenshots only. A clip can be up to one second longer than its key says, and very wide screens are scaled down to 4096 pixels. **Only in games** (**Nur in Spielen**) records the whole screen the game is on for as long as the game runs, also while it is minimised and the desktop is there, and up to two seconds longer; the question and the settings say so. The microphone is never recorded, and nothing else switches that on yet. HDR is converted to normal colours, so bright parts look different than on the screen. While the graphics card is at its limit, single pictures can be missing. Keeping the seconds ready needs memory, the more the longer and larger the clip; the settings say how much |
| Low | **Your own widgets**: the editor not yet tried with a finger on a real touch panel | Tapping, dragging and holding are tested with the mouse, the keyboard and simulated touch in Microsoft Edge with demo data; the card itself also in the Windows app. On a small card a part can give way to a more important one, and a look that has no room shows its number. The calmer look of 0.36 also changes the widgets you built before |
| Medium | Shortcuts: most steps not yet tried with the real thing | Every kind of step is tested with stand-ins; these tests start no program or page, press no key and touch no sound, screen, light, Discord or AI agent. Still open: typing a text into a game or a program that reads the keyboard directly, noticing a Store app or a program with administrator rights in front, and every single Windows settings page |
| Low | Shortcuts: limits of the steps | A timer step needs a **Timer** widget on the dashboard. Restart, shut down and sign out are handed to Windows; if an open program stops them later, the shortcut does not learn of it. Start menu entries without a program file of their own are not listed. A text to type that came from somebody else's file starts from a phone or tablet only after you agreed to it on the PC. Other buttons for a program in front are shown on the PC only |
| Low | Shortcuts of their own for programs: not for every program | EmberDeck recognises the program in front by the name of its file. A few entries of the start menu do not say which file that is; they are not offered for it |
| Low | Shortcuts and widgets from files: what EmberDeck cannot know | It cannot see who made a file or who built a step. A file you saved yourself asks once when you read it on another PC or into another of your profiles, and so does something you build that does exactly the same as a step from a file you have not agreed to yet. What you deleted without ever starting it counts for this until no profile and no daily backup holds it any more. After your yes a shortcut is your own: if its script or program changes later, it does not ask again. Shortcuts marked before 0.36 may be imports or your own choice, so they go on asking every time until you tick **Don't ask again**. A Discord button (mute, deafen) of a widget that came from a file before 0.36 was never marked and counts as your own; it never asked before either |
| Low | Own widgets as a file: programs, folders and addresses of the buttons are missing | They belong to your PC. The file still says what each button does; on another PC you choose them again |
| Low | Some of EmberDeck's own messages appear as "The file is locked right now or cannot be read." | About a dozen texts, for example that Discord is not open or not connected, or that Claude no longer waits for a request, are replaced by this general message, which names the wrong cause. Found by reading the code (also in 0.35.3), not seen in the app |
| Low | Going back from 0.37 to 0.36.1: nothing is lost, but the new choices rest | 0.36.1 keeps the glass strength, the music apps you took off, the buttons for 5 seconds, a switched-off **Visualizer** and the hints you put away in the profile and does not use them; back in 0.37 they count again. If you change something about captures in 0.36.1, a phone's key **Last 30 s** (**Letzte 30 s**) on the Gaming view needs one more tap in 0.37 before the PC keeps seconds for it. With automatic updates 0.36.1 installs the newer version again. Checked with 0.36.1's own code and a profile with every kind of card, not with both versions installed one after the other |
| Medium | Going back from 0.36 to 0.35.3 removes what 0.35.3 does not know, for good | It takes out every card of a new kind (**HDR**, **Capture**, **From your phone**), every shortcut with a new kind of step, also an old shortcut once one new step was added to it, every card, own widget and own template with a button or long press that takes a screenshot, and every custom widget that is still empty. It says so. Back in 0.36 they stay gone. A copy of the profile from before lies in the data folder (`profile.unreadable-….json`) and can be read in under **Settings → Pages & profiles → Import** (**Importieren**); its shortcuts then ask once. For other saved profiles 0.35.3 keeps no such copy |
| Low | More than 100 shortcuts and going back to 0.35.3 | Since 0.36 a profile holds up to 250 shortcuts, a version before it only 100: it leaves out the newest ones. It keeps the profile file as it was before under its own name, as for every repair |
| Low | Going back from 0.36 to 0.35.3 switches **Send files to the PC** (**Dateien an den PC senden**) off for every phone and tablet | As soon as a device signs in there or one of its settings is changed. Back in 0.36, switch it on again for each device |
| Low | After going back from 0.36 to 0.35.3 and forward again, your own buttons that lock, sleep, hibernate, sign out, restart or shut down ask again | 0.35.3 asks for these every time, and afterwards EmberDeck cannot tell a button you built from one that came out of a file there. Tick **Don't ask again** (**Nicht mehr fragen**) once |
| Medium | Touching the deck no longer moves the mouse cursor (touch-promoted mouse input on the dashboard window is dropped) | Built and unit-tested; not yet tried on the real touch panel. Touches on other windows on the panel still move the cursor briefly; it then comes back visibly |
| Medium | The deck keeps the keyboard with the program in front (full screen); tried with a test window and touch input, not yet with real games | Checked: a tap reaches the interface and focuses a text field without activating the window, typing works once the field is focused, and the keyboard goes back afterwards. Not yet seen with a game in exclusive full screen, with a mouse click on the deck or with the Windows touch keyboard. In full screen, keyboard navigation of the deck only works while a text field or window of the deck is open |
| Low | Contrast themes and the setup's touch assignment check not tried on real hardware | Contrast themes were checked with the browser's forced-colours emulation (bars, fills and switches), not with a real Windows contrast theme; the touch check reads Windows' pointer devices and was not tried with a real touch panel; drivers that report no screen only get the general hint |
| Medium | Notifications from other Windows apps (for example WhatsApp) cannot be shown on the deck | Windows hands its notification list (`UserNotificationListener`) only to packaged apps with an identity (signed MSIX); EmberDeck is a classic, unsigned desktop app. Possible once EmberDeck ships signed and packaged |
| Low | Standby's optional OLED protection relies on what Windows reports | It waits for media sessions, playing audio, detected games and Windows' full-screen/presentation/busy state. A borderless game that Windows does not report and EmberDeck does not detect could be blacked out after the idle time; any input ends it |
| Low | The new Epic Games launcher is read from its own local files | Their format (`installations.jsonl`, `library-cache.json`, `last-played.json`) is not documented and may change; checked against the real files on the reference PC with Fortnite. The classic launcher's manifests are still read too |
| Low | Spotify liked songs play on only within the loaded list | The library loads the latest 50 liked songs; a tapped song plays on to the end of that list (Spotify has no public way to start the whole liked-songs collection at a position) |
| Low | Portrait layout tried in the browser preview and the showcase at 600 × 1024 and 480 × 800; a community report showed a real 1080 × 1920 portrait panel | The automatic arrangement uses half or full width (the smallest widths on dense pages); the views (Gaming, Media, Development, Discord, Standby) have an arrangement of their own for portrait and landscape (checked with demo data in a browser on panels from 480 × 800 to 800 × 1280 and 480 × 1920 in portrait and from 800 × 480 to 1920 × 1080 and 1920 × 480 in landscape, not on a real portrait panel). The layout itself was measured without overflow at 17 sizes from 480 × 800 to 3840 × 2160 and 100-150 % scaling. The fix for a window larger than its panel (different scaling per monitor) was tried by distorting the window on a 100 % panel, not on a panel with another scaling |
| Low | AMD CPU temperature (Zen) implemented after Linux k10temp and LibreHardwareMonitor, but not yet tried on a real AMD processor | The reference PC has an Intel CPU; please report wrong or missing values. Values no running processor can have (below 1 °C, above 125 °C, such as the 0 °C seen on a Ryzen 7 5700X) are shown as missing, checked with recreated sensor lists only. Older AMD processors (before Zen) get no CPU temperature |
| Low | Giving back the panel brightness after a view with its own one only tested with fake monitors | The way back (also after quitting, a crash or the PC's sleep) is unit-tested against a simulated DDC/CI monitor, not yet with a real one. A monitor that reports a value more than one step away from the one EmberDeck set counts as changed by you and keeps it; a monitor still asleep is asked again for about a minute, otherwise at the next view change or when EmberDeck quits |
| Low | Only German and English; the English texts were translated without a native speaker's review | Feedback on wording is welcome; another language needs a catalog next to `src/ui/src/locales/en.ts` |
| Low | No backup key for update signatures yet | The app accepts a second, offline reserve key and the tool to create it exists (`UpdateSigningKey.ps1 -NewReserve`), but no reserve key has been created and shipped yet. Until then losing or leaking the key means one manually installed version with a new key (docs/security/UPDATES.md) |
| High | No code-signing certificate | The setup is unsigned; SmartScreen warns the first time. With Windows 11 Smart App Control on, Windows blocks unsigned EmberDeck files completely (error 4551): the setup and updates, and it can also start blocking an installed EmberDeck (restart, autostart, the CPU-temperature service at boot, the uninstaller). A window that is already open keeps working. **Settings → Security & compatibility** and the setup show what Windows blocks. The signing path (`Build.ps1 -Sign` or `EMBERDECK_SIGN=1`, all EXE and DLL files, Certum timestamp, signature check) is prepared and off; only its readiness check is tried (docs/security/CODE_SIGNING.md). Making signed releases mandatory is prepared as well (`scripts/release/code-signing.json`, off), and the updater's check that an installer carries the same publisher's signature as the running version is built in and turns on by itself with the first signed version |
| Low | The last change before a Windows sign-out or restart can still be lost; saving before closing not yet tried in the running app | **Quit EmberDeck**, the tray icon and update restarts wait up to 1.5 s until the interface has saved. When Windows signs out or restarts, EmberDeck saves as soon as Windows announces it but cannot wait for the save. Both sides of the handshake are tested with unit tests, not yet with the installed app, a real update or a sign-out |
| Low | Hotkeys taken from the old suggestions keep Ctrl+Alt+E/M | Only the suggestions changed; an existing binding that types a character on the keyboard layout (AltGr) still blocks it until it is recorded again; other layouts (for example Polish Ctrl+Alt+N = "ń") are only warned about while recording |
| Medium | Security & compatibility: some states only tried on one PC | Checked on Windows 11 26300 with Smart App Control off (real) and with simulated states in tests. A real block with Smart App Control on was seen before the feature existed, not with it. On this build the direct link to the Smart App Control page lands on the Windows Security start page while it is off, so EmberDeck then opens App & browser control. Smart App Control in evaluation mode, another antivirus (no Defender status) and App Control/AppLocker policies are only simulated |
| Low | An update or repair cannot be cancelled once it replaces files | Inno Setup does not restore replaced files, so the setup only offers **Cancel** until then (a new installation until all files are copied). If an update fails halfway, EmberDeck reports it at the next start (if it still starts) and **Update now** repairs it with the kept installer; running the setup again repairs it too (user data untouched). There is no automatic rollback to the previous version |
| Low | Recovery after a crash of the embedded browser (WebView2) not seen with a real crash | Reloading after a renderer crash, reloading after its graphics process ended (for example a driver reset, since 0.28.1) and replacing the browser after its main process ended are built on WebView2's crash event and their limits are tested; the reload after a real graphics driver reset, a real renderer crash and a runtime update have not been tried yet |
| Low | Switching the installation type (all users ↔ just me) | The setup keeps the existing type and says so on its options page; switching needs an uninstall first (settings stay) |
| Low | Uninstalling through Windows Settings with another administrator's password | Inno Setup's uninstaller then runs as that administrator and cleans up that account's profile (taskbar setting, autostart, Claude hooks, data question). **Settings → Help & info → Remove EmberDeck completely** does this as the signed-in user first; it was checked in tests and on the script level, an uninstall on a PC with two accounts was not tried yet |
| Low | **Remove EmberDeck completely** after a declined Windows prompt not tried with the real uninstaller | The clean-up waits for the uninstaller, then puts the autostart entry and the Claude hooks back while the program is still there and deletes credentials and data only once it is gone. It relies on Inno Setup's uninstaller staying open until its elevated part has finished; this was checked with a stand-in for the uninstaller, not with a real declined prompt |
| Low | Installer changes only checked by compiling and on the script level on the development PC | No installer is run on the development PC. The full lifecycle (all users with the service, upgrade, cancel, uninstall) runs on a throwaway GitHub runner for version tags and by hand (`installer-lifecycle` workflow); it passed for the first time with v0.27.0, so earlier installers were not checked this way |
| Low | The installer's last page not yet tried in a real installation for all users | What its three boxes do is covered by tests. The way with the Windows prompt for administrator rights, and another Windows account that confirms it, were not tried |
| Medium | Wireless device batteries only for devices that report a level | Read are the level Windows knows (Bluetooth, controllers, some other wireless devices), the PC battery and, when Windows has no value, Logitech receivers and cables (HID++), a list of wireless Razer mice, a few keyboards on a 2.4 GHz receiver and the Flydigi Vader 5 Pro, Apex 5 and Apex 6. Neither Razer, Flydigi nor the maker of the keyboard receivers documents its protocol: these queries follow community descriptions, only known USB ids are asked, and each new model needs an entry. One wireless Logitech mouse, one such keyboard and a Vader 5 Pro gave a level on the reference PC in a pre-release build; no Razer mouse, Apex 5 or Apex 6 has been tried, and a Logitech headset there gave no level. The Flydigi level comes in steps (20 or 10 %) and headsets report only a voltage, so both are marked with ≈. A charging keyboard shows no percentage. Whether a device answers again after a long sleep has not been tried for long. Other devices with their own protocol (other Razer devices, Corsair, SteelSeries, some Logitech headsets) are listed as not readable |
| Low | Processor clock without a sensor driver | Without the driver the clock comes from Windows' performance counter, as in the Task Manager. Where that counter is missing (for example in some virtual machines) only the clock of the current power state is left; it is labelled **Clock (estimate)** and not drawn in the history |
| Low | On Windows 10 the temperature of SATA drives needs EmberDeck started as administrator | Windows 10 tells it only to programs with administrator rights; the **Drives** widget says so. A sleeping drive is not woken and shows no temperature. The SATA SSD of the reference PC gave no remaining life without administrator rights. Checked on Windows 11 with an NVMe and a SATA SSD; hard disks, sleeping drives, USB drives and Windows 10 only with simulated answers |
| Medium | Steam friends, GitHub tokens, Twelve Data and parts of Spotify not tried with real accounts | The code follows the official interfaces; liking a song, playing from the library, opening a playlist and playing from a song in it, device switching, the friends list and share prices still need a live check with an account. Checked live: the Spotify sign-in, the playing track, the heart's state and the library opening from the Media widget; reading a Discord text channel and following its new messages; GitHub without a token (a public repository, its releases, Actions and issue templates), RSS/Atom feeds and CoinGecko |
| Low | The calmer theme motion (24 frames per second, background under the cards 8) measured on one PC | Load figures in the changelog come from the reference PC (3440 × 1440 window) and from a browser test with demo data; a panel with another resolution or a slower graphics chip saves a different amount. Settings previews keep the display's rate. The automatic switch to simple glass on slow PCs is a frame-rate heuristic that has not yet met a really slow graphics chip; the pause on battery relies on the battery state the embedded browser reports |
| Medium | Spotify limits set by Spotify | Own app in development mode: at most 5 people, the app owner needs Premium; playing, queue and device switching need Premium; search at most 10 results per kind. Since February 2026 an opened playlist shows its songs only when you own it or collaborate on it; for other playlists (also Spotify's editorial ones) EmberDeck says so and offers **Play all**, and it lists at most the first 200 songs. Spotify counts requests per developer account without publishing the limits, and also limits how often such an app may read parts of the library (liked songs, recently played, the liked check, the profile); when that is used up it pauses them for hours (seen: about 12 h). EmberDeck waits for that time, shows the last list and the end of the pause; during a pause the heart shows "not liked". New developer accounts may have only one app. Spotify checks the redirect URI only after sign-in, so **Check Spotify settings** cannot confirm it in advance; EmberDeck names the cause once Spotify answers, or explains Spotify's error texts after 45 seconds without an answer. Spotify may change these rules |
| Medium | Discord text channels only for applications you are a tester of, and read-only | Discord grants `messages.read` only to its own testers and developers; EmberDeck cannot send messages through the local interface and opens the channel in Discord instead |
| Low | Steam friend groups are not available | Steam's Web API has no friend categories; EmberDeck offers favourites. The friends list must be public for the Web API |
| Low | Market data coverage and delays | Twelve Data's free plan covers mainly US exchanges and may be delayed; CoinGecko without a key updates at most every 15 minutes. Price alerts are only checked while the Markets widget is shown (not on another page or view); the settings say so |
| Low | GitHub without a token: 60 requests per hour for the whole internet connection | EmberDeck caches and shows the remaining requests; several repositories with short intervals can reach the limit. The download history starts the day a repository is added |
| Medium | Discord streams on the panel need Discord's own pop-out window | EmberDeck can only move the window Discord opens with "Pop out" (it cannot show a stream itself). Window detection and moving were checked against Discord's real windows (overlay and minimised main window are handled), but not yet with a live stream pop-out |
| Medium | Audio levels, calls, the mute of a separate call microphone and apps on other outputs only tested with fakes | The **Audio mixer** knows what you hear from the volume levels Windows reports, and a call from a program that uses the microphone. An earlier test version of the mixer was used on a real touch panel; a game, music and a call at the same time, headset software and Bluetooth headphones were not checked one by one. Without these levels the mixer shows every app with a running audio stream; if Windows' notifications cannot be subscribed, EmberDeck reads audio every 2 seconds as before |
| Low | **Audio mixer**: what counts as a call, and one output for everything | A program that EmberDeck does not know by name and that keeps the microphone open while it plays, such as a recording program or a voice changer, counts as a call (**Uses the mic**, **Nutzt Mikro**), because Windows reports the same for both. A tap on it in **Choose apps in the mixer** (**Apps im Mixer wählen**) keeps it away. Choosing the output that is also the one for calls joins the two again; from then on both move together. An app you muted that has had no sound for more than ten seconds leaves the card and comes back, still muted, with its next sound |
| Low | The slower update while hidden or with the screens off only tested with fakes | The pace (2 s shown, 5 s on battery, 10 s hidden), the screen-state message and the sensor schedule are unit-tested; that the embedded browser reports the page as hidden while EmberDeck is minimised or the screens are off, and the screen-state message on a real panel, have not been seen live yet. A panel switched off at its own button is not reported by Windows and keeps the normal pace while it stays connected |
| Low | Discord voice state by events and FPS sources by need not yet tried live | Discord's mute/deafen event (`VOICE_SETTINGS_UPDATE`), the re-read after Discord closes and the 30-second safety net are unit-tested for their decisions only. Switching the graphics event sources of a running FPS measurement (none, kernel flips, all) follows Windows' documented calls and is tested for its decisions; the measurement itself was not run on the development PC. If Windows refuses a switch, all sources stay on and the log says so |
| Medium | Audio profiles only tested with fakes | Applying a profile (output, microphone, device and app volumes, skipping missing devices) is unit-tested against a simulated audio state, not yet with real devices. Switching the default device uses the same undocumented Windows interface as the device buttons. A device is found by its Windows ID, else by its exact name; a renamed device after a driver change is reported as not found. App volumes reach only apps that have an audio session at that moment |
| Low | Some touch targets on the smallest cards are lower than 44 pixels | On an 800 × 480 panel: the six **PC actions** on a 2 × 2 card (54 × 31 pixels, symbols only, the names from 3 × 2 on), the rows of a small **Hardware** card (30 to 40 pixels high, as wide as the card) and a single line of **News** (42 pixels). A button of your own widget can be 36 to 43 pixels high on a small card (shorter side below 195 pixels), where more height would cut off the name of a value beside it. A larger card or fewer parts give larger targets |
| Low | Windows on ARM is not supported | EmberDeck is built for x64 only; under emulation the CPU temperature driver cannot load and the rest is untested, so the setup says beforehand that ARM devices are not supported and does not install there |
| Low | Games of launchers other than Steam: only installed games | GOG, EA app, Ubisoft Connect, Battle.net and Rockstar Games do not give other programs a list of owned games; Battle.net, EA app and Rockstar Games were not installed on the reference PC and are tested with fixtures only. EA app and Battle.net games start through a guessed file (confirmed once), not through the launchers' own start links, because EmberDeck does not know their product ids |
| Low | **Gaming**: the frame rate is read about every two seconds | A very short drop can be missing from the line of the last ten minutes. A temperature turns red from 88 °C on (processor) or 90 °C on (graphics card), the same for every model; what yours is built for EmberDeck does not know. An earlier test version of the view was used on a real touch panel; how it looks now was tried with demo data only |
| Medium | **Report a problem**: crash, hang and power-cut detection only tested with recreated events | Reading Windows' Application and System event logs works without administrator rights on the development PC, but no real EmberDeck crash, hang or Windows Error Reporting event (1001) has been seen there; the field positions of 1001 follow Microsoft's format and recreated events. The hang detection's handling of sleep and Modern Standby and the counting of WebView2 process failures are tested with a simulated clock and simulated events |
| Low | **Report a problem**: suspected causes are rules with fixed thresholds | For example WebView2 older than version 130 counts as outdated, less than 1 GB free as low disk space, a log group with 50 or more entries in 24 hours as a repeating error; a Spotify pause is only known from the log, without its end. A rule can miss a cause or name one that does not apply, so each says how certain it is. Replacing personal values is tested with artificial values in many spellings; a value EmberDeck does not know about (for example a name you typed into a widget) is only caught by the pattern rules, which is why the preview shows every line before you share it |
| Low | **Reduce motion** is on by default and switched on once per profile after the update from 0.26.0 | A backup, import or other profile saved by 0.26.0 or older gets it switched on again when it is loaded (once for that profile). With it on, loading symbols stand still (symbol and text stay) and the theme's tap feedback is off; buttons light up while pressed instead. The one-time switch and the new default are unit-tested, not yet seen in an update of an installed copy |
| High | **Phone and tablet display** (optional): the Wi-Fi connection is not encrypted | It is plain HTTP on the home network; anyone who can read the Wi-Fi traffic sees what a phone shows. The device key is derived only from the pairing secret and the public nonces: whoever sees the QR code or the code (also on a photo of the screen) **and** records the pairing can work out the key, and with the manual code (80 bit) an offline search is possible. Pair only in a network and at a moment you trust. There is no HTTPS |
| Medium | **Phone and tablet display**: no automatic keep-awake over Wi-Fi in a browser | The browser's wake lock needs a secure context (HTTPS or a loopback address), so on an iPhone or iPad the device's own auto-lock setting must keep the screen on (Guided Access only keeps EmberDeck in front). An Android browser paired before the app was the way asks for the wake lock on the cable only. The EmberDeck app for Android keeps the screen on while it is connected to the PC, over the cable and Wi-Fi, and lets it go about three minutes after the PC is gone (tried in the emulator only). An iPhone or iPad with auto-lock on Never stays lit after the PC is off, unless Low Power Mode is switched on, for example by a charger automation in Apple's Shortcuts app |
| Medium | **Phone and tablet display**: iPhone and iPad restrictions | No fullscreen API on the iPhone (use the Home Screen app), the screen orientation cannot be locked on iOS, an iPhone can only connect over Wi-Fi (no cable), and pairing there works in the Home Screen app with a photo of the QR code (not of the written code beside it) or the short code, not with the scanned link. Needs iOS or iPadOS 17 (18.4 recommended) or Chrome 122 on Android 10 |
| Medium | **Phone and tablet display**: the new pairing of iPhone and iPad tried on one iPhone only | One iPhone was paired with a photo of the QR code in a first trial, no iPad yet. The steps with Apple's names of the buttons and the full height were checked on iOS 27.0.1 in a virtual iPhone 16 held upright; other sizes, held sideways, iOS 26 and the iPad were not. The start while the PC is off, the start pictures and the quicker return after the lock screen are tested with automated tests and in Safari's engine (WebKit) on the PC only. A photo taken at a steep angle may not be read; take it again from the front or type the short code |
| Medium | **Phone and tablet display**: on iOS 27 the first button of the way to the Home Screen looks different from the guide | The guide on the iPhone and in the pairing dialog says **…** at the bottom, and its arrow points to the right. In Safari on iOS 27 (seen on 27.0.1 in a virtual iPhone 16) this button shows lines instead and is on the left in the address bar. Behind it, **Share** and the further steps are as described |
| Low | **Phone and tablet display**: the icon on an iPhone or iPad keeps the PC's address | If the PC gets a new address in the home network, the icon no longer finds it: give the PC a fixed address in the router, or delete the icon and pair again |
| High | **Phone and tablet display**: new devices may do everything by default, also over unencrypted Wi-Fi | Since the Android app release, the installer, the setup and the pairing dialog start with everything allowed, and the update raised every paired device once (restrict under **Phone & tablet → device → Settings → Rights**). With rights that act on the PC – **Start programs and shortcuts** (every kind of saved tile, also scripts, key combinations and several steps in a row, at once; only a tile with **Ask every time**, and one from somebody else's file before its first start, ask, on the device), **PC actions**, **PC controls**, **Control Discord** (which can switch the PC's microphone on) and **AI approvals** – someone who can read **and** change the Wi-Fi traffic can change the page and trigger them with that device's key. Nothing that acts on the PC runs while Windows is locked (PC actions follow what Windows offers there), and the PC deliberately shows no notification for them: each leaves one line in the local log with a shortened device id (the brightness slider and the timer's **One more minute** bundled within 30 seconds), also the smart home, audio profile, microphone and sleep timer blocks of built widgets; **Control** actions (music, volume, audio device, sleep timer, smart home) and the music keys of built widgets leave none (threat model T31a). Direct controls on a phone send the same commands under the same rights. Over the USB cable nothing goes through the Wi-Fi; the EmberDeck app uses the Wi-Fi like a browser when the cable is out (threat model T22, T31, T32). |
| Medium | **Phone and tablet display**: tools on the PC for the cable | The cable (and with it installing the EmberDeck app) needs USB debugging on the phone. `adb` is not shipped (Google's SDK licence): EmberDeck finds an installed one (Android SDK, winget, scoop, Chocolatey, `PATH`, a chosen folder) or loads Google's Platform-Tools only after the person asks for it (**Load the Android tool**, **Android-Werkzeug laden**; **Download**, **Jetzt laden**, in **Pair a device**; or allowing the USB connection by hand; checked and pinned). That the switch is on from the start loads nothing. "Wireless debugging" is not supported: such devices are listed as **USB cable only.** (**Nur per USB-Kabel.**) and never get the forwarding, so they never get a secure connection |
| Medium | **Phone and tablet display**: Android (USB cable, Wi-Fi and the EmberDeck app) tried in the Android emulator only | The EmberDeck app was checked in the Android emulator (API 35) with a test bench in the repository (`scripts/android/Test-AndroidApp.ps1`): installing, opening and pairing over the cable, the switch to Wi-Fi and back, the app's own screens, a program that takes over the cable's port, and the restart after a cable gap; the bench also has a run of the USB assistant's own way with the real EmberDeck host (last done before the loopback rule, with adb's own rule) (installing, opening, confirming the pairing window, the cable proof, the widgets, unplugging and plugging in again), but skips the Wi-Fi leg with the real host, because the host's Wi-Fi listener would need a Windows Firewall rule that the bench never adds. Play Protect, makers' installation blocks (Xiaomi, Samsung) and real phones are still to be tried. In the emulator the Wi-Fi way was only simulated through a proxy to the PC's local listener, so the real home network listener and the Windows Firewall were not part of the test. The new guided way (app first over the cable, then over Wi-Fi), the hand-over of a new Wi-Fi address over the cable and the start of the app after its update are tested with automated tests and simulated `adb` output only, as are the adb side in general (devices, `adb reverse`, restarts, version conflicts, wireless devices), the secure loopback sessions, the one-time cable pairing and the launch checks. A device paired in an Android browser before keeps working as a device of its own; the EmberDeck app is one device for cable and Wi-Fi |
| Low | **Phone and tablet display**: browser minimum and colours | The phone page starts from about Chrome 98 or Samsung Internet 18 and from iOS or iPadOS 16.4 on; below that it shows **E-BROWSER-OLD**. Its colours are only right from Chromium 119 on (about Samsung Internet 25); between the page works with fallback colours. The supported minimum stays Chrome 122 on Android 10 (iOS or iPadOS 17); iOS and iPadOS from 16.4 up to 17 are not supported and not tested. An iPad that ends at iPadOS 15, such as an iPad mini 4, cannot show EmberDeck |
| Medium | **Phone and tablet display**: the download of Google's Platform-Tools not yet tried against Google's real server | The checks (only `dl.google.com`, size and checksum from Google's `repository2-3.xml`, only `adb.exe`, its DLLs and NOTICE taken, Authenticode signature by "Google LLC", atomic install, nothing left after a failure) are tested with a simulated server and invented archives. The manifest's format and the signer's exact name follow Google's published repository and current releases; if Google changes them, the download fails visibly (it never installs anything unchecked) and an own `adb` still works through **Choose adb folder** (**adb-Ordner wählen**). Only `adb.exe` is checked for Google's signature; its two DLLs are covered by the archive's checksum and the HTTPS connection, then pinned. A manual smoke test with Google's real download and a real `adb.exe` is part of the release steps (docs/RELEASE.md) |
| Medium | **Phone and tablet display**: accepted residual risk of the cable's address on the phone (only devices paired in an Android browser over USB before) | While no `adb reverse` rule is set on the phone (cable out, USB mode off), another app on the phone can serve its own page at `http://127.0.0.1:<port>`, read the device key the browser stores there and later sign in over the cable as that device. (The browser way used `http://localhost:<port>` before; a phone paired in the browser over USB before pairs once more, and its old device entry should be removed on the PC, since its key stays in the browser's storage for `localhost`.) Its reach is that device's rights – with the default rights everything a device may do, most of it never while the PC is locked, and with only a line in the PC's log; restrict such a device, or better replace it with the app and remove it on the PC. The EmberDeck app closes this gap with its cable proof (threat model T32). "Secure" only describes the transport: any local process on the PC can reach the loopback listener but still needs a device key or a pairing confirmed on the PC (threat model T31). EmberDeck no longer opens a page in the phone's browser, only its own app through an entrance no other app can use, so the pairing code cannot land in another app any more (threat model T30) |
| Low | **Phone and tablet display**: the cable's port on the phone listens on the phone itself only – not yet tried on a real phone | adb's own `adb reverse` rule listens on every address of the phone (`[::]:<port>` on the Android 15 emulator), so while the cable was in, another device in the phone's Wi-Fi could reach EmberDeck's loopback listener through the phone. EmberDeck now binds its rule to the phone's own `127.0.0.1` (sent through the adb server's protocol, because adb's own client refuses that form); measured on the Android 15 emulator: with the rule set by EmberDeck's own protocol code against a real adb server, the phone listens on `127.0.0.1:<port>` instead of `[::]:<port>` and Chrome loads EmberDeck's page through it; the app was checked loading through the same rule set by the test bench's own client. The host's whole USB mode with this rule has not run against a real adb server yet (only against simulated adb answers). Only if a phone's adbd itself refuses that rule (never for an error of the adb server or the connection, which is retried), EmberDeck falls back to adb's own rule on every address (trying the loopback rule again a few times) and says so: **Not working?** shows **USB forwarding also reachable from the phone's Wi-Fi** (**USB-Weiterleitung auch im WLAN des Handys erreichbar**). Then a device in the phone's Wi-Fi could use up the loopback listener's rate limits (cable proof, pairing tries; sessions stay protected by keys) and the EmberDeck app would show `E-APP-CABLE-PROOF` (threat model T30, T31, T32). No real phone (Android 10 up to the current version) has been tried yet |
| Medium | **Phone and tablet display**: what stays on the PC | Never from a device: settings, the profile (apart from new tasks, ticks, new notes and Discord favourites, which the PC writes itself), arranging its own pages, credentials, updates (apart from installing the one the PC has ready, with **PC actions**), files (apart from sending some with **Send files to the PC**), pairing and rights. Home Assistant from a phone: lights, switches, input switches, fans, covers and media players (scripts and scenes only with **Home Assistant scripts and scenes**; thermostats are shown but not operated; no locks, alarms or cameras). Moving windows between monitors, network folders, changing the theme, showing or hiding EmberDeck, tasks for Claude Code or Codex, a tile that asks and whose details hold an address of EmberDeck itself or a `file:` address, questions of AI agents, file changes and other tools of AI requests, requests with settings the device does not show (for example Codex requests with an environment, a network approval, a policy change or terminal input), and "allow for this session" stay on the PC; Discord's text channels, messages, streams and how loud Discord itself is stay on the PC too; a device joins only a favourite, a voice channel it looked up in the Discord menu, or the call it just left (once within 60 seconds). Changing, renaming, sorting and deleting tasks, lists and notes stay on the PC too. Notices from Windows and from EmberDeck itself, texts with a path, an address or a token, and every picture stay on the PC. Videos and web wallpapers are not shown on phones |
| Low | **Phone and tablet display**: a few settings work only for cards on the PC | The long press on a card, price alerts, a pinned agent session and shortcuts of their own for programs. A phone or tablet never gets programs, addresses or sessions, and only the PC's Markets card warns. The settings of a card on a device name what is missing there |
| Low | **Phone and tablet display**: a ready update shows only while EmberDeck is open on the device | There is no push message: a page and the EmberDeck app hear from the PC only while they are open, so the card with **Install now** (**Jetzt installieren**) is there the next time you open EmberDeck. It does not show while a game runs on the PC, nor when the PC installs the update by itself (update mode **Automatic**, installed for your user only). When EmberDeck is installed for all users, it shows in both modes, and Windows still asks once at the PC |
| Medium | **From your phone**: a phone's notifications (EmberDeck app for Android only) not yet tried with a real phone | Tried in the emulator with Android 15 only, and against the real server on one PC. Still open: Google Play Protect for an update that may read notifications, makers' battery rules, a whole night without the cable, battery use and Android 10 to 14 and 16. One-time codes are recognised by their wording, so one can be missed or a harmless message held back; an app for codes or passwords that has only a brand for a name looks like any other in the list |
| Low | **From your phone**: what the card cannot do | A notification deleted on the PC stays on the phone. What you read or swiped away on the phone while the PC was off does not arrive later. If you remove the app or take Android's access away, what is already on the PC stays there for up to 24 hours. After a restart of EmberDeck the notifications come back when the app is opened or connects, or with the next one. The card stays on the PC: no phone or tablet shows it |
| Medium | **Phone and tablet display**: sending photos and files not yet tried from a real phone | Tested with the engines of Chrome and Safari against EmberDeck's real server on one PC, and with **Share** in the Android 15 emulator. Real Wi-Fi speed, Apple's chooser, a sleeping phone, a real FAT32, exFAT or full drive and a real virus scanner are still open. If iOS ends the whole Home Screen app in the background, not only its page, the page cannot say afterwards how many files have arrived; how often that happens only a real iPhone shows |
| Low | **Phone and tablet display**: limits when sending files | Up to 4 GB for each file, and 1 GB always stays free on the drive. Keep EmberDeck's page, or the app's window, open and the screen on until everything has arrived. If the page itself is loaded anew, the files have to be picked again; what is on the PC already is left out then. Over Wi-Fi files are not encrypted. On the road an iPhone or iPad cannot send files with the page used at home; the EmberDeck app can. Android's **Share** does not take a single text file; choose it on EmberDeck's page. The folder must be on a drive of this PC that can keep Windows' mark for files from outside (NTFS, not FAT32 or exFAT); folders that programs start from, and those with or above a project of an AI agent, are refused. Links and files that do something when they are looked at get `.download` behind their name. The card **From your phone** shows a symbol instead of a small picture for GIFs, very large PNGs and damaged photos, and for HEIC only a symbol if Windows cannot read it |
| Medium | **Phone and tablet display**: the EmberDeck app's limits | Android only (iPhone and iPad use the Home Screen web app). Installed and updated only over the USB cable with adb – never over the Wi-Fi or from the internet; the USB assistant installs a missing app by itself once per phone when it reaches its step **EmberDeck app**, the automatic update only replaces an older app, and a phone with an older app shows a note to plug in the cable, whether automatic updates are on or not. The update that starts when the phone is plugged in was only tried with simulated `adb` answers. Tried in the Android emulator only: not yet on a real phone, with Google Play Protect or with makers' installation blocks (Samsung **Auto Blocker**, Xiaomi **Install via USB**). The app knows one PC at a time, does not start when the phone is switched on, and needs Android 10 and Android System WebView 122. Losing EmberDeck's Android signing key would mean every phone has to remove the app and pair again (the key is kept offline; docs/RELEASE.md). The PC's **Not working?** knows every code of the app. The back button (it closes what is open on the page first) and the app's own screens letting the display go off are checked with automated tests, not yet in the emulator or on a real phone |
| Low | **Phone and tablet display**: residual risks of the app's cable proof | A program on the phone that binds the cable's port and releases it entirely between two of the app's 5-second checks, without any USB disconnect event and without a page request being refused meanwhile, is not noticed, so no restart follows (on real phones unplugging the cable fires the USB event at once; very unlikely). WebSocket connections (`ws://`) cannot be filtered by the app; the page's content security policy and code limit them to the page's own address. A cable that keeps dropping costs a restart of the app each time (spaced out from 10 seconds up to 2 minutes) |
| Low | **Phone and tablet display**: a pairing interrupted by a cable gap | If the cable goes away while the app pairs, the app restarts and the pairing may be left half done: the PC can already list the device while the phone holds no key. Pair again with **Open and pair** and remove the leftover device under **Phone & tablet → device → Settings → Device → Remove device** |
| Medium | **Phone and tablet display**: direct controls not yet tried with a finger on a real device | The gestures of the direct controls (tap, drag, long press, swipe, the timer's dial) and the **+N** sheets are tested with automated tests per widget; their shared gesture part was also checked with simulated touch in the Safari engine (WebKit) and in Edge on the PC, the phone page as a whole in WebKit at iPhone and iPad sizes. Not yet with a real touch screen on an iPhone, iPad or Android device. A card near the size at which its widget switches between buttons and direct controls may show the other style than expected (**Direct** under **Controls** makes every card direct). |
| Medium | 0.37: what was rebuilt last was tried with demo data only | An earlier test version was used on a real touch panel: the Gaming and Media views, a Discord call, Standby with Home Assistant and the audio mixer. The Discord, Gaming and Media views, the media cards, the faders and the mixer, the messages in Standby and the cards of agents at rest were rebuilt after that and tried with demo data and automatic tests in the engines of Edge and Safari (WebKit) only, as was turning while something is open. None of it was on a real phone or tablet yet. The Home Screen app was checked on iOS 27 in a virtual iPhone before the last changes of the views |
| Low | **Phone and tablet display**: the question before pairing scrolls on small or highly scaled screens | The Windows dialog **Pair this device?** (**Gerät koppeln?**) lists every right and layout; it shows all of it at once from about 1190 × 720 on. On a smaller or highly scaled screen its content scrolls with a finger, the wheel or the keyboard while its buttons stay visible |
| Low | **Phone and tablet display**: kitchen timer and do not disturb from a phone | A running kitchen timer survives a restart of EmberDeck only once the panel's interface has loaded again (it hands its copy back); a timer started on a phone keeps running and ringing as long as EmberDeck runs. **Do not disturb** from a phone needs EmberDeck's interface on the PC to be running, and a kitchen timer started from a phone decides **Do not disturb** by the last saved profile, so switching it on the PC a moment earlier may not be seen yet |
| Low | **Phone and tablet display**: built widgets' content reaches devices without the right to start | A built widget's labels, values and data sources (never its targets) also reach a device without **Start programs and shortcuts**, which then shows the widget only as a placeholder; a **View only** device's page data therefore contains built widgets' labels and Home Assistant value ids (with the Smart home area) |
| Low | **Phone and tablet display**: the one-time raise's notification can be missed | The Windows notification **Phones and tablets may now do everything** is shown once the window runs after the first start of this version; if EmberDeck ends before that, only the card in a device's settings (**Phone & tablet → device → Settings**) tells, which stays until it is closed |
| Low | **Phone and tablet display**: the backup of a device's own pages is one of the rotating automatic profile backups | Before a device goes back from its own pages to the PC's (**Same as the PC**, **Wie am PC**; with phones and tablets only: **Default pages**, **Standardseiten**), EmberDeck saves the profile as an automatic backup (**Settings → Pages & profiles**). Automatic backups rotate: only the newest five are kept, so after five more (setup re-runs, other devices going back) that backup is gone. **Undo** right after it, or switching to the backup in time, brings the own pages back |
| Medium | **Phone and tablet display** tried on one iPhone and in the Android emulator only | A pre-release build was tried on one iPhone over Wi-Fi, and the Android way and the EmberDeck app in the Android emulator (see above); every widget was measured in a test bench in every card size on phone and tablet screens (also iPhone and iPad sizes, text size up to 140 %), not on real devices; otherwise the protocol, pairing, rights, layouts and the HTTP fallback are tested with automated tests and a test client on the PC. No iPad or real Android device has been checked yet, nor other routers (client isolation, mesh) or VPNs. Reports are welcome |
| Medium | **Phone and tablet display**: Safari's live connection and the HTTP fallback not tried on a real iPhone or iPad | Safari can leave the live connection (WebSocket) hanging (a WebKit bug). The page then switches by itself to a slower connection over plain HTTP requests (one command after the other, the PC's answers over a stream) and tries the WebSocket again after a minute and whenever it comes back to the front. This is built for that case and tested with automated tests only. Someone who reads the Wi-Fi traffic can see the session id of such a connection and use it to take over its stream or end the session, not to give commands (threat model T29) |
| Low | **Phone and tablet display**: what **Not working?** cannot see | The checks of **Not working?** (**Es klappt nicht?**) only read what Windows and EmberDeck know. Not detected: a guest Wi-Fi or AP/client isolation in the router, the rules of another security program's firewall (only that one is on), and firewall rules set by a company through group policy; the help marks such causes **Please check** (**Bitte prüfen**). "Several networks on the PC" is an estimate from the first three parts of the IPv4 addresses (a /24 network). A Windows Firewall rule that blocks the port is found by these checks, but the state in **Settings → Phone & tablet** still says ready. If nothing from the PC reaches the phone at all, the phone shows only the browser's own empty or error page. If the PC's network card is shared through a Hyper-V external virtual switch, its address sits on a virtual adapter, which EmberDeck never uses, so it reports **No Wi-Fi or LAN found** |
| Low | **Phone and tablet display**: the picture of a device on the PC is a drawing | A device reports its screen (size, free edges, whether a browser's bars stand around the page) and whether it runs iOS or Android when it connects; one paired before 0.35 can have a neutral frame until then. The model is never known: camera cut-out, round button, corners and rim are typical shapes chosen from these numbers and can differ from the real device. The way a device has not been held yet is worked out from the other one. When EmberDeck shares the screen with another app, very unevenly on Android or in a large free window on an iPad, its part can be taken for the whole screen. Values no phone or tablet can have are ignored. Not compared with real devices yet |
| Low | **Phone and tablet display**: iOS 17 checked on the built files only | The blur behind cards and windows needs an older spelling of the style rule on iOS and iPadOS 17; that the build contains it is tested, and the page was checked in a newer Safari engine (WebKit). No device with iOS 17 has shown it yet. On iPhone and iPad **Glass** is a softer frosted glass without the bent edge |
| Low | **Phone and tablet display**: a page you built as a strip on purpose may be arranged anew once | The update to 0.35 arranges the landscape side of own phone and tablet pages anew where it was only a strip of the smallest cards while portrait was well filled. A page arranged like that on purpose looks the same to EmberDeck; the window **Phone & tablet** names the page, and **Undo** brings the old places back |
| Low | **Phone and tablet display**: a silent `/DEVICERIGHTS` started by an administrator lands in the administrator's account | The installer leaves the rights choice in `HKCU\Software\EmberDeck\DeviceRights` of the Windows account that runs it. A silent installation started elevated by an administrator who is not the user writes it into the administrator's registry, so the user's EmberDeck never sees it and starts with every right ticked (the default). Run the silent installation as the user, or set **Default rights for new devices** afterwards. Not tried in a real two-account installation |
| Low | **Phone and tablet display**: installer choice, its firewall rule and the hidden start not tried in a real installation | The installer page **How do you want to use EmberDeck?**, the firewall rule it creates when installing for all users and the hidden start with Windows are tested with unit tests and on the script level, not yet in a real installation and sign-in. With one monitor **Phone & tablet** is preselected, so an installation for all users also creates the rule unless you pick **Second screen** |
| Low | **Phone and tablet display**: small rough edges | A template picked in the phone and tablet setup after an update, without pairing a device in that run, becomes a phone layout, which a tablet that pairs later is not offered. The phone page's own content security policy allows live connections (`ws:`) to any host; on a phone the PC's server adds a stricter one that allows only its own address, and the page loads only EmberDeck's own scripts. It stays like this until a phone with Safari has shown that the stricter rule alone is enough (threat model T21) |
| Low | **Phone and tablet display**: window and usage behaviour tested through a model of the window code | Showing, hiding and moving the window between panel, main screen and notification area are tested with a model of the host's state and with checks on the source text, not with a real window in every case; such tests need care when the window code changes, and a mismatch between model and code could hide a mistake |
| Low | **Phone and tablet display**: the picture of a device on the PC shows the PC's own values within what the device may see | The device in the window **Phone & tablet** gets the same parts of the live data as the real one and leaves out the same drive names and Wi-Fi name, and the hardware card is checked to look the same on both. Other values inside those parts come from the PC unchanged (for example all Home Assistant entities instead of only those on the device's dashboard, Discord details, settings the device gets neutralised); the picture may therefore show slightly more than the device in such places, also the notification and Steam friends lists unfiltered |
| Low | **Phone and tablet display**: the small pictures in the window **Phone & tablet** stand still | The widgets to add and the pages at the right are still pictures. The ones you can see are taken anew from time to time (widgets about every 10 seconds, whole pages about once a minute, never while you drag, scroll or type), so a value there can be a little older than on the device. A widget whose content EmberDeck has not read yet, for example weather or news that no card shows, appears there as a shape without values. The device in the middle shows the real content |
| Low | **Phone and tablet display**: a checklist or notes card that was still empty when a device got pages of its own stays separate | EmberDeck recognises the same list or note by a number it gets with its first entry. Where the card was empty at that moment, the one on the PC and its copy on the device each start their own: what is added later in one is not shown in the other. Copied while it has an entry, a list or note is the same one everywhere |
| Low | **Phone and tablet display** and layout editor: arranging cards not yet tried with a finger on a real touch screen | Dragging, resizing and holding in the window **Phone & tablet**, and swapping and inserting widgets in the layout editor, are tested with mouse, keyboard and simulated touch on one PC |
| Low | Questions of a Claude agent in the background (optional) | Without **Answer approvals here**, the notice of such a question disappears with the main agent's next event: Claude does not say which agent a notice belongs to. With it, a question you answer in the terminal after the 110 seconds stays listed until no agent works in the background any more. Tested with simulated events, not with a real Claude session |
| Low | The 24-column grid and going back to an older version | Since 0.35 every page is in this grid. A version before 0.30.0 does not know fine pages: it pulls their widgets into its 12 × 6 grid (some may move or go onto a new page) and keeps the profile file as it was before under its own name, as for every repair. Smallest heights in the 24-column grid were checked with demo data at 1920 × 480 and 1280 × 720 (clock, hardware as tiles and as a list, network, volume, mute mic, do not disturb); a list of many sensors scrolls inside such a low card. The AI Center, drives, power plan, picture frame, weather and OLED protection can be as low as well |
| Low | Cards made lower than before and going back to 0.34.0 | Since 0.35 some cards can be lower: on the PC the AI Center (two rows instead of three) and Batteries (one instead of two), in the 24-column grid also weather, OLED protection, picture frame, drives and power plan; on tablet pages only the AI Center, on phone pages none. 0.34.0 brings a card made that low back to its old smallest height when it loads the profile. Where another card is in the way, one of the two moves to free room or onto a new page. Only when the view already has 12 pages and the page has no room left is a card left out. All other cards and all settings of the cards stay as they are. Pages of a phone or tablet whose other side arranged itself count there as arranged by hand |
| Low | Min/max temperature of the hardware widget follows the sensor schedule | The host keeps the lowest and highest value of each temperature from the readings it takes: every 2 seconds while a card with sensors is on screen, otherwise every 15 seconds, so a short peak in between is missed. The values live in memory only and start over with each start of EmberDeck or **Reset min/max** |
| Low | Window mode: keyboard shortcuts of the title bar not tried | The title bar of window mode (move, minimise, maximise, close, resize at the edges) was checked in the running app; Alt+Space, Win+arrow keys and Snap layouts were not tried with real input. Since 0.28.1 a deck that starts full screen on its panel is placed there before it appears (before, a borderless window could show for about 0.4 s on the main screen); this is tested with a model of the window code, a start right after an update has not been seen yet |
| Low | The note "EmberDeck wurde nicht normal beendet" ("EmberDeck did not end normally") can miss an end without trace | The run's marker is cleared as soon as Windows announces shutting down, restarting or signing out. When a marker is still there, a normal Windows shutdown recorded after the run (User32 1074, EventLog 6006 or Kernel-General 13, followed by a start of Windows) means no note. That run may also have ended in a way Windows did not record: ended in the task manager, crashed with Windows Error Reporting switched off, or frozen while Windows was not watching. In that case the note is missing too. The same goes for a run that ended without trace before EmberDeck was updated: the marker then names another version, and only a crash, hang or power cut that was recorded is reported. Hangs EmberDeck noticed itself (5 s or more) are kept in the marker and are still reported. Not tried with a real shutdown, restart or Fast Startup |
| Low | **Hardware** card: graphics memory (VRAM) needs a graphics chip with memory of its own and some room | A chip that uses the PC's memory (most built-in Intel ones) has no such value. On narrow cards the GPU part stays without it; a tap shows it in the details. Read on one AMD card so far; NVIDIA and Intel Arc only with test data |
| Low | Hardware details: the history starts over with every start, and is coarse without a hardware card on screen | The last hour of CPU, GPU, RAM, drive and network values is kept in memory only (nothing is written to disk) and starts empty after every start of EmberDeck. Readings come every 2 seconds while a hardware card or detail view is on screen, otherwise every 15 seconds, so a short peak in between is missed. Where the PC slept or EmberDeck was closed the line has a gap |
| Low | Hardware details: the programs with the most graphics load were verified on one PC only | The per-program graphics load and video memory come from Windows' performance counters ("GPU Engine", "GPU Process Memory") and were verified on the development PC only. A graphics driver without those counters shows the lists as not available instead of a guess; other drivers and several graphics adapters are not tried. Network traffic per program is deliberately not shown. On a phone or tablet the program lists need the data area **Windows** |
| Low | Speed test: very fast lines can read somewhat low | The data limit adapts to the measured speed (at most about 350 MB in total), so on lines of around 1 Gbit/s and more a direction ends after a few seconds and may be measured lower than the line can do. The result also depends on the server and on what else uses the line |
| Low | Speed test: measured on one real line only | Both providers were measured on one line of about 200 Mbit/s down and 40 Mbit/s up; slow lines and lines of 1 Gbit/s only against a simulated server. LibreSpeed uses one fixed public server in Frankfurt (operator Clouvider), so the farther away you are, the higher the ping. Which servers answer, and up to which size, is up to the operators. The chosen provider holds until EmberDeck is closed; then Cloudflare is the default again |
| Medium | **On the road (via Tailscale)** (optional, off by default) checked with automated tests only | The listener on the Tailscale address, the firewall rule **EmberDeck Remote Access (VPN)** (only the Tailscale network, only EmberDeck's program, TCP port 47823), the signed hand-over of the VPN address to paired devices, the pairing lockout per address, the page's change between home and the road and its one-time hand-over after an update are tested with automated tests and simulated adapters, the EmberDeck app also in the Android emulator. Not yet tried: a real Android phone with the app 1.1 on mobile data, the browser way on a real iPhone or iPad, real Windows Firewall behaviour with a second VPN. Only Tailscale is recognised (addresses in 100.64/10 and `fd7a:115c:a1e0::/48`); the PC must be on and awake; there is no HTTPS, the VPN encrypts the connection. Threat model T38 |
| Low | **On the road:** the icon of a browser page (iPhone, iPad) opens there only while the browser still has the page | The page comes from the PC's address at home, which does not answer on the road, so the browser has to keep it: EmberDeck must have been open once at home, for some seconds, after **Reachable on the road too** (**Auch unterwegs erreichbar**) was turned on. Browsers delete what they keep when space runs out or after a long time without use; then open EmberDeck once at home again. If the PC is updated while the phone is on the road, the new page opens at the VPN address (on an iPhone with the browser's bars) until EmberDeck is opened at home. On the road cards do not take their colour from the album cover, because the pictures come from another address than the page. Not tried on a real iPhone or iPad |

## Fixed

- 0.37.0: While a request of an AI agent was open, turning the phone, tablet or panel moved **Allow** under the finger, and the first
  tap could count. The approving buttons now wait for a moment again after every turn.
- 0.37.0: Some rare characters nobody can see were not marked in the commands of a request. The list is now built on Unicode's own
  properties.
- 0.37.0: A follow-up sent in the moment a Claude task ended could lose EmberDeck's approval hook, because the clean-up of the old task
  and the start of the new one used the same folder.
- 0.37.0: The tap feedback was hidden in the settings, in every other window and while the layout was customised (since 0.35.0), and
  with animation effects off in Windows it never showed (reported on Discord).
- 0.37.0: The switch for "Starting …" on phones and tablets left every other message of the same kind on (reported on Discord).
- 0.37.0: Turning a phone, tablet or panel built the cards anew: an open sheet closed, typed text was gone and a pulled slider jumped
  back.
- 0.37.0: Phones and tablets counted times on their own clock. With a clock that was off, the place in a track, the sleep timer,
  appointments, news, notifications, usage limits and the weather were off, too.
- 0.37.0: After switching to another player the place in the track could be wrong: EmberDeck took an old report of that player for new.
- 0.37.0: With **Reduce motion** on, the visualizer went on gliding beside a running game, as did the HDR switch and the progress of a
  file from the phone. Beside a game small parts of the cards still moved, and the progress bar of a file sent from a phone jumped.
  Browsers had dropped these parts of the style rules.
- 0.37.0: Codex from a current npm package was not found, and neither was a program installed while EmberDeck ran; every reason was
  shown as "Not connected". The model chosen for the Claude terminal was not passed on, and a very long Codex conversation could end the
  whole connection.
- 0.37.0: A watched Claude session that summed up its conversation in the middle of a task counted as idle.
- 0.37.0: A Claude session counted as finished with the end of its answer, although its agents still worked in the background, and the
  report of such an agent could become the session's title.
- 0.37.0: EmberDeck could end Codex's app server while an agent of a task still worked: only the task's own turn counted.
- 0.37.0: In Standby a notification lay over the clock, as did the alarm of a timer.
- 0.37.0: The PC said "Discord reports no servers" when Discord had not answered, and called a 13th favourite saved without keeping it.
- 0.37.0: A kitchen timer paused in its first second looked as if it had never started, and **Do not disturb** could stay off after a quick
  new start.
- 0.37.0: The microphone channel of the audio mixer muted only the default microphone. With another one for calls, the mixer said
  "Muted" while the call still heard you. It now covers both, like the "Mute mic" tile (reported on Discord with 0.36.1).
- 0.37.0: Store apps whose program file only has a technical name were called by it ("WhatsApp.Root") and had no picture in the
  mixer, the window list and, for the Windows media player, on the media card.
- 0.37.0: On an iPhone, EmberDeck opened from the Home Screen lay under the clock and left a wide gap at the bottom until the
  keyboard had been open once. iOS 26 and 27 make the page of a freshly opened app as much shorter as the status bar is high
  (WebKit bug 313800), with the gap at the bottom; EmberDeck had taken it to be at the top. Seen and checked on iOS 27.0.1 in a
  virtual iPhone (`scripts/iphone/Test-IPhone.ps1`), which is now part of every release's tests.
- 0.36.1: Every volume from a phone or tablet, audio profiles with saved volumes and shortcut buttons for the volume failed in
  0.36.0 (**Invalid request: volume**); the sleep timer as a button of an own widget did not start from a phone or tablet. A
  number EmberDeck itself had put into a command was refused, and the tests had only used numbers as the interface sends them.
- 0.36.1: A shortcut that took a screenshot from a phone or tablet only said "Starting …", never that the picture is on the PC.
- 0.36.0: Importing a profile file in the recovery dialog switched the file's hotkeys on, and a key press asks nobody.
- 0.36.0: Saving the profile failed when another program read the file, or its previous version, at that moment.
- 0.36.0: An export without personal data kept what stood on pages a phone or tablet layout still holds while it shows the
  Start pages (only with a profile file changed by hand; the released versions remove such pages themselves).
- 0.36.0: Half an emoji in a name, a note or a shortcut kept the whole profile from being saved, and a profile file with one
  could not be imported (found by a test).
- 0.36.0: The card of the tour was placed while a window still slid in, and jumped a few pixels a moment later. In large
  print its text ended out of sight at 800 × 480, and at 1920 × 1080 it covered the rights it explained. After the tour of
  what's new, the Start view stayed instead of the view it was started from.
- 0.36.0: Discord buttons (mute, deafen) of a widget from a file started without ever asking.
- 0.36.0: OLED protection ended when only HDR, the colours or the refresh rate of a screen changed.
- 0.36.0: The **Audio mixer** listed apps that were merely open or kept a silent stream, one app several times, and EmberDeck
  itself while its visualizer listened; with nothing playing, the Discord Stream view and devices showed every app (seen on a
  PC with headset software).
- 0.36.0: The **VRAM** tile of the Gaming view showed how busy the memory of an AMD card was instead of how full it is; on
  NVIDIA it could show the load of the memory controller.
- 0.36.0: Other sensors chosen for a hardware card showed only with its next reading, up to ten seconds later.
- 0.36.0: Rows that go on sideways, such as the sections of the settings on a small screen, could not be moved with a mouse.
- 0.36.0: Low battery messages and the warning level of drives counted only cards on the PC's pages; for a card that stands
  only on a phone or tablet they never came.
- 0.36.0: Headphones that connected while the output's fader was being dragged, or in the moment of a tap on mute, − or +, got
  what was meant for the output before; a tap to mute the microphone could open another one that took over just then.
- 0.36.0: A larger custom widget could show less than a smaller one (cut names, missing rings and switches), an action
  chosen for a ring, bar or graph did nothing, and in English a microphone switch read "on" while the microphone was open.
- 0.36.0: A PC action Windows refused inside a shortcut (for example hibernation that is switched off) said nothing. A
  refusal from Discord, or a connection to Home Assistant lost during a tap, showed only "That did not work" with a number.
- 0.36.0: The pairing window for an iPhone or iPad and the same step of the first-run setup cut off the code or scrolled
  with large print; a pairing could hang in Safari; correcting a character in the code moved the cursor to its end; a refused
  code scattered the page on a phone held sideways.
- 0.36.0: The Android app's set-up screen and **PC not reachable** were cut off on both sides after turning the phone back
  upright.
- 0.36.0: A timer could stay silent when another one was paused or ended in the same instant (found by reading the code).
- 0.36.0: An error while the frame rate measurement was being ended closed EmberDeck (found by a test, no way to cause it
  by hand is known).
- 0.36.0: The speed test showed 0 Mbit/s when an upload fitted into Windows' buffers in one go, or when the line stood still
  most of the time (found by a test).
- 0.36.0: After the PC's clock was set back, agents and Home Assistant switches reached the panel up to that much later.
- 0.35.3: Every update ended EmberDeck by force unless it had a taskbar button (off by default): the setup's polite
  request never reached its window. The next start then reported an unexpected end that was none.
- 0.35.3: An imported tile that carries several steps could start from a paired phone or tablet without a question
  (0.35.2 and earlier). An own **Windows** tile with steps, which the editor could save until then, cannot be told apart
  from an imported one and asks on devices, too, until it is made anew.
- 0.35.3: The export for sharing contained names and ids of audio devices, chosen battery devices, the picture folder
  behind Standby and an own ping address.
- 0.35.3: An iPhone or iPad from iOS or iPadOS 15.4 up to 16.4 showed `E-LOAD-FAILED` and only offered to reload; it now
  shows `E-BROWSER-OLD` and what is needed (community report).
- 0.35.3: Shortcuts with several steps and no target of their own were refused on phones and tablets, and a **Windows**
  tile with steps opened the Windows page on the PC but ran its steps on a device.
- 0.35.3: The file dialog for a program offered links and batch files that could never start; a missing program, script
  or folder was reported only with a general message; cancelling the question before a start was shown and logged as an
  error.
- 0.35.3: A frame or a lighter background stayed on a tapped widget, tile or menu bar button, also after its window had
  closed. The browser keeps the look of a mouse pointer at the last touch and shows the focus frame again when the focus
  returns; both now depend on whether a mouse or the keyboard was used last.
- 0.35.3: The smallest Discord card was 3 px too tight on an 800 x 280 phone screen, and **Do not disturb** ended with
  "…" on a low **PC controls** tile in English.
- 0.35.0: The setup hid some options (autostart, updates, start) behind its buttons, depending on the choices made,
  and its window did not fit low or strongly scaled screens.
- 0.35.0: A click on the notification area icon hid EmberDeck when it was behind another window instead of bringing
  it to the front.
- 0.35.0: The audio island lay over the cards at the top of Start pages; it now has a row of its own.
- 0.35.0: With EmberDeck hidden in the notification area after an update, the unseen what's-new card held back the
  next automatic update.
- 0.35.0: Spotify counted as connected without a valid client ID in the profile, and a failed attempt to connect
  again deleted the working sign-in. GitHub counted as signed in with a token it had refused.
- 0.35.0: Codex limits could show a single model's budget instead of the account's, and a message in an unknown form
  ended the connection to Codex.
- 0.35.0: A damaged cover in Steam's folder was never replaced by the next picture, and a game's blurred background
  could be taken instead of the sharp one.
- 0.35.0: The **Drives** widget stayed empty until the slow health and speed data had arrived; used and free space
  now come first.
- 0.35.0: The speed test (since 0.34.0) failed on fast lines: from about 130 Mbit/s on it asked Cloudflare for
  downloads of 16 MB, a size Cloudflare refuses (403). It now asks for the sizes that are served and steps down after a
  refusal.
- 0.35.0: Online services failed on PCs whose IPv6 connection leads nowhere (only the first address was tried).
- 0.35.0: One failed request ended the whole speed test, uploads on slow lines were read too high, and a refusal did
  not name provider and reason.
- 0.35.0: Two graphics cards or two drives of the same model showed the same temperature.
- 0.35.0: After a change of folder (`cd`) in a Claude Code session (optional), EmberDeck refused all its further events
  and a task without a terminal could not go on; the approval of an agent in the background disappeared with the end of
  the main agent's answer.
- 0.35.0: A widget let go outside the window while arranging stuck to the pointer, and a tap with another device
  dropped it.
- 0.35.0: The font size setting did not reach the text of many cards, and small cards cut off titles, names or
  values. Flat PC control tiles between about 104 and 130 pixels wide cut off the state, narrower ones had no name.
- 0.35.0: The **Drives** widget scrolled inside its card with three drives and all details; a very low card could
  show only the number of drives and none of them.
- 0.35.0: Cards without content cut off their text or button (media, batteries, news, Steam friends, Discord), the
  game library's button lay outside its card, and usage limits drew a crooked ring or an empty row for an agent without
  data.
- 0.35.0: The third row of the **Hardware** card was cut off at large text sizes, and the missing CPU temperature
  made a low card scroll.
- 0.35.0: A taller **Audio mixer** card could show fewer channels than a lower one, and with large text a small card
  counted too many. The Flip clock cut off AM/PM when the seconds were shown.
- 0.35.0: **Discard** and **Undo** in a phone's layout did not bring small cards from older versions back exactly.
- 0.35.0: The mute mic and do not disturb tiles flipped for a moment on a device without the right to switch them.
- 0.35.0: After pairing, the setup said a device could only look at first, whatever rights it had been given.
- 0.35.0: Keyboard focus was almost invisible on accent-coloured buttons; contrast themes hid button edges and the
  selected option.
- 0.35.0: The blur behind cards and windows was missing on iOS and iPadOS 17.
- 0.35.0: A card added to a phone's or tablet's own page in portrait stayed at its smallest size in landscape, so the
  turned page could show only a strip of tiny cards. One side now arranges itself after the other; pages the old editor
  left like that are arranged anew once, with **Undo**.
- 0.35.0: Choosing another theme could switch from dark to light or back.
- 0.34.0: The audio device widget cut off the second device on smaller cards (community report); rows are now
  compact one-liners, and **+N more** (**+N weitere**) pages through the rest when even those do not fit.
- 0.31.0: On a phone or tablet the Discord card in a call used the panel's three rows, scrolled and was cut off
  (seen on a phone turned in a browser); placeholders and other widgets could be cut off too. Every widget now fits its
  card on a device: whole entries page by page behind **+N**, nothing scrolls inside a card.
- 0.29.0: The phone and tablet page crashed (**The interface ran into an error**) when a card stored below its
  widget's smallest size sat next to another card in a full row (seen on an iPad turned sideways with the AI card
  beside the Discord card): the grid made the card larger by itself and looped. It now never grows a card on its own.
- 0.31.0: Rights for phones were unclear and shortcuts or PC controls did not work on a phone although everything
  seemed allowed (only unmarked tiles started, PC controls stayed on the PC). There is now one list of rights, every
  shortcut kind and the PC controls work behind their rights, and new devices may do everything by default.
- 0.31.0: A failed Spotify connection gave no reason; EmberDeck now names the likely cause and shows a checklist.
- 0.31.0: Do not disturb switched on by the kitchen timer appeared as an undo step when the layout editor was open.
- 0.30.0: The Discord widget kept showing "Discord refuses the saved access" (*Discord lehnt den gespeicherten Zugang
  ab*) until EmberDeck was restarted: a token Discord no longer accepted was sent again on every retry. A refused token
  is now dropped and replaced by a fresh one (community report, 0.27.0).
- 0.29.0: Android over the USB cable got a bare "403": Android's browsers report a page opened by another app as
  cross-site, which the server refused. A real page navigation to the start address is now accepted.
- 0.29.0: The phone page could stay black or empty without a word (a hanging or failing start, a browser's dark
  mode over an empty page); it now shows the logo and a loading text at once and a notice with a code when the start
  fails. Only a phone that gets no byte from the PC still shows the browser's own page.
- 0.29.0: The USB assistant said the page was opened on the phone as soon as Android took the link, even when
  nothing reached the PC; it now counts a phone as opened only once it pairs with that opening's own code, and says so
  when nothing arrived or the page was refused.

- 0.28.1: The deck on the panel could go blank when another window was maximised, the auto-hidden taskbar slid in,
  another program took the focus or laid its overlay over the desktop; the embedded browser took the deck for covered
  and stopped drawing it.
- 0.28.1: After a graphics driver reset the deck stayed white until EmberDeck was restarted; it now reloads by itself,
  a few times at most.
- 0.28.1: Two EmberDeck copies at once got in each other's way (a copy in a window dimmed the main monitor, gave back
  the panel's taskbar setting or took the focus); only the copy full screen on its panel now sets brightness, OLED
  protection, the touch cursor and the taskbar.
- 0.28.1: An update could leave the CPU sensor service stopped, and the dashboard only said the temperature was
  missing; the setup starts it again however it ends, and **Sensor status** offers **Start service**.
- 0.27.0: Home Assistant refused the live subscription of 0.26.0 (`id_reuse`: the entity subscription had a smaller
  message number than the state list before it), so the connection started again about every half minute. Found with
  the new problem report; every message now takes the next number of one counter.
- 0.27.0: 0.26.0 had no tour of what's new, although the settings, the Mixer, automatic views, the profile export
  and **Help & info** changed visibly. The next update offers it, and **Help & info** repeats it.
- 0.27.0: The tour card covered a tall highlighted area (such as the settings' section list) instead of going
  beside it.
- 0.27.0: A view with its own panel brightness (for example Standby at 40 %) left the panel at that value; the
  brightness from before now comes back when the view ends, also after quitting, a crash or the PC's sleep.
- 0.27.0: A CPU temperature the EmberDeck service reported as 0 °C (or another impossible value) was shown as a
  value; the first Ryzen X models showed Tctl, 10-27 °C above the die temperature.
- 0.27.0: Answering approvals of external Claude sessions, refreshing Claude limits automatically and reporting
  every answer were only in the AI Center, and the settings search did not find them; they are now also under
  **Settings → AI agents**. The search also finds options of single cards and opens that card's settings.
- 0.27.0: Since 0.26.0 the Claude limits refresh by themselves only when switched on, and nothing said so; the
  limits widget and the AI Center now show "automatic refresh off" with a way to switch it on, and profiles from
  before get a one-time card.
- 0.27.0: **Help & info** showed Codex as not connected while EmberDeck had only paused it (the AI Center showed
  it as ready).
- 0.27.0: Claude's multiple-choice questions (Claude Code, optional) showed no options on the panel, only that
  Claude was waiting or **Use tool “AskUserQuestion”** with **Allow**, which would have let the question pass without
  an answer.
- 0.26.0: In light themes, text on accent-coloured surfaces (primary buttons, order numbers, the approval pill)
  stayed below WCAG AA (2.8 to 4.4:1).
- 0.26.0: The smallest **PC controls** card (3 × 2) cut off the state of its lower tiles.
- 0.26.0: Price alerts of the **Markets** widget appeared as **Hardware** notifications with high priority.
- 0.26.0: Requests other than picture loads for the internal picture hosts (picture frame, covers, program icons)
  left EmberDeck as a name lookup in the home network.
- 0.26.0: A second tap on **Update now** during a download said "No update available."; a damaged update download
  failed a second time from disk before it was downloaded again.
- 0.26.0: Cancelling the setup during the driver download left the download in the temp folder; failed clean-ups
  and optional steps of the setup left no trace (now a short error log without personal data).
- 0.26.0: **Enable FPS** said nothing when the Windows prompt was declined or could not be shown, and reported
  success when Windows had not answered within a minute.
- 0.26.0: The hardware widget showed old values as live when the sensor reading hung; values older than 10 s are
  now greyed and dated. **Sensor status** showed the update time instead of the last sensor reading.
- 0.26.0: EmberDeck read every source every 2 seconds also while it was hidden or the screens were off, and
  sensors every 2 seconds without anything showing them; it asked Discord twice every 2 seconds without a Discord
  widget, and counted every program's graphics events (and asked the EmberDeck service every 2 seconds) without a game.
  Every Home Assistant state change sent all controllable entities to the dashboard at once.
- 0.26.0: Standby's OLED protection could stay off after a tap on the deck if Windows reported the deck itself as a
  busy full-screen app.
- 0.26.0: On portrait panels (600 × 1024, 480 × 800) the Media view pushed its controls past the edge and the
  Discord Stream view cut its text channel card; on bar screens the Media and Discord Stream buttons and the reset
  times of the Development view's limits were cut off.
- 0.26.0: A **Timer** widget only reported that it ran out while it was on screen; on another view or page the
  notification came only after going back.
- 0.26.0: Narrow **Audio mixer** cards showed the microphone but not the output.
- 0.26.0: The minus button of sliders kept its German name in English, and a slider jumped back to the old value
  for a moment after a change.
- 0.26.0: The Media view's timeline could keep showing the finger's position after an interrupted gesture, and Page
  Up and Page Down did nothing.
- 0.26.0: **Mute mic** only muted the default microphone; a different communications microphone (used by Discord
  or Teams) stayed open while the tile showed muted.
- 0.26.0: The live frequency bars stayed flat after the default output changed, until they were hidden once.
- 0.26.0: A program ending during the audio read made the whole audio display "not available" for one update.
- 0.26.0: Choosing a default audio device reported success even when Windows did not apply it.
- 0.26.0: The mixer did not list apps that Windows plays on another output than the default one.
- 0.26.0: Spotify error answers that were not JSON showed a parser message instead of the last list.
- 0.26.0: The Spotify heart showed an error message every 30 seconds while Spotify did not answer.
- 0.26.0: A Spotify search text longer than 100 characters broke the library window.
- 0.26.0: The Spotify library showed an error message every 15 seconds while Spotify did not answer, and a
  dashboard without Spotify wrote a Spotify error to the log at start.
- 0.26.0: In light themes the saved-key and connection rows in **Integrations** and **Home Assistant** were dark
  boxes with dark text (1.04-1.19:1).
- 0.26.0: Secondary widget text (times, units, sources) was below 4.5:1 in many places in the light themes (up to
  53 texts in **Honey bear** with demo data) and on bright scenes in the dark ones; price changes in red reached 3.7:1.
- 0.26.0: The **Development** view let the agents' limits freeze and showed old values as current; its approval
  button read "2 Approvaln open" in English.
- 0.26.0: Messages at start came in the last session's language instead of the profile's.
- 0.26.0: The **Flat dark** theme was called "Plain" in English (two translations for one German text).
- 0.26.0: A **Shortcuts** widget showing a group without shortcuts was an empty card.
- 0.26.0: The setup's template descriptions, the top of the settings' section list and the last entry of the
  **Notifications** widget were cut at their edge; the setup's screen, template, take-over and theme choices had no
  arrow keys.
- 0.26.0: An access token Spotify refused before it ran out showed "Please connect again", although a renewed token
  worked.
- 0.26.0: **Save and check** stored CoinGecko and Twelve Data keys without checking them.
- 0.26.0: The settings and documentation said SteamGridDB only learned games without a cover, while it was asked
  for nearly every installed Steam game; Steam games now use Steam's own pictures first.
- 0.26.0: Falling back to the previous profile version happened silently, and two saves later the unreadable file
  was gone; now it is announced and the file is kept.
- 0.26.0: A profile saved just under 2 MB could be unreadable at the next start (the indented file is larger).
- 0.26.0: After a power cut `profile.json` could be empty (no flush before the swap); a cut-off profile list hid
  all other profiles.
- 0.26.0: A daily backup was the state after the first change of a day, a damaged one was never replaced, and
  restoring it showed the raw parser error.
- 0.26.0: A missing setting such as `columns` or `accent` made a profile unreadable; check messages did not say
  where the problem was.
- 0.26.0: A notification that could not be saved disturbed the service that sent it.
- 0.26.0: The recovery dialog offered only daily backups and showed host texts in German in the English interface.
- 0.26.0: The suggested hotkeys Ctrl+Alt+E and Ctrl+Alt+M blocked "€" and "µ" on German keyboards (AltGr).
- 0.26.0: **Restore default layouts** kept no copy of the replaced pages and their notes.
- 0.26.0: **Fetch weather** without a chosen place showed the weather at 0° N, 0° E; the ping target was fixed to
  `1.1.1.1`.
- 0.26.0: A failed save outside edit mode was only a short message.
- 0.26.0: With the 6-column grid, a template (reset, setup, import) put widgets on half cells; edit mode then
  threw back every move.
- 0.26.0: Portrait hid widgets of dense pages although they would have fitted, and hidden widgets could not be
  reached in edit mode.
- 0.26.0: **Pages & profiles** opened from a fixed view edited that view's old, invisible layout; each key in a
  page name was its own undo step.
- 0.26.0: Undo in edit mode also took back changes from before editing (for example the accent colour).
- 0.26.0: Overlapping widgets in a saved profile were left out when loading instead of being moved.
- 0.26.0: A warning threshold in an old layout of a fixed view still raised hardware notices.
- 0.26.0: A Discord pop-out stayed "always on top" after EmberDeck ended unexpectedly; many Discord mentions created
  one notification each.
- 0.26.0: Guessed start files of EA app, Battle.net and Windows-listed games were started without asking.
- 0.26.0: Games without artwork (also those shown with their program icon when a SteamGridDB key is set) were looked
  up on every start; a short network outage hid covers until a restart.
- 0.26.0: Own Wallpaper Engine projects were missing, and Wallpaper Engine installed later was only found after a
  restart.
- 0.26.0: Full screen did not cover panels below 800 × 480 at their scaling (portrait 600 × 1024, bar panels, small
  panels at high scaling); the window-mode minimum size stayed active.
- 0.26.0: **Screens off** waited for every window on the PC and could freeze the dashboard on a hanging program.
- 0.26.0: Quick brightness changes on a slow DDC/CI monitor could end on an older value.
- 0.26.0: After standby the cursor guard's mouse hook, an ended frame-rate measurement and a frozen interface were
  not checked again.
- 0.26.0: A panel on another port or graphics card was no longer found; a manual start without the panel gave no
  hint.
- 0.26.0: Hiding the taskbar on the panel also removed it from other additional screens and kept it hidden after
  closing.
- 0.26.0: FPS permission reported success although the account was not added (Microsoft and work accounts).
- 0.26.0: Level bars and switches could become invisible or ambiguous in Windows contrast themes.
- 0.26.0: Tapping the full-screen deck activated EmberDeck, so a game lost its focus and keyboard shortcut tiles
  reached EmberDeck instead of the intended program.
- 0.26.0: A Wallpaper Engine web wallpaper and animated GIF backgrounds kept running while a game ran, in Standby
  and with reduced motion; theme card decoration ran at the display's rate even while gaming.
- 0.26.0: A news feed entry with many unclosed `<script>` tags kept the whole app busy for minutes (quadratic text
  clean-up on the interface thread).
- 0.26.0: A small picture file with huge dimensions (from a news feed) took gigabytes of memory when decoded.
- 0.26.0: Two Spotify requests at the same moment renewed the access token twice, which could end the connection.
- 0.26.0: Home Assistant state-rule notices were removed on reconnect while entities were still unavailable.
- 0.26.0: A picture frame whose pictures could not be loaded requested them endlessly.
- 0.26.0: The approval dialog opened by itself with **Allow** active at once, so a tap that was already on its way
  could approve an agent's command.
- 0.26.0: A notification banner covered the title of the approval dialog and other windows; the "Approval waiting"
  pill and a banner overlapped.
- 0.26.0: Claude Code hooks, setup and terminal start did not run on Windows' default execution policy
  (Restricted).
- 0.26.0: Without EmberDeck, the approval hook of background Claude Code tasks gave no answer, so tools your own
  Claude settings allowed ran without asking.
- 0.26.0: A Codex error that Codex retries itself marked the task as failed, and the idle check then stopped the
  Codex app server in the middle of the task.
- 0.26.0: The Codex app server and `claude auth status` were started every minute, also in games and without any
  agent view; without Codex an error went to the log every minute.
- 0.26.0: The Claude usage check spent a request on the Claude plan every 15 minutes without being asked for, and
  limits counted as old after 3 minutes in the AI Center but never in the widgets.
- 0.26.0: Codex installed through npm was shown as not installed.
- 0.26.0: A hanging Claude command-line call stayed in the background after its time limit, and helper processes
  (Codex app server, background Claude tasks) kept running after an EmberDeck crash.
- 0.26.0: Every answer of an observed Claude session became a notification.
- 0.26.0: The Claude terminal start split tasks with quotation marks apart (Windows PowerShell 5.1) and failed on
  long tasks; terminal sessions stayed "running" after the terminal was closed.
- 0.26.0: A terminal approval that ran out of time or met a closed EmberDeck was declined instead of leaving the
  decision to Claude's own dialog.
- 0.26.0: An approval whose Claude hook had already ended stayed open and its answer was reported as delivered.
- 0.26.0: Every Claude tool call waited for EmberDeck's observation hooks (about half a second each), and tasks
  started from EmberDeck started a PowerShell for every status event.
- 0.26.0: Expected rejections of other Claude sessions filled the log (91 % of all lines).
- 0.26.0: The Codex context window showed the thread's token total instead of the current use.
- 0.26.0: Codex approvals settled elsewhere stayed open on the panel; unsupported Codex requests were declined
  silently.
- 0.26.0: Agent session lists grew until a restart; agent changes waited for the next 2-second update.
- 0.26.0: The command-line self-test wrote the Claude account e-mail into its report and overwrote the open
  approvals of a running EmberDeck.
- 0.26.0: A crash of the embedded browser (WebView2) left the deck empty until a restart, without a log entry.
- 0.26.0: An error in one widget emptied the whole interface (no dock, no settings) until a restart, and interface
  errors left no trace in the log.
- 0.26.0: Widget settings were lost without a word when the window was closed with Escape, the X or a tap beside it.
- 0.26.0: A note or setting changed within about a second before **Quit EmberDeck**, the tray icon's quit or an
  update restart was not saved.
- 0.26.0: **Quit EmberDeck** closed the dashboard on a single tap, without asking.
- 0.26.0: In edit mode the **Widget** button had no name for screen readers when the menu bar showed only symbols;
  hint cards were dialogs that never got the focus.
- 0.26.0: On a guide page opened from the settings, Tab and Escape went to the settings behind it; from the setup
  the guide was hidden behind the setup. Windows left links and expandable sections out of the Tab loop.
- 0.26.0: When the setup ran again from the settings, Tab moved on into the settings left open behind it.
- 0.26.0: Choice buttons had no arrow-key navigation (one Tab stop per option); the open settings section and the
  number of search hits were not announced to screen readers.
- 0.26.0: Accent colours were read out as hex codes and list buttons only as "Remove"; the widget library repeated
  a pink warning on every card, and its search never took the focus.
- 0.26.0: Saved keys and tokens, Spotify's access and all notifications were deleted with one tap; own themes,
  builder templates and single notifications could not be brought back; resets and the removal used a second tap that
  ran out silently.
- 0.26.0: Restoring a backup replaced the profile with one tap, and its message pointed to an undo arrow that only
  exists in edit mode.
- 0.26.0: A profile (for example another person's) was deleted with one tap, without asking; a page with widgets
  was removed in the settings with one tap.
- 0.26.0: After about twelve resets or new setups all profile places were taken by automatic backups and the next
  reset stopped with "At most 12 profiles."
- 0.26.0: Four shortcut icons near the 500 KB limit made the profile larger than 2 MB; nothing was saved any more
  and the interface only showed a timeout after 90 seconds.
- 0.26.0: A failed interface start saved the default dashboard over the real profile.
- 0.26.0: One unknown widget, dock entry or setting (for example from a newer version) made the whole profile and
  its backups unreadable; only "Start over" was left.
- 0.26.0: An imported profile brought the other PC's monitor id, so the deck hid itself after the next start.
- 0.26.0: A profile switch the dashboard could not complete let the next switch overwrite the other profile.
- 0.26.0: A profile export meant for sharing contained the weather location, monitor id, program paths, notes and
  feed addresses.
- 0.26.0: Switching profiles, restoring a backup or starting over deleted the own backgrounds (copied pictures and
  videos) and forgot the picture frame folders of the other profiles; the clean-up only looked at the profile being
  saved.
- 0.26.0: Behind a proxy on the PC or in the home network every online service failed with "Addresses in the
  local network are not allowed"; imported games added by hand started without a question; the confirmation before a
  shortcut showed raw profile text; when updating, the setup offered a desktop-shortcut tick without effect.
- 0.26.0: Web wallpapers could connect anywhere and probe EmberDeck's background and slideshow files; waiting
  approvals were stored with full file contents; stepping back in the tour into the previous chapter left a dark
  screen; release notes showed raw Markdown; old update downloads stayed after a manual update.
- 0.26.0: An automatic update could start although a game had been launched while it downloaded; a failed update
  was tried again automatically after every start; after a failed check (offline at start) the next one came only 12
  hours later.
- 0.26.0: **Just for me** in a folder of one's own was updated as an installation for all users.
- 0.26.0: Updates and the setup closed every EmberDeck.exe on the PC (development copies, other accounts); an update
  just for me failed while another account ran EmberDeck.
- 0.26.0: **Cancel** while the setup closed EmberDeck had no effect; a sensor service that did not start after an
  update left EmberDeck closed; a setup run as administrator started EmberDeck elevated; the uninstaller did not close a
  running EmberDeck first.
- 0.26.0: Uninstalling with "keep my data" left EmberDeck's Claude Code hooks active, so every Claude event started
  PowerShell for nothing.
- 0.26.0: A missing WebView2 runtime only produced a technical error message at start.
- 0.26.0: A controller chosen in the Batteries widget was lost after every restart; two equal controllers or two
  similarly named mice were merged into one entry, hiding the lower battery.
- 0.26.0: Sensor thresholds warned again on every swing around the limit; they now use a 5 % hysteresis and at
  most one notice per sensor every 10 minutes.
- 0.26.0: Home Assistant refused local short names, `.lan` and `.home.arpa` addresses as "public", retried a
  refused token every 30 s for good and reported switching and the test notification as successful even when Home
  Assistant refused them; the test needed an undocumented script.
- 0.26.0: All-day appointments were read as midnight UTC (wrong day or too long outside Central Europe); a failed
  calendar silently disappeared from the list.
- 0.26.0: A failed weather refresh hid the last weather; Steam friends showed old online states as current; a slow
  feed or picture server could keep the news widget loading for good.
- 0.26.0: A calendar request that failed showed "No events"; the window switcher showed "No open windows" and the
  Markets widget kept loading when their request failed; weather, calendar, window list and prices put up a message
  on every failed background refresh (every 4 seconds for the window list).
- 0.26.0: Weather codes 1–3 all read "Cloudy" and the symbol was always sun and cloud; kept weather of any age
  could be shown after failed refreshes; an unexpected weather answer could break the card; small cards did not name
  the weather source.
- 0.26.0: In the hardware card every GPU sensor carried the graphics card's name, a clock or fan was always above
  the warning threshold (also raising a high-priority notification), many chosen sensors cut off the first rows, and a
  failure of the sensors was only visible elsewhere.
- 0.26.0: Usage limits kept the old percentage after the reset time (Codex); Home switches that did not fit were
  hidden without a hint; game covers were asked for twice when the widget and the library showed them at once.
- 0.26.0: Different games with similar names, or two games of the same launcher with exactly the same name, were
  merged in the library; pictures with ".." in their name were never shown.
- 0.26.0: An unreachable network drive could block the hardware sensor update; an AMD in-process CPU temperature
  of 0 °C could hide the service value.
- 0.26.0: A failed window start (for example a data folder without write access) left an invisible EmberDeck process
  that blocked every further start.
- 0.26.0: A read-only or locked log file could turn an error report into a crash; failures of background tasks were
  not logged.
- 0.26.0: A protection check that kept failing was repeated every two seconds.
- 0.26.0: Missing interface files, a read-only data folder or a missing WebView2 runtime led to an empty window or a
  raw error text at start.
- 0.26.0: A damaged `home-assistant.json` blocked Home Assistant setup, disconnecting and the settings; an
  unreadable or missing token showed "EmberDeck could not start" at every start although the app ran.
- 0.26.0: Several settings files were written directly, so a power cut could leave half a file (for example the
  profiles list, which then fell back to "My profile").
- 0.26.0: An error in one part of the regular update (drive removed while read, locked notifications file) discarded
  the whole update; values that kept timing out were shown as current.
- 0.26.0: A hanging Windows storage provider could freeze all Windows data while the Drives widget was visible.
- 0.26.0: Audio, network, background copies and game artwork, game start and folder scan ran on the interface thread
  and could make the deck stall.
- 0.26.0: A push (media, audio, Discord) that arrived during the regular update could be overwritten with the older
  value.
- 0.26.0: File dialogs open longer than 90 seconds ended in a time-out message while the dialog was still open.
- 0.26.0: Raw English exception texts (sometimes with paths) reached the interface as error messages.
- 0.26.0: "Last played" was rewritten every two seconds for tracks without a cover; the GitHub history was written
  directly on every refresh.
- 0.26.0: A damaged or briefly locked `photos.json` emptied all picture frame sources.
- 0.26.0: A Home Assistant state list over 8 MB caused an endless retry loop; switch states stayed visible after
  disconnecting; reconfiguring could let the old connection loop overwrite the new one.
- 0.26.0: In the setup the marked screen was not used after **Next**; the summary said "Not chosen yet" and
  EmberDeck stayed on the old monitor.
- 0.26.0: German words in the English interface ("21 Uhr", "Aus", screen-reader names of accent colours, mode
  buttons and the theme export).
- 0.26.0: The German interface showed decimal points in RAM, data rates and sensor values ("15.3 GB").
- 0.26.0: The unreadable-profile dialog showed an X that did nothing, and the dashboard behind it looked usable.
- 0.26.0: Input fields in the setup and on guide pages were navy next to the warm dialogs.
- 0.26.0: The English Discord button **Deafen** read "Deafened", like a state.
- 0.26.0: The **AI Center** widget pushed its open button out of the card in its standard size.
- 0.26.0: PC actions broke long German names in the middle of a word ("Energiespar-en"); on 800 × 480 panels the
  group's tiles were only 28 px high.
- 0.26.0: Widget texts went down to 7.5 px on small panels; timer presets, checklist rows and **Library** in the
  games widget were 40 px high.
- 0.26.0: Custom widget: titles and names made of digits ("1999", "007") showed as numbers ("1.999", "7"); state
  words and action labels were German in the English interface.
- 0.26.0: Ticks in a note sat inside a button (screen readers announced them as part of it).
- 0.26.0: Without the PawnIO driver, or on a processor the CPU sensor service does not read, the hint mostly said
  the service's value was out of date instead of naming the cause.
- 0.26.0: Imported feeds at `.fritz.box` addresses were fetched without asking (the interface's home network rule
  differed from the host's).
- 0.26.0: Home Assistant with the token of a user without administrator rights: the refused notification event
  ended the whole connection in a loop; switches and calendars now stay connected.
- 0.25.2: Narrow Media widgets let their buttons run past the card's edge, and in English the timer kept "+1
  minute" on small cards; two CSS rules matched the German button labels only.
- 0.25.2: The deck stuck out of a portrait 1080 × 1920 panel (cut off on the right) when that panel used another
  Windows scaling than the main monitor; Windows resized the window while it moved onto the panel.
- 0.25.2: In the media view a long song title pushed the play controls below the edge of the player card.
- 0.25.2: Spotify liked songs and recently played only showed "not reachable": Spotify had paused them for about
  12 hours because the heart asked "is this song liked?" with every player refresh; the real reason was hidden.
- 0.25.1: The tour of what's new froze on its last step behind a full-screen shade, because its card was
  placed off screen when the highlighted settings entry was scrolled out of view.
- 0.25.0: Epic Games games (for example Fortnite) were missing from the library and could not be started since
  Epic's new launcher; it keeps its game list per user and no longer writes the classic manifests. Starting a game
  that was still listed made it disappear with "Game not found".
- 0.25.0: Tapping the touch panel pulled the mouse cursor onto it; it jumped back after a moment but stayed
  invisible until the real mouse moved.
- 0.25.0: While OLED protection was on, the notice **End OLED protection** lay above every dialog and the settings
  and also appeared next to the OLED tile; the hint on the black screen vanished after 10 seconds.
- 0.25.0: A song tapped in Spotify **Liked songs** played alone instead of continuing with the following songs.
- 0.24.0: "Windows data is out of date. Checking the connection." stayed for good after a single gap of more than
  12 seconds; only the very first full update set the connection back. It now disappears with the next update.
- 0.24.0: A Windows media session that stopped answering (seen with Spotify) froze the regular update and the
  media buttons; every media request now has a 3-second limit, and every slow part of the update has its own limit.
- 0.24.0: The interface process grew and slowed down over hours (on the reference PC about 1 GB and half a CPU
  core after 1.5 hours), so lists and checks seemed to load forever; causes were the theme motion at the display's
  rate behind the glass cards and the album cover resent inside every media update.
- 0.24.0: Connecting Spotify reported "Windows action did not answer in time" when the browser sign-in took longer
  than 90 seconds; Spotify messages had broken umlauts.
- 0.24.0: Discord was refused after an update while EmberDeck ran with admin rights (pipe owner compared with the
  Administrators group instead of the account) and came back only after the next start.
- 0.24.0: Discord text channel lists stayed empty for good after one failed request; the switched-off message
  pointed to the wrong settings.
- 0.24.0: Connected integrations (Home Assistant, SteamGridDB, the Discord application, online services) looked
  like they still needed setting up, because a saved key showed only as an empty input field.
- 0.22.1: A window that opened while OLED protection was on (for example a Windows error message) appeared above
  the black screen and stayed there; the black screen now moves back in front within half a second.
- 0.21.1: OLED protection failed with "An Application Control policy has blocked this file" when Smart App
  Control refused the second `EmberDeck.exe` it started; the black screen now runs inside EmberDeck itself, and the app
  no longer starts any of its own files.
- 0.20.0: After an automatic update EmberDeck came back with administrator rights and the Discord connection was
  refused until a manual restart; the updater no longer starts the installer elevated.
- 0.20.0: OLED protection could leave a screen black with no visible way back (for example after removing the
  widget); the black screen explains how to end it and the deck always offers **End OLED protection**.
- 0.20.0: Dragging a widget into a place without room only reported "Invalid widget position or size"; the layout
  springs back and the widget is marked red with a reason.
- 0.20.0: The mixer widget showed a half strip at its edge and listed background tools; it shows whole strips and
  only the apps people adjust (adjustable on the widget).
- 0.20.0: Small Discord widgets had no way to the setup; accent dots were oval; album covers took up to 15 s.
- 0.19.0: Home pages get their own portrait grid (6 × 12) instead of being scaled; selectable in the setup.
- 0.19.0: The setup can be cancelled while installing (a new installation until all files are copied, with roll
  back) and ends on its own page.
- 0.19.0: The setup step "Design" at 800 × 480 shows a large preview (title above the choices).
- 0.19.0: In "Customise layout" the title bar no longer covers the labels of the hardware, PC controls and
  shortcuts widgets.
- 0.19.0: The ping to `1.1.1.1` only runs while a ping is shown.
- 0.19.0: CPU temperature on AMD Ryzen through the EmberDeck service; the graphics card is preferred over an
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

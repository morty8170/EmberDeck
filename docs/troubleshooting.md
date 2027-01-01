# Troubleshooting

Start with **Settings → Help & info → Check connections**. It
shows the state of Home Assistant, weather, sensors, FPS, audio, Codex, Claude Code, Discord and the network, with a
direct way to the fix for several of them.

- [Windows protected your PC (SmartScreen)](#windows-protected-your-pc-smartscreen)
- [EmberDeck does not start](#emberdeck-does-not-start)
- [The second screen is not used or not found](#the-second-screen-is-not-used-or-not-found)
- [Touching the panel controls the wrong screen](#touching-the-panel-controls-the-wrong-screen)
- [The phone or tablet cannot connect](#the-phone-or-tablet-cannot-connect)
- [Everything is too small or too large](#everything-is-too-small-or-too-large)
- [A widget shows no data](#a-widget-shows-no-data)
- [CPU temperature or FPS are missing](#cpu-temperature-or-fps-are-missing)
- [Home Assistant is not reachable](#home-assistant-is-not-reachable)
- [A token, key or secret is rejected](#a-token-key-or-secret-is-rejected)
- [Codex or Claude Code is not ready](#codex-or-claude-code-is-not-ready)
- [The screen stays black (OLED protection)](#the-screen-stays-black-oled-protection)
- [The taskbar disappeared from the panel](#the-taskbar-disappeared-from-the-panel)
- [EmberDeck is not in the taskbar](#emberdeck-is-not-in-the-taskbar)
- [Updating does not work](#updating-does-not-work)
- [Discord is "not connected"](#discord-is-not-connected)
- [A battery shows no level](#a-battery-shows-no-level)
- [Online services: GitHub, feeds, markets, Steam friends, Spotify](#online-services-github-feeds-markets-steam-friends-spotify)
- [Restore my dashboards or start over](#restore-my-dashboards-or-start-over)
- [Reporting a problem](#reporting-a-problem)

## Windows protected your PC (SmartScreen)

EmberDeck's setup is not code-signed yet. Code-signing certificates cost money every year, and Windows SmartScreen
warns about every program that is new and unsigned, whether it is safe or not.

1. Make sure the file comes from this repository: the **Download for Windows** button or the **Releases** page.
2. Compare its checksum with the line for `EmberDeck-Setup-<version>.exe` in `SHA256SUMS.txt` from the same release
   (`EmberDeck-Setup.exe` is the same file under a fixed name):
   `Get-FileHash -Algorithm SHA256 .\EmberDeck-Setup*.exe`
3. In the SmartScreen window choose **More info** → **Run anyway**.

Please do not turn SmartScreen or your antivirus off.

**Smart App Control** (Windows 11) blocks unsigned programs completely and offers no *Run anyway*. While it is on,
Windows may block the setup, updates, starting EmberDeck again, its CPU-temperature service and the uninstaller; a
window that is already open keeps working. **Settings → Security & compatibility** (*Einstellungen → Sicherheit &
Kompatibilität*) shows which parts Windows actually blocks, confirmed or only suspected, and leads to the right page in
Windows Security. Turning Smart App Control off lowers the protection for every program on the PC; whether it can be
turned on again in Windows Security depends on your Windows version. Everything about it, step by step:
[Windows security and EmberDeck](windows-security.md).

If a shortcut or game tile shows **Windows blocked the program from starting** (**Windows hat den Programmstart
blockiert**), Smart App Control or another Windows policy refused that program, not EmberDeck. **Details** in the
message opens the overview.

## EmberDeck does not start

- **WebView2 is missing:** EmberDeck says so at start and offers to open Microsoft's download page. Run the setup
  again; it offers to install the Microsoft Edge WebView2 Runtime (or
  [download it from Microsoft](https://developer.microsoft.com/microsoft-edge/webview2/)).
- **Nothing happens at sign-in:** autostart only opens EmberDeck when the chosen panel is connected, and waits up to
  30 seconds for Windows to find it. Connect the panel and start EmberDeck from the Start menu.
- **It is already running:** EmberDeck runs once per data folder and lives in the notification area next to the clock
  (perhaps under **Show hidden icons**), not in the taskbar. Click its icon, or start EmberDeck again from the Start
  menu: both bring the running deck back. A show/hide hotkey works as well, if you set one.
- **"EmberDeck could not start":** the message names the cause. Its interface files are missing (incomplete
  installation, antivirus quarantine): run the setup again, it repairs the installation and keeps your data. Its data
  folder cannot be written to (folder permissions, a portable copy in a read-only folder): check the folder named in
  the message. The message closes EmberDeck, so the next start tries again.
- **Windows shows "Unknown Hard Error", or EmberDeck closes without writing a log:** Windows stopped EmberDeck before
  it could start itself, so EmberDeck has nothing to report. The Windows popup alone does not name the reason; these
  do:
  1. Open **Reliability Monitor** (type *reliability* in the Start menu; German Windows: *Zuverlässigkeitsverlauf*),
     click the EmberDeck.exe entry and choose **View technical details**. The exception code and the faulting module
     are the important lines.
  2. Or save Windows' crash entries for EmberDeck to a file on the desktop (PowerShell):
     `Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1026} -MaxEvents 50 | ? Message -match 'EmberDeck' | fl TimeCreated,Id,Message > "$env:USERPROFILE\Desktop\emberdeck-crash.txt"`
  3. Try once with your antivirus paused, or with an exception for EmberDeck's program folder. Some antivirus
     programs load their own modules into every program at start, which can stop it at once.
  4. Install pending Windows updates; a Windows 10 that has not been updated for years can be the cause too.

  Attach the details or the file when you [report a problem](#reporting-a-problem).
- **Still nothing:** open the log (**Report a problem → System overview → Open log**, or
  `%LOCALAPPDATA%\EmberDeck\emberdeck.log`). It
  contains only error types and areas, no personal content, and helps when you [report a problem](#reporting-a-problem).

## The second screen is not used or not found

- In Windows **Settings → System → Display**, the panel must be set to **Extend these displays**, not *Duplicate*.
- In EmberDeck open **Settings → Display & devices** and choose the screen. In the first-run setup, select the
  screen on the map and press **Next**.
- If the panel is unplugged while EmberDeck runs, EmberDeck minimises and returns when the panel is back. Started by
  hand without its panel, EmberDeck waits in the notification area and says so once in a Windows notification
  (**Panel not found**); click it to show the deck on the current screen and choose another one.
- After moving the panel to another port or graphics card, EmberDeck recognises it by its model and shows the deck
  there again (notice **Panel found again**). With two identical panels it cannot tell them apart; choose the screen
  again in **Settings → Display & devices**.
- **The deck is cut off at the edge** (seen on a portrait 1080 × 1920 panel with a different Windows scaling than the
  main monitor): update to the latest version. EmberDeck now checks that it covers exactly its panel right after a
  change of scaling, resolution or orientation (and every two seconds as a safety net) and puts itself back.
- USB panels sometimes need their own driver or a separate power supply; check the panel's manual.

## Touching the panel controls the wrong screen

Windows sometimes assigns a touch panel to the main monitor. The setup's screen step says so when Windows reports the
touch on another screen than the one you chose (some drivers report no screen; then only the general hint appears).
Choose **Help & info → Assign touch to the screen** and follow Windows' instructions: touch the screen that shows the text, and press
<kbd>Enter</kbd> on the other screens. The same tool is in Windows **Control Panel → Tablet PC Settings → Setup**.

## The phone or tablet cannot connect

This concerns the optional [phone and tablet display](phone-and-tablet.md). **Settings → Phone & tablet** shows the
state of the server with its reason. Start with **Not working?** (**Es klappt nicht?**) there: you choose the device,
the connection and what the phone shows, EmberDeck checks the network profile, the firewall (also blocking rules), the
adapter, the server, the cable and whether the phone's request reached the PC, and lists the steps, with a button where
it can do one itself ([details](phone-and-tablet.md#not-working)). A phone that shows a code such as `E-BOOT-TIMEOUT`
or `fetch-site`: see [Error codes](phone-and-tablet.md#error-codes). The page's address with `#diag` shows what the
phone itself knows about the connection. The usual causes:

- **The network is “Public” in Windows** (**Das Netzwerk ist in Windows „Öffentlich“**): EmberDeck only serves a
  Private network. Set the **Network profile type** of the Wi-Fi or Ethernet connection to **Private network** in
  Windows (**Open network in Windows**, **Netzwerk in Windows öffnen**, in the settings leads there).
- **Firewall rule missing** (**Firewall-Freigabe fehlt**): use **Allow** (**Freigeben**) in the setup or in **Settings →
  Phone & tablet**. A firewall rule that blocks the port does not change the state in the settings (the server still
  shows as ready); **Not working?** finds it.
- **The phone page stays empty or dark without any text:** nothing from the PC reaches the phone (firewall, network,
  isolation); **Not working?** shows whether the phone's request arrived.
- **A VPN, a guest Wi-Fi, router client isolation, another subnet in a mesh, or mobile data:** phone and PC must be on
  the same home network and reach each other.
- **The PC sleeps or is off**, or EmberDeck is not running.
- **Address changed** (**Adresse geändert**): the PC got a new address. The server moves to it by itself, but the
  devices still look for the old one: on an iPhone or iPad, delete the EmberDeck icon and pair again; plug an Android phone with the EmberDeck app in by USB
  once and open the app, then it gets the new address without a new pairing. A fixed address for the PC in the router
  helps for good.
- **No Wi-Fi or LAN found** (**Kein WLAN oder LAN gefunden**): EmberDeck only uses real network adapters; behind a
  Hyper-V external switch it finds no usable address.
- **On an iPhone or iPad the page takes a few seconds longer to connect:** Safari's live connection sometimes hangs;
  the page then switches to a slower HTTP connection by itself.
- **The EmberDeck app for Android does not install or connect:** the USB assistant and **Not working?** name the app's
  code (`E-APP-…`, for example a phone that does not allow installing over USB, Google Play Protect or another
  EmberDeck app) and the steps; see [The app's codes](phone-and-tablet.md#the-apps-codes).
- **An Android browser asks for the EmberDeck app instead of pairing:** a new Android device connects through the app.
  On the PC choose **Pair a device**, then your Android device, and plug it in when the dialog asks for it; see [The
  EmberDeck app](phone-and-tablet.md#the-emberdeck-app-android).
- **The phone asks to be plugged in although it works:** the PC brings a newer version of the EmberDeck app. It is only
  installed over the USB cable, with USB debugging on; until then the old one goes on working.
- **A widget or button on the phone says "Not shared with this device"** (**Für dieses Gerät nicht freigegeben**): the
  right or data area is off for that device; the message names where on the PC to allow it (**Phone & tablet → device →
  Settings → Rights**; the data areas are in the same place).

The full list with fixes, and what to do for the iPhone, is in [Troubleshooting](phone-and-tablet.md#troubleshooting)
of the phone and tablet guide.

## Everything is too small or too large

- **Settings → Appearance → Display size** scales the whole interface from 100 % to 175 %, like
  Windows scaling. Text already grows with the resolution; small wide panels such as 1540 × 720 look best at 100 %.
- **Font size** in the same place changes only the text.
- Portrait panels get their own arrangement of the Home pages. If the panel is rotated in Windows later, or EmberDeck
  picks the wrong orientation, set it under **Settings → Pages & profiles → Orientation** (**Ausrichtung**).

## A widget shows no data

- The widget says what is missing; tap it or check **Check connections**.
- **Weather:** a location is needed (**Settings → Weather**) and an internet connection.
- **Media:** only players that report to Windows appear (most music apps and browsers do). Start playback once.
- **Home switches, calendar:** need [Home Assistant](integrations.md#home-assistant).
- **Discord, AI widgets:** need their [integration](integrations.md).
- **Sensors:** **Settings → Sensor status** shows the last reading and explains missing values. Some boards and
  graphics drivers simply do not report certain values; EmberDeck then shows them as unavailable.

## CPU temperature or FPS are missing

**Settings → Sensor status** and **Help & info** tell you which of these applies:

| Reason | Fix |
| --- | --- |
| The processor is neither Intel nor AMD from Zen on (older AMD processors are not read) | None at the moment |
| The PawnIO driver is missing | Run the setup again (for all users) and leave **Also install the driver for the CPU temperature** (*Treiber für die CPU-Temperatur mitinstallieren*) switched on under **Options**, or install PawnIO from its official page |
| EmberDeck is installed just for you, so there is no service | Reinstall for all users (uninstall first; your data stays) |
| The CPU sensor service is stopped (seen after an update) | In **Sensor status** choose **Start service** (*Dienst starten*) and confirm the Windows prompt; **Settings → Report a problem** offers the same button. If it stops again at once, run the setup again for all users; it repairs the installation and your data stays |
| The CPU sensor service reports an impossible value (for example 0 °C), so the temperature stays empty | Create a report under **Settings → Report a problem** and share it with a bug report, naming your processor |
| FPS are missing and **Enable** is offered (installation just for you) | Choose **Enable**, read what it does, tap **Ask Windows**, confirm the Windows prompt and sign in to Windows again. "Not granted" means the prompt was declined; if Windows did not add the account (some Microsoft and work accounts), install for all users instead |
| FPS are missing although a game runs (the game was not detected) | Add its process name in **Settings → Automatic modes** |

## Home Assistant is not reachable

- Open the same address in a browser on this PC. If that fails, the address, port or network is the problem.
- Use the address including the port, for example `http://homeassistant.local:8123`. If `.local` names do not work in
  your network, use the IP address.
- Public `http://` addresses are refused for safety; use `https://` or your local address.
- After changing the address, paste the token again (tokens are bound to the address on purpose).
- If you use a reverse proxy, it must allow WebSocket connections.

The status under **Settings → Home Assistant** names the cause:

| Status | Fix |
| --- | --- |
| *Address not found* | Check the spelling; if `.local` or short names do not resolve in your network, use the IP address |
| *Connection refused. Is the service running, and is the port right?* | Home Assistant is not running or listens on another port (default `8123`) |
| *Certificate not trusted* | The server's HTTPS certificate is self-signed or does not match the name. Under **Settings → Home Assistant** choose **Check certificate**, compare the fingerprint with the one your browser shows and choose **Trust this certificate** if it matches; or use a certificate Windows trusts (for example from your reverse proxy) |
| *The certificate has changed* | Home Assistant presents another certificate than the one you confirmed (for example after a renewal). Check and confirm the new fingerprint the same way |
| *Time-out* | Home Assistant or the network does not answer; check VPN, firewall and proxy |
| *Token invalid – please enter it again in the settings* | EmberDeck stops trying (Home Assistant can block a PC after failed sign-ins). Create a new token and save it |
| *Settings damaged – please set it up again in the settings* | The saved Home Assistant settings could not be read (for example after a power cut); EmberDeck kept them as `home-assistant.json.broken` in the data folder. Enter address and token again |
| *Home Assistant does not know this service* (on **Send test notification**) | Create the script `emberdeck_test` shown in the settings (also in the [guide](integrations.md#home-assistant)) |
| *Home Assistant refused the subscription* | Home Assistant refused the live updates of the switches and watched entities; EmberDeck tries again with growing pauses. Check that the token's user still exists and has access, or create a new token |
| *Connected*, but the notification *Notifications from Home Assistant not subscribed* appeared and notifications from automations do not arrive | The token belongs to a user without administrator rights; Home Assistant lets only administrators subscribe to EmberDeck's event. Switches, calendars and rules keep working. For notifications, create a token as an administrator user and save it |

## A token, key or secret is rejected

- **Home Assistant:** the token may have been deleted or belong to another user. Create a new long-lived token and
  save it again.
- **Discord:** check the Client ID and reset the Client Secret in the Developer Portal; the application must belong to
  the account that is signed in to Discord on this PC. EmberDeck shows Discord's reason (unknown client ID, signed
  in with another account, missing permission).
- **SteamGridDB:** the key is checked when you save it; a key SteamGridDB refuses later shows a warning under
  **Settings → Integrations**, and EmberDeck stops asking SteamGridDB. Create a new key on the SteamGridDB website and
  save it there.
- **Codex / Claude Code:** the sign-in belongs to these programs. Sign in again under **Settings → AI agents**
  ([Codex or Claude Code is not ready](#codex-or-claude-code-is-not-ready)).

Never post a token or key in an issue. Masked values like `abcd…` are enough.

## Codex or Claude Code is not ready

**Settings → AI agents** (**Einstellungen → KI-Agenten**) shows the state of each agent with the next step as a button
([how connecting works](integrations.md#connecting-codex-or-claude-code)). Both are optional.

| State | What helps |
| --- | --- |
| **Not installed**, although the program is there | **Already there? Look again**. EmberDeck looks where the makers' installers, npm and Windows' package manager put the programs |
| **Not installed**, and the card asks for "App Installer" | This Windows has no package manager. Install "App Installer" from the Microsoft Store and choose **Look again**, or install the program the way its maker describes it |
| **Being installed** does not end | The window of the package manager waits for a key at its end, or for an answer. It may lie on your other screen |
| **Signing in**, but there is no page or window | The browser or Claude Code's window may lie on your other screen. **Open the page again** (Codex), or **Cancel** and start again. A sign-in ends by itself after 10 minutes |
| Codex gets no code, or the sign-in with a code is not completed | Allow signing in with a device code in ChatGPT's security settings, or use **Sign in with ChatGPT** |
| **Not signed in to ChatGPT** | Codex is signed in with an API key or another provider. EmberDeck starts no tasks with that, because each one could cost money. **Sign in with ChatGPT** changes the sign-in of Codex on this PC, also in your terminal |
| **Does not start** | The card names the reason. **Try again** first; **Get the latest version** opens the package manager, which installs a newer version if there is one |
| *EmberDeck runs with administrator rights* | Installing and signing in are refused then. Close EmberDeck and start it normally |
| **Switched off** | EmberDeck was started with `--no-agents`. Start it without that option |

## The screen stays black (OLED protection)

The other screen was blacked out by OLED protection (often switched on by accident from **PC controls**). Any of these
ends it:

- Click or tap the black screen, or press <kbd>Esc</kbd> or
  <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>O</kbd>. The black screen always shows these hints in dim, slowly
  drifting text, brighter when the mouse moves.
- On the deck, tap the OLED tile. If the page has no OLED tile, **End OLED protection** (**OLED-Schutz beenden**)
  appears above the menu bar; removing the widget that started it also ends it.
- Started by Standby (**Also turn on OLED protection**): any click, tap or key ends it.
- If EmberDeck closes, the black screen goes with it; if EmberDeck stops responding, the black screen closes by itself
  after five seconds.

If turning OLED protection on reports that the emergency hotkey is already taken, another program uses that key
combination. Choose another letter under **Emergency hotkey** (**Notfall-Hotkey**) in the OLED widget's settings.

## The taskbar disappeared from the panel

That is intended: while the panel is a secondary screen, EmberDeck hides the Windows taskbar on it. Turn it off in
**Settings → Display & devices**. Turning it off, closing EmberDeck and uninstalling EmberDeck restore your previous
Windows setting (EmberDeck applies it again when it starts).

- **Panel is your only second screen:** EmberDeck also turns off the Windows setting **Show my taskbar on all
  displays**, so the taskbar stays off the panel after Explorer restarts. It only affects the panel.
- **Two or more additional screens:** that Windows setting would remove the taskbar from the other screens too, so
  EmberDeck leaves it on and only hides the taskbar on the panel itself.
- When EmberDeck closes, it shows a taskbar it hid on the panel again.

## EmberDeck is not in the taskbar

Since 0.21.0 EmberDeck runs from the notification area next to the clock instead of the taskbar. Windows may put new
icons under **Show hidden icons** (the small arrow); drag the EmberDeck icon next to the clock to keep it visible.
Click it to show or hide the deck. For a taskbar button as before, turn on **Also show in the taskbar**
(**Auch in der Taskleiste anzeigen**) under **Settings → Display & devices** (**Anzeige & Geräte**).

## Updating does not work

**Settings → Help & info → Updates** shows what happened.

| Message | What to do |
| --- | --- |
| GitHub is limiting requests right now | Wait a while and tap **Check now** again. |
| Update check failed | Check the internet connection. Firewalls must allow `api.github.com`, `github.com` and `objects.githubusercontent.com`. |
| The update signature is invalid / the installer checksum does not match | Nothing was installed. Download the new setup from the [releases](../../../releases/latest) yourself, check it against `SHA256SUMS.txt` and report the problem through a [private security report](../SECURITY.md). |
| Update cancelled: the Windows confirmation was declined | An installation for all users needs administrator rights once. Tap **Update now** again and confirm. |
| Update not installed: the Windows confirmation was declined or the installer stopped | Tap **Update now** again and confirm the Windows prompt. The installer's log (`Setup Log <date>.txt`) is in the Windows temp folder (`%TEMP%`). |
| This copy does not update itself | Test copies with their own data folder (`--data-dir`) are updated by hand from the release page. |

- Close EmberDeck if the setup cannot close it, then run the setup again.
- The installation type cannot be switched during an update (for all users ↔ just for me). Uninstall first (keep the
  data), then install the other type.
- An update can only be cancelled until it starts replacing files. If an update fails while copying files, simply run the setup again; it repairs the installation. Your data is never
  touched by an update.

## Discord is "not connected"

- **After an update to 0.19.0 or earlier:** the automatic update could start EmberDeck again with administrator rights;
  then the Discord connection is refused. Close EmberDeck and start it normally (from 0.20.0 on the updater no longer
  does this).
- **"Discord refuses the saved access"** (*Discord lehnt den gespeicherten Zugang ab*): EmberDeck first fetches a new
  access token by itself (from 0.30.0 on; before, only a restart helped). If the message stays, the Discord app on this
  PC is signed in with another account than the one that owns the application or is listed in it as a tester. Sign in
  to Discord with that account, or connect again under **Settings → Integrations**.
- **"Discord rejected the application":** check the client ID and secret in **Settings → Integrations**, or open the
  guide page (**Guide and setup** on the Discord widget). New values work within a few seconds, without a restart.
- **The application was suspended in the Discord Developer Portal:** Discord officially opens its local interface only to
  approved applications, and may suspend an own application. The portal shows the reason and how to appeal. You can
  create a new application and enter its ID and secret. EmberDeck only asks Discord for one access token for your own
  application and then talks to the Discord app on your PC; it sends no messages.
- **The large microphone key says Muted although Discord shows your microphone on:** Windows or the server mutes you. The line
  below the word says which; one tap undoes it, except a mute by the server.
- **Text channels say Discord does not allow them:** reading messages (`messages.read`) only works for applications
  whose developer or tester you are. Use the application you created yourself, signed in with the same account, or
  switch **Show text channels in EmberDeck** off again.

## A battery shows no level

- The **Batteries** widget lists devices that do not report a level as *Found, but not readable*, with the reason. It
  never invents a value; "≈" marks a level worked out from a voltage or from coarse steps.
- **Nothing but Bluetooth devices and controllers:** check **Ask wireless receivers for battery levels** (**Akkustand von
  Funkempfängern abfragen**) in the widget's settings. Switched off, EmberDeck shows only what Windows knows.
- **Logitech:** move the mouse or press a key so the device wakes up; a silent device is asked again after a minute, one
  that answers every 5 minutes while the widget is shown. Some Logitech headsets use their own protocol and stay
  unreadable.
- **Flydigi controllers and wireless keyboards on a 2.4 GHz receiver:** only the [listed ones](integrations.md#hardware-sensors)
  are read. Switch the controller on or press a key; a charging keyboard shows no percentage.
- **Bluetooth:** EmberDeck shows the same level as **Windows Settings → Bluetooth & devices**. If Windows shows none,
  the device does not report one.
- **Razer:** only the wireless mice listed in the [integrations guide](integrations.md#hardware-sensors) are read. Move
  the mouse so it wakes up; a mouse that does not answer three times in a row is asked again after 15 minutes or once you are back at the PC. This
  has not been tried with a real Razer mouse yet; please report what you see.
- Devices of other manufacturers with their own software (for example other Razer devices, Corsair or SteelSeries
  devices) are not supported yet.

## Online services: GitHub, feeds, markets, Steam friends, Spotify

- **GitHub "limit reached":** without a token GitHub allows 60 requests per hour for your whole internet connection.
  The widget keeps the last values and shows when new ones come. Use a longer interval, fewer repositories or a
  [token](integrations.md#github).
- **A feed is rejected:** check the address in a browser; it must be RSS or Atom. Addresses on the internet that point
  into your own network are refused on purpose; type the local address itself (for example `http://nas.local/feed`).
- **Behind a proxy:** online services work through the Windows proxy setting or `HTTPS_PROXY`, also with a proxy on
  this PC or in your network (filter, VPN or company software). EmberDeck then checks the target address instead of the
  proxy; because the proxy looks up names itself, the protection against requests into your home network is weaker
  there (the log notes "System-Proxy erkannt" once).
- **Shares are missing:** shares, ETFs and indices need a free Twelve Data key; the free plan mainly covers US
  exchanges.
- **Steam friends empty:** set **Profile → Privacy → Friends list** to *Public* in Steam and check the SteamID in
  **Settings → Integrations**.
- **Spotify does not connect:** **Settings → Integrations → Spotify** names the likely cause (**Cause:**, **Ursache:**)
  and shows a checklist; **Check Spotify settings** (**Spotify-Einstellungen prüfen**) runs the checks that need no
  sign-in. The usual causes, in the order to check them:
  - **“redirect_uri: Not matching configuration”** or **“INVALID_CLIENT: Invalid redirect URI”** in the browser: the
    redirect URI in the Spotify app must be exactly `http://127.0.0.1:43819/callback`, accepted with **Add** and saved
    with **Save** – in the app whose client ID is entered in EmberDeck. Spotify checks it only after sign-in, so
    EmberDeck cannot warn earlier.
  - **“INVALID_CLIENT: Invalid client”**: the client ID is wrong; copy it again from the developer dashboard.
  - **Your account is not allowed:** add it under **User Management** in the Spotify app (at most 5 people).
  - **The app's owner has no Premium:** Spotify refuses apps in development mode whose owner has no Premium.
  - **Port in use:** another program uses `127.0.0.1:43819`; close it and connect again.
  - New developer accounts may have only one app: delete extra apps.

  Playing, the queue and device switching need Spotify Premium for the listening account too. More in
  [Spotify](integrations.md#spotify).
- **Spotify asks for a break:** Spotify limits how often an app in development mode may read some parts of your
  library (liked songs, recently played, the heart). When the limit is used up, Spotify blocks those parts for a while,
  sometimes for hours; the library then says until when (**Spotify bittet um eine Pause: wieder möglich um … Uhr**) and
  shows the last list it loaded. Playing, the queue, playlists and devices keep working. Nothing to do but wait; asking
  again during the pause would only make it longer, so EmberDeck waits by itself.

## Restore my dashboards or start over

- **Settings → Pages & profiles:** restore one of the daily backups from the last 14 days, or switch to another
  profile.
- **Help & info → Reset**: reset the design, the home dashboard or everything. EmberDeck saves the
  current state as a profile first.
- **Help & info → Run setup again** runs the setup again without losing anything.
- If EmberDeck reports that the profile cannot be read, it offers the latest backups or a fresh start and leaves the
  damaged file untouched.

## Reporting a problem

1. Open **Settings → Report a problem** (*Problem melden*). Pick what it is about, say in one line what happened and
   how often, and tap **Check** (*Prüfen*). EmberDeck looks for known causes on your PC and in its own state, for
   example Smart App Control blocking EmberDeck, a refused Home Assistant token, a missing screen or an outdated
   WebView2, and shows each one with a fix button. **Did that help?** (*Hat das geholfen?*)
   <p align="center"><img src="media/settings-report.webp" width="80%" alt="Report a problem: a suspected cause, Home Assistant refuses the token, with its fix and the question whether that helped"></p>

2. If not, tap **No, show the report** (*Nein, Bericht ansehen*). The preview shows exactly the text that will be
   saved: a short summary at the top (it fits one Discord message), then the details. User name, PC name, paths,
   addresses, device and media names and tokens are replaced, and EmberDeck never copies error messages of Windows or
   other programs into it ([what exactly is in it](PRIVACY.md#export-diagnostics-deletion)).
   **Just create the report** (*Nur Bericht erstellen*) skips the questions. If the interface itself does not respond,
   use **Report a problem** in the menu of EmberDeck's icon next to the clock.
3. **Save report** (*Bericht speichern*) puts `EmberDeck-Report-<ID>.txt` into your **Downloads** folder and shows it in
   Explorer; nothing is uploaded. Start a post in the bug forum on the
   [EmberDeck Discord](https://discord.gg/pysEp7V2RD) (optional) or [open a bug report](../../../issues/new/choose),
   attach the file and paste the summary (**Copy summary**, *Kurzfassung kopieren*) into your message. Do not add tokens,
   addresses, personal names or screenshots with private content.
   - A rare error? Switch on **Detailed log for the next session** (*Ausführliches Protokoll für die nächste Sitzung*)
     under **Report a problem**, restart EmberDeck, wait for the error and create the report then. It switches itself
     off after that session, at the latest after 24 hours.
   - If the setup itself fails, the Windows temp folder (`%TEMP%`) holds `EmberDeck-Setup-errors-<time>.log` (only
     steps and error codes, written only when a step failed) and Inno Setup's `Setup Log <date>.txt` (names the
     installation folder; have a look before you share it).
4. Security problems go [through a private report](../SECURITY.md), not an issue.

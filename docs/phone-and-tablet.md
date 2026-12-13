# Phone and tablet display

German version: [phone-and-tablet.de.md](phone-and-tablet.de.md).

EmberDeck can show its dashboard on an iPhone, an iPad or an Android phone or tablet, instead of or next to a second
monitor. This is **optional and off by default**. EmberDeck still runs on your Windows PC; the phone only displays
the dashboard over your home network and, if you allow it, operates a few things.

> [!IMPORTANT]
> The connection over Wi-Fi is **not encrypted** (plain HTTP in your home network). It is meant for a network you
> trust. Read [Rights and privacy](#rights-and-privacy) and [Limits](#limits) before you use it.

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Setup](#setup)
- [Pairing a device](#pairing-a-device)
- [The device centre](#the-device-centre)
- [Rights and privacy](#rights-and-privacy)
- [Switching the mode](#switching-the-mode)
- [Keeping the screen awake](#keeping-the-screen-awake)
- [Kiosk mode](#kiosk-mode)
- [OLED and battery](#oled-and-battery)
- [Android over USB](#android-over-usb)
- [Troubleshooting](#troubleshooting)
- [Limits](#limits)

## How it works

When you turn it on, EmberDeck starts a small web server on your PC. It listens on **one** private address of your
home network and on one port (default `47823`, changeable), and only while Windows calls that network **Private**.
You open a page on the phone, pair it once, and from then on the phone shows your dashboard and reconnects by itself.

- The pairing record, rights and layouts per device are stored **on the PC**; the phone only keeps its own device key.
- The phone shows a read-only copy of the data that the PC already reads. EmberDeck does not read your contacts, photos
  or files from the phone.
- If the PC is off or asleep, the phone says so calmly (for example "PC is asleep or off · last connected 22:14") and
  keeps trying; when the PC is back it continues without you doing anything.
- After an EmberDeck update, the phone reloads itself ("EmberDeck was updated – reloading in 5 s").

## Requirements

| | |
| --- | --- |
| **PC** | EmberDeck on Windows 10 (2004 or later) or Windows 11, connected to a home network (Wi-Fi or cable) that Windows calls **Private**. The PC must be on and not asleep. |
| **iPhone / iPad** | iOS or iPadOS **17** or later (18.4 or later recommended). |
| **Android** | Android 10 or later with Chrome **122** or later. |
| **Same network** | Phone and PC in the same home network (same subnet). A guest network, a VPN or mobile data does not work (see [Troubleshooting](#troubleshooting)). |
| **Firewall** | One Windows Firewall rule, **EmberDeck Remote Display**, for TCP port `47823`, private network and local subnet only. The installer creates it if you choose it; otherwise EmberDeck asks once. |
| **USB (Android, optional)** | A data cable and USB debugging on the phone. Google's Platform-Tools (`adb`) are found on the PC or loaded from Google on your click. See [Android over USB](#android-over-usb). |

No account, no cloud service and no app from a store is needed on the phone.

## Setup

### In the installer

A new installation shows the page **Wie möchtest du EmberDeck nutzen?** (*How do you want to use EmberDeck?*) with
three cards:

- **Zweiter Bildschirm** (*Second screen*): a small monitor or touch panel next to the PC.
- **Handy & Tablet** (*Phone & tablet*): iPhone, iPad or Android in the same Wi-Fi. No second monitor needed.
- **Beides** (*Both*).

It is preselected as **Zweiter Bildschirm** if Windows reports more than one monitor, otherwise as **Handy &
Tablet**. You can change it any time under **Settings → Display & devices** (**Einstellungen → Anzeige & Geräte**).
With **For all users** and a phone or tablet choice, the installer also creates the firewall rule (it has
administrator rights anyway). With **Just for me**, EmberDeck asks later through a Windows prompt, once. Updates do not
ask again. The silent installer takes `/REMOTE=1` for the same effect.

### First start

The first-run setup takes over the choice (you can change it in its first step, also with only one monitor). For
**Handy & Tablet** it adds these steps:

1. **Wie nutzen?** (*How to use it?*): the choice from the installer.
2. **Netzwerk prüfen** (*Check network*): green ticks, or clear help: the network is **Öffentlich** (*Public*) with a
   button to set it to private in Windows, the firewall rule is missing with a button **Freigeben** (*Allow*), or no
   Wi-Fi or cable network was found.
3. **Gerät koppeln** (*Pair a device*): a large QR code with the address and a short code below it. See
   [Pairing a device](#pairing-a-device).
4. **So sieht es aus** (*This is how it looks*): a live preview in a device frame. Pick **like my PC dashboard
   (automatic)** or a template (**Kompakt**, **Medien**, **System**, **Smart Home**) and rotate the preview.
5. **Wach halten** (*Keep awake*): tips that fit the detected device, see [Keeping the screen awake](#keeping-the-screen-awake).
6. **Fertig** (*Done*): EmberDeck now runs in the notification area. The switch **Mit Windows starten (unsichtbar im
   Infobereich)** (*Start with Windows (hidden in the notification area)*) lets it start with Windows.

With **Beides**, the known screen step comes first, then steps 2 to 5.

### After an update

If you already use EmberDeck on a second screen, nothing changes by itself: the usage stays and the server stays off.
After the update, a small card top right says **Neu: EmberDeck auf Handy oder Tablet** (*New: EmberDeck on a phone or
tablet*) until you answer it, after the release notes and never during the tour, the setup, the layout editor, Standby
or OLED protection. **Einrichten** (*Set up*) runs only steps 1 to 6 above, with **Beides** preselected if EmberDeck
runs full screen on a panel, otherwise **Handy oder Tablet**. Your profile is saved first, and **Abbrechen** (*Cancel*)
restores everything. Your PC dashboard stays as it is: a template picked in step 4 becomes a layout of its own for the
device paired in step 3 (without one, EmberDeck offers it when a device pairs). **Später** (*Later*) shows the card once
more after 7 days, and **Später** on that card ends it; **Kein Interesse** (*Not interested*) hides it for good.
**Settings → Phone & tablet** (**Einstellungen → Handy & Tablet**) is always there.

## Pairing a device

Pairing connects one phone or tablet to this PC. You do it once per device.

1. On the PC open **Settings → Phone & tablet** and tap **Gerät koppeln** (*Pair a device*), or use the same entry in
   the menu of EmberDeck's icon next to the clock.
2. **Android (and other browsers):** scan the QR code with the phone's camera and open the link. The QR code
   carries a one-time secret; it is valid for **120 seconds** and works once. On an iPhone or iPad do not pair in
   Safari: a pairing made there is not kept by the Home Screen app. Follow step 3 instead.
3. **iPhone and iPad:** first add the page to the Home Screen. In Safari choose **Share → Zum Home-Bildschirm**
   (*Add to Home Screen*) and open EmberDeck from there. Then pair inside that Home Screen app with the **short code**
   that the PC shows; it is valid for **10 minutes**. (The Home Screen app does not share the browser's data, so it
   cannot use the scanned link.)
4. The phone shows its name and a **comparison code**. The PC shows the same code in a Windows dialog: compare them
   and confirm there. Only after this confirmation the device is saved. The default choice of the dialog is
   **Abbrechen** (*Cancel*).
5. Choose the rights and the layout for the device (see below). The phone then shows the dashboard.

A new device may only **look** at first; **Bedienen** (*Operate*) is a separate right you grant per device. After
several wrong attempts the pairing window closes, and after repeated failed windows pairing is locked for a while.

## The device centre

The device centre is where you set up phones and tablets, **on the PC**. With the mode **Handy & Tablet** only, the
EmberDeck window on the PC becomes the device centre; with **Beides** it opens as a large dialog (**Settings → Phone &
tablet → Geräte & Layouts öffnen**, *Open devices and layouts*, or the same entry in the notification area menu).

- **Device bar:** every paired device with name, phone or tablet symbol, a connection dot and a badge
  **Automatisch** (*Automatic*) or **Angepasst** (*Customised*). Next to it **Gerät koppeln** and **Vorschau ohne Gerät**
  (*Preview without device*), which shows a typical iPhone, large iPhone, Android phone, small Android phone, iPad,
  large iPad or Android tablet, so you can plan before a device is paired.
- **Live preview:** the real page with real data in the real aspect ratio. **Größe: wie Gerät** (*Size: like device*)
  uses the size the device reported; you can also rotate the preview or let the device show its name for 5 seconds
  (**Identifizieren**, *Identify*).
- **Layout, per device:**
  - **Automatisch (wie PC)** (*Automatic, like the PC*, default): the device shows your PC's start dashboard,
    arranged automatically. In portrait it uses the portrait arrangement. New widgets that you add on the PC appear on
    the device by themselves. To hide a widget on one device only, tap it in the preview and choose **Auf diesem Gerät
    ausblenden** (*Hide on this device*), or switch it off in the list **Ausgeblendet** (*Hidden*), where you also get
    it back; the device stays automatic.
  - When several devices use the same layout, it says **gilt für 2 Geräte** (*applies to 2 devices*); **Eigenes Layout
    für dieses Gerät** (*Own layout for this device*) separates it with a copy. **Layout verwenden** (*Use layout*)
    chooses which layout a device uses.
  - **Anpassen** (*Customise*, for a paired device): copies the current arrangement into pages of the device's own
    (**Angepasst**, *Customised*), and the preview becomes editable: move and resize widgets right there, open a
    widget's settings with its gear, and use the tools above the preview: the two arrows **Rückgängig** /
    **Wiederholen** (*Undo* / *Redo*, also Ctrl+Z and Ctrl+Y), **Verwerfen** (*Discard*, back to the start of this
    editing), **Widget** (adds a widget to this layout only), **Seite** (*Page*, adds a page), **Löschen** (*Delete*,
    the page shown) and **Fertig** (*Done*). **In der Vorschau bearbeiten** (*Edit in the preview*) starts editing
    again later. Your PC dashboard never changes. While the PC's own layout editor is open, the device centre's does
    not start, and opening the device centre ends the PC's.
  - **Wieder automatisch** (*Automatic again*): first saves your profile as an automatic profile backup (named after
    the layout, "… eigene Seiten …", under **Settings → Seiten & Profile**, *Pages & profiles*), then the device follows
    the PC's start dashboard again; the message right after it offers **Rückgängig** (*Undo*). Automatic backups
    rotate: only the newest five are kept.
  - **Neu vom PC** (*New from the PC*): a widget you add to the PC's start dashboard later is offered once to a
    customised layout: **hinzufügen** (*add*) puts a copy on the device's pages, **ignorieren** (*ignore*) leaves it
    out for good.
  - **Layout übernehmen von …** (*Copy layout from …*): copies the pages of another device layout into this one
    (with **Rückgängig** right after it).
- **More per device:** name, text size, orientation (automatic, portrait, landscape), automatic views on or off, start
  page, **Nacht abdunkeln** (*Dim at night*), screensaver (off, clock or black) after a number of minutes, pixel shift,
  rights and data areas.

Hidden or per-device layouts are part of the profile (without secrets), so a profile export may carry them; the
pairing keys never are.

## Rights and privacy

EmberDeck keeps this deliberately small.

- A new device may only **show** (**Nur ansehen**). **Bedienen** (*Operate*) allows music, volume and smart home
  switching, per device. The level for starting programs, **Programme starten (nur per USB)** (*Launch programs, USB
  only*), works only over the USB cable, never over Wi-Fi (see [Android over USB](#android-over-usb)).
- **Never from a phone:** settings, credentials, AI agent approvals, updates, files, windows.
- **Home Assistant from a phone:** only lights, switches, input switches, fans, covers and media players. Scripts and
  scenes only if you allow them for that device. No locks, alarms or cameras.
- **Discord:** muting works only on the PC.
- **Data areas per device:** a device only gets the data areas you allow. **Calendar, notes, photos and notifications
  are off by default** for each device. A widget whose area is off shows a calm area "Available on the PC", never
  empty or invented values.
- Videos and web wallpapers are not shown on phones.
- The phone shows a small dot for the connection state and a discreet note **WLAN · unverschlüsselt** (*Wi-Fi ·
  unencrypted*).
- Long-press the edge of the phone's screen to open the **device sheet**: choose page or view, get help with keeping
  the screen awake, or **Gerät vergessen** (*Forget device*). Everything else is set up on the PC.

What is stored and sent is listed in [Privacy](PRIVACY.md#phone-and-tablet-optional-local-server). In short: the server
settings in `remote.json` and the pairing data in `remote-devices.bin` (Windows DPAPI) are never part of the profile,
exports, backups or reports; device layouts (no secrets) are part of the profile and can be exported. Nothing leaves
your home network.

**Never forward the port in your router.** EmberDeck never opens router ports itself (no UPnP), and the display is
meant for your home network only.

**Security notes.** The connection is plain HTTP, so someone who can read your Wi-Fi traffic can see what the phone
shows. The device key is derived from the pairing secret and public values: anyone who sees the QR code or the code
**and** records the pairing can work out the key, and for the manual code an offline search of 80 bits is possible
(very expensive, not impossible). Pair only in a network and at a moment you trust. A lost device can be removed on the
PC (**Settings → Phone & tablet**); it is disconnected at once. More in the [threat model](security/THREAT_MODEL.md)
(German).

## Switching the mode

**Settings → Display & devices** (**Anzeige & Geräte**, formerly **Windows & monitor**) has **EmberDeck zeigen auf**
(*Show EmberDeck on*): **Zweiter Bildschirm** (*Second screen*), **Handy & Tablet** or **Beides** (*Both*). The change
takes effect at once and says what happens (for example "The server starts, the PC window becomes the device
centre").

- **Second screen:** as before; the server is off and paired devices are paused.
- **Phone & tablet:** the server is on, the PC window is the device centre, and EmberDeck starts hidden in the
  notification area. The panel care for a second monitor (keeping the deck on the panel, taskbar handling) is off.
  The PC window has the normal Windows title bar; its close button only hides it, the server keeps running (a
  Windows notification says so the first time). Quit with **EmberDeck beenden** (*Quit EmberDeck*) in the menu of the
  notification area icon.
- **Both:** the panel works as before and the server is on; the device centre is a dialog. In window mode (full screen
  off) the close button hides the window as well.

Nothing is lost when you switch back to **Second screen**: paired devices stay (paused) with their layouts.

**Settings → Phone & tablet** has: on/off with the state and its reason, the device list (name, connected, rights,
remove), **Gerät koppeln**, **Geräte & Layouts öffnen**, the firewall rule and **Per USB (Android)** (*Over USB*).
The menu of EmberDeck's icon next to the clock has **Handy & Tablet** (ticked when on), **Gerät koppeln…** and
**Geräte & Layouts…**. **Run setup again** includes the new choice.

## Keeping the screen awake

A phone that goes dark is no dashboard. Over Wi-Fi a web page **cannot** keep the screen awake (the browser's wake lock
needs a secure connection or `localhost`). EmberDeck does not pretend otherwise; use the phone's own settings.

| Device | What to do |
| --- | --- |
| **iPhone / iPad** | **Settings → Display & Brightness → Auto-Lock → Never**, or use **Guided Access** (**Settings → Accessibility → Guided Access**; triple-click the side button) to pin the app and keep the screen on. |
| **Android** | Turn on **Stay awake while charging** in the developer options, or keep the screen on in the phone's display settings, or use **screen pinning** (**Settings → Security → App pinning**; names vary by maker). |

Over USB (Android) the page keeps the screen awake by itself, see [Android over USB](#android-over-usb).

## Kiosk mode

For a permanent display use the system's own lock: **Guided Access** on iPhone and iPad, **App pinning** on Android.
They stop accidental swipes out of the page. On the iPhone, the Home Screen app is the way to get a page without the
browser's bars, because the iPhone has no full screen function for web pages.

## OLED and battery

- At night the phone dims (**Nacht abdunkeln**), and after a time without a touch it can show a clock or black
  (screensaver); a tap wakes it. A slow pixel shift moves the picture a little. These are done by the page with CSS and
  work on every device; they do not change the phone's real brightness (that is up to you), and EmberDeck's OLED
  protection and monitor brightness (DDC/CI) of the PC never act on a phone.
- A phone that is on all day, charging all day, ages its battery. Many phones offer a **charge limit** (for example
  80 %) in their battery settings; use it. Keep the phone cool and out of direct sun.
- A bright screen on an OLED phone can burn in. Use the dimming, a black screensaver and a low brightness.

## Android over USB

**Settings → Phone & tablet → Per USB (Android)** (*Over USB (Android)*) connects an Android phone or tablet through a
USB cable instead of the Wi-Fi. Like the whole phone and tablet display it is **optional and off by default**.

With the cable EmberDeck opens a private path from the phone to the PC (`adb reverse`). The phone then opens
`http://localhost:47823`, which the browser treats as a secure context: the page keeps the screen awake by itself, the
connection does not use your Wi-Fi at all, and programs can be started from tiles once you allow it for the device.
**This is for Android only: an iPhone cannot be connected by cable, only over Wi-Fi.**

**The assistant.** Under **Settings → Phone & tablet → Per USB (Android)**, or in the device centre under **Gerät
koppeln → Per USB-Kabel (Android)** (*Pair a device → Over a USB cable (Android)*), switch on **USB-Verbindung
erlauben** (*Allow the USB connection*). That is the one click on the PC; a live checklist then moves on by itself:

1. **Android-Werkzeug (adb)** (*Android tool*): EmberDeck looks for `adb` – a folder you chose earlier or its own
   download, Android Studio's SDK (also `ANDROID_HOME`, `ANDROID_SDK_ROOT`), installs from winget, scoop or Chocolatey
   (platform-tools or scrcpy), then `PATH`. If none is found, switching on is your consent to load Google's Android SDK
   Platform-Tools (about 8 MB, under Google's [licence terms](https://developer.android.com/studio/terms), as the
   switch says). EmberDeck downloads them only from `dl.google.com`, compares size and checksum with Google's list,
   checks that `adb.exe` is signed by Google, keeps only `adb.exe`, its two DLLs and the notice file in its data folder
   (`tools\platform-tools`) and remembers their checksums. A progress bar shows the download, **Abbrechen** (*Cancel*)
   stops it, and a failure says why (offline, checksum, signature …) with **Erneut versuchen** (*Try again*); nothing
   half-loaded stays behind. EmberDeck never loads anything without your click and does not ship the tools.
2. **Handy per USB-Kabel verbinden** (*Connect the phone with a USB cable*): turn on the developer options and **USB
   debugging** on the phone (the hints for Samsung, Google Pixel, Xiaomi/Redmi and others open below) and connect a
   **data cable** (a charge-only cable is not enough). If no phone is found after 20 seconds, the step names the usual
   causes and links to the makers' USB driver pages (for example Samsung's); EmberDeck installs no driver.
3. **Am Handy zulassen** (*Allow on the phone*): the phone asks whether to allow USB debugging from this PC; tap
   **Allow** (best with **Always allow from this computer**).
4. **Seite am Handy öffnen und koppeln** (*Open the page on the phone and pair*): EmberDeck forwards the phone's
   `localhost` to the PC and opens `http://localhost:47823` in the phone's browser itself, with a one-time pairing code
   (valid for 2 minutes, once, only over the cable). The phone pairs without typing; you confirm the comparison code on
   the PC as always. If the phone does not open the page, the step shows the address and the short code: open it on the
   phone and pair **on the localhost page with the short code, not with the QR code** (a QR code of the Wi-Fi address
   would pair the Wi-Fi page). **Gerät koppeln** works while only the cable is ready, too.
5. **Fertig** (*Done*): add the page to the phone's home screen (Chrome menu → **Add to Home screen**). The switch
   **Programme starten (nur per USB)** (*Launch programs, USB only*, off by default) can be turned on right there.

The page on `localhost` is a new address for the phone, so it pairs once more and appears as a device of its own in
the device centre. The section also lists every device `adb` sees – **verbunden** (*connected*), **Am Handy
erlauben**, **offline**, **Nur per USB-Kabel.** (*USB cable only.*: a device paired over the network) – and whether
the forwarding is active. **Erweitert: eigenes adb verwenden** (*Advanced: use your own adb*) has **adb-Ordner
wählen** (*Choose adb folder*) for an `adb` of your own; its files are checked by their checksums, and if they change,
EmberDeck says so and runs nothing until you choose the folder again. If EmberDeck's own copy meets a newer `adb`
server of another tool, **Werkzeug aktualisieren** (*Update the tool*) loads the current version the same way.

**Starting programs from the phone.** In the device centre every device has the level **Programme starten (nur per
USB)** (*Launch programs, USB only*), off by default. With it, and only while the device is connected by cable, the
shortcut tiles and the game library on the phone start things on the PC:

- Only saved tiles that the PC starts without asking: programs, folders and web pages without arguments and without a
  different start folder. Imported entries, scripts, key combinations and action chains stay on the PC; such a tile
  says **Nur am PC möglich.** (*Only possible on the PC.*) instead of starting.
- The phone sends only the tile's id; the PC takes target and start folder from its own saved profile.
- Never while Windows is locked (**Der PC ist gesperrt.**, *The PC is locked.*).
- The PC shows a Windows notification with what was started and from which device.

Over Wi-Fi the level can be set but does nothing; the device centre then says **Wirkt nur, wenn das Gerät per USB
verbunden ist.** (*Only takes effect while the device is connected over USB.*). For a connected device it shows
**per USB** (*over USB*) or **WLAN (unverschlüsselt)** (*Wi-Fi, unencrypted*).

Please note:

- **Turn USB debugging off after use** (and do not leave it on a phone you lose). With it on, a person at the PC could
  control the phone through the cable.
- Banking and other apps may refuse to run, or warn, while developer options or USB debugging are on.
- **Wireless debugging is not supported.** Devices paired for wireless debugging (or connected with `adb connect`)
  are listed as **Nur per USB-Kabel.** and never get the forwarding, so they never get a secure connection. An
  Android emulator on the same PC counts like the cable.
- While no forwarding is active (cable out, USB mode off), another app on the phone could serve its own page at
  `http://localhost:47823`, read the device key EmberDeck keeps in the browser there, and later sign in over the cable
  as that device. What it could do is limited to that device's rights: with **Programme starten (nur per USB)** only
  saved tiles without a question, only while the PC is unlocked, always with a notice on the PC. Remove a device you
  no longer trust on the PC. Details in the [threat model](security/THREAT_MODEL.md) (German).
- When EmberDeck opens the page on the phone, an app there that takes web links could receive the link with the
  one-time code instead of the browser and pair in its place; it would even show the right comparison code, so the PC
  cannot tell it apart. Confirm on the PC only when the phone shows EmberDeck's page in its browser, and remove a device
  you do not recognise.
- Uninstalling EmberDeck removes the whole `tools` folder in its data folder (the downloaded tools, an interrupted
  download included) as well.
- The USB connection, the assistant and the download are checked with automated tests, simulated `adb` output and a
  simulated download server; they have not been tried with a real Android phone or Google's real download yet.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| The phone cannot reach the PC | The PC must be on and awake, and EmberDeck must run. Check **Settings → Phone & tablet** for the state; it names the reason. |
| **Netzwerk ist „Öffentlich“** (*Network is "Public"*) | EmberDeck only serves a **Private** network and switches the server off within 5 seconds when the network turns public. In Windows open **Settings → Network & internet**, your Wi-Fi or Ethernet, and set **Network profile type** to **Private network**. |
| **Firewall-Freigabe fehlt** (*Firewall rule missing*) | Use **Freigeben** (*Allow*) in the setup or in **Settings → Phone & tablet**; Windows asks for administrator rights once. The rule is named **EmberDeck Remote Display**. Another security program's firewall may need its own rule for TCP port `47823`. |
| A VPN is on | A VPN on the PC or the phone often sends local traffic elsewhere. Turn it off on both, or allow local network access. |
| Guest network, "AP isolation" | Guest networks and routers with client isolation stop devices from talking to each other. Put both in the main network or turn the isolation off. |
| Mesh Wi-Fi with several subnets | If phone and PC get addresses in different ranges, the firewall rule (local subnet only) and the server do not reach across. Connect both to the same router or node, or use USB with Android. |
| Mobile data | The phone must use the Wi-Fi of your home network; the PC is not reachable from the internet, on purpose. |
| The PC's address changed | The server is bound to one address and stops within 5 seconds when that address changes. A phone paired with the old address must be **paired again** (the Home Screen app of an iPhone too). Giving the PC a fixed address in your router avoids this. |
| The iPhone does not pair | Use the Home Screen app and the short code, not the browser link. See [Pairing a device](#pairing-a-device). |
| The phone goes dark | See [Keeping the screen awake](#keeping-the-screen-awake). |
| The port is in use | Another program uses `47823`. EmberDeck names this and does not move to another port by itself; change the port under **Settings → Phone & tablet**. If the phone cannot reconnect afterwards, pair it again. |
| USB: **Am Handy erlauben** (*Allow on the phone*) | The phone asks whether to allow USB debugging from this PC. Confirm it there (**Always allow**). Nothing shows up at all: use a data cable and check that USB debugging is on. |
| USB: an `adb` of another version already runs | Another tool (for example Android Studio) runs its own `adb` server. Close it, or choose that tool's `adb` folder with **adb-Ordner wählen**; with EmberDeck's own copy, **Werkzeug aktualisieren** loads the current one. |
| USB: the phone is not found | Use a data cable, check that USB debugging is on, try another USB port. Some makers need their USB driver (the assistant links to the driver pages after 20 seconds). |

Still stuck: **Settings → Report a problem** ([how it works](troubleshooting.md#reporting-a-problem)).

## Limits

Honest list of what this feature cannot do (also in [BUGS.md](../BUGS.md)):

- The Wi-Fi connection is **unencrypted** (HTTP). Optional HTTPS is planned but not part of this version.
- No automatic keep-awake over Wi-Fi (no wake lock), no service worker and no real Android installation of the page,
  no clipboard use.
- No full-screen function on the iPhone; the screen orientation cannot be locked on iOS (set the system rotation lock
  instead).
- An iPhone can only be connected over Wi-Fi, not by cable.
- Starting programs from the phone works only over USB (Android, with the level **Programme starten (nur per USB)**,
  only saved tiles the PC starts without asking) or later with HTTPS, not over plain Wi-Fi.
- Muting Discord works only on the PC.
- Home Assistant from the phone: lights, switches, input switches, fans, covers and media players only; scripts and
  scenes only with your release; no locks, alarms or cameras.
- Calendar, notes, photos and notifications are off for each device by default. Videos and web wallpapers are not
  shown on phones.
- Needs iOS or iPadOS 17 (18.4 recommended) or Chrome 122 on Android 10.
- `adb` is not shipped (EmberDeck finds yours or loads Google's on your click); wireless debugging is not supported.
  USB is not yet tried with a real Android phone.
- Up to 16 connections at once. A phone can be paired with several PCs (stored separately per address).
- Checked with automated tests; reports from real phones and tablets are welcome.

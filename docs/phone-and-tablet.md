# Phone and tablet display

German version: [phone-and-tablet.de.md](phone-and-tablet.de.md).

EmberDeck can show its dashboard on an iPhone, an iPad or an Android phone or tablet, instead of or next to a second
monitor. This is **optional and off by default**. EmberDeck still runs on your Windows PC; the phone displays the
dashboard over your home network or a USB cable and, with the rights you leave on, operates it like the panel.
Everything is set up on the PC. On Android you can use the **EmberDeck app**, which EmberDeck installs over the USB
cable; iPhone and iPad use the page as a Home Screen app. Away from home, the paired devices can use the optional
[remote access over a private VPN](remote-access.md) (Tailscale, **Settings → Phone & tablet → On the road**), with
the same pairing.

> [!IMPORTANT]
> The connection over Wi-Fi is **not encrypted** (plain HTTP in your home network). It is meant for a network you
> trust. New devices may do **everything** by default (you untick what a device should not do), and with rights that
> act on the PC someone who can read **and** change your Wi-Fi traffic could trigger them. Read
> [Rights and privacy](#rights-and-privacy) and [Limits](#limits) before you use it. So far a pre-release build was
> tried on one iPhone, and the Android way (browser and EmberDeck app) in an Android emulator; a real Android device has
> not been tried yet, and everything else is checked with automated tests only.

<p align="center"><img src="media/phone-portrait.webp" width="34%" alt="The EmberDeck dashboard on a phone in portrait, drawn in a generic phone frame: the audio island in the strip above the cards, clock, weather, the volume tile with its bar, the audio device, system values, mute mic and shortcut tiles in two columns (demo device with Launch programs), from invented demo data"></p>

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Setup](#setup)
- [Pairing a device](#pairing-a-device)
- [The device centre](#the-device-centre)
- [Direct controls](#direct-controls)
- [Rights and privacy](#rights-and-privacy)
- [Switching the mode](#switching-the-mode)
- [Keeping the screen awake](#keeping-the-screen-awake)
- [Kiosk mode](#kiosk-mode)
- [OLED and battery](#oled-and-battery)
- [The EmberDeck app (Android)](#the-emberdeck-app-android)
- [Android over USB](#android-over-usb)
- [Not working?](#not-working)
- [Troubleshooting](#troubleshooting)
- [Limits](#limits)

## How it works

When you turn it on, EmberDeck starts a small web server on your PC. It listens on **one** private address of your
home network and on one port (default `47823`, changeable), and only while Windows calls that network **Private**.
You open a page on the phone, pair it once, and from then on the phone shows your dashboard and reconnects by itself.

- The pairing record, rights, data areas and layouts per device are stored **on the PC**; the phone only keeps its own
  device key (in the storage of that page in its browser, or in the EmberDeck app's own storage).
- The phone shows a read-only copy of the data that the PC already reads. EmberDeck does not read your contacts, photos
  or files from the phone.
- The hardware card shows the same on the phone as in the device centre's preview: processor, graphics card and memory
  by model and the RAM in use (drive names, the Wi-Fi name and the names of battery devices stay on the PC; the
  batteries card names them by their kind, such as **Mouse** (**Maus**) or **Headset**). A tap on one of its rows
  opens the [hardware details](user-guide.md#hardware-details-and-speed-test) in a sheet: the last hour as the PC keeps
  it, the top programs (only with the data area **Windows**, otherwise the sheet says where to allow it) and, in the
  network view, the speed test. The speed test always measures the PC's line, as the sheet says (**This measures the
  PC's line, not this device's.**, **Gemessen wird die Leitung des PCs, nicht die dieses Geräts.**); starting or
  cancelling it needs **Control**. With the buttons (on a tablet,
  or with **Buttons as on the PC**), **+N** on the audio mixer and the name of the **Volume** (**Lautstärke**) tile open
  the mixer as a list on the phone; the volume tile's bar sets the volume (a tap or a sideways drag; scrolling over a
  bar changes nothing). Changing a volume needs **Control**
  (**Bedienen**); with **View only** the tile and the mixer, also in the preview, show the levels with a lock, and a
  touch says where to allow it. The **Audio device** (**Audiogerät**) card shows only whole entries, each name on up to
  two lines (compact one-line rows on a small card, as on the PC); when not all fit, **+N more** (**+N weitere**) pages
  through them.
- **Every widget fits its card.** On a phone or tablet nothing is cut off and nothing scrolls inside a card: lists show
  whole entries page by page behind **+N** (shortcut tiles turn pages with dots under them), a flat card leaves out its
  title row, and what still does not fit becomes a little more compact. The Discord card in a call shows one head line
  and as many avatars as fit, with **+N** for the rest; a placeholder shows as much as fits, and a tap shows its whole
  text. Each widget has a smallest size on a phone or tablet: the automatic layout moves what does not fit to the next
  page, so a phone may have more pages than the PC.
- **On a phone the content is the control.** You tap your own avatar, the cover or the lamp itself instead of a row of
  buttons, and **+N** opens what does not fit in a sheet. Tablets show the buttons as on the PC. See
  [Direct controls](#direct-controls).
- If the PC is off or asleep, the phone says so calmly (for example **PC is asleep or off · last connected 22:14**)
  and keeps trying; when the PC is back it continues without you doing anything.
- After an EmberDeck update, the phone reloads itself (**EmberDeck was updated – reloading in 5 s**).
- The phone normally keeps one live connection (WebSocket) to the PC. If it cannot be opened (Safari on iPhone and iPad
  sometimes leaves it hanging), the page switches by itself to a slower connection over plain HTTP requests and tries
  the live connection again a minute later and whenever it comes back to the front. There is nothing to set up, and
  both ways are unencrypted in the same way.

## Requirements

| | |
| --- | --- |
| **PC** | EmberDeck on Windows 10 (2004 or later) or Windows 11, connected to a home network (Wi-Fi or cable) that Windows calls **Private**. The PC must be on and not asleep. |
| **iPhone / iPad** | iOS or iPadOS **17** or later (18.4 or later recommended). |
| **Android** | Android 10 or later with Chrome **122** or later. The [EmberDeck app](#the-emberdeck-app-android) needs Android 10 or later and Android System WebView **122** or later. |
| **Same network** | Phone and PC in the same home network (same subnet). A guest network, a VPN or mobile data does not work here (see [Troubleshooting](#troubleshooting)). On the road, use the optional [remote access over a private VPN](remote-access.md). |
| **Firewall** | One Windows Firewall rule, **EmberDeck Remote Display**, for TCP port `47823`, private network and local subnet only, for EmberDeck's program only. The installer creates it when you install for all users and choose a phone or tablet; otherwise **Allow** (**Freigeben**) in EmberDeck creates it after one Windows prompt. |
| **USB (Android, optional)** | A data cable and USB debugging on the phone. Google's Platform-Tools (`adb`) are found on the PC or loaded from Google on your click. See [Android over USB](#android-over-usb). The EmberDeck app is installed and updated this way only. |

No account, no cloud service and no app from a store is needed on the phone. The EmberDeck app for Android comes with
EmberDeck and is installed over the USB cable.

## Setup

### In the installer

A new installation shows the page **How do you want to use EmberDeck?** (**Wie möchtest du EmberDeck nutzen?**) with
three cards:

- **Second screen** (**Zweiter Bildschirm**): EmberDeck runs on a second or small screen connected to this PC.
- **Phone & tablet** (**Handy & Tablet**): a phone or tablet on your home network shows the dashboard.
- **Both** (**Beides**): a screen on the PC and a phone or tablet as well.

It is preselected as **Second screen** if Windows reports more than one monitor, otherwise as **Phone & tablet**. You
can change it any time under **Settings → Display & devices** (**Einstellungen → Anzeige & Geräte**). With **For all
users** and a phone or tablet choice, the installer also creates the firewall rule (it has administrator rights
anyway). With **Just for me**, EmberDeck asks later through a Windows prompt, once. Updates do not ask again. The silent
installer takes `/REMOTE=1` for the same effect.

With **Phone & tablet** or **Both**, the next page asks **What may a phone or tablet do?** (**Was darf ein Handy oder
Tablet?**): the rights of the [rights list](#rights-and-privacy) and **All data areas** (**Alle Datenbereiche**), all
checked. Untick what a device should not do; without **Control** (**Bedienen**) a device can only look. The choice
becomes the default for every device you pair, over Wi-Fi or the USB cable, and can be changed later (**Devices &
layouts → device → Rights**, and **Settings → Phone & tablet → Default rights for new devices**, which the page names).
The page also says **Unencrypted over Wi-Fi – only in your own home network. Safest over the USB cable with the
EmberDeck app.** (**Im WLAN unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der
EmberDeck-App.**). A silent installation takes
`/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,data` with the rights you want (`view`
for none of them); EmberDeck takes the value over on its first start. The value is kept for the Windows account that
runs the installer: a silent installation started by an administrator who is not the user leaves it with the
administrator's account, so the user's EmberDeck starts with every right ticked. Only a new installation asks or uses
it; an update keeps the rights as they are. A reinstall over kept EmberDeck data takes the choice as the default for
new devices; devices that are already paired keep their rights.

### First start

The first-run setup takes over the choice. Its first step after the welcome is the same question, also with only one
monitor, so you can change it there:

<p align="center"><img src="media/setup-usage.webp" width="80%" alt="Setup step How do you want to use EmberDeck with the three cards Second screen, Phone and tablet (marked) and Both"></p>

For **Phone & tablet** the setup then has these steps:

1. **Which device?** (**Welches Gerät?**): **Android phone or tablet** (**Android-Handy oder -Tablet**), **iPhone** or
   **iPad**. iPhone and iPad connect over the Wi-Fi only: Apple gives web pages like this one no connection over the USB
   cable. Without a choice the setup goes on with the Wi-Fi.
2. **What may the device do?** (**Was darf das Gerät?**): the rights every device you pair from now on gets, prefilled
   from the installer's choice (otherwise everything allowed). Devices you already paired keep their rights. Like the
   installer's page, the step says that the Wi-Fi connection is unencrypted and names **Settings → Phone & tablet →
   Default rights for new devices** for later changes.
3. **How to connect?** (**Wie verbinden?**, Android only): **Wi-Fi** (**WLAN**, recommended: no cable and no developer
   options), **USB cable** (**USB-Kabel**: works without a shared Wi-Fi too, for example on a guest network, needs USB
   debugging on the phone, and brings the EmberDeck app) or **Both** (**Beides**: pair over the Wi-Fi first, then set up
   the cable as well).
4. **Check the network** (**Netzwerk prüfen**, Wi-Fi way): green ticks, or clear help: the network is **Public**
   (**Öffentlich**) with the button **Set to Private in Windows** (**In Windows auf Privat stellen**), the firewall rule
   is missing with the button **Allow** (**Freigeben**), or no Wi-Fi or LAN was found. **Continue anyway**
   (**Trotzdem weiter**) goes on without it.
5. **Pair device** (**Gerät koppeln**, Wi-Fi way): a large QR code with the address and a short code below it, see
   [Pairing a device](#pairing-a-device). **Pair later** (**Später koppeln**) skips it.
6. **Connect by USB cable** (**Per USB-Kabel verbinden**, cable way): the assistant of
   [Android over USB](#android-over-usb) inside the setup, with the EmberDeck app as its first choice. A device it pairs
   counts as the device of this setup; **Pair later** skips it.
7. **This is how it looks** (**So sieht es aus**): a live preview in a drawn device frame, in the typical size of the
   chosen kind until the device reports its own. Pick **Like my PC dashboard (automatic)** (**Wie mein PC-Dashboard
   (automatisch)**) or a template and turn the preview with **Rotate** (**Drehen**).
8. **Keep awake** (**Wach halten**; **Quick setup** leaves it out for **Phone & tablet** alone): tips for the chosen
   kind of device, see [Keeping the screen awake](#keeping-the-screen-awake). Without a choice EmberDeck judges iPhone
   and iPad or Android by the name the device gave itself and shows both when the name says nothing.
9. **All set** (**Alles bereit**): a summary, with **Device type** (**Gerätetyp**) and the way it connects. EmberDeck
   now runs in the notification area; the switch **Start with Windows (hidden in the notification area)** (**Mit
   Windows starten (unsichtbar im Infobereich)**) starts it with Windows, without a window.

While the network, pairing or cable step does not get on (the PC cannot be reached, no device paired yet), the step
offers **Not working?** (**Es klappt nicht?**), see [Not working?](#not-working).

With **Set up myself** the interests, the design and the connections follow as usual (the device's layout takes the
place of the dashboard template). With **Both**, the screen step comes first, then steps 1 to 8. **Set up later**
(**Später einrichten**) still applies the choice from the installer and switches the server on; you pair a device
later under **Settings → Phone & tablet**.

Then EmberDeck offers a short tour. With **Phone & tablet** it explains the device centre, which is then the PC window:
**Pair device** (**Gerät koppeln**), the live preview in its device frame, customising and hiding widgets, **Rights**
(**Rechte**) and **Data areas** (**Datenbereiche**), and finally **Settings → Phone & tablet**. With **Both** it follows
the panel's tour. **Settings → Help & info** lists it as the chapter **Phone & tablet** (**Handy & Tablet**).

### After an update

If you already use EmberDeck on a second screen, nothing changes by itself: the usage stays and the server stays off.
After the update, a small card top right says **New: EmberDeck on a phone or tablet** (**Neu: EmberDeck auf Handy
oder Tablet**) until you answer it, after the release notes and never during the tour, the setup, the layout editor,
Standby or OLED protection. **Set up** (**Einrichten**) runs only the phone and tablet steps above, with **Both**
preselected if EmberDeck runs full screen on a panel, otherwise **Phone & tablet**. Your profile is saved first, and
**Cancel** (**Abbrechen**) restores everything. Your PC dashboard stays as it is: a template picked in the preview step
becomes a layout of its own for the device paired in this run, and replaces that device's layout (without a paired
device, EmberDeck offers it when a device pairs). **Later** (**Später**) shows the card once more after 7 days, and
**Later** on that card ends it; **Not interested** (**Kein Interesse**) hides it for good. **Settings → Phone & tablet**
is always there.

### Rights after updating to this version

Phones and tablets may do everything by default from this version on, **also the ones you already paired**. On the
first start after the update EmberDeck gives every paired device every right and every data area, once, and makes
that the default for new devices. A Windows notification and a card in **Devices & layouts** (**Geräte & Layouts**)
say so: **Phones and tablets may now do everything** (**Handys und Tablets dürfen jetzt alles**), with **Go to rights**
(**Zu den Rechten**). Restrict a device under **Devices & layouts → device → Rights** (**Rechte**), and the default for
new devices under **Settings → Phone & tablet → Default rights for new devices** (**Standardrechte für neue Geräte**).
This happens only once: whatever you restrict afterwards stays, also after restarts and further updates. If EmberDeck
could not finish it at the start (for example because the device list could not be read), changing rights, pairing and
changing the defaults say **The devices' rights are being updated right now. Please try again in a moment.** until it
is done; removing a device always works.

## Pairing a device

Pairing connects one phone or tablet to this PC. You do it once per device.

<p align="center"><img src="media/remote-settings-pair.webp" width="80%" alt="Pairing dialog on the PC with a QR code, the time it stays valid, the address 192.0.2.10 port 47823, a short code for the iPhone's Home Screen app, the hint for pairing over a USB cable on the localhost page and the button Over a USB cable (Android) (demo values)"></p>

1. On the PC open **Settings → Phone & tablet** and choose **Pair device** (**Gerät koppeln**), or use **Pair a
   device…** in the menu of EmberDeck's icon next to the clock, or the same button in the device centre.
2. **Android with the EmberDeck app:** connect the phone by USB cable and use **Open and pair** in the USB assistant,
   see [The EmberDeck app](#the-emberdeck-app-android). **Android in the browser:** scan the QR code with the phone's
   camera and open the link. The QR code carries a one-time secret; it
   is valid for **120 seconds** (the dialog counts down) and works once; **Show a new code** (**Neuen Code zeigen**)
   makes a new one.
3. **iPhone and iPad:** first add the page to the Home Screen. Open the address in Safari, choose **Share → Add to Home
   Screen** and open EmberDeck from there; the page explains this itself (**First to the Home Screen**, **Erst zum
   Home-Bildschirm**). Then pair
   inside that Home Screen app with the **short code** that the PC shows; it is valid for **10 minutes**. Do not pair
   in Safari itself: the Home Screen app does not share the browser's data, so a pairing made there is not kept.
4. The phone shows its name (you can change it) and a **comparison code**. The PC opens a Windows dialog **Pair this
   device?** (**Gerät koppeln?**) with the device's name, its kind, how it pairs (for example **EmberDeck app (USB
   cable)**, **EmberDeck-App (USB-Kabel)**) and the same code. Compare the codes. Under **What may this device do?**
   (**Was darf dieses Gerät?**) the dialog lists every right and **All data areas**, ticked from the default rights:
   untick what this device should not do. Choose the layout (a **New automatic layout**, **Neues automatisches
   Layout**, or an existing one), then **Allow** (**Zulassen**). **Cancel** (**Abbrechen**) is the default button.
   Only after this confirmation the device is saved. What each right allows exactly is listed under
   [Rights and privacy](#rights-and-privacy).
5. The phone then shows the dashboard. Rights, layout and data areas can be changed any time in the device centre.

After several wrong attempts the pairing window closes, and after repeated failed windows pairing is locked for a
while.

## The device centre

The device centre is where you set up phones and tablets, **on the PC**. With the mode **Phone & tablet** alone, the
EmberDeck window on the PC becomes the device centre; with **Both** it opens as a large dialog (**Settings → Phone &
tablet → Open devices & layouts**, **Geräte & Layouts öffnen**, or **Devices & layouts…** in the notification area
menu).

<p align="center"><img src="media/device-center.webp" width="88%" alt="Device centre on the PC: the device bar with Demo-iPhone, Demo-iPad and Demo-Pixel, the live preview of the phone page in the neutral frame of a paired device, and the chosen device's name, layout and hidden widgets"></p>

- **Device bar:** every paired device with name, phone or tablet symbol, a connection dot and a badge **Automatic**
  (**Automatisch**) or **Customised** (**Angepasst**); a connected device shows how it is connected, for example **over
  USB (app)** (**per USB (App)**) or **Wi-Fi (app, unencrypted)** (**WLAN (App, unverschlüsselt)**) for the EmberDeck
  app. Next to it **Pair device** and **Preview without a device**
  (**Vorschau ohne Gerät**), which shows a typical iPhone, large iPhone, Android phone, small Android phone, iPad, large
  iPad or Android tablet, so you can plan before a device is paired.
- **Live preview:** the real phone page with real data in the real size, inside a drawn device frame. The frame is
  generic (no brand); a typical size shows it in the style of its platform, a paired device in a neutral frame, because
  EmberDeck does not know its platform. **Size: like device** (**Größe: wie Gerät**) uses the size the device reported;
  **Rotate** (**Drehen**) turns the preview, and **Identify** (**Identifizieren**) lets a connected device show its name
  for 5 seconds.
- **Layout, per device:**
  - **Automatic (like the PC)** (**Automatisch (wie PC)**, default): the device shows your PC's Home dashboard
    (Start pages), arranged automatically, in portrait in the portrait arrangement. New widgets that you add on the PC
    appear on the device by themselves. To hide a widget on one device only, tap it in the preview and choose **Hide on
    this device** (**Auf diesem Gerät ausblenden**, with **Undo** right after it), or switch it off in the list
    **Hidden** (**Ausgeblendet**), where you also get it back; the device stays automatic.
  - When several devices use the same layout, it says **applies to 2 devices** (**gilt für 2 Geräte**); **Own layout
    for this device** (**Eigenes Layout für dieses Gerät**) separates it with a copy. **Use layout** (**Layout
    verwenden**) chooses which layout a device uses. A layout no device uses has **Delete layout** (**Layout löschen**)
    beside it; EmberDeck asks first and offers **Undo** right after it. Up to 8 device layouts are possible.
  - **Customise** (**Anpassen**, for a paired device): copies the current arrangement into pages of the device's own
    (**Customised**), and the preview becomes editable: move and resize widgets right there, open a widget's settings
    with its gear, and use the tools above the preview: **Undo** and **Redo** (also Ctrl+Z and Ctrl+Y), **Discard**
    (**Verwerfen**, back to the start of this editing), **Widget** (adds a widget to this layout only), **Page**
    (**Seite**, adds a page), **Delete** (**Löschen**, the page shown) and **Done** (**Fertig**). **Edit in the
    preview** (**In der Vorschau bearbeiten**) starts editing again later. Your PC dashboard never changes. While the
    PC's own layout editor is open, the device centre's does not start, and opening the device centre ends the PC's.
    Resizing stops at the smallest size a widget needs on this device (**“…” does not fit any smaller on this
    device.**, **Kleiner passt „…“ auf diesem Gerät nicht.**). With **Phone & tablet** alone, **Settings → Customise
    phone layout** (**Handy-Layout anpassen**) leads straight here (with several devices it asks which one); with
    **Both**, **Customise layout …** (**Layout anpassen …**) asks **What do you want to customise?** (**Was möchtest
    du anpassen?**): the PC screen or a device.
  - **Automatic again** (**Wieder automatisch**): first saves your profile as an automatic profile backup (named after
    the layout, "… own pages …", under **Settings → Pages & profiles**), then the device follows the PC's Home dashboard
    again; the message right after it offers **Undo**. Automatic backups rotate: only the newest five are kept.
  - **New from the PC** (**Neu vom PC**): a widget you add to the PC's Home dashboard later is offered once to a
    customised layout: **add** (**hinzufügen**) puts a copy on the device's pages, **ignore** (**ignorieren**) leaves
    it out for good.
  - **Copy layout from …** (**Layout übernehmen von …**): copies the pages of another device layout into this one
    (with **Undo** right after it).
- **More per device:** name, text size, orientation (automatic, portrait, landscape), **Controls** (**Bedienung**, see
  [Direct controls](#direct-controls)), **Audio island** (**Audio-Insel**: **Same as the PC** (**Wie am PC**), **On**
  (**An**) or **Off** (**Aus**)), **Automatic views** (on or off),
  start page, **Dim at night** (**Nacht abdunkeln**, 22:00 to 7:00, off unless you switch it on), **Screensaver** (**Bildschirmschoner**: off,
  clock or black) after a number of minutes, with the clock's design and lines (see [The clock
  screensaver](#the-clock-screensaver)), **Pixel shift** (**Pixelverschiebung**), **Rights** (**Rechte**),
  **Data areas** (**Datenbereiche**) and **Remove device** (**Gerät entfernen**). A row of buttons at the top of the
  device's settings jumps straight to **Rights**, **Data areas**, **Layout**, **Display** (**Anzeige**) and
  **Standby**.
- **Orientation** (**Ausrichtung**): **Automatic** follows how you hold the device. With **Portrait** or
  **Landscape**, a device held the other way shows a calm full-screen note to turn it, for example **Rotate to
  landscape** (**Ins Querformat drehen**), with a hint about the rotation lock, instead of a squeezed layout; it goes as
  soon as you turn the device. A web page cannot turn the screen by itself. The PC's own orientation setting never
  applies to a phone or tablet.

Hidden widgets and device layouts are part of the profile (without secrets), so a profile export may carry them; the
pairing keys never are.

<p align="center"><img src="media/tablet-landscape.webp" width="80%" alt="The EmberDeck dashboard on a tablet in landscape, drawn in a generic tablet frame, with invented demo data"></p>

## Direct controls

On a phone the content of a card is the control ("the thing itself is the button"): you tap your own avatar, the cover
or the lamp instead of a row of buttons, and what does not fit becomes **+N**. The PC's own screen (the panel) never
changes.

**When a card is controlled directly** is set per device in the device centre under **Display** (**Anzeige**) →
**Controls** (**Bedienung**):

| Choice | On a phone | On a tablet |
| --- | --- | --- |
| **Automatic (by device)** (**Automatisch (nach Gerät)**, default) | Direct controls; a very large card shows the buttons | The buttons as on the PC, as long as they fit the card |
| **Direct (for small screens)** (**Direkt (für kleine Bildschirme)**) | Direct controls | Direct controls |
| **Buttons as on the PC** (**Knöpfe wie am PC**) | The buttons, as long as they fit the card | The buttons, as long as they fit the card |

A card that is too small for its buttons is always controlled directly. "Very large" means at least one and a half
times the room the buttons need, in both directions. The setting is stored with the device's layout, so devices that
share a layout share it, and the live preview shows a change at once.

- **+N and sheets.** What does not fit a card becomes **+N** (for a screen reader **Show 3 more**, **3 weitere
  anzeigen**). A tap opens a sheet with everything: the only part of a device's page that scrolls. It comes from the
  bottom on a phone and on a tablet held upright, and as a panel at the right on a tablet held across. The same taps
  work inside it; a value you drag there goes sideways, because the sheet itself scrolls up and down. It closes with
  **Close** (**Schließen**), a tap beside it, Escape or the back button (in a browser the browser's back, in the
  EmberDeck app the phone's back button, see [The EmberDeck app](#the-emberdeck-app-android)).
- **Every gesture has a button behind it.** Keyboards and screen readers reach the same action through a real button
  or slider with a name: a long press also has a visible button, a swipe has buttons such as **Previous track** and
  **Next track** (**Vorheriger Titel**, **Nächster Titel**), and a value follows the arrow keys.
- **Same rights as the buttons.** A gesture sends the same command as the button it stands for and needs the same
  right. Without it, a tap says where on the PC to allow it and sends nothing. The device centre's preview shows the
  direct controls but never sends anything to the PC. Over Wi-Fi these commands travel unencrypted like everything else
  (see the warning under [Rights and privacy](#rights-and-privacy)).
- **One-time hints.** The first time, a short hint in the card's head line or in a line of its own explains a gesture,
  for example **Tap yourself to mute your microphone.** (**Tippe auf dich, um dein Mikrofon stummzuschalten.**). It
  never covers the content and goes away once you tap it or use the gesture, once per device.

What each widget does with direct controls:

| Widget | Direct controls |
| --- | --- |
| **Discord** (optional, right **Control Discord**) | Tap yourself: the PC's microphone off or on. Tap another person: mute them for you on the PC (Discord's local mute, the others still hear them; tap again to hear them). The head line has the sound switch and a small red button to leave the call; the notice after leaving offers **Rejoin** (**Wieder beitreten**), and for about a minute the card shows a chip **Rejoin …** (**… wieder beitreten**) with the call's name. **+N** opens everyone, with the same taps. Outside a call: microphone and sound switches and the voice channels saved as favourites on the PC as chips to join (**Save favourites on the PC.**, **Favoriten merkst du am PC.**, when there are none; **Favourites not loaded – try again**, **Favoriten nicht geladen – erneut versuchen**, when the PC did not answer). Without the right, the people stay visible and a tap says where to allow it. |
| **Media** (right **Control**) | Tap the cover: play or pause. Swipe across the card: next or previous track. Tap the title or the **⋯** button beside it (**Mehr**, "More"): a sheet with album and app, the timeline, shuffle and repeat where the player offers them and, with the optional Spotify connection, the heart, **Up next** (**Als Nächstes**) and the **Spotify library** (**Spotify-Bibliothek**). Volume and the Windows output device stay with the **Volume**, **Audio mixer** and **Audio device** widgets. |
| **Volume** (right **Control**) | Drag up or down on the tile: the volume. Tap the speaker symbol: output off or on. Tap elsewhere: the mixer in a sheet. |
| **Audio mixer** (right **Control**) | One tile per channel: drag on it for the volume, tap the round symbol to mute that app (Windows gives no app icons, so the symbol is the app's first letter). **+N** opens every channel. |
| **Mute mic** (right **Control**) | The whole tile is the switch. |
| **Audio device** (right **Control**) | Tap an output or a microphone: it becomes the default. **+N** lists all of them. |
| **Home switches** (optional Home Assistant; right **Control** and the data area **Smart home**) | Each device is a tile: tap to switch it, drag up or down to dim a light, move a cover or set a fan's speed or a player's volume, hold for details. A script or scene starts with a tap (with **Home Assistant scripts and scenes**). **+N** opens all devices. Thermostats are shown read-only. |
| **PC controls** (right **PC controls**) | Drag on the brightness tile; tap **Do not disturb** or OLED protection; tap the power plan for the next one, hold it (or use **All power plans**, **Alle Energiepläne**) for the list. The volume tile follows **Control**, and lock, sleep, restart and shut down need **PC actions** and still ask first. **+N** opens the tiles that do not fit. |
| **Timer** and the music sleep timer | Turn the ring to set the minutes (one turn is an hour, like a kitchen timer; the sleep timer goes in steps of 5 minutes), tap the middle to start or pause; the small button resets the kitchen timer or ends the sleep timer. The small button in the opposite corner, **Own time** (**Eigene Zeit**), opens a sheet for a length down to the second (the sleep timer: hours and minutes) with your last five own times to start again with one tap. With **Repeat the alarm until I end it** set on the PC, a kitchen timer that has run out repeats its tone until you tap **End alarm** (**Alarm beenden**) on the card (ending it needs **PC controls**; without it the tap silences only this device) or 30 minutes have passed. While a timer runs, the ring waits. The kitchen timer needs **PC controls**, the sleep timer **Control**. |
| **Notes** | Tap the note to read it in full in a sheet; further notes behind **+N**. Notes are read-only on a device. |
| **Checklist** | The entries that fit, **+N** for all of them. A tap on an entry says **Ticking off only works on the PC.** (**Abhaken geht nur am PC.**). |
| **Hardware** | Tap a row: its detail view in a sheet (processor, graphics card, memory, drives, network or temperatures, with the last hour as the PC keeps it, the top programs and the speed test); the tabs at the top switch views. |
| **Drives**, **Batteries** | Entries as tiles: tap a drive or battery for its details; **+N** opens all. |
| **Network** | Tap download, upload or ping: its history and the connection's details. |
| **Weather** | Tap the card: **Next hours** and **Next days** (**Nächste Stunden**, **Nächste Tage**). |
| **News**, **Markets**, **GitHub** | Whole rows, **+N** for the rest. Tap a row for its details: the whole headline and summary with **Open in browser** (**Im Browser öffnen**, opens the article in the device's browser), a price with its course and source, the repository's detail view. |
| **Games** | The library as rows: tap a game to start it on the PC (with **Start programs and shortcuts**). Tap the game being played for its details. |
| **Clock & date**, **AI Center**, **Usage limits** | The clock in the design chosen on the PC ([clock designs](user-guide.md#clock-designs); the day arc needs the data area **Weather**, without it the device shows the time only). Tap for details: the clock with seconds, date and calendar week (the world clock with its places); an agent's sessions and limits; both limit windows with their reset time and forecast. With **AI approvals** the agents card shows the open requests instead (see [Rights and privacy](#rights-and-privacy)). |
| **Picture frame** | Tap: the picture large. Swipe sideways: next or previous picture (the frame's arrows stay). |
| **Windows** (right **PC controls**, data area **Windows**) | Tap a window: it comes to the front on the PC. **+N** opens all windows. |
| **Notifications**, **Steam friends**, **Calendar** | Tap an entry: its full text or details (a friend's game or when they were last online, an appointment's time and place). **+N** opens all. |

Ticking off a checklist and editing a note stay on the PC: a device never changes the profile, and that is where lists
and notes are kept.

## Rights and privacy

Every phone and tablet has its own rights and data areas. They are set **on the PC only**: in the pairing dialog, in
the device centre under the device's **Rights** (**Rechte**) and **Data areas** (**Datenbereiche**), and for new devices
under **Settings → Phone & tablet → Default rights for new devices** (**Standardrechte für neue Geräte**). A device can
never change its own rights or the default.

<p align="center"><img src="media/device-rights.webp" width="80%" alt="Device centre, Rights of the demo iPhone: Control chosen, Launch programs offered below it, Home Assistant scripts off, and PC actions switched on with the note that the Wi-Fi connection is unencrypted (demo values)"></p>

**What may this device do?** (**Was darf dieses Gerät?**) The installer, the setup, the pairing dialog, the device
centre and the settings list the same rights in this order:

| Right | What it allows on the device |
| --- | --- |
| **Control** (**Bedienen**) | Music (play, pause, skip, choosing the player, Spotify), volume and mute, the audio device, the sleep timer, starting and cancelling the PC's speed test, and Home Assistant lights, switches, input switches, fans, covers and media players (also their brightness, speed or position). Without it the device can only look: **View only** (**Nur ansehen**). |
| **Home Assistant scripts and scenes** (**Home-Assistant-Skripte und Szenen**) | Scripts and scenes from the smart home tiles. |
| **Start programs and shortcuts** (**Programme und Shortcuts starten**) | Every kind of saved shortcut tile, the blocks of built widgets, games, starting or resuming a music app, Steam's window and a Steam friend's chat or profile, see [Starting programs from the phone](#starting-programs-from-the-phone). |
| **PC actions** (**PC-Aktionen**) | Lock, displays off, sleep, hibernate, sign out, restart and shut down, see below. |
| **PC controls** (**PC-Steuerung**) | The brightness of the PC's monitors, **Do not disturb**, the power plan, OLED protection, the kitchen timer and bringing PC windows to the front. |
| **Control Discord** (**Discord bedienen**) | The PC's microphone and sound in Discord, muting a person in the call for the PC only, leaving the call (and rejoining it within 60 seconds) and joining a favourite voice channel. |
| **AI approvals** (**KI-Freigaben**) | Allowing or declining requests of Claude Code and Codex. |

Every right but **Control** needs **Control**: switching one on switches **Control** on, and switching **Control** off
is **View only**, which switches every other right off (the data areas stay as they are). **Allow everything**
(**Alles erlauben**) and **View only** sit on top of the list. **By default a new device may do everything**: the
installer and the setup start with every right and every data area checked, and the pairing dialog ticks the default
rights, so you untick what a device should not do there. The update to this version raised every paired device once,
see [Rights after updating](#rights-after-updating-to-this-version).

> [!WARNING]
> Over Wi-Fi the connection is unencrypted. With rights that act on the PC (starting programs and shortcuts, PC actions,
> PC controls, Discord, AI approvals), someone who can read **and** change your Wi-Fi traffic can change the page and
> trigger them with that device's key: shortcuts, scripts, PC actions and AI approvals. Over the USB cable nothing goes
> through the Wi-Fi, and the EmberDeck app checks the cable before it uses its key; without the cable the app uses the
> Wi-Fi like a browser. Use rights like these only in your own home network, and untick what a device does not need.
> The device centre shows **Over Wi-Fi the connection is unencrypted. Only turn this on in your own home network.**
> (**Im WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.**) while such a right is on, and
> **AI approvals** adds that the commands and paths of the requests travel unencrypted over Wi-Fi.

- **Which actions show a notice on the PC.** A Windows notification naming the device comes for starts from a device
  (**Started from a device**, **Vom Gerät gestartet**), PC actions (**PC action from a device**, **PC-Aktion vom
  Gerät**), PC controls (**PC control from a device**, **PC-Steuerung vom Gerät**; the brightness slider and the
  timer's **One more minute** button, **Eine Minute mehr**, bundled once per device and monitor or timer within
  30 seconds), Discord actions (**Discord from a device**, **Discord vom Gerät**) and answers to AI requests (**AI
  approval from a device**, **KI-Freigabe vom Gerät**). The smart home, audio profile, microphone and sleep timer
  blocks of built widgets count as starts and show **Started from a device** too; the microphone block says whether it
  muted the microphone or switched it on. What **Control** allows – music, volume, the audio device, the sleep timer and
  smart home – and the music keys of built widgets act without a notice, as on the panel. While the PC is locked or
  after it restarts, nobody sees a notice. Starts, PC controls, Discord actions and **Allow** for an AI request never
  run while Windows is locked (**The PC is locked.**, **Der PC ist gesperrt.**).
- **PC actions** (**PC-Aktionen**): the device may use the **PC actions** widget like the panel: lock, displays off,
  sleep, hibernate, sign out, restart and shut down – over Wi-Fi too. Never more than Windows itself offers: while your
  Windows is locked, everything but **Sign out** (the lock screen has no sign-out); while your session is not at the
  screen (someone else signed in with fast user switching, a disconnected remote session) or its state cannot be read,
  only **Lock** and **Displays off**. Anything else says **The PC is locked.** Every action except **Displays off** asks
  first on the device, exactly as on the panel, and the notice on the PC names the device (for example "“Restart” –
  triggered from “iPhone”."). Without the right, the widget and the lock, sleep, restart and shut-down tiles of the
  **PC controls** widget say where to turn it on.
- **PC controls** (**PC-Steuerung**): the device changes the brightness of each PC monitor (DDC/CI, the **Brightness**
  tile of the **PC controls** widget), **Do not disturb**, the power plan and OLED protection, runs the kitchen timer
  and brings PC windows to the front with the window switcher (window titles only with the data area **Windows**).
  Moving windows between monitors stays on the PC. Which monitor OLED protection covers, its emergency key and whether
  the kitchen timer switches on **Do not disturb** come from the widget's settings on the PC. The brightness slider and
  the timer's **One more minute** button notify once per device and monitor or timer within 30 seconds; every other
  change notifies every time. The kitchen timer runs in EmberDeck itself: the panel and every device show the same
  timer, it rings on the PC, and a device showing it shows the alarm too (a tone only where the browser allows it, for
  example after touching the timer on an iPhone).
- **Control Discord** (**Discord bedienen**, optional Discord integration): the Discord card on the device switches the
  PC's microphone and sound, leaves the call and joins a voice channel you saved as a favourite on the PC (press and
  hold a voice channel in the PC's Discord widget); other channels cannot be joined from a device, except the call the
  device just left, once and within 60 seconds (**Rejoin**, **Wieder beitreten**; not while the PC is in another call
  by then: **The PC is already in a call.**, **Der PC ist schon in einem Gespräch.**). It can also mute a person in the
  PC's call for the PC only: Discord's local mute, which changes nothing for the others. This can switch the PC's
  microphone on. Outside a call the card shows who is signed in on the PC, whether the microphone and the sound are
  on, and that the people in a call appear once you join a voice channel. How the card is operated on a phone:
  [Direct controls](#direct-controls).
- **AI approvals** (**KI-Freigaben**, optional Codex or Claude Code integration; needs **Control** and the data area
  **AI agents**): the agents card on the device shows the open requests of its agent with the same summary as the PC
  (what, the command, file or address, why, where) and offers **Decline** (**Ablehnen**) and **Allow** (**Zulassen**).
  **Allow** works only for commands, web pages and searches the device shows completely: a text that does not fit opens
  in a sheet first (**Show the whole text**, **Ganzen Text zeigen**). It counts only after a moment, asks a second time
  (**Really allow?**, **Wirklich zulassen?**) for a Claude session started outside EmberDeck and needs an unlocked PC.
  File changes and other tools are checked and allowed on the PC (**Check and allow on the PC.**, **Prüfen und zulassen
  am PC.**), and so are requests with settings the device does not show; the device can decline them. Questions, the
  change preview and "allow for this session" stay on the PC. If the PC answered first, the device's answer is refused
  (**This request is no longer open: it has already been answered or has expired.**). It is built to work the same in
  the EmberDeck app and in Safari on an iPhone or iPad (checked in the Safari engine before a release).
- **Home Assistant from a phone:** only lights, switches, input switches, fans, covers and media players. Scripts and
  scenes only with **Home Assistant scripts and scenes** for that device. Thermostats are shown but not operated; no
  locks, alarms or cameras.
- **Data areas** (**Datenbereiche**), per device: **System**, **Media**, **Weather**, **Games**, **Smart home**, **AI
  agents** (with the 5-hour and weekly limits of Codex and Claude Code), **Calendar**, **Notes**, **Photos**,
  **Notifications**, **Discord voice channel**, **Steam friends** (**Steam-Freunde**) and **Windows** (**Fenster**,
  window titles for the window switcher and, together with **System**, the names of the top programs in the hardware
  details: program names tell what someone does on the PC, like window titles). By default a new device gets all of them (**All data areas**, **Alle
  Datenbereiche**, in the installer, the setup and the pairing dialog); without that choice it gets the first six.
  What is switched off never leaves the PC. Never empty or invented values.
- **Notifications** (**Mitteilungen**): the notifications widget on the device shows title, text and source of
  EmberDeck's notifications, newest first, read-only. Each also needs its source's own data area (**System** for
  batteries, drives and sensors, **Media**, **Smart home**, **AI agents**, **Discord voice channel**); Home Assistant
  notices only for what the device's dashboard shows, price alerts only with a markets widget. Notices from Windows and
  from EmberDeck itself stay on the PC, texts that contain a path, an address or a token stay on the PC, pictures are
  never sent, batteries are named by their kind, and agent and Discord notices show a fixed headline only.
- **Steam friends** (**Steam-Freunde**, optional, own Steam Web API key): who is online and what they play, with the
  favourites. With **Start programs and shortcuts** and the data area **Games** a friend's Steam chat or profile opens
  on the PC. Favourites and the Steam setup are changed on the PC only.
- **Never from a phone:** settings, the profile, credentials, updates, files, pairing and rights.
- **When something is refused, the phone says where to allow it.** A widget or button whose right or data area is off
  shows **Not shared with this device** (**Für dieses Gerät nicht freigegeben**) and the way, for example "Enable it on
  the PC under Devices & layouts → “iPhone” → Data areas → Discord voice channel." (**Am PC unter Geräte & Layouts →
  „iPhone“ → Datenbereiche → Discord-Sprachkanal freigeben.**). Every dashboard widget works on a device behind its
  right or data area; only a part that belongs to managing EmberDeck says **This part stays on the PC.** (**Dieser Teil
  bleibt am PC.**).
- Videos and web wallpapers are not shown on phones.
- The phone shows a small dot for the connection state and a discreet note **Unencrypted (Wi-Fi)** (**Unverschlüsselt
  (WLAN)**) in a slim strip above the cards; over the [remote access](remote-access.md) it says **Over VPN – encrypted by
  the VPN** (**Über VPN – verschlüsselt durch das VPN**), and on the USB cable there is no note. While music plays on the PC, the audio island sits in the middle of that
  strip as a small black capsule; tap it for the title and, with **Control**, play, pause and skip. The strip keeps its
  row wherever the island can appear, also while nothing plays, so the cards never jump when music starts or stops. It
  folds away, with the dot in the top corner, only where no island can appear and nothing else is in it: with the audio
  island switched off or on pages and views that never show it (the Media, Standby, Development and Discord views, a
  Start page with the media widget). Each device has its own choice in the device centre under **Display** →
  **Audio island**: **Same as the PC** follows **Settings → Appearance → Audio island** on the PC, **On** and **Off**
  apply to this device only, whatever the PC's setting is. The live preview shows the change at once. For more room in
  the EmberDeck app on the cable, set the audio island of that device to **Off**.
- Long-press the edge of the phone's screen (or use the button **This device**, **Dieses Gerät**, with a keyboard or a
  screen reader) to open the **device sheet**: choose page or view, see what the PC allows this device (rights and data
  areas, read only, with where to change them), get help with keeping the screen awake, or **Forget device** (**Gerät
  vergessen**). Everything else is set up on the PC.

What is stored and sent is listed in [Privacy](PRIVACY.md#phone-and-tablet-optional-local-server). In short: the server
settings in `remote.json`, the default rights in `remote-grants.json` and the pairing data in `remote-devices.bin`
(Windows DPAPI) are never part of the profile, exports, backups or reports; device layouts (no secrets) are part of the
profile and can be exported. Nothing leaves your home network.

**Never forward the port in your router.** EmberDeck never opens router ports itself (no UPnP), and the display is
meant for your home network only.

**Security notes.** The connection is plain HTTP, so someone who can read your Wi-Fi traffic can see what the phone
shows, and someone who can also change it can act within the device's rights (see the warning above). The device key is
derived from the pairing secret and public values: anyone who sees the QR code or the code (also on a photo of the
screen) **and** records the pairing can work out the key, and for the manual code an offline search of 80 bits is
possible (very expensive, not impossible). Pair only in a network and at a moment you trust. A lost device can be
removed on the PC (**Settings → Phone & tablet** or **Remove device** in the device centre); it is disconnected at once.
More in the [threat model](security/THREAT_MODEL.md) (German).

### Starting programs from the phone

With **Start programs and shortcuts** (**Programme und Shortcuts starten**) – over Wi-Fi as well as over the cable –
the shortcut tiles, built widgets, the game library, an idle media card (**Keep listening**, **Weiterhören**, and the
PC's music apps) and the Steam friends card start things on the PC:

- **Every kind of saved shortcut tile:** programs (also with arguments or another start folder), folders, web pages,
  key combinations, scripts, action chains, Windows settings and imported entries, and the blocks of built widgets
  (each block under the rules of its own widget). The phone sends only ids; the PC takes target, arguments, start
  folder, script, keys and steps from its own saved profile.
- **Marked tiles ask on the device.** A tile marked **Confirm before running** (**Vor dem Ausführen bestätigen**) and
  every imported entry ask on the device first, with the same details as the PC's own question (program, arguments,
  start folder, address, steps of a chain, origin; hidden and direction characters made visible), for example **Run
  action?** (**Aktion ausführen?**). The answer counts once and only for a short time. Other scripts, key combinations,
  arguments and chains start from a device without a question on the PC: the person is at the device.
- **Stays on the PC:** network folders, and a marked entry whose details would hold an address of EmberDeck itself or
  a `file:` address; such a tile says **Only possible on the PC.** (**Nur am PC möglich.**).
- Never while Windows is locked (**The PC is locked.**, **Der PC ist gesperrt.**). The PC shows a notification with
  what was started and from which device before it starts.
- On a phone the tiles of a half-width card sit in two columns; a tile whose name does not fit on its line shows its
  icon alone (the name stays its tooltip and the name a screen reader reads), and more tiles than fit are on further
  pages with dots under them.

## Switching the mode

**Settings → Display & devices** (**Anzeige & Geräte**, formerly **Windows & monitor**) has **Show EmberDeck on**
(**EmberDeck zeigen auf**): **Second screen**, **Phone & tablet** or **Both**. The change takes effect at once and says
what happens (for example **Phone & tablet set. The server starts and the PC window becomes the device centre.**,
**Handy & Tablet eingestellt. Der Server startet, das PC-Fenster wird zur Gerätezentrale.**).

- **Second screen:** as before; the server is off and paired devices are paused.
- **Phone & tablet:** the server is on, the PC window is the device centre, and EmberDeck starts hidden in the
  notification area. The panel care for a second monitor (keeping the deck on the panel, taskbar handling) is off.
  The PC window has the normal Windows title bar to move, minimise, maximise and close it; its close button only hides
  it and the server keeps running (a Windows notification says so the first time). Quit with **Quit EmberDeck**
  (**EmberDeck beenden**) in the menu of the notification area icon.
- **Both:** the panel works as before and the server is on; the device centre opens as a dialog. In window mode
  (full screen off) the close button hides the window as well.

Nothing is lost when you switch back to **Second screen**: paired devices stay (paused) with their layouts.

<p align="center"><img src="media/remote-settings.webp" width="80%" alt="Settings, area Phone and tablet: ready, the address for the device's browser, the note that Wi-Fi is unencrypted, Pair device, Open devices and layouts, and the first two paired devices (demo values)"></p>

**Settings → Phone & tablet** (**Handy & Tablet**) has: the switch **Phone & tablet** with the state and its reason,
the **Address for the device's browser** (**Adresse für den Browser des Geräts**), **Pair device**, **Open devices &
layouts**, the paired devices (name, kind, connected or last seen, rights, remove), **Default rights for new devices**
(**Standardrechte für neue Geräte**, see [Rights and privacy](#rights-and-privacy)), the firewall rule, **Over USB
(Android)** (**Per USB (Android)**, see [Android over USB](#android-over-usb), with **Update the app automatically**,
**App automatisch aktualisieren**, once a phone on the cable can take the app), **Start hidden in the notification
area** (**Unsichtbar im Infobereich starten**) and **Advanced: port and network adapter** (**Erweitert: Port und
Netzwerkadapter**). The menu of EmberDeck's icon next to the clock has **Phone & tablet** (ticked when on), **Pair a
device…** and **Devices & layouts…**. **Run setup again** includes the choice.

## Keeping the screen awake

A phone that goes dark is no dashboard. Over Wi-Fi a web page **cannot** keep the screen awake (the browser's wake lock
needs a secure connection or a loopback address such as `127.0.0.1`). EmberDeck does not pretend otherwise; use the phone's own settings. The setup
step **Keep awake** and the device sheet show the same tips for the device.

| Device | What to do |
| --- | --- |
| **iPhone / iPad** | **Settings → Display & Brightness → Auto-Lock → Never**. **Guided Access** (**Settings → Accessibility → Guided Access**; triple-click the side button in EmberDeck) only keeps EmberDeck in front: set auto-lock to **Never** in the Guided Access options as well, or the screen still turns off. |
| **Android** | Turn on **Stay awake** (while charging) in the developer options, or set the screen timeout in the display settings to the longest value. **App pinning** (**Settings → Security → App pinning**; names vary by maker) only keeps EmberDeck in front; it does not keep the screen on. |

Over USB (Android) the page keeps the screen awake by itself, see [Android over USB](#android-over-usb). In the
[EmberDeck app](#the-emberdeck-app-android) the screen stays on over the cable and over Wi-Fi alike while it shows the
dashboard; the app's own screens let it go off (**PC not reachable** after 3 minutes).

## Kiosk mode

For a permanent display use the system's own lock: **Guided Access** on iPhone and iPad, **App pinning** on Android.
They stop accidental swipes out of the page (keep the screen on as above). On the iPhone, the Home Screen app is the
way to get a page without the browser's bars, because the iPhone has no full screen function for web pages. On
Android the EmberDeck app shows the dashboard full screen; the system bars come back with a swipe from the edge.

## OLED and battery

- At night the phone can dim (**Dim at night**; off by default, switch it on under **Devices & layouts → device →
  Standby**), and after a time without a touch it can show a clock or black
  (**Screensaver**); a tap wakes it. A slow pixel shift moves the picture a little. These are done by the page with CSS
  and work on every device; in a browser they do not change the phone's real brightness (that is up to you). In the
  EmberDeck app, **Dim at night** lowers the phone's real brightness instead (never above what the phone is set to) and gives it back to the system by
  day. Moving the phone's own brightness slider ends the dimming at once.
  EmberDeck's OLED protection and monitor brightness (DDC/CI) of the PC never act on a phone.
- A phone that is on all day, charging all day, ages its battery. Many phones offer a **charge limit** (for example
  80 %) in their battery settings; use it. Keep the phone cool and out of direct sun.
- A bright screen on an OLED phone can burn in. Use the dimming, a black screensaver and a low brightness.

### The clock screensaver

With **Screensaver** set to **Clock** (**Uhr**), the device centre offers more for it under **Devices & layouts →
device → Standby**:

- **Screensaver clock** (**Uhr des Bildschirmschoners**): **Time only** (**Nur Uhrzeit**, the plain dim time as
  before, the default) or one of the [clock designs](user-guide.md#clock-designs), shown as the same small previews as
  for the clock widget (every design except the world clock). The clock stays dimmed on black.
- **Below the clock** (**Unter der Uhr**), each off by default: **Date** (**Datum**), **Weather** (**Wetter**:
  temperature and sky at the PC's weather location) and **Next event** (**Nächster Termin**: the next appointment from
  the calendars in [Home Assistant](integrations.md#home-assistant), optional).
- **How the screensaver looks** (**So sieht der Bildschirmschoner aus**): a preview in the shape of the device's
  screen, with the PC's data.

<p align="center"><img src="media/phone-screensaver.webp" width="80%" alt="The device centre, Standby of the demo iPhone: the screensaver clock choices as small previews (Flip chosen), the preview of the screensaver with the date, weather and next event below the clock, and the switches under Below the clock"></p>

A line shows only what the device may see: the weather needs the data area **Weather**, the next event **Smart Home**
and **Calendar** (**Datenbereiche**). Without them the line stays empty on the device, and the device centre says which
data area is off. A line also stays empty while the PC has nothing to show (no weather location, no appointment in
the next seven days): nothing is guessed. The device asks the PC for the weather every 15 minutes and for the
appointments every 5 minutes, and only while the screensaver shows. The PC answers the appointments without a calendar
widget on the device's dashboard only for a layout whose clock screensaver shows **Next event**.

## The EmberDeck app (Android)

The EmberDeck app is a small Android app of EmberDeck's own. It shows the same phone page as the browser, but full
screen and without the browser's bars, and it is the way the USB assistant offers first on Android. It is **optional**:
the browser keeps working, and iPhone and iPad keep using the page as a Home Screen app (Apple gives no comparable
way); everything except the app's own extras is built to work the same there (checked in the Safari engine before a
release). The app was tried in the Android emulator only, not yet on a real phone, with Google Play Protect or with
makers' installation blocks.

**What the app does differently:**

- **Full screen**, with the system bars hidden until you swipe from the edge.
- **The back button closes what is open first:** a sheet (**+N**, a widget's details), a dialog over it, the
  explanation of a widget that is not shared, the full text of an AI request, the device sheet or the opened audio
  island, the topmost first. Only when nothing is open does it say **Press back again to exit** (**Zum Beenden noch
  einmal drücken**); a second press within 2 seconds leaves the app. A page cannot keep you in the app: after three
  presses that only closed something, without a touch in between, back goes straight to that question. In a browser,
  back closes an open sheet first, then the browser's own back applies.
- **The screen stays on** over the cable and over Wi-Fi while the app shows the dashboard, the orientation chosen for
  the device's layout is held by the app itself (no note to turn the phone), and **Dim at night** lowers the real
  brightness. The app's own screens give the brightness back to the system and let the display go off: **PC not
  reachable** keeps it on for 3 minutes, then the phone's normal screen timeout applies (tap the phone to wake it; the
  app connects again), and the set-up screen and **Android System WebView is too old** never keep it on.
- **One device for the cable and the Wi-Fi.** The app keeps its pairing in its own storage, not per page address. On
  the cable it uses the cable; without it, it uses the PC's Wi-Fi address, which EmberDeck gave it over the cable (a
  private address only). It is one device in the device centre with one set of rights. Plugging the cable in again
  switches back without a new pairing. Over Wi-Fi the connection is unencrypted, as in a browser. Since app 1.1 it also
  learns the **address for on the road** of the [remote access over a private VPN](remote-access.md#on-the-phone) from
  the PC by itself and tries it after the cable and the Wi-Fi, with the same pairing.
- **Its own screens instead of browser errors:** **PC not reachable** (**PC nicht erreichbar**) with the code
  `E-APP-UNREACHABLE`, **Try again now** (**Jetzt erneut versuchen**) and **Change Wi-Fi address** (**WLAN-Adresse
  ändern**); it tries again every 5 seconds by itself. Without a PC it knows, the app shows **Connect to your PC**
  (**Mit dem PC verbinden**, without a code) with the field **Wi-Fi address of the PC** (**WLAN-Adresse vom PC**). An
  address typed there that differs from the one EmberDeck gave the app is a new PC for it: the app pairs anew with the
  short code.
- **Without a pairing it trusts no program on the cable.** An app that holds no pairing key uses the USB cable only for
  EmberDeck's own **Open and pair** from the PC; otherwise it uses the PC's Wi-Fi address (pair there with the short
  code), and without one it shows **Connect to your PC**: open it from EmberDeck on the PC, or type the Wi-Fi address.
  While the app holds its key but has not proved the cable yet, the page shows that it is connecting (not the pairing
  screen) and asks again every 5 seconds.

**Installing it.** Connect the phone with the USB cable as in [Android over USB](#android-over-usb). When the assistant
reaches its step **EmberDeck app** (**EmberDeck-App**) with a phone that has no app, it installs the app by itself, once
per phone (some phones ask first; confirm on the phone); if that fails, the step names the code, and **Install app**
(**App installieren**) tries again. **Open and pair** (**Öffnen und koppeln**) then starts it with a one-time
pairing secret: the app pairs by itself, and you confirm the comparison code on the PC as always (**The app is open on
the phone. When it pairs, the PC asks for the comparison code in a moment: confirm only when it is the same on both
screens.**). The pairing dialog shows **EmberDeck app (USB cable)**. **Open in the browser instead** (**Stattdessen im
Browser öffnen**) takes the browser way. If the phone already has an EmberDeck app with another signature, the
assistant offers **Remove and install again** (**Entfernen und neu installieren**) after a question; the pairing on the
phone is lost with it.

**Updating it.** The app is installed and updated **only over the USB cable** – never over the Wi-Fi and never by
itself from the internet. **Update the app automatically** (**App automatisch aktualisieren**, on by default, below
the assistant's steps) installs the new version when the phone is on the cable and its app is older than the one that
comes with EmberDeck; without the cable nothing changes. A failed update of a version is tried once per phone; **Update
app** (**App aktualisieren**) or **Install app** tries again. While this switch is on, a phone with an older app shows a
note to connect it with the USB cable (**Close note**, **Hinweis schließen**, hides it). The automatic update never
installs a missing app; only the assistant's step does (see above). Before every installation EmberDeck checks the app
file against a checksum built into EmberDeck.

**After a cable gap.** When the cable was out, or something else than EmberDeck answered on it, the app may restart
itself once when the cable works again (a short black screen). A pairing that was running when the cable was pulled
must be started again on the PC (**Open and pair**); if the PC already lists the device while the phone has no
pairing, remove the leftover under **Devices & layouts → device → Remove device** (**Gerät entfernen**). A device you
removed on the PC shows `E-APP-CABLE-PROOF` on the cable; **Open and pair** pairs it anew. If the app has used the cable
already, it also restarts itself once and empties its cache before a new **Open and pair**, so the pairing page is loaded fresh
through the cable.

**What the app may do on the phone.** It asks only for the network and its state (Android permissions **Internet** and
network state). It loads nothing but the PC's own page (on the cable `http://127.0.0.1:<port>`, never the name
`localhost`; on Wi-Fi a private address; on the road the PC's address or `.ts.net` name in your private VPN), turns off
the WebView's Safe Browsing lookups and usage metrics, and nothing of it is backed up or moved to another phone. The
pairing key lives in the app's own storage, never in the page's storage. EmberDeck opens it through an entrance that
only the adb shell can start, so another app on the phone cannot hand it an address or a pairing code. On the cable the
app gives the page its key only after EmberDeck proved, with this device's key, that it really is the PC on the other
end. Details in the [threat model](security/THREAT_MODEL.md) (German); what the app stores in
[Privacy](PRIVACY.md#phone-and-tablet-optional-local-server).

### The app's codes

**Not working?** (**Es klappt nicht?**) has **The EmberDeck app (Android)** (**Die EmberDeck-App (Android)**) under
**What do you see on the phone?**, with the code the app shows. The codes and where they are shown (the app's own
screen, or the PC: the USB assistant and **Not working?**):

| Code | Shown | Meaning | What to do |
| --- | --- | --- | --- |
| `E-APP-MISSING` | PC | This EmberDeck installation does not contain the app, or its file is damaged. | Install EmberDeck again, or connect the phone in the browser for now. |
| `E-APP-INSTALL-RESTRICTED` | PC | The phone does not allow installing over USB. | Xiaomi, Redmi and Poco: turn on Developer options → **Install via USB**. Samsung: turn off **Auto Blocker** (Settings → Security and privacy). Then install again. |
| `E-APP-INSTALL-VERIFY` | PC | Google Play Protect refused the installation. | Choose **Install anyway** on the phone, or turn off **Verify apps over USB** in the developer options. Then install again. |
| `E-APP-INSTALL-SIGNATURE` | PC | Another EmberDeck app with a different signature is installed. | Remove it (**Remove and install again**); the pairing on the phone is lost. |
| `E-APP-INSTALL-ANDROID` | PC | The phone's Android is older than 10. | Connect this phone in the browser. |
| `E-APP-INSTALL-STORAGE` | PC | Not enough free storage on the phone. | Free some storage, then install again. |
| `E-APP-INSTALL-TIMEOUT` | PC | The phone gave no confirmation within 2 minutes. | Turn the screen on, confirm the question on the phone and install again. |
| `E-APP-INSTALL-FAILED` | PC | Android did not install the app and gave no closer reason. A phone with a newer app than this EmberDeck keeps it: the step then says **It is newer than the one that comes with EmberDeck.** (**Sie ist neuer als die mitgelieferte.**). | Check the cable and try again, otherwise connect in the browser. |
| `E-APP-UNREACHABLE` | App screen, PC | The app got no answer over the cable or the Wi-Fi. | Is EmberDeck running? Check the cable and the USB forwarding, and whether phone and PC are on the same Wi-Fi. |
| `E-APP-CABLE-PROOF` | App screen, PC | Something answered on the USB cable that could not prove to be EmberDeck on this PC (or the PC no longer knows this device). | Plug the cable in again, or open the app from EmberDeck with **Open and pair**. |
| `E-APP-HTTP` | App screen, PC | EmberDeck on the PC refused the page for this phone (with the HTTP status). | See [Error codes](#error-codes) and **Not working?** on the PC. |
| `E-APP-WEBVIEW-OLD` | App screen, PC | The phone's Android System WebView is older than 122. | Update **Android System WebView** (and Chrome) in the Play Store (**Open Play Store**), then open the app again. |
| `E-APP-RENDERER` | PC | The app's display crashed; the app started it again by itself (no screen of its own). | Close the app and open it again; if it happens again, update the Android System WebView. |

The PC's **Not working?** knows every code of this table with its steps: a code read off the phone can be picked under
**Error message with a code**, and the PC names the installation codes itself. Without a PC address the app shows
**Connect to your PC** (no code).

## Android over USB

**Settings → Phone & tablet → Over USB (Android)** (**Per USB (Android)**) connects an Android phone or tablet through
a USB cable instead of the Wi-Fi. Like the whole phone and tablet display it is **optional and off by default**.

With the cable EmberDeck opens a private path from the phone to the PC (`adb reverse`, listening on the phone itself
only). The phone then opens `http://127.0.0.1:47823`, which the browser treats as a secure context: the page keeps the
screen awake by itself, the connection does not use your Wi-Fi at all, and programs can be started from tiles once you
allow it for the device. The browser and the optional EmberDeck app use the same address.

**Paired in the browser over USB before?** The browser way used `http://localhost:47823` before; it now opens
`http://127.0.0.1:47823`, and EmberDeck no longer loads the old address. For the browser that is a new page, so the
phone must pair once more: use **Open the page on the phone and pair** below (or type the new address), then remove the
old device under **Devices & layouts → device → Remove device** (**Gerät entfernen**): its key stays in the browser
under the old address, which no longer belongs to EmberDeck, so another app on the phone could read it there. An old
home screen shortcut to `localhost` no longer works; add the new page to the home screen. The EmberDeck app is not affected.
**This is for Android only: an iPhone cannot be connected by cable, only over Wi-Fi.**

**The assistant.** Under **Settings → Phone & tablet → Over USB (Android)**, or in the device centre under **Pair
device → Over a USB cable (Android)** (**Gerät koppeln → Per USB-Kabel (Android)**), switch on **Allow the USB
connection** (**USB-Verbindung erlauben**). That is the one click on the PC; a live checklist then moves on by itself:

<p align="center"><img src="media/remote-settings-usb.webp" width="80%" alt="Settings, section Over USB (Android): Allow the USB connection switched on, the note on Google's licence terms, the state Ready for an Android device on the USB cable and the checklist with every step ticked, the last one saying that Demo-Pixel is connected over USB (demo values)"></p>

1. **Android tool (adb)** (**Android-Werkzeug (adb)**): EmberDeck looks for `adb` – a folder you chose earlier or its
   own download, Android Studio's SDK (also `ANDROID_HOME`, `ANDROID_SDK_ROOT`), installs from winget, scoop or
   Chocolatey (platform-tools or scrcpy), then `PATH`. If none is found, switching on is your consent to load Google's
   Android SDK Platform-Tools (about 8 MB, under Google's [licence terms](https://developer.android.com/studio/terms),
   as the switch says). EmberDeck downloads them only from `dl.google.com`, compares size and checksum with Google's
   list, checks that `adb.exe` is signed by Google, keeps only `adb.exe`, its two DLLs and the notice file in its data
   folder (`tools\platform-tools`) and remembers their checksums. A progress bar shows the download, **Cancel**
   (**Abbrechen**) stops it, and a failure says why (offline, checksum, signature …) with **Try again** (**Erneut
   versuchen**); nothing half-loaded stays behind. EmberDeck never loads anything without your click and does not ship
   the tools.
2. **Connect the phone with a USB cable** (**Handy per USB-Kabel verbinden**): turn on the developer options and **USB
   debugging** on the phone (the hints for Samsung, Google Pixel, Xiaomi/Redmi and others open below) and connect a
   **data cable** (a charge-only cable is not enough). If no phone is found after 20 seconds, the step names the usual
   causes and links to the makers' USB driver pages (for example Samsung's); EmberDeck installs no driver.
3. **Allow on the phone** (**Am Handy zulassen**): the phone asks whether to allow USB debugging from this PC; tap
   **Allow** (best with **Always allow from this computer**).
4. **EmberDeck app** (**EmberDeck-App**): on a phone this EmberDeck can install its app on, this step comes first: it
   installs a missing app by itself, once per phone (**Install app**, **App installieren**, tries again), and **Open and
   pair** (**Öffnen und koppeln**) starts it, see [The EmberDeck app](#the-emberdeck-app-android). **Open in the browser
   instead** (**Stattdessen im Browser öffnen**) switches to the browser step below, and **Use the EmberDeck app
   instead** (**Stattdessen die EmberDeck-App verwenden**) back.

   **Open the page on the phone and pair** (**Seite am Handy öffnen und koppeln**, the browser way): EmberDeck forwards
   the phone's `127.0.0.1` to the PC and opens `http://127.0.0.1:47823` in the phone's browser itself, with a one-time
   pairing code (valid for 2 minutes, once, only over the cable). The phone pairs without typing; you confirm the
   comparison code on the PC as always. The step says what really happened:
   - **The page was called up on the phone. Waiting for it to reach the PC …** (**Die Seite ist am Handy aufgerufen.
     Warte, bis sie den PC erreicht …**): Android took the link; EmberDeck waits for the page to arrive.
   - **A page reached the PC over the cable. Once the phone pairs, the PC asks for the comparison code.** (**Eine Seite
     hat den PC über das Kabel erreicht. Koppelt sich das Handy, fragt der PC gleich nach dem Vergleichscode.**). With
     several devices on the cable it adds that you type the address on the right phone if no request comes, and keeps
     the address and short code in view.
   - **The phone started the pairing. Check that the PC shows the same comparison code as your phone, and only then
     confirm.** (**Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein
     Handy, und bestätige erst dann.**) only once a pairing arrives with this opening's own one-time code. Another app
     on the phone that accepts web links could have taken the link instead of the browser, so confirm only when the
     phone shows EmberDeck's page in the browser with the same code.
   - **Nothing from the phone reached the PC.** (**Vom Handy ist nichts am PC angekommen.**): the browser may have
     blocked the call, or another app opened the link. EmberDeck sets up the forwarding again; open the page again or
     use **Show the address to type** (**Adresse zum Abtippen anzeigen**). If the page still comes up later (for
     example after choosing the browser), the step continues by itself.
   - **EmberDeck refused the page on the phone (reason: …)** (**EmberDeck hat die Seite am Handy abgewiesen (Grund:
     …)**) with one sentence on the reason code (see [Error codes](#error-codes)) and the address to type.
   - If Android does not open the page at all, the step shows the address and the short code.
   - A phone that was connected over the cable while the assistant is open and is plugged in again: its page on the
     phone connects again by itself, so the step says **The phone is back on the cable. Waiting briefly for the page on
     the phone to connect again by itself …** (**Das Handy ist wieder am Kabel. Wartet kurz, ob sich die Seite am Handy
     von selbst wieder verbindet …**) and opens a new pairing page only if the page does not come back within
     15 seconds (a new pairing would add the phone a second time). **Open on the phone again** (**Erneut am Handy
     öffnen**) opens it at once.

   Typing the address by hand: open `http://127.0.0.1:47823` on the phone and pair **on that page with the short code,
   not with the QR code** (a QR code of the Wi-Fi address would pair the Wi-Fi page). **Pair device**
   (**Gerät koppeln**) works while only the cable is ready, too. **Not working? Help for the USB cable** (**Es klappt
   nicht? Hilfe für das USB-Kabel**) below the checklist opens [Not working?](#not-working) for the cable.
5. **Done** (**Fertig**): the device is connected over USB. In the browser, add the page to the phone's home screen
   (Chrome menu → **Add to Home screen**); the app needs no shortcut. The switch **Start programs and shortcuts**
   (**Programme und Shortcuts starten**) can be changed right there.

In the browser, the page on `127.0.0.1` is a new address for the phone, so it pairs once more and appears as a device
of its own in the device centre; the EmberDeck app is one device for the cable and the Wi-Fi. Below the steps,
**Update the app automatically** (**App automatisch aktualisieren**) appears once a phone on the cable can take the
app. The section also lists every device `adb` sees – **connected** (**verbunden**), **Allow on the
phone** (**Am Handy erlauben**), **offline**, **USB cable only.** (**Nur per USB-Kabel.**: a device paired over the
network) – and whether the forwarding is active. **Advanced: use your own adb** (**Erweitert: eigenes adb
verwenden**) has **Choose adb folder** (**adb-Ordner wählen**) for an `adb` of your own; its files are checked by
their checksums, and if they change, EmberDeck says so and runs nothing until you choose the folder again. If
EmberDeck's own copy meets a newer `adb` server of another tool, **Update the tool** (**Werkzeug aktualisieren**)
loads the current version the same way.

For a connected device the device centre shows **over USB** (**per USB**) or **Wi-Fi (unencrypted)** (**WLAN
(unverschlüsselt)**), with **(app)** for the EmberDeck app. Starting programs works over Wi-Fi as well as over the
cable, see [Starting programs from the phone](#starting-programs-from-the-phone).

Please note:

- **Turn USB debugging off after use** (and do not leave it on a phone you lose). With it on, a person at the PC could
  control the phone through the cable.
- Banking and other apps may refuse to run, or warn, while developer options or USB debugging are on.
- **Wireless debugging is not supported.** Devices paired for wireless debugging (or connected with `adb connect`)
  are listed as **USB cable only.** (**Nur per USB-Kabel.**) and never get the forwarding, so they never get a secure
  connection. An Android emulator on the same PC counts like the cable.
- **The forwarding listens on the phone itself only.** EmberDeck sets its `adb reverse` rule for the phone's own
  `127.0.0.1`, so while the cable is in, other devices in the phone's Wi-Fi cannot reach the PC through it. If a phone's
  Android tools cannot do that, EmberDeck uses the ordinary forwarding (on every address of the phone) and **Not
  working?** says so: **USB forwarding also reachable from the phone's Wi-Fi** (**USB-Weiterleitung auch im WLAN des
  Handys erreichbar**). Paired devices stay protected by their key, but someone in that Wi-Fi could slow down pairing
  attempts and the app's cable check; switch the phone's Wi-Fi off while it is on the cable, or update its Android.
- **Browser way:** while no forwarding is active (cable out, USB mode off), another app on the phone could serve its
  own page at `http://127.0.0.1:47823`, read the device key EmberDeck keeps in the browser there, and later sign in over
  the cable as that device. What it could do is limited to that device's rights – with every right that includes
  starting shortcuts and scripts, PC actions, PC controls, Discord and AI approvals, always with a notice on the PC and
  only while the PC is unlocked. Restrict the rights of a browser device on the cable, and remove a device you no longer
  trust on the PC. The **EmberDeck app** does not have this gap: it gives its key to a page on the cable only after
  EmberDeck proved itself with this device's key. Details in the [threat model](security/THREAT_MODEL.md) (German).
- When EmberDeck opens the page on the phone in the browser, an app there that takes web links could receive the link
  with the one-time code instead of the browser and pair in its place; it would even show the right comparison code, so
  the PC cannot tell it apart. Confirm on the PC only when the phone shows EmberDeck's page in its browser, and remove a
  device you do not recognise.
- Uninstalling EmberDeck removes the whole `tools` folder in its data folder (the downloaded tools, an interrupted
  download included) as well.
- The cable way (forwarding, opening the page, pairing, the dashboard) was tried in an Android emulator with Chrome 124,
  and the EmberDeck app (installing, opening, pairing, cable and Wi-Fi) in an Android emulator; a real Android phone,
  Samsung Internet and Google's real download have not been tried yet. The download is checked with automated tests
  and a simulated download server.

## Not working?

**Not working?** (**Es klappt nicht?**) is the help on the PC for a phone or tablet that does not connect. You find it
in **Settings → Phone & tablet**, below the USB assistant (**Not working? Help for the USB cable**, **Es klappt nicht?
Hilfe für das USB-Kabel**), in the pairing dialog, in the device centre and on setup steps that do not get on. When a
phone recently reported a start error, the device centre says **A device recently did not get through. EmberDeck can
check why.** (**Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es liegt.**).

1. **How is the device connected?** (**Wie ist das Gerät verbunden?**): **Wi-Fi** (**WLAN**), **USB cable
   (Android)** (**USB-Kabel (Android)**) or **On the road (VPN)** (**Unterwegs (VPN)**, see
   [Remote access](remote-access.md#state-and-checks)), and which device. iPhone and iPad connect over Wi-Fi or, on the
   road, over VPN.
2. **What do you see on the phone?** (**Was siehst du am Handy?**): **Access denied** (**Zugriff verweigert**),
   **Black or empty screen** (**Schwarzer oder leerer Bildschirm**), **Page does not load / timeout** (**Seite lädt
   nicht / Zeitüberschreitung**), **Error message with a code** (**Fehlermeldung mit Code**; then pick it under **Code
   on the phone**, **Code am Handy**), **The EmberDeck app (Android)** (**Die EmberDeck-App (Android)**, Android only;
   then pick the app's code, see [The app's codes](#the-apps-codes)), **Pairing expires or is refused** (**Kopplung
   läuft ab oder wird abgelehnt**),
   **The PC does not recognise the phone (cable)** (**Handy wird am PC nicht erkannt (Kabel)**) or **The PC is not
   responding** (**PC antwortet nicht**).
3. **Start the checks** (**Prüfungen starten**): EmberDeck runs its checks and shows each one live as **OK**,
   **Note**, **Problem** or **not checked**. The checks only read; they change nothing:

   | Check | What it looks at |
   | --- | --- |
   | **Network profile** (**Netzwerkprofil**) | Whether Windows lists the network as **Private**, **Public**, a company network or names no profile yet. |
   | **Firewall rule** (**Firewall-Freigabe**) | EmberDeck's own rule, read again; also whether the last Windows prompt to add it was declined or closed. |
   | **Blocking firewall rules** (**Blockierende Firewall-Regeln**) | Windows Firewall rules that block EmberDeck or its port on private networks, **block all incoming connections**, and whether another firewall product is on (its rules cannot be read). |
   | **Network adapter** (**Netzwerkadapter**), **Virtual adapter** (**Virtueller Adapter**) | A virtual or VPN adapter in use, the PC's address only on a virtual adapter, a VPN beside it, or several networks on the PC. |
   | **Server in the home network** (**Server im Heimnetz**), **Port** | Whether the server listens, and whether the port is taken or reserved. |
   | **Server answers** (**Server antwortet**) | The PC asks its own server at its Wi-Fi address. This passes neither the firewall nor the Wi-Fi: “OK” means the server answers there, not that a phone gets through. |
   | **Android tool (adb)** (**Android-Werkzeug (adb)**), **Phone on the cable** (**Handy am Kabel**), **USB forwarding** (**USB-Weiterleitung**) | The cable way: adb ready, a phone found and allowed, the forwarding in place. |
   | **EmberDeck app on the phone** (**EmberDeck-App auf dem Handy**), **Last app installation** (**Letzte App-Installation**), **App start** (**Start der App**) | The EmberDeck app on the cable: installed and current, the code of a failed installation, and the codes the app reported itself. |
   | **Tailscale adapter** (**Tailscale-Adapter**), **VPN adapter's network profile** (**Netzwerkprofil des VPN-Adapters**), **Firewall rule for VPN** (**Firewall-Freigabe für VPN**), **Server in the VPN** (**Server im VPN**), **Server answers over VPN** (**Server antwortet über VPN**) | Only for **On the road (VPN)**: the [remote access](remote-access.md#state-and-checks) – Tailscale's adapter and its address, its profile, the VPN rule, the listener and a request to EmberDeck's own VPN address. |
   | **Request from the phone** (**Anfrage vom Handy**) | Whether a phone's request reached the PC at all, the page went out, or the server refused it (with the reason code). |
   | **Start of the phone page** (**Start der Handy-Seite**) | Start errors the phones reported (codes only, see [Error codes](#error-codes)). |

4. The result is a list of steps in order. Where EmberDeck can do a step itself, it has a button: **Allow firewall
   rule** (**Firewall freigeben**), **Open network in Windows** (**Netzwerk in Windows öffnen**), **Choose network
   adapter** (**Netzwerkadapter wählen**), **Open the USB assistant** (**USB-Assistent öffnen**), **Restart
   pairing** (**Kopplung neu starten**), **Show the address to type** (**Adresse zum Abtippen anzeigen**), **Open on
   the phone again** (**Erneut am Handy öffnen**), **Open the road settings** (**Unterwegs-Einstellungen öffnen**),
   **Allow the firewall for VPN** (**Firewall für VPN freigeben**) or **Check again** (**Erneut prüfen**). What the PC cannot see, such
   as a guest Wi-Fi or isolation in the router, is marked **Please check** (**Bitte prüfen**). The help never switches
   the USB cable on itself: with the cable off, its step leads to the USB assistant, where the switch **Allow the USB
   connection** says what EmberDeck then loads from Google.
5. None of it helps: **Report a problem** (**Problem melden**) creates a report without personal data
   ([how it works](troubleshooting.md#reporting-a-problem)). It lists the checks, the server's refusals and the phones'
   start reports as fixed codes, and for the EmberDeck app its state, the app and WebView versions and its codes.

### Diagnostics on the phone

Every start notice on the phone has **Show diagnostics** (**Diagnose anzeigen**), and the page's address with `#diag` at
the end (for example `http://<PC address>:47823/#diag`) opens the same view. It shows the browser and its version,
**Browser recent enough**, **Secure context** (**no (normal on Wi-Fi)**), cable or Wi-Fi, whether the **Connection to
the PC (WebSocket)** is reachable and, under **Saved errors**, the codes with stage and time. It pairs nothing, signs in
nothing and sends nothing (it only opens the PC's connection and closes it again at once), and it also works on browsers
too old for the dashboard. **Back to EmberDeck** leaves it. The phone keeps at most five codes, only code, stage and
time, and sends them to the PC after its next successful sign-in.

## Troubleshooting

Start with [Not working?](#not-working): it runs the checks and names the steps for your case. By symptom:

| What you see | Cause and fix |
| --- | --- |
| **The page stays empty or dark, without a logo or text, then the browser's own error page** | Nothing from the PC reaches the phone: the request does not get through (firewall, guest Wi-Fi, router isolation, another network, VPN). EmberDeck's page cannot show anything here, because nothing arrives. On the PC, **Not working?** checks it (**Request from the phone**: nothing arrived). |
| **The logo and “Loading EmberDeck …” stay, then a notice with a code** | The page arrived but did not start. See [Error codes](#error-codes). |
| **The browser shows “403” or EmberDeck's page “EmberDeck refused this page”** | The server refused the page; the page names a reason code, see [Error codes](#error-codes). Usually it helps to type the address into the browser's address bar by hand. |
| **The same page with the reason `host-mismatch` (421)** | The address arrived in another form than EmberDeck expects (another name for the PC, an old address). Type the address exactly as EmberDeck shows it. |
| **PC is not responding** (**PC antwortet nicht**) on the phone | The connection is up, but EmberDeck on the PC does not answer. Tap **Connect again** (**Neu verbinden**); if it stays, restart EmberDeck on the PC. |
| **PC is asleep or off** (**PC schläft oder ist aus**) | The PC cannot be reached: wake it; the phone connects by itself. |
| The phone cannot reach the PC | The PC must be on and awake, and EmberDeck must run. **Settings → Phone & tablet** shows the state and names the reason. |
| **The network is “Public” in Windows** (**Das Netzwerk ist in Windows „Öffentlich“**) | EmberDeck only serves a **Private** network and switches the server off within 5 seconds when the network turns public. Use **Open network in Windows** (**Netzwerk in Windows öffnen**), or in Windows open **Settings → Network & internet**, your Wi-Fi or Ethernet, and set **Network profile type** to **Private network**. EmberDeck then starts by itself. A company network (domain) is never served. |
| **Firewall rule missing** (**Firewall-Freigabe fehlt**) | Use **Allow** (**Freigeben**) in the setup or in **Settings → Phone & tablet**; Windows asks for administrator rights once; if you declined or closed that prompt, the settings say **Windows did not allow the firewall rule** (**Windows hat die Firewall-Freigabe nicht erlaubt**) with **Allow again** (**Erneut freigeben**). The rule is named **EmberDeck Remote Display**. Another security program's firewall may need its own rule for TCP port `47823`; EmberDeck sees that such a firewall is on, but not its rules. A Windows Firewall rule that **blocks** the port (made by you or another program) does not change the state in the settings (the server still shows as ready); **Not working?** finds it (**Blocking firewall rules**). |
| A VPN is on | At home: a VPN that sends all traffic elsewhere can keep the phone from reaching the PC's Wi-Fi address. Allow local network access in it, or turn it off on PC and phone. The home network way never uses a VPN adapter's address. With Tailscale on both, the optional [remote access](remote-access.md) can be used instead, at home and on the road. |
| Guest network, "AP isolation" | Guest networks and routers with client isolation stop devices from talking to each other. Put both in the main network or turn the isolation off. |
| Mesh Wi-Fi with several subnets | If phone and PC get addresses in different ranges, the firewall rule (local subnet only) and the server do not reach across. Connect both to the same router or node, or use USB with Android. |
| Mobile data | The phone must use the Wi-Fi of your home network; the PC is not reachable from the internet, on purpose. On the road, the optional [remote access over a private VPN](remote-access.md) reaches the PC without opening it to the internet. |
| **Address changed** (**Adresse geändert**) | The server listens on one address. When the PC gets a new one, the server starts again on the new address by itself, but paired phones still look for the old one: **pair them again** (or scan the new QR code; on an iPhone in the Home Screen app with the code). The device centre and the settings say so until the next pairing. Giving the PC a fixed address in your router avoids this. |
| **No Wi-Fi or LAN found** (**Kein WLAN oder LAN gefunden**) | EmberDeck only uses private addresses of real network adapters, never virtual ones (Hyper-V, WSL, Docker, VPN). If the PC's network card is shared through a Hyper-V external switch, its address sits on a virtual adapter and EmberDeck finds none; this is a known limit. |
| The iPhone does not pair | Use the Home Screen app and the short code, not the browser link. See [Pairing a device](#pairing-a-device). |
| The phone goes dark | See [Keeping the screen awake](#keeping-the-screen-awake). |
| The port is in use or reserved | Another program uses `47823`, or Windows reserved it. EmberDeck names this and does not move to another port by itself; change the port under **Advanced: port and network adapter** in **Settings → Phone & tablet**, then allow the firewall rule again (**Allow**, **Freigeben**: the rule is made for one port) and pair the devices again. |
| USB: **Allow on the phone** (**Am Handy erlauben**) | The phone asks whether to allow USB debugging from this PC. Confirm it there (**Always allow**). Nothing shows up at all: use a data cable and check that USB debugging is on. |
| USB: an `adb` of another version already runs | Another tool (for example Android Studio) runs its own `adb` server. Close it, or choose that tool's `adb` folder with **Choose adb folder** (**adb-Ordner wählen**); with EmberDeck's own copy, **Update the tool** (**Werkzeug aktualisieren**) loads the current one. |
| USB: the phone is not found | Use a data cable, check that USB debugging is on, try another USB port. Some makers need their USB driver (the assistant links to the driver pages after 20 seconds). |
| The EmberDeck app shows **PC not reachable** (**PC nicht erreichbar**) | Neither the cable nor the Wi-Fi nor the address for on the road answers. Is EmberDeck running on the PC? On the cable: **Over USB (Android)** on and the forwarding active; on Wi-Fi: same network; on the road: Tailscale connected on the phone and **Reachable on the road too** ([remote access](remote-access.md)) on at the PC. The app tries again every 5 seconds. See [The app's codes](#the-apps-codes). |
| The EmberDeck app goes black for a moment | After the cable was out or something else answered on it, the app restarts itself once before it uses the cable again. A pairing that was running then must be started again with **Open and pair**. |
| The phone's screen goes off while the app shows **PC not reachable** | On purpose: the app's own screens keep the display on for 3 minutes at most, then the phone's screen timeout applies. Tap the phone to wake it; the app connects again by itself. |
| Back closes a sheet instead of the app | On purpose: back first closes what is open on top of the page. With nothing open it says **Press back again to exit**. |
| The EmberDeck app cannot be installed | The assistant names the code (`E-APP-INSTALL-…`) and what to do, see [The app's codes](#the-apps-codes); **Open in the browser instead** always works. |

### Error codes

The phone shows a start code on its notice (**Code: …**); a refused page shows a reason code (**Grund / Reason: …**).
Choose the code in **Not working?** under **Error message with a code** to get the steps for it. A start notice
(`E-BOOT-…`, `E-BROWSER-OLD`) removes the one-time pairing code of a QR link from the address, so it does not stay in
the browser history; after **Reload**, pair with the short code or scan a new QR code.

| Code | What the phone says | Meaning | What to do |
| --- | --- | --- | --- |
| `E-BOOT-ERROR` | **EmberDeck could not start.** | The page arrived, but its start failed in the browser. | Reload. If that does not help: update the browser, turn off an ad blocker or data saver for the page, or try another browser (Chrome on Android). |
| `E-BOOT-TIMEOUT` | **EmberDeck does not load.** | The page arrived, but its files did not within 15 seconds; usually a weak or stuck connection. If the page still starts, the PC is not told. | Reload. Over Wi-Fi: phone and PC on the same Wi-Fi, closer to the router. Over the cable: cable plugged in and **Over USB (Android)** on at the PC. Is EmberDeck running? |
| `E-BROWSER-OLD` | **This browser is too old for EmberDeck.** | The browser lacks what the page needs. | Update the browser (on iPhone and iPad: iOS or iPadOS) and reload. Supported is Chrome 122 or later on Android and iOS 17 or later. |
| `E-LOAD-TIMEOUT` | **EmberDeck is taking unusually long to load.** | The dashboard's main file has not arrived after 15 seconds; the page keeps waiting. If it still arrives and the page starts, the PC is not told (a slow start is no failure). | **Reload** often helps. Over Wi-Fi: phone and PC on the same network, a weak Wi-Fi is the usual cause. Over the cable: is it still plugged in? |
| `E-LOAD-FAILED` | **EmberDeck could not be loaded. Please reload the page.** | The dashboard's files failed to load, also after the page reloaded itself. | Reload. If it stays like this, the connection is unreliable: over Wi-Fi check the Wi-Fi, over the cable the cable and **Over USB (Android)** at the PC. |
| `E-INIT-TIMEOUT` | **PC is not responding** (**PC antwortet nicht**) | The connection to the PC is up, but EmberDeck on the PC sent no data within 15 seconds. | Tap **Connect again** (**Neu verbinden**). If the PC has just started, wait a moment; otherwise restart EmberDeck on the PC. |
| `fetch-site` | **EmberDeck refused this page** | The browser reported the page as opened from another app or site, which EmberDeck refuses for anything but a real page navigation. | Type the address into the browser's address bar by hand. |
| `host-mismatch` (421), `host-missing` | **EmberDeck refused this page** (only for 421) | The address arrived in another form than expected, for example another name for the PC. | Type the address exactly as EmberDeck shows it. |
| `origin`, `ws-origin`, `api-origin` | **EmberDeck refused this page** or no connection | The request came from another page. | Open the address directly, not from another page. Browser extensions or a proxy on the phone can cause this too. |
| `revoked` | – | The device was removed on the PC. | Pair again. |
| `auth`, `mac` | – | The phone's key does not match this PC, for example after a reinstallation or on another PC. | Pair again. |
| `rate` | – | Too many attempts in a short time. | Wait a minute, then reload the page on the phone. |
| `busy` | – | The PC accepts no further connection (at most 16 at once). | Close the page on other devices, wait a moment and reload. |

Still stuck: **Settings → Report a problem** ([how it works](troubleshooting.md#reporting-a-problem)).

## Limits

Honest list of what this feature cannot do (also in [BUGS.md](../BUGS.md)):

- So far a pre-release build was tried on one iPhone only, and the Android way (cable and Wi-Fi) and the EmberDeck app
  in an Android emulator. Not yet tried: a real Android device (also with the app), Samsung Internet, iPads, other
  routers (client isolation, mesh), VPNs or the [remote access](remote-access.md) with a real phone. In the emulator the Wi-Fi way was simulated through a proxy, so the real
  home network listener and the firewall were not part of that test. The rest is checked with automated tests and a test
  client. Reports from real phones and tablets are welcome.
- **Not working?** cannot see everything: a guest Wi-Fi or isolation in the router, the rules of another security
  program's firewall and firewall rules set by a company (group policy) are not detected; the help marks them **Please
  check**. Whether the PC is on several networks is an estimate from the first three parts of the addresses. If the
  phone does not reach the PC at all, the phone shows only the browser's own page.
- The page starts from about Chrome 98 or Samsung Internet 18 on; below that it says the browser is too old. Its colours
  are only right from Chromium 119 on (about Samsung Internet 25), and the supported minimum stays Chrome 122.
- The Wi-Fi connection is **unencrypted** (HTTP). HTTPS is not available. New devices may do everything by default;
  with rights that act on the PC, someone who can read **and** change your Wi-Fi traffic can trigger shortcuts,
  scripts, PC actions, PC controls, Discord actions and AI approvals with that device's key. Over the USB cable this
  does not apply; the EmberDeck app uses the Wi-Fi like a browser when the cable is out.
- In a browser: no automatic keep-awake over Wi-Fi (no wake lock), no service worker and no real Android installation
  of the page, no clipboard use. The EmberDeck app keeps the screen on.
- **The EmberDeck app** is installed and updated only over the USB cable (never over the Wi-Fi), knows one PC at a
  time, does not start by itself when the phone is switched on, and needs Android 10 and Android System WebView 122.
  Its back button was checked with automated tests, not yet in the emulator or on a real phone.
- **Direct controls** were checked with automated tests (their shared gesture part also with simulated touch in the
  Safari engine, WebKit, and in Edge on the PC), not yet with a finger on a real iPhone, iPad or Android device. The
  card sizes at which a widget switches between its buttons and the direct controls are first values; not all of them
  are measured on the phone fit bench yet.
- Ticking off a checklist and editing a note work only on the PC: a device never changes the profile, so lists and
  notes are read-only there (**Ticking off only works on the PC.**, **Abhaken geht nur am PC.**). The history in the
  hardware and network sheets covers only the time the card has been on screen.
- No full-screen function on the iPhone; the screen orientation cannot be locked on iOS (set the system rotation lock
  instead).
- An iPhone can only be connected over Wi-Fi, not by cable.
- A device with **Start programs and shortcuts** starts scripts, key combinations and action chains without the PC's
  question (marked and imported tiles ask on the device). Network folders never start from a device. A built widget's
  labels, values and data sources (never its targets) also reach a device without that right, which shows the widget
  only as a placeholder.
- Moving windows between monitors, the questions of AI agents, file changes and other tools of AI requests, and "allow
  for this session" stay on the PC; Discord joins only voice channels saved as favourites on the PC.
- **Do not disturb** from a phone needs EmberDeck's interface on the PC to be running, and a kitchen timer started
  from a phone decides **Do not disturb** by the last saved profile. A running kitchen timer survives a restart of
  EmberDeck only once the panel's interface has loaded again; a timer started on a phone keeps running and ringing as
  long as EmberDeck runs.
- Home Assistant from the phone: lights, switches, input switches, fans, covers and media players only; scripts and
  scenes only with your release; thermostats are shown only; no locks, alarms or cameras.
- Videos and web wallpapers are not shown on phones.
- A Windows Firewall rule that blocks the port does not change the state in the settings (only **Not working?** finds
  it), and a network card shared through a Hyper-V external switch gives EmberDeck no usable address.
- A paired device is always drawn in a neutral frame in the device centre's preview (EmberDeck does not know its
  platform); only the setup uses the kind chosen under **Which device?**.
- Needs iOS or iPadOS 17 (18.4 recommended) or Chrome 122 on Android 10.
- `adb` is not shipped (EmberDeck finds yours or loads Google's on your click); wireless debugging is not supported.
  USB was tried in an Android emulator, not yet with a real Android phone.
- Up to 16 connections at once and up to 8 device layouts. In a browser a phone can be paired with several PCs (stored
  separately per address); the EmberDeck app knows one PC.
- The pairing dialog on the PC scrolls on small or highly scaled screens (its buttons stay visible).

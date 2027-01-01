# Phone and tablet display

German version: [phone-and-tablet.de.md](phone-and-tablet.de.md).

EmberDeck can show its dashboard on an iPhone, an iPad or an Android phone or tablet, instead of or next to a second
monitor. This is **optional and off by default**. EmberDeck still runs on your Windows PC; the phone displays the
dashboard over your home network or a USB cable and, with the rights you leave on, operates it like the panel.
Everything is set up on the PC. Android uses the **EmberDeck app**, which EmberDeck installs once over the USB cable and
which then runs over your Wi-Fi; iPhone and iPad use the page as a Home Screen app. Away from home, the paired devices
can use the optional [remote access over a private VPN](remote-access.md) (Tailscale, **Settings → Phone & tablet → On
the road**), with the same pairing.

> [!IMPORTANT]
> The connection over Wi-Fi is **not encrypted** (plain HTTP on your home network). It is meant for a network you trust.
> New devices may do **everything** by default (you can allow less), and with rights that act on the PC someone who can
> read **and** change your Wi-Fi traffic could trigger them. Read [Rights and privacy](#rights-and-privacy) and
> [Limits](#limits) before you use it. So far a pre-release build was tried on one iPhone, and the Android way (the
> EmberDeck app) in an Android emulator; a real Android device has not been tried yet, and everything else is checked
> with automated tests only.

<p align="center"><img src="media/phone-portrait.webp" width="34%" alt="The EmberDeck dashboard on a phone in portrait, drawn in a generic phone frame: clock, weather, the volume tile filled up to its level, the audio device, system values, mute mic and shortcut tiles, from invented demo data"></p>

- [How it works](#how-it-works)
- [Requirements](#requirements)
- [Setup](#setup)
- [Pairing a device](#pairing-a-device)
- [Arranging and setting up a device](#arranging-and-setting-up-a-device)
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
You pair the phone once (Android in the EmberDeck app, iPhone and iPad on the page), and from then on it shows your
dashboard and reconnects by itself.

- The pairing record, rights, data areas and layouts per device are stored **on the PC**; the phone only keeps its own
  device key (in the storage of that page in its browser, or in the EmberDeck app's own storage).
- The phone shows a read-only copy of the data that the PC already reads. EmberDeck does not read your contacts, photos
  or files from the phone.
- The hardware card shows the PC's processor, graphics card and memory by model, with the RAM and, where there is room, the
  video memory (VRAM) in use. A tap on one of them
  opens the [hardware details](user-guide.md#hardware-details-and-speed-test) in a sheet: the last hour as the PC keeps
  it, the top programs (only with the data area **Windows**, otherwise the sheet says where to allow it) and, in the
  network view, the speed test. The speed test always measures the PC's line, as the sheet says (**This measures the
  PC's line, not this device's.**, **Gemessen wird die Leitung des PCs, nicht die dieses Geräts.**); starting or
  cancelling it needs **Control** (**Bedienen**). Drive names, the Wi-Fi name and the names of battery devices stay on
  the PC; the batteries card names them by their kind, such as **Mouse** (**Maus**) or **Headset**.
- **Every widget fits its card.** On a phone or tablet nothing is cut off and nothing scrolls inside a card. A card
  shows as many whole entries, or tiles of equal size, as it has room for; a larger one shows more of them, or shows
  them larger, and **+N** leads to the rest. A flat card leaves out its title row, and what still does not fit becomes a
  little more compact. The Discord card in a call shows one head line and as many people as fit, with **+N** for the
  rest; a placeholder shows as much as fits, and a tap shows its whole text. Each widget has a smallest size on a phone
  or tablet, the same in portrait and in landscape. A page of the PC stays one page on the device as long as its cards
  fit at these sizes; the rest moves to a further page, so a phone may have more pages than the PC.
- **On a phone the content is the control.** You tap your own avatar, the cover or the lamp itself instead of a row of
  buttons, and **+N** opens what does not fit in a sheet. Tablets show the buttons as on the PC. See
  [Direct controls](#direct-controls).
- If the PC is off or asleep, the phone says so calmly (for example **PC is asleep or off · last connected 22:14**)
  and keeps trying; when the PC is back it continues without you doing anything. **Try again** (**Erneut versuchen**)
  tries at once. The icon on an iPhone or iPad is meant to open EmberDeck even while the PC is off: once you have
  opened EmberDeck from the Home Screen at home, iOS may keep its page. (It may also clear it at any time; then its own
  error page shows until the PC is back.)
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
| **Android** | Android 10 or later and Android System WebView **122** or later, for the [EmberDeck app](#the-emberdeck-app-android). For the first installation: a USB data cable and USB debugging on the phone. |
| **Same network** | Phone and PC on the same home network (same subnet). A guest network, a VPN or mobile data does not work here (see [Troubleshooting](#troubleshooting)). On the road, use the optional [remote access over a private VPN](remote-access.md). |
| **Firewall** | One Windows Firewall rule, **EmberDeck Remote Display**, for EmberDeck's TCP port (usually `47823`), private network and local subnet only, for EmberDeck's program only. The installer creates it when you install for all users and choose a phone or tablet; otherwise **Allow** (**Freigeben**) in EmberDeck creates it after one Windows prompt. |
| **USB (Android)** | A data cable and USB debugging on the phone, once for the installation of the EmberDeck app and later for its updates; in between the app runs over Wi-Fi, or on the cable if you like. Google's Platform-Tools (`adb`) are found on the PC or loaded from Google on your click. See [Android over USB](#android-over-usb). |

No account, no cloud service and no app from a store is needed on the phone. The EmberDeck app for Android comes with
EmberDeck and is installed over the USB cable.

## Setup

### In the installer

A new installation shows the page **How do you want to use EmberDeck?** (**Wie möchtest du EmberDeck nutzen?**) with
three cards:

- **Second screen** (**Zweiter Bildschirm**): EmberDeck runs on a second or small screen connected to this PC.
- **Phone & tablet** (**Handy & Tablet**): a phone or tablet on your home network shows the dashboard.
- **Both** (**Beides**): a screen on the PC and a phone or tablet as well.

Below the cards, **What happens after the installation** (**So geht es nach der Installation weiter**) names the next
step for your choice. It is preselected as **Second screen** if Windows reports more than one monitor, otherwise as
**Phone & tablet**. You can change it any time under **Settings → Display & devices** (**Einstellungen → Anzeige &
Geräte**). With **For all users** and a phone or tablet choice, the installer also creates the firewall rule (it has
administrator rights anyway). With **Just for me**, EmberDeck asks later through a Windows prompt, once. Updates do not
ask again. The silent installer takes `/REMOTE=1` for the same effect.

With **Phone & tablet** or **Both**, the next page asks **What may a phone or tablet do?** (**Was darf ein Handy oder
Tablet?**), with the same three answers as the app:

- **Allow everything** (**Alles erlauben**) is already chosen.
- **View only** (**Nur ansehen**) shows your dashboard with all its data and changes nothing.
- **Let me choose** (**Selbst wählen**) opens a switch for each of the [rights](#rights-and-privacy) and one for **All
  data areas** (**Alle Datenbereiche**). Without **Control** (**Bedienen**) a device can only look.

Below the first two the page says what they cover. Your answer becomes the default for every device you pair, over Wi-Fi
or the USB cable. Later you change it under **Settings → Phone & tablet → Default rights for new devices**, which the
page names, and for a single device under **Phone & tablet → device → Settings → Rights**. The page also says
**Unencrypted over Wi-Fi – only on your own home network. Safest over the USB cable with the EmberDeck app.** (**Im WLAN
unverschlüsselt – nur im eigenen Heimnetz. Am sichersten per USB-Kabel mit der EmberDeck-App.**). A silent installation
takes `/DEVICERIGHTS=control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data` with the rights you want
(`view` for none of them); EmberDeck takes the value over on its first start. The value is kept for the Windows account
that runs the installer: a silent installation started by an administrator who is not the user leaves it with the
administrator's account, so the user's EmberDeck starts with everything allowed. Only a new installation asks or uses
it; an update keeps the rights as they are. A reinstall over kept EmberDeck data takes the choice as the default for new
devices; devices that are already paired keep their rights.

### First start

The first-run setup takes over the choice. Its first step after the welcome is the same question, also with only one
monitor, so you can change it there:

<p align="center"><img src="media/setup-usage.webp" width="80%" alt="Setup step How do you want to use EmberDeck with the three cards Second screen, Phone and tablet (marked) and Both"></p>

For **Phone & tablet** the setup then has these steps:

1. **Which device?** (**Welches Gerät?**): **iPhone**, **iPad**, **Android phone** (**Android-Handy**) or **Android
   tablet** (**Android-Tablet**). iPhone and iPad connect with a QR code, over the Wi-Fi only: Apple does not let web
   pages like this one use the USB cable. Android gets the EmberDeck app once over the USB cable and is wireless
   afterwards. Not sure yet? Go on without a choice, and EmberDeck asks again when you pair.
2. **What may the device do?** (**Was darf das Gerät?**): **Allow everything**, **View only** or **Let me choose**, as
   on the installer's page and prefilled from there (otherwise everything is allowed). It applies to every device you
   pair from now on; devices you already paired keep their rights. The step names **Settings → Phone & tablet → Default
   rights for new devices** for later changes.
3. **Android: the app over the cable.** These are the steps of [Pair a device](#on-an-android-phone-or-tablet), one at a
   time. The setup goes on with the device you pair here. If an Android device with the app is paired already, the page
   says **Already paired** (**Schon gekoppelt**), and you go on or pair another one. No cable at hand? **Set up the app
   later** (**App später einrichten**) goes on, and later you do it under **Phone & tablet → Pair a device** (**Handy &
   Tablet → Gerät koppeln**).
4. **Android: Then without the cable** (**Danach ohne Kabel**), **iPhone and iPad: Check the network** (**Netzwerk
   prüfen**): the step says **Your PC is ready** (**Dein PC ist bereit**), or what is missing, with the button that
   helps. The network is **Public** (**Öffentlich**): **Set to Private in Windows** (**In Windows auf Privat stellen**).
   The firewall rule is missing: **Allow** (**Freigeben**). Or no Wi-Fi or LAN was found. **Continue anyway**
   (**Trotzdem weiter**) goes on without it. For Android the step also says when you can unplug the cable. If the home
   network does not work, **I only use the cable** (**Ich nutze nur das Kabel**) goes on without it.
5. **iPhone and iPad: pairing.** These, too, are the steps of [Pair a device](#on-an-iphone-or-ipad), one at a time:
   scan the code, add EmberDeck to the Home Screen, open it there and photograph the QR code. **Pair later** (**Später
   koppeln**) skips it. **Pair another device** (**Weiteres Gerät koppeln**) pairs the next one right after the first.
6. **This is how it looks** (**So sieht es aus**): choose what the device shows: **Same as the PC** (**Wie am PC**; for
   **Phone & tablet** alone it is **Default pages**, **Standardseiten**) or a template. Beside it you see the device
   with its real page, in the typical size of its kind until it reports its own; **Portrait** (**Hochformat**) and
   **Landscape** (**Querformat**) turn it. With **Both**, your PC gets the pages of the template too. The setup applies
   the choice at its end; **Cancel** (**Abbrechen**) leaves the device as it was.
7. **Keep awake** (**Wach halten**; **Quick setup** leaves it out for **Phone & tablet** alone): the one setting that
   keeps the screen on, and **More tips** (**Mehr Tipps**), see [Keeping the screen awake](#keeping-the-screen-awake).
   EmberDeck goes by what the device reported, else by the kind you chose, never by its name; without either it shows
   both.
8. **All set** (**Alles bereit**): a summary, with **Device type** (**Gerätetyp**) and the way it connects; tap an
   answer to change it. EmberDeck now runs in the notification area; the switch **Start with Windows (hidden in the
   notification area)** (**Mit Windows starten (unsichtbar im Infobereich)**) starts it with Windows, without a window.

While the app, network or pairing step does not get on (no device paired yet, the PC cannot be reached), the step
offers **Not working?** (**Es klappt nicht?**), see [Not working?](#not-working). A setup of an earlier version that was
left at the step **How to connect?** continues at the step that fits now.

With **Set up myself** the interests, the design and the connections follow as usual (the device's layout takes the
place of the dashboard template). With **Both**, the screen step comes first, then steps 1 to 7. **Set up later**
(**Später einrichten**) still applies the choice from the installer and switches the server on; you pair a device
later under **Settings → Phone & tablet**.

Then the window **Phone & tablet** goes on with the device you just paired: with **Phone & tablet** alone at once, as it
is the PC window then, with **Both** the first time you open it. There you [arrange and set up the
device](#arranging-and-setting-up-a-device). EmberDeck also offers a short tour that explains this window; with **Both**
that part follows the panel's tour. **Settings → Help & info** lists it as the chapter **Phone & tablet** (**Handy &
Tablet**).

### After an update

If you already use EmberDeck on a second screen, nothing changes by itself: the usage stays and the server stays off.
After the update, a small card top right says **New: EmberDeck on a phone or tablet** (**Neu: EmberDeck auf Handy
oder Tablet**) until you answer it, after the release notes and never during the tour, the setup, the layout editor,
Standby or OLED protection. **Set up** (**Einrichten**) runs only the phone and tablet steps above, with **Both**
preselected if EmberDeck runs full screen on a panel, otherwise **Phone & tablet**. Your profile is saved first, and
**Cancel** (**Abbrechen**) restores everything. Your PC dashboard stays as it is: a template picked in the preview step
becomes a layout of its own for the device paired in this run, and replaces that device's layout (without a paired
device, EmberDeck offers it when a device pairs). At the end the window **Phone & tablet** opens with the device you
paired. **Later** (**Später**) shows the card once more after 7 days, and **Later** on that card ends it;
**Not interested** (**Kein Interesse**) hides it for good. **Settings → Phone & tablet** is always there.

### Rights after updating from a version before 0.36

Version 0.36 adds the right **Send files to the PC** (**Dateien an den PC senden**). On its first start a device you paired
before gets it only if it was allowed everything, every right and every data area. The same goes for the default for new
devices. If you restricted anything, all of it stays exactly as it is, and you switch the new right on yourself under
**Phone & tablet → device → Settings → Rights** (**Handy & Tablet → Gerät → Einstellungen → Rechte**). This happens once:
what you switch off afterwards stays off.

### Rights after updating from a version before 0.31

Since version 0.31 phones and tablets may do everything by default, **also the ones paired before**. On the first start
after such an update EmberDeck gives every paired device every right and every data area, once, and makes that the
default for new devices. A Windows notification and a card in the device's settings say so: **Phones and tablets may now
do everything** (**Handys und Tablets dürfen jetzt alles**), with **Go to rights** (**Zu den Rechten**). Restrict a
device under **Phone & tablet → device → Settings → Rights** (**Handy & Tablet → Gerät → Einstellungen → Rechte**), and
the default for new devices under **Settings → Phone & tablet → Default rights for new devices** (**Standardrechte für
neue Geräte**). This happens only once: whatever you restrict afterwards stays, also after restarts and further updates.
If EmberDeck could not finish it at the start (for example because the device list could not be read), changing rights,
pairing and changing the defaults say **The devices' rights are being updated right now. Please try again in a moment.**
until it is done; removing a device always works.

## Pairing a device

Pairing connects one phone or tablet to this PC. You do it once per device.

<p align="center"><img src="media/remote-settings-pair.webp" width="80%" alt="Pairing dialog on the PC for an iPhone, step 1 of 4, Scan the code: a QR code and the address 192.0.2.10 port 47823 to type into Safari instead (demo values)"></p>

On the PC choose **Pair a device** (**Gerät koppeln**) under **Settings → Phone & tablet**, **Pair a device…** in the
menu of EmberDeck's icon next to the clock, or **+** in the window **Phone & tablet**.

The dialog first asks **Which device do you want to use?** (**Welches Gerät möchtest du nutzen?**): **iPhone**,
**iPad**, **Android phone** (**Android-Handy**) or **Android tablet** (**Android-Tablet**). An Android device that is
already on the cable is at the top: **Continue with it** (**Gleich damit weitermachen**). Then you see one step at a
time, and the dialog goes on by itself wherever it can. **Back** (**Zurück**) and **Not working?** (**Es klappt
nicht?**) are always at the bottom. If **Phone & tablet** is off, for example because EmberDeck only shows on your
second screen, the dialog offers **Switch on** (**Einschalten**). Your dashboard on the PC stays as it is.

### On an iPhone or iPad

No cable is needed; the PC and the device have to be on the same Wi-Fi.

1. **Scan the code** (**Code scannen**): point the camera at the QR code and tap the link, or type the address beside it
   into Safari.
2. **Add to Home Screen** (**Zum Home-Bildschirm**): the page on the device (**First to the Home Screen**, **Erst zum
   Home-Bildschirm**) names the buttons of its browser. In Safari on iOS 26 and later: tap **…**, then **Share**, then
   **View More** (or scroll down) and **Add to Home Screen**, leave **Open as Web App** on and tap **Add**. On iOS 17 and 18, **Share** is in the bar
   at the bottom; on an iPad it is at the top. Then open EmberDeck from the Home Screen. Do not pair in Safari itself:
   the Home Screen app does not share the browser's data, so a pairing made there is not kept.
3. **Photograph the QR code** (**QR-Code fotografieren**): the PC shows the same QR code once more, now with a frame around
   it. In EmberDeck on the device tap **Photograph the QR code** and take a picture of the framed square (or choose one you
   took); a small picture above the button shows what belongs on it. The picture is read on the device and never leaves it. The
   written **short code** beside it cannot be read from a photo: type that one.

<p align="center"><img src="media/phone-pair-photo.webp" width="30%" alt="EmberDeck on an iPhone, opened from the Home Screen for the first time, in a generic phone frame: Pair with the PC with a small picture of what belongs on the photo and the button Photograph the QR code, below it the field for the short code and the name of the device"></p>

Both codes are valid for **10 minutes** and work once; **Show a new code** (**Neuen Code zeigen**) makes new ones. While
the dialog is open, it turns to the page that fits as the device gets there.

If EmberDeck opens in the browser instead of as an app, the icon was added without **Open as Web App**: delete it and add
it once more.

### On an Android phone or tablet

Android gets the EmberDeck app once over the USB cable; after that it works over Wi-Fi. Only app updates need the cable
again.

1. **Turn on USB debugging** (**USB-Debugging einschalten**): choose the brand, and the dialog shows where to tap on the
   device.
2. **Get your PC ready** (**PC vorbereiten**): this step only appears if the PC still needs something, usually a small
   tool from Google. **Download** (**Jetzt laden**) gets it, see [Android over USB](#android-over-usb).
3. **Plug in the cable** (**Kabel anstecken**): the device asks about USB debugging; tap **Allow** there. If several
   phones are plugged in, the dialog asks which one you mean before it installs anything.
4. **Install app** (**App installieren**): this happens by itself. Then **Open and pair** (**Öffnen und koppeln**)
   starts the app and pairs it, see [The EmberDeck app](#the-emberdeck-app-android).

There is no QR code for Android, and a browser there pairs no new device: it shows the way to the app (**EmberDeck app
for Android**, **EmberDeck-App für Android**). A device you paired in an Android browser before keeps working as it is,
with a note about the app that you close once. A small Linux computer with a touch screen can look like an Android
tablet: there the page also offers **Not an Android device? Pair with a code** (**Kein Android-Gerät? Mit Code
koppeln**).

### Compare the numbers

The device shows its name (you can change it) and a **comparison code**. The PC opens a Windows dialog **Pair this
device?** (**Gerät koppeln?**) with the device's name, its kind, how it pairs (for example **EmberDeck app (USB
cable)**, **EmberDeck-App (USB-Kabel)**) and the same code.

1. Compare the codes. If they differ, choose **Cancel** (**Abbrechen**), which is the default button.
2. Under **What may this device do?** (**Was darf dieses Gerät?**) the dialog lists every right and **All data areas**,
   ticked from the default rights. Untick what this device should not do, see [Rights and
   privacy](#rights-and-privacy).
3. Choose the layout: **Same as the PC** (**Wie am PC**; with phones and tablets only, **Default pages**,
   **Standardseiten**) or an existing one, which is then shared, see [the PC's pages or its
   own](#the-pcs-pages-or-its-own).
4. Choose **Allow** (**Erlauben**). Only then the device is saved.

The dialog has the colours of your theme and fits the screen it opens on. On a small one its content scrolls with a
finger, the wheel or the keyboard; the two buttons always stay in sight.

If you choose **Cancel**, or nobody answers, nothing is saved: the pairing dialog in EmberDeck says **Not paired**
(**Nicht gekoppelt**) right away and offers another try.

### Paired

The device shows the dashboard, and the dialog says **Connected** (**Verbunden**). You can change the device's name
there. If another device has pages of its own, **What should it start with?** (**Womit soll es anfangen?**) offers a
copy of them. **Start designing** (**Jetzt gestalten**) opens the new device in the window **Phone & tablet**, see
[Arranging and setting up a device](#arranging-and-setting-up-a-device).

After several wrong attempts the pairing window closes, and after repeated failed windows pairing is locked for a
while.

## Arranging and setting up a device

You arrange and set up phones and tablets **on the PC**, in the window **Phone & tablet** (**Handy & Tablet**). With the
mode **Phone & tablet** alone, EmberDeck's window on the PC is this window. With **Both** it opens over your dashboard:
from **Settings → Phone & tablet** or with **Phone & tablet…** (**Handy & Tablet…**) in the menu of EmberDeck's icon
next to the clock.

<p align="center"><img src="media/device-center.webp" width="88%" alt="The window Phone and tablet on the PC, half Design: the paired demo devices at the top, the widgets to add at the left, the phone with its real page in the middle, its pages at the right and, below, the switch between portrait and landscape with the tools of the chosen card"></p>

Everything has its fixed place:

- **Top:** your devices with **+** to pair another one, the switch between **Design** (**Gestalten**) and **Settings**
  (**Einstellungen**), **Undo** (**Rückgängig**), **Redo** (**Wiederholen**) and the menu **⋯** (**More actions**,
  **Weitere Aktionen**).
- **Middle:** the device with its real page and real data. The picture only shows; it never sends anything to the PC.
- **Left:** in **Design** the widgets you can add, in **Settings** the settings of this device.
- **Right:** the pages.
- **Below:** the switch between **Portrait** (**Hochformat**) and **Landscape** (**Querformat**), and the tools of the
  card you chose.

There is no edit mode and no save button: every change counts at once, and in **Design** you can undo each step.
Looking, turning and paging change nothing. As long as no device is paired, the window shows a phone and a tablet **To
try things out** (**Zum Ausprobieren**); what you do there is not kept. Buttons of your own widgets that do more than the
ready-made actions need a paired device.

### Cards and pages

You do all of this in **Design** (**Gestalten**). Your PC dashboard never changes with it.

- **Add a widget:** drag it from the left onto the device. It goes exactly there, and the other cards make room. Or tap
  it: it takes the first free place; if this page has none, it goes to another or a new page, and a message says so.
- **Choose its size first:** **Small**, **Medium** or **Large** (**Klein**, **Mittel**, **Groß**) above the widgets
  shows them all the way they will look.
- **Find a widget:** they are sorted into **Time & info** (**Zeit & Info**), **Media** (**Medien**), **System**,
  **Control** (**Steuern**) and **More** (**Mehr**), and there is a search. With **Both**, **My PC** (**Mein PC**) has
  the widgets of your PC dashboard, set up as they are there. A tick marks what the device already shows. A **Shortcuts** card
  or a **Custom widget** from the other groups starts empty and opens its editor.
- **Move a card:** drag it, and the others make way. On a touch screen, hold it for a moment first. Letting go beside
  the device or pressing Escape changes nothing.
- **Move a card to another page:** drag it onto that page at the right, or tap the card and choose **More → To another
  page** (**Mehr → Auf andere Seite**).
- **Change its size:** tap the card and choose **Small**, **Medium** or **Large** below, or drag one of its edges or
  corners. The cards beside it make room and get smaller if they have to. No card gets smaller than its content needs,
  and that smallest size is the same in portrait and in landscape.
- **Change its settings:** double-click the card, or tap it and choose **Configure** (**Einstellen**). The settings open at
  the left, in place of the widgets, and the device shows every change at once. A checklist also has **Edit tasks**
  (**Aufgaben bearbeiten**) there, a notes card **Edit notes** (**Notizen bearbeiten**): the card opens as the PC shows
  it, to rename, sort and delete. The Capture card has its screens and lengths there, Steam friends **Choose favourites**
  (**Favoriten wählen**). A line below names what only cards on the PC have.
- **Copy or remove a card:** tap it and choose **More → Duplicate** (**Mehr → Duplizieren**) or **Remove**
  (**Entfernen**). Dragging a card back to the widgets at the left removes it as well.
- **Pages:** **Add page** (**Neue Seite**) at the right adds one, up to 12 per device. Drag a page to sort it. The three
  dots on the page you see open its menu: **Rename** (**Umbenennen**), **Move up** (**Nach oben**), **Move down**
  (**Nach unten**), **Close gaps** (**Lücken schließen**) and **Delete page** (**Seite löschen**).
- **Undo:** **Undo** and **Redo** at the top, or Ctrl+Z and Ctrl+Y, as long as you stay in **Design** with this device.
  **Discard changes** (**Änderungen verwerfen**) in the menu **⋯** brings everything back to how it was when you opened
  it.
- **With the keyboard:** Tab goes to a card. The arrow keys move it, Shift with the arrow keys changes its size, Page Up
  and Page Down take it to another page, Enter opens its settings and Delete removes it.

**Settings → Customise phone layout** (**Handy-Layout anpassen**) also leads here. With **Both** it is **Customise
layout …** (**Layout anpassen …**) and asks **What do you want to customise?** (**Was möchtest du anpassen?**): the PC
screen or a device. Only one of the two can be arranged at a time.

### Portrait and landscape

Every page has the same cards in portrait and in landscape. **You arrange one of the two, and EmberDeck arranges the
other one by itself.** The switch below the device turns it and says for each side who arranges it: **Arranged by you**
(**Von dir**) or **Arranges itself** (**Von selbst**).

When you move or resize a card on the side that arranged itself, that side is yours from then on. A message says so,
with **Undo**. The arrow beside the switch (**Who arranges the cards?**, **Wer ordnet die Karten an?**) has **Arranges
itself** (**Ordnet sich von selbst**), which gives the side back to EmberDeck. Pages you arranged before version 0.35
stay as they are on both sides until you choose that. For all pages at once there is **Let landscape arrange itself**
(**Querformat von selbst ordnen**) under **Settings → Layout**, on a tablet **Let portrait arrange itself**
(**Hochformat von selbst ordnen**).

One exception, once: where the cards of such a page were tiny and side by side in landscape, the update to 0.35 arranged
the landscape side anew. Portrait stayed the same. A note names the page, with **Undo** and **Keep it** (**So lassen**).

A page you arranged in portrait before 0.35 can be so full that the phone has to leave a card out. The window then names
the card and the page, for example **In portrait, “Weather” does not fit on “Page 2”.** (**Im Hochformat passt „Wetter“
nicht auf „Seite 2“.**), with **Make room** (**Platz machen**) and **Move to a new page** (**Auf eine neue Seite**).

### The PC's pages or its own

With **Both**, a new device shows the pages of your PC (**Same as the PC**, **Wie am PC**), and widgets you add on the
PC appear on it by themselves. Your first change in **Design** gives the device pages of its own (**Own arrangement**,
**Eigene Anordnung**), and a message with **Undo** says so. With **Phone & tablet** alone, a device starts with the
**Default pages** (**Standardseiten**) instead.

Checklists and notes on a device's own pages are the same ones as on the PC: what you add or tick off on a device, or
change or delete on the PC, counts wherever that list or note is shown, on your other devices too. Only a card that was
still empty when it was copied stays separate.

You choose between the two under **Settings → Layout** (**Einstellungen → Layout**). There you also:

- **go back to the PC's pages:** choose **Same as the PC**, or **Same as the PC again** (**Wieder wie am PC**) in the
  menu **⋯**. EmberDeck first saves the device's own pages in an automatic profile backup (**Settings → Pages &
  profiles**; the newest five are kept), and the message offers **Undo**.
- **hide a widget on this device only**, while it shows the PC's pages: switch it off in the list **Hidden**
  (**Ausgeblendet**).
- **take over what is new on the PC:** a device with pages of its own offers each widget you add on the PC once, under
  **New from the PC** (**Neu vom PC**), to **Add** (**Hinzufügen**) or **Ignore** (**Ignorieren**). In **Design** the
  same widgets come first under **My PC**.
- **copy another device's pages** with **Copy pages from** (**Seiten übernehmen von**).
- **set up two devices together** with **Same as another device** (**Gleich wie ein anderes Gerät**, under **Show
  more**, **Mehr anzeigen**). Look, standby and pages are then the same on both, and the window says how many devices a
  change applies to. **Only for this device** (**Nur für dieses Gerät**) beside that note gives a device its own copy
  again, and the message offers **Undo**.
- **clear up layouts no device uses** under **No longer used** (**Nicht mehr benutzt**). Up to 8 device layouts are
  possible.

### The settings of a device

**Settings** (**Einstellungen**) at the top has five groups. Each one says what it is set to, and the device beside them
shows every change:

| Group | What you set there |
| --- | --- |
| **Look** (**Aussehen**) | The **Style** (**Design**) of this device (**Same as the PC**, **Classic** or **Glass**), with **Glass** also the **Glass strength** (**Glasstärke**, the same for the PC and all devices), the **Text size** (**Textgröße**), and **Rotation** (**Beim Drehen**): **Automatic** (**Automatisch**), **Portrait** (**Hochformat**) or **Landscape** (**Querformat**). Under **Show more** (**Mehr anzeigen**): **Show first on this PC** (**Hier am PC zuerst zeigen**), how the cards are [controlled](#direct-controls), the **Audio island** (**Audio-Insel**) of a tablet, **Automatic views** (**Automatische Ansichten**), **Hardware in Gaming view** (**Hardware in der Gaming-Ansicht**) and the **Start page** (**Startseite**). |
| **Standby** | What the device shows **When nobody is using it** (**Wenn es gerade niemand benutzt**): the dashboard, a clock or black, and after how many minutes. Also the [clock's design and lines](#the-clock-screensaver), **Dim at night** (**Nacht abdunkeln**, 22:00 to 7:00, off unless you switch it on) and **Pixel shift** (**Pixelverschiebung**). |
| **Rights** (**Rechte**) | **Allow everything** (**Alles erlauben**), **View only** (**Nur ansehen**) or **Let me choose** (**Selbst wählen**), see [Rights and privacy](#rights-and-privacy). |
| **Layout** | The PC's pages or its own, see above. |
| **Device** (**Gerät**) | Its name, what kind of device EmberDeck detected, how it is connected and when it was last seen, **Show name on the device** (**Name am Gerät zeigen**, for 5 seconds, to tell which one it is), the ID under which the PC's local log lists it, **Reset settings** (**Einstellungen zurücksetzen**; name and rights stay) and **Remove device** (**Gerät entfernen**). |

- **Rotation set to Portrait or Landscape:** held the other way, the device shows a calm full-screen note to turn it,
  for example **Rotate to landscape** (**Ins Querformat drehen**), with a hint about the rotation lock, instead of a
  squeezed layout. The note goes as soon as you turn the device. A web page cannot turn the screen by itself; the
  EmberDeck app for Android can. The PC's own orientation setting never applies to a phone or tablet.
- **The device's app needs the cable once:** when the EmberDeck app on a phone is older than the one this EmberDeck
  brings, **Device** says **App update: plug the phone in by USB** (**App-Update: Handy per USB anstecken**), and the
  phone says the same, see [Updating it](#updating-it). When the app does not know the PC's current Wi-Fi address yet,
  it says **For the Wi-Fi: plug the phone in by USB once** (**Für das WLAN: Handy einmal per USB anstecken**).
- **The picture of the device** follows your device: an iPhone, an iPad, an Android phone or an Android tablet, drawn
  without a brand, in its own size in portrait and in landscape, with its camera cut-out or its round button. If the
  page runs in a browser, the picture shows the browser's bars as calm strips. EmberDeck works this out from what the
  device says about its screen; it never learns the model. **Screen size of the preview** (**Bildschirmgröße der
  Vorschau**) in the menu **⋯** has other sizes to look at.

Device layouts and hidden widgets are part of the profile (without secrets), so a profile export may carry them; the
pairing keys never are.

<p align="center"><img src="media/tablet-landscape.webp" width="80%" alt="The EmberDeck dashboard on a tablet in landscape, drawn in a generic tablet frame, with invented demo data"></p>

## Direct controls

On a phone the content of a card is the control ("the thing itself is the button"): you tap your own avatar, the cover
or the lamp instead of a row of buttons, and what does not fit becomes **+N**. The PC's own screen (the panel) never
changes.

**When a card is controlled directly** is set per device on the PC, under **Phone & tablet → device → Settings → Look →
Show more → Controls** (**Handy & Tablet → Gerät → Einstellungen → Aussehen → Mehr anzeigen → Bedienung**):

| Choice | On a phone | On a tablet |
| --- | --- | --- |
| **Automatic** (**Automatisch**, default) | Direct controls; a very large card shows the buttons | The buttons as on the PC, as long as they fit the card |
| **Direct** (**Direkt**) | Direct controls | Direct controls |
| **Buttons** (**Knöpfe**) | The buttons, as long as they fit the card | The buttons, as long as they fit the card |

A card that is too small for its buttons is always controlled directly. "Very large" means at least one and a half times
the room the buttons need, in both directions. Cards that mostly show something, for example weather, calendar, games,
notes, network or batteries, look the same on phones and tablets with **Automatic**. The picture of the device beside
the setting shows a change at once.

- **+N and sheets.** What does not fit a card becomes **+N** (for a screen reader **Show 3 more**, **3 weitere
  anzeigen**). A tap opens a sheet with everything: the only part of a device's page that scrolls. It comes from the
  bottom on a phone and on a tablet held upright, and as a panel at the right on a tablet held across. The same taps
  work inside it; a value you drag there goes sideways, because the sheet itself scrolls up and down. It closes with
  **Close** (**Schließen**), a tap beside it, Escape or the back button (in a browser the browser's back, in the
  EmberDeck app the phone's back button, see [The EmberDeck app](#the-emberdeck-app-android)).
- **Every gesture has a button behind it.** Keyboards and screen readers reach the same action through a real button or
  slider with a name, for example **Previous track** and **Next track** (**Vorheriger Titel**, **Nächster Titel**)
  instead of the swipe; a value follows the arrow keys.
- **Same rights as the buttons.** A gesture sends the same command as the button it stands for and needs the same
  right. Without it, a tap says where on the PC to allow it and sends nothing. The picture of the device on the PC shows
  the direct controls but never sends anything. Over Wi-Fi these commands travel unencrypted like everything else
  (see the warning under [Rights and privacy](#rights-and-privacy)).
- **One-time hints.** The first time, a short hint in the card's head line or in a line of its own explains a gesture,
  for example **Tap: muted for you** (**Tippen: für dich stumm**). It never covers the content and
  goes away once you tap it or use the gesture, once per device.

What each widget does with direct controls:

| Widget | Direct controls |
| --- | --- |
| **Discord** (optional, right **Control Discord**) | The channel, the people in the call and three keys that never move: the large one is the PC's microphone, with your picture, and says whether the others hear you, then **Deafen** (**Ton aus**) and **Leave** (**Verlassen**). Everybody else is a round face, as large as the card lets it be, with a green ring while they speak. Tap a face to mute that person for you (Discord's local mute, the others still hear them), tap again to hear them. **+N** opens everyone. The notice after leaving offers **Rejoin** (**Wieder beitreten**), and for about a minute the call you left comes first among the favourites. Outside a call: your favourite voice channels to join, with who is in them. The name at the top opens the Discord menu, on every size and during a call; so do **All servers** (**Alle Server**) beside the favourites and the third key, **Join** (**Beitreten**). The menu shows the call, your favourites and all your servers (**Search servers**, **Server suchen**, from 13 on). A server leads to its voice channels: a tap joins or changes to one, and the star keeps a channel as a favourite or, also beside the favourite itself, takes it away (**No favourites yet. Open a server and tap the star next to a voice channel.**, **Noch keine Favoriten. Öffne einen Server und tippe beim Sprachkanal auf den Stern.**). **Favourites not loaded** (**Favoriten nicht geladen**) means the PC did not answer, a tap tries again. The view **Discord** has all of this on one page: on a phone behind the tabs **Call** (**Gespräch**) and **Channels** (**Kanäle**), with the volumes of the most important programs below the faces; on a tablet all at once, with the mixer, what plays, and the keys **Do not disturb** (**Nicht stören**) and **Last 30 s** or **Screenshot** (right **PC controls**). Without the right, the people stay visible without the keys and the menu, and a tap on one says where to allow it. |
| **Media** (right **Control**) | Tap the cover: play or pause. Swipe across the card: next or previous track. The cover is round, and the music moves around it, in the look you choose in the card's options on the PC (**Visualizer**). A card with room has a timeline: pull it to another place in the track. Tap the title or the **⋯** button (**Mehr**, "More"): a sheet with the player of the view **Media** (**Medien**): one button per player when several are open on the PC (for example a video in the browser and Spotify; **Automatic**, **Automatisch**, lets Windows choose again), the record with its ring, 5 seconds back and forward, shuffle and repeat where the player offers them, the sleep timer, the volume of the program that plays, the output device with its own volume and, with the optional Spotify connection, the heart, **Up next** (**Als Nächstes**) and the **Spotify library** (**Spotify-Bibliothek**). **Apps** opens your other music apps on the PC (right **Start programs and shortcuts**, **Programme und Shortcuts starten**; without it a tap says where to allow it). With **Buttons for 5 seconds back and forward** (**Tasten für 5 Sekunden zurück und vor**) in the card's options on the PC those two stand on the card as well, where it has room. The automatic view **Media** is this player on the whole screen, over the soft cover. |
| **Volume** (right **Control**) | The whole card is the [fader](user-guide.md#setting-a-volume), the same one as on the PC: drag on it for the volume (up and down, on a wide card sideways), tap it to mute, hold it for the mixer. The number shows in a bubble above your finger while you drag. Where there is room, the mixer has a button of its own. With **Buttons** (**Knöpfe**) the card has −, mute, + and the mixer as buttons instead of the tap. |
| **Audio mixer** (right **Control**) | Every channel is the same fader: drag on it for the volume, tap it to mute, hold it for all channels in a sheet. It shows the same as on the PC: the output, your game (with the data area **Games**, **Spiele**), what you hear and, always last, the microphone. As many as fit stand there whole, **+N** opens them all. With **Buttons** (**Knöpfe**) every channel has a mute button of its own. Which apps it shows is chosen on the PC, in the card's settings under **Phone & tablet** (**Handy & Tablet**). The view **Discord** has this mixer too; **Media** (**Medien**) has the output's volume below its buttons. |
| **Mute mic** (right **Control**), **Do not disturb** and **OLED protection** (right **PC controls**) | The whole card is the switch. |
| **Audio device** (right **Control**) | Every output is a tile, the active one has a check mark: tap another one and it becomes the Windows default. Where there is room, the microphones stand there too. The smallest card switches between two outputs with a tap; with more it opens the list. Hold the card, or tap **+N**, for all outputs and microphones. |
| **Home switches** (optional Home Assistant; right **Control** and the data area **Smart home**) | Each device is a tile: tap to switch it, drag up or down to dim a light, move a cover or set a fan's speed or a player's volume, hold for details. A script or scene starts with a tap (with **Home Assistant scripts and scenes**). **+N** opens all devices. Thermostats are shown read-only. |
| **Capture** (**Aufnahme**, right **PC controls**) | A tap takes the screenshot or saves the last seconds as a clip, at the PC, and the key says **Saved on the PC** (**Am PC gespeichert**). The file stays there and the PC's clipboard as it is: no picture, name or folder goes to the device. The key says whether seconds are being kept (**Keeping 30 s**, **Hebt 30 s auf**). Once somebody at the PC has allowed clips, the device can switch them on again with a tap on the key and off by holding it; it asks before each. Before that, the tap explains how to do it, and **Ask on the PC** (**Am PC fragen**) brings up the question there, one at a time and for two minutes; without a yes, that device can ask again ten minutes later. Choosing an area, looking at captures and every setting stay on the PC, and nothing works while Windows is locked. One capture per second, 120 screenshots and 30 clips an hour for each device, and 1 GB has to stay free on the drive. The keys **Last 30 s** and **Screenshot** of the [Gaming view](#the-gaming-view-on-a-device) do the same for the main screen, also on a device without this card; on a tablet one of them also stands on the **Discord** view. |
| **HDR** (right **PC controls**) | One switch per screen of the PC that supports HDR, called **Monitor 1**, **Monitor 2** as in Windows' settings. One such screen: the whole card is the switch. **+N** opens the screens that do not fit. |
| **PC controls** (right **PC controls**) | Tiles of equal size. Drag on brightness or volume to set it; tap brightness for every monitor, tap volume to mute it and hold it for the mixer; tap **Do not disturb** or OLED protection to switch it; tap the power plan for the next one, hold it (or use **All power plans**, **Alle Energiepläne**) for the list. The volume tile follows **Control**, and lock, sleep, restart and shut down need **PC actions** and still ask first. **+N** opens the tiles that do not fit. |
| **Power plan** (right **PC controls**) | Every plan is a button, the active one has a check mark. A card with room for one button goes to the next plan with a tap; hold it for all of them. |
| **Timer** and the music sleep timer | Tap the ring: start, pause or go on. Turn it before the start: the minutes (one turn is an hour, like a kitchen timer; the sleep timer goes in steps of 5 minutes). A card with room has buttons beside or below the ring: **Start** (**Starten**) and **Own time** (**Eigene Zeit**), while the timer runs **Pause** and **Reset** (**Zurücksetzen**; the sleep timer: **Stop**, **Beenden**), on larger cards also lengths to choose from and more minutes. On a small card the whole card is the button; hold it for all buttons in a sheet. **Own time** opens a sheet for a length down to the second (the sleep timer: hours and minutes) with your last five own times to start again with one tap. With **Repeat the alarm until I end it** (**Alarm wiederholen, bis ich ihn beende**) set on the PC, a kitchen timer that has run out repeats its tone until you tap the card (**End alarm**, **Alarm beenden**) or 30 minutes have passed (ending it needs **PC controls**; without it the tap silences only this device). The kitchen timer needs **PC controls**, the sleep timer **Control**. |
| **Notes** (adding: right **Control**) | Tap the note to read it in full in a sheet; further notes behind **+N**. The **+** on the card adds a note: a heading if you like, the text, then **Save** (**Speichern**). |
| **Checklist** (adding and ticking off: right **Control**) | The entries that fit, **+N** for all of them. Tap an entry to tick it off, tap it again to take the tick back. The **+** on the card opens a field for new tasks: **Add** (**Hinzufügen**) or Enter puts the task at the end of the list, and the field stays open for the next one. A card without a list gets one with its first task. Without the right, a tap on an entry says where on the PC to allow it. |
| **Hardware** | Tap a value: its detail view in a sheet (processor, graphics card, memory, drives, network or temperatures, with the last hour as the PC keeps it, the top programs and the speed test); the tabs at the top switch views. |
| **Drives**, **Batteries** | Each one with its value and a bar: tap a drive or battery for its details; **+N** opens all. |
| **Network** | Tap download, upload or ping: its history and the connection's details. |
| **Weather** | Tap the card: the weather now and what it feels like, the next 24 hours as one row to swipe sideways, with the chance of rain, sunrise and sunset, and a line for each day whose bar runs from its lowest to its highest temperature. |
| **News**, **Markets**, **GitHub** | Whole headlines, prices and repositories, **+N** for the rest. Tap one for its details: the whole headline and summary with **Open in browser** (**Im Browser öffnen**, opens the article in the device's browser), a price with its course and source, the repository's detail view. |
| **Games** | The library as pictures: tap a game to start it on the PC (with **Start programs and shortcuts**; without it a tap shows its details and where to allow it); **+N** opens all games. Tap the game being played for its details. |
| **Clock & date**, **AI Center**, **Usage limits** | The clock in the design chosen on the PC ([clock designs](user-guide.md#clock-designs); the day arc needs the data area **Weather**, without it the device shows the time only). The time is as large as the card allows; place, date and seconds join it as soon as there is room. Tap for details: the clock with seconds, date and calendar week (the world clock with its places); an agent's sessions and limits; both limit windows with their reset time and forecast. The view **Development** shows the agents you use large, the last hour below them (with **System** also the load of the processor, with a GitHub card on this device its builds) and, with **PC controls** (**PC-Steuerung**), the focus timer while there is no agent. With **AI approvals** an open request comes first on the agents card (see [Rights and privacy](#rights-and-privacy)). |
| **Picture frame** | The picture fills the whole card. Tap: the picture large. Swipe sideways: next or previous picture; cards with room also have arrows. |
| **Windows** (right **PC controls**, data area **Windows**) | Tap a window: it comes to the front on the PC. **+N** opens all windows. |
| **Calendar** | The next appointment comes first and largest: when, what and where. Further ones join it as long as they fit whole. Tap one for its details; **+N** opens all of them, day by day. |
| **Notifications**, **Steam friends** | Tap an entry: its full text or details (a friend's game or when they were last online). **+N** opens all. |

Lists and notes are kept on the PC. A device sends only the text or the tick; your PC writes it into the card and saves
it, and if that does not work, the device says so. Changing, renaming, sorting and deleting stay on the PC.

### The Gaming view on a device

A device shows the same [Gaming view](user-guide.md#the-gaming-view) as the PC, with the game's cover as the picture: the frame
rate with its 1% low and its line, graphics card, processor and RAM, the people of a Discord call and a row of large keys. The line below
the keys says in words what matters most, for example that the microphone is muted. A tap on a value or on the people
opens a sheet. The view and its sheets have an arrangement for both ways of holding the device, and a sheet stays open when you
turn it. A tablet also has **Do not disturb** and OLED protection (right **PC controls**) and **Library**
(**Bibliothek**) at the top. **Hardware in Gaming view** (**Hardware in der Gaming-Ansicht**) in the settings of the device
adds a bar or the last ten minutes to each load.

| Part | Needs |
| --- | --- |
| The game, covers and the frame rate | data area **Games** (**Spiele**) |
| Graphics card, processor, RAM and the line | data area **System**, the line of the frame rate also **Games** |
| The microphone | right **Control**; what Windows says about the microphone also the data area **Media** |
| **Last 30 s** and **Screenshot** (of the PC's main screen; the file stays on the PC) | right **PC controls**; no Capture card is needed on the device. Once you switch clips on with **Last 30 s**, ask for them or save one, the PC keeps 30 seconds for this key, also when nothing else there saves clips. That ends when the device loses the right or its automatic views, or is removed |
| The people of the call | data area **Discord voice channel** (**Discord-Sprachkanal**) |
| **Deafen** (**Ton aus**), **Leave** (**Verlassen**) and joining a channel | right **Control Discord** |
| **Keep playing** and the covers | right **Start programs and shortcuts** |
| A friend's picture on a cover | data area **Steam friends** (**Steam-Freunde**) |

What a device may not see is not there, and one line says where to allow it. A key without its right stays in its place with a
lock; a tap says where to allow it. How long you have played a game and the picture of a capture never go to a device.

## Rights and privacy

Every phone and tablet has its own rights and data areas. They are set **on the PC only**: in the pairing dialog, later
under **Phone & tablet → device → Settings → Rights** (**Handy & Tablet → Gerät → Einstellungen → Rechte**), and for new
devices under **Settings → Phone & tablet → Default rights for new devices** (**Standardrechte für neue Geräte**). A
device can never change its own rights or the default.

<p align="center"><img src="media/device-rights.webp" width="60%" alt="The group Rights in the settings of a demo phone, in its two parts beside each other: What may this device do with the answers Allow everything, View only and Let me choose and the switches of what it may do, the last one Send files to the PC; then the data areas it may show and Show this phone's notifications (demo values)"></p>

**What may this device do?** (**Was darf dieses Gerät?**) has three answers:

- **Allow everything** (**Alles erlauben**): the device controls the PC and shows all data.
- **View only** (**Nur ansehen**): the device shows your dashboard and changes nothing. You can still choose which data
  it shows.
- **Let me choose** (**Selbst wählen**): you decide each right and each data area yourself.

These are the rights, in the order in which every list of them shows them:

| Right | What it allows on the device |
| --- | --- |
| **Control** (**Bedienen**) | Music (play, pause, skip, choosing the player, Spotify), volume and mute, the audio device, the sleep timer, starting and cancelling the PC's speed test, adding and ticking off tasks and adding notes (with the data area **Notes**), and Home Assistant lights, switches, input switches, fans, covers and media players (also their brightness, speed or position). Without it the device can only look: **View only** (**Nur ansehen**). |
| **Home Assistant scripts and scenes** (**Home-Assistant-Skripte und Szenen**) | Scripts and scenes from the smart home tiles. |
| **Start programs and shortcuts** (**Programme und Shortcuts starten**) | Every kind of saved shortcut tile, the blocks of built widgets, games, starting or resuming a music app, Steam's window and a Steam friend's chat or profile, see [Starting programs from the phone](#starting-programs-from-the-phone). |
| **PC actions** (**PC-Aktionen**) | Lock, displays off, sleep, hibernate, sign out, restart and shut down, see below; and [installing an EmberDeck update](#installing-an-emberdeck-update-from-the-device) the PC has ready. |
| **PC controls** (**PC-Steuerung**) | The brightness of the PC's monitors, **Do not disturb**, the power plan, OLED protection, the kitchen timer and the focus timer of the Development view, bringing PC windows to the front, HDR and capture (with the Capture card and, also without it, the keys **Last 30 s** and **Screenshot** of the Gaming view and, on a tablet, of the Discord view). |
| **Control Discord** (**Discord bedienen**) | The PC's microphone and sound in Discord, muting a person in the call (for the PC only), looking through your servers and their voice channels, joining one of them or a favourite, leaving the call (and rejoining it within 60 seconds) and saving or removing favourites. |
| **AI approvals** (**KI-Freigaben**) | Allowing or declining requests of Claude Code and Codex. |
| **Send files to the PC** (**Dateien an den PC senden**) | Sending photos and other files to the PC, only into a folder of their own. |

Every right but **Control** needs **Control**: switching one on switches **Control** on, and switching **Control** off
is **View only**, which switches every other right off (the data areas stay as they are). **By default a new device may
do everything**: the installer and the setup start with everything allowed, and the pairing dialog ticks the default
rights, so there you untick what a device should not do. What an update does to devices you paired before: [Rights after
updating](#rights-after-updating-from-a-version-before-036).

**Show this phone's notifications** (**Mitteilungen dieses Handys zeigen**) stands apart, below these answers in the
settings of a device that uses the EmberDeck app. It is off for every device until you switch it on there, for this one
device. The installer, the setup and the pairing dialog do not ask for it, **Allow everything** does not include it, and no
update switches it on. It needs **Control**, and **View only** switches it off.

> [!WARNING]
> Over Wi-Fi the connection is unencrypted. With rights that act on the PC (starting programs and shortcuts, PC actions,
> PC controls, Discord, AI approvals, sending files), someone who can read **and** change your Wi-Fi traffic can change the page and
> trigger them with that device's key: shortcuts, scripts, PC actions and AI approvals. Over the USB cable nothing goes
> through the Wi-Fi, and the EmberDeck app checks the cable before it uses its key; without the cable the app uses the
> Wi-Fi like a browser. Use rights like these only on your own home network, and turn off what a device does not need.
> The device's rights show **Over Wi-Fi the connection is unencrypted. Only use it on your own home network.** (**Im
> WLAN ist die Verbindung unverschlüsselt. Nur im eigenen Heimnetz einschalten.**) while such a right is on, and **AI
> approvals** adds that the commands and paths of the requests travel unencrypted over Wi-Fi.

- **What the PC shows when a device does something.** Nothing pops up: the PC shows no Windows notification for the
  actions of a device; the answer belongs on the device that asked. Instead EmberDeck writes one line to its local log
  (`emberdeck.log`) with a shortened, random device id and the kind of action, never the device's name, a title or a
  path (see [Privacy](PRIVACY.md)). To prevent an action, take the right away or remove the device; both work at once.
  Starts, PC controls, Discord actions and **Allow** for an AI request never run while Windows is locked (**The PC is
  locked.**, **Der PC ist gesperrt.**).
- **PC actions** (**PC-Aktionen**): the device may use the **PC actions** widget like the panel: lock, displays off,
  sleep, hibernate, sign out, restart and shut down – over Wi-Fi too. Never more than Windows itself offers: while your
  Windows is locked, everything but **Sign out** (the lock screen has no sign-out); while your session is not at the
  screen (someone else signed in with fast user switching, a disconnected remote session) or its state cannot be read,
  only **Lock** and **Displays off**. Anything else says **The PC is locked.** Every action except **Displays off** asks
  first on the device, exactly as on the panel. Without the right, the widget and the lock, sleep, restart and shut-down
  tiles of the **PC controls** widget say where to turn it on.
- **PC controls** (**PC-Steuerung**): the device changes the brightness of each PC monitor (DDC/CI, the **Brightness**
  tile of the **PC controls** widget), **Do not disturb**, the power plan and OLED protection, runs the kitchen timer
  and brings PC windows to the front with the window switcher (window titles only with the data area **Windows**).
  Moving windows between monitors stays on the PC. Which monitor OLED protection covers, its emergency key and whether
  the kitchen timer switches on **Do not disturb** come from the widget's settings on the PC. The kitchen timer runs in
  EmberDeck itself: the panel and every device show the same timer, it rings on the PC, and a device showing it shows
  the alarm too (a tone only where the browser allows it, for example after touching the timer on an iPhone).
- **Control Discord** (**Discord bedienen**, optional Discord integration): the Discord card on the device switches the
  PC's microphone and sound, leaves the call and joins a voice channel: one of your favourites, or any voice channel of
  your servers you look up on the device. While you look, the PC sends the device the names and pictures of your servers
  and the names of the voice channels and stages of the server you open; text channels, their topics and messages never
  leave the PC. Joining one of these channels also takes the PC out of another call. A channel you looked up can be
  saved as a favourite or removed again: it is the same list as on the PC, with at most 12 channels (on the PC: the star
  beside a voice channel in **All servers**, **Alle Server**). The device can also join the call it just left again, once and
  within 60 seconds (**Rejoin**, **Wieder beitreten**); if that channel is neither a favourite nor one you looked up,
  not while the PC is in another call by then (**The PC is already in a call.**, **Der PC ist schon in einem
  Gespräch.**). It can also mute a person in the PC's call, for the PC only: Discord's
  local mute, which changes nothing for the others. This right can switch the PC's microphone on. Outside a call the card shows who is
  signed in on the PC, whether the microphone and the sound are on, and that the people in a call appear once you join a voice channel. How
  the card is operated on a phone: [Direct controls](#direct-controls).
- **AI approvals** (**KI-Freigaben**, optional Codex or Claude Code integration; needs **Control** and the data area
  **AI agents**): the agents card on the device shows the open requests of its agent with the same summary as the PC
  (what, the command, file or address, why, where) and offers **Decline** (**Ablehnen**) and **Allow** (**Erlauben**).
  **Allow** works only for commands, web pages and searches the device shows completely: a text that does not fit opens
  in a sheet first (**Show the whole text**, **Ganzen Text zeigen**). It counts only after a moment, asks a second time
  (**Really allow?**, **Wirklich erlauben?**) for a Claude session started outside EmberDeck and needs an unlocked PC.
  File changes and other tools are checked and allowed on the PC (**Check and allow on the PC.**, **Prüfen und erlauben
  am PC.**), and so are requests with settings the device does not show; the device can decline them. Questions, the
  change preview and "allow for this session" stay on the PC. If the PC answered first, the device's answer is refused
  (**This request is no longer open: it has already been answered or has expired.**). It is built to work the same in
  the EmberDeck app and in Safari on an iPhone or iPad (checked in the Safari engine before a release).
- **Home Assistant from a phone:** only lights, switches, input switches, fans, covers and media players. Scripts and
  scenes only with **Home Assistant scripts and scenes** for that device. Thermostats are shown but not operated; no
  locks, alarms or cameras.
- **Data areas** (**Datenbereiche**), per device, under **What it may show** (**Das darf es zeigen**): **System**,
  **Media**, **Weather**, **Games** (with **System** also the last hour of a game's frame rate), **Smart home**, **AI
  agents** (with the usage limits of Codex and Claude Code and the times they worked or waited in the last two hours, never
  which task), **Calendar**, **Notes**, **Photos**, **Notifications**, **Discord voice channel** (the people in the PC's
  call, the name and logo of its server, and who sits in another voice channel this device was given), **Steam
  friends** (**Steam-Freunde**) and **Windows** (**Fenster**, window titles for the window switcher and, together with **System**,
  the names of the top programs in the hardware details: program names tell what someone does on the PC, like window
  titles). By default a new device gets all of them (**All data areas**, **Alle Datenbereiche**, in the installer and
  the pairing dialog; in the setup and the settings each one has its own switch); without that choice it gets the first
  six, or the areas you set as the default. What is switched off never leaves the PC. Never empty or invented values.
- **Notifications** (**Meldungen**): the notifications widget on the device shows title, text and source of
  EmberDeck's notifications, newest first, read-only. Each also needs its source's own data area (**System** for
  batteries, drives and sensors, **Media**, **Smart home**, **AI agents**, **Discord voice channel**); Home Assistant
  notices only for what the device's dashboard shows, price alerts only with a markets widget. Notices from Windows and
  from EmberDeck itself stay on the PC, texts that contain a path, an address or a token stay on the PC, pictures are
  never sent, batteries are named by their kind, and agent and Discord notices show a fixed headline only.
- **Steam friends** (**Steam-Freunde**, optional, own Steam Web API key): who is online and what they play, with the
  favourites. With **Start programs and shortcuts** and the data area **Games** a friend's Steam chat or profile opens
  on the PC. Favourites and the Steam setup are changed on the PC only.
- **Never from a phone:** settings, the profile, credentials, updates (apart from
  [installing one the PC has ready](#installing-an-emberdeck-update-from-the-device)), files (apart from sending some with **Send files to the PC**), pairing
  and rights.
- **When something is refused, the phone says where to allow it.** A widget or button whose right or data area is off
  shows **Not shared with this device** (**Für dieses Gerät nicht freigegeben**) and the way to it on the PC: **Phone &
  tablet**, the device's name, **Settings**, **Rights** and the name of the right or data area. Every dashboard widget
  works on a device behind its right or data area, except the card **From your phone** (**Vom Handy**), which stays
  on the PC; a part that belongs to managing EmberDeck says **This part stays on the PC.** (**Dieser Teil bleibt am PC.**).
- Videos and web wallpapers are not shown on phones.
- The phone shows a small dot for the connection state: in the top corner, in an iPhone's Home Screen app at the menu button. How
  it is connected stands in its menu at the bottom left under **Connection** (**Verbindung**): **Unencrypted (home network)**
  (**Unverschlüsselt (Heimnetz)**), over the [remote access](remote-access.md) **Over VPN – encrypted by the VPN** (**Über VPN –
  verschlüsselt durch das VPN**), on the USB cable **Over the USB cable** (**Über das USB-Kabel**).
- **Audio island (tablets only):** while music plays on the PC, a tablet shows a small black capsule in the middle of
  the strip above the cards; tap it for the title and, with **Control**, play, pause and skip. There the strip keeps its row wherever
  the island can appear, also while nothing plays, so the cards never jump (never in the Media, Standby, Development and
  Discord views, nor on a Start page with the media widget). Each tablet has its own choice on the PC (**Phone & tablet
  → device → Settings → Look → Show more → Audio island**): **Same as the PC** follows **Settings → Appearance → Audio
  island** on the PC, **On** and **Off** apply to this device only. Phones have no audio island; that room belongs to
  the cards.
- Long-press the edge of the phone's screen (or use the button **This device**, **Dieses Gerät**, with a keyboard or a
  screen reader) to open the **device sheet**: choose page or view, see what the PC allows this device (rights and data
  areas, read only, with where to change them), switch the
  [**Confirmation after a tap**](#confirmation-after-a-tap) (**Bestätigung nach dem Tippen**) on or off,
  get help with keeping the screen awake, or **Forget device** (**Gerät
  vergessen**). Its last line names the way to a card's settings on the PC.

### Confirmation after a tap

After a tap that worked, the device briefly says so: **Starting …** (**… wird gestartet**), a window brought to the front on
the PC, the OLED protection on or off, a sleep timer started, a PC action carried out, a song liked or queued on Spotify,
clips off, or an update put off until tomorrow. If that bothers you, switch off **Confirmation after a tap** (**Bestätigung nach dem
Tippen**) in the device's menu at the bottom left; a screen reader still hears it. The switch is there for every device with
**Control** (**Bedienen**) or more. It applies to this device only, and once for each way it connects (cable, home, on the road).

What you need to read is always shown: errors, a missing right and the way to it, limits, messages with a button such as
**Undo** (**Rückgängig**) or **Rejoin** (**Wieder beitreten**), the end of a timer, and results nothing else shows, such as **… saved on the
PC** (**… am PC gespeichert**), what became of the files you sent, and how clips are switched off again.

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
removed on the PC (**Settings → Phone & tablet**, or **Remove device** in the device's settings); it is disconnected at
once. More in the [threat model](security/THREAT_MODEL.md) (German).

### Starting programs from the phone

With **Start programs and shortcuts** (**Programme und Shortcuts starten**) – over Wi-Fi as well as over the cable –
the shortcut tiles, built widgets, the game library, the media card (**Keep listening**, **Weiterhören**, while nothing plays, and
the PC's music apps, then on the card and at any time behind **⋯**; which ones, you choose in the card's options under
**Music apps**, **Musik-Apps**) and the Steam friends card start things on the PC:

- **Every kind of saved shortcut tile:** programs (also with arguments or another start folder), folders, web pages,
  key combinations, scripts, several steps in a row, Windows settings and imported entries, and the blocks of built widgets
  (each block under the rules of its own widget). The phone sends only ids; the PC takes target, arguments, start
  folder, script, keys and steps from its own saved profile.
- **What you built starts at once.** A tile with **Ask every time** (**Jedes Mal fragen**), and one from a file before its
  first start, ask on the device, with the same details as the PC's own question (what happens, program, arguments, start
  folder, address, every step; hidden and direction characters made visible) and the reason. Screens, audio devices, games and
  channels are shown by name, and of a text that is typed only its length, because others in the Wi-Fi could read along. The
  answer counts once and only for a short time; for a tile from a file, a yes on the device is enough for good. **Ask every
  time** is switched on and off on the PC only.
- **A shortcut needs the rights of every step.** Music and sound need the data area **Media** (**Medien**), brightness, HDR,
  OLED protection, **Do not disturb**, the power plan, the view, a timer or a window need **PC controls** (**PC-Steuerung**),
  locking and shutting down need **PC actions** (**PC-Aktionen**), and so on, as in the widgets that do the same. If one is
  missing, nothing of the shortcut starts. If you remove the device or change its rights while a shortcut runs, it stops.
- **A screenshot or a clip** that a shortcut or a button takes stays on the PC, as with the **Capture** card; no picture comes to the
  device. It says so once the file is there (**… saved on the PC**, **… am PC gespeichert**).
- **After a tap that started something** the device briefly says so. If that bothers you, switch off the
  [**Confirmation after a tap**](#confirmation-after-a-tap) (**Bestätigung nach dem Tippen**).
- **To stop a shortcut a device started,** switch off at the PC the way the device came in by: phones and tablets as a whole,
  the USB cable or the VPN access. It ends before its next step, within a second during a pause. A connection that is only
  lost does not stop it, because a phone that goes to sleep closes its connection, too.
- **Stays on the PC:** network folders, changing the theme, showing or hiding EmberDeck, tasks for Claude Code or Codex, a
  text to type that came from somebody else's file (read it on the PC first), and an entry that asks and whose details would hold an
  address of EmberDeck itself or a `file:` address; such a tile says **Only possible on the PC.** (**Nur am PC möglich.**).
- Never while Windows is locked (**The PC is locked.**, **Der PC ist gesperrt.**). The PC shows no notification for it;
  a line in the local log names the kind of start and a shortened device id, and each step that needs a right of its own adds
  one.
- The tiles of a card all have the same size and fill it, with names you can read. What does not fit is behind **+N**,
  which opens all of them.

### Installing an EmberDeck update from the device

If you only use EmberDeck on a phone or tablet, you never see the PC's own notice about an update. So the device tells
you: once the PC has downloaded and checked a new version that does not come by itself, a card in the middle of the
screen says, for example, **EmberDeck 1.2.3 is ready** (**EmberDeck 1.2.3 ist bereit**). Until you answer, the dashboard
behind it is darker and out of focus.

- **Install now** (**Jetzt installieren**) installs exactly that version; the PC checks its signature and checksum once
  more first. EmberDeck restarts, the device says **Updating EmberDeck …** (**EmberDeck wird aktualisiert …**) and
  connects again by itself.
- **Later** (**Später**), or a tap beside the card, puts it away on this device until the next morning. A newer version
  shows at once.

The card needs the right **PC actions** (**PC-Aktionen**). A version does not come by itself when updates are set to
**Manual** (**Manuell**), when EmberDeck is installed for all users, or when the last attempt at it did not work out;
otherwise the PC installs it on its own and the device stays silent. With an installation for all users, Windows asks
once at the PC, so someone has to be there and Windows has to be unlocked. While a game runs on the PC, the card waits.

If it does not work out, the card says why and offers the version again. There is no push message: the card shows only
while EmberDeck is open on the device, in the browser or in the app. Looking for updates, the update mode and the
release notes stay on the PC. More about [updates](user-guide.md#updates).

### Sending photos and files to the PC

Photos and files go from the phone or tablet straight to your PC, without a cable, a cloud or an account. Open the menu
at the bottom left and tap **Send to the PC** (**An den PC senden**). **Photos** (**Fotos**) and **Files** (**Dateien**)
open the device's own chooser, on an iPhone and iPad Apple's; you can pick several at once. EmberDeck reads nothing but
what you pick.

<p align="center"><img src="media/phone-send.webp" width="30%" alt="The sheet Send to the PC on a phone, in a generic phone frame: 2 of 4 sent, two photos have arrived, a video is on its way with a progress bar, a file waits (demo files)"></p>

- Each file has a row with its name, its size, how far it is and **Cancel** (**Abbrechen**). They go one after the other.
- You can close the sheet while files are on their way. A small ring at the bottom right shows the progress and opens the
  sheet again.
- **Keep EmberDeck open and the screen on** until everything has arrived; an iPhone locks itself after a while. If the
  phone sleeps, the Wi-Fi drops or EmberDeck on the PC restarts, sending pauses and goes on by itself as soon as both see
  each other again.
- If the page itself was loaded anew, for example because the phone needed its memory, the files you picked are gone from
  it. It then says how many have arrived and asks you to choose the rest again. You can simply choose all of them: what is
  on the PC already is left out.
- At the end the sheet names the folder on the PC. EmberDeck says so only when the PC has confirmed the whole file.
- What did not arrive says why, with **Again** (**Noch mal**). It stays, also when you close the sheet, until you send it
  again or tap **Done** (**Fertig**).

The files lie in a folder of their own on the PC, `Downloads\EmberDeck` unless you choose another one under **Settings →
Phone & tablet → Folder for received files** (**Ordner für Empfangenes**). EmberDeck marks them as coming from outside, never opens them and never overwrites one that is already there. A file may have up to 4 GB, and
1 GB always stays free on the PC's drive. It also works while Windows is locked.

The device needs the right **Send files to the PC** (**Dateien an den PC senden**); without it, the menu says where to turn
it on at the PC. On your Wi-Fi the files are **not encrypted**, like everything else there. Away from home, an iPhone or
iPad cannot send files with the page you use at home: it says so before you pick anything, and files that were on their way
wait until you are back. In the EmberDeck app it works on the road, too.

## Switching the mode

**Settings → Display & devices** (**Anzeige & Geräte**, formerly **Windows & monitor**) has **Show EmberDeck on**
(**EmberDeck zeigen auf**): **Second screen**, **Phone & tablet** or **Both**. The change takes effect at once, and a
message says what happens.

- **Second screen:** as before; the server is off and paired devices are paused.
- **Phone & tablet:** the server is on, the PC window is the one for [arranging and setting
  up](#arranging-and-setting-up-a-device) your devices, and EmberDeck starts hidden in the notification area. The panel
  care for a second monitor (keeping the deck on the panel, taskbar handling) is off. The PC window has the normal
  Windows title bar to move, minimise, maximise and close it; its close button only hides it and the server keeps
  running (a Windows notification says so the first time). Quit with **Quit EmberDeck** (**EmberDeck beenden**) in the
  menu of the notification area icon.
- **Both:** the panel works as before and the server is on; the window **Phone & tablet** opens over it. In window mode
  (full screen off) the close button hides the window as well.

Nothing is lost when you switch back to **Second screen**: paired devices stay (paused) with their layouts.

<p align="center"><img src="media/remote-settings.webp" width="80%" alt="Settings, area Phone and tablet: the switch with the state Ready, the buttons Open phone and tablet and Not working, the paired demo devices as cards with Pair a device, and the first parts of More settings (demo values)"></p>

**Settings → Phone & tablet** (**Handy & Tablet**) is the place for everything around your devices:

- At the top you switch phones and tablets on or off. The line below says whether devices can connect and, if not, why,
  with a button for it where one helps: **Allow** (**Freigeben**) for the firewall rule, **Use a free port** (**Freien
  Port nehmen**) for a port that is taken.
- **Open Phone & tablet** (**Handy & Tablet öffnen**) opens the window for [arranging and setting
  up](#arranging-and-setting-up-a-device).
- **Paired devices** (**Gekoppelte Geräte**) shows every device as a card. Tap it to design its pages. The menu **⋯** on
  the card has **Change rights** (**Rechte ändern**), **Open settings** (**Einstellungen öffnen**) and **Remove**
  (**Entfernen**). The last card is **Pair a device** (**Gerät koppeln**).
- **More settings** (**Weitere Einstellungen**) has what you rarely need, folded away. Each part says how it stands:
  - **Default rights for new devices** (**Standardrechte für neue Geräte**), see [Rights and
    privacy](#rights-and-privacy).
  - **Folder for received files** (**Ordner für Empfangenes**): where photos and files from your phone go, and why if it
    takes none.
  - **Over USB (Android)** (**Per USB (Android)**), see [Android over USB](#android-over-usb). **Update the app
    automatically** (**App automatisch aktualisieren**) is there too, once a phone on the cable can take the app or a
    paired device has it.
  - **On the road (via Tailscale)** (**Unterwegs (über Tailscale)**), optional, see [Remote access](remote-access.md).
  - **Address and encryption** (**Adresse und Verschlüsselung**) with the **Address for iPhone and iPad (Safari)**
    (**Adresse für iPhone und iPad (Safari)**).
  - **Firewall rule** (**Firewall-Freigabe**), **Advanced: port and network adapter** (**Erweitert: Port und
    Netzwerkadapter**) and **Start hidden in the notification area** (**Unsichtbar im Infobereich starten**).

The menu of EmberDeck's icon next to the clock has **Devices may connect** (**Geräte dürfen sich verbinden**; ticked
while phones and tablets are on), **Pair a device…** and **Phone & tablet…**, which opens the window. **Run setup
again** includes the choice.

## Keeping the screen awake

A phone that goes dark is no dashboard, and one that stays lit after the PC is off runs its battery down. In the EmberDeck
app for Android there is one rule for both, and nothing to set: **the screen stays on while the device is connected to the
PC. Once the PC has been gone for about three minutes, the device may lock by itself again**, after its own screen timeout.
A restart of the PC or a short drop-out does not count. When the PC is back and the device has not locked yet, the screen
stays on again; a locked one you wake yourself. Turning it, the screensaver and **Dim at night** change nothing. A browser on
Android follows the same rule on the cable.

Over Wi-Fi a web page **cannot** keep the screen awake (the browser's wake lock needs a secure connection or a loopback
address such as `127.0.0.1`). EmberDeck does not pretend otherwise: on iPhone and iPad use the device's own settings. The
setup step **Keep awake** and the device sheet show the tips for the device.

| Device | What to do |
| --- | --- |
| **iPhone / iPad** | **Settings → Display & Brightness → Auto-Lock → Never**. **Guided Access** (**Settings → Accessibility → Guided Access**; triple-click the side button in EmberDeck) only keeps EmberDeck in front: set auto-lock to **Never** in the Guided Access options as well, or the screen still turns off. |
| **Android** | Nothing to set: the [EmberDeck app](#the-emberdeck-app-android) keeps the screen on while it is connected to the PC, on the cable and over Wi-Fi. (A device still paired in the browser: turn on **Stay awake** (while charging) in the developer options, or set the longest screen timeout.) **App pinning** (**Settings → Security → App pinning**; names vary by maker) only keeps EmberDeck in front; it does not keep the screen on. |

**An iPhone or iPad that should still lock once the PC is off:** with auto-lock on **Never** it stays lit, also when a charger
that hangs on the PC no longer gives power. Low Power Mode is stronger than that setting: in it iOS locks after about 30
seconds. Apple's **Shortcuts** app can switch it by itself. Create two personal automations with the trigger **Charger**, both
without asking first: **Is Disconnected** turns Low Power Mode on, **Is Connected** turns it off again. They act on every
charger, so also when you unplug the phone and take it with you. (That Low Power Mode wins over **Never** was checked on a
virtual iPhone with iOS 27; the automations were not tried.)

The app's own screens follow the same rule: **PC not reachable** lets the display go off after three minutes, the set-up
screen at once.

## Kiosk mode

For a permanent display use the system's own lock: **Guided Access** on iPhone and iPad, **App pinning** on Android.
They stop accidental swipes out of the page (keep the screen on as above). On the iPhone, the Home Screen app is the
way to get a page without the browser's bars, because the iPhone has no full screen function for web pages. On
Android the EmberDeck app shows the dashboard full screen; the system bars come back with a swipe from the edge.

## OLED and battery

- At night the phone can dim (**Dim at night**; off by default, switch it on under **Phone & tablet → device → Settings
  → Standby**), and after a time without a touch it can show a clock or black (the screensaver, **When nobody is using
  it**, **Wenn es gerade niemand benutzt**); a tap wakes it. A slow pixel shift moves the picture a little. These are
  done by the page with CSS and work on every device; in a browser they do not change the phone's real brightness (that
  is up to you). In the EmberDeck app, **Dim at night** lowers the phone's real brightness instead (never above what the
  phone is set to) and gives it back to the system by day. Moving the phone's own brightness slider ends the dimming at
  once. EmberDeck's OLED protection and monitor brightness (DDC/CI) of the PC never act on a phone.
- A phone that is on all day, charging all day, ages its battery. Many phones offer a **charge limit** (for example
  80 %) in their battery settings; use it. Keep the phone cool and out of direct sun.
- A bright screen on an OLED phone can burn in. Use the dimming, a black screensaver and a low brightness.

### The Standby view

The **Standby** view of a phone or tablet is the PC's page [one thing at a time](user-guide.md#one-thing-at-a-time): on
black the time, the next appointment, **Claude is waiting** or the end of a timer, very large, everything else small. It
counts on the PC's clock. What the device may not see is simply not there:

| Line | Needs |
| --- | --- |
| Weather | **Weather** |
| Appointments | **Smart home** and **Calendar** |
| An agent waits (that it waits, nothing about the task) | **AI agents**; the button **See the request** leads to the agent's card and needs **AI approvals** |
| Notifications (the headline, never the text); a new one is highlighted for a moment, an urgent one from Home Assistant until it is read, and none covers the clock | **Notifications** and the data area of their source |
| Timers | those of the device's own pages always; the others that run on the PC with **Notifications**, without their name |
| Music, call | **Media**, **Discord voice channel** |
| OLED protection | **PC controls**, and a second monitor at the PC |

**Claude is waiting** stays huge for ten minutes after the newest request, as on the PC; then the clock has the place again
and the line below keeps saying it. A tap on a line leads to its thing, a tap beside everything back to the view shown before. From 10 pm to 7 am the page is in dark, warm colours. The
screensaver after some minutes without a touch is something of its own:

### The clock screensaver

With **When nobody is using it** set to **Clock** (**Uhr**), **Phone & tablet → device → Settings → Standby** offers
more for it:

- **Clock** (**Uhr**): **Time only** (**Nur Uhrzeit**, the plain dim time as before, the default) or one of the [clock
  designs](user-guide.md#clock-designs), shown as the same small previews as for the clock widget (every design except
  the world clock). The clock stays dimmed on black, from 10 pm to 7 am in the warm colours of Standby.
- **Below the clock** (**Unter der Uhr**, behind **Show more**, **Mehr anzeigen**), each off by default: **Date**
  (**Datum**), **Weather** (**Wetter**: temperature and sky at the PC's weather location, and what comes next) and **Next event** (**Nächster
  Termin**: the next appointment from the calendars in [Home Assistant](integrations.md#home-assistant), optional).
- A preview shows the screensaver in the shape of the device's screen, with the PC's data.

<p align="center"><img src="media/phone-screensaver.webp" width="80%" alt="The settings of the demo phone, group Standby: the clock choices as small previews (Flip chosen), the preview of the screensaver with the date, weather and next event below the clock, and the switches under Below the clock"></p>

A line shows only what the device may see: the weather needs the data area **Weather**, the next event **Smart home**
and **Calendar** (**Datenbereiche**). Without them the line stays empty on the device, and the settings say which data
area is off. A line also stays empty while the PC has nothing to show (no weather location, no appointment in the next
seven days): nothing is guessed. The device asks the PC for the weather every 15 minutes and for the appointments every
5 minutes (as soon as the connection is back, if it was gone just then), and only while the screensaver shows; the last
weather it got is there at once. The PC answers the appointments without a calendar widget on the device's dashboard
only for the **Standby** view and for a layout whose clock screensaver shows **Next event**.

## The EmberDeck app (Android)

The EmberDeck app is a small Android app of EmberDeck's own and the way to use EmberDeck on Android. It shows the phone
page full screen, without a browser's bars. EmberDeck installs it **once over the USB cable**; after that it runs **over
your Wi-Fi**, without a new pairing. iPhone and iPad keep using the page as a Home Screen app (Apple gives no comparable
way); everything except the app's own extras is built to work the same there (checked in the Safari engine before a
release). The app was tried in the Android emulator only, not yet on a real phone, with Google Play Protect or with
makers' installation blocks.

**Paired in an Android browser before?** That device keeps working as it is, with its rights and its layout. It shows
one calm note about the app, which stays away once you close it. EmberDeck never installs the app on such a phone
unasked: the USB assistant offers **Install app**. The app then is a device of its own; remove the browser's old entry
under **Phone & tablet → device → Settings → Device → Remove device** (**Gerät entfernen**) when you no longer use it.

**What the app does differently:**

- **Full screen**, with the system bars hidden until you swipe from the edge.
- **The back button closes what is open first:** a sheet (**+N**, a widget's details), a dialog over it, the
  explanation of a widget that is not shared, the full text of an AI request, the device sheet or the opened audio
  island, the topmost first. Only when nothing is open does it say **Press back again to exit** (**Zum Beenden noch
  einmal drücken**); a second press within 2 seconds leaves the app. A page cannot keep you in the app: after three
  presses that only closed something, without a touch in between, back goes straight to that question. In a browser,
  back closes an open sheet first, then the browser's own back applies.
- **The screen stays on** over the cable and over Wi-Fi while the app is connected to the PC ([the rule](#keeping-the-screen-awake)),
  the orientation chosen for the device's layout is held by the app itself (no note to turn the phone), and **Dim at
  night** lowers the real brightness. The app's own screens give the brightness back to the system and let the display go off: **PC not
  reachable** keeps it on for 3 minutes, then the phone's normal screen timeout applies (tap the phone to wake it; the
  app connects again), and the set-up screen and **Android System WebView is too old** never keep it on.
- **One device for the cable and the Wi-Fi.** The app keeps its pairing in its own storage, not per page address. On the
  cable it uses the cable; without it, it uses the PC's Wi-Fi address, which EmberDeck gave it over the cable (a private
  address only). If the home network was not ready at that moment, or the PC gets a new address later, EmberDeck hands
  the address over the next time the app is open on the cable, without a new pairing. On the PC it is one device with
  one set of rights. Plugging the cable in again switches back without a new pairing. Over Wi-Fi the connection is
  unencrypted, as in a browser. Since app 1.1 it also learns the **address for on the road** of the [remote access over
  a private VPN](remote-access.md#on-the-phone) from the PC by itself and tries it after the cable and the Wi-Fi, with
  the same pairing.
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

**Installing it.** Connect the phone with the USB cable as in [Android over USB](#android-over-usb). While you pair a
phone, in the pairing dialog or the first setup, EmberDeck installs the app by itself, once per phone (some phones ask
first; confirm on the phone). In the settings it waits for your click: the assistant's step **EmberDeck app**
(**EmberDeck-App**) offers **Install app** (**App installieren**), so a phone that only charges on the PC gets nothing
unasked. If an installation fails, the step names the code, and you can try again. **Open and pair** (**Öffnen und
koppeln**) then starts the app with a one-time pairing secret: it pairs by itself, and you confirm the comparison code
on the PC as always (**The app is open on the phone. When it pairs, the PC asks for the comparison code in a moment:
confirm only when it is the same on both screens.**). The pairing dialog shows **EmberDeck app (USB cable)**. If the
phone already has an EmberDeck app with another signature, the assistant offers **Remove the other app and install
again** (**Andere App entfernen und neu installieren**) after a question; the pairing on the phone is lost with it.

### Updating it

The app is installed and updated **only over the USB cable** – never over the Wi-Fi and never by itself from the
internet. When an EmberDeck update brings a newer app, the app says so over Wi-Fi and on the road too: **There is a new
app version. Please plug the phone into the PC with a USB cable (USB debugging on) …** (**Eine neue App-Version ist da.
Stecke das Handy bitte per USB-Kabel am PC an (USB-Debugging an) …**). The old app goes on working meanwhile. **Close
note** (**Hinweis schließen**) hides it until the app is opened again; it goes by itself after the update. The device's
settings on the PC say the same until the app was opened once after the update. They also say when **Allow the USB
connection** is off or the Android tool is missing there, because plugging in does nothing then.

What happens on the cable follows the switch **Update the app automatically** (**App automatisch aktualisieren**, on by
default, below the assistant's steps):

- **On:** EmberDeck installs the new version as soon as the phone is on the cable and starts the app again if it was
  open.
- **Off:** choose **Update app** (**App aktualisieren**) on the PC, in the device's settings or the USB assistant.

USB debugging must be on for the update; turn it off again afterwards. A failed update of a version is tried once per
phone; **Update app** or **Install app** tries again. The automatic update never installs a missing app; that happens
only while you pair a phone or on your click (see above). Before every installation EmberDeck checks the app file
against a checksum built into EmberDeck.

### After a cable gap

When the cable was out, or something else than EmberDeck answered on it, the app may restart itself once when the cable
works again (a short black screen). A pairing that was running when the cable was pulled must be started again on the PC
(**Open and pair**); if the PC already lists the device while the phone has no pairing, remove the leftover under
**Phone & tablet → device → Settings → Device → Remove device** (**Gerät entfernen**). A device you removed on the PC
shows `E-APP-CABLE-PROOF` on the cable; **Open and pair** pairs it anew. If the app has used the cable already, it also
restarts itself once and empties its cache before a new **Open and pair**, so the pairing page is loaded fresh through
the cable.

### Notifications of the phone on the PC

Since app 1.2 the PC can show what arrives on the phone. It is off until you say yes three times: on the PC (the
device's right **Show this phone's notifications**), on the app's own screen **Notifications on the PC** and on
Android's own page, which asks whether EmberDeck may read notifications. To get to the app's screen, open the menu at the
bottom left of the page and tap **Show notifications on the PC** (**Mitteilungen am PC zeigen**).

<p align="center"><img src="media/widget-phone.webp" width="70%" alt="The widget From your phone on the PC: a message from Family, one from a parcel service, and three photos that are on the PC (demo values)"></p>

- **You choose the apps**; none is chosen at first. At the beginning only the name of the app goes to the PC; **Sender
  and text** is a choice of yours. Silent notifications go only if you switch **Silent ones too** on.
- **What stays on the phone:** one-time codes and passwords, everything of apps whose name says that they are for codes
  or passwords, your work profile, music, calls and other ongoing displays, notifications an app marks as secret or for
  this phone only, and what you hide on the lock screen for a single app in Android's settings. The app recognises a code by its wording, so one can be missed, and a harmless message can stay
  behind. A code or password app that has only a brand for a name looks like any other in the list: do not choose it.
- Everything goes to the PC **encrypted**, over the cable, the Wi-Fi or the private VPN, also while the app is closed.
  On mobile data the app does not try the PC's Wi-Fi address. The app keeps no copy: what you read or swipe away
  disappears on the PC too, and what you dismissed while the PC was off never arrives.
- **It belongs to one PC.** If you pair the phone with another PC, or forget the pairing, it is off again and the choice
  of apps is gone.
- **Switching it off** works without the PC too: while the PC cannot be reached, **PC not reachable** offers the same
  screen. What is already on the PC disappears as soon as the phone reaches it again, after 24 hours at the latest.

On the PC they stand on the card **From your phone** (**Vom Handy**). A new one also appears as EmberDeck's own quiet
message, without a sound, but not while **Do not disturb** is on or a game runs. Deleting one on the PC leaves it on the phone.

The screen says how it stands, for example that the right is still off on the PC. If the switch on Android's page is
grey, open EmberDeck's app info, tap the menu at the top right and choose **Allow restricted settings**; that is not
needed when EmberDeck installed the app over the cable. Android 10 does not allow it on phones with little memory.

### Files from the phone to the PC

**Share → To the PC** in any app sends photos, videos and other files to the paired PC, also while EmberDeck's page is
closed. The app first shows the names and sizes and sends only after a tap on **Send**. It goes on by itself after a
short interruption and says **Arrived on the PC** only when the PC has proved that it has every byte. Keep the window
open until then. A device needs the right to send files. Links and plain texts are not files, so EmberDeck is not
offered for them. On the page, the same Android photo picker or file dialog opens as in a browser. Over Wi-Fi files are
not encrypted, like everything else there; over the cable they stay between phone and PC.

### What the app may do on the phone

It asks only for the network and its state (Android permissions **Internet** and network state). Reading notifications
is not among them: only you can allow it, in Android's settings. It sees no file except the ones you choose or share. It
sees the names of the apps in your launcher, to let you choose; the list never leaves the phone. It loads nothing but
the PC's own page (on the cable `http://127.0.0.1:<port>`, never the name `localhost`; on Wi-Fi a private address; on
the road the PC's address or `.ts.net` name in your private VPN), turns off the WebView's Safe Browsing lookups and
usage metrics, and nothing of it is backed up or moved to another phone. The pairing key lives in the app's own storage,
never in the page's storage. EmberDeck opens it through an entrance that only the adb shell can start, so another app on
the phone cannot hand it an address or a pairing code. On the cable the app gives the page its key only after EmberDeck
proved, with this device's key, that it really is the PC on the other end. Details in the [threat
model](security/THREAT_MODEL.md) (German); what the app stores in
[Privacy](PRIVACY.md#phone-and-tablet-optional-local-server).

### The app's codes

**Not working?** (**Es klappt nicht?**) has **The EmberDeck app (Android)** (**Die EmberDeck-App (Android)**) under
**What do you see on the phone?**, with the code the app shows. The codes and where they are shown (the app's own
screen, or the PC: the USB assistant and **Not working?**):

| Code | Shown | Meaning | What to do |
| --- | --- | --- | --- |
| `E-APP-MISSING` | PC | This EmberDeck installation does not contain the app, or its file is damaged. | Install EmberDeck on the PC again; your settings stay. |
| `E-APP-INSTALL-RESTRICTED` | PC | The phone does not allow installing over USB. | Xiaomi, Redmi and Poco: turn on Developer options → **Install via USB**. Samsung: turn off **Auto Blocker** (Settings → Security and privacy). Then install again. |
| `E-APP-INSTALL-VERIFY` | PC | Google Play Protect refused the installation. | Choose **Install anyway** on the phone, or turn off **Verify apps over USB** in the developer options. Then install again. |
| `E-APP-INSTALL-SIGNATURE` | PC | Another EmberDeck app with a different signature is installed. | Remove it (**Remove the other app and install again**); the pairing on the phone is lost. |
| `E-APP-INSTALL-ANDROID` | PC | The phone's Android is older than 10. | Install an Android update for the phone if there is one, then try again; otherwise use another device. |
| `E-APP-INSTALL-STORAGE` | PC | Not enough free storage on the phone. | Free some storage, then install again. |
| `E-APP-INSTALL-TIMEOUT` | PC | The phone gave no confirmation within 2 minutes. | Turn the screen on, confirm the question on the phone and install again. |
| `E-APP-INSTALL-FAILED` | PC | Android did not install the app and gave no closer reason. A phone with a newer app than this EmberDeck keeps it: the step then says **It is newer than the one that comes with EmberDeck.** (**Sie ist neuer als die mitgelieferte.**). | Check the cable, unlock the phone and try again. |
| `E-APP-UNREACHABLE` | App screen, PC | The app got no answer over the cable or the Wi-Fi. | Is EmberDeck running? Check the cable and the USB forwarding, and whether phone and PC are on the same Wi-Fi. |
| `E-APP-CABLE-PROOF` | App screen, PC | Something answered on the USB cable that could not prove to be EmberDeck on this PC (or the PC no longer knows this device). | Plug the cable in again, or open the app from EmberDeck with **Open and pair**. |
| `E-APP-HTTP` | App screen, PC | EmberDeck on the PC refused the page for this phone (with the HTTP status). | See [Error codes](#error-codes) and **Not working?** on the PC. |
| `E-APP-WEBVIEW-OLD` | App screen, PC | The phone's Android System WebView is older than 122. | Update **Android System WebView** (and Chrome) in the Play Store (**Open Play Store**), then open the app again. |
| `E-APP-RENDERER` | PC | The app's display crashed; the app started it again by itself (no screen of its own). | Close the app and open it again; if it happens again, update the Android System WebView. |
| `E-APP-NOTICE` | App screen, PC | EmberDeck on the PC could not read the app's notifications twice; the app sends none for now. | Plug the phone in so the app is updated, then turn **Notifications on the PC** off and on again in the app. |

The PC's **Not working?** knows every code of this table with its steps: a code read off the phone can be picked under
**Error message with a code**, and the PC names the installation codes itself. Without a PC address the app shows
**Connect to your PC** (no code).

## Android over USB

**Settings → Phone & tablet → Over USB (Android)** (**Per USB (Android)**) puts the EmberDeck app on an Android phone or
tablet and pairs it. The app also runs on the cable, for example without a shared Wi-Fi. The whole phone and tablet
display is **optional and off by default**; once you use it, **Allow the USB connection** (**USB-Verbindung erlauben**)
is **on by default**. That alone loads nothing: Google's tool (`adb`) comes only after your click.

With the cable EmberDeck opens a private path from the phone to the PC (`adb reverse`, listening on the phone itself
only). The app then uses `http://127.0.0.1:47823`, and the connection does not use your Wi-Fi at all.
**This is for Android only: an iPhone cannot be connected by cable, only over Wi-Fi.**

**Paired in the browser over USB before?** That device keeps working at `http://127.0.0.1:47823` while the cable is in.
Even older pairings at `http://localhost:47823` no longer load: set up the app instead and remove the old device under
**Phone & tablet → device → Settings → Device → Remove device** (**Gerät entfernen**): its key stays in the browser
under the old address, which no longer belongs to EmberDeck, so another app on the phone could read it there.

**The assistant.** It is under **Settings → Phone & tablet → Over USB (Android)**, as a live checklist that moves on by
itself. **Pair a device** and the first-run setup do the same one step at a time, see [On an Android phone or
tablet](#on-an-android-phone-or-tablet).

<p align="center"><img src="media/remote-settings-usb.webp" width="80%" alt="Settings, section Over USB (Android): Allow the USB connection switched on, the note on Google's licence terms, the state Ready for an Android device on the USB cable and the checklist with every step ticked, the last one saying that Demo-Pixel is connected over USB (demo values)"></p>

1. **Android tool (adb)** (**Android-Werkzeug (adb)**): EmberDeck looks for `adb` – a folder you chose earlier or its
   own download, Android Studio's SDK (also `ANDROID_HOME`, `ANDROID_SDK_ROOT`), installs from winget, scoop or
   Chocolatey (platform-tools or scrcpy), then `PATH`. If none is found, **Load the Android tool (from Google, about 8
   MB)** (**Android-Werkzeug laden (von Google, ca. 8 MB)**) loads Google's Android SDK Platform-Tools under Google's
   [licence terms](https://developer.android.com/studio/terms); switching **Allow the USB connection** on by hand does
   the same. EmberDeck downloads them only from `dl.google.com`, compares size and checksum with Google's list, checks
   that `adb.exe` is signed by Google, keeps only `adb.exe`, its two DLLs and the notice file in its data folder
   (`tools\platform-tools`) and remembers their checksums. A progress bar shows the download, **Cancel** (**Abbrechen**)
   stops it, and a failure says why (offline, checksum, signature …) with **Try again** (**Erneut versuchen**); nothing
   half-loaded stays behind. EmberDeck never loads anything without your click and does not ship the tools.
2. **Connect the phone with a USB cable** (**Handy per USB-Kabel verbinden**): turn on the developer options and **USB
   debugging** on the phone (the hints for Samsung, Google Pixel, Xiaomi/Redmi and others open below) and connect a
   **data cable** (a charge-only cable is not enough). If no phone is found after 20 seconds, the step names the usual
   causes and links to the makers' USB driver pages (for example Samsung's); EmberDeck installs no driver.
3. **Allow on the phone** (**Am Handy erlauben**): the phone asks whether to allow USB debugging from this PC; tap
   **Allow** (best with **Always allow from this computer**).
4. **EmberDeck app** (**EmberDeck-App**): **Install app** (**App installieren**) puts a missing app on the phone, and
   **Open and pair** (**Öffnen und koppeln**) starts it with a one-time pairing code (valid for 2 minutes, once, only
   over the cable). The app pairs without typing; you confirm the comparison code on the PC as always. The step says
   what really happened:
   - **Opening the app on the phone …** (**Die App wird am Handy geöffnet …**), then **The app is open on the
     phone. …** (**Die App ist am Handy geöffnet. …**).
   - **The phone started the pairing. Check that the PC shows the same comparison code as your phone, and only then
     confirm.** (**Das Handy hat die Kopplung gestartet. Prüfe, dass der PC denselben Vergleichscode zeigt wie dein
     Handy, und bestätige erst dann.**) only once a pairing arrives with this opening's own one-time code.
   - **Nothing arrived from the phone yet. Unlock it and choose “Open and pair” again.** (**Vom Handy kam noch nichts
     an. Entsperre es und tippe noch einmal auf „Öffnen und koppeln“.**): the phone may be locked. EmberDeck has already
     started the app a second time and set up the forwarding again; if the app still answers, the step goes on by
     itself.
   - **EmberDeck refused the app just now (reason: …).** (**EmberDeck hat die App gerade abgewiesen (Grund: …).**) with
     the reason code, see [Error codes](#error-codes), or that the app could not be opened.

   **Not working? Help for the USB cable** (**Es klappt nicht? Hilfe für das USB-Kabel**) below the checklist opens [Not
   working?](#not-working) for the cable.
5. **Done** (**Fertig**): the device is connected over USB, and the step says when you can unplug the cable. **Show
   first on this PC** (**Hier am PC zuerst zeigen**) and the switch **Start programs and shortcuts** (**Programme und
   Shortcuts starten**) can be changed right there.

The EmberDeck app is one device for the cable and the Wi-Fi. Below the steps, **Update the app automatically** (**App
automatisch aktualisieren**) appears once a phone on the cable can take the app or a paired device has it. The section
also lists every device `adb` sees – **connected** (**verbunden**), **Allow on the phone** (**Am Handy erlauben**),
**offline**, **USB cable only.** (**Nur per USB-Kabel.**: a device paired over the network) – and whether the forwarding
is active. **Advanced: use your own adb** (**Erweitert: eigenes adb verwenden**) has **Choose adb folder** (**adb-Ordner
wählen**) for an `adb` of your own; its files are checked by their checksums, and if they change, EmberDeck says so and
runs nothing until you choose the folder again. If EmberDeck's own copy meets a newer `adb` server of another tool,
**Update the tool** (**Werkzeug aktualisieren**) loads the current version the same way.

The settings of a connected device show **over USB** (**per USB**) or **Wi-Fi (unencrypted)** (**WLAN
(unverschlüsselt)**), with **(app)** for the EmberDeck app. Starting programs works over Wi-Fi as well as over the
cable, see [Starting programs from the phone](#starting-programs-from-the-phone).

Please note:

- **Turn USB debugging off after use** and on again for an app update (and do not leave it on a phone you lose). With it
  on, a person at the PC could control the phone through the cable.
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
- **A device paired in the browser on the cable before:** while no forwarding is active (cable out, USB mode off),
  another app on the phone could serve its own page at `http://127.0.0.1:47823`, read the device key EmberDeck keeps in
  the browser there, and later sign in over the cable as that device. What it could do is limited to that device's
  rights – with every right that includes starting shortcuts and scripts, PC actions, PC controls, Discord and AI
  approvals; the PC only leaves a line in its log, and most of them run only while the PC is unlocked. Restrict the
  rights of such a device or replace it with the app, and remove a device you no longer trust on the PC. The **EmberDeck
  app** does not have this gap: it gives its key to a page on the cable only after EmberDeck proved itself with this
  device's key. Details in the [threat model](security/THREAT_MODEL.md) (German).
- Uninstalling EmberDeck removes the whole `tools` folder in its data folder (the downloaded tools, an interrupted
  download included) as well.
- The EmberDeck app (installing, opening, pairing, cable and Wi-Fi) was tried in an Android emulator; a real Android
  phone and Google's real download have not been tried yet. The download is checked with automated tests and a simulated
  download server.

## Not working?

**Not working?** (**Es klappt nicht?**) is the help on the PC for a phone or tablet that does not connect. You find it
in **Settings → Phone & tablet**, below the USB assistant (**Not working? Help for the USB cable**, **Es klappt nicht?
Hilfe für das USB-Kabel**), in the pairing dialog, on setup steps that do not get on and in the window **Phone &
tablet** when something is wrong. When a phone recently reported a start error, that window says **A device recently did
not get through. EmberDeck can check why.** (**Ein Gerät kam zuletzt nicht durch. EmberDeck kann prüfen, woran es
liegt.**).

1. **How is the device connected?** (**Wie ist das Gerät verbunden?**): **Wi-Fi** (**WLAN**), **USB cable (Android)**
   (**USB-Kabel (Android)**) or **On the road (VPN)** (**Unterwegs (VPN)**, see [Remote
   access](remote-access.md#state-and-checks)), and which device. iPhone and iPad connect over Wi-Fi or, on the road,
   over VPN.
2. **What do you see on the phone?** (**Was siehst du am Handy?**): **Access denied** (**Zugriff verweigert**), **Black
   or empty screen** (**Schwarzer oder leerer Bildschirm**), **Page does not load / timeout** (**Seite lädt nicht /
   Zeitüberschreitung**), **Error message with a code** (**Fehlermeldung mit Code**; then pick it under **Code on the
   phone**, **Code am Handy**), **The EmberDeck app (Android)** (**Die EmberDeck-App (Android)**, Android only; then
   pick the app's code, see [The app's codes](#the-apps-codes)), **Pairing expires or is refused** (**Kopplung läuft ab
   oder wird abgelehnt**), **The PC does not recognise the phone (cable)** (**Handy wird am PC nicht erkannt (Kabel)**)
   or **The PC is not responding** (**PC antwortet nicht**).
3. **Start the checks** (**Prüfungen starten**): EmberDeck runs its checks and shows each one live as **OK**,
   **Note**, **Problem** or **not checked**. The checks only read; they change nothing:

   | Check | What it looks at |
   | --- | --- |
   | **Network profile** (**Netzwerkprofil**) | Whether Windows lists the network as **Private**, **Public**, a company network or names no profile yet. |
   | **Firewall rule** (**Firewall-Freigabe**) | EmberDeck's own rule, read again; also whether the last Windows prompt to add it was declined or closed. |
   | **Blocking firewall rules** (**Blockierende Firewall-Regeln**) | Windows Firewall rules that block EmberDeck or its port on private networks, **block all incoming connections**, and whether another firewall product is on (its rules cannot be read). |
   | **Network adapter** (**Netzwerkadapter**), **Virtual adapter** (**Virtueller Adapter**) | A virtual or VPN adapter in use, the PC's address only on a virtual adapter, a VPN beside it, or several networks on the PC. |
   | **Server on the home network** (**Server im Heimnetz**), **Port** | Whether the server listens, and whether the port is taken or reserved. |
   | **Server answers** (**Server antwortet**) | The PC asks its own server at its Wi-Fi address. This passes neither the firewall nor the Wi-Fi: “OK” means the server answers there, not that a phone gets through. |
   | **Android tool (adb)** (**Android-Werkzeug (adb)**), **Phone on the cable** (**Handy am Kabel**), **USB forwarding** (**USB-Weiterleitung**) | The cable way: adb ready, a phone found and allowed, the forwarding in place. |
   | **EmberDeck app on the phone** (**EmberDeck-App auf dem Handy**), **Last app installation** (**Letzte App-Installation**), **App start** (**Start der App**) | The EmberDeck app on the cable: installed and current, the code of a failed installation, and the codes the app reported itself. |
   | **Tailscale adapter** (**Tailscale-Adapter**), **VPN adapter's network profile** (**Netzwerkprofil des VPN-Adapters**), **Firewall rule for VPN** (**Firewall-Freigabe für VPN**), **Server in the VPN** (**Server im VPN**), **Server answers over VPN** (**Server antwortet über VPN**) | Only for **On the road (VPN)**: the [remote access](remote-access.md#state-and-checks) – Tailscale's adapter and its address, its profile, the VPN rule, the listener and a request to EmberDeck's own VPN address. |
   | **Request from the phone** (**Anfrage vom Handy**) | Whether a phone's request reached the PC at all, the page went out, or the server refused it (with the reason code). |
   | **Start of the phone page** (**Start der Handy-Seite**) | Start errors the phones reported (codes only, see [Error codes](#error-codes)). |

4. The result is a list of steps in order. Where EmberDeck can do a step itself, it has a button: **Allow firewall
   rule** (**Firewall freigeben**), **Open network in Windows** (**Netzwerk in Windows öffnen**), **Choose network
   adapter** (**Netzwerkadapter wählen**), **Open the USB assistant** (**USB-Assistent öffnen**), **Restart pairing**
   (**Kopplung neu starten**, iPhone and iPad), **Show the address to type** (**Adresse zum Abtippen anzeigen**),
   **Install app** (**App installieren**), **Open the road settings** (**Unterwegs-Einstellungen öffnen**), **Allow the
   firewall for VPN** (**Firewall für VPN freigeben**) or **Check again** (**Erneut prüfen**). What the PC cannot see,
   such as a guest Wi-Fi or isolation in the router, is marked **Please check** (**Bitte prüfen**). For Android the
   steps lead to the EmberDeck app and the USB assistant, never to a browser. The help never switches the USB cable on
   itself: with the cable off, its step leads to the USB assistant, where the switch **Allow the USB connection** says
   what EmberDeck then loads from Google.
5. None of it helps: **Report a problem** (**Problem melden**) creates a report without personal data
   ([how it works](troubleshooting.md#reporting-a-problem)). It lists the checks, the server's refusals and the phones'
   start reports as fixed codes, and for the EmberDeck app its state, the app and WebView versions and its codes.

### Diagnostics on the phone

Every start notice on the phone has **Show diagnostics** (**Diagnose anzeigen**), and the page's address with `#diag` at
the end (for example `http://<PC address>:47823/#diag`) opens the same view. It shows the browser and its version,
**Browser recent enough**, whether it was **Opened from the Home Screen**, the size of the page and of the screen, the
**Free edges**, **Secure context** (**no (normal on Wi-Fi)**), cable or Wi-Fi, whether the **Connection to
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
| **The PC is not responding** (**PC antwortet nicht**) on the phone | The connection is up, but EmberDeck on the PC does not answer. Tap **Connect again** (**Neu verbinden**); if it stays, restart EmberDeck on the PC. |
| **PC is asleep or off** (**PC schläft oder ist aus**) | The PC cannot be reached: wake it; the phone connects by itself. |
| The phone cannot reach the PC | The PC must be on and awake, and EmberDeck must run. **Settings → Phone & tablet** shows the state and names the reason. |
| **The network is “Public” in Windows** (**Das Netzwerk ist in Windows „Öffentlich“**) | EmberDeck only serves a **Private** network and switches the server off within 5 seconds when the network turns public. Use **Open network in Windows** (**Netzwerk in Windows öffnen**), or in Windows open **Settings → Network & internet**, your Wi-Fi or Ethernet, and set **Network profile type** to **Private network**. EmberDeck then starts by itself. A company network (domain) is never served. |
| **Firewall rule missing** (**Firewall-Freigabe fehlt**) | Use **Allow** (**Freigeben**) in the setup or in **Settings → Phone & tablet**; Windows asks for administrator rights once; if you declined or closed that prompt, the settings say **Windows did not allow the firewall rule** (**Windows hat die Firewall-Freigabe nicht erlaubt**) with **Allow again** (**Erneut freigeben**). The rule is named **EmberDeck Remote Display**. Another security program's firewall may need its own rule for TCP port `47823`; EmberDeck sees that such a firewall is on, but not its rules. A Windows Firewall rule that **blocks** the port (made by you or another program) does not change the state in the settings (the server still shows as ready); **Not working?** finds it (**Blocking firewall rules**). |
| A VPN is on | At home: a VPN that sends all traffic elsewhere can keep the phone from reaching the PC's Wi-Fi address. Allow local network access in it, or turn it off on PC and phone. The home network way never uses a VPN adapter's address. With Tailscale on both, the optional [remote access](remote-access.md) can be used instead, at home and on the road. |
| Guest network, "AP isolation" | Guest networks and routers with client isolation stop devices from talking to each other. Put both in the main network or turn the isolation off. |
| Mesh Wi-Fi with several subnets | If phone and PC get addresses in different ranges, the firewall rule (local subnet only) and the server do not reach across. Connect both to the same router or node, or use the Android app on the USB cable. |
| Mobile data | The phone must use the Wi-Fi of your home network; the PC is not reachable from the internet, on purpose. On the road, the optional [remote access over a private VPN](remote-access.md) reaches the PC without opening it to the internet. |
| **Address changed** (**Adresse geändert**) | The server listens on one address. When the PC gets a new one, the server starts again on the new address by itself, but paired phones still look for the old one. **iPhone and iPad:** delete the EmberDeck icon and pair again; an icon keeps the address it was made with. **Android app:** plug the phone in by USB once and open the app, then it gets the new address without a new pairing. The window **Phone & tablet** and the settings say so. Giving the PC a fixed address in your router avoids this. |
| **No Wi-Fi or LAN found** (**Kein WLAN oder LAN gefunden**) | EmberDeck only uses private addresses of real network adapters, never virtual ones (Hyper-V, WSL, Docker, VPN). If the PC's network card is shared through a Hyper-V external switch, its address sits on a virtual adapter and EmberDeck finds none; this is a known limit. |
| The iPhone does not pair | Pair in the Home Screen app, with a photo of the QR code or by typing the short code, not in the browser. See [On an iPhone or iPad](#on-an-iphone-or-ipad). |
| Safari warns that the connection is not secure | There is no HTTPS on the home network, so this is normal for EmberDeck's address. Continue there anyway, but not on other people's networks. |
| **This code belongs to another address** (**Dieser Code gehört zu einer anderen Adresse**) | The icon was made with another address of the PC, or the code is another PC's. Delete the icon and scan the code with the Camera app. |
| The phone goes dark | See [Keeping the screen awake](#keeping-the-screen-awake). |
| The port is in use or reserved | EmberDeck takes a free port by itself as long as no device is paired. With a paired device, or a port you typed, it keeps the port, says who uses it and goes on by itself once it is free. **Use a free port** (**Freien Port nehmen**) in **Settings → Phone & tablet** takes another one: then allow the firewall rule again (**Allow**, **Freigeben**: the rule is made for one port) and pair the devices again. If only the USB cable or only Tailscale is affected, this stands in that part of the settings and the Wi-Fi goes on; another port would stop it until you allow the firewall again. |
| USB: **Allow on the phone** (**Am Handy erlauben**) | The phone asks whether to allow USB debugging from this PC. Confirm it there (**Always allow**). Nothing shows up at all: use a data cable and check that USB debugging is on. |
| USB: an `adb` of another version already runs | Another tool (for example Android Studio) runs its own `adb` server. Close it, or choose that tool's `adb` folder with **Choose adb folder** (**adb-Ordner wählen**); with EmberDeck's own copy, **Update the tool** (**Werkzeug aktualisieren**) loads the current one. |
| USB: the phone is not found | Use a data cable, check that USB debugging is on, try another USB port. Some makers need their USB driver (the assistant links to the driver pages after 20 seconds). |
| The EmberDeck app shows **PC not reachable** (**PC nicht erreichbar**) | Neither the cable nor the Wi-Fi nor the address for on the road answers. Is EmberDeck running on the PC? On the cable: **Allow the USB connection** (**USB-Verbindung erlauben**) on at the PC and the forwarding active; on Wi-Fi: same network; on the road: Tailscale connected on the phone and **Reachable on the road too** ([remote access](remote-access.md)) on at the PC. The app tries again every 5 seconds. See [The app's codes](#the-apps-codes). |
| The EmberDeck app goes black for a moment | After the cable was out or something else answered on it, the app restarts itself once before it uses the cable again. A pairing that was running then must be started again with **Open and pair**. |
| The phone's screen goes off while the app shows **PC not reachable** | On purpose: the app's own screens keep the display on for 3 minutes at most, then the phone's screen timeout applies. Tap the phone to wake it; the app connects again by itself. |
| Back closes a sheet instead of the app | On purpose: back first closes what is open on top of the page. With nothing open it says **Press back again to exit**. |
| The EmberDeck app cannot be installed | The assistant names the code (`E-APP-INSTALL-…`) and what to do, see [The app's codes](#the-apps-codes). |
| An Android browser shows **EmberDeck app for Android** (**EmberDeck-App für Android**) instead of the pairing | On purpose: a new Android device uses the app. On the PC choose **Pair a device**, then your Android device, see [On an Android phone or tablet](#on-an-android-phone-or-tablet). |

### Error codes

The phone shows a start code on its notice (**Code: …**); a refused page shows a reason code (**Grund / Reason: …**).
Choose the code in **Not working?** under **Error message with a code** to get the steps for it. A start notice
(`E-BOOT-…`, `E-BROWSER-OLD`) removes the one-time pairing code of a QR link from the address, so it does not stay in
the browser history; after **Reload**, scan the QR code again or pair with the short code.

| Code | What the phone says | Meaning | What to do |
| --- | --- | --- | --- |
| `E-BOOT-ERROR` | **EmberDeck could not start.** | The page arrived, but its start failed in the browser. | Reload. If that does not help: update the browser and turn off an ad blocker or data saver for the page; on Android use the [EmberDeck app](#the-emberdeck-app-android). |
| `E-BOOT-TIMEOUT` | **EmberDeck does not load.** | The page arrived, but its files did not within 15 seconds; usually a weak or stuck connection. Or the browser had kept the page and the PC does not answer. If the page still starts, the PC is not told. | Reload. Over Wi-Fi: phone and PC on the same Wi-Fi, closer to the router. Over the cable: cable plugged in and **Allow the USB connection** (**USB-Verbindung erlauben**) on at the PC. Is EmberDeck running? |
| `E-BROWSER-OLD` | **This browser is too old for EmberDeck.** On iPhone and iPad: **This device's system is too old for EmberDeck.** | The browser lacks what the page needs, or cannot read its files. On iPhone and iPad every browser depends on the system. | iPhone and iPad: update to iOS or iPadOS 17 or later (**Settings → General → Software Update**), then reload. A device that cannot be updated to version 17, such as an iPad that ends at iPadOS 15, cannot show EmberDeck. Others: update the browser (Chrome 122 or later) and reload; on Android use the [EmberDeck app](#the-emberdeck-app-android). |
| `E-LOAD-TIMEOUT` | **EmberDeck is taking unusually long to load.** | The dashboard's main file has not arrived after 15 seconds; the page keeps waiting. If it still arrives and the page starts, the PC is not told (a slow start is no failure). | **Reload** often helps. Over Wi-Fi: phone and PC on the same network, a weak Wi-Fi is the usual cause. Over the cable: is it still plugged in? |
| `E-LOAD-FAILED` | **EmberDeck could not be loaded. Please reload the page.** | The dashboard's files failed to load, also after the page reloaded itself. | Reload. If it stays like this, the connection is unreliable: over Wi-Fi check the Wi-Fi, over the cable the cable and **Allow the USB connection** (**USB-Verbindung erlauben**) at the PC. |
| `E-INIT-TIMEOUT` | **The PC is not responding** (**PC antwortet nicht**) | The connection to the PC is up, but EmberDeck on the PC sent no data within 15 seconds. | Tap **Connect again** (**Neu verbinden**). If the PC has just started, wait a moment; otherwise restart EmberDeck on the PC. |
| `fetch-site` | **EmberDeck refused this page** | The browser reported the page as opened from another app or site, which EmberDeck refuses for anything but a real page navigation. | Type the address into the browser's address bar by hand. |
| `host-mismatch` (421), `host-missing` | **EmberDeck refused this page** (only for 421) | The address arrived in another form than expected, for example another name for the PC. | Type the address exactly as EmberDeck shows it. |
| `origin`, `ws-origin`, `api-origin` | **EmberDeck refused this page** or no connection | The request came from another page. | Open the address directly, not from another page. Browser extensions or a proxy on the phone can cause this too. |
| `revoked` | – | The device was removed on the PC. | Pair again (Android: **Open and pair** in the USB assistant). |
| `auth`, `mac` | – | The phone's key does not match this PC, for example after a reinstallation or on another PC. | Pair again (Android: **Open and pair** in the USB assistant). |
| `rate` | – | Too many attempts in a short time. | Wait a minute, then reload the page on the phone. |
| `busy` | – | The PC accepts no further connection (at most 16 at once). | Close the page on other devices, wait a moment and reload. |

Still stuck: **Settings → Report a problem** ([how it works](troubleshooting.md#reporting-a-problem)).

## Limits

Honest list of what this feature cannot do (also in [BUGS.md](../BUGS.md)):

- So far a pre-release build was tried on one iPhone only, and the Android way (cable and Wi-Fi) and the EmberDeck app
  in an Android emulator. Not yet tried: a real Android device (also with the app), Samsung Internet, iPads, other
  routers (client isolation, mesh), VPNs or the [remote access](remote-access.md) with a real phone. In the emulator the
  Wi-Fi way was simulated through a proxy, so the real home network listener and the firewall were not part of that
  test. The rest is checked with automated tests and a test client. Reports from real phones and tablets are welcome.
- **Not working?** cannot see everything: a guest Wi-Fi or isolation in the router, the rules of another security
  program's firewall and firewall rules set by a company (group policy) are not detected; the help marks them **Please
  check**. Whether the PC is on several networks is an estimate from the first three parts of the addresses. If the
  phone does not reach the PC at all, the phone shows only the browser's own page.
- A new Android device pairs in the EmberDeck app only; for the first installation it needs a USB cable, USB debugging
  and Google's Android tool on the PC. Android browsers paired before keep working from about Chrome 98 or Samsung
  Internet 18 on (their colours are only right from Chromium 119 on); the supported minimum stays Chrome 122.
- The Wi-Fi connection is **unencrypted** (HTTP). HTTPS is not available. New devices may do everything by default;
  with rights that act on the PC, someone who can read **and** change your Wi-Fi traffic can trigger shortcuts,
  scripts, PC actions, PC controls, Discord actions and AI approvals with that device's key. Over the USB cable this
  does not apply; the EmberDeck app uses the Wi-Fi like a browser when the cable is out.
- In a browser: no automatic keep-awake over Wi-Fi (no wake lock), no service worker and no real Android installation
  of the page, no clipboard use. The EmberDeck app keeps the screen on.
- **The EmberDeck app** is installed and updated only over the USB cable (never over the Wi-Fi), knows one PC at a
  time, does not start by itself when the phone is switched on, and needs Android 10 and Android System WebView 122.
  Its back button was checked with automated tests, not yet in the emulator or on a real phone.
- **The views, the fader for every volume and turning a device** while something is open were checked with automatic tests, also
  against the real program, and the Home Screen app on iOS 27 in a virtual iPhone before the last changes of the views. Not yet
  tried on a real phone or tablet.
- **Direct controls** were checked with automated tests (their shared gesture part also with simulated touch in the
  Safari engine, WebKit, and in Edge on the PC), not yet with a finger on a real iPhone, iPad or Android device. The
  card sizes at which a widget switches between its buttons and the direct controls are first values; not all of them
  are measured on the phone fit bench yet.
- A device adds tasks and notes and ticks tasks off. Changing, renaming, sorting and deleting them work only on the PC:
  on the card there, or in **Phone & tablet** under [**Set up**](#arranging-and-setting-up-a-device).
- The graphs of the network card cover only the time the card has been on screen.
- No full-screen function on the iPhone; the screen orientation cannot be locked on iOS (set the system rotation lock
  instead).
- An iPhone can only be connected over Wi-Fi, not by cable.
- The pairing with a photo of the QR code was tried on one iPhone, not yet on an iPad. The start from the Home Screen while the
  PC is off, the start pictures and the quicker return after the lock screen were checked with automated tests and in Safari's
  engine (WebKit) on the PC, not yet on a real iPhone or iPad.
- Switching the PC's HDR from a device was checked with simulated screens, not yet with a real one.
- A phone's notifications on the PC (EmberDeck app only) and sending photos and files were tried in the Android 15 emulator and
  with browser engines on the PC, not yet with a real phone or tablet.
- A device with **Start programs and shortcuts** starts what you built yourself at once, also scripts, key combinations and
  several steps in a row. Only a tile with **Ask every time** (**Jedes Mal fragen**), and one from a file before its first
  start, ask, on the device. Network folders never start from a device. A built widget's labels, values and data sources
  (never its targets) also reach a device without that right, which shows the widget only as a placeholder. Buttons that lock, sleep,
  sign out, restart or shut down the PC and were there before 0.36 go on asking until you choose **Don't ask again** (**Nicht mehr
  fragen**) on the PC.
- Moving windows between monitors, the questions of AI agents, file changes and other tools of AI requests, "allow for
  this session" and Discord's text channels, messages and streams and how loud Discord itself is stay on the PC.
- **Do not disturb** from a phone needs EmberDeck's interface on the PC to be running, and a kitchen timer started
  from a phone decides **Do not disturb** by the last saved profile. A running kitchen timer survives a restart of
  EmberDeck only once the panel's interface has loaded again; a timer started on a phone keeps running and ringing as
  long as EmberDeck runs.
- Home Assistant from the phone: lights, switches, input switches, fans, covers and media players only; scripts and
  scenes only with your release; thermostats are shown only; no locks, alarms or cameras.
- Videos and web wallpapers are not shown on phones.
- A Windows Firewall rule that blocks the port does not change the state in the settings (only **Not working?** finds
  it), and a network card shared through a Hyper-V external switch gives EmberDeck no usable address.
- Phones and tablets are arranged and set up on the PC only; a device never changes its own layout or settings.
- The picture of a device on the PC is a drawing: EmberDeck knows its screen, not its model, so corners, rim and camera
  can look a little different from the real device. A device paired before version 0.35 can have a neutral frame until
  it connects again. Where EmberDeck shares the device's screen with another app, the picture can take its part for the
  whole screen.
- Needs iOS or iPadOS 17 (18.4 recommended), or Android 10 with Android System WebView 122. An iPhone or iPad below
  version 16.4 cannot start the page at all and shows `E-BROWSER-OLD`; from 16.4 up to 17 it is not supported and not
  tested.
- `adb` is not shipped (EmberDeck finds yours or loads Google's on your click); wireless debugging is not supported.
  USB was tried in an Android emulator, not yet with a real Android phone.
- Up to 16 connections at once and up to 8 device layouts. In a browser a phone can be paired with several PCs (stored
  separately per address); the EmberDeck app knows one PC.
- The Windows dialog **Pair this device?** scrolls on small or highly scaled screens (its buttons stay visible).

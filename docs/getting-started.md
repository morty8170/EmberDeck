# Getting started

This guide takes you from download to a working dashboard in about five minutes. You do not need any developer
tools, Git or a GitHub account.

> [!NOTE]
> EmberDeck speaks English and German. You choose the language on the first screen of the setup and can change it any
> time under **Settings → Appearance → Sprache · Language**. This guide quotes the English labels.

## What you need

| | |
| --- | --- |
| **Windows** | Windows 10 version 2004 or later, or Windows 11, 64-bit (x64). ARM devices are not supported; the setup's check list says so before anything starts and does not install there. |
| **Screen** | A second screen of any size. EmberDeck is designed for 7- to 10-inch touch panels (800 × 480 to 1920 × 1200) but works on any monitor. You can also try it on your main screen, or use an iPhone, iPad or Android device instead of a second monitor (optional, see [Phone and tablet display](phone-and-tablet.md)). |
| **Touch** | Optional. Mouse and keyboard work everywhere. |
| **WebView2** | The Microsoft Edge WebView2 Runtime. It is part of Windows 11 and most Windows 10 installations; the setup offers to install it if it is missing. |
| **Disk space** | About 350 MB (the setup checks this). |

## 1. Download

1. Download the setup:
   - **Quickest:** [download the setup](../../../releases/latest/download/EmberDeck-Setup.exe) (the same as
     the **Download for Windows** button on the start page). The download starts at once.
   - Or open the [latest release](../../../releases/latest) with the release notes and, under **Assets**, download
     `EmberDeck-Setup-<version>.exe`. `EmberDeck-Setup.exe`, if listed, is the same file under a fixed name.
2. Optional but recommended: check that the download is intact. Open PowerShell in your Downloads folder and run

   ```powershell
   Get-FileHash -Algorithm SHA256 .\EmberDeck-Setup*.exe
   ```

   The result must match the line for `EmberDeck-Setup-<version>.exe` in `SHA256SUMS.txt` from the same release.

Other files in a release: a silent installer for the in-app updater and automated setups, the signature of the checksum list (`SHA256SUMS.txt.sig`), a software
bill of materials (`*.cdx.json`) and the changelog.

## 2. Install

Double-click the setup.

**Windows protected your PC?** The setup is not code-signed yet, so SmartScreen warns the first time. Choose
**More info → Run anyway**. Do not turn SmartScreen or your antivirus off. If Windows blocks the file completely,
*Smart App Control* is on; see [Windows security and EmberDeck](windows-security.md). If the setup starts, it checks
Smart App Control itself: a short note, an optional guide, and **Install anyway** with one more confirmation.

The setup opens in the language of your Windows; **Deutsch | English** at the top right switches it, and EmberDeck
starts in the language you pick here. The setup checks your Windows version, free space and WebView2, then offers two
ways to install:

| Option | What it does | Choose it if |
| --- | --- | --- |
| **For all users** (default) | Installs to `C:\Program Files\EmberDeck`. Windows asks once for administrator rights. Adds the small EmberDeck service that measures FPS in games and reads the CPU temperature on Intel and AMD Ryzen processors. If the needed driver (PawnIO) is missing on such a PC, the setup downloads the official signed version and checks it (on by default; you can switch it off under **Options**). | You want everything to work without further steps. |
| **Just for me** (under **Options**) | Installs to your user folder without administrator rights. No service: the CPU temperature is not available, and FPS need a one-time unlock that takes effect after you sign in to Windows again. | You cannot or do not want to use administrator rights. |

With **For all users** the folder must be under "Program Files"; the setup says so when **Install** is greyed out. Under
**Options** you can also pick the folder, leave out the desktop shortcut, and switch **Install updates
automatically** off if EmberDeck should only report new versions (see [Updating](#updating)). When EmberDeck is already
installed, the setup keeps its type and folder (and the shortcuts and update mode); to switch between **For all users**
and **Just for me**, uninstall first (your settings and dashboards stay) and install again.

A new installation also asks **How do you want to use EmberDeck?** (**Wie möchtest du EmberDeck nutzen?**): **Second
screen** (**Zweiter Bildschirm**), **Phone & tablet** (**Handy & Tablet**) or **Both** (**Beides**), and says what
happens after the installation. It is preselected as **Second screen** when Windows reports more than one monitor,
otherwise as **Phone & tablet**; you can change it any time later. With **For all users** and a phone or tablet choice,
the setup also creates the Windows Firewall rule for the optional phone display. With a phone or tablet choice, the next
page asks **What may a phone or tablet do?** (**Was darf ein Handy oder Tablet?**): **Allow everything** (**Alles
erlauben**, already chosen), **View only** (**Nur ansehen**) or **Let me choose** (**Selbst wählen**), which shows a
switch for every right. See [Phone and tablet display](phone-and-tablet.md#in-the-installer).

While it installs, **Cancel** (**Abbrechen**) stops the setup. A new installation can be cancelled until all files are
copied, and the files copied so far are removed again. An update or repair can be cancelled until it starts replacing
files, so the installed version stays complete. If something goes wrong, the setup ends on an error page with the reason,
**Open log** and **Try again**.

The last page of a new installation has three boxes, **all ticked in advance**. Take out what you do not want, then press
**Done** (**Fertig**); nothing of it happens before that:

| Box | What it does |
| --- | --- |
| **Start and set up now** (**Jetzt starten und einrichten**) | Starts EmberDeck with its first-run setup. Without the tick the installer only closes. |
| **Start with Windows** (**Mit Windows starten**) | EmberDeck starts when you sign in to Windows (with **Second screen** only when that screen is connected). For your Windows account only, also when you installed it for all users. |
| **Send anonymous usage numbers** (**Anonyme Nutzungszahlen senden**) | EmberDeck sends a random installation ID and its version, nothing else, so the project can count active installations. **Details** beside it says what is sent and kept ([Privacy](PRIVACY.md#anonymous-usage-numbers)). |

You can change the last two at any time in EmberDeck: autostart under **Settings → Display & devices**, the usage numbers under
**Settings → Help & info → Usage numbers**. If you close the window instead of pressing **Done**, EmberDeck does not start by itself, autostart
stays off, and EmberDeck asks about the usage numbers once at its first start.

Updates and repairs have no such page and change none of this. If you install again over settings you kept, the page leaves
the usage numbers out (your earlier decision stays) and the box for autostart shows how it is.

## 3. First-run setup

EmberDeck opens a short setup on its own. Its first screen asks for the language (**Sprache · Language**). Then choose
**Quick setup** for a recommended dashboard in under a minute, or **Set up myself**:

<p align="center"><img src="media/setup-welcome.webp" width="80%" alt="EmberDeck first-run welcome screen with the language choice and the options to set up quickly, set up step by step or later"></p>

1. **How do you want to use EmberDeck?** (**Wie möchtest du EmberDeck nutzen?**): **Second screen**, **Phone & tablet**
   or **Both**. The installer asked the same and the choice is taken over; change it here. With a phone or tablet the
   setup then asks which device (**Which device?**) and what it may do (**What may the device do?**) and shows the way
   that fits, one step at a time: Android gets the EmberDeck app once over the USB cable and is wireless afterwards; for
   an iPhone or iPad it checks the network (**Check the network**) and pairs with a QR code. Then you choose what the
   device shows and see it with its real page (**This is how it looks**), and get tips for keeping its screen on (**Keep
   awake**, left out by **Quick setup** for **Phone & tablet** alone): see [Phone and tablet
   display](phone-and-tablet.md#first-start). Phone and tablet is optional and off unless you choose it. The steps below
   are the ones for a screen next to the PC.

   <p align="center"><img src="media/setup-usage.webp" width="80%" alt="Setup step How do you want to use EmberDeck with the three cards Second screen, Phone and tablet and Both"></p>

2. **Display**: pick the screen EmberDeck should use. The recommended screen is marked; tap another one on the map to
   choose it. **Next** moves EmberDeck to the marked screen in full screen (a note says so when it moves); with
   **Use as a window** on, it runs as a normal window on the main monitor instead. **Orientation** is set here too. If
   touching the panel moves the pointer on another screen, use **Assign touch to the screen**.
3. **Interests**: gaming, system monitoring, music, smart home, AI, communication, productivity, clock and weather.
   Pick as many as you like.
4. **Dashboard**: choose a template. The preview on the right uses the real widgets with your PC's data, with the
   template's full description below it. **For you** builds one page per interest.

   <p align="center"><img src="media/setup-preset.webp" width="80%" alt="Setup step Your dashboard with a list of templates and a live preview of the gaming page"></p>

5. **Design**: the interface design (**Classic** with solid surfaces or **Glass**), theme, light or dark, spacing,
   animations and text size (and **Orientation** when there is only one screen and no display step). Changes are visible
   immediately. **Animations** start at **Off** (**Aus**, reduced motion is on by default); **Calm**, **Gentle** or
   **Lively** bring particles and motion.
6. **Connections**: weather, Home Assistant, Discord, Codex and Claude Code, sensors and games. Everything here is
   optional and can be done later. The weather starts off: switch on **Show weather** (*Wetter anzeigen*) and then
   search for your place (the card says when it still waits for one). Home Assistant and Discord each have a folded
   step-by-step guide (**Guide: connect …**), and **Open the guide as its own page** opens a full guide page. Codex and
   Claude Code each have a card with the one next step as a button: install, sign in or try again
   ([what you need](integrations.md#connecting-codex-or-claude-code)). See [integrations](integrations.md).

   <p align="center"><img src="media/setup-connections.webp" width="80%" alt="Setup step Connections with the Home Assistant card and the opened step-by-step guide for Discord"></p>

7. **All set**: check your answers (tap one to change it), decide whether EmberDeck should **Switch views
   automatically** (off by default; for example to Gaming while a game runs), on **Start with Windows** and how
   **Updates** arrive (**Automatic** or **Manual**), then **Start dashboard**.

Your progress is saved after every step. If you skip the setup (**Set up later**), EmberDeck starts with a balanced
default dashboard. You can run the setup again at any time from **Settings → Help & info → Run setup again**; your
current dashboard is saved as a profile first.

After the setup, EmberDeck offers a short **tour** of the real interface. You can pause it and continue later in
**Help & info**. With **Phone & tablet** alone, the tour explains the window **Phone & tablet** instead (see
[Phone and tablet display](phone-and-tablet.md#first-start)); with **Both**, it adds this window after the panel's
tour.

If the installer's last page was closed without **Done**, EmberDeck asks **Support EmberDeck** once after the setup and the
tour offer: may it send the anonymous usage numbers? Nothing is preselected there, the question ends only with one of its
two answers, and nothing is sent before a yes.

## 4. Find your way around

<p align="center"><img src="media/view-overview.webp" width="80%" alt="EmberDeck Home view with clock, weather, music, hardware, PC controls and shortcuts above the menu bar"></p>

The menu bar at the bottom is always there:

| Button | What it does |
| --- | --- |
| **Views** | Switch between Home, Gaming, Media, Development, Discord and Standby |
| **Mixer** | A fader for the output, each app and the microphone: drag to set it, tap to mute |
| **AI Center** | Tasks, conversations and approvals of Codex and Claude Code (both optional) |
| **Notifications** | Notification history and do not disturb |
| **Settings** | Everything else, including **Customise layout** |

Swipe left or right to change pages, swipe down from the top edge for notifications and up from the menu bar for
the views. You can change which buttons the menu bar shows in **Settings → Menu bar**, including single PC actions
(lock, sleep, restart, shut down). The magnifier in **Settings** finds any setting.

Next: the [user guide](user-guide.md) explains widgets, editing and every setting.

## Updating

EmberDeck updates itself. It looks for a new version on GitHub every 30 minutes, downloads it in the background and
checks its signature and checksum. Once a new version is at least 30 minutes old, a card counts down 60 seconds and then
installs it (**Update now** starts at once, also earlier, **Later** waits 6 hours); during a game it waits until the
game ends. EmberDeck closes, updates in place and starts again. Your dashboards, profiles and saved connections stay. An
installation for all users asks Windows for permission each time.

Prefer to decide yourself? Choose **Manual** in **Settings → Help & info → Updates** (or switch **Install updates
automatically** off in the installer): EmberDeck still downloads the new version in the background, then shows **Update
available** at every start until you install it; **Later** hides the card until the next start. The update check itself
cannot be switched off.

You can always update by hand, too: download and run the new setup. It finds your installation and updates it in
place. After an update, EmberDeck shows **What's new** once. If it has not asked about the anonymous usage numbers
yet (for example after updating from 0.32.0), that question comes once before it; until you answer, nothing is sent.

## Uninstalling

The most complete way is **Settings → Help & info → Remove EmberDeck → Remove EmberDeck completely** (a small window
asks first and names what stays, see below). EmberDeck first takes back, for your Windows account, what it changed (the
taskbar setting, the autostart entry, the Claude Code hooks), then it starts the uninstaller. An installation for all
users asks Windows for permission. With **Also delete settings, dashboards and saved credentials**, those are removed
once EmberDeck is really gone. If you decline the Windows prompt, EmberDeck stays installed: the autostart entry and the
Claude Code hooks come back, your credentials and settings stay, and you can start EmberDeck again from the Start menu.

Windows **Settings → Apps → Installed apps → EmberDeck → Uninstall** works too. It closes a running EmberDeck first,
always removes EmberDeck's Claude Code hooks and asks whether to delete your settings, dashboards and saved
credentials as well. If you say no (or uninstall silently), they stay in `%LOCALAPPDATA%\EmberDeck` for a later
reinstall. If Windows asks for the password of another administrator account, that uninstaller works in the other
account's profile; use the way through **Help & info** then.

The [phone and tablet display](phone-and-tablet.md) (optional) leaves nothing behind either way: the pairing data of
your phones and tablets (`remote-devices.bin`) and the `tools` folder with Google's Android tools for the USB mode are
always deleted, whatever you answer about your settings. The firewall rule **EmberDeck Remote Display** goes as well;
if there is one, an installation **Just for me** asks Windows for permission to remove it, and if you decline, a
message says that the rule stays and where to remove it (it only lets devices of your private local network reach a
program that is gone).

Two things stay on purpose. The confirmation window of **Remove EmberDeck completely** names them, and so does the
uninstaller's final message when you uninstall through Windows Settings: the PawnIO driver for the CPU temperature,
if the setup installed it (other hardware tools use it too; remove it under **Settings → Apps** if you no longer need
it), and, if you unlocked FPS for your account, its membership in the Windows group *Performance Log Users*. To leave
that group, use **Computer Management → Local Users and Groups**, or run
`Remove-LocalGroupMember -SID S-1-5-32-559 -Member <your account>` in PowerShell as administrator.

Your screenshots and clips stay as well, whatever you answer: they are ordinary files in `Pictures\EmberDeck` and
`Videos\EmberDeck` or in the folders you chose. Seconds that were kept ready but never saved are gone the moment EmberDeck closes.

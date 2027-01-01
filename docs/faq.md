# Frequently asked questions

**What does EmberDeck cost?**
Nothing. EmberDeck is free and open source under the MIT License. There is no paid version, no account and no
advertising. The only data the project gets are anonymous usage numbers, which you can switch off (see **Does EmberDeck
collect data?** below).

**Do I need a touchscreen?**
No. EmberDeck is designed for small touch panels but works with mouse and keyboard on any monitor, including your
main screen if you just want to try it.

**Can I use EmberDeck without a second monitor?**
Yes. An iPhone, iPad or Android phone or tablet on the same home network can show the dashboard instead: choose
**Phone & tablet** (**Handy & Tablet**) in the installer or the setup, or later under **Settings → Display & devices →
Show EmberDeck on**. It is optional and off by default. On the PC you then pair the device and arrange what it shows, in
the window **Phone & tablet** with the device's real page in the middle. Android uses the EmberDeck app, which EmberDeck
installs once over a USB cable; it shows the dashboard full screen, keeps the screen on while
the PC is connected and afterwards runs over Wi-Fi.
iPhone and iPad use the page as a Home Screen app over Wi-Fi. By default a new device may do everything, from music to
shortcuts, PC actions and AI approvals; you can choose less in the installer, the setup, the pairing dialog or later per
device. The Wi-Fi connection is not encrypted (with rights that act on the PC, someone who can change your Wi-Fi traffic
could trigger them), an iPhone or iPad stays awake only with its own auto-lock setting, and it has not been tried on
real phones and tablets beyond one iPhone yet. See
[Phone and tablet display](phone-and-tablet.md). You can also run EmberDeck as a normal window on your main screen.

**Can I send photos from my phone to the PC?**
Yes, with a paired phone or tablet: open the menu at the bottom left and tap **Send to the PC** (**An den PC senden**). They
go straight into a folder on your PC, without a cable, a cloud or an account. EmberDeck never opens them. On your Wi-Fi they
are not encrypted, like the rest of the phone and tablet display. It has not been tried from a real phone yet. See [Sending
photos and files to the PC](phone-and-tablet.md#sending-photos-and-files-to-the-pc).

**Which screens work best?**
Small secondary panels from 7 to 10 inches, for example 1024 × 600, 1280 × 720, 1280 × 800 or 1920 × 1200, in landscape.
Wide bar displays work too. Portrait panels get their own 12 × 24 arrangement of the Home pages (see
[Portrait screens](user-guide.md#portrait-screens)).

**Is there an English interface?**
Yes. EmberDeck speaks English and German. The setup asks first (preselected from your Windows language), and you can
switch any time under **Settings → Appearance → Sprache · Language**. Other languages are welcome; see
[CONTRIBUTING.md](../CONTRIBUTING.md).

**Do I need Home Assistant, Discord, Codex or Claude Code?**
No. They are optional integrations. Without them, EmberDeck shows performance, music, audio, games, weather (if you
choose a place), shortcuts and everything else that runs on your PC. The same goes for the online services GitHub,
news feeds, market prices, Steam friends and Spotify: each is set up only if you want it, and notes, checklists, the
picture frame, drives, batteries, power plans and the sleep timer need no account at all.

**How do I connect Codex or Claude Code?**
Under **Settings → AI agents** (**Einstellungen → KI-Agenten**): the card of each agent has the next step as a button,
from installing to signing in, without a terminal. Codex works with every ChatGPT plan, the free one included; Claude Code needs
Pro, Max, Ultra, Team, Enterprise or a Console account. You sign in at OpenAI or Anthropic, EmberDeck never sees your
password. See [connecting Codex or Claude Code](integrations.md#connecting-codex-or-claude-code).

**How do I set a volume?**
Drag anywhere on the column or card, tap it to mute. It works the same in the mixer, on the **Volume** card, in the Media and
Discord views and on a phone or tablet; the number shows above your finger while you drag. See [Setting a
volume](user-guide.md#setting-a-volume).

**Can EmberDeck show the battery of my mouse or headset?**
If the device reports it: devices whose level Windows knows (Bluetooth, controllers), Logitech devices on their
receivers or by cable, and a list of Razer mice, Flydigi controllers and wireless keyboards. Devices that only their own
manufacturer software can read are listed as not readable instead of getting an invented value. EmberDeck asks receivers
rarely and only when Windows has no value, and you can switch that off. See
[hardware sensors](integrations.md#hardware-sensors).

**Does EmberDeck slow down my games?**
EmberDeck pauses particles, decorative animation and video or web wallpapers while you play and in Standby; a web
wallpaper then shows its preview picture. The motion also pauses on battery and after five minutes without input at
the PC. The design **Classic** (the default) has solid cards without glass effects; with **Glass**, a PC whose frame rate
stays low switches to simple glass by itself (**Settings → Themes** says so and offers the full glass again). Sensors are read every 2 seconds only while something shows them (otherwise
every 15 seconds for the warnings), and while the deck is hidden or the screens are off EmberDeck updates every
10 seconds. Graphics events for the FPS are only counted while a game runs or a program is in full screen. How much it
costs depends on your PC, your theme and the background (a
video wallpaper costs more than a drawn scene). If you notice an impact, choose a calm theme, keep **Reduce motion**
on in **Appearance** (the default), or use a drawn background. A systematic measurement of the effect on frame rates
has not been published yet.

**Does EmberDeck record my screen?**
Not by itself. A screenshot is taken only when you tap. Only if you switch clips on in the **Capture** widget (**Aufnahme**)
does EmberDeck keep the last seconds of a screen and the PC's sound in memory, so that a tap can save what just happened. Until
you tap, nothing is written to disk. EmberDeck uploads nothing; if your pictures or videos folder syncs with OneDrive, Windows
uploads what lies there. See [The last seconds as a
clip](user-guide.md#the-last-seconds-as-a-clip).

**Why does the view not change by itself any more?**
Since 0.20.0 the automatic view switch (for example to Gaming while a game runs) is off by default, also for existing
setups, because it surprised people. Switch it on under **Settings → Automatic modes → Switch views automatically**.

**Why does my shortcut start without asking?**
Since 0.36, what you build yourself starts at once, whatever it does, and so do the buttons of your own widgets. If you
would rather see what is about to happen, switch on **Ask every time** (**Jedes Mal fragen**) for that shortcut or button.
Buttons for locking, restarting or shutting down that you had before 0.36 go on asking until you tick **Don't ask again**
(**Nicht mehr fragen**). What comes from somebody else's file asks once, before its first start. Details:
[Shortcuts](user-guide.md#shortcuts-pc-actions-and-hotkeys).

**Where is the widget builder?**
You edit your own widgets on the dashboard now: hold a custom widget and tap **Edit widget** (**Widget bearbeiten**). Your
widgets and templates are still there. See [Your own widgets](user-guide.md#your-own-widgets).

**How do I find a setting?**
Tap the magnifier in **Settings** and type; typos and other words are fine ("ton", "theme",
"helligkeit").

**Does EmberDeck send data anywhere?**
Only for the features you use, plus a small network latency check (a ping to `1.1.1.1`, or the **Ping target** you
choose, every 5 seconds while a ping is on screen), the update check on GitHub every 30 minutes with the download of new
versions, and the anonymous usage numbers while they are switched on (see below). The complete list is in
[PRIVACY.md](PRIVACY.md).

**Does EmberDeck collect data?**
Only two things, and only while the anonymous usage numbers are switched on: a random installation ID (file `usage-id`,
not derived from your PC or account) and the version, every 30 minutes, so the project knows how many installations are in
use and which versions run. **On the last page of a new installation their box is ticked in advance; take the tick out if
you do not want them.** Nothing is sent before you press **Done**. Without a decision (after closing that page, after a
silent installation or after the update from 0.32.0) nothing is sent either, and EmberDeck asks once in the app
(**Support EmberDeck**), with nothing preselected. No names, paths, widgets, games or settings are sent, and EmberDeck
stores no IP addresses. Change it any time under **Settings → Help & info → Usage numbers**; switching it off deletes the
ID and asks the counting service to delete the entry. The community numbers shown there are fetched without any ID.
Details: [anonymous usage numbers](PRIVACY.md#anonymous-usage-numbers).

**Why does Windows warn me about the setup?**
The setup is not code-signed yet. See [SmartScreen](troubleshooting.md#windows-protected-your-pc-smartscreen) and, for
Smart App Control, [Windows security and EmberDeck](windows-security.md).

**Does EmberDeck change my Windows security settings?**
No. It only reads the state of Smart App Control and which of its own parts Windows blocks (**Settings → Security &
compatibility**). Whether you change anything in Windows Security is your decision; EmberDeck adds no exceptions.

**Why does the setup need administrator rights?**
Only for the installation *for all users*, which adds the small service that measures FPS and the CPU
temperature on Intel and AMD Ryzen processors. EmberDeck itself always runs without administrator rights. Choose **Just for me** under **Options** to
install without them.

**Can I use EmberDeck on several PCs or for several people?**
Yes. Export a profile on one PC and import it on another (**Settings → Pages & profiles**). One PC can keep
several profiles, for example one per person. Tokens and keys are never part of an export. **Leave out personal
data** (on by default) makes an export you can share: without weather location, monitor, hotkeys, program paths and
addresses of shortcuts, notes, checklists, picture folders, feed addresses, repositories, favourites, audio devices and
Home Assistant devices; switch it off for a complete backup for yourself. An import keeps this PC's panel monitor, full screen,
hotkeys, game processes and weather location, and what you allowed here (Discord text channels, refreshing the Claude limits by itself, how updates are installed).

**How do I update?**
You do not have to: EmberDeck downloads new versions in the background and installs them by itself, at the earliest 30
minutes after their release and after a 60-second countdown (with **Later**), only with a valid signature, and keeps
your dashboards and settings. If you prefer to decide yourself, choose **Manual** under **Settings → Help & info →
Updates**: EmberDeck then reminds you at every start, and a phone or tablet with the right **PC actions** offers
**Install now**. The update check cannot be switched off. You can also run the setup of the new version by hand.

**What do I lose if I go back from 0.37 to 0.36.1?**
Nothing. Your pages, cards, settings and paired devices stay. The views, the volumes and the AI Center look as they did before.
What 0.36.1 does not know, it leaves alone: the glass has its normal strength again, and the media card offers every music app,
has no buttons for 5 seconds and shows its **Visualizer** only if you ever chose a look for it. Back in 0.37, your choices count again. At its first start 0.36.1 says that a newer version
saved the profile and that settings may be lost; here none are. What 0.37 fixed is open again, also for approvals. If updates are
**Automatic**, 0.36.1 soon installs the newer version by itself: choose **Manual** first, under **Settings → Help & info →
Updates**.

**What do I lose if I go back from 0.36 to 0.35.3?**
Dashboards and settings stay, but 0.35.3 takes out for good what it does not know: the cards **HDR**, **Capture** and **From
your phone**, shortcuts with a new kind of step, and cards with a button that takes a screenshot. Export your profile first
(**Settings → Pages & profiles**, with **Leave out personal data** switched off); back in 0.36 you can import it again. Details
are in [BUGS.md](../BUGS.md).

**Does it work on ARM, Linux or macOS?**
No. EmberDeck is a Windows application for 64-bit x64 PCs and uses Windows interfaces for audio, media, sensors and
windows. On Windows on ARM the setup stops with a message instead of installing an x64 copy that would run only partly
(no CPU temperature driver there, the rest untested).

**Can I use EmberDeck without administrator rights?**
Yes: choose **Just for me** under **Options** in the setup. EmberDeck then installs to your user folder; only the
CPU temperature is not available, and FPS need a one-time unlock. There is no portable version.

**How can I help?**
Report bugs and ideas as issues, help with testing on different panels, or contribute code: see
[CONTRIBUTING.md](../CONTRIBUTING.md).

**Where can I ask questions or show my setup?**
In the optional [EmberDeck community on Discord](https://discord.gg/T2rCt2Tjvh) (English and German): help forum,
bug reports, feature requests with voting, setup showcase and a Beta Lab for test builds. In the app, the link is
under **Settings → Help & info → Community**. You do not need Discord to use EmberDeck or to report problems; GitHub
issues work the same.

**Why does EmberDeck show a card about Discord?**
It offers the community server once, a few days after the setup, and one last time two weeks after **Later**.
**I'm already in** or **Go to the Discord server** ends it for good. With the optional Discord connection, EmberDeck
sees on your PC that you are already a member and never shows it. Details: [user guide](user-guide.md#community).

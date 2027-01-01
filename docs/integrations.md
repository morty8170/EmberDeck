# Optional integrations

EmberDeck works without any of these. Each integration can be set up and removed at any time, and widgets that need
a missing integration say so instead of showing invented values. None of them contacts an online service before you
set it up or switch it on. During the first-run setup, presets replace such
widgets with a fitting alternative.

**Settings → Help & info → Check connections** shows the
state of each integration, with a direct way to the fix for Home Assistant, weather, Discord and FPS.

**Guides in the app:** Home Assistant and Discord have an optional step-by-step guide in EmberDeck that stays folded
until you open it (**Guide: connect Home Assistant**, **Guide: connect Discord**). You find it in the first-run setup
(step **Connections**), under **Settings → Home Assistant**, under **Settings → Integrations** and in the settings of
the **Home switches** widget. Widgets without their connection lead there with **Set up** or **Guide and setup**.
**Full guide in the browser** opens this page, or its [German version](integrations.de.md) when the interface is
German.

- [Home Assistant](#home-assistant)
- [Weather](#weather)
- [Discord](#discord)
- [AI coding agents: Codex and Claude Code](#ai-coding-agents-codex-and-claude-code)
- [Games and FPS](#games-and-fps)
- [Hardware sensors](#hardware-sensors)
- [GitHub](#github)
- [News feeds](#news-feeds)
- [Market prices](#market-prices)
- [Steam friends](#steam-friends)
- [Spotify](#spotify)

The online services from **GitHub** onwards are set up under **Settings → Integrations → Online services
(optional)**. Each card shows its state, has a link to the page where you create the key, a **Save and check** button
and **Remove** or **Disconnect and delete** (both ask first, because the key is then gone from this PC). Keys and
tokens are stored in the Windows Credential Manager, never in the profile, a backup or an export.

## Home Assistant

**What you get:** switch lights, plugs, fans, scenes and scripts with the **Home switches** widget, see your next
appointments in the **Calendar** widget and Standby view, and receive household notifications on the panel.
EmberDeck connects only to your own Home Assistant in your network; it never changes your automations.

**You need:** the address of your Home Assistant (for example `http://homeassistant.local:8123`) and a
*long-lived access token*.

1. In Home Assistant, open your user profile → **Security** → **Long-lived access tokens** → **Create token**. Give it
   a name such as "EmberDeck" and copy the token.
2. In EmberDeck open **Settings → Home Assistant**, switch on **Connect Home Assistant**, enter the address, paste
   the token and choose **Save connection**. In the first-run setup, the address, the token and **Connect** are
   enough. **Send test notification** checks the way back: it runs the script `emberdeck_test` in Home Assistant,
   which fires EmberDeck's event (see below). If the script does not exist yet, EmberDeck says so and shows it to copy.
3. Add a **Home switches** widget and pick its entities in the widget's settings.

**Finer control:** a long press on a light or fan in **Home switches** opens its finer controls: brightness, colour
temperature or speed. Covers (blinds, shutters), thermostats and media players open them with a tap: open, stop, close
and position; target temperature and mode; play/pause, skip and volume. EmberDeck offers only what Home Assistant
reports for the device (supported features, temperature range and step, modes) and checks every value again before it
calls Home Assistant; an empty value is refused instead of becoming 0. Garage doors, gates and doors (covers with that
device class), locks and alarm panels are never offered. Room groups from Home Assistant areas are not built yet.

**Security:**

- The token is encrypted with Windows DPAPI for your Windows account and bound to the address. If you change the
  address later, the token is not sent to the new one.
- `https://` addresses are preferred. Plain `http://` works only for local network addresses (private IP addresses, short
  names and names ending in `.local`, `.lan`, `.home.arpa`, `.internal`, `.localdomain` or `.fritz.box`; EmberDeck warns
  you); public `http://` addresses are refused.
- **Own (self-signed) certificate:** Windows does not trust it, so the connection reports *Certificate not trusted*.
  Under **Settings → Home Assistant**, **Check certificate** shows the certificate's SHA-256 fingerprint. Compare it
  with the one your browser shows for Home Assistant (padlock icon) and choose **Trust this certificate** only if it
  matches exactly. EmberDeck then accepts exactly this certificate for exactly this address; a new certificate (for
  example after a renewal) is refused with *The certificate has changed* until you confirm it again. **Remove
  confirmation** undoes it. Certificates Windows trusts need no confirmation.
- **Delete token and disconnect** removes the token from your PC. To revoke it
  completely, also delete it in Home Assistant.

**Notifications from Home Assistant:** let an automation fire the event `emberdeck_notification`:

```yaml
actions:
  - event: emberdeck_notification
    event_data:
      tag: washer            # same tag = replaces the previous notification
      title: Washing machine finished
      message: The programme is done.
      priority: normal       # or "high"
```

Send `tag` with `clear: true` to remove that notification again. EmberDeck can also report every state change of
entities you list in **Settings → Home Assistant** (one entity ID per line).

**Token role:** Home Assistant lets only administrators subscribe to a custom event such as `emberdeck_notification`.
With the token of a user without administrator rights, switches, calendars, state rules and the listed entities work
as usual, but notifications from your automations do not arrive; EmberDeck then stays connected and shows the
notification *Notifications from Home Assistant not subscribed* once. For those notifications, create the token as an
administrator user.

EmberDeck follows only the entities it uses live (switches, scenes, scripts, calendars, the listed entities and the
entities of state rules), so busy sensors elsewhere in Home Assistant cost nothing. Of the switches, only those your
widgets show (and the calendars) go to the dashboard with each change, at most four times a second; the entity
pickers list all of them. Entities added in Home Assistant
later appear after the next connection (for example **Save** in the settings).

**Test script** for **Send test notification**:

```yaml
# scripts.yaml (or a new script with the ID emberdeck_test, everything from "alias" on)
emberdeck_test:
  alias: EmberDeck test
  sequence:
    - event: emberdeck_notification
      event_data:
        tag: emberdeck_test
        title: EmberDeck
        message: Test from Home Assistant
```

**Common problems:** wrong address or port, a token from another user or one that was deleted, Home Assistant only
reachable through a VPN or reverse proxy, a certificate Windows does not trust. The status in the settings names the
cause (address not found, connection refused, certificate not trusted, time-out, token invalid). See [troubleshooting](troubleshooting.md#home-assistant-is-not-reachable).

## Weather

**What you get:** current conditions, the next hours and the coming days in the **Weather** widget and the Standby
view, on a phone or tablet after a tap on the card also the chance of rain and what the temperature feels like, and
sunrise and sunset for the clock's [day arc](user-guide.md#clock-designs) (all from the same request). Data from
[Open-Meteo](https://open-meteo.com/) (CC BY 4.0), free for non-commercial use; no account or key.

**Set up:** **Settings → Weather** (or the step **Connections** of the first-run setup): switch on **Show weather**
(*Wetter anzeigen*) first; the place search and the unit (Celsius or Fahrenheit) appear after it, in the settings also
the coordinates. Choosing a place never switches the weather on by itself. The switch says what is on: off (with the
place that comes back when you switch it on), on for a place, or still waiting for a place. Switching it off keeps the
place. Until a place is set, EmberDeck makes no weather requests. Only the chosen place or its coordinates are sent to
Open-Meteo.

When a refresh fails, the widget keeps the last weather with its time ("As of 14:05 · update failed") for up to three
hours, then it says **Weather not reachable**. EmberDeck asks again after a few seconds, then less often, at least every
five minutes. Phones and tablets show the weather the PC already has at once; newer weather follows a moment later.
Cards too small for the source line name it as a tooltip.

## Discord

**What you get:** the **Discord** view, arranged like Discord itself. On a portrait screen the call stands on top and the rest below it.

- **Channels** (**Kanäle**): first the server of your call with all its voice channels, then your favourites and the channels you used
  last on other servers, with the people below each of them. A tap joins a channel or changes to it. If Discord does not say who is
  there, the row offers **Join** (**Beitreten**) or **Switch** (**Wechseln**) and never claims that it is empty. EmberDeck asks for
  twelve channels at most every ten seconds. On a server with more they take turns, the ones you see and those with people in them more
  often, so a row further down can take a minute until it shows who is there. Outside a call your channels are also large in the middle.
- **The call,** with the server's logo and name and the time: everybody is a large round face, with a green ring while they speak.
  **Tap a face** to mute that person for you, tap again to hear them. This counts only in your Discord, exactly like the right-click menu
  there; nobody else hears a difference. Your own face is your microphone. How loud somebody is for you is set in Discord itself, and
  EmberDeck leaves that as it is.
- **The chat,** once you switched on your [text channels](#text-channels); the volumes of the most important programs then lie below the
  faces. Until then the audio mixer, what plays and two keys stand there: **Do not disturb** (**Nicht stören**) and the last
  30 seconds as a clip, if the PC keeps them, else **Screenshot**.
- **The large key** at the bottom is your microphone. It says **Mic on** (**Mikro an**) only when the others can really hear
  you: if Discord, Discord's sound, the server or Windows mutes you, it says **Muted** (**Stumm**) and why, and one tap
  lifts exactly that. If EmberDeck cannot tell which microphone Discord uses, and not all of them are in the same state,
  it says **On in Discord** (**In Discord an**) and claims nothing about Windows. Beside it are **Deafen** (**Ton aus**) and, apart from the microphone, **Leave** (**Verlassen**); the
  message after leaving offers **Rejoin** (**Wieder beitreten**).
- **All servers** (**Alle Server**) opens the window **Discord**, during a call also a tap on its name in the widget: every
  server with its voice channels, the star that keeps a channel as a favourite (at most 12; the star
  beside a favourite takes it away again, also when its channel or server is gone), and how loud your microphone and
  Discord itself are. If Discord does not name the servers, it says so and offers **Try again**
  (**Erneut versuchen**).

The widget shows the same in the size it has: the people of the call as round faces (a tap mutes them for you), outside a call the
channels with who is in them.

Discord only lets applications that it has approved, or their own developers, use its local interface. That is why
you create your own (free) Discord application once:

1. Sign in to the [Discord Developer Portal](https://discord.com/developers/applications) **with the same account
   you use in the Discord desktop app**, and choose **New Application**.
2. Under **OAuth2**, copy the **Client ID** and reset/copy the **Client Secret**.
3. In EmberDeck open **Settings → Integrations → Discord application**, paste both and choose
   **Connect Discord**. In the first-run setup, the fields appear when you open the guide on the Discord card.
4. Keep the Discord desktop app running; EmberDeck connects to it on your PC within a few seconds, without a
   restart. Afterwards Discord reports changes (channel, members, speaking, mute and deafen) by itself; EmberDeck
   checks again every 30 seconds while something shows Discord, and at once when a Discord widget, the Discord view or
   these settings open.

The call time counts from the moment you join, whatever EmberDeck shows. Discord does not say since when you are in a
call: one that was already going on when EmberDeck started counts from then.

**Guide and setup** on the Discord widget opens a guide page with these steps, the fields and the live status.

> [!NOTE]
> Using your own application for your own account is a common way to reach Discord's local interface, but Discord
> officially reserves it for approved applications and may suspend an application. The Developer Portal then shows the
> reason and how to appeal. EmberDeck only asks Discord for one access token for your application and then talks to the
> Discord app on your PC; it sends no messages and uses no bot.

**Security:** the Client ID and secret are stored in the Windows Credential Manager. EmberDeck talks to Discord only
through Discord's local connection on your PC (it checks that it belongs to your Windows account) and to
`discord.com` to get its access token, and only while the Discord app is running. It never uses a personal Discord
token, and nothing is sent to other services. If Discord keeps refusing the application, EmberDeck waits longer
between attempts (up to 10 minutes); saving the connection again tries at once. **Remove** deletes the stored
application; you can also delete the application in the Developer Portal.

**Limits:** without an application, EmberDeck can open Discord but shows no voice state. (If the game launcher
*Console* is installed and has its own Discord application stored in Windows, EmberDeck uses that one until you enter
yours.) Screen sharing ("Go Live")
cannot be controlled through Discord's interface. The volume of your microphone and of Discord itself, and muting a person for you, use
the voice permission EmberDeck already asks for (no new consent), but they are further writing use of an application Discord has
not approved (see the note above).

**On a phone or tablet** (optional [phone and tablet display](phone-and-tablet.md#rights-and-privacy)): with the data
area **Discord voice channel** the Discord card shows the voice channel, and with the right **Control Discord**
(**Discord bedienen**) it switches the PC's microphone and sound, leaves the call and joins a voice channel: one of your
favourites or any voice channel of your servers, which you look up on the device and can save as a favourite there too. The
view **Discord** on the device is the PC's page: the call with its round faces, the channels with the people in them, and the large key; on
a phone one at a time, behind the tabs **Call** (**Gespräch**) and **Channels** (**Kanäle**), on a tablet all at once, with the mixer and
what plays. Text channels and streams stay on the PC. You tap yourself to mute the PC's microphone and another person
to mute them for you on the PC (the others hear no difference), and after
leaving, **Rejoin** (**Wieder beitreten**) joins the same
call again within 60 seconds ([direct controls](phone-and-tablet.md#direct-controls)). The PC shows no notification for
it; each action leaves a line in the local log.

### Streams on the panel

Discord does not hand streams to other programs, but a stream can be popped out into its own window, and EmberDeck can
move that window:

1. In Discord, open the stream and choose **Pop out** at the top right.
2. In EmberDeck's Discord view, tap **Stream** in the line of the call, or open the tab **Stream** of the Discord window, and pick the
   new window. On the dashboard's monitor it lies over EmberDeck and leaves the menu bar free; on any other monitor it fills that monitor. Minimised or
   maximised windows are restored first.
3. **Put stream back** (bottom left while a stream lies over the dashboard, or in the same dialog) returns the window to
   where it was. Closing EmberDeck does this too.

EmberDeck only moves the window; it reads no Discord tokens and does not touch the stream itself. Moving a window can
take the focus from a game.

### Text channels

**What you get (optional):** switch on **Settings → Integrations → Discord text channels → Show text channels in
EmberDeck**, or tap **Turn on chat** (**Chat einschalten**) in the Discord view. The **Chat** then stands beside the call, on a small screen
behind a tab, and the Discord window has a tab **Chat**: the latest messages of the chosen channel and new ones
live. The line above them with the channel's name leads to your other servers and text channels, and the star there pins one; mentions arrive as notifications. Right after switching it on, Discord signs in again with the reading
permission; EmberDeck asks for a list again by itself if that first request fails, and **Try again** reloads channels.

- **Reading only.** Discord's local interface has no way to send messages for applications like yours, so EmberDeck
  never writes. **Reply in Discord** opens the channel in the Discord app.
- Discord only allows reading messages (`messages.read`) for applications whose developer or **tester** you are. If
  Discord refuses, the window says so instead of showing an empty list. Discord's rules for this scope can change.
- Switching the option on asks Discord once more for permission; switching it off goes back to the voice-only access.
- Nothing is stored: messages are shown while the window is open and are not saved, logged or sent anywhere.

## AI coding agents: Codex and Claude Code

**What you get:** the [**Development** view](user-guide.md#development-view), the **AI Center** and **Usage limits** widgets and
the **AI Center** window: give tasks and follow them ([how it works](user-guide.md#ai-center)), approvals for commands
and file changes on the panel, and the usage periods your plan has (for example 5 hours and a week) with their reset
times. Useful if you work with these tools; everyone else can ignore them.

Both are optional, and one of them is enough. **You need** the program and an account of its maker:

| | Program | Account |
| --- | --- | --- |
| **Codex** | from OpenAI | Any ChatGPT plan, the free one included |
| **Claude Code** | from Anthropic | Claude Pro, Max, Ultra, Team or Enterprise, or an Anthropic Console account; the free Claude plan is not enough |

### Connecting Codex or Claude Code

Open **Settings → AI agents** (**Einstellungen → KI-Agenten**). Each agent has a card with its state and the one next
step as a button; no terminal is needed. The first setup shows the same cards in its step **Connections** if you chose
AI there, and **Set up** on an agent's card or in **Help & info** leads to this place as well.

1. **Not installed:** choose **Install Codex** or **Install Claude Code**. A window of Windows' own package manager
   (winget) opens and installs the official package (`OpenAI.Codex` or `Anthropic.ClaudeCode`). Answer its questions
   there and press a key when it has finished. If the program is on this PC already, choose **Already there? Look
   again**. If Windows has no package manager, the card says how to get it ("App Installer" from the Microsoft Store);
   you can also install the program the way its maker describes it.
2. **Not signed in:**
   - **Codex:** **Sign in with ChatGPT** opens OpenAI's page in your browser. **Use a code instead** shows a one-time
     code with **Copy code**; enter it only on the page that opens, never in a chat or an e-mail. ChatGPT has to allow
     signing in with a device code (in its security settings).
   - **Claude Code:** **Sign in to Claude Code** opens a window of Claude Code, which opens the sign-in page in your
     browser. The Claude desktop app and Claude Code do not share their sign-in, so this is needed even if the desktop
     app is signed in.
3. **Ready:** the card changes by itself. **Open AI Center** leads to your first task.

The sign-in belongs to OpenAI or Anthropic: EmberDeck starts it when you ask for it and never sees or stores a password,
key or token. It starts the unchanged original programs and sets up no paid API connections. A Codex that is signed in
with an API key or another provider shows **Not signed in to ChatGPT** and gets no tasks from EmberDeck, because each
one could cost money.

If the installation or the sign-in does not work, see
[troubleshooting](troubleshooting.md#codex-or-claude-code-is-not-ready).

### Using them

**Claude in the terminal and editor (optional):** **Show conversations here** (**Settings → AI agents**) shows the state
and the last answer of Claude sessions you run in a terminal, an editor or the desktop app. It adds
EmberDeck's hooks and, if you have none yet, a status line to `%USERPROFILE%\.claude\settings.json`. Your previous
file is backed up and your own settings, hooks and plug-ins stay. Switching it off
removes only EmberDeck's entries. Uninstalling EmberDeck always removes them as well (also when you keep your data);
after a reinstall, switch it on again.

**Approvals:** when a task started from EmberDeck wants to run a command or change files, the panel shows exactly what
will happen. If you decide later, **AI Center** in the menu bar turns into **Approval waiting** until you do, and a tap on
it opens the request again; nothing else on the panel moves. In a menu bar without it, **Notifications** does the same. With a window open, the same notice stands in the window's
head line. It is left out only while a card or the AI Center on the screen offers the same request with a button of its
own. When the panel or the phone is turned while a request is open, the approving buttons wait for a moment again.
**View in the AI Center** in the dialog on the PC opens the conversation the request belongs to; that is no answer,
the request goes on waiting. Nothing is ever approved automatically. For tasks EmberDeck runs in the background, a
lost connection, no answer within 9 minutes, a closed EmberDeck or a request it cannot handle declines the request, so
Claude Code does not fall back to rules in your own Claude settings. For a task started in the Claude terminal,
EmberDeck gives no decision in these cases and Claude asks in the terminal itself. When the request is answered or
cancelled elsewhere (for example in the terminal), the card on the panel goes at once, together with its notification.
An answer that can no longer reach Claude is reported as failed; the request then stays for about 10 minutes as
**Outcome unclear** (**Ausgang unklar**). The terminal start passes your task to Claude Code directly (at most 30,000
characters; longer tasks run without the terminal), and closing the terminal ends the session on the panel. EmberDeck
starts its scripts with `-ExecutionPolicy Bypass`, so they also run on Windows' default execution policy; a policy
enforced by Group Policy still takes precedence.

**Claude's multiple-choice questions:** when Claude asks you to choose (for example "Which framework?" with a few
options), the approval window shows **Claude is asking a question** with every question, its short label, all options
and their descriptions, and whether one answer (**Choose one answer**) or several (**Several answers possible**) fit.
**Send answer** becomes available once every question has a choice and passes the chosen options to Claude. For a task
EmberDeck runs in the background, **Decline** tells Claude that the question stays unanswered; for a task in the Claude
terminal (and for external sessions, see below) **Answer in the terminal** leaves the question to Claude's own dialog.
A custom answer ("Other") is only possible in the terminal or IDE. Without an answer the same rules apply as for
approvals.

**What Codex asks for:** Codex tasks run in Codex's "ask when needed" mode with write access to the project folder.
Codex then runs commands inside the project folder in its own sandbox **without asking**, and only asks for approval
when a command needs more (network access, writing outside the project). How strictly that sandbox works on your
Windows version is up to Codex. Requests EmberDeck does not support (for example extra permissions) are declined and
shown as a notification. When Codex reports that a request was settled elsewhere, its card goes at once.
File approvals show the changed lines (old in red, new in green) above the full details; files without a readable
preview are listed with a note, and from 21 files on the rest is counted ("… 5 more files, only in the details").

**Codex retries:** when Codex reports an error it will retry itself, the task stays **running** and the error is only
shown as a hint; EmberDeck never pauses the Codex app server while a turn is still open or an agent that a task started is still at work.

**When EmberDeck checks the agents:** on start, when you open the **AI Center**, on **Refresh**, and every minute only
while an **AI Center** or **Usage limits** widget, the **Development** view or the AI Center window is on screen or a
task you started from EmberDeck is running. Otherwise no Codex or Claude Code process runs in the background. The Claude sign-in state is
asked at most every 20 minutes (every 5 minutes while nobody is signed in, and at once after an error); a CLI that hangs
is ended after 15 seconds. EmberDeck finds both programs where their own installers, npm and Windows' package manager
(winget) put them, also when they were installed while EmberDeck runs; it starts the `codex.exe` or `claude.exe` inside
an npm package, never the `.cmd` shim.

**Usage refresh (optional, off by default):** Claude usage values arrive with every task EmberDeck runs and with the
status line, and **Refresh now** (**Settings → AI agents**, beside the time of the last values) reads them through a
minimal request (".", small model, no tools). With **Refresh the limits automatically** EmberDeck sends that request
every 15 minutes while a limits or agent widget, the **Development** view or the AI Center is open. Each such request
counts against your Claude plan (about 1,600 tokens). While it is off, the **Usage limits** widget
says so next to the time of the last values ("As of 14:05 · automatic refresh off"; narrow cards: **Auto refresh
off**), and that line opens the switch in the settings. Version 0.26.0 switched the automatic refresh off
without saying so; profiles from before get a one-time card about it (**Keep off** or **Refresh automatically**) once
Claude Code is signed in. Values older than their usual refresh interval are dimmed and show their time ("As of
14:05"), in the widgets, the AI Center and the **Development** view alike.

**Pace forecast:** each usage window also shows whether it lasts until its reset at the current pace: **Lasts until
reset**, **Tight until reset** or **Full in ~1 h 20 min**. EmberDeck works this out from the share already used and
the time elapsed in the window, with the values it already has (no extra requests). The cards say it only when it gets
tight; the details always do. It is a straight-line estimate: in the first 5 % of a window there is no forecast, and values older than 30 minutes are marked "forecast uncertain".

**Notifications of observed sessions:** a finished answer in a Claude session you run outside EmberDeck becomes a
notification only after a turn of a minute or longer; **Notify me about every answer** (**Settings → AI agents**)
reports every one. While agents of the session still work in the background, the end is reported only once they are done. Questions and
errors are always reported. A question leaves the
list with your next prompt or at the end of the turn or session, a limit notice when the limit resets, a finished answer
or an error once you have read it, after 24 hours at the latest.

**Approvals of external Claude sessions (optional, off by default):** with **Answer approvals here**
(**Settings → AI agents**; needs **Show conversations here**) a Claude session you started yourself in a
terminal or an IDE asks on the panel too when it wants permission. Anyone standing in front of the panel can then
answer. Switching it on asks once more and adds one hook
to your Claude settings (switching it off takes it out again); it applies to Claude sessions started afterwards.
The approval shows **External Claude session (terminal or IDE)** with the session, the project folder and the full
command; invisible or direction-changing characters are marked as ⟦U+…⟧. You can only **Allow** once or **Decline**,
never "always"; tools that can change something need a second tap (**Really allow?**). Multiple-choice questions of
these sessions can be answered on the panel as well. If you do not decide within 2 minutes, answer in the terminal, or
EmberDeck is closed, EmberDeck gives no answer and Claude asks in its own dialog as usual. Requests larger than 256 KB
stay in the terminal.

**Limits:** Claude desktop does not provide usage data itself; the values come from the CLI. Without the option above,
approvals of sessions you started outside EmberDeck are shown but answered in the original session, and their
multiple-choice questions only show that Claude is waiting. Answering questions on the panel follows Claude Code's
documented hooks but has not been tried with a real Claude session yet (see [BUGS.md](../BUGS.md)). Codex sessions
started outside EmberDeck cannot be answered on the panel (Codex offers no way to do that).

**On a phone or tablet** (optional [phone and tablet display](phone-and-tablet.md#rights-and-privacy)): the data area
**AI agents** shows whether an agent works, waits or rests and since when, its usage limits and, in the **Development** view,
its last hour; never which task, project or folder. With the right **AI approvals**
(**KI-Freigaben**) the agents card also offers **Decline** and **Allow** for open requests: **Allow** only for commands,
web pages and searches the device shows completely and only while the PC is unlocked; file changes, other tools,
questions and "allow for this session" stay on the PC. The PC shows no notification for an answer from a device; it leaves a line in the local log. Over
Wi-Fi the commands and paths of the requests travel unencrypted; the USB cable with the EmberDeck app is the safest
way.

## Games and FPS

**What you get:** the **Gaming** view and **Games** widget with your installed games, the running game,
FPS with 1 % and 0.1 % lows and frame time, the frame rate of the last ten minutes as a line and, in the hardware details of
the graphics card, of the last hour.

- **Library:** installed games from Steam, Epic Games, GOG, EA app, Ubisoft Connect, Battle.net and Rockstar Games
  appear automatically and can be started with a tap. Games without a launcher come from the Windows games list (the
  one Game Bar keeps). **Library** in the Gaming view or on the **Games** widget opens the **Game library**: search,
  filter (installed, available, favourites, hidden), sort (last played, name, launcher), **Group by
  launcher**, favourites, **Rename or hide** and **Read the library again**. A game that is listed twice (for example
  by its launcher and by Windows) is shown once. Epic Games: both the new per-user launcher (December 2026) and the
  classic one are read from their local files; games start through the launcher. The launcher files are read again
  every 20 minutes, when a game ends and after you start one here; **Read the library again** shows a newly installed
  game at once.
- **Games EmberDeck does not find:** **Add a game yourself** → **Choose EXE**, or **Search folder** to look through one
  folder you pick, once. EmberDeck never searches your drives by itself.
- **Not installed games:** with the optional Steam Web API key (see [Steam friends](#steam-friends)), the library also
  lists Steam games you own but have not installed, with **Install** (opens Steam's own install dialog). Other
  launchers do not offer this to other programs.
- **Running games** are also detected from Ubisoft Connect, the Windows games list (Battle.net, EA app, Xbox and
  others), typical game folders and unknown full-screen programs, also with anti-cheat. Browsers, video players and
  Wallpaper Engine are left out. You can add process names in **Settings → Automatic modes**.
- **FPS** come from Windows graphics events. With the installation **for all users**, the EmberDeck service measures
  them for every account. With **just for me**, unlock FPS once (**Enable** in the setup, Help & info or the
  Gaming view); it takes effect after you sign in to Windows again. EmberDeck first explains what happens: after
  **Ask Windows** and the Windows permission prompt, your account joins the Windows group *Performance Log Users*,
  which may record Windows performance data and event traces. EmberDeck checks that the account really joined and says
  so (or why not). The membership stays after uninstalling; remove it with
  `Remove-LocalGroupMember -SID S-1-5-32-559 -Member <your account>` in PowerShell as administrator, or in Computer
  Management.
- **Artwork:** Steam games use the pictures in Steam's local cache, then Steam's public images. Games from the Epic Games
  launcher use the official cover and wide picture that the launcher names in its own files; they come from Epic's picture
  servers, once per game. GOG games use the pictures that GOG Galaxy keeps on this PC. The other launchers offer no such
  source, so their games need SteamGridDB. A game without any cover shows its program's symbol and its name. An installed
  Unreal Engine is not listed as a game; if you want it there, add its EXE yourself. With an optional free
  [SteamGridDB](https://www.steamgriddb.com/) API key (**Settings → Integrations**, or the guide page
  **Guide: game covers from SteamGridDB**) EmberDeck fetches covers and wide artwork for more games: sign in on
  steamgriddb.com with Steam, create a key under **Profile → Preferences → API** and paste it. The key is stored in the
  Windows Credential Manager. SteamGridDB has to know the game by the same title; if it does not, EmberDeck tries the title
  without its subtitle and takes it only when exactly one game has that name. With your key, SteamGridDB learns the titles of games from other launchers (and their
  SteamGridDB IDs), and the app IDs of Steam games only when Steam itself has no picture for them. Pictures that were
  found stay on this PC and are not asked for again.

## Hardware sensors

EmberDeck reads load and temperatures through Windows and [LibreHardwareMonitor](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor).

- **CPU package temperature** works on **Intel processors** and on **AMD processors from Zen** (Ryzen, Threadripper,
  EPYC; family 17h and later) with the installation for all users: the EmberDeck service reads it through the PawnIO
  driver, on AMD from the same temperature register that Linux (`k10temp`) and LibreHardwareMonitor use. On the first
  Ryzen 1000/2000 X models and Threadripper 1000/2000 the known offset is removed, so the value is the die temperature.
  AMD support is new and not yet tried on a real AMD processor; please report wrong values. If the driver is missing,
  the setup downloads the official signed version (2.2.0) and checks it; this is on by default, and you can switch it
  off under **Options** (**Optionen**). The driver stays installed when you remove EmberDeck because other hardware
  tools use it too.
- On older AMD processors (before Zen) and with the installation just for me, the CPU temperature is shown as unavailable, with the
  reason in **Settings → Sensor status**.
- A value no running processor can have (below 1 °C or above 125 °C, for example the 0 °C a sensor read without the
  driver gives) is shown as unavailable too, never as a temperature. On AMD the die temperature is shown: **Core
  (Tctl/Tdie)** on models without an offset (all from Zen 2 on), **Core (Tdie)** on the first X models (their **Core
  (Tctl)** is 10-27 °C higher), otherwise the hottest CCD.
- GPU load, temperature and memory depend on the graphics driver (AMD, NVIDIA and Intel are read without
  administrator rights). Values that are not available stay empty. If the PC has an integrated GPU next to a graphics
  card, the hardware widgets show the graphics card (the adapter with the most video memory); any other adapter can be
  picked in the widget's settings.
- **Top programs** in the [hardware detail views](user-guide.md#hardware-details-and-speed-test): processor share and
  memory (private working set) come from Windows' process list, graphics load and video memory per program from
  Windows' performance counters "GPU Engine" and "GPU Process Memory" (as in the Task Manager), all without
  administrator rights and only while such a view is open. Graphics drivers without these counters (some older
  drivers, virtual machines) give no graphics values per program; the list says so. Network traffic per program is not
  shown (it needs administrator rights).
- **Not read:** mainboard sensors (CPU and case fans, voltages, mainboard temperatures). Reading them needs a kernel driver in the app itself, and
  EmberDeck runs without one (only the optional service reads the CPU package temperature). Without administrator
  rights many CPU clock and core temperature sensors also stay empty; the sensor choice marks them with "no value". The
  processor's average clock and fastest core then come from Windows' own performance counter.
- **FPS** come from the graphics events of Windows (DXGI, Direct3D 9 and the kernel graphics driver, the same events
  PresentMon reads), so they work the same with AMD, NVIDIA and Intel graphics. EmberDeck listens to them only while a
  game runs (all three) or a program covers its screen in the foreground (only the kernel's events, enough to notice
  an unknown full-screen game, which is therefore detected a few seconds after it starts); otherwise it counts none.
- **Drives:** usage, type (NVMe, SSD, HDD, USB), model and health come from Windows (storage management and
  performance counters), read and write speed from Windows' disk counters. Temperature and remaining life come from
  Windows, too, without administrator rights: NVMe drives report both, SATA drives their temperature on Windows 11. On
  Windows 10, SATA drives need EmberDeck started as administrator. EmberDeck opens a drive without any access right and
  reads neither its contents nor its serial number. It does not wake a sleeping drive, and asks a hard disk again only
  after something else used it. When no drive has a temperature, the widget says why. Drives are only read while a
  **Drives** widget or a built widget with drive values is visible; without one, the drive sensors are read once a
  minute for the temperature warnings.
- **Batteries of wireless devices:** EmberDeck shows a battery level only where the device really reports one. First it
  reads what Windows knows: Bluetooth devices, Xbox and other controllers, other wireless devices whose driver tells
  Windows a level, and the battery of the PC itself. Only where Windows has no value does it ask these devices
  themselves:
  - **Logitech** devices on LIGHTSPEED, Unifying or Bolt receivers and by cable (HID++ protocol). Older devices and some
    headsets only report a voltage; their level is an estimate, marked with ≈.
  - **Razer** mice on a fixed list (Mamba Wireless, Viper Ultimate, Viper V2 Pro, DeathAdder V2 Pro and V3 Pro, Basilisk X
    HyperSpeed, Basilisk Ultimate, Basilisk V3 Pro, Naga Pro); a value counts only when two readings agree. Not tried with
    a real Razer mouse yet.
  - **Flydigi** controllers Vader 5 Pro, Apex 5 and Apex 6. They report steps of 20 or 10 percent, so the level is marked
    with ≈.
  - **Some wireless keyboards** of several brands that use the same kind of 2.4 GHz receiver; EmberDeck knows them by the
    receiver's USB id and lists them as **2.4 GHz**. While charging they report no percentage.

  The Razer, Flydigi and keyboard queries follow community descriptions of the protocols, not the makers' documents. They
  only read the battery and change no setting of the device. A receiver is asked every 5 minutes while a battery card is
  shown and every 30 minutes for the low-battery notice; a silent device is asked again a minute later, after three misses
  in a row only after 15 minutes, or sooner once you are back at the PC. **Ask wireless receivers for battery levels**
  (**Akkustand von Funkempfängern abfragen**) in the widget's settings turns all of these queries off; values Windows knows
  stay. Other devices with their own protocol (for example other Razer devices, Corsair or SteelSeries devices, and some
  Logitech headsets) are listed as *Found, but not readable*, never with an invented value.
- **Power plans** are read and switched through Windows' power management functions (the same as **Control Panel →
  Power Options**). Plans you create there appear automatically; EmberDeck does not create, change or delete plans.

## GitHub

**What you get:** the **GitHub** widget for any repositories: stars, forks, watchers, open issues and pull requests,
the latest release, downloads per version and in total, the latest commits and the state of GitHub Actions. A tap
opens the details with **Overview**, **Issues**, **Pull Requests**, **Releases** and **Builds**. A new widget starts
with EmberDeck's own repository; **+** (**Add repository**) on the card adds more, as `owner/name` or a GitHub link.
**Report a bug or request a feature** in **Settings → Help & info** uses the same connection for EmberDeck itself.

**Without an account:** public repositories work without signing in. GitHub then allows 60 requests per hour for
your internet connection; EmberDeck caches answers, refreshes at the interval you choose (at least every 5 minutes)
and shows the remaining requests and the reset time. When the limit is reached, the widget keeps the last known
values and marks them.

**Optional token** for 5,000 requests per hour, private repositories, **My issues** and creating issues directly:

1. On GitHub open **Settings → Developer settings → Fine-grained tokens** (**Create a token on GitHub** opens it).
2. Choose the repositories. For issues give *Issues: Read and write*; for everything else read access is enough.
3. Paste the token under **Settings → Integrations → GitHub token** and choose **Save and check**.

**History:** GitHub only reports the current download counts. EmberDeck stores one point per day from the day you
add a repository (in `github-history.json` in EmberDeck's data folder), so the download history grows over time.
**Load the complete star history** builds the star history from GitHub's own data, once and on request.

**Bug reports and feature requests:** the issue composer on the widget and **Report a bug or request a feature** in
**Help & info** use the repository's own issue templates. EmberDeck shows a preview first and warns that issues are
public. Without a token it opens GitHub's form pre-filled in the browser, where you check and send it. With a token,
**Create directly on GitHub** creates the issue only after **Check the preview**.

## News feeds

**What you get:** the **News** widget with your own RSS and Atom feeds as a list, cards or a ticker, with categories,
**Unread only**, **Mark all as read** and optional preview pictures. **Add feed** on the card (or **Feed address** in
the widget's settings) takes an RSS or Atom address; EmberDeck checks it before saving.

- Feeds are fetched by EmberDeck on your PC at the interval you set (5 minutes to 24 hours, 30 minutes by default)
  and only while a **News** widget is shown. Only the feed addresses you entered are contacted, plus the pictures of entries if
  **Preview pictures** is on.
- Feeds on your own network (for example a self-hosted reader at `http://nas.local/…`) work; links and pictures from
  the internet can never make EmberDeck contact addresses in your network.
- Feed text is shown as plain text; scripts, styles and embedded content are removed. Links open in your browser.

## Market prices

**What you get:** the **Markets** widget for cryptocurrencies and shares, ETFs and indices, with change, history (1 day,
7 days, 30 days, 1 year) and optional price alerts (**Above**, **Below**). It is for watching only: no trading, no
account and no investment advice. **Choose markets** on the card opens the search: results appear while you type, each
with its current price and change; **+** adds a symbol.

- **Cryptocurrencies** come from [CoinGecko](https://www.coingecko.com/). Without a key, at most every 15 minutes;
  with a free demo key (**CoinGecko key (optional)**) every 5 minutes.
- **Shares, ETFs and indices** come from [Twelve Data](https://twelvedata.com/) and need a free key (**Twelve Data
  key**). The free plan is for personal use and covers mainly US exchanges; prices can be delayed. The widget names the
  source and the time of each value and marks delayed prices and closed markets.
- **Save and check** sends one free test request with the new key (CoinGecko's status check, Twelve Data's usage
  query, which costs no credits) and stores the key only when the provider accepts it; for Twelve Data the message
  says how many requests are left today. Without an internet connection a new key cannot be saved.
- Price alerts are checked only while the widget is shown (on the current page and view) and refreshes, so they are
  not a replacement for an exchange's own alerts. The settings say so as well.
- A price alert appears as a notification from **Markets** with normal priority: as a banner (not with **Do not
  disturb**) and in the notification centre.

## Steam friends

**What you get:** the **Steam friends** widget: who is online, away or busy, who is playing what, avatars, favourites, and quick
actions that open the friend's Steam profile or the chat in Steam. In the [Gaming view](user-guide.md#the-gaming-view) a
friend's picture stands on the game they are playing.

1. Create a free key on [Steam's Web API key page](https://steamcommunity.com/dev/apikey) (as domain, for example
   `localhost` is enough).
2. Paste it under **Settings → Integrations → Steam Web API key** and choose **Save and check**. EmberDeck reads your
   SteamID from the Steam client on this PC; otherwise enter your **SteamID64**.
3. In Steam, set **Profile → Privacy → Friends list** to *Public*; Steam's Web API returns no friends otherwise.

**Limits:** friend groups (categories) live only in the Steam client and are not available through Steam's Web API,
so EmberDeck offers favourites instead. Status updates every minute while the widget is visible. The same key also
shows owned but not installed games in the [game library](#games-and-fps).

**On a phone or tablet** (optional [phone and tablet display](phone-and-tablet.md#rights-and-privacy)): with the data
area **Steam friends** the widget shows who is online and what they play, with the favourites; with **Start programs
and shortcuts** and the data area **Games** a friend's chat or profile opens on the PC. Favourites and the key are
changed on the PC only.

## Spotify

**What you get:** the media view keeps working with every player through Windows' media controls. With the optional
Spotify connection, a heart next to the playing Spotify track (Media view and **Media** widget) adds it to or removes
it from your liked songs, and **Open Spotify library** adds the queue, playlists with covers, **Liked songs** (play,
queue, remove; a tapped song plays on with the ones after it), **Last played**, search and switching the playback device.
Tapping a playlist (under **Playlists** or in the search) opens it: **Play all** plays the whole playlist, and a tapped
song plays inside the playlist, so next, previous and shuffle work as in the Spotify app. The list shows the first 200
songs and has a filter field. In the Media view the cover also comes from Spotify in a sharper size. On the **Media** widget these appear where
the card has room: the heart from 240 px width, the library button from 320 px, and on large cards (640 px high) the
next three tracks of the queue.

Spotify only allows this through an app you create yourself:

1. In the [Spotify developer dashboard](https://developer.spotify.com/dashboard) create an app with **Web API**.
2. Enter exactly this **Redirect URI**: `http://127.0.0.1:43819/callback` (EmberDeck shows it to copy). Accept it with
   **Add** and save the app's settings with **Save** at the bottom; it must be the app whose client ID you enter in
   EmberDeck.
3. Under **User Management** in the same app, add your own Spotify account (the one you listen with).
4. Paste the app's **Client ID** under **Settings → Integrations → Spotify** and choose **Connect with Spotify**. No
   client secret is needed. Spotify opens in the browser; agree there and EmberDeck connects.

**When connecting fails**, EmberDeck names the likely cause under **Settings → Integrations → Spotify** instead of a
bare error, with **Cause:** (**Ursache:**) and a checklist: **Web API** ticked, the redirect address exactly as above
(with a copy button), the app whose client ID starts with the characters shown, your account under **User
Management**, Premium for the app's owner, and that new developer accounts may have only one app. The causes it tells
apart:

| Cause shown | What it means |
| --- | --- |
| Client ID not 32 characters | The client ID was copied wrongly; copy it again from the developer dashboard. EmberDeck notices this before the browser opens. |
| Unknown redirect URI (“redirect_uri: Not matching configuration”) | The redirect URI is missing or different in the Spotify app with this client ID: enter it exactly, **Add**, **Save**. |
| Unknown client ID (“INVALID_CLIENT: Invalid client”) | Spotify does not know this client ID; check it in the developer dashboard. |
| Account not allowed | Your Spotify account is not listed under **User Management** (at most 5 people). |
| Owner without Premium | Spotify refuses the app because the account that created it has no Premium. |
| Sign-in declined, not finished in time | Connect again and choose **Agree** in Spotify. |
| Port in use | Another program uses port `43819`, where Spotify answers EmberDeck; close it and connect again. |
| Spotify asks for a pause | Wait a little, then try again. |

**Spotify checks the redirect URI only after you sign in**, so EmberDeck cannot see a wrong one in advance. When the
sign-in has brought no answer after 45 seconds, the settings say what Spotify's own error texts mean
(“redirect_uri: Not matching configuration” or “INVALID_CLIENT: Invalid redirect URI”: the redirect URI; “INVALID_CLIENT:
Invalid client”: the client ID). **Check Spotify settings** (**Spotify-Einstellungen prüfen**) runs the checks that
need no sign-in.

**Security:** EmberDeck uses Spotify's sign-in for apps without a secret (PKCE). Only during sign-in it listens on
`127.0.0.1:43819` on your own PC and accepts only the answer to its own request. The refresh token is stored in the
Windows Credential Manager. **Disconnect and delete** removes it; you can also remove the app's access in your Spotify
account.

**Limits (set by Spotify):** apps in development mode can be used by at most 5 people whom you add in the dashboard
(**User Management**), the app owner needs **Spotify Premium**, and new developer accounts can have only one app. Playing, the queue and switching devices need Premium for the listening
account too. Search shows at most 10 results per kind. Since February 2026 Spotify shows such apps the songs only of
playlists you own or collaborate on; for other playlists (including Spotify's own editorial playlists) EmberDeck says
so and offers **Play all** instead. Spotify changed its Web API for such apps in 2026 and may change it again. Spotify
counts requests per developer account and does not publish the limits. To save that allowance, the heart, the **Media**
widget and the library share one request for the playing track and the queue (reused for 10 seconds), a playlist's
songs are read only when you open it (kept for a minute), and nothing is asked while the deck is hidden. When Spotify
does not answer, the heart simply stays away instead of showing an error every 30 seconds.

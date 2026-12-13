# Windows security and EmberDeck

EmberDeck is free, open source and checked by an automated security gate before every release, but it is **not
code-signed with a publicly trusted certificate yet**. A permanent solution is being worked on; there is no date yet.
Until then, some Windows protections treat EmberDeck like any other new, unsigned program. This page explains what you
may see, how to check it and what your options are. EmberDeck never changes a Windows security setting for you.

Deutsche Fassung: [windows-security.de.md](windows-security.de.md)

## Which protection does what

| Protection | What it does with EmberDeck | What you see | What helps |
| --- | --- | --- | --- |
| Microsoft Defender SmartScreen | Warns once before a downloaded program first starts | *"Windows protected your PC"* | **More info → Run anyway** |
| Smart App Control | Blocks unknown programs without a trusted signature completely, every time | *"Smart App Control blocked an app that may be unsafe"*, no *Run anyway* | See [Smart App Control](#smart-app-control) |
| Microsoft Defender Antivirus | Removes files it considers dangerous (rarely a false alarm) | A notice in Windows Security, a file is missing | Windows Security → Protection history; report false alarms to Microsoft |
| App Control for Business, AppLocker | Policies of an organisation (work or school PCs) | A message that a policy blocked the program | Ask your IT department |

## Smart App Control

Smart App Control (Windows 11) has three states, shown in Windows Security:

- **On:** Windows blocks programs that it neither knows nor recognises by a trusted signature. This can affect EmberDeck's
  setup, starting EmberDeck again, the service for CPU temperature and FPS, uninstalling and updates.
- **Evaluation:** Windows only watches and blocks nothing yet; it may switch Smart App Control on later by itself.
- **Off:** Windows does not check programs this way.

On Windows 10 and early Windows 11 versions Smart App Control does not exist. It can also change by itself: on the
developer's own PC, a Windows update restart switched the strict check on, and EmberDeck could not start again until it
was off. A window that was already open kept working.

### If Windows blocks the setup

Smart App Control can block the setup before EmberDeck can show any explanation. Your options are the same as below:
wait for the signed version, or decide yourself whether to change Smart App Control. Please download EmberDeck only from
the [releases](https://github.com/morty8170/EmberDeck/releases) and compare the file with `SHA256SUMS.txt`.

If the setup starts, it checks Smart App Control itself. When it is on or evaluating, **Install** first shows a short note
on what may be affected, with a separate **Guide** (*Anleitung*) to the setting. **Install anyway** (*Trotzdem
installieren*) asks once more in a small dialog and then installs; whatever is not affected works normally.

### Check the state

1. Open **Windows Security** (Start → *Windows Security*), or in EmberDeck tap **Open Windows Security**
   (*Windows-Sicherheit öffnen*).
2. Choose **App & browser control**.
3. Open **Smart App Control settings**. If the entry is missing, Windows does not offer Smart App Control on this PC
   right now.
4. Look at the state: On, Evaluation or Off. Whether you change anything is your decision.

### Before you turn it off

- Turning Smart App Control off lowers the protection for **every program on this PC**, not just for EmberDeck.
- EmberDeck does not need it turned off to work in general; only the parts Windows blocks are affected.
- **Turning it on again** depends on your Windows version. Since the April 2026 update (Windows 11 24H2 from build
  26100.8116, 25H2 from 26200.8116, 26H1 from 28000.1896) it can be switched on again in Windows Security. On older
  versions it can only be turned on again by resetting or reinstalling Windows. See Microsoft's
  [Smart App Control FAQ](https://support.microsoft.com/en-us/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions).

## In EmberDeck: Settings → Security & compatibility

**Settings → Security & compatibility** (*Einstellungen → Sicherheit & Kompatibilität*) shows:

<p align="center"><img src="media/settings-security.webp" width="80%" alt="Security and compatibility with demo data: Windows blocks the CPU sensor service (confirmed), starting EmberDeck is allowed"></p>

- **EmberDeck parts** (*EmberDeck-Teile*): whether Windows lets each part start (starting EmberDeck, the CPU sensor
  service, uninstalling, and after a real attempt the update installer, libraries or programs from tiles).
  **Confirmed** (*bestätigt*) means proof: Windows refused a test start, the service manager logged the block, or a real
  start failed. **Suspected** (*vermutet*) means it only fits a block, for example Windows blocked it earlier.
- The state of **Smart App Control** and **SmartScreen**, the **code signature** of your copy and the Windows version.
- **Check again** (*Erneut prüfen*), **Open Windows Security**, a short guide and **Save diagnostic report**
  (*Diagnosebericht speichern*: the text report of **Report a problem** without questions, in your **Downloads** folder;
  states and times only, no program or folder names).

EmberDeck checks this about 30 seconds after starting, after a start Windows blocked, when Smart App Control changes and
whenever you open the page. The test start creates the process suspended and ends it at once, so none of its code runs;
no administrator rights are needed and nothing is sent anywhere. A part that is proven blocked gets one notice in the
notification centre (source *Windows*, no pop-up unless you switch that source on in **Settings → Notifications**); the
notice disappears by itself when the part works again. When a shortcut tile starts a program Windows refuses, the
message has a **Details** button.

## Troubleshooting

- **EmberDeck does not start any more after a Windows update or restart:** Smart App Control is probably on now. Check
  the state as described above. While EmberDeck is still open, **Security & compatibility** shows it as *Starting
  EmberDeck: confirmed*; keep EmberDeck open until you have decided.
- **CPU temperature and FPS are missing:** if the overview shows the CPU sensor service as blocked, Windows does not start
  the service. Everything else works.
- **"Update not installed: Windows blocked the installer":** the update installer is not signed yet. Your installed
  version stays as it is.
- **Uninstalling fails:** with Smart App Control on, Windows may block the uninstaller as well.
- **A file of EmberDeck is missing:** an antivirus may have removed it; check Protection history and run the setup again
  (it repairs the installation).

## Once EmberDeck is signed

EmberDeck notices a valid signature by itself: the hints about the missing signature disappear, real blocks are still
shown, and if Smart App Control is off, the overview mentions once that EmberDeck no longer needs that (with how to turn
it on again on your Windows version).

{{INTRO}}

## What's new

{{CHANGES}}

## Download

| File | What it is |
| --- | --- |
| **`EmberDeck-Setup-{{VERSION}}.exe`** | **The installer – start here.** Installs for all users (recommended) or just for you. |
| `EmberDeck-Setup.exe` | The same installer under a fixed name: the **Download for Windows** button in the README always fetches this file from the latest release. |
| `EmberDeck-Setup-{{VERSION}}-silent.exe` | The same installation without the setup window: used by EmberDeck's automatic updates and for scripted installs (`/VERYSILENT`, `/CURRENTUSER`, `/ALLUSERS`). You do not need to download it. |
| `EmberDeck-{{VERSION}}-sbom.cdx.json`, `EmberDeck-{{VERSION}}-cpu-sensor-sbom.cdx.json` | Software bills of materials (CycloneDX). |
| `SHA256SUMS.txt` | SHA-256 checksums of all files. |
| `SHA256SUMS.txt.sig` | Signature of the checksum list; EmberDeck's built-in updater only installs a release whose list it verifies. |
| `CHANGELOG.md` | Complete list of changes. |

**Requirements:** Windows 10 version 2004 or later, or Windows 11, 64-bit (x64). The setup installs the Microsoft
Edge WebView2 Runtime if it is missing. A touchscreen is optional.

## Install or update

1. Download `EmberDeck-Setup-{{VERSION}}.exe` (or `EmberDeck-Setup.exe`, the same file).
2. Optional: verify it in PowerShell with `Get-FileHash -Algorithm SHA256 .\EmberDeck-Setup-{{VERSION}}.exe` and
   compare with the checksum below.
3. Run it. The setup is **not code-signed**, so your browser may call it uncommon and Windows SmartScreen shows
   *"Windows protected your PC"* the first time: choose **More info → Run anyway**. With Windows 11 *Smart App Control*
   on, unsigned programs cannot be installed, and an installed EmberDeck may be refused the next time it starts;
   [Windows security and EmberDeck](https://github.com/{{REPO}}/blob/v{{VERSION}}/docs/windows-security.md) explains
   it. Please do not turn SmartScreen or your antivirus off.
4. An existing installation is updated in place; your dashboards and settings stay. From this version on, EmberDeck
   offers later updates itself (**Update now**, signed releases only).

Step-by-step guide: [Getting started](https://github.com/{{REPO}}/blob/v{{VERSION}}/docs/getting-started.md).

## Known limitations

- The interface is fully available in English and German. The complete documentation is in English; in German there
  are so far the README, the guides to phones and tablets and to the optional integrations, the privacy notes and the
  Windows security page.
- Touch is tested on a real panel. OLED protection across two monitors and other screen sizes and scaling have only
  been tried on one setup. Reports from other setups are very welcome.
- The portrait layout and the CPU temperature on AMD Ryzen are not yet tried on a real portrait panel or AMD processor
  by the developer. Reports are very welcome.
- Several parts are tested automatically but not yet live, among them saving before closing, Home Assistant over HTTPS,
  approvals of external Claude sessions, audio profiles and removing EmberDeck from the app.
- Phone and tablet display (optional, off by default): the connection over Wi-Fi is unencrypted, so use it only in
  your own home network. So far a pre-release build was tried on one iPhone, and the EmberDeck app for Android in the
  Android emulator. Real Android phones, iPads and other tablets are not tried yet. The page was also checked in
  Safari's engine (WebKit), but not in Safari on a device.
- Discord voice features need your own Discord application.
- The release files are not code-signed yet (a publicly trusted certificate is being worked on, no date yet).
  **Settings → Security & compatibility** shows whether Windows blocks any part of EmberDeck.

Full list: [BUGS.md](https://github.com/{{REPO}}/blob/v{{VERSION}}/BUGS.md).

## Checksums (SHA-256)

```text
{{CHECKSUMS}}
```

## Licence

EmberDeck is free and open source under the [MIT License](https://github.com/{{REPO}}/blob/v{{VERSION}}/LICENSE).
Third-party components: [THIRD_PARTY_NOTICES.md](https://github.com/{{REPO}}/blob/v{{VERSION}}/THIRD_PARTY_NOTICES.md).

---

**Deutsch:** {{GERMAN}} Installation und Hinweise: [README.de.md](https://github.com/{{REPO}}/blob/v{{VERSION}}/README.de.md).

# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through GitHub:
**Security** tab → **Advisories** → **Report a vulnerability**
([GitHub documentation](https://docs.github.com/code-security/security-advisories/guidance-on-reporting-and-writing-information-about-vulnerabilities/privately-reporting-a-security-vulnerability)).
Reports in English or German are welcome.

Helpful details: the affected version (**Settings → Help & info**), steps to reproduce, expected and actual
behaviour, and the possible impact. Please do not send real credentials, tokens or personal data; masked values such
as `abcd…` are enough.

EmberDeck is maintained by one person in their spare time. You will usually get a first answer within 14 days. There
is no bug bounty.

## Supported versions

Security fixes are made for the latest published version only. Please update before reporting.

## Scope

In scope: the Windows host (`src/EmberDeck`), the interface (`src/ui`), the EmberDeck service
(`src/EmberDeck.CpuSensor`), the installer and setup (`installer/`, `src/EmberDeck.Setup`) and the scripts in this
repository. This includes the optional local web interface for phones and tablets (the server on the home network
with its WebSocket and HTTP fallback, its pairing, sign-in, rights and data areas, the page it serves, and the device
centre's live preview on the PC) and its Windows Firewall rule, the optional remote access over a private VPN (the
listener on the PC's Tailscale address, its own firewall rule, how EmberDeck recognises the Tailscale adapter, the
signed address it gives paired devices and the one-tap handover of a browser page; see
[docs/remote-access.md](docs/remote-access.md)), and the optional EmberDeck app for Android (`android/`,
`scripts/android/`: its entrance, JavaScript bridge, key storage and cable proof, and how EmberDeck installs it over
`adb`).

Also in scope: what paired devices may send to the PC, which is files and photos (the one folder they go into, their
names, the small pictures made of them, a picture frame that shows that folder) and the notifications of an Android phone
(kept in memory only); captures of the screen and the PC's sound (what starts one, what is kept in memory before that and
when it is thrown away, where they are saved, that EmberDeck hands none to a device); and shortcuts and widgets from
somebody else's file, which ask before the first start of anything that could do harm.

Out of scope: vulnerabilities in Home Assistant, Discord, Claude Code, Codex, Wallpaper Engine, PawnIO, Google's `adb`,
Tailscale or Windows itself (please report those to their projects), vulnerabilities in the operating systems or browsers of
phones and tablets (iOS, iPadOS, Android, Safari, Chrome), and attacks that already require administrator rights or
control of the signed-in Windows account. Also known and documented, not a vulnerability: the phone display's
connection over Wi-Fi is unencrypted HTTP in your own network, so someone who can read that traffic sees what the phone
shows, the files it sends and the session id of a phone on the HTTP fallback (notifications are encrypted, their time and
size are not hidden), and someone who sees the pairing code and records the pairing can work out that device's key; new
devices may do everything by default, so someone who can read **and** change that traffic can trigger what a device's
rights allow (shortcuts, scripts, PC actions, AI approvals …) unless you restrict them or use the USB cable with the
EmberDeck app ([limits](docs/phone-and-tablet.md#limits), threat model T20, T22, T29, T31, T32, T45 and T46). With the
remote access, every device in your own Tailscale network can reach the pairing page (a pairing still needs your confirmation on the PC, a handover the device paired before), someone who sees a handover's
whole address within its minute and is in your Tailscale network could use it first, and the connection is HTTP inside
the VPN, which encrypts it (threat model T38).

## How the project checks security

- Threat model: [docs/security/THREAT_MODEL.md](docs/security/THREAT_MODEL.md) (German). Data flows:
  [docs/PRIVACY.md](docs/PRIVACY.md).
- Every commit and push passes a local security gate (`scripts/security/Invoke-SecurityAudit.ps1`, Git hooks): secret
  scanning, personal data, forbidden files, dependency advisories, static analysis, workflow checks and build policy.
- GitHub Actions repeat these checks (`security.yml`) and run CodeQL (`codeql.yml`). Dependabot proposes updates.
- Releases are built by `scripts/Build.ps1 -Installer`, which checks every release file against an allowlist, personal
  identifiers and secrets, and adds SHA-256 checksums and a CycloneDX SBOM.
- The in-app updater installs a release only if `SHA256SUMS.txt` carries a valid signature from the release key built
  into EmberDeck (`SHA256SUMS.txt.sig`, ECDSA P-256) and the installer matches its checksum. The private key never
  leaves the maintainer's PC.
- Releases are not code-signed (Authenticode) yet. Verify manual downloads with `SHA256SUMS.txt`.
- The Android app ships inside the installer, signed with the project's Android release key (its certificate's
  SHA-256 is public in `android/release-cert.sha256`; the key never leaves the maintainer's PC). EmberDeck checks the
  app file against a SHA-256 built into the program before every installation over `adb`.

---

**Deutsch:** Sicherheitslücken bitte nicht als öffentliches Issue, sondern vertraulich über den Reiter **Security →
Advisories → Report a vulnerability** melden. Meldungen auf Deutsch sind willkommen.

# Development

How EmberDeck is built, tested and released. The detailed internal notes are in German:
[ARCHITECTURE.md](../ARCHITECTURE.md), [DESIGN_SYSTEM.md](../DESIGN_SYSTEM.md), [INTEGRATIONS.md](../INTEGRATIONS.md) and
[docs/RELEASE.md](RELEASE.md). The known limits and fixed bugs are in English: [BUGS.md](../BUGS.md).

## Architecture at a glance

```text
┌──────────────────────── EmberDeck.exe (WPF, .NET 10, runs as the user) ────────────────────────┐
│  Services: sensors (LibreHardwareMonitor), Core Audio, media sessions, games and FPS, network,   │
│  Home Assistant (WebSocket), Discord (local RPC), Codex / Claude Code, OLED overlay, profiles    │
│                         ▲  messages {id, method, args} / events            ▲ local pipe (read-only) │
│  WebView2 ──────────────┘  https://emberdeck.local (virtual host, CSP)     │                        │
│  React + TypeScript UI (src/ui)                                            │                        │
└────────────────────────────────────────────────────────────────────────────┼────────────────────────┘
                                                                             │
                     EmberDeck service (LocalSystem, only for "all users"): CPU temperature, FPS
```

| Folder | Contents |
| --- | --- |
| `src/EmberDeck` | Windows host: window (`MainWindow.xaml.cs` and its parts `MainWindow.*.cs`), WebView2, command allowlist (`MainWindow.Commands()` in `MainWindow.Bridge.cs`, run by `Services/BridgeDispatcher.cs`), services |
| `src/ui` | Interface: React 19, TypeScript, Vite, GridStack; contracts in `src/types.ts`, `src/commands.ts` (every host command with its arguments and answer, and the host's events; a new command needs an entry here and in `MainWindow.Commands()`, `bridgeContract.test.ts` compares both) and `src/bridge.ts` |
| `src/EmberDeck.CpuSensor` | The optional Windows service for CPU temperature and FPS |
| `src/EmberDeck.Setup`, `installer/` | Branded WPF setup and the Inno Setup 7 engine |
| `tests/EmberDeck.Tests` | .NET tests |
| `src/ui/e2e`, `src/ui/showcase` | UI tests against the real host, and the screenshot/clip capture |
| `scripts/` | Build, UI test, installer test, release, showcase and security scripts |

Host commands, payloads and events are a contract between both sides. Change them only together with the other
side, the tests and the documentation.

## Languages

The interface speaks German and English. German is the source language: texts are written in German in the code and
translated through catalogs.

- `t("Text {name}", { name })` translates at render time (`src/ui/src/i18n.ts`); `msg("Text")` marks a text stored in
  module data, and `labels()` / `localize()` make such data translate whenever it is read.
- Every `t()`/`msg()` text needs an English entry in `src/ui/src/locales/en.ts`; `src/i18n.test.ts` fails on a missing
  entry, an entry nobody uses any more, or `{placeholders}` that differ.
- The host (.NET) keeps sending German status texts, because the interface compares some of them (`"Verbunden"`). Their
  English is in `src/ui/src/locales/en-host.ts`, where `{name}` stands for a variable part. The host's own windows
  (file dialogs, confirmations) use `Loc.T(german, english)` (`src/EmberDeck/Services/Loc.cs`).
- The setup front end (`src/EmberDeck.Setup`, `L.T`) and the Inno engine (`[CustomMessages]` in `installer/EmberDeck.iss`)
  carry both languages; the chosen language goes to EmberDeck's first start as `--language=de|en`.

To add a language, extend `Language` in `i18n.ts`, add a catalog next to `en.ts`, and give the setup and the installer
the same language.

## Updates

`src/EmberDeck/Services/UpdateService.cs` asks `api.github.com` for the latest stable release of this repository (by
itself every 30 minutes, with the ETag of the last answer and without touching an update that is loading, waiting or
counting down: `CheckQuietlyAsync`; never by itself in copies with their own data folder; after a failed check again
after 30 minutes, doubling up to 4 hours; at least an hour after a rate limit). Since 0.32.0 `updateMode` is only `auto`
or `manual` (`off` is migrated to `manual`). Once a newer version is known, the regular poll starts
`UpdateService.PrepareAsync` whenever `PrepareDue` holds: it downloads and verifies the files below in the background in
both modes and reports `prepared` (`"loading"`, `"ready"`, `"failed"`) in the `update` snapshot; failures retry after 30
minutes, doubling up to 4 hours. The interface shows the notice or countdown only after `ready` or `failed`. In mode
`auto` (default) the interface shows a 60-second countdown (`AutoUpdateCard`) once the release is 30 minutes old
(`publishedAt`; rules in `src/ui/src/onboarding/updatePolicy.ts`) and then sends `update.install` with
`{ automatic: true }`; the host checks for a running game once more right before the installer starts (then
`deferred: "game"`). `manual` only shows the notice, at every start (**Later** hides it until the next start). Before
the start the host writes `updates/attempt.json`; the next start compares it with its own version and reports a version
that did not arrive as `failedVersion` (no automatic retry; **Update now** reuses the kept, re-verified installer). The
installer's choice for a new installation reaches the first start through `HKCU\Software\EmberDeck\UpdateMode` (read and
removed once). `update.install` uses the background download or, if there is none, downloads the release's
`EmberDeck-Setup-<version>-silent.exe`, `SHA256SUMS.txt` and `SHA256SUMS.txt.sig` from
`github.com/morty8170/EmberDeck/releases/download/…` only, verifies the signature of the list with the public key built
into `UpdateService.cs` (ECDSA P-256, SHA-256) and the installer's SHA-256 against the list, and only then runs the
installer silently with the scope of the current installation. The installer closes EmberDeck through its own window
(`WM_CLOSE`, so it saves first; by force only after 15 seconds), updates it and starts it again. Releases are signed
with `scripts/release/UpdateSigningKey.ps1` (see [docs/RELEASE.md](RELEASE.md#update-signaturschlüssel)).

## Anonymous usage numbers

The anonymous usage numbers are sent only while they are switched on. On the last page of a new installation their box is
ticked in advance; everywhere else nothing is preselected (users' view: [PRIVACY.md](PRIVACY.md#anonymous-usage-numbers);
the exact texts: [usage-consent-text.md](usage-consent-text.md)).

- **Decision:** the file `usage-consent` in the data folder, read and written through `src/Shared/UsageConsentFile.cs`
  (compiled into the app, the setup and the tests). Plain `key=value` lines: `schema=1`, `choice` (`granted`, `denied`
  or `unknown`), `text` (the text version, `UsageConsentFile.TextVersion`, now 2; 1 still counts), `at` (UTC), `source`
  (`setup-preselected` for a yes from the installer's box, `setup` for a tick taken out there or an answer up to 0.36.1,
  `prompt`, `settings`, `legacy-off`) and `app` (the version that showed it). A `granted` on an
  older text than `RequiredTextVersion` counts as not decided; a damaged file means nothing is sent and nothing is
  asked automatically. The decision is never part of the profile; profile migration 8 (`src/ui/src/profile.ts`) removes
  0.32.0's `settings.usageStats`.
- **Host:** `src/EmberDeck/Services/UsageStats.cs` is the only place that acts on it. `Load` runs once at start
  (without a decision file it migrates 0.32.0: `usage-off` or `usageStats: false` become `denied`, anything else
  `unknown`), and `usage-id` exists only while there is a valid `granted`. Commands: `usage.consent` (state for the
  interface, including `prompt` and `sends`), `usage.consent.set` (`{ choice, source }`) and `usage.community`.
  `Tick` sends `POST /v1/ping` (`{ id, v }`) about 60 seconds after start or switching on, then every 30 minutes; a
  switch-off cancels a message on its way, deletes `usage-id` and sends `POST /v1/forget` once (best effort).
- **Interface:** `src/ui/src/usage/` holds the one-time question (`ConsentDialog.tsx`, timed by `useUsagePrompt.ts`:
  after the setup and its tour, before **New in EmberDeck**, never on devices), the community statistic
  (`CommunityStats.tsx`, `community.ts`), the privacy details (`PrivacyDetails.tsx`) and the section in **Help & info**
  (`UsageSection.tsx`).
- **Installer:** the last page of a new installation (`FinishPage` in `src/EmberDeck.Setup/MainWindow.xaml(.cs)`) offers what
  `FinishPlan` (`SetupFlow.cs`) says: start, autostart and usage numbers, all ticked. **Done** writes the decision
  (`ConsentStep.Write`, never over an existing one), sets the autostart entry for the signed-in user
  (`Engine.SetAutostart`, not the elevated engine) and starts EmberDeck; closing the window does none of it. Over kept data
  (`ConsentStep.HasData`) there is no usage box and nothing is switched on; under another Windows account than the
  signed-in one only the start is offered. Updates, repairs and the silent installer never touch any of it.
- **Never counted:** Release builds send only with a valid `granted`; Debug builds and copies with their own data folder
  (`--data-dir`, used by the UI tests and the showcase) never send and never ask, so development runs are not counted.
- **Local tests (Debug builds only):** `--usage-preview` shows the question in a Debug copy (it still never sends to
  the real service); `--stats-url=http://127.0.0.1:<port>/` points the messages and the community numbers at a test
  server of your own on this PC (loopback only, short intervals). Both exist only in Debug builds; the security gate
  checks that a Release build has neither (`scripts/security/Test-BuildPolicy.ps1`,
  `scripts/security/Test-ReleaseArtifacts.ps1`). For screenshots the setup shows its page with
  `--page=finish` or `--page=finish-details` without writing or starting anything (`scripts/showcase/Capture-Installer.ps1`).

## Requirements

Windows 10 or 11 (x64), .NET SDK as pinned in `global.json`, Node.js 24 LTS, Git. For the installer: Inno Setup 7
(`.tools/InnoSetup/ISCC.exe` or on `PATH`) and the .NET Framework 4.8 targeting pack. For the optional Android app:
JDK 21 and the Android SDK's build tools, installed outside the repository by
`scripts/android/Install-AndroidToolchain.ps1` (see [Android app](#android-app)).

## Build and run

```powershell
npm ci --prefix src/ui --ignore-scripts
npm run build --prefix src/ui
dotnet build EmberDeck.slnx
dotnet run --project src/EmberDeck
```

`dotnet run` uses your normal profile. To try things safely, start a copy with its own empty data folder:
`EmberDeck.exe --data-dir=%TEMP%\EmberDeckProbe` (for automatic runs add `--no-agents`, see
[Host smoke test](#host-smoke-test)). The browser preview (`npm run dev --prefix src/ui`) has no Windows
connection and deliberately shows no simulated data. It and the component tests run in React StrictMode, which runs
every effect twice to expose missing clean-ups; the production build the host loads is not affected.

## Test

```powershell
npm test --prefix src/ui                                   # Vitest: logic (Node) and components (happy-dom)
npm run lint --prefix src/ui                               # React hook rules (oxlint), no new warnings
dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj    # .NET
powershell -File scripts/Test-UI.ps1                       # real WebView2 host via DevTools (close running copies first)
powershell -File scripts/Build.ps1 -Installer -TestBuild   # isolated test installer …
powershell -File scripts/Test-Installer.ps1                # … installed, repaired, updated while it runs and removed
```

- **Component tests** (`src/ui/src/*.test.tsx`) render widgets into happy-dom with a replaced `useDeck`, without the
  host, and check loading, empty, failed and stale states. Logic tests stay `*.test.ts` and run in Node.
- **Hook lint**: only `rules-of-hooks` (error) and `exhaustive-deps` (warning) are on. The script allows the current
  number of warnings (`--max-warnings` in `src/ui/package.json`) and fails on any new one; lower the number when you fix
  one. oxlint is used because typescript-eslint does not support TypeScript 7 yet.
- **Coverage** is reported, not enforced: `npm run test:coverage --prefix src/ui` writes `artifacts/coverage/ui/`;
  `dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj -p:EmberDeckCoverage=true --collect "XPlat Code Coverage"
  --results-directory artifacts/test-results` writes a Cobertura report (the switch keeps the real source paths, which
  the collector needs). CI attaches both, plus the test results, as the `test-results` artifact.
- **Warnings** are errors in Release builds and in CI (`Directory.Build.props`); local Debug builds only warn.
- `Test-UI.ps1` starts both hosts with their own temporary data folder; the dashboard tests set up the default
  dashboard there and refuse a host that uses the normal profile. Your own profile is never read or changed. Both
  hosts get `--no-agents`: an automatic run never asks Codex or Claude with your accounts.
- **Codex end-to-end tests (opt-in)**: two dashboard tests run real tasks through the installed Codex (optional) with
  your account. They are skipped unless you ask for them: start a Debug host of your own with an empty data folder and
  without `--no-agents`, then run them against its port:

  ```powershell
  $data = Join-Path $env:TEMP 'EmberDeckCodexE2E'
  Start-Process .\src\EmberDeck\bin\Debug\net10.0-windows10.0.19041.0\EmberDeck.exe '--inspect-ui=9233', "--data-dir=$data"
  $env:EMBERDECK_DASHBOARD_PORT = '9233'; $env:EMBERDECK_E2E_CODEX = '1'
  Push-Location src/ui; npx playwright test e2e/dashboard.spec.ts -g Codex; Pop-Location
  # close that copy, then: Remove-Item -Recurse -Force $data
  ```

- **Phone and tablet end-to-end test (opt-in)**: `powershell -File scripts/Test-UI.ps1 -Remote` starts a Debug host of
  its own with a temporary data folder and `--no-agents` and runs only `src/ui/e2e/remote.spec.ts` against it: settings,
  the window **Phone & tablet**, pairing through the QR address, the phone page in Chromium (the installed Microsoft
  Edge with a phone profile) and, if Playwright's WebKit is installed (`npx playwright install webkit`), in WebKit with
  an iPhone profile; rights, hiding a widget and removing a device. The host's phone server runs only on the loopback
  address through a test switch that exists in Debug builds only; no firewall rule, no LAN address. The normal
  `Test-UI.ps1` run skips this test. It does not replace a test on real phones and tablets ([BUGS.md](../BUGS.md)).
- **Nothing stays highlighted after a tap**: `npx playwright test e2e/tap.spec.ts` (in `src/ui`, after `npm run build`)
  taps cards, the menu bar, the settings and the window for phones and tablets of the built interface in Microsoft Edge
  (demo data, no host) and compares outline, shadow, border and fill with their untouched look a second later; the
  keyboard's focus frame must still show. It is part of the normal UI run. The phone page has the same check in the
  WebKit tests below.
- **Phone page in WebKit (opt-in)**: `npx playwright test e2e/webkit-phone.spec.ts` (in `src/ui`, after
  `npm run build`) checks the phone page in WebKit at iPhone and iPad sizes as a Home Screen web app against a built-in
  demo PC: pairing, every widget live, no app bridge, safe areas. It needs no network and uses demo data only; without
  Playwright's WebKit (`npx playwright install webkit`) it is skipped.
- **Pairing an iPhone or iPad in WebKit (opt-in)**: `npx playwright test e2e/webkit-pairing.spec.ts` (in `src/ui`,
  after `npm run build`) checks the way to the Home Screen for each browser, pairing with a photo of the code, a refused
  code, a socket that hangs, a kept page that meets an updated PC and a cold start with the PC off, at iPhone and iPad
  sizes in both languages. What only iOS does (the camera, sockets after the lock screen) needs a real device. `node scripts/make-start-images.mjs` draws the start pictures for the screens of iPhone and iPad.
- **Phone page on a real iOS (optional)**: `powershell -File scripts/iphone/Test-IPhone.ps1` opens the built phone page in
  Safari and as the Home Screen app of a virtual iPhone, with demo data and on this PC only: the page has the whole screen
  after every start, nothing stands under the clock or in the strip iOS blurs, the row at the bottom answers a finger, and
  the buttons the guide names are really there. It needs a tool that runs a virtual iPhone on Windows, installed and started
  once by hand; neither that tool nor anything of Apple's belongs to this repository. Where it is stands in the git-ignored
  `.security-local/iphone-tool.json`: `launcher` (its PowerShell start script), `phone` (the folder with `Disk.img`) and
  `environment` (variables for the start, may be empty).
  About 14 GB of free memory are needed; the script waits up to 20 minutes for them (`-WaitMinutes`), so it can be started
  beside other tests and runs at the same time or after them. No window appears, and the iPhone is shut down afterwards
  (`-KeepRunning` and `-Visible` change that). Exit code 2: no virtual iPhone, 3: not enough memory. Pictures:
  `artifacts/iphone`.
- **Pairing on the PC (opt-in)**: `npx playwright test e2e/pair-pc.spec.ts` (in `src/ui`, after `npm run build`)
  measures the steps for an iPhone and an iPad in the pairing dialog and in the first setup, in Edge with demo data: eight
  PC sizes, both languages, text at 100, 120 and 140 %.
- **Too old a device (opt-in)**: `npx playwright test e2e/too-old.spec.ts` (in `src/ui`, after `npm run build`) starts
  the phone page in WebKit and Chromium as an engine without lookbehind in regular expressions sees it: the notice
  `E-BROWSER-OLD`, `E-LOAD-FAILED` only for a file that does not arrive, and an unchanged normal start.
- The scripts close the copies of EmberDeck they start through their window (`scripts/showcase/Close-Host.ps1`), not with
  `Stop-Process`: a killed copy leaves its frame measurement, an ETW session, running in Windows until the next restart,
  and with enough of them no EmberDeck on the PC can measure frames any more.
- After a successful run, `Test-UI.ps1`, `Test-Installer.ps1` and a complete `Test-Fit.ps1` record which code they
  tested (`artifacts/test-records/`). `Publish-Release.ps1` refuses to publish code that differs from it in more than
  the changelog, documentation, "what's new", version numbers and files that run provably does not test (listed per run
  in `scripts/security/GateScope.ps1`, e.g. the .NET tests for the host UI run or the interface for the installer run).

UI checks run against the real host and real Windows data, not a browser mock. Touch is tested on a real panel;
multi-monitor and DPI behaviour still need more setups (see [BUGS.md](../BUGS.md)).

**Screen fit**: every dashboard template (each page) and every fixed view must stay completely inside the window:

```powershell
powershell -File scripts/showcase/Test-Fit.ps1                       # full: 100-250 % scaling, -Language en|de|both
powershell -File scripts/showcase/Test-Fit.ps1 -SkipBuild -Quick     # 100, 150 and 200 % (part of Prepare-Release)
powershell -File scripts/showcase/Test-Fit.ps1 -SkipBuild -Only gaming,views
```

`Prepare-Release` runs the quick check, or reuses the last complete run when neither the interface nor the host changed
since (`artifacts/test-records/fit.json`). When much of the layout changed since the last release tag (stylesheets,
components, dock or layout code: 100 changed lines or 8 files), it also prints a clear recommendation to run the full
test with `-Language both` before publishing, because the quick check only covers English at 100/150/200 %. After each
resize the check waits until the page has settled (the requested size, two drawn frames and an unchanged layout for
150 ms, at most 3 s) instead of a fixed pause, and two hosts share the templates and views (`-Shards 2`, the default;
`-Shards 1` runs one host).

It starts the real Debug host with an empty data folder and demo data and checks 24 physical screens (small panels and
bars, laptops, desktop and ultra-wide monitors, portrait screens up to 2160 × 3840) at each Windows scaling combined
with EmberDeck's display size, as long as the short side keeps at least 360 CSS pixels. It fails when anything sticks
out of the window (also the menu bar or a card) or the page scrolls; content wider than its card is reported as a
warning. A self-check makes sure the detection works. Findings and a screenshot per failure go to
`artifacts/qa/fit-<language>/`. `Prepare-Release.ps1` runs the quick variant (skip only with `-SkipFit`).

**Layout matrix** for the newer widgets (notes, checklist, picture frame, drives, batteries, power plan, news, markets,
GitHub, Steam friends, analog clock, sleep timer):

```powershell
powershell -File scripts/showcase/Test-Layout.ps1                    # English and German; -Language en|de|both
powershell -File scripts/showcase/Test-Layout.ps1 -SkipBuild -Only small,tall
```

It starts the real Debug host with an empty data folder and the showcase's demo data, puts the widgets into seven
layouts (small, medium, wide, tall, large …) and renders each on 16 screens: 800×480 up to 1920×1080 and 1080×1920,
bar panels, and 125 % to 200 % scaling. It also opens the light themes and the dialogs, and resizes a widget in edit
mode to check that the preview while dragging, the size after release and the page after **Done** show the same
variant (`-Only edit`). The fixed views (Media, Discord, Development, Gaming, Standby) run on the same 16
screens and report every control that their card or the window cuts off (`-Only views`). `-Only text` puts every widget at
its smallest and usual size on 800×480 and 1280×800 at 80, 100 and 140 % text size and fails on text that is cut off,
overlaps or is below 12 px, on cut controls and on a drive or battery list that scrolls. Findings (content that does
not fit, page scroll, cut text, cut controls, touch targets under 44 px) go to `artifacts/qa/<language>/summary.txt`
and `report.json`, with a screenshot per layout and screen. Nothing is published.

**Phone fit**: on a phone or tablet no widget may be cut off or scroll inside its card:

```powershell
powershell -File scripts/showcase/Test-Fit.ps1 -Target phone              # every widget on phone and tablet sizes, -Language en|de
powershell -File scripts/showcase/Test-Fit.ps1 -Target phone -Quick
powershell -File scripts/showcase/Test-Fit.ps1 -Target phone -MinSizes    # measures each widget's smallest size on a device
```

It renders the phone page with demo data on phone and tablet sizes (Android app and earlier paired browser, iPhone and
iPad Home Screen sizes, upright and turned, text sizes 70 %, 90 %, 100 % and 140 %; `-MinSizes` measures at 100 % and
140 % only) and reports cut text, half lines, inner scrolling and anything outside its card. Findings and screenshots go
to `artifacts/qa/phonefit-<language>/`.

**Widget by widget**: every kind of widget, with its variants and states, at every size from its smallest one on:

```powershell
powershell -File scripts/showcase/Test-Fit.ps1 -Sweep                       # on the dashboard, in eight window sizes
powershell -File scripts/showcase/Test-Fit.ps1 -Sweep -Kinds clock,notes    # only these; -Look adds contact sheets
powershell -File scripts/showcase/Test-Fit.ps1 -Target phone -Sweep         # on phones and tablets
```

The check on the dashboard fails when text is cut off or broken, parts lie on each other or a control cannot be hit;
`-Design glass`, `-Light` and `-TextSize 1.4` look at it in another style. The tables (`sweep.txt`) and pictures go to
`artifacts/qa/panelfit-<language>/` and `artifacts/qa/phonefit-<language>/`.

**Every place of the program**: cards, windows, sheets, dialogs, settings, the setup, messages, and what is shown when
something is empty, away or not allowed, on the PC, a phone and a tablet (in `src/ui`, after `npm run build`):

```powershell
npx playwright test -c playwright.showcase.config.ts everywhere -g sheets                      # contact sheets, one per kind
npx playwright test -c playwright.showcase.config.ts everywhere -g "matrix pc classic-de-100"  # one machine in one look
```

The matrix opens each place once and turns it through every size while it stays open. It fails when text is cut off, parts
lie on each other, a target is smaller than 44 px, the page scrolls or a window closes by itself. A look is a theme, a
language and a text size; `EMBERDECK_EVERY_LOOKS=all` offers all 18. A new window gets a line in
`showcase/everywherePlaces.ts`. Findings go to `artifacts/qa/everywhere/`.

**Phone & tablet window**: it must look right in every size, stay still where nothing should move, and do what it says:

```powershell
powershell -File scripts/showcase/Test-Studio.ps1                      # everything, German and English; -Language de|en|both
powershell -File scripts/showcase/Test-Studio.ps1 -SkipBuild -Quick    # a few sizes and designs only
powershell -File scripts/showcase/Test-Studio.ps1 -SkipBuild -Only look,calm
```

It starts the real Debug host with an empty data folder and invented devices. The parts (`-Only`):

- `self`: builds known faults into the window and fails when one of them goes unnoticed.
- `look`: the window from 800×480 to 1920×1040, in both designs, dark and light, with usual and large text: cut or
  covered text and controls, small touch targets, low contrast, text in the wrong language.
- `calm`: nothing jumps when the device turns, a card is chosen, a menu opens or another page shows.
- `way`: every step with the mouse, a simulated finger and the keyboard.
- `kept`: everything a device could be set to and arranged with before there was this window, the settings page of
  phones and tablets, and what the update arranges anew, there and back.
- `kinds`: every widget in its three sizes on both sides of a phone and a tablet, and its settings.
- `fluid`: how long the window works in one go while a card is dragged, and how fast it opens.

Findings, a summary and a picture per case go to `artifacts/qa/studio-<language>/`. `-Shards 12 -Share 3` runs only the
third of twelve shares, so that no run takes long; the report adds the shares up. `-Match "way mouse .* 1280x720"` runs
only the cases whose name the expression finds. The check does not replace a test on real phones and tablets.

The guided tour has a check of its own, `src/ui/showcase/tour.showcase.ts`: every step, for every use of EmberDeck, with
and without paired devices, in German and English; what's new also in any window size, design, brightness and text size, and
with the cards it is about on the page shown, on another one or nowhere. Afterwards the dashboard has to be as before. The
top of the file says how to start it.

### Android app

The optional Android app (`android/`) is a thin Java shell around a WebView, built without Gradle and without
third-party libraries, only with the Android SDK's own tools:

```powershell
powershell -File scripts/android/Install-AndroidToolchain.ps1   # JDK 21 + Android SDK outside the repo (pinned checksums)
powershell -File scripts/android/Build-Apk.ps1 -Debug           # debuggable APK in android/out/
powershell -File scripts/android/Test-AndroidLogic.ps1          # pure Java tests (also in CI)
powershell -File scripts/android/Test-AndroidApp.ps1            # emulator bench; -Wifi, -UseHostCommands; exit 2 = skipped
powershell -File scripts/android/Test-AndroidShare.ps1          # emulator bench: notifications and files; -Reboot, -Pictures
```

The tools go to `-Sdk`, `EMBERDECK_ANDROID_SDK` or the folder `EmberDeck-android-sdk` beside the repository; nothing is
installed system-wide. `Test-AndroidApp.ps1` needs the Android emulator with its AVD (`EmberDeck_Pixel_API35` by
default); it starts a Debug host of this working copy with a temporary data folder, installs the debug APK, pairs it
over the emulated cable and checks full screen, keep-awake, orientation, cable out and back, the cable proof against a
program that took the port over, and that another app cannot pass addresses to the app. Its own cable rule is set like
EmberDeck's, on the phone's `127.0.0.1` only (through the adb server's protocol; `android-cdp.mjs reverse`), and it
checks with `netstat`/`ss` in the adb shell that the port never listens on every address. A pairing launch right after
a foreign pairing page (also one that keeps its connections open for 10 minutes) must restart the app's process and
load EmberDeck's page, never the foreign one. It also takes a landscape picture, checks the widgets' states and, with
`-Wifi`, that the Wi-Fi page reaches the dashboard with the key from the app. `-UseHostCommands` runs EmberDeck's own USB way instead of a loopback test: the Debug host needs
`android\EmberDeck.apk` beside it and is built with `-p:AndroidApkSha256=…`, `-p:AndroidAppVersionCode=…` and
`-p:AndroidAppVersionName=…`; the bench confirms the host's pairing window through UI Automation, and steps 8 to 10
run only without it. `-UseHostCommands -Wifi` exits with code 2, because the host's Wi-Fi listener needs a Windows Firewall
rule that the bench never adds. Without an emulator it says "SKIPPED" and exits with code 2, never with a silent pass.
Release builds (`Build-Apk.ps1 -Release`, called by `scripts/Build.ps1`) need the release signing key, which only exists
on the release PC ([docs/RELEASE.md](RELEASE.md#android-app)). Raise `versionCode` in `android/version.properties`
whenever `android/` changes for a release.

### Host smoke test

A quick check that the built host starts, with a data folder of its own and without touching your AI accounts:

```powershell
$data = Join-Path $env:TEMP 'EmberDeckSmoke'
& .\src\EmberDeck\bin\Debug\net10.0-windows10.0.19041.0\EmberDeck.exe "--data-dir=$data" --no-agents
# window opens, the dashboard updates, close it; then:
Remove-Item -Recurse -Force $data
```

Both are developer parameters and work in Debug and Release builds. `--data-dir` gives the copy an empty data folder
and its own instance lock; your profile, the Windows autostart and the installed EmberDeck stay untouched. Screenshots, clips and files from a phone go into the normal folders (Pictures, Videos,
Downloads) all the same; only a copy that a program drives (`--inspect-ui`) keeps them in its data folder.
`--no-agents` connects no AI agent, neither Codex nor Claude: not at start, not later and not on a command (those
answer with an error). Both agents show as not connected, nothing else is switched off, and the start line in that
folder's `emberdeck.log` ends with `no-agents`. `Update-Showcase.ps1` starts its host the same way. A copy started
with only `--data-dir` (like "EmberDeck Dev") keeps the agents, so AI features can still be tried there, the Claude
limits included. A copy that a program drives (`--inspect-ui`) never asks for the limits, because each question uses a
little of your account.

A Debug build never locks, sleeps, ends or darkens Windows: the PC actions say so instead of running, because scripts click in such
copies. `--pc-actions` allows them for a trial by hand; no script and no test passes it, and a release does not know it
(`scripts/security/Test-ReleaseArtifacts.ps1` looks for it). `--hdr-switch` does the same for HDR: without it a Debug build reads the
HDR state of your screens but never switches one.

## Security gate

Every commit and push runs `scripts/security/Invoke-SecurityAudit.ps1` through Git hooks; GitHub Actions repeat the
checks (`security.yml`, `codeql.yml`).

```powershell
powershell -File scripts/security/Install-SecurityTools.ps1   # pinned scanners, SHA-256 checked, into .tools/security
powershell -File scripts/security/Install-Hooks.ps1           # pre-commit and pre-push
powershell -File scripts/security/Invoke-SecurityAudit.ps1 -Mode Full
```

The gate checks secrets (gitleaks, TruffleHog), personal data in files and commit identities, forbidden files,
dependencies (OSV), static analysis (Semgrep), workflow security (zizmor) and the build policy. A missing scanner is a
failure. Reviewed TruffleHog false positives (artificial test addresses) are listed once, with their reason, in
`scripts/security/trufflehog-exceptions.json`; the gate and CI both run TruffleHog through
`scripts/security/Invoke-TruffleHog.ps1` and drop exactly those.

The scanners and the two test suites run at the same time; the report in `artifacts/security/` shows the time of every
check. Vitest, the .NET tests and Semgrep reuse their last pass when git proves that nothing they depend on changed
since (`scripts/security/GateScope.ps1`; the report names the state it holds for); secret scans, privacy, dependency
advisories and the release build never reuse anything. `-Fresh` runs everything again. Which check runs for which kind
of change, and the measurements behind it, are in [docs/RELEASE.md](RELEASE.md#release-gate-was-wann-läuft). Put your own identifiers (user name, e-mail, PC name, Home Assistant address) as regular expressions into
`.security-local/private-patterns.txt` (template: `scripts/security/private-patterns.example.txt`); that file is never
committed.

## Screenshots and clips

The images in `docs/media` and `docs/assets` come from the real application with invented demonstration data:

```powershell
powershell -File scripts/release/Install-ReleaseTools.ps1     # gh, lychee, ffmpeg (portable, pinned)
powershell -File scripts/showcase/Update-Showcase.ps1          # all scenes; -Only views,themes or clip-views for a subset
```

The pictures show the English interface (`-Language de` renders German ones). English runs list any German text they
find in the views in `artifacts/german-leftovers.txt`; fix those in the code, not in the pictures. Before the version in
the project is raised, `$env:EMBERDECK_SHOWCASE_VERSION = '0.36.0'` sets the one the pictures name (**Help & info**).

The script builds the Debug host, starts it with an empty temporary data folder, and runs
`src/ui/showcase/capture.showcase.ts`. A bridge shim (`src/ui/showcase/shim.ts`) drops every event the host pushes,
shows the demo data from `demo-data.ts` instead, and answers every command that would change something (volume,
programs, Home Assistant, AI agents) locally; only profile and backup commands reach the isolated host. The capture
stops if a name, path or other string from this PC's real data appears in the view. This check is a safety net, not a
proof: review every image before committing it. The demo profiles switch **Reduce motion** off on purpose (with the
current `settings.schema`, so the one-time migrations leave them alone): the pictures and clips show each theme's
full look. The first-run setup pictures start from a fresh profile and show the default (animations off).

The states of Codex and Claude Code (not installed, signing in, failed and so on) have pictures and a check of their own
without a host, `src/ui/showcase/agents.showcase.ts`; the head of the file says how to run it. So have the AI Center
(`center`) and the views with every card, window and sheet that belongs to them (`gaming`, `development`, `discord`,
`standby`), in portrait and landscape, on the PC, phones and tablets.

The phone and tablet pictures
(`-Only setup-usage,remote-settings,device-center,device-rights,phone-portrait,tablet-landscape`) and the clip
`clip-phone` use the shim's demo status for **Phone & tablet**: three paired devices with neutral names (Demo-iPhone,
Demo-iPad, Demo-Pixel), the documentation address `192.0.2.10` and an invented pairing code; **Over USB (Android)**
shows a finished state (the tool loaded earlier, Demo-Pixel on the cable, no download running; `remote-settings-usb`).
Every `remote.*` command is answered by the shim, so the host's own server, firewall rule, device list and `adb` stay
untouched and nothing is downloaded. The device scenes give the demo iPhone and iPad **Start programs and shortcuts**,
so every card of the demo page is live (the preview never starts anything). In `clip-phone` the shim plays a device
arriving after **Pair a device**: the comparison code is confirmed in a Windows dialog of the host, which a capture of
the WebView cannot show, so the clip goes from the QR code straight to "… is paired." The phone and tablet themselves
are taken from the live preview in the window **Phone & tablet**: the real phone page of the paired demo devices in its
drawn frame (`phone-portrait`, `tablet-landscape`); the privacy check covers that frame too. Single-element pictures are
taken at twice their size, and `Optimize-Media.ps1` scales pictures down to at most 1920 pixels but never up. The README
banners and the social preview place `phone-portrait` beside the panel.

The cards and editors of 0.36 have scenes of their own: `dashboard-evening`, `widget-mixer`, `widget-hdr`,
`widget-capture`, `widget-phone`, `shortcut-editor` and `widget-editor`. Nothing is switched, captured or received for
them. Clips are on only in the two pictures with the Capture card; everywhere else the sign in the menu bar stays out.
The photos "from the phone" are drawn (`demo-photos.ts`). Pairing an iPhone and sending files (`phone-pair-photo`,
`phone-send`) are pages the live preview never shows: `phonePages.ts` opens the built phone page in a headless Microsoft
Edge, answers for the PC and draws the same frame around the picture.
The host itself still runs normally in the background: it reads sensors and media sessions and connects to Discord if
that is set up; none of it reaches the pictures. It is started with `--no-agents`, so it connects no AI agent (no
Codex app server, no Claude sign-in check). The brand images are rendered from `docs/assets/src` with Microsoft Edge. All files are
stripped of metadata.

## Releases

Versions follow Semantic Versioning; the single source is `<Version>` in `src/EmberDeck/EmberDeck.csproj`
(`src/ui/package.json` must match). The repository has a single source too, `<RepositoryUrl>` in the same file: the
updater, the help links and the interface read it from the program (`AppInfo.Repository`), `scripts/Build.ps1` from the
project file. To prepare a release:

```powershell
powershell -File scripts/release/Prepare-Release.ps1 -Version 0.18.0
```

Before it changes anything it stops when the interface changed visibly since the last tag (stylesheets, components,
dock and layout code: 100 changed lines or 8 files) and the new minor version has no what's-new tour in
`src/ui/src/onboarding/newsTour.ts`; `-NoTour "<reason>"` releases without one on purpose and keeps the reason in
`artifacts/release-notes/`. It updates the version, checks the changelog and the in-app "what's new", runs the tests
and the release security gate, builds the installer, SBOM, checksums and the update signature, and writes the release
notes to `artifacts/release-notes/v<version>.md`. The Android app belongs to every release: Prepare-Release checks that
the APK is built and signed with the release certificate, that `android/version.properties` was raised when the app
changed, and runs the app's logic tests and both emulator tests; without an emulator the release is blocked unless
`-SkipAndroidE2E "<reason>"` is given. The phone page is tested on the virtual iPhone in the same way (`-SkipIPhone
"<reason>"`), beside the emulator when the memory is enough for both. Nothing is pushed. Publishing is a separate, explicit step
(`scripts/release/Publish-Release.ps1`) that creates a **draft** GitHub release; the version tag only appears when the
draft is published. Details: [docs/RELEASE.md](RELEASE.md).

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md). In short: keep tests green, keep the security gate passing, never commit
personal data or credentials, and explain new dependencies.

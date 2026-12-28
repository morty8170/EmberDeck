# Third-party notices

EmberDeck's own code is licensed under the [MIT License](LICENSE). The components below keep their own licences. The
release build puts the licence texts of the bundled components into the `licenses` folder of the installation (from
the packages themselves and from [`licenses/`](licenses) in this repository).

## Bundled with the application

| Component | Version | Licence |
| --- | --- | --- |
| .NET runtime and Windows Desktop runtime (self-contained) | 10.0.x, see `global.json` | MIT, with the included third-party notices |
| ASP.NET Core runtime (self-contained; Kestrel serves the optional phone and tablet display in the home network) | 10.0.x, see `global.json` | MIT, with the included third-party notices |
| React, React DOM, Scheduler | 19.3.1 / 19.3.1 / 0.28.0 | MIT |
| [liquid-glass-react](https://github.com/rdev/liquid-glass-react) (adapted SVG refraction filter) | 1.1.1 | [MIT](licenses/liquid-glass-react.txt) |
| GridStack | 14.1.1 | MIT |
| @noble/hashes (HMAC-SHA256 of the phone and tablet display) | 2.5.1 | MIT |
| qr (QR code for pairing a phone or tablet: drawing it and reading it from a photo) | 0.7.2 | MIT or Apache License 2.0 |
| Lucide React (icons) | 1.94.0 | ISC |
| Microsoft.Web.WebView2 (SDK loader) | 1.0.4402.50 | [Microsoft WebView2 SDK licence](https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4402.50/License) |
| NAudio | 3.4.0 | MIT |
| LibreHardwareMonitorLib | 0.9.6 | Mozilla Public License 2.0 |
| BlackSharp.Core, DiskInfoToolkit, RAMSPDToolkit-NDD (via LibreHardwareMonitor) | 1.0.7 / 1.1.2 / 1.4.2 | Mozilla Public License 2.0 |
| HidSharp (via LibreHardwareMonitor) | 2.6.4 | Apache License 2.0 |
| Microsoft.Diagnostics.Tracing.TraceEvent (with Dia2Lib, TraceReloggerLib) | 4.0.2 | MIT; the included `KernelTraceControl.dll` and `msdia140.dll` under the Microsoft terms of the package |
| Microsoft.Diagnostics.NETCore.Client, Mono.Posix.NETStandard (with its native helpers) | 0.2.661903 / 1.0.0 | MIT |
| Further .NET packages (System.*, Microsoft.Extensions.*, System.ServiceProcess.ServiceController) | see `src/EmberDeck/packages.lock.json` and `src/EmberDeck.CpuSensor/packages.lock.json` | MIT |

The MPL 2.0 libraries are used unmodified as libraries. Their source code is available at
[LibreHardwareMonitor v0.9.6](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/tree/v0.9.6),
[BlackSharp](https://github.com/Blacktempel/BlackSharp), [DiskInfoToolkit](https://github.com/Blacktempel/DiskInfoToolkit)
and [RAMSPDToolkit](https://github.com/Blacktempel/RAMSPDToolkit). Other sources:
[HidSharp](https://github.com/IntergatedCircuits/HidSharp), [TraceEvent / PerfView](https://github.com/microsoft/perfview),
[NAudio](https://github.com/naudio/NAudio), [GridStack](https://github.com/gridstack/gridstack.js),
[Lucide](https://lucide.dev/license), [qr](https://github.com/paulmillr/qr).

## Used by the setup and the build

| Component | Use | Licence |
| --- | --- | --- |
| Inno Setup 7.1.1 | Installer engine (build tool; its setup runtime is part of the installer) | [Inno Setup License](https://jrsoftware.org/files/is/license.txt): free use, including commercial, provided the copyright notices stay. The authors ask commercial users to buy a licence; EmberDeck is a free, non-commercial project. |
| PawnIO 2.2.0 | Driver for the CPU temperature (Intel, AMD Ryzen). **Not shipped with EmberDeck**: on such PCs without the driver, the setup "for all users" downloads the official, signed installer from [namazso/PawnIO.Setup](https://github.com/namazso/PawnIO.Setup) (pre-selected, can be unticked) and checks its checksum and signature. | GPL-2.0, installed as a separate program |
| Microsoft Edge WebView2 Runtime | Required by the app. Not shipped; the setup can download Microsoft's installer. | Microsoft terms |
| Android SDK Platform-Tools (`adb`) | Optional, only for **Over USB (Android)** (**Per USB (Android)**). **Not shipped with EmberDeck**: EmberDeck uses an `adb` you installed, or, after you ask for it (**Load the Android tool**, **Android-Werkzeug laden**, or switching **Allow the USB connection** on by hand with none found), downloads Google's package from `dl.google.com` into your data folder (size, checksum and Google's signature checked). The download is yours, under Google's terms. | [Android SDK License](https://developer.android.com/studio/terms) |

## Services and data used at run time

| Service | Use | Terms |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) | Weather data, after you choose a location | Data under CC BY 4.0; the free API is for non-commercial use ([terms](https://open-meteo.com/en/terms)) |
| [SteamGridDB](https://www.steamgriddb.com/) | Optional game artwork with your own API key | SteamGridDB terms |
| Steam public images | Covers of installed Steam games | Images remain the property of their owners; shown only on your own PC |
| [Cloudflare](https://www.cloudflare.com/) speed test endpoints (`speed.cloudflare.com`) | The speed test in the network detail view, only when you start it ([privacy](docs/PRIVACY.md#connections-to-the-outside)) | Cloudflare's [website terms](https://www.cloudflare.com/website-terms/) and [privacy policy](https://www.cloudflare.com/privacypolicy/). The endpoints have no terms of their own for other programs, so the provider is interchangeable in EmberDeck. The requests follow the pattern of Cloudflare's MIT-licensed reference library [cloudflare/speedtest](https://github.com/cloudflare/speedtest); none of its code is included |
| [LibreSpeed](https://librespeed.org/) server in Frankfurt (`fra.speedtest.clouvider.net`), run by [Clouvider](https://www.clouvider.com/) | The speed test in the network detail view, only when you choose **LibreSpeed** as the test provider and start it ([privacy](docs/PRIVACY.md#connections-to-the-outside)) | One of the public servers in LibreSpeed's own list; the operator's terms apply. EmberDeck follows the documented endpoints of the LibreSpeed server software; none of its code is included |
| Discord, Home Assistant, Codex, Claude Code | Optional integrations with the programs you have installed and signed in to | Their own terms; EmberDeck does not redistribute any of them |

EmberDeck does not ship or embed Codex, Claude Code or any SDK that uses their subscriptions; it starts the original
programs installed on your PC. No paid API connections are set up.

## Design references

The rules for glass surfaces follow the public guidance on Apple's Liquid Glass design, translated into our own CSS
([DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)). No Apple code, assets or text are included. The EmberDeck logo, themes,
backgrounds and the demonstration artwork in `docs/` are original to this project and covered by its licence.

Product names and trademarks belong to their owners and are used only to describe compatibility.

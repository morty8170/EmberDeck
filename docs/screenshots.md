# Screenshot gallery

> [!NOTE]
> All pictures show the real EmberDeck application (version 0.17.0 and later, WebView2 host) with **invented demonstration
> data**: the songs, games, people, devices, appointments and AI tasks do not exist, and the album and game art was
> drawn for the demo. Sensor values move like on a real PC but are simulated. The pictures show the English interface
> (German is one tap away). They are produced by `scripts/showcase/Update-Showcase.ps1`
> ([how it works](development.md#screenshots-and-clips)). Apart from the setup, they show **Reduce motion** switched
> off, so particles and animations are visible; in a new installation it is on until you switch it off.

## Views

| | |
| --- | --- |
| ![Home view with clock, weather, music, hardware, PC controls and shortcuts](media/view-overview.webp) | ![Gaming view: the frame rate on the game's picture, the line of the last ten minutes, graphics card, processor and RAM, the people of a call and a row of large keys](media/view-gaming.webp) |
| **Home**, the default template *Balanced* | **Gaming** while a game runs |
| ![Media view with the cover as a record, its ring as the timeline, the open players, the buttons and the volume](media/view-media.webp) | ![Development view with what Codex and Claude Code do right now, their usage limits and the last hour](media/view-development.webp) |
| **Media** | **Development** (Codex and Claude Code are optional) |
| ![Discord view during a call: the channels with the people in them, four round faces, the chat and the large microphone key](media/view-discord.webp) | ![Standby view with a very large clock on black and the next appointment](media/view-standby.webp) |
| **Discord** (needs the Discord integration) | **Standby** |

## Small panels

| | |
| --- | --- |
| ![The Home view on a 1024 by 600 panel](media/overview-1024x600.webp) | ![The Home view on an 800 by 480 panel](media/overview-800x480.webp) |
| 1024 × 600 (7-inch panels) | 800 × 480 |
| ![The Home view on a 600 by 1024 portrait panel, arranged in its own six-column grid](media/overview-portrait-600x1024.webp) | ![The Design step of the setup on an 800 by 480 panel with a large live preview](media/setup-design-800x480.webp) |
| 600 × 1024, portrait (own arrangement) | Setup step **Design** at 800 × 480 |

## The 24-column grid

![The Home view in the 24-column grid: a low clock and network card, the hardware widget with lowest and highest temperatures, the media widget with a round cover and the music as a wave around it, PC controls and weather](media/overview-fine-grid.webp)

**24 columns · extra fine**: clock and network lower than the 12-column grid allows, **Show min/max temperature** on
the hardware widget (off by default) and the media widget's **Visualizer** as a **Wave** (the default).

## Dashboard templates

| | |
| --- | --- |
| ![System monitor template with large CPU, GPU and RAM graphs](media/preset-monitor.webp) | ![Smart home template with home switches, appointments, clock and weather](media/preset-smarthome.webp) |
| **System monitor** | **Smart home** (needs Home Assistant) |
| ![Media template with a large player, mixer and audio device](media/preset-media.webp) | ![AI and development template with tasks, limits and a focus timer](media/preset-ai.webp) |
| **Media** | **AI & development** |
| ![Minimal template with a large clock, weather and music](media/preset-minimal.webp) | ![Everyday template with analog clock, notes, checklist, picture frame, drives and batteries](media/preset-daily.webp) |
| **Minimal** | **Everyday** |
| ![Theme settings](media/settings-themes.webp) | ![Appearance settings with the language choice](media/settings.webp) |
| Theme settings | Settings → Appearance |

## Themes

| | |
| --- | --- |
| ![Neon horizon theme](media/theme-cyber.webp) | ![Light Cherry blossom theme](media/theme-sakura-light.webp) |
| **Neon horizon** | **Cherry blossom**, light |
| ![Deep sea theme](media/theme-ocean.webp) | ![Winter magic theme](media/theme-winter.webp) |
| **Deep sea** | **Winter magic** |
| ![Light Honey bear theme](media/theme-bear-light.webp) | ![Christmas Eve theme](media/theme-xmas.webp) |
| **Honey bear**, light | **Christmas Eve**, from 1 December to 6 January |

## Editing

| | |
| --- | --- |
| ![Edit mode: dots show the grid, every widget has a dashed line and a round grip, the chosen one its tools beside it, with the edit bar below](media/edit-mode.webp) | ![Widget library](media/widget-library.webp) |
| **Customise layout** | The widget library |
| ![The editor of the shortcuts card: the shelf with open programs, games and apps at the left, the real card with nine buttons at the right](media/shortcut-editor.webp) | ![The editor of a custom widget: the shelf with the PC's values at the left, the real widget My PC with three rings, the download and a button at the right](media/widget-editor.webp) |
| [Shortcuts](user-guide.md#shortcuts-pc-actions-and-hotkeys), built right on the dashboard | [A widget of your own](user-guide.md#your-own-widgets) |

## Mixer, HDR, captures and what comes from your phone

The programs, messages, photos and screenshots are invented and drawn for the demo; no screen was switched or captured.
Clips are switched on in these pictures, so the sign for the last seconds stands at the end of the menu bar.

![A Home page for a game evening: clock, HDR switches for two screens, nine shortcuts, music, keys for screenshots and clips, From your phone and the audio mixer](media/dashboard-evening.webp)

| | |
| --- | --- |
| ![The Audio mixer widget with the output, a game, a chat, music and the microphone](media/widget-mixer.webp) | ![The Capture card with the keys Screenshot, Area and Last 30 s, the clip just saved and an earlier screenshot](media/widget-capture.webp) |
| **Audio mixer**: your game and what you hear, every app once | [**Capture**](user-guide.md#screenshots): a screenshot, an area or the last seconds as a clip (off until you switch it on) |
| ![The widget From your phone with two notifications and three photos](media/widget-phone.webp) | ![The HDR widget with one switch for each of two screens](media/widget-hdr.webp) |
| **From your phone** (optional): notifications of an Android phone, photos and files | **HDR**: one switch per screen that supports it |

## Widget library, clock designs and hardware details

The hardware values, drive names and speed test results are invented demonstration data.

| | |
| --- | --- |
| ![Widget library with the Hardware widget live on the right, its sizes and quick options](media/widget-library.webp) | ![Widget library with Home switches chosen while Home Assistant is not connected: the real not-connected state and Set up](media/widget-library-setup.webp) |
| [The widget library](user-guide.md#the-widget-library): the chosen widget live, its sizes and quick option | A widget that needs a connection says so and offers **Set up** |
| ![Twelve clock designs side by side](media/clock-designs.webp) | ![The clock's settings with the design picker](media/clock-editor.webp) |
| [Clock designs](user-guide.md#clock-designs) | A clock's settings: a small preview of every design |
| ![Processor detail view with clock, temperature, the top programs and the last hour](media/hardware-details.webp) | ![Network view with a finished speed test and the recent measurements](media/speedtest.webp) |
| [Hardware details](user-guide.md#hardware-details-and-speed-test): CPU, GPU, RAM, drives, network, temperatures | The **Speed test** in the network view |
| ![The library on a small 800 by 480 panel with the preview as a page of its own](media/widget-library-small.webp) | ![The processor details in a phone's sheet](media/phone-hardware-sheet.webp) |
| The library on a small panel | The same details on a phone |

## Standby

| | |
| --- | --- |
| ![Settings, Fixed pages, Standby: the six templates as live previews](media/standby-templates.webp) | ![The layout editor on the Standby page](media/standby-editor.webp) |
| [Standby templates](user-guide.md#standby) in **Settings → Fixed pages** | **Customise**: any widget on the Standby page |
| ![Standby with the Bedside template](media/standby-nightstand.webp) | ![Standby with the Clock + weather template](media/standby-clockweather.webp) |
| **Bedside** | **Clock + weather** |
| ![Standby with the Info wall template](media/standby-infowall.webp) | ![Standby with the Minimal OLED template](media/standby-oled.webp) |
| **Info wall** | **Minimal OLED** |
| ![Standby with the Photo frame template and a drawn demo picture](media/standby-photo.webp) | ![The clock screensaver of a phone, set up on the PC under Standby with its clock designs and its picture](media/phone-screensaver.webp) |
| **Photo frame** | [The clock screensaver](phone-and-tablet.md#the-clock-screensaver) of a phone or tablet |

## First-run setup

| | |
| --- | --- |
| ![Welcome screen of the setup with the language choice](media/setup-welcome.webp) | ![Screen step with a map of the connected screens](media/setup-display.webp) |
| Welcome and language | Choose the screen |
| ![Interests step](media/setup-interests.webp) | ![Dashboard step with templates and a live preview](media/setup-preset.webp) |
| Interests | Dashboard template with live preview |
| ![Design step](media/setup-design.webp) | ![Connections step with Home Assistant and the opened Discord guide](media/setup-connections.webp) |
| Design | Connections, with the optional step-by-step guides |
| ![Help and info](media/settings-help.webp) | ![Search in the settings with a typo, the hardware brightness found first](media/settings-search.webp) |
| **Help & info** | Search in the settings (typos are fine) |
| ![Guide page for Discord with numbered steps, the fields and the live status](media/guide-discord.webp) | ![Security and compatibility: Windows blocks one part, the CPU sensor service, confirmed; starting EmberDeck is allowed](media/settings-security.webp) |
| Guide page for an optional integration | **Security & compatibility** (demo state: Smart App Control on) |
| ![What you can do: wait for the signed version, check Smart App Control in four illustrated steps, and the warning before turning it off](media/settings-security-guide.webp) | ![Report a problem: a suspected cause, Home Assistant refuses the token, with its fix and the question whether that helped](media/settings-report.webp) |
| The guide on the same page | **Report a problem**: a suspected cause with its fix (demo state) |
| ![The report preview: summary at the top with id, version, area, suspected cause and system, then save, copy and the Discord forum](media/settings-report-preview.webp) | |
| The report preview, exactly the text of the file | |

## Phone and tablet (optional)

The phone and tablet pictures show the optional [phone and tablet display](phone-and-tablet.md) with invented devices
(Demo-iPhone, Demo-iPad, Demo-Pixel) and the documentation address `192.0.2.10`; the QR code and the short code are
demo values that open nothing. The phone and the tablet are the live preview of a paired demo device in the window
**Phone & tablet**: the real phone page in the generic frame drawn for a paired device (no brand), not a photo of a real
device. For these pictures the demo devices have **Start programs and shortcuts**, so every card is live, the shortcut
tiles too, and the demo Home page has the volume tile and the audio device in place of the media card and mute mic in
place of the PC controls. The live preview never pairs or sends, so those two pictures show the same page in a browser of
its own, drawn in the same frame. Only a tablet has the audio island (not on a page with a media card). The connection dot
appears only on a real phone or tablet, not in the preview.

| | |
| --- | --- |
| ![The EmberDeck dashboard on a phone in portrait in a generic phone frame: clock, weather, the volume tile filled up to its level, the audio device, hardware, mute mic and the shortcut tiles](media/phone-portrait.webp) | ![The EmberDeck dashboard on a tablet in landscape in a generic tablet frame](media/tablet-landscape.webp) |
| Phone, portrait (**Same as the PC**) | Tablet, landscape |
| ![The window Phone and tablet with three demo devices at the top, the widgets to add at the left, the phone with its real page in the middle and its pages at the right](media/device-center.webp) | ![The rights of a demo phone in two parts beside each other: the three answers with the switches of what it may do, and what it may show with the switch for its notifications](media/device-rights.webp) |
| [Arranging a device](phone-and-tablet.md#arranging-and-setting-up-a-device) in the window **Phone & tablet**, half **Design** | **Rights** in the settings of a device (demo state) |
| ![Settings area Phone and tablet: the switch with the state Ready, Open phone and tablet, the paired demo devices as cards and the first parts of More settings](media/remote-settings.webp) | ![Pairing dialog for an iPhone, step Scan the code: the QR code, and the address to type instead](media/remote-settings-pair.webp) |
| **Settings → Phone & tablet** | **Pair a device**, first step for an iPhone (demo QR code) |
| ![Settings section Over USB (Android): the USB connection allowed, ready, and the checklist done with Demo-Pixel connected over USB](media/remote-settings-usb.webp) | ![Setup step How do you want to use EmberDeck with Phone and tablet marked](media/setup-usage.webp) |
| **Over USB (Android)**, the USB assistant finished (demo state) | The setup's first question |
| ![The sheet Send to the PC on a phone: two of four files have arrived, a video is on its way](media/phone-send.webp) | ![EmberDeck on an iPhone before pairing with the button Photograph the QR code](media/phone-pair-photo.webp) |
| [Sending photos and files](phone-and-tablet.md#sending-photos-and-files-to-the-pc) to the PC | [Pairing an iPhone or iPad](phone-and-tablet.md#on-an-iphone-or-ipad) with a photo of the PC's QR code |

### On the road (optional)

| |
| --- |
| ![Settings, Phone and tablet, On the road via Tailscale: the switch is on and the checks are done](media/remote-access.webp) |
| **Settings → Phone & tablet → On the road (via Tailscale)** with demo values: the switch, the checks and the firewall rule ([Remote access](remote-access.md)) |

## Clips

Short videos (MP4, no sound) of the same flows as the animated pictures in the README:
[switching views](media/clip-views.mp4) ·
[editing the layout](media/clip-edit.mp4) ·
[changing the theme](media/clip-themes.mp4) ·
[the setup](media/clip-setup.mp4) ·
[pairing a phone](media/clip-phone.mp4) (the comparison code is confirmed in a Windows dialog of its own, which the
clip does not show; the phone then appears with its real page in the window **Phone & tablet**)

// Start budget of the interface, checked on every build (vite.config.ts): the JavaScript and CSS that load before the
// dashboard shows. The files come from the disk through a virtual host, so the start depends on parsing and compiling
// them, not on a download, and that grows with their size. A build that exceeds the budget fails.
//
// Why a size budget and not a start time: the time depends on the PC and its load (the same build measured 124 to
// 150 ms on one PC in one evening), while the size of a build is exact on every machine and in CI. Measured with the
// showcase demo data and a fake host (Edge headless, built files over a local HTTP server, time until the menu bar
// exists, median of 9 runs), December 2026: 1,429 kB of JavaScript start in 131-135 ms, 512-529 ms with the CPU slowed
// down four times; 1,251 kB (an earlier build) in 124-127 ms. About 3 ms (four times slower CPU: about 10-20 ms) per
// 100 kB. Raise the budget only on purpose, with a new measurement.
//
// Two pages are built (vite.config.ts): the panel ("index", budget above) and the phone and tablet page ("remote",
// remote.html). The phone page loads its interface right after choosing the transport (a dynamic import, so nothing of
// the interface runs before its role is known); that import is part of its start and counts, too. So do the interface's
// own dynamic imports – except the lazy parts a phone never loads (notOnPhoneParts below, ruling R36): the budget
// measures what a phone really loads.

/** Bytes allowed at start: about 10 % above the build of December 2026 (JS 1,428,577, CSS 474,308). JS +1,000 (lane
 * L4's review round: the device editor's minimum for GridStack, the layout form, the measured phone minimums, filled
 * device pages and their limit of twelve; measured 1,570,747) – to be measured again when the lanes are merged. CSS
 * +4,000 (0.35: the prefixed properties iOS 17 needs, about 2.6 kB, vite.config.ts, and the solid surfaces of the Glass
 * design with less transparency; measured 525,026). CSS +1,500 (0.35.3: every hover and focus rule asks for the last input,
 * inputStates.ts; measured 529,597). Not raised for the three kinds of 0.36 (HDR, capture, "Vom Handy": names, symbols and
 * sizes; their cards load when first shown): measured JS 1,541,568 before and 1,543,850 after, CSS 529,680 and 529,755. CSS
 * +500 (0.36: the capture card stands in three shared lists, it has no title row and no pane of its own, 66 bytes on top of the
 * reworked mixer; measured 530,546). JS +2,500 (0.36: clips and captures from a device. Their cards, words and layers and the
 * sign in the menu bar load when they are first needed; what the start has to carry are the host's messages about them in the one
 * catalog for all such messages (839 bytes), the bar's look at whether seconds are being kept, and the loaders; measured
 * JS 1,572,374, 1,570,421 before, CSS 530,076). */
export const startBudget = { js: 1_573_500, css: 531_000 };
/** The phone page: the panel's interface plus pairing, connection screens and the socket protocol (HMAC). About 10 %
 * above its first build (December 2026: JS 1,548,386, CSS 495,080; the panel's start then: JS 1,510,794). It loads
 * over the home network, once per visit. CSS +500 (lane L4's review round: the strip's island slot, cut text kept for
 * screen readers, the page dots' touch target; measured 545,240). CSS +13,500 (lane BUD, all lanes merged: the
 * stylesheets of the direct controls a phone loads with its widgets, 53,513 bytes measured – media, mixer, read-only
 * and info tiles, home, notes and lists, Discord call, timer, PC controls, the shared sheet; the start stylesheets
 * shrank by 46,684 meanwhile (B15 15,111; BUD 19,103 for the setup steps and 12,470 for the settings window's own
 * rules, which load with their part now); measured 558,281). CSS +500 (lane FX4, review F2: the approval card's levels –
 * its text shows less until it fits, its buttons and pager never shrink, a narrow row shows symbols; measured 559,351
 * on its base). CSS +500 (integration: the approval card's fit (FX4) together with the fit polish (FIT); measured
 * 559,595). CSS +500 (phone fit fixes FF2: the Discord head yields before its 44 px buttons, narrow switches show
 * symbols; measured 560,266). CSS +500 (phone fit fixes FF3: prices, GitHub and news rows on small cards; measured
 * 560,885). CSS +500 (phone fit fixes FF1: the timer dial's time and the clock's digits in flat cards; measured
 * 561,142). CSS +1,000 (phone fit fixes FF4: home switches, mixer, network and PC actions in flat cards; measured
 * 562,278). CSS +1,000 (0.31.1: the media card's visible "⋯" button to its sheet beside the title; measured 563,011).
 * CSS +6,000 (0.34, community reports: the picker for an own timer length with its history, 3.4 kB, loaded when first
 * opened but counted here like every part a phone loads; the compact rows and pages of the audio devices card, which the
 * panel has now too, and the timer's own-time and stop buttons; measured 568,845). CSS +4,500 (0.34 polish: the timer ring
 * sizes its text from its own width, the large "Alarm beenden", the shared "Eigene Zeit" cell, the sleep timer's seven-cell
 * grid with its fade-out choice, the picker's two columns with a fixed footer; measured 573,562). JS +30,000 and CSS
 * +29,500 (0.34, lane clock, merged with the widget library: the twelve clock designs beside digital and analog with
 * their stylesheet, loaded when a clock shows one (clock/designs.tsx, about 20 kB JS and 25 kB CSS) but counted here like
 * every part a phone loads, the clock's settings and start part, and its design picker in the library; measured JS
 * 1,723,136, CSS 602,612; the panel's start measured JS 1,475,638, CSS 474,472, within its budget). JS +30,000 and CSS
 * +8,500 (0.34, hardware detail views merged on top: the sheets of the hardware card's rows with the hour of history, the
 * top programs and the speed test, about 26 kB JS and 8 kB CSS in their own part, loaded when a row is first tapped but
 * counted here like every part a phone loads, and their English texts; measured JS 1,757,189, CSS 611,202). JS +7,000
 * (0.34, the way on the road over a private VPN merged on top: the signed VPN frame, the one-tap handover with its hint
 * and the VPN connection chip on the phone page; measured JS 1,764,829, CSS within its budget). JS +3,000 (0.34, the
 * release texts: the 0.34 entry of the release notes in German and English, the news tour's three steps and their English
 * catalog; measured JS 1,767,315). JS +16,000 and CSS +2,000 (0.34, the designable Standby merged on top: the clock
 * screen saver's designs and info lines on phones and tablets, its device-centre options and the Standby's English texts in
 * the start catalogue; measured JS 1,783,726, CSS 613,230). CSS +2,000 (0.34, the Standby's calm cards on its own
 * background, also in the settings' previews, and the dark palette of those previews on black and photos; measured JS
 * 1,784,022, CSS 615,502). JS +2,000 (host services: the reasons of a failed limits or battery read and the clock estimate
 * with their English texts; the build before measured JS 1,785,500, then 1,787,225). JS +5,000 (0.35: the temperatures by
 * part with the tapped sensor and all of them on request, the speed test's failures named by provider, names that contain
 * what a control shows, one rule for the shortcut tiles; measured JS 1,791,032, services merged). CSS +6,000 (0.35:
 * the prefixed properties for iOS 17, the solid surfaces of the Glass design; measured CSS 619,280). JS +275,000 and CSS
 * +78,000 (0.35, all lanes merged: every one of the 34 widgets has a card of its own for phones and tablets, with its
 * layouts for each size, its sheet and its texts in both languages; tasks and notes can be added there; measured JS
 * 2,063,991, CSS 697,305). JS +21,000 and CSS +5,000 (0.35, the theme "Weihnachtsabend": its scene, its figures and its
 * card decoration, about 18 kB JS and 4.5 kB CSS in a part of their own that loads when the theme first shows, but is
 * counted here like every part a phone loads, and about 2.5 kB of palette, names and texts; measured JS 2,084,934, CSS
 * 702,051; the panel's start measured JS 1,569,294, CSS 526,831, within its budget). JS +7,000 and CSS +10,000 (0.35.2:
 * the weather's sheet with its row of hours, the days' bars and its layout for a phone held sideways, 5.6 kB CSS, and the
 * Discord menu of a device with the servers and their voice channels, remote/DiscordSheet.tsx, 4.8 kB CSS; both load with
 * the first card that needs them and are counted here like every part a phone loads; measured JS 2,092,167, CSS 712,214).
 * JS +7,000 and CSS +1,000 (0.35.2: the card of an update the PC has ready, remote/UpdateCard.tsx, 3.7 kB with its
 * English texts, loaded when there is one but counted here like every part a phone loads, and what the page says while the
 * PC installs it; the covers of a large game library a few at a time, widgets/deviceCovers.tsx; what is asked for again
 * after a break in the connection, askAgain.ts; measured JS 2,101,488, CSS 714,989).
 * CSS +2,000 (0.35.3: every hover and focus rule asks for the last input, inputStates.ts; measured 717,083).
 * Not raised for the three kinds of 0.36: a phone loads their names, symbols and sizes, not their cards (notOnPhoneParts);
 * measured JS 2,072,017 before and 2,074,875 after, CSS 717,285 and 717,388.
 * JS +37,000 and CSS +4,500 (0.36, the web app on iPhone and iPad: reading the PC's code from a photo, a part of
 * 39 kB with the QR decoder that loads with the first photo only but is counted here like every part a phone loads; the way
 * to the Home Screen for each browser, the held pairing, the quicker return and their English texts; measured JS 2,139,199,
 * CSS 721,192; the panel's start stays within its budget). JS +7,000 (0.36, that web app together with the three kinds,
 * the two new rights and the tolerance for newer profiles; measured JS 2,145,285). JS +12,000 and CSS +1,000 (0.36, the
 * steps of a shortcut merged on top: what a step may hold and where it came from, actions/stepCheck.ts and asking.ts, about
 * 9 kB that profile.ts, custom.ts and App.tsx bring along though a phone never imports a file, and the question of a device
 * with its rows, widgets/DeviceAsk.tsx; measured JS 2,157,455, CSS 721,805; the panel's start stays within its budget. The
 * 9 kB can go again once the widget editor has a part of its own: then the marks need no place in shared modules).
 * JS +16,000 and CSS +6,500 (0.36: the HDR card, which a phone loads with the first such card (hdr/), with its sheet and its
 * states; measured JS 2,171,786, CSS 727,476).
 * JS +25,500 and CSS +8,000 (0.36, photos and files to the PC, remote/send: 20.8 kB of script and 6.0 kB of styles in a part that loads when the person opens it, never
 * ahead for the road, but is counted here like every part a phone loads; the start itself grew by 4.7 kB and 0.9 kB for the
 * menu row and what the transport tells apart; measured alone JS 2,170,829, CSS 728,297). JS +2,500 (0.36, the menu's way to the
 * phone's notifications in the Android app, remote/NoticeEntry.tsx with its texts; measured on top of
 * all above JS 2,198,825, CSS 734,950). JS +5,000 (0.36, files that are waiting are never lost without a word: what is kept for a
 * page that is loaded anew, what has arrived is recognised, names shortened by measuring; measured JS 2,203,794).
 * JS +4,500 (0.36, all of these merged with the mixer's words before the first audio state; measured JS 2,206,437).
 * JS +3,000 (0.36, "Vom Handy" on the PC merged on top: its card, sheet, message and settings never load on a phone; what does is
 * its option in the shared settings, its place in the search and a banner that leaves a text as it is; measured JS 2,211,064,
 * CSS 728,468).
 * JS +10,000 (0.36: a button carries the symbol of what it does, on a phone as on the PC; 22 of the 95 symbols, editor/signs.ts,
 * were in no part a phone loads, about 9.7 kB before shrinking. They come with the first card that has such a button. The marks of
 * an import, importMarks.ts and actions/asking.ts, left the phone page for it, 3.5 kB; measured JS 2,218,157).
 * JS +2,000 (0.36: the shortcuts card gives a name the place it needs instead of cutting it, a card can show all on purpose, and what
 * belongs to one button goes with it; measured JS 2,221,139).
 * JS +4,000 (0.36, the tour of what's new: a phone shows none, but profile.ts and App.tsx bring its steps along, in German
 * about 2.3 kB, and the way back to the page and the view of before, and when it steps aside; measured JS 2,225,113,
 * 2,221,502 without it; the panel's start 1,570,421 and 1,566,803, within its budget).
 * JS +18,500 (0.36: a phone's own capture card, capture/DeviceCapture.tsx, loaded with the first such card: every state and word of
 * the PC's keys, captureKeys.ts and captureWords.ts, with their English texts, so both say the same. What only the PC shows of
 * captures stays out, notOnPhoneParts, captureWhy.ts and en-capture-pc.ts; measured JS 2,242,956, CSS 728,013).
 * JS +4,500 (0.36, clips switched on and off from a phone: the question, and what clips are and how to switch them on at the PC, with their
 * English texts, capture/DeviceClips.tsx, 6.4 kB in a part that loads with the first tap on such a key but is counted here like every
 * part a phone loads; measured JS 2,247,981, 2,241,623 without it, CSS 728,491; the panel's start 1,572,815, within its budget).
 * JS +1,500 (0.36.1: the switch for "Starting …" in the device's menu, remote/StartNoticeRow.tsx and startNotice.ts, and the words
 * "saved on the PC" after a shortcut's screenshot; measured JS 2,249,510).
 * JS +1,500 (wishes from the community: the strength of the glass, the mixer's "Stumm" for the microphone of calls as well, music apps
 * taken off a media card; what chooses them stays on the PC; measured JS 2,251,231).
 * JS +3,000 (a wish from the community: the sheet of a media card changes over to another player and opens the PC's music apps,
 * media/parts.tsx, and 5 seconds back and forward there and on the card, useSeek.ts and SkipButton.tsx, 4.8 kB in the
 * part that loads with the first media card; what only the PC shows left the phone page for it, widgets/PanelMedia.tsx with its
 * styles; measured JS 2,253,619, 2,248,829 before, CSS 735,442; the panel's start 1,572,646, within its budget). */
export const remoteBudget = { js: 2_255_000, css: 736_000 };

/**
 * Lazy parts of the shared interface that a phone or tablet never loads, by the module its dynamic import loads (path
 * below src/ui/src). Reviewed list: each loader goes
 * through notOnPhone.ts, which refuses on a phone (role "remote"), and a test checks that no other dynamic import of
 * these modules exists. Their chunks, and chunks reached only through them, do not count to the phone page's start;
 * a chunk the phone also reaches otherwise (a static import, or another dynamic import) still counts. Chunks are never
 * left out by name or size. New preview-only or panel-only parts join here after review (with their notOnPhone loader).
 */
export const notOnPhoneParts: readonly { module: string; why: string }[] = [
  { module: "onboarding/Setup.tsx", why: "the setup: App shows it on the PC only" },
  { module: "dialogs/RemoteSettings.tsx", why: "the settings area \"Handy & Tablet\": a device never opens the settings" },
  { module: "devices/studio/Studio.tsx", why: "the studio for phones and tablets (\"Handy & Tablet\"): the PC's" },
  { module: "devices/PairDialog.tsx", why: "the pairing dialog: the PC's" },
  { module: "report/ProblemReportPanel.tsx", why: "the settings area \"Problem melden\": a device never opens the settings" },
  { module: "SecurityPanel.tsx", why: "the settings area for security and compatibility: a device never opens the settings" },
  { module: "dialogs/RemoteTroubleshoot.tsx", why: "the PC's help for a device that does not connect: opened from the PC's settings, device centre, pairing dialog and setup only (a phone has its own help, remote/PcHelp.tsx); its English (en-troubleshoot.ts) comes with it" },
  { module: "dialogs/SettingsDialog.tsx", why: "the settings window (shell/PanelDialogs.tsx) with the sections only it shows: a device never opens the settings" },
  { module: "onboarding/HelpPanel.tsx", why: "\"Hilfe & Info\" in the settings window (shell/PanelDialogs.tsx): a device never opens the settings" },
  { module: "onboarding/whatsNew.ts", why: "the release notes (onboarding/releaseNotes.ts): what's new after an update and \"Hilfe & Info\"; a device shows no tour, no hint cards and no settings" },
  { module: "usage/ConsentDialog.tsx", why: "the one-time question about the anonymous usage numbers: App shows it on the PC only" },
  { module: "onboarding/NewsSpotlight.tsx", why: "\"Neu in EmberDeck\" as the large card after an update: App shows it on the PC only" },
  { module: "onboarding/Tour.tsx", why: "the tour's card and spotlight: App shows a tour on the PC only" },
  { module: "DiscordText.tsx", why: "Text channels load only in the PC's Discord dialog, after opting in." },
  { module: "dialogs/WidgetLibrary.tsx", why: "the widget library with its live preview (0.34): opened from the PC's layout editor only (dialogs/lazyLibrary.tsx); a device never edits a layout" },
  { module: "development/DevelopmentPage.tsx", why: "the view \"Development\" of the PC (ModePages.tsx): a device has a page of its own (development/DeviceDevelopment.tsx)" },
  { module: "widgets/AgentPanel.tsx", why: "the card of Codex or Claude of a page on the PC (widgets/Agents.tsx): a device has a card of its own (remote/AgentOverview.tsx)" },
  { module: "widgets/DiscordPanel.tsx", why: "the Discord card of a page on the PC (widgets/Discord.tsx): a device has a card of its own (remote/DiscordCard.tsx)" },
  { module: "discord/DiscordWindow.tsx", why: "the Discord window of the PC with the stream tools (shell/PanelDialogs.tsx): a device has a menu of its own (remote/DiscordSheet.tsx)" },
  { module: "discord/PanelPage.tsx", why: "the Discord page of the PC (ModePages.tsx): a device has the same page with its own rights and channels (remote/DeviceDiscordPage.tsx)" },
  { module: "GuidePage.tsx", why: "the guide pages of the optional integrations (guidePages.tsx): opened from the settings and from cards of the PC only" },
  { module: "widgets/HomePanel.tsx", why: "the home switches of a page on the PC (extraWidgets.tsx): a device has tiles of its own (widgets/direct/EvenTiles.tsx, widgets/HomeDirect.tsx)" },
  { module: "media/MediaPage.tsx", why: "the media view of the PC (ModePages.tsx): a device shows the same player, media/Stage.tsx, in its own view (remote/DeviceViews.tsx)" },
  { module: "widgets/MediaPanel.tsx", why: "the media card of a page on the PC while something plays (widgets/Media.tsx): a device has one of its own (widgets/MediaDirect.tsx)" },
  { module: "widgets/PanelMedia.tsx", why: "the media card of a page on the PC while nothing plays (widgets/Media.tsx): a device has a card of its own (widgets/DeviceMusic.tsx)" },
  { module: "media/MediaWindow.tsx", why: "the window behind \"⋯\" of a media card on the PC (widgets/Media.tsx): a device has a sheet with the same player (widgets/MediaDirect.tsx)" },
  { module: "widgets/AudioPanel.tsx", why: "the mixer card, the large mixer and the volume card of the PC (widgets/audioPanelParts.ts): a device has cards of its own (widgets/AudioDirect.tsx)" },
  { module: "widgets/MixerApps.tsx", why: "the mixer's list of programs (widgets/mixerAppsParts.tsx): programs are chosen at the PC, a device never writes the profile" },
  { module: "capture/CaptureCard.tsx", why: "the capture card of a page on the PC (widgets/lateCards.tsx): a device has one of its own (capture/DeviceCapture.tsx)" },
  { module: "capture/CaptureLayers.tsx", why: "what the capture card opens (capture/CaptureCard.tsx): the PC's, as the card" },
  { module: "dialogs/widgetSettingsWindow.tsx", why: "a card's settings (dialogs/lazyWidgetSettings.tsx): a card is set up on the PC" },
  { module: "WidgetSetup.tsx", why: "the choice of prices, feeds and repositories right on a card (lateSetup.ts): it changes the profile, which only the PC does" },
  { module: "dialogs/SensorOptions.tsx", why: "the hardware card's own options (dialogs/WidgetSettings.tsx): a card is set up on the PC" },
  { module: "dialogs/HomeEntities.tsx", why: "the choice of a home card's switches (dialogs/WidgetSettings.tsx): a card is set up on the PC" },
  { module: "dialogs/MusicAppsChoice.tsx", why: "the music apps a device's media card offers (dialogs/WidgetSettings.tsx): a card is set up on the PC" },
  { module: "capture/CaptureCardSettings.tsx", why: "the capture card's own settings (dialogs/WidgetSettings.tsx): a card is set up on the PC" },
  { module: "capture/CaptureSettings.tsx", why: "the settings area \"Aufnahme\": a device never opens the settings" },
  { module: "capture/ClipSign.tsx", why: "the sign for the last seconds in the PC's menu bar and in the window \"Handy & Tablet\" (capture/clips.ts): a device has neither, its card says it" },
  { module: "capture/captureAnswer.ts", why: "how a screenshot ended, for a button on the PC (capture/shotAnswer.ts): a device gets the host's answer" },
  { module: "phone/PhoneCard.tsx", why: "\"Vom Handy\" (widgets.tsx): what a phone sent stays on the PC and never goes to a device" },
  { module: "phone/PhoneDesk.tsx", why: "a phone's notification as a message on the PC's deck (App.tsx): no device ever gets one" },
  { module: "phone/PhoneSheet.tsx", why: "the whole texts of a phone's notifications (phone/PhoneDesk.tsx): App has it on the PC only" },
  { module: "phone/PhoneSettings.tsx", why: "the settings of \"Vom Handy\" (FeatureSettings.tsx): a device never shows that card" },
  { module: "gaming/GamingPage.tsx", why: "the PC's Gaming page (ModePages.tsx): a device draws the same scene with its own data and rights (gaming/DeviceGaming.tsx)" },
  { module: "gaming/PanelGames.tsx", why: "the game card of a page on the PC (widgets/Games.tsx): a device has one of its own (widgets/GamesDirect.tsx)" },
  { module: "gaming/LibraryDialog.tsx", why: "the window with the whole game library (GamesLibrary.tsx): names, hidden and added games are the PC's; a device only starts games" },
  { module: "agents/Center.tsx", why: "the KI-Center (agents/lazyCenter.tsx): a device has the agents' card and their requests, never a task of its own" },
  { module: "CardTools.tsx", why: "the tools of a card in the layout editor (Grid.tsx): the panel's; a device never edits a layout" },
  { module: "editor/PanelEditor.tsx", why: "the editor of own widgets (editor/): App opens it on the PC only; a device never edits" },
  { module: "editor/StudioEditor.tsx", why: "the same editor over the window \"Handy & Tablet\" (devices/studio/Studio.tsx): the PC's" },
  { module: "shell/RequestNotice.tsx", why: "where a request that waits is said (the menu bar's entry, a pill): App shows it on the PC only; a device answers on its card (remote/DeviceApprovals.tsx)" },
  { module: "shell/agreeing.ts", why: "what a yes to the question before a start changes in the profile (shell/useAgreedSteps.ts), which only the panel owns" },
  { module: "onboarding/fileMarks.ts", why: "the marks of a file that is taken over (onboarding/Recovery.tsx): the PC reads files, a device never does" },
  { module: "widgets/programButtons.tsx", why: "a card's buttons for the program in front of the PC (widgets/Shortcuts.tsx): a device never hears which one that is" },
  { module: "editor/PanelShortcuts.tsx", why: "the editor of the shortcuts (editor/ShortcutEditor.tsx): App opens it on the PC only; a device never edits" },
  { module: "editor/LooseShortcuts.tsx", why: "the same editor for shortcuts that stand on no card: the settings of the PC open it" },
  { module: "editor/StudioShortcuts.tsx", why: "the same editor over the window \"Handy & Tablet\" (devices/studio/Studio.tsx): the PC's" },
  { module: "editor/CardWays.tsx", why: "the ways into that editor on a card (Grid.tsx): the panel's menu and pencil" },
  { module: "ModePages.tsx", why: "the PC's view pages Gaming, Medien, Discord and Development (App.tsx): a device shows its own cards (remote/DeviceViews.tsx)" },
  { module: "standby/StandbyBackdrop.tsx", why: "the Standby view's own background and photo note (0.34): App shows them in the panel's Standby only; a device's is black" },
  { module: "standby/PanelStandby.tsx", why: "the PC's Standby with its stage and the way back over a page of widgets (0.37): a device has remote/DeviceStandby.tsx, which shares the page itself (standby/OneThing.tsx)" },
];

/** A chunk's module (Rollup's facadeModuleId, an absolute path) is one of notOnPhoneParts. */
export function notOnPhoneModule(moduleId: string): boolean {
  const path = moduleId.replace(/\\/g, "/");
  return notOnPhoneParts.some(({ module }) => path.endsWith("/src/" + module));
}

/** Budget per entry (the input names in vite.config.ts); a page without one fails the build. `withDynamic`: the page's
 * dynamic imports count too; `skip`: dynamic imports of these modules do not (notOnPhoneParts). */
export const entryBudgets: Record<string, { js: number; css: number; withDynamic?: boolean; skip?: (moduleId: string) => boolean }> = {
  index: startBudget,
  remote: { ...remoteBudget, withDynamic: true, skip: notOnPhoneModule },
};

/** The part of Rollup's output bundle the budget reads (chunks and assets). */
export type BuiltFile =
  | { type: "chunk"; fileName: string; code: string; isEntry: boolean; imports: string[]; name?: string; dynamicImports?: string[];
    facadeModuleId?: string | null; viteMetadata?: { importedCss?: Set<string> } }
  | { type: "asset"; fileName: string; source: string | Uint8Array };

const size = (text: string | Uint8Array) => typeof text === "string" ? new TextEncoder().encode(text).length : text.length;

/** What a page loads at start: its entry chunk (all entries without `entry`) with everything it imports statically (not
 * dynamic imports, they load when needed, unless `withDynamic`; then a dynamic import whose chunk is one of the modules
 * `skip` names is left out, with what only it reaches), and its stylesheets: the ones its chunks name (Vite's
 * importedCss) or, where the chunks do not say, all of them. */
export function startBytes(bundle: Record<string, BuiltFile>, entry?: string, withDynamic = false, skip?: (moduleId: string) => boolean): { js: number; css: number; files: string[] } {
  const files = new Set<string>();
  const visit = (name: string, dynamic = false) => {
    const file = bundle[name];
    if (!file || file.type !== "chunk" || files.has(name)) return;
    // Only the dynamic import itself is skipped: the same chunk reached statically still counts.
    if (dynamic && skip && file.facadeModuleId && skip(file.facadeModuleId)) return;
    files.add(name);
    file.imports.forEach((next) => visit(next));
    if (withDynamic) (file.dynamicImports ?? []).forEach((next) => visit(next, true));
  };
  Object.values(bundle).forEach((file) => { if (file.type === "chunk" && file.isEntry && (entry === undefined || file.name === entry)) visit(file.fileName); });
  let js = 0;
  const named = new Set<string>();
  let anyNamed = false;
  files.forEach((name) => {
    const file = bundle[name];
    if (file.type !== "chunk") return;
    js += size(file.code);
    if (file.viteMetadata?.importedCss) { anyNamed = true; file.viteMetadata.importedCss.forEach((css) => named.add(css)); }
  });
  const styles = Object.values(bundle).filter((file) => file.type === "asset" && file.fileName.endsWith(".css") && (!anyNamed || named.has(file.fileName)));
  styles.forEach((file) => files.add(file.fileName));
  const css = styles.reduce((sum, file) => sum + (file.type === "asset" ? size(file.source) : 0), 0);
  return { js, css, files: [...files] };
}

/** The budget's verdict: one message per part above it, empty when the start fits. */
export function overBudget(bytes: { js: number; css: number }, budget = startBudget, label = "start"): string[] {
  const problems: string[] = [];
  if (bytes.js > budget.js) problems.push(`${label} JavaScript ${bytes.js} bytes, budget ${budget.js}`);
  if (bytes.css > budget.css) problems.push(`${label === "start" ? "" : label + " "}stylesheets ${bytes.css} bytes, budget ${budget.css}`);
  return problems;
}

/** Every page of the build against its budget (a bundle without named entries counts as the panel alone). */
export function entryProblems(bundle: Record<string, BuiltFile>): string[] {
  const entries = Object.values(bundle).flatMap((file) => (file.type === "chunk" && file.isEntry ? [file.name] : []));
  if (entries.every((name) => name === undefined)) return overBudget(startBytes(bundle));
  return entries.flatMap((name) => {
    const budget = name ? entryBudgets[name] : undefined;
    if (!budget) return [`page "${name ?? "?"}" has no budget (src/bundleBudget.ts: entryBudgets)`];
    return overBudget(startBytes(bundle, name, budget.withDynamic, budget.skip), budget, name === "index" ? "start" : name);
  });
}

/** Vite plugin: fails the build when a page's start is above its budget (after all files are written, so CSS counts). */
export function startBudgetPlugin() {
  return {
    name: "emberdeck-start-budget",
    apply: "build" as const,
    writeBundle(this: { error: (message: string) => never }, _options: unknown, bundle: Record<string, BuiltFile>) {
      const problems = entryProblems(bundle);
      if (problems.length) this.error(`Start budget exceeded (src/bundleBudget.ts): ${problems.join("; ")}. Load rarely used parts later or raise the budget with a new measurement.`);
    },
  };
}

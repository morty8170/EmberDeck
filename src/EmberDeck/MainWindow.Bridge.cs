using System.Windows.Interop;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck;

// The bridge to the interface: incoming commands (fixed allowlist), answers and events.
public partial class MainWindow
{
    /// <summary>The commands the interface may send, each with its handler: the host's allowlist (BridgeDispatcher runs
    /// them; src/ui/src/bridgeContract.test.ts reads these entries).</summary>
    private BridgeCommands Commands() => new()
    {
        { "init", _ => { ReleasePreviewLeases(); _programInFront?.Show(false); return new { profile = _profile, snapshot = _publisher.Snapshot, requests = _requests.Read(), notifications = _notifications.Read(), version = AppInfo.Version, app = AppInfo.Describe(_args.Contains("--first-run"), language: Loc.Initial(_args), updates: AppInfo.TakeInstallerUpdateMode(), installerUsage: AppInfo.TakeInstallerUsage() is { } usage ? RemoteConfig.UsageText(usage) : null, installerCommunity: AppInfo.TakeInstallerCommunity()), profileError = _profile == null ? _profiles.Unreadable : null, profileRecovered = _profiles.RecoveredFrom }; } },
        { "profile.preserve", _ => new { file = _profiles.Preserve() } },
        { "profile.backup.read", _ => _profiles.ReadBackup() },
        { "ui.error", args => _uiErrors.Record(args) },
        { "diagnostics.export", _ => ExportDiagnostics() },
        { "diagnostics.copy", _ => CopyDiagnostics() },
        { "report.prepare", async args => await PrepareReportAsync(args) },
        { "report.save", args => SaveReport(Arg.Str(args, "id")) },
        { "report.copySummary", args => CopyReportSummary(Arg.Str(args, "id")) },
        { "report.verbose", args => ReportVerbose(args) },
        { "settings.read", _ => ReadSettings() },
        // ---- "Handy & Tablet" (MainWindow.Remote.cs) ----
        { "remote.status", _ => RemoteStatusNow() },
        { "remote.usage", async args => await RemoteUsageSet(args) },
        { "remote.configure", async args => await RemoteConfigure(args) },
        { "remote.port.free", async _ => await RemotePortFree() },
        { "remote.firewall", async args => await RemoteFirewall(args) },
        { "remote.pair.start", _ => RemotePairStart() },
        { "remote.pair.cancel", _ => RemotePairCancel() },
        { "remote.device.set", args => RemoteDeviceSet(args) },
        { "remote.device.identify", args => RemoteIdentify(args) },
        { "remote.device.remove", args => RemoteDeviceRemove(args) },
        { "remote.device.removeAll", _ => RemoteDeviceRemoveAll() },
        { "remote.usb", async args => await RemoteUsb(args) },
        { "remote.adb.choose", async _ => await RemoteAdbChoose() },
        { "remote.adb.download", _ => RemoteAdbLoad() },
        { "remote.adb.cancel", _ => RemoteAdbCancel() },
        { "remote.diagnose", args => RemoteDiagnose(args) },
        // The rights of newly paired devices (MainWindow.RemoteDefaults.cs; never on a device's command table).
        { "remote.defaults", async args => await RemoteDefaultsCommand(args) },
        { "remote.app.install", async args => await RemoteAppInstall(args) },
        { "remote.app.open", async args => await RemoteAppOpen(args) },
        { "remote.app.remove", async args => await RemoteAppRemove(args) },
        { "remote.app.autoUpdate", async args => await RemoteAppAutoUpdate(args) },
        // The optional remote access over a private VPN (MainWindow.RemoteVpn.cs).
        { "remote.vpn", async args => await RemoteVpn(args) },
        { "remote.vpn.firewall", async args => await RemoteVpnFirewall(args) },
        { "project.pick", _ => PickProject() },
        { "icon.pick", args => PickIcon(args) },
        { "file.pick", args => PickFile(args) },
        { "icon.fromFile", args => IconFromFile(args) },
        { "notification.sound", _ => PlaySound() },
        { "profile.save", args => SaveProfile(args) },
        { "profile.flushed", _ => Flushed() },
        { "profile.export", args => ExportProfile(args) },
        { "profile.import", _ => ImportProfile() },
        { "import.dismiss", args => DismissImport(args) },
        { "background.pick", async args => await _backgrounds.PickAsync(this, Arg.Str(args, "kind", "image")) },
        { "background.pickFolder", _ => _backgrounds.PickFolder(this) },
        { "background.folder", _ => _backgrounds.Slides() },
        { "wallpaper.list", async _ => await _backgrounds.WallpapersAsync() },
        { "wallpaper.online", args => _backgrounds.SetOnline(args) },
        { "fonts.list", _ => Fonts() },
        { "theme.export", args => ExportTheme(args) },
        { "json.export", args => ExportJson(args) },
        { "json.import", args => ImportJson(args) },
        { "theme.import", _ => ImportTheme() },
        { "hotkeys.set", args => _hotkeys.Set(args["bindings"]) },
        { "power.action", args => PowerService.Run(Arg.Str(args, "action"), new WindowInteropHelper(this).Handle) },
        { "profiles.list", _ => _slots.List() },
        { "profiles.create", args => _slots.Create(Arg.Str(args, "name", ""), ForSlot(args), args["auto"] is JsonValue auto && auto.TryGetValue<bool>(out var automatic) && automatic) },
        { "profiles.switch", args => _slots.Switch(Arg.Str(args, "id"), ForSlot(args)) },
        // The UI took the target over: save it as profile.json first, then make it the active slot.
        { "profiles.confirm", args => SaveProfile(Arg.Node(args, "profile")) is not null ? _slots.Confirm(Arg.Str(args, "id")) : null },
        { "profiles.rename", args => _slots.Rename(Arg.Str(args, "id"), Arg.Str(args, "name", "")) },
        { "profiles.delete", args => _slots.Delete(Arg.Str(args, "id")) },
        { "profiles.unusedIds", args => ProfileSlots.Unused(args["ids"], new ProfileReferences().Collect(_profile?.ToJsonString() ?? "")) },
        { "backups.list", _ => _slots.Backups() },
        { "backups.read", args => _slots.Backup(Arg.Str(args, "day")) },
        { "profiles.read", args => _slots.Read(Arg.Str(args, "id")) },
        { "audio.set", async args => await SetAudioAsync(args) },
        { "cursor.touch", _ => TouchEnded() },
        { "audio.default", async args => await SetDefaultAudioAsync(args) },
        { "audio.profile", async args => await ApplyAudioProfileAsync(args) },
        { "media.control", async args => await ControlMediaAsync(args) },
        { "audio.spectrum", args => SetSpectrum(args) },
        { "media.source", async args => await _media.PreferAsync(Arg.OptStr(args, "source")) },
        { "network.ping", args => SetPing(args) },
        { "weather.search", async args => await _weather.SearchAsync(Arg.Str(args, "name", ""), Loc.English ? "en" : "de") },
        { "weather.read", async args => await _weather.ReadAsync(args) },
        { "shortcut.run", async args => await RunShortcutAsync(args) },
        // A saved shortcut by its id only (target, arguments and start folder from the saved profile).
        { "shortcut.start", async args => await StartShortcutAsync(args) },
        { "shortcut.try", async args => await TryShortcutAsync(args) },
        { "shortcut.cancel", args => Steps.Cancel(Arg.Str(args, "id")) },
        // The shortcut editor's list (Services/Steps/ProgramList.cs), and a card with buttons for the program in front.
        { "programs.follow", args => FollowProgram(Arg.Flag(args, "shown")) },
        { "programs.list", async args => await Programs.ReadAsync(Arg.Flag(args, "renew")) },
        { "programs.icon", async args => await ProgramIconAsync(Arg.Str(args, "id")) },
        // A built widget's block by widget and block id: sent by phones and tablets (MainWindow.DeviceStart.cs).
        { "custom.run", _ => CustomRunOnPanel() },
        { "codex.connect", async _ => await ConnectCodexAsync() },
        { "codex.start", async args => await _codex.StartAsync(args) },
        { "codex.interrupt", async args => await InterruptAsync(args) },
        // Codex' own sign-in with ChatGPT and Claude Code's in its own window (CodexAdapter/ClaudeAdapter.Connection.cs).
        { "codex.login", async args => await _codex.LoginAsync(Arg.Str(args, "way")) },
        { "codex.login.open", _ => _codex.OpenLoginPage() },
        { "codex.login.cancel", async _ => await _codex.CancelLoginAsync() },
        { "codex.archive", async args => await ArchiveCodexAsync(args) }, // no button: the host end-to-end tests clean up their test sessions with it
        { "claude.launch", args => _claude.Launch(args) },
        { "claude.interrupt", args => _claude.Interrupt(Arg.Str(args, "sessionId")) },
        { "claude.login", _ => _claude.SignIn() },
        { "claude.login.cancel", _ => _claude.CancelSignIn() },
        { "claude.observe", async args => await _claude.ConfigureObservationAsync(Arg.Bool(args, "enabled")) },
        { "claude.approvals", async args => await _claude.ConfigureApprovalsAsync(Arg.Bool(args, "enabled")) },
        { "agents.refresh", async _ => await RefreshAgentsAsync() },
        // Setting an agent up and its conversations (MainWindow.Integrations.cs): for the panel alone, in no device's table.
        { "agents.check", async args => await CheckAgentAsync(args) },
        { "agents.install", args => ForCodex(args) ? _codex.Install() : _claude.Install() },
        { "agents.session", async args => await AgentSessionAsync(args) },
        { "agents.remove", async args => await RemoveAgentSessionAsync(args) },
        // When both worked, waited and how it ended (AgentActivity); a device gets it without the session ids.
        { "agents.activity", _ => _agentActivity.Read() },
        { "request.answer", async args => await AnswerAsync(args) },
        // "KI-Freigaben" from a phone or tablet: only its command table calls these (MainWindow.RemoteData.cs).
        { "agents.requests", _ => DeviceRequests() },
        { "agents.decide", async args => await DeviceDecideAsync(args) },
        // A task, a tick or a note from a phone or tablet: only its command table calls these (MainWindow.DeviceEntries.cs).
        { "lists.add", async args => await WriteDeviceEntryAsync(args) },
        { "lists.tick", async args => await WriteDeviceEntryAsync(args) },
        { "notes.add", async args => await WriteDeviceEntryAsync(args) },
        { "requests.dismissStale", _ => DismissStale() },
        { "notifications.delete", args => DeleteNotification(args) },
        { "notifications.read", args => MarkNotifications(args) },
        // The list itself, for a phone's or tablet's notifications widget (reduced there per device: RemoteCommands.Data.cs).
        { "notifications.list", _ => _notifications.Read() },
        // What came from a phone (MainWindow.Phone.cs): for the panel alone, in no device's table.
        { "phone.delete", args => { _phoneInbox.Delete(Arg.OptStr(args, "id")); return true; } },
        { "phone.read", _ => { _phoneInbox.MarkRead(); return true; } },
        { "phone.folder", async args => await PhoneFolder(args) },
        { "notification.add", args => AddNotification(args) },
        { "ha.configure", async args => await ConfigureHaAsync(args) },
        { "ha.test", async _ => await _ha.TestAsync() },
        { "ha.forget", async _ => await ForgetHaAsync() },
        { "ha.certificate", async args => await HomeAssistantService.CertificateAsync(Arg.Str(args, "url", "")) },
        { "ha.trust", async args => await TrustHaCertificateAsync(args) },
        { "ha.toggle", async args => await _ha.ToggleAsync(Arg.Str(args, "entity")) },
        { "ha.call", async args => await _ha.CallAsync(args) },
        { "ha.events", async args => await _ha.EventsAsync(Arg.Int(args, "days", 7)) },
        { "ha.watch", args => WatchEntities(args) },
        { "ha.controls", _ => _ha.ControlsSnapshot() },
        { "display.apply", args => ApplyDisplay(args) },
        { "display.brightness", async args => await (Arg.OptUInt(args, "value") is { } brightness
            ? SetBrightnessByHandAsync(Arg.Str(args, "id"), brightness)
            : Task.Run(() => MonitorService.Brightness(Arg.Str(args, "id")))).WaitAsync(TimeSpan.FromSeconds(5)) },
        // A view's own brightness only on the panel the deck is full screen on; elsewhere (start, window mode, another
        // copy on the main monitor) only the way back; a wish for the panel waits until the deck is on it (ViewBrightnessAsync).
        { "display.viewBrightness", async args => await ViewBrightnessAsync(Arg.Str(args, "id"), Arg.OptUInt(args, "value")).WaitAsync(TimeSpan.FromSeconds(10)) },
        { "oled.toggle", async args => await ToggleOledAsync(args) },
        // ---- "PC-Steuerung" (MainWindow.PcControl.cs): monitors, "Nicht stören" of a device, the kitchen timers ----
        { "display.list", async args => await DisplayListAsync(args) },
        { "display.hdr", async args => await SetHdrAsync(args) },
        { "dnd.set", args => AskDnd(args) },
        { "timer.read", _ => _kitchen.Read() },
        { "timer.start", args => StartKitchenTimer(args) },
        { "timer.pause", args => _kitchen.Pause(Arg.Str(args, "id")) },
        { "timer.reset", args => _kitchen.Reset(Arg.Str(args, "id")) },
        // "seconds": an own length in whole seconds (the picker; it joins the last own lengths); "minutes": a preset.
        { "timer.set", args => args["seconds"] is not null ? _kitchen.SetSeconds(Arg.Str(args, "id"), Arg.Int(args, "seconds", 0)) : _kitchen.Set(Arg.Str(args, "id"), Arg.Number(args, "minutes", 0)) },
        { "timer.dismiss", args => _kitchen.Dismiss(Arg.Str(args, "id")) },
        { "timer.extend", args => _kitchen.Extend(Arg.Str(args, "id"), Arg.Number(args, "minutes", 0)) },
        { "timer.adopt", args => AdoptKitchenTimer(args) },
        { "autostart.set", args => SetAutostart(args) },
        { "system.open", args => OpenSystem(args) },
        { "system.keyboard", _ => OpenKeyboard() },
        { "discord.action", async args => await DiscordActionAsync(args) },
        // Who sits in voice channels (DiscordMembers.cs): Discord is asked only while something shows it.
        { "discord.members", async args => await _discordConnection.MembersAsync(DiscordConnection.MemberChannels(args), _demand.Active("discord"), args["pictures"] is null || Arg.Bool(args, "pictures")) },
        { "discord.configure", async args => await ConfigureDiscordAsync(args) },
        { "games.configure", async args => await _games.ConfigureAsync(args) },
        { "games.library", async _ => await Task.Run(_games.Library) },
        { "games.cover", async args => await Task.Run(() => _games.CoverAsync(Arg.Str(args, "id"))) },
        { "games.hero", async args => await Task.Run(() => _games.HeroAsync(Arg.Str(args, "id"))) },
        { "media.apps", _ => _music.Apps() },
        // What every open player plays (MediaPlayers.cs), only when asked and for the panel alone.
        { "media.players", async _ => await _media.PlayersAsync() },
        { "media.launch", args => _music.Launch(Arg.Str(args, "id")) },
        { "media.resume", async _ => await ResumeMusicAsync() },
        { "fps.permit", async _ => await FpsPermission.RequestAsync() },
        { "sensor.startService", async _ => await CpuSensorControl.RequestAsync() },
        { "games.launch", async args => await LaunchGameAsync(args) },
        { "discord.windows", _ => _discord.Windows() },
        { "windows.list", _ => _windows.List() },
        { "windows.focus", args => FocusWindow(args) },
        { "windows.move", args => MoveWindowTo(args) },
        { "discord.move", args => MoveDiscord(args) },
        { "discord.restore", _ => RestoreDiscord() },
        { "window.minimize", _ => Minimize() },
        { "window.toggle", _ => ToggleWindow() },
        { "window.drag", _ => DragWindow() },
        { "window.keyboard", args => new { protectedFocus = _focus?.SetKeyboard(Arg.Flag(args, "needed")) ?? false } },
        // The colours of the theme on screen, for the host's own dialogs (NativeDialog keeps them readable itself).
        { "window.look", args => NativeDialog.Follow(args) },
        { "window.close", _ => CloseWindow() },
        { "update.check", async _ => await _updates.CheckAsync() },
        // "automatic": started by the countdown of mode "auto" or a device; the host checks for a running game again right
        // before the installer would start (a game may have started during the download).
        // "version": exactly this one or none (a phone or tablet confirms the version it was shown).
        { "update.install", async args => await InstallUpdateAsync(Arg.Flag(args, "automatic"), Arg.OptStr(args, "version")) },
        { "update.page", _ => _updates.OpenPage() },
        // "Anonyme Nutzungszahlen" (UsageStats): the decision on this PC (file usage-consent, never the profile),
        // an answer of the person (the one-time question or the settings switch) and the public community numbers.
        { "usage.consent", _ => _usageStats.State() },
        { "usage.consent.set", args => _usageStats.Set(Arg.Str(args, "choice"), Arg.Str(args, "source")) },
        { "usage.community", async _ => await _usageStats.CommunityAsync() },
        { "app.uninstall", async args => await UninstallAsync(Arg.Flag(args, "deleteData")) },
        { "security.check", async _ => JsonOptions.Node(await _security.RunAsync()) },
        { "security.open", _ => new { opened = WindowsProtection.OpenSmartAppControlSettings() != null } },
        { "demand.set", args => SetDemand(args) },
        { "sensors.resetRange", _ => ResetSensorRange() },
        // ---- Hardware detail views (MainWindow.Hardware.cs): the hour of history and the speed test ----
        { "hardware.history", args => HardwareHistory(args) },
        { "speedtest.start", args => StartSpeedTest(args) },
        { "speedtest.cancel", _ => _speedTest!.Cancel() },
        { "speedtest.history", async _ => await Task.Run(_speedTest!.History) },
        { "power.plans", _ => PowerPlanService.Read() },
        { "power.setPlan", args => SetPowerPlan(args) },
        // Captures (MainWindow.Capture.cs): ids and fixed words only, no command takes a path.
        { "capture.shot", args => _captureCommands.Shot(args) },
        { "capture.area", args => _captureCommands.Area(args) }, { "capture.cancel", args => _captureCommands.Cancel(args) },
        { "capture.read", args => _captureCommands.Read(args) },
        { "capture.clip", args => _captureCommands.Clip(args) },
        { "capture.notNow", args => { if (_clipQuestion.NotNow() is { } device) TellPhoneKey(device, used: false); return true; } },
        { "capture.replay", async args => await _captureCommands.ReplayAsync(args) },
        { "capture.retry", async _ => await _captureCommands.RetryAsync() },
        { "capture.discard", args => Task.FromResult<object?>(_captureCommands.Discard(args)) },
        { "capture.list", async _ => await _captureCommands.ListAsync() },
        { "capture.open", async args => await _captureCommands.OpenAsync(args) },
        { "capture.copy", async args => await _captureCommands.CopyAsync(args) },
        { "capture.delete", async args => await _captureCommands.DeleteAsync(args) },
        { "capture.folder", async args => await _captureCommands.FolderAsync(args) },
        { "capture.openFolder", async args => await _captureCommands.OpenFolderAsync(args) },
        { "capture.screen", async args => await _captureCommands.ScreenAsync(args) },
        { "capture.settings", async _ => await Task.Run(_captureCommands.Settings) },
        { "capture.configure", async args => await _captureCommands.ConfigureAsync(args) },
        { "photos.pickFolder", _ => _photos.PickFolder(this) },
        { "photos.pickFiles", _ => _photos.PickFiles(this) },
        { "photos.list", async args => await Task.Run(() => _photos.List(Arg.Str(args, "id"))) },
        { "photos.info", async args => await Task.Run(() => _photos.Info(Arg.Str(args, "url"))) },
        { "sleep.start", async args => await _sleep.StartAsync(Arg.Str(args, "mode", "time"), Arg.Number(args, "minutes", 0), Arg.Int(args, "fade", 0)) },
        { "sleep.pause", _ => _sleep.Pause() },
        { "sleep.resume", _ => _sleep.Resume() },
        { "sleep.extend", args => _sleep.Extend(Arg.Number(args, "minutes", 0)) },
        { "sleep.cancel", _ => _sleep.Cancel() },
        { "feeds.test", async args => await _feeds.TestAsync(Arg.Str(args, "url", "")) },
        { "feeds.read", async args => await _feeds.ReadAsync(args) },
        { "feeds.images", async args => await _feeds.ImagesAsync(args) },
        { "markets.search", async args => await _markets.SearchAsync(Arg.Str(args, "kind", "crypto"), Arg.Str(args, "query", "")) },
        { "markets.quotes", async args => await _markets.QuotesAsync(args) },
        { "github.check", async args => await _github.CheckAsync(Arg.Str(args, "repo", "")) },
        { "github.repos", async args => await _github.ReposAsync(args) },
        { "github.details", async args => await _github.DetailsAsync(Arg.Str(args, "repo", ""), Arg.Str(args, "part", "")) },
        { "github.stars", async args => await _github.StarHistoryAsync(Arg.Str(args, "repo", "")) },
        { "github.issueUrl", args => new { url = GitHubService.IssueUrl(Arg.Str(args, "repo", ""), Arg.Str(args, "title", ""), Arg.Str(args, "body", ""), Arg.OptStr(args, "template"), Labels(args), (args["fields"] as JsonObject)?.Take(12).Where(kv => kv.Value is JsonValue).ToDictionary(kv => kv.Key, kv => kv.Value!.ToString())) } },
        { "github.createIssue", async args => await _github.CreateIssueAsync(Arg.Str(args, "repo", ""), Arg.Str(args, "title", ""), Arg.Str(args, "body", ""), Labels(args)) },
        { "games.refresh", async _ => await Task.Run(_games.Refresh) },
        { "games.scanFolder", async _ => await GameService.ScanFolderAsync(this) },
        { "games.pick", _ => GameService.PickGame(this) },
        { "games.owned", async _ => await _steam.OwnedAsync() },
        { "games.install", args => SteamService.Install(Arg.Str(args, "appId", "")) },
        { "discord.openChannel", args => OpenDiscordChannel(args) },
        { "steam.friends", async _ => await _steam.FriendsAsync() },
        { "steam.open", args => SteamService.Open(Arg.Str(args, "action", ""), Arg.OptStr(args, "id")) },
        { "spotify.signIn", async _ => await _spotify.SignInAsync() },
        { "spotify.read", async args => await _spotify.ReadAsync(Arg.Str(args, "part", ""), Arg.OptStr(args, "query")) },
        { "spotify.act", async args => await _spotify.ActAsync(args) },
        { "integrations.status", _ => IntegrationStatus() },
        { "integrations.set", async args => await SetIntegrationAsync(args) },
    };
    /// <summary>The page started (again): a reload or crash recovery also removed the live preview's frame of "Handy &amp;
    /// Tablet", so its leases end now instead of running out. There is one preview at a time (one holder "preview").</summary>
    private void ReleasePreviewLeases()
    {
        _demand.Release(Holders.Preview);
        _spectrum.Release(Holders.Preview);
        _network.Release(Holders.Preview);
        _haInterest.Release(Holders.Preview);
    }
    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            // Only the dashboard's own page; a message from anywhere else (another origin, a frame) is not even read.
            // With the message, the dispatcher checks origin and size once more before parsing it (BridgeDispatcher.Admit).
            if (!UiSecurity.IsTrustedSource(e.Source)) return;
            await _bridge.ReceiveAsync(e.Source, e.WebMessageAsJson);
        }
        catch (Exception ex) { _bridge.Fail(null, null, ex); }
    }
    private void Emit(string name, object? data) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { @event = name, data }, JsonOptions.Default)); }
    private void Respond(string? id, object? result, string? error) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, result, error }, JsonOptions.Default)); }
}

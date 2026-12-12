using System.Windows.Interop;
using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck;

// The bridge to the interface: incoming commands (fixed allowlist), answers and events.
public partial class MainWindow
{
    /// <summary>The command name for the log: only names shaped like EmberDeck's own commands ("games.cover"), never
    /// arbitrary text; an unknown command is logged as "unbekannt".</summary>
    internal static string CommandName(string? method, Exception error) =>
        error is InvalidOperationException { Message: "Unbekannte EmberDeck-Aktion." } || method is null || method.Length > 40 || !CommandShape().IsMatch(method) ? "unbekannt" : method;
    [System.Text.RegularExpressions.GeneratedRegex("^[a-z]+(\\.[A-Za-z]+){1,2}$")] private static partial System.Text.RegularExpressions.Regex CommandShape();
    private async void OnMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        string? id = null, method = null;
        try
        {
            if (!UiSecurity.IsTrustedSource(e.Source)) return;
            var raw = e.WebMessageAsJson;
            if (raw.Length > WebMessageLimit.MaxLength)
            {
                // Not parsed (protection against huge messages), but answered when the id is at the start, so the
                // interface reports it at once instead of after its 90-second timeout.
                if (WebMessageLimit.IdOf(raw) is { } tooLarge) Respond(tooLarge, null, WebMessageLimit.TooLarge);
                return;
            }
            var message = JsonNode.Parse(raw)!; id = message["id"]?.GetValue<string>();
            var args = message["args"] ?? new JsonObject();
            method = message["method"]?.GetValue<string>();
            object? result = method switch
            {
                "init" => new { profile = _profile, snapshot = _publisher.Snapshot,requests = _requests.Read(), notifications = _notifications.Read(), version = AppInfo.Version, app = AppInfo.Describe(_args.Contains("--first-run"), language: Loc.Initial(_args), updates: AppInfo.TakeInstallerUpdateMode()), profileError = _profile == null ? _profiles.Unreadable : null, profileRecovered = _profiles.RecoveredFrom },
                "profile.preserve" => new { file = _profiles.Preserve() },
                "profile.backup.read" => _profiles.ReadBackup(),
                "ui.error" => _uiErrors.Record(args),
                "diagnostics.export" => ExportDiagnostics(),
            "diagnostics.copy" => CopyDiagnostics(),
                "settings.read" => ReadSettings(),
                "project.pick" => PickProject(),
                "icon.pick" => PickIcon(args),
                "file.pick" => PickFile(args),
                "icon.fromFile" => IconFromFile(args),
                "notification.sound" => PlaySound(),
                "profile.save" => SaveProfile(args),
                "profile.flushed" => Flushed(),
                "profile.export" => ExportProfile(args),
                "profile.import" => ImportProfile(),
                "background.pick" => await _backgrounds.PickAsync(this, args["kind"]?.GetValue<string>() ?? "image"),
                "background.pickFolder" => _backgrounds.PickFolder(this),
                "background.folder" => _backgrounds.Slides(),
                "wallpaper.list" => await _backgrounds.WallpapersAsync(),
                "wallpaper.online" => _backgrounds.SetOnline(args),
                "fonts.list" => Fonts(),
                "theme.export" => ExportTheme(args),
                "json.export" => ExportJson(args),
                "json.import" => ImportJson(args),
                "theme.import" => ImportTheme(),
                "hotkeys.set" => _hotkeys.Set(args["bindings"]),
                "power.action" => PowerService.Run(args["action"]!.GetValue<string>(), new WindowInteropHelper(this).Handle),
                "profiles.list" => _slots.List(),
                "profiles.create" => _slots.Create(args["name"]?.GetValue<string>() ?? "", args["profile"]!.ToJsonString(), args["auto"] is JsonValue auto && auto.TryGetValue<bool>(out var automatic) && automatic),
                "profiles.switch" => _slots.Switch(args["id"]!.GetValue<string>(), args["profile"]!.ToJsonString()),
                // The UI took the target over: save it as profile.json first, then make it the active slot.
                "profiles.confirm" => SaveProfile(args["profile"]!) is not null ? _slots.Confirm(args["id"]!.GetValue<string>()) : null,
                "profiles.rename" => _slots.Rename(args["id"]!.GetValue<string>(), args["name"]?.GetValue<string>() ?? ""),
                "profiles.delete" => _slots.Delete(args["id"]!.GetValue<string>()),
                "profiles.unusedIds" => ProfileSlots.Unused(args["ids"], new ProfileReferences().Collect(_profile?.ToJsonString() ?? "")),
                "backups.list" => _slots.Backups(),
                "backups.read" => _slots.Backup(args["day"]!.GetValue<string>()),
                "profiles.read" => _slots.Read(args["id"]!.GetValue<string>()),
                "audio.set" => SetAudio(args),
                "cursor.touch" => TouchEnded(),
                "audio.default" => SetDefaultAudio(args),
                "audio.profile" => await ApplyAudioProfileAsync(args),
                "media.control" => await ControlMediaAsync(args),
                "audio.spectrum" => SetSpectrum(args),
                "media.source" => await _media.PreferAsync(args["source"]?.GetValue<string>()),
                "network.ping" => SetPing(args),
                "weather.search" => await _weather.SearchAsync(args["name"]?.GetValue<string>() ?? "", Loc.English ? "en" : "de"),
                "weather.read" => await _weather.ReadAsync(args),
                "shortcut.run" => await RunShortcutAsync(args),
                "codex.connect" => await ConnectCodexAsync(),
                "codex.start" => await _codex.StartAsync(args),
                "codex.interrupt" => await InterruptAsync(args),
                "codex.archive" => await ArchiveCodexAsync(args), // no button: the host end-to-end tests clean up their test sessions with it
                "claude.launch" => _claude.Launch(args),
                "claude.interrupt" => _claude.Interrupt(args["sessionId"]!.GetValue<string>()),
                "claude.observe" => await _claude.ConfigureObservationAsync(args["enabled"]!.GetValue<bool>()),
                "claude.approvals" => await _claude.ConfigureApprovalsAsync(args["enabled"]!.GetValue<bool>()),
                "agents.refresh" => await RefreshAgentsAsync(),
                "request.answer" => await AnswerAsync(args),
                "requests.dismissStale" => DismissStale(),
                "notifications.delete" => DeleteNotification(args),
                "notifications.read" => MarkNotifications(),
                "notification.add" => AddNotification(args),
                "ha.configure" => await ConfigureHaAsync(args),
                "ha.test" => await _ha.TestAsync(),
                "ha.forget" => await ForgetHaAsync(),
                "ha.certificate" => await HomeAssistantService.CertificateAsync(args["url"]?.GetValue<string>() ?? ""),
                "ha.trust" => await TrustHaCertificateAsync(args),
                "ha.toggle" => await _ha.ToggleAsync(args["entity"]!.GetValue<string>()),
                "ha.call" => await _ha.CallAsync(args),
                "ha.events" => await _ha.EventsAsync(args["days"]?.GetValue<int>() ?? 7),
                "ha.watch" => WatchEntities(args),
                "ha.controls" => _ha.ControlsSnapshot(),
                "display.apply" => ApplyDisplay(args),
                "display.brightness" => await (args["value"] is JsonValue brightness
                    ? MonitorService.BrightnessChanges.SetAsync(args["id"]!.GetValue<string>(), brightness.GetValue<uint>())
                    : Task.Run(() => MonitorService.Brightness(args["id"]!.GetValue<string>()))).WaitAsync(TimeSpan.FromSeconds(5)),
                "oled.toggle" => await ToggleOledAsync(args),
                "autostart.set" => SetAutostart(args),
                "system.open" => OpenSystem(args),
                "system.keyboard" => OpenKeyboard(),
                "discord.action" => await DiscordActionAsync(args),
                "discord.configure" => await ConfigureDiscordAsync(args),
                "games.configure" => await _games.ConfigureAsync(args),
                "games.library" => await Task.Run(_games.Library),
                "games.cover" => await Task.Run(() => _games.CoverAsync(args["id"]!.GetValue<string>())),
                "games.hero" => await Task.Run(() => _games.HeroAsync(args["id"]!.GetValue<string>())),
                "media.apps" => _music.Apps(),
                "media.launch" => _music.Launch(args["id"]!.GetValue<string>()),
                "media.resume" => await ResumeMusicAsync(),
                "fps.permit" => await FpsPermission.RequestAsync(),
                "games.launch" => await LaunchGameAsync(args),
                "discord.windows" => _discord.Windows(),
                "windows.list" => _windows.List(),
                "windows.focus" => FocusWindow(args),
                "windows.move" => MoveWindowTo(args),
                "discord.move" => MoveDiscord(args),
                "discord.restore" => RestoreDiscord(),
                "window.minimize" => Minimize(),
                "window.toggle" => ToggleWindow(),
                "window.drag" => DragWindow(),
                "window.keyboard" => new { protectedFocus = _focus?.SetKeyboard(args["needed"]?.GetValue<bool>() == true) ?? false },
                "window.close" => CloseWindow(),
                "update.check" => await _updates.CheckAsync(),
                // "automatic": started by the countdown of mode "auto"; the host checks for a running game again right
                // before the installer would start (a game may have started during the download).
                "update.install" => await _updates.InstallAsync(args["automatic"]?.GetValue<bool>() == true, () => _publisher.Snapshot["game"] != null),
                "update.page" => _updates.OpenPage(),
                "app.uninstall" => await UninstallAsync(args["deleteData"]?.GetValue<bool>() == true),
                "security.check" => JsonOptions.Node(await _security.RunAsync()),
                "security.open" => new { opened = WindowsProtection.OpenSmartAppControlSettings() != null },
                "demand.set" => SetDemand(args),
                "power.plans" => PowerPlanService.Read(),
                "power.setPlan" => SetPowerPlan(args),
                "photos.pickFolder" => _photos.PickFolder(this),
                "photos.pickFiles" => _photos.PickFiles(this),
                "photos.list" => await Task.Run(() => _photos.List(args["id"]!.GetValue<string>())),
                "photos.info" => await Task.Run(() => _photos.Info(args["url"]!.GetValue<string>())),
                "sleep.start" => await _sleep.StartAsync(args["mode"]?.GetValue<string>() ?? "time", args["minutes"]?.GetValue<double>() ?? 0, args["fade"]?.GetValue<int>() ?? 0),
                "sleep.pause" => _sleep.Pause(),
                "sleep.resume" => _sleep.Resume(),
                "sleep.extend" => _sleep.Extend(args["minutes"]?.GetValue<double>() ?? 0),
                "sleep.cancel" => _sleep.Cancel(),
                "feeds.test" => await _feeds.TestAsync(args["url"]?.GetValue<string>() ?? ""),
                "feeds.read" => await _feeds.ReadAsync(args),
                "feeds.images" => await _feeds.ImagesAsync(args),
                "markets.search" => await _markets.SearchAsync(args["kind"]?.GetValue<string>() ?? "crypto", args["query"]?.GetValue<string>() ?? ""),
                "markets.quotes" => await _markets.QuotesAsync(args),
                "github.check" => await _github.CheckAsync(args["repo"]?.GetValue<string>() ?? ""),
                "github.repos" => await _github.ReposAsync(args),
                "github.details" => await _github.DetailsAsync(args["repo"]?.GetValue<string>() ?? "", args["part"]?.GetValue<string>() ?? ""),
                "github.stars" => await _github.StarHistoryAsync(args["repo"]?.GetValue<string>() ?? ""),
                "github.issueUrl" => new { url = GitHubService.IssueUrl(args["repo"]?.GetValue<string>() ?? "", args["title"]?.GetValue<string>() ?? "", args["body"]?.GetValue<string>() ?? "", args["template"]?.GetValue<string>(), Labels(args), (args["fields"] as JsonObject)?.Take(12).Where(kv => kv.Value is JsonValue).ToDictionary(kv => kv.Key, kv => kv.Value!.ToString())) },
                "github.createIssue" => await _github.CreateIssueAsync(args["repo"]?.GetValue<string>() ?? "", args["title"]?.GetValue<string>() ?? "", args["body"]?.GetValue<string>() ?? "", Labels(args)),
                "games.refresh" => await Task.Run(_games.Refresh),
                "games.scanFolder" => await GameService.ScanFolderAsync(this),
                "games.pick" => GameService.PickGame(this),
                "games.owned" => await _steam.OwnedAsync(),
                "games.install" => SteamService.Install(args["appId"]?.GetValue<string>() ?? ""),
                "discord.openChannel" => OpenDiscordChannel(args),
                "steam.friends" => await _steam.FriendsAsync(),
                "steam.open" => SteamService.Open(args["action"]?.GetValue<string>() ?? "", args["id"]?.GetValue<string>()),
                "spotify.signIn" => await _spotify.SignInAsync(),
                "spotify.read" => await _spotify.ReadAsync(args["part"]?.GetValue<string>() ?? "", args["query"]?.GetValue<string>()),
                "spotify.act" => await _spotify.ActAsync(args),
                "integrations.status" => IntegrationStatus(),
                "integrations.set" => await SetIntegrationAsync(args),
                _ => throw new InvalidOperationException("Unbekannte EmberDeck-Aktion.")
            };
            Respond(id, result, null);
        }
        catch (Exception ex)
        {
            Log.Error("command", ex, CommandName(method, ex));
            // A start Windows refused is remembered for "Sicherheit & Kompatibilität": programs from shortcut, game and
            // music tiles; anything else that fails this way is a library EmberDeck itself loads.
            AppControl.Record(method is "shortcut.run" or "games.launch" or "media.launch" or "media.resume" ? "programs" : "modules", ex);
            Respond(id, null, CommandErrors.Describe(ex, CommandName(method, ex)));
        }
    }
    private void Emit(string name, object? data) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { @event = name, data }, JsonOptions.Default)); }
    private void Respond(string? id, object? result, string? error) { if (!_closed && Browser.CoreWebView2 != null) Browser.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new { id, result, error }, JsonOptions.Default)); }
}

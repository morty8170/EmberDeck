using System.Diagnostics;
using System.Windows.Interop;
using EmberDeck.Services;
using Microsoft.Win32;

namespace EmberDeck;

// Commands of the interface that work on files, dialogs and Windows: profile, themes, diagnostics, pickers, system,
// windows and uninstall.
public partial class MainWindow
{
    private object SetPowerPlan(JsonNode args)
    {
        var state = PowerPlanService.Set(Arg.Str(args, "id"));
        _powerLast = state; _powerAt = DateTimeOffset.UtcNow;
        var node = JsonOptions.Node(state);
        Patch(new JsonObject { ["powerPlan"] = node.DeepClone() });
        return node;
    }
    private object? SaveProfile(JsonNode node) { Foreign.Kept(node); var json = node.ToJsonString(); _slots.DailyBackup(); _profiles.Save(json); _profile = node.DeepClone(); Loc.Apply(_profile); _tray?.UpdateTexts(); ShowInTaskbar = TaskbarButton; ApplyUiScale(); ApplyTaskbar(); PruneUnused(json); _discordConnection.TextEnabled = _profile?["settings"]?["discordText"]?.GetValue<bool>() == true; _games.SetManual(_profile); ActivityService.Watch(_profile); if (!_capture.ProfileChanged(_profile, Foreign.BringsClips)) TellClipsOff(); _programInFront?.Follow(_profile); ApplyAgentSettings(); ApplyBatterySettings(); _remoteHub.PublishProfile(_profile); _deviceEntries?.Saved(_profile); return true; }
    /// <summary>At most once an hour: forgets own backgrounds, picture frame folders and foreign steps that no saved profile state
    /// (other profiles, backups, kept unreadable profiles) uses any more. Nothing is removed when one is unreadable.</summary>
    private void PruneUnused(string json)
    {
        if (!_references.Due(DateTime.UtcNow) || _references.Collect(json) is not { } saved) return;
        Foreign.Forget(saved.Profiles());
        _backgrounds.Prune(saved);
        _photos.Prune(saved);
        _captureConfig.Prune(key => saved.Uses("screen:" + key), DateTimeOffset.UtcNow);
    }
    /// <summary>Installed font families (names only), for the interface and clock font choice.</summary>
    private static string[] Fonts() => System.Windows.Media.Fonts.SystemFontFamilies.Select(f => f.Source).Where(n => n.Length is > 0 and <= 100 && n.IndexOfAny(['"', '\'', ';', '{', '}', '<', '>', '(', ')', '\\']) < 0).Distinct().Order(StringComparer.CurrentCultureIgnoreCase).ToArray();
    private object ExportTheme(JsonNode node)
    {
        var json = node.ToJsonString(JsonOptions.Pretty); if (json.Length > 200_000) throw new InvalidDataException("Theme ist zu groß.");
        var name = string.Concat((node["name"]?.GetValue<string>() ?? "Theme").Where(c => !Path.GetInvalidFileNameChars().Contains(c)));
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = "EmberDeck-Theme|*.emberdeck-theme.json", FileName = (name.Length > 0 ? name : "Theme") + ".emberdeck-theme.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, json); return true;
    }
    // Widget builder templates as files (*.emberdeck-widget.json).
    private object ExportJson(JsonNode args)
    {
        if (Arg.OptStr(args, "kind") != "widget") throw new InvalidDataException("Unbekannter Dateityp.");
        var json = args["data"]?.ToJsonString(JsonOptions.Pretty) ?? throw new InvalidDataException("Keine Daten.");
        if (json.Length > 600_000) throw new InvalidDataException("Vorlage ist zu groß.");
        var name = string.Concat(Arg.Str(args, "name", "Widget").Where(c => !Path.GetInvalidFileNameChars().Contains(c)));
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = "EmberDeck-Widget|*.emberdeck-widget.json", FileName = (name.Length > 0 ? name : "Widget") + ".emberdeck-widget.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, json); return true;
    }
    private object? ImportJson(JsonNode args)
    {
        if (Arg.OptStr(args, "kind") != "widget") throw new InvalidDataException("Unbekannter Dateityp.");
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "EmberDeck-Widget|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 600_000) throw new InvalidDataException("Vorlage überschreitet 600 KB.");
        var widget = JsonNode.Parse(JsonText.Whole(File.ReadAllText(dialog.FileName)), documentOptions: new() { MaxDepth = 16 });
        if (widget == null) return null;
        // With the file's number: the interface names it when it is done with it ("import.dismiss").
        return new { file = Foreign.Arrived(widget, OwnProfiles()), data = widget };
    }
    private object? ImportTheme()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = "EmberDeck-Theme|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 200_000) throw new InvalidDataException("Theme überschreitet 200 KB.");
        var theme = JsonNode.Parse(JsonText.Whole(File.ReadAllText(dialog.FileName)), documentOptions: new() { MaxDepth = 8 });
        if (theme == null) return null;
        return new { file = Foreign.Arrived(theme, OwnProfiles()), data = theme };
    }
    private object TouchEnded() { _cursorGuard.TouchEnded(); return true; }
    /// <summary>"Diagnosebericht speichern": the quick report of "Problem melden" (no area, no texts; redacted, see
    /// ReportText) straight into the Downloads folder, shown selected in Explorer. Answers { saved: file name or null }.</summary>
    private async Task<object?> ExportDiagnostics()
    {
        var report = await BuildReportAsync(Services.Report.ReportRequest.Quick);
        return new { saved = SaveAndReveal(report, out _) };
    }
    /// <summary>The same quick report on the clipboard as text, for pasting into a support thread (nothing is sent anywhere).</summary>
    private async Task<object?> CopyDiagnostics()
    {
        var report = await BuildReportAsync(Services.Report.ReportRequest.Quick);
        System.Windows.Clipboard.SetText(report.Text);
        return true;
    }
    private object? ExportProfile(JsonNode node)
    {
        ProfileStore.Validate(node.ToJsonString());
        var dialog = new Microsoft.Win32.SaveFileDialog { Filter = Loc.T("EmberDeck-Profil", "EmberDeck profile") + "|*.emberdeck.json", FileName = "EmberDeck.emberdeck.json" };
        if (dialog.ShowDialog(this) != true) return false;
        File.WriteAllText(dialog.FileName, node.ToJsonString(JsonOptions.Pretty)); return true;
    }
    private object? ImportProfile()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = Loc.T("EmberDeck-Profil", "EmberDeck profile") + "|*.json" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > 2_000_000) throw new InvalidDataException("Profil überschreitet 2 MB.");
        var profile = ProfileStore.Validate(JsonText.Whole(File.ReadAllText(dialog.FileName)));
        Services.Capture.CaptureNeeds.WithoutPageKey(profile);
        return new { file = Foreign.Arrived(profile, OwnProfiles()), data = profile };
    }
    private async Task<object> LaunchGameAsync(JsonNode args) { await _games.LaunchAsync(Arg.Str(args, "id")); return true; }
    private object DeleteNotification(JsonNode args)
    {
        _notifications.Delete(Arg.OptStr(args, "id"));
        return true;
    }
    /// <summary>The list "Meldungen" is open: its entries count as read. Closed again ("closed"): what was read from Claude
    /// and Codex goes (AgentNotices).</summary>
    private object MarkNotifications(JsonNode args)
    {
        if (Arg.Flag(args, "closed")) _agentNotices.ListClosed(); else _notifications.MarkRead();
        return true;
    }
    private object AddNotification(JsonNode args) { var (source, priority) = NotificationCenter.FromInterface(Arg.OptStr(args, "source")); _notifications.Add(Arg.Str(args, "id"), source, Arg.Str(args, "title"), Arg.Str(args, "message"), priority); return true; }
    /// <summary>A test copy with its own --data-dir must never take over the Windows autostart entry of the real one.</summary>
    private static bool AutostartAvailable => !AppPaths.Isolated;
    private static object SetAutostart(JsonNode args)
    {
        if (!AutostartAvailable) throw new InvalidOperationException("Portable Kopien und Kopien mit eigenem Datenordner ändern den Windows-Autostart nicht (er gehört der installierten Version).");
        LauncherService.Autostart(Arg.Bool(args, "enabled")); return true;
    }
    private static object OpenSystem(JsonNode args) { LauncherService.OpenSystem(Arg.Str(args, "name")); return true; }
    private static object OpenKeyboard() { Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "osk.exe")) { UseShellExecute = true }); return true; }
    private static object PlaySound() { System.Media.SystemSounds.Asterisk.Play(); return true; }
    private static object ReadSettings()
    {
        using var key = Registry.CurrentUser.OpenSubKey("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
        var ha = AtomicFile.TryReadJson(AppPaths.FilePath("home-assistant.json"), "ha-config");
        return new { autostartEnabled = key?.GetValue("EmberDeck") is string, autostartAvailable = AutostartAvailable, ha, integrations = new { games = GameService.Status(), discord = DiscordConnection.Status() } };
    }
    private object? PickProject() { var dialog = new OpenFolderDialog { Title = Loc.T("Projektordner wählen", "Choose project folder") }; return dialog.ShowDialog(this) == true ? dialog.FolderName : null; }
    private object? PickFile(JsonNode args)
    {
        var kind = Arg.OptStr(args, "kind");
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = LauncherService.PickFilter(kind), DereferenceLinks = false };
        if (dialog.ShowDialog(this) != true) return null;
        // Windows lists links to matching files whatever the filter says, and any name can be typed.
        LauncherService.RequireStartable(kind, dialog.FileName);
        return dialog.FileName;
    }
    private static object? IconFromFile(JsonNode args) => LauncherService.IconFromFile(Arg.Str(args, "path", ""));
    /// <summary>A picture for a shortcut icon (scaled to 256 px) or a widget builder image (args.size, at most 1024 px).</summary>
    private object? PickIcon(JsonNode args)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Filter = Loc.T("Rasterbilder", "Raster images") + "|*.png;*.jpg;*.jpeg;*.webp" };
        if (dialog.ShowDialog(this) != true) return null;
        if (new FileInfo(dialog.FileName).Length > IconImage.MaxSource) throw new InvalidDataException("Bild überschreitet 20 MB.");
        var size = args["size"] is JsonValue value && value.TryGetValue<int>(out var edge) ? edge : IconImage.DefaultEdge;
        return IconImage.DataUrl(File.ReadAllBytes(dialog.FileName), Path.GetExtension(dialog.FileName), size);
    }
    private object MoveDiscord(JsonNode args)
    {
        var monitorId = Arg.Str(args, "monitorId");
        var target = MonitorService.Find(monitorId);
        var onDashboard = System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle).DeviceName == target.DeviceName;
        var reserve = Arg.OptNumber(args, "reserveBottom") is { } value && double.IsFinite(value) ? (int)Math.Round(value) : 0;
        _discord.Move(Arg.Str(args, "id"), monitorId, onDashboard, reserve);
        return new { onDashboard };
    }
    private object RestoreDiscord() { _discord.Restore(); return true; }
    private object FocusWindow(JsonNode args) { _windows.Focus(Arg.Str(args, "id")); return true; }
    private object MoveWindowTo(JsonNode args) { _windows.MoveTo(Arg.Str(args, "id"), Arg.Str(args, "monitorId")); return true; }
    /// <summary>Lease of the panel, or of a device's live preview (its frame, forwarded by the panel, "holder":"preview").</summary>
    private object SetSpectrum(JsonNode args) { SetSpectrum(Holders.FromInterface(Arg.OptStr(args, "holder")), Arg.Flag(args, "enabled")); return true; }
    /// <summary>A spectrum lease of <paramref name="holder"/> (also a phone or tablet, RemoteHostHooks.Spectrum).</summary>
    private void SetSpectrum(string holder, bool enabled) => _spectrum.Set(holder, enabled);
    /// <summary>The interface shows a ping (network widget, gaming ping tile, built widget) and renews this request;
    /// without it EmberDeck sends no pings at all. Holder as with the spectrum.</summary>
    private object SetPing(JsonNode args) { SetPing(Holders.FromInterface(Arg.OptStr(args, "holder")), Arg.Flag(args, "enabled")); return true; }
    /// <summary>A ping lease of <paramref name="holder"/> (also a phone or tablet, RemoteHostHooks.Ping), to the target
    /// saved on the PC.</summary>
    private void SetPing(string holder, bool enabled) { _network.Target = NetworkService.TargetOf(_profile); _network.Ping(holder, enabled); }
    /// <summary>
    /// "EmberDeck vollständig entfernen": takes back, as the signed-in user, what EmberDeck changed (autostart, Claude
    /// hooks; the taskbar setting on exit), then runs Inno's uninstaller and exits. The uninstaller asks Windows for admin
    /// rights only after it started, so the hidden clean-up waits for its result: program gone, then (with
    /// <paramref name="deleteData"/>) credentials and the data folder go; program still there (prompt declined), then
    /// autostart and hooks are put back and credentials and data stay.
    /// </summary>
    private async Task<object> UninstallAsync(bool deleteData)
    {
        var uninstaller = SelfRemoval.Available ? SelfRemoval.Uninstaller(AppContext.BaseDirectory) : null;
        if (uninstaller == null) throw new InvalidOperationException("Diese Kopie wurde nicht mit dem Setup installiert. Bitte den Programmordner von Hand löschen.");
        var claude = _claude.Snapshot();
        var hooks = claude["observationEnabled"]?.GetValue<bool>() == true;
        var approvals = claude["approvalsEnabled"]?.GetValue<bool>() == true;
        var autostart = SelfRemoval.RemoveAutostart(AppContext.BaseDirectory);
        try { await _claude.ConfigureObservationAsync(false); } catch (Exception ex) { Log.Error("uninstall-claude", ex); }
        int uninstallerProcess;
        try { using var process = Process.Start(SelfRemoval.UninstallerStart(uninstaller)); uninstallerProcess = process?.Id ?? 0; }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode == 1223 || AppControl.Blocked(ex))
        {
            if (autostart != null) SelfRemoval.RestoreAutostart(autostart);
            if (hooks) try { await _claude.ConfigureObservationAsync(true, approvals); } catch (Exception restore) { Log.Error("uninstall-claude", restore); }
            if (AppControl.Blocked(ex)) { AppControl.Record("uninstaller", ex); throw new InvalidOperationException("Windows hat den Deinstaller blockiert (Smart App Control oder eine andere Windows-Richtlinie). Es wurde nichts entfernt."); }
            return new { started = false };
        }
        try
        {
            SelfRemoval.StartCleanup(new SelfRemoval.Cleanup(Environment.ProcessId, uninstallerProcess, Path.Combine(AppContext.BaseDirectory, "EmberDeck.exe"), AppPaths.Root,
                deleteData, autostart, hooks ? [AppPaths.PowerShell, .. Agents.ClaudeAdapter.ObservationArguments(true, approvals)] : null, CredentialStore.OwnTargets)
            { RemoteDevicesFile = Path.Combine(AppPaths.Root, "remote-devices.bin"), AdbToolsFolder = MainWindow.AdbToolsFolder });
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException) { Log.Error("uninstall-cleanup", ex); }
        // The uninstaller closes this window anyway; closing now lets it go on at once (Closed gives the taskbar back). The
        // devices get bye and adb loses EmberDeck's rules and server first (at most RemoteStopWait): Shutdown would cut
        // that stop off, and the elevated uninstaller never starts adb itself.
        _ = Dispatcher.BeginInvoke(async () => { await RemoteStoppedAsync(); Close(); Application.Current.Shutdown(); });
        return new { started = true };
    }
}

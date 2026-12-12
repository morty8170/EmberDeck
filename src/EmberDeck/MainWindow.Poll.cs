using System.Diagnostics;
using System.Windows.Interop;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck;

// The regular update (every 2 s while visible, see HostSchedule) with time limits per part, the data read only on
// demand (demand.set) and the agent checks it starts.
public partial class MainWindow
{
    /// <summary>Checks Codex and Claude. <paramref name="explicitCheck"/> (start, opening the KI-Center) searches the CLIs
    /// again and asks Claude's sign-in at once; a missing CLI is skipped quietly instead of logging an error every minute.</summary>
    private async Task ConnectAgentsAsync(bool explicitCheck = false)
    {
        if (_agentProbe || _closed) return; _agentProbe = true; _lastAgentProbe = DateTimeOffset.UtcNow;
        try
        {
            if (_codex.Installed(renew: explicitCheck)) try { await _codex.ProbeAsync(); } catch (Exception ex) { Log.Error("codex-connect", ex); }
            try { await _claude.RefreshAsync(force: explicitCheck); } catch (Exception ex) { Log.Error("claude-status", ex); }
        }
        finally { _agentProbe = false; }
    }
    private bool AgentsWanted() => _demand.Active("agents") || _codex.HasActiveWork() || _claude.HasActiveWork();
    private async Task PollAsync()
    {
        if (_polling || _closed) return; _polling = true;
        var pollStart = _generation;
        try
        {
            // Every slow part has a time limit: one that hangs keeps its last value instead of stopping the whole update
            // (until 0.23 a hanging part froze everything and "Windows-Daten sind veraltet" appeared).
            // Sensors follow every update only while something shows them, otherwise every 15 s for the warnings.
            var sensorsShown = _demand.Active("sensors");
            if (HostSchedule.SensorsDue(_sensorsTried, DateTimeOffset.UtcNow, sensorsShown))
            {
                _sensorsTried = DateTimeOffset.UtcNow;
                var read = await BoundedAsync("sensors", _sensorRead is { IsCompleted: false } ? _sensorRead : _sensorRead = Task.Run(_hardware.Read), _lastSensors);
                if (!ReferenceEquals(read, _lastSensors))
                {
                    _lastSensors = read; _sensorsAt = DateTimeOffset.UtcNow;
                    Try("sensor-warnings", () => _notifications.CheckSensors(read, _profile));
                }
            }
            var sensors = _lastSensors;
            // Each part on its own: one that throws keeps its field empty (and is logged) instead of ending this update.
            var state = new JsonObject { ["time"] = DateTimeOffset.UtcNow, ["sensors"] = JsonOptions.Node(sensors), ["sensorError"] = Stale("sensors") ? "Die Sensoren antworten nicht." : _hardware.Error, ["cpuTemperatureIssue"] = _hardware.CpuTemperatureIssue, ["hardwareNames"] = HardwareNames.Current is { } hardwareNames ? JsonOptions.Node(hardwareNames) : null, ["oledActive"] = _oled.Active, ["monitors"] = JsonOptions.Node(_lastMonitors), ["haStatus"] = _ha.Status };
            // Age of the sensor values (last successful reading) and whether shown values are older than 10 s.
            state["sensorsAt"] = _sensorsAt == default ? null : _sensorsAt.ToUnixTimeMilliseconds();
            state["sensorsStale"] = HostSchedule.SensorsStale(_sensorsAt, DateTimeOffset.UtcNow, sensorsShown);
            state["dashboardDeviceName"] = Try("screen", () => System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle).DeviceName, null);
            state["haCheck"] = Try("ha-check", () => JsonOptions.Node(_ha.LastCheck), null);
            // Parts that report their changes are built again only after a change (or every 30 s); otherwise the part of
            // the last update is kept as it is (no copy, not serialised again to compare).
            var carried = new List<string>();
            void Part(string key, string area, long version, bool always, Func<JsonNode?> build)
            {
                if (!always && !_carry.Due(key, version, DateTimeOffset.UtcNow) && _snapshot is JsonObject previous && previous.ContainsKey(key)) { carried.Add(key); return; }
                try { state[key] = build(); _carry.Built(key, version, DateTimeOffset.UtcNow); }
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + area, ex); state[key] = null; }
            }
            // While Home Assistant is disconnected the switches empty themselves after 30 s: built every update then.
            Part("haControls", "ha-controls", Interlocked.Read(ref _haVersion), _ha.DisconnectedAt != null, () => _ha.ControlsSnapshot(_haInterest));
            Part("codex", "codex", Interlocked.Read(ref _agentVersion), false, () => _codex.Snapshot());
            Part("claude", "claude", Interlocked.Read(ref _agentVersion), false, () => _claude.Snapshot());
            state["update"] = Try("update", () => _updates.Snapshot(), null);
            // Core Audio off the UI thread (thread pool = MTA), with the same time limit and single run as the sensors.
            // Current() reads Windows again only after a reported change or every 30 s (safety net), else the cached state.
            var audio = await BoundedAsync("audio", _audioRead is { IsCompleted: false } ? _audioRead : _audioRead = Task.Run<JsonNode?>(() => _audio.Current()), null);
            if (audio != null) state["audio"] = audio;
            else if (_snapshot["audio"] is JsonNode lastAudio && !Stale("audio")) state["audio"] = lastAudio.DeepClone();
            else state["audioError"] = "Windows-Audio ist nicht verfügbar.";
            try { state["media"] = await _media.ReadAsync(); _mediaFailures = 0; }
            catch (Exception ex)
            {
                // A short hiccup keeps the last known track; only a lasting failure shows the error.
                if (++_mediaFailures < 3 && _snapshot["media"] is JsonNode known) state["media"] = known.DeepClone();
                else state["mediaError"] = ex is TimeoutException ? "Die Windows-Mediensteuerung antwortet gerade nicht." : "Windows-Mediensteuerung ist nicht verfügbar.";
                Log.Error("media", ex);
            }
            if (state["media"] is JsonNode playingNow) _music.Remember(playingNow); state["mediaLast"] = _music.Last;
            // Off the UI thread: frames may come from the EmberDeck service over a local pipe.
            var (running, fps) = await BoundedAsync("game", _gameRead is { IsCompleted: false } ? _gameRead
                : _gameRead = Task.Run<(RunningGame?, FrameReading?)>(() =>
                {
                    // Frames only while a game runs or a program covers its screen (GameService.Frames): no graphics
                    // events and no question to the system service otherwise.
                    var game = _games.Running(() => _fps.Presenting);
                    _fps.Want(_games.Frames);
                    return (game, game == null ? null : _fps.Measure(game.Pids));
                }), (null, null));
            if (running != null) state["game"] = JsonOptions.Node(running.Info);
            state["fps"] = JsonOptions.Node(new { value = fps?.Fps, low1 = fps?.Low1, low01 = fps?.Low01, frameTime = fps?.FrameTime, frames = fps?.Frames.Select(f => Math.Round(f, 1)), status = _fps.Status, needsPermission = _fps.NeedsPermission, source = _fps.Source });
            Part("discord", "discord", Interlocked.Read(ref _discordVersion), false, () => _discordConnection.Snapshot());
            state["discordSpeaking"] = Try("discord-speaking", () => _discordConnection.Speaking(), null);
            // Network only while something shows it (network widget, ping, built widget), off the UI thread.
            if (_demand.Active("network") || _network.Wanted(DateTimeOffset.UtcNow))
            {
                var network = await BoundedAsync("network", _networkRead is { IsCompleted: false } ? _networkRead : _networkRead = Task.Run<object?>(_network.Read), null);
                if (network != null) state["network"] = JsonOptions.Node(network);
                else if (_snapshot["network"] is JsonNode lastNetwork && !Stale("network")) state["network"] = lastNetwork.DeepClone();
            }
            // Discord's voice state comes by events; it is read again only while something needs it (every 30 s).
            if (!_discordProbe && HostSchedule.DiscordDue(_discordReadAt, DateTimeOffset.UtcNow, DiscordWanted())) ProbeDiscordAsync().Forget("discord-probe");
            var activity = await BoundedAsync("activity", _activityRead is { IsCompleted: false } ? _activityRead : _activityRead = Task.Run<object?>(ActivityService.Read), null);
            state["activity"] = activity == null ? _snapshot["activity"]?.DeepClone() : JsonOptions.Node(activity);
            if (Stale("activity")) state["activityStale"] = true;
            using var process = Process.GetCurrentProcess(); state["resources"] = JsonOptions.Node(new { workingSetMB = process.WorkingSet64 / 1048576d, cpuSeconds = process.TotalProcessorTime.TotalSeconds });
            if (_security.Last is { } security) state["security"] = JsonOptions.Node(security);
            if (_security.LastError is { } securityError) state["securityError"] = securityError;
            await CollectOnDemandAsync(state, sensors);
            // A push (media, audio, Discord, Home Assistant) that arrived while this update was reading is newer than
            // what the update read: keep it instead of sending the older value back.
            KeepNewerPatches(state, _snapshot, _patchedAt, pollStart);
            var unchanged = PollCarry.Carry(state, _snapshot, carried);
            _snapshot = state; EmitState(state, unchanged);
            if (_security.Due) _security.TickAsync().Forget("security-check");
            // Agents only while something shows them or an own task runs (no Codex/Claude process every minute otherwise).
            if (AgentSchedule.ProbeDue(DateTimeOffset.UtcNow, _lastAgentProbe, _demand.Active("agents"), _codex.HasActiveWork() || _claude.HasActiveWork())) ConnectAgentsAsync().Forget("agents-connect");
            if (_demand.Active("agents")) _claude.ProbeLimitsAsync().Forget("claude-limits");
            // Update check (setting "Automatisch nach Updates suchen", default on): shortly after start, then every 12 hours.
            if (_updates.Due && UpdateService.Enabled(_profile)) _updates.CheckAsync().Forget("update-check");
        }
        catch (Exception ex) { Log.Error("poll", ex); }
        finally { _polling = false; if (_closed) _hardware.Dispose(); }
    }
    private Task<SensorReading[]>? _sensorRead;
    private DateTimeOffset _sensorsTried, _sensorsAt;
    private Task<(RunningGame? Game, FrameReading? Fps)>? _gameRead;
    private Task<object?>? _activityRead, _networkRead, _storageRead;
    private Task<JsonNode?>? _audioRead;
    private MonitorInfo[] _lastMonitors = [];
    private int _mediaFailures;
    /// <summary>Waits at most 8 s for a slow part of the update. A part that takes longer keeps running in the background
    /// (the next update waits for that same run instead of starting a second one) and this update uses the fallback; a
    /// part that throws uses the fallback too. Both are logged at most every 10 minutes per part.</summary>
    private async Task<T> BoundedAsync<T>(string part, Task<T> task, T fallback)
    {
        try { var value = await task.WaitAsync(PartLimit); _fallbacks.Record(part, true); return value; }
        catch (TimeoutException ex) { Log.Warn("poll-slow-" + part, ex); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
        _fallbacks.Record(part, false);
        return fallback;
    }
    internal static readonly TimeSpan PartLimit = TimeSpan.FromSeconds(8);
    private readonly PollParts _fallbacks = new();
    /// <summary>True after three updates in a row that had to use the fallback for this part: its value is then marked
    /// as old instead of passing for current.</summary>
    private bool Stale(string part) => _fallbacks.Stale(part);
    /// <summary>A quick part of the update that may throw: logged (at most every 10 minutes), the update goes on.</summary>
    private static T? Try<T>(string part, Func<T> read, T? fallback)
    {
        try { return read(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); return fallback; }
    }
    private static void Try(string part, Action action)
    {
        try { action(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + part, ex); }
    }
    /// <summary>Sleep timer, and the data only collected while something shows it (demand.set): drives every 3 s, power
    /// plans every 10 s, wireless batteries every 60 s (in the background, devices answer slowly). Warnings for full
    /// drives and low batteries run on their own slow schedule.</summary>
    private object? _storageLast, _powerLast;
    private async Task CollectOnDemandAsync(JsonObject state, SensorReading[] sensors)
    {
        var now = DateTimeOffset.UtcNow;
        if (_sleep.Current.Active) state["sleepTimer"] = JsonOptions.Node(_sleep.Snapshot());
        if (_demand.Active("storage"))
        {
            // WMI queries (storage management every 5 minutes, disk counters every 3 s) stay off the UI thread.
            // Same time limit and single run as the sensors: a hanging WMI provider keeps the last drives, marked.
            if (_storageLast == null || now - _storageAt > TimeSpan.FromSeconds(3))
            {
                var storage = await BoundedAsync("storage", _storageRead is { IsCompleted: false } ? _storageRead : _storageRead = Task.Run<object?>(() => _storage.Read(sensors)), null);
                if (storage != null) _storageLast = storage;
                _storageAt = now;
            }
            if (_storageLast != null)
            {
                var node = JsonOptions.Node(_storageLast);
                if (Stale("storage")) node["error"] = "Die Laufwerksdaten antworten gerade nicht.";
                state["storage"] = node;
            }
            else if (Stale("storage")) state["storage"] = JsonOptions.Node(new { drives = Array.Empty<object>(), at = now.ToUnixTimeMilliseconds(), error = "Die Laufwerksdaten antworten gerade nicht." });
        }
        else _storageLast = null;
        if (_demand.Active("power"))
        {
            if (_powerLast == null || now - _powerAt > TimeSpan.FromSeconds(10)) { _powerLast = PowerPlanService.Read(); _powerAt = now; }
            state["powerPlan"] = JsonOptions.Node(_powerLast);
        }
        else _powerLast = null;
        var batteriesShown = _demand.Active("batteries");
        if ((batteriesShown && _batteries.Due(TimeSpan.FromSeconds(60))) || (_batteries.NotifyWanted(_profile) && _batteries.Due(TimeSpan.FromMinutes(5))))
            _ = Task.Run(async () =>
            {
                try { await _batteries.RefreshAsync(); }
                catch (Exception ex) { Log.Error("batteries", ex); }
                _ = Dispatcher.BeginInvoke(() =>
                {
                    if (_closed) return;
                    _batteries.CheckWarnings(_profile, _notifications);
                    if (!_demand.Active("batteries")) return;
                    Patch(new JsonObject { ["batteries"] = JsonOptions.Node(_batteries.Last) });
                });
            });
        if (batteriesShown && _snapshot["batteries"] is JsonNode known) state["batteries"] = known.DeepClone();
        if (now - _warningsAt > TimeSpan.FromMinutes(10)) { _warningsAt = now; try { _storage.CheckWarnings(_profile, _notifications); } catch (Exception ex) { Log.Error("storage-warn", ex); } }
    }
    private object SetDemand(JsonNode args)
    {
        var topic = args["topic"]?.GetValue<string>() ?? "";
        var enabled = args["enabled"]?.GetValue<bool>() == true;
        var first = enabled && !_demand.Active(topic);
        _demand.Set(topic, enabled);
        // Drive sensors follow the 2-second update only while drive values are shown (the lease ends by itself).
        if (topic == "storage") _hardware.StorageShown = () => _demand.Active("storage");
        // The first request does not wait for the next 2-second poll. Opening the KI-Center or showing an agent widget
        // checks the agents at once (unless that just happened, e.g. on start).
        if (first) _ = Dispatcher.BeginInvoke(() => PollAsync().Forget("poll"));
        if (first && topic == "agents" && DateTimeOffset.UtcNow - _lastAgentProbe > TimeSpan.FromSeconds(10)) _ = Dispatcher.BeginInvoke(() => ConnectAgentsAsync(true).Forget("agents-connect"));
        // Showing Discord reads its state at once (it may have started meanwhile) and pushes it.
        if (first && topic == "discord") _ = Dispatcher.BeginInvoke(() => PushDiscordAsync().Forget("discord-push"));
        return true;
    }
}

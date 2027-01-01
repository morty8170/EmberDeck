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
    /// again and asks Claude's sign-in at once; a missing CLI is skipped quietly instead of logging an error every minute.
    /// Started with --no-agents (AgentStart) never: start, update, demand and standby all come through here.</summary>
    private async Task ConnectAgentsAsync(bool explicitCheck = false)
    {
        if (AgentStart.Off || _agentProbe || _closed) return; _agentProbe = true; _lastAgentProbe = DateTimeOffset.UtcNow;
        try
        {
            await _codex.CheckAsync(renew: explicitCheck);
            try { await _claude.RefreshAsync(force: explicitCheck); } catch (Exception ex) { Log.Error("claude-status", ex); }
        }
        finally { _agentProbe = false; }
    }
    private bool AgentsWanted() => _demand.Active("agents") || _codex.HasActiveWork() || _claude.HasActiveWork();
    private async Task PollAsync()
    {
        if (_polling || _closed) return; _polling = true;
        var pollStart = _publisher.Generation;
        var pollClock = Log.Verbose ? Stopwatch.GetTimestamp() : 0;
        try
        {
            Try("agent-notices", _agentNotices.Tick);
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
                    _lastSensors = read = _sensorRange.Apply(read); _sensorsAt = DateTimeOffset.UtcNow;
                    Try("sensor-warnings", () => _notifications.CheckSensors(read, _profile));
                    // The hour of history of the hardware detail views (MainWindow.Hardware.cs).
                    RecordHistory(read);
                }
            }
            var sensors = _lastSensors;
            // Each part on its own: one that throws keeps its field empty (and is logged) instead of ending this update.
            var state = new JsonObject { ["time"] = DateTimeOffset.UtcNow, ["sensors"] = JsonOptions.Node(sensors), ["sensorError"] = Stale("sensors") ? "Die Sensoren antworten nicht." : _hardware.Error, ["cpuTemperatureIssue"] = _hardware.CpuTemperatureIssue, ["hardwareNames"] = HardwareNames.Current is { } hardwareNames ? JsonOptions.Node(hardwareNames) : null, ["oledActive"] = _oled.Active, ["monitors"] = JsonOptions.Node(_lastMonitors), ["haStatus"] = _ha.Status };
            // Age of the sensor values (last successful reading) and whether shown values are older than 10 s.
            state["sensorsAt"] = _sensorsAt == default ? null : _sensorsAt.ToUnixTimeMilliseconds();
            state["sensorsStale"] = HostSchedule.SensorsStale(_sensorsAt, DateTimeOffset.UtcNow, sensorsShown);
            state["dashboardDeviceName"] = Try("screen", () => System.Windows.Forms.Screen.FromHandle(new WindowInteropHelper(this).Handle).DeviceName, null);
            state["deckMonitor"] = DeckScreenId();
            state["haCheck"] = Try("ha-check", () => JsonOptions.Node(_ha.LastCheck), null);
            // The window's frame (also pushed when it changes, SetFrame): the drag strip only without a title bar.
            state["titleBar"] = _titleBar;
            // Parts that report their changes are built again only after a change (or every 30 s); otherwise the part of
            // the last update is kept as it is (no copy, not serialised again to compare).
            var carried = new List<string>();
            void Part(string key, string area, long version, bool always, Func<JsonNode?> build)
            {
                if (!always && !_carry.Due(key, version, DateTimeOffset.UtcNow) && _publisher.Snapshot.ContainsKey(key)) { carried.Add(key); return; }
                try { state[key] = build(); _carry.Built(key, version, DateTimeOffset.UtcNow); }
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("poll-fail-" + area, ex); state[key] = null; }
            }
            // While Home Assistant is disconnected the switches empty themselves after 30 s: built every update then.
            Part("haControls", "ha-controls", Interlocked.Read(ref _haVersion), _ha.DisconnectedAt != null, () => _ha.ControlsSnapshot(_haInterest.Union()));
            Part("codex", "codex", Interlocked.Read(ref _agentVersion), false, () => _codex.Snapshot());
            Part("claude", "claude", Interlocked.Read(ref _agentVersion), false, () => _claude.Snapshot());
            // Only the number that says "agents.activity" has something new, never the record itself.
            state["agentActivity"] = _agentActivity.Version;
            state["update"] = Try("update", () => _updates.Snapshot(), null);
            // Core Audio off the UI thread (thread pool = MTA), with the same time limit and single run as the sensors.
            // Current() reads Windows again only after a reported change or every 30 s (safety net), else the cached state.
            var audio = await BoundedAsync("audio", _audioRead is { IsCompleted: false } ? _audioRead : _audioRead = Task.Run<JsonNode?>(() => _audio.Current()), null);
            if (audio != null) state["audio"] = audio;
            else if (_publisher.Snapshot["audio"] is JsonNode lastAudio && !Stale("audio")) state["audio"] = lastAudio.DeepClone();
            else state["audioError"] = "Windows-Audio ist nicht verfügbar.";
            try { state["media"] = WithMixer(await _media.ReadAsync()); _mediaFailures = 0; }
            catch (Exception ex)
            {
                // A short hiccup keeps the last known track; only a lasting failure shows the error.
                if (++_mediaFailures < 3 && _publisher.Snapshot["media"] is JsonNode known) state["media"] = known.DeepClone();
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
                    var game = _games.Running();
                    _fps.Want(_games.Frames);
                    return (game, game == null ? null : _fps.Measure(game.Pids));
                }), (null, null));
            // The hour of the frame rate, with the next row of the hardware history (null: a gap).
            _history.Frame(running == null ? null : fps?.Fps);
            if (running != null) state["game"] = JsonOptions.Node(running.Info);
            // The mixer marks the game; a scan that did not answer in time ends no game.
            if (_gameRead is { IsCompletedSuccessfully: true, Result.Game: var playing })
                _audio.SetGame(playing?.Title, playing?.Pids ?? []);
            _captureWorld.Frames(fps?.Fps); // a game that draws and still shares no picture is named on the key
            state["fps"] = JsonOptions.Node(new { value = fps?.Fps, low1 = fps?.Low1, low01 = fps?.Low01, frameTime = fps?.FrameTime, frames = fps?.Frames.Select(f => Math.Round(f, 1)), status = _fps.Status, needsPermission = _fps.NeedsPermission, source = _fps.Source });
            Part("discord", "discord", Interlocked.Read(ref _discordVersion), false, () => _discordConnection.Snapshot());
            state["discordSpeaking"] = Try("discord-speaking", () => _discordConnection.Speaking(), null);
            // Network only while something shows it (network widget, ping, built widget), off the UI thread.
            if (_demand.Active("network") || _network.Wanted(DateTimeOffset.UtcNow))
            {
                var network = await BoundedAsync("network", _networkRead is { IsCompleted: false } ? _networkRead : _networkRead = Task.Run<object?>(_network.Read), null);
                if (network != null) state["network"] = JsonOptions.Node(network);
                else if (_publisher.Snapshot["network"] is JsonNode lastNetwork && !Stale("network")) state["network"] = lastNetwork.DeepClone();
            }
            // Top programs while a hardware detail view is open, and the speed test's state (MainWindow.Hardware.cs).
            await CollectHardwareDetailsAsync(state, Part);
            // Captures push their changes themselves (MainWindow.Capture.cs); built again only after one.
            Part("capture", "capture", _capture.Version, false, _capture.State);
            // What came from a phone, for the card "Vom Handy" (MainWindow.Phone.cs).
            CollectPhone(Part, carried);
            // Discord's voice state comes by events; it is read again only while something needs it (every 30 s).
            if (!_discordProbe && (HostSchedule.DiscordDue(_discordReadAt, DateTimeOffset.UtcNow, DiscordWanted()) || DiscordStarted())) ProbeDiscordAsync().Forget("discord-probe");
            var activity = await BoundedAsync("activity", _activityRead is { IsCompleted: false } ? _activityRead : _activityRead = Task.Run<object?>(ActivityService.Read), null);
            state["activity"] = activity == null ? _publisher.Snapshot["activity"]?.DeepClone() : JsonOptions.Node(activity);
            if (Stale("activity")) state["activityStale"] = true;
            using var process = Process.GetCurrentProcess(); state["resources"] = JsonOptions.Node(new { workingSetMB = process.WorkingSet64 / 1048576d, cpuSeconds = process.TotalProcessorTime.TotalSeconds });
            if (_security.Last is { } security) state["security"] = JsonOptions.Node(security);
            if (_security.LastError is { } securityError) state["securityError"] = securityError;
            await CollectOnDemandAsync(state, sensors);
            // Reading may have taken seconds: a device tells the PC's clock by the moment this goes out (hostClock.ts).
            state["time"] = DateTimeOffset.UtcNow;
            // Pushes that arrived while this update was reading stay (they are newer than what it read).
            _publisher.Publish(state, pollStart, carried);
            if (_security.Due) _security.TickAsync().Forget("security-check");
            // Agents only while something shows them or an own task runs (no Codex/Claude process every minute otherwise).
            if (AgentSchedule.ProbeDue(DateTimeOffset.UtcNow, _lastAgentProbe, _demand.Active("agents"), _codex.HasActiveWork() || _claude.HasActiveWork())) ConnectAgentsAsync().Forget("agents-connect");
            if (_demand.Active("agents")) _claude.ProbeLimitsAsync().Forget("claude-limits");
            // Update check (always on since mode "Aus" is gone): shortly after start, then every 30 minutes, without a word
            // unless it finds something. A newer version is then downloaded and verified in the background (PrepareAsync).
            if (_updates.Due) _updates.CheckQuietlyAsync().Forget("update-check");
            else if (_updates.PrepareDue) _updates.PrepareAsync().Forget("update-prepare");
            // Anonymous usage numbers ("Anonyme Nutzungszahlen"): every 30 minutes, only after the person agreed (usage-consent).
            _usageStats.Tick();
        }
        catch (Exception ex) { Log.Error("poll", ex); }
        finally { _polling = false; if (_closed) _hardware.Dispose(); if (pollClock != 0) _pollTimes.Add((long)Stopwatch.GetElapsedTime(pollClock).TotalMilliseconds); }
    }
    /// <summary>Durations of the regular update while the detailed log is on: one summary line a minute.</summary>
    private readonly PollTimes _pollTimes = new();
    private sealed class PollTimes
    {
        private long _since = Environment.TickCount64, _total, _max;
        private int _count;
        public void Add(long ms)
        {
            _count++; _total += ms; _max = Math.Max(_max, ms);
            if (Environment.TickCount64 - _since < 60_000) return;
            Log.Debug("poll", $"updates={_count} avgMs={_total / _count} maxMs={_max}");
            _since = Environment.TickCount64; _count = 0; _total = 0; _max = 0;
        }
    }
    private Task<SensorReading[]>? _sensorRead;
    private DateTimeOffset _sensorsTried, _sensorsAt;
    private Task<(RunningGame? Game, FrameReading? Fps)>? _gameRead;
    private Task<object?>? _activityRead, _networkRead;
    private readonly DemandRead<object?> _storageRead = new();
    private Task<JsonNode?>? _audioRead;
    private MonitorInfo[] _lastMonitors = [];
    private int _mediaFailures;
    // Time limits, fallbacks and logging of the parts of the update: PollGuard.
    private readonly PollGuard _guard = new();
    private Task<T> BoundedAsync<T>(string part, Task<T> task, T fallback) => _guard.BoundedAsync(part, task, fallback);
    private bool Stale(string part) => _guard.Stale(part);
    private static T? Try<T>(string part, Func<T> read, T? fallback) => PollGuard.Try(part, read, fallback);
    private static void Try(string part, Action action) => PollGuard.Try(part, action);
    // Start the first read at the demand edge, even if a regular poll is busy elsewhere.
    // The full result stays with the bounded poll. A late preview must never replace it.
    private Task<object?> StartStorageRead(SensorReading[] sensors)
    {
        Task<object?>? task = null;
        void ShowCapacity(object preview) => Dispatcher.BeginInvoke(() =>
        {
            if (!_closed && _demand.Active("storage") && _storageRead.Is(task) && _storageLast == null)
                Patch(new JsonObject { ["storage"] = JsonOptions.Node(preview) });
        });
        var preview = _storageLast == null;
        return task = Task.Run<object?>(() => _storage.Read(sensors, preview ? ShowCapacity : null));
    }

    /// <summary>Sleep timer, and the data only collected while something shows it (demand.set): drives every 3 s, power
    /// plans every 10 s, wireless batteries every 60 s (in the background; receivers that
    /// have to be asked much less often, ReceiverSchedule). Warnings for full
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
                var read = _storageRead.Current(() => StartStorageRead(sensors));
                var storage = await BoundedAsync("storage", read, null);
                if (storage != null)
                {
                    // A preview pushed during this poll wins over the poll's snapshot (StatePublisher).
                    // Push the finished first reading as well, so it wins immediately.
                    if (_storageLast == null && !_closed && _demand.Active("storage"))
                        Patch(new JsonObject { ["storage"] = JsonOptions.Node(storage) });
                    _storageLast = storage;
                }
                _storageRead.Taken(read);
                _storageAt = now;
            }
            if (_storageLast != null)
            {
                var node = JsonOptions.Node(_storageLast);
                if (Stale("storage")) node["error"] = "Die Laufwerksdaten antworten gerade nicht.";
                state["storage"] = node;
            }
            else if (_publisher.Snapshot["storage"] is JsonObject preview && preview["loading"]?.GetValue<bool>() == true)
            {
                var node = preview.DeepClone();
                if (Stale("storage"))
                {
                    node["loading"] = false;
                    node["error"] = "Die Laufwerksdaten antworten gerade nicht.";
                }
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
        await CollectHdrAsync(state);
        if (state["activity"]?["idleSeconds"] is JsonValue idle && idle.TryGetValue<long>(out var idleSeconds)) _batteries.Input(idleSeconds);
        var batteriesShown = _demand.Active("batteries");
        if ((batteriesShown && _batteries.Due(TimeSpan.FromSeconds(60))) || (_batteries.NotifyWanted(_profile) && _batteries.Due(TimeSpan.FromMinutes(5))))
            _ = Task.Run(async () =>
            {
                try { await _batteries.RefreshAsync(batteriesShown); }
                catch (Exception ex) { Log.Error("batteries", ex); }
                _ = Dispatcher.BeginInvoke(() =>
                {
                    if (_closed) return;
                    _batteries.CheckWarnings(_profile, _notifications);
                    if (!_demand.Active("batteries")) return;
                    Patch(new JsonObject { ["batteries"] = JsonOptions.Node(_batteries.Last) });
                });
            });
        if (batteriesShown && _publisher.Snapshot["batteries"] is JsonNode known) state["batteries"] = known.DeepClone();
        if (now - _warningsAt > TimeSpan.FromMinutes(10)) { _warningsAt = now; try { _storage.CheckWarnings(_profile, _notifications); } catch (Exception ex) { Log.Error("storage-warn", ex); } }
    }
    /// <summary>"Min/Max zurücksetzen": the temperatures' range starts over with the values shown now.</summary>
    private object ResetSensorRange()
    {
        _sensorRange.Reset();
        _lastSensors = _sensorRange.Apply(_lastSensors);
        Patch(new JsonObject { ["sensors"] = JsonOptions.Node(_lastSensors) });
        return true;
    }
    private object SetDemand(JsonNode args)
    {
        var topic = Arg.Str(args, "topic", "");
        var enabled = Arg.Flag(args, "enabled");
        // The panel's lease, or that of a device's live preview (its frame, forwarded by the panel, "holder":"preview").
        SetDemand(Holders.FromInterface(Arg.OptStr(args, "holder")), topic, enabled);
        return true;
    }
    /// <summary>A demand lease of <paramref name="holder"/>: the panel, the preview frame or a phone or tablet
    /// (RemoteHostHooks.Demand, "remote:&lt;session&gt;").</summary>
    private void SetDemand(string holder, string topic, bool enabled)
    {
        var first = enabled && !_demand.Active(topic);
        _demand.Set(holder, topic, enabled);
        // Drive sensors follow the 2-second update only while drive values are shown (the lease ends by itself).
        if (topic == "storage")
        {
            _hardware.StorageShown = () => _demand.Active("storage");
            if (first && _storageLast == null) _storageRead.Open(() => StartStorageRead(_lastSensors));
        }
        // Received files: their list and small pictures only while a card shows them; each renewal looks at the folder again.
        if (topic == "files") _filesView.Want(_demand.Active("files"));
        // Somebody looks at the batteries: a receiver that was silent is asked again soon.
        if (first && topic == "batteries") _batteries.Wake();
        // The first request does not wait for the next 2-second poll. Opening the KI-Center or showing an agent widget
        // checks the agents at once (unless that just happened, e.g. on start).
        if (first) _ = Dispatcher.BeginInvoke(() => PollAsync().Forget("poll"));
        if (first && topic == "agents" && DateTimeOffset.UtcNow - _lastAgentProbe > TimeSpan.FromSeconds(10)) _ = Dispatcher.BeginInvoke(() => ConnectAgentsAsync(true).Forget("agents-connect"));
        // Showing Discord reads its state at once (it may have started meanwhile) and pushes it.
        if (first && topic == "discord") _ = Dispatcher.BeginInvoke(() => PushDiscordAsync().Forget("discord-push"));
    }
}

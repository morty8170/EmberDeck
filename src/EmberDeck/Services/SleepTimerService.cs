namespace EmberDeck.Services;

/// <summary>
/// Music sleep timer. Runs in the host, so it keeps going when the interface reloads or another view is shown. At the
/// end every Windows media session that is playing gets "pause" (Spotify, browsers, media players …). Optionally the
/// volume of the playing apps (on other outputs than the default one only what a person hears, never a call) sinks slowly
/// over the last seconds and is put back after the pause, so the next start is not silent. "After this track" pauses when the current track ends (time left from the player's timeline, and at the
/// latest when the track changes).
/// </summary>
public sealed class SleepTimerService : IDisposable
{
    private readonly MediaService _media;
    private readonly AudioService _audio;
    private readonly Func<DateTimeOffset> _now;
    private readonly object _gate = new();
    private System.Threading.Timer? _timer;
    private State _state = State.Idle;
    private IReadOnlyList<SleepVolume>? _volumes;
    private bool _finishing;
    public event Action? Changed;
    /// <summary>Raised once when the timer paused the music (for a notification).</summary>
    public event Action<int>? Finished;

    /// <summary>Mode "time": ends at <see cref="Ends"/>; "track": at the end of the track <see cref="Track"/>.</summary>
    public sealed record State(bool Active, string Mode, DateTimeOffset? Ends, double? PausedLeft, double Total, int Fade, string? Track)
    {
        public static readonly State Idle = new(false, "time", null, null, 0, 0, null);
        public double Left(DateTimeOffset now) => PausedLeft ?? (Ends is { } end ? Math.Max(0, (end - now).TotalSeconds) : 0);
    }

    public SleepTimerService(MediaService media, AudioService audio, Func<DateTimeOffset>? now = null, string? volumesPath = null)
    {
        _media = media; _audio = audio; _now = now ?? (() => DateTimeOffset.UtcNow);
        _volumesPath = volumesPath ?? AppPaths.FilePath("sleep-volumes.json");
        // EmberDeck ended in the middle of a fade (crash, shutdown): put the apps back to their volume.
        if (LoadVolumes(_volumesPath) is { } leftover)
            try { _audio.SetSessionVolumes(leftover); SaveVolumes(_volumesPath, null); }
            catch (Exception ex) { Log.Error("sleep-timer-restore", ex); }
    }

    // ---------- Volumes before the fade, also on disk ----------
    private readonly string _volumesPath;
    internal static IReadOnlyList<SleepVolume>? LoadVolumes(string path)
    {
        try
        {
            if (!File.Exists(path)) return null;
            var saved = JsonNode.Parse(File.ReadAllText(path));
            // Before 0.36: { session: volume }, always on the default output.
            if (saved is JsonObject old) return [.. old.Deserialize<Dictionary<string, float>>()!.Select(v => new SleepVolume(null, v.Key, v.Value))];
            var volumes = saved.Deserialize<List<SleepVolume?>>();
            return volumes == null || volumes.Any(v => v?.Id == null) ? null : [.. volumes.OfType<SleepVolume>()];
        }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }
    /// <summary>Writes the volumes (null deletes the file).</summary>
    internal static void SaveVolumes(string path, IReadOnlyList<SleepVolume>? volumes)
    {
        try { if (volumes == null) File.Delete(path); else File.WriteAllText(path, JsonSerializer.Serialize(volumes)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("sleep-timer-volumes", ex); }
    }
    // "After this track" without a known length assumes an hour; the interface says so.
    private bool _estimated;

    public State Current { get { lock (_gate) return _state; } }

    public object Snapshot()
    {
        var s = Current;
        var now = _now();
        return new { active = s.Active, estimated = s.Active && s.Mode == "track" && _estimated, mode = s.Mode, paused = s.PausedLeft != null, endsAt = s.Ends?.ToUnixTimeMilliseconds(), left = Math.Round(s.Left(now)), total = Math.Round(s.Total), fade = s.Fade, fading = s.Active && s.PausedLeft == null && s.Fade > 0 && s.Left(now) <= s.Fade };
    }

    /// <summary>Starts (or restarts) the timer. minutes 1–720; fade 0–300 s (never longer than the timer).</summary>
    public async Task<object> StartAsync(string mode, double minutes, int fade)
    {
        if (mode is not ("time" or "track")) throw new InvalidDataException("Unbekannte Sleep-Timer-Art.");
        fade = Math.Clamp(fade, 0, 300);
        State next;
        if (mode == "track")
        {
            var track = await _media.TrackAsync();
            if (track.Key == null || !track.Playing) throw new InvalidOperationException("Gerade läuft keine Musik.");
            var left = track.Left ?? 3600;
            _estimated = track.Left == null;
            next = new State(true, "track", _now().AddSeconds(left), null, left, Math.Min(fade, (int)left), track.Key);
        }
        else
        {
            if (!double.IsFinite(minutes) || minutes < 1 || minutes > 720) throw new InvalidDataException("Der Sleep-Timer läuft 1 bis 720 Minuten.");
            next = new State(true, "time", _now().AddMinutes(minutes), null, minutes * 60, (int)Math.Min(fade, minutes * 60), null);
        }
        RestoreVolumes();
        lock (_gate) { _state = next; _finishing = false; _timer ??= new System.Threading.Timer(_ => _ = TickAsync(), null, 500, 500); }
        Changed?.Invoke();
        return Snapshot();
    }

    public object Pause()
    {
        lock (_gate)
        {
            if (!_state.Active || _state.PausedLeft != null) return Snapshot();
            _state = _state with { PausedLeft = _state.Left(_now()), Ends = null };
        }
        RestoreVolumes();
        Changed?.Invoke();
        return Snapshot();
    }

    public object Resume()
    {
        lock (_gate)
        {
            if (!_state.Active || _state.PausedLeft is not { } left) return Snapshot();
            _state = _state with { Ends = _now().AddSeconds(left), PausedLeft = null };
        }
        Changed?.Invoke();
        return Snapshot();
    }

    /// <summary>More (or, with a negative value, less) time; a "track" timer becomes a normal one.</summary>
    public object Extend(double minutes)
    {
        if (!double.IsFinite(minutes) || minutes is < -120 or > 240 || minutes == 0) throw new InvalidDataException("Ungültige Verlängerung.");
        lock (_gate)
        {
            if (!_state.Active) return Snapshot();
            var now = _now();
            var left = Math.Clamp(_state.Left(now) + minutes * 60, 60, 720 * 60);
            _state = _state with { Mode = "time", Track = null, Total = Math.Max(_state.Total, left), Ends = _state.PausedLeft == null ? now.AddSeconds(left) : null, PausedLeft = _state.PausedLeft == null ? null : left };
        }
        RestoreVolumes();
        Changed?.Invoke();
        return Snapshot();
    }

    public object Cancel()
    {
        lock (_gate) { _state = State.Idle; _timer?.Dispose(); _timer = null; }
        RestoreVolumes();
        Changed?.Invoke();
        return Snapshot();
    }

    // A tick still waiting for a slow media answer is not started a second time.
    private int _ticking;
    /// <summary>Test hook: runs at the start of a tick, inside the tick lock.</summary>
    internal Func<Task>? BeforeTick;

    /// <summary>One tick at a time: media queries can take longer than the 500 ms between ticks, and two parallel
    /// ticks could remember an already lowered volume as the original one.</summary>
    internal async Task TickAsync()
    {
        if (Interlocked.Exchange(ref _ticking, 1) == 1) return;
        try
        {
            if (BeforeTick != null) await BeforeTick();
            await TickOnceAsync();
        }
        finally { Volatile.Write(ref _ticking, 0); }
    }

    private async Task TickOnceAsync()
    {
        State state;
        lock (_gate) { state = _state; if (!state.Active || state.PausedLeft != null || _finishing) return; }
        try
        {
            if (state.Mode == "track")
            {
                var track = await _media.TrackAsync();
                // A new track started (or the player stopped): end now; otherwise follow the player's time left.
                if (track.Key != state.Track) { await FinishAsync(); return; }
                if (track.Left is { } left && track.Playing)
                    lock (_gate)
                    {
                        _estimated = false; // the player now reports the time left
                        if (_state.Active && _state.Mode == "track") _state = _state with { Ends = _now().AddSeconds(Math.Max(0, left - 0.4)) };
                    }
            }
            var remaining = Current.Left(_now());
            if (remaining <= 0) { await FinishAsync(); return; }
            if (state.Fade > 0 && remaining <= state.Fade) Fade(remaining / state.Fade);
        }
        catch (Exception ex) { Log.Error("sleep-timer", ex); }
    }

    /// <summary>Volume of the playing apps at <paramref name="factor"/> (1 = as before the fade, 0 = silent).</summary>
    private void Fade(double factor)
    {
        if (_volumes == null)
        {
            var playing = _audio.PlayingSessions();
            if (playing.Count == 0) return;
            _volumes = playing;
            SaveVolumes(_volumesPath, _volumes);
            Changed?.Invoke();
        }
        // A gentle curve: the ear hears the last part of a linear fade as a sudden drop.
        var level = (float)Math.Pow(Math.Clamp(factor, 0, 1), 1.6);
        _audio.SetSessionVolumes([.. _volumes.Select(v => v with { Volume = v.Volume * level })]);
    }

    private void RestoreVolumes()
    {
        var volumes = Interlocked.Exchange(ref _volumes, null);
        if (volumes != null) { _audio.SetSessionVolumes(volumes); SaveVolumes(_volumesPath, null); }
    }

    private async Task FinishAsync()
    {
        lock (_gate) { if (_finishing || !_state.Active) return; _finishing = true; }
        var paused = 0;
        try { paused = await _media.PauseAllAsync(); }
        catch (Exception ex) { Log.Error("sleep-timer-pause", ex); }
        // The player needs a moment to stop; then the volume goes back for the next time.
        await Task.Delay(1500);
        RestoreVolumes();
        lock (_gate) { _state = State.Idle; _finishing = false; _timer?.Dispose(); _timer = null; }
        Changed?.Invoke();
        Finished?.Invoke(paused);
    }

    public void Dispose()
    {
        lock (_gate) { _timer?.Dispose(); _timer = null; }
        RestoreVolumes();
    }
}

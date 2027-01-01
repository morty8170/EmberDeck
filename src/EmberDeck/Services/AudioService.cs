using NAudio.CoreAudioApi;

namespace EmberDeck.Services;

/// <summary>
/// Windows audio for the dashboard: devices, the sessions of every active output with the program behind them and
/// whether a person hears it, and the commands that change volume, mute and the default device. Windows itself is behind
/// <see cref="IAudioWindows"/>, so all of this is tested without a real device.
/// </summary>
public sealed class AudioService : IDisposable
{
    /// <summary>At most this many sessions in one command.</summary>
    internal const int MaxSessions = 64;
    /// <summary>All system sounds together; no process has this key (System itself plays nothing).</summary>
    private const string SystemKey = "system";
    /// <summary>Windows' own audio engine: never a program of its own.</summary>
    private const string AudioEngine = "audiodg";

    private readonly Func<JsonNode> _read;
    private readonly IAudioWindows _windows;
    private readonly AudioPrograms _programs;
    private readonly AudioHeard _heard;
    private readonly AudioMutes _mutes = new();
    private readonly Lock _cacheGate = new(), _orderGate = new(), _renewing = new();
    private JsonNode? _cached;
    private IAudioWatch? _watcher;
    private Debounce? _debounce;
    private volatile bool _renew;
    private volatile Game _game = new(null, []);
    /// <summary>The programs with a session, as last read.</summary>
    private volatile IReadOnlyCollection<PlayerPrograms.Sounding> _sounding = [];
    private Task _last = Task.CompletedTask;
    private readonly TimeProvider _time;
    private readonly ITimer _again;
    /// <summary>Since when the watcher fails; null: it works.</summary>
    private long? _failing;
    /// <summary>Windows' audio service restarts within seconds (a driver, a headset program). So long what was known stays.</summary>
    internal static readonly TimeSpan Patience = TimeSpan.FromSeconds(8);

    private sealed record Game(string? Title, HashSet<int> Pids);

    public AudioService() : this(new CoreAudio(), AudioPrograms.ForWindows(), TimeProvider.System) { }
    internal AudioService(IAudioWindows windows, AudioPrograms programs, TimeProvider time)
    {
        _windows = windows; _programs = programs; _read = ReadWindows; _time = time; Freshness = new();
        var start = time.GetTimestamp();
        _heard = new AudioHeard(() => time.GetElapsedTime(start));
        Listening = new AudioListening(_heard, time, () => { Freshness.Changed(); _debounce?.Poke(); });
        _again = time.CreateTimer(_ => { _renew = true; _debounce?.Poke(); }, null, Timeout.InfiniteTimeSpan, Timeout.InfiniteTimeSpan);
    }
    /// <summary>For tests: another source of the audio state and another clock.</summary>
    internal AudioService(Func<JsonNode> read, Func<DateTimeOffset> clock) : this() { _read = read; Freshness = new(clock); }
    internal AudioFreshness Freshness { get; }
    /// <summary>The levels: which sessions sound (fed by the watcher).</summary>
    internal AudioListening Listening { get; }
    /// <summary>The address of a program's icon by its file (IconStore.Address); without it no icons are sent.</summary>
    public Func<string, string?>? Icon { get; set; }
    /// <summary>Raised on a thread-pool thread about 100 ms after Windows reported audio changes that no read covered
    /// yet (a volume key, another default device, an app that starts playing).</summary>
    public event Action? Changed;

    /// <summary>Starts listening to Windows for audio changes (on a thread-pool thread). Until that works, and whenever
    /// a part cannot be subscribed, <see cref="Current"/> reads every time as before.</summary>
    public void Watch() => Watch(new AudioWatcher(WindowsChanged, Listening, KeyOf));
    /// <summary>Windows reported a change; <paramref name="structural"/>: devices or sessions came or went.</summary>
    internal void WindowsChanged(bool structural) { if (structural) _renew = true; Freshness.Changed(); _debounce?.Poke(); }
    internal void Watch(IAudioWatch watcher)
    {
        if (_watcher != null) return;
        _debounce = new Debounce(TimeSpan.FromMilliseconds(100), TimeSpan.FromMilliseconds(500), Settle, _time);
        _watcher = watcher; Listening.Begin();
        _renew = true; _debounce.Poke();
    }
    private void Settle()
    {
        if (_watcher is not { } watcher) return;
        // A change that comes during a renewal begins the next burst on another thread.
        lock (_renewing)
            if (_renew)
            {
                _renew = false; watcher.Renew(); Freshness.Watching = watcher.Complete;
                if (watcher.Complete) _failing = null;
                else
                {
                    // Windows' audio service is not up yet or was just restarted: nothing would tell when it is back. By time,
                    // not by count: events of the restart itself renew as well.
                    var failing = _time.GetElapsedTime(_failing ??= _time.GetTimestamp());
                    if (failing >= Patience) Listening.Lost();
                    _again.Change(NextTry(failing), Timeout.InfiniteTimeSpan);
                }
                // Something may have changed while the subscriptions were renewed.
                Freshness.Changed();
            }
        if (Freshness.Unread) Changed?.Invoke();
    }
    /// <summary>After about 1, 2 and 5 seconds, then every 30.</summary>
    private static TimeSpan NextTry(TimeSpan failing) =>
        failing < TimeSpan.FromSeconds(1) ? TimeSpan.FromSeconds(1) : failing < TimeSpan.FromSeconds(3) ? TimeSpan.FromSeconds(2) : failing < Patience ? TimeSpan.FromSeconds(5) : AudioFreshness.SafetyNet;

    /// <summary>The audio state for the regular update: read again only when Windows reported a change, when nothing
    /// is watched, or at the latest every 30 s (safety net); otherwise the last state.</summary>
    public JsonNode Current()
    {
        lock (_cacheGate) if (_cached != null && !Freshness.Due) return _cached.DeepClone();
        return Read();
    }
    /// <summary>Reads the audio state now (after an action and for pushed changes).</summary>
    public JsonNode Read()
    {
        var started = Freshness.Now;
        var node = _read();
        Freshness.Read(started);
        lock (_cacheGate) _cached = node.DeepClone();
        return node;
    }

    /// <summary>The running game (GameService): its processes and the title EmberDeck knows. Another game is a change.</summary>
    public void SetGame(string? title, IReadOnlyCollection<int> pids)
    {
        var before = _game;
        if (before.Title == title && before.Pids.SetEquals(pids)) return;
        _game = new Game(title, [.. pids]);
        Freshness.Changed();
        // A part of the game may count for another program from now on: the watcher asks again.
        if (_debounce is { } debounce) { _renew = true; debounce.Poke(); }
        else Changed?.Invoke();
    }

    /// <summary>The mixer's key of the program a player of the media control sounds through (see <see cref="PlayerPrograms"/>), or null:
    /// it has no session now, or nobody can say which one is its.</summary>
    public string? MixerKeyOf(string? source) => PlayerPrograms.KeyOf(source, _sounding);

    /// <summary>A session's program as the mixer shows it.</summary>
    private sealed record Entry(AudioProgram Program, bool Game)
    {
        public AudioProgram Whole => Program.Owner ?? Program;
        public string Key => Whole.Name.Trim().ToLowerInvariant();
    }
    private Entry? EntryOf(int pid)
    {
        if (Own((uint)pid) || _programs.Of(pid) is not { } program || Deck(program) || program.Name.Equals(AudioEngine, StringComparison.OrdinalIgnoreCase)) return null;
        var game = _game.Pids;
        var ownerPlays = program.Owner is { } owner && game.Contains(owner.Pid);
        // The game is no part of the program that started it, whatever their names say.
        if (game.Contains(pid) && !ownerPlays) return new Entry(program with { Owner = null }, true);
        return new Entry(program, ownerPlays);
    }
    /// <summary>EmberDeck's own session. While the visualizer runs it listens to the output, and Windows counts that as a
    /// program that plays: it must neither stand in the mixer nor look like music to the sleep timer.</summary>
    internal static bool Own(uint processId) => processId == (uint)Environment.ProcessId;
    /// <summary>An EmberDeck, this one or another copy (the installed one beside a test version): it plays nothing itself, it
    /// only listens. What it does play, the alarm of a timer, comes from its embedded browser: that is only marked, so its
    /// volume stays within reach, but nothing takes it by itself.</summary>
    private static bool Deck(AudioProgram program) => Own((uint)program.Pid) || program.Name.Equals(DeckScope.ProcessName, StringComparison.OrdinalIgnoreCase);
    /// <summary>What belongs together: the program's process name in lower case, one key for all system sounds; null (nobody
    /// listens) for a process that has ended, for Windows' audio engine and for every EmberDeck's process.</summary>
    internal string? KeyOf(int pid, bool system) => system ? SystemKey : EntryOf(pid)?.Key;

    /// <summary>Devices of both directions and the app sessions of every active output. The device of the communications
    /// role (Discord, Teams) can differ from the default one; it is marked: a microphone so mute covers both, an output
    /// because the default one then moves everything but calls. Optional fields are only there when they say something;
    /// the process number and the file never leave the PC (RemoteProjection).</summary>
    private JsonNode ReadWindows()
    {
        var seen = _heard.Now;
        var picture = _windows.Read();
        CheckSilenced(picture, seen);
        var devices = new JsonArray(); var sessions = new JsonArray(); var sounding = new HashSet<PlayerPrograms.Sounding>();
        foreach (var device in picture.Devices)
            devices.Add((JsonNode)new JsonObject
            {
                ["id"] = device.Id, ["name"] = device.Name, ["flow"] = device.Flow.ToString(), ["volume"] = device.Volume, ["mute"] = device.Mute,
                ["active"] = device.Id == picture.Usual[device.Flow], ["communications"] = device.Id == picture.Calls[device.Flow],
            });
        foreach (var session in picture.Sessions)
        {
            var entry = session.System ? null : EntryOf(session.Pid);
            // Its program ended just now (only this entry is missing), or it is none of its own.
            if (entry == null && !session.System) continue;
            var node = new JsonObject
            {
                ["id"] = session.Id, ["deviceId"] = session.Output, ["name"] = entry?.Program.Name ?? "Systemklänge", ["pid"] = session.Pid,
                ["volume"] = session.Volume, ["mute"] = session.Mute, ["playing"] = session.Running,
            };
            var sound = _heard.State(entry?.Key ?? SystemKey);
            if (sound.Heard != null) node["heard"] = sound.Heard;
            if (sound.Lead == session.Id) node["lead"] = true;
            if (sound.Mic) node["mic"] = true;
            if (entry == null) node["system"] = true;
            else
            {
                node["title"] = entry.Game && _game.Title is { Length: > 0 } title ? title : entry.Whole.Title;
                if (entry.Whole.Path is { } path && Icon?.Invoke(path) is { } icon) node["icon"] = icon;
                if (entry.Program.Owner is { } owner) node["owner"] = owner.Name;
                if (entry.Whole.Windows || Deck(entry.Whole)) node["helper"] = true;
                if (entry.Game) node["game"] = true;
                foreach (var part in new[] { entry.Program, entry.Whole }) sounding.Add(new(entry.Key, part.Name, part.Path, part.AppId));
            }
            sessions.Add((JsonNode)node);
        }
        _sounding = sounding;
        var state = new JsonObject { ["devices"] = devices, ["sessions"] = sessions, ["outputSelection"] = "in-app" };
        if (Listening.Reads) state["levels"] = true;
        return state;
    }

    /// <summary>What the person silenced here stays on the card until somebody opens it, here or in Windows, or closes it.</summary>
    private void CheckSilenced(AudioPicture picture, TimeSpan seen)
    {
        foreach (var (program, processes) in _heard.SilencedBefore(seen))
        {
            var here = picture.Sessions.Where(s => KeyOf(s.Pid, s.System) == program).ToList();
            if (here.Count == 0) { if (!processes.Any(pid => KeyOf(pid, false) == program)) _heard.Ended(program); }
            else if (here.All(s => Open(s.Volume, s.Mute))) _heard.Opened(program);
            // A browser may play through another process from now on.
            else _heard.RunsIn(program, [.. processes.Where(pid => KeyOf(pid, false) == program).Union(here.Select(s => s.Pid))]);
        }
    }
    private static bool Open(float volume, bool mute) => !mute && volume >= AudioHeard.Zero;

    /// <summary>Changes run one after another in the order they came (every step of a drag is one), off the caller's thread;
    /// one that fails does not stop the next.</summary>
    internal Task<T> RunAsync<T>(Func<T> work)
    {
        lock (_orderGate)
        {
            var next = _last.ContinueWith(_ => work(), CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
            _last = next;
            return next;
        }
    }

    /// <summary>Errors of a session whose program ended or whose stream went away while it was read.</summary>
    internal static bool SessionGone(Exception ex) => ex is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception or System.Runtime.InteropServices.COMException;

    /// <summary>
    /// Makes an active endpoint the Windows default: for everything, but an output while calls go to another one only for
    /// everything else, so a split between game and calls survives. The Windows interface for this is undocumented
    /// (CoreAudio.SetDefault), so the result is read back: a call that did nothing is reported, not hidden.
    /// </summary>
    public void SetDefault(string deviceId)
    {
        if (_windows.FlowOf(deviceId) is not { } flow) throw new InvalidOperationException("Audiogerät ist nicht aktiv oder nicht vorhanden.");
        var split = flow == DataFlow.Render && _windows.Default(flow, Role.Communications) is { } calls && calls != _windows.Default(flow, Role.Multimedia);
        Role[] roles = split ? [Role.Console, Role.Multimedia] : AllRoles;
        foreach (var role in roles) _windows.SetDefault(deviceId, role);
        VerifyDefault(deviceId, role => _windows.Default(flow, role), roles: roles);
    }
    private static readonly Role[] AllRoles = [Role.Console, Role.Multimedia, Role.Communications];

    /// <summary>Checks that Windows reports <paramref name="deviceId"/> as the default for every role that was set, a few times
    /// shortly one after another; otherwise logs which roles stayed different and throws.</summary>
    internal static void VerifyDefault(string deviceId, Func<Role, string?> current, int attempts = 5, Action? wait = null, IReadOnlyList<Role>? roles = null)
    {
        for (var attempt = 1; ; attempt++)
        {
            var missing = (roles ?? AllRoles).Where(role => current(role) != deviceId).ToList();
            if (missing.Count == 0) return;
            if (attempt >= attempts)
            {
                Log.Error("audio-default", new InvalidOperationException("Default endpoint not applied"), "roles: " + string.Join(",", missing));
                throw new InvalidOperationException("Windows hat das Audiogerät nicht übernommen.");
            }
            (wait ?? (() => Thread.Sleep(50)))();
        }
    }

    public void Dispose()
    {
        _debounce?.Dispose(); _again.Dispose();
        Listening.Dispose();
        if (_watcher is not { } watcher) return;
        _watcher = null;
        // Release the subscriptions on a thread-pool thread (where they were made); do not hold up closing for long.
        try { Task.Run(watcher.Dispose).Wait(TimeSpan.FromSeconds(2)); }
        catch (AggregateException ex) { Log.Error("audio-watch", ex); }
    }

    /// <summary>The app sessions the sleep timer fades out: what plays on the default output (no system sounds, no EmberDeck: an
    /// alarm has to be heard while the music gets quieter), and on other outputs only what a person hears, so music there fades too, but no call and none of the tools that pass
    /// everything on to the real headset (its sound would be lowered twice).</summary>
    internal IReadOnlyList<SleepVolume> PlayingSessions()
    {
        try
        {
            var picture = _windows.Read();
            return [.. picture.Sessions.Where(s => s.Running && !s.System && !OfDeck(s.Pid) && (s.Output == picture.Usual[DataFlow.Render] || Fades(s))).Select(s => new SleepVolume(s.Output, s.Id, s.Volume))];
        }
        catch (System.Runtime.InteropServices.COMException ex) { Log.Error("audio-sessions", ex); return []; }
    }
    /// <summary>An EmberDeck or its embedded browser.</summary>
    private bool OfDeck(int pid) => Own((uint)pid) || (_programs.Of(pid) is { } program && Deck(program.Owner ?? program));
    private bool Fades(AudioSessionView session) =>
        EntryOf(session.Pid) is { } entry && !entry.Whole.Windows && !AudioPrograms.BackgroundTool(entry.Whole.Name) && _heard.State(entry.Key) is { Heard: not null, Mic: false };

    /// <summary>Sets session volumes on their outputs; sessions that ended meanwhile are skipped.</summary>
    internal void SetSessionVolumes(IReadOnlyList<SleepVolume> volumes)
    {
        try
        {
            var usual = volumes.Any(v => v.Output == null) ? _windows.Default(DataFlow.Render, Role.Multimedia) : null;
            var wanted = volumes.Where(v => (v.Output ?? usual) != null).ToLookup(v => (Output: (v.Output ?? usual)!, v.Id), v => v.Volume);
            _windows.Change([.. wanted.Select(w => w.Key.Output).Distinct()],
                sessions => sessions.Where(s => wanted.Contains((s.Output, s.Id))).Select(s => new AudioChange(s.Output, s.Id, wanted[(s.Output, s.Id)].Last(), null)));
        }
        catch (System.Runtime.InteropServices.COMException ex) { Log.Error("audio-sessions", ex); }
    }

    /// <summary>Applies a saved audio profile (see <see cref="AudioProfile"/>) and reports skipped and refused steps.</summary>
    public object ApplyProfile(JsonNode profile)
    {
        var result = ApplyProfileResult(profile);
        return new { applied = result.Applied, missing = result.Missing, idle = result.Idle, failed = result.Failed };
    }
    /// <summary>The same with the result as it is, for the chain step "Audioprofil" of a shortcut (LauncherService).</summary>
    internal AudioProfile.Result ApplyProfileResult(JsonNode profile) => AudioProfile.Apply(profile, Read, SetDefault, Set);

    /// <summary>Volume and mute of a device (<c>deviceId</c>), of one session (also <c>sessionId</c>) or of all sessions of a
    /// program at once (<c>sessions: [{ deviceId, sessionId, volume? }], mute?</c>). Reads nothing afterwards.</summary>
    public void Set(JsonNode args)
    {
        bool? mute = args["mute"] is null ? null : Arg.Bool(args, "mute");
        if (args["sessions"] is { } several) { SetSessions(Wanted(several), mute); return; }
        var device = Arg.Str(args, "deviceId");
        var volume = Level(args);
        if (Arg.OptStr(args, "sessionId") is not { } session) _windows.SetDevice(device, volume, mute);
        else if (SetSessions([new Request(device, session, volume)], mute) == 0) throw new InvalidOperationException("Audiositzung ist nicht mehr aktiv.");
    }

    private readonly record struct Request(string Output, string Session, float? Volume);
    private static List<Request> Wanted(JsonNode several)
    {
        if (several is not JsonArray { Count: > 0 and <= MaxSessions } list) throw Arg.Invalid("sessions");
        return [.. list.Select(one => one is JsonObject ? new Request(Arg.Str(one, "deviceId"), Arg.Str(one, "sessionId"), Level(one)) : throw Arg.Invalid("sessions"))];
    }
    private static float? Level(JsonNode args) => Arg.OptNumber(args, "volume") is not { } volume ? null
        : volume is >= 0 and <= 1 ? (float)volume : throw new ArgumentOutOfRangeException(nameof(args), "Lautstärke muss zwischen 0 und 1 liegen.");

    /// <summary>One walk over each output; sessions that ended are left out. How many were there.</summary>
    private int SetSessions(List<Request> requests, bool? mute)
    {
        var wanted = requests.ToLookup(r => (r.Output, r.Session), r => r.Volume);
        var reached = 0;
        var silenced = new List<(string Program, int[] Processes)>(); var open = new List<string>();
        _windows.Change([.. requests.Select(r => r.Output).Distinct()], sessions =>
        {
            var changes = new List<AudioChange>();
            foreach (var program in sessions.Where(s => wanted.Contains((s.Output, s.Id))).GroupBy(s => KeyOf(s.Pid, s.System) ?? s.Id))
            {
                List<AudioSessionView> here = [.. program];
                reached += here.Count;
                if (mute == true) _mutes.Mute(program.Key, here);
                var opened = mute == false ? _mutes.Unmute(program.Key, here, UsualOutputs) : [];
                bool silences = mute == true, anyOpen = false;
                foreach (var session in here)
                {
                    var volume = wanted[(session.Output, session.Id)].Last();
                    bool? silent = mute == true || opened.Contains(session.Id) ? mute : null;
                    silences |= volume < AudioHeard.Zero;
                    anyOpen |= Open(volume ?? session.Volume, silent ?? session.Mute);
                    changes.Add(new AudioChange(session.Output, session.Id, volume, silent == session.Mute ? null : silent));
                }
                if (anyOpen) open.Add(program.Key);
                else if (silences) silenced.Add((program.Key, [.. here.Select(s => s.Pid).Distinct()]));
            }
            return changes;
        });
        // Only now, so that no reading from before the change takes it back.
        foreach (var (program, processes) in silenced) _heard.Silenced(program, processes);
        foreach (var program in open) _heard.Opened(program);
        return reached;
    }
    private IReadOnlyList<string> UsualOutputs() =>
        [.. new[] { Role.Multimedia, Role.Communications }.Select(role => _windows.Default(DataFlow.Render, role)).OfType<string>().Distinct()];
}

/// <summary>The volume of a session before the sleep timer's fade. <paramref name="Output"/> is null in files of versions before
/// 0.36, which knew the default output only.</summary>
public sealed record SleepVolume(string? Output, string Id, float Volume);

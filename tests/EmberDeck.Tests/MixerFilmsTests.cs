using System.Text.Json.Nodes;
using EmberDeck.Services;
using NAudio.CoreAudioApi;

namespace EmberDeck.Tests;

/// <summary>
/// The mixer's hard moments, played by the real host code with invented devices, programs and sounds. Everything it tells the
/// interface on the way is a film in mixer-films.json, and the interface's real cards play the same films
/// (mixerFilms.test.tsx): so both sides are tried together without a real device. After a wanted change of the host,
/// EMBERDECK_WRITE_FILMS=1 writes the file anew; then look at what the cards make of it.
/// </summary>
public sealed class MixerFilmsTests
{
    private const string File = "src/ui/src/test/mixer-films.json";

    [Fact]
    public void The_host_plays_every_film_as_the_shared_file_has_it()
    {
        var played = "[\n" + string.Join(",\n", Films.Select(film =>
        {
            using var stage = new MixerStage();
            film.Play(stage);
            return "{\"name\":" + JsonValue.Create(film.Name).ToJsonString() + ",\"film\":[\n" + string.Join(",\n", stage.Film.Select(entry => entry.ToJsonString())) + "\n]}";
        })) + "\n]\n";
        if (Environment.GetEnvironmentVariable("EMBERDECK_WRITE_FILMS") == "1") System.IO.File.WriteAllText(Path.Combine(Repository.Root, File), played);
        Assert.Equal(Repository.Read(File).Replace("\r\n", "\n"), played);
    }

    private const int Chat = 10, Music = 11, Drift = 12, Harvest = 13, Browser = 14, Harbor = 15, HarborWeb = 16, Messenger = 17, Relay = 18, Center = 19, CenterWeb = 20, Backup = 21, Old = 22, HarborGame = 23;

    private static readonly (string Name, Action<MixerStage> Play)[] Films =
    [
        ("headset", stage =>
        {
            var pc = new HeadsetPc(stage);
            stage.Pass(12); stage.Mark("quiet");
            pc.Songs.Start(); stage.Pass(6); stage.Mark("music");
            pc.Voice.Start(sounds: false); var talk = stage.Talk(Chat, "mic"); stage.Pass(11); stage.Mark("call");
            var game = stage.Play(Drift, "g", volume: 0.65f); stage.Pass(3); stage.Game("Skyline Drift", Drift); stage.Pass(3); stage.Mark("game");
            // The next song opens a stream of its own, and the friends speak.
            pc.Songs.End(); stage.Pass(0.5); pc.Songs = stage.Play(Music, "m", volume: 0.5f); pc.Voice.Sounds = true; stage.Pass(5); stage.Mark("next song");
            // It is loading: no sound for a minute.
            game.Sounds = false; stage.Pass(60); stage.Mark("loading");
            talk.End(); pc.Voice.Stop(); stage.Pass(60); stage.Mark("call over"); stage.Pass(245); stage.Mark("call long over");
            game.End(); stage.Game(null); stage.Pass(4); stage.Mark("game over");
            pc.Songs.Stop(); stage.Pass(301); stage.Mark("quiet again");
        }),
        ("headset, streaming mode", stage =>
        {
            var pc = new HeadsetPc(stage);
            pc.Songs.Start(); pc.Voice.Start(sounds: false); stage.Talk(Chat, "mic"); stage.Play(Drift, "g", volume: 0.65f); stage.Game("Skyline Drift", Drift);
            stage.Pass(12); stage.Mark("before");
            // It builds its outputs anew: for two seconds only the real headset is there, and every program goes to it.
            foreach (var output in new[] { "g", "c", "m", "a", "x", "mic" }) stage.Unplug(output);
            stage.Output("realmic", "Mikrofon (Demo Headset)", capture: true, volume: 0.9f); stage.Usual("realmic"); stage.Usual("h");
            stage.Pass(0.25); stage.Mark("outputs gone");
            var moved = new[] { stage.Play(Drift, "h"), stage.Play(Music, "h"), stage.Play(Chat, "h", sounds: false) }; stage.Talk(Chat, "realmic");
            stage.Pass(2); stage.Mark("on the real headset");
            HeadsetPc.Outputs(stage); stage.Output("s", "Demo Sonar - Stream (Demo Virtual Audio Device)"); stage.Unplug("realmic");
            foreach (var one in moved) one.End();
            stage.Play(Relay, "s"); stage.Pass(0.25); stage.Mark("outputs back");
            stage.Play(Drift, "g", volume: 0.65f); stage.Play(Music, "m", volume: 0.5f); stage.Play(Chat, "c", sounds: false, volume: 0.8f); stage.Talk(Chat, "mic");
            stage.Pass(12); stage.Mark("streaming");
        }),
        ("a call in the browser", stage =>
        {
            Plain(stage);
            var songs = stage.Play(Music, "out"); stage.Pass(6); stage.Mark("music");
            var tab = stage.Play(Browser, "out", sounds: false); var talk = stage.Talk(Browser, "mic"); stage.Pass(9); stage.Mark("just joined");
            stage.Pass(2); stage.Mark("call");
            // Nobody but this person speaks for ten minutes; the music is paused.
            songs.Stop(); stage.Pass(600); stage.Mark("ten minutes later");
            talk.End(); tab.End(); stage.Pass(1); stage.Mark("call over");
            // Another tab without sound within the five minutes: the browser is still there, and goes when they are over.
            stage.Play(Browser, "out", sounds: false); stage.Pass(120); stage.Mark("another tab"); stage.Pass(200); stage.Mark("long over");
        }),
        ("a ping during music", stage =>
        {
            Plain(stage);
            stage.Play(Music, "out"); stage.Open(Messenger, "out"); stage.Pass(6); stage.Mark("music");
            for (var i = 0; i < 3; i++)
            {
                var ping = stage.Play(Messenger, "out"); stage.Pass(1.5); stage.Mark("ping");
                ping.Stop(); stage.Pass(3); ping.End(); stage.Pass(40);
            }
            stage.Mark("later");
        }),
        ("two games", stage =>
        {
            Plain(stage);
            stage.Play(Drift, "out", sounds: false); stage.Game("Skyline Drift", Drift); stage.Pass(1); stage.Mark("first game, silent");
            stage.Play(Harvest, "out"); stage.Pass(6); stage.Mark("second game");
            stage.Play(Chat, "out", sounds: false); stage.Talk(Chat, "mic"); stage.Pass(11); stage.Mark("call");
            stage.Quit(Drift); stage.Game("Harvest Kingdom", Harvest); stage.Pass(4); stage.Mark("first game closed");
        }),
        ("a launcher with a silent stream", stage =>
        {
            Plain(stage);
            stage.Open(Harbor, "out"); stage.Play(HarborWeb, "out", sounds: false); stage.Pass(120); stage.Mark("launcher");
            // Its game bears its name and sounds before EmberDeck knows it is a game.
            stage.Play(HarborGame, "out"); stage.Pass(6); stage.Mark("game not known yet");
            stage.Game("Harbor Tales", HarborGame); stage.Pass(1); stage.Mark("game known"); stage.Pass(60); stage.Mark("a minute later");
        }),
        ("restarted while muted", stage =>
        {
            Plain(stage);
            stage.Play(Music, "out"); var video = stage.Play(Browser, "out", volume: 0.4f); stage.Pass(6); stage.Mark("both play");
            stage.Send("mute", Browser, mute: true); stage.Pass(600); stage.Mark("muted for ten minutes");
            // Windows remembers the mute of a program: its next stream begins with it.
            video.End(); stage.Quit(Browser); stage.Pass(11); stage.Mark("closed"); stage.Pass(20);
            stage.Program(Browser); stage.Play(Browser, "out", volume: 0.4f, mute: true); stage.Pass(6); stage.Mark("opened again");
            // From the list of programs: pinned, then unmuted on the card.
            stage.Send("unmute", Browser, mute: false); stage.Pass(6); stage.Mark("unmuted");
        }),
        ("muted, then the next video", stage =>
        {
            Plain(stage);
            stage.Play(Music, "out"); var video = stage.Play(Browser, "out", volume: 0.4f); stage.Pass(6); stage.Mark("both play");
            stage.Send("mute", Browser, mute: true); stage.Pass(600); stage.Mark("muted for ten minutes");
            // The browser closes its stream and opens another one, which Windows mutes as well.
            video.Stop(); stage.Pass(3); video.End(); stage.Pass(8); stage.Mark("between two videos");
            video = stage.Play(Browser, "out", volume: 0.4f, mute: true); stage.Pass(600); stage.Mark("the next video");
            video.Stop(); stage.Pass(600); stage.Mark("paused for ten minutes");
            stage.Send("unmute", Browser, mute: false); stage.Pass(60); stage.Mark("unmuted, still paused"); stage.Pass(250); stage.Mark("five minutes later");
        }),
        ("kept from before the update", stage =>
        {
            Plain(stage);
            stage.Open(Old, "out"); stage.Open(Backup, "out", volume: 0.3f); stage.Pass(1); stage.Mark("quiet");
            stage.Play(Music, "out"); stage.Pass(6); stage.Mark("music");
            stage.Quit(Backup); stage.Pass(4); stage.Mark("closed"); stage.Pass(20);
            stage.Program(Backup); stage.Open(Backup, "out", volume: 0.3f); stage.Pass(1); stage.Mark("open again");
        }),
        ("Bluetooth in the middle", stage =>
        {
            Plain(stage);
            var songs = stage.Play(Music, "out", volume: 0.4f); var voice = stage.Play(Chat, "out", sounds: false, volume: 0.6f); var talk = stage.Talk(Chat, "mic"); stage.Open(Harbor, "out");
            stage.Pass(12); stage.Mark("before");
            stage.Output("bt", "Kopfhörer (Demo Buds)", volume: 0.8f); stage.Output("btmic", "Headset (Demo Buds)", capture: true, volume: 1); stage.Usual("bt"); stage.Usual("btmic");
            songs.Stop(); voice.Stop(); talk.End(); stage.Pass(0.25); stage.Mark("connected");
            // Every program begins there with the volume Windows has for it on that output.
            var there = new[] { stage.Play(Music, "bt"), stage.Play(Chat, "bt", sounds: false) }; stage.Talk(Chat, "btmic"); stage.Pass(0.5); stage.Mark("sound moved");
            songs.End(); voice.End(); stage.Pass(12); stage.Mark("later");
            stage.Unplug("bt"); stage.Unplug("btmic"); stage.Usual("out"); stage.Usual("mic"); stage.Pass(0.25); stage.Mark("battery empty");
            stage.Play(Music, "out", volume: 0.4f); stage.Play(Chat, "out", sounds: false, volume: 0.6f); stage.Talk(Chat, "mic"); stage.Pass(12); stage.Mark("back");
        }),
        ("one renewal fails", stage =>
        {
            Restarting(stage);
            // Windows' audio service was restarted by a driver: the first try comes too early.
            stage.Fail(1); stage.Restart(); stage.Pass(1); stage.Mark("not back yet"); stage.Pass(5); stage.Mark("back"); stage.Pass(60); stage.Mark("a minute later");
        }),
        ("renewals fail for a while", stage =>
        {
            Restarting(stage);
            stage.Fail(5); stage.Restart(); stage.Pass(7); stage.Mark("still trying");
            // Now nobody knows any more: what runs counts, as without levels.
            stage.Pass(8); stage.Mark("given up"); stage.Pass(60); stage.Mark("back"); stage.Pass(300); stage.Mark("later");
        }),
        ("another output", stage =>
        {
            Plain(stage); stage.Output("tv", "Demo Fernseher (Demo Grafik)", volume: 0.2f);
            var songs = stage.Play(Music, "out", volume: 0.4f); stage.Play(Browser, "tv", volume: 0.7f); stage.Pass(6); stage.Mark("before");
            stage.Choose("tv"); stage.Pass(0.25); stage.Mark("chosen");
            songs.Stop(); stage.Play(Music, "tv"); stage.Pass(0.25); stage.Mark("sound moved"); songs.End(); stage.Pass(6); stage.Mark("later");
        }),
    ];

    /// <summary>An ordinary PC: one output, one microphone, the system sounds.</summary>
    private static void Plain(MixerStage stage)
    {
        stage.Output("out", "Lautsprecher (Demo Audio)", volume: 0.3f); stage.Output("mic", "Mikrofon (Demo Headset)", capture: true, volume: 0.8f);
        stage.Usual("out"); stage.Usual("mic"); stage.SystemSounds("out");
    }

    /// <summary>Music plays, a video was just heard, one program is muted, and a launcher keeps a silent stream open.</summary>
    private static void Restarting(MixerStage stage)
    {
        Plain(stage);
        stage.Play(HarborWeb, "out", sounds: false); stage.Play(Music, "out"); var video = stage.Play(Browser, "out"); stage.Play(Messenger, "out"); stage.Pass(6);
        video.Stop(); stage.Send("mute", Messenger, mute: true); stage.Pass(40); stage.Mark("before");
    }

    /// <summary>A PC with a headset program: five outputs of its own beside the real one, calls on "Chat", and everything goes
    /// through the program to the headset. Windows still lists where programs have been before.</summary>
    private sealed class HeadsetPc
    {
        public MixerStage.Stream Songs, Voice;
        public HeadsetPc(MixerStage stage)
        {
            stage.Output("h", "Kopfhörer (Demo Headset)", volume: 0.5f);
            Outputs(stage);
            foreach (var output in new[] { "g", "m", "h" }) stage.Open(Harbor, output);
            stage.Play(HarborWeb, "g", sounds: false);
            foreach (var output in new[] { "g", "x", "h" }) stage.Open(Chat, output, volume: 0.8f);
            Voice = stage.Open(Chat, "c", volume: 0.8f);
            foreach (var output in new[] { "g", "m" }) stage.Open(Browser, output, volume: 0.6f);
            stage.Open(Music, "g", volume: 0.5f); Songs = stage.Open(Music, "m", volume: 0.5f);
            stage.Play(Relay, "h"); stage.Talk(Relay, "mic"); stage.Open(CenterWeb, "g");
        }
        public static void Outputs(MixerStage stage)
        {
            foreach (var (id, name, volume) in new[] { ("g", "Gaming", 0.7f), ("c", "Chat", 0.55f), ("m", "Media", 0.4f), ("a", "Aux", 1f), ("x", "Microphone", 1f) })
            { stage.Output(id, $"Demo Sonar - {name} (Demo Virtual Audio Device)", volume: volume); stage.SystemSounds(id); }
            stage.Output("mic", "Demo Sonar - Microphone (Demo Virtual Audio Device)", capture: true, volume: 0.8f);
            stage.Usual("g", calls: "c"); stage.Usual("mic");
        }
    }

    internal static (string Process, string Title, int Parent) ProgramOf(int pid) => pid switch
    {
        Chat => ("chat", "Blue Chat", 0), Music => ("music", "Loud Music", 0), Drift => ("drift", "Drift Engine", 0), Harvest => ("harvest", "Harvest Kingdom", 0), Browser => ("browser", "Quick Browser", 0),
        Harbor => ("harbor", "Harbor", 0), HarborWeb => ("harborweb", "Harbor Client WebHelper", Harbor), HarborGame => ("harborgame", "Harbor Tales", Harbor), Messenger => ("messenger", "Paper Messenger", 0),
        Relay => ("DemoSonar", "Demo Sonar", 0), Center => ("DemoHeadset", "Demo Headset Center", 0), CenterWeb => ("msedgewebview2", "Web View", Center),
        // A name of the list before 0.36 (audioProfiles.ts, usualApps): a pin on it goes with the update.
        Backup => ("Backup", "Night Backup", 0), Old => ("steam", "Steam", 0),
        _ => throw new ArgumentOutOfRangeException(nameof(pid)),
    };
    internal static IEnumerable<int> Programs => Enumerable.Range(Chat, HarborGame - Chat + 1);
}

/// <summary>An invented PC for one film: outputs, programs and sounds, told by the real <see cref="AudioService"/>, which renews
/// its subscriptions as it does with Windows. Time passes in quarters of a second, as the levels are read; every state that
/// differs from the last one is an entry of the film.</summary>
internal sealed class MixerStage : IDisposable, IAudioWatch
{
    /// <summary>A program's session on an output, or on a microphone.</summary>
    public sealed class Stream(MixerStage stage, string id, int pid, string output, bool microphone)
    {
        public string Id => id;
        public int Pid => pid;
        public string Output => output;
        public bool Microphone => microphone;
        public bool Running, Sounds;
        public void Start(bool sounds = true) { Sounds = sounds; Run(true); }
        public void Stop() => Run(false);
        private void Run(bool running) { Running = running; if (!microphone) stage._windows.Run(id, running); stage._audio.Listening.RunningChanged(); }
        public void End() { Running = false; stage._streams.Remove(this); if (!microphone) stage._windows.End(id); stage._audio.Listening.RunningChanged(); stage.Tell(); }
    }
    private sealed class Listened(Stream stream, string program, FakeAudio windows) : IListenSession
    {
        public string Id => stream.Id;
        public string Program => program;
        public string Output => stream.Output;
        public bool Microphone => stream.Microphone;
        public bool Running => stream.Running;
        public bool? Audible() => stream.Running && AudioHeard.Audible(stream.Sounds ? 0.3f : 0, windows.Of(Id).Volume, windows.Of(Id).Mute);
    }

    private readonly FakeAudio _windows = new();
    private readonly FakeProcesses _processes = new();
    private readonly ManualTime _time = new();
    private readonly AudioService _audio;
    private readonly List<Stream> _streams = [];
    private readonly Dictionary<string, string> _told = [];
    private string? _devices;
    private bool _levels = true;
    private double _at;
    private int _ids, _failures;
    public readonly List<JsonObject> Film = [];

    public MixerStage()
    {
        foreach (var pid in MixerFilmsTests.Programs) Program(pid);
        _audio = new AudioService(_windows, _processes.Programs(), _time);
        _audio.Watch(this);
    }
    private bool _over;
    public void Dispose() { if (_over) return; _over = true; _audio.Dispose(); }

    public void Program(int pid) { var (process, title, parent) = MixerFilmsTests.ProgramOf(pid); _processes.Add(pid, process, product: title, parent: parent); }
    public void Output(string id, string name, bool capture = false, float volume = 0.5f) { _windows.Device(id, capture, name: name, volume: volume); Tell(); }
    /// <summary>Windows' default device for everything, or (<paramref name="calls"/>) for everything but calls.</summary>
    public void Usual(string id, string? calls = null) { _windows.SetDefault(id, Role.Console); _windows.SetDefault(id, Role.Multimedia); _windows.SetDefault(calls ?? id, Role.Communications); }
    /// <summary>The person taps this output in the large mixer.</summary>
    public void Choose(string id) { _audio.SetDefault(id); Tell(); }
    public void Unplug(string id) { foreach (var stream in _streams.Where(s => s.Output == id).ToList()) { stream.Running = false; _streams.Remove(stream); } _windows.Unplug(id); _audio.Listening.RunningChanged(); Tell(); }
    public void SystemSounds(string output) { var id = $"s{++_ids}"; _windows.Session(id, output, 0, system: true); }
    public Stream Open(int pid, string output, float volume = 1, bool mute = false)
    {
        var stream = new Stream(this, $"s{++_ids}", pid, output, false);
        _windows.Session(stream.Id, output, pid, volume: volume, mute: mute);
        _streams.Add(stream); Tell();
        return stream;
    }
    public Stream Play(int pid, string output, bool sounds = true, float volume = 1, bool mute = false) { var stream = Open(pid, output, volume, mute); stream.Start(sounds); return stream; }
    public Stream Talk(int pid, string microphone) { var stream = new Stream(this, $"t{++_ids}", pid, microphone, true) { Running = true }; _streams.Add(stream); Tell(); return stream; }
    public void Quit(int pid) { foreach (var stream in _streams.Where(s => s.Pid == pid).ToList()) stream.End(); _processes.Remove(pid); }
    public void Game(string? title, params int[] pids) => _audio.SetGame(title, pids);
    /// <summary>The next renewals of the subscriptions fail.</summary>
    public void Fail(int renewals) => _failures = renewals;
    /// <summary>Windows' audio service is gone and comes back: its sessions stay.</summary>
    public void Restart() => Tell();

    /// <summary>Windows says that a session or a device came or went.</summary>
    private void Tell() => _audio.WindowsChanged(structural: true);
    public bool Complete { get; private set; }
    /// <summary>What the watcher does then (AudioWatcher.Renew).</summary>
    void IAudioWatch.Renew()
    {
        _audio.Listening.Release();
        Complete = _failures == 0;
        if (!Complete) _failures--;
        if (Complete) _audio.Listening.Keep([.. _streams.Select(s => (Stream: s, Key: _audio.KeyOf(s.Pid, false))).Where(s => s.Key != null).Select(s => new Listened(s.Stream, s.Key!, _windows))]);
    }
    public void Pass(double seconds) { for (var i = 0; i < seconds * 4; i++) { _time.Advance(TimeSpan.FromMilliseconds(250)); _at += 0.25; Shoot(); } }
    /// <summary>A moment the interface's test looks at.</summary>
    public void Mark(string name) => Film.Add(new JsonObject { ["at"] = _at, ["mark"] = name });
    /// <summary>What the interface sends when the person mutes or unmutes this program (its test compares the command).</summary>
    public void Send(string what, int pid, bool mute)
    {
        var command = new JsonObject { ["sessions"] = new JsonArray([.. _streams.Where(s => s.Pid == pid && !s.Microphone).Select(s => (JsonNode)new JsonObject { ["deviceId"] = s.Output, ["sessionId"] = s.Id })]), ["mute"] = mute };
        Film.Add(new JsonObject { ["at"] = _at, ["tap"] = what, ["sends"] = command.DeepClone() });
        _audio.Set(command);
        Shoot();
    }

    /// <summary>Only what is new: whether levels are read, the devices when one changed, each session that came or changed, the ids of the ended ones.</summary>
    private void Shoot()
    {
        var state = _audio.Read();
        var entry = new JsonObject { ["at"] = _at };
        if (state["devices"]!.ToJsonString() is var devices && devices != _devices) { entry["devices"] = JsonNode.Parse(devices); _devices = devices; }
        var sessions = state["sessions"]!.AsArray().ToDictionary(s => s!["id"]!.GetValue<string>(), s => s!.ToJsonString());
        if (sessions.Where(s => _told.GetValueOrDefault(s.Key) != s.Value).Select(s => JsonNode.Parse(s.Value)).ToArray() is { Length: > 0 } changed) entry["sessions"] = new JsonArray(changed);
        if (_told.Keys.Except(sessions.Keys).Select(id => (JsonNode)id).ToArray() is { Length: > 0 } gone) entry["gone"] = new JsonArray(gone);
        if ((state["levels"]?.GetValue<bool>() ?? false) is var levels && levels != _levels) entry["levels"] = _levels = levels;
        _told.Clear();
        foreach (var (id, text) in sessions) _told[id] = text;
        if (entry.Count > 1) Film.Add(entry);
    }
}

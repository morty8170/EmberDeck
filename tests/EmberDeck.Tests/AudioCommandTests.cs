using System.Text.Json.Nodes;
using EmberDeck.Services;
using NAudio.CoreAudioApi;

namespace EmberDeck.Tests;

/// <summary>What the host sends about audio and what one command changes, against invented devices, sessions and
/// processes. Nothing here reads, sets or mutes a real device.</summary>
public sealed class AudioCommandTests : IDisposable
{
    private readonly FakeAudio _windows = new();
    private readonly FakeProcesses _processes = new();
    private readonly ManualTime _time = new();
    private readonly AudioService _audio;

    public AudioCommandTests()
    {
        _windows.Device("game", active: true); _windows.Device("calls", talk: true); _windows.Device("stream");
        _windows.Device("mic", capture: true, active: true, talk: true);
        _processes.Add(10, "chat", product: "Blue Chat");
        _processes.Add(11, "music", product: "Loud Music");
        _processes.Add(12, "drift", product: "drift engine");
        _audio = new AudioService(_windows, _processes.Programs(), _time) { Icon = path => "https://icons.emberdeck.local/" + Path.GetFileNameWithoutExtension(path) };
    }
    public void Dispose() => _audio.Dispose();

    private static JsonNode J(string json) => JsonNode.Parse(json)!;
    private JsonObject Session(string id) => _audio.Read()["sessions"]!.AsArray().Select(s => s!.AsObject()).Single(s => s["id"]!.GetValue<string>() == id);
    private JsonObject Device(string id) => _audio.Read()["devices"]!.AsArray().Select(s => s!.AsObject()).Single(s => s["id"]!.GetValue<string>() == id);

    /// <summary>0.36.0: AudioProfile hands on a float, and every profile with a saved volume stopped with "Ungültige Anfrage: volume".</summary>
    [Fact]
    public void A_saved_profile_sets_the_volume_of_a_device_and_of_a_program()
    {
        _windows.Session("s1", "game", 10);
        var result = _audio.ApplyProfileResult(J("""
            {"id":"p","name":"Evening","devices":[{"id":"game","name":"game (Example)","flow":"Render","volume":0.4,"mute":false}],"apps":[{"name":"chat","volume":0.3}]}
            """));
        Assert.Equal((2, 0), (result.Applied, result.Failed.Count));
        Assert.Equal(["game|0.4|False"], _windows.DeviceSets);
        Assert.Equal(0.3f, Session("s1")["volume"]!.GetValue<float>());
    }

    /* ---------------- state ---------------- */

    [Fact]
    public void A_quiet_session_carries_its_program_and_nothing_else()
    {
        _windows.Session("s1", "game", 10, volume: 0.5f);
        Assert.Equal("""{"id":"s1","deviceId":"game","name":"chat","pid":10,"volume":0.5,"mute":false,"playing":false,"title":"Blue Chat","icon":"https://icons.emberdeck.local/chat"}""",
            Session("s1").ToJsonString());
        Assert.Null(_audio.Read()["levels"]);
    }

    [Fact]
    public void Parts_system_sounds_and_the_audio_engine()
    {
        _processes.Add(20, "msedgewebview2", parent: 10);
        _processes.Add(21, "audiodg", @"C:\Windows\System32\audiodg.exe");
        _processes.Add(22, "explorer", @"C:\Windows\explorer.exe", description: "Windows Explorer");
        _windows.Session("part", "calls", 20); _windows.Session("engine", "game", 21); _windows.Session("windows", "game", 22);
        _windows.Session("system", "game", 0, system: true);
        _windows.Session("gone", "game", 777);
        var ids = _audio.Read()["sessions"]!.AsArray().Select(s => s!["id"]!.GetValue<string>());
        Assert.Equal(["part", "windows", "system"], ids);
        var part = Session("part");
        Assert.Equal(("msedgewebview2", "chat", "Blue Chat", "https://icons.emberdeck.local/chat"), (Text(part, "name"), Text(part, "owner"), Text(part, "title"), Text(part, "icon")));
        Assert.Null(part["helper"]);
        Assert.True(Session("windows")["helper"]!.GetValue<bool>());
        var system = Session("system");
        Assert.True(system["system"]!.GetValue<bool>());
        Assert.Equal("Systemklänge", Text(system, "name"));
        Assert.Null(system["title"]); Assert.Null(system["icon"]);
    }
    private static string? Text(JsonObject o, string key) => o[key]?.GetValue<string>();

    [Fact]
    public void A_part_of_a_windows_program_is_a_helper()
    {
        _processes.Add(22, "SearchHost", @"C:\Windows\SystemApps\SearchHost.exe");
        _processes.Add(23, "msedgewebview2", parent: 22);
        _windows.Session("part", "game", 23);
        Assert.True(Session("part")["helper"]!.GetValue<bool>());
    }

    [Fact]
    public void Nobody_listens_to_the_audio_engine_an_ended_program_or_emberdecks_own_loopback()
    {
        _processes.Add(21, "audiodg", @"C:\Windows\System32\audiodg.exe");
        _processes.Add(Environment.ProcessId, "EmberDeck");
        _processes.Add(25, "msedgewebview2", parent: Environment.ProcessId); // its alarm and timer sounds play here
        Assert.Null(_audio.KeyOf(21, false)); Assert.Null(_audio.KeyOf(777, false));
        Assert.Null(_audio.KeyOf(Environment.ProcessId, false));
        Assert.Equal("emberdeck", _audio.KeyOf(25, false));
        Assert.Equal("chat", _audio.KeyOf(10, false));
        Assert.Equal("system", _audio.KeyOf(0, true));
        // Windows counts the loopback as a program that plays: it stands in no list and is no music to fade.
        _windows.Session("loopback", "game", Environment.ProcessId, running: true); _windows.Session("alarm", "game", 25, running: true);
        Assert.Equal(["alarm"], _audio.Read()["sessions"]!.AsArray().Select(s => s!["id"]!.GetValue<string>()));
        Assert.Empty(_audio.PlayingSessions()); // the alarm neither: it has to be heard while the music fades
    }

    /// <summary>The installed EmberDeck and a second one (a test version): each one's visualizer listens to the output, and
    /// Windows lists that as a program that plays.</summary>
    [Theory]
    [InlineData("EmberDeck")]
    [InlineData("emberdeck")]
    public void No_other_EmberDeck_stands_in_the_mixer_or_is_faded(string process)
    {
        _processes.Add(60, process, product: "EmberDeck");
        _processes.Add(61, "msedgewebview2", parent: 60); // its alarm
        _windows.Session("loopback", "game", 60, running: true); _windows.Session("alarm", "game", 61, running: true); _windows.Session("m", "game", 11, running: true);
        Assert.Null(_audio.KeyOf(60, false)); // so its level is never read either
        Assert.Equal(["alarm", "m"], _audio.Read()["sessions"]!.AsArray().Select(s => s!["id"]!.GetValue<string>()));
        Assert.Equal(["m"], _audio.PlayingSessions().Select(s => s.Id));
        // A program that is only called alike is a program like every other one.
        _processes.Add(62, "EmberDeckRadio", product: "Radio"); _windows.Session("radio", "game", 62, running: true);
        Assert.Equal(["m", "radio"], _audio.PlayingSessions().Select(s => s.Id));
    }

    /// <summary>EmberDeck's own sounds (the timer's alarm, in its embedded browser) are marked like a part of Windows: the mixer never
    /// takes them by itself, and "Alle Apps" still reaches their volume.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void EmberDecks_own_sounds_are_marked_and_never_faded_on_any_output(bool own)
    {
        var deck = own ? Environment.ProcessId : 60;
        _processes.Add(deck, own ? "testhost" : "EmberDeck");
        _processes.Add(61, "msedgewebview2", parent: deck); _processes.Add(63, "msedgewebview2", parent: 61);
        _windows.Session("alarm", "stream", 63, running: true);
        var key = _audio.KeyOf(63, false)!;
        _audio.Listening.Keep([new Kept(key, "stream", "alarm") { Running = true, Sound = true }]);
        _time.Advance(TimeSpan.FromSeconds(6));
        var alarm = Session("alarm");
        Assert.Equal(("now", true), (Text(alarm, "heard"), alarm["helper"]?.GetValue<bool>()));
        Assert.Empty(_audio.PlayingSessions());
    }

    [Fact]
    public void The_running_game_is_marked_has_its_title_and_is_nobodys_part()
    {
        _processes.Add(30, "harbor", product: "Harbor");
        _processes.Add(31, "harborgame", product: "Harbor Tales", parent: 30);
        _windows.Session("s", "game", 31); _windows.Session("other", "game", 11);
        Assert.Equal("harbor", Text(Session("s"), "owner"));
        _audio.SetGame("Harbor Tales: Golden Edition", [31]);
        var game = Session("s");
        Assert.Null(game["owner"]);
        Assert.True(game["game"]!.GetValue<bool>());
        Assert.Equal("Harbor Tales: Golden Edition", Text(game, "title"));
        Assert.Null(Session("other")["game"]);
        _audio.SetGame(null, []);
        Assert.Null(Session("s")["game"]);
    }

    [Fact]
    public void A_web_view_of_the_game_belongs_to_the_game()
    {
        _processes.Add(40, "msedgewebview2", parent: 12);
        _windows.Session("menu", "game", 40);
        _audio.SetGame("Skyline Drift", [12]);
        Assert.Equal(("drift", "Skyline Drift", true), (Text(Session("menu"), "owner"), Text(Session("menu"), "title"), Session("menu")["game"]!.GetValue<bool>()));
    }

    [Fact]
    public void A_new_game_is_a_change_and_the_same_game_is_none()
    {
        var changes = 0;
        _audio.Changed += () => changes++;
        _audio.SetGame(null, []); Assert.Equal(0, changes);
        _audio.SetGame("Skyline Drift", [12]); Assert.Equal(1, changes);
        _audio.SetGame("Skyline Drift", [12]); Assert.Equal(1, changes);
        _audio.SetGame("Skyline Drift", [12, 13]); Assert.Equal(2, changes);
        _audio.SetGame(null, []); Assert.Equal(3, changes);
    }

    [Fact]
    public void Calls_on_another_output_are_marked()
    {
        Assert.Equal((true, false), (Device("game")["active"]!.GetValue<bool>(), Device("game")["communications"]!.GetValue<bool>()));
        Assert.Equal((false, true), (Device("calls")["active"]!.GetValue<bool>(), Device("calls")["communications"]!.GetValue<bool>()));
        Assert.True(Device("mic")["communications"]!.GetValue<bool>());
    }

    [Fact]
    public void Heard_lead_and_microphone_reach_the_state_for_every_session_of_the_program()
    {
        _windows.Session("a", "game", 10, running: true); _windows.Session("b", "calls", 10); _windows.Session("m", "game", 11, running: true);
        var a = new Kept("chat", "game", "a") { Running = true, Sound = true };
        _audio.Listening.Keep([a, new Kept("music", "game", "m") { Running = true }, new Kept("chat", "mic", "in", microphone: true) { Running = true }]);
        _time.Advance(TimeSpan.FromSeconds(11));
        Assert.True(_audio.Read()["levels"]!.GetValue<bool>());
        Assert.Equal(("now", true, true), (Text(Session("a"), "heard"), Session("a")["mic"]!.GetValue<bool>(), Session("a")["lead"]!.GetValue<bool>()));
        Assert.Equal("now", Text(Session("b"), "heard"));
        Assert.Null(Session("b")["lead"]);
        Assert.Null(Session("m")["heard"]); Assert.Null(Session("m")["mic"]);
    }

    private sealed class Kept(string program, string output, string id, bool microphone = false) : IListenSession
    {
        public string Id => id;
        public string Program => program;
        public string Output => output;
        public bool Microphone => microphone;
        public bool Running { get; set; }
        public bool Sound;
        public bool? Audible() => Sound;
    }

    /* ---------------- one command ---------------- */

    [Fact]
    public void One_command_sets_six_sessions_and_walks_each_output_once()
    {
        for (var i = 0; i < 6; i++) _windows.Session("s" + i, i < 4 ? "game" : "calls", 10);
        _audio.Set(J("""
            {"sessions":[{"deviceId":"game","sessionId":"s0","volume":0.1},{"deviceId":"calls","sessionId":"s4","volume":0.5},{"deviceId":"game","sessionId":"s1","volume":0.2},
             {"deviceId":"game","sessionId":"s2","volume":0.3},{"deviceId":"game","sessionId":"s3","volume":0.4},{"deviceId":"calls","sessionId":"s5","volume":0.6}]}
            """));
        Assert.Equal([0.1f, 0.2f, 0.3f, 0.4f, 0.5f, 0.6f], Enumerable.Range(0, 6).Select(i => _windows.Of("s" + i).Volume));
        Assert.Equal(["game,calls"], _windows.Walks);
        Assert.Equal(0, _windows.Reads); // the caller reads once afterwards
    }

    [Fact]
    public void A_session_that_ended_does_not_stop_the_others_and_all_gone_is_no_error()
    {
        _windows.Session("alive", "game", 10);
        _audio.Set(J("""{"sessions":[{"deviceId":"unplugged","sessionId":"x","volume":0.3},{"deviceId":"game","sessionId":"ended","volume":0.3},{"deviceId":"game","sessionId":"alive","volume":0.3}]}"""));
        Assert.Equal(0.3f, _windows.Of("alive").Volume);
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"ended"}],"mute":true}"""));
    }

    [Fact]
    public void The_old_form_for_one_device_or_one_session_stays()
    {
        _windows.Session("s", "game", 10);
        _audio.Set(J("""{"deviceId":"game","sessionId":"s","volume":0.25,"mute":true}"""));
        Assert.Equal((0.25f, true), (_windows.Of("s").Volume, _windows.Of("s").Mute));
        _audio.Set(J("""{"deviceId":"game","sessionId":"s","mute":false}"""));
        Assert.False(_windows.Of("s").Mute);
        _audio.Set(J("""{"deviceId":"mic","volume":0.7,"mute":true}"""));
        Assert.Equal(["mic|0.7|True"], _windows.DeviceSets);
        Assert.Equal("Audiositzung ist nicht mehr aktiv.", Assert.Throws<InvalidOperationException>(() => _audio.Set(J("""{"deviceId":"game","sessionId":"ended","volume":1}"""))).Message);
    }

    [Theory]
    [InlineData("""{"sessions":[]}""")]
    [InlineData("""{"sessions":{}}""")]
    [InlineData("""{"sessions":[1]}""")]
    [InlineData("""{"sessions":[{"sessionId":"s"}]}""")]
    [InlineData("""{"sessions":[{"deviceId":"game"}]}""")]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"s","volume":1.01}]}""")]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"s","volume":"loud"}]}""")]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"s"}],"mute":1}""")]
    [InlineData("""{"deviceId":"game","volume":-0.1}""")]
    [InlineData("""{"volume":0.5}""")]
    public void A_wrong_command_changes_nothing(string args)
    {
        _windows.Session("s", "game", 10);
        Assert.ThrowsAny<Exception>(() => _audio.Set(J(args)));
        Assert.Equal((1f, false), (_windows.Of("s").Volume, _windows.Of("s").Mute));
        Assert.Empty(_windows.DeviceSets);
    }

    [Fact]
    public void At_most_sixty_four_sessions()
    {
        string Args(int count) => $$"""{"sessions":[{{string.Join(',', Enumerable.Repeat("""{"deviceId":"game","sessionId":"s"}""", count))}}],"mute":true}""";
        _windows.Session("s", "game", 10);
        Assert.Throws<InvalidDataException>(() => _audio.Set(J(Args(65))));
        Assert.False(_windows.Of("s").Mute);
        _audio.Set(J(Args(64)));
        Assert.True(_windows.Of("s").Mute);
    }

    private void Mute(bool mute, params string[] ids) => _audio.Set(new JsonObject
    {
        ["sessions"] = new JsonArray([.. ids.Select(id => (JsonNode)new JsonObject { ["deviceId"] = _windows.Of(id).Output, ["sessionId"] = id })]), ["mute"] = mute,
    });

    [Fact]
    public void A_mute_somebody_set_on_purpose_survives_mute_and_unmute()
    {
        _windows.Session("a", "calls", 10, running: true); _windows.Session("b", "stream", 10, running: true, mute: true); _windows.Session("c", "game", 10);
        Mute(true, "a", "b", "c");
        Assert.True(_windows.Of("a").Mute && _windows.Of("b").Mute && _windows.Of("c").Mute);
        Mute(false, "a", "b", "c");
        Assert.Equal((false, true, false), (_windows.Of("a").Mute, _windows.Of("b").Mute, _windows.Of("c").Mute));
    }

    [Fact]
    public void A_part_shares_the_memory_of_its_program()
    {
        _processes.Add(20, "msedgewebview2", parent: 10);
        _windows.Session("a", "calls", 10, running: true); _windows.Session("part", "stream", 20, running: true, mute: true);
        Mute(true, "a", "part"); Mute(false, "a", "part");
        Assert.Equal((false, true), (_windows.Of("a").Mute, _windows.Of("part").Mute));
    }

    [Theory]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"m"}],"mute":true}""", "recent")]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"m","volume":0}]}""", "recent")]
    [InlineData("""{"deviceId":"game","sessionId":"m","mute":true}""", "recent")]
    // Only quieter, or silenced by somebody else (no command at all): five minutes and it goes.
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"m","volume":0.1}]}""", null)]
    [InlineData(null, null)]
    public void Silenced_here_stays_while_its_stream_runs(string? command, string? afterAnHour)
    {
        _windows.Session("m", "game", 11, running: true);
        var kept = new Kept("music", "game", "m") { Running = true, Sound = true };
        _audio.Listening.Keep([kept]);
        _time.Advance(TimeSpan.FromSeconds(6));
        if (command != null) _audio.Set(J(command));
        kept.Sound = false;
        _time.Advance(TimeSpan.FromHours(1));
        Assert.Equal(afterAnHour, Text(Session("m"), "heard"));
    }

    private string? AfterAnHour() { _time.Advance(TimeSpan.FromHours(1)); return Text(Session("m"), "heard"); }

    /// <summary>What the person silenced here stays on the card: also when its stream stops or begins anew on another output.</summary>
    [Theory]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"m"}],"mute":true}""")]
    [InlineData("""{"sessions":[{"deviceId":"game","sessionId":"m","volume":0}]}""")]
    public void Silenced_here_stays_until_it_is_opened_again(string command)
    {
        HeardMusic();
        _audio.Set(J(command));
        _audio.Listening.Keep([]);
        Assert.Equal("recent", AfterAnHour());
        // Another volume does not open a muted one; its next stream is silent, too.
        var silent = _windows.Of("m");
        _windows.End("m"); _audio.Read(); _windows.Session("m", "stream", 11, running: true, volume: silent.Volume, mute: silent.Mute);
        Assert.Equal("recent", AfterAnHour());
        // Opened here while nothing plays: it stays as long as something that was just heard, then it goes.
        _audio.Set(J("""{"sessions":[{"deviceId":"stream","sessionId":"m","volume":0.5}],"mute":false}"""));
        Assert.Equal("recent", Text(Session("m"), "heard"));
        _time.Advance(TimeSpan.FromMinutes(4)); Assert.Equal("recent", Text(Session("m"), "heard"));
        Assert.Null(AfterAnHour());
    }

    [Fact]
    public void Silenced_here_and_opened_in_windows_or_closed_has_no_right_any_more()
    {
        HeardMusic();
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"m"}],"mute":true}"""));
        _audio.Listening.Keep([]);
        Assert.Equal("recent", AfterAnHour());
        _windows.End("m"); _windows.Session("m", "game", 11, volume: 0.8f); // somebody else unmuted it
        Assert.Equal("recent", Text(Session("m"), "heard"));
        Assert.Null(AfterAnHour());

        HeardMusic("n");
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"n"}],"mute":true}"""));
        _audio.Listening.Keep([]);
        _windows.End("m"); _windows.End("n"); _processes.Remove(11);
        _time.Advance(TimeSpan.FromHours(1)); _audio.Read();
        // Started again, still muted by Windows: it does not come back by itself.
        _processes.Add(11, "music", product: "Loud Music"); _windows.Session("m", "game", 11, running: true, mute: true);
        Assert.Null(Text(Session("m"), "heard"));
    }
    /// <summary>A browser may play the next video from another of its processes.</summary>
    [Fact]
    public void Silenced_here_goes_on_when_the_program_plays_from_another_process()
    {
        HeardMusic();
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"m"}],"mute":true}"""));
        _audio.Listening.Keep([]);
        _time.Advance(TimeSpan.FromSeconds(40));
        _processes.Add(41, "music", product: "Loud Music");
        _windows.End("m"); _windows.Session("next", "game", 41, running: true, mute: true); _processes.Remove(11);
        Assert.Equal("recent", Text(Session("next"), "heard"));
        // No session for a while, but its new process lives.
        _windows.End("next"); _audio.Read();
        _windows.Session("m", "game", 41, mute: true);
        Assert.Equal("recent", AfterAnHour());
        // Closed, and seen so: over.
        _windows.End("m"); _processes.Remove(41); _audio.Read();
        _processes.Add(41, "music", product: "Loud Music"); _windows.Session("m", "game", 41, running: true, mute: true);
        Assert.Null(Text(Session("m"), "heard"));
    }
    private void HeardMusic(string id = "m")
    {
        _windows.Session(id, "game", 11, running: true);
        _audio.Listening.Keep([new Kept("music", "game", id) { Running = true, Sound = true }]);
        _time.Advance(TimeSpan.FromSeconds(6));
    }

    [Fact]
    public void A_louder_volume_does_not_open_a_muted_program()
    {
        HeardMusic();
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"m"}],"mute":true}"""));
        _audio.Set(J("""{"sessions":[{"deviceId":"game","sessionId":"m","volume":0.9}]}"""));
        _audio.Listening.Keep([]);
        Assert.Equal("recent", AfterAnHour());
    }

    /* ---------------- default device ---------------- */

    [Fact]
    public void An_output_tapped_while_calls_go_elsewhere_changes_two_roles_only()
    {
        _audio.SetDefault("stream");
        Assert.Equal(["stream|Console", "stream|Multimedia"], _windows.DefaultSets);
        Assert.Equal("calls", _windows.Default(DataFlow.Render, Role.Communications));
    }

    [Fact]
    public void One_default_for_everything_moves_as_a_whole_and_so_does_a_microphone()
    {
        _windows.SetDefault("game", Role.Communications); _windows.DefaultSets.Clear();
        _audio.SetDefault("stream");
        Assert.Equal(["stream|Console", "stream|Multimedia", "stream|Communications"], _windows.DefaultSets);
        _windows.Device("desk", capture: true); _windows.SetDefault("desk", Role.Communications); _windows.DefaultSets.Clear();
        _audio.SetDefault("mic");
        Assert.Equal(3, _windows.DefaultSets.Count);
        Assert.Throws<InvalidOperationException>(() => _audio.SetDefault("unplugged"));
    }

    [Fact]
    public void Only_the_roles_that_were_set_are_checked()
    {
        AudioService.VerifyDefault("a", role => role == Role.Communications ? "b" : "a", wait: () => { }, roles: [Role.Console, Role.Multimedia]);
        Assert.Throws<InvalidOperationException>(() => AudioService.VerifyDefault("a", role => role == Role.Console ? "b" : "a", wait: () => { }, roles: [Role.Console, Role.Multimedia]));
    }

    /* ---------------- order of changes ---------------- */

    [Fact]
    public async Task Changes_run_one_after_another_in_the_order_they_came()
    {
        var done = new List<int>();
        using var first = new ManualResetEventSlim();
        var tasks = new List<Task<int>> { _audio.RunAsync(() => { first.Wait(TimeSpan.FromSeconds(30)); done.Add(0); return 0; }) };
        for (var i = 1; i < 20; i++) { var n = i; tasks.Add(_audio.RunAsync(() => { done.Add(n); return n == 5 ? throw new InvalidOperationException("one fails") : n; })); }
        Assert.Empty(done); // the caller goes on while the first one still works
        first.Set();
        await Assert.ThrowsAsync<InvalidOperationException>(() => tasks[5]);
        await Task.WhenAll(tasks.Where((_, i) => i != 5));
        Assert.Equal(Enumerable.Range(0, 20), done);
    }
}

/// <summary>Invented audio devices and sessions; remembers what was set and how often it was asked.</summary>
internal sealed class FakeAudio : IAudioWindows
{
    private readonly List<AudioEndpoint> _devices = [];
    private readonly List<AudioSessionView> _sessions = [];
    private readonly Dictionary<(DataFlow, Role), string> _defaults = [];
    public readonly List<string> Walks = [], DeviceSets = [], DefaultSets = [];
    public int Reads;

    public void Device(string id, bool capture = false, bool active = false, bool talk = false, string? name = null, float volume = 0.5f)
    {
        _devices.Add(new AudioEndpoint(id, name ?? id + " (Example)", capture ? DataFlow.Capture : DataFlow.Render, volume, false));
        var flow = capture ? DataFlow.Capture : DataFlow.Render;
        if (active) _defaults[(flow, Role.Console)] = _defaults[(flow, Role.Multimedia)] = id;
        if (talk) _defaults[(flow, Role.Communications)] = id;
    }
    public void Session(string id, string output, int pid, bool running = false, float volume = 1, bool mute = false, bool system = false) =>
        _sessions.Add(new AudioSessionView(id, output, pid, system, running, volume, mute));
    public AudioSessionView Of(string id) => _sessions.Single(s => s.Id == id);
    public void Run(string id, bool running) { var i = _sessions.FindIndex(s => s.Id == id); _sessions[i] = _sessions[i] with { Running = running }; }
    public void End(string id) => _sessions.RemoveAll(s => s.Id == id);
    public void Unplug(string id) { _devices.RemoveAll(d => d.Id == id); _sessions.RemoveAll(s => s.Output == id); }

    public AudioPicture Read() { Reads++; return new AudioPicture([.. _devices], [.. _sessions], Defaults(Role.Multimedia), Defaults(Role.Communications)); }
    private Dictionary<DataFlow, string?> Defaults(Role role) => new[] { DataFlow.Render, DataFlow.Capture }.ToDictionary(flow => flow, flow => Default(flow, role));
    public string? Default(DataFlow flow, Role role) => _defaults.GetValueOrDefault((flow, role));
    public DataFlow? FlowOf(string id) => _devices.FirstOrDefault(d => d.Id == id)?.Flow;
    public void SetDevice(string id, float? volume, bool? mute) => DeviceSets.Add(FormattableString.Invariant($"{id}|{volume}|{mute}"));
    public void SetDefault(string id, Role role) { DefaultSets.Add($"{id}|{role}"); _defaults[(FlowOf(id)!.Value, role)] = id; }
    public void Change(IReadOnlyCollection<string> outputs, Func<IReadOnlyList<AudioSessionView>, IEnumerable<AudioChange>> decide)
    {
        Walks.Add(string.Join(',', outputs));
        foreach (var change in decide([.. _sessions.Where(s => outputs.Contains(s.Output))]).ToList())
        {
            var i = _sessions.FindIndex(s => s.Id == change.Session && s.Output == change.Output);
            _sessions[i] = _sessions[i] with { Volume = change.Volume ?? _sessions[i].Volume, Mute = change.Mute ?? _sessions[i].Mute };
        }
    }
}

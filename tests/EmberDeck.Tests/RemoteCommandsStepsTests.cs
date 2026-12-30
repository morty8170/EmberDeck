using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>A shortcut started from a phone or tablet needs the rights of every one of its steps, checked before the first
/// one runs (R9), and asks there where the person wants it or a file brought it. Invented entries; nothing runs, the hooks only record.</summary>
public sealed class RemoteCommandsStepsTests
{
    private const string PcOnly = "Nur am PC möglich.", NotGranted = "Für dieses Gerät nicht freigegeben.", LockedText = "Der PC ist gesperrt.";
    private const string Next = """{"type":"media","target":"next"}""";

    private sealed class Caller(RemoteScopes scopes = RemoteScopes.All, bool all = true, bool pcActions = false, bool pcControl = false, bool discord = false, bool scripts = false) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", RemoteTier.Launch, scopes, all || scripts, null, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { PcActions = all || pcActions, PcControl = all || pcControl, DiscordControl = all || discord };
        public RemoteTier Tier => RemoteTier.Launch;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private readonly List<string> _saved = [], _reports = [], _calls = [];
    private readonly List<IRemoteCaller> _callers = [];
    private readonly List<StepConsent?> _consents = [];
    private readonly ForeignSteps _foreign = new(Path.Combine(Path.GetTempPath(), "emberdeck-foreign-" + Guid.NewGuid().ToString("N") + ".json"));
    private SessionPresence _presence = SessionPresence.Unlocked;
    private bool _discordHook = true;
    private JsonObject _state = new() { ["audio"] = JsonNode.Parse("""{"devices":[{"id":"m","flow":"Capture","active":true,"mute":true}]}""") };
    private JsonObject _settings = [];
    private JsonNode? _library;

    private Task<JsonNode?> Start(string entry, Caller? caller = null, string extra = "")
    {
        var shortcut = JsonNode.Parse(entry)!.AsObject();
        shortcut["id"] = "sc"; shortcut["label"] = "Geheim";
        return Table(shortcut).RunAsync(caller ?? new Caller(), "shortcut.start", JsonNode.Parse($$"""{"id":"sc"{{extra}}}"""));
    }
    private readonly Dictionary<string, RemoteCommandTable> _tables = [];
    private RemoteCommandTable Table(JsonObject shortcut)
    {
        var key = shortcut.ToJsonString();
        if (_tables.TryGetValue(key, out var known)) return known;
        var profile = new JsonObject
        {
            ["layouts"] = new JsonObject { ["standard"] = JsonNode.Parse("""[{"id":"p","name":"Start","widgets":[{"id":"w","kind":"shortcuts","x":0,"y":0,"w":3,"h":2,"config":{}}]}]""") },
            ["shortcuts"] = new JsonArray(shortcut), ["settings"] = _settings.DeepClone(),
        };
        var source = Repository.ReadMainWindow();
        var from = source.IndexOf("private BridgeCommands Commands() => new()", StringComparison.Ordinal);
        var commands = new BridgeCommands();
        foreach (Match name in Regex.Matches(source[from..source.IndexOf("\n    };", from, StringComparison.Ordinal)], @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline))
            commands.Add(name.Groups[1].Value, args => { _calls.Add(name.Groups[1].Value); return name.Groups[1].Value == "games.library" && _library != null ? _library : true; });
        return _tables[key] = RemoteCommandTable.Build(commands, () => profile, new RemoteHostHooks
        {
            Snapshot = () => _state,
            ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => false, Session = () => _presence,
            Launched = (_, method, what) => _reports.Add($"{method}|{what}"), PcAction = (_, action) => _reports.Add($"pc|{action}"),
            PcControl = (_, what) => _reports.Add($"control|{what}"), DiscordAction = _discordHook ? (_, action) => _reports.Add($"discord|{action}") : null,
            Question = new StepRunner(new StepActions(TestSteps.Services()), _foreign, (_, _, _) => throw new InvalidOperationException("asked on the PC"), () => false).Question,
            RunSaved = (caller, action, consent) => { _consents.Add(consent); _callers.Add(caller); _saved.Add(action.ToJsonString()); return Task.CompletedTask; },
        });
    }
    private async Task<string> Refused(string entry, Caller? caller = null) => (await Assert.ThrowsAsync<RemoteRefused>(() => Start(entry, caller))).Message;
    private static string Chain(params string[] steps) => $$"""{"type":"app","target":"","steps":[{{string.Join(',', steps)}}]}""";

    [Fact]
    public async Task A_capture_answers_that_it_is_saved_and_nothing_else()
    {
        // Nothing of a capture reaches the device, so "… wird gestartet" would be all it ever hears of it.
        const string shot = """{"type":"capture","target":"screenshot"}""", clip = """{"type":"capture","target":"replay"}""";
        foreach (var entry in new[] { shot, clip, Chain(Next, shot) }) Assert.Equal("""{"saved":true}""", (await Start(entry))!.ToJsonString());
        Assert.Equal("true", (await Start(Next))!.ToJsonString());
        Assert.Equal("true", (await Start(Chain(Next, Next)))!.ToJsonString());
    }

    [Theory]
    [InlineData(Next, RemoteScopes.Media)]
    [InlineData("""{"type":"volume","target":"output","value":40}""", RemoteScopes.Media)]
    [InlineData("""{"type":"audio","target":"p1"}""", RemoteScopes.Media)]
    [InlineData("""{"type":"game","target":"steam:1"}""", RemoteScopes.Games)]
    [InlineData("""{"type":"speedtest","target":"start"}""", RemoteScopes.System)]
    [InlineData("""{"type":"powerplan","target":"next"}""", RemoteScopes.System)]
    [InlineData("""{"type":"focus","target":"editor"}""", RemoteScopes.Windows)]
    [InlineData("""{"type":"ha","target":"light.desk","value":"on"}""", RemoteScopes.HomeAssistant)]
    [InlineData("""{"type":"discord","target":"leave"}""", RemoteScopes.DiscordVoice)]
    public async Task A_step_needs_its_data_area(string step, RemoteScopes scope)
    {
        var without = new Caller(RemoteScopes.All & ~scope);
        Assert.Equal(NotGranted, await Refused(Chain("""{"type":"url","target":"https://example.com/"}""", step), without));
        Assert.Empty(_saved);
        Assert.Empty(_reports);
        await Start(Chain(step));
        Assert.Single(_saved);
    }

    [Theory]
    [InlineData("""{"type":"hdr","target":"all","value":"on"}""", "control")]
    [InlineData("""{"type":"dnd","target":"deck","value":"on"}""", "control")]
    [InlineData("""{"type":"brightness","target":"all","value":10}""", "control")]
    [InlineData("""{"type":"capture","target":"screenshot"}""", "control")]
    [InlineData("""{"type":"view","target":"gaming"}""", "control")]
    [InlineData("""{"type":"timer","target":"auto","value":10}""", "control")]
    [InlineData("""{"type":"power","target":"lock"}""", "actions")]
    [InlineData("""{"type":"discord","target":"mute"}""", "discord")]
    [InlineData("""{"type":"ha","target":"scene.movie","value":"on"}""", "scripts")]
    public async Task A_step_needs_the_devices_own_right(string step, string right)
    {
        // Every other right does not help: a shortcut is no way around one that is switched off.
        var others = new Caller(all: false, pcActions: right != "actions", pcControl: right != "control", discord: right != "discord", scripts: right != "scripts");
        Assert.Equal(NotGranted, await Refused(Chain(Next, step), others));
        Assert.Equal(NotGranted, await Refused(step, others));
        Assert.Empty(_saved);
        Assert.Empty(_reports);
        await Start(step, new Caller(all: false, pcActions: right == "actions", pcControl: right == "control", discord: right == "discord", scripts: right == "scripts"));
        Assert.Single(_saved);
    }

    [Theory]
    [InlineData("""{"type":"theme","target":"preset:cats"}""")]
    [InlineData("""{"type":"emberdeck","target":"toggle"}""")]
    [InlineData("""{"type":"claude","target":"C:\\Projects\\demo","arguments":"Run"}""")]
    [InlineData("""{"type":"codex","target":"C:\\Projects\\demo","arguments":"Run"}""")]
    public async Task Some_things_stay_on_the_pc_whatever_the_rights(string step)
    {
        Assert.Equal(PcOnly, await Refused(step));
        Assert.Equal(PcOnly, await Refused(Chain(Next, step)));
        Assert.Empty(_saved);
    }

    [Fact]
    public async Task Every_kind_has_a_rule_for_devices()
    {
        // The rows without any need are exactly the ones a tile of today may start, and what is as harmless.
        Assert.Equal(["app", "file", "folder", "hotkey", "package", "script", "settings", "system", "text", "tool", "url", "wait"],
            StepTable.Rows.Where(r => r.Needs == StepNeeds.None).Select(r => r.Kind).Distinct().Order());
        foreach (var node in JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray())
        {
            var kind = node!["type"]!.GetValue<string>();
            if (kind == "wait" || node["target"]!.GetValue<string>().StartsWith(@"\\", StringComparison.Ordinal)) continue;
            var needs = Step.Parse(node).Row.Needs;
            var bare = new Caller(RemoteScopes.None, all: false);
            if (needs == StepNeeds.None) { if (node["confirm"] is null) await Start(node.ToJsonString(), bare); }
            else Assert.Equal(needs.HasFlag(StepNeeds.PcOnly) ? PcOnly : NotGranted, await Refused(node.ToJsonString(), bare));
        }
    }

    [Fact]
    public async Task What_ends_the_session_starts_without_a_question_and_is_reported_by_its_name()
    {
        const string off = """{"type":"power","target":"shutdown"}""";
        await Start(Chain(Next, off));
        Assert.Single(_saved);
        Assert.Equal(["shortcut.start|chain", "pc|shutdown"], _reports);
        await Start("""{"type":"power","target":"lock"}""");
        Assert.Equal(2, _saved.Count);
        // Never more than Windows offers where the session is.
        _presence = SessionPresence.Away;
        Assert.Equal(LockedText, await Refused(off));
    }

    [Fact]
    public async Task A_microphone_that_goes_on_is_in_the_log_also_from_within_a_chain()
    {
        await Start(Chain(Next, """{"type":"mic","target":"default","value":"on"}"""));
        await Start("""{"type":"mic","target":"default","value":"off"}""");
        // Switching over: the only microphone is muted, so this opens it.
        await Start("""{"type":"mic","target":"default","value":"toggle"}""");
        Assert.Equal(["shortcut.start|chain", "shortcut.start|microphone on", "shortcut.start|mic", "shortcut.start|microphone off", "shortcut.start|mic", "shortcut.start|microphone on"], _reports);
        await Start("""{"type":"discord","target":"mute"}""");
        Assert.Equal("discord|mute", _reports[^1]);
        _discordHook = false; _tables.Clear();
        Assert.Equal(PcOnly, await Refused("""{"type":"discord","target":"mute"}"""));
    }

    [Theory]
    [InlineData("""{"type":"dnd","target":"deck","value":"on"}""", "control|dnd on")]
    [InlineData("""{"type":"dnd","target":"deck","value":"off"}""", "control|dnd off")]
    [InlineData("""{"type":"dnd","target":"deck","value":"toggle"}""", "control|dnd on")]
    [InlineData("""{"type":"brightness","target":"all","value":0}""", "control|brightness")]
    [InlineData("""{"type":"oled","target":"auto","value":"on"}""", "control|oled on")]
    [InlineData("""{"type":"oled","target":"auto","value":"off"}""", "control|oled off")]
    [InlineData("""{"type":"oled","target":"auto","value":"toggle"}""", "control|oled on")]
    [InlineData("""{"type":"powerplan","target":"next"}""", "control|power plan")]
    [InlineData("""{"type":"focus","target":"editor"}""", "control|window to front")]
    [InlineData("""{"type":"timer","target":"auto","value":10}""", "control|timer.start")]
    [InlineData("""{"type":"view","target":"gaming"}""", "control|view")]
    [InlineData("""{"type":"hdr","target":"all","value":"on"}""", "control|hdr on")]
    [InlineData("""{"type":"hdr","target":"all","value":"off"}""", "control|hdr off")]
    // Which way it goes is only known once the screens are read.
    [InlineData("""{"type":"hdr","target":"all","value":"toggle"}""", "control|hdr")]
    [InlineData("""{"type":"capture","target":"screenshot"}""", "control|screenshot")]
    [InlineData("""{"type":"capture","target":"replay"}""", "control|clip")]
    [InlineData("""{"type":"ha","target":"script.open_gate","value":"on"}""", "shortcut.start|home assistant")]
    public async Task What_a_chain_changes_on_the_pc_is_in_the_log_as_from_its_own_widget(string step, string line)
    {
        await Start(Chain(Next, step));
        Assert.Equal(["shortcut.start|chain", line], _reports);
    }

    [Fact]
    public async Task Every_row_that_needs_a_right_of_its_own_leaves_a_line_with_a_known_word()
    {
        // A new kind of step cannot be forgotten: without a line, nothing on the PC would tell of it (T31a).
        var cases = JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray();
        const StepNeeds own = StepNeeds.PcControl | StepNeeds.PcActions | StepNeeds.Discord | StepNeeds.HomeAssistant;
        var rows = StepTable.Rows.Where(r => (r.Needs & own) != 0 && !r.Needs.HasFlag(StepNeeds.PcOnly)).ToList();
        Assert.True(rows.Count > 25);
        foreach (var row in rows)
        {
            var step = new JsonObject { ["type"] = row.Kind, ["target"] = row.Target ?? cases.First(c => c!["type"]!.GetValue<string>() == row.Kind)!["target"]!.GetValue<string>() };
            JsonNode? value = row.Value switch { StepValue.None or StepValue.Screen => null, StepValue.Percent => 40, StepValue.TimerMinutes or StepValue.ClipSeconds => 10, StepValue.Channel => "123456789012345678", _ => "on" };
            if (value != null) step["value"] = value;
            _reports.Clear();
            await Start(Chain(Next, step.ToJsonString()));
            Assert.True(_reports.Count == 2, row + " left " + string.Join(", ", _reports));
            var lines = new List<string>();
            new RemoteTrail((_, line) => lines.Add(line)).PcControl(new Caller(), _reports[1].Split('|')[1]);
            Assert.False(lines[0].EndsWith("other", StringComparison.Ordinal), row.ToString());
        }
    }

    /* ---------------- the question on the device ---------------- */

    private const string Plan = "11111111-2222-3333-4444-555555555555";
    /// <summary>One step of each kind that names something by an id of this PC, and a typed text; the last one makes it ask.</summary>
    private static readonly (string Json, string Secret)[] Private =
    [
        ("""{"type":"text","target":"Sommer-Kennwort-4711\nja\n"}""", "Sommer-Kennwort"),
        ("""{"type":"discord","target":"join","value":"123456789012345678"}""", "123456789012345678"),
        ("""{"type":"audiodevice","target":"{0.0.0.00000000}.{aaaa-bbbb}"}""", "aaaa-bbbb"),
        ("""{"type":"audio","target":"p-4711"}""", "p-4711"),
        ("""{"type":"brightness","target":"DISPLAY1-REAL-ID","value":40}""", "REAL-ID"),
        ("""{"type":"hdr","target":"DISPLAY1-REAL-ID","value":"on"}""", "REAL-ID"),
        ("""{"type":"oled","target":"DISPLAY1-REAL-ID","value":"on"}""", "REAL-ID"),
        ("""{"type":"powerplan","target":"11111111-2222-3333-4444-555555555555"}""", Plan),
        ("""{"type":"timer","target":"w-4711","value":10}""", "w-4711"),
        ("""{"type":"game","target":"manual:4711"}""", "manual:4711"),
        ("""{"type":"spotify","target":"spotify:playlist:4711abc"}""", "4711abc"),
    ];
    private static List<string> RowsOf(JsonNode? answer) => [.. answer!["ask"]!["rows"]!.AsArray().Select(r => r!["label"]!.GetValue<string>() + ": " + r["value"]!.GetValue<string>())];

    [Fact]
    public async Task A_question_carries_no_typed_text_and_no_id_of_the_pc_over_the_air()
    {
        // The home Wi-Fi is not encrypted (T22), and a number tells nobody which channel or screen is meant.
        var chain = Chain([.. Private.Select(p => p.Json), """{"type":"power","target":"sleep","confirm":true}"""]);
        var question = await Start(chain);
        var sent = question!.ToJsonString();
        Assert.All(Private, p => Assert.DoesNotContain(p.Secret, sent));
        var rows = RowsOf(question);
        string S(int n, string de, string en, string value) => Loc.T($"Schritt {n} · {de}", $"Step {n} · {en}") + ": " + value;
        Assert.Contains(S(1, "Text", "Text", Loc.T("22 Zeichen, 2-mal Enter", "22 characters, Enter 2 times")), rows);
        var unknown = Loc.T("Name nicht bekannt", "Name not known");
        Assert.Contains(S(2, "Kanal", "Channel", unknown), rows);
        Assert.Contains(S(10, "Spiel", "Game", unknown), rows);
        foreach (var n in new[] { 3, 8, 11 }) Assert.Contains(S(n, "Ziel", "Target", unknown), rows);
        foreach (var n in new[] { 5, 6, 7 }) Assert.Contains(S(n, "Bildschirm", "Screen", Loc.T("Ein Bildschirm, den es hier nicht gibt", "A screen that does not exist here")), rows);
        // Words about it, not the thing itself: only a path, keys or an address stand there letter by letter (monospace).
        Assert.DoesNotContain(question["ask"]!["rows"]!.AsArray(), r => r!["exact"]!.GetValue<bool>());
        Assert.Contains((await Start("""{"type":"hotkey","target":"CTRL+T","confirm":true}"""))!["ask"]!["rows"]!.AsArray(), r => r!["exact"]!.GetValue<bool>());
        // The start itself has everything, taken from the saved profile.
        await Start(chain, extra: $$""","confirmed":true,"token":"{{question["ask"]!["token"]!.GetValue<string>()}}" """);
        Assert.Contains("Sommer-Kennwort", Assert.Single(_saved));
    }

    [Fact]
    public async Task A_question_names_what_the_pc_knows_the_name_of()
    {
        _state = JsonNode.Parse("""
            { "monitors": [ { "id": "MON-P", "deviceName": "\\\\.\\DISPLAY2" }, { "id": "DISPLAY1-REAL-ID", "deviceName": "\\\\.\\DISPLAY1" } ],
              "audio": { "devices": [ { "id": "{0.0.0.00000000}.{aaaa-bbbb}", "flow": "Render", "name": "Headset (Example USB)" } ] },
              "powerPlan": { "plans": [ { "id": "11111111-2222-3333-4444-555555555555", "name": "Leise" } ] } }
            """)!.AsObject();
        _settings = JsonNode.Parse("""{ "audioProfiles": [ { "id": "p-4711", "name": "Abend" } ], "discordFavorites": [ { "id": "123456789012345678", "name": "Lounge", "guildName": "Demo-Server" } ] }""")!.AsObject();
        _library = JsonNode.Parse("""[ { "id": "manual:4711", "title": "Lantern Woods" } ]""");
        var question = await Start(Chain([.. Private.Select(p => p.Json), """{"type":"power","target":"sleep","confirm":true}"""]));
        var sent = question!.ToJsonString();
        Assert.All(Private, p => Assert.DoesNotContain(p.Secret, sent));
        var values = RowsOf(question).Select(r => r[(r.IndexOf(": ", StringComparison.Ordinal) + 2)..]).ToList();
        Assert.All(["Monitor 1", "Headset (Example USB)", "Leise", "Abend", "Lounge (Demo-Server)", "Lantern Woods"], name => Assert.Contains(name, values));
        Assert.Contains(Loc.T("Alle Bildschirme", "All screens"), string.Join('\n', RowsOf(await Start("""{"type":"hdr","target":"all","value":"on","confirm":true}"""))));
        // Without the game library's answer the question still comes.
        _library = null; _tables.Clear();
        Assert.Contains(Loc.T("Name nicht bekannt", "Name not known"), string.Join('\n', RowsOf(await Start("""{"type":"game","target":"manual:4711","confirm":true}"""))));
    }

    [Fact]
    public async Task A_text_out_of_a_file_is_typed_from_the_pc_only_and_an_own_one_shows_its_length()
    {
        // Somebody has to read a foreign one first, and the question on the device does not show it.
        const string text = """{"type":"text","target":"calc\n"}""", marked = """{"type":"text","target":"calc\n","confirm":true,"imported":true}""";
        Assert.Equal(PcOnly, await Refused(marked));
        Assert.Equal(PcOnly, await Refused(Chain(Next, marked)));
        Assert.Equal(PcOnly, await Refused(Chain(text)[..^1] + ""","confirm":true,"imported":true}"""));
        var file = _foreign.Arrived(JsonNode.Parse(text)!, []);
        Assert.Equal(PcOnly, await Refused(text));
        Assert.Equal(PcOnly, await Refused(Chain(Next, text)));
        _foreign.Dismiss(file);
        Assert.Empty(_saved);
        await Start(text);
        Assert.Single(_saved);
        // Their own with the switch on, also beside something foreign.
        foreach (var asks in new[] { text[..^1] + ""","confirm":true}""", Chain(text, """{"type":"url","target":"https://example.com/","imported":true}""") })
        {
            var question = await Start(asks);
            Assert.Contains(RowsOf(question), r => r.EndsWith(Loc.T("4 Zeichen, 1-mal Enter", "4 characters, Enter once"), StringComparison.Ordinal));
            Assert.DoesNotContain("calc", question!.ToJsonString());
        }
    }

    [Fact]
    public async Task A_device_says_why_it_asks_and_its_yes_goes_with_the_start()
    {
        static string Why(JsonNode? answer) => $"{answer!["ask"]!["every"]} {answer["ask"]!["file"]}";
        const string page = """{"type":"url","target":"https://example.com/"}""", keys = """{"type":"hotkey","target":"CTRL+T"}""";
        Assert.Equal("true ", Why(await Start(page[..^1] + ""","confirm":true}""")));
        Assert.Equal(" all", Why(await Start(page[..^1] + ""","confirm":true,"imported":true}""")));
        Assert.Equal("true all", Why(await Start(page[..^1] + ""","confirm":true,"imported":"always"}""")));
        // Only the host knows of it, or only one step came from the file.
        _foreign.Arrived(JsonNode.Parse(page)!, []);
        Assert.Equal(" all", Why(await Start(page)));
        var question = await Start(Chain(keys, page));
        Assert.Equal(" part", Why(question));
        Assert.Empty(_saved);
        await Start(Chain(keys, page), extra: $$""","confirmed":true,"token":"{{question!["ask"]!["token"]!.GetValue<string>()}}" """);
        Assert.Equal(StepEntry.Parse(JsonNode.Parse(Chain(keys, page))).Content, Assert.Single(_consents)!.Entry);
        await Start(keys);
        Assert.Null(_consents[1]);
    }

    [Fact]
    public async Task A_script_exchanged_while_the_question_is_open_does_not_start()
    {
        var script = Path.Combine(Path.GetTempPath(), "emberdeck-ask-" + Guid.NewGuid().ToString("N") + ".cmd");
        try
        {
            var entry = new JsonObject { ["type"] = "script", ["target"] = script, ["confirm"] = true }.ToJsonString();
            foreach (var text in new[] { "same", "evil" })
            {
                File.WriteAllText(script, "same");
                var token = (await Start(entry))!["ask"]!["token"]!.GetValue<string>();
                File.WriteAllText(script, text);
                var yes = Start(entry, extra: $$""","confirmed":true,"token":"{{token}}" """);
                if (text == "same") await yes;
                else Assert.Equal("Die Rückfrage gilt nicht mehr. Bitte noch einmal tippen.", (await Assert.ThrowsAsync<RemoteRefused>(() => yes)).Message);
            }
            Assert.Single(_saved);
            // One that is gone: the runner names it, instead of "tap again" for ever.
            File.Delete(script);
            var gone = (await Start(entry))!["ask"]!["token"]!.GetValue<string>();
            await Start(entry, extra: $$""","confirmed":true,"token":"{{gone}}" """);
            Assert.Equal(2, _saved.Count);
        }
        finally { File.Delete(script); }
    }

    [Fact]
    public async Task Every_row_asks_on_a_device_with_its_kind_and_a_pc_action_with_its_name()
    {
        // The page takes its words from these two (DeviceAsk.tsx), so a label from the profile is never the title.
        var cases = JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray();
        foreach (var row in StepTable.Rows.Where(r => !r.Needs.HasFlag(StepNeeds.PcOnly) && r.Kind is not ("wait" or "text")))
        {
            var step = new JsonObject { ["type"] = row.Kind, ["target"] = row.Target ?? cases.First(c => c!["type"]!.GetValue<string>() == row.Kind)!["target"]!.GetValue<string>(), ["confirm"] = true };
            JsonNode? value = row.Value switch { StepValue.None or StepValue.Screen or StepValue.DeviceName => null, StepValue.Percent or StepValue.Change or StepValue.SleepMinutes or StepValue.TimerMinutes or StepValue.ClipSeconds => 10, StepValue.Channel => "123456789012345678", _ => "on" };
            if (value != null) step["value"] = value;
            var ask = (await Start(step.ToJsonString()))!["ask"]!;
            Assert.Equal(row.Kind, ask["kind"]!.GetValue<string>());
            Assert.Equal(row.Kind == "power" ? row.Target : null, ask["action"]?.GetValue<string>());
            Assert.NotEmpty(ask["rows"]!.AsArray());
        }
        Assert.Empty(_saved);
    }

    [Fact]
    public async Task The_run_knows_which_device_it_is_for()
    {
        // The window asks before each step whether this device is still paired with these rights (RemoteDeviceStore.Holds) and
        // whether the way it came in by is still switched on (RemoteController.StaysOn).
        var caller = new Caller();
        await Start(Chain(Next), caller);
        Assert.Same(caller, Assert.Single(_callers));
        var window = Repository.ReadMainWindow();
        Assert.Contains("var way = _remote.StaysOn(caller.Listener);", window);
        Assert.Contains("RunStepsAsync(action, StepOrigin.Device, () => _remoteDevices.Holds(caller.Device) && way(), consent)", window);
    }

    [Fact]
    public async Task The_value_travels_with_the_step_and_nothing_else_does()
    {
        await Start("""{"type":"app","target":"","icon":"x","steps":[{"type":"volume","target":"output","value":40,"extra":"y"},{"type":"url","target":"https://example.com/","arguments":"dropped"}]}""");
        Assert.Equal("""{"id":"sc","label":"Geheim","type":"app","target":"","steps":[{"type":"volume","target":"output","value":40},{"type":"url","target":"https://example.com/"}]}""", _saved[0]);
        await Start("""{"type":"mic","target":"default","value":"off"}""");
        Assert.Equal("""{"id":"sc","label":"Geheim","type":"mic","target":"default","value":"off"}""", _saved[1]);
        // A step this version does not know: the whole entry stays, never half of it (NewerValues).
        Assert.Equal("Braucht ein neueres EmberDeck.", await Refused(Chain(Next, """{"type":"teleport","target":"x"}""")));
        Assert.Equal(PcOnly, await Refused(Chain("""{"type":"power","target":"lock"}""", Next)));
        Assert.Equal(2, _saved.Count);
    }

    [Fact]
    public void Every_kind_is_a_word_of_the_log()
    {
        var lines = new List<string>();
        var trail = new RemoteTrail((_, line) => lines.Add(line));
        foreach (var kind in StepTable.Rows.Select(r => r.Kind).Distinct()) trail.Launched(new Caller(), "shortcut.start", kind);
        Assert.DoesNotContain(lines, line => line.EndsWith("other", StringComparison.Ordinal));
    }
}

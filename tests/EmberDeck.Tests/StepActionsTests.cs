using System.Diagnostics;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>What each step does: the host command it runs with which arguments, or what it hands to Windows. Every way out
/// is recorded instead of taken: no program starts, no key is pressed, no sound, screen or account is touched.</summary>
public sealed class StepActionsTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.StepActions." + Guid.NewGuid().ToString("N"));
    private readonly List<string> _calls = [];
    private readonly List<ProcessStartInfo> _started = [];
    private readonly Dictionary<string, Func<JsonObject, JsonNode?>> _answers = [];
    private JsonObject _state = JsonNode.Parse("""
        { "dashboardDeviceName": "\\\\.\\DISPLAY2", "oledActive": false, "sleepTimer": { "active": false },
          "monitors": [ { "id": "MON-A", "deviceName": "\\\\.\\DISPLAY1", "primary": true }, { "id": "MON-P", "deviceName": "\\\\.\\DISPLAY2" } ] }
        """)!.AsObject();
    private JsonNode _audio = JsonNode.Parse("""
        { "devices": [
            { "id": "out-1", "name": "Speakers (Example)", "flow": "Render", "volume": 0.5, "mute": false, "active": true },
            { "id": "out-2", "name": "Headset (Example USB)", "flow": "Render", "volume": 0.3, "mute": false, "active": false },
            { "id": "mic-1", "name": "Desk (Example)", "flow": "Capture", "mute": false, "active": true, "communications": false },
            { "id": "mic-2", "name": "Headset mic (Example)", "flow": "Capture", "mute": true, "active": false, "communications": true } ], "sessions": [] }
        """)!;
    private JsonNode _profile = JsonNode.Parse("""
        { "layouts": { "standard": [ { "id": "p", "widgets": [
            { "id": "w-timer", "kind": "timer", "config": { "timerDnd": true } }, { "id": "w-sleep", "kind": "timer", "config": { "timerMode": "sleep" } } ] } ] },
          "settings": { "dnd": true, "audioProfiles": [ { "id": "p1", "name": "Headset", "output": { "id": "gone", "name": "USB DAC (unplugged)" } } ] } }
        """)!;
    private Func<string, bool> _package = _ => true;
    private bool _oled;
    private readonly Dictionary<string, string> _problems = [];

    public StepActionsTests() => Directory.CreateDirectory(_folder);
    public void Dispose() => Directory.Delete(_folder, true);

    private StepActions Actions(Lane? lane = null) => new(new StepServices
    {
        Host = (name, args) => { _calls.Add(name + " " + args.ToJsonString()); return Task.FromResult(_answers.TryGetValue(name, out var answer) ? answer(args) : true); },
        State = () => _state,
        Profile = () => _profile,
        Audio = () => Task.FromResult(_audio),
        AudioProfile = profile => { _calls.Add("audio.profile " + profile["name"]); return Task.FromResult(new AudioProfile.Result(0, ["USB DAC (unplugged)"], [], [])); },
        Keys = keys => { _calls.Add("keys " + keys); return Task.CompletedTask; },
        Type = text => { _calls.Add("type " + text); return Task.CompletedTask; },
        Start = _started.Add,
        Game = (id, origin) => { _calls.Add($"game {id} {origin}"); return Task.CompletedTask; },
        HaTurn = (entity, on) => { _calls.Add($"ha {entity} {on}"); return Task.CompletedTask; },
        Panel = action => _calls.Add("panel " + action), Theme = id => _calls.Add("theme " + id),
        PackageInstalled = id => Task.FromResult(_package(id)),
        GameTitle = id => id == "steam:4711" ? "Lantern Woods" : null,
        GameReady = async (id, origin) => { await Task.Yield(); if (_problems.TryGetValue("game " + origin, out var game)) throw new InvalidOperationException(game); },
        HaProblem = _problems.GetValueOrDefault, NotSetUp = _problems.GetValueOrDefault, OledActive = () => _oled,
        Hdr = lane ?? new Lane(),
        Capture = lane as IStepCapture ?? new StepNotThereYet(),
    });
    private static Step S(string json) => Step.Parse(JsonNode.Parse(json), tile: true);
    private async Task Run(string json, StepOrigin origin = StepOrigin.Panel)
    {
        var actions = Actions();
        await actions.CheckAsync(S(json), origin);
        await actions.RunAsync(S(json), origin, CancellationToken.None);
    }
    private async Task<string> Refused(string json, StepActions? actions = null) =>
        (await Assert.ThrowsAnyAsync<Exception>(() => (actions ?? Actions()).CheckAsync(S(json), StepOrigin.Panel))).Message;

    [Theory]
    [InlineData("""{"type":"media","target":"next"}""", """media.control {"action":"next"}""")]
    [InlineData("""{"type":"spotify","target":"spotify:playlist:abc"}""", """spotify.act {"action":"play","uri":"spotify:playlist:abc"}""")]
    [InlineData("""{"type":"volume","target":"output","value":40}""", """audio.set {"deviceId":"out-1","volume":0.4}""")]
    [InlineData("""{"type":"volume","target":"up","value":5}""", """audio.set {"deviceId":"out-1","volume":0.55}""")]
    [InlineData("""{"type":"volume","target":"down","value":50}""", """audio.set {"deviceId":"out-1","volume":0}""")]
    [InlineData("""{"type":"volume","target":"mute","value":"toggle"}""", """audio.set {"deviceId":"out-1","mute":true}""")]
    [InlineData("""{"type":"volume","target":"mute","value":"off"}""", """audio.set {"deviceId":"out-1","mute":false}""")]
    [InlineData("""{"type":"audiodevice","target":"out-2"}""", """audio.default {"deviceId":"out-2"}""")]
    [InlineData("""{"type":"audiodevice","target":"old-id","value":"Headset (Example USB)"}""", """audio.default {"deviceId":"out-2"}""")]
    [InlineData("""{"type":"sleeptimer","target":"start","value":45}""", """sleep.start {"mode":"time","minutes":45,"fade":60}""")]
    [InlineData("""{"type":"sleeptimer","target":"toggle","value":30}""", """sleep.start {"mode":"time","minutes":30,"fade":60}""")]
    [InlineData("""{"type":"sleeptimer","target":"stop"}""", "sleep.cancel {}")]
    [InlineData("""{"type":"brightness","target":"MON-A","value":40}""", """display.brightness {"id":"MON-A","value":40}""")]
    [InlineData("""{"type":"oled","target":"auto","value":"toggle"}""", """oled.toggle {"id":"MON-A","key":79,"exitOnInput":false}""")]
    [InlineData("""{"type":"dnd","target":"deck","value":"toggle"}""", "panel dnd")]
    [InlineData("""{"type":"dnd","target":"deck","value":"on"}""", """dnd.set {"on":true}""")]
    [InlineData("""{"type":"dnd","target":"deck","value":"off"}""", """dnd.set {"on":false}""")]
    [InlineData("""{"type":"power","target":"lock"}""", """power.action {"action":"lock"}""")]
    [InlineData("""{"type":"power","target":"displayoff"}""", """power.action {"action":"displayoff"}""")]
    [InlineData("""{"type":"view","target":"gaming"}""", "panel viewGaming")]
    [InlineData("""{"type":"view","target":"next"}""", "panel nextView")]
    [InlineData("""{"type":"theme","target":"preset:cats"}""", "theme preset:cats")]
    [InlineData("""{"type":"emberdeck","target":"toggle"}""", "window.toggle {}")]
    [InlineData("""{"type":"discord","target":"mute"}""", """discord.action {"action":"mute"}""")]
    [InlineData("""{"type":"discord","target":"join","value":"123456789012345678"}""", """discord.action {"action":"join","id":"123456789012345678"}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":"toggle"}""", """ha.toggle {"entity":"light.desk"}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":"on"}""", "ha light.desk True")]
    [InlineData("""{"type":"ha","target":"scene.movie","value":"on"}""", """ha.toggle {"entity":"scene.movie"}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":40}""", """ha.call {"entity":"light.desk","action":"brightness","value":40}""")]
    [InlineData("""{"type":"ha","target":"light.desk","value":0}""", """ha.call {"entity":"light.desk","action":"off"}""")]
    [InlineData("""{"type":"ha","target":"cover.blind","value":0}""", """ha.call {"entity":"cover.blind","action":"position","value":0}""")]
    [InlineData("""{"type":"hotkey","target":"CTRL+T"}""", "keys CTRL+T")]
    [InlineData("""{"type":"text","target":"Hallo"}""", "type Hallo")]
    [InlineData("""{"type":"game","target":"steam:4711"}""", "game steam:4711 Panel")]
    [InlineData("""{"type":"tool","target":"keyboard"}""", "system.keyboard {}")]
    public async Task A_step_is_the_command_that_exists_today(string json, string call)
    {
        await Run(json);
        Assert.Equal([call], _calls);
        Assert.Empty(_started);
    }

    /// <summary>With the audio state as AudioService builds it, not read from JSON: its volume is a float (0.36.0 stopped there).</summary>
    [Theory]
    [InlineData("""{"type":"volume","target":"output","value":40}""", "game|0.4|")]
    [InlineData("""{"type":"volume","target":"up","value":5}""", "game|0.55|")]
    [InlineData("""{"type":"volume","target":"down","value":10}""", "game|0.4|")]
    [InlineData("""{"type":"volume","target":"mute","value":"toggle"}""", "game||True")]
    public async Task The_volume_step_works_with_the_state_the_host_builds(string json, string change)
    {
        var windows = new FakeAudio(); windows.Device("game", active: true, volume: 0.5f);
        using var audio = new AudioService(windows, new FakeProcesses().Programs(), new ManualTime());
        _audio = audio.Read();
        await Run(json);
        audio.Set(JsonNode.Parse(Assert.Single(_calls)["audio.set ".Length..])!); // plain JSON, as MainWindow.Steps.cs hands it on
        Assert.Equal([change], windows.DeviceSets);
    }

    [Fact]
    public async Task The_microphone_step_covers_the_default_and_the_call_microphone()
    {
        // One open, one muted: "off" mutes the open one, "on" opens the muted one, switching over mutes both.
        await Run("""{"type":"mic","target":"default","value":"off"}""");
        await Run("""{"type":"mic","target":"default","value":"on"}""");
        await Run("""{"type":"mic","target":"default","value":"toggle"}""");
        Assert.Equal(["""audio.set {"deviceId":"mic-1","mute":true}""", """audio.set {"deviceId":"mic-2","mute":false}""", """audio.set {"deviceId":"mic-1","mute":true}"""], _calls);
        _audio = JsonNode.Parse("""{"devices":[]}""")!;
        Assert.Equal("Kein Mikrofon gefunden.", await Refused("""{"type":"mic","target":"default","value":"on"}"""));
        Assert.Equal("Kein Ausgabegerät gefunden.", await Refused("""{"type":"volume","target":"output","value":10}"""));
    }

    [Fact]
    public async Task On_and_off_do_nothing_where_it_is_so_already()
    {
        await Run("""{"type":"oled","target":"auto","value":"off"}""");
        // As it is right now, not as the state has it: that one follows up to two seconds later, and "on" would switch off.
        _oled = true;
        await Run("""{"type":"oled","target":"auto","value":"on"}""");
        Assert.Empty(_calls);
        await Run("""{"type":"oled","target":"auto","value":"off"}""");
        _state["sleepTimer"]!["active"] = true;
        await Run("""{"type":"sleeptimer","target":"toggle","value":30}""");
        Assert.Equal(["oled.toggle {}", "sleep.cancel {}"], _calls);
    }

    [Fact]
    public async Task Brightness_of_all_screens_goes_on_past_one_that_cannot_and_says_so()
    {
        _answers["display.brightness"] = args => args["id"]!.GetValue<string>() == "MON-A" ? throw new InvalidOperationException("Monitor ohne DDC/CI.") : 40;
        await Run("""{"type":"brightness","target":"all","value":40}""");
        Assert.Equal(2, _calls.Count);
        _answers["display.brightness"] = _ => throw new InvalidOperationException("Monitor ohne DDC/CI.");
        Assert.Equal("Monitor ohne DDC/CI.", (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("""{"type":"brightness","target":"all","value":40}"""))).Message);
        Assert.Equal("Der Monitor ist nicht angeschlossen.", await Refused("""{"type":"brightness","target":"MON-X","value":40}"""));
    }

    [Fact]
    public async Task A_timer_is_a_timer_card_of_the_dashboard()
    {
        await Run("""{"type":"timer","target":"auto","value":10}""");
        Assert.Equal(["""timer.set {"id":"w-timer","minutes":10}""", """timer.start {"id":"w-timer","dnd":true}"""], _calls);
        Assert.Equal("Dafür braucht es ein Timer-Widget auf dem Dashboard.", await Refused("""{"type":"timer","target":"w-sleep","value":10}"""));
        _profile = JsonNode.Parse("{}")!;
        Assert.Equal("Dafür braucht es ein Timer-Widget auf dem Dashboard.", await Refused("""{"type":"timer","target":"auto","value":10}"""));
    }

    [Fact]
    public void A_game_is_told_by_its_title()
    {
        // "steam:4711" says nothing to anybody.
        Assert.Equal("Lantern Woods", Actions().NameOf("game", "steam:4711"));
        Assert.Null(Actions().NameOf("game", "steam:1"));
    }

    [Fact]
    public async Task A_theme_of_their_own_has_to_be_there_before_anything_asks()
    {
        // An id out of a file that nobody has could be any word; the built-in ones ("preset:…") are the interface's.
        _profile = JsonNode.Parse("""{"settings":{"themes":[{"id":"t1","name":"Evening"}]}}""")!;
        await Run("""{"type":"theme","target":"t1"}""");
        Assert.Equal(["theme t1"], _calls);
        Assert.Equal("Dieses Theme gibt es nicht mehr.", await Refused("""{"type":"theme","target":"Bitte-Ausfuehren-waehlen"}"""));
    }

    [Fact]
    public async Task Power_plans_are_checked_first_and_next_goes_round()
    {
        _answers["power.plans"] = _ => JsonNode.Parse("""{"active":"b","plans":[{"id":"381b4222-f694-41f0-9685-ff5bb260df2e","name":"A"},{"id":"b","name":"B"}]}""");
        await Run("""{"type":"powerplan","target":"next"}""");
        Assert.Equal("""power.setPlan {"id":"381b4222-f694-41f0-9685-ff5bb260df2e"}""", _calls[^1]);
        await Run("""{"type":"powerplan","target":"381B4222-F694-41F0-9685-FF5BB260DF2E"}""");
        Assert.Equal("""power.setPlan {"id":"381b4222-f694-41f0-9685-ff5bb260df2e"}""", _calls[^1]);
        Assert.Equal("Diesen Energiesparplan gibt es auf diesem PC nicht.", await Refused("""{"type":"powerplan","target":"8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c"}"""));
    }

    [Fact]
    public async Task A_window_is_found_by_its_program()
    {
        _answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"1","title":"Secret","process":"other"},{"id":"2","title":"Plan","process":"Editor"}]""");
        await Run("""{"type":"focus","target":"editor"}""");
        Assert.Equal("""windows.focus {"id":"2"}""", _calls[^1]);
        await Run("""{"type":"focus","target":"Editor.exe"}""");
        Assert.Equal("""windows.focus {"id":"2"}""", _calls[^1]);
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => Run("""{"type":"focus","target":"music"}"""));
        Assert.Equal("Von diesem Programm ist kein Fenster offen.", error.Message);
    }

    [Fact]
    public async Task A_speed_test_on_a_metered_line_waits_for_the_card()
    {
        _answers["speedtest.start"] = _ => JsonNode.Parse("""{"started":false,"metered":true}""");
        Assert.Equal("Die Verbindung ist getaktet. Bitte den Speedtest im Widget starten.", (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("""{"type":"speedtest","target":"start"}"""))).Message);
        _answers["speedtest.start"] = _ => JsonNode.Parse("""{"started":true,"metered":false}""");
        await Run("""{"type":"speedtest","target":"start"}""", StepOrigin.Device);
        Assert.Equal("""speedtest.start {"confirmMetered":false,"source":"device"}""", _calls[^1]);
    }

    [Fact]
    public async Task A_player_that_refuses_is_a_failure()
    {
        _answers["media.control"] = _ => false;
        Assert.Equal("Der Player hat das nicht angenommen.", (await Assert.ThrowsAsync<InvalidOperationException>(() => Run("""{"type":"media","target":"next"}"""))).Message);
    }

    [Theory]
    [InlineData("lock")]
    [InlineData("hibernate")]
    [InlineData("shutdown")]
    [InlineData("displayoff")]
    public async Task A_pc_action_windows_refuses_is_a_failure(string action)
    {
        // For example hibernation that is switched off in Windows: the person said yes, and nothing happens.
        _answers["power.action"] = _ => false;
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => Run(new JsonObject { ["type"] = "power", ["target"] = action }.ToJsonString()));
        Assert.Equal("Windows hat das nicht ausgeführt.", error.Message);
        Assert.Contains("\"" + error.Message + "\":", Repository.Read("src/ui/src/locales/en-host.ts"));
    }

    [Fact]
    public async Task A_screen_whose_brightness_cannot_be_set_is_a_failure()
    {
        // The command answers null for a screen without DDC/CI (MonitorService.Brightness).
        _answers["display.brightness"] = _ => null;
        foreach (var target in new[] { "MON-A", "all" })
        {
            var error = await Assert.ThrowsAsync<InvalidOperationException>(() => Run(new JsonObject { ["type"] = "brightness", ["target"] = target, ["value"] = 40 }.ToJsonString()));
            Assert.Equal("Die Helligkeit dieses Bildschirms lässt sich nicht einstellen.", error.Message);
            Assert.Contains("\"" + error.Message + "\":", Repository.Read("src/ui/src/locales/en-host.ts"));
        }
        _answers["display.brightness"] = args => args["id"]!.GetValue<string>() == "MON-A" ? null : 40;
        await Run("""{"type":"brightness","target":"all","value":40}""");
    }

    private const string PortA = @"\\?\DISPLAY#ABC1234#5&1111&0&UID1#{x}", PortB = @"\\?\DISPLAY#ABC1234#5&2222&0&UID2#{x}", PortC = @"\\?\DISPLAY#ABC1234#5&3333&0&UID3#{x}";
    private static string On(string kind, string monitor, JsonNode value) => new JsonObject { ["type"] = kind, ["target"] = monitor, ["value"] = value }.ToJsonString();
    private static JsonObject Screen(string id, string device) => new() { ["id"] = id, ["deviceName"] = device };

    [Fact]
    public async Task A_screen_that_moved_to_another_port_is_still_the_saved_one()
    {
        _state["monitors"] = new JsonArray(Screen(PortB, @"\\.\DISPLAY1"), Screen("MON-P", @"\\.\DISPLAY2"));
        await Run(On("brightness", PortA, 40));
        await Run(On("oled", PortA, "on"));
        Assert.Equal([PortB, PortB], _calls.Select(c => JsonNode.Parse(c[(c.IndexOf(' ') + 1)..])!["id"]!.GetValue<string>()));
        // The screen the OLED tile saved likewise.
        _calls.Clear();
        _profile = new JsonObject { ["layouts"] = new JsonObject { ["standard"] = new JsonArray(new JsonObject { ["widgets"] = new JsonArray(new JsonObject { ["kind"] = "oled", ["config"] = new JsonObject { ["monitorId"] = PortA } }) }) } };
        await Run(On("oled", "auto", "on"));
        Assert.Contains(JsonValue.Create(PortB).ToJsonString(), Assert.Single(_calls));
        // HDR alone gets the saved id: the one that is there can be the twin of a screen that is off (StepHdrTests), so the
        // question does not name it either.
        var lane = new Lane();
        var actions = Actions(lane);
        await actions.CheckAsync(S(On("hdr", PortA, "on")), StepOrigin.Panel);
        await actions.RunAsync(S(On("hdr", PortA, "on")), StepOrigin.Panel, CancellationToken.None);
        Assert.Equal([PortA], lane.Asked);
        Assert.Equal([$"hdr {PortA} on"], lane.Did);
        Assert.Null(actions.NameOf("hdr", PortA));
        Assert.Equal("Monitor 1", actions.NameOf("hdr", PortB));
        Assert.Equal("Monitor 1", actions.NameOf("brightness", PortA));
    }

    [Fact]
    public async Task Of_two_screens_of_the_same_model_none_is_guessed()
    {
        _state["monitors"] = new JsonArray(Screen(PortB, @"\\.\DISPLAY1"), Screen(PortC, @"\\.\DISPLAY3"), Screen("MON-P", @"\\.\DISPLAY2"));
        Assert.Equal("Der Monitor ist nicht angeschlossen.", await Refused(On("brightness", PortA, 40)));
        Assert.Equal("OLED-Schutz: kein Zielmonitor.", await Refused(On("oled", PortA, "on")));
        // The exact one is taken, whatever else looks like it.
        await Run(On("brightness", PortC, 40));
        Assert.Contains("3333", Assert.Single(_calls));
    }

    [Fact]
    public async Task An_agent_gets_the_task_in_its_project_folder()
    {
        var json = new JsonObject { ["type"] = "claude", ["target"] = _folder, ["arguments"] = "Run the tests", ["value"] = "terminal" };
        await Run(json.ToJsonString());
        Assert.Equal("claude.launch " + new JsonObject { ["cwd"] = _folder, ["prompt"] = "Run the tests", ["terminal"] = true }.ToJsonString(), _calls[^1]);
        json["type"] = "codex"; json.Remove("value");
        await Run(json.ToJsonString());
        Assert.StartsWith("codex.start ", _calls[^1]);
        json["target"] = Path.Combine(_folder, "gone");
        Assert.Equal("Ordner nicht gefunden.", await Refused(json.ToJsonString()));
        // A network address is refused before Windows would sign in there.
        json["target"] = @"\\emberdeck-test.invalid\share";
        Assert.Contains("Netzwerkadressen", await Refused(json.ToJsonString()));
    }

    [Fact]
    public async Task Programs_files_and_folders_start_as_they_did()
    {
        var exe = Path.Combine(_folder, "tool.exe"); var text = Path.Combine(_folder, "plan.txt");
        File.WriteAllText(exe, ""); File.WriteAllText(text, "");
        await Run(new JsonObject { ["type"] = "app", ["target"] = exe, ["arguments"] = "--new" }.ToJsonString());
        Assert.Equal((exe, "--new", _folder, true), (_started[0].FileName, _started[0].Arguments, _started[0].WorkingDirectory, _started[0].UseShellExecute));
        await Run(new JsonObject { ["type"] = "file", ["target"] = text }.ToJsonString());
        Assert.Equal((text, ""), (_started[1].FileName, _started[1].Arguments));
        await Run(new JsonObject { ["type"] = "folder", ["target"] = _folder }.ToJsonString());
        Assert.Equal(_folder, _started[2].FileName);
        await Run("""{"type":"url","target":"https://example.com/a b"}""");
        Assert.Equal("https://example.com/a%20b", _started[3].FileName);
        Assert.Equal("Datei nicht gefunden. Bitte im Shortcut neu wählen.", await Refused(new JsonObject { ["type"] = "file", ["target"] = Path.Combine(_folder, "gone.txt") }.ToJsonString()));
        Assert.Contains("Netzwerkadressen", await Refused("""{"type":"file","target":"\\\\emberdeck-test.invalid\\share\\plan.txt"}"""));
        // The address of a network folder is not touched before the question: the check passes, whatever is there.
        await Actions().CheckAsync(S("""{"type":"folder","target":"\\\\emberdeck-test.invalid\\share"}"""), StepOrigin.Panel);
    }

    [Fact]
    public async Task An_installed_app_starts_by_its_id_through_explorer_only()
    {
        await Run("""{"type":"package","target":"Example.Notes_8wekyb3d8bbwe!App"}""");
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), _started[0].FileName);
        Assert.Equal(@"shell:AppsFolder\Example.Notes_8wekyb3d8bbwe!App", _started[0].Arguments);
        _package = _ => false;
        Assert.Equal("Diese App ist auf diesem PC nicht mehr installiert.", await Refused("""{"type":"package","target":"Example.Notes_8wekyb3d8bbwe!App"}"""));
    }

    [Fact]
    public async Task Windows_pages_and_tools_are_a_fixed_list_with_full_paths()
    {
        foreach (var row in StepTable.Rows.Where(r => r.Kind is "settings" or "tool" && r.Target != "keyboard"))
            await Run(new JsonObject { ["type"] = row.Kind, ["target"] = row.Target }.ToJsonString());
        Assert.Empty(_calls);
        Assert.Equal(StepTable.Rows.Count(r => r.Kind is "settings" or "tool") - 1, _started.Count);
        Assert.Equal(_started.Count, _started.Select(s => s.FileName + s.Arguments).Distinct().Count());
        Assert.All(_started, s => Assert.True(s.FileName.StartsWith("ms-settings:", StringComparison.Ordinal) || Path.IsPathFullyQualified(s.FileName) && File.Exists(s.FileName), s.FileName));
    }

    private const string Channel = "123456789012345678"; // invented

    [Fact]
    public void The_question_names_what_a_step_only_knows_by_its_id()
    {
        var actions = Actions();
        _state["audio"] = _audio.DeepClone();
        _state["powerPlan"] = JsonNode.Parse("""{"active":"b","plans":[{"id":"381b4222-f694-41f0-9685-ff5bb260df2e","name":"Ausbalanciert"}]}""");
        _profile["settings"]!["discordFavorites"] = JsonNode.Parse("""[{"id":"123456789012345678","name":"Lounge","guildName":"Demo-Server"}]""");
        Assert.Equal("Monitor 1", actions.NameOf("brightness", "MON-A"));
        Assert.Equal("Monitor 1", actions.NameOf("hdr", "MON-A"));
        Assert.Equal(Loc.T("Alle Bildschirme", "All screens"), actions.NameOf("hdr", "all"));
        Assert.Equal(Loc.T("Automatisch gewählt", "Chosen automatically"), actions.NameOf("oled", "auto"));
        Assert.Equal("Headset (Example USB)", actions.NameOf("audiodevice", "out-2"));
        Assert.Equal("Ausbalanciert", actions.NameOf("powerplan", "381B4222-F694-41F0-9685-FF5BB260DF2E"));
        Assert.Equal("Lounge (Demo-Server)", actions.NameOf("discord", Channel));
        Assert.Null(actions.NameOf("discord", Channel + "9"));
        Assert.Null(actions.NameOf("brightness", "MON-X"));
        Assert.Null(actions.NameOf("audiodevice", "gone"));
        // What is a name, an address or a path already stays as it is.
        Assert.Null(actions.NameOf("app", "all"));
    }

    [Fact]
    public async Task An_audio_profile_that_is_gone_stops_before_anything_and_missing_devices_are_named()
    {
        Assert.Equal("Dieses Audioprofil gibt es nicht mehr.", await Refused("""{"type":"audio","target":"gone"}"""));
        var missing = await Actions().RunAsync(S("""{"type":"audio","target":"p1"}"""), StepOrigin.Panel, CancellationToken.None);
        Assert.Equal(["USB DAC (unplugged)"], missing);
        Assert.Equal("Headset", Actions().NameOf("audio", "p1"));
        Assert.Null(Actions().NameOf("audio", "gone"));
    }

    [Theory]
    [InlineData("""{"type":"ha","target":"light.gone","value":"on"}""", "light.gone", StepOrigin.Panel)]
    [InlineData("""{"type":"game","target":"steam:0"}""", "game Panel", StepOrigin.Panel)]
    [InlineData("""{"type":"game","target":"steam:0"}""", "game Device", StepOrigin.Device)]
    [InlineData("""{"type":"spotify","target":"spotify:playlist:abc"}""", "spotify", StepOrigin.Panel)]
    [InlineData("""{"type":"discord","target":"mute"}""", "discord", StepOrigin.Panel)]
    [InlineData("""{"type":"claude","target":"FOLDER","arguments":"Run"}""", "claude", StepOrigin.Panel)]
    [InlineData("""{"type":"codex","target":"FOLDER","arguments":"Run"}""", "codex", StepOrigin.Panel)]
    [InlineData("""{"type":"oled","target":"MON-X","value":"on"}""", null, StepOrigin.Panel)]
    [InlineData("""{"type":"oled","target":"MON-X","value":"toggle"}""", null, StepOrigin.Panel)]
    public async Task What_is_known_beforehand_stops_a_chain_before_it_asks_or_runs(string step, string? problem, StepOrigin origin)
    {
        if (problem != null) _problems[problem] = "Geht hier nicht.";
        var asked = 0;
        var runner = new StepRunner(Actions(), new ForeignSteps(Path.Combine(_folder, "foreign.json")), (_, _, _) => { asked++; return new(true); }, () => false, (_, _) => Task.CompletedTask);
        var chain = new JsonObject { ["id"] = "s", ["steps"] = new JsonArray(JsonNode.Parse("""{"type":"hotkey","target":"CTRL+T"}"""), JsonNode.Parse(step.Replace("FOLDER", _folder.Replace(@"\", @"\\")))) };
        var error = await Assert.ThrowsAsync<StepFailedException>(() => runner.RunAsync(chain, origin, () => true));
        Assert.Equal(problem == null ? "OLED-Schutz: kein Zielmonitor." : "Geht hier nicht.", error.InnerException!.Message);
        Assert.StartsWith("Schritt 2 („", error.Message);
        Assert.Equal(0, asked);
        Assert.Empty(_calls);
    }

    [Fact]
    public void Discord_and_spotify_are_set_up_or_they_are_not()
    {
        // Stand-in credentials in memory; nothing asks Discord or Spotify.
        using var scope = new FakeScope();
        var config = Path.Combine(_folder, "spotify.json");
        using var spotify = new SpotifyService(config);
        Assert.Equal("Spotify ist nicht verbunden.", spotify.NotLinked);
        Assert.StartsWith("Discord-Anwendung in den Einstellungen", DiscordConnection.NotSetUp);
        File.WriteAllText(config, new JsonObject { ["clientId"] = new string('a', 32) }.ToJsonString());
        scope.Secrets["spotify-refresh"] = "placeholder";
        scope.Secrets["discord-id"] = "123456789012345678";
        Assert.Null(spotify.NotLinked);
        Assert.Null(DiscordConnection.NotSetUp);
    }

    [Fact]
    public async Task An_oled_cover_that_only_has_to_go_off_needs_no_monitor()
    {
        _oled = true;
        await Run("""{"type":"oled","target":"MON-X","value":"toggle"}""");
        await Run("""{"type":"oled","target":"MON-X","value":"off"}""");
        Assert.Equal(["oled.toggle {}", "oled.toggle {}"], _calls);
    }

    [Fact]
    public async Task A_game_from_a_device_is_started_as_one()
    {
        // Otherwise the game could ask on the PC, where nobody may be.
        await Run("""{"type":"game","target":"steam:4711"}""", StepOrigin.Device);
        Assert.Equal(["game steam:4711 Device"], _calls);
    }

    private sealed class Lane : IStepHdr, IStepCapture
    {
        public readonly List<string> Did = [], Asked = [];
        public string? Unavailable(string target, StepOrigin origin) => null;
        public Task CheckAsync(string monitor, string value) { Asked.Add(monitor); return monitor == "MON-X" ? throw new InvalidOperationException(StepHdr.NotThere) : Task.CompletedTask; }
        public Task SetAsync(string monitor, string value, Action still, CancellationToken cancel) { still(); Did.Add($"hdr {monitor} {value}"); return Task.CompletedTask; }
        public Task CaptureAsync(string what, string? screen, int? seconds, StepOrigin origin, CancellationToken cancel) { Did.Add($"capture {what} {screen ?? "-"} {seconds?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "-"} {origin}"); return Task.CompletedTask; }
    }

    [Fact]
    public async Task Capture_says_calmly_that_it_is_not_there_yet_and_runs_once_it_is()
    {
        foreach (var json in new[] { """{"type":"capture","target":"screenshot"}""", """{"type":"capture","target":"replay"}""" })
            Assert.Equal(StepTable.NotThereYet, await Refused(json));
        var lane = new Lane();
        await Actions(lane).RunAsync(S("""{"type":"capture","target":"replay"}"""), StepOrigin.Device, CancellationToken.None);
        await Actions(lane).RunAsync(S("""{"type":"capture","target":"screenshot","value":"screen:0123456789abcdef"}"""), StepOrigin.Panel, CancellationToken.None);
        await Actions(lane).RunAsync(S("""{"type":"capture","target":"replay","value":45}"""), StepOrigin.Panel, CancellationToken.None);
        Assert.Equal(["capture replay - - Device", "capture screenshot screen:0123456789abcdef - Panel", "capture replay - 45 Panel"], lane.Did);
    }

    [Fact]
    public async Task Hdr_is_looked_at_beforehand_and_asks_again_right_before_it_switches()
    {
        var lane = new Lane();
        var actions = Actions(lane);
        await actions.CheckAsync(S("""{"type":"hdr","target":"all","value":"toggle"}"""), StepOrigin.Panel);
        await actions.RunAsync(S("""{"type":"hdr","target":"all","value":"toggle"}"""), StepOrigin.Panel, CancellationToken.None);
        Assert.Equal(["hdr all toggle"], lane.Did);
        Assert.Equal(StepHdr.NotThere, await Refused("""{"type":"hdr","target":"MON-X","value":"on"}""", actions));
        await Assert.ThrowsAsync<TimeoutException>(() => actions.RunAsync(S("""{"type":"hdr","target":"all","value":"on"}"""), StepOrigin.Device, CancellationToken.None, () => throw new TimeoutException()));
        Assert.Single(lane.Did);
    }

    [Fact]
    public async Task Every_row_of_the_table_does_something()
    {
        // A row without a case in StepActions would only fail when somebody taps it. (Files, folders and audio devices need
        // something that is there: the tests above.)
        _answers["power.plans"] = _ => JsonNode.Parse("""{"active":"b","plans":[{"id":"381b4222-f694-41f0-9685-ff5bb260df2e","name":"A"}]}""");
        _answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"2","title":"Plan","process":"editor"},{"id":"3","title":"Plan","process":"Notizen \uD83D\uDCDD"}]""");
        var lane = new Lane();
        foreach (var node in JsonNode.Parse(Repository.Read("tests/step-cases.json"))!["valid"]!.AsArray().Where(n => n!["type"]!.GetValue<string>() is not ("wait" or "app" or "script" or "file" or "folder" or "audio" or "audiodevice")))
        {
            var before = _calls.Count + _started.Count + lane.Did.Count;
            await Actions(lane).RunAsync(Step.Parse(node), StepOrigin.Panel, CancellationToken.None);
            Assert.True(_calls.Count + _started.Count + lane.Did.Count > before || node!["value"]?.ToString() is "on" or "off", node!.ToJsonString());
        }
    }

    [Fact]
    public void Text_is_typed_as_characters_with_enter_for_a_line_break()
    {
        var keys = LauncherService.TextSequence("Ä\r\n😀");
        // Each character down and up; the line break is the Enter key; an emoji is its two halves.
        Assert.Equal([((ushort)0, 'Ä', false), ((ushort)0, 'Ä', true), ((ushort)0x0D, '\0', false), ((ushort)0x0D, '\0', true)], keys.Take(4));
        Assert.Equal(["\uD83D", "\uD83D", "\uDE00", "\uDE00"], keys.Skip(4).Select(k => k.Character.ToString()));
        // Only a line break is Enter: these two look like nothing and would run a line in a terminal.
        Assert.DoesNotContain(LauncherService.TextSequence("dir\u2028x\u2029"), k => k.Key == 0x0D);
    }
}

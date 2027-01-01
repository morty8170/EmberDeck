using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>"PC-Steuerung" on the phone (RemoteCommands.PcControl.cs, lane L8a of the Android app plan): brightness, "Nicht
/// stören", power plan, OLED protection, kitchen timer and window switcher, each change only with the device's right
/// "PC-Steuerung", only for a widget on its dashboard, never while Windows is locked, and with a notice on the PC naming
/// the device. Monitor ids and window handles reach the device only as handles; window titles only with the data area
/// "Fenster".</summary>
public sealed class RemoteCommandsPcControlTests
{
    [Fact]
    public void The_pc_control_part_is_pinned_with_tier_data_area_and_right()
    {
        // Every command this part adds is pinned here. Reads go to every device (data areas decide), changes need the right.
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes, Grant Grant)>(StringComparer.Ordinal)
        {
            ["display.list"] = (RemoteTier.View, RemoteScopes.None, Grant.None),
            ["timer.read"] = (RemoteTier.View, RemoteScopes.None, Grant.None),
            // Asks for the right itself (RemoteCommandsCaptureTests).
            ["capture.read"] = (RemoteTier.View, RemoteScopes.None, Grant.None),
            ["capture.shot"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["capture.clip"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
        ["capture.replay"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["windows.list"] = (RemoteTier.View, RemoteScopes.Windows, Grant.None),
            ["display.brightness"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["display.hdr"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["dnd.set"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["oled.toggle"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            // Its state comes with the data area System (powerPlan), so does the change.
            ["power.setPlan"] = (RemoteTier.Control, RemoteScopes.System, Grant.PcControl),
            ["timer.dismiss"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["timer.extend"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["timer.pause"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["timer.reset"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["timer.set"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["timer.start"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
            ["windows.focus"] = (RemoteTier.Control, RemoteScopes.Windows, Grant.PcControl),
        };
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.PcControlNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        // Moving windows between monitors stays on the PC (nothing to gain from a phone); so do the panel's own timer
        // hand-over and the plan list (a device reads the plans from its state).
        Assert.DoesNotContain("windows.move", RemoteCommandTable.Names);
        Assert.DoesNotContain("timer.adopt", RemoteCommandTable.Names);
        Assert.DoesNotContain("power.plans", RemoteCommandTable.Names);
    }

    [Fact]
    public void Knows_the_pc_controls_tiles_of_the_interface()
    {
        // A widget without its own choice has the interface's default tiles; the tiles a device may use are the interface's.
        var types = Repository.Read("src/ui/src/types.ts");
        var defaults = System.Text.RegularExpressions.Regex.Match(types, @"defaultControlTiles: ControlTile\[\] = \[([^\]]*)\]").Groups[1].Value;
        Assert.Equal(RemoteCommandTable.DefaultControlTiles.Order(StringComparer.Ordinal),
            System.Text.RegularExpressions.Regex.Matches(defaults, "\"([a-z]+)\"").Select(m => m.Groups[1].Value).Order(StringComparer.Ordinal));
        var all = System.Text.RegularExpressions.Regex.Match(types, @"export const controlTiles = \[([^\]]*)\] as const").Groups[1].Value;
        foreach (var tile in new[] { "brightness", "oled", "dnd", "powerplan" }) Assert.Contains($"\"{tile}\"", all);
    }

    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [
          { "id": "p1", "name": "Start", "widgets": [
            { "id": "w-controls", "kind": "controls", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "controlTiles": ["volume", "brightness", "oled", "dnd", "powerplan"] } },
            { "id": "w-controls-small", "kind": "controls", "x": 3, "y": 0, "w": 3, "h": 2, "config": { "controlTiles": ["volume", "mic"] } },
            { "id": "w-controls-default", "kind": "controls", "x": 6, "y": 0, "w": 3, "h": 2, "config": {} },
            { "id": "w-oled", "kind": "oled", "x": 0, "y": 2, "w": 2, "h": 2, "config": { "monitorId": "MON-B", "hotkey": 27, "exitOnInput": true } },
            { "id": "w-dnd", "kind": "dnd", "x": 2, "y": 2, "w": 2, "h": 2, "config": {} },
            { "id": "w-plan", "kind": "powerplan", "x": 4, "y": 2, "w": 2, "h": 2, "config": {} },
            { "id": "w-timer", "kind": "timer", "x": 6, "y": 2, "w": 2, "h": 2, "config": { "timerDnd": true } },
            { "id": "w-sleep", "kind": "timer", "x": 8, "y": 2, "w": 2, "h": 2, "config": { "timerMode": "sleep" } },
            { "id": "w-windows", "kind": "windows", "x": 0, "y": 4, "w": 4, "h": 3, "config": {} },
            { "id": "w-hdr", "kind": "hdr", "x": 6, "y": 4, "w": 4, "h": 2, "config": {} },
            { "id": "w-hidden-timer", "kind": "timer", "x": 4, "y": 4, "w": 2, "h": 2, "config": {} }
          ] }
        ]
      },
      "deviceLayouts": [ { "id": "auto-1", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w-hidden-timer"] },
        { "id": "clock-only", "name": "Uhr", "form": "phone", "mode": "custom", "autoViews": false, "pages": [ { "id": "c1", "name": "Uhr", "widgets": [
          { "id": "w-clock", "kind": "clock", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] } ] } ],
      "settings": { "language": "de", "dnd": false }
    }
    """;

    private const string MonitorA = @"\\?\DISPLAY#AAA0001#5&1a2b3c&0&UID1#{e6f07b5f-ee97-4a90-b076-33f57bf4eaa7}";
    private const string MonitorB = "MON-B";

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes = RemoteScopes.Default, bool pcControl = true, string? layoutId = "auto-1", string device = "d1") : IRemoteCaller
    {
        public string SessionId => "s-" + device;
        public RemoteDevice Device { get; } = new(device, "Demo-Pixel", "phone", tier, scopes, false, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { PcControl = pcControl };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
        /// <summary>The session ended: the device left, or its rights were changed on the PC.</summary>
        public bool Gone { get; set; }
    }

    /// <summary>A host table with every remote command; each records its call and answers true or a set answer.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonObject, object?>> Answers = [];
        /// <summary>What the table reported as changed (the device's id and fixed words), each with the host's calls made so
        /// far (the report comes first).</summary>
        public readonly List<string> Reports = [];
        /// <summary>The reports of PC actions: never for "PC-Steuerung".</summary>
        public readonly List<string> PcActionReports = [];
        public bool Locked;
        /// <summary>What the PC says about HDR now (HdrScreens.ReadAsync), and how often it was asked.</summary>
        public string HdrState = $$"""
            [{"id":"MON-B","state":"blocked","reason":"windows","place":"left","number":2},
             {"id":{{System.Text.Json.JsonSerializer.Serialize(MonitorA)}},"state":"off","busy":true,"place":"middle","number":1,"main":true},
             {"id":"MON-P","state":"unsupported","place":"right","number":3,"deck":true}]
            """;
        public int HdrReads;
        /// <summary>The PC's HDR service in place of the recorded answers.</summary>
        public HdrService? Hdr;
        public JsonNode? Profile = JsonNode.Parse(ProfileJson);
        public JsonObject State = JsonNode.Parse($$"""
            {"oledActive":false,"dashboardDeviceName":"\\\\.\\DISPLAY3","deckMonitor":"MON-P",
             "monitors":[{"id":{{System.Text.Json.JsonSerializer.Serialize(MonitorA)}},"deviceName":"\\\\.\\DISPLAY1","primary":true},
                         {"id":"MON-B","deviceName":"\\\\.\\DISPLAY2","primary":false},
                         {"id":"MON-P","deviceName":"\\\\.\\DISPLAY3","primary":false}]}
            """)!.AsObject();

        public RemoteCommandTable Table()
        {
            var table = new BridgeCommands();
            foreach (var name in RemoteCommandTable.Names)
                table.Add(name, args =>
                {
                    Calls.Add((name, (JsonObject)args.DeepClone()));
                    return Answers.TryGetValue(name, out var answer) ? answer((JsonObject)args) : true;
                });
            return RemoteCommandTable.Build(table, () => Profile, new RemoteHostHooks
            {
                Snapshot = () => State,
                ImageBase = _ => "/m/CAP",
                Demand = (_, _, _) => { },
                Spectrum = (_, _) => { },
                Ping = (_, _) => { },
                Watch = (_, _) => { },
                SessionLocked = () => Locked,
                Session = () => Locked ? SessionPresence.LockedHere: SessionPresence.Unlocked,
                Hdr = () => { HdrReads++; return Task.FromResult(JsonNode.Parse(HdrState)!.AsArray()); },
                SwitchHdr = async (id, on, still) =>
                {
                    if (Hdr != null) return (await Hdr.SetAsync(id, on, still)).ToJson();
                    var args = new JsonObject { ["id"] = id, ["on"] = on };
                    Calls.Add(("display.hdr", args));
                    return Answers["display.hdr"](args) as JsonNode;
                },
                PcAction = (caller, action) => PcActionReports.Add(action),
                PcControl = (caller, what) => Reports.Add($"{caller.Device.Id}|{what}|{Calls.Count}"),
            });
        }

        public (string Name, JsonObject Args) Only(string name) => Assert.Single(Calls, c => c.Name == name);
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();
    private static async Task<RemoteRefused> Refused(RemoteCommandTable table, IRemoteCaller caller, string method, string args = "{}") =>
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)));
    private const string PcOnly = "Nur am PC möglich.";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";
    private const string LockedText = "Der PC ist gesperrt.";
    private static string? Str(JsonNode? node) => node?.GetValue<string>();

    /// <summary>The monitors as this device's session knows them (display.list), by label.</summary>
    private static async Task<Dictionary<string, JsonObject>> Displays(RemoteCommandTable table, IRemoteCaller caller)
    {
        var answer = (await table.RunAsync(caller, "display.list", A("""{"widget":"w-controls"}""")))!.AsObject();
        return answer["monitors"]!.AsArray().Select(m => m!.AsObject()).ToDictionary(m => Str(m["label"])!);
    }

    [Fact]
    public async Task Displays_reach_a_device_as_handles_with_plain_labels()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.View, pcControl: false);
        var answer = (await table.RunAsync(phone, "display.list", A("""{"widget":"w-oled"}""")))!.AsObject();
        var text = answer.ToJsonString();
        Assert.DoesNotContain("DISPLAY#", text);
        Assert.DoesNotContain("MON-B", text);
        Assert.DoesNotContain("DISPLAY3", text);
        var monitors = answer["monitors"]!.AsArray().Select(m => m!.AsObject()).ToList();
        Assert.Equal(["Monitor 1", "Monitor 2", "Monitor 3"], monitors.Select(m => Str(m["label"])));
        Assert.Equal([true, false, false], monitors.Select(m => m["primary"]!.GetValue<bool>()));
        // The monitor EmberDeck itself is on, and the one this OLED widget covers (its saved monitor).
        Assert.Equal([false, false, true], monitors.Select(m => m["panel"]!.GetValue<bool>()));
        Assert.Equal(Str(monitors[1]["id"]), Str(answer["oledTarget"]));
        Assert.False(answer["oledActive"]!.GetValue<bool>());
        Assert.All(monitors, m => Assert.StartsWith("h", Str(m["id"])));
        // Without an OLED widget named: no target. Another device's session: other handles.
        Assert.Null((await table.RunAsync(phone, "display.list", A("{}")))!["oledTarget"]);
        var other = new Caller(RemoteTier.View, device: "d2");
        Assert.NotEqual(Str(monitors[0]["id"]), Str((await table.RunAsync(other, "display.list", A("{}")))!["monitors"]![0]!["id"]));
        // Only for a dashboard with PC controls or OLED protection, whatever the device may do (this one has no automatic
        // views either; their OLED card: RemoteDeviceViewsTests).
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Launch })
            Assert.Equal(NotGranted, (await Refused(table, new Caller(tier, RemoteScopes.All, layoutId: "clock-only"), "display.list")).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task Hdr_of_the_screens_reaches_a_device_with_the_right_as_words_and_handles()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        const string ask = """{"widget":"w-hdr","hdr":true}""";
        var answer = (await table.RunAsync(phone, "display.list", A(ask)))!.AsObject();
        // The order they stand in, where each one stands and how it is: nothing else, no name, model or id of Windows.
        var screens = answer["monitors"]!.AsArray().Select(m => m!.AsObject()).ToList();
        Assert.All(screens, s => Assert.StartsWith("h", Str(s["id"])));
        foreach (var screen in screens) screen.Remove("id");
        Assert.Equal(["""{"label":"Monitor 2","primary":false,"panel":false,"hdr":"blocked","reason":"windows","place":"left","number":2}""",
            """{"label":"Monitor 1","primary":true,"panel":false,"hdr":"off","busy":true,"place":"middle","number":1,"main":true}""",
            """{"label":"Monitor 3","primary":false,"panel":true,"hdr":"unsupported","place":"right","number":3}"""], screens.Select(s => s.ToJsonString()));
        foreach (var name in new[] { "MON-", "DISPLAY#", "DISPLAY3" }) Assert.DoesNotContain(name, answer.ToJsonString());
        // Asked for every time, never taken from the state.
        await table.RunAsync(phone, "display.list", A(ask));
        Assert.Equal(2, host.HdrReads);
        Assert.Empty(host.Calls);
        // Without the right or the level "Bedienen", and for a widget that is no HDR card of this dashboard: nothing is read.
        foreach (var caller in new[] { new Caller(RemoteTier.Control, pcControl: false), new Caller(RemoteTier.View), new Caller(RemoteTier.Launch, RemoteScopes.All, layoutId: "clock-only") })
            Assert.Equal(NotGranted, (await Refused(table, caller, "display.list", ask)).Message);
        foreach (var other in new[] { """{"widget":"w-controls","hdr":true}""", """{"widget":"w-oled","hdr":true}""", """{"hdr":true}""" })
            Assert.Equal(NotGranted, (await Refused(table, phone, "display.list", other)).Message);
        Assert.Equal(2, host.HdrReads);
        // Whoever does not ask for it gets the list as before, without a word about HDR.
        Assert.DoesNotContain("hdr", (await table.RunAsync(phone, "display.list", A("""{"widget":"w-controls"}""")))!.ToJsonString());
    }

    [Fact]
    public async Task Hdr_is_switched_only_with_the_right_and_only_by_a_handle_of_this_session()
    {
        var host = new Host();
        host.Answers["display.hdr"] = args => new HdrScreen(Str(args["id"])!, args["on"]!.GetValue<bool>() ? HdrState.On : HdrState.Off).ToJson();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var id = Str((await table.RunAsync(phone, "display.list", A("""{"widget":"w-hdr","hdr":true}""")))!["monitors"]![1]!["id"])!;
        string Tap(bool on, string widget = "w-hdr") => $$"""{"widget":"{{widget}}","id":"{{id}}","on":{{(on ? "true" : "false")}}}""";
        foreach (var caller in new[] { new Caller(RemoteTier.Control, pcControl: false), new Caller(RemoteTier.View), new Caller(RemoteTier.Launch, pcControl: false) })
            Assert.Equal(NotGranted, (await Refused(table, caller, "display.hdr", Tap(true))).Message);
        // Any other widget of the dashboard, one that is not there, and none.
        foreach (var widget in new[] { "w-controls", "w-oled", "w-none" }) Assert.Equal(NotGranted, (await Refused(table, phone, "display.hdr", Tap(true, widget))).Message);
        Assert.Equal(NotGranted, (await Refused(table, phone, "display.hdr", $$"""{"id":"{{id}}","on":true}""")).Message);
        // An id of Windows, another session's handle, and no clear "on" or "off": invalid, never guessed.
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(new Caller(RemoteTier.Control, device: "d2"), "display.hdr", A(Tap(true))));
        foreach (var bad in new[] { """{"widget":"w-hdr","id":"MON-B","on":true}""", """{"widget":"w-hdr","on":true}""", $$"""{"widget":"w-hdr","id":"{{id}}"}""",
            $$"""{"widget":"w-hdr","id":"{{id}}","on":"true"}""", $$"""{"widget":"w-hdr","id":"{{id}}","on":1}""", $$"""{"widget":"w-hdr","id":"{{id}}","on":null}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "display.hdr", A(bad)));
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // With it: the host gets the screen's own id, the device its handle back, and each switch is reported by fixed words.
        Assert.Equal($$"""{"state":"on","id":"{{id}}"}""", (await table.RunAsync(phone, "display.hdr", A(Tap(true))))!.ToJsonString());
        Assert.Equal((MonitorA, true), (Str(host.Only("display.hdr").Args["id"]), host.Calls[0].Args["on"]!.GetValue<bool>()));
        await table.RunAsync(phone, "display.hdr", A(Tap(false)));
        Assert.Equal(["d1|hdr on|0", "d1|hdr off|1"], host.Reports);
    }

    /// <summary>The owner's desk: the large main screen, the panel beside it, the deck in a window or full screen on the large one. The phone's
    /// "Monitor 1" switches the large screen, "Monitor 2" the panel, and nothing else is ever called the main one.</summary>
    [Theory] [InlineData(false)] [InlineData(true)]
    public async Task The_monitor_a_phone_names_is_the_one_that_is_switched(bool fullscreen)
    {
        MonitorInfo big = new(@"\\?\DISPLAY#BIG0001#1#{x}", @"\\.\DISPLAY4", true, 0, 0, 3440, 1440, Number: 1), panel = new(@"\\?\DISPLAY#PAN0002#2#{x}", @"\\.\DISPLAY2", false, 3440, 0, 1540, 720);
        MonitorInfo[] all = [panel, big];
        var hdr = new HdrService(new Both(all));
        await hdr.ReadAsync();
        var deck = DeckScope.TakenScreen(hidden: false, fullscreen, panelMissing: false, windowScreen: big.Id);
        var host = new Host { HdrState = HdrScreens.View(all, deck, hdr.State)!.ToJsonString(), State = new JsonObject { ["monitors"] = JsonOptions.Node(all), ["dashboardDeviceName"] = big.DeviceName, ["deckMonitor"] = deck } };
        host.Answers["display.hdr"] = args => new HdrScreen(Str(args["id"])!, HdrState.On).ToJson();
        var (table, phone) = (host.Table(), new Caller(RemoteTier.Control));
        var screens = (await table.RunAsync(phone, "display.list", A("""{"widget":"w-hdr","hdr":true}""")))!["monitors"]!.AsArray();
        Assert.Equal([("Monitor 1", 1, true, fullscreen), ("Monitor 2", 2, false, false)], screens.Select(s => (Str(s!["label"])!, s["number"]!.GetValue<int>(), s["primary"]!.GetValue<bool>(), s["panel"]!.GetValue<bool>())));
        foreach (var (screen, real) in screens.Zip([big, panel]))
        {
            await table.RunAsync(phone, "display.hdr", A($$"""{"widget":"w-hdr","id":"{{Str(screen!["id"])}}","on":true}"""));
            Assert.Equal(real.Id, Str(host.Calls[^1].Args["id"]));
        }
        // The brightness of the PC controls: the same names, and the main monitor first unless the deck fills it.
        var plain = (await table.RunAsync(phone, "display.list", A("""{"widget":"w-controls"}""")))!["monitors"]!.AsArray();
        Assert.Equal([("Monitor 1", true, fullscreen), ("Monitor 2", false, false)], plain.Select(s => (Str(s!["label"])!, s["primary"]!.GetValue<bool>(), s["panel"]!.GetValue<bool>())).Order());
    }
    private sealed class Both(MonitorInfo[] screens) : IDisplayColor
    {
        public DisplayColors Read() => new([.. screens.Select(s => new DisplayColor(s.Id, HdrState.Off))]);
        public int Set(string id, bool on) => throw new InvalidOperationException("No screen is switched here.");
    }

    /// <summary>Two screens with the same picture; never switched.</summary>
    private sealed class Mirrored : IDisplayColor
    {
        public DisplayColors Read() => new([new(MonitorA, HdrState.Mirrored)]);
        public int Set(string id, bool on) => throw new InvalidOperationException("No screen is switched here.");
    }

    [Fact]
    public async Task A_device_reads_the_sentence_why_hdr_was_not_switched()
    {
        var host = new Host();
        // The real service refuses before it would ask a screen to switch.
        host.Hdr = new HdrService(new Mirrored());
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var id = Str((await table.RunAsync(phone, "display.list", A("""{"widget":"w-hdr","hdr":true}""")))!["monitors"]![1]!["id"]);
        var error = await Assert.ThrowsAsync<HdrException>(() => table.RunAsync(phone, "display.hdr", A($$"""{"widget":"w-hdr","id":"{{id}}","on":true}""")));
        Assert.Equal("HDR geht nicht, solange zwei Bildschirme dasselbe Bild zeigen.", CommandErrors.Describe(error, "display.hdr"));
    }

    /// <summary>Two screens in memory; a switch stays until the test lets go.</summary>
    private sealed class HeldScreens : IDisplayColor
    {
        public readonly ManualResetEventSlim Started = new(), Go = new();
        public readonly List<string> Sent = [];
        private HdrState _a = HdrState.Off, _b = HdrState.Off;
        public DisplayColors Read() => new([new(MonitorA, _a), new(MonitorB, _b)]);
        public int Set(string id, bool on)
        {
            lock (Sent) Sent.Add(id);
            Started.Set();
            Go.Wait(TimeSpan.FromSeconds(20));
            if (id == MonitorA) _a = on ? HdrState.On : HdrState.Off; else _b = on ? HdrState.On : HdrState.Off;
            return 0;
        }
    }

    [Theory]
    [InlineData(true, LockedText)]
    [InlineData(false, NotGranted)]
    public async Task A_tap_on_hdr_that_waits_is_not_sent_once_windows_is_locked_or_the_device_lost_its_session(bool locked, string sentence)
    {
        var screens = new HeldScreens();
        var host = new Host { Hdr = new HdrService(screens, _ => Task.CompletedTask) };
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var monitors = (await table.RunAsync(phone, "display.list", A("""{"widget":"w-hdr","hdr":true}""")))!["monitors"]!;
        Task<JsonNode?> Tap(int screen) => table.RunAsync(phone, "display.hdr", A($$"""{"widget":"w-hdr","id":"{{Str(monitors[screen]!["id"])}}","on":true}"""));
        var first = Tap(1);
        Assert.True(screens.Started.Wait(TimeSpan.FromSeconds(20)));
        var second = Tap(0);
        if (locked) host.Locked = true; else phone.Gone = true;
        screens.Go.Set();
        await first.WaitAsync(TimeSpan.FromSeconds(20));
        Assert.Equal(sentence, (await Assert.ThrowsAsync<RemoteRefused>(() => second.WaitAsync(TimeSpan.FromSeconds(20)))).Message);
        Assert.Equal([MonitorA], screens.Sent);
    }

    [Fact]
    public async Task BrightnessNeedsPcControl()
    {
        var host = new Host();
        host.Answers["display.brightness"] = args => args["value"] is null ? 40 : args["value"]!.GetValue<uint>();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var main = Str((await Displays(table, phone))["Monitor 1"]["id"])!;
        // Without the right, with "Nur ansehen", or the right but "Nur ansehen": not granted, nothing reaches the host.
        foreach (var caller in new[] { new Caller(RemoteTier.Control, pcControl: false), new Caller(RemoteTier.View, pcControl: true), new Caller(RemoteTier.Launch, pcControl: false) })
            Assert.Equal(NotGranted, (await Refused(table, caller, "display.brightness", $$"""{"widget":"w-controls","id":"{{main}}","value":50}""")).Message);
        Assert.Empty(host.Calls);
        // With it: the handle becomes the monitor's own id; reading changes nothing and is not reported.
        Assert.Equal(40, (await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{main}}"}""")))!.GetValue<int>());
        Assert.Equal(MonitorA, Str(host.Only("display.brightness").Args["id"]));
        Assert.Empty(host.Reports);
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{main}}","value":55.4}"""));
        Assert.Equal(55u, host.Calls[^1].Args["value"]!.GetValue<uint>());
        Assert.Equal(["d1|brightness|1"], host.Reports);
        // A real id, a value outside 0–100, no id: an invalid request.
        foreach (var bad in new[] { $$"""{"widget":"w-controls","id":"{{MonitorB}}","value":50}""", $$"""{"widget":"w-controls","id":"{{main}}","value":101}""",
            $$"""{"widget":"w-controls","id":"{{main}}","value":-1}""", """{"widget":"w-controls","value":50}""" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "display.brightness", A(bad)));
        // Another session's handle means nothing.
        var stranger = new Caller(RemoteTier.Control, device: "d2");
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(stranger, "display.brightness", A($$"""{"widget":"w-controls","id":"{{main}}","value":50}""")));
        // Only with a brightness tile on the device's dashboard.
        Assert.Equal(NotGranted, (await Refused(table, phone, "display.brightness", $$"""{"widget":"w-controls-small","id":"{{main}}","value":50}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, phone, "display.brightness", $$"""{"id":"{{main}}","value":50}""")).Message);
    }

    [Fact]
    public async Task OledToggleWorksFromDevice()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        // The OLED widget's own saved monitor, emergency key and "end on input", whatever the device sends besides the widget.
        await table.RunAsync(phone, "oled.toggle", A("""{"widget":"w-oled","id":"MON-P","key":1,"exitOnInput":false}"""));
        var call = host.Only("oled.toggle").Args;
        Assert.Equal(MonitorB, Str(call["id"]));
        Assert.Equal(27u, call["key"]!.GetValue<uint>());
        Assert.True(call["exitOnInput"]!.GetValue<bool>());
        Assert.Equal(["d1|oled on|0"], host.Reports);
        // The PC controls' tile: no saved monitor, the only one besides EmberDeck's own would be taken – here there are two.
        await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(phone, "oled.toggle", A("""{"widget":"w-controls"}""")));
        host.State["monitors"]!.AsArray().RemoveAt(0);
        await table.RunAsync(phone, "oled.toggle", A("""{"widget":"w-controls-default"}"""));
        Assert.Equal(MonitorB, Str(host.Calls[^1].Args["id"]));
        Assert.Equal(79u, host.Calls[^1].Args["key"]!.GetValue<uint>());
        Assert.False(host.Calls[^1].Args["exitOnInput"]!.GetValue<bool>());
        // While the cover is on, the same touch takes it off again.
        host.State["oledActive"] = true;
        await table.RunAsync(phone, "oled.toggle", A("""{"widget":"w-oled"}"""));
        Assert.Empty(host.Calls[^1].Args);
        // Every switch of the cover is reported (no quiet time: each one is its own action).
        Assert.Equal(["d1|oled on|0", "d1|oled on|1", "d1|oled off|2"], host.Reports);
        Assert.Empty(host.PcActionReports);
        // Not on the device's dashboard, or a tile it does not have: not granted; without the right likewise.
        Assert.Equal(NotGranted, (await Refused(table, phone, "oled.toggle", """{"widget":"w-controls-small"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, phone, "oled.toggle", """{"widget":"w-gone"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, pcControl: false), "oled.toggle", """{"widget":"w-oled"}""")).Message);
    }

    [Fact]
    public async Task Do_not_disturb_and_the_power_plan_change_from_the_device()
    {
        var host = new Host();
        host.Answers["power.setPlan"] = args => JsonNode.Parse($$"""
            {"active":"{{Str(args["id"])}}","plans":[{"id":"381b4222-f694-41f0-9685-ff5bb260df2e","name":"Ausbalanciert","builtIn":true},{"id":"custom-plan","name":"Leise","builtIn":false}],"error":null}
            """);
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        Assert.True((await table.RunAsync(phone, "dnd.set", A("""{"widget":"w-dnd","on":true}""")))!.GetValue<bool>());
        Assert.True(host.Only("dnd.set").Args["on"]!.GetValue<bool>());
        await table.RunAsync(phone, "dnd.set", A("""{"widget":"w-controls","on":false}"""));
        Assert.False(host.Calls[^1].Args["on"]!.GetValue<bool>());
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "dnd.set", A("""{"widget":"w-dnd"}""")));
        Assert.Equal(NotGranted, (await Refused(table, phone, "dnd.set", """{"widget":"w-controls-small","on":true}""")).Message);
        // The power plan: a handle of the session's state (the projection hands those out), back as handles.
        var plan = phone.Handles.Handle(RemoteHandles.PowerPlan, "custom-plan");
        var answer = (await table.RunAsync(phone, "power.setPlan", A($$"""{"widget":"w-plan","id":"{{plan}}"}""")))!.AsObject();
        Assert.Equal("custom-plan", Str(host.Only("power.setPlan").Args["id"]));
        Assert.Equal(plan, Str(answer["active"]));
        Assert.DoesNotContain("381b4222", answer.ToJsonString());
        Assert.Equal(["Ausbalanciert", "Leise"], answer["plans"]!.AsArray().Select(p => Str(p!["name"])));
        await table.RunAsync(phone, "power.setPlan", A($$"""{"widget":"w-controls","id":"{{plan}}"}"""));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "power.setPlan", A("""{"widget":"w-plan","id":"custom-plan"}""")));
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, RemoteScopes.Default & ~RemoteScopes.System), "power.setPlan", $$"""{"widget":"w-plan","id":"{{plan}}"}""")).Message);
        // Every switch is reported.
        Assert.Equal(["d1|dnd on|0", "d1|dnd off|1", "d1|power plan|2", "d1|power plan|3"], host.Reports);
    }

    [Fact]
    public async Task TimerRingsOnPcWhenStartedFromDevice()
    {
        var host = new Host();
        var clock = DateTimeOffset.UnixEpoch.AddDays(20000);
        using var kitchen = new TimerService(() => clock, schedule: false);
        var finished = new List<TimerService.Finish>();
        kitchen.Finished += finished.Add;
        host.Answers["timer.read"] = _ => kitchen.Read();
        host.Answers["timer.start"] = args => kitchen.Start(Str(args["id"])!, args["dnd"]!.GetValue<bool>(), dndOn: false);
        host.Answers["timer.set"] = args => kitchen.Set(Str(args["id"])!, args["minutes"]!.GetValue<double>());
        host.Answers["timer.extend"] = args => kitchen.Extend(Str(args["id"])!, args["minutes"]!.GetValue<double>());
        host.Answers["timer.pause"] = args => kitchen.Pause(Str(args["id"])!);
        host.Answers["timer.reset"] = args => kitchen.Reset(Str(args["id"])!);
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        await table.RunAsync(phone, "timer.set", A("""{"widget":"w-timer","minutes":5}"""));
        // The device names the widget only; "Nicht stören" comes from the widget's saved setting on the PC.
        var started = (await table.RunAsync(phone, "timer.start", A("""{"widget":"w-timer","id":"w-other","dnd":false}""")))!.AsObject();
        Assert.Equal("w-timer", Str(host.Only("timer.start").Args["id"]));
        Assert.True(host.Only("timer.start").Args["dnd"]!.GetValue<bool>());
        // Never the PC's "Nicht stören" from the device: the host takes its saved one.
        Assert.False(host.Only("timer.start").Args.ContainsKey("dndOn"));
        Assert.Equal(clock.AddMinutes(5).ToUnixTimeMilliseconds(), started["timers"]!["w-timer"]!["end"]!.GetValue<long>());
        clock = clock.AddMinutes(5).AddSeconds(1);
        kitchen.Check();
        // It rings on the PC as it always did (the host's notice, TimerService.Notice).
        Assert.Equal("w-timer", Assert.Single(finished).Id);
        // The device reads the timers of its own dashboard only, with the moment it rang.
        await table.RunAsync(new Caller(RemoteTier.Control), "timer.start", A("""{"widget":"w-timer"}"""));
        var read = (await table.RunAsync(new Caller(RemoteTier.View, pcControl: false), "timer.read", A("{}")))!.AsObject();
        Assert.Equal(["w-timer"], read["timers"]!.AsObject().Select(t => t.Key));
        Assert.NotNull(read["timers"]!["w-timer"]!["rang"]);
        Assert.NotNull(read["now"]);
        // A timer on its own pages a device may look at without the right; the one of the Development page not (RemoteDeviceViewsTests).
        kitchen.Start(TimerService.FocusId, false, false);
        read = (await table.RunAsync(new Caller(RemoteTier.View, pcControl: false), "timer.read", A("{}")))!.AsObject();
        Assert.Equal(["w-timer"], read["timers"]!.AsObject().Select(t => t.Key));
        kitchen.Start("w-hidden-timer", false, false);
        read = (await table.RunAsync(phone, "timer.read", A("{}")))!.AsObject();
        Assert.False(read["timers"]!.AsObject().ContainsKey("w-hidden-timer"));
        // A sleep timer, a hidden timer, nothing at all: not granted; a minute count outside its bounds: invalid.
        foreach (var widget in new[] { "w-sleep", "w-hidden-timer", "w-gone" })
            Assert.Equal(NotGranted, (await Refused(table, phone, "timer.start", $$"""{"widget":"{{widget}}"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "timer.set", A("""{"widget":"w-timer","minutes":0}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "timer.extend", A("""{"widget":"w-timer","minutes":"1"}""")));
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, pcControl: false), "timer.pause", """{"widget":"w-timer"}""")).Message);
        await table.RunAsync(phone, "timer.extend", A("""{"widget":"w-timer","minutes":1}"""));
        await table.RunAsync(phone, "timer.pause", A("""{"widget":"w-timer"}"""));
        await table.RunAsync(phone, "timer.reset", A("""{"widget":"w-timer"}"""));
        Assert.Equal(["timer.set", "timer.start", "timer.start", "timer.read", "timer.read", "timer.read", "timer.extend", "timer.pause", "timer.reset"], host.Calls.Select(c => c.Name));
        // Every change of the timer is reported as what happened.
        Assert.Equal(["d1|timer.set|0", "d1|timer.start|1", "d1|timer.start|2", "d1|timer.extend|6",
            "d1|timer.pause|7", "d1|timer.reset|8"], host.Reports);
    }

    /// <summary>The Standby page of a device names the timers that run on the PC, also those on none of its pages: when each
    /// ends and how long it is, nothing else, and only with the data area "Meldungen".</summary>
    [Fact]
    public async Task RunningTimersForStandbyNeedTheNoticesAreaAndNameNothing()
    {
        var host = new Host();
        var clock = DateTimeOffset.UnixEpoch.AddDays(20000);
        using var kitchen = new TimerService(() => clock, schedule: false);
        host.Answers["timer.read"] = _ => kitchen.Read();
        var table = host.Table();
        kitchen.SetSeconds("w-hidden-timer", 600);
        kitchen.Start("w-hidden-timer", wantsDnd: true, dndOn: false);
        kitchen.SetSeconds("w-timer", 90);
        kitchen.Start("w-timer", false, false);
        // One that stands and one that is paused do not run.
        kitchen.SetSeconds("w-other", 30);
        kitchen.Start("w-paused", false, false);
        kitchen.Pause("w-paused");
        const string ask = """{"widget":"view-notifications","running":true}""";
        var device = new Caller(RemoteTier.View, RemoteScopes.Default | RemoteScopes.Notifications, pcControl: false);
        var answer = (await table.RunAsync(device, "timer.read", A(ask)))!.AsObject();
        var now = clock.ToUnixTimeMilliseconds();
        Assert.Equal($$"""{"now":{{now}},"timers":{},"running":[{"end":{{now + 90_000}},"duration":90},{"end":{{now + 600_000}},"duration":600}]}""", answer.ToJsonString());
        // The ones that end first, a few of them.
        for (var i = 0; i < 20; i++) kitchen.Start("w-more-" + i, false, false);
        answer = (await table.RunAsync(device, "timer.read", A(ask)))!.AsObject();
        Assert.Equal(RemoteCommandTable.MaxRunningTimers, answer["running"]!.AsArray().Count);
        Assert.Equal(90, answer["running"]![0]!["duration"]!.GetValue<int>());
        // Every right but that data area is not enough, and without "running" it stays with the device's own timers.
        var everythingElse = new Caller(RemoteTier.Launch, RemoteScopes.All & ~RemoteScopes.Notifications);
        Assert.Equal(NotGranted, (await Refused(table, everythingElse, "timer.read", ask)).Message);
        var own = (await table.RunAsync(everythingElse, "timer.read", A("{}")))!.AsObject();
        Assert.Equal(["w-timer"], own["timers"]!.AsObject().Select(t => t.Key));
        Assert.False(own.ContainsKey("running"));
        // Looking changes nothing and is not reported.
        Assert.Empty(host.Reports);
    }

    [Fact]
    public async Task OwnLengthInSecondsAndEndingTheRepeatingAlarmFromDevice()
    {
        var host = new Host();
        var clock = DateTimeOffset.UnixEpoch.AddDays(20000);
        using var kitchen = new TimerService(() => clock, schedule: false);
        host.Answers["timer.set"] = args => args.ContainsKey("seconds") ? kitchen.SetSeconds(Str(args["id"])!, args["seconds"]!.GetValue<int>()) : kitchen.Set(Str(args["id"])!, args["minutes"]!.GetValue<double>());
        host.Answers["timer.dismiss"] = args => { kitchen.Dismiss(Str(args["id"])!); return kitchen.Read([Str(args["id"])!]); };
        host.Answers["timer.read"] = _ => kitchen.Read();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        // An own length: whole seconds from 1 second to a day, the host's arguments carry "seconds" (no minutes).
        var answer = (await table.RunAsync(phone, "timer.set", A("""{"widget":"w-timer","seconds":90}""")))!.AsObject();
        Assert.Equal(90, answer["timers"]!["w-timer"]!["duration"]!.GetValue<int>());
        Assert.Equal(90, host.Only("timer.set").Args["seconds"]!.GetValue<int>());
        Assert.False(host.Only("timer.set").Args.ContainsKey("minutes"));
        await table.RunAsync(phone, "timer.set", A("""{"widget":"w-timer","seconds":130}"""));
        // The device reads the last own lengths with the timer (the newest first), plain numbers only.
        var read = (await table.RunAsync(phone, "timer.read", A("{}")))!.AsObject();
        Assert.Equal([130, 90], read["timers"]!["w-timer"]!["recent"]!.AsArray().Select(s => s!.GetValue<int>()));
        Assert.Null(read["timers"]!["w-timer"]!["ringing"]);
        foreach (var bad in new[] { "0", "-5", "86401", "1.5", "\"60\"" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "timer.set", A($$"""{"widget":"w-timer","seconds":{{bad}}}""")));
        // The repeating alarm: the device sees since when it rings and can end it (with the right), everyone sees it end.
        Assert.True(kitchen.Ring("w-timer"));
        read = (await table.RunAsync(phone, "timer.read", A("{}")))!.AsObject();
        Assert.NotNull(read["timers"]!["w-timer"]!["ringing"]);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, pcControl: false), "timer.dismiss", """{"widget":"w-timer"}""")).Message);
        Assert.True(kitchen.IsRinging);
        var ended = (await table.RunAsync(phone, "timer.dismiss", A("""{"widget":"w-timer"}""")))!.AsObject();
        Assert.Null(ended["timers"]!["w-timer"]!["ringing"]);
        Assert.False(kitchen.IsRinging);
        Assert.Contains("d1|timer.set|0", host.Reports);
        Assert.Contains(host.Reports, report => report.StartsWith("d1|timer.dismiss|", StringComparison.Ordinal));
    }

    [Fact]
    public async Task WindowTitlesOnlyWithWindowsScope()
    {
        var host = new Host();
        host.Answers["windows.list"] = _ => JsonNode.Parse("""
            [{"id":"132456","title":"Bericht – Editor","process":"notepad","minimized":false,"icon":"https://icons.emberdeck.local/abc123","app":"Editor","path":"C:\\Programme"},
             {"id":"99","title":"Musik","process":"player","minimized":true,"icon":null},
             {"id":"77","title":"Pfad","process":"x","minimized":false,"icon":"C:\\Program Files\\x.exe"}]
            """);
        var table = host.Table();
        // Without the data area "Fenster" no title leaves the PC, whatever the device's rights.
        foreach (var caller in new[] { new Caller(RemoteTier.Launch), new Caller(RemoteTier.View, RemoteScopes.Default) })
            Assert.Equal(NotGranted, (await Refused(table, caller, "windows.list")).Message);
        Assert.Empty(host.Calls);
        // With it: titles, program names, the icon under the session's picture path – and handles, never window ids.
        var viewer = new Caller(RemoteTier.View, RemoteScopes.Default | RemoteScopes.Windows, pcControl: false);
        var list = (await table.RunAsync(viewer, "windows.list", A("{}")))!.AsArray().Select(w => w!.AsObject()).ToList();
        Assert.Equal(["Bericht – Editor", "Musik", "Pfad"], list.Select(w => Str(w["title"])));
        Assert.Equal(["notepad", "player", "x"], list.Select(w => Str(w["process"])));
        // The name of a Store app for people comes along, nothing else that the PC might add.
        Assert.Equal(["Editor", null, null], list.Select(w => Str(w["app"])));
        Assert.All(list, w => Assert.False(w.ContainsKey("path")));
        Assert.Equal([false, true, false], list.Select(w => w["minimized"]!.GetValue<bool>()));
        Assert.Equal("/m/CAP/icons/abc123", Str(list[0]["icon"]));
        Assert.Null(list[1]["icon"]);
        Assert.Null(list[2]["icon"]);
        Assert.All(list, w => Assert.StartsWith("h", Str(w["id"])));
        Assert.DoesNotContain(list, w => w.ToJsonString().Contains("132456", StringComparison.Ordinal));
        // Only for a window switcher on the device's dashboard, whatever its data areas.
        host.Calls.Clear();
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.View, RemoteScopes.All, pcControl: false, layoutId: "clock-only"), "windows.list")).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task WindowFocusByHandleOnly()
    {
        var host = new Host();
        host.Answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"132456","title":"Editor","process":"notepad","minimized":false,"icon":null}]""");
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows);
        var handle = Str((await table.RunAsync(phone, "windows.list", A("{}")))![0]!["id"])!;
        await table.RunAsync(phone, "windows.focus", A($$"""{"widget":"w-windows","id":"{{handle}}"}"""));
        Assert.Equal("132456", Str(host.Only("windows.focus").Args["id"]));
        // The report never names the window (its title is the device's business only with the data area).
        Assert.Equal(["d1|window to front|1"], host.Reports);
        // A window id itself, a handle of another kind, another session's handle: an invalid request.
        var monitor = Str((await Displays(table, phone))["Monitor 1"]["id"]);
        foreach (var id in new[] { "132456", monitor })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(phone, "windows.focus", A($$"""{"widget":"w-windows","id":"{{id}}"}""")));
        var stranger = new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows, device: "d2");
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(stranger, "windows.focus", A($$"""{"widget":"w-windows","id":"{{handle}}"}""")));
        // Without the right, the data area or a window switcher on its dashboard: not granted; moving stays on the PC.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows, pcControl: false), "windows.focus", $$"""{"widget":"w-windows","id":"{{handle}}"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control), "windows.focus", $$"""{"widget":"w-windows","id":"{{handle}}"}""")).Message);
        Assert.Equal(NotGranted, (await Refused(table, phone, "windows.focus", $$"""{"widget":"w-controls","id":"{{handle}}"}""")).Message);
        Assert.Equal(PcOnly, (await Refused(table, phone, "windows.move", $$"""{"id":"{{handle}}","monitorId":"{{monitor}}"}""")).Message);
        Assert.Single(host.Calls, c => c.Name == "windows.focus");
    }

    [Fact]
    public async Task NothingWhileLockedExceptLock()
    {
        var host = new Host();
        host.Answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"5","title":"Editor","process":"notepad","minimized":false,"icon":null}]""");
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows);
        var monitor = Str((await Displays(table, phone))["Monitor 1"]["id"]);
        var window = Str((await table.RunAsync(phone, "windows.list", A("{}")))![0]!["id"]);
        var plan = phone.Handles.Handle(RemoteHandles.PowerPlan, "custom-plan");
        host.Calls.Clear();
        host.Locked = true;
        foreach (var (method, args) in new[]
        {
            ("display.brightness", $$"""{"widget":"w-controls","id":"{{monitor}}","value":20}"""), ("oled.toggle", """{"widget":"w-oled"}"""),
            ("dnd.set", """{"widget":"w-dnd","on":true}"""), ("power.setPlan", $$"""{"widget":"w-plan","id":"{{plan}}"}"""),
            ("timer.start", """{"widget":"w-timer"}"""), ("timer.pause", """{"widget":"w-timer"}"""), ("timer.reset", """{"widget":"w-timer"}"""),
            ("timer.set", """{"widget":"w-timer","minutes":5}"""), ("timer.extend", """{"widget":"w-timer","minutes":1}"""),
            ("timer.set", """{"widget":"w-timer","seconds":90}"""), ("timer.dismiss", """{"widget":"w-timer"}"""),
            ("windows.focus", $$"""{"widget":"w-windows","id":"{{window}}"}"""), ("display.hdr", $$"""{"widget":"w-hdr","id":"{{monitor}}","on":true}"""),
        })
            Assert.Equal(LockedText, (await Refused(table, phone, method, args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // Looking changes nothing on the PC: reads still answer.
        await table.RunAsync(phone, "timer.read", A("{}"));
        await table.RunAsync(phone, "display.list", A("{}"));
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}"}"""));
        Assert.Equal(["timer.read", "display.brightness"], host.Calls.Select(c => c.Name));
        // Locking itself stays what a device with "PC-Aktionen" may do at a locked PC (core, R42).
        Assert.True(RemoteCommandTable.PcActionAllowed("lock", SessionPresence.LockedHere));
    }

    [Fact]
    public async Task A_continuous_input_is_reported_once_per_device_and_target_for_a_while()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var displays = await Displays(table, phone);
        string Monitor(string label) => Str(displays[label]["id"])!;
        string Set(string label, int value) => $$"""{"widget":"w-controls","id":"{{Monitor(label)}}","value":{{value}}}""";
        // A slider: five values for one monitor are one report; another monitor is a change of its own.
        for (var i = 0; i < 5; i++) await table.RunAsync(phone, "display.brightness", A(Set("Monitor 1", i * 10)));
        await table.RunAsync(phone, "display.brightness", A(Set("Monitor 2", 30)));
        await table.RunAsync(phone, "display.brightness", A(Set("Monitor 1", 60)));
        // "+1 Minute" tapped three times: one report for that timer.
        for (var i = 0; i < 3; i++) await table.RunAsync(phone, "timer.extend", A("""{"widget":"w-timer","minutes":1}"""));
        // Another device has its own.
        var tablet = new Caller(RemoteTier.Control, device: "d2");
        var other = Str((await Displays(table, tablet))["Monitor 1"]["id"]);
        await table.RunAsync(tablet, "display.brightness", A($$"""{"widget":"w-controls","id":"{{other}}","value":10}"""));
        Assert.Equal(["d1|brightness|0", "d1|brightness|5", "d1|timer.extend|7", "d2|brightness|10"], host.Reports);
        Assert.Equal(TimeSpan.FromSeconds(30), RemoteCommandTable.ContinuousQuiet);
    }

    [Fact]
    public async Task Single_changes_are_always_reported_and_a_failed_change_does_not_quiet_the_next()
    {
        var host = new Host();
        var failing = true;
        host.Answers["display.brightness"] = args => failing && args["value"] is not null ? throw new InvalidOperationException("Der Monitor antwortet nicht.") : 50;
        host.Answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"5","title":"Editor","process":"notepad","minimized":false,"icon":null}]""");
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows);
        var monitor = Str((await Displays(table, phone))["Monitor 1"]["id"]);
        // The monitor did not take it: the next value is reported again (only a change that went through counts).
        await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":20}""")));
        failing = false;
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":30}"""));
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":40}"""));
        Assert.Equal(["d1|brightness|0", "d1|brightness|1"], host.Reports);
        // OLED, the power plan, a window to the front and "Nicht stören" are single actions: each one is reported.
        host.Reports.Clear();
        var window = Str((await table.RunAsync(phone, "windows.list", A("{}")))![0]!["id"]);
        var plan = phone.Handles.Handle(RemoteHandles.PowerPlan, "custom-plan");
        for (var i = 0; i < 2; i++)
        {
            await table.RunAsync(phone, "oled.toggle", A("""{"widget":"w-oled"}"""));
            await table.RunAsync(phone, "power.setPlan", A($$"""{"widget":"w-plan","id":"{{plan}}"}"""));
            await table.RunAsync(phone, "windows.focus", A($$"""{"widget":"w-windows","id":"{{window}}"}"""));
            await table.RunAsync(phone, "dnd.set", A("""{"widget":"w-dnd","on":true}"""));
            await table.RunAsync(phone, "timer.start", A("""{"widget":"w-timer"}"""));
        }
        Assert.Equal(10, host.Reports.Count);
    }
}

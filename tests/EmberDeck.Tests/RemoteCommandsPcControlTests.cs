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
            ["windows.list"] = (RemoteTier.View, RemoteScopes.Windows, Grant.None),
            ["display.brightness"] = (RemoteTier.Control, RemoteScopes.None, Grant.PcControl),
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
            { "id": "w-hidden-timer", "kind": "timer", "x": 4, "y": 4, "w": 2, "h": 2, "config": {} }
          ] }
        ]
      },
      "deviceLayouts": [ { "id": "auto-1", "name": "Handy", "form": "phone", "mode": "auto", "hidden": ["w-hidden-timer"] },
        { "id": "clock-only", "name": "Uhr", "form": "phone", "mode": "custom", "pages": [ { "id": "c1", "name": "Uhr", "widgets": [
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
    }

    /// <summary>A host table with every remote command; each records its call and answers true or a set answer.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonObject, object?>> Answers = [];
        /// <summary>The notices "PC-Steuerung vom Gerät" on the PC, each with the host's calls made so far (the notice comes
        /// first).</summary>
        public readonly List<string> Notices = [];
        /// <summary>The PC actions' notices ("PC-Aktion vom Gerät"): never for "PC-Steuerung".</summary>
        public readonly List<string> PcActionNotices = [];
        public bool Locked;
        public JsonNode? Profile = JsonNode.Parse(ProfileJson);
        public JsonObject State = JsonNode.Parse($$"""
            {"oledActive":false,"dashboardDeviceName":"\\\\.\\DISPLAY3",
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
                PcAction = (caller, action) => PcActionNotices.Add(action),
                PcControl = (caller, what) => Notices.Add($"{caller.Device.Name}|{what}|{Calls.Count}"),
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
    // The notices in the host's language (Loc: the profile's, or Windows' display language in a test run).
    private static string Brightness => Loc.T("Helligkeit", "Brightness");
    private static string OledOn => Loc.T("OLED-Schutz ein", "OLED protection on");
    private static string OledOff => Loc.T("OLED-Schutz aus", "OLED protection off");
    private static string DndOn => Loc.T("Nicht stören ein", "Do not disturb on");
    private static string DndOff => Loc.T("Nicht stören aus", "Do not disturb off");
    private static string Plan => Loc.T("Energiesparplan", "Power plan");
    private static string TimerStarted => Loc.T("Küchentimer gestartet", "Kitchen timer started");
    private static string TimerPaused => Loc.T("Küchentimer angehalten", "Kitchen timer paused");
    private static string TimerReset => Loc.T("Küchentimer zurückgesetzt", "Kitchen timer reset");
    private static string TimerFive => Loc.T("Küchentimer auf 5 Minuten", "Kitchen timer set to 5 minutes");
    private static string TimerExtended => Loc.T("Küchentimer verlängert", "Kitchen timer extended");
    private static string Window => Loc.T("Fenster nach vorne", "Window to the front");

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
        Assert.Equal(["Display 1", "Display 2", "Display 3"], monitors.Select(m => Str(m["label"])));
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
        // Only for a dashboard with PC controls or OLED protection, whatever the device may do.
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Launch })
            Assert.Equal(NotGranted, (await Refused(table, new Caller(tier, RemoteScopes.All, layoutId: "clock-only"), "display.list")).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task BrightnessNeedsPcControl()
    {
        var host = new Host();
        host.Answers["display.brightness"] = args => args["value"] is null ? 40 : args["value"]!.GetValue<uint>();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var main = Str((await Displays(table, phone))["Display 1"]["id"])!;
        // Without the right, with "Nur ansehen", or the right but "Nur ansehen": not granted, nothing reaches the host.
        foreach (var caller in new[] { new Caller(RemoteTier.Control, pcControl: false), new Caller(RemoteTier.View, pcControl: true), new Caller(RemoteTier.Launch, pcControl: false) })
            Assert.Equal(NotGranted, (await Refused(table, caller, "display.brightness", $$"""{"widget":"w-controls","id":"{{main}}","value":50}""")).Message);
        Assert.Empty(host.Calls);
        // With it: the handle becomes the monitor's own id; reading changes nothing and tells nobody.
        Assert.Equal(40, (await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{main}}"}""")))!.GetValue<int>());
        Assert.Equal(MonitorA, Str(host.Only("display.brightness").Args["id"]));
        Assert.Empty(host.Notices);
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{main}}","value":55.4}"""));
        Assert.Equal(55u, host.Calls[^1].Args["value"]!.GetValue<uint>());
        Assert.Equal([$"Demo-Pixel|{Brightness}|1"], host.Notices);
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
        Assert.Equal([$"Demo-Pixel|{OledOn}|0"], host.Notices);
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
        // Every switch of the cover tells the PC (no quiet time: each one is its own action).
        Assert.Equal([$"Demo-Pixel|{OledOn}|0", $"Demo-Pixel|{OledOn}|1", $"Demo-Pixel|{OledOff}|2"], host.Notices);
        Assert.Empty(host.PcActionNotices);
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
        // Every switch tells the PC, in plain words (no quotation marks of its own: the notice puts them around it).
        Assert.Equal([$"Demo-Pixel|{DndOn}|0", $"Demo-Pixel|{DndOff}|1", $"Demo-Pixel|{Plan}|2", $"Demo-Pixel|{Plan}|3"], host.Notices);
        Assert.DoesNotContain(host.Notices, notice => notice.Contains('„') || notice.Contains('“'));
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
        Assert.Equal(["timer.set", "timer.start", "timer.start", "timer.read", "timer.read", "timer.extend", "timer.pause", "timer.reset"], host.Calls.Select(c => c.Name));
        // Every change of the timer tells the PC what happened.
        Assert.Equal([$"Demo-Pixel|{TimerFive}|0", $"Demo-Pixel|{TimerStarted}|1", $"Demo-Pixel|{TimerStarted}|2", $"Demo-Pixel|{TimerExtended}|5",
            $"Demo-Pixel|{TimerPaused}|6", $"Demo-Pixel|{TimerReset}|7"], host.Notices);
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
        // Seconds are told to the PC as a clock, in plain words.
        Assert.Contains($"Demo-Pixel|{Loc.T("Küchentimer auf 1:30", "Kitchen timer set to 1:30")}|0", host.Notices);
        Assert.Contains(host.Notices, notice => notice.StartsWith($"Demo-Pixel|{Loc.T("Küchentimer-Alarm beendet", "Kitchen timer alarm ended")}|", StringComparison.Ordinal));
    }

    [Fact]
    public async Task WindowTitlesOnlyWithWindowsScope()
    {
        var host = new Host();
        host.Answers["windows.list"] = _ => JsonNode.Parse("""
            [{"id":"132456","title":"Bericht – Editor","process":"notepad","minimized":false,"icon":"https://icons.emberdeck.local/abc123"},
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
        // The notice never names the window (its title is the device's business only with the data area).
        Assert.Equal([$"Demo-Pixel|{Window}|1"], host.Notices);
        // A window id itself, a handle of another kind, another session's handle: an invalid request.
        var monitor = Str((await Displays(table, phone))["Display 1"]["id"]);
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
        var monitor = Str((await Displays(table, phone))["Display 1"]["id"]);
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
            ("windows.focus", $$"""{"widget":"w-windows","id":"{{window}}"}"""),
        })
            Assert.Equal(LockedText, (await Refused(table, phone, method, args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Notices);
        // Looking changes nothing on the PC: reads still answer.
        await table.RunAsync(phone, "timer.read", A("{}"));
        await table.RunAsync(phone, "display.list", A("{}"));
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}"}"""));
        Assert.Equal(["timer.read", "display.brightness"], host.Calls.Select(c => c.Name));
        // Locking itself stays what a device with "PC-Aktionen" may do at a locked PC (core, R42).
        Assert.True(RemoteCommandTable.PcActionAllowed("lock", SessionPresence.LockedHere));
    }

    [Fact]
    public async Task A_continuous_input_notifies_once_per_device_and_target_for_a_while()
    {
        var host = new Host();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control);
        var displays = await Displays(table, phone);
        string Monitor(string label) => Str(displays[label]["id"])!;
        string Set(string label, int value) => $$"""{"widget":"w-controls","id":"{{Monitor(label)}}","value":{{value}}}""";
        // A slider: five values for one monitor are one notice; another monitor is a change of its own.
        for (var i = 0; i < 5; i++) await table.RunAsync(phone, "display.brightness", A(Set("Display 1", i * 10)));
        await table.RunAsync(phone, "display.brightness", A(Set("Display 2", 30)));
        await table.RunAsync(phone, "display.brightness", A(Set("Display 1", 60)));
        // "+1 Minute" tapped three times: one notice for that timer.
        for (var i = 0; i < 3; i++) await table.RunAsync(phone, "timer.extend", A("""{"widget":"w-timer","minutes":1}"""));
        // Another device is told about on its own.
        var tablet = new Caller(RemoteTier.Control, device: "d2");
        var other = Str((await Displays(table, tablet))["Display 1"]["id"]);
        await table.RunAsync(tablet, "display.brightness", A($$"""{"widget":"w-controls","id":"{{other}}","value":10}"""));
        Assert.Equal([$"Demo-Pixel|{Brightness}|0", $"Demo-Pixel|{Brightness}|5", $"Demo-Pixel|{TimerExtended}|7", $"Demo-Pixel|{Brightness}|10"], host.Notices);
        Assert.Equal(TimeSpan.FromSeconds(30), RemoteCommandTable.PcControlNoticeQuiet);
    }

    [Fact]
    public async Task Single_changes_always_notify_and_a_failed_change_does_not_quiet_the_next()
    {
        var host = new Host();
        var failing = true;
        host.Answers["display.brightness"] = args => failing && args["value"] is not null ? throw new InvalidOperationException("Der Monitor antwortet nicht.") : 50;
        host.Answers["windows.list"] = _ => JsonNode.Parse("""[{"id":"5","title":"Editor","process":"notepad","minimized":false,"icon":null}]""");
        var table = host.Table();
        var phone = new Caller(RemoteTier.Control, RemoteScopes.Default | RemoteScopes.Windows);
        var monitor = Str((await Displays(table, phone))["Display 1"]["id"]);
        // The monitor did not take it: the next value tells the PC again (only a change that went through counts).
        await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":20}""")));
        failing = false;
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":30}"""));
        await table.RunAsync(phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{monitor}}","value":40}"""));
        Assert.Equal([$"Demo-Pixel|{Brightness}|0", $"Demo-Pixel|{Brightness}|1"], host.Notices);
        // OLED, the power plan, a window to the front and "Nicht stören" are single actions: each one is told.
        host.Notices.Clear();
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
        Assert.Equal(10, host.Notices.Count);
    }
}

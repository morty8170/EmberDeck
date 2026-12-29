using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What a phone or tablet does on the PC leaves exactly one line in the log, with the beginning of the device's
/// random id and fixed words – never its name, a title, a label, a path or a channel – and no Windows notification. Run
/// through the window's real hooks (MainWindow.RemoteHooks) and the real command table.</summary>
[Collection("AppPaths")]
public sealed class RemoteTrailTests : IDisposable
{
    private const string DeviceId = "AbCd1234efGH5678ijKL90";
    private const string Label = "device AbCd1234";
    /// <summary>Everything a person named or a channel, window or path is called in this test.</summary>
    private static readonly string[] Names =
        ["Kims Handy", "Geheimes Backup", "Geheimer Ordner", "Geheimlicht", "Geheimprofil", "Geheimkanal", "Geheimtitel", "Geheimspiel", "light.secret", "secret.ps1", "C:", "example.com", "777", "MON-B", "4711"];

    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
        { "id": "w-shortcuts", "kind": "shortcuts", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} },
        { "id": "w-controls", "kind": "controls", "x": 0, "y": 0, "w": 3, "h": 2, "config": { "controlTiles": ["brightness", "oled", "dnd", "powerplan"] } },
        { "id": "w-oled", "kind": "oled", "x": 0, "y": 2, "w": 2, "h": 2, "config": { "monitorId": "MON-B" } },
        { "id": "w-timer", "kind": "timer", "x": 6, "y": 2, "w": 2, "h": 2, "config": {} },
        { "id": "w-windows", "kind": "windows", "x": 0, "y": 4, "w": 4, "h": 3, "config": {} },
        { "id": "w-hdr", "kind": "hdr", "x": 6, "y": 4, "w": 4, "h": 2, "config": {} }, { "id": "w-capture", "kind": "capture", "x": 0, "y": 40, "w": 6, "h": 3, "config": {} },
        { "id": "w-list", "kind": "checklist", "x": 4, "y": 4, "w": 3, "h": 3, "config": { "lists": [ { "id": "l1", "title": "Geheimtitel", "items": [ { "id": "i1", "text": "Geheimes Backup", "done": false } ] } ] } },
        { "id": "w-notes", "kind": "notes", "x": 7, "y": 4, "w": 3, "h": 3, "config": {} },
        { "id": "w-claude", "kind": "agents", "x": 0, "y": 6, "w": 4, "h": 3, "config": { "agent": "claude" } },
        { "id": "w-custom", "kind": "custom", "x": 3, "y": 0, "w": 3, "h": 2, "config": { "custom": { "layout": "row", "blocks": [
          { "id": "b-light", "type": "toggle", "label": "Geheimlicht", "action": { "kind": "ha", "entity": "light.secret" } },
          { "id": "b-page", "type": "button", "label": "Geheimtitel", "action": { "kind": "url", "url": "https://example.com/geheim" } },
          { "id": "b-audio", "type": "button", "label": "Geheimprofil", "action": { "kind": "audio", "profile": "ap1" } },
          { "id": "b-mic", "type": "button", "label": "Geheimtitel", "action": { "kind": "deck", "action": "micMute" } },
          { "id": "b-sleep", "type": "button", "label": "Geheimtitel", "action": { "kind": "deck", "action": "sleepTimer" } },
          { "id": "b-dark", "type": "button", "label": "Geheimtitel", "action": { "kind": "power", "action": "displayoff" } },
          { "id": "b-dmute", "type": "button", "label": "Geheimtitel", "action": { "kind": "deck", "action": "discordMute" } } ] } } }
      ] } ] },
      "shortcuts": [
        { "id": "sc-app", "label": "Geheimtitel", "type": "app", "target": "C:\\Tools\\editor.exe" },
        { "id": "sc-folder", "label": "Geheimer Ordner", "type": "folder", "target": "C:\\Geheim" },
        { "id": "sc-url", "label": "Geheimtitel", "type": "url", "target": "https://example.com/" },
        { "id": "sc-keys", "label": "Geheimtitel", "type": "hotkey", "target": "CTRL+SHIFT+M" },
        { "id": "sc-script", "label": "Geheimes Backup", "type": "script", "target": "C:\\Tools\\secret.ps1" },
        { "id": "sc-system", "label": "Geheimtitel", "type": "system", "target": "audio" },
        { "id": "sc-chain", "label": "Geheimtitel", "type": "url", "target": "https://example.com/", "steps": [ { "type": "hotkey", "target": "WIN+D" } ] } ],
      "settings": { "language": "de", "updateMode": "manual", "audioProfiles": [ { "id": "ap1", "name": "Geheimprofil", "apps": [] } ],
        "discordFavorites": [ { "id": "777", "name": "Geheimkanal", "guildId": "900", "guildName": "Geheimkanal" } ] }
    }
    """;

    private readonly List<(string Area, string Text)> _lines = [];
    private readonly RemoteTrail _trail;
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.RemoteTrail." + Guid.NewGuid().ToString("N"));
    private bool _runFails;
    private bool _locked;

    public RemoteTrailTests() => _trail = new RemoteTrail((area, text) => _lines.Add((area, text)));

    public void Dispose()
    {
        try { if (Directory.Exists(_folder)) Directory.Delete(_folder, true); }
        catch (IOException) { /* a scanner holds a file: the temp folder is cleaned later */ }
    }

    private sealed class Caller : IRemoteCaller
    {
        public string SessionId => "session-secret";
        public RemoteDevice Device { get; } = new(DeviceId, "Kims Handy", "phone", RemoteTier.Launch, RemoteScopes.All, true, null, null,
            Enumerable.Repeat((byte)0x42, 32).ToArray(), DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { PcActions = true, PcControl = true, DiscordControl = true, AgentApprovals = true };
        public RemoteTier Tier => Device.Tier;
        public RemoteScopes Scopes => Device.Scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    private readonly Caller _phone = new();

    /// <summary>The window without its constructor (no interface, no tray), with this test's trail in place of the log's.</summary>
    private MainWindow Window(RequestBroker? requests = null)
    {
        var window = (MainWindow)RuntimeHelpers.GetUninitializedObject(typeof(MainWindow));
        Set(window, "_remoteTrail", _trail);
        if (requests != null) Set(window, "_requests", requests);
        return window;
    }

    private static void Set(MainWindow window, string field, object value) =>
        typeof(MainWindow).GetField(field, BindingFlags.Instance | BindingFlags.NonPublic)!.SetValue(window, value);

    private static T Call<T>(MainWindow window, string method, params object[] args) =>
        (T)typeof(MainWindow).GetMethod(method, BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(window, args)!;

    /// <summary>The real command table with the window's real report hooks; the host's commands only answer.</summary>
    private RemoteCommandTable Table(MainWindow window)
    {
        var real = Call<RemoteHostHooks>(window, "RemoteHooks");
        var state = JsonNode.Parse("""
            {"oledActive":false,"dashboardDeviceName":"P","monitors":[{"id":"MON-B","deviceName":"B","primary":true},{"id":"MON-P","deviceName":"P"}],
             "audio":{"devices":[{"id":"mic-1","flow":"Capture","active":true,"mute":true}]},"sleepTimer":{"active":false},
             "update":{"status":"available","latest":"1.2.3","canInstall":true,"perUser":true,"prepared":"ready"},
             "discord":{"ready":true,"user":{"id":"500"},"voice":{"id":"777","name":"Geheimkanal","voice_states":[{"user":{"id":"4711"}}]}}}
            """)!.AsObject();
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names.Concat(["shortcut.run", "system.open", "audio.profile"]))
            host.Add(name, async args => name switch
            {
                "agents.requests" => Call<object>(window, "DeviceRequests"),
                "agents.decide" => await Call<Task<object>>(window, "DeviceDecideAsync", args),
                "update.install" when !_runFails => new JsonObject { ["status"] = "installing" },
                _ => _runFails ? throw new InvalidOperationException("Fehler") : true,
            });
        var table = RemoteCommandTable.Build(host, () => JsonNode.Parse(ProfileJson), new RemoteHostHooks
        {
            Snapshot = () => state, ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
            SessionLocked = () => _locked, Session = () => SessionPresence.Unlocked,
            LaunchGame = _ => Task.CompletedTask, RunSaved = (_, _, _) => _runFails ? Task.FromException(new InvalidOperationException("Fehler")) : Task.CompletedTask, Question = _ => null, SwitchHdr = (_, _, _) => Task.FromResult<JsonNode?>(null),
            Capture = _ => _runFails ? Task.FromException<JsonObject>(new InvalidOperationException("Fehler")) : Task.FromResult(new JsonObject { ["ok"] = true }),
            Captures = () => new JsonObject { ["replay"] = new JsonObject { ["mode"] = "always" } },
            Clips = (_, _) => _runFails ? Task.FromException<JsonObject>(new InvalidOperationException("Fehler")) : Task.FromResult(new JsonObject { ["ok"] = true }),
            Launched = real.Launched, PcAction = real.PcAction, PcControl = real.PcControl, DiscordAction = real.DiscordAction, Entry = real.Entry,
        });
        // One capture a second and device: here a second passes with every look at the clock.
        var now = DateTimeOffset.UtcNow;
        table.Clock = () => now = now.AddSeconds(1);
        return table;
    }

    /// <summary>Every sensitive action of a device with the one line it leaves.</summary>
    private IEnumerable<(string Method, string Args, string Area, string What)> Actions()
    {
        string Id(string kind, string real) => _phone.Handles.Handle(kind, real);
        yield return ("shortcut.start", """{"id":"sc-app"}""", "remote-start", "shortcut.start app");
        yield return ("shortcut.start", """{"id":"sc-folder"}""", "remote-start", "shortcut.start folder");
        yield return ("shortcut.start", """{"id":"sc-url"}""", "remote-start", "shortcut.start url");
        yield return ("shortcut.start", """{"id":"sc-keys"}""", "remote-start", "shortcut.start hotkey");
        yield return ("shortcut.start", """{"id":"sc-script"}""", "remote-start", "shortcut.start script");
        yield return ("shortcut.start", """{"id":"sc-system"}""", "remote-start", "shortcut.start system");
        yield return ("shortcut.start", """{"id":"sc-chain"}""", "remote-start", "shortcut.start chain");
        yield return ("games.launch", """{"id":"steam:730"}""", "remote-start", "games.launch");
        yield return ("media.launch", """{"id":"spotify"}""", "remote-start", "media.launch");
        yield return ("media.resume", "{}", "remote-start", "media.resume");
        yield return ("steam.open", """{"action":"friends"}""", "remote-start", "steam.open");
        yield return ("audio.set", $$"""{"deviceId":"{{Id(RemoteHandles.AudioDevice, "mic-1")}}","mute":false}""", "remote-start", "audio.set microphone on");
        foreach (var (block, area, what) in new[]
        {
            ("b-light", "remote-start", "custom.run home assistant"), ("b-page", "remote-start", "custom.run url"), ("b-audio", "remote-start", "custom.run audio profile"),
            ("b-mic", "remote-start", "custom.run microphone on"), ("b-sleep", "remote-start", "custom.run sleep timer"),
            ("b-dark", "remote-pc-action", "displayoff"), ("b-dmute", "remote-discord", "mute"),
        })
            yield return ("custom.run", $$"""{"widget":"w-custom","block":"{{block}}"}""", area, what);
        foreach (var action in RemoteCommandTable.PcActionNames)
            yield return ("power.action", $$"""{"action":"{{action}}"}""", "remote-pc-action", action);
        yield return ("update.install", """{"version":"1.2.3"}""", "remote-pc-action", "update");
        yield return ("display.brightness", $$"""{"widget":"w-controls","id":"{{Id("monitor", "MON-B")}}","value":50}""", "remote-pc-control", "brightness");
        yield return ("oled.toggle", """{"widget":"w-oled"}""", "remote-pc-control", "oled on");
        yield return ("dnd.set", """{"widget":"w-controls","on":true}""", "remote-pc-control", "dnd on");
        yield return ("dnd.set", """{"widget":"w-controls","on":false}""", "remote-pc-control", "dnd off");
        yield return ("display.hdr", $$"""{"widget":"w-hdr","id":"{{Id("monitor", "MON-B")}}","on":true}""", "remote-pc-control", "hdr on");
        yield return ("display.hdr", $$"""{"widget":"w-hdr","id":"{{Id("monitor", "MON-B")}}","on":false}""", "remote-pc-control", "hdr off");
        yield return ("capture.shot", """{"widget":"w-capture","key":"screen:main"}""", "remote-pc-control", "screenshot");
        yield return ("capture.clip", """{"widget":"w-capture","seconds":30}""", "remote-pc-control", "clip");
        yield return ("capture.replay", """{"widget":"w-capture","mode":"last"}""", "remote-pc-control", "clips on");
        yield return ("capture.replay", """{"widget":"w-capture","mode":"off"}""", "remote-pc-control", "clips off");
        yield return ("capture.replay", """{"widget":"w-capture","mode":"ask"}""", "remote-pc-control", "clips ask");
        yield return ("power.setPlan", $$"""{"widget":"w-controls","id":"{{Id(RemoteHandles.PowerPlan, "plan-1")}}"}""", "remote-pc-control", "power plan");
        yield return ("windows.focus", $$"""{"widget":"w-windows","id":"{{Id("window", "4711")}}"}""", "remote-pc-control", "window to front");
        foreach (var timer in new[] { "timer.start", "timer.pause", "timer.reset", "timer.set", "timer.extend", "timer.dismiss" })
            yield return (timer, """{"widget":"w-timer","minutes":5}""", "remote-pc-control", timer);
        foreach (var action in new[] { "mute", "deafen", "leave" })
            yield return ("discord.action", $$"""{"action":"{{action}}"}""", "remote-discord", action);
        yield return ("discord.action", $$"""{"action":"join","id":"{{Id(RemoteHandles.DiscordChannel, "777")}}"}""", "remote-discord", "join");
        yield return ("discord.action", $$"""{"action":"userMute","id":"{{Id(RemoteHandles.DiscordUser, "4711")}}","mute":true}""", "remote-discord", "userMute");
        yield return ("discord.action", $$"""{"action":"favorite","id":"{{Id(RemoteHandles.DiscordChannel, "777")}}","on":true}""", "remote-discord", "favorite on");
        yield return ("discord.action", $$"""{"action":"favorite","id":"{{Id(RemoteHandles.DiscordChannel, "777")}}","on":false}""", "remote-discord", "favorite off");
        yield return ("lists.add", """{"widget":"w-list","text":"Geheimtitel"}""", "remote-entry", "task added");
        yield return ("lists.tick", """{"widget":"w-list","list":"l1","item":"i1","done":true}""", "remote-entry", "task ticked");
        yield return ("lists.tick", """{"widget":"w-list","list":"l1","item":"i1","done":false}""", "remote-entry", "task unticked");
        yield return ("notes.add", """{"widget":"w-notes","title":"Geheimtitel","text":"Geheimer Ordner"}""", "remote-entry", "note added");
    }

    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();

    private void NoNames()
    {
        var all = string.Join("\n", _lines.Select(l => l.Area + " " + l.Text));
        foreach (var name in Names.Append(DeviceId).Append("session-secret")) Assert.DoesNotContain(name, all, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Every_action_of_a_device_leaves_exactly_one_line_with_its_id_and_never_a_name()
    {
        var table = Table(Window());
        foreach (var (method, args, area, what) in Actions())
        {
            _lines.Clear();
            await table.RunAsync(_phone, method, A(args));
            Assert.Equal((area, Label + ": " + what), Assert.Single(_lines));
            NoNames();
        }
    }

    [Fact]
    public async Task Refused_actions_and_reads_leave_no_line()
    {
        var table = Table(Window());
        _locked = true;
        foreach (var (method, args, area, _) in Actions().Where(a => a.Area is "remote-start" or "remote-pc-control" or "remote-discord" && a.Method is not "audio.set"))
            await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(_phone, method, A(args)));
        _locked = false;
        await table.RunAsync(_phone, "display.brightness", A($$"""{"widget":"w-controls","id":"{{_phone.Handles.Handle("monitor", "MON-B")}}"}"""));
        await table.RunAsync(_phone, "timer.read", A("{}"));
        await table.RunAsync(_phone, "discord.action", A("""{"action":"favorites"}"""));
        await table.RunAsync(_phone, "discord.action", A("""{"action":"servers"}"""));
        await table.RunAsync(_phone, "discord.action", A($$"""{"action":"channels","id":"{{_phone.Handles.Handle(RemoteHandles.DiscordGuild, "900")}}"}"""));
        await table.RunAsync(_phone, "media.control", A("""{"action":"toggle"}"""));
        Assert.Empty(_lines);
    }

    [Fact]
    public async Task An_action_that_fails_after_it_was_let_through_left_its_line()
    {
        // The PC may be gone right after a PC action, a chain may stop half way: the line is written first.
        var table = Table(Window());
        _runFails = true;
        foreach (var method in new[] { """power.action {"action":"shutdown"}""", """update.install {"version":"1.2.3"}""", """discord.action {"action":"mute"}""", """shortcut.start {"id":"sc-app"}""", """oled.toggle {"widget":"w-oled"}""" })
        {
            _lines.Clear();
            var (name, args) = (method[..method.IndexOf(' ')], method[method.IndexOf(' ')..]);
            await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(_phone, name, A(args)));
            Assert.Single(_lines);
        }
    }

    [Theory]
    [InlineData("accept", false, "accept")]
    [InlineData("decline", false, "decline")]
    [InlineData("decline", true, "decline (delivery uncertain)")]
    public async Task An_answer_to_an_ai_request_leaves_one_line_without_the_request(string choice, bool failing, string what)
    {
        var broker = new RequestBroker(_folder);
        broker.Add("Claude Code", "conn-1", "session-1", @"D:\Geheimtitel\app", "PermissionRequest",
            JsonNode.Parse("""{"tool_name":"Bash","tool_input":{"command":"echo Geheimtitel","description":"Geheimtitel"},"cwd":"D:\\Geheimtitel"}""")!, ["accept", "decline"],
            _ => failing ? throw new IOException("pipe closed") : Task.CompletedTask);
        var table = Table(Window(broker));
        var card = (await table.RunAsync(_phone, "agents.requests", A("""{"widget":"w-claude"}""")))![0]!;
        Assert.Empty(_lines);
        var decide = () => table.RunAsync(_phone, "agents.decide", A($$"""{"widget":"w-claude","request":"{{card["id"]!.GetValue<string>()}}","choice":"{{choice}}"}"""));
        if (failing) await Assert.ThrowsAsync<InvalidOperationException>(decide);
        else await decide();
        Assert.Equal(("remote-approval", Label + ": " + what), Assert.Single(_lines));
        NoNames();
    }

    [Fact]
    public void The_windows_hooks_end_in_the_trail_which_knows_no_notification()
    {
        // No Windows notification for what a device does (the answer belongs on the device): each hook of the window is
        // the trail's own method, and the trail holds nothing but where its lines go.
        var hooks = Call<RemoteHostHooks>(Window(), "RemoteHooks");
        foreach (var hook in new Delegate?[] { hooks.Launched, hooks.PcAction, hooks.PcControl, hooks.DiscordAction, hooks.Entry })
        {
            Assert.Same(_trail, Assert.Single(hook!.GetInvocationList()).Target);
            Assert.Equal(typeof(RemoteTrail), hook.Method.DeclaringType);
        }
        Assert.Equal(typeof(Action<string, string>), Assert.Single(typeof(RemoteTrail).GetFields(BindingFlags.Instance | BindingFlags.NonPublic | BindingFlags.Public)).FieldType);
        Assert.NotNull(hooks.RunSaved);
    }

    [Fact]
    public void A_connection_leaves_the_id_and_a_word_that_is_not_known_becomes_other()
    {
        _trail.Connected(DeviceId);
        _trail.Launched(_phone, "shortcut.start", "Geheimes Backup");
        _trail.PcAction(_phone, "Geheimtitel");
        _trail.PcControl(_phone, "Geheimtitel");
        _trail.Discord(_phone, "Geheimkanal");
        _trail.Entry(_phone, "Geheimtitel");
        _trail.Answered("Kims Handy", "Claude Code", "Geheimtitel", true);
        Assert.Equal([Label + ": connected", Label + ": shortcut.start other", Label + ": other", Label + ": other", Label + ": other", Label + ": other", "device unknown: other"], _lines.Select(l => l.Text));
        NoNames();
    }

    [Fact]
    public void The_log_gets_the_line_and_a_problem_report_neither_the_id_nor_the_action()
    {
        // The real log: another device id, so no other test's line counts.
        var id = "Zz" + Guid.NewGuid().ToString("N")[..20];
        new RemoteTrail().Answered(id, "Claude Code", "accept", true);
        var line = Assert.Single(DiagnosticReport.ReadLog(), l => l.Contains(id[..8], StringComparison.Ordinal));
        var entry = JsonNode.Parse(line)!;
        Assert.Equal(("remote-approval", "device " + id[..8] + ": accept", "I"), (entry["area"]!.GetValue<string>(), entry["detail"]!.GetValue<string>(), entry["lvl"]!.GetValue<string>()));
        Assert.DoesNotContain(id, line, StringComparison.Ordinal);
        var summary = DiagnosticReport.SummarizeLog([line]).ToJsonString();
        Assert.Contains("remote-approval", summary, StringComparison.Ordinal);
        Assert.DoesNotContain(id[..8], summary, StringComparison.Ordinal);
        Assert.DoesNotContain("accept", summary, StringComparison.Ordinal);
    }
}

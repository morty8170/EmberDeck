using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

// Every shortcut kind, custom widgets and the Discord buttons on the phone (Android app plan, lane L8b). Starting needs
// the tier "Programme starten"; the Discord buttons need the device's right "Discord bedienen":
//   entries["name"] = Launch(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.DiscordVoice, Grant.DiscordControl, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start.
//
// A device sends ids only: the PC takes type, target, arguments, start folder, script, keys and steps from its saved
// profile, whatever else the command carries. What the PC itself would ask about (scripts, keys, chains, arguments,
// another start folder) runs from a device without the PC's question – the person stands at the device, nobody may be at
// the PC – through RemoteHostHooks.RunSaved; a tile marked "Vor dem Ausführen bestätigen" (imported tiles are marked)
// asks on the device instead: the answer is a question ({"ask":{label, kind}}, never a target), and the device sends the
// same ids again with "confirmed": true. Every start shows a notice on the PC; nothing starts while Windows is locked
// (RunAsync). The launcher's own rules stay: only drive paths for programs, scripts and start folders, only http(s)
// pages, network folders never from a device (their address is checked by a look on the PC, T2).
public sealed partial class RemoteCommandTable
{
    static partial void RegisterLaunch(Dictionary<string, Entry> entries)
    {
        // A saved tile by its id, every kind the shortcut editor offers, with the shortcut tiles on the device's dashboard.
        entries["shortcut.start"] = Launch(RemoteScopes.None, (t, c) => t.StartShortcut(c));
        // A block of a built widget on the device's dashboard by widget and block id; each action checks its own data
        // area and right like the widget it stands for (RunCustomBlock).
        entries["custom.run"] = Launch(RemoteScopes.None, (t, c) => t.RunCustomBlock(c));
        // The Discord buttons: microphone, sound, leaving the call and joining a saved favourite, a fixed list (DiscordButton).
        entries["discord.action"] = Control(RemoteScopes.DiscordVoice, Grant.DiscordControl, (t, c) => t.DiscordButton(c));
    }

    /// <summary>The kinds of a saved tile (the shortcut editor, DashboardSettings.tsx).</summary>
    private static readonly FrozenSet<string> TileKinds = new[] { "app", "folder", "url", "hotkey", "script", "system" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>The kinds of a chain step (profile.ts; "audio" names a saved audio profile).</summary>
    private static readonly FrozenSet<string> StepKinds = new[] { "app", "folder", "url", "hotkey", "script", "audio" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>At most this many steps (LauncherService.RunAsync).</summary>
    private const int MaxSteps = 12;

    /// <summary>A saved shortcut tile by its id: only with shortcut tiles on the device's dashboard (a shortcuts widget
    /// shows every shortcut behind "Alle"); the entry as the saved profile holds it (<see cref="DeviceStart"/>).</summary>
    private async Task<JsonNode?> StartShortcut(Call c)
    {
        var id = Arg.Str(c.Args, "id");
        if (id.Length is 0 or > 128) throw Arg.Invalid("id");
        var saved = _savedProfile();
        if (!RemoteDashboard.Widgets(saved, c.LayoutId).Any(w => Text(w["kind"]) == "shortcuts")) throw RemoteRefused.NotGranted();
        var shortcut = LauncherService.SavedShortcut(saved, id) ?? throw RemoteRefused.NotGranted();
        return await StartSaved(c, "shortcut.start", DeviceStart(shortcut) ?? throw RemoteRefused.PcOnly());
    }

    /// <summary>A saved entry rebuilt from the fields the launcher reads, each of the type it expects, or null: a kind
    /// of the shortcut editor with a target; a chain of 1 to 12 steps of known kinds without nested chains; a Windows
    /// setting of the editor's list; never a network folder (to be looked at on the PC first). Icon, group and anything
    /// else stay out.</summary>
    internal static JsonObject? DeviceStart(JsonObject shortcut)
    {
        if (Text(shortcut["type"]) is not { } type || !TileKinds.Contains(type) || Text(shortcut["target"]) is not { Length: > 0 } target
            || !TextOrMissing(shortcut, "label")) return null;
        var start = new JsonObject { ["id"] = Text(shortcut["id"]), ["label"] = Text(shortcut["label"]) ?? "", ["type"] = type, ["target"] = target };
        if (!CopyLaunchFields(shortcut, start)) return null;
        if (!shortcut.ContainsKey("steps"))
            return NetworkFolder(start) || (type == "system" && LauncherService.SettingsTarget(target) is null) ? null : start;
        if (shortcut["steps"] is not JsonArray steps || steps.Count is 0 or > MaxSteps) return null;
        var built = new JsonArray();
        foreach (var node in steps)
        {
            if (node is not JsonObject step || step.ContainsKey("steps") || Text(step["type"]) is not { } kind || !StepKinds.Contains(kind)
                || Text(step["target"]) is not { Length: > 0 } stepTarget) return null;
            var copy = new JsonObject { ["type"] = kind, ["target"] = stepTarget };
            if (!CopyLaunchFields(step, copy) || NetworkFolder(copy)) return null;
            built.Add(copy);
        }
        start["steps"] = built;
        return start;
    }

    /// <summary>Arguments and start folder (non-empty text) and the mark "ask first" of a tile or step; false when one of
    /// them is not of the type the launcher expects.</summary>
    private static bool CopyLaunchFields(JsonObject from, JsonObject to)
    {
        if (!TextOrMissing(from, "arguments") || !TextOrMissing(from, "workingDirectory") || (from["confirm"] is not null && Flag(from["confirm"]) is null)) return false;
        foreach (var field in new[] { "arguments", "workingDirectory" })
            if (Text(from[field]) is { Length: > 0 } value) to[field] = value;
        if (Flag(from["confirm"]) == true) to["confirm"] = true;
        return true;
    }

    private static bool TextOrMissing(JsonObject node, string field) => node[field] is null || Text(node[field]) is not null;

    private static bool NetworkFolder(JsonObject action) => Text(action["type"]) == "folder" && LauncherService.IsNetworkPath(Text(action["target"]) ?? "");

    /// <summary>Marked to ask first: the tile or one of its steps ("Vor dem Ausführen bestätigen", imported entries).</summary>
    private static bool Marked(JsonObject start) =>
        Flag(start["confirm"]) == true || (start["steps"] as JsonArray ?? []).Any(step => Flag(step?["confirm"]) == true);

    /// <summary>What the device shows in its question: the tile's label and kind ("chain" with the number of steps), never
    /// a target.</summary>
    private static JsonObject Question(JsonObject start)
    {
        var ask = new JsonObject { ["label"] = Text(start["label"]) ?? "" };
        if (start["steps"] is JsonArray steps) { ask["kind"] = "chain"; ask["steps"] = steps.Count; }
        else ask["kind"] = Text(start["type"]);
        return new JsonObject { ["ask"] = ask };
    }

    /// <summary>Starts a rebuilt saved entry for a device: a Windows setting like "system.open"; what the PC starts without
    /// asking through its own "shortcut.run"; anything else only through <see cref="RemoteHostHooks.RunSaved"/> (without
    /// it, it stays on the PC, before any question). A marked entry answers with the question until the device confirms.
    /// The notice on the PC names the tile.</summary>
    private async Task<JsonNode?> StartSaved(Call c, string method, JsonObject start)
    {
        var chain = start.ContainsKey("steps");
        var system = !chain && Text(start["type"]) == "system";
        var quiet = !chain && !system && !LauncherService.RequiresConfirmation(start);
        if (!system && !quiet && _hooks.RunSaved is null) throw RemoteRefused.PcOnly();
        if (Marked(start) && !Arg.Flag(c.Args, "confirmed")) return Question(start);
        var label = Text(start["label"]);
        if (system) return Started(c, method, label, await Host("system.open", new() { ["name"] = Text(start["target"]) }));
        if (quiet) return Started(c, method, label, await Host("shortcut.run", start));
        await _hooks.RunSaved!(start);
        return Started(c, method, label, true);
    }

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
    /// in its widget) asks on the device first.</summary>
    private async Task<JsonNode?> RunCustomBlock(Call c)
    {
        var widget = WidgetOf(c, "custom");
        var blockId = Arg.Str(c.Args, "block");
        if (blockId.Length is 0 or > 64) throw Arg.Invalid("block");
        var hold = Arg.Flag(c.Args, "long");
        var block = (Field(Config(widget)["custom"], "blocks") as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(b => Text(b["id"]) == blockId) ?? throw RemoteRefused.NotGranted();
        var action = block[hold ? "longAction" : "action"] as JsonObject ?? throw RemoteRefused.NotGranted();
        var label = Text(block["label"]) ?? "";
        var confirmed = Arg.Flag(c.Args, "confirmed");
        switch (Text(action["kind"]))
        {
            case "shortcut":
                var shortcut = LauncherService.SavedShortcut(_savedProfile(), Text(action["id"]) ?? "") ?? throw RemoteRefused.NotGranted();
                return await StartSaved(c, "custom.run", DeviceStart(shortcut) ?? throw RemoteRefused.PcOnly());
            case "url":
                if (Text(action["url"]) is not { Length: > 0 and <= 2000 } url || !Uri.TryCreate(url, UriKind.Absolute, out var page) || page.Scheme is not ("http" or "https")) throw RemoteRefused.PcOnly();
                var open = new JsonObject { ["id"] = "builder-url", ["label"] = label.Length > 0 ? label : Loc.T("Webseite", "Web page"), ["type"] = "url", ["target"] = url };
                if (Flag(action["confirm"]) == true) open["confirm"] = true;
                return await StartSaved(c, "custom.run", open);
            case "ha":
                var entity = BlockEntity(c, Text(action["entity"]));
                if (Flag(action["confirm"]) == true && !confirmed) return Ask(label.Length > 0 ? label : entity, "ha");
                return await Host("ha.toggle", new() { ["entity"] = entity });
            case "power":
                return await BlockPcAction(c, Text(action["action"]) ?? "", label, confirmed);
            case "audio":
                Needs(c, RemoteScopes.Media);
                var profile = (Field(Field(_savedProfile(), "settings"), "audioProfiles") as JsonArray ?? []).OfType<JsonObject>()
                    .FirstOrDefault(p => Text(p["id"]) is { } id && id == Text(action["profile"])) ?? throw RemoteRefused.NotGranted();
                await Host("audio.profile", (JsonObject)profile.DeepClone());
                return true;
            case "deck":
                return await DeckAction(c, Text(action["action"]) ?? "", label, confirmed);
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    private static JsonObject Ask(string label, string kind, string? action = null)
    {
        var ask = new JsonObject { ["label"] = label, ["kind"] = kind };
        if (action != null) ask["action"] = action;
        return new JsonObject { ["ask"] = ask };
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
        if (entity is not { Length: > 2 and <= 255 } || entity.IndexOf('.') is <= 0) throw RemoteRefused.PcOnly();
        var domain = Domain(entity);
        if (HaScriptDomains.Contains(domain)) return c.Caller.Device.HaScripts ? entity : throw RemoteRefused.NotGranted();
        return HaToggleDomains.Contains(domain) ? entity : throw RemoteRefused.PcOnly();
    }

    /// <summary>A PC action of a block: the rules of "power.action" (<see cref="RunPcAction"/>: the grant "PC-Aktionen",
    /// what Windows offers where the session is, the notice first), asked first on the device like in its widget.</summary>
    private async Task<JsonNode?> BlockPcAction(Call c, string action, string label, bool confirmed)
    {
        if (!c.Caller.Device.PcActions) throw RemoteRefused.NotGranted();
        if (!PcActions.Contains(action)) throw RemoteRefused.PcOnly();
        if (AskingPcActions.Contains(action) && !confirmed) return Ask(label, "power", action);
        return await RunPcAction(new Call(c.Caller, new JsonObject { ["action"] = action }));
    }

    /// <summary>One of the builder's own actions (hotkeys.ts) that a device may run, as the command of its widget.</summary>
    private async Task<JsonNode?> DeckAction(Call c, string action, string label, bool confirmed)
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
                return await MuteMicrophones();
            case "sleepTimer":
                Needs(c, RemoteScopes.Media);
                return Flag(Field(_hooks.Snapshot()["sleepTimer"], "active")) == true
                    ? await Host("sleep.cancel", [])
                    : await Host("sleep.start", new() { ["mode"] = "time", ["minutes"] = 30, ["fade"] = 60 });
            case "discordMute":
            case "discordDeafen":
                return await RunDiscord(c, action == "discordMute" ? "mute" : "deafen", null);
            case "lock":
                return await BlockPcAction(c, "lock", label, confirmed);
            case "displayOff":
                return await BlockPcAction(c, "displayoff", label, confirmed);
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    /// <summary>"Mikro stumm" like the microphone tile (mixer.ts microphones/micMuteCalls): the default microphone and the
    /// one Windows uses for calls; muted when all of them are, so the press mutes them all or opens them all.</summary>
    private async Task<JsonNode?> MuteMicrophones()
    {
        var capture = (Field(_hooks.Snapshot()["audio"], "devices") as JsonArray ?? []).OfType<JsonObject>().Where(d => Text(d["flow"]) == "Capture").ToList();
        var mics = new[] { capture.FirstOrDefault(d => Flag(d["active"]) == true), capture.FirstOrDefault(d => Flag(d["communications"]) == true) }
            .OfType<JsonObject>().Distinct().ToList();
        // German like every host text a device gets (it translates it, en.ts).
        if (mics.Count == 0) throw new InvalidOperationException("Kein Mikrofon gefunden.");
        var mute = !mics.All(d => Flag(d["mute"]) == true);
        foreach (var mic in mics.Where(d => (Flag(d["mute"]) == true) != mute))
            if (Text(mic["id"]) is { } id) await Host("audio.set", new() { ["deviceId"] = id, ["mute"] = mute });
        return true;
    }

    /* ---------------- Discord ---------------- */

    /// <summary>The Discord buttons of a device (Grant.DiscordControl is checked before): "mute", "deafen", "leave", "join"
    /// with the handle of one of the PC's saved favourites, and "favorites" to list them. Anything else of the host's
    /// "discord.action" (servers, channels, text channels, messages, volumes) stays on the PC.</summary>
    private async Task<JsonNode?> DiscordButton(Call c)
    {
        var action = Arg.Str(c.Args, "action");
        switch (action)
        {
            case "mute" or "deafen" or "leave":
                return await RunDiscord(c, action, null);
            case "join":
                var handle = Arg.Str(c.Args, "id");
                if (!c.Caller.Handles.TryResolve(RemoteHandles.DiscordChannel, handle, out var channel)
                    || !DiscordFavorites().Any(f => Text(f["id"]) == channel)) throw Arg.Invalid("id");
                return await RunDiscord(c, "join", channel);
            case "favorites":
                var list = new JsonArray();
                foreach (var favorite in DiscordFavorites())
                    if (Text(favorite["id"]) is { Length: > 0 } id)
                        list.Add(new JsonObject { ["id"] = c.Caller.Handles.Handle(RemoteHandles.DiscordChannel, id), ["name"] = Text(favorite["name"]) ?? "", ["guildName"] = Text(favorite["guildName"]) ?? "" });
                return new JsonObject { ["channels"] = list };
            default:
                throw RemoteRefused.PcOnly();
        }
    }

    /// <summary>The voice channels saved as favourites on the PC (Discord widget, settings.discordFavorites).</summary>
    private IEnumerable<JsonObject> DiscordFavorites() =>
        (Field(Field(_savedProfile(), "settings"), "discordFavorites") as JsonArray ?? []).OfType<JsonObject>().Take(12);

    /// <summary>"Discord bedienen" (Grant.DiscordControl, at least "Bedienen"): the host's Discord switches over, so this
    /// may turn the PC's microphone on (the user's decision for this right). With the data area of the voice channel,
    /// never while Windows is locked, the notice on the PC before it runs; the device gets "true", never Discord's
    /// answer.</summary>
    private async Task<JsonNode?> RunDiscord(Call c, string action, string? channel)
    {
        if (c.Caller.Tier < RemoteTier.Control || !c.Caller.Device.DiscordControl) throw RemoteRefused.NotGranted();
        Needs(c, RemoteScopes.DiscordVoice);
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        _hooks.DiscordAction?.Invoke(c.Caller, action);
        var args = new JsonObject { ["action"] = action };
        if (channel != null) args["id"] = channel;
        await Host("discord.action", args);
        return true;
    }
}

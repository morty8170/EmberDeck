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
}

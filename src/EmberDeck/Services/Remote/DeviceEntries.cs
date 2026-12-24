namespace EmberDeck.Services.Remote;

/// <summary>
/// A task, a tick, a note or a Discord favourite from a phone or tablet on its way into the profile. The profile has one
/// writer, the PC's own interface: the host never changes it, it asks with the event "device.entry"
/// (src/ui/src/devices/deviceEntries.ts) and answers the device only once a saved profile holds the entry. When nothing is
/// saved in time (no interface yet, a card that became full meanwhile), the device hears so and keeps what was typed: no
/// entry goes missing without a word. RemoteCommands.Entries.cs and .Discord.cs check the device and build the entry.
/// </summary>
/// <param name="ask">Sends the entry to the interface.</param>
/// <param name="saved">The profile saved last.</param>
/// <param name="patience">How long an entry may take; default <see cref="Patience"/>.</param>
public sealed class DeviceEntries(Action<JsonObject> ask, Func<JsonNode?> saved, TimeSpan? patience = null)
{
    internal static readonly TimeSpan Patience = TimeSpan.FromSeconds(5);

    private sealed record Waiting(Func<JsonNode?, JsonNode?> Find, TaskCompletionSource<JsonNode> Answer);
    private readonly List<Waiting> _waiting = [];

    /// <summary>Has <paramref name="args"/> (the event, as the command table built it) written and saved, and gives the
    /// device's answer: where a new task stands, a new note's id, true for a tick or a favourite.</summary>
    public async Task<JsonNode> WriteAsync(JsonNode args)
    {
        var entry = args as JsonObject ?? throw Arg.Invalid("args");
        var waiting = new Waiting(Finder(entry), new(TaskCreationOptions.RunContinuationsAsynchronously));
        lock (_waiting) _waiting.Add(waiting);
        try
        {
            ask(entry);
            // A task that is saved ticked that way already (two devices at once, or one that still shows how it was): the
            // interface has nothing to save. It is asked all the same, for a tick made there a moment ago and not saved yet.
            if (waiting.Find(saved()) is { } held) return held;
            return await waiting.Answer.Task.WaitAsync(patience ?? Patience);
        }
        catch (TimeoutException) { throw new InvalidOperationException("Der PC hat den Eintrag nicht gespeichert. Bitte versuche es noch einmal."); }
        finally { lock (_waiting) _waiting.Remove(waiting); }
    }

    /// <summary>A profile was saved (MainWindow.SaveProfile): whoever waits for an entry it holds gets the answer.</summary>
    public void Saved(JsonNode? profile)
    {
        Waiting[] waiting;
        lock (_waiting) waiting = [.. _waiting];
        foreach (var one in waiting)
            if (one.Find(profile) is { } answer) one.Answer.TrySetResult(answer);
    }

    /// <summary>Looks for the entry in a profile: the device's answer, or null while it is not there. A new task counts in
    /// whichever list of the card it stands (the interface puts a first task into a list made meanwhile).</summary>
    private static Func<JsonNode?, JsonNode?> Finder(JsonObject entry)
    {
        string Id(string field) => Arg.Str(Arg.Node(entry, field), "id");
        var op = Arg.Str(entry, "op");
        if (op == "discordFavorite")
        {
            // A setting, no card: kept, or gone, in the favourites of a saved profile.
            var (channel, on) = (Id("channel"), Arg.Bool(entry, "on"));
            return profile => (profile as JsonObject)?["settings"] is JsonObject settings
                && Named(settings["discordFavorites"], channel) != null == on ? JsonValue.Create(true) : null;
        }
        var widget = Arg.Str(entry, "widget");
        switch (op)
        {
            case "task":
                var task = Id("item");
                return profile => Held(profile, widget, "lists").FirstOrDefault(list => Named(list["items"], task) != null) is { } home
                    ? new JsonObject { ["list"] = Text(home["id"]), ["id"] = task } : null;
            case "tick":
                string list = Arg.Str(entry, "list"), item = Id("item");
                var done = Arg.Bool(entry, "done");
                return profile => Held(profile, widget, "lists").Any(l => Text(l["id"]) == list
                    && Named(l["items"], item)?["done"] is JsonValue value && value.TryGetValue<bool>(out var ticked) && ticked == done) ? JsonValue.Create(true) : null;
            case "note":
                var note = Id("note");
                return profile => Held(profile, widget, "notes").Any(n => Text(n["id"]) == note) ? new JsonObject { ["id"] = note } : null;
            default: throw Arg.Invalid("op");
        }
    }

    /// <summary>The lists or notes of the widget, on every page of every view and device layout that holds it.</summary>
    private static IEnumerable<JsonObject> Held(JsonNode? profile, string widget, string field)
    {
        if (profile is not JsonObject saved) return [];
        return ((saved["layouts"] as JsonObject)?.Select(view => view.Value) ?? [])
            .Concat(Objects(saved["deviceLayouts"]).Select(layout => layout["pages"]))
            .SelectMany(Objects).SelectMany(page => Objects(page["widgets"]))
            .Where(w => Text(w["id"]) == widget)
            .SelectMany(w => Objects((w["config"] as JsonObject)?[field]));
    }

    private static JsonObject? Named(JsonNode? list, string id) => Objects(list).FirstOrDefault(o => Text(o["id"]) == id);
    private static IEnumerable<JsonObject> Objects(JsonNode? list) => (list as JsonArray ?? []).OfType<JsonObject>();
    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}

using System.Text;

namespace EmberDeck.Services.Remote;

// What a phone or tablet adds to the checklists and notes on its own dashboard: a task, a tick, a note ("Bedienen" with
// the data area Notizen). The device names a widget, a list and a task by their ids and sends plain text, never a
// configuration: the widget must be on its dashboard, the list and the task in the saved profile; the text is cleaned and
// measured here, and the ids of new entries are made here. The host does not change the profile either: its commands of the
// same names have the PC's interface write the entry and answer once it is saved (DeviceEntries.cs). Renaming, sorting,
// editing and deleting stay on the PC.
public sealed partial class RemoteCommandTable
{
    /// <summary>The limits of the PC's own cards (limits in src/ui/src/featureConfig.ts; a test compares them).</summary>
    internal const int MaxItems = 150, MaxItemText = 200, MaxNotes = 12, MaxNoteTitle = 60, MaxNoteText = 20_000;

    /// <summary>"lists.add": a task for the named list, without one for the card's first; the first task of a card without
    /// lists makes one ("listTitle").</summary>
    private async Task<JsonNode?> AddTask(Call c)
    {
        var (widget, lists) = CardOf(c, "checklist", "lists");
        var text = Measured(Cleaned(Arg.Str(c.Args, "text")), MaxItemText);
        if (text.Length == 0) throw Arg.Invalid("text");
        var list = Arg.OptStr(c.Args, "list") is { } id ? ListOf(lists, id) : lists.FirstOrDefault();
        if (list?["items"] is JsonArray { Count: >= MaxItems })
            throw new InvalidOperationException("Diese Liste ist voll (höchstens 150 Aufgaben). Lösche am PC zuerst eine Aufgabe.");
        var entry = new JsonObject
        {
            ["op"] = "task", ["widget"] = widget, ["list"] = list is null ? NewId() : Text(list["id"]),
            ["item"] = new JsonObject { ["id"] = NewId(), ["text"] = text },
        };
        if (list is null) entry["listTitle"] = "Aufgaben";
        _hooks.Entry?.Invoke(c.Caller, "task added");
        return Pick(await Host("lists.add", entry), "list", "id");
    }

    /// <summary>"lists.tick": one task of one list ticked or not, as the device says (never a toggle: two taps in a row on
    /// two devices end as both say).</summary>
    private async Task<JsonNode?> TickTask(Call c)
    {
        var (widget, lists) = CardOf(c, "checklist", "lists");
        var done = Arg.Bool(c.Args, "done");
        var list = ListOf(lists, Arg.Str(c.Args, "list"));
        var item = Named(list["items"], Arg.Str(c.Args, "item")) ?? throw new InvalidOperationException("Diese Aufgabe gibt es nicht mehr.");
        _hooks.Entry?.Invoke(c.Caller, done ? "task ticked" : "task unticked");
        return await Host("lists.tick", new()
        {
            ["op"] = "tick", ["widget"] = widget, ["list"] = Text(list["id"]),
            ["item"] = new JsonObject { ["id"] = Text(item["id"]), ["text"] = Text(item["text"]) }, ["done"] = done,
        });
    }

    /// <summary>"notes.add": a new note with its own heading (may be missing) and text.</summary>
    private async Task<JsonNode?> AddNote(Call c)
    {
        var (widget, notes) = CardOf(c, "notes", "notes");
        string title = Measured(Cleaned(Arg.Str(c.Args, "title", "")), MaxNoteTitle), text = Measured(Cleaned(Arg.Str(c.Args, "text"), lines: true), MaxNoteText);
        if (title.Length + text.Length == 0) throw Arg.Invalid("text");
        if (notes.Count >= MaxNotes) throw new InvalidOperationException("Diese Karte ist voll (höchstens 12 Notizen). Lösche am PC zuerst eine Notiz.");
        _hooks.Entry?.Invoke(c.Caller, "note added");
        return Pick(await Host("notes.add", new()
        {
            ["op"] = "note", ["widget"] = widget, ["note"] = new JsonObject { ["id"] = NewId(), ["title"] = title, ["text"] = text },
        }), "id");
    }

    /// <summary>The card the device names, when it is of <paramref name="kind"/> and on its dashboard, with its saved lists or
    /// notes.</summary>
    private (string Widget, List<JsonObject> Entries) CardOf(Call c, string kind, string field)
    {
        var widget = WidgetOf(c, kind);
        return (Text(widget["id"])!, (Config(widget)[field] as JsonArray ?? []).OfType<JsonObject>().ToList());
    }

    // A list or task that went meanwhile is no matter of rights: the card stays usable on the device.
    private static JsonObject ListOf(List<JsonObject> lists, string id) =>
        lists.FirstOrDefault(l => Text(l["id"]) == id) ?? throw new InvalidOperationException("Diese Liste gibt es nicht mehr.");

    private static JsonObject? Named(JsonNode? list, string id) => (list as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(o => Text(o["id"]) == id);

    /// <summary>An id as the interface makes them (ids.ts).</summary>
    private static string NewId() => Guid.NewGuid().ToString("D");

    /// <summary>What a person typed on the device, built anew: no control characters and nothing blank around it, on one
    /// line; <paramref name="lines"/>: a note keeps its line breaks and tabs.</summary>
    private static string Cleaned(string text, bool lines = false)
    {
        var kept = new StringBuilder(text.Length);
        foreach (var c in text.ReplaceLineEndings("\n"))
            if (c is '\n' or '\t') kept.Append(lines ? c : ' ');
            else if (!char.IsControl(c)) kept.Append(c);
        return kept.ToString().Trim();
    }

    /// <summary>Refused rather than cut: nothing a person wrote goes missing.</summary>
    private static string Measured(string text, int max) => text.Length <= max ? text
        : throw new InvalidOperationException("Dieser Text ist zu lang (eine Aufgabe hat höchstens 200 Zeichen, eine Überschrift 60, eine Notiz 20.000).");
}

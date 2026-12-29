using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

// Built widgets on a phone or tablet (Android app plan, lane L8b; RemoteFieldPolicy.Launch.cs sends the field "custom").
// A device gets what the blocks show – layout, labels, colours, numbers, rules, embedded pictures, the data sources as
// its own state names them – and of each action only what it is: never a shortcut id, an address, an entity, an audio
// profile or anything else a tap would use. A tap sends the widget's and the block's id ("custom.run"); the PC takes the
// action from its saved profile (RemoteCommands.Launch.cs).
public static partial class RemoteProjection
{
    /// <summary>The builder's data sources that name nothing of the PC: a fixed field of the state the device already
    /// gets with its data areas.</summary>
    private static readonly FrozenSet<string> PlainSourceKinds = new[] { "media", "network", "time", "discord", "audio", "game", "deck", "system" }.ToFrozenSet(StringComparer.Ordinal);
    /// <summary>At most this many blocks (custom.ts validCustom).</summary>
    private const int MaxBlocks = 12;

    /// <summary>Whether the answers' last line (<see cref="Scrub"/>, <see cref="Clean"/>) leaves <paramref name="text"/> as
    /// it is: no file address and no address of the dashboard's own hosts (those are rewritten or removed, whatever the
    /// device's data areas). A device's question before a start must show exactly the PC's rows
    /// (RemoteCommands.Launch.cs); one that would not stays on the PC.</summary>
    internal static bool KeptInAnswers(string text) => ReferenceEquals(Clean(text, KeepCheck), text);

    /// <summary>A context for <see cref="KeptInAnswers"/> only (every data area, so an allowed picture would be rewritten
    /// too and counts as changed).</summary>
    private static readonly Ctx KeepCheck = new(RemoteScopes.All, new RemoteHandles(), "m/check", null);

    /// <summary>A built widget ("custom") as a device gets it, or null when no block is left.</summary>
    private static JsonObject? BuiltWidget(JsonNode value, Ctx ctx)
    {
        if (value is not JsonObject custom || Pick(custom, "layout", "columns") is not { } kept) return null;
        var blocks = new JsonArray();
        foreach (var node in (custom["blocks"] as JsonArray ?? []).Take(MaxBlocks))
            if (BuiltBlock(node, ctx) is { } block) blocks.Add(block);
        if (blocks.Count == 0) return null;
        kept["blocks"] = blocks;
        return kept;
    }

    /// <summary>Shaped like a name of EmberDeck's own (newer.ts, nameLike).</summary>
    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_.:-]{0,39}\z")]
    private static partial Regex SignName();

    private static JsonObject? BuiltBlock(JsonNode? node, Ctx ctx)
    {
        if (node is not JsonObject source || Pick(source, "id", "type", "label", "text", "unit", "decimals", "min", "max", "size", "color") is not { } block
            || Str(block["id"]) is null) return null;
        // Of a later version: its name and a type of no block, so the device says that it needs a newer EmberDeck.
        if (NewerValues.InBlock(source))
        {
            var named = Pick(source, "id", "type", "label", "size")!;
            named["type"] = NewerValues.Placeholder;
            return named;
        }
        // The button's symbol by its name in the interface's list (editor/signs.ts), and whether a state is said in a word.
        if (Str(source["sign"]) is { } sign && SignName().IsMatch(sign)) block["sign"] = sign;
        if (source["word"] is JsonValue word && word.TryGetValue<bool>(out var said)) block["word"] = said;
        // Embedded pictures only (the builder stores nothing else).
        if (DataImage(Str(source["image"]), 400_000) is { } picture) block["image"] = picture;
        // A button that starts a program shows the program's picture (custom.ts, startsPicture). The device gets the picture alone, as
        // with a card of shortcuts: never which shortcut it is of.
        if (Str(source["type"]) == "button" && Str(source["sign"]) is { } own && source["action"] is JsonObject starts && Str(starts["kind"]) == "shortcut"
            && Str(starts["id"]) is { } started && ctx.Icons != null && ctx.Icons.TryGetValue(started, out var picked) && (own == "app" || own == picked.Sign)
            && (DataImage(picked.Icon, 400_000) ?? Image(picked.Icon, ctx)) is { } program) block["image"] = program;
        if (BlockSource(source["source"], ctx, 0) is { } data) block["source"] = data;
        if (Each(source["rules"], rule => Pick(rule, "op", "value", "color", "hide")) is { } rules) block["rules"] = rules;
        foreach (var key in new[] { "action", "longAction" })
            if (BlockAction(source[key]) is { } action) block[key] = action;
        return block;
    }

    /// <summary>A data source as the device's state names it: a sensor only with the data area System (its id as in the
    /// state, device parts as handles), a Home Assistant value only with Smart Home, a formula with the variables that
    /// are left (two levels, as the builder allows).</summary>
    private static JsonObject? BlockSource(JsonNode? node, Ctx ctx, int depth)
    {
        if (node is not JsonObject source || depth > 2) return null;
        switch (Str(source["kind"]))
        {
            case "sensor":
                return ctx.Has(RemoteScopes.System) && Str(source["id"]) is { Length: <= 300 } id ? new JsonObject { ["kind"] = "sensor", ["id"] = SensorId(id, ctx) } : null;
            case "ha":
                return ctx.Has(RemoteScopes.HomeAssistant) && Str(source["entity"]) is { Length: <= 255 } entity ? new JsonObject { ["kind"] = "ha", ["entity"] = entity } : null;
            case "formula":
                if (Str(source["expr"]) is not { Length: <= 200 } expr || source["vars"] is not JsonObject vars) return null;
                var kept = new JsonObject();
                foreach (var (name, value) in vars)
                    if (BlockSource(value, ctx, depth + 1) is { } projected) kept[name] = projected;
                return new JsonObject { ["kind"] = "formula", ["expr"] = expr, ["vars"] = kept };
            case { } kind when PlainSourceKinds.Contains(kind):
                return Pick(source, "kind", "field");
            default:
                return null;
        }
    }

    /// <summary>What a block's action is: its kind, and for a PC action and one of the builder's own actions their fixed
    /// name (the device names them in its question and on the button). Nothing a tap would use.</summary>
    private static JsonObject? BlockAction(JsonNode? node)
    {
        if (node is not JsonObject action || Str(action["kind"]) is not { } kind) return null;
        return kind switch
        {
            "power" or "deck" => Str(action["action"]) is { Length: > 0 and <= 32 } name && name.All(char.IsAsciiLetter)
                ? new JsonObject { ["kind"] = kind, ["action"] = name } : null,
            "shortcut" or "url" or "ha" or "audio" => new JsonObject { ["kind"] = kind },
            _ => null,
        };
    }
}

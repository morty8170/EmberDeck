using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Steps;

/// <summary>
/// One step, read from the profile's JSON field by field: whatever else stands there is dropped, so nothing runs that was
/// not checked, shown in the question and part of the approved content (<see cref="StepEntry.Content"/>). Reading touches
/// no file, no network and no Windows setting.
/// </summary>
public sealed partial record Step(StepRow Row, string Target, string? Word, double? Number, string? Arguments, string? WorkingDirectory, bool Confirm)
{
    public string Kind => Row.Kind;

    /// <summary>File types "Datei öffnen" opens: texts, tables, pictures, sound and film. Never a program, a link, a web page
    /// or an Office file made for macros; those are "Skript ausführen", which binds the answer to the file's content. The answer
    /// here holds for the path only, and an OpenDocument or RTF file can hold active content its own program asks about.</summary>
    internal static readonly IReadOnlySet<string> FileTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
    {
        ".txt", ".md", ".log", ".csv", ".json", ".pdf", ".docx", ".xlsx", ".pptx", ".odt", ".ods", ".odp", ".rtf",
        ".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp", ".heic", ".mp3", ".wav", ".flac", ".m4a", ".ogg",
        ".mp4", ".mkv", ".mov", ".webm", ".avi",
    };

    /// <summary>A step that goes one further from where things are: each quick tap counts.</summary>
    public bool CountsEachTap => (Kind, Target) is ("volume", "up" or "down") or ("media", "next" or "previous") or ("powerplan" or "view", "next");

    private static readonly string[] Switches = ["on", "off", "toggle"];

    /// <summary>The step, or an <see cref="InvalidDataException"/> with a text of the host. <paramref name="tile"/>: a
    /// shortcut of its own, which may also be one of the three Windows tiles ("system").</summary>
    public static Step Parse(JsonNode? node, bool tile = false)
    {
        if (node is not JsonObject step) throw Incomplete();
        if (step.ContainsKey("steps")) throw new InvalidDataException("Verschachtelte Aktionsketten sind nicht erlaubt.");
        var kind = Text(step["type"]);
        if (!StepTable.KnownKind(kind) || (kind == "system" && !tile)) throw new InvalidDataException(StepTable.Unknown);
        if (Text(step["target"]) is not { Length: > 0 and <= StepTable.MaxTarget } target || StepTable.Find(kind, target) is not { } row) throw Incomplete();
        var confirm = step["confirm"] switch { null => false, JsonValue v when v.TryGetValue<bool>(out var on) => on, _ => throw Incomplete() };
        // Only these kinds take them; a field another kind carries does nothing and is dropped.
        string? arguments = null, folder = null;
        if (kind is "app" or "script" or "claude" or "codex") arguments = Optional(step["arguments"], StepTable.MaxTarget);
        if (kind is "app" or "script") folder = Optional(step["workingDirectory"], StepTable.MaxFolder);
        if (kind is "claude" or "codex" && arguments is null) throw Incomplete();
        CheckTarget(kind!, target);
        var (word, number) = Value(row.Value, kind!, target, step["value"]);
        return new Step(row, target, word, number, arguments, folder, confirm);
    }

    /// <summary>The step as the profile holds it, with exactly the fields that count.</summary>
    public JsonObject Json()
    {
        var json = new JsonObject { ["type"] = Kind, ["target"] = Target };
        if (Word is not null) json["value"] = Word;
        else if (Number is { } number) json["value"] = number;
        if (Arguments is not null) json["arguments"] = Arguments;
        if (WorkingDirectory is not null) json["workingDirectory"] = WorkingDirectory;
        if (Confirm) json["confirm"] = true;
        return json;
    }

    /// <summary>When this step asks on the PC: what its kind asks by itself, more with arguments, a start folder other than the
    /// program's own (it decides which files the program finds), a network folder (opening it signs in there) and a Home
    /// Assistant script; always when it is marked.</summary>
    public StepAsk Asks
    {
        get
        {
            if (Confirm) return StepAsk.Always;
            var more = Kind switch
            {
                "app" or "script" => Arguments is not null || ForeignFolder,
                "folder" => LauncherService.IsNetworkPath(Target),
                "ha" => Target.StartsWith("script.", StringComparison.Ordinal),
                _ => false,
            };
            return more && Row.Asks == StepAsk.Never ? StepAsk.Once : Row.Asks;
        }
    }
    private bool ForeignFolder => WorkingDirectory is not null
        && !string.Equals(Path.TrimEndingDirectorySeparator(WorkingDirectory), Path.GetDirectoryName(Target), StringComparison.OrdinalIgnoreCase);

    private static void CheckTarget(string kind, string target)
    {
        switch (kind)
        {
            case "url":
                WebPage(target);
                break;
            case "hotkey":
                LauncherService.KeySequence(target);
                break;
            case "text":
                if (target.Length > StepTable.MaxText || !Typed(target)) throw Incomplete();
                break;
            case "file":
                // The last ":" may only be the drive's: "plan.pdf:hidden" names another stream of the file.
                if (target.LastIndexOf(':') > 1 || !FileTypes.Contains(Path.GetExtension(target))) throw Incomplete();
                break;
            case "package" when !PackageId().IsMatch(target):
            case "spotify" when !SpotifyUri().IsMatch(target):
            case "focus" when !ProgramName(target):
            case "powerplan" when target != "next" && !Guid.TryParseExact(target, "D", out _):
            case "ha" when HaValue(target) == HaLevel.Never:
            case "game" or "theme" or "timer" or "audio" or "hdr" or "brightness" or "oled" or "audiodevice" when target.Length > 300 || target.Any(char.IsControl):
                throw Incomplete();
        }
    }

    /// <summary>The address of a web page, or the launcher's text: only http and https, with "//" and a host as stepCheck.ts
    /// wants it.</summary>
    internal static Uri WebPage(string target) =>
        WebAddress().IsMatch(target) && Uri.TryCreate(target, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" ? uri : throw new InvalidDataException("Nur HTTP- und HTTPS-Webseiten sind erlaubt.");

    /// <summary>A program's name: 1 to 100 characters (an emoji is one), nothing a file name cannot have and nothing
    /// invisible. Read rune by rune, because a .NET pattern takes each half of an emoji for a broken character.</summary>
    private static bool ProgramName(string name)
    {
        var count = 0;
        for (var i = 0; i < name.Length; count++)
        {
            if (System.Text.Rune.DecodeFromUtf16(name.AsSpan(i), out var rune, out var used) != System.Buffers.OperationStatus.Done) return false;
            if (System.Text.Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.PrivateUse or UnicodeCategory.OtherNotAssigned
                || (rune.IsAscii && "\\/:*?\"<>|".Contains((char)rune.Value))) return false;
            i += used;
        }
        return count is >= 1 and <= 100;
    }

    /// <summary>What can be typed: no control character but line break and tab, no other line or paragraph separator (a
    /// program could take one for Enter), and none that turns the direction of the text around (the question could not show it
    /// honestly).</summary>
    private static bool Typed(string text) => text.All(c => !(char.IsControl(c) && c is not ('\n' or '\t')) && c is not ('\u2028' or '\u2029')
        && c is not ('\u061C' or '\u200E' or '\u200F' or (>= '\u202A' and <= '\u202E') or (>= '\u2066' and <= '\u2069')));

    /// <summary>What a Home Assistant entity accepts here.</summary>
    internal enum HaLevel { Never, OnlyOn, Switch, Level }
    /// <summary>By domain, as for the home switches: never locks, alarm panels, cameras or thermostats; scripts and scenes can
    /// only be started.</summary>
    internal static HaLevel HaValue(string entity) => !Entity().IsMatch(entity) ? HaLevel.Never : entity[..entity.IndexOf('.')] switch
    {
        "light" or "fan" or "cover" or "media_player" => HaLevel.Level,
        "switch" or "input_boolean" => HaLevel.Switch,
        "script" or "scene" => HaLevel.OnlyOn,
        _ => HaLevel.Never,
    };

    private static (string? Word, double? Number) Value(StepValue wanted, string kind, string target, JsonNode? node)
    {
        var word = Text(node);
        var number = node is JsonValue value && value.GetValueKind() == JsonValueKind.Number
            && double.TryParse(value.ToJsonString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && double.IsFinite(n) ? n : (double?)null;
        (string?, double?) Whole(int min, int max) => number is { } x && x >= min && x <= max && x == Math.Floor(x) ? (null, x) : throw Incomplete();
        switch (wanted)
        {
            case StepValue.None: return node is null ? (null, null) : throw Incomplete();
            case StepValue.Switch: return word is not null && Switches.Contains(word) ? (word, null) : throw Incomplete();
            case StepValue.Percent: return Whole(0, 100);
            case StepValue.Change: return Whole(1, 50);
            case StepValue.TimerMinutes: return Whole(1, 1440);
            case StepValue.SleepMinutes: return Whole(1, 720);
            case StepValue.Seconds: return number is >= 0.5 and <= 30 ? (null, number) : throw Incomplete();
            case StepValue.Channel: return word is not null && Snowflake().IsMatch(word) ? (word, null) : throw Incomplete();
            case StepValue.DeviceName: return node is null ? (null, null) : word is { Length: > 0 and <= 200 } ? (word, null) : throw Incomplete();
            case StepValue.Terminal: return node is null ? (null, null) : word == "terminal" ? (word, null) : throw Incomplete();
            case StepValue.Home:
                var level = HaValue(target);
                if (word is not null) return level == HaLevel.OnlyOn ? word == "on" ? (word, null) : throw Incomplete() : Switches.Contains(word) ? (word, null) : throw Incomplete();
                return level == HaLevel.Level ? Whole(0, 100) : throw Incomplete();
            default: throw Incomplete();
        }
    }

    private static InvalidDataException Incomplete() => new(StepTable.Incomplete);
    /// <summary>Missing or blank: null. Too long or no text: refused.</summary>
    private static string? Optional(JsonNode? node, int max) => node is null ? null
        : Text(node) is not { } text || text.Length > max ? throw Incomplete() : string.IsNullOrWhiteSpace(text) ? null : text;
    internal static string? Text(JsonNode? node) => node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;

    /// <summary>Package family name and app id, as Windows writes them ("Example.Notes_8wekyb3d8bbwe!App").</summary>
    [GeneratedRegex(@"\A[A-Za-z0-9.\-]{3,50}_[a-z0-9]{13}![A-Za-z0-9.\-_]{1,64}\z", RegexOptions.CultureInvariant)] private static partial Regex PackageId();
    [GeneratedRegex(@"\Aspotify:(playlist|album|artist|track|episode):[A-Za-z0-9]{1,64}\z", RegexOptions.CultureInvariant)] private static partial Regex SpotifyUri();
    [GeneratedRegex(@"\A\s*https?:[\\/]{2}[^\\/]", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)] private static partial Regex WebAddress();
    [GeneratedRegex(@"\A[a-z_]{1,40}\.[a-z0-9_]{1,200}\z", RegexOptions.CultureInvariant)] private static partial Regex Entity();
    [GeneratedRegex(@"\A[0-9]{15,21}\z", RegexOptions.CultureInvariant)] private static partial Regex Snowflake();
}

/// <summary>A shortcut read as a whole: one action, or a chain of 1 to 12 steps. One step that is unknown or broken and
/// nothing of it runs.</summary>
public sealed record StepEntry(string? Id, string Label, bool Chain, bool Confirm, IReadOnlyList<Step> Steps)
{
    public static StepEntry Parse(JsonNode? node)
    {
        if (node is not JsonObject entry) throw new InvalidDataException(StepTable.Incomplete);
        string? id = Step.Text(entry["id"]);
        var label = Step.Text(entry["label"]) ?? "";
        if (!entry.ContainsKey("steps"))
        {
            var only = Step.Parse(entry, tile: true);
            if (only.Kind == "wait") throw new InvalidDataException(StepTable.Incomplete);
            return new StepEntry(id, label, false, only.Confirm, [only]);
        }
        if (entry["steps"] is not JsonArray list || list.Count is 0 or > StepTable.MaxSteps) throw new InvalidDataException("Aktionsketten benötigen 1 bis 12 Schritte.");
        var confirm = entry["confirm"] switch { null => false, JsonValue v when v.TryGetValue<bool>(out var on) => on, _ => throw new InvalidDataException(StepTable.Incomplete) };
        var steps = list.Select(step => Step.Parse(step)).ToList();
        if (steps.Where(s => s.Kind == "wait").Sum(s => s.Number ?? 0) > StepTable.MaxWait) throw new InvalidDataException(StepTable.WaitTooLong);
        if (steps.SkipLast(1).Any(s => s.Kind == "power")) throw new InvalidDataException(StepTable.PowerLast);
        // A Windows tile with steps only comes from a file or an old editor: it asks like a marked one (threat model T2).
        return new StepEntry(id, label, true, confirm || Step.Text(entry["type"]) == "system", steps);
    }

    /// <summary>When the entry asks on the PC: as the riskiest of its steps, always when it is marked.</summary>
    public StepAsk Asks => Confirm ? StepAsk.Always : Steps.Max(s => s.Asks);

    /// <summary>The exact content an answer holds for: every field of every step in order. Not the tile's id or name, which
    /// change nothing about what runs.</summary>
    internal string Content => new JsonArray([.. Steps.Select(s => (JsonNode)s.Json())]).ToJsonString();
}

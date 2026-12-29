using System.Globalization;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Steps;

/// <summary>
/// What the profile says about when a shortcut, a step or an action of a built widget asks (the interface's layer:
/// actions/asking.ts). "confirm" alone: the person wants to be asked every time, or it is an import from before 0.36; the two
/// cannot be told apart. "imported": came from a file and was not agreed to yet; its "confirm" is only there for older versions.
/// "imported": "always": both. Anything else in "imported" counts as came from a file.
/// </summary>
public readonly record struct StepMark(bool EveryTime, bool Imported)
{
    public static StepMark Read(JsonObject node)
    {
        var confirm = node["confirm"] switch { null => false, JsonValue v when v.TryGetValue<bool>(out var on) => on, _ => throw new InvalidDataException(StepTable.Incomplete) };
        var imported = node["imported"] is { } origin && !(origin is JsonValue no && no.TryGetValue<bool>(out var set) && !set);
        return new StepMark(imported ? Step.Text(node["imported"]) == "always" : confirm, imported);
    }

    public void Write(JsonObject node)
    {
        if (EveryTime || Imported) node["confirm"] = true;
        if (Imported) node["imported"] = EveryTime ? "always" : true;
    }
}

/// <summary>
/// One step, read from the profile's JSON field by field: whatever else stands there is dropped, so nothing runs that was
/// not checked and shown in the question. Reading touches no file, no network and no Windows setting.
/// </summary>
public sealed partial record Step(StepRow Row, string Target, string? Word, double? Number, string? Arguments, string? WorkingDirectory, StepMark Mark)
{
    public string Kind => Row.Kind;

    /// <summary>File types "Datei öffnen" opens: texts, tables, pictures, sound and film. Never a program, a link, a web page
    /// or an Office file made for macros. An OpenDocument or RTF file can hold active content its own program asks about.</summary>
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
        var mark = StepMark.Read(step);
        // Only these kinds take them; a field another kind carries does nothing and is dropped.
        string? arguments = null, folder = null;
        if (kind is "app" or "script" or "claude" or "codex") arguments = Optional(step["arguments"], StepTable.MaxTarget);
        if (kind is "app" or "script") folder = Optional(step["workingDirectory"], StepTable.MaxFolder);
        if (kind is "claude" or "codex" && arguments is null) throw Incomplete();
        CheckTarget(kind!, target);
        var (word, number) = Value(row.Value, kind!, target, step["value"]);
        return new Step(row, target, word, number, arguments, folder, mark);
    }

    /// <summary>The step as the profile holds it, with exactly the fields that count.</summary>
    public JsonObject Json()
    {
        var json = new JsonObject { ["type"] = Kind, ["target"] = Target };
        if (Word is not null) json["value"] = Word;
        else if (Number is { } number) json["value"] = number;
        if (Arguments is not null) json["arguments"] = Arguments;
        if (WorkingDirectory is not null) json["workingDirectory"] = WorkingDirectory;
        Mark.Write(json);
        return json;
    }

    /// <summary>What the step does, whatever way it is written (<see cref="ForeignSteps"/> knows it by this): a path in its full
    /// form without the case of A to Z and slash direction, the start folder that counts, the address that is opened, the keys that are
    /// pressed. Not the marks.</summary>
    internal string Content => new JsonArray(Kind, Kind switch
    {
        "app" or "script" or "file" or "folder" or "claude" or "codex" => PathKey(Target),
        "url" => WebPage(Target).AbsoluteUri,
        "hotkey" => string.Join('+', LauncherService.KeySequence(Target).Where(k => !k.Up).Select(k => k.Key)),
        "powerplan" => Target.ToUpperInvariant(),
        _ => Target,
    }, Word, Number, Arguments?.Trim(), Kind is "app" or "script" ? PathKey(WorkingDirectory ?? Path.GetDirectoryName(Target) ?? "") : null).ToJsonString();

    private static string PathKey(string path)
    {
        try { path = Path.GetFullPath(path.Trim()); }
        catch (Exception ex) when (ex is ArgumentException or IOException or NotSupportedException) { /* no path at all: as it is written */ }
        // Only A to Z: Windows keeps folders apart that ToUpperInvariant makes the same (a long s and an S), and in doubt a path is
        // another one.
        return string.Concat(Path.TrimEndingDirectorySeparator(path).Select(c => char.IsAsciiLetterLower(c) ? (char)(c - 32) : c));
    }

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
            case "theme" when !ThemeId().IsMatch(target):
            case "game" or "timer" or "audio" or "hdr" or "brightness" or "oled" or "audiodevice" when target.Length > 300 || target.Any(char.IsControl):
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
    internal enum HaLevel { Never, OnlyOn, OnlyToggle, Switch, Level }
    /// <summary>By domain, as for the home switches: never locks, alarm panels or cameras; scripts and scenes can only be started. A
    /// thermostat has no plain on and off, but buttons of own widgets hold one since long before 0.36: it stays a step, and
    /// <see cref="HomeAssistantService.SwitchProblem"/> says in its own words why nothing happens.</summary>
    internal static HaLevel HaValue(string entity) => !Entity().IsMatch(entity) ? HaLevel.Never : entity[..entity.IndexOf('.')] switch
    {
        "light" or "fan" or "cover" or "media_player" => HaLevel.Level,
        "switch" or "input_boolean" => HaLevel.Switch,
        "script" or "scene" => HaLevel.OnlyOn,
        "climate" => HaLevel.OnlyToggle,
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
            // Missing: the screen the person works on. Which screen a key stands for only this PC knows.
            case StepValue.Screen: return node is null ? (null, null) : word is not null && Capture.CaptureNeeds.IsKey(word) && word.StartsWith("screen:", StringComparison.Ordinal) ? (word, null) : throw Incomplete();
            case StepValue.Switch: return word is not null && Switches.Contains(word) ? (word, null) : throw Incomplete();
            case StepValue.Percent: return Whole(0, 100);
            case StepValue.Change: return Whole(1, 50);
            case StepValue.TimerMinutes: return Whole(1, 1440);
            case StepValue.SleepMinutes: return Whole(1, 720);
            case StepValue.Seconds: return number is >= 0.5 and <= 30 ? (null, number) : throw Incomplete();
            case StepValue.ClipSeconds: return node is null ? (null, null) : Whole(Capture.CaptureNeeds.Shortest, Capture.CaptureNeeds.Longest);
            case StepValue.Channel: return word is not null && Snowflake().IsMatch(word) ? (word, null) : throw Incomplete();
            case StepValue.DeviceName: return node is null ? (null, null) : word is { Length: > 0 and <= 200 } ? (word, null) : throw Incomplete();
            case StepValue.Terminal: return node is null ? (null, null) : word == "terminal" ? (word, null) : throw Incomplete();
            case StepValue.Home:
                var level = HaValue(target);
                if (word is not null) return level switch { HaLevel.OnlyOn => word == "on", HaLevel.OnlyToggle => word == "toggle", _ => Switches.Contains(word) } ? (word, null) : throw Incomplete();
                return level == HaLevel.Level ? Whole(0, 100) : throw Incomplete();
            default: throw Incomplete();
        }
    }

    private static InvalidDataException Incomplete() => new(StepTable.Incomplete);
    /// <summary>Missing or blank: null. Too long or no text: refused.</summary>
    private static string? Optional(JsonNode? node, int max) => node is null ? null
        : Text(node) is not { } text || text.Length > max ? throw Incomplete() : string.IsNullOrWhiteSpace(text) ? null : text;
    /// <summary>The text of a field; null for anything else, and for one with half a character (JsonText), which .NET cannot read.</summary>
    internal static string? Text(JsonNode? node)
    {
        try { return node is JsonValue v && v.TryGetValue<string>(out var s) ? s : null; }
        catch (InvalidOperationException) { return null; }
    }

    /// <summary>Package family name and app id, as Windows writes them ("Example.Notes_8wekyb3d8bbwe!App").</summary>
    [GeneratedRegex(@"\A[A-Za-z0-9.\-]{3,50}_[a-z0-9]{13}![A-Za-z0-9.\-_]{1,64}\z", RegexOptions.CultureInvariant)] private static partial Regex PackageId();
    [GeneratedRegex(@"\Aspotify:(playlist|album|artist|track|episode):[A-Za-z0-9]{1,64}\z", RegexOptions.CultureInvariant)] private static partial Regex SpotifyUri();
    [GeneratedRegex(@"\A\s*https?:[\\/]{2}[^\\/]", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)] private static partial Regex WebAddress();
    /// <summary>A built-in theme ("preset:cats") or an own one, as themes.ts checks its id.</summary>
    [GeneratedRegex(@"\A[A-Za-z0-9_:-]{1,64}\z", RegexOptions.CultureInvariant)] private static partial Regex ThemeId();
    [GeneratedRegex(@"\A[a-z_]{1,40}\.[a-z0-9_]{1,200}\z", RegexOptions.CultureInvariant)] private static partial Regex Entity();
    [GeneratedRegex(@"\A[0-9]{15,21}\z", RegexOptions.CultureInvariant)] private static partial Regex Snowflake();
}

/// <summary>A shortcut read as a whole: one action, or a chain of 1 to 12 steps. One step that is unknown or broken and
/// nothing of it runs.</summary>
public sealed record StepEntry(string? Id, string Label, bool Chain, StepMark Mark, IReadOnlyList<Step> Steps)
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
            return new StepEntry(id, label, false, only.Mark, [only]);
        }
        if (entry["steps"] is not JsonArray list || list.Count is 0 or > StepTable.MaxSteps) throw new InvalidDataException("Aktionsketten benötigen 1 bis 12 Schritte.");
        var mark = StepMark.Read(entry);
        var steps = list.Select(step => Step.Parse(step)).ToList();
        if (steps.Where(s => s.Kind == "wait").Sum(s => s.Number ?? 0) > StepTable.MaxWait) throw new InvalidDataException(StepTable.WaitTooLong);
        if (steps.SkipLast(1).Any(s => s.Kind == "power")) throw new InvalidDataException(StepTable.PowerLast);
        // A Windows tile with steps only comes from a file or an old editor: it asks every time (threat model T2).
        if (Step.Text(entry["type"]) == "system") mark = mark with { EveryTime = true };
        return new StepEntry(id, label, true, mark, steps);
    }

    /// <summary>The person's switch "Jedes Mal fragen", or a mark from before 0.36, on the whole entry or on one of its steps.</summary>
    public bool EveryTime => Mark.EveryTime || Steps.Any(s => s.Mark.EveryTime);

    /// <summary>What the entry does: every step in order. Not the tile's id, name or marks.</summary>
    internal string Content => string.Join('\n', Steps.Select(s => s.Content));
}

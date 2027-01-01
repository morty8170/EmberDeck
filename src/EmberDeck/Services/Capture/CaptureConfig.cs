using System.Collections.Immutable;
using System.Globalization;
using System.Security.Cryptography;
using EmberDeck.Services.Remote;

namespace EmberDeck.Services.Capture;

/// <summary>A screen a card has chosen. Its key in the card is random and says nothing; the screen stands only here.</summary>
/// <param name="Monitor"><see cref="MonitorInfo.Id"/>.</param>
internal sealed record SavedScreen(string Monitor, DateTimeOffset Added);

/// <summary>The last self-test of an encoder: for which card and driver, at which size, and how it ended.</summary>
internal sealed record EncoderCheck(string Card, string Size, bool Ok);

/// <summary>Everything the person has chosen about captures on this PC. The defaults are those of a new PC.</summary>
internal sealed record CaptureChoices
{
    public CaptureMode Mode { get; init; } = CaptureMode.Off;
    /// <summary>The last one that was on, for a switch that only knows on and off.</summary>
    public CaptureMode LastMode { get; init; } = CaptureMode.Games;
    /// <summary>The question about the last seconds was answered with yes at least once.</summary>
    public bool Asked { get; init; }
    /// <summary>EmberDeck went down while clips were starting: off until the person tries again.</summary>
    public bool Crashed { get; init; }
    /// <summary>"auto" or 16 hex of <see cref="Screens"/>.</summary>
    public string ClipScreen { get; init; } = "auto";
    public CaptureQuality Quality { get; init; } = CaptureQuality.Normal;
    public bool Sound { get; init; } = true;
    public bool Copy { get; init; } = true;
    /// <summary>Own folders as whole paths on a drive; null: Windows' folders.</summary>
    public string? ShotFolder { get; init; }
    public string? ClipFolder { get; init; }
    public CaptureHotkeys Hotkeys { get; init; } = new(null, null);
    /// <summary>How many seconds the keyboard shortcut for clips saves; null: everything that is kept.</summary>
    public int? ClipLength { get; init; }
    /// <summary>How often the line that explains the area was shown.</summary>
    public int AreaHints { get; init; }
    public IReadOnlyDictionary<string, SavedScreen> Screens { get; init; } = ImmutableDictionary<string, SavedScreen>.Empty;
    /// <summary>The paired phones and tablets (<see cref="RemoteDevice.Id"/>) that use the key "Letzte 30 s" of their Gaming page. That page
    /// stands in no profile, so only this says that the PC has to keep 30 seconds for it, once they are switched on.</summary>
    public IReadOnlyList<string> ClipDevices { get; init; } = [];
    public EncoderCheck? Encoder { get; init; }

    /// <summary>The person has chosen when seconds are kept. Anything but off counts as a yes to the question and as another
    /// try after a crash.</summary>
    public CaptureChoices With(CaptureMode mode) =>
        mode == CaptureMode.Off ? this with { Mode = mode } : this with { Mode = mode, LastMode = mode, Asked = true, Crashed = false };
}

/// <summary>capture.json in the data folder. Only this file decides whether seconds are kept, with which sound and where files go,
/// never the profile: an imported or shared one starts nothing, and one that would where a yes was only left over ends that yes
/// (<see cref="CaptureService.ProfileChanged"/>). Whatever is damaged or unknown in it becomes the
/// default, and then nothing is kept until the person has been asked again: the old yes was for other values, and a device would go by it. Safe
/// on every thread.</summary>
internal sealed class CaptureConfig
{
    public const int MaxScreens = 32;
    private const int MostHints = 5, LongestText = 300;
    private const string Auto = "auto";
    private readonly string _path;
    private readonly object _gate = new();
    /// <summary>Changes made while the file could not be read; they go on top of it once it can.</summary>
    private readonly List<Func<CaptureChoices, CaptureChoices>> _waiting = [];
    private volatile bool _unread;
    private volatile CaptureChoices _current;

    public CaptureConfig(string? path = null)
    {
        _path = path ?? AppPaths.FilePath("capture.json");
        var read = Load();
        _unread = read == null;
        _current = read ?? new CaptureChoices();
    }

    /// <summary>What counts now. Ask again each time instead of keeping it: a file that another program held at the start is read
    /// as soon as it is free.</summary>
    public CaptureChoices Current
    {
        get
        {
            if (_unread) lock (_gate) Readable();
            return _current;
        }
    }

    /// <summary>Whether the file has been read, if need be now. Changes made until then go on top of it and are written.</summary>
    private bool Readable()
    {
        if (!_unread) return true;
        if (Load() is not { } read) return false;
        _current = _waiting.Aggregate(read, (so, next) => Checked(next(so), out _));
        _unread = false; // last: who sees it does not take the lock
        if (_waiting.Count > 0) { _waiting.Clear(); Save(); }
        return true;
    }

    /// <summary>Changes the choices and writes them. Whatever the change gives is checked like the file.</summary>
    /// <returns>False: it stands for this run, but could not be written. Whoever switches something off for the person has to say so.</returns>
    public bool Update(Func<CaptureChoices, CaptureChoices> change)
    {
        lock (_gate)
        {
            var readable = Readable();
            _current = Checked(change(_current), out _);
            if (readable) return Save();
            // Never put defaults over a file that is only held by another program right now.
            _waiting.Add(change);
            return false;
        }
    }

    /// <summary>The key of a connected screen for a card; a new one when no card has chosen this screen before.</summary>
    /// <exception cref="CaptureException">The file with the known keys cannot be read right now. A second key for a screen would
    /// push out the one that saved cards use.</exception>
    public string ScreenKey(MonitorInfo screen, IReadOnlyList<MonitorInfo> monitors, DateTimeOffset now)
    {
        lock (_gate)
        {
            if (!Readable()) throw new CaptureException(CaptureError.Failed);
            foreach (var (known, monitor) in CaptureScreens.Connected(_current.Screens, monitors)) if (monitor.Id == screen.Id) return known;
            var key = Convert.ToHexString(RandomNumberGenerator.GetBytes(8)).ToLowerInvariant();
            Update(c => c with { Screens = c.Screens.ToImmutableDictionary().Add(key, new SavedScreen(screen.Id, now)) });
            return key;
        }
    }

    /// <summary>Forgets screens that no saved profile uses. A fresh choice stays for a day (an undone change, a profile not
    /// saved yet), and so does the one for clips.</summary>
    public int Prune(Func<string, bool> used, DateTimeOffset now)
    {
        lock (_gate)
        {
            if (!Readable()) return 0;
            var unused = _current.Screens.Where(s => s.Key != _current.ClipScreen && now - s.Value.Added > ProfileReferences.Grace && !used(s.Key)).Select(s => s.Key).ToArray();
            if (unused.Length > 0) Update(c => c with { Screens = c.Screens.ToImmutableDictionary().RemoveRange(unused) });
            return unused.Length;
        }
    }

    /* ---------------- reading, checking, writing ---------------- */

    /// <summary>What the file says; the defaults without one; null when it could not be read this time.</summary>
    private CaptureChoices? Load()
    {
        JsonObject? json;
        try { json = AtomicFile.TryReadJson(_path, "capture-config"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { if (!_unread) Log.Error("capture-config", ex); return null; } // logged once, not at every look
        if (json == null) return new CaptureChoices();
        try { return Read(json); }
        catch (ArgumentException ex) { Log.Error("capture-config-broken", ex); return new CaptureChoices(); } // the same field twice
    }

    private static CaptureChoices Read(JsonObject json)
    {
        var usual = new CaptureChoices();
        var damaged = false;
        // A missing field is one of an older version: its default, no damage.
        T Field<T>(string name, T missing, Func<JsonNode?, (bool Ok, T Value)> read)
        {
            if (!json.TryGetPropertyValue(name, out var node)) return missing;
            var (ok, value) = read(node);
            if (!ok) damaged = true;
            return ok ? value : missing;
        }
        T Word<T>(string name, T missing) where T : struct, Enum => Field(name, missing, n => CaptureWords.Read<T>(Text(n)) is { } value ? (true, value) : (false, missing));
        bool Flag(string name, bool missing) => Field(name, missing, n => n is JsonValue v && v.TryGetValue<bool>(out var value) ? (true, value) : (false, missing));
        string? Folder(string name) => Field<string?>(name, null, n => (n == null || Text(n) != null, CaptureFiles.Whole(Text(n)) ?? Text(n)));
        var read = new CaptureChoices
        {
            Mode = Word("mode", usual.Mode), LastMode = Word("lastMode", usual.LastMode), Asked = Flag("asked", usual.Asked), Crashed = Flag("crashed", usual.Crashed),
            ClipScreen = Field("clipScreen", usual.ClipScreen, n => (Text(n) != null, Text(n) ?? Auto)), Quality = Word("quality", usual.Quality),
            Sound = Flag("sound", usual.Sound), Copy = Flag("copy", usual.Copy),
            ShotFolder = Folder("shotFolder"), ClipFolder = Folder("clipFolder"),
            Hotkeys = Field("hotkeys", usual.Hotkeys, n => (n is JsonObject, new CaptureHotkeys(Text((n as JsonObject)?["shot"]), Text((n as JsonObject)?["clip"])))),
            ClipLength = Field<int?>("clipLength", null, n => n == null ? (true, null) : n is JsonValue v && v.TryGetValue<int>(out var value) ? (true, value) : (false, null)),
            AreaHints = Field("areaHints", usual.AreaHints, n => n is JsonValue v && v.TryGetValue<int>(out var value) ? (true, value) : (false, 0)),
            Screens = Field("screens", usual.Screens, n => (n is JsonObject, Saved(n as JsonObject))),
            Encoder = Field("encoder", usual.Encoder, n => (n is null or JsonObject, Check(n as JsonObject))),
            ClipDevices = Field("clipDevices", usual.ClipDevices, n => n is JsonArray ids && ids.All(id => Text(id) != null) ? (true, [.. ids.Select(id => Text(id)!)]) : (false, usual.ClipDevices)),
        };
        var kept = Checked(read, out var repaired);
        return damaged || repaired ? kept with { Mode = CaptureMode.Off, Asked = false } : kept;
    }

    /// <summary>Every value within its bounds.</summary>
    /// <param name="repaired">One of them was not.</param>
    private static CaptureChoices Checked(CaptureChoices c, out bool repaired)
    {
        var screens = c.Screens.Where(s => IsHex(s.Key) && s.Value.Monitor.Length is > 0 and <= LongestText).OrderByDescending(s => s.Value.Added).ThenBy(s => s.Key, StringComparer.Ordinal)
            .DistinctBy(s => s.Value.Monitor).Take(MaxScreens).ToImmutableDictionary(StringComparer.Ordinal);
        var good = c with
        {
            // Nothing is kept before the person has said yes.
            Mode = c.Asked && Enum.IsDefined(c.Mode) ? c.Mode : CaptureMode.Off,
            LastMode = c.LastMode is CaptureMode.Games or CaptureMode.Always ? c.LastMode : CaptureMode.Games,
            ClipScreen = c.ClipScreen == Auto || IsHex(c.ClipScreen) ? c.ClipScreen : Auto,
            Quality = Enum.IsDefined(c.Quality) ? c.Quality : CaptureQuality.Normal,
            ShotFolder = CaptureFiles.Whole(c.ShotFolder), ClipFolder = CaptureFiles.Whole(c.ClipFolder),
            Hotkeys = new CaptureHotkeys(Combination(c.Hotkeys.Shot), Combination(c.Hotkeys.Clip)),
            ClipLength = c.ClipLength is { } length && CaptureNeeds.IsLength(length) ? length : null,
            AreaHints = Math.Clamp(c.AreaHints, 0, MostHints),
            Encoder = c.Encoder is { Card.Length: > 0 and <= LongestText, Size.Length: > 0 and <= LongestText } ? c.Encoder : null,
            // (The same list while nothing is wrong with it: another one would count as a repair.)
            ClipDevices = Known(c.ClipDevices) is var devices && devices.SequenceEqual(c.ClipDevices) ? c.ClipDevices : devices,
            Screens = screens,
        };
        repaired = good with { Screens = c.Screens } != c || screens.Count != c.Screens.Count;
        return good;
    }

    private bool Save()
    {
        var c = _current;
        var json = new JsonObject
        {
            ["version"] = 1, ["mode"] = CaptureWords.Word(c.Mode), ["lastMode"] = CaptureWords.Word(c.LastMode), ["asked"] = c.Asked, ["crashed"] = c.Crashed,
            ["clipScreen"] = c.ClipScreen, ["quality"] = CaptureWords.Word(c.Quality), ["sound"] = c.Sound, ["copy"] = c.Copy,
            ["shotFolder"] = c.ShotFolder, ["clipFolder"] = c.ClipFolder, ["hotkeys"] = new JsonObject { ["shot"] = c.Hotkeys.Shot, ["clip"] = c.Hotkeys.Clip }, ["clipLength"] = c.ClipLength, ["areaHints"] = c.AreaHints,
            ["screens"] = new JsonObject(c.Screens.OrderBy(s => s.Value.Added).Select(s => KeyValuePair.Create<string, JsonNode?>(s.Key,
                new JsonObject { ["monitor"] = s.Value.Monitor, ["added"] = s.Value.Added.ToString("O", CultureInfo.InvariantCulture) }))),
            ["clipDevices"] = new JsonArray([.. c.ClipDevices.Select(id => (JsonNode?)id)]),
            ["encoder"] = c.Encoder is { } e ? new JsonObject { ["card"] = e.Card, ["size"] = e.Size, ["ok"] = e.Ok } : null,
        };
        try { AtomicFile.WriteAllText(_path, json.ToJsonString(JsonOptions.Pretty)); return true; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("capture-config", ex); return false; }
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
    private static ImmutableDictionary<string, SavedScreen> Saved(JsonObject? json) => (json ?? []).Select(field => (field.Key, Monitor: Text((field.Value as JsonObject)?["monitor"]),
            Added: DateTimeOffset.TryParse(Text((field.Value as JsonObject)?["added"]), CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at) ? at : default))
        .ToImmutableDictionary(s => s.Key, s => new SavedScreen(s.Monitor ?? "", s.Added)); // an empty one is dropped, and noticed, by Checked
    private static EncoderCheck? Check(JsonObject? json) => json == null ? null
        : new(Text(json["card"]) ?? "", Text(json["size"]) ?? "", json["ok"] is JsonValue ok && ok.TryGetValue<bool>(out var value) && value);
    private static IReadOnlyList<string> Known(IReadOnlyList<string> devices) => [.. devices.Where(RemoteDeviceStore.ValidId).Distinct(StringComparer.Ordinal).TakeLast(RemoteDeviceStore.MaxDevices)];
    internal static bool IsHex(string text) => text.Length == 16 && text.All(char.IsAsciiHexDigitLower);
    private static string? Combination(string? text) => text != null && HotkeyService.TryParse(text, out _, out _) ? text : null;
}

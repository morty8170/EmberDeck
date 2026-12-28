using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Steps;

/// <summary>
/// What came from somebody else's file and was not agreed to yet, as the host itself saw it (threat model T2): it walks through
/// every file with actions before the interface gets it and knows each step again by what it does (<see cref="Step.Content"/>),
/// wherever the interface puts it and whatever it marks. The second layer are the marks in the profile (<see cref="StepMark"/>);
/// <see cref="StepRunner.Question"/> asks as soon as one of the two says foreign.
/// A file that was only read waits in memory. What of it a saved profile really holds goes into the file of the host
/// (foreign-steps.json, never part of the profile, because a profile can come from someone else) as a keyed fingerprint
/// (HMAC-SHA-256; the key is random and protected for this Windows account, DPAPI: without it a short text could be found by
/// trying). A yes takes it out again. Nothing is ever dropped to make room. Lost or damaged: the person's own shortcuts still do
/// not ask, and the marks still do.
/// </summary>
public sealed class ForeignSteps(string path)
{
    /// <summary>More different steps that ask than this in one file, and the whole file is refused.</summary>
    internal const int MaxInFile = 5000;
    // Host texts (German; English in en-host.ts).
    internal const string TooMany = "Diese Datei enthält zu viele Aktionen. Es wurde nichts übernommen.";
    internal const string Unclear = "Diese Datei ist beschädigt: Ein Feld steht doppelt darin. Es wurde nichts übernommen.";
    private const int KeyLength = 32;
    private static readonly byte[] Entropy = "emberdeck-foreign-steps"u8.ToArray();

    private readonly Lock _gate = new();
    /// <summary>One set per file that was read, the newest last.</summary>
    private readonly List<HashSet<string>> _waiting = [];
    /// <summary>What was put on the list (true) or taken off it (false) and is not in the file yet, because it is busy.</summary>
    private readonly Dictionary<string, bool> _unsaved = new(StringComparer.Ordinal);
    private HashSet<string>? _known;
    private byte[] _key = [];

    /// <summary>A file was read and goes to the interface next. Throws, and remembers nothing, when nobody could say what stands in
    /// it. <paramref name="own"/>: the profile of now; what the person has there already is not foreign, unless it is marked or on
    /// the list itself.</summary>
    public void Arrived(JsonNode file, JsonNode? own)
    {
        HashSet<string> found;
        // Read twice, a field has two meanings: the interface takes the last one.
        try { found = [.. Contents(file).Select(c => c.Content)]; }
        catch (ArgumentException) { throw new InvalidDataException(Unclear); }
        lock (_gate)
        {
            foreach (var (content, marked) in own is null ? [] : Contents(own))
                if (!marked && found.Contains(content) && !Listed(content)) found.Remove(content);
            if (found.Count > MaxInFile) throw new InvalidDataException(TooMany);
            _waiting.Add(found);
        }
    }

    /// <summary>The newest file was cancelled or refused: nothing of it was taken over.</summary>
    public void Dismiss() { lock (_gate) if (_waiting.Count > 0) _waiting.RemoveAt(_waiting.Count - 1); }

    /// <summary>A profile is about to be saved: what it holds of the files read before goes onto the list.</summary>
    public void Kept(JsonNode profile)
    {
        lock (_gate)
        {
            if (_waiting.All(w => w.Count == 0)) return;
            foreach (var (content, _) in Contents(profile)) if (Waits(content, take: true)) _unsaved[content] = true;
            Save();
        }
    }

    public bool Contains(Step step)
    {
        lock (_gate)
        {
            Save(); // what waited because the file was busy
            return Forms(step).Any(content => Waits(content, take: false) || Listed(content));
        }
    }

    /// <summary>The person saw these steps and said yes: from now on they are their own.</summary>
    public void Agreed(IEnumerable<Step> steps)
    {
        lock (_gate)
        {
            foreach (var content in steps.SelectMany(Forms))
            {
                Waits(content, take: true);
                // Busy: whether it stands there shows later.
                if (Known() is null || Listed(content)) _unsaved[content] = false;
            }
            Save();
        }
    }

    private bool Waits(string content, bool take)
    {
        var found = false;
        foreach (var set in _waiting) found |= take ? set.Remove(content) : set.Contains(content);
        return found;
    }

    private bool Listed(string content) => _unsaved.TryGetValue(content, out var on) ? on : Known()?.Contains(Fingerprint(content)) == true;

    /* ---------------- reading ---------------- */

    /// <summary>What a step can stand under: what it does, or, when an older version could not read it, its kind and target.</summary>
    private static string[] Forms(Step step) => [step.Content, Unread(step.Kind, step.Target)];
    private static string Unread(string kind, string target) => new JsonArray("?", kind, target).ToJsonString();

    /// <summary>Everything in there that reads as a step or an action and asks when it is foreign, wherever it stands; marked: it, or
    /// what it stands in, has a mark of <see cref="StepMark"/>. A value a widget only shows is none.</summary>
    private static List<(string Content, bool Marked)> Contents(JsonNode node)
    {
        var found = new List<(string, bool)>();
        void Walk(JsonNode? at, bool marked, string? name, string? above)
        {
            if (at is JsonArray list) { foreach (var item in list) Walk(item, marked, name, above); return; }
            if (at is not JsonObject here) return;
            marked |= Set(here["confirm"]) || Set(here["imported"]);
            if (name != "source" && above != "vars")
            {
                if (Read(here) is { } step) found.Add((step, marked));
                if (WidgetAction.AsStep(here) is { } action && Read(action) is { } run) found.Add((run, marked));
            }
            foreach (var (key, value) in here)
            {
                // settings.hotkeys: the action is the field's name, its keys the value.
                if (name == "hotkeys" && WidgetAction.AsStep(key) is { } bound && Read(bound) is { } pressed) found.Add((pressed, marked));
                Walk(value, marked, key, name);
            }
        }
        Walk(node, false, null, null);
        return found;
    }
    private static bool Set(JsonNode? mark) => mark is not null && !(mark is JsonValue v && v.TryGetValue<bool>(out var on) && !on);

    private static string? Read(JsonObject node)
    {
        if (Step.Text(node["type"]) is not { } kind || Step.Text(node["target"]) is not { Length: > 0 } target) return null;
        // Without its marks and steps: neither changes what it does itself.
        var plain = new JsonObject();
        foreach (var field in new[] { "type", "target", "value", "arguments", "workingDirectory" }) if (node[field] is { } value) plain[field] = value.DeepClone();
        try { return Step.Parse(plain, tile: true) is { Row.FromFile: FromFile.Asks } step ? step.Content : null; }
        catch (InvalidDataException) { return Unread(kind, target); }
    }

    /* ---------------- the file ---------------- */

    /// <summary>The leading line keeps it apart from any other use and from a later form.</summary>
    private string Fingerprint(string content) => Convert.ToHexString(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes("emberdeck-foreign-1\n" + content)));

    /// <summary>The list in the file, read once; null while it cannot be opened (a virus scanner, a backup).</summary>
    private HashSet<string>? Known()
    {
        if (_known != null) return _known;
        try
        {
            if (File.Exists(path))
            {
                if (JsonNode.Parse(File.ReadAllText(path)) is JsonObject saved && Step.Text(saved["key"]) is { } secret && saved["foreign"] is JsonArray list
                    && ProtectedData.Unprotect(Convert.FromBase64String(secret), Entropy, DataProtectionScope.CurrentUser) is { Length: KeyLength } key)
                {
                    _key = key;
                    return _known = [.. list.Select(Step.Text).OfType<string>().Where(h => h.Length == 64 && h.All(char.IsAsciiHexDigitUpper))];
                }
                throw new InvalidDataException(); // only logged by type
            }
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { /* deleted just now: a new key below */ }
        catch (Exception ex) when (ex is JsonException or CryptographicException or FormatException or ArgumentException or InvalidDataException) { Log.Error("foreign-steps-broken", ex); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("foreign-steps", ex); return null; }
        _key = RandomNumberGenerator.GetBytes(KeyLength);
        return _known = [];
    }

    private void Save()
    {
        if (_unsaved.Count == 0 || Known() is not { } known) return;
        HashSet<string> next = [.. known];
        foreach (var (content, on) in _unsaved) if (on) next.Add(Fingerprint(content)); else next.Remove(Fingerprint(content));
        try
        {
            var secret = Convert.ToBase64String(ProtectedData.Protect(_key, Entropy, DataProtectionScope.CurrentUser));
            AtomicFile.WriteAllText(path, new JsonObject { ["key"] = secret, ["foreign"] = new JsonArray([.. next.Select(h => (JsonNode)h)]) }.ToJsonString());
            _known = next;
            _unsaved.Clear();
        }
        // Holds until EmberDeck ends, and is written with the next change; after that the marks in the profile are left.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or CryptographicException) { Log.Error("foreign-steps", ex); }
    }
}
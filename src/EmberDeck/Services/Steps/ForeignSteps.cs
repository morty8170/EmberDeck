using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Steps;

/// <summary>
/// What came from somebody else's file and was not agreed to yet, as the host itself saw it (threat model T2): it walks through
/// every file with actions before the interface gets it and knows each step, and each chain as a whole, again by what it does
/// (<see cref="Step.Content"/>), wherever the interface puts it and whatever it marks. The second layer are the marks in the profile
/// (<see cref="StepMark"/>); <see cref="StepRunner.Question"/> asks as soon as one of the two says foreign.
/// A file that was only read waits in memory. What of it a saved profile really holds goes into the file of the host
/// (foreign-steps.json, never part of the profile, because a profile can come from someone else) as a keyed fingerprint
/// (HMAC-SHA-256; the key is random and protected for this Windows account, DPAPI: without it a short text could be found by
/// trying). After a yes the fingerprint says "agreed" instead, because another profile or a backup can still carry the mark. What no
/// saved profile holds any more is forgotten (<see cref="Forget"/>); nothing is ever dropped to make room. Lost or damaged: the
/// person's own shortcuts still do not ask, and the marks still do.
/// </summary>
public sealed class ForeignSteps(string path)
{
    /// <summary>More different steps that ask than this in one file, and the whole file is refused.</summary>
    internal const int MaxInFile = 5000;
    // Host texts (German; English in en-host.ts).
    internal const string TooMany = "Diese Datei enthält zu viele Aktionen. Es wurde nichts übernommen.";
    internal const string Unclear = "Diese Datei ist beschädigt. Es wurde nichts übernommen.";
    private const int KeyLength = 32;
    private static readonly byte[] Entropy = "emberdeck-foreign-steps"u8.ToArray();

    private readonly Lock _gate = new();
    /// <summary>One set per file that was read, by the file's number.</summary>
    private readonly Dictionary<int, HashSet<string>> _waiting = [];
    private int _files;
    /// <summary>The files among them that hold something that saves clips.</summary>
    private readonly HashSet<int> _clips = [];
    /// <summary>What became foreign (true) or was agreed to (false) and is not in the file yet, because it is busy.</summary>
    private readonly Dictionary<string, bool> _unsaved = new(StringComparer.Ordinal);
    /// <summary>The file: fingerprint, and whether it is foreign (true) or agreed to (false).</summary>
    private Dictionary<string, bool>? _known;
    /// <summary>When something was last seen in a saved profile since EmberDeck started (<see cref="Forget"/>).</summary>
    private readonly Dictionary<string, DateTime> _seen = new(StringComparer.Ordinal);
    private byte[] _key = [];
    /// <summary>UTC (a fake in the tests).</summary>
    internal Func<DateTime> Clock { get; set; } = () => DateTime.UtcNow;

    /// <summary>A file was read and goes to the interface next. Throws, and remembers nothing, when nobody could say what stands in
    /// it. <paramref name="own"/>: every saved profile (the shown one, the others, the backups); what the person has in one of them
    /// already is not foreign, unless it is marked there, or this version cannot read it: then it could be something else. (What
    /// stands on the list from an earlier import stays on it.)</summary>
    /// <returns>The file's number, for <see cref="Dismiss"/>.</returns>
    public int Arrived(JsonNode file, IEnumerable<JsonNode> own)
    {
        HashSet<string> found;
        bool clips;
        // Read twice, a field has two meanings: the interface takes the last one.
        try { found = [.. Contents(file).Select(c => c.Content)]; clips = Capture.CaptureNeeds.Anywhere(file); }
        catch (Exception ex) when (NotClear(ex)) { Log.Error("import-field-unclear", ex); throw new InvalidDataException(Unclear); }
        if (found.Count > 0)
            foreach (var (content, loose, marked) in own.SelectMany(Saved))
                if (!marked && content != loose) found.Remove(content);
        if (found.Count > MaxInFile) throw new InvalidDataException(TooMany);
        lock (_gate) { _waiting.Add(++_files, found); if (clips) _clips.Add(_files); return _files; }
    }
    /// <summary>A file that was read, and that the interface is not done with, holds something that saves clips: a profile saved now may
    /// have it (<see cref="Capture.CaptureService.ProfileChanged"/>). By what the file is made of, not by its kind, so every kind of
    /// import is seen.</summary>
    public bool BringsClips { get { lock (_gate) return _clips.Count > 0; } }

    /// <summary>The interface is done with this file: cancelled, refused, or taken over and saved. What a saved profile holds of it
    /// stands on the list by now (<see cref="Kept"/>); the rest is nobody's any more, so the same thing built by the person is their
    /// own. Named by its number, because another one may have been read meanwhile (a second widget loaded over the first in the
    /// builder).</summary>
    public void Dismiss(int file) { lock (_gate) { _waiting.Remove(file); _clips.Remove(file); } }


    /// <summary>A profile is about to be saved: what it holds of the files read before goes onto the list.</summary>
    public void Kept(JsonNode profile)
    {
        lock (_gate)
        {
            if (_waiting.Values.All(w => w.Count == 0)) return;
            // One nobody can walk through may hold all of it, and saving never fails because of this list.
            List<string> here;
            try { here = [.. Contents(profile).Select(c => c.Content)]; }
            catch (Exception ex) when (NotClear(ex)) { Log.Error("foreign-steps-profile", ex); here = [.. _waiting.Values.SelectMany(w => w)]; }
            foreach (var content in here) if (Waits(content, take: true)) _unsaved[content] = true;
            Save();
        }
    }

    /// <summary>Whether this step came from a file and nobody agreed to it yet.</summary>
    public bool Contains(Step step) => Contains(step.Content, Loose(step.Kind, step.Target));
    /// <summary>The same for a chain as a whole: its order and combination can be a stranger's where every step alone is the
    /// person's own.</summary>
    public bool Contains(StepEntry entry) => Whole(entry) is var (content, loose) && Contains(content, loose);
    private bool Contains(string content, string loose)
    {
        lock (_gate)
        {
            Save(); // what waited because the file was busy
            return Foreign(content, loose);
        }
    }
    private bool Foreign(string content, string loose) => Waits(content, take: false) || Waits(loose, take: false) || Listed(content) == true || Listed(loose) == true;

    /// <summary>Whether the person said yes to exactly this, maybe in another profile that carried the same mark.</summary>
    public bool Settled(Step step) => Settled(step.Content);
    public bool Settled(StepEntry entry) => Settled(Whole(entry).Content);
    private bool Settled(string content) { lock (_gate) return !Waits(content, take: false) && Listed(content) == false; }

    /// <summary>The person saw this entry and said yes: from now on what came from a file in it, step by step and as a combination, is
    /// their own. What was their own before is not written down.</summary>
    public void Agreed(StepEntry entry)
    {
        lock (_gate)
        {
            // Busy: whether something stands there shows later, so the yes is kept for all of it.
            var busy = Known() is null;
            void Yes(string content, string loose, bool marked)
            {
                if (!marked && !busy && !Foreign(content, loose)) return;
                Waits(content, take: true);
                _unsaved[content] = false;
                Waits(loose, take: true);
                if (busy || Listed(loose) == true) _unsaved[loose] = false;
            }
            foreach (var step in entry.Steps.Where(s => s.Row.FromFile == FromFile.Asks)) Yes(step.Content, Loose(step.Kind, step.Target), entry.Mark.Imported || step.Mark.Imported);
            var (content, loose) = Whole(entry);
            Yes(content, loose, entry.Mark.Imported);
            Save();
        }
    }

    /// <summary>Takes off the list what none of <paramref name="saved"/> (every saved profile and backup) holds any more, so that the
    /// same thing built by the person later is their own. What was there since EmberDeck started stays for
    /// <see cref="ProfileReferences.Grace"/>: "undo" can bring it back that long.</summary>
    public void Forget(IEnumerable<JsonNode> saved)
    {
        lock (_gate)
        {
            Save();
            if (_unsaved.Count > 0 || Known() is not { Count: > 0 } known) return;
            var now = Clock();
            foreach (var (content, loose, _) in saved.SelectMany(Saved)) _seen[Fingerprint(content)] = _seen[Fingerprint(loose)] = now;
            var gone = known.Keys.Where(h => !_seen.TryGetValue(h, out var at) || now - at > ProfileReferences.Grace).ToList();
            foreach (var h in _seen.Keys.Where(h => !known.ContainsKey(h)).ToList()) _seen.Remove(h);
            if (gone.Count > 0) Write(known.Where(k => !gone.Contains(k.Key)).ToDictionary(StringComparer.Ordinal));
        }
    }

    private bool Waits(string content, bool take)
    {
        var found = false;
        foreach (var set in _waiting.Values) found |= take ? set.Remove(content) : set.Contains(content);
        return found;
    }

    /// <summary>Foreign (true), agreed to (false), or unknown.</summary>
    private bool? Listed(string content) => _unsaved.TryGetValue(content, out var on) || Known()?.TryGetValue(Fingerprint(content), out on) == true ? on : null;

    /* ---------------- reading ---------------- */

    // A step stands under what it does, or, when an older version could not read it, under its kind and target; a chain likewise.
    private static string Loose(string kind, string target) => new JsonArray("?", kind, target).ToJsonString();
    private static string Chained(IEnumerable<string> steps) => new JsonArray(["chain", .. steps.Select(s => (JsonNode)s)]).ToJsonString();
    private static (string Content, string Loose) Whole(StepEntry entry) => entry.Steps.Count == 1
        ? (entry.Steps[0].Content, Loose(entry.Steps[0].Kind, entry.Steps[0].Target))
        : (Chained(entry.Steps.Select(s => s.Content)), Chained(entry.Steps.Select(s => Loose(s.Kind, s.Target))));

    /// <summary>Everything in there that reads as a step, a chain or an action and asks when it is foreign, wherever it stands; marked:
    /// it, or what it stands in, has a mark of <see cref="StepMark"/>. A value a widget only shows is no action, though it is written
    /// like one (a lamp's state, "kind": "ha").</summary>
    private static List<(string Content, string Loose, bool Marked)> Contents(JsonNode node)
    {
        var found = new List<(string, string, bool)>();
        void Walk(JsonNode? at, bool marked, string? name, string? above)
        {
            if (at is JsonArray list) { foreach (var item in list) Walk(item, marked, name, above); return; }
            if (at is not JsonObject here) return;
            marked |= Set(here["confirm"]) || Set(here["imported"]);
            void Add((string Content, string Loose, bool Asks)? step) { if (step is { Asks: true } read) found.Add((read.Content, read.Loose, marked)); }
            Add(Read(here));
            Add(ReadChain(here["steps"]));
            if (name != "source" && above != "vars" && WidgetAction.AsStep(here) is { } action) Add(Read(action));
            // settings.hotkeys: the action is the field's name, its keys the value. Switched off they do nothing, and every profile
            // brings the suggested ones.
            if (name == "settings" && here["hotkeys"] is JsonObject hotkeys && Set(hotkeys["enabled"]) && hotkeys["bindings"] is JsonObject bindings)
                foreach (var (key, _) in bindings) if (WidgetAction.AsStep(key) is { } bound) Add(Read(bound));
            foreach (var (key, value) in here) Walk(value, marked, key, name);
        }
        Walk(node, false, null, null);
        return found;
    }
    /// <summary>The same for a saved profile; one nobody can walk through (changed by hand) says nothing.</summary>
    private static List<(string Content, string Loose, bool Marked)> Saved(JsonNode profile)
    {
        try { return Contents(profile); }
        catch (Exception ex) when (NotClear(ex)) { Log.Swallow("foreign-steps-profile", ex); return []; }
    }
    /// <summary>A field that stands there twice (ArgumentException), or one whose name has half a character.</summary>
    private static bool NotClear(Exception ex) => ex is ArgumentException or InvalidOperationException;
    private static bool Set(JsonNode? mark) => mark is not null && !(mark is JsonValue v && v.TryGetValue<bool>(out var on) && !on);

    private static (string Content, string Loose, bool Asks)? Read(JsonNode? node)
    {
        if (node is not JsonObject step || Step.Text(step["type"]) is not { } kind || Step.Text(step["target"]) is not { Length: > 0 } target) return null;
        // Without its marks and steps: neither changes what it does itself.
        var plain = new JsonObject();
        foreach (var field in new[] { "type", "target", "value", "arguments", "workingDirectory" }) if (step[field] is { } value) plain[field] = value.DeepClone();
        var loose = Loose(kind, target);
        try { return Step.Parse(plain, tile: true) is var read ? (read.Content, loose, read.Row.FromFile == FromFile.Asks) : null; }
        catch (InvalidDataException) { return (loose, loose, true); }
    }
    private static (string Content, string Loose, bool Asks)? ReadChain(JsonNode? node)
    {
        if (node is not JsonArray { Count: > 1 and <= StepTable.MaxSteps } list) return null;
        var steps = list.Select(Read).OfType<(string Content, string Loose, bool Asks)>().ToList();
        // Not a chain that could ever run.
        if (steps.Count != list.Count) return null;
        var loose = Chained(steps.Select(s => s.Loose));
        return (steps.Any(s => s.Content == s.Loose) ? loose : Chained(steps.Select(s => s.Content)), loose, steps.Any(s => s.Asks));
    }

    /* ---------------- the file ---------------- */

    /// <summary>The leading line keeps it apart from any other use and from a later form.</summary>
    private string Fingerprint(string content) => Convert.ToHexString(HMACSHA256.HashData(_key, Encoding.UTF8.GetBytes("emberdeck-foreign-1\n" + content)));

    /// <summary>The list in the file, read once; null while it cannot be opened (a virus scanner, a backup).</summary>
    private Dictionary<string, bool>? Known()
    {
        if (_known != null) return _known;
        try
        {
            if (File.Exists(path))
            {
                if (JsonNode.Parse(File.ReadAllText(path)) is JsonObject saved && Step.Text(saved["key"]) is { } secret && saved["foreign"] is JsonArray foreign
                    && ProtectedData.Unprotect(Convert.FromBase64String(secret), Entropy, DataProtectionScope.CurrentUser) is { Length: KeyLength } key)
                {
                    static IEnumerable<string> Prints(JsonArray list) => list.Select(Step.Text).OfType<string>().Where(h => h.Length == 64 && h.All(char.IsAsciiHexDigitUpper));
                    _key = key;
                    var known = new Dictionary<string, bool>(StringComparer.Ordinal);
                    foreach (var h in Prints(saved["agreed"] as JsonArray ?? [])) known[h] = false;
                    // Last: in doubt it asks.
                    foreach (var h in Prints(foreign)) known[h] = true;
                    return _known = known;
                }
                throw new InvalidDataException(); // only logged by type
            }
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { /* deleted just now: a new key below */ }
        catch (Exception ex) when (ex is JsonException or CryptographicException or FormatException or ArgumentException or InvalidDataException) { Log.Error("foreign-steps-broken", ex); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("foreign-steps", ex); return null; }
        _key = RandomNumberGenerator.GetBytes(KeyLength);
        return _known = new(StringComparer.Ordinal);
    }

    private void Save()
    {
        if (_unsaved.Count == 0 || Known() is not { } known) return;
        var next = new Dictionary<string, bool>(known, StringComparer.Ordinal);
        var now = Clock();
        foreach (var (content, foreign) in _unsaved) { var h = Fingerprint(content); next[h] = foreign; _seen[h] = now; }
        if (Write(next)) _unsaved.Clear();
    }

    private bool Write(Dictionary<string, bool> next)
    {
        try
        {
            JsonArray Prints(bool foreign) => new([.. next.Where(k => k.Value == foreign).Select(k => (JsonNode)k.Key)]);
            var secret = Convert.ToBase64String(ProtectedData.Protect(_key, Entropy, DataProtectionScope.CurrentUser));
            AtomicFile.WriteAllText(path, new JsonObject { ["key"] = secret, ["foreign"] = Prints(true), ["agreed"] = Prints(false) }.ToJsonString());
            _known = next;
            return true;
        }
        // Holds until EmberDeck ends, and is written with the next change; after that the marks in the profile are left.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or CryptographicException) { Log.Error("foreign-steps", ex); return false; }
    }
}
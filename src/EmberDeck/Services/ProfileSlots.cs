namespace EmberDeck.Services;

/// <summary>
/// Several complete profiles (layouts, themes, shortcuts, settings) side by side, e.g. one per person. The active
/// one lives in profile.json as before; the others are kept under profiles\. Also keeps daily backups (14 days).
/// </summary>
public sealed class ProfileSlots(string? root = null)
{
    private readonly string _root = root ?? AppPaths.Root;
    private readonly string _folder = Path.Combine(root ?? AppPaths.Root, "profiles");
    private readonly string _backups = Path.Combine(root ?? AppPaths.Root, "backups");
    private string IndexPath => Path.Combine(_folder, "index.json");

    private JsonObject Index()
    {
        if (!File.Exists(IndexPath)) return Fresh();
        try { if (JsonNode.Parse(File.ReadAllText(IndexPath)) is JsonObject index && index["items"] is JsonArray) return index; }
        catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { Log.Error("profiles-index", ex); }
        return Rebuild();
    }
    private static JsonObject Fresh() => new() { ["active"] = "main", ["items"] = new JsonArray(new JsonObject { ["id"] = "main", ["name"] = "Mein Profil" }) };
    /// <summary>A damaged index (cut off by a crash) must not hide the other profiles: the list is built again from the
    /// profile files, which keep their content. The names were only in the index ("Profil 1", "Profil 2", …). When
    /// main.json exists, another profile was active, which one is unknown: the shown one becomes "Aktives Profil".</summary>
    private JsonObject Rebuild()
    {
        var files = Directory.Exists(_folder)
            ? Directory.EnumerateFiles(_folder, "*.json").Select(Path.GetFileNameWithoutExtension).OfType<string>()
                .Where(id => id != "index" && id.Length is > 0 and <= 40 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_')).Order(StringComparer.Ordinal).ToList()
            : [];
        if (files.Count == 0) return Fresh();
        var items = new JsonArray();
        string active = "main";
        if (files.Remove("main")) { active = Guid.NewGuid().ToString("N")[..12]; items.Add(new JsonObject { ["id"] = active, ["name"] = "Aktives Profil" }); }
        items.Insert(0, new JsonObject { ["id"] = "main", ["name"] = "Mein Profil" });
        for (var i = 0; i < files.Count; i++) items.Add(new JsonObject { ["id"] = files[i], ["name"] = $"Profil {i + 1}" });
        var index = new JsonObject { ["active"] = active, ["items"] = items };
        try { if (File.Exists(IndexPath)) File.Move(IndexPath, IndexPath + ".broken", true); Write(index); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("profiles-index", ex); }
        return index;
    }
    private void Write(JsonObject index) { Directory.CreateDirectory(_folder); AtomicFile.WriteAllText(IndexPath, index.ToJsonString()); }
    private string SlotPath(string id) => Path.Combine(_folder, id + ".json");
    private static string CheckId(string id) => id.Length is > 0 and <= 40 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? id : throw new InvalidDataException("Ungültiges Profil.");

    public object List() { var index = Index(); return new { active = index["active"]?.GetValue<string>(), items = index["items"] }; }

    public const int MaxProfiles = 12, MaxAutomatic = 5;

    /// <summary>Stores the current profile as a new named profile (the current one stays active). Automatic ones (before
    /// a reset, a new setup or restoring a backup) are kept apart: at most five, the oldest is replaced, and they do not
    /// count towards the twelve own profiles, so they can never block a reset.</summary>
    public object Create(string name, string currentJson, bool automatic = false)
    {
        ProfileStore.Validate(currentJson);
        var index = Index(); var items = (JsonArray)index["items"]!;
        var active = index["active"]?.GetValue<string>();
        static bool IsAuto(JsonNode? item) => item?["auto"]?.GetValue<bool>() == true;
        if (automatic)
        {
            var autos = items.Where(i => IsAuto(i) && i?["id"]?.GetValue<string>() != active).ToList();
            foreach (var old in autos.Take(Math.Max(0, autos.Count - (MaxAutomatic - 1))))
            {
                var oldId = old!["id"]!.GetValue<string>();
                items.Remove(old);
                if (File.Exists(SlotPath(CheckId(oldId)))) File.Delete(SlotPath(oldId));
            }
        }
        else if (items.Count(i => !IsAuto(i)) >= MaxProfiles) throw new InvalidDataException("Höchstens 12 Profile.");
        var id = Guid.NewGuid().ToString("N")[..12];
        Directory.CreateDirectory(_folder);
        AtomicFile.WriteAllText(SlotPath(id), currentJson);
        var entry = new JsonObject { ["id"] = id, ["name"] = Clip(name) };
        if (automatic) entry["auto"] = true;
        items.Add(entry);
        Write(index);
        return List();
    }

    /// <summary>First step of a switch: keeps the current profile in its slot and returns the target profile. The
    /// active profile stays the same until the UI has taken the target over and calls <see cref="Confirm"/>; otherwise
    /// the next switch would write the still shown profile into the target's slot.</summary>
    public JsonNode Switch(string id, string currentJson)
    {
        CheckId(id);
        var index = Index(); var active = index["active"]?.GetValue<string>() ?? "main";
        if (id == active) return ProfileStore.Validate(currentJson);
        if (!Exists(index, id) || !File.Exists(SlotPath(id))) throw new InvalidDataException("Dieses Profil gibt es nicht mehr.");
        var target = ProfileStore.Validate(File.ReadAllText(SlotPath(id)));
        Directory.CreateDirectory(_folder);
        AtomicFile.WriteAllText(SlotPath(CheckId(active)), currentJson);
        return target;
    }

    /// <summary>Second step of a switch, after the UI has taken the target over: it becomes the active profile.</summary>
    public object Confirm(string id)
    {
        CheckId(id);
        var index = Index();
        if (!Exists(index, id)) throw new InvalidDataException("Dieses Profil gibt es nicht mehr.");
        index["active"] = id; Write(index);
        return List();
    }

    private static bool Exists(JsonObject index, string id) => ((JsonArray)index["items"]!).Any(i => i?["id"]?.GetValue<string>() == id);

    public object Rename(string id, string name)
    {
        var index = Index();
        var item = ((JsonArray)index["items"]!).FirstOrDefault(i => i?["id"]?.GetValue<string>() == CheckId(id)) ?? throw new InvalidDataException("Dieses Profil gibt es nicht mehr.");
        item["name"] = Clip(name); Write(index); return List();
    }

    public object Delete(string id)
    {
        var index = Index();
        if (index["active"]?.GetValue<string>() == CheckId(id)) throw new InvalidDataException("Das aktive Profil kann nicht gelöscht werden.");
        var items = (JsonArray)index["items"]!;
        var item = items.FirstOrDefault(i => i?["id"]?.GetValue<string>() == id);
        if (item != null) items.Remove(item);
        if (File.Exists(SlotPath(id))) File.Delete(SlotPath(id));
        Write(index); return List();
    }

    private static string Clip(string name) { name = name.Trim(); return name.Length == 0 ? "Profil" : name.Length > 40 ? name[..40] : name; }

    /// <summary>Of the widget ids the interface asks about (local state of widgets the active profile no longer has),
    /// those no saved profile state mentions: the other profiles, the backups and kept unreadable profiles. Only plain
    /// ids (letters, digits, '-', '_') can be released, at most 500 per call; nothing is released when a saved state
    /// cannot be read.</summary>
    public static string[] Unused(JsonNode? ids, ProfileReferences.Saved? saved)
    {
        if (saved == null || ids is not JsonArray list) return [];
        return list.Take(500)
            .Select(node => node is JsonValue value && value.TryGetValue<string>(out var id) ? id : null)
            .OfType<string>()
            .Where(id => id.Length is > 0 and <= 100 && id.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') && !saved.Uses(id))
            .Distinct(StringComparer.Ordinal)
            .ToArray();
    }

    // ---------- daily backups ----------

    private string ProfilePath => Path.Combine(_root, "profile.json");

    /// <summary>Called before a save replaces profile.json. On the first save of a new day, the profile as it was at the
    /// end of its last day of use is copied to backups\profile-&lt;that day&gt;.json, so each backup is the state at the
    /// end of a day (not after the first change of the next one). A damaged backup of that day is replaced; the newest
    /// 14 are kept.</summary>
    public void DailyBackup(DateTime? now = null)
    {
        try
        {
            if (!File.Exists(ProfilePath)) return;
            var day = File.GetLastWriteTime(ProfilePath).Date;
            if (day >= (now ?? DateTime.Now).Date) return;
            var path = Path.Combine(_backups, $"profile-{day:yyyy-MM-dd}.json");
            if (File.Exists(path) && Readable(path)) return;
            var json = File.ReadAllText(ProfilePath);
            if (!Readable(json, isText: true)) return;
            AtomicFile.WriteAllText(path, json);
            foreach (var old in Directory.EnumerateFiles(_backups, "profile-*.json").Order().Reverse().Skip(14)) File.Delete(old);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("profile-backup", ex); }
    }
    private static bool Readable(string pathOrJson, bool isText = false)
    {
        try { ProfileStore.Validate(isText ? pathOrJson : File.ReadAllText(pathOrJson), ProfileStore.MaxFileBytes); return true; }
        catch (Exception ex) when (ex is JsonException or InvalidDataException) { return false; }
    }

    public object Backups() => !Directory.Exists(_backups) ? Array.Empty<object>()
        : Directory.EnumerateFiles(_backups, "profile-*.json").Order().Reverse().Select(f => new { id = Path.GetFileNameWithoutExtension(f)[8..], size = new FileInfo(f).Length }).ToArray();

    public JsonNode Backup(string day)
    {
        if (!System.Text.RegularExpressions.Regex.IsMatch(day, @"^\d{4}-\d{2}-\d{2}$")) throw new InvalidDataException("Ungültige Sicherung.");
        var path = Path.Combine(_backups, $"profile-{day}.json");
        if (!File.Exists(path)) throw new InvalidDataException("Diese Sicherung gibt es nicht mehr.");
        // The parser's own text (with positions and characters of the file) is no message for people.
        try { return ProfileStore.Validate(File.ReadAllText(path), ProfileStore.MaxFileBytes); }
        catch (JsonException) { throw new InvalidDataException("Diese Sicherung ist beschädigt."); }
    }

    /// <summary>Reads another profile without switching to it (recovery dialog: take it over as the shown profile).</summary>
    public JsonNode Read(string id)
    {
        CheckId(id);
        if (!Exists(Index(), id) || !File.Exists(SlotPath(id))) throw new InvalidDataException("Dieses Profil gibt es nicht mehr.");
        try { return ProfileStore.Validate(File.ReadAllText(SlotPath(id)), ProfileStore.MaxFileBytes); }
        catch (JsonException) { throw new InvalidDataException("Die Profildatei ist beschädigt oder nicht lesbar."); }
    }
}

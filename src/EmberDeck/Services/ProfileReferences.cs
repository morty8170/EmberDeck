namespace EmberDeck.Services;

/// <summary>
/// The text of every saved profile state: the profile being saved, profile.json and its backup, the other profiles
/// under profiles\, the daily backups and kept unreadable profiles. Clean-ups (own backgrounds, picture frame folders)
/// only remove what none of them mentions, so switching profiles, restoring a backup or undoing a change never finds a
/// file or folder choice gone.
/// </summary>
public sealed class ProfileReferences(string? directory = null)
{
    /// <summary>A clean-up runs at most this often (not on every autosave).</summary>
    public static readonly TimeSpan Interval = TimeSpan.FromHours(1);
    /// <summary>Fresh choices survive this long without any reference (covers the undo history of a session).</summary>
    public static readonly TimeSpan Grace = TimeSpan.FromHours(24);

    private readonly string _directory = directory ?? AppPaths.Root;
    private DateTime _last = DateTime.MinValue;

    /// <summary>True at most once per <see cref="Interval"/>.</summary>
    public bool Due(DateTime utcNow)
    {
        if (utcNow - _last < Interval) return false;
        _last = utcNow;
        return true;
    }

    /// <summary>All saved states plus <paramref name="currentJson"/>, or null when one of them cannot be read
    /// (then nothing may be deleted in this run).</summary>
    public Saved? Collect(string currentJson)
    {
        var texts = new List<string> { currentJson };
        try
        {
            foreach (var file in Files()) texts.Add(File.ReadAllText(file));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Error("profile-references", ex);
            return null;
        }
        return new Saved(texts);
    }

    private List<string> Files()
    {
        var files = new List<string>();
        foreach (var name in new[] { "profile.json", "profile.backup.json" })
        {
            var path = Path.Combine(_directory, name);
            if (File.Exists(path)) files.Add(path);
        }
        if (Directory.Exists(_directory)) files.AddRange(Directory.EnumerateFiles(_directory, "profile.unreadable-*.json"));
        var slots = Path.Combine(_directory, "profiles");
        if (Directory.Exists(slots)) files.AddRange(Directory.EnumerateFiles(slots, "*.json"));
        var backups = Path.Combine(_directory, "backups");
        if (Directory.Exists(backups)) files.AddRange(Directory.EnumerateFiles(backups, "profile-*.json"));
        return files;
    }

    /// <summary>The collected texts; <see cref="Uses"/> tells whether any of them mentions a file name or id.</summary>
    public sealed class Saved(IReadOnlyList<string> texts)
    {
        public bool Uses(string token) => texts.Any(text => text.Contains(token, StringComparison.Ordinal));
        /// <summary>The same as JSON, one after the other; a damaged one is passed over.</summary>
        public IEnumerable<JsonNode> Profiles()
        {
            foreach (var text in texts)
            {
                JsonNode? profile = null;
                try { profile = JsonNode.Parse(text); }
                catch (JsonException) { /* kept as it is; nothing can be read from it */ }
                if (profile != null) yield return profile;
            }
        }
    }
}

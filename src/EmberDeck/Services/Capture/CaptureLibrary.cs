using System.Text.RegularExpressions;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services.Capture;

/// <summary>The last captures: captures.json with where they lie, and small previews of them in the folder "captures". The
/// pictures and clips themselves lie in the person's folders and are never deleted because they leave this list. The outside
/// knows a capture only by its random id; no path is taken or given. Looks at the disk, so never on the dashboard's thread
/// (except <see cref="Count"/> and <see cref="Attach"/>). Failures are <see cref="CaptureException"/>.</summary>
internal sealed partial class CaptureLibrary
{
    public const string Host = "captures.emberdeck.local";
    public const int Keep = 24, SmallEdge = 640, SmallQuality = 85, LargeEdge = 1920, LargeQuality = 88;
    private const int LongestPath = 259;

    /// <param name="Written">Ticks (UTC) of the last change of the file, to notice that somebody edited it.</param>
    private sealed record Entry(string Id, CaptureKind Kind, string Path, long At, int Width, int Height, double? Seconds, long Bytes, long Written, bool Black);

    private readonly ICaptureShell _shell;
    private readonly string _file, _previews;
    private readonly Func<string, bool> _ready;
    private readonly object _gate = new();
    /// <summary>One look at the disk at a time, so that nothing is made twice. Always taken before <see cref="_gate"/>.</summary>
    private readonly object _looking = new();
    private List<Entry> _entries = [];
    private bool _read;
    private readonly HashSet<string> _noBin = [];
    /// <summary>Pictures whose file does not exist yet.</summary>
    private readonly Dictionary<string, byte[]> _shown = [];
    private CoreWebView2? _core;

    /// <summary>An entry has come or gone (any thread).</summary>
    public event Action? Changed;

    /// <param name="root">The data folder.</param>
    /// <param name="ready">Whether the drive of a path is there.</param>
    public CaptureLibrary(ICaptureShell shell, string? root = null, Func<string, bool>? ready = null)
    {
        _shell = shell;
        root ??= AppPaths.Root;
        _file = Path.Combine(root, "captures.json");
        _previews = Path.Combine(root, "captures");
        _ready = ready ?? DriveReady;
        lock (_gate) Load();
    }

    public static string NewId() => Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();

    public int Count { get { lock (_gate) return _entries.Count; } }
    public bool Has(string id) => Find(id) != null;

    /* ---------------- into the list, and out of it ---------------- */

    /// <summary>A finished file. The oldest entry leaves the list for it, its file stays.</summary>
    /// <param name="preview">JPEG, <see cref="SmallEdge"/>.</param>
    public CaptureItem Add(string id, CaptureKind kind, string path, DateTimeOffset at, int width, int height, double? seconds, bool black, byte[] preview)
    {
        (long, long)? look = null;
        try { look = Look(path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-look", ex); } // saved is saved; the next look asks again
        var (bytes, written) = look ?? (0, 0);
        var entry = new Entry(id, kind, path, at.ToUnixTimeMilliseconds(), width, height, seconds, bytes, written, black);
        WritePreview(id, false, preview);
        Entry[] gone;
        lock (_gate)
        {
            Load();
            _entries.RemoveAll(e => e.Id == id);
            _entries.Insert(0, entry);
            gone = [.. _entries.Skip(Keep)];
            _entries.RemoveRange(_entries.Count - gone.Length, gone.Length);
            _shown.Remove(id);
            Save();
        }
        foreach (var old in gone) RemovePreviews(old.Id);
        Changed?.Invoke();
        return Item(entry, away: false);
    }

    /// <summary>The large preview, which is made after the person has already seen the small one.</summary>
    public void AddLarge(string id, byte[] jpeg) { if (Find(id) != null) WritePreview(id, true, jpeg); }

    /// <summary>Newest first. Files that were deleted are gone from the list afterwards, edited ones have new previews.</summary>
    public IReadOnlyList<CaptureItem> List()
    {
        lock (_looking)
        {
            Entry[] entries;
            lock (_gate) { Load(); entries = [.. _entries]; }
            var items = new List<CaptureItem>();
            var gone = new HashSet<string>();
            foreach (var entry in entries)
            {
                if (!_ready(entry.Path)) { items.Add(Item(entry, away: true)); continue; }
                bool there; (long Bytes, long Written)? now = null;
                try { now = Look(entry.Path); there = now != null; }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-look", ex); items.Add(Item(entry, away: true)); continue; }
                if (!there) { gone.Add(entry.Id); continue; }
                items.Add(Item(now == (entry.Bytes, entry.Written) ? entry : Again(entry, now!.Value), away: false));
            }
            if (gone.Count > 0) Remove(gone);
            return items;
        }
    }

    /// <summary>The same capture after another program has changed its file. If it cannot be read right now, everything stays as
    /// it was and the next look tries again.</summary>
    private Entry Again(Entry entry, (long Bytes, long Written) now)
    {
        var changed = entry with { Bytes = now.Bytes, Written = now.Written };
        if (entry.Kind == CaptureKind.Shot)
            try
            {
                var picture = CaptureImages.Read(ReadFile(entry.Path));
                var small = CaptureImages.Smaller(picture, SmallEdge);
                WritePreview(entry.Id, false, CaptureImages.Jpeg(small, SmallEdge, SmallQuality));
                WritePreview(entry.Id, true, CaptureImages.Jpeg(picture, LargeEdge, LargeQuality));
                changed = changed with { Width = picture.Width, Height = picture.Height, Black = CaptureImages.IsBlack(small) };
            }
            // Windows' picture parts have many kinds of errors for a file that is not whole.
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Swallow("capture-preview", ex); return entry; }
        lock (_gate)
        {
            var at = _entries.FindIndex(e => e.Id == entry.Id);
            if (at >= 0) { _entries[at] = changed; Save(); }
        }
        return changed;
    }

    private void Remove(HashSet<string> ids)
    {
        lock (_gate)
        {
            if (_entries.RemoveAll(e => ids.Contains(e.Id)) == 0) return;
            _noBin.ExceptWith(ids);
            Save();
        }
        foreach (var id in ids) RemovePreviews(id);
        Changed?.Invoke();
    }

    /// <summary>At the start: previews that belong to nothing any more, because EmberDeck ended in between.</summary>
    public void Tidy()
    {
        lock (_looking)
            try
            {
                HashSet<string> known;
                lock (_gate) { Load(); if (!_read) return; known = [.. _entries.Select(e => e.Id)]; }
                if (!Directory.Exists(_previews)) return;
                foreach (var file in Directory.EnumerateFiles(_previews, "*.jpg").ToArray())
                    if (Preview().Match(Path.GetFileName(file)) is { Success: true } ours && !known.Contains(ours.Groups[1].Value)) Delete(file);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-tidy", ex); }
    }
    [GeneratedRegex(@"\A([0-9a-f]{32})(?:\.large)?\.jpg\z", RegexOptions.CultureInvariant)] private static partial Regex Preview();

    /* ---------------- what the person does with one ---------------- */

    public void Open(string id, bool inFolder)
    {
        var entry = There(id);
        if (inFolder) _shell.Reveal(entry.Path); else _shell.Open(entry.Path);
    }

    /// <summary>A picture as a picture, a clip as a file. False: the clipboard is not free.</summary>
    public bool Copy(string id)
    {
        var entry = There(id);
        if (entry.Kind == CaptureKind.Clip) return _shell.CopyFile(entry.Path);
        try
        {
            var file = ReadFile(entry.Path);
            return _shell.CopyPicture(CaptureImages.Read(file), file);
        }
        catch (Exception ex) when (ex is not (OutOfMemoryException or CaptureException)) { Log.Swallow("capture-copy", ex); throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
    }

    /// <summary>Into the recycle bin.</summary>
    /// <param name="permanent">For good; only after the person has said yes to exactly that.</param>
    /// <returns>False: there is no recycle bin for it and nothing was deleted. The item says so from now on.</returns>
    public bool Delete(string id, bool permanent)
    {
        lock (_looking)
        {
            var entry = There(id);
            if (permanent)
                try { File.Delete(entry.Path); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
            else if (!HasBin(entry) || !_shell.Recycle(entry.Path)) { lock (_gate) _noBin.Add(id); return false; }
            Remove([id]);
            return true;
        }
    }

    private Entry? Find(string? id) { lock (_gate) return _entries.FirstOrDefault(e => e.Id == id); }
    /// <summary>An entry whose file can be used now.</summary>
    private Entry There(string id)
    {
        var entry = Find(id) ?? throw new CaptureException(CaptureError.Gone);
        try { if (_ready(entry.Path) && Look(entry.Path) != null) return entry; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
        throw new CaptureException(CaptureError.Gone);
    }
    private bool HasBin(Entry entry) { lock (_gate) if (_noBin.Contains(entry.Id)) return false; return _shell.HasBin(entry.Path); }
    private CaptureItem Item(Entry e, bool away) => new(e.Id, e.Kind, e.At, e.Width, e.Height, e.Bytes, e.Seconds, e.Black, HasBin(e), away);

    /* ---------------- previews for the dashboard ---------------- */

    /// <summary>A picture that is not saved yet, under the id it will have.</summary>
    public void Show(string id, byte[] jpeg) { lock (_gate) _shown[id] = jpeg; }
    public void Hide(string id) { lock (_gate) _shown.Remove(id); }

    public void Attach(CoreWebView2 core)
    {
        _core = core;
        PictureHost.Attach(core, Host, OnRequest);
    }

    /// <summary>The preview behind an address, or null: only the dashboard gets one, only of an own capture. The answer reads the
    /// disk, so it is asked on another thread.</summary>
    internal Func<byte[]?>? Serve(string uri, string? referrer)
    {
        if (!UiSecurity.IsDashboardReferrer(referrer) || Address().Match(uri) is not { Success: true } address) return null;
        var (id, large) = (address.Groups[1].Value, address.Groups[2].Success);
        lock (_gate)
        {
            if (_shown.TryGetValue(id, out var shown)) return () => shown;
            if (!_entries.Exists(e => e.Id == id)) return null;
        }
        return () => (large ? ReadPreview(id, true) : null) ?? ReadPreview(id, false);
    }
    [GeneratedRegex(@"\Ahttps://captures\.emberdeck\.local/([0-9a-f]{32})(/large)?\z", RegexOptions.CultureInvariant)] private static partial Regex Address();

    private void OnRequest(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        if (_core == null || PictureHost.Serves(e.Request.Uri, Host, e.ResourceContext) is not { } picture) return;
        if (!picture) { PictureHost.Refuse(_core, e, "capture-serve"); return; }
        var core = _core;
        // Only the dashboard shows captures (a web wallpaper in its frame gets nothing).
        var referrer = e.Request.Headers.Contains("Referer") ? e.Request.Headers.GetHeader("Referer") : "";
        var read = UiSecurity.IsDashboardReferrer(referrer) ? Serve(e.Request.Uri, referrer) : null;
        void Answer(byte[]? jpeg)
        {
            try
            {
                e.Response = jpeg == null
                    ? core.Environment.CreateWebResourceResponse(null, 404, "Not Found", "")
                    : core.Environment.CreateWebResourceResponse(new MemoryStream(jpeg, writable: false), 200, "OK", "Content-Type: image/jpeg\nCache-Control: no-store\nX-Content-Type-Options: nosniff");
            }
            catch (Exception ex) when (ex is ArgumentException or InvalidOperationException or System.Runtime.InteropServices.COMException) { Log.Error("capture-serve", ex); }
        }
        if (read == null) { Answer(null); return; }
        var deferral = e.GetDeferral();
        _ = Task.Run(read).ContinueWith(task => System.Windows.Application.Current?.Dispatcher.BeginInvoke(() =>
        {
            try { Answer(task.IsCompletedSuccessfully ? task.Result : null); }
            finally { deferral.Complete(); }
        }), TaskScheduler.Default);
    }

    private string PreviewPath(string id, bool large) => Path.Combine(_previews, id + (large ? ".large.jpg" : ".jpg"));
    private byte[]? ReadPreview(string id, bool large)
    {
        try { var path = PreviewPath(id, large); return File.Exists(path) ? File.ReadAllBytes(path) : null; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-preview", ex); return null; }
    }
    /// <summary>A capture without a preview is still a capture: the picture place stays empty.</summary>
    private void WritePreview(string id, bool large, byte[] jpeg)
    {
        try { AtomicFile.WriteAllBytes(PreviewPath(id, large), jpeg); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("capture-preview", ex); }
    }
    private void RemovePreviews(string id) { Delete(PreviewPath(id, false)); Delete(PreviewPath(id, true)); }
    private static void Delete(string preview)
    {
        try { File.Delete(preview); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-preview", ex); } // Tidy finds it at the next start
    }

    /* ---------------- the disk ---------------- */

    private static bool DriveReady(string path)
    {
        try { return new DriveInfo(Path.GetPathRoot(path)!).IsReady; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow("capture-look", ex); return false; }
    }
    /// <summary>Size and last change; null when there is no such file. Anything else that Windows refuses is an error and not
    /// "deleted".</summary>
    private static (long Bytes, long Written)? Look(string path)
    {
        try
        {
            if (File.GetAttributes(path).HasFlag(FileAttributes.Directory)) return null;
            var file = new FileInfo(path);
            return (file.Length, file.LastWriteTimeUtc.Ticks);
        }
        catch (Exception ex) when (ex is FileNotFoundException or DirectoryNotFoundException) { return null; }
    }
    private static byte[] ReadFile(string path)
    {
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        var bytes = new byte[stream.Length];
        stream.ReadExactly(bytes);
        return bytes;
    }

    /// <summary>Reads the list once. A file that another program holds is read later and never overwritten until then; what has
    /// come meanwhile stands before it. Under <see cref="_gate"/>.</summary>
    private void Load()
    {
        if (_read) return;
        JsonObject? json;
        try { json = AtomicFile.TryReadJson(_file, "captures"); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("captures", ex); return; }
        _read = true;
        var known = _entries.Count;
        IEnumerable<Entry> stored = [];
        try { stored = (json?["items"] as JsonArray ?? []).Select(Stored).OfType<Entry>().ToArray(); }
        catch (ArgumentException ex) { Log.Error("captures-broken", ex); } // the same field twice
        _entries = [.. _entries.Concat(stored).DistinctBy(e => e.Id).Take(Keep)];
        if (known > 0) Save();
    }

    /// <summary>An entry of the file, or null when it is none of ours: opening, copying and deleting go by it, so it names only a
    /// PNG or MP4 by its whole path on a drive.</summary>
    private static Entry? Stored(JsonNode? node)
    {
        if (node is not JsonObject o) return null;
        string? Text(string name) => o[name] is JsonValue v && v.TryGetValue<string>(out var text) ? text : null;
        long Whole(string name) => o[name] is JsonValue v && v.TryGetValue<long>(out var number) && number >= 0 ? number : 0;
        if (Text("id") is not { } id || !Id().IsMatch(id) || CaptureWords.Read<CaptureKind>(Text("kind")) is not { } kind || Text("path") is not { } path) return null;
        var ending = kind switch { CaptureKind.Shot => ".png", CaptureKind.Clip => ".mp4", _ => null };
        if (ending == null || !path.EndsWith(ending, StringComparison.OrdinalIgnoreCase) || !OnDrive(path)) return null;
        double? seconds = o["seconds"] is JsonValue s && s.TryGetValue<double>(out var length) && length > 0 ? length : null;
        return new Entry(id, kind, path, Whole("at"), (int)Math.Min(Whole("width"), 1 << 16), (int)Math.Min(Whole("height"), 1 << 16), seconds, Whole("bytes"), Whole("written"), o["black"] is JsonValue b && b.TryGetValue<bool>(out var black) && black);
    }
    [GeneratedRegex(@"\A[0-9a-f]{32}\z", RegexOptions.CultureInvariant)] private static partial Regex Id();
    private static bool OnDrive(string path) => path.Length is > 3 and <= LongestPath && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] == '\\'
        && path.IndexOf(':', 2) < 0 && path.IndexOfAny(Path.GetInvalidPathChars()) < 0 && Path.GetFullPath(path) == path;

    /// <summary>Under <see cref="_gate"/>.</summary>
    private void Save()
    {
        if (!_read) return;
        var items = new JsonArray();
        foreach (var e in _entries)
            items.Add((JsonNode)new JsonObject
            {
                ["id"] = e.Id, ["kind"] = CaptureWords.Word(e.Kind), ["path"] = e.Path, ["at"] = e.At, ["width"] = e.Width, ["height"] = e.Height, ["seconds"] = e.Seconds,
                ["bytes"] = e.Bytes, ["written"] = e.Written, ["black"] = e.Black,
            });
        try { AtomicFile.WriteAllText(_file, new JsonObject { ["version"] = 1, ["items"] = items }.ToJsonString(JsonOptions.Pretty)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("captures", ex); } // the list holds for this run
    }
}

using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>A file that is being written: it has its real name only once it is finished.</summary>
/// <param name="PartPath">Write here. The empty file exists already, so nobody else takes the name.</param>
/// <param name="Name">Without ending and number.</param>
/// <param name="Number">1: none in the name, 2: " 2" …</param>
/// <param name="Extension">".png" or ".mp4".</param>
internal sealed record CaptureTarget(string PartPath, string Folder, string Name, int Number, string Extension);

/// <summary>Where screenshots lie.</summary>
/// <param name="Usual">EmberDeck's own folder; null when Windows knows none.</param>
/// <param name="Chosen">The person's own folder now, or null.</param>
/// <param name="Used">Whether a screenshot was ever saved here. Until then no name says anything: every picture is somebody else's.</param>
/// <param name="Previews">Where small copies of captures lie, without a note and without such a name; null: nowhere.</param>
internal sealed record ShotPlaces(string? Usual, string? Chosen, bool Used, string? Previews = null);

/// <summary>Where captures go and what they are called. Nothing is ever overwritten, no half file gets a real name, no path or
/// title comes from outside this PC, and every failure becomes a <see cref="CaptureException"/> without a path. May wait for a
/// slow drive, so never on the dashboard's thread.</summary>
/// <param name="freeSpace">Free bytes on the drive of a folder, null when nobody knows.</param>
/// <param name="system">Windows' own folder for pictures or clips.</param>
/// <param name="cloud">The folders OneDrive keeps in step.</param>
internal sealed partial class CaptureFiles(Func<string, long?>? freeSpace = null, Func<CaptureKind, string?>? system = null, Func<IEnumerable<string?>>? cloud = null)
{
    private const string Own = "EmberDeck", Part = ".part";
    private const int LongestTitle = 80, LongestPath = 259;
    /// <summary>With a longer one there would be no room for a name.</summary>
    public const int LongestFolder = 200;
    /// <summary>Below this nothing is saved. Twice a clip's size has to fit as well. What a device asks for counts as a clip.</summary>
    private const long ClipSpace = Report.CategoryChecks.LowSpaceBytes, ShotSpace = 100_000_000;

    private readonly Func<string, long?> _freeSpace = freeSpace ?? FreeSpace;
    private readonly Func<IEnumerable<string?>> _cloud = cloud ?? (() => new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" }.Select(Environment.GetEnvironmentVariable));

    /* ---------------- names ---------------- */

    /// <summary>A game's title as a part of a file name: nothing Windows forbids, nothing that turns the reading direction (a name
    /// must not look as if it had another ending), no reserved name. Empty when nothing is left.</summary>
    public static string CleanTitle(string? title, int longest = LongestTitle)
    {
        var clean = new StringBuilder();
        foreach (var rune in (title ?? "").EnumerateRunes())
        {
            // A broken half of a character is read as U+FFFD.
            if (rune == Rune.ReplacementChar || Rune.GetUnicodeCategory(rune) is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator) continue;
            if (rune.IsBmp && Array.IndexOf(Path.GetInvalidFileNameChars(), (char)rune.Value) >= 0) continue;
            if (Rune.IsWhiteSpace(rune)) { if (clean.Length > 0 && clean[^1] != ' ') clean.Append(' '); continue; }
            if (clean.Length + rune.Utf16SequenceLength > longest) break;
            clean.Append(rune);
        }
        if (clean.Length > longest) clean.Length = longest;
        var text = clean.ToString().TrimEnd(' ', '.');
        return Reserved().IsMatch(text) ? "" : text;
    }
    /// <summary>Names of devices, also with an ending behind them.</summary>
    [GeneratedRegex(@"\A(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|(?:COM|LPT)[0-9¹²³])\s*(?:\.|\z)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex Reserved();

    /// <summary>"&lt;game&gt; 2026-12-28 21-14-05", without a game "Screenshot …" or "Clip …".</summary>
    /// <param name="local">Local time.</param>
    public static string Name(CaptureKind kind, string? game, DateTime local, int longestTitle = LongestTitle)
    {
        var title = longestTitle > 0 ? CleanTitle(game, Math.Min(longestTitle, LongestTitle)) : "";
        if (title.Length == 0) title = kind == CaptureKind.Clip ? "Clip" : "Screenshot";
        return title + " " + local.ToString("yyyy'-'MM'-'dd HH'-'mm'-'ss", CultureInfo.InvariantCulture);
    }

    /* ---------------- folders ---------------- */

    /// <summary>A portable copy, and one a program drives (tests, showcase): their captures stay in the data folder.</summary>
    private bool Inside => system == null && (AppPaths.Portable || Agents.AgentStart.DrivenCopy);

    /// <summary>The person's own folder, else EmberDeck's below Windows' pictures or videos (<see cref="Inside"/>: in the data
    /// folder).</summary>
    public string Folder(CaptureKind kind, string? own)
    {
        if (own != null) return own;
        if (Inside) return Path.Combine(AppPaths.Root, "captures", "files");
        return Path.Combine(SystemFolder(kind) ?? throw new CaptureException(CaptureError.Gone), Own);
    }
    private string? SystemFolder(CaptureKind kind)
    {
        if (system != null) return system(kind);
        var clip = kind == CaptureKind.Clip;
        if (ShlObj.KnownFolder(clip ? ShlObj.Videos : ShlObj.Pictures) is { } known) return known;
        return Environment.GetFolderPath(clip ? Environment.SpecialFolder.MyVideos : Environment.SpecialFolder.MyPictures) is { Length: > 0 } old ? old : null;
    }

    /// <summary>How the settings show the folder. Only a short name, never the path.</summary>
    public CaptureFolder Describe(CaptureKind kind, string? own)
    {
        string folder;
        try { folder = Folder(kind, own); }
        catch (CaptureException) { folder = ""; /* Windows knows no such folder: named all the same, but not ready */ }
        var local = folder.Length > 0 && !LauncherService.IsNetworkPath(folder);
        // EmberDeck's own folder is made with the first capture; until then the one above it counts.
        var ok = local && (Directory.Exists(folder) || (own == null && (Inside || Directory.Exists(Path.GetDirectoryName(folder)))));
        var label = own != null ? Short(folder)
            : Inside ? Path.GetRelativePath(Path.GetDirectoryName(AppPaths.Root)!, folder).Replace("\\", " › ", StringComparison.Ordinal)
            : (kind == CaptureKind.Clip ? "Videos" : Loc.T("Bilder", "Pictures")) + " › " + Own;
        return new CaptureFolder(label, own != null, local && _cloud().Any(root => Below(folder, root)), ok);
    }
    /// <summary>Whether the drive has less room than a capture needs. Nobody knows, or there is no such folder: false.</summary>
    public bool Low(CaptureKind kind, string? own)
    {
        try { return _freeSpace(Folder(kind, own)) < (kind == CaptureKind.Clip ? ClipSpace : ShotSpace); }
        catch (CaptureException) { return false; }
    }
    private static string Short(string folder)
    {
        var parts = folder.Split(['\\', '/'], StringSplitOptions.RemoveEmptyEntries);
        return parts.Length switch { 0 => "", 1 => parts[0], 2 => parts[0] + " › " + parts[1], _ => parts[0] + " › … › " + parts[^1] };
    }
    private static bool Below(string folder, string? root) =>
        !string.IsNullOrWhiteSpace(root) && (Path.TrimEndingDirectorySeparator(folder) + '\\').StartsWith(Path.TrimEndingDirectorySeparator(root) + '\\', StringComparison.OrdinalIgnoreCase);

    /// <summary>An own folder as it is kept: a whole path on a drive letter, written as Windows writes it ("D:/a/../Clips" is
    /// "D:\Clips"). Null when it is none. The one rule for <see cref="Test"/> and for capture.json, so nothing that passes the try
    /// is dropped afterwards. Whether the drive is there is asked when something is written: one that is unplugged today is not
    /// forgotten.</summary>
    internal static string? Whole(string? folder)
    {
        static bool OnDrive(string path) => path.Length >= 3 && char.IsAsciiLetter(path[0]) && path[1] == ':' && path[2] is '\\' or '/';
        if (folder == null || folder.Length > LongestPath || !OnDrive(folder) || folder.IndexOfAny(Path.GetInvalidPathChars()) >= 0 || folder.IndexOf(':', 2) >= 0) return null;
        var whole = Path.GetFullPath(folder); // a device name in it gives "\\.\NUL"
        return whole.Length <= LongestFolder && OnDrive(whole) ? whole : null;
    }

    /// <summary>Tries a folder the person has just chosen by writing a small file, which is gone again afterwards.</summary>
    /// <exception cref="InvalidDataException">No whole path on a drive; the message is one for the interface.</exception>
    public void Test(string folder)
    {
        LauncherService.RequireDrivePath(folder, "Ordner");
        folder = Whole(folder) ?? throw new CaptureException(CaptureError.Refused);
        if (!Directory.Exists(folder)) throw new CaptureException(CaptureError.Gone);
        Creating(() =>
        {
            using var file = new FileStream(Path.Combine(folder, $"EmberDeck {Guid.NewGuid():N}.tmp"), FileMode.CreateNew, FileAccess.Write, FileShare.None, 1, FileOptions.DeleteOnClose);
            file.Write("EmberDeck"u8);
            file.Flush(true);
            return true;
        });
    }

    /* ---------------- never on a device ---------------- */

    /// <summary>Where screenshots lie right now.</summary>
    /// <param name="chosen">The person's own folder now, or null.</param>
    /// <param name="root">The data folder.</param>
    internal static ShotPlaces Places(string? chosen, string? root = null)
    {
        string? usual;
        try { usual = new CaptureFiles().Folder(CaptureKind.Shot, null); }
        catch (CaptureException) { usual = null; /* nothing of ours can lie there */ }
        root ??= AppPaths.Root;
        return new ShotPlaces(usual, chosen, File.Exists(Path.Combine(root, CaptureLibrary.FileName)), Path.Combine(root, CaptureLibrary.PreviewFolder));
    }

    /// <summary>A screenshot a device must not get to see, wherever a folder of pictures is shown to it (picture frame,
    /// slideshow): it may take one, and it knows the second. Ours is what carries our note, so nobody has to know which folder
    /// the person had chosen last year, and pictures of others stay where they are. Another program that saves one again drops
    /// the note: where screenshots lie, the name is enough. May read the beginning of the file.</summary>
    internal static bool StaysOnThePc(string file, ShotPlaces shots)
    {
        if (OurPart().IsMatch(Path.GetFileName(file))) return true; // still being written: the note may not be in it yet
        if (Directly(file, shots.Previews)) return true; // a frame on the data folder, or above a portable copy
        var named = IsShotName(file);
        // In EmberDeck's own folder, however deep, or directly in the person's: that may be all their pictures.
        var usual = shots.Usual != null && GameService.IsInside(file, shots.Usual);
        var among = usual || Directly(file, shots.Chosen);
        if (named && among && shots.Used) return true;
        // Only what could be one is opened, so a folder of holidays is read as fast as ever. One nobody can look into (it lies only
        // in the cloud) counts by its name: in EmberDeck's own folder always, for that may have come from the person's other PC.
        return (named || among) && (HasNote(file) ?? (named && (shots.Used || usual)));
    }

    private static bool Directly(string file, string? folder) =>
        folder != null && string.Equals(Path.GetDirectoryName(file), Path.TrimEndingDirectorySeparator(folder), StringComparison.OrdinalIgnoreCase);

    /// <returns>Null: nobody knows. Another program holds it, or it lies only in the cloud: whoever looks into those one by one
    /// downloads a whole folder.</returns>
    private static bool? HasNote(string file)
    {
        if (!file.EndsWith(".png", StringComparison.OrdinalIgnoreCase)) return false;
        try
        {
            if ((File.GetAttributes(file) & NotHere) != 0) return null;
            using var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1);
            Span<byte> start = stackalloc byte[CaptureImages.NoteWithin];
            return CaptureImages.IsOurs(start[..stream.ReadAtLeast(start, start.Length, throwOnEndOfStream: false)]);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-note", ex); return null; }
    }
    /// <summary>Windows fetches such a file when it is opened or read (…_OFFLINE, …_RECALL_ON_OPEN, …_RECALL_ON_DATA_ACCESS).</summary>
    private const FileAttributes NotHere = FileAttributes.Offline | (FileAttributes)0x00040000 | (FileAttributes)0x00400000;

    /// <summary>Whether a picture is called like one of our screenshots or a copy of one ("… - Copy.png"), of any kind a frame
    /// shows. Other programs give such names, too.</summary>
    internal static bool IsShotName(string file) => OurShot().IsMatch(Path.GetFileName(file));
    [GeneratedRegex(@"\A.+ [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}-[0-9]{2}-[0-9]{2}(?![0-9]).*\.(?:png|jpe?g|webp|gif|bmp|avif)\z", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)] private static partial Regex OurShot();

    /* ---------------- writing ---------------- */

    /// <summary>Checks the drive, takes a free name and makes the empty file to write into.</summary>
    /// <param name="own">The person's folder or null. Only EmberDeck's own is made when it is missing.</param>
    /// <param name="bytes">About how large it will be.</param>
    /// <param name="byDevice">A phone or tablet asked for it: it has to leave as much room as a clip, so it cannot fill the drive.</param>
    public CaptureTarget Reserve(CaptureKind kind, string? own, string? game, DateTime local, long bytes, bool byDevice = false)
    {
        var folder = Folder(kind, own);
        try { LauncherService.RequireDrivePath(folder, "Ordner"); }
        catch (InvalidDataException ex) { throw new CaptureException(CaptureError.Gone, ex); }
        if (own != null && !Directory.Exists(folder)) throw new CaptureException(CaptureError.Gone);
        var needed = kind == CaptureKind.Clip || byDevice ? Math.Max(ClipSpace, 2 * bytes) : ShotSpace;
        if (_freeSpace(folder) < needed) throw new CaptureException(CaptureError.Full);
        if (own == null) Creating(() => Directory.CreateDirectory(folder));

        var extension = kind == CaptureKind.Clip ? ".mp4" : ".png";
        var room = LongestPath - folder.Length - 1 - " 2026-12-28 21-14-05 999".Length - Part.Length - extension.Length;
        var name = Name(kind, game, local, room);
        for (var number = 1; ; number++)
        {
            var part = Numbered(folder, name, number, Part + extension);
            if (File.Exists(Numbered(folder, name, number, extension)) || File.Exists(part)) continue;
            var taken = Creating(() =>
            {
                try { new FileStream(part, FileMode.CreateNew, FileAccess.Write, FileShare.None).Dispose(); return true; }
                catch (IOException ex) when (Exists(ex)) { return false; }
            });
            if (taken) return new CaptureTarget(part, folder, name, number, extension);
        }
    }

    /// <summary>Gives the finished file its real name: the one it was promised, or the next free one if somebody took that.</summary>
    /// <returns>The whole path.</returns>
    public string Finish(CaptureTarget target)
    {
        for (var number = target.Number; ; number++)
        {
            var path = Numbered(target.Folder, target.Name, number, target.Extension);
            if (File.Exists(path)) continue;
            try { File.Move(target.PartPath, path, overwrite: false); return path; }
            catch (IOException ex) when (Exists(ex)) { /* somebody was faster: the next number */ }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new CaptureException(ErrorOf(ex), ex); }
        }
    }

    /// <summary>Removes what was not finished. Also when there is nothing any more.</summary>
    public void Discard(CaptureTarget target) => Remove(target.PartPath);

    /// <summary>At the start: removes half files a crash has left, only in our folders, only with a name we give, and not what
    /// another copy is writing right now.</summary>
    /// <returns>How many.</returns>
    public int CleanUp(IEnumerable<string?> ownFolders)
    {
        var folders = new List<string>();
        foreach (var kind in new[] { CaptureKind.Shot, CaptureKind.Clip })
            try { folders.Add(Folder(kind, null)); }
            catch (CaptureException) { /* Windows knows no such folder, so nothing of ours lies there */ }
        folders.AddRange(ownFolders.OfType<string>());
        var removed = 0;
        // Nothing of ours lies on a server, also where Windows' own folders were moved to one. Asking one that does not answer takes long.
        foreach (var folder in folders.Where(folder => !LauncherService.IsNetworkPath(folder)).Distinct(StringComparer.OrdinalIgnoreCase))
            try
            {
                if (!Directory.Exists(folder)) continue;
                foreach (var file in Directory.EnumerateFiles(folder, "*" + Part + ".*").Where(file => OurPart().IsMatch(Path.GetFileName(file))).ToArray())
                    if (Remove(file)) removed++;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-clean", ex); }
        return removed;
    }
    [GeneratedRegex(@"\A.+ [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}-[0-9]{2}-[0-9]{2}(?: [0-9]{1,9})?\.part\.(?:png|mp4)\z", RegexOptions.CultureInvariant)] private static partial Regex OurPart();

    private static bool Remove(string part)
    {
        try { if (!File.Exists(part)) return false; File.Delete(part); return true; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("capture-clean", ex); return false; }
    }
    private static string Numbered(string folder, string name, int number, string ending) => Path.Combine(folder, name + (number > 1 ? " " + number.ToString(CultureInfo.InvariantCulture) : "") + ending);

    /* ---------------- errors ---------------- */

    /// <summary>What a failure of a drive, of the file system or of the MP4 writer means for the person.</summary>
    public static CaptureError ErrorOf(Exception error)
    {
        if (error is CaptureException own) return own.Error;
        if (error is not (IOException or UnauthorizedAccessException or System.Runtime.InteropServices.COMException or System.ComponentModel.Win32Exception)) return CaptureError.Failed;
        var code = error is System.ComponentModel.Win32Exception windows ? windows.NativeErrorCode : (uint)error.HResult >> 16 == 0x8007 ? error.HResult & 0xFFFF : -1;
        return code switch
        {
            39 or 112 or 1295 => CaptureError.Full, // disk full, quota used up
            5 or 19 or 65 => CaptureError.Refused, // no right (also Windows' folder protection), write-protected
            3 or 15 or 20 or 21 or 53 or 55 or 59 or 64 or 67 or 433 or 1167 or 1231 => CaptureError.Gone, // folder, drive, device or network is not there
            _ => CaptureError.Failed,
        };
    }

    /// <summary>Makes something new. Windows' folder protection refuses that also with "file not found", although the folder is there.</summary>
    internal static T Creating<T>(Func<T> make)
    {
        try { return make(); }
        catch (FileNotFoundException ex) { throw new CaptureException(CaptureError.Refused, ex); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new CaptureException(ErrorOf(ex), ex); }
    }
    private static bool Exists(IOException ex) => (ex.HResult & 0xFFFF) is 80 or 183; // ERROR_FILE_EXISTS, ERROR_ALREADY_EXISTS

    private static long? FreeSpace(string folder)
    {
        try { return new DriveInfo(Path.GetPathRoot(folder)!).AvailableFreeSpace; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow("capture-space", ex); return null; }
    }
}

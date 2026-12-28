using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services.Remote;

/// <summary>A file that arrived, for the PC's own card. <paramref name="Id"/> is random and good for this run;
/// <paramref name="Picture"/>: there is a small picture of it (<see cref="RemoteReceived.Preview"/>). Never for a device,
/// never logged.</summary>
internal sealed record RemoteReceivedFile(string Id, string Name, long Size, DateTimeOffset At, bool Picture);

/// <summary>
/// The newest files phones and tablets sent, with small pictures of the newest photos. In memory only: the list is written
/// nowhere, after a restart it is made again from the files that carry EmberDeck's mark (<see cref="RestoreAsync"/>). The
/// card gets the small pictures made here, never an original and never a path. Thread-safe; reads the drive, so never on the
/// interface's thread.
/// </summary>
internal sealed class RemoteReceived
{
    /// <summary>Files in the list, and pictures kept with it, at most.</summary>
    public const int Kept = 100, Pictures = 12;
    /// <summary>Files looked at after a restart, at most: the folder may be a large one.</summary>
    private const int LookedAt = 500;

    private sealed record Entry(string Path, RemoteReceivedFile File, byte[]? Preview);

    private readonly object _gate = new();
    // Newest first; replaced as a whole.
    private List<Entry> _files = [];
    // One picture at a time: a phone that sends fifty must not take the PC's processor from a game.
    private readonly SemaphoreSlim _making = new(1, 1);

    /// <summary>The list or a picture changed. Any thread.</summary>
    public event Action? Changed;

    /// <summary>A file arrived. In the list at once; its picture follows. Completes when that is made. Never throws.</summary>
    public async Task AddAsync(string path)
    {
        long size;
        try { size = new FileInfo(path).Length; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("remote-file", ex); return; }
        Take([Of(path, size, DateTimeOffset.UtcNow)]);
        await PictureAsync(path).ConfigureAwait(false);
    }

    /// <summary>After a start: the newest received files of the folder, recognised by EmberDeck's own mark, so nothing else that
    /// lies there is shown. Never throws, makes no folder.</summary>
    public Task RestoreAsync(string folder) => Task.Run(async () =>
    {
        List<Entry> found = [];
        try
        {
            if (LauncherService.IsNetworkPath(folder) || !Directory.Exists(folder)) return;
            foreach (var file in new DirectoryInfo(folder).EnumerateFiles().OrderByDescending(f => f.LastWriteTimeUtc).Take(LookedAt))
            {
                if (found.Count >= Pictures) break;
                if (!file.Name.StartsWith(RemoteUploadName.UnfinishedPrefix, StringComparison.OrdinalIgnoreCase) && RemoteUploadDisk.Marked(file.FullName))
                    found.Add(Of(file.FullName, file.Length, file.LastWriteTimeUtc));
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("remote-file", ex); }
        if (found.Count == 0) return;
        Take(found);
        foreach (var entry in found) await PictureAsync(entry.Path).ConfigureAwait(false);
    });

    /// <summary>The newest files, without those the person has deleted, moved or renamed since.</summary>
    public IReadOnlyList<RemoteReceivedFile> List()
    {
        List<Entry> now;
        lock (_gate) now = _files;
        var gone = now.Where(e => !File.Exists(e.Path)).Select(e => e.File.Id).ToHashSet(StringComparer.Ordinal);
        lock (_gate)
        {
            if (gone.Count > 0) _files = [.. _files.Where(e => !gone.Contains(e.File.Id))];
            return [.. _files.Select(e => e.File)];
        }
    }

    /// <summary>The small picture (JPEG) of a file in the list, or null.</summary>
    public byte[]? Preview(string id)
    {
        lock (_gate) return _files.Find(e => e.File.Id == id)?.Preview;
    }

    private static Entry Of(string path, long size, DateTimeOffset at) =>
        new(path, new(RemoteCrypto.B64Url(RemoteCrypto.Random(12)), Path.GetFileName(path), size, at, false), null);

    private void Take(IEnumerable<Entry> entries)
    {
        lock (_gate)
        {
            var known = _files.Select(e => e.Path).ToHashSet(StringComparer.OrdinalIgnoreCase);
            // The ones added now come first among equals.
            _files = [.. entries.Where(e => !known.Contains(e.Path)).Concat(_files).OrderByDescending(e => e.File.At).Take(Kept)];
        }
        Tell();
    }

    private async Task PictureAsync(string path)
    {
        await _making.WaitAsync().ConfigureAwait(false);
        byte[]? picture;
        try { picture = await Task.Run(() => RemoteUploadPreview.Make(path)).ConfigureAwait(false); }
        finally { _making.Release(); }
        if (picture == null) return;
        lock (_gate)
        {
            var pictures = 0;
            _files = [.. _files.Select(e =>
            {
                var made = string.Equals(e.Path, path, StringComparison.OrdinalIgnoreCase) ? picture : e.Preview;
                if (made != null && ++pictures > Pictures) made = null;
                return made == e.Preview ? e : e with { Preview = made, File = e.File with { Picture = made != null } };
            })];
        }
        Tell();
    }

    private void Tell()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn("remote-file", ex); }
    }
}

/// <summary>
/// The small picture of a received photo. The file comes from a device, so neither its name nor its type counts: only the
/// kinds phones send are read, told by their first bytes, which keeps every other picture reader of Windows shut; the size a
/// file claims is looked at before anything is decoded, and it is decoded straight to the small size. The result is a new
/// JPEG without anything the phone wrote beside the picture (place, maker, time).
/// </summary>
internal static class RemoteUploadPreview
{
    /// <summary>The shorter side in pixels; the longer one is at most four times that.</summary>
    public const int Side = 360;
    /// <summary>The largest photo phones take today has 200 million pixels.</summary>
    private const long MaxPixels = 210_000_000, MaxBytes = 150_000_000;

    /// <summary>The picture as a JPEG, or null when the file is none of the known kinds or cannot be read. Never throws.</summary>
    public static byte[]? Make(string file)
    {
        try
        {
            using var input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
            if (input.Length is < 16 or > MaxBytes) return null;
            Span<byte> start = stackalloc byte[16];
            input.ReadExactly(start);
            if (!Known(start)) return null;
            input.Position = 0;
            // Only the header so far.
            var frame = BitmapDecoder.Create(input, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            int width = frame.PixelWidth, height = frame.PixelHeight;
            if (width < 1 || height < 1 || (long)width * height > MaxPixels) return null;
            var turn = Turn(frame);

            var scale = Math.Min(1, Math.Min((double)Side / Math.Min(width, height), 4.0 * Side / Math.Max(width, height)));
            input.Position = 0;
            var image = new BitmapImage();
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
            image.StreamSource = input;
            if (scale < 1) image.DecodePixelWidth = Math.Max(1, (int)Math.Round(width * scale));
            image.EndInit();

            BitmapSource small = new FormatConvertedBitmap(image, PixelFormats.Bgr24, null, 0);
            if (turn != null) small = new TransformedBitmap(small, turn);
            var encoder = new JpegBitmapEncoder { QualityLevel = 82 };
            encoder.Frames.Add(BitmapFrame.Create(small));
            using var output = new MemoryStream();
            encoder.Save(output);
            return output.ToArray();
        }
        // Damaged, a kind Windows has no reader for (HEIC without its extension), held by another program, gone: no picture.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException or FormatException or ArgumentException or InvalidOperationException
            or OutOfMemoryException or OverflowException or System.Runtime.InteropServices.COMException)
        {
            Log.Swallow("remote-file", ex);
            return null;
        }
    }

    /// <summary>JPEG, PNG, GIF, WebP, BMP, HEIC by their first bytes.</summary>
    private static bool Known(ReadOnlySpan<byte> start) =>
        start.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]) || start.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        || start.StartsWith("GIF87a"u8) || start.StartsWith("GIF89a"u8) || start.StartsWith("BM"u8)
        || (start.StartsWith("RIFF"u8) && start[8..].StartsWith("WEBP"u8))
        || (start[4..].StartsWith("ftyp"u8) && (start[8..].StartsWith("heic"u8) || start[8..].StartsWith("heix"u8) || start[8..].StartsWith("mif1"u8)));

    /// <summary>How the picture has to be turned to stand upright: phones store it as the sensor saw it and write the way they
    /// were held beside it. Null: not at all.</summary>
    private static Transform? Turn(BitmapFrame frame)
    {
        object? value;
        try { value = (frame.Metadata as BitmapMetadata)?.GetQuery("System.Photo.Orientation"); }
        catch (Exception ex) when (ex is NotSupportedException or InvalidOperationException or ArgumentException or IOException or System.Runtime.InteropServices.COMException) { return null; }
        var (mirror, angle) = value is ushort way ? way switch
        {
            2 => (true, 0), 3 => (false, 180), 4 => (true, 180), 5 => (true, 270), 6 => (false, 90), 7 => (true, 90), 8 => (false, 270), _ => (false, 0),
        } : (false, 0);
        if (!mirror && angle == 0) return null;
        var turn = new TransformGroup();
        if (mirror) turn.Children.Add(new ScaleTransform(-1, 1));
        if (angle != 0) turn.Children.Add(new RotateTransform(angle));
        turn.Freeze();
        return turn;
    }
}

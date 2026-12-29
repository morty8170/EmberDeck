using System.Buffers.Binary;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace EmberDeck.Services.Remote;

/// <summary>A file that arrived, for the PC's own card. <paramref name="Id"/> is random, good for this run and told to no device;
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
    public const int Kept = 500, Pictures = 24;
    /// <summary>Files looked at after a restart, at most: the folder may be a large one, and hold much that never came from a
    /// phone.</summary>
    private const int LookedAt = 1000;

    /// <param name="Tried">Its picture was made, or there is none.</param>
    private sealed record Entry(string Path, RemoteReceivedFile File, byte[]? Preview, bool Tried = false);

    private readonly object _gate = new();
    // Newest first; replaced as a whole.
    private List<Entry> _files = [];
    // One picture at a time: a phone that sends fifty must not take the PC's processor from a game.
    private readonly SemaphoreSlim _making = new(1, 1);
    private volatile bool _wanted;

    /// <summary>Makes the small picture of a file (tests count).</summary>
    public Func<string, byte[]?> Make { get; init; } = RemoteUploadPreview.Make;

    /// <summary>A card shows the files (or none does any more). Pictures are made only then: the bytes come from a device, and
    /// what nobody looks at must not cost the PC anything. Completes when the pictures that are missing are made. Never
    /// throws.</summary>
    public Task WantAsync(bool wanted)
    {
        _wanted = wanted;
        return MakeMissingAsync();
    }

    /// <summary>The list or a picture changed. Any thread.</summary>
    public event Action? Changed;

    /// <summary>A file arrived. In the list at once; its picture follows while somebody looks. Completes when that is made.
    /// Never throws.</summary>
    /// <param name="id">What the card calls it already (<see cref="RemoteUploads.Arriving"/>).</param>
    public async Task AddAsync(string path, string? id = null)
    {
        long size;
        try { size = new FileInfo(path).Length; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("remote-file", ex); return; }
        Take([Of(path, size, DateTimeOffset.UtcNow, id)], arrived: true);
        await MakeMissingAsync().ConfigureAwait(false);
    }

    /// <summary>After a start, and when another folder was chosen: the newest received files of the folder, recognised by
    /// EmberDeck's own mark, so nothing else that lies there is shown. What lies in another folder leaves the list. Their
    /// pictures follow with <see cref="WantAsync"/>. Reads the drive; never throws, makes no folder.</summary>
    /// <returns>Whether all of the folder could be looked at.</returns>
    public bool Restore(string folder)
    {
        List<Entry> found = [];
        var whole = true;
        try
        {
            if (!LauncherService.IsNetworkPath(folder) && Directory.Exists(folder))
            {
                // Where it really lies: what arrives is known by that path, too (RemoteUploadFolder).
                folder = RemoteUploadDisk.Real(folder) ?? folder;
                foreach (var file in new DirectoryInfo(folder).EnumerateFiles().OrderByDescending(f => f.LastWriteTimeUtc).Take(LookedAt))
                {
                    if (found.Count >= Kept) break;
                    if (!file.Name.StartsWith(RemoteUploadName.UnfinishedPrefix, StringComparison.OrdinalIgnoreCase) && RemoteUploadDisk.Marked(file.FullName))
                        found.Add(Of(file.FullName, file.Length, file.LastWriteTimeUtc));
                }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("remote-file", ex); whole = false; }
        bool other;
        lock (_gate)
        {
            var here = _files.Where(e => string.Equals(Path.GetDirectoryName(e.Path), Path.TrimEndingDirectorySeparator(folder), StringComparison.OrdinalIgnoreCase)).ToList();
            other = here.Count < _files.Count;
            _files = here;
        }
        // Told only when something is different: whoever asks because of that asks again.
        if (!Take(found, arrived: false) && other) Tell();
        return whole;
    }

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

    private static Entry Of(string path, long size, DateTimeOffset at, string? id = null) =>
        new(path, new(id ?? RemoteCrypto.B64Url(RemoteCrypto.Random(12)), Path.GetFileName(path), size, at, false), null);

    /// <param name="arrived">Just received: an entry of that path is of a file that is gone. Else what is known stays.</param>
    /// <returns>Whether there was a new one; told then.</returns>
    private bool Take(IReadOnlyCollection<Entry> entries, bool arrived)
    {
        lock (_gate)
        {
            var stay = (arrived ? entries : _files).Select(e => e.Path).ToHashSet(StringComparer.OrdinalIgnoreCase);
            if (!arrived && entries.All(e => stay.Contains(e.Path))) return false;
            // The ones added now come first among equals.
            _files = [.. (arrived ? entries.Concat(_files.Where(e => !stay.Contains(e.Path))) : entries.Where(e => !stay.Contains(e.Path)).Concat(_files)).OrderByDescending(e => e.File.At).Take(Kept)];
        }
        Tell();
        return true;
    }

    /// <summary>Makes the missing pictures, the newest first, one after the other, and none beyond the ones that are kept: a
    /// device that sends hundreds costs no more than what is shown.</summary>
    private async Task MakeMissingAsync()
    {
        if (!_wanted) return;
        await _making.WaitAsync().ConfigureAwait(false);
        try
        {
            while (_wanted && Missing() is { } entry)
            {
                var picture = await Task.Run(() => Make(entry.Path)).ConfigureAwait(false);
                Keep(entry.File.Id, picture);
                if (picture != null) Tell();
            }
        }
        finally { _making.Release(); }
    }

    /// <summary>The newest file whose picture was not tried yet; null when there are enough pictures of newer ones.</summary>
    private Entry? Missing()
    {
        lock (_gate)
        {
            var pictures = 0;
            foreach (var entry in _files)
            {
                if (!entry.Tried) return entry;
                if (entry.Preview != null && ++pictures == Pictures) return null;
            }
            return null;
        }
    }

    private void Keep(string id, byte[]? picture)
    {
        lock (_gate)
        {
            var pictures = 0;
            _files = [.. _files.Select(e =>
            {
                if (e.File.Id == id) e = e with { Tried = true, Preview = picture, File = e.File with { Picture = picture != null } };
                // One too many goes, and may come back when newer ones are deleted.
                return e.Preview != null && ++pictures > Pictures ? e with { Tried = false, Preview = null, File = e.File with { Picture = false } } : e;
            })];
        }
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
/// <para>What a small file can cost: Windows unpacks some kinds whole (<see cref="MaxWholePixels"/>), goes over a JPEG once per
/// step in it (<see cref="MaxSteps"/>), and lists every picture of a file before it shows the first one – 6 MB of empty GIF
/// frames took a gigabyte, so GIF is not read at all, nor are moving WebP and HEIC files with a long list – it keeps
/// a list of everything beside the picture (<see cref="MaxParts"/>), and of a PNG it unpacks that as well, so it gets only the
/// picture itself (<see cref="PngAlone"/>). A picture frame may show the folder these files lie in, so it asks here, too
/// (<see cref="ForWindows"/>).</para>
/// </summary>
internal static class RemoteUploadPreview
{
    /// <summary>The shorter side in pixels; the longer one is at most four times that.</summary>
    public const int Side = 360;
    /// <summary>The largest photo phones take today has 200 million pixels.</summary>
    internal const long MaxPixels = 210_000_000;
    private const long MaxBytes = 150_000_000;
    /// <summary>For kinds Windows must unpack whole before it can make them small (PNG, WebP, a JPEG built up in steps): their
    /// memory and time grow with the size they claim (a JPEG of 1.2 MB and 208 million pixels took 1.3 GB). Phones send
    /// screenshots and saved pictures that way, not photos.</summary>
    private const long MaxWholePixels = 50_000_000;
    /// <summary>Steps of a JPEG that is built up; programs write about ten. And the bytes a HEIC file may need to list its parts
    /// (a photo of 200 million pixels has about a thousand).</summary>
    private const int MaxSteps = 30, MaxList = 1 << 20;
    /// <summary>Parts beside the picture (texts, tables, colours), and pieces of the picture itself in a PNG.</summary>
    private const int MaxParts = 1000, MaxPieces = 20_000;
    /// <summary>Bytes of the picture in a PNG: a screenshot has a few megabytes.</summary>
    private const int MaxPng = 64 << 20;

    /// <summary>The picture as a JPEG, or null when the file is none of the known kinds or cannot be read. Never throws.</summary>
    public static byte[]? Make(string file)
    {
        try
        {
            using var input = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete, 1 << 16);
            if (input.Length > MaxBytes) return null;
            var turn = Turn(Direction(input));
            using var source = ForWindows(input, out var most);
            if (source == null) return null;
            // Only the header so far.
            var frame = BitmapDecoder.Create(source, BitmapCreateOptions.DelayCreation | BitmapCreateOptions.IgnoreColorProfile, BitmapCacheOption.None).Frames[0];
            int width = frame.PixelWidth, height = frame.PixelHeight;
            if (width < 1 || height < 1 || (long)width * height > most) return null;

            var scale = Math.Min(1, Math.Min((double)Side / Math.Min(width, height), 4.0 * Side / Math.Max(width, height)));
            source.Position = 0;
            var image = new BitmapImage();
            image.BeginInit();
            image.CacheOption = BitmapCacheOption.OnLoad;
            image.CreateOptions = BitmapCreateOptions.IgnoreColorProfile;
            image.StreamSource = source;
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

    /// <summary>What Windows may read of a picture somebody else may have made, from its beginning; null: none of the known kinds,
    /// damaged, or made to cost a lot. Reads the file, decodes nothing.</summary>
    /// <param name="most">The pixels it may have. Whoever decodes it looks first at what it claims.</param>
    /// <param name="frame">For a picture frame, which people also fill from their PC: BMP as well, one plain picture, and AVIF,
    /// which lists its parts as HEIC does.</param>
    /// <param name="texts">So many bytes of the plain texts beside a PNG as well: when it was taken. Never a packed one.</param>
    internal static Stream? ForWindows(Stream input, out long most, bool frame = false, int texts = 0)
    {
        most = 0;
        if (input.Length < 24) return null;
        Span<byte> start = stackalloc byte[24];
        input.Position = 0;
        input.ReadExactly(start);
        var plain = frame && start.StartsWith("BM"u8);
        if (!plain && !Known(start) && !(frame && start[4..].StartsWith("ftypavif"u8))) return null;
        var alone = start[0] == 0x89 ? PngAlone(input, texts) : null;
        most = start[0] switch
        {
            0xFF => Jpeg(input),
            0x89 => alone == null ? 0 : MaxWholePixels,
            (byte)'R' => FewParts(input) ? MaxWholePixels : 0,
            _ => plain ? MaxWholePixels : FewPictures(input) ? MaxPixels : 0,
        };
        if (most == 0) return null;
        var source = alone ?? input;
        source.Position = 0;
        return source;
    }

    /// <summary>The pixels a JPEG may have. Windows reads a plain one whose colours stand together row by row; every other one it
    /// keeps in memory whole. 0: not one a phone or a program writes (too many steps or parts).</summary>
    private static long Jpeg(Stream input)
    {
        input.Position = 2;
        Span<byte> head = stackalloc byte[8];
        var (whole, colours, steps) = (false, 0, 0);
        for (var parts = 0; parts < MaxParts; parts++)
        {
            int marker;
            do
            {
                // Up to the next marker: over the picture itself, where 0xFF is followed by 0 or a restart mark.
                for (marker = input.ReadByte(); marker is not (0xFF or -1); marker = input.ReadByte()) { }
                while (marker == 0xFF) marker = input.ReadByte();
            }
            while (marker is 0 or 1 or (>= 0xD0 and <= 0xD8));
            var at = input.Position;
            if (marker == 0xD9 || input.ReadAtLeast(head, head.Length, throwOnEndOfStream: false) < head.Length) return steps > 0 ? MaxWholePixels : 0;
            if (marker == 0xDA)
            {
                if (steps++ == 0 && !whole && head[2] == colours) return MaxPixels;
                if (steps > MaxSteps) return 0;
            }
            else if (marker is >= 0xC0 and <= 0xCF and not (0xC4 or 0xC8 or 0xCC)) (whole, colours) = (whole || marker > 0xC1, head[7]);
            input.Position = at + Math.Max((ushort)2, BinaryPrimitives.ReadUInt16BigEndian(head));
        }
        return 0;
    }

    /// <summary>A PNG with nothing but its picture. Windows unpacks every packed text beside it completely (1 MB took 53 seconds
    /// and 2 GB), so it never gets to see one, nor anything else a phone or somebody else wrote there. Null: damaged, more parts
    /// than programs write, or a picture too large to copy. The pieces of a large picture count apart: there are thousands.</summary>
    /// <param name="texts">Bytes of texts that are not packed and may stay.</param>
    private static MemoryStream? PngAlone(Stream input, int texts)
    {
        input.Position = 8;
        Span<byte> head = stackalloc byte[8];
        var keep = new List<(long At, int Length)>();
        long all = 8;
        for (int parts = 0, pieces = 0; ;)
        {
            var at = input.Position;
            if (parts >= MaxParts || pieces >= MaxPieces || input.ReadAtLeast(head, head.Length, throwOnEndOfStream: false) < head.Length) return null;
            var end = at + 12 + BinaryPrimitives.ReadUInt32BigEndian(head);
            if (end > input.Length) return null;
            var kind = head[4..];
            if (kind.SequenceEqual("IDAT"u8)) pieces++; else parts++;
            var words = end - at <= texts && (kind.SequenceEqual("tEXt"u8) || (kind.SequenceEqual("iTXt"u8) && NotPacked(input)));
            if (words) texts -= (int)(end - at);
            if (words || kind.SequenceEqual("IDAT"u8) || kind.SequenceEqual("IHDR"u8) || kind.SequenceEqual("PLTE"u8) || kind.SequenceEqual("tRNS"u8) || kind.SequenceEqual("IEND"u8))
            {
                if ((all += end - at) > MaxPng) return null;
                keep.Add((at, (int)(end - at)));
            }
            if (kind.SequenceEqual("IEND"u8)) break;
            input.Position = end;
        }
        var alone = new byte[all];
        input.Position = 0;
        input.ReadExactly(alone, 0, 8);
        var to = 8;
        foreach (var (at, length) in keep)
        {
            input.Position = at;
            input.ReadExactly(alone, to, length);
            to += length;
        }
        return new(alone, writable: false);
    }

    /// <summary>Whether an iTXt part, read from behind its head, says that its text is not packed: a name of at most 79 letters, a
    /// zero, and then a zero again.</summary>
    private static bool NotPacked(Stream input)
    {
        Span<byte> start = stackalloc byte[81];
        start = start[..input.ReadAtLeast(start, start.Length, throwOnEndOfStream: false)];
        return start.IndexOf((byte)0) is >= 0 and var name && name + 1 < start.Length && start[name + 1] == 0;
    }

    /// <summary>Whether a WebP holds no more parts than programs write.</summary>
    private static bool FewParts(Stream input)
    {
        input.Position = 12;
        Span<byte> head = stackalloc byte[8];
        for (var parts = 0; parts < MaxParts; parts++)
        {
            if (input.ReadAtLeast(head, head.Length, throwOnEndOfStream: false) < head.Length) return true;
            long size = BinaryPrimitives.ReadUInt32LittleEndian(head[4..]);
            input.Position += size + (size & 1);
        }
        return false;
    }

    /// <summary>Whether the list of what is in a HEIC file ("meta") is short enough for one photo.</summary>
    internal static bool FewPictures(Stream input)
    {
        input.Position = 0;
        Span<byte> head = stackalloc byte[8];
        for (var boxes = 0; boxes < 100 && input.ReadAtLeast(head, 8, throwOnEndOfStream: false) == 8; boxes++)
        {
            var size = BinaryPrimitives.ReadUInt32BigEndian(head);
            // 0: to the end of the file, 1: a size of 64 bits. No phone writes its list that way.
            if (size < 8) return false;
            if (head[4..].SequenceEqual("meta"u8)) return size <= MaxList;
            input.Position += size - 8;
        }
        return false;
    }

    /// <summary>JPEG, PNG, WebP that does not move, HEIC, by their first bytes.</summary>
    internal static bool Known(ReadOnlySpan<byte> start) =>
        start.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]) || start.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        || (IsWebp(start) && !Moves(start))
        || (start[4..].StartsWith("ftyp"u8) && (start[8..].StartsWith("heic"u8) || start[8..].StartsWith("heix"u8) || start[8..].StartsWith("mif1"u8)));

    internal static bool IsWebp(ReadOnlySpan<byte> start) => start.StartsWith("RIFF"u8) && start[8..].StartsWith("WEBP"u8);

    /// <summary>GIF, or a WebP of many pictures.</summary>
    internal static bool Moves(ReadOnlySpan<byte> start) => start.StartsWith("GIF8"u8) || (IsWebp(start) && start[12..].StartsWith("VP8X"u8) && (start[20] & 2) != 0);

    /// <summary>JPEG, PNG or WebP: how it lies in its file, as phones write it beside it, 1 (upright) to 8. Phones store a picture as
    /// the sensor saw it. Read from the file itself, before anything is decoded: Windows does not find it in a PNG, nor in every
    /// WebP. 1 for everything else, and that is right for HEIC and AVIF: whoever decodes one turns it by himself.</summary>
    internal static int Direction(Stream input)
    {
        Span<byte> head = stackalloc byte[12];
        input.Position = 0;
        if (input.ReadAtLeast(head, head.Length, throwOnEndOfStream: false) < head.Length) return 1;
        if (head.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]))
        {
            input.Position = 2;
            for (var parts = 0; parts < MaxParts && input.ReadAtLeast(head[..4], 4, throwOnEndOfStream: false) == 4; parts++)
            {
                // Up to the picture itself.
                if (head[0] != 0xFF || head[1] is 0xDA or 0xD9) return 1;
                // Any number of them may stand in front of a part.
                if (head[1] == 0xFF) { input.Position -= 3; continue; }
                var length = Math.Max(2, (int)BinaryPrimitives.ReadUInt16BigEndian(head[2..])) - 2;
                var next = input.Position + length;
                // The same kind of part may hold something else, too.
                if (head[1] == 0xE1 && Note(input, length) is { } way) return way;
                input.Position = next;
            }
        }
        else if (head[0] == 0x89 && head[1..].StartsWith("PNG"u8))
        {
            input.Position = 8;
            for (var parts = 0; parts < MaxParts && input.ReadAtLeast(head[..8], 8, throwOnEndOfStream: false) == 8 && !head[4..].StartsWith("IDAT"u8); parts++)
            {
                var length = BinaryPrimitives.ReadUInt32BigEndian(head);
                if (head[4..].StartsWith("eXIf"u8)) return Note(input, length) ?? 1;
                input.Position += length + 4L;
            }
        }
        else if (IsWebp(head))
            for (var parts = 0; parts < MaxParts && input.ReadAtLeast(head[..8], 8, throwOnEndOfStream: false) == 8; parts++)
            {
                var length = BinaryPrimitives.ReadUInt32LittleEndian(head[4..]);
                if (head.StartsWith("EXIF"u8)) return Note(input, length) ?? 1;
                input.Position += length + (length & 1L);
            }
        return 1;
    }

    /// <summary>The direction out of a camera's note (EXIF) that begins here; null: this is none, or it does not say. Only its first
    /// list, at most the 64 KB a JPEG has room for.</summary>
    private static int? Note(Stream input, long length)
    {
        var whole = new byte[Math.Min(length, 1 << 16)];
        ReadOnlySpan<byte> note = whole.AsSpan(0, input.ReadAtLeast(whole, whole.Length, throwOnEndOfStream: false));
        // In front of it in a JPEG, and in a WebP of some programs.
        if (note.StartsWith("Exif\0\0"u8)) note = note[6..];
        var big = note.StartsWith("MM\0*"u8);
        if (note.Length < 8 || (!big && !note.StartsWith("II*\0"u8))) return null;
        var list = big ? BinaryPrimitives.ReadUInt32BigEndian(note[4..]) : BinaryPrimitives.ReadUInt32LittleEndian(note[4..]);
        if (list > note.Length - 2) return null;
        note = note[(int)list..];
        ushort Two(ReadOnlySpan<byte> at) => big ? BinaryPrimitives.ReadUInt16BigEndian(at) : BinaryPrimitives.ReadUInt16LittleEndian(at);
        var entries = Two(note);
        for (var at = 2; entries > 0 && at + 12 <= note.Length; entries--, at += 12)
            // Its number, one short number, and its value.
            if (Two(note[at..]) == 0x0112) return Two(note[(at + 2)..]) == 3 && Two(note[(at + 8)..]) is >= 1 and <= 8 and var way ? way : null;
        return null;
    }

    /// <summary>How a picture has to be turned to stand upright. Null: not at all.</summary>
    internal static Transform? Turn(int direction)
    {
        var (mirror, angle) = direction switch
        {
            2 => (true, 0), 3 => (false, 180), 4 => (true, 180), 5 => (true, 270), 6 => (false, 90), 7 => (true, 90), 8 => (false, 270), _ => (false, 0),
        };
        if (!mirror && angle == 0) return null;
        var turn = new TransformGroup();
        if (mirror) turn.Children.Add(new ScaleTransform(-1, 1));
        if (angle != 0) turn.Children.Add(new RotateTransform(angle));
        turn.Freeze();
        return turn;
    }
}

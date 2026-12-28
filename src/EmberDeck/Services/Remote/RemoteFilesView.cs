using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The state key "files" for the card "Vom Handy" (<see cref="PhoneState"/>): what arrived, what is on its way, how much there is
/// in all, and whether the folder takes anything. Every part of it asks the drive, so it is read on the thread pool, and only
/// while a card shows it (<see cref="Want"/>). It holds names and sizes, never a path; the pictures of the newest photos come
/// by their id (<see cref="RemoteReceivedPictures"/>).
/// <para><c>{ way, running: [{ id, name, kind, size, received }], list: [{ id, name, kind, size, at, picture }], count, photos,
/// videos, more, folder }</c>: <c>list</c> names the newest <see cref="Listed"/>, the numbers count all received files that are
/// still in the folder (<c>more</c>: there are more than EmberDeck counts).</para>
/// </summary>
internal sealed class RemoteFilesView : IDisposable
{
    /// <summary>The newest files the state names.</summary>
    public const int Listed = 24;
    private const string Area = "remote-file";

    private readonly RemoteUploads _uploads;
    private readonly RemoteReceived _received;
    private readonly RemoteUploadFolder _folder;
    private readonly Func<string> _way;
    private readonly object _gate = new();
    // What the drive said last; null before the first look.
    private JsonObject? _still;
    private bool _wanted, _reading, _again, _restored, _closed;

    /// <param name="way">Whether a device may send files (<see cref="PhoneState.Way"/>).</param>
    public RemoteFilesView(RemoteUploads uploads, RemoteReceived received, RemoteUploadFolder folder, Func<string> way)
    {
        (_uploads, _received, _folder, _way) = (uploads, received, folder, way);
        // Many times while a file comes: the drive is not asked again for that.
        _uploads.Changed += Tell;
        _received.Changed += Read;
    }

    /// <summary>What <see cref="Now"/> gives may be different; only while a card shows it. Any thread.</summary>
    public event Action? Changed;

    /// <summary>The state as it is at this moment; null while none shows it or before the first look. Asks no drive.</summary>
    public JsonObject? Now()
    {
        JsonObject state;
        lock (_gate)
        {
            if (!_wanted || _closed || _still == null) return null;
            state = (JsonObject)_still.DeepClone();
        }
        state["way"] = _way();
        state["running"] = new JsonArray([.. _uploads.Running().Select(file => (JsonNode)new JsonObject
        {
            ["id"] = file.Id, ["name"] = file.Name, ["kind"] = KindOf(file.Name), ["size"] = file.Size, ["received"] = file.Received,
        })]);
        return state;
    }

    /// <summary>A card shows it (said again every few seconds while it does), or none does any more. Never waits.</summary>
    public void Want(bool wanted)
    {
        bool ended;
        lock (_gate)
        {
            ended = _wanted && !wanted;
            _wanted = wanted;
        }
        // The files the person deleted in the meantime leave the list, and the folder is looked at.
        if (wanted) Read();
        if (ended) _received.WantAsync(false).Forget(Area);
    }

    /// <summary>The person chose another folder: the list is of that one.</summary>
    public void FolderChanged()
    {
        lock (_gate) _restored = false;
        Read();
    }

    private void Read()
    {
        lock (_gate)
        {
            if (!_wanted || _closed) return;
            if (_reading) { _again = true; return; }
            _reading = true;
        }
        Task.Run(ReadAll).Forget(Area);
    }

    private void ReadAll()
    {
        while (true)
        {
            try
            {
                bool restore;
                lock (_gate) (restore, _restored) = (!_restored, true);
                if (restore) _received.Restore(_folder.Current);
                var still = Still();
                lock (_gate) _still = still;
                Tell();
                // The missing pictures, one after the other; each one is told like a new file.
                _received.WantAsync(true).Forget(Area);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn(Area, ex); }
            lock (_gate)
            {
                if (!_again || !_wanted || _closed) { _reading = _again = false; break; }
                _again = false;
            }
        }
        // Switched off while this was reading: the pictures stop, too.
        bool wanted;
        lock (_gate) wanted = _wanted;
        if (!wanted) _received.WantAsync(false).Forget(Area);
    }

    private JsonObject Still()
    {
        var all = _received.List();
        var kinds = all.Select(file => KindOf(file.Name)).ToList();
        return new()
        {
            ["list"] = new JsonArray([.. all.Take(Listed).Select((file, i) => (JsonNode)new JsonObject
            {
                ["id"] = file.Id, ["name"] = file.Name, ["kind"] = kinds[i], ["size"] = file.Size, ["at"] = file.At, ["picture"] = file.Picture,
            })]),
            ["count"] = all.Count, ["photos"] = kinds.Count(kind => kind == "photo"), ["videos"] = kinds.Count(kind => kind == "video"), ["more"] = all.Count >= RemoteReceived.Kept,
            ["folder"] = Word(_folder.Now()),
        };
    }

    private void Tell()
    {
        lock (_gate) if (!_wanted || _closed || _still == null) return;
        Changed?.Invoke();
    }

    /// <summary>The interface's word for what is wrong with the folder (phone/phoneState.ts has a sentence for each).</summary>
    public static string Word(RemoteFolderState state) => JsonNamingPolicy.CamelCase.ConvertName(state.ToString());

    /// <summary>What a file is, by the ending of its name: "photo", "video", "audio", "document", "archive" or "file". Only for a
    /// symbol and a number; nothing is opened by it.</summary>
    public static string KindOf(string name) => Kinds.GetValueOrDefault(Path.GetExtension(name).TrimStart('.'), "file");

    private static readonly FrozenDictionary<string, string> Kinds = new[]
    {
        ("photo", "jpg jpeg jpe png heic heif webp gif avif bmp tif tiff dng"), ("video", "mp4 mov m4v mkv webm avi 3gp"), ("audio", "mp3 m4a aac wav flac ogg opus amr"),
        ("document", "pdf txt md rtf doc docx odt xls xlsx ods csv ppt pptx odp pages numbers key epub"), ("archive", "zip 7z rar tar gz"),
    }.SelectMany(kind => kind.Item2.Split(' ').Select(ending => KeyValuePair.Create(ending, kind.Item1))).ToFrozenDictionary(StringComparer.OrdinalIgnoreCase);

    public void Dispose()
    {
        lock (_gate) _closed = true;
        _uploads.Changed -= Tell;
        _received.Changed -= Read;
    }
}

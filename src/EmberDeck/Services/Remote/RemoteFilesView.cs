using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The state key "files" for the card "Vom Handy" (<see cref="PhoneState"/>): what arrived, what is on its way, how much there is
/// in all, and whether the folder takes anything. Every part of it asks the drive, so it is read on the thread pool, and only
/// while a card shows it (<see cref="Want"/>). It holds names and sizes, never a path; the pictures of the newest photos come
/// by their id (<see cref="RemoteReceivedPictures"/>).
/// <para><c>{ way, running: [{ id, name, kind, size, received }], list: [{ id, name, kind, size, at, picture }], count, photos,
/// videos, more, folder }</c>: <c>list</c> names the newest <see cref="Listed"/>, the numbers count all received files that are
/// still in the folder (<c>more</c>: there are more than EmberDeck counts). A file is in <c>running</c> or in <c>list</c>, with the same
/// id, at every moment: a card that lost it in between would lay itself out anew twice for each one.</para>
/// </summary>
internal sealed class RemoteFilesView : IDisposable
{
    /// <summary>The newest files the state names; each photo among them has its small picture.</summary>
    public const int Listed = RemoteReceived.Pictures;
    /// <summary>The state is told that often at most: a phone sends dozens of small photos in a second.</summary>
    private const int Pace = 200;
    private const string Area = "remote-file";

    private readonly RemoteUploads _uploads;
    private readonly RemoteReceived _received;
    private readonly RemoteUploadFolder _folder;
    private readonly Func<string> _way;
    private readonly object _gate = new();
    // What the drive said last; null before the first look.
    private JsonObject? _still;
    // _restored: the list has everything of the folder, and the folder was there all the time since.
    private bool _wanted, _reading, _again, _restored, _closed, _later;
    private long _toldAt = -Pace;

    /// <param name="way">Whether a device may send files (<see cref="PhoneState.Way"/>).</param>
    public RemoteFilesView(RemoteUploads uploads, RemoteReceived received, RemoteUploadFolder folder, Func<string> way)
    {
        (_uploads, _received, _folder, _way) = (uploads, received, folder, way);
        // Many times while a file comes: the drive is not asked again for that.
        _uploads.Changed += Moved;
        _received.Changed += Read;
    }

    /// <summary>What <see cref="Now"/> gives may be different; only while a card shows it. Any thread.</summary>
    public event Action? Changed;

    /// <summary>The state as it is at this moment; null while none shows it or before the first look. Asks no drive.</summary>
    public JsonObject? Now()
    {
        JsonObject state;
        IReadOnlyList<RemoteUploadProgress> running;
        lock (_gate)
        {
            if (!_wanted || _closed || _still == null) return null;
            state = (JsonObject)_still.DeepClone();
            // Together with the list (ReadAll): never in both, never in neither.
            running = _uploads.Arriving();
        }
        state["way"] = _way();
        state["running"] = new JsonArray([.. running.Select(file => (JsonNode)new JsonObject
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
        if (!ended) return;
        _received.WantAsync(false).Forget(Area);
        Moved();
    }

    /// <summary>The person chose another folder: the list is of that one.</summary>
    public void FolderChanged()
    {
        lock (_gate) _restored = false;
        Read();
    }

    /// <summary>A file came further. A complete one is looked for in the folder; while no card shows any it is simply there.</summary>
    private void Moved()
    {
        bool wanted;
        lock (_gate) wanted = _wanted && !_closed;
        var handed = _uploads.Handed();
        if (!wanted) _uploads.Settle(handed);
        else if (handed.Count > 0) Read();
        else Tell();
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
                var folder = _folder.Current;
                var whole = There(folder);
                if (restore && !_received.Restore(folder)) whole = false;
                // Before the list is read: it names these, or they are gone again.
                var handed = _uploads.Handed();
                var all = _received.List();
                var still = Still(all);
                lock (_gate)
                {
                    _still = still;
                    _uploads.Settle(handed.Concat(all.Select(file => file.Id)));
                    // A drive that was pulled out took its files from the list: they are looked for again once it is back.
                    if (!whole || !There(folder)) _restored = false;
                }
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

    private static bool There(string folder) => !LauncherService.IsNetworkPath(folder) && Directory.Exists(folder);

    private JsonObject Still(IReadOnlyList<RemoteReceivedFile> all)
    {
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
        lock (_gate)
        {
            if (!_wanted || _closed || _still == null) return;
            var wait = _toldAt + Pace - Environment.TickCount64;
            if (wait > 0)
            {
                // Said once more when the time has come, with what is true then.
                if (!_later) Later((int)wait).Forget(Area);
                _later = true;
                return;
            }
            _toldAt = Environment.TickCount64;
        }
        Changed?.Invoke();
    }

    private async Task Later(int wait)
    {
        await Task.Delay(wait).ConfigureAwait(false);
        lock (_gate) _later = false;
        Tell();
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
        _uploads.Changed -= Moved;
        _received.Changed -= Read;
    }
}

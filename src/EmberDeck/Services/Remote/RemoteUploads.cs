using System.Collections.Frozen;
using System.Diagnostics;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Whether a device has the right "Dateien an den PC senden". One place, so nothing else needs to know how the right
/// is kept.</summary>
internal static class RemoteFilesRight
{
    public static bool Of(RemoteDevice device)
    {
        ArgumentNullException.ThrowIfNull(device);
        return device.Files;
    }
}

/// <summary>The answer to a piece: the HTTP status, one of the fixed words (null: an empty answer, or a stored piece), and
/// which byte comes next.</summary>
internal readonly record struct RemotePieceAnswer(int Status, string? Word = null, long? Next = null);

/// <summary>A piece whose headers are genuine and whose body may be read now. Whoever holds one hands it to
/// <see cref="RemoteUploads.StoreAsync"/> exactly once, whatever became of the body.</summary>
internal sealed class RemotePieceReading
{
    // Never disposed: it has no timer, and whoever cuts it may be a moment behind the end of its request.
    private readonly CancellationTokenSource _cut = new();

    internal RemotePieceReading(RemoteUploads.Upload upload, RemoteUploads.Binding binding, RemotePieceHead head)
    {
        (Upload, Binding, Head) = (upload, binding, head);
    }

    internal RemoteUploads.Upload Upload { get; }
    internal RemoteUploads.Binding Binding { get; }
    internal RemotePieceHead Head { get; }

    /// <summary>A newer request of the same upload took over, or the upload is gone. The request then ends its own
    /// connection; nobody ever ends another request's.</summary>
    public CancellationToken Cut => _cut.Token;

    /// <summary>Under the upload's lock, while this still has the reading place. Whatever waits for the token runs
    /// elsewhere.</summary>
    internal void CutOff() => _ = _cut.CancelAsync();
}

/// <summary>A file on its way, for the PC's own card. Never for a device, never logged.</summary>
internal sealed record RemoteUploadProgress(string Id, string Name, long Size, long Received);

/// <summary>
/// Photos and files a phone or tablet sends to the PC (contract-upload; threat model T45): the commands <c>files.begin</c>,
/// <c>files.status</c>, <c>files.end</c>, <c>files.cancel</c> and the pieces of POST /api/upload (RemoteServer.Upload.cs).
/// An upload belongs to the device that began it and lives in memory only: it outlasts a session and a stopped listener, not
/// EmberDeck. Its bytes go into an unfinished file in the one folder for them (<see cref="RemoteUploadFolder"/>); only a
/// complete file with the right checksum gets the mark of the web and then its name, never over another file. Nothing here
/// opens or starts a file.
/// <para>What goes wrong for a known reason is a word in the answer, so the device can tell it from a missing right; only
/// arguments of another shape throw (<see cref="InvalidDataException"/>).</para>
/// <para>Thread-safe. Commands and pieces of one upload run one after the other (<see cref="Upload.Turn"/>); the body of a
/// piece is awaited outside. Everything runs on the thread pool, never on the interface's thread.</para>
/// </summary>
internal sealed class RemoteUploads(RemoteUploadFolder folder, Func<string, RemoteDevice?> find) : IDisposable
{
    /// <summary>Open uploads of one device, and of all together.</summary>
    public const int PerDevice = 4, InAll = 16;
    /// <summary>Finished ones a device may still ask about; the oldest are forgotten first.</summary>
    internal const int FinishedPerDevice = 256;
    /// <summary>What stays free on the drive.</summary>
    public const long Reserve = 1L << 30;
    /// <summary>An upload without any request for this long is dropped, a finished one forgotten.</summary>
    public static readonly TimeSpan Forgotten = TimeSpan.FromMinutes(60);
    /// <summary>One silent for this long gives way to a new one of the same device.</summary>
    public static readonly TimeSpan GivesWay = TimeSpan.FromSeconds(60);
    private static readonly TimeSpan SweepEvery = TimeSpan.FromMinutes(1);
    /// <summary>How long a new file waits until the folder rules can be read.</summary>
    private static readonly TimeSpan BeginPatience = TimeSpan.FromSeconds(3);
    private const int ProgressEvery = 500;
    private const string Area = "remote-file", UnfinishedEnding = ".part";

    private static readonly FrozenSet<string> Methods = new[] { "files.begin", "files.status", "files.end", "files.cancel" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>Whether the device has the right (see <see cref="Allows"/>, which also looks at its level).</summary>
    public Func<RemoteDevice, bool> Right { get; init; } = RemoteFilesRight.Of;
    /// <summary>Free bytes in a folder (tests: a drive of any size).</summary>
    public Func<string, long?> Free { get; init; } = RemoteUploadDisk.Free;
    /// <summary>Everything written so far goes to the drive itself, not only to Windows.</summary>
    public Action<FileStream> Flush { get; init; } = file => file.Flush(true);
    /// <summary>Marks a finished file as coming from outside, before it gets its name.</summary>
    public Action<string> Mark { get; init; } = RemoteUploadDisk.Mark;
    /// <summary>How long a complete file waits for another program that is in the way (of the file, or of the saved profile the
    /// folder rules are read from) before it is given up.</summary>
    public TimeSpan NamePatience { get; init; } = TimeSpan.FromSeconds(20);
    /// <summary>Milliseconds that only go forward (tests set their own).</summary>
    public Func<long> Clock { get; init; } = () => Environment.TickCount64;
    /// <summary>Takes a line of the log: area and text, fixed words only.</summary>
    public Action<string, string> Write { get; init; } = Log.Info;
    /// <summary>A file is complete (thread pool): its final path, and the id the PC's card knows it by (<see cref="Arriving"/>).</summary>
    public Action<string, string> Saved { get; init; } = (_, _) => { };
    /// <summary>Something under way began, went on (at most twice a second) or ended. Any thread.</summary>
    public event Action? Changed;

    private readonly object _gate = new();
    private readonly Dictionary<string, Upload> _uploads = new(StringComparer.Ordinal);
    private readonly HashSet<RemoteSession> _watched = [];
    // Unfinished files another program held when they were to go; tried again with every sweep and at the end.
    private readonly HashSet<string> _leftovers = new(StringComparer.OrdinalIgnoreCase);
    private readonly SemaphoreSlim _beginning = new(1, 1);
    private System.Threading.Timer? _sweep;
    private long _progressAt;
    private volatile bool _ended;

    internal enum UploadState { Open, Finished, Dropped }

    /// <summary>The session whose key signs the pieces now. Replaced as a whole.</summary>
    internal sealed record Binding(RemoteSession Session, RemoteUploadKey? Key);

    internal sealed class Upload(string id, string device, string once, long size, string name, RemoteFolderFacts folder)
    {
        public string Id { get; } = id;
        public string Device { get; } = device;
        public string Once { get; } = once;
        public long Size { get; } = size;
        public string Name { get; } = name;
        public RemoteFolderFacts Folder { get; } = folder;
        /// <summary>What the PC's own card calls it, on its way and afterwards. The device never hears it.</summary>
        public string Card { get; } = RemoteCrypto.B64Url(RemoteCrypto.Random(12));
        public string Unfinished { get; } = Path.Combine(folder.Path, RemoteUploadName.UnfinishedPrefix + id + UnfinishedEnding);

        /// <summary>One command or piece at a time; everything below changes only while it is held.</summary>
        public SemaphoreSlim Turn { get; } = new(1, 1);
        public FileStream? File { get; set; }
        public IncrementalHash Hash { get; } = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        /// <summary>The request whose body is being read (the reading place).</summary>
        public RemotePieceReading? Reading { get; set; }
        /// <summary>Number of the newest genuine request.</summary>
        public int Newest { get; set; }
        /// <summary>The finished file's name and checksum.</summary>
        public string? SavedAs { get; set; }
        public string? Sha256 { get; set; }
        /// <summary>Complete, and <see cref="RemoteUploads.Saved"/> knows it.</summary>
        public bool Handed { get => _handed; set => _handed = value; }
        private volatile bool _handed;
        /// <summary>The card has it in its list (<see cref="Settle"/>).</summary>
        public bool Settled { get => _settled; set => _settled = value; }
        private volatile bool _settled;

        // Also read without the turn.
        public UploadState State { get => _state; set => _state = value; }
        private volatile UploadState _state;
        public Binding? Bound { get => _bound; set => _bound = value; }
        private volatile Binding? _bound;
        /// <summary>Bytes stored without a gap.</summary>
        public long Next { get => Interlocked.Read(ref _next); set => Interlocked.Exchange(ref _next, value); }
        private long _next;
        /// <summary>When the device last said something about it.</summary>
        public long Heard { get => Interlocked.Read(ref _heard); set => Interlocked.Exchange(ref _heard, value); }
        private long _heard;
    }

    public static bool Handles(string method) => Methods.Contains(method);

    /// <summary>"Bedienen" at least, and the right.</summary>
    public bool Allows(RemoteDevice device)
    {
        ArgumentNullException.ThrowIfNull(device);
        return Enum.IsDefined(device.Tier) && RemoteDeviceStore.GrantsApply(device.Tier) && Right(device);
    }

    /* ---------------- commands ---------------- */

    /// <summary>What a command asks for, checked before anything happens.</summary>
    private sealed record Ask(string Method)
    {
        public string Upload { get; init; } = "";
        public string? Name { get; init; }
        public long Size { get; init; }
        public string? Type { get; init; }
        public string Once { get; init; } = "";
        public string Sha256 { get; init; } = "";
    }

    /// <summary>Runs one of the four commands for a session whose rights the caller has just checked. The answer's "error" is
    /// one of the contract's words.</summary>
    /// <param name="a">The arguments as the device signed them (JSON text).</param>
    /// <exception cref="InvalidDataException">Arguments of another shape.</exception>
    public Task<JsonObject> RunAsync(RemoteSession session, string method, string a)
    {
        ArgumentNullException.ThrowIfNull(session);
        var ask = Read(method, a);
        return Task.Run(async () =>
        {
            // The page of home on the road: /api/* does not reach it, so nothing begins, binds or ends. Cancelling works.
            if (session.FromHome && method != "files.cancel") return Word("road");
            try
            {
                return method switch
                {
                    "files.begin" => await BeginAsync(session, ask).ConfigureAwait(false),
                    "files.status" => await StatusAsync(session, ask.Upload).ConfigureAwait(false),
                    "files.end" => await EndAsync(session, ask.Upload, ask.Sha256).ConfigureAwait(false),
                    _ => await CancelAsync(session, ask.Upload).ConfigureAwait(false),
                };
            }
            catch (Exception ex) when (ex is not (OutOfMemoryException or RemoteRefused or InvalidDataException))
            {
                // Never an error of the command: the device would read "may not send files".
                Log.Warn(Area, ex);
                return method switch { "files.begin" => Refused(session, "folder"), "files.status" => Word("unknown"), "files.end" => Refused(session, "write"), _ => [] };
            }
        });
    }

    private static Ask Read(string method, string a)
    {
        if (!Handles(method)) throw Arg.Invalid("method");
        try
        {
            using var json = JsonDocument.Parse(a, new JsonDocumentOptions { MaxDepth = 8, AllowDuplicateProperties = false });
            var args = json.RootElement;
            if (args.ValueKind != JsonValueKind.Object) throw Arg.Invalid("args");
            if (method != "files.begin")
            {
                var upload = Bytes(args, "upload", RemoteUploadKey.IdBytes);
                return new(method) { Upload = upload, Sha256 = method == "files.end" ? Bytes(args, "sha256", 32) : "" };
            }
            if (!args.TryGetProperty("size", out var size) || size.ValueKind != JsonValueKind.Number || !size.TryGetInt64(out var bytes) || bytes < 0) throw Arg.Invalid("size");
            // A name or type that cannot be read is none: the file matters more.
            return new(method) { Name = Text(args, "name"), Size = bytes, Type = Text(args, "type") is { Length: <= 100 } type ? type : null, Once = Bytes(args, "once", 16) };
        }
        catch (JsonException) { throw Arg.Invalid("args"); }

        static string Bytes(JsonElement args, string field, int length) =>
            Text(args, field) is { } text && RemoteCrypto.TryFromB64Url(text, length, out _) ? text : throw Arg.Invalid(field);
        static string? Text(JsonElement args, string field)
        {
            if (!args.TryGetProperty(field, out var value) || value.ValueKind != JsonValueKind.String) return null;
            try { return value.GetString(); }
            // Half a character.
            catch (InvalidOperationException) { return null; }
        }
    }

    private static JsonObject Word(string word) => new() { ["error"] = word };

    /// <summary>A file that will not arrive: the word, and a line in the log.</summary>
    /// <param name="state">What is wrong with the folder, for the log alone: the device hears "folder", the PC shows why.</param>
    private JsonObject Refused(RemoteSession session, string word, RemoteFolderState state = RemoteFolderState.Fine)
    {
        Line(session.Device.Id, "file refused " + word + (state == RemoteFolderState.Fine ? "" : " " + RemoteFilesView.Word(state)));
        return Word(word);
    }

    private void Line(string device, string what) => Write(Area, RemoteTrail.Label(device) + ": " + what);

    private async Task<JsonObject> BeginAsync(RemoteSession session, Ask ask)
    {
        if (ask.Size > RemoteUploadKey.MaxFileSize) return Refused(session, "size");
        await SweepAsync().ConfigureAwait(false);
        var device = session.Device.Id;
        // Everything that takes time comes before the lock all devices share.
        var name = RemoteUploadName.Clean(ask.Name, ask.Type);
        while (true)
        {
            // These two as well: an upload that is just getting its name keeps its turn for a while, and the rules may take a moment
            // to read.
            if (Known() is { } known)
            {
                if (known.Size != ask.Size) throw Arg.Invalid("size");
                if (await BindAsync(session, known).ConfigureAwait(false)) return Begun(known);
            }
            if (_ended) return Word("folder");
            var (target, state) = await OpenAsync().ConfigureAwait(false);
            if (target == null) return Refused(session, "folder", state);
            // One beginning at a time: the same one sent twice makes one upload, and nobody counts the same room twice.
            await _beginning.WaitAsync().ConfigureAwait(false);
            try
            {
                if (Known() != null) continue;
                return await MakeAsync(session, ask, name, target).ConfigureAwait(false);
            }
            finally { _beginning.Release(); }
        }

        Upload? Known() => All().FirstOrDefault(u => u.Device == device && u.Once == ask.Once && u.State != UploadState.Dropped);
    }

    private static JsonObject Begun(Upload upload) => new() { ["upload"] = upload.Id, ["piece"] = RemoteUploadKey.PieceSize, ["next"] = upload.Next };

    /// <summary>The folder for a new file; null when it takes none, also a moment later, and why.</summary>
    private async Task<(RemoteFolderFacts? Folder, RemoteFolderState State)> OpenAsync()
    {
        for (var waited = Stopwatch.StartNew(); ;)
        {
            if (folder.Open(out var state) is { } target) return (target, state);
            if (state != RemoteFolderState.Unknown || _ended || waited.Elapsed >= BeginPatience || waited.Elapsed >= NamePatience) return (null, state);
            await Task.Delay(50).ConfigureAwait(false);
        }
    }

    /// <summary>A new upload with its unfinished file, or the word why not. One at a time.</summary>
    private async Task<JsonObject> MakeAsync(RemoteSession session, Ask ask, string name, RemoteFolderFacts target)
    {
        var device = session.Device.Id;
        if (_ended) return Word("folder");
        if (Free(target.Path) is not { } free) return Refused(session, "folder");
        if (Room(device, ask.Size, target, free, out var leaving) is { } word) return Refused(session, word);
        foreach (var old in leaving) await DropAsync(old).ConfigureAwait(false);

        var upload = new Upload(RemoteCrypto.B64Url(RemoteCrypto.Random(RemoteUploadKey.IdBytes)), device, ask.Once, ask.Size, name, target) { Heard = Clock() };
        try { upload.File = RemoteUploadDisk.Create(upload.Unfinished); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Log.Warn(Area, ex);
            return Refused(session, WordFor(ex) == "space" ? "space" : "folder");
        }
        lock (_gate)
        {
            _uploads[upload.Id] = upload;
            _sweep ??= new(_ => SweepAsync().Forget(Area), null, SweepEvery, SweepEvery);
        }
        Bind(session, upload);
        // EmberDeck may have ended, or the right gone, while the file was made and nobody could see it here.
        if (_ended || !StillAllowed(device))
        {
            await DropAsync(upload).ConfigureAwait(false);
            if (_ended) return Word("folder");
            throw RemoteRefused.NotGranted();
        }
        Tell();
        return Begun(upload);
    }

    /// <summary>Whether a new file fits; else the word. <paramref name="leaving"/>: silent uploads of the same device that give
    /// way to it, only as many as it takes and none when it would not help. One whose turn is taken is not silent: something is
    /// being done with it right now, and nobody waits for that here.</summary>
    private string? Room(string device, long size, RemoteFolderFacts target, long free, out List<Upload> leaving)
    {
        leaving = [];
        var open = All().Where(u => u.State == UploadState.Open).ToList();
        var now = Clock();
        var silent = new Queue<Upload>(open.Where(u => u.Device == device && u.Turn.CurrentCount > 0 && now - u.Heard >= (long)GivesWay.TotalMilliseconds).OrderBy(u => u.Heard));
        if (open.Count(u => u.Device == device) >= PerDevice)
        {
            if (silent.Count == 0) return "busy";
            leaving.Add(silent.Dequeue());
        }
        if (open.Count - leaving.Count >= InAll) { leaving = []; return "busy"; }

        var there = open.Where(u => u.Folder.Volume == target.Volume).ToList();
        while (true)
        {
            var gone = leaving;
            var left = free - Reserve - size - there.Except(gone).Sum(u => u.Size - u.Next) + there.Intersect(gone).Sum(u => u.Next);
            if (left >= 0) return null;
            if (silent.Count == 0) { leaving = []; return "space"; }
            leaving.Add(silent.Dequeue());
        }
    }

    private async Task<JsonObject> StatusAsync(RemoteSession session, string id) =>
        Of(session, id) is { } upload && await BindAsync(session, upload).ConfigureAwait(false) ? new() { ["next"] = upload.Next } : Word("unknown");

    private async Task<JsonObject> CancelAsync(RemoteSession session, string id)
    {
        if (Of(session, id) is { } upload) await DropAsync(upload).ConfigureAwait(false);
        return [];
    }

    private async Task<JsonObject> EndAsync(RemoteSession session, string id, string sha256)
    {
        if (Of(session, id) is not { } upload) return Word("unknown");
        string? word = null;
        var state = RemoteFolderState.Fine;
        var fresh = false;
        await upload.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            upload.Heard = Clock();
            switch (upload.State)
            {
                case UploadState.Dropped: return Word("unknown");
                case UploadState.Finished: if (upload.Sha256 != sha256) return Word("sum"); break;
                default:
                    // The caller looked before this waited for its turn.
                    if (!StillAllowed(upload.Device)) throw Gone(upload);
                    if (upload.Next < upload.Size) return new() { ["error"] = "incomplete", ["next"] = upload.Next };
                    try { (word, state) = await FinishAsync(upload, sha256).ConfigureAwait(false); }
                    catch (Exception ex) when (ex is not (OutOfMemoryException or RemoteRefused)) { Log.Warn(Area, ex); word = WordFor(ex); }
                    if (word != null) DropLocked(upload); else fresh = true;
                    break;
            }
        }
        finally { upload.Turn.Release(); }
        if (word != null) { Tell(); return Refused(session, word, state); }
        var name = upload.SavedAs!;
        if (fresh)
        {
            Line(upload.Device, "file saved");
            Trim(upload.Device);
            try { Saved(Path.Combine(upload.Folder.Path, name), upload.Card); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn(Area, ex); }
            // Until now it counts as on its way (Arriving).
            upload.Handed = true;
            Tell();
        }
        // Signed with the session that asks; null: it has ended, nobody hears this, and the device asks again.
        using var key = RemoteUploadKey.From(session.Sign, upload.Id);
        var place = Path.GetFileName(upload.Folder.Path.TrimEnd('\\'));
        return new() { ["name"] = name, ["folder"] = place.Length > 0 ? place : null, ["proof"] = key?.SavedProof(sha256, name) };
    }

    /// <summary>The device may no longer send files: its upload goes before it hears so. Under the turn.</summary>
    private RemoteRefused Gone(Upload upload)
    {
        DropLocked(upload);
        Tell();
        return RemoteRefused.NotGranted();
    }

    /// <summary>The complete file gets its mark and its name; else the word why not (the caller drops it), with what is wrong
    /// with the folder if that is it. Under the turn.
    /// EmberDeck keeps the file open all the time (<see cref="RemoteUploadDisk.Create"/>), so what gets the name is what the
    /// checksum was made of. A scanner deep in Windows can still refuse for a moment, and so can the profile the folder rules
    /// come from. That is no reason to throw away what may be gigabytes, so this waits (<see cref="NamePatience"/>).</summary>
    private async Task<(string? Word, RemoteFolderState Folder)> FinishAsync(Upload upload, string sha256)
    {
        if (RemoteCrypto.B64Url(upload.Hash.GetHashAndReset()) != sha256) return ("sum", RemoteFolderState.Fine);
        // On the drive before the device hears "done": people delete the photo from the phone then.
        Flush(upload.File!);
        var waited = Stopwatch.StartNew();
        for (var pause = 25; ; pause = Math.Min(2 * pause, 400))
        {
            var patient = waited.Elapsed < NamePatience && !_ended;
            // Each time: something may start from this folder since the file began, or since the last try.
            if (folder.Again(upload.Folder, out var state) != null)
            {
                try { return (Name(upload, sha256, patient), RemoteFolderState.Fine); }
                catch (Exception ex) when (patient && Held(ex)) { Log.Swallow(Area, ex); }
            }
            else if (state != RemoteFolderState.Unknown || !patient) return ("folder", state);
            await Task.Delay(pause).ConfigureAwait(false);
            // The device may be gone meanwhile, too.
            if (!StillAllowed(upload.Device)) throw Gone(upload);
        }
    }

    /// <summary>First the mark, then the name: a file never stands there without it.</summary>
    /// <param name="patient">Whether a file that is held (<see cref="Held"/>) is worth another try: then this throws.</param>
    private string? Name(Upload upload, string sha256, bool patient)
    {
        try { Mark(upload.Unfinished); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or NotSupportedException && !(patient && Held(ex)))
        {
            Log.Warn(Area, ex);
            // Still held by another program: this file starts over. A drive or folder that takes no mark: none can come.
            return WordFor(ex) == "space" ? "space" : Code(ex) is 32 or 33 ? "write" : "folder";
        }
        foreach (var name in RemoteUploadName.Candidates(upload.Name))
        {
            var path = Path.Combine(upload.Folder.Path, name);
            if (Path.Exists(path)) continue;
            try { RemoteUploadDisk.Rename(upload.File!, path); }
            catch (IOException ex) when (!Held(ex) && Path.Exists(path)) { continue; }
            // The name as well, before the device hears "done": after a power cut the file would still be called like an unfinished
            // one, and the next start deletes those. It has its name now, so nothing here takes it back.
            try { Flush(upload.File!); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow(Area, ex); }
            upload.File!.Dispose();
            upload.File = null;
            (upload.SavedAs, upload.Sha256, upload.State) = (name, sha256, UploadState.Finished);
            return null;
        }
        return "write";
    }

    /// <summary>Another program is in the way, or Windows has not quite let go of a deleted file of that name.</summary>
    private static bool Held(Exception error) => Code(error) is 5 or 32 or 33;

    private static int Code(Exception error) => error.HResult & 0xFFFF;

    /// <summary>"space" for a full drive or a used up quota, else "write".</summary>
    internal static string WordFor(Exception error) => Code(error) is 112 or 39 or 1295 ? "space" : "write";

    /* ---------------- pieces ---------------- */

    /// <summary>Everything about a piece that its headers can say, in the contract's order (5.3, steps 3 to 5). Either an answer,
    /// or a reading: only then may the body be read.</summary>
    /// <param name="length">The body's stated length.</param>
    public async Task<(RemotePieceAnswer Answer, RemotePieceReading? Reading)> AdmitAsync(string upload, RemotePieceHead head, string mac, long length)
    {
        ArgumentNullException.ThrowIfNull(head);
        Upload? found;
        lock (_gate) _uploads.TryGetValue(upload, out found);
        if (found is not { State: not UploadState.Dropped } u) return (new(404, "unknown"), null);
        if (u.Bound is not { Key: { } key } bound) return (new(401, "session"), null);
        var check = key.Check(mac, head);
        if (check == RemotePieceCheck.Refused) return (new(403, "mac"), null);
        if (check != RemotePieceCheck.Good || bound.Session.IsClosed) return (new(401, "session"), null);

        RemoteDevice? device;
        try { device = find(u.Device); }
        // Not readable right now: nothing is dropped, the device tries again.
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException) { Log.Warn(Area, ex); return (new(500), null); }
        if (device == null || !Allows(device))
        {
            await DropAsync(u).ConfigureAwait(false);
            return (new(403, "rights"), null);
        }
        if (!RemoteDeviceStore.SameRights(device, bound.Session.Device)) return (new(401, "session"), null);

        await u.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            if (u.State == UploadState.Dropped) return (new(404, "unknown"), null);
            if (u.Bound != bound) return (new(401, "session"), null);
            if (head.Try <= u.Newest) return (new(409, "offset", u.Next), null);
            // From here on this is the newest genuine request: an older one that is still waiting for its body goes.
            u.Newest = head.Try;
            u.Heard = Clock();
            u.Reading?.CutOff();
            u.Reading = null;
            if (u.State == UploadState.Finished || head.Offset != u.Next) return (new(409, "offset", u.Next), null);
            if (length != Math.Min(RemoteUploadKey.PieceSize, u.Size - u.Next)) return (new(400, "length"), null);
            if (Free(u.Folder.Path) is { } free && free - length < Reserve)
            {
                DropLocked(u);
                Line(u.Device, "file refused space");
                Tell();
                return (new(507, "space"), null);
            }
            return (default, u.Reading = new(u, bound, head));
        }
        finally { u.Turn.Release(); }
    }

    /// <summary>What became of a piece's body: <paramref name="body"/> as it arrived, or empty when it did not (too slow, cut,
    /// link gone; a piece has at least one byte). Gives the reading place back first, in every case. Null: no answer, the
    /// request ends its own connection.</summary>
    /// <remarks>Not a nullable memory: <c>condition ? memory : null</c> is an empty one in C#, not none.</remarks>
    public async Task<RemotePieceAnswer?> StoreAsync(RemotePieceReading reading, ReadOnlyMemory<byte> body)
    {
        ArgumentNullException.ThrowIfNull(reading);
        var u = reading.Upload;
        await u.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            if (u.Reading == reading) u.Reading = null;
        }
        finally { u.Turn.Release(); }
        if (body.IsEmpty) return null;
        if (!reading.Head.Holds(body.Span)) return new(403, "mac");

        await u.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            // Time has passed since the headers were checked.
            if (u.State == UploadState.Dropped) return new(404, "unknown");
            if (u.Bound != reading.Binding || reading.Binding.Session.IsClosed) return new(401, "session");
            if (u.Newest != reading.Head.Try) return null;
            if (u.File is not { } file || reading.Head.Offset != u.Next) return new(409, "offset", u.Next);
            try { await file.WriteAsync(body).ConfigureAwait(false); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Log.Warn(Area, ex);
                var word = WordFor(ex);
                DropLocked(u);
                Line(u.Device, "file refused " + word);
                Tell();
                return new(word == "space" ? 507 : 500, word);
            }
            u.Hash.AppendData(body.Span);
            u.Next += body.Length;
            u.Heard = Clock();
        }
        finally { u.Turn.Release(); }
        var last = Interlocked.Read(ref _progressAt);
        if (Clock() - last >= ProgressEvery && Interlocked.CompareExchange(ref _progressAt, Clock(), last) == last) Tell();
        return new(200, null, reading.Head.Offset + body.Length);
    }

    /* ---------------- sessions, rights, time ---------------- */

    /// <summary>From now on the pieces need the key of this session. False when the upload is gone meanwhile.</summary>
    private async Task<bool> BindAsync(RemoteSession session, Upload upload)
    {
        await upload.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            if (upload.State == UploadState.Dropped) return false;
            upload.Heard = Clock();
            Bind(session, upload);
            return true;
        }
        finally { upload.Turn.Release(); }
    }

    private void Bind(RemoteSession session, Upload upload)
    {
        if (upload.Bound?.Session == session) return;
        var before = upload.Bound;
        upload.Bound = new(session, RemoteUploadKey.From(session.Sign, upload.Id));
        before?.Key?.Dispose();
        bool first;
        lock (_gate) first = _watched.Add(session);
        // Called at once when it has ended already.
        if (first) session.OnEnded(ended =>
        {
            lock (_gate) _watched.Remove(ended);
            foreach (var u in All()) if (u.Bound is { } bound && bound.Session == ended) bound.Key?.Dispose();
        });
        else if (session.IsClosed) upload.Bound.Key?.Dispose();
    }

    private Upload? Of(RemoteSession session, string id)
    {
        lock (_gate) return _uploads.TryGetValue(id, out var upload) && upload.Device == session.Device.Id ? upload : null;
    }

    private Upload[] All() { lock (_gate) return [.. _uploads.Values]; }

    private bool StillAllowed(string id)
    {
        try { return find(id) is { } device && Allows(device); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException) { return true; }
    }

    /// <summary>Drops every open upload of a device that is gone or may no longer send files. The host calls it whenever a
    /// device was changed or removed; also once a minute while something is open.</summary>
    public Task CheckRightsAsync() => Task.Run(async () =>
    {
        foreach (var device in All().Where(u => u.State == UploadState.Open).GroupBy(u => u.Device))
            if (!StillAllowed(device.Key))
                foreach (var upload in device) await DropAsync(upload).ConfigureAwait(false);
    });

    /// <summary>Forgets what nobody has asked about for <see cref="Forgotten"/>, looks at the rights, and deletes what
    /// another program held before.</summary>
    public async Task SweepAsync()
    {
        var now = Clock();
        foreach (var upload in All().Where(u => now - u.Heard >= (long)Forgotten.TotalMilliseconds)) await DropAsync(upload, finishedToo: true).ConfigureAwait(false);
        await CheckRightsAsync().ConfigureAwait(false);
        CleanHeld();
        lock (_gate)
        {
            if (_uploads.Count > 0 || _leftovers.Count > 0) return;
            _sweep?.Dispose();
            _sweep = null;
        }
    }

    /// <summary>A device that sends hundreds of files leaves no endless list.</summary>
    private void Trim(string device)
    {
        foreach (var old in All().Where(u => u.Device == device && u.State == UploadState.Finished).OrderByDescending(u => u.Heard).Skip(FinishedPerDevice)) Forget(old);
    }

    private async Task DropAsync(Upload upload, bool finishedToo = false)
    {
        await upload.Turn.WaitAsync().ConfigureAwait(false);
        try
        {
            if (upload.State == UploadState.Finished) { if (finishedToo) Forget(upload); return; }
            if (upload.State == UploadState.Dropped) return;
            DropLocked(upload);
        }
        finally { upload.Turn.Release(); }
        Tell();
    }

    /// <summary>The upload is gone and its unfinished file with it. Under the turn.</summary>
    private void DropLocked(Upload upload)
    {
        upload.State = UploadState.Dropped;
        upload.Reading?.CutOff();
        upload.Reading = null;
        upload.File?.Dispose();
        upload.File = null;
        for (var tries = 0; ; tries++)
        {
            try { File.Delete(upload.Unfinished); break; }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                // A virus scanner may hold it for a moment; what stays is tried again (CleanHeld).
                if (tries == 3)
                {
                    Log.Warn(Area, ex);
                    lock (_gate) _leftovers.Add(upload.Unfinished);
                    break;
                }
                Thread.Sleep(50);
            }
        }
        Forget(upload);
    }

    private void CleanHeld()
    {
        string[] held;
        lock (_gate) held = [.. _leftovers];
        foreach (var file in held)
        {
            try { File.Delete(file); }
            // The folder may be gone meanwhile, and the file with it.
            catch (DirectoryNotFoundException) { /* nothing left to delete */ }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow(Area, ex); continue; }
            lock (_gate) _leftovers.Remove(file);
        }
    }

    private void Forget(Upload upload)
    {
        lock (_gate) _uploads.Remove(upload.Id);
        upload.Bound?.Key?.Dispose();
        upload.Hash.Dispose();
    }

    /* ---------------- the PC ---------------- */

    /// <summary>What is on its way right now.</summary>
    public IReadOnlyList<RemoteUploadProgress> Running() =>
        [.. All().Where(u => u.State == UploadState.Open).Select(u => new RemoteUploadProgress(u.Id, u.Name, u.Size, u.Next))];

    /// <summary>The same for the PC's own card, by the id of the card: a complete file stays among them until the card has it in its
    /// list (<see cref="Settle"/>), so there is no moment in which it is nowhere.</summary>
    public IReadOnlyList<RemoteUploadProgress> Arriving() =>
        [.. All().Where(u => u.State == UploadState.Open || (u.State == UploadState.Finished && !u.Settled)).Select(u => new RemoteUploadProgress(u.Card, u.SavedAs ?? u.Name, u.Size, u.Next))];

    /// <summary>The complete ones <see cref="Saved"/> knows already; a list that is read after this names them, unless they are gone.</summary>
    public IReadOnlyList<string> Handed() => [.. All().Where(u => u.Handed && !u.Settled).Select(u => u.Card)];

    /// <summary>The card needs these no longer among the ones on their way.</summary>
    public void Settle(IEnumerable<string> cards)
    {
        var known = cards.ToHashSet(StringComparer.Ordinal);
        foreach (var upload in All()) if (upload.State == UploadState.Finished && known.Contains(upload.Card)) upload.Settled = true;
    }

    private void Tell()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn(Area, ex); }
    }

    /// <summary>At the start: deletes the unfinished files an EmberDeck that was cut off left in the folder, by their exact
    /// name only. One another EmberDeck is still writing cannot be deleted and stays. Makes no folder.</summary>
    public void CleanLeftovers()
    {
        try
        {
            var place = folder.Current;
            if (LauncherService.IsNetworkPath(place) || !Directory.Exists(place)) return;
            foreach (var file in Directory.EnumerateFiles(place, RemoteUploadName.UnfinishedPrefix + "*"))
            {
                var name = Path.GetFileName(file);
                if (!name.StartsWith(RemoteUploadName.UnfinishedPrefix, StringComparison.Ordinal) || !name.EndsWith(UnfinishedEnding, StringComparison.Ordinal)
                    || !RemoteCrypto.TryFromB64Url(name[RemoteUploadName.UnfinishedPrefix.Length..^UnfinishedEnding.Length], RemoteUploadKey.IdBytes, out _)) continue;
                try { File.Delete(file); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow(Area, ex); }
            }
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow(Area, ex); }
    }

    /// <summary>EmberDeck ends: nothing new, and no unfinished file stays.</summary>
    public void Dispose()
    {
        _ended = true;
        lock (_gate) { _sweep?.Dispose(); _sweep = null; }
        foreach (var upload in All())
        {
            // A piece being written holds the turn for a moment only; a drive that hangs does not hold up the end.
            if (!upload.Turn.Wait(TimeSpan.FromSeconds(1))) continue;
            try { if (upload.State == UploadState.Open) DropLocked(upload); else Forget(upload); }
            finally { upload.Turn.Release(); }
        }
        CleanHeld();
    }
}

using System.Collections.Concurrent;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The state key "files" of the card "Vom Handy": read away from the interface's thread and only while a card shows it,
/// with names and numbers and never a path.</summary>
public sealed class RemoteFilesViewTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-files-view-").FullName;
    private readonly RemoteReceived _received;
    private readonly RemoteUploadFolder _folder;
    private readonly RemoteUploads _uploads;
    private readonly RemoteFilesView _view;
    private readonly List<JsonObject> _told = [];
    private RemoteFolderRules? _rules = new([], []);
    private int _made, _slow;
    private string _way = PhoneState.Ready;

    public RemoteFilesViewTests()
    {
        _received = new() { Make = file => { Interlocked.Increment(ref _made); return Path.GetExtension(file) is ".jpg" or ".png" ? [1, 2, 3] : null; } };
        _folder = new(Path.Combine(_root, RemoteUploadFolder.FileName), () => Target, () => _rules);
        _uploads = new(_folder, _ => Phone) { Free = _ => 100L << 30, Write = (_, _) => { }, Saved = (path, id) => { Thread.Sleep(_slow); _received.AddAsync(path, id).Forget("test"); } };
        _view = new(_uploads, _received, _folder, () => _way);
        _view.Changed += () => { lock (_told) if (_view.Now() is { } state) _told.Add(state); };
    }

    public void Dispose()
    {
        _view.Dispose();
        _uploads.Dispose();
        TestFolder.Delete(_root);
    }

    private static readonly RemoteDevice Phone = new("dev-AAAAAAAAAAAAAAAAAAAA", "Demo-Pixel", "phone", RemoteTier.Control, RemoteScopes.None, false, null, null,
        [.. Enumerable.Repeat((byte)7, 32)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow) { Files = true };
    private string Target => Path.Combine(_root, "Eingang");

    private string Put(string name, int size = 5, bool marked = true, int hoursAgo = 0)
    {
        var path = Path.Combine(Directory.CreateDirectory(Target).FullName, name);
        File.WriteAllBytes(path, new byte[size]);
        if (marked) RemoteUploadDisk.Mark(path);
        if (hoursAgo > 0) File.SetLastWriteTimeUtc(path, DateTime.UtcNow.AddHours(-hoursAgo));
        return path;
    }

    private JsonObject? Last { get { lock (_told) return _told.LastOrDefault(); } }
    private int Told { get { lock (_told) return _told.Count; } }

    /// <summary>The newest state that fits; it comes from another thread.</summary>
    private async Task<JsonObject> Until(Func<JsonObject, bool> fits)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (true)
        {
            if (Last is { } state && fits(state)) return state;
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(10), "last: " + Last?.ToJsonString());
            await Task.Delay(5);
        }
    }

    private async Task Quiet()
    {
        for (var before = -1; before != Told;)
        {
            before = Told;
            await Task.Delay(150);
        }
    }

    private static RemoteSession Session()
    {
        var ks = RemoteCrypto.Random(32);
        return new("s1", Phone, (_, _) => Task.CompletedTask, _ => Task.CompletedTask) { Sign = parts => RemoteCrypto.B64Url(RemoteCrypto.Hmac(ks, parts)) };
    }

    /// <summary>A small file of one piece, from its first word to its last.</summary>
    private async Task SendAsync(RemoteSession session, string name, Action? begun = null)
    {
        var content = UploadVectors.Content(0, 500, 1);
        var answer = await _uploads.RunAsync(session, "files.begin", new JsonObject { ["name"] = name, ["size"] = content.Length, ["once"] = RemoteCrypto.B64Url(RemoteCrypto.Random(16)) }.ToJsonString());
        var upload = (string)answer["upload"]!;
        begun?.Invoke();
        using var key = RemoteUploadKey.From(session.Sign, upload)!;
        var head = RemotePieceHead.Of(0, 1, content);
        var (_, reading) = await _uploads.AdmitAsync(upload, head, key.PieceMac(head), content.Length);
        Assert.Equal(200, (await _uploads.StoreAsync(reading!, content))!.Value.Status);
        answer = await _uploads.RunAsync(session, "files.end", new JsonObject { ["upload"] = upload, ["sha256"] = RemoteCrypto.B64Url(System.Security.Cryptography.SHA256.HashData(content)) }.ToJsonString());
        Assert.Equal(name, (string?)answer["name"]);
    }

    private static string[] Names(JsonObject state) => [.. state["list"]!.AsArray().Select(f => (string)f!["name"]!)];
    private static bool Pictured(JsonObject state) => state["list"]!.AsArray().All(f => (string)f!["kind"]! != "photo" || (bool)f["picture"]!);

    [Fact]
    public async Task Nothing_is_read_and_no_picture_made_until_a_card_shows_it()
    {
        await _received.AddAsync(Put("a.jpg"));
        await Quiet();
        Assert.Equal((0, 0), (Told, _made));
        _view.Want(true);
        var state = await Until(Pictured);
        Assert.Equal(["a.jpg"], Names(state));
        Assert.Equal(1, _made);
        // No card any more: what comes then waits.
        _view.Want(false);
        await Quiet();
        var before = Told;
        await _received.AddAsync(Put("b.jpg"));
        await Quiet();
        Assert.Equal((before, 1), (Told, _made));
        _view.Want(true);
        Assert.Equal(["b.jpg", "a.jpg"], Names(await Until(s => Names(s).Length == 2 && Pictured(s))));
    }

    [Fact]
    public async Task The_first_state_already_has_what_came_before_this_start()
    {
        Put("gestern.jpg", hoursAgo: 30);
        Put("heute.pdf", 70, hoursAgo: 1);
        Put("meins.jpg", marked: false);
        _view.Want(true);
        await Until(_ => true);
        // Never an empty one first: the card would say "nothing yet" for a moment.
        lock (_told) Assert.Equal(["heute.pdf", "gestern.jpg"], Names(_told[0]));
        var state = await Until(Pictured);
        Assert.Equal(["count", "folder", "list", "more", "photos", "running", "videos", "way"], state.Select(p => p.Key).Order());
        var file = state["list"]![0]!.AsObject();
        Assert.Equal(["at", "id", "kind", "name", "picture", "size"], file.Select(p => p.Key).Order());
        Assert.Equal(("document", 70L, false), ((string)file["kind"]!, (long)file["size"]!, (bool)file["picture"]!));
        Assert.Equal((2, 1, 0, false, "fine", "ready"), ((int)state["count"]!, (int)state["photos"]!, (int)state["videos"]!, (bool)state["more"]!, (string)state["folder"]!, (string)state["way"]!));
        // Names only: where the folder lies is nobody's business, not even by accident.
        Assert.DoesNotContain("Eingang", state.ToJsonString(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task The_newest_are_named_and_all_are_counted()
    {
        for (var i = 0; i < RemoteFilesView.Listed + 6; i++) Put($"{i:00}.jpg", hoursAgo: 100 - i);
        foreach (var name in new[] { "Film.MP4", "Film.mov" }) Put(name, hoursAgo: 200);
        Put("Brief.pdf", hoursAgo: 201);
        _view.Want(true);
        var state = await Until(s => (int)s["count"]! == RemoteFilesView.Listed + 9);
        Assert.Equal(RemoteFilesView.Listed, Names(state).Length);
        Assert.Equal($"{RemoteFilesView.Listed + 5:00}.jpg", Names(state)[0]);
        Assert.Equal((RemoteFilesView.Listed + 6, 2, false), ((int)state["photos"]!, (int)state["videos"]!, (bool)state["more"]!));
    }

    [Fact]
    public async Task What_the_person_deleted_is_gone_with_the_next_look()
    {
        var path = Put("a.jpg");
        Put("b.jpg", hoursAgo: 1);
        _view.Want(true);
        await Until(s => (int)s["count"]! == 2);
        File.Delete(path);
        // The card asks again every few seconds while it is shown (its lease).
        _view.Want(true);
        Assert.Equal(["b.jpg"], Names(await Until(s => (int)s["count"]! == 1)));
    }

    [Fact]
    public async Task A_file_on_its_way_is_shown_with_its_progress_and_then_in_the_list()
    {
        _view.Want(true);
        await Until(_ => true);
        var ks = RemoteCrypto.Random(32);
        var session = new RemoteSession("s1", Phone, (_, _) => Task.CompletedTask, _ => Task.CompletedTask) { Sign = parts => RemoteCrypto.B64Url(RemoteCrypto.Hmac(ks, parts)) };
        const int size = RemoteUploadKey.PieceSize + 100;
        var content = UploadVectors.Content(0, size, 1);
        var begun = await _uploads.RunAsync(session, "files.begin", new JsonObject { ["name"] = "Urlaub.jpg", ["size"] = size, ["once"] = RemoteCrypto.B64Url(RemoteCrypto.Random(16)) }.ToJsonString());
        var upload = (string)begun["upload"]!;
        var state = await Until(s => s["running"]!.AsArray().Count == 1);
        Assert.Equal(["id", "kind", "name", "received", "size"], state["running"]![0]!.AsObject().Select(p => p.Key).Order());
        Assert.Equal(("Urlaub.jpg", "photo", (long)size, 0L), ((string)state["running"]![0]!["name"]!, (string)state["running"]![0]!["kind"]!, (long)state["running"]![0]!["size"]!, (long)state["running"]![0]!["received"]!));
        Assert.Empty(Names(state));
        using var key = RemoteUploadKey.From(session.Sign, upload)!;
        async Task Piece(int offset, int number)
        {
            var piece = content[offset..Math.Min(size, offset + RemoteUploadKey.PieceSize)];
            var head = RemotePieceHead.Of(offset, number, piece);
            var (_, reading) = await _uploads.AdmitAsync(upload, head, key.PieceMac(head), piece.Length);
            Assert.Equal(200, (await _uploads.StoreAsync(reading!, piece))!.Value.Status);
        }
        await Piece(0, 1);
        await Until(s => s["running"]!.AsArray() is [{ } one] && (long)one["received"]! == RemoteUploadKey.PieceSize);
        await Piece(RemoteUploadKey.PieceSize, 2);
        await _uploads.RunAsync(session, "files.end", new JsonObject { ["upload"] = upload, ["sha256"] = RemoteCrypto.B64Url(System.Security.Cryptography.SHA256.HashData(content)) }.ToJsonString());
        state = await Until(s => (int)s["count"]! == 1 && s["running"]!.AsArray().Count == 0 && Pictured(s));
        Assert.Equal(["Urlaub.jpg"], Names(state));
    }

    /// <summary>For a moment between "complete" and "in the list" a file was in neither: the card dropped it, laid itself out anew
    /// and did the same back again, with every one of three hundred photos.</summary>
    [Fact]
    public async Task A_file_is_always_on_its_way_or_in_the_list_never_neither_and_never_both()
    {
        _slow = 15;
        _view.Want(true);
        await Until(_ => true);
        var begun = new ConcurrentQueue<string>();
        var wrong = new ConcurrentQueue<string>();
        var ids = new ConcurrentDictionary<string, string>();
        var done = false;
        var looks = 0;
        var look = Task.Run(() =>
        {
            while (!Volatile.Read(ref done))
            {
                var there = begun.ToArray();
                var state = _view.Now()!;
                looks++;
                var seen = state["running"]!.AsArray().Concat(state["list"]!.AsArray()).ToLookup(f => (string)f!["name"]!, f => (string)f!["id"]!);
                foreach (var name in there)
                {
                    if (seen[name].Count() != 1) wrong.Enqueue($"{name}: {seen[name].Count()}");
                    // The same one for the interface: its picture appears in the place that is already there.
                    else if (ids.GetOrAdd(name, seen[name].First()) != seen[name].First()) wrong.Enqueue(name + ": another id");
                }
            }
        });
        var session = Session();
        for (var i = 0; i < 20; i++) { var name = $"{i:00}.jpg"; await SendAsync(session, name, () => begun.Enqueue(name)); }
        var last = await Until(s => (int)s["count"]! == 20 && s["running"]!.AsArray().Count == 0 && Pictured(s));
        Volatile.Write(ref done, true);
        await look;
        Assert.True(looks > 50, looks.ToString());
        Assert.Empty(wrong.Distinct());
        Assert.Equal(20, last["list"]!.AsArray().Count);
    }

    [Fact]
    public async Task What_arrived_while_no_card_showed_it_is_not_said_to_be_on_its_way_afterwards()
    {
        _view.Want(true);
        await Until(_ => true);
        _view.Want(false);
        await SendAsync(Session(), "a.jpg");
        await Quiet();
        lock (_told) _told.Clear();
        _view.Want(true);
        await Until(s => (int)s["count"]! == 1);
        lock (_told) Assert.All(_told, s => Assert.Empty(s["running"]!.AsArray()));
    }

    [Fact]
    public async Task Many_small_files_are_told_a_few_times_a_second()
    {
        _view.Want(true);
        await Until(_ => true);
        await Quiet();
        var (before, watch) = (Told, System.Diagnostics.Stopwatch.StartNew());
        var session = Session();
        for (var i = 0; i < 40; i++) await SendAsync(session, $"{i:00}.jpg");
        await Until(s => (int)s["count"]! == 40 && s["running"]!.AsArray().Count == 0 && Pictured(s));
        Assert.InRange(Told - before, 1, (int)(watch.ElapsedMilliseconds / 200) + 3);
    }

    /// <summary>A drive that was pulled out and put in again.</summary>
    [Fact]
    public async Task A_folder_that_was_away_shows_its_files_again()
    {
        Put("a.jpg");
        Put("b.pdf", hoursAgo: 1);
        Assert.Equal(RemoteFolderState.Fine, _folder.Choose(Target));
        _view.Want(true);
        await Until(s => (int)s["count"]! == 2);
        for (var i = 0; i < 2; i++)
        {
            await Quiet();
            Directory.Move(Target, Target + " weg");
            _view.Want(true);
            await Until(s => (int)s["count"]! == 0 && (string)s["folder"]! == "missing");
            // Looked at again and again meanwhile, as a card does; it says nothing new and does not run in circles.
            _view.Want(true);
            await Quiet();
            Directory.Move(Target + " weg", Target);
            _view.Want(true);
            Assert.Equal(["a.jpg", "b.pdf"], Names(await Until(s => (int)s["count"]! == 2 && (string)s["folder"]! == "fine" && Pictured(s))));
        }
    }

    /// <summary>No large card is half full of grey boxes.</summary>
    [Fact]
    public async Task Every_photo_the_state_names_has_a_small_picture()
    {
        for (var i = 0; i < RemoteFilesView.Listed + 8; i++) Put($"{i:00}.jpg", hoursAgo: 100 - i);
        _view.Want(true);
        var state = await Until(Pictured);
        Assert.Equal(RemoteFilesView.Listed, state["list"]!.AsArray().Count(f => (bool)f!["picture"]!));
    }

    [Fact]
    public async Task A_folder_that_takes_nothing_and_a_phone_that_may_not_send_are_said()
    {
        _way = PhoneState.Denied;
        _rules = new([_root], []);
        _view.Want(true);
        var state = await Until(_ => true);
        Assert.Equal(("refused", "denied"), ((string)state["folder"]!, (string)state["way"]!));
        Assert.False(Directory.Exists(Target));
        _rules = null;
        _view.Want(true);
        await Until(s => (string)s["folder"]! == "unknown");
        (_rules, _way) = (new([], []), PhoneState.Ready);
        _view.Want(true);
        await Until(s => (string)s["folder"]! == "fine" && (string)s["way"]! == "ready");
        // Each word is one the interface has a sentence for.
        Assert.Equal(["fine", "link", "missing", "network", "noMark", "programs", "refused", "unknown"], Enum.GetValues<RemoteFolderState>().Select(RemoteFilesView.Word).Order(StringComparer.Ordinal));
    }

    [Fact]
    public async Task Another_folder_shows_its_own_files()
    {
        Put("alt.jpg");
        _view.Want(true);
        await Until(s => (int)s["count"]! == 1);
        var own = Directory.CreateDirectory(Path.Combine(_root, "Fotos")).FullName;
        File.WriteAllBytes(Path.Combine(own, "neu.jpg"), [1]);
        RemoteUploadDisk.Mark(Path.Combine(own, "neu.jpg"));
        Assert.Equal(RemoteFolderState.Fine, _folder.Choose(own));
        _view.FolderChanged();
        Assert.Equal(["neu.jpg"], Names(await Until(s => Names(s) is ["neu.jpg"])));
    }

    [Theory]
    [InlineData("a.jpg", "photo")]
    [InlineData("a.HEIC", "photo")]
    [InlineData("a.gif", "photo")]
    [InlineData("a.mov", "video")]
    [InlineData("a.m4a", "audio")]
    [InlineData("a.pdf", "document")]
    [InlineData("a.zip", "archive")]
    [InlineData("a.exe", "file")]
    [InlineData("a", "file")]
    [InlineData("jpg", "file")]
    [InlineData("a.jpg.download", "file")]
    public void What_a_file_is_goes_by_its_name(string name, string kind) => Assert.Equal(kind, RemoteFilesView.KindOf(name));
}

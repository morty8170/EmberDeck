using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What becomes of a file a phone sends (RemoteUploads), without the network: rooms and times, names, rights that
/// go away in the middle, and nothing left behind. The endpoint and the order of its checks: RemoteServerUploadTests.</summary>
public sealed class RemoteUploadsTests : IDisposable
{
    private const long Gigabyte = 1L << 30;
    private const int Full = RemoteUploadKey.PieceSize;

    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-uploads-").FullName;
    private readonly Dictionary<string, RemoteDevice> _devices = [];
    private readonly List<string> _log = [], _saved = [];
    private readonly RemoteUploads _uploads;
    private List<string> _exactly = [];
    private bool _listReadable = true;
    private long _now = 1_000_000;
    private long? _free = 100 * Gigabyte;

    public RemoteUploadsTests() => _uploads = Make();

    public void Dispose()
    {
        _uploads.Dispose();
        TestFolder.Delete(_root);
    }

    private string Target => Path.Combine(_root, "Eingang");

    private RemoteUploads Make(Func<RemoteFolderRules?>? rules = null, Action<string>? mark = null, TimeSpan? patience = null, RemoteUploadFolder? folder = null, Action<FileStream>? flush = null) =>
        new(folder ?? new RemoteUploadFolder(Path.Combine(_root, RemoteUploadFolder.FileName), () => Target, rules ?? (() => new([], _exactly))), Find)
        {
            Mark = mark ?? RemoteUploadDisk.Mark, NamePatience = patience ?? TimeSpan.FromSeconds(20), Flush = flush ?? (file => file.Flush(true)),
            Right = _ => true, Free = _ => _free, Clock = () => _now, Write = (area, line) => { lock (_log) _log.Add(area + "|" + line); }, Saved = (path, _) => { lock (_saved) _saved.Add(path); },
        };

    private RemoteDevice? Find(string id) => !_listReadable ? throw new InvalidOperationException("not readable") : _devices.GetValueOrDefault(id);

    private RemoteDevice Device(string name = "A", RemoteTier tier = RemoteTier.Control)
    {
        var id = "dev-" + new string(name[0], 20);
        return _devices[id] = new(id, "Test", "phone", tier, RemoteScopes.None, false, null, null, [.. Enumerable.Repeat((byte)7, 32)], DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);
    }

    /// <summary>A phone in one session: signs like the real one and counts its requests.</summary>
    private sealed class Phone(RemoteUploads uploads, RemoteDevice device, bool fromHome = false, Task? closing = null)
    {
        private readonly byte[] _ks = RemoteCrypto.Random(32);
        private static int _number;
        private RemoteSession? _session;
        public RemoteSession Session => _session ??= new RemoteSession("s" + Interlocked.Increment(ref _number), device, (_, _) => Task.CompletedTask, _ => closing ?? Task.CompletedTask)
        {
            Sign = parts => _ks.Length == 0 ? null : RemoteCrypto.B64Url(RemoteCrypto.Hmac(_ks, parts)), FromHome = fromHome,
        };

        public async Task<JsonObject> Run(string method, object args) => await uploads.RunAsync(Session, method, args as string ?? JsonSerializer.Serialize(args));
        public async Task<string> Begin(string name, long size, string? once = null, string? type = null) =>
            (string)(await Run("files.begin", new { name, size, type, once = once ?? Once() }))["upload"]!;
        public Task<JsonObject> Status(string upload) => Run("files.status", new { upload });
        public Task<JsonObject> End(string upload, byte[] content) => Run("files.end", new { upload, sha256 = Sha(content) });

        public (RemotePieceHead Head, string Mac) Sign(string upload, long offset, int number, byte[] piece)
        {
            using var key = RemoteUploadKey.From(Session.Sign, upload)!;
            var head = RemotePieceHead.Of(offset, number, piece);
            return (head, key.PieceMac(head));
        }

        public async Task<RemotePieceAnswer?> Piece(string upload, long offset, int number, byte[] piece)
        {
            var (head, mac) = Sign(upload, offset, number, piece);
            var (answer, reading) = await uploads.AdmitAsync(upload, head, mac, piece.Length);
            return reading == null ? answer : await uploads.StoreAsync(reading, piece);
        }

        /// <summary>Sends the rest of a file from <paramref name="offset"/>; the number after the last one.</summary>
        public async Task<int> Pieces(string upload, byte[] content, int offset = 0, int number = 1)
        {
            for (; offset < content.Length; offset += Full)
            {
                var piece = content[offset..Math.Min(offset + Full, content.Length)];
                Assert.Equal(new RemotePieceAnswer(200, null, offset + piece.Length), await Piece(upload, offset, number++, piece));
            }
            return number;
        }

        public async Task<JsonObject> Send(string name, byte[] content, string? type = null)
        {
            var upload = await Begin(name, content.Length, type: type);
            await Pieces(upload, content);
            return await End(upload, content);
        }

        public bool Proves(string upload, byte[] content, JsonObject saved)
        {
            using var key = RemoteUploadKey.From(Session.Sign, upload)!;
            return key.SavedProof(Sha(content), (string)saved["name"]!) == (string)saved["proof"]!;
        }
    }

    private Phone On(RemoteDevice device, bool fromHome = false) => new(_uploads, device, fromHome);
    private static string Once() => RemoteCrypto.B64Url(RemoteCrypto.Random(16));
    private static string Sha(byte[] content) => RemoteCrypto.B64Url(SHA256.HashData(content));
    private static byte[] Content(int length, int seed = 1) => UploadVectors.Content(0, length, seed);
    private static string? Word(JsonObject answer) => (string?)answer["error"];
    private string[] Files() => Directory.Exists(Target) ? [.. Directory.EnumerateFiles(Target).Select(f => Path.GetFileName(f)!).Order(StringComparer.Ordinal)] : [];
    private string[] Unfinished() => [.. Files().Where(f => f.StartsWith(RemoteUploadName.UnfinishedPrefix, StringComparison.Ordinal))];

    /* ---------------- the right ---------------- */

    /// <summary>"Dateien an den PC senden" as it is kept with the device: no other right stands in for it.</summary>
    [Fact]
    public void Only_the_right_for_files_lets_a_device_send()
    {
        using var uploads = new RemoteUploads(new RemoteUploadFolder(Path.Combine(_root, "x.json"), () => Target, () => new([], [])), Find);
        var everythingElse = Device(tier: RemoteTier.Launch) with { Scopes = RemoteScopes.All, HaScripts = true, PcActions = true, PcControl = true, DiscordControl = true, AgentApprovals = true, PhoneNotices = true };
        Assert.False(uploads.Allows(everythingElse));
        Assert.True(uploads.Allows(everythingElse with { Files = true }));
        Assert.True(uploads.Allows(Device() with { Files = true }));
        Assert.False(uploads.Allows(Device(tier: RemoteTier.View) with { Files = true }));
    }

    [Theory]
    [InlineData(RemoteTier.View, false)]
    [InlineData(RemoteTier.Control, true)]
    [InlineData(RemoteTier.Launch, true)]
    [InlineData((RemoteTier)7, false)]
    public void The_right_counts_from_bedienen_on(RemoteTier tier, bool allowed) => Assert.Equal(allowed, _uploads.Allows(Device(tier: tier)));

    /* ---------------- a file ---------------- */

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(Full)]
    [InlineData(Full + 1)]
    [InlineData(600_000)]
    public async Task A_file_arrives_whole_marked_and_with_a_proof(int size)
    {
        var phone = On(Device());
        var content = Content(size);
        var upload = await phone.Begin("Grüße am See 📷.jpg", size);
        Assert.Equal([RemoteUploadName.UnfinishedPrefix + upload + ".part"], Files());
        await phone.Pieces(upload, content);
        var saved = await phone.End(upload, content);
        Assert.Null(Word(saved));
        Assert.Equal(("Grüße am See 📷.jpg", "Eingang"), ((string)saved["name"]!, (string)saved["folder"]!));
        Assert.True(phone.Proves(upload, content, saved));
        Assert.Equal(["Grüße am See 📷.jpg"], Files());
        var file = Path.Combine(Target, "Grüße am See 📷.jpg");
        Assert.Equal(content, await File.ReadAllBytesAsync(file));
        Assert.True(RemoteUploadDisk.Marked(file));
        Assert.Equal([file], _saved, StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task The_first_answer_names_the_upload_the_piece_and_where_to_begin()
    {
        var answer = await On(Device()).Run("files.begin", new { name = "a", size = 5, once = Once() });
        Assert.Equal(["upload", "piece", "next"], answer.Select(p => p.Key));
        Assert.True(RemoteCrypto.TryFromB64Url((string)answer["upload"]!, 16, out _));
        Assert.Equal((262144, 0L), ((int)answer["piece"]!, (long)answer["next"]!));
    }

    [Fact]
    public async Task Nothing_is_ever_overwritten()
    {
        Directory.CreateDirectory(Path.Combine(Target, "b.jpg"));
        await File.WriteAllTextAsync(Path.Combine(Target, "A.JPG"), "mine");
        var phone = On(Device());
        Assert.Equal("a (2).jpg", (string)(await phone.Send("a.jpg", Content(10)))["name"]!);
        Assert.Equal("a (3).jpg", (string)(await phone.Send("a.jpg", Content(11)))["name"]!);
        // A folder of that name, too.
        Assert.Equal("b (2).jpg", (string)(await phone.Send("b.jpg", Content(12)))["name"]!);
        Assert.Equal("mine", await File.ReadAllTextAsync(Path.Combine(Target, "A.JPG")));
        Assert.Equal(Content(11), await File.ReadAllBytesAsync(Path.Combine(Target, "a (3).jpg")));
    }

    [Fact]
    public async Task The_same_name_at_the_same_moment_gives_two_files()
    {
        Phone one = On(Device()), two = On(Device("B"));
        byte[] first = Content(1000, 1), second = Content(1000, 2);
        string a = await one.Begin("a.jpg", 1000), b = await two.Begin("a.jpg", 1000);
        await one.Pieces(a, first);
        await two.Pieces(b, second);
        var saved = await Task.WhenAll(Task.Run(() => one.End(a, first)), Task.Run(() => two.End(b, second)));
        Assert.Equal(["a (2).jpg", "a.jpg"], saved.Select(s => (string)s["name"]!).Order(StringComparer.Ordinal));
        foreach (var (answer, content) in saved.Zip(new[] { first, second })) Assert.Equal(content, await File.ReadAllBytesAsync(Path.Combine(Target, (string)answer["name"]!)));
    }

    [Fact]
    public async Task A_name_that_cannot_be_read_or_a_strange_type_does_not_stop_a_file()
    {
        var phone = On(Device());
        foreach (var name in new[] { "\"\\ud83d\"", "7", "null", "\"\"" })
        {
            var begun = await phone.Run("files.begin", "{\"name\":" + name + ",\"size\":0,\"type\":[1],\"once\":\"" + Once() + "\"}");
            Assert.StartsWith("Datei", (string)(await phone.End((string)begun["upload"]!, []))["name"]!);
        }
    }

    [Theory]
    [InlineData("files.begin", "")]
    [InlineData("files.begin", "[]")]
    [InlineData("files.begin", "{\"name\":\"a\",\"once\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":-1,\"once\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":1.5,\"once\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":\"1\",\"once\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":1}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":1,\"once\":\"AAAA\"}")]
    [InlineData("files.begin", "{\"name\":\"a\",\"size\":1,\"size\":2,\"once\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.status", "{}")]
    [InlineData("files.status", "{\"upload\":\"..\"}")]
    [InlineData("files.status", "{\"upload\":\"\\ud83d\"}")]
    [InlineData("files.cancel", "{\"upload\":7}")]
    [InlineData("files.end", "{\"upload\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")]
    [InlineData("files.end", "{\"upload\":\"AAAAAAAAAAAAAAAAAAAAAA\",\"sha256\":\"AAAA\"}")]
    [InlineData("files.list", "{}")]
    public async Task Arguments_of_another_shape_are_refused_and_leave_nothing(string method, string a)
    {
        await Assert.ThrowsAsync<InvalidDataException>(() => On(Device()).Run(method, a));
        Assert.Empty(Files());
    }

    [Fact]
    public async Task More_than_four_gigabytes_is_too_large_and_exactly_four_is_not()
    {
        var phone = On(Device());
        Assert.Equal("size", Word(await phone.Run("files.begin", new { name = "a", size = 4 * Gigabyte + 1, once = Once() })));
        Assert.Empty(Files());
        Assert.NotNull(await phone.Begin("a", 4 * Gigabyte));
    }

    /* ---------------- once, status, end ---------------- */

    [Fact]
    public async Task A_beginning_whose_answer_was_lost_is_the_same_upload_again()
    {
        var device = Device();
        var phone = On(device);
        var once = Once();
        var content = Content(Full + 5);
        var upload = await phone.Begin("a", content.Length, once);
        await phone.Piece(upload, 0, 1, content[..Full]);
        // Over the next session: the same upload, bound to it, with what is there.
        var next = On(device);
        var again = await next.Run("files.begin", new { name = "a", size = content.Length, once });
        Assert.Equal((upload, (long)Full), ((string)again["upload"]!, (long)again["next"]!));
        await next.Pieces(upload, content, Full, 2);
        await Assert.ThrowsAsync<InvalidDataException>(() => next.Run("files.begin", new { name = "a", size = 5, once }));
        Assert.Single(Unfinished());
        // The same word from another device is another upload.
        Assert.NotEqual(upload, await On(Device("B")).Begin("a", content.Length, once));
        // Also a finished one is still known.
        await next.End(upload, content);
        Assert.Equal((long)content.Length, (long)(await next.Run("files.begin", new { name = "a", size = content.Length, once }))["next"]!);
    }

    [Fact]
    public async Task The_same_beginning_twice_at_once_makes_one_upload()
    {
        var device = Device();
        var once = Once();
        var ids = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(() => On(device).Begin("a", 9, once))));
        Assert.Single(ids.Distinct());
        Assert.Single(Unfinished());
    }

    [Fact]
    public async Task An_upload_belongs_to_the_device_that_began_it()
    {
        var owner = On(Device());
        var stranger = On(Device("B"));
        var upload = await owner.Begin("a", 5);
        Assert.Equal("unknown", Word(await stranger.Status(upload)));
        Assert.Equal("unknown", Word(await stranger.End(upload, Content(5))));
        Assert.Empty(await stranger.Run("files.cancel", new { upload }));
        Assert.Equal(0L, (long)(await owner.Status(upload))["next"]!);
        Assert.Equal("unknown", Word(await owner.Status(Once())));
    }

    [Fact]
    public async Task Status_binds_the_upload_to_the_session_that_asks()
    {
        var device = Device();
        Phone before = On(device), after = On(device);
        var content = Content(2 * Full);
        var upload = await before.Begin("a", content.Length);
        Assert.Equal(200, (await before.Piece(upload, 0, 1, content[..Full]))!.Value.Status);
        Assert.Equal(new RemotePieceAnswer(403, "mac"), await after.Piece(upload, Full, 2, content[Full..]));
        Assert.Equal((long)Full, (long)(await after.Status(upload))["next"]!);
        Assert.Equal(new RemotePieceAnswer(403, "mac"), await before.Piece(upload, Full, 3, content[Full..]));
        Assert.Equal(new RemotePieceAnswer(200, null, 2 * Full), await after.Piece(upload, Full, 4, content[Full..]));
    }

    [Fact]
    public async Task On_the_road_nothing_begins_binds_or_ends_but_it_can_be_cancelled()
    {
        var device = Device();
        Phone home = On(device), road = On(device, fromHome: true);
        var upload = await home.Begin("a", 5);
        await home.Pieces(upload, Content(5));
        Assert.Equal("road", Word(await road.Run("files.begin", new { name = "b", size = 1, once = Once() })));
        Assert.Equal("road", Word(await road.Status(upload)));
        Assert.Equal("road", Word(await road.End(upload, Content(5))));
        Assert.Single(Files());
        // Still bound to the session at home: its next piece is judged by the place, not refused for its key.
        Assert.Equal(new RemotePieceAnswer(409, "offset", 5), await home.Piece(upload, 0, 9, Content(5)));
        Assert.Empty(await road.Run("files.cancel", new { upload }));
        Assert.Empty(Files());
    }

    [Fact]
    public async Task The_end_may_be_asked_again_and_makes_no_second_file()
    {
        var device = Device();
        var phone = On(device);
        var content = Content(700);
        var upload = await phone.Begin("a.jpg", 700);
        await phone.Pieces(upload, content);
        await phone.End(upload, content);
        var next = On(device);
        var again = await next.End(upload, content);
        Assert.Equal(("a.jpg", "Eingang"), ((string)again["name"]!, (string)again["folder"]!));
        Assert.True(next.Proves(upload, content, again));
        Assert.Equal("sum", Word(await next.End(upload, Content(700, 2))));
        // Cancelling a finished one leaves the file.
        Assert.Empty(await next.Run("files.cancel", new { upload }));
        Assert.Equal(["a.jpg"], Files());
        Assert.Single(_saved);
    }

    [Fact]
    public async Task An_end_that_comes_too_early_says_where_to_go_on()
    {
        var phone = On(Device());
        var content = Content(Full + 1);
        var upload = await phone.Begin("a", content.Length);
        await phone.Piece(upload, 0, 1, content[..Full]);
        var early = await phone.End(upload, content);
        Assert.Equal(("incomplete", (long)Full), (Word(early), (long)early["next"]!));
        await phone.Pieces(upload, content, Full, 2);
        Assert.Null(Word(await phone.End(upload, content)));
    }

    [Fact]
    public async Task A_file_with_another_checksum_is_thrown_away()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", 9);
        await phone.Pieces(upload, Content(9));
        Assert.Equal("sum", Word(await phone.End(upload, Content(9, 2))));
        Assert.Empty(Files());
        Assert.Equal("unknown", Word(await phone.Status(upload)));
    }

    [Fact]
    public async Task Cancelling_deletes_what_was_there()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", 2 * Full);
        await phone.Piece(upload, 0, 1, Content(Full));
        Assert.Empty(await phone.Run("files.cancel", new { upload }));
        Assert.Empty(Files());
        Assert.Equal(new RemotePieceAnswer(404, "unknown"), await phone.Piece(upload, Full, 2, Content(Full)));
        Assert.Empty(await phone.Run("files.cancel", new { upload = Once() }));
    }

    /* ---------------- folder ---------------- */

    [Fact]
    public async Task A_shortcut_into_the_folder_made_meanwhile_stops_the_file()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a.dll", 9);
        await phone.Pieces(upload, Content(9));
        _exactly = [Target];
        Assert.Equal("folder", Word(await phone.Run("files.begin", new { name = "b", size = 1, once = Once() })));
        Assert.Equal("folder", Word(await phone.End(upload, Content(9))));
        Assert.Empty(Files());
        Assert.Equal("unknown", Word(await phone.Status(upload)));
    }

    /// <summary>The device hears the name the file really has, and the proof covers that one.</summary>
    [Theory]
    [InlineData("AGENTS.md", "AGENTS.md.download")]
    [InlineData(".mcp.json", ".mcp.json.download")]
    [InlineData("notes.md", "notes.md")]
    public async Task The_answer_names_the_file_as_it_lies_there(string sent, string kept)
    {
        var phone = On(Device());
        var content = Content(9);
        foreach (var name in new[] { kept, kept.EndsWith(".download", StringComparison.Ordinal) ? sent + " (2).download" : "notes (2).md" })
        {
            var upload = await phone.Begin(sent, 9);
            await phone.Pieces(upload, content);
            var saved = await phone.End(upload, content);
            Assert.Equal(name, (string?)saved["name"]);
            Assert.True(phone.Proves(upload, content, saved));
            Assert.Contains(name, Files());
        }
        Assert.Equal(2, Files().Length);
    }

    /// <summary>The other way round: files arrive already, and then the person makes a shortcut that sends an AI agent into that
    /// very folder. The profile on the drive decides, the agent need never have run.</summary>
    [Theory]
    [InlineData("claude")]
    [InlineData("codex")]
    public async Task An_ai_step_made_on_the_folder_that_receives_stops_it(string kind)
    {
        var data = Directory.CreateDirectory(Path.Combine(_root, "data")).FullName;
        var sources = new RemoteFolderSources(data, data, () => new EmberDeck.Agents.SearchPlaces("", "", "", ""));
        using var uploads = Make(() => sources.Read() is { } rules ? rules with { Below = [] } : null);
        var phone = new Phone(uploads, Device());
        var content = Content(9);
        Assert.Null(Word(await phone.Send("photo.jpg", content)));
        var upload = await phone.Begin("AGENTS.md", 9);
        await phone.Pieces(upload, content);
        File.WriteAllText(Path.Combine(data, "profile.json"), new JsonObject { ["version"] = 1, ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = kind, ["target"] = Target, ["arguments"] = "Sort the files from my phone" }) }.ToJsonString());
        Assert.Equal("folder", Word(await phone.End(upload, content)));
        foreach (var name in new[] { "AGENTS.md", "CLAUDE.md", ".mcp.json" }) Assert.Equal("folder", Word(await phone.Run("files.begin", new { name, size = 9, once = Once() })));
        Assert.Equal(["photo.jpg"], Files());
    }

    [Fact]
    public async Task A_host_error_is_a_word_and_never_reads_like_a_missing_right()
    {
        using var broken = Make(() => throw new NotSupportedException());
        Assert.Equal("folder", Word(await new Phone(broken, Device()).Run("files.begin", new { name = "a", size = 1, once = Once() })));
        _free = null;
        Assert.Equal("folder", Word(await On(Device()).Run("files.begin", new { name = "a", size = 1, once = Once() })));
        Assert.Empty(Unfinished());
    }

    /* ---------------- room and time ---------------- */

    [Fact]
    public async Task One_gigabyte_stays_free_after_everything_that_is_still_to_come()
    {
        _free = 10 * Gigabyte;
        Phone one = On(Device()), two = On(Device("B"));
        await one.Begin("a", 4 * Gigabyte);
        await two.Begin("b", 4 * Gigabyte);
        // 10 - 4 - 4 = 2: one more gigabyte fits, one byte more does not.
        Assert.Equal("space", Word(await one.Run("files.begin", new { name = "c", size = Gigabyte + 1, once = Once() })));
        Assert.NotNull(await one.Begin("c", Gigabyte));
    }

    /// <summary>Another folder on another drive may be chosen while files are on their way.</summary>
    [Fact]
    public async Task Room_is_counted_per_drive()
    {
        string first = Directory.CreateDirectory(Path.Combine(_root, "Eins")).FullName, second = Directory.CreateDirectory(Path.Combine(_root, "Zwei")).FullName;
        var otherDrive = true;
        var folder = new RemoteUploadFolder(Path.Combine(_root, "wahl.json"), () => Target, () => new([], []))
        {
            Look = path => RemoteUploadDisk.Look(path) is { } facts ? facts with { Volume = otherDrive && facts.Path.EndsWith("Zwei", StringComparison.OrdinalIgnoreCase) ? "2" : "1" } : null,
        };
        using var uploads = Make(folder: folder);
        _free = 6 * Gigabyte;
        Phone one = new(uploads, Device()), two = new(uploads, Device("B"));
        Assert.Equal(RemoteFolderState.Fine, folder.Choose(first));
        await one.Begin("a", 4 * Gigabyte);
        Assert.Equal(RemoteFolderState.Fine, folder.Choose(second));
        otherDrive = false;
        Assert.Equal("space", Word(await two.Run("files.begin", new { name = "b", size = 4 * Gigabyte, once = Once() })));
        otherDrive = true;
        Assert.NotNull(await two.Begin("b", 4 * Gigabyte));
    }

    [Fact]
    public async Task Only_so_many_finished_ones_are_remembered_for_a_device()
    {
        Phone phone = On(Device()), other = On(Device("B"));
        var foreign = await other.Begin("b", 0);
        await other.End(foreign, []);
        var ids = new List<string>();
        for (var i = 0; i <= RemoteUploads.FinishedPerDevice; i++)
        {
            _now++;
            ids.Add(await phone.Begin("a" + i, 0));
            Assert.Null(Word(await phone.End(ids[i], [])));
        }
        Assert.Equal("unknown", Word(await phone.Status(ids[0])));
        Assert.Null(Word(await phone.Status(ids[1])));
        Assert.Null(Word(await other.Status(foreign)));
        // Forgotten is not deleted.
        Assert.Contains("a0", Files());
    }

    [Fact]
    public async Task What_has_arrived_already_is_not_counted_twice()
    {
        _free = Gigabyte + 3 * Full;
        var phone = On(Device());
        var upload = await phone.Begin("a", 2 * Full);
        await phone.Piece(upload, 0, 1, Content(Full));
        _free -= Full;
        // Free: 1 GB + 2 pieces, one piece still to come.
        Assert.NotNull(await phone.Begin("b", Full));
        Assert.Equal("space", Word(await phone.Run("files.begin", new { name = "c", size = 1, once = Once() })));
    }

    [Fact]
    public async Task A_silent_upload_gives_its_room_to_a_new_one_of_the_same_device()
    {
        _free = Gigabyte + 4 * Full;
        Phone mine = On(Device()), other = On(Device("B"));
        var silent = await mine.Begin("a", 2 * Full);
        await mine.Piece(silent, 0, 1, Content(Full));
        _free -= Full;
        var foreign = await other.Begin("b", 2 * Full);
        _now += 59_000;
        Assert.Equal("space", Word(await mine.Run("files.begin", new { name = "c", size = 2 * Full, once = Once() })));
        Assert.Equal(2, Unfinished().Length);
        _now += 1_000;
        // Even without it this one would not fit: nothing is dropped for nothing.
        Assert.Equal("space", Word(await mine.Run("files.begin", new { name = "c", size = 3 * Full, once = Once() })));
        Assert.Equal((long)Full, (long)(await mine.Status(silent))["next"]!);
        _now += 60_000;
        // Its stored piece and its missing one: both count.
        Assert.NotNull(await mine.Begin("c", 2 * Full));
        Assert.Equal("unknown", Word(await mine.Status(silent)));
        Assert.Equal(0L, (long)(await other.Status(foreign))["next"]!);
    }

    [Fact]
    public async Task Four_open_uploads_for_a_device_and_the_longest_silent_one_gives_way()
    {
        var phone = On(Device());
        var ids = new List<string>();
        for (var i = 0; i < 4; i++) { ids.Add(await phone.Begin("a", 9)); _now += 1_000; }
        Assert.Equal("busy", Word(await phone.Run("files.begin", new { name = "a", size = 9, once = Once() })));
        // The first one speaks again, so the second is the longest silent.
        _now += 55_000;
        await phone.Status(ids[0]);
        _now += 1_000;
        Assert.Equal("busy", Word(await phone.Run("files.begin", new { name = "a", size = 9, once = Once() })));
        _now += 1_000;
        await phone.Begin("a", 9);
        Assert.Equal("unknown", Word(await phone.Status(ids[1])));
        foreach (var id in new[] { ids[0], ids[2], ids[3] }) Assert.Null(Word(await phone.Status(id)));
        Assert.Equal(4, Unfinished().Length);
        // Finished ones do not count.
        await phone.Pieces(ids[0], Content(9));
        await phone.End(ids[0], Content(9));
        Assert.NotNull(await phone.Begin("a", 9));
    }

    [Fact]
    public async Task Sixteen_open_uploads_in_all()
    {
        foreach (var name in "ABCD")
            for (var i = 0; i < 4; i++) await On(Device(name.ToString())).Begin("a", 9);
        var fifth = On(Device("E"));
        Assert.Equal("busy", Word(await fifth.Run("files.begin", new { name = "a", size = 9, once = Once() })));
        // Another device's silence makes no room, except after an hour.
        _now += 59 * 60_000;
        Assert.Equal("busy", Word(await fifth.Run("files.begin", new { name = "a", size = 9, once = Once() })));
        _now += 60_000;
        Assert.NotNull(await fifth.Begin("a", 9));
        Assert.Single(Unfinished());
    }

    [Fact]
    public async Task After_an_hour_of_silence_an_upload_is_gone_and_a_finished_one_forgotten()
    {
        var phone = On(Device());
        var open = await phone.Begin("a", 2 * Full);
        var done = await phone.Begin("b", 0);
        await phone.End(done, []);
        _now += 59 * 60_000;
        await phone.Piece(open, 0, 1, Content(Full));
        await phone.End(done, []);
        _now += 59 * 60_000;
        await _uploads.SweepAsync();
        Assert.Equal(["b"], Files().Except(Unfinished()));
        Assert.Single(Unfinished());
        _now += 60_000;
        await _uploads.SweepAsync();
        Assert.Equal(["b"], Files());
        Assert.Equal("unknown", Word(await phone.Status(open)));
        Assert.Equal("unknown", Word(await phone.End(done, [])));
    }

    [Fact]
    public async Task A_drive_that_fills_up_ends_the_upload()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", 3 * Full);
        await phone.Piece(upload, 0, 1, Content(Full));
        _free = Gigabyte + Full;
        Assert.Equal(200, (await phone.Piece(upload, Full, 2, Content(Full)))!.Value.Status);
        _free = Gigabyte + Full - 1;
        Assert.Equal(new RemotePieceAnswer(507, "space"), await phone.Piece(upload, 2 * Full, 3, Content(Full)));
        Assert.Empty(Files());
        Assert.Equal("unknown", Word(await phone.Status(upload)));
    }

    /* ---------------- pieces ---------------- */

    [Fact]
    public async Task A_piece_must_be_the_next_one_of_the_right_length_with_a_higher_number()
    {
        var phone = On(Device());
        var content = Content(2 * Full + 7);
        var upload = await phone.Begin("a", content.Length);
        Assert.Equal(new RemotePieceAnswer(409, "offset", 0), await phone.Piece(upload, Full, 1, content[Full..(2 * Full)]));
        Assert.Equal(new RemotePieceAnswer(409, "offset", 0), await phone.Piece(upload, 0, 1, content[..Full]));
        Assert.Equal(new RemotePieceAnswer(400, "length"), await phone.Piece(upload, 0, 2, content[..7]));
        Assert.Equal(new RemotePieceAnswer(200, null, Full), await phone.Piece(upload, 0, 3, content[..Full]));
        Assert.Equal(new RemotePieceAnswer(409, "offset", Full), await phone.Piece(upload, 0, 4, content[..Full]));
        Assert.Equal(200, (await phone.Piece(upload, Full, 100, content[Full..(2 * Full)]))!.Value.Status);
        Assert.Equal(new RemotePieceAnswer(409, "offset", 2 * Full), await phone.Piece(upload, 2 * Full, 99, content[(2 * Full)..]));
        Assert.Equal(new RemotePieceAnswer(400, "length"), await phone.Piece(upload, 2 * Full, 101, content[..Full]));
        Assert.Equal(200, (await phone.Piece(upload, 2 * Full, 102, content[(2 * Full)..]))!.Value.Status);
        Assert.Null(Word(await phone.End(upload, content)));
    }

    [Fact]
    public async Task Another_body_than_the_signed_one_changes_nothing()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", Full);
        var (head, mac) = phone.Sign(upload, 0, 1, Content(Full));
        var (_, reading) = await _uploads.AdmitAsync(upload, head, mac, Full);
        Assert.Equal(new RemotePieceAnswer(403, "mac"), await _uploads.StoreAsync(reading!, Content(Full, 2)));
        await phone.Pieces(upload, Content(Full), number: 2);
        Assert.Null(Word(await phone.End(upload, Content(Full))));
    }

    /// <summary>The newest genuine request wins: whoever copied an older one, or a link that hangs, holds up nothing.</summary>
    [Fact]
    public async Task A_newer_request_cuts_the_one_whose_body_is_still_coming()
    {
        var phone = On(Device());
        var content = Content(Full);
        var upload = await phone.Begin("a", Full);
        var (head, mac) = phone.Sign(upload, 0, 1, content);
        var (_, older) = await _uploads.AdmitAsync(upload, head, mac, Full);
        Assert.False(older!.Cut.IsCancellationRequested);
        (head, mac) = phone.Sign(upload, 0, 2, content);
        var (_, newer) = await _uploads.AdmitAsync(upload, head, mac, Full);
        Assert.True(older.Cut.IsCancellationRequested);
        // Complete all the same: it still loses, without an answer.
        Assert.Null(await _uploads.StoreAsync(older, content));
        Assert.False(newer!.Cut.IsCancellationRequested);
        Assert.Equal(new RemotePieceAnswer(200, null, Full), await _uploads.StoreAsync(newer, content));
        // A request that ended is not cut by the next one, and one that brought nothing gives its place back.
        Assert.False(newer.Cut.IsCancellationRequested);
        Assert.Null(Word(await phone.End(upload, content)));
    }

    [Fact]
    public async Task A_body_that_never_came_leaves_the_upload_as_it_was()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", 9);
        var (head, mac) = phone.Sign(upload, 0, 1, Content(9));
        var (_, reading) = await _uploads.AdmitAsync(upload, head, mac, 9);
        Assert.Null(await _uploads.StoreAsync(reading!, default));
        await phone.Pieces(upload, Content(9), number: 2);
        Assert.False(reading!.Cut.IsCancellationRequested);
        Assert.Null(Word(await phone.End(upload, Content(9))));
    }

    [Fact]
    public async Task Cancelled_or_bound_anew_while_the_body_came()
    {
        var device = Device();
        var phone = On(device);
        var content = Content(9);
        var upload = await phone.Begin("a", 9);
        var (head, mac) = phone.Sign(upload, 0, 1, content);
        var (_, reading) = await _uploads.AdmitAsync(upload, head, mac, 9);
        await On(device).Status(upload);
        Assert.Equal(new RemotePieceAnswer(401, "session"), await _uploads.StoreAsync(reading!, content));
        await phone.Status(upload);
        (head, mac) = phone.Sign(upload, 0, 2, content);
        (_, reading) = await _uploads.AdmitAsync(upload, head, mac, 9);
        await phone.Run("files.cancel", new { upload });
        Assert.True(reading!.Cut.IsCancellationRequested);
        Assert.Equal(new RemotePieceAnswer(404, "unknown"), await _uploads.StoreAsync(reading, content));
        Assert.Empty(Files());
    }

    [Fact]
    public async Task When_the_session_ends_the_key_is_gone_and_the_upload_stays()
    {
        var device = Device();
        var phone = On(device);
        var content = Content(Full + 9);
        var upload = await phone.Begin("a", content.Length);
        await phone.Piece(upload, 0, 1, content[..Full]);
        var (head, mac) = phone.Sign(upload, Full, 2, content[Full..]);
        var (_, reading) = await _uploads.AdmitAsync(upload, head, mac, 9);
        phone.Session.Close(RemoteSession.Normal);
        Assert.Equal(new RemotePieceAnswer(401, "session"), await _uploads.StoreAsync(reading!, content[Full..]));
        Assert.Equal(new RemotePieceAnswer(401, "session"), await phone.Piece(upload, Full, 3, content[Full..]));
        await phone.Session.Closed;
        Assert.Equal(new RemotePieceAnswer(401, "session"), await phone.Piece(upload, Full, 4, content[Full..]));
        // With the key wiped a wrong MAC is not told from a right one.
        Assert.Equal(401, (await _uploads.AdmitAsync(upload, head, new string('A', 43), 9)).Answer.Status);
        var next = On(device);
        Assert.Equal((long)Full, (long)(await next.Status(upload))["next"]!);
        await next.Pieces(upload, content, Full, 5);
        Assert.Null(Word(await next.End(upload, content)));
    }

    /// <summary>A session that is closing still has its key for a moment; its pieces are not read any more.</summary>
    [Fact]
    public async Task While_a_session_closes_no_body_is_read()
    {
        var phone = new Phone(_uploads, Device(), closing: new TaskCompletionSource().Task);
        var upload = await phone.Begin("a", 9);
        var (head, mac) = phone.Sign(upload, 0, 1, Content(9));
        phone.Session.Close(RemoteSession.Normal);
        Assert.False(phone.Session.Closed.IsCompleted);
        var (answer, reading) = await _uploads.AdmitAsync(upload, head, mac, 9);
        Assert.Equal((new RemotePieceAnswer(401, "session"), null), (answer, reading));
    }

    /* ---------------- rights that go away ---------------- */

    /// <summary>The window does this; without it a device that is removed would keep its open files until the next look a
    /// minute later, and leftovers would stay for good.</summary>
    [Fact]
    public void The_window_hands_over_changed_devices_and_cleans_at_the_start()
    {
        var files = Repository.Read("src/EmberDeck/MainWindow.RemoteFiles.cs").Replace("\r\n", "\n");
        var start = files[files.IndexOf("private void StartRemoteFiles()", StringComparison.Ordinal)..];
        Assert.Contains("_remoteDevices.RightsChanged += () => _remoteUploads.CheckRightsAsync()", start, StringComparison.Ordinal);
        Assert.Contains("Task.Run(_remoteUploads.CleanLeftovers)", start, StringComparison.Ordinal);
        // What arrived reaches the card's list, and the chosen adb folder the rules.
        Assert.Contains("Saved = (path, id) => _remoteReceived.AddAsync(path, id).Forget(", files, StringComparison.Ordinal);
        Assert.Contains("more: () => [_remote.Config.Adb?.Folder ?? \"\"]", files, StringComparison.Ordinal);
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        Assert.Matches(@"private void StartRemote\(\)\s*\{\s*StartRemoteFiles\(\);", remote);
        Assert.Contains("Uploads = _remoteUploads,", remote, StringComparison.Ordinal);
        Assert.Contains("Task.Run(_remoteUploads.Dispose)", remote, StringComparison.Ordinal);
        // The agents' projects are refused with the folders above them, not only themselves.
        Assert.Matches(@"projects: \(\) =>\s*\[\.\. RemoteFolderSources\.Projects\(_codex\.Snapshot\(\)\), \.\. RemoteFolderSources\.Projects\(_claude\.Snapshot\(\)\)\]", files);
    }

    [Fact]
    public async Task A_removed_device_loses_its_uploads_at_once_and_only_its_own()
    {
        var device = Device();
        var upload = await On(device).Begin("a", 9);
        var kept = await On(Device("B")).Begin("b", 9);
        _devices.Remove(device.Id);
        await _uploads.CheckRightsAsync();
        Assert.Equal([RemoteUploadName.UnfinishedPrefix + kept + ".part"], Files());
        Assert.NotEqual(upload, kept);
    }

    /// <summary>The right goes while the last command waits: the caller has checked it a moment before.</summary>
    [Fact]
    public async Task A_device_removed_just_now_cannot_finish_its_file()
    {
        var device = Device();
        var phone = On(device);
        var upload = await phone.Begin("a", 9);
        await phone.Pieces(upload, Content(9));
        _devices.Remove(device.Id);
        var changes = 0;
        _uploads.Changed += () => changes++;
        await Assert.ThrowsAsync<RemoteRefused>(() => phone.End(upload, Content(9)));
        Assert.Empty(Files());
        // The card must not go on showing it.
        Assert.Equal(1, changes);
    }

    /* ---------------- the mark, and other programs that hold a finished file ---------------- */

    /// <summary>A file never stands there under its name without the mark.</summary>
    [Fact]
    public async Task The_mark_comes_before_the_name()
    {
        string[]? then = null;
        using var uploads = Make(mark: file => { then = Files(); RemoteUploadDisk.Mark(file); });
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        Assert.Null(Word(await phone.End(upload, Content(9))));
        Assert.Equal([RemoteUploadName.UnfinishedPrefix + upload + ".part"], then!);
        Assert.Equal(["a.jpg"], Files());
    }

    /// <summary>People delete the photo from the phone when it says "done". So the bytes are on the drive before the file gets its
    /// mark and its name, and the name before the phone hears of it: after a power cut the file would still be called like an
    /// unfinished one, and the next start deletes those.</summary>
    [Fact]
    public async Task Bytes_and_name_are_on_the_drive_before_the_phone_hears_done()
    {
        var steps = new List<string>();
        using var uploads = Make(mark: file => { steps.Add("mark"); RemoteUploadDisk.Mark(file); }, flush: file => { steps.Add("flush " + Files().Single()); file.Flush(true); });
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        Assert.Empty(steps);
        Assert.Null(Word(await phone.End(upload, Content(9))));
        Assert.Equal(["flush " + RemoteUploadName.UnfinishedPrefix + upload + ".part", "mark", "flush a.jpg"], steps);
    }

    /// <summary>A drive that does not take the bytes: no file. One that only fails after the name: the file is there, and the phone
    /// must not send it a second time.</summary>
    [Fact]
    public async Task A_drive_that_cannot_be_flushed_costs_the_file_only_before_it_has_its_name()
    {
        var fails = 1;
        using var uploads = Make(flush: file => { if (--fails == 0) throw Error(112); file.Flush(true); });
        var phone = new Phone(uploads, Device());
        Assert.Equal("space", Word(await phone.Send("a.jpg", Content(9))));
        Assert.Empty(Files());
        fails = 2;
        Assert.Equal("a.jpg", (string?)(await phone.Send("a.jpg", Content(9)))["name"]);
        Assert.Equal(["a.jpg"], Files());
    }

    /// <summary>Whether another program is in the way (32, 33) or the drive does not take the mark: "write" starts the file over,
    /// "folder" stops all of them.</summary>
    [Theory]
    [InlineData(1117, "folder")]
    [InlineData(112, "space")]
    [InlineData(5, "folder")]
    [InlineData(32, "write")]
    [InlineData(33, "write")]
    public async Task A_file_that_cannot_be_marked_is_no_file(int code, string word)
    {
        using var uploads = Make(mark: _ => throw Error(code), patience: TimeSpan.FromMilliseconds(60));
        var phone = new Phone(uploads, Device());
        Assert.Equal(word, Word(await phone.Send("a.jpg", Content(9))));
        Assert.Empty(Files());
        Assert.Empty(_saved);
    }

    private static Exception Error(int code) => code == 5 ? new UnauthorizedAccessException() : new IOException("x", unchecked((int)0x80070000) | code);

    /// <summary>A virus scanner that puts files into quarantine takes a file the moment nobody holds it, and deletes it. The
    /// device must not hear "done" for a file that is empty or gone: people delete the photo then.</summary>
    [Theory]
    [InlineData(0)]
    [InlineData(600_000)]
    public async Task No_other_program_can_take_a_file_away_before_it_has_its_name(int size)
    {
        var content = Content(size);
        var phone = On(Device());
        var upload = await phone.Begin("urlaub.jpg", size);
        await phone.Pieces(upload, content);
        var part = Path.Combine(Target, RemoteUploadName.UnfinishedPrefix + upload + ".part");
        using var stop = new CancellationTokenSource();
        var took = false;
        var scanner = Task.Run(() =>
        {
            while (!stop.IsCancellationRequested && !took)
            {
                try
                {
                    using var held = new FileStream(part, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete, 1, FileOptions.DeleteOnClose);
                    took = true;
                    Thread.Sleep(200);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { /* not yet */ }
            }
        });
        var saved = await phone.End(upload, content);
        await stop.CancelAsync();
        await scanner;
        Assert.False(took);
        Assert.True(phone.Proves(upload, content, saved));
        Assert.Equal(["urlaub.jpg"], Files());
        Assert.Equal(content, await File.ReadAllBytesAsync(Path.Combine(Target, "urlaub.jpg")));
        Assert.True(RemoteUploadDisk.Marked(Path.Combine(Target, "urlaub.jpg")));
    }

    /// <summary>The mark is a stream of its own, and a scanner may try to read that one. Windows lets it, or refuses it: the
    /// file gets its name either way.</summary>
    [Theory]
    [InlineData(FileShare.ReadWrite | FileShare.Delete)]
    [InlineData(FileShare.Read)]
    [InlineData(FileShare.None)]
    public async Task Another_program_that_reads_the_mark_costs_no_file(FileShare share)
    {
        FileStream? held = null;
        var tried = false;
        using var uploads = Make(mark: file =>
        {
            RemoteUploadDisk.Mark(file);
            if (tried) return;
            tried = true;
            try { held = new FileStream(file + ":Zone.Identifier", FileMode.Open, FileAccess.Read, share); }
            catch (IOException) { return; }
            _ = Task.Delay(400).ContinueWith(_ => held.Dispose(), TaskScheduler.Default);
        });
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        var saved = await phone.End(upload, Content(9));
        Assert.Null(Word(saved));
        Assert.True(phone.Proves(upload, Content(9), saved));
        Assert.Equal(["a.jpg"], Files());
        Assert.True(tried);
        await Task.Delay(500);
        Assert.True(RemoteUploadDisk.Marked(Path.Combine(Target, "a.jpg")));
    }

    /// <summary>A scanner deep in Windows can refuse what no handle would.</summary>
    [Theory]
    [InlineData(5)]
    [InlineData(32)]
    [InlineData(33)]
    public async Task What_windows_refuses_for_a_moment_costs_no_file(int code)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        long? first = null;
        using var uploads = Make(mark: file =>
        {
            first ??= watch.ElapsedMilliseconds;
            if (watch.ElapsedMilliseconds - first < 300) throw Error(code);
            RemoteUploadDisk.Mark(file);
        });
        Assert.Equal("a.jpg", (string?)(await new Phone(uploads, Device()).Send("a.jpg", Content(9)))["name"]);
        Assert.Equal(["a.jpg"], Files());
    }

    /// <summary>EmberDeck saves its profile and a backup reads it at once: the rules cannot be told for a moment. That is no
    /// refusal, and what has arrived may be gigabytes.</summary>
    [Fact]
    public async Task Rules_that_cannot_be_read_for_a_moment_cost_no_file()
    {
        var unreadable = 0;
        using var uploads = Make(() => Interlocked.Decrement(ref unreadable) >= 0 ? null : new([], _exactly));
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        Volatile.Write(ref unreadable, 3);
        Assert.Null(Word(await phone.End(upload, Content(9))));
        // Nor does the next file stop all of them.
        Volatile.Write(ref unreadable, 3);
        Assert.NotNull(await phone.Begin("b.jpg", 9));
    }

    [Fact]
    public async Task Rules_that_stay_unreadable_refuse()
    {
        var readable = true;
        using var uploads = Make(() => readable ? new([], []) : null, patience: TimeSpan.FromMilliseconds(200));
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        readable = false;
        Assert.Equal("folder", Word(await phone.Run("files.begin", new { name = "b", size = 1, once = Once() })));
        Assert.Equal("folder", Word(await phone.End(upload, Content(9))));
        Assert.Empty(Files());
    }

    /// <summary>A read-only file cannot be deleted either, like one another program holds.</summary>
    private Action<string> Stuck() => file => { File.SetAttributes(file, FileAttributes.ReadOnly); throw Error(32); };
    private void Free() => File.SetAttributes(Path.Combine(Target, Assert.Single(Unfinished())), FileAttributes.Normal);

    [Fact]
    public async Task One_that_is_held_too_long_is_given_up_and_cleaned_up_later()
    {
        using var uploads = Make(mark: Stuck(), patience: TimeSpan.FromMilliseconds(200));
        var phone = new Phone(uploads, Device());
        Assert.Equal("write", Word(await phone.Send("a.jpg", Content(9))));
        await uploads.SweepAsync();
        Free();
        // Not only at the next start.
        await uploads.SweepAsync();
        Assert.Empty(Files());
    }

    [Fact]
    public async Task What_could_not_be_deleted_goes_at_the_end_at_the_latest()
    {
        using var uploads = Make(mark: Stuck(), patience: TimeSpan.FromMilliseconds(1));
        await new Phone(uploads, Device()).Send("a.jpg", Content(9));
        Free();
        uploads.Dispose();
        Assert.Empty(Files());
    }

    /// <summary>Waiting takes time, and what was allowed before it may not be any more.</summary>
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task While_it_waits_for_another_program_the_device_or_the_folder_may_be_refused(bool device)
    {
        var tries = 0;
        var sender = Device();
        using var uploads = Make(mark: file =>
        {
            if (++tries > 1) { RemoteUploadDisk.Mark(file); return; }
            if (device) _devices.Remove(sender.Id); else _exactly = [Target];
            throw Error(32);
        });
        var phone = new Phone(uploads, sender);
        var upload = await phone.Begin("a.dll", 9);
        await phone.Pieces(upload, Content(9));
        if (device) await Assert.ThrowsAsync<RemoteRefused>(() => phone.End(upload, Content(9)));
        else Assert.Equal("folder", Word(await phone.End(upload, Content(9))));
        Assert.Equal(1, tries);
        Assert.Empty(Files());
        Assert.Empty(_saved);
    }

    [Fact]
    public async Task The_end_of_emberdeck_does_not_wait_for_another_program()
    {
        using var marked = new ManualResetEventSlim();
        using var uploads = Make(mark: _ => { marked.Set(); throw Error(32); });
        var phone = new Phone(uploads, Device());
        var upload = await phone.Begin("a.jpg", 9);
        await phone.Pieces(upload, Content(9));
        var end = phone.End(upload, Content(9));
        Assert.True(marked.Wait(5000));
        var watch = System.Diagnostics.Stopwatch.StartNew();
        await Task.Run(uploads.Dispose);
        Assert.Equal("write", Word(await end.WaitAsync(TimeSpan.FromSeconds(5))));
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(4));
    }

    /// <summary>A file that waits for its name holds up nobody else, also when its device asks for the same beginning again.</summary>
    [Fact]
    public async Task While_one_file_is_being_finished_others_begin()
    {
        using ManualResetEventSlim marked = new(), go = new();
        using var uploads = Make(mark: file => { marked.Set(); go.Wait(TimeSpan.FromSeconds(20)); RemoteUploadDisk.Mark(file); });
        Phone one = new(uploads, Device()), two = new(uploads, Device("B"));
        var once = Once();
        var upload = await one.Begin("a.jpg", 9, once);
        await one.Pieces(upload, Content(9));
        var end = one.End(upload, Content(9));
        try
        {
            Assert.True(marked.Wait(5000));
            var again = one.Run("files.begin", new { name = "a.jpg", size = 9, once });
            await Task.Delay(100);
            await two.Begin("b.jpg", 9).WaitAsync(TimeSpan.FromSeconds(5));
            // Nor does it count as silent, however long it takes: another one gives way.
            var silent = await one.Begin("c1", 9);
            await one.Begin("c2", 9);
            await one.Begin("c3", 9);
            _now += 61_000;
            await one.Begin("c4", 9).WaitAsync(TimeSpan.FromSeconds(5));
            Assert.Equal("unknown", Word(await one.Status(silent)));
            Assert.False(again.IsCompleted);
            go.Set();
            Assert.Null(Word(await end));
            Assert.Equal((upload, 9L), ((string)(await again)["upload"]!, (long)(await again)["next"]!));
        }
        finally { go.Set(); }
    }

    [Fact]
    public async Task Back_to_nur_ansehen_drops_them_and_another_right_does_not()
    {
        var device = Device();
        var phone = On(device);
        var upload = await phone.Begin("a", 9);
        _devices[device.Id] = device with { PcActions = true };
        await _uploads.CheckRightsAsync();
        // The session ends as today; the upload waits for the next one.
        Assert.Equal(new RemotePieceAnswer(401, "session"), await phone.Piece(upload, 0, 1, Content(9)));
        Assert.Single(Unfinished());
        _devices[device.Id] = device with { Tier = RemoteTier.View };
        Assert.Equal(new RemotePieceAnswer(403, "rights"), await phone.Piece(upload, 0, 2, Content(9)));
        Assert.Empty(Files());
        Assert.Equal(new RemotePieceAnswer(404, "unknown"), await phone.Piece(upload, 0, 3, Content(9)));
    }

    [Fact]
    public async Task A_device_list_that_cannot_be_read_right_now_drops_nothing()
    {
        var phone = On(Device());
        var upload = await phone.Begin("a", 9);
        _listReadable = false;
        await _uploads.CheckRightsAsync();
        Assert.Equal(new RemotePieceAnswer(500), await phone.Piece(upload, 0, 1, Content(9)));
        _listReadable = true;
        await phone.Pieces(upload, Content(9), number: 2);
        Assert.Null(Word(await phone.End(upload, Content(9))));
    }

    /* ---------------- start and end of EmberDeck, log ---------------- */

    [Fact]
    public async Task At_the_start_unfinished_files_go_and_nothing_else()
    {
        Directory.CreateDirectory(Target);
        var id = Once();
        string[] stay = ["a.part", "emberdeck-" + id + ".part", ".emberdeck-" + id + ".part.txt", ".emberdeck-" + id[1..] + ".part", ".emberdeck-" + id[1..] + "+.part", ".emberdeck-x.part"];
        foreach (var name in stay.Append(".emberdeck-" + id + ".part")) await File.WriteAllTextAsync(Path.Combine(Target, name), "x");
        // Another EmberDeck (a second copy with its own data folder) still writes this one.
        var open = await On(Device()).Begin("a", 9);
        using var other = Make();
        other.CleanLeftovers();
        Assert.Equal(stay.Append(".emberdeck-" + open + ".part").Order(StringComparer.Ordinal), Files());
    }

    [Fact]
    public void Cleaning_makes_no_folder()
    {
        _uploads.CleanLeftovers();
        Assert.False(Directory.Exists(Target));
    }

    [Fact]
    public async Task When_emberdeck_ends_nothing_unfinished_stays()
    {
        var phone = On(Device());
        await phone.Send("a", Content(9));
        var upload = await phone.Begin("b", 9);
        _uploads.Dispose();
        Assert.Equal(["a"], Files());
        Assert.Equal(new RemotePieceAnswer(404, "unknown"), await phone.Piece(upload, 0, 1, Content(9)));
        Assert.NotNull(Word(await phone.Run("files.begin", new { name = "c", size = 1, once = Once() })));
        Assert.Equal(["a"], Files());
    }

    [Fact]
    public async Task A_file_that_begins_while_emberdeck_ends_leaves_nothing_behind()
    {
        RemoteUploads? ending = null;
        // The end comes between the look at the folder and the new file.
        ending = Make(() => { ending!.Dispose(); return new([], []); });
        var answer = await new Phone(ending, Device()).Run("files.begin", new { name = "a", size = 1, once = Once() });
        Assert.Equal("folder", Word(answer));
        Assert.Empty(Files());
    }

    [Fact]
    public async Task The_log_knows_the_device_and_a_word_and_nothing_else()
    {
        var phone = On(Device());
        await phone.Send("geheim.jpg", Content(9));
        await phone.Run("files.begin", new { name = "geheim.jpg", size = 5 * Gigabyte, once = Once() });
        var upload = await phone.Begin("geheim.jpg", 9);
        await phone.Pieces(upload, Content(9));
        await phone.End(upload, Content(9, 2));
        Assert.Equal(["remote-file|device dev-AAAA: file saved", "remote-file|device dev-AAAA: file refused size", "remote-file|device dev-AAAA: file refused sum"], _log);
    }

    /// <summary>"folder" alone says nothing: the log names what is wrong with it, never which folder it is.</summary>
    [Fact]
    public async Task The_log_names_why_the_folder_takes_nothing()
    {
        var phone = On(Device());
        _exactly = [Target];
        await phone.Run("files.begin", new { name = "a", size = 1, once = Once() });
        _exactly = [];
        Directory.CreateDirectory(Target);
        await File.WriteAllTextAsync(Path.Combine(Target, "Setup.exe"), "x");
        await phone.Run("files.begin", new { name = "a", size = 1, once = Once() });
        File.Delete(Path.Combine(Target, "Setup.exe"));
        // Something starts from there since the file began.
        var upload = await phone.Begin("a", 9);
        await phone.Pieces(upload, Content(9));
        _exactly = [Target];
        Assert.Equal("folder", Word(await phone.End(upload, Content(9))));
        const string line = "remote-file|device dev-AAAA: file refused folder ";
        Assert.Equal([line + "refused", line + "programs", line + "refused"], _log);
    }

    [Fact]
    public async Task What_is_under_way_can_be_shown_on_the_pc()
    {
        var changes = 0;
        _uploads.Changed += () => changes++;
        var phone = On(Device());
        var upload = await phone.Begin("a.jpg", 2 * Full);
        await phone.Piece(upload, 0, 1, Content(Full));
        Assert.Equal(new RemoteUploadProgress(upload, "a.jpg", 2 * Full, Full), Assert.Single(_uploads.Running()));
        Assert.True(changes >= 1);
        changes = 0;
        await phone.Run("files.cancel", new { upload });
        Assert.Empty(_uploads.Running());
        Assert.Equal(1, changes);
    }

    [Theory]
    [InlineData(112, "space")]
    [InlineData(39, "space")]
    [InlineData(1295, "space")]
    [InlineData(5, "write")]
    [InlineData(1117, "write")]
    public void A_full_drive_is_told_from_another_fault(int code, string word) =>
        Assert.Equal(word, RemoteUploads.WordFor(new IOException("x", unchecked((int)0x80070000) | code)));
}

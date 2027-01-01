using System.Drawing;
using System.Drawing.Imaging;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Where a game's cover comes from: what its own launcher names (Epic) or keeps on this PC (GOG Galaxy) before SteamGridDB,
/// and the program's own symbol in its true size at the end. Invented files and answers only.</summary>
[Collection("game-artwork")] // shares the artwork folder and the SteamGridDB key state
public sealed class GameCoversTests : IDisposable
{
    private const string Item = "11111111111111111111111111111111", Space = "33333333333333333333333333333333";
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.GameCoversTests." + Guid.NewGuid().ToString("N"));
    public GameCoversTests() => Directory.CreateDirectory(_folder);
    public void Dispose() { try { Directory.Delete(_folder, true); } catch (IOException) { } }

    /* ---------------- pictures and answers ---------------- */

    private static byte[] Picture(int width, int height, ImageFormat? format = null)
    {
        using var bitmap = new Bitmap(width, height);
        using (var graphics = Graphics.FromImage(bitmap)) graphics.Clear(Color.FromArgb(40, 90, 160));
        using var output = new MemoryStream();
        bitmap.Save(output, format ?? ImageFormat.Jpeg);
        return output.ToArray();
    }
    private static HttpResponseMessage Sent(byte[] bytes, string type = "image/jpeg") => new(HttpStatusCode.OK) { Content = new ByteArrayContent(bytes) { Headers = { ContentType = new(type) } } };
    private static HttpResponseMessage Nothing(HttpStatusCode status = HttpStatusCode.NotFound) => FakeHttp.Text("missing", "text/plain", status);
    private static Size SizeOf(byte[] picture) { using var stream = new MemoryStream(picture); using var image = Image.FromStream(stream); return image.Size; }
    private static byte[] Bytes(string dataUri) => Convert.FromBase64String(dataUri[(dataUri.IndexOf(',') + 1)..]);

    private const string Tall = "https://cdn1.epicgames.com/item/tall", Wide = "https://cdn1.epicgames.com/item/wide", Portrait = "https://cdn2.unrealengine.com/portrait.jpg", Landscape = "https://cdn2.unrealengine.com/landscape.jpg";
    private static GameEntry Epic(OfficialArt? art, string title = "Lantern Woods: Of Moths & Moss", string executables = "[]") =>
        new("epic:" + Guid.NewGuid().ToString("N"), title, "Epic Games", @"C:\missing", executables, "") { Official = art };

    /* ---------------- Epic's own files ---------------- */

    private static string Catalog(params object[] items) => JsonSerializer.Serialize(new { schemaVersion = 1, items = items.ToDictionary(i => JsonSerializer.SerializeToNode(i)!["id"]!.GetValue<string>(), i => new { item = i, cachedAt = 1 }) });
    private static object Listed(string id, string ns, string[] categories, params (string Type, string Url)[] pictures) =>
        new { id, @namespace = ns, categories = categories.Select(path => new { path }), keyImages = pictures.Select(p => new { type = p.Type, url = p.Url, width = 1, height = 1 }) };
    private static string Installed(string id, string ns, string item, string app, string exe = "Game.exe", string dir = @"C:\Games\Shooter") => JsonSerializer.Serialize(new Dictionary<string, object?>
    { ["installationId"] = id, ["complete"] = true, ["dir"] = dir, ["platform"] = "Windows", ["namespace"] = ns, ["itemId"] = item, ["artifactId"] = app, ["launchExecutable"] = exe });

    private string Launcher(string installations, string? catalog = null, string? products = null, string? engines = null)
    {
        var root = Path.Combine(_folder, "epic"); var account = Path.Combine(root, "cache", "prod", "account", "demo");
        Directory.CreateDirectory(account);
        File.WriteAllText(Path.Combine(root, "installations.jsonl"), installations);
        if (catalog != null) File.WriteAllText(Path.Combine(root, "cache", "prod", "catalog-cache.json"), catalog);
        if (products != null) File.WriteAllText(Path.Combine(root, "cache", "prod", "product-art-cache.json"), products);
        if (engines != null) File.WriteAllText(Path.Combine(account, "engines-cache.json"), engines);
        return root;
    }

    [Fact]
    public void AnEpicGameKnowsItsOfficialPicturesTheUprightOnesForTheCover()
    {
        var products = JsonSerializer.Serialize(new { schemaVersion = 1, entries = new Dictionary<string, object>
        {
            ["de:some-slug"] = new { art = new { portraitUrl = "https://cdn2.unrealengine.com/another-game.jpg" } },
            ["de:ns:" + Space] = new { art = new { portraitUrl = Portrait, landscapeUrl = Landscape, videoUrl = "https://example.com/a.mp4" } },
        } });
        var root = Launcher(Installed("A", Space, Item, "Shooter"), Catalog(Listed(Item, Space, ["games", "applications"], ("AndroidIcon", "https://cdn1.epicgames.com/icon"), ("DieselGameBox", Wide), ("DieselGameBoxTall", Tall))), products);
        var game = Assert.Single(EpicLibrary.Read(root));
        Assert.Equal([Tall, Portrait], game.Official!.Covers);
        Assert.Equal([Wide, Landscape], game.Official.Wide);
        Assert.False(game.Engine);
    }

    [Theory]
    [InlineData("http://cdn1.epicgames.com/a")]
    [InlineData("https://cdn1.epicgames.com:8443/a")]
    [InlineData("https://cdn1.epicgames.com.example.com/a")]
    [InlineData("https://epicgames.com/a")]
    [InlineData("https://203.0.113.7/a")]
    [InlineData("file:///C:/a.png")]
    [InlineData("//cdn1.epicgames.com/a")]
    [InlineData("")]
    [InlineData(null)]
    public void OnlyEpicsTwoPictureServersAreAsked(string? address)
    {
        Assert.Null(OfficialArt.Address(address));
        Assert.NotNull(OfficialArt.Address(Tall));
        Assert.NotNull(OfficialArt.Address(Portrait));
        Assert.Null(OfficialArt.Address(new UriBuilder(Tall) { UserName = "someone" }.Uri.AbsoluteUri));
    }

    [Theory]
    [InlineData("{\"items\":{\"" + Item + "\":{\"item\":{\"keyIma", "")]
    [InlineData("[]", "[1,2")]
    [InlineData("{\"items\":[1,2]}", "{\"entries\":7}")]
    [InlineData("{\"items\":{\"" + Item + "\":{\"item\":{\"keyImages\":[null,7,{\"type\":5},{\"type\":\"DieselGameBoxTall\",\"url\":[]}],\"categories\":\"games\"}}}}", "{\"entries\":{\"de:ns:x\":null}}")]
    public void DamagedPictureFilesNeverHideAGame(string catalog, string products)
    {
        var game = Assert.Single(EpicLibrary.Read(Launcher(Installed("A", Space, Item, "Shooter"), catalog, products, "{broken")));
        Assert.Equal("epic:Shooter", game.Id);
        Assert.Null(game.Official);
    }

    [Fact]
    public void AnEngineIsNoGameHoweverEpicListsIt()
    {
        var root = Launcher(string.Join('\n',
                Installed("A", Space, Item, "Shooter"),
                Installed("B", "ue", "44444444444444444444444444444444", "UE_9.1", dir: @"C:\Epic\UE_9.1"),
                Installed("C", Space, "55555555555555555555555555555555", "Kit", dir: @"C:\Epic\Kit"),
                Installed("D", Space, "66666666666666666666666666666666", "Tool", dir: @"C:\Epic\Tool")),
            Catalog(Listed("55555555555555555555555555555555", Space, ["engines/ue5", "engines"])),
            engines: """[{"appId":{"namespaceId":"x","itemId":"y","appName":"Tool"}}]""");
        var all = EpicLibrary.Read(root);
        Assert.Equal(["Kit", "Tool", "UE_9.1"], all.Where(g => g.Engine).Select(g => g.Id[5..]).Order(StringComparer.Ordinal));
        // The list has the game only; the engine's folder stays known, so Windows' own list does not bring it back.
        var windows = new[] { new GameEntry("windows:1", "UnrealEditor", "", @"C:\Epic\UE_9.1\Engine\Binaries", "[]", ""), new GameEntry("windows:2", "Tidewater", "", @"C:\Games\Tidewater", "[]", "") };
        Assert.Equal(["epic:Shooter", "windows:2"], GameService.Joined([.. all], windows).Select(g => g.Id));

        var classic = EpicLibrary.ParseClassicManifest("""{"DisplayName":"Unreal Engine","InstallLocation":"C:\\Epic\\UE_9.0","LaunchExecutable":"UE.exe","AppName":"UE_9.0","CatalogNamespace":"ue","AppCategories":["public","engines"]}""");
        Assert.True(classic!.Engine);
        Assert.False(EpicLibrary.ParseClassicManifest("""{"DisplayName":"Space Shooter","InstallLocation":"C:\\Games\\S","LaunchExecutable":"S.exe","AppCategories":["public","games"]}""")!.Engine);
    }

    /* ---------------- the order of the sources ---------------- */

    [Fact]
    public async Task EpicsOwnCoverComesFirstInTheSizeThatIsNeededAndSteamGridDbLearnsNothing()
    {
        var http = new FakeHttp(request => Task.FromResult(request.RequestUri!.AbsoluteUri switch { Tall + "?w=720&resize=1" => Sent(Picture(720, 960)), Wide + "?w=1280&resize=1" => Sent(Picture(1280, 720)), _ => Nothing() }));
        using var scope = new FakeScope(http);
        scope.Secrets["steamgriddb-key"] = new string('k', 32);
        using var games = new GameService();
        var game = Epic(new OfficialArt([Tall], [Wide]));
        Assert.Equal(new Size(360, 480), SizeOf(Bytes((await games.CoverForAsync(game))!)));
        Assert.Equal(["GET " + Tall + "?w=720&resize=1"], http.Requests);
        // The wide picture of the page, 720 px high at most.
        Assert.Equal(new Size(1280, 720), SizeOf(Bytes((await games.HeroForAsync(game))!)));
        Assert.Equal(0, http.Count("steamgriddb.com"));
        // Kept on disk: nothing is asked again.
        var asked = http.Requests.Count;
        Assert.NotNull(await games.CoverForAsync(game));
        Assert.NotNull(await games.HeroForAsync(game));
        Assert.Equal(asked, http.Requests.Count);
    }

    [Fact]
    public async Task WhatTheServerDoesNotScaleIsTakenWholeAndARedirectIsNotFollowed()
    {
        var http = new FakeHttp(request => Task.FromResult(request.RequestUri!.AbsoluteUri switch
        {
            Tall => new HttpResponseMessage(HttpStatusCode.Found) { Headers = { Location = new Uri("https://example.com/other.png") } },
            Portrait => Sent(Picture(1200, 1600, ImageFormat.Png), "image/png"),
            "https://example.com/other.png" => Sent(Picture(600, 900)),
            _ => Nothing(HttpStatusCode.BadRequest),
        }));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        // Always re-encoded, whatever came.
        var cover = (await games.CoverForAsync(Epic(new OfficialArt([Tall, "https://example.com/a.png", Portrait], []))))!;
        Assert.StartsWith("data:image/jpeg;base64,", cover);
        Assert.Equal(new Size(360, 480), SizeOf(Bytes(cover)));
        Assert.Equal(0, http.Count("example.com"));
    }

    [Fact]
    public async Task WithoutAnOfficialCoverSteamGridDbIsAskedAndOnlyThenTheOfficialWidePictureStandsIn()
    {
        var known = true;
        var http = new FakeHttp(request => Task.FromResult(request.RequestUri! switch
        {
            { Host: "www.steamgriddb.com" } uri when uri.AbsolutePath.Contains("/search/", StringComparison.Ordinal) => FakeHttp.Json(new { data = known ? new[] { new { id = 5, name = "Lantern Woods: Of Moths and Moss" } } : [] }),
            { Host: "www.steamgriddb.com" } => FakeHttp.Json(new { data = new[] { new { url = "https://cdn2.steamgriddb.com/grid/a.png" } } }),
            { Host: "cdn2.steamgriddb.com" } => Sent(Picture(600, 900)),
            { Host: "cdn1.epicgames.com" } uri when uri.AbsolutePath == "/item/wide" => Sent(Picture(1280, 720)),
            _ => Nothing(),
        }));
        using var scope = new FakeScope(http);
        scope.Secrets["steamgriddb-key"] = new string('k', 32);
        using var games = new GameService();
        // ("&" and "and" are the same word.)
        Assert.Equal(new Size(360, 540), SizeOf((await games.DownloadCoverAsync(Epic(new OfficialArt([Tall], [Wide]))))!));
        Assert.Equal(0, http.Count("item/wide"));
        known = false;
        Assert.Equal(new Size(640, 360), SizeOf((await games.DownloadCoverAsync(Epic(new OfficialArt([Tall], [Wide]))))!));
    }

    [Fact]
    public async Task WhenEpicsServerCannotBeReachedNothingIsRememberedAsMissing()
    {
        var down = true;
        var http = new FakeHttp(_ => down ? throw new HttpRequestException("offline") : Task.FromResult(Sent(Picture(720, 960))));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        var game = Epic(new OfficialArt([Tall], []));
        Assert.Null(await games.CoverForAsync(game));
        down = false;
        Assert.StartsWith("data:image/jpeg", await games.CoverForAsync(game));
    }

    /* ---------------- SteamGridDB: the same title, and carefully the one without its subtitle ---------------- */

    private static JsonNode Hits(params string[] names) => JsonSerializer.SerializeToNode(new { data = names.Select((name, i) => new { id = i + 1, name }) })!;

    [Theory]
    [InlineData("Hollow: Of Moths & Moss", "Hollow")]
    [InlineData("Hollow - Of Moths", "Hollow")]
    [InlineData("Hollow – Of Moths", "Hollow")]
    [InlineData("Hollow Woods", null)]
    [InlineData("It: Again", null)] // two letters say too little
    [InlineData("Half-Finished Business", null)]
    [InlineData(": Of Moths", null)]
    public void ATitleWithoutItsSubtitle(string title, string? main) => Assert.Equal(main, GameService.MainTitle(title));

    [Fact]
    public void TheShortTitleCountsOnlyWhereExactlyOneGameHasItAndNoSeriesShareIt()
    {
        Assert.Equal("2", GameService.SingleGridId(Hits("Hollow Garden", "HOLLOW™", "The Hollow"), "Hollow"));
        Assert.Null(GameService.SingleGridId(Hits("Hollow", "Hollow"), "Hollow"));             // two games of that name
        Assert.Null(GameService.SingleGridId(Hits("Hollow Garden"), "Hollow"));                // none
        Assert.Null(GameService.SingleGridId(Hits("Hollow", "Hollow: The Return"), "Hollow")); // a series: which part is meant?
        Assert.Null(GameService.SingleGridId(Hits("Hollow", "Hollow 2"), "Hollow"));
        Assert.Null(GameService.SingleGridId(Hits("Hollow", "Hollow III"), "Hollow"));
        Assert.Null(GameService.SingleGridId(null, "Hollow"));
    }

    [Fact]
    public async Task TheShortTitleIsLookedUpOnlyWhenTheWholeOneIsUnknown()
    {
        var http = new FakeHttp(request => Task.FromResult(request.RequestUri!.AbsolutePath switch
        {
            var path when path.EndsWith("/search/autocomplete/Hollow", StringComparison.Ordinal) => FakeHttp.Json(Hits("Hollow Garden", "Hollow").ToJsonString()),
            var path when path.Contains("/search/", StringComparison.Ordinal) => FakeHttp.Json(Hits(path.Contains("Known", StringComparison.Ordinal) ? "Known: Title" : "Something else").ToJsonString()),
            var path when path.Contains("/grids/game/", StringComparison.Ordinal) => FakeHttp.Json(new { data = new[] { new { url = "https://cdn2.steamgriddb.com/a.png" } } }),
            _ => Sent(Picture(600, 900)),
        }));
        using var scope = new FakeScope(http);
        scope.Secrets["steamgriddb-key"] = new string('k', 32);
        using var games = new GameService();
        Assert.NotNull(await games.DownloadCoverAsync(Epic(null, "Hollow: Of Moths & Moss")));
        Assert.Contains(http.Requests, r => r.Contains("grids/game/2?", StringComparison.Ordinal));
        var asked = http.Count("/search/");
        Assert.NotNull(await games.DownloadCoverAsync(Epic(null, "Known: Title")));
        Assert.Equal(asked + 1, http.Count("/search/"));
    }

    /* ---------------- the program's own symbol ---------------- */

    /// <summary>A group of icons as Windows keeps it in a program: one width per picture, 0 stands for 256.</summary>
    private static byte[] Group(params byte[] widths) => [0, 0, 1, 0, (byte)widths.Length, 0, .. widths.SelectMany(w => new byte[] { w, w, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 1, 0 })];

    [Fact]
    public void ASymbolIsNeverPulledLargerThanTheProgramHasIt()
    {
        Assert.Equal(256, ExeIconSize.Largest(Group(16, 32, 0, 48)));
        Assert.Equal(48, ExeIconSize.Largest(Group(16, 48, 32)));
        Assert.Equal(0, ExeIconSize.Largest([]));
        Assert.Equal(32, ExeIconSize.Largest(Group(32, 48)[..20])); // cut off in the middle
        var explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
        Assert.Equal(new Size(256, 256), SizeOf(GameService.Symbol(explorer)!));
        Assert.Null(GameService.Symbol(Path.Combine(_folder, "none.exe")));
        // The music apps ask for 96 px and used to get 16.
        Assert.Equal(new Size(96, 96), SizeOf(GameService.SizedIcon(explorer, 96)!));
    }

    /// <summary>The smallest program with one group of icons: `size` and `place` of the group are what the file claims.</summary>
    private static byte[] Program(byte[] group, uint? size = null, uint? place = null, uint type = 14)
    {
        const int section = 0x200, room = 0x200; const uint address = 0x1000;
        var file = new byte[section + room];
        void Two(int at, int value) => System.Buffers.Binary.BinaryPrimitives.WriteUInt16LittleEndian(file.AsSpan(at), (ushort)value);
        void Four(int at, uint value) => System.Buffers.Binary.BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(at), value);
        file[0] = (byte)'M'; file[1] = (byte)'Z'; Four(0x3c, 0x40); Four(0x40, 0x4550);
        Two(0x44, 0x8664); Two(0x46, 1); Two(0x54, 0xf0); Two(0x56, 0x22);                                                   // x64, one section
        Two(0x58, 0x20b); Four(0x58 + 32, 0x1000); Four(0x58 + 36, 0x200); Four(0x58 + 56, 0x2000); Four(0x58 + 60, section); Four(0x58 + 108, 16);
        Four(0x58 + 112 + 16, address); Four(0x58 + 112 + 20, room);                                                         // the table of the resources
        System.Text.Encoding.ASCII.GetBytes(".rsrc").CopyTo(file, 0x148); Four(0x148 + 8, room); Four(0x148 + 12, address); Four(0x148 + 16, room); Four(0x148 + 20, section);
        foreach (var (at, number, leads) in new[] { (0, type, 0x8000_0018u), (24, 1u, 0x8000_0030u), (48, 0u, 72u) }) { Two(section + at + 14, 1); Four(section + at + 16, number); Four(section + at + 20, leads); }
        Four(section + 72, place ?? address + 96); Four(section + 76, size ?? (uint)group.Length);
        group.CopyTo(file, section + 96);
        return file;
    }

    [Fact]
    public void ADamagedOrCraftedProgramHasNoSymbolAndHarmsNothing()
    {
        static int Edge(byte[] program) { using var stream = new MemoryStream(program); return ExeIconSize.Edge(stream); }
        var group = Group(16, 48);
        Assert.Equal(48, Edge(Program(group)));
        Assert.Equal(48, Edge(Program(group, size: 300)));                                                                   // more than it needs
        Assert.Equal(0, Edge(Program(group, type: 3)));                                                                      // no group of icons
        foreach (var size in new[] { uint.MaxValue, 0x8000_0000u, 0u }) Assert.Equal(0, Edge(Program(group, size)));
        foreach (var place in new[] { 0u, 0x0fffu, 0x1200u, 0x7fff_ffffu, 0xffff_fff0u }) Assert.Equal(0, Edge(Program(group, place: place)));
        var whole = Program(group);
        for (var length = 0; length < whole.Length; length += 7) Assert.InRange(Edge(whole[..length]), 0, 48);              // cut off anywhere
        // Any byte of its tables turned around: a number or none, never an error.
        for (var at = 0; at < 0x200 + 120; at++) { var broken = (byte[])whole.Clone(); broken[at] ^= 0xff; Assert.InRange(Edge(broken), 0, 256); }
        Assert.Equal(0, ExeIconSize.Edge(_folder));
    }

    [Fact]
    public async Task ALongListOfAddressesAndASilentServerDoNotHoldTheCoversUp()
    {
        Assert.Equal(2 * OfficialArt.Most, OfficialArt.Candidates(Enumerable.Range(0, 5000).Select(i => Tall + i), 720).Count());
        Assert.Equal(2, OfficialArt.Candidates([Tall, Tall, Tall], 720).Count());
        var http = new FakeHttp(request => request.RequestUri!.Host == "cdn1.epicgames.com" ? throw new OperationCanceledException() : Task.FromResult(Sent(Picture(720, 960))));
        using var scope = new FakeScope(http);
        using var games = new GameService();
        Assert.NotNull(await games.DownloadCoverAsync(Epic(new OfficialArt([Tall, Tall + "2", Tall + "3", Portrait], []))));
        Assert.Equal(1, http.Count("cdn1.epicgames.com"));
    }

    [Fact]
    public async Task ASmallStandInFromBeforeIsMadeAnewOnceAndSaysTheColourOfItsGround()
    {
        var http = new FakeHttp(_ => Task.FromResult(Nothing()));
        using var scope = new FakeScope(http);
        using var games = new GameService { ArtAddress = file => $"https://{GameArtStore.Host}/{Path.GetFileName(file)}?v=1" };
        var exe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
        var game = Epic(new OfficialArt([Tall], []), executables: JsonSerializer.Serialize(new[] { exe }));
        // As 0.36 left it: a 16 px icon, and "missing" remembered just now.
        var cache = Path.Combine(AppPaths.Root, "artwork");
        Directory.CreateDirectory(cache);
        string Old(string id, string extension) => Path.Combine(cache, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(id)))[..32] + extension);
        File.WriteAllBytes(Old("icon:" + game.Id, ".png"), Picture(16, 16, ImageFormat.Png));
        File.WriteAllText(Old("cover:" + game.Id, ".none"), "");

        var address = (await games.CoverForAsync(game))!;
        Assert.Matches("^https://games\\.emberdeck\\.local/[0-9A-F]{32}\\.png\\?v=1&c=[0-9a-f]{6}$", address);
        Assert.Equal(new Size(256, 256), SizeOf(File.ReadAllBytes(Path.Combine(cache, new Uri(address).AbsolutePath[1..]))));
        var asked = http.Count("cdn1.epicgames.com");
        Assert.True(asked > 0);
        // Once: the new answer is remembered as ever.
        Assert.Equal(address, await games.CoverForAsync(game));
        Assert.Equal(asked, http.Count("cdn1.epicgames.com"));
        // What the old version left goes with the next clean-up.
        GameService.PruneArtwork(cache, new HashSet<string>([Path.GetFileNameWithoutExtension(Old("cover:" + game.Id, ".none"))], StringComparer.OrdinalIgnoreCase), DateTime.UtcNow);
        Assert.False(File.Exists(Old("cover:" + game.Id, ".none")));
    }

    [Fact]
    public void TheGroundIsTheSymbolsOwnColourNotItsEmptyParts()
    {
        using var bitmap = new Bitmap(64, 64, PixelFormat.Format32bppArgb);
        using (var graphics = Graphics.FromImage(bitmap)) { graphics.Clear(Color.Transparent); graphics.FillRectangle(Brushes.White, 0, 0, 64, 20); graphics.FillRectangle(new SolidBrush(Color.FromArgb(200, 40, 30)), 10, 20, 40, 40); }
        using var output = new MemoryStream();
        bitmap.Save(output, ImageFormat.Png);
        var ground = GameService.Ground(output.ToArray())!;
        Assert.True(Convert.ToInt32(ground[..2], 16) > Convert.ToInt32(ground[2..4], 16) + 60, ground);
        Assert.Null(GameService.Ground([1, 2, 3]));
    }

    /* ---------------- GOG Galaxy keeps official covers on this PC ---------------- */

    [Fact]
    public async Task AGogGameHasTheCoverItsLauncherKeepsHere()
    {
        var cache = Path.Combine(_folder, "webcache", "1234", "gog", "5678");
        Directory.CreateDirectory(cache);
        File.WriteAllBytes(Path.Combine(cache, "aa_glx_square_icon_v2.webp"), Picture(100, 100, ImageFormat.Png));
        File.WriteAllBytes(Path.Combine(cache, "aa_glx_vertical_cover.webp"), Picture(342, 482, ImageFormat.Png));
        File.WriteAllBytes(Path.Combine(cache, "aa_glx_bg_top_padding_7.webp"), Picture(1600, 650, ImageFormat.Png));
        var root = Path.Combine(_folder, "webcache");
        Assert.Equal(new Size(342, 482), SizeOf((await GameService.GogPictureAsync(root, "gog:5678", wide: false, 360))!));
        Assert.Equal(new Size(1600, 650), SizeOf((await GameService.GogPictureAsync(root, "gog:5678", wide: true, 720))!));
        // Another game, no number, a path, no Galaxy at all.
        foreach (var id in new[] { "gog:999", "gog:..", "gog:", "epic:5678", "gog:5678\\..\\5678" }) Assert.Null(await GameService.GogPictureAsync(root, id, wide: false, 360));
        Assert.Null(await GameService.GogPictureAsync(Path.Combine(_folder, "nowhere"), "gog:5678", wide: false, 360));
    }
}

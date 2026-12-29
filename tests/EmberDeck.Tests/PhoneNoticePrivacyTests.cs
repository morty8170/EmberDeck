using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Ancs;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>
/// Ruling R20: what a phone's notification says stays in memory and on the panel. Both ways run here from end to end – the
/// Android app over real HTTP, an iPhone that exists only in the test – with words that occur nowhere else, along with
/// everything that goes wrong on the way; then every place such a word could have reached is searched: each file in the data
/// folder, the detailed log, the problem report, the saved profile, the kept notifications, and all a device ever gets.
/// </summary>
[Collection("AppPaths")]
public sealed class PhoneNoticePrivacyTests : IAsyncLifetime
{
    private const string App = "Plantapp", Title = "Planttitle", Words = "Plantwords", Bundle = "com.example.plantbundle", Hidden = "Plantnever";
    private const string DeviceId = "dev-AAAAAAAAAAAAAAAAAAAA";
    private static readonly byte[] Key = NotifyVectors.Run(1, 32);
    private static readonly string Id = RemoteCrypto.B64Url(NotifyVectors.Run(9, 16));
    private static readonly string[] Planted = [App, Title, Words, Bundle, Hidden, Id];

    /// <summary>A type of its own: the log counts repeats of one problem instead of writing them, also those of other tests.</summary>
    private sealed class PlantedException(string message) : Exception(message);

    /// <summary>Every line the log was asked for, also those its limits held back: other tests of the run use them up, and a
    /// leak that was only counted would go unnoticed here.</summary>
    private readonly System.Collections.Concurrent.ConcurrentQueue<string> _lines = new();
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-notice-privacy-" + Guid.NewGuid().ToString("N"));
    private readonly SessionLock _session = new(() => SessionPresence.Unlocked, watch: false);
    private readonly FakeIPhone _phone = new();
    private readonly AncsApps _apps = new();
    private readonly AudioSpectrum _spectrum = new(() => "speakers", () => throw new InvalidOperationException("no capture in tests"));
    private Func<string> _reports = ReportFiles.Target;
    private RemoteDeviceStore _devices = null!;
    private PhoneInbox _inbox = null!;
    private AncsService _iphone = null!;
    private RemoteServer _server = null!;
    private RemoteNotices _notices = null!;
    private NotificationCenter _center = null!;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_dir);
        AppPaths.Configure(["--data-dir=" + _dir], AppContext.BaseDirectory);
        ReportFiles.Target = () => Path.Combine(_dir, "downloads");
        Log.Offered += _lines.Enqueue;
        // The most the log can ever write.
        Log.SwitchVerbose(true, DateTimeOffset.UtcNow, Path.Combine(_dir, "verbose.json"));
        _devices = new RemoteDeviceStore();
        _devices.Add(Device(DeviceId, RemoteTier.Launch));
        _center = new NotificationCenter(_dir);
        _inbox = new PhoneInbox(_session);
        // Whoever listens may fail, with a text in the error that must not reach the log.
        _inbox.Changed += () => throw new PlantedException(Title + Words);
        _notices = new RemoteNotices(_devices, _inbox, device => device.PcControl);
        _iphone = new AncsService(_phone.Connect, _inbox, _apps);
        _iphone.Changed += () => throw new PlantedException(Title + Words);
        _server = new RemoteServer(Hub(), Table(new JsonObject()), _devices, step => step(), RemoteStatic.Empty, new RemotePictures(new RemotePictures.Sources()))
        {
            LanBindable = address => address.Equals(IPAddress.Loopback), Notices = _notices,
        };
        Assert.Equal(RemoteStartResult.Ok, await _server.StartAsync(new RemoteBinding(IPAddress.Loopback, 0, false)));
    }

    public async Task DisposeAsync()
    {
        await _server.DisposeAsync();
        await _iphone.DisposeAsync();
        _inbox.Dispose();
        _session.Dispose();
        _spectrum.Dispose();
        Log.SwitchVerbose(false, DateTimeOffset.UtcNow, Path.Combine(_dir, "verbose.json"));
        Log.Offered -= _lines.Enqueue;
        ReportFiles.Target = _reports;
        TestDataFolder.Isolate();
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private static RemoteDevice Device(string id, RemoteTier tier) => new(id, "Demo-Pixel", "phone", tier, RemoteScopes.All, true, null, null, Key, DateTimeOffset.UtcNow, DateTimeOffset.UtcNow)
    {
        PcActions = true, PcControl = true, DiscordControl = true, AgentApprovals = true,
    };

    private RemoteHub Hub() => new(new DemandService(), _spectrum, new NetworkService(), new HaInterest(), Profile);

    private static JsonNode Profile() => JsonNode.Parse("""
        { "version": 1, "layouts": { "standard": [ { "id": "p1", "name": "Start", "widgets": [
            { "id": "w1", "kind": "notifications", "x": 0, "y": 0, "w": 4, "h": 2, "config": {} },
            { "id": "w2", "kind": "phone", "x": 4, "y": 0, "w": 5, "h": 2, "config": {} } ] } ] }, "shortcuts": [], "settings": { "language": "de" } }
        """)!;

    private RemoteCommandTable Table(JsonObject state)
    {
        var host = new BridgeCommands();
        foreach (var name in RemoteCommandTable.Names)
            if (name == "notifications.list") host.Add(name, _ => (object?)_center.Read());
            else host.Add(name, _ => (object?)true);
        return RemoteCommandTable.Build(host, Profile, new RemoteHostHooks
        {
            Snapshot = () => state, ImageBase = caller => ((RemoteSession)caller).ImageBase, Demand = (_, _, _) => { }, Spectrum = (_, _) => { }, Ping = (_, _) => { }, Watch = (_, _) => { },
        });
    }

    /* ---------------- both phones, with everything that can go wrong ---------------- */

    private async Task SendFromAndroid()
    {
        using var http = new HttpClient(new SocketsHttpHandler { UseProxy = false });
        var url = $"http://127.0.0.1:{_server.Binding!.Port}{RemoteServer.NotifyPath}";
        var epoch = NotifyVectors.Epoch;
        long seq = 1;
        async Task<string> Send(string plain, Action<JsonObject>? change = null)
        {
            var request = NotifyPhone.Request(Key, DeviceId, epoch, seq++, RemoteCrypto.Random(12), plain);
            change?.Invoke(request);
            using var response = await http.PostAsync(url, new StringContent(request.ToJsonString(), Encoding.UTF8, "application/json"));
            if (response.StatusCode != HttpStatusCode.OK) return ((int)response.StatusCode).ToString(System.Globalization.CultureInfo.InvariantCulture);
            var answer = JsonNode.Parse(NotifyPhone.Open(Key, request, JsonNode.Parse(await response.Content.ReadAsStringAsync())!.AsObject())!)!;
            if (answer["epoch"]!.GetValue<string>() is var now && now != epoch) (epoch, seq) = (now, answer["next"]!.GetValue<long>());
            return answer["code"]!.GetValue<string>();
        }
        string Notice(string more = "") => $$"""{"all":true,"list":[{"id":"{{Id}}","app":"{{App}}","kind":"message","title":"{{Title}}","text":"{{Words}} \ud83d\udc4b","age":1{{more}}}]}""";
        Assert.Equal(NotifyCodes.Again, await Send(Notice()));
        Assert.Equal(NotifyCodes.Ok, await Send(Notice()));
        Assert.Equal(NotifyCodes.Bad, await Send(Notice(",\"quiet\":\"" + Words + "\"")));
        Assert.Equal("404", await Send(Notice(), r => r["seq"] = 999L));
        Assert.Equal("404", await Send(Notice(), r => r["device"] = "dev-" + Words + "0000"));
        // The body itself as no JSON, and as a path.
        using var broken = await http.PostAsync(url, new StringContent("{" + Title + Words, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.NotFound, broken.StatusCode);
        using var lost = await http.PostAsync(url + "/" + Title, new StringContent(Words, Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.NotFound, lost.StatusCode);
    }

    private async Task SendFromIPhone()
    {
        _phone.Names[Bundle] = App;
        _phone.Names["com.example.plantbundle.other"] = Hidden;
        _phone.Throws = new PlantedException(Title + Words);
        _iphone.Start();
        await Until(() => _iphone.State == AncsState.Failed);
        _phone.Throws = null;
        _iphone.Wake();
        await Until(() => _iphone.State == AncsState.Ready);
        _apps.Set(Bundle, AncsRule.WithText);
        _phone.Add(new FakeIPhone.Note(Bundle, Title + "2", Words));
        _phone.Add(new FakeIPhone.Note("com.example.plantbundle.other", Hidden, Hidden));
        _phone.Add(new FakeIPhone.Note(Bundle, Title, $"{Hidden} Code 123456"));
        await Until(() => _inbox.View().ToJsonString().Contains(Title + "2", StringComparison.Ordinal) && _apps.List().Count == 2);
    }

    private static async Task Until(Func<bool> condition)
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (!condition())
        {
            Assert.True(watch.Elapsed < TimeSpan.FromSeconds(20));
            await Task.Delay(5);
        }
    }

    /* ---------------- where it could have gone ---------------- */

    /// <summary>The planted words in a text or in bytes: as they are, in UTF-16, and as base64 at any offset.</summary>
    private static string? Found(byte[] bytes, params string[] more)
    {
        foreach (var word in Planted.Concat(more))
        {
            var plain = Encoding.UTF8.GetBytes(word);
            foreach (var form in new[] { plain, Encoding.Unicode.GetBytes(word), Base64(plain, 0), Base64(plain, 1), Base64(plain, 2) })
                if (bytes.AsSpan().IndexOf(form) >= 0) return word;
        }
        return null;

        // The middle of the encoded word: independent of what stands before and after it.
        static byte[] Base64(byte[] word, int shift) => Encoding.ASCII.GetBytes(Convert.ToBase64String([.. new byte[shift], .. word])[4..^4]);
    }

    private static void Nowhere(string what, string text, params string[] more) => Assert.True(Found(Encoding.UTF8.GetBytes(text), more) is null, $"{Found(Encoding.UTF8.GetBytes(text), more)} in {what}");

    private string[] Files() => Directory.GetFiles(_dir, "*", SearchOption.AllDirectories);

    private static byte[] ReadShared(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        using var copy = new MemoryStream();
        file.CopyTo(copy);
        return copy.ToArray();
    }

    /// <summary>No file and no log line holds a planted word, nor which device sent it (a device knows its own id, so only here).</summary>
    private void NoFile()
    {
        foreach (var file in Files()) Assert.True(Found(ReadShared(file), DeviceId) is null, $"{Found(ReadShared(file), DeviceId)} in {Path.GetFileName(file)}");
        foreach (var line in _lines) Nowhere("the log line " + line, line, DeviceId);
    }

    [Fact]
    public void The_search_finds_what_is_there()
    {
        foreach (var word in Planted)
        {
            foreach (var bytes in new[]
            {
                Encoding.UTF8.GetBytes("x " + word), Encoding.Unicode.GetBytes("xy" + word),
                Encoding.ASCII.GetBytes(Convert.ToBase64String(Encoding.UTF8.GetBytes("a" + word + "z"))), Encoding.ASCII.GetBytes(Convert.ToBase64String(Encoding.UTF8.GetBytes("abc" + word))),
            }) Assert.NotNull(Found(bytes));
            File.WriteAllText(Path.Combine(_dir, "planted.txt"), word);
            Assert.Throws<Xunit.Sdk.TrueException>(NoFile);
        }
        File.Delete(Path.Combine(_dir, "planted.txt"));
        NoFile();
        // A line of an area that has used up its share long ago is not in the file, but it is searched.
        for (var i = 0; i < 2 * Log.AreaBudget; i++) Log.Info("notice-search", "line " + i);
        NoFile();
        Log.Info("notice-search", "from " + DeviceId);
        Assert.Throws<Xunit.Sdk.TrueException>(NoFile);
        _lines.Clear();
        NoFile();
        Assert.Null(Found("nothing of it"u8.ToArray()));
    }

    [Fact]
    public async Task Nothing_of_a_notification_reaches_disk_log_report_export_or_any_device()
    {
        await SendFromAndroid();
        await SendFromIPhone();
        // It is really there: the panel's own view has every word, from both phones.
        var view = _inbox.View();
        Assert.Equal(2, view["count"]!.GetValue<int>());
        foreach (var word in new[] { App, Title, Words }) Assert.Contains(word, view.ToJsonString(), StringComparison.Ordinal);
        // What must not be shown at all is not even here; the phone's own names for it are nowhere either.
        foreach (var word in new[] { Hidden, Bundle, Id, DeviceId }) Assert.DoesNotContain(word, view.ToJsonString(), StringComparison.Ordinal);

        _inbox.MarkRead();
        _inbox.Delete(view["items"]![0]!["id"]!.GetValue<string>());
        // EmberDeck's own entries go on beside it, on disk as always.
        _center.Add("own:1", "Medien", "Eigener Hinweis", "Text");

        // The state the host publishes, as the card reads it: under "phone", and as an event.
        var state = new JsonObject { ["time"] = "now", ["phone"] = PhoneState.Of(_inbox, PhoneState.Ready) };
        await Devices(state);
        await Report(state);
        var profiles = new ProfileStore(_dir);
        profiles.Save(Profile().ToJsonString());
        profiles.Save(Profile().ToJsonString());
        Nowhere("the kept notifications", JsonOptions.Node(_center.Read()).ToJsonString());
        Log.Error("task", new InvalidOperationException(Title + Words));

        // The errors along the way were really logged: the listeners' own and the phone's.
        await Until(() => new[] { "phone-inbox", "ancs", "task" }.All(area => _lines.Any(l => l.Contains($"\"area\":\"{area}\"", StringComparison.Ordinal))));
        Assert.Contains(Files(), f => Path.GetFileName(f).StartsWith("EmberDeck-Bericht-", StringComparison.Ordinal));
        NoFile();
        // And after everything ended.
        await _iphone.StopAsync();
        _devices.Remove(DeviceId);
        _notices.Sync();
        Assert.Equal(0, _inbox.View()["count"]!.GetValue<int>());
        NoFile();
    }

    /// <summary>All a phone or tablet can get, with every right and area there is and with fewer.</summary>
    private async Task Devices(JsonObject state)
    {
        foreach (var tier in Enum.GetValues<RemoteTier>())
        {
            var hub = Hub();
            var frames = new List<string>();
            var session = new RemoteSession("s-" + tier, Device(DeviceId, tier), (text, _) => { lock (frames) frames.Add(text); return Task.CompletedTask; }, _ => Task.CompletedTask);
            hub.Add(session);
            hub.PublishState((JsonObject)state.DeepClone());
            hub.PublishPatch(new JsonObject { ["phone"] = state["phone"]!.DeepClone() });
            foreach (var name in new[] { "phone", "notifications", "notices", "requests" }) hub.PublishEvent(name, state["phone"]);
            hub.PublishProfile(Profile());
            // Every command a device may name, for every widget of the dashboard.
            var table = Table(state);
            foreach (var name in RemoteCommandTable.Names)
                foreach (var args in new JsonObject[] { [], new() { ["widget"] = "w1" }, new() { ["widget"] = "w2" }, new() { ["key"] = "phone" } })
                    try { Nowhere(name, (await table.RunAsync(session, name, args))?.ToJsonString() ?? ""); }
                    catch (Exception ex) when (ex is not OutOfMemoryException and not Xunit.Sdk.XunitException) { Nowhere(name + "'s refusal", ex.Message); }
            hub.PublishState(new JsonObject { ["time"] = "last" });
            await Until(() => { lock (frames) return frames.Any(f => f.Contains("\"last\"", StringComparison.Ordinal)); });
            lock (frames)
            {
                Assert.True(frames.Count >= 2);
                foreach (var frame in frames) Nowhere("a frame for " + tier, frame);
            }
            hub.RemoveAll();
        }
        Nowhere("the server's refusals", JsonOptions.Node(_server.Refusals).ToJsonString());
    }

    /// <summary>The problem report over the same state, without the redactor that would hide a leak, and saved as a file.</summary>
    private async Task Report(JsonObject state)
    {
        var sources = new ReportSources
        {
            Base = (log, since) => DiagnosticReport.Build((JsonObject)state.DeepClone(), Profile(), log, new { version = "0.36.0" }, ReportCanaries.SystemFacts(), since,
                RemoteDiagnostics.Collect(() => throw new InvalidOperationException(Title + Words), Profile(), () => _server.Refusals)),
            Crash = () => throw new InvalidOperationException(Title + Words),
            Perf = _ => Task.FromResult(new PerfFacts(3.2, 180, 150, 1200, 50, 40, 5, 400, 125, "shown")),
            Checks = (_, _, _) => Task.FromResult(new JsonObject()),
        };
        var now = DateTimeOffset.Now;
        foreach (var english in new[] { false, true })
        {
            var collected = await ProblemReport.CollectAsync(ReportRequest.Quick, sources, now, CancellationToken.None);
            var report = ReportText.Build(collected, ReportRequest.Quick, ReportRedactor.None, english, now, ReportId.New(now));
            Nowhere("the report", report.Text);
            Nowhere("its summary", report.Summary);
            ReportFiles.Write(report);
        }
    }

    [Fact]
    public void Only_these_files_know_the_inbox_and_none_of_them_can_write()
    {
        // Whoever adds a reader of the inbox looks here first: what comes out of it is for the panel alone.
        var host = Path.Combine(Repository.Root, "src", "EmberDeck");
        var knows = Directory.EnumerateFiles(host, "*.cs", SearchOption.AllDirectories).Where(f => !f.Contains(@"\obj\", StringComparison.Ordinal) && !f.Contains(@"\bin\", StringComparison.Ordinal))
            .Where(f => CodeOnly(f).Contains("PhoneInbox", StringComparison.Ordinal)).ToArray();
        Assert.Equal(["AncsService.cs", "AncsShown.cs", "MainWindow.Phone.cs", "PhoneInbox.cs", "PhoneState.cs", "RemoteNotices.cs"], knows.Select(Path.GetFileName).Order(StringComparer.Ordinal));
        foreach (var file in knows.Concat(Directory.EnumerateFiles(Path.Combine(host, "Services", "Ancs"), "*.cs")).Append(Path.Combine(host, "Services", "PhoneText.cs"))
                     .Concat(new[] { "RemoteNotifyMessage.cs", "RemoteNotifyCrypto.cs", "RemoteServer.Notify.cs" }.Select(f => Path.Combine(host, "Services", "Remote", f))).Distinct())
        {
            var code = CodeOnly(file);
            foreach (var way in new[] { "File.", "AtomicFile", "FileStream", "StreamWriter", "Registry", "JsonSerializer", "Breadcrumbs", "Console.", "Debug.Write", "Trace.", "Clipboard", "HttpClient" })
                Assert.False(code.Contains(way, StringComparison.Ordinal), $"{way} in {Path.GetFileName(file)}");
            // Log lines name an area and the error, never a third value; the endpoint adds the error's type.
            foreach (var line in code.Split('\n').Where(l => l.Contains("Log.", StringComparison.Ordinal)))
                if (line.Trim() != """Log.Info(Area, "app notify: " + ex.GetType().Name);""") Assert.Matches("""Log\.(Error|Warn|Swallow)\("[a-z-]+", ex\);""", line);
        }

        static string CodeOnly(string file) => string.Join('\n', File.ReadAllLines(file).Where(l => !l.TrimStart().StartsWith("//", StringComparison.Ordinal)));
    }
}

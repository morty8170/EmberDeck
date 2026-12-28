using System.Net;
using System.Net.Http;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class SafetyTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.Tests." + Guid.NewGuid().ToString("N"));
    private RequestBroker Broker() => new(_directory);
    [Fact]
    public async Task ReplyCannotCrossSessionOrConnectionAndCanOnlyBeSentOnce()
    {
        var broker = Broker(); var sent = 0;
        var key = broker.Add("Codex", "connection-a", "session-a", "project", "approval", new JsonObject(), ["accept", "decline"], _ => { sent++; return Task.CompletedTask; });
        await Assert.ThrowsAsync<InvalidOperationException>(() => broker.AnswerAsync(key, "session-b", "connection-a", new JsonObject { ["choice"] = "accept" }));
        await Assert.ThrowsAsync<InvalidOperationException>(() => broker.AnswerAsync(key, "session-a", "connection-b", new JsonObject { ["choice"] = "accept" }));
        Assert.Equal(0, sent);
        await broker.AnswerAsync(key, "session-a", "connection-a", new JsonObject { ["choice"] = "accept" });
        await Assert.ThrowsAsync<InvalidOperationException>(() => broker.AnswerAsync(key, "session-a", "connection-a", new JsonObject { ["choice"] = "accept" }));
        Assert.Equal(1, sent);
    }
    [Fact]
    public async Task UnsupportedApprovalOptionNeverReachesAgent()
    {
        var broker = Broker(); var sent = false;
        var key = broker.Add("Claude Code", "c", "s", "p", "approval", new JsonObject(), ["accept", "decline"], _ => { sent = true; return Task.CompletedTask; });
        await Assert.ThrowsAsync<InvalidDataException>(() => broker.AnswerAsync(key, "s", "c", new JsonObject { ["choice"] = "acceptForSession" }));
        Assert.False(sent); Assert.Single(broker.Read());
    }
    [Fact]
    public async Task AWithdrawnRequestGoesAndARestartPreservesOnlyInactiveOnes()
    {
        var broker = Broker(); var sent = false;
        var key = broker.Add("Codex", "c", "s", "p", "approval", new JsonObject(), ["accept"], _ => { sent = true; return Task.CompletedTask; });
        // After a restart nobody can say what became of it: listed for a while, never answerable.
        var restarted = Broker(); Assert.True(Assert.Single(restarted.Read()).Stale);
        // The agent no longer waits: nothing is left to see or to tap.
        broker.Invalidate("c"); Assert.Empty(broker.Read());
        await Assert.ThrowsAsync<InvalidOperationException>(() => broker.AnswerAsync(key, "s", "c", new JsonObject { ["choice"] = "accept" })); Assert.False(sent);
    }
    [Fact]
    public async Task ConcurrentDuplicateAnswersExecuteExactlyOnce()
    {
        var broker = Broker(); var sent = 0;
        var key = broker.Add("Codex", "c", "s", "p", "approval", new JsonObject(), ["accept"], _ => { Interlocked.Increment(ref sent); return Task.CompletedTask; });
        var tasks = Enumerable.Range(0, 20).Select(async _ => { try { await broker.AnswerAsync(key, "s", "c", new JsonObject { ["choice"] = "accept" }); return true; } catch (InvalidOperationException) { return false; } });
        var results = await Task.WhenAll(tasks); Assert.Single(results, x => x); Assert.Equal(1, sent);
    }
    [Fact]
    public async Task FailedResponseIsNeverRetriedAutomatically()
    {
        var broker = Broker(); var attempts = 0;
        var key = broker.Add("Codex", "c", "s", "p", "approval", new JsonObject(), ["accept"], _ => { attempts++; throw new IOException(); });
        await Assert.ThrowsAsync<IOException>(() => broker.AnswerAsync(key, "s", "c", new JsonObject { ["choice"] = "accept" })); Assert.Equal(1, attempts); Assert.True(Assert.Single(broker.Read()).Stale);
    }
    [Fact]
    public void CorruptedProfileFallsBackToPreviousAtomicBackup()
    {
        var store = new ProfileStore(_directory); store.Save("{\"version\":1,\"layouts\":{},\"name\":\"first\"}"); store.Save("{\"version\":1,\"layouts\":{},\"name\":\"second\"}");
        File.WriteAllText(Path.Combine(_directory, "profile.json"), "broken"); Assert.Equal("first", store.Read()?["name"]?.GetValue<string>());
    }
    [Theory]
    [InlineData("https://ha.example.org", "wss://ha.example.org/api/websocket")]
    [InlineData("http://192.168.1.20:8123", "ws://192.168.1.20:8123/api/websocket")]
    [InlineData("http://100.100.1.2:8123", "ws://100.100.1.2:8123/api/websocket")]
    public void HaUsesOnlyConfiguredHost(string url, string expected) => Assert.Equal(expected, HomeAssistantService.ValidateUrl(url).AbsoluteUri);
    [Theory]
    [InlineData("http://example.org")]
    [InlineData("https://user:password@ha.example.org")] // trufflehog:ignore – artificial credentials; the test proves such URLs are rejected
    [InlineData("file:///C:/Windows")]
    [InlineData("https://ha.example.org?token=secret")]
    public void HaRejectsUnsafeUrls(string url) => Assert.Throws<InvalidDataException>(() => HomeAssistantService.ValidateUrl(url));
    [Theory]
    [InlineData("{}")]
    [InlineData("{\"version\":\"1\",\"layouts\":{}}")]
    [InlineData("{\"version\":2,\"layouts\":{}}")]
    [InlineData("[]")]
    public void UnknownProfileFormatsAreRejected(string json) => Assert.Throws<InvalidDataException>(() => ProfileStore.Validate(json));
    [Fact]
    public async Task CompletingOneSessionDoesNotInvalidateAnotherSessionsRequest()
    {
        var broker=Broker();var sent=false;
        broker.Add("Codex","c","a","p","approval",new JsonObject(),["accept"],_=>Task.CompletedTask);
        var key=broker.Add("Codex","c","b","p","approval",new JsonObject(),["accept"],_=>{sent=true;return Task.CompletedTask;});
        broker.Invalidate("c","a");
        await broker.AnswerAsync(key,"b","c",new JsonObject{["choice"]="accept"});
        Assert.True(sent);Assert.Empty(broker.Read());
    }
    [Fact]
    public void FileApprovalRequiresExactAffectedPaths()
    {
        Assert.DoesNotContain("accept",CodexAdapter.FileApprovalChoices(null));
        Assert.DoesNotContain("accept",CodexAdapter.FileApprovalChoices(new JsonArray(new JsonObject{["diff"]="unknown"})));
        Assert.Contains("accept",CodexAdapter.FileApprovalChoices(new JsonArray(new JsonObject{["path"]="C:\\project\\file.txt",["diff"]="real diff"})));
    }
    [Theory]
    [InlineData("script","",true)]
    [InlineData("hotkey","",true)]
    [InlineData("app","-Command Remove-Item example",true)]
    [InlineData("app","",false)]
    public void ScriptCommandsCannotBypassReviewByUsingAppType(string type,string arguments,bool expected)=>Assert.Equal(expected,Asks(new JsonObject{["type"]=type,["target"]=type=="hotkey"?"CTRL+T":@"C:\Tools\tool.exe",["arguments"]=arguments}));
    /// <summary>Whether a tap on the PC asks before this runs (at least once for this content).</summary>
    private static bool Asks(JsonObject action) => EmberDeck.Services.Steps.StepEntry.Parse(action).Asks != EmberDeck.Services.Steps.StepAsk.Never;
    [Theory]
    [InlineData(@"\\attacker.example\share\tool.exe")]
    [InlineData(@"//attacker.example/share/tool.exe")]
    [InlineData(@"\\?\C:\Windows\System32\cmd.exe")]
    [InlineData(@"\\.\pipe\example")]
    [InlineData("tool.exe")]
    [InlineData(@"C:tool.exe")]
    [InlineData(@"/\attacker.example\share\tool.exe")]
    [InlineData(@"\/attacker.example\share\tool.exe")]
    [InlineData(@"\??\UNC\attacker.example\share\tool.exe")]
    [InlineData(@"\??\C:\Windows\System32\cmd.exe")]
    [InlineData(@"\Windows\System32\cmd.exe")]
    [InlineData("")]
    public void ProgramsRunOnlyFromFullPathsOnADrive(string path) => Assert.Throws<InvalidDataException>(() => LauncherService.RequireDrivePath(path, "Programm"));
    [Fact]
    public void LocalProgramPathIsAccepted() => LauncherService.RequireDrivePath(Path.Combine(Environment.SystemDirectory, "notepad.exe"), "Programm");
    [Theory]
    [InlineData("guide-ha", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.md#home-assistant")]
    [InlineData("guide-ha-de", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.de.md#home-assistant")]
    [InlineData("guide-discord", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.md#discord")]
    [InlineData("guide-discord-de", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.de.md#discord")]
    [InlineData("discord-portal", "https://discord.com/developers/applications")]
    [InlineData("guide-steamgriddb", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.md#games-and-fps")]
    [InlineData("guide-steamgriddb-de", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.de.md#steamgriddb-spielcover")]
    [InlineData("steamgriddb-api", "https://www.steamgriddb.com/profile/preferences/api")]
    [InlineData("community", "https://discord.gg/pysEp7V2RD")]
    [InlineData("doc:troubleshooting.md#reporting-a-problem", "https://github.com/morty8170/EmberDeck/blob/main/docs/troubleshooting.md#reporting-a-problem")]
    [InlineData("doc:integrations.md", "https://github.com/morty8170/EmberDeck/blob/main/docs/integrations.md")]
    public void InterfaceOpensOnlyFixedWebPages(string name, string url) => Assert.Equal(url, LauncherService.WebTarget(name));
    [Theory]
    [InlineData("https://attacker.example/")]
    [InlineData("guide-ha#x")]
    [InlineData("doc:../SECURITY.md")]
    [InlineData("doc:troubleshooting.md#a b")]
    [InlineData("doc:troubleshooting.md?x=1")]
    [InlineData("doc:https://attacker.example/troubleshooting.md")]
    [InlineData("doc:PRIVACY.md")]
    [InlineData("discord")]
    [InlineData("")]
    public void UnknownWebTargetsAreNotOpened(string name) => Assert.Null(LauncherService.WebTarget(name));
    [Fact]
    public async Task NetworkProgramIsRefusedBeforeAnyFileAccess()
    {
        // The path check comes before File.Exists, so Windows never contacts (and authenticates to) the host.
        var action = new JsonObject { ["type"] = "app", ["target"] = @"\\emberdeck-test.invalid\share\tool.exe" };
        var error = await Assert.ThrowsAsync<InvalidDataException>(() => TestSteps.RunAsync(action));
        Assert.Contains("Netzwerkadressen", error.Message);
        var start = new JsonObject { ["type"] = "app", ["target"] = Path.Combine(Environment.SystemDirectory, "notepad.exe"), ["workingDirectory"] = @"\\emberdeck-test.invalid\share", ["confirm"] = false };
        Assert.True(Asks(start));
    }
    [Theory]
    [InlineData(@"C:\Tools\tool.exe", null, false)]
    [InlineData(@"C:\Tools\tool.exe", @"C:\Tools", false)]
    [InlineData(@"C:\Tools\tool.exe", @"C:\Tools\", false)]
    [InlineData(@"C:\Tools\tool.exe", @"C:\Users\Public\Downloads", true)]
    public void ForeignStartFolderNeedsConfirmation(string target, string? workingDirectory, bool expected)
    {
        var action = new JsonObject { ["type"] = "app", ["target"] = target };
        if (workingDirectory != null) action["workingDirectory"] = workingDirectory;
        Assert.Equal(expected, Asks(action));
    }
    [Theory]
    [InlineData(@"\\server.example\share", true)]
    [InlineData(@"/\server.example\share", true)]
    [InlineData(@"C:\Users\Public\Documents", false)]
    public void NetworkFoldersNeedConfirmation(string target, bool expected) => Assert.Equal(expected, Asks(new JsonObject { ["type"] = "folder", ["target"] = target }));
    [Theory]
    [InlineData("https://cdn.discordapp.com/avatars/1/a.png", true)]
    [InlineData("https://discordapp.com/a.png", true)]
    [InlineData("https://evildiscordapp.com/a.png", false)]
    [InlineData("https://cdn.discordapp.com.evil.example/a.png", false)]
    [InlineData("http://cdn.discordapp.com/a.png", false)]
    [InlineData("https://cdn.discordapp.com:8443/a.png", false)]
    [InlineData("https://user@cdn.discordapp.com/a.png", false)]
    public void DiscordIconsComeOnlyFromDiscordsCdn(string url, bool expected) => Assert.Equal(expected, DiscordConnection.IsDiscordCdn(new Uri(url)));
    public void Dispose() { if (Directory.Exists(_directory)) Directory.Delete(_directory, true); }
}

/// <summary>SSRF protection of the online integrations: private, loopback and link-local addresses (all artificial) must be refused.</summary>
public sealed class SafeHttpTests
{
    [Theory]
    [InlineData("8.8.8.8", true)]
    [InlineData("2a00:1450:4001:80b::200e", true)]
    [InlineData("127.0.0.1", false)]
    [InlineData("10.0.0.5", false)]
    [InlineData("172.20.1.1", false)]
    [InlineData("192.168.178.1", false)]
    [InlineData("169.254.10.10", false)]
    [InlineData("100.64.0.1", false)]
    [InlineData("::1", false)]
    [InlineData("fe80::1", false)]
    [InlineData("fd12:3456::1", false)]
    [InlineData("::ffff:192.168.1.1", false)]
    // IPv6 forms with an IPv4 address inside are judged by that address.
    [InlineData("64:ff9b::c0a8:101", false)]      // NAT64 -> 192.168.1.1
    [InlineData("64:ff9b::7f00:1", false)]        // NAT64 -> 127.0.0.1
    [InlineData("64:ff9b::808:808", true)]        // NAT64 -> 8.8.8.8
    [InlineData("64:ff9b:1::808:808", false)]     // local-use NAT64 prefix
    [InlineData("2002:c0a8:101::1", false)]       // 6to4 -> 192.168.1.1
    [InlineData("2002:808:808::1", true)]         // 6to4 -> 8.8.8.8
    [InlineData("::192.168.1.1", false)]          // IPv4-compatible
    [InlineData("::8.8.8.8", true)]
    [InlineData("2001:0:4136:e378::1", false)]    // Teredo
    [InlineData("100::1", false)]                 // discard prefix
    public void OnlyInternetAddressesArePublic(string address, bool expected) => Assert.Equal(expected, SafeHttp.IsPublic(IPAddress.Parse(address)));

    /// <summary>A stand-in proxy on 127.0.0.1 that records the first request line and refuses the tunnel.</summary>
    private static (System.Net.Sockets.TcpListener Listener, Task<string?> FirstLine) FakeProxy()
    {
        var listener = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        async Task<string?> Serve()
        {
            using var client = await listener.AcceptTcpClientAsync();
            var stream = client.GetStream();
            var reader = new StreamReader(stream);
            var line = await reader.ReadLineAsync();
            while (!string.IsNullOrEmpty(await reader.ReadLineAsync())) { }
            var refuse = System.Text.Encoding.ASCII.GetBytes("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n");
            await stream.WriteAsync(refuse);
            return line;
        }
        return (listener, Serve());
    }

    private static HttpClient ThroughProxy(int port)
    {
        var handler = new System.Net.Http.SocketsHttpHandler { Proxy = new WebProxy($"http://127.0.0.1:{port}"), UseProxy = true, ConnectTimeout = TimeSpan.FromSeconds(5) };
        SafeHttp.GuardPublic(handler);
        return new HttpClient(handler) { Timeout = TimeSpan.FromSeconds(10) };
    }

    [Fact]
    public async Task ALocalSystemProxyIsUsedForPublicTargets()
    {
        // Before, the guard checked the proxy's own address (127.0.0.1) and refused every request behind a local proxy.
        var (listener, firstLine) = FakeProxy();
        try
        {
            using var http = ThroughProxy(((IPEndPoint)listener.LocalEndpoint).Port);
            await Assert.ThrowsAnyAsync<HttpRequestException>(() => http.GetAsync("https://example.com/"));
            Assert.Equal("CONNECT example.com:443 HTTP/1.1", await firstLine.WaitAsync(TimeSpan.FromSeconds(10)));
        }
        finally { listener.Stop(); }
    }

    [Fact]
    public async Task TheNextAddressIsTriedWhenOneDoesNotAnswer()
    {
        // Before, only the first address counted: an IPv6 address that leads nowhere, or a proxy that listens on one of
        // the two addresses of "localhost", ended every connection.
        var listener = new System.Net.Sockets.TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            var port = ((IPEndPoint)listener.LocalEndpoint).Port;
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(15));
            await using (var stream = await SafeHttp.ConnectAsync([IPAddress.IPv6Loopback, IPAddress.Loopback], port, limit.Token)) Assert.True(stream.CanWrite);
            await Assert.ThrowsAsync<System.Net.Sockets.SocketException>(() => SafeHttp.ConnectAsync([IPAddress.IPv6Loopback], port, limit.Token));
            using var stopped = new CancellationTokenSource();
            stopped.Cancel();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => SafeHttp.ConnectAsync([IPAddress.IPv6Loopback, IPAddress.Loopback], port, stopped.Token));
        }
        finally { listener.Stop(); }
    }

    [Theory]
    [InlineData("https://192.168.1.10/")]
    [InlineData("https://nas/")]
    [InlineData("https://router.local/")]
    public async Task LocalTargetsAreRefusedAlsoThroughAProxy(string url)
    {
        var (listener, firstLine) = FakeProxy();
        try
        {
            using var http = ThroughProxy(((IPEndPoint)listener.LocalEndpoint).Port);
            var error = await Assert.ThrowsAnyAsync<HttpRequestException>(() => http.GetAsync(url));
            Assert.Contains("lokalen Netz", error.ToString());
            Assert.False(firstLine.IsCompleted, "the proxy must not have been asked");
        }
        finally { listener.Stop(); }
    }

    [Fact]
    public void WithoutAProxyTheTargetItselfIsChecked()
    {
        var handler = new System.Net.Http.SocketsHttpHandler { UseProxy = false };
        Assert.False(SafeHttp.ThroughProxy(handler, new Uri("https://example.com/"), new DnsEndPoint("example.com", 443)));
        var proxied = new System.Net.Http.SocketsHttpHandler { Proxy = new WebProxy("http://127.0.0.1:3128"), UseProxy = true };
        Assert.True(SafeHttp.ThroughProxy(proxied, new Uri("https://example.com/"), new DnsEndPoint("127.0.0.1", 3128)));
        // A connection to the target itself (not to the configured proxy) is checked as usual.
        Assert.False(SafeHttp.ThroughProxy(proxied, new Uri("https://example.com/"), new DnsEndPoint("example.com", 443)));
    }

    [Fact]
    public void LocalHostNamesAreRecognised()
    {
        Assert.True(SafeHttp.LooksLocal(new Uri("http://homeassistant.local:8123/feed")));
        Assert.True(SafeHttp.LooksLocal(new Uri("http://nas/rss")));
        Assert.True(SafeHttp.LooksLocal(new Uri("http://192.168.1.20/rss")));
        Assert.True(SafeHttp.LooksLocal(new Uri("http://reader.home.arpa/rss")));
        Assert.False(SafeHttp.LooksLocal(new Uri("https://example.com/rss")));
        Assert.False(SafeHttp.LooksLocal(new Uri("https://home.arpa.example.com/rss")));
    }

    [Fact]
    public async Task OversizedAnswersAreRefused()
    {
        using var content = new ByteArrayContent(new byte[2048]);
        await Assert.ThrowsAsync<InvalidDataException>(() => SafeHttp.ReadLimitedAsync(content, 1024));
    }
}

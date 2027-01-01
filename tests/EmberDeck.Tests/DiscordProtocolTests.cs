using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.IO.Pipes;
using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Discord's local protocol without Discord: frames on a stream (message, close with reason, ping) and the
/// whole connection against a fake Discord pipe of this account (handshake, refusal, ping, reconnect, token expiry).
/// The token endpoint is simulated; no request leaves the PC and no real credential is read.</summary>
public sealed class DiscordProtocolTests
{
    private const string ClientId = "123456789012345678";

    private static FakeScope Scope(FakeHttp http)
    {
        var scope = new FakeScope(http);
        scope.Secrets["discord-id"] = ClientId;
        scope.Secrets["discord-secret"] = "secret-of-the-test-app";
        return scope;
    }

    private static FakeHttp Token(int seconds = 3600, HttpStatusCode status = HttpStatusCode.OK) =>
        new(_ => Task.FromResult(status == HttpStatusCode.OK ? FakeHttp.Json(new { access_token = "token-of-the-test", expires_in = seconds }) : FakeHttp.Json(new { error = "invalid_client" }, status)));

    /* ---------------- frames on a stream ---------------- */

    [Fact]
    public async Task FramesAreReadAndAPingIsAnsweredOnTheSameStream()
    {
        using var discord = new DiscordConnection();
        var stream = new Duplex(Frame(1, """{"cmd":"DISPATCH","evt":"READY","data":{"v":1}}"""));
        Assert.Equal("READY", (await discord.FrameAsync(stream, CancellationToken.None))?["evt"]?.GetValue<string>());

        stream = new Duplex(Frame(3, """{"ping":7}"""));
        Assert.Null(await discord.FrameAsync(stream, CancellationToken.None));
        var (operation, body) = Read(stream.Written.ToArray());
        Assert.Equal(4u, operation);
        Assert.Equal(7, body!["ping"]!.GetValue<int>());

        // Unknown operations are skipped, not parsed.
        Assert.Null(await discord.FrameAsync(new Duplex(Frame(9, "not json")), CancellationToken.None));
    }

    [Fact]
    public async Task ACloseFrameCarriesDiscordsReason()
    {
        using var discord = new DiscordConnection();
        var refused = await Assert.ThrowsAsync<InvalidDataException>(() => discord.FrameAsync(new Duplex(Frame(2, """{"code":4003,"message":"Invalid token"}""")), CancellationToken.None));
        Assert.StartsWith("Discord lehnt den gespeicherten Zugang ab", refused.Message);
        await Assert.ThrowsAsync<IOException>(() => discord.FrameAsync(new Duplex(Frame(2, """{"code":1000}""")), CancellationToken.None));
        // A length beyond the limit is refused before anything is allocated.
        var header = new byte[8];
        BinaryPrimitives.WriteUInt32LittleEndian(header, 1);
        BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(4), 50_000_000);
        await Assert.ThrowsAsync<InvalidDataException>(() => discord.FrameAsync(new Duplex(header), CancellationToken.None));
    }

    /* ---------------- the connection ---------------- */

    [Fact]
    public async Task WithoutDiscordNoTokenIsRequested()
    {
        var http = Token();
        using var scope = Scope(http);
        var now = new DateTimeOffset(2026, 12, 22, 20, 0, 0, TimeSpan.Zero);
        using var discord = new DiscordConnection { PipePrefix = "emberdeck-test-discord-" + Guid.NewGuid().ToString("N") + "-", Clock = () => now };
        var state = await discord.ReadAsync();
        Assert.False(state["ready"]!.GetValue<bool>());
        Assert.Equal(0, http.Count("discord.com"));
        // Discord closed is no refusal: the next attempt follows after the usual 30 seconds.
        Assert.Equal(0, discord.Refusals);
        Assert.InRange(discord.RetryAt - now, TimeSpan.FromSeconds(25), TimeSpan.FromSeconds(30));
    }

    [Fact]
    public async Task ConnectsSignsInAndAnswersPings()
    {
        var http = Token();
        using var scope = Scope(http);
        await using var fake = new FakeDiscord { PingFirst = true };
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        var state = await discord.ReadAsync();
        Assert.True(state["ready"]!.GetValue<bool>(), state["message"]?.ToString());
        Assert.Equal("tester", state["user"]!["username"]!.GetValue<string>());
        Assert.Equal(ClientId, fake.Handshakes.Single()["client_id"]!.GetValue<string>());
        Assert.Equal(1, fake.Pong?["ping"]?.GetValue<int>());
        // The token goes only to Discord's own pipe, after the handshake.
        Assert.Equal("token-of-the-test", fake.Received.First(c => c["cmd"]!.GetValue<string>() == "AUTHENTICATE")["args"]!["access_token"]!.GetValue<string>());
        Assert.Equal(1, http.Count("discord.com/api/oauth2/token"));
    }

    [Fact]
    public async Task ARefusedHandshakeKeepsDiscordsReasonAndAsksForNoToken()
    {
        var http = Token();
        using var scope = Scope(http);
        await using var fake = new FakeDiscord { HandshakeError = new JsonObject { ["code"] = 4007, ["message"] = "Invalid client ID" } };
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        var state = await discord.ReadAsync();
        Assert.StartsWith("Discord kennt diese Client-ID nicht.", state["message"]!.GetValue<string>());
        Assert.Equal(0, http.Count("discord.com"));
        Assert.Equal(1, discord.Refusals);
    }

    [Fact]
    public async Task AClosedPipeNamesTheReason()
    {
        using var scope = Scope(Token());
        await using var fake = new FakeDiscord { CloseInstead = new JsonObject { ["code"] = 4000, ["message"] = "Invalid Client ID" } };
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.StartsWith("Discord kennt diese Client-ID nicht.", (await discord.ReadAsync())["message"]!.GetValue<string>());
    }

    [Fact]
    public async Task ARefusedApplicationWaitsLongerAndSavingAgainStartsOver()
    {
        var http = Token(status: HttpStatusCode.Unauthorized);
        using var scope = Scope(http);
        await using var fake = new FakeDiscord();
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.Equal("Discord hat die Anwendung abgelehnt. Client-ID und Secret in den Einstellungen prüfen.", (await discord.ReadAsync())["message"]!.GetValue<string>());
        Assert.Equal(1, discord.Refusals);
        await discord.ReadAsync(); // within the wait: nothing is asked
        Assert.Equal(1, http.Count("oauth2/token"));

        await discord.ConfigureAsync(new JsonObject { ["clientId"] = ClientId, ["clientSecret"] = "another-secret-value" });
        Assert.Equal(0, discord.Refusals);
        await discord.ReadAsync(); // saved again: tried at once
        Assert.Equal(2, http.Count("oauth2/token"));

        Assert.Equal(TimeSpan.FromSeconds(30), DiscordConnection.RetryDelay(0, 0.5));
        Assert.Equal(TimeSpan.FromSeconds(30), DiscordConnection.RetryDelay(1, 0.5));
        Assert.Equal(TimeSpan.FromSeconds(60), DiscordConnection.RetryDelay(2, 0));
        Assert.Equal(TimeSpan.FromSeconds(48), DiscordConnection.RetryDelay(2, 1));
        Assert.Equal(TimeSpan.FromMinutes(10), DiscordConnection.RetryDelay(9, 0));
        Assert.Equal(TimeSpan.FromMinutes(8), DiscordConnection.RetryDelay(50, 1));
    }

    [Theory]
    [InlineData(3600, 1)] // a valid token is used again after a reconnect
    [InlineData(30, 2)]   // a token that expires within a minute is renewed first
    public async Task AReconnectRenewsOnlyAnExpiringToken(int seconds, int requests)
    {
        var http = Token(seconds);
        using var scope = Scope(http);
        await using var fake = new FakeDiscord();
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.True((await discord.ReadAsync())["ready"]!.GetValue<bool>());
        fake.Drop();
        await FakeScope.Until(() => !discord.Connected);
        Assert.True((await discord.ReadAsync())["ready"]!.GetValue<bool>());
        Assert.Equal(2, fake.Connections);
        Assert.Equal(requests, http.Count("oauth2/token"));
    }

    /// <summary>Each token request gets a new token: "token-1", "token-2", …</summary>
    private static FakeHttp Tokens()
    {
        int issued = 0;
        return new(_ => Task.FromResult(FakeHttp.Json(new { access_token = "token-" + Interlocked.Increment(ref issued), expires_in = 3600 })));
    }

    // Bug report (0.27.0): Discord refused the kept token after a while and the widget showed the account hint until
    // EmberDeck was restarted, because every retry sent the same refused token.
    [Theory]
    [InlineData(false, 4009)] // AUTHENTICATE answered with ERROR "invalid token"
    [InlineData(false, 4010)] // … or "invalid user"
    [InlineData(true, 4003)]  // the pipe closed with "token revoked"
    public async Task ARevokedTokenIsReplacedByAFreshOneWithoutTheAccountHint(bool close, int code)
    {
        var http = Tokens();
        using var scope = Scope(http);
        await using var fake = new FakeDiscord();
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.True((await discord.ReadAsync())["ready"]!.GetValue<bool>());

        // Discord now refuses the first token; the connection drops (Discord restarts, the PC wakes up …).
        fake.CloseOnRefusal = close;
        fake.RefuseToken = token => token == "token-1" ? new JsonObject { ["code"] = code, ["message"] = "refused" } : null;
        fake.Drop();
        await FakeScope.Until(() => !discord.Connected);

        var state = await discord.ReadAsync();
        Assert.True(state["ready"]!.GetValue<bool>(), state["message"]?.ToString());
        Assert.Equal(0, discord.Refusals);
        Assert.Equal(2, http.Count("oauth2/token"));
        var tokens = fake.Received.Where(c => c["cmd"]!.GetValue<string>() == "AUTHENTICATE").Select(c => c["args"]!["access_token"]!.GetValue<string>()).ToArray();
        Assert.Equal(["token-1", "token-1", "token-2"], tokens);
    }

    // Found on a busy PC (0.37.0): the connection before ended only after the new one had asked its first question, and took that
    // question with it. Discord then counted as unreachable for 30 seconds although it had just answered.
    [Fact]
    public async Task AConnectionThatEndsLateDoesNotTakeTheQuestionsOfTheNextOneWithIt()
    {
        using var scope = Scope(Tokens());
        await using var fake = new FakeDiscord();
        var now = new DateTimeOffset(2027, 1, 1, 12, 0, 0, TimeSpan.Zero);
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix, Clock = () => now };
        Assert.True((await discord.ReadAsync())["ready"]!.GetValue<bool>());

        // The reader of the first connection is held up in an event, so it does not notice yet that Discord is gone.
        using var late = new ManualResetEventSlim();
        using var ended = new ManualResetEventSlim();
        int told = 0;
        discord.VoiceChanged += () => { if (Interlocked.Increment(ref told) == 1) late.Wait(Hang.Limit); else ended.Set(); };
        await fake.SendAsync("VOICE_SETTINGS_UPDATE", new { });
        await FakeScope.Until(() => Volatile.Read(ref told) == 1);
        fake.Drop();
        Assert.False((await discord.ReadAsync())["ready"]!.GetValue<bool>());

        // It ends while the next connection waits for the answer to its sign-in.
        var inTime = false;
        fake.RefuseToken = _ => { late.Set(); inTime = ended.Wait(Hang.Limit); return null; };
        now += TimeSpan.FromMinutes(1);
        var state = await discord.ReadAsync();
        Assert.True(inTime);
        Assert.True(state["ready"]!.GetValue<bool>(), state["message"]?.ToString());
    }

    [Fact]
    public async Task AFreshTokenThatIsRefusedTooShowsTheAccountHintAndIsNotSentAgain()
    {
        var http = Tokens();
        using var scope = Scope(http);
        await using var fake = new FakeDiscord { RefuseToken = _ => new JsonObject { ["code"] = 4010, ["message"] = "Invalid user" } };
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.StartsWith("Discord lehnt den gespeicherten Zugang ab", (await discord.ReadAsync())["message"]!.GetValue<string>());
        // Fresh already: no second attempt right away, the usual wait for a refusal instead.
        Assert.Equal(1, http.Count("oauth2/token"));
        Assert.Equal(1, discord.Refusals);

        // A tap on the widget connects at once (no wait): with a new token, never the refused one.
        await Assert.ThrowsAnyAsync<InvalidDataException>(() => discord.ActionAsync(new JsonObject { ["action"] = "servers" }));
        var tokens = fake.Received.Where(c => c["cmd"]!.GetValue<string>() == "AUTHENTICATE").Select(c => c["args"]!["access_token"]!.GetValue<string>()).ToArray();
        Assert.Equal(["token-1", "token-2"], tokens);
    }

    [Theory]
    [InlineData(4006, "Discord verweigert die Berechtigung.")]
    [InlineData(1000, "Discord hat die Aktion abgelehnt.")]
    public async Task WhatDiscordRefusesIsSaidInWordsThePersonReads(int code, string starts)
    {
        using var scope = Scope(Token());
        await using var fake = new FakeDiscord { Refuse = command => command == "SELECT_VOICE_CHANNEL" ? new JsonObject { ["code"] = code, ["message"] = "refused" } : null };
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        var refused = await Assert.ThrowsAnyAsync<InvalidDataException>(() => discord.ActionAsync(new JsonObject { ["action"] = "join", ["id"] = "900" }));
        Assert.StartsWith(starts, refused.Message);
        // Not "Das hat nicht geklappt" with a number.
        Assert.Equal(refused.Message, CommandErrors.Describe(refused, "discord.action"));
    }

    /* ---------------- the time of a call ---------------- */

    [Fact]
    public async Task ACallsTimeCountsFromTheMomentDiscordReportsItAndNotFromTheFirstLook()
    {
        using var scope = Scope(Token());
        await using var fake = new FakeDiscord();
        var now = new DateTimeOffset(2026, 12, 22, 20, 0, 0, TimeSpan.Zero);
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix, Clock = () => now };
        var changed = new SemaphoreSlim(0);
        discord.VoiceChanged += () => changed.Release();
        Assert.Null((await discord.ReadAsync())["voice"]);

        // The person joins; nothing shows Discord for a quarter of an hour, then somebody looks.
        fake.Voice = new JsonObject { ["id"] = "900", ["name"] = "Lounge" };
        await fake.SendAsync("VOICE_CHANNEL_SELECT", new { channel_id = "900" });
        Assert.True(await changed.WaitAsync(Hang.Limit));
        var joined = now;
        now = now.AddMinutes(15);
        Assert.Equal(joined, (await discord.ReadAsync())["voice"]!["since"]!.GetValue<DateTimeOffset>());

        // Another channel is another call; the same one again after a short break is not.
        now = now.AddMinutes(1); var second = now;
        fake.Voice = new JsonObject { ["id"] = "901" };
        Assert.Equal(second, (await discord.ReadAsync())["voice"]!["since"]!.GetValue<DateTimeOffset>());
        await fake.SendAsync("VOICE_CHANNEL_SELECT", new { channel_id = (string?)null });
        Assert.True(await changed.WaitAsync(Hang.Limit));
        now = now.AddSeconds(30);
        Assert.Equal(second, (await discord.ReadAsync())["voice"]!["since"]!.GetValue<DateTimeOffset>());

        // Left, and back much later: a new one.
        fake.Voice = null;
        Assert.Null((await discord.ReadAsync())["voice"]);
        now = now.AddMinutes(10);
        fake.Voice = new JsonObject { ["id"] = "901" };
        Assert.Equal(now, (await discord.ReadAsync())["voice"]!["since"]!.GetValue<DateTimeOffset>());
    }

    [Fact]
    public async Task OnlyThePipesThatExistAreLookedFor()
    {
        // Before the connections: they take the simulated web access with them.
        using var scope = new FakeScope(Token());
        using var none = new DiscordConnection { PipePrefix = "emberdeck-test-none-" + Guid.NewGuid().ToString("N") + "-" };
        Assert.Empty(none.Pipes());
        Assert.False(none.Reachable);
        await using var fake = new FakeDiscord();
        using var discord = new DiscordConnection { PipePrefix = fake.Prefix };
        Assert.Equal([fake.Prefix + "0"], discord.Pipes());
        // Discord runs, but no application is set up here: nothing to connect with.
        Assert.False(discord.Reachable);
        scope.Secrets["discord-id"] = ClientId;
        scope.Secrets["discord-secret"] = "secret-of-the-test-app";
        Assert.True(discord.Reachable);
        // Looking takes no connection; once there is one, there is nothing to look for.
        Assert.Equal(0, fake.Connections);
        Assert.True((await discord.ReadAsync())["ready"]!.GetValue<bool>());
        Assert.False(discord.Reachable);
    }

    /* ---------------- helpers ---------------- */

    internal static byte[] Frame(uint operation, string json)
    {
        var body = System.Text.Encoding.UTF8.GetBytes(json);
        var frame = new byte[8 + body.Length];
        BinaryPrimitives.WriteUInt32LittleEndian(frame, operation);
        BinaryPrimitives.WriteInt32LittleEndian(frame.AsSpan(4), body.Length);
        body.CopyTo(frame, 8);
        return frame;
    }

    private static (uint Operation, JsonNode? Body) Read(byte[] frame) =>
        (BinaryPrimitives.ReadUInt32LittleEndian(frame), JsonNode.Parse(frame.AsSpan(8, BinaryPrimitives.ReadInt32LittleEndian(frame.AsSpan(4)))));

    /// <summary>Reads from given bytes, keeps what is written.</summary>
    private sealed class Duplex(byte[] input) : Stream
    {
        private readonly MemoryStream _input = new(input);
        public MemoryStream Written { get; } = new();
        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => true;
        public override long Length => throw new NotSupportedException();
        public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override void Flush() { }
        public override int Read(byte[] buffer, int offset, int count) => _input.Read(buffer, offset, count);
        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();
        public override void SetLength(long value) => throw new NotSupportedException();
        public override void Write(byte[] buffer, int offset, int count) => Written.Write(buffer, offset, count);
    }
}

/// <summary>
/// A Discord client's local pipe on this PC under a test name ("&lt;prefix&gt;0"), owned by this account: handshake, READY,
/// answers by nonce, a ping before READY, a refused handshake (ERROR) or a closed pipe with a reason, and dropping the
/// connection. Accepts one connection after the other.
/// </summary>
internal sealed class FakeDiscord : IAsyncDisposable
{
    private readonly CancellationTokenSource _stop = new();
    private readonly Task _loop;
    private NamedPipeServerStream? _current;
    public string Prefix { get; } = "emberdeck-test-discord-" + Guid.NewGuid().ToString("N") + "-";
    public bool PingFirst { get; init; }
    public JsonObject? HandshakeError { get; init; }
    public JsonObject? CloseInstead { get; init; }
    /// <summary>Discord's answer to AUTHENTICATE with this access token, or null to accept it: an ERROR (4009, 4010), or
    /// a closed pipe with the reason when <see cref="CloseOnRefusal"/> (4003, token revoked).</summary>
    public Func<string, JsonObject?>? RefuseToken { get; set; }
    public bool CloseOnRefusal { get; set; }
    /// <summary>Discord's ERROR answer to this command, or null to carry it out.</summary>
    public Func<string, JsonObject?>? Refuse { get; init; }
    /// <summary>What Discord tells about a channel by its id (GET_CHANNEL); null: it refuses.</summary>
    public Func<string, JsonNode?> Channel { get; set; } = _ => null;
    /// <summary>The account that signs in.</summary>
    public JsonObject User { get; init; } = new() { ["id"] = "42", ["username"] = "tester" };
    /// <summary>The servers of GET_GUILDS, and what Discord tells about one (GET_GUILD); null: it refuses.</summary>
    public JsonObject[] Guilds { get; init; } = [];
    public Func<string, JsonObject?> Guild { get; set; } = _ => null;
    /// <summary>How long Discord takes for a question about a server or a channel.</summary>
    public TimeSpan Slow { get; init; }
    public JsonNode? Pong { get; private set; }
    /// <summary>The voice channel the account is in (GET_SELECTED_VOICE_CHANNEL).</summary>
    public JsonObject? Voice { get; set; }
    public ConcurrentQueue<JsonNode> Handshakes { get; } = new();
    public ConcurrentQueue<JsonNode> Received { get; } = new();
    public int Connections;

    public FakeDiscord()
    {
        var ready = new TaskCompletionSource();
        _loop = Task.Run(() => RunAsync(ready));
        ready.Task.Wait(Hang.Limit);
    }

    // The next pipe instance waits as soon as one is taken, so a reconnect always finds Discord.
    private async Task RunAsync(TaskCompletionSource ready)
    {
        while (!_stop.IsCancellationRequested)
        {
            var server = new NamedPipeServerStream(Prefix + "0", PipeDirection.InOut, 4, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
            ready.TrySetResult();
            try { await server.WaitForConnectionAsync(_stop.Token); }
            catch (OperationCanceledException) { server.Dispose(); return; }
            Interlocked.Increment(ref Connections);
            _current = server;
            _ = Task.Run(async () =>
            {
                using (server)
                    try { await SessionAsync(server); }
                    catch (Exception ex) when (ex is IOException or OperationCanceledException or ObjectDisposedException or EndOfStreamException) { }
            });
        }
    }

    private async Task SessionAsync(NamedPipeServerStream pipe)
    {
        var (_, handshake) = await ReadAsync(pipe);
        Handshakes.Enqueue(handshake!);
        if (PingFirst)
        {
            await WriteAsync(pipe, 3, new { ping = 1 });
            var (operation, pong) = await ReadAsync(pipe);
            if (operation == 4) Pong = pong;
        }
        if (CloseInstead != null) { await WriteAsync(pipe, 2, CloseInstead); return; }
        if (HandshakeError != null) { await WriteAsync(pipe, 1, new { cmd = "DISPATCH", evt = "ERROR", data = HandshakeError }); return; }
        await WriteAsync(pipe, 1, new { cmd = "DISPATCH", evt = "READY", data = new { v = 1 } });
        while (!_stop.IsCancellationRequested)
        {
            var (operation, frame) = await ReadAsync(pipe);
            if (operation != 1 || frame == null) continue;
            Received.Enqueue(frame);
            var command = frame["cmd"]!.GetValue<string>();
            if (command == "AUTHENTICATE" && RefuseToken?.Invoke(frame["args"]!["access_token"]!.GetValue<string>()) is { } refusal)
            {
                if (CloseOnRefusal) { await WriteAsync(pipe, 2, refusal); return; }
                await WriteAsync(pipe, 1, new { cmd = command, nonce = frame["nonce"]!.GetValue<string>(), evt = "ERROR", data = refusal });
                continue;
            }
            if (Refuse?.Invoke(command) is { } no)
            {
                await WriteAsync(pipe, 1, new { cmd = command, nonce = frame["nonce"]!.GetValue<string>(), evt = "ERROR", data = no });
                continue;
            }
            if (Slow > TimeSpan.Zero && command is "GET_CHANNEL" or "GET_GUILD") await Task.Delay(Slow, _stop.Token);
            var channel = command == "GET_CHANNEL" ? Channel(frame["args"]!["channel_id"]!.GetValue<string>()) : command == "GET_GUILD" ? Guild(frame["args"]!["guild_id"]!.GetValue<string>()) : null;
            if (command is "GET_CHANNEL" or "GET_GUILD" && channel == null)
            {
                await WriteAsync(pipe, 1, new { cmd = command, nonce = frame["nonce"]!.GetValue<string>(), evt = "ERROR", data = new { code = 4005, message = "Invalid Channel" } });
                continue;
            }
            object? data = command switch
            {
                "GET_CHANNEL" or "GET_GUILD" => channel,
                "AUTHENTICATE" => new { user = User.DeepClone() },
                "GET_SELECTED_VOICE_CHANNEL" => Voice?.DeepClone(),
                "GET_VOICE_SETTINGS" => new { mute = false, deaf = false },
                "GET_GUILDS" => new { guilds = Guilds.Select(guild => guild.DeepClone()) },
                _ => new { },
            };
            await WriteAsync(pipe, 1, new { cmd = command, nonce = frame["nonce"]!.GetValue<string>(), evt = (string?)null, data });
        }
    }

    /// <summary>Something happened in Discord: an event to the current connection.</summary>
    public Task SendAsync(string evt, object data) => WriteAsync(_current!, 1, new { cmd = "DISPATCH", evt, data });

    /// <summary>Ends the current connection like a Discord client that quits.</summary>
    public void Drop() => _current?.Dispose();

    private async Task<(uint Operation, JsonNode? Body)> ReadAsync(Stream pipe)
    {
        var header = new byte[8];
        await pipe.ReadExactlyAsync(header, _stop.Token);
        var body = new byte[BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(4))];
        await pipe.ReadExactlyAsync(body, _stop.Token);
        return (BinaryPrimitives.ReadUInt32LittleEndian(header), JsonNode.Parse(body));
    }

    private async Task WriteAsync(Stream pipe, uint operation, object data) =>
        await pipe.WriteAsync(DiscordProtocolTests.Frame(operation, JsonSerializer.Serialize(data)), _stop.Token);

    public async ValueTask DisposeAsync()
    {
        _stop.Cancel();
        _current?.Dispose();
        try { await _loop.WaitAsync(TimeSpan.FromSeconds(5)); } catch (Exception ex) when (ex is TimeoutException or OperationCanceledException or IOException or ObjectDisposedException) { }
    }
}

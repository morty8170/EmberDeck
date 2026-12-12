using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using EmberDeck.Services;

namespace EmberDeck.Tests;

// FPS through the EmberDeck system service: protocol limits, the service's pipe rights and the app's check that it
// only believes the system service.
public sealed class FpsServiceTests
{
    [Fact]
    public void RequestRoundTripsAndKeepsOnlyValidProcessIds()
    {
        var line = FpsProtocol.Request([42, 42, -1, 0, 7]);
        Assert.Equal([42, 7], FpsProtocol.ParseRequest(line)!);
        Assert.Equal(64, FpsProtocol.ParseRequest(FpsProtocol.Request(Enumerable.Range(1, 500).ToArray()))!.Length);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("[1,2]")]
    [InlineData("{\"pids\":\"1\"}")]
    [InlineData("{\"pids\":[1,\"x\"]}")]
    [InlineData("{\"pids\":[1.5]}")]
    [InlineData("{\"pids\":[[[[[1]]]]]}")]
    public void MalformedRequestsAreRefused(string? line) => Assert.Null(FpsProtocol.ParseRequest(line));

    [Fact]
    public void OversizedRequestsAreRefused()
    {
        Assert.Null(FpsProtocol.ParseRequest("{\"pids\":[" + string.Join(",", Enumerable.Range(1, 65)) + "]}"));
        Assert.Null(FpsProtocol.ParseRequest("{\"pids\":[1],\"pad\":\"" + new string('x', FpsProtocol.MaxRequest) + "\"}"));
    }

    [Fact]
    public void ResponseRoundTripsTheReadingAndRefusesNonsense()
    {
        var reading = new FrameReading(144, 98.5, 61.2, 6.94, [6.9f, 7.1f, 6.8f]);
        var answer = FpsProtocol.ParseResponse(FpsProtocol.Response(true, new Dictionary<int, int> { [100] = 144, [200] = 60 }, reading))!;
        Assert.True(answer.Running);
        Assert.Equal(144, answer.Presenting[100]);
        Assert.Equal(reading.Fps, answer.Reading!.Fps);
        Assert.Equal(reading.Low1, answer.Reading.Low1);
        Assert.Equal(reading.Frames, answer.Reading.Frames);
        Assert.Null(FpsProtocol.ParseResponse("{" + new string(' ', FpsProtocol.MaxResponse) + "}"));
        Assert.Null(FpsProtocol.ParseResponse("garbage"));
        var odd = FpsProtocol.ParseResponse("{\"running\":true,\"presenting\":{\"-5\":10,\"abc\":3,\"7\":-1,\"9\":30},\"reading\":{\"fps\":\"x\"}}")!;
        Assert.Equal(new Dictionary<int, int> { [9] = 30 }, odd.Presenting);
        Assert.Null(odd.Reading);
    }

    [Fact]
    public void LowsComeFromTheSlowestFrames()
    {
        var frames = Enumerable.Repeat(10f, 980).Concat(Enumerable.Repeat(50f, 20)).ToArray();
        var reading = FrameCapture.Summarize(100, frames);
        Assert.Equal(20.0, reading.Low1);   // 2 % of the frames took 50 ms: the 1 % low is 20 fps
        Assert.Equal(20.0, reading.Low01);
        Assert.Equal(120, reading.Frames.Length);
        Assert.Null(FrameCapture.Summarize(60, [16f, 17f]).Low1); // too few frames for lows
    }

    [Fact]
    public async Task ServiceReadsOnlyShortLines()
    {
        Assert.Equal("{\"pids\":[1]}", await FrameService.ReadLineAsync(new StringReader("{\"pids\":[1]}\r\nrest"), 100, CancellationToken.None));
        Assert.Null(await FrameService.ReadLineAsync(new StringReader(new string('x', 5000) + "\n"), FpsProtocol.MaxRequest, CancellationToken.None));
        Assert.Null(await FrameService.ReadLineAsync(new StringReader("no newline"), 100, CancellationToken.None));
    }

    [Fact]
    public void ServicePipeLetsUsersAskButNotCreateInstancesAndRefusesTheNetwork()
    {
        var rules = FrameService.Security().GetAccessRules(true, false, typeof(SecurityIdentifier)).Cast<PipeAccessRule>().ToArray();
        var users = Assert.Single(rules, r => ((SecurityIdentifier)r.IdentityReference).IsWellKnown(WellKnownSidType.AuthenticatedUserSid));
        Assert.Equal(AccessControlType.Allow, users.AccessControlType);
        Assert.Equal(PipeAccessRights.ReadWrite, users.PipeAccessRights & ~PipeAccessRights.Synchronize);
        Assert.False(users.PipeAccessRights.HasFlag(PipeAccessRights.CreateNewInstance));
        Assert.Contains(rules, r => ((SecurityIdentifier)r.IdentityReference).IsWellKnown(WellKnownSidType.NetworkSid) && r.AccessControlType == AccessControlType.Deny);
        Assert.True(((SecurityIdentifier)FrameService.Security().GetOwner(typeof(SecurityIdentifier))!).IsWellKnown(WellKnownSidType.LocalSystemSid));
    }

    [Fact]
    public async Task AppIgnoresAPipeThatANormalUserCreatedUnderTheServiceName()
    {
        // A program of a normal account answers with made-up frames: the app must not believe it.
        var name = "EmberDeck.Tests.Fps." + Guid.NewGuid().ToString("N");
        using var fake = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
        var serve = Task.Run(async () =>
        {
            await fake.WaitForConnectionAsync();
            using var reader = new StreamReader(fake, leaveOpen: true);
            await reader.ReadLineAsync();
            await using var writer = new StreamWriter(fake, leaveOpen: true) { AutoFlush = true };
            await writer.WriteLineAsync(FpsProtocol.Response(true, new Dictionary<int, int> { [1] = 999 }, null));
        });
        // Elevated test runs (GitHub runners) create the pipe as the Administrators group, which the app accepts on
        // purpose (like the service); the check is only meaningful when this account is a normal user.
        var owner = fake.GetAccessControl().GetOwner(typeof(SecurityIdentifier)) as SecurityIdentifier;
        var normalUser = owner is not null && !owner.IsWellKnown(WellKnownSidType.LocalSystemSid) && !owner.IsWellKnown(WellKnownSidType.BuiltinAdministratorsSid);
        if (normalUser) Assert.Null(FpsServiceClient.Query(name, [1]));
        fake.Dispose();
        await Task.WhenAny(serve, Task.Delay(2000));
        // Without any service there is simply no answer (no exception, no wait beyond the connect timeout).
        Assert.Null(FpsServiceClient.Query("EmberDeck.Tests.Missing." + Guid.NewGuid().ToString("N"), [1]));
        Assert.False(FpsServiceClient.AskTemperature("EmberDeck.Tests.Missing." + Guid.NewGuid().ToString("N")));
    }

    [Fact]
    public void TemperatureRequestIsExactAndOlderServicesIgnoreIt()
    {
        Assert.True(FpsProtocol.IsTemperatureRequest(FpsProtocol.TemperatureRequest));
        Assert.False(FpsProtocol.IsTemperatureRequest("{\"temperature\":true,\"pids\":[1]}"));
        Assert.False(FpsProtocol.IsTemperatureRequest(null));
        // A service from before the request sees no process ids and closes without an answer (it publishes always).
        Assert.Null(FpsProtocol.ParseRequest(FpsProtocol.TemperatureRequest));
    }

    [Fact]
    public async Task ServicePublishesTheTemperatureOnlyWhileTheAppAsks()
    {
        var now = new DateTime(2026, 12, 12, 12, 0, 0, DateTimeKind.Utc);
        var demand = new TemperatureDemand(() => now);
        Assert.False(demand.Wanted);                               // no app: nothing is measured or written
        var first = demand.Ask();
        Assert.True(demand.Wanted);
        Assert.False(first.IsCompleted);                           // waits for the next value
        Assert.True(demand.WaitAsync(CancellationToken.None).IsCompleted); // the sampling loop wakes up
        demand.Published();
        await first.WaitAsync(TimeSpan.FromSeconds(1));
        now = now.AddSeconds(10);
        Assert.True(demand.Ask().IsCompleted);                     // renewal while publishing: current value is there
        now = now.AddSeconds(29);
        Assert.True(demand.Wanted);
        now = now.AddSeconds(2);
        Assert.False(demand.Wanted);                               // app closed: the loop goes back to sleep
        Assert.False(demand.WaitAsync(CancellationToken.None).IsCompleted);
    }

    [Fact]
    public void AppRenewsItsTemperatureRequestEveryTenSeconds()
    {
        var asked = new DateTimeOffset(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);
        Assert.True(CpuSensorAccess.AskDue(default, asked));
        Assert.False(CpuSensorAccess.AskDue(asked, asked.AddSeconds(2)));
        Assert.True(CpuSensorAccess.AskDue(asked, asked.AddSeconds(10)));
        Assert.True(CpuSensorAccess.AskDue(asked, asked.AddSeconds(-1)));
        Assert.True(CpuSample.RenewEvery < CpuSample.PublishFor);
    }
}

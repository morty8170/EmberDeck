using System.Text.Json.Nodes;
using EmberDeck.Services;
using static EmberDeck.Services.GameService;

namespace EmberDeck.Tests;

/// <summary>Frames only while something could be a game, and Discord read again on its own events.</summary>
public sealed class FrameDemandTests
{
    private const int Own = 4242;
    private static ProcessView P(int pid, string name, bool window = true, bool foreground = true, bool fullscreen = true, int fps = 0)
        => new(pid, name, $@"C:\Programme\{name}.exe", 1, window, foreground, fullscreen, fps);

    [Fact]
    public void AGameNeedsAllSources() =>
        Assert.Equal(FrameLevel.Full, FramesNeeded(gameDetected: true, null, Own));

    [Fact]
    public void AProgramCoveringItsScreenInTheForegroundNeedsOnlyTheKernelFlips() =>
        Assert.Equal(FrameLevel.Candidate, FramesNeeded(false, P(10, "UnknownGame"), Own));

    [Theory]
    [InlineData(Own, "EmberDeck", true)]     // the deck itself, full screen on the panel after a tap
    [InlineData(11, "chrome", true)]         // a browser in full screen (a video)
    [InlineData(12, "vlc", true)]            // a player
    [InlineData(13, "GameLauncher", true)]   // a launcher or helper
    [InlineData(14, "Editor", false)]        // a normal window
    public void NothingElseNeedsFrames(int pid, string name, bool fullscreen) =>
        Assert.Equal(FrameLevel.None, FramesNeeded(false, P(pid, name, fullscreen: fullscreen), Own));

    [Fact]
    public void NoForegroundWindowNeedsNoFrames()
    {
        Assert.Equal(FrameLevel.None, FramesNeeded(false, null, Own));
        Assert.Equal(FrameLevel.None, FramesNeeded(false, P(15, "Tray", window: false), Own));
    }

    [Fact]
    public void FramesAreAddedToTheProcessesOnlyWhereTheyRender()
    {
        var list = new List<ProcessView> { P(1, "a"), P(2, "b") };
        Assert.Same(list, WithFrames(list, new Dictionary<int, int>()));   // nothing asked or nothing renders: no copy
        var framed = WithFrames(list, new Dictionary<int, int> { [2] = 144 });
        Assert.Equal([0, 144], framed.Select(p => p.Fps));
    }

    [Fact]
    public void LevelsListenToTheirSources()
    {
        Assert.Empty(FrameCapture.Providers(FrameLevel.None));
        Assert.Single(FrameCapture.Providers(FrameLevel.Candidate));
        Assert.Equal(3, FrameCapture.Providers(FrameLevel.Full).Length);
        Assert.Contains(FrameCapture.Providers(FrameLevel.Candidate)[0], FrameCapture.Providers(FrameLevel.Full));
    }

    [Fact]
    public void SwitchingLevelsTouchesOnlyTheSourcesThatChange()
    {
        Assert.Equal(3, FrameCapture.Changes(FrameLevel.None, FrameLevel.Full).Count(c => c.On));
        var down = FrameCapture.Changes(FrameLevel.Full, FrameLevel.Candidate);
        Assert.Equal(2, down.Length);
        Assert.All(down, c => Assert.False(c.On));                         // the kernel source stays on
        var up = FrameCapture.Changes(FrameLevel.None, FrameLevel.Candidate);
        Assert.Equal(FrameCapture.Providers(FrameLevel.Candidate)[0], Assert.Single(up).Provider);
        Assert.Empty(FrameCapture.Changes(FrameLevel.Full, FrameLevel.Full));
    }

    [Theory]
    [InlineData("VOICE_SETTINGS_UPDATE")] // own mute or deafen: read again instead of every 2 seconds
    [InlineData("VOICE_CHANNEL_SELECT")]
    [InlineData("VOICE_STATE_UPDATE")]
    public void DiscordVoiceEventsAskForAFreshRead(string evt)
    {
        using var discord = new DiscordConnection();
        var reads = 0;
        discord.VoiceChanged += () => reads++;
        discord.OnEvent(evt, new JsonObject { ["mute"] = true });
        Assert.Equal(1, reads);
    }

    [Fact]
    public void OtherDiscordEventsDoNotReadTheVoiceState()
    {
        using var discord = new DiscordConnection();
        var reads = 0;
        discord.VoiceChanged += () => reads++;
        discord.OnEvent("SPEAKING_START", new JsonObject { ["user_id"] = "123" });
        Assert.Equal(0, reads);
    }
}

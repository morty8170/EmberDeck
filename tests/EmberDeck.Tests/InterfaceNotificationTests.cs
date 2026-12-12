using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Notifications the interface adds itself (notification.add): a finished timer and a price alert of the
/// Markets widget keep their source with normal priority; anything else stays "Hardware" with high priority. Until
/// this rule price alerts appeared as an urgent hardware warning.</summary>
public sealed class InterfaceNotificationTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.InterfaceNotificationTests." + Guid.NewGuid().ToString("N"));
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } }

    [Theory]
    [InlineData("Timer", "Timer", "normal")]
    [InlineData("Kurse", "Kurse", "normal")]
    [InlineData("kurse", "Hardware", "high")]
    [InlineData("Hardware", "Hardware", "high")]
    [InlineData("Home Assistant", "Hardware", "high")]
    [InlineData(null, "Hardware", "high")]
    public void TheInterfaceKeepsOnlyTimerAndMarketsAsSources(string? source, string expectedSource, string expectedPriority) =>
        Assert.Equal((expectedSource, expectedPriority), NotificationCenter.FromInterface(source));

    [Fact]
    public void APriceAlertIsStoredUnderMarketsWithNormalPriority()
    {
        var (source, priority) = NotificationCenter.FromInterface("Kurse");
        new NotificationCenter(_directory).Add("market-crypto-demo-above-2026-12-12", source, "Kurswarnung: Demo", "Über 10: jetzt 11.", priority);
        var stored = Assert.Single(new NotificationCenter(_directory).Read());
        Assert.Equal("Kurse", stored.Source);
        Assert.Equal("normal", stored.Priority);
    }

    [Fact]
    public void TheBridgeCommandUsesThisRule() =>
        Assert.Contains("NotificationCenter.FromInterface(Arg.OptStr(args, \"source\"))", Repository.ReadMainWindow());
}

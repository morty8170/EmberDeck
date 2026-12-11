using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class HardwareNamesTests
{
    [Fact]
    public void MemoryLabelShowsTypeAndSlowestSpeed()
    {
        Assert.Equal("DDR5-6000", HardwareNames.MemoryLabel([(34, 6000), (34, 6000)]));
        Assert.Equal("DDR4-3200", HardwareNames.MemoryLabel([(26, 3600), (26, 3200)]));
        Assert.Equal("LPDDR5", HardwareNames.MemoryLabel([(35, 0)]));
    }

    [Fact]
    public void UnknownOrMixedTypesFallBackToSpeedOrNothing()
    {
        Assert.Equal("4800 MT/s", HardwareNames.MemoryLabel([(0, 4800)]));      // type not reported
        Assert.Equal("3200 MT/s", HardwareNames.MemoryLabel([(26, 3200), (34, 4800)])); // mixed: no single type
        Assert.Null(HardwareNames.MemoryLabel([(0, 0)]));
        Assert.Null(HardwareNames.MemoryLabel([]));
    }
}

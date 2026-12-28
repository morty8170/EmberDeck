using System.Runtime.InteropServices;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>How often the host reads what: update pace by visibility, sensors and Discord by demand, screen state.</summary>
public sealed class HostScheduleTests
{
    private static readonly DateTimeOffset Start = new(2026, 12, 12, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(false, false, 2)]
    [InlineData(false, true, 5)]   // on battery
    [InlineData(true, false, 10)]  // hidden deck or screens off
    [InlineData(true, true, 10)]
    public void UpdatePaceFollowsVisibilityAndBattery(bool hidden, bool battery, int seconds) =>
        Assert.Equal(TimeSpan.FromSeconds(seconds), HostSchedule.PollInterval(hidden, battery));

    [Fact]
    public void SensorsFollowEveryUpdateOnlyWhileShown()
    {
        Assert.True(HostSchedule.SensorsDue(default, Start, shown: false));               // first read at once
        Assert.True(HostSchedule.SensorsDue(Start, Start.AddSeconds(2), shown: true));    // shown: every update
        Assert.False(HostSchedule.SensorsDue(Start, Start.AddSeconds(2), shown: false));  // not shown: wait
        Assert.False(HostSchedule.SensorsDue(Start, Start.AddSeconds(14), shown: false));
        Assert.True(HostSchedule.SensorsDue(Start, Start.AddSeconds(15), shown: false));  // warnings every 15 s
        Assert.True(HostSchedule.SensorsDue(Start, Start.AddSeconds(-5), shown: false));  // clock set back
    }

    [Fact]
    public void ShownSensorValuesOlderThanTenSecondsAreStale()
    {
        Assert.False(HostSchedule.SensorsStale(Start, Start.AddSeconds(2), shown: true));
        Assert.False(HostSchedule.SensorsStale(Start, Start.AddSeconds(10), shown: true));
        Assert.True(HostSchedule.SensorsStale(Start, Start.AddSeconds(11), shown: true));   // a read hangs or fails
        Assert.False(HostSchedule.SensorsStale(Start, Start.AddSeconds(30), shown: false)); // not shown: slow on purpose
        Assert.False(HostSchedule.SensorsStale(default, Start, shown: true));               // never read: an error, not old values
    }

    [Fact]
    public void DiscordIsReadOnceAtStartThenOnlyWhileWanted()
    {
        Assert.True(HostSchedule.DiscordDue(default, Start, wanted: false));              // the status never stays "being checked"
        Assert.False(HostSchedule.DiscordDue(Start, Start.AddMinutes(10), wanted: false)); // nothing shows Discord: events only
        Assert.False(HostSchedule.DiscordDue(Start, Start.AddSeconds(2), wanted: true));   // events cover changes
        Assert.True(HostSchedule.DiscordDue(Start, Start.AddSeconds(30), wanted: true));   // safety net every 30 s
        Assert.True(HostSchedule.DiscordDue(Start, Start.AddSeconds(-1), wanted: true));
    }

    [Theory]
    [InlineData("sensors")]
    [InlineData("discord")]
    [InlineData("processes")]
    [InlineData("hdr")]
    [InlineData("files")]
    public void NewDemandTopicsAreAccepted(string topic)
    {
        var now = Start;
        var demand = new DemandService(() => now);
        Assert.True(demand.Set(Holders.Panel, topic, true));
        Assert.True(demand.Active(topic));
        now = now.AddSeconds(26);  // no renewal: off again
        Assert.False(demand.Active(topic));
    }

    [Theory]
    [InlineData(0u, false)]
    [InlineData(1u, true)]
    [InlineData(2u, true)]  // dimmed: still visible
    public void ScreenStateOfConsoleDisplayMessages(uint value, bool on) =>
        Assert.Equal(on, DisplayPower.ScreensOn(DisplayPower.ConsoleDisplayState, value));

    [Fact]
    public void OtherPowerSettingsAreIgnored() =>
        Assert.Null(DisplayPower.ScreensOn(Guid.NewGuid(), 0));

    [Fact]
    public void PowerBroadcastMessagesAreReadFromTheirSettingBlock()
    {
        // POWERBROADCAST_SETTING: GUID (16 bytes), data length (4), data.
        var block = Marshal.AllocHGlobal(24);
        try
        {
            Marshal.StructureToPtr(DisplayPower.ConsoleDisplayState, block, false);
            Marshal.WriteInt32(block, 16, 4);
            Marshal.WriteInt32(block, 20, 0);
            Assert.False(DisplayPower.Read(new IntPtr(DisplayPower.PbtPowerSettingChange), block));
            Marshal.WriteInt32(block, 20, 1);
            Assert.True(DisplayPower.Read(new IntPtr(DisplayPower.PbtPowerSettingChange), block));
            Assert.Null(DisplayPower.Read(new IntPtr(0x0A), block));      // another power event (e.g. PBT_APMPOWERSTATUSCHANGE)
            Assert.Null(DisplayPower.Read(new IntPtr(DisplayPower.PbtPowerSettingChange), IntPtr.Zero));
        }
        finally { Marshal.FreeHGlobal(block); }
    }
}

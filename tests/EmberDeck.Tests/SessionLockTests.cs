using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A phone starts nothing while nobody is at the PC: Windows' session flags as SessionLock reads them.</summary>
public sealed class SessionLockTests
{
    [Theory]
    [InlineData(0, 1, false)] // active, unlocked
    [InlineData(0, 0, true)]  // active, locked
    [InlineData(4, 1, true)]  // disconnected (another user in front, a remote session cut off)
    [InlineData(1, 1, true)]  // connected but not at a screen
    public void Session_flags_say_locked_or_not(int state, int flags, bool locked) => Assert.Equal(locked, SessionLock.Locked(state, flags));

    [Fact]
    public void Unknown_flags_are_no_answer()
    {
        // Unknown counts as locked in IsLocked.
        Assert.Null(SessionLock.Locked(0, -1));
        Assert.Null(SessionLock.Locked(0, 2));
        Assert.Contains("_locked || Query() != false", Repository.Read("src/EmberDeck/Services/SessionLock.cs"), StringComparison.Ordinal);
    }
}

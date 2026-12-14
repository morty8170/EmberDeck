using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A phone starts nothing while nobody is at the PC: Windows' session flags as SessionLock reads them, asked at
/// every question; unknown counts as locked; lock events only say "ask again".</summary>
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
        Assert.Null(SessionLock.Locked(0, -1));
        Assert.Null(SessionLock.Locked(0, 2));
    }

    [Theory]
    [InlineData(0, 1, SessionPresence.Unlocked)]   // active, unlocked
    [InlineData(0, 0, SessionPresence.LockedHere)] // active, locked: the lock screen shows this session
    [InlineData(4, 1, SessionPresence.Away)]       // disconnected (another user in front, a remote session cut off)
    [InlineData(4, 0, SessionPresence.Away)]
    [InlineData(1, 1, SessionPresence.Away)]       // connected but not at a screen
    [InlineData(0, -1, SessionPresence.Away)]      // flags unknown: fail-closed
    [InlineData(0, 2, SessionPresence.Away)]
    public void Session_flags_say_where_the_session_is(int state, int flags, SessionPresence presence) => Assert.Equal(presence, SessionLock.PresenceOf(state, flags));

    [Fact]
    public void IsLocked_asks_windows_every_time_and_fails_closed()
    {
        var answer = SessionPresence.Unlocked;
        var asked = 0;
        using var session = new SessionLock(() => { asked++; return answer; }, watch: false);
        Assert.False(session.IsLocked);
        answer = SessionPresence.LockedHere;
        Assert.True(session.IsLocked);
        Assert.Equal(SessionPresence.LockedHere, session.Presence);
        // Not readable or not at a screen: away, which counts as locked (a phone starts nothing on a guess).
        answer = SessionPresence.Away;
        Assert.True(session.IsLocked);
        answer = SessionPresence.Unlocked;
        Assert.False(session.IsLocked);
        Assert.Equal(5, asked);
    }

    [Fact]
    public void A_lock_event_only_says_ask_again()
    {
        // A remote session was disconnected and connected again: whatever the events said, Windows' answer counts.
        var answer = SessionPresence.Away;
        using var session = new SessionLock(() => answer, watch: false);
        var told = 0;
        session.Changed += () => told++;
        session.Switched();
        Assert.True(session.IsLocked);
        answer = SessionPresence.Unlocked;
        session.Switched();
        Assert.False(session.IsLocked);
        Assert.Equal(2, told);
    }
}

using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>Where this user's Windows session is right now. <see cref="Unlocked"/>: unlocked at a screen;
/// <see cref="LockedHere"/>: locked, but still the session at the screen (the lock screen shows it); <see cref="Away"/>:
/// not at a screen (fast user switching – someone else may be using the PC –, a disconnected remote session) or not
/// readable.</summary>
public enum SessionPresence { Unlocked, LockedHere, Away }

/// <summary>
/// Whether this user's Windows session is locked or not at this screen right now (locked, switched away with fast user
/// switching, a remote session that was disconnected): nobody at the PC would see what a phone starts, so a start from a
/// device is refused then (RemoteCommandTable), and the PC actions follow what Windows itself offers there
/// (<see cref="Presence"/>). Windows' own session flags are the only source of truth, read at every question (they also
/// cover a start of EmberDeck while the session was locked, such as an automatic update at night); anything that cannot
/// be read counts as away (fail-closed). The lock events (SystemEvents.SessionSwitch) only tell listeners to ask again
/// (<see cref="Changed"/>); they never decide, so a reconnect after a disconnect cannot leave a false "locked".
/// </summary>
public sealed class SessionLock : IDisposable
{
    private readonly Func<SessionPresence> _query;
    private readonly bool _watching;

    /// <summary>The real session (WTSQuerySessionInformation), with the lock events.</summary>
    public SessionLock() : this(Query, watch: true) { }

    /// <param name="query">Where the session is (tests: a fake; an unreadable state is <see cref="SessionPresence.Away"/>).</param>
    /// <param name="watch">Listen to Windows' lock events.</param>
    internal SessionLock(Func<SessionPresence> query, bool watch)
    {
        _query = query ?? throw new ArgumentNullException(nameof(query));
        _watching = watch;
        if (watch) SystemEvents.SessionSwitch += OnSwitch;
    }

    /// <summary>Where the session is right now, asked anew every time.</summary>
    public SessionPresence Presence => _query();

    /// <summary>Locked, switched away or not readable.</summary>
    public bool IsLocked => Presence != SessionPresence.Unlocked;

    /// <summary>Windows reported a lock, unlock, connect or disconnect: ask <see cref="IsLocked"/> again (any thread).</summary>
    public event Action? Changed;

    private void OnSwitch(object sender, SessionSwitchEventArgs e) => Switched();

    /// <summary>A lock event arrived (the event handler; tests call it directly).</summary>
    internal void Switched()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("session-lock", ex); }
    }

    /// <summary>The flags of WTSINFOEX level 1 as a presence; anything unreadable is away.</summary>
    private static SessionPresence Query()
    {
        try
        {
            if (!WTSQuerySessionInformationW(IntPtr.Zero, CurrentSession, SessionInfoEx, out var buffer, out var bytes) || buffer == IntPtr.Zero) return SessionPresence.Away;
            try
            {
                // WTSINFOEXW: DWORD Level, then (8-byte aligned) WTSINFOEX_LEVEL1_W: SessionId, SessionState, SessionFlags.
                if (bytes < 20 || Marshal.ReadInt32(buffer, 0) != 1) return SessionPresence.Away;
                return PresenceOf(Marshal.ReadInt32(buffer, 12), Marshal.ReadInt32(buffer, 16));
            }
            finally { WTSFreeMemory(buffer); }
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return SessionPresence.Away; }
    }

    /// <summary>Reads WTSINFOEX_LEVEL1's state (WTSActive = 0) and flags (WTS_SESSIONSTATE_LOCK = 0, _UNLOCK = 1, else
    /// unknown; correct since Windows 8): true locked or not active, false unlocked at a screen, null unknown.</summary>
    internal static bool? Locked(int state, int flags) => flags switch
    {
        1 => state != WtsActive,
        0 => true,
        _ => null,
    };

    /// <summary>The same flags as a presence: active and unlocked is <see cref="SessionPresence.Unlocked"/>, active and
    /// locked <see cref="SessionPresence.LockedHere"/>, everything else (not active, unknown flags)
    /// <see cref="SessionPresence.Away"/>.</summary>
    internal static SessionPresence PresenceOf(int state, int flags) => state != WtsActive ? SessionPresence.Away : flags switch
    {
        1 => SessionPresence.Unlocked,
        0 => SessionPresence.LockedHere,
        _ => SessionPresence.Away,
    };

    public void Dispose()
    {
        if (_watching) SystemEvents.SessionSwitch -= OnSwitch;
    }

    private const uint CurrentSession = 0xFFFFFFFF; // WTS_CURRENT_SESSION
    private const int SessionInfoEx = 25;           // WTSSessionInfoEx
    private const int WtsActive = 0;

    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool WTSQuerySessionInformationW(IntPtr server, uint sessionId, int infoClass, out IntPtr buffer, out uint bytes);

    [DllImport("wtsapi32.dll")]
    private static extern void WTSFreeMemory(IntPtr memory);
}

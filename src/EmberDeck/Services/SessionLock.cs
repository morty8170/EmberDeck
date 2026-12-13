using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// Whether this user's Windows session is locked or not at this screen right now (locked, switched away with fast user
/// switching, a remote session that was disconnected): nobody at the PC would see what a phone starts, so a start from a
/// device is refused then (RemoteCommandTable). Windows' own session flags are the only source of truth, read at every
/// question (they also cover a start of EmberDeck while the session was locked, such as an automatic update at night);
/// anything that cannot be read counts as locked. The lock events (SystemEvents.SessionSwitch) only tell listeners to ask
/// again (<see cref="Changed"/>); they never decide, so a reconnect after a disconnect cannot leave a false "locked".
/// </summary>
public sealed class SessionLock : IDisposable
{
    private readonly Func<bool?> _query;
    private readonly bool _watching;

    /// <summary>The real session (WTSQuerySessionInformation), with the lock events.</summary>
    public SessionLock() : this(Query, watch: true) { }

    /// <param name="query">True locked or not active, false unlocked at a screen, null unknown (tests: a fake).</param>
    /// <param name="watch">Listen to Windows' lock events.</param>
    internal SessionLock(Func<bool?> query, bool watch)
    {
        _query = query ?? throw new ArgumentNullException(nameof(query));
        _watching = watch;
        if (watch) SystemEvents.SessionSwitch += OnSwitch;
    }

    /// <summary>Locked, switched away or not readable.</summary>
    public bool IsLocked => _query() ?? true;

    /// <summary>Windows reported a lock, unlock, connect or disconnect: ask <see cref="IsLocked"/> again (any thread).</summary>
    public event Action? Changed;

    private void OnSwitch(object sender, SessionSwitchEventArgs e) => Switched();

    /// <summary>A lock event arrived (the event handler; tests call it directly).</summary>
    internal void Switched()
    {
        try { Changed?.Invoke(); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("session-lock", ex); }
    }

    /// <summary>The flags of WTSINFOEX level 1: true locked or not active, false unlocked at a screen, null unknown.</summary>
    private static bool? Query()
    {
        try
        {
            if (!WTSQuerySessionInformationW(IntPtr.Zero, CurrentSession, SessionInfoEx, out var buffer, out var bytes) || buffer == IntPtr.Zero) return null;
            try
            {
                // WTSINFOEXW: DWORD Level, then (8-byte aligned) WTSINFOEX_LEVEL1_W: SessionId, SessionState, SessionFlags.
                if (bytes < 20 || Marshal.ReadInt32(buffer, 0) != 1) return null;
                return Locked(Marshal.ReadInt32(buffer, 12), Marshal.ReadInt32(buffer, 16));
            }
            finally { WTSFreeMemory(buffer); }
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return null; }
    }

    /// <summary>Reads WTSINFOEX_LEVEL1's state (WTSActive = 0) and flags (WTS_SESSIONSTATE_LOCK = 0, _UNLOCK = 1, else
    /// unknown; correct since Windows 8).</summary>
    internal static bool? Locked(int state, int flags) => flags switch
    {
        1 => state != WtsActive,
        0 => true,
        _ => null,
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

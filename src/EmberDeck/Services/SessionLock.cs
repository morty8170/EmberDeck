using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// Whether this user's Windows session is locked or not at this screen right now (locked, switched away with fast user
/// switching, a remote session that was disconnected): nobody at the PC would see what a phone starts, so a start from a
/// device is refused then (RemoteCommandTable). Two sources, either one is enough: the lock events while EmberDeck runs
/// (SystemEvents.SessionSwitch) and Windows' own session flags, read at every question (they also cover a start of
/// EmberDeck while the session was locked, such as an automatic update at night). Anything that cannot be read counts as
/// locked.
/// </summary>
public sealed class SessionLock : IDisposable
{
    private volatile bool _locked;

    public SessionLock() => SystemEvents.SessionSwitch += OnSwitch;

    /// <summary>Locked, switched away or not readable.</summary>
    public bool IsLocked => _locked || Query() != false;

    private void OnSwitch(object sender, SessionSwitchEventArgs e)
    {
        switch (e.Reason)
        {
            case SessionSwitchReason.SessionLock or SessionSwitchReason.ConsoleDisconnect or SessionSwitchReason.RemoteDisconnect or SessionSwitchReason.SessionLogoff:
                _locked = true;
                break;
            case SessionSwitchReason.SessionUnlock or SessionSwitchReason.SessionLogon:
                _locked = false;
                break;
        }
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

    public void Dispose() => SystemEvents.SessionSwitch -= OnSwitch;

    private const uint CurrentSession = 0xFFFFFFFF; // WTS_CURRENT_SESSION
    private const int SessionInfoEx = 25;           // WTSSessionInfoEx
    private const int WtsActive = 0;

    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool WTSQuerySessionInformationW(IntPtr server, uint sessionId, int infoClass, out IntPtr buffer, out uint bytes);

    [DllImport("wtsapi32.dll")]
    private static extern void WTSFreeMemory(IntPtr memory);
}

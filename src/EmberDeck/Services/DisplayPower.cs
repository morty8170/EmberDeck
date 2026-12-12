using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// Whether Windows has turned the screens off (energy settings, the "Bildschirme aus" action): GUID_CONSOLE_DISPLAY_STATE,
/// reported to EmberDeck's window as WM_POWERBROADCAST right after registering and on every change. The deck then counts
/// as hidden (slower update, page hidden). A panel switched off at its own button is not reported this way: it stays
/// connected, or counts as missing once it disconnects.
/// </summary>
internal static class DisplayPower
{
    internal const int WmPowerBroadcast = 0x0218, PbtPowerSettingChange = 0x8013;
    internal static readonly Guid ConsoleDisplayState = new("6FE69556-704A-47A0-8F24-C28D936FDA47");

    /// <summary>Asks Windows for the screen state messages; the handle is needed for <see cref="Unregister"/>.</summary>
    public static IntPtr Register(IntPtr window)
    {
        if (window == IntPtr.Zero) return IntPtr.Zero;
        var setting = ConsoleDisplayState;
        return RegisterPowerSettingNotification(window, ref setting, 0); // DEVICE_NOTIFY_WINDOW_HANDLE
    }

    public static void Unregister(IntPtr registration) { if (registration != IntPtr.Zero) UnregisterPowerSettingNotification(registration); }

    /// <summary>Screen state of one power setting message: 0 off, 1 on, 2 dimmed (still visible); null for another setting.</summary>
    internal static bool? ScreensOn(Guid setting, uint value) => setting != ConsoleDisplayState ? null : value != 0;

    /// <summary>Reads a WM_POWERBROADCAST message (POWERBROADCAST_SETTING: GUID, data length, data); null when it is not
    /// about the screens.</summary>
    public static bool? Read(IntPtr wParam, IntPtr lParam)
    {
        if (wParam.ToInt64() != PbtPowerSettingChange || lParam == IntPtr.Zero) return null;
        var setting = Marshal.PtrToStructure<Guid>(lParam);
        if (Marshal.ReadInt32(lParam, 16) < sizeof(uint)) return null;
        return ScreensOn(setting, unchecked((uint)Marshal.ReadInt32(lParam, 20)));
    }

    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr RegisterPowerSettingNotification(IntPtr recipient, ref Guid setting, int flags);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool UnregisterPowerSettingNotification(IntPtr registration);
}

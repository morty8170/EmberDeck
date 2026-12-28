using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>One screen as Windows drives it right now: on which card, where, and how it shows brightness. Only read; asked anew
/// for every picture, because HDR and the brightness of white can be changed at any time.</summary>
/// <param name="Card">The graphics card that owns the screen (<see cref="Dxgi.Card.Luid"/>).</param>
/// <param name="White">How bright normal white is, 1 = 80 nits; null when Windows does not say. Counts only with HDR.</param>
internal sealed record DisplayColorInfo(Dxgi16.Screen Screen, long Card, double? White)
{
    public bool Hdr => Screen.Hdr;

    /// <summary>Null when no such screen is in use.</summary>
    /// <param name="deviceName"><see cref="MonitorInfo.DeviceName"/>.</param>
    public static DisplayColorInfo? Read(string deviceName)
    {
        // A new factory each time: an old one keeps showing the screens as they were when it was made.
        using var factory = Dxgi.CreateFactory();
        for (uint c = 0; factory.AdapterAt(c) is { } card; c++)
            using (card)
                for (uint o = 0; card.OutputAt(o) is { } output; o++)
                    using (output)
                    {
                        using var six = output.As<Dxgi16.Output6>();
                        if (six?.Describe() is not { } screen || !string.Equals(screen.DeviceName, deviceName, StringComparison.OrdinalIgnoreCase)) continue;
                        // Two mirrored screens have the same name: the first that knows its white.
                        var white = WinUser.DisplayPaths().Where(p => string.Equals(p.DeviceName, deviceName, StringComparison.OrdinalIgnoreCase)).Select(WinUser.WhiteLevel).FirstOrDefault(level => level != null);
                        return new DisplayColorInfo(screen, card.Describe().Luid, white);
                    }
        return null;
    }
}
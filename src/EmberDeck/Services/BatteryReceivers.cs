namespace EmberDeck.Services;

/// <summary>What a source that has to send a command knows before it does: whether a battery card is on screen, and what
/// the sources that only read Windows' own values found in this round.</summary>
/// <param name="Force">Tests: ask now, whatever the schedule says (a pause after failures still holds).</param>
/// <param name="Ask">False: "Akkustand von Funkempfängern abfragen" is off. Nothing is opened or sent; a value Windows has
/// still gets the device's usual id (<see cref="Adopt"/>).</param>
/// <param name="Woken">Somebody is back since the last round (<see cref="PeripheralBatteryService.Wake"/>).</param>
internal sealed record BatteryQuery(bool Shown, IReadOnlyList<BatteryDevice> Known, bool Force = false, bool Ask = true, bool Woken = false)
{
    /// <summary>The value Windows already has for exactly this device: the same physical device (container), or the same
    /// model as a game controller. A controller at 100 % is no proof: Windows shows some receivers as an Xbox pad that is
    /// always full.</summary>
    public BatteryDevice? Windows(string? container, string? controller = null) => Known.FirstOrDefault(d => d.Connected && d.Level != null
        && ((container != null && d.Id.EndsWith(":" + container, StringComparison.OrdinalIgnoreCase))
            || (controller != null && d.Source == "Windows.Gaming.Input" && d.Name == controller && d.Level < 100)));

    /// <summary>Windows' value under the id this device has when EmberDeck asks it itself: a card's chosen devices and the
    /// one warning per device stay right whichever source answers. Null where Windows' own id is the known one (a
    /// controller, a Bluetooth device's battery node).</summary>
    public static BatteryDevice? Adopt(BatteryDevice windows, string id, string? name = null) =>
        windows.KeepsId || windows.Source == "Windows.Gaming.Input" ? null : windows with { Id = id, Name = name ?? windows.Name, Replaces = windows.Id };
}

/// <summary>A source that sends a battery query to a receiver or device, because that device tells Windows nothing. Only
/// used while "Akkustand von Funkempfängern abfragen" is on, and after the sources that need no command.</summary>
internal interface ICommandBatteryProvider : IBatteryProvider
{
    Task<IReadOnlyList<BatteryDevice>> ReadAsync(BatteryQuery query, List<UnsupportedDevice> unsupported, CancellationToken token);
}

/// <summary>
/// How often one receiver is asked. A battery changes by a few percent an hour, and every question goes over the radio
/// link and can wake the device: the first time it is seen at once, then every 5 minutes while a battery card is on
/// screen and every 30 minutes for warnings only. No answer: again after a minute (a dozing keyboard answers the next
/// one), after three in a row a pause of 15 minutes, or until the receiver is plugged in again or somebody is back
/// (<see cref="Wake"/>). Never more than about one round a minute.
/// </summary>
internal sealed class ReceiverSchedule(Func<DateTimeOffset> now)
{
    internal static readonly TimeSpan Shown = TimeSpan.FromMinutes(5), Background = TimeSpan.FromMinutes(30), Retry = TimeSpan.FromMinutes(1), Pause = TimeSpan.FromMinutes(15);
    internal const int Failures = 3;
    // The regular update asks about every 60 s, never to the second.
    private static readonly TimeSpan Slack = TimeSpan.FromSeconds(5);
    private readonly Dictionary<string, (DateTimeOffset Asked, int Failed, bool Woken)> _state = [];

    public bool Due(string key, BatteryQuery query)
    {
        if (!_state.TryGetValue(key, out var state)) return true;
        var age = now() - state.Asked;
        // For warnings only, a pause never makes it more often than usual.
        if (state.Failed >= Failures && age < Pause) return false;
        if (query.Force) return true;
        var wait = state.Woken ? Retry : !query.Shown ? Background : state.Failed == 0 ? Shown : state.Failed >= Failures ? Pause : Retry;
        return age >= wait - Slack;
    }

    public void Answered(string key) => _state[key] = (now(), 0, false);
    public void Silent(string key) => _state[key] = (now(), Math.Min(Failures, _state.GetValueOrDefault(key).Failed + 1), false);

    /// <summary>The PC woke up, a battery card opened or somebody uses the PC again: what was silent is probably awake now
    /// and starts over, a minute after its last question at the earliest. Devices that answer keep their pace.</summary>
    public void Wake()
    {
        foreach (var (key, state) in _state.Where(s => s.Value.Failed > 0).ToList()) _state[key] = (state.Asked, 0, true);
    }

    /// <summary>Only these are plugged in: an unplugged receiver starts over when it comes back.</summary>
    public void Present(IReadOnlySet<string> keys)
    {
        foreach (var gone in _state.Keys.Where(k => !keys.Contains(k)).ToList()) _state.Remove(gone);
    }
}

/// <summary>One HID collection as Windows lists it (read without access to the device).</summary>
/// <param name="Container">Windows' id of the physical device (lower case, no braces); all collections of one receiver
/// share it.</param>
internal sealed record HidCollection(string Path, ushort Vendor, ushort Product, ushort UsagePage, ushort Usage, int Input, int Output,
    int Feature = 0, string? Name = null, string? Container = null);

/// <summary>An opened collection: whole reports in and out.</summary>
internal interface IHidChannel : IDisposable
{
    Task WriteAsync(byte[] report, CancellationToken token);
    Task<int> ReadAsync(byte[] buffer, CancellationToken token);
}

/// <summary>The PC's HID devices (Windows, or a fake in tests).</summary>
internal interface IHidAccess
{
    /// <summary>The collections of these vendors; no device is opened for reading or writing.</summary>
    IReadOnlyList<HidCollection> List(params ushort[] vendors);
    /// <summary>Opens a listed collection for reports, or null when Windows refuses or another device is there by now.</summary>
    IHidChannel? Open(HidCollection collection);
}

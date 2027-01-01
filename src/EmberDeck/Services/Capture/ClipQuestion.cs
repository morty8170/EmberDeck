namespace EmberDeck.Services.Capture;

/// <summary>When a phone or tablet may bring up the question about clips at the PC ("capture.replay" with "ask"): one question at a time, two minutes
/// at most, and after one that ended without a yes none from that device for ten minutes. In memory only. UI thread only.</summary>
internal sealed class ClipQuestion(TimeProvider clock)
{
    public static readonly TimeSpan Stands = TimeSpan.FromMinutes(2), Rests = TimeSpan.FromMinutes(10);
    /// <summary>This device's own question is there already.</summary>
    public const string Asked = "asked";
    private readonly Dictionary<string, long> _ended = new(StringComparer.Ordinal);
    private (string Device, long Since)? _open;

    /// <summary>Null: it comes up now. Else <see cref="Asked"/>, "busy" (another device's is there) or "declined" (it ended without a yes).</summary>
    public string? Ask(string device)
    {
        if (_open is { } old && clock.GetElapsedTime(old.Since) >= Stands) End(old.Since + (long)(Stands.TotalSeconds * clock.TimestampFrequency));
        if (_open is { } open) return open.Device == device ? Asked : "busy";
        if (_ended.TryGetValue(device, out var at) && clock.GetElapsedTime(at) < Rests) return "declined";
        _open = (device, clock.GetTimestamp());
        return null;
    }

    /// <summary>The person closed it without a yes.</summary>
    /// <returns>The device whose question it was; null: none, it was a tap on the PC's own key.</returns>
    public string? NotNow()
    {
        var device = _open?.Device;
        End(clock.GetTimestamp());
        return device;
    }
    private void End(long at)
    {
        if (_open is not { } open) return;
        _ended[open.Device] = at;
        _open = null;
    }
}

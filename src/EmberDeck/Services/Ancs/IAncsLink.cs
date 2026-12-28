namespace EmberDeck.Services.Ancs;

/// <summary>How a step of an <see cref="IAncsLink"/> ended.</summary>
public enum AncsLinkResult
{
    Ok,
    /// <summary>This PC has no Bluetooth that can do it.</summary>
    NoBluetooth,
    /// <summary>Bluetooth is switched off.</summary>
    RadioOff,
    /// <summary>The chosen iPhone is not paired with Windows (any more), or none was chosen.</summary>
    NotPaired,
    /// <summary>The iPhone is there but does not hand its notifications out: sharing is off, or the pairing is not a lasting
    /// one.</summary>
    NotShared,
    /// <summary>The iPhone is not near.</summary>
    Unreachable,
    Failed,
}

/// <summary>The two streams of an iPhone's notification service.</summary>
public enum AncsStream
{
    /// <summary>Answers to requests. Subscribed first: the first events come the moment the other one is.</summary>
    Data,
    /// <summary>That a notification came, changed or went.</summary>
    Notifications,
}

/// <summary>What became of a written request: it did not arrive (the link is gone), or it did, with the iPhone's error code if
/// it refused.</summary>
public readonly record struct AncsWrite(bool Arrived, byte? Error = null);

/// <summary>
/// One connection to an iPhone's notification service (Apple Notification Center Service over Bluetooth Low Energy), as raw
/// bytes: everything that touches Bluetooth is behind this, so protocol, state machine and rules are tested with a phone that
/// exists only in a test. Used once: open, subscribe twice, write, dispose. The events come on any thread, also before the
/// call that caused them has returned.
/// </summary>
public interface IAncsLink : IAsyncDisposable
{
    /// <summary>A packet of <see cref="AncsStream.Notifications"/>.</summary>
    event Action<byte[]>? NotificationArrived;
    /// <summary>A piece of an answer on <see cref="AncsStream.Data"/>; perhaps of an answer another program asked for.</summary>
    event Action<byte[]>? DataArrived;
    /// <summary>The connection or the service is gone: this link is of no more use.</summary>
    event Action? Lost;

    Task<AncsLinkResult> OpenAsync(CancellationToken stop);
    Task<AncsLinkResult> SubscribeAsync(AncsStream stream, CancellationToken stop);
    /// <summary>Writes one request and waits until the iPhone took or refused it. One at a time.</summary>
    Task<AncsWrite> WriteAsync(byte[] command, CancellationToken stop);
}

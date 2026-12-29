using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>What <see cref="RemoteNotices.Handle"/> makes of a request: the sealed answer, or none (the phone gets a plain 404)
/// with the word of <see cref="RemoteRefusalCodes"/> the diagnosis counts, if any.</summary>
public readonly record struct NotifyReply(JsonObject? Answer, string? Refusal);

/// <summary>
/// The desk for the notifications the EmberDeck app on Android phones sends (<c>POST /api/app/notify</c>,
/// RemoteServer.Notify.cs; THREAT_MODEL T46). It opens a request with the device's key, decides whether it is new and whether
/// the phone may send, and puts the notices into the <see cref="PhoneInbox"/>. One for the whole program: the numbers live
/// as long as EmberDeck runs, whatever the server's listeners do.
/// <para><b>New or repeated.</b> Each phone has an epoch (16 random bytes of this run) and the highest number taken under it,
/// both in memory only. A request counts once, and its number is used up before anything else is looked at. A new epoch
/// starts whenever the PC drops this phone's notices by itself, so nothing from before a switched-off right is new after it
/// came back.</para>
/// <para><b>One lock per phone</b> covers the number, reading the right and the inbox. Whoever takes a right away stores that
/// first and then calls <see cref="Sync"/>: a request in progress is dropped with the rest, a later one hears "off".</para>
/// <para>Nothing of a request is ever logged. Any thread; <see cref="Handle"/> never on the interface's.</para>
/// </summary>
public sealed class RemoteNotices
{
    /// <summary>New requests of one phone: at once, and per second on average.</summary>
    public const int Burst = 10, PerSecond = 1;
    /// <summary>What "slow" tells the phone to wait, in seconds.</summary>
    public const int SlowSeconds = 10;
    private const long LastSeq = 9_007_199_254_740_991;

    /// <summary>What is known of one phone. Kept after the phone is gone (some bytes), so its lock never changes.</summary>
    private sealed class Phone
    {
        public string? Epoch;
        public long Last;
        /// <summary>The right was on under this epoch: there may be notices, and requests under way.</summary>
        public bool Served;
        public double Tokens = Burst;
        public long Filled;

        public void Renew() => (Epoch, Last, Served) = (null, 0, false);
    }

    private readonly object _gate = new();
    private readonly Dictionary<string, Phone> _phones = new(StringComparer.Ordinal);
    private readonly RemoteDeviceStore _devices;
    private readonly PhoneInbox _inbox;
    private readonly Func<RemoteDevice, bool> _allowed;
    private readonly TimeProvider _clock;

    /// <param name="devices">The one device list of this data folder.</param>
    /// <param name="inbox">Where the notices go.</param>
    /// <param name="allowed">The device's right "Mitteilungen dieses Handys zeigen" (and whether EmberDeck shows notices at
    /// all), asked for every request with the device as it is stored at that moment.</param>
    /// <param name="clock">The clock (tests).</param>
    public RemoteNotices(RemoteDeviceStore devices, PhoneInbox inbox, Func<RemoteDevice, bool> allowed, TimeProvider? clock = null)
    {
        _devices = devices ?? throw new ArgumentNullException(nameof(devices));
        _inbox = inbox ?? throw new ArgumentNullException(nameof(inbox));
        _allowed = allowed ?? throw new ArgumentNullException(nameof(allowed));
        _clock = clock ?? TimeProvider.System;
    }

    /// <summary>One request's body. Once it opened there is always a sealed answer, whatever the message holds.</summary>
    /// <exception cref="InvalidOperationException">The device list cannot be read right now.</exception>
    public NotifyReply Handle(JsonObject body)
    {
        if (RemoteNotifyCrypto.Read(body) is not { } request) return default;
        // Devices unused for 90 days count as removed, as at the sign-in; their notices go with them.
        if (_devices.ExpireInactive(_clock.GetUtcNow()) > 0) Sync();
        if (_devices.Find(request.Device) is not { } device) return new NotifyReply(null, RemoteRefusalCodes.Revoked);
        try
        {
            if (RemoteNotifyCrypto.Open(device.Key, request) is not { } plain) return new NotifyReply(null, RemoteRefusalCodes.Mac);
            try { return new NotifyReply(RemoteNotifyCrypto.SealAnswer(device.Key, request, Take(request, plain)), null); }
            finally { CryptographicOperations.ZeroMemory(plain); }
        }
        finally { CryptographicOperations.ZeroMemory(device.Key); }
    }

    /// <summary>The device list or a right changed (stored already): the notices of every phone that may not send any more go,
    /// and it gets a new epoch. Call it after every such change; calling it too often does no harm.</summary>
    public void Sync()
    {
        (string Id, Phone Phone)[] all;
        lock (_gate) all = [.. _phones.Select(p => (p.Key, p.Value))];
        foreach (var (id, phone) in all)
            lock (phone)
            {
                bool on;
                try { on = Allowed(id); }
                // Not known counts as no: the phone hears "again" and sends its list once more.
                catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-notices", ex); on = false; }
                if (!on) Drop(id, phone);
            }
    }

    /// <summary>What becomes of a request that opened (contract, sections 4 and 6). The order is the rule: the number is used
    /// up first, "off" comes before everything else a phone could learn, and a repeated request costs no rate.</summary>
    private NotifyAnswer Take(NotifyRequest request, byte[] plain)
    {
        Phone? phone;
        lock (_gate)
            if (!_phones.TryGetValue(request.Device, out phone)) _phones[request.Device] = phone = new Phone { Filled = _clock.GetTimestamp() };
        lock (phone)
        {
            // Read before anything changes: a list that cannot be read leaves everything as it was.
            var on = Allowed(request.Device);
            var fresh = request.Epoch == phone.Epoch && request.Seq > phone.Last;
            if (fresh)
            {
                phone.Last = request.Seq;
                // No number is left: the next request needs another epoch. The notices stay.
                if (phone.Last == LastSeq) (phone.Epoch, phone.Last) = (null, 0);
            }
            // Nobody called Sync for a right that is off now.
            if (!on && phone.Served) Drop(request.Device, phone);
            if (!on) return Answer(phone, NotifyCodes.Off);
            phone.Served = true;
            if (!fresh) return Answer(phone, NotifyCodes.Again);
            if (!TakeRate(phone)) return Answer(phone, NotifyCodes.Slow) with { WaitSeconds = SlowSeconds };
            if (NotifyMessage.Read(plain) is not { } message) return Answer(phone, NotifyCodes.Bad);
            var now = _clock.GetUtcNow();
            _inbox.Put(Name(request.Device), [.. message.List.Select(n => new PhoneItem(n.Id, n.App, n.Kind, n.Title, n.Text, now - TimeSpan.FromSeconds(n.AgeSeconds), n.Quiet))], message.Gone, message.All);
            return Answer(phone, NotifyCodes.Ok);
        }
    }

    /// <summary>The device as it is stored now (never the copy the request was opened with) exists and has the right.</summary>
    private bool Allowed(string id)
    {
        if (_devices.Find(id) is not { } device) return false;
        CryptographicOperations.ZeroMemory(device.Key);
        return _allowed(device);
    }

    /// <summary>Every answer names the epoch and the next number as they are now; a missing epoch is made here.</summary>
    private static NotifyAnswer Answer(Phone phone, string code) =>
        new(code, phone.Epoch ??= RemoteCrypto.B64Url(RemoteCrypto.Random(RemoteNotifyCrypto.EpochBytes)), phone.Last + 1);

    private void Drop(string id, Phone phone)
    {
        phone.Renew();
        _inbox.Drop(Name(id));
    }

    private bool TakeRate(Phone phone)
    {
        var now = _clock.GetTimestamp();
        phone.Tokens = Math.Min(Burst, phone.Tokens + _clock.GetElapsedTime(phone.Filled, now).TotalSeconds * PerSecond);
        phone.Filled = now;
        if (phone.Tokens < 1) return false;
        phone.Tokens--;
        return true;
    }

    private static string Name(string id) => "android:" + id;
}

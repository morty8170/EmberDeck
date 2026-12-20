using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Outcome of a handover redemption (<see cref="RemoteHandover.Redeem"/>). <see cref="Ok"/>: send the answer and
/// close 4000; <see cref="Refused"/>: close 4401; <see cref="Revoked"/>: the device is gone, close 4403;
/// <see cref="Locked"/>: too many failed redemptions, close 4429.</summary>
public enum HandoverResult { Ok, Refused, Revoked, Locked }

/// <summary>
/// The one-tap handover of the remote access ("Auch unterwegs nutzen", THREAT_MODEL T38): a browser page that is paired
/// (signed in on any listener) hands its device over to the PC's VPN address without a new pairing. A browser keeps its
/// key per page origin and the VPN address is another origin, so the device's key is never copied there; instead:
/// <list type="number">
/// <item>The signed-in page asks for a nonce (<see cref="StartMethod"/>, a signed command): <see cref="Issue"/> keeps
/// it for the device, <see cref="Lifetime"/> long, one per device, a new one every <see cref="StartGap"/> at most.</item>
/// <item>The page works out the token <c>t = Hmac(Kpage, "handover", nonce)</c> with the key it signed in with
/// (<see cref="Token"/>; the nonce alone, which went over the unencrypted Wi-Fi, is worth nothing) and opens the VPN
/// address with <c>#handover=&lt;device&gt;.&lt;nonce&gt;.&lt;t&gt;</c> (a fragment never reaches a server; the new page
/// removes it at once).</item>
/// <item>There, on the VPN listener only, it sends <c>{"t":"handover","device","nonce","nonceC","proof":Hmac(t,"redeem",nonceS,nonceC)}</c>
/// after the challenge. <see cref="Redeem"/> takes the offer (single use, whatever the outcome), checks device, time and
/// proof and answers <c>{"t":"handedOver","device","key":VpnKey ⊕ Hmac(t,"wrap",nonceS,nonceC),"mac":Hmac(VpnKey,"handedOver",nonceS,nonceC)}</c>:
/// the device's own credential for the VPN listener (<see cref="VpnKey"/>), readable only with t and bound to this
/// connection's nonces.</item>
/// </list>
/// The VPN key signs in only on the VPN listener (<see cref="RemoteAuth.AcceptVpnKey"/>), for the same device record with
/// the same rights; removing the device ends it. Failed redemptions count for all devices together: after
/// <see cref="FailuresAllowed"/> within <see cref="FailureWindow"/> none is taken for <see cref="LockTime"/>. Thread-safe;
/// nonces, tokens and keys are never logged.
/// </summary>
public sealed class RemoteHandover
{
    /// <summary>The device command that asks for a nonce (RemoteServer answers it itself, never the command table).</summary>
    public const string StartMethod = "handover.start";
    /// <summary>How long a nonce may be redeemed.</summary>
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);
    /// <summary>A device asks again at most this often (a new nonce replaces its old one).</summary>
    public static readonly TimeSpan StartGap = TimeSpan.FromSeconds(3);
    /// <summary>Open nonces at most (the oldest goes first).</summary>
    internal const int MaxOffers = 64;
    /// <summary>Failed redemptions of all devices together before none is taken for <see cref="LockTime"/>.</summary>
    internal const int FailuresAllowed = 10;
    internal static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(10), LockTime = TimeSpan.FromMinutes(10);
    /// <summary>Bytes of a nonce (128 bits).</summary>
    internal const int NonceBytes = 16;

    private sealed record Offer(string DeviceId, bool ViaVpnKey, DateTimeOffset Expires);

    private readonly object _gate = new();
    private readonly Dictionary<string, Offer> _offers = new(StringComparer.Ordinal);
    private readonly Dictionary<string, DateTimeOffset> _lastStart = new(StringComparer.Ordinal);
    private readonly Queue<DateTimeOffset> _failures = new();
    private DateTimeOffset _lockedUntil;

    /// <summary>The device's credential for the VPN listener: Hmac(K, "vpn-key"). Derived, never stored: the PC works it
    /// out from the device's key when such a page signs in; a browser keeps it for the VPN origin only.</summary>
    public static byte[] VpnKey(byte[] deviceKey) => RemoteCrypto.Hmac(deviceKey ?? throw new ArgumentNullException(nameof(deviceKey)), "vpn-key");

    /// <summary>The handover token of a nonce: Hmac(Kpage, "handover", nonce) with the key the asking page signed in with
    /// (the device's key, or its VPN key for a page on the VPN address).</summary>
    internal static byte[] Token(byte[] pageKey, string nonce) => RemoteCrypto.Hmac(pageKey, "handover", nonce);

    /// <summary>A new nonce for <paramref name="deviceId"/> (it replaces the device's earlier one); null when the device
    /// asked less than <see cref="StartGap"/> ago. <paramref name="viaVpnKey"/>: the asking session signed in with the
    /// device's VPN key (a page on the VPN address hands over to its own home-screen app).</summary>
    public string? Issue(string deviceId, bool viaVpnKey, DateTimeOffset now)
    {
        if (!RemoteDeviceStore.ValidId(deviceId)) throw new ArgumentException("Not a device id.", nameof(deviceId));
        lock (_gate)
        {
            Purge(now);
            if (_lastStart.TryGetValue(deviceId, out var last) && now - last < StartGap) return null;
            _lastStart[deviceId] = now;
            foreach (var old in _offers.Where(o => o.Value.DeviceId == deviceId).Select(o => o.Key).ToList()) _offers.Remove(old);
            if (_offers.Count >= MaxOffers) _offers.Remove(_offers.MinBy(o => o.Value.Expires).Key);
            var nonce = RemoteCrypto.B64Url(RemoteCrypto.Random(NonceBytes));
            _offers[nonce] = new Offer(deviceId, viaVpnKey, now + Lifetime);
            return nonce;
        }
    }

    /// <summary>Open nonces (tests).</summary>
    internal int Open { get { lock (_gate) return _offers.Count; } }

    /// <summary>Checks a handover frame against this connection's challenge (<paramref name="nonceS"/>, already taken by
    /// the caller): the offer is used up by the try. Only the VPN listener may call this (RemoteServer).</summary>
    public HandoverResult Redeem(string nonceS, JsonNode? message, RemoteDeviceStore store, DateTimeOffset now, out JsonObject? answer)
    {
        ArgumentException.ThrowIfNullOrEmpty(nonceS);
        ArgumentNullException.ThrowIfNull(store);
        answer = null;
        string id, nonce, nonceC;
        byte[] proof;
        Offer? offer;
        lock (_gate)
        {
            Purge(now);
            if (now < _lockedUntil) return HandoverResult.Locked;
            if (message is not JsonObject frame || Text(frame, "t") != "handover" || Text(frame, "device") is not { } givenId || !RemoteDeviceStore.ValidId(givenId)
                || Text(frame, "nonce") is not { } givenNonce || !RemoteCrypto.TryFromB64Url(givenNonce, NonceBytes, out _)
                || Text(frame, "nonceC") is not { } givenC || !RemoteAuth.ValidClientNonce(givenC)
                || !RemoteCrypto.TryFromB64Url(Text(frame, "proof"), 32, out var givenProof))
                return FailLocked(now);
            // Single use: the offer goes with this try, whatever follows.
            if (!_offers.Remove(givenNonce, out offer) || offer.DeviceId != givenId || now >= offer.Expires) return FailLocked(now);
            (id, nonce, nonceC, proof) = (givenId, givenNonce, givenC, givenProof);
        }
        store.ExpireInactive(now);
        if (store.Find(id) is not { } device) return HandoverResult.Revoked;
        var pageKey = offer.ViaVpnKey ? VpnKey(device.Key) : device.Key;
        var token = Token(pageKey, nonce);
        try
        {
            if (!RemoteCrypto.SameMac(RemoteCrypto.Hmac(token, "redeem", nonceS, nonceC), proof))
            {
                lock (_gate) return FailLocked(now);
            }
            var vpnKey = VpnKey(device.Key);
            var wrap = RemoteCrypto.Hmac(token, "wrap", nonceS, nonceC);
            var wrapped = new byte[vpnKey.Length];
            for (var i = 0; i < wrapped.Length; i++) wrapped[i] = (byte)(vpnKey[i] ^ wrap[i]);
            answer = new JsonObject
            {
                ["t"] = "handedOver",
                ["device"] = id,
                ["key"] = RemoteCrypto.B64Url(wrapped),
                ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(vpnKey, "handedOver", nonceS, nonceC)),
            };
            CryptographicOperations.ZeroMemory(vpnKey);
            CryptographicOperations.ZeroMemory(wrap);
            CryptographicOperations.ZeroMemory(wrapped);
            return HandoverResult.Ok;
        }
        finally
        {
            CryptographicOperations.ZeroMemory(token);
            if (offer.ViaVpnKey) CryptographicOperations.ZeroMemory(pageKey);
        }
    }

    /// <summary>Forgets every open nonce (the VPN listener stopped, or a device was removed).</summary>
    public void Clear()
    {
        lock (_gate) _offers.Clear();
    }

    /// <summary>One failed redemption (inside the gate); after <see cref="FailuresAllowed"/> within the window, none is
    /// taken for <see cref="LockTime"/> and every open nonce goes.</summary>
    private HandoverResult FailLocked(DateTimeOffset now)
    {
        _failures.Enqueue(now);
        while (_failures.Count > 0 && now - _failures.Peek() > FailureWindow) _failures.Dequeue();
        if (_failures.Count < FailuresAllowed) return HandoverResult.Refused;
        _lockedUntil = now + LockTime;
        _failures.Clear();
        _offers.Clear();
        return HandoverResult.Locked;
    }

    private void Purge(DateTimeOffset now)
    {
        foreach (var gone in _offers.Where(o => now >= o.Value.Expires).Select(o => o.Key).ToList()) _offers.Remove(gone);
        foreach (var quiet in _lastStart.Where(s => now - s.Value >= StartGap).Select(s => s.Key).ToList()) _lastStart.Remove(quiet);
    }

    private static string? Text(JsonObject frame, string key) =>
        frame[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}

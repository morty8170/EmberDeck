using System.Globalization;
using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Outcome of a sign-in. <see cref="Ok"/>: send ready; <see cref="Wrong"/>: close 4401;
/// <see cref="Revoked"/>: device unknown, removed or expired, close 4403 (the device pairs again);
/// <see cref="NoChallenge"/>: no unused challenge on this connection, close 4401.</summary>
public enum AuthResult { Ok, Wrong, Revoked, NoChallenge }

/// <summary>Check of one command frame. Only <see cref="Ok"/> may run; <see cref="Repeated"/> (seq not above the last
/// accepted one) is dropped silently; <see cref="BadMac"/> and <see cref="NotSignedIn"/> are refused.</summary>
public enum CommandCheck { Ok, Repeated, BadMac, NotSignedIn }

/// <summary>WebSocket close codes of protocol v1 (the same in src/ui/src/remote/protocol.ts).</summary>
public static class RemoteCloseCodes
{
    /// <summary>Pairing done: the device signs in on a new connection.</summary>
    public const int Paired = 4000;
    public const int AuthFailed = 4401;
    /// <summary>Device removed or expired: pair again.</summary>
    public const int Revoked = 4403;
    /// <summary>No sign-in within <see cref="RemoteAuth.SignInTimeout"/>.</summary>
    public const int SignInTimeout = 4408;
    public const int PairingClosed = 4409;
    public const int TooManyAttempts = 4429;
    /// <summary>The PC updates or EmberDeck ends.</summary>
    public const int Shutdown = 4503;
    /// <summary>Frame too large (standard code "message too big").</summary>
    public const int TooBig = 1009;
}

/// <summary>
/// Challenge-response sign-in and command MACs of one connection (E9, SR-12, SR-16), protocol v1:
/// the server sends <see cref="ChallengeFrame"/> with a fresh nonceS; the device answers
/// <c>{"t":"auth","device","nonceC","mac":Hmac(K,"auth",nonceS,nonceC)}</c>. Each challenge answers exactly one try
/// (sign-in or pairing, <see cref="TakeChallenge"/>), so a recorded frame never fits again. After sign-in every command
/// carries <c>mac = Hmac(Ks, seq, method, a)</c> with <c>Ks = Hmac(K,"sess",nonceS,nonceC)</c> and a seq above the last
/// accepted one. Thread-safe. Keys, nonces and MACs are never logged.
/// </summary>
public sealed class RemoteAuth
{
    /// <summary>Bytes of the server nonce (128 bits).</summary>
    public const int NonceBytes = 16;
    /// <summary>The device's nonce: 128 to 256 bits.</summary>
    public const int MinClientNonceBytes = 16, MaxClientNonceBytes = 32;
    /// <summary>Largest seq: JavaScript's Number.MAX_SAFE_INTEGER (the device counts in a JS number).</summary>
    public const long MaxSeq = 9_007_199_254_740_991;
    /// <summary>Longest method name in a command frame.</summary>
    public const int MethodLimit = 64;
    /// <summary>Time a connection has to sign in or pair after the challenge (else close 4408).</summary>
    public static readonly TimeSpan SignInTimeout = TimeSpan.FromSeconds(5);

    private readonly object _gate = new();
    private string? _nonceS;
    private byte[]? _sessionKey;
    private long _lastSeq;

    /// <summary>The signed-in device (as it was stored when it signed in); null before sign-in.</summary>
    public RemoteDevice? Device { get; private set; }

    /// <summary>A connection of the remote access's VPN listener: besides the device's key it accepts the device's VPN key
    /// (<see cref="RemoteHandover.VpnKey"/>, the credential a browser got through the one-tap handover). Never on the LAN
    /// or loopback listener, so that credential is worth nothing outside the VPN.</summary>
    public bool AcceptVpnKey { get; init; }

    /// <summary>The session signed in with the device's VPN key (a handed-over browser page), not its own key.</summary>
    public bool VpnKeyUsed { get { lock (_gate) return _vpnKeyUsed; } }
    private bool _vpnKeyUsed;

    /// <summary>The session key Ks (tests compare it with the protocol vector).</summary>
    internal byte[]? SessionKey { get { lock (_gate) return _sessionKey?.ToArray(); } }

    /// <summary>What the ready frame carries as <c>mac</c> after a sign-in: base64url of Hmac(K, "ready", nonceS, nonceC).
    /// Only a host that holds the device's key can give it, so the device trusts the frame – and a close code after it –
    /// only with it (integration I1, B13: a program on the cable's port or the network cannot pass for the PC). Null
    /// before a sign-in.</summary>
    public string? ReadyMac { get { lock (_gate) return _readyMac; } }
    private string? _readyMac;

    /// <summary>A fresh server nonce for this connection (base64url, 128 bits). It starts over: a previous unused nonce
    /// is void and a signed-in session ends (fail closed: no command passes until the device signs in again).</summary>
    public string NewChallenge() => NewChallenge(RemoteCrypto.B64Url(RemoteCrypto.Random(NonceBytes)));

    internal string NewChallenge(string nonceS)
    {
        lock (_gate)
        {
            EndSession();
            _nonceS = nonceS;
            return nonceS;
        }
    }

    /// <summary>Takes the unused challenge for a pairing try (RemotePairing.TryVerify); null when there is none. The
    /// connection can no longer sign in with it.</summary>
    public string? TakeChallenge()
    {
        lock (_gate)
        {
            var nonceS = _nonceS;
            _nonceS = null;
            return nonceS;
        }
    }

    /// <summary>The challenge frame <c>{"t":"challenge","v":1,"nonceS"}</c>.</summary>
    public static JsonObject ChallengeFrame(string nonceS) => new() { ["t"] = "challenge", ["v"] = 1, ["nonceS"] = nonceS };

    public AuthResult Authenticate(JsonNode? message, RemoteDeviceStore store) => Authenticate(message, store, DateTimeOffset.UtcNow);

    /// <summary>
    /// Checks an auth frame against this connection's challenge, which is used up by the try whatever its outcome.
    /// Devices unused for 90 days are expired first, so they count as removed. On success the device is marked as seen
    /// (with the size it reported in hello, if given) and the session key is derived. The session is opened only after
    /// every store step succeeded: when the store throws (file not writable or readable), the exception propagates and
    /// the connection stays signed out (fail closed).
    /// </summary>
    public AuthResult Authenticate(JsonNode? message, RemoteDeviceStore store, DateTimeOffset now, Viewport? viewport = null) =>
        Authenticate(message, store, now, viewport, keepClient: true, client: null);

    /// <summary>As <see cref="Authenticate(JsonNode?, RemoteDeviceStore, DateTimeOffset, Viewport?)"/>, and the same store
    /// write keeps what the device's hello said it runs as (<paramref name="client"/>, RemoteServer.ReadClient; null: a
    /// browser). Only the sign-in fields of the current record change (RemoteDeviceStore.Touch), so a change of the
    /// device's rights made on the PC meanwhile is never written back over. Display and diagnosis only, never rights.</summary>
    public AuthResult Authenticate(JsonNode? message, RemoteDeviceStore store, DateTimeOffset now, Viewport? viewport, string? client) =>
        Authenticate(message, store, now, viewport, keepClient: false, client);

    private AuthResult Authenticate(JsonNode? message, RemoteDeviceStore store, DateTimeOffset now, Viewport? viewport, bool keepClient, string? client)
    {
        ArgumentNullException.ThrowIfNull(store);
        lock (_gate)
        {
            var nonceS = _nonceS;
            _nonceS = null;
            if (nonceS == null || Device != null) return AuthResult.NoChallenge;
            if (message is not JsonObject frame || Text(frame, "t") != "auth" || Text(frame, "device") is not { } id || !RemoteDeviceStore.ValidId(id)
                || Text(frame, "nonceC") is not { } nonceC || !ValidClientNonce(nonceC) || !RemoteCrypto.TryFromB64Url(Text(frame, "mac"), 32, out var mac))
                return AuthResult.Wrong;
            store.ExpireInactive(now);
            if (store.Find(id) is not { } device) return AuthResult.Revoked;
            // The device's own key, or on the VPN listener its VPN key (a handed-over browser page): the same device record,
            // the same rights; removing the device ends both.
            var key = device.Key;
            var vpnKey = false;
            if (!RemoteCrypto.SameMac(RemoteCrypto.Hmac(key, "auth", nonceS, nonceC), mac))
            {
                if (!AcceptVpnKey) return AuthResult.Wrong;
                key = RemoteHandover.VpnKey(device.Key);
                if (!RemoteCrypto.SameMac(RemoteCrypto.Hmac(key, "auth", nonceS, nonceC), mac))
                {
                    CryptographicOperations.ZeroMemory(key);
                    return AuthResult.Wrong;
                }
                vpnKey = true;
            }
            var sessionKey = RemoteCrypto.Hmac(key, "sess", nonceS, nonceC);
            RemoteDevice seen;
            try
            {
                if (keepClient) store.Touch(id, now, viewport);
                else store.Touch(id, now, viewport, client);
                seen = store.Find(id) ?? device;
            }
            catch
            {
                CryptographicOperations.ZeroMemory(sessionKey);
                if (vpnKey) CryptographicOperations.ZeroMemory(key);
                throw;
            }
            _sessionKey = sessionKey;
            _readyMac = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key, "ready", nonceS, nonceC));
            if (vpnKey) CryptographicOperations.ZeroMemory(key);
            _vpnKeyUsed = vpnKey;
            _lastSeq = 0;
            Device = seen;
            return AuthResult.Ok;
        }
    }

    /// <summary>Reads a command frame's seq strictly: a JSON number written as a plain integer within 1 … 2^53 − 1. Not
    /// 1.5, 1e0, 1.0, a string or a boolean.</summary>
    public static bool TryReadSeq(JsonNode? value, out long seq)
    {
        seq = 0;
        return value is JsonValue number && number.GetValueKind() == JsonValueKind.Number && number.TryGetValue(out seq) && seq is >= 1 and <= MaxSeq;
    }

    /// <summary>Checks a whole command frame <c>{"id","seq","method","a","mac"}</c>: seq read with <see cref="TryReadSeq"/>,
    /// method, a (the arguments as JSON text) and mac as strings; anything else is refused as <see cref="CommandCheck.BadMac"/>
    /// (or <see cref="CommandCheck.NotSignedIn"/> before sign-in).</summary>
    public CommandCheck VerifyCommand(JsonNode? frame)
    {
        if (frame is JsonObject command && TryReadSeq(command["seq"], out var seq) && Text(command, "method") is { } method
            && Text(command, "a") is { } a && Text(command, "mac") is { } mac)
            return VerifyCommand(seq, method, a, mac);
        lock (_gate) return _sessionKey == null ? CommandCheck.NotSignedIn : CommandCheck.BadMac;
    }

    /// <summary>
    /// Checks one command frame <c>{"id","seq","method","a","mac"}</c>: the MAC over seq (decimal), method and the
    /// arguments exactly as sent (<paramref name="a"/>, JSON text) with the session key, then seq above the last accepted
    /// one. A refused frame changes nothing, so a forged frame cannot block the genuine one.
    /// </summary>
    public CommandCheck VerifyCommand(long seq, string method, string a, string mac)
    {
        lock (_gate)
        {
            if (_sessionKey == null) return CommandCheck.NotSignedIn;
            if (seq is < 1 or > MaxSeq || !ValidMethod(method) || a == null || !RemoteCrypto.TryFromB64Url(mac, 32, out var received)) return CommandCheck.BadMac;
            if (!RemoteCrypto.SameMac(RemoteCrypto.Hmac(_sessionKey, seq.ToString(CultureInfo.InvariantCulture), method, a), received)) return CommandCheck.BadMac;
            if (seq <= _lastSeq) return CommandCheck.Repeated;
            _lastSeq = seq;
            return CommandCheck.Ok;
        }
    }

    /// <summary>A frame of the host signed with the session key: base64url of Hmac(Ks, parts…) (the "vpn" frame,
    /// RemoteServer.VpnFrame; the page checks it with protocol.ts). Null while no session is open.</summary>
    public string? Sign(params string[] parts)
    {
        lock (_gate) return _sessionKey == null ? null : RemoteCrypto.B64Url(RemoteCrypto.Hmac(_sessionKey, parts));
    }

    /// <summary>Ends the session: the session key is wiped and no further command passes.</summary>
    public void SignOut()
    {
        lock (_gate)
        {
            EndSession();
            _nonceS = null;
        }
    }

    private void EndSession()
    {
        if (_sessionKey != null) CryptographicOperations.ZeroMemory(_sessionKey);
        _sessionKey = null;
        _readyMac = null;
        _vpnKeyUsed = false;
        _lastSeq = 0;
        Device = null;
    }

    /// <summary>A device nonce: canonical base64url of 16 to 32 bytes.</summary>
    public static bool ValidClientNonce(string? nonceC) =>
        RemoteCrypto.TryFromB64Url(nonceC, out var bytes) && bytes.Length is >= MinClientNonceBytes and <= MaxClientNonceBytes;

    /// <summary>Method names are dotted words ("media.control"): no line feed can shift the MAC's parts.</summary>
    private static bool ValidMethod(string? method) =>
        method is { Length: > 0 and <= MethodLimit } && method.All(c => c is (>= 'a' and <= 'z') or (>= 'A' and <= 'Z') or (>= '0' and <= '9') or '.' or '_' or '-');

    private static string? Text(JsonObject frame, string key) =>
        frame[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}

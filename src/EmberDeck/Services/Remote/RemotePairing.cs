using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Outcome of a pairing proof. <see cref="Ok"/>: ask the host (pairWait with the comparison code);
/// <see cref="Wrong"/>: close 4401; <see cref="Closed"/>: no open window, expired secret or too many wrong proofs, close
/// 4409; <see cref="Locked"/>: too many closed windows, close 4429.</summary>
public enum PairResult { Ok, Wrong, Closed, Locked }

/// <summary>A pairing window as the PC shows it. <paramref name="QrSecretB64"/> goes into the QR code's fragment
/// (#pair=…, 128 bits, valid until <paramref name="Expires"/>, 120 s); <paramref name="ManualCode"/> is typed on the
/// device (80 bits, XXXX-XXXX-XXXX-XXXX, valid until <see cref="ManualExpires"/>, 10 minutes). The device uses the QR
/// secret's bytes, or the manual code's 10 decoded bytes (Crockford base32), as S in the pair proof.</summary>
public sealed record PairingOffer(string QrSecretB64, string ManualCode, DateTimeOffset Expires)
{
    public DateTimeOffset ManualExpires { get; init; }
    /// <summary>The one-time secret for a pairing over the cable (the USB assistant opens http://127.0.0.1:&lt;port&gt;/
    /// #pair=… on the phone through adb): 128 bits, valid until <see cref="Expires"/> (120 s), used up with the window,
    /// accepted only on the loopback listener. Null when the window was opened without it.</summary>
    public string? CableSecretB64 { get; init; }
    /// <summary>Which window this offer opened (a number counted up per window, never a secret): the USB assistant tells
    /// its own opening's pairing over the cable from any other (<see cref="RemotePairing.CableProven"/>,
    /// <see cref="RemotePairing.CableValid"/>).</summary>
    public long Window { get; init; }
    /// <summary>How the cable secret is used: "cable" (the page in the phone's browser) or "app" (the EmberDeck app, lane
    /// L2); null for a window without one. A pairing with the cable secret says it (<see cref="PendingPair.Via"/>).</summary>
    public string? CableVia { get; init; }
}

/// <summary>A proof that was right, waiting for the host's confirmation. <paramref name="Name"/> is the name exactly as
/// the device sent it (shown with hidden characters made visible, cleaned before it is stored); <paramref name="Via"/>
/// is "qr", "code", "cable" or "app" (<see cref="RemotePairVia"/>); <paramref name="Key"/> is the device key K = Hmac(S, "key", nonceS, nonceC);
/// <paramref name="Compare"/> is the six-digit comparison code both screens show.</summary>
public sealed record PendingPair(string Name, string Via, byte[] Key, string Compare)
{
    private int _answered;

    /// <summary>True only for the first answer: a pending pairing is confirmed or declined exactly once (its key is
    /// wiped afterwards).</summary>
    internal bool TryAnswer() => Interlocked.Exchange(ref _answered, 1) == 0;
}

/// <summary>
/// Pairing of phones and tablets (E8, SR-09, SR-10). One window at a time, opened only on the PC: a QR secret (120 s)
/// and a manual code (10 minutes). The first right proof uses the window up; nothing is stored until the host confirms
/// (<see cref="Confirm"/>). The sixth wrong proof closes the window; three windows closed that way within 15 minutes
/// lock pairing for 15 minutes. Thread-safe. Secrets, codes and nonces are never logged.
/// </summary>
public sealed class RemotePairing
{
    public static readonly TimeSpan QrLifetime = TimeSpan.FromSeconds(120);
    public static readonly TimeSpan ManualLifetime = TimeSpan.FromMinutes(10);
    /// <summary>Wrong proofs a window survives; the next one closes it.</summary>
    public const int WrongProofsAllowed = 5;
    /// <summary>Windows closed by wrong proofs within <see cref="LockWindow"/> that lock pairing.</summary>
    public const int ClosedWindowsToLock = 3;
    public static readonly TimeSpan LockWindow = TimeSpan.FromMinutes(15);
    public static readonly TimeSpan LockDuration = TimeSpan.FromMinutes(15);
    /// <summary>Bytes of the QR secret (128 bits).</summary>
    public const int QrSecretBytes = 16;
    /// <summary>Longest device name accepted in a pair frame (characters).</summary>
    public const int NameLimit = 64;

    private sealed class Window(long id, byte[] qr, DateTimeOffset qrExpires, byte[] manual, DateTimeOffset manualExpires, byte[]? cable, string? cableName, string? cableVia)
    {
        public long Id { get; } = id;
        public byte[] Qr { get; } = qr;
        public DateTimeOffset QrExpires { get; } = qrExpires;
        public byte[] Manual { get; } = manual;
        public DateTimeOffset ManualExpires { get; } = manualExpires;
        /// <summary>The cable secret (expires with the QR secret), and the name adb gave the device it was sent to.</summary>
        public byte[]? Cable { get; } = cable;
        public string? CableName { get; } = cableName;
        /// <summary>"cable" or "app": how a pairing with the cable secret is named.</summary>
        public string? CableVia { get; } = cableVia;
        public int Wrong { get; set; }
        /// <summary>Open while the longer-lived manual code is valid (the QR secret runs out first).</summary>
        public bool Open(DateTimeOffset now) => now < ManualExpires;
        public void Wipe()
        {
            CryptographicOperations.ZeroMemory(Qr);
            CryptographicOperations.ZeroMemory(Manual);
            if (Cable != null) CryptographicOperations.ZeroMemory(Cable);
        }
    }

    private readonly object _gate = new();
    private readonly Func<int, byte[]> _random;
    private Window? _window;
    private long _windows;
    private readonly List<DateTimeOffset> _closedByGuessing = [];
    private DateTimeOffset? _lockedUntil;

    public RemotePairing() : this(RemoteCrypto.Random) { }

    /// <param name="random">Source of the secrets and device ids (tests: fixed bytes of the protocol vector).</param>
    internal RemotePairing(Func<int, byte[]> random) => _random = random;

    /// <summary>Opens a new window (the previous one, if any, ends). Refused while pairing is locked. With
    /// <paramref name="cable"/> the window also holds a one-time cable secret (<see cref="PairingOffer.CableSecretB64"/>);
    /// <paramref name="cableName"/> is the name adb gave the device (shown and stored for a pairing with that secret);
    /// <paramref name="cableVia"/> says who uses the secret: "cable" (the browser) or "app" (the EmberDeck app), and the
    /// pairing is named so.</summary>
    /// <exception cref="InvalidOperationException">Too many wrong proofs (German message for the interface).</exception>
    /// <exception cref="ArgumentException">A way over the cable other than "cable" or "app".</exception>
    public PairingOffer Start(DateTimeOffset now, bool cable = false, string? cableName = null, string cableVia = RemotePairVia.Cable)
    {
        if (cableVia is not (RemotePairVia.Cable or RemotePairVia.App)) throw new ArgumentException("A pairing over the cable is named cable or app.", nameof(cableVia));
        lock (_gate)
        {
            if (Locked(now)) throw new InvalidOperationException("Zu viele falsche Kopplungsversuche. Bitte warte bis zu 15 Minuten.");
            CloseWindow();
            var qr = _random(QrSecretBytes);
            var manual = _random(RemoteCrypto.ManualCodeBytes);
            var wire = cable ? _random(QrSecretBytes) : null;
            var id = ++_windows;
            _window = new Window(id, qr.ToArray(), now + QrLifetime, manual.ToArray(), now + ManualLifetime, wire?.ToArray(), cable ? cableName : null, cable ? cableVia : null);
            var offer = new PairingOffer(RemoteCrypto.B64Url(qr), RemoteCrypto.Base32Code(manual), now + QrLifetime)
            {
                ManualExpires = now + ManualLifetime,
                CableSecretB64 = wire is null ? null : RemoteCrypto.B64Url(wire),
                Window = id,
                CableVia = cable ? cableVia : null,
            };
            CryptographicOperations.ZeroMemory(qr);
            CryptographicOperations.ZeroMemory(manual);
            if (wire != null) CryptographicOperations.ZeroMemory(wire);
            return offer;
        }
    }

    /// <summary>Ends the open window (dialog closed, pairing cancelled).</summary>
    public void Cancel()
    {
        lock (_gate) CloseWindow();
    }

    /// <summary>A window is open and at least one of its secrets has not run out.</summary>
    public bool IsOpen(DateTimeOffset now)
    {
        lock (_gate) return !Locked(now) && _window?.Open(now) == true;
    }

    /// <summary>The end of the lock, or null when pairing is not locked.</summary>
    public DateTimeOffset? LockedUntil(DateTimeOffset now)
    {
        lock (_gate) return Locked(now) ? _lockedUntil : null;
    }

    /// <summary>
    /// Checks a pair frame <c>{"t":"pair","nonceC","name","proof"}</c> against the open window, with the server nonce
    /// <paramref name="nonceS"/> of this connection (RemoteAuth.TakeChallenge). <paramref name="pending"/> is set only
    /// for <see cref="PairResult.Ok"/>; the window is then used up. A broken frame counts as a wrong proof; a right proof
    /// for a secret that has run out is <see cref="PairResult.Closed"/> and does not count. The cable secret counts only on
    /// the loopback listener (<paramref name="loopback"/>); a pairing with it is shown and stored under the name adb gave
    /// the device, when there is one.
    /// </summary>
    public PairResult TryVerify(string nonceS, JsonNode? message, DateTimeOffset now, out PendingPair? pending, bool loopback = false)
    {
        var result = Verify(nonceS, message, now, out pending, loopback, out var proven);
        if (proven is { } window)
        {
            try { CableProven?.Invoke(window); }
            catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Info("remote-pairing", "cable handler: " + ex.GetType().Name); }
        }
        return result;
    }

    /// <summary>A right proof with the cable secret of the window with this number arrived over the loopback listener
    /// (raised on the connection's thread, after the window is used up, before the host is asked): the page EmberDeck
    /// opened over the cable for exactly this window reached the PC. Carries no secret.</summary>
    public event Action<long>? CableProven;

    /// <summary>The window with this number is still the open one and its cable secret is valid for at least
    /// <paramref name="left"/> more (the USB assistant opens the same address again instead of a new window).</summary>
    public bool CableValid(long window, DateTimeOffset now, TimeSpan left)
    {
        lock (_gate)
            return !Locked(now) && _window is { Cable: not null } open && open.Id == window && now + left < open.QrExpires;
    }

    private PairResult Verify(string nonceS, JsonNode? message, DateTimeOffset now, out PendingPair? pending, bool loopback, out long? proven)
    {
        ArgumentException.ThrowIfNullOrEmpty(nonceS);
        pending = null;
        proven = null;
        lock (_gate)
        {
            if (Locked(now)) return PairResult.Locked;
            if (_window is not { } window || !window.Open(now)) { CloseWindow(); return PairResult.Closed; }
            if (message is not JsonObject frame || Text(frame, "t") != "pair" || Text(frame, "nonceC") is not { } nonceC || !RemoteAuth.ValidClientNonce(nonceC)
                || Text(frame, "name") is not { Length: > 0 and <= NameLimit } name || !RemoteCrypto.TryFromB64Url(Text(frame, "proof"), 32, out var proof))
                return Wrong(window, now);

            // Every secret is always checked, in constant time each (the cable secret only counts over the cable).
            var byQr = RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Qr, "pair", nonceS, nonceC, name), proof);
            var byCode = RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Manual, "pair", nonceS, nonceC, name), proof);
            var byCable = window.Cable != null && RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Cable, "pair", nonceS, nonceC, name), proof) && loopback;
            byte[] secret;
            string via;
            if (byQr) { if (now >= window.QrExpires) return PairResult.Closed; secret = window.Qr; via = "qr"; }
            else if (byCode) { if (now >= window.ManualExpires) return PairResult.Closed; secret = window.Manual; via = "code"; }
            else if (byCable) { if (now >= window.QrExpires) return PairResult.Closed; secret = window.Cable!; via = window.CableVia ?? RemotePairVia.Cable; name = window.CableName ?? name; }
            else return Wrong(window, now);

            pending = new PendingPair(name, via, RemoteCrypto.Hmac(secret, "key", nonceS, nonceC), RemoteCrypto.CompareCode(secret, nonceS, nonceC));
            if (byCable) proven = window.Id;
            CloseWindow();
            return PairResult.Ok;
        }
    }

    /// <summary>
    /// The host's answer to a right proof (RemotePairPrompt.Ask). Null answer ("Abbrechen"): nothing is stored. Otherwise
    /// the device is stored with a new id, the cleaned name, the chosen rights (tier, data areas and each right of its
    /// own, normalized; the dialog preselects the device defaults) and layout (null = a new automatic layout is still to
    /// be assigned). The pending key is wiped either way; a pending pairing can be answered only once.
    /// </summary>
    /// <returns>The stored device, or null when the host declined.</returns>
    /// <exception cref="ArgumentException">The pending pairing was answered already.</exception>
    public RemoteDevice? Confirm(PendingPair pending, (RemoteDefaults Grants, string? LayoutChoice)? answer, string? form, Viewport? viewport,
        RemoteDeviceStore store, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(pending);
        ArgumentNullException.ThrowIfNull(store);
        if (!pending.TryAnswer()) throw new ArgumentException("This pairing was answered already.", nameof(pending));
        try
        {
            if (answer is not { } yes) return null;
            var kind = form == "tablet" ? "tablet" : "phone";
            var id = RemoteCrypto.B64Url(_random(16));
            store.Add(yes.Grants.ApplyTo(new RemoteDevice(id, RemoteDeviceStore.CleanName(pending.Name, RemoteDeviceStore.DefaultName(kind)), kind, RemoteTier.View,
                RemoteScopes.Default, false, yes.LayoutChoice, viewport, pending.Key, now, now)));
            return store.Find(id);
        }
        finally { CryptographicOperations.ZeroMemory(pending.Key); }
    }

    /// <summary>Counts a wrong proof; the sixth closes the window, the third such window in 15 minutes locks pairing.</summary>
    private PairResult Wrong(Window window, DateTimeOffset now)
    {
        if (++window.Wrong <= WrongProofsAllowed) return PairResult.Wrong;
        CloseWindow();
        _closedByGuessing.RemoveAll(at => now - at >= LockWindow || at > now);
        _closedByGuessing.Add(now);
        if (_closedByGuessing.Count < ClosedWindowsToLock) return PairResult.Closed;
        _closedByGuessing.Clear();
        _lockedUntil = now + LockDuration;
        return PairResult.Locked;
    }

    private bool Locked(DateTimeOffset now)
    {
        if (_lockedUntil is { } until && now < until) return true;
        _lockedUntil = null;
        return false;
    }

    private void CloseWindow()
    {
        _window?.Wipe();
        _window = null;
    }

    private static string? Text(JsonObject frame, string key) =>
        frame[key] is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}

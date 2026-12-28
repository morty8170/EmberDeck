using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

/// <summary>Outcome of a pairing proof. <see cref="Ok"/>: ask the host (pairWait with the comparison code);
/// <see cref="Wrong"/>: close 4401; <see cref="Closed"/>: no open window, expired secret or too many wrong proofs, close
/// 4409; <see cref="Locked"/>: too many closed windows, close 4429.</summary>
public enum PairResult { Ok, Wrong, Closed, Locked }

/// <summary>A pairing window as the PC shows it. <paramref name="QrSecretB64"/> goes into the QR code's fragment
/// (#pair=…, 128 bits, valid until <paramref name="Expires"/>: 120 s, or as long as the manual code for an iPhone or iPad);
/// <paramref name="ManualCode"/> is typed on the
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
    /// <summary>How the cable secret is used: "cable" (no app named) or "app" (the EmberDeck app, lane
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
/// Pairing of phones and tablets (E8, SR-09, SR-10). One window at a time, opened only on the PC: a QR secret (120 s; for
/// an iPhone or iPad, whose Home Screen app photographs the code after the page was added there, as long as the manual
/// code) and a manual code (10 minutes). The first right proof uses the window up; nothing is stored until the host confirms
/// (<see cref="Confirm"/>). Wrong proofs count per source address (the connection's remote address; a tailnet peer, a
/// device in the LAN, the cable's 127.0.0.1): the sixth wrong proof of a source closes the window for that source, and
/// three windows closed that way for the same source within 15 minutes lock that source out for 15 minutes – so one
/// device that guesses never shuts pairing for everyone (remote access, THREAT_MODEL T38). A global cap stays above it:
/// more than <see cref="WrongProofsAllowedInAll"/> wrong proofs of all sources together close the window for everyone,
/// and three windows closed that way within 15 minutes lock pairing for 15 minutes. Thread-safe. Secrets, codes, nonces
/// and source addresses are never logged.
/// </summary>
public sealed class RemotePairing
{
    public static readonly TimeSpan QrLifetime = TimeSpan.FromSeconds(120);
    public static readonly TimeSpan ManualLifetime = TimeSpan.FromMinutes(10);
    /// <summary>Wrong proofs one source may send to a window; its next one closes the window for that source.</summary>
    public const int WrongProofsAllowed = 5;
    /// <summary>Windows closed for one source by its wrong proofs within <see cref="LockWindow"/> that lock that source out;
    /// windows closed for everyone by the global cap within that time that lock pairing.</summary>
    public const int ClosedWindowsToLock = 3;
    /// <summary>The global safety cap: wrong proofs of all sources together a window survives; the next one closes it for
    /// everyone (above <see cref="WrongProofsAllowed"/>, so a single source never reaches it).</summary>
    public const int WrongProofsAllowedInAll = 20;
    /// <summary>Sources remembered at most; beyond them every new source shares one count (never unbounded memory).</summary>
    public const int MaxSources = 256;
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
        /// <summary>Wrong proofs of all sources together (the global cap).</summary>
        public int Wrong { get; set; }
        /// <summary>Wrong proofs per source, and the sources this window is closed for.</summary>
        public Dictionary<string, int> WrongBy { get; } = new(StringComparer.Ordinal);
        public HashSet<string> Out { get; } = new(StringComparer.Ordinal);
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
    // The global cap: windows closed for everyone, and the lock of all pairing.
    private readonly List<DateTimeOffset> _closedByGuessing = [];
    private DateTimeOffset? _lockedUntil;
    // Per source: windows closed for it by its guesses, and its own lock.
    private sealed class SourceState
    {
        public List<DateTimeOffset> Closed { get; } = [];
        public DateTimeOffset? LockedUntil { get; set; }
    }
    private readonly Dictionary<string, SourceState> _sources = new(StringComparer.Ordinal);
    /// <summary>The key every source shares once <see cref="MaxSources"/> are remembered, and the one of an unknown source.</summary>
    private const string Overflow = "*", UnknownSource = "?";

    public RemotePairing() : this(RemoteCrypto.Random) { }

    /// <param name="random">Source of the secrets and device ids (tests: fixed bytes of the protocol vector).</param>
    internal RemotePairing(Func<int, byte[]> random) => _random = random;

    /// <summary>Opens a new window (the previous one, if any, ends). Refused while pairing is locked. With
    /// <paramref name="cable"/> the window also holds a one-time cable secret (<see cref="PairingOffer.CableSecretB64"/>);
    /// <paramref name="cableName"/> is the name adb gave the device (shown and stored for a pairing with that secret);
    /// <paramref name="cableVia"/> says who uses the secret: "cable" (no app named) or "app" (the EmberDeck app), and the
    /// pairing is named so. <paramref name="qrAsLongAsCode"/>: the QR secret holds as long as the manual code that stands
    /// beside it (never together with a cable secret, which always runs out after <see cref="QrLifetime"/>).</summary>
    /// <exception cref="InvalidOperationException">Too many wrong proofs (German message for the interface).</exception>
    /// <exception cref="ArgumentException">A way over the cable other than "cable" or "app", or a long QR secret beside a
    /// cable secret.</exception>
    public PairingOffer Start(DateTimeOffset now, bool cable = false, string? cableName = null, string cableVia = RemotePairVia.Cable, bool qrAsLongAsCode = false)
    {
        if (cable && qrAsLongAsCode) throw new ArgumentException("A window with a cable secret keeps its QR secret short.", nameof(qrAsLongAsCode));
        if (cableVia is not (RemotePairVia.Cable or RemotePairVia.App)) throw new ArgumentException("A pairing over the cable is named cable or app.", nameof(cableVia));
        lock (_gate)
        {
            if (Locked(now)) throw new InvalidOperationException("Zu viele falsche Kopplungsversuche. Bitte warte bis zu 15 Minuten.");
            CloseWindow();
            var qr = _random(QrSecretBytes);
            var manual = _random(RemoteCrypto.ManualCodeBytes);
            var wire = cable ? _random(QrSecretBytes) : null;
            var id = ++_windows;
            var qrExpires = now + (qrAsLongAsCode ? ManualLifetime : QrLifetime);
            _window = new Window(id, qr.ToArray(), qrExpires, manual.ToArray(), now + ManualLifetime, wire?.ToArray(), cable ? cableName : null, cable ? cableVia : null);
            var offer = new PairingOffer(RemoteCrypto.B64Url(qr), RemoteCrypto.Base32Code(manual), qrExpires)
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

    /// <summary>The end of the lock of all pairing (the global cap), or null when pairing is not locked.</summary>
    public DateTimeOffset? LockedUntil(DateTimeOffset now)
    {
        lock (_gate) return Locked(now) ? _lockedUntil : null;
    }

    /// <summary>The end of the lock that keeps <paramref name="source"/> out – its own or the global one, the later –, or
    /// null when it may try.</summary>
    public DateTimeOffset? LockedUntil(DateTimeOffset now, System.Net.IPAddress? source)
    {
        lock (_gate)
        {
            var global = Locked(now) ? _lockedUntil : null;
            var own = SourceLocked(Key(source), now);
            return global is { } g && own is { } o ? (g > o ? g : o) : global ?? own;
        }
    }

    /// <summary>The key a source counts under: an IPv4 address (an IPv4-mapped one as IPv4) or a tailnet IPv6 address as it
    /// is; any other IPv6 address by its /64 (one device can pick many addresses there); none: one shared "unknown".</summary>
    internal static string Key(System.Net.IPAddress? source)
    {
        if (source is null) return UnknownSource;
        if (source.IsIPv4MappedToIPv6) source = source.MapToIPv4();
        if (source.AddressFamily != System.Net.Sockets.AddressFamily.InterNetworkV6 || RemoteSecurity.IsTailnetAddress(source)) return source.ToString();
        var bytes = source.GetAddressBytes();
        return Convert.ToHexString(bytes, 0, 8) + "/64";
    }

    /// <summary>
    /// Checks a pair frame <c>{"t":"pair","nonceC","name","proof"}</c> against the open window, with the server nonce
    /// <paramref name="nonceS"/> of this connection (RemoteAuth.TakeChallenge). <paramref name="pending"/> is set only
    /// for <see cref="PairResult.Ok"/>; the window is then used up. A broken frame counts as a wrong proof; a right proof
    /// for a secret that has run out is <see cref="PairResult.Closed"/> and does not count. The cable secret counts only on
    /// the loopback listener (<paramref name="loopback"/>); a pairing with it is shown and stored under the name adb gave
    /// the device, when there is one. <paramref name="source"/>: the connection's remote address, under which wrong proofs
    /// and locks count (null: one shared "unknown" source).
    /// </summary>
    public PairResult TryVerify(string nonceS, JsonNode? message, DateTimeOffset now, out PendingPair? pending, bool loopback = false, System.Net.IPAddress? source = null)
    {
        var result = Verify(nonceS, message, now, out pending, loopback, Key(source), out var proven);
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

    private PairResult Verify(string nonceS, JsonNode? message, DateTimeOffset now, out PendingPair? pending, bool loopback, string source, out long? proven)
    {
        ArgumentException.ThrowIfNullOrEmpty(nonceS);
        pending = null;
        proven = null;
        lock (_gate)
        {
            if (Locked(now)) return PairResult.Locked;
            source = Counted(source, now);
            if (SourceLocked(source, now) != null) return PairResult.Locked;
            if (_window is not { } window || !window.Open(now)) { CloseWindow(); return PairResult.Closed; }
            // This source used its tries on this window up: nothing more counts, not even a right proof.
            if (window.Out.Contains(source)) return PairResult.Closed;
            if (message is not JsonObject frame || Text(frame, "t") != "pair" || Text(frame, "nonceC") is not { } nonceC || !RemoteAuth.ValidClientNonce(nonceC)
                || Text(frame, "name") is not { Length: > 0 and <= NameLimit } name || !RemoteCrypto.TryFromB64Url(Text(frame, "proof"), 32, out var proof))
                return Wrong(window, source, now);

            // Every secret is always checked, in constant time each (the cable secret only counts over the cable).
            var byQr = RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Qr, "pair", nonceS, nonceC, name), proof);
            var byCode = RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Manual, "pair", nonceS, nonceC, name), proof);
            var byCable = window.Cable != null && RemoteCrypto.SameMac(RemoteCrypto.Hmac(window.Cable, "pair", nonceS, nonceC, name), proof) && loopback;
            byte[] secret;
            string via;
            if (byQr) { if (now >= window.QrExpires) return PairResult.Closed; secret = window.Qr; via = "qr"; }
            else if (byCode) { if (now >= window.ManualExpires) return PairResult.Closed; secret = window.Manual; via = "code"; }
            else if (byCable) { if (now >= window.QrExpires) return PairResult.Closed; secret = window.Cable!; via = window.CableVia ?? RemotePairVia.Cable; name = window.CableName ?? name; }
            else return Wrong(window, source, now);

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

    /// <summary>Counts a wrong proof of <paramref name="source"/>. Above the global cap the window closes for everyone (the
    /// third such window in 15 minutes locks pairing); otherwise the source's sixth closes the window for that source, and
    /// the third such window for the same source in 15 minutes locks that source out.</summary>
    private PairResult Wrong(Window window, string source, DateTimeOffset now)
    {
        if (++window.Wrong > WrongProofsAllowedInAll)
        {
            CloseWindow();
            _closedByGuessing.RemoveAll(at => now - at >= LockWindow || at > now);
            _closedByGuessing.Add(now);
            if (_closedByGuessing.Count < ClosedWindowsToLock) return PairResult.Closed;
            _closedByGuessing.Clear();
            _lockedUntil = now + LockDuration;
            return PairResult.Locked;
        }
        var mine = window.WrongBy[source] = window.WrongBy.GetValueOrDefault(source) + 1;
        if (mine <= WrongProofsAllowed) return PairResult.Wrong;
        window.Out.Add(source);
        var state = _sources.TryGetValue(source, out var known) ? known : _sources[source] = new SourceState();
        state.Closed.RemoveAll(at => now - at >= LockWindow || at > now);
        state.Closed.Add(now);
        if (state.Closed.Count < ClosedWindowsToLock) return PairResult.Closed;
        state.Closed.Clear();
        state.LockedUntil = now + LockDuration;
        return PairResult.Locked;
    }

    /// <summary>The key <paramref name="source"/> counts under now: itself while it is remembered or there is room (old
    /// entries without a lock or a recent closed window go first), else the shared <see cref="Overflow"/> key.</summary>
    private string Counted(string source, DateTimeOffset now)
    {
        if (_sources.ContainsKey(source) || _sources.Count < MaxSources) return source;
        foreach (var (key, state) in _sources.ToList())
        {
            state.Closed.RemoveAll(at => now - at >= LockWindow || at > now);
            if (state.Closed.Count == 0 && (state.LockedUntil is not { } until || now >= until)) _sources.Remove(key);
        }
        return _sources.Count < MaxSources ? source : Overflow;
    }

    /// <summary>The end of <paramref name="source"/>'s own lock, or null.</summary>
    private DateTimeOffset? SourceLocked(string source, DateTimeOffset now)
    {
        if (!_sources.TryGetValue(source, out var state) || state.LockedUntil is not { } until) return null;
        if (now < until) return until;
        state.LockedUntil = null;
        return null;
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

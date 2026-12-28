using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Pairing a phone or tablet (E8, SR-09, SR-10): a QR secret (128 bits, 120 s) and a manual code (80 bits,
/// 10 minutes), each good once; the host confirms with a comparison code before anything is stored; wrong proofs close
/// the window, and three closed windows within 15 minutes lock pairing.</summary>
public sealed class RemotePairingTests : IDisposable
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-pairing-" + Guid.NewGuid().ToString("N"));

    public RemotePairingTests() => Directory.CreateDirectory(_dir);
    // A file still held by a scanner or the indexer must not turn a passed test red (finding A3-6).
    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private RemoteDeviceStore NewStore() => new(Path.Combine(_dir, Guid.NewGuid().ToString("N") + ".bin"));

    private static string NonceS() => RemoteCrypto.B64Url(RemoteCrypto.Random(16));

    /// <summary>What the phone sends: proof = Hmac(S, "pair", nonceS, nonceC, name).</summary>
    private static JsonObject Pair(byte[] secret, string nonceS, string name = "Testgerät", string? nonceC = null)
    {
        nonceC ??= RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        return new JsonObject
        {
            ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, name)),
        };
    }

    private static byte[] Qr(PairingOffer offer) => RemoteCrypto.FromB64Url(offer.QrSecretB64);

    /// <summary>The phone's reading of a typed manual code: Crockford base32 back to its 10 bytes (the key of the
    /// proof). Lower case and the look-alikes I/L → 1 and O → 0 are accepted, as Crockford suggests.</summary>
    internal static byte[] Manual(string code)
    {
        const string alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
        var bytes = new List<byte>();
        int buffer = 0, bits = 0;
        foreach (var raw in code.ToUpperInvariant().Replace("-", "", StringComparison.Ordinal))
        {
            var c = raw switch { 'I' or 'L' => '1', 'O' => '0', _ => raw };
            buffer = (buffer << 5) | alphabet.IndexOf(c);
            bits += 5;
            if (bits >= 8) { bits -= 8; bytes.Add((byte)(buffer >> bits)); buffer &= (1 << bits) - 1; }
        }
        return [.. bytes];
    }

    private static PairResult Verify(RemotePairing pairing, JsonObject message, string nonceS, DateTimeOffset now) =>
        pairing.TryVerify(nonceS, message, now, out _);

    [Fact]
    public void The_cable_secret_works_once_only_over_the_cable_and_runs_out()
    {
        // Ruling R37 (R44: 127.0.0.1): the USB assistant opens http://127.0.0.1:<port>/#pair=<cable secret> on the phone through adb.
        var pairing = new RemotePairing();
        Assert.Null(pairing.Start(T0).CableSecretB64);
        var offer = pairing.Start(T0, cable: true, cableName: "Testmodell");
        var cable = RemoteCrypto.FromB64Url(offer.CableSecretB64!);
        Assert.Equal(16, cable.Length);
        Assert.NotEqual(offer.QrSecretB64, offer.CableSecretB64);

        // On the network listener it is a wrong proof (it counts), never a pairing.
        var lan = NonceS();
        Assert.Equal(PairResult.Wrong, pairing.TryVerify(lan, Pair(cable, lan), T0.AddSeconds(5), out var none, loopback: false));
        Assert.Null(none);
        // Over the cable it pairs, under the name adb gave the device, and uses the window up.
        var wire = NonceS();
        Assert.Equal(PairResult.Ok, pairing.TryVerify(wire, Pair(cable, wire, "Android"), T0.AddSeconds(6), out var pending, loopback: true));
        Assert.Equal(("cable", "Testmodell"), (pending!.Via, pending.Name));
        var again = NonceS();
        Assert.Equal(PairResult.Closed, pairing.TryVerify(again, Pair(cable, again), T0.AddSeconds(7), out _, loopback: true));

        // It runs out with the QR secret (120 s), even though the manual code still holds the window open.
        var late = new RemotePairing();
        var lateOffer = late.Start(T0, cable: true);
        var lateNonce = NonceS();
        Assert.Equal(PairResult.Closed, late.TryVerify(lateNonce, Pair(RemoteCrypto.FromB64Url(lateOffer.CableSecretB64!), lateNonce), T0.AddSeconds(121), out _, loopback: true));
        // The QR secret and the manual code still work on both listeners as before.
        var both = new RemotePairing();
        var bothOffer = both.Start(T0, cable: true);
        var viaCode = NonceS();
        Assert.Equal(PairResult.Ok, both.TryVerify(viaCode, Pair(Manual(bothOffer.ManualCode), viaCode), T0.AddSeconds(3), out var byCode, loopback: true));
        Assert.Equal("code", byCode!.Via);
    }

    /// <summary>An iPhone or iPad reads the QR code a second time, inside the Home Screen app: its secret then holds as long
    /// as the short code beside it. A secret for the cable never does.</summary>
    [Fact]
    public void The_qr_secret_lasts_as_long_as_the_short_code_only_when_asked_for_and_never_with_a_cable_secret()
    {
        var pairing = new RemotePairing();
        var offer = pairing.Start(T0, qrAsLongAsCode: true);
        Assert.Equal((T0 + RemotePairing.ManualLifetime, offer.ManualExpires), (offer.Expires, offer.Expires));
        var inTime = NonceS();
        Assert.Equal(PairResult.Ok, pairing.TryVerify(inTime, Pair(Qr(offer), inTime), T0.AddMinutes(9), out var pending));
        Assert.Equal("qr", pending!.Via);
        // Once is once, however long it would have held.
        var again = NonceS();
        Assert.Equal(PairResult.Closed, Verify(pairing, Pair(Qr(offer), again), again, T0.AddMinutes(9)));

        var late = new RemotePairing();
        offer = late.Start(T0, qrAsLongAsCode: true);
        var over = NonceS();
        Assert.Equal(PairResult.Closed, Verify(late, Pair(Qr(offer), over), over, T0 + RemotePairing.ManualLifetime));

        Assert.Throws<ArgumentException>(() => new RemotePairing().Start(T0, cable: true, qrAsLongAsCode: true));
        Assert.Equal(T0 + RemotePairing.QrLifetime, new RemotePairing().Start(T0, cable: true).Expires);
    }

    [Fact]
    public void OpenViaAppPairsWithViaApp()
    {
        // Android app plan, lane L2: EmberDeck opens its app over the cable with the window's cable secret; the window
        // remembers that it was opened for the app, and the pairing says "app" (the PC's dialog names it).
        var pairing = new RemotePairing();
        var proven = new List<long>();
        pairing.CableProven += proven.Add;
        var offer = pairing.Start(T0, cable: true, cableName: "Demo-Pixel", cableVia: RemotePairVia.App);
        Assert.Equal(RemotePairVia.App, offer.CableVia);
        var wire = NonceS();
        Assert.Equal(PairResult.Ok, pairing.TryVerify(wire, Pair(RemoteCrypto.FromB64Url(offer.CableSecretB64!), wire, "EmberDeck"), T0.AddSeconds(4), out var pending, loopback: true));
        Assert.Equal((RemotePairVia.App, "Demo-Pixel"), (pending!.Via, pending.Name));
        // The same proof of the opening as through the browser.
        Assert.Equal([offer.Window], proven);

        // Still only over the cable: on the network listener the app's secret is a wrong proof like any other.
        var lan = new RemotePairing();
        var lanOffer = lan.Start(T0, cable: true, cableVia: RemotePairVia.App);
        var lanNonce = NonceS();
        Assert.Equal(PairResult.Wrong, lan.TryVerify(lanNonce, Pair(RemoteCrypto.FromB64Url(lanOffer.CableSecretB64!), lanNonce), T0.AddSeconds(1), out _, loopback: false));
        // The QR secret of an app window stays "qr", a browser window's cable secret stays "cable".
        var qr = NonceS();
        Assert.Equal(PairResult.Ok, lan.TryVerify(qr, Pair(Qr(lanOffer), qr), T0.AddSeconds(2), out var byQr, loopback: true));
        Assert.Equal(RemotePairVia.Qr, byQr!.Via);
        var browser = new RemotePairing();
        var browserOffer = browser.Start(T0, cable: true);
        Assert.Equal(RemotePairVia.Cable, browserOffer.CableVia);
        var cable = NonceS();
        Assert.Equal(PairResult.Ok, browser.TryVerify(cable, Pair(RemoteCrypto.FromB64Url(browserOffer.CableSecretB64!), cable), T0.AddSeconds(2), out var byCable, loopback: true));
        Assert.Equal(RemotePairVia.Cable, byCable!.Via);
        // Only the two ways over the cable; a window without a cable secret has no such way.
        Assert.Throws<ArgumentException>(() => new RemotePairing().Start(T0, cable: true, cableVia: RemotePairVia.Qr));
        Assert.Null(new RemotePairing().Start(T0).CableVia);
    }

    [Fact]
    public void Only_a_pairing_with_the_cable_secret_names_its_window_and_a_window_tells_whether_its_secret_still_holds()
    {
        // The USB assistant's proof that its own opening reached the phone (finding M2): the window's number, no secret.
        var pairing = new RemotePairing();
        var proven = new List<long>();
        pairing.CableProven += proven.Add;
        var first = pairing.Start(T0, cable: true);
        var second = pairing.Start(T0, cable: true);
        Assert.NotEqual(first.Window, second.Window);
        // The old window is gone: its secret no longer holds; the new one holds until 120 s minus what is asked for.
        Assert.False(pairing.CableValid(first.Window, T0, TimeSpan.Zero));
        Assert.True(pairing.CableValid(second.Window, T0.AddSeconds(89), TimeSpan.FromSeconds(30)));
        Assert.False(pairing.CableValid(second.Window, T0.AddSeconds(91), TimeSpan.FromSeconds(30)));
        // QR secret or short code: a pairing, but no proof of the cable opening.
        var viaCode = NonceS();
        Assert.Equal(PairResult.Ok, pairing.TryVerify(viaCode, Pair(Manual(second.ManualCode), viaCode), T0.AddSeconds(2), out _, loopback: true));
        Assert.Empty(proven);
        Assert.False(pairing.CableValid(second.Window, T0.AddSeconds(2), TimeSpan.Zero));
        // The cable secret over the cable names exactly its window, once; the window is used up.
        var third = pairing.Start(T0, cable: true);
        var wire = NonceS();
        Assert.Equal(PairResult.Ok, pairing.TryVerify(wire, Pair(RemoteCrypto.FromB64Url(third.CableSecretB64!), wire), T0.AddSeconds(3), out _, loopback: true));
        Assert.Equal([third.Window], proven);
        Assert.False(pairing.CableValid(third.Window, T0.AddSeconds(3), TimeSpan.Zero));
        // A window without a cable secret never holds one.
        var plain = pairing.Start(T0);
        Assert.False(pairing.CableValid(plain.Window, T0, TimeSpan.Zero));
        // A handler that throws changes nothing of the pairing.
        var throwing = new RemotePairing();
        throwing.CableProven += _ => throw new InvalidOperationException("handler");
        var offer = throwing.Start(T0, cable: true);
        var nonce = NonceS();
        Assert.Equal(PairResult.Ok, throwing.TryVerify(nonce, Pair(RemoteCrypto.FromB64Url(offer.CableSecretB64!), nonce), T0.AddSeconds(1), out var pending, loopback: true));
        Assert.Equal("cable", pending!.Via);
    }

    [Fact]
    public void Offer_has_a_128_bit_qr_secret_and_an_80_bit_manual_code()
    {
        var offer = new RemotePairing().Start(T0);
        Assert.Equal(16, Qr(offer).Length);
        Assert.Matches("^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$", offer.ManualCode);
        Assert.Equal(10, Manual(offer.ManualCode).Length);
        Assert.Equal(T0.AddSeconds(120), offer.Expires);
        Assert.Equal(T0.AddMinutes(10), offer.ManualExpires);
        Assert.NotEqual(offer.QrSecretB64, new RemotePairing().Start(T0).QrSecretB64);
    }

    [Fact]
    public void Secret_is_single_use()
    {
        var pairing = new RemotePairing();
        var offer = pairing.Start(T0);
        var nonceS = NonceS();
        var message = Pair(Qr(offer), nonceS);
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, message, T0.AddSeconds(5), out var pending));
        Assert.NotNull(pending);
        Assert.Equal("qr", pending.Via);
        // The same message again, a fresh proof with the same secret, or the manual code of that window: all over.
        Assert.Equal(PairResult.Closed, Verify(pairing, message, nonceS, T0.AddSeconds(6)));
        var next = NonceS();
        Assert.Equal(PairResult.Closed, Verify(pairing, Pair(Qr(offer), next), next, T0.AddSeconds(6)));
        Assert.Equal(PairResult.Closed, Verify(pairing, Pair(Manual(offer.ManualCode), next), next, T0.AddSeconds(6)));
        Assert.False(pairing.IsOpen(T0.AddSeconds(6)));

        // A new window has new secrets; the old ones stay useless.
        var second = pairing.Start(T0.AddSeconds(10));
        Assert.NotEqual(offer.QrSecretB64, second.QrSecretB64);
        var third = NonceS();
        Assert.Equal(PairResult.Wrong, Verify(pairing, Pair(Qr(offer), third), third, T0.AddSeconds(11)));
        Assert.Equal(PairResult.Ok, Verify(pairing, Pair(Qr(second), third), third, T0.AddSeconds(12)));
    }

    [Fact]
    public void Expires_after_120_s()
    {
        var early = new RemotePairing();
        var offer = early.Start(T0);
        var nonceS = NonceS();
        Assert.Equal(PairResult.Ok, Verify(early, Pair(Qr(offer), nonceS), nonceS, T0.AddSeconds(119)));

        var late = new RemotePairing();
        offer = late.Start(T0);
        Assert.Equal(PairResult.Closed, Verify(late, Pair(Qr(offer), nonceS), nonceS, T0.AddSeconds(120)));
        // Too late is not a wrong guess: it does not count towards closing the window.
        for (var i = 0; i < 8; i++) Assert.Equal(PairResult.Closed, Verify(late, Pair(Qr(offer), nonceS), nonceS, T0.AddSeconds(121 + i)));
        Assert.True(late.IsOpen(T0.AddSeconds(130)));

        var cancelled = new RemotePairing();
        offer = cancelled.Start(T0);
        cancelled.Cancel();
        Assert.Equal(PairResult.Closed, Verify(cancelled, Pair(Qr(offer), nonceS), nonceS, T0.AddSeconds(1)));
    }

    [Fact]
    public void Manual_code_lasts_10_min()
    {
        var pairing = new RemotePairing();
        var offer = pairing.Start(T0);
        var nonceS = NonceS();
        // The QR secret has run out, the typed code still works (iPhone: Home Screen app first, then the code).
        Assert.Equal(PairResult.Closed, Verify(pairing, Pair(Qr(offer), nonceS), nonceS, T0.AddMinutes(5)));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Manual(offer.ManualCode), nonceS), T0.AddMinutes(10).AddSeconds(-1), out var pending));
        Assert.Equal("code", pending!.Via);

        var late = new RemotePairing();
        offer = late.Start(T0);
        Assert.Equal(PairResult.Closed, Verify(late, Pair(Manual(offer.ManualCode), nonceS), nonceS, T0.AddMinutes(10)));
        Assert.False(late.IsOpen(T0.AddMinutes(10)));
    }

    [Fact]
    public void Sixth_wrong_proof_closes_window()
    {
        var pairing = new RemotePairing();
        var offer = pairing.Start(T0);
        var nonceS = NonceS();
        var wrongSecret = RemoteCrypto.Random(16);
        for (var i = 1; i <= 5; i++) Assert.Equal(PairResult.Wrong, Verify(pairing, Pair(wrongSecret, nonceS), nonceS, T0.AddSeconds(i)));
        // Broken frames count as wrong proofs too (no free probing).
        Assert.Equal(PairResult.Closed, Verify(pairing, new JsonObject { ["t"] = "pair", ["name"] = "x" }, nonceS, T0.AddSeconds(6)));
        // Closed for that source: even the right secret is over for it. The window itself stays open for other sources
        // (per source, remote access: a guessing peer never shuts pairing for everyone).
        Assert.Equal(PairResult.Closed, Verify(pairing, Pair(Qr(offer), nonceS), nonceS, T0.AddSeconds(7)));
        Assert.True(pairing.IsOpen(T0.AddSeconds(7)));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Qr(offer), nonceS), T0.AddSeconds(8), out _, source: System.Net.IPAddress.Parse("100.101.102.103")));

        // Malformed: no t, a name that is too long, a proof of the wrong length, a nonce that is not base64url.
        var strict = new RemotePairing();
        offer = strict.Start(T0);
        var good = Pair(Qr(offer), nonceS);
        foreach (var bad in new JsonNode?[]
        {
            null,
            new JsonObject { ["nonceC"] = good["nonceC"]!.GetValue<string>(), ["name"] = "Testgerät", ["proof"] = good["proof"]!.GetValue<string>() },
            Pair(Qr(offer), nonceS, new string('x', 65)),
            new JsonObject { ["t"] = "pair", ["nonceC"] = good["nonceC"]!.GetValue<string>(), ["name"] = "Testgerät", ["proof"] = "AAAA" },
            Pair(Qr(offer), nonceS, nonceC: "not base64url!"),
        })
        {
            Assert.Equal(PairResult.Wrong, strict.TryVerify(nonceS, bad, T0.AddSeconds(1), out var none));
            Assert.Null(none);
        }
        Assert.Equal(PairResult.Ok, Verify(strict, good, nonceS, T0.AddSeconds(2)));
    }

    [Fact]
    public void Three_windows_in_15_min_lock()
    {
        var pairing = new RemotePairing();
        var nonceS = NonceS();
        var wrong = RemoteCrypto.Random(16);
        PairResult CloseByGuessing(DateTimeOffset at)
        {
            pairing.Start(at);
            for (var i = 0; i < 5; i++) Assert.Equal(PairResult.Wrong, Verify(pairing, Pair(wrong, nonceS), nonceS, at));
            return Verify(pairing, Pair(wrong, nonceS), nonceS, at);
        }

        Assert.Equal(PairResult.Closed, CloseByGuessing(T0));
        Assert.Equal(PairResult.Closed, CloseByGuessing(T0.AddMinutes(5)));
        Assert.Equal(PairResult.Locked, CloseByGuessing(T0.AddMinutes(10)));
        // The guessing source is locked out (here the shared "unknown" source of TryVerify without an address); pairing as
        // a whole is not.
        Assert.Equal(T0.AddMinutes(25), pairing.LockedUntil(T0.AddMinutes(11), null));
        Assert.Null(pairing.LockedUntil(T0.AddMinutes(11)));

        // Locked out: every proof of that source answers "locked" (close 4429), even the right one; a new window opens,
        // and another source pairs in it.
        var open = pairing.Start(T0.AddMinutes(11));
        Assert.Equal(PairResult.Locked, Verify(pairing, Pair(wrong, nonceS), nonceS, T0.AddMinutes(12)));
        Assert.Equal(PairResult.Locked, Verify(pairing, Pair(Qr(open), nonceS), nonceS, T0.AddMinutes(12)));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Qr(open), nonceS), T0.AddMinutes(12), out _, source: System.Net.IPAddress.Parse("192.168.1.20")));

        // After 15 minutes that source may try again, with a clean count.
        Assert.Null(pairing.LockedUntil(T0.AddMinutes(25), null));
        var offer = pairing.Start(T0.AddMinutes(25));
        Assert.Equal(PairResult.Ok, Verify(pairing, Pair(Qr(offer), nonceS), nonceS, T0.AddMinutes(25)));
        Assert.Equal(PairResult.Closed, CloseByGuessing(T0.AddMinutes(26)));

        // Closed windows spread over more than 15 minutes do not lock.
        var spread = new RemotePairing();
        pairing = spread;
        Assert.Equal(PairResult.Closed, CloseByGuessing(T0));
        Assert.Equal(PairResult.Closed, CloseByGuessing(T0.AddMinutes(10)));
        Assert.Equal(PairResult.Closed, CloseByGuessing(T0.AddMinutes(16)));
        Assert.Null(spread.LockedUntil(T0.AddMinutes(16), null));
    }

    private static readonly System.Net.IPAddress Peer = System.Net.IPAddress.Parse("100.101.102.103");
    private static readonly System.Net.IPAddress Phone = System.Net.IPAddress.Parse("100.64.0.7");

    [Fact]
    public void One_guessing_source_never_locks_out_pairing_for_everyone()
    {
        // Remote access over a VPN (THREAT_MODEL T38): a tailnet peer that guesses closes the window and locks out only
        // itself; the person's own phone (another source) still pairs in the same window, and a new window opens.
        var pairing = new RemotePairing();
        var wrong = RemoteCrypto.Random(16);
        var nonceS = NonceS();
        for (var round = 0; round < RemotePairing.ClosedWindowsToLock; round++)
        {
            pairing.Start(T0.AddMinutes(round));
            for (var i = 0; i < RemotePairing.WrongProofsAllowed; i++)
                Assert.Equal(PairResult.Wrong, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0.AddMinutes(round), out _, source: Peer));
            var last = pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0.AddMinutes(round), out _, source: Peer);
            Assert.Equal(round < RemotePairing.ClosedWindowsToLock - 1 ? PairResult.Closed : PairResult.Locked, last);
            Assert.True(pairing.IsOpen(T0.AddMinutes(round)));
        }
        Assert.Equal(T0.AddMinutes(2) + RemotePairing.LockDuration, pairing.LockedUntil(T0.AddMinutes(3), Peer));
        Assert.Null(pairing.LockedUntil(T0.AddMinutes(3), Phone));
        Assert.Null(pairing.LockedUntil(T0.AddMinutes(3)));
        var offer = pairing.Start(T0.AddMinutes(3));
        Assert.Equal(PairResult.Locked, pairing.TryVerify(nonceS, Pair(Qr(offer), nonceS), T0.AddMinutes(3), out _, source: Peer));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Qr(offer), nonceS), T0.AddMinutes(3), out var pending, source: Phone));
        Assert.Equal("qr", pending!.Via);
    }

    [Fact]
    public void The_global_cap_closes_the_window_for_everyone_and_locks_after_three()
    {
        // Many sources together (a peer with many addresses) still meet the safety cap: more than WrongProofsAllowedInAll
        // wrong proofs close the window for everyone; three such windows within 15 minutes lock all pairing.
        var pairing = new RemotePairing();
        var wrong = RemoteCrypto.Random(16);
        var nonceS = NonceS();
        PairResult Flood(DateTimeOffset at)
        {
            pairing.Start(at);
            var n = 0;
            for (var source = 1; ; source++)
            {
                var address = System.Net.IPAddress.Parse("10.0.0." + source);
                for (var i = 0; i < RemotePairing.WrongProofsAllowed; i++)
                {
                    var result = pairing.TryVerify(nonceS, Pair(wrong, nonceS), at, out _, source: address);
                    if (++n > RemotePairing.WrongProofsAllowedInAll) return result;
                    Assert.Equal(PairResult.Wrong, result);
                }
            }
        }
        Assert.Equal(PairResult.Closed, Flood(T0));
        Assert.False(pairing.IsOpen(T0));
        Assert.Equal(PairResult.Closed, Flood(T0.AddMinutes(1)));
        Assert.Equal(PairResult.Locked, Flood(T0.AddMinutes(2)));
        Assert.Equal(T0.AddMinutes(17), pairing.LockedUntil(T0.AddMinutes(3)));
        Assert.Throws<InvalidOperationException>(() => pairing.Start(T0.AddMinutes(3)));
        Assert.Equal(PairResult.Locked, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0.AddMinutes(3), out _, source: Phone));
        Assert.True(RemotePairing.WrongProofsAllowedInAll > RemotePairing.WrongProofsAllowed);
    }

    [Fact]
    public void Sources_count_by_address_tailnet_ipv6_by_address_other_ipv6_by_64()
    {
        Assert.Equal("100.101.102.103", RemotePairing.Key(Peer));
        Assert.Equal("100.101.102.103", RemotePairing.Key(Peer.MapToIPv6()));
        Assert.Equal(RemotePairing.Key(null), RemotePairing.Key(null));
        // Tailscale's IPv6 addresses share a long prefix: each counts as itself.
        Assert.NotEqual(RemotePairing.Key(System.Net.IPAddress.Parse("fd7a:115c:a1e0:ab12:4843:cd96:6265:6667")), RemotePairing.Key(System.Net.IPAddress.Parse("fd7a:115c:a1e0:ab12:4843:cd96:6265:6668")));
        // Any other IPv6: one device may pick many addresses in its /64.
        Assert.Equal(RemotePairing.Key(System.Net.IPAddress.Parse("fd00:1:2:3::10")), RemotePairing.Key(System.Net.IPAddress.Parse("fd00:1:2:3::99")));
        Assert.NotEqual(RemotePairing.Key(System.Net.IPAddress.Parse("fd00:1:2:3::10")), RemotePairing.Key(System.Net.IPAddress.Parse("fd00:1:2:4::10")));
    }

    [Fact]
    public void Remembered_sources_are_bounded()
    {
        // Never unbounded memory: beyond MaxSources (each with a recent closed window, so none can be forgotten) every new
        // source shares one count.
        var pairing = new RemotePairing();
        var wrong = RemoteCrypto.Random(16);
        var nonceS = NonceS();
        var n = 0;
        while (n < RemotePairing.MaxSources)
        {
            pairing.Start(T0);
            // Three sources closed per window stay below the global cap (3 × 6 = 18).
            for (var k = 0; k < 3 && n < RemotePairing.MaxSources; k++, n++)
            {
                var address = new System.Net.IPAddress([10, 1, (byte)(n >> 8), (byte)n]);
                for (var i = 0; i <= RemotePairing.WrongProofsAllowed; i++) pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: address);
            }
        }
        pairing.Start(T0);
        var x = System.Net.IPAddress.Parse("10.2.0.1");
        var y = System.Net.IPAddress.Parse("10.2.0.2");
        for (var i = 0; i < 3; i++) Assert.Equal(PairResult.Wrong, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: x));
        Assert.Equal(PairResult.Wrong, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: y));
        Assert.Equal(PairResult.Wrong, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: y));
        // The sixth of the shared count closes the window for both new sources.
        Assert.Equal(PairResult.Closed, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: y));
        Assert.Equal(PairResult.Closed, pairing.TryVerify(nonceS, Pair(wrong, nonceS), T0, out _, source: x));
    }

    [Fact]
    public void Device_saved_only_after_confirmation()
    {
        var store = NewStore();
        var pairing = new RemotePairing();
        var offer = pairing.Start(T0);
        var nonceS = NonceS();
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Qr(offer), nonceS, "Evil‮gnp.exe", nonceC), T0, out var pending));
        // Proof accepted, nothing stored yet: the host shows the comparison code and asks.
        Assert.Empty(store.All);
        Assert.Equal(RemoteCrypto.CompareCode(Qr(offer), nonceS, nonceC), pending!.Compare);
        Assert.Equal(RemoteCrypto.Hmac(Qr(offer), "key", nonceS, nonceC), pending.Key);
        Assert.Equal("Evil‮gnp.exe", pending.Name);

        // "Abbrechen": nothing is stored.
        Assert.Null(pairing.Confirm(pending, null, "phone", new Viewport(390, 844, 3), store, T0.AddSeconds(5)));
        Assert.Empty(store.All);
        Assert.Empty(NewStore().All);
        // A pending pairing is answered once: a late "Zulassen" for the declined one stores nothing (its key is wiped).
        Assert.Throws<ArgumentException>(() => pairing.Confirm(pending, (RemoteDefaults.Conservative, null), "phone", null, store, T0.AddSeconds(6)));
        Assert.Empty(store.All);

        // "Zulassen": stored with the chosen rights and layout, and the derived key.
        offer = pairing.Start(T0.AddMinutes(1));
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, Pair(Qr(offer), nonceS, "Evil‮gnp.exe", nonceC), T0.AddMinutes(1), out pending));
        var key = pending!.Key.ToArray();
        var device = pairing.Confirm(pending, (RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, "layout-kitchen"), "tablet", new Viewport(1024, 1366, 2), store, T0.AddMinutes(2));
        Assert.NotNull(device);
        var stored = Assert.Single(store.All);
        Assert.Equal(device.Id, stored.Id);
        Assert.True(RemoteDeviceStore.ValidId(stored.Id));
        Assert.Equal("Evilgnp.exe", stored.Name); // direction characters are not kept
        Assert.Equal("tablet", stored.Form);
        Assert.Equal(RemoteTier.Control, stored.Tier);
        Assert.Equal(RemoteScopes.Default, stored.Scopes);
        Assert.False(stored.HaScripts);
        // Only the rights the PC answered with: here "Bedienen" without a right of its own.
        Assert.False(stored.PcActions || stored.PcControl || stored.DiscordControl || stored.AgentApprovals || stored.Files || stored.PhoneNotices);
        Assert.Equal("layout-kitchen", stored.LayoutId);
        Assert.Equal(new Viewport(1024, 1366, 2), stored.LastViewport);
        Assert.Equal(key, stored.Key);
        Assert.Equal(T0.AddMinutes(2), stored.PairedAt);
        Assert.Equal(T0.AddMinutes(2), stored.LastSeen);
        // The pending key is wiped once it is stored, and the pairing cannot be confirmed a second time.
        Assert.All(pending.Key, b => Assert.Equal(0, b));
        Assert.Throws<ArgumentException>(() => pairing.Confirm(pending, (RemoteDefaults.Conservative, null), "phone", null, store, T0.AddMinutes(3)));
        Assert.Single(store.All);
    }

    [Fact]
    public void Prompt_shows_hidden_characters_and_maps_the_answer()
    {
        static string L(string german, string english) => Loc.T(german, english);
        var lines = RemotePairPrompt.Lines("Evil‮gnp.exe​", "690690", "qr", "phone");
        Assert.Equal("Evil[U+202E]gnp.exe[U+200B]", lines.Single(l => l.Label == L("Gerät (Name vom Gerät)", "Device (name sent by the device)")).Value);
        Assert.Equal("690 690", lines.Single(l => l.Label == L("Vergleichscode", "Comparison code")).Value);
        Assert.Equal(L("Handy", "Phone"), lines.Single(l => l.Label == L("Art", "Kind")).Value);
        Assert.Equal(L("QR-Code", "QR code"), lines.Single(l => l.Label == L("Gekoppelt über", "Paired with")).Value);
        var odd = RemotePairPrompt.Lines(new string('n', 300), "12345‮", "x\u0007", "watch⁦");
        Assert.True(odd.Single(l => l.Label == L("Gerät (Name vom Gerät)", "Device (name sent by the device)")).Value.Length <= 81);
        Assert.Equal("12345[U+202E]", odd.Single(l => l.Label == L("Vergleichscode", "Comparison code")).Value);
        Assert.Contains("[U+0007]", odd.Single(l => l.Label == L("Gekoppelt über", "Paired with")).Value);
        Assert.Contains("[U+2066]", odd.Single(l => l.Label == L("Art", "Kind")).Value);

        var choices = RemotePairPrompt.LayoutChoices([new("layout-a", "Küche"), new("layout-b", "Flur‮")]);
        Assert.Equal([null, "layout-a", "layout-b"], choices.Select(c => c.Id));
        Assert.Equal(L("Wie am PC", "Same as the PC"), choices[0].Label);
        Assert.Equal(L("Standardseiten", "Default pages"), RemotePairPrompt.LayoutChoices(null, pcShows: false)[0].Label);
        // The existing layout itself (shared with the device that has it), not a copy "like" it.
        Assert.Equal(L("Layout „Küche“", "Layout “Küche”"), choices[1].Label);
        Assert.Contains("Flur[U+202E]", choices[2].Label);
        Assert.Single(RemotePairPrompt.LayoutChoices(null));

        // Only "Zulassen" pairs; the rights are the ticked ones ("Nur ansehen" when none is); a layout only from the offered
        // list.
        var control = new HashSet<string>(["control"]);
        var none = new HashSet<string>();
        var asView = RemoteDefaults.Conservative;
        Assert.Null(RemotePairPrompt.Result(null, control, asView, 1, choices));
        Assert.Null(RemotePairPrompt.Result(false, control, asView, 1, choices));
        Assert.Equal<(RemoteDefaults, string?)?>((asView, null), RemotePairPrompt.Result(true, none, asView, 0, choices));
        Assert.Equal<(RemoteDefaults, string?)?>((asView with { Tier = RemoteTier.Control }, "layout-a"), RemotePairPrompt.Result(true, control, asView, 1, choices));
        Assert.Equal<(RemoteDefaults, string?)?>((asView, null), RemotePairPrompt.Result(true, none, asView, 7, choices));
        Assert.Equal<(RemoteDefaults, string?)?>((asView, null), RemotePairPrompt.Result(true, none, asView, -1, choices));
        // A token that is no right is ignored, never guessed.
        Assert.Equal<(RemoteDefaults, string?)?>((asView, null), RemotePairPrompt.Result(true, new HashSet<string>(["root"]), asView, 0, choices));
    }
}

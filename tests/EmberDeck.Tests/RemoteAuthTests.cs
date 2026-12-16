using System.Globalization;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Sign-in of a paired device (E9, SR-12, SR-13, SR-16): challenge-response with the 256-bit device key over a
/// one-time server nonce, then every command carries an increasing seq and a MAC with the session key.</summary>
public sealed class RemoteAuthTests : IDisposable
{
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-auth-" + Guid.NewGuid().ToString("N"));
    private readonly RemoteDeviceStore _store;
    private readonly RemoteDevice _device;

    public RemoteAuthTests()
    {
        Directory.CreateDirectory(_dir);
        _store = new RemoteDeviceStore(Path.Combine(_dir, "remote-devices.bin"));
        _device = new RemoteDevice("dev-AAAAAAAAAAAAAAAAAAAA", "Testgerät", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null,
            RemoteCrypto.Random(32), T0, T0);
        _store.Add(_device);
    }

    public void Dispose() => Directory.Delete(_dir, true);

    /// <summary>What the phone sends: mac = Hmac(K, "auth", nonceS, nonceC).</summary>
    private static JsonObject Auth(RemoteDevice device, string nonceS, string? nonceC = null, byte[]? key = null)
    {
        nonceC ??= RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        return new JsonObject
        {
            ["t"] = "auth", ["device"] = device.Id, ["nonceC"] = nonceC,
            ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key ?? device.Key, "auth", nonceS, nonceC)),
        };
    }

    /// <summary>A signed-in session and the session key the phone derives: Ks = Hmac(K, "sess", nonceS, nonceC).</summary>
    private (RemoteAuth Auth, byte[] SessionKey) SignedIn()
    {
        var auth = new RemoteAuth();
        var nonceS = auth.NewChallenge();
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        Assert.Equal(AuthResult.Ok, auth.Authenticate(Auth(_device, nonceS, nonceC), _store, T0.AddMinutes(1)));
        return (auth, RemoteCrypto.Hmac(_device.Key, "sess", nonceS, nonceC));
    }

    private static string Mac(byte[] sessionKey, long seq, string method, string args) =>
        RemoteCrypto.B64Url(RemoteCrypto.Hmac(sessionKey, seq.ToString(CultureInfo.InvariantCulture), method, args));

    [Fact]
    public void Challenge_is_a_fresh_128_bit_nonce_in_a_v1_frame()
    {
        var auth = new RemoteAuth();
        var nonceS = auth.NewChallenge();
        Assert.True(RemoteCrypto.TryFromB64Url(nonceS, 16, out _));
        Assert.NotEqual(nonceS, new RemoteAuth().NewChallenge());
        var frame = RemoteAuth.ChallengeFrame(nonceS);
        Assert.Equal("""{"t":"challenge","v":1,"nonceS":"__"}""".Replace("__", nonceS, StringComparison.Ordinal), frame.ToJsonString());
    }

    [Fact]
    public void Sign_in_marks_the_device_as_seen()
    {
        var (auth, ks) = SignedIn();
        Assert.Equal(_device.Id, auth.Device!.Id);
        Assert.Equal(T0.AddMinutes(1), _store.Find(_device.Id)!.LastSeen);
        Assert.Equal(4401, RemoteCloseCodes.AuthFailed);
        Assert.Equal(4403, RemoteCloseCodes.Revoked);
        // A new challenge starts over and fails closed: the old session lets nothing through.
        auth.NewChallenge();
        Assert.Null(auth.Device);
        Assert.Null(auth.SessionKey);
        Assert.Equal(CommandCheck.NotSignedIn, auth.VerifyCommand(1, "weather.read", "{}", Mac(ks, 1, "weather.read", "{}")));
    }

    [Fact]
    public void Replayed_auth_is_refused()
    {
        var auth = new RemoteAuth();
        var nonceS = auth.NewChallenge();
        var message = Auth(_device, nonceS);
        Assert.Equal(AuthResult.Ok, auth.Authenticate(message, _store, T0));
        // The challenge is used up: the same frame again on this connection is refused …
        Assert.Equal(AuthResult.NoChallenge, auth.Authenticate(message, _store, T0));
        // … and on a new connection the server's nonce differs, so the recorded MAC does not fit.
        var other = new RemoteAuth();
        other.NewChallenge();
        Assert.Equal(AuthResult.Wrong, other.Authenticate(message, _store, T0));
        Assert.Null(other.Device);
        // A failed try also uses the challenge up: no second guess on the same nonce.
        Assert.Equal(AuthResult.NoChallenge, other.Authenticate(message, _store, T0));
        // No challenge sent yet: nothing to answer.
        Assert.Equal(AuthResult.NoChallenge, new RemoteAuth().Authenticate(message, _store, T0));
        // A nonce taken for pairing cannot also sign in.
        var pairing = new RemoteAuth();
        var taken = pairing.NewChallenge();
        Assert.Equal(taken, pairing.TakeChallenge());
        Assert.Null(pairing.TakeChallenge());
        Assert.Equal(AuthResult.NoChallenge, pairing.Authenticate(Auth(_device, taken), _store, T0));
    }

    [Fact]
    public void Wrong_key_or_broken_frame_is_refused()
    {
        foreach (var bad in new JsonNode?[]
        {
            null,
            new JsonArray(),
            new JsonObject { ["t"] = "auth" },
        })
        {
            var auth = new RemoteAuth();
            auth.NewChallenge();
            Assert.Equal(AuthResult.Wrong, auth.Authenticate(bad, _store, T0));
        }
        var wrongKey = new RemoteAuth();
        Assert.Equal(AuthResult.Wrong, wrongKey.Authenticate(Auth(_device, wrongKey.NewChallenge(), key: RemoteCrypto.Random(32)), _store, T0));
        var shortNonce = new RemoteAuth();
        Assert.Equal(AuthResult.Wrong, shortNonce.Authenticate(Auth(_device, shortNonce.NewChallenge(), nonceC: "AAAA"), _store, T0));
        var notAuth = new RemoteAuth();
        var frame = Auth(_device, notAuth.NewChallenge());
        frame["t"] = "pair";
        Assert.Equal(AuthResult.Wrong, notAuth.Authenticate(frame, _store, T0));
        Assert.Equal(CommandCheck.NotSignedIn, notAuth.VerifyCommand(1, "media.control", "{}", Mac(new byte[32], 1, "media.control", "{}")));
    }

    [Fact]
    public void A_sign_in_whose_store_write_fails_leaves_the_connection_signed_out()
    {
        var auth = new RemoteAuth();
        var nonceS = auth.NewChallenge();
        var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
        var ks = RemoteCrypto.Hmac(_device.Key, "sess", nonceS, nonceC);
        // "last seen" cannot be written (a folder where the temporary file must go).
        var blocker = Directory.CreateDirectory(Path.Combine(_dir, "remote-devices.bin.tmp"));
        Assert.ThrowsAny<Exception>(() => auth.Authenticate(Auth(_device, nonceS, nonceC), _store, T0.AddMinutes(1)));
        Assert.Null(auth.Device);
        Assert.Null(auth.SessionKey);
        Assert.Equal(CommandCheck.NotSignedIn, auth.VerifyCommand(1, "media.control", "{}", Mac(ks, 1, "media.control", "{}")));
        Assert.Equal(T0, _store.Find(_device.Id)!.LastSeen);
        // The challenge is gone with the failed try; a new connection signs in once the file is writable again.
        Assert.Equal(AuthResult.NoChallenge, auth.Authenticate(Auth(_device, nonceS, nonceC), _store, T0.AddMinutes(1)));
        blocker.Delete();
        var again = new RemoteAuth();
        Assert.Equal(AuthResult.Ok, again.Authenticate(Auth(_device, again.NewChallenge()), _store, T0.AddMinutes(2)));
    }

    [Fact]
    public void Seq_is_read_strictly_as_an_integer()
    {
        foreach (var good in new[] { "1", "42", "9007199254740991" })
            Assert.True(RemoteAuth.TryReadSeq(JsonNode.Parse(good), out _), good);
        foreach (var bad in new[] { "1.5", "1e0", "1.0", "\"1\"", "true", "0", "-1", "9007199254740992", "null", "[1]" })
            Assert.False(RemoteAuth.TryReadSeq(JsonNode.Parse(bad), out _), bad);
        Assert.False(RemoteAuth.TryReadSeq(null, out _));

        var before = new RemoteAuth();
        Assert.Equal(CommandCheck.NotSignedIn, before.VerifyCommand(JsonNode.Parse("""{"id":"1","seq":1,"method":"m","a":"{}","mac":"x"}""")));
        var (auth, ks) = SignedIn();
        string Frame(string seqJson, long macSeq, string a = "\"{}\"") =>
            $$"""{"id":"c1","seq":{{seqJson}},"method":"weather.read","a":{{a}},"mac":"{{Mac(ks, macSeq, "weather.read", "{}")}}"}""";
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(JsonNode.Parse(Frame("1.0", 1))));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(JsonNode.Parse(Frame("1e0", 1))));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(JsonNode.Parse(Frame("\"1\"", 1))));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(JsonNode.Parse(Frame("1", 1, a: "{}"))));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(JsonNode.Parse("[]")));
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(JsonNode.Parse(Frame("1", 1))));
        Assert.Equal(CommandCheck.Repeated, auth.VerifyCommand(JsonNode.Parse(Frame("1", 1))));
    }

    [Fact]
    public void Removed_device_cannot_authenticate()
    {
        _store.Remove(_device.Id);
        var auth = new RemoteAuth();
        Assert.Equal(AuthResult.Revoked, auth.Authenticate(Auth(_device, auth.NewChallenge()), _store, T0));
        Assert.Null(auth.Device);

        // A device unused for more than 90 days is gone as well.
        var old = _device with { Id = "dev-old-AAAAAAAAAAAAAAAA" };
        _store.Add(old);
        var late = new RemoteAuth();
        Assert.Equal(AuthResult.Revoked, late.Authenticate(Auth(old, late.NewChallenge()), _store, T0.AddDays(91)));
        Assert.Null(_store.Find(old.Id));
    }

    [Fact]
    public void Repeated_seq_is_dropped()
    {
        var (auth, ks) = SignedIn();
        const string Args = """{"action":"play"}""";
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(1, "media.control", Args, Mac(ks, 1, "media.control", Args)));
        Assert.Equal(CommandCheck.Repeated, auth.VerifyCommand(1, "media.control", Args, Mac(ks, 1, "media.control", Args)));
        // A gap is fine (a frame lost on reconnect), going back is not.
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(5, "media.control", Args, Mac(ks, 5, "media.control", Args)));
        Assert.Equal(CommandCheck.Repeated, auth.VerifyCommand(4, "weather.read", "{}", Mac(ks, 4, "weather.read", "{}")));
        Assert.Equal(CommandCheck.Repeated, auth.VerifyCommand(5, "weather.read", "{}", Mac(ks, 5, "weather.read", "{}")));
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(6, "weather.read", "{}", Mac(ks, 6, "weather.read", "{}")));
        // seq stays within JavaScript's safe integers and starts at 1.
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(0, "weather.read", "{}", Mac(ks, 0, "weather.read", "{}")));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(RemoteAuth.MaxSeq + 1, "weather.read", "{}", Mac(ks, RemoteAuth.MaxSeq + 1, "weather.read", "{}")));
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(RemoteAuth.MaxSeq, "weather.read", "{}", Mac(ks, RemoteAuth.MaxSeq, "weather.read", "{}")));
    }

    [Fact]
    public void Bad_mac_is_refused()
    {
        var (auth, ks) = SignedIn();
        const string Args = """{"action":"play"}""";
        var good = Mac(ks, 1, "media.control", Args);
        // A MAC for other content, with another key, damaged or of the wrong length.
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media.control", """{"action":"next"}""", good));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "power.action", Args, good));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(2, "media.control", Args, good));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media.control", Args, Mac(_device.Key, 1, "media.control", Args)));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media.control", Args, (good[0] == 'A' ? "B" : "A") + good[1..]));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media.control", Args, "AAAA"));
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media.control", Args, ""));
        // A method that could shift the LF-joined parts is refused before any MAC.
        Assert.Equal(CommandCheck.BadMac, auth.VerifyCommand(1, "media\ncontrol", Args, Mac(ks, 1, "media\ncontrol", Args)));
        // Refused frames do not move seq: the genuine frame 1 still works.
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(1, "media.control", Args, good));
        // A closed session lets nothing through.
        auth.SignOut();
        Assert.Null(auth.SessionKey);
        Assert.Equal(CommandCheck.NotSignedIn, auth.VerifyCommand(2, "media.control", Args, Mac(ks, 2, "media.control", Args)));
    }

    [Fact]
    public void Protocol_vector_v1()
    {
        var v = ProtocolVector.Load();
        Assert.Contains("single LF", v.Text("description"), StringComparison.Ordinal);

        var rfc = v.Json["rfc4231Case2"]!.AsObject();
        Assert.Equal(rfc["hmacHex"]!.GetValue<string>(),
            Convert.ToHexStringLower(RemoteCrypto.Hmac(Encoding.UTF8.GetBytes(rfc["key"]!.GetValue<string>()), rfc["data"]!.GetValue<string>())));

        var secret = v.Bytes("secretS");
        var nonceS = v.Text("nonceS");
        var nonceC = v.Text("nonceC");
        var name = v.Text("name");
        var seq = v.Json["seq"]!.GetValue<long>();
        var method = v.Text("method");
        var args = v.Text("args");

        // Every value, computed by the formulas of protocol v1.
        Assert.Equal(v.Text("pairProof"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, name)));
        var deviceKey = RemoteCrypto.Hmac(secret, "key", nonceS, nonceC);
        Assert.Equal(v.Text("deviceKey"), RemoteCrypto.B64Url(deviceKey));
        Assert.Equal(v.Text("authMac"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(deviceKey, "auth", nonceS, nonceC)));
        var sessionKey = RemoteCrypto.Hmac(deviceKey, "sess", nonceS, nonceC);
        Assert.Equal(v.Text("sessionKey"), RemoteCrypto.B64Url(sessionKey));
        Assert.Equal(v.Text("commandMac"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(sessionKey, seq.ToString(CultureInfo.InvariantCulture), method, args)));
        Assert.Equal(v.Text("compareCode"), RemoteCrypto.CompareCode(secret, nonceS, nonceC));
        Assert.Equal(v.Text("manualCode"), RemoteCrypto.Base32Code(v.Bytes("manualCodeBytes")));
        Assert.Equal(v.Bytes("manualCodeBytes"), RemotePairingTests.Manual(v.Text("manualCode")));
        // Pairing with the typed code: S is the code's 10 bytes, decoded from what the person typed.
        Assert.Equal(v.Text("manualPairProof"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(v.Bytes("manualCodeBytes"), "pair", nonceS, nonceC, name)));
        Assert.Equal(v.Text("manualPairProof"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemotePairingTests.Manual(v.Text("manualCode").ToLowerInvariant()), "pair", nonceS, nonceC, name)));

        // And the same values through the host's own pairing and sign-in.
        var manual = v.Bytes("manualCodeBytes");
        var pairing = new RemotePairing(count => count == RemoteCrypto.ManualCodeBytes ? manual.ToArray() : secret.ToArray());
        var offer = pairing.Start(T0);
        Assert.Equal(v.Text("secretS"), offer.QrSecretB64);
        Assert.Equal(v.Text("manualCode"), offer.ManualCode);
        var pair = new JsonObject { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name, ["proof"] = v.Text("pairProof") };
        Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, pair, T0, out var pending));
        Assert.Equal(v.Text("deviceKey"), RemoteCrypto.B64Url(pending!.Key));
        Assert.Equal(v.Text("compareCode"), pending.Compare);
        var device = pairing.Confirm(pending, (RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, null), "phone", null, _store, T0)!;

        var auth = new RemoteAuth();
        Assert.Equal(nonceS, auth.NewChallenge(nonceS));
        var signIn = new JsonObject { ["t"] = "auth", ["device"] = device.Id, ["nonceC"] = nonceC, ["mac"] = v.Text("authMac") };
        Assert.Equal(AuthResult.Ok, auth.Authenticate(signIn, _store, T0));
        Assert.Equal(v.Text("sessionKey"), RemoteCrypto.B64Url(auth.SessionKey!));
        Assert.Equal(CommandCheck.Ok, auth.VerifyCommand(seq, method, args, v.Text("commandMac")));
        Assert.Equal(CommandCheck.Repeated, auth.VerifyCommand(seq, method, args, v.Text("commandMac")));

        // The manual-code path through the host's pairing: same window, proof keyed with the code's bytes.
        var byCode = new RemotePairing(count => count == RemoteCrypto.ManualCodeBytes ? manual.ToArray() : secret.ToArray());
        byCode.Start(T0);
        var codePair = new JsonObject { ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = name, ["proof"] = v.Text("manualPairProof") };
        Assert.Equal(PairResult.Ok, byCode.TryVerify(nonceS, codePair, T0.AddMinutes(5), out var byCodePending));
        Assert.Equal("code", byCodePending!.Via);
        Assert.Equal(RemoteCrypto.Hmac(manual, "key", nonceS, nonceC), byCodePending.Key);
        Assert.Equal(RemoteCrypto.CompareCode(manual, nonceS, nonceC), byCodePending.Compare);
    }
}

using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The one-tap handover of a paired browser page to the remote access's VPN address (RemoteHandover): a nonce
/// per device, the token only the page's key can work out, single use, 60 seconds, the VPN key wrapped for this
/// connection only, and a lock after too many failed tries.</summary>
public sealed class RemoteHandoverTests : IDisposable
{
    private const string DeviceId = "dev-HANDOVER-0001";
    private const string OtherId = "dev-HANDOVER-0002";
    private static readonly byte[] Key = [.. Enumerable.Range(1, 32).Select(i => (byte)i)];
    private static readonly byte[] OtherKey = [.. Enumerable.Range(101, 32).Select(i => (byte)i)];
    private static readonly DateTimeOffset T0 = new(2026, 12, 20, 12, 0, 0, TimeSpan.Zero);

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-handover-" + Guid.NewGuid().ToString("N"));
    private readonly RemoteDeviceStore _devices;

    public RemoteHandoverTests()
    {
        Directory.CreateDirectory(_dir);
        _devices = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        _devices.Add(new RemoteDevice(DeviceId, "Testgerät", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, Key, T0, T0));
        _devices.Add(new RemoteDevice(OtherId, "Anderes", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, OtherKey, T0, T0));
    }

    public void Dispose()
    {
        try { Directory.Delete(_dir, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private static readonly string NonceS = RemoteCrypto.B64Url(Enumerable.Repeat((byte)7, 16).ToArray());
    private static readonly string NonceC = RemoteCrypto.B64Url(Enumerable.Repeat((byte)9, 16).ToArray());

    /// <summary>The frame a page sends on the VPN address: the proof with the token of its own key.</summary>
    private static JsonObject Frame(string nonce, byte[] pageKey, string device = DeviceId) => new()
    {
        ["t"] = "handover",
        ["device"] = device,
        ["nonce"] = nonce,
        ["nonceC"] = NonceC,
        ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteCrypto.Hmac(pageKey, "handover", nonce), "redeem", NonceS, NonceC)),
    };

    /// <summary>The VPN key out of an answer, unwrapped with the token as the page does it.</summary>
    private static byte[] Unwrap(JsonObject answer, string nonce, byte[] pageKey)
    {
        var token = RemoteCrypto.Hmac(pageKey, "handover", nonce);
        var wrap = RemoteCrypto.Hmac(token, "wrap", NonceS, NonceC);
        var wrapped = RemoteCrypto.FromB64Url(answer["key"]!.GetValue<string>());
        return [.. wrapped.Select((b, i) => (byte)(b ^ wrap[i]))];
    }

    [Fact]
    public void A_redeemed_nonce_hands_the_device_its_vpn_key_once()
    {
        var handover = new RemoteHandover();
        var nonce = handover.Issue(DeviceId, false, T0)!;
        Assert.Equal(HandoverResult.Ok, handover.Redeem(NonceS, Frame(nonce, Key), _devices, T0.AddSeconds(5), out var answer));
        Assert.Equal("handedOver", answer!["t"]!.GetValue<string>());
        Assert.Equal(DeviceId, answer["device"]!.GetValue<string>());
        var vpnKey = Unwrap(answer, nonce, Key);
        Assert.Equal(RemoteHandover.VpnKey(Key), vpnKey);
        Assert.NotEqual(Key, vpnKey);
        // The answer proves the key for this connection's nonces.
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(vpnKey, "handedOver", NonceS, NonceC)), answer["mac"]!.GetValue<string>());
        // Neither the device's key nor the VPN key travel as they are.
        Assert.DoesNotContain(RemoteCrypto.B64Url(Key), answer.ToJsonString());
        Assert.DoesNotContain(RemoteCrypto.B64Url(vpnKey), answer.ToJsonString());
        // Single use.
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(nonce, Key), _devices, T0.AddSeconds(6), out answer));
        Assert.Null(answer);
    }

    [Fact]
    public void The_vpn_frame_and_the_handover_match_protocol_vector_v1()
    {
        // The same values as src/ui/src/remote/protocol.test.ts: the page and the host sign and wrap alike.
        var vector = ProtocolVector.Load();
        var deviceKey = vector.Bytes("deviceKey");
        var (nonceS, nonceC, nonce) = (vector.Text("nonceS"), vector.Text("nonceC"), vector.Text("handoverNonce"));
        Assert.Equal(vector.Text("vpnFrameMac"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(vector.Bytes("sessionKey"), "vpn", vector.Text("vpnOrigin"), "")));
        Assert.Equal(vector.Text("vpnKey"), RemoteCrypto.B64Url(RemoteHandover.VpnKey(deviceKey)));
        var token = RemoteHandover.Token(deviceKey, nonce);
        Assert.Equal(vector.Text("handoverToken"), RemoteCrypto.B64Url(token));
        Assert.Equal(vector.Text("handoverProof"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(token, "redeem", nonceS, nonceC)));
        // The host's answer for that connection, through Redeem itself.
        var store = new RemoteDeviceStore(Path.Combine(_dir, "vector-" + RemoteDeviceStore.FileName));
        store.Add(new RemoteDevice(DeviceId, "Vektor", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, deviceKey, T0, T0));
        var handover = new RemoteHandover();
        var issued = handover.Issue(DeviceId, false, T0)!;
        // The vector's nonce stands in for the random one: a frame with the vector's proof for the issued nonce.
        var frame = new JsonObject
        {
            ["t"] = "handover", ["device"] = DeviceId, ["nonce"] = issued, ["nonceC"] = nonceC,
            ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteHandover.Token(deviceKey, issued), "redeem", nonceS, nonceC)),
        };
        Assert.Equal(HandoverResult.Ok, handover.Redeem(nonceS, frame, store, T0.AddSeconds(1), out var answer));
        var wrap = RemoteCrypto.Hmac(RemoteHandover.Token(deviceKey, issued), "wrap", nonceS, nonceC);
        var unwrapped = RemoteCrypto.FromB64Url(answer!["key"]!.GetValue<string>()).Select((b, i) => (byte)(b ^ wrap[i])).ToArray();
        Assert.Equal(vector.Text("vpnKey"), RemoteCrypto.B64Url(unwrapped));
        // The vector's own wrapped key and MAC (for its nonce) unwrap to the same VPN key as the page does it.
        var vectorWrap = RemoteCrypto.Hmac(token, "wrap", nonceS, nonceC);
        var vectorKey = vector.Bytes("handedOverKey").Select((b, i) => (byte)(b ^ vectorWrap[i])).ToArray();
        Assert.Equal(vector.Text("vpnKey"), RemoteCrypto.B64Url(vectorKey));
        Assert.Equal(vector.Text("handedOverMac"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(vectorKey, "handedOver", nonceS, nonceC)));
    }

    [Fact]
    public void A_nonce_expires_after_a_minute()
    {
        var handover = new RemoteHandover();
        var nonce = handover.Issue(DeviceId, false, T0)!;
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(nonce, Key), _devices, T0 + RemoteHandover.Lifetime, out _));
        Assert.Equal(0, handover.Open);
    }

    [Fact]
    public void Another_device_a_wrong_proof_or_another_key_never_redeem_and_use_the_nonce_up()
    {
        var handover = new RemoteHandover();
        // Issued for one device, redeemed as another (with that one's own key): refused, and gone.
        var nonce = handover.Issue(DeviceId, false, T0)!;
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(nonce, OtherKey, OtherId), _devices, T0.AddSeconds(1), out _));
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(nonce, Key), _devices, T0.AddSeconds(1), out _));
        // Someone who saw only the nonce (it travels over the Wi-Fi) has no key to work out the token.
        var seen = handover.Issue(DeviceId, false, T0.AddSeconds(10))!;
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(seen, OtherKey), _devices, T0.AddSeconds(11), out _));
        // A page that signed in with the device's key cannot answer an offer made for its VPN key, nor the other way round.
        var viaVpn = handover.Issue(DeviceId, true, T0.AddSeconds(20))!;
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(viaVpn, Key), _devices, T0.AddSeconds(21), out _));
        // Malformed frames count as failures too.
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, new JsonObject { ["t"] = "handover", ["device"] = DeviceId }, _devices, T0.AddSeconds(22), out _));
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame("not-a-nonce", Key), _devices, T0.AddSeconds(22), out _));
    }

    [Fact]
    public void A_page_on_the_vpn_address_hands_over_with_its_vpn_key()
    {
        // The home-screen app of an iPhone has its own storage: the Safari page there hands over once more.
        var handover = new RemoteHandover();
        var vpnKey = RemoteHandover.VpnKey(Key);
        var nonce = handover.Issue(DeviceId, true, T0)!;
        Assert.Equal(HandoverResult.Ok, handover.Redeem(NonceS, Frame(nonce, vpnKey), _devices, T0.AddSeconds(2), out var answer));
        Assert.Equal(vpnKey, Unwrap(answer!, nonce, vpnKey));
    }

    [Fact]
    public void One_nonce_per_device_and_not_more_often_than_every_few_seconds()
    {
        var handover = new RemoteHandover();
        var first = handover.Issue(DeviceId, false, T0)!;
        Assert.Null(handover.Issue(DeviceId, false, T0.AddSeconds(1)));
        var second = handover.Issue(DeviceId, false, T0 + RemoteHandover.StartGap)!;
        Assert.NotEqual(first, second);
        Assert.Equal(1, handover.Open);
        Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(first, Key), _devices, T0.AddSeconds(4), out _));
        // Another device has its own.
        Assert.NotNull(handover.Issue(OtherId, false, T0.AddSeconds(4)));
        Assert.Throws<ArgumentException>(() => handover.Issue("bad id", false, T0));
    }

    [Fact]
    public void Too_many_failures_lock_every_handover_for_a_while()
    {
        var handover = new RemoteHandover();
        var good = handover.Issue(DeviceId, false, T0)!;
        for (var i = 0; i < RemoteHandover.FailuresAllowed - 1; i++)
            Assert.Equal(HandoverResult.Refused, handover.Redeem(NonceS, Frame(RemoteCrypto.B64Url(RemoteCrypto.Random(16)), Key), _devices, T0.AddSeconds(1), out _));
        Assert.Equal(HandoverResult.Locked, handover.Redeem(NonceS, Frame(RemoteCrypto.B64Url(RemoteCrypto.Random(16)), Key), _devices, T0.AddSeconds(1), out _));
        // Locked: even a right proof waits, and the open nonces are gone.
        Assert.Equal(HandoverResult.Locked, handover.Redeem(NonceS, Frame(good, Key), _devices, T0.AddSeconds(2), out _));
        Assert.Equal(0, handover.Open);
        var later = T0 + RemoteHandover.LockTime + TimeSpan.FromSeconds(3);
        var again = handover.Issue(DeviceId, false, later)!;
        Assert.Equal(HandoverResult.Ok, handover.Redeem(NonceS, Frame(again, Key), _devices, later.AddSeconds(1), out _));
    }

    [Fact]
    public void A_removed_device_is_revoked()
    {
        var handover = new RemoteHandover();
        var nonce = handover.Issue(DeviceId, false, T0)!;
        _devices.Remove(DeviceId);
        Assert.Equal(HandoverResult.Revoked, handover.Redeem(NonceS, Frame(nonce, Key), _devices, T0.AddSeconds(1), out var answer));
        Assert.Null(answer);
    }

    [Fact]
    public void The_vpn_key_signs_in_only_where_the_connection_accepts_it()
    {
        var vpnKey = RemoteHandover.VpnKey(Key);
        JsonObject Auth(byte[] key) => new()
        {
            ["t"] = "auth", ["device"] = DeviceId, ["nonceC"] = NonceC,
            ["mac"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(key, "auth", NonceS, NonceC)),
        };
        // The LAN and loopback listeners: only the device's own key.
        var lan = new RemoteAuth();
        lan.NewChallenge(NonceS);
        Assert.Equal(AuthResult.Wrong, lan.Authenticate(Auth(vpnKey), _devices, T0));
        // The VPN listener: the device's key (the app) and its VPN key (a handed-over browser page), the same device.
        var vpn = new RemoteAuth { AcceptVpnKey = true };
        vpn.NewChallenge(NonceS);
        Assert.Equal(AuthResult.Ok, vpn.Authenticate(Auth(vpnKey), _devices, T0));
        Assert.True(vpn.VpnKeyUsed);
        Assert.Equal(DeviceId, vpn.Device!.Id);
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(vpnKey, "ready", NonceS, NonceC)), vpn.ReadyMac);
        var app = new RemoteAuth { AcceptVpnKey = true };
        app.NewChallenge(NonceS);
        Assert.Equal(AuthResult.Ok, app.Authenticate(Auth(Key), _devices, T0));
        Assert.False(app.VpnKeyUsed);
        // The signed "vpn" frame uses the session key.
        Assert.Equal(RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteCrypto.Hmac(Key, "sess", NonceS, NonceC), "vpn", "http://o", "")), app.Sign("vpn", "http://o", ""));
        Assert.Null(new RemoteAuth().Sign("vpn", "", ""));
    }
}

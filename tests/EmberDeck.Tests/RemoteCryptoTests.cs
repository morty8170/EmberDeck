using System.Text;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The building blocks of pairing and sign-in for phones and tablets: HMAC over LF-joined UTF-8 parts, random
/// bytes, the manual code (Crockford base32), the comparison code and strict base64url.</summary>
public sealed class RemoteCryptoTests
{
    [Fact]
    public void Hmac_matches_rfc4231_case2()
    {
        var mac = RemoteCrypto.Hmac(Encoding.UTF8.GetBytes("Jefe"), "what do ya want for nothing?");
        Assert.Equal("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", Convert.ToHexStringLower(mac));
    }

    [Fact]
    public void Hmac_joins_parts_with_a_single_line_feed()
    {
        var key = Encoding.UTF8.GetBytes("key");
        Assert.Equal(RemoteCrypto.Hmac(key, "auth\nnonce"), RemoteCrypto.Hmac(key, "auth", "nonce"));
        Assert.NotEqual(RemoteCrypto.Hmac(key, "auth", "nonce"), RemoteCrypto.Hmac(key, "authnonce"));
        // UTF-8, not the platform code page.
        Assert.Equal(RemoteCrypto.Hmac(key, "Testgerät"), System.Security.Cryptography.HMACSHA256.HashData(key, Encoding.UTF8.GetBytes("Testgerät")));
    }

    [Fact]
    public void Random_gives_the_requested_number_of_fresh_bytes()
    {
        var a = RemoteCrypto.Random(32);
        var b = RemoteCrypto.Random(32);
        Assert.Equal(32, a.Length);
        Assert.NotEqual(a, b);
        Assert.Throws<ArgumentOutOfRangeException>(() => RemoteCrypto.Random(0));
    }

    [Fact]
    public void Manual_code_is_crockford_base32_in_groups_of_four()
    {
        Assert.Equal("60RK-4CSM-6MV3-EE1S", RemoteCrypto.Base32Code(Encoding.ASCII.GetBytes("0123456789")));
        Assert.Equal("0000-0000-0000-0000", RemoteCrypto.Base32Code(new byte[10]));
        Assert.Equal("ZZZZ-ZZZZ-ZZZZ-ZZZZ", RemoteCrypto.Base32Code(Enumerable.Repeat((byte)0xFF, 10).ToArray()));
        // 80 bits exactly: nothing else is a manual code.
        Assert.Throws<ArgumentException>(() => RemoteCrypto.Base32Code(new byte[9]));
        Assert.Throws<ArgumentException>(() => RemoteCrypto.Base32Code(new byte[16]));
        for (var i = 0; i < 50; i++)
            Assert.Matches("^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){3}$", RemoteCrypto.Base32Code(RemoteCrypto.Random(10)));
    }

    [Fact]
    public void Ready_mac_matches_the_shared_vector()
    {
        // The ready frame's answer to the sign-in (RemoteAuth.ReadyMac; the page: protocol.ts readyMac, integration B13).
        var v = ProtocolVector.Load();
        Assert.Equal(v.Text("readyMac"), RemoteCrypto.B64Url(RemoteCrypto.Hmac(v.Bytes("deviceKey"), "ready", v.Text("nonceS"), v.Text("nonceC"))));
        Assert.NotEqual(v.Text("authMac"), v.Text("readyMac"));
    }

    [Fact]
    public void Compare_code_is_six_digits_from_the_first_four_bytes()
    {
        var v = ProtocolVector.Load();
        Assert.Equal(v.Text("compareCode"), RemoteCrypto.CompareCode(v.Bytes("secretS"), v.Text("nonceS"), v.Text("nonceC")));
        for (var i = 0; i < 50; i++)
            Assert.Matches("^[0-9]{6}$", RemoteCrypto.CompareCode(RemoteCrypto.Random(16), RemoteCrypto.B64Url(RemoteCrypto.Random(16)), RemoteCrypto.B64Url(RemoteCrypto.Random(16))));
    }

    [Fact]
    public void B64url_has_no_padding_and_reads_only_canonical_text()
    {
        var bytes = new byte[] { 0xFB, 0xFF, 0xBF, 0x00, 0x01 };
        Assert.Equal("-_-_AAE", RemoteCrypto.B64Url(bytes));
        Assert.True(RemoteCrypto.TryFromB64Url("-_-_AAE", out var back));
        Assert.Equal(bytes, back);
        // Standard base64 characters, padding, white space, an impossible length and non-zero spare bits are refused,
        // so one value has exactly one spelling.
        foreach (var bad in new[] { "+/+/AAE", "-_-_AAE=", "-_-_ AAE", "-_-_AAE\n", "A", "-_-_AAF", "", "äbc" })
            Assert.False(RemoteCrypto.TryFromB64Url(bad, out _), bad);
        Assert.False(RemoteCrypto.TryFromB64Url(null, out _));
        Assert.Throws<FormatException>(() => RemoteCrypto.FromB64Url("a=b"));
    }
}

/// <summary>The shared test vector of protocol v1 (src/ui/src/remote/protocol-vector-v1.json, also read by
/// src/ui/src/remote/protocol.test.ts). Its values stay in that one file instead of being copied into tests.</summary>
internal sealed class ProtocolVector(System.Text.Json.Nodes.JsonObject json)
{
    public const string Path = "src/ui/src/remote/protocol-vector-v1.json";
    public static ProtocolVector Load() => new(System.Text.Json.Nodes.JsonNode.Parse(Repository.Read(Path))!.AsObject());
    public System.Text.Json.Nodes.JsonObject Json { get; } = json;
    public string Text(string key) => Json[key]!.GetValue<string>();
    public byte[] Bytes(string key) => RemoteCrypto.FromB64Url(Text(key));
}

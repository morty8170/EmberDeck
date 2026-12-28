using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Keys and MACs of the file upload (RemoteUploadKey) and the vectors the phone page and the Android app are
/// tested against (Fixtures/upload-vectors.json).</summary>
public sealed class RemoteUploadKeyTests
{
    private const string Id = "QEFCQ0RFRkdISUpLTE1OTw";
    private static readonly byte[] SessionKey = ProtocolVector.Load().Bytes("sessionKey");

    /// <summary>What RemoteAuth.Sign does, with a fixed session key.</summary>
    private static string Sign(params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(SessionKey, parts));

    private static RemoteUploadKey Key(string id = Id) => RemoteUploadKey.From(Sign, id)!;

    [Fact]
    public void The_vectors_are_what_the_host_works_out()
    {
        var made = UploadVectors.Build();
        // After a wanted change of the contract: run this test once with EMBERDECK_WRITE_VECTORS=1, then check the file with
        // the page's and the app's tests.
        if (Environment.GetEnvironmentVariable("EMBERDECK_WRITE_VECTORS") == "1") File.WriteAllText(Path.Combine(Repository.Root, UploadVectors.Path), made, new UTF8Encoding(false));
        Assert.Equal(made, Repository.Read(UploadVectors.Path).ReplaceLineEndings("\n"));
    }

    [Fact]
    public void Every_piece_of_the_vectors_passes_and_every_wrong_one_is_refused()
    {
        var json = JsonNode.Parse(Repository.Read(UploadVectors.Path))!;
        var good = json["pieces"]!.AsArray();
        var wrong = json["refused"]!.AsArray();
        Assert.True(good.Count >= 6 && wrong.Count >= 8);
        foreach (var piece in good) Assert.True(Check(piece!), (string)piece!["case"]!);
        foreach (var piece in wrong) Assert.False(Check(piece!), (string)piece!["case"]!);

        static bool Check(JsonNode piece)
        {
            using var key = Key((string)piece["upload"]!);
            return key.IsPieceMac((string)piece["mac"]!, (long)piece["offset"]!, UploadVectors.Content((long)piece["offset"]!, (int)piece["length"]!, (int)piece["seed"]!));
        }
    }

    [Fact]
    public void The_key_comes_from_a_signed_in_session_and_ends_with_it()
    {
        var vector = ProtocolVector.Load();
        var auth = new RemoteAuth();
        Assert.Null(RemoteUploadKey.From(auth.Sign, Id));
        Assert.Null(RemoteUploadKey.From(null, Id));

        var directory = Directory.CreateTempSubdirectory("emberdeck-upload-key-");
        try
        {
            var store = new RemoteDeviceStore(Path.Combine(directory.FullName, "devices.bin"));
            const string device = "dev-AAAAAAAAAAAAAAAAAAAA";
            store.Add(new RemoteDevice(device, "Test", "phone", RemoteTier.View, RemoteScopes.Default, false, null, null, vector.Bytes("deviceKey"), DateTimeOffset.UtcNow, DateTimeOffset.UtcNow));
            auth.NewChallenge(vector.Text("nonceS"));
            Assert.Equal(AuthResult.Ok, auth.Authenticate(new JsonObject { ["t"] = "auth", ["device"] = device, ["nonceC"] = vector.Text("nonceC"), ["mac"] = vector.Text("authMac") }, store));

            using var live = RemoteUploadKey.From(auth.Sign, Id)!;
            using var expected = Key();
            Assert.Equal(expected.PieceMac(0, [1, 2, 3]), live.PieceMac(0, [1, 2, 3]));
            auth.SignOut();
            Assert.Null(RemoteUploadKey.From(auth.Sign, Id));
        }
        finally { directory.Delete(true); }
    }

    [Theory]
    [InlineData("")]
    [InlineData("QEFCQ0RFRkdISUpLTE1O")]
    [InlineData("QEFCQ0RFRkdISUpLTE1OTx")]
    [InlineData("QEFCQ0RFRkdISUpLTE1OTw==")]
    [InlineData("QEFCQ0RFRkdISUpLTE1OT\n")]
    public void Only_an_upload_id_makes_a_key(string id) => Assert.Throws<ArgumentException>(() => RemoteUploadKey.From(Sign, id));

    [Fact]
    public void A_text_that_is_no_mac_is_refused_without_an_exception()
    {
        using var key = Key();
        var mac = key.PieceMac(0, [7]);
        Assert.True(key.IsPieceMac(mac, 0, [7]));
        foreach (var bad in new[] { null, "", " " + mac, mac + "=", mac[..42], mac + "A", Convert.ToHexString(RemoteCrypto.FromB64Url(mac)) })
            Assert.False(key.IsPieceMac(bad, 0, [7]), bad);
    }

    [Theory]
    [InlineData(-262144, 1)]
    [InlineData(1, 1)]
    [InlineData(262143, 1)]
    [InlineData(4294967296, 1)]
    [InlineData(0, 0)]
    [InlineData(0, 262145)]
    public void A_place_or_length_no_piece_can_have_gets_no_mac(long offset, int length)
    {
        using var key = Key();
        Assert.Throws<ArgumentOutOfRangeException>(() => key.PieceMac(offset, new byte[length]));
        Assert.False(key.IsPieceMac(RemoteCrypto.B64Url(new byte[32]), offset, new byte[length]));
    }

    [Fact]
    public void A_wiped_key_signs_and_accepts_nothing()
    {
        var key = Key();
        key.Dispose();
        Assert.Throws<ObjectDisposedException>(() => key.PieceMac(0, [1]));
        Assert.Throws<ObjectDisposedException>(() => key.IsPieceMac("x", 0, [1]));
        Assert.Throws<ObjectDisposedException>(() => key.SavedProof(RemoteCrypto.B64Url(new byte[32]), "a.jpg"));
    }

    [Fact]
    public void A_piece_mac_and_a_proof_never_stand_for_each_other()
    {
        using var key = Key();
        var digest = RemoteCrypto.B64Url(SHA256.HashData(new byte[] { 1 }));
        Assert.NotEqual(key.PieceMac(0, [1]), key.SavedProof(digest, "0"));
        Assert.NotEqual(key.SavedProof(digest, "a.jpg"), key.SavedProof(digest, "a (2).jpg"));
        Assert.Throws<ArgumentException>(() => key.SavedProof("no digest", "a.jpg"));
        Assert.Throws<ArgumentException>(() => key.SavedProof(digest, ""));
    }
}

/// <summary>Builds Fixtures/upload-vectors.json. Every case stands on one line, so the app's tests read it without a JSON
/// library.</summary>
internal static class UploadVectors
{
    public const string Path = "tests/EmberDeck.Tests/Fixtures/upload-vectors.json";
    private static readonly JsonSerializerOptions Plain = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>The bytes of a test file from <paramref name="offset"/>: byte p is (p + p / 251 + seed) mod 256.</summary>
    public static byte[] Content(long offset, int length, int seed)
    {
        var bytes = new byte[length];
        for (var i = 0; i < length; i++) { var p = offset + i; bytes[i] = (byte)((p + p / 251 + seed) % 256); }
        return bytes;
    }

    public static string Build()
    {
        var protocol = ProtocolVector.Load();
        var session = protocol.Bytes("sessionKey");
        string Sign(params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(session, parts));
        string[] ids = [Run(0x40), Run(0x50)];
        const int full = RemoteUploadKey.PieceSize;
        const long max = RemoteUploadKey.MaxFileSize;

        JsonObject Piece(string name, string id, int seed, long offset, int length)
        {
            using var key = RemoteUploadKey.From(Sign, id)!;
            var content = Content(offset, length, seed);
            return new() { ["case"] = name, ["upload"] = id, ["seed"] = seed, ["offset"] = offset, ["length"] = length, ["sha256"] = Digest(content), ["mac"] = key.PieceMac(offset, content) };
        }

        JsonObject Saved(string name, string id, int seed, int size, string saved)
        {
            using var key = RemoteUploadKey.From(Sign, id)!;
            var digest = Digest(Content(0, size, seed));
            return new() { ["case"] = name, ["upload"] = id, ["seed"] = seed, ["size"] = size, ["pieces"] = (size + full - 1) / full, ["sha256"] = digest, ["name"] = saved, ["proof"] = key.SavedProof(digest, saved) };
        }

        // The right MAC of the first piece of upload 1 is worked out differently in each of these; the host refuses them all.
        var right = Piece("", ids[0], 1, full, full);
        var digest = (string)right["sha256"]!;
        var at = full.ToString(CultureInfo.InvariantCulture);
        var uploadKey = RemoteCrypto.Hmac(session, "upload", ids[0]);
        string Mac(byte[] key, params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(key, parts));
        JsonObject Wrong(string name, string mac, int seed = 1, long offset = full, int length = full, int upload = 0) =>
            new() { ["case"] = name, ["upload"] = ids[upload], ["seed"] = seed, ["offset"] = offset, ["length"] = length, ["mac"] = mac };
        var mac = (string)right["mac"]!;

        const string name = "Grüße \"am See\" 📷.jpg";
        var arguments = JsonSerializer.Serialize(new { name, size = 600000, type = "image/jpeg" }, Plain);
        var lines = new StringBuilder("{\n");
        void One(string key, JsonNode? value) => lines.Append("  ").Append(JsonSerializer.Serialize(key)).Append(": ").Append(value!.ToJsonString(Plain)).Append(",\n");
        void List(string key, bool last, params JsonObject[] cases) =>
            lines.Append("  ").Append(JsonSerializer.Serialize(key)).Append(": [\n").Append(string.Join(",\n", cases.Select(c => "    " + c.ToJsonString(Plain)))).Append(last ? "\n  ]\n" : "\n  ],\n");

        One("about", "File upload from a phone or tablet. HMAC-SHA256 over parts joined with one LF (UTF-8); digests, keys and MACs as base64url without padding. uploadKey = Hmac(sessionKey, 'upload', upload); piece mac = Hmac(uploadKey, 'piece', offset, sha256 of the piece); proof = Hmac(uploadKey, 'saved', sha256 of the file, name). Byte p of a test file (p counts from the start of the file, not of the piece) is (p + floor(p / 251) + seed) mod 256. Invented test data; made and checked by RemoteUploadKeyTests.");
        One("pieceSize", full);
        One("maxFileSize", max);
        One("session", new JsonObject { ["deviceKey"] = protocol.Text("deviceKey"), ["nonceS"] = protocol.Text("nonceS"), ["nonceC"] = protocol.Text("nonceC"),
            ["authMac"] = protocol.Text("authMac"), ["readyMac"] = protocol.Text("readyMac"), ["sessionKey"] = protocol.Text("sessionKey") });
        One("command", new JsonObject { ["seq"] = 1, ["method"] = "files.begin", ["a"] = arguments, ["mac"] = Mac(session, "1", "files.begin", arguments) });
        List("uploads", false, [.. ids.Select(id => new JsonObject { ["upload"] = id, ["uploadKey"] = Mac(session, "upload", id) })]);
        List("pieces", false,
            Piece("one byte", ids[0], 0, 0, 1),
            Piece("the first full piece", ids[0], 1, 0, full),
            Piece("the second full piece", ids[0], 1, full, full),
            Piece("a short last piece", ids[0], 1, 2L * full, 600000 - 2 * full),
            Piece("the same bytes and place in another upload", ids[1], 1, full, full),
            Piece("beyond 2 GB (31 bits are too few)", ids[1], 9, 2147483648, 1000),
            Piece("the last piece of the largest file", ids[1], 200, max - full, full));
        List("files", false,
            Saved("no bytes, no pieces", ids[0], 0, 0, "leer.txt"),
            Saved("one byte", ids[0], 0, 1, "a"),
            Saved("exactly one piece", ids[1], 1, full, "IMG_0001 (2).jpg"),
            Saved("three pieces", ids[0], 1, 600000, "Grüße am See 📷.jpg"));
        List("refused", true,
            Wrong("another place", mac, offset: 0),
            Wrong("another content", mac, seed: 2),
            Wrong("one byte less", mac, length: full - 1),
            Wrong("another upload", mac, upload: 1),
            Wrong("signed with the session key", Mac(session, "piece", at, digest)),
            Wrong("signed with the upload id", Mac(RemoteCrypto.FromB64Url(ids[0]), "piece", at, digest)),
            Wrong("without the word piece", Mac(uploadKey, at, digest)),
            Wrong("digest as hexadecimal", Mac(uploadKey, "piece", at, Convert.ToHexStringLower(RemoteCrypto.FromB64Url(digest)))),
            Wrong("place as piece number", Mac(uploadKey, "piece", "1", digest)),
            Wrong("with padding", mac + "="),
            Wrong("empty", ""));
        return lines.Append("}\n").ToString();
    }

    private static string Digest(byte[] content) => RemoteCrypto.B64Url(SHA256.HashData(content));
    private static string Run(int first) => RemoteCrypto.B64Url([.. Enumerable.Range(first, 16).Select(b => (byte)b)]);
}

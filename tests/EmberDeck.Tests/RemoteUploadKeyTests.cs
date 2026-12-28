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
    private static readonly string Sum = RemoteCrypto.B64Url(SHA256.HashData(new byte[] { 7 }));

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
    public void Every_piece_of_the_vectors_passes_and_every_wrong_one_is_refused_at_its_step()
    {
        var json = JsonNode.Parse(Repository.Read(UploadVectors.Path))!;
        var good = json["pieces"]!.AsArray();
        var wrong = json["refused"]!.AsArray();
        Assert.True(good.Count >= 7 && wrong.Count >= 14);
        foreach (var piece in good) Assert.Equal(((string)piece!["case"]!, ""), ((string)piece["case"]!, Refused(piece)));
        foreach (var piece in wrong) Assert.Equal(((string)piece!["case"]!, (string)piece["at"]!), ((string)piece["case"]!, Refused(piece)));
        // Both steps are there: before a byte of the body is read, and after it.
        Assert.Contains(wrong, piece => (string)piece!["at"]! == "head");
        Assert.Contains(wrong, piece => (string)piece!["at"]! == "body");

        // The host's order: headers, MAC, and only then the body.
        static string Refused(JsonNode piece)
        {
            using var key = Key((string)piece["upload"]!);
            var head = RemotePieceHead.Read(((long)piece["offset"]!).ToString(CultureInfo.InvariantCulture), ((long)piece["try"]!).ToString(CultureInfo.InvariantCulture), (string)piece["sum"]!);
            if (head == null || key.Check((string)piece["mac"]!, head) != RemotePieceCheck.Good) return "head";
            return head.Holds(UploadVectors.Content((long)piece["offset"]!, (int)piece["length"]!, (int)piece["seed"]!)) ? "" : "body";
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
            var head = RemotePieceHead.Of(0, 1, [1, 2, 3]);
            Assert.Equal(43, expected.PieceMac(head).Length);
            Assert.Equal(expected.PieceMac(head), live.PieceMac(head));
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
        var head = RemotePieceHead.Of(0, 1, [7]);
        var mac = key.PieceMac(head);
        Assert.Equal(RemotePieceCheck.Good, key.Check(mac, head));
        foreach (var bad in new[] { null, "", " " + mac, mac + "=", mac[..42], mac + "A", Convert.ToHexString(RemoteCrypto.FromB64Url(mac)) })
            Assert.Equal(RemotePieceCheck.Refused, key.Check(bad, head));
    }

    [Theory]
    [InlineData("0", "1")]
    [InlineData("262144", "2")]
    [InlineData("4294705152", "2147483647")]
    public void Headers_as_a_client_sends_them_are_read(string offset, string number)
    {
        var head = RemotePieceHead.Read(offset, number, Sum);
        Assert.NotNull(head);
        Assert.Equal((offset, number, Sum), (head.Offset.ToString(CultureInfo.InvariantCulture), head.Try.ToString(CultureInfo.InvariantCulture), head.Sum));
    }

    [Theory]
    [InlineData(null, "1")]
    [InlineData("", "1")]
    [InlineData("-262144", "1")]
    [InlineData("+0", "1")]
    [InlineData("00", "1")]
    [InlineData("0262144", "1")]
    [InlineData(" 0", "1")]
    [InlineData("1", "1")]
    [InlineData("262143", "1")]
    [InlineData("4294967296", "1")]
    [InlineData("18446744073709551616", "1")]
    [InlineData("0", null)]
    [InlineData("0", "")]
    [InlineData("0", "0")]
    [InlineData("0", "-1")]
    [InlineData("0", "01")]
    [InlineData("0", "1 ")]
    [InlineData("0", "1.0")]
    [InlineData("0", "2147483648")]
    public void A_number_in_any_other_spelling_is_no_header(string? offset, string? number)
    {
        Assert.NotNull(RemotePieceHead.Read("0", "1", Sum));
        Assert.Null(RemotePieceHead.Read(offset, number, Sum));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("AAAA")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB")]
    public void Only_a_sha256_is_a_sum(string? sum)
    {
        Assert.NotNull(RemotePieceHead.Read("0", "1", Sum));
        Assert.Null(RemotePieceHead.Read("0", "1", sum));
    }

    [Theory]
    [InlineData(1, 1, 1)]
    [InlineData(-262144, 1, 1)]
    [InlineData(4294967296, 1, 1)]
    [InlineData(0, 0, 1)]
    [InlineData(0, 1, 0)]
    [InlineData(0, 1, 262145)]
    public void No_head_is_made_for_a_piece_that_cannot_exist(long offset, int number, int length) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => RemotePieceHead.Of(offset, number, new byte[length]));

    [Fact]
    public void A_body_passes_only_with_exactly_the_signed_bytes()
    {
        var head = RemotePieceHead.Read("0", "1", RemoteCrypto.B64Url(SHA256.HashData(new byte[] { 1, 2, 3 })))!;
        Assert.True(head.Holds([1, 2, 3]));
        Assert.False(head.Holds([1, 2, 4]));
        Assert.False(head.Holds([1, 2]));
        Assert.False(RemotePieceHead.Read("0", "1", RemoteCrypto.B64Url(SHA256.HashData([])))!.Holds([]));
        var tooLong = new byte[RemoteUploadKey.PieceSize + 1];
        Assert.False(RemotePieceHead.Read("0", "1", RemoteCrypto.B64Url(SHA256.HashData(tooLong)))!.Holds(tooLong));
    }

    /// <summary>A session can end while a piece is under way. That is an answer of its own ("session"), never an exception (an
    /// empty 500) and never "wrong MAC".</summary>
    [Fact]
    public void A_key_whose_session_ended_says_so_without_an_exception()
    {
        var key = Key();
        var head = RemotePieceHead.Of(0, 1, [1]);
        var mac = key.PieceMac(head);
        Assert.Equal(RemotePieceCheck.Good, key.Check(mac, head));
        Assert.NotNull(key.SavedProof(Sum, "a.jpg"));
        key.Dispose();
        Assert.Equal(RemotePieceCheck.SessionEnded, key.Check(mac, head));
        Assert.Equal(RemotePieceCheck.SessionEnded, key.Check("x", head));
        Assert.Null(key.SavedProof(Sum, "a.jpg"));
        Assert.Throws<ObjectDisposedException>(() => key.PieceMac(head));
        key.Dispose();
    }

    [Fact]
    public void A_check_that_nobody_filled_in_refuses() => Assert.Equal(RemotePieceCheck.Refused, default);

    [Fact]
    public void A_piece_mac_and_a_proof_never_stand_for_each_other()
    {
        using var key = Key();
        Assert.NotEqual(key.PieceMac(RemotePieceHead.Of(0, 1, [7])), key.SavedProof(Sum, "0"));
        Assert.NotEqual(key.SavedProof(Sum, "a.jpg"), key.SavedProof(Sum, "a (2).jpg"));
        Assert.Throws<ArgumentException>(() => key.SavedProof("no digest", "a.jpg"));
        Assert.Throws<ArgumentException>(() => key.SavedProof(Sum, ""));
    }

    /// <summary>Why a client repairs a name before it sends it: the host's JSON reader refuses half an emoji.</summary>
    [Fact]
    public void Every_name_of_the_vectors_reaches_the_host_and_half_an_emoji_does_not()
    {
        var names = JsonNode.Parse(Repository.Read(UploadVectors.Path))!["names"]!.AsArray();
        Assert.True(names.Count >= 6);
        foreach (var line in names)
        {
            var sent = UploadVectors.Text(line!["sent"]!);
            Assert.InRange(sent.Length, 1, 1024);
            Assert.Equal(sent, (string)JsonNode.Parse(JsonSerializer.Serialize(new { name = sent }))!["name"]!);
        }
        Assert.Throws<InvalidOperationException>(() => (string)JsonNode.Parse("""{"name":"\udcf7.jpg"}""")!["name"]!);
    }
}

/// <summary>Builds Fixtures/upload-vectors.json. Every case stands on one line, so the app's tests read it without a JSON
/// library.</summary>
internal static class UploadVectors
{
    public const string Path = "tests/EmberDeck.Tests/Fixtures/upload-vectors.json";
    private const int MaxName = 1024;
    private static readonly JsonSerializerOptions Plain = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>The bytes of a test file from <paramref name="offset"/>: byte p is (p + p / 251 + seed) mod 256.</summary>
    public static byte[] Content(long offset, int length, int seed)
    {
        var bytes = new byte[length];
        for (var i = 0; i < length; i++) { var p = offset + i; bytes[i] = (byte)((p + p / 251 + seed) % 256); }
        return bytes;
    }

    /// <summary>A name of the vectors: UTF-16 units in hexadecimal, then so many "a", then units again.</summary>
    public static string Text(JsonNode name)
    {
        static string Units(string hex) => new([.. hex.Chunk(4).Select(unit => (char)ushort.Parse(unit, NumberStyles.HexNumber, CultureInfo.InvariantCulture))]);
        return Units((string)name["head"]!) + new string('a', (int)name["a"]!) + Units((string)name["tail"]!);
    }

    /// <summary>What a client makes of a name before it sends it (contract, section 4.1).</summary>
    private static string ClientName(string name)
    {
        var from = Math.Max(0, name.Length - MaxName);
        if (from > 0 && char.IsLowSurrogate(name[from]) && char.IsHighSurrogate(name[from - 1])) from++;
        var text = new StringBuilder();
        for (var i = from; i < name.Length; i++)
        {
            if (char.IsHighSurrogate(name[i]) && i + 1 < name.Length && char.IsLowSurrogate(name[i + 1])) text.Append(name[i]).Append(name[++i]);
            else text.Append(char.IsSurrogate(name[i]) ? '\uFFFD' : name[i]);
        }
        return text.Length == 0 ? "Datei" : text.ToString();
    }

    public static string Build()
    {
        var protocol = ProtocolVector.Load();
        var session = protocol.Bytes("sessionKey");
        string Sign(params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(session, parts));
        string[] ids = [Run(0x40), Run(0x50)];
        const int full = RemoteUploadKey.PieceSize;
        const long max = RemoteUploadKey.MaxFileSize;

        JsonObject Piece(string name, string id, int seed, long offset, int length, int number)
        {
            using var key = RemoteUploadKey.From(Sign, id)!;
            var head = RemotePieceHead.Of(offset, number, Content(offset, length, seed));
            return new() { ["case"] = name, ["upload"] = id, ["seed"] = seed, ["offset"] = offset, ["length"] = length, ["try"] = number, ["sum"] = head.Sum, ["mac"] = key.PieceMac(head) };
        }

        JsonObject Saved(string name, string id, int seed, int size, string saved)
        {
            using var key = RemoteUploadKey.From(Sign, id)!;
            var digest = Digest(Content(0, size, seed));
            return new() { ["case"] = name, ["upload"] = id, ["seed"] = seed, ["size"] = size, ["pieces"] = (size + full - 1) / full, ["sha256"] = digest, ["name"] = saved, ["proof"] = key.SavedProof(digest, saved) };
        }

        // The right request for the second piece of upload 1; each of these differs from it in one point. "at": where the host
        // refuses it, from the headers alone or only after the body.
        var right = Piece("", ids[0], 1, full, full, 2);
        string mac = (string)right["mac"]!, sum = (string)right["sum"]!, at = full.ToString(CultureInfo.InvariantCulture);
        var uploadKey = RemoteCrypto.Hmac(session, "upload", ids[0]);
        string Mac(byte[] key, params string[] parts) => RemoteCrypto.B64Url(RemoteCrypto.Hmac(key, parts));
        JsonObject Wrong(string name, string signed, string step = "head", int seed = 1, long offset = full, int length = full, int upload = 0, int number = 2, string? digest = null) =>
            new() { ["case"] = name, ["at"] = step, ["upload"] = ids[upload], ["seed"] = seed, ["offset"] = offset, ["length"] = length, ["try"] = number, ["sum"] = digest ?? sum, ["mac"] = signed };

        JsonObject Name(string name, string head, int a, string tail)
        {
            static string Hex(string text) => string.Concat(text.Select(unit => ((int)unit).ToString("X4", CultureInfo.InvariantCulture)));
            static JsonObject Parts(string head, int a, string tail) => new() { ["head"] = Hex(head), ["a"] = a, ["tail"] = Hex(tail) };
            var sent = ClientName(head + new string('a', a) + tail);
            var fill = a == 0 ? 0 : sent.Count(c => c == 'a');
            var start = a == 0 ? sent.Length : sent.IndexOf('a', StringComparison.Ordinal);
            return new() { ["case"] = name, ["name"] = Parts(head, a, tail), ["sent"] = Parts(sent[..start], fill, sent[(start + fill)..]) };
        }

        const string file = "Grüße \"am See\" 📷.jpg";
        var arguments = JsonSerializer.Serialize(new { name = file, size = 600000, type = "image/jpeg", once = Run(0x60) }, Plain);
        var lines = new StringBuilder("{\n");
        void One(string key, JsonNode? value) => lines.Append("  ").Append(JsonSerializer.Serialize(key)).Append(": ").Append(value!.ToJsonString(Plain)).Append(",\n");
        void List(string key, bool last, params JsonObject[] cases) =>
            lines.Append("  ").Append(JsonSerializer.Serialize(key)).Append(": [\n").Append(string.Join(",\n", cases.Select(c => "    " + c.ToJsonString(Plain)))).Append(last ? "\n  ]\n" : "\n  ],\n");

        One("about", "File upload from a phone or tablet. HMAC-SHA256 over parts joined with one LF (UTF-8); digests, keys and MACs as base64url without padding. uploadKey = Hmac(sessionKey, 'upload', upload); sum = SHA-256 of the piece; piece mac = Hmac(uploadKey, 'piece', offset, try, sum); proof = Hmac(uploadKey, 'saved', sha256 of the file, name). Byte p of a test file (p counts from the start of the file, not of the piece) is (p + floor(p / 251) + seed) mod 256. A name is head (UTF-16 units in hexadecimal), then so many letters a, then tail. Invented test data; made and checked by RemoteUploadKeyTests.");
        One("pieceSize", full);
        One("maxFileSize", max);
        One("session", new JsonObject { ["deviceKey"] = protocol.Text("deviceKey"), ["nonceS"] = protocol.Text("nonceS"), ["nonceC"] = protocol.Text("nonceC"),
            ["authMac"] = protocol.Text("authMac"), ["readyMac"] = protocol.Text("readyMac"), ["sessionKey"] = protocol.Text("sessionKey") });
        One("command", new JsonObject { ["seq"] = 1, ["method"] = "files.begin", ["a"] = arguments, ["mac"] = Mac(session, "1", "files.begin", arguments) });
        List("uploads", false, [.. ids.Select(id => new JsonObject { ["upload"] = id, ["uploadKey"] = Mac(session, "upload", id) })]);
        List("names", false,
            Name("an ordinary name stays", "Grüße ", 3, " 📷.jpg"),
            Name("exactly 1024 units stay", "📷", 1018, ".jpg"),
            Name("longer: the last 1024 units", "b", 1020, ".jpg"),
            Name("the cut falls into an emoji: all of it goes", "📷", 1019, ".jpg"),
            Name("a second half alone", "\uDCF7", 3, ".jpg"),
            Name("a first half alone, in the middle and at the end", "x\uD83D", 3, "\uD83D"),
            Name("no name", "", 0, ""));
        List("pieces", false,
            Piece("one byte", ids[0], 0, 0, 1, 1),
            Piece("the first full piece", ids[0], 1, 0, full, 1),
            Piece("the second full piece", ids[0], 1, full, full, 2),
            Piece("the second full piece, sent again", ids[0], 1, full, full, 3),
            Piece("a short last piece", ids[0], 1, 2L * full, 600000 - 2 * full, 4),
            Piece("the same bytes and place in another upload", ids[1], 1, full, full, 2),
            Piece("beyond 2 GB (31 bits are too few)", ids[1], 9, 2147483648, 1000, 8193),
            Piece("the last piece of the largest file", ids[1], 200, max - full, full, 2147483647));
        List("files", false,
            Saved("no bytes, no pieces", ids[0], 0, 0, "leer.txt"),
            Saved("one byte", ids[0], 0, 1, "a"),
            Saved("exactly one piece", ids[1], 1, full, "IMG_0001 (2).jpg"),
            Saved("three pieces", ids[0], 1, 600000, "Grüße am See 📷.jpg"));
        List("refused", true,
            Wrong("another place", mac, offset: 0),
            Wrong("another try", mac, number: 3),
            Wrong("another sum", mac, seed: 2, digest: Digest(Content(full, full, 2))),
            Wrong("another upload", mac, upload: 1),
            Wrong("signed with the session key", Mac(session, "piece", at, "2", sum)),
            Wrong("signed with the upload id", Mac(RemoteCrypto.FromB64Url(ids[0]), "piece", at, "2", sum)),
            Wrong("without the word piece", Mac(uploadKey, at, "2", sum)),
            Wrong("without the try", Mac(uploadKey, "piece", at, sum)),
            Wrong("try before place", Mac(uploadKey, "piece", "2", at, sum)),
            Wrong("sum as hexadecimal in the MAC", Mac(uploadKey, "piece", at, "2", Convert.ToHexStringLower(RemoteCrypto.FromB64Url(sum)))),
            Wrong("place as piece number", Mac(uploadKey, "piece", "1", "2", sum)),
            Wrong("with padding", mac + "="),
            Wrong("empty", ""),
            Wrong("right headers, another body", mac, "body", seed: 2),
            Wrong("right headers, one byte less", mac, "body", length: full - 1));
        return lines.Append("}\n").ToString();
    }

    private static string Digest(byte[] content) => RemoteCrypto.B64Url(SHA256.HashData(content));
    private static string Run(int first) => RemoteCrypto.B64Url([.. Enumerable.Range(first, 16).Select(b => (byte)b)]);
}

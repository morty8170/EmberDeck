using System.Security.Cryptography;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The phone's half of POST /api/app/notify, written a second time for the tests from the contract alone (the real
/// one is Java, in the Android app): it seals requests and opens answers. The nonce is an argument here because the vectors
/// need fixed ones; the app never lets a caller choose it.</summary>
internal static class NotifyPhone
{
    public static byte[] NotifyKey(byte[] deviceKey) => RemoteCrypto.Hmac(deviceKey, "emberdeck-notify-v1");

    /// <summary>What the PC calls a notification: the first 16 bytes of a keyed hash of Android's own key for it.</summary>
    public static string NoticeId(byte[] deviceKey, string androidKey) =>
        RemoteCrypto.B64Url(RemoteCrypto.Hmac(RemoteCrypto.Hmac(NotifyKey(deviceKey), "id"), androidKey)[..16]);

    public static string RequestAad(string device, string epoch, long seq) => $"emberdeck-notify-request-v1\n{device}\n{epoch}\n{seq}";
    public static string AnswerAad(string device, string epoch, long seq, string nonce) => $"emberdeck-notify-answer-v1\n{device}\n{epoch}\n{seq}\n{nonce}";

    public static JsonObject Request(byte[] deviceKey, string device, string epoch, long seq, byte[] nonce, string plain)
    {
        var text = Encoding.UTF8.GetBytes(plain);
        var sealedData = new byte[text.Length + 16];
        using (var aes = new AesGcm(RemoteCrypto.Hmac(NotifyKey(deviceKey), "request", epoch), 16))
            aes.Encrypt(nonce, text, sealedData.AsSpan(0, text.Length), sealedData.AsSpan(text.Length), Encoding.UTF8.GetBytes(RequestAad(device, epoch, seq)));
        return new JsonObject
        {
            ["v"] = 1,
            ["device"] = device,
            ["epoch"] = epoch,
            ["seq"] = seq,
            ["nonce"] = RemoteCrypto.B64Url(nonce),
            ["data"] = RemoteCrypto.B64Url(sealedData),
        };
    }

    /// <summary>The answer's text when it is this PC's answer to exactly this request, else null.</summary>
    public static string? Open(byte[] deviceKey, JsonObject request, JsonObject answer)
    {
        string device = request["device"]!.GetValue<string>(), epoch = request["epoch"]!.GetValue<string>(), nonce = request["nonce"]!.GetValue<string>();
        var data = RemoteCrypto.FromB64Url(answer["data"]!.GetValue<string>());
        if (data.Length < 16) return null;
        var plain = new byte[data.Length - 16];
        using var aes = new AesGcm(RemoteCrypto.Hmac(NotifyKey(deviceKey), "answer", epoch), 16);
        try
        {
            aes.Decrypt(RemoteCrypto.FromB64Url(answer["nonce"]!.GetValue<string>()), data.AsSpan(0, plain.Length), data.AsSpan(plain.Length), plain,
                Encoding.UTF8.GetBytes(AnswerAad(device, epoch, request["seq"]!.GetValue<long>(), nonce)));
        }
        catch (CryptographicException) { return null; }
        return Encoding.UTF8.GetString(plain);
    }
}

/// <summary>
/// The shared test vectors of POST /api/app/notify (tests/EmberDeck.Tests/Fixtures/notify-vectors.json): the host's tests and
/// the Android app's tests read the same file. Everything in it follows from byte runs (0, 1, 2 …), nothing is a real key,
/// person or message. <see cref="Build"/> makes the file; RemoteNotifyCryptoTests fails when it no longer matches. Written
/// again with EMBERDECK_WRITE_VECTORS=1 – only when the contract changes, never to make a test pass.
/// </summary>
internal static class NotifyVectors
{
    public const string FilePath = "tests/EmberDeck.Tests/Fixtures/notify-vectors.json";
    public const string Device = "dev-NotifyVector0001", OtherDevice = "dev-NotifyVector0002";

    public static readonly byte[] DeviceKey = Run(0, 32);
    public static readonly string Epoch = RemoteCrypto.B64Url(Run(64, 16)), MadeUpEpoch = RemoteCrypto.B64Url(Run(96, 16));

    private static readonly JsonSerializerOptions Layout = new() { WriteIndented = true, NewLine = "\n", Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static byte[] Run(int first, int count) => [.. Enumerable.Range(first, count).Select(i => (byte)i)];
    public static JsonObject Load() => JsonNode.Parse(Repository.Read(FilePath))!.AsObject();
    public static string Text() => Build().ToJsonString(Layout) + "\n";

    public static JsonObject Build()
    {
        const string chatKey = "0|com.example.chat|7|family|10123", mailKey = "0|com.example.mail|42|null|10124";
        string chat = NotifyPhone.NoticeId(DeviceKey, chatKey), mail = NotifyPhone.NoticeId(DeviceKey, mailKey);
        var full = $$"""{"all":true,"list":[{"id":"{{chat}}","app":"Chat","kind":"message","title":"Familie","text":"Essen um sieben? Grüße 👋","age":4},{"id":"{{mail}}","app":"Mail","kind":"mail","age":900,"quiet":true}]}""";
        var change = $$"""{"list":[{"id":"{{chat}}","app":"Chat","kind":"message","title":"Familie","text":"Sagte \"halb acht\" \\o/","age":0}],"gone":["{{mail}}"]}""";
        var requests = new JsonArray
        {
            Request("hello", "the first message of a listener process: an epoch the phone made up, nothing in it", MadeUpEpoch, 1, 160, "{}"),
            Request("full", "the whole list, sent first under a new epoch", Epoch, 1, 176, full),
            Request("change", "one changed notice, one that is gone", Epoch, 2, 192, change),
            Request("farewell", "sharing was switched off on the phone: an empty whole list", Epoch, 9007199254740991, 208, """{"all":true,"list":[]}"""),
        };
        var byName = requests.ToDictionary(r => r!["name"]!.GetValue<string>(), r => r!["body"]!.AsObject());
        var answers = new JsonArray
        {
            Answer("again", "hello", byName, 16, new(NotifyCodes.Again, Epoch, 1)),
            Answer("ok", "full", byName, 32, new(NotifyCodes.Ok, Epoch, 2)),
            Answer("slow", "change", byName, 48, new(NotifyCodes.Slow, Epoch, 3) { WaitSeconds = 10 }),
            Answer("off", "change", byName, 80, new(NotifyCodes.Off, Epoch, 3)),
            Answer("bad", "change", byName, 112, new(NotifyCodes.Bad, Epoch, 3)),
        };
        return new JsonObject
        {
            ["description"] = "POST /api/app/notify, version 1. Shared by the host's tests (RemoteNotifyCryptoTests) and the Android app's. Everything follows from byte runs; no real key, person or message. HMAC is HMAC-SHA256 over the UTF-8 parts joined with one LF; base64url without padding; data = AES-256-GCM cipher text followed by the 16-byte tag.",
            ["limits"] = new JsonObject
            {
                ["bodyBytes"] = RemoteServer.MaxMessage,
                ["plainBytes"] = RemoteNotifyCrypto.MaxPlain,
                ["notices"] = RemoteNotifyCrypto.MaxNotices,
                ["gone"] = RemoteNotifyCrypto.MaxGone,
                ["app"] = RemoteNotifyCrypto.AppLimit,
                ["title"] = RemoteNotifyCrypto.TitleLimit,
                ["text"] = RemoteNotifyCrypto.TextLimit,
                ["ageSeconds"] = RemoteNotifyCrypto.MaxAgeSeconds,
            },
            ["device"] = Device,
            ["steps"] = new JsonObject
            {
                ["K"] = RemoteCrypto.B64Url(DeviceKey),
                ["Kn"] = RemoteCrypto.B64Url(NotifyPhone.NotifyKey(DeviceKey)),
                ["epoch"] = Epoch,
                ["Kq"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(NotifyPhone.NotifyKey(DeviceKey), "request", Epoch)),
                ["Ka"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(NotifyPhone.NotifyKey(DeviceKey), "answer", Epoch)),
                ["Ki"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(NotifyPhone.NotifyKey(DeviceKey), "id")),
            },
            ["ids"] = new JsonArray(
                new JsonObject { ["android"] = chatKey, ["id"] = chat },
                new JsonObject { ["android"] = mailKey, ["id"] = mail }),
            ["requests"] = requests,
            ["answers"] = answers,
            ["messages"] = Messages(chat, mail),
            ["refusedRequests"] = RefusedRequests(byName["change"]),
            ["refusedAnswers"] = RefusedAnswers(byName, answers),
        };
    }

    private static JsonObject Request(string name, string what, string epoch, long seq, int nonce, string plain) => new()
    {
        ["name"] = name,
        ["what"] = what,
        ["aad"] = NotifyPhone.RequestAad(Device, epoch, seq),
        ["plain"] = plain,
        ["body"] = NotifyPhone.Request(DeviceKey, Device, epoch, seq, Run(nonce, 12), plain),
    };

    private static JsonObject Answer(string name, string to, Dictionary<string, JsonObject> requests, int nonce, NotifyAnswer answer)
    {
        var request = RemoteNotifyCrypto.Read(requests[to])!;
        return new JsonObject
        {
            ["name"] = name,
            ["to"] = to,
            ["aad"] = NotifyPhone.AnswerAad(request.Device, request.Epoch, request.Seq, request.Nonce),
            ["plain"] = answer.ToText(),
            ["body"] = RemoteNotifyCrypto.SealAnswer(DeviceKey, request, answer, Run(nonce, 12)),
        };
    }

    /// <summary>Texts inside a request that opened, each with the PC's word for it: "ok", or "bad" for the whole message.</summary>
    private static JsonArray Messages(string id, string other)
    {
        string Notice(string rest) => $$"""{"list":[{"id":"{{id}}",{{rest}}}]}""";
        const string needed = "\"app\":\"Chat\",\"kind\":\"message\",\"age\":4";
        (string What, string Code, string Plain)[] all =
        [
            ("nothing in it: the question whether the PC wants notices", NotifyCodes.Ok, "{}"),
            ("all false is the same as no all", NotifyCodes.Ok, $$"""{"all":false,"gone":["{{other}}"]}"""),
            ("null is the same as not there", NotifyCodes.Ok, $$"""{"all":null,"list":[{"id":"{{id}}",{{needed}},"title":null,"text":null,"quiet":null}],"gone":null}"""),
            ("an empty title and text", NotifyCodes.Ok, Notice(needed + ",\"title\":\"\",\"text\":\"\"")),
            ("fields this version does not know", NotifyCodes.Ok, $$"""{"list":[{"id":"{{id}}",{{needed}},"new":{"a":1} }],"new":[1]}"""),
            ("a kind this version does not know", NotifyCodes.Ok, Notice("\"app\":\"Chat\",\"kind\":\"newer\",\"age\":4")),
            ("an age below 0 counts as 0", NotifyCodes.Ok, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":-5")),
            ("an age above a day counts as a day", NotifyCodes.Ok, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":86401")),
            ("a text that is too long is cut, not refused", NotifyCodes.Ok, Notice(needed + $",\"text\":\"{new string('a', RemoteNotifyCrypto.TextLimit + 1)}\"")),
            ("the same id twice: the later one counts", NotifyCodes.Ok, $$"""{"list":[{"id":"{{id}}",{{needed}}},{"id":"{{id}}",{{needed}}}]}"""),
            ("no object", NotifyCodes.Bad, "[]"),
            ("no JSON", NotifyCodes.Bad, "{"),
            ("a field twice", NotifyCodes.Bad, """{"list":[],"list":[]}"""),
            ("a whole list without a list", NotifyCodes.Bad, """{"all":true}"""),
            ("a whole list with removed ones", NotifyCodes.Bad, """{"all":true,"list":[],"gone":[]}"""),
            ("all is neither true nor false", NotifyCodes.Bad, """{"all":1,"list":[]}"""),
            ("list is no list", NotifyCodes.Bad, """{"list":{}}"""),
            ("null in the list", NotifyCodes.Bad, """{"list":[null]}"""),
            ("a removed one is no id", NotifyCodes.Bad, """{"gone":["abc"]}"""),
            ("no id", NotifyCodes.Bad, $$"""{"list":[{ {{needed}} }]}"""),
            ("an id of 15 bytes", NotifyCodes.Bad, $$"""{"list":[{"id":"{{RemoteCrypto.B64Url(Run(0, 15))}}",{{needed}} }]}"""),
            ("no app", NotifyCodes.Bad, Notice("\"kind\":\"message\",\"age\":4")),
            ("an empty app", NotifyCodes.Bad, Notice("\"app\":\"\",\"kind\":\"message\",\"age\":4")),
            ("no kind", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"age\":4")),
            ("no age", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"kind\":\"message\"")),
            ("age as text", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":\"4\"")),
            ("age not written as a whole number", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":4.0")),
            ("title is a number", NotifyCodes.Bad, Notice(needed + ",\"title\":7")),
            ("quiet as text", NotifyCodes.Bad, Notice(needed + ",\"quiet\":\"true\"")),
            ("half a character in a text", NotifyCodes.Bad, Notice(needed + ",\"text\":\"\\ud800\"")),
            ("half a character in a field's name", NotifyCodes.Bad, "{\"\\ud800\":1}"),
            ("an age beyond 64 bits", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":99999999999999999999")),
            ("an age beyond 64 bits below 0", NotifyCodes.Bad, Notice("\"app\":\"Chat\",\"kind\":\"message\",\"age\":-99999999999999999999")),
            ("a field twice inside a field this version does not know", NotifyCodes.Ok, """{"new":{"a":1,"a":2}}"""),
            ("half a character inside a field this version does not know", NotifyCodes.Ok, """{"new":{"\ud800":"\ud800"}}"""),
        ];
        return new JsonArray([.. all.Select(x => (JsonNode)new JsonObject { ["what"] = x.What, ["code"] = x.Code, ["plain"] = x.Plain })]);
    }

    /// <summary>The "change" request with one thing wrong each: the PC takes none of them.</summary>
    private static JsonArray RefusedRequests(JsonObject good)
    {
        JsonObject With(string field, JsonNode? value)
        {
            var body = good.DeepClone().AsObject();
            body[field] = value;
            return body;
        }
        var data = good["data"]!.GetValue<string>();
        var more = good.DeepClone().AsObject();
        more["extra"] = 1;
        var fewer = good.DeepClone().AsObject();
        fewer.Remove("epoch");
        (string What, JsonObject Body)[] all =
        [
            ("one bit of the cipher text changed", With("data", Flip(data, 0))),
            ("one bit of the tag changed", With("data", Flip(data, ^1))),
            ("cut after the first 20 bytes", With("data", RemoteCrypto.B64Url(RemoteCrypto.FromB64Url(data)[..20]))),
            ("only 15 bytes", With("data", RemoteCrypto.B64Url(Run(0, 15)))),
            ("sent as another device", With("device", OtherDevice)),
            ("moved to another epoch", With("epoch", MadeUpEpoch)),
            ("another number", With("seq", 3)),
            ("another nonce", With("nonce", RemoteCrypto.B64Url(Run(193, 12)))),
            ("nonce of 16 bytes", With("nonce", RemoteCrypto.B64Url(Run(192, 16)))),
            ("number 0", With("seq", 0)),
            ("number as text", With("seq", "2")),
            ("number above 2^53 - 1", With("seq", 9007199254740992)),
            ("base64 with padding", With("data", data + "=")),
            ("another version", With("v", 2)),
            ("version as text", With("v", "1")),
            ("a field too many", more),
            ("a field missing", fewer),
        ];
        return new JsonArray([.. all.Select(x => (JsonNode)new JsonObject { ["what"] = x.What, ["body"] = x.Body })]);
    }

    /// <summary>Answers the phone must not believe, each with the request it was waiting on.</summary>
    private static JsonArray RefusedAnswers(Dictionary<string, JsonObject> requests, JsonArray answers)
    {
        JsonObject Body(string name) => answers.Single(a => a!["name"]!.GetValue<string>() == name)!["body"]!.DeepClone().AsObject();
        var flipped = Body("ok");
        flipped["data"] = Flip(flipped["data"]!.GetValue<string>(), 0);
        // The request's own cipher text sent back as if it were the answer.
        var mirrored = new JsonObject { ["v"] = 1, ["nonce"] = requests["full"]["nonce"]!.DeepClone(), ["data"] = requests["full"]["data"]!.DeepClone() };
        (string What, string To, JsonObject Body)[] all =
        [
            ("one bit changed", "full", flipped),
            ("the answer to another request", "change", Body("ok")),
            ("the request sent back", "full", mirrored),
        ];
        return new JsonArray([.. all.Select(x => (JsonNode)new JsonObject { ["what"] = x.What, ["to"] = x.To, ["body"] = x.Body })]);
    }

    private static string Flip(string data, Index at)
    {
        var bytes = RemoteCrypto.FromB64Url(data);
        bytes[at] ^= 1;
        return RemoteCrypto.B64Url(bytes);
    }
}

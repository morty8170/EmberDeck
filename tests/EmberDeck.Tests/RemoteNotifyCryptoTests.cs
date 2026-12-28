using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The encryption of the Android app's notifications (POST /api/app/notify): what the PC takes, what it refuses, and
/// that only the phone that asked can read the answer. The vectors are shared with the app's own tests.</summary>
public sealed class RemoteNotifyCryptoTests
{
    private static readonly byte[] Key = NotifyVectors.DeviceKey;

    private static JsonObject Request(string plain = "{}", long seq = 1) =>
        NotifyPhone.Request(Key, NotifyVectors.Device, NotifyVectors.Epoch, seq, RemoteCrypto.Random(12), plain);

    private static NotifyRequest Read(JsonObject body) => RemoteNotifyCrypto.Read(body) ?? throw new InvalidOperationException("The request was refused.");

    /// <summary>What the PC makes of a body: its text, or null when it is refused, in its shape or its seal.</summary>
    private static string? Taken(JsonObject body, byte[]? key = null) =>
        RemoteNotifyCrypto.Read(body) is { } request && RemoteNotifyCrypto.Open(key ?? Key, request) is { } plain ? Encoding.UTF8.GetString(plain) : null;

    [Fact]
    public void The_vector_file_is_what_the_contract_makes()
    {
        var text = NotifyVectors.Text();
        if (Environment.GetEnvironmentVariable("EMBERDECK_WRITE_VECTORS") == "1")
        {
            var path = Path.Combine(Repository.Root, NotifyVectors.FilePath);
            Directory.CreateDirectory(Path.GetDirectoryName(path)!);
            File.WriteAllText(path, text);
        }
        Assert.Equal(text, Repository.Read(NotifyVectors.FilePath).ReplaceLineEndings("\n"));
    }

    [Fact]
    public void Every_request_of_the_vectors_opens_to_its_text()
    {
        var requests = NotifyVectors.Load()["requests"]!.AsArray();
        Assert.Equal(["hello", "full", "change", "farewell"], requests.Select(r => r!["name"]!.GetValue<string>()));
        foreach (var vector in requests) Assert.Equal(vector!["plain"]!.GetValue<string>(), Taken(vector["body"]!.AsObject()));
    }

    [Fact]
    public void Every_wrong_request_of_the_vectors_is_refused()
    {
        var refused = NotifyVectors.Load()["refusedRequests"]!.AsArray();
        Assert.NotEmpty(refused);
        foreach (var vector in refused) Assert.True(Taken(vector!["body"]!.AsObject()) == null, vector["what"]!.GetValue<string>());
    }

    [Fact]
    public void A_field_given_twice_is_refused_and_throws_nothing()
    {
        var text = Request().ToJsonString();
        Assert.NotNull(Taken(JsonNode.Parse(text)!.AsObject()));
        Assert.Null(RemoteNotifyCrypto.Read(JsonNode.Parse(text.Replace("{\"v\":1,", "{\"v\":1,\"v\":1,", StringComparison.Ordinal))!.AsObject()));
        Assert.Null(RemoteNotifyCrypto.Read([]));
    }

    /// <summary>JSON may spell half a character (<c>\ud800</c>): the parser takes it and throws only when the text is read.</summary>
    [Theory]
    [InlineData("device")]
    [InlineData("epoch")]
    [InlineData("nonce")]
    [InlineData("data")]
    public void Half_a_character_is_refused_and_throws_nothing(string field)
    {
        var good = Request();
        var text = good.ToJsonString();
        string value = $"\"{field}\":\"{good[field]!.GetValue<string>()}\"", name = $"\"{field}\":";
        Assert.Contains(value, text, StringComparison.Ordinal);
        Assert.Null(RemoteNotifyCrypto.Read(JsonNode.Parse(text.Replace(value, name + "\"\\ud800\"", StringComparison.Ordinal))!.AsObject()));
        Assert.Null(RemoteNotifyCrypto.Read(JsonNode.Parse(text.Replace(name, "\"\\ud800\":", StringComparison.Ordinal))!.AsObject()));
    }

    [Fact]
    public void Another_devices_key_opens_nothing() => Assert.Null(Taken(Request("""{"list":[]}"""), NotifyVectors.Run(1, 32)));

    [Fact]
    public void The_phone_reads_every_answer_of_the_vectors_and_believes_no_wrong_one()
    {
        var vectors = NotifyVectors.Load();
        JsonObject To(JsonNode vector) => vectors["requests"]!.AsArray().Single(r => r!["name"]!.GetValue<string>() == vector["to"]!.GetValue<string>())!["body"]!.AsObject();
        var answers = vectors["answers"]!.AsArray();
        Assert.Equal(NotifyCodes.All.Order(), answers.Select(a => a!["name"]!.GetValue<string>()).Order());
        foreach (var vector in answers) Assert.Equal(vector!["plain"]!.GetValue<string>(), NotifyPhone.Open(Key, To(vector), vector["body"]!.AsObject()));
        var refused = vectors["refusedAnswers"]!.AsArray();
        Assert.NotEmpty(refused);
        foreach (var vector in refused) Assert.True(NotifyPhone.Open(Key, To(vector!), vector!["body"]!.AsObject()) == null, vector["what"]!.GetValue<string>());
    }

    [Fact]
    public void An_answer_says_code_epoch_and_the_next_number_and_the_wait_only_when_there_is_one()
    {
        Assert.Equal($$"""{"code":"ok","epoch":"{{NotifyVectors.Epoch}}","next":8}""", new NotifyAnswer(NotifyCodes.Ok, NotifyVectors.Epoch, 8).ToText());
        Assert.Equal($$"""{"code":"slow","epoch":"{{NotifyVectors.Epoch}}","next":8,"wait":10}""", new NotifyAnswer(NotifyCodes.Slow, NotifyVectors.Epoch, 8) { WaitSeconds = 10 }.ToText());
    }

    [Fact]
    public void The_same_answer_is_sealed_differently_each_time()
    {
        var request = Request();
        var answer = new NotifyAnswer(NotifyCodes.Ok, NotifyVectors.Epoch, 2);
        var first = RemoteNotifyCrypto.SealAnswer(Key, Read(request), answer);
        var second = RemoteNotifyCrypto.SealAnswer(Key, Read(request), answer);
        Assert.NotEqual(first["nonce"]!.GetValue<string>(), second["nonce"]!.GetValue<string>());
        Assert.NotEqual(first["data"]!.GetValue<string>(), second["data"]!.GetValue<string>());
        Assert.Equal(answer.ToText(), NotifyPhone.Open(Key, request, first));
        Assert.Equal(answer.ToText(), NotifyPhone.Open(Key, request, second));
    }

    [Fact]
    public void The_fullest_message_the_limits_allow_fits_into_one_request()
    {
        // Three UTF-8 bytes per UTF-16 unit is the most there is; every field at its limit.
        static string Long(int length) => new('漢', length);
        var list = new JsonArray([.. Enumerable.Range(0, RemoteNotifyCrypto.MaxNotices).Select(i => (JsonNode)new JsonObject
        {
            ["id"] = RemoteCrypto.B64Url(NotifyVectors.Run(i, 16)), ["app"] = Long(RemoteNotifyCrypto.AppLimit), ["kind"] = "calendar",
            ["title"] = Long(RemoteNotifyCrypto.TitleLimit), ["text"] = Long(RemoteNotifyCrypto.TextLimit), ["age"] = RemoteNotifyCrypto.MaxAgeSeconds, ["quiet"] = false,
        })]);
        var gone = new JsonArray([.. Enumerable.Range(0, RemoteNotifyCrypto.MaxGone).Select(i => (JsonNode)RemoteCrypto.B64Url(NotifyVectors.Run(100 + i, 16)))]);
        var plain = new JsonObject { ["list"] = list, ["gone"] = gone }.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        Assert.InRange(Encoding.UTF8.GetByteCount(plain), 40_000, RemoteNotifyCrypto.MaxPlain);
        Assert.Equal(plain, Taken(Request(plain)));

        // And the largest plain text itself, from the device with the longest id and the highest number.
        var largest = NotifyPhone.Request(Key, new string('d', 64), NotifyVectors.Epoch, RemoteAuth.MaxSeq, RemoteCrypto.Random(12), new string(' ', RemoteNotifyCrypto.MaxPlain));
        Assert.InRange(Encoding.UTF8.GetByteCount(largest.ToJsonString()), 60_000, RemoteServer.MaxMessage);
        Assert.NotNull(Taken(largest));
        Assert.Null(Taken(Request(new string(' ', RemoteNotifyCrypto.MaxPlain + 1))));
    }
}

using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace EmberDeck.Services.Remote;

/// <summary>What the PC answers to the Android app's notifications; the only words a phone acts on, always inside a sealed
/// answer.</summary>
public static class NotifyCodes
{
    /// <summary>Taken.</summary>
    public const string Ok = "ok";
    /// <summary>Not taken: another epoch or a number already used; send again with the ones in this answer.</summary>
    public const string Again = "again";
    /// <summary>Not taken: too many from this phone; wait <see cref="NotifyAnswer.WaitSeconds"/>.</summary>
    public const string Slow = "slow";
    /// <summary>The right is off for this phone: it sends no content.</summary>
    public const string Off = "off";
    /// <summary>Not taken: the message breaks the contract.</summary>
    public const string Bad = "bad";

    public static readonly IReadOnlyList<string> All = [Ok, Again, Slow, Off, Bad];
}

/// <summary>One answer: a word of <see cref="NotifyCodes"/>, this run's epoch for the device and the number its next request
/// must have at least.</summary>
public sealed record NotifyAnswer(string Code, string Epoch, long Next)
{
    /// <summary>Only with <see cref="NotifyCodes.Slow"/>.</summary>
    public int? WaitSeconds { get; init; }

    internal string ToText()
    {
        var text = new JsonObject { ["code"] = Code, ["epoch"] = Epoch, ["next"] = Next };
        if (WaitSeconds is { } wait) text["wait"] = wait;
        return text.ToJsonString();
    }
}

/// <summary>A request whose shape is right (<see cref="RemoteNotifyCrypto.Read"/>). Nothing in it is proven until
/// <see cref="RemoteNotifyCrypto.Open"/> has opened it.</summary>
public sealed class NotifyRequest
{
    internal NotifyRequest(string device, string epoch, long seq, string nonce, byte[] nonceBytes, byte[] data) =>
        (Device, Epoch, Seq, Nonce, NonceBytes, Data) = (device, epoch, seq, nonce, nonceBytes, data);

    public string Device { get; }
    public string Epoch { get; }
    public long Seq { get; }
    internal string Nonce { get; }
    internal byte[] NonceBytes { get; }
    internal byte[] Data { get; }
}

/// <summary>
/// The encryption of the notifications the EmberDeck app on an Android phone sends (<c>POST /api/app/notify</c>, version 1;
/// THREAT_MODEL T46). The way over Wi-Fi is plain HTTP, so the texts are sealed with AES-256-GCM under keys that follow from
/// the device's key, and so is the answer, bound to the one request it belongs to:
/// <code>
/// Kn = Hmac(K, "emberdeck-notify-v1")
/// request: key Hmac(Kn, "request", epoch), data over "emberdeck-notify-request-v1", device, epoch, seq
/// answer:  key Hmac(Kn, "answer", epoch),  data over "emberdeck-notify-answer-v1", device, epoch, seq, the request's nonce
/// </code>
/// The parts of the associated data are joined with one LF. Every method takes the device's own key and derives the rest, so
/// no wrong key can be handed in; the nonce of an answer is made here. Shared vectors with the app:
/// tests/EmberDeck.Tests/Fixtures/notify-vectors.json. Whether a request is new (epoch and number) is not decided here.
/// Nothing from here is ever logged.
/// </summary>
public static class RemoteNotifyCrypto
{
    public const int Version = 1;
    /// <summary>Bytes of an epoch, of a nonce and of the tag at the end of the cipher text.</summary>
    public const int EpochBytes = 16, NonceBytes = 12, TagBytes = 16;
    /// <summary>The largest message in UTF-8 bytes; sealed and written as base64url it still fits into
    /// <see cref="RemoteServer.MaxMessage"/>.</summary>
    public const int MaxPlain = 48_000;
    /// <summary>Notices and removed ones in one message at most.</summary>
    public const int MaxNotices = 32, MaxGone = 64;
    /// <summary>Longest texts of a notice, in UTF-16 units.</summary>
    public const int AppLimit = 40, TitleLimit = 80, TextLimit = 300;
    /// <summary>An older notification is not sent.</summary>
    public const int MaxAgeSeconds = 86_400;

    /// <summary>The body of a request: exactly <c>v, device, epoch, seq, nonce, data</c> in their only spelling, else null.
    /// Never throws for what a stranger sends.</summary>
    public static NotifyRequest? Read(JsonObject body)
    {
        ArgumentNullException.ThrowIfNull(body);
        try
        {
            if (body.Count != 6 || body["v"] is not JsonValue version || !version.TryGetValue<int>(out var v) || v != Version
                || Text(body["device"]) is not { } device || !RemoteDeviceStore.ValidId(device)
                || Text(body["epoch"]) is not { } epoch || !RemoteCrypto.TryFromB64Url(epoch, EpochBytes, out _)
                || !RemoteAuth.TryReadSeq(body["seq"], out var seq)
                || Text(body["nonce"]) is not { } nonce || !RemoteCrypto.TryFromB64Url(nonce, NonceBytes, out var nonceBytes)
                || !RemoteCrypto.TryFromB64Url(Text(body["data"]), out var data) || data.Length is < TagBytes or > MaxPlain + TagBytes) return null;
            return new NotifyRequest(device, epoch, seq, nonce, nonceBytes, data);
        }
        // A field given twice (ArgumentException) or half a character (InvalidOperationException) shows only when it is read.
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return null; }
    }

    /// <summary>The message of a request (read it with <see cref="NotifyMessage.Read"/>), or null when it was not sealed with
    /// this device's key or anything of it was changed.</summary>
    public static byte[]? Open(byte[] deviceKey, NotifyRequest request)
    {
        ArgumentNullException.ThrowIfNull(deviceKey);
        ArgumentNullException.ThrowIfNull(request);
        var key = Derive(deviceKey, "request", request.Epoch);
        try
        {
            var plain = new byte[request.Data.Length - TagBytes];
            using var aes = new AesGcm(key, TagBytes);
            aes.Decrypt(request.NonceBytes, request.Data.AsSpan(0, plain.Length), request.Data.AsSpan(plain.Length), plain,
                Bound("emberdeck-notify-request-v1", request.Device, request.Epoch, Number(request.Seq)));
            return plain;
        }
        catch (AuthenticationTagMismatchException) { return null; }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    /// <summary>The answer to an opened request: only the phone that sent exactly this request can read and believe it.</summary>
    public static JsonObject SealAnswer(byte[] deviceKey, NotifyRequest request, NotifyAnswer answer) =>
        SealAnswer(deviceKey, request, answer, RemoteCrypto.Random(NonceBytes));

    /// <summary>With a given nonce: for the shared vectors only, a nonce must never be used twice.</summary>
    internal static JsonObject SealAnswer(byte[] deviceKey, NotifyRequest request, NotifyAnswer answer, byte[] nonce)
    {
        ArgumentNullException.ThrowIfNull(deviceKey);
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(answer);
        var key = Derive(deviceKey, "answer", request.Epoch);
        try
        {
            var plain = Encoding.UTF8.GetBytes(answer.ToText());
            var data = new byte[plain.Length + TagBytes];
            using var aes = new AesGcm(key, TagBytes);
            aes.Encrypt(nonce, plain, data.AsSpan(0, plain.Length), data.AsSpan(plain.Length),
                Bound("emberdeck-notify-answer-v1", request.Device, request.Epoch, Number(request.Seq), request.Nonce));
            return new JsonObject { ["v"] = Version, ["nonce"] = RemoteCrypto.B64Url(nonce), ["data"] = RemoteCrypto.B64Url(data) };
        }
        finally { CryptographicOperations.ZeroMemory(key); }
    }

    private static byte[] Derive(byte[] deviceKey, string use, string epoch)
    {
        var notify = RemoteCrypto.Hmac(deviceKey, "emberdeck-notify-v1");
        try { return RemoteCrypto.Hmac(notify, use, epoch); }
        finally { CryptographicOperations.ZeroMemory(notify); }
    }

    private static byte[] Bound(params string[] parts) => Encoding.UTF8.GetBytes(string.Join('\n', parts));

    private static string Number(long seq) => seq.ToString(CultureInfo.InvariantCulture);

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;
}

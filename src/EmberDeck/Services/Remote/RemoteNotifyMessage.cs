using System.Text;
using System.Text.Json;

namespace EmberDeck.Services.Remote;

/// <summary>One notification of a phone as its message gives it. App, title and text are as sent: whoever shows them cleans
/// and cuts them first. Says nothing of itself when written as text, so none of it slips into a log.</summary>
public sealed record NotifyNotice(string Id, string App, string Kind, string? Title, string? Text, int AgeSeconds, bool Quiet)
{
    public override string ToString() => nameof(NotifyNotice);
}

/// <summary>
/// The message inside an opened request of <c>POST /api/app/notify</c> (<see cref="RemoteNotifyCrypto.Open"/>):
/// <c>{ all, list: [{ id, app, kind, title, text, age, quiet }], gone: [id] }</c>, every field optional except id, app, kind
/// and age of a notice. With <see cref="All"/> the list is everything the phone has. Taken or refused as a whole; null
/// counts as not there, unknown fields are ignored. Shared cases with the app: part "messages" of
/// tests/EmberDeck.Tests/Fixtures/notify-vectors.json.
/// </summary>
public sealed record NotifyMessage(bool All, IReadOnlyList<NotifyNotice> List, IReadOnlyList<string> Gone)
{
    /// <summary>The kinds a line symbol exists for; any other word is <see cref="OtherKind"/>.</summary>
    public static readonly IReadOnlyList<string> Kinds = ["message", "mail", "missed", "calendar", "reminder", "social", OtherKind];
    public const string OtherKind = "other";

    private static readonly UTF8Encoding StrictUtf8 = new(false, throwOnInvalidBytes: true);
    private static readonly JsonDocumentOptions Depth = new() { MaxDepth = 16 };

    public override string ToString() => nameof(NotifyMessage);

    /// <summary>The message, or null when it breaks the contract (the phone hears <see cref="NotifyCodes.Bad"/>). Never
    /// throws for what a phone sends.</summary>
    public static NotifyMessage? Read(byte[] plain)
    {
        ArgumentNullException.ThrowIfNull(plain);
        try
        {
            if (JsonNode.Parse(StrictUtf8.GetString(plain), documentOptions: Depth) is not JsonObject body
                || !Flag(body["all"], out var all) || !Entries(body["list"], RemoteNotifyCrypto.MaxNotices, out var list)
                || !Entries(body["gone"], RemoteNotifyCrypto.MaxGone, out var gone) || (all && (list == null || gone != null))) return null;
            var notices = new List<NotifyNotice>();
            foreach (var entry in list ?? [])
            {
                if (Notice(entry) is not { } notice) return null;
                notices.Add(notice);
            }
            var ids = new List<string>();
            foreach (var entry in gone ?? [])
            {
                if (!Words(entry, out var id) || !ValidId(id)) return null;
                ids.Add(id!);
            }
            return new NotifyMessage(all, notices, ids);
        }
        // A field given twice (ArgumentException) or half a character (InvalidOperationException) shows only when it is read.
        catch (Exception ex) when (ex is JsonException or DecoderFallbackException or ArgumentException or InvalidOperationException) { return null; }
    }

    private static NotifyNotice? Notice(JsonNode? node)
    {
        if (node is not JsonObject notice || !Words(notice["id"], out var id) || !ValidId(id) || !Words(notice["app"], out var app) || app == null
            || !Words(notice["kind"], out var kind) || kind == null || !Words(notice["title"], out var title) || !Words(notice["text"], out var text)
            || notice["age"] is not JsonValue age || age.GetValueKind() != JsonValueKind.Number || !age.TryGetValue<long>(out var seconds)
            || !Flag(notice["quiet"], out var quiet)) return null;
        return new NotifyNotice(id!, app, Kinds.Contains(kind) ? kind : OtherKind, title, text, (int)Math.Clamp(seconds, 0, RemoteNotifyCrypto.MaxAgeSeconds), quiet);
    }

    private static bool ValidId(string? id) => RemoteCrypto.TryFromB64Url(id, 16, out _);

    /// <summary>False only for another type; missing, null and an empty text give null.</summary>
    private static bool Words(JsonNode? node, out string? text)
    {
        text = null;
        if (node == null) return true;
        if (node is not JsonValue value || !value.TryGetValue(out text)) return false;
        if (text is { Length: 0 }) text = null;
        return true;
    }

    /// <summary>False only for another type; missing and null are no.</summary>
    private static bool Flag(JsonNode? node, out bool on)
    {
        on = false;
        return node == null || (node is JsonValue value && value.TryGetValue(out on));
    }

    /// <summary>False for another type or too many; missing and null give null.</summary>
    private static bool Entries(JsonNode? node, int most, out JsonArray? entries)
    {
        entries = node as JsonArray;
        return node == null || (entries != null && entries.Count <= most);
    }
}

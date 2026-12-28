using System.Security.Cryptography;
using Microsoft.AspNetCore.Http;

namespace EmberDeck.Services.Remote;

/// <summary>
/// <c>POST /api/app/notify</c>: the notifications the EmberDeck app on an Android phone sends by itself, while its page is
/// closed too (THREAT_MODEL T46). On all three listeners, because the phone sends over the cable, Wi-Fi or the VPN; a native
/// call without the page's Origin, no session and no sign-in. What a request may do is decided by its encryption and by
/// <see cref="RemoteNotices"/>; here are only the checks before that and the plain refusals:
/// <list type="bullet">
/// <item>Host and Origin as for every request (a foreign Origin 403), Sec-Fetch-Site only "same-origin" when sent, JSON only
/// (415), at most <see cref="MaxMessage"/> bytes within <see cref="HeaderTimeout"/> (413).</item>
/// <item>Each listener has a gate of its own, asked before the body is read (429): who floods the Wi-Fi without a key shuts
/// neither the cable nor the VPN. It is not the cable proof's.</item>
/// <item>Another shape, an unknown or removed device, a tag that does not fit: 404 without detail. The phone acts on none of
/// these; only a sealed answer (200) counts for it.</item>
/// </list>
/// </summary>
public sealed partial class RemoteServer
{
    public const string NotifyPath = "/api/app/notify";
    /// <summary>What one listener takes: requests per second on average, and at once.</summary>
    public const double NotifiesPerSecond = 16, NotifyBurst = 64;

    private readonly Dictionary<string, RateGate> _notifyGates = new(StringComparer.Ordinal);

    /// <summary>Who takes the notifications. Null: the path does not exist (404), as before there were any.</summary>
    public RemoteNotices? Notices { get; init; }

    /// <summary>/api/app/notify (POST checked by the caller).</summary>
    private async Task NotifyAsync(HttpContext context, RemoteNotices notices, RemoteBinding binding)
    {
        var request = context.Request;
        var response = context.Response;
        var site = request.Headers["Sec-Fetch-Site"];
        if (site.Count > 1 || (site.Count == 1 && site[0] != "same-origin"))
        {
            Refuse(context, StatusCodes.Status403Forbidden, RemoteRefusalCodes.ApiOrigin, RemoteRouteClasses.Api, binding);
            return;
        }
        if (!IsJson(request.ContentType)) { Status(response, StatusCodes.Status415UnsupportedMediaType); return; }
        if (!TakeNotify(RemoteListeners.Of(binding)))
        {
            Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
            return;
        }
        var (kind, body) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind == BodyKind.Gone) { context.Abort(); return; }
        if (kind == BodyKind.TooBig) { Status(response, StatusCodes.Status413PayloadTooLarge); return; }
        if (body is null) { Status(response, StatusCodes.Status404NotFound); return; }
        NotifyReply reply;
        try { reply = notices.Handle(body); }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
        {
            // The device list cannot be read or written right now: the phone tries again.
            Log.Info(Area, "app notify: " + ex.GetType().Name);
            Status(response, StatusCodes.Status503ServiceUnavailable);
            return;
        }
        if (reply.Answer is { } answer) await JsonAsync(response, StatusCodes.Status200OK, answer).ConfigureAwait(false);
        else if (reply.Refusal is { } code) Refuse(context, StatusCodes.Status404NotFound, code, RemoteRouteClasses.Api, binding);
        else Status(response, StatusCodes.Status404NotFound);
    }

    /// <summary>One request of a listener's share; the gate outlives a restart of the listener (tests set the refill with
    /// <see cref="RateRefill"/>).</summary>
    private bool TakeNotify(string listener)
    {
        lock (_notifyGates)
        {
            if (!_notifyGates.TryGetValue(listener, out var gate)) _notifyGates[listener] = gate = new RateGate(NotifiesPerSecond * RateRefill, NotifyBurst);
            return gate.TryTake();
        }
    }
}

using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Http;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The cable proof of the EmberDeck app (ruling R17): before the app hands its key to the page it loads from
/// http://localhost:&lt;port&gt;/, it makes sure that this localhost is the PC (adb reverse) and not another app on the phone
/// that took the port. <c>POST /api/app/proof</c> with <c>{"device":"&lt;device id&gt;","nonce":"&lt;base64url of 32
/// bytes&gt;"}</c> answers <c>{"mac":"&lt;base64url&gt;"}</c> = HMAC-SHA256(device key, UTF-8 of "emberdeck-cable-proof\n" +
/// the nonce exactly as sent) – the app checks it with the key it holds; the key itself never leaves.
/// <para>Only on the USB mode's 127.0.0.1 listener: on the LAN listener the path does not exist (404 like any unknown
/// path). The Host check of every request applies (the loopback host and port); Origin is not needed (the app calls
/// natively), and one that is sent must be the loopback origin (checked for every request) – Sec-Fetch-Site, when sent,
/// "same-origin". JSON only. An unknown or removed device, a body of another shape or a nonce of another length: 404
/// without detail. At most <see cref="ProofBurst"/> at once and <see cref="ProofsPerSecond"/> on average for the whole
/// server, across the runs of its listeners (429 "rate" beyond). Neither nonce nor MAC is ever logged.</para>
/// </summary>
public sealed partial class RemoteServer
{
    /// <summary>The path of the cable proof.</summary>
    public const string AppProofPath = "/api/app/proof";
    /// <summary>What the MAC covers before the nonce.</summary>
    public const string AppProofLabel = "emberdeck-cable-proof\n";
    /// <summary>The nonce's length in bytes.</summary>
    public const int AppProofNonceBytes = 32;
    /// <summary>Proofs per second on average, and at once.</summary>
    public const double ProofsPerSecond = 1, ProofBurst = 10;

    private readonly object _proofGate = new();
    private RateGate? _proofs;

    /// <summary>The MAC of a cable proof: HMAC-SHA256(key, UTF-8 of <see cref="AppProofLabel"/> + nonce).</summary>
    public static byte[] AppProofMac(byte[] key, string nonce)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(nonce);
        return HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(AppProofLabel + nonce));
    }

    /// <summary>/api/app/proof on the loopback listener (POST checked by the caller).</summary>
    private async Task AppProofAsync(HttpContext context, RemoteBinding binding)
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
        if (!TakeProof())
        {
            Refuse(context, StatusCodes.Status429TooManyRequests, RemoteRefusalCodes.Rate, RemoteRouteClasses.Api, binding);
            return;
        }
        var (kind, body) = await ReadBodyAsync(context).ConfigureAwait(false);
        if (kind == BodyKind.Gone) { context.Abort(); return; }
        if (kind == BodyKind.TooBig) { Status(response, StatusCodes.Status413PayloadTooLarge); return; }
        if (body is null || ProofRequest(body) is not { } ask) { Status(response, StatusCodes.Status404NotFound); return; }
        RemoteDevice? device;
        try
        {
            // Devices unused for 90 days count as removed, as at the sign-in.
            _devices.ExpireInactive(DateTimeOffset.UtcNow);
            device = _devices.Find(ask.Device);
        }
        catch (Exception ex) when (ex is InvalidOperationException or IOException or UnauthorizedAccessException or CryptographicException)
        {
            Log.Info(Area, "app proof: " + ex.GetType().Name);
            Status(response, StatusCodes.Status503ServiceUnavailable);
            return;
        }
        if (device == null) { Status(response, StatusCodes.Status404NotFound); return; }
        byte[] mac;
        try { mac = AppProofMac(device.Key, ask.Nonce); }
        finally { CryptographicOperations.ZeroMemory(device.Key); }
        await JsonAsync(response, StatusCodes.Status200OK, new JsonObject { ["mac"] = RemoteCrypto.B64Url(mac) }).ConfigureAwait(false);
    }

    /// <summary>The body of a proof: exactly a device id and a nonce of <see cref="AppProofNonceBytes"/> bytes (canonical
    /// base64url), nothing else; null otherwise.</summary>
    private static (string Device, string Nonce)? ProofRequest(JsonObject body)
    {
        if (body.Count != 2 || Text(body["device"]) is not { } device || !RemoteDeviceStore.ValidId(device)
            || Text(body["nonce"]) is not { } nonce || !RemoteCrypto.TryFromB64Url(nonce, AppProofNonceBytes, out var bytes)) return null;
        CryptographicOperations.ZeroMemory(bytes);
        return (device, nonce);
    }

    /// <summary>One proof of the rate: one gate for the whole server, never reset by a restart of a listener (tests set the
    /// refill with <see cref="RateRefill"/>).</summary>
    private bool TakeProof()
    {
        lock (_proofGate)
        {
            _proofs ??= new RateGate(ProofsPerSecond * RateRefill, ProofBurst);
            return _proofs.TryTake();
        }
    }
}

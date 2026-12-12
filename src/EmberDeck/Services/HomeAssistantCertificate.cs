using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;

namespace EmberDeck.Services;

// HTTPS with Home Assistant's own (self-signed) certificate. Windows does not trust such a certificate, so a connection
// over https:// failed and the only way left was plain http://, where the token crosses the home network readable.
// The person can now read the certificate's SHA-256 fingerprint in the settings, compare it with the one Home Assistant
// or the browser shows, and confirm exactly that certificate for exactly that address. There is no general "ignore
// certificate errors": a certificate Windows trusts is always accepted, any other only when its fingerprint is the
// confirmed one. A replaced certificate (renewed, another server) is refused and has to be confirmed again.
public sealed partial class HomeAssistantService
{
    public const string CertificateChanged = "Home Assistant: Das Zertifikat hat sich geändert. Den neuen Fingerabdruck in den Einstellungen prüfen und bestätigen.";
    // Fingerprint confirmed for the configured address (upper-case hex), or null.
    private volatile string? _pinned;
    private volatile bool _certificateChanged;

    /// <summary>SHA-256 of the whole certificate, upper-case hex (the form browsers and Home Assistant show, without colons).</summary>
    internal static string Fingerprint(X509Certificate certificate) => Convert.ToHexString(SHA256.HashData(certificate.GetRawCertData()));

    /// <summary>A certificate Windows trusts, or exactly the confirmed one (then name and chain errors do not matter: the
    /// fingerprint stands for this one certificate and its key). Without a certificate, never.</summary>
    internal static bool CertificateAccepted(X509Certificate? certificate, SslPolicyErrors errors, string? pinned)
    {
        if (errors == SslPolicyErrors.None) return true;
        return pinned != null && certificate != null && string.Equals(Fingerprint(certificate), pinned, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>Validation for the WebSocket and the calendar requests of this connection only.</summary>
    private bool AcceptCertificate(object sender, X509Certificate? certificate, X509Chain? chain, SslPolicyErrors errors)
    {
        var pinned = _pinned;
        var accepted = CertificateAccepted(certificate, errors, pinned);
        _certificateChanged = !accepted && pinned != null;
        return accepted;
    }

    /// <summary>The confirmed fingerprint from the configuration, only for the address it was confirmed for and only for
    /// https (wss).</summary>
    internal static string? PinnedCertificate(JsonNode? node, Uri socket)
    {
        if (socket.Scheme != "wss" || node is not JsonObject pin) return null;
        var sha = Text(pin["sha256"]);
        if (sha.Length != 64 || !sha.All(char.IsAsciiHexDigit)) return null;
        return Uri.TryCreate(Text(pin["address"]), UriKind.Absolute, out var address) && SameAddress(address, socket) ? sha.ToUpperInvariant() : null;
    }

    private static bool SameAddress(Uri a, Uri b) => string.Equals(a.Host, b.Host, StringComparison.OrdinalIgnoreCase) && a.Port == b.Port;

    /// <summary>Confirms a fingerprint (or forgets the confirmation with null) for the address saved in the configuration.
    /// Only for that address and only for https; returns the stored confirmation.</summary>
    internal static JsonObject? Trust(JsonObject config, string url, string? sha256)
    {
        var saved = ValidateUrl(Text(config["url"]));
        if (!SameAddress(saved, ValidateUrl(url))) throw new InvalidDataException("Zuerst die Verbindung mit dieser Adresse speichern.");
        if (saved.Scheme != "wss") throw new InvalidDataException("Ein Zertifikat gibt es nur bei einer https://-Adresse.");
        if (sha256 == null) { config.Remove("certificate"); return null; }
        sha256 = sha256.Replace(":", "", StringComparison.Ordinal).Trim();
        if (sha256.Length != 64 || !sha256.All(char.IsAsciiHexDigit)) throw new InvalidDataException("Ungültiger Zertifikat-Fingerabdruck.");
        var pin = new JsonObject { ["address"] = "https://" + saved.Authority, ["sha256"] = sha256.ToUpperInvariant() };
        config["certificate"] = pin;
        return (JsonObject)pin.DeepClone();
    }

    /// <summary>The certificate an https:// address presents, to compare and confirm: fingerprint, names, end of validity
    /// and whether Windows trusts it. The connection only reads the certificate (no token, nothing sent, nothing stored).</summary>
    public static async Task<object> CertificateAsync(string url)
    {
        var uri = ValidateUrl(url);
        if (uri.Scheme != "wss") throw new InvalidDataException("Ein Zertifikat gibt es nur bei einer https://-Adresse.");
        X509Certificate2? seen = null;
        var errors = SslPolicyErrors.None;
        try
        {
            using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(10));
            using var tcp = new TcpClient();
            await tcp.ConnectAsync(uri.DnsSafeHost, uri.Port, limit.Token);
            await using var ssl = new SslStream(tcp.GetStream(), leaveInnerStreamOpen: false);
            await ssl.AuthenticateAsClientAsync(new SslClientAuthenticationOptions
            {
                TargetHost = uri.DnsSafeHost,
                // The certificate is only read here; an untrusted one ends the handshake as usual (nothing is sent).
                RemoteCertificateValidationCallback = (_, certificate, _, policy) =>
                {
                    seen = certificate == null ? null : X509CertificateLoader.LoadCertificate(certificate.GetRawCertData());
                    errors = policy;
                    return policy == SslPolicyErrors.None;
                },
            }, limit.Token);
        }
        catch (AuthenticationException) when (seen != null) { /* refused as untrusted after it was read: expected */ }
        catch (Exception ex) when (ex is SocketException or IOException or AuthenticationException or OperationCanceledException)
        { throw new InvalidDataException(ServiceErrors.Describe(ex, "Home Assistant")); }
        if (seen == null) throw new InvalidDataException("Home Assistant hat kein Zertifikat gezeigt.");
        using (seen)
            return new
            {
                address = "https://" + uri.Authority, sha256 = Fingerprint(seen), trusted = errors == SslPolicyErrors.None,
                subject = Clip(seen.GetNameInfo(X509NameType.SimpleName, false), 120), issuer = Clip(seen.GetNameInfo(X509NameType.SimpleName, true), 120),
                validUntil = new DateTimeOffset(seen.NotAfter.ToUniversalTime()).ToUnixTimeMilliseconds(),
            };
    }
}

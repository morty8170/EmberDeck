using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;

namespace EmberDeck.Services;

/// <summary>
/// HTTP for the optional internet integrations (feeds, markets, GitHub, Steam, Spotify). Every client has a time limit
/// and a size limit on what it reads. "Public only" clients check each address they connect to (also after redirects
/// and DNS answers), so content from the internet (a feed's picture, a redirect) can never make EmberDeck send requests
/// to the home network, the router or this PC.
/// </summary>
public static class SafeHttp
{
    public static string UserAgent { get; } = $"EmberDeck/{AppInfo.Version} (+https://github.com/{UpdateService.Repository})";

    /// <summary>Tests only: a handler that answers instead of the network for clients created in the same async flow
    /// (simulated responses: 429, 401, time-outs, broken JSON). Never set by the app itself.</summary>
    internal static readonly AsyncLocal<Func<HttpMessageHandler>?> TestHandler = new();

    public static HttpClient Create(bool publicOnly, TimeSpan timeout, bool redirects = true)
    {
        if (TestHandler.Value is { } fake)
        {
            var test = new HttpClient(fake()) { Timeout = timeout };
            test.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
            return test;
        }
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = redirects, MaxAutomaticRedirections = 4, AutomaticDecompression = DecompressionMethods.All,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5), ConnectTimeout = TimeSpan.FromSeconds(8),
        };
        if (publicOnly)
            handler.ConnectCallback = async (context, token) =>
            {
                var addresses = await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, token);
                var target = addresses.FirstOrDefault(IsPublic) ?? throw new HttpRequestException("Adresse im lokalen Netz ist nicht erlaubt.");
                if (addresses.Any(a => !IsPublic(a))) throw new HttpRequestException("Adresse im lokalen Netz ist nicht erlaubt.");
                var socket = new Socket(target.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                try { await socket.ConnectAsync(new IPEndPoint(target, context.DnsEndPoint.Port), token); return new NetworkStream(socket, ownsSocket: true); }
                catch { socket.Dispose(); throw; }
            };
        var client = new HttpClient(handler) { Timeout = timeout };
        client.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
        return client;
    }

    /// <summary>True for addresses on the internet: not loopback, private (10/8, 172.16/12, 192.168/16, fc00::/7),
    /// link-local, carrier-grade NAT, multicast, unspecified or documentation ranges.</summary>
    public static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        if (IPAddress.IsLoopback(address) || address.Equals(IPAddress.Any) || address.Equals(IPAddress.IPv6Any) || address.Equals(IPAddress.None)) return false;
        if (address.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = address.GetAddressBytes();
            return !(b[0] == 10 || b[0] == 0 || b[0] >= 224 || (b[0] == 172 && b[1] is >= 16 and <= 31) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254)
                || (b[0] == 100 && b[1] is >= 64 and <= 127) || (b[0] == 192 && b[1] == 0 && b[2] is 0 or 2) || (b[0] == 198 && b[1] is 18 or 19) || (b[0] == 198 && b[1] == 51 && b[2] == 100) || (b[0] == 203 && b[1] == 0 && b[2] == 113));
        }
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.IsIPv6Multicast) return false;
            var b = address.GetAddressBytes();
            return (b[0] & 0xFE) != 0xFC && !(b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0D && b[3] == 0xB8);
        }
        return false;
    }

    /// <summary>The host part of an address is an IP in the local network, or a name without a dot / with a home network
    /// suffix (".local", ".lan", ".home.arpa" …). The one definition of "local" for self-hosted feeds the person typed in
    /// (it decides which client is used) and for Home Assistant (plain http only for local addresses). An IP literal is
    /// judged by its address only, so a public IPv6 address (no dot in it) is never "local".</summary>
    public static bool LooksLocal(Uri uri)
    {
        if (uri.IsLoopback) return true;
        if (uri.HostNameType is UriHostNameType.IPv4 or UriHostNameType.IPv6) return IPAddress.TryParse(uri.DnsSafeHost, out var ip) && !IsPublic(ip);
        return !uri.Host.Contains('.') || LocalSuffixes.Any(s => uri.Host.EndsWith(s, StringComparison.OrdinalIgnoreCase));
    }

    private static readonly string[] LocalSuffixes = [".local", ".lan", ".home.arpa", ".internal", ".localdomain", ".fritz.box"];

    /// <summary>Reads at most <paramref name="max"/> bytes; more is an error (a feed or picture that large is not one).</summary>
    public static async Task<byte[]> ReadLimitedAsync(HttpContent content, long max, CancellationToken token = default)
    {
        if (content.Headers.ContentLength > max) throw new InvalidDataException("Antwort ist zu groß.");
        await using var stream = await content.ReadAsStreamAsync(token);
        using var buffer = new MemoryStream();
        var chunk = new byte[81920];
        int read;
        while ((read = await stream.ReadAsync(chunk, token)) > 0)
        {
            buffer.Write(chunk, 0, read);
            if (buffer.Length > max) throw new InvalidDataException("Antwort ist zu groß.");
        }
        return buffer.ToArray();
    }

    /// <summary>A picture from the internet as a small JPEG data URI (shorter side at most <paramref name="size"/> px), or null.</summary>
    public static async Task<string?> ThumbnailAsync(HttpClient http, string url, int size, CancellationToken token = default)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http") || !string.IsNullOrEmpty(uri.UserInfo)) return null;
        // The client's time limit ends with the response headers (ResponseHeadersRead); the same limit, counted from the
        // start of the request, also covers reading the picture, so a server that sends it byte by byte cannot hold it.
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
        limit.CancelAfter(Deadline(http));
        try
        {
            using var response = await http.GetAsync(uri, HttpCompletionOption.ResponseHeadersRead, limit.Token);
            if (!response.IsSuccessStatusCode || response.Content.Headers.ContentType?.MediaType is not ("image/jpeg" or "image/png" or "image/webp" or "image/gif")) return null;
            var bytes = await ReadLimitedAsync(response.Content, 6_000_000, limit.Token);
            // Off the UI thread: decoding takes a moment even at the reduced size.
            return await Task.Run(() => GameService.Thumbnail(bytes, size), limit.Token) is { } jpeg ? "data:image/jpeg;base64," + Convert.ToBase64String(jpeg) : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or InvalidDataException or IOException) { return null; }
    }

    /// <summary>The whole-request limit for reading a body after ResponseHeadersRead: the client's own time-out (10 s when
    /// it has none).</summary>
    public static TimeSpan Deadline(HttpClient http) => http.Timeout == Timeout.InfiniteTimeSpan || http.Timeout <= TimeSpan.Zero ? TimeSpan.FromSeconds(10) : http.Timeout;

    public static MediaTypeWithQualityHeaderValue Accept(string type) => new(type);
}

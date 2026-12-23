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

    /// <summary>Most a client keeps in memory for an answer that is read completely before it is handed over (the
    /// largest expected one, a Steam library, has a few megabytes). Pictures, feeds and downloads are read as they
    /// arrive, with their own limits.</summary>
    public const int MaxBuffered = 16_000_000;

    /// <param name="certificate">Own certificate check for this client only (Home Assistant: Windows trust or the one
    /// confirmed fingerprint); null keeps Windows' check.</param>
    /// <param name="cookies">false: the client neither keeps nor sends cookies (the anonymous usage numbers: nothing a
    /// server answers can link one request to the next).</param>
    /// <param name="decompress">false: the client asks for no compression and unpacks nothing (the speed test counts the
    /// bytes that really travel; a compressed answer would count more than arrived).</param>
    public static HttpClient Create(bool publicOnly, TimeSpan timeout, bool redirects = true, System.Net.Security.RemoteCertificateValidationCallback? certificate = null, bool cookies = true, bool decompress = true)
    {
        if (TestHandler.Value is { } fake)
        {
            var test = new HttpClient(fake()) { Timeout = timeout, MaxResponseContentBufferSize = MaxBuffered };
            test.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
            return test;
        }
        var handler = new SocketsHttpHandler
        {
            AllowAutoRedirect = redirects, MaxAutomaticRedirections = 4, AutomaticDecompression = decompress ? DecompressionMethods.All : DecompressionMethods.None,
            PooledConnectionLifetime = TimeSpan.FromMinutes(5), ConnectTimeout = TimeSpan.FromSeconds(8),
            UseCookies = cookies,
        };
        if (publicOnly) GuardPublic(handler);
        if (certificate != null) handler.SslOptions.RemoteCertificateValidationCallback = certificate;
        var client = new HttpClient(handler) { Timeout = timeout, MaxResponseContentBufferSize = MaxBuffered };
        client.DefaultRequestHeaders.UserAgent.ParseAdd(UserAgent);
        return client;
    }

    private const string LocalRefused = "Adresse im lokalen Netz ist nicht erlaubt.";

    /// <summary>
    /// Connects only to public addresses. With a system proxy (Windows internet options, HTTPS_PROXY) the connection goes
    /// to the proxy, which may well sit on this PC or in the home network (filters, VPN and company agents): the proxy
    /// itself is then allowed, and the target is checked instead (no local names or IP literals, and its DNS answer on
    /// this PC must not point into the home network). Best effort: the proxy resolves the name itself and could get
    /// another answer, so behind a proxy the protection against DNS rebinding is weaker; this is logged once.
    /// </summary>
    internal static void GuardPublic(SocketsHttpHandler handler) =>
        handler.ConnectCallback = async (context, token) =>
        {
            var endpoint = context.DnsEndPoint;
            if (Target(context.InitialRequestMessage) is { } target && ThroughProxy(handler, target, endpoint))
            {
                await CheckProxiedTargetAsync(target, token);
                NoteProxy();
                return await ConnectAsync(await Dns.GetHostAddressesAsync(endpoint.Host, token), endpoint.Port, token);
            }
            var addresses = await Dns.GetHostAddressesAsync(endpoint.Host, token);
            if (addresses.Length == 0 || addresses.Any(a => !IsPublic(a))) throw new HttpRequestException(LocalRefused);
            return await ConnectAsync(addresses, endpoint.Port, token);
        };

    /// <summary>How long one address of a server may take before the next one is tried.</summary>
    private static readonly TimeSpan NextAddress = TimeSpan.FromSeconds(2);

    /// <summary>Connects to the first of the addresses that answers, IPv6 and IPv4 in turn. The caller has checked all of
    /// them. One address is not enough: a PC can have an IPv6 address that leads nowhere (some VPNs and routers), and a
    /// proxy on this PC often listens on one of the two addresses of "localhost" only.</summary>
    internal static async Task<Stream> ConnectAsync(IPAddress[] addresses, int port, CancellationToken token)
    {
        if (addresses.Length == 0) throw new HttpRequestException(LocalRefused);
        var order = addresses.GroupBy(a => a.AddressFamily).SelectMany(family => family.Select((address, place) => (address, place)))
            .OrderBy(a => a.place).Select(a => a.address).ToArray();
        for (var i = 0; ; i++)
        {
            var last = i == order.Length - 1;
            using var limit = CancellationTokenSource.CreateLinkedTokenSource(token);
            if (!last) limit.CancelAfter(NextAddress);
            Socket? socket = null;
            try
            {
                socket = new Socket(order[i].AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
                await socket.ConnectAsync(new IPEndPoint(order[i], port), limit.Token);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (Exception ex)
            {
                socket?.Dispose();
                if (last || token.IsCancellationRequested || ex is not (SocketException or OperationCanceledException)) throw;
            }
        }
    }

    /// <summary>Where the request that opens a connection really goes: for an HTTPS tunnel the handler sends its own
    /// CONNECT request to the proxy's address, with the target as Host ("example.com:443").</summary>
    internal static Uri? Target(HttpRequestMessage request) =>
        request.Method == HttpMethod.Connect
            ? request.Headers.Host is { Length: > 0 } authority && Uri.TryCreate("https://" + authority + "/", UriKind.Absolute, out var tunnel) ? tunnel : null
            : request.RequestUri;

    /// <summary>The connection being opened goes to the proxy that the handler uses for this target (not to the target).</summary>
    internal static bool ThroughProxy(SocketsHttpHandler handler, Uri target, DnsEndPoint endpoint)
    {
        var proxy = handler.UseProxy ? handler.Proxy ?? HttpClient.DefaultProxy : null;
        if (proxy == null || proxy.IsBypassed(target) || proxy.GetProxy(target) is not { } address || address == target) return false;
        static string Bare(string host) => host.Trim('[', ']');
        return address.Port == endpoint.Port && string.Equals(Bare(address.IdnHost), Bare(endpoint.Host), StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>A target reached through a proxy: refused when it is a local name or address, or when this PC resolves it
    /// into the home network. A name this PC cannot resolve (networks where only the proxy resolves) is left to the proxy.</summary>
    internal static async Task CheckProxiedTargetAsync(Uri target, CancellationToken token)
    {
        if (LooksLocal(target)) throw new HttpRequestException(LocalRefused);
        if (target.HostNameType is UriHostNameType.IPv4 or UriHostNameType.IPv6) return; // a public literal (LooksLocal judged it)
        IPAddress[] addresses;
        try { addresses = await Dns.GetHostAddressesAsync(target.DnsSafeHost, token); }
        catch (SocketException) { return; }
        if (addresses.Any(a => !IsPublic(a))) throw new HttpRequestException(LocalRefused);
    }

    private static int _proxyNoted;
    private static void NoteProxy()
    {
        if (Interlocked.Exchange(ref _proxyNoted, 1) == 0)
            Log.Error("safe-http", new InvalidOperationException("System proxy"), "System-Proxy erkannt: Schutz gegen Zugriffe ins Heimnetz eingeschränkt");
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
            if ((b[0] & 0xFE) == 0xFC || (b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0D && b[3] == 0xB8)) return false;
            // Forms with an IPv4 address inside are judged by that address: NAT64 (64:ff9b::/96, as in IPv6-only networks
            // and some mobile hotspots, where the last 32 bits can name a router in the home network), 6to4 (2002::/16) and the old
            // IPv4-compatible form (::a.b.c.d). The local-use NAT64 range (64:ff9b:1::/48), Teredo (2001::/32) and the
            // discard range (100::/64) never lead to a public server of an integration.
            if (b[0] == 0 && b[1] == 0x64 && b[2] == 0xFF && b[3] == 0x9B)
                return b.AsSpan(4, 8).IndexOfAnyExcept((byte)0) < 0 && IsPublic(new IPAddress(b.AsSpan(12, 4)));
            if (b[0] == 0x20 && b[1] == 0x02) return IsPublic(new IPAddress(b.AsSpan(2, 4)));
            if (b.AsSpan(0, 12).IndexOfAnyExcept((byte)0) < 0) return IsPublic(new IPAddress(b.AsSpan(12, 4)));
            if (b[0] == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0) return false;
            if (b[0] == 0x01 && b.AsSpan(1, 7).IndexOfAnyExcept((byte)0) < 0) return false;
            return true;
        }
        return false;
    }

    /// <summary>The host part of an address is an IP in the local network, or a name without a dot / with a home network
    /// suffix (".local", ".lan", ".home.arpa" …). The one definition of "local" for self-hosted feeds the person typed in
    /// (it decides which client is used) and for Home Assistant (plain http only for local addresses). An IP literal is
    /// judged by its address only, so a public IPv6 address (no dot in it) is never "local". A name ending in a dot
    /// ("nas.local.") is the same name. The interface marks imported feeds by the same rule (featureConfig.ts
    /// looksLocalFeed); localAddresses.test.ts and LocalAddressTests check both against one shared table.</summary>
    public static bool LooksLocal(Uri uri)
    {
        if (uri.IsLoopback) return true;
        if (uri.HostNameType is UriHostNameType.IPv4 or UriHostNameType.IPv6) return IPAddress.TryParse(uri.DnsSafeHost, out var ip) && !IsPublic(ip);
        var host = uri.Host.TrimEnd('.');
        return !host.Contains('.') || LocalSuffixes.Any(s => host.EndsWith(s, StringComparison.OrdinalIgnoreCase));
    }

    internal static readonly string[] LocalSuffixes = [".local", ".lan", ".home.arpa", ".internal", ".localdomain", ".fritz.box"];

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

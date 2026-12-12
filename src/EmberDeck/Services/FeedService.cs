using System.Globalization;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;

namespace EmberDeck.Services;

/// <summary>One article of a feed as the news widget shows it: plain text only (no HTML reaches the dashboard).</summary>
public sealed record FeedItem(string Id, string FeedId, string Title, string? Link, string? Summary, string? ImageUrl, long Published);
public sealed record FeedParsed(string Title, IReadOnlyList<FeedItem> Items);

/// <summary>
/// RSS 2.0, RSS 1.0 (RDF) and Atom feeds the person added to a news widget. Feeds are fetched by the host (the dashboard
/// cannot reach the internet), at most once per refresh interval and with conditional requests; XML is parsed without
/// DTDs or external entities; text is stripped of HTML; pictures come only from the internet (never the home network)
/// and are scaled down. A feed address in the home network (a self-hosted reader) is allowed because the person typed it.
/// </summary>
public sealed partial class FeedService : IDisposable
{
    private const long MaxFeed = 4_000_000;
    private readonly HttpClient _public = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12));
    private readonly HttpClient _local = SafeHttp.Create(publicOnly: false, TimeSpan.FromSeconds(12), redirects: false);
    private readonly HttpClient _images = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(10));
    private sealed record Cached(DateTimeOffset At, string? ETag, DateTimeOffset? Modified, FeedParsed? Feed, string? Error);
    private readonly Dictionary<string, Cached> _cache = [];
    // Pictures: the data URI, or null for a failure that is only remembered for ten minutes.
    private readonly Dictionary<string, (string? Data, DateTimeOffset At)> _thumbs = [];
    private static readonly TimeSpan ThumbFailure = TimeSpan.FromMinutes(10);
    // Picture address per item id of the last answers, for feeds.images (the dashboard never gets the address).
    private readonly Dictionary<string, string> _imageUrls = [];
    private readonly SemaphoreSlim _imageGate = new(4, 4);
    private readonly SemaphoreSlim _gate = new(4, 4);

    /// <summary>Checks an address before it is added: reachable, a feed, how many entries.</summary>
    public async Task<object> TestAsync(string url)
    {
        if (!Valid(url, out var uri)) return new { ok = false, error = "Keine gültige Adresse." };
        try
        {
            var feed = await FetchAsync(uri, "test", force: true);
            return feed.Feed == null ? new { ok = false, error = feed.Error ?? "Kein RSS- oder Atom-Feed." } : new { ok = true, title = feed.Feed.Title, items = feed.Feed.Items.Count };
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or InvalidDataException or XmlException or IOException or RegexMatchTimeoutException)
        { return new { ok = false, error = Describe(ex) }; }
    }

    /// <summary>Articles of the given feeds, newest first (at most 120); per feed its title and whether it failed.</summary>
    public async Task<object> ReadAsync(JsonNode args)
    {
        var minutes = Math.Clamp(args["refresh"]?.GetValue<double>() ?? 30, 5, 1440);
        var images = args["images"]?.GetValue<bool>() ?? true;
        var force = args["force"]?.GetValue<bool>() == true;
        var feeds = (args["feeds"]?.AsArray() ?? []).Take(20).Select(f => (Id: f?["id"]?.GetValue<string>() ?? "", Url: f?["url"]?.GetValue<string>() ?? "")).Where(f => f.Id.Length is > 0 and <= 64).ToList();
        var results = await Task.WhenAll(feeds.Select(async f =>
        {
            if (!Valid(f.Url, out var uri)) return (f.Id, Cached: new Cached(DateTimeOffset.UtcNow, null, null, null, "Keine gültige Adresse."));
            await _gate.WaitAsync();
            try
            {
                Cached? known; lock (_cache) _cache.TryGetValue(uri.AbsoluteUri, out known);
                if (!force && known != null && DateTimeOffset.UtcNow - known.At < TimeSpan.FromMinutes(minutes)) return (f.Id, Cached: known);
                try { return (f.Id, Cached: await FetchAsync(uri, f.Id, force)); }
                catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or InvalidDataException or XmlException or IOException or RegexMatchTimeoutException)
                {
                    var failed = new Cached(DateTimeOffset.UtcNow, known?.ETag, known?.Modified, known?.Feed, Describe(ex));
                    lock (_cache) _cache[uri.AbsoluteUri] = failed;
                    return (f.Id, Cached: failed);
                }
            }
            finally { _gate.Release(); }
        }));
        var items = results.SelectMany(r => (r.Cached.Feed?.Items ?? []).Select(i => i with { FeedId = r.Id, Id = r.Id + ":" + i.Id }))
            .OrderByDescending(i => i.Published).Take(120).ToList();
        // Texts first: pictures already known come along, the others are loaded afterwards with feeds.images (in
        // parallel), so a slow picture server never delays the headlines.
        var output = new List<object>();
        foreach (var item in items)
        {
            string? image = null; var imagePending = false;
            if (images && item.ImageUrl != null)
            {
                if (KnownThumb(item.ImageUrl, out var known)) image = known; else imagePending = true;
                lock (_imageUrls) { if (_imageUrls.Count > 1000) _imageUrls.Clear(); _imageUrls[item.Id] = item.ImageUrl; }
            }
            output.Add(new { id = item.Id, feedId = item.FeedId, title = item.Title, link = item.Link, summary = item.Summary, image, imagePending, published = item.Published });
        }
        return new
        {
            feeds = results.Select(r => new { id = r.Id, title = r.Cached.Feed?.Title, ok = r.Cached.Feed != null && r.Cached.Error == null, error = r.Cached.Error, fetchedAt = r.Cached.At.ToUnixTimeMilliseconds() }),
            items = output,
        };
    }

    /// <summary>Pictures for items of the last answers (ids from feeds.read with imagePending), at most four at a time.
    /// Returns id → data URI (null when the picture failed).</summary>
    public async Task<object> ImagesAsync(JsonNode args)
    {
        var ids = (args["ids"]?.AsArray() ?? []).Select(n => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : null).OfType<string>().Distinct().Take(60).ToList();
        var result = new Dictionary<string, string?>();
        await Task.WhenAll(ids.Select(async id =>
        {
            string? url; lock (_imageUrls) _imageUrls.TryGetValue(id, out url);
            if (url == null) return;
            await _imageGate.WaitAsync();
            try { var data = await ThumbAsync(url); lock (result) result[id] = data; }
            finally { _imageGate.Release(); }
        }));
        return result;
    }

    private bool KnownThumb(string url, out string? data)
    {
        lock (_thumbs)
        {
            data = null;
            if (!_thumbs.TryGetValue(url, out var known) || (known.Data == null && DateTimeOffset.UtcNow - known.At >= ThumbFailure)) return false;
            data = known.Data;
            return true;
        }
    }

    private async Task<string?> ThumbAsync(string url)
    {
        if (KnownThumb(url, out var known)) return known;
        var data = await SafeHttp.ThumbnailAsync(_images, url, 240);
        lock (_thumbs) { if (_thumbs.Count > 400) _thumbs.Clear(); _thumbs[url] = (data, DateTimeOffset.UtcNow); }
        return data;
    }

    private async Task<Cached> FetchAsync(Uri uri, string feedId, bool force)
    {
        Cached? known; lock (_cache) _cache.TryGetValue(uri.AbsoluteUri, out known);
        using var request = new HttpRequestMessage(HttpMethod.Get, uri);
        request.Headers.Accept.ParseAdd("application/rss+xml, application/atom+xml, application/rdf+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.1");
        if (!force && known?.Feed != null)
        {
            if (known.ETag != null) request.Headers.TryAddWithoutValidation("If-None-Match", known.ETag);
            if (known.Modified is { } modified) request.Headers.IfModifiedSince = modified;
        }
        // Addresses in the home network use a client without redirects (a local feed cannot send EmberDeck elsewhere).
        var client = SafeHttp.LooksLocal(uri) ? _local : _public;
        // One limit from the start of the request to the last byte: the client's own time-out ends with the headers, and
        // a server that sends the feed byte by byte must not hold one of the four fetch slots for good.
        using var limit = new CancellationTokenSource(SafeHttp.Deadline(client));
        using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, limit.Token);
        if (response.StatusCode == HttpStatusCode.NotModified && known?.Feed != null)
        {
            var same = known with { At = DateTimeOffset.UtcNow, Error = null };
            lock (_cache) _cache[uri.AbsoluteUri] = same;
            return same;
        }
        if (!response.IsSuccessStatusCode) throw new HttpRequestException(response.StatusCode switch
        {
            HttpStatusCode.NotFound or HttpStatusCode.Gone => "Feed nicht gefunden (404).",
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => "Der Feed verlangt eine Anmeldung.",
            HttpStatusCode.TooManyRequests => "Der Server bittet um Pause; später erneut.",
            _ => $"Server antwortet mit Fehler {(int)response.StatusCode}.",
        });
        var bytes = await SafeHttp.ReadLimitedAsync(response.Content, MaxFeed, limit.Token);
        // Off the UI thread: cleaning up the texts of a large feed takes a moment.
        var feed = await Task.Run(() => Parse(bytes, uri));
        var cached = new Cached(DateTimeOffset.UtcNow, response.Headers.ETag?.ToString(), response.Content.Headers.LastModified, feed, null);
        lock (_cache) _cache[uri.AbsoluteUri] = cached;
        return cached;
    }

    internal static bool Valid(string url, out Uri uri)
    {
        uri = null!;
        return url.Length <= 2000 && Uri.TryCreate(url, UriKind.Absolute, out var parsed) && parsed.Scheme is "https" or "http" && string.IsNullOrEmpty(parsed.UserInfo) && (uri = parsed) != null;
    }

    private static string Describe(Exception ex) => ex switch
    {
        OperationCanceledException => "Zeitüberschreitung: Der Feed antwortet nicht.",
        XmlException => "Kein gültiger RSS- oder Atom-Feed.",
        _ => ServiceErrors.Describe(ex, "Der Feed"),
    };

    /* ---------------- parsing ---------------- */
    private static readonly XNamespace Atom = "http://www.w3.org/2005/Atom", Content = "http://purl.org/rss/1.0/modules/content/",
        Media = "http://search.yahoo.com/mrss/", Rss1 = "http://purl.org/rss/1.0/", Dc = "http://purl.org/dc/elements/1.1/";

    /// <summary>Parses RSS 2.0, RSS 1.0 and Atom. No DTD, no external entities, at most 4 million characters.</summary>
    internal static FeedParsed Parse(byte[] bytes, Uri? baseUri = null)
    {
        var settings = new XmlReaderSettings { DtdProcessing = DtdProcessing.Ignore, XmlResolver = null, MaxCharactersInDocument = 4_000_000, MaxCharactersFromEntities = 1024, IgnoreComments = true, IgnoreProcessingInstructions = true };
        using var stream = new MemoryStream(HtmlEntitiesToNumeric(bytes));
        using var reader = XmlReader.Create(stream, settings);
        var doc = XDocument.Load(reader, LoadOptions.None);
        var root = doc.Root ?? throw new XmlException("leer");
        var items = new List<FeedItem>();
        string title;
        if (root.Name == Atom + "feed")
        {
            title = Text(root.Element(Atom + "title")) ?? "Feed";
            foreach (var entry in root.Elements(Atom + "entry").Take(100))
            {
                var link = entry.Elements(Atom + "link").FirstOrDefault(l => (string?)l.Attribute("rel") is null or "alternate")?.Attribute("href")?.Value;
                var html = entry.Element(Atom + "summary")?.Value ?? entry.Element(Atom + "content")?.Value;
                var image = MediaImage(entry) ?? entry.Elements(Atom + "link").FirstOrDefault(l => (string?)l.Attribute("rel") == "enclosure" && ((string?)l.Attribute("type"))?.StartsWith("image/") == true)?.Attribute("href")?.Value ?? FirstImage(html);
                var date = Date(entry.Element(Atom + "published")?.Value) ?? Date(entry.Element(Atom + "updated")?.Value);
                Add(items, entry.Element(Atom + "id")?.Value ?? link, Text(entry.Element(Atom + "title")), link, html, image, date, baseUri);
            }
        }
        else if (root.Name.LocalName == "rss")
        {
            var channel = root.Element("channel") ?? throw new XmlException("kein channel");
            title = Text(channel.Element("title")) ?? "Feed";
            foreach (var item in channel.Elements("item").Take(100))
            {
                var link = item.Element("link")?.Value;
                var html = item.Element("description")?.Value ?? item.Element(Content + "encoded")?.Value;
                var image = MediaImage(item) ?? item.Elements("enclosure").FirstOrDefault(e => ((string?)e.Attribute("type"))?.StartsWith("image/") == true)?.Attribute("url")?.Value
                    ?? FirstImage(item.Element(Content + "encoded")?.Value) ?? FirstImage(html);
                var date = Date(item.Element("pubDate")?.Value) ?? Date(item.Element(Dc + "date")?.Value);
                Add(items, item.Element("guid")?.Value ?? link, Text(item.Element("title")), link, html, image, date, baseUri);
            }
        }
        else if (root.Name.LocalName == "RDF")
        {
            title = Text(root.Element(Rss1 + "channel")?.Element(Rss1 + "title")) ?? "Feed";
            foreach (var item in root.Elements(Rss1 + "item").Take(100))
            {
                var link = item.Element(Rss1 + "link")?.Value;
                var html = item.Element(Rss1 + "description")?.Value;
                Add(items, link, Text(item.Element(Rss1 + "title")), link, html, MediaImage(item) ?? FirstImage(html), Date(item.Element(Dc + "date")?.Value), baseUri);
            }
        }
        else throw new XmlException("unbekanntes Format");
        // The same guid twice (a feed error) must not give two entries the same id.
        var ids = new HashSet<string>(StringComparer.Ordinal);
        for (var i = 0; i < items.Count; i++)
        {
            var id = items[i].Id;
            for (var n = 2; !ids.Add(id); n++) id = items[i].Id + "-" + n;
            if (id != items[i].Id) items[i] = items[i] with { Id = id };
        }
        return new(Clip(Plain(title), 80) ?? "Feed", items);
    }

    private static void Add(List<FeedItem> items, string? key, string? title, string? link, string? html, string? image, DateTimeOffset? date, Uri? baseUri)
    {
        var text = Clip(Plain(title), 200);
        var summary = Clip(Plain(html), 280);
        if (text == null && summary == null) return;
        var absolute = Absolute(link, baseUri);
        var id = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key ?? absolute ?? text ?? summary ?? "")))[..16];
        var heading = text ?? (summary!.Length > 80 ? summary[..80] + "…" : summary);
        // A date in the future would keep an entry at the top for good: it counts as "now".
        if (date > DateTimeOffset.UtcNow) date = DateTimeOffset.UtcNow;
        items.Add(new(id, "", heading, absolute, summary == text ? null : summary, Absolute(image, baseUri), (date ?? DateTimeOffset.MinValue).ToUnixTimeMilliseconds()));
    }

    /// <summary>HTML entities such as &amp;nbsp; or &amp;auml; are not XML: one of them made the whole feed fail. They become
    /// numeric references before the XML reader sees them (DTDs stay ignored). Byte for byte through Latin-1, so the
    /// encoding of the feed is untouched; UTF-16 feeds are left as they are.</summary>
    internal static byte[] HtmlEntitiesToNumeric(byte[] bytes)
    {
        if (bytes.Length >= 2 && (bytes[0], bytes[1]) is (0xFF, 0xFE) or (0xFE, 0xFF)) return bytes;
        var text = Encoding.Latin1.GetString(bytes);
        if (!text.Contains('&')) return bytes;
        string changed;
        try
        {
            changed = NamedEntity().Replace(text, m =>
            {
                if (m.Groups[1].Value is "amp" or "lt" or "gt" or "quot" or "apos") return m.Value;
                var decoded = WebUtility.HtmlDecode(m.Value);
                return decoded == m.Value ? m.Value : string.Concat(decoded.EnumerateRunes().Select(r => $"&#{r.Value};"));
            });
        }
        catch (RegexMatchTimeoutException) { return bytes; }
        return ReferenceEquals(changed, text) || changed == text ? bytes : Encoding.Latin1.GetBytes(changed);
    }

    /// <summary>Only http(s) links leave the feed; anything else (javascript:, file:, data:) is dropped.</summary>
    internal static string? Absolute(string? link, Uri? baseUri)
    {
        if (string.IsNullOrWhiteSpace(link)) return null;
        if (!Uri.TryCreate(link.Trim(), UriKind.Absolute, out var uri) && (baseUri == null || !Uri.TryCreate(baseUri, link.Trim(), out uri))) return null;
        return uri.Scheme is "https" or "http" && string.IsNullOrEmpty(uri.UserInfo) && uri.AbsoluteUri.Length <= 2000 ? uri.AbsoluteUri : null;
    }

    private static string? MediaImage(XElement item) =>
        item.Elements(Media + "thumbnail").FirstOrDefault()?.Attribute("url")?.Value
        ?? item.Elements(Media + "content").FirstOrDefault(c => ((string?)c.Attribute("medium")) == "image" || ((string?)c.Attribute("type"))?.StartsWith("image/") == true)?.Attribute("url")?.Value
        ?? item.Element(Media + "group")?.Elements(Media + "content").FirstOrDefault()?.Attribute("url")?.Value;

    private static string? FirstImage(string? html)
    {
        if (html == null) return null;
        try { return ImgTag().Match(html.Length > MaxPlainInput ? html[..MaxPlainInput] : html) is { Success: true } m ? WebUtility.HtmlDecode(m.Groups[1].Value) : null; }
        catch (RegexMatchTimeoutException) { return null; }
    }
    private static string? Text(XElement? element) => element?.Value;

    /// <summary>Longest text of one entry that is cleaned up; a summary needs far less, and a hostile feed with thousands
    /// of unclosed &lt;script&gt; tags would otherwise keep the regex busy for minutes.</summary>
    internal const int MaxPlainInput = 64_000;
    /// <summary>HTML or text → plain text: tags removed, entities decoded, white space collapsed. Null when the text
    /// cannot be cleaned in time (the entry then has no summary instead of failing the whole feed).</summary>
    internal static string? Plain(string? html)
    {
        if (string.IsNullOrWhiteSpace(html)) return null;
        if (html.Length > MaxPlainInput) html = html[..MaxPlainInput];
        try
        {
            var text = ScriptOrStyle().Replace(html, " ");
            text = Tag().Replace(text, " ");
            text = WebUtility.HtmlDecode(WebUtility.HtmlDecode(text));
            text = Space().Replace(text, " ").Trim();
            return text.Length == 0 ? null : text;
        }
        catch (RegexMatchTimeoutException) { return null; }
    }
    private static string? Clip(string? text, int max) => text == null ? null : text.Length <= max ? text : text[..(max - 1)].TrimEnd() + "…";

    internal static DateTimeOffset? Date(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || value.Length > 200) return null;
        // RFC 822 starts with a weekday that feeds often get wrong; the date itself is what counts.
        value = WeekdayPrefix().Replace(value.Trim(), "");
        if (DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var parsed)) return parsed;
        // RFC 822 with time zone names ("GMT", "EST", "CEST" …): replace the name by its offset.
        var zones = new Dictionary<string, string> { ["GMT"] = "+0000", ["UT"] = "+0000", ["UTC"] = "+0000", ["EST"] = "-0500", ["EDT"] = "-0400", ["CST"] = "-0600", ["CDT"] = "-0500", ["MST"] = "-0700", ["MDT"] = "-0600", ["PST"] = "-0800", ["PDT"] = "-0700", ["CET"] = "+0100", ["CEST"] = "+0200", ["MEZ"] = "+0100", ["MESZ"] = "+0200" };
        var match = ZoneName().Match(value);
        if (match.Success && zones.TryGetValue(match.Groups[1].Value.ToUpperInvariant(), out var offset)) value = value[..match.Index] + " " + offset;
        var compact = OffsetDigits().Replace(value, m => m.Groups[1].Value + m.Groups[2].Value + ":" + m.Groups[3].Value);
        foreach (var format in new[] { "d MMM yyyy HH:mm:ss zzz", "d MMM yyyy HH:mm zzz", "d MMM yy HH:mm:ss zzz" })
            if (DateTimeOffset.TryParseExact(compact, format, CultureInfo.InvariantCulture, DateTimeStyles.AllowWhiteSpaces, out parsed)) return parsed;
        return DateTimeOffset.TryParse(compact, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out parsed) ? parsed : null;
    }

    public void Dispose() { _public.Dispose(); _local.Dispose(); _images.Dispose(); _gate.Dispose(); _imageGate.Dispose(); }

    [GeneratedRegex("<img[^>]+src\\s*=\\s*[\"']([^\"']+)[\"']", RegexOptions.IgnoreCase, 250)] private static partial Regex ImgTag();
    [GeneratedRegex("<(script|style)[^>]*>.*?</\\1>", RegexOptions.IgnoreCase | RegexOptions.Singleline, 250)] private static partial Regex ScriptOrStyle();
    [GeneratedRegex("<[^>]*>", RegexOptions.None, 250)] private static partial Regex Tag();
    [GeneratedRegex("\\s+", RegexOptions.None, 250)] private static partial Regex Space();
    [GeneratedRegex("\\s([A-Za-z]{2,5})$", RegexOptions.None, 250)] private static partial Regex ZoneName();
    [GeneratedRegex("([+-])(\\d{2})(\\d{2})$", RegexOptions.None, 250)] private static partial Regex OffsetDigits();
    [GeneratedRegex("^[A-Za-z]{2,9},\\s*", RegexOptions.None, 250)] private static partial Regex WeekdayPrefix();
    [GeneratedRegex("&([A-Za-z][A-Za-z0-9]{1,31});", RegexOptions.None, 250)] private static partial Regex NamedEntity();
}

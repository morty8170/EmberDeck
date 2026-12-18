using System;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace EmberDeck.Setup;

/// <summary>One answer of the counting service's community numbers: active installations right now, in the last day, 7 and
/// 30 days, and when the service took that snapshot (UTC). Only installations that agreed to the usage numbers count.</summary>
public sealed class CommunitySnapshot
{
    public CommunitySnapshot(DateTime at, long live, long day, long week, long month) { At = at; Live = live; Day = day; Week = week; Month = month; }
    public DateTime At { get; }
    public long Live { get; }
    public long Day { get; }
    public long Week { get; }
    public long Month { get; }
}

/// <summary>What the community area of the question shows.</summary>
public enum CommunityView { Numbers, Zero, Unavailable }

/// <summary>The smaller second tile: who is online right now (with the pulsing dot), else the last 7 days, else none.</summary>
public enum CommunitySecond { None, Live, Week }

/// <summary>The texts and numbers of the community area for one snapshot and language.</summary>
public sealed class CommunityDisplay
{
    public CommunityView View { get; set; }
    public long Month { get; set; }
    public string MonthLabel { get; set; } = "";
    public string MonthSub { get; set; } = "";
    public CommunitySecond Second { get; set; }
    public long SecondValue { get; set; }
    public string SecondLabel { get; set; } = "";
    /// <summary>The calm line without tiles (nobody counted yet) or the fallback text.</summary>
    public string Message { get; set; } = "";
    /// <summary>The small line under the tiles; empty in the fallback.</summary>
    public string Caption { get; set; } = "";
    /// <summary>Everything in one sentence for screen readers (the area's automation name).</summary>
    public string Summary { get; set; } = "";
}

/// <summary>
/// The community numbers on the setup's question (GET /v1/community of the counting service): aggregates only, fetched
/// without any ID, cookie or version (the User-Agent is the plain product name: nothing read from this PC goes out
/// before the person agrees). The answer is checked strictly – four whole numbers 0…1e9 in the order
/// live ≤ day ≤ week ≤ month and a snapshot time not older than 3 hours – otherwise the page shows the fallback.
/// Pure apart from <see cref="FetchAsync"/>; linked into the tests.
/// </summary>
public static class CommunityStats
{
    public const string Url = "https://emberdeck-stats.emsoc-afcd4d.workers.dev/v1/community";
    /// <summary>The only header the request carries besides the protocol's own.</summary>
    public const string UserAgent = "EmberDeck-Setup";
    public const long Max = 1_000_000_000;
    public const int MaxBytes = 4096;
    public static readonly TimeSpan MaxAge = TimeSpan.FromHours(3);
    /// <summary>A snapshot further in the future than this is not plausible (this PC's clock or the answer is wrong).</summary>
    public static readonly TimeSpan MaxAhead = TimeSpan.FromDays(1);
    public static readonly TimeSpan RequestTimeout = TimeSpan.FromSeconds(6);

    private static readonly string[] AtFormats = { "yyyy-MM-dd'T'HH:mm:ssK", "yyyy-MM-dd'T'HH:mm:ss.FFFFFFFK" };

    /// <summary>The snapshot in <paramref name="json"/>, or null when it is not exactly that shape, out of range, out of
    /// order, stale (older than <see cref="MaxAge"/> at <paramref name="nowUtc"/>) or implausibly far ahead.</summary>
    public static CommunitySnapshot? Parse(string? json, DateTime nowUtc)
    {
        if (json == null || json.Length > MaxBytes) return null;
        string? at = null;
        long? live = null, day = null, week = null, month = null;
        var i = 0;
        SkipSpace(json, ref i);
        if (!Take(json, ref i, '{')) return null;
        while (true)
        {
            SkipSpace(json, ref i);
            var key = ReadString(json, ref i);
            if (key == null) return null;
            SkipSpace(json, ref i);
            if (!Take(json, ref i, ':')) return null;
            SkipSpace(json, ref i);
            switch (key)
            {
                case "at": if (at != null || (at = ReadString(json, ref i)) == null) return null; break;
                case "live": if (live != null || (live = ReadInteger(json, ref i)) == null) return null; break;
                case "day": if (day != null || (day = ReadInteger(json, ref i)) == null) return null; break;
                case "week": if (week != null || (week = ReadInteger(json, ref i)) == null) return null; break;
                case "month": if (month != null || (month = ReadInteger(json, ref i)) == null) return null; break;
                // A later service may add plain values; nothing nested.
                default: if (!SkipValue(json, ref i)) return null; break;
            }
            SkipSpace(json, ref i);
            if (Take(json, ref i, ',')) continue;
            if (Take(json, ref i, '}')) break;
            return null;
        }
        SkipSpace(json, ref i);
        if (i != json.Length || at == null || live == null || day == null || week == null || month == null) return null;
        if (!(live <= day && day <= week && week <= month)) return null;
        if (!DateTimeOffset.TryParseExact(at, AtFormats, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var when)) return null;
        var age = DateTime.SpecifyKind(nowUtc, DateTimeKind.Utc) - when.UtcDateTime;
        if (age > MaxAge || age < -MaxAhead) return null;
        return new CommunitySnapshot(when.UtcDateTime, live.Value, day.Value, week.Value, month.Value);
    }

    private static void SkipSpace(string s, ref int i) { while (i < s.Length && s[i] is ' ' or '\t' or '\r' or '\n') i++; }
    private static bool Take(string s, ref int i, char c) { if (i < s.Length && s[i] == c) { i++; return true; } return false; }

    /// <summary>A short string without escapes or control characters (keys and the timestamp need none).</summary>
    private static string? ReadString(string s, ref int i)
    {
        if (!Take(s, ref i, '"')) return null;
        var start = i;
        while (i < s.Length && s[i] != '"')
        {
            if (s[i] == '\\' || s[i] < ' ' || i - start >= 64) return null;
            i++;
        }
        if (i >= s.Length) return null;
        var value = s.Substring(start, i - start);
        i++;
        return value;
    }

    /// <summary>A whole number 0…<see cref="Max"/>: digits only, no sign, fraction, exponent or leading zero.</summary>
    private static long? ReadInteger(string s, ref int i)
    {
        var start = i;
        while (i < s.Length && s[i] is >= '0' and <= '9') { i++; if (i - start > 10) return null; }
        var length = i - start;
        if (length == 0 || (length > 1 && s[start] == '0')) return null;
        var value = long.Parse(s.Substring(start, length), NumberStyles.None, CultureInfo.InvariantCulture);
        return value <= Max ? value : null;
    }

    private static bool SkipValue(string s, ref int i)
    {
        if (i < s.Length && s[i] == '"') return ReadString(s, ref i) != null;
        if (i < s.Length && s[i] is >= '0' and <= '9') return ReadInteger(s, ref i) != null;
        foreach (var word in new[] { "true", "false", "null" })
            if (string.CompareOrdinal(s, i, word, 0, word.Length) == 0) { i += word.Length; return true; }
        return false;
    }

    /// <summary>What to show for a snapshot (null: the fallback).</summary>
    public static CommunityDisplay Decide(CommunitySnapshot? snapshot, bool english)
    {
        if (snapshot == null)
        {
            var unavailable = T(english, "Die Community-Zahlen sind gerade nicht erreichbar.", "The community numbers can't be reached right now.");
            return new CommunityDisplay { View = CommunityView.Unavailable, Message = unavailable, Summary = unavailable };
        }
        var caption = T(english, "Gezählt werden nur Installationen, die Nutzungszahlen senden.", "Only installations that send usage numbers are counted.");
        if (snapshot.Month == 0)
        {
            var zero = T(english, "Noch zählt niemand mit – du kannst eine der Ersten sein.", "Nobody is counted yet – you could be one of the first.");
            return new CommunityDisplay { View = CommunityView.Zero, Message = zero, Caption = caption, Summary = zero + " " + caption };
        }
        var display = new CommunityDisplay
        {
            View = CommunityView.Numbers,
            Month = snapshot.Month,
            MonthLabel = snapshot.Month == 1 ? T(english, "aktive Installation", "active installation") : T(english, "aktive Installationen", "active installations"),
            MonthSub = T(english, "in den letzten 30 Tagen", "in the last 30 days"),
            Caption = caption,
        };
        if (snapshot.Live > 0) { display.Second = CommunitySecond.Live; display.SecondValue = snapshot.Live; display.SecondLabel = T(english, "gerade online", "online right now"); }
        else if (snapshot.Week > 0) { display.Second = CommunitySecond.Week; display.SecondValue = snapshot.Week; display.SecondLabel = T(english, "in den letzten 7 Tagen", "in the last 7 days"); }
        display.Summary = $"{FormatNumber(display.Month, english)} {display.MonthLabel} {display.MonthSub}"
            + (display.Second == CommunitySecond.None ? "" : $", {FormatNumber(display.SecondValue, english)} {display.SecondLabel}") + ". " + caption;
        return display;
    }

    private static string T(bool english, string german, string englishText) => english ? englishText : german;

    /// <summary>Thousands separators as the language writes them: 1.284 (German), 1,284 (English); the same on every PC.</summary>
    public static string FormatNumber(long value, bool english)
    {
        var format = new NumberFormatInfo { NumberGroupSeparator = english ? "," : ".", NumberDecimalSeparator = english ? "." : ",", NumberGroupSizes = new[] { 3 }, NumberDecimalDigits = 0, NegativeSign = "-" };
        return value.ToString("N0", format);
    }

    /// <summary>
    /// GET <paramref name="url"/> once: no cookies, no redirects, the system proxy as it is, at most <see cref="MaxBytes"/>
    /// bytes and <see cref="RequestTimeout"/> for the whole answer, only the User-Agent header. Null on any failure
    /// (offline, 404, 5xx, too large, too slow, invalid, stale); never throws, so the page simply shows the fallback.
    /// </summary>
    public static Task<CommunitySnapshot?> FetchAsync(Uri url, Func<DateTime> utcNow, CancellationToken token, HttpMessageHandler? handler = null) =>
        FetchAsync(url, utcNow, token, handler, SetupLog.Current, RequestTimeout);

    internal static async Task<CommunitySnapshot?> FetchAsync(Uri url, Func<DateTime> utcNow, CancellationToken token, HttpMessageHandler? handler, SetupLog log, TimeSpan timeout)
    {
        try
        {
            // TLS: with the system default Windows decides (TLS 1.3 where it can, at least 1.2 on every supported Windows);
            // only an explicit older list gets TLS 1.2 added, as for the setup's downloads.
            if (ServicePointManager.SecurityProtocol != SecurityProtocolType.SystemDefault) ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            // The whole answer is read inside SendAsync (ResponseContentRead), so the timeout covers the body too: on .NET
            // Framework a body stream ignores cancellation once reading started, and a server stalling mid-body would keep
            // the skeleton up until the socket's own read timeout. More than MaxBytes is refused while reading.
            using var http = new HttpClient(handler ?? new HttpClientHandler { UseCookies = false, AllowAutoRedirect = false }, disposeHandler: true)
            {
                Timeout = timeout,
                MaxResponseContentBufferSize = MaxBytes,
            };
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.TryAddWithoutValidation("User-Agent", UserAgent);
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseContentRead, token).ConfigureAwait(false);
            if (response.StatusCode != HttpStatusCode.OK) return null;
            var body = await response.Content.ReadAsByteArrayAsync().ConfigureAwait(false);
            if (body.Length > MaxBytes) return null;
            return Parse(new UTF8Encoding(false, true).GetString(body), utcNow());
        }
        // Offline, refused, timed out, too large, cut off or not text: the fallback ("nicht erreichbar"); only the error
        // type is logged.
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or IOException or InvalidOperationException or ArgumentException or WebException or NotSupportedException)
        {
            log.Write("community-stats", ex);
            return null;
        }
    }
}

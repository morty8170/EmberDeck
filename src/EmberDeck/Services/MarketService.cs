using System.Globalization;
using System.Net;
using System.Net.Http;

namespace EmberDeck.Services;

/// <summary>
/// Prices for the "Kurse" widget, only for watching (no trading of any kind).
/// Crypto: CoinGecko (works without a key with a small shared limit; a free "Demo" key from coingecko.com gives a
/// stable one). Shares, ETFs and indices: Twelve Data with the person's own free key (personal use, US markets on the
/// free plan; other exchanges as the plan allows). Prices are cached; a crypto list costs one request, charts for 30
/// days or a year one request per coin, cached for an hour or more. Every answer carries its source and time.
/// </summary>
public sealed class MarketService : IDisposable
{
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(12));
    private readonly Dictionary<string, (DateTimeOffset At, JsonNode Data)> _cache = [];
    private DateTimeOffset _coinGeckoPause, _twelvePause;
    private static readonly string[] Currencies = ["EUR", "USD", "GBP", "CHF"];

    public static object Status() => new { coingecko = CredentialStore.HasOwn("coingecko-key"), twelvedata = CredentialStore.HasOwn("twelvedata-key") };

    /// <summary>"Speichern und prüfen" for a market key: the format, then one free request with exactly this key
    /// (CoinGecko "ping"; Twelve Data "api_usage", which uses no credits and tells today's usage). Only a key the
    /// provider accepts is stored. No message, log entry or answer contains the key.</summary>
    public async Task<object> SaveKeyAsync(string service, string key)
    {
        if (service is not ("coingecko" or "twelvedata")) throw new InvalidDataException("Unbekannte Integration.");
        key = key.Trim();
        if (key.Length is < 16 or > 128 || !key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_')) throw new InvalidDataException("Der Schlüssel hat ein unerwartetes Format.");
        object check;
        try { check = service == "coingecko" ? await CheckCoinGeckoAsync(key) : await CheckTwelveDataAsync(key); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        { throw new InvalidDataException($"Schlüssel nicht gespeichert: {ServiceErrors.Describe(ex, service == "coingecko" ? "CoinGecko" : "Twelve Data")}"); }
        CredentialStore.Write(service + "-key", key);
        // A pause from the free shared limit does not apply to the new key.
        if (service == "coingecko") _coinGeckoPause = default; else _twelvePause = default;
        return check;
    }

    private async Task<object> CheckCoinGeckoAsync(string key)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.coingecko.com/api/v3/ping");
        request.Headers.TryAddWithoutValidation("x-cg-demo-api-key", key);
        using var response = await _http.SendAsync(request);
        if (response.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            throw new InvalidDataException("CoinGecko lehnt diesen Schlüssel ab. Er wurde nicht gespeichert.");
        if (!response.IsSuccessStatusCode) throw new HttpRequestException(null, null, response.StatusCode);
        return new { service = "coingecko" };
    }

    private async Task<object> CheckTwelveDataAsync(string key)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.twelvedata.com/api_usage");
        request.Headers.TryAddWithoutValidation("Authorization", "apikey " + key);
        using var response = await _http.SendAsync(request);
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) throw new InvalidDataException("Twelve Data lehnt diesen Schlüssel ab. Er wurde nicht gespeichert.");
        if (!response.IsSuccessStatusCode) throw new HttpRequestException(null, null, response.StatusCode);
        // Twelve Data answers a refused key with status 200 and its own code in the body.
        var data = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 100_000));
        var code = Number(data?["code"]);
        if (code is 401 or 403) throw new InvalidDataException("Twelve Data lehnt diesen Schlüssel ab. Er wurde nicht gespeichert.");
        if (code == 429) throw new HttpRequestException(null, null, HttpStatusCode.TooManyRequests);
        if (data?["status"] is JsonValue status && status.TryGetValue<string>(out var text) && text == "error") throw new InvalidDataException("Twelve Data hat den Schlüssel nicht bestätigt. Er wurde nicht gespeichert.");
        var used = Number(data?["daily_usage"]); var limit = Number(data?["plan_daily_limit"]);
        return new { service = "twelvedata", used = used is { } u ? (int)u : (int?)null, limit = limit is > 0 ? (int)limit.Value : (int?)null };
    }

    public async Task<object> SearchAsync(string kind, string query)
    {
        query = query.Trim();
        if (query.Length is 0 or > 40) return new { items = Array.Empty<object>() };
        try
        {
            if (kind == "crypto")
            {
                var data = await CoinGeckoAsync("search?query=" + Uri.EscapeDataString(query), TimeSpan.FromHours(6));
                var coins = data?["coins"]?.AsArray().Take(12).Select(c => new { kind = "crypto", symbol = c?["id"]?.GetValue<string>() ?? "", name = $"{c?["name"]} ({c?["symbol"]?.ToString().ToUpperInvariant()})", detail = c?["market_cap_rank"] is JsonValue rank ? "#" + rank : null })
                    .Where(c => c.symbol.Length > 0).ToArray() ?? [];
                return new { items = coins };
            }
            if (TwelveKey() is not { } key) return new { items = Array.Empty<object>(), error = "Für Aktien, ETFs und Indizes einen kostenlosen Twelve-Data-Schlüssel unter Einstellungen → Integrationen hinterlegen." };
            var found = await TwelveAsync("symbol_search?outputsize=12&symbol=" + Uri.EscapeDataString(query), key, TimeSpan.FromHours(6));
            var items = found?["data"]?.AsArray().Take(12).Select(s => new
            {
                kind = "stock",
                symbol = s?["symbol"]?.GetValue<string>() is { } symbol && s["mic_code"]?.GetValue<string>() is { } mic && s["country"]?.GetValue<string>() != "United States" ? $"{symbol}:{mic}" : s?["symbol"]?.GetValue<string>() ?? "",
                name = s?["instrument_name"]?.GetValue<string>() ?? "",
                detail = string.Join(" · ", new[] { s?["exchange"]?.GetValue<string>(), s?["instrument_type"]?.GetValue<string>(), s?["currency"]?.GetValue<string>() }.Where(x => !string.IsNullOrEmpty(x))),
            }).Where(s => s.symbol.Length is > 0 and <= 40).ToArray() ?? [];
            return new { items };
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException or InvalidOperationException)
        { return new { items = Array.Empty<object>(), error = Describe(ex, kind == "crypto" ? "CoinGecko" : "Twelve Data") }; }
    }

    /// <summary>Current price, change over the chosen range and a small chart per symbol.</summary>
    public async Task<object> QuotesAsync(JsonNode args)
    {
        var currency = args["currency"]?.GetValue<string>() is { } c && Currencies.Contains(c) ? c : "EUR";
        var range = args["range"]?.GetValue<string>() is "1d" or "30d" or "1y" ? args["range"]!.GetValue<string>() : "7d";
        // Previews while someone types in the symbol search: prices only, no extra history requests (free limits).
        var charts = args["charts"]?.GetValue<bool>() != false;
        var symbols = (args["symbols"]?.AsArray() ?? []).Take(24).Select(s => (Kind: s?["kind"]?.GetValue<string>() ?? "", Symbol: s?["symbol"]?.GetValue<string>() ?? ""))
            .Where(s => s.Symbol.Length is > 0 and <= 40 && s.Symbol.All(ch => char.IsAsciiLetterOrDigit(ch) || ch is '.' or '-' or '^' or '=' or ':' or '/' or '_')).ToList();
        var quotes = new List<object>(); var errors = new List<string>();
        lock (_cache) _staleAt = null;
        var coins = symbols.Where(s => s.Kind == "crypto").Select(s => s.Symbol.ToLowerInvariant()).Distinct().ToList();
        if (coins.Count > 0)
            try { quotes.AddRange(await CryptoAsync(coins, currency, charts ? range : "1d")); }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException or InvalidOperationException) { errors.Add(Describe(ex, "CoinGecko")); }
        var stocks = symbols.Where(s => s.Kind == "stock").Select(s => s.Symbol).Distinct().ToList();
        object? usage = null;
        if (stocks.Count > 0)
        {
            if (TwelveKey() is not { } key) errors.Add("Aktien brauchen einen Twelve-Data-Schlüssel (Einstellungen → Integrationen).");
            else
            {
                try { quotes.AddRange(await StocksAsync(stocks, key, range, charts)); }
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException or InvalidOperationException) { errors.Add(Describe(ex, "Twelve Data")); }
                usage = await UsageAsync(key);
            }
        }
        long? stale; lock (_cache) stale = _staleAt?.ToUnixTimeMilliseconds();
        return new { quotes, errors, usage, stale, at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
    }

    private async Task<List<object>> CryptoAsync(List<string> ids, string currency, string range)
    {
        var keyed = CredentialStore.HasOwn("coingecko-key");
        // Without a key CoinGecko shares a small limit between everybody: ask at most every 15 minutes.
        var fresh = keyed ? TimeSpan.FromMinutes(5) : TimeSpan.FromMinutes(15);
        var vs = currency.ToLowerInvariant();
        var markets = await CoinGeckoAsync($"coins/markets?vs_currency={vs}&ids={string.Join(',', ids.Select(Uri.EscapeDataString))}&sparkline=true&price_change_percentage=24h,7d,30d,1y", fresh);
        var result = new List<object>();
        foreach (var coin in markets?.AsArray() ?? [])
        {
            var id = coin?["id"]?.GetValue<string>(); if (id == null) continue;
            var price = Number(coin?["current_price"]);
            double[] chart = coin?["sparkline_in_7d"]?["price"]?.AsArray().Select(p => Number(p) ?? double.NaN).Where(double.IsFinite).ToArray() ?? [];
            if (range == "1d") chart = chart.TakeLast(25).ToArray();
            if (range is "30d" or "1y")
                try
                {
                    var days = range == "30d" ? 30 : 365;
                    var history = await CoinGeckoAsync($"coins/{Uri.EscapeDataString(id)}/market_chart?vs_currency={vs}&days={days}" + (days > 90 ? "&interval=daily" : ""), range == "30d" ? TimeSpan.FromHours(1) : TimeSpan.FromHours(6));
                    chart = history?["prices"]?.AsArray().Select(p => Number(p?[1]) ?? double.NaN).Where(double.IsFinite).ToArray() ?? chart;
                }
                // Without the history the chart would silently show 7 days for "30 days" or "1 year": leave it out.
                catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException) { chart = []; }
            var change = Number(coin?[range switch { "1d" => "price_change_percentage_24h_in_currency", "30d" => "price_change_percentage_30d_in_currency", "1y" => "price_change_percentage_1y_in_currency", _ => "price_change_percentage_7d_in_currency" }]);
            result.Add(new
            {
                kind = "crypto", symbol = id, name = coin?["name"]?.GetValue<string>(), ticker = coin?["symbol"]?.GetValue<string>()?.ToUpperInvariant(),
                price, currency, changePercent = change, chart = Downsample(chart, 60), updated = Date(coin?["last_updated"]), source = "CoinGecko", delayed = false, marketOpen = (bool?)null,
            });
        }
        return result;
    }

    private async Task<List<object>> StocksAsync(List<string> symbols, string key, string range, bool charts = true)
    {
        // Free plan: 8 credits per minute, 800 a day; quotes for 15 minutes, charts longer. "SAP:XETR" = symbol on an
        // exchange (MIC); those are asked one by one, plain (US) symbols together.
        static string Query(string symbol) => symbol.Split(':') is [var s, var mic] ? $"symbol={Uri.EscapeDataString(s)}&mic_code={Uri.EscapeDataString(mic)}" : "symbol=" + Uri.EscapeDataString(symbol);
        // While the exchange is closed (night, weekend) prices do not change: quotes and charts are asked for far less
        // often then, which keeps several shares within the free daily credits.
        // Quotes are kept per symbol, so the symbol search preview, the settings and every widget share them and only the
        // symbols without a fresh quote are asked for (each symbol costs a credit).
        var plain = symbols.Where(s => !s.Contains(':')).ToList();
        var known = new Dictionary<string, JsonNode?>();
        foreach (var s in plain) if (Cached("td:q:" + s, QuoteFresh(Closed(s))) is { } hit) known[s] = hit;
        var missing = plain.Where(s => !known.ContainsKey(s)).ToList();
        if (missing.Count > 0)
        {
            var batch = await TwelveAsync("quote?symbol=" + string.Join(',', missing.Select(Uri.EscapeDataString)), key, QuoteFresh(missing.All(Closed)));
            foreach (var s in missing)
            {
                var q = missing.Count == 1 ? batch : batch?[s];
                known[s] = q;
                if (q != null && q["status"]?.GetValue<string>() != "error") Store("td:q:" + s, q);
            }
        }
        var result = new List<object>();
        foreach (var symbol in symbols)
        {
            var q = symbol.Contains(':') ? await TwelveAsync("quote?" + Query(symbol), key, QuoteFresh(Closed(symbol))) : known.GetValueOrDefault(symbol);
            if (q?["is_market_open"] is JsonValue open && open.TryGetValue<bool>(out var isOpen)) lock (_open) _open[symbol] = isOpen;
            if (q == null || q["status"]?.GetValue<string>() == "error") { result.Add(new { kind = "stock", symbol, error = q?["message"]?.GetValue<string>() is { } m && m.Length < 160 ? m : "Kein Kurs" }); continue; }
            var (interval, size, ttl) = range switch { "1d" => ("15min", 32, TimeSpan.FromMinutes(30)), "30d" => ("1day", 30, TimeSpan.FromHours(6)), "1y" => ("1week", 52, TimeSpan.FromHours(24)), _ => ("1h", 40, TimeSpan.FromHours(1)) };
            double[] chart = [];
            if (charts) try
            {
                var series = await TwelveAsync($"time_series?{Query(symbol)}&interval={interval}&outputsize={size}", key, ChartFresh(ttl, Closed(symbol)));
                chart = series?["values"]?.AsArray().Select(v => Number(v?["close"]) ?? double.NaN).Where(double.IsFinite).Reverse().ToArray() ?? [];
            }
            // The quote is shown without its chart (the free plan's per-minute limit, a time-out).
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException) { Log.Swallow("markets-chart", ex); }
            double? change = range == "1d" ? Number(q["percent_change"]) : Change(chart) ?? Number(q["percent_change"]);
            result.Add(new
            {
                kind = "stock", symbol, name = q["name"]?.GetValue<string>(), ticker = q["symbol"]?.GetValue<string>(), price = Number(q["close"]), currency = q["currency"]?.GetValue<string>(),
                changePercent = change, chart, updated = q["last_quote_at"] is JsonValue at && at.TryGetValue<long>(out var unix) ? unix * 1000 : Date(q["datetime"]),
                source = "Twelve Data", delayed = false, marketOpen = q["is_market_open"]?.GetValue<bool>(), exchange = q["exchange"]?.GetValue<string>(),
            });
        }
        return result;
    }

    private async Task<JsonNode?> CoinGeckoAsync(string path, TimeSpan fresh)
    {
        if (Cached("cg:" + path, fresh) is { } hit) return hit;
        if (DateTimeOffset.UtcNow < _coinGeckoPause) return Stale("cg:" + path) ?? throw new InvalidDataException("Limit erreicht, kurze Pause.");
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.coingecko.com/api/v3/" + path);
        if (CredentialStore.Read("coingecko-key") is { } key) request.Headers.TryAddWithoutValidation("x-cg-demo-api-key", key);
        HttpResponseMessage sent;
        try { sent = await _http.SendAsync(request); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { if (Stale("cg:" + path) is { } old) return old; throw; }
        using var response = sent;
        if (response.StatusCode == HttpStatusCode.TooManyRequests) { _coinGeckoPause = DateTimeOffset.UtcNow.AddMinutes(2); return Stale("cg:" + path) ?? throw new InvalidDataException("Limit erreicht, kurze Pause."); }
        if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
            throw new InvalidDataException(CredentialStore.HasOwn("coingecko-key") ? "CoinGecko lehnt den Schlüssel ab." : "CoinGecko lehnt den kostenlosen Zugang gerade ab.");
        if ((int)response.StatusCode >= 500 && Stale("cg:" + path) is { } kept) return kept;
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"Fehler {(int)response.StatusCode}");
        var data = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 3_000_000));
        Store("cg:" + path, data);
        return data;
    }

    private async Task<JsonNode?> TwelveAsync(string path, string key, TimeSpan fresh)
    {
        if (Cached("td:" + path, fresh) is { } hit) return hit;
        if (DateTimeOffset.UtcNow < _twelvePause) return Stale("td:" + path) ?? throw new InvalidDataException("Limit erreicht, kurze Pause.");
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://api.twelvedata.com/" + path);
        request.Headers.TryAddWithoutValidation("Authorization", "apikey " + key);
        HttpResponseMessage sent;
        try { sent = await _http.SendAsync(request); }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { if (Stale("td:" + path) is { } old) return old; throw; }
        using var response = sent;
        if ((int)response.StatusCode >= 500) { if (Stale("td:" + path) is { } kept) return kept; throw new HttpRequestException($"Fehler {(int)response.StatusCode}"); }
        var data = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 3_000_000));
        var code = data?["code"]?.GetValue<int>();
        if (code == 429 || response.StatusCode == HttpStatusCode.TooManyRequests) { _twelvePause = DateTimeOffset.UtcNow.AddMinutes(1); return Stale("td:" + path) ?? throw new InvalidDataException("Limit des kostenlosen Plans erreicht, gleich wieder."); }
        if (code is 401 or 403) throw new InvalidDataException(code == 401 ? "Twelve Data lehnt den Schlüssel ab." : "Dieser Wert ist im kostenlosen Plan nicht enthalten.");
        if (!response.IsSuccessStatusCode) throw new HttpRequestException($"Fehler {(int)response.StatusCode}");
        Store("td:" + path, data);
        return data;
    }

    private readonly Dictionary<string, bool> _open = [];
    private bool Closed(string symbol) { lock (_open) return _open.TryGetValue(symbol, out var open) && !open; }
    /// <summary>Quotes: 15 minutes while the exchange is open (or unknown), an hour while it is closed.</summary>
    internal static TimeSpan QuoteFresh(bool closed) => closed ? TimeSpan.FromHours(1) : TimeSpan.FromMinutes(15);
    /// <summary>Charts: their own time while open, at least three hours while closed (the chart cannot change).</summary>
    internal static TimeSpan ChartFresh(TimeSpan open, bool closed) => closed && open < TimeSpan.FromHours(3) ? TimeSpan.FromHours(3) : open;

    /// <summary>Today's used and allowed Twelve Data credits (api_usage), asked at most every 30 minutes; null when
    /// Twelve Data does not say (then nothing is shown).</summary>
    private async Task<object?> UsageAsync(string key)
    {
        try
        {
            var data = await TwelveAsync("api_usage", key, TimeSpan.FromMinutes(30));
            return Number(data?["daily_usage"]) is { } used && Number(data?["plan_daily_limit"]) is { } limit && limit > 0 ? new { used = (int)used, limit = (int)limit } : null;
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException or JsonException or InvalidOperationException) { return null; }
    }

    /// <summary>The change over the chart, or null when it cannot be computed (fewer than two values, a first value of 0).</summary>
    internal static double? Change(double[] chart) => chart.Length >= 2 && chart[0] != 0 && (chart[^1] - chart[0]) / chart[0] * 100 is var pct && double.IsFinite(pct) ? pct : null;

    // When a provider fails (time-out, network, server error, limit) the last values come back and the answer says from
    // when they are (stale), instead of every price disappearing.
    private DateTimeOffset? _staleAt;
    private JsonNode? Stale(string key)
    {
        lock (_cache)
        {
            if (!_cache.TryGetValue(key, out var hit)) return null;
            if (_staleAt == null || hit.At < _staleAt) _staleAt = hit.At;
            return hit.Data.DeepClone();
        }
    }

    private JsonNode? Cached(string key, TimeSpan fresh) { lock (_cache) return _cache.TryGetValue(key, out var hit) && (fresh == TimeSpan.MaxValue || DateTimeOffset.UtcNow - hit.At < fresh) ? hit.Data.DeepClone() : null; }
    private void Store(string key, JsonNode? data) { if (data == null) return; lock (_cache) { if (_cache.Count > 300) _cache.Clear(); _cache[key] = (DateTimeOffset.UtcNow, data.DeepClone()); } }
    private static string? TwelveKey() => CredentialStore.Read("twelvedata-key");

    internal static double? Number(JsonNode? node)
    {
        if (node is not JsonValue value) return null;
        if (value.TryGetValue<double>(out var d) && double.IsFinite(d)) return d;
        return value.TryGetValue<string>(out var s) && double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d) && double.IsFinite(d) ? d : null;
    }
    private static long? Date(JsonNode? node) => node?.GetValue<string>() is { } text && DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date) ? date.ToUnixTimeMilliseconds() : null;
    internal static double[] Downsample(double[] values, int max)
    {
        if (values.Length <= max) return values;
        var step = (double)(values.Length - 1) / (max - 1);
        return Enumerable.Range(0, max).Select(i => values[(int)Math.Round(i * step)]).ToArray();
    }
    /// <summary>The provider's own texts (limits, keys) keep "CoinGecko: …" in front; network reasons name it themselves.</summary>
    private static string Describe(Exception ex, string service) =>
        ex is InvalidDataException || (ex is HttpRequestException h && h.Message.StartsWith("Fehler", StringComparison.Ordinal))
            ? service + ": " + ServiceErrors.Describe(ex, service) : ServiceErrors.Describe(ex, service);

    public void Dispose() => _http.Dispose();
}

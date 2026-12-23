using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// Optional GitHub integration for any public repository (and private ones with an own token): stars, forks, watchers,
/// release downloads, open issues and pull requests, recent commits and GitHub Actions runs; issue lists, templates and
/// creating issues. Without a token GitHub allows 60 requests per hour for this PC, so answers are cached per refresh
/// interval and every request is conditional (ETag; unchanged answers come back as 304). History that GitHub does not
/// keep (downloads per day) is collected locally from the first refresh on; star history can be rebuilt from the
/// stargazer dates for repositories up to 3,000 stars. Writing (a new issue) only happens after the person confirmed a
/// preview in EmberDeck and only with a token; without one, GitHub's own form opens prefilled in the browser.
/// </summary>
public sealed partial class GitHubService : IDisposable
{
    private const string Api = "https://api.github.com/";
    private readonly HttpClient _http = SafeHttp.Create(publicOnly: true, TimeSpan.FromSeconds(15));
    private readonly Dictionary<string, (string? ETag, JsonNode? Body, DateTimeOffset At, string? Link)> _cache = [];
    private readonly Dictionary<string, (DateTimeOffset At, JsonNode Summary)> _summaries = [];
    // Avatars: a failed one is only remembered for ten minutes, then asked for again.
    private readonly Dictionary<string, (string? Data, DateTimeOffset At)> _avatars = [];
    // GitHub's secondary limits (403/429 with Retry-After): until then the cache answers.
    private DateTimeOffset _pauseUntil;
    private readonly string _historyPath = AppPaths.FilePath("github-history.json");
    private readonly SemaphoreSlim _gate = new(3, 3);
    private JsonObject? _history;
    private int? _limit, _remaining; private long? _reset;
    private string? _login;

    public GitHubService() => _http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");

    private static string? Token() => CredentialStore.Read("github-token");

    /// <summary>The stored token GitHub answered with 401 (expired, revoked), until it accepts it again or a new one is
    /// saved: it is still stored, but nobody is signed in with it.</summary>
    private volatile string? _refused;
    private void Judge(string? token, HttpResponseMessage response)
    {
        if (token == null) return;
        if (response.StatusCode == HttpStatusCode.Unauthorized) { _refused = token; _login = null; }
        // Only a successful answer (also "not modified") proves it works again; a limit (403, 429) says nothing about it.
        else if ((int)response.StatusCode < 400) _refused = null;
    }

    public object RateStatus()
    {
        var token = Token();
        var rejected = token != null && token == _refused;
        return new { authenticated = token != null && !rejected, rejected, login = _login, limit = _limit, remaining = _remaining, reset = _reset };
    }

    /// <summary>Stores or removes the token after checking it with GitHub (GET /user).</summary>
    public async Task<object> SetTokenAsync(string? token)
    {
        if (string.IsNullOrWhiteSpace(token)) { CredentialStore.Delete("github-token"); _login = null; Forget(); return RateStatus(); }
        token = token.Trim();
        if (token.Length is < 20 or > 255 || token.Any(char.IsWhiteSpace)) throw new InvalidDataException("Das sieht nicht wie ein GitHub-Token aus.");
        using var request = new HttpRequestMessage(HttpMethod.Get, Api + "user");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        request.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
        using var response = await _http.SendAsync(request);
        if (response.StatusCode == HttpStatusCode.Unauthorized) throw new InvalidDataException("GitHub lehnt das Token ab (abgelaufen oder falsch).");
        if (!response.IsSuccessStatusCode) throw new InvalidDataException($"GitHub antwortet mit Fehler {(int)response.StatusCode}.");
        _login = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 200_000))?["login"]?.GetValue<string>();
        CredentialStore.Write("github-token", token);
        _refused = null;
        Rate(response);
        Forget();
        return RateStatus();
    }
    private void Forget() { lock (_cache) _cache.Clear(); lock (_summaries) _summaries.Clear(); }

    public async Task<object> CheckAsync(string repo)
    {
        if (!ValidRepo(repo)) return new { ok = false, error = "Bitte als Besitzer/Name eingeben." };
        try
        {
            var data = await GetAsync($"repos/{repo}", TimeSpan.FromMinutes(5));
            return new { ok = true, fullName = data.Body?["full_name"]?.GetValue<string>() ?? repo };
        }
        catch (Exception ex) when (ex is InvalidDataException or HttpRequestException or TaskCanceledException or JsonException) { return new { ok = false, error = Describe(ex) }; }
    }

    /// <summary>Summaries for the widget; each repository at most once per refresh interval (at least 5 minutes, more
    /// without a token when many repositories share the hourly limit).</summary>
    public async Task<object> ReposAsync(JsonNode args)
    {
        var repos = (args["repos"]?.AsArray() ?? []).Select(r => r?.GetValue<string>() ?? "").Where(ValidRepo).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();
        var minutes = Math.Clamp(args["refresh"]?.GetValue<double>() ?? 15, 5, 1440);
        if (Token() == null) minutes = Math.Max(minutes, Math.Ceiling(repos.Count * 5 * 60 / 45.0));
        var summaries = await Task.WhenAll(repos.Select(async repo =>
        {
            lock (_summaries) if (_summaries.TryGetValue(repo.ToLowerInvariant(), out var hit) && DateTimeOffset.UtcNow - hit.At < TimeSpan.FromMinutes(minutes) && args["force"]?.GetValue<bool>() != true) return hit.Summary.DeepClone();
            await _gate.WaitAsync();
            try
            {
                var summary = await SummaryAsync(repo);
                lock (_summaries) _summaries[repo.ToLowerInvariant()] = (DateTimeOffset.UtcNow, summary.DeepClone());
                return summary;
            }
            catch (Exception ex) when (ex is InvalidDataException or HttpRequestException or TaskCanceledException or JsonException
                or InvalidOperationException or FormatException or ArgumentException or KeyNotFoundException)
            {
                lock (_summaries) if (_summaries.TryGetValue(repo.ToLowerInvariant(), out var old)) { var stale = old.Summary.DeepClone(); stale["error"] = Describe(ex); stale["stale"] = true; return stale; }
                return JsonOptions.Node(new { repo, ok = false, error = Describe(ex) });
            }
            finally { _gate.Release(); }
        }));
        return new { repos = summaries, rate = RateStatus(), at = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
    }

    private async Task<JsonNode> SummaryAsync(string repo)
    {
        var info = (await GetAsync($"repos/{repo}", TimeSpan.FromMinutes(2))).Body ?? throw new InvalidDataException("Repository nicht gefunden.");
        var fullName = info["full_name"]?.GetValue<string>() ?? repo;
        var releases = (await GetAsync($"repos/{fullName}/releases?per_page=30", TimeSpan.FromMinutes(2))).Body?.AsArray() ?? [];
        var pulls = await GetAsync($"repos/{fullName}/pulls?state=open&per_page=1", TimeSpan.FromMinutes(2));
        var openPulls = LastPage(pulls.Link) ?? pulls.Body?.AsArray().Count ?? 0;
        JsonArray runs = [];
        try { runs = (await GetAsync($"repos/{fullName}/actions/runs?per_page=10&exclude_pull_requests=true", TimeSpan.FromMinutes(2))).Body?["workflow_runs"]?.AsArray() ?? []; }
        catch (InvalidDataException) { /* optional part (no Actions, an empty repository, the hourly limit): the card shows the rest */ }
        JsonArray commits = [];
        try { commits = (await GetAsync($"repos/{fullName}/commits?per_page=5", TimeSpan.FromMinutes(2))).Body?.AsArray() ?? []; }
        catch (InvalidDataException) { /* optional part, as above */ }
        var published = releases.Where(r => r?["draft"]?.GetValue<bool>() != true).ToList();
        long Downloads(JsonNode? release) => release?["assets"]?.AsArray().Sum(a => a?["download_count"]?.GetValue<long>() ?? 0) ?? 0;
        var latest = published.FirstOrDefault(r => r?["prerelease"]?.GetValue<bool>() != true) ?? published.FirstOrDefault();
        var total = published.Sum(Downloads);
        var stars = info["stargazers_count"]?.GetValue<long>() ?? 0;
        var forks = info["forks_count"]?.GetValue<long>() ?? 0;
        var openTotal = info["open_issues_count"]?.GetValue<long>() ?? 0;
        var history = Record(fullName, stars, forks, total);
        var avatar = await AvatarAsync(info["owner"]?["avatar_url"]?.GetValue<string>());
        var lastRun = runs.FirstOrDefault();
        return JsonOptions.Node(new
        {
            repo = fullName, ok = true, name = info["name"]?.GetValue<string>(), description = Clip(info["description"]?.GetValue<string>(), 200), url = info["html_url"]?.GetValue<string>(),
            avatar, stars, forks, watchers = info["subscribers_count"]?.GetValue<long>() ?? 0, openIssues = Math.Max(0, openTotal - openPulls), openPulls,
            archived = info["archived"]?.GetValue<bool>() == true, isPrivate = info["private"]?.GetValue<bool>() == true, pushedAt = Time(info["pushed_at"]),
            release = latest == null ? null : new { tag = latest["tag_name"]?.GetValue<string>(), name = Clip(latest["name"]?.GetValue<string>(), 80), date = Time(latest["published_at"]), url = latest["html_url"]?.GetValue<string>(), downloads = Downloads(latest), prerelease = latest["prerelease"]?.GetValue<bool>() == true },
            releases = published.Take(8).Select(r => new { tag = r?["tag_name"]?.GetValue<string>(), date = Time(r?["published_at"]), downloads = Downloads(r) }),
            downloadsTotal = total,
            // Only the 30 newest releases are read: with that many the sum leaves out older versions.
            downloadsPartial = releases.Count >= 30,
            actions = lastRun == null ? null : new { name = Clip(lastRun["name"]?.GetValue<string>(), 60), status = lastRun["status"]?.GetValue<string>(), conclusion = lastRun["conclusion"]?.GetValue<string>(), branch = lastRun["head_branch"]?.GetValue<string>(), at = Time(lastRun["created_at"]), url = lastRun["html_url"]?.GetValue<string>() },
            runs = new
            {
                success = runs.Count(r => r?["conclusion"]?.GetValue<string>() == "success"),
                failure = runs.Count(r => r?["conclusion"]?.GetValue<string>() is "failure" or "timed_out" or "startup_failure"),
                running = runs.Count(r => r?["status"]?.GetValue<string>() is "in_progress" or "queued" or "waiting" or "pending"),
            },
            commits = commits.Take(5).Select(c => new { sha = c?["sha"]?.GetValue<string>()?[..7], message = Clip(c?["commit"]?["message"]?.GetValue<string>()?.Split('\n')[0], 100), author = c?["author"]?["login"]?.GetValue<string>() ?? c?["commit"]?["author"]?["name"]?.GetValue<string>(), date = Time(c?["commit"]?["author"]?["date"]), url = c?["html_url"]?.GetValue<string>() }),
            history,
            fetchedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
        });
    }

    /// <summary>Lists for the detail view: open issues, open pull requests (with the checks of their newest commit),
    /// workflow runs, releases with downloads per file, issue templates, and the person's own issues (token).</summary>
    public async Task<object> DetailsAsync(string repo, string part)
    {
        if (!ValidRepo(repo)) throw new InvalidDataException("Ungültiges Repository.");
        await _gate.WaitAsync();
        try
        {
            switch (part)
            {
                case "issues":
                    {
                        var list = (await GetAsync($"repos/{repo}/issues?state=open&per_page=30&sort=updated", TimeSpan.FromMinutes(5))).Body?.AsArray() ?? [];
                        return new { items = list.Where(i => i?["pull_request"] == null).Take(25).Select(Issue) };
                    }
                case "mine":
                    {
                        if (Token() == null) return new { items = Array.Empty<object>(), error = "Dafür ein GitHub-Token hinterlegen." };
                        _login ??= (await GetAsync("user", TimeSpan.FromHours(1))).Body?["login"]?.GetValue<string>();
                        if (_login == null) return new { items = Array.Empty<object>() };
                        var list = (await GetAsync($"repos/{repo}/issues?state=all&creator={Uri.EscapeDataString(_login)}&per_page=30&sort=updated", TimeSpan.FromMinutes(5))).Body?.AsArray() ?? [];
                        return new { items = list.Take(25).Select(Issue) };
                    }
                case "pulls":
                    {
                        var list = (await GetAsync($"repos/{repo}/pulls?state=open&per_page=20&sort=updated&direction=desc", TimeSpan.FromMinutes(5))).Body?.AsArray() ?? [];
                        var items = new List<object>();
                        foreach (var pr in list.Take(12))
                        {
                            string? checks = null;
                            var sha = pr?["head"]?["sha"]?.GetValue<string>();
                            if (sha != null && items.Count < 6)
                                try
                                {
                                    var runs = (await GetAsync($"repos/{repo}/commits/{sha}/check-runs?per_page=30", TimeSpan.FromMinutes(5))).Body?["check_runs"]?.AsArray() ?? [];
                                    checks = runs.Count == 0 ? null : runs.Any(r => r?["conclusion"]?.GetValue<string>() is "failure" or "timed_out" or "action_required") ? "failure"
                                        : runs.Any(r => r?["status"]?.GetValue<string>() != "completed") ? "running" : "success";
                                }
                                catch (InvalidDataException) { /* the pull request is listed without its check state */ }
                            items.Add(new { number = pr?["number"]?.GetValue<int>(), title = Clip(pr?["title"]?.GetValue<string>(), 140), author = pr?["user"]?["login"]?.GetValue<string>(), draft = pr?["draft"]?.GetValue<bool>() == true, date = Time(pr?["updated_at"]), url = pr?["html_url"]?.GetValue<string>(), checks });
                        }
                        return new { items };
                    }
                case "runs":
                    {
                        var list = (await GetAsync($"repos/{repo}/actions/runs?per_page=20", TimeSpan.FromMinutes(3))).Body?["workflow_runs"]?.AsArray() ?? [];
                        return new { items = list.Take(20).Select(r => new { name = Clip(r?["name"]?.GetValue<string>(), 60), title = Clip(r?["display_title"]?.GetValue<string>(), 120), status = r?["status"]?.GetValue<string>(), conclusion = r?["conclusion"]?.GetValue<string>(), branch = r?["head_branch"]?.GetValue<string>(), evt = r?["event"]?.GetValue<string>(), number = r?["run_number"]?.GetValue<int>(), at = Time(r?["created_at"]), url = r?["html_url"]?.GetValue<string>() }) };
                    }
                case "releases":
                    {
                        var list = (await GetAsync($"repos/{repo}/releases?per_page=30", TimeSpan.FromMinutes(5))).Body?.AsArray() ?? [];
                        return new { items = list.Where(r => r?["draft"]?.GetValue<bool>() != true).Take(20).Select(r => new { tag = r?["tag_name"]?.GetValue<string>(), name = Clip(r?["name"]?.GetValue<string>(), 80), date = Time(r?["published_at"]), prerelease = r?["prerelease"]?.GetValue<bool>() == true, url = r?["html_url"]?.GetValue<string>(), assets = r?["assets"]?.AsArray().Take(20).Select(a => new { name = Clip(a?["name"]?.GetValue<string>(), 80), downloads = a?["download_count"]?.GetValue<long>() ?? 0 }) }) };
                    }
                case "templates": return new { items = await TemplatesAsync(repo) };
                default: throw new InvalidDataException("Unbekannte Ansicht.");
            }
        }
        finally { _gate.Release(); }
    }

    private static object Issue(JsonNode? i) => new
    {
        number = i?["number"]?.GetValue<int>(), title = Clip(i?["title"]?.GetValue<string>(), 140), state = i?["state"]?.GetValue<string>(), author = i?["user"]?["login"]?.GetValue<string>(),
        labels = i?["labels"]?.AsArray().Take(4).Select(l => Clip(l?["name"]?.GetValue<string>(), 30)), comments = i?["comments"]?.GetValue<int>() ?? 0, date = Time(i?["updated_at"]), url = i?["html_url"]?.GetValue<string>(),
    };

    /// <summary>Issue templates of .github/ISSUE_TEMPLATE: file, name, description, title prefix and labels (forms and
    /// Markdown templates). Only top-level keys are read; the form itself stays on GitHub.</summary>
    private async Task<List<object>> TemplatesAsync(string repo)
    {
        var result = new List<object>();
        JsonArray files;
        try { files = (await GetAsync($"repos/{repo}/contents/.github/ISSUE_TEMPLATE", TimeSpan.FromHours(6))).Body?.AsArray() ?? []; }
        catch (InvalidDataException) { return result; }
        foreach (var file in files.Take(12))
        {
            var name = file?["name"]?.GetValue<string>() ?? "";
            var download = file?["download_url"]?.GetValue<string>();
            if (!Regex.IsMatch(name, @"\.(ya?ml|md)$", RegexOptions.IgnoreCase) || name.StartsWith("config.", StringComparison.OrdinalIgnoreCase) || download == null) continue;
            if (!Uri.TryCreate(download, UriKind.Absolute, out var uri) || uri.Host != "raw.githubusercontent.com") continue;
            try
            {
                using var response = await _http.GetAsync(uri);
                if (!response.IsSuccessStatusCode) continue;
                var text = System.Text.Encoding.UTF8.GetString(await SafeHttp.ReadLimitedAsync(response.Content, 200_000));
                var meta = TemplateMeta(text, name.EndsWith(".md", StringComparison.OrdinalIgnoreCase));
                result.Add(new { file = name, name = meta.Name ?? Path.GetFileNameWithoutExtension(name), description = meta.About, title = meta.Title, labels = meta.Labels, body = meta.Body, form = !name.EndsWith(".md", StringComparison.OrdinalIgnoreCase) });
            }
            // That template is not offered; the plain issue form and the other templates stay.
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or InvalidDataException) { Log.Swallow("github-template", ex); }
        }
        return result;
    }

    /// <summary>Top-level fields of an issue template: YAML form (name/description/title/labels) or Markdown with front
    /// matter (name/about/title/labels) and its body text.</summary>
    internal static (string? Name, string? About, string? Title, string[] Labels, string? Body) TemplateMeta(string text, bool markdown)
    {
        string head = text, body = "";
        if (markdown)
        {
            var match = Regex.Match(text, @"^---\s*\r?\n(.*?)\r?\n---\s*\r?\n?(.*)$", RegexOptions.Singleline);
            if (match.Success) { head = match.Groups[1].Value; body = match.Groups[2].Value.Trim(); } else { head = ""; body = text.Trim(); }
        }
        string? Field(string key)
        {
            var m = Regex.Match(head, $@"^{key}\s*:\s*(.*)$", RegexOptions.Multiline);
            if (!m.Success) return null;
            var value = m.Groups[1].Value.Trim();
            if (value.Length >= 2 && (value[0] == '"' || value[0] == '\'') && value[^1] == value[0]) value = value[1..^1];
            return value.Length == 0 || value is "|" or ">" ? null : Clip(value, 200);
        }
        var labels = Field("labels") is { } raw ? raw.Trim('[', ']').Split(',').Select(l => l.Trim().Trim('"', '\'')).Where(l => l.Length is > 0 and <= 50).Take(10).ToArray() : [];
        return (Field("name"), Field("about") ?? Field("description"), Field("title"), labels, markdown ? Clip(body, 4000) : null);
    }

    /// <summary>GitHub's own "new issue" form, prefilled (works without a token; the person submits it there).</summary>
    /// <param name="fields">Issue forms: values for fields by their id (GitHub fills them in from the address).</param>
    public static string IssueUrl(string repo, string title, string body, string? template, string[]? labels, IReadOnlyDictionary<string, string>? fields = null)
    {
        if (!ValidRepo(repo)) throw new InvalidDataException("Ungültiges Repository.");
        var query = new List<string> { "title=" + Uri.EscapeDataString(Clip(title, 250) ?? "") };
        if (!string.IsNullOrWhiteSpace(body)) query.Add("body=" + Uri.EscapeDataString(Clip(body, 6000)!));
        if (template != null && Regex.IsMatch(template, @"^[\w.\- ]{1,80}\.(ya?ml|md)$")) query.Add("template=" + Uri.EscapeDataString(template));
        if (labels is { Length: > 0 }) query.Add("labels=" + Uri.EscapeDataString(string.Join(',', labels.Take(5))));
        foreach (var (key, value) in fields ?? new Dictionary<string, string>())
            if (Regex.IsMatch(key, "^[a-z][a-z0-9_-]{0,30}$") && key is not ("title" or "body" or "template" or "labels" or "assignees") && !string.IsNullOrWhiteSpace(value))
                query.Add(key + "=" + Uri.EscapeDataString(Clip(value, 3000)!));
        var url = $"https://github.com/{repo}/issues/new?{string.Join('&', query)}";
        return url.Length <= 8000 ? url : throw new InvalidDataException("Der Text ist zu lang für die Übergabe an GitHub. Bitte kürzen.");
    }

    /// <summary>Creates an issue with the token. Called only after the person confirmed the preview in the dashboard.</summary>
    public async Task<object> CreateIssueAsync(string repo, string title, string body, string[]? labels)
    {
        if (!ValidRepo(repo)) throw new InvalidDataException("Ungültiges Repository.");
        if (Token() is not { } token) throw new InvalidDataException("Zum direkten Anlegen ein GitHub-Token mit Issue-Rechten hinterlegen.");
        title = title.Trim();
        if (title.Length is < 3 or > 256) throw new InvalidDataException("Der Titel braucht 3 bis 256 Zeichen.");
        if (body.Length > 60_000) throw new InvalidDataException("Die Beschreibung ist zu lang.");
        using var request = new HttpRequestMessage(HttpMethod.Post, Api + $"repos/{repo}/issues")
        {
            Content = new StringContent(JsonSerializer.Serialize(new { title, body, labels = labels?.Where(l => l.Length is > 0 and <= 50).Take(5).ToArray() }), System.Text.Encoding.UTF8, "application/json"),
        };
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        request.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
        using var response = await _http.SendAsync(request);
        Rate(response);
        Judge(token, response);
        var data = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 500_000));
        if (response.StatusCode == HttpStatusCode.Unauthorized) throw new InvalidDataException("GitHub lehnt das Token ab (abgelaufen oder falsch).");
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.NotFound) throw new InvalidDataException("Das Token darf in diesem Repository keine Issues anlegen.");
        if (response.StatusCode == HttpStatusCode.UnprocessableEntity) throw new InvalidDataException("GitHub hat die Angaben abgelehnt (z. B. unbekannte Labels).");
        if (!response.IsSuccessStatusCode) throw new InvalidDataException($"GitHub antwortet mit Fehler {(int)response.StatusCode}.");
        lock (_cache) foreach (var key in _cache.Keys.Where(k => k.Contains($"repos/{repo}/issues", StringComparison.OrdinalIgnoreCase)).ToList()) _cache.Remove(key);
        return new { number = data?["number"]?.GetValue<int>(), url = data?["html_url"]?.GetValue<string>() };
    }

    /// <summary>Rebuilds the daily star count from the stargazer dates (repositories up to 3,000 stars, 100 per request);
    /// larger ones keep the locally collected history.</summary>
    public async Task<object> StarHistoryAsync(string repo)
    {
        if (!ValidRepo(repo)) throw new InvalidDataException("Ungültiges Repository.");
        var info = (await GetAsync($"repos/{repo}", TimeSpan.FromMinutes(5))).Body;
        var stars = info?["stargazers_count"]?.GetValue<long>() ?? 0;
        if (stars > 3000) return new { complete = false, reason = "Zu viele Sterne für den vollständigen Verlauf; EmberDeck sammelt ihn ab jetzt selbst." };
        if (_remaining is { } left && Token() == null && left < Math.Ceiling(stars / 100.0) + 5) return new { complete = false, reason = "Nicht genug freie GitHub-Abfragen in dieser Stunde. Später erneut oder mit Token." };
        var dates = new List<DateTimeOffset>();
        for (var page = 1; page <= Math.Min(30, Math.Ceiling(stars / 100.0)); page++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, Api + $"repos/{repo}/stargazers?per_page=100&page={page}");
            request.Headers.Accept.Clear(); request.Headers.Accept.ParseAdd("application/vnd.github.star+json");
            if (Token() is { } token) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            using var response = await _http.SendAsync(request);
            Rate(response);
            if (!response.IsSuccessStatusCode) break;
            var list = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 2_000_000))?.AsArray() ?? [];
            dates.AddRange(list.Select(s => s?["starred_at"]?.GetValue<string>()).OfType<string>().Select(s => DateTimeOffset.Parse(s, System.Globalization.CultureInfo.InvariantCulture)));
            if (list.Count < 100) break;
        }
        var points = dates.OrderBy(d => d).GroupBy(d => d.ToString("yyyy-MM-dd")).Aggregate((Total: 0, List: new List<object>()), (acc, day) => { var total = acc.Total + day.Count(); acc.List.Add(new { date = day.Key, stars = total }); return (total, acc.List); }).List;
        return new { complete = dates.Count >= stars - 1, points };
    }

    /* ---------------- local history ---------------- */
    private JsonObject History()
    {
        if (_history != null) return _history;
        // A damaged file falls back to the copy kept at the last write.
        foreach (var file in new[] { _historyPath, _historyPath + ".bak" })
        {
            try { _history = File.Exists(file) ? JsonNode.Parse(File.ReadAllText(file)) as JsonObject : null; }
            catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException) { Log.Error("github-history", ex); }
            if (_history != null) break;
        }
        return _history ??= [];
    }
    /// <summary>Today's numbers of a repository into the local history (one entry per day, at most three years).</summary>
    private readonly Lock _historyLock = new();
    internal int HistoryWrites { get; private set; }
    internal object Record(string repo, long stars, long forks, long downloads)
    {
        lock (_historyLock)
        {
            var all = History();
            var key = repo.ToLowerInvariant();
            if (all[key] is not JsonObject entry) { entry = new JsonObject { ["since"] = DateTimeOffset.Now.ToString("yyyy-MM-dd"), ["days"] = new JsonObject() }; all[key] = entry; }
            var days = entry["days"] as JsonObject ?? [];
            var today = new JsonObject { ["s"] = stars, ["f"] = forks, ["d"] = downloads };
            var changed = days[DateTimeOffset.Now.ToString("yyyy-MM-dd")]?.ToJsonString() != today.ToJsonString();
            days[DateTimeOffset.Now.ToString("yyyy-MM-dd")] = today;
            foreach (var old in days.Select(d => d.Key).Order().SkipLast(1100).ToList()) { days.Remove(old); changed = true; }
            entry["days"] = days;
            // Written only when today's numbers changed, completely (temporary file) and with the previous file kept as .bak.
            if (changed)
                try { AtomicFile.WriteAllText(_historyPath, all.ToJsonString(), _historyPath + ".bak"); HistoryWrites++; }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("github-history", ex); }
            return new { since = entry["since"]?.GetValue<string>(), points = days.Select(d => new { date = d.Key, stars = d.Value?["s"]?.GetValue<long>(), downloads = d.Value?["d"]?.GetValue<long>() }).ToArray() };
        }
    }

    /* ---------------- requests ---------------- */
    private async Task<(JsonNode? Body, string? Link)> GetAsync(string path, TimeSpan fresh)
    {
        (string? ETag, JsonNode? Body, DateTimeOffset At, string? Link) known;
        lock (_cache) _cache.TryGetValue(path, out known);
        if (known.Body != null && DateTimeOffset.UtcNow - known.At < fresh) return (known.Body.DeepClone(), known.Link);
        // Almost out of requests: keep what is known instead of failing.
        if (DateTimeOffset.UtcNow < _pauseUntil) return known.Body != null ? (known.Body.DeepClone(), known.Link) : throw new InvalidDataException(PauseMessage(_pauseUntil));
        if (_remaining is <= 2 && _reset is { } reset && DateTimeOffset.FromUnixTimeSeconds(reset) > DateTimeOffset.UtcNow)
            return known.Body != null ? (known.Body.DeepClone(), known.Link) : throw new InvalidDataException("GitHub-Limit für diese Stunde erreicht.");
        using var request = new HttpRequestMessage(HttpMethod.Get, Api + path);
        request.Headers.TryAddWithoutValidation("X-GitHub-Api-Version", "2022-11-28");
        var token = Token();
        if (token != null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        if (known.ETag != null && known.Body != null) request.Headers.TryAddWithoutValidation("If-None-Match", known.ETag);
        using var response = await _http.SendAsync(request);
        Rate(response);
        Judge(token, response);
        if (response.StatusCode == HttpStatusCode.NotModified && known.Body != null)
        {
            lock (_cache) _cache[path] = (known.ETag, known.Body, DateTimeOffset.UtcNow, known.Link);
            return (known.Body.DeepClone(), known.Link);
        }
        if (response.StatusCode == HttpStatusCode.NotFound) throw new InvalidDataException("Nicht gefunden (privat oder falsch geschrieben).");
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests && _remaining == 0) throw new InvalidDataException("GitHub-Limit für diese Stunde erreicht.");
        if (response.StatusCode is HttpStatusCode.Forbidden or HttpStatusCode.TooManyRequests && response.Headers.RetryAfter is { } retry)
        {
            _pauseUntil = DateTimeOffset.UtcNow + SecondaryPause(retry, DateTimeOffset.UtcNow);
            if (known.Body != null) return (known.Body.DeepClone(), known.Link);
            throw new InvalidDataException(PauseMessage(_pauseUntil));
        }
        if (response.StatusCode == HttpStatusCode.Unauthorized) throw new InvalidDataException("GitHub lehnt das Token ab (abgelaufen oder falsch).");
        if (!response.IsSuccessStatusCode) throw new InvalidDataException($"GitHub antwortet mit Fehler {(int)response.StatusCode}.");
        var body = JsonNode.Parse(await SafeHttp.ReadLimitedAsync(response.Content, 3_000_000));
        var link = response.Headers.TryGetValues("Link", out var links) ? string.Join(',', links) : null;
        lock (_cache) { if (_cache.Count > 400) _cache.Clear(); _cache[path] = (response.Headers.ETag?.ToString(), body?.DeepClone(), DateTimeOffset.UtcNow, link); }
        return (body, link);
    }

    /// <summary>How long GitHub wants a pause (Retry-After in seconds or as a date), at least 5 s, at most an hour.</summary>
    internal static TimeSpan SecondaryPause(RetryConditionHeaderValue retry, DateTimeOffset now)
    {
        var wait = retry.Delta ?? (retry.Date is { } date ? date - now : TimeSpan.FromMinutes(1));
        return wait < TimeSpan.FromSeconds(5) ? TimeSpan.FromSeconds(5) : wait > TimeSpan.FromHours(1) ? TimeSpan.FromHours(1) : wait;
    }
    internal static string PauseMessage(DateTimeOffset until) => $"GitHub bittet um eine Pause bis {until.ToLocalTime():HH:mm} Uhr.";

    private void Rate(HttpResponseMessage response)
    {
        static int? Header(HttpResponseMessage r, string name) => r.Headers.TryGetValues(name, out var v) && int.TryParse(v.FirstOrDefault(), out var n) ? n : null;
        _limit = Header(response, "x-ratelimit-limit") ?? _limit;
        _remaining = Header(response, "x-ratelimit-remaining") ?? _remaining;
        if (response.Headers.TryGetValues("x-ratelimit-reset", out var reset) && long.TryParse(reset.FirstOrDefault(), out var r)) _reset = r;
    }

    private async Task<string?> AvatarAsync(string? url)
    {
        if (url == null) return null;
        lock (_avatars) if (_avatars.TryGetValue(url, out var known) && (known.Data != null || DateTimeOffset.UtcNow - known.At < TimeSpan.FromMinutes(10))) return known.Data;
        var data = Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Host.EndsWith("githubusercontent.com", StringComparison.OrdinalIgnoreCase) ? await SafeHttp.ThumbnailAsync(_http, url + (url.Contains('?') ? "&" : "?") + "s=96", 96) : null;
        lock (_avatars) { if (_avatars.Count > 200) _avatars.Clear(); _avatars[url] = (data, DateTimeOffset.UtcNow); }
        return data;
    }

    /// <summary>Number of the last page in a Link header (rel="last"), i.e. the item count with per_page=1.</summary>
    internal static int? LastPage(string? link) => link != null && LastPageRegex().Match(link) is { Success: true } m && int.TryParse(m.Groups[1].Value, out var n) ? n : null;
    internal static bool ValidRepo(string repo) => RepoRegex().IsMatch(repo) && !repo.EndsWith(".git", StringComparison.OrdinalIgnoreCase) && !repo.Contains("..", StringComparison.Ordinal);
    private static long? Time(JsonNode? node) => node?.GetValue<string>() is { } text && DateTimeOffset.TryParse(text, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal, out var date) ? date.ToUnixTimeMilliseconds() : null;
    private static string? Clip(string? text, int max) => text == null ? null : text.Length <= max ? text : text[..(max - 1)] + "…";
    /// <summary>An answer of an unexpected shape (wrong JSON types) fails for that repository only.</summary>
    private static string Describe(Exception ex) => ex is InvalidOperationException or FormatException or ArgumentException or KeyNotFoundException
        ? "Antwort von GitHub ist unerwartet." : ServiceErrors.Describe(ex, "GitHub");

    public void Dispose() { _http.Dispose(); _gate.Dispose(); }

    [GeneratedRegex(@"[?&]page=(\d+)[^>]*>;\s*rel=""last""")] private static partial Regex LastPageRegex();
    [GeneratedRegex(@"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100}$")] private static partial Regex RepoRegex();
}

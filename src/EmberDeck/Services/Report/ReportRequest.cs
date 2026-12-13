using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Report;

/// <summary>
/// What the interface sends with report.prepare (ReportRequest in src/ui/src/report/types.ts), checked on arrival:
/// only known areas, frequencies and sources; an error key only in the shape of EmberDeck's own keys; the person's
/// texts cut to length and without control or formatting characters; the interface's breadcrumbs only with own
/// identifiers and short tokens (anything else is dropped, at most 50). The texts are redacted later (ReportRedactor).
/// </summary>
internal sealed partial record ReportRequest(
    string? Category, string? Frequency, string Source, string? ErrorKey,
    string What, string Expected, string Steps, IReadOnlyList<Breadcrumb> UiBreadcrumbs)
{
    public const int WhatMax = 200, TextMax = 1000, BreadcrumbMax = 50;
    public static readonly string[] Frequencies = ["always", "sometimes", "once"];
    public static readonly string[] Sources = ["panel", "quick", "toast", "unclean"];

    /// <summary>The quick report (tray, "Diagnosebericht speichern"): no area, no texts.</summary>
    public static ReportRequest Quick { get; } = new(null, null, "quick", null, "", "", "", []);

    /// <summary>Reads the command's arguments; wrong types are an invalid request (<see cref="Arg"/>), unknown values
    /// are dropped.</summary>
    public static ReportRequest Read(JsonNode? args)
    {
        var fields = args as JsonObject ?? new JsonObject();
        var frequency = Arg.OptStr(fields, "frequency");
        var source = Arg.OptStr(fields, "source");
        var errorKey = Arg.OptStr(fields, "errorKey");
        return new ReportRequest(
            ReportCategories.Known(Arg.OptStr(fields, "category")),
            frequency != null && Array.IndexOf(Frequencies, frequency) >= 0 ? frequency : null,
            source != null && Array.IndexOf(Sources, source) >= 0 ? source : "panel",
            errorKey != null && ErrorKeyPattern().IsMatch(errorKey) ? errorKey : null,
            CleanText(Arg.OptStr(fields, "what"), WhatMax),
            CleanText(Arg.OptStr(fields, "expected"), TextMax),
            CleanText(Arg.OptStr(fields, "steps"), TextMax),
            ReadBreadcrumbs(fields["breadcrumbs"]));
    }

    /// <summary>The interface's breadcrumbs that pass the check (at: Unix ms, area/key: own identifiers, value: a short
    /// token), the newest 50.</summary>
    internal static IReadOnlyList<Breadcrumb> ReadBreadcrumbs(JsonNode? node)
    {
        if (node is not JsonArray items) return [];
        var kept = new List<Breadcrumb>();
        foreach (var item in items)
        {
            if (item is not JsonObject crumb) continue;
            var at = crumb["at"] is not JsonValue time ? double.NaN
                : time.TryGetValue<double>(out var ms) && double.IsFinite(ms) ? ms
                : time.TryGetValue<long>(out var whole) ? whole
                : double.NaN;
            var area = Text(crumb["area"]);
            var key = Text(crumb["key"]);
            var value = crumb["value"] is null ? null : Text(crumb["value"]);
            // A value that is present but no string (a number, an object) fails the check like a wrong token.
            if (crumb["value"] is not null && value == null) continue;
            if (double.IsNaN(at) || at < 1_500_000_000_000 || at > 4_000_000_000_000) continue;
            if (area == null || key == null || !CrumbId().IsMatch(area) || !CrumbId().IsMatch(key)) continue;
            if (value != null && !CrumbValue().IsMatch(value)) continue;
            kept.Add(new Breadcrumb(DateTimeOffset.FromUnixTimeMilliseconds((long)at), area, key, string.IsNullOrEmpty(value) ? null : value));
        }
        return kept.Count > BreadcrumbMax ? kept.GetRange(kept.Count - BreadcrumbMax, BreadcrumbMax) : kept;
    }

    private static string? Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    /// <summary>One line of the person's own words: line breaks become " / ", control and formatting characters
    /// (including direction overrides and zero-width characters) go, runs of spaces become one, at most
    /// <paramref name="max"/> characters (never cutting a character in two).</summary>
    internal static string CleanText(string? text, int max)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var lines = text.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n', '\r', (char)0x2028, (char)0x2029);
        var builder = new StringBuilder(Math.Min(text.Length, max + 16));
        foreach (var line in lines)
        {
            var part = new StringBuilder(line.Length);
            foreach (var c in line)
            {
                var category = char.GetUnicodeCategory(c);
                if (category is UnicodeCategory.Control or UnicodeCategory.Format or UnicodeCategory.LineSeparator or UnicodeCategory.ParagraphSeparator) { part.Append(' '); continue; }
                if (category == UnicodeCategory.SpaceSeparator) { part.Append(' '); continue; }
                part.Append(c);
            }
            var cleaned = Spaces().Replace(part.ToString(), " ").Trim();
            if (cleaned.Length == 0) continue;
            if (builder.Length > 0) builder.Append(" / ");
            builder.Append(cleaned);
            if (builder.Length >= max) break;
        }
        var result = builder.ToString();
        if (result.Length <= max) return result;
        var cut = max;
        if (char.IsHighSurrogate(result[cut - 1])) cut--;
        return result[..cut].TrimEnd();
    }

    [GeneratedRegex(@"^[a-z0-9][a-z0-9.\-]{0,59}$", RegexOptions.CultureInvariant)]
    internal static partial Regex ErrorKeyPattern();
    [GeneratedRegex(@"^[a-z0-9][a-z0-9.\-]{0,39}$", RegexOptions.CultureInvariant)]
    internal static partial Regex CrumbId();
    [GeneratedRegex(@"^[A-Za-z0-9._\-]{0,40}$", RegexOptions.CultureInvariant)]
    internal static partial Regex CrumbValue();
    [GeneratedRegex(@" {2,}", RegexOptions.CultureInvariant)]
    private static partial Regex Spaces();
}

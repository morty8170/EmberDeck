namespace EmberDeck.Services.Report;

/// <summary>
/// Known causes as data (ProblemRuleSet): each rule looks at the report's facts and, when it matches, names the cause
/// and the fix. The facts are the diagnostic report (DiagnosticReport.Build: app, system, webview, monitors, sensors,
/// media, integrations, profile, security, log …), "context" (crash, processFailures, hangs, perf), "checks"
/// (CategoryChecks) and "user" (category, frequency, source, errorKey). A rule over a missing fact does not match.
/// </summary>
internal static class ProblemRules
{
    /// <summary>Matching rules for the facts, most certain first. A category puts its own rules first, then the general
    /// rules (Smart App Control, crashes), which always apply; rules of other areas are left out. Without a category, or
    /// with "other", every rule may match. Never throws: a rule that fails on odd facts is skipped.</summary>
    public static IReadOnlyList<Finding> Evaluate(JsonObject facts, string? category)
    {
        var area = ReportCategories.Known(category);
        var everything = area is null or ReportCategories.Other;
        var hits = new List<(int Group, int Rank, int Order, ProblemRule Rule)>();
        for (var order = 0; order < ProblemRuleSet.All.Length; order++)
        {
            var rule = ProblemRuleSet.All[order];
            var group = everything || (area != null && rule.Areas.Contains(area)) ? 0 : rule.General ? 1 : -1;
            if (group < 0 || !Matches(rule, facts)) continue;
            hits.Add((group, Array.IndexOf(Certainty.All, rule.Confidence), order, rule));
        }
        return hits.OrderBy(h => h.Group).ThenBy(h => h.Rank).ThenBy(h => h.Order).Select(h => ToFinding(h.Rule)).ToArray();
    }

    private static bool Matches(ProblemRule rule, JsonObject facts)
    {
        try { return rule.When(facts); }
        // A rule must not take the report down; it is skipped (its facts had an unexpected shape).
        catch (Exception ex) when (ex is not OutOfMemoryException) { return false; }
    }

    /// <summary>The finding in the current interface language.</summary>
    internal static Finding ToFinding(ProblemRule rule) =>
        new(rule.Id, rule.Confidence, rule.Title.Local, rule.Explanation.Local, rule.Fix.Local, rule.Action, rule.Docs);
}

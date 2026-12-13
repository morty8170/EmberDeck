namespace EmberDeck.Services.Report;

/// <summary>Known causes as data: each rule looks at the report's facts and, when it matches, names the cause and the
/// fix. CONTRACT STUB (owned by the rules stream): keep the public signatures.</summary>
internal static class ProblemRules
{
    /// <summary>Matching rules for the facts (see ProblemReport for their shape), most certain first. A category puts its
    /// own rules first; general rules (Smart App Control, crashes) always apply.</summary>
    public static IReadOnlyList<Finding> Evaluate(JsonObject facts, string? category) => [];
}

/// <summary>The extra checks one area runs (1-3 s, each with a time limit).
/// CONTRACT STUB (owned by the rules stream): keep the public signatures.</summary>
internal static class CategoryChecks
{
    /// <summary>Results as fixed fields (states, counts, codes), merged into the facts as "checks".</summary>
    public static Task<JsonObject> RunAsync(string? category, JsonObject facts, CancellationToken cancel) => Task.FromResult(new JsonObject());
}

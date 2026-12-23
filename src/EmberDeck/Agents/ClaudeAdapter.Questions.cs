using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>
/// Claude's multiple-choice questions (the AskUserQuestion tool) on the panel: the request card shows every question
/// with all its options, and the choice made there goes back to Claude as documented in the hooks reference
/// (https://code.claude.com/docs/en/hooks, "Tools that require user interaction"): "allow" together with an
/// updatedInput that echoes the original input and adds "answers", a map from question text to the chosen label
/// (several labels joined with ", "). Only own sessions and confirmed external ones reach this (the same channels,
/// owner checks and time limits as approvals). Without an answer the fallback stays the same as for approvals:
/// headless sessions get "deny", terminal and external sessions no decision, so Claude asks in its own dialog. A
/// custom answer ("Other") is not offered on the panel; it stays in the terminal.
/// </summary>
public sealed partial class ClaudeAdapter
{
    internal const string QuestionTool = "AskUserQuestion";
    /// <summary>Generous caps (the documentation names 1-4 questions with 2-4 options each); a larger input is not
    /// taken over.</summary>
    internal const int MaxQuestions = 8, MaxOptions = 16, MaxQuestionText = 4000, MaxLabel = 1000;
    internal sealed record ClaudeQuestion(string Text, string[] Labels, bool MultiSelect);

    /// <summary>The questions of an AskUserQuestion input, or null when they cannot be shown and answered unambiguously
    /// (missing or empty texts, no options, a label twice, two questions with the same text).</summary>
    internal static ClaudeQuestion[]? Questions(JsonNode? toolInput)
    {
        static string Text(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
        if (toolInput is not JsonObject input || input["questions"] is not JsonArray list || list.Count is 0 or > MaxQuestions) return null;
        var questions = new List<ClaudeQuestion>();
        foreach (var item in list)
        {
            if (item is not JsonObject question || Text(question["question"]) is not { Length: > 0 and <= MaxQuestionText } text) return null;
            if (question["options"] is not JsonArray options || options.Count is 0 or > MaxOptions) return null;
            var labels = new List<string>();
            foreach (var option in options)
            {
                if (option is not JsonObject entry || Text(entry["label"]) is not { Length: > 0 and <= MaxLabel } label || labels.Contains(label)) return null;
                labels.Add(label);
            }
            var multi = question["multiSelect"] is JsonValue flag && flag.TryGetValue<bool>(out var on) && on;
            if (questions.Any(q => q.Text == text)) return null;
            questions.Add(new(text, [.. labels], multi));
        }
        return [.. questions];
    }

    /// <summary>The input Claude gets back for the person's choice: the original input unchanged plus "answers". Null
    /// when the selections (one list of labels per question, in the order of the questions) do not fit: an unknown
    /// label, nothing chosen, or several labels for a single-choice question.</summary>
    internal static JsonObject? UpdatedInput(JsonNode? toolInput, JsonNode? selections)
    {
        var questions = Questions(toolInput);
        if (questions == null || selections is not JsonArray chosen || chosen.Count != questions.Length) return null;
        var answers = new JsonObject();
        for (var i = 0; i < questions.Length; i++)
        {
            if (chosen[i] is not JsonArray picked || picked.Count == 0) return null;
            var labels = new List<string>();
            foreach (var label in picked)
            {
                if (label is not JsonValue value || !value.TryGetValue<string>(out var text) || !questions[i].Labels.Contains(text) || labels.Contains(text)) return null;
                labels.Add(text);
            }
            if (!questions[i].MultiSelect && labels.Count != 1) return null;
            // In the order Claude offered them, as the terminal would report them.
            answers[questions[i].Text] = string.Join(", ", questions[i].Labels.Where(labels.Contains));
        }
        var updated = (JsonObject)toolInput!.DeepClone();
        updated["answers"] = answers;
        return updated;
    }

    /// <summary>The panel's choices for a question: answer, and otherwise "decline" where there is no terminal
    /// (headless) or "terminal" (no decision: Claude asks in the terminal or IDE).</summary>
    internal static string[] QuestionChoices(bool headless) => headless ? ["answer", "decline"] : ["answer", "terminal"];

    /// <summary>Whether a reply to a question card can be delivered: anything but "answer", or an answer whose
    /// selections fit. Checked before the broker gives the card up, so a wrong selection keeps it open.</summary>
    internal static bool QuestionAccepts(JsonNode? toolInput, JsonNode response) =>
        !(response["choice"] is JsonValue choice && choice.TryGetValue<string>(out var text) && text == "answer") || UpdatedInput(toolInput, response["selections"]) != null;

    /// <summary>What the hook writes to Claude for the person's reply to a question card.</summary>
    internal static string QuestionReply(string kind, JsonNode? toolInput, JsonNode response, bool headless)
    {
        var choice = response["choice"] is JsonValue value && value.TryGetValue<string>(out var text) ? text : "";
        if (choice == "answer" && UpdatedInput(toolInput, response["selections"]) is { } updated) return QuestionAnswer(kind, updated);
        if (choice == "decline") return QuestionDeclined(kind);
        // "terminal" (and anything unexpected): the same fallback as without an answer.
        return FallbackAnswer(kind, headless);
    }

    internal static string QuestionAnswer(string kind, JsonObject updatedInput) => (kind == "PreToolUse"
        ? new JsonObject { ["hookSpecificOutput"] = new JsonObject { ["hookEventName"] = "PreToolUse", ["permissionDecision"] = "allow", ["permissionDecisionReason"] = Loc.T("In EmberDeck beantwortet.", "Answered in EmberDeck."), ["updatedInput"] = updatedInput } }
        : new JsonObject { ["hookSpecificOutput"] = new JsonObject { ["hookEventName"] = "PermissionRequest", ["decision"] = new JsonObject { ["behavior"] = "allow", ["updatedInput"] = updatedInput } } }).ToJsonString();

    private static string QuestionDeclinedMessage => Loc.T("Die Rückfrage wurde in EmberDeck ohne Antwort abgelehnt.", "The question was declined in EmberDeck without an answer.");
    internal static string QuestionDeclined(string kind) => kind == "PreToolUse"
        ? JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PreToolUse", permissionDecision = "deny", permissionDecisionReason = QuestionDeclinedMessage } })
        : JsonSerializer.Serialize(new { hookSpecificOutput = new { hookEventName = "PermissionRequest", decision = new { behavior = "deny", message = QuestionDeclinedMessage } } });
}

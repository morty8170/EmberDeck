using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The real steps with their real checks, but every way out of the host fails the test: nothing starts, no key is
/// pressed, nothing is switched. For what must be refused, or only asks.</summary>
internal static class TestSteps
{
    private static InvalidOperationException Escaped(string what) => new("The test reached Windows: " + what);

    public static StepServices Services(Func<JsonNode?>? profile = null, Func<JsonNode, Task<AudioProfile.Result>>? audio = null) => new()
    {
        Host = (name, _) => throw Escaped(name), State = () => [], Profile = profile ?? (() => null), Audio = () => throw Escaped("audio"),
        AudioProfile = audio ?? (_ => throw Escaped("audio profile")), Keys = _ => throw Escaped("keys"), Type = _ => throw Escaped("text"),
        Start = _ => throw Escaped("start"), Game = (_, _) => throw Escaped("game"), HaTurn = (_, _) => throw Escaped("home"), Panel = _ => throw Escaped("panel"), Theme = _ => throw Escaped("theme"),
        PackageInstalled = _ => throw Escaped("apps"), GameReady = (_, _) => throw Escaped("games"), HaProblem = _ => throw Escaped("home"), NotSetUp = _ => null, OledActive = () => false,
    };

    /// <summary>A tap on the PC; approvals go to a file of its own that is never read again.</summary>
    public static async Task RunAsync(JsonNode action, Func<string, IReadOnlyList<LaunchConfirmation.Row>, bool>? ask = null, StepServices? services = null)
    {
        var store = Path.Combine(Path.GetTempPath(), "emberdeck-approvals-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            var runner = new StepRunner(new StepActions(services ?? Services()), new StepApprovals(store),
                (title, rows, _) => ask?.Invoke(title, rows) ?? throw Escaped("question"), () => false, (_, _) => Task.CompletedTask);
            (await runner.RunAsync(action, StepOrigin.Panel)).ThrowIfFailed();
        }
        finally { File.Delete(store); }
    }
}

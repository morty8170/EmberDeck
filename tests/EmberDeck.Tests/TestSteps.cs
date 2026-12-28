using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The real steps with their real checks, but every way out of the host fails the test: nothing starts, no key is
/// pressed, nothing is switched. For what must be refused, or only asks.</summary>
internal static class TestSteps
{
    private static InvalidOperationException Escaped(string what) => new("The test reached Windows: " + what);

    private sealed class NoHdr : IStepHdr
    {
        public Task CheckAsync(string monitor, string value) => throw Escaped("HDR");
        public Task SetAsync(string monitor, string value, Action still, CancellationToken cancel) => throw Escaped("HDR");
    }

    public static StepServices Services(Func<JsonNode?>? profile = null, Func<JsonNode, Task<AudioProfile.Result>>? audio = null, IStepHdr? hdr = null) => new()
    {
        Hdr = hdr ?? new NoHdr(),
        Host = (name, _) => throw Escaped(name), State = () => [], Profile = profile ?? (() => null), Audio = () => throw Escaped("audio"),
        AudioProfile = audio ?? (_ => throw Escaped("audio profile")), Keys = _ => throw Escaped("keys"), Type = _ => throw Escaped("text"),
        Start = _ => throw Escaped("start"), Game = (_, _) => throw Escaped("game"), HaTurn = (_, _) => throw Escaped("home"), Panel = _ => throw Escaped("panel"), Theme = _ => throw Escaped("theme"),
        PackageInstalled = _ => throw Escaped("apps"), GameReady = (_, _) => throw Escaped("games"), GameTitle = _ => null, HaProblem = _ => throw Escaped("home"), NotSetUp = _ => null, OledActive = () => false,
    };

    /// <summary>A tap on the PC, with an empty list of what came from a file.</summary>
    public static async Task RunAsync(JsonNode action, Func<string, IReadOnlyList<LaunchConfirmation.Row>, bool>? ask = null, StepServices? services = null)
    {
        var runner = new StepRunner(new StepActions(services ?? Services()), new ForeignSteps(Path.Combine(Path.GetTempPath(), "emberdeck-foreign-" + Guid.NewGuid().ToString("N") + ".json")),
            (title, rows, _) => new(ask?.Invoke(title, rows) ?? throw Escaped("question")), () => false, (_, _) => Task.CompletedTask);
        (await runner.RunAsync(action, StepOrigin.Panel)).ThrowIfFailed();
    }
}

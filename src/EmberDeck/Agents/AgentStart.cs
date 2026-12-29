using EmberDeck.Services;

namespace EmberDeck.Agents;

/// <summary>
/// Developer switch "--no-agents" for automatic runs (showcase pictures, host smoke tests with their own data folder):
/// the host connects no AI agent, neither Codex nor Claude, not at start, not later and not on a command from the
/// interface; both show as not connected. Read once at start-up like --data-dir, in Debug and Release builds alike. It
/// switches nothing else off; a copy without it ("EmberDeck Dev": only --data-dir) keeps the agents, and the person who
/// started it can also have the Claude limits asked for. A test copy that a program drives (--inspect-ui) never asks.
/// </summary>
public static class AgentStart
{
    public const string Argument = "--no-agents";
    /// <summary>Set once at start-up (App.OnStartup) from the command line; the adapters take it as their default.</summary>
    public static bool Off { get; private set; }
    /// <summary>Started for tests and pictures (--inspect-ui, whatever its port).</summary>
    public static bool Inspected { get; private set; }
    /// <summary>A copy with its own data folder that a program drives (tests, pictures): it keeps away from the person's own
    /// folders and AI accounts. One a person tries things in, also with its own data folder, is like any other EmberDeck.</summary>
    public static bool DrivenCopy => AppPaths.TestCopy && Inspected;
    public static void Configure(IEnumerable<string> args) { Off = Requested(args); Inspected = InspectRequested(args); }
    /// <summary>Exactly "--no-agents" (ordinal, like --data-dir); anything else, such as "--no-agents=false", is ignored.</summary>
    internal static bool Requested(IEnumerable<string> args) => args.Contains(Argument, StringComparer.Ordinal);
    internal static bool InspectRequested(IEnumerable<string> args) => args.Any(arg => arg.StartsWith("--inspect-ui", StringComparison.Ordinal));
    /// <summary>What an adapter answers in such a copy to a command that would start or use an agent.</summary>
    internal static InvalidOperationException Refusal() => new InvalidOperationException("KI-Agenten sind in dieser Kopie abgeschaltet (Startparameter --no-agents).");
}

using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A test host never locks, sleeps, ends or darkens the Windows session of the person at the PC: scripts click in such
/// hosts, and one hit the tile "Neustart" by a part of its name (29 December 2026). Everything that reaches the session goes through
/// PowerService.Run, whose first line asks PowerService.Check. <b>No test may call Run with a real action:</b> without the guard it
/// would do it. So the decision is asked alone here, and that Run asks it is read in the source.</summary>
public sealed class PowerGuardTests
{
    private static string Service => Repository.Read("src/EmberDeck/Services/PowerService.cs").ReplaceLineEndings("\n");
    /// <summary>Every call and program that locks, sleeps, ends or darkens a session.</summary>
    private static readonly string[] Ways = ["LockWorkStation", "SetSuspendState", "NtInitiatePowerAction", "SetSystemPowerState", "ExitWindowsEx", "InitiateSystemShutdown", "InitiateShutdown", "WTSDisconnectSession",
        "WTSLogoffSession", "shutdown.exe", "tsdiscon", "PowerService.DisplayOff", "0xF170"];

    [Fact]
    public void A_test_build_refuses_every_pc_action_without_the_word()
    {
        string[] host = ["EmberDeck.exe", "--inspect-ui=9222", @"--data-dir=C:\Demo", "--no-agents"];
        foreach (var action in PowerService.Actions)
        {
            var error = Assert.Throws<InvalidOperationException>(() => PowerService.Check(action, host));
            Assert.Equal(Loc.T("Diese Testversion führt keine PC-Aktionen aus.", "This test build runs no PC actions."), CommandErrors.Describe(error, "power.action"));
            // Only the whole word, for a trial by hand.
            Assert.Throws<InvalidOperationException>(() => PowerService.Check(action, [.. host, "--pc-actions=1", "pc-actions"]));
            PowerService.Check(action, [.. host, "--pc-actions"]);
        }
        Assert.Equal("Unbekannte PC-Aktion.", Assert.Throws<InvalidOperationException>(() => PowerService.Check("format", ["--pc-actions"])).Message);
    }

    [Fact]
    public void Nothing_reaches_the_session_before_that_question()
    {
        Assert.Contains("""
            #if DEBUG
                private static bool Allowed(IEnumerable<string> arguments) => arguments.Contains("--pc-actions");
            #else
                private static bool Allowed(IEnumerable<string> _) => true;
            #endif
            """.ReplaceLineEndings("\n"), Service);
        Assert.Contains("""
                public static bool Run(string action, IntPtr window = default)
                {
                    Check(action, Environment.GetCommandLineArgs());
                    switch (action)
            """.ReplaceLineEndings("\n"), Service);
        // The one place with these calls, and the one command that leads there: the card, a step, a keyboard shortcut and a device all
        // run "power.action".
        foreach (var file in Sources("src").Where(f => Path.GetFileName(f) != "PowerService.cs" && Path.GetExtension(f) == ".cs"))
        {
            var text = File.ReadAllText(file);
            Assert.DoesNotContain(Ways, way => text.Contains(way, StringComparison.OrdinalIgnoreCase));
            if (text.Contains("PowerService.Run(", StringComparison.Ordinal)) Assert.Equal("MainWindow.Bridge.cs", Path.GetFileName(file));
        }
        Assert.Contains("{ \"power.action\", args => PowerService.Run(Arg.Str(args, \"action\"), ", Repository.Read("src/EmberDeck/MainWindow.Bridge.cs"));
    }

    [Fact]
    public void Nothing_that_starts_a_host_by_itself_passes_the_word_and_no_test_runs_an_action()
    {
        // The artifact check names it to keep it out of a release.
        string[] own = ["Test-ReleaseArtifacts.ps1", "PowerGuardTests.cs"];
        foreach (var file in new[] { "scripts", "src/ui/e2e", "src/ui/showcase", "tests" }.SelectMany(Sources).Where(f => !own.Contains(Path.GetFileName(f))))
        {
            var text = File.ReadAllText(file);
            Assert.False(text.Contains("--pc-actions", StringComparison.OrdinalIgnoreCase), file);
            Assert.False(text.Contains("PowerService.Run(", StringComparison.Ordinal), file);
        }
        Assert.Contains("'--pc-actions'", Repository.Read("scripts/security/Test-ReleaseArtifacts.ps1"));
    }

    private static IEnumerable<string> Sources(string folder) => Directory.EnumerateFiles(Path.Combine(Repository.Root, folder), "*", SearchOption.AllDirectories)
        .Where(f => Path.GetExtension(f) is ".ps1" or ".psm1" or ".mjs" or ".js" or ".ts" or ".tsx" or ".cs" or ".json" && !f.Split('\\', '/').Any(part => part is "bin" or "obj" or "node_modules" or "dist"));
}

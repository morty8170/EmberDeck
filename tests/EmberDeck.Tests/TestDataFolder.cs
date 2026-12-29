using System.Runtime.CompilerServices;
using EmberDeck.Agents;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>
/// Points the whole test run at its own data folder before any test starts. Without it, <see cref="Log"/> and every
/// store that uses <see cref="AppPaths.Root"/> write into %LOCALAPPDATA%\EmberDeck, i.e. into the log and data of an
/// installed copy on the same PC.
/// </summary>
internal static class TestDataFolder
{
    public static string Root { get; } = Path.Combine(Path.GetTempPath(), "emberdeck-tests-" + Environment.ProcessId);

#pragma warning disable CA2255 // A module initializer is the intended tool here: this is a test assembly, not a library.
    [ModuleInitializer]
#pragma warning restore CA2255
    internal static void Use()
    {
        Directory.CreateDirectory(Root);
        Isolate();
        AppDomain.CurrentDomain.ProcessExit += (_, _) =>
        {
            try { Directory.Delete(Root, true); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        };
    }

    /// <summary>The lines of the test run's log. Something still running from an earlier test may write at the same moment: read
    /// without being refused and without keeping that line out.</summary>
    public static string[] LogLines()
    {
        var path = AppPaths.FilePath("emberdeck.log");
        if (!File.Exists(path)) return [];
        using var reader = new StreamReader(new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete));
        return reader.ReadToEnd().Split(Environment.NewLine, StringSplitOptions.RemoveEmptyEntries);
    }

    /// <summary>Back to the test folder, e.g. after a test that checks the normal start-up folders. A copy a program drives: it
    /// keeps away from the person's own folders (AgentStart.DrivenCopy).</summary>
    public static void Isolate()
    {
        AppPaths.Configure(["--data-dir=" + Root], AppContext.BaseDirectory);
        AgentStart.Configure(["--inspect-ui"]);
    }
}

public sealed class TestIsolationTests
{
    [Fact]
    public void Test_run_uses_its_own_data_folder_not_the_installed_one()
    {
        Assert.NotEqual(Path.GetFullPath(AppPaths.DefaultRoot), Path.GetFullPath(AppPaths.Root), StringComparer.OrdinalIgnoreCase);
        Assert.StartsWith(Path.GetFullPath(Path.GetTempPath()), Path.GetFullPath(AppPaths.Root), StringComparison.OrdinalIgnoreCase);
    }
}

/// <summary>Tests that switch the global data folder run alone, so no other test logs into a folder in between.</summary>
[CollectionDefinition("AppPaths", DisableParallelization = true)]
public sealed class AppPathsCollection;

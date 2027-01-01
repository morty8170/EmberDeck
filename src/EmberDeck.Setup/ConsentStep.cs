using System;
using System.IO;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Setup;

/// <summary>
/// The anonymous usage numbers (docs/PRIVACY.md) on the setup's last page: a box that is ticked in advance, only for a new
/// installation without data of an earlier one (<see cref="HasData"/>, FinishPlan). "Fertig" writes what the box shows
/// into the file "usage-consent" of the data folder the app will use, which only the app acts on; closing the window
/// writes nothing, and the app asks its question. Pure; linked into the tests.
/// </summary>
public static class ConsentStep
{
    /// <summary>The data folder of the test variant: Engine.AppStart starts it with "--data-dir=%TEMP%\EmberDeckTestData".</summary>
    public const string TestDataFolder = "EmberDeckTestData";

    /// <summary>The data folder the started EmberDeck will read: a test build its own one in the temp folder (it never reads
    /// or writes the real profile), otherwise %LOCALAPPDATA%\EmberDeck (AppPaths.DefaultRoot).</summary>
    public static string DataDirectory(bool testBuild, string tempPath, string localAppData) =>
        testBuild ? Path.Combine(tempPath, TestDataFolder) : Path.Combine(localAppData, "EmberDeck");

    /// <summary><see cref="DataDirectory(bool, string, string)"/> for this Windows account.</summary>
    public static string DataDirectory(bool testBuild) =>
        DataDirectory(testBuild, Path.GetTempPath(), Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));

    /// <summary>What an EmberDeck that ran with this data folder leaves in it (also after an uninstall that keeps the data):
    /// its profile or anything about the usage numbers, readable or not.</summary>
    private static readonly string[] Leftovers = { "profile.json", "profile.backup.json", UsageConsentFile.FileName, UsageConsentFile.IdFileName, UsageConsentFile.LegacyOffFileName };

    /// <summary>The data folder holds an earlier installation's data: the setup then changes no decision and switches
    /// nothing on (FinishPlan).</summary>
    public static bool HasData(string dataDirectory)
    {
        foreach (var name in Leftovers) if (File.Exists(Path.Combine(dataDirectory, name))) return true;
        return false;
    }

    /// <summary>The decision file in a data folder.</summary>
    public static string DecisionPath(string dataDirectory) => Path.Combine(dataDirectory, UsageConsentFile.FileName);

    /// <summary>Writes "granted" or "denied" with the current text version and the setup's own version as
    /// <paramref name="app"/>. A yes is named "setup-preselected", because the box was ticked in advance; a no is "setup",
    /// because the person took the tick out. False, and nothing is written, when a decision exists by now (EmberDeck can be
    /// started from its shortcut, and answered, while the page is open). Never throws: a decision that cannot be written is
    /// only logged, and the app then asks once at its first start.</summary>
    public static bool Write(string dataDirectory, bool granted, DateTime nowUtc, string app) => Write(dataDirectory, granted, nowUtc, app, SetupLog.Current);

    internal static bool Write(string dataDirectory, bool granted, DateTime nowUtc, string app, SetupLog log)
    {
        if (UsageConsentFile.HasDecision(dataDirectory)) return false;
        try
        {
            UsageConsentFile.Write(DecisionPath(dataDirectory), UsageConsentFile.Decision(granted, granted ? UsageConsentRecord.FromPreselectedBox : UsageConsentRecord.FromSetup, nowUtc, app));
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException or ArgumentException or NotSupportedException)
        {
            log.Write("usage-consent", ex);
            return false;
        }
    }

    private static readonly Regex GitHubRepository = new("^https://github\\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", RegexOptions.CultureInvariant);

    /// <summary>The full privacy policy in the repository (German or English page); null without a plain GitHub address.
    /// The address comes from the project's one source (RepositoryUrl, read at build time into the assembly).</summary>
    public static string? PrivacyUrl(string? repositoryUrl, bool english) =>
        repositoryUrl != null && GitHubRepository.IsMatch(repositoryUrl)
            ? repositoryUrl + (english ? "/blob/main/docs/PRIVACY.md#anonymous-usage-numbers" : "/blob/main/docs/PRIVACY.de.md#anonyme-nutzungszahlen")
            : null;
}

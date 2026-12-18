using System;
using System.IO;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Setup;

/// <summary>
/// The setup's question about the anonymous usage numbers ("Unterstütze EmberDeck", docs/PRIVACY.md): asked on the done
/// page of a new installation only, and only while the data folder the app will use holds no decision yet
/// (UsageConsentFile.HasDecision). An update, a repair or an earlier answer keeps the plain done page. The answer goes
/// into the file "usage-consent" of that data folder, which only the app acts on. Pure; linked into the tests.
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

    /// <summary>The done page asks: a new installation (no existing one) whose data folder has no decision yet.</summary>
    public static bool ShouldAsk(bool newInstall, string dataDirectory) => newInstall && !UsageConsentFile.HasDecision(dataDirectory);

    /// <summary>The decision file in a data folder.</summary>
    public static string DecisionPath(string dataDirectory) => Path.Combine(dataDirectory, UsageConsentFile.FileName);

    /// <summary>Writes "granted" or "denied" (source "setup", the current text version, the setup's own version as
    /// <paramref name="app"/>). Never throws: a decision that cannot be written is only logged, and the app then asks
    /// once at its first start.</summary>
    public static bool Write(string dataDirectory, bool granted, DateTime nowUtc, string app) => Write(dataDirectory, granted, nowUtc, app, SetupLog.Current);

    internal static bool Write(string dataDirectory, bool granted, DateTime nowUtc, string app, SetupLog log)
    {
        try
        {
            UsageConsentFile.Write(DecisionPath(dataDirectory), UsageConsentFile.Decision(granted, "setup", nowUtc, app));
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

    /// <summary>The permanent invite to the EmberDeck community on Discord (never expires, no use limit), the same as the
    /// app's "community" link (LauncherService), so the server statistics count joins from EmberDeck.</summary>
    public const string DiscordInvite = "https://discord.gg/pysEp7V2RD";

    /// <summary>The main button of the thank-you state: sets EmberDeck up when "Danach starten und einrichten" was ticked,
    /// otherwise it only closes the setup.</summary>
    public static string ThanksButton(bool startAfter, bool english) =>
        startAfter ? T(english, "Jetzt einrichten", "Set up now") : T(english, "Fertig", "Done");

    private static string T(bool english, string german, string englishText) => english ? englishText : german;

    private static readonly Regex LocalUrl =new("^http://(127\\.0\\.0\\.1|localhost):[0-9]{1,5}/[A-Za-z0-9._~/?=&%-]*$", RegexOptions.CultureInvariant);

    /// <summary>"--stats-url=" of the preview mode (screenshots with fixed numbers): only a plain http address on this PC
    /// (127.0.0.1 or localhost with a port), never anything else.</summary>
    public static Uri? PreviewStatsUrl(string? value)
    {
        if (value == null || value.Length > 200 || !LocalUrl.IsMatch(value)) return null;
        if (!Uri.TryCreate(value, UriKind.Absolute, out var uri) || !uri.IsLoopback || uri.UserInfo.Length > 0 || uri.Port is < 1 or > 65535) return null;
        return uri;
    }
}

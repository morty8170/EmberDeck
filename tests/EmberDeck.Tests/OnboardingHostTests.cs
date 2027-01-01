using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

[Collection("AppPaths")]
public sealed class AppPathsTests : IDisposable
{
    private readonly string _base = Path.Combine(Path.GetTempPath(), "emberdeck-paths-" + Guid.NewGuid().ToString("N"));
    public AppPathsTests() => Directory.CreateDirectory(_base);
    public void Dispose() { TestDataFolder.Isolate(); Directory.Delete(_base, true); }

    [Fact]
    public void Data_dir_argument_wins_and_marks_the_copy_isolated()
    {
        var target = Path.Combine(_base, "profile-a");
        AppPaths.Configure(["--inspect-ui=9223", "--data-dir=" + target], _base);
        Assert.Equal(Path.GetFullPath(target), AppPaths.Root);
        Assert.True(AppPaths.Isolated);
        Assert.False(AppPaths.Portable);
        // A test copy (tests, showcase, trying things) spends nothing on the person's AI accounts.
        Assert.True(AppPaths.TestCopy);
    }

    [Fact]
    public void Portable_marker_keeps_data_next_to_the_program()
    {
        File.WriteAllText(Path.Combine(_base, AppPaths.PortableMarker), "");
        AppPaths.Configure([], _base);
        Assert.Equal(Path.Combine(_base, "data"), AppPaths.Root);
        Assert.True(AppPaths.Portable);
        Assert.False(AppPaths.TestCopy); // portable copies are real use, not a test copy
    }

    [Fact]
    public void Without_arguments_the_normal_user_folder_is_used()
    {
        AppPaths.Configure([], _base);
        Assert.Equal(AppPaths.DefaultRoot, AppPaths.Root);
        Assert.False(AppPaths.Isolated);
        Assert.False(AppPaths.TestCopy);
    }
}

public sealed class ProfileStoreRecoveryTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-store-" + Guid.NewGuid().ToString("N"));
    public ProfileStoreRecoveryTests() => Directory.CreateDirectory(_dir);
    public void Dispose() => Directory.Delete(_dir, true);

    [Fact]
    public void Missing_profile_is_a_first_run_but_an_unreadable_one_is_reported()
    {
        var store = new ProfileStore(_dir);
        Assert.Null(store.Read());
        Assert.Null(store.Unreadable);
        File.WriteAllText(Path.Combine(_dir, "profile.json"), "{ not json");
        Assert.Null(store.Read());
        Assert.NotNull(store.Unreadable);
    }

    [Fact]
    public void Unreadable_profile_falls_back_to_a_readable_backup()
    {
        File.WriteAllText(Path.Combine(_dir, "profile.json"), "{ broken");
        File.WriteAllText(Path.Combine(_dir, "profile.backup.json"), """{"version":1,"layouts":{},"settings":{},"shortcuts":[]}""");
        var store = new ProfileStore(_dir);
        Assert.NotNull(store.Read());
        Assert.Null(store.Unreadable);
    }

    [Fact]
    public void Preserve_keeps_a_copy_that_saving_never_rotates()
    {
        var store = new ProfileStore(_dir);
        File.WriteAllText(Path.Combine(_dir, "profile.json"), "{ broken");
        var kept = store.Preserve();
        Assert.NotNull(kept);
        var valid = """{"version":1,"layouts":{},"settings":{},"shortcuts":[]}""";
        store.Save(valid); store.Save(valid);
        Assert.Equal("{ broken", File.ReadAllText(Path.Combine(_dir, kept!)));
    }
}

[Collection("AppPaths")]
public sealed class HelpActionTests
{
    [Fact]
    public void Open_log_explains_that_there_is_no_log_yet_instead_of_starting_an_editor()
    {
        var empty = Path.Combine(Path.GetTempPath(), "emberdeck-nolog-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(empty);
        try
        {
            AppPaths.Configure(["--data-dir=" + empty], AppContext.BaseDirectory);
            var error = Assert.Throws<InvalidOperationException>(() => LauncherService.OpenSystem("log"));
            Assert.Contains("Noch kein Protokoll", error.Message);
        }
        finally { TestDataFolder.Isolate(); Directory.Delete(empty, true); }
    }

    [Fact]
    public void The_setup_can_open_the_network_status_for_a_public_network()
    {
        // "In Windows auf Privat stellen" in the setup's network check: a fixed Windows page, never a value from the interface.
        Assert.Equal("ms-settings:network-status", LauncherService.SettingsTarget("network"));
        Assert.Equal("ms-settings:sound", LauncherService.SettingsTarget("audio"));
        Assert.Equal("ms-settings:apps-volume", LauncherService.SettingsTarget("volumes"));
        // "Windows-Einstellung öffnen" beside the tap feedback, while Windows' animation effects are off.
        Assert.StartsWith("ms-settings:easeofaccess-", LauncherService.SettingsTarget("effects"), StringComparison.Ordinal);
        Assert.Null(LauncherService.SettingsTarget("ms-settings:privacy"));
    }
}

public sealed class DiagnosticReportTests
{
    [Fact]
    public void Report_keeps_states_and_counts_but_no_personal_values()
    {
        var snapshot = JsonNode.Parse("""
            {"haStatus":"Verbunden","codex":{"status":"Verbunden"},"claude":{"installed":true,"status":"idle"},
             "discord":{"ready":true,"user":{"username":"secret-user"}},
             "media":{"available":true,"title":"Secret Song","artist":"Secret Artist"},
             "monitors":[{"id":"MONITOR\\X","deviceName":"\\\\.\\DISPLAY2","primary":false,"width":1540,"height":720,"scale":1,"portrait":false}],
             "sensors":[{"id":"a","value":40},{"id":"b","value":null}]}
            """);
        var profile = JsonNode.Parse("""
            {"version":1,"layouts":{"standard":[{"id":"p","name":"Private page name","widgets":[{"kind":"clock"},{"kind":"clock"},{"kind":"shortcuts"}]}]},
             "shortcuts":[{"id":"s","label":"Bank","type":"url","target":"https://secret.example"}],
             "settings":{"style":"cozy","weather":{"enabled":true,"name":"Secret Town","latitude":52.52,"longitude":13.4},"dockItems":["views","settings"]}}
            """);
        var report = DiagnosticReport.Build(snapshot, profile, ["{\"area\":\"startup\",\"type\":\"IOException\",\"code\":1}"], new { version = "0.14.0" });
        // The time of the report is no secret, but at second 13.4 it reads like the longitude below: looked at on its own.
        Assert.True(report["createdAt"]!.GetValue<DateTimeOffset>() <= DateTimeOffset.UtcNow);
        report.Remove("createdAt");
        var text = report.ToJsonString();
        foreach (var secret in new[] { "secret", "Secret", "52.52", "13.4", "Private page", "Bank", "MONITOR" }) Assert.DoesNotContain(secret, text);
        Assert.Equal("Verbunden", report["integrations"]!["homeAssistant"]!.GetValue<string>());
        Assert.Equal(2, report["profile"]!["layouts"]!["standard"]!["widgets"]!["clock"]!.GetValue<int>());
        Assert.Equal(1, report["sensors"]!["withValue"]!.GetValue<int>());
        Assert.True(report["integrations"]!["weatherConfigured"]!.GetValue<bool>());
        Assert.Single(report["log"]!["groups"]!.AsArray());
    }

    [Fact]
    public void Report_names_only_the_kind_of_data_folder_and_known_dock_and_Discord_values()
    {
        var snapshot = JsonNode.Parse("""{"discord":{"ready":false,"message":"Secret text from somewhere else"}}""");
        var profile = JsonNode.Parse("""{"settings":{"dockItems":["views","Secret free text","settings"]}}""");
        var app = new { version = "0.25.2", portable = true, isolated = true, dataDir = @"D:\Secret Folder\EmberDeck\data" };
        var report = DiagnosticReport.Build(snapshot, profile, [], app);
        var text = report.ToJsonString();
        Assert.DoesNotContain("Secret", text);
        Assert.Equal("portable", report["app"]!["dataDir"]!.GetValue<string>());
        Assert.Equal(["views", "other", "settings"], report["profile"]!["dock"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Equal("other", report["integrations"]!["discord"]!["message"]!.GetValue<string>());
        Assert.Equal("custom", DiagnosticReport.Build(null, null, [], new { portable = false, isolated = true, dataDir = "x" })["app"]!["dataDir"]!.GetValue<string>());
        Assert.Equal("default", DiagnosticReport.Build(null, null, [], new { portable = false, isolated = false, dataDir = "x" })["app"]!["dataDir"]!.GetValue<string>());
        var known = JsonNode.Parse("""{"discord":{"ready":false,"message":"Discord wird geprüft."}}""");
        Assert.Equal("Discord wird geprüft.", DiagnosticReport.Build(known, null, [], new { })["integrations"]!["discord"]!["message"]!.GetValue<string>());
    }

    [Fact]
    public void Every_state_text_of_the_Discord_connection_is_a_known_report_value()
    {
        // A new Discord message in DiscordConnection.cs must be added to DiagnosticReport.DiscordMessages (else "other").
        var source = Repository.Read("src/EmberDeck/Services/DiscordConnection.cs");
        var texts = System.Text.RegularExpressions.Regex.Matches(source, @"(?:InvalidDataException\(|message = (?:[^""]*\? ex\.Message : )?)""([^""]+)""").Select(m => m.Groups[1].Value).Distinct().ToArray();
        Assert.NotEmpty(texts);
        Assert.DoesNotContain(texts, t => !DiagnosticReport.DiscordMessages.Contains(t));
    }

    [Fact]
    public void Report_dock_entries_match_the_interface()
    {
        var types = Repository.Read("src/ui/src/types.ts");
        var labels = System.Text.RegularExpressions.Regex.Match(types, @"dockLabels = labels\(\{(.*?)\}\);", System.Text.RegularExpressions.RegexOptions.Singleline).Groups[1].Value;
        var ids = System.Text.RegularExpressions.Regex.Matches(labels, @"(\w+): msg\(").Select(m => m.Groups[1].Value).ToHashSet();
        Assert.True(ids.SetEquals(DiagnosticReport.DockItems), string.Join(",", ids));
    }
}

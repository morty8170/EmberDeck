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
        var text = report.ToJsonString();
        foreach (var secret in new[] { "secret", "Secret", "52.52", "13.4", "Private page", "Bank", "MONITOR" }) Assert.DoesNotContain(secret, text);
        Assert.Equal("Verbunden", report["integrations"]!["homeAssistant"]!.GetValue<string>());
        Assert.Equal(2, report["profile"]!["layouts"]!["standard"]!["widgets"]!["clock"]!.GetValue<int>());
        Assert.Equal(1, report["sensors"]!["withValue"]!.GetValue<int>());
        Assert.True(report["integrations"]!["weatherConfigured"]!.GetValue<bool>());
        Assert.Single(report["log"]!.AsArray());
    }
}

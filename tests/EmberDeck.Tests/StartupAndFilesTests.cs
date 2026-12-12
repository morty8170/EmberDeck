using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Start diagnosis before the window, tolerant configuration files and an optional Home Assistant that never
/// turns into a start error.</summary>
public sealed class StartupAndFilesTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "emberdeck-start-" + Guid.NewGuid().ToString("N"));
    public StartupAndFilesTests() => Directory.CreateDirectory(_folder);
    public void Dispose() { try { Directory.Delete(_folder, true); } catch (IOException) { } }

    private string App(bool withPage)
    {
        var app = Path.Combine(_folder, withPage ? "app" : "app-without-page");
        Directory.CreateDirectory(Path.Combine(app, "wwwroot"));
        if (withPage) File.WriteAllText(Path.Combine(app, "wwwroot", "index.html"), "<!doctype html>");
        return app;
    }

    [Fact]
    public void The_start_check_names_missing_files_an_unwritable_data_folder_and_a_missing_runtime()
    {
        var data = Path.Combine(_folder, "data");
        Assert.Null(StartupProblem.Check(App(true), data, () => "131.0.0.0", out var offer));
        Assert.False(offer);
        Assert.Empty(Directory.GetFiles(data)); // the write test leaves nothing behind

        Assert.Contains("wwwroot", StartupProblem.Check(App(false), data, () => "131.0.0.0", out offer));
        Assert.False(offer);

        // A data "folder" that is a file cannot be written to.
        var blocked = Path.Combine(_folder, "blocked");
        File.WriteAllText(blocked, "");
        Assert.Contains(blocked, StartupProblem.Check(App(true), blocked, () => "131.0.0.0", out offer));
        Assert.False(offer);

        Assert.NotNull(StartupProblem.Check(App(true), data, () => throw new WebView2RuntimeNotFoundException(), out offer));
        Assert.True(offer);
        Assert.NotNull(StartupProblem.Check(App(true), data, () => null, out offer));
        Assert.True(offer);
    }

    [Fact]
    public void Configuration_files_are_written_whole_and_damaged_ones_are_set_aside()
    {
        var path = Path.Combine(_folder, "home-assistant.json");
        AtomicFile.WriteAllText(path, "{\"enabled\":true,\"url\":\"http://homeassistant.local:8123\"}");
        Assert.False(File.Exists(path + ".tmp"));
        Assert.True(AtomicFile.TryReadJson(path, "test")!["enabled"]!.GetValue<bool>());

        foreach (var damaged in new[] { "{\"enabled\":tr", "null", "[1,2]" })
        {
            File.WriteAllText(path, damaged);
            Assert.Null(AtomicFile.TryReadJson(path, "test"));
            Assert.False(File.Exists(path));
            Assert.Equal(damaged, File.ReadAllText(path + ".broken"));
        }
        Assert.Null(AtomicFile.TryReadJson(Path.Combine(_folder, "missing.json"), "test"));
    }

    [Fact]
    public void A_damaged_picture_list_is_kept_aside_and_an_unreadable_one_is_not_overwritten()
    {
        var path = Path.Combine(_folder, "photos.json");
        File.WriteAllText(path, "{\"abc\":{\"folder\":");
        _ = new PhotoService(path);
        Assert.Equal("{\"abc\":{\"folder\":", File.ReadAllText(path + ".broken"));
        Assert.False(File.Exists(path));
        Assert.Contains("if (_unreadable)", Repository.Read("src/EmberDeck/Services/PhotoService.cs"));
    }

    [Fact]
    public void A_failed_Home_Assistant_start_becomes_its_status()
    {
        using var ha = new HomeAssistantService(new NotificationCenter(_folder));
        var changed = 0;
        ha.Changed += () => changed++;
        ha.Fail(HomeAssistantService.ConfigBroken);
        Assert.Equal(HomeAssistantService.ConfigBroken, ha.Status);
        Assert.Equal(1, changed);
    }

    [Fact]
    public void Home_Assistant_and_agents_start_outside_the_fatal_WebView_step()
    {
        // Structural: InitializeAsync needs a window and WebView2. Only the WebView set-up may end the start; Home
        // Assistant is started on its own with a status on failure, and "forget" deletes the token only after the
        // configuration says "off".
        var main = Repository.Read("src/EmberDeck/MainWindow.xaml.cs");
        var init = main[main.IndexOf("private async Task InitializeAsync()", StringComparison.Ordinal)..main.IndexOf("private async Task StartHomeAssistantAsync()", StringComparison.Ordinal)];
        Assert.Contains("try { await SetUpWebViewAsync(); }", init);
        Assert.True(init.IndexOf("await StartHomeAssistantAsync();", StringComparison.Ordinal) > init.IndexOf("return;", StringComparison.Ordinal));
        Assert.DoesNotContain("JsonNode.Parse(File.ReadAllText(haPath", main);
        Assert.Contains("var ha = AtomicFile.TryReadJson(AppPaths.FilePath(\"home-assistant.json\")", main);
        var forget = main[main.IndexOf("private async Task<object> ForgetHaAsync()", StringComparison.Ordinal)..];
        Assert.True(forget.IndexOf("Secrets.Delete();", StringComparison.Ordinal) > forget.IndexOf("AtomicFile.WriteAllText", StringComparison.Ordinal));
    }
}

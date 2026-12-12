using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>What the interface sees when a command fails, and the marker for an unclean end.</summary>
[Collection("AppPaths")]
public sealed class CommandErrorTests
{
    [Fact]
    public void Own_texts_pass_and_raw_ones_become_short_sentences()
    {
        var own = Assert.Throws<InvalidDataException>(() => HomeAssistantService.ValidateUrl("not an address"));
        Assert.Equal(own.Message, CommandErrors.Describe(own, "ha.configure"));

        var raw = Record.Exception(() => File.ReadAllText(Path.Combine(Path.GetTempPath(), "emberdeck-missing-" + Guid.NewGuid().ToString("N"), "a.txt")))!;
        Assert.Equal("Datei oder Ordner wurde nicht gefunden.", CommandErrors.Describe(raw, "json.import"));
        Assert.Equal("Die Datei ist gerade gesperrt oder nicht lesbar.", CommandErrors.Describe(new IOException("The process cannot access the file 'D:\\x'"), "profile.save"));
        Assert.Equal("Windows hat die Aktion abgelehnt (Code 5).", CommandErrors.Describe(new System.ComponentModel.Win32Exception(5), "shortcut.run"));

        // An InvalidOperationException from .NET itself (English text) is not passed on.
        var framework = Record.Exception(() => Array.Empty<int>().First())!;
        Assert.Equal($"Das hat nicht geklappt (games.cover, Code 0x{framework.HResult:X8}).", CommandErrors.Describe(framework, "games.cover"));
    }

    [Fact]
    public void Unchanged_numbers_and_tracks_are_not_written_again()
    {
        using var github = new GitHubService();
        var repo = "octo/history-" + Guid.NewGuid().ToString("N")[..8];
        github.Record(repo, 10, 2, 300);
        github.Record(repo, 10, 2, 300);
        Assert.Equal(1, github.HistoryWrites);
        github.Record(repo, 11, 2, 300);
        Assert.Equal(2, github.HistoryWrites);
        Assert.True(File.Exists(Path.Combine(AppPaths.Root, "github-history.json.bak")));

        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-music-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var music = new MusicService(new CoverStore(), Path.Combine(folder, "media-last.json"));
            var track = new System.Text.Json.Nodes.JsonObject { ["available"] = true, ["playing"] = true, ["title"] = "Song", ["artist"] = "Band", ["source"] = "Spotify.exe" };
            for (var i = 0; i < 5; i++) music.Remember(track.DeepClone());
            Assert.Equal(1, music.Writes); // a track without a cover was written on every update before
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void A_marker_left_behind_reports_an_unclean_end()
    {
        RunMarker.End();
        Assert.False(RunMarker.Begin());
        Assert.True(RunMarker.Begin()); // not ended: as after a crash
        RunMarker.End();
        Assert.False(RunMarker.Begin());
        RunMarker.End();
    }
}

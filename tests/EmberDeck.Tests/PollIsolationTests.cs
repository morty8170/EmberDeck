using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>The regular update: a part that hangs or throws keeps its last value (marked as old after three misses),
/// slow Windows reads stay off the UI thread, and network values are only read while something shows them.</summary>
public sealed class PollIsolationTests
{
    [Fact]
    public void A_part_counts_as_old_after_three_misses_in_a_row()
    {
        var parts = new PollParts();
        parts.Record("sensors", false); parts.Record("sensors", false);
        Assert.False(parts.Stale("sensors"));
        parts.Record("sensors", false);
        Assert.True(parts.Stale("sensors"));
        Assert.False(parts.Stale("activity"));
        parts.Record("sensors", true);
        Assert.False(parts.Stale("sensors"));
    }

    [Fact]
    public void Drive_queries_give_up_after_five_seconds() =>
        Assert.Equal(TimeSpan.FromSeconds(5), StorageService.WmiOptions().Timeout);

    [Fact]
    public void Network_values_are_a_demand_topic_and_the_adapter_list_is_kept()
    {
        Assert.True(new DemandService().Set(Holders.Panel, "network", true));
        var network = new NetworkService();
        network.Read(); network.Read(); network.Read();
        Assert.Equal(1, network.AdapterLookups);
    }

    [Fact]
    public void A_folder_scan_finds_one_game_per_sub_folder()
    {
        var folder = Path.Combine(Path.GetTempPath(), "emberdeck-scan-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(folder, "Space Game", "bin"));
        File.WriteAllBytes(Path.Combine(folder, "Space Game", "bin", "SpaceGame.exe"), new byte[1_200_000]);
        File.WriteAllBytes(Path.Combine(folder, "Space Game", "unins000.exe"), new byte[1_200_000]);
        try
        {
            var result = JsonOptions.Node(GameService.Scan(folder));
            var suggestions = result["suggestions"]!.AsArray();
            Assert.Single(suggestions);
            Assert.EndsWith("SpaceGame.exe", suggestions[0]!["path"]!.GetValue<string>());
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void Every_part_of_the_update_is_isolated_and_slow_reads_run_in_the_background()
    {
        // Structural: PollAsync needs the window, WebView2 and real Windows readers.
        var main = Repository.ReadMainWindow();
        var guard = Repository.Read("src/EmberDeck/Services/PollGuard.cs");
        var bounded = guard[guard.IndexOf("public async Task<T> BoundedAsync<T>", StringComparison.Ordinal)..];
        Assert.Contains("catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error(\"poll-fail-\" + part, ex); }", bounded[..800]);
        Assert.Contains("_guard.BoundedAsync(part, task, fallback)", main);
        Assert.Contains("BoundedAsync(\"audio\"", main);
        Assert.Contains("BoundedAsync(\"network\"", main);
        Assert.Contains("BoundedAsync(\"storage\"", main);
        Assert.DoesNotContain("state[\"audio\"] = _audio.Read()", main);
        Assert.Contains("Try(\"sensor-warnings\"", main);
        Assert.Contains("_demand.Active(\"network\") || _network.Wanted(", main);
        Assert.Contains("{ \"games.cover\", async args => await Task.Run(", main);
        Assert.Contains("{ \"games.hero\", async args => await Task.Run(", main);
        Assert.Contains("await GameService.ScanFolderAsync(this)", main);
        Assert.Contains("await Task.Run(() => source.CopyTo(target, true));", Repository.Read("src/EmberDeck/Services/BackgroundService.cs"));
    }
}

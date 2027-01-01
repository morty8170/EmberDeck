using System.Diagnostics;
using System.Drawing;
using EmberDeck.Services;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>Which covers the games of this PC really get, by hand only (EMBERDECK_COVER_CHECK=1): it reads the launchers' files and asks the
/// picture servers exactly as EmberDeck does, into a folder of the tests' own. It writes counts, sources, sizes and times, never a name.</summary>
[Collection("game-artwork")]
public sealed class GameCoverCheck(ITestOutputHelper output)
{
    [HandCheckFact("EMBERDECK_COVER_CHECK", "Loads the covers of this PC's games")]
    public async Task Every_game_of_this_PC_and_where_its_cover_comes_from()
    {
        using var games = new GameService();
        var shown = JsonOptions.Node(games.Library()).AsArray().Select(game => game!["id"]!.GetValue<string>()).ToHashSet();
        var installed = games.Installed().Where(game => shown.Contains(game.Id)).DistinctBy(game => game.Id).ToList();
        output.WriteLine($"games: {installed.Count} ({string.Join(", ", installed.GroupBy(game => game.Source).Select(group => $"{group.Key} {group.Count()}"))}), with pictures named by their launcher: {installed.Count(game => game.Official != null)}, SteamGridDB key: {CredentialStore.HasOwn("steamgriddb-key")}");
        var rows = new List<(string From, Size Size, long Ms)>();
        foreach (var game in installed)
        {
            var began = Stopwatch.GetTimestamp(); var from = "nothing at all"; byte[]? picture = null;
            try { picture = await games.DownloadCoverAsync(game, source => from = source); }
            catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or InvalidOperationException) { from = "not reachable: " + ex.GetType().Name; }
            if (picture == null && GameService.MainExecutable(game) is { } exe && GameService.Symbol(exe) is { } symbol) { picture = symbol; from = "the program's symbol"; }
            using var stream = new MemoryStream(picture ?? []);
            using var image = picture == null ? null : Image.FromStream(stream);
            rows.Add((from, image?.Size ?? default, (long)Stopwatch.GetElapsedTime(began).TotalMilliseconds));
        }
        foreach (var group in rows.GroupBy(row => row.From).OrderByDescending(group => group.Count()))
            output.WriteLine($"{group.Count()} x {group.Key}: {string.Join(", ", group.GroupBy(row => row.Size).OrderByDescending(size => size.Count()).Select(size => $"{size.Key.Width}x{size.Key.Height} ({size.Count()})"))}, {group.Average(row => row.Ms):0} ms each");
        Assert.Equal(installed.Count, rows.Count);
        Assert.DoesNotContain(rows, row => row.From == "the program's symbol" && row.Size.Width < 32);
    }
}

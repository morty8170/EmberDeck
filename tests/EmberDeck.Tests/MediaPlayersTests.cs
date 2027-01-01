using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>What the other open players play ("media.players"): read only when the interface asks, apart from the player that is
/// shown, and for the PC alone.</summary>
public sealed class MediaPlayersTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 31, 20, 0, 0, TimeSpan.Zero);
    private static readonly byte[] Png = Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");

    [Fact]
    public void A_cover_is_read_once_per_track_and_a_missing_one_looked_for_again_calmly()
    {
        Assert.True(MediaService.CoverDue(null, "a", Now));
        Assert.False(MediaService.CoverDue(new("a", "https://cover.emberdeck.local/x", Now.AddHours(-1)), "a", Now));
        Assert.True(MediaService.CoverDue(new("a", "https://cover.emberdeck.local/x", Now), "b", Now));
        Assert.False(MediaService.CoverDue(new("a", null, Now.AddSeconds(-4)), "a", Now));
        Assert.True(MediaService.CoverDue(new("a", null, Now.AddSeconds(-5)), "a", Now));
    }

    [Fact]
    public void Covers_of_other_players_never_push_out_the_one_that_is_shown()
    {
        var store = new CoverStore();
        byte[] Picture(int i) => [.. Png, (byte)i];
        var shown = store.Add(Picture(0), "image/png");
        for (var i = 1; i < 60; i++) { store.Touch(shown); store.Add(Picture(i), "image/png"); }
        Assert.True(store.Contains(shown));
        store.Touch("https://cover.emberdeck.local/none");
        store.Touch(null);
        Assert.True(store.Contains(shown));
    }

    [Fact]
    public void A_command_meant_for_another_player_is_refused_and_one_without_a_name_goes_to_the_one_shown()
    {
        static bool Meant(string args) => MediaService.Meant(JsonNode.Parse(args)!, "Spotify.exe");
        Assert.True(Meant("""{"action":"toggle","source":"Spotify.exe"}"""));
        // The person has just changed over, here or on another screen: a pause for the player before must not stop this one.
        Assert.False(Meant("""{"action":"toggle","source":"chrome.exe"}"""));
        // Shortcuts, steps and pages of an older version name no player.
        Assert.True(Meant("""{"action":"toggle"}"""));
        Assert.True(Meant("""{"action":"seek","position":12,"source":null}"""));
        Assert.True(Meant("""{"action":"toggle","source":""}"""));
        // Asked with the very session the command goes to, before it goes there.
        var control = Repository.Read("src/EmberDeck/Services/MediaService.cs");
        control = control[control.IndexOf("ControlAsync(JsonNode args)", StringComparison.Ordinal)..];
        Assert.InRange(control.IndexOf("if (!Meant(args, session.SourceAppUserModelId)) return false;", StringComparison.Ordinal), 0, control.IndexOf("TryTogglePlayPauseAsync", StringComparison.Ordinal));
    }

    [Fact]
    public void Only_the_pc_asks_and_the_regular_update_never_does()
    {
        Assert.DoesNotContain("media.players", RemoteCommandTable.Names);
        var window = Repository.ReadMainWindow();
        Assert.Equal(1, System.Text.RegularExpressions.Regex.Count(window, @"PlayersAsync\("));
        Assert.Contains("""{ "media.players", async _ => await _media.PlayersAsync() }""", window);
        // A player that hangs costs its own second, never the connection the shown one is read over.
        var source = Repository.Read("src/EmberDeck/Services/MediaPlayers.cs");
        Assert.DoesNotContain("Reset(", source);
        Assert.DoesNotContain("AnswerAsync(session", source);
    }
}

/// <summary>What this PC's open players answer, by hand only (EMBERDECK_MEDIA_CHECK=1): it reads, changes nothing and writes counts,
/// never a title.</summary>
public sealed class MediaPlayersCheck(ITestOutputHelper output)
{
    [HandCheckFact("EMBERDECK_MEDIA_CHECK", "Reads the open players of this PC")]
    public Task The_open_players_say_what_they_play()
    {
        // On one thread with a dispatcher, as the window asks: Windows' media control stays with the thread that opened it.
        var done = new TaskCompletionSource();
        var thread = new Thread(() =>
        {
            var dispatcher = System.Windows.Threading.Dispatcher.CurrentDispatcher;
            dispatcher.BeginInvoke(async () =>
            {
                try { await ReadAsync(); done.SetResult(); }
                catch (Exception ex) { done.SetException(ex); }
                finally { dispatcher.BeginInvokeShutdown(System.Windows.Threading.DispatcherPriority.Background); }
            });
            System.Windows.Threading.Dispatcher.Run();
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task.WaitAsync(Hang.Limit);
    }

    private async Task ReadAsync()
    {
        var covers = new CoverStore();
        var media = new MediaService(covers);
        var state = await media.ReadAsync();
        for (var round = 0; round < 6; round++)
        {
            var clock = System.Diagnostics.Stopwatch.StartNew();
            var players = (await media.PlayersAsync())["players"]!.AsArray();
            output.WriteLine($"players: {players.Count} in {clock.ElapsedMilliseconds} ms, playing: {players.Count(p => p!["playing"]!.GetValue<bool>())}, with a title: {players.Count(p => p!["title"] != null)}, with a cover: {players.Count(p => p!["cover"] != null)}, known apps: {players.Count(p => p!["name"]!.GetValue<string>().Length > 0)}");
            Assert.Equal((state["sessions"] as JsonArray)?.Count ?? 0, players.Count);
            Assert.All(players, p => Assert.True(p!["cover"] is null || covers.Contains(p["cover"]!.GetValue<string>())));
        }
    }
}

/// <summary>A look at something real on this PC that only a person starts, by an environment variable; skipped otherwise.</summary>
public sealed class HandCheckFactAttribute : FactAttribute
{
    public HandCheckFactAttribute(string variable, string what)
    {
        if (Environment.GetEnvironmentVariable(variable) != "1") Skip = $"{what}; runs only with {variable}=1.";
    }
}

using System.IO.Pipes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Album covers as short addresses (0.24): the dashboard gets https://cover.emberdeck.local/&lt;hash&gt; instead
/// of a ~140 KB data URI in every media update.</summary>
public sealed class CoverStoreTests
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];

    [Fact]
    public void Same_picture_gets_the_same_short_address()
    {
        var store = new CoverStore();
        var a = store.Add(Png, "image/png");
        var b = store.Add([.. Png], "image/png");
        Assert.NotNull(a);
        Assert.Equal(a, b);
        Assert.StartsWith("https://cover.emberdeck.local/", a);
        Assert.True(a!.Length < 80);
    }

    [Fact]
    public void Data_uri_round_trip_keeps_the_picture_for_the_last_played_file()
    {
        var store = new CoverStore();
        var address = store.AddDataUri("data:image/png;base64," + Convert.ToBase64String(Png));
        Assert.NotNull(address);
        Assert.Equal("data:image/png;base64," + Convert.ToBase64String(Png), store.DataUri(address));
    }

    [Theory]
    [InlineData("image/svg+xml")]
    [InlineData("text/html")]
    public void Only_raster_pictures_are_kept(string type) => Assert.Null(new CoverStore().Add(Png, type));

    [Fact]
    public void Foreign_or_broken_input_is_refused()
    {
        var store = new CoverStore();
        Assert.Null(store.AddDataUri("data:image/png;base64,***"));
        Assert.Null(store.AddDataUri("https://example.com/cover.png"));
        Assert.Null(store.DataUri("https://example.com/cover.png"));
        Assert.Null(store.Add([], "image/png"));
    }

    [Fact]
    public void Only_the_last_covers_stay_in_memory()
    {
        var store = new CoverStore();
        var first = store.Add([.. Png, 0], "image/png");
        for (var i = 1; i <= 20; i++) store.Add([.. Png, (byte)i, 7], "image/png");
        Assert.False(store.Contains(first));
        Assert.True(store.Contains(store.Add([.. Png, 20, 7], "image/png")));
    }
}

/// <summary>Discord's local pipe must belong to this Windows account; the check accepts the account itself and the default
/// owner of the own token, so it works with and without admin rights (right after an update Discord was refused until
/// the next start). On CI the tests run elevated, so the pipe below is owned by the Administrators group there.</summary>
public sealed class DiscordPipeOwnerTests
{
    [Fact]
    public async Task A_pipe_of_this_account_is_accepted()
    {
        var name = "emberdeck-test-discord-" + Guid.NewGuid().ToString("N");
        using var server = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous);
        var waiting = server.WaitForConnectionAsync();
        using var client = new NamedPipeClientStream(".", name, PipeDirection.InOut, PipeOptions.Asynchronous);
        await client.ConnectAsync((int)Hang.Limit.TotalMilliseconds);
        await waiting;
        Assert.True(DiscordConnection.OwnedByThisAccount(client));
    }
}

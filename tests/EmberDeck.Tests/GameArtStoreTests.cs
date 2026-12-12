using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Game covers as short addresses (https://games.emberdeck.local/…) instead of data URIs: only files handed
/// out by the store are served, a renewed cover gets a new address, and nothing else on the disk is reachable.</summary>
public sealed class GameArtStoreTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.GameArtStoreTests." + Guid.NewGuid().ToString("N"));

    public GameArtStoreTests() => Directory.CreateDirectory(_folder);
    public void Dispose() { try { Directory.Delete(_folder, true); } catch (IOException) { } }

    private string Picture(string name, int bytes)
    {
        var path = Path.Combine(_folder, name);
        File.WriteAllBytes(path, Enumerable.Repeat((byte)0x5a, bytes).ToArray());
        return path;
    }

    [Fact]
    public void ACoverBecomesAShortAddressThatLeadsBackToItsFile()
    {
        var store = new GameArtStore();
        var cover = Picture("cover.jpg", 40_000);
        var address = store.Address(cover);
        Assert.Matches("^https://games\\.emberdeck\\.local/[0-9a-f]{32}\\.jpg\\?v=\\d+$", address);
        // About 80 characters instead of a data URI of about 53,000 for a 40 KB cover.
        Assert.True(address.Length < 100);
        Assert.Equal(cover, store.Resolve(address));
        Assert.Equal(address, store.Address(cover));
        var icon = store.Address(Picture("icon.png", 3_000));
        Assert.Contains(".png?v=", icon);
        Assert.Equal(("image/png", 3_000), (GameArtStore.Read(store.Resolve(icon)!)!.Value.Type, GameArtStore.Read(store.Resolve(icon)!)!.Value.Bytes.Length));
    }

    [Fact]
    public void ARenewedCoverGetsANewAddress()
    {
        var store = new GameArtStore();
        var cover = Picture("cover.jpg", 1_000);
        var before = store.Address(cover);
        File.SetLastWriteTimeUtc(cover, DateTime.UtcNow.AddMinutes(5));
        var after = store.Address(cover);
        Assert.NotEqual(before, after);
        Assert.Equal(cover, store.Resolve(after));
    }

    [Theory]
    [InlineData("https://games.emberdeck.local/0123456789abcdef0123456789abcdef.jpg")] // never handed out
    [InlineData("https://games.emberdeck.local/../secret.jpg")]
    [InlineData("https://games.emberdeck.local/..%2F..%2Fsecret.txt")]
    [InlineData("https://cover.emberdeck.local/0123456789abcdef0123456789abcdef.jpg")]
    [InlineData("http://games.emberdeck.local/0123456789abcdef0123456789abcdef.jpg")]
    [InlineData("not an address")]
    public void AnythingNotHandedOutIsRefused(string uri) => Assert.Null(new GameArtStore().Resolve(uri));

    [Fact]
    public void AKnownKeyWithAnotherEndingOrAMissingFileIsNotServed()
    {
        var store = new GameArtStore();
        var cover = Picture("cover.jpg", 1_000);
        var address = store.Address(cover);
        var key = new Uri(address).AbsolutePath[1..33];
        Assert.Null(store.Resolve($"https://{GameArtStore.Host}/{key}.exe"));
        Assert.Null(store.Resolve($"https://{GameArtStore.Host}/{key}"));
        File.Delete(cover);
        Assert.Null(GameArtStore.Read(cover));
        Assert.Null(GameArtStore.Read(Picture("huge.jpg", GameArtStore.MaxBytes + 1)));
    }
}

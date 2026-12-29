using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The window switcher's list carries short icon addresses, not data URIs that went over the bridge every 4 s.</summary>
public sealed class IconStoreTests
{
    [Fact]
    public void Icons_are_short_addresses_read_once_per_program()
    {
        var reads = 0;
        var store = new IconStore(path => { reads++; return path.EndsWith("none.exe") ? null : [1, 2, 3, (byte)path.Length]; });

        var a = store.Address(@"C:\Apps\one.exe");
        Assert.StartsWith("https://icons.emberdeck.local/", a);
        Assert.Equal(30 + 32, a!.Length);
        Assert.True(store.Contains(a));
        Assert.Equal(a, store.Address(@"c:\apps\ONE.EXE"));
        Assert.Null(store.Address(@"C:\Apps\none.exe"));
        Assert.Null(store.Address(@"C:\Apps\none.exe"));
        Assert.Null(store.Address(""));
        Assert.Equal(2, reads);
        Assert.False(store.Contains("https://icons.emberdeck.local/../secret"));
        Assert.False(store.Contains("https://cover.emberdeck.local/" + a[30..]));
    }

    [Fact]
    public void A_program_icon_is_as_large_as_the_store_asks_for()
    {
        // Windows' own Explorer: there on every PC. Up to 0.35 every icon came with 16 px and looked blurred.
        var store = new IconStore();
        var address = store.Address(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"))!;
        var png = store.ByKey(address[(address.LastIndexOf('/') + 1)..])!;
        Assert.Equal((48, 48), (System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(16)), System.Buffers.Binary.BinaryPrimitives.ReadInt32BigEndian(png.AsSpan(20))));
    }

    [Fact]
    public void Too_large_icons_are_left_out_and_the_store_stays_bounded()
    {
        var store = new IconStore(path => path == "big" ? new byte[200_000] : BitConverter.GetBytes(path.GetHashCode()));
        Assert.Null(store.Address("big"));
        var first = store.Address("p0")!;
        for (var i = 1; i < 250; i++) store.Address("p" + i);
        Assert.False(store.Contains(first));
    }

    /// <summary>Only the dashboard gets icons, by the same tested referrer rule as the other virtual hosts.</summary>
    [Theory]
    [InlineData("https://emberdeck.local/", true)]
    [InlineData("https://emberdeck.local/index.html", true)]
    [InlineData(null, false)]
    [InlineData("", false)]
    [InlineData("https://wallpaper.emberdeck.local/123/index.html", false)]
    [InlineData("https://emberdeck.local.example.com/", false)]
    [InlineData("https://EMBERDECK.local/", false)]
    [InlineData("http://emberdeck.local/", false)]
    public void Only_the_dashboard_gets_icons(string? referrer, bool served)
    {
        var store = new IconStore(_ => [1, 2, 3]);
        var address = store.Address(@"C:\Apps\one.exe")!;
        Assert.Equal(served, store.Serve(address, referrer) != null);
        Assert.Equal(served, UiSecurity.IsDashboardReferrer(referrer)); // one rule for every virtual host
        Assert.Null(store.Serve("https://icons.emberdeck.local/unknown", "https://emberdeck.local/"));
    }

    [Fact]
    public void Window_list_carries_no_data_uris()
    {
        foreach (var window in new WindowService(new IconStore(_ => [1, 2, 3])).List())
        {
            var icon = (string?)window.GetType().GetProperty("icon")!.GetValue(window);
            Assert.True(icon == null || icon.StartsWith("https://icons.emberdeck.local/", StringComparison.Ordinal), icon);
        }
    }
}

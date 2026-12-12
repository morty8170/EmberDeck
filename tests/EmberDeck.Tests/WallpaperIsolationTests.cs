using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Web wallpapers (Wallpaper Engine) run in a frame of their own origin: they get no media or slideshow files,
/// their page comes with a CSP against outside connections, and only their own folder is served.</summary>
public sealed class WallpaperIsolationTests
{
    [Theory]
    [InlineData("https://emberdeck.local/", true)]
    [InlineData("https://emberdeck.local/assets/index.css", true)]
    [InlineData("https://wallpaper.emberdeck.local/123/index.html", false)]
    [InlineData("https://emberdeck.local.example.com/", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Media_and_slides_only_go_to_the_dashboard(string? referrer, bool allowed) => Assert.Equal(allowed, BackgroundService.FromDashboard(referrer));

    [Fact]
    public void The_wallpaper_page_may_not_connect_outside_its_folder()
    {
        Assert.Contains("connect-src 'self'", BackgroundService.WallpaperCsp);
        Assert.Contains("img-src 'self' data:", BackgroundService.WallpaperCsp);
    }

    [Fact]
    public void Only_files_inside_the_workshop_folder_are_served()
    {
        var workshop = Path.Combine(TestDataFolder.Root, "workshop-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Path.Combine(workshop, "123"));
        File.WriteAllText(Path.Combine(workshop, "123", "index.html"), "<html></html>");
        File.WriteAllText(Path.Combine(TestDataFolder.Root, "secret.html"), "secret");
        Assert.Equal(Path.Combine(workshop, "123", "index.html"), BackgroundService.WallpaperFile(workshop, new Uri("https://wallpaper.emberdeck.local/123/index.html")));
        Assert.Null(BackgroundService.WallpaperFile(workshop, new Uri("https://wallpaper.emberdeck.local/123/%2e%2e/%2e%2e/secret.html")));
        Assert.Null(BackgroundService.WallpaperFile(workshop, new Uri("https://wallpaper.emberdeck.local/123/missing.html")));
    }

    [Fact]
    public void Online_access_is_switched_per_wallpaper_and_only_for_real_ids()
    {
        var service = new BackgroundService();
        Assert.False(service.OnlineAllowed("4242"));
        service.SetOnline(JsonNode.Parse("""{ "id": "4242", "allowed": true }""")!);
        Assert.True(service.OnlineAllowed("4242"));
        Assert.True(new BackgroundService().OnlineAllowed("4242")); // kept in the data folder
        service.SetOnline(JsonNode.Parse("""{ "id": "4242", "allowed": false }""")!);
        Assert.False(service.OnlineAllowed("4242"));
        Assert.Throws<InvalidDataException>(() => service.SetOnline(JsonNode.Parse("""{ "id": "../x", "allowed": true }""")!));
    }
}

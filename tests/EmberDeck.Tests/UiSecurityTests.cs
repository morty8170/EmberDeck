using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The checks between dashboard and host with crafted values: look-alike hosts, other case, missing referrer.</summary>
public sealed class UiSecurityTests
{
    [Theory]
    [InlineData("https://emberdeck.local/index.html", true)]
    [InlineData("https://emberdeck.local/", true)]
    [InlineData("https://emberdeck.local.evil.example/", false)]
    [InlineData("https://emberdeck.localhost/", false)]
    [InlineData("https://emberdeck.local:8443/", false)]
    [InlineData("https://emberdeck.local%2F.evil.example/", false)]
    [InlineData("http://emberdeck.local/", false)]
    [InlineData("HTTPS://EMBERDECK.LOCAL/", false)]
    [InlineData("https://wallpaper.emberdeck.local/123/index.html", false)]
    [InlineData("https://photos.emberdeck.local/a", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void OnlyTheDashboardItselfSendsCommandsAndNavigates(string? uri, bool expected)
    {
        Assert.Equal(expected, UiSecurity.IsTrustedSource(uri));
        Assert.Equal(expected, UiSecurity.IsAllowedNavigation(uri));
        Assert.Equal(expected, UiSecurity.IsDashboardReferrer(uri));
    }

    [Theory]
    [InlineData("https://wallpaper.emberdeck.local/123/index.html", true)]
    [InlineData("https://myprojects.emberdeck.local/My%20Wallpaper/index.html", true)]
    [InlineData("https://wallpaper.emberdeck.local.evil.example/", false)]
    [InlineData("https://myprojects.emberdeck.local.evil.example/", false)]
    [InlineData("https://emberdeck.local/index.html", false)]
    [InlineData("https://example.com/", false)]
    [InlineData("about:blank", false)]
    [InlineData(null, false)]
    public void FramesOnlyShowWebWallpapers(string? uri, bool expected) => Assert.Equal(expected, UiSecurity.IsAllowedFrame(uri));

    [Theory]
    [InlineData("https://emberdeck.local/remote.html", true)]
    [InlineData("https://emberdeck.local/remote.html#preview", true)]
    [InlineData("https://emberdeck.local/remote.html#", true)]
    [InlineData("https://emberdeck.local/remote.html?x", false)]
    [InlineData("https://emberdeck.local/remote.html?x#preview", false)]
    [InlineData("https://emberdeck.local/remote.html/..", false)]
    [InlineData("https://emberdeck.local/remote.html/../index.html", false)]
    [InlineData("https://emberdeck.local/remote.html.evil", false)]
    [InlineData("https://emberdeck.local/remote.htmlx", false)]
    [InlineData("https://emberdeck.local//remote.html", false)]
    [InlineData("https://emberdeck.local/Remote.html", false)]
    [InlineData("https://emberdeck.local/REMOTE.HTML#preview", false)]
    [InlineData("HTTPS://EMBERDECK.LOCAL/remote.html", false)]
    [InlineData("https://emberdeck.local/index.html", false)]
    [InlineData("https://emberdeck.local/index.html#preview", false)]
    [InlineData("https://emberdeck.local/remote%2ehtml", false)]
    [InlineData("https://emberdeck.local/remote.html%23preview", false)]
    [InlineData("https://emberdeck.local./remote.html", false)]
    [InlineData("https://x@emberdeck.local/remote.html", false)]
    [InlineData("https://emberdeck.local/", false)]
    [InlineData("https://emberdeck.local.evil.example/remote.html", false)]
    [InlineData("https://emberdeck.local:8443/remote.html", false)]
    [InlineData("http://emberdeck.local/remote.html", false)]
    [InlineData("about:blank", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Preview_frame_exact_path_only(string? uri, bool expected)
    {
        // The live preview of "Handy & Tablet": exactly the phone page of the dashboard's own origin, a fragment
        // ("#preview") allowed, no query, no other path, no other case.
        Assert.Equal(expected, UiSecurity.IsPreviewFrame(uri));
        // The frame rule allows the web wallpapers and this one page; nothing else of the dashboard's origin.
        Assert.Equal(expected, UiSecurity.IsAllowedFrame(uri));
    }

    [Fact]
    public void ReleaseBuildsRemoveWebView2Overrides()
    {
        const string name = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS";
        var before = Environment.GetEnvironmentVariable(name);
        try
        {
            Environment.SetEnvironmentVariable(name, "--remote-debugging-port=9222");
            var removed = UiSecurity.ClearWebViewOverrides();
            Assert.Contains(name, removed, StringComparer.OrdinalIgnoreCase);
            Assert.Null(Environment.GetEnvironmentVariable(name));
            Assert.DoesNotContain(removed, r => r.Contains("9222"));
        }
        finally { Environment.SetEnvironmentVariable(name, before); }
    }

    [Theory]
    [InlineData(@"\\?\C:\Windows\explorer.exe")]   // device path to a real file: read before
    [InlineData(@"\\server.example\share\app.exe")]
    [InlineData(@"\\.\C:\Windows\explorer.exe")]
    [InlineData(@"Windows\explorer.exe")]
    public void IconsAreNotReadFromNetworkOrDevicePaths(string path) => Assert.Null(LauncherService.IconFromFile(path));

    /// <summary>The paths above do not exist, so nothing would come back without the check either: this one does.</summary>
    [Fact]
    public void AnIconThatIsThereIsNotReadThroughADevicePath()
    {
        var program = Path.Combine(Environment.SystemDirectory, "notepad.exe");
        Assert.NotNull(LauncherService.IconFromFile(program));
        foreach (var way in new[] { @"\\?\", @"\\.\" }) { Assert.True(File.Exists(way + program)); Assert.Null(LauncherService.IconFromFile(way + program)); }
    }

    [Fact]
    public void FpsServiceAnswersOnlyAboutTheClientsSession()
    {
        // Session of each process: 1 and 2 belong to session 1, 3 to session 2, 4 is gone (unknown).
        uint? SessionOf(int pid) => pid switch { 1 or 2 => 1u, 3 => 2u, _ => null };
        Assert.Equal([1, 2], FrameService.OwnSession([1, 2, 3, 4], 1u, SessionOf));
        Assert.Empty(FrameService.OwnSession([1, 2, 3], null, SessionOf));
        var presenting = new Dictionary<int, int> { [1] = 60, [3] = 144, [4] = 30 };
        Assert.Equal(new Dictionary<int, int> { [1] = 60 }, FrameService.OwnSession(presenting, 1u, SessionOf));
        Assert.Equal(new Dictionary<int, int> { [3] = 144 }, FrameService.OwnSession(presenting, 2u, SessionOf));
        Assert.Empty(FrameService.OwnSession(presenting, null, SessionOf));
    }
}

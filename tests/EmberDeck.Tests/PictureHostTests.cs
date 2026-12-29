using System.Text.RegularExpressions;
using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Tests;

/// <summary>The picture hosts without a folder mapping (photos, cover, games, icons, captures, phone): every request for their names is
/// intercepted, only a picture load over https reaches the store, anything else gets 403. Before, only picture loads were
/// intercepted and a fetch or a frame for such a name went to the network (multicast DNS lookup of a .local name).</summary>
public sealed class PictureHostTests
{
    [Theory]
    [InlineData("https://cover.emberdeck.local/0123456789abcdef", CoreWebView2WebResourceContext.Image, true)]
    [InlineData("https://COVER.emberdeck.local/0123456789abcdef", CoreWebView2WebResourceContext.Image, true)]
    [InlineData("https://cover.emberdeck.local/0123456789abcdef", CoreWebView2WebResourceContext.Fetch, false)]
    [InlineData("https://cover.emberdeck.local/0123456789abcdef", CoreWebView2WebResourceContext.XmlHttpRequest, false)]
    [InlineData("https://cover.emberdeck.local/", CoreWebView2WebResourceContext.Document, false)]
    [InlineData("https://cover.emberdeck.local/a", CoreWebView2WebResourceContext.Media, false)]
    [InlineData("https://cover.emberdeck.local/a", CoreWebView2WebResourceContext.Script, false)]
    [InlineData("https://cover.emberdeck.local/a", CoreWebView2WebResourceContext.Other, false)]
    [InlineData("https://cover.emberdeck.local:8443/0123456789abcdef", CoreWebView2WebResourceContext.Image, false)]
    [InlineData("http://cover.emberdeck.local/0123456789abcdef", CoreWebView2WebResourceContext.Image, false)]
    [InlineData("https://cover.emberdeck.local.evil.example/a", CoreWebView2WebResourceContext.Image, null)]
    [InlineData("https://evil.example/?next=https://cover.emberdeck.local/a", CoreWebView2WebResourceContext.Fetch, null)]
    [InlineData("https://photos.emberdeck.local/a", CoreWebView2WebResourceContext.Fetch, null)]
    [InlineData("https://emberdeck.local/index.html", CoreWebView2WebResourceContext.Document, null)]
    [InlineData("not an address", CoreWebView2WebResourceContext.Image, null)]
    public void OnlyPictureLoadsReachTheStoreEverythingElseIsRefused(string uri, CoreWebView2WebResourceContext context, bool? expected) =>
        Assert.Equal(expected, PictureHost.Serves(uri, CoverStore.Host, context));

    [Fact]
    public void TheFiltersCoverEveryWayToWriteTheName()
    {
        var patterns = PictureHost.Patterns(PhotoService.Host);
        foreach (var uri in new[] { "https://photos.emberdeck.local/0123456789abcdef/a.jpg", "https://photos.emberdeck.local:444/a", "http://photos.emberdeck.local/a", "http://photos.emberdeck.local:8080/a" })
            Assert.Contains(patterns, pattern => Glob(pattern, uri));
        Assert.DoesNotContain(patterns, pattern => Glob(pattern, "https://emberdeck.local/index.html"));
        Assert.DoesNotContain(patterns, pattern => Glob(pattern, "https://media.emberdeck.local/a.jpg"));
    }

    [Theory]
    [InlineData("PhotoService.cs")]
    [InlineData("CoverStore.cs")]
    [InlineData("GameArtStore.cs")]
    [InlineData("IconStore.cs")]
    [InlineData("Capture/CaptureLibrary.cs")]
    [InlineData("Remote/RemoteReceivedPictures.cs")]
    public void EveryPictureStoreTakesAllRequestsForItsName(string file)
    {
        var source = Repository.Read($"src/EmberDeck/Services/{file}");
        Assert.Contains("PictureHost.Attach(core, Host, OnRequest);", source);
        Assert.DoesNotContain("AddWebResourceRequestedFilter", source);
        // The gate comes first in the handler; the referrer check (only the dashboard itself gets pictures) stays.
        var handler = source[source.IndexOf("private void OnRequest", StringComparison.Ordinal)..];
        Assert.Matches(@"^private void OnRequest[^{]+\{\s+if \(_core == null \|\| PictureHost\.Serves\(e\.Request\.Uri, Host, e\.ResourceContext\) is not \{ \} picture\) return;\s+if \(!picture\) \{ PictureHost\.Refuse\(_core, e, (""[\w-]+""|Area)\); return; \}", handler);
        // The icon store checks through its Serve method (tested directly in IconStoreTests), the others inline.
        var check = Regex.IsMatch(handler, @"= Serve\(e\.Request\.Uri, ") ? source[source.IndexOf("internal byte[]? Serve(", StringComparison.Ordinal)..] : handler;
        Assert.Matches(@"UiSecurity\.IsDashboardReferrer\(referrer\)|referrer\.StartsWith\(Origin \+ ""/"", StringComparison\.Ordinal\)", check);
    }

    [Fact]
    public void PictureHostsAreInterceptedForEveryKindOfRequest()
    {
        var source = Repository.Read("src/EmberDeck/Services/PictureHost.cs");
        Assert.Contains("core.AddWebResourceRequestedFilter(pattern, CoreWebView2WebResourceContext.All);", source);
        // No service narrows a filter to pictures again (that let other requests go to the network).
        foreach (var path in Directory.EnumerateFiles(Path.Combine(Repository.Root, "src", "EmberDeck"), "*.cs", SearchOption.AllDirectories)
            .Where(path => !path.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}", StringComparison.Ordinal) && !path.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}", StringComparison.Ordinal)))
            Assert.DoesNotMatch(@"AddWebResourceRequestedFilter\([^;]*WebResourceContext\.Image\)", File.ReadAllText(path));
    }

    private static bool Glob(string pattern, string text) =>
        Regex.IsMatch(text, "^" + Regex.Escape(pattern).Replace(@"\*", ".*").Replace(@"\?", ".") + "$");
}

using System.Diagnostics;
using System.Text;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Hostile input from the internet (feeds, pictures) and parallel token renewals stay harmless.</summary>
public sealed class RobustnessTests
{
    [Fact]
    public void Feed_text_with_thousands_of_unclosed_script_tags_is_cleaned_quickly()
    {
        // 320,000 characters took about a minute before (the lazy script/style pattern is quadratic).
        var hostile = string.Concat(Enumerable.Repeat("<script>", 40_000));
        var watch = Stopwatch.StartNew();
        FeedService.Plain(hostile);
        // Real time is the subject: a fraction of a second against about a minute, so 15 seconds tell them apart on a busy PC too.
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(15), $"took {watch.Elapsed}");
        // A whole feed of such entries still parses (entries without summary instead of failing).
        var xml = "<?xml version=\"1.0\"?><rss version=\"2.0\"><channel><title>T</title>"
            + string.Concat(Enumerable.Range(0, 3).Select(i => $"<item><title>Eintrag {i}</title><description>{System.Net.WebUtility.HtmlEncode(hostile)}</description></item>"))
            + "</channel></rss>";
        watch.Restart();
        var feed = FeedService.Parse(Encoding.UTF8.GetBytes(xml), new Uri("https://example.com/feed"));
        Assert.Equal(3, feed.Items.Count);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(45), $"took {watch.Elapsed}"); // three of them: about three minutes before
        // Normal text is cleaned as before.
        Assert.Equal("Hallo Welt", FeedService.Plain("<p>Hallo <script>x()</script><b>Welt</b></p>"));
    }

    private static byte[] GrayPng(int width, int height)
    {
        var bitmap = BitmapSource.Create(width, height, 96, 96, PixelFormats.Gray8, null, new byte[width * height], width);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var stream = new MemoryStream();
        encoder.Save(stream);
        return stream.ToArray();
    }

    [Fact]
    public void Picture_with_huge_dimensions_is_refused_before_decoding_and_normal_ones_are_scaled()
    {
        // 5,000 × 4,000 pixels in a small file: over the 16-megapixel limit, never decoded.
        var bomb = GrayPng(5000, 4000);
        Assert.True(bomb.Length < 1_000_000);
        Assert.Null(GameService.Thumbnail(bomb, 240));
        var thumb = GameService.Thumbnail(GrayPng(1200, 800), 240);
        Assert.NotNull(thumb);
        var frame = BitmapDecoder.Create(new MemoryStream(thumb!), BitmapCreateOptions.None, BitmapCacheOption.OnLoad).Frames[0];
        Assert.Equal(240, Math.Min(frame.PixelWidth, frame.PixelHeight));
        Assert.Equal(360, Math.Max(frame.PixelWidth, frame.PixelHeight));
    }

    [Fact]
    public async Task Parallel_callers_share_one_token_renewal()
    {
        var renew = new RenewOnce<string>();
        string? token = null;
        var renewals = 0;
        async Task<string> Renew() { Interlocked.Increment(ref renewals); await Task.Delay(100); token = "fresh"; return token; }
        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => Task.Run(() => renew.GetAsync(() => token, Renew))));
        Assert.All(results, r => Assert.Equal("fresh", r));
        Assert.Equal(1, renewals);
        token = null;
        await renew.GetAsync(() => token, Renew);
        Assert.Equal(2, renewals);
    }
}

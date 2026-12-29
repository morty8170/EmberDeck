using EmberDeck.Services;

namespace EmberDeck.Tests;

[Collection("AppPaths")] // reads its line back from the log every other test writes to: alone, so no write is lost or in the way
public sealed class LogScrubTests
{
    [Theory]
    [InlineData(@"cannot open D:\Data\someone\notes\x.json", "cannot open <path>")]
    [InlineData(@"share \\nas.example.com\media\music\a.flac missing", "share <path> missing")]
    [InlineData("GET https://api.example.com/v1/me?access_token=abc123#frag failed", "GET https://api.example.com/v1/me failed")]
    [InlineData("mail to person@example.com bounced", "mail to <email> bounced")]
    [InlineData("hash 0123456789abcdef0123456789abcdef0123 ok", "hash <token> ok")]
    [InlineData("Bearer eyJhbGciOiJIUzI1NiJ9abcdefghijklmnop0123456789", "Bearer <token>")]
    [InlineData("/v1/me/player wait 3 s", "/v1/me/player wait 3 s")]
    [InlineData("rate limit /repos/example/project/actions/runs", "rate limit /repos/example/project/actions/runs")]
    public void PersonalPatternsAreRemoved(string input, string expected) => Assert.Equal(expected, Log.Scrub(input, "nobody-here"));

    [Fact]
    public void TheWindowsUserNameIsRemovedInAnyCase()
    {
        Assert.Equal("device of <user> busy", Log.Scrub("device of ExampleUser busy", "exampleuser"));
        // Very short names would also hit ordinary words.
        Assert.Equal("api call", Log.Scrub("api call", "ap"));
    }

    [Fact]
    public void ErrorWritesOnlyTheScrubbedDetail()
    {
        var token = string.Concat(Enumerable.Repeat("0a1b", 10)); // built here, so secret scanners see no literal
        Log.Error("scrub-test", new InvalidOperationException(), @"D:\Data\someone\secret.txt token=" + token);
        var line = TestDataFolder.LogLines().Last(l => l.Contains("\"scrub-test\""));
        Assert.DoesNotContain("someone", line);
        Assert.DoesNotContain(token, line);
        Assert.StartsWith("<path> token=<token>", System.Text.Json.Nodes.JsonNode.Parse(line)!["detail"]!.GetValue<string>());
    }

    [Fact]
    public void SelfTestReportExistsOnlyInDebugBuilds()
    {
        // The raw self-test report has no redaction; release builds must not offer it (like --inspect-ui).
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "src", "EmberDeck", "App.xaml.cs"))) dir = dir.Parent;
        Assert.NotNull(dir);
        var app = File.ReadAllText(Path.Combine(dir!.FullName, "src", "EmberDeck", "App.xaml.cs"));
        Assert.Matches(@"(?s)#if DEBUG(?:(?!#endif).)*Diagnostics\.RunAsync", app);
    }
}

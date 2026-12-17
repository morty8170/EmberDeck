namespace EmberDeck.Tests;

/// <summary>The README's "Download for Windows" button starts the download at once:
/// releases/latest/download/EmberDeck-Setup.exe. GitHub forwards that address to the newest release only while every
/// release carries a file of exactly that name, so the build makes it (before the signed checksum list), the artifact
/// check allows it and compares it with the versioned setup, and publishing refuses a release or draft without it.</summary>
public sealed class DirectDownloadTests
{
    /// <summary>The button links a file, never the release page: the fixed address, or (until a published release has
    /// EmberDeck-Setup.exe) one release's versioned setup that Prepare-Release.ps1 later switches.</summary>
    [Theory]
    [InlineData("README.md")]
    [InlineData("README.de.md")]
    public void The_download_button_starts_the_download_of_the_setup(string readme)
    {
        Assert.Matches("<a href=\"\\.\\./\\.\\./releases/(latest/download/EmberDeck-Setup|download/v(\\d+\\.\\d+\\.\\d+)/EmberDeck-Setup-\\2)\\.exe\"><img src=\"docs/assets/download-", Repository.Read(readme));
    }

    [Fact]
    public void Every_release_carries_the_fixed_name_setup_and_publishing_refuses_one_without_it()
    {
        var build = Repository.Read("scripts/Build.ps1");
        var copy = build.IndexOf("if (-not $TestBuild) { Copy-Item -LiteralPath $setup -Destination (Join-Path $release 'EmberDeck-Setup.exe') }", StringComparison.Ordinal);
        Assert.True(copy > 0, "Build.ps1 no longer makes EmberDeck-Setup.exe");
        Assert.True(copy > build.IndexOf("Sign-File $setup", StringComparison.Ordinal), "the copy must be made after the setup is signed");
        Assert.True(copy < build.IndexOf("'SHA256SUMS.txt'), $sums", StringComparison.Ordinal), "the copy must be in the checksum list");

        var check = Repository.Read("scripts/security/Test-ReleaseArtifacts.ps1");
        Assert.Contains("'^EmberDeck-Setup\\.exe$'", check);
        Assert.Contains("EmberDeck-Setup.exe ist keine exakte Kopie", check);

        var publish = Repository.Read("scripts/release/Publish-Release.ps1");
        Assert.Contains("EmberDeck-Setup.exe missing in", publish);
        Assert.Contains("-in 'EmberDeck-Setup.exe', 'SHA256SUMS.txt'", publish);
        Assert.Contains("$assetNames -notcontains 'EmberDeck-Setup.exe'", publish);
        Assert.Contains("`EmberDeck-Setup.exe`", Repository.Read("scripts/release/release-notes.template.md"));
    }
}

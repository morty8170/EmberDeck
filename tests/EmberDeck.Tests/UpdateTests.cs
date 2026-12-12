using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class UpdateTests
{
    private static (UpdateService service, ECDsa key) Service()
    {
        var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var p = key.ExportParameters(false);
        return (new UpdateService(new HttpClient(), Convert.ToBase64String([.. p.Q.X!, .. p.Q.Y!]), "0.17.0"), key);
    }
    private static byte[] Sums(string name, byte[] installer) => Encoding.UTF8.GetBytes($"{Convert.ToHexString(SHA256.HashData(installer)).ToLowerInvariant()}  {name}\nabcd  CHANGELOG.md\n");
    private static byte[] Signature(ECDsa key, byte[] sums) => Encoding.ASCII.GetBytes(Convert.ToBase64String(key.SignData(sums, HashAlgorithmName.SHA256)) + "\n");

    [Theory]
    [InlineData("v0.18.0", true)]
    [InlineData("0.18.0", true)]
    [InlineData("v0.18.0-beta.1", false)]
    [InlineData("v18", false)]
    [InlineData("latest", false)]
    public void Only_plain_versions_count(string tag, bool ok) => Assert.Equal(ok, UpdateService.TryVersion(tag, out _));

    [Theory]
    [InlineData("0.18.0", "0.17.0", true)]
    [InlineData("0.17.1", "0.17.0", true)]
    [InlineData("0.17.0", "0.17.0", false)]
    [InlineData("0.16.9", "0.17.0", false)]
    [InlineData("1.0.0", "0.17.0+abc", true)]
    // SemVer: the release is newer than a pre-release of the same version, not than a later one.
    [InlineData("0.18.0", "0.18.0-beta.1", true)]
    [InlineData("0.18.0", "0.18.0-rc.2+build5", true)]
    [InlineData("0.17.9", "0.18.0-beta.1", false)]
    [InlineData("0.18.0", "0.18.0+build5", false)]
    public void Newer_means_a_higher_version(string candidate, string current, bool newer) => Assert.Equal(newer, UpdateService.IsNewer(candidate, current));

    [Fact]
    public void Releases_only_take_files_and_pages_from_the_EmberDeck_repository()
    {
        var (service, key) = Service(); using var _ = key;
        var prefix = $"https://github.com/{UpdateService.Repository}/releases/download/v0.18.0/";
        service.Apply(JsonNode.Parse($$"""
        { "tag_name": "v0.18.0", "draft": false, "prerelease": false, "html_url": "https://github.com/{{UpdateService.Repository}}/releases/tag/v0.18.0", "body": "Notes",
          "assets": [ { "name": "SHA256SUMS.txt", "browser_download_url": "{{prefix}}SHA256SUMS.txt", "size": 400 },
                      { "name": "EmberDeck-Setup-0.18.0-silent.exe", "browser_download_url": "https://example.com/evil.exe", "size": 10 } ] }
        """)!);
        var state = service.Snapshot();
        Assert.Equal("0.18.0", (string?)state["latest"]);
        Assert.StartsWith($"https://github.com/{UpdateService.Repository}/releases/", (string?)state["page"]);
        // The installer link points elsewhere: it is not taken, so installing would stop before downloading.
        var assets = typeof(UpdateService).GetField("_assets", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance)!.GetValue(service) as System.Collections.IDictionary;
        Assert.True(assets!.Contains("SHA256SUMS.txt"));
        Assert.False(assets.Contains("EmberDeck-Setup-0.18.0-silent.exe"));
    }

    [Fact]
    public void Prereleases_and_foreign_pages_are_ignored()
    {
        var (service, key) = Service(); using var _ = key;
        service.Apply(JsonNode.Parse("""{ "tag_name": "v0.19.0", "prerelease": true, "html_url": "https://example.com/" }""")!);
        Assert.Null((string?)service.Snapshot()["latest"]);
        service.Apply(JsonNode.Parse("""{ "tag_name": "v0.19.0", "html_url": "https://example.com/releases/" }""")!);
        Assert.Equal("0.19.0", (string?)service.Snapshot()["latest"]);
        Assert.Null((string?)service.Snapshot()["page"]);
    }

    [Fact]
    public void A_signed_list_with_the_right_hash_passes()
    {
        var (service, key) = Service(); using var _ = key;
        var installer = Encoding.UTF8.GetBytes("installer bytes");
        var sums = Sums("EmberDeck-Setup-0.18.0-silent.exe", installer);
        service.Verify(sums, Signature(key, sums), "EmberDeck-Setup-0.18.0-silent.exe", SHA256.HashData(installer));
    }

    [Fact]
    public void A_list_signed_with_another_key_is_refused()
    {
        var (service, key) = Service(); using var _ = key;
        using var other = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        var installer = Encoding.UTF8.GetBytes("installer bytes");
        var sums = Sums("EmberDeck-Setup-0.18.0-silent.exe", installer);
        Assert.ThrowsAny<Exception>(() => service.Verify(sums, Signature(other, sums), "EmberDeck-Setup-0.18.0-silent.exe", SHA256.HashData(installer)));
    }

    [Fact]
    public void A_changed_list_or_installer_is_refused()
    {
        var (service, key) = Service(); using var _ = key;
        var installer = Encoding.UTF8.GetBytes("installer bytes");
        var sums = Sums("EmberDeck-Setup-0.18.0-silent.exe", installer);
        var signature = Signature(key, sums);
        var changed = (byte[])sums.Clone(); changed[0] ^= 1;
        Assert.ThrowsAny<Exception>(() => service.Verify(changed, signature, "EmberDeck-Setup-0.18.0-silent.exe", SHA256.HashData(installer)));
        Assert.ThrowsAny<Exception>(() => service.Verify(sums, signature, "EmberDeck-Setup-0.18.0-silent.exe", SHA256.HashData(Encoding.UTF8.GetBytes("other"))));
        Assert.ThrowsAny<Exception>(() => service.Verify(sums, signature, "EmberDeck-Setup-0.19.0-silent.exe", SHA256.HashData(installer)));
    }

    [Fact]
    public void Without_a_built_in_key_nothing_is_installed()
    {
        var service = new UpdateService(new HttpClient(), "", "0.17.0");
        Assert.ThrowsAny<Exception>(() => service.Verify([1], [1], "x", [1]));
    }

    [Theory]
    [InlineData("https://api.github.com/repos/x/y/releases/latest", true)]
    [InlineData("https://github.com/x/y/releases/download/v1.0.0/a.exe", true)]
    [InlineData("https://objects.githubusercontent.com/abc", true)]
    [InlineData("https://release-assets.githubusercontent.com/abc", true)]
    [InlineData("http://github.com/x/y", false)]
    [InlineData("https://github.com.example.com/x", false)]
    [InlineData("https://github.com:8443/x", false)]
    [InlineData("https://example.com/setup.exe", false)]
    public void Downloads_and_redirects_stay_on_GitHub(string url, bool allowed) => Assert.Equal(allowed, UpdateService.AllowedUrl(new Uri(url)));

    [Fact]
    public void The_publisher_check_reads_only_valid_signatures_and_compares_exactly()
    {
        // No certificate is made here: an unsigned file, a missing one, and the Microsoft-signed runtime library.
        var unsigned = Path.Combine(TestDataFolder.Root, "unsigned-" + Guid.NewGuid().ToString("N") + ".exe");
        File.WriteAllBytes(unsigned, Encoding.UTF8.GetBytes("not a signed program"));
        try
        {
            Assert.Null(Authenticode.ValidSigner(unsigned));
            Assert.False(Authenticode.SignedBy(unsigned, _ => true));
        }
        finally { File.Delete(unsigned); }
        Assert.Null(Authenticode.ValidSigner(Path.Combine(TestDataFolder.Root, "missing.exe")));
        Assert.Null(Authenticode.ValidSigner(null));
        // The .NET runtime library is signed by Microsoft (its common name is Microsoft's business, so it is only read).
        var runtime = typeof(object).Assembly.Location;
        var signer = Authenticode.ValidSigner(runtime);
        Assert.NotNull(signer);
        Assert.Equal("Microsoft Corporation", signer.Value.Organization);
        Assert.True(Authenticode.SignedBy(runtime, Authenticode.Signer(signer.Value.Organization, signer.Value.CommonName), checkRevocation: false));
        Assert.False(Authenticode.SignedBy(runtime, Authenticode.Signer(signer.Value.Organization, signer.Value.CommonName + " "), checkRevocation: false));
        Assert.False(Authenticode.SignedBy(runtime, Authenticode.Signer("Microsoft", signer.Value.CommonName), checkRevocation: false));
        Assert.False(Authenticode.SignedBy(runtime, Authenticode.Signer(null, signer.Value.CommonName), checkRevocation: false));
    }

    [Fact]
    public void The_release_key_is_built_in() => Assert.Equal(64, Convert.FromBase64String(UpdateService.PublicKey).Length);

    [Fact]
    public void The_reserve_key_is_empty_or_another_P256_key()
    {
        // Empty until UpdateSigningKey.ps1 -NewReserve created it; then a second, different key.
        if (UpdateService.ReservePublicKey.Length == 0) return;
        Assert.Equal(64, Convert.FromBase64String(UpdateService.ReservePublicKey).Length);
        Assert.NotEqual(UpdateService.PublicKey, UpdateService.ReservePublicKey);
    }

    [Fact]
    public void Checking_is_on_unless_switched_off()
    {
        Assert.True(UpdateService.Enabled(null));
        Assert.True(UpdateService.Enabled(JsonNode.Parse("""{ "settings": {} }""")));
        Assert.False(UpdateService.Enabled(JsonNode.Parse("""{ "settings": { "updateCheck": false } }""")));
        // Update mode (0.17): "auto" (default) and "manual" check, "off" does not; the mode wins over the old switch.
        Assert.True(UpdateService.Enabled(JsonNode.Parse("""{ "settings": { "updateMode": "auto" } }""")));
        Assert.True(UpdateService.Enabled(JsonNode.Parse("""{ "settings": { "updateMode": "manual" } }""")));
        Assert.False(UpdateService.Enabled(JsonNode.Parse("""{ "settings": { "updateMode": "off" } }""")));
        Assert.True(UpdateService.Enabled(JsonNode.Parse("""{ "settings": { "updateMode": "manual", "updateCheck": false } }""")));
    }

    [Fact]
    public void Language_follows_the_setup_or_windows()
    {
        Assert.Equal("en", Loc.Initial(["--first-run", "--language=en"]));
        Assert.Equal("de", Loc.Initial(["--language=de"]));
        Assert.Contains(Loc.Initial(["--language=fr"]), new[] { "de", "en" });
    }
}

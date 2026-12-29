using System.Security.Cryptography;
using System.Text;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

// The setup front end (src/EmberDeck.Setup, .NET Framework) shares Engine.cs with this project as a linked file,
// so its security rules are tested here.
public sealed class SetupEngineTests
{
    [Theory]
    [InlineData(2, false, true)]  // cancelled before the installation started
    [InlineData(5, false, true)]  // cancelled while copying (rolled back)
    [InlineData(7, true, true)]   // PrepareToInstall stopped because the window asked to cancel
    [InlineData(7, false, false)] // PrepareToInstall stopped for another reason: an error page, not "cancelled"
    [InlineData(4, true, false)]  // a real error stays an error even after a cancel request
    [InlineData(8, false, false)] // restart needed
    public void InnoExitCodesThatMeanCancelled(int code, bool requested, bool cancelled) =>
        Assert.Equal(cancelled, Engine.IsCancelExit(code, requested));

    [Fact]
    public void CancelSignalWritesTheFileTheEngineWatches()
    {
        var folder = Path.Combine(Path.GetTempPath(), "EmberDeck.CancelTest." + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var signal = new Engine.CancelSignal { File = Path.Combine(folder, "cancel.txt") };
            Assert.False(File.Exists(signal.File));
            signal.Request();
            Assert.True(signal.Requested);
            Assert.True(File.Exists(signal.File));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void ExtractedEngineMatchesItsHashAndStaysLockedAgainstChanges()
    {
        var bytes = Encoding.ASCII.GetBytes("EmberDeck engine test bytes");
        var payload = new PayloadInfo { EngineSha256 = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant() };
        var locked = Engine.ExtractEngine(payload, new MemoryStream(bytes));
        var folder = Path.GetDirectoryName(locked.Name)!;
        try
        {
            // Other programs may read and run the file, but not change, replace or delete it while Setup holds it.
            using (var reader = new FileStream(locked.Name, FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.Equal(bytes.Length, reader.Length);
            Assert.Throws<IOException>(() => new FileStream(locked.Name, FileMode.Open, FileAccess.Write, FileShare.ReadWrite).Dispose());
            Assert.Throws<IOException>(() => File.Delete(locked.Name));
            Assert.Throws<IOException>(() => File.Move(locked.Name, locked.Name + ".old"));
        }
        finally { locked.Dispose(); Directory.Delete(folder, true); }
    }

    [Theory]
    [InlineData("0000000000000000000000000000000000000000000000000000000000000000")]
    [InlineData("")]
    public void EngineWithWrongOrMissingHashIsRefusedAndRemoved(string hash)
    {
        // A folder of its own: in the temp folder a second suite or a setup at the same moment puts its folders as well.
        var temp = Directory.CreateDirectory(Path.Combine(TestDataFolder.Root, "setup-" + Guid.NewGuid().ToString("N"))).FullName;
        var error = Assert.Throws<InvalidOperationException>(() => Engine.ExtractEngine(new PayloadInfo { EngineSha256 = hash }, new MemoryStream([1, 2, 3]), temp));
        Assert.Matches("Prüfsumme|checksum", error.Message); // German or English, after the Windows language
        Assert.Empty(Directory.GetFileSystemEntries(temp));
        // With the right hash that is where it goes.
        using (Engine.ExtractEngine(new PayloadInfo { EngineSha256 = Convert.ToHexString(SHA256.HashData(new byte[] { 1, 2, 3 })).ToLowerInvariant() }, new MemoryStream([1, 2, 3]), temp))
            Assert.StartsWith("EmberDeckSetup-", Path.GetFileName(Assert.Single(Directory.GetDirectories(temp))));
        Directory.Delete(temp, true);
    }

    [Fact]
    public void AllUsersInstallsGoOnlyBelowProgramFiles()
    {
        var programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        Assert.True(Engine.AllowedAllUsersDirectory(Path.Combine(programFiles, "EmberDeck")));
        Assert.True(Engine.AllowedAllUsersDirectory(Path.Combine(programFiles, "Tools", "EmberDeck") + "\\"));
        Assert.False(Engine.AllowedAllUsersDirectory(programFiles));
        Assert.False(Engine.AllowedAllUsersDirectory(Path.Combine(Path.GetPathRoot(programFiles)!, "EmberDeck")));
        Assert.False(Engine.AllowedAllUsersDirectory(programFiles + @"\..\EmberDeck"));
        Assert.False(Engine.AllowedAllUsersDirectory(programFiles + " Evil\\EmberDeck"));
        Assert.False(Engine.AllowedAllUsersDirectory(@"\\server.example\share\EmberDeck"));
    }

    [Fact]
    public void PawnIoHashIsTheSameInSetupAndInTheElevatedEngine()
    {
        // The front end checks the download, the elevated Inno engine checks the same file again before running it.
        var iss = File.ReadAllText(Path.Combine(RepositoryRoot(), "installer", "EmberDeck.iss"));
        Assert.Contains($"#define PawnIoSha256 \"{PawnIoDriver.Sha256}\"", iss);
        Assert.Matches("^[0-9a-f]{64}$", PawnIoDriver.Sha256);
        Assert.StartsWith("https://github.com/namazso/PawnIO.Setup/releases/download/" + PawnIoDriver.Version + "/", PawnIoDriver.Url);
    }

    [Fact]
    public void DownloadedDriverIsUsedOnlyWhenSizeAndHashMatchAndStaysLocked()
    {
        var folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Tests.PawnIo." + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var file = Path.Combine(folder, "PawnIO_setup.exe");
        var bytes = Encoding.ASCII.GetBytes("not the real driver installer");
        File.WriteAllBytes(file, bytes);
        try
        {
            var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
            Assert.Null(PawnIoDriver.Verify(file));                                          // pinned hash/size: no
            Assert.Null(PawnIoDriver.Verify(file, hash, bytes.Length + 1, checkSignature: false)); // wrong size: no
            Assert.Null(PawnIoDriver.Verify(file, hash, bytes.Length, checkSignature: true));      // unsigned: no
            using var locked = PawnIoDriver.Verify(file, hash, bytes.Length, checkSignature: false)!;
            Assert.Throws<IOException>(() => new FileStream(file, FileMode.Open, FileAccess.Write, FileShare.ReadWrite).Dispose());
            Assert.Throws<IOException>(() => File.Delete(file));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Fact]
    public void RealPawnIoInstallerPassesTheCheckWhenProvided()
    {
        // Optional live check: EMBERDECK_PAWNIO_FILE = path of the official PawnIO_setup.exe (not part of the repository).
        var file = Environment.GetEnvironmentVariable("EMBERDECK_PAWNIO_FILE");
        if (string.IsNullOrEmpty(file)) return;
        using var locked = PawnIoDriver.Verify(file);
        Assert.NotNull(locked);
    }

    [Theory]
    [InlineData("CN=namazso.eu, O=namazso, L=Debrecen, C=HU", true)]
    [InlineData("CN=namazso.eu.evil, O=namazso, C=HU", false)]
    [InlineData("CN=namazso.eu, O=namazso fake, C=HU", false)]
    [InlineData("CN=Microsoft Corporation, O=Microsoft Corporation, C=US", false)]
    [InlineData("CN=Evil, O=\"Evil, O=namazso, CN=namazso.eu, X=\"", false)]
    public void PawnIoMustBeSignedByItsAuthorExactly(string subject, bool expected)
    {
        using var certificate = Certificate(subject);
        Assert.Equal(expected, PawnIoDriver.NamazsoSigner(certificate));
    }

    /// <summary>A throw-away self-signed certificate with exactly this subject (only its name attributes are read).</summary>
    private static System.Security.Cryptography.X509Certificates.X509Certificate2 Certificate(string subject)
    {
        using var key = System.Security.Cryptography.ECDsa.Create();
        var request = new System.Security.Cryptography.X509Certificates.CertificateRequest(new System.Security.Cryptography.X509Certificates.X500DistinguishedName(subject), key, System.Security.Cryptography.HashAlgorithmName.SHA256);
        return request.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-1), DateTimeOffset.UtcNow.AddMinutes(5));
    }

    [Fact]
    public void UninstallRemovesEveryCredentialTheAppWrites()
    {
        // "Delete settings and credentials" on uninstall has to know every "EmberDeck/<name>" entry the host stores; the
        // host can only write names of that one list (CredentialStore.Own), also names built at run time.
        var root = RepositoryRoot();
        var iss = File.ReadAllText(Path.Combine(root, "installer", "EmberDeck.iss"));
        Assert.Contains("github-token", EmberDeck.Services.CredentialStore.Own);
        foreach (var name in EmberDeck.Services.CredentialStore.Own) Assert.Contains($"/delete:EmberDeck/{name}'", iss);
        var literals = Directory.GetFiles(Path.Combine(root, "src", "EmberDeck"), "*.cs", SearchOption.AllDirectories)
            .SelectMany(file => System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(file), "CredentialStore\\.Write\\(\"([a-z0-9-]+)\"").Select(m => m.Groups[1].Value))
            .Distinct().ToArray();
        foreach (var name in literals) Assert.Contains(name, EmberDeck.Services.CredentialStore.Own);
    }

    [Fact]
    public void SetupAndUninstallerSayWhatStaysAndHowToSwitch()
    {
        // Structural check of the WPF front end (SetupLayoutTests measures it) and the Inno messages.
        var root = RepositoryRoot();
        var window = File.ReadAllText(Path.Combine(root, "src", "EmberDeck.Setup", "MainWindow.xaml.cs"));
        // An update passes no tasks to the engine: the desktop tick is hidden like the update tick.
        Assert.Contains("UpdatesBox.Visibility = DesktopBox.Visibility = _existing == null ? Visibility.Visible : Visibility.Collapsed;", window);
        // The locked choice says how to switch between "for all users" and "just for me".
        Assert.Contains("ScopeLockedText.Visibility = _existing != null ? Visibility.Visible : Visibility.Collapsed;", window);
        Assert.Contains("x:Name=\"ScopeLockedText\"", File.ReadAllText(Path.Combine(root, "src", "EmberDeck.Setup", "MainWindow.xaml")));
        // The driver tick itself says that PawnIO stays.
        Assert.Contains("bleibt beim Entfernen von EmberDeck erhalten)\",", window);
        Assert.Contains("stays when EmberDeck is removed)\");", window);
        var iss = File.ReadAllText(Path.Combine(root, "installer", "EmberDeck.iss"));
        // Whatever is answered about the settings, only the data folder goes.
        Assert.DoesNotContain("{userpictures}", iss, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("{uservideos}", iss, StringComparison.OrdinalIgnoreCase);
        foreach (var language in new[] { "english", "german" })
        {
            var line = iss.Split('\n').Single(l => l.StartsWith(language + ".UninstalledAll=", StringComparison.Ordinal));
            Assert.Contains("PawnIO", line);
            Assert.Contains("Remove-LocalGroupMember -SID S-1-5-32-559", line);
            // Pictures and clips are the person's own files, and nobody deletes them.
            Assert.Contains(language == "german" ? "Screenshots und Clips bleiben, wo sie sind" : "Screenshots and clips stay where they are", line);
            Assert.Contains(@"\EmberDeck", line);
        }
    }

    [Fact]
    public void OnlyListedCredentialNamesCanBeWritten()
    {
        // Refused before anything reaches the Windows credential store.
        var refused = Assert.Throws<ArgumentException>(() => EmberDeck.Services.CredentialStore.Write("not-listed-key", "value"));
        Assert.DoesNotContain("value", refused.Message);
    }

    [Theory]
    [InlineData("0.25.2", "0.25.10", -1)]
    [InlineData("0.26.0", "0.26.0-beta.1", 1)]
    [InlineData("0.26.0-beta.2", "0.26.0-beta.10", -1)]
    [InlineData("0.26.0-alpha", "0.26.0-alpha.1", -1)]
    [InlineData("0.26.0-1", "0.26.0-alpha", -1)]
    [InlineData("1.0.0+build.5", "1.0.0", 0)]
    [InlineData("v1.2.3", "1.2.3", 0)]
    public void SetupAndUpdaterOrderVersionsBySemVer(string a, string b, int expected)
    {
        Assert.Equal(expected, Math.Sign(EmberDeck.Services.SemVer.Compare(a, b)!.Value));
        Assert.Equal(-expected, Math.Sign(EmberDeck.Services.SemVer.Compare(b, a)!.Value));
    }

    [Theory]
    [InlineData("1.2")]
    [InlineData("1.2.3.4")]
    [InlineData("1.2.x")]
    [InlineData("1.2.3-")]
    [InlineData("1.2.3-beta..1")]
    [InlineData("")]
    public void NotAVersionHasNoOrder(string text) => Assert.Null(EmberDeck.Services.SemVer.Compare(text, "1.0.0"));

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }

    [Theory]
    [InlineData("CN=Microsoft Corporation, O=Microsoft Corporation, L=Redmond, S=Washington, C=US", true)]
    [InlineData("CN=Microsoft Corporation, O=Microsoft Corporation Fake, L=Redmond, C=US", false)]
    [InlineData("CN=Contoso, O=Microsoft Corporation Ltd, C=US", false)]
    [InlineData("CN=Example, OU=O=Microsoft Corporation, C=US", false)]
    // One quoted organisation that contains the text of both attributes: passed the old comma split of the subject.
    [InlineData("CN=Contoso, O=\"Contoso, O=Microsoft Corporation, CN=Microsoft Corporation, X=\", C=US", false)]
    public void WebView2DownloadMustBeSignedByMicrosoftExactly(string subject, bool expected)
    {
        using var certificate = Certificate(subject);
        Assert.Equal(expected, Engine.MicrosoftSigner(certificate));
    }

    [Theory]
    [InlineData(4551, true)]  // Smart App Control / App Control for Business
    [InlineData(1260, true)]  // AppLocker, software restriction policy
    [InlineData(1223, false)] // UAC declined: has its own message
    [InlineData(2, false)]
    public void SetupExplainsAStartBlockedByWindows(int code, bool expected) => Assert.Equal(expected, Engine.BlockedByWindows(new System.ComponentModel.Win32Exception(code)));
}

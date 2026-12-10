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
        var before = Directory.GetDirectories(Path.GetTempPath(), "EmberDeckSetup-*").Length;
        var error = Assert.Throws<InvalidOperationException>(() => Engine.ExtractEngine(new PayloadInfo { EngineSha256 = hash }, new MemoryStream([1, 2, 3])));
        Assert.Matches("Prüfsumme|checksum", error.Message); // German or English, after the Windows language
        Assert.True(Directory.GetDirectories(Path.GetTempPath(), "EmberDeckSetup-*").Length <= before);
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
    public void PawnIoMustBeSignedByItsAuthorExactly(string subject, bool expected) => Assert.Equal(expected, PawnIoDriver.NamazsoSubject(subject));

    [Fact]
    public void UninstallRemovesEveryCredentialTheAppWrites()
    {
        // "Delete settings and credentials" on uninstall has to know every "EmberDeck/<name>" entry the host stores.
        var root = RepositoryRoot();
        var iss = File.ReadAllText(Path.Combine(root, "installer", "EmberDeck.iss"));
        var names = Directory.GetFiles(Path.Combine(root, "src", "EmberDeck"), "*.cs", SearchOption.AllDirectories)
            .SelectMany(file => System.Text.RegularExpressions.Regex.Matches(File.ReadAllText(file), "CredentialStore\\.Write\\(\"([a-z0-9-]+)\"").Select(m => m.Groups[1].Value))
            .Distinct().ToArray();
        Assert.Contains("github-token", names);
        foreach (var name in names) Assert.Contains($"/delete:EmberDeck/{name}'", iss);
    }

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
    public void WebView2DownloadMustBeSignedByMicrosoftExactly(string subject, bool expected) => Assert.Equal(expected, Engine.MicrosoftSubject(subject));

    [Theory]
    [InlineData(4551, true)]  // Smart App Control / App Control for Business
    [InlineData(1260, true)]  // AppLocker, software restriction policy
    [InlineData(1223, false)] // UAC declined: has its own message
    [InlineData(2, false)]
    public void SetupExplainsAStartBlockedByWindows(int code, bool expected) => Assert.Equal(expected, Engine.BlockedByWindows(new System.ComponentModel.Win32Exception(code)));
}

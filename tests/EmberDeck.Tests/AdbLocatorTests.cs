using System.Text;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

public class AdbLocatorTests
{
    private sealed class FakeEnv : IAdbEnvironment
    {
        public Dictionary<string, string> Vars = new(StringComparer.OrdinalIgnoreCase);
        public Dictionary<string, string> Files = new(StringComparer.OrdinalIgnoreCase);
        public string? GetVariable(string name) => Vars.GetValueOrDefault(name);
        public bool FileExists(string path) => Files.ContainsKey(path);
        public Stream OpenRead(string path) => new MemoryStream(Encoding.UTF8.GetBytes(Files[path]));
        public IEnumerable<KeyValuePair<string, string?>> Variables() => Vars.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value));
    }

    private const string Folder = @"C:\Tools\platform-tools";

    private static FakeEnv WithAdb()
    {
        var env = new FakeEnv();
        foreach (var f in AdbLocator.Files) env.Files[Path.Combine(Folder, f)] = "content-" + f;
        return env;
    }

    [Theory]
    [InlineData(@"\\server\share\platform-tools")]
    [InlineData(@"\\?\C:\platform-tools")]
    [InlineData(@"\\.\pipe\x")]
    [InlineData(@"platform-tools")]
    public void Unc_folder_is_refused(string folder)
    {
        var locator = new AdbLocator(WithAdb());
        Assert.Throws<InvalidDataException>(() => locator.Choose(folder));
    }

    [Fact]
    public void Choose_remembers_hashes_of_exe_and_dlls()
    {
        var choice = new AdbLocator(WithAdb()).Choose(Folder + @"\");
        Assert.Equal(Folder, choice.Folder);
        Assert.Equal(3, choice.Sha256.Count);
        Assert.All(choice.Sha256.Values, h => Assert.Equal(64, h.Length));
    }

    [Fact]
    public void Choose_without_adb_exe_is_refused()
    {
        Assert.Throws<FileNotFoundException>(() => new AdbLocator(new FakeEnv()).Choose(Folder));
    }

    [Fact]
    public void Changed_hash_needs_confirmation()
    {
        var env = WithAdb();
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        Assert.NotNull(locator.Find(choice).Tool);

        env.Files[Path.Combine(Folder, "AdbWinApi.dll")] = "tampered";
        var lookup = locator.Find(choice);
        Assert.Null(lookup.Tool);
        Assert.True(lookup.HashChanged);
        Assert.Equal("AdbWinApi.dll", lookup.ChangedFile);

        var tool = new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, AdbSource.Chosen);
        Assert.Throws<InvalidOperationException>(() => locator.StartInfo(tool, ["devices"], choice));
    }

    [Fact]
    public void Find_falls_back_to_path_then_sdk()
    {
        var env = new FakeEnv();
        env.Vars["LOCALAPPDATA"] = @"C:\Users\<user>\AppData\Local";
        var sdk = @"C:\Users\<user>\AppData\Local\Android\Sdk\platform-tools";
        env.Files[Path.Combine(sdk, "adb.exe")] = "x";
        Assert.Equal(AdbSource.AndroidSdk, new AdbLocator(env).Find().Tool!.Source);

        env.Vars["PATH"] = @"\\server\share;C:\Windows;" + Folder;
        env.Files[Path.Combine(Folder, "adb.exe")] = "y";
        var found = new AdbLocator(env).Find().Tool!;
        Assert.Equal(AdbSource.Path, found.Source);
        Assert.Equal(Path.Combine(Folder, "adb.exe"), found.ExePath);
    }

    [Fact]
    public void Env_is_scrubbed()
    {
        var env = WithAdb();
        env.Vars["ADB_SERVER_SOCKET"] = "tcp:192.0.2.1:5037";
        env.Vars["adb_trace"] = "all";
        env.Vars["ANDROID_ADB_SERVER_ADDRESS"] = "192.0.2.1";
        env.Vars["ANDROID_ADB_SERVER_PORT"] = "5037";
        env.Vars["SystemRoot"] = @"C:\Windows";
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        var info = locator.StartInfo(locator.Find(choice).Tool!, ["devices"], choice);

        Assert.Equal(Path.Combine(Folder, "adb.exe"), info.FileName);
        Assert.False(info.UseShellExecute);
        Assert.Equal(["devices"], info.ArgumentList);
        Assert.Equal(@"C:\Windows", info.Environment["SystemRoot"]);
        Assert.DoesNotContain(info.Environment.Keys, k => k.StartsWith("ADB_", StringComparison.OrdinalIgnoreCase) || k.StartsWith("ANDROID_ADB_", StringComparison.OrdinalIgnoreCase));
    }

    [Theory]
    [InlineData("-a")]
    [InlineData("-aP")]
    public void Listen_on_all_interfaces_is_never_allowed(string flag)
    {
        var locator = new AdbLocator(WithAdb());
        var tool = new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, AdbSource.Path);
        Assert.Throws<InvalidDataException>(() => locator.StartInfo(tool, [flag, "start-server"]));
        _ = locator.StartInfo(tool, ["-s", "abc", "devices"]);
    }
}

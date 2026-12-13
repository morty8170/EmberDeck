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
        public int Open;
        public int OpenAtStart = -1;
        public System.Diagnostics.ProcessStartInfo? Started;
        public Stream OpenRead(string path) { Open++; return new Counting(Encoding.UTF8.GetBytes(Files[path]), this); }
        public System.Diagnostics.Process? Start(System.Diagnostics.ProcessStartInfo info) { Started = info; OpenAtStart = Open; return null; }
        private sealed class Counting(byte[] b, FakeEnv env) : MemoryStream(b)
        {
            protected override void Dispose(bool disposing) { if (disposing && CanRead) env.Open--; base.Dispose(disposing); }
        }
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
        Assert.Throws<InvalidOperationException>(() => locator.Start(tool, ["devices"], choice));
        Assert.Null(env.Started);
        Assert.Equal(0, env.Open);
    }

    [Fact]
    public void Dll_appearing_after_choose_counts_as_changed()
    {
        var env = new FakeEnv();
        env.Files[Path.Combine(Folder, "adb.exe")] = "a";
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        Assert.Single(choice.Sha256);
        env.Files[Path.Combine(Folder, "AdbWinApi.dll")] = "planted";
        Assert.True(locator.Find(choice).HashChanged);
        var tool = new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, AdbSource.Chosen);
        Assert.Throws<InvalidOperationException>(() => locator.Start(tool, ["devices"], choice));
    }

    [Fact]
    public void Chosen_source_without_a_choice_or_with_another_folder_is_refused()
    {
        var env = WithAdb();
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        var tool = new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, AdbSource.Chosen);
        Assert.Throws<InvalidOperationException>(() => locator.Start(tool, ["devices"]));
        var other = new AdbTool(@"C:\Other\adb.exe", @"C:\Other", AdbSource.Chosen);
        Assert.Throws<InvalidOperationException>(() => locator.Start(other, ["devices"], choice));
        Assert.Null(env.Started);
    }

    [Fact]
    public void Changed_hash_falls_back_to_path_and_reports_it()
    {
        var env = WithAdb();
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        env.Files[Path.Combine(Folder, "adb.exe")] = "tampered";
        env.Vars["PATH"] = @"C:\Other";
        env.Files[@"C:\Other\adb.exe"] = "z";
        var lookup = locator.Find(choice);
        Assert.Equal(AdbSource.Path, lookup.Tool!.Source);
        Assert.True(lookup.HashChanged);
        Assert.Equal("adb.exe", lookup.ChangedFile);
    }

    [Fact]
    public void Handles_are_held_while_the_process_starts_and_released_after()
    {
        var env = WithAdb();
        var locator = new AdbLocator(env);
        var choice = locator.Choose(Folder);
        Assert.Equal(0, env.Open);
        locator.Start(locator.Find(choice).Tool!, ["devices"], choice);
        Assert.Equal(3, env.OpenAtStart);
        Assert.Equal(0, env.Open);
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
        locator.Start(locator.Find(choice).Tool!, ["devices"], choice);
        var info = env.Started!;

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
        Assert.Throws<InvalidDataException>(() => locator.Start(tool, [flag, "start-server"]));
        locator.Start(tool, ["-s", "abc", "devices"]);
    }
}

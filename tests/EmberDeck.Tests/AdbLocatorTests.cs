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
        /// <summary>Subfolders by (folder, pattern).</summary>
        public Dictionary<(string, string), string[]> Dirs = [];
        public IEnumerable<string> Directories(string folder, string pattern) => Dirs.GetValueOrDefault((folder, pattern)) ?? [];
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
    public void Search_order_is_choice_then_sdk_then_install_places_then_path()
    {
        // Ruling R37: the earlier choice or download, the Android SDK, known install places, PATH – and only drive paths.
        const string Local = @"C:\Users\<user>\AppData\Local", Profile = @"C:\Users\<user>";
        var env = new FakeEnv();
        env.Vars["LOCALAPPDATA"] = Local;
        env.Vars["USERPROFILE"] = Profile;
        env.Vars["PATH"] = @"\\server\share;C:\Windows;C:\OnPath";
        env.Files[@"C:\OnPath\adb.exe"] = "p";
        Assert.Equal(AdbSource.Path, new AdbLocator(env).Find().Tool!.Source);

        // scrcpy from winget (newest folder first) beats PATH; scoop's platform-tools too.
        var winget = Local + @"\Microsoft\WinGet\Packages";
        env.Dirs[(winget, "Genymobile.scrcpy_*")] = [winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe"];
        env.Dirs[(winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe", "scrcpy-win64-*")] =
            [winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe\scrcpy-win64-v2.0", winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe\scrcpy-win64-v3.1"];
        env.Files[winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe\scrcpy-win64-v2.0\adb.exe"] = "s2";
        env.Files[winget + @"\Genymobile.scrcpy_Microsoft.Winget.Source_8wekyb3d8bbwe\scrcpy-win64-v3.1\adb.exe"] = "s3";
        var installed = new AdbLocator(env).Find().Tool!;
        Assert.Equal(AdbSource.Installed, installed.Source);
        Assert.EndsWith(@"scrcpy-win64-v3.1\adb.exe", installed.ExePath);

        // ANDROID_HOME (the SDK) beats every install place …
        env.Vars["ANDROID_HOME"] = @"D:\Android";
        env.Files[@"D:\Android\platform-tools\adb.exe"] = "h";
        Assert.Equal((AdbSource.AndroidSdk, @"D:\Android\platform-tools\adb.exe"), (new AdbLocator(env).Find().Tool!.Source, new AdbLocator(env).Find().Tool!.ExePath));
        // … and Android Studio's own SDK folder comes first among them.
        env.Files[Local + @"\Android\Sdk\platform-tools\adb.exe"] = "x";
        Assert.Equal(Local + @"\Android\Sdk\platform-tools\adb.exe", new AdbLocator(env).Find().Tool!.ExePath);

        // An earlier choice (here: EmberDeck's download folder) beats everything and says where it came from.
        foreach (var f in AdbLocator.Files) env.Files[Path.Combine(Folder, f)] = "content-" + f;
        var locator = new AdbLocator(env, Folder);
        var choice = locator.Choose(Folder);
        Assert.Equal(AdbSource.Downloaded, locator.Find(choice).Tool!.Source);
        Assert.Equal(AdbSource.Chosen, new AdbLocator(env, @"C:\Elsewhere").Find(choice).Tool!.Source);
        // A downloaded folder without its pin is never started.
        Assert.Throws<InvalidOperationException>(() => locator.Start(locator.Find(choice).Tool!, ["devices"]));
    }

    [Fact]
    public void Install_places_on_network_paths_are_ignored()
    {
        var env = new FakeEnv();
        env.Vars["USERPROFILE"] = @"\\server\home\<user>";
        env.Files[@"\\server\home\<user>\scoop\apps\adb\current\platform-tools\adb.exe"] = "n";
        env.Vars["ANDROID_SDK_ROOT"] = @"\\?\C:\Android";
        env.Files[@"\\?\C:\Android\platform-tools\adb.exe"] = "d";
        Assert.Null(new AdbLocator(env).Find().Tool);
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
        var env = WithAdb();
        var locator = new AdbLocator(env);
        var tool = new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, AdbSource.Path);
        var pin = locator.Choose(Folder);
        Assert.Throws<AdbArgumentException>(() => locator.Start(tool, [flag, "start-server"], pin));
        Assert.Throws<AdbArgumentException>(() => locator.Start(tool, ["-s", "abc", flag, "devices"], pin));
        Assert.Null(env.Started);
        locator.Start(tool, ["-s", "abc", "devices"], pin);
        Assert.NotNull(env.Started);
    }

    [Theory]
    // adb's global options come before the sub-command; there -a, -L and the server modes are never allowed.
    [InlineData(false, "-a", "devices")]
    [InlineData(false, "-s", "TEST0001", "-a", "reverse", "tcp:47823", "tcp:47823")]
    [InlineData(false, "-d", "-ae", "devices")]
    [InlineData(false, "-L", "tcp:0.0.0.0:5037", "start-server")]
    [InlineData(false, "-Ltcp:5037", "start-server")]
    [InlineData(false, "nodaemon", "server", "-a")]
    [InlineData(false, "server")]
    [InlineData(false, "fork-server", "server")]
    [InlineData(false, "--reply-fd", "3")]
    [InlineData(false, "-s", "-a", "devices")]          // a value that reads as an option: refused (fail-closed)
    [InlineData(false, "-s")]                           // no value at all
    [InlineData(true, "devices", "-l")]
    [InlineData(true, "-s", "TEST0001", "reverse", "tcp:47823", "tcp:47823")]
    [InlineData(true, "-sTEST0001", "reverse", "--list")] // the serial attached ("-sa" would be the serial "a")
    [InlineData(true, "-t", "3", "-H", "localhost", "-P", "5037", "devices")]
    [InlineData(true, "kill-server")]
    // After the sub-command, -a is the sub-command's: the VIEW intent of "Seite am Handy öffnen" (finding A1-1).
    [InlineData(true, "-s", "TEST0001", "shell", "am", "start", "-a", "android.intent.action.VIEW", "-c", "android.intent.category.BROWSABLE", "-d", "http://127.0.0.1:47823/#pair=AbCdEfGhIjKlMnOpQrStUv")]
    public void Only_adbs_own_options_before_the_sub_command_are_checked(bool allowed, params string[] args)
    {
        if (allowed) AdbLocator.CheckArguments(args);
        else Assert.Throws<AdbArgumentException>(() => AdbLocator.CheckArguments(args));
    }

    [Fact]
    public void An_adb_without_its_pin_never_starts_whatever_its_source()
    {
        // Finding A1-2: also an adb found in the SDK, an install place or PATH is only started with the hashes pinned for
        // it (AdbBridge pins them before the first start).
        var env = WithAdb();
        var locator = new AdbLocator(env);
        foreach (var source in new[] { AdbSource.Path, AdbSource.AndroidSdk, AdbSource.Installed })
            Assert.Throws<InvalidOperationException>(() => locator.Start(new AdbTool(Path.Combine(Folder, "adb.exe"), Folder, source), ["devices"]));
        Assert.Null(env.Started);
        Assert.Equal(0, env.Open);
    }
}

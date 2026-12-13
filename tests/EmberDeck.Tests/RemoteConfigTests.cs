using EmberDeck.Services;
using EmberDeck.Services.Remote;
using Microsoft.Win32;

namespace EmberDeck.Tests;

/// <summary>How EmberDeck is used (panel, phones and tablets, both) and the local server's settings live in remote.json
/// in the data folder, never in the profile. The installer's choice is handed over once through HKCU.</summary>
public sealed class RemoteConfigTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-config-" + Guid.NewGuid().ToString("N"));
    private string File_ => Path.Combine(_dir, "remote.json");
    // A key of its own per test (volatile: gone after a restart even if a test run is killed), never Software\EmberDeck.
    private readonly string _key = @"Software\EmberDeck.Tests-" + Guid.NewGuid().ToString("N");

    public RemoteConfigTests() => Directory.CreateDirectory(_dir);
    public void Dispose()
    {
        Directory.Delete(_dir, true);
        Registry.CurrentUser.DeleteSubKeyTree(_key, throwOnMissingSubKey: false);
    }

    [Fact]
    public void Config_default_is_panel_and_off()
    {
        var config = RemoteConfig.Load(File_);
        Assert.Equal(RemoteUsage.Panel, config.Usage);
        Assert.False(config.Enabled);
        Assert.Equal(47823, config.Port);
        Assert.Null(config.InterfaceId);
        Assert.True(config.StartHidden);
        Assert.False(config.UsbEnabled);
        Assert.Equal(RemoteConfig.Default, config);
        Assert.False(File.Exists(File_));
        // The data folder of this copy, next to profile.json but never inside it.
        Assert.Equal(Path.Combine(AppPaths.Root, "remote.json"), RemoteConfig.DefaultPath);
    }

    [Fact]
    public void Config_roundtrip_keeps_every_value()
    {
        var config = new RemoteConfig(RemoteUsage.Both, true, 47900, "{4D36E972-E325-11CE-BFC1-08002BE10318}", false, true,
            new AdbChoice(@"D:\Android\platform-tools", new Dictionary<string, string> { ["adb.exe"] = new('c', 64) }));
        config.Save(File_);
        Assert.Equal(config, RemoteConfig.Load(File_));
        var text = File.ReadAllText(File_);
        Assert.Contains("\"usage\": \"both\"", text);
        Assert.Contains("\"port\": 47900", text);
    }

    private static readonly string Hash = new('a', 64);

    [Fact]
    public void Adb_choice_is_kept_with_its_hashes()
    {
        var choice = new AdbChoice(@"C:\Tools\platform-tools", new Dictionary<string, string> { ["adb.exe"] = Hash, ["AdbWinApi.dll"] = new string('b', 64) });
        var config = RemoteConfig.Default with { UsbEnabled = true, Adb = choice };
        config.Save(File_);
        var loaded = RemoteConfig.Load(File_);
        Assert.Equal(config, loaded);
        Assert.Equal(choice.Folder, loaded.Adb!.Folder);
        Assert.Equal(new string('b', 64), loaded.Adb.Sha256["AdbWinApi.dll"]);
        Assert.Contains("\"sha256\"", File.ReadAllText(File_));
        // No choice: null in the file, null again when read.
        RemoteConfig.Default.Save(File_);
        Assert.Null(RemoteConfig.Load(File_).Adb);
    }

    [Theory]
    [InlineData("""{"adb":{"folder":"\\\\server\\share\\tools","sha256":{"adb.exe":"HASH"}}}""")]
    [InlineData("""{"adb":{"folder":"tools","sha256":{"adb.exe":"HASH"}}}""")]
    [InlineData("""{"adb":{"folder":"C:\\Tools","sha256":{"AdbWinApi.dll":"HASH"}}}""")]
    [InlineData("""{"adb":{"folder":"C:\\Tools","sha256":{"adb.exe":"short"}}}""")]
    [InlineData("""{"adb":{"folder":"C:\\Tools","sha256":{"adb.exe":"HASH","evil.dll":"HASH"}}}""")]
    [InlineData("""{"adb":{"folder":"C:\\Tools","sha256":["HASH"]}}""")]
    [InlineData("""{"adb":{"folder":5,"sha256":{"adb.exe":"HASH"}}}""")]
    [InlineData("""{"adb":"C:\\Tools"}""")]
    public void A_damaged_adb_choice_is_no_choice(string json)
    {
        File.WriteAllText(File_, json.Replace("HASH", Hash, StringComparison.Ordinal));
        var config = RemoteConfig.Load(File_);
        Assert.Null(config.Adb);
        Assert.Equal(RemoteConfig.Default, config);
    }

    [Fact]
    public void Config_reads_bad_values_as_their_defaults()
    {
        File.WriteAllText(File_, """{"usage":"everywhere","enabled":"yes","port":80,"interfaceId":5,"startHidden":false,"usbEnabled":true}""");
        var config = RemoteConfig.Load(File_);
        Assert.Equal(RemoteConfig.Default with { StartHidden = false, UsbEnabled = true }, config);

        File.WriteAllText(File_, $$"""{"usage":"devices","port":70000,"interfaceId":"{{new string('a', 129)}}"}""");
        config = RemoteConfig.Load(File_);
        Assert.Equal(RemoteUsage.Devices, config.Usage);
        Assert.Equal(47823, config.Port);
        Assert.Null(config.InterfaceId);
        File.WriteAllText(File_, """{"interfaceId":"eth\u0000zero"}""");
        Assert.Null(RemoteConfig.Load(File_).InterfaceId);

        // A damaged file is moved aside and the defaults apply (the feature stays off).
        File.WriteAllText(File_, "{ cut off");
        Assert.Equal(RemoteConfig.Default, RemoteConfig.Load(File_));
        Assert.True(File.Exists(File_ + ".broken"));
    }

    [Fact]
    public void Saving_an_impossible_port_is_refused()
    {
        // German like every host message the interface shows (English in en-host.ts).
        var error = Assert.Throws<ArgumentException>(() => (RemoteConfig.Default with { Port = 0 }).Save(File_));
        Assert.Equal("Der Port muss zwischen 1024 und 65535 liegen.", error.Message);
        Assert.Throws<ArgumentException>(() => (RemoteConfig.Default with { Port = 1023 }).Save(File_));
        Assert.Throws<ArgumentException>(() => (RemoteConfig.Default with { Port = 65536 }).Save(File_));
        Assert.False(File.Exists(File_));
    }

    [Fact]
    public void Installer_usage_is_taken_once()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile))
        {
            key.SetValue(AppInfo.UsageValue, "devices");
            key.SetValue(AppInfo.UpdateModeValue, "manual");
        }
        var taken = 0;
        Assert.Equal(RemoteUsage.Devices, AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref taken));
        // Once per run, and gone from the registry, so a later start (or a changed setting) is never overwritten.
        Assert.Null(AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref taken));
        var nextStart = 0;
        Assert.Null(AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref nextStart));
        // The update choice next to it is still there, so the key stays until both values are taken.
        using (var key = Registry.CurrentUser.OpenSubKey(_key))
        {
            Assert.NotNull(key);
            Assert.Null(key.GetValue(AppInfo.UsageValue));
            Assert.Equal("manual", key.GetValue(AppInfo.UpdateModeValue));
        }
        Assert.Equal("manual", AppInfo.TakeValue(Registry.CurrentUser, _key, AppInfo.UpdateModeValue));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));

        // In the other order the key also goes only with the last value; unknown words are no choice.
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile))
        {
            key.SetValue(AppInfo.UsageValue, "everywhere");
            key.SetValue(AppInfo.UpdateModeValue, "auto");
        }
        Assert.Equal("auto", AppInfo.TakeValue(Registry.CurrentUser, _key, AppInfo.UpdateModeValue));
        Assert.NotNull(Registry.CurrentUser.OpenSubKey(_key));
        var third = 0;
        Assert.Null(AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref third));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
        Assert.Equal([RemoteUsage.Panel, RemoteUsage.Devices, RemoteUsage.Both], new[] { "panel", "devices", "both" }.Select(RemoteConfig.ParseUsage).Select(u => u!.Value));
        Assert.Equal(["panel", "devices", "both"], new[] { RemoteUsage.Panel, RemoteUsage.Devices, RemoteUsage.Both }.Select(RemoteConfig.UsageText));
    }

    [Fact]
    public void A_value_of_another_type_is_removed_too_and_is_no_choice()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile))
        {
            key.SetValue(AppInfo.UsageValue, 2, RegistryValueKind.DWord);
            key.SetValue(AppInfo.UpdateModeValue, new byte[] { 1 }, RegistryValueKind.Binary);
        }
        var taken = 0;
        Assert.Null(AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref taken));
        using (var key = Registry.CurrentUser.OpenSubKey(_key)) Assert.Null(key!.GetValue(AppInfo.UsageValue));
        Assert.Null(AppInfo.TakeValue(Registry.CurrentUser, _key, AppInfo.UpdateModeValue));
        // Nothing left behind, so the key is gone as well.
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
        // A missing value or key is simply no choice.
        Assert.Null(AppInfo.TakeValue(Registry.CurrentUser, _key, AppInfo.UsageValue));
    }

    [Fact]
    public void Init_hands_the_installer_usage_to_the_setup()
    {
        // "init" carries it in app.installerUsage with the words of remote.json; the diagnosis (no argument) gets null.
        var app = AppInfo.Describe(false, installerUsage: "devices");
        Assert.Equal("devices", app.GetType().GetProperty("installerUsage")!.GetValue(app));
        var plain = AppInfo.Describe(false, redactPaths: true);
        Assert.Null(plain.GetType().GetProperty("installerUsage")!.GetValue(plain));
        var init = Repository.ReadMainWindow();
        Assert.Contains("installerUsage: AppInfo.TakeInstallerUsage() is { } usage ? RemoteConfig.UsageText(usage) : null", init);
    }

    [Fact]
    public void Isolated_copy_ignores_installer_usage()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.UsageValue, "both");
        var taken = 0;
        Assert.Null(AppInfo.TakeInstallerUsage(true, Registry.CurrentUser, _key, ref taken));
        // Left for the installed copy.
        using (var key = Registry.CurrentUser.OpenSubKey(_key)) Assert.Equal("both", key!.GetValue(AppInfo.UsageValue));
        Assert.Equal(RemoteUsage.Both, AppInfo.TakeInstallerUsage(false, Registry.CurrentUser, _key, ref taken));
        // This test run is an isolated copy itself (its own data folder): the real handover never reads the registry.
        Assert.True(AppPaths.Isolated);
        Assert.Null(AppInfo.TakeInstallerUsage());
    }
}

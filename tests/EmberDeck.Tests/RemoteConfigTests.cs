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
        Assert.True(config.UsbEnabled);
        Assert.Equal(RemoteConfig.Default, config);
        Assert.False(File.Exists(File_));
        // The data folder of this copy, next to profile.json but never inside it.
        Assert.Equal(Path.Combine(AppPaths.Root, "remote.json"), RemoteConfig.DefaultPath);
    }

    [Theory]
    [InlineData("""{"usage":"devices","enabled":true}""", true)]
    [InlineData("""{"usage":"devices","enabled":true,"usbEnabled":false}""", false)]
    [InlineData("""{"usage":"both","enabled":true,"usbEnabled":true}""", true)]
    public void Usb_defaults_on_but_preserves_the_saved_choice(string json, bool allowed)
    {
        File.WriteAllText(File_, json);
        var config = RemoteConfig.Load(File_);
        Assert.Equal(allowed, config.UsbEnabled);
        config.Save(File_);
        Assert.Equal(allowed, RemoteConfig.Load(File_).UsbEnabled);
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

    /// <summary>A port the person typed is kept, one EmberDeck took by itself may change again. Before 0.36 nothing but typing
    /// led to another port than the usual one.</summary>
    [Theory]
    [InlineData("""{"port":47900}""", true)]
    [InlineData("""{"port":47823}""", false)]
    [InlineData("""{"port":80}""", false)]
    [InlineData("{}", false)]
    [InlineData("""{"port":47900,"portChosen":false}""", false)]
    [InlineData("""{"port":47823,"portChosen":true}""", true)]
    public void Whether_the_port_is_a_choice(string json, bool chosen)
    {
        File.WriteAllText(File_, json);
        var config = RemoteConfig.Load(File_);
        Assert.Equal(chosen, config.PortChosen);
        config.Save(File_);
        Assert.Equal(config, RemoteConfig.Load(File_));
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

    private string DevicesFile => Path.Combine(_dir, "remote-devices.bin");
    private bool TakeRights(ref int taken, bool isolated = false) => AppInfo.TakeInstallerDeviceRights(isolated, Registry.CurrentUser, _key, File_, DevicesFile, ref taken);

    [Fact]
    public void FirstStartTakesInstallerRights()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, "control,launch,pcControl,data");
        // An older remote.json: its other values stay, the rights of new devices become the installer's choice and the
        // grants marker says that no one-time raise is due (a fresh installation has no devices).
        File.WriteAllText(File_, """{ "usage": "devices", "enabled": true, "port": 50000 }""");
        var taken = 0;
        Assert.True(TakeRights(ref taken));
        var config = RemoteConfig.Load(File_);
        var expected = RemoteDefaults.FromSetupTokens("control,launch,pcControl,data")!;
        Assert.Equal(expected, config.DeviceDefaults);
        Assert.Equal(RemoteTier.Launch, config.DeviceDefaults.Tier);
        Assert.True(config.DeviceDefaults.PcControl);
        Assert.False(config.DeviceDefaults.PcActions);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, config.GrantsVersion);
        Assert.Equal((RemoteUsage.Devices, true, 50000), (config.Usage, config.Enabled, config.Port));
        // Without any remote.json at all the same happens (the file is created).
        File.Delete(File_);
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, "view");
        var again = 0;
        Assert.True(TakeRights(ref again));
        Assert.Equal(RemoteDefaults.FromSetupTokens("view"), RemoteConfig.Load(File_).DeviceDefaults);
        Assert.Equal(RemoteTier.View, RemoteConfig.Load(File_).DeviceDefaults.Tier);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(File_).GrantsVersion);
    }

    [Fact]
    public void A_reinstall_over_a_folder_with_its_rights_state_takes_the_choice_for_new_devices()
    {
        // Ruling R28 (revised; review RB M2, CINST M1): a new install over a kept data folder of this version (remote.json
        // already has "grantsVersion", the uninstall kept it). The installer's rights page was a deliberate, current answer
        // – like the usage choice of the same run, it becomes the rights of NEW devices. The version and the other values
        // stay, nothing is raised, and remote-grants.json carries the choice too (a downgrade cannot bring the old back).
        var own = RemoteDefaults.FromSetupTokens("control,pcActions")!;
        (RemoteConfig.Default with { Port = 50002 } with { DeviceDefaults = own, GrantsVersion = RemoteConfig.CurrentGrantsVersion }).Save(File_);
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, "view");
        var taken = 0;
        Assert.True(TakeRights(ref taken));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
        var config = RemoteConfig.Load(File_);
        Assert.Equal(RemoteDefaults.FromSetupTokens("view"), config.DeviceDefaults);
        Assert.Equal((RemoteConfig.CurrentGrantsVersion, 50002, false, (int?)null), (config.GrantsVersion, config.Port, config.DefaultsChosen, config.GrantsNotice));
        var kept = System.Text.Json.Nodes.JsonNode.Parse(File.ReadAllText(Path.Combine(_dir, RemoteConfig.GrantsFileName)))!;
        Assert.Equal(RemoteDefaults.FromSetupTokens("view"), RemoteDefaults.FromJson(kept["deviceDefaults"]));
        // Once: the next start finds no value and changes nothing.
        var before = File.ReadAllText(File_);
        var nextStart = 0;
        Assert.False(TakeRights(ref nextStart));
        Assert.Equal(before, File.ReadAllText(File_));
    }

    [Fact]
    public void RegistryValueRemovedAfterTakeover()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile))
        {
            key.SetValue(AppInfo.DeviceRightsValue, "control,data");
            key.SetValue(AppInfo.UpdateModeValue, "manual");
        }
        var taken = 0;
        Assert.True(TakeRights(ref taken));
        using (var key = Registry.CurrentUser.OpenSubKey(_key))
        {
            Assert.NotNull(key);
            Assert.Null(key.GetValue(AppInfo.DeviceRightsValue));
            // The values next to it stay for their own handover, and the key goes only with the last one.
            Assert.Equal("manual", key.GetValue(AppInfo.UpdateModeValue));
        }
        // Once: neither a second call of this run nor the next start finds anything to take.
        Assert.False(TakeRights(ref taken));
        var nextStart = 0;
        Assert.False(TakeRights(ref nextStart));
        Assert.Equal("manual", AppInfo.TakeValue(Registry.CurrentUser, _key, AppInfo.UpdateModeValue));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
    }

    [Fact]
    public void Rights_the_installer_left_unreadable_are_removed_and_change_nothing()
    {
        (RemoteConfig.Default with { Port = 50001 }).Save(File_);
        var before = File.ReadAllText(File_);
        foreach (var text in new[] { "control,evil", "", "  " })
        {
            using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, text);
            var taken = 0;
            Assert.False(TakeRights(ref taken));
            Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
            Assert.Equal(before, File.ReadAllText(File_));
        }
        // A value of another type is no choice either.
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, 7, RegistryValueKind.DWord);
        var other = 0;
        Assert.False(TakeRights(ref other));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
        Assert.Equal(before, File.ReadAllText(File_));
    }

    [Fact]
    public void A_kept_data_folder_with_devices_still_gets_the_one_time_raise()
    {
        // A new installation over the data of an older one: the devices paired before are raised once (F2) by the
        // migration; only the rights of new devices follow the installer.
        File.WriteAllBytes(DevicesFile, [1]);
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, "control");
        var taken = 0;
        Assert.True(TakeRights(ref taken));
        var config = RemoteConfig.Load(File_);
        Assert.Equal(RemoteDefaults.FromSetupTokens("control"), config.DeviceDefaults);
        Assert.Equal(1, config.GrantsVersion);
    }

    [Fact]
    public void Isolated_copy_leaves_the_installer_rights_alone()
    {
        using (var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile)) key.SetValue(AppInfo.DeviceRightsValue, "control");
        var taken = 0;
        Assert.False(TakeRights(ref taken, isolated: true));
        using (var key = Registry.CurrentUser.OpenSubKey(_key)) Assert.Equal("control", key!.GetValue(AppInfo.DeviceRightsValue));
        Assert.False(File.Exists(File_));
        // This test run is an isolated copy itself: the real handover never reads the registry.
        Assert.True(AppPaths.Isolated);
        Assert.False(AppInfo.TakeInstallerDeviceRights());
        // The handover runs before the controller loads remote.json, so the migration sees the marker.
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        Assert.True(remote.IndexOf("AppInfo.TakeInstallerDeviceRights();", StringComparison.Ordinal) is var at && at > 0
            && at < remote.IndexOf("new RemoteController(", StringComparison.Ordinal));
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

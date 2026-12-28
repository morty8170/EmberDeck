using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The rights of phones and tablets after the update to the Android app plan (F2, Review Focus 4): the first start
/// of the new version raises every paired device once to everything and makes everything the default for new devices –
/// for every person who updates, whatever the usage, with or without devices or remote.json – exactly once, all or
/// nothing; later restrictions stay through restarts, further updates and a downgrade with a new upgrade. A new install's
/// choice (installer or setup) is never overridden. Invented devices ("Demo-Pixel").</summary>
public sealed partial class RemoteControllerTests
{
    private static readonly string[] OldConfigFields = ["usage", "enabled", "port", "interfaceId", "startHidden", "usbEnabled", "adb"];

    /// <summary>A start of EmberDeck over the files as they are (no remote.json written first, unlike
    /// <see cref="Controller"/>): the controller is built, as MainWindow builds it.</summary>
    private RemoteController Boot(RemoteDeviceStore? devices = null)
    {
        _controller?.Dispose();
        _controller = new RemoteController(_server, _hub, devices ?? new RemoteDeviceStore(Path.Combine(_folder, RemoteDeviceStore.FileName)), _network, _firewall,
            Exe, false, ConfigPath, () => _clock, Bridge, null, _waits.Wait, FakeProbes.Checks());
        return _controller;
    }

    private string DevicesPath => Path.Combine(_folder, RemoteDeviceStore.FileName);

    /// <summary>remote.json of a version before device defaults (0.30): only the fields it knows.</summary>
    private void WriteOldConfig(RemoteUsage usage = RemoteUsage.Devices, bool enabled = true) =>
        File.WriteAllText(ConfigPath, $$"""{"usage":"{{RemoteConfig.UsageText(usage)}}","enabled":{{(enabled ? "true" : "false")}},"port":{{RemoteConfig.DefaultPort}},"interfaceId":null,"startHidden":true,"usbEnabled":false,"adb":null}""");

    /// <summary>What EmberDeck 0.30 does on any settings change (RemoteConfig.Save at e37fed0): it rebuilds remote.json from
    /// the fields it knows, so "deviceDefaults", "grantsVersion", "grantsNotice" and "appAutoUpdate" are gone.</summary>
    private void OldVersionSavesSettings()
    {
        var now = JsonNode.Parse(File.ReadAllText(ConfigPath))!.AsObject();
        var old = new JsonObject();
        foreach (var field in OldConfigFields) old[field] = now[field]?.DeepClone();
        File.WriteAllText(ConfigPath, old.ToJsonString());
    }

    /// <summary>What EmberDeck 0.30 does whenever a device signs in (RemoteDeviceStore.Write at e37fed0): it writes the
    /// device list again with the fields it knows – the three new rights and the last client are gone, and only the eleven
    /// data areas it knows stay.</summary>
    private void OldVersionRewritesDevices()
    {
        const int oldAreas = 2047;
        var list = new JsonArray();
        foreach (var d in new RemoteDeviceStore(DevicesPath).All)
            list.Add(new JsonObject
            {
                ["id"] = d.Id, ["name"] = d.Name, ["form"] = d.Form, ["tier"] = RemoteStatusView.TierText(d.Tier), ["scopes"] = (int)d.Scopes & oldAreas,
                ["haScripts"] = d.HaScripts, ["pcActions"] = d.PcActions, ["layoutId"] = d.LayoutId, ["lastViewport"] = null,
                ["key"] = RemoteCrypto.B64Url(d.Key), ["pairedAt"] = d.PairedAt, ["lastSeen"] = d.LastSeen,
            });
        var plain = Encoding.UTF8.GetBytes(new JsonObject { ["version"] = 1, ["devices"] = list }.ToJsonString());
        File.WriteAllBytes(DevicesPath, ProtectedData.Protect(plain, RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
    }

    private void PairOn(RemoteDeviceStore store, string id, RemoteTier tier, RemoteScopes scopes = RemoteScopes.Default, bool haScripts = false, bool pcActions = false) =>
        store.Add(new RemoteDevice(id, "Demo-Pixel", "phone", tier, scopes, haScripts, null, null, Enumerable.Repeat((byte)0x42, 32).ToArray(), T0, T0) { PcActions = pcActions });

    /// <summary>A device paired under 0.30: the list is left as that version writes it.</summary>
    private void PairOnOld(string id, RemoteTier tier, RemoteScopes scopes = RemoteScopes.Default, bool haScripts = false, bool pcActions = false)
    {
        PairOn(new RemoteDeviceStore(DevicesPath), id, tier, scopes, haScripts, pcActions);
        OldVersionRewritesDevices();
    }

    private static bool HasEverything(RemoteDevice d) => RemoteDeviceStore.SameRights(d, RemoteDefaults.Everything.ApplyTo(d));

    private static RemoteDefaults Restricted => new(RemoteTier.Control, RemoteScopes.System | RemoteScopes.Media, false, false, true, false, false, false);

    /// <summary>Collects the "raised" notices of a controller (the Windows notification on the PC).</summary>
    private static List<int> Notices(RemoteController controller)
    {
        var seen = new List<int>();
        controller.GrantsRaised += count => { lock (seen) seen.Add(count); };
        return seen;
    }

    /* ---------------- the one-time raise (F2) ---------------- */

    [Fact]
    public async Task MigrationRaisesExistingDevicesOnce()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.Control, haScripts: true);
        PairOnOld("dev-BBBBBBBBBBBBBBBBBBBB", RemoteTier.Launch, RemoteScopes.All, haScripts: true, pcActions: true);

        var controller = Boot();
        var notices = Notices(controller);
        // Every device may do everything now, and so may new ones; the version is marked in the same write.
        Assert.All(new RemoteDeviceStore(DevicesPath).All, d => Assert.True(HasEverything(d), d.Id));
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((RemoteDefaults.Everything, RemoteConfig.CurrentGrantsVersion), (saved.DeviceDefaults, saved.GrantsVersion));
        Assert.Equal(RemoteDefaults.Everything, controller.Config.DeviceDefaults);
        // The card in "Handy & Tablet" counts the devices that got more; the notice on the PC comes once the window runs.
        Assert.Equal(2, controller.Status().GrantsRaised);
        Assert.Empty(notices);
        await controller.Start();
        Assert.Equal([2], notices);
        await controller.Restart();
        Assert.Equal([2], notices);

        // The next start finds nothing to raise and tells nothing again (the card stays until it is closed).
        var again = Boot();
        var later = Notices(again);
        await again.Start();
        Assert.Empty(later);
        Assert.Equal(2, again.Status().GrantsRaised);
        await again.NoticeSeen();
        Assert.Null(again.Status().GrantsRaised);
        Assert.Null(Boot().Status().GrantsRaised);
    }

    [Fact]
    public async Task MigrationRunsOnceAndRespectsLaterRestrictions()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        var controller = Boot();
        await controller.Start();

        // The person restricts the device and the defaults afterwards …
        controller.SetDevice(new RemoteDeviceChange("dev-AAAAAAAAAAAAAAAAAAAA", null, RemoteTier.Control, RemoteScopes.System, false, false, null, false)
        {
            PcControl = false, DiscordControl = false, AgentApprovals = false, Files = false,
        });
        Assert.Equal(Restricted, await controller.SetDefaults(Restricted));
        await controller.StopAsync("stopped");

        // … and every further start (a restart, another update of the same kind) keeps it.
        for (var start = 0; start < 3; start++)
        {
            var next = Boot();
            var notices = Notices(next);
            await next.Start();
            var device = Assert.Single(new RemoteDeviceStore(DevicesPath).All);
            Assert.Equal((RemoteTier.Control, RemoteScopes.System, false, false, false, false, false),
                (device.Tier, device.Scopes, device.HaScripts, device.PcActions, device.PcControl, device.DiscordControl, device.AgentApprovals));
            Assert.Equal(Restricted, next.Config.DeviceDefaults);
            Assert.Empty(notices);
            await next.StopAsync("stopped");
        }
    }

    [Fact]
    public void MigrationRaisesViewOnlyDevices()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        var controller = Boot();
        var device = Assert.Single(new RemoteDeviceStore(DevicesPath).All);
        Assert.Equal((RemoteTier.Launch, RemoteScopes.All, true, true, true, true, true, true, false),
            (device.Tier, device.Scopes, device.HaScripts, device.PcActions, device.PcControl, device.DiscordControl, device.AgentApprovals, device.Files, device.PhoneNotices));
        Assert.Equal(1, controller.Status().GrantsRaised);
        // The device's own parts stay: name, key, layout, times.
        Assert.Equal(("Demo-Pixel", T0), (device.Name, device.PairedAt));
    }

    [Fact]
    public void MigrationWithoutRemoteJsonCreatesEverythingDefaults()
    {
        // Somebody who never opened "Handy & Tablet": no remote.json at all.
        Assert.False(File.Exists(ConfigPath));
        var controller = Boot();
        Assert.True(File.Exists(ConfigPath));
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((RemoteDefaults.Everything, RemoteConfig.CurrentGrantsVersion), (saved.DeviceDefaults, saved.GrantsVersion));
        // Everything else is what a missing file meant: the panel, switched off.
        Assert.Equal((RemoteUsage.Panel, false, RemoteConfig.DefaultPort), (saved.Usage, saved.Enabled, saved.Port));
        Assert.Null(controller.Status().GrantsRaised);
        Assert.Contains("\"deviceDefaults\"", File.ReadAllText(ConfigPath), StringComparison.Ordinal);
    }

    [Fact]
    public async Task MigrationRunsInPanelUsageWithoutNotice()
    {
        // "Zweiter Bildschirm" without a paired device: only the defaults, no card and no notice.
        WriteOldConfig(RemoteUsage.Panel, enabled: false);
        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.Equal(RemoteDefaults.Everything, RemoteConfig.Load(ConfigPath).DeviceDefaults);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        Assert.Null(controller.Status().GrantsRaised);
        Assert.Empty(notices);

        // With paused devices of an earlier "Handy & Tablet" the panel usage raises them as well, and says so.
        File.Delete(ConfigPath);
        File.Delete(Path.Combine(_folder, RemoteConfig.GrantsFileName));
        WriteOldConfig(RemoteUsage.Panel, enabled: false);
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.Control);
        var withDevice = Boot();
        var told = Notices(withDevice);
        await withDevice.Start();
        Assert.Equal([1], told);
        Assert.Equal(1, withDevice.Status().GrantsRaised);
    }

    [Fact]
    public async Task MigrationIsAtomic()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);

        // 1. remote.json cannot be written on this start (a folder where its temporary file must go makes every write
        // fail): nothing is raised and nothing is marked …
        var blocker = Directory.CreateDirectory(ConfigPath + ".tmp");
        try
        {
            var blocked = Boot();
            Assert.Equal(RemoteTier.View, Assert.Single(new RemoteDeviceStore(DevicesPath).All).Tier);
            Assert.Equal(1, RemoteConfig.Load(ConfigPath).GrantsVersion);
            Assert.Null(blocked.Status().GrantsRaised);
        }
        finally { blocker.Delete(); }
        // … so the next start does all of it.
        var next = Boot();
        var notices = Notices(next);
        await next.Start();
        Assert.True(HasEverything(Assert.Single(new RemoteDeviceStore(DevicesPath).All)));
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        Assert.Equal([1], notices);

        // 2. A start that ended between the devices and the version mark (the devices have everything, the notice is
        // written, the version is not): the next start finishes it and still tells about the device.
        File.Delete(Path.Combine(_folder, RemoteConfig.GrantsFileName));
        File.WriteAllText(ConfigPath, """{"usage":"devices","enabled":true,"port":47823,"grantsNotice":1}""");
        var finished = Boot();
        var told = Notices(finished);
        await finished.Start();
        Assert.Equal((RemoteDefaults.Everything, RemoteConfig.CurrentGrantsVersion), (RemoteConfig.Load(ConfigPath).DeviceDefaults, RemoteConfig.Load(ConfigPath).GrantsVersion));
        Assert.Equal(1, finished.Status().GrantsRaised);
        Assert.Equal([1], told);

        // 3. The device list cannot be read on this start (another program holds it): nothing is raised or marked, and
        // the raise is tried again when the window runs.
        File.Delete(Path.Combine(_folder, RemoteConfig.GrantsFileName));
        WriteOldConfig();
        new RemoteDeviceStore(DevicesPath).Update(Assert.Single(new RemoteDeviceStore(DevicesPath).All) with { Tier = RemoteTier.View });
        OldVersionRewritesDevices();
        RemoteController held;
        using (new FileStream(DevicesPath, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            held = Boot(new RemoteDeviceStore(DevicesPath));
            Assert.Equal(1, RemoteConfig.Load(ConfigPath).GrantsVersion);
            Assert.Equal(RemoteDefaults.Conservative, RemoteConfig.Load(ConfigPath).DeviceDefaults);
        }
        var late = Notices(held);
        await held.Start();
        Assert.True(HasEverything(Assert.Single(new RemoteDeviceStore(DevicesPath).All)));
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        Assert.Equal([1], late);
    }

    [Fact]
    public async Task DowngradeAndUpgradeDoNotRaiseAgain()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        var controller = Boot();
        await controller.Start();
        controller.SetDevice(new RemoteDeviceChange("dev-AAAAAAAAAAAAAAAAAAAA", null, RemoteTier.Control, RemoteScopes.System, false, false, null, false)
        {
            PcControl = true, DiscordControl = false, AgentApprovals = false, Files = false,
        });
        await controller.SetDefaults(Restricted);
        await controller.StopAsync("stopped");

        // Downgrade to 0.30: a device signs in and a setting changes – it writes both files with the fields it knows.
        OldVersionRewritesDevices();
        OldVersionSavesSettings();
        var text = File.ReadAllText(ConfigPath);
        Assert.DoesNotContain("grantsVersion", text, StringComparison.Ordinal);
        Assert.DoesNotContain("deviceDefaults", text, StringComparison.Ordinal);

        // Upgrade again: nothing is raised, the person's defaults are back, the device keeps what 0.30 left of it.
        var upgraded = Boot();
        var notices = Notices(upgraded);
        await upgraded.Start();
        var device = Assert.Single(new RemoteDeviceStore(DevicesPath).All);
        Assert.Equal((RemoteTier.Control, RemoteScopes.System, false, false, false, false, false),
            (device.Tier, device.Scopes, device.HaScripts, device.PcActions, device.PcControl, device.DiscordControl, device.AgentApprovals));
        Assert.Equal(Restricted, upgraded.Config.DeviceDefaults);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, upgraded.Config.GrantsVersion);
        Assert.Empty(notices);
        Assert.Null(upgraded.Status().GrantsRaised);
    }

    [Fact]
    public async Task NewInstallSkipsMigration()
    {
        // A fresh install with the installer's choice (lane L5b takes it over before the window builds the controller):
        // no raise, no notice, and the defaults are the installer's choice.
        var choice = RemoteDefaults.FromSetupTokens("control,launch,haScripts,pcActions,pcControl,discord,data")!;
        RemoteController.TakeInstallerDefaults(choice, ConfigPath);
        Assert.Equal(choice, RemoteConfig.Load(ConfigPath).DeviceDefaults);

        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.Equal(choice, controller.Config.DeviceDefaults);
        Assert.False(controller.Config.DeviceDefaults.AgentApprovals);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        Assert.Null(controller.Status().GrantsRaised);
        Assert.Empty(notices);
        Assert.Empty(new RemoteDeviceStore(DevicesPath).All);
        // The next start leaves it so.
        Assert.Equal(choice, Boot().Config.DeviceDefaults);
    }

    [Fact]
    public async Task Fresh_install_marked_by_the_takeover_itself_keeps_its_choice_and_gets_the_mark()
    {
        // Lane L5b's takeover may write remote.json itself on a fresh install (no remote-devices.bin): its defaults with
        // the version marked. Done means done (no raise), and the controller writes the downgrade-safe mark beside it.
        var choice = RemoteDefaults.FromSetupTokens("control,pcControl")!;
        File.WriteAllText(ConfigPath, $$"""{"usage":"devices","enabled":true,"deviceDefaults":{{choice.ToJson().ToJsonString()}},"grantsVersion":{{RemoteConfig.CurrentGrantsVersion}}}""");
        Assert.False(File.Exists(Path.Combine(_folder, RemoteConfig.GrantsFileName)));
        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.Equal(choice, controller.Config.DeviceDefaults);
        Assert.Empty(notices);
        Assert.True(File.Exists(Path.Combine(_folder, RemoteConfig.GrantsFileName)));
        // A downgrade that drops both fields from remote.json raises nothing later.
        OldVersionSavesSettings();
        Assert.Equal((choice, RemoteConfig.CurrentGrantsVersion), (Boot().Config.DeviceDefaults, RemoteConfig.Load(ConfigPath).GrantsVersion));
    }

    [Fact]
    public async Task InstallerChoiceNotOverriddenByMigration()
    {
        // Everything unticked in the installer ("view"), over a data folder that still holds a paired device (a reinstall
        // that kept the data folder): the defaults stay the installer's choice, and the device still gets the one-time
        // raise of this update (agreed with lane L5b).
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        var choice = RemoteDefaults.FromSetupTokens("view")!;
        RemoteController.TakeInstallerDefaults(choice, ConfigPath);
        for (var start = 0; start < 2; start++)
        {
            var controller = Boot();
            await controller.Start();
            Assert.Equal(RemoteDefaults.Conservative, controller.Config.DeviceDefaults);
            Assert.True(HasEverything(Assert.Single(new RemoteDeviceStore(DevicesPath).All)));
            Assert.Equal(1, controller.Status().GrantsRaised);
            await controller.StopAsync("stopped");
        }
        Assert.False(RemoteConfig.Load(ConfigPath).DefaultsChosen);

        // The setup's choice after the first start (the raise ran already): it stays through the next starts as well.
        File.Delete(ConfigPath);
        File.Delete(Path.Combine(_folder, RemoteConfig.GrantsFileName));
        var first = Boot();
        Assert.Equal(RemoteDefaults.Everything, first.Config.DeviceDefaults);
        var setup = RemoteDefaults.FromSetupTokens("control,haScripts")!;
        Assert.Equal(setup, await first.SetDefaults(setup));
        await first.StopAsync("stopped");
        Assert.Equal(setup, Boot().Config.DeviceDefaults);
    }

    [Fact]
    public async Task The_installers_registry_choice_survives_the_raise_of_a_kept_data_folder()
    {
        // Integration (lanes L5b + L5a): a reinstall over a kept 0.30 data folder with a paired device, the installer's
        // rights page with "PC-Aktionen" and "Discord bedienen" unticked. The first start takes the registry value
        // (AppInfo, before the controller is built, as MainWindow.InitRemote does), then the controller raises the device
        // once: the defaults stay the choice, the device may do everything, the value is gone, and a second start changes
        // nothing.
        var key = @"Software\EmberDeck.Tests-" + Guid.NewGuid().ToString("N");
        try
        {
            WriteOldConfig();
            PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
            const string tokens = "control,launch,haScripts,pcControl,approvals,data";
            using (var written = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(key, true, Microsoft.Win32.RegistryOptions.Volatile))
                written.SetValue(AppInfo.DeviceRightsValue, tokens);
            var taken = 0;
            Assert.True(AppInfo.TakeInstallerDeviceRights(false, Microsoft.Win32.Registry.CurrentUser, key, ConfigPath, DevicesPath, ref taken));
            Assert.Null(Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key));
            var choice = RemoteDefaults.FromSetupTokens(tokens)!;
            Assert.False(choice.PcActions);
            Assert.False(choice.DiscordControl);
            for (var start = 0; start < 2; start++)
            {
                var controller = Boot();
                var notices = Notices(controller);
                await controller.Start();
                Assert.Equal(choice, controller.Config.DeviceDefaults);
                Assert.True(HasEverything(Assert.Single(new RemoteDeviceStore(DevicesPath).All)));
                Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
                // The notice about the raise comes once, on the first start.
                Assert.Equal(start == 0 ? [1] : [], notices);
                await controller.StopAsync("stopped");
            }
            Assert.False(RemoteConfig.Load(ConfigPath).DefaultsChosen);
        }
        finally { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false); }
    }

    [Fact]
    public async Task A_reinstall_over_a_kept_folder_of_this_version_takes_the_choice_for_new_devices_only()
    {
        // Ruling R28 (revised; review RB M2, CINST M1): a reinstall over a kept data folder that went through the raise
        // already ("grantsVersion" of this version), with two devices still paired – one restricted to "Nur ansehen" later, one with
        // everything. The installer's rights page answered "Bedienen" with Home Assistant scripts only. The choice becomes
        // the defaults for new devices; the paired devices keep their rights (neither raised nor lowered), nothing is
        // raised again, no notice, no card – on this start and the next.
        var key = @"Software\EmberDeck.Tests-" + Guid.NewGuid().ToString("N");
        try
        {
            (RemoteConfig.Default with { Usage = RemoteUsage.Devices, Enabled = true }
                with { DeviceDefaults = RemoteDefaults.Everything, GrantsVersion = RemoteConfig.CurrentGrantsVersion }).Save(ConfigPath);
            var store = new RemoteDeviceStore(DevicesPath);
            PairOn(store, "dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
            store.Add(RemoteDefaults.Everything.ApplyTo(new RemoteDevice("dev-BBBBBBBBBBBBBBBBBBBB", "Demo-Pixel", "tablet", RemoteTier.View, RemoteScopes.Default,
                false, null, null, Enumerable.Repeat((byte)0x43, 32).ToArray(), T0, T0)));
            var before = new RemoteDeviceStore(DevicesPath).All.ToList();
            const string tokens = "control,haScripts";
            using (var written = Microsoft.Win32.Registry.CurrentUser.CreateSubKey(key, true, Microsoft.Win32.RegistryOptions.Volatile))
                written.SetValue(AppInfo.DeviceRightsValue, tokens);
            var taken = 0;
            Assert.True(AppInfo.TakeInstallerDeviceRights(false, Microsoft.Win32.Registry.CurrentUser, key, ConfigPath, DevicesPath, ref taken));
            Assert.Null(Microsoft.Win32.Registry.CurrentUser.OpenSubKey(key));
            var choice = RemoteDefaults.FromSetupTokens(tokens)!;
            for (var start = 0; start < 2; start++)
            {
                var controller = Boot();
                var notices = Notices(controller);
                await controller.Start();
                Assert.Equal(choice, controller.Config.DeviceDefaults);
                var after = new RemoteDeviceStore(DevicesPath).All;
                Assert.Equal(2, after.Count);
                Assert.All(before, d => Assert.True(RemoteDeviceStore.SameRights(d, after.Single(a => a.Id == d.Id)), d.Id));
                Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
                Assert.Empty(notices);
                Assert.Null(controller.Status().GrantsRaised);
                await controller.StopAsync("stopped");
            }
            Assert.False(RemoteConfig.Load(ConfigPath).DefaultsChosen);
        }
        finally { Microsoft.Win32.Registry.CurrentUser.DeleteSubKeyTree(key, throwOnMissingSubKey: false); }
    }

    /* ---------------- while the raise is still pending (review M1) ---------------- */

    private const string RaisePendingText = "Die Rechte der Geräte werden gerade aktualisiert. Bitte versuche es gleich noch einmal.";

    [Fact]
    public async Task A_restriction_while_the_raise_is_pending_tries_the_raise_first_and_is_refused_otherwise()
    {
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        var restrict = new RemoteDeviceChange("dev-AAAAAAAAAAAAAAAAAAAA", null, RemoteTier.Control, RemoteScopes.System, false, false, null, false)
        {
            PcControl = false, DiscordControl = false, AgentApprovals = false, Files = false,
        };
        // remote.json cannot be written on this start and when the window runs: the raise stays pending.
        var blocker = Directory.CreateDirectory(ConfigPath + ".tmp");
        RemoteController controller;
        try
        {
            controller = Boot();
            await controller.Start();
            Assert.False(controller.TryRaisePending());
            // A restriction now would be lifted again by the next start's raise: refused, nothing stored.
            Assert.Equal(RaisePendingText, Assert.Throws<InvalidOperationException>(() => controller.SetDevice(restrict)).Message);
            Assert.Equal(RemoteTier.View, Assert.Single(new RemoteDeviceStore(DevicesPath).All).Tier);
            // So is a new pairing (its rights could be raised later): no pairing window.
            Assert.Equal(RaisePendingText, Assert.Throws<InvalidOperationException>(() => controller.StartPairing()).Message);
        }
        finally { blocker.Delete(); }

        // Writable again: the change first does the raise, then itself – and the restriction stays through the next start.
        var notices = Notices(controller);
        controller.SetDevice(restrict);
        Assert.True(controller.TryRaisePending());
        Assert.Equal([1], notices);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        await controller.StopAsync("stopped");
        var next = Boot();
        await next.Start();
        var device = Assert.Single(new RemoteDeviceStore(DevicesPath).All);
        Assert.Equal((RemoteTier.Control, RemoteScopes.System, false, false, false, false, false),
            (device.Tier, device.Scopes, device.HaScripts, device.PcActions, device.PcControl, device.DiscordControl, device.AgentApprovals));
    }

    [Fact]
    public async Task Removing_every_device_is_never_refused_and_lets_a_pending_raise_finish()
    {
        // The device list cannot be read on this start: the raise is pending.
        WriteOldConfig();
        PairOnOld("dev-AAAAAAAAAAAAAAAAAAAA", RemoteTier.View);
        RemoteController controller;
        using (new FileStream(DevicesPath, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            controller = Boot(new RemoteDeviceStore(DevicesPath));
            Assert.Equal(1, RemoteConfig.Load(ConfigPath).GrantsVersion);
        }
        // "Alle Geräte entfernen" (a revocation, SR-13) is never refused; with the list gone the raise finishes at once,
        // so a pairing after it is not lifted on the next start.
        controller.RemoveAllDevices();
        Assert.Empty(new RemoteDeviceStore(DevicesPath).All);
        Assert.True(controller.TryRaisePending());
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((RemoteConfig.CurrentGrantsVersion, RemoteDefaults.Everything), (saved.GrantsVersion, saved.DeviceDefaults));
        // Pairing works again.
        await controller.Start();
        Assert.NotNull(controller.StartPairing().Pairing);
    }

    [Fact]
    public void The_pairing_confirmation_asks_for_the_raise_before_the_question()
    {
        // MainWindow.ConfirmPairingAsync declines (null) while the raise is pending, before the native question opens.
        var remote = Repository.Read("src/EmberDeck/MainWindow.Remote.cs");
        var confirm = remote[remote.IndexOf("private async Task<PairDecision?> ConfirmPairingAsync", StringComparison.Ordinal)..];
        confirm = confirm[..confirm.IndexOf("\n    }", StringComparison.Ordinal)];
        var check = confirm.IndexOf("if (!_remote.TryRaisePending()) return null;", StringComparison.Ordinal);
        Assert.True(check >= 0, "the confirmation checks the pending raise");
        Assert.True(check < confirm.IndexOf("RemotePairPrompt.Ask(", StringComparison.Ordinal));
    }

    /* ---------------- "remote.defaults" ---------------- */

    [Fact]
    public async Task Defaults_are_saved_normalized_and_reach_the_status()
    {
        var controller = Controller();
        Assert.Equal(RemoteDefaults.Everything, controller.Config.DeviceDefaults);
        var changed = 0;
        controller.Changed += () => Interlocked.Increment(ref changed);
        // "Nur ansehen" with a right ticked: stored without it (normalized), and in remote.json.
        var viewOnly = RemoteDefaults.Everything with { Tier = RemoteTier.View };
        var stored = await controller.SetDefaults(viewOnly);
        Assert.Equal(viewOnly.Normalized(), stored);
        Assert.Equal(viewOnly.Normalized(), RemoteConfig.Load(ConfigPath).DeviceDefaults);
        Assert.True(changed > 0);
        // The pairing dialog is asked with them.
        Assert.Equal(viewOnly.Normalized(), controller.Config.DeviceDefaults);
    }

    [Fact]
    public void Defaults_from_the_interface_are_read_strictly()
    {
        static JsonNode N(string json) => JsonNode.Parse(json)!;
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.Read(RemoteDefaults.Everything.ToJson()));
        // A right that is missing is off; "Nur ansehen" carries none.
        Assert.Equal(RemoteDefaults.Conservative with { Tier = RemoteTier.Control }, RemoteDefaults.Read(N("""{"tier":"control","scopes":["system","media","weather","games","homeAssistant","agents"]}""")));
        Assert.Equal(RemoteDefaults.Conservative, RemoteDefaults.Read(N("""{"tier":"view","scopes":["system","media","weather","games","homeAssistant","agents"],"pcControl":true}""")));
        // Anything else is an invalid request, never a quiet guess.
        foreach (var bad in new[] { "42", "[]", """{"scopes":[]}""", """{"tier":"root","scopes":[]}""", """{"tier":"view"}""", """{"tier":"view","scopes":["everything"]}""",
                     """{"tier":"view","scopes":"system"}""", """{"tier":"control","scopes":[],"pcControl":"yes"}""" })
            Assert.Throws<InvalidDataException>(() => RemoteDefaults.Read(N(bad)));
        Assert.Throws<InvalidDataException>(() => RemoteDefaults.Read(null));
    }

    [Fact]
    public void Remote_grants_file_keeps_version_and_defaults_beside_remote_json()
    {
        // remote-grants.json: written with every save from the current version on, read as the higher version and as the
        // defaults when remote.json lost them (an older EmberDeck rewrote it).
        var config = RemoteConfig.Default with { GrantsVersion = RemoteConfig.CurrentGrantsVersion, DeviceDefaults = Restricted };
        config.Save(ConfigPath);
        var kept = JsonNode.Parse(File.ReadAllText(Path.Combine(_folder, RemoteConfig.GrantsFileName)))!;
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, kept["grantsVersion"]!.GetValue<int>());
        Assert.Equal(Restricted, RemoteDefaults.FromJson(kept["deviceDefaults"]));
        File.WriteAllText(ConfigPath, """{"usage":"devices","enabled":true}""");
        var read = RemoteConfig.Load(ConfigPath);
        Assert.Equal((RemoteConfig.CurrentGrantsVersion, Restricted), (read.GrantsVersion, read.DeviceDefaults));
        // remote.json's own defaults win while it has them.
        (RemoteConfig.Default with { GrantsVersion = RemoteConfig.CurrentGrantsVersion, DeviceDefaults = RemoteDefaults.Everything }).Save(ConfigPath);
        Assert.Equal(RemoteDefaults.Everything, RemoteConfig.Load(ConfigPath).DeviceDefaults);
        // A file of version 1 never writes the mark (and never lowers it).
        (RemoteConfig.Default with { GrantsVersion = 1 }).Save(ConfigPath);
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, RemoteConfig.Load(ConfigPath).GrantsVersion);
        // A damaged mark is moved aside and counts as missing.
        File.WriteAllText(Path.Combine(_folder, RemoteConfig.GrantsFileName), "{");
        File.WriteAllText(ConfigPath, """{"usage":"panel"}""");
        Assert.Equal(1, RemoteConfig.Load(ConfigPath).GrantsVersion);
    }
}

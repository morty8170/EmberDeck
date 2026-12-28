using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The steps of the device rights from version to version (T34), here 2 → 3 (0.36): "Dateien an den PC senden"
/// goes only to devices, and to the defaults, that held every right and every data area of version 2. Whatever a person
/// restricted stays exactly as it is, nobody is told, and "Mitteilungen dieses Handys zeigen" is never switched on. The files
/// are written as 0.31 to 0.35 wrote them. Invented devices ("Demo-Pixel").</summary>
public sealed partial class RemoteControllerTests
{
    private string GrantsPath => Path.Combine(_folder, RemoteConfig.GrantsFileName);

    /// <summary>Every right and every data area of version 2, as 0.35 stored "Alles erlauben".</summary>
    private static RemoteDefaults Version2Everything => RemoteDefaults.Everything with { Files = false };

    /// <summary>One way to hold less than everything of version 2: each right switched off alone, and each data area.</summary>
    private static IEnumerable<(string Name, RemoteDefaults Rights)> OneThingLess()
    {
        var all = Version2Everything;
        yield return ("launch", all with { Tier = RemoteTier.Control });
        yield return ("haScripts", all with { HaScripts = false });
        yield return ("pcActions", all with { PcActions = false });
        yield return ("pcControl", all with { PcControl = false });
        yield return ("discordControl", all with { DiscordControl = false });
        yield return ("agentApprovals", all with { AgentApprovals = false });
        foreach (var area in Enum.GetValues<RemoteScopes>().Where(s => int.PopCount((int)s) == 1)) yield return (area.ToString(), all with { Scopes = all.Scopes & ~area });
        yield return ("view", RemoteDefaults.Conservative with { Scopes = RemoteScopes.All });
    }

    private static JsonObject Version2Json(RemoteDefaults rights)
    {
        var json = rights.ToJson();
        json.Remove("files");
        return json;
    }

    /// <summary>remote.json and remote-grants.json as 0.35 leaves them (version 2, no word of the new rights).</summary>
    private void WriteVersion2(RemoteDefaults defaults, int? notice = null)
    {
        File.WriteAllText(ConfigPath, new JsonObject
        {
            ["usage"] = "devices", ["enabled"] = true, ["port"] = RemoteConfig.DefaultPort, ["interfaceId"] = null, ["startHidden"] = true, ["usbEnabled"] = false, ["adb"] = null,
            ["deviceDefaults"] = Version2Json(defaults), ["grantsVersion"] = 2, ["grantsNotice"] = notice, ["appAutoUpdate"] = true, ["vpnEnabled"] = false, ["vpnName"] = null,
        }.ToJsonString());
        File.WriteAllText(GrantsPath, new JsonObject { ["grantsVersion"] = 2, ["deviceDefaults"] = Version2Json(defaults) }.ToJsonString());
    }

    /// <summary>remote-devices.bin as 0.35 writes it: every field it knows, so neither "files" nor "phoneNotices".</summary>
    private void WriteVersion2Devices(IEnumerable<RemoteDevice> devices)
    {
        var list = new JsonArray();
        foreach (var d in devices)
            list.Add(new JsonObject
            {
                ["id"] = d.Id, ["name"] = d.Name, ["form"] = d.Form, ["tier"] = RemoteStatusView.TierText(d.Tier), ["scopes"] = (int)d.Scopes,
                ["haScripts"] = d.HaScripts, ["pcActions"] = d.PcActions, ["pcControl"] = d.PcControl, ["discordControl"] = d.DiscordControl, ["agentApprovals"] = d.AgentApprovals,
                ["layoutId"] = d.LayoutId, ["lastViewport"] = null, ["key"] = RemoteCrypto.B64Url(d.Key), ["pairedAt"] = d.PairedAt, ["lastSeen"] = d.LastSeen,
            });
        WriteDevices(list);
    }

    private void WriteDevices(JsonArray list) => File.WriteAllBytes(DevicesPath,
        ProtectedData.Protect(Encoding.UTF8.GetBytes(new JsonObject { ["version"] = 1, ["devices"] = list }.ToJsonString()), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));

    private static RemoteDevice Of(string id, RemoteDefaults rights) =>
        rights.ApplyTo(new RemoteDevice(id, "Demo-Pixel", "phone", RemoteTier.View, RemoteScopes.None, false, "layout-1", null, Enumerable.Repeat((byte)0x42, 32).ToArray(), T0, T0));

    private const string Free = "dev-AAAAAAAAAAAAAAAAAAAA", Held = "dev-BBBBBBBBBBBBBBBBBBBB";
    private RemoteDevice Stored(string id) => new RemoteDeviceStore(DevicesPath).Find(id)!;

    [Fact]
    public async Task Step_3_gives_files_to_devices_without_any_restriction_only()
    {
        WriteVersion2(Version2Everything);
        var less = OneThingLess().Select((l, i) => (l.Name, Device: Of($"dev-{i:D2}-CCCCCCCCCCCCCCCC", l.Rights))).ToList();
        Assert.Equal(6 + 13 + 1, less.Count);
        WriteVersion2Devices([Of(Free, Version2Everything), .. less.Select(l => l.Device)]);

        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.True(HasEverything(Stored(Free)));
        Assert.True(Stored(Free).Files);
        // Each device with one thing less keeps exactly what it had: no files, and nothing it lacked came back.
        Assert.All(less, l => Assert.True(RemoteDeviceStore.SameRights(l.Device, Stored(l.Device.Id)), l.Name));
        Assert.All(new RemoteDeviceStore(DevicesPath).All, d => Assert.False(d.PhoneNotices, d.Id));
        // The device's own parts stay.
        Assert.Equal(("Demo-Pixel", "layout-1", T0), (Stored(Free).Name, Stored(Free).LayoutId, Stored(Free).PairedAt));
        // New devices had everything: they get files as well. Marked in both files.
        var saved = RemoteConfig.Load(ConfigPath);
        Assert.Equal((RemoteDefaults.Everything, 3), (saved.DeviceDefaults, saved.GrantsVersion));
        Assert.Equal(3, JsonNode.Parse(File.ReadAllText(GrantsPath))!["grantsVersion"]!.GetValue<int>());
        // Nobody is told: a device that may do everything still may do everything.
        Assert.Empty(notices);
        Assert.Null(controller.Status().GrantsRaised);
    }

    [Fact]
    public void Step_3_leaves_every_restricted_default_as_it_is()
    {
        foreach (var (name, rights) in OneThingLess())
        {
            WriteVersion2(rights);
            var controller = Boot();
            Assert.True(rights == controller.Config.DeviceDefaults, name);
            var saved = RemoteConfig.Load(ConfigPath);
            Assert.True(rights == saved.DeviceDefaults && saved.GrantsVersion == 3, name);
        }
        // The device and the defaults are looked at each for itself.
        WriteVersion2(Restricted);
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        Assert.Equal(Restricted, Boot().Config.DeviceDefaults);
        Assert.Equal((true, false), (Stored(Free).Files, Stored(Held).Files));
    }

    [Fact]
    public async Task A_second_start_after_step_3_writes_nothing_and_files_switched_off_stay_off()
    {
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        await Boot().Start();
        string[] files = [ConfigPath, GrantsPath, DevicesPath];
        var before = files.Select(f => (Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(f))), File.GetLastWriteTimeUtc(f))).ToList();
        await Boot().Start();
        Assert.Equal(before, files.Select(f => (Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(f))), File.GetLastWriteTimeUtc(f))));

        // The person switches files off for the device and for new ones: every later start leaves it so, although both hold
        // everything of version 2 again.
        var controller = Boot();
        controller.SetDevice(new RemoteDeviceChange(Free, null, null, null, null, false, null) { Files = false });
        await controller.SetDefaults(Version2Everything);
        for (var start = 0; start < 2; start++)
        {
            Assert.Equal(Version2Everything, Boot().Config.DeviceDefaults);
            Assert.False(Stored(Free).Files);
        }
    }

    [Fact]
    public async Task Step_3_is_all_or_nothing_and_nothing_is_changed_meanwhile()
    {
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything)]);
        // remote.json cannot be written: the device list stays as it is, too, and every change of rights is refused, or the
        // step on a later start would lift it again.
        var blocker = Directory.CreateDirectory(ConfigPath + ".tmp");
        RemoteController blocked;
        try
        {
            blocked = Boot();
            Assert.False(Stored(Free).Files);
            Assert.Equal((2, Version2Everything), (RemoteConfig.Load(ConfigPath).GrantsVersion, RemoteConfig.Load(ConfigPath).DeviceDefaults));
            var restrict = new RemoteDeviceChange(Free, null, RemoteTier.Control, null, null, false, null);
            Assert.Equal(RaisePendingText, Assert.Throws<InvalidOperationException>(() => blocked.SetDevice(restrict)).Message);
            Assert.Equal(RaisePendingText, (await Assert.ThrowsAsync<InvalidOperationException>(() => blocked.SetDefaults(Restricted))).Message);
        }
        finally { blocker.Delete(); }
        await blocked.Start();
        Assert.True(Stored(Free).Files);
        Assert.Equal((3, RemoteDefaults.Everything), (blocked.Config.GrantsVersion, blocked.Config.DeviceDefaults));

        // The device list cannot be read on this start: nothing is marked, and the step is made when the window runs.
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything)]);
        RemoteController held;
        using (new FileStream(DevicesPath, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            held = Boot(new RemoteDeviceStore(DevicesPath));
            Assert.Equal(2, RemoteConfig.Load(ConfigPath).GrantsVersion);
        }
        await held.Start();
        Assert.True(Stored(Free).Files);
        Assert.Equal(3, RemoteConfig.Load(ConfigPath).GrantsVersion);

        // A start that ended between the devices and the mark: the next one makes the step again, with the same end.
        WriteVersion2(Version2Everything);
        Assert.Equal(RemoteDefaults.Everything, Boot().Config.DeviceDefaults);
        Assert.True(HasEverything(Stored(Free)));
    }

    [Fact]
    public async Task Whoever_skips_versions_passes_every_step_and_is_told_once()
    {
        // 0.30 → now: step 1 → 2 lifts every device as ever, and what is unrestricted then passes 2 → 3.
        WriteOldConfig();
        PairOnOld(Free, RemoteTier.View);
        PairOnOld(Held, RemoteTier.Launch, RemoteScopes.All, haScripts: true, pcActions: true);
        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.All(new RemoteDeviceStore(DevicesPath).All, d => Assert.True(HasEverything(d) && d.Files && !d.PhoneNotices, d.Id));
        Assert.Equal(RemoteDefaults.Everything, controller.Config.DeviceDefaults);
        Assert.Equal([2], notices);
        Assert.Equal(2, controller.Status().GrantsRaised);
    }

    [Fact]
    public async Task The_card_of_the_earlier_raise_stays_and_is_not_told_again_by_step_3()
    {
        WriteVersion2(Version2Everything, notice: 2);
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.Equal(2, controller.Status().GrantsRaised);
        Assert.Empty(notices);
    }

    [Fact]
    public async Task An_older_version_in_between_never_brings_files_back()
    {
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything)]);
        await Boot().Start();
        Assert.True(Stored(Free).Files);
        // 0.35 again: it writes both lists with the fields it knows and keeps the number 3.
        WriteVersion2Devices([Stored(Free)]);
        foreach (var path in new[] { ConfigPath, GrantsPath })
        {
            var json = JsonNode.Parse(File.ReadAllText(path))!.AsObject();
            json["deviceDefaults"]!.AsObject().Remove("files");
            File.WriteAllText(path, json.ToJsonString());
        }
        // The update after it makes no step a second time: files are off until the person switches them on (fail-closed).
        var upgraded = Boot();
        Assert.False(Stored(Free).Files);
        Assert.Equal((Version2Everything, 3), (upgraded.Config.DeviceDefaults, upgraded.Config.GrantsVersion));
    }

    /// <summary>remote.json and remote-grants.json are both gone or unreadable: neither says which steps were made.</summary>
    private void LoseBothMarks(string? left)
    {
        foreach (var path in new[] { ConfigPath, GrantsPath })
            if (left == null) File.Delete(path); else File.WriteAllText(path, left);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("{")]
    [InlineData("{}")]
    [InlineData("""{"grantsVersion":"3"}""")]
    public async Task With_both_marks_lost_the_device_list_says_itself_which_steps_it_passed(string? left)
    {
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        var controller = Boot();
        await controller.Start();
        controller.SetDevice(new RemoteDeviceChange(Free, null, null, null, null, false, null) { Files = false });
        await controller.StopAsync("stopped");
        var before = new RemoteDeviceStore(DevicesPath).All;
        LoseBothMarks(left);
        for (var start = 0; start < 2; start++)
        {
            // Nothing the person restricted comes back, neither by step 3 nor by the raise of 0.31, and nobody is told.
            var next = Boot();
            var notices = Notices(next);
            await next.Start();
            Assert.All(before, d => Assert.True(RemoteDeviceStore.SameRights(d, Stored(d.Id)), d.Id));
            Assert.Empty(notices);
            Assert.Null(next.Status().GrantsRaised);
            Assert.Equal(3, RemoteConfig.Load(ConfigPath).GrantsVersion);
            await next.StopAsync("stopped");
        }
    }

    [Fact]
    public async Task With_both_marks_lost_a_list_of_0_35_passes_only_step_3_and_one_of_0_30_every_step()
    {
        // 0.31 to 0.35 wrote "pcControl" for every device: their list went through the raise.
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        var controller = Boot();
        var notices = Notices(controller);
        await controller.Start();
        Assert.True(HasEverything(Stored(Free)));
        Assert.True(RemoteDeviceStore.SameRights(Of(Held, Restricted), Stored(Held)));
        Assert.Empty(notices);
        await controller.StopAsync("stopped");
        // 0.30 knew neither the field nor a mark: this is its ordinary update.
        LoseBothMarks(null);
        OldVersionRewritesDevices();
        var old = Boot();
        var told = Notices(old);
        await old.Start();
        Assert.All(new RemoteDeviceStore(DevicesPath).All, d => Assert.True(HasEverything(d), d.Id));
        Assert.Equal([2], told);
    }

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    public async Task A_sign_in_while_a_step_is_pending_does_not_make_the_list_claim_it(int version)
    {
        if (version == 1) { WriteOldConfig(); PairOnOld(Free, RemoteTier.View); }
        else { WriteVersion2(Version2Everything); WriteVersion2Devices([Of(Free, Version2Everything)]); }
        var blocker = Directory.CreateDirectory(ConfigPath + ".tmp");
        try
        {
            // The step cannot be made, and the sign-in writes the whole list with the fields of this version.
            var store = new RemoteDeviceStore(DevicesPath);
            var blocked = Boot(store);
            Assert.False(blocked.TryRaisePending());
            store.Touch(Free, T0.AddMinutes(1));
        }
        finally { blocker.Delete(); }
        await Boot().Start();
        Assert.True(HasEverything(Stored(Free)));
    }

    [Fact]
    public async Task After_a_downgrade_files_switched_off_stay_off_even_with_both_marks_lost()
    {
        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything)]);
        await Boot().Start();
        // 0.35 writes the list without this version's word about it; the marks still say 3, so no step is due …
        WriteVersion2Devices([Stored(Free)]);
        var upgraded = Boot();
        Assert.False(Stored(Free).Files);
        // … and the next change by the person says so in the list again.
        upgraded.SetDevice(new RemoteDeviceChange(Free, "Demo-Pixel 2", null, null, null, false, null));
        await upgraded.StopAsync("stopped");
        LoseBothMarks(null);
        await Boot().Start();
        Assert.Equal(("Demo-Pixel 2", false), (Stored(Free).Name, Stored(Free).Files));
    }
    [Fact]
    public async Task Files_unticked_in_the_installer_stay_off_although_the_kept_folder_still_has_a_step_to_make()
    {
        // A reinstall of this version over a kept folder of 0.35: on the rights page everything but files. The choice holds
        // every right of version 2, and still the step must not add what the person just unticked.
        const string tokens = "control,launch,haScripts,pcActions,pcControl,discord,approvals,data";
        WriteVersion2(Restricted);
        WriteVersion2Devices([Of(Free, Version2Everything), Of(Held, Restricted)]);
        RemoteController.TakeInstallerDefaults(RemoteDefaults.FromSetupTokens(tokens)!, ConfigPath);
        for (var start = 0; start < 2; start++)
        {
            var controller = Boot();
            await controller.Start();
            Assert.Equal(Version2Everything, controller.Config.DeviceDefaults);
            Assert.Equal((true, false), (Stored(Free).Files, Stored(Held).Files));
            await controller.StopAsync("stopped");
        }
        Assert.False(RemoteConfig.Load(ConfigPath).DefaultsChosen);
    }

    [Fact]
    public void The_steps_lead_from_every_version_to_the_current_one_and_a_newer_mark_is_left_alone()
    {
        // Raising CurrentGrantsVersion without its step, or a step without the number, fails here.
        Assert.Equal(Enumerable.Range(1, RemoteConfig.CurrentGrantsVersion - 1), RemoteController.GrantsSteps.Select(s => s.From));
        // What "everything" means in a step belongs to its version: a right or an area added later must not change it.
        Assert.Equal(8191, (int)RemoteController.Version2Areas);

        WriteVersion2(Version2Everything);
        WriteVersion2Devices([Of(Free, Version2Everything)]);
        foreach (var path in new[] { ConfigPath, GrantsPath }) File.WriteAllText(path, File.ReadAllText(path).Replace("\"grantsVersion\":2", "\"grantsVersion\":9", StringComparison.Ordinal));
        var controller = Boot();
        Assert.Equal((9, Version2Everything), (controller.Config.GrantsVersion, controller.Config.DeviceDefaults));
        Assert.False(Stored(Free).Files);
    }

    [Fact]
    public void Only_a_real_true_in_the_device_list_grants_the_new_rights()
    {
        JsonObject Entry(string id, string tier, JsonNode? files, JsonNode? notices) => new()
        {
            ["id"] = id, ["name"] = "Demo-Pixel", ["form"] = "phone", ["tier"] = tier, ["scopes"] = 1, ["files"] = files, ["phoneNotices"] = notices,
            ["key"] = RemoteCrypto.B64Url(Enumerable.Repeat((byte)0x42, 32).ToArray()), ["pairedAt"] = T0, ["lastSeen"] = T0,
        };
        WriteDevices([Entry("dev-a-AAAAAAAAAAAAAAAAAA", "control", true, true), Entry("dev-b-AAAAAAAAAAAAAAAAAA", "control", "true", 1),
            Entry("dev-c-AAAAAAAAAAAAAAAAAA", "launch", null, null), Entry("dev-d-AAAAAAAAAAAAAAAAAA", "view", true, true)]);
        var store = new RemoteDeviceStore(DevicesPath);
        Assert.Equal([(true, true), (false, false), (false, false), (false, false)], store.All.Select(d => (d.Files, d.PhoneNotices)));
        // Kept by a write of the store (a sign-in touches the whole list).
        store.Touch("dev-c-AAAAAAAAAAAAAAAAAA", T0);
        Assert.Equal((true, true), (Stored("dev-a-AAAAAAAAAAAAAAAAAA").Files, Stored("dev-a-AAAAAAAAAAAAAAAAAA").PhoneNotices));
    }
}

using System.Security.Cryptography;
using System.Text;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>Paired phones and tablets live in remote-devices.bin, encrypted for the Windows user (DPAPI like
/// ha-token.bin), never in the profile. Devices unused for 90 days are forgotten.</summary>
public sealed class RemoteDeviceStoreTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-devices-" + Guid.NewGuid().ToString("N"));
    private string File_ => Path.Combine(_dir, "remote-devices.bin");
    private static readonly DateTimeOffset T0 = new(2026, 12, 13, 12, 0, 0, TimeSpan.Zero);

    public RemoteDeviceStoreTests() => Directory.CreateDirectory(_dir);
    public void Dispose() => Directory.Delete(_dir, true);

    private static RemoteDevice Device(string id = "dev-AAAAAAAAAAAAAAAAAAAA", DateTimeOffset? seen = null, byte fill = 0x42) =>
        new(id, "Testgerät", "phone", RemoteTier.View, RemoteScopes.Default, false, null, new Viewport(390, 844, 3),
            Enumerable.Repeat(fill, 32).ToArray(), T0, seen ?? T0);

    [Fact]
    public void Store_roundtrip_is_encrypted()
    {
        var store = new RemoteDeviceStore(File_);
        var device = Device() with { Tier = RemoteTier.Control, Scopes = RemoteScopes.Default | RemoteScopes.Calendar, HaScripts = true, LayoutId = "layout-1", PcActions = true };
        store.Add(device);

        var raw = File.ReadAllBytes(File_);
        var text = Encoding.Latin1.GetString(raw);
        // Neither the name, the id nor the key can be read from the file (plain, UTF-8 or base64url).
        Assert.DoesNotContain("Testger", text);
        Assert.DoesNotContain(device.Id, text);
        Assert.DoesNotContain(RemoteCrypto.B64Url(device.Key), text);
        Assert.DoesNotContain(Convert.ToBase64String(device.Key), text);
        Assert.Equal(-1, raw.AsSpan().IndexOf(device.Key));
        // DPAPI for the current Windows user: only this user on this PC can open it.
        var plain = ProtectedData.Unprotect(raw, RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser);
        Assert.Equal("Testgerät", System.Text.Json.Nodes.JsonNode.Parse(plain)!["devices"]![0]!["name"]!.GetValue<string>());
        Assert.Throws<CryptographicException>(() => ProtectedData.Unprotect(raw, null, DataProtectionScope.CurrentUser));

        var again = new RemoteDeviceStore(File_);
        var read = Assert.Single(again.All);
        Assert.Equal(device.Id, read.Id);
        Assert.Equal(device.Name, read.Name);
        Assert.Equal(device.Form, read.Form);
        Assert.Equal(RemoteTier.Control, read.Tier);
        Assert.Equal(RemoteScopes.Default | RemoteScopes.Calendar, read.Scopes);
        Assert.True(read.HaScripts);
        Assert.True(read.PcActions);
        Assert.Equal("layout-1", read.LayoutId);
        Assert.Equal(new Viewport(390, 844, 3), read.LastViewport);
        Assert.Equal(device.Key, read.Key);
        Assert.Equal(T0, read.PairedAt);
        Assert.Equal(T0, read.LastSeen);
        Assert.Equal(device.Id, again.Find(device.Id)!.Id);
        Assert.Null(again.Find("dev-other-AAAAAAAAAAAAAA"));
    }

    [Fact]
    public void A_run_goes_on_only_for_a_device_that_is_still_paired_with_the_same_rights()
    {
        var store = new RemoteDeviceStore(File_);
        var device = Device() with { Tier = RemoteTier.Launch, PcControl = true };
        store.Add(device);
        Assert.True(store.Holds(device));
        store.Update(device with { Name = "Anders" });
        Assert.True(store.Holds(device));
        store.Update(device with { PcControl = false });
        Assert.False(store.Holds(device));
        store.Update(device);
        Assert.True(store.Holds(device));
        store.Remove(device.Id);
        Assert.False(store.Holds(device));
        // A list that cannot be read allows nothing.
        store.Add(device);
        using var held = new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.None);
        Assert.False(new RemoteDeviceStore(File_).Holds(device));
    }

    [Theory]
    [InlineData("ios", "ios")]
    [InlineData("android", "android")]
    [InlineData("arbitrary device data", null)]
    [InlineData(null, null)]
    public void The_preview_persists_only_the_known_platforms(string? reported, string? expected)
    {
        var store = new RemoteDeviceStore(File_);
        var device = Device();
        store.Add(device);
        store.Touch(device.Id, T0, new Viewport(915, 412, 2.625) { Platform = reported });
        var saved = Assert.Single(new RemoteDeviceStore(File_).All);
        Assert.Equal(new Viewport(915, 412, 2.625) { Platform = expected }, saved.LastViewport);
    }

    [Fact]
    public void A_later_report_without_a_platform_keeps_the_last_known_one()
    {
        // Chrome on Android set to "desktop site" names no platform: the size is new, the pairing is the same phone.
        var store = new RemoteDeviceStore(File_);
        var device = Device();
        store.Add(device);
        store.Touch(device.Id, T0, new Viewport(412, 915, 2.625) { Platform = "android" });
        store.Touch(device.Id, T0, new Viewport(980, 2176, 2.625));
        Assert.Equal(new Viewport(980, 2176, 2.625) { Platform = "android" }, store.Find(device.Id)!.LastViewport);
        // A report that names one counts; one with no usable size changes nothing.
        store.Touch(device.Id, T0, new Viewport(393, 852, 3) { Platform = "ios" });
        store.Touch(device.Id, T0, new Viewport(393, 90, 3) { Platform = "android" });
        store.Touch(device.Id, T0, null);
        Assert.Equal(new Viewport(393, 852, 3) { Platform = "ios" }, new RemoteDeviceStore(File_).Find(device.Id)!.LastViewport);
    }

    [Theory]
    [InlineData(240, 4096, 3, true)]
    [InlineData(239, 852, 3, false)]
    [InlineData(393, 239, 3, false)]
    [InlineData(4097, 852, 3, false)]
    [InlineData(393, 16000, 3, false)]
    [InlineData(393, 852, 0, false)]
    [InlineData(393, 852, 10.5, false)]
    [InlineData(393, 852, double.NaN, false)]
    public void Only_a_size_a_phone_or_tablet_can_have_is_kept(int width, int height, double dpr, bool kept)
    {
        var store = new RemoteDeviceStore(File_);
        var known = Device();
        store.Add(known);
        store.Touch(known.Id, T0, new Viewport(width, height, dpr));
        Assert.Equal(kept ? new Viewport(width, height, dpr) : known.LastViewport, store.Find(known.Id)!.LastViewport);
        // A size that came with the pairing (or an older file) goes through the same limit.
        store.Add(Device("dev-c-AAAAAAAAAAAAAAAAAA") with { LastViewport = new Viewport(width, height, dpr) });
        Assert.Equal(kept, new RemoteDeviceStore(File_).Find("dev-c-AAAAAAAAAAAAAAAAAA")!.LastViewport != null);
    }

    private static DeviceScreen Phone(ScreenSide? portrait = null, ScreenSide? landscape = null) => new(393, 852, false) { Portrait = portrait, Landscape = landscape };
    private static readonly ScreenSide Upright = new(393, 852, 59, 0, 34, 0), Turned = new(852, 393, 0, 59, 21, 59);

    [Fact]
    public void Both_ways_a_device_was_held_are_kept_with_their_free_edges()
    {
        var store = new RemoteDeviceStore(File_);
        var id = Device().Id;
        store.Add(Device() with { LastViewport = null });
        // Signed in upright, then turned during the session.
        store.Touch(id, T0, new Viewport(393, 852, 3) { Platform = "ios", Screen = Phone(Upright) });
        Assert.True(store.SetScreen(id, new Viewport(852, 393, 3) { Screen = Phone(landscape: Turned) }));
        // The size stays the one of the sign-in; the screen knows both ways, also after a restart.
        var both = new Viewport(393, 852, 3) { Platform = "ios", Screen = Phone(Upright, Turned) };
        Assert.Equal(both, new RemoteDeviceStore(File_).Find(id)!.LastViewport);
        // Known already, or nothing said: nothing is written.
        var written = File.GetLastWriteTimeUtc(File_);
        Assert.True(store.SetScreen(id, new Viewport(393, 852, 3) { Screen = Phone(Upright) }));
        Assert.True(store.SetScreen(id, new Viewport(590, 713, 2)));
        Assert.True(store.SetScreen(id, null));
        Assert.Equal(written, File.GetLastWriteTimeUtc(File_));
        // A sign-in that says no screen (typing, two apps side by side) keeps it, and so does a change of the rights.
        store.Touch(id, T0.AddHours(1), new Viewport(590, 713, 2));
        store.ChangeAll(RemoteDefaults.Everything.ApplyTo);
        Assert.Equal(new Viewport(590, 713, 2) { Platform = "ios", Screen = both.Screen }, new RemoteDeviceStore(File_).Find(id)!.LastViewport);
        // Another screen (a foldable phone opened) starts again. It is no right, and a removed device gets nothing.
        var opened = new DeviceScreen(701, 841, false) { Landscape = new(841, 701, 0, 0, 0, 0) };
        Assert.True(store.SetScreen(id, new Viewport(841, 701, 2) { Screen = opened }));
        Assert.Equal(opened, new RemoteDeviceStore(File_).Find(id)!.LastViewport!.Screen);
        Assert.True(RemoteDeviceStore.SameRights(Device(), Device() with { LastViewport = both }));
        Assert.False(store.SetScreen("dev-ZZZZZZZZZZZZZZZZZZZZ", both));
        // A device that never said a usable size gets both with its first screen.
        store.Add(Device("dev-b-AAAAAAAAAAAAAAAAAA", fill: 0x43) with { LastViewport = null });
        Assert.True(store.SetScreen("dev-b-AAAAAAAAAAAAAAAAAA", both));
        Assert.Equal(both, new RemoteDeviceStore(File_).Find("dev-b-AAAAAAAAAAAAAAAAAA")!.LastViewport);
    }

    [Fact]
    public void An_older_EmberDeck_reads_the_file_with_a_screen_and_this_one_reads_the_old_file()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device() with { LastViewport = new Viewport(393, 852, 3) { Platform = "ios", Screen = Phone(Upright, Turned) } });
        // Every version since 0.28 takes only "version": 1, at most 8 levels, and the size by its four names; anything else
        // in the file costs it all devices. So the screen is one more value inside the size.
        var plain = ProtectedData.Unprotect(File.ReadAllBytes(File_), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser);
        var root = System.Text.Json.Nodes.JsonNode.Parse(plain, documentOptions: new() { MaxDepth = 8 })!;
        Assert.Equal(1, root["version"]!.GetValue<int>());
        var item = root["devices"]![0]!.AsObject();
        var size = item["lastViewport"]!.AsObject();
        Assert.Equal((393, 852, 3.0, "ios"), (size["w"]!.GetValue<int>(), size["h"]!.GetValue<int>(), size["dpr"]!.GetValue<double>(), size["platform"]!.GetValue<string>()));
        Assert.Equal(["w", "h", "dpr", "platform", "screen"], size.Select(p => p.Key));

        void Stored(System.Text.Json.Nodes.JsonNode? screen, bool named)
        {
            size.Remove("screen");
            if (named) size["screen"] = screen;
            File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(root.ToJsonString()), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        }
        // As the older version wrote it: the device and its size stay, the screen is simply not known yet.
        Stored(null, named: false);
        Assert.Equal(new Viewport(393, 852, 3) { Platform = "ios" }, Assert.Single(new RemoteDeviceStore(File_).All).LastViewport);
        // Nonsense in the file costs only the screen, or the side it stands in, never the device.
        foreach (var odd in new[] { "7", "[]", "{}", """{"w":393,"h":852,"bars":false}""", """{"w":852,"h":393,"bars":false,"portrait":{"w":393,"h":852,"top":0,"right":0,"bottom":0,"left":0}}""",
            """{"w":393,"h":852,"bars":false,"portrait":{"w":393,"h":852,"top":900,"right":0,"bottom":0,"left":0}}""", """{"w":393,"h":852,"bars":false,"landscape":{"w":393,"h":852,"top":0,"right":0,"bottom":0,"left":0}}""" })
        {
            Stored(System.Text.Json.Nodes.JsonNode.Parse(odd), named: true);
            Assert.Equal(new Viewport(393, 852, 3) { Platform = "ios" }, Assert.Single(new RemoteDeviceStore(File_).All).LastViewport);
        }
        Stored(System.Text.Json.Nodes.JsonNode.Parse("""{"w":393,"h":852,"bars":false,"portrait":{"w":393,"h":852,"top":59,"right":0,"bottom":34,"left":0},"landscape":{"w":4,"h":3}}"""), named: true);
        Assert.Equal(Phone(Upright), Assert.Single(new RemoteDeviceStore(File_).All).LastViewport!.Screen);
    }

    [Fact]
    public void The_interface_draws_the_same_sizes_the_host_accepts()
    {
        // deviceSizes.ts fromDevice drops a size outside the host's limits and nothing inside them.
        var body = Repository.Read("src/ui/src/preview/deviceSizes.ts");
        body = body[body.IndexOf("export function fromDevice", StringComparison.Ordinal)..];
        Assert.Contains(Viewport.MinSide.ToString(System.Globalization.CultureInfo.InvariantCulture), body, StringComparison.Ordinal);
        Assert.Contains(Viewport.MaxSide.ToString(System.Globalization.CultureInfo.InvariantCulture), body, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("glass", "glass")]
    [InlineData("classic", "classic")]
    [InlineData(null, null)]
    [InlineData("other", null)]
    public void Design_is_kept_for_the_pairing_and_invalid_values_follow_the_PC(string? design, string? expected)
    {
        var device = Device() with { InterfaceDesign = design };
        new RemoteDeviceStore(File_).Add(device);
        var again = new RemoteDeviceStore(File_);
        Assert.Equal(expected, again.Find(device.Id)!.InterfaceDesign);
    }

    [Fact]
    public void Preferred_orientation_is_kept_on_disk_even_when_the_phone_turns()
    {
        var store = new RemoteDeviceStore(File_);
        var device = Device() with { PreferredOrientation = "landscape", LastViewport = new Viewport(393, 852, 3) };
        store.Add(device);
        var again = Assert.Single(new RemoteDeviceStore(File_).All);
        Assert.Equal("landscape", again.PreferredOrientation);
        Assert.Equal(device.LastViewport, again.LastViewport);
    }

    [Fact]
    public void Expire_after_90_days()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device("dev-old-AAAAAAAAAAAAAAAA", T0));
        store.Add(Device("dev-new-AAAAAAAAAAAAAAAA", T0.AddDays(30)));

        Assert.Equal(0, store.ExpireInactive(T0.AddDays(90)));
        Assert.Equal(2, store.All.Count);
        Assert.Equal(1, store.ExpireInactive(T0.AddDays(90).AddSeconds(1)));
        Assert.Equal("dev-new-AAAAAAAAAAAAAAAA", Assert.Single(store.All).Id);
        // Written through: a restart does not bring the expired device back.
        Assert.Equal("dev-new-AAAAAAAAAAAAAAAA", Assert.Single(new RemoteDeviceStore(File_).All).Id);

        // Using a device keeps it.
        store.Touch("dev-new-AAAAAAAAAAAAAAAA", T0.AddDays(110));
        Assert.Equal(0, store.ExpireInactive(T0.AddDays(190)));
        Assert.Equal(1, store.ExpireInactive(T0.AddDays(201)));
        Assert.Empty(store.All);
    }

    [Fact]
    public void Update_touch_remove_and_remove_all_are_written_through()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device("dev-a-AAAAAAAAAAAAAAAAAA"));
        store.Add(Device("dev-b-AAAAAAAAAAAAAAAAAA", fill: 0x43));

        Assert.True(store.Update(store.Find("dev-a-AAAAAAAAAAAAAAAAAA")! with { Name = "Küche", Tier = RemoteTier.Control }));
        Assert.False(store.Update(Device("dev-missing-AAAAAAAAAAAAA")));
        store.Touch("dev-b-AAAAAAAAAAAAAAAAAA", T0.AddHours(1), new Viewport(1024, 1366, 2));
        store.Touch("dev-missing-AAAAAAAAAAAAA", T0.AddHours(1));

        var again = new RemoteDeviceStore(File_);
        Assert.Equal("Küche", again.Find("dev-a-AAAAAAAAAAAAAAAAAA")!.Name);
        Assert.Equal(RemoteTier.Control, again.Find("dev-a-AAAAAAAAAAAAAAAAAA")!.Tier);
        Assert.Equal(T0.AddHours(1), again.Find("dev-b-AAAAAAAAAAAAAAAAAA")!.LastSeen);
        Assert.Equal(new Viewport(1024, 1366, 2), again.Find("dev-b-AAAAAAAAAAAAAAAAAA")!.LastViewport);

        Assert.True(store.Remove("dev-a-AAAAAAAAAAAAAAAAAA"));
        Assert.False(store.Remove("dev-a-AAAAAAAAAAAAAAAAAA"));
        Assert.Null(new RemoteDeviceStore(File_).Find("dev-a-AAAAAAAAAAAAAAAAAA"));

        store.RemoveAll();
        Assert.Empty(store.All);
        Assert.False(File.Exists(File_));
        Assert.Empty(new RemoteDeviceStore(File_).All);
    }

    [Fact]
    public void A_device_needs_a_unique_id_and_a_256_bit_key()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        Assert.Throws<ArgumentException>(() => store.Add(Device()));
        Assert.Throws<ArgumentException>(() => store.Add(Device("dev-short-AAAAAAAAAAAAAA") with { Key = new byte[16] }));
        Assert.Throws<ArgumentException>(() => store.Add(Device("bad id with spaces")));
        Assert.Throws<ArgumentException>(() => store.Add(Device("dev-form-AAAAAAAAAAAAAAA") with { Form = "watch" }));
        // An all-zero key is a wiped one (a pairing answered twice), never stored.
        Assert.Throws<ArgumentException>(() => store.Add(Device("dev-zero-AAAAAAAAAAAAAAA") with { Key = new byte[32] }));
        Assert.Throws<ArgumentException>(() => store.Update(store.Find(Device().Id)! with { Key = new byte[32] }));
        // The caller's array is copied: changing it later changes nothing stored.
        var key = Enumerable.Repeat((byte)7, 32).ToArray();
        store.Add(Device("dev-copy-AAAAAAAAAAAAAAA") with { Key = key });
        key[0] = 0;
        Assert.Equal(7, store.Find("dev-copy-AAAAAAAAAAAAAAA")!.Key[0]);
        Assert.Equal(7, new RemoteDeviceStore(File_).Find("dev-copy-AAAAAAAAAAAAAAA")!.Key[0]);
        // A bounded list: the message names the real limit.
        for (var i = store.All.Count; i < RemoteDeviceStore.MaxDevices; i++) store.Add(Device($"dev-fill-{i:D2}-AAAAAAAAAAAA"));
        var full = Assert.Throws<InvalidOperationException>(() => store.Add(Device("dev-one-more-AAAAAAAAAAA")));
        Assert.Contains(RemoteDeviceStore.MaxDevices.ToString(System.Globalization.CultureInfo.InvariantCulture), full.Message);
    }

    [Fact]
    public void A_damaged_file_is_moved_aside_and_the_store_starts_empty()
    {
        File.WriteAllBytes(File_, [1, 2, 3, 4, 5]);
        var store = new RemoteDeviceStore(File_);
        Assert.Empty(store.All);
        // Kept for inspection instead of being overwritten by the next change.
        Assert.False(File.Exists(File_));
        Assert.Equal([1, 2, 3, 4, 5], File.ReadAllBytes(File_ + ".broken"));
        store.Add(Device());
        Assert.Single(new RemoteDeviceStore(File_).All);
        Assert.Equal([1, 2, 3, 4, 5], File.ReadAllBytes(File_ + ".broken"));

        // Readable JSON with broken entries: the broken entries (also an all-zero key) are left out, the good one stays.
        var json = """{"version":1,"devices":[{"id":"x"},{"id":"dev-zero-AAAAAAAAAAAAAAA","name":"Z","form":"phone","tier":"view","scopes":63,"key":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"},{"id":"dev-ok-AAAAAAAAAAAAAAAAA","name":"Tablet","form":"tablet","tier":"view","scopes":63,"key":"QkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkI","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"}]}""";
        File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(json), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        var device = Assert.Single(new RemoteDeviceStore(File_).All);
        Assert.Equal("tablet", device.Form);
        Assert.Equal(RemoteScopes.Default, device.Scopes);
        Assert.Null(device.LastViewport);
        Assert.Null(device.InterfaceDesign); // A paired device from an older version follows the PC.
        Assert.Null(device.PreferredOrientation);
        // Written before "PC-Aktionen" existed (no field), or with a value that is not true: off (R42).
        Assert.False(device.PcActions);
        Assert.False(device.HaScripts);
    }

    [Fact]
    public void The_pc_actions_grant_is_stored_and_off_unless_given()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        Assert.False(Assert.Single(new RemoteDeviceStore(File_).All).PcActions);
        Assert.True(store.Update(Device() with { Tier = RemoteTier.Control, PcActions = true }));
        Assert.True(Assert.Single(new RemoteDeviceStore(File_).All).PcActions);
        // Only a real true counts.
        var json = """{"version":1,"devices":[{"id":"dev-ok-AAAAAAAAAAAAAAAAA","name":"Tablet","form":"tablet","tier":"control","scopes":63,"pcActions":"true","haScripts":1,"key":"QkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkI","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"}]}""";
        File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(json), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        var read = Assert.Single(new RemoteDeviceStore(File_).All);
        Assert.False(read.PcActions);
        Assert.False(read.HaScripts);
        // Review I-2: an entry with "Nur ansehen" and both grants true (an older store) loads with both off.
        var viewOnly = """{"version":1,"devices":[{"id":"dev-ok-AAAAAAAAAAAAAAAAA","name":"Tablet","form":"tablet","tier":"view","scopes":63,"pcActions":true,"haScripts":true,"key":"QkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkI","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"}]}""";
        File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(viewOnly), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        var again = new RemoteDeviceStore(File_);
        var view = Assert.Single(again.All);
        Assert.False(view.PcActions);
        Assert.False(view.HaScripts);
        // A write under "Nur ansehen" keeps them off as well, whatever the record says.
        Assert.True(again.Update(view with { PcActions = true, HaScripts = true }));
        Assert.False(Assert.Single(new RemoteDeviceStore(File_).All).PcActions);
        Assert.False(again.Find(view.Id)!.HaScripts);
    }

    [Fact]
    public void A_file_that_cannot_be_opened_now_is_never_answered_as_empty_or_written_over()
    {
        new RemoteDeviceStore(File_).Add(Device());
        var before = File.ReadAllBytes(File_);
        RemoteDeviceStore store;
        // Another program holds the file (antivirus, backup): the store does not pretend there are no devices.
        using (new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            store = new RemoteDeviceStore(File_);
            var error = Assert.Throws<InvalidOperationException>(() => store.All);
            Assert.Equal("Die Liste der gekoppelten Geräte ist gerade nicht lesbar. Bitte versuche es gleich noch einmal.", error.Message);
            Assert.Throws<InvalidOperationException>(() => store.Find(Device().Id));
            Assert.Throws<InvalidOperationException>(() => store.Add(Device("dev-new-AAAAAAAAAAAAAAAA")));
        }
        Assert.Equal(before, File.ReadAllBytes(File_));
        Assert.False(File.Exists(File_ + ".broken"));
        // Free again: read on the next use.
        Assert.Equal(Device().Id, Assert.Single(store.All).Id);
        store.Add(Device("dev-new-AAAAAAAAAAAAAAAA"));
        Assert.Equal(2, new RemoteDeviceStore(File_).All.Count);
    }

    [Fact]
    public void A_failed_write_changes_nothing_so_a_revocation_is_never_lost()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device("dev-a-AAAAAAAAAAAAAAAAAA"));
        store.Add(Device("dev-b-AAAAAAAAAAAAAAAAAA", fill: 0x43));
        store.Add(Device("dev-c-AAAAAAAAAAAAAAAAAA", T0.AddDays(150), fill: 0x44));
        // A folder where the temporary file must go makes every write fail.
        var blocker = Directory.CreateDirectory(File_ + ".tmp");
        Assert.ThrowsAny<Exception>(() => store.Remove("dev-a-AAAAAAAAAAAAAAAAAA"));
        Assert.NotNull(store.Find("dev-a-AAAAAAAAAAAAAAAAAA"));
        Assert.ThrowsAny<Exception>(() => store.Add(Device("dev-d-AAAAAAAAAAAAAAAAAA")));
        Assert.Null(store.Find("dev-d-AAAAAAAAAAAAAAAAAA"));
        Assert.ThrowsAny<Exception>(() => store.Touch("dev-b-AAAAAAAAAAAAAAAAAA", T0.AddDays(1)));
        Assert.Equal(T0, store.Find("dev-b-AAAAAAAAAAAAAAAAAA")!.LastSeen);
        Assert.ThrowsAny<Exception>(() => store.ExpireInactive(T0.AddDays(200)));
        Assert.Equal(3, store.All.Count);
        Assert.ThrowsAny<Exception>(() => store.Update(store.Find("dev-b-AAAAAAAAAAAAAAAAAA")! with { Name = "Neu" }));
        Assert.Equal("Testgerät", store.Find("dev-b-AAAAAAAAAAAAAAAAAA")!.Name);
        blocker.Delete();

        // The removal was reported as failed and can be repeated; after a restart the state is the same as in memory.
        Assert.Equal(3, new RemoteDeviceStore(File_).All.Count);
        Assert.True(store.Remove("dev-a-AAAAAAAAAAAAAAAAAA"));
        Assert.Null(new RemoteDeviceStore(File_).Find("dev-a-AAAAAAAAAAAAAAAAAA"));

        // Deleting the file while another program holds it fails the same way.
        using (new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.Read))
            Assert.ThrowsAny<IOException>(() => store.RemoveAll());
        Assert.Equal(2, store.All.Count);
        store.RemoveAll();
        Assert.Empty(store.All);
    }

    [Fact]
    public void ViewOnlyStillTurnsEverythingOff()
    {
        // Every right of its own counts only from "Bedienen" on (GrantsApply): "Nur ansehen" stores all seven off, however it
        // is asked for (added, updated, changed all at once), and a later "Bedienen" never brings one back by itself.
        var store = new RemoteDeviceStore(File_);
        var everything = RemoteDefaults.Everything.ApplyTo(Device()) with { Files = true, PhoneNotices = true };
        store.Add(everything with { Tier = RemoteTier.View });
        static (bool, bool, bool, bool, bool, bool, bool) Rights(RemoteDevice d) => (d.HaScripts, d.PcActions, d.PcControl, d.DiscordControl, d.AgentApprovals, d.Files, d.PhoneNotices);
        Assert.Equal((false, false, false, false, false, false, false), Rights(store.Find(Device().Id)!));
        Assert.True(store.Update(everything));
        Assert.Equal((true, true, true, true, true, true, true), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
        Assert.Equal(1, store.ChangeAll(d => d with { Tier = RemoteTier.View }));
        Assert.Equal((false, false, false, false, false, false, false), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
        Assert.True(store.Update(store.Find(Device().Id)! with { Tier = RemoteTier.Control }));
        Assert.Equal((false, false, false, false, false, false, false), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
        Assert.True(RemoteDeviceStore.GrantsApply(RemoteTier.Control) && RemoteDeviceStore.GrantsApply(RemoteTier.Launch) && !RemoteDeviceStore.GrantsApply(RemoteTier.View));
    }

    [Fact]
    public void ChangeAll_writes_every_device_at_once_and_counts_the_changed_rights()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device("dev-a-AAAAAAAAAAAAAAAAAA"));
        store.Add(RemoteDefaults.Everything.ApplyTo(Device("dev-b-AAAAAAAAAAAAAAAAAA", fill: 0x43)));
        // One already has everything: only the other one counts; both are read back raised, the rest of each stays.
        Assert.Equal(1, store.ChangeAll(RemoteDefaults.Everything.ApplyTo));
        Assert.All(new RemoteDeviceStore(File_).All, d => Assert.True(RemoteDeviceStore.SameRights(d, RemoteDefaults.Everything.ApplyTo(d)), d.Id));
        Assert.Equal(new Viewport(390, 844, 3), new RemoteDeviceStore(File_).Find("dev-a-AAAAAAAAAAAAAAAAAA")!.LastViewport);
        // Nothing to change: nothing written.
        var before = File.GetLastWriteTimeUtc(File_);
        Assert.Equal(0, store.ChangeAll(RemoteDefaults.Everything.ApplyTo));
        Assert.Equal(before, File.GetLastWriteTimeUtc(File_));
        // A change may not touch a device's id; a failed write changes nothing (all or none).
        Assert.Throws<ArgumentException>(() => store.ChangeAll(d => d with { Id = "dev-z-AAAAAAAAAAAAAAAAAA" }));
        var blocker = Directory.CreateDirectory(File_ + ".tmp");
        Assert.ThrowsAny<Exception>(() => store.ChangeAll(d => d with { Tier = RemoteTier.View }));
        blocker.Delete();
        Assert.All(store.All, d => Assert.Equal(RemoteTier.Launch, d.Tier));
        Assert.All(new RemoteDeviceStore(File_).All, d => Assert.Equal(RemoteTier.Launch, d.Tier));
    }

    /// <summary>Files under way and a phone's notifications go with the right (RemoteUploads, RemoteNotices). So whatever takes it
    /// away says so, also the 90 days, for which nobody presses anything.</summary>
    [Fact]
    public void Every_right_and_every_device_that_goes_is_told_and_nothing_else_is()
    {
        const string A = "dev-a-AAAAAAAAAAAAAAAAAA", B = "dev-b-AAAAAAAAAAAAAAAAAA", C = "dev-c-AAAAAAAAAAAAAAAAAA";
        var store = new RemoteDeviceStore(File_);
        var told = 0;
        var readable = true;
        store.RightsChanged += () =>
        {
            // Written already, and outside the lock: whoever listens reads the list, on another thread too.
            var known = Task.Run(() => store.All.Count);
            readable &= known.Wait(TimeSpan.FromSeconds(5)) && known.Result == new RemoteDeviceStore(File_).All.Count;
            told++;
        };
        void Tells(int times, string what, Action change)
        {
            told = 0;
            change();
            Assert.Equal((what, times, true), (what, told, readable));
        }
        foreach (var id in new[] { A, B, C }) store.Add(Device(id) with { Tier = RemoteTier.Control, PhoneNotices = true });
        Tells(0, "name", () => store.Update(store.Find(A)! with { Name = "Küche", LayoutId = "layout-1" }));
        Tells(0, "sign-in", () => store.Touch(A, T0.AddHours(1), new Viewport(393, 852, 3), "App 1.2.0"));
        Tells(0, "address", () => store.SetAppLan(A, ""));
        Tells(1, "right", () => store.Update(store.Find(A)! with { PhoneNotices = false }));
        Tells(1, "only looks", () => store.Update(store.Find(B)! with { Tier = RemoteTier.View }));
        Tells(1, "raise", () => store.ChangeAll(RemoteDefaults.Everything.ApplyTo));
        Tells(0, "raised already", () => store.ChangeAll(RemoteDefaults.Everything.ApplyTo));
        Tells(1, "removed", () => store.Remove(C));
        Tells(0, "not there", () => store.Remove(C));
        Tells(0, "nobody too old", () => store.ExpireInactive(T0.AddDays(90)));
        var blocker = Directory.CreateDirectory(File_ + ".tmp");
        Tells(0, "not written", () => Assert.ThrowsAny<Exception>(() => store.Remove(B)));
        blocker.Delete();
        // A was there an hour later than B.
        Tells(1, "90 days", () => store.ExpireInactive(T0.AddDays(90).AddMinutes(1)));
        Assert.Equal(A, Assert.Single(store.All).Id);
        Tells(1, "all removed", store.RemoveAll);
        Tells(0, "none left", store.RemoveAll);
    }

    [Fact]
    public void A_listener_that_fails_undoes_no_change()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        store.RightsChanged += () => throw new InvalidOperationException();
        Assert.True(store.Remove(Device().Id));
        Assert.Empty(new RemoteDeviceStore(File_).All);
    }

    [Fact]
    public void The_list_keeps_which_version_of_the_rights_it_reached()
    {
        // No list has nothing to change; one written by hand here stands for what a version left on the disk.
        Assert.Equal(RemoteConfig.CurrentGrantsVersion, new RemoteDeviceStore(File_).GrantsVersion);
        void Written(string number, string fields)
        {
            var key = RemoteCrypto.B64Url(Enumerable.Repeat((byte)0x42, 32).ToArray());
            var json = $$"""{"version":1,{{number}}"devices":[{"id":"{{Device().Id}}","name":"Demo-Pixel","form":"phone","tier":"view","scopes":63,"haScripts":false,"pcActions":false,{{fields}}"key":"{{key}}","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"}]}""";
            File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(json), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        }
        const string since031 = "\"pcControl\":false,";
        foreach (var (number, fields, version) in new[]
                 {
                     ("", "", 1), ("", since031, 2), ("\"grantsVersion\":1,", since031, 1), ("\"grantsVersion\":3,", since031, 3),
                     // A number that is none counts as missing.
                     ("\"grantsVersion\":\"3\",", since031, 2), ("\"grantsVersion\":0,", since031, 2), ("\"grantsVersion\":null,", "", 1),
                 })
        {
            Written(number, fields);
            Assert.True(version == new RemoteDeviceStore(File_).GrantsVersion, number + fields);
        }

        // A sign-in writes the number as it is; a write that fails claims nothing.
        Written("", "");
        var store = new RemoteDeviceStore(File_);
        store.Touch(Device().Id, T0);
        Assert.Equal(1, new RemoteDeviceStore(File_).GrantsVersion);
        var blocker = Directory.CreateDirectory(File_ + ".tmp");
        Assert.ThrowsAny<Exception>(() => store.ChangeAll(RemoteDefaults.Everything.ApplyTo, 3));
        blocker.Delete();
        Assert.Equal((1, 1), (store.GrantsVersion, new RemoteDeviceStore(File_).GrantsVersion));
        store.ChangeAll(RemoteDefaults.Everything.ApplyTo, 3);
        Assert.Equal(3, new RemoteDeviceStore(File_).GrantsVersion);

        // The number of a newer version is never lowered.
        Written("\"grantsVersion\":9,", since031);
        var newer = new RemoteDeviceStore(File_);
        newer.KnowGrantsVersion(3);
        newer.ChangeAll(RemoteDefaults.Everything.ApplyTo, 3);
        Assert.Equal((9, 9), (newer.GrantsVersion, new RemoteDeviceStore(File_).GrantsVersion));

        // A file that cannot be read yet: what was learned meanwhile and what the file says, the higher one.
        Written("", since031);
        RemoteDeviceStore held;
        using (new FileStream(File_, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            held = new RemoteDeviceStore(File_);
            Assert.Throws<InvalidOperationException>(() => held.GrantsVersion);
        }
        Assert.Equal(2, held.GrantsVersion);
    }

    [Fact]
    public void Last_client_is_kept_cleaned_and_only_for_display()
    {
        // What the device last said it runs as (its hello, lane L2): kept with the device, cleaned to
        // [A-Za-z0-9 .·-], at most 40 characters; a browser sends none (null).
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        store.Touch(Device().Id, T0.AddMinutes(1), null, "app 1.0.0 · WebView 124");
        Assert.Equal("app 1.0.0 · WebView 124", new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient);
        store.Touch(Device().Id, T0.AddMinutes(2), null, "app‮ 1.0<script>" + new string('x', 80));
        var odd = new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient!;
        Assert.True(odd.Length <= 40);
        Assert.Matches("^[A-Za-z0-9 .·-]*$", odd);
        Assert.StartsWith("app 1.0script", odd, StringComparison.Ordinal);
        // A sign-in without a client line keeps it (a write-back of the hello is never lost to a later sign-in) …
        store.Update(store.Find(Device().Id)! with { LastClient = "app 1.0.0" });
        store.Touch(Device().Id, T0.AddMinutes(3));
        Assert.Equal("app 1.0.0", new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient);
        // … a browser's hello (no client) clears it.
        store.Touch(Device().Id, T0.AddMinutes(4), null, null);
        Assert.Null(new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient);
        Assert.Null(RemoteDeviceStore.CleanClient("  \u0007 "));
        // Kept and cleaned through every write (Update, ChangeAll), and a record of an older version has none.
        store.Update(store.Find(Device().Id)! with { LastClient = "app 2.0.0 · WebView 130\u0000" });
        Assert.Equal("app 2.0.0 · WebView 130", new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient);
        store.ChangeAll(RemoteDefaults.Everything.ApplyTo);
        Assert.Equal("app 2.0.0 · WebView 130", new RemoteDeviceStore(File_).Find(Device().Id)!.LastClient);
        var key = RemoteCrypto.B64Url(Enumerable.Repeat((byte)0x42, 32).ToArray());
        var old = System.Text.Json.Nodes.JsonNode.Parse($$"""{"version":1,"devices":[{"id":"dev-old-AAAAAAAAAAAAAAAA","name":"Demo-Pixel","form":"phone","tier":"view","scopes":63,"haScripts":false,"pcActions":false,"layoutId":null,"lastViewport":null,"key":"{{key}}","pairedAt":"2026-12-13T12:00:00+00:00","lastSeen":"2026-12-13T12:00:00+00:00"}]}""")!;
        File.WriteAllBytes(File_, ProtectedData.Protect(Encoding.UTF8.GetBytes(old.ToJsonString()), RemoteDeviceStore.Entropy, DataProtectionScope.CurrentUser));
        Assert.Null(Assert.Single(new RemoteDeviceStore(File_).All).LastClient);
        // It never changes the rights.
        Assert.True(RemoteDeviceStore.SameRights(Device(), Device() with { LastClient = "app 9" }));
    }

    [Fact]
    public void The_apps_wifi_address_is_kept_alone_and_only_in_its_own_form()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        Assert.Null(store.Find(Device().Id)!.AppLan);
        // Built from numbers: the repository keeps no private address as text.
        var lan = "http://" + string.Join('.', 192, 168, 0, 20) + ":47823/";
        Assert.True(store.SetAppLan(Device().Id, lan));
        Assert.Equal(lan, new RemoteDeviceStore(File_).Find(Device().Id)!.AppLan);
        // Only that field: a sign-in and a change of the rights keep it, and it is no right.
        store.Touch(Device().Id, T0.AddMinutes(1), null, null);
        store.ChangeAll(RemoteDefaults.Everything.ApplyTo);
        Assert.Equal(lan, new RemoteDeviceStore(File_).Find(Device().Id)!.AppLan);
        Assert.True(RemoteDeviceStore.SameRights(Device(), Device() with { AppLan = lan }));
        // "" is "none was given"; anything but a private address in EmberDeck's form is "not known".
        Assert.True(store.SetAppLan(Device().Id, ""));
        Assert.Equal("", new RemoteDeviceStore(File_).Find(Device().Id)!.AppLan);
        Assert.True(store.SetAppLan(Device().Id, "http://192.0.2.10:47823/"));
        Assert.Null(new RemoteDeviceStore(File_).Find(Device().Id)!.AppLan);
        Assert.False(store.SetAppLan("dev-ZZZZZZZZZZZZZZZZZZZZ", lan));
    }

    [Fact]
    public void Handed_out_records_carry_their_own_key()
    {
        var store = new RemoteDeviceStore(File_);
        store.Add(Device());
        store.Find(Device().Id)!.Key[0] = 0;
        store.All[0].Key[1] = 0;
        var key = store.Find(Device().Id)!.Key;
        Assert.Equal(0x42, key[0]);
        Assert.Equal(0x42, key[1]);
    }
}

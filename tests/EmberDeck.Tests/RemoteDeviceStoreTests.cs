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
        // Every right of its own counts only from "Bedienen" on (GrantsApply): "Nur ansehen" stores all five off, however it
        // is asked for (added, updated, changed all at once), and a later "Bedienen" never brings one back by itself.
        var store = new RemoteDeviceStore(File_);
        var everything = RemoteDefaults.Everything.ApplyTo(Device());
        store.Add(everything with { Tier = RemoteTier.View });
        static (bool, bool, bool, bool, bool) Rights(RemoteDevice d) => (d.HaScripts, d.PcActions, d.PcControl, d.DiscordControl, d.AgentApprovals);
        Assert.Equal((false, false, false, false, false), Rights(store.Find(Device().Id)!));
        Assert.True(store.Update(everything));
        Assert.Equal((true, true, true, true, true), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
        Assert.Equal(1, store.ChangeAll(d => d with { Tier = RemoteTier.View }));
        Assert.Equal((false, false, false, false, false), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
        Assert.True(store.Update(store.Find(Device().Id)! with { Tier = RemoteTier.Control }));
        Assert.Equal((false, false, false, false, false), Rights(new RemoteDeviceStore(File_).Find(Device().Id)!));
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

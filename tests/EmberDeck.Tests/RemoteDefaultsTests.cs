using System.Text.Json.Nodes;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The rights a newly paired phone or tablet gets (remote.json "deviceDefaults", E7): set by the installer and
/// the setup (all ticked unless the person unticks something), read back from remote.json, and never more than the tier
/// allows ("Nur ansehen" turns every right of its own off).</summary>
public sealed class RemoteDefaultsTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "emberdeck-remote-defaults-" + Guid.NewGuid().ToString("N"));
    private string File_ => Path.Combine(_dir, "remote.json");

    public RemoteDefaultsTests() => Directory.CreateDirectory(_dir);
    public void Dispose() => Directory.Delete(_dir, true);

    [Fact]
    public void FromSetupTokens_AllTokens_GivesEverything()
    {
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.FromSetupTokens("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data"));
        // Order and spaces do not matter.
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.FromSetupTokens(" data, files, approvals ,discord,pcControl,pcActions,haScripts,launch,control "));
        Assert.Equal(RemoteTier.Launch, RemoteDefaults.Everything.Tier);
        Assert.Equal(RemoteScopes.All, RemoteDefaults.Everything.Scopes);
    }

    [Fact]
    public void FromSetupTokens_LaunchImpliesControl()
    {
        var defaults = RemoteDefaults.FromSetupTokens("launch");
        Assert.NotNull(defaults);
        Assert.Equal(RemoteTier.Launch, defaults.Tier);
        Assert.False(defaults.HaScripts || defaults.PcActions || defaults.PcControl || defaults.DiscordControl || defaults.AgentApprovals || defaults.Files);
    }

    [Theory]
    [InlineData("approvals")]
    [InlineData("haScripts")]
    [InlineData("pcActions")]
    [InlineData("pcControl")]
    [InlineData("discord")]
    [InlineData("files")]
    public void FromSetupTokens_ApprovalsImpliesControl(string token)
    {
        // Every right of its own needs "Bedienen": ticking it alone gives the tier with it.
        var defaults = RemoteDefaults.FromSetupTokens(token);
        Assert.NotNull(defaults);
        Assert.Equal(RemoteTier.Control, defaults.Tier);
        Assert.Equal(token == "approvals", defaults.AgentApprovals);
        Assert.Equal(token == "haScripts", defaults.HaScripts);
        Assert.Equal(token == "pcActions", defaults.PcActions);
        Assert.Equal(token == "pcControl", defaults.PcControl);
        Assert.Equal(token == "discord", defaults.DiscordControl);
        Assert.Equal(token == "files", defaults.Files);
    }

    [Theory]
    [InlineData("")]
    [InlineData(null)]
    [InlineData("foo")]
    [InlineData("   ")]
    [InlineData("control,foo")]
    [InlineData(",,")]
    [InlineData(" , ")]
    public void FromSetupTokens_EmptyOrUnknown_GivesNull(string? text) => Assert.Null(RemoteDefaults.FromSetupTokens(text));

    [Fact]
    public void FromSetupTokens_View_IsAChoiceOfItsOwn()
    {
        // Ruling R12: everything unticked in the installer is "view" – "Nur ansehen" with the usual areas, every area with
        // "data"; it is a choice (not null), so the one-time raise never overrides it.
        Assert.Equal(RemoteDefaults.Conservative, RemoteDefaults.FromSetupTokens("view"));
        Assert.Equal(RemoteDefaults.Conservative with { Scopes = RemoteScopes.All }, RemoteDefaults.FromSetupTokens("view,data"));
        Assert.Equal(RemoteDefaults.Conservative, RemoteDefaults.FromSetupTokens(" VIEW "));
        // The tokens add up: a right ticked as well still brings "Bedienen" with it.
        Assert.Equal(RemoteTier.Control, RemoteDefaults.FromSetupTokens("view,pcControl")!.Tier);
    }

    [Fact]
    public void FromSetupTokens_IgnoresEmptyItems()
    {
        // Ruling R12: a trailing or doubled comma is no unknown token.
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.FromSetupTokens("control,launch,haScripts,pcActions,pcControl,discord,approvals,files,data,"));
        Assert.Equal(RemoteDefaults.FromSetupTokens("control,data"), RemoteDefaults.FromSetupTokens(",control,, data ,"));
        Assert.Null(RemoteDefaults.FromSetupTokens("control,,foo"));
    }

    [Fact]
    public void FromSetupTokens_WithoutData_UsesDefaultScopes()
    {
        Assert.Equal(RemoteScopes.Default, RemoteDefaults.FromSetupTokens("control")!.Scopes);
        Assert.Equal(RemoteScopes.Default, RemoteDefaults.FromSetupTokens("control,launch,haScripts,pcActions,pcControl,discord,approvals")!.Scopes);
        // "data" alone shares every data area, without any right to change something.
        var data = RemoteDefaults.FromSetupTokens("data")!;
        Assert.Equal(RemoteScopes.All, data.Scopes);
        Assert.Equal(RemoteTier.View, data.Tier);
    }

    [Fact]
    public void Normalized_ViewOnly_TurnsGrantsOff()
    {
        var viewOnly = RemoteDefaults.Everything with { Tier = RemoteTier.View };
        var normalized = viewOnly.Normalized();
        Assert.Equal(RemoteDefaults.Conservative with { Scopes = RemoteScopes.All }, normalized);
        // From "Bedienen" on the rights stay as they are.
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.Everything.Normalized());
        Assert.Equal(RemoteDefaults.Everything with { Tier = RemoteTier.Control }, (RemoteDefaults.Everything with { Tier = RemoteTier.Control }).Normalized());
        // A tier that is none counts as "Nur ansehen"; data areas the host does not know are dropped.
        Assert.Equal(RemoteTier.View, (RemoteDefaults.Everything with { Tier = (RemoteTier)7 }).Normalized().Tier);
        Assert.Equal(RemoteScopes.All, (RemoteDefaults.Everything with { Scopes = (RemoteScopes)(-1) }).Normalized().Scopes);
        // Conservative is "Nur ansehen" with the areas a new device always saw.
        Assert.Equal(new RemoteDefaults(RemoteTier.View, RemoteScopes.Default, false, false, false, false, false, false), RemoteDefaults.Conservative);
    }

    [Fact]
    public void Json_RoundTrip_KeepsEverything()
    {
        foreach (var defaults in new[]
                 {
                     RemoteDefaults.Everything, RemoteDefaults.Conservative,
                     new RemoteDefaults(RemoteTier.Control, RemoteScopes.System | RemoteScopes.Friends | RemoteScopes.Windows, false, true, true, false, true, false),
                     new RemoteDefaults(RemoteTier.Control, RemoteScopes.System, false, false, false, false, false, true),
                 })
            Assert.Equal(defaults, RemoteDefaults.FromJson(JsonNode.Parse(defaults.ToJson().ToJsonString())));
        // The words of commands.ts (DeviceDefaults): tier and data areas by name, each right as a flag.
        var json = RemoteDefaults.Everything.ToJson();
        Assert.Equal("launch", json["tier"]!.GetValue<string>());
        Assert.Equal(13, json["scopes"]!.AsArray().Count);
        Assert.Contains("friends", json["scopes"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Contains("windows", json["scopes"]!.AsArray().Select(n => n!.GetValue<string>()));
        foreach (var key in new[] { "haScripts", "pcActions", "pcControl", "discordControl", "agentApprovals", "files" }) Assert.True(json[key]!.GetValue<bool>(), key);
        // Read back normalized: "Nur ansehen" with rights in the file gives no rights.
        var viewWithRights = JsonNode.Parse("""{"tier":"view","scopes":["system"],"haScripts":true,"pcActions":true,"pcControl":true,"discordControl":true,"agentApprovals":true,"files":true}""");
        Assert.Equal(new RemoteDefaults(RemoteTier.View, RemoteScopes.System, false, false, false, false, false, false), RemoteDefaults.FromJson(viewWithRights));
        // A right that is missing (a file from before it existed) is off.
        Assert.Equal(new RemoteDefaults(RemoteTier.Control, RemoteScopes.Media, true, false, false, false, false, false),
            RemoteDefaults.FromJson(JsonNode.Parse("""{"tier":"control","scopes":["media"],"haScripts":true}""")));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("42")]
    [InlineData("\"everything\"")]
    [InlineData("[]")]
    [InlineData("{}")]
    [InlineData("""{"tier":"admin","scopes":["system"]}""")]
    [InlineData("""{"tier":"launch"}""")]
    [InlineData("""{"tier":"launch","scopes":"system"}""")]
    [InlineData("""{"tier":"launch","scopes":["system","everything"]}""")]
    [InlineData("""{"tier":"launch","scopes":[1,2]}""")]
    public void FromJson_Garbage_GivesConservative(string? text) =>
        Assert.Equal(RemoteDefaults.Conservative, RemoteDefaults.FromJson(text is null ? null : JsonNode.Parse(text)));

    [Fact]
    public void ApplyTo_SetsTierScopesAndEveryRight()
    {
        var device = new RemoteDevice("dev-AAAAAAAAAAAAAAAAAAAA", "Demo-Pixel", "phone", RemoteTier.View, RemoteScopes.Default, false, "layout-1", null,
            Enumerable.Repeat((byte)0x42, 32).ToArray(), DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch) { LastClient = "app 1.0.0 · WebView 124" };
        var raised = RemoteDefaults.Everything.ApplyTo(device);
        Assert.Equal((RemoteTier.Launch, RemoteScopes.All, true, true, true, true, true, true),
            (raised.Tier, raised.Scopes, raised.HaScripts, raised.PcActions, raised.PcControl, raised.DiscordControl, raised.AgentApprovals, raised.Files));
        // Everything else of the device stays as it was.
        Assert.Equal((device.Id, device.Name, device.LayoutId, device.Key, device.LastClient), (raised.Id, raised.Name, raised.LayoutId, raised.Key, raised.LastClient));
        // Applied normalized: "Nur ansehen" never carries a right.
        var lowered = (RemoteDefaults.Everything with { Tier = RemoteTier.View }).ApplyTo(raised);
        Assert.Equal((RemoteTier.View, false, false, false, false, false, false),
            (lowered.Tier, lowered.HaScripts, lowered.PcActions, lowered.PcControl, lowered.DiscordControl, lowered.AgentApprovals, lowered.Files));
    }

    [Fact]
    public void Scopes_All_HasThirteenAreas_AndDefaultStaysTheOldSix()
    {
        Assert.Equal(2048, (int)RemoteScopes.Friends);
        Assert.Equal(4096, (int)RemoteScopes.Windows);
        Assert.Equal(8191, (int)RemoteScopes.All);
        Assert.Equal(RemoteScopes.System | RemoteScopes.Media | RemoteScopes.Weather | RemoteScopes.Games | RemoteScopes.HomeAssistant | RemoteScopes.Agents, RemoteScopes.Default);
        // The interface names both new areas (commands.ts: RemoteScopeName).
        Assert.Equal(["friends", "windows"], RemoteStatusView.ScopeTexts(RemoteScopes.Friends | RemoteScopes.Windows));
        Assert.Equal(RemoteScopes.Friends | RemoteScopes.Windows, RemoteStatusView.ParseScopes(["friends", "windows"]));
    }

    [Fact]
    public void Config_KeepsGrantsVersionDefaultsAndAutoUpdate()
    {
        // Missing (a remote.json from before): version 1 (the one-time raise is still due), conservative defaults, the
        // app's automatic update on.
        var fresh = RemoteConfig.Load(File_);
        Assert.Equal((1, RemoteDefaults.Conservative, true), (fresh.GrantsVersion, fresh.DeviceDefaults, fresh.AppAutoUpdate));
        File.WriteAllText(File_, """{"usage":"devices","enabled":true}""");
        var old = RemoteConfig.Load(File_);
        Assert.Equal((1, RemoteDefaults.Conservative, true), (old.GrantsVersion, old.DeviceDefaults, old.AppAutoUpdate));
        // Saved and read back.
        var config = RemoteConfig.Default with { GrantsVersion = RemoteConfig.CurrentGrantsVersion, DeviceDefaults = RemoteDefaults.Everything, AppAutoUpdate = false };
        config.Save(File_);
        Assert.Equal(config, RemoteConfig.Load(File_));
        var text = File.ReadAllText(File_);
        Assert.Contains("\"grantsVersion\": 3", text);
        Assert.Contains("\"appAutoUpdate\": false", text);
        Assert.Contains("\"deviceDefaults\"", text);
        // A damaged value falls back on its own (remote.json alone: the rights' own file would keep the version).
        File.Delete(Path.Combine(_dir, RemoteConfig.GrantsFileName));
        File.WriteAllText(File_, """{"grantsVersion":"two","deviceDefaults":{"tier":"root"},"appAutoUpdate":"no"}""");
        var damaged = RemoteConfig.Load(File_);
        Assert.Equal((1, RemoteDefaults.Conservative, true), (damaged.GrantsVersion, damaged.DeviceDefaults, damaged.AppAutoUpdate));
    }

    private static RemoteDevice Paired(RemoteTier tier = RemoteTier.Control) =>
        new("dev-AAAAAAAAAAAAAAAAAAAA", "Demo-Pixel", "phone", tier, RemoteScopes.Default, false, null, null,
            Enumerable.Repeat((byte)0x42, 32).ToArray(), DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);

    [Fact]
    public void SameRights_SeesEveryRightOfTheDevice()
    {
        // Review T0, Important 1: every right lives in one comparison. Flipping any flag of the record, the tier or the data
        // areas makes it differ – a right added later without SameRights fails here.
        var device = Paired();
        Assert.True(RemoteDeviceStore.SameRights(device, device with { Name = "Anders", LayoutId = "b", LastClient = "app 1.0.0" }));
        Assert.False(RemoteDeviceStore.SameRights(device, device with { Tier = RemoteTier.Launch }));
        Assert.False(RemoteDeviceStore.SameRights(device, device with { Scopes = RemoteScopes.All }));
        var flags = typeof(RemoteDevice).GetProperties().Where(p => p.PropertyType == typeof(bool) && p.CanWrite).ToList();
        Assert.Equal(["AgentApprovals", "DiscordControl", "Files", "HaScripts", "PcActions", "PcControl", "PhoneNotices"], flags.Select(p => p.Name).Order(StringComparer.Ordinal));
        foreach (var flag in flags)
        {
            var other = device with { };
            flag.SetValue(other, !(bool)flag.GetValue(device)!);
            Assert.False(RemoteDeviceStore.SameRights(device, other), flag.Name);
        }
    }

    [Fact]
    public void Store_KeepsTheNewRights_OnlyFromBedienenOn()
    {
        var path = Path.Combine(_dir, RemoteDeviceStore.FileName);
        var store = new RemoteDeviceStore(path);
        store.Add(Paired() with { PcControl = true, DiscordControl = true, AgentApprovals = true });
        var read = new RemoteDeviceStore(path).Find("dev-AAAAAAAAAAAAAAAAAAAA")!;
        Assert.Equal((true, true, true), (read.PcControl, read.DiscordControl, read.AgentApprovals));
        // "Nur ansehen": stored off, also when asked for.
        Assert.True(store.Update(read with { Tier = RemoteTier.View }));
        var viewOnly = new RemoteDeviceStore(path).Find("dev-AAAAAAAAAAAAAAAAAAAA")!;
        Assert.Equal((false, false, false), (viewOnly.PcControl, viewOnly.DiscordControl, viewOnly.AgentApprovals));
        Assert.Equal((false, false, false), (store.Find("dev-AAAAAAAAAAAAAAAAAAAA")!.PcControl, store.Find("dev-AAAAAAAAAAAAAAAAAAAA")!.DiscordControl, store.Find("dev-AAAAAAAAAAAAAAAAAAAA")!.AgentApprovals));
    }

    [Fact]
    public void NewDeviceGetsConfiguredDefaults()
    {
        // A pairing the PC allowed stores the rights the dialog answered with – preselected from "deviceDefaults" – instead
        // of a fixed "Nur ansehen"; normalized ("Nur ansehen" carries no right).
        var store = new RemoteDeviceStore(Path.Combine(_dir, RemoteDeviceStore.FileName));
        RemoteDevice Paired(RemoteDefaults grants, string? layout = null)
        {
            var pairing = new RemotePairing();
            var offer = pairing.Start(DateTimeOffset.UnixEpoch);
            var secret = RemoteCrypto.FromB64Url(offer.QrSecretB64);
            var nonceS = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
            var nonceC = RemoteCrypto.B64Url(RemoteCrypto.Random(16));
            var proof = new JsonObject
            {
                ["t"] = "pair", ["nonceC"] = nonceC, ["name"] = "Demo-Pixel",
                ["proof"] = RemoteCrypto.B64Url(RemoteCrypto.Hmac(secret, "pair", nonceS, nonceC, "Demo-Pixel")),
            };
            Assert.Equal(PairResult.Ok, pairing.TryVerify(nonceS, proof, DateTimeOffset.UnixEpoch, out var pending));
            return pairing.Confirm(pending!, (grants, layout), "phone", null, store, DateTimeOffset.UnixEpoch)!;
        }
        static (RemoteTier, RemoteScopes, bool, bool, bool, bool, bool, bool) Rights(RemoteDevice d) =>
            (d.Tier, d.Scopes, d.HaScripts, d.PcActions, d.PcControl, d.DiscordControl, d.AgentApprovals, d.Files);
        static (RemoteTier, RemoteScopes, bool, bool, bool, bool, bool, bool) Of(RemoteDefaults r) =>
            (r.Tier, r.Scopes, r.HaScripts, r.PcActions, r.PcControl, r.DiscordControl, r.AgentApprovals, r.Files);

        Assert.Equal(Of(RemoteDefaults.Everything), Rights(Paired(RemoteDefaults.Everything, "layout-1")));
        var some = new RemoteDefaults(RemoteTier.Control, RemoteScopes.System | RemoteScopes.Friends, true, false, true, false, true, true);
        Assert.Equal(Of(some), Rights(Paired(some)));
        Assert.Equal(Of(RemoteDefaults.Conservative with { Scopes = RemoteScopes.All }), Rights(Paired(RemoteDefaults.Everything with { Tier = RemoteTier.View })));
        Assert.Equal(3, store.All.Count);
        // "Mitteilungen dieses Handys zeigen" comes with no pairing, whatever the dialog answered.
        Assert.All(store.All, d => Assert.False(d.PhoneNotices, d.Id));
        Assert.Equal("layout-1", store.All.Single(d => d.Tier == RemoteTier.Launch).LayoutId);
    }

    [Fact]
    public void Device_NewRightsAreOffUnlessSet()
    {
        var device = new RemoteDevice("dev-AAAAAAAAAAAAAAAAAAAA", "Demo-Pixel", "phone", RemoteTier.Launch, RemoteScopes.All, true, null, null,
            Enumerable.Repeat((byte)0x42, 32).ToArray(), DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch);
        Assert.False(device.PcActions || device.PcControl || device.DiscordControl || device.AgentApprovals || device.Files || device.PhoneNotices);
        Assert.Null(device.LastClient);
    }

    [Fact]
    public void Phone_notices_are_no_part_of_any_default()
    {
        // The switch "Mitteilungen dieses Handys zeigen" is set in the device's settings only: the defaults have no such
        // right, no word of the installer names it, and a "deviceDefaults" that claims it gives nothing.
        Assert.DoesNotContain(typeof(RemoteDefaults).GetProperties(), p => p.Name.Contains("Notice", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(RemoteDefaults.SetupTokens, t => t.Contains("notice", StringComparison.OrdinalIgnoreCase));
        Assert.Null(RemoteDefaults.FromSetupTokens("control,phoneNotices"));
        var claimed = RemoteDefaults.Everything.ToJson();
        claimed["phoneNotices"] = true;
        Assert.Equal(RemoteDefaults.Everything, RemoteDefaults.FromJson(claimed));
        Assert.DoesNotContain("phoneNotices", RemoteDefaults.FromJson(claimed).ToJson().ToJsonString(), StringComparison.Ordinal);
        // Everything applied to a device leaves the switch as the person set it, on or off; "Nur ansehen" takes it along.
        Assert.False(RemoteDefaults.Everything.ApplyTo(Paired()).PhoneNotices);
        Assert.True(RemoteDefaults.Everything.ApplyTo(Paired() with { PhoneNotices = true }).PhoneNotices);
        Assert.False(RemoteDefaults.Conservative.ApplyTo(Paired() with { PhoneNotices = true }).PhoneNotices);
    }
}

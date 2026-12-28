using EmberDeck.Services.Remote;
using Grant = EmberDeck.Services.Remote.RemoteCommandTable.Grant;

namespace EmberDeck.Tests;

/// <summary>The device allowlist and the field policy are split into a core and three parts (RemoteCommands.PcControl.cs,
/// .Launch.cs, .Data.cs and the same for RemoteFieldPolicy), so the lanes that bring PC control, every shortcut and the
/// new data areas to the phone never change the same file. The core calls each part's registration; no part can change
/// an entry of the core or of another part. Commands of the new rights ("PC-Steuerung", "Discord bedienen",
/// "KI-Freigaben") need the device's own right besides the tier.</summary>
public sealed class RemoteCommandPartsTests
{
    private sealed class Caller(RemoteTier tier, bool pcControl = false, bool discordControl = false, bool agentApprovals = false, RemoteScopes scopes = RemoteScopes.All, bool files = false) : IRemoteCaller
    {
        public string SessionId => "s1";
        public RemoteDevice Device { get; } = new("d1", "Demo-Pixel", "phone", tier, scopes, false, null, null, new byte[32], DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch)
        { PcControl = pcControl, DiscordControl = discordControl, AgentApprovals = agentApprovals, Files = files };
        public RemoteTier Tier => tier;
        public RemoteScopes Scopes => scopes;
        public RemoteHandles Handles { get; } = new();
        public bool Secure => false;
    }

    [Fact]
    public void The_allowlist_is_the_core_and_its_three_parts()
    {
        var parts = new[] { RemoteCommandTable.CoreNames, RemoteCommandTable.PcControlNames, RemoteCommandTable.LaunchNames, RemoteCommandTable.DataNames };
        Assert.Equal(RemoteCommandTable.Names.Order(StringComparer.Ordinal), parts.SelectMany(p => p).Order(StringComparer.Ordinal));
        // No name in two places (the table is built with Add, so a second entry would fail at start).
        Assert.Equal(parts.Sum(p => p.Count), parts.SelectMany(p => p).Distinct(StringComparer.Ordinal).Count());
        Assert.Contains("media.control", (IReadOnlySet<string>)RemoteCommandTable.CoreNames);
        // The core's entries need no right of their own: "PC-Aktionen" is checked in its handler (R42).
        Assert.All(RemoteCommandTable.CoreNames, name => Assert.Equal(Grant.None, RemoteCommandTable.GrantOf(name)));
    }

    [Theory]
    [InlineData("RemoteCommands", "RemoteCommandTable")]
    [InlineData("RemoteFieldPolicy", "RemoteFieldPolicy")]
    public void The_core_calls_every_part(string file, string type)
    {
        var dir = Path.Combine("src", "EmberDeck", "Services", "Remote");
        var core = Repository.Read(Path.Combine(dir, file + ".cs"));
        foreach (var part in new[] { "PcControl", "Launch", "Data" })
        {
            // Declared once in the core, called there, implemented in the part's own file.
            Assert.Matches($@"static partial void Register{part}\([^)]+\);", core);
            Assert.Matches($@"\bRegister{part}\(\w+\);", core);
            var own = Repository.Read(Path.Combine(dir, $"{file}.{part}.cs"));
            Assert.Contains($"partial class {type}", own);
            Assert.Matches($@"static partial void Register{part}\([^)]+\)\s*\{{", own);
        }
    }

    [Theory]
    [InlineData("PcControl")]
    [InlineData("DiscordControl")]
    [InlineData("AgentApprovals")]
    [InlineData("Files")]
    public void A_new_right_is_needed_besides_the_tier(string name)
    {
        var grant = Enum.Parse<Grant>(name);
        Caller With(RemoteTier tier, bool granted) => new(tier, grant == Grant.PcControl && granted, grant == Grant.DiscordControl && granted, grant == Grant.AgentApprovals && granted, files: grant == Grant.Files && granted);
        // Without the right, whatever the tier: refused.
        Assert.False(RemoteCommandTable.Permits(With(RemoteTier.Control, false), RemoteTier.Control, RemoteScopes.None, grant));
        Assert.False(RemoteCommandTable.Permits(With(RemoteTier.Launch, false), RemoteTier.Control, RemoteScopes.None, grant));
        // With it and "Bedienen": allowed; "Nur ansehen" with the right (a stored device that kept it) is still refused.
        Assert.True(RemoteCommandTable.Permits(With(RemoteTier.Control, true), RemoteTier.Control, RemoteScopes.None, grant));
        Assert.False(RemoteCommandTable.Permits(With(RemoteTier.View, true), RemoteTier.Control, RemoteScopes.None, grant));
        // Another right does not stand in for it.
        Assert.False(RemoteCommandTable.Permits(new Caller(RemoteTier.Launch, grant != Grant.PcControl, grant != Grant.DiscordControl, grant != Grant.AgentApprovals, files: grant != Grant.Files),
            RemoteTier.Control, RemoteScopes.None, grant));
        // The data area still counts.
        Assert.False(RemoteCommandTable.Permits(new Caller(RemoteTier.Control, true, true, true, RemoteScopes.Default, true), RemoteTier.Control, RemoteScopes.Windows, grant));
    }

    [Fact]
    public void Tier_and_data_area_decide_as_before_for_entries_without_a_right()
    {
        Assert.True(RemoteCommandTable.Permits(new Caller(RemoteTier.View), RemoteTier.View, RemoteScopes.Media, Grant.None));
        Assert.False(RemoteCommandTable.Permits(new Caller(RemoteTier.View), RemoteTier.Control, RemoteScopes.Media, Grant.None));
        Assert.False(RemoteCommandTable.Permits(new Caller(RemoteTier.Launch, scopes: RemoteScopes.System), RemoteTier.View, RemoteScopes.Media, Grant.None));
        Assert.False(RemoteCommandTable.Permits(new Caller((RemoteTier)9), RemoteTier.View, RemoteScopes.None, Grant.None));
    }

    [Fact]
    public void The_field_policy_parts_add_nothing_yet_and_keep_the_never_lists_apart()
    {
        // Until the lanes fill their parts the merged tables are the core's; a key a part sends is never on a never-list.
        Assert.DoesNotContain(RemoteFieldPolicy.NeverSnapshotKeys, RemoteFieldPolicy.SnapshotKeys.ContainsKey);
        Assert.DoesNotContain(RemoteFieldPolicy.NeverWidgetConfigKeys, RemoteFieldPolicy.WidgetConfigKeys.ContainsKey);
        Assert.Equal(RemoteScopes.Media, RemoteFieldPolicy.SnapshotKeys["media"]);
        Assert.Equal(RemoteScopes.HomeAssistant, RemoteFieldPolicy.WidgetConfigKeys["haEntities"]);
        // Lane L8c sends "friendFavorites" with the data area "Steam-Freunde" (RemoteProjectionDataTests); agent sessions
        // by id stay on the PC.
        Assert.Contains("pinnedSession", (IReadOnlySet<string>)RemoteFieldPolicy.NeverWidgetConfigKeys);
    }

    [Theory]
    // Each part's own right on what changes something; reads need none.
    [InlineData("RegisterPcControl", RemoteTier.Control, "PcControl", true)]
    [InlineData("RegisterPcControl", RemoteTier.Launch, "PcControl", true)]
    [InlineData("RegisterPcControl", RemoteTier.View, "None", true)]
    [InlineData("RegisterPcControl", RemoteTier.Control, "None", false)]
    [InlineData("RegisterPcControl", RemoteTier.Launch, "None", false)]
    [InlineData("RegisterPcControl", RemoteTier.Control, "DiscordControl", false)]
    [InlineData("RegisterPcControl", RemoteTier.View, "PcControl", false)]
    // Starts need the tier "Programme starten"; the Discord buttons ("Bedienen") need "Discord bedienen".
    [InlineData("RegisterLaunch", RemoteTier.Launch, "None", true)]
    [InlineData("RegisterLaunch", RemoteTier.Control, "DiscordControl", true)]
    [InlineData("RegisterLaunch", RemoteTier.Control, "None", false)]
    [InlineData("RegisterLaunch", RemoteTier.Control, "PcControl", false)]
    [InlineData("RegisterLaunch", RemoteTier.View, "None", true)]
    [InlineData("RegisterData", RemoteTier.View, "None", true)]
    [InlineData("RegisterData", RemoteTier.Control, "AgentApprovals", true)]
    [InlineData("RegisterData", RemoteTier.Control, "None", false)]
    [InlineData("RegisterData", RemoteTier.Launch, "None", false)]
    [InlineData("RegisterData", RemoteTier.Control, "PcControl", false)]
    // No part carries "Dateien an den PC senden": the server answers files.* itself.
    [InlineData("RegisterPcControl", RemoteTier.Control, "Files", false)]
    [InlineData("RegisterLaunch", RemoteTier.Control, "Files", false)]
    [InlineData("RegisterData", RemoteTier.Control, "Files", false)]
    [InlineData("RegisterSomething", RemoteTier.View, "None", false)]
    public void Every_part_entry_that_changes_something_needs_the_parts_right(string part, RemoteTier tier, string grant, bool allowed) =>
        Assert.Equal(allowed, RemoteCommandTable.PartProblem(part, tier, Enum.Parse<Grant>(grant)) is null);

    private static RemoteFieldPolicy.PolicyPart Part(Action<RemoteFieldPolicy.PolicyPart> fill)
    {
        var part = new RemoteFieldPolicy.PolicyPart();
        fill(part);
        return part;
    }

    [Fact]
    public void A_part_takes_a_key_off_a_never_list_only_by_name_and_only_off_its_own_table()
    {
        // Review T0: a part that sends a key of a core never-list must say so in NowSent; the key leaves only the
        // never-list of the table the part adds it to.
        Assert.Throws<InvalidOperationException>(() => RemoteFieldPolicy.Merge(Part(p => p.WidgetConfigKeys["friendFavorites"] = RemoteScopes.Friends)));
        var merged = RemoteFieldPolicy.Merge(Part(p => { p.WidgetConfigKeys["friendFavorites"] = RemoteScopes.Friends; p.NowSent.Add("friendFavorites"); }));
        Assert.Equal(RemoteScopes.Friends, merged.WidgetConfigKeys["friendFavorites"]);
        Assert.DoesNotContain("friendFavorites", (IReadOnlySet<string>)merged.NeverWidgetConfigKeys);
        Assert.Equal(RemoteFieldPolicy.NeverSnapshotKeys.Order(StringComparer.Ordinal), merged.NeverSnapshotKeys.Order(StringComparer.Ordinal));
        // On the other table's never-list ("monitors" is a state key, not a widget field): refused.
        Assert.Throws<InvalidOperationException>(() => RemoteFieldPolicy.Merge(Part(p => { p.WidgetConfigKeys["monitors"] = RemoteScopes.System; p.NowSent.Add("monitors"); })));
        // NowSent for a key the part does not send, or for a key on no never-list: refused.
        Assert.Throws<InvalidOperationException>(() => RemoteFieldPolicy.Merge(Part(p => p.NowSent.Add("monitorId"))));
        Assert.Throws<InvalidOperationException>(() => RemoteFieldPolicy.Merge(Part(p => { p.SnapshotKeys["kitchenTimer"] = RemoteScopes.None; p.NowSent.Add("kitchenTimer"); })));
        // A new key needs no NowSent; a key the core or another part already sends fails.
        Assert.Equal(RemoteScopes.None, RemoteFieldPolicy.Merge(Part(p => p.SnapshotKeys["kitchenTimer"] = RemoteScopes.None)).SnapshotKeys["kitchenTimer"]);
        Assert.Throws<ArgumentException>(() => RemoteFieldPolicy.Merge(Part(p => p.SnapshotKeys["media"] = RemoteScopes.None)));
        Assert.Throws<ArgumentException>(() => RemoteFieldPolicy.Merge(Part(p => p.SnapshotKeys["kitchenTimer"] = RemoteScopes.None), Part(p => p.SnapshotKeys["kitchenTimer"] = RemoteScopes.Media)));
    }
}

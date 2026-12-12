using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>"Local" means the same in the host and in the interface: the host picks its home network client by
/// SafeHttp.LooksLocal, the interface marks imported feeds for confirmation by looksLocalFeed (featureConfig.ts). Both
/// are checked against one table (local-addresses.json, also read by localAddresses.test.ts), and the suffix lists
/// must be identical.</summary>
public sealed class LocalAddressTests
{
    private static readonly JsonNode Table = JsonNode.Parse(Repository.Read(Path.Combine("tests", "EmberDeck.Tests", "local-addresses.json")))!;

    public static TheoryData<string, bool> Cases()
    {
        var data = new TheoryData<string, bool>();
        foreach (var url in Table["local"]!.AsArray()) data.Add(url!.GetValue<string>(), true);
        foreach (var url in Table["public"]!.AsArray()) data.Add(url!.GetValue<string>(), false);
        return data;
    }

    [Theory]
    [MemberData(nameof(Cases))]
    public void TheHostJudgesTheSharedTable(string url, bool local) => Assert.Equal(local, SafeHttp.LooksLocal(new Uri(url)));

    [Fact]
    public void TheInterfaceKnowsTheSameHomeNetworkSuffixes()
    {
        var source = Repository.Read(Path.Combine("src", "ui", "src", "featureConfig.ts"));
        var list = Regex.Match(source, @"export const localSuffixes = \[(?<items>[^\]]*)\]");
        Assert.True(list.Success, "featureConfig.ts no longer exports localSuffixes");
        var ui = Regex.Matches(list.Groups["items"].Value, "\"([^\"]+)\"").Select(m => m.Groups[1].Value).ToArray();
        Assert.Equal(SafeHttp.LocalSuffixes, ui);
    }
}

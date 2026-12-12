using System.Text.Json.Nodes;
using System.Xml.Linq;
namespace EmberDeck.Tests;

internal static class Repository
{
    /// <summary>The checkout these tests were built from (the folder with EmberDeck.slnx).</summary>
    public static string Root { get; } = Find();
    private static string Find()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
            if (File.Exists(Path.Combine(dir.FullName, "EmberDeck.slnx"))) return dir.FullName;
        throw new InvalidOperationException("Repository root not found.");
    }
    public static string Read(string path) => File.ReadAllText(Path.Combine(Root, path));
    /// <summary>The host window's code as one text: MainWindow is a partial class over MainWindow.xaml.cs and
    /// MainWindow.*.cs (bridge, poll, window behaviour …).</summary>
    public static string ReadMainWindow() => string.Join("\n",
        Directory.GetFiles(Path.Combine(Root, "src", "EmberDeck"), "MainWindow.*.cs").Order(StringComparer.Ordinal).Select(File.ReadAllText));
}

/// <summary>Build settings, CI and the release build script: warnings stay errors, coverage can be measured,
/// licences and versions follow the project files, CI builds every shipped project.</summary>
public sealed class BuildPolicyTests
{
    [Fact]
    public void Release_and_CI_builds_treat_warnings_as_errors()
    {
        var group = XDocument.Parse(Repository.Read("Directory.Build.props")).Root!.Elements("PropertyGroup").Single(g => g.Element("TreatWarningsAsErrors") != null);
        Assert.Equal("true", group.Element("TreatWarningsAsErrors")!.Value);
        var condition = (string?)group.Attribute("Condition") ?? "";
        Assert.Contains("'$(Configuration)' == 'Release'", condition);
        Assert.Contains("'$(CI)' == 'true'", condition);
    }

    [Fact]
    public void Coverage_runs_keep_the_source_paths_and_every_other_build_maps_them()
    {
        // With PathMap the collector finds no sources behind the PDBs and reports 0 lines.
        var pathMap = XDocument.Parse(Repository.Read("Directory.Build.props")).Descendants("PathMap").Single();
        Assert.Equal("'$(EmberDeckCoverage)' != 'true'", (string?)pathMap.Attribute("Condition"));
        Assert.Contains("-p:EmberDeckCoverage=true", Repository.Read(".github/workflows/build.yml"));
    }

    [Fact]
    public void Build_script_takes_licences_and_versions_from_the_project_files()
    {
        var build = Repository.Read("scripts/Build.ps1");
        Assert.DoesNotMatch(@"microsoft\.web\.webview2/\d", build);
        Assert.DoesNotContain("@('react','react-dom'", build);
        Assert.Contains("src/EmberDeck/packages.lock.json", build);
        Assert.Contains(".dependencies.PSObject.Properties.Name", build);
        // The lock file pins exactly the WebView2 version the project asks for (the version the script copies from).
        var wanted = XDocument.Parse(Repository.Read("src/EmberDeck/EmberDeck.csproj")).Descendants("PackageReference")
            .Single(p => (string?)p.Attribute("Include") == "Microsoft.Web.WebView2").Attribute("Version")!.Value;
        var locked = JsonNode.Parse(Repository.Read("src/EmberDeck/packages.lock.json"))!["dependencies"]!.AsObject()
            .Select(target => target.Value?["Microsoft.Web.WebView2"]?["resolved"]?.GetValue<string>()).OfType<string>().Distinct().ToArray();
        Assert.Equal([wanted], locked);
    }

    [Fact]
    public void CI_tests_every_shipped_project_with_a_timeout_reports_and_a_pinned_installer_compiler()
    {
        var workflow = Repository.Read(".github/workflows/build.yml");
        Assert.Contains("dotnet build src/EmberDeck.Setup/EmberDeck.Setup.csproj -c Release", workflow);
        Assert.Contains("dotnet build src/EmberDeck.CpuSensor/EmberDeck.CpuSensor.csproj -c Release", workflow);
        Assert.Contains("timeout-minutes: 20", workflow);
        Assert.Contains("--logger trx", workflow);
        Assert.Contains("npm run lint --prefix src/ui", workflow);
        Assert.Contains("npm run test:coverage --prefix src/ui", workflow);
        Assert.DoesNotContain("choco install innosetup", workflow);
        Assert.Matches(@"\$sha256 = '[0-9a-f]{64}'", workflow);
        // A multi-line PowerShell step fails only when its last command fails: the test steps hold one command each.
        Assert.DoesNotMatch(@"run: \|\r?\n\s+(npm|dotnet) ", workflow);
        // Every .NET restore in the test job uses the lock files.
        Assert.Contains("dotnet test tests/EmberDeck.Tests/EmberDeck.Tests.csproj -p:RestoreLockedMode=true", workflow);
        // The header describes what the workflow really does: no dependency on security.yml.
        Assert.DoesNotContain("only after the security workflow's checks pass", workflow);
    }

    [Fact]
    public void Documentation_checks_block_only_on_local_links_and_report_external_ones_weekly()
    {
        var docs = Repository.Read(".github/workflows/docs.yml");
        var steps = docs.Split("- name: lychee", StringSplitOptions.None).Skip(1).ToArray();
        Assert.Equal(2, steps.Length);
        Assert.Contains("--offline", steps[0]); Assert.Contains("github.event_name == 'push'", steps[0]); Assert.Contains("fail: true", steps[0]);
        Assert.DoesNotContain("--offline", steps[1]); Assert.Contains("github.event_name == 'schedule'", steps[1]); Assert.Contains("fail: false", steps[1]);
    }

    [Fact]
    public void Installer_runs_system_tools_by_full_path_and_only_on_real_x64_Windows()
    {
        var script = Repository.Read("installer/EmberDeck.iss");
        Assert.Contains("ArchitecturesAllowed=x64os", script);
        Assert.Contains("ArchitecturesInstallIn64BitMode=x64os", script);
        Assert.DoesNotContain("x64compatible", script);
        // tasklist/find/taskkill/sc/cmdkey only as {sys}\<tool>.exe, never by bare name through cmd.
        Assert.DoesNotMatch(@"(?<!\\)\b(tasklist|find|taskkill|sc|cmdkey)(\.exe)?\s+/", script);
        Assert.Contains("{sys}\\taskkill.exe", script);
        // Running copies are found through WMI by their full path (only this installation's EmberDeck.exe), not tasklist.
        Assert.Contains("WbemScripting.SWbemLocator", script);
    }
}

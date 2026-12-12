using System.Text.RegularExpressions;
using System.Xml.Linq;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>
/// EmberDeck's repository has one source, RepositoryUrl in src/EmberDeck/EmberDeck.csproj: the updater (releases only
/// from there), help links, the interface (through "init") and the signature in scripts/Build.ps1 take it from there,
/// so moving the repository cannot leave one place behind.
/// </summary>
public sealed class RepositorySourceTests
{
    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }

    private static string ProjectRepositoryUrl() =>
        XDocument.Load(Path.Combine(RepositoryRoot(), "src", "EmberDeck", "EmberDeck.csproj")).Descendants("RepositoryUrl").Single().Value;

    [Fact]
    public void The_program_reads_its_repository_from_the_project_file()
    {
        var url = ProjectRepositoryUrl();
        Assert.Matches("^https://github\\.com/[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", url);
        Assert.Equal(url, "https://github.com/" + AppInfo.Repository);
        Assert.Equal(AppInfo.Repository, UpdateService.Repository);
        // The interface gets it with "init" (app.repository).
        var app = AppInfo.Describe(false);
        Assert.Equal(AppInfo.Repository, app.GetType().GetProperty("repository")!.GetValue(app));
    }

    [Theory]
    [InlineData("https://github.com/octo/demo", "octo/demo")]
    [InlineData("https://github.com/octo-org/demo.app_2", "octo-org/demo.app_2")]
    [InlineData("https://github.com/octo/demo/", "")]
    [InlineData("https://github.com/octo/demo.git", "")]
    [InlineData("http://github.com/octo/demo", "")]
    [InlineData("https://github.com.example.com/octo/demo", "")]
    [InlineData("https://example.com/octo/demo", "")]
    [InlineData("https://github.com/-octo/demo", "")]
    [InlineData("", "")]
    [InlineData(null, "")]
    public void Only_a_plain_GitHub_address_counts(string? url, string repository) => Assert.Equal(repository, AppInfo.RepositoryFrom(url));

    [Fact]
    public void The_repository_name_is_written_nowhere_else_in_the_code()
    {
        var root = RepositoryRoot();
        var name = AppInfo.Repository;
        var skip = new Regex(@"[\\/](node_modules|dist|bin|obj|TestResults)[\\/]|\.test\.tsx?$", RegexOptions.IgnoreCase);
        var files = Directory.EnumerateFiles(Path.Combine(root, "src"), "*.*", SearchOption.AllDirectories)
            .Where(f => f.EndsWith(".cs") || f.EndsWith(".ts") || f.EndsWith(".tsx") || f.EndsWith(".iss") || f.EndsWith(".ps1"))
            .Concat(Directory.EnumerateFiles(Path.Combine(root, "installer"), "*.iss"))
            .Concat(Directory.EnumerateFiles(Path.Combine(root, "scripts"), "*.ps1", SearchOption.AllDirectories))
            .Where(f => !skip.IsMatch(f));
        var found = files.Where(f => File.ReadAllText(f).Contains(name, StringComparison.OrdinalIgnoreCase)).Select(f => Path.GetRelativePath(root, f)).ToArray();
        Assert.Empty(found);
        var build = File.ReadAllText(Path.Combine(root, "scripts", "Build.ps1"));
        Assert.Contains(".Project.PropertyGroup.RepositoryUrl", build);
        Assert.Contains("/du $repositoryUrl", build);
    }
}

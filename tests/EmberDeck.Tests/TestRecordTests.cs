using System.Diagnostics;
using System.Text;
using EmberDeck.Services;
namespace EmberDeck.Tests;

/// <summary>scripts/release/TestRecord.ps1: Publish-Release.ps1 accepts a host or installer test run only for the code
/// it tested; changelog, docs, "what's new" and version numbers may change afterwards.</summary>
public sealed class TestRecordTests : IDisposable
{
    private readonly string _repo = Path.Combine(Path.GetTempPath(), "emberdeck-record-" + Guid.NewGuid().ToString("N"));
    private readonly string _gitConfig;

    public TestRecordTests()
    {
        Directory.CreateDirectory(_repo);
        // A scratch repository with its own empty git configuration (no global hooks, signing or line ending rules).
        _gitConfig = Path.Combine(_repo + "-gitconfig");
        File.WriteAllText(_gitConfig, "");
        Git("init", "-q");
        Write(".gitignore", "artifacts/\n");
        Write("src/App.cs", "class App { }\n");
        Write("src/EmberDeck/EmberDeck.csproj", "<Project><PropertyGroup><OutputType>WinExe</OutputType><Version>1.0.0</Version></PropertyGroup></Project>\n");
        Write("src/ui/package-lock.json", "{\n  \"name\": \"emberdeck-ui\",\n  \"version\": \"1.0.0\",\n  \"lockfileVersion\": 3\n}\n");
        Write("CHANGELOG.md", "# Changelog\n");
        Commit("start");
    }

    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_repo, "*", SearchOption.AllDirectories)) File.SetAttributes(file, FileAttributes.Normal);
        Directory.Delete(_repo, true);
        File.Delete(_gitConfig);
    }

    [Fact]
    public void Without_a_successful_run_publishing_is_refused()
    {
        var (code, output) = Record("-Check");
        Assert.Equal(1, code);
        Assert.Contains("no successful run of scripts/Test-UI.ps1", output);
    }

    [Fact]
    public void A_run_counts_for_the_tested_content_including_uncommitted_changes_committed_afterwards()
    {
        Write("src/App.cs", "class App { int tested; }\n");
        Write("src/New.cs", "class New { }\n");
        Assert.Equal(0, Record("-Write").Code);
        Assert.True(File.Exists(Path.Combine(_repo, "artifacts", "test-records", "ui.json")));
        Commit("tested change");
        var (code, output) = Record("-Check");
        Assert.True(code == 0, output);
        Assert.Contains("exactly this content", output);
    }

    [Fact]
    public void Release_bookkeeping_after_the_run_is_accepted()
    {
        Assert.Equal(0, Record("-Write").Code);
        Write("CHANGELOG.md", "# Changelog\n\n## [1.1.0]\n\n- Fixed something.\n");
        Write("docs/guide.md", "Guide\n");
        Write("src/ui/src/onboarding/whatsNew.ts", "export const whatsNew = [];\n");
        Write("src/EmberDeck/EmberDeck.csproj", "<Project><PropertyGroup><OutputType>WinExe</OutputType><Version>1.1.0</Version></PropertyGroup></Project>\n");
        Write("src/ui/package-lock.json", "{\n  \"name\": \"emberdeck-ui\",\n  \"version\": \"1.1.0\",\n  \"lockfileVersion\": 3\n}\n");
        Commit("Release 1.1.0");
        var (code, output) = Record("-Check");
        Assert.True(code == 0, output);
        Assert.Contains("only release bookkeeping changed", output);
    }

    [Fact]
    public void Code_changed_after_the_run_needs_a_new_run()
    {
        Assert.Equal(0, Record("-Write").Code);
        Write("src/App.cs", "class App { int untested; }\n");
        Commit("untested change");
        var (code, output) = Record("-Check");
        Assert.Equal(1, code);
        Assert.Contains("src/App.cs", output);
    }

    [Fact]
    public void A_project_file_change_beside_the_version_number_needs_a_new_run()
    {
        Assert.Equal(0, Record("-Write", "installer").Code);
        Write("src/EmberDeck/EmberDeck.csproj", "<Project><PropertyGroup><OutputType>Exe</OutputType><Version>1.1.0</Version></PropertyGroup></Project>\n");
        Commit("version and output type");
        var (code, output) = Record("-Check", "installer");
        Assert.Equal(1, code);
        Assert.Contains("scripts/Test-Installer.ps1", output);
        Assert.Contains("src/EmberDeck/EmberDeck.csproj", output);
        Assert.Equal(1, Record("-Check", "ui").Code);
    }

    [Fact]
    public void The_host_UI_run_still_counts_after_changes_it_does_not_test()
    {
        Assert.Equal(0, Record("-Write").Code);
        Write("tests/EmberDeck.Tests/NewTests.cs", "class NewTests { }\n");
        Write("installer/EmberDeck.iss", "[Setup]\n");
        Write("src/ui/src/logic.test.ts", "// unit test\n");
        Commit("tests and installer");
        var (code, output) = Record("-Check");
        Assert.True(code == 0, output);
        Assert.Contains("files it does not test", output);
        // The e2e specs and the test script itself do count.
        Write("src/ui/e2e/dashboard.spec.ts", "// changed spec\n");
        Commit("spec");
        Assert.Equal(1, Record("-Check").Code);
    }

    [Fact]
    public void The_secret_scanners_list_counts_only_for_the_installer_whose_build_is_scanned_with_it()
    {
        string[] desktop = ["ui", "fit", "iphone"];
        foreach (var kind in desktop.Append("installer")) Assert.Equal(0, Record("-Write", kind).Code);
        Write(".gitleaks.toml", "title = \"other\"\n");
        Commit("scanner list");
        foreach (var kind in desktop) Assert.Equal(0, Record("-Check", kind).Code);
        var (code, output) = Record("-Check", "installer");
        Assert.Equal(1, code);
        Assert.Contains(".gitleaks.toml", output);
        // Only the list at the top level.
        Write("src/ui/.gitleaks.toml", "title = \"elsewhere\"\n");
        Commit("another file of that name");
        foreach (var kind in desktop) Assert.Equal(1, Record("-Check", kind).Code);
    }

    [Fact]
    public void The_start_of_the_virtual_iphone_counts_only_for_the_iphone_run()
    {
        string[] others = ["ui", "fit", "installer"];
        foreach (var kind in others.Append("iphone")) Assert.Equal(0, Record("-Write", kind).Code);
        Write("scripts/iphone/Test-IPhone.ps1", "# other start\n");
        Commit("iPhone start");
        foreach (var kind in others) Assert.Equal(0, Record("-Check", kind).Code);
        var (code, output) = Record("-Check", "iphone");
        Assert.Equal(1, code);
        Assert.Contains("scripts/iphone/Test-IPhone.ps1", output);
        // Only that folder: the memory check both phones share still counts for all of them.
        Write("scripts/TestRoom.ps1", "# other room\n");
        Commit("test room");
        foreach (var kind in others) Assert.Equal(1, Record("-Check", kind).Code);
    }

    [Fact]
    public void The_installer_run_ignores_interface_changes_but_not_host_changes()
    {
        Assert.Equal(0, Record("-Write", "installer").Code);
        Write("src/ui/src/App.tsx", "export const App = () => null;\n");
        Commit("interface");
        Assert.Equal(0, Record("-Check", "installer").Code);
        Assert.Equal(1, Record("-Check", "ui").Code);
        Write("src/App.cs", "class App { int host; }\n");
        Commit("host");
        var (code, output) = Record("-Check", "installer");
        Assert.Equal(1, code);
        Assert.Contains("src/App.cs", output);
    }

    [Fact]
    public void The_screen_fit_run_counts_until_the_interface_or_host_changes()
    {
        Assert.Equal(0, Record("-Write", "fit").Code);
        Write("src/ui/e2e/onboarding.spec.ts", "// spec\n");
        Write("tests/EmberDeck.Tests/More.cs", "class More { }\n");
        Write("src/ui/src/onboarding/whatsNew.ts", "export const whatsNew = [1];\n");
        Commit("not layout");
        Assert.Equal(0, Record("-Check", "fit").Code);
        Write("src/ui/src/styles.css", ".card { width: 1px }\n");
        Commit("layout");
        var (code, output) = Record("-Check", "fit");
        Assert.Equal(1, code);
        Assert.Contains("scripts/showcase/Test-Fit.ps1", output);
        Assert.Contains("src/ui/src/styles.css", output);
    }

    private void Write(string path, string content)
    {
        var full = Path.Combine(_repo, path);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        File.WriteAllText(full, content);
    }

    private void Commit(string message)
    {
        Git("add", "-A");
        var tree = Git("write-tree").Trim();
        var parent = Run("git", ["-C", _repo, "rev-parse", "-q", "--verify", "HEAD"]);
        var commit = Git(parent.Code == 0 ? ["commit-tree", tree, "-p", parent.Output.Trim(), "-m", message] : ["commit-tree", tree, "-m", message]).Trim();
        Git("update-ref", "HEAD", commit);
    }

    private string Git(params string[] args)
    {
        var (code, output) = Run("git", ["-C", _repo, .. args]);
        Assert.True(code == 0, $"git {string.Join(' ', args)}: {output}");
        return output;
    }

    private (int Code, string Output) Record(string action, string kind = "ui") => Run(AppPaths.PowerShell,
        ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", Path.Combine(Repository.Root, "scripts", "release", "TestRecord.ps1"), "-Kind", kind, action, "-Root", _repo]);

    private (int Code, string Output) Run(string program, string[] args)
    {
        var start = new ProcessStartInfo(program) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        start.Environment["GIT_CONFIG_GLOBAL"] = _gitConfig;
        start.Environment["GIT_CONFIG_NOSYSTEM"] = "1";
        start.Environment["GIT_AUTHOR_NAME"] = start.Environment["GIT_COMMITTER_NAME"] = "Test";
        start.Environment["GIT_AUTHOR_EMAIL"] = start.Environment["GIT_COMMITTER_EMAIL"] = "test@example.com";
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync();
        var errors = process.StandardError.ReadToEndAsync();
        Assert.True(process.WaitForExit(60_000), $"{program} did not finish");
        return (process.ExitCode, output.Result + errors.Result);
    }
}

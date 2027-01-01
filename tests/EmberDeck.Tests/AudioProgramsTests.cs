using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Which program an audio session belongs to and what it is called (AudioPrograms), from invented processes and
/// files.</summary>
public sealed class AudioProgramsTests
{
    private readonly FakeProcesses _processes = new();
    private AudioProgram? Of(int pid) => _processes.Programs().Of(pid);

    [Theory]
    [InlineData("rim", "Contoso Rim", "Contoso Corporation", "Rim")]
    [InlineData("con-calls", "Contoso® Calls", "Contoso, Inc.", "Calls")]
    // The process begins with the maker's word: it belongs to the name.
    [InlineData("fab64", "FAB Studio", "FAB", "FAB Studio")]
    [InlineData("Fabrikam Cut", "Fabrikam Cut", "Fabrikam", "Fabrikam Cut")]
    // The maker's word alone is the name.
    [InlineData("tune", "Harvest", "Harvest Ltd", "Harvest")]
    // No maker, no name in the file, a name that is no name.
    [InlineData("player", "Quiet Player", null, "Quiet Player")]
    [InlineData("player", null, "Somebody", "player")]
    [InlineData("game", "Unity Player", "Unity Technologies", "game")]
    public void A_program_is_called_by_its_own_name(string process, string? product, string? company, string expected)
    {
        _processes.Add(10, process, product: product, company: company);
        var program = Of(10)!;
        Assert.Equal(expected, program.Title);
        Assert.Equal(process, program.Name);
        Assert.Null(program.Owner);
    }

    [Fact]
    public void A_part_of_windows_is_called_by_its_description_and_is_marked()
    {
        // Every part of Windows has the same product name, in the language of Windows.
        _processes.Add(10, "explorer", @"C:\Windows\explorer.exe", "Microsoft® Windows® Operating System", "Microsoft Corporation", description: "Windows Explorer");
        _processes.Add(11, "tool", @"C:\Windows Tools\tool.exe", "Tool");
        Assert.Equal("Windows Explorer", Of(10)!.Title);
        Assert.True(Of(10)!.Windows);
        Assert.False(Of(11)!.Windows);
    }

    [Fact]
    public void The_web_view_belongs_to_the_program_that_opened_it()
    {
        _processes.Add(1, "explorer", @"C:\Windows\explorer.exe");
        _processes.Add(20, "messenger", product: "Blue Messenger", parent: 1);
        _processes.Add(21, "msedgewebview2", @"C:\Windows\System32\WebView\msedgewebview2.exe", "Some Web View", "Contoso", parent: 20);
        _processes.Add(22, "msedgewebview2", @"C:\Windows\System32\WebView\msedgewebview2.exe", "Some Web View", "Contoso", parent: 21);
        var part = Of(22)!;
        Assert.Equal("msedgewebview2", part.Name);
        Assert.Equal("messenger", part.Owner!.Name);
        Assert.Equal("Blue Messenger", part.Owner.Title);
        Assert.Equal(@"C:\Apps\messenger.exe", part.Owner.Path);
        Assert.False(part.Owner.Windows);
    }

    [Fact]
    public void A_web_view_without_an_owner_never_has_its_own_name()
    {
        _processes.Add(22, "msedgewebview2", product: "Some Web View", company: "Contoso", parent: 99);
        var part = Of(22)!;
        Assert.Null(part.Owner);
        Assert.Equal("Web-App", part.Title);
        Assert.Null(part.Path); // no icon either
        Assert.False(part.Windows);
    }

    [Fact]
    public void A_part_with_the_programs_name_in_front_belongs_to_it()
    {
        _processes.Add(30, "launch", product: "Harbor");
        _processes.Add(31, "launchweb", product: "Harbor Client WebHelper", parent: 30);
        _processes.Add(32, "launchweb", product: "Harbor Client WebHelper", parent: 31);
        Assert.Equal("launch", Of(32)!.Owner!.Name);
        Assert.Equal("Harbor", Of(32)!.Owner!.Title);
    }

    [Fact]
    public void A_program_started_by_another_one_is_not_a_part_of_it()
    {
        _processes.Add(30, "launch", product: "Harbor");
        _processes.Add(31, "game", product: "Harborside Story", parent: 30); // the beginning, but no whole word
        _processes.Add(32, "music", product: "Loud Music", parent: 30);
        _processes.Add(1, "explorer", @"C:\Windows\explorer.exe", "Windows");
        _processes.Add(33, "media", product: "Windows Extra Player", parent: 1); // started from Windows itself
        Assert.Null(Of(31)!.Owner);
        Assert.Null(Of(32)!.Owner);
        Assert.Null(Of(33)!.Owner);
    }

    [Fact]
    public void A_parent_that_started_after_its_child_is_a_reused_number()
    {
        _processes.Add(20, "messenger", product: "Blue Messenger", started: 500);
        _processes.Add(22, "msedgewebview2", parent: 20, started: 400);
        Assert.Null(Of(22)!.Owner);
        // A parent nobody can ask for its start is not trusted either.
        _processes.Add(40, "other", started: 0);
        _processes.Add(41, "msedgewebview2", parent: 40);
        Assert.Null(Of(41)!.Owner);
    }

    [Fact]
    public void Parents_in_a_circle_end()
    {
        _processes.Add(50, "msedgewebview2", parent: 51, started: 100);
        _processes.Add(51, "msedgewebview2", parent: 50, started: 100);
        Assert.Null(Of(50)!.Owner);
    }

    [Fact]
    public void An_owner_whose_file_cannot_be_read_is_called_by_its_process()
    {
        _processes.Add(20, "guarded", path: "");
        _processes.Add(22, "msedgewebview2", parent: 20);
        Assert.Equal("guarded", Of(22)!.Owner!.Title);
        Assert.Null(Of(22)!.Owner!.Path);
    }

    [Fact]
    public void Files_are_read_once_and_a_reused_process_number_is_a_new_program()
    {
        var programs = _processes.Programs();
        _processes.Add(10, "music", product: "Loud Music", started: 100);
        for (var i = 0; i < 5; i++) Assert.Equal("Loud Music", programs.Of(10)!.Title);
        Assert.Equal(1, _processes.FileReads);
        Assert.Equal(1, _processes.Reads);
        _processes.Add(10, "video", product: "Long Video", started: 200);
        Assert.Equal("Long Video", programs.Of(10)!.Title);
        _processes.Remove(10);
        Assert.Null(programs.Of(10));
    }

    [Fact]
    public void Nothing_is_read_from_a_network_folder()
    {
        _processes.Add(10, "tool", @"\\server\share\tool.exe", "Shared Tool");
        Assert.Equal("tool", Of(10)!.Title);
        Assert.Null(Of(10)!.Path);
        Assert.Equal(0, _processes.FileReads);
    }

    [Theory]
    [InlineData("harborwebhelper", false)]
    [InlineData("Aurally", false)]
    [InlineData("Dialogic", false)]
    [InlineData("Sonarray", false)]
    [InlineData("Sonar", true)]
    [InlineData("LogiOverlay", true)]
    [InlineData("AuraWallpaperService", true)]
    [InlineData("SignalRgb", true)]
    [InlineData("wallpaper64", true)]
    public void Background_tools_are_known_by_name(string name, bool tool) => Assert.Equal(tool, AudioPrograms.BackgroundTool(name));

    [Fact]
    public void The_real_reader_knows_this_very_process()
    {
        // Read only: the test's own process and its parent, no names of anything else.
        var own = System.Diagnostics.Process.GetCurrentProcess();
        var facts = new WindowsProcesses().Read(own.Id)!;
        Assert.Equal(own.ProcessName, facts.Name);
        Assert.Equal(Environment.ProcessPath, facts.Path, StringComparer.OrdinalIgnoreCase);
        Assert.Equal(own.StartTime.ToFileTimeUtc(), facts.Started);
        Assert.Null(facts.AppId); // no Store app
        Assert.True(facts.Parent > 4);
        Assert.Equal(facts.Started, new WindowsProcesses().Started(own.Id));
        Assert.Null(new WindowsProcesses().Read(int.MaxValue - 3));
        Assert.Equal(0, new WindowsProcesses().Started(int.MaxValue - 3));
    }
}

/// <summary>Invented processes with the names in their files.</summary>
internal sealed class FakeProcesses : IProcessFacts
{
    private readonly Dictionary<int, ProcessFacts> _all = [];
    private readonly Dictionary<string, FileFacts> _files = new(StringComparer.OrdinalIgnoreCase);
    public int Reads, FileReads;

    /// <param name="path">Null: a program under C:\Apps; empty: Windows does not say.</param>
    public void Add(int pid, string name, string? path = null, string? product = null, string? company = null, string? description = null, int parent = 0, long started = 100, string? app = null)
    {
        path ??= $@"C:\Apps\{name}.exe";
        _all[pid] = new ProcessFacts(pid, parent, name, path.Length == 0 ? null : path, started, app);
        _files[path] = new FileFacts(product, description, company);
    }
    public void Remove(int pid) => _all.Remove(pid);

    public ProcessFacts? Read(int pid) { Reads++; return _all.GetValueOrDefault(pid); }
    public long Started(int pid) => _all.GetValueOrDefault(pid)?.Started ?? 0;
    public AudioPrograms Programs() => new(this, path => { FileReads++; return _files.GetValueOrDefault(path); }, @"C:\Windows");
}

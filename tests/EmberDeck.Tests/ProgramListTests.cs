using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>The list of installed programs and the program in front, with invented programs: the real Start menu, packages
/// and windows of this PC are never read here.</summary>
public sealed class ProgramListTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Programs." + Guid.NewGuid().ToString("N"));
    private readonly List<string> _icons = [];
    private int _reads;
    public ProgramListTests() => Directory.CreateDirectory(_folder);
    public void Dispose() => Directory.Delete(_folder, true);

    private string Exe(string name) { var path = Path.Combine(_folder, name); File.WriteAllText(path, ""); return path; }
    private ProgramList List(IEnumerable<ProgramLink> links, IEnumerable<ProgramPackage>? packages = null, IEnumerable<OpenProgram>? open = null) => new(
        () => { _reads++; return [.. links]; }, () => Task.FromResult<IReadOnlyList<ProgramPackage>>([.. packages ?? []]), () => [.. open ?? []],
        path => { _icons.Add(path); return [1, 2, 3]; }, id => { _icons.Add(id); return Task.FromResult<byte[]?>(null); });
    private static string[] Names(JsonNode list) => [.. list["programs"]!.AsArray().Select(p => p!["name"]!.GetValue<string>())];

    [Fact]
    public async Task Open_programs_come_first_then_by_name_and_each_only_once()
    {
        string editor = Exe("editor.exe"), music = Exe("music.exe"), paint = Exe("paint.exe");
        var list = List([new("Paint", paint, "", ""), new("Editor", editor, "", _folder), new("Editor", editor.ToUpperInvariant(), "", _folder), new("Music", music, "--minimized", "")],
            [new("Notes", "Example.Notes_8wekyb3d8bbwe!App")], [new(music, null), new(null, "Example.Notes_8wekyb3d8bbwe!App")]);
        var read = JsonOptions.Node(await list.ReadAsync());
        Assert.Equal(["Music", "Notes", "Editor", "Paint"], Names(read));
        var first = read["programs"]![0]!;
        // What the editor stores as a step; "asks" tells it why this one asks once.
        Assert.Equal((true, "app", music, "--minimized", true), (first["open"]!.GetValue<bool>(), first["type"]!.GetValue<string>(), first["target"]!.GetValue<string>(), first["arguments"]!.GetValue<string>(), first["asks"]!.GetValue<bool>()));
        Assert.Equal("package", read["programs"]![1]!["type"]!.GetValue<string>());
        foreach (var program in read["programs"]!.AsArray()) Step.Parse(new JsonObject { ["type"] = program!["type"]!.DeepClone(), ["target"] = program["target"]!.DeepClone(), ["arguments"] = program["arguments"]?.DeepClone(), ["workingDirectory"] = program["workingDirectory"]?.DeepClone() });
    }

    [Fact]
    public async Task What_cannot_start_or_is_no_program_stays_out()
    {
        var exe = Exe("tool.exe");
        var list = List([new("Tool", exe, "", ""), new("Uninstall Tool", exe, "/u", ""), new("Tool deinstallieren", exe, "/x", ""), new("Handbuch", Exe("manual.pdf"), "", ""),
            new("Weg", Path.Combine(_folder, "gone.exe"), "", ""), new("Fern", @"\\emberdeck-test.invalid\share\tool.exe", "", ""), new("Leer", "", "", ""),
            new("Lang", exe, new string('x', 3000), "")], [new("Odd", "not an id")]);
        Assert.Equal(["Tool"], Names(JsonOptions.Node(await list.ReadAsync())));
    }

    [Fact]
    public async Task A_start_folder_on_the_network_is_left_out_not_kept()
    {
        var exe = Exe("tool.exe");
        var program = JsonOptions.Node(await List([new("Tool", exe, "", @"\\emberdeck-test.invalid\share")]).ReadAsync())["programs"]![0]!;
        Assert.Null(program["workingDirectory"]);
    }

    [Fact]
    public async Task An_open_program_without_a_link_is_named_by_its_file_and_no_window_title_leaves_the_host()
    {
        var portable = Exe("portable.exe");
        var read = JsonOptions.Node(await List([], open: [new(portable, null), new(portable, null)]).ReadAsync());
        Assert.Equal(["portable"], Names(read));
        Assert.Equal(["asks", "id", "name", "open", "process", "target", "type"], read["programs"]![0]!.AsObject().Where(p => p.Value != null).Select(p => p.Key).Order());
    }

    [Fact]
    public async Task Icons_are_read_only_for_listed_programs()
    {
        var exe = Exe("tool.exe");
        var list = List([new("Tool", exe, "", "")]);
        Assert.Null(await list.IconAsync("0123456789abcdef"));
        var id = JsonOptions.Node(await list.ReadAsync())["programs"]![0]!["id"]!.GetValue<string>();
        Assert.Matches("^[0-9a-f]{16}$", id);
        Assert.Equal("data:image/png;base64,AQID", await list.IconAsync(id));
        await list.IconAsync(id);
        Assert.Equal([exe], _icons);
        Assert.Null(await list.IconAsync(exe));
        Assert.Equal([exe], _icons);
    }

    [Fact]
    public async Task The_start_menu_is_read_once_and_the_open_windows_every_time()
    {
        var exe = Exe("tool.exe");
        var open = new List<OpenProgram>();
        var list = List([new("Tool", exe, "", "")], open: open);
        Assert.False(JsonOptions.Node(await list.ReadAsync())["programs"]![0]!["open"]!.GetValue<bool>());
        open.Add(new(exe, null));
        Assert.True(JsonOptions.Node(await list.ReadAsync())["programs"]![0]!["open"]!.GetValue<bool>());
        Assert.Equal(1, _reads);
        await list.ReadAsync(renew: true);
        Assert.Equal(2, _reads);
    }

    [Fact]
    public async Task Nothing_is_read_on_the_threads_of_the_window()
    {
        // Reading hundreds of links takes seconds; the panel must go on meanwhile.
        var contexts = new List<SynchronizationContext?>();
        var before = SynchronizationContext.Current;
        SynchronizationContext.SetSynchronizationContext(new SynchronizationContext());
        try
        {
            var list = new ProgramList(() => { contexts.Add(SynchronizationContext.Current); return []; }, () => { contexts.Add(SynchronizationContext.Current); return Task.FromResult<IReadOnlyList<ProgramPackage>>([]); },
                () => { contexts.Add(SynchronizationContext.Current); return []; }, _ => null, _ => Task.FromResult<byte[]?>(null));
            await list.ReadAsync();
        }
        finally { SynchronizationContext.SetSynchronizationContext(before); }
        Assert.Equal([null, null, null], contexts);
    }

    [Fact]
    public async Task One_source_that_fails_does_not_take_the_other_with_it()
    {
        var exe = Exe("tool.exe");
        var list = new ProgramList(() => [new("Tool", exe, "", "")], () => throw new UnauthorizedAccessException(), () => [], _ => null, _ => Task.FromResult<byte[]?>(null));
        Assert.Equal(["Tool"], Names(JsonOptions.Node(await list.ReadAsync())));
    }

    [Fact]
    public void A_link_is_read_without_following_it()
    {
        // A link of the test's own, with variables, arguments and a start folder; its target does not exist and is not looked for.
        var link = Path.Combine(_folder, "Tool.lnk");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")!)!;
        dynamic made = shell.CreateShortcut(link);
        made.TargetPath = @"C:\EmberDeck-Example\tool.exe"; made.Arguments = "--new"; made.WorkingDirectory = @"C:\EmberDeck-Example";
        made.Save();
        Assert.Equal(new ProgramLink("Tool", @"C:\EmberDeck-Example\tool.exe", "--new", @"C:\EmberDeck-Example"), InstalledPrograms.ReadLinks([_folder]).Single());
        // A damaged one is skipped.
        File.WriteAllText(Path.Combine(_folder, "Broken.lnk"), "x");
        Assert.Single(InstalledPrograms.ReadLinks([_folder, Path.Combine(_folder, "gone")]));
    }

    /* ---------------- the program in front ---------------- */

    private static JsonNode Profile(string config) => JsonNode.Parse("""{"layouts":{"standard":[{"widgets":[{"kind":"clock","config":{}},{"kind":"shortcuts","config":CONFIG}]}]}}""".Replace("CONFIG", config))!;
    private const string On = """{"programs":[{"exe":"editor","name":"Editor","shortcuts":["s1"]}]}""";

    [Fact]
    public void Nothing_is_told_while_no_card_has_buttons_for_a_program()
    {
        var told = new List<string>();
        var front = new ProgramInFront(window => window == 1 ? "Editor" : "Music.exe", told.Add);
        foreach (var off in new[] { "{}", """{"programs":[]}""", """{"programs":"x"}""" })
        {
            front.Show(true);
            front.Follow(Profile(off));
            front.Look(1); front.Look(2);
        }
        Assert.Empty(told);
        Assert.Null(front.Current);
    }

    [Fact]
    public void Each_change_is_told_at_once_and_only_a_change()
    {
        var told = new List<string>();
        var front = new ProgramInFront(window => window switch { 1 => "Editor", 2 => "Music.EXE", _ => null }, told.Add);
        front.Look(1);
        // Switched on while a program is in front already: told right away.
        front.Follow(Profile(On));
        // Not while the card is on another page or view.
        Assert.Empty(told);
        Assert.Null(front.Current);
        front.Show(true);
        front.Look(1); front.Look(2); front.Look(2); front.Look(3); front.Look(1);
        Assert.Equal(["editor", "music", "editor"], told);
        Assert.Equal("editor", front.Current);
        // Away from the screen: no trace; back again: what is in front now.
        front.Show(false);
        front.Look(2);
        Assert.Null(front.Current);
        Assert.Equal(3, told.Count);
        front.Show(true);
        Assert.Equal(["editor", "music", "editor", "music"], told);
        front.Look(1);
        told.RemoveRange(3, 2);
        // Off again: no trace, and nothing more.
        front.Follow(Profile("{}"));
        front.Look(2);
        Assert.Equal(3, told.Count);
        Assert.Null(front.Current);
    }
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;
using EmberDeck.Services.Remote;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>Where files from a phone may go. A device chooses the name and the content of a file, so nothing may be started
/// or read by name in that folder; the choice is the person's on the PC, in a file of the host, never in a profile.</summary>
public sealed class RemoteUploadFolderTests : IDisposable
{
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-upload-folder-").FullName;
    private List<string> _below = [], _exactly = [], _above = [];
    private bool _rulesReadable = true;

    public void Dispose()
    {
        TestFolder.Delete(_root);
    }

    private string Make(string name) => Directory.CreateDirectory(Path.Combine(_root, name)).FullName;
    private string ChoiceFile => Path.Combine(_root, RemoteUploadFolder.FileName);
    private string Standard => Path.Combine(_root, "Downloads", "EmberDeck");

    private RemoteUploadFolder Folder(Func<string, RemoteFolderFacts?>? look = null) =>
        new(ChoiceFile, () => Standard, () => _rulesReadable ? new RemoteFolderRules(_below, _exactly) { Above = _above } : null) { Look = look ?? RemoteUploadDisk.Look };

    [Fact]
    public void Without_a_choice_it_is_the_standard_folder_made_when_it_is_needed()
    {
        Make("Downloads");
        var folder = Folder();
        Assert.Equal(Standard, folder.Current);
        Assert.False(Directory.Exists(Standard));
        var open = folder.Open();
        Assert.NotNull(open);
        Assert.Equal(Standard, open.Path, ignoreCase: true);
        Assert.True(open.KeepsMarks);
        Assert.True(Directory.Exists(Standard));
        Assert.False(File.Exists(ChoiceFile));
    }

    /// <summary>The card and the settings say why nothing is received before anybody sends something. Looking makes no folder:
    /// it stays away until the first file comes.</summary>
    [Fact]
    public void Whether_it_takes_files_can_be_asked_without_making_it()
    {
        Assert.Equal(RemoteFolderState.Missing, Folder().Now());
        var downloads = Make("Downloads");
        Assert.Equal(RemoteFolderState.Fine, Folder().Now());
        _below = [downloads];
        Assert.Equal(RemoteFolderState.Refused, Folder().Now());
        _below = [];
        _rulesReadable = false;
        Assert.Equal(RemoteFolderState.Unknown, Folder().Now());
        _rulesReadable = true;
        Assert.False(Directory.Exists(Standard));
        // The same answers as for a file, once it is there or another one was chosen.
        Make("Downloads/EmberDeck");
        File.WriteAllText(Path.Combine(Standard, "Setup.exe"), "x");
        Assert.Equal(RemoteFolderState.Programs, Folder().Now());
        var own = Make("Fotos");
        Folder().Choose(own);
        Assert.Equal(RemoteFolderState.Fine, Folder().Now());
        Assert.Equal(RemoteFolderState.NoMark, Folder(path => RemoteUploadDisk.Look(path) is { } facts ? facts with { KeepsMarks = false } : null).Now());
        Directory.Delete(own);
        Assert.Equal(RemoteFolderState.Missing, Folder().Now());
        Assert.False(Directory.Exists(own));
    }

    [Fact]
    public void A_choice_is_kept_in_the_hosts_own_file_and_can_be_taken_back()
    {
        var own = Make("Fotos");
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(own));
        Assert.Equal(own, Folder().Current, ignoreCase: true);
        Assert.Equal(own, Folder().Open()!.Path, ignoreCase: true);
        Assert.Equal(["folder"], JsonNode.Parse(File.ReadAllText(ChoiceFile))!.AsObject().Select(p => p.Key));
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(null));
        Assert.Equal(Standard, Folder().Current);
    }

    [Theory]
    [InlineData("{")]
    [InlineData("[]")]
    [InlineData("{\"folder\":7}")]
    [InlineData("{\"folder\":\"\"}")]
    [InlineData("{\"folder\":\"Fotos\"}")]
    [InlineData("{\"folder\":\"C:\\\\a\",\"folder\":\"C:\\\\b\"}")]
    [InlineData("{\"folder\":\"C:\\\\\\ud83d\"}")]
    [InlineData("{\"folder\":\"\\\\\\\\server\\\\share\"}")]
    public void A_damaged_choice_counts_as_none(string text)
    {
        File.WriteAllText(ChoiceFile, text);
        Assert.Equal(Standard, Folder().Current);
    }

    [Fact]
    public void A_refused_choice_changes_nothing()
    {
        var own = Make("Fotos");
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(own));
        _exactly = [Make("Tools")];
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(_exactly[0]));
        Assert.Equal(own, Folder().Current, ignoreCase: true);
    }

    [Fact]
    public void A_folder_and_everything_below_it_is_refused_but_not_its_neighbour()
    {
        var tools = Make("Tools");
        Make("Tools/a/b");
        _below = [tools];
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(tools));
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Path.Combine(tools, "a", "b")));
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(tools.ToUpperInvariant()));
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(tools + "\\"));
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Path.Combine(tools, "..", "Tools", "a")));
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(Make("ToolsNew")));
        // Above is fine: the default folder's parents hold everything.
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(_root));
    }

    [Fact]
    public void A_folder_something_starts_from_is_refused_exactly_and_below_it_is_allowed()
    {
        var downloads = Make("Downloads");
        _exactly = [downloads.ToUpperInvariant() + "\\"];
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(downloads));
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(Make("Downloads/EmberDeck")));
        Folder().Choose(null);
        // A shortcut to a program in Downloads leaves the standard folder alone.
        Assert.NotNull(Folder().Open());
    }

    /// <summary>An AI agent reads its instructions in its project folder and in every folder above it.</summary>
    [Fact]
    public void A_project_is_refused_with_every_folder_above_it()
    {
        var project = Make("Projekte/App/src");
        _above = [project.ToUpperInvariant() + "\\"];
        foreach (var folder in new[] { project, Path.Combine(_root, "Projekte", "App"), Path.Combine(_root, "Projekte"), _root }) Assert.Equal((folder, RemoteFolderState.Refused), (folder, Folder().Choose(folder)));
        foreach (var name in new[] { "Projekte/App/src/Eingang", "Projekte/Ap", "Projekte/App/src2", "Fotos" }) Assert.Equal((name, RemoteFolderState.Fine), (name, Folder().Choose(Make(name))));
        // Where it really lies counts here, too.
        var link = Path.Combine(_root, "link");
        Junction(link, project);
        _above = [link];
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Path.Combine(_root, "Projekte")));
    }

    [Fact]
    public void A_folder_whose_path_has_a_part_with_a_dot_in_front_is_refused()
    {
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Make(".claude/hooks")));
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Make("projekt/.git")));
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(Make("a.b")));
    }

    [Fact]
    public void A_folder_that_holds_a_program_is_refused_as_a_choice_only()
    {
        foreach (var ending in "exe com scr dll ocx cpl msi bat cmd ps1 psm1 vbs js wsf hta py ahk jar pyw pyz mjs cjs jse vbe rb pl php lua sh r tcl".Split(' '))
        {
            var folder = Make("mit-" + ending);
            File.WriteAllText(Path.Combine(folder, "A." + ending.ToUpperInvariant()), "");
            Assert.Equal((ending, RemoteFolderState.Programs), (ending, Folder().Choose(folder)));
        }
        var own = Make("Fotos");
        File.WriteAllText(Path.Combine(own, "a.jpg"), "");
        // Television recordings are called like that, too.
        File.WriteAllText(Path.Combine(own, "Film.ts"), "");
        File.WriteAllText(Path.Combine(Make("Fotos/unter"), "a.exe"), "");
        Assert.Equal(RemoteFolderState.Fine, Folder().Choose(own));
        // A received program does not stop receiving.
        File.WriteAllText(Path.Combine(own, "b.exe"), "");
        Assert.NotNull(Folder().Open());
    }

    /// <summary>A shortcut made or imported later points into the receiving folder: receiving stops, also in the middle.</summary>
    [Fact]
    public void The_rules_are_read_anew_each_time()
    {
        var own = Make("Fotos");
        var folder = Folder();
        Assert.Equal(RemoteFolderState.Fine, folder.Choose(own));
        var open = folder.Open()!;
        Assert.NotNull(folder.Again(open));
        _exactly = [own];
        Assert.Null(folder.Open());
        Assert.Null(folder.Again(open));
        _exactly = [];
        Assert.NotNull(folder.Again(open));
        _rulesReadable = false;
        Assert.Null(folder.Open(out var now));
        Assert.Null(folder.Again(open, out var again));
        // Nothing is received, but it is worth another try: a program holds the profile for a moment.
        Assert.Equal((RemoteFolderState.Unknown, RemoteFolderState.Unknown, RemoteFolderState.Unknown), (now, again, folder.Choose(own)));
        _rulesReadable = true;
        _exactly = [own];
        Assert.Null(folder.Open(out now));
        Assert.Null(folder.Again(open, out again));
        Assert.Equal((RemoteFolderState.Refused, RemoteFolderState.Refused), (now, again));
        _exactly = [];
        Assert.NotNull(folder.Open(out now));
        Assert.Equal(RemoteFolderState.Fine, now);
    }

    /// <summary>The same path on another drive, for example after a stick was changed, is another folder.</summary>
    [Fact]
    public void The_same_path_on_another_drive_is_another_folder()
    {
        var volume = "1";
        var folder = Folder(path => RemoteUploadDisk.Look(path) is { } facts ? facts with { Volume = volume } : null);
        folder.Choose(Make("Fotos"));
        var open = folder.Open()!;
        Assert.NotNull(folder.Again(open));
        volume = "2";
        Assert.Null(folder.Again(open));
    }

    /// <summary>The standard folder is never chosen by hand. If it was there before the first file and holds a program, a
    /// device could put a library beside that.</summary>
    [Fact]
    public void A_standard_folder_that_already_holds_a_program_is_not_taken_over()
    {
        Make("Downloads/EmberDeck");
        var setup = Path.Combine(Standard, "Setup.exe");
        File.WriteAllText(setup, "x");
        Assert.Null(Folder().Open(out var state));
        Assert.Equal(RemoteFolderState.Programs, state);
        // The other rules come first: nothing is listed on a network drive or behind a link.
        _exactly = [Standard];
        Assert.Null(Folder().Open(out state));
        Assert.Equal(RemoteFolderState.Refused, state);
        _exactly = [];
        File.Delete(setup);
        File.WriteAllText(Path.Combine(Standard, "a.jpg"), "x");
        Assert.NotNull(Folder().Open());
        // Received programs carry EmberDeck's mark and do not stop receiving.
        File.WriteAllText(setup, "x");
        RemoteUploadDisk.Mark(setup);
        Assert.NotNull(Folder().Open());
        // Nor does one the person cleared of its mark, while the folder shows that files were received there.
        File.WriteAllText(Path.Combine(Standard, "Freigegeben.exe"), "x");
        Assert.NotNull(Folder().Open());
    }

    [Fact]
    public void An_upload_keeps_its_folder_when_another_one_is_chosen_but_not_when_it_was_replaced()
    {
        string first = Make("eins"), second = Make("zwei");
        var folder = Folder();
        folder.Choose(first);
        var open = folder.Open()!;
        folder.Choose(second);
        Assert.Equal(first, folder.Again(open)!.Path, ignoreCase: true);
        Directory.Delete(first);
        Assert.Null(folder.Again(open));
        Junction(first, second);
        Assert.Null(folder.Again(open));
    }

    [Fact]
    public void Network_paths_links_and_missing_folders_are_refused()
    {
        var folder = Folder();
        foreach (var path in new[] { "\\\\server\\share\\x", "//server/share", "\\\\?\\C:\\x", "\\\\.\\C:\\x" }) Assert.Equal((path, RemoteFolderState.Network), (path, folder.Choose(path)));
        foreach (var path in new[] { "", " ", "Fotos", "\\Fotos", "C:Fotos" }) Assert.Equal((path, RemoteFolderState.Missing), (path, folder.Choose(path)));
        Assert.Equal(RemoteFolderState.Missing, folder.Choose(Path.Combine(_root, "gibt es nicht")));
        var file = Path.Combine(_root, "datei.txt");
        File.WriteAllText(file, "");
        Assert.Equal(RemoteFolderState.Missing, folder.Choose(file));
        var link = Path.Combine(_root, "link");
        Junction(link, Make("ziel"));
        Assert.Equal(RemoteFolderState.Link, folder.Choose(link));
        // A link above it is resolved: what counts is where the folder really lies.
        var below = Make("ziel/unter");
        _exactly = [below];
        Assert.Equal(RemoteFolderState.Refused, folder.Choose(Path.Combine(link, "unter")));
        _exactly = [];
        Assert.Equal(RemoteFolderState.Fine, folder.Choose(Path.Combine(link, "unter")));
        Assert.Equal(below, folder.Current, ignoreCase: true);
    }

    [Fact]
    public void A_rule_given_as_link_means_where_it_leads()
    {
        var target = Make("ziel");
        var link = Path.Combine(_root, "programme");
        Junction(link, target);
        _exactly = [link];
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(target));
        (_exactly, _below) = ([], [link]);
        Assert.Equal(RemoteFolderState.Refused, Folder().Choose(Make("ziel/unter")));
    }

    [Fact]
    public void Short_names_and_letters_for_folders_do_not_get_around_a_rule()
    {
        var programs = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        _below = [programs];
        var shorter = new StringBuilder(300);
        if (GetShortPathName(programs, shorter, 300) > 0 && !shorter.ToString().Equals(programs, StringComparison.OrdinalIgnoreCase))
            Assert.Equal(RemoteFolderState.Refused, Folder().Choose(shorter.ToString()));

        var tools = Make("Tools");
        _below = [tools];
        var used = DriveInfo.GetDrives().Select(d => d.Name[0]).ToHashSet();
        var letter = "QRTUVWXY".First(c => !used.Contains(c)) + ":";
        // 8: no window is told about it.
        Assert.True(DefineDosDevice(8, letter, tools));
        try { Assert.Equal(RemoteFolderState.Refused, Folder().Choose(letter + "\\")); }
        finally { Assert.True(DefineDosDevice(8 | 2 | 4, letter, tools)); }
    }

    [Fact]
    public void A_drive_that_cannot_keep_the_mark_is_refused()
    {
        var own = Make("Fotos");
        var folder = Folder(path => RemoteUploadDisk.Look(path) is { } facts ? facts with { KeepsMarks = false } : null);
        Assert.Equal(RemoteFolderState.NoMark, folder.Choose(own));
        Make("Downloads");
        Assert.Null(folder.Open());
    }

    [Fact]
    public void A_chosen_folder_that_is_gone_is_not_made_again_and_nothing_goes_elsewhere()
    {
        var own = Make("Fotos");
        Folder().Choose(own);
        Assert.NotNull(Folder().Open());
        Directory.Delete(own);
        Make("Downloads");
        Assert.Null(Folder().Open());
        Assert.False(Directory.Exists(own));
        Assert.False(Directory.Exists(Standard));
    }

    [Fact]
    public void The_standard_folder_is_not_even_made_where_it_is_not_allowed()
    {
        var downloads = Make("Downloads");
        _below = [downloads];
        Assert.Null(Folder().Open());
        Assert.False(Directory.Exists(Standard));
        _below = [];
        Assert.NotNull(Folder().Open());
    }

    /* ---------------- the disk ---------------- */

    [Fact]
    public void Windows_itself_reads_the_mark_as_from_the_internet_and_it_survives_the_rename()
    {
        var file = Path.Combine(_root, "a.part");
        File.WriteAllText(file, "x");
        Assert.False(RemoteUploadDisk.Marked(file));
        RemoteUploadDisk.Mark(file);
        var final = Path.Combine(_root, "Grüße 📷.jpg");
        File.Move(file, final);
        Assert.True(RemoteUploadDisk.Marked(final));
        Assert.Equal(3, ZoneOf(final));
        Assert.Equal("x", File.ReadAllText(final));
        // A file from a browser has a mark, too, but not ours.
        var other = Path.Combine(_root, "b.jpg");
        File.WriteAllText(other, "x");
        File.WriteAllText(other + ":Zone.Identifier", "[ZoneTransfer]\r\nZoneId=3\r\n");
        Assert.Equal(3, ZoneOf(other));
        Assert.False(RemoteUploadDisk.Marked(other));
    }

    /// <summary>Writing to a stream makes the file it belongs to. A finished file that is gone must not come back empty.</summary>
    [Fact]
    public void Marking_makes_no_file()
    {
        var file = Path.Combine(_root, "weg.part");
        Assert.Throws<FileNotFoundException>(() => RemoteUploadDisk.Mark(file));
        Assert.False(File.Exists(file));
    }

    [Fact]
    public void The_free_space_is_the_drives()
    {
        var free = RemoteUploadDisk.Free(_root);
        Assert.NotNull(free);
        Assert.InRange(Math.Abs(free.Value - new DriveInfo(Path.GetPathRoot(_root)!).AvailableFreeSpace), 0, 4L << 30);
        Assert.Null(RemoteUploadDisk.Free(Path.Combine(_root, "gibt es nicht")));
    }

    /* ---------------- where the rules come from ---------------- */

    /// <summary>A search that looks nowhere but on this path.</summary>
    private static SearchPlaces Search(string? path) => new(path, "", "", "");
    private RemoteFolderRules Sources(string? path = "", params string[] more) => new RemoteFolderSources(_root, Make("programm"), path == null ? null : () => Search(path), () => more).Read()!;

    [Fact]
    public void The_folders_of_windows_and_emberdeck_are_refused_with_everything_below()
    {
        var below = Sources().Below;
        foreach (var folder in new[]
        {
            _root, Path.Combine(_root, "programm"), Environment.GetFolderPath(Environment.SpecialFolder.Windows), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
            Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            Path.GetDirectoryName(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData))!, Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), Environment.GetFolderPath(Environment.SpecialFolder.Startup),
            Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu), Environment.GetFolderPath(Environment.SpecialFolder.CommonStartup),
            // PowerShell runs a script there by name at every start.
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "WindowsPowerShell"), Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "PowerShell"),
        }.Where(f => f.Length > 0)) Assert.Contains(folder, below, StringComparer.OrdinalIgnoreCase);
        // An empty entry would refuse everything or nothing.
        Assert.DoesNotContain(below, string.IsNullOrWhiteSpace);
    }

    [Fact]
    public void Home_desktop_downloads_the_drive_and_the_search_path_are_refused_themselves()
    {
        var exactly = Sources("C:\\Werkzeug;;.;bin;\"C:\\Mit Anführung\";\\\\server\\share").Exactly;
        foreach (var folder in new[]
        {
            Path.GetPathRoot(Environment.GetFolderPath(Environment.SpecialFolder.Windows))!, Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), EmberDeck.Services.Report.ReportFiles.Folder(), "C:\\Werkzeug", "C:\\Mit Anführung",
        }) Assert.Contains(folder, exactly, StringComparer.OrdinalIgnoreCase);
        Assert.All(exactly, folder => Assert.True(Path.IsPathFullyQualified(folder) && !LauncherService.IsNetworkPath(folder), folder));
    }

    /// <summary>A device chooses a file's name: a "codex.exe" where the AI agents are looked for would be started by the next check.
    /// Compared with what the search really looks at, so a place it learns later is refused as well.</summary>
    [Fact]
    public void Every_folder_the_agents_are_searched_in_is_refused()
    {
        // npm in a folder of its own and packages of winget: every branch of the search finds something to look into.
        var tools = Make("werkzeug"); var later = Make("spaeter");
        foreach (var shim in new[] { "codex.cmd", "claude.cmd" }) File.WriteAllText(Path.Combine(tools, shim), "");
        foreach (var npm in new[] { "werkzeug", "roaming/npm" }) Make(npm + "/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64");
        foreach (var package in new[] { "OpenAI.Codex_x", "Anthropic.ClaudeCode_x" }) Make("local/Microsoft/WinGet/Packages/" + package);
        var places = new SearchPlaces(string.Join(Path.PathSeparator, tools, later), Make("local"), Make("roaming"), Make("home"));
        var looked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        bool Look(string file) { looked.Add(Path.GetDirectoryName(Path.GetFullPath(file))!); return false; }
        Assert.Null(AgentSearch.Codex(places, Look)); Assert.Null(AgentSearch.Claude(places, Look));
        Assert.True(looked.Count > 15, "the search looks into " + looked.Count + " folders");
        var refused = new RemoteFolderSources(Make("daten"), Make("programm"), () => places).Read()!.Exactly.Select(Path.GetFullPath).ToHashSet(StringComparer.OrdinalIgnoreCase);
        Assert.All(looked, folder => Assert.Contains(folder, refused));
        Assert.Contains(later, refused);
        // Without a search of its own the guard asks where the search looks now: also on the path Windows gives new programs.
        var now = Sources(null).Exactly.ToHashSet(StringComparer.OrdinalIgnoreCase);
        Assert.All(AgentProcesses.Entries(SearchPlaces.Now().Path).Where(RemoteUploadFolder.OnDrive), folder => Assert.Contains(folder, now));
    }

    [Fact]
    public void Every_place_a_profile_starts_something_from_is_refused_in_every_saved_profile()
    {
        File.WriteAllText(Path.Combine(_root, "profile.json"), """
            {"version":1,"layouts":{},"shortcuts":[
              {"id":"a","type":"app","target":"C:\\Apps\\Eins\\a.exe"},
              {"id":"b","type":"script","target":"C:\\Apps\\Zwei\\los.egal","workingDirectory":"C:\\Apps\\Drei"},
              {"id":"c","steps":[{"type":"url","target":"https://example.com/x.exe"},{"type":"app","target":"C:/Apps/Vier/a.EXE"}]},
              {"id":"d","type":"folder","target":"C:\\Bilder\\Handy"},
              {"id":"e","type":"app","target":"\\\\server\\share\\a.exe"},
              {"id":"f","type":"hotkey","target":"CTRL+C"}],
             "pages":[{"widgets":[{"config":{"longPress":{"type":"app","target":"C:\\Apps\\Fünf\\a.exe"},"custom":{"blocks":[{"action":{"kind":"run","path":"C:\\Apps\\Sechs\\b.ps1"}}]}}}]}],
             "settings":{"games":{"manual":[{"id":"m","title":"M","path":"C:\\Apps\\Sieben\\spiel.exe"}]},"background":{"path":"C:\\Bilder\\Wand\\b.jpg"}}}
            """);
        File.WriteAllText(Path.Combine(Make("profiles"), "abc.json"), """{"version":1,"layouts":{},"shortcuts":[{"id":"a","type":"app","target":"C:\\Apps\\Acht\\a.exe"}]}""");
        File.WriteAllText(Path.Combine(_root, "profiles", "kaputt.json"), "{");
        var exactly = Sources(null, "C:\\Projekte\\Neun", "", "\\\\server\\x", "C:\\Tools\\adb").Exactly;
        foreach (var name in new[] { "Eins", "Zwei", "Drei", "Vier", "Fünf", "Sechs", "Sieben", "Acht" }) Assert.Contains("C:\\Apps\\" + name, exactly, StringComparer.OrdinalIgnoreCase);
        Assert.Contains("C:\\Projekte\\Neun", exactly, StringComparer.OrdinalIgnoreCase);
        Assert.Contains("C:\\Tools\\adb", exactly, StringComparer.OrdinalIgnoreCase);
        // Opening a folder starts nothing from it: a shortcut to the receiving folder is the first thing people make.
        Assert.DoesNotContain(exactly, folder => folder.StartsWith("C:\\Bilder", StringComparison.OrdinalIgnoreCase));
    }

    private static string ProfileWith(string target) => new JsonObject
    {
        ["version"] = 1, ["layouts"] = new JsonObject(), ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = "app", ["target"] = target }),
    }.ToJsonString();

    /// <summary>The rules must know the profile EmberDeck really runs with, whatever became of profile.json.</summary>
    [Theory]
    [InlineData("cut off")]
    [InlineData("zero bytes")]
    [InlineData("empty")]
    [InlineData("missing")]
    [InlineData("another version")]
    [InlineData("UTF-16")]
    [InlineData("UTF-16 big")]
    [InlineData("UTF-32")]
    [InlineData("bad byte")]
    [InlineData("half a character in a name")]
    [InlineData("too large")]
    public void The_profile_emberdeck_runs_with_counts_also_when_it_is_the_backup(string kind)
    {
        string file = Path.Combine(_root, "profile.json"), json = ProfileWith("C:\\Empfang\\a.exe");
        if (!kind.StartsWith("UTF", StringComparison.Ordinal) && kind is not ("bad byte" or "half a character in a name")) File.WriteAllText(Path.Combine(_root, "profile.backup.json"), json);
        switch (kind)
        {
            case "cut off": File.WriteAllText(file, json[..^20]); break;
            case "zero bytes": File.WriteAllBytes(file, new byte[500]); break;
            case "empty": File.WriteAllText(file, ""); break;
            case "another version": File.WriteAllText(file, json.Replace("\"version\":1", "\"version\":2").Replace("Empfang", "Anderswo")); break;
            case "UTF-16": File.WriteAllText(file, json, Encoding.Unicode); break;
            case "UTF-16 big": File.WriteAllText(file, json, Encoding.BigEndianUnicode); break;
            case "UTF-32": File.WriteAllText(file, json, Encoding.UTF32); break;
            case "half a character in a name": File.WriteAllText(file, "{\"a\":{\"\\ud83d\":\"x\"}," + json[1..]); break;
            case "too large": File.WriteAllText(file, json.Replace("Empfang", "Anderswo")[..^1] + ",\"x\":\"" + new string('x', ProfileStore.MaxFileBytes) + "\"}"); break;
            // Not valid UTF-8 in a name beside it: EmberDeck reads the rest all the same.
            case "bad byte": File.WriteAllBytes(file, [.. Encoding.UTF8.GetBytes(json[..^1] + ",\"name\":\""), 0xFF, .. "\"}"u8]); break;
        }
        // What EmberDeck reads at its start.
        Assert.Equal("C:\\Empfang\\a.exe", (string?)new ProfileStore(_root).Read()!["shortcuts"]![0]!["target"]);
        var exactly = Sources().Exactly;
        Assert.Contains("C:\\Empfang", exactly, StringComparer.OrdinalIgnoreCase);
        // Larger than EmberDeck reads: it cannot run with that one.
        if (kind == "too large") Assert.DoesNotContain("C:\\Anderswo", exactly, StringComparer.OrdinalIgnoreCase);
    }

    [Theory]
    [InlineData("{", null)]
    [InlineData("{", "{")]
    [InlineData(null, "{")]
    public void Without_a_profile_that_can_be_read_nothing_is_received(string? profile, string? backup)
    {
        if (profile != null) File.WriteAllText(Path.Combine(_root, "profile.json"), profile);
        if (backup != null) File.WriteAllText(Path.Combine(_root, "profile.backup.json"), backup);
        Assert.Null(new RemoteFolderSources(_root, _root, () => Search(""), () => []).Read());
        // Neither there: a first start, nothing starts from anywhere yet.
        File.Delete(Path.Combine(_root, "profile.json"));
        File.Delete(Path.Combine(_root, "profile.backup.json"));
        Assert.NotNull(new RemoteFolderSources(_root, _root, () => Search(""), () => []).Read());
    }

    /// <summary>What a program is told to run: its script loads files beside it by name, too.</summary>
    [Theory]
    [InlineData("C:\\Empfang\\los.py")]
    [InlineData("\"C:\\Empfang\\los.py\" --x")]
    [InlineData("-File C:\\Empfang\\los.ps1")]
    [InlineData("-NoProfile -Command \"& 'C:\\Empfang\\los.PS1' -a\"")]
    [InlineData("--script=C:/Empfang/los.js")]
    [InlineData("/script:C:\\Empfang\\los.vbs;1")]
    [InlineData("C:\\Bilder C:\\Empfang\\los.py")]
    [InlineData("-jar C:\\Empfang\\los.jar")]
    [InlineData("C:\\Empfang\\los.mjs")]
    [InlineData("-File C:\\Bilder\\a.py C:\\Empfang\\los.pyw")]
    [InlineData("/c \"\"%SystemDrive%\\Empfang\\los.bat\"\"")]
    [InlineData("-javaagent:C:\\Empfang\\agent.jar=8080:config.yaml")]
    [InlineData("--import=file:///C:/Empfang/x.mjs")]
    [InlineData("--import=file:///C:/%45mpfang/x.mjs")]
    public void A_script_in_the_arguments_of_a_program_counts(string arguments)
    {
        var profile = new JsonObject { ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = "app", ["target"] = "C:\\Python\\python.exe", ["arguments"] = arguments }) };
        File.WriteAllText(Path.Combine(_root, "profile.json"), profile.ToJsonString());
        Assert.Contains("Empfang", Sources().Exactly.Select(folder => folder.Replace('/', '\\').Split('\\')[^1]));
    }

    /// <summary>The same script, named from the start folder: the shortcut's own, or that of its program (LauncherService).</summary>
    [Theory]
    [InlineData("Empfang\\los.py", "C:\\Basis")]
    [InlineData("-File .\\Empfang\\los.ps1", "C:\\Basis")]
    [InlineData("-File ..\\Basis\\Empfang\\los.ps1", "C:\\Anderswo")]
    [InlineData("--script=Empfang/los.js -x", "C:\\Basis")]
    [InlineData("/script:Empfang\\los.vbs", "C:\\Basis")]
    [InlineData("\\Basis\\Empfang\\los.py", "C:\\Anderswo")]
    [InlineData("-Command \"& '.\\Empfang\\los.PS1' -a\"", "C:\\Basis")]
    [InlineData("\"..\\Mit Leerzeichen\\..\\Basis\\Empfang\\los.py\" --x", "C:\\Anderswo")]
    [InlineData("\"..\\O'Neil\\..\\Basis\\Empfang\\los.py\"", "C:\\Anderswo")]
    [InlineData("-x a.txt \"Empfang\\los.py\"", null)]
    // Several in one word: a class path, commands one after the other, a list, a block.
    [InlineData("-cp lib\\a.jar;Empfang\\b.jar", "C:\\Basis")]
    [InlineData("-cp \"Mit Leerzeichen\\a.jar;Empfang\\b.jar\"", "C:\\Basis")]
    [InlineData("-cp C:\\Java\\a.jar;Empfang\\b.jar", "C:\\Basis")]
    [InlineData("--module-path=lib;--script=Empfang\\los.js", "C:\\Basis")]
    [InlineData("-Command \"cd x;.\\Empfang\\los.ps1\"", "C:\\Basis")]
    [InlineData("-Command \"if(1){.\\Empfang\\los.ps1}\"", "C:\\Basis")]
    [InlineData("-Command \"a|.\\Empfang\\los.ps1|b\"", "C:\\Basis")]
    [InlineData("/c cd x&Empfang\\los.bat&exit", "C:\\Basis")]
    [InlineData("a.py,Empfang\\los.py,b.py", "C:\\Basis")]
    [InlineData("$(Empfang\\los.ps1)", "C:\\Basis")]
    // An option and what belongs to it, on either side of the path.
    [InlineData("-javaagent:Empfang\\agent.jar=8080:config.yaml -jar app.jar", "C:\\Basis")]
    [InlineData("--import=file:Empfang/x.mjs", "C:\\Basis")]
    [InlineData("--import file:./Empfang/x.mjs", "C:\\Basis")]
    [InlineData("--a=b=Empfang\\los.py", "C:\\Basis")]
    [InlineData("-x:y:Empfang\\los.py:z", "C:\\Basis")]
    [InlineData("--import=file:%45mpfang/x.mjs", "C:\\Basis")]
    public void A_script_named_from_the_start_folder_counts(string arguments, string? start)
    {
        var shortcut = new JsonObject { ["type"] = "app", ["target"] = "C:\\Basis\\python.exe", ["arguments"] = arguments };
        if (start != null) shortcut["workingDirectory"] = start;
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["shortcuts"] = new JsonArray(shortcut) }.ToJsonString());
        Assert.Contains("C:\\Basis\\Empfang", Sources().Exactly, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A script counts like a program wherever a profile names its path.</summary>
    [Theory]
    [InlineData("C:\\Empfang\\los.jar")]
    [InlineData("C:\\Empfang\\los.mjs")]
    [InlineData("C:\\Empfang\\los.pyw")]
    public void The_path_of_a_script_anywhere_in_a_profile_counts(string path)
    {
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["later"] = new JsonObject { ["runs"] = path } }.ToJsonString());
        Assert.Contains("C:\\Empfang", Sources().Exactly, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A folder may be called like this as well, so the word as it stands still counts.</summary>
    [Theory]
    [InlineData("-File .\\a;b\\los.ps1", "C:\\Basis\\a;b")]
    [InlineData("\"R & D\\los.py\"", "C:\\Basis\\R & D")]
    [InlineData("Neu(1)\\los.py", "C:\\Basis\\Neu(1)")]
    public void A_folder_whose_name_holds_one_of_these_characters_counts_too(string arguments, string folder)
    {
        var shortcut = new JsonObject { ["type"] = "app", ["target"] = "C:\\Basis\\python.exe", ["arguments"] = arguments };
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["shortcuts"] = new JsonArray(shortcut) }.ToJsonString());
        Assert.Contains(folder, Sources().Exactly, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>A page opened with an encoded address: its percent signs name no variable, however many they are.</summary>
    [Fact]
    public void A_long_web_address_in_a_shortcut_does_not_stop_receiving()
    {
        var address = "--app=https://example.com/explore?left=" + string.Concat(Enumerable.Repeat("%7B%22a", 1_000));
        var shortcuts = new JsonArray([.. Enumerable.Range(0, 20).Select(_ => new JsonObject { ["type"] = "app", ["target"] = "C:\\Browser\\b.exe", ["arguments"] = address + " %SystemDrive%\\Empfang\\los.py" })]);
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["shortcuts"] = shortcuts }.ToJsonString());
        var watch = Stopwatch.StartNew();
        Assert.Contains(Environment.GetEnvironmentVariable("SystemDrive") + "\\Empfang", Sources().Exactly, StringComparer.OrdinalIgnoreCase);
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(1));
    }

    /// <summary>LauncherService lets Windows put the variables in; a difference would be a way around the rules.</summary>
    [Fact]
    public void Variables_are_put_in_as_windows_does()
    {
        var random = new Random(36);
        string[] parts = ["%", "%", "%", "SystemDrive", "systemdrive", "OS", "os", " ", "a", "\\", "=", ":", "ß", "%SystemRoot%", "%%"];
        for (var i = 0; i < 20_000; i++)
        {
            var text = string.Concat(Enumerable.Range(0, random.Next(1, 14)).Select(_ => parts[random.Next(parts.Length)]));
            Assert.Equal((text, Environment.ExpandEnvironmentVariables(text)), (text, RemoteFolderSources.Expanded(text, new())));
        }
    }

    /// <summary>What Windows cannot open for another program's sake: EmberDeck's own saving swaps the file, and a reader that
    /// does not allow that makes it fail ("Nicht gespeichert").</summary>
    [Fact]
    public void Reading_a_profile_does_not_stand_in_the_way_of_saving_it()
    {
        var file = Path.Combine(_root, "profile.json");
        File.WriteAllText(file, ProfileWith("C:\\Empfang\\a.exe"));
        // Somebody who may write and delete: only a reader that shares both gets in beside.
        using var other = new FileStream(file, FileMode.Open, FileAccess.ReadWrite, FileShare.ReadWrite | FileShare.Delete, 1, FileOptions.DeleteOnClose);
        Assert.Contains("C:\\Empfang", Sources().Exactly);
    }

    /// <summary>Each name keeps everything before it as its folder, so many names would take memory with the square of the
    /// length: 149 KB took 1.4 GB. Nor may a limit hide a folder, so beyond it nothing is received.</summary>
    [Theory]
    [InlineData("names", "profile.json")]
    [InlineData("names", "profiles/fremd.json")]
    [InlineData("the same names", "profile.json")]
    [InlineData("relative names", "profile.json")]
    [InlineData("variables", "profile.json")]
    [InlineData("programs", "profile.json")]
    [InlineData("projects", "profile.json")]
    [InlineData("broken characters", "profile.json")]
    [InlineData("one name again and again", "profile.json")]
    public void A_foreign_profile_cannot_fill_the_memory(string kind, string name)
    {
        // As long as Windows lets one be; six characters of a profile stand for it. Only for this case: every program a later
        // test starts would inherit it.
        if (kind != "variables") { Foreign(kind, name); return; }
        Environment.SetEnvironmentVariable("ED_LG", new string('x', 30_000));
        try { Foreign(kind, name); }
        finally { Environment.SetEnvironmentVariable("ED_LG", null); }
    }

    private void Foreign(string kind, string name)
    {
        string Many(string text, int length) => string.Concat(Enumerable.Repeat(text, length / text.Length));
        string[] arguments = kind switch
        {
            "names" => [.. Enumerable.Range(0, 4).Select(i => "C:\\" + i + Many("a.js \\", 32_000))],
            "the same names" => [.. Enumerable.Repeat("C:\\" + Many("a.js \\", 32_000), 50)],
            "relative names" => [.. Enumerable.Range(0, 4).Select(i => "\"" + i + Many("\\a.js ", 32_000) + "\"")],
            "variables" => [.. Enumerable.Repeat(Many("%ED_LG%", 32_000), 60)],
            _ => [],
        };
        var steps = arguments.Select(a => new JsonObject { ["type"] = "app", ["target"] = "C:\\Python\\python.exe", ["arguments"] = a });
        if (kind == "programs") steps = Enumerable.Range(0, 40_000).Select(i => new JsonObject { ["type"] = "app", ["target"] = $"C:\\{i}\\a.exe" });
        if (kind == "projects") steps = Enumerable.Range(0, 40_000).Select(i => new JsonObject { ["type"] = "codex", ["target"] = $"C:\\{i}" });
        Make("profiles");
        var json = new JsonObject { ["version"] = 1, ["layouts"] = new JsonObject(), ["steps"] = new JsonArray([.. steps]) }.ToJsonString();
        if (kind == "broken characters") json = json[..^1] + ",\"x\":[" + Many("\"\\ud83d\",", 1_000_000) + "0]}";
        // No reader of EmberDeck keeps a name twice; such a file can only be put there by hand. It starts nothing, so it refuses nothing.
        var again = kind == "one name again and again";
        if (again) json = json[..^1] + ",\"x\":{" + Many("\"arguments\":\"\",", 1_200_000) + "\"target\":\"C:\\\\Empfang\\\\a.exe\"}}";
        File.WriteAllText(Path.Combine(_root, name), json);
        var sources = new RemoteFolderSources(_root, _root, () => Search(""), () => []);
        var before = GC.GetAllocatedBytesForCurrentThread();
        var watch = Stopwatch.StartNew();
        Assert.Equal(again, sources.Read() != null);
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(2));
        Assert.InRange(GC.GetAllocatedBytesForCurrentThread() - before, 0, 200_000_000);
        // Not read again each time.
        watch.Restart();
        Assert.Equal(again, sources.Read() != null);
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromMilliseconds(500));
    }

    /// <summary>The limit is far from what a person builds: every tile full, every step with two scripts.</summary>
    [Fact]
    public void A_large_profile_of_a_person_is_no_foreign_one()
    {
        var steps = Enumerable.Range(0, 1_200).Select(i => new JsonObject
        {
            ["type"] = "app", ["target"] = $"C:\\Program Files\\Hersteller {i}\\Programm\\bin\\start.exe", ["workingDirectory"] = $"C:\\Eigenes\\Arbeit\\Projekte\\{i}",
            ["arguments"] = $"-NoProfile -File \"C:\\Eigenes\\Arbeit\\Skripte\\Sammlung {i}\\los.ps1\" --mit helfer\\zwei.py {new string('x', 300)}",
        });
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["steps"] = new JsonArray([.. steps]) }.ToJsonString());
        var exactly = Sources().Exactly;
        Assert.Contains("C:\\Eigenes\\Arbeit\\Skripte\\Sammlung 1199", exactly);
        Assert.Contains("C:\\Eigenes\\Arbeit\\Projekte\\1199\\helfer", exactly);
    }

    /// <summary>A foreign profile must not be able to hold up receiving.</summary>
    [Fact]
    public void Endless_arguments_take_no_time()
    {
        var steps = new[] { 400_000, 32_000 }.Select(length => "C:\\Empfang\\a" + string.Concat(Enumerable.Repeat(".py", length / 3)));
        var profile = new JsonObject { ["steps"] = new JsonArray([.. steps.Select(a => new JsonObject { ["type"] = "app", ["target"] = "C:\\Python\\python.exe", ["arguments"] = a })]) };
        File.WriteAllText(Path.Combine(_root, "profile.json"), profile.ToJsonString());
        var watch = Stopwatch.StartNew();
        // The longer one is more than Windows starts a program with; the other still counts.
        Assert.Contains("C:\\Empfang", Sources().Exactly);
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void A_script_below_a_folder_with_a_strange_name_counts_and_a_picture_does_not()
    {
        var steps = new[] { "-File C:\\My.py files\\Tief\\los.py", "C:\\Bilder\\a.jpg --from https://example.com/a.js", "C:\\Texte\\a.json", "C:\\Archiv\\a.py\\b.txt", "https://example.com/js/a.js a/b.txt" };
        var profile = new JsonObject { ["steps"] = new JsonArray([.. steps.Select(a => new JsonObject { ["type"] = "app", ["target"] = "C:\\Python\\python.exe", ["arguments"] = a })]) };
        // Another shape than today's is looked through like everything else.
        profile["later"] = new JsonObject { ["arguments"] = new JsonArray("C:\\Feld\\a.exe") };
        File.WriteAllText(Path.Combine(_root, "profile.json"), profile.ToJsonString());
        var exactly = Sources().Exactly;
        Assert.Contains("C:\\Feld", exactly);
        Assert.Contains("C:\\My.py files\\Tief", exactly);
        Assert.DoesNotContain(exactly, folder => folder.StartsWith("C:\\Bilder", StringComparison.Ordinal) || folder.StartsWith("C:\\Texte", StringComparison.Ordinal) || folder.StartsWith("C:\\Archiv", StringComparison.Ordinal) || folder.Contains("example", StringComparison.Ordinal));
    }

    [Fact]
    public void A_profile_that_changes_is_read_again_and_one_that_cannot_be_read_refuses()
    {
        var file = Path.Combine(_root, "profile.json");
        void Save(string folder) => File.WriteAllText(file, new JsonObject { ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = "app", ["target"] = "C:\\" + folder + "\\a.exe" }) }.ToJsonString());
        var sources = new RemoteFolderSources(_root, _root, () => Search(""), () => []);
        Save("Eins");
        Assert.Contains("C:\\Eins", sources.Read()!.Exactly);
        Save("Zweiter");
        var again = sources.Read()!.Exactly;
        Assert.Contains("C:\\Zweiter", again);
        Assert.DoesNotContain("C:\\Eins", again);
        using (new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            // Known already and unchanged: fine. Not known: no rules, so nothing is received.
            Assert.Contains("C:\\Zweiter", sources.Read()!.Exactly);
            Assert.Null(new RemoteFolderSources(_root, _root, () => Search(""), () => []).Read());
        }
        Assert.Null(new RemoteFolderSources(_root, _root, () => Search(""), () => throw new IOException()).Read());
    }

    /// <summary>An agent reads its instructions and hooks from the project folder by name.</summary>
    [Fact]
    public void The_project_folders_of_an_ai_agent_are_known_from_its_state()
    {
        var agent = JsonNode.Parse("""{"status":"x","sessions":[{"id":"a","cwd":"C:\\Projekte\\Eins"},{"id":"b","cwd":""},{"id":"c"},{"id":"d","cwd":7},null,{"cwd":"C:/Projekte/Zwei"}]}""");
        Assert.Equal(["C:\\Projekte\\Eins", "C:/Projekte/Zwei"], RemoteFolderSources.Projects(agent));
        Assert.Empty(RemoteFolderSources.Projects(null));
        Assert.Empty(RemoteFolderSources.Projects(JsonNode.Parse("[]")));
        // They count with the folders above them.
        Assert.Equal(["C:\\Projekte\\Eins", "C:/Projekte/Zwei"], new RemoteFolderSources(_root, _root, () => Search(""), projects: () => RemoteFolderSources.Projects(agent)).Read()!.Above);
    }

    /// <summary>Whether <paramref name="folder"/> takes files beside a saved profile. Without the folders of Windows: the one of
    /// the tests lies below one of them.</summary>
    private RemoteFolderState Beside(string profile, string folder, string file = "profile.json")
    {
        var data = Make("data");
        Make("data/profiles");
        File.WriteAllText(Path.Combine(data, file), profile);
        var sources = new RemoteFolderSources(data, data, () => Search(""));
        return new RemoteUploadFolder(Path.Combine(data, RemoteUploadFolder.FileName), () => folder, () => sources.Read() is { } rules ? rules with { Below = [] } : null).Now();
    }

    private static string AiStep(string kind, string project) => new JsonObject { ["id"] = "s", ["label"] = "Sort", ["type"] = kind, ["target"] = project, ["arguments"] = "Sort the files from my phone" }.ToJsonString();

    /// <summary>The step names the project itself: an agent reads AGENTS.md or CLAUDE.md there before EmberDeck knows of any
    /// session, so a device that may only send files would write what the agent is told.</summary>
    [Theory]
    [InlineData("a tile", """{"version":1,"layouts":{},"shortcuts":[STEP]}""")]
    [InlineData("a step of a chain", """{"version":1,"layouts":{},"shortcuts":[{"id":"c","label":"x","type":"url","target":"","steps":[{"type":"wait","target":"time","value":1},STEP]}]}""")]
    [InlineData("a button of an own widget", """{"version":1,"layouts":{"standard":[{"widgets":[{"kind":"custom","config":{"custom":{"blocks":[{"id":"b","type":"button","action":STEP}]}}}]}]}}""")]
    [InlineData("a long press", """{"version":1,"layouts":{"standard":[{"widgets":[{"kind":"clock","config":{"longPress":STEP}}]}]}}""")]
    [InlineData("the page of a device nobody uses", """{"version":1,"layouts":{},"deviceLayouts":[{"id":"d","mode":"auto","pages":[{"widgets":[{"kind":"custom","config":{"custom":{"blocks":[{"action":{"steps":[STEP]}}]}}}]}]}]}""")]
    [InlineData("a template", """{"version":1,"layouts":{},"settings":{"widgetTemplates":[{"custom":{"blocks":[{"action":STEP}]}}]}}""")]
    [InlineData("the previous version", """{"version":1,"layouts":{},"shortcuts":[STEP]}""", "profile.backup.json")]
    [InlineData("another saved profile", """{"version":1,"layouts":{},"shortcuts":[STEP]}""", "profiles/b.json")]
    public void The_project_folder_of_an_ai_step_takes_no_files_wherever_the_step_stands(string place, string profile, string file = "profile.json")
    {
        string inbox = Make("Eingang"), project = Make("Eingang/projekt"), below = Make("Eingang/projekt/Handy");
        foreach (var kind in new[] { "claude", "codex" })
        {
            var saved = profile.Replace("STEP", AiStep(kind, project));
            Assert.Equal((place, kind, RemoteFolderState.Refused), (place, kind, Beside(saved, project, file)));
            // An agent reads its instructions in every folder above its project, too, but not in the ones below.
            Assert.Equal((place, kind, RemoteFolderState.Refused), (place, kind, Beside(saved, inbox, file)));
            Assert.Equal((place, kind, RemoteFolderState.Fine), (place, kind, Beside(saved, below, file)));
        }
    }

    /// <summary>Many start an agent in their own folder. What the phone sends goes below it by default and must go on arriving.</summary>
    [Fact]
    public void A_project_in_the_home_folder_leaves_the_standard_folder_alone()
    {
        string home = Make("Nutzer"), standard = Make("Nutzer/Downloads/EmberDeck");
        var profile = "{\"version\":1,\"layouts\":{},\"shortcuts\":[" + AiStep("claude", home) + "]}";
        Assert.Equal(RemoteFolderState.Fine, Beside(profile, standard));
        Assert.Equal(RemoteFolderState.Refused, Beside(profile, home));
    }

    /// <summary>What a kind of step names decides which folders take no files. A new kind that is not decided on here fails this
    /// test, and until then it counts as a project, the strictest.</summary>
    [Fact]
    public void Every_kind_of_step_says_what_its_target_is()
    {
        var known = RemoteFolderSources.Targets;
        Assert.Equal(StepTable.Rows.Select(row => row.Kind).Distinct().Order(StringComparer.Ordinal), known.Keys.Order(StringComparer.Ordinal));
        foreach (var row in StepTable.Rows.DistinctBy(row => row.Kind))
        {
            // The same path in two spellings: only kinds whose target is a folder or a file do the same with both.
            string? Does(string target)
            {
                try { return new Step(row, target, null, null, null, null, default).Content; }
                catch (InvalidDataException) { return null; }
            }
            var path = Does("C:\\Empfang\\Neu\\a.txt") is { } one && one == Does("c:/empfang/neu/a.txt");
            Assert.Equal((row.Kind, path), (row.Kind, known[row.Kind] != RemoteFolderSources.StepTarget.NoPath));

            string folder = Make("Eingang"), target = row.Kind is "claude" or "codex" ? folder : Path.Combine(folder, "a.egal");
            var profile = new JsonObject { ["version"] = 1, ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = row.Kind, ["target"] = target }) }.ToJsonString();
            Assert.Equal((row.Kind, row.Kind is "app" or "script" or "claude" or "codex" ? RemoteFolderState.Refused : RemoteFolderState.Fine), (row.Kind, Beside(profile, folder)));
        }
        // A kind of a later version.
        Assert.Equal(RemoteFolderState.Refused, Beside("{\"version\":1,\"shortcuts\":[" + AiStep("later", Make("Eingang/projekt")) + "]}", Make("Eingang")));
    }

    /// <summary>A task may name a script as the arguments of a program do; it is looked for from the project.</summary>
    [Fact]
    public void A_script_in_a_task_is_read_from_the_project()
    {
        File.WriteAllText(Path.Combine(_root, "profile.json"), new JsonObject { ["shortcuts"] = new JsonArray(new JsonObject { ["type"] = "codex", ["target"] = "C:\\Basis\\Projekt", ["arguments"] = "Run tools\\los.py" }) }.ToJsonString());
        Assert.Contains("C:\\Basis\\Projekt\\tools", Sources().Exactly, StringComparer.OrdinalIgnoreCase);
    }

    /* ---------------- helpers ---------------- */

    private static void Junction(string link, string target)
    {
        using var run = Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), $"/c mklink /J \"{link}\" \"{target}\"") { CreateNoWindow = true, UseShellExecute = false, RedirectStandardOutput = true })!;
        run.WaitForExit();
        Assert.Equal(0, run.ExitCode);
    }

    /// <summary>The zone as Windows' own reader sees it (what SmartScreen and Explorer ask).</summary>
    private static int ZoneOf(string file)
    {
        var reader = Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("0968e258-16c7-4dba-aa86-462dd61e31a3"))!)!;
        try
        {
            ((System.Runtime.InteropServices.ComTypes.IPersistFile)reader).Load(file, 0);
            return (int)((IZoneIdentifier)reader).GetId();
        }
        finally { Marshal.ReleaseComObject(reader); }
    }

    [ComImport, Guid("cd45f185-1b21-48e2-967b-ead743a8914e"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IZoneIdentifier { uint GetId(); void SetId(uint zone); void Remove(); }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern uint GetShortPathName(string path, StringBuilder result, uint size);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)][return: MarshalAs(UnmanagedType.Bool)] private static extern bool DefineDosDevice(uint flags, string name, string target);
}

internal static class RemoteUploadFolderShort
{
    public static RemoteFolderFacts? Open(this RemoteUploadFolder folder) => folder.Open(out _);
    public static RemoteFolderFacts? Again(this RemoteUploadFolder folder, RemoteFolderFacts before) => folder.Again(before, out _);
}

/// <summary>The folder of a test, gone when it ends. Windows lets go of a deleted file or link a moment later when a scanner looks
/// at it, so a few tries.</summary>
internal static class TestFolder
{
    public static void Delete(string folder)
    {
        for (var tries = 0; Directory.Exists(folder); tries++)
        {
            try { Directory.Delete(folder, true); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                if (tries == 20) return;
                Thread.Sleep(50);
            }
        }
    }
}

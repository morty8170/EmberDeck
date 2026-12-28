using System.Globalization;
using System.Runtime.InteropServices;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>Where captures go, what they are called, and what happens when a drive or folder does not play along.</summary>
public sealed class CaptureFilesTests : IDisposable
{
    private static readonly DateTime At = new(2026, 12, 28, 21, 14, 5);
    private const string Stamp = "2026-12-28 21-14-05";
    private readonly string _root = Directory.CreateTempSubdirectory("emberdeck-capture-files-").FullName;
    private readonly CaptureFiles _files;
    private long? _free = 1L << 40;
    public CaptureFilesTests() => _files = new CaptureFiles(_ => _free, kind => Path.Combine(_root, kind == CaptureKind.Clip ? "Videos" : "Pictures"), () => [Path.Combine(_root, "Cloud"), null, ""]);
    public void Dispose() => Directory.Delete(_root, true);
    private string Own(string name) => Directory.CreateDirectory(Path.Combine(_root, name)).FullName;
    private static CaptureError Refused(Action act) => Assert.Throws<CaptureException>(act).Error;

    // ---- names ----

    [Theory]
    [InlineData("Star Miner", "Star Miner")]
    [InlineData("Half: Life/Two\\ <3> \"x\" |?*", "Half LifeTwo 3 x")]
    [InlineData("a\u0000b\tc\nd", "abcd")]
    [InlineData("invoice\u202Egpj.exe", "invoicegpj.exe")]
    [InlineData("\u200Ea\u2066b\u2069\u061C\uFEFF", "ab")]
    [InlineData("  Dots and spaces . . ", "Dots and spaces")]
    [InlineData("Größe 東京 🎮", "Größe 東京 🎮")]
    [InlineData("...", "")] [InlineData("", "")] [InlineData(null, "")] [InlineData(":::", "")]
    [InlineData("CON", "")] [InlineData("nul", "")] [InlineData("Com1", "")] [InlineData("LPT9.txt", "")] [InlineData("AUX .x", "")] [InlineData("COM¹", "")] [InlineData("conin$", "")] [InlineData("CON:", "")]
    [InlineData("Console", "Console")] [InlineData("COM10", "COM10")]
    public void A_title_becomes_something_Windows_can_store(string? title, string clean) => Assert.Equal(clean, CaptureFiles.CleanTitle(title));

    [Fact] // an attribute cannot hold half a character
    public void Half_a_character_is_left_out() => Assert.Equal("broken half", CaptureFiles.CleanTitle("broken \uD83C half"));

    [Fact]
    public void A_long_title_is_cut_without_breaking_a_character()
    {
        Assert.Equal(80, CaptureFiles.CleanTitle(new string('x', 500)).Length);
        Assert.Equal(new string('x', 79), CaptureFiles.CleanTitle(new string('x', 79) + "🎮🎮"));
        Assert.Equal(new string('x', 79), CaptureFiles.CleanTitle(new string('x', 79) + " y"));
    }

    [Fact]
    public void Names_carry_the_game_or_say_what_they_are()
    {
        Assert.Equal($"Star Miner {Stamp}", CaptureFiles.Name(CaptureKind.Clip, "Star Miner", At));
        Assert.Equal($"Screenshot {Stamp}", CaptureFiles.Name(CaptureKind.Shot, null, At));
        Assert.Equal($"Screenshot {Stamp}", CaptureFiles.Name(CaptureKind.Area, "???", At));
        Assert.Equal($"Clip {Stamp}", CaptureFiles.Name(CaptureKind.Clip, "NUL", At));
    }

    [Fact]
    public void The_time_looks_the_same_in_every_language()
    {
        var before = CultureInfo.CurrentCulture;
        try
        {
            foreach (var culture in new[] { "ar-SA", "th-TH", "fa-IR", "en-US" })
            {
                CultureInfo.CurrentCulture = new CultureInfo(culture);
                Assert.Equal($"Clip {Stamp}", CaptureFiles.Name(CaptureKind.Clip, null, At));
            }
        }
        finally { CultureInfo.CurrentCulture = before; }
    }

    // ---- folders ----

    [Fact]
    public void Without_an_own_folder_Windows_folders_are_used()
    {
        Assert.Equal(Path.Combine(_root, "Pictures", "EmberDeck"), _files.Folder(CaptureKind.Shot, null));
        Assert.Equal(Path.Combine(_root, "Pictures", "EmberDeck"), _files.Folder(CaptureKind.Area, null));
        Assert.Equal(Path.Combine(_root, "Videos", "EmberDeck"), _files.Folder(CaptureKind.Clip, null));
        Assert.Equal(@"D:\Clips", _files.Folder(CaptureKind.Clip, @"D:\Clips"));
    }

    [Fact]
    public void A_copy_with_its_own_data_never_writes_into_the_persons_pictures()
    {
        // The tests run as such a copy (TestDataFolder).
        var files = new CaptureFiles();
        foreach (var kind in Enum.GetValues<CaptureKind>())
            Assert.Equal(Path.Combine(AppPaths.Root, "captures", "files"), files.Folder(kind, null));
    }

    [Fact]
    public void The_settings_show_a_short_name_and_never_a_path()
    {
        Assert.Equal(new CaptureFolder(Loc.T("Bilder › EmberDeck", "Pictures › EmberDeck"), false, false, false), _files.Describe(CaptureKind.Shot, null)); // no Pictures folder here yet
        Own("Videos");
        Assert.Equal(new CaptureFolder("Videos › EmberDeck", false, false, true), _files.Describe(CaptureKind.Clip, null));
        var own = Own(@"Some\Where\Clips");
        Assert.Equal(new CaptureFolder(_root[..2] + " › … › Clips", true, false, true), _files.Describe(CaptureKind.Clip, own));
        Assert.True(_files.Describe(CaptureKind.Clip, Own(@"Cloud\Clips")).Cloud);
        Assert.True(_files.Describe(CaptureKind.Clip, Own("Cloud")).Cloud);
        Assert.False(_files.Describe(CaptureKind.Clip, Own("Cloudless")).Cloud);
        Assert.False(_files.Describe(CaptureKind.Clip, Path.Combine(_root, "gone")).Ok);
        Assert.Equal("Q: › Clips", _files.Describe(CaptureKind.Clip, @"Q:\Clips").Label);
        Assert.Equal("Q:", _files.Describe(CaptureKind.Clip, @"Q:\").Label);
        // A network address is not even looked at.
        Assert.False(_files.Describe(CaptureKind.Clip, @"\\server\share").Ok);
    }

    [Fact]
    public void A_chosen_folder_is_tried_and_left_clean()
    {
        var own = Own("Clips");
        _files.Test(own);
        Assert.Empty(Directory.GetFileSystemEntries(own));
        Assert.Throws<InvalidDataException>(() => _files.Test(@"\\server\share\Clips"));
        Assert.Throws<InvalidDataException>(() => _files.Test("Clips"));
        Assert.Equal(CaptureError.Gone, Refused(() => _files.Test(Path.Combine(_root, "gone"))));
    }

    [Fact]
    public void A_folder_the_settings_would_not_keep_is_refused_when_it_is_chosen()
    {
        var own = Own(Path.Combine(new string('a', 90), new string('b', 90)));
        while (own.Length <= CaptureFiles.LongestFolder) own = Directory.CreateDirectory(Path.Combine(own, "c")).FullName;
        Assert.Equal(CaptureError.Refused, Refused(() => _files.Test(own)));
        var config = new CaptureConfig(Path.Combine(_root, "capture.json"));
        config.Update(c => c with { ClipFolder = own, ShotFolder = own[..CaptureFiles.LongestFolder].TrimEnd('\\') });
        Assert.Null(config.Current.ClipFolder);
        Assert.NotNull(config.Current.ShotFolder);
    }

    [Fact]
    public void Every_folder_that_passes_the_try_is_kept_by_the_settings()
    {
        var own = Own("Clips");
        var config = new CaptureConfig(Path.Combine(_root, "capture.json"));
        foreach (var written in new[] { own, own.Replace('\\', '/'), own + '\\', own + ".", Path.Combine(own, "..", "Clips") })
        {
            _files.Test(written);
            config.Update(c => c with { ClipFolder = null });
            config.Update(c => c with { ClipFolder = written });
            Assert.Equal(own, Path.TrimEndingDirectorySeparator(config.Current.ClipFolder ?? "not kept: " + written));
        }
    }

    [Fact]
    public void A_folder_that_takes_no_files_is_refused()
    {
        var own = Own("Locked");
        using (new NoWriting(own))
        {
            Assert.Equal(CaptureError.Refused, Refused(() => _files.Test(own)));
            Assert.Equal(CaptureError.Refused, Refused(() => _files.Reserve(CaptureKind.Shot, own, null, At, 10)));
        }
        _files.Test(own);
    }

    // ---- writing ----

    [Fact]
    public void A_capture_has_its_name_only_when_it_is_finished()
    {
        var target = _files.Reserve(CaptureKind.Clip, null, "Star Miner", At, 1000);
        Assert.Equal(Path.Combine(_root, "Videos", "EmberDeck", $"Star Miner {Stamp}.part.mp4"), target.PartPath);
        Assert.Equal([target.PartPath], Directory.GetFiles(target.Folder)); // taken, still empty
        File.WriteAllText(target.PartPath, "clip");
        var path = _files.Finish(target);
        Assert.Equal(Path.Combine(target.Folder, $"Star Miner {Stamp}.mp4"), path);
        Assert.Equal([path], Directory.GetFiles(target.Folder));
        Assert.Equal("clip", File.ReadAllText(path));
    }

    [Fact]
    public void Captures_of_the_same_second_get_numbers_and_nothing_is_overwritten()
    {
        CaptureTarget Shot() => _files.Reserve(CaptureKind.Shot, null, null, At, 10);
        CaptureTarget a = Shot(), b = Shot();
        File.WriteAllText(a.PartPath, "a"); File.WriteAllText(b.PartPath, "b");
        var second = _files.Finish(b); var first = _files.Finish(a);
        Assert.Equal(($"Screenshot {Stamp}.png", $"Screenshot {Stamp} 2.png"), (Path.GetFileName(first), Path.GetFileName(second)));
        Assert.Equal($"Screenshot {Stamp} 3.part.png", Path.GetFileName(Shot().PartPath));
        // Somebody else took the name while it was being written.
        var c = _files.Reserve(CaptureKind.Shot, null, "Game", At, 10); File.WriteAllText(c.PartPath, "c");
        var taken = Path.Combine(c.Folder, $"Game {Stamp}.png"); File.WriteAllText(taken, "theirs");
        Assert.Equal($"Game {Stamp} 2.png", Path.GetFileName(_files.Finish(c)));
        Assert.Equal("theirs", File.ReadAllText(taken));
        Assert.Equal(("a", "b"), (File.ReadAllText(first), File.ReadAllText(second)));
    }

    [Fact]
    public void A_deep_folder_shortens_the_title_and_not_the_time()
    {
        var own = Own(Path.Combine(new string('a', 60), new string('b', 60)));
        while (own.Length < 200) own = Directory.CreateDirectory(Path.Combine(own, "c")).FullName;
        var target = _files.Reserve(CaptureKind.Clip, own, new string('x', 80), At, 10);
        Assert.True(target.PartPath.Length < 260, target.PartPath.Length.ToString(CultureInfo.InvariantCulture));
        Assert.EndsWith($"x {Stamp}.part.mp4", target.PartPath);
    }

    [Fact]
    public void A_missing_drive_or_folder_is_gone_and_is_not_made()
    {
        var missing = Enumerable.Range('D', 'Z' - 'D' + 1).Select(c => $@"{(char)c}:\").First(root => new DriveInfo(root).DriveType == DriveType.NoRootDirectory);
        Assert.Equal(CaptureError.Gone, Refused(() => _files.Reserve(CaptureKind.Clip, missing + "Clips", null, At, 10)));
        Assert.Equal(CaptureError.Gone, Refused(() => _files.Reserve(CaptureKind.Clip, Path.Combine(_root, "gone"), null, At, 10)));
        Assert.Equal(CaptureError.Gone, Refused(() => _files.Reserve(CaptureKind.Clip, @"\\server\share", null, At, 10)));
        Assert.False(Directory.Exists(Path.Combine(_root, "gone")));
    }

    [Theory]
    [InlineData("Clip", 1L << 30, 1000, true)] [InlineData("Clip", (1L << 30) - 1, 1000, false)]
    [InlineData("Clip", 1_300_000_000L, 650_000_000, true)] [InlineData("Clip", 1_299_999_999L, 650_000_000, false)]
    [InlineData("Shot", 100_000_000L, 1000, true)] [InlineData("Shot", 99_999_999L, 1000, false)]
    [InlineData("Clip", null, 1000, true)]
    public void A_full_drive_is_said_before_anything_is_written(string kind, long? free, long bytes, bool fits)
    {
        _free = free;
        var act = () => _files.Reserve(Enum.Parse<CaptureKind>(kind), null, null, At, bytes);
        if (fits) { _files.Discard(act()); return; }
        Assert.Equal(CaptureError.Full, Refused(() => act()));
        Assert.Empty(Directory.GetFiles(_root, "*", SearchOption.AllDirectories));
    }

    [Theory] [InlineData(1L << 30, 1000, true)] [InlineData((1L << 30) - 1, 1000, false)] [InlineData(1_300_000_000L, 700_000_000, false)] [InlineData(null, 1000, true)]
    public void A_device_has_to_leave_as_much_room_for_a_picture_as_for_a_clip(long? free, long bytes, bool fits)
    {
        _free = free;
        var act = () => _files.Reserve(CaptureKind.Shot, null, null, At, bytes, byDevice: true);
        if (fits) _files.Discard(act()); else Assert.Equal(CaptureError.Full, Refused(() => act()));
    }

    [Theory]
    [InlineData(@"C:\a\Screenshot 2026-12-28 20-14-05.png", true)] [InlineData(@"C:\a\Star Miner 2026-12-28 20-14-05 2.png", true)] [InlineData(@"Größe 東京 2026-12-28 20-14-05 - Kopie.PNG", true)]
    [InlineData(@"C:\a 2026-12-28 20-14-05\Beach.png", false)] [InlineData("Holiday 2026-12-28 20-14-05.jpg", true)] [InlineData("Holiday 2026-12-28 20-14-05 - Copy.webp", true)] [InlineData("Holiday 2026-12-28 20-14-05.mp4", false)] [InlineData("Holiday 2026-12-28 20-14-051.png", false)] [InlineData("Holiday 2026-12-28.png", false)] [InlineData("2026-12-28 20-14-05.png", false)]
    public void A_picture_that_could_be_a_screenshot_is_known_by_its_name(string file, bool ours) => Assert.Equal(ours, CaptureFiles.IsShotName(file));

    [Fact]
    public void The_same_clip_can_go_to_another_folder_after_a_failure()
    {
        var first = _files.Reserve(CaptureKind.Clip, null, null, At, 10);
        _files.Discard(first); _files.Discard(first);
        Assert.False(File.Exists(first.PartPath));
        var second = _files.Reserve(CaptureKind.Clip, Own("Other"), null, At, 10);
        Assert.Equal($"Clip {Stamp}.mp4", Path.GetFileName(_files.Finish(second)));
    }

    [Fact]
    public void Only_our_own_half_files_are_cleaned_up()
    {
        var own = Own("Clips"); var pictures = Own(@"Pictures\EmberDeck");
        string[] ours = [Path.Combine(own, $"Star Miner {Stamp}.part.mp4"), Path.Combine(own, $"Clip {Stamp} 12.part.mp4"), Path.Combine(pictures, $"Screenshot {Stamp}.part.png")];
        string[] theirs = [Path.Combine(own, $"Clip {Stamp}.mp4"), Path.Combine(own, "download.part.mp4"), Path.Combine(own, $"Clip {Stamp}.part.mkv"), Path.Combine(own, "movie.part"), Path.Combine(Own(@"Clips\Sub"), $"Clip {Stamp}.part.mp4"), Path.Combine(_root, $"Clip {Stamp}.part.mp4")];
        foreach (var file in ours.Concat(theirs)) File.WriteAllText(file, "x");
        using (new FileStream(ours[1], FileMode.Open, FileAccess.Read, FileShare.Read)) // still being written by another copy
            Assert.Equal(2, _files.CleanUp([own, null, Path.Combine(_root, "gone"), @"\\server\share"]));
        Assert.Equal(1, _files.CleanUp([own]));
        Assert.All(ours, file => Assert.False(File.Exists(file)));
        Assert.All(theirs, file => Assert.True(File.Exists(file), file));
    }

    [Fact]
    public void Windows_folders_on_a_server_are_not_looked_at()
    {
        // The same rule refuses "\\?\C:\" and "\\server\", so no test has to ask the network.
        var file = Path.Combine(Own(@"Server\EmberDeck"), $"Clip {Stamp}.part.mp4");
        File.WriteAllText(file, "x");
        var files = new CaptureFiles(_ => _free, _ => @"\\?\" + Path.Combine(_root, "Server"), () => []);
        Assert.Equal(CaptureError.Gone, Refused(() => files.Reserve(CaptureKind.Clip, null, null, At, 10)));
        Assert.Equal(0, files.CleanUp([]));
        Assert.True(File.Exists(file));
    }

    [Fact]
    public void Not_found_while_making_a_file_is_a_refusal_and_elsewhere_a_failure()
    {
        Assert.Equal(CaptureError.Refused, Refused(() => CaptureFiles.Creating<bool>(() => throw new FileNotFoundException())));
        Assert.Equal(CaptureError.Gone, Refused(() => CaptureFiles.Creating<bool>(() => throw new DirectoryNotFoundException())));
        Assert.Equal(CaptureError.Failed, CaptureFiles.ErrorOf(new FileNotFoundException()));
    }

    public static TheoryData<int, string> Codes => new()
    {
        { unchecked((int)0x80070070), "Full" }, { unchecked((int)0x80070027), "Full" }, { unchecked((int)0x8007050F), "Full" }, { unchecked((int)0x80070005), "Refused" }, { unchecked((int)0x80070013), "Refused" },
        { unchecked((int)0x80070003), "Gone" }, { unchecked((int)0x80070015), "Gone" }, { unchecked((int)0x80070035), "Gone" }, { unchecked((int)0x8007048F), "Gone" }, { unchecked((int)0x80004005), "Failed" }, { unchecked((int)0x80070020), "Failed" },
        // The same number in another family of codes is something else.
        { unchecked((int)0xC00D0005), "Failed" },
    };

    [Theory, MemberData(nameof(Codes))]
    public void What_Windows_says_becomes_one_of_our_words(int code, string word)
    {
        var expected = Enum.Parse<CaptureError>(word);
        Assert.Equal(expected, CaptureFiles.ErrorOf(new IOException("x", code)));
        Assert.Equal(expected, CaptureFiles.ErrorOf(new COMException("x", code)));
    }

    [Fact]
    public void Known_exceptions_become_our_words_too()
    {
        Assert.Equal(CaptureError.Refused, CaptureFiles.ErrorOf(new UnauthorizedAccessException()));
        Assert.Equal(CaptureError.Gone, CaptureFiles.ErrorOf(new DirectoryNotFoundException()));
        Assert.Equal(CaptureError.Gone, CaptureFiles.ErrorOf(new DriveNotFoundException()));
        Assert.Equal(CaptureError.NoPicture, CaptureFiles.ErrorOf(new CaptureException(CaptureError.NoPicture)));
        Assert.Equal(CaptureError.Failed, CaptureFiles.ErrorOf(new InvalidOperationException()));
    }

    /// <summary>Takes the right to create files in a folder of the test away from everybody, and gives it back.</summary>
    private sealed class NoWriting : IDisposable
    {
        private readonly DirectoryInfo _folder;
        private readonly System.Security.AccessControl.FileSystemAccessRule _rule = new(new System.Security.Principal.SecurityIdentifier(System.Security.Principal.WellKnownSidType.WorldSid, null),
            System.Security.AccessControl.FileSystemRights.CreateFiles, System.Security.AccessControl.AccessControlType.Deny);
        public NoWriting(string folder) { _folder = new DirectoryInfo(folder); var access = _folder.GetAccessControl(); access.AddAccessRule(_rule); _folder.SetAccessControl(access); }
        public void Dispose() { var access = _folder.GetAccessControl(); access.RemoveAccessRule(_rule); _folder.SetAccessControl(access); }
    }
}

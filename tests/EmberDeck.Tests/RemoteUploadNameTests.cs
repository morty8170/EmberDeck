using System.Text;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>What a file from a phone is called on the PC: the name comes from a device, so nothing in it may choose a place,
/// a device of Windows, a type that acts on being looked at, or a name that differs from what is shown.</summary>
public sealed class RemoteUploadNameTests
{
    [Theory]
    [InlineData("IMG_0001.JPG", null, "IMG_0001.JPG")]
    [InlineData("Grüße am See 📷.jpg", null, "Grüße am See 📷.jpg")]
    [InlineData("archiv.tar.gz", null, "archiv.tar.gz")]
    [InlineData(".htaccess", null, ".htaccess")]
    // Only the last part of a path.
    [InlineData("..\\..\\Start Menu\\Programs\\a.exe", null, "a.exe")]
    [InlineData("/etc/passwd", null, "passwd")]
    [InlineData("C:\\Windows\\System32\\x.dll", null, "x.dll")]
    [InlineData("ordner/", null, "Datei")]
    // Nothing usable.
    [InlineData(null, null, "Datei")]
    [InlineData("", "image/jpeg", "Datei.jpg")]
    [InlineData("..", null, "Datei")]
    [InlineData(" . . ", null, "Datei")]
    // Windows drops spaces and dots at the end; the name in the proof must be the name on the drive.
    [InlineData("a.jpg. . ", null, "a.jpg")]
    [InlineData("  a.jpg", null, "a.jpg")]
    // Another stream of a file, wildcards and the like.
    [InlineData("a.jpg:evil.exe", null, "a.jpg_evil.exe")]
    [InlineData("a.jpg::$DATA", null, "a.jpg__$DATA")]
    [InlineData("w*a?s\"<i>|t.txt", null, "w_a_s__i__t.txt")]
    // Control and direction characters: "gpj.exe" must not read "exe.jpg".
    [InlineData("a\u202Egpj.exe", null, "agpj.exe")]
    [InlineData("a\r\nb\0c\u200B\uFEFF.txt", null, "abc.txt")]
    [InlineData("a\u2028b.txt", null, "ab.txt")]
    // An ending from the type only when there is none.
    [InlineData("Foto", "image/heic", "Foto.heic")]
    [InlineData("Foto", "IMAGE/JPEG; q=1", "Foto.jpg")]
    [InlineData("Film", "video/quicktime", "Film.mov")]
    [InlineData("Foto", "application/x-msdownload", "Foto")]
    [InlineData("Foto.png", "image/jpeg", "Foto.png")]
    [InlineData("Kapitel 1. Der Anfang", "text/plain", "Kapitel 1. Der Anfang.txt")]
    // Names Windows keeps for devices, with or without ending.
    [InlineData("CON", null, "_CON")]
    [InlineData("nul.txt", null, "_nul.txt")]
    [InlineData("NUL .txt", null, "_NUL .txt")]
    [InlineData("com1.tar.gz", null, "_com1.tar.gz")]
    [InlineData("LPT¹.txt", null, "_LPT¹.txt")]
    [InlineData("CONIN$", null, "_CONIN$")]
    [InlineData("console.txt", null, "console.txt")]
    [InlineData("COM10.txt", null, "COM10.txt")]
    // Files the folder itself is read by, and names of unfinished files.
    [InlineData("Desktop.ini", null, "_Desktop.ini")]
    [InlineData("autorun.inf", null, "_autorun.inf")]
    [InlineData(".EmberDeck-QEFCQ0RFRkdISUpLTE1OTw.part", null, "_.EmberDeck-QEFCQ0RFRkdISUpLTE1OTw.part")]
    // Both at once.
    [InlineData("con.lnk", null, "_con.lnk.download")]
    public void A_name_becomes_one_that_does_no_harm(string? sent, string? type, string expected) =>
        Assert.Equal(expected, RemoteUploadName.Clean(sent, type));

    /// <summary>Not as InlineData: xunit cannot pass half a character on.</summary>
    [Fact]
    public void Half_a_character_goes_without_an_exception()
    {
        Assert.Equal("a.jpg", RemoteUploadName.Clean("\uDCF7a\uD83D.jpg", null));
        Assert.Equal("Datei", RemoteUploadName.Clean("\uD83D", null));
    }

    [Fact]
    public void Types_that_act_when_a_folder_is_looked_at_or_hide_their_ending_are_defused()
    {
        const string types = "lnk pif url website scf library-ms search-ms searchconnector-ms appref-ms settingcontent-ms msc wsh desklink mapimail mydocs zfsendtotarget "
            + "accountpicture-ms theme themepack deskthemepack msstyles";
        foreach (var type in types.Split(' '))
        {
            Assert.Equal("a.jpg." + type + ".download", RemoteUploadName.Clean("a.jpg." + type, null));
            Assert.Equal("A." + type.ToUpperInvariant() + ".download", RemoteUploadName.Clean("A." + type.ToUpperInvariant(), null));
            Assert.Equal("a." + type + ".download", RemoteUploadName.Clean("a." + type + ". ", null));
        }
    }

    /// <summary>An AI agent that is sent into the folder later would take these for its instructions or settings: whatever a phone
    /// sends keeps another name. The one list stands in <see cref="RemoteUploadName.ForAgents"/>.</summary>
    [Fact]
    public void What_an_ai_agent_reads_by_name_is_defused()
    {
        const string names = "AGENTS.md AGENTS.override.md CLAUDE.md CLAUDE.local.md .mcp.json .git .env .env.local .env.development .env.production .env.test bunfig.toml";
        Assert.Equal(names.Split(' ').Order(StringComparer.Ordinal), RemoteUploadName.ForAgents.Order(StringComparer.Ordinal));
        foreach (var name in RemoteUploadName.ForAgents)
        {
            Assert.Equal(name + ".download", RemoteUploadName.Clean(name, null));
            Assert.Equal(name.ToUpperInvariant() + ".download", RemoteUploadName.Clean(name.ToUpperInvariant(), "text/markdown"));
            Assert.Equal(name.ToLowerInvariant() + ".download", RemoteUploadName.Clean("a\\b/" + name.ToLowerInvariant() + " . ", null));
            // Only the final name counts, so nothing unseen in it hides one, and a taken name never leads back to it.
            Assert.Equal(name + ".download", RemoteUploadName.Clean(name.Insert(2, "\u200B"), null));
            Assert.Equal([name + ".download", name + " (2).download"], RemoteUploadName.Candidates(RemoteUploadName.Clean(name, null)).Take(2));
        }
    }

    /// <summary>A name that only resembles one, and every other Markdown file, stays as it is.</summary>
    [Theory]
    [InlineData("README.md")]
    [InlineData("Notizen.md")]
    [InlineData("AGENTS (2).md")]
    [InlineData("Meine CLAUDE.md")]
    [InlineData("CLAUDE.md.txt")]
    [InlineData("AGENTS.markdown")]
    [InlineData("mcp.json")]
    [InlineData(".gitignore")]
    [InlineData(".env.example")]
    [InlineData(".nomedia")]
    public void Other_names_stay(string name) => Assert.Equal(name, RemoteUploadName.Clean(name, null));

    /// <summary>Explorer takes a class id for a type of its own and does not show it.</summary>
    [Theory]
    [InlineData("photo.jpg.{3050F4D8-98B5-11CF-BB82-00AA00BDCE0B}", "photo.jpg.{3050F4D8-98B5-11CF-BB82-00AA00BDCE0B}.download")]
    [InlineData("photo.{00021401-0000-0000-c000-000000000046}", "photo.{00021401-0000-0000-c000-000000000046}.download")]
    [InlineData("brief.{entwurf}", "brief.{entwurf}.download")]
    [InlineData("{plan}.txt", "{plan}.txt")]
    public void A_class_id_as_ending_is_defused(string sent, string expected) => Assert.Equal(expected, RemoteUploadName.Clean(sent, null));

    [Fact]
    public void Letters_written_in_two_parts_become_one()
    {
        var clean = RemoteUploadName.Clean("Gru\u0308ße.txt", null);
        Assert.Equal("Grüße.txt", clean);
        Assert.True(clean.IsNormalized(NormalizationForm.FormC));
        // Also when a character nobody sees stood between the two parts: else two files look the same in the folder.
        foreach (var unseen in new[] { "\u200D", "\u200B", "\uFEFF", "\u0001", "\u2028" })
        {
            clean = RemoteUploadName.Clean("Gru" + unseen + "\u0308ße.txt", null);
            Assert.Equal("Grüße.txt", clean);
            Assert.True(clean.IsNormalized(NormalizationForm.FormC));
        }
    }

    /// <summary>Thousands of accents in the wrong order take Windows time with the square of their number; 30,000 fit into one
    /// command and took up to 743 ms, while every other device waited to begin.</summary>
    [Fact]
    public void Endless_accents_take_no_time_and_the_ending_stays()
    {
        var watch = System.Diagnostics.Stopwatch.StartNew();
        for (var i = 0; i < 20; i++)
        {
            var name = RemoteUploadName.Clean("a" + string.Concat(Enumerable.Repeat("\u0301\u0316", 15_000)) + ".jpg", null);
            Assert.EndsWith(".jpg", name, StringComparison.Ordinal);
            Assert.InRange(name.Length, 5, RemoteUploadName.MaxLength);
        }
        Assert.InRange(watch.Elapsed, TimeSpan.Zero, TimeSpan.FromSeconds(1));
        // Only its end is looked at: the last part of a path, and never half a character.
        Assert.Equal("a.jpg", RemoteUploadName.Clean(new string('x', 5_000) + "/a.jpg", null));
        Assert.Equal(new string('é', RemoteUploadName.MaxLength - 4) + ".jpg", RemoteUploadName.Clean(new string('é', 5_000) + ".jpg", null));
        Assert.DoesNotContain(RemoteUploadName.Clean(string.Concat(Enumerable.Repeat("📷", 1_000)) + ".jpg", null), c => c == '\uFFFD');
        Assert.Equal((RemoteUploadName.MaxLength - 4) / 2, RemoteUploadName.Clean(string.Concat(Enumerable.Repeat("📷", 1_000)) + ".jpg", null).EnumerateRunes().Count(r => r.Value == 0x1F4F7));
    }

    [Fact]
    public void A_long_name_keeps_its_ending_and_no_half_character()
    {
        Assert.Equal(new string('a', 116) + ".jpg", RemoteUploadName.Clean(new string('a', 1000) + ".jpg", null));
        // The cut falls into an emoji: all of it goes.
        Assert.Equal(new string('a', 115) + ".jpg", RemoteUploadName.Clean(new string('a', 115) + "📷📷.jpg", null));
        // The cut leaves spaces and dots at the end of a name without ending.
        Assert.Equal(new string('a', 118), RemoteUploadName.Clean(new string('a', 118) + " . b c", null));
        // Cutting can make a reserved name, so that check comes last.
        Assert.Equal("_NUL", RemoteUploadName.Clean("NUL" + new string(' ', 200) + "x", null));
        // Whatever a frame can hold.
        Assert.InRange(RemoteUploadName.Clean(string.Concat(Enumerable.Repeat("\uD83D", 30000)) + new string('.', 30000), "a/b").Length, 1, 130);
    }

    /// <summary>The proof covers the name as the device reads it from the answer; anything a later step would change breaks it.</summary>
    [Theory]
    [InlineData("Grüße \"am See\" 📷.jpg")]
    [InlineData("C:\\a\\b.lnk")]
    [InlineData("http://example.com/a.jpg")]
    public void A_clean_name_stays_as_it_is(string sent)
    {
        var clean = RemoteUploadName.Clean(sent, null);
        Assert.Equal(-1, clean.AsSpan().IndexOfAny("\\/:*?\"<>|\n\r"));
        Assert.Equal(clean, Path.GetFileName(clean));
        Assert.Equal(clean, clean.TrimEnd(' ', '.'));
    }

    [Fact]
    public void A_name_that_is_taken_gets_a_number_and_in_the_end_digits()
    {
        var names = RemoteUploadName.Candidates("a.b.jpg").ToList();
        Assert.Equal(["a.b.jpg", "a.b (2).jpg", "a.b (3).jpg"], names.Take(3));
        Assert.Equal("a.b (999).jpg", names[998]);
        Assert.Equal(999 + 5, names.Count);
        Assert.All(names.Skip(999), name => Assert.Matches(@"^a\.b \(\d{8}\)\.jpg$", name));
        Assert.Equal(["b.lnk.download", "b.lnk (2).download"], RemoteUploadName.Candidates("b.lnk.download").Take(2));
        Assert.Equal([".htaccess", ".htaccess (2)"], RemoteUploadName.Candidates(".htaccess").Take(2));
        Assert.Equal(["Datei", "Datei (2)"], RemoteUploadName.Candidates("Datei").Take(2));
    }
}

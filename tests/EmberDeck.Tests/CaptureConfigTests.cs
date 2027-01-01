using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;

namespace EmberDeck.Tests;

/// <summary>capture.json: a damaged file means off, every value is checked, a profile never reaches it.</summary>
public sealed class CaptureConfigTests : IDisposable
{
    private static readonly DateTimeOffset Now = new(2026, 12, 28, 20, 14, 5, TimeSpan.Zero);
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-capture-config-").FullName;
    private string FilePath => Path.Combine(_folder, "capture.json");
    public void Dispose() => Directory.Delete(_folder, true);

    private const string Whole = """
    { "version": 1, "mode": "games", "lastMode": "games", "asked": true, "crashed": false, "clipScreen": "0123456789abcdef", "quality": "full", "sound": false, "copy": false,
      "shotFolder": "D:\\Bilder", "clipFolder": "D:\\Clips", "hotkeys": { "shot": "Ctrl+Alt+F9", "clip": "Ctrl+Alt+F10" }, "clipLength": 45, "areaHints": 3,
      "screens": { "0123456789abcdef": { "monitor": "one", "added": "2026-12-28T20:14:05Z" } }, "clipDevices": ["AAAAAAAAAAAAAAAAAAAAAA"],
      "encoder": { "card": "1002:73bf:31.0", "size": "2580x1080@60", "ok": true } }
    """;

    private CaptureChoices Read(string text) { File.WriteAllText(FilePath, text); return new CaptureConfig(FilePath).Current; }
    private CaptureChoices With(string field, JsonNode? value) { var json = JsonNode.Parse(Whole)!; json[field] = value; return Read(json.ToJsonString()); }

    private static void AssertDefaults(CaptureChoices c)
    {
        Assert.Equal((CaptureMode.Off, CaptureMode.Games, false, false), (c.Mode, c.LastMode, c.Asked, c.Crashed));
        Assert.Equal(("auto", CaptureQuality.Normal, true, true), (c.ClipScreen, c.Quality, c.Sound, c.Copy));
        Assert.Equal((null, null, new CaptureHotkeys(null, null), 0, null), (c.ShotFolder, c.ClipFolder, c.Hotkeys, c.AreaHints, c.Encoder));
        Assert.Null(c.ClipLength);
        Assert.Empty(c.Screens);
        Assert.Empty(c.ClipDevices);
    }

    [Fact]
    public void Without_a_file_clips_are_off_and_nothing_is_written()
    {
        AssertDefaults(new CaptureConfig(FilePath).Current);
        Assert.False(File.Exists(FilePath));
    }

    [Theory]
    [InlineData("")] [InlineData("{ \"mode\": \"always\", \"asked\": tr")] [InlineData("null")] [InlineData("[1]")] [InlineData("\"always\"")]
    public void A_damaged_file_means_off(string text)
    {
        AssertDefaults(Read(text));
        Assert.True(File.Exists(FilePath + ".broken"));
    }

    [Fact]
    public void A_whole_file_is_read_as_it_was_written()
    {
        var read = Read(Whole);
        Assert.Equal((CaptureMode.Games, true, "0123456789abcdef", CaptureQuality.Full, false, false), (read.Mode, read.Asked, read.ClipScreen, read.Quality, read.Sound, read.Copy));
        Assert.Equal((@"D:\Bilder", @"D:\Clips", 3), (read.ShotFolder, read.ClipFolder, read.AreaHints));
        Assert.Equal((new CaptureHotkeys("Ctrl+Alt+F9", "Ctrl+Alt+F10"), 45), (read.Hotkeys, read.ClipLength));
        Assert.Equal(new SavedScreen("one", Now), Assert.Single(read.Screens).Value);
        Assert.Equal(new EncoderCheck("1002:73bf:31.0", "2580x1080@60", true), read.Encoder);
        Assert.Equal(["AAAAAAAAAAAAAAAAAAAAAA"], read.ClipDevices);

        Assert.True(new CaptureConfig(FilePath).Update(c => c with { AreaHints = 4 }));
        var json = JsonNode.Parse(File.ReadAllText(FilePath))!;
        var expected = JsonNode.Parse(Whole)!; expected["areaHints"] = 4; expected["screens"]!["0123456789abcdef"]!["added"] = json["screens"]!["0123456789abcdef"]!["added"]!.DeepClone();
        Assert.True(JsonNode.DeepEquals(expected, json), json.ToJsonString());
    }

    public static TheoryData<string, string> Damaged => new()
    {
        { "mode", "\"later\"" }, { "mode", "2" }, { "lastMode", "\"off\"" }, { "asked", "\"yes\"" }, { "crashed", "1" }, { "clipScreen", "\"0123\"" }, { "clipScreen", "\"0123456789ABCDEF\"" },
        { "quality", "\"ultra\"" }, { "sound", "\"on\"" }, { "copy", "[]" }, { "shotFolder", "\"\\\\\\\\server\\\\share\"" }, { "clipFolder", "\"Clips\"" },
        { "clipFolder", "\"D:Clips\"" }, { "clipFolder", "\"\\\\\\\\?\\\\D:\\\\Clips\"" }, { "clipFolder", "7" }, { "hotkeys", "\"F9\"" }, { "clipLength", "4" }, { "clipLength", "301" }, { "clipLength", "\"45\"" }, { "clipLength", "45.5" }, { "areaHints", "-1" }, { "areaHints", "6000000000" },
        { "screens", "[]" }, { "encoder", "true" }, { "clipDevices", "\"AAAAAAAAAAAAAAAAAAAAAA\"" }, { "clipDevices", "[7]" }, { "clipDevices", "[\"../x\"]" },
    };

    [Theory]
    [MemberData(nameof(Damaged))]
    public void An_unknown_value_becomes_the_default_and_clips_are_off(string field, string value)
    {
        var read = With(field, JsonNode.Parse(value));
        Assert.Equal((CaptureMode.Off, false), (read.Mode, read.Asked)); // and asked again: the old yes was for other values
        var usual = new CaptureChoices();
        object? Of(CaptureChoices c) => field switch
        {
            "mode" => c.Mode, "lastMode" => c.LastMode, "asked" => c.Asked, "crashed" => c.Crashed, "clipScreen" => c.ClipScreen, "quality" => c.Quality, "sound" => c.Sound,
            "copy" => c.Copy, "shotFolder" => c.ShotFolder, "clipFolder" => c.ClipFolder, "hotkeys" => c.Hotkeys, "clipLength" => c.ClipLength, "areaHints" => c.AreaHints, "screens" => c.Screens.Count, "clipDevices" => c.ClipDevices.Count, _ => c.Encoder,
        };
        Assert.Equal(Of(usual), Of(read));
        // Only this value is lost.
        if (field != "quality") Assert.Equal(CaptureQuality.Full, read.Quality);
    }

    [Theory]
    [InlineData("""{ "mode": "always", "asked": true, "mode": "always" }""")]
    [InlineData("""{ "mode": "always", "asked": true, "hotkeys": { "shot": null, "shot": null } }""")]
    [InlineData("""{ "mode": "always", "asked": true, "screens": { "0123456789abcdef": {}, "0123456789abcdef": {} } }""")]
    public void The_same_field_twice_means_off_and_breaks_nothing(string text) => AssertDefaults(Read(text));

    [Fact]
    public void A_shortcut_that_is_none_is_dropped_alone()
    {
        var read = With("hotkeys", new JsonObject { ["shot"] = "A", ["clip"] = "Ctrl+Alt+F10" });
        Assert.Equal(new CaptureHotkeys(null, "Ctrl+Alt+F10"), read.Hotkeys);
    }

    [Fact]
    public void A_missing_field_is_no_damage()
    {
        var read = Read("""{ "version": 1, "mode": "always", "asked": true }""");
        Assert.Equal((CaptureMode.Always, true, CaptureQuality.Normal), (read.Mode, read.Asked, read.Quality));
    }

    [Fact]
    public void Nothing_is_kept_before_the_person_was_asked() => Assert.Equal(CaptureMode.Off, With("asked", false).Mode);

    [Fact]
    public void Switching_on_counts_as_asked_and_lifts_the_crash_and_off_remembers_what_was_on()
    {
        var on = new CaptureChoices { Crashed = true }.With(CaptureMode.Always);
        Assert.Equal((CaptureMode.Always, CaptureMode.Always, true, false), (on.Mode, on.LastMode, on.Asked, on.Crashed));
        var off = on.With(CaptureMode.Off);
        Assert.Equal((CaptureMode.Off, CaptureMode.Always, true), (off.Mode, off.LastMode, off.Asked));
        Assert.False(new CaptureChoices().With(CaptureMode.Off).Asked);
    }

    [Fact]
    public void A_change_is_checked_like_the_file()
    {
        var config = new CaptureConfig(FilePath);
        Assert.True(config.Update(c => c.With(CaptureMode.Games) with { ClipFolder = @"\\server\share", ClipScreen = "x", AreaHints = 99 }));
        Assert.Equal((CaptureMode.Games, null, "auto", 5), (config.Current.Mode, config.Current.ClipFolder, config.Current.ClipScreen, config.Current.AreaHints));
        Assert.Equal(CaptureMode.Games, new CaptureConfig(FilePath).Current.Mode);
    }

    [Fact]
    public void A_file_that_could_not_be_read_is_not_overwritten_with_defaults()
    {
        File.WriteAllText(FilePath, Whole);
        CaptureConfig config;
        using (new FileStream(FilePath, FileMode.Open, FileAccess.Read, FileShare.None))
        {
            config = new CaptureConfig(FilePath);
            Assert.Equal(CaptureMode.Off, config.Current.Mode);
            Assert.False(config.Update(c => c with { Sound = true }));
            Assert.True(config.Current.Sound); // stands for this run
        }
        Assert.True(config.Update(c => c with { AreaHints = 1 }));
        var kept = new CaptureConfig(FilePath).Current;
        Assert.Equal((1, @"D:\Clips", true, CaptureMode.Games), (kept.AreaHints, kept.ClipFolder, kept.Sound, kept.Mode)); // both changes on top of what the file says
        Assert.Single(kept.Screens);
    }

    /// <summary>The choices of a file that another program held while EmberDeck started.</summary>
    private CaptureConfig ReadWhileHeld(Action<CaptureConfig>? meanwhile = null)
    {
        File.WriteAllText(FilePath, Whole);
        using var held = new FileStream(FilePath, FileMode.Open, FileAccess.Read, FileShare.None);
        var config = new CaptureConfig(FilePath);
        meanwhile?.Invoke(config);
        return config;
    }

    [Fact]
    public void A_file_that_was_held_at_the_start_counts_as_soon_as_it_is_free()
    {
        var read = ReadWhileHeld().Current;
        Assert.Equal((CaptureMode.Games, @"D:\Clips", 1), (read.Mode, read.ClipFolder, read.Screens.Count));
    }

    [Fact]
    public void A_change_made_while_the_file_was_held_is_written_once_it_is_free()
    {
        var config = ReadWhileHeld(c => Assert.False(c.Update(now => now.With(CaptureMode.Off))));
        Assert.Equal((CaptureMode.Off, @"D:\Clips"), (config.Current.Mode, config.Current.ClipFolder));
        var written = new CaptureConfig(FilePath).Current;
        Assert.Equal((CaptureMode.Off, @"D:\Clips"), (written.Mode, written.ClipFolder));
    }

    [Fact]
    public void A_screen_keeps_its_key_when_the_file_was_held()
    {
        Assert.Equal("0123456789abcdef", ReadWhileHeld().ScreenKey(Panel("one"), [Panel("one")], Now));
        Assert.Equal(["0123456789abcdef"], new CaptureConfig(FilePath).Current.Screens.Keys);
    }

    [Fact]
    public void No_key_is_made_up_while_nobody_knows_the_old_ones()
    {
        var config = ReadWhileHeld(c =>
        {
            Assert.Equal(CaptureError.Failed, Assert.Throws<CaptureException>(() => c.ScreenKey(Panel("one"), [Panel("one")], Now)).Error);
            Assert.Equal(0, c.Prune(_ => false, Now.AddDays(9)));
        });
        Assert.Equal(["0123456789abcdef"], config.Current.Screens.Keys);
    }

    [Fact]
    public void Unused_screens_go_also_after_the_file_was_held()
    {
        var config = ReadWhileHeld(c => c.Update(now => now with { ClipScreen = "auto" }));
        Assert.Equal(1, config.Prune(_ => false, Now.AddDays(9)));
    }

    [Theory]
    [InlineData("D:/Clips/Games", @"D:\Clips\Games")] [InlineData(@"D:\Clips\..\Games", @"D:\Games")]
    public void The_same_folder_written_another_way_is_kept(string written, string folder)
    {
        var read = With("clipFolder", written);
        Assert.Equal((folder, CaptureMode.Games), (read.ClipFolder, read.Mode)); // no damage
        var config = new CaptureConfig(FilePath);
        config.Update(c => c with { ShotFolder = written });
        Assert.Equal(folder, config.Current.ShotFolder);
    }

    [Fact]
    public void A_profile_changes_nothing_here()
    {
        File.WriteAllText(FilePath, Whole);
        var before = File.ReadAllBytes(FilePath);
        new ProfileStore(_folder).Save("""
        { "version": 1, "layouts": { "standard": [ { "id": "p", "name": "x", "widgets": [ { "id": "w", "kind": "capture", "config": { "captureKeys": ["clip:300"], "mode": "always", "microphone": true } } ] } ] },
          "settings": { "capture": { "mode": "always", "microphone": true, "clipFolder": "D:\\Elsewhere" }, "mode": "always", "clipFolder": "D:\\Elsewhere" } }
        """);
        Assert.Equal(before, File.ReadAllBytes(FilePath));
        Assert.Equal(@"D:\Clips", new CaptureConfig(FilePath).Current.ClipFolder);
    }

    private static MonitorInfo Panel(string id) => new(id, @"\\.\DISPLAY1", true, 0, 0, 1920, 1080);

    [Fact]
    public void A_screen_keeps_its_key_also_on_another_port()
    {
        var config = new CaptureConfig(FilePath);
        MonitorInfo here = Panel(@"\\?\DISPLAY#AAA0001#5&1#{x}"), moved = Panel(@"\\?\DISPLAY#AAA0001#5&2#{x}"), other = Panel(@"\\?\DISPLAY#BBB0002#5&3#{x}");
        var key = config.ScreenKey(here, [here, other], Now);
        Assert.Matches("^[0-9a-f]{16}$", key);
        Assert.Equal(key, config.ScreenKey(here, [here, other], Now));
        Assert.Equal(key, config.ScreenKey(moved, [moved, other], Now));
        Assert.NotEqual(key, config.ScreenKey(other, [moved, other], Now));
        Assert.Equal(2, new CaptureConfig(FilePath).Current.Screens.Count);
    }

    [Fact]
    public void At_most_32_screens_the_oldest_goes()
    {
        var config = new CaptureConfig(FilePath);
        var keys = Enumerable.Range(0, 33).Select(i => { var m = Panel($@"\\?\DISPLAY#M{i:000}#1#{{x}}"); return config.ScreenKey(m, [m], Now.AddMinutes(i)); }).ToArray();
        Assert.Equal(CaptureConfig.MaxScreens, config.Current.Screens.Count);
        Assert.DoesNotContain(keys[0], config.Current.Screens.Keys);
        Assert.Contains(keys[32], config.Current.Screens.Keys);
    }

    [Fact]
    public void Unused_screens_go_after_a_day_but_never_the_one_for_clips()
    {
        var config = new CaptureConfig(FilePath);
        string Add(string model, DateTimeOffset at) { var m = Panel($@"\\?\DISPLAY#{model}#1#{{x}}"); return config.ScreenKey(m, [m], at); }
        string old = Add("OLD", Now.AddHours(-25)), used = Add("USED", Now.AddHours(-25)), clips = Add("CLIPS", Now.AddHours(-25)), fresh = Add("NEW", Now.AddHours(-23));
        config.Update(c => c with { ClipScreen = clips });
        Assert.Equal(1, config.Prune(key => key == used, Now));
        Assert.Equal(new[] { used, clips, fresh }.Order(), config.Current.Screens.Keys.Order());
        Assert.DoesNotContain(old, config.Current.Screens.Keys);
    }
}

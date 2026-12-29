using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using EmberDeck.Services.Capture;
using EmberDeck.Services.Steps;

namespace EmberDeck.Tests;

/// <summary>What the interface may ask of captures (capture-design 10.2): only ids and fixed words, never a path; an unknown field is
/// refused; a copy that a program drives opens nothing. No dialog, no shortcut and no program: all fakes.</summary>
public sealed class CaptureCommandsTests : IAsyncLifetime
{
    private static readonly MonitorInfo Left = new(@"\\?\DISPLAY#AAA1111#1#{x}", @"\\.\DISPLAY1", true, 0, 0, 2560, 1440), Right = new(@"\\?\DISPLAY#BBB2222#2#{x}", @"\\.\DISPLAY2", false, 2560, 0, 1920, 1080);
    private readonly CaptureFolders _folders = new();
    private readonly FakeShell _shell = new();
    private readonly FakeEngine _engine = new();
    private readonly FakeClock _clock = new();
    private readonly CaptureConfig _config;
    private readonly CaptureFiles _files;
    private readonly CaptureLibrary _library;
    private readonly List<CaptureHotkeys> _asked = [];
    private CaptureWorld _world = null!;
    private CaptureService _service = null!;
    private CaptureCommands _commands = null!;
    private long? _free = 1L << 40;
    /// <summary>What the person chooses in Windows' dialog.</summary>
    private string? _picked;
    private int _dialogs, _changes;
    private bool _remote;

    public CaptureCommandsTests()
    {
        _config = new CaptureConfig(Path.Combine(_folders.Data, "capture.json"));
        _files = new CaptureFiles(_ => _free, _ => _folders.Pictures, () => []);
        _library = new CaptureLibrary(_shell, _folders.Data, _ => true);
        Start(testCopy: false);
    }
    private void Start(bool testCopy)
    {
        _world = new CaptureWorld(() => SessionPresence.Unlocked, testCopy, () => null, () => _remote, 32L << 30);
        _world.Screens([Left, Right]);
        _service = new CaptureService(_engine, _config, _files, _library, _shell, _world, _clock);
        _commands = new CaptureCommands(_service, _library, _config, _files, _world, _shell, () => { _dialogs++; return _picked; }, keys => { _asked.Add(keys); return new CaptureHotkeyStatus(keys.Shot == null ? null : keys.Shot == "Ctrl+Alt+F8" ? "belegt" : "ok"); },
            () => { _changes++; _service.ProfileChanged(null); });
    }
    public Task InitializeAsync() => Task.CompletedTask;
    public async Task DisposeAsync() { await _service.DisposeAsync(); _folders.Dispose(); }

    private static JsonNode Args(object fields) => JsonSerializer.SerializeToNode(fields, JsonOptions.Default)!;
    private static JsonNode Json(object? answer) => JsonSerializer.SerializeToNode(answer, JsonOptions.Default)!;
    private async Task<string> Taken() { var result = await _service.ShotAsync("screen:main", CaptureOrigin.Card); Assert.Null(result.Error); return result.Id!; }

    [Fact]
    public async Task A_shot_answers_at_once_and_the_state_says_the_rest()
    {
        Assert.Equal(true, _commands.Shot(Args(new { key = "screen:main" })));
        Assert.Equal(true, _commands.Shot(Args(new { })));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.Equal(2, _library.Count);
        foreach (var key in new[] { "area", "clip:30", "screen:", @"C:\a.png", "screen:0123456789ABCDEF" }) Assert.Throws<InvalidDataException>(() => _commands.Shot(Args(new { key })));
    }

    /// <summary>The person has said yes, and a key for clips is set, so 30 seconds are needed.</summary>
    private async Task Keep()
    {
        _config.Update(c => c with { Hotkeys = c.Hotkeys with { Clip = "Ctrl+Alt+F10" } });
        Assert.Equal(true, await _commands.ReplayAsync(Args(new { mode = "always" })));
        for (var i = 0; i < 500 && _service.Clips.State != ReplayState.Running; i++) await Task.Delay(10);
        Assert.Equal(ReplayState.Running, _service.Clips.State);
    }

    [Fact]
    public async Task Only_the_answer_switches_clips_on_and_a_tap_saves_them()
    {
        Assert.Equal((CaptureMode.Off, false), (_config.Current.Mode, _config.Current.Asked));
        await Keep();
        Assert.Equal((CaptureMode.Always, true, 1), (_config.Current.Mode, _config.Current.Asked, _changes));
        Assert.Equal(true, _commands.Clip(Args(new { seconds = 15 })));
        Assert.Equal(true, _commands.Clip(Args(new { })));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.Equal([15d, 30d], _library.List().Select(i => i.Seconds!.Value).Order());
        Assert.Equal(true, _commands.Clip(Args(new { seconds = 23 })));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        Assert.Equal(23d, _library.List()[0].Seconds);
        foreach (var seconds in new[] { 0, 4, 301, 600, -30 }) Assert.Throws<InvalidDataException>(() => _commands.Clip(Args(new { seconds })));
        Assert.Throws<InvalidDataException>(() => _commands.Clip(Args(new { path = "a" })));

        await _commands.ReplayAsync(Args(new { mode = "games" }));
        await _commands.ReplayAsync(Args(new { mode = "off" }));
        Assert.Equal((CaptureMode.Off, ReplayState.Off), (_config.Current.Mode, _service.Clips.State));
        await _commands.ReplayAsync(Args(new { mode = "last" }));
        Assert.Equal(CaptureMode.Games, _config.Current.Mode);
        foreach (var mode in new[] { "on", "Always", "", "0" }) await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ReplayAsync(Args(new { mode })));
        Assert.Equal(CaptureMode.Games, _config.Current.Mode);
    }

    [Fact]
    public async Task Quality_sound_and_screen_of_clips_change_one_by_one()
    {
        var settings = Json(await _commands.ConfigureAsync(Args(new { quality = "full" })));
        Assert.Equal(("full", true, "auto"), ((string?)settings["quality"], (bool)settings["sound"]!, (string?)settings["clipScreen"]));
        settings = Json(await _commands.ConfigureAsync(Args(new { sound = false })));
        Assert.Equal(("full", false), ((string?)settings["quality"], (bool)settings["sound"]!));
        // A screen only by the key this PC gave it.
        await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(new { clipScreen = "0123456789abcdef" })));
        await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(new { clipScreen = Right.Id })));
        var key = (string)Json(await _commands.ScreenAsync(Args(new { monitorId = Right.Id })))["key"]!;
        Assert.Equal(key, (string?)Json(await _commands.ConfigureAsync(Args(new { clipScreen = key })))["clipScreen"]);
        Assert.Equal("auto", (string?)Json(await _commands.ConfigureAsync(Args(new { clipScreen = "auto" })))["clipScreen"]);
        await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(new { quality = "huge" })));
        Assert.Empty(_asked); // no key was registered anew
    }

    [Fact]
    public async Task The_two_keys_change_one_by_one()
    {
        await _commands.ConfigureAsync(Args(new { hotkeys = new { shot = "Ctrl+Alt+F9" } }));
        await _commands.ConfigureAsync(Args(new { hotkeys = new { clip = "Ctrl+Alt+F10" } }));
        Assert.Equal(new CaptureHotkeys("Ctrl+Alt+F9", "Ctrl+Alt+F10"), _config.Current.Hotkeys);
        await _commands.ConfigureAsync(Args(new { hotkeys = new { shot = (string?)null } }));
        Assert.Equal(new CaptureHotkeys(null, "Ctrl+Alt+F10"), _config.Current.Hotkeys);
        await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(new { hotkeys = new { clip = "C" } })));
    }

    /// <summary>How much the keyboard shortcut saves: everything that is kept, or a length of its own, which then has to be kept.</summary>
    [Fact]
    public async Task The_shortcut_for_clips_can_have_a_length_of_its_own()
    {
        Assert.Null(Json(_commands.Settings())["clipLength"]);
        Assert.Equal(45, (int?)Json(await _commands.ConfigureAsync(Args(new { clipLength = 45 })))["clipLength"]);
        Assert.Equal(30, (int)Json(_commands.Settings())["seconds"]!); // without a key nothing needs them
        await Keep();
        Assert.Equal(45, (int)Json(_commands.Settings())["seconds"]!);
        Assert.Equal(("clip:45", 45d), (await _service.ClipAsync(null, CaptureOrigin.Key)) is var saved ? (saved.Key, saved.Seconds!.Value) : default);
        // Only the keyboard: a shortcut's step without a length still takes everything.
        Assert.Equal("clip:45", (await _service.ClipAsync(null, CaptureOrigin.Step)).Key);
        foreach (var wrong in new object[] { 4, 301, 45.5, "45", true }) await Assert.ThrowsAnyAsync<Exception>(() => _commands.ConfigureAsync(Args(new { clipLength = wrong })));
        Assert.Equal(45, _config.Current.ClipLength);
        // Naming other settings leaves it; null means everything that is kept again.
        await _commands.ConfigureAsync(Args(new { copy = false }));
        Assert.Equal(45, _config.Current.ClipLength);
        Assert.Null(Json(await _commands.ConfigureAsync(Args(new { clipLength = (int?)null })))["clipLength"]);
        Assert.Null(_config.Current.ClipLength);
    }

    [Fact]
    public async Task No_command_takes_a_path_or_a_field_it_does_not_know()
    {
        const string path = @"C:\Users\<user>\Pictures\a.png";
        var id = await Taken();
        InvalidDataException Refused(Action act) => Assert.Throws<InvalidDataException>(act);
        async Task<InvalidDataException> RefusedLater(Func<Task> act) => await Assert.ThrowsAsync<InvalidDataException>(act);
        Assert.Equal("Ungültige Anfrage: path", Refused(() => _commands.Shot(Args(new { path }))).Message);
        await RefusedLater(() => _commands.OpenAsync(Args(new { id, how = "open", path })));
        await RefusedLater(() => _commands.OpenAsync(Args(new { id, how = path })));
        await RefusedLater(() => _commands.CopyAsync(Args(new { id, path })));
        await RefusedLater(() => _commands.DeleteAsync(Args(new { id, path })));
        await RefusedLater(() => _commands.FolderAsync(Args(new { kind = "shot", path })));
        await RefusedLater(() => _commands.FolderAsync(Args(new { kind = path })));
        await RefusedLater(() => _commands.FolderAsync(Args(new { kind = "area" })));
        await RefusedLater(() => _commands.OpenFolderAsync(Args(new { kind = "shot", folder = path })));
        await RefusedLater(() => _commands.ConfigureAsync(Args(new { shotFolder = path })));
        await RefusedLater(() => _commands.ConfigureAsync(Args(new { hotkeys = new { shot = path } })));
        await RefusedLater(() => _commands.ScreenAsync(Args(new { monitorId = path })));
        // An id nobody gave out opens, copies and deletes nothing.
        foreach (var foreign in new[] { path, "../a", new string('0', 32) })
        {
            Assert.Equal(CaptureError.Gone, (await Assert.ThrowsAsync<CaptureException>(() => _commands.OpenAsync(Args(new { id = foreign, how = "open" })))).Error);
            Assert.Equal(CaptureError.Gone, (await Assert.ThrowsAsync<CaptureException>(() => _commands.CopyAsync(Args(new { id = foreign })))).Error);
            Assert.Equal(CaptureError.Gone, (await Assert.ThrowsAsync<CaptureException>(() => _commands.DeleteAsync(Args(new { id = foreign, permanent = true })))).Error);
        }
        Assert.Equal((0, 1, 0), (_dialogs, _library.Count, _changes));
    }

    [Fact]
    public async Task What_the_person_does_with_a_capture_goes_by_its_id()
    {
        var id = await Taken();
        _shell.Did.Clear();
        var list = Json(await _commands.ListAsync());
        Assert.Equal(id, (string?)Assert.Single(list["items"]!.AsArray())!["id"]);
        Assert.DoesNotContain("Screenshot", list.ToJsonString());
        await _commands.OpenAsync(Args(new { id, how = "open" }));
        await _commands.OpenAsync(Args(new { id, how = "folder" }));
        Assert.True(await _commands.CopyAsync(Args(new { id })));
        _shell.ClipboardFree = false;
        Assert.False(await _commands.CopyAsync(Args(new { id })));
        _shell.BinTakesIt = false;
        Assert.False(await _commands.DeleteAsync(Args(new { id })));
        Assert.True(await _commands.DeleteAsync(Args(new { id, permanent = true })));
        Assert.Equal(["open Screenshot 2026-12-28 20-14-05.png", "reveal Screenshot 2026-12-28 20-14-05.png", "picture"], _shell.Did);
        Assert.Equal(0, _library.Count);
    }

    [Fact]
    public async Task Another_folder_is_tried_kept_and_saves_what_waits()
    {
        _free = 0;
        Assert.Equal(CaptureError.Full, (await _service.ShotAsync("screen:main", CaptureOrigin.Card)).Error);
        Assert.False(await _commands.RetryAsync());
        // Cancelled: nothing changes.
        Assert.Null(await _commands.FolderAsync(Args(new { kind = "shot" })));
        Assert.Null(_config.Current.ShotFolder);

        _free = 1L << 40;
        _picked = Directory.CreateDirectory(Path.Combine(_folders.Root, "Own")).FullName;
        var settings = Json(await _commands.FolderAsync(Args(new { kind = "shot" })));
        Assert.Equal((true, true), ((bool)settings["shotFolder"]!["own"]!, (bool)settings["shotFolder"]!["ok"]!));
        Assert.EndsWith("Own", (string)settings["shotFolder"]!["label"]!);
        Assert.Equal(["Screenshot 2026-12-28 20-14-05.png"], Directory.GetFiles(_picked).Select(Path.GetFileName));
        Assert.Null(_service.State()["waiting"]);

        settings = Json(await _commands.FolderAsync(Args(new { kind = "shot", reset = true })));
        Assert.False((bool)settings["shotFolder"]!["own"]!);
        Assert.Equal(2, _dialogs); // going back asks nothing
        Assert.Single(Directory.GetFiles(_picked)); // and moves no file
    }

    [Fact]
    public async Task A_folder_nobody_can_save_in_is_not_taken_and_says_why()
    {
        var own = Directory.CreateDirectory(Path.Combine(_folders.Root, "Own")).FullName;
        _picked = own;
        await _commands.FolderAsync(Args(new { kind = "shot" }));
        _picked = Path.Combine(_folders.Root, "Gone");
        Assert.Equal("Dieser Ordner ist nicht erreichbar. Nimm einen anderen.", (await Assert.ThrowsAsync<InvalidDataException>(() => _commands.FolderAsync(Args(new { kind = "shot" })))).Message);
        _picked = @"\\server\share";
        await Assert.ThrowsAsync<InvalidDataException>(() => _commands.FolderAsync(Args(new { kind = "shot" })));
        Assert.Equal(own, _config.Current.ShotFolder);
        Assert.Equal("Windows lässt EmberDeck hier nicht speichern. Nimm einen anderen Ordner oder erlaube EmberDeck in der Windows-Sicherheit.", CaptureCommands.FolderProblem(CaptureError.Refused));
    }

    [Fact]
    public async Task A_folder_is_opened_and_ours_is_made_for_it()
    {
        await _commands.OpenFolderAsync(Args(new { kind = "shot" }));
        Assert.Equal(["folder EmberDeck"], _shell.Did);
        Assert.True(Directory.Exists(Path.Combine(_folders.Pictures, "EmberDeck")));
        _config.Update(c => c with { ShotFolder = Path.Combine(_folders.Root, "Gone") });
        Assert.Equal(CaptureError.Gone, (await Assert.ThrowsAsync<CaptureException>(() => _commands.OpenFolderAsync(Args(new { kind = "shot" })))).Error);
        Assert.False(Directory.Exists(Path.Combine(_folders.Root, "Gone"))); // the person's own is never made
    }

    [Fact]
    public async Task Settings_change_one_by_one_and_say_what_windows_said()
    {
        var settings = Json(_commands.Settings());
        Assert.Equal((true, "Bilder › EmberDeck"), ((bool)settings["copy"]!, Loc.English ? "Bilder › EmberDeck" : (string?)settings["shotFolder"]!["label"]));
        Assert.Equal(["mode", "clipScreen", "quality", "used", "sound", "copy", "seconds", "megabytes", "memory", "shotFolder", "clipFolder", "hotkeys", "hotkeyStatus", "clipLength"], settings.AsObject().Select(p => p.Key));
        Assert.Equal(["small", "normal", "full"], settings["megabytes"]!.AsObject().Select(p => p.Key));

        Assert.False((bool)Json(await _commands.ConfigureAsync(Args(new { copy = false })))["copy"]!);
        settings = Json(await _commands.ConfigureAsync(Args(new { hotkeys = new { shot = "Ctrl+Alt+F9" } })));
        Assert.Equal(("Ctrl+Alt+F9", "ok", false), ((string?)settings["hotkeys"]!["shot"], (string?)settings["hotkeyStatus"]!["shot"], (bool)settings["copy"]!));
        Assert.Equal("belegt", (string?)Json(await _commands.ConfigureAsync(Args(new { hotkeys = new { shot = "Ctrl+Alt+F8" } })))["hotkeyStatus"]!["shot"]);
        settings = Json(await _commands.ConfigureAsync(Args(new { hotkeys = new { shot = (string?)null } })));
        Assert.Null(settings["hotkeys"]!["shot"]); Assert.Null(settings["hotkeyStatus"]!["shot"]);
        Assert.Equal(["Ctrl+Alt+F9", "Ctrl+Alt+F8", null], _asked.Select(k => k.Shot)); // copying registers nothing anew
        Assert.Equal(4, _changes);
        // The start registers what was kept.
        _config.Update(c => c with { Hotkeys = new("Ctrl+Alt+F9", null) });
        _commands.RegisterKeys();
        Assert.Equal("ok", (string?)Json(_commands.Settings())["hotkeyStatus"]!["shot"]);
        // Whether seconds are kept has a command of its own, and there is no microphone yet.
        foreach (var later in new object[] { new { mode = "always" }, new { microphone = true }, new { asked = true }, new { crashed = false } }) await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(later)));
        Assert.Equal(CaptureMode.Off, _config.Current.Mode);
    }

    [Fact]
    public async Task A_choice_that_could_not_be_written_is_said()
    {
        using var held = new FileStream(Path.Combine(_folders.Data, "capture.json"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        Assert.Equal("Das gilt nur bis zum nächsten Start: EmberDeck konnte die Einstellung nicht speichern.", (await Assert.ThrowsAsync<InvalidDataException>(() => _commands.ConfigureAsync(Args(new { copy = false })))).Message);
        Assert.False(_config.Current.Copy);
    }

    [Fact]
    public async Task A_screen_gets_its_key_once_and_the_state_says_it()
    {
        var before = _service.Version;
        var key = (string)Json(await _commands.ScreenAsync(Args(new { monitorId = Right.Id })))["key"]!;
        Assert.Matches("^[0-9a-f]{16}$", key);
        Assert.True(_service.Version > before);
        Assert.Equal(key, (string?)_service.State()["screens"]!.AsArray().Single(s => (string?)s!["monitor"] == Right.Id)!["key"]);
        Assert.Equal(key, (string)Json(await _commands.ScreenAsync(Args(new { monitorId = Right.Id })))["key"]!);
    }

    [Fact]
    public async Task A_copy_that_a_program_drives_captures_and_opens_nothing()
    {
        await _service.DisposeAsync();
        Start(testCopy: true);
        _picked = _folders.Pictures;
        Assert.Equal(true, _commands.Shot(Args(new { })));
        Assert.True(await _service.IdleAsync(TimeSpan.FromSeconds(10)));
        await Assert.ThrowsAsync<CaptureException>(() => _commands.FolderAsync(Args(new { kind = "shot" })));
        await Assert.ThrowsAsync<CaptureException>(() => _commands.OpenFolderAsync(Args(new { kind = "shot" })));
        _config.Update(c => c with { Hotkeys = new("Ctrl+Alt+F9", null) });
        _commands.RegisterKeys();
        await Assert.ThrowsAsync<CaptureException>(() => _commands.ConfigureAsync(Args(new { hotkeys = new { shot = "Ctrl+Alt+F9" } })));
        Assert.Equal((0, 0, 0), (_dialogs, _engine.Asked.Count, _asked.Count));
        Assert.Empty(_shell.Did);
    }

    /// <summary>A shortcut takes the screen that was chosen for it, whichever window is in front; one that is not there is said, never replaced.</summary>
    [Fact]
    public async Task A_shortcut_takes_the_screen_chosen_for_it()
    {
        var step = new CaptureStep(_service, _world);
        await step.CaptureAsync("screenshot", "screen:main", null, StepOrigin.Panel, CancellationToken.None);
        Assert.Equal([Left.Id], _engine.Asked);
        var right = Json(await _commands.ScreenAsync(Args(new { monitorId = Right.Id })))["key"]!.GetValue<string>();
        await step.CaptureAsync("screenshot", "screen:" + right, null, StepOrigin.Panel, CancellationToken.None);
        Assert.Equal([Left.Id, Right.Id], _engine.Asked);
        Assert.Equal(CaptureError.NoScreen, (await Assert.ThrowsAsync<CaptureException>(() => step.CaptureAsync("screenshot", "screen:0123456789abcdef", null, StepOrigin.Panel, CancellationToken.None))).Error);
        Assert.Equal(2, _engine.Asked.Count);
    }
    /// <summary>The step "capture" of a shortcut: from the PC like the keyboard shortcut, from a device without the PC's clipboard.</summary>
    [Fact]
    public async Task A_shortcut_takes_a_screenshot_and_waits_for_the_file()
    {
        var step = new CaptureStep(_service, _world);
        Assert.Null(step.Unavailable("screenshot", StepOrigin.Panel));
        await step.CaptureAsync("screenshot", null, null, StepOrigin.Panel, CancellationToken.None);
        Assert.Equal((1, 1), (_library.Count, _shell.Did.Count(did => did == "picture")));
        await step.CaptureAsync("screenshot", null, null, StepOrigin.Device, CancellationToken.None);
        Assert.Equal((2, 1), (_library.Count, _shell.Did.Count(did => did == "picture")));

        // The last seconds: a shortcut never switches them on, it says that they are off.
        Assert.Equal(CaptureStep.Off, step.Unavailable("replay", StepOrigin.Panel));
        await Assert.ThrowsAsync<InvalidOperationException>(() => step.CaptureAsync("replay", null, null, StepOrigin.Panel, CancellationToken.None));
        Assert.Equal(CaptureMode.Off, _config.Current.Mode);
        await Keep();
        Assert.Null(step.Unavailable("replay", StepOrigin.Panel));
        await step.CaptureAsync("replay", null, null, StepOrigin.Device, CancellationToken.None);
        Assert.Equal((3, CaptureKind.Clip, 30d), (_library.Count, _library.List()[0].Kind, _library.List()[0].Seconds));
        await step.CaptureAsync("replay", null, 12, StepOrigin.Panel, CancellationToken.None);
        Assert.Equal((4, 12d), (_library.Count, _library.List()[0].Seconds));
        await _commands.ReplayAsync(Args(new { mode = "games" }));
        Assert.Null(step.Unavailable("replay", StepOrigin.Panel)); // what is there can still be saved for a minute
        _clock.Forward(TimeSpan.FromSeconds(61));
        Assert.Equal((CaptureStep.NoGame, CaptureStep.Paused), (step.Unavailable("replay", StepOrigin.Panel), step.Unavailable("replay", StepOrigin.Device))); // a device does not learn whether a game runs
        Assert.Equal(StepTable.NotThereYet, step.Unavailable("something newer", StepOrigin.Panel));
        _free = 0;
        Assert.Equal(CaptureError.Full, (await Assert.ThrowsAsync<CaptureException>(() => step.CaptureAsync("screenshot", null, null, StepOrigin.Panel, CancellationToken.None))).Error);
        _remote = true;
        Assert.Equal((CaptureStep.NotRemote, CaptureStep.NoClipsRemote), (step.Unavailable("screenshot", StepOrigin.Panel), step.Unavailable("replay", StepOrigin.Panel)));
        Assert.Equal(4, _library.Count);
    }

    [Theory]
    [InlineData(CaptureError.Gone, "Die Aufnahme ist gerade nicht erreichbar.")] [InlineData(CaptureError.Refused, "Windows lässt das gerade nicht zu.")]
    [InlineData(CaptureError.Full, "Das Laufwerk ist voll.")] [InlineData(CaptureError.Failed, "Das hat nicht geklappt.")]
    internal void A_failure_reaches_the_person_as_a_sentence(CaptureError error, string sentence) => Assert.Equal(sentence, CommandErrors.Describe(new CaptureException(error), "capture.open"));
}

using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Saving and getting back: profile file, previous version, daily backups, profile list and notifications.</summary>
public sealed class PersistenceTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "EmberDeck.PersistenceTests." + Guid.NewGuid().ToString("N"));
    private const string Minimal = """{"version":1,"layouts":{},"settings":{"accent":"#ffb47a"},"shortcuts":[]}""";
    public PersistenceTests() => Directory.CreateDirectory(_dir);
    public void Dispose()
    {
        foreach (var file in Directory.EnumerateFiles(_dir, "*", SearchOption.AllDirectories)) File.SetAttributes(file, FileAttributes.Normal);
        Directory.Delete(_dir, true);
    }
    private string P(params string[] parts) => Path.Combine([_dir, .. parts]);

    [Fact]
    public void Falling_back_to_the_previous_version_is_reported_and_keeps_the_failed_file()
    {
        // A profile from a newer version (version 2) next to an older previous version.
        File.WriteAllText(P("profile.json"), """{"version":2,"layouts":{}}""");
        File.WriteAllText(P("profile.backup.json"), Minimal);
        var store = new ProfileStore(_dir);
        Assert.NotNull(store.Read());
        Assert.Null(store.Unreadable);
        Assert.NotNull(store.RecoveredFrom);
        var kept = Assert.Single(Directory.GetFiles(_dir, "profile.unreadable-*.json"));
        Assert.Contains("\"version\":2", File.ReadAllText(kept));
        // Two saves later the newer file would be gone from profile.json and profile.backup.json; the kept copy stays.
        store.Save(Minimal); store.Save(Minimal);
        Assert.True(File.Exists(kept));
    }

    [Fact]
    public void A_readable_profile_is_no_fall_back()
    {
        File.WriteAllText(P("profile.json"), Minimal);
        var store = new ProfileStore(_dir);
        Assert.NotNull(store.Read());
        Assert.Null(store.RecoveredFrom);
        Assert.Empty(Directory.GetFiles(_dir, "profile.unreadable-*.json"));
    }

    [Fact]
    public void Preserving_twice_in_one_second_gives_two_files()
    {
        File.WriteAllText(P("profile.json"), "{ broken");
        var store = new ProfileStore(_dir);
        var first = store.Preserve(); var second = store.Preserve();
        Assert.NotEqual(first, second);
        Assert.Equal(2, Directory.GetFiles(_dir, "profile.unreadable-*.json").Length);
    }

    [Fact]
    public void Save_writes_the_whole_file_keeps_the_previous_version_and_stamps_the_version()
    {
        var store = new ProfileStore(_dir);
        store.Save(Minimal);
        store.Save(Minimal.Replace("#ffb47a", "#000000"));
        Assert.False(File.Exists(P("profile.json.tmp")));
        Assert.Equal("#000000", JsonNode.Parse(File.ReadAllText(P("profile.json")))!["settings"]!["accent"]!.GetValue<string>());
        Assert.Equal("#ffb47a", JsonNode.Parse(File.ReadAllText(P("profile.backup.json")))!["settings"]!["accent"]!.GetValue<string>());
        Assert.Equal(AppInfo.Version, JsonNode.Parse(File.ReadAllText(P("profile.json")))!["settings"]!["savedBy"]!.GetValue<string>());
    }

    /// <summary>Windows does not swap a file somebody else has open, not even one that is shared with everybody, when it is the
    /// previous version. EmberDeck itself reads both to learn what the profile starts (RemoteFolderSources), scanners and backup
    /// programs do, too. That takes milliseconds; "Nicht gespeichert" would stand there for 30 seconds, and at the end the last
    /// change would be lost.</summary>
    [Theory]
    [InlineData("profile.json", FileShare.ReadWrite | FileShare.Delete)]
    [InlineData("profile.backup.json", FileShare.ReadWrite | FileShare.Delete)]
    [InlineData("profile.json", FileShare.Read)]
    [InlineData("profile.backup.json", FileShare.Read)]
    public void Saving_waits_a_moment_for_whoever_reads_the_profile(string name, FileShare share)
    {
        FileStream? reader = null;
        var pauses = 0;
        var store = new ProfileStore(_dir) { Pause = _ => { if (++pauses == 3) reader!.Dispose(); } };
        store.Save(Minimal);
        store.Save(Minimal);
        Assert.Equal(0, pauses);
        using (reader = new FileStream(P(name), FileMode.Open, FileAccess.Read, share)) store.Save(Minimal.Replace("#ffb47a", "#000000"));
        // Windows swaps the profile itself while somebody reads it who shares it with everybody; else it has to wait.
        Assert.Equal(name == "profile.json" && share.HasFlag(FileShare.Delete) ? 0 : 3, pauses);
        Assert.Contains("#000000", File.ReadAllText(P("profile.json")), StringComparison.Ordinal);
        Assert.Contains("#ffb47a", File.ReadAllText(P("profile.backup.json")), StringComparison.Ordinal);
        Assert.False(File.Exists(P("profile.json.tmp")));
    }

    [Fact]
    public void Saving_gives_up_when_the_profile_stays_held_and_keeps_the_old_state()
    {
        var waited = 0;
        var store = new ProfileStore(_dir) { Pause = ms => waited += ms };
        store.Save(Minimal);
        store.Save(Minimal);
        using (new FileStream(P("profile.backup.json"), FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            Assert.ThrowsAny<IOException>(() => store.Save(Minimal.Replace("#ffb47a", "#000000")));
            // The interface waits for this.
            Assert.InRange(waited, 1, 500);
        }
        Assert.Contains("#ffb47a", File.ReadAllText(P("profile.json")), StringComparison.Ordinal);
        store.Save(Minimal.Replace("#ffb47a", "#000000"));
        Assert.Contains("#000000", File.ReadAllText(P("profile.json")), StringComparison.Ordinal);
    }

    [Fact]
    public void A_profile_saved_just_under_the_limit_can_be_read_again()
    {
        // Many small elements: compact about 1 MB, indented on disk (one line per element) well over 2 MB.
        var many = string.Join(",", Enumerable.Repeat("1", 500_000));
        var json = Minimal.Replace("\"shortcuts\":[]", $"\"shortcuts\":[],\"extra\":[{many}]");
        Assert.True(Encoding.UTF8.GetByteCount(json) < ProfileStore.MaxSaveBytes);
        var store = new ProfileStore(_dir);
        store.Save(json);
        Assert.True(new FileInfo(P("profile.json")).Length > ProfileStore.MaxSaveBytes);
        Assert.NotNull(store.Read());
        Assert.Null(store.Unreadable);
    }

    [Fact]
    public void The_marks_of_an_import_have_room_beyond_the_two_megabytes_of_a_file()
    {
        // The interface counts what the person has (sizeLimits.ts); the marks come on top, up to here.
        string Sized(int bytes) { var json = Minimal.Replace("\"shortcuts\":[]", "\"shortcuts\":[],\"extra\":\"\""); return json.Replace("\"extra\":\"\"", "\"extra\":\"" + new string('x', bytes - Encoding.UTF8.GetByteCount(json)) + "\""); }
        var store = new ProfileStore(_dir);
        store.Save(Sized(2_150_000));
        Assert.NotNull(store.Read());
        Assert.Equal("Profil überschreitet 2 MB.", Assert.Throws<InvalidDataException>(() => store.Save(Sized(ProfileStore.MaxSaveBytes + 1))).Message);
        // What is read from a file stays at two.
        Assert.Contains("if (new FileInfo(dialog.FileName).Length > 2_000_000) throw", Repository.Read("src/EmberDeck/MainWindow.Commands.cs"));
    }

    [Fact]
    public void Previous_version_can_be_read_for_the_recovery_dialog()
    {
        var store = new ProfileStore(_dir);
        Assert.Equal("Keine Vorversion vorhanden.", Assert.Throws<InvalidDataException>(store.ReadBackup).Message);
        File.WriteAllText(P("profile.backup.json"), "{ broken");
        Assert.Equal("Die Profildatei ist beschädigt oder nicht lesbar.", Assert.Throws<InvalidDataException>(store.ReadBackup).Message);
        File.WriteAllText(P("profile.backup.json"), Minimal);
        Assert.NotNull(store.ReadBackup());
    }

    [Fact]
    public void Daily_backup_is_the_state_at_the_end_of_the_last_day()
    {
        var slots = new ProfileSlots(_dir);
        File.WriteAllText(P("profile.json"), Minimal);
        var yesterday = DateTime.Now.Date.AddDays(-1).AddHours(22);
        File.SetLastWriteTime(P("profile.json"), yesterday);
        slots.DailyBackup();
        var backup = P("backups", $"profile-{yesterday:yyyy-MM-dd}.json");
        Assert.Equal(Minimal, File.ReadAllText(backup));
        // Later saves on the same day change nothing; a profile last saved today is not backed up yet.
        File.WriteAllText(P("profile.json"), Minimal.Replace("#ffb47a", "#000000"));
        slots.DailyBackup();
        Assert.Equal(Minimal, File.ReadAllText(backup));
        Assert.Single(Directory.GetFiles(P("backups")));
    }

    [Fact]
    public void A_damaged_daily_backup_is_replaced_and_reported_in_plain_words()
    {
        var slots = new ProfileSlots(_dir);
        var day = DateTime.Now.Date.AddDays(-2);
        Directory.CreateDirectory(P("backups"));
        File.WriteAllText(P("backups", $"profile-{day:yyyy-MM-dd}.json"), "{ broken");
        Assert.Equal("Diese Sicherung ist beschädigt.", Assert.Throws<InvalidDataException>(() => slots.Backup($"{day:yyyy-MM-dd}")).Message);
        File.WriteAllText(P("profile.json"), Minimal);
        File.SetLastWriteTime(P("profile.json"), day.AddHours(12));
        slots.DailyBackup();
        Assert.NotNull(slots.Backup($"{day:yyyy-MM-dd}"));
    }

    [Fact]
    public void Daily_backups_keep_the_newest_fourteen()
    {
        var slots = new ProfileSlots(_dir);
        Directory.CreateDirectory(P("backups"));
        var today = DateTime.Now.Date;
        for (var i = 2; i <= 20; i++) File.WriteAllText(P("backups", $"profile-{today.AddDays(-i):yyyy-MM-dd}.json"), Minimal);
        File.WriteAllText(P("profile.json"), Minimal);
        File.SetLastWriteTime(P("profile.json"), today.AddDays(-1));
        slots.DailyBackup();
        var files = Directory.GetFiles(P("backups")).Select(Path.GetFileName).Order().ToArray();
        Assert.Equal(14, files.Length);
        Assert.Equal($"profile-{today.AddDays(-1):yyyy-MM-dd}.json", files[^1]);
    }

    [Fact]
    public void A_damaged_profile_index_is_rebuilt_from_the_profile_files()
    {
        var slots = new ProfileSlots(_dir);
        slots.Create("Lara", Minimal);
        slots.Create("Tom", Minimal);
        File.WriteAllText(P("profiles", "index.json"), """{"active":"main","items":[{"id":""" );
        var list = JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(slots.List()))!;
        var items = list["items"]!.AsArray();
        Assert.Equal(3, items.Count);
        Assert.Equal("main", list["active"]!.GetValue<string>());
        Assert.Equal(["Mein Profil", "Profil 1", "Profil 2"], items.Select(i => i!["name"]!.GetValue<string>()).ToArray());
        Assert.True(File.Exists(P("profiles", "index.json.broken")));
        // The next change keeps all of them.
        slots.Create("Neu", Minimal);
        Assert.Equal(4, JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(slots.List()))!["items"]!.AsArray().Count);
    }

    [Fact]
    public void Rebuilt_index_with_a_kept_main_profile_marks_the_shown_one_as_active()
    {
        Directory.CreateDirectory(P("profiles"));
        File.WriteAllText(P("profiles", "main.json"), Minimal);
        File.WriteAllText(P("profiles", "index.json"), "");
        var list = JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(new ProfileSlots(_dir).List()))!;
        var items = list["items"]!.AsArray();
        Assert.Equal(["main", list["active"]!.GetValue<string>()], items.Select(i => i!["id"]!.GetValue<string>()).ToArray());
        Assert.NotEqual("main", list["active"]!.GetValue<string>());
    }

    [Fact]
    public void Another_profile_can_be_read_without_switching()
    {
        var slots = new ProfileSlots(_dir);
        slots.Create("Lara", Minimal);
        var id = JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(slots.List()))!["items"]!.AsArray()[1]!["id"]!.GetValue<string>();
        Assert.NotNull(slots.Read(id));
        Assert.Equal("main", JsonNode.Parse(System.Text.Json.JsonSerializer.Serialize(slots.List()))!["active"]!.GetValue<string>());
        Assert.Throws<InvalidDataException>(() => slots.Read("missing"));
        Assert.Throws<InvalidDataException>(() => slots.Read("..\\profile"));
    }

    [Fact]
    public void A_notification_survives_a_file_that_cannot_be_written()
    {
        var center = new NotificationCenter(_dir);
        center.Add("one", "Test", "Eins", "erste");
        File.WriteAllText(P("notifications.json.tmp"), "");
        File.SetAttributes(P("notifications.json.tmp"), FileAttributes.ReadOnly);
        var changed = false; center.Changed += () => changed = true;
        center.Add("two", "Test", "Zwei", "zweite");
        Assert.True(changed);
        Assert.Equal(2, center.Read().Length);
    }

    [Fact]
    public void Notifications_start_empty_when_their_file_cannot_be_read()
    {
        File.WriteAllText(P("notifications.json"), "{ broken");
        Assert.Empty(new NotificationCenter(_dir).Read());
    }
}

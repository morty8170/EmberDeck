using System.Text.Json;
using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>A profile switch only changes the active profile once the UI confirms it took the target over.</summary>
public sealed class ProfileSwitchTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "emberdeck-slots-" + Guid.NewGuid().ToString("N"));
    private static string Profile(string name) => $$"""{"version":1,"layouts":{},"name":"{{name}}"}""";

    public ProfileSwitchTests() => Directory.CreateDirectory(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    private static string Active(ProfileSlots slots) => JsonOptions.Node(slots.List())["active"]!.GetValue<string>();

    [Fact]
    public void Unconfirmed_switch_never_overwrites_the_target_slot()
    {
        var slots = new ProfileSlots(_root);
        var id = JsonOptions.Node(slots.Create("B", Profile("B")))["items"]!.AsArray()[1]!["id"]!.GetValue<string>();
        var target = slots.Switch(id, Profile("A"));
        Assert.Equal("B", target["name"]!.GetValue<string>());
        // The UI did not take B over (e.g. its check failed): main stays active ...
        Assert.Equal("main", Active(slots));
        // ... so the next switch writes the still shown A into main's slot, not into B's.
        slots.Switch(id, Profile("A2"));
        Assert.Contains("\"B\"", File.ReadAllText(Path.Combine(_root, "profiles", id + ".json")));
        Assert.Contains("\"A2\"", File.ReadAllText(Path.Combine(_root, "profiles", "main.json")));
        slots.Confirm(id);
        Assert.Equal(id, Active(slots));
        Assert.Throws<InvalidDataException>(() => slots.Confirm("missing"));
    }

    [Fact]
    public void Automatic_profiles_keep_the_newest_five_and_never_block_the_twelve_own_ones()
    {
        var slots = new ProfileSlots(_root);
        for (var i = 1; i < ProfileSlots.MaxProfiles; i++) slots.Create($"P{i}", Profile($"P{i}"));
        // Twelve own profiles (main + 11): an automatic backup before a reset still works ...
        for (var i = 1; i <= 7; i++) slots.Create($"Auto {i}", Profile($"A{i}"), automatic: true);
        var items = JsonOptions.Node(slots.List())["items"]!.AsArray();
        var autos = items.Where(x => x?["auto"]?.GetValue<bool>() == true).Select(x => x!["name"]!.GetValue<string>()).ToList();
        Assert.Equal(["Auto 3", "Auto 4", "Auto 5", "Auto 6", "Auto 7"], autos);
        Assert.Equal(ProfileSlots.MaxProfiles + ProfileSlots.MaxAutomatic, items.Count);
        // Slot files: 11 own (main is still profile.json) + 5 automatic + index.json; replaced automatic ones are gone.
        Assert.Equal(ProfileSlots.MaxProfiles - 1 + ProfileSlots.MaxAutomatic + 1, Directory.GetFiles(Path.Combine(_root, "profiles"), "*.json").Length);
        // ... while a thirteenth own profile is still refused.
        Assert.Throws<InvalidDataException>(() => slots.Create("P13", Profile("P13")));
    }
}

/// <summary>Clean-ups of own backgrounds and picture frame folders keep everything another saved profile state uses.</summary>
public sealed class ProfileReferenceTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "emberdeck-refs-" + Guid.NewGuid().ToString("N"));

    public ProfileReferenceTests() => Directory.CreateDirectory(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    private string Media(string name, DateTime created)
    {
        var folder = Path.Combine(_root, "backgrounds");
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, name);
        File.WriteAllBytes(path, [1, 2, 3]);
        File.SetCreationTimeUtc(path, created);
        return path;
    }

    [Fact]
    public void Background_of_another_profile_or_a_backup_survives_a_save()
    {
        var old = DateTime.UtcNow.AddDays(-3);
        var otherProfile = Media("20261201-other.mp4", old);
        var inBackup = Media("20261202-backup.jpg", old);
        var inUnreadable = Media("20261203-kept.png", old);
        var unused = Media("20261204-unused.jpg", old);
        var fresh = Media("20261205-fresh.jpg", DateTime.UtcNow.AddHours(-2));
        var beforeChristmas = Media("20261206-before.jpg", old);
        Directory.CreateDirectory(Path.Combine(_root, "profiles"));
        File.WriteAllText(Path.Combine(_root, "profiles", "abc123.json"), """{"settings":{"background":{"url":"https://media.emberdeck.local/20261201-other.mp4"}}}""");
        Directory.CreateDirectory(Path.Combine(_root, "backups"));
        File.WriteAllText(Path.Combine(_root, "backups", "profile-2026-12-01.json"), """{"url":"https://media.emberdeck.local/20261202-backup.jpg"}""");
        File.WriteAllText(Path.Combine(_root, "profile.unreadable-20261201-101010.json"), "{ broken https://media.emberdeck.local/20261203-kept.png");

        var saved = new ProfileReferences(_root).Collect("""{"version":1,"layouts":{},"settings":{"style":"xmas","beforeSeason":{"look":{"backgroundMedia":{"type":"image","url":"https://media.emberdeck.local/20261206-before.jpg"}}}}}""");
        Assert.NotNull(saved);
        BackgroundService.PruneFolder(Path.Combine(_root, "backgrounds"), saved, DateTime.UtcNow);

        Assert.True(File.Exists(otherProfile));
        Assert.True(File.Exists(inBackup));
        Assert.True(File.Exists(inUnreadable));
        Assert.True(File.Exists(fresh)); // younger than the 24 h grace period (undo history of a session)
        Assert.True(File.Exists(beforeChristmas)); // the look that comes back after the Christmas theme (season.ts)
        Assert.False(File.Exists(unused));
    }

    [Fact]
    public void Nothing_is_collected_when_a_saved_state_cannot_be_read()
    {
        Directory.CreateDirectory(Path.Combine(_root, "profiles"));
        var slot = Path.Combine(_root, "profiles", "locked.json");
        File.WriteAllText(slot, "{}");
        using (File.Open(slot, FileMode.Open, FileAccess.Read, FileShare.None))
            Assert.Null(new ProfileReferences(_root).Collect("{}"));
        Assert.NotNull(new ProfileReferences(_root).Collect("{}"));
    }

    [Fact]
    public void Clean_up_runs_at_most_once_an_hour()
    {
        var references = new ProfileReferences(_root);
        var now = DateTime.UtcNow;
        Assert.True(references.Due(now));
        Assert.False(references.Due(now.AddMinutes(30)));
        Assert.True(references.Due(now.AddMinutes(61)));
    }

    [Fact]
    public void Picture_frame_folder_of_another_profile_is_not_forgotten()
    {
        var registry = Path.Combine(_root, "photos.json");
        File.WriteAllText(registry, JsonSerializer.Serialize(new Dictionary<string, PhotoService.Source>
        {
            ["0123456789abcdef"] = new(Path.Combine(_root, "pics"), null, "pics", DateTimeOffset.UtcNow.AddDays(-2)),
            ["fedcba9876543210"] = new(Path.Combine(_root, "old"), null, "old", DateTimeOffset.UtcNow.AddDays(-2)),
            ["00000000aaaaaaaa"] = new(Path.Combine(_root, "new"), null, "new", DateTimeOffset.UtcNow.AddHours(-1)),
        }, JsonOptions.Default));
        Directory.CreateDirectory(Path.Combine(_root, "profiles"));
        File.WriteAllText(Path.Combine(_root, "profiles", "abc123.json"), """{"widgets":[{"type":"photo","sourceId":"0123456789abcdef"}]}""");

        var photos = new PhotoService(registry);
        photos.Prune(new ProfileReferences(_root).Collect("""{"version":1,"layouts":{}}""")!);

        var kept = JsonNode.Parse(File.ReadAllText(registry))!.AsObject();
        Assert.True(kept.ContainsKey("0123456789abcdef"));
        Assert.True(kept.ContainsKey("00000000aaaaaaaa"));
        Assert.False(kept.ContainsKey("fedcba9876543210"));
    }
}

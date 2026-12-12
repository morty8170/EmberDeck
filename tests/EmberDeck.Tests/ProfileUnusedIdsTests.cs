using System.Text.Json.Nodes;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>The interface only clears local state (chosen note or list, running timer) of widgets that no saved profile
/// state has: not the other profiles, not the backups, not kept unreadable profiles.</summary>
public sealed class ProfileUnusedIdsTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "emberdeck-unused-" + Guid.NewGuid().ToString("N"));

    public ProfileUnusedIdsTests() => Directory.CreateDirectory(_root);
    public void Dispose() { try { Directory.Delete(_root, true); } catch (IOException) { } }

    private static JsonArray Ids(params string[] ids) => new(ids.Select(id => (JsonNode?)JsonValue.Create(id)).ToArray());

    [Fact]
    public void Widget_of_another_profile_a_backup_or_a_kept_profile_is_never_released()
    {
        Directory.CreateDirectory(Path.Combine(_root, "profiles"));
        File.WriteAllText(Path.Combine(_root, "profiles", "abc123.json"), """{"layouts":{"standard":[{"widgets":[{"id":"slot-widget"}]}]}}""");
        File.WriteAllText(Path.Combine(_root, "profile.backup.json"), """{"layouts":{"standard":[{"widgets":[{"id":"backup-widget"}]}]}}""");
        Directory.CreateDirectory(Path.Combine(_root, "backups"));
        File.WriteAllText(Path.Combine(_root, "backups", "profile-2026-12-01.json"), """{"widgets":[{"id":"daily-widget"}]}""");
        File.WriteAllText(Path.Combine(_root, "profile.unreadable-20261201-101010.json"), "{ broken \"kept-widget\"");

        var saved = new ProfileReferences(_root).Collect("""{"layouts":{"standard":[{"widgets":[{"id":"active-widget"}]}]}}""");
        var unused = ProfileSlots.Unused(Ids("slot-widget", "backup-widget", "daily-widget", "kept-widget", "active-widget", "deleted-widget", "deleted-widget"), saved);

        Assert.Equal(["deleted-widget"], unused);
    }

    [Fact]
    public void Nothing_is_released_when_a_saved_state_cannot_be_read_or_the_request_is_odd()
    {
        Assert.Empty(ProfileSlots.Unused(Ids("deleted-widget"), null));
        var saved = new ProfileReferences(_root).Collect("{}");
        Assert.Empty(ProfileSlots.Unused(JsonValue.Create("deleted-widget"), saved));
        Assert.Empty(ProfileSlots.Unused(null, saved));
        // Only plain ids: anything the profile could store escaped (quotes, non-ASCII) is kept to be safe.
        Assert.Equal(["plain_id-1"], ProfileSlots.Unused(new JsonArray(JsonValue.Create("a\"b"), JsonValue.Create("ä"), JsonValue.Create(""), JsonValue.Create(5), JsonValue.Create("plain_id-1")), saved));
        Assert.Equal(500, ProfileSlots.Unused(Ids(Enumerable.Range(0, 800).Select(i => "w" + i).ToArray()), saved).Length);
    }
}

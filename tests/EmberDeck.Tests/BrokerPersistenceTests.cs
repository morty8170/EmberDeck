using System.Text.Json.Nodes;
using EmberDeck.Agents;

namespace EmberDeck.Tests;

/// <summary>pending-requests.json only keeps a summary for stale requests after a restart, never file contents, and a
/// disk problem never breaks an approval.</summary>
public sealed class BrokerPersistenceTests
{
    private readonly string _directory = Path.Combine(TestDataFolder.Root, "broker-" + Guid.NewGuid().ToString("N"));

    private static JsonNode Payload() => JsonNode.Parse("""
        { "tool_name": "Write", "tool_input": { "file_path": "C:\\work\\example\\notes.md", "content": "SECRET FILE CONTENT that must not reach the disk" },
          "command": "npm test", "diff": "--- a\n+++ b\n+SECRET DIFF" }
        """)!;

    [Fact]
    public void Only_a_summary_of_commands_and_paths_is_written()
    {
        var broker = new RequestBroker(_directory);
        broker.Add("claude", "c1", "s1", "example", "PreToolUse", Payload(), ["allow", "deny"], _ => Task.CompletedTask);
        var file = File.ReadAllText(Path.Combine(_directory, "pending-requests.json"));
        Assert.DoesNotContain("SECRET", file);
        Assert.Contains("npm test", file);
        Assert.Contains("notes.md", file);
        // In memory the full payload stays for the approval on screen.
        Assert.Contains("SECRET FILE CONTENT", broker.Read().Single().Payload.ToJsonString());
        // After a restart the request is shown as stale, with the summary.
        var restarted = new RequestBroker(_directory).Read().Single();
        Assert.True(restarted.Stale);
        Assert.Contains("tool_name: Write", restarted.Payload["summary"]!.GetValue<string>());
    }

    [Fact]
    public void A_long_summary_is_cut_and_a_disk_error_does_not_stop_the_request()
    {
        var payload = new JsonObject { ["command"] = new string('x', 10_000) };
        Assert.True(RequestBroker.Summary(payload).Length <= RequestBroker.SummaryLimit + 2);
        var broker = new RequestBroker(_directory);
        Directory.CreateDirectory(Path.Combine(_directory, "pending-requests.json.tmp")); // writing the file now fails
        var key = broker.Add("codex", "c1", "s1", "example", "execCommandApproval", payload, ["approve"], _ => Task.CompletedTask);
        Assert.Contains(broker.Read(), r => r.Key == key);
    }
}

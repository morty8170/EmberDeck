using System.Diagnostics;
using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Agents;
using EmberDeck.Services;
using Xunit.Abstractions;

namespace EmberDeck.Tests;

/// <summary>What this PC's own Codex answers, by hand only (EMBERDECK_CODEX_CHECK=1): it reads the list and the newest saved
/// conversations as the AI Center does. No task, no sign-in, nothing changed; it writes counts and times, never a word of them.
/// A host that a test drives (--inspect-ui) refuses exactly this, so the real answers are only seen here.</summary>
public sealed class CodexCheck(ITestOutputHelper output)
{
    [HandCheckFact("EMBERDECK_CODEX_CHECK", "Reads the saved conversations of this PC's Codex")]
    public async Task Saved_conversations_open_with_whole_letters()
    {
        var directory = Directory.CreateTempSubdirectory("EmberDeckCodexCheck").FullName;
        try
        {
            using var adapter = new CodexAdapter(new RequestBroker(directory), new NotificationCenter(directory), directory);
            Assert.Equal("ready", await adapter.CheckAsync(renew: true));
            await adapter.ConnectAsync();
            var sessions = adapter.Snapshot()["sessions"]!.AsArray().OfType<JsonObject>().ToList();
            output.WriteLine($"{sessions.Count} conversations, {Letters(string.Join('\n', sessions.Select(session => session["title"]?.GetValue<string>())))}");
            Assert.NotEmpty(sessions);
            foreach (var session in sessions.Take(6))
            {
                var began = Stopwatch.GetTimestamp();
                var answer = JsonOptions.Node(await adapter.SessionAsync(session["id"]!.GetValue<string>()));
                var text = answer.ToJsonString(new JsonSerializerOptions { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
                output.WriteLine($"{answer["turns"]!.AsArray().Count} turns, more: {answer["more"]}, {text.Length / 1024} KB, {Stopwatch.GetElapsedTime(began).TotalMilliseconds:0} ms, {Letters(text)}");
                Assert.NotEmpty(answer["turns"]!.AsArray());
            }
        }
        finally { Directory.Delete(directory, true); }
    }

    /// <summary>How many letters beyond ASCII came whole, and how many as the two signs of a wrong code page.</summary>
    private static string Letters(string text) => $"{Regex.Count(text, "[äöüÄÖÜß]")} umlauts, {Regex.Count(text, "Ã[\u0080-\u00BF]|├")} garbled";
}

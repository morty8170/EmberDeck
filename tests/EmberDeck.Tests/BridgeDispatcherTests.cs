using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Messages from the interface without a window: only the dashboard's own page is read (no other origin, no
/// frame), oversized messages are not parsed, unknown commands and failures answer with a text the interface can show,
/// and the command table refuses a name twice.</summary>
[Collection("AppPaths")]
public sealed class BridgeDispatcherTests
{
    private const string Dashboard = "https://emberdeck.local/index.html";
    private const string Id = "0f8fad5b-d9cb-469f-a165-70867728950e";
    private readonly List<(string? Id, object? Result, string? Error)> _answers = [];
    private int _runs;

    private static object Throw(Exception error) => throw error;
    private BridgeDispatcher Dispatcher() => new(new BridgeCommands
    {
        { "test.echo", args => { _runs++; return args["text"]?.GetValue<string>(); } },
        { "test.later", async _ => { await Task.Yield(); _runs++; return 42; } },
        { "test.fail", _ => Throw(new IOException("The process cannot access the file 'D:\\private\\x.json'")) },
        { "test.need", args => Arg.Str(args, "id") },
    }, (id, result, error) => _answers.Add((id, result, error)));
    private static string Message(string method, string args = """{"text":"hi"}""") => $$"""{"id":"{{Id}}","method":"{{method}}","args":{{args}}}""";
    /// <summary>The answers as "id|result|error".</summary>
    private string[] Answers() => _answers.Select(a => $"{a.Id}|{a.Result}|{a.Error}").ToArray();

    public static TheoryData<string?> ForeignSources => new()
    {
        "https://emberdeck.local.evil.example/",
        "https://emberdeck.localhost/index.html",
        "https://emberdeck.local:8443/index.html",
        "http://emberdeck.local/index.html",
        "HTTPS://EMBERDECK.LOCAL/index.html",
        "https://example.com/",
        // Frames: web wallpapers (sandboxed iframes on their own hosts) and documents without an origin of their own.
        "https://wallpaper.emberdeck.local/123/index.html",
        "https://myprojects.emberdeck.local/Own/index.html",
        "about:srcdoc",
        "about:blank",
        "null",
        "",
        null,
    };

    [Theory]
    // Half an emoji, alone, at the end, before another escape, and both halves the wrong way round.
    [InlineData("""{"a":"x \ud83d"}""", "x \uFFFD")]
    [InlineData("""{"a":"\uDE00 x"}""", "\uFFFD x")]
    [InlineData("""{"a":"\ud83d\n\ud83d\u00fc"}""", "\uFFFD\n\uFFFD\u00fc")]
    [InlineData("""{"a":"\ude00\ud83d"}""", "\uFFFD\uFFFD")]
    // A whole one, a path that only looks like it, and one after an escaped backslash.
    [InlineData("""{"a":"\ud83d\ude00 \uD83D\uDE00"}""", "\U0001F600 \U0001F600")]
    [InlineData("""{"a":"C:\\ud83d"}""", "C:\\ud83d")]
    [InlineData("""{"a":"C:\\\ud83d"}""", "C:\\\uFFFD")]
    [InlineData("""{"a":"plain \u00fc"}""", "plain \u00fc")]
    public void Half_a_character_becomes_a_whole_one_and_nothing_else_changes(string json, string text)
    {
        var node = System.Text.Json.Nodes.JsonNode.Parse(JsonText.Whole(json))!;
        Assert.Equal(text, node["a"]!.GetValue<string>());
        // What .NET could not do with half of one: write it again.
        Assert.Contains("\"a\"", node.ToJsonString());
    }

    [Fact]
    public async Task A_message_with_half_a_character_reaches_its_command_and_can_be_stored()
    {
        // Before, one in a name or note kept the whole profile from being saved.
        string? stored = null;
        var bridge = new BridgeDispatcher(new BridgeCommands { { "test.save", args => { stored = args.ToJsonString(); return true; } } }, (id, result, error) => _answers.Add((id, result, error)));
        await bridge.ReceiveAsync(Dashboard, Message("test.save", """{"shortcuts":[{"label":"Musik \ud83d"}]}"""));
        Assert.Equal([$"{Id}|True|"], Answers());
        Assert.Equal("Musik \uFFFD", System.Text.Json.Nodes.JsonNode.Parse(stored!)!["shortcuts"]![0]!["label"]!.GetValue<string>());
    }

    [Theory]
    [MemberData(nameof(ForeignSources))]
    public async Task Other_origins_and_frames_are_not_read_and_get_no_answer(string? source)
    {
        Assert.Equal(BridgeDispatcher.Admission.Ignore, BridgeDispatcher.Admit(source, Message("test.echo")));
        // Also when the message is oversized: a foreign sender learns nothing, not even "too large".
        var huge = Message("test.echo", "\"" + new string('a', WebMessageLimit.MaxLength) + "\"");
        Assert.Equal(BridgeDispatcher.Admission.Ignore, BridgeDispatcher.Admit(source, huge));
        var bridge = Dispatcher();
        await bridge.ReceiveAsync(source, Message("test.echo"));
        await bridge.ReceiveAsync(source, huge);
        Assert.Empty(_answers);
        Assert.Equal(0, _runs);
    }

    [Theory]
    [InlineData("https://emberdeck.local/remote.html")]
    [InlineData("https://emberdeck.local/remote.html#preview")]
    public async Task Admit_ignores_preview_source(string source)
    {
        // The live preview's frame in "Handy & Tablet" is a page of the dashboard's own origin, so the origin check alone
        // would let it through. It gets its data from the panel window and never talks to the host itself: ignored
        // without an answer, also when oversized.
        Assert.True(UiSecurity.IsTrustedSource(source));
        Assert.Equal(BridgeDispatcher.Admission.Ignore, BridgeDispatcher.Admit(source, Message("test.echo")));
        Assert.Equal(BridgeDispatcher.Admission.Ignore, BridgeDispatcher.Admit(source, Message("test.echo", "\"" + new string('a', WebMessageLimit.MaxLength) + "\"")));
        var bridge = Dispatcher();
        await bridge.ReceiveAsync(source, Message("test.echo"));
        Assert.Empty(_answers);
        Assert.Equal(0, _runs);
        // The panel itself still talks to the host.
        await bridge.ReceiveAsync(Dashboard, Message("test.echo"));
        Assert.Equal([$"{Id}|hi|"], Answers());
    }

    [Fact]
    public async Task An_oversized_message_from_the_dashboard_is_answered_without_being_read()
    {
        Assert.Equal(BridgeDispatcher.Admission.Read, BridgeDispatcher.Admit(Dashboard, new string(' ', WebMessageLimit.MaxLength)));
        Assert.Equal(BridgeDispatcher.Admission.TooLarge, BridgeDispatcher.Admit(Dashboard, new string(' ', WebMessageLimit.MaxLength + 1)));
        var bridge = Dispatcher();
        await bridge.ReceiveAsync(Dashboard, Message("test.echo", "\"" + new string('a', WebMessageLimit.MaxLength) + "\""));
        Assert.Equal([$"{Id}||{WebMessageLimit.TooLarge}"], Answers());
        // Without the id at the start there is nobody to answer; nothing runs either way.
        await bridge.ReceiveAsync(Dashboard, """{"method":"test.echo","args":""" + "\"" + new string('a', WebMessageLimit.MaxLength) + "\"}");
        Assert.Single(_answers);
        Assert.Equal(0, _runs);
    }

    [Fact]
    public async Task Commands_answer_with_their_result()
    {
        var bridge = Dispatcher();
        await bridge.ReceiveAsync(Dashboard, Message("test.echo"));
        await bridge.ReceiveAsync(Dashboard, Message("test.later"));
        // Without args the command gets an empty object.
        await bridge.ReceiveAsync(Dashboard, $$"""{"id":"{{Id}}","method":"test.echo"}""");
        Assert.Equal([$"{Id}|hi|", $"{Id}|42|", $"{Id}||"], Answers());
        Assert.Equal(3, _runs);
        Assert.Equal(["test.echo", "test.later", "test.fail", "test.need"], bridge.Commands);
    }

    [Fact]
    public async Task Unknown_commands_and_failures_answer_with_a_text_the_interface_can_show()
    {
        var bridge = Dispatcher();
        await bridge.ReceiveAsync(Dashboard, Message("test.missing"));
        await bridge.ReceiveAsync(Dashboard, $$"""{"id":"{{Id}}"}""");
        Assert.Equal([$"{Id}||Unbekannte EmberDeck-Aktion.", $"{Id}||Unbekannte EmberDeck-Aktion."], Answers());
        Assert.Equal(0, _runs);
        // A raw Windows/.NET message (English, with a path) never reaches the interface.
        await bridge.ReceiveAsync(Dashboard, Message("test.fail"));
        Assert.Equal($"{Id}||Die Datei ist gerade gesperrt oder nicht lesbar.", Answers()[^1]);
        // A missing or mistyped field names the field instead of "Das hat nicht geklappt (…, Code 0x80004003)".
        await bridge.ReceiveAsync(Dashboard, Message("test.need", "{}"));
        await bridge.ReceiveAsync(Dashboard, Message("test.need", """{"id":42}"""));
        Assert.Equal([$"{Id}||Ungültige Anfrage: id", $"{Id}||Ungültige Anfrage: id"], Answers()[^2..]);
    }

    [Fact]
    public void A_command_name_twice_is_refused()
    {
        Assert.Throws<InvalidOperationException>(() => new BridgeCommands { { "test.twice", _ => 1 }, { "test.twice", _ => 2 } });
    }

    [Fact]
    public void The_host_checks_the_origin_before_it_reads_a_message()
    {
        // Structural: the WebView2 event needs a window. The host refuses other origins before it even reads the
        // message, then hands both to the dispatcher, which checks origin and size again (tested above).
        var main = Repository.ReadMainWindow();
        Assert.Contains("core.WebMessageReceived += OnMessage;", main);
        var handler = main[main.IndexOf("private async void OnMessage(", StringComparison.Ordinal)..];
        var check = handler.IndexOf("if (!UiSecurity.IsTrustedSource(e.Source)) return;", StringComparison.Ordinal);
        Assert.True(check > 0);
        Assert.True(handler.IndexOf("_bridge.ReceiveAsync(e.Source, e.WebMessageAsJson)", StringComparison.Ordinal) > check);
        Assert.Equal(-1, handler[..check].IndexOf("WebMessageAsJson", StringComparison.Ordinal));
    }
}

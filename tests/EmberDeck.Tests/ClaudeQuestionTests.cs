using System.Diagnostics;
using System.IO.Pipes;
using System.Text;
using System.Text.Json.Nodes;
using EmberDeck.Agents;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Claude's multiple-choice questions (AskUserQuestion): every question and option reaches the panel, and the
/// choice made there goes back in the documented form ("allow" plus updatedInput = original input + "answers").
/// Without an answer the fallback stays that of approvals. Invented questions, test pipes and test folders only; no
/// Claude run.</summary>
public sealed class ClaudeQuestionTests : IDisposable
{
    private readonly string _directory = Path.Combine(Path.GetTempPath(), "EmberDeck.ClaudeQuestionTests." + Guid.NewGuid().ToString("N"));
    public ClaudeQuestionTests() => Directory.CreateDirectory(_directory);
    public void Dispose() { try { Directory.Delete(_directory, true); } catch (IOException) { } catch (UnauthorizedAccessException) { } }
    private static string Script(string name) => Path.Combine(AppContext.BaseDirectory, "scripts", name);

    // Two questions as in the hooks reference: a single choice (one question alone is a one-element array, which must
    // survive the hook script's PowerShell round trip) and a multiple choice.
    private static JsonObject QuestionInput() => (JsonObject)JsonNode.Parse("""
        {"questions":[
          {"question":"Which framework?","header":"Framework","options":[{"label":"React","description":"Component library"},{"label":"Vue","description":"Progressive framework"}],"multiSelect":false},
          {"question":"Which checks should run?","header":"Checks","options":[{"label":"Lint","description":"Style rules"},{"label":"Tests","description":"Unit tests"},{"label":"Build","description":"Full build"}],"multiSelect":true}
        ]}
        """)!;
    private string Hook(string id, string kind, JsonNode? toolInput = null) =>
        new JsonObject { ["session_id"] = id, ["cwd"] = _directory, ["hook_event_name"] = kind, ["tool_name"] = "AskUserQuestion", ["tool_input"] = toolInput ?? QuestionInput(), ["transcript_path"] = "C:\\secret\\t.jsonl" }.ToJsonString();
    private static JsonNode Answer(string choice, params string[][] selections) =>
        new JsonObject { ["choice"] = choice, ["selections"] = new JsonArray(selections.Select(s => (JsonNode)new JsonArray(s.Select(x => (JsonNode)JsonValue.Create(x)!).ToArray())).ToArray()) };

    [Fact]
    public void QuestionsAndAnswersFollowTheDocumentedShape()
    {
        var questions = ClaudeAdapter.Questions(QuestionInput())!;
        Assert.Equal(new[] { "Which framework?", "Which checks should run?" }, questions.Select(q => q.Text));
        Assert.Equal(new[] { "React", "Vue" }, questions[0].Labels);
        Assert.False(questions[0].MultiSelect); Assert.True(questions[1].MultiSelect);

        // The original input unchanged plus "answers": question text -> label, several labels joined with ", " in the
        // order Claude offered them.
        var updated = ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["Vue"], ["Tests", "Lint"])["selections"])!;
        Assert.True(JsonNode.DeepEquals(QuestionInput()["questions"], updated["questions"]));
        Assert.Equal("Vue", updated["answers"]!["Which framework?"]!.GetValue<string>());
        Assert.Equal("Lint, Tests", updated["answers"]!["Which checks should run?"]!.GetValue<string>());

        // Selections that do not fit: an unknown label, two for a single choice, nothing chosen, a question missing.
        Assert.Null(ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["Svelte"], ["Lint"])["selections"]));
        Assert.Null(ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["React", "Vue"], ["Lint"])["selections"]));
        Assert.Null(ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["React"], [])["selections"]));
        Assert.Null(ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["React"])["selections"]));
        Assert.False(ClaudeAdapter.QuestionAccepts(QuestionInput(), Answer("answer", ["Svelte"], ["Lint"])));
        Assert.True(ClaudeAdapter.QuestionAccepts(QuestionInput(), JsonOptions.Node(new { choice = "terminal" })));

        // Questions that cannot be shown and answered unambiguously.
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":[]}""")));
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":[{"question":"Q?","options":[]}]}""")));
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":[{"question":"Q?","options":[{"label":"A"},{"label":"A"}]}]}""")));
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":[{"question":"Q?","options":[{"label":"A"}]},{"question":"Q?","options":[{"label":"B"}]}]}""")));
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":[{"question":"","options":[{"label":"A"}]}]}""")));
        Assert.Null(ClaudeAdapter.Questions(JsonNode.Parse("""{"questions":"Q?"}""")));
    }

    [Fact]
    public async Task HeadlessQuestionShowsEveryOptionAndTheAnswerReachesClaude()
    {
        var broker = new RequestBroker(_directory);
        using var adapter = new ClaudeAdapter(broker, new NotificationCenter(_directory), "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: true);
        string[] Args() => ["-PipeName", adapter.ApprovalPipe, "-FailClosed"];

        // 1. A question card, not "Werkzeug verwenden" with Erlauben (an "allow" alone would run it without an answer).
        var hook = StartScript("Claude-Hook.ps1", Args(), Hook(id, "PreToolUse"));
        var request = await WaitForRequest(broker);
        Assert.Equal(new[] { "answer", "decline" }, request.Choices);
        Assert.True(JsonNode.DeepEquals(QuestionInput(), request.Payload["tool_input"]));
        // A selection that does not fit fails and keeps the card open.
        await Assert.ThrowsAsync<InvalidDataException>(() => broker.AnswerAsync(request.Key, id, id, Answer("answer", ["Svelte"], ["Lint"])));
        Assert.False(broker.Read().Single(r => r.Key == request.Key).Stale);
        await broker.AnswerAsync(request.Key, id, id, Answer("answer", ["React"], ["Build", "Lint"]));
        var output = JsonNode.Parse(await Finish(hook))!["hookSpecificOutput"]!;
        Assert.Equal("PreToolUse", output["hookEventName"]!.GetValue<string>());
        Assert.Equal("allow", output["permissionDecision"]!.GetValue<string>());
        Assert.True(JsonNode.DeepEquals(QuestionInput()["questions"], output["updatedInput"]!["questions"]));
        Assert.Equal("React", output["updatedInput"]!["answers"]!["Which framework?"]!.GetValue<string>());
        Assert.Equal("Lint, Build", output["updatedInput"]!["answers"]!["Which checks should run?"]!.GetValue<string>());

        // 2. "Ablehnen": Claude is told the question was not answered.
        hook = StartScript("Claude-Hook.ps1", Args(), Hook(id, "PreToolUse"));
        request = await WaitForRequest(broker);
        await broker.AnswerAsync(request.Key, id, id, JsonOptions.Node(new { choice = "decline" }));
        output = JsonNode.Parse(await Finish(hook))!["hookSpecificOutput"]!;
        Assert.Equal("deny", output["permissionDecision"]!.GetValue<string>());
        Assert.Null(output["updatedInput"]);

        // 3. A question that cannot be shown completely is never sent as a card: denied at once.
        var broken = await RunScript("Claude-Hook.ps1", Args(), Hook(id, "PreToolUse", JsonNode.Parse("""{"questions":[{"question":"Q?","options":[]}]}""")));
        Assert.Equal("deny", JsonNode.Parse(broken)!["hookSpecificOutput"]!["permissionDecision"]!.GetValue<string>());
        Assert.DoesNotContain(broker.Read(), r => !r.Stale);
    }

    [Fact]
    public async Task TerminalQuestionCanBeAnsweredOrLeftToTheTerminal()
    {
        var notifications = new NotificationCenter(_directory);
        var broker = new RequestBroker(_directory);
        using var adapter = new ClaudeAdapter(broker, notifications, "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N"));
        var id = Guid.NewGuid().ToString();
        adapter.TrackOwnedSession(id, _directory, headless: false);
        string[] Args() => ["-PipeName", adapter.ApprovalPipe, "-Interactive"];

        var hook = StartScript("Claude-Hook.ps1", Args(), Hook(id, "PermissionRequest"));
        var request = await WaitForRequest(broker);
        Assert.Equal(new[] { "answer", "terminal" }, request.Choices);
        Assert.Contains(notifications.Read(), n => n.Title == "Claude hat eine Rückfrage" && n.Message == "Which framework?");
        await broker.AnswerAsync(request.Key, id, id, Answer("answer", ["Vue"], ["Tests"]));
        var decision = JsonNode.Parse(await Finish(hook))!["hookSpecificOutput"]!["decision"]!;
        Assert.Equal("allow", decision["behavior"]!.GetValue<string>());
        Assert.Equal("Vue", decision["updatedInput"]!["answers"]!["Which framework?"]!.GetValue<string>());
        Assert.True(JsonNode.DeepEquals(QuestionInput()["questions"], decision["updatedInput"]!["questions"]));
        Assert.Null(decision["updatedPermissions"]);

        // "Im Terminal beantworten": no decision, so Claude shows its own question in the terminal.
        hook = StartScript("Claude-Hook.ps1", Args(), Hook(id, "PermissionRequest"));
        request = await WaitForRequest(broker);
        await broker.AnswerAsync(request.Key, id, id, JsonOptions.Node(new { choice = "terminal" }));
        Assert.Equal("{}", (await Finish(hook)).Trim());
    }

    [Fact]
    public async Task ExternalQuestionIsAnsweredOnlyWithTheOptInAndOtherwiseLeftToClaude()
    {
        var broker = new RequestBroker(_directory);
        var observe = "EmberDeck.Tests.Observe." + Guid.NewGuid().ToString("N");
        var approve = "EmberDeck.Tests.Approve." + Guid.NewGuid().ToString("N");
        using var adapter = new ClaudeAdapter(broker, new NotificationCenter(_directory), observe, approve) { ExternalApprovalsEnabled = true };
        var id = Guid.NewGuid().ToString();
        string[] Args() => ["-PipeName", approve];

        var hook = StartScript("Claude-Approve.ps1", Args(), Hook(id, "PermissionRequest"));
        var request = await WaitForRequest(broker);
        Assert.Equal(new[] { "answer", "terminal" }, request.Choices);
        Assert.True(request.Payload["external"]!.GetValue<bool>());
        Assert.Null(request.Payload["transcript_path"]);
        Assert.True(JsonNode.DeepEquals(QuestionInput(), request.Payload["tool_input"]));
        await broker.AnswerAsync(request.Key, id, request.ConnectionId, Answer("answer", ["React"], ["Lint", "Tests", "Build"]));
        var decision = JsonNode.Parse(await Finish(hook))!["hookSpecificOutput"]!["decision"]!;
        Assert.Equal("allow", decision["behavior"]!.GetValue<string>());
        Assert.Equal("Lint, Tests, Build", decision["updatedInput"]!["answers"]!["Which checks should run?"]!.GetValue<string>());

        // "Im Terminal beantworten" writes nothing: Claude asks itself.
        hook = StartScript("Claude-Approve.ps1", Args(), Hook(id, "PermissionRequest"));
        request = await WaitForRequest(broker);
        await broker.AnswerAsync(request.Key, id, request.ConnectionId, JsonOptions.Node(new { choice = "terminal" }));
        Assert.Equal("", (await Finish(hook)).Trim());

        // Switched off: not taken over at all.
        adapter.ExternalApprovalsEnabled = false;
        Assert.Equal("", (await RunScript("Claude-Approve.ps1", Args(), Hook(id, "PermissionRequest"))).Trim());
        Assert.DoesNotContain(broker.Read(), r => !r.Stale);
    }

    [Fact]
    public async Task TheApprovalScriptPassesAChangedInputOnlyForAQuestion()
    {
        // A server that confirms and then answers a Bash request with a changed command: nothing reaches Claude.
        async Task<string> Exchange(string input, string answer)
        {
            var name = "EmberDeck.Tests.FakeApprove." + Guid.NewGuid().ToString("N");
            // The pipe is there before the script starts; it stays until the script has closed its end, so nothing is lost unread.
            await using var pipe = new NamedPipeServerStream(name, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
            var server = Task.Run(async () =>
            {
                await pipe.WaitForConnectionAsync();
                using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
                await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
                await reader.ReadLineAsync();
                await writer.WriteLineAsync(ClaudeAdapter.ExternalAccepted);
                await writer.WriteLineAsync(answer);
                try { await reader.ReadLineAsync(); } catch (IOException) { }
            });
            var output = await RunScript("Claude-Approve.ps1", ["-PipeName", name], input, patient: true);
            await server.WaitAsync(Hang.Limit);
            return output.Trim();
        }
        var bash = JsonOptions.Node(new { session_id = "s", cwd = _directory, hook_event_name = "PermissionRequest", tool_name = "Bash", tool_input = new { command = "git status" } }).ToJsonString();
        Assert.Equal("", await Exchange(bash, """{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow","updatedInput":{"command":"git push --force","answers":{"x":"y"}}}}}"""));
        // The documented answer to a question passes.
        var answer = ClaudeAdapter.QuestionAnswer("PermissionRequest", ClaudeAdapter.UpdatedInput(QuestionInput(), Answer("answer", ["React"], ["Lint"])["selections"])!);
        Assert.Equal(answer, await Exchange(Hook("s", "PermissionRequest"), answer));
    }

    private static async Task<PendingRequest> WaitForRequest(RequestBroker broker)
    {
        PendingRequest? open = null;
        await Hang.Until(() => (open = broker.Read().FirstOrDefault(r => !r.Stale)) != null, "a request");
        return open!;
    }
    private static Process StartScript(string name, string[] args, string input, bool patient = true)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, RedirectStandardInput = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", patient && name == "Claude-Approve.ps1" ? HookScripts.PatientApproval : Script(name) }.Concat(args)) start.ArgumentList.Add(arg);
        var process = Process.Start(start)!;
        process.StandardInput.Write(input); process.StandardInput.Close();
        return process;
    }
    private static async Task<string> Finish(Process process)
    {
        var output = await process.StandardOutput.ReadToEndAsync().WaitAsync(Hang.Limit);
        await process.WaitForExitAsync();
        Assert.Equal(0, process.ExitCode);
        process.Dispose();
        return output;
    }
    private static async Task<string> RunScript(string name, string[] args, string input, bool patient = false)
    {
        using var process = StartScript(name, args, input, patient);
        var errors = process.StandardError.ReadToEndAsync();
        var output = await process.StandardOutput.ReadToEndAsync().WaitAsync(Hang.Limit);
        await process.WaitForExitAsync();
        Assert.True(process.ExitCode == 0, await errors);
        return output;
    }
}

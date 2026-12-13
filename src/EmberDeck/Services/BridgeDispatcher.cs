using System.Collections;
using System.Diagnostics.CodeAnalysis;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>
/// The host's fixed allowlist of commands from the interface: name → handler. The window builds it once; nothing else
/// can be called. A name twice is a programming error and fails at once (the command switch this table replaced refused
/// that at compile time; src/ui/src/bridgeContract.test.ts checks it too).
/// </summary>
public sealed class BridgeCommands : IEnumerable<string>
{
    private readonly Dictionary<string, Func<JsonNode, Task<object?>>> _handlers = new(StringComparer.Ordinal);

    /// <summary>A command that answers right away.</summary>
    public void Add(string name, Func<JsonNode, object?> run) => Register(name, args => Task.FromResult(run(args)));

    /// <summary>A command that waits for Windows, a service or a dialog, written as <c>async args => await …</c>.</summary>
    public void Add(string name, Func<JsonNode, Task<object?>> run) => Register(name, run);

    /// <summary>Refused by the compiler: a handler that returns a task without awaiting it would answer with the task
    /// object instead of its result.</summary>
    [Obsolete("Write asynchronous commands as async args => await …, so the answer is their result.", true)]
    public void Add(string name, Func<JsonNode, Task> run) => throw new NotSupportedException();

    private void Register(string name, Func<JsonNode, Task<object?>> run)
    {
        if (!_handlers.TryAdd(name, run)) throw new InvalidOperationException("Doppelter EmberDeck-Befehl: " + name);
    }

    public bool TryGet(string? name, [MaybeNullWhen(false)] out Func<JsonNode, Task<object?>> handler)
    {
        handler = null;
        return name != null && _handlers.TryGetValue(name, out handler);
    }

    public IEnumerator<string> GetEnumerator() => _handlers.Keys.GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();
}

/// <summary>
/// Messages from the interface (WebView2) to the host: checks origin and size before reading, parses the request
/// ({"id","method","args"}), runs the command from the allowlist and answers with its result or an error text the
/// interface can show (CommandErrors). No WPF: the answer goes out through a callback (id, result, error), so the whole
/// path can be tested without a window.
/// </summary>
public sealed partial class BridgeDispatcher(BridgeCommands commands, Action<string?, object?, string?> respond)
{
    public enum Admission { Read, Ignore, TooLarge }

    /// <summary>The check before a message is read. Only the dashboard's own page may send commands (not a frame such as a
    /// web wallpaper, not another origin): anything else is ignored without an answer, whatever its size. The device
    /// center's preview page is of the dashboard's own origin but gets its data from the panel window, never from the
    /// host, so it is ignored first. A message over the size limit is not parsed.</summary>
    public static Admission Admit(string? source, string raw) =>
        UiSecurity.IsPreviewFrame(source) ? Admission.Ignore
        : !UiSecurity.IsTrustedSource(source) ? Admission.Ignore
        : raw.Length > WebMessageLimit.MaxLength ? Admission.TooLarge
        : Admission.Read;

    /// <summary>The names of the allowed commands.</summary>
    public IEnumerable<string> Commands => commands;

    public async Task ReceiveAsync(string? source, string raw)
    {
        string? id = null, method = null;
        try
        {
            switch (Admit(source, raw))
            {
                case Admission.Ignore: return;
                case Admission.TooLarge:
                    // Not parsed (protection against huge messages), but answered when the id is at the start, so the
                    // interface reports it at once instead of after its 90-second timeout.
                    if (WebMessageLimit.IdOf(raw) is { } tooLarge) respond(tooLarge, null, WebMessageLimit.TooLarge);
                    return;
            }
            var message = JsonNode.Parse(raw)!; id = message["id"]?.GetValue<string>();
            var args = message["args"] ?? new JsonObject();
            method = message["method"]?.GetValue<string>();
            var run = commands.TryGet(method, out var handler) ? handler : throw new InvalidOperationException("Unbekannte EmberDeck-Aktion.");
            // No ConfigureAwait(false): the host calls this on its UI thread, and the answer must go out there (WebView2).
            var result = await run(args);
            respond(id, result, null);
        }
        catch (Exception ex) { Fail(id, method, ex); }
    }

    /// <summary>A command that failed: logged with its name (never other text), a start Windows refused is remembered,
    /// and the interface gets a text it can show.</summary>
    public void Fail(string? id, string? method, Exception error)
    {
        Log.Error("command", error, CommandName(method, error));
        // A start Windows refused is remembered for "Sicherheit & Kompatibilität": programs from shortcut, game and
        // music tiles; anything else that fails this way is a library EmberDeck itself loads.
        AppControl.Record(method is "shortcut.run" or "games.launch" or "media.launch" or "media.resume" ? "programs" : "modules", error);
        respond(id, null, CommandErrors.Describe(error, CommandName(method, error)));
    }

    /// <summary>The command name for the log: only names shaped like EmberDeck's own commands ("games.cover"), never
    /// arbitrary text; an unknown command is logged as "unbekannt".</summary>
    internal static string CommandName(string? method, Exception error) =>
        error is InvalidOperationException { Message: "Unbekannte EmberDeck-Aktion." } || method is null || method.Length > 40 || !CommandShape().IsMatch(method) ? "unbekannt" : method;
    [GeneratedRegex("^[a-z]+(\\.[A-Za-z]+){1,2}$")] private static partial Regex CommandShape();
}

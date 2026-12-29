using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services.Steps;

/// <summary>
/// Tells the panel at once which program is in front, for shortcut cards that show other buttons for a program
/// (<c>config.programs</c> of a shortcuts widget). Off by default: while no card on the panel has such a list, it was switched off, or none is on
/// the screen, nothing is looked up, kept or told. Only the program's name, never a window title; the panel only (the state key "activity" never
/// reaches a device). Runs on the UI thread (FocusGuard's hook).
/// </summary>
/// <param name="nameOf">The program a window belongs to, or null.</param>
/// <param name="changed">Gets the new name, lower case and without ".exe".</param>
public sealed class ProgramInFront(Func<IntPtr, string?> nameOf, Action<string> changed)
{
    private IntPtr _window;
    private bool _wanted, _shown;

    /// <summary>The program in front, while a card wants to know.</summary>
    public string? Current { get; private set; }

    /// <summary>Whether such a card is on the screen right now (the card says so; until it does, it is not).</summary>
    public void Show(bool visible)
    {
        if (visible == _shown) return;
        _shown = visible;
        Current = null;
        Look(_window);
    }

    /// <summary>A saved profile: whether a shortcuts card on the panel has buttons for a program.</summary>
    public void Follow(JsonNode? profile)
    {
        var wanted = (profile?["layouts"] as JsonObject ?? []).SelectMany(l => l.Value as JsonArray ?? []).SelectMany(p => p?["widgets"] as JsonArray ?? [])
            .Any(w => Step.Text(w?["kind"]) == "shortcuts" && w!["config"] is JsonObject config && config["programs"] is JsonArray { Count: > 0 } && config["programsOff"] is null);
        if (wanted == _wanted) return;
        _wanted = wanted;
        Current = null;
        Look(_window);
    }

    /// <summary>Another program's window came to the front (EmberDeck's own never count).</summary>
    public void Look(IntPtr window)
    {
        _window = window;
        if (!_wanted || !_shown || window == IntPtr.Zero || nameOf(window) is not { Length: > 0 } name) return;
        name = ActivityService.Normalize(name);
        if (name == Current) return;
        Current = name;
        changed(name);
    }
}

/// <summary>The program behind a window. An app of the Store lives in a frame window of Windows; its own process is that of
/// the window inside.</summary>
internal static class WindowOwner
{
    private const string Frame = "applicationframehost";

    public static string? Name(IntPtr window) => Path(window) is { } path ? System.IO.Path.GetFileName(path) : null;

    public static string? Path(IntPtr window)
    {
        GetWindowThreadProcessId(window, out var pid);
        var path = PathOf(pid);
        if (path == null || ActivityService.Normalize(System.IO.Path.GetFileName(path)) != Frame) return path;
        string? inside = null;
        EnumChildWindows(window, (child, _) =>
        {
            GetWindowThreadProcessId(child, out var other);
            if (other == pid || other == 0) return true;
            inside = PathOf(other);
            return inside == null;
        }, IntPtr.Zero);
        return inside ?? path;
    }

    /// <summary>The app id of a packaged program's window, or null.</summary>
    public static string? AppId(IntPtr window)
    {
        var length = 0;
        GetWindowThreadProcessId(window, out var pid);
        string? found = null;
        bool Read(uint process)
        {
            using var handle = OpenProcess(0x1000, false, process);
            if (handle.IsInvalid) return false;
            length = 256;
            var id = new StringBuilder(length);
            if (GetApplicationUserModelId(handle, ref length, id) != 0) return false;
            found = id.ToString();
            return true;
        }
        if (!Read(pid)) EnumChildWindows(window, (child, _) => { GetWindowThreadProcessId(child, out var other); return other == pid || other == 0 || !Read(other); }, IntPtr.Zero);
        return found;
    }

    private static string? PathOf(uint pid)
    {
        if (pid == 0) return null;
        using var process = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION: also for programs with higher rights
        if (process.IsInvalid) return null;
        var length = 1024;
        var path = new StringBuilder(length);
        return QueryFullProcessImageName(process, 0, path, ref length) ? path.ToString() : null;
    }

    private delegate bool EnumProc(IntPtr window, IntPtr param);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumProc proc, IntPtr param);
    [DllImport("kernel32.dll")] private static extern Microsoft.Win32.SafeHandles.SafeProcessHandle OpenProcess(uint access, bool inherit, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "QueryFullProcessImageNameW")] private static extern bool QueryFullProcessImageName(Microsoft.Win32.SafeHandles.SafeProcessHandle process, uint flags, StringBuilder path, ref int size);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern int GetApplicationUserModelId(Microsoft.Win32.SafeHandles.SafeProcessHandle process, ref int length, StringBuilder id);
}

using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

namespace EmberDeck.Services;

/// <summary>The program behind an audio session, or the one it is a part of (<see cref="Owner"/>).</summary>
/// <param name="Name">Process name: pins, hides and audio profiles are saved by it.</param>
/// <param name="Title">What a person calls it.</param>
/// <param name="Path">Its file, for the icon; null when Windows does not say or it lies on a network.</param>
/// <param name="Windows">Its file lies in the Windows folder.</param>
/// <param name="AppId">The app id Windows gives the process of a Store app; null for every other program.</param>
internal sealed record AudioProgram(string Name, string Title, string? Path, bool Windows, int Pid, AudioProgram? Owner, string? AppId = null);

/// <param name="Path">Null when Windows does not say.</param>
/// <param name="Started">Start time (FILETIME), 0 when Windows does not say.</param>
/// <param name="AppId">Only a Store app's process has one.</param>
internal sealed record ProcessFacts(int Pid, int Parent, string Name, string? Path, long Started, string? AppId = null);
/// <summary>The names in a program's file.</summary>
/// <param name="App">What the start menu calls the Store app the file belongs to; null for every other program.</param>
internal sealed record FileFacts(string? Product, string? Description, string? Company, string? App = null);

internal interface IProcessFacts
{
    /// <summary>Null when there is no such process.</summary>
    ProcessFacts? Read(int pid);
    /// <summary>Only the start time, for telling a reused process number; 0 when unknown.</summary>
    long Started(int pid);
}

/// <summary>
/// Names the program of an audio session once and keeps it while the process lives: its readable name, its file and the
/// program it is a part of. Two kinds of parts are recognised: Windows' web view, which plays for the program that
/// opened it, and a process whose name continues the name of the program that started it ("Harbor Client WebHelper" and
/// "Harbor"). Pure apart from its two sources; called off the window's thread. Thread-safe.
/// </summary>
internal sealed partial class AudioPrograms(IProcessFacts processes, Func<string, FileFacts?> file, string windowsFolder)
{
    /// <summary>A web view nobody owns. German like every host text, English in en-host.ts.</summary>
    internal const string WebApp = "Web-App";
    private const string WebView = "msedgewebview2";
    /// <summary>Processes and files kept; the lists start anew beyond it.</summary>
    private const int Capacity = 512;
    /// <summary>Longest way up the parent processes.</summary>
    private const int MaxParents = 12;

    private readonly Lock _gate = new();
    private readonly Dictionary<int, (long Started, AudioProgram Program)> _known = [];
    private readonly Dictionary<string, FileFacts?> _files = new(StringComparer.OrdinalIgnoreCase);

    public static AudioPrograms ForWindows() => new(new WindowsProcesses(), WindowsProcesses.File, Environment.GetFolderPath(Environment.SpecialFolder.Windows));

    /// <summary>The program of a process, or null when it has ended.</summary>
    public AudioProgram? Of(int pid)
    {
        lock (_gate)
        {
            if (_known.TryGetValue(pid, out var known) && known.Started != 0 && known.Started == processes.Started(pid)) return known.Program;
            _known.Remove(pid);
            if (processes.Read(pid) is not { } facts) return null;
            var program = Describe(facts) with { Owner = OwnerOf(facts) is { } owner ? Describe(owner) : null };
            if (_known.Count >= Capacity) _known.Clear();
            _known[pid] = (facts.Started, program);
            return program;
        }
    }

    private AudioProgram Describe(ProcessFacts facts)
    {
        if (IsWebView(facts)) return new AudioProgram(facts.Name, WebApp, null, false, facts.Pid, null);
        var windows = facts.Path != null && GameService.IsInside(facts.Path, windowsFolder);
        // Reading a file on a network would log in to that computer.
        var path = facts.Path is { } p && !p.StartsWith(@"\\", StringComparison.Ordinal) ? p : null;
        return new AudioProgram(facts.Name, Title(facts.Name, path == null ? null : Names(path), windows), path, windows, facts.Pid, null, facts.AppId);
    }

    /// <summary>The program's own name from its file, without its maker in front; else the process name. All parts of
    /// Windows share one product name, so for them the description counts. A Store app whose file only has a technical name
    /// ("WhatsApp.Root") is called what the start menu calls it.</summary>
    internal static string Title(string process, FileFacts? file, bool windows)
    {
        var own = GameService.OwnTitle(windows ? file?.Description : null, file?.Product, file?.Description);
        if (file?.App is { Length: > 0 } app && PackagedApps.Technical(own ?? process)) return app;
        if (own is not { } title) return process;
        title = Marks().Replace(title, "").Trim();
        var words = title.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        var maker = Marks().Replace(file?.Company ?? "", "").Split([' ', ',', '.'], 2, StringSplitOptions.RemoveEmptyEntries).FirstOrDefault();
        return words.Length == 2 && words[0].Equals(maker, StringComparison.OrdinalIgnoreCase) && !process.StartsWith(words[0], StringComparison.OrdinalIgnoreCase) ? words[1] : title;
    }

    /// <summary>The first parent with another file name, if this process is a part of it. A parent that started after its
    /// child, or whose start nobody knows, is a reused process number.</summary>
    private ProcessFacts? OwnerOf(ProcessFacts part)
    {
        var child = part;
        for (var i = 0; i < MaxParents; i++)
        {
            if (child.Parent <= 4 || processes.Read(child.Parent) is not { } parent || parent.Started == 0 || child.Started == 0 || parent.Started > child.Started) return null;
            if (parent.Name.Equals(part.Name, StringComparison.OrdinalIgnoreCase)) { child = parent; continue; }
            if (IsWebView(part)) return parent;
            var (whole, piece) = (Describe(parent), Describe(part));
            return !whole.Windows && (piece.Title + " ").StartsWith(whole.Title + " ", StringComparison.OrdinalIgnoreCase) ? parent : null;
        }
        return null;
    }

    private static bool IsWebView(ProcessFacts facts) => facts.Name.Equals(WebView, StringComparison.OrdinalIgnoreCase);

    private FileFacts? Names(string path)
    {
        if (_files.TryGetValue(path, out var known)) return known;
        if (_files.Count >= Capacity) _files.Clear();
        return _files[path] = file(path);
    }

    /// <summary>Background tools by name, the same list as in the mixer (mixer.ts): lighting, wallpapers, drivers and the
    /// programs that pass sound on to the real headset. The sleep timer leaves them alone.</summary>
    internal static bool BackgroundTool(string name) => Tools().IsMatch(name);

    [GeneratedRegex(@"rgb|wallpaper|lively|nvcontainer|nvidia|radeon|amdrs|steelseries|sonar(?!r)|razer|synapse|icue|corsair|^logi(?=$|[ ._-]|options|overlay|tech|capture|bolt|tune)|ghub|armoury|(?:^|asus)aura(?=$|[ ._-]|sync|service|wallpaper)|nahimic|realtek|dolby|sonic ?studio|audiodg|explorer|shellexperiencehost|searchhost|widgets|gamebar|xboxpcapp", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex Tools();
    [GeneratedRegex("[®™©]")] private static partial Regex Marks();
}

/// <summary>Processes and program files of this PC, read with limited access: no handle that could change anything, and
/// it also works for protected games.</summary>
internal sealed class WindowsProcesses : IProcessFacts
{
    public ProcessFacts? Read(int pid)
    {
        string? path = null, app = null; long started = 0; var parent = 0;
        var handle = OpenProcess(QueryLimitedInformation, false, pid);
        if (handle != IntPtr.Zero)
            try
            {
                var buffer = new StringBuilder(1024);
                var size = buffer.Capacity;
                if (QueryFullProcessImageName(handle, 0, buffer, ref size)) path = buffer.ToString(0, size);
                started = StartOf(handle);
                if (NtQueryInformationProcess(handle, 0, out var basic, Marshal.SizeOf<BasicInformation>(), out _) == 0) parent = (int)basic.Parent;
                var id = new StringBuilder(256); var length = id.Capacity;
                if (GetApplicationUserModelId(handle, ref length, id) == 0) app = id.ToString();
            }
            finally { CloseHandle(handle); }
        try
        {
            using var process = Process.GetProcessById(pid);
            return new ProcessFacts(pid, parent, process.ProcessName, path, started, app);
        }
        catch (Exception ex) when (ex is ArgumentException or InvalidOperationException) { return null; /* it has ended: there is nothing to name */ }
    }

    public long Started(int pid)
    {
        var handle = OpenProcess(QueryLimitedInformation, false, pid);
        if (handle == IntPtr.Zero) return 0;
        try { return StartOf(handle); }
        finally { CloseHandle(handle); }
    }

    public static FileFacts? File(string path)
    {
        try
        {
            var info = FileVersionInfo.GetVersionInfo(path);
            return new FileFacts(info.ProductName, info.FileDescription, info.CompanyName, PackagedApps.Name(path));
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return null; /* no names to read: the process name stands in */ }
    }

    private static long StartOf(IntPtr handle) => GetProcessTimes(handle, out var creation, out _, out _, out _) ? creation : 0;

    private const uint QueryLimitedInformation = 0x1000;
    /// <summary>PROCESS_BASIC_INFORMATION; only the parent's number is used.</summary>
    [StructLayout(LayoutKind.Sequential)] private struct BasicInformation { public IntPtr Exit, Peb, Affinity, Priority, Pid, Parent; }
    [DllImport("ntdll.dll")] private static extern int NtQueryInformationProcess(IntPtr process, int kind, out BasicInformation information, int size, out int length);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern int GetApplicationUserModelId(IntPtr process, ref int length, StringBuilder id);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
}

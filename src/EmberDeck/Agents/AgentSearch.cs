using System.Collections.Concurrent;
using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using EmberDeck.Services;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Agents;

/// <summary>Where the programs of the agents are looked for (tests bring folders of their own).</summary>
/// <param name="Path">The search path: EmberDeck's own and, for what was installed since it started, the one Windows gives new
/// programs now.</param>
internal sealed record SearchPlaces(string? Path, string LocalAppData, string AppData, string UserProfile)
{
    public static SearchPlaces Now() => new(CurrentPath(),
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));

    /// <summary>A program sees the search path as it was at its own start: a new installation is only on the one in the
    /// registry (of the account and of Windows, with %…% resolved by .NET).</summary>
    private static string CurrentPath()
    {
        static string? Read(EnvironmentVariableTarget target)
        {
            try { return Environment.GetEnvironmentVariable("PATH", target); }
            catch (System.Security.SecurityException ex) { Log.Swallow("agent-search", ex); return null; }
        }
        return string.Join(System.IO.Path.PathSeparator, new[] { Read(EnvironmentVariableTarget.Process), Read(EnvironmentVariableTarget.User), Read(EnvironmentVariableTarget.Machine) }.Where(path => !string.IsNullOrEmpty(path)));
    }
}

/// <summary>
/// Finds codex.exe and claude.exe: on the search path and where the official installers, npm and Windows' package manager put
/// them. Only a program file counts. "codex.cmd" and "claude.ps1" of npm are never started (cmd.exe would read the arguments
/// again); they only show where npm keeps the package.
/// </summary>
internal static class AgentSearch
{
    private static bool Arm => RuntimeInformation.OSArchitecture == Architecture.Arm64;
    /// <summary>How Codex names its builds for this PC; also its file in winget's package.</summary>
    internal static string CodexTarget => (Arm ? "aarch64" : "x86_64") + "-pc-windows-msvc";

    /// <param name="usable">Tests: what counts as a program (null: a file that is there).</param>
    public static string? Codex(SearchPlaces places, Func<string, bool>? usable = null) => CodexFiles(places).FirstOrDefault(usable ?? Usable);
    public static string? Claude(SearchPlaces places, Func<string, bool>? usable = null) => ClaudeFiles(places).FirstOrDefault(usable ?? Usable);

    /// <summary>Every folder a program is taken from: nothing a phone or tablet sends may get there (RemoteFolderSources). From the
    /// same two lists as the search, so a place that is added there is refused as well.</summary>
    public static IEnumerable<string> Folders(SearchPlaces places) =>
        CodexFiles(places).Concat(ClaudeFiles(places)).Select(file => Path.GetDirectoryName(file) ?? "").Concat(AgentProcesses.Entries(places.Path)).Distinct(StringComparer.OrdinalIgnoreCase);

    private static IEnumerable<string> CodexFiles(SearchPlaces places) =>
    [
        .. OnPath(places, "codex.exe"),
        Path.Combine(places.LocalAppData, "Programs", "OpenAI", "Codex", "bin", "codex.exe"),
        .. Npm(places, "codex.cmd", "@openai", "codex").SelectMany(CodexInPackage),
        .. Winget(places, "OpenAI.Codex", "codex.exe", "codex-" + CodexTarget + ".exe"),
        Path.Combine(places.LocalAppData, "Microsoft", "WindowsApps", "codex.exe"),
    ];

    private static IEnumerable<string> ClaudeFiles(SearchPlaces places) =>
    [
        .. Npm(places, null, "@anthropic-ai", "claude-code").Select(ClaudeInPackage),
        // The official installer; it leaves the search path alone.
        Path.Combine(places.UserProfile, ".local", "bin", "claude.exe"),
        .. OnPath(places, "claude.exe"),
        .. Npm(places, "claude.cmd", "@anthropic-ai", "claude-code").Select(ClaudeInPackage),
        .. Winget(places, "Anthropic.ClaudeCode", "claude.exe"),
        Path.Combine(places.LocalAppData, "Microsoft", "WindowsApps", "claude.exe"),
    ];

    private static string ClaudeInPackage(string package) => Path.Combine(package, "bin", "claude.exe");

    /// <summary>Older packages of Codex carry all platforms in vendor/, newer ones a package per platform
    /// (@openai/codex-win32-*); in it the program was in "codex" and is in "bin" since about 0.140.</summary>
    private static IEnumerable<string> CodexInPackage(string package) =>
        Folders(Path.Combine(package, "node_modules", "@openai"), "codex-win32-*").Append(package)
            .SelectMany(root => new[] { "bin", "codex" }.Select(folder => Path.Combine(root, "vendor", CodexTarget, folder, "codex.exe")));

    private static IEnumerable<string> OnPath(SearchPlaces places, string file) => AgentProcesses.Entries(places.Path).Select(entry => Path.Combine(entry, file));

    /// <summary>npm's own folder and, where npm keeps its programs elsewhere, the one its "codex.cmd" lies in.</summary>
    private static IEnumerable<string> Npm(SearchPlaces places, string? shim, string scope, string name)
    {
        IEnumerable<string> folders = [Path.Combine(places.AppData, "npm")];
        if (shim != null) folders = folders.Concat(AgentProcesses.Entries(places.Path).Where(entry => File.Exists(Path.Combine(entry, shim))));
        return folders.Select(folder => Path.Combine(folder, "node_modules", scope, name));
    }

    /// <summary>winget puts a link into its links folder. Where Windows refuses that (without developer mode or administrator
    /// rights) it leaves the package's folder alone on the search path, and the file in it keeps its own name.</summary>
    private static IEnumerable<string> Winget(SearchPlaces places, string package, string link, params string[] others)
    {
        var root = Path.Combine(places.LocalAppData, "Microsoft", "WinGet");
        return Folders(Path.Combine(root, "Packages"), package + "_*").SelectMany(folder => others.Prepend(link).Select(file => Path.Combine(folder, file)))
            .Prepend(Path.Combine(root, "Links", link));
    }

    private static string[] Folders(string parent, string pattern)
    {
        try { return Directory.Exists(parent) ? Directory.GetDirectories(parent, pattern) : []; }
        // The agent may then show as missing although it is there.
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Swallow("agent-search", ex); return []; }
    }

    /// <summary>A file that is there: no link whose program is gone, and no app link of the Store that was not seen to start
    /// (<see cref="ProveAsync"/>).</summary>
    private static bool Usable(string path)
    {
        try
        {
            var file = new FileInfo(path);
            if (!file.Exists) return false;
            if (!file.Attributes.HasFlag(FileAttributes.ReparsePoint)) return true;
            return file.LinkTarget == null ? Proven.GetValueOrDefault(path) : file.ResolveLinkTarget(returnFinalTarget: true)?.Exists == true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException) { return false; }
    }

    /* ---------------- app links of the Microsoft Store ---------------- */

    private static string Apps => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "WindowsApps");
    /// <summary>Windows' package manager is such a link too; Windows itself keeps it working. Only a real one: every program of this
    /// account can put a file of that name there.</summary>
    public static string? Winget() => Winget(Path.Combine(Apps, "winget.exe"));
    internal static string? Winget(string path) => IsAppLink(path) ? path : null;
    private static bool IsAppLink(string path)
    {
        using var found = FindFirstFile(path, out var file);
        return !found.IsInvalid && ((FileAttributes)file.Attributes).HasFlag(FileAttributes.ReparsePoint) && file.ReparseTag == AppExecLink;
    }
    /// <summary>IO_REPARSE_TAG_APPEXECLINK.</summary>
    private const uint AppExecLink = 0x8000001B;
    [StructLayout(LayoutKind.Sequential, Pack = 4, CharSet = CharSet.Unicode)] // (its times are two 32-bit halves each)
    private struct FoundFile
    {
        public uint Attributes;
        public long Created, Accessed, Written;
        public uint SizeHigh, SizeLow, ReparseTag, Reserved;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)] public string ShortName;
    }
    private sealed class FindHandle() : SafeHandleZeroOrMinusOneIsInvalid(ownsHandle: true)
    {
        protected override bool ReleaseHandle() => FindClose(handle);
    }
    [DllImport("kernel32.dll", EntryPoint = "FindFirstFileW", CharSet = CharSet.Unicode, SetLastError = true)] private static extern FindHandle FindFirstFile(string name, out FoundFile found);
    [DllImport("kernel32.dll")] private static extern bool FindClose(IntPtr find);
    /// <summary>The app link of this name, when there is one.</summary>
    public static string? AppLink(string file) => Path.Combine(Apps, file) is var path && File.Exists(path) ? path : null;

    /// <summary>App links by whether they started once in this run of EmberDeck.</summary>
    private static readonly ConcurrentDictionary<string, bool> Proven = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>An app link is an empty file that can lead nowhere or to a program that refuses others: it counts only after
    /// "--version" answered once like the program itself. True when it is one to use from now on. A refusal is remembered, so
    /// not every check starts it; being slow once is none.</summary>
    /// <param name="again">A person asked: a refused one gets another chance.</param>
    public static async Task<bool> ProveAsync(AgentSystem system, string file, string name, bool again = false)
    {
        if (system.AppLink(file) is not { } path || Proven.TryGetValue(path, out var known) && (known || !again)) return false;
        try { Proven[path] = VersionOf((await system.Run(Hidden(path, "--version"), VersionLimit)).Output, name) != null; }
        catch (TimeoutException ex) { Log.Swallow("agent-search", ex); return false; }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException) { Proven[path] = false; Log.Swallow("agent-search", ex); }
        return Proven[path];
    }

    /* ---------------- version ---------------- */

    internal static readonly TimeSpan VersionLimit = TimeSpan.FromSeconds(15);
    internal static ProcessStartInfo Hidden(string program, params string[] arguments)
    {
        var start = new ProcessStartInfo(program) { CreateNoWindow = true, WorkingDirectory = AgentProcesses.NeutralFolder };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        return start;
    }
    /// <summary>The version in what a program says of itself ("2.1.337 (Claude Code)", "codex-cli 0.177.4"), only when it also
    /// says its name.</summary>
    internal static string? VersionOf(string output, string name) =>
        output.Contains(name, StringComparison.OrdinalIgnoreCase) && Regex.Match(output, @"\b\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[0-9A-Za-z.]{1,20})?\b", RegexOptions.CultureInvariant) is { Success: true } match ? match.Value : null;
}

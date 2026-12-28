using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>A running game: what the dashboard shows (<paramref name="Info"/>, the only part that leaves the host), and
/// every process of that game whose frames count for FPS.</summary>
/// <param name="MonitorId">Exactly the <see cref="MonitorInfo.Id"/> of the monitor the game's largest window is on; the
/// last one known while it has no window (minimised, loading) or its monitor is gone, null while unknown. It may name a
/// monitor that is not connected, for a moment also only the screen (<c>\\.\DISPLAY1</c>) when Windows names no monitor for
/// it: compare it with the connected ones before acting on it.</param>
public sealed record RunningGame(object Info, int[] Pids, string Id, string Title, string? MonitorId);

// Which game is running, on any PC and with any launcher. Three tiers, best first:
//  1. a process inside a known game: Steam, Epic, Ubisoft, the Console library, or Windows' own list of recognised
//     games (GameConfigStore, also covers Battle.net, EA, Xbox and others);
//  2. a process inside a typical game folder (steamapps\common, XboxGames, Epic Games, EA Games, …);
//  3. any other fullscreen window in the foreground that keeps rendering frames (browsers, players excluded).
// Paths come from QueryFullProcessImageName with limited access, which also works for games protected by
// anti-cheat or started with other rights (reading the main module does not). A detected game stays detected
// while its process runs, also minimised or while loading without a window.
public sealed partial class GameService
{
    internal sealed record ProcessView(int Pid, string Name, string? Path, long Created, bool Window, bool Foreground, bool Fullscreen, int Fps, IntPtr Monitor = default, long Area = 0);
    internal sealed record Detection(GameEntry Game, int Pid, long Created, int Tier);

    private GameEntry[] _detectOnly = [];
    private DateTimeOffset _detectRefreshed;
    private Detection? _current;
    private (string Id, DateTimeOffset At)? _launched;
    private volatile RunningGame? _runningGame;
    private DateTimeOffset _scannedGames;

    /// <summary>Frames per process in the last second (FpsService), used to find the rendering process and unknown
    /// fullscreen games; asked only while <see cref="FramesNeeded"/> says so (a game runs, or a program covers its screen
    /// in the foreground).</summary>
    public Func<IReadOnlyDictionary<int, int>> Presenting { get; set; } = () => new Dictionary<int, int>();

    /// <summary>The running game, scanned at most every 3 s. While a lease (<see cref="Watch"/>) scans, this waits for
    /// that scan and takes its result.</summary>
    public RunningGame? Running()
    {
        lock (_scanGate) return _clock.GetUtcNow() - _scannedGames < TimeSpan.FromSeconds(3) ? _runningGame : ScanNow();
    }

    /// <summary>One scan, only under <see cref="_scanGate"/>. One that throws or gets no complete window list changes
    /// nothing: what ran before still counts as running, and nobody is told anything.</summary>
    private RunningGame? ScanNow()
    {
        _scannedGames = _clock.GetUtcNow();
        var known = _sight.Known();
        var launched = _launched is { } last && DateTimeOffset.UtcNow - last.At < TimeSpan.FromMinutes(5) ? last.Id : null;
        if (_sight.Processes() is not { } processes) return _runningGame;
        var foreground = processes.FirstOrDefault(p => p.Foreground);
        if (FramesNeeded(_current != null, foreground, Environment.ProcessId) != FrameLevel.None) processes = WithFrames(processes, Presenting());
        var detection = Pick(processes, known, _current, launched, _sight.SteamApp(), ProcessTitle);
        // What the frame counter listens to until the next scan: everything for a game, the kernel's flips for a
        // program in full screen (an unknown game there is noticed), nothing otherwise.
        Frames = FramesNeeded(detection != null, foreground, Environment.ProcessId);
        FramesWanted?.Invoke(Frames);
        var before = _runningGame;
        var running = detection == null ? null : Describe(detection, processes, before);
        // A game that ended may have changed its library entry (last played): read the libraries again.
        if (detection == null && _current != null) _refreshed = default;
        _current = detection;
        _runningGame = running;
        if (Differs(before, running)) Report(running);
        return running;
    }

    private RunningGame Describe(Detection detection, List<ProcessView> processes, RunningGame? before)
    {
        var game = detection.Game;
        var name = processes.FirstOrDefault(p => p.Pid == detection.Pid)?.Name ?? "";
        var family = Family(processes, detection);
        // Minimised or loading: the monitor it was on last. The next game starts without one.
        var monitor = MonitorOf(processes, family, detection.Pid) is var handle and not 0 ? _sight.MonitorId(handle) : null;
        return new RunningGame(new { game.Id, game.Title, game.Source, artwork = _sight.Artwork(game), process = name }, family, game.Id, game.Title,
            monitor ?? (before?.Id == game.Id ? before.MonitorId : null));
    }

    /// <summary>The graphics events frame measuring needs after the last scan (FpsService.Want); all until the first.</summary>
    public FrameLevel Frames { get; private set; } = FrameLevel.Full;

    /// <summary>Frames are needed for a detected game (frame rate, the rendering process) and for a program in the
    /// foreground that covers its screen (it may be an unknown game; EmberDeck's own deck, browsers and players are not).
    /// Otherwise nothing renders that could become a game, and neither the system service is asked nor are graphics
    /// events counted.</summary>
    internal static FrameLevel FramesNeeded(bool gameDetected, ProcessView? foreground, int ownPid) =>
        gameDetected ? FrameLevel.Full
        : foreground is { Window: true, Fullscreen: true } p && p.Pid != ownPid && !NotGameProcesses.Contains(p.Name) && !HelperName.IsMatch(p.Name) ? FrameLevel.Candidate
        : FrameLevel.None;

    /// <summary>The process list with the frames per process of the last second.</summary>
    internal static List<ProcessView> WithFrames(List<ProcessView> processes, IReadOnlyDictionary<int, int> presenting) =>
        presenting.Count == 0 ? processes : [.. processes.Select(p => presenting.TryGetValue(p.Pid, out var fps) ? p with { Fps = fps } : p)];

    private GameEntry[]? _knownFrom;
    private GameEntry[] _known = [];

    /// <summary>Library plus Windows' game list. The same array is returned while neither changed, so the detection
    /// index built from it is reused (<see cref="CachedIndex"/>).</summary>
    private GameEntry[] Known()
    {
        var installed = Installed();
        var changed = !ReferenceEquals(_knownFrom, installed);
        if (LibraryDue(_detectRefreshed, DateTimeOffset.UtcNow))
        {
            _detectRefreshed = DateTimeOffset.UtcNow;
            // Ubisoft and Windows-recognised games are part of the library now; Game Bar entries inside a launcher's
            // folder are still known here, so their process is matched even when the library left them out.
            _detectOnly = [.. ReadGameConfigStore().Where(g => !installed.Any(i => i.Id == g.Id))];
            changed = true;
        }
        if (!changed) return _known;
        _knownFrom = installed;
        // Tools that Steam installs like games (Wallpaper Engine renders all the time) are never a running game.
        return _known = [.. installed.Where(g => !NotGames.Contains(g.Id)), .. _detectOnly];
    }

    // ---------- Decision (pure, tested) ----------

    // Helpers that run next to a game but are not the game.
    private static readonly Regex HelperName = new(@"(?i)crash|report|unins|setup|redist|helper|easyanticheat|battleye|beservice|launcher|updater|bootstrap|cefprocess|webhelper|prereq|start_protected_game|overlay|activationui|touchup", RegexOptions.Compiled);
    // Programs that render frames or run fullscreen without being games.
    private static readonly HashSet<string> NotGameProcesses = new(StringComparer.OrdinalIgnoreCase)
    {
        "explorer", "dwm", "EmberDeck", "msedgewebview2", "msedge", "chrome", "firefox", "opera", "opera_gx", "brave", "vivaldi", "iexplore",
        "Discord", "Spotify", "vlc", "mpc-hc", "mpc-hc64", "mpc-be64", "mpv", "PotPlayerMini64", "PotPlayer64", "wmplayer", "Microsoft.Media.Player", "Video.UI",
        "obs64", "obs32", "Teams", "ms-teams", "Zoom", "slack", "Code", "devenv", "steam", "steamwebhelper", "gameoverlayui", "gameoverlayui64",
        "EpicGamesLauncher", "EpicWebHelper", "Battle.net", "Agent", "EADesktop", "EABackgroundService", "upc", "UbisoftConnect", "XboxPcApp", "GameBar",
        "GameBarFTServer", "ApplicationFrameHost", "TextInputHost", "SearchHost", "StartMenuExperienceHost", "ShellExperienceHost", "LockApp", "Photos",
        "Microsoft.Photos", "POWERPNT", "mstsc", "vmconnect", "wallpaper32", "wallpaper64", "webwallpaper32", "ui32", "nvcontainer", "NVIDIA Overlay",
        "RadeonSoftware", "AMDRSServ", "rtss", "MSIAfterburner", "SystemSettings", "Taskmgr", "WindowsTerminal", "conhost", "powershell", "pwsh", "cmd",
        "claude", "codex", "parsecd", "sunshine", "Moonlight",
    };
    // Typical game folders; the folder after the marker is the game.
    private static readonly string[] GameFolders = [@"\steamapps\common\", @"\XboxGames\", @"\Epic Games\", @"\GOG Games\", @"\GOG Galaxy\Games\", @"\Riot Games\", @"\Ubisoft Game Launcher\games\", @"\EA Games\", @"\Origin Games\", @"\Rockstar Games\"];
    private static readonly HashSet<string> NotGameFolders = new(StringComparer.OrdinalIgnoreCase) { "Steamworks Shared", "Epic Online Services", "Launcher", "Social Club", "DirectXRedist", "Riot Client" };

    private sealed record KnownGame(GameEntry Game, string? Root, string[] Exes, bool Library);

    internal static Detection? Pick(IReadOnlyList<ProcessView> processes, IReadOnlyList<GameEntry> known, Detection? current, string? launchedId, string? steamApp, Func<ProcessView, string> title)
    {
        // Stays detected while that very process runs (pid and start time; a reused pid is a different process).
        // A game found only by its fullscreen rendering stays while it still has a window.
        if (current != null && processes.FirstOrDefault(p => p.Pid == current.Pid && p.Created == current.Created) is { } alive && (current.Tier < 3 || alive.Window))
        {
            // Same game, but follow the process that renders with a window (e.g. the client behind an anti-cheat
            // wrapper that appeared first), so the game stays detected when the wrapper exits.
            if (alive.Fps == 0 || !alive.Window)
            {
                var self = Index([current.Game]).Single();
                var renderer = processes.Where(p => p.Pid != alive.Pid && p.Window && p.Fps > 0 && p.Path != null && !HelperName.IsMatch(p.Name) && Belongs(Normalize(p.Path), self))
                    .OrderByDescending(p => p.Fps).FirstOrDefault();
                if (renderer != null) return current with { Pid = renderer.Pid, Created = renderer.Created };
            }
            return current;
        }
        var index = CachedIndex(known);
        Detection? best = null;
        var bestScore = int.MinValue;
        foreach (var p in processes)
        {
            if (!(p.Window || p.Fps > 0) || NotGameProcesses.Contains(p.Name) || HelperName.IsMatch(p.Name) || InInstallerFolder(p.Path)) continue;
            var (game, tier) = Match(p, index, steamApp);
            if (game == null) continue;
            var score = (4 - tier) * 30 + (p.Fps > 0 ? 100 + Math.Min(p.Fps, 300) : 0) + (p.Foreground ? 50 : 0) + (p.Fullscreen ? 20 : 0) + (p.Window ? 10 : 0) + (game.Id == launchedId ? 200 : 0);
            if (score > bestScore) { bestScore = score; best = new Detection(game, p.Pid, p.Created, tier); }
        }
        if (best != null) return best;
        var generic = processes.FirstOrDefault(p => p.Foreground && p.Fullscreen && p.Window && p.Fps >= 20
            && !NotGameProcesses.Contains(p.Name) && !HelperName.IsMatch(p.Name) && !InWindowsFolder(p.Path));
        if (generic == null) return null;
        var root = generic.Path is { } path ? Path.GetDirectoryName(path) ?? "" : "";
        return new Detection(new GameEntry("app:" + Hash(generic.Path ?? generic.Name), title(generic), "Windows", root, generic.Path is null ? "[]" : JsonSerializer.Serialize(new[] { generic.Path }), ""), generic.Pid, generic.Created, 3);
    }

    /// <summary>All processes of the detected game (its rendering process may differ from the one with the window).</summary>
    internal static int[] Family(IReadOnlyList<ProcessView> processes, Detection detection)
    {
        var game = Index([detection.Game]).Single();
        return processes.Where(p => p.Pid == detection.Pid || (p.Path != null && Belongs(Normalize(p.Path), game))).Select(p => p.Pid).Distinct().ToArray();
    }

    private sealed record IndexFor(IReadOnlyList<GameEntry> Known, KnownGame[] Index);
    private static IndexFor? _lastIndex;
    /// <summary>The index of the last list again when the list is the same (normalized folders and parsed executables
    /// per game; rebuilt only when the library changed).</summary>
    private static KnownGame[] CachedIndex(IReadOnlyList<GameEntry> known)
    {
        if (_lastIndex is { } last && ReferenceEquals(last.Known, known)) return last.Index;
        var index = Index(known);
        _lastIndex = new IndexFor(known, index);
        return index;
    }
    internal static bool IndexReused(IReadOnlyList<GameEntry> known) => _lastIndex is { } last && ReferenceEquals(last.Known, known);

    // Games Windows reports or that were added by hand match only by their EXE: their folder may be a drive root or a
    // collection folder, and then every program from there would count as that game.
    private static KnownGame[] Index(IReadOnlyList<GameEntry> known) => known.Select(g => new KnownGame(g,
        g.Id.StartsWith("win:", StringComparison.Ordinal) || g.Id.StartsWith("manual:", StringComparison.Ordinal) ? null : Root(g.InstallPath),
        Exes(g), !g.Id.StartsWith("win:", StringComparison.Ordinal))).ToArray();

    private static (GameEntry? Game, int Tier) Match(ProcessView p, KnownGame[] index, string? steamApp)
    {
        if (p.Path != null)
        {
            var path = Normalize(p.Path);
            // Libraries before Windows' list; within one, the most specific folder.
            foreach (var library in new[] { true, false })
            {
                KnownGame? found = null;
                foreach (var g in index)
                    if (g.Library == library && Belongs(path, g) && (found == null || (g.Root?.Length ?? 0) > (found.Root?.Length ?? 0))) found = g;
                if (found != null) return (found.Game, 1);
            }
            return FolderGame(path) is { } folder ? (folder, 2) : (null, 0);
        }
        // Path unreadable (rare): a library executable name, or Steam's running app for a window that renders.
        var byName = index.Where(g => g.Exes.Any(e => Path.GetFileNameWithoutExtension(e).Equals(p.Name, StringComparison.OrdinalIgnoreCase))).Take(2).ToArray();
        if (byName.Length == 1) return (byName[0].Game, 1);
        if (steamApp != null && p.Window && p.Fps > 0 && index.FirstOrDefault(g => g.Game.Id == "steam:" + steamApp) is { } steam) return (steam.Game, 1);
        return (null, 0);
    }

    private static bool Belongs(string normalizedPath, KnownGame game) =>
        (game.Root != null && normalizedPath.StartsWith(game.Root, StringComparison.OrdinalIgnoreCase))
        || game.Exes.Any(e => string.Equals(e, normalizedPath, StringComparison.OrdinalIgnoreCase));

    internal static GameEntry? FolderGame(string path)
    {
        foreach (var marker in GameFolders)
        {
            var i = path.IndexOf(marker, StringComparison.OrdinalIgnoreCase);
            if (i < 0) continue;
            var start = i + marker.Length;
            var end = path.IndexOf('\\', start);
            if (end <= start) continue;
            var title = path[start..end];
            if (NotGameFolders.Contains(title)) return null;
            return new GameEntry("folder:" + Hash(path[..end]), title, "Spiel", path[..end], "[]", "");
        }
        return null;
    }

    private static string Normalize(string path)
    {
        if (path.StartsWith(@"\\?\", StringComparison.Ordinal)) path = path[4..];
        try { return Path.GetFullPath(path); } catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException) { return path; }
    }
    /// <summary>The install folder as a match root; a drive root or a folder directly below it ("D:\\Games") is too wide.</summary>
    internal static string? Root(string folder)
    {
        if (string.IsNullOrWhiteSpace(folder)) return null;
        var normalized = Normalize(folder);
        if (!Path.IsPathFullyQualified(normalized)) return null;
        var root = normalized.TrimEnd('\\', '/') + '\\';
        return root.Count(c => c is '\\' or '/') < 3 ? null : root;
    }
    private static string[] Exes(GameEntry game)
    {
        try { return (JsonSerializer.Deserialize<string[]>(game.Executables) ?? []).Where(e => !string.IsNullOrWhiteSpace(e)).Select(e => Path.IsPathFullyQualified(e) ? Normalize(e) : e).ToArray(); }
        catch (Exception ex) when (ex is JsonException or ArgumentException) { return []; }
    }
    // EA/Origin activation and install helpers live in "__Installer" inside the game folder.
    private static bool InInstallerFolder(string? path) => path != null && path.Contains(@"\__Installer\", StringComparison.OrdinalIgnoreCase);
    private static bool InWindowsFolder(string? path) => path != null && Normalize(path).StartsWith(Environment.GetFolderPath(Environment.SpecialFolder.Windows) + '\\', StringComparison.OrdinalIgnoreCase);
    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value.ToLowerInvariant())))[..16];

    // ---------- Sources that are only used for detection ----------

    /// <summary>Windows' own list of recognised games (Game Bar / Game Mode), with the executable it matched.</summary>
    internal static GameEntry[] ReadGameConfigStore()
    {
        var games = new List<GameEntry>();
        try
        {
            using var children = Registry.CurrentUser.OpenSubKey(@"System\GameConfigStore\Children");
            if (children == null) return [];
            foreach (var name in children.GetSubKeyNames())
            {
                using var key = children.OpenSubKey(name);
                if (key?.GetValue("MatchedExeFullPath") is not string exe || key.GetValue("Type") is not int type || type != 1) continue;
                if (!Path.IsPathFullyQualified(exe) || !File.Exists(exe)) continue; // uninstalled games stay in the list
                games.Add(new GameEntry("win:" + Hash(exe), ExecutableTitle(exe), "Windows", Path.GetDirectoryName(exe) ?? "", JsonSerializer.Serialize(new[] { exe }), ""));
            }
        }
        // The games read so far stay; the other libraries are not affected.
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException or ArgumentException) { Log.Swallow("games-windows", ex); }
        return games.ToArray();
    }

    /// <summary>Games installed through Ubisoft Connect (registry of the launcher).</summary>
    internal static GameEntry[] ReadUbisoft()
    {
        var games = new List<GameEntry>();
        try
        {
            using var installs = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs");
            if (installs == null) return [];
            foreach (var id in installs.GetSubKeyNames())
            {
                using var key = installs.OpenSubKey(id);
                if (key?.GetValue("InstallDir") is not string dir) continue;
                dir = dir.Replace('/', '\\').TrimEnd('\\');
                if (!Path.IsPathFullyQualified(dir) || !Directory.Exists(dir)) continue;
                games.Add(new GameEntry("ubisoft:" + id, Path.GetFileName(dir), "Ubisoft Connect", dir, "[]", ""));
            }
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException or ArgumentException) { Log.Swallow("games-ubisoft", ex); }
        return games.ToArray();
    }

    /// <summary>A readable name for an executable: product name, description, or the game folder.</summary>
    internal static string ExecutableTitle(string exe)
    {
        try
        {
            var info = FileVersionInfo.GetVersionInfo(exe);
            if (OwnTitle(info.ProductName, info.FileDescription) is { } title) return title;
        }
        catch (Exception ex) when (ex is FileNotFoundException or IOException or UnauthorizedAccessException or ArgumentException) { /* no version information: the folder name below */ }
        var folder = Path.GetDirectoryName(exe);
        while (folder != null && Path.GetFileName(folder) is "Win64" or "Win32" or "x64" or "x86" or "Binaries" or "bin" or "Bin" or "Retail" or "Content")
            folder = Path.GetDirectoryName(folder);
        return folder != null && Path.GetFileName(folder) is { Length: > 0 } name ? name : Path.GetFileNameWithoutExtension(exe);
    }
    /// <summary>The first of the names in a program's file that is really its own (not its game engine's), or null.</summary>
    internal static string? OwnTitle(params string?[] names) => names.Select(n => n?.Trim())
        .FirstOrDefault(n => n is { Length: > 1 and <= 80 } text && !text.Contains("Unreal Engine", StringComparison.OrdinalIgnoreCase) && !text.Equals("Unity Player", StringComparison.OrdinalIgnoreCase));
    private static string ProcessTitle(ProcessView p) => p.Path != null ? ExecutableTitle(p.Path) : p.Name;

    // ---------- Windows: processes and windows ----------

    private static readonly ImageCache Images = new(ImageInfo);

    /// <summary>Processes with their windows; frames are added afterwards only when needed (<see cref="WithFrames"/>).</summary>
    /// <returns>null when Windows broke off the window list: "no window" would then be a guess.</returns>
    private static List<ProcessView>? Snapshot()
    {
        if (TopWindows(out var foreground) is not { } windows) return null;
        var list = new List<ProcessView>();
        // The list the activity reader already took in this update; only processes not seen before are opened.
        var processes = ProcessList.Current();
        lock (Images)
        {
            foreach (var (pid, name) in processes)
            {
                if (pid <= 4) continue;
                var (path, created) = Images.Get(pid, name);
                var window = windows.TryGetValue(pid, out var view);
                list.Add(new ProcessView(pid, name, path, created, window, pid == foreground, view.Full, 0, view.Monitor, view.Area));
            }
            Images.Keep(processes.Select(p => p.Pid).ToHashSet());
        }
        return list;
    }

    private static (string? Path, long Created) ImageInfo(int pid)
    {
        var handle = OpenProcess(ProcessQueryLimitedInformation, false, pid);
        if (handle == IntPtr.Zero) return (null, 0);
        try
        {
            var buffer = new StringBuilder(1024);
            var size = buffer.Capacity;
            var path = QueryFullProcessImageName(handle, 0, buffer, ref size) ? buffer.ToString(0, size) : null;
            return (path, GetProcessTimes(handle, out var creation, out _, out _, out _) ? creation : 0);
        }
        finally { CloseHandle(handle); }
    }

    /// <summary>Visible top-level windows per process (owned, tool, cloaked and tiny windows excluded): whether one of them
    /// covers its whole monitor, and the monitor and size of the largest; plus the process of the foreground window. Null
    /// when Windows did not finish the list.</summary>
    private static Dictionary<int, WindowView>? TopWindows(out int foreground)
    {
        var result = new Dictionary<int, WindowView>();
        GetWindowThreadProcessId(GetForegroundWindow(), out var foregroundPid);
        foreground = (int)foregroundPid;
        var complete = EnumWindows((hwnd, _) =>
        {
            if (!IsWindowVisible(hwnd) || GetWindow(hwnd, GwOwner) != IntPtr.Zero) return true;
            if ((GetWindowLongPtr(hwnd, GwlExStyle).ToInt64() & WsExToolWindow) != 0) return true;
            if (DwmGetWindowAttribute(hwnd, DwmwaCloaked, out var cloaked, sizeof(int)) == 0 && cloaked != 0) return true;
            if (!GetWindowRect(hwnd, out var rect) || rect.Right - rect.Left < 160 || rect.Bottom - rect.Top < 120) return true;
            GetWindowThreadProcessId(hwnd, out var pid);
            var monitor = MonitorFromWindow(hwnd, MonitorDefaultToNearest);
            var info = new MonitorArea { Size = Marshal.SizeOf<MonitorArea>() };
            var full = GetMonitorInfo(monitor, ref info) && rect.Left <= info.Monitor.Left && rect.Top <= info.Monitor.Top && rect.Right >= info.Monitor.Right && rect.Bottom >= info.Monitor.Bottom;
            var view = new WindowView(full, monitor, (long)(rect.Right - rect.Left) * (rect.Bottom - rect.Top));
            result[(int)pid] = result.TryGetValue((int)pid, out var before) ? before.With(view) : view;
            return true;
        }, IntPtr.Zero);
        if (complete) return result;
        Log.Warn("games-window-list", new System.ComponentModel.Win32Exception());
        return null;
    }

    /// <summary>The id MonitorService gives this monitor, read fresh; null when the handle is no longer valid (the
    /// screens changed since the window list was read).</summary>
    private static string? MonitorIdOf(IntPtr monitor)
    {
        var info = new MonitorArea { Size = Marshal.SizeOf<MonitorArea>() };
        return GetMonitorInfo(monitor, ref info) ? MonitorService.IdOf(info.Device) : null;
    }

    private const uint ProcessQueryLimitedInformation = 0x1000, GwOwner = 4, MonitorDefaultToNearest = 2;
    private const int GwlExStyle = -20, DwmwaCloaked = 14;
    private const long WsExToolWindow = 0x80;
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct MonitorArea { public int Size; public Rect Monitor, Work; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Device; }
    private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr state);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder name, ref int size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool GetProcessTimes(IntPtr process, out long creation, out long exit, out long kernel, out long user);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("user32.dll", SetLastError = true)] private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr hwnd, uint command);
    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] private static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorArea info);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr hwnd, int attribute, out int value, int size);
}

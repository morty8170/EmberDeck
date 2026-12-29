using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.ExceptionServices;
using System.Runtime.InteropServices.ComTypes;
using System.Security.Cryptography;
using System.Text;
using Windows.ApplicationModel;
using Windows.Management.Deployment;

namespace EmberDeck.Services.Steps;

/// <summary>A link of the Start menu as it stands there; an app of the Microsoft Store or Windows; a program with a window
/// open now (its file, or its app id).</summary>
public sealed record ProgramLink(string Name, string Target, string Arguments, string WorkingDirectory);
public sealed record ProgramPackage(string Name, string AppId);
public sealed record OpenProgram(string? Path, string? AppId);

/// <summary>
/// The programs the shortcut editor offers instead of a file dialog: what the Start menu links to, the apps of Windows and
/// the Store, and what is open now, open ones first. For the PC's panel only (never on a device's command table). Reads,
/// never starts anything; no window title leaves the host, and no program name goes into a log or report. What it answers
/// is an ordinary step ("app" or "package"), so every rule of a start holds for it.
/// </summary>
public sealed class ProgramList(Func<IReadOnlyList<ProgramLink>> links, Func<Task<IReadOnlyList<ProgramPackage>>> packages, Func<IReadOnlyList<OpenProgram>> open,
    Func<string, byte[]?> programIcon, Func<string, Task<byte[]?>> appIcon)
{
    private const int MaxPrograms = 1000, MaxIcon = 200_000;

    private sealed record Item(string Id, string Name, string Type, string Target, string? Arguments, string? WorkingDirectory);
    private readonly SemaphoreSlim _gate = new(1, 1);
    private List<Item>? _installed;
    private Dictionary<string, Item> _listed = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string?> _icons = new(StringComparer.Ordinal);

    /// <summary><c>{ programs: [{ id, name, type, target, arguments?, workingDirectory?, process?, open }] }</c>. The
    /// installed ones are read once per run of EmberDeck (<paramref name="renew"/>: again), the open ones every time.
    /// <c>process</c>: the name under which the program in front is recognised.</summary>
    public Task<object> ReadAsync(bool renew = false) => Task.Run(() => ReadNowAsync(renew)); // seconds the first time: never on the window's thread
    private async Task<object> ReadNowAsync(bool renew)
    {
        // Reading anew takes seconds: outside the gate, so that icons and the list as it was are answered meanwhile.
        var fresh = renew ? await InstalledAsync() : null;
        await _gate.WaitAsync();
        try
        {
            _installed = fresh ?? _installed ?? await InstalledAsync();
            var running = Try(open) ?? [];
            var items = _installed.ToList();
            // A program without a link (portable, a tool): offered while it is open, named by its file.
            foreach (var path in running.Select(o => o.Path).OfType<string>().Distinct(StringComparer.OrdinalIgnoreCase))
                if (!items.Any(i => Same(i.Target, path)) && Program(new ProgramLink(NameOf(path), path, "", "")) is { } found) items.Add(found);
            _listed = items.ToDictionary(i => i.Id, StringComparer.Ordinal);
            bool Open(Item item) => running.Any(o => item.Type == "app" ? o.Path != null && Same(o.Path, item.Target) : o.AppId == item.Target);
            return new
            {
                programs = items.Select(item => (Item: item, Open: Open(item))).OrderByDescending(p => p.Open).ThenBy(p => p.Item.Name, StringComparer.CurrentCultureIgnoreCase).Take(MaxPrograms)
                    .Select(p => new
                    {
                        id = p.Item.Id, name = p.Item.Name, type = p.Item.Type, target = p.Item.Target, arguments = p.Item.Arguments, workingDirectory = p.Item.WorkingDirectory,
                        process = p.Item.Type == "app" ? ActivityService.Normalize(Path.GetFileName(p.Item.Target)) : null, open = p.Open,
                    }).ToArray(),
            };
        }
        finally { _gate.Release(); }
    }

    /// <summary>The icon of a listed program as a PNG data URI, or null; any other id reads nothing, so the interface cannot
    /// have an icon read from a path of its own.</summary>
    public async Task<string?> IconAsync(string id)
    {
        await _gate.WaitAsync();
        try
        {
            if (!_listed.TryGetValue(id, out var item)) return null;
            if (_icons.TryGetValue(id, out var known)) return known;
            byte[]? png = null;
            try { png = item.Type == "app" ? await Task.Run(() => programIcon(item.Target)) : await appIcon(item.Target); }
            catch (Exception ex) when (Expected(ex)) { Log.Swallow("program-icon", ex); }
            // One that could not be read may be there the next time (an update of the app was running).
            return png is { Length: > 0 and < MaxIcon } ? _icons[id] = "data:image/png;base64," + Convert.ToBase64String(png) : null;
        }
        finally { _gate.Release(); }
    }

    private async Task<List<Item>> InstalledAsync()
    {
        var linked = Task.Run(() => (Try(links) ?? []).Select(Program).OfType<Item>().ToList());
        var found = new List<Item>();
        try { found.AddRange((await packages()).Select(App).OfType<Item>()); }
        catch (Exception ex) when (Expected(ex)) { Log.Swallow("program-packages", ex); }
        return [.. (await linked).Concat(found).DistinctBy(i => i.Id)];
    }

    private static IReadOnlyList<T>? Try<T>(Func<IReadOnlyList<T>> read)
    {
        try { return read(); }
        catch (Exception ex) when (Expected(ex)) { Log.Swallow("program-list", ex); return null; }
    }
    /// <summary>What Windows and its COM objects say when something cannot be read (a cast: the object lacks an interface).</summary>
    internal static bool Expected(Exception ex) => ex is IOException or UnauthorizedAccessException or InvalidOperationException or COMException or InvalidCastException or ArgumentException or System.ComponentModel.Win32Exception;

    private static readonly string[] Removers = ["uninstall", "deinstall", "entfernen"];
    /// <summary>A link to a program that can start as a step; null for anything else (a manual, a web page, an uninstaller, a
    /// program that is gone or on the network, whose address is never touched).</summary>
    private static Item? Program(ProgramLink link)
    {
        if (string.IsNullOrWhiteSpace(link.Name) || Removers.Any(word => link.Name.Contains(word, StringComparison.OrdinalIgnoreCase))) return null;
        if (!Drive(link.Target) || !Path.GetExtension(link.Target).Equals(".exe", StringComparison.OrdinalIgnoreCase) || !File.Exists(link.Target)) return null;
        // The program's own folder is where it starts anyway; one on the network is left out.
        var folder = Drive(link.WorkingDirectory) && !Same(Path.TrimEndingDirectorySeparator(link.WorkingDirectory), Path.GetDirectoryName(link.Target) ?? "") ? link.WorkingDirectory : null;
        return Listed(new Item("", link.Name, "app", link.Target, string.IsNullOrWhiteSpace(link.Arguments) ? null : link.Arguments, folder));
    }
    private static Item? App(ProgramPackage package) => string.IsNullOrWhiteSpace(package.Name) ? null : Listed(new Item("", package.Name, "package", package.AppId, null, null));
    private static Item? Listed(Item item)
    {
        try { Step.Parse(Json(item)); }
        catch (InvalidDataException) { return null; }
        var key = item.Type + "\n" + item.Target.ToUpperInvariant() + "\n" + item.Arguments;
        return item with { Id = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(key)))[..16], Name = item.Name.Length > 100 ? item.Name[..100] : item.Name };
    }
    private static JsonObject Json(Item item)
    {
        var step = new JsonObject { ["type"] = item.Type, ["target"] = item.Target };
        if (item.Arguments != null) step["arguments"] = item.Arguments;
        if (item.WorkingDirectory != null) step["workingDirectory"] = item.WorkingDirectory;
        return step;
    }
    private static bool Drive(string path)
    {
        try { LauncherService.RequireDrivePath(path, "Programm"); return true; }
        catch (InvalidDataException) { return false; }
    }
    private static bool Same(string a, string b) => string.Equals(a, b, StringComparison.OrdinalIgnoreCase);
    private static string NameOf(string path)
    {
        var plain = Path.GetFileNameWithoutExtension(path);
        try { return Drive(path) && FileVersionInfo.GetVersionInfo(path).FileDescription is { } name && !string.IsNullOrWhiteSpace(name) ? name.Trim() : plain; }
        catch (Exception ex) when (Expected(ex)) { return plain; }
    }
}

/// <summary>Where the list comes from on this PC: the Start menu of the person and of all users, and the packaged apps.</summary>
public static class InstalledPrograms
{
    public static IReadOnlyList<ProgramLink> StartMenu() => StartMenu([Environment.GetFolderPath(Environment.SpecialFolder.Programs), Environment.GetFolderPath(Environment.SpecialFolder.CommonPrograms)]);
    internal static IReadOnlyList<ProgramLink> StartMenu(IReadOnlyList<string> folders) => OnShellThread(() => ReadLinks(folders));

    /// <summary>Runs this on a thread of its own: the shell's link object belongs to a single-threaded apartment.
    /// An error there goes back to the caller; left to the thread it would end EmberDeck.</summary>
    internal static T OnShellThread<T>(Func<T> read)
    {
        T found = default!;
        ExceptionDispatchInfo? error = null;
        var thread = new Thread(() =>
        {
            try { found = read(); }
            catch (Exception ex) { error = ExceptionDispatchInfo.Capture(ex); }
        }) { IsBackground = true };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        error?.Throw();
        return found;
    }

    private const int MaxDepth = 6;
    /// <summary>The link files of a folder and the folders in it. One folder that cannot be listed costs only itself, and one
    /// that is only a pointer (a junction) is not entered: it may lead back up, round in a circle or to the network.</summary>
    private static IEnumerable<string> LinkFiles(string folder, int depth = 0)
    {
        var files = new List<string>();
        var folders = new List<string>();
        try
        {
            foreach (var entry in new DirectoryInfo(folder).EnumerateFileSystemInfos("*", new EnumerationOptions { IgnoreInaccessible = true }))
                if (entry is FileInfo) { if (entry.Extension.Equals(".lnk", StringComparison.OrdinalIgnoreCase)) files.Add(entry.FullName); }
                else if (depth < MaxDepth && !entry.Attributes.HasFlag(FileAttributes.ReparsePoint)) folders.Add(entry.FullName);
        }
        catch (Exception ex) when (ProgramList.Expected(ex)) { Log.Swallow("program-folder", ex); }
        return files.Concat(folders.SelectMany(f => LinkFiles(f, depth + 1)));
    }

    /// <summary>The links below these folders, read as they stand: nothing is resolved, searched or contacted.</summary>
    internal static IReadOnlyList<ProgramLink> ReadLinks(IEnumerable<string> folders)
    {
        var found = new List<ProgramLink>();
        foreach (var file in folders.Where(f => f.Length > 0 && !LauncherService.IsNetworkPath(f) && Directory.Exists(f)).SelectMany(f => LinkFiles(f)).Take(3000))
        {
            object? link = null;
            try
            {
                link = new ShellLink();
                ((IPersistFile)link).Load(file, 0); // STGM_READ
                var shell = (IShellLink)link;
                string Read(Action<StringBuilder> fill) { var text = new StringBuilder(4096); fill(text); return Environment.ExpandEnvironmentVariables(text.ToString()); }
                found.Add(new ProgramLink(Path.GetFileNameWithoutExtension(file), Read(t => shell.GetPath(t, t.Capacity, IntPtr.Zero, 4)), // SLGP_RAWPATH
                    Read(t => shell.GetArguments(t, t.Capacity)), Read(t => shell.GetWorkingDirectory(t, t.Capacity))));
            }
            catch (Exception ex) when (ProgramList.Expected(ex)) { /* a damaged link, or one the shell's object does not read: skipped */ }
            finally { if (link != null) Marshal.FinalReleaseComObject(link); }
        }
        return found;
    }

    /// <summary>The apps Windows lists for the person signed in; one whose entry cannot be read is left out.</summary>
    public static async Task<IReadOnlyList<ProgramPackage>> AppsAsync()
    {
        var found = new List<ProgramPackage>();
        foreach (var package in await Task.Run(() => new PackageManager().FindPackagesForUser("").Where(p => !p.IsFramework && !p.IsResourcePackage).ToList()))
            foreach (var entry in await EntriesAsync(package)) found.Add(new ProgramPackage(entry.DisplayInfo.DisplayName, entry.AppUserModelId));
        return found;
    }

    /// <summary>Whether this app is there for the person now (asked right before a start).</summary>
    public static async Task<bool> InstalledAsync(string appId) => await EntryAsync(appId) != null;

    public static async Task<byte[]?> IconAsync(string appId)
    {
        if (await EntryAsync(appId) is not { } entry) return null;
        using var stream = (await entry.DisplayInfo.GetLogo(new Windows.Foundation.Size(96, 96)).OpenReadAsync()).AsStreamForRead();
        using var copy = new MemoryStream();
        await stream.CopyToAsync(copy);
        return copy.ToArray();
    }

    private static async Task<Windows.ApplicationModel.Core.AppListEntry?> EntryAsync(string appId)
    {
        var family = appId.Split('!')[0];
        foreach (var package in await Task.Run(() => new PackageManager().FindPackagesForUser("", family).ToList()))
            if ((await EntriesAsync(package)).FirstOrDefault(e => e.AppUserModelId == appId) is { } entry) return entry;
        return null;
    }
    private static async Task<IReadOnlyList<Windows.ApplicationModel.Core.AppListEntry>> EntriesAsync(Package package)
    {
        try { return await package.GetAppListEntriesAsync(); }
        catch (Exception ex) when (ProgramList.Expected(ex)) { return []; }
    }

    [ComImport, Guid("00021401-0000-0000-C000-000000000046")] private class ShellLink;
    [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IShellLink
    {
        void GetPath([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder file, int size, IntPtr data, uint flags);
        void GetIDList(out IntPtr list);
        void SetIDList(IntPtr list);
        void GetDescription([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder name, int size);
        void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string name);
        void GetWorkingDirectory([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder folder, int size);
        void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
        void GetArguments([Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder arguments, int size);
    }
}

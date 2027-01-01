using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace EmberDeck.Services;

// More libraries for the game list, all read locally (registry and launcher files, nothing is scanned on its own):
// GOG Galaxy, EA app, Ubisoft Connect, Rockstar Games Launcher, Battle.net, games Windows itself recognised (Game Bar)
// and games added by hand. A folder is only searched for games when the person chooses it ("Ordner durchsuchen").
public sealed partial class GameService
{
    private GameEntry[] _manual = [];
    /// <summary>Manual games from an imported profile (confirm: true) that were not started and confirmed yet.</summary>
    private HashSet<string> _confirmManual = [];

    /// <summary>Games added by hand from the profile (settings.games.manual): EXE files on a drive.</summary>
    public void SetManual(JsonNode? profile)
    {
        var list = new List<GameEntry>();
        var confirm = new HashSet<string>(StringComparer.Ordinal);
        foreach (var game in profile?["settings"]?["games"]?["manual"]?.AsArray() ?? [])
        {
            var id = game?["id"]?.GetValue<string>(); var title = game?["title"]?.GetValue<string>(); var path = game?["path"]?.GetValue<string>();
            if (id == null || title == null || path == null || !ManualId().IsMatch(id) || !path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) continue;
            try { LauncherService.RequireDrivePath(path, "Programm"); }
            catch (InvalidDataException) { continue; }
            list.Add(new GameEntry(id, title.Length > 120 ? title[..120] : title, "Manuell", Path.GetDirectoryName(path) ?? "", JsonSerializer.Serialize(new[] { path }), ""));
            if (game?["confirm"] is JsonValue marked && marked.TryGetValue<bool>(out var imported) && imported) confirm.Add(id);
        }
        _manual = [.. list];
        _confirmManual = confirm;
        _refreshed = default;
    }

    /// <summary>A game added by hand that came with an imported profile asks once before it starts (program, start
    /// folder, title), like an imported shortcut; "Abbrechen" throws. After "Ausführen" it no longer asks (the interface
    /// then removes the mark from the profile as well).</summary>
    internal void ConfirmImported(GameEntry game, Func<IReadOnlyList<LaunchConfirmation.Row>, bool>? ask = null)
    {
        if (!_confirmManual.Contains(game.Id)) return;
        var path = JsonSerializer.Deserialize<string[]>(game.Executables)?.FirstOrDefault() ?? "";
        var rows = LaunchConfirmation.GameRows(game.Title, path);
        if (!(ask ?? (r => LaunchConfirmation.Ask(Loc.T("Spiel starten?", "Start game?"), r)))(rows)) throw new StartCancelledException("Aktion abgebrochen.");
        _confirmManual.Remove(game.Id);
    }

    /// <summary>All library sources; a broken one only leaves its own games out.</summary>
    private GameEntry[] ReadAll()
    {
        var games = new List<GameEntry>();
        foreach (var source in new Func<GameEntry[]>[] { ReadSteam, ReadEpic, ReadGog, ReadEaApp, ReadUbisoft, ReadRockstar, ReadBattleNet, () => _manual, () => ReadLibrary(Path.Combine(_consoleRoot, "library.sqlite3")) })
            try { games.AddRange(source()); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException or ArgumentException or JsonException) { Log.Error("game-library", ex); }
        return Joined(games, ReadGameConfigStore());
    }
    /// <summary>The launchers' games and those Windows recognised (Game Bar) that no launcher knows, the "games without a launcher". An
    /// engine is left out only here, after its folder was compared.</summary>
    internal static GameEntry[] Joined(IReadOnlyList<GameEntry> games, IEnumerable<GameEntry> windows)
    {
        var roots = games.Select(g => g.InstallPath).Where(p => p.Length > 3).ToList();
        return [.. games.Where(g => !g.Engine), .. windows.Where(game => !roots.Any(root => IsInside(game.InstallPath + "\\x", root)) && !IsLauncherHelper(game.Title)).Select(game => game with { Source = "Windows" })];
    }
    private static bool IsLauncherHelper(string title) => Regex.IsMatch(title, "(?i)launcher|steam|epic games|origin|ea app|battle\\.net|ubisoft|galaxy|overwolf|discord|nvidia|geforce|radeon|xbox app");

    /// <summary>GOG Galaxy and GOG offline installers write their games to the registry (name, folder, main EXE).</summary>
    internal static GameEntry[] ReadGog()
    {
        var games = new List<GameEntry>();
        using var root = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\WOW6432Node\GOG.com\Games");
        if (root == null) return [];
        foreach (var id in root.GetSubKeyNames())
        {
            using var key = root.OpenSubKey(id);
            var name = key?.GetValue("gameName") as string; var path = (key?.GetValue("path") as string)?.TrimEnd('\\');
            var exe = key?.GetValue("exe") as string;
            if (string.IsNullOrWhiteSpace(name) || path == null || !Path.IsPathFullyQualified(path) || !Directory.Exists(path) || key?.GetValue("dependsOn") is string { Length: > 0 }) continue;
            games.Add(new GameEntry("gog:" + id, name.Trim(), "GOG", path, JsonSerializer.Serialize(exe != null ? new[] { exe } : []), ""));
        }
        return [.. games];
    }

    /// <summary>EA app and Battle.net games from Windows' list of installed programs (publisher and install folder).</summary>
    internal static GameEntry[] ReadEaApp() => Uninstalled("Electronic Arts", "ea", "EA app", EaGame);
    internal static GameEntry[] ReadBattleNet() => Uninstalled("Blizzard Entertainment", "bnet", "Battle.net", BattleNetGame);

    /// <summary>One uninstall entry as a game of a launcher, or null (other publisher, the launcher itself, no folder).</summary>
    internal static GameEntry? FromUninstallEntry(string? who, string? displayName, string? location, string publisher, string prefix, string source, Func<string, bool> keep, Func<string, bool> exists)
    {
        if (who == null || !who.Contains(publisher, StringComparison.OrdinalIgnoreCase)) return null;
        var name = displayName?.Trim();
        var folder = location?.Trim().Trim('"').TrimEnd('\\');
        if (string.IsNullOrEmpty(name) || !keep(name) || folder == null || !Path.IsPathFullyQualified(folder) || !exists(folder)) return null;
        return new GameEntry($"{prefix}:{Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(folder.ToLowerInvariant())))[..16]}", name, source, folder, "[]", "");
    }
    internal static bool EaGame(string name) => !Regex.IsMatch(name, "(?i)^ea app$|^origin$|ea desktop|anticheat");
    internal static bool BattleNetGame(string name) => !Regex.IsMatch(name, "(?i)battle\\.net$|^battle\\.net");

    private static GameEntry[] Uninstalled(string publisher, string prefix, string source, Func<string, bool> keep)
    {
        var games = new List<GameEntry>();
        foreach (var hive in new[] { Registry.LocalMachine, Registry.CurrentUser })
            foreach (var path in new[] { @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall" })
            {
                using var root = hive.OpenSubKey(path);
                if (root == null) continue;
                foreach (var id in root.GetSubKeyNames())
                {
                    using var key = root.OpenSubKey(id);
                    if (FromUninstallEntry(key?.GetValue("Publisher") as string, key?.GetValue("DisplayName") as string, key?.GetValue("InstallLocation") as string,
                        publisher, prefix, source, keep, Directory.Exists) is { } game) games.Add(game);
                }
            }
        return [.. games.DistinctBy(g => g.Id)];
    }

    /// <summary>Rockstar Games Launcher titles (registry: install folder per game).</summary>
    internal static GameEntry[] ReadRockstar()
    {
        var games = new List<GameEntry>();
        using var root = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\WOW6432Node\Rockstar Games");
        if (root == null) return [];
        foreach (var name in root.GetSubKeyNames())
        {
            using var key = root.OpenSubKey(name);
            var folder = (key?.GetValue("InstallFolder") as string)?.TrimEnd('\\');
            if (folder == null || name.Contains("Launcher", StringComparison.OrdinalIgnoreCase) || name.Contains("Social Club", StringComparison.OrdinalIgnoreCase) || !Path.IsPathFullyQualified(folder) || !Directory.Exists(folder)) continue;
            // Rockstar games start through their "Play…" program (it signs in via the launcher).
            var play = Directory.EnumerateFiles(folder, "Play*.exe").FirstOrDefault();
            games.Add(new GameEntry("rockstar:" + Regex.Replace(name.ToLowerInvariant(), "[^a-z0-9]+", "-"), name, "Rockstar Games", folder, JsonSerializer.Serialize(play != null ? new[] { play } : []), ""));
        }
        return [.. games];
    }

    /// <summary>Only on request: the person picked a folder (e.g. D:\Games); EmberDeck looks two levels deep for game
    /// programs and suggests one per sub-folder. Nothing is added until confirmed.</summary>
    public static async Task<object> ScanFolderAsync(System.Windows.Window owner)
    {
        var dialog = new Microsoft.Win32.OpenFolderDialog { Title = Loc.T("Ordner mit Spielen durchsuchen", "Search a folder with games") };
        if (dialog.ShowDialog(owner) != true) return new { canceled = true };
        var folder = dialog.FolderName;
        LauncherService.RequireDrivePath(folder, "Ordner");
        // Off the UI thread: a large games folder can mean thousands of files.
        return await Task.Run(() => Scan(folder));
    }
    internal static object Scan(string folder)
    {
        var suggestions = new List<object>();
        var options = new EnumerationOptions { RecurseSubdirectories = true, MaxRecursionDepth = 2, IgnoreInaccessible = true, AttributesToSkip = FileAttributes.System };
        foreach (var sub in Directory.EnumerateDirectories(folder).Take(300))
        {
            var exe = Directory.EnumerateFiles(sub, "*.exe", options)
                .Where(f => !HelperName.IsMatch(Path.GetFileName(f)) && !f.Contains(@"\__Installer\", StringComparison.OrdinalIgnoreCase) && !f.Contains(@"\_CommonRedist\", StringComparison.OrdinalIgnoreCase))
                .OrderBy(f => f.Count(c => c == '\\')).ThenByDescending(f => new FileInfo(f).Length).FirstOrDefault();
            if (exe != null && new FileInfo(exe).Length > 1_000_000) suggestions.Add(new { title = ExecutableTitle(exe), path = exe });
            if (suggestions.Count >= 100) break;
        }
        return new { canceled = false, folder = Path.GetFileName(folder), suggestions };
    }

    /// <summary>An EXE chosen by hand: its title for the new entry.</summary>
    public static object? PickGame(System.Windows.Window owner)
    {
        var dialog = new Microsoft.Win32.OpenFileDialog { Title = Loc.T("Spiel hinzufügen", "Add game"), Filter = Loc.T("Programme", "Programs") + "|*.exe" };
        if (dialog.ShowDialog(owner) != true) return null;
        LauncherService.RequireDrivePath(dialog.FileName, "Programm");
        return new { title = ExecutableTitle(dialog.FileName), path = dialog.FileName };
    }

    [GeneratedRegex("^manual:[a-f0-9]{8,32}$")] private static partial Regex ManualId();
}

/// <summary>Games whose guessed start file the person confirmed (game id and the exact file). A different file (an
/// update renamed it, another EXE became larger) is asked for again.</summary>
public sealed class LaunchConfirmations(string path)
{
    private Dictionary<string, string>? _confirmed;

    private Dictionary<string, string> Load()
    {
        if (_confirmed != null) return _confirmed;
        try { _confirmed = File.Exists(path) ? JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(path)) ?? [] : []; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { _confirmed = []; }
        return _confirmed;
    }

    public bool Confirmed(string id, string file) => Load().TryGetValue(id, out var known) && string.Equals(known, file, StringComparison.OrdinalIgnoreCase);

    public void Remember(string id, string file)
    {
        var confirmed = Load();
        confirmed[id] = file;
        if (confirmed.Count > 500) foreach (var old in confirmed.Keys.Take(confirmed.Count - 500).ToList()) confirmed.Remove(old);
        try { File.WriteAllText(path, JsonSerializer.Serialize(confirmed)); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("game-launch-confirm", ex); }
    }
}

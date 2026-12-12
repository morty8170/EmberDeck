using System.Runtime.InteropServices;
using System.Security.Cryptography;
using EmberDeck.Services;

namespace EmberDeck.Tests;

public sealed class LibraryTests
{
    [Fact]
    public void ConsoleLibraryIsReadWithoutChangingItsDatabase()
    {
        string path = Path.Combine(Path.GetTempPath(), "EmberDeck.Library." + Guid.NewGuid().ToString("N") + ".db");
        IntPtr db = IntPtr.Zero;
        try
        {
            Assert.Equal(0, Open(path, out db, 6, IntPtr.Zero));
            const string schema = """
                CREATE TABLE games(id,title,source,hidden);
                CREATE TABLE installations(game_id,path,exe_paths,installed);
                CREATE TABLE artwork(game_id,kind,local_path);
                INSERT INTO games VALUES('one','Testspiel','steam',0),('hidden','Versteckt','steam',1);
                INSERT INTO installations VALUES('one','C:/Games/Test','[]',1),('hidden','C:/Games/Hidden','[]',1);
                INSERT INTO artwork VALUES('one','hero','C:/Cache/hero.webp');
                """;
            Assert.Equal(0, Execute(db, schema, IntPtr.Zero, IntPtr.Zero, out var error));
            Close(db); db = IntPtr.Zero;
            string before = Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path)));
            var game = Assert.Single(GameService.ReadLibrary(path));
            Assert.Equal("Testspiel", game.Title);
            Assert.Equal("C:/Cache/hero.webp", game.Artwork);
            Assert.Equal(before, Convert.ToHexString(SHA256.HashData(File.ReadAllBytes(path))));
        }
        finally { if (db != IntPtr.Zero) Close(db); if (File.Exists(path)) File.Delete(path); }
    }

    [Fact]
    public void SteamManifestIsReadWithoutConsole()
    {
        const string manifest = """
            "AppState"
            {
                "appid"		"1091500"
                "name"		"Cyberpunk 2077"
                "installdir"		"Cyberpunk 2077"
                "LastPlayed"		"1765000000"
            }
            """;
        var game = GameService.ParseSteamManifest(manifest, @"D:\SteamLibrary\steamapps");
        Assert.NotNull(game);
        Assert.Equal("steam:1091500", game.Id);
        Assert.Equal("Cyberpunk 2077", game.Title);
        Assert.Equal(@"D:\SteamLibrary\steamapps\common\Cyberpunk 2077", game.InstallPath);
        Assert.Equal(1765000000, game.LastPlayed);
        Assert.Null(GameService.ParseSteamManifest("\"appid\" \"228980\" \"name\" \"Steamworks Common Redistributables\" \"installdir\" \"Steamworks Shared\"", @"D:\S\steamapps"));
        Assert.Null(GameService.ParseSteamManifest("\"appid\" \"abc\" \"name\" \"x\" \"installdir\" \"x\"", @"D:\S\steamapps"));
    }

    /// <summary>The host merges only the same title from two different sources (a launcher and Windows); two games of the
    /// same source with the same title, and sibling titles, stay separate entries.</summary>
    [Fact]
    public void OnlyTheSameTitleFromAnotherSourceIsMerged()
    {
        static GameEntry Game(string id, string title, string source) => new(id, title, source, @"C:\Games\" + id.Replace(':', '-'), "[]", "");
        var merged = GameService.MergeTwins([
            Game("steam:1", "Twin Peaks", "Steam"),
            Game("steam:2", "Twin Peaks", "Steam"),
            Game("windows:a", " twin peaks ", "Windows"),
            Game("windows:b", "Twin Peaks", "Windows"),
            Game("windows:c", "Twin Peaks", "Windows"),
            Game("epic:x", "Age of Empires II", "Epic"),
            Game("epic:y", "Age of Empires II: Definitive Edition", "Epic"),
        ]).Select(g => g.Id).ToArray();
        // windows:a and windows:b each join one Steam entry; the third Windows entry has no twin left and stays.
        Assert.Equal(["steam:1", "steam:2", "windows:c", "epic:x", "epic:y"], merged);
    }

    [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_open_v2", CallingConvention = CallingConvention.Cdecl)]
    private static extern int Open([MarshalAs(UnmanagedType.LPUTF8Str)] string path, out IntPtr db, int flags, IntPtr vfs);
    [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_exec", CallingConvention = CallingConvention.Cdecl)]
    private static extern int Execute(IntPtr db, [MarshalAs(UnmanagedType.LPUTF8Str)] string sql, IntPtr callback, IntPtr state, out IntPtr error);
    [DllImport("winsqlite3.dll", EntryPoint = "sqlite3_close", CallingConvention = CallingConvention.Cdecl)]
    private static extern int Close(IntPtr db);
}

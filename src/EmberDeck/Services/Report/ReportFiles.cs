using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services.Report;

/// <summary>Where a report goes: the person's Downloads folder (as Windows knows it, also when it was moved), as UTF-8
/// text without a byte order mark, shown selected in Explorer afterwards.</summary>
internal static class ReportFiles
{
    private static readonly Guid DownloadsFolder = new("374DE290-123F-4565-9164-39C4925E467B");
    private static readonly UTF8Encoding Utf8 = new(encoderShouldEmitUTF8Identifier: false);

    /// <summary>"EmberDeck-Bericht-ED-….txt" (English interface: "EmberDeck-Report-ED-….txt").</summary>
    public static string FileName(string id, bool english) => (english ? "EmberDeck-Report-" : "EmberDeck-Bericht-") + id + ".txt";

    /// <summary>The Downloads folder (FOLDERID_Downloads), else "Downloads" in the profile, else the desktop.</summary>
    public static string Folder()
    {
        try
        {
            if (SHGetKnownFolderPath(DownloadsFolder, 0, IntPtr.Zero, out var path) == 0 && Directory.Exists(path)) return path;
        }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException or COMException) { Log.Warn("report-folder", ex); }
        var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
        return Directory.Exists(profile) ? profile : Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
    }

    /// <summary>Where reports go: always <see cref="Folder"/>; tests point it at their own folder. No caller hands in a
    /// folder, so nothing from the interface can choose where a file is written.</summary>
    internal static Func<string> Target { get; set; } = Folder;

    /// <summary>Writes exactly the report's text into the Downloads folder (<see cref="Target"/>) and returns the full
    /// path. The name comes from the report's id only (checked), so it can never point elsewhere.</summary>
    public static string Write(ReportDocument report)
    {
        if (!ReportId.Valid(report.Id)) throw new InvalidDataException("Ungültige Bericht-ID.");
        var folder = Path.GetFullPath(Target());
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, Path.GetFileName(report.FileName));
        File.WriteAllBytes(path, Utf8.GetBytes(report.Text));
        return path;
    }

    /// <summary>Opens Explorer with the file selected (Explorer by its full path, never looked up through PATH).</summary>
    public static void Reveal(string path) =>
        Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "/select,\"" + path + "\"") { UseShellExecute = false })?.Dispose();

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid id, uint flags, IntPtr token, [MarshalAs(UnmanagedType.LPWStr)] out string path);
}

/// <summary>The reports prepared in this session, so saving and copying use exactly the previewed text: at most five,
/// each for 30 minutes (only in memory, gone when EmberDeck ends).</summary>
internal sealed class ReportStore(Func<DateTimeOffset>? clock = null)
{
    public const int Capacity = 5;
    public static readonly TimeSpan Lifetime = TimeSpan.FromMinutes(30);
    private readonly Func<DateTimeOffset> _clock = clock ?? (() => DateTimeOffset.UtcNow);
    private readonly List<(ReportDocument Report, DateTimeOffset At)> _items = [];
    private readonly object _gate = new();

    public void Add(ReportDocument report)
    {
        lock (_gate)
        {
            Prune();
            _items.RemoveAll(i => i.Report.Id == report.Id);
            _items.Add((report, _clock()));
            while (_items.Count > Capacity) _items.RemoveAt(0);
        }
    }

    public ReportDocument? Get(string? id)
    {
        if (id == null) return null;
        lock (_gate)
        {
            Prune();
            return _items.FirstOrDefault(i => i.Report.Id == id).Report;
        }
    }

    private void Prune()
    {
        var now = _clock();
        _items.RemoveAll(i => now - i.At > Lifetime);
    }
}

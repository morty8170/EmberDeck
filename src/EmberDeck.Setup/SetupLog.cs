using System;
using System.ComponentModel;
using System.IO;
using System.Text;

namespace EmberDeck.Setup;

/// <summary>
/// Setup's own short error log for steps that failed without stopping the installation: removing its temporary
/// folders, optional registry values, the progress file, the cancel signal, protecting the engine folder. A line holds
/// only the time, the step, the error type and its code, never a message, path or name, so nothing personal ends up in
/// it (exception messages carry paths with the Windows user name). The file only appears with the first entry, as
/// "EmberDeck-Setup-errors-….log" under a new name in the temp folder, created with CreateNew and kept open until Setup
/// ends: Setup started as administrator never writes into a file another process placed there. Inno's own log
/// ("Setup Log …") stays where it is.
/// </summary>
internal sealed class SetupLog : IDisposable
{
    internal static SetupLog Current { get; } = new(Path.GetTempPath());

    private readonly string _folder;
    private readonly object _gate = new();
    private StreamWriter? _writer;
    private bool _unavailable;

    internal SetupLog(string folder) { _folder = folder; }

    /// <summary>The log file, or null while nothing failed.</summary>
    internal string? FilePath { get; private set; }

    internal static void Failed(string step, Exception error) => Current.Write(step, error);

    internal void Write(string step, Exception error)
    {
        var code = error is Win32Exception win32 ? win32.NativeErrorCode : error.HResult;
        var line = $"{DateTime.UtcNow:yyyy-MM-ddTHH:mm:ssZ} {step} {error.GetType().Name} 0x{code:X8}";
        lock (_gate)
        {
            if (_unavailable) return;
            try
            {
                if (_writer == null)
                {
                    var path = Path.Combine(_folder, $"EmberDeck-Setup-errors-{DateTime.Now:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("N").Substring(0, 8)}.log");
                    _writer = new StreamWriter(new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.Read), new UTF8Encoding(false)) { AutoFlush = true };
                    FilePath = path;
                }
                _writer.WriteLine(line);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException)
            {
                // No log possible (temp folder full or not writable): Setup goes on as before, only without it.
                _unavailable = true;
            }
        }
    }

    /// <summary>Closes the file; later entries are dropped. Setup itself leaves it open until it ends.</summary>
    public void Dispose()
    {
        lock (_gate) { _unavailable = true; _writer?.Dispose(); _writer = null; }
    }
}

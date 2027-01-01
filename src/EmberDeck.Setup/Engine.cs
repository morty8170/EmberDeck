using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace EmberDeck.Setup;

/// <summary>What is embedded: the Inno Setup engine and its facts (written by scripts/Build.ps1).</summary>
public sealed class PayloadInfo
{
    public string Version = "0.0.0", AppId = "", Title = "EmberDeck", EngineSha256 = "";
    public bool TestBuild;
    public long InstalledBytes = 320L * 1024 * 1024;
    public bool Present;

    public static PayloadInfo Read()
    {
        var info = new PayloadInfo();
        using var stream = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.txt");
        if (stream == null) return info;
        using var reader = new StreamReader(stream);
        foreach (var line in reader.ReadToEnd().Split('\n'))
        {
            var parts = line.Trim().Split(new[] { '=' }, 2);
            if (parts.Length != 2) continue;
            switch (parts[0])
            {
                case "version": info.Version = parts[1]; break;
                case "appId": info.AppId = parts[1]; break;
                case "title": info.Title = parts[1]; break;
                case "testBuild": info.TestBuild = parts[1] == "true"; break;
                case "installedBytes": long.TryParse(parts[1], out info.InstalledBytes); break;
                case "engineSha256": info.EngineSha256 = parts[1].ToLowerInvariant(); break;
            }
        }
        info.Present = Assembly.GetExecutingAssembly().GetManifestResourceInfo("engine.exe") != null;
        return info;
    }
}

public sealed class ExistingInstall
{
    public string Version = "", Location = "";
    public bool AllUsers;
}

public sealed class InstallOptions
{
    public bool AllUsers = true, DesktopIcon = true, Update, PawnIo;
    /// <summary>An update starts EmberDeck again by itself. A new installation asks on its last page (FinishPlan).</summary>
    public bool StartAfter = true;
    public string Directory = "";
    /// <summary>How EmberDeck will be used: "panel" (second screen), "devices" (phone or tablet) or "both".</summary>
    public string Usage = "panel";
    /// <summary>What phones and tablets may do (DeviceRightsChoice.Tokens): the token list the rights page leaves for the
    /// app's first start. Empty when the page was not shown (panel only): the app then offers everything.</summary>
    public string DeviceRights = "";
    /// <summary>The installer opens the Windows firewall for the phone/tablet display only for an all-users installation
    /// that uses devices (the per-user case is handled in the app, which asks first).</summary>
    public bool OpenRemotePort => AllUsers && Usage is "devices" or "both";
}

/// <summary>
/// PawnIO: the signed driver through which the EmberDeck service reads the CPU temperature (Intel, AMD Ryzen). Not shipped with
/// EmberDeck: Setup downloads exactly this official release, checks size, SHA-256 and the Authenticode signer, keeps it
/// locked and lets the elevated engine run it silently after checking the hash again (installer/EmberDeck.iss).
/// </summary>
public static class PawnIoDriver
{
    public const string Version = "2.2.0";
    public const string Url = "https://github.com/namazso/PawnIO.Setup/releases/download/2.2.0/PawnIO_setup.exe";
    public const string Sha256 = "1f519a22e47187f70a1379a48ca604981c4fcf694f4e65b734aaa74a9fba3032";
    public const long Size = 3_410_960;

    /// <summary>Installed (same check as LibreHardwareMonitor: its uninstall entry).</summary>
    public static bool Installed()
    {
        foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
        {
            try
            {
                using var root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view);
                using var key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO");
                if (key != null) return true;
            }
            // Not readable: counted as not installed, so Setup offers the driver (its installer notices an existing one).
            catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { SetupLog.Failed("pawnio-installed", ex); }
        }
        return false;
    }

    /// <summary>The service reads the package temperature of Intel processors and AMD Ryzen (Zen, family 17h, and
    /// later); only there is the driver worth downloading.</summary>
    public static bool SupportedCpu()
    {
        try
        {
            using var root = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = root.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            return EmberDeck.Services.CpuSample.Supported(key?.GetValue("VendorIdentifier") as string, key?.GetValue("Identifier") as string);
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return false; }
    }

    /// <summary>Downloads the pinned installer into a new random folder and returns it opened against changes, or null
    /// when the download fails or the file is not exactly the expected, signed release.</summary>
    public static async Task<FileStream?> DownloadAsync(CancellationToken token)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        var folder = Path.Combine(Path.GetTempPath(), "EmberDeckDriver-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var target = Path.Combine(folder, "PawnIO_setup.exe");
        try
        {
            using (var http = new HttpClient { Timeout = TimeSpan.FromMinutes(2) })
            using (var response = await http.GetAsync(Url, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(true))
            {
                if (!response.IsSuccessStatusCode || response.Content.Headers.ContentLength is long length && length != Size) return Fail();
                using var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(true);
                using var file = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                var buffer = new byte[81920]; long total = 0; int read;
                while ((read = await input.ReadAsync(buffer, 0, buffer.Length, token).ConfigureAwait(true)) > 0)
                {
                    total += read;
                    if (total > Size) return Fail();
                    await file.WriteAsync(buffer, 0, read, token).ConfigureAwait(true);
                }
            }
            return Verify(target) ?? Fail();
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or IOException or UnauthorizedAccessException) { SetupLog.Failed("pawnio-download", ex); return Fail(); }

        FileStream? Fail() { Engine.RemoveFolder(folder, "pawnio-download-cleanup"); return null; }
    }

    /// <summary>Opens the file against changes and returns it only if size, SHA-256 and signer match.</summary>
    internal static FileStream? Verify(string path, string sha256 = Sha256, long size = Size, bool checkSignature = true)
    {
        var locked = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        if (locked.Length == size && Engine.Sha256(locked) == sha256 && (!checkSignature || EmberDeck.Services.Authenticode.SignedBy(path, NamazsoSigner))) return locked;
        locked.Dispose();
        return null;
    }

    /// <summary>The signer's organisation (O) and common name (CN) are exactly the PawnIO author's (read as attributes,
    /// not from the subject text; src/Shared/Authenticode.cs).</summary>
    internal static readonly Func<System.Security.Cryptography.X509Certificates.X509Certificate, bool> NamazsoSigner = EmberDeck.Services.Authenticode.Signer("namazso", "namazso.eu");
}

public static class Engine
{
    private const string WebView2Client = @"Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";

    /// <summary>An existing installation of this AppId (all users first, then the current user).</summary>
    public static ExistingInstall? FindExisting(string appId)
    {
        if (appId.Length == 0) return null;
        var key = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\" + appId.TrimStart('{').Insert(0, "{") + "_is1";
        foreach (var (hive, allUsers) in new[] { (RegistryHive.LocalMachine, true), (RegistryHive.CurrentUser, false) })
        {
            try
            {
                using var root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64);
                using var entry = root.OpenSubKey(key);
                if (entry == null) continue;
                return new ExistingInstall
                {
                    Version = entry.GetValue("DisplayVersion") as string ?? "",
                    Location = (entry.GetValue("Inno Setup: App Path") as string ?? entry.GetValue("InstallLocation") as string ?? "").TrimEnd('\\'),
                    AllUsers = allUsers,
                };
            }
            // Not readable: the other place is still looked at; without an entry Setup offers a new installation.
            catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { SetupLog.Failed("existing-install", ex); }
        }
        return null;
    }

    public static bool WebView2Installed()
    {
        static bool Has(RegistryKey root, string path)
        {
            using var key = root.OpenSubKey(path);
            return key?.GetValue("pv") is string pv && pv.Length > 0 && pv != "0.0.0.0";
        }
        try
        {
            using var lm = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry32);
            using var cu = RegistryKey.OpenBaseKey(RegistryHive.CurrentUser, RegistryView.Default);
            return Has(lm, @"SOFTWARE\" + WebView2Client) || Has(cu, @"Software\" + WebView2Client);
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return false; }
    }

    public static string DefaultDirectory(bool allUsers, string title) => allUsers
        ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), title)
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", title);

    /// <summary>
    /// For all users EmberDeck goes only below Program Files. Elsewhere (e.g. C:\EmberDeck) every signed-in account
    /// inherits write access and could replace program files that the uninstaller later runs with admin rights.
    /// installer/EmberDeck.iss enforces the same rule for silent installs.
    /// </summary>
    public static bool AllowedAllUsersDirectory(string directory)
    {
        try
        {
            var full = Path.GetFullPath(directory).TrimEnd('\\') + "\\";
            var roots = new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), Environment.GetEnvironmentVariable("ProgramW6432") ?? "" };
            return roots.Where(r => r.Length > 3).Select(r => r.TrimEnd('\\') + "\\").Any(root => full.Length > root.Length && full.StartsWith(root, StringComparison.OrdinalIgnoreCase));
        }
        catch (Exception ex) when (ex is ArgumentException or NotSupportedException or PathTooLongException or System.Security.SecurityException) { return false; }
    }

    public static long FreeBytes(string directory)
    {
        try { return new DriveInfo(Path.GetPathRoot(Path.GetFullPath(directory))!).AvailableFreeSpace; }
        catch (Exception ex) when (ex is ArgumentException or IOException or UnauthorizedAccessException) { return -1; }
    }

    public static bool WindowsSupported(out string description, out string reason)
    {
        var version = Environment.OSVersion.Version;
        return WindowsSupported(version.Major, version.Build, Environment.Is64BitOperatingSystem, NativeArm64(), out description, out reason);
    }

    /// <summary>The engine's rule (installer/EmberDeck.iss: ArchitecturesAllowed=x64os, MinVersion=10.0.19041) for the
    /// check list, before any Windows confirmation: Windows 10 2004 or newer on an x64 processor. An ARM64 device gets a
    /// clear reason here instead of the engine's general error after the confirmation.</summary>
    internal static bool WindowsSupported(int major, int build, bool is64Bit, bool arm64, out string description, out string reason)
    {
        description = (build >= 22000 ? "Windows 11" : "Windows 10") + (arm64 ? " · ARM64" : is64Bit ? L.T(" · 64 Bit", " · 64-bit") : L.T(" · 32 Bit", " · 32-bit"));
        var supported = is64Bit && !arm64 && major >= 10 && build >= 19041;
        reason = supported ? ""
            : arm64 ? L.T("EmberDeck braucht Windows für x64-Prozessoren; ARM-Geräte werden nicht unterstützt.", "EmberDeck needs Windows for x64 processors; ARM devices are not supported.")
            : L.T("EmberDeck braucht Windows 10 (2004) oder neuer, 64 Bit.", "EmberDeck needs Windows 10 (2004) or newer, 64-bit.");
        return supported;
    }

    /// <summary>True on an ARM64 processor, also when this process runs emulated (IsWow64Process2 names the native
    /// machine; the environment variables are only the fallback where the function is missing).</summary>
    private static bool NativeArm64()
    {
        const ushort Arm64 = 0xAA64; // IMAGE_FILE_MACHINE_ARM64
        try
        {
            using var self = Process.GetCurrentProcess();
            if (IsWow64Process2(self.Handle, out _, out var native)) return native == Arm64;
        }
        catch (Exception ex) when (ex is EntryPointNotFoundException or DllNotFoundException) { /* older Windows: environment below */ }
        var architecture = Environment.GetEnvironmentVariable("PROCESSOR_ARCHITEW6432") ?? Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE");
        return string.Equals(architecture, "ARM64", StringComparison.OrdinalIgnoreCase);
    }

    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);

    /// <summary>
    /// Copies the embedded engine to a fresh temporary folder and returns it opened so that nothing can change, replace
    /// or delete it while it is open (others may only read and run it). Its SHA-256 must match the value Build.ps1
    /// recorded, so the process Windows elevates is exactly the engine that was built.
    /// </summary>
    /// <param name="temp">Tests: a folder of their own instead of the temp folder, which other programs use as well.</param>
    internal static FileStream ExtractEngine(PayloadInfo payload, Stream? source = null, string? temp = null)
    {
        var folder = Path.Combine(temp ?? Path.GetTempPath(), "EmberDeckSetup-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var target = Path.Combine(folder, "engine.exe");
        source ??= Assembly.GetExecutingAssembly().GetManifestResourceStream("engine.exe") ?? throw new InvalidOperationException(L.T("Dieses Setup enthält keine Installationsdateien.", "This setup contains no installation files."));
        using (source)
        using (var file = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None)) source.CopyTo(file);
        var locked = new FileStream(target, FileMode.Open, FileAccess.Read, FileShare.Read);
        try
        {
            if (payload.EngineSha256.Length != 64 || !string.Equals(Sha256(locked), payload.EngineSha256, StringComparison.Ordinal))
                throw new InvalidOperationException(L.T("Die Installationsdateien sind beschädigt (Prüfsumme stimmt nicht). Bitte das Setup neu herunterladen.", "The installation files are damaged (checksum does not match). Please download the setup again."));
            return locked;
        }
        catch { locked.Dispose(); RemoveFolder(folder, "engine-extract-cleanup"); throw; }
    }

    /// <summary>Removes one of Setup's temporary folders. A failure only leaves it in the temp folder: it is logged
    /// (<see cref="SetupLog"/>) and Setup goes on.</summary>
    internal static void RemoveFolder(string folder, string step, SetupLog? log = null)
    {
        try { if (Directory.Exists(folder)) Directory.Delete(folder, true); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { (log ?? SetupLog.Current).Write(step, ex); }
    }

    /// <summary>
    /// Before Windows elevates the engine: processes of the signed-in user can no longer add, replace or change anything
    /// in the engine folder (engine.exe and the progress file the elevated engine writes there), nor change its
    /// permissions; they may still read it (this window reads the progress), run and delete it (clean-up afterwards).
    /// Administrators and SYSTEM keep full access, so the elevated engine writes its progress as before. "OWNER RIGHTS"
    /// takes the implicit right of the folder's owner (this account) to change the permissions again. Not inherited from
    /// the temp folder, and passed on to the files in it. The cancel signal lives in a folder of its own: the engine only
    /// asks whether it exists. A failure (e.g. a temp folder without permissions) is logged; the installation goes on as
    /// before.
    /// </summary>
    internal static bool ProtectFromUser(string folder, SetupLog? log = null)
    {
        try
        {
            var user = System.Security.Principal.WindowsIdentity.GetCurrent().User ?? throw new InvalidOperationException("no user SID");
            const InheritanceFlags everything = InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit;
            const FileSystemRights readRunDelete = FileSystemRights.ReadAndExecute | FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles;
            var security = new DirectorySecurity();
            security.SetAccessRuleProtection(true, false);
            security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null), FileSystemRights.FullControl, everything, PropagationFlags.None, AccessControlType.Allow));
            security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), FileSystemRights.FullControl, everything, PropagationFlags.None, AccessControlType.Allow));
            security.AddAccessRule(new FileSystemAccessRule(user, readRunDelete, everything, PropagationFlags.None, AccessControlType.Allow));
            security.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(OwnerRightsSid), readRunDelete, everything, PropagationFlags.None, AccessControlType.Allow));
            new DirectoryInfo(folder).SetAccessControl(security);
            return true;
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or NotSupportedException or InvalidOperationException or ArgumentException or System.Security.SecurityException)
        {
            (log ?? SetupLog.Current).Write("engine-folder-protect", ex);
            return false;
        }
    }

    /// <summary>OWNER RIGHTS: an entry for it replaces what the owner of an object may do implicitly (read and change
    /// its permissions).</summary>
    internal const string OwnerRightsSid = "S-1-3-4";

    internal static string Sha256(Stream stream)
    {
        using var sha = System.Security.Cryptography.SHA256.Create();
        stream.Position = 0;
        var hash = BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
        stream.Position = 0;
        return hash;
    }

    /// <summary>
    /// The engine's own log. No /LOG path is passed: a folder this window creates could be swapped for a link while
    /// Windows asks for admin rights, and the elevated engine would then write wherever it points. Inno (SetupLogging)
    /// creates "Setup Log yyyy-mm-dd #nnn.txt" in the temp folder itself and never opens an existing file for it; this
    /// finds the newest one written since the engine started (empty when it is in another account's temp folder).
    /// </summary>
    internal static string FindInnoLog(string folder, DateTime since)
    {
        try
        {
            return new DirectoryInfo(folder).EnumerateFiles("Setup Log *.txt")
                .Where(f => f.LastWriteTime >= since.AddSeconds(-2) && (f.Attributes & FileAttributes.ReparsePoint) == 0)
                .OrderByDescending(f => f.LastWriteTime).Select(f => f.FullName).FirstOrDefault() ?? "";
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.Security.SecurityException) { return ""; }
    }

    /// <summary>The last "warning …" line of the progress file: something went wrong that did not stop the installation
    /// (e.g. the CPU sensor service did not start).</summary>
    internal static string? WarningFrom(string progressFile) => WarningLine(progressFile, remote: false);

    /// <summary>The "warning remote …" line: the firewall rule for the phone/tablet display could not be created.
    /// Kept apart from the service warning, whose follow-up text (no CPU temperature) would not fit.</summary>
    internal static string? RemoteWarningFrom(string progressFile) => WarningLine(progressFile, remote: true);

    private static string? WarningLine(string progressFile, bool remote)
    {
        const string Prefix = "warning ", RemotePrefix = "remote ";
        try
        {
            if (!File.Exists(progressFile)) return null;
            var lines = File.ReadAllLines(progressFile).Where(l => l.StartsWith(Prefix, StringComparison.Ordinal)).Select(l => l.Substring(Prefix.Length))
                .Where(text => text.StartsWith(RemotePrefix, StringComparison.Ordinal) == remote);
            var line = lines.LastOrDefault();
            return line == null ? null : remote ? line.Substring(RemotePrefix.Length) : line;
        }
        catch (IOException) { return null; }
    }

    public sealed class Result { public int ExitCode; public string LogPath = ""; public string? Error; public bool Cancelled; public string? Warning, RemoteWarning; }

    /// <summary>Asks a running installation to stop: before copying it ends without changes; while a new installation
    /// copies, the engine rolls back what it copied (installer/EmberDeck.iss, CheckCancel).</summary>
    public sealed class CancelSignal
    {
        internal string? File;
        public bool Requested { get; private set; }
        public void Request()
        {
            Requested = true;
            // Without the file the engine does not see the request; the window still treats the run as cancelled where
            // it can (before the engine starts, a declined Windows confirmation).
            try { if (File != null) System.IO.File.WriteAllText(File, "cancel"); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { SetupLog.Failed("cancel-signal", ex); }
        }
    }

    /// <summary>Exit codes of the Inno engine that mean "cancelled": 2 before, 5 during the installation, 7 when
    /// PrepareToInstall stopped because a cancel was asked for.</summary>
    public static bool IsCancelExit(int code, bool requested) => code is 2 or 5 || (requested && code == 7);

    /// <summary>
    /// Runs the Inno engine silently. Progress and stages come from the progress file the engine writes
    /// (see Report in installer/EmberDeck.iss). For all users the engine is started elevated (UAC).
    /// </summary>
    public static async Task<Result> InstallAsync(PayloadInfo payload, InstallOptions options, IProgress<(int percent, string stage)> progress, CancellationToken token, CancelSignal? cancel = null)
    {
        var engineLock = ExtractEngine(payload);
        var engine = engineLock.Name;
        var folder = Path.GetDirectoryName(engine)!;
        // Elevated engine: from now on only it (and SYSTEM) can write into its folder (ProtectFromUser).
        if (options.AllUsers && !payload.TestBuild) ProtectFromUser(folder);
        var signalFolder = folder + "-cancel";
        try { Directory.CreateDirectory(signalFolder); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { SetupLog.Failed("cancel-folder", ex); }
        cancel ??= new CancelSignal();
        cancel.File = Path.Combine(signalFolder, "cancel.txt");
        if (cancel.Requested) cancel.Request();
        // PawnIO (CPU temperature) only for all users; without it, or offline, the installation simply goes on.
        FileStream? pawnIo = null;
        if (options.PawnIo && options.AllUsers && !payload.TestBuild && !PawnIoDriver.Installed())
        {
            progress.Report((-1, "driver-download"));
            pawnIo = await PawnIoDriver.DownloadAsync(token).ConfigureAwait(true);
        }
        // Cancelled while the driver was downloading: the engine is not started at all.
        if (cancel.Requested || token.IsCancellationRequested)
        {
            if (pawnIo != null) { var driverFolder = Path.GetDirectoryName(pawnIo.Name)!; pawnIo.Dispose(); RemoveFolder(driverFolder, "driver-cleanup"); }
            engineLock.Dispose();
            RemoveFolder(folder, "engine-cleanup");
            RemoveFolder(signalFolder, "cancel-cleanup");
            return new Result { ExitCode = 2, Cancelled = true, Error = CancelledText(options.Update) };
        }
        try { return await RunEngineAsync(engine, folder, payload, options, progress, token, pawnIo?.Name, cancel).ConfigureAwait(true); }
        finally
        {
            // Released only after the engine has finished; then the temporary folders go.
            engineLock.Dispose();
            RemoveFolder(folder, "engine-cleanup");
            RemoveFolder(signalFolder, "cancel-cleanup");
            if (pawnIo != null)
            {
                var driverFolder = Path.GetDirectoryName(pawnIo.Name)!;
                pawnIo.Dispose();
                RemoveFolder(driverFolder, "driver-cleanup");
            }
        }
    }

    private static async Task<Result> RunEngineAsync(string engine, string folder, PayloadInfo payload, InstallOptions options, IProgress<(int percent, string stage)> progress, CancellationToken token, string? pawnIo, CancelSignal cancel)
    {
        var started = DateTime.Now;
        // The progress file sits in the engine's own folder, which cannot be renamed or replaced while the locked
        // engine.exe in it is open, and in which (elevated) the user's processes cannot add or change files
        // (ProtectFromUser). The cancel file is only checked for existence, so it may lie in a folder of the user.
        var progressFile = Path.Combine(folder, "progress.txt");
        // /SILENT with an invisible Inno window (/HIDDENUI=1) instead of /VERYSILENT: only then does Inno honour a cancel
        // and roll back. /CANCELFILE is how this window asks; /ALLOWCANCEL only for a new installation, because Inno
        // does not restore files an update has already replaced. No /LOG path (FindInnoLog).
        var args = new List<string> { "/SILENT", "/HIDDENUI=1", "/SUPPRESSMSGBOXES", "/NORESTART", "/NOAPPRESTART=1",
            $"/PROGRESSFILE=\"{progressFile}\"", $"/DIR=\"{options.Directory}\"", $"/CANCELFILE=\"{cancel.File}\"",
            // Messages from the engine and the uninstaller follow the language chosen in this window.
            "/LANG=" + L.InnoName };
        // An update keeps the earlier choices (Inno remembers them); a new installation passes the options.
        // Autostart is not an engine task here: "Fertig" on Setup's last page writes it for the signed-in user.
        if (!options.Update) args.Add($"/TASKS=\"{(options.DesktopIcon ? "desktopicon" : "")}\"");
        if (!payload.TestBuild) args.Add(options.AllUsers ? "/ALLUSERS" : "/CURRENTUSER");
        if (pawnIo != null) args.Add($"/PAWNIO=\"{pawnIo}\"");
        // Firewall rule for the phone/tablet display (the elevated engine creates it; see EmberDeck.iss).
        if (!payload.TestBuild && !options.Update && options.OpenRemotePort) args.Add("/REMOTE=1");
        if (!options.Update) args.Add("/ALLOWCANCEL=1");
        var start = new ProcessStartInfo(engine, string.Join(" ", args)) { UseShellExecute = true, WorkingDirectory = folder };
        if (options.AllUsers && !payload.TestBuild) start.Verb = "runas";
        Process process;
        try { process = Process.Start(start) ?? throw new InvalidOperationException(L.T("Setup konnte nicht gestartet werden.", "Setup could not be started.")); }
        catch (Win32Exception ex) when (ex.NativeErrorCode == 1223)
        {
            if (cancel.Requested) return new Result { ExitCode = 2, Cancelled = true, Error = CancelledText(options.Update) };
            return new Result { ExitCode = -1223, Error = L.T("Die Windows-Bestätigung wurde abgelehnt. Ohne Adminrechte kannst du EmberDeck „Nur für mich“ installieren.", "The Windows confirmation was declined. Without admin rights you can install EmberDeck “Just for me”.") };
        }
        catch (Win32Exception ex) when (BlockedByWindows(ex))
        {
            return new Result { ExitCode = -ex.NativeErrorCode, Error = BlockedText };
        }
        var read = 0;
        while (!process.HasExited)
        {
            // Not cancellable through the token: once started, the engine finishes or rolls back by itself (CancelSignal).
            await Task.Delay(150).ConfigureAwait(true);
            read = ReadProgress(progressFile, read, progress);
        }
        ReadProgress(progressFile, read, progress);
        var log = FindInnoLog(Path.GetTempPath(), started);
        var result = new Result { ExitCode = process.ExitCode, LogPath = log, Warning = WarningFrom(progressFile), RemoteWarning = RemoteWarningFrom(progressFile) };
        if (result.ExitCode != 0 && IsCancelExit(result.ExitCode, cancel.Requested)) { result.Cancelled = true; result.Error = CancelledText(options.Update); }
        else if (result.ExitCode != 0) result.Error = ErrorText(result.ExitCode, progressFile, log);
        return result;
    }

    private static int ReadProgress(string path, int alreadyRead, IProgress<(int, string)> progress)
    {
        string[] lines;
        try { if (!File.Exists(path)) return alreadyRead; using var s = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete); lines = new StreamReader(s).ReadToEnd().Split(new[] { '\r', '\n' }, StringSplitOptions.RemoveEmptyEntries); }
        catch (IOException) { return alreadyRead; }
        foreach (var line in lines.Skip(alreadyRead))
        {
            if (line.StartsWith("progress ") && int.TryParse(line.Substring(9), out var p)) progress.Report((p, "copying"));
            else if (line == "cancelled") progress.Report((-1, "cancelling"));
            else if (line.StartsWith("stage ")) progress.Report((-1, line.Substring(6)));
            else if (line == "done") progress.Report((100, "done"));
        }
        return lines.Length;
    }

    private static string ErrorText(int code, string progressFile, string log)
    {
        try
        {
            if (File.Exists(progressFile))
            {
                var error = File.ReadAllLines(progressFile).LastOrDefault(l => l.StartsWith("error "));
                if (error != null) return error.Substring(6);
            }
        }
        // Unreadable: the general text for the exit code below.
        catch (IOException ex) { SetupLog.Failed("progress-read", ex); }
        return code switch
        {
            1 => L.T("Setup konnte nicht starten.", "Setup could not start."),
            // Inno Setup exit codes: 2/5 cancelled, 3/4 fatal error, 7 preparation stopped, 8 restart needed.
            2 or 5 => L.T("Die Installation wurde abgebrochen.", "The installation was cancelled."),
            3 or 4 => L.T("Bei der Installation ist ein Fehler aufgetreten. Es wurde nichts Unvollständiges zurückgelassen, soweit Windows das zulässt.", "An error occurred during installation. Nothing incomplete was left behind, as far as Windows allows."),
            7 => L.T("Die Installation konnte nicht vorbereitet werden.", "The installation could not be prepared."),
            8 => L.T("Windows muss neu gestartet werden, bevor EmberDeck installiert werden kann.", "Windows must restart before EmberDeck can be installed."),
            _ => L.T($"Die Installation endete mit Code {code}.", $"The installation ended with code {code}."),
        } + (File.Exists(log) ? L.T(" Einzelheiten stehen im Protokoll.", " Details are in the log.") : "");
    }

    public static string CancelledText(bool update) => update
        ? L.T("Das Update wurde abgebrochen, bevor Dateien ersetzt wurden. Die installierte Version bleibt unverändert.", "The update was cancelled before any file was replaced. The installed version stays as it was.")
        : L.T("Es wurde nichts installiert; bereits kopierte Dateien wurden wieder entfernt. Du kannst die Installation jederzeit erneut starten.", "Nothing was installed; files that were already copied have been removed. You can start the installation again at any time.");

    private const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";

    /// <summary>EmberDeck's entry in the Windows autostart of the account Setup runs as, written or removed: the same entry
    /// EmberDeck writes itself (with a second screen it only starts when that screen is connected). Never by the elevated
    /// engine, which may run under an administrator's account.</summary>
    public static void SetAutostart(string directory, bool on) => SetAutostart(directory, on, Registry.CurrentUser, RunKey);

    internal static void SetAutostart(string directory, bool on, RegistryKey root, string keyPath)
    {
        try
        {
            if (on)
            {
                using var key = root.CreateSubKey(keyPath);
                key?.SetValue("EmberDeck", "\"" + Path.Combine(directory, "EmberDeck.exe") + "\" --autostart");
            }
            else
            {
                using var key = root.OpenSubKey(keyPath, writable: true);
                key?.DeleteValue("EmberDeck", throwOnMissingValue: false);
            }
        }
        // Not written (a policy): EmberDeck's own setup and its settings show the switch as it really is.
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { SetupLog.Failed("autostart", ex); }
    }

    /// <summary>The account Setup runs as has the entry already.</summary>
    public static bool AutostartOn() => AutostartOn(Registry.CurrentUser, RunKey);

    internal static bool AutostartOn(RegistryKey root, string keyPath)
    {
        try { using var key = root.OpenSubKey(keyPath); return key?.GetValue("EmberDeck") is string; }
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { SetupLog.Failed("autostart-read", ex); return false; }
    }

    /// <summary>Setup runs as the person who is signed in to this Windows session. Not so when a standard user started it
    /// "as administrator" with somebody else's account: HKCU and the data folder are that account's then.</summary>
    public static bool OwnAccount()
    {
        try
        {
            using var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
            return SameAccount(identity.Name, SessionText(7), SessionText(5)); // WTSDomainName, WTSUserName
        }
        catch (System.Security.SecurityException ex) { SetupLog.Failed("account", ex); return true; }
    }

    /// <summary>"DOMAIN\name" of the process against the session's domain and user; without an answer from Windows the
    /// process's own account counts, as it always did.</summary>
    internal static bool SameAccount(string account, string domain, string user) =>
        user.Length == 0 || string.Equals(account, domain + "\\" + user, StringComparison.OrdinalIgnoreCase);

    private static string SessionText(int what)
    {
        if (!WTSQuerySessionInformation(IntPtr.Zero, -1 /* this session */, what, out var buffer, out _)) return "";
        try { return Marshal.PtrToStringUni(buffer) ?? ""; }
        finally { WTSFreeMemory(buffer); }
    }
    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode, EntryPoint = "WTSQuerySessionInformationW")] private static extern bool WTSQuerySessionInformation(IntPtr server, int session, int what, out IntPtr buffer, out int bytes);
    [DllImport("wtsapi32.dll")] private static extern void WTSFreeMemory(IntPtr memory);

    /// <summary>Update mode of a new installation for EmberDeck's first start (read and removed there, AppInfo.TakeInstallerUpdateMode).</summary>
    public static void SetUpdateMode(bool automatic)
    {
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\EmberDeck");
            key?.SetValue("UpdateMode", automatic ? "auto" : "manual");
        }
        // Not written: EmberDeck then starts with its default (automatic updates), changeable in its settings.
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { SetupLog.Failed("update-mode", ex); }
    }

    /// <summary>How the person wants to use EmberDeck (panel, devices, both), for the app's first start; written like the update mode.</summary>
    public static void SetUsage(string usage)
    {
        if (usage is not ("panel" or "devices" or "both")) return;
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\EmberDeck");
            key?.SetValue("Usage", usage);
        }
        // Not written: EmberDeck then asks in its own setup as before.
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { SetupLog.Failed("usage", ex); }
    }

    /// <summary>What phones and tablets may do (token list of DeviceRightsChoice, e.g. "control,launch,data" or "view"), for the
    /// app's first start: it takes the value over once into its device defaults and removes it (AppInfo.TakeInstallerDeviceRights).
    /// Nothing is written for an unknown or empty list (the app then offers everything, as without the page).</summary>
    public static void SetDeviceRights(string tokens) => SetDeviceRights(tokens, Registry.CurrentUser, @"Software\EmberDeck");

    internal static void SetDeviceRights(string tokens, RegistryKey root, string keyPath)
    {
        if (!DeviceRightsChoice.Valid(tokens)) return;
        try
        {
            using var key = root.CreateSubKey(keyPath);
            key?.SetValue("DeviceRights", tokens.Trim());
        }
        // Not written: EmberDeck then offers everything, as without the page.
        catch (Exception ex) when (ex is UnauthorizedAccessException or System.Security.SecurityException or IOException) { SetupLog.Failed("device-rights", ex); }
    }

    /// <summary>Downloads Microsoft's WebView2 Evergreen bootstrapper and installs the runtime (only when missing and asked for).</summary>
    public static async Task<bool> InstallWebView2Async(CancellationToken token)
    {
        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
        var folder = Path.Combine(Path.GetTempPath(), "EmberDeckWebView2-" + Guid.NewGuid().ToString("N").Substring(0, 8));
        Directory.CreateDirectory(folder);
        var target = Path.Combine(folder, "MicrosoftEdgeWebview2Setup.exe");
        try
        {
            using (var http = new HttpClient { Timeout = TimeSpan.FromMinutes(2) })
            using (var response = await http.GetAsync("https://go.microsoft.com/fwlink/p/?LinkId=2124703", HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(true))
            {
                response.EnsureSuccessStatusCode();
                if (response.Content.Headers.ContentLength is long length && length > WebView2BootstrapperLimit) throw new InvalidDataException(WebView2TooLarge);
                using var input = await response.Content.ReadAsStreamAsync().ConfigureAwait(true);
                using var file = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                await CopyLimitedAsync(input, file, WebView2BootstrapperLimit, token).ConfigureAwait(true);
            }
            // Only a file with a valid Authenticode signature from Microsoft is run, and it stays locked against changes
            // from the check until it has finished.
            using (new FileStream(target, FileMode.Open, FileAccess.Read, FileShare.Read))
            {
                if (!SignedByMicrosoft(target)) throw new InvalidOperationException(L.T("Die heruntergeladene Datei ist nicht gültig von Microsoft signiert und wurde nicht ausgeführt.", "The downloaded file is not validly signed by Microsoft and was not run."));
                using var process = Process.Start(new ProcessStartInfo(target, "/silent /install") { UseShellExecute = true });
                if (process == null) return false;
                await Task.Run(() => process.WaitForExit(), token).ConfigureAwait(true);
            }
            return WebView2Installed();
        }
        // Also after a failed or refused download the temporary folder goes.
        finally { RemoveFolder(folder, "webview2-cleanup"); }
    }

    /// <summary>Microsoft's Evergreen bootstrapper is about 2 MB; anything far larger is not it.</summary>
    internal const long WebView2BootstrapperLimit = 10L * 1024 * 1024;
    private static string WebView2TooLarge => L.T("Die WebView2-Datei von Microsoft ist unerwartet groß und wurde nicht ausgeführt.", "The WebView2 file from Microsoft is unexpectedly large and was not run.");

    /// <summary>Copies at most <paramref name="limit"/> bytes; more means the download is refused.</summary>
    internal static async Task CopyLimitedAsync(Stream source, Stream target, long limit, CancellationToken token)
    {
        var buffer = new byte[81920]; long total = 0; int read;
        while ((read = await source.ReadAsync(buffer, 0, buffer.Length, token).ConfigureAwait(true)) > 0)
        {
            total += read;
            if (total > limit) throw new InvalidDataException(WebView2TooLarge);
            await target.WriteAsync(buffer, 0, read, token).ConfigureAwait(true);
        }
    }

    /// <summary>The signer's organisation (O) and common name (CN) are exactly "Microsoft Corporation", read as attributes
    /// of the certificate (src/Shared/Authenticode.cs).</summary>
    internal static readonly Func<System.Security.Cryptography.X509Certificates.X509Certificate, bool> MicrosoftSigner = EmberDeck.Services.Authenticode.Signer("Microsoft Corporation", "Microsoft Corporation");

    /// <summary>Valid signature, revocation checked for the whole chain: a revoked Microsoft certificate is refused.</summary>
    private static bool SignedByMicrosoft(string path) => EmberDeck.Services.Authenticode.SignedBy(path, MicrosoftSigner);

    /// <summary>Windows application control refused the start: 4551 = Smart App Control or App Control for Business,
    /// 1260 = AppLocker or a software restriction policy. EmberDeck's files are not code-signed yet.</summary>
    internal static bool BlockedByWindows(Win32Exception error) => error.NativeErrorCode is 4551 or 1260;
    internal static string BlockedText => L.T(
        "Windows hat den Start blockiert (Smart App Control oder eine andere Windows-Richtlinie). EmberDeck ist noch nicht signiert; solange Smart App Control eingeschaltet ist, lässt Windows es nicht starten.",
        "Windows blocked the start (Smart App Control or another Windows policy). EmberDeck is not code-signed yet; while Smart App Control is on, Windows does not let it start.");

    /// <summary>Starts the installed EmberDeck without admin rights (Setup itself normally runs as the signed-in user).
    /// <paramref name="language"/> ("de"/"en") preselects the language of EmberDeck's own first-run setup.</summary>
    public static void StartApp(string directory, bool testBuild, string language = "de")
    {
        var start = AppStart(directory, testBuild, language, RunsElevated());
        if (start != null) Process.Start(start);
    }

    /// <summary>
    /// How EmberDeck is started. Setup started "as administrator" would pass its admin token on, and EmberDeck would
    /// then start shortcuts, games and the AI tools elevated and refuse the Discord pipe. Elevated, the program is handed
    /// to the desktop's Explorer, which starts it as the signed-in user (Explorer passes no arguments, so EmberDeck then
    /// opens with its own first-run check and the Windows language). Null when the program is missing.
    /// </summary>
    internal static ProcessStartInfo? AppStart(string directory, bool testBuild, string language, bool elevated)
    {
        var exe = Path.Combine(directory, "EmberDeck.exe");
        if (!File.Exists(exe)) return null;
        if (elevated)
            return new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), "\"" + exe + "\"") { UseShellExecute = false, WorkingDirectory = directory };
        // A test build starts with its own data folder, so it never reads or writes the real profile.
        var args = (testBuild ? $"--first-run \"--data-dir={Path.Combine(Path.GetTempPath(), "EmberDeckTestData")}\"" : "--first-run") + (language is "en" ? " --language=en" : " --language=de");
        return new ProcessStartInfo(exe, args) { UseShellExecute = true, WorkingDirectory = directory };
    }

    /// <summary>This process has an elevated (administrator) token.</summary>
    internal static bool RunsElevated()
    {
        try
        {
            using var identity = System.Security.Principal.WindowsIdentity.GetCurrent();
            return new System.Security.Principal.WindowsPrincipal(identity).IsInRole(System.Security.Principal.WindowsBuiltInRole.Administrator);
        }
        catch (System.Security.SecurityException) { return false; }
    }
}

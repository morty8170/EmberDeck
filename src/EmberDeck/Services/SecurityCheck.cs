using System.Runtime.InteropServices;
using System.Text;
using System.Xml.Linq;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>
/// "Sicherheit &amp; Kompatibilität": which EmberDeck parts Windows actually blocks, with the evidence, plus the Smart App
/// Control state and this copy's code signature. A part counts as blocked only with proof (Windows refused a test start,
/// the service manager logged the block, or a real start failed with the application-control error); a state that only
/// fits a block is "suspected", and Smart App Control being on is never reported as a problem by itself.
/// Reads only: it never changes a Windows setting, adds an exception or works around a protection.
/// Runs about 30 seconds after the start, on request, after a blocked start, and when the Smart App Control state
/// changes (a cheap state read every 15 minutes).
/// </summary>
public sealed class SecurityCheck
{
    public sealed record Component(string Id, string State, string Evidence, string? Cause, DateTimeOffset? LastBlocked, string? Detail);
    public sealed record Report(DateTimeOffset CheckedAt, object Windows, object SmartAppControl, string SmartScreen, object Signature, Component[] Components, string Summary, bool ReenableHint);

    private readonly SemaphoreSlim _gate = new(1, 1);
    private DateTimeOffset _nextFull = DateTimeOffset.UtcNow.AddSeconds(30), _nextState = DateTimeOffset.MaxValue;
    private SmartAppControlState? _lastSac;
    public Report? Last { get; private set; }
    public event Action<Report>? Checked;

    /// <summary>Time for a run: the first one after the start, or a state read that may lead to a full one.</summary>
    public bool Due => DateTimeOffset.UtcNow >= _nextFull || DateTimeOffset.UtcNow >= _nextState;

    /// <summary>Called from the regular poll: the first full check, then only the Smart App Control state.</summary>
    public async Task TickAsync()
    {
        if (DateTimeOffset.UtcNow >= _nextFull) { await RunAsync(); return; }
        if (DateTimeOffset.UtcNow < _nextState) return;
        _nextState = DateTimeOffset.UtcNow.AddMinutes(15);
        var state = await Task.Run(() => WindowsProtection.ReadSmartAppControl().State);
        if (state != _lastSac) await RunAsync();
    }

    public async Task<Report> RunAsync()
    {
        await _gate.WaitAsync();
        try
        {
            var report = await Task.Run(_build ?? Build);
            Last = report; LastError = null; _nextFull = DateTimeOffset.MaxValue; _nextState = DateTimeOffset.UtcNow.AddMinutes(15);
            Checked?.Invoke(report);
            return report;
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            // A check that keeps failing must not run again with every poll (every 2 s): the next try comes in 15
            // minutes, and the diagnostic report says that the last check failed.
            LastError = ex.GetType().Name; _nextFull = DateTimeOffset.UtcNow.Add(RetryAfterFailure); _nextState = DateTimeOffset.MaxValue;
            Log.Error("security-check", ex);
            throw;
        }
        finally { _gate.Release(); }
    }
    /// <summary>Wait before the next full check after one failed.</summary>
    internal static readonly TimeSpan RetryAfterFailure = TimeSpan.FromMinutes(15);
    /// <summary>Kind of error of the last failed check (null after a successful one), for the diagnostic report.</summary>
    public string? LastError { get; private set; }
    internal DateTimeOffset NextFull => _nextFull;
    private readonly Func<Report>? _build;
    public SecurityCheck() { }
    /// <summary>For tests: a check that builds its report with <paramref name="build"/> instead of reading Windows.</summary>
    internal SecurityCheck(Func<Report> build) { _build = build; }

    private Report Build()
    {
        var (build, revision, display) = WindowsProtection.WindowsVersion();
        var sac = WindowsProtection.ReadSmartAppControl();
        _lastSac = sac.State;
        var app = AppContext.BaseDirectory;
        var exe = Environment.ProcessPath ?? Path.Combine(app, "EmberDeck.exe");
        var signature = WindowsProtection.ReadSignature(exe);
        var events = ReadBlockEvents(app, AppPaths.FilePath("updates"));
        var service = ReadService();
        var inputs = new Inputs(sac.State, signature.State,
            Probe(exe), service.Installed ? Probe(service.Image) : null, File.Exists(Path.Combine(app, "unins000.exe")) ? Probe(Path.Combine(app, "unins000.exe")) : null,
            service, events, AppControl.Recent());
        var components = Evaluate(inputs);
        foreach (var c in components.Where(c => c.State == "ok")) AppControl.Forget(c.Id);
        return new Report(DateTimeOffset.UtcNow,
            new { build, revision, version = display },
            new { state = Name(sac.State), source = sac.Source, reenable = WindowsProtection.ReenableWay(build, revision) },
            ReadSmartScreen(),
            new { state = Name(signature.State), publisher = signature.Publisher },
            components, Summary(components, sac.State, signature.State),
            signature.State == SignatureState.Trusted && sac.State == SmartAppControlState.Off);
    }

    /* ---------------- evaluation (pure, tested) ---------------- */

    internal sealed record ProbeResult(StartProbe Result, int Error);
    internal sealed record ServiceInfo(bool Installed, string Image, bool Running, bool StartBlocked, DateTimeOffset? StartBlockedAt);
    internal sealed record BlockEvent(DateTimeOffset Time, string File, string Part, bool Audit, bool SmartAppControl);
    internal sealed record Inputs(SmartAppControlState Sac, SignatureState Signature, ProbeResult App, ProbeResult? Service, ProbeResult? Uninstaller,
        ServiceInfo ServiceState, BlockEvent[] Events, AppControl.Block[] Launches);

    internal static Component[] Evaluate(Inputs input)
    {
        var list = new List<Component>();
        DateTimeOffset? Last(string part) => input.Events.Where(e => e.Part == part && !e.Audit).Select(e => (DateTimeOffset?)e.Time).DefaultIfEmpty(null).Max();
        string? CauseOf(ProbeResult? probe, string part)
        {
            if (probe?.Error == WindowsProtection.DisabledByPolicy) return "appLocker";
            var evt = input.Events.Where(e => e.Part == part && !e.Audit).OrderByDescending(e => e.Time).FirstOrDefault();
            if (evt != null) return evt.SmartAppControl ? "smartAppControl" : "appControl";
            return input.Sac == SmartAppControlState.On ? "smartAppControl" : "appControl";
        }
        Component FromProbe(string id, ProbeResult probe) => probe.Result switch
        {
            StartProbe.Blocked => new(id, "blocked", "probe", CauseOf(probe, id), Last(id) ?? DateTimeOffset.UtcNow, null),
            StartProbe.Allowed => new(id, "ok", "probe", null, Last(id), null),
            StartProbe.Missing => new(id, "suspected", "missing", null, Last(id), null),
            _ => new(id, "untested", "none", null, Last(id), null),
        };

        // Starting EmberDeck again (Start menu, autostart, after an update): the running copy keeps working either way.
        list.Add(FromProbe("restart", input.App));

        // The CPU sensor service (CPU temperature, FPS): proof from the service manager or a test start of its file.
        if (input.ServiceState.Installed && input.Service is { } service)
        {
            var c = FromProbe("cpuSensor", service);
            if (c.State != "blocked" && input.ServiceState.StartBlocked && !input.ServiceState.Running)
                c = new("cpuSensor", "blocked", "service", CauseOf(service, "cpuSensor"), input.ServiceState.StartBlockedAt ?? Last("cpuSensor"), null);
            else if (c.State == "ok" && !input.ServiceState.Running && input.Sac == SmartAppControlState.On && Last("cpuSensor") != null)
                c = c with { State = "suspected", Evidence = "event" };
            list.Add(c);
        }
        else list.Add(new("cpuSensor", "absent", "none", null, null, null));

        if (input.Uninstaller is { } uninstaller) list.Add(FromProbe("uninstaller", uninstaller));

        // Only known from a real attempt: the update installer, a library, a program from a shortcut or game tile.
        foreach (var part in new[] { "update", "modules", "programs" })
        {
            var launch = input.Launches.FirstOrDefault(l => l.Feature == part);
            var last = Last(part);
            if (launch != null) list.Add(new(part, "blocked", "launch", CauseOf(null, part), launch.Time, part == "programs" ? launch.File : null));
            else if (last != null) list.Add(new(part, "suspected", "event", CauseOf(null, part), last, null));
        }
        return list.ToArray();
    }

    /// <summary>"blocked": at least one part proven blocked. "attention": nothing blocked, but a part may be (suspected),
    /// or Smart App Control checks this unsigned copy. "ok": nothing to do.</summary>
    internal static string Summary(Component[] components, SmartAppControlState sac, SignatureState signature)
    {
        if (components.Any(c => c.State == "blocked")) return "blocked";
        if (components.Any(c => c.State == "suspected")) return "attention";
        if (signature != SignatureState.Trusted && sac is SmartAppControlState.On or SmartAppControlState.Evaluation) return "attention";
        return "ok";
    }

    private static string Name(SmartAppControlState state) => state switch
    {
        SmartAppControlState.On => "on", SmartAppControlState.Off => "off", SmartAppControlState.Evaluation => "evaluation",
        SmartAppControlState.Unavailable => "unavailable", _ => "unknown",
    };
    private static string Name(SignatureState state) => state switch
    {
        SignatureState.Trusted => "trusted", SignatureState.NotSigned => "notSigned", SignatureState.Untrusted => "untrusted", _ => "unknown",
    };

    private static ProbeResult Probe(string path)
    {
        var result = WindowsProtection.ProbeStart(path, out var error);
        return new ProbeResult(result, error);
    }

    /* ---------------- Windows sources ---------------- */

    /// <summary>SmartScreen warns once before a downloaded program first starts ("Trotzdem ausführen" is possible); it
    /// does not stop an installed EmberDeck. Group policy first, then the setting in Windows Security.</summary>
    internal static string ReadSmartScreen()
    {
        try
        {
            using var policy = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Policies\Microsoft\Windows\System");
            if (policy?.GetValue("EnableSmartScreen") is int enabled) return enabled == 0 ? "off" : "on";
            using var explorer = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer");
            var value = explorer?.GetValue("SmartScreenEnabled") as string;
            if (string.IsNullOrEmpty(value)) return "unknown";
            return value.Equals("Off", StringComparison.OrdinalIgnoreCase) ? "off" : "on";
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return "unknown"; }
    }

    private static ServiceInfo ReadService()
    {
        string image = Path.Combine(AppContext.BaseDirectory, "Sensor", "EmberDeck.CpuSensor.exe");
        string? display = null;
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\" + CpuSample.ServiceName);
            if (key == null) return new ServiceInfo(false, image, false, false, null);
            if (key.GetValue("ImagePath") is string path) image = path.Trim().Trim('"');
            display = key.GetValue("DisplayName") as string;
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return new ServiceInfo(false, image, false, false, null); }
        var running = ServiceRunning(CpuSample.ServiceName);
        var blockedAt = ServiceStartBlocked(CpuSample.ServiceName, display);
        return new ServiceInfo(true, image, running, blockedAt != null, blockedAt);
    }

    /// <summary>Service manager events since the last boot: 7000 ("could not be started") with the application-control
    /// error as reason (%%4551, %%1260), naming this service.</summary>
    private static DateTimeOffset? ServiceStartBlocked(string service, string? display)
    {
        var uptime = TimeSpan.FromMilliseconds(Environment.TickCount64);
        var query = $"*[System[Provider[@Name='Service Control Manager'] and EventID=7000 and TimeCreated[timediff(@SystemTime) <= {(long)uptime.TotalMilliseconds}]]]";
        foreach (var xml in EventLogReader.Read("System", query, 50))
        {
            var e = ParseServiceEvent(xml);
            if (e == null) continue;
            var (time, name, reason) = e.Value;
            var ours = name.Equals(service, StringComparison.OrdinalIgnoreCase) || (display != null && name.Equals(display, StringComparison.OrdinalIgnoreCase));
            if (ours && reason.Trim() is "%%4551" or "%%1260") return time;
        }
        return null;
    }

    internal static (DateTimeOffset Time, string Name, string Reason)? ParseServiceEvent(string xml)
    {
        try
        {
            var doc = XDocument.Parse(xml);
            XNamespace ns = "http://schemas.microsoft.com/win/2004/08/events/event";
            var time = DateTimeOffset.Parse(doc.Descendants(ns + "TimeCreated").First().Attribute("SystemTime")!.Value, System.Globalization.CultureInfo.InvariantCulture);
            var data = doc.Descendants(ns + "Data").ToArray();
            string Value(string name, int index) => data.FirstOrDefault(d => (string?)d.Attribute("Name") == name)?.Value ?? (data.Length > index ? data[index].Value : "");
            return (time, Value("param1", 0), Value("param2", 1));
        }
        catch (Exception ex) when (ex is System.Xml.XmlException or FormatException or InvalidOperationException) { return null; }
    }

    /// <summary>Code Integrity blocks (3077) and audit hits (3076) of the last 7 days for files in the EmberDeck folder
    /// or its update folder, mapped to the part they belong to. Readable for signed-in users without admin rights.</summary>
    private static BlockEvent[] ReadBlockEvents(string appDirectory, string updateDirectory)
    {
        var drives = DriveMap();
        var list = new List<BlockEvent>();
        foreach (var xml in EventLogReader.Read("Microsoft-Windows-CodeIntegrity/Operational", "*[System[(EventID=3077 or EventID=3076) and TimeCreated[timediff(@SystemTime) <= 604800000]]]", 300))
            if (ParseBlockEvent(xml, drives, appDirectory, updateDirectory) is { } e) list.Add(e);
        return list.ToArray();
    }

    internal static BlockEvent? ParseBlockEvent(string xml, IReadOnlyDictionary<string, string> drives, string appDirectory, string updateDirectory)
    {
        try
        {
            var doc = XDocument.Parse(xml);
            XNamespace ns = "http://schemas.microsoft.com/win/2004/08/events/event";
            var id = (int?)doc.Descendants(ns + "EventID").FirstOrDefault() ?? 0;
            var time = DateTimeOffset.Parse(doc.Descendants(ns + "TimeCreated").First().Attribute("SystemTime")!.Value, System.Globalization.CultureInfo.InvariantCulture);
            string? Data(string name) => doc.Descendants(ns + "Data").FirstOrDefault(d => (string?)d.Attribute("Name") == name)?.Value;
            var file = ToDosPath(Data("File Name") ?? Data("FileNameBuffer") ?? "", drives);
            var part = PartOf(file, appDirectory, updateDirectory);
            if (part == null) return null;
            var policy = Data("PolicyName") ?? "";
            return new BlockEvent(time, Path.GetFileName(file), part, id == 3076, policy.Contains("VerifiedAndReputable", StringComparison.OrdinalIgnoreCase));
        }
        catch (Exception ex) when (ex is System.Xml.XmlException or FormatException or InvalidOperationException) { return null; }
    }

    /// <summary>Which EmberDeck part a blocked file belongs to; null for files of other programs (never reported).</summary>
    internal static string? PartOf(string file, string appDirectory, string updateDirectory)
    {
        static string Folder(string path) => Path.TrimEndingDirectorySeparator(path) + Path.DirectorySeparatorChar;
        if (file.StartsWith(Folder(updateDirectory), StringComparison.OrdinalIgnoreCase)) return "update";
        if (!file.StartsWith(Folder(appDirectory), StringComparison.OrdinalIgnoreCase)) return null;
        var relative = file[Folder(appDirectory).Length..];
        var name = Path.GetFileName(relative);
        if (relative.StartsWith("Sensor" + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) return "cpuSensor";
        if (name.Equals("EmberDeck.exe", StringComparison.OrdinalIgnoreCase)) return "restart";
        if (name.StartsWith("unins", StringComparison.OrdinalIgnoreCase) && name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return "uninstaller";
        return "modules";
    }

    /// <summary>\Device\HarddiskVolume3\Program Files\… → C:\Program Files\… with the drive map of this PC.</summary>
    internal static string ToDosPath(string devicePath, IReadOnlyDictionary<string, string> drives)
    {
        foreach (var (device, letter) in drives)
            if (devicePath.StartsWith(device + "\\", StringComparison.OrdinalIgnoreCase)) return letter + devicePath[device.Length..];
        return devicePath;
    }

    private static Dictionary<string, string> DriveMap()
    {
        var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var drive in Environment.GetLogicalDrives())
        {
            var letter = drive.TrimEnd('\\');
            var target = new StringBuilder(260);
            if (QueryDosDevice(letter, target, target.Capacity) > 0) map[target.ToString()] = letter;
        }
        return map;
    }

    private static bool ServiceRunning(string name)
    {
        var manager = OpenSCManager(null, null, 0x0001); // SC_MANAGER_CONNECT
        if (manager == IntPtr.Zero) return false;
        try
        {
            var service = OpenService(manager, name, 0x0004); // SERVICE_QUERY_STATUS
            if (service == IntPtr.Zero) return false;
            try { return QueryServiceStatus(service, out var status) && status.CurrentState == 4; } // SERVICE_RUNNING
            finally { CloseServiceHandle(service); }
        }
        finally { CloseServiceHandle(manager); }
    }

    /* ---------------- diagnostics ---------------- */

    /// <summary>The report for the diagnostic file: states, evidence kinds and times only; no file or program names.</summary>
    public static JsonNode? ForDiagnostics(JsonNode? report)
    {
        if (report is not JsonObject source) return null;
        var copy = (JsonObject)source.DeepClone();
        if (copy["components"] is JsonArray components)
            foreach (var component in components.OfType<JsonObject>()) component.Remove("detail");
        return copy;
    }

    [StructLayout(LayoutKind.Sequential)] private struct ServiceStatus { public int ServiceType, CurrentState, ControlsAccepted, Win32ExitCode, ServiceSpecificExitCode, CheckPoint, WaitHint; }
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern IntPtr OpenSCManager(string? machine, string? database, uint access);
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern IntPtr OpenService(IntPtr manager, string name, uint access);
    [DllImport("advapi32.dll", SetLastError = true)] private static extern bool QueryServiceStatus(IntPtr service, out ServiceStatus status);
    [DllImport("advapi32.dll")] private static extern bool CloseServiceHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern uint QueryDosDevice(string device, StringBuilder target, int max);
}

/// <summary>Reads events from a Windows event log channel (wevtapi), newest first, as XML. Returns nothing when the
/// channel is missing or not readable for this account.</summary>
internal static class EventLogReader
{
    public static IEnumerable<string> Read(string channel, string query, int max)
    {
        const int ChannelPath = 0x1, ReverseDirection = 0x200, RenderEventXml = 1;
        var results = EvtQuery(IntPtr.Zero, channel, query, ChannelPath | ReverseDirection);
        if (results == IntPtr.Zero) yield break;
        try
        {
            var handles = new IntPtr[16];
            var taken = 0;
            while (taken < max && EvtNext(results, handles.Length, handles, 2000, 0, out var returned))
                foreach (var xml in Batch(handles, returned, handle =>
                {
                    EvtRender(IntPtr.Zero, handle, RenderEventXml, 0, IntPtr.Zero, out var needed, out _);
                    var buffer = Marshal.AllocHGlobal(needed);
                    try { return EvtRender(IntPtr.Zero, handle, RenderEventXml, needed, buffer, out _, out _) ? Marshal.PtrToStringUni(buffer) : null; }
                    finally { Marshal.FreeHGlobal(buffer); }
                }, handle => EvtClose(handle)))
                    if (taken++ < max) yield return xml;
        }
        finally { EvtClose(results); }
    }

    /// <summary>
    /// Renders one batch of event handles. Every handle is closed exactly once, also those not reached yet when the
    /// caller stops early (e.g. FirstOrDefault after a found service block): the rest is closed in the finally.
    /// </summary>
    internal static IEnumerable<string> Batch(IntPtr[] handles, int returned, Func<IntPtr, string?> render, Action<IntPtr> close)
    {
        var next = 0;
        try
        {
            while (next < returned)
            {
                string? xml;
                try { xml = render(handles[next]); }
                finally { close(handles[next]); next++; }
                if (xml != null) yield return xml;
            }
        }
        finally { for (; next < returned; next++) close(handles[next]); }
    }
    [DllImport("wevtapi.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr EvtQuery(IntPtr session, string path, string query, int flags);
    [DllImport("wevtapi.dll", SetLastError = true)] private static extern bool EvtNext(IntPtr results, int count, [Out] IntPtr[] events, int timeout, int flags, out int returned);
    [DllImport("wevtapi.dll", SetLastError = true)] private static extern bool EvtRender(IntPtr context, IntPtr fragment, int flags, int bufferSize, IntPtr buffer, out int used, out int properties);
    [DllImport("wevtapi.dll")] private static extern bool EvtClose(IntPtr handle);
}

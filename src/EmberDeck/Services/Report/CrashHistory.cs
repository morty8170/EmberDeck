using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml.Linq;

namespace EmberDeck.Services.Report;

/// <summary>Reads what Windows recorded about EmberDeck's recent crashes and the last session's end (on demand only: a
/// report, the start after an unclean end; never subscribed). The Application log gives Application Error 1000, Windows
/// Error Reporting 1001, Application Hang 1002 and .NET Runtime 1026 of EmberDeck.exe (msedgewebview2.exe is not counted:
/// the same runtime serves other programs); the System log gives Kernel-Power 41 and EventLog 6008 (Windows itself ended
/// unexpectedly), User32 1074, EventLog 6006, Kernel-General 13 (Windows shut down or restarted normally) and
/// Kernel-General 12, Kernel-Boot 27 (Windows started, also after Fast Startup). A shutdown counts only with a start
/// after it (1074 is written when a shutdown begins, also one that is cancelled); signing out leaves none of these. Both
/// logs are readable without admin rights; a refused or missing log reads as nothing. Of an event only the faulting module's allowlisted class, the exception code and a pattern-checked .NET exception type are kept:
/// never its message, a path (AppPath, ModulePath, report files) or a program name.</summary>
internal static partial class CrashHistory
{
    /// <summary>The whole read gives up after this long (both logs) and reports nothing.</summary>
    internal static readonly TimeSpan Limit = TimeSpan.FromSeconds(2);
    internal const int MaxApplicationEvents = 200, MaxSystemEvents = 40;
    /// <summary>A report of Windows Error Reporting within this time of an Application Error (or Hang) event is the same
    /// crash, reported twice.</summary>
    internal static readonly TimeSpan SameCrash = TimeSpan.FromMinutes(2);
    private const string ProcessName = "EmberDeck.exe";

    /// <summary>Crash facts since <paramref name="since"/> (default: the last 24 hours). Never throws: anything that goes
    /// wrong (no access, time-out, unreadable events) gives zeros.</summary>
    public static CrashFacts Read(DateTimeOffset? since = null) => Read(since, EventLogReader.Read);

    /// <summary>The same with a reader of its own (tests: one that hangs).</summary>
    internal static CrashFacts Read(DateTimeOffset? since, Func<string, string, int, IEnumerable<string>> read)
    {
        var now = DateTimeOffset.UtcNow;
        var from = since ?? now - TimeSpan.FromHours(24);
        var unclean = App.LastRunUnclean;
        try
        {
            var work = Task.Run(() => Collect(from, now, unclean, read));
            if (work.Wait(Limit)) return work.Result;
            Log.Warn("crash-history", new TimeoutException());
        }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Warn("crash-history", ex is AggregateException a ? a.GetBaseException() : ex); }
        return Empty(unclean);
    }

    internal static CrashFacts Empty(bool unclean) => new(unclean, false, 0, 0, 0, null, null, null, null);

    /// <summary>Queries both logs through <paramref name="read"/> (channel, XPath, max) and summarises the events.</summary>
    internal static CrashFacts Collect(DateTimeOffset from, DateTimeOffset now, bool unclean, Func<string, string, int, IEnumerable<string>> read)
    {
        // timediff counts back from the moment of the query; one second more covers the time the query takes.
        var window = Math.Max(1000, (long)(now - from).TotalMilliseconds + 1000).ToString(CultureInfo.InvariantCulture);
        var application = $"*[System[Provider[@Name='Application Error' or @Name='Windows Error Reporting' or @Name='Application Hang' or @Name='.NET Runtime'] and (EventID=1000 or EventID=1001 or EventID=1002 or EventID=1026) and TimeCreated[timediff(@SystemTime) <= {window}]]]";
        var system = "*[System[Provider[@Name='Microsoft-Windows-Kernel-Power' or @Name='EventLog' or @Name='User32' or @Name='Microsoft-Windows-Kernel-General' or @Name='Microsoft-Windows-Kernel-Boot']"
            + $" and (EventID=41 or EventID=6008 or EventID=1074 or EventID=6006 or EventID=13 or EventID=12 or EventID=27) and TimeCreated[timediff(@SystemTime) <= {window}]]]";
        var events = read("Application", application, MaxApplicationEvents).Concat(read("System", system, MaxSystemEvents))
            .Select(Parse).OfType<CrashEvent>().ToList();
        return Summarize(events, from, unclean);
    }

    internal enum CrashKind { Crash, Hang, Runtime, ReportedCrash, ReportedHang, PowerLoss, Shutdown, Boot }

    /// <summary>One event as far as it matters here: its kind and time, the faulting module's class, the exception code
    /// and the .NET exception type. Nothing else of the event survives the parser.</summary>
    internal readonly record struct CrashEvent(CrashKind Kind, DateTimeOffset At, string? ModuleClass = null, string? ExceptionCode = null, string? ExceptionType = null);

    /// <summary>Counts the events since <paramref name="from"/>. A WER report close to an Application Error or Hang event
    /// is the same crash and not counted twice; module class and code come from the newest crash, the exception type
    /// from the newest .NET Runtime event.</summary>
    internal static CrashFacts Summarize(IReadOnlyCollection<CrashEvent> all, DateTimeOffset from, bool unclean)
    {
        var events = all.Where(e => e.At >= from).ToList();
        bool Near(CrashEvent report, CrashKind kind) => events.Any(e => e.Kind == kind && (e.At - report.At).Duration() <= SameCrash);
        var crashes = events.Where(e => e.Kind == CrashKind.Crash || (e.Kind == CrashKind.ReportedCrash && !Near(e, CrashKind.Crash))).ToList();
        var hangs = events.Count(e => e.Kind == CrashKind.Hang || (e.Kind == CrashKind.ReportedHang && !Near(e, CrashKind.Hang)));
        var runtime = events.Where(e => e.Kind == CrashKind.Runtime).ToList();
        var ours = events.Where(e => e.Kind is not (CrashKind.PowerLoss or CrashKind.Shutdown or CrashKind.Boot)).ToList();
        // A shutdown that Windows went through: a start of Windows follows it (a cancelled one has none).
        var shutdown = events.Any(s => s.Kind == CrashKind.Shutdown && events.Any(b => b.Kind == CrashKind.Boot && b.At > s.At));
        var faulting = crashes.Where(e => e.ModuleClass != null || e.ExceptionCode != null).OrderBy(e => e.At).LastOrDefault();
        var type = runtime.Where(e => e.ExceptionType != null).OrderBy(e => e.At).LastOrDefault().ExceptionType;
        return new CrashFacts(unclean, events.Any(e => e.Kind == CrashKind.PowerLoss), crashes.Count, hangs, runtime.Count,
            faulting.ModuleClass, faulting.ExceptionCode, type, ours.Count == 0 ? null : ours.Max(e => e.At), shutdown);
    }

    /// <summary>Reads one event (XML as wevtapi renders it). Null for events of other programs, other providers and
    /// anything unreadable.</summary>
    internal static CrashEvent? Parse(string xml)
    {
        try
        {
            var doc = XDocument.Parse(xml);
            XNamespace ns = "http://schemas.microsoft.com/win/2004/08/events/event";
            var system = doc.Root?.Element(ns + "System");
            if (system == null) return null;
            var provider = (string?)system.Element(ns + "Provider")?.Attribute("Name");
            var id = int.TryParse(system.Element(ns + "EventID")?.Value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var number) ? number : -1;
            var stamp = (string?)system.Element(ns + "TimeCreated")?.Attribute("SystemTime");
            if (stamp == null || !DateTimeOffset.TryParse(stamp, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var at)) return null;
            var data = doc.Root!.Element(ns + "EventData")?.Elements(ns + "Data").ToArray() ?? [];
            // Named fields on current Windows, the same fields by position on older builds.
            string? Data(string name, int index)
            {
                var named = data.FirstOrDefault(e => (string?)e.Attribute("Name") == name);
                if (named != null) return named.Value;
                return data.Length > index && data[index].Attribute("Name") == null ? data[index].Value : null;
            }
            switch (provider, id)
            {
                case ("Application Error", 1000):
                    if (!Ours(Data("AppName", 0))) return null;
                    return new CrashEvent(CrashKind.Crash, at, ModuleClass(Data("ModuleName", 3)), Code(Data("ExceptionCode", 6)));
                case ("Application Hang", 1002):
                    return Ours(Data("AppName", 0)) ? new CrashEvent(CrashKind.Hang, at) : null;
                case ("Windows Error Reporting", 1001):
                    {
                        // Bucket, type, event name, response, cab id, then P1 (program) … P10, then report files (paths).
                        if (!Ours(Data("P1", 5))) return null;
                        var name = Data("EventName", 2);
                        if (name is "APPCRASH" or "MoAppCrash") return new CrashEvent(CrashKind.ReportedCrash, at, ModuleClass(Data("P4", 8)), Code(Data("P7", 11)));
                        if (name is "BEX" or "BEX64" or "CLR20r3" or "APPLICATION_FAULT") return new CrashEvent(CrashKind.ReportedCrash, at);
                        if (name is "AppHangB1" or "AppHangXProcB1" or "AppHang") return new CrashEvent(CrashKind.ReportedHang, at);
                        return null;
                    }
                case (".NET Runtime", 1026):
                    {
                        // One text: "Application: EmberDeck.exe", runtime versions, a description and the exception with
                        // its message and stack. Only the program's name on the first line and the type are looked at.
                        var text = data.Length > 0 ? data[0].Value : "";
                        var first = text.Split('\n', 2)[0];
                        var colon = first.IndexOf(':');
                        if (colon < 0 || !Ours(first[(colon + 1)..])) return null;
                        return new CrashEvent(CrashKind.Runtime, at, ExceptionType: ExceptionTypeIn(text));
                    }
                case ("Microsoft-Windows-Kernel-Power", 41):
                case ("EventLog", 6008):
                    return new CrashEvent(CrashKind.PowerLoss, at);
                // Windows went down normally: a shutdown or restart was started (by the user, also with Fast Startup, or
                // by Windows Update), the event log service stopped, the kernel shut down. None of its text is kept.
                case ("User32", 1074):
                case ("EventLog", 6006):
                case ("Microsoft-Windows-Kernel-General", 13):
                    return new CrashEvent(CrashKind.Shutdown, at);
                // Windows started (Kernel-Boot 27 also after Fast Startup).
                case ("Microsoft-Windows-Kernel-General", 12):
                case ("Microsoft-Windows-Kernel-Boot", 27):
                    return new CrashEvent(CrashKind.Boot, at);
                default:
                    return null;
            }
        }
        catch (Exception ex) when (ex is System.Xml.XmlException or FormatException or InvalidOperationException or ArgumentException) { return null; /* an unreadable event is left out */ }
    }

    /// <summary>The program of an event is EmberDeck itself: "EmberDeck.exe", also when the event names a path.</summary>
    internal static bool Ours(string? app)
    {
        if (string.IsNullOrWhiteSpace(app)) return false;
        var name = app.Trim();
        var slash = name.LastIndexOfAny(['\\', '/']);
        return string.Equals(slash >= 0 ? name[(slash + 1)..] : name, ProcessName, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>The faulting module as one of a few fixed classes, never its name: emberdeck, dotnet, webview2,
    /// graphics-nvidia, graphics-amd, graphics-intel, audio, windows, other. Null without a module.</summary>
    internal static string? ModuleClass(string? module)
    {
        if (string.IsNullOrWhiteSpace(module)) return null;
        var name = module.Trim();
        var slash = name.LastIndexOfAny(['\\', '/']);
        if (slash >= 0) name = name[(slash + 1)..];
        name = name.ToLowerInvariant();
        foreach (var extension in (string[])[".dll", ".exe", ".sys"]) if (name.EndsWith(extension, StringComparison.Ordinal)) { name = name[..^extension.Length]; break; }
        if (name.StartsWith("emberdeck", StringComparison.Ordinal)) return "emberdeck";
        if (name is "coreclr" or "clrjit" or "hostfxr" or "hostpolicy" || name.StartsWith("system.", StringComparison.Ordinal)) return "dotnet";
        if (name is "embeddedbrowserwebview" or "webview2loader" || name.StartsWith("msedge", StringComparison.Ordinal) || name.StartsWith("microsoft.web.webview2", StringComparison.Ordinal)) return "webview2";
        if (name.StartsWith("nvwgf2um", StringComparison.Ordinal) || name.StartsWith("nvd3dum", StringComparison.Ordinal) || name.StartsWith("nvoglv", StringComparison.Ordinal)) return "graphics-nvidia";
        if (name.StartsWith("atiumd", StringComparison.Ordinal) || name.StartsWith("amdxc", StringComparison.Ordinal)) return "graphics-amd";
        if (name.StartsWith("igd", StringComparison.Ordinal)) return "graphics-intel";
        if (name is "audioses" or "audiodg") return "audio";
        if (name is "ntdll" or "kernelbase" or "kernel32" or "ucrtbase" or "user32" or "combase") return "windows";
        return "other";
    }

    /// <summary>An exception code as "0xc0000005"; null for anything that is not 1 to 8 hex digits.</summary>
    internal static string? Code(string? text)
    {
        if (text == null) return null;
        var value = text.Trim();
        if (value.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) value = value[2..];
        if (value.Length is 0 or > 8 || !value.All(char.IsAsciiHexDigit)) return null;
        return "0x" + value.ToLowerInvariant().PadLeft(8, '0');
    }

    /// <summary>The first .NET exception type in a .NET Runtime text (System.…, Microsoft.… or EmberDeck.…Exception).</summary>
    internal static string? ExceptionTypeIn(string text)
    {
        var match = ExceptionPattern().Match(text);
        return match.Success && match.Value.Length <= 120 ? match.Value : null;
    }

    [GeneratedRegex(@"(System|Microsoft|EmberDeck)\.[A-Za-z0-9_.]+Exception", RegexOptions.CultureInvariant)]
    private static partial Regex ExceptionPattern();
}

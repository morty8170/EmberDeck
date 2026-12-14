using Microsoft.Win32;

namespace EmberDeck.Services;

internal static class CpuSensorAccess
{
    private static DateTimeOffset _asked;
    private static readonly object AskGate = new();

    /// <summary>True when the service's publishing should be renewed now (every <see cref="CpuSample.RenewEvery"/>).</summary>
    internal static bool AskDue(DateTimeOffset asked, DateTimeOffset now) => asked == default || now < asked || now - asked >= CpuSample.RenewEvery;

    /// <summary>Hints for a missing temperature that come from the service's state, not from its value. The interface
    /// offers "Dienst starten" for <see cref="ServiceStopped"/> (src/ui/src/sensorServiceHint.tsx compares the text).</summary>
    internal const string ServiceStopped = "Der CPU-Sensordienst ist gestoppt. „Dienst starten“ startet ihn wieder.";
    internal const string ServiceMissing = "Der CPU-Sensordienst ist nicht installiert. Ihn richtet nur das Setup „Für alle Benutzer“ ein.";

    internal static (int? Temperature, string? Issue) Read()
    {
        // The service measures only while the app asks; the first request waits until a value is there.
        lock (AskGate)
            if (AskDue(_asked, DateTimeOffset.UtcNow)) { _asked = DateTimeOffset.UtcNow; FpsServiceClient.AskTemperature(FpsProtocol.PipeName); }
        return WithServiceState(ReadSample(), CpuSensorControl.Query);
    }

    /// <summary>The next <see cref="Read"/> asks the service right away (after "Dienst starten").</summary>
    internal static void AskAgain()
    {
        lock (AskGate) _asked = default;
    }

    private static (int? Temperature, string? Issue) ReadSample()
    {
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(CpuSample.RegistryPath);
            if (key?.GetValue(CpuSample.ValueName) is not long sample)
                return (null, "Der CPU-Sensordienst liefert noch keinen Messwert.");
            return Interpret(sample, DateTimeOffset.UtcNow.ToUnixTimeSeconds(), MissingReason);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException)
        {
            return (null, "Der veröffentlichte Wert des CPU-Sensordienstes ist nicht lesbar.");
        }
    }

    /// <summary>Without a temperature the service's state goes first: a stopped or missing service is the cause, whatever
    /// its last value says. The state is asked only then (<paramref name="state"/>), not every update with a value.</summary>
    internal static (int? Temperature, string? Issue) WithServiceState((int? Temperature, string? Issue) read, Func<CpuSensorState> state)
    {
        if (read.Temperature != null) return read;
        return state() switch
        {
            CpuSensorState.Stopped => (null, ServiceStopped),
            CpuSensorState.Absent => (null, ServiceMissing),
            _ => read,
        };
    }

    /// <summary>Where the setup records that it could not start the service (installer/EmberDeck.iss, RecordStartFailure):
    /// "&lt;Windows error&gt; &lt;yyyy-MM-dd&gt; &lt;HH:mm:ss&gt;" in local time. A successful start removes it.</summary>
    internal const string SetupStatusPath = @"SOFTWARE\EmberDeck.CpuSensorSetup", SetupStartErrorName = "StartError";

    /// <summary>The Windows error of the setup's last failed start of the service, or null.</summary>
    internal static int? SetupStartError()
    {
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(SetupStatusPath);
            return ParseSetupStartError(key?.GetValue(SetupStartErrorName) as string);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException) { return null; }
    }

    /// <summary>The error code of a record in the setup's format; null for anything else.</summary>
    internal static int? ParseSetupStartError(string? text)
    {
        var parts = text?.Split(' ');
        if (parts is not { Length: 3 } || !int.TryParse(parts[0], System.Globalization.NumberStyles.AllowLeadingSign, System.Globalization.CultureInfo.InvariantCulture, out var code)
            || !DateTime.TryParseExact(parts[1] + " " + parts[2], "yyyy-MM-dd HH:mm:ss", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out _))
            return null;
        return code;
    }

    /// <summary>How long a failed read of the service still names its cause. After six misses the service writes only
    /// every minute, on a processor it does not read once an hour (<see cref="CpuSample.RetryDelay"/>).</summary>
    internal static readonly TimeSpan FailureValidFor = TimeSpan.FromHours(2);

    /// <summary>The published value as temperature or hint: cause before age. A failed read (temperature byte 0) gives
    /// <paramref name="missingReason"/> until <see cref="FailureValidFor"/>; "veraltet" only for a valid value older than
    /// 10 s, a failed read older than that limit or a time in the future.</summary>
    internal static (int? Temperature, string? Issue) Interpret(long sample, long now, Func<string> missingReason)
    {
        int? value = CpuSample.Read(sample, now);
        if (value.HasValue) return (value, null);
        long age = now - (sample >> 8);
        bool failed = (sample & 255) == 0;
        if (age is >= 0 and < 10 || (failed && age >= 0 && age < FailureValidFor.TotalSeconds)) return (null, missingReason());
        return (null, "Der letzte Wert des CPU-Sensordienstes ist veraltet.");
    }

    /// <summary>Why the running service has no temperature: a processor it does not read (neither Intel nor AMD
    /// Ryzen), or the PawnIO driver is missing (the EmberDeck setup installs it for all users).</summary>
    private static string MissingReason()
    {
        if (!SupportedCpu()) return "Die CPU-Temperatur misst der EmberDeck-Dienst bei Intel-Prozessoren und AMD Ryzen (ab Zen).";
        if (!PawnIoInstalled()) return "Für die CPU-Temperatur fehlt der Treiber PawnIO. Das EmberDeck-Setup installiert ihn mit: Setup erneut ausführen (Reparieren).";
        if (LastError() != null) return "Der CPU-Sensordienst meldet einen Lesefehler des Treibers (Einzelheiten im Diagnosebericht).";
        return "Der CPU-Sensordienst läuft. Der Treiber liefert noch keine gültige Package-Temperatur.";
    }

    /// <summary>The service's last failure ("kind 0x… time"), or null; for the hint above and the diagnostic report.</summary>
    internal static string? LastError()
    {
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(CpuSample.RegistryPath);
            return CpuSample.ParseError(key?.GetValue(CpuSample.ErrorName) as string) is { } error ? $"{error.What} {error.Code} {DateTimeOffset.FromUnixTimeSeconds(error.At):O}" : null;
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException) { return null; }
    }

    /// <summary>"GenuineIntel", "AuthenticAMD" or null.</summary>
    internal static string? Vendor => Processor().Vendor;

    /// <summary>True on Intel and AMD Ryzen (family 17h and later): the processors the service reads.</summary>
    internal static bool SupportedCpu()
    {
        var (vendor, identifier, readable) = Processor();
        return !readable || CpuSample.Supported(vendor, identifier);
    }

    private static (string? Vendor, string? Identifier, bool Readable) Processor()
    {
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\CentralProcessor\0");
            return (key?.GetValue("VendorIdentifier") as string, key?.GetValue("Identifier") as string, true);
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException) { return (null, null, false); }
    }

    /// <summary>Same check as LibreHardwareMonitor: the PawnIO uninstall entry.</summary>
    internal static bool PawnIoInstalled()
    {
        foreach (var view in new[] { RegistryView.Registry64, RegistryView.Registry32 })
        {
            try
            {
                using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, view);
                using var key = machine.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\PawnIO");
                if (key != null) return true;
            }
            catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException) { return true; }
        }
        return false;
    }
}

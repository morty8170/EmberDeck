using Microsoft.Win32;

namespace EmberDeck.Services;

internal static class CpuSensorAccess
{
    private static DateTimeOffset _asked;
    private static readonly object AskGate = new();

    /// <summary>True when the service's publishing should be renewed now (every <see cref="CpuSample.RenewEvery"/>).</summary>
    internal static bool AskDue(DateTimeOffset asked, DateTimeOffset now) => asked == default || now < asked || now - asked >= CpuSample.RenewEvery;

    internal static (int? Temperature, string? Issue) Read()
    {
        // The service measures only while the app asks; the first request waits until a value is there.
        lock (AskGate)
            if (AskDue(_asked, DateTimeOffset.UtcNow)) { _asked = DateTimeOffset.UtcNow; FpsServiceClient.AskTemperature(FpsProtocol.PipeName); }
        try
        {
            using var machine = RegistryKey.OpenBaseKey(RegistryHive.LocalMachine, RegistryView.Registry64);
            using var key = machine.OpenSubKey(CpuSample.RegistryPath);
            if (key?.GetValue(CpuSample.ValueName) is not long sample)
                return (null, "Der CPU-Sensordienst liefert noch keinen Messwert. Das Windows-Setup richtet ihn automatisch ein.");
            long now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            int? value = CpuSample.Read(sample, now);
            if (value.HasValue) return (value, null);
            return (null, now - (sample >> 8) is >= 0 and < 10 ? MissingReason() : "Der letzte Wert des CPU-Sensordienstes ist veraltet.");
        }
        catch (Exception ex) when (ex is UnauthorizedAccessException or IOException or System.Security.SecurityException)
        {
            return (null, "Der veröffentlichte Wert des CPU-Sensordienstes ist nicht lesbar.");
        }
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

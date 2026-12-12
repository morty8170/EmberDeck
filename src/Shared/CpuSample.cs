namespace EmberDeck.Services;

// One atomic registry value. Zero in the low byte denotes a failed read.
internal static class CpuSample
{
    internal const string RegistryPath = @"SOFTWARE\EmberDeck.CpuSensor";
    internal const string ValueName = "Package";
    internal const string ServiceName = "EmberDeckCpuSensor";
    /// <summary>Second value next to the reading: the last failure of the service ("&lt;what&gt; 0x&lt;HResult&gt; &lt;unix time&gt;").</summary>
    internal const string ErrorName = "LastError";

    /// <summary>What the service writes after a failed read: kind of failure, error code and time, nothing else.</summary>
    internal static string DescribeError(string what, int code, long unixSeconds) => $"{what} 0x{code:X8} {unixSeconds}";
    /// <summary>The parts of <see cref="DescribeError"/>; null for anything else.</summary>
    internal static (string What, string Code, long At)? ParseError(string? text)
    {
        var parts = text?.Split(' ');
        if (parts is not { Length: 3 } || parts[0].Length is 0 or > 60 || !parts[1].StartsWith("0x", System.StringComparison.Ordinal) || parts[1].Length != 10 || !long.TryParse(parts[2], out var at)) return null;
        return (parts[0], parts[1], at);
    }

    /// <summary>SMN address of the Zen temperature control register (THM_TCON_CUR_TMP), as Linux k10temp and
    /// LibreHardwareMonitor read it on AMD family 17h, 19h and 1Ah.</summary>
    internal const uint ZenTemperatureRegister = 0x00059800;

    /// <summary>Pause of the service loop: 2 s while values come, 5 s for the first misses, 60 s after six misses in a row
    /// (driver missing or refusing), an hour on a processor the service does not read.</summary>
    internal static System.TimeSpan RetryDelay(bool supported, int misses) =>
        !supported ? System.TimeSpan.FromHours(1) : misses == 0 ? System.TimeSpan.FromSeconds(2) : misses < 6 ? System.TimeSpan.FromSeconds(5) : System.TimeSpan.FromSeconds(60);

    /// <summary>Intel package temperature from IA32_TEMPERATURE_TARGET (0x1A2) and IA32_PACKAGE_THERM_STATUS (0x1B1).</summary>
    internal static int? Decode(ulong target, ulong thermal)
    {
        int maximum = (int)((target >> 16) & 255);
        if (maximum is < 50 or > 125 || (thermal & (1UL << 31)) == 0) return null;
        int value = maximum - (int)((thermal >> 16) & 127);
        return value is >= -20 and <= 125 ? value : null;
    }

    /// <summary>AMD Zen control temperature (Tctl) in 1/8 °C steps from bit 21 on. Bit 19 (range select) or both
    /// TJ select bits 16-17 mean the value is shifted by 49 °C. A few early desktop models report Tctl above the real
    /// die temperature; <paramref name="model"/> (the processor name) removes that offset, so the result is Tdie.</summary>
    internal static int? DecodeZen(uint register, string? model)
    {
        if (register is 0 or uint.MaxValue) return null;
        double value = (register >> 21) * 0.125;
        if ((register & (1u << 19)) != 0 || (register & (3u << 16)) == (3u << 16)) value -= 49;
        value -= ZenOffset(model);
        int rounded = (int)System.Math.Round(value, System.MidpointRounding.AwayFromZero);
        return rounded is >= -20 and <= 125 ? rounded : null;
    }

    /// <summary>Tctl offsets of the first Ryzen and Threadripper generations (same table as Linux k10temp).</summary>
    internal static int ZenOffset(string? model)
    {
        if (string.IsNullOrEmpty(model)) return 0;
        string name = model!;
        if (name.Contains("Ryzen 5 1600X") || name.Contains("Ryzen 7 1700X") || name.Contains("Ryzen 7 1800X")) return 20;
        if (name.Contains("Ryzen 7 2700X")) return 10;
        if (name.Contains("Threadripper 19") || name.Contains("Threadripper 29")) return 27;
        return 0;
    }

    /// <summary>CPU family from the Windows processor identifier ("AMD64 Family 25 Model 33 Stepping 2").</summary>
    internal static int? Family(string? identifier)
    {
        var match = System.Text.RegularExpressions.Regex.Match(identifier ?? "", @"Family (\d+)");
        return match.Success && int.TryParse(match.Groups[1].Value, out int family) ? family : null;
    }

    /// <summary>True for processors whose package temperature the EmberDeck service reads: Intel, and AMD from Zen
    /// (family 17h, Ryzen) on.</summary>
    internal static bool Supported(string? vendor, string? identifier) =>
        vendor == "GenuineIntel" || (vendor == "AuthenticAMD" && Family(identifier) >= 0x17);

    internal static long Pack(long seconds, int? temperature) =>
        (seconds << 8) | (byte)(temperature.HasValue ? temperature.Value + 21 : 0);

    internal static int? Read(long sample, long now)
    {
        long age = now - (sample >> 8);
        int value = (int)(sample & 255) - 21;
        return age is >= 0 and < 10 && value is >= -20 and <= 125 ? value : null;
    }

    /// <summary>How long one request of the app keeps the service publishing the temperature (FpsProtocol
    /// TemperatureRequest). Without an app nothing is written to the registry.</summary>
    internal static readonly System.TimeSpan PublishFor = System.TimeSpan.FromSeconds(30);
    /// <summary>How often the app renews its request (well inside <see cref="PublishFor"/>).</summary>
    internal static readonly System.TimeSpan RenewEvery = System.TimeSpan.FromSeconds(10);
    internal static bool Publishing(System.DateTime lastRequest, System.DateTime now) =>
        lastRequest != default && now >= lastRequest && now - lastRequest < PublishFor;
}

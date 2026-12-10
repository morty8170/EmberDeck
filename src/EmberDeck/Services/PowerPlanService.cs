using System.ComponentModel;
using System.Runtime.InteropServices;

namespace EmberDeck.Services;

/// <summary>
/// Windows power plans (Energiesparpläne) through the documented power API: list, active plan, switch. Switching needs
/// no administrator rights. Devices that only offer the Windows 11 power mode (Best performance / Balanced / Best power
/// efficiency) on top of one plan keep that mode; EmberDeck changes plans, not the mode.
/// </summary>
public static class PowerPlanService
{
    /// <summary>Plans Windows ships (names come from Windows itself, in its language).</summary>
    internal static readonly Dictionary<Guid, string> BuiltIn = new()
    {
        [new("381b4222-f694-41f0-9685-ff5bb260df2e")] = "balanced",
        [new("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c")] = "performance",
        [new("a1841308-3541-4fab-bc81-f71556f20b4a")] = "saver",
        [new("e9a42b02-d5df-448d-aa00-03f14749eb61")] = "ultimate",
    };

    public static object Read()
    {
        try
        {
            var active = Active();
            var ids = Enumerate().ToArray();
            var names = Distinct(ids.Select(id => Name(id) ?? id.ToString()).ToArray());
            var plans = ids.Select((id, i) => new { id = id.ToString(), name = names[i], builtIn = BuiltIn.ContainsKey(id) }).ToArray();
            return new { active = active?.ToString(), plans, error = (string?)null };
        }
        catch (Exception ex) when (ex is Win32Exception or DllNotFoundException or EntryPointNotFoundException)
        {
            Log.Error("power-plans", ex);
            return new { active = (string?)null, plans = Array.Empty<object>(), error = "Windows liefert keine Energiesparpläne." };
        }
    }

    /// <summary>Plans with the same name (a copied plan keeps its original's name) get " (2)", " (3)" … so they can be told apart.</summary>
    internal static string[] Distinct(string[] names)
    {
        var seen = new Dictionary<string, int>(StringComparer.CurrentCultureIgnoreCase);
        return names.Select(name => (seen[name] = seen.GetValueOrDefault(name) + 1) is var n && n > 1 ? $"{name} ({n})" : name).ToArray();
    }

    public static object Set(string id)
    {
        if (!Guid.TryParse(id, out var guid) || !Enumerate().Contains(guid)) throw new InvalidOperationException("Diesen Energiesparplan gibt es auf diesem PC nicht.");
        var result = PowerSetActiveScheme(IntPtr.Zero, ref guid);
        if (result != 0) throw new InvalidOperationException($"Windows hat den Energiesparplan nicht gewechselt (Fehler {result}).");
        return Read();
    }

    internal static Guid? Active()
    {
        if (PowerGetActiveScheme(IntPtr.Zero, out var pointer) != 0 || pointer == IntPtr.Zero) return null;
        try { return Marshal.PtrToStructure<Guid>(pointer); }
        finally { LocalFree(pointer); }
    }

    internal static List<Guid> Enumerate()
    {
        const uint AccessScheme = 16;
        var list = new List<Guid>();
        var size = (uint)Marshal.SizeOf<Guid>();
        var buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            for (uint index = 0; index < 64; index++)
            {
                var length = size;
                var result = PowerEnumerate(IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, AccessScheme, index, buffer, ref length);
                if (result == 259) break; // ERROR_NO_MORE_ITEMS
                if (result != 0) throw new Win32Exception((int)result);
                list.Add(Marshal.PtrToStructure<Guid>(buffer));
            }
        }
        finally { Marshal.FreeHGlobal(buffer); }
        return list;
    }

    private static string? Name(Guid scheme)
    {
        uint size = 0;
        if (PowerReadFriendlyName(IntPtr.Zero, ref scheme, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, ref size) != 0 || size is 0 or > 4096) return null;
        var buffer = Marshal.AllocHGlobal((int)size);
        try
        {
            if (PowerReadFriendlyName(IntPtr.Zero, ref scheme, IntPtr.Zero, IntPtr.Zero, buffer, ref size) != 0) return null;
            var name = Marshal.PtrToStringUni(buffer)?.Trim();
            return string.IsNullOrEmpty(name) ? null : name.Length > 100 ? name[..100] : name;
        }
        finally { Marshal.FreeHGlobal(buffer); }
    }

    [DllImport("powrprof.dll")] private static extern uint PowerEnumerate(IntPtr rootPowerKey, IntPtr schemeGuid, IntPtr subGroup, uint accessFlags, uint index, IntPtr buffer, ref uint bufferSize);
    [DllImport("powrprof.dll")] private static extern uint PowerReadFriendlyName(IntPtr rootPowerKey, ref Guid schemeGuid, IntPtr subGroup, IntPtr powerSetting, IntPtr buffer, ref uint bufferSize);
    [DllImport("powrprof.dll")] private static extern uint PowerGetActiveScheme(IntPtr userRootPowerKey, out IntPtr activePolicyGuid);
    [DllImport("powrprof.dll")] private static extern uint PowerSetActiveScheme(IntPtr userRootPowerKey, ref Guid schemeGuid);
    [DllImport("kernel32.dll")] private static extern IntPtr LocalFree(IntPtr memory);
}

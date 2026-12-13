using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Xunit.Sdk;

namespace EmberDeck.Tests;

/// <summary>
/// A test of PowerShell's execution policy at process scope (PSExecutionPolicyPreference). Group Policy outranks the
/// process scope, so where it sets the policy the test's premise is missing: it is skipped there with the reason. On
/// every PC without such a policy (the normal case, and GitHub's runners) it runs unchanged.
/// </summary>
public sealed class ProcessPolicyFactAttribute : FactAttribute
{
    public ProcessPolicyFactAttribute()
    {
        if (GroupPolicy() is { } policy)
            Skip = $"Group Policy sets PowerShell's execution policy here ({policy}); the process scope this test sets has no effect.";
    }

    /// <summary>The execution policy set by Group Policy ("Turn on Script Execution"), or null when none is set.</summary>
    internal static string? GroupPolicy()
    {
        foreach (var (hive, name) in new[] { (Registry.LocalMachine, "computer"), (Registry.CurrentUser, "user") })
        {
            using var key = hive.OpenSubKey(@"SOFTWARE\Policies\Microsoft\Windows\PowerShell");
            if (key?.GetValue("EnableScripts") is not int enabled) continue;
            return $"{name}: " + (enabled == 0 ? "Restricted" : key.GetValue("ExecutionPolicy") as string ?? "enabled");
        }
        return null;
    }
}

/// <summary>
/// A panel size for a full-screen placement test. Windows never makes a window larger than its largest track size (the
/// whole desktop plus the borders, SM_CXMAXTRACK × SM_CYMAXTRACK). Where this session's desktop is smaller than the
/// panel, as on the GitHub runner (1024 × 768, largest window 1044 × 788), the case cannot be tested and is skipped with
/// the reason; on a desktop that can hold the panel it runs and must pass. Measured system DPI aware, the way the test's
/// window sees the screen (WPF makes the test process system DPI aware when it creates its first window).
/// </summary>
[AttributeUsage(AttributeTargets.Method, AllowMultiple = true)]
public sealed class PanelSizeAttribute(int width, int height) : DataAttribute
{
    public override IEnumerable<object[]> GetData(MethodInfo testMethod) => [[width, height]];

    public override string? Skip
    {
        get
        {
            var (maxWidth, maxHeight) = LargestWindow();
            return width <= maxWidth && height <= maxHeight ? null
                : $"This desktop cannot hold a {width} × {height} window: Windows limits windows to {maxWidth} × {maxHeight} here.";
        }
        set { }
    }

    internal static (int Width, int Height) LargestWindow()
    {
        var previous = SetThreadDpiAwarenessContext(new IntPtr(-2)); // DPI_AWARENESS_CONTEXT_SYSTEM_AWARE
        try { return (GetSystemMetrics(59), GetSystemMetrics(60)); } // SM_CXMAXTRACK, SM_CYMAXTRACK
        finally { if (previous != IntPtr.Zero) SetThreadDpiAwarenessContext(previous); }
    }

    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] private static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
}

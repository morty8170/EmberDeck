using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>Smart App Control (SAC, "Intelligente App-Steuerung"). Off: Windows does not check apps this way.
/// Evaluation: Windows is still deciding whether to turn it on and does not block yet. On: apps that are neither
/// signed with a trusted certificate nor known to Microsoft's cloud are blocked. Unavailable: this Windows has no SAC
/// (Windows 10, Windows 11 before 22H2). Unknown: the state could not be read; never reported as a problem.</summary>
internal enum SmartAppControlState { Unknown, Unavailable, Off, Evaluation, On }

/// <summary>A read SAC state and where it came from: "defender" (Microsoft Defender status, MSFT_MpComputerStatus,
/// the same source as Get-MpComputerStatus), "policy" (the CI policy value Microsoft documents for organisations),
/// "build" (Windows too old for SAC) or "none".</summary>
internal sealed class SmartAppControlStatus
{
    public SmartAppControlStatus(SmartAppControlState state, string source) { State = state; Source = source; }
    public SmartAppControlState State { get; }
    public string Source { get; }
}

/// <summary>Authenticode state of a file. Trusted: valid signature that chains to a root Windows trusts.</summary>
internal enum SignatureState { Unknown, NotSigned, Trusted, Untrusted }

internal sealed class SignatureInfo
{
    public SignatureInfo(SignatureState state, string? publisher) { State = state; Publisher = publisher; }
    public SignatureState State { get; }
    /// <summary>Common name of the signer (no e-mail or address), null when unsigned.</summary>
    public string? Publisher { get; }
}

/// <summary>Whether Windows would start an executable: tested by creating the process suspended and ending it at once,
/// before any of its code runs.</summary>
internal enum StartProbe { Allowed, Blocked, Missing, Failed }

/// <summary>
/// Read-only checks of the Windows protection that can stop EmberDeck: Smart App Control state, whether Windows lets a
/// given EmberDeck file start, and the code signature. Nothing here changes a Windows setting, adds an exception or
/// works around a protection; opening the Windows Security page is the only action, and only on the user's tap.
/// Shared by the app (.NET 10) and the setup front end (.NET Framework 4.8).
/// </summary>
internal static class WindowsProtection
{
    /// <summary>Smart App Control exists from Windows 11 22H2 (build 22621) on.</summary>
    public const int SmartAppControlBuild = 22621;
    /// <summary>ERROR_SYSTEM_INTEGRITY_POLICY_VIOLATION: Smart App Control or App Control for Business.</summary>
    public const int PolicyViolation = 4551;
    /// <summary>ERROR_ACCESS_DISABLED_BY_POLICY: AppLocker or a software restriction policy.</summary>
    public const int DisabledByPolicy = 1260;

    /* ---------------- Windows version ---------------- */

    /// <summary>Build, update revision (UBR) and display version ("24H2") from the registry; Environment.OSVersion
    /// reports an old version to .NET Framework programs without a manifest entry.</summary>
    public static (int Build, int Revision, string Display) WindowsVersion()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion");
            var build = int.TryParse(key?.GetValue("CurrentBuildNumber") as string, out var b) ? b : Environment.OSVersion.Version.Build;
            var revision = key?.GetValue("UBR") is int ubr ? ubr : 0;
            var display = key?.GetValue("DisplayVersion") as string ?? key?.GetValue("ReleaseId") as string ?? "";
            return (build, revision, display);
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return (Environment.OSVersion.Version.Build, 0, ""); }
    }

    /* ---------------- Smart App Control ---------------- */

    public static SmartAppControlStatus ReadSmartAppControl()
    {
        var build = WindowsVersion().Build;
        if (build < SmartAppControlBuild) return Combine(build, null, null);
        return Combine(build, ReadDefenderState(), ReadPolicyState());
    }

    /// <summary>Defender's view first (the effective state); the policy value only when Defender cannot answer (for
    /// example another antivirus is active). Neither: Unknown, so no warning is built on a guess.</summary>
    internal static SmartAppControlStatus Combine(int build, string? defender, object? policy)
    {
        if (build > 0 && build < SmartAppControlBuild) return new SmartAppControlStatus(SmartAppControlState.Unavailable, "build");
        var fromDefender = FromDefender(defender);
        if (fromDefender != SmartAppControlState.Unknown) return new SmartAppControlStatus(fromDefender, "defender");
        var fromPolicy = FromPolicy(policy);
        if (fromPolicy != SmartAppControlState.Unknown) return new SmartAppControlStatus(fromPolicy, "policy");
        return new SmartAppControlStatus(SmartAppControlState.Unknown, "none");
    }

    /// <summary>MSFT_MpComputerStatus.SmartAppControlState: "On", "Off", "Eval" (Get-MpComputerStatus shows the same).</summary>
    internal static SmartAppControlState FromDefender(string? value) => value?.Trim().ToLowerInvariant() switch
    {
        "on" or "enforce" or "enforced" => SmartAppControlState.On,
        "off" => SmartAppControlState.Off,
        "eval" or "evaluation" => SmartAppControlState.Evaluation,
        _ => SmartAppControlState.Unknown,
    };

    /// <summary>HKLM\SYSTEM\CurrentControlSet\Control\CI\Policy\VerifiedAndReputablePolicyState: 0 off, 1 on, 2 evaluation.</summary>
    internal static SmartAppControlState FromPolicy(object? value) => value is int number ? number switch
    {
        0 => SmartAppControlState.Off,
        1 => SmartAppControlState.On,
        2 => SmartAppControlState.Evaluation,
        _ => SmartAppControlState.Unknown,
    } : SmartAppControlState.Unknown;

    private static string? ReadDefenderState()
    {
        try
        {
            using var searcher = new System.Management.ManagementObjectSearcher(@"root\Microsoft\Windows\Defender", "SELECT SmartAppControlState FROM MSFT_MpComputerStatus");
            searcher.Options.Timeout = TimeSpan.FromSeconds(5);
            using var results = searcher.Get();
            foreach (var item in results)
                using (item) return item["SmartAppControlState"] as string;
        }
        catch (Exception ex) when (ex is System.Management.ManagementException or COMException or UnauthorizedAccessException or InvalidOperationException)
        {
            // Defender missing or passive (another antivirus), an older Defender without the property, or no access:
            // the state is unknown (null) and the registry value decides.
        }
        return null;
    }

    private static object? ReadPolicyState()
    {
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\CI\Policy");
            return key?.GetValue("VerifiedAndReputablePolicyState");
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>How Smart App Control can be turned on again after it was switched off. "direct": in Windows Security
    /// (Windows 11 24H2 from build 26100.8116, 25H2 from 26200.8116, 26H1 from 28000.1896, April 2026 update);
    /// "reset": only by resetting or reinstalling Windows (older builds); "check": newer or preview builds, where
    /// Windows Security shows whether the switch is offered.</summary>
    internal static string ReenableWay(int build, int revision)
    {
        if (build < SmartAppControlBuild) return "reset";
        if (build == 26100 || build == 26200) return revision >= 8116 ? "direct" : "reset";
        if (build == 28000) return revision >= 1896 ? "direct" : "reset";
        if (build < 26100) return "reset";
        return build > 28000 ? "direct" : "check";
    }

    /* ---------------- Windows Security ---------------- */

    /// <summary>Pages to try, most specific first, then App &amp; browser control, Windows Security itself and its page in
    /// Settings. The Smart App Control page only while it is on or evaluating: when it is off (or not offered, as on
    /// some editions) Windows Security has no such page and the link lands on its start page, while App &amp; browser
    /// control always exists (checked on Windows 11 26300). windowsdefender: only when Windows Security is registered, so
    /// Windows never offers to look for an app in the Store instead.</summary>
    internal static string[] SettingsUris(int build, bool windowsSecurityRegistered, SmartAppControlState state)
    {
        if (!windowsSecurityRegistered) return new[] { "ms-settings:windowsdefender" };
        return build >= SmartAppControlBuild && state is SmartAppControlState.On or SmartAppControlState.Evaluation
            ? new[] { "windowsdefender://smartapp/", "windowsdefender://appbrowser/", "windowsdefender:", "ms-settings:windowsdefender" }
            : new[] { "windowsdefender://appbrowser/", "windowsdefender:", "ms-settings:windowsdefender" };
    }

    /// <summary>Opens the most specific Windows Security page that works for the current state; returns it, or null when
    /// none could be opened (the caller then shows the way by hand).</summary>
    public static string? OpenSmartAppControlSettings(SmartAppControlState? state = null)
    {
        bool registered;
        try { using var key = Registry.ClassesRoot.OpenSubKey("windowsdefender"); registered = key != null; }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { registered = false; }
        foreach (var uri in SettingsUris(WindowsVersion().Build, registered, state ?? ReadSmartAppControl().State))
        {
            try { using (Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true })) return uri; }
            catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException) { /* this page is not offered: try the next one */ }
        }
        return null;
    }

    /* ---------------- start probe ---------------- */

    /// <summary>Asks Windows to create the process suspended and ends it immediately: no code of the file runs. The
    /// same check Windows applies to a real start (Smart App Control, App Control, AppLocker), without a window.</summary>
    public static StartProbe ProbeStart(string path, out int error)
    {
        error = 0;
        if (string.IsNullOrEmpty(path) || !System.IO.File.Exists(path)) return StartProbe.Missing;
        var startup = new StartupInfo { Size = Marshal.SizeOf(typeof(StartupInfo)) };
        const uint Suspended = 0x4, NoWindow = 0x08000000;
        if (!CreateProcessW(path, new System.Text.StringBuilder("\"" + path + "\""), IntPtr.Zero, IntPtr.Zero, false, Suspended | NoWindow, IntPtr.Zero, null, ref startup, out var info))
        {
            error = Marshal.GetLastWin32Error();
            return error is PolicyViolation or DisabledByPolicy ? StartProbe.Blocked : StartProbe.Failed;
        }
        TerminateProcess(info.Process, 1);
        CloseHandle(info.Thread); CloseHandle(info.Process);
        return StartProbe.Allowed;
    }

    /* ---------------- code signature ---------------- */

    /// <summary>Authenticode check of an embedded signature. Revocation is read from the local cache only, so the check
    /// never waits for the network; a revoked certificate the cache knows still fails.</summary>
    public static SignatureInfo ReadSignature(string path)
    {
        if (string.IsNullOrEmpty(path) || !System.IO.File.Exists(path)) return new SignatureInfo(SignatureState.Unknown, null);
        var file = new WinTrustFileInfo { StructSize = (uint)Marshal.SizeOf(typeof(WinTrustFileInfo)), FilePath = path };
        var filePointer = Marshal.AllocHGlobal(Marshal.SizeOf(typeof(WinTrustFileInfo)));
        int result;
        try
        {
            Marshal.StructureToPtr(file, filePointer, false);
            // UiChoice 2 = none; RevocationChecks 0 = none (cache-only retrieval below); UnionChoice 1 = file;
            // ProvFlags 0x1000 = WTD_CACHE_ONLY_URL_RETRIEVAL.
            var data = new WinTrustData { StructSize = (uint)Marshal.SizeOf(typeof(WinTrustData)), UiChoice = 2, RevocationChecks = 0, UnionChoice = 1, FileInfo = filePointer, StateAction = 0, ProvFlags = 0x1000 };
            var action = new Guid("00AAC56B-CD44-11d0-8CC2-00C04FC295EE"); // WINTRUST_ACTION_GENERIC_VERIFY_V2
            result = WinVerifyTrust(IntPtr.Zero, ref action, ref data);
        }
        finally { Marshal.FreeHGlobal(filePointer); }
        const int NoSignature = unchecked((int)0x800B0100), SubjectNotTrusted = unchecked((int)0x800B0004), ProviderUnknown = unchecked((int)0x800B0001);
        if (result == NoSignature || result == ProviderUnknown) return new SignatureInfo(SignatureState.NotSigned, null);
        var publisher = Publisher(path);
        if (result == 0) return new SignatureInfo(SignatureState.Trusted, publisher);
        return new SignatureInfo(result == SubjectNotTrusted || publisher != null ? SignatureState.Untrusted : SignatureState.NotSigned, publisher);
    }

    /// <summary>The CN of the signer certificate only (no organisation address or e-mail).</summary>
    internal static string? Publisher(string path)
    {
        try
        {
#pragma warning disable SYSLIB0057 // CreateFromSignedFile is the only API that reads the Authenticode signer on .NET Framework too.
            var subject = System.Security.Cryptography.X509Certificates.X509Certificate.CreateFromSignedFile(path).Subject;
#pragma warning restore SYSLIB0057
            return CommonName(subject);
        }
        catch (System.Security.Cryptography.CryptographicException) { return null; }
    }

    internal static string? CommonName(string? subject)
    {
        if (string.IsNullOrEmpty(subject)) return null;
        foreach (var part in subject!.Split(','))
        {
            var p = part.Trim();
            if (p.StartsWith("CN=", StringComparison.OrdinalIgnoreCase)) return p.Substring(3).Trim('"');
        }
        return null;
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct StartupInfo
    {
        public int Size; public string? Reserved, Desktop, Title;
        public int X, Y, XSize, YSize, XCountChars, YCountChars, FillAttribute, Flags;
        public short ShowWindow, Reserved2; public IntPtr Reserved3, StdInput, StdOutput, StdError;
    }
    [StructLayout(LayoutKind.Sequential)] private struct ProcessInformation { public IntPtr Process, Thread; public int ProcessId, ThreadId; }
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool CreateProcessW(string application, System.Text.StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes, bool inheritHandles, uint flags, IntPtr environment, string? directory, ref StartupInfo startup, out ProcessInformation info);
    [DllImport("kernel32.dll")] private static extern bool TerminateProcess(IntPtr process, uint exitCode);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] private struct WinTrustFileInfo { public uint StructSize; [MarshalAs(UnmanagedType.LPWStr)] public string FilePath; public IntPtr File; public IntPtr KnownSubject; }
    [StructLayout(LayoutKind.Sequential)] private struct WinTrustData { public uint StructSize; public IntPtr PolicyCallbackData, SipClientData; public uint UiChoice, RevocationChecks, UnionChoice; public IntPtr FileInfo; public uint StateAction; public IntPtr StateData; public IntPtr UrlReference; public uint ProvFlags, UiContext; public IntPtr SignatureSettings; }
    [DllImport("wintrust.dll", CharSet = CharSet.Unicode)] private static extern int WinVerifyTrust(IntPtr window, ref Guid action, ref WinTrustData data);
}

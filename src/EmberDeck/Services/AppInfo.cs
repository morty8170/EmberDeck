using System.Reflection;
using System.Runtime.InteropServices;
using EmberDeck.Services.Remote;
using Microsoft.Win32;

namespace EmberDeck.Services;

/// <summary>Facts about this copy of EmberDeck for the UI (setup, help, diagnostics). One version source: the project file.</summary>
public static class AppInfo
{
    public static string Version { get; } = (typeof(AppInfo).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "0.0.0").Split('+')[0];

    /// <summary>
    /// EmberDeck's GitHub repository ("owner/name"). One source: RepositoryUrl in src/EmberDeck/EmberDeck.csproj, which
    /// the SDK writes into this assembly (scripts/Build.ps1 reads the same property). The updater takes releases only
    /// from it; help links and the interface (init, app.repository) use it too. Empty if the build carried no valid
    /// GitHub address: the update check then says it cannot check instead of finding nothing.
    /// </summary>
    public static string Repository { get; } = RepositoryFrom(typeof(AppInfo).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == "RepositoryUrl")?.Value);

    /// <summary>"owner/name" of an address https://github.com/owner/name, else empty.</summary>
    internal static string RepositoryFrom(string? url) =>
        url != null && System.Text.RegularExpressions.Regex.Match(url, "^https://github\\.com/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38})/[A-Za-z0-9._-]{1,100})$") is { Success: true } match
            && !match.Groups[1].Value.EndsWith(".git", StringComparison.Ordinal) ? match.Groups[1].Value : "";

    /// <summary>Inno Setup's uninstall entry of EmberDeck (installer/EmberDeck.iss, AppId; the test variant is portable).</summary>
    internal const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\{80E97ACB-8BB5-4A3C-A064-AB146BDCC141}_is1";
    private static readonly Lazy<bool> PerUserInstall = new(() => InstallScope(AppContext.BaseDirectory, UninstallPath(RegistryHive.LocalMachine), UninstallPath(RegistryHive.CurrentUser),
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)));

    /// <summary>Installed for the current user only (no admin rights, no CPU sensor service). Read from where Setup
    /// registered this installation, so "Nur für mich" in a folder of one's own is recognised too (the updater then
    /// keeps that scope instead of asking for admin rights).</summary>
    public static bool PerUser => PerUserInstall.Value;

    /// <summary>
    /// The scope of the copy in <paramref name="baseDirectory"/>: the uninstall entry whose folder is this one decides
    /// (all users = HKLM, current user = HKCU); an entry in only one place decides when neither folder matches; without
    /// any entry the folder decides (below %LOCALAPPDATA% = current user), as before.
    /// </summary>
    internal static bool InstallScope(string baseDirectory, string? machineFolder, string? userFolder, string localAppData)
    {
        static string Normal(string path) => path.Trim().Trim('"').TrimEnd('\\', '/');
        var here = Normal(baseDirectory);
        bool Same(string? folder) => !string.IsNullOrWhiteSpace(folder) && string.Equals(Normal(folder), here, StringComparison.OrdinalIgnoreCase);
        if (Same(userFolder)) return true;
        if (Same(machineFolder)) return false;
        if (userFolder != null && machineFolder == null) return true;
        if (machineFolder != null && userFolder == null) return false;
        return baseDirectory.StartsWith(localAppData, StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>"Inno Setup: App Path" of the uninstall entry in that hive (null when there is none).</summary>
    private static string? UninstallPath(RegistryHive hive)
    {
        try
        {
            using var root = RegistryKey.OpenBaseKey(hive, RegistryView.Registry64);
            using var entry = root.OpenSubKey(UninstallKey);
            if (entry == null) return null;
            return entry.GetValue("Inno Setup: App Path") as string ?? entry.GetValue("InstallLocation") as string ?? "";
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { return null; }
    }

    public static bool CpuSensorService
    {
        get { try { using var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\EmberDeckCpuSensor"); return key != null; } catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException) { return false; } }
    }

    /// <summary>Windows reports a ready touch digitizer (integrated or external).</summary>
    public static bool Touch
    {
        get { var value = GetSystemMetrics(94); return (value & 0x80) != 0 && (value & 0x03) != 0; }
    }

    /// <param name="redactPaths">For reports that leave the PC: the user folder is replaced, so no Windows user name is included.</param>
    /// <param name="language">First-run language for the setup: chosen in the installer or the Windows display language.</param>
    /// <param name="updates">Update mode chosen in the installer (TakeInstallerUpdateMode), applied once by the interface.</param>
    /// <param name="installerUsage">Usage chosen in the installer ("panel", "devices", "both"; TakeInstallerUsage): the
    /// setup's preselection, handed over once.</param>
    /// <param name="installerCommunity">"Zum Discord-Server" was opened in the installer (TakeInstallerCommunity): the
    /// community invitation counts as answered.</param>
    public static object Describe(bool firstRun, bool redactPaths = false, string? language = null, string? updates = null, string? installerUsage = null, bool installerCommunity = false) => new
    {
        version = Version, firstRun, portable = AppPaths.Portable, isolated = AppPaths.Isolated,
        dataDir = redactPaths ? AppPaths.Root.Replace(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "%USERPROFILE%") : AppPaths.Root,
        perUser = PerUser, cpuSensorService = CpuSensorService, touch = Touch, language, updates, installerUsage, installerCommunity, repository = Repository,
        // "EmberDeck vollständig entfernen" only for copies installed by Setup (SelfRemoval).
        canUninstall = SelfRemoval.Available,
    };

    /// <summary>Where Setup leaves the choices of a new installation for the signed-in user (HKCU): the update mode and
    /// how EmberDeck is used (panel, phones and tablets, both).</summary>
    public const string SettingsKey = @"Software\EmberDeck", UpdateModeValue = "UpdateMode", UsageValue = "Usage";
    private static int _updateModeTaken, _usageTaken;
    /// <summary>
    /// The update mode chosen in the installer ("auto" or "manual"), handed over once: read and removed on the first
    /// call, so a later change in the settings is never overwritten. Copies with their own data folder leave it alone.
    /// </summary>
    public static string? TakeInstallerUpdateMode()
    {
        if (AppPaths.Isolated || Interlocked.Exchange(ref _updateModeTaken, 1) == 1) return null;
        var mode = TakeValue(Registry.CurrentUser, SettingsKey, UpdateModeValue);
        return mode is "auto" or "manual" ? mode : null;
    }

    /// <summary>
    /// How EmberDeck is used, as chosen in the installer ("panel", "devices" or "both"), handed over once like the update
    /// mode: read and removed on the first call. Copies with their own data folder leave it alone (it belongs to the
    /// installed copy).
    /// </summary>
    public static RemoteUsage? TakeInstallerUsage() => TakeInstallerUsage(AppPaths.Isolated, Registry.CurrentUser, SettingsKey, ref _usageTaken);

    internal static RemoteUsage? TakeInstallerUsage(bool isolated, RegistryKey root, string keyPath, ref int taken)
    {
        if (isolated || Interlocked.Exchange(ref taken, 1) == 1) return null;
        return RemoteConfig.ParseUsage(TakeValue(root, keyPath, UsageValue));
    }

    /// <summary>"Zum Discord-Server" on the setup's thank-you page (after agreeing to the anonymous usage numbers): the value
    /// "joined" under HKCU\Software\EmberDeck, so the app does not invite to the community server again.</summary>
    public const string CommunityValue = "Community";
    private static int _communityTaken;

    /// <summary>
    /// Whether the person opened the community invite in the installer, handed over once like the usage: read and removed
    /// on the first call; true only for the value "joined". Copies with their own data folder leave it alone.
    /// </summary>
    public static bool TakeInstallerCommunity() => TakeInstallerCommunity(AppPaths.Isolated, Registry.CurrentUser, SettingsKey, ref _communityTaken);

    internal static bool TakeInstallerCommunity(bool isolated, RegistryKey root, string keyPath, ref int taken)
    {
        if (isolated || Interlocked.Exchange(ref taken, 1) == 1) return false;
        return TakeValue(root, keyPath, CommunityValue) == "joined";
    }

    /// <summary>The installer's answer to "Was darf ein Handy oder Tablet?": a token list of the setup (RemoteDefaults.SetupTokens).</summary>
    public const string DeviceRightsValue = "DeviceRights";
    private static int _rightsTaken;

    /// <summary>
    /// What phones and tablets may do, as chosen in the installer (HKCU\Software\EmberDeck "DeviceRights"), taken over once into
    /// remote.json ("deviceDefaults") and removed from the registry. Runs before the remote controller loads remote.json
    /// (MainWindow.Remote.cs InitRemote), so a fresh installation also carries the grants marker and the one-time raise of
    /// existing devices (F2) finds nothing to do. A new install over a kept data folder (paired devices, or a remote.json
    /// that already has "grantsVersion") takes it as the rights of NEW devices, like the usage choice of the same run
    /// (ruling R28, revised): devices already paired keep their rights and the raise logic is unchanged. Setup writes the
    /// value only on a new install, so it is always a current answer. Copies with their own data folder leave the value
    /// alone. Returns whether a choice was written.
    /// </summary>
    public static bool TakeInstallerDeviceRights() =>
        TakeInstallerDeviceRights(AppPaths.Isolated, Registry.CurrentUser, SettingsKey, RemoteConfig.DefaultPath, Path.Combine(AppPaths.Root, RemoteDeviceStore.FileName), ref _rightsTaken);

    internal static bool TakeInstallerDeviceRights(bool isolated, RegistryKey root, string keyPath, string configPath, string devicesPath, ref int taken)
    {
        if (isolated || Interlocked.Exchange(ref taken, 1) == 1) return false;
        // A list nobody can read is removed like any other value and changes nothing: the defaults stay as they are.
        var text = TakeValue(root, keyPath, DeviceRightsValue);
        if (RemoteDefaults.FromSetupTokens(text) is not { } defaults) return false;
        try
        {
            // A reinstall over a kept data folder: one of this version (remote.json already has its rights state, the
            // uninstall kept it) or with paired devices. The choice becomes the defaults for new devices; paired devices keep
            // their rights. A raise still due lifts them once on this start and keeps this choice ("defaultsChosen",
            // RemoteController.Defaults.cs); a raise done already stays done.
            if (File.Exists(devicesPath) || (AtomicFile.TryReadJson(configPath, "remote-config") is { } existing && existing.ContainsKey("grantsVersion")))
            {
                RemoteController.TakeInstallerDefaults(defaults, configPath);
                Log.Info("remote", "installer rights taken as defaults for new devices (kept data folder)");
                return true;
            }
            // A fresh installation has no devices to raise: the choice and the grants marker in one write.
            var config = RemoteConfig.Load(configPath);
            (config with { DeviceDefaults = defaults.Normalized(), GrantsVersion = Math.Max(config.GrantsVersion, RemoteConfig.CurrentGrantsVersion) }).Save(configPath);
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            Log.Warn("remote", ex, "installer rights not saved");
            return false;
        }
    }

    /// <summary>
    /// Reads a text value of the installer's key and removes it; a value of another type is removed too and gives null
    /// (it is no choice, and must not stay behind and keep the key). The key itself goes only with its last value, so
    /// the update mode and the usage can be taken in any order without losing the other one.
    /// </summary>
    internal static string? TakeValue(RegistryKey root, string keyPath, string name)
    {
        try
        {
            string? value;
            using (var key = root.OpenSubKey(keyPath, writable: true))
            {
                if (key?.GetValue(name) is not { } raw) return null;
                value = raw as string;
                key.DeleteValue(name, throwOnMissingValue: false);
                if (key.ValueCount > 0 || key.SubKeyCount > 0) return value;
            }
            root.DeleteSubKey(keyPath, throwOnMissingSubKey: false);
            return value;
        }
        catch (Exception ex) when (ex is System.Security.SecurityException or UnauthorizedAccessException or IOException) { return null; }
    }

    [DllImport("user32.dll")] private static extern int GetSystemMetrics(int index);
}

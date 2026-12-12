using System.Runtime.InteropServices;
using System.Text;

namespace EmberDeck.Services;

// Generic Windows credentials of the current user. EmberDeck's own entries ("EmberDeck/<name>")
// take precedence; existing Console entries are only read as an optional fallback.
public static class CredentialStore
{
    private const string Prefix = "EmberDeck/";
    private const string ConsolePrefix = "io.local.consolelauncher/";

    /// <summary>Tests only: an in-memory store for the same async flow, so service tests never read or write the real
    /// Windows credentials. Never set by the app itself.</summary>
    internal static readonly AsyncLocal<System.Collections.Concurrent.ConcurrentDictionary<string, string>?> TestStore = new();

    public static string? Read(string name, bool consoleFallback = false) =>
        TestStore.Value is { } test ? test.GetValueOrDefault(name)
        : ReadTarget(Prefix + name) ?? (consoleFallback ? ReadTarget(ConsolePrefix + name) : null);

    public static bool HasOwn(string name) => TestStore.Value is { } test ? test.ContainsKey(name) : ReadTarget(Prefix + name) != null;

    public static void Write(string name, string value)
    {
        // Only the names in Own: the uninstaller and "remove EmberDeck completely" delete exactly that list.
        if (!Own.Contains(name, StringComparer.Ordinal)) throw new ArgumentException("Unbekannter Name für Zugangsdaten.", nameof(name));

        byte[] data = Encoding.UTF8.GetBytes(value);
        if (data.Length is < 1 or > 2560) throw new InvalidDataException("Zugangsdaten sind leer oder zu lang.");
        if (TestStore.Value is { } test) { test[name] = value; return; }
        var pointer = Marshal.AllocHGlobal(data.Length);
        try
        {
            Marshal.Copy(data, 0, pointer, data.Length);
            var credential = new WindowsCredential
            {
                Type = 1, Target = Marshal.StringToHGlobalUni(Prefix + name), UserName = Marshal.StringToHGlobalUni(Environment.UserName),
                Size = (uint)data.Length, Data = pointer, Persist = 2,
            };
            try { if (!CredWrite(ref credential, 0)) throw new IOException("Windows-Anmeldeinformationen konnten nicht gespeichert werden."); }
            finally { Marshal.FreeHGlobal(credential.Target); Marshal.FreeHGlobal(credential.UserName); }
        }
        finally { Marshal.FreeHGlobal(pointer); }
    }

    public static void Delete(string name) { if (TestStore.Value is { } test) test.TryRemove(name, out _); else CredDelete(Prefix + name, 1, 0); }

    /// <summary>Every "EmberDeck/&lt;name&gt;" entry the app writes (removed with the data; the uninstaller lists the same).</summary>
    public static readonly string[] Own = ["discord-id", "discord-secret", "discord-rpc-token", "steamgriddb-key", "github-token", "coingecko-key", "twelvedata-key", "steam-key", "spotify-refresh"];
    /// <summary>The Windows credential names of <see cref="Own"/> ("EmberDeck/&lt;name&gt;"), for cmdkey in the clean-up after an uninstall.</summary>
    internal static string[] OwnTargets => [.. Own.Select(name => Prefix + name)];

    private static string? ReadTarget(string target)
    {
        if (!CredRead(target, 1, 0, out var pointer)) return null;
        try
        {
            var credential = Marshal.PtrToStructure<WindowsCredential>(pointer);
            if (credential.Size is < 1 or > 100_000) return null;
            byte[] data = new byte[credential.Size];
            Marshal.Copy(credential.Data, data, 0, data.Length);
            return Encoding.UTF8.GetString(data);
        }
        finally { CredFree(pointer); }
    }

    [StructLayout(LayoutKind.Sequential)] private struct WindowsCredential
    {
        public uint Flags, Type;
        public IntPtr Target, Comment;
        public long LastWritten;
        public uint Size;
        public IntPtr Data;
        public uint Persist, Count;
        public IntPtr Attributes, Alias, UserName;
    }
    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);
    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool CredWrite(ref WindowsCredential credential, uint flags);
    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)] private static extern bool CredDelete(string target, uint type, uint flags);
    [DllImport("advapi32.dll")] private static extern void CredFree(IntPtr pointer);
}

using System.ComponentModel;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>winuser.h and winbase.h: putting something into the clipboard in one go. What is there is never read.</summary>
internal static unsafe class ClipboardApi
{
    /// <summary>CF_DIB, CF_HDROP: formats with a number instead of a name.</summary>
    public const int Dib = 8, Files = 15;

    /// <summary>One try: opens the clipboard, empties it and puts everything in. False when another program holds it right now;
    /// then nothing has changed.</summary>
    /// <param name="contents">A registered name, or one of the numbers above as text.</param>
    public static bool TrySet(IReadOnlyList<(string Format, byte[] Bytes)> contents)
    {
        // Everything that can fail comes first: an emptied clipboard with nothing in it would be the worst result.
        var blocks = new List<(uint Format, nint Memory)>();
        nint window = 0;
        try
        {
            foreach (var (format, bytes) in contents) blocks.Add((Number(format), Block(bytes)));
            // Without a window of its own Windows takes nothing: a message-only one (HWND_MESSAGE), gone again at once.
            window = CreateWindowExW(0, "Static", null, 0, 0, 0, 0, 0, -3, 0, 0, 0);
            if (window == 0) throw new Win32Exception();
            if (OpenClipboard(window) == 0) return false;
            try
            {
                if (EmptyClipboard() == 0) throw new Win32Exception();
                for (var i = 0; i < blocks.Count; i++)
                {
                    if (SetClipboardData(blocks[i].Format, blocks[i].Memory) == 0) throw new Win32Exception();
                    blocks[i] = (blocks[i].Format, 0); // belongs to Windows now
                }
            }
            finally { _ = CloseClipboard(); }
            return true;
        }
        finally
        {
            if (window != 0) _ = DestroyWindow(window);
            foreach (var (_, memory) in blocks) if (memory != 0) _ = GlobalFree(memory);
        }
    }

    private static uint Number(string format)
    {
        if (uint.TryParse(format, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var number)) return number;
        number = RegisterClipboardFormatW(format);
        return number != 0 ? number : throw new Win32Exception();
    }
    private static nint Block(byte[] bytes)
    {
        var memory = GlobalAlloc(2 /* GMEM_MOVEABLE */, (nuint)bytes.Length);
        if (memory == 0) throw new Win32Exception();
        var at = GlobalLock(memory);
        if (at == null) { _ = GlobalFree(memory); throw new Win32Exception(); }
        bytes.CopyTo(new Span<byte>(at, bytes.Length));
        _ = GlobalUnlock(memory);
        return memory;
    }

    [DllImport("user32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int OpenClipboard(nint window);
    [DllImport("user32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int EmptyClipboard();
    [DllImport("user32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint SetClipboardData(uint format, nint memory);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int CloseClipboard();
    [DllImport("user32.dll", ExactSpelling = true, SetLastError = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern uint RegisterClipboardFormatW(string name);
    [DllImport("user32.dll", ExactSpelling = true, SetLastError = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint CreateWindowExW(uint more, string type, string? name, uint style, int x, int y, int width, int height, nint parent, nint menu, nint instance, nint state);
    [DllImport("user32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int DestroyWindow(nint window);
    [DllImport("kernel32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint GlobalAlloc(uint flags, nuint bytes);
    [DllImport("kernel32.dll", ExactSpelling = true, SetLastError = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern void* GlobalLock(nint memory);
    [DllImport("kernel32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int GlobalUnlock(nint memory);
    [DllImport("kernel32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern nint GlobalFree(nint memory);
}

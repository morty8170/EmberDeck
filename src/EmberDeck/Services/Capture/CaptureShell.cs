using System.Buffers.Binary;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Services.Capture;

/// <summary>What captures ask Windows for. Paths come from <see cref="CaptureLibrary"/> only. Every call may take a moment.</summary>
internal interface ICaptureShell
{
    /// <summary>Whether this drive usually has a recycle bin.</summary>
    bool HasBin(string path);
    /// <summary>False: there is no bin for this file, and it is still there.</summary>
    bool Recycle(string path);
    /// <summary>False: the clipboard is not free.</summary>
    bool CopyPicture(CapturedPicture picture, byte[] png);
    bool CopyFile(string path);
    /// <summary>With the program Windows uses for it.</summary>
    void Open(string path);
    /// <summary>In Explorer, selected.</summary>
    void Reveal(string path);
    /// <summary>A folder in Explorer.</summary>
    void OpenFolder(string path);
}

/// <summary>The clipboard, the recycle bin and Explorer. Failures are <see cref="CaptureException"/>.</summary>
/// <param name="set">One try to fill the clipboard (<see cref="ClipboardApi.TrySet"/>).</param>
/// <param name="pause">Between two tries.</param>
/// <param name="limit">Longer than this nobody waits for the clipboard or the bin.</param>
internal sealed class WindowsCaptureShell(Func<IReadOnlyList<(string Format, byte[] Bytes)>, bool> set, TimeSpan pause, TimeSpan? limit = null) : ICaptureShell
{
    private const int Tries = 5;
    private readonly TimeSpan _limit = limit ?? TimeSpan.FromSeconds(3);

    public WindowsCaptureShell() : this(ClipboardApi.TrySet, TimeSpan.FromMilliseconds(60)) { }

    public bool HasBin(string path)
    {
        try { return new DriveInfo(Path.GetPathRoot(path)!).DriveType == DriveType.Fixed; }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { Log.Swallow("capture-bin", ex); return false; }
    }

    public bool Recycle(string path)
    {
        // A file in use can keep Windows busy for a while; giving up here does not stop it, so the list asks the disk afterwards.
        try { return Apart("EmberDeck recycle bin", () => ShObjIdl.Recycle(path, out _), TimeSpan.FromSeconds(30)); }
        catch (Exception ex) when (ex is COMException or TimeoutException or Win32Exception) { throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
    }

    public void Open(string path) => Start(new ProcessStartInfo(path) { UseShellExecute = true });
    public void Reveal(string path) => Explorer("/select,\"" + path + "\"");
    public void OpenFolder(string path) => Explorer("\"" + path + "\"");
    private static void Explorer(string what) => Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe"), what) { UseShellExecute = false });
    private static void Start(ProcessStartInfo what)
    {
        try { Process.Start(what)?.Dispose(); }
        catch (Exception ex) when (ex is Win32Exception or IOException or InvalidOperationException) { throw new CaptureException(CaptureFiles.ErrorOf(ex), ex); }
    }

    /* ---------------- clipboard ---------------- */

    public bool CopyPicture(CapturedPicture picture, byte[] png) => Copy(() => Contents(picture, png));
    public bool CopyFile(string path) => Copy(() => Contents(path));

    private bool Copy(Func<IReadOnlyList<(string, byte[])>> make)
    {
        try
        {
            var contents = make();
            return Apart("EmberDeck clipboard", () =>
            {
                for (var left = Tries; ; Thread.Sleep(pause))
                {
                    if (set(contents)) return true;
                    if (--left == 0) return false;
                }
            }, _limit);
        }
        // The file is saved all the same, also when there is no memory for a second copy; the key says that it was not copied.
        catch (Exception ex) { Log.Swallow("capture-copy", ex); return false; }
    }

    /// <summary>Windows keeps it on this PC: it is not sent to the person's other devices. The history of this PC still has it.</summary>
    private static readonly (string, byte[]) StaysHere = ("CanUploadToCloudClipboard", new byte[4]);
    private static string Number(int format) => format.ToString(CultureInfo.InvariantCulture);

    /// <summary>A picture as PNG, and as the plain bitmap every program knows (BITMAPINFOHEADER, rows from the bottom up).</summary>
    internal static IReadOnlyList<(string Format, byte[] Bytes)> Contents(CapturedPicture picture, byte[] png)
    {
        const int header = 40;
        var bitmap = new byte[header + (long)picture.Pixels.Length];
        var head = bitmap.AsSpan(0, header);
        BinaryPrimitives.WriteInt32LittleEndian(head, header);
        BinaryPrimitives.WriteInt32LittleEndian(head[4..], picture.Width);
        BinaryPrimitives.WriteInt32LittleEndian(head[8..], picture.Height);
        BinaryPrimitives.WriteInt16LittleEndian(head[12..], 1);
        BinaryPrimitives.WriteInt16LittleEndian(head[14..], 32);
        BinaryPrimitives.WriteInt32LittleEndian(head[20..], picture.Pixels.Length);
        for (var y = 0; y < picture.Height; y++) picture.Pixels.AsSpan(y * picture.Stride, picture.Stride).CopyTo(bitmap.AsSpan(header + (picture.Height - 1 - y) * picture.Stride));
        return [("PNG", png), (Number(ClipboardApi.Dib), bitmap), StaysHere];
    }

    /// <summary>A file as Explorer copies it (DROPFILES): pasting makes a copy.</summary>
    internal static IReadOnlyList<(string Format, byte[] Bytes)> Contents(string path)
    {
        var names = System.Text.Encoding.Unicode.GetBytes(path + "\0\0");
        var list = new byte[20 + names.Length];
        list[0] = 20; // where the names begin
        list[16] = 1; // in Unicode
        names.CopyTo(list, 20);
        return [(Number(ClipboardApi.Files), list), ("Preferred DropEffect", [1, 0, 0, 0]), StaysHere];
    }

    /// <summary>On a thread of its own, as the shell and the clipboard want it. One that hangs holds nobody else up.</summary>
    private static T Apart<T>(string name, Func<T> work, TimeSpan limit)
    {
        var done = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { done.TrySetResult(work()); }
            catch (Exception ex) { done.TrySetException(ex); } // for whoever waits: nothing may escape on this thread
        }) { IsBackground = true, Name = name };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        return done.Task.WaitAsync(limit).GetAwaiter().GetResult();
    }
}

using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>shobjidl_core.h: the recycle bin. For a thread with ApartmentState.STA.</summary>
internal static unsafe class ShObjIdl
{
    private const int Abort = unchecked((int)0x80004004); // E_ABORT

    /// <summary>Moves one file into the recycle bin, without a question or a window of Windows.</summary>
    /// <param name="path">A whole path.</param>
    /// <param name="moved">Where it lies now, when Windows says so.</param>
    /// <param name="allowed">False only in a test: Windows then has no bin for the file.</param>
    /// <returns>False: there is no bin for this file (another kind of drive, switched off, too large). It is still there.</returns>
    /// <exception cref="COMException">It could not be moved, for example because a program has it open.</exception>
    public static bool Recycle(string path, out string? moved, bool allowed = true)
    {
        using var operation = ComBase.Create<FileOperation>(new Guid("3ad05575-8857-4850-9277-11b85bdb8e09"));
        // FOFX_EARLYFAILURE, FOFX_RECYCLEONDELETE, FOF_ALLOWUNDO; FOF_NOERRORUI, FOF_NOCONFIRMATION, FOF_SILENT. Without a
        // question Windows would delete for good whatever does not fit into the bin: the watcher refuses that.
        operation.SetFlags((allowed ? 0x00180000u | 0x40 : 0x00100000) | 0x400 | 0x10 | 0x4);
        using var item = Item.Of(path);
        var watcher = new Watcher();
        var result = operation.Delete(item, watcher);
        moved = watcher.Moved;
        if (watcher.NoBin) return false;
        ComBase.Check(result, "IFileOperation::PerformOperations");
        ComBase.Check(watcher.Result, "IFileOperation::DeleteItem");
        return true;
    }

    /// <summary>IFileOperation.</summary>
    private sealed class FileOperation : ComObject, IComType
    {
        public static Guid Iid { get; } = new("947aab5f-0a5c-4c13-b4d6-4bf7836fc9f8");
        /// <summary>SetOperationFlags.</summary>
        public void SetFlags(uint flags) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, uint, int>)me[5])(me.This, flags), "IFileOperation::SetOperationFlags"); }
        /// <summary>DeleteItem and PerformOperations.</summary>
        public int Delete(Item item, Watcher watcher)
        {
            using var me = Hold(this);
            using var of = Hold(item);
            var sink = Marshal.GetComInterfaceForObject<Watcher, IProgress>(watcher);
            try
            {
                ComBase.Check(((delegate* unmanaged<nint, nint, nint, int>)me[18])(me.This, of.This, sink), "IFileOperation::DeleteItem");
                return ((delegate* unmanaged<nint, int>)me[21])(me.This);
            }
            finally { Marshal.Release(sink); GC.KeepAlive(watcher); }
        }
    }

    /// <summary>IShellItem.</summary>
    private sealed class Item : ComObject, IComType
    {
        public static Guid Iid { get; } = new("43826d1e-e718-42ee-bc55-a1e261c37bfe");
        /// <summary>SHCreateItemFromParsingName.</summary>
        public static Item Of(string path) { ComBase.Check(SHCreateItemFromParsingName(path, 0, Iid, out var pointer), "SHCreateItemFromParsingName"); return Own<Item>(pointer); }
    }

    /// <summary>Hears about the file before and after.</summary>
    [ClassInterface(ClassInterfaceType.None)]
    private sealed class Watcher : IProgress
    {
        public bool NoBin { get; private set; }
        public int Result { get; private set; }
        public string? Moved { get; private set; }
        public int PreDeleteItem(uint flags, nint item)
        {
            if ((flags & 0x80) != 0) return 0; // TSF_DELETE_RECYCLE_IF_POSSIBLE
            NoBin = true;
            return Abort;
        }
        public int PostDeleteItem(uint flags, nint item, int result, nint created)
        {
            Result = result;
            if (created == 0) return 0;
            // IShellItem::GetDisplayName(SIGDN_FILESYSPATH)
            nint name = 0;
            if (((delegate* unmanaged<nint, uint, nint*, int>)(*(void***)created)[5])(created, 0x80058000, &name) >= 0) { Moved = Marshal.PtrToStringUni(name); Marshal.FreeCoTaskMem(name); }
            return 0;
        }
        public int StartOperations() => 0;
        public int FinishOperations(int result) => 0;
        public int PreRenameItem(uint flags, nint item, nint name) => 0;
        public int PostRenameItem(uint flags, nint item, nint name, int result, nint created) => 0;
        public int PreMoveItem(uint flags, nint item, nint folder, nint name) => 0;
        public int PostMoveItem(uint flags, nint item, nint folder, nint name, int result, nint created) => 0;
        public int PreCopyItem(uint flags, nint item, nint folder, nint name) => 0;
        public int PostCopyItem(uint flags, nint item, nint folder, nint name, int result, nint created) => 0;
        public int PreNewItem(uint flags, nint folder, nint name) => 0;
        public int PostNewItem(uint flags, nint folder, nint name, nint template, uint attributes, int result, nint created) => 0;
        public int UpdateProgress(uint total, uint done) => 0;
        public int ResetTimer() => 0;
        public int PauseTimer() => 0;
        public int ResumeTimer() => 0;
    }

    /// <summary>IFileOperationProgressSink, in the order of the header.</summary>
    [ComImport, Guid("04b0f1a7-9490-44bc-96e1-4296a31252e2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IProgress
    {
        [PreserveSig] int StartOperations();
        [PreserveSig] int FinishOperations(int result);
        [PreserveSig] int PreRenameItem(uint flags, nint item, nint name);
        [PreserveSig] int PostRenameItem(uint flags, nint item, nint name, int result, nint created);
        [PreserveSig] int PreMoveItem(uint flags, nint item, nint folder, nint name);
        [PreserveSig] int PostMoveItem(uint flags, nint item, nint folder, nint name, int result, nint created);
        [PreserveSig] int PreCopyItem(uint flags, nint item, nint folder, nint name);
        [PreserveSig] int PostCopyItem(uint flags, nint item, nint folder, nint name, int result, nint created);
        [PreserveSig] int PreDeleteItem(uint flags, nint item);
        [PreserveSig] int PostDeleteItem(uint flags, nint item, int result, nint created);
        [PreserveSig] int PreNewItem(uint flags, nint folder, nint name);
        [PreserveSig] int PostNewItem(uint flags, nint folder, nint name, nint template, uint attributes, int result, nint created);
        [PreserveSig] int UpdateProgress(uint total, uint done);
        [PreserveSig] int ResetTimer();
        [PreserveSig] int PauseTimer();
        [PreserveSig] int ResumeTimer();
    }

    [DllImport("shell32.dll", ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int SHCreateItemFromParsingName(string path, nint context, in Guid iid, out nint item);
}

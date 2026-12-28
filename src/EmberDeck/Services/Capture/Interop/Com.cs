using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace EmberDeck.Services.Capture.Interop;

// This folder is the only place in EmberDeck with "unsafe" (CaptureInteropTests checks it). One file per Windows header,
// its name on the class. A method of a COM interface is called by its number, counted from 0 in the header's "Vtbl" struct
// (Windows SDK 10.0.26100). A wrong number crashes the program, so every number stands in exactly one place and has a test
// against Windows' own software parts. Nothing outside needs a pointer: arguments are values, spans and the classes here.

/// <summary>A COM interface with a method table here, for <see cref="ComObject.As{T}"/>.</summary>
internal interface IComType { static abstract Guid Iid { get; } }

/// <summary>unknwn.h, IUnknown: one owned reference. Every call holds the object, so using it after Dispose, also from
/// another thread, throws ObjectDisposedException instead of crashing. A forgotten one is released by the collector.</summary>
internal abstract unsafe class ComObject() : SafeHandleZeroOrMinusOneIsInvalid(ownsHandle: true)
{
    protected override bool ReleaseHandle() { Marshal.Release(handle); return true; }

    /// <summary>The object for the length of one call.</summary>
    protected internal readonly ref struct Use
    {
        private readonly ComObject? _held;
        /// <summary>The interface pointer; 0 for a missing argument.</summary>
        public readonly nint This;
        public Use(ComObject? of)
        {
            if (of == null) return;
            var held = false;
            of.DangerousAddRef(ref held);
            _held = of; This = of.handle;
        }
        public void* this[int method] => (*(void***)This)[method];
        public void Dispose() => _held?.DangerousRelease();
    }
    protected internal static Use Hold(ComObject? of) => new(of);

    /// <summary>Takes over a reference that a Windows function handed out.</summary>
    internal static T Own<T>(nint pointer) where T : ComObject, new()
    {
        if (pointer == 0) throw new InvalidOperationException($"Windows returned no {typeof(T).Name}.");
        var it = new T();
        it.SetHandle(pointer);
        return it;
    }

    /// <summary>The same object by another of its interfaces, or null when it has none of this kind. Both have to be disposed.</summary>
    public T? As<T>() where T : ComObject, IComType, new()
    {
        using var me = Hold(this);
        var iid = T.Iid;
        return Marshal.QueryInterface(me.This, in iid, out var pointer) == 0 ? Own<T>(pointer) : null;
    }

    /// <summary>For Windows functions of this folder and for tests that need the raw pointer: a new reference the caller releases.</summary>
    internal nint AddedReference() { using var me = Hold(this); Marshal.AddRef(me.This); return me.This; }
}

/// <summary>winerror.h and combaseapi.h.</summary>
internal static unsafe class ComBase
{
    /// <summary>Throws a COMException with the method's name and the code; its HResult says what went wrong.</summary>
    public static void Check(int result, string method) { if (result < 0) throw Error(result, method); }
    public static COMException Error(int result, string method) => new($"{method}: 0x{result:X8}", result);

    /// <summary>CoCreateInstance, in this process only.</summary>
    public static T Create<T>(Guid clsid) where T : ComObject, IComType, new()
    {
        Check(CoCreateInstance(clsid, 0, 1 /* CLSCTX_INPROC_SERVER */, T.Iid, out var pointer), "CoCreateInstance");
        return ComObject.Own<T>(pointer);
    }

    [DllImport("ole32.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int CoCreateInstance(in Guid clsid, nint outer, uint context, in Guid iid, out nint pointer);
}

/// <summary>Memory outside the .NET heap. Hundreds of megabytes of kept seconds would otherwise burden every collection.</summary>
internal sealed unsafe class NativeBlock : SafeHandleZeroOrMinusOneIsInvalid
{
    public int Length { get; }
    public NativeBlock(int length) : base(ownsHandle: true)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(length);
        Length = length;
        SetHandle((nint)NativeMemory.Alloc((nuint)length)); // not cleared: only what was written is ever read
    }
    protected override bool ReleaseHandle() { NativeMemory.Free((void*)handle); return true; }

    public void Write(int at, ReadOnlySpan<byte> bytes) => Within(at, bytes.Length, bytes, static (block, from) => from.CopyTo(block));

    /// <summary>Hands the bytes to <paramref name="use"/>; the block cannot be freed meanwhile. The span must not be kept.</summary>
    public void Read<TState>(int at, int length, TState state, System.Buffers.ReadOnlySpanAction<byte, TState> use)
    {
        var held = false;
        try { DangerousAddRef(ref held); use(Part(at, length), state); }
        finally { if (held) DangerousRelease(); }
    }
    private delegate void Copy(Span<byte> block, ReadOnlySpan<byte> from);
    private void Within(int at, int length, ReadOnlySpan<byte> bytes, Copy use)
    {
        var held = false;
        try { DangerousAddRef(ref held); use(Part(at, length), bytes); }
        finally { if (held) DangerousRelease(); }
    }
    private Span<byte> Part(int at, int length) => new Span<byte>((void*)handle, Length).Slice(at, length);
}

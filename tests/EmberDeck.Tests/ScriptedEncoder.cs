using System.Collections.Concurrent;
using System.Runtime.InteropServices;
using EmberDeck.Services.Capture.Interop;

namespace EmberDeck.Tests;

/// <summary>An encoder that behaves like the one of a graphics card (asynchronous: it asks for pictures and reports finished ones
/// as events) but works with Windows' software encoder, so the real <c>VideoEncoder</c> runs on every PC. It can also misbehave.</summary>
internal sealed class ScriptedEncoder : ScriptedEncoder.ITransform, ScriptedEncoder.IEvents, ScriptedEncoder.IShutdown, ICustomQueryInterface
{
    private const int NotImplemented = unchecked((int)0x80004001);
    private readonly MfTransform.Transform _inner;
    private readonly MfObjects.Activate _activate;
    private readonly BlockingCollection<nint> _events = [];
    private readonly ConcurrentQueue<MfObjects.Sample> _made = new();
    private readonly List<nint> _held = [];
    private int _inputs, _drained;

    /// <summary>How many pictures it takes before it wants to be rid of the first one.</summary>
    public int Credits { get; init; } = 2;
    /// <summary>From this picture on its events say that something went wrong.</summary>
    public int? FailsAt { get; init; }
    /// <summary>It never asks for a second picture and never delivers one, as if the driver hung.</summary>
    public bool Hangs { get; init; }
    /// <summary>Only the first picture is a key frame, whatever it was told.</summary>
    public bool OneKeyFrame { get; init; }
    /// <summary>It keeps every picture it was given and never lets go.</summary>
    public bool KeepsPictures { get; init; }
    public bool RefusesSize { get; init; }
    /// <summary>Every third picture it asked for is refused after all.</summary>
    public bool Moody { get; init; }
    /// <summary>It hands pictures out in another order than they were shown, as with pictures that need a later one.</summary>
    public bool Backwards { get; init; }
    /// <summary>It works like an old encoder that has no events.</summary>
    public bool NoEvents { get; init; }
    /// <summary>The driver went away: the encoder says so when it is given a picture.</summary>
    public bool Breaks { get; init; }
    /// <summary>The driver does not come back from taking a picture, or from being told to end, until this is set.</summary>
    public ManualResetEventSlim? StuckInPicture { get; init; }
    public ManualResetEventSlim? StuckInEnd { get; init; }
    public volatile bool IsStuck;
    private void Stay(ManualResetEventSlim? until) { if (until == null) return; IsStuck = true; until.Wait(); }
    private int _offered, _delivered;
    public int Inputs => _inputs;
    public bool Drained => _drained > 0;
    public bool ShutDown { get; private set; }

    // Started before the first question about encoders and never ended: a question without it, in the moment another test ends the
    // last use, blocks both for good (each holds the lock in Windows the other waits for). EmberDeck always starts it first.
    private static readonly IDisposable? Started = MfApi.TryStart();
    public ScriptedEncoder(int keyEvery)
    {
        Assert.NotNull(Started);
        var found = MfApi.FindVideoEncoders(null);
        _activate = found[0];
        foreach (var other in found.Skip(1)) other.Dispose();
        _inner = _activate.Load();
        using var api = _inner.As<Strmif.CodecApi>()!;
        api.TrySet(Strmif.RateControl, Strmif.PeakConstrained); api.TrySet(Strmif.BetweenFrames, 0u); api.TrySet(Strmif.KeyFrameDistance, (uint)keyEvery);
    }
    /// <summary>As VideoEncoder gets it from Windows.</summary>
    public MfTransform.Transform AsTransform() => ComObject.Own<MfTransform.Transform>(Marshal.GetComInterfaceForObject<ScriptedEncoder, ITransform>(this));

    private static T Given<T>(nint pointer) where T : ComObject, new() { Marshal.AddRef(pointer); return ComObject.Own<T>(pointer); }
    private static int Try(Action what) { try { what(); return 0; } catch (COMException ex) { return ex.HResult; } }
    private void Raise(MfObjects.EventType type, int status = 0)
    {
        var none = Guid.Empty;
        Marshal.ThrowExceptionForHR(MFCreateMediaEvent((uint)type, in none, status, 0, out var made));
        try { _events.Add(made); } catch (InvalidOperationException) { Marshal.Release(made); }
    }
    private void Fetch()
    {
        while (true)
        {
            var sample = MfApi.CreateSample();
            using (var buffer = MfApi.CreateBuffer(Math.Max(_inner.DescribeOutput().Size, 1 << 20))) sample.Add(buffer);
            if (_inner.Take(sample, out _) != MfTransform.Output.Sample) { sample.Dispose(); return; }
            if (OneKeyFrame && sample.Time > _first) sample.KeyFrame = false;
            if (Backwards) sample.Time += _delivered++ % 2 == 0 ? sample.Duration : -sample.Duration;
            _made.Enqueue(sample);
            Raise(MfObjects.EventType.HaveOutput);
        }
    }
    private long _first = long.MaxValue;

    int ITransform.ProcessInput(uint stream, nint given, uint flags)
    {
        if (Moody && _offered++ % 3 == 2) return MfApi.NotAccepting;
        if (Breaks) return Dxgi.DeviceRemoved;
        Stay(StuckInPicture);
        var number = _inputs++;
        if (number == FailsAt) { Raise(MfObjects.EventType.HaveOutput, Dxgi.DeviceRemoved); return 0; }
        if (KeepsPictures) { Marshal.AddRef(given); _held.Add(given); }
        if (Hangs) return 0;
        using var sample = Given<MfObjects.Sample>(given);
        using var bytes = sample.Joined();
        using var copy = MfApi.CreateSample();
        using (var buffer = MfApi.CreateBuffer(bytes.Length)) { buffer.Write(bytes.ToArray()); copy.Add(buffer); }
        copy.Time = sample.Time; copy.Duration = sample.Duration;
        _first = Math.Min(_first, sample.Time);
        while (!_inner.TryPut(copy)) Fetch();
        Fetch();
        Raise(MfObjects.EventType.NeedInput);
        return 0;
    }
    int ITransform.ProcessOutput(uint flags, uint count, ref Room room, out uint status)
    {
        status = 0;
        if (!_made.TryDequeue(out var sample)) return MfApi.NeedMoreInput;
        using (sample) room.Sample = sample.AddedReference();
        return 0;
    }
    int ITransform.ProcessMessage(uint message, nint value)
    {
        switch ((MfTransform.Message)message)
        {
            case MfTransform.Message.StartOfStream: _inner.Send(MfTransform.Message.StartOfStream); for (var i = 0; i < Credits; i++) Raise(MfObjects.EventType.NeedInput); break;
            case MfTransform.Message.Drain: Stay(StuckInEnd); if (Hangs) break; _inner.Send(MfTransform.Message.Drain); Fetch(); _drained++; Raise(MfObjects.EventType.DrainComplete); break;
            case MfTransform.Message.SetD3DManager: Assert.NotEqual(0, value); break;
            default: _inner.Send((MfTransform.Message)message); break;
        }
        return 0;
    }
    int ITransform.SetOutputType(uint stream, nint type, uint flags)
    {
        if (RefusesSize) return MfApi.InvalidMediaType;
        using var given = Given<MfObjects.MediaType>(type);
        return Try(() => _inner.SetOutputType(given));
    }
    int ITransform.SetInputType(uint stream, nint type, uint flags) { using var given = Given<MfObjects.MediaType>(type); return Try(() => _inner.SetInputType(given)); }
    int ITransform.GetOutputCurrentType(uint stream, out nint type) { using var now = _inner.GetOutputType(); type = now.AddedReference(); return 0; }
    int ITransform.GetAttributes(out nint attributes) { using var some = MfApi.CreateAttributes(); attributes = some.AddedReference(); return 0; }
    int ITransform.GetOutputStreamInfo(uint stream, out Info info) { info = new Info { Flags = 0x100 }; return 0; }

    int IEvents.GetEvent(uint flags, out nint made)
    {
        made = 0;
        try { return _events.TryTake(out made, flags == 0 ? Timeout.Infinite : 0) ? 0 : ShutDown ? MfApi.Shutdown : MfApi.NoEvents; }
        catch (InvalidOperationException) { return MfApi.Shutdown; }
    }
    CustomQueryInterfaceResult ICustomQueryInterface.GetInterface(ref Guid iid, out nint pointer)
    {
        pointer = 0;
        return NoEvents && iid == typeof(IEvents).GUID ? CustomQueryInterfaceResult.Failed : CustomQueryInterfaceResult.NotHandled;
    }
    int IShutdown.Shutdown()
    {
        ShutDown = true;
        _events.CompleteAdding();
        foreach (var sample in _held) Marshal.Release(sample);
        _held.Clear();
        return 0;
    }

    int ITransform.GetStreamLimits(nint a, nint b, nint c, nint d) => NotImplemented;
    int ITransform.GetStreamCount(nint a, nint b) => NotImplemented;
    int ITransform.GetStreamIDs(uint a, nint b, uint c, nint d) => NotImplemented;
    int ITransform.GetInputStreamInfo(uint a, nint b) => NotImplemented;
    int ITransform.GetInputStreamAttributes(uint a, nint b) => NotImplemented;
    int ITransform.GetOutputStreamAttributes(uint a, nint b) => NotImplemented;
    int ITransform.DeleteInputStream(uint a) => NotImplemented;
    int ITransform.AddInputStreams(uint a, nint b) => NotImplemented;
    int ITransform.GetInputAvailableType(uint a, uint b, nint c) => NotImplemented;
    int ITransform.GetOutputAvailableType(uint a, uint b, nint c) => NotImplemented;
    int ITransform.GetInputCurrentType(uint a, nint b) => NotImplemented;
    int ITransform.GetInputStatus(uint a, nint b) => NotImplemented;
    int ITransform.GetOutputStatus(nint a) => NotImplemented;
    int ITransform.SetOutputBounds(long a, long b) => NotImplemented;
    int ITransform.ProcessEvent(uint a, nint b) => NotImplemented;
    int IEvents.BeginGetEvent(nint a, nint b) => NotImplemented;
    int IEvents.EndGetEvent(nint a, nint b) => NotImplemented;
    int IEvents.QueueEvent(uint a, nint b, int c, nint d) => NotImplemented;
    int IShutdown.GetShutdownStatus(nint a) => NotImplemented;

    [StructLayout(LayoutKind.Sequential)] internal struct Room { public uint Stream; public nint Sample; public uint Status; public nint Events; }
    [StructLayout(LayoutKind.Sequential)] internal struct Info { public uint Flags, Size, Alignment; }

    [ComImport, Guid("bf94c121-5b05-4e6f-8000-ba598961414d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface ITransform
    {
        [PreserveSig] int GetStreamLimits(nint a, nint b, nint c, nint d);
        [PreserveSig] int GetStreamCount(nint a, nint b);
        [PreserveSig] int GetStreamIDs(uint a, nint b, uint c, nint d);
        [PreserveSig] int GetInputStreamInfo(uint a, nint b);
        [PreserveSig] int GetOutputStreamInfo(uint stream, out Info info);
        [PreserveSig] int GetAttributes(out nint attributes);
        [PreserveSig] int GetInputStreamAttributes(uint a, nint b);
        [PreserveSig] int GetOutputStreamAttributes(uint a, nint b);
        [PreserveSig] int DeleteInputStream(uint a);
        [PreserveSig] int AddInputStreams(uint a, nint b);
        [PreserveSig] int GetInputAvailableType(uint a, uint b, nint c);
        [PreserveSig] int GetOutputAvailableType(uint a, uint b, nint c);
        [PreserveSig] int SetInputType(uint stream, nint type, uint flags);
        [PreserveSig] int SetOutputType(uint stream, nint type, uint flags);
        [PreserveSig] int GetInputCurrentType(uint a, nint b);
        [PreserveSig] int GetOutputCurrentType(uint stream, out nint type);
        [PreserveSig] int GetInputStatus(uint a, nint b);
        [PreserveSig] int GetOutputStatus(nint a);
        [PreserveSig] int SetOutputBounds(long a, long b);
        [PreserveSig] int ProcessEvent(uint a, nint b);
        [PreserveSig] int ProcessMessage(uint message, nint value);
        [PreserveSig] int ProcessInput(uint stream, nint sample, uint flags);
        [PreserveSig] int ProcessOutput(uint flags, uint count, ref Room room, out uint status);
    }
    [ComImport, Guid("2cd0bd52-bcd5-4b89-b62c-eadc0c031e7d"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IEvents
    {
        [PreserveSig] int GetEvent(uint flags, out nint made);
        [PreserveSig] int BeginGetEvent(nint a, nint b);
        [PreserveSig] int EndGetEvent(nint a, nint b);
        [PreserveSig] int QueueEvent(uint a, nint b, int c, nint d);
    }
    [ComImport, Guid("97ec2ea4-0e42-4937-97ac-9d6d328824e1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IShutdown { [PreserveSig] int Shutdown(); [PreserveSig] int GetShutdownStatus(nint a); }
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateMediaEvent(uint type, in Guid more, int status, nint value, out nint made);
}

using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>mfapi.h: starts Media Foundation and makes its objects. Codes from mferror.h.</summary>
internal static unsafe class MfApi
{
    public const int InvalidMediaType = unchecked((int)0xC00D36B4), AttributeNotFound = unchecked((int)0xC00D36E6), NoEvents = unchecked((int)0xC00D3E80),
        StreamChange = unchecked((int)0xC00D6D61), NeedMoreInput = unchecked((int)0xC00D6D72), NotAccepting = unchecked((int)0xC00D36B5), Shutdown = unchecked((int)0xC00D3E85);

    /// <summary>MFStartup; disposing is MFShutdown. Null: this Windows has no Media Foundation (an "N" edition without the
    /// Media Feature Pack, a server without the feature).</summary>
    public static IDisposable? TryStart()
    {
        int result;
        try { result = MFStartup(0x00020070 /* MF_VERSION */, 0); }
        catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return null; }
        if (result == unchecked((int)0x80004001)) return null; // E_NOTIMPL: the stub of an "N" edition
        ComBase.Check(result, "MFStartup");
        return new Session();
    }
    private sealed class Session : IDisposable
    {
        private int _ended;
        public void Dispose() { if (Interlocked.Exchange(ref _ended, 1) == 0) _ = MFShutdown(); }
    }

    public static MfObjects.Attributes CreateAttributes() { nint p = 0; ComBase.Check(MFCreateAttributes(&p, 4), "MFCreateAttributes"); return ComObject.Own<MfObjects.Attributes>(p); }
    public static MfObjects.MediaType CreateMediaType() { nint p = 0; ComBase.Check(MFCreateMediaType(&p), "MFCreateMediaType"); return ComObject.Own<MfObjects.MediaType>(p); }
    public static MfObjects.Sample CreateSample() { nint p = 0; ComBase.Check(MFCreateSample(&p), "MFCreateSample"); return ComObject.Own<MfObjects.Sample>(p); }
    /// <summary>MFCreateMemoryBuffer: empty, room for <paramref name="capacity"/> bytes.</summary>
    public static MfObjects.MediaBuffer CreateBuffer(int capacity)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(capacity);
        nint p = 0;
        ComBase.Check(MFCreateMemoryBuffer((uint)capacity, &p), "MFCreateMemoryBuffer");
        return ComObject.Own<MfObjects.MediaBuffer>(p);
    }
    /// <summary>MFCreateDXGISurfaceBuffer: a texture as a buffer, without copying. Its length is set: encoders refuse an empty one.</summary>
    public static MfObjects.MediaBuffer CreateSurfaceBuffer(D3D11.Texture2D texture)
    {
        using var of = ComObject.Hold(texture);
        nint p = 0;
        ComBase.Check(MFCreateDXGISurfaceBuffer(D3D11.Texture2D.Iid, of.This, 0, 0, &p), "MFCreateDXGISurfaceBuffer");
        var buffer = ComObject.Own<MfObjects.MediaBuffer>(p);
        try { buffer.Length = buffer.Capacity; return buffer; }
        catch { buffer.Dispose(); throw; }
    }
    /// <summary>MFCreateDXGIDeviceManager and ResetDevice. The device has to be protected first (<see cref="D3D114.Multithread"/>).</summary>
    public static MfObjects.DeviceManager CreateDeviceManager(D3D11.Device device)
    {
        uint token = 0;
        nint p = 0;
        ComBase.Check(MFCreateDXGIDeviceManager(&token, &p), "MFCreateDXGIDeviceManager");
        var manager = ComObject.Own<MfObjects.DeviceManager>(p);
        try { manager.Reset(device, token); return manager; }
        catch { manager.Dispose(); throw; }
    }

    /// <summary>MFTEnum2: the H.264 encoders for NV12 pictures, best first. The list says nothing about their quality, and the
    /// same one may stand in it twice.</summary>
    /// <param name="card">Only the hardware encoders of this card (<see cref="Dxgi.Card.Luid"/>); null: only Windows' software encoder.</param>
    public static MfObjects.Activate[] FindVideoEncoders(long? card)
    {
        using var only = card == null ? null : CreateAttributes();
        only?.Set(Keys.AdapterLuid, MemoryMarshal.AsBytes([card!.Value]));
        using var with = ComObject.Hold(only);
        RegisterType input = new() { Major = Major.Video, Sub = Subtypes.Nv12 }, output = new() { Major = Major.Video, Sub = Subtypes.H264 };
        nint* list = null;
        uint count = 0;
        // MFT_ENUM_FLAG_SORTANDFILTER with _HARDWARE or _SYNCMFT.
        var result = MFTEnum2(new Guid("f79eac7d-e545-4387-bdee-d647d7bde42a") /* MFT_CATEGORY_VIDEO_ENCODER */, 0x40u | (card == null ? 1u : 4u), &input, &output, with.This, &list, &count);
        if (result == Dxgi.NotFound) return []; // the card is gone
        ComBase.Check(result, "MFTEnum2");
        try
        {
            var found = new MfObjects.Activate[count];
            for (var i = 0; i < found.Length; i++) found[i] = ComObject.Own<MfObjects.Activate>(list[i]);
            return found;
        }
        finally { Marshal.FreeCoTaskMem((nint)list); }
    }

    /// <summary>MFMediaType_Video, MFMediaType_Audio.</summary>
    public static class Major { public static readonly Guid Video = new("73646976-0000-0010-8000-00aa00389b71"), Audio = new("73647561-0000-0010-8000-00aa00389b71"); }
    /// <summary>MFVideoFormat_*, MFAudioFormat_*.</summary>
    public static class Subtypes
    {
        public static readonly Guid H264 = new("34363248-0000-0010-8000-00aa00389b71"), Nv12 = new("3231564e-0000-0010-8000-00aa00389b71"),
            Pcm = new("00000001-0000-0010-8000-00aa00389b71"), Aac = new("00001610-0000-0010-8000-00aa00389b71");
    }
    /// <summary>Attribute keys of mfapi.h, mftransform.h and mfreadwrite.h.</summary>
    public static class Keys
    {
        public static readonly Guid
            MajorType = new("48eba18e-f8c9-4687-bf11-0a74c9f96a8f"), Subtype = new("f7e34c9a-42e8-4714-b74b-cb29d72c35e5"),
            // Pictures. FrameSize, FrameRate and PixelAspect are pairs.
            FrameSize = new("1652c33d-d6b2-4012-b834-72030849a37d"), FrameRate = new("c459a2e8-3d2c-4e44-b132-fee5156c7bb0"), PixelAspect = new("c6376a1e-8d0a-4027-be45-6d9a0ad39bb6"),
            Interlace = new("e2724bb8-e676-4806-b4b2-a8d6efb44ccd"), BitRate = new("20332624-fb0d-4d9e-bd0d-cbf6786c102e"), Profile = new("ad76a80b-2d5c-4e0b-b375-64e520137036"),
            YuvMatrix = new("3e23d450-2c75-4d25-a00e-b91670d12327"), Primaries = new("dbfbe4d7-0740-4ee0-8192-850ab0e21935"), Transfer = new("5fb0fce9-be5c-4935-a811-ec838f8eed93"),
            NominalRange = new("c21b8ee5-b956-4071-8daf-325edf5cab11"), SequenceHeader = new("3c036de7-3ad0-4c9e-9216-ee6d6ac21cb3"), DefaultStride = new("644b4e48-1e02-4516-b0eb-c01ca9d49ac6"),
            // Sound.
            SamplesPerSecond = new("5faeeae7-0290-4c31-9e8a-c534f68d9dba"), Channels = new("37e48bf5-645e-4c5b-89de-ada9e29b696a"), BitsPerSample = new("f2deb57f-40fa-4764-aa33-ed4f2d1ff669"),
            BlockAlignment = new("322de230-9eeb-43bd-ab7a-ff412251541d"), BytesPerSecond = new("1aab75c8-cfef-451c-ab95-ac034b8e1731"),
            AacPayload = new("bfbabe79-7434-4d1c-94f0-72a3b9e17188"), AacProfileLevel = new("7632f0e6-9538-4d61-acda-ea29c8c14456"),
            // Samples.
            CleanPoint = new("9cdf01d8-a0f0-43ba-b077-eaa06cbd728a"),
            // Codecs (mftransform.h) and the file reader (mfreadwrite.h).
            FriendlyName = new("314ffbae-5b41-4c95-9c19-4e7d586face3"), TransformClsid = new("6821c42b-65a4-4e82-99bc-9a88205ecd0c"), AsyncUnlock = new("e5666d6b-3422-4eb6-a421-da7db1f8e207"),
            AdapterLuid = new("1d39518c-e220-4da8-a07f-ba172552d6b1"), ReaderVideoProcessing = new("fb394f3d-ccf1-42ee-bbb3-f9b845d5681d");
    }

    [StructLayout(LayoutKind.Sequential)] private struct RegisterType { public Guid Major, Sub; }
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFStartup(uint version, uint flags);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFShutdown();
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateAttributes(nint* attributes, uint size);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateMediaType(nint* type);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateSample(nint* sample);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateMemoryBuffer(uint capacity, nint* buffer);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateDXGISurfaceBuffer(in Guid iid, nint surface, uint subresource, int bottomUp, nint* buffer);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateDXGIDeviceManager(uint* token, nint* manager);
    [DllImport("mfplat.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFTEnum2(Guid category, uint flags, RegisterType* input, RegisterType* output, nint attributes, nint** list, uint* count);
}

/// <summary>mfidl.h.</summary>
internal static unsafe class MfIdl
{
    /// <summary>IMFShutdown: hardware encoders want it before they are released.</summary>
    public sealed class Shutdown : ComObject, IComType
    {
        public static Guid Iid { get; } = new("97ec2ea4-0e42-4937-97ac-9d6d328824e1");
        /// <summary>Shutdown.</summary>
        public void Run() { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, int>)me[3])(me.This), "IMFShutdown::Shutdown"); }
    }
}

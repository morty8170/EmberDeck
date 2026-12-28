using System.Buffers;
using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>mfobjects.h: what Media Foundation passes around. Everything is made by <see cref="MfApi"/>.</summary>
internal static unsafe class MfObjects
{
    /// <summary>The MediaEventType values in use.</summary>
    public enum EventType : uint { NeedInput = 601, HaveOutput = 602, DrainComplete = 603 }

    /// <summary>IMFAttributes: values by key. The keys are in <see cref="MfApi.Keys"/>.</summary>
    public class Attributes : ComObject, IComType
    {
        public static Guid Iid { get; } = new("2cd2d921-c447-44a7-a13c-4adabfc247e3");
        /// <summary>GetUINT32; null when there is none.</summary>
        public uint? GetUInt32(Guid key)
        {
            using var me = Hold(this);
            uint value;
            return Found(((delegate* unmanaged<nint, Guid*, uint*, int>)me[7])(me.This, &key, &value), "GetUINT32") ? value : null;
        }
        /// <summary>GetUINT64; null when there is none.</summary>
        public ulong? GetUInt64(Guid key)
        {
            using var me = Hold(this);
            ulong value;
            return Found(((delegate* unmanaged<nint, Guid*, ulong*, int>)me[8])(me.This, &key, &value), "GetUINT64") ? value : null;
        }
        /// <summary>Two numbers in one value, as sizes and rates are kept (MFGetAttributeSize, MFGetAttributeRatio).</summary>
        public (int First, int Second)? GetPair(Guid key) => GetUInt64(key) is { } both ? ((int)(both >> 32), (int)(uint)both) : null;
        /// <summary>GetGUID; null when there is none.</summary>
        public Guid? GetGuid(Guid key)
        {
            using var me = Hold(this);
            Guid value;
            return Found(((delegate* unmanaged<nint, Guid*, Guid*, int>)me[10])(me.This, &key, &value), "GetGUID") ? value : null;
        }
        /// <summary>GetAllocatedString; null when there is none.</summary>
        public string? GetString(Guid key)
        {
            using var me = Hold(this);
            char* text; uint length;
            if (!Found(((delegate* unmanaged<nint, Guid*, char**, uint*, int>)me[13])(me.This, &key, &text, &length), "GetAllocatedString")) return null;
            try { return new string(text, 0, (int)length); }
            finally { Marshal.FreeCoTaskMem((nint)text); }
        }
        /// <summary>GetBlobSize and GetBlob; null when there is none.</summary>
        public byte[]? GetBytes(Guid key)
        {
            using var me = Hold(this);
            uint size;
            if (!Found(((delegate* unmanaged<nint, Guid*, uint*, int>)me[14])(me.This, &key, &size), "GetBlobSize")) return null;
            var bytes = new byte[size];
            fixed (byte* p = bytes) ComBase.Check(((delegate* unmanaged<nint, Guid*, byte*, uint, uint*, int>)me[15])(me.This, &key, p, size, null), "IMFAttributes::GetBlob");
            return bytes;
        }
        /// <summary>SetUINT32.</summary>
        public void Set(Guid key, uint value) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, Guid*, uint, int>)me[21])(me.This, &key, value), "IMFAttributes::SetUINT32"); }
        /// <summary>SetUINT64.</summary>
        public void Set(Guid key, ulong value) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, Guid*, ulong, int>)me[22])(me.This, &key, value), "IMFAttributes::SetUINT64"); }
        /// <summary>Two numbers in one value (MFSetAttributeSize, MFSetAttributeRatio).</summary>
        public void SetPair(Guid key, int first, int second) => Set(key, (ulong)(uint)first << 32 | (uint)second);
        /// <summary>SetGUID.</summary>
        public void Set(Guid key, Guid value) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, Guid*, Guid*, int>)me[24])(me.This, &key, &value), "IMFAttributes::SetGUID"); }
        /// <summary>SetBlob.</summary>
        public void Set(Guid key, ReadOnlySpan<byte> value)
        {
            using var me = Hold(this);
            fixed (byte* p = value) ComBase.Check(((delegate* unmanaged<nint, Guid*, byte*, uint, int>)me[26])(me.This, &key, p, (uint)value.Length), "IMFAttributes::SetBlob");
        }
        private static bool Found(int result, string method)
        {
            if (result == MfApi.AttributeNotFound) return false;
            ComBase.Check(result, "IMFAttributes::" + method);
            return true;
        }
    }

    /// <summary>IMFMediaType: attributes that describe pictures or sound.</summary>
    public sealed class MediaType : Attributes, IComType { public static new Guid Iid { get; } = new("44ae0fa8-ea31-4109-8d2e-4cae4997c555"); }

    /// <summary>IMFSample: one picture or a piece of sound with its time, all in units of 100 ns.</summary>
    public sealed class Sample : Attributes, IComType
    {
        public static new Guid Iid { get; } = new("c40a00f2-b93a-4d80-ae8c-5a1c634f58e4");
        /// <summary>GetSampleTime, SetSampleTime.</summary>
        public long Time
        {
            get { using var me = Hold(this); long value; ComBase.Check(((delegate* unmanaged<nint, long*, int>)me[35])(me.This, &value), "IMFSample::GetSampleTime"); return value; }
            set { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, long, int>)me[36])(me.This, value), "IMFSample::SetSampleTime"); }
        }
        /// <summary>GetSampleDuration, SetSampleDuration. Sound needs one: an encoder divides by it.</summary>
        public long Duration
        {
            get { using var me = Hold(this); long value; ComBase.Check(((delegate* unmanaged<nint, long*, int>)me[37])(me.This, &value), "IMFSample::GetSampleDuration"); return value; }
            set { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, long, int>)me[38])(me.This, value), "IMFSample::SetSampleDuration"); }
        }
        /// <summary>MFSampleExtension_CleanPoint: a picture that needs none before it.</summary>
        public bool KeyFrame { get => GetUInt32(MfApi.Keys.CleanPoint) is > 0; set => Set(MfApi.Keys.CleanPoint, value ? 1u : 0u); }
        /// <summary>AddBuffer. The sample keeps the buffer, so it may be disposed afterwards.</summary>
        public void Add(MediaBuffer buffer) { using var me = Hold(this); using var with = Hold(buffer); ComBase.Check(((delegate* unmanaged<nint, nint, int>)me[42])(me.This, with.This), "IMFSample::AddBuffer"); }
        /// <summary>ConvertToContiguousBuffer: all bytes of the sample in one buffer.</summary>
        public MediaBuffer Joined()
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, nint*, int>)me[41])(me.This, &pointer), "IMFSample::ConvertToContiguousBuffer");
            return Own<MediaBuffer>(pointer);
        }
    }

    /// <summary>IMFMediaBuffer.</summary>
    public sealed class MediaBuffer : ComObject, IComType
    {
        public static Guid Iid { get; } = new("045fa593-8799-42b8-bc8d-8968c6453507");
        /// <summary>GetCurrentLength, SetCurrentLength: how many bytes count.</summary>
        public int Length
        {
            get { using var me = Hold(this); int value; ComBase.Check(((delegate* unmanaged<nint, int*, int>)me[5])(me.This, &value), "IMFMediaBuffer::GetCurrentLength"); return value; }
            set { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, int, int>)me[6])(me.This, value), "IMFMediaBuffer::SetCurrentLength"); }
        }
        /// <summary>GetMaxLength: how many bytes fit.</summary>
        public int Capacity { get { using var me = Hold(this); int value; ComBase.Check(((delegate* unmanaged<nint, int*, int>)me[7])(me.This, &value), "IMFMediaBuffer::GetMaxLength"); return value; } }

        /// <summary>Lock and Unlock around <paramref name="use"/>, which gets the bytes that count. The span must not be kept.</summary>
        public void Read<TState>(TState state, ReadOnlySpanAction<byte, TState> use)
        {
            using var me = Hold(this);
            var (bytes, _, length) = Lock(me);
            try { use(new ReadOnlySpan<byte>((void*)bytes, length), state); }
            finally { Unlock(me); }
        }
        /// <summary>Fills the buffer; its length is then exactly this.</summary>
        public void Write(ReadOnlySpan<byte> content)
        {
            using var me = Hold(this);
            var (bytes, capacity, _) = Lock(me);
            try { content.CopyTo(new Span<byte>((void*)bytes, capacity)); } // throws when it does not fit
            finally { Unlock(me); }
            Length = content.Length;
        }
        public byte[] ToArray()
        {
            byte[] all = [];
            Read(0, (bytes, _) => all = bytes.ToArray());
            return all;
        }
        private static (nint Bytes, int Capacity, int Length) Lock(in Use me)
        {
            nint bytes; int capacity, length;
            ComBase.Check(((delegate* unmanaged<nint, nint*, int*, int*, int>)me[3])(me.This, &bytes, &capacity, &length), "IMFMediaBuffer::Lock");
            return (bytes, capacity, length);
        }
        private static void Unlock(in Use me) => _ = ((delegate* unmanaged<nint, int>)me[4])(me.This);
    }

    /// <summary>IMFMediaEvent.</summary>
    public sealed class MediaEvent : Attributes, IComType
    {
        public static new Guid Iid { get; } = new("df598932-f10c-4e39-bba2-c308f101daa3");
        /// <summary>GetType.</summary>
        public EventType Type { get { using var me = Hold(this); EventType value; ComBase.Check(((delegate* unmanaged<nint, EventType*, int>)me[33])(me.This, &value), "IMFMediaEvent::GetType"); return value; } }
        /// <summary>GetStatus: below 0 when what the event tells of has failed.</summary>
        public int Status { get { using var me = Hold(this); int value; ComBase.Check(((delegate* unmanaged<nint, int*, int>)me[35])(me.This, &value), "IMFMediaEvent::GetStatus"); return value; } }
    }

    /// <summary>IMFMediaEventGenerator, asked from an asynchronous <see cref="MfTransform.Transform"/>.</summary>
    public sealed class EventGenerator : ComObject, IComType
    {
        public static Guid Iid { get; } = new("2cd0bd52-bcd5-4b89-b62c-eadc0c031e7d");
        /// <summary>GetEvent. Waits for the next one; with <paramref name="wait"/> false null when there is none.</summary>
        public MediaEvent? Next(bool wait = true)
        {
            using var me = Hold(this);
            nint pointer = 0;
            var result = ((delegate* unmanaged<nint, uint, nint*, int>)me[3])(me.This, wait ? 0u : 1u, &pointer);
            if (result == MfApi.NoEvents) return null;
            ComBase.Check(result, "IMFMediaEventGenerator::GetEvent");
            return Own<MediaEvent>(pointer);
        }
        /// <summary>QueueEvent: puts one into the queue, for example to wake a thread that waits in <see cref="Next"/>.</summary>
        public void Queue(EventType type, int status = 0)
        {
            using var me = Hold(this);
            var none = Guid.Empty;
            ComBase.Check(((delegate* unmanaged<nint, EventType, Guid*, int, void*, int>)me[6])(me.This, type, &none, status, null), "IMFMediaEventGenerator::QueueEvent");
        }
    }

    /// <summary>IMFActivate: a codec that is not loaded yet.</summary>
    public sealed class Activate : Attributes, IComType
    {
        public static new Guid Iid { get; } = new("7fee9e9a-4a89-47a6-899c-b6a53a70fb67");
        /// <summary>ActivateObject(IMFTransform). The same object every time until <see cref="Shutdown"/>.</summary>
        public MfTransform.Transform Load()
        {
            using var me = Hold(this);
            var iid = MfTransform.Transform.Iid;
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, Guid*, nint*, int>)me[33])(me.This, &iid, &pointer), "IMFActivate::ActivateObject");
            return Own<MfTransform.Transform>(pointer);
        }
        /// <summary>ShutdownObject. Not every codec has something to do there.</summary>
        public void Shutdown() { using var me = Hold(this); _ = ((delegate* unmanaged<nint, int>)me[34])(me.This); }
    }

    /// <summary>IMFDXGIDeviceManager: shares a Direct3D device with a codec.</summary>
    public sealed class DeviceManager : ComObject, IComType
    {
        public static Guid Iid { get; } = new("eb533d5d-2db6-40f8-97a9-494692014f07");
        /// <summary>ResetDevice.</summary>
        internal void Reset(D3D11.Device device, uint token)
        {
            using var me = Hold(this);
            using var with = Hold(device);
            ComBase.Check(((delegate* unmanaged<nint, nint, uint, int>)me[7])(me.This, with.This, token), "IMFDXGIDeviceManager::ResetDevice");
        }
    }
}

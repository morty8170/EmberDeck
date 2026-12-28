using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>mftransform.h: encoders.</summary>
internal static unsafe class MfTransform
{
    /// <summary>The MFT_MESSAGE_TYPE values in use.</summary>
    public enum Message : uint { Drain = 1, SetD3DManager = 2, BeginStreaming = 0x10000000, EndStreaming = 0x10000001, EndOfStream = 0x10000002, StartOfStream = 0x10000003 }
    public enum Output { Sample, NeedMoreInput, StreamChange }

    /// <param name="ProvidesSamples">The encoder brings its own samples; otherwise the caller hands one in, with at least
    /// <paramref name="Size"/> bytes.</param>
    public readonly record struct OutputStream(bool ProvidesSamples, int Size, int Alignment);

    /// <summary>IMFTransform with one input and one output, both number 0.</summary>
    public sealed class Transform : ComObject, IComType
    {
        public static Guid Iid { get; } = new("bf94c121-5b05-4e6f-8000-ba598961414d");

        /// <summary>GetAttributes; null when it has none.</summary>
        public MfObjects.Attributes? GetAttributes()
        {
            using var me = Hold(this);
            nint pointer = 0;
            var result = ((delegate* unmanaged<nint, nint*, int>)me[8])(me.This, &pointer);
            if (result == unchecked((int)0x80004001) /* E_NOTIMPL */) return null;
            ComBase.Check(result, "IMFTransform::GetAttributes");
            return Own<MfObjects.Attributes>(pointer);
        }
        /// <summary>GetOutputStreamInfo; valid once both types are set.</summary>
        public OutputStream DescribeOutput()
        {
            using var me = Hold(this);
            var d = stackalloc uint[3]; // MFT_OUTPUT_STREAM_INFO
            ComBase.Check(((delegate* unmanaged<nint, uint, uint*, int>)me[7])(me.This, 0, d), "IMFTransform::GetOutputStreamInfo");
            return new OutputStream((d[0] & 0x100) != 0 /* MFT_OUTPUT_STREAM_PROVIDES_SAMPLES */, (int)d[1], (int)d[2]);
        }
        /// <summary>SetOutputType. A size the encoder cannot do fails here with <see cref="MfApi.InvalidMediaType"/>. The H.264
        /// encoders want the output type first, the AAC encoder the input type.</summary>
        public void SetOutputType(MfObjects.MediaType type) => SetType(16, type, "IMFTransform::SetOutputType");
        /// <summary>SetInputType.</summary>
        public void SetInputType(MfObjects.MediaType type) => SetType(15, type, "IMFTransform::SetInputType");
        private void SetType(int method, MfObjects.MediaType type, string name)
        {
            using var me = Hold(this);
            using var with = Hold(type);
            ComBase.Check(((delegate* unmanaged<nint, uint, nint, uint, int>)me[method])(me.This, 0, with.This, 0), name);
        }
        /// <summary>GetOutputCurrentType. For the file it has to be read after the first output: only then it is complete.</summary>
        public MfObjects.MediaType GetOutputType()
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint, nint*, int>)me[18])(me.This, 0, &pointer), "IMFTransform::GetOutputCurrentType");
            return Own<MfObjects.MediaType>(pointer);
        }
        /// <summary>GetOutputAvailableType, the first one: what the encoder wants after <see cref="Output.StreamChange"/>.</summary>
        public MfObjects.MediaType GetOfferedOutputType()
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint, uint, nint*, int>)me[14])(me.This, 0, 0, &pointer), "IMFTransform::GetOutputAvailableType");
            return Own<MfObjects.MediaType>(pointer);
        }
        /// <summary>ProcessMessage.</summary>
        public void Send(Message message) => Send(message, 0);
        /// <summary>ProcessMessage(MFT_MESSAGE_SET_D3D_MANAGER).</summary>
        public void Attach(MfObjects.DeviceManager manager) { using var with = Hold(manager); Send(Message.SetD3DManager, with.This); }
        private void Send(Message message, nint value) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, Message, nint, int>)me[23])(me.This, message, value), $"IMFTransform::ProcessMessage({message})"); }

        /// <summary>ProcessInput. False: it takes nothing before its output was fetched (MF_E_NOTACCEPTING).</summary>
        public bool TryPut(MfObjects.Sample sample)
        {
            using var me = Hold(this);
            using var with = Hold(sample);
            var result = ((delegate* unmanaged<nint, uint, nint, uint, int>)me[24])(me.This, 0, with.This, 0);
            if (result == MfApi.NotAccepting) return false;
            ComBase.Check(result, "IMFTransform::ProcessInput");
            return true;
        }

        /// <summary>ProcessOutput into <paramref name="room"/>, or with null for an encoder that brings its own samples
        /// (<see cref="OutputStream.ProvidesSamples"/>): then <paramref name="made"/> is the new one, to be disposed.</summary>
        public Output Take(MfObjects.Sample? room, out MfObjects.Sample? made)
        {
            made = null;
            using var me = Hold(this);
            using var into = Hold(room);
            var d = new OutputData { Sample = into.This };
            uint status = 0;
            var result = ((delegate* unmanaged<nint, uint, uint, OutputData*, uint*, int>)me[25])(me.This, 0, 1, &d, &status);
            if (d.Events != 0) Marshal.Release(d.Events);
            if (d.Sample != 0 && d.Sample != into.This) made = Own<MfObjects.Sample>(d.Sample);
            if (result >= 0) return Output.Sample;
            made?.Dispose(); made = null;
            return result == MfApi.NeedMoreInput ? Output.NeedMoreInput : result == MfApi.StreamChange ? Output.StreamChange : throw ComBase.Error(result, "IMFTransform::ProcessOutput");
        }
        /// <summary>MFT_OUTPUT_DATA_BUFFER.</summary>
        [StructLayout(LayoutKind.Sequential)] private struct OutputData { public uint Stream; public nint Sample; public uint Status; public nint Events; }
    }

    /// <summary>wmcodecdsp.h: Windows' own AAC encoder.</summary>
    public static Transform CreateAacEncoder() => ComBase.Create<Transform>(new Guid("93af0c51-2275-45d2-a35b-f2ba21caed00"));
}

/// <summary>strmif.h: ICodecAPI; the settings are in codecapi.h.</summary>
internal static unsafe class Strmif
{
    public static readonly Guid RateControl = new("1c0608e9-370c-4710-8a58-cb6181c42423"), MeanBitRate = new("f7222374-2144-4815-b550-a37f8e12ee52"), MaxBitRate = new("9651eae4-39b9-4ebf-85ef-d7f444ec7465"),
        KeyFrameDistance = new("95f31b26-95a4-41aa-9303-246a7fc6eef1"), BetweenFrames = new("8d390aac-dc5c-4200-b57f-814d04babab2"), LowLatency = new("9c27891a-ed7a-40e1-88e8-b22727a024ee");
    /// <summary>eAVEncCommonRateControlMode_PeakConstrainedVBR, for <see cref="RateControl"/>.</summary>
    public const uint PeakConstrained = 1;

    /// <summary>ICodecAPI, asked from a <see cref="MfTransform.Transform"/>.</summary>
    public sealed class CodecApi : ComObject, IComType
    {
        public static Guid Iid { get; } = new("901db4c7-31ce-41a2-85dc-8fa0bf41b8da");
        /// <summary>SetValue. Every encoder may refuse any setting: false, and it works without it.</summary>
        public bool TrySet(Guid setting, uint value) => TrySet(setting, new Variant { Type = 19 /* VT_UI4 */, Value = value });
        public bool TrySet(Guid setting, bool value) => TrySet(setting, new Variant { Type = 11 /* VT_BOOL */, Value = value ? 0xFFFFu : 0 });
        private bool TrySet(Guid setting, Variant value) { using var me = Hold(this); return ((delegate* unmanaged<nint, Guid*, Variant*, int>)me[9])(me.This, &setting, &value) >= 0; }
        /// <summary>VARIANT (oaidl.h) with a number.</summary>
        [StructLayout(LayoutKind.Sequential)] private struct Variant { public ushort Type, Reserved1, Reserved2, Reserved3; public ulong Value, Unused; }
    }
}

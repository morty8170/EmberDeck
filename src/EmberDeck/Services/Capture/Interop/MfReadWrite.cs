using System.Runtime.InteropServices;

namespace EmberDeck.Services.Capture.Interop;

/// <summary>mfreadwrite.h: writes and reads MP4 files.</summary>
internal static unsafe class MfReadWrite
{
    /// <summary>MFCreateSinkWriterFromURL. The ending of the name chooses the container, so it has to be ".mp4".</summary>
    public static SinkWriter CreateWriter(string path)
    {
        nint pointer = 0;
        ComBase.Check(MFCreateSinkWriterFromURL(path, 0, 0, &pointer), "MFCreateSinkWriterFromURL");
        return ComObject.Own<SinkWriter>(pointer);
    }
    /// <summary>MFCreateSourceReaderFromURL.</summary>
    public static SourceReader CreateReader(string path, MfObjects.Attributes? attributes = null)
    {
        using var with = ComObject.Hold(attributes);
        nint pointer = 0;
        ComBase.Check(MFCreateSourceReaderFromURL(path, with.This, &pointer), "MFCreateSourceReaderFromURL");
        return ComObject.Own<SourceReader>(pointer);
    }

    /// <summary>IMFSinkWriter. Without <see cref="Finish"/> the file has no index and cannot be played.</summary>
    public sealed class SinkWriter : ComObject, IComType
    {
        public static Guid Iid { get; } = new("3137f1cd-fe5e-4805-a5d8-fb477448cb3d");
        /// <summary>AddStream with SetInputMediaType of the same type: what comes in is written as it is, not encoded again.</summary>
        /// <returns>The number of the stream.</returns>
        public uint AddStream(MfObjects.MediaType type) => AddStream(type, type);
        /// <summary>AddStream with SetInputMediaType: the writer encodes from <paramref name="input"/> to <paramref name="output"/>.</summary>
        public uint AddStream(MfObjects.MediaType output, MfObjects.MediaType input)
        {
            using var me = Hold(this);
            using var into = Hold(output);
            using var from = Hold(input);
            uint stream = 0;
            ComBase.Check(((delegate* unmanaged<nint, nint, uint*, int>)me[3])(me.This, into.This, &stream), "IMFSinkWriter::AddStream");
            ComBase.Check(((delegate* unmanaged<nint, uint, nint, nint, int>)me[4])(me.This, stream, from.This, 0), "IMFSinkWriter::SetInputMediaType");
            return stream;
        }
        /// <summary>BeginWriting.</summary>
        public void Begin() { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, int>)me[5])(me.This), "IMFSinkWriter::BeginWriting"); }
        /// <summary>WriteSample. Samples of all streams in the order of their times.</summary>
        public void Write(uint stream, MfObjects.Sample sample)
        {
            using var me = Hold(this);
            using var with = Hold(sample);
            ComBase.Check(((delegate* unmanaged<nint, uint, nint, int>)me[6])(me.This, stream, with.This), "IMFSinkWriter::WriteSample");
        }
        /// <summary>SendStreamTick: this stream has nothing up to this time. Otherwise <see cref="Write"/> waits for it, without an end:
        /// the writer holds the other stream back so that both reach the file side by side.</summary>
        public void Skip(uint stream, long time) { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, uint, long, int>)me[7])(me.This, stream, time), "IMFSinkWriter::SendStreamTick"); }
        /// <summary>Finalize: writes the index and closes the file.</summary>
        public void Finish() { using var me = Hold(this); ComBase.Check(((delegate* unmanaged<nint, int>)me[11])(me.This), "IMFSinkWriter::Finalize"); }
    }

    /// <summary>IMFSourceReader.</summary>
    public sealed class SourceReader : ComObject, IComType
    {
        /// <summary>MF_SOURCE_READER_FIRST_VIDEO_STREAM, _FIRST_AUDIO_STREAM.</summary>
        public const uint Video = 0xFFFFFFFC, Audio = 0xFFFFFFFD;
        public static Guid Iid { get; } = new("70ae66f2-c809-4e4f-8915-bdcb406b7993");
        /// <summary>GetNativeMediaType: as it is in the file.</summary>
        public MfObjects.MediaType GetFileType(uint stream)
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint, uint, nint*, int>)me[5])(me.This, stream, 0, &pointer), "IMFSourceReader::GetNativeMediaType");
            return Own<MfObjects.MediaType>(pointer);
        }
        /// <summary>GetCurrentMediaType: as <see cref="Read"/> hands it out.</summary>
        public MfObjects.MediaType GetOutputType(uint stream)
        {
            using var me = Hold(this);
            nint pointer = 0;
            ComBase.Check(((delegate* unmanaged<nint, uint, nint*, int>)me[6])(me.This, stream, &pointer), "IMFSourceReader::GetCurrentMediaType");
            return Own<MfObjects.MediaType>(pointer);
        }
        /// <summary>SetCurrentMediaType: for example decoded as NV12 or PCM.</summary>
        public void SetOutputType(uint stream, MfObjects.MediaType type)
        {
            using var me = Hold(this);
            using var with = Hold(type);
            ComBase.Check(((delegate* unmanaged<nint, uint, nint, nint, int>)me[7])(me.This, stream, 0, with.This), "IMFSourceReader::SetCurrentMediaType");
        }
        /// <summary>ReadSample; null at the end of the stream.</summary>
        public MfObjects.Sample? Read(uint stream)
        {
            using var me = Hold(this);
            while (true)
            {
                uint actual, flags; long time; nint pointer = 0;
                ComBase.Check(((delegate* unmanaged<nint, uint, uint, uint*, uint*, long*, nint*, int>)me[9])(me.This, stream, 0, &actual, &flags, &time, &pointer), "IMFSourceReader::ReadSample");
                if (pointer != 0) return Own<MfObjects.Sample>(pointer);
                if ((flags & 1) != 0) throw new InvalidOperationException("The file cannot be read any further."); // MF_SOURCE_READERF_ERROR
                if ((flags & 2) != 0) return null; // MF_SOURCE_READERF_ENDOFSTREAM; otherwise a gap or a new type: go on
            }
        }
    }

    [DllImport("mfreadwrite.dll", ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateSinkWriterFromURL(string url, nint stream, nint attributes, nint* writer);
    [DllImport("mfreadwrite.dll", ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)] private static extern int MFCreateSourceReaderFromURL(string url, nint attributes, nint* reader);
}

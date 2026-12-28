using System.Buffers;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

namespace EmberDeck.Services.Remote;

/// <summary>
/// Photos and files from a phone or tablet: the commands <c>files.*</c> and the pieces of a file, <c>POST /api/upload</c>
/// (contract-upload; <see cref="RemoteUploads"/> knows what becomes of them, this file only speaks HTTP).
/// <para>A piece passes what every /api/* request passes (Host, Sec-Fetch-Site, exactly this page's Origin, POST), is exactly
/// <c>application/octet-stream</c> – with that type or an X-ED- header another site's page needs a preflight, which is
/// refused – and proves itself with its headers alone: MAC, rights, number, place. Only then the body is read, at most
/// <see cref="RemoteUploadKey.PieceSize"/> bytes within <see cref="PieceTime"/>. A refusal first reads and drops the body
/// within the usual limits, without a place and without looking at it, so the browser sees the word and not a broken
/// link.</para>
/// <para>A request only ever ends its own connection. A newer genuine request of the same upload cancels a token of the older
/// one (<see cref="RemotePieceReading.Cut"/>); ending the other's HttpContext would hit whatever comes next on that
/// connection, because Kestrel uses it again.</para>
/// </summary>
public sealed partial class RemoteServer
{
    /// <summary>The address of the pieces.</summary>
    public const string UploadPath = "/api/upload";
    private const string PieceType = "application/octet-stream";

    /// <summary>What devices send; null: this EmberDeck takes no files (the commands and the address do not exist).</summary>
    internal RemoteUploads? Uploads { get; init; }

    /// <summary>A piece's body arrives within this time (tests shorten it).</summary>
    internal TimeSpan PieceTime { get; set; } = TimeSpan.FromSeconds(30);

    /// <summary>One <c>files.*</c> command of a device whose rights were just read. It works on a drive, so it runs away from
    /// the interface's thread. Never throws.</summary>
    private static async Task FilesAsync(RemoteUploads uploads, RemoteSession session, string? id, string method, string a)
    {
        try { session.Respond(id, await uploads.RunAsync(session, method, a).ConfigureAwait(false), null); }
        catch (Exception ex)
        {
            if (ex is not (RemoteRefused or InvalidDataException)) Log.Error("remote-command", ex, method);
            session.Respond(id, null, CommandErrors.Describe(ex, method));
        }
    }

    /// <summary>/api/upload (POST, Host, Sec-Fetch-Site and Origin checked by the caller): one piece.</summary>
    private async Task UploadAsync(HttpContext context, RemoteUploads uploads, RemoteBinding binding)
    {
        var request = context.Request;
        if (!string.Equals(request.ContentType, PieceType, StringComparison.OrdinalIgnoreCase)) { Status(context.Response, StatusCodes.Status415UnsupportedMediaType); return; }
        var (upload, mac) = (One(request, "X-ED-Upload"), One(request, "X-ED-Mac"));
        var head = RemotePieceHead.Read(One(request, "X-ED-Offset"), One(request, "X-ED-Try"), One(request, "X-ED-Sum"));
        RemotePieceAnswer? wrong = head == null || !RemoteCrypto.TryFromB64Url(upload, RemoteUploadKey.IdBytes, out _) || !RemoteCrypto.TryFromB64Url(mac, 32, out _) ? new(400, "header")
            : request.ContentLength switch { null => new(411, "length"), 0 => new(400, "length"), > RemoteUploadKey.PieceSize => new(413, "length"), _ => null };
        if (wrong is { } refused) { await AnswerPieceAsync(context, refused, binding).ConfigureAwait(false); return; }

        var length = (int)request.ContentLength!.Value;
        var (answer, reading) = await uploads.AdmitAsync(upload!, head!, mac!, length).ConfigureAwait(false);
        if (reading == null) { await AnswerPieceAsync(context, answer, binding).ConfigureAwait(false); return; }

        var buffer = ArrayPool<byte>.Shared.Rent(length);
        try
        {
            RemotePieceAnswer? done = null;
            var arrived = 0;
            try { arrived = await ReadPieceAsync(context, buffer.AsMemory(0, length), reading.Cut).ConfigureAwait(false) ? length : 0; }
            // Whatever came of the body, the reading place goes back.
            finally { done = await uploads.StoreAsync(reading, buffer.AsMemory(0, arrived)).ConfigureAwait(false); }
            if (done is { } stored) await AnswerPieceAsync(context, stored, binding).ConfigureAwait(false);
            else context.Abort();
        }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
    }

    /// <summary>The value of a header that is there exactly once.</summary>
    private static string? One(HttpRequest request, string name) => request.Headers[name] is { Count: 1 } values ? values[0] : null;

    /// <summary>Fills <paramref name="buffer"/> with the body; false when it is too slow, cut by a newer request, or the link is
    /// gone.</summary>
    private async Task<bool> ReadPieceAsync(HttpContext context, Memory<byte> buffer, CancellationToken cut)
    {
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = RemoteUploadKey.PieceSize;
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted, cut);
        timeout.CancelAfter(PieceTime);
        try
        {
            for (var count = 0; count < buffer.Length;)
            {
                var read = await context.Request.Body.ReadAsync(buffer[count..], timeout.Token).ConfigureAwait(false);
                if (read == 0) return false;
                count += read;
            }
            return true;
        }
        catch (Exception ex) when (ex is BadHttpRequestException or OperationCanceledException or IOException) { return false; }
    }

    /// <summary>The answer to a piece. Before a refusal the rest of the body is read and dropped (at most a piece, within
    /// <see cref="HeaderTimeout"/>); a body that does not end by then takes the connection with it. Wrong MACs are counted
    /// like those of commands.</summary>
    private async Task AnswerPieceAsync(HttpContext context, RemotePieceAnswer answer, RemoteBinding binding)
    {
        var response = context.Response;
        if (answer.Word == "mac") NoteRefusal(RemoteRefusalCodes.Mac, RemoteRouteClasses.Api, binding);
        if (answer.Status == StatusCodes.Status413PayloadTooLarge) response.Headers.Connection = "close";
        else if (answer.Status != StatusCodes.Status200OK && !await DropPieceAsync(context).ConfigureAwait(false)) { context.Abort(); return; }
        if (answer is { Word: null, Next: null }) { Status(response, answer.Status); return; }
        var body = new JsonObject();
        if (answer.Word != null) body["error"] = answer.Word;
        if (answer.Next != null) body["next"] = answer.Next;
        await JsonAsync(response, answer.Status, body).ConfigureAwait(false);
    }

    /// <summary>Reads and forgets what is left of a refused body. False: too slow, or the link is gone.</summary>
    private static async Task<bool> DropPieceAsync(HttpContext context)
    {
        if (context.Features.Get<IHttpMaxRequestBodySizeFeature>() is { IsReadOnly: false } limit) limit.MaxRequestBodySize = RemoteUploadKey.PieceSize;
        var buffer = ArrayPool<byte>.Shared.Rent(16384);
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
            timeout.CancelAfter(HeaderTimeout);
            while (await context.Request.Body.ReadAsync(buffer, timeout.Token).ConfigureAwait(false) > 0) { }
            return true;
        }
        catch (BadHttpRequestException)
        {
            // Without a stated length and too long, or broken: the answer still goes out, the connection does not stay.
            context.Response.Headers.Connection = "close";
            return true;
        }
        catch (Exception ex) when (ex is OperationCanceledException or IOException) { return false; }
        finally { ArrayPool<byte>.Shared.Return(buffer); }
    }
}

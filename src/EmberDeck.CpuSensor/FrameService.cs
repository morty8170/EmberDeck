using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;

namespace EmberDeck.Services;

/// <summary>
/// Frames per second for the EmberDeck app (FpsProtocol over a local pipe). As LocalSystem the service may record
/// the graphics ETW events, so signed-in users need neither admin rights nor the "Performance Log Users" group.
/// The ETW session runs only while the app asks for frames (it stops after 60 s without a request). Signed-in users
/// may send one small request per connection; they cannot create pipe instances, and network access is denied.
/// </summary>
internal sealed class FrameService : IDisposable
{
    private const string SessionName = "EmberDeck-FPS-Service";
    private readonly object _gate = new();
    private readonly System.Threading.Timer _idle;
    private FrameCapture? _capture;
    private DateTime _lastRequest, _failedAt;
    private readonly TemperatureDemand? _temperature;

    /// <param name="temperature">Requests of the app keep the CPU temperature published (null: frames only).</param>
    public FrameService(TemperatureDemand? temperature = null)
    {
        _temperature = temperature;
        _idle = new System.Threading.Timer(_ => StopIfIdle(), null, 15_000, 15_000);
    }

    public async Task ServeAsync(CancellationToken stop)
    {
        // As in the app: the first instance refuses a name someone else holds, the next instance exists before the
        // connected one is handed off, and FirstPipeInstance is used again whenever there may be none.
        NamedPipeServerStream? next = null;
        var first = true;
        while (!stop.IsCancellationRequested)
        {
            NamedPipeServerStream pipe;
            if (next != null) { pipe = next; next = null; }
            else
            {
                try { pipe = Create(first); }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                {
                    first = true;
                    try { await Task.Delay(TimeSpan.FromSeconds(30), stop); } catch (OperationCanceledException) { break; }
                    continue;
                }
            }
            first = false;
            try { await pipe.WaitForConnectionAsync(stop); }
            catch (OperationCanceledException) { pipe.Dispose(); break; }
            catch (IOException) { pipe.Dispose(); first = true; continue; }
            try { next = Create(false); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { first = true; }
            _ = HandleAsync(pipe, stop);
        }
        next?.Dispose();
    }

    internal static PipeSecurity Security()
    {
        var security = new PipeSecurity();
        var system = new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null);
        security.SetOwner(system);
        security.AddAccessRule(new PipeAccessRule(system, PipeAccessRights.FullControl, AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.BuiltinAdministratorsSid, null), PipeAccessRights.FullControl, AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.AuthenticatedUserSid, null), PipeAccessRights.ReadWrite, AccessControlType.Allow));
        security.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null), PipeAccessRights.FullControl, AccessControlType.Deny));
        return security;
    }

    private static NamedPipeServerStream Create(bool first) =>
        NamedPipeServerStreamAcl.Create(FpsProtocol.PipeName, PipeDirection.InOut, 4, PipeTransmissionMode.Byte,
            PipeOptions.Asynchronous | (first ? PipeOptions.FirstPipeInstance : PipeOptions.None), 0, 0, Security());

    private async Task HandleAsync(NamedPipeServerStream pipe, CancellationToken stop)
    {
        await using (pipe)
        {
            try
            {
                using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 1024, true);
                var line = await ReadLineAsync(reader, FpsProtocol.MaxRequest, stop).WaitAsync(TimeSpan.FromSeconds(2), stop);
                if (FpsProtocol.IsTemperatureRequest(line) && _temperature != null)
                {
                    // Answer once a current value is in the registry, at the latest after a second.
                    try { await _temperature.Ask().WaitAsync(TimeSpan.FromSeconds(1), stop); } catch (System.TimeoutException) { /* no new value yet: the app reads what is there */ }
                    await using var answer = new StreamWriter(pipe, new UTF8Encoding(false), 256, true) { AutoFlush = true };
                    await answer.WriteLineAsync(FpsProtocol.TemperatureAnswer.AsMemory(), stop);
                    return;
                }
                var pids = FpsProtocol.ParseRequest(line);
                if (pids == null) return;
                // Each account sees only processes of its own Windows session (no game list of another signed-in user).
                var session = ClientSession(pipe);
                pids = OwnSession(pids, session, SessionOf);
                // Frames are asked by a running app, which also shows the temperature.
                _ = _temperature?.Ask();
                var capture = await CaptureAsync();
                var running = capture?.Running == true;
                var response = FpsProtocol.Response(running, running ? OwnSession(capture!.Presenting, session, SessionOf) : new Dictionary<int, int>(), running ? capture!.Measure(pids) : null);
                await using var writer = new StreamWriter(pipe, new UTF8Encoding(false), 8192, true) { AutoFlush = true };
                await writer.WriteLineAsync(response.AsMemory(), stop);
            }
            catch (Exception ex) when (ex is IOException or System.TimeoutException or OperationCanceledException or ObjectDisposedException) { /* the app went away, was too slow or the service stops: it simply asks again (the service has no log) */ }
        }
    }

    /// <summary>The Windows session of the program at the other end of the pipe, or null if it cannot be read.</summary>
    private static uint? ClientSession(NamedPipeServerStream pipe) =>
        GetNamedPipeClientProcessId(pipe.SafePipeHandle, out var pid) && ProcessIdToSessionId(pid, out var session) ? session : null;

    private static uint? SessionOf(int pid) => ProcessIdToSessionId((uint)pid, out var session) ? session : null;

    /// <summary>Only the processes of the client's session; nothing when the client's session is unknown.</summary>
    internal static int[] OwnSession(int[] pids, uint? session, Func<int, uint?> sessionOf) =>
        session == null ? [] : [.. pids.Where(pid => sessionOf(pid) == session)];

    /// <inheritdoc cref="OwnSession(int[], uint?, Func{int, uint?})"/>
    internal static IReadOnlyDictionary<int, int> OwnSession(IReadOnlyDictionary<int, int> presenting, uint? session, Func<int, uint?> sessionOf) =>
        session == null ? new Dictionary<int, int>() : presenting.Where(p => sessionOf(p.Key) == session).ToDictionary(p => p.Key, p => p.Value);

    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    [return: System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.Bool)]
    private static extern bool GetNamedPipeClientProcessId(Microsoft.Win32.SafeHandles.SafePipeHandle pipe, out uint processId);
    [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
    [return: System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.Bool)]
    private static extern bool ProcessIdToSessionId(uint processId, out uint sessionId);

    /// <summary>One line of at most <paramref name="max"/> characters; null for longer input or a closed pipe.</summary>
    internal static async Task<string?> ReadLineAsync(TextReader reader, int max, CancellationToken stop)
    {
        var buffer = new char[1];
        var line = new StringBuilder();
        while (line.Length <= max)
        {
            if (await reader.ReadAsync(buffer.AsMemory(), stop) == 0) return null;
            if (buffer[0] == '\n') return line.ToString().TrimEnd('\r');
            line.Append(buffer[0]);
        }
        return null;
    }

    private async Task<FrameCapture?> CaptureAsync()
    {
        FrameCapture? capture;
        lock (_gate)
        {
            _lastRequest = DateTime.UtcNow;
            if (_capture != null && !_capture.Running && (_capture.Denied || _capture.Error != null)) { _capture.Dispose(); _capture = null; _failedAt = DateTime.UtcNow; }
            // After a failure, try again at most once a minute.
            if (_capture == null && DateTime.UtcNow - _failedAt > TimeSpan.FromMinutes(1)) _capture = new FrameCapture(SessionName);
            capture = _capture;
        }
        // A new session needs a moment before events arrive.
        for (var i = 0; i < 15 && capture is { Running: false, Denied: false, Error: null }; i++) await Task.Delay(100);
        return capture;
    }

    private void StopIfIdle()
    {
        lock (_gate)
        {
            if (_capture != null && DateTime.UtcNow - _lastRequest > TimeSpan.FromSeconds(60)) { _capture.Dispose(); _capture = null; }
        }
    }

    public void Dispose()
    {
        _idle.Dispose();
        lock (_gate) { _capture?.Dispose(); _capture = null; }
    }
}

/// <summary>
/// Whether the app wants the CPU temperature. The service used to write it to the registry every 2 s around the
/// clock (43 200 writes a day, also without the app); now it measures and writes only for
/// <see cref="CpuSample.PublishFor"/> after the last request and otherwise waits for the next one.
/// </summary>
internal sealed class TemperatureDemand(Func<DateTime>? clock = null)
{
    private readonly Func<DateTime> _now = clock ?? (() => DateTime.UtcNow);
    private readonly object _gate = new();
    private readonly SemaphoreSlim _wake = new(0, 1);
    private DateTime _last;
    private TaskCompletionSource _published = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public bool Wanted { get { lock (_gate) return CpuSample.Publishing(_last, _now()); } }

    /// <summary>The app asked. Completes at once while values are being published (the last one is at most a few
    /// seconds old), otherwise with the next published value.</summary>
    public Task Ask()
    {
        lock (_gate)
        {
            var publishing = CpuSample.Publishing(_last, _now());
            _last = _now();
            if (publishing) return Task.CompletedTask;
            if (_wake.CurrentCount == 0) _wake.Release();
            return _published.Task;
        }
    }

    /// <summary>A value was written: answers the requests waiting for it.</summary>
    public void Published()
    {
        TaskCompletionSource done;
        lock (_gate) { done = _published; _published = new(TaskCreationOptions.RunContinuationsAsynchronously); }
        done.TrySetResult();
    }

    /// <summary>Waits until the app asks again (the sampling loop sleeps here instead of polling).</summary>
    public Task WaitAsync(CancellationToken stop) => _wake.WaitAsync(stop);
}

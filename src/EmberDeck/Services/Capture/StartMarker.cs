namespace EmberDeck.Services.Capture;

/// <summary>capture.starting in the data folder. A crash inside a graphics driver cannot be caught and takes EmberDeck down with
/// it. The file stands while an encoder is tried or started, until its first picture or any orderly end. Whoever finds it at
/// EmberDeck's next start knows what happened, and clips stay off until the person tries again: otherwise EmberDeck would
/// crash at every start.</summary>
internal sealed class StartMarker(string? path = null)
{
    private readonly string _path = path ?? AppPaths.FilePath("capture.starting");
    private readonly Lock _gate = new();
    private int _starts;
    private bool _closed;

    /// <summary>Once at EmberDeck's start, before anything may begin.</summary>
    /// <returns>True: the last start of clips took EmberDeck down.</returns>
    public bool Recover(CaptureConfig config)
    {
        if (!File.Exists(_path)) return false;
        // The file goes only when the note is written, so that the next start knows as well.
        if (config.Update(c => c with { Crashed = true })) Remove();
        return true;
    }

    /// <summary>Before an encoder is tried or started. Disposing says that it went well, or at least ended in order.</summary>
    /// <exception cref="CaptureException">The file cannot be written. Then nothing may start: a crash would come back every time.</exception>
    public IDisposable Begin()
    {
        lock (_gate)
        {
            if (_closed) throw new CaptureException(CaptureError.Failed);
            if (_starts == 0)
                try
                {
                    // Past Windows' cache: a driver can take the whole PC down.
                    using var file = new FileStream(_path, FileMode.Create, FileAccess.Write, FileShare.Read, 1, FileOptions.WriteThrough);
                    file.Write("EmberDeck"u8);
                    file.Flush(true);
                }
                catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { throw new CaptureException(CaptureError.Failed, ex); }
            _starts++;
        }
        return new Start(this);
    }
    /// <summary>EmberDeck ends in order: a start that is still on its way is no crash, and nothing may begin any more.</summary>
    public void Close()
    {
        lock (_gate) { if (_closed) return; _closed = true; if (_starts > 0) Remove(); }
    }
    private void End() { lock (_gate) if (--_starts == 0 && !_closed) Remove(); }
    private void Remove()
    {
        try { File.Delete(_path); }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("capture-marker", ex); }
    }
    private sealed class Start(StartMarker marker) : IDisposable
    {
        private int _ended;
        public void Dispose() { if (Interlocked.Exchange(ref _ended, 1) == 0) marker.End(); }
    }
}

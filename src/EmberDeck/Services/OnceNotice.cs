namespace EmberDeck.Services;

/// <summary>A notice shown once per data folder: a marker file remembers it across starts and updates. A marker that
/// cannot be written (locked, no rights) still keeps the notice to once in this run.</summary>
public sealed class OnceNotice(string path)
{
    private bool _taken;

    /// <summary>True the first time ever (then the notice is shown), false afterwards.</summary>
    public bool Take()
    {
        if (_taken) return false;
        _taken = true;
        try
        {
            if (File.Exists(path)) return false;
            AtomicFile.WriteAllText(path, "shown\n");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Warn("notice-once", ex); }
        return true;
    }
}

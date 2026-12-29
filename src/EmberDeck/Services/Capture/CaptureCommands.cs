namespace EmberDeck.Services.Capture;

/// <summary>What the interface may ask of captures ("capture.…"). Ids and fixed words only: no command takes or gives a path, the
/// folder comes only from Windows' own dialog, and a field nobody knows is refused. A copy that a program drives shows no dialog, opens
/// nothing and takes no key from Windows.</summary>
/// <param name="pick">Windows' dialog for a folder (dashboard's thread); null when cancelled.</param>
/// <param name="register">Takes the keys from Windows and says what became of each (dashboard's thread).</param>
/// <param name="changed">After every change of the choices, which have no event of their own: what is needed is counted again and the
/// state goes out (dashboard's thread).</param>
internal sealed class CaptureCommands(CaptureService service, CaptureLibrary library, CaptureConfig config, CaptureFiles files, ICaptureWorld world, ICaptureShell shell,
    Func<string?> pick, Func<CaptureHotkeys, CaptureHotkeyStatus> register, Action changed)
{
    private CaptureHotkeyStatus _status = new();

    /// <summary>"capture.shot": answers at once, the state says the rest.</summary>
    public object Shot(JsonNode args)
    {
        Only(args, "key");
        var key = Arg.OptStr(args, "key");
        if (key != null && !(CaptureNeeds.IsKey(key) && key.StartsWith("screen:", StringComparison.Ordinal))) throw Arg.Invalid("key");
        service.ShotAsync(key, CaptureOrigin.Card).Forget("capture");
        return true;
    }
    /// <summary>"capture.area": lets the person choose an area or a window at the PC. Answers at once, the state says the rest.</summary>
    public object Area(JsonNode args) { Only(args); service.AreaAsync().Forget("capture"); return true; }
    /// <summary>"capture.cancel": ends that.</summary>
    public object Cancel(JsonNode args) { Only(args); service.Cancel(); return true; }

    /// <summary>"capture.clip": the seconds until now, by default the longest that are kept. Answers at once, the state says the rest.</summary>
    public object Clip(JsonNode args)
    {
        Only(args, "seconds");
        int? seconds = args["seconds"] == null ? null : Arg.Int(args, "seconds", 0);
        if (seconds is { } asked && !CaptureNeeds.IsLength(asked)) throw Arg.Invalid("seconds");
        service.ClipAsync(seconds, CaptureOrigin.Card).Forget("capture");
        return true;
    }

    /// <summary>"capture.read": how these keys stand, as a phone or tablet is told, for the picture of one in the window
    /// "Handy &amp; Tablet". A device itself never gets here (RemoteCommands.Capture.cs).</summary>
    public object Read(JsonNode args)
    {
        Only(args, "keys", "games");
        return CaptureForDevices.Read(service.State(), CaptureForDevices.Keys(new JsonObject { ["captureKeys"] = args["keys"]?.DeepClone() }), Arg.Flag(args, "games"), locked: false, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
    }

    /// <summary>"capture.replay": whether the last seconds are kept. Only the person at the PC gets here: it is their answer.</summary>
    public async Task<object> ReplayAsync(JsonNode args)
    {
        Only(args, "mode");
        var word = Arg.Str(args, "mode");
        CaptureMode? mode = word == "last" ? null : CaptureWords.Read<CaptureMode>(word) ?? throw Arg.Invalid("mode");
        var kept = await Task.Run(() => service.SetMode(mode));
        changed();
        return kept ? true : throw NotKept();
    }

    /// <summary>"capture.retry".</summary>
    public Task<bool> RetryAsync() => service.RetryAsync();
    /// <summary>"capture.discard": what waits is not wanted.</summary>
    public object Discard(JsonNode args) { Only(args); service.Discard(); return true; }

    /// <summary>"capture.list".</summary>
    public async Task<object> ListAsync() => new { items = await Task.Run(library.List) };
    /// <summary>"capture.open".</summary>
    public async Task<object> OpenAsync(JsonNode args)
    {
        Only(args, "id", "how");
        var (id, folder) = (Arg.Str(args, "id"), Arg.Str(args, "how") switch { "open" => false, "folder" => true, _ => throw Arg.Invalid("how") });
        await Task.Run(() => library.Open(id, folder));
        return true;
    }
    /// <summary>"capture.copy".</summary>
    public async Task<bool> CopyAsync(JsonNode args)
    {
        Only(args, "id");
        var id = Arg.Str(args, "id");
        return await Task.Run(() => library.Copy(id));
    }
    /// <summary>"capture.delete".</summary>
    public async Task<bool> DeleteAsync(JsonNode args)
    {
        Only(args, "id", "permanent");
        var (id, permanent) = (Arg.Str(args, "id"), Arg.Flag(args, "permanent"));
        return await Task.Run(() => library.Delete(id, permanent));
    }

    /* ---------------- settings ---------------- */

    /// <summary>"capture.settings".</summary>
    public CaptureSettings Settings() => service.Settings(_status);

    /// <summary>"capture.configure": whether a picture is copied right away, quality, sound and screen of clips, the two keys and how much
    /// the one for clips saves (null: everything that is kept). What is not named stays. Whether seconds are kept is no setting beside others: that has a command of its own.</summary>
    public async Task<CaptureSettings> ConfigureAsync(JsonNode args)
    {
        Only(args, "copy", "clipScreen", "quality", "sound", "hotkeys", "clipLength");
        var now = config.Current;
        var (copy, sound) = (args["copy"] == null ? now.Copy : Arg.Bool(args, "copy"), args["sound"] == null ? now.Sound : Arg.Bool(args, "sound"));
        var quality = args["quality"] == null ? now.Quality : CaptureWords.Read<CaptureQuality>(Arg.Str(args, "quality")) ?? throw Arg.Invalid("quality");
        var screen = args["clipScreen"] == null ? now.ClipScreen : Arg.Str(args, "clipScreen");
        if (screen != "auto" && !now.Screens.ContainsKey(screen)) throw Arg.Invalid("clipScreen");
        int? length = !args.AsObject().ContainsKey("clipLength") ? now.ClipLength : args["clipLength"] == null ? null : Arg.Int(args, "clipLength", 0);
        if (length is { } asked && !CaptureNeeds.IsLength(asked)) throw Arg.Invalid("clipLength");
        var keys = now.Hotkeys;
        var wanted = args["hotkeys"];
        if (wanted != null)
        {
            Only(wanted, "shot", "clip");
            string? Key(string name, string? before)
            {
                if (!wanted.AsObject().ContainsKey(name)) return before;
                var key = Arg.OptStr(wanted, name);
                return key == null || HotkeyService.TryParse(key, out _, out _) ? key : throw Arg.Invalid(name);
            }
            keys = new CaptureHotkeys(Key("shot", keys.Shot), Key("clip", keys.Clip));
            if (world.TestCopy) throw new CaptureException(CaptureError.Failed);
        }
        var kept = await Task.Run(() => config.Update(c => c with { Copy = copy, Sound = sound, Quality = quality, ClipScreen = screen, Hotkeys = keys, ClipLength = length }));
        if (wanted != null) RegisterKeys();
        changed();
        return kept ? Settings() : throw NotKept();
    }

    /// <summary>At the start and after a change: takes the keys from Windows.</summary>
    public void RegisterKeys() { if (!world.TestCopy) _status = register(config.Current.Hotkeys); }

    /// <summary>"capture.screen": the key of a connected screen for a card. The state goes out at once, or the card would not know its
    /// new key until the profile is saved.</summary>
    public async Task<object> ScreenAsync(JsonNode args)
    {
        Only(args, "monitorId");
        var id = Arg.Str(args, "monitorId");
        var monitors = world.Monitors;
        var screen = monitors.FirstOrDefault(m => m.Id == id) ?? throw Arg.Invalid("monitorId");
        var key = await Task.Run(() => config.ScreenKey(screen, monitors, DateTimeOffset.UtcNow));
        changed();
        return new { key };
    }

    /// <summary>"capture.folder": asks for another folder and tries it, or goes back to Windows' own. What waits is saved there at once.
    /// Null: cancelled. Files that exist stay where they are.</summary>
    /// <exception cref="InvalidDataException">Nobody can save there; the folder of before stays. The message is one for the interface.</exception>
    public async Task<CaptureSettings?> FolderAsync(JsonNode args)
    {
        Only(args, "kind", "reset");
        var (kind, folder) = (Kind(args), (string?)null);
        if (!Arg.Flag(args, "reset"))
        {
            if (world.TestCopy) throw new CaptureException(CaptureError.Failed);
            if (pick() is not { } chosen) return null;
            try { await Task.Run(() => files.Test(chosen)); }
            catch (CaptureException ex) { throw new InvalidDataException(FolderProblem(ex.Error), ex); }
            folder = chosen;
        }
        var kept = await Task.Run(() => config.Update(c => kind == CaptureKind.Clip ? c with { ClipFolder = folder } : c with { ShotFolder = folder }));
        changed();
        await service.RetryAsync();
        return kept ? Settings() : throw NotKept();
    }
    internal static string FolderProblem(CaptureError error) => error switch
    {
        CaptureError.Refused => "Windows lässt EmberDeck hier nicht speichern. Nimm einen anderen Ordner oder erlaube EmberDeck in der Windows-Sicherheit.",
        CaptureError.Full => "Das Laufwerk ist voll.",
        CaptureError.Gone => "Dieser Ordner ist nicht erreichbar. Nimm einen anderen.",
        _ => "In diesem Ordner hat das Speichern nicht geklappt. Nimm einen anderen.",
    };

    /// <summary>"capture.openFolder": in Explorer. Only EmberDeck's own is made when it is not there yet.</summary>
    public async Task<object> OpenFolderAsync(JsonNode args)
    {
        Only(args, "kind");
        var kind = Kind(args);
        if (world.TestCopy) throw new CaptureException(CaptureError.Failed);
        var own = kind == CaptureKind.Clip ? config.Current.ClipFolder : config.Current.ShotFolder;
        await Task.Run(() =>
        {
            var folder = files.Folder(kind, own);
            if (own == null) CaptureFiles.Creating(() => Directory.CreateDirectory(folder));
            else if (!Directory.Exists(folder)) throw new CaptureException(CaptureError.Gone);
            shell.OpenFolder(folder);
        });
        return true;
    }

    private static CaptureKind Kind(JsonNode args) => Arg.Str(args, "kind") switch { "shot" => CaptureKind.Shot, "clip" => CaptureKind.Clip, _ => throw Arg.Invalid("kind") };
    private static InvalidDataException NotKept() => new("Das gilt nur bis zum nächsten Start: EmberDeck konnte die Einstellung nicht speichern.");
    private static void Only(JsonNode args, params ReadOnlySpan<string> known)
    {
        if (args is not JsonObject fields) throw Arg.Invalid("args");
        foreach (var (name, _) in fields) if (!known.Contains(name)) throw Arg.Invalid(name);
    }
}

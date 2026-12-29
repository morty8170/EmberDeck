using System.Diagnostics;

namespace EmberDeck.Services.Steps;

/// <summary>Switching HDR for the step "hdr" (<see cref="StepHdr"/>). A monitor is its id as saved, or "all"; a value is "on",
/// "off" or "toggle".</summary>
public interface IStepHdr
{
    /// <summary>Throws why it cannot be done (a host text). Reads only.</summary>
    Task CheckAsync(string monitor, string value);
    /// <param name="still">Asked right before Windows gets each switch, on any thread: throws when it must not happen any more.</param>
    /// <param name="cancel">Ends the wait for the screens; what has not reached Windows by then is not switched.</param>
    Task SetAsync(string monitor, string value, Action still, CancellationToken cancel);
}

/// <summary>Taking a screenshot or saving the last seconds for the step "capture" (<see cref="Capture.CaptureStep"/>).</summary>
public interface IStepCapture
{
    /// <summary>Why it cannot be done (a host text), or null. Reads only.</summary>
    /// <param name="origin">A device does not learn from it whether a game runs.</param>
    string? Unavailable(string target, StepOrigin origin);
    /// <param name="what">"screenshot" or "replay".</param>
    /// <param name="origin">From a device the PC's clipboard stays as it is.</param>
    /// <param name="cancel">Ends the wait for the file.</param>
    /// <param name="screen">"screen:main" or "screen:" and 16 hex; null: the screen the person works on.</param>
    /// <param name="seconds">How many of the last seconds; null: all that are kept.</param>
    Task CaptureAsync(string what, string? screen, int? seconds, StepOrigin origin, CancellationToken cancel);
}

/// <summary>Where there are no captures: said before anything runs.</summary>
public sealed class StepNotThereYet : IStepCapture
{
    public string? Unavailable(string target, StepOrigin origin) => StepTable.NotThereYet;
    public Task CaptureAsync(string what, string? screen, int? seconds, StepOrigin origin, CancellationToken cancel) => throw new InvalidOperationException(StepTable.NotThereYet);
}

/// <summary>Every way a step reaches the rest of the host or Windows (MainWindow.Steps.cs; recorded in the tests).</summary>
internal sealed class StepServices
{
    /// <summary>A command of the host's own table, by a name written in <see cref="StepActions"/>.</summary>
    public required Func<string, JsonObject, Task<JsonNode?>> Host { get; init; }
    /// <summary>The host's state right now (StatePublisher.Snapshot).</summary>
    public required Func<JsonObject> State { get; init; }
    public required Func<JsonNode?> Profile { get; init; }
    /// <summary>The audio devices, read now.</summary>
    public required Func<Task<JsonNode>> Audio { get; init; }
    public required Func<JsonNode, Task<AudioProfile.Result>> AudioProfile { get; init; }
    public required Func<string, Task> Keys { get; init; }
    public required Func<string, Task> Type { get; init; }
    public required Action<ProcessStartInfo> Start { get; init; }
    public required Func<string, StepOrigin, Task> Game { get; init; }
    public required Func<string, bool, Task> HaTurn { get; init; }
    /// <summary>Asks the panel, which owns its view, for one of its keyboard shortcut actions (hotkeyActions.ts).</summary>
    public required Action<string> Panel { get; init; }
    /// <summary>Asks the panel for a theme by its id (the profile is saved there).</summary>
    public required Action<string> Theme { get; init; }
    /// <summary>Whether Windows has an app with this id for the person now.</summary>
    public required Func<string, Task<bool>> PackageInstalled { get; init; }
    /// <summary>Throws the reason a game cannot start (not in the library, nothing to start; from a device also one that would
    /// ask on the PC first). Starts and asks nothing.</summary>
    public required Func<string, StepOrigin, Task> GameReady { get; init; }
    /// <summary>A game's title, or null when it is not in the library (as <see cref="GameReady"/> has just read it).</summary>
    public required Func<string, string?> GameTitle { get; init; }
    /// <summary>Why a Home Assistant device cannot be switched now (not connected, not there), or null.</summary>
    public required Func<string, string?> HaProblem { get; init; }
    /// <summary>Why nothing works with "spotify", "discord", "claude" or "codex" (not set up, not installed), or null.</summary>
    public required Func<string, string?> NotSetUp { get; init; }
    /// <summary>Whether the OLED cover is on right now; the state only learns it with its next update, up to two seconds
    /// later.</summary>
    public required Func<bool> OledActive { get; init; }
    public required IStepHdr Hdr { get; init; }
    public IStepCapture Capture { get; init; } = new StepNotThereYet();
}

/// <summary>What each kind of <see cref="StepTable"/> does: the host command that does the same from its widget, with
/// arguments built here, or a start through Windows.</summary>
internal sealed class StepActions(StepServices host) : IStepActions
{
    private static readonly string Explorer = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
    private const string NoTimer = "Dafür braucht es ein Timer-Widget auf dem Dashboard.";
    /// <summary>The emergency key of the OLED cover when no tile saved one: "O" (hotkeyActions.ts).</summary>
    private const int DefaultOledKey = 79;

    /// <summary>The pages of the Windows settings by the target's name; never an address from the profile.</summary>
    private static readonly Dictionary<string, string> Pages = new(StringComparer.Ordinal)
    {
        ["sound"] = "sound", ["mixer"] = "apps-volume", ["display"] = "display", ["nightlight"] = "nightlight", ["bluetooth"] = "bluetooth",
        ["wifi"] = "network-wifi", ["network"] = "network-status", ["vpn"] = "network-vpn", ["notifications"] = "notifications", ["power"] = "powersleep",
        ["storage"] = "storagesense", ["update"] = "windowsupdate", ["apps"] = "appsfeatures", ["defaultapps"] = "defaultapps", ["startup"] = "startupapps",
        ["background"] = "personalization-background", ["colors"] = "personalization-colors", ["mouse"] = "mousetouchpad", ["printers"] = "printers",
        ["gamemode"] = "gaming-gamemode", ["microphone"] = "privacy-microphone", ["camera"] = "privacy-webcam",
    };

    private static ProcessStartInfo Tool(string target) => target switch
    {
        "taskmgr" => new(Path.Combine(Environment.SystemDirectory, "Taskmgr.exe")) { UseShellExecute = true },
        "calculator" => new(Path.Combine(Environment.SystemDirectory, "calc.exe")) { UseShellExecute = true },
        "control" => new(Path.Combine(Environment.SystemDirectory, "control.exe")) { UseShellExecute = true },
        "explorer" => new(Explorer) { UseShellExecute = true },
        "downloads" => new(Explorer, "shell:Downloads") { UseShellExecute = true },
        "recyclebin" => new(Explorer, "shell:RecycleBinFolder") { UseShellExecute = true },
        _ => throw new InvalidDataException(StepTable.Unknown),
    };

    public string? NameOf(string kind, string target) => kind == "game" ? host.GameTitle(target) : StepNames.Of(kind, target, host.Profile(), host.State());

    public async Task CheckAsync(Step step, StepOrigin origin)
    {
        switch (step.Kind)
        {
            case "app" or "script":
                LauncherService.RequireStartable(step.Kind, step.Target);
                if (step.WorkingDirectory is { } folder) LauncherService.RequireDrivePath(folder, "Startordner");
                // Not a FileNotFoundException: CommandErrors words that one in general, because it can come from Windows.
                if (!File.Exists(step.Target)) throw new InvalidOperationException("Programm oder Skript nicht gefunden. Bitte im Shortcut den vollständigen Pfad neu wählen.");
                break;
            case "file":
                LauncherService.RequireDrivePath(step.Target, "Datei");
                if (!File.Exists(step.Target)) throw new InvalidOperationException("Datei nicht gefunden. Bitte im Shortcut neu wählen.");
                break;
            case "folder" when LauncherService.IsNetworkPath(step.Target): break; // looked at after the question only (RunAsync)
            case "folder": LocalFolder(step.Target); break;
            case "claude" or "codex":
                LocalFolder(step.Target);
                SetUp(step.Kind);
                break;
            case "game": await host.GameReady(step.Target, origin); break;
            // Set up at all; whether the app answers is seen when its turn comes, because an earlier step may start it.
            case "discord" or "spotify": SetUp(step.Kind); break;
            case "ha": if (host.HaProblem(step.Target) is { } noHome) throw new InvalidOperationException(noHome); break;
            case "oled": if (!host.OledActive() && step.Word != "off") OledCover(step.Target); break;
            // "focus" is not looked at here: an earlier step may open that window.
            case "package":
                if (!await host.PackageInstalled(step.Target)) throw new InvalidOperationException("Diese App ist auf diesem PC nicht mehr installiert.");
                break;
            case "audio": SavedAudio(step.Target); break;
            // One of the person's own. The built-in ones are the interface's: it says when one is out of its season (useThemeStep.ts).
            case "theme" when !step.Target.StartsWith("preset:", StringComparison.Ordinal) && NameOf("theme", step.Target) is null:
                throw new InvalidOperationException("Dieses Theme gibt es nicht mehr.");
            case "volume": Output(await host.Audio()); break;
            case "mic": Microphones(await host.Audio()); break;
            case "audiodevice": Device(await host.Audio(), step); break;
            case "brightness": Monitors(step.Target); break;
            case "powerplan": await PlanAsync(step.Target); break;
            case "timer": Timer(step.Target); break;
            case "hdr": await host.Hdr.CheckAsync(step.Target, step.Word!); break;
            case "capture": if (host.Capture.Unavailable(step.Target, origin) is { } noCapture) throw new InvalidOperationException(noCapture); break;
        }
    }

    public async Task<IReadOnlyList<string>> RunAsync(Step step, StepOrigin origin, CancellationToken cancel, Action? still = null)
    {
        var target = step.Target;
        switch (step.Kind)
        {
            case "app" or "script":
                host.Start(new ProcessStartInfo(target) { UseShellExecute = true, Arguments = step.Arguments ?? "", WorkingDirectory = step.WorkingDirectory ?? Path.GetDirectoryName(target)! });
                break;
            case "file": host.Start(new ProcessStartInfo(target) { UseShellExecute = true }); break;
            case "folder":
                if (!Directory.Exists(target)) throw new InvalidOperationException("Ordner nicht gefunden.");
                host.Start(new ProcessStartInfo(target) { UseShellExecute = true });
                break;
            case "url": host.Start(new ProcessStartInfo(Step.WebPage(target).AbsoluteUri) { UseShellExecute = true }); break;
            case "package": host.Start(new ProcessStartInfo(Explorer, @"shell:AppsFolder\" + target) { UseShellExecute = true }); break;
            case "settings": host.Start(new ProcessStartInfo("ms-settings:" + Pages[target]) { UseShellExecute = true }); break;
            case "system": host.Start(new ProcessStartInfo(LauncherService.SettingsTarget(target)!) { UseShellExecute = true }); break;
            case "tool" when target == "keyboard": await host.Host("system.keyboard", []); break;
            case "tool": host.Start(Tool(target)); break;
            case "game": await host.Game(target, origin); break;
            case "focus": await FocusAsync(target); break;
            case "hotkey": await host.Keys(target); break;
            case "text": await host.Type(target); break;
            case "capture": await host.Capture.CaptureAsync(target, step.Word, (int?)step.Number, origin, cancel); break;
            case "hdr": await host.Hdr.SetAsync(target, step.Word!, still ?? (() => { }), cancel); break;
            case "media":
                if (await host.Host("media.control", new() { ["action"] = target }) is JsonValue took && took.TryGetValue<bool>(out var accepted) && !accepted)
                    throw new InvalidOperationException("Der Player hat das nicht angenommen.");
                break;
            case "spotify": await host.Host("spotify.act", new() { ["action"] = "play", ["uri"] = target }); break;
            case "volume": await VolumeAsync(step); break;
            case "mic": await MicrophoneAsync(step.Word!); break;
            case "audiodevice": await host.Host("audio.default", new() { ["deviceId"] = Step.Text(Device(await host.Audio(), step)["id"]) }); break;
            case "audio":
                var result = await host.AudioProfile(SavedAudio(target));
                return [.. result.Missing, .. result.Failed];
            case "sleeptimer":
                if (target == "stop" || (target == "toggle" && Flag(host.State()["sleepTimer"]?["active"]))) await host.Host("sleep.cancel", []);
                else await host.Host("sleep.start", new() { ["mode"] = "time", ["minutes"] = step.Number, ["fade"] = 60 });
                break;
            case "brightness": await BrightnessAsync(step); break;
            case "oled": await OledAsync(step); break;
            // Switched over by the panel, which knows the state right now; the saved profile follows it a moment later.
            case "dnd" when step.Word == "toggle": host.Panel("dnd"); break;
            case "dnd": await host.Host("dnd.set", new() { ["on"] = step.Word == "on" }); break;
            case "powerplan": await host.Host("power.setPlan", new() { ["id"] = await PlanAsync(target) }); break;
            case "power":
                // Windows says no by its answer only (hibernation switched off, a policy).
                if (!Flag(await host.Host("power.action", new() { ["action"] = target }))) throw new InvalidOperationException("Windows hat das nicht ausgeführt.");
                break;
            // The panel switches its view as for a keyboard shortcut (hotkeyActions.ts).
            case "view": host.Panel(target == "next" ? "nextView" : "view" + char.ToUpperInvariant(target[0]) + target[1..]); break;
            case "theme": host.Theme(target); break;
            case "timer":
                var timer = Timer(target);
                await host.Host("timer.set", new() { ["id"] = Step.Text(timer["id"]), ["minutes"] = step.Number });
                await host.Host("timer.start", new() { ["id"] = Step.Text(timer["id"]), ["dnd"] = Flag(timer["config"]?["timerDnd"]) });
                break;
            case "speedtest":
                var started = await host.Host("speedtest.start", new() { ["confirmMetered"] = false, ["source"] = origin == StepOrigin.Device ? "device" : "pc" });
                if (started is JsonObject answer && answer["started"] is not null && !Flag(answer["started"])) throw new InvalidOperationException("Die Verbindung ist getaktet. Bitte den Speedtest im Widget starten.");
                break;
            case "emberdeck": await host.Host("window.toggle", []); break;
            case "discord":
                var discord = new JsonObject { ["action"] = target };
                if (step.Word is { } channel) discord["id"] = channel;
                await host.Host("discord.action", discord);
                break;
            case "ha": await HomeAsync(step); break;
            case "claude" or "codex":
                var task = new JsonObject { ["cwd"] = target, ["prompt"] = step.Arguments };
                if (step.Word == "terminal") task["terminal"] = true;
                await host.Host(step.Kind == "claude" ? "claude.launch" : "codex.start", task);
                break;
            default: throw new InvalidDataException(StepTable.Unknown);
        }
        return [];
    }

    private static void LocalFolder(string path)
    {
        LauncherService.RequireDrivePath(path, "Ordner");
        if (!Directory.Exists(path)) throw new InvalidOperationException("Ordner nicht gefunden.");
    }
    private void SetUp(string what) { if (host.NotSetUp(what) is { } missing) throw new InvalidOperationException(missing); }

    private static bool Flag(JsonNode? node) => node is JsonValue v && v.TryGetValue<bool>(out var on) && on;
    private static bool Wanted(string word, bool now) => word == "toggle" ? !now : word == "on";

    private JsonNode SavedAudio(string id)
    {
        var profile = AudioProfile.Saved(host.Profile(), id) ?? throw new InvalidOperationException("Dieses Audioprofil gibt es nicht mehr.");
        AudioProfile.Validate(profile);
        return profile;
    }

    private static IEnumerable<JsonObject> Devices(JsonNode audio, string flow) => (audio["devices"] as JsonArray ?? []).OfType<JsonObject>().Where(d => Step.Text(d["flow"]) == flow);
    private static JsonObject Output(JsonNode audio) => Devices(audio, "Render").FirstOrDefault(d => Flag(d["active"])) ?? throw new InvalidOperationException("Kein Ausgabegerät gefunden.");
    /// <summary>The default microphone and the one Windows uses for calls (mixer.ts microphones).</summary>
    private static List<JsonObject> Microphones(JsonNode audio)
    {
        var found = Devices(audio, "Capture").Where(d => Flag(d["active"]) || Flag(d["communications"])).ToList();
        return found.Count > 0 ? found : throw new InvalidOperationException("Kein Mikrofon gefunden.");
    }
    /// <summary>By its Windows id, else the only one with the saved name (as an audio profile finds its devices).</summary>
    private static JsonNode Device(JsonNode audio, Step step) =>
        AudioProfile.Find(audio, "Render", step.Target, step.Word ?? "") ?? AudioProfile.Find(audio, "Capture", step.Target, step.Word ?? "")
        ?? throw new InvalidOperationException("Dieses Audiogerät ist gerade nicht da.");

    private async Task VolumeAsync(Step step)
    {
        var output = Output(await host.Audio());
        var args = new JsonObject { ["deviceId"] = Step.Text(output["id"]) };
        var now = output["volume"] is JsonValue v ? v.GetValue<double>() : 0;
        switch (step.Target)
        {
            case "mute": args["mute"] = Wanted(step.Word!, Flag(output["mute"])); break;
            case "output": args["volume"] = Level(step.Number!.Value / 100); break;
            default: args["volume"] = Level(now + (step.Target == "up" ? 1 : -1) * step.Number!.Value / 100); break;
        }
        await host.Host("audio.set", args);
    }
    private static float Level(double level) => (float)Math.Round(Math.Clamp(level, 0, 1), 3);

    private async Task MicrophoneAsync(string word)
    {
        var microphones = Microphones(await host.Audio());
        // "on" is an open microphone. Switching over mutes unless all are muted, like the microphone tile.
        var mute = word == "toggle" ? !microphones.All(d => Flag(d["mute"])) : word == "off";
        foreach (var microphone in microphones.Where(d => Flag(d["mute"]) != mute))
            await host.Host("audio.set", new() { ["deviceId"] = Step.Text(microphone["id"]), ["mute"] = mute });
    }

    private List<string> Monitors(string target)
    {
        List<string> ids = target == "all" ? [.. StepNames.MonitorIds(host.State())] : StepNames.MonitorId(target, host.State()) is { } id ? [id] : [];
        return ids.Count > 0 ? ids : throw new InvalidOperationException("Der Monitor ist nicht angeschlossen.");
    }

    /// <summary>All screens: one that cannot be dimmed does not keep the others from it; an error only when none could.</summary>
    private async Task BrightnessAsync(Step step)
    {
        Exception? refused = null;
        var done = 0;
        foreach (var id in Monitors(step.Target))
            try
            {
                // Null: the screen has no brightness to set (MonitorService.Brightness).
                if (await host.Host("display.brightness", new() { ["id"] = id, ["value"] = (uint)step.Number!.Value }) is null)
                    throw new InvalidOperationException("Die Helligkeit dieses Bildschirms lässt sich nicht einstellen.");
                done++;
            }
            catch (Exception ex) when (ex is not OutOfMemoryException) { refused = ex; }
        if (done == 0 && refused != null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Throw(refused);
    }

    private async Task OledAsync(Step step)
    {
        var active = host.OledActive();
        if (Wanted(step.Word!, active) == active) return;
        await host.Host("oled.toggle", active ? [] : OledCover(step.Target));
    }
    /// <summary>What covers the screen, like the keyboard shortcut (oled.ts oledTarget): the first OLED tile's monitor and
    /// emergency key, else the only monitor besides the dashboard's.</summary>
    private JsonObject OledCover(string wanted)
    {
        var tile = Widgets().FirstOrDefault(w => Step.Text(w["kind"]) == "oled")?["config"];
        var wished = wanted != "auto" ? wanted : Step.Text(tile?["monitorId"]);
        if (wished != null) wished = StepNames.MonitorId(wished, host.State()) ?? wished;
        var target = Step.Text(Remote.RemoteCommandTable.Displays(host.State(), wished, true, id => id)["oledTarget"]) ?? throw new InvalidOperationException("OLED-Schutz: kein Zielmonitor.");
        var key = tile?["hotkey"] is JsonValue k && k.TryGetValue<int>(out var saved) && saved is >= 65 and <= 90 ? saved : DefaultOledKey;
        return new() { ["id"] = target, ["key"] = key, ["exitOnInput"] = Flag(tile?["exitOnInput"]) };
    }

    /// <summary>The widgets on the panel's pages.</summary>
    private IEnumerable<JsonObject> Widgets() => (host.Profile()?["layouts"] as JsonObject ?? []).SelectMany(l => l.Value as JsonArray ?? [])
        .SelectMany(page => page?["widgets"] as JsonArray ?? []).OfType<JsonObject>();
    private JsonObject Timer(string target) =>
        Widgets().FirstOrDefault(w => TimerService.IsKitchen(w) && (target == "auto" || Step.Text(w["id"]) == target)) ?? throw new InvalidOperationException(NoTimer);

    private async Task<string> PlanAsync(string target)
    {
        var state = await host.Host("power.plans", []);
        var plans = (state?["plans"] as JsonArray ?? []).Select(p => Step.Text(p?["id"])).OfType<string>().ToList();
        if (target == "next")
            return plans.Count > 0 ? plans[(plans.IndexOf(Step.Text(state!["active"]) ?? "") + 1) % plans.Count] : throw new InvalidOperationException("Windows liefert keine Energiesparpläne.");
        return plans.FirstOrDefault(p => p.Equals(target, StringComparison.OrdinalIgnoreCase)) ?? throw new InvalidOperationException("Diesen Energiesparplan gibt es auf diesem PC nicht.");
    }

    private async Task FocusAsync(string program)
    {
        var wanted = ActivityService.Normalize(program);
        var window = (await host.Host("windows.list", []) as JsonArray ?? []).FirstOrDefault(w => ActivityService.Normalize(Step.Text(w?["process"]) ?? "") == wanted)
            ?? throw new InvalidOperationException("Von diesem Programm ist kein Fenster offen.");
        await host.Host("windows.focus", new() { ["id"] = Step.Text(window["id"]) });
    }

    private async Task HomeAsync(Step step)
    {
        var domain = step.Target[..step.Target.IndexOf('.')];
        // A scene or a script can only be started, which is what its switch does.
        if (step.Word == "toggle" || domain is "scene" or "script") await host.Host("ha.toggle", new() { ["entity"] = step.Target });
        else if (step.Word is { } word) await host.HaTurn(step.Target, word == "on");
        else if (domain == "light" && step.Number == 0) await host.Host("ha.call", new() { ["entity"] = step.Target, ["action"] = "off" });
        else await host.Host("ha.call", new()
        {
            ["entity"] = step.Target,
            ["action"] = domain switch { "light" => "brightness", "fan" => "percentage", "cover" => "position", _ => "volume" },
            ["value"] = step.Number,
        });
    }
}

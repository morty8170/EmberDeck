using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

// "PC-Steuerung" on the phone (Android app plan, lane L8a): brightness, HDR, "Nicht stören", power plan, OLED protection,
// kitchen timer, window switcher and captures (RemoteCommands.Capture.cs). Each entry that changes something needs the device's right besides its tier, written as
//   entries["name"] = Control(RemoteScopes.X, Grant.PcControl, (t, c) => …);
// (remoteContract.test.ts reads that form); the reads are "Nur ansehen" entries, their data areas decide (window titles
// need RemoteScopes.Windows). The core adds these with Add, so a name of the core or of another part fails at start.
//
// Every change from a device names a widget of its dashboard that offers it (an OLED widget or the PC controls' OLED tile
// …) and takes what that widget saved on the PC (monitor, emergency key, "Nicht stören" of the kitchen timer), never the
// device's values for those; monitors and windows are named by the session's handles only. Nothing changes while Windows
// is locked or away. Each change is reported once (RemoteHostHooks.PcControl), continuous input once per device, kind
// and target within ContinuousQuiet (a brightness slider, "+1 Minute" of a timer).
// Moving windows between monitors (windows.move) stays on the PC, as do the panel's own timer hand-over (timer.adopt) and
// the power plan list (a device reads the plans from its state, data area System).
public sealed partial class RemoteCommandTable
{
    /// <summary>Handle kinds of this part (<see cref="RemoteHandles"/>): a monitor's Windows id (a device path) and a
    /// window's handle.</summary>
    internal const string MonitorHandle = "monitor", WindowHandle = "window";

    /// <summary>A continuous input (slider, repeated "+1 Minute") is reported once per device, kind and target in this time.</summary>
    internal static readonly TimeSpan ContinuousQuiet = TimeSpan.FromSeconds(30);

    /// <summary>The PC controls' tiles when a widget has not chosen any (types.ts defaultControlTiles; a test compares).</summary>
    internal static readonly FrozenSet<string> DefaultControlTiles = new[] { "volume", "oled", "mic", "dnd" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The emergency key of the OLED cover when the widget saved none: "O" (Controls.tsx).</summary>
    private const uint DefaultOledKey = 0x4F;

    private readonly Dictionary<(string Device, string What, string Target), DateTimeOffset> _reportedAt = [];

    static partial void RegisterPcControl(Dictionary<string, Entry> entries)
    {
        // ---- reads ("Nur ansehen"): every paired device, its data areas decide ----
        // The PC's monitors as handles with plain labels, the OLED cover and the monitor the named widget would cover; only
        // for a device whose dashboard shows PC controls or OLED protection.
        // With "hdr" HDR of the screens for the HDR card, which needs the right as well (HdrList).
        entries["display.list"] = View(RemoteScopes.None, async (t, c) => Arg.Flag(c.Args, "hdr") ? await t.HdrList(c) : t.DisplayList(c));
        // The kitchen timers of the device's own pages, and with the right the focus timer of its Development page. With "running" the ones that run on the PC, wherever their card is,
        // for the Standby page (RunningTimers).
        entries["timer.read"] = View(RemoteScopes.None, async (t, c) => Arg.Flag(c.Args, "running") ? await t.RunningTimers(c)
            : KitchenTimers(await t.Host("timer.read", []), t.KitchenTimerIds(c)));
        // Window titles leave the PC only with the data area "Fenster", and only for a window switcher on its dashboard.
        entries["windows.list"] = View(RemoteScopes.Windows, async (t, c) => WindowList(c, await t.Host("windows.list", t.WindowSwitcherShown(c))));
        // How the keys of a capture card stand; needs the right as well (RemoteCommands.Capture.cs).
        entries["capture.read"] = View(RemoteScopes.None, (t, c) => Done(t.CaptureRead(c)));
        // ---- changes ("Bedienen" with the right "PC-Steuerung") ----
        // Without "value" it reads the monitor's brightness (DDC/CI), which changes nothing and is not reported.
        entries["display.brightness"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.Brightness(c));
        entries["display.hdr"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.SwitchHdr(c));
        entries["oled.toggle"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.ToggleOled(c));
        entries["dnd.set"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.SetDnd(c));
        entries["power.setPlan"] = Control(RemoteScopes.System, Grant.PcControl, (t, c) => t.SetPowerPlan(c));
        entries["timer.start"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.start"));
        entries["timer.pause"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.pause"));
        entries["timer.reset"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.reset"));
        entries["timer.set"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.set"));
        entries["timer.extend"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.extend"));
        entries["timer.dismiss"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.dismiss"));
        entries["capture.shot"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.CaptureShot(c));
        entries["capture.clip"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.CaptureClip(c));
        entries["capture.replay"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.CaptureClips(c));
        entries["windows.focus"] = Control(RemoteScopes.Windows, Grant.PcControl, (t, c) => t.FocusWindow(c));
    }

    /* ---------------- reads ---------------- */

    /// <summary>"display.list" for a device: the monitors as this session's handles. With <c>widget</c> naming an OLED
    /// widget (or PC controls with the OLED tile) on its dashboard, also the monitor that widget would cover; any other
    /// widget only leaves that out. A device without PC controls or an OLED widget on its dashboard gets nothing.</summary>
    private JsonObject DisplayList(Call c)
    {
        if (!ControlWidgets(c).Any(w => Text(w["kind"]) is "controls" or "oled")) throw RemoteRefused.NotGranted();
        var oled = Arg.OptStr(c.Args, "widget") is { } id ? DashboardWidget(c, id, "oled", "oled") : null;
        return Displays(_hooks.Snapshot(), oled != null ? Text(Config(oled)["monitorId"]) : null, oled != null, real => c.Caller.Handles.Handle(MonitorHandle, real));
    }

    /// <summary>The PC's monitors for the PC controls, from the host's state (monitors, deckMonitor, dashboardDeviceName, oledActive):
    /// <c>{ monitors: [{ id, label, primary, panel }], oledActive, oledTarget }</c>. The label is "Monitor &lt;n&gt;" as
    /// Windows numbers them (<see cref="ScreenNumbers"/>, never the device path), <c>panel</c> marks the monitor EmberDeck fills.
    /// <c>oledTarget</c>, when asked for: the monitor the OLED cover would take – the widget's saved one, or else the only
    /// one besides the one EmberDeck's window is on, also a small window (as Controls.tsx decides on the panel). <paramref name="idOf"/> gives the id that goes
    /// out (a handle for a device, the monitor's own id on the panel).</summary>
    internal static JsonObject Displays(JsonObject state, string? oledMonitorId, bool withTarget, Func<string, string> idOf)
    {
        var dashboard = Text(state["dashboardDeviceName"]);
        var monitors = new JsonArray();
        var eligible = new List<string>();
        foreach (var monitor in (state["monitors"] as JsonArray ?? []).OfType<JsonObject>())
        {
            if (Text(monitor["id"]) is not { Length: > 0 } id) continue;
            var device = Text(monitor["deviceName"]);
            if (device == null || device != dashboard) eligible.Add(id);
            monitors.Add(new JsonObject
            {
                ["id"] = idOf(id),
                ["label"] = ScreenNumbers.Name((int)(Number(monitor["number"]) ?? ScreenNumbers.Of(device ?? ""))),
                ["primary"] = Flag(monitor["primary"]) == true,
                ["panel"] = id == Text(state["deckMonitor"]),
            });
        }
        var target = !withTarget ? null
            : oledMonitorId != null ? eligible.FirstOrDefault(id => id == oledMonitorId)
            : dashboard != null && eligible.Count == 1 ? eligible[0] : null;
        return new JsonObject
        {
            ["monitors"] = monitors,
            ["oledActive"] = Flag(state["oledActive"]) == true,
            ["oledTarget"] = target == null ? null : idOf(target),
        };
    }

    /// <summary>"display.list" with "hdr" for a device: how HDR of each screen stands right now, for an HDR card on its
    /// dashboard. Unlike the plain list this needs "PC-Steuerung" with at least "Bedienen", also to look at. It is read for this
    /// answer (never the state, which has it only while the PC shows it) and names the screens by handles and numbers.</summary>
    private async Task<JsonNode?> HdrList(Call c)
    {
        if (!Permits(c.Caller, RemoteTier.Control, RemoteScopes.None, Grant.PcControl)) throw RemoteRefused.NotGranted();
        Offering(c, "hdr", null);
        var screens = await (_hooks.Hdr ?? throw RemoteRefused.PcOnly())();
        return HdrDisplays(screens, _hooks.Snapshot(), real => c.Caller.Handles.Handle(MonitorHandle, real));
    }

    /// <summary>The list with the words of the HDR card (<paramref name="screens"/>: <see cref="HdrScreens"/>), in the order of
    /// their numbers: <c>{ id, label, primary, panel, hdr, reason?, busy?, place, number, main? }</c> each.</summary>
    internal static JsonObject HdrDisplays(JsonArray screens, JsonObject state, Func<string, string> idOf)
    {
        var primary = (state["monitors"] as JsonArray ?? []).OfType<JsonObject>().Where(m => Flag(m["primary"]) == true).Select(m => Text(m["id"])).ToHashSet(StringComparer.Ordinal);
        return new JsonObject
        {
            ["monitors"] = Each(screens, screen =>
            {
                if (Text(screen["id"]) is not { Length: > 0 } id) return null;
                var shown = new JsonObject
                {
                    ["id"] = idOf(id),
                    ["label"] = ScreenNumbers.Name((int)(Number(screen["number"]) ?? 0)),
                    ["primary"] = primary.Contains(id),
                    ["panel"] = Flag(screen["deck"]) == true,
                    ["hdr"] = Text(screen["state"]),
                };
                foreach (var (key, value) in Pick(screen, "reason", "busy", "place", "number", "main")!) shown[key] = value?.DeepClone();
                return shown;
            }),
            ["oledActive"] = Flag(state["oledActive"]) == true,
            ["oledTarget"] = null,
        };
    }

    /// <summary>The kitchen timers the device may look at (timer widgets that are not sleep timers): those somebody put on its own pages, and
    /// the focus timer of the Development page for a device with "PC-Steuerung", the only one whose page has it. When the person at the
    /// PC works is personal, and nearly every device can open that page.</summary>
    private IReadOnlySet<string> KitchenTimerIds(Call c) =>
        ControlWidgets(c).Where(TimerService.IsKitchen).Select(w => Text(w["id"])).OfType<string>().ToHashSet(StringComparer.Ordinal);

    /// <summary>A timer answer (<c>{ now, timers }</c>, TimerService.Read) with the timers of <paramref name="ids"/> only,
    /// each with its known plain fields.</summary>
    private static JsonObject KitchenTimers(JsonNode? answer, IReadOnlySet<string> ids)
    {
        var timers = new JsonObject();
        if ((answer as JsonObject)?["timers"] is JsonObject all)
            foreach (var (id, timer) in all)
                if (ids.Contains(id) && Pick(timer, "duration", "end", "remaining", "dndSet", "rang", "ringing") is { } kept)
                {
                    // The own lengths (seconds) for one tap; only whole numbers in range, never anything else.
                    kept["recent"] = new JsonArray((timer?["recent"] as JsonArray ?? []).Select(s => s is JsonValue v && v.TryGetValue<int>(out var seconds) && seconds is >= 1 and <= TimerService.MaxSeconds ? (JsonNode?)JsonValue.Create(seconds) : null)
                        .Where(s => s != null).Take(TimerService.MaxRecent).ToArray());
                    timers[id] = kept;
                }
        return new JsonObject { ["now"] = Number((answer as JsonObject)?["now"]) is { } now ? (long)now : null, ["timers"] = timers };
    }

    /// <summary>At most this many running timers, the ones that end first.</summary>
    internal const int MaxRunningTimers = 10;

    /// <summary>"timer.read" with "running": when each kitchen timer that runs on the PC ends and how long it is, for the
    /// notifications card the device names (its Standby page has one). To look at only, and only with the data area
    /// "Meldungen" on top: a timer that is on no page of the device says something about the person at the PC, as the notice
    /// it ends with does. Neither its id nor its card's title goes along, so no other command can name it.</summary>
    private async Task<JsonNode?> RunningTimers(Call c)
    {
        if (!RemoteFieldPolicy.Granted(c.Caller.Scopes, RemoteScopes.Notifications)) throw RemoteRefused.NotGranted();
        WidgetOf(c, "notifications");
        var answer = await Host("timer.read", []) as JsonObject;
        var running = (answer?["timers"] as JsonObject ?? []).Select(timer => Pick(timer.Value, "end", "duration")).OfType<JsonObject>()
            .Where(timer => Number(timer["end"]) is not null && Number(timer["duration"]) is not null).OrderBy(timer => Number(timer["end"])).Take(MaxRunningTimers);
        return new JsonObject { ["now"] = Number(answer?["now"]) is { } now ? (long)now : null, ["timers"] = new JsonObject(), ["running"] = new JsonArray([.. running]) };
    }

    /// <summary>The host's arguments of "windows.list" (none), once the device's dashboard shows a window switcher:
    /// without one it has no business with the PC's window titles, whatever its data areas.</summary>
    private JsonObject WindowSwitcherShown(Call c) =>
        RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).Any(w => Text(w["kind"]) == "windows") ? [] : throw RemoteRefused.NotGranted();

    /// <summary>The window switcher's list for a device: title, program name, minimised, the program's icon (only an
    /// address of EmberDeck's own icon store, which the answer's last line turns into the session's picture path) and the
    /// window as a handle of this session.</summary>
    private static JsonArray WindowList(Call c, JsonNode? answer) => Each(answer, window =>
    {
        if (Text(window["id"]) is not { Length: > 0 } id || Pick(window, "title", "process", "app", "minimized") is not { } kept) return null;
        kept["id"] = c.Caller.Handles.Handle(WindowHandle, id);
        kept["icon"] = Text(window["icon"]) is { } icon && RemoteProjection.WindowIcon(icon) ? icon : null;
        return kept;
    });

    /* ---------------- changes ---------------- */

    /// <summary>A monitor's brightness (0–100) through the PC controls' brightness tile; without "value" it is read. A
    /// slider sends many values: one report per device and monitor within <see cref="ContinuousQuiet"/>.</summary>
    private async Task<JsonNode?> Brightness(Call c)
    {
        Offering(c, null, "brightness");
        var monitor = Resolve(c, MonitorHandle, "id");
        if (c.Args["value"] is null) return await Host("display.brightness", new() { ["id"] = monitor });
        var value = Arg.OptNumber(c.Args, "value") is { } given && double.IsFinite(given) && given is >= 0 and <= 100 ? (uint)Math.Round(given) : throw Arg.Invalid("value");
        return await Changing(c, "brightness", monitor, () => Host("display.brightness", new() { ["id"] = monitor, ["value"] = value }));
    }

    /// <summary>HDR of exactly one screen on or off (never "the other way": a request that comes twice or late must not turn it
    /// round), by a handle of this session and for an HDR card on the device's dashboard. Whether the screen can is the host's
    /// to know (HdrService); its answer is what was read afterwards, with the handle instead of the id. A tap that waited behind
    /// another switch is checked again right before Windows gets it: not while the PC is locked, not for a session that ended
    /// (as it does with every change of the device's rights).</summary>
    private async Task<JsonNode?> SwitchHdr(Call c)
    {
        Offering(c, "hdr", null);
        var screen = Resolve(c, MonitorHandle, "id");
        var on = Arg.Bool(c.Args, "on");
        var change = _hooks.SwitchHdr ?? throw RemoteRefused.PcOnly();
        var answer = await Changing(c, on ? "hdr on" : "hdr off", null, () => change(screen, on, () =>
        {
            if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
            if (c.Caller.Gone) throw RemoteRefused.NotGranted();
        }));
        return Pick(answer, "state", "reason", "busy") is { } kept ? With(kept, "id", c.Caller.Handles.Handle(MonitorHandle, screen)) : null;
    }

    /// <summary>OLED protection: on with the widget's saved monitor, emergency key and "end on input" (the PC controls'
    /// tile: the only monitor besides EmberDeck's own), off again while the cover is on.</summary>
    private async Task<JsonNode?> ToggleOled(Call c)
    {
        var widget = Offering(c, "oled", "oled");
        var state = _hooks.Snapshot();
        var args = new JsonObject();
        var on = Flag(state["oledActive"]) != true;
        if (on)
        {
            var config = Config(widget);
            var target = Text(Displays(state, Text(config["monitorId"]), true, id => id)["oledTarget"])
                ?? throw new InvalidOperationException(Loc.T("Kein Monitor für den OLED-Schutz gewählt. Am PC im Widget auswählen.",
                    "No monitor chosen for the OLED protection. Choose one in the widget on the PC."));
            args["id"] = target;
            args["key"] = Number(config["hotkey"]) is { } key && key is >= 1 and <= 255 ? (uint)key : DefaultOledKey;
            args["exitOnInput"] = Flag(config["exitOnInput"]) == true;
        }
        return await Changing(c, on ? "oled on" : "oled off", null,
            () => Host("oled.toggle", args));
    }

    /// <summary>"Nicht stören" of the PC on or off: the panel switches it in its profile (host event "dnd"), which then
    /// reaches every device with the profile.</summary>
    private async Task<JsonNode?> SetDnd(Call c)
    {
        Offering(c, "dnd", "dnd");
        var on = Arg.Bool(c.Args, "on");
        return await Changing(c, on ? "dnd on" : "dnd off", null,
            () => Host("dnd.set", new() { ["on"] = on }));
    }

    /// <summary>A power plan of the state (its handle, RemoteProjection.PowerPlan); the answer with handles again.</summary>
    private async Task<JsonNode?> SetPowerPlan(Call c)
    {
        Offering(c, "powerplan", "powerplan");
        var plan = Resolve(c, RemoteHandles.PowerPlan, "id");
        var answer = await Changing(c, "power plan", null, () => Host("power.setPlan", new() { ["id"] = plan }));
        if (answer is not JsonObject state) return null;
        var power = new JsonObject();
        if (state.ContainsKey("active")) power["active"] = Text(state["active"]) is { } active ? c.Caller.Handles.Handle(RemoteHandles.PowerPlan, active) : null;
        if (state["plans"] is JsonArray plans)
            power["plans"] = Each(plans, p => Text(p["id"]) is { } id && Pick(p, "name", "builtIn") is { } kept ? With(kept, "id", c.Caller.Handles.Handle(RemoteHandles.PowerPlan, id)) : null);
        if (state.ContainsKey("error")) power["error"] = RemoteFieldPolicy.SafeText(Text(state["error"]));
        return power;
    }

    /// <summary>The kitchen timer of a timer widget on the device's dashboard: start (or go on), pause, reset, a new length
    /// ("minutes", 1–1440) or more time ("minutes", up to 120). "Nicht stören" while it runs comes from the widget's saved
    /// setting on the PC and the saved profile's "Nicht stören" (the panel's own start sends its live one; a switch on the
    /// panel within its autosave delay may not be saved yet). More time is a repeated tap: one report per device and timer
    /// within <see cref="ContinuousQuiet"/>; every other change has its own.</summary>
    private async Task<JsonNode?> KitchenTimer(Call c, string method)
    {
        var widget = Offering(c, "timer", null);
        var id = Text(widget["id"])!;
        var args = new JsonObject { ["id"] = id };
        switch (method)
        {
            case "timer.start":
                args["dnd"] = Flag(Config(widget)["timerDnd"]) == true;
                break;
            case "timer.pause" or "timer.reset" or "timer.dismiss": break;
            case "timer.set" when c.Args["seconds"] is not null:
                // An own length (the picker): whole seconds, 1 second to a day.
                var length = Arg.Int(c.Args, "seconds", 0);
                if (length < 1 || length > TimerService.MaxSeconds) throw Arg.Invalid("seconds");
                args["seconds"] = length;
                break;
            case "timer.set":
                args["minutes"] = Minutes(c.Args, 1, TimerService.MaxSeconds / 60);
                break;
            default:
                args["minutes"] = Minutes(c.Args, 0.5, 120);
                break;
        }
        var answer = await Changing(c, method, method == "timer.extend" ? id : null, () => Host(method, args));
        return KitchenTimers(answer, new HashSet<string>(StringComparer.Ordinal) { id });
    }

    /// <summary>A window of the list to the front, by this session's handle only. The report never names the window.</summary>
    private async Task<JsonNode?> FocusWindow(Call c)
    {
        Offering(c, "windows", null);
        var window = Resolve(c, WindowHandle, "id");
        return await Changing(c, "window to front", null, () => Host("windows.focus", new() { ["id"] = window }));
    }

    /* ---------------- helpers ---------------- */

    /// <summary>The widget the device names ("widget") when it is on its dashboard and offers this change: a widget of
    /// <paramref name="kind"/> (a timer: not a sleep timer; null: no widget of its own, as the brightness), or PC controls
    /// with the tile <paramref name="tile"/> (their own or the default tiles). Anything else: not granted.</summary>
    private JsonObject Offering(Call c, string? kind, string? tile) =>
        Arg.OptStr(c.Args, "widget") is { } id && DashboardWidget(c, id, kind, tile) is { } widget ? widget : throw RemoteRefused.NotGranted();

    /// <summary>The widgets of the device's dashboard that this part looks at. The fixed pages' cards (their OLED protection, the focus
    /// timer) only for a device that holds "PC-Steuerung" with at least "Bedienen": nearly every device can open these pages, and
    /// "display.list" and "timer.read" are reads without a right of their own, which must not tell of the PC's monitors or of the
    /// person's work because of them.</summary>
    private IReadOnlyList<JsonObject> ControlWidgets(Call c) =>
        Permits(c.Caller, RemoteTier.Control, RemoteScopes.None, Grant.PcControl)
            ? RemoteDashboard.Widgets(_savedProfile(), c.LayoutId) : RemoteDashboard.PageWidgets(_savedProfile(), c.LayoutId);

    private JsonObject? DashboardWidget(Call c, string id, string? kind, string? tile)
    {
        var widget = ControlWidgets(c).FirstOrDefault(w => Text(w["id"]) == id);
        if (widget == null) return null;
        var found = Text(widget["kind"]);
        if (kind != null && found == kind) return kind != "timer" || TimerService.IsKitchen(widget) ? widget : null;
        return tile != null && found == "controls" && ControlTiles(widget).Contains(tile) ? widget : null;
    }

    private static IEnumerable<string> ControlTiles(JsonObject widget) =>
        Config(widget)["controlTiles"] is JsonArray tiles ? tiles.Select(Text).OfType<string>() : DefaultControlTiles;

    private static double Minutes(JsonObject args, double min, double max) =>
        Arg.OptNumber(args, "minutes") is { } minutes && double.IsFinite(minutes) && minutes >= min && minutes <= max ? minutes : throw Arg.Invalid("minutes");

    /// <summary>A change on the PC from a device: never while the Windows session is locked; reported with
    /// <paramref name="what"/> (fixed words), then <paramref name="change"/> runs. A continuous input
    /// (<paramref name="target"/>: the monitor of a slider, the timer of "+1 Minute") is reported once per device, kind and target within <see cref="ContinuousQuiet"/>, and only
    /// a change that went through counts for that: after a failed one the next one is reported again. Every other change
    /// always is.</summary>
    private async Task<JsonNode?> Changing(Call c, string what, string? target, Func<Task<JsonNode?>> change)
    {
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        if (Reports(c, what, target, out var failed)) _hooks.PcControl?.Invoke(c.Caller, what);
        try { return await change(); }
        catch { failed(); throw; }
    }

    /// <summary>Whether a change is reported: always, but one of a continuous input (<paramref name="target"/>) only once per device,
    /// kind and target within <see cref="ContinuousQuiet"/>. <paramref name="failed"/>, called when the change did not go through,
    /// has the next one reported again.</summary>
    private bool Reports(Call c, string what, string? target, out Action failed)
    {
        failed = () => { };
        if (target == null) return true;
        var key = (c.Caller.Device.Id, what, target);
        lock (_reportedAt)
        {
            var now = DateTimeOffset.UtcNow;
            DateTimeOffset? before = _reportedAt.TryGetValue(key, out var at) ? at : null;
            if (before is { } last && now - last < ContinuousQuiet) return false;
            // Held while the change runs (two values of one slider are one report), given back if it fails.
            _reportedAt[key] = now;
            failed = () =>
            {
                lock (_reportedAt)
                    if (before is { } earlier) _reportedAt[key] = earlier; else _reportedAt.Remove(key);
            };
            // People of many calls: what is over says nothing any more.
            if (_reportedAt.Count > 200) foreach (var old in _reportedAt.Where(r => now - r.Value >= ContinuousQuiet).Select(r => r.Key).ToList()) _reportedAt.Remove(old);
            return true;
        }
    }

    private static JsonObject With(JsonObject target, string key, string value)
    {
        target[key] = value;
        return target;
    }
}

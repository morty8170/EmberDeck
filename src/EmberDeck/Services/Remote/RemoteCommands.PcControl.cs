using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

// "PC-Steuerung" on the phone (Android app plan, lane L8a): brightness, "Nicht stören", power plan, OLED protection, kitchen
// timer and window switcher. Each entry that changes something needs the device's right besides its tier, written as
//   entries["name"] = Control(RemoteScopes.X, Grant.PcControl, (t, c) => …);
// (remoteContract.test.ts reads that form); the reads are "Nur ansehen" entries, their data areas decide (window titles
// need RemoteScopes.Windows). The core adds these with Add, so a name of the core or of another part fails at start.
//
// Every change from a device names a widget of its dashboard that offers it (an OLED widget or the PC controls' OLED tile
// …) and takes what that widget saved on the PC (monitor, emergency key, "Nicht stören" of the kitchen timer), never the
// device's values for those; monitors and windows are named by the session's handles only. Nothing changes while Windows
// is locked or away (nobody at the PC would see it), and the PC shows a notice that names the device, once per device and
// kind of change for a while (PcControlNoticeQuiet: a slider or a few taps are one action for the person at the PC).
// Moving windows between monitors (windows.move) stays on the PC, as do the panel's own timer hand-over (timer.adopt) and
// the power plan list (a device reads the plans from its state, data area System).
public sealed partial class RemoteCommandTable
{
    /// <summary>Handle kinds of this part (<see cref="RemoteHandles"/>): a monitor's Windows id (a device path) and a
    /// window's handle.</summary>
    internal const string MonitorHandle = "monitor", WindowHandle = "window";

    /// <summary>One notice per device and kind of change in this time (the first one tells the PC who is at it).</summary>
    internal static readonly TimeSpan PcControlNoticeQuiet = TimeSpan.FromMinutes(2);

    /// <summary>The PC controls' tiles when a widget has not chosen any (types.ts defaultControlTiles; a test compares).</summary>
    internal static readonly FrozenSet<string> DefaultControlTiles = new[] { "volume", "oled", "mic", "dnd" }.ToFrozenSet(StringComparer.Ordinal);

    /// <summary>The emergency key of the OLED cover when the widget saved none: "O" (Controls.tsx).</summary>
    private const uint DefaultOledKey = 0x4F;

    private readonly Dictionary<(string Device, string What), DateTimeOffset> _pcControlNoticeAt = [];

    static partial void RegisterPcControl(Dictionary<string, Entry> entries)
    {
        // ---- reads ("Nur ansehen"): every paired device, its data areas decide ----
        // The PC's monitors as handles with plain labels, the OLED cover and the monitor the named widget would cover.
        entries["display.list"] = View(RemoteScopes.None, (t, c) => Done(t.DisplayList(c)));
        // The kitchen timers of the device's own dashboard.
        entries["timer.read"] = View(RemoteScopes.None, async (t, c) => KitchenTimers(await t.Host("timer.read", []), t.KitchenTimerIds(c)));
        // Window titles leave the PC only with the data area "Fenster", and only for a window switcher on its dashboard.
        entries["windows.list"] = View(RemoteScopes.Windows, async (t, c) => WindowList(c, await t.Host("windows.list", t.WindowSwitcherShown(c))));
        // ---- changes ("Bedienen" with the right "PC-Steuerung") ----
        // Without "value" it reads the monitor's brightness (DDC/CI), which changes nothing and tells nobody.
        entries["display.brightness"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.Brightness(c));
        entries["oled.toggle"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.ToggleOled(c));
        entries["dnd.set"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.SetDnd(c));
        entries["power.setPlan"] = Control(RemoteScopes.System, Grant.PcControl, (t, c) => t.SetPowerPlan(c));
        entries["timer.start"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.start"));
        entries["timer.pause"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.pause"));
        entries["timer.reset"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.reset"));
        entries["timer.set"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.set"));
        entries["timer.extend"] = Control(RemoteScopes.None, Grant.PcControl, (t, c) => t.KitchenTimer(c, "timer.extend"));
        entries["windows.focus"] = Control(RemoteScopes.Windows, Grant.PcControl, (t, c) => t.FocusWindow(c));
    }

    /* ---------------- reads ---------------- */

    /// <summary>"display.list" for a device: the monitors as this session's handles. With <c>widget</c> naming an OLED
    /// widget (or PC controls with the OLED tile) on its dashboard, also the monitor that widget would cover; any other
    /// widget only leaves that out (a read refuses nothing it can answer).</summary>
    private JsonObject DisplayList(Call c)
    {
        var oled = Arg.OptStr(c.Args, "widget") is { } id ? DashboardWidget(c, id, "oled", "oled") : null;
        return Displays(_hooks.Snapshot(), oled != null ? Text(Config(oled)["monitorId"]) : null, oled != null, real => c.Caller.Handles.Handle(MonitorHandle, real));
    }

    /// <summary>The PC's monitors for the PC controls, from the host's state (monitors, dashboardDeviceName, oledActive):
    /// <c>{ monitors: [{ id, label, primary, panel }], oledActive, oledTarget }</c>. The label is "Display &lt;n&gt;" as
    /// Windows numbers them (never the device path), <c>panel</c> marks the monitor EmberDeck itself is on.
    /// <c>oledTarget</c>, when asked for: the monitor the OLED cover would take – the widget's saved one, or else the only
    /// one besides EmberDeck's own (as Controls.tsx decides on the panel). <paramref name="idOf"/> gives the id that goes
    /// out (a handle for a device, the monitor's own id on the panel).</summary>
    internal static JsonObject Displays(JsonObject state, string? oledMonitorId, bool withTarget, Func<string, string> idOf)
    {
        var dashboard = Text(state["dashboardDeviceName"]);
        var monitors = new JsonArray();
        var eligible = new List<string>();
        var index = 0;
        foreach (var monitor in (state["monitors"] as JsonArray ?? []).OfType<JsonObject>())
        {
            index++;
            if (Text(monitor["id"]) is not { Length: > 0 } id) continue;
            var device = Text(monitor["deviceName"]);
            var panel = device != null && device == dashboard;
            if (!panel) eligible.Add(id);
            monitors.Add(new JsonObject
            {
                ["id"] = idOf(id),
                ["label"] = DisplayLabel(device, index),
                ["primary"] = Flag(monitor["primary"]) == true,
                ["panel"] = panel,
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

    /// <summary>"Display 2" for "\\.\DISPLAY2" (how Windows and the OLED tile name it); otherwise by its place.</summary>
    private static string DisplayLabel(string? deviceName, int index) =>
        "Display " + (deviceName != null && DisplayNumber().Match(deviceName) is { Success: true } number
            ? number.Groups[1].Value
            : index.ToString(System.Globalization.CultureInfo.InvariantCulture));

    /// <summary>The kitchen timers of the device's dashboard (timer widgets that are not sleep timers).</summary>
    private IReadOnlySet<string> KitchenTimerIds(Call c) =>
        RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).Where(TimerService.IsKitchen).Select(w => Text(w["id"])).OfType<string>().ToHashSet(StringComparer.Ordinal);

    /// <summary>A timer answer (<c>{ now, timers }</c>, TimerService.Read) with the timers of <paramref name="ids"/> only,
    /// each with its known plain fields.</summary>
    private static JsonObject KitchenTimers(JsonNode? answer, IReadOnlySet<string> ids)
    {
        var timers = new JsonObject();
        if ((answer as JsonObject)?["timers"] is JsonObject all)
            foreach (var (id, timer) in all)
                if (ids.Contains(id) && Pick(timer, "duration", "end", "remaining", "dndSet", "rang") is { } kept) timers[id] = kept;
        return new JsonObject { ["now"] = Number((answer as JsonObject)?["now"]) is { } now ? (long)now : null, ["timers"] = timers };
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
        if (Text(window["id"]) is not { Length: > 0 } id || Pick(window, "title", "process", "minimized") is not { } kept) return null;
        kept["id"] = c.Caller.Handles.Handle(WindowHandle, id);
        kept["icon"] = Text(window["icon"]) is { } icon && icon.StartsWith("https://icons" + RemoteFieldPolicy.ImageDomain + "/", StringComparison.Ordinal) ? icon : null;
        return kept;
    });

    /* ---------------- changes ---------------- */

    /// <summary>A monitor's brightness (0–100) through the PC controls' brightness tile; without "value" it is read.</summary>
    private async Task<JsonNode?> Brightness(Call c)
    {
        Offering(c, null, "brightness");
        var monitor = Resolve(c, MonitorHandle, "id");
        if (c.Args["value"] is null) return await Host("display.brightness", new() { ["id"] = monitor });
        var value = Arg.OptNumber(c.Args, "value") is { } given && double.IsFinite(given) && given is >= 0 and <= 100 ? (uint)Math.Round(given) : throw Arg.Invalid("value");
        Changing(c, Loc.T("Helligkeit", "Brightness"));
        return await Host("display.brightness", new() { ["id"] = monitor, ["value"] = value });
    }

    /// <summary>OLED protection: on with the widget's saved monitor, emergency key and "end on input" (the PC controls'
    /// tile: the only monitor besides EmberDeck's own), off again while the cover is on.</summary>
    private async Task<JsonNode?> ToggleOled(Call c)
    {
        var widget = Offering(c, "oled", "oled");
        var state = _hooks.Snapshot();
        var args = new JsonObject();
        if (Flag(state["oledActive"]) != true)
        {
            var config = Config(widget);
            var target = Text(Displays(state, Text(config["monitorId"]), true, id => id)["oledTarget"])
                ?? throw new InvalidOperationException(Loc.T("Kein Monitor für den OLED-Schutz gewählt. Am PC im Widget auswählen.",
                    "No monitor chosen for the OLED protection. Choose one in the widget on the PC."));
            args["id"] = target;
            args["key"] = Number(config["hotkey"]) is { } key && key is >= 1 and <= 255 ? (uint)key : DefaultOledKey;
            args["exitOnInput"] = Flag(config["exitOnInput"]) == true;
        }
        Changing(c, Loc.T("OLED-Schutz", "OLED protection"));
        return await Host("oled.toggle", args);
    }

    /// <summary>"Nicht stören" of the PC on or off: the panel switches it in its profile (host event "dnd"), which then
    /// reaches every device with the profile.</summary>
    private async Task<JsonNode?> SetDnd(Call c)
    {
        Offering(c, "dnd", "dnd");
        var on = Arg.Bool(c.Args, "on");
        Changing(c, Loc.T("„Nicht stören“", "“Do not disturb”"));
        return await Host("dnd.set", new() { ["on"] = on });
    }

    /// <summary>A power plan of the state (its handle, RemoteProjection.PowerPlan); the answer with handles again.</summary>
    private async Task<JsonNode?> SetPowerPlan(Call c)
    {
        Offering(c, "powerplan", "powerplan");
        var plan = Resolve(c, RemoteHandles.PowerPlan, "id");
        Changing(c, Loc.T("Energiesparplan", "Power plan"));
        var answer = await Host("power.setPlan", new() { ["id"] = plan });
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
    /// setting on the PC.</summary>
    private async Task<JsonNode?> KitchenTimer(Call c, string method)
    {
        var widget = Offering(c, "timer", null);
        var id = Text(widget["id"])!;
        var args = new JsonObject { ["id"] = id };
        switch (method)
        {
            case "timer.start": args["dnd"] = Flag(Config(widget)["timerDnd"]) == true; break;
            case "timer.set": args["minutes"] = Minutes(c.Args, 1, TimerService.MaxSeconds / 60); break;
            case "timer.extend": args["minutes"] = Minutes(c.Args, 0.5, 120); break;
        }
        Changing(c, Loc.T("Küchentimer", "Kitchen timer"));
        return KitchenTimers(await Host(method, args), new HashSet<string>(StringComparer.Ordinal) { id });
    }

    /// <summary>A window of the list to the front, by this session's handle only. The notice never names the window.</summary>
    private async Task<JsonNode?> FocusWindow(Call c)
    {
        Offering(c, "windows", null);
        var window = Resolve(c, WindowHandle, "id");
        Changing(c, Loc.T("Fenster nach vorne", "Window to the front"));
        return await Host("windows.focus", new() { ["id"] = window });
    }

    /* ---------------- helpers ---------------- */

    /// <summary>The widget the device names ("widget") when it is on its dashboard and offers this change: a widget of
    /// <paramref name="kind"/> (a timer: not a sleep timer; null: no widget of its own, as the brightness), or PC controls
    /// with the tile <paramref name="tile"/> (their own or the default tiles). Anything else: not granted.</summary>
    private JsonObject Offering(Call c, string? kind, string? tile) =>
        Arg.OptStr(c.Args, "widget") is { } id && DashboardWidget(c, id, kind, tile) is { } widget ? widget : throw RemoteRefused.NotGranted();

    private JsonObject? DashboardWidget(Call c, string id, string? kind, string? tile)
    {
        var widget = RemoteDashboard.Widgets(_savedProfile(), c.LayoutId).FirstOrDefault(w => Text(w["id"]) == id);
        if (widget == null) return null;
        var found = Text(widget["kind"]);
        if (kind != null && found == kind) return kind != "timer" || TimerService.IsKitchen(widget) ? widget : null;
        return tile != null && found == "controls" && ControlTiles(widget).Contains(tile) ? widget : null;
    }

    private static IEnumerable<string> ControlTiles(JsonObject widget) =>
        Config(widget)["controlTiles"] is JsonArray tiles ? tiles.Select(Text).OfType<string>() : DefaultControlTiles;

    private static double Minutes(JsonObject args, double min, double max) =>
        Arg.OptNumber(args, "minutes") is { } minutes && double.IsFinite(minutes) && minutes >= min && minutes <= max ? minutes : throw Arg.Invalid("minutes");

    /// <summary>A change on the PC from a device: never while the Windows session is locked or not at this screen (nobody
    /// would see it); the PC gets a notice naming the device (the PC actions' notice, "… – ausgelöst von …"), once per
    /// device and kind of change within <see cref="PcControlNoticeQuiet"/>.</summary>
    private void Changing(Call c, string what)
    {
        if (_hooks.SessionLocked()) throw RemoteRefused.Locked();
        var now = DateTimeOffset.UtcNow;
        var key = (c.Caller.Device.Id, what);
        lock (_pcControlNoticeAt)
        {
            if (_pcControlNoticeAt.TryGetValue(key, out var at) && now - at < PcControlNoticeQuiet) return;
            _pcControlNoticeAt[key] = now;
        }
        _hooks.PcAction?.Invoke(c.Caller, what);
    }

    private static JsonObject With(JsonObject target, string key, string value)
    {
        target[key] = value;
        return target;
    }

    [GeneratedRegex(@"DISPLAY(\d{1,3})$", RegexOptions.IgnoreCase)]
    private static partial Regex DisplayNumber();
}

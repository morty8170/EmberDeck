using System.Collections.Frozen;
using System.Text.RegularExpressions;

namespace EmberDeck.Services.Remote;

/// <summary>
/// The cleaned picture of the state and the profile a phone or tablet gets (E11, E12, E17, E18). Built anew from
/// <see cref="RemoteFieldPolicy"/>: only allowlisted keys, and within them only known fields of the expected kind (a
/// new field the host adds to an object stays on the PC as well). Windows ids become <see cref="RemoteHandles"/> (sensor
/// ids only in the parts that name a device, so the hardware card shows the same as in the preview), picture
/// addresses the session's capability path, agents only status and counts, shortcuts only id, label, icon and group, and
/// of the device layouts only the one assigned to the device. Never aliases the input (everything is copied). Pure: no
/// WPF, no I/O.
/// </summary>
public static partial class RemoteProjection
{
    private sealed record Ctx(RemoteScopes Scopes, RemoteHandles Handles, string ImageBase, IReadOnlySet<string>? HaEntities)
    {
        /// <summary>The pictures of the shortcuts with the name of the symbol beside each, for the buttons of own widgets that start one (a
        /// profile only).</summary>
        public IReadOnlyDictionary<string, (string Icon, string? Sign)>? Icons { get; init; }
        public bool Has(RemoteScopes needed) => RemoteFieldPolicy.Granted(Scopes, needed);
        public string Handle(string kind, string id) => Handles.Handle(kind, id);
    }

    /// <summary>The state a device may see: a full update (MainWindow.Poll).</summary>
    /// <param name="imageBase">The session's picture path, e.g. "/m/&lt;cap&gt;" (no trailing slash).</param>
    /// <param name="haEntities">The Home Assistant entities on the device's dashboard: haControls keeps only these and the
    /// calendars (with the Calendar data area). Null = every entity the host sends (no filter).</param>
    public static JsonObject Snapshot(JsonObject state, RemoteScopes scopes, RemoteHandles handles, string imageBase, IReadOnlySet<string>? haEntities = null) =>
        State(state, Context(scopes, handles, imageBase, haEntities));

    /// <summary>A push between two updates ("patch", only changed keys): the same rules; a key sent as null (cleared)
    /// stays null when the device may have it. Nothing left = an empty object (send nothing).</summary>
    public static JsonObject Patch(JsonObject patch, RemoteScopes scopes, RemoteHandles handles, string imageBase, IReadOnlySet<string>? haEntities = null) =>
        State(patch, Context(scopes, handles, imageBase, haEntities));

    /// <summary>The saved profile as a device may see it. Of profile.deviceLayouts only the layout whose id is
    /// <paramref name="layoutId"/> (none when null or gone); widgets of the views and of that layout's pages with the same
    /// field allowlist. The views: all of them without an assigned layout or while its automatic views are on (the
    /// default); with automatic views off only the start dashboard for an automatic layout and an empty one for an own layout
    /// (it has its own pages; without a start dashboard at all the page takes the PC for one that is not set up yet).</summary>
    public static JsonObject Profile(JsonNode profile, RemoteScopes scopes, RemoteHandles handles, string imageBase, string? layoutId, string? interfaceDesign = null)
    {
        var source = profile as JsonObject ?? throw new ArgumentException("The profile is not an object.", nameof(profile));
        var ctx = Context(scopes, handles, imageBase, null) with { Icons = Icons(source["shortcuts"]) };
        var assigned = layoutId != null && source["deviceLayouts"] is JsonArray layouts
            ? layouts.OfType<JsonObject>().FirstOrDefault(l => Str(l["id"]) == layoutId) : null;
        var views = assigned == null || RemoteDashboard.ShowsViews(assigned) ? RemoteFieldPolicy.Modes
            : Str(assigned["mode"]) == "custom" ? FrozenSet<string>.Empty : StartOnly;
        var shown = Layouts(source["layouts"], views, ctx);
        if (!views.Contains("standard")) shown["standard"] = new JsonArray();
        var output = new JsonObject { ["version"] = Scalar(source["version"]) ?? 1, ["layouts"] = shown };
        if (assigned != null) output["deviceLayouts"] = new JsonArray(DeviceLayout(assigned, ctx));
        // One that belongs to one place only (a program's page, a button of an own widget) stays on the PC unless a card shows it.
        var chosen = new[] { shown, output["deviceLayouts"] }.SelectMany(Cards).SelectMany(w => w["config"]?["shortcutIds"] as JsonArray ?? []).Select(Str).ToHashSet(StringComparer.Ordinal);
        output["shortcuts"] = Each(source["shortcuts"], s => IsOwn(s) && !chosen.Contains(Str(s["id"])) ? null : Shortcut(s, ctx)) ?? [];
        var settings = Settings(source["settings"], ctx);
        if (RemoteDevice.DesignOrNull(interfaceDesign) is { } design) settings["interfaceDesign"] = design;
        output["settings"] = settings;
        Scrub(output, ctx);
        return output;
    }

    private static readonly FrozenSet<string> StartOnly = new[] { "standard" }.ToFrozenSet(StringComparer.Ordinal);

    private static Ctx Context(RemoteScopes scopes, RemoteHandles handles, string imageBase, IReadOnlySet<string>? haEntities)
    {
        ArgumentNullException.ThrowIfNull(handles);
        if (imageBase is null || !ImageBasePattern().IsMatch(imageBase)) throw new ArgumentException("Invalid picture path.", nameof(imageBase));
        return new Ctx(scopes, handles, imageBase, haEntities);
    }

    /* ---------------- state ---------------- */

    private static JsonObject State(JsonObject input, Ctx ctx)
    {
        ArgumentNullException.ThrowIfNull(input);
        var output = new JsonObject();
        foreach (var (key, value) in input)
        {
            if (!RemoteFieldPolicy.SnapshotKeys.TryGetValue(key, out var needed) || !ctx.Has(needed) || !Projectors.TryGetValue(key, out var project)) continue;
            output[key] = value is null ? null : project(value, ctx);
        }
        Scrub(output, ctx);
        return output;
    }

    private static readonly FrozenDictionary<string, Func<JsonNode, Ctx, JsonNode?>> Projectors = new Dictionary<string, Func<JsonNode, Ctx, JsonNode?>>
    {
        ["time"] = (n, _) => Scalar(n),
        ["sensors"] = (n, c) => Each(n, s => Pick(s, "name", "group", "kind", "unit", "value", "min", "max") is { } sensor
            ? Str(s["id"]) is { } id ? With(sensor, "id", SensorId(id, c)) : sensor : null),
        ["sensorError"] = (n, _) => Text(n),
        ["sensorsAt"] = (n, _) => Scalar(n),
        ["sensorsStale"] = (n, _) => Scalar(n),
        ["cpuTemperatureIssue"] = (n, _) => Text(n),
        ["hardwareNames"] = (n, _) => Pick(n, "cpu", "memory"),
        // Without "name": the connection's name (Wi-Fi network, a name given by hand) stays on the PC (ruling R46); the kind
        // of connection (wireless) and the measurements go.
        ["network"] = (n, _) => Pick(n, "connected", "wireless", "linkMbps", "downBytes", "upBytes", "pingRouter", "pingInternet", "lossPercent"),
        ["storage"] = (n, _) => Storage(n),
        ["batteries"] = Batteries,
        ["powerPlan"] = PowerPlan,
        // The hardware detail views (RemoteProjection.Hardware.cs).
        ["speedtest"] = (n, _) => SpeedTest(n),
        ["processes"] = Processes,
        ["audio"] = Audio,
        ["audioError"] = (n, _) => Text(n),
        ["media"] = Media,
        ["mediaError"] = (n, _) => Text(n),
        ["mediaLast"] = MediaLast,
        ["sleepTimer"] = (n, _) => Pick(n, "active", "mode", "paused", "endsAt", "left", "total", "fade", "fading", "estimated"),
        ["game"] = Game,
        ["fps"] = (n, _) => Fps(n),
        ["haStatus"] = (n, _) => Text(n) ?? "Home Assistant ist nicht erreichbar.",
        ["haControls"] = HaControls,
        ["codex"] = (n, _) => Agent(n),
        ["claude"] = (n, _) => Agent(n),
        ["agentActivity"] = (n, _) => Scalar(n),
        ["discord"] = Discord,
        ["discordSpeaking"] = (n, c) => Ids(n, RemoteHandles.DiscordUser, c),
    }.ToFrozenDictionary(StringComparer.Ordinal);

    /// <summary>State keys with a projection (the test compares them with <see cref="RemoteFieldPolicy.SnapshotKeys"/>).</summary>
    internal static IEnumerable<string> ProjectedKeys => Projectors.Keys;

    /// <summary>A sensor id as a device gets it, the same in the state and in a widget's sensorIds (both only with the
    /// data area System). The hardware card recognises the processor, graphics card and memory rows by the structure of
    /// the id, EmberDeck's own ("windows/ram/total") and LibreHardwareMonitor's ("/gpu-nvidia/0/load/0": kind of hardware,
    /// its number, sensor type, number), so a part that is a known word (<see cref="RemoteFieldPolicy.SensorIdWords"/>) or
    /// a number of at most three digits stays as it is; any other part (the device path in the integrated graphics' id, a
    /// drive letter, an unknown word) becomes a handle of its own. Without that the device found no CPU, GPU or RAM row and
    /// showed neither model names nor the RAM's use (first test on an iPhone; ruling R46).</summary>
    private static string SensorId(string id, Ctx ctx)
    {
        if (id.Length > 512) return ctx.Handle(RemoteHandles.Sensor, id);
        var parts = id.Split('/');
        for (var i = 0; i < parts.Length; i++)
        {
            // The empty part before a leading slash ("/gpu-nvidia/…").
            if (i == 0 && parts[i].Length == 0 && parts.Length > 1) continue;
            if (!RemoteFieldPolicy.SensorIdWords.Contains(parts[i]) && !SmallNumberPattern().IsMatch(parts[i])) parts[i] = ctx.Handle(RemoteHandles.Sensor, parts[i]);
        }
        return string.Join('/', parts);
    }

    private static JsonObject With(JsonObject target, string key, string value)
    {
        target[key] = value;
        return target;
    }

    private static JsonObject? Storage(JsonNode node)
    {
        if (node is not JsonObject o) return null;
        var storage = new JsonObject();
        // The drive letter goes (it tells the drives apart); the label a person gave the drive does not (ruling R46): an
        // empty label, so the device shows the drive's model or kind in its own language instead (SystemWidgets.tsx).
        Put(storage, o, "drives", d => Each(d, drive => Pick(drive, "letter", "format", "total", "free", "media", "model", "bus", "health", "temperature", "temperatureIssue", "life", "read", "write", "ready") is { } kept
            ? With(kept, "label", "") : null));
        Put(storage, o, "at", Scalar);
        Put(storage, o, "loading", Scalar);
        Put(storage, o, "error", Text);
        return storage;
    }

    private static JsonNode? Batteries(JsonNode node, Ctx ctx)
    {
        if (node is not JsonObject o) return null;
        var batteries = new JsonObject();
        // The name of a battery device (often a Bluetooth name a person gave it, "<Name>'s headset") stays on the PC
        // (ruling R46): an empty name, so the device shows the kind (mouse, keyboard, headset, controller …) in its own
        // language instead (SystemWidgets.tsx); the same for devices found whose battery cannot be read.
        Put(batteries, o, "devices", d => Each(d, device => WithId(Pick(device, "type", "connection", "level", "charging", "connected", "source", "approximate") is { } kept
            ? With(kept, "name", "") : null, device, "id", RemoteHandles.Battery, ctx)));
        Put(batteries, o, "unsupported", u => Each(u, item => item is JsonObject ? new JsonObject { ["name"] = "", ["reason"] = Text(item["reason"]) } : null));
        Put(batteries, o, "at", Scalar);
        Put(batteries, o, "error", Text);
        Put(batteries, o, "failedProviders", f => Strings(f));
        return batteries;
    }

    private static JsonNode? PowerPlan(JsonNode node, Ctx ctx)
    {
        if (node is not JsonObject o) return null;
        var power = new JsonObject();
        Put(power, o, "active", a => Str(a) is { } active ? ctx.Handle(RemoteHandles.PowerPlan, active) : null);
        Put(power, o, "plans", p => Each(p, plan => WithId(Pick(plan, "name", "builtIn"), plan, "id", RemoteHandles.PowerPlan, ctx)));
        Put(power, o, "error", Text);
        return power;
    }

    private static JsonNode? Audio(JsonNode node, Ctx ctx)
    {
        if (node is not JsonObject o) return null;
        var audio = new JsonObject();
        Put(audio, o, "devices", list => Each(list, d => d is not JsonObject || Str(d["id"]) is null ? null
            : WithId(Pick(d, "name", "flow", "volume", "mute", "active", "communications"), d, "id", RemoteHandles.AudioDevice, ctx)));
        Put(audio, o, "sessions", list => Each(list, s => s is not JsonObject || Str(s["id"]) is null ? null : AudioSession(s, ctx)));
        Put(audio, o, "levels", Scalar);
        return audio;
    }

    /// <summary>A program's session: its id carries the program's full path, so it goes as a handle; the process id is no
    /// business of the device. That the program uses the microphone ("mic") stays on the PC, and which one is the running
    /// game goes only with the data area Spiele (its title is the program's name like any other).</summary>
    private static JsonObject? AudioSession(JsonNode session, Ctx ctx)
    {
        if (Pick(session, "name", "playing", "volume", "mute", "heard", "lead", "system", "helper") is not { } kept) return null;
        if (AppId(session["title"]) is { } title) kept["title"] = title;
        if (AppId(session["owner"]) is { } owner) kept["owner"] = owner;
        if (Str(session["icon"]) is { } icon && WindowIcon(icon) && Image(icon, ctx) is { } picture) kept["icon"] = picture;
        if (ctx.Has(RemoteScopes.Games) && session["game"] is { } game) kept["game"] = Scalar(game);
        return WithId(WithId(kept, session, "id", RemoteHandles.AudioSession, ctx), session, "deviceId", RemoteHandles.AudioDevice, ctx);
    }

    private static JsonNode? Media(JsonNode node, Ctx ctx)
    {
        if (Pick(node, "available", "appName", "title", "artist", "album", "playing", "position", "positionAt", "duration", "shuffle", "repeat", "chosen") is not { } media) return null;
        if (node["source"] is { } source) media["source"] = MediaId(source, ctx);
        if (node["cover"] is { } cover) media["cover"] = Image(Str(cover), ctx);
        if (node["controls"] is { } controls) media["controls"] = Pick(controls, "play", "next", "previous", "seek", "shuffle", "repeat");
        if (node["sessions"] is { } sessions) media["sessions"] = Strings(sessions, id => MediaId(id, ctx));
        // The host's own names of known music apps, one for each player ("" for any other): a handle says nothing to a person.
        if (node["sessionNames"] is { } names) media["sessionNames"] = Strings(names);
        // The program in the mixer: a process name in lower case, which the device has with the audio sessions anyway.
        if (AppId(node["mixer"]) is { } mixer) media["mixer"] = mixer;
        return media;
    }

    private static JsonNode? MediaLast(JsonNode node, Ctx ctx)
    {
        if (Pick(node, "title", "artist", "album", "appName", "at") is not { } last) return null;
        if (node["cover"] is { } cover) last["cover"] = Image(Str(cover), ctx);
        if (node["source"] is { } source) last["source"] = MediaId(source, ctx);
        if (node["app"] is { } app) last["app"] = MediaId(app, ctx);
        return last;
    }

    /// <summary>A player's id as it is (the interface recognises players by it, e.g. Spotify), or a handle when it names
    /// a place on the disk (Win32 players report "{known folder}\path\player.exe"); media.source resolves the handle.</summary>
    private static string? MediaId(JsonNode? node, Ctx ctx) =>
        Str(node) is not { } id ? null : RemoteFieldPolicy.LocalPath(id) ? ctx.Handle(RemoteHandles.MediaSource, id) : id;

    private static JsonNode? Game(JsonNode node, Ctx ctx)
    {
        // Without "process": the program's file name or path.
        if (Pick(node, "title", "source") is not { } game) return null;
        game["id"] = AppId(node["id"]);
        if (node["artwork"] is { } artwork) game["artwork"] = Image(Str(artwork), ctx);
        return game;
    }

    private static JsonNode? Fps(JsonNode node)
    {
        if (Pick(node, "value", "low1", "low01", "frameTime", "source", "needsPermission") is not { } fps) return null;
        if (node["frames"] is { } frames) fps["frames"] = Each(frames, Scalar);
        if (node["status"] is { } status) fps["status"] = Text(status);
        return fps;
    }

    private static JsonNode? HaControls(JsonNode node, Ctx ctx) => Each(node, control =>
    {
        if (control is not JsonObject c || Str(c["id"]) is not { } id || !EntityPattern().IsMatch(id)) return null;
        var domain = Str(c["domain"]);
        var calendar = id.StartsWith("calendar.", StringComparison.Ordinal) || domain == "calendar";
        // Calendars are not picked per widget: the calendar widget lists every calendar (like the panel, which always gets
        // them all), so they pass the dashboard filter and need the Calendar data area instead.
        if (ctx.HaEntities != null && !calendar && !ctx.HaEntities.Contains(id)) return null;
        if (calendar && !ctx.Has(RemoteScopes.Calendar)) return null;
        var kept = new JsonObject { ["id"] = id, ["domain"] = domain, ["state"] = Str(c["state"]), ["name"] = Str(c["name"]) };
        if (c["attributes"] is JsonObject attributes)
        {
            var allowed = new JsonObject();
            foreach (var (key, value) in attributes)
                if (RemoteFieldPolicy.HaAttributeKeys.Contains(key) && Plain(value) is { } plain) allowed[key] = plain;
            kept["attributes"] = allowed;
        }
        return kept;
    });

    /// <summary>An agent as status and counts only: no titles, prompts, folders, output, plans, models or accounts.</summary>
    private static JsonNode? Agent(JsonNode node)
    {
        if (node is not JsonObject o) return null;
        var sessions = (o["sessions"] as JsonArray ?? []).OfType<JsonObject>().Select(s => Str(s["status"])).ToList();
        var agent = new JsonObject { ["status"] = Text(o["status"]) ?? "Nicht verbunden" };
        Put(agent, o, "installed", Scalar);
        agent["sessionCount"] = sessions.Count;
        agent["activeCount"] = sessions.Count(s => s is "starting" or "running" or "waiting");
        agent["waitingCount"] = sessions.Count(s => s is "waiting");
        // The usage limits belong to the AI agents' data area as well (Android app plan E10; RemoteProjection.Data.cs).
        AgentLimits(agent, o);
        return agent;
    }

    private static JsonNode? Discord(JsonNode node, Ctx ctx)
    {
        if (node is not JsonObject o) return null;
        // Without the text channels (never to a device), the community check, guild ids and avatar hashes. The pictures of a call share one
        // room (RemoteCallPictures): the whole state goes out again with every change of it.
        var room = new RemoteCallPictures();
        var discord = new JsonObject();
        Put(discord, o, "ready", Scalar);
        Put(discord, o, "message", Text);
        Put(discord, o, "user", u => u is JsonObject user ? DiscordUser(user, ctx, room.Own) : null);
        Put(discord, o, "voice", v =>
        {
            if (v is not JsonObject voice) return null;
            var channel = new JsonObject();
            Put(channel, voice, "id", id => Str(id) is { } text ? ctx.Handle(RemoteHandles.DiscordChannel, text) : null);
            Put(channel, voice, "name", n => Str(n));
            Put(channel, voice, "since", since => Time(since));
            // The call's server, whether or not it is one of the favourites: its name, its logo in small, and the handle "channels" takes.
            Put(channel, voice, "guild", g => g is JsonObject guild && Str(guild["id"]) is { } server
                ? new JsonObject { ["id"] = ctx.Handle(RemoteHandles.DiscordGuild, server), ["name"] = RemoteCommandTable.DiscordName(guild["name"]), ["icon"] = RemoteCallPictures.Logo(Str(guild["icon"])) } : null);
            Put(channel, voice, "voice_states", list => Each(list, member =>
            {
                if (member is not JsonObject m) return null;
                var kept = new JsonObject();
                Put(kept, m, "nick", n => Str(n));
                Put(kept, m, "mute", Scalar);
                Put(kept, m, "user", u => u is JsonObject user ? DiscordUser(user, ctx, room.Person) : null);
                Put(kept, m, "voice_state", s => Pick(s, "mute", "deaf", "self_mute", "self_deaf", "suppress"));
                return kept;
            }));
            return channel;
        });
        Put(discord, o, "audio", a =>
        {
            if (a is not JsonObject audio) return null;
            var kept = Pick(audio, "mute", "deaf")!;
            Put(kept, audio, "input", i =>
            {
                var input = Pick(i, "volume");
                if (input != null && DiscordMicrophone(i["device_id"], ctx) is { } microphone) input["device_id"] = microphone;
                return input;
            });
            Put(kept, audio, "output", i => Pick(i, "volume"));
            return kept;
        });
        return discord;
    }

    /// <summary>Which microphone Discord uses, for the device's microphone key (discord/micTruth.ts): "default" for the usual one of Windows, else
    /// the handle the same microphone has among the sound devices, for a device that may see those (Discord names a microphone by
    /// Windows' own id). null: anything else, so the key knows that it does not know. The list of all and their names stay here.</summary>
    private static string? DiscordMicrophone(JsonNode? id, Ctx ctx) => Str(id) switch
    {
        "default" or "communications" => "default",
        { } chosen when ctx.Has(RemoteScopes.Media) && MicrophonePattern().IsMatch(chosen) => ctx.Handle(RemoteHandles.AudioDevice, chosen),
        _ => null,
    };

    private static JsonObject DiscordUser(JsonObject user, Ctx ctx, Func<string?, string?> picture)
    {
        var kept = new JsonObject();
        Put(kept, user, "id", id => Str(id) is { } text ? ctx.Handle(RemoteHandles.DiscordUser, text) : null);
        Put(kept, user, "username", n => Str(n));
        Put(kept, user, "global_name", n => Str(n));
        Put(kept, user, "avatarData", a => picture(Str(a)));
        return kept;
    }

    /* ---------------- profile ---------------- */

    private static JsonObject Layouts(JsonNode? node, IReadOnlySet<string> views, Ctx ctx)
    {
        var layouts = new JsonObject();
        if (node is not JsonObject o) return layouts;
        foreach (var (mode, pages) in o)
            if (RemoteFieldPolicy.Modes.Contains(mode) && views.Contains(mode)) layouts[mode] = Each(pages, p => Page(p, ctx)) ?? [];
        return layouts;
    }

    private static JsonNode? Page(JsonNode page, Ctx ctx)
    {
        if (page is not JsonObject p) return null;
        var kept = new JsonObject { ["id"] = Str(p["id"]), ["name"] = Str(p["name"]), ["widgets"] = Each(p["widgets"], w => Widget(w, ctx)) ?? [] };
        // The fine raster (24 × 12, 0.30.0): without the mark a device would read the places as 12 × 6.
        if (p["fine"] is JsonValue fine && fine.TryGetValue<bool>(out var isFine) && isFine) kept["fine"] = true;
        return kept;
    }

    private static JsonNode? Widget(JsonNode widget, Ctx ctx)
    {
        if (Pick(widget, "id", "kind", "x", "y", "w", "h") is not { } w) return null;
        if (widget["portrait"] is { } portrait) w["portrait"] = Pick(portrait, "x", "y", "w", "h");
        w["config"] = Config(widget["config"], ctx);
        return w;
    }

    private static JsonObject Config(JsonNode? node, Ctx ctx)
    {
        var config = new JsonObject();
        if (node is not JsonObject o) return config;
        foreach (var (key, value) in o)
        {
            if (!RemoteFieldPolicy.WidgetConfigKeys.TryGetValue(key, out var needed) || !ctx.Has(needed)) continue;
            if (value is null) config[key] = null;
            else if (ConfigField(key, value, ctx) is { } kept) config[key] = kept;
        }
        return config;
    }

    /// <summary>A widget field: the object-valued ones with their known fields (featureConfig.ts), ids as handles, every
    /// other one only as a plain value or a list of plain values; anything else is left out.</summary>
    private static JsonNode? ConfigField(string key, JsonNode value, Ctx ctx) => key switch
    {
        "sensorIds" => Strings(value, item => Str(item) is { } id ? SensorId(id, ctx) : null),
        "batteryDevices" => Ids(value, RemoteHandles.Battery, ctx),
        "powerPlans" => Ids(value, RemoteHandles.PowerPlan, ctx),
        // feeds.read takes the addresses from the saved profile: a feed's address (perhaps with a token) stays here.
        "newsFeeds" => Each(value, f => Pick(f, "id", "title", "category")),
        "notes" => Each(value, n => Pick(n, "id", "title", "text", "updated")),
        "lists" => Each(value, l =>
        {
            if (Pick(l, "id", "title") is not { } list) return null;
            Put(list, (JsonObject)l, "items", items => Each(items, i => Pick(i, "id", "text", "done")));
            return list;
        }),
        "photoSource" => Pick(value, "id", "name", "kind"),
        // The world clock's further places: an IANA zone and the own name, nothing else (featureConfig.ts).
        "clockZones" => Each(value, z => Pick(z, "zone", "label")),
        "marketSymbols" => Each(value, m => Pick(m, "id", "kind", "symbol", "name", "above", "below")),
        // Built widgets without targets (RemoteProjection.Launch.cs, lane L8b).
        "custom" => BuiltWidget(value, ctx),
        // Data area "Steam-Freunde" (RemoteFieldPolicy.Data.cs): SteamID64s only (RemoteProjection.Data.cs).
        "friendFavorites" => FriendIds(value),
        _ => Plain(value),
    };

    private static JsonObject DeviceLayout(JsonObject layout, Ctx ctx)
    {
        var kept = new JsonObject();
        foreach (var (key, value) in layout)
        {
            if (!RemoteFieldPolicy.DeviceLayoutKeys.Contains(key)) continue;
            if (value is null) { kept[key] = null; continue; }
            var projected = key switch
            {
                "pages" => Each(value, p => Page(p, ctx)),
                "hidden" => Strings(value),
                // The clock screen saver's design and info lines (0.34): plain values only, like the rest.
                "standby" => Pick(value, "dimNight", "saver", "saverMinutes", "shift", "clockDesign", "infoDate", "infoWeather", "infoCalendar"),
                _ => Scalar(value),
            };
            if (projected != null) kept[key] = projected;
        }
        return kept;
    }

    /// <summary>Every widget below, wherever its pages lie.</summary>
    private static IEnumerable<JsonObject> Cards(JsonNode? node) => node switch
    {
        JsonObject o when o["widgets"] is JsonArray widgets => widgets.OfType<JsonObject>(),
        JsonObject o => o.SelectMany(p => Cards(p.Value)),
        JsonArray a => a.SelectMany(Cards),
        _ => [],
    };
    /// <summary>The picture of each shortcut that has one, by its id.</summary>
    private static Dictionary<string, (string Icon, string? Sign)> Icons(JsonNode? shortcuts)
    {
        var icons = new Dictionary<string, (string, string?)>(StringComparer.Ordinal);
        foreach (var shortcut in (shortcuts as JsonArray ?? []).OfType<JsonObject>())
            if (Str(shortcut["id"]) is { } id && Str(shortcut["icon"]) is { } icon) icons.TryAdd(id, (icon, Str(shortcut["sign"])));
        return icons;
    }
    private static bool IsOwn(JsonNode shortcut) => shortcut["own"] is JsonValue own && own.TryGetValue<bool>(out var yes) && yes;

    private static JsonNode? Shortcut(JsonNode node, Ctx ctx)
    {
        // Never the target, arguments, folder, steps or type: only what the tile shows.
        if (node is not JsonObject s || Str(s["id"]) is not { } id) return null;
        var shortcut = new JsonObject { ["id"] = id, ["label"] = Str(s["label"]) ?? "" };
        if (Str(s["icon"]) is { } icon && (DataImage(icon, 700_000) ?? Image(icon, ctx)) is { } shown) shortcut["icon"] = shown;
        if (Str(s["sign"]) is { } sign && SignName().IsMatch(sign)) shortcut["sign"] = sign;
        if (Str(s["group"]) is { } group) shortcut["group"] = group;
        if (IsOwn(s)) shortcut["own"] = true;
        return shortcut;
    }

    private static JsonObject Settings(JsonNode? node, Ctx ctx)
    {
        var settings = new JsonObject();
        if (node is not JsonObject o) return settings;
        foreach (var (key, value) in o)
        {
            if (!RemoteFieldPolicy.SettingsKeys.TryGetValue(key, out var rule)) continue;
            switch (rule)
            {
                case RemoteSetting.Keep:
                    if (key == "interfaceDesign" && value is null) break;
                    if (value is null) settings[key] = null;
                    else if (KeptSetting(key, value) is { } kept) settings[key] = kept;
                    break;
                case RemoteSetting.Neutral: settings[key] = NeutralValue(key); break;
                case RemoteSetting.Reduced:
                    if (key == "games" && !ctx.Has(RemoteScopes.Games) || key == "musicAppsHidden" && !ctx.Has(RemoteScopes.Media)) break;
                    settings[key] = Reduced(key, value, ctx);
                    break;
            }
        }
        return settings;
    }

    /// <summary>A <see cref="RemoteSetting.Keep"/> setting: the object-valued ones with their known fields (types.ts),
    /// lists of names as strings, every other one only as a plain value; anything else is left out.</summary>
    private static JsonNode? KeptSetting(string key, JsonNode value) => key switch
    {
        "interfaceDesign" => RemoteDevice.DesignOrNull(Str(value)),
        "colors" => Colors(value),
        "decor" => Decor(value),
        "evening" => Pick(value, "enabled", "from", "to", "brightness"),
        "pages" => PageOptions(value),
        // Theme id per view, only for the known views.
        "modeThemes" => value is JsonObject map ? StringMap(map, RemoteFieldPolicy.Modes) : null,
        "dockItems" or "notificationSources" => Strings(value),
        _ => Scalar(value),
    };

    private static JsonObject? Colors(JsonNode value) => Pick(value, "enabled", "card", "window", "particles", "hue", "chroma");

    private static JsonObject? Decor(JsonNode value) => Pick(value, "scheme", "particles", "amount", "mascot", "cardDecor", "feedback", "motion", "logo");

    private static JsonObject? PageOptions(JsonNode value)
    {
        if (Pick(value, "gamingLibrary", "gamingQuick", "mediaOutput", "discordTiles", "standbyWeather", "standbyCalendar", "standbyStatus", "standbySeconds",
            "codexHintOff", "claudeHintOff") is not { } options) return null;
        Put(options, (JsonObject)value, "gamingStats", stats => Strings(stats));
        return options;
    }

    /// <summary>The value sent for a <see cref="RemoteSetting.Neutral"/> setting.</summary>
    internal static JsonNode? NeutralValue(string key) => key switch
    {
        "uiScale" => 1,
        "displayId" => "",
        "fullscreen" => false,
        "gameProcesses" => new JsonArray(),
        "sound" => false,
        _ => null,
    };

    private static JsonNode? Reduced(string key, JsonNode? value, Ctx ctx) => key switch
    {
        "weather" => Weather(value, ctx),
        "backgroundMedia" => Background(value, ctx),
        "themes" => Each(value, theme => theme is not JsonObject t ? null : new JsonObject
        {
            ["id"] = Str(t["id"]),
            ["name"] = Str(t["name"]),
            ["values"] = ThemeValues(t["values"], ctx),
        }),
        // Favourites, hidden and renamed games by library id; never the games added by hand (their paths).
        "games" => Games(value),
        // Ids of the host's own catalogue (MusicService).
        "musicAppsHidden" => Strings(value),
        _ => null,
    };

    private static JsonObject? Games(JsonNode? node)
    {
        if (node is not JsonObject g) return null;
        var games = new JsonObject();
        Put(games, g, "favorites", f => Strings(f));
        Put(games, g, "hidden", h => Strings(h));
        Put(games, g, "renamed", r => r is JsonObject renamed ? StringMap(renamed) : null);
        return games;
    }

    /// <summary>The weather place for the Weather data area, with coordinates rounded to 0.1° (a few kilometres: the
    /// town, never a house typed in by hand). weather.read takes the exact place from the saved profile. Without the data
    /// area: switched off.</summary>
    private static JsonObject? Weather(JsonNode? node, Ctx ctx)
    {
        if (node is not JsonObject w) return null;
        var unit = Str(w["unit"]) is "fahrenheit" ? "fahrenheit" : "celsius";
        if (!ctx.Has(RemoteScopes.Weather))
            return new JsonObject { ["enabled"] = false, ["name"] = "", ["latitude"] = 0, ["longitude"] = 0, ["unit"] = unit };
        return new JsonObject
        {
            ["enabled"] = Scalar(w["enabled"]),
            ["name"] = Str(w["name"]) ?? "",
            ["latitude"] = Coarse(w["latitude"]),
            ["longitude"] = Coarse(w["longitude"]),
            ["unit"] = unit,
        };
    }

    private static double Coarse(JsonNode? node) =>
        node is JsonValue v && v.TryGetValue<double>(out var d) && double.IsFinite(d) ? Math.Round(d, 1) : 0;

    /// <summary>A picture background with its address rewritten; videos, slideshows and Wallpaper Engine wallpapers stay
    /// on the PC (E12): null, the device shows the drawn motif.</summary>
    private static JsonObject? Background(JsonNode? node, Ctx ctx) =>
        node is JsonObject b && Str(b["type"]) == "image" && Image(Str(b["url"]), ctx) is { } url
            ? new JsonObject { ["type"] = "image", ["url"] = url, ["name"] = "" }
            : null;

    private static JsonObject ThemeValues(JsonNode? node, Ctx ctx)
    {
        var values = new JsonObject();
        if (node is not JsonObject o) return values;
        foreach (var (key, value) in o)
        {
            if (!RemoteFieldPolicy.ThemeValueKeys.Contains(key)) continue;
            if (value is null) { values[key] = null; continue; }
            var kept = key switch
            {
                "backgroundMedia" => Background(value, ctx),
                "colors" => Colors(value),
                "decor" => Decor(value),
                _ => Scalar(value),
            };
            // A background that stays on the PC is sent as null (drawn motif); anything else unknown is left out.
            if (kept != null || key == "backgroundMedia") values[key] = kept;
        }
        return values;
    }

    /* ---------------- pictures ---------------- */

    /// <summary>https://&lt;art&gt;.emberdeck.local/&lt;path&gt; of an allowlisted picture host as
    /// &lt;imageBase&gt;/&lt;art&gt;/&lt;path&gt;; anything else (another host, port or scheme, a path leaving its folder,
    /// a host of a data area the device lacks) is null.</summary>
    private static string? Image(string? url, Ctx ctx)
    {
        const string scheme = "https://";
        if (url is null || url.Length > 2048 || !url.StartsWith(scheme, StringComparison.Ordinal)) return null;
        var slash = url.IndexOf('/', scheme.Length);
        if (slash < 0) return null;
        var host = url[scheme.Length..slash];
        if (!host.EndsWith(RemoteFieldPolicy.ImageDomain, StringComparison.Ordinal)) return null;
        var art = host[..^RemoteFieldPolicy.ImageDomain.Length];
        if (!RemoteFieldPolicy.ImageHosts.TryGetValue(art, out var needed) || !ctx.Has(needed)) return null;
        var tail = url[(slash + 1)..];
        if (!ImageTailPattern().IsMatch(tail) || EncodedSeparatorPattern().IsMatch(tail)) return null;
        if (tail.Split('?')[0].Split('/').Any(segment => segment is "." or "..")) return null;
        return $"{ctx.ImageBase}/{art}/{tail}";
    }

    /// <summary>An embedded picture (data URI) of at most <paramref name="max"/> characters as it is, else null.</summary>
    internal static string? DataImage(string? value, int max) =>
        value != null && value.Length <= max && DataImagePattern().IsMatch(value) ? value : null;

    /// <summary>Last line after the field allowlist, over every string left in the output (all of them plain values of
    /// allowed fields by now, e.g. a title or a note the user typed): one that is an address of the dashboard's own hosts
    /// (http(s)://emberdeck.local or *.emberdeck.local) is rewritten to the capability path or, when not allowed, removed;
    /// a file: address is removed. Other text is left as it is.</summary>
    private static void Scrub(JsonNode? node, Ctx ctx)
    {
        switch (node)
        {
            case JsonObject o:
                foreach (var key in o.Select(p => p.Key).ToList())
                {
                    if (o[key] is JsonValue v && v.TryGetValue<string>(out var s)) { if (Clean(s, ctx) is var c && !ReferenceEquals(c, s)) o[key] = c; }
                    else Scrub(o[key], ctx);
                }
                break;
            case JsonArray a:
                for (var i = 0; i < a.Count; i++)
                {
                    if (a[i] is JsonValue v && v.TryGetValue<string>(out var s)) { if (Clean(s, ctx) is var c && !ReferenceEquals(c, s)) a[i] = c; }
                    else Scrub(a[i], ctx);
                }
                break;
        }
    }

    /// <summary>A program icon of the PC's icon host (https://icons.emberdeck.local/…, IconStore) – the only icon address a
    /// window of the window switcher (RemoteCommands.PcControl.cs) or a program of the mixer may carry to a device; the
    /// answer's scrubbing then rewrites it like every picture of EmberDeck's own hosts. The picture domain stays in this file (build policy).</summary>
    internal static bool WindowIcon(string? value) =>
        value != null && value.StartsWith("https://icons" + RemoteFieldPolicy.ImageDomain + "/", StringComparison.Ordinal);

    private static string? Clean(string value, Ctx ctx)
    {
        if (value.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) return null;
        var start = value.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? 8 : value.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ? 7 : 0;
        if (start == 0) return value;
        var end = value.IndexOfAny(['/', '?', '#', '\\'], start);
        var authority = (end < 0 ? value[start..] : value[start..end]).ToLowerInvariant();
        var host = authority[(authority.LastIndexOf('@') + 1)..];
        if (host.LastIndexOf(':') is var colon and >= 0) host = host[..colon];
        return host == "emberdeck.local" || host.EndsWith(RemoteFieldPolicy.ImageDomain, StringComparison.Ordinal) ? Image(value, ctx) : value;
    }

    /* ---------------- helpers ---------------- */

    /// <summary>A JSON string, number, true, false or null; never a value that wraps an object or a list.</summary>
    private static bool IsPlain(JsonNode? node) =>
        node is JsonValue value && value.GetValueKind() is JsonValueKind.String or JsonValueKind.Number or JsonValueKind.True or JsonValueKind.False or JsonValueKind.Null;

    /// <summary>A copy of a plain value (<see cref="IsPlain"/>), else null.</summary>
    private static JsonNode? Scalar(JsonNode? node) => IsPlain(node) ? node!.DeepClone() : null;

    /// <summary>A plain value, or a list with only its plain values; objects and anything nested are left out.</summary>
    private static JsonNode? Plain(JsonNode? node) => node is JsonArray ? Each(node, Scalar) : Scalar(node);

    private static string? Str(JsonNode? node) => node is JsonValue value && value.TryGetValue<string>(out var text) ? text : null;

    private static JsonNode? Text(JsonNode? node) => RemoteFieldPolicy.SafeText(Str(node));

    /// <summary>A player's or game's id, unless it names a place on the disk.</summary>
    private static string? AppId(JsonNode? node) => Str(node) is { } id && !RemoteFieldPolicy.LocalPath(id) ? id : null;

    /// <summary>The named fields of an object that hold a plain value (or null); any other field, and a field holding an
    /// object or a list, is left out.</summary>
    private static JsonObject? Pick(JsonNode? node, params string[] keys)
    {
        if (node is not JsonObject source) return null;
        var picked = new JsonObject();
        foreach (var key in keys)
            if (source.TryGetPropertyValue(key, out var value) && (value is null || IsPlain(value))) picked[key] = value?.DeepClone();
        return picked;
    }

    /// <summary>Field <paramref name="key"/> of <paramref name="source"/> through <paramref name="map"/>, when the source
    /// has it (a null stays null); an absent field stays absent.</summary>
    private static void Put(JsonObject target, JsonObject source, string key, Func<JsonNode, JsonNode?> map)
    {
        if (source.TryGetPropertyValue(key, out var value)) target[key] = value is null ? null : map(value);
    }

    /// <summary>Adds the handle of <paramref name="source"/>'s id field <paramref name="key"/> to <paramref name="target"/>.</summary>
    private static JsonObject? WithId(JsonObject? target, JsonNode source, string key, string kind, Ctx ctx)
    {
        if (target != null && Str(source[key]) is { } id) target[key] = ctx.Handle(kind, id);
        return target;
    }

    private static JsonArray? Each(JsonNode? node, Func<JsonNode, JsonNode?> project)
    {
        if (node is not JsonArray items) return null;
        var output = new JsonArray();
        foreach (var item in items)
            if (item != null && project(item) is { } projected) output.Add(projected);
        return output;
    }

    private static JsonArray? Strings(JsonNode? node, Func<JsonNode, string?>? map = null) =>
        Each(node, item => (map != null ? map(item) : Str(item)) is { } text ? JsonValue.Create(text) : null);

    private static JsonArray? Ids(JsonNode? node, string kind, Ctx ctx) => Strings(node, item => Str(item) is { } id ? ctx.Handle(kind, id) : null);

    /// <summary>The string entries of a map, only those under <paramref name="keys"/> when given.</summary>
    private static JsonObject StringMap(JsonObject map, IReadOnlySet<string>? keys = null)
    {
        var output = new JsonObject();
        foreach (var (key, value) in map) if ((keys == null || keys.Contains(key)) && Str(value) is { } text) output[key] = text;
        return output;
    }

    /// <summary>The id Windows gives a microphone (a capture endpoint; the outputs begin with {0.0.0).</summary>
    [GeneratedRegex(@"^\{0\.0\.1\.[0-9a-fA-F]{8}\}\.\{[0-9a-fA-F-]{36}\}$")]
    private static partial Regex MicrophonePattern();

    [GeneratedRegex(@"^/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*$")]
    private static partial Regex ImageBasePattern();

    [GeneratedRegex(@"^[A-Za-z0-9._~%-]+(?:/[A-Za-z0-9._~%-]+)*(?:\?[A-Za-z0-9._~%=&-]*)?$")]
    private static partial Regex ImageTailPattern();

    // Encoded dot, slash, backslash, a second encoding (%25…) and control characters.
    [GeneratedRegex(@"%(?:[01][0-9A-Fa-f]|2[5EeFf]|5[Cc]|7[Ff])")]
    private static partial Regex EncodedSeparatorPattern();

    [GeneratedRegex(@"^data:image/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$")]
    private static partial Regex DataImagePattern();

    [GeneratedRegex(@"^[a-z_]+\.[a-z0-9_]+$")]
    private static partial Regex EntityPattern();

    // A number in a sensor id (hardware or sensor index): at most three digits, no line break at the end (\z, not $).
    [GeneratedRegex(@"^[0-9]{1,3}\z")]
    private static partial Regex SmallNumberPattern();
}

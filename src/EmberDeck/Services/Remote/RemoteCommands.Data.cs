using System.Collections.Frozen;

namespace EmberDeck.Services.Remote;

// Notifications, Steam friends, AI usage limits and AI approvals on the phone (Android app plan, lane L8c). Reads need
// their data area (RemoteScopes.Notifications, .Friends, .Agents) and a widget of their kind on the device's dashboard
// (the device names it, the host checks it against the saved profile, as for the news and the calendar); answering an
// approval needs the device's right "KI-Freigaben":
//   entries["name"] = View(RemoteScopes.X, (t, c) => …);
//   entries["name"] = Control(RemoteScopes.Agents, Grant.AgentApprovals, (t, c) => …);
// (remoteContract.test.ts reads that form). The core adds these with Add, so a name of the core or of another part fails
// at start. Each name is also a host command (MainWindow.Commands()); the arguments for it are built here, never taken
// from the device. The usage limits need no command: they come with the agents' state (RemoteProjection.Data.cs).
public sealed partial class RemoteCommandTable
{
    /// <summary>Handle kind of an agent request's key (RequestBroker): a device sees and answers a request only by the
    /// handle its session got with "agents.requests".</summary>
    internal const string RequestHandle = "agent.request";
    /// <summary>At most this many open requests per card.</summary>
    internal const int MaxRequests = 20;
    /// <summary>What a device may answer (RemoteApprovals.Choices narrows it per request).</summary>
    private static readonly FrozenSet<string> DecideChoices = new[] { RemoteApprovals.Accept, RemoteApprovals.Decline }.ToFrozenSet(StringComparer.Ordinal);

    static partial void RegisterData(Dictionary<string, Entry> entries)
    {
        // "Mitteilungen": the notification centre's list, reduced (RemoteProjection.Notifications): each notification also
        // needs its source's own data area, batteries go by their kind (the host's state), Home Assistant entities and
        // price alerts only for what the device's dashboard shows. A device reads it, never marks or deletes anything.
        entries["notifications.list"] = View(RemoteScopes.Notifications, async (t, c) =>
        {
            t.WidgetOf(c, "notifications");
            var list = await t.Host("notifications.list", []);
            var saved = t._savedProfile();
            var kinds = RemoteDashboard.Widgets(saved, c.LayoutId).Select(w => Text(w["kind"])).OfType<string>().ToHashSet(StringComparer.Ordinal);
            return RemoteProjection.Notifications(list, c.Caller.Handles, c.Caller.Scopes, RemoteProjection.BatteryTypes(t._hooks.Snapshot()),
                RemoteDashboard.HaEntities(saved, c.LayoutId), kinds);
        });
        // "Steam-Freunde": who is online and what they play (RemoteProjection.Friends). Opening a friend's profile or chat
        // in Steam is the core's "steam.open" (tier "Programme starten", data area Games, not while Windows is locked).
        entries["steam.friends"] = View(RemoteScopes.Friends, async (t, c) =>
        {
            t.WidgetOf(c, "friends");
            return RemoteProjection.Friends(await t.Host("steam.friends", []));
        });
        // When the agents worked, waited and how it ended (AgentActivity): states and times like the status and the counts of
        // the state, with the same data area alone; never which task it was.
        entries["agents.activity"] = View(RemoteScopes.Agents, async (t, _) => RemoteProjection.AgentActivity(await t.Host("agents.activity", [])));
        // "KI-Freigaben": the open requests of the card's agent with the summary the PC shows (RemoteApprovals), keys as
        // handles. Reading them needs the right as well: without it no command, path or project leaves the PC.
        entries["agents.requests"] = Control(RemoteScopes.Agents, Grant.AgentApprovals, async (t, c) =>
        {
            var agent = t.AgentOf(c);
            return DeviceRequests(c, agent, await t.Host("agents.requests", []));
        });
        // Allow once or decline one of them; the host answers the agent and leaves a line in its log (RemoteTrail).
        entries["agents.decide"] = Control(RemoteScopes.Agents, Grant.AgentApprovals, (t, c) => t.Decide(c));
    }

    /// <summary>The agent of the agents card the device names ("agent" in its saved configuration, Codex by default as on
    /// the PC): a card shows and answers only its own agent's requests.</summary>
    private string AgentOf(Call c) => Text(Config(WidgetOf(c, "agents"))["agent"]) == "claude" ? "Claude Code" : "Codex";

    /// <summary>The host's open requests (RemoteApprovals.Open) of the card's agent, each with a handle instead of the key,
    /// with the summary's fields only (plain values; the files as texts; the answers a device may give).</summary>
    private static JsonArray DeviceRequests(Call c, string agent, JsonNode? answer)
    {
        var output = new JsonArray();
        foreach (var request in (answer as JsonArray ?? []).OfType<JsonObject>())
        {
            if (output.Count == MaxRequests) break;
            if (Text(request["key"]) is not { Length: > 0 } key || Text(request["agent"]) != agent) continue;
            var kept = Pick(request, "agent", "project", "kind", "tool", "detail", "reason", "where", "moreFiles", "external", "confirm", "complete", "at")!;
            var files = new JsonArray();
            foreach (var path in (request["files"] as JsonArray ?? []).Select(Text).OfType<string>().Take(RemoteApprovals.MaxFiles)) files.Add(path);
            kept["files"] = files;
            var choices = new JsonArray();
            foreach (var choice in (request["choices"] as JsonArray ?? []).Select(Text).OfType<string>().Where(DecideChoices.Contains)) choices.Add(choice);
            kept["choices"] = choices;
            kept["id"] = c.Caller.Handles.Handle(RequestHandle, key);
            output.Add(kept);
        }
        return output;
    }

    /// <summary>"agents.decide": a request of the card's agent by its handle, "accept" or "decline" and nothing else from
    /// the device. Allowing needs a Windows session that is not locked (someone at the PC could see what the agent then
    /// does, as for the starts) and a request the device was shown completely; declining makes nothing happen, so it
    /// works anyway. The request must still be open and offer that answer to a device; the host's own command checks it
    /// again under the broker's lock and reports it.</summary>
    private async Task<JsonNode?> Decide(Call c)
    {
        var agent = AgentOf(c);
        if (!c.Caller.Handles.TryResolve(RequestHandle, Arg.Str(c.Args, "request"), out var key)) throw Arg.Invalid("request");
        var choice = Choice(c.Args, "choice", DecideChoices);
        if (choice == RemoteApprovals.Accept && _hooks.SessionLocked()) throw RemoteRefused.Locked();
        var open = (await Host("agents.requests", []) as JsonArray ?? []).OfType<JsonObject>().FirstOrDefault(r => Text(r["key"]) == key)
            ?? throw RemoteApprovals.Gone();
        if (Text(open["agent"]) != agent) throw RemoteRefused.NotGranted();
        if (!(open["choices"] as JsonArray ?? []).Select(Text).Contains(choice)) throw RemoteRefused.PcOnly();
        // Allowing only what the device shows completely (review L8c): a cut or rewritten text could hide a step.
        if (choice == RemoteApprovals.Accept && Flag(open["complete"]) != true) throw RemoteRefused.PcOnly();
        await Host("agents.decide", new() { ["request"] = key, ["choice"] = choice, ["device"] = c.Caller.Device.Id });
        return true;
    }
}

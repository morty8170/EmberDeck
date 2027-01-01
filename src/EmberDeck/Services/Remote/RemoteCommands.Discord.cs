using System.Runtime.CompilerServices;

namespace EmberDeck.Services.Remote;

// What the Discord card of a phone or tablet looks through: the servers of the PC's Discord and the voice channels of the
// one it opens, to join one of them or keep it as a favourite of the PC. The entry "discord.action" and its fixed list of
// actions are in RemoteCommands.Launch.cs, and so is the only gate to the host's Discord (AskDiscord: the right "Discord
// bedienen", the data area, the lock).
//
// Of Discord's answers a device gets the names, the pictures of the servers and whether a channel is a voice channel or a
// stage. Real ids stay here (the device gets handles of its session); text channels, topics and everything else Discord
// says about a server or a channel are left out. A device joins or keeps only what this very session was shown.
public sealed partial class RemoteCommandTable
{
    /// <summary>Discord's own limits: servers a person can be in, channels a server can have, characters of a name (the
    /// last one also the favourites' in profile.ts).</summary>
    internal const int MaxDiscordServers = 200, MaxDiscordChannels = 500, MaxDiscordName = 100;
    /// <summary>Favourites of the PC (profile.ts, widgets/Discord.tsx).</summary>
    internal const int MaxDiscordFavorites = 12;
    /// <summary>Discord's kinds of channels one can join: a voice channel, a stage.</summary>
    private const int VoiceChannel = 2, StageChannel = 13;

    /// <summary>What one session was shown: the servers' names by id, and the channels of the servers it opened, each with
    /// its name and server.</summary>
    private sealed class DiscordShown
    {
        public readonly Dictionary<string, string> Servers = new(StringComparer.Ordinal);
        public readonly Dictionary<string, (string Name, string Server)> Channels = new(StringComparer.Ordinal);
    }
    /// <summary>Per session, by its own handles: it ends with the session, and no other session ever finds it.</summary>
    private readonly ConditionalWeakTable<RemoteHandles, DiscordShown> _discordShown = new();

    /// <summary>"servers": in Discord's order, each with its handle, name and picture (null: none, or no more room in one
    /// message, <see cref="RemoteServerIcons"/>); "iconsPending" while the PC still fetches pictures.</summary>
    private async Task<JsonNode?> DiscordServers(Call c)
    {
        var answer = await AskDiscord(c, new() { ["action"] = "servers" });
        var servers = new List<(string Id, string Name, string? Icon)>();
        foreach (var server in (Field(answer, "guilds") as JsonArray ?? []).OfType<JsonObject>())
            if (servers.Count < MaxDiscordServers && DiscordId(server["id"]) is { } id) servers.Add((id, DiscordName(server["name"]), Text(server["icon"])));
        var shown = _discordShown.GetOrCreateValue(c.Caller.Handles);
        lock (shown)
            foreach (var (id, name, _) in servers) shown.Servers[id] = name;
        // A device's commands run on the UI thread, the pictures are worked on beside it.
        var icons = await Task.Run(() => RemoteServerIcons.ForDevice(servers.Select(s => s.Icon)));
        var list = new JsonArray();
        foreach (var ((id, name, _), icon) in servers.Zip(icons))
            list.Add(new JsonObject { ["id"] = c.Caller.Handles.Handle(RemoteHandles.DiscordGuild, id), ["name"] = name, ["icon"] = icon });
        return new JsonObject { ["guilds"] = list, ["iconsPending"] = Flag(Field(answer, "iconsPending")) == true };
    }

    /// <summary>"channels": the voice channels and stages of a server this session was shown, in Discord's order. They replace
    /// what it was shown of that server before.</summary>
    private async Task<JsonNode?> DiscordChannels(Call c)
    {
        var server = Resolve(c, RemoteHandles.DiscordGuild, "id");
        var answer = await AskDiscord(c, new() { ["action"] = "channels", ["id"] = server });
        var shown = _discordShown.GetOrCreateValue(c.Caller.Handles);
        var list = new JsonArray();
        // The call's server is opened by the handle the state gives for it, without a look at the list of all: its name for a favourite.
        var ofCall = Field(Field(_hooks.Snapshot()["discord"], "voice"), "guild");
        lock (shown)
        {
            if (Text(Field(ofCall, "id")) == server) shown.Servers.TryAdd(server, DiscordName(Field(ofCall, "name")));
            foreach (var before in shown.Channels.Where(one => one.Value.Server == server).Select(one => one.Key).ToList()) shown.Channels.Remove(before);
            foreach (var channel in (Field(answer, "channels") as JsonArray ?? []).OfType<JsonObject>())
            {
                if (list.Count == MaxDiscordChannels) break;
                var type = Number(channel["type"]);
                if (type is not (VoiceChannel or StageChannel) || DiscordId(channel["id"]) is not { } id) continue;
                var name = DiscordName(channel["name"]);
                shown.Channels[id] = (name, server);
                list.Add(new JsonObject { ["id"] = c.Caller.Handles.Handle(RemoteHandles.DiscordChannel, id), ["name"] = name, ["type"] = (int)type });
            }
        }
        return new JsonObject { ["channels"] = list };
    }

    /// <summary>The favourite a channel this session was shown would be, or null for any other channel.</summary>
    private JsonObject? ShownChannel(Call c, string channel)
    {
        if (!_discordShown.TryGetValue(c.Caller.Handles, out var shown)) return null;
        lock (shown)
            return shown.Channels.TryGetValue(channel, out var found)
                ? new JsonObject { ["id"] = channel, ["name"] = found.Name, ["guildId"] = found.Server, ["guildName"] = shown.Servers.GetValueOrDefault(found.Server, "") } : null;
    }

    /// <summary>"favorite": keeps a channel this session was shown as a favourite of the PC, or takes a favourite away, as the
    /// device says (never a toggle: two devices end as the last one says). The profile has one writer, the PC's interface, so
    /// this goes the way of a device's tasks and notes: the host hands it over and answers once a saved profile holds it
    /// (DeviceEntries.cs). The device gets the new list.</summary>
    private async Task<JsonNode?> KeepDiscordFavorite(Call c)
    {
        var id = Resolve(c, RemoteHandles.DiscordChannel, "id");
        var on = Arg.Bool(c.Args, "on");
        var favorites = DiscordFavorites().ToList();
        var channel = !on ? new JsonObject { ["id"] = id }
            : Pick(favorites.FirstOrDefault(f => Text(f["id"]) == id), "id", "name", "guildId", "guildName") ?? ShownChannel(c, id) ?? throw Arg.Invalid("id");
        if (on && favorites.Count >= MaxDiscordFavorites && favorites.All(f => Text(f["id"]) != id))
            throw new RemoteRefused("Es sind schon 12 Favoriten gemerkt. Entferne zuerst einen.");
        await AskDiscord(c, new()
        {
            ["action"] = "favorite",
            ["entry"] = new JsonObject { ["op"] = "discordFavorite", ["on"] = on, ["channel"] = channel },
        }, on ? "favorite on" : "favorite off");
        return FavoriteList(c);
    }

    /// <summary>The PC's favourites as a device gets them: a handle, the channel's and its server's name.</summary>
    private JsonObject FavoriteList(Call c)
    {
        var list = new JsonArray();
        foreach (var favorite in DiscordFavorites())
            if (Text(favorite["id"]) is { Length: > 0 } id)
                list.Add(new JsonObject { ["id"] = c.Caller.Handles.Handle(RemoteHandles.DiscordChannel, id), ["name"] = Text(favorite["name"]) ?? "", ["guildName"] = Text(favorite["guildName"]) ?? "" });
        return new JsonObject { ["channels"] = list };
    }

    /// <summary>"discord.members": who sits in the voice channels the device names by the handles its session got for them (the PC's
    /// call, its favourites, the channels it was shown), at most <see cref="DiscordConnection.MaxMemberChannels"/>. The same as the
    /// state tells about the PC's call, so with the data area alone: a handle, the name, muted or deafened, the picture; and how
    /// many there are, or null where Discord does not tell. It changes nothing on the PC: no line in the trail. All pictures of an
    /// answer share the room of the servers' pictures (<see cref="RemoteServerIcons"/>).</summary>
    private async Task<JsonNode?> DiscordMembers(Call c)
    {
        if (c.Args["ids"] is not JsonArray { Count: <= DiscordConnection.MaxMemberChannels } asked) throw Arg.Invalid("ids");
        var channels = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var one in asked)
            channels[Text(one) ?? ""] = c.Caller.Handles.TryResolve(RemoteHandles.DiscordChannel, Text(one) ?? "", out var real) ? real : throw Arg.Invalid("ids");
        var answer = await Host("discord.members", new()
        {
            ["ids"] = new JsonArray([.. channels.Values.Select(id => (JsonNode)id)]), ["pictures"] = c.Args["pictures"] is null || Arg.Bool(c.Args, "pictures"),
        });
        var output = new JsonObject();
        var pictures = new List<(JsonObject Person, string? Picture)>();
        foreach (var (handle, id) in channels)
        {
            if (Field(Field(answer, "channels"), id) is not JsonObject channel || Number(channel["count"]) is not { } count) { output[handle] = null; continue; }
            var people = new JsonArray();
            foreach (var person in (channel["people"] as JsonArray ?? []).OfType<JsonObject>())
            {
                if (people.Count == DiscordConnection.MaxMembers) break;
                if (DiscordId(person["id"]) is not { } user) continue;
                var kept = new JsonObject
                {
                    ["id"] = c.Caller.Handles.Handle(RemoteHandles.DiscordUser, user), ["name"] = DiscordName(person["name"]),
                    ["mute"] = Flag(person["mute"]) == true, ["deaf"] = Flag(person["deaf"]) == true,
                };
                people.Add(kept);
                if (Text(person["avatarData"]) is { } picture) pictures.Add((kept, picture));
            }
            output[handle] = new JsonObject { ["count"] = (int)count, ["people"] = people };
        }
        // A device's commands run on the UI thread, the pictures are worked on beside it.
        if (pictures.Count > 0)
            foreach (var ((person, _), picture) in pictures.Zip(await Task.Run(() => RemoteServerIcons.ForDevice(pictures.Select(p => p.Picture)))))
                if (picture != null) person["avatarData"] = picture;
        return new JsonObject { ["channels"] = output };
    }

    /// <summary>One of Discord's ids (digits), or null.</summary>
    private static string? DiscordId(JsonNode? node) => Text(node) is { Length: > 0 and <= 20 } id && id.All(char.IsAsciiDigit) ? id : null;

    /// <summary>A name as other people chose it: on one line, without control characters, never longer than Discord allows. One
    /// the answers' last line would take out (<see cref="RemoteProjection.KeptInAnswers"/>, "file: …") goes without that
    /// beginning, so a server or channel never comes without a name.</summary>
    internal static string DiscordName(JsonNode? node)
    {
        var name = Cleaned(Text(node) ?? "");
        while (!RemoteProjection.KeptInAnswers(name)) name = name[(name.IndexOf(':') + 1)..].Trim();
        // Never half of a character made of two.
        return name.Length <= MaxDiscordName ? name : name[..(char.IsHighSurrogate(name[MaxDiscordName - 1]) ? MaxDiscordName - 1 : MaxDiscordName)];
    }
}

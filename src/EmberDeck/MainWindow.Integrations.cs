using System.Diagnostics;
using EmberDeck.Services;

namespace EmberDeck;

// Integrations: Home Assistant, the AI agents, Discord text channels and the optional online services.
public partial class MainWindow
{
    /// <summary>Opens a text channel in the Discord app itself (answering happens there).</summary>
    private static object OpenDiscordChannel(JsonNode args)
    {
        var guild = DiscordConnection.Snowflake(args["guildId"]); var channel = DiscordConnection.Snowflake(args["channelId"]);
        Process.Start(new ProcessStartInfo($"discord://-/channels/{guild}/{channel}") { UseShellExecute = true });
        return true;
    }
    private static string[]? Labels(JsonNode args) => args["labels"]?.AsArray().Select(l => l?.GetValue<string>()).OfType<string>().Take(5).ToArray();
    /// <summary>State of the optional internet integrations for "Einstellungen → Integrationen" (never the keys themselves).</summary>
    /// <param name="check">The result of a key check just made (market keys: checked, today's usage), else null.</param>
    private object IntegrationStatus(object? check = null) => new
    {
        github = _github.RateStatus(), markets = MarketService.Status(), steam = _steam.Status(), spotify = _spotify.Status(),
        discordText = new { enabled = _discordConnection.TextEnabled }, check,
    };
    /// <summary>Stores or removes the key of one integration; keys go only into the Windows credential store.</summary>
    private async Task<object> SetIntegrationAsync(JsonNode args)
    {
        var remove = Arg.Flag(args, "remove");
        object? check = null;
        switch (Arg.OptStr(args, "service"))
        {
            case "github": await _github.SetTokenAsync(remove ? null : Arg.OptStr(args, "key")); break;
            case "coingecko":
            case "twelvedata":
                {
                    // Format, test request with this key and storing happen in the service ("Speichern und prüfen").
                    var service = Arg.Str(args, "service");
                    var key = Arg.OptStr(args, "key")?.Trim() ?? "";
                    if (remove || key.Length == 0) CredentialStore.Delete(service + "-key");
                    else check = await _markets.SaveKeyAsync(service, key);
                    break;
                }
            case "steam": await _steam.ConfigureAsync(args); break;
            case "spotify": _spotify.Configure(args); break;
            default: throw new InvalidDataException("Unbekannte Integration.");
        }
        return IntegrationStatus(check);
    }
    /// <summary>The Home Assistant entities widgets show ("ha.watch"); null until the interface said so (then all go out).</summary>
    private readonly HaInterest _haInterest = new();
    /// <summary>The entities widgets show (home switches, built widgets with a Home Assistant value): only they and the
    /// calendars go out with every change instead of every controllable entity of the installation. The pickers ask for
    /// the full list with "ha.controls". The panel and a device's live preview (its frame, forwarded by the panel,
    /// "holder":"preview") each have their own set; the union goes out.</summary>
    private object WatchEntities(JsonNode args)
    {
        WatchEntities(Holders.FromInterface(Arg.OptStr(args, "holder")), HomeAssistantService.Interest(args["entities"]));
        return true;
    }
    /// <summary>The entities <paramref name="holder"/> shows (also a phone or tablet, RemoteHostHooks.Watch, already cut
    /// to its dashboard); the controls go out at once.</summary>
    private void WatchEntities(string holder, IReadOnlyCollection<string> entities)
    {
        _haInterest.Set(holder, entities);
        Interlocked.Increment(ref _haVersion);
        Patch(new JsonObject { ["haControls"] = _ha.ControlsSnapshot(_haInterest.Union()) });
    }
    /// <summary>"Claude-Limits automatisch aktualisieren" and "Jede Antwort beobachteter Claude-Sitzungen melden" (both off by default).</summary>
    private void ApplyAgentSettings()
    {
        _claude.AutoLimits = _profile?["settings"]?["claudeLimitsAuto"]?.GetValue<bool>() == true;
        _claude.NotifyEveryTurn = _profile?["settings"]?["claudeTurnNotices"]?.GetValue<bool>() == true;
    }
    /// <summary>"Akkustand von Funkempfängern abfragen" (on by default).</summary>
    private void ApplyBatterySettings() => _batteries.ApplyProfile(_profile);
    private async Task<object> ConnectCodexAsync() { await _codex.ProbeAsync(); return _codex.Snapshot(); }
    private async Task<object> InterruptAsync(JsonNode args) { await _codex.InterruptAsync(Arg.Str(args, "sessionId")); return true; }
    private async Task<object> ArchiveCodexAsync(JsonNode args) { await _codex.ArchiveAsync(Arg.Str(args, "sessionId")); return true; }
    // An absent or broken Codex CLI must not prevent a manual refresh of Claude's limits.
    private async Task<object> RefreshAgentsAsync()
    {
        if (Agents.AgentStart.Off) throw Agents.AgentStart.Refusal();
        await _codex.CheckAsync(renew: true);
        await _claude.RefreshAsync(force: true);
        await _claude.ProbeLimitsAsync(force: true);
        return true;
    }
    /// <summary>The agent a command is about; anything else is an invalid request.</summary>
    private static bool ForCodex(JsonNode args) => Arg.Str(args, "agent") switch { "codex" => true, "claude" => false, _ => throw Arg.Invalid("agent") };
    /// <summary>"agents.check": what went wrong is in "connection", which goes out with the change.</summary>
    private async Task<object> CheckAgentAsync(JsonNode args) =>
        new { setup = ForCodex(args) ? await _codex.CheckAsync(renew: true, asked: true) : await _claude.CheckAsync() };
    private async Task<object> AgentSessionAsync(JsonNode args) =>
        ForCodex(args) ? await _codex.SessionAsync(Arg.Str(args, "sessionId")) : _claude.Session(Arg.Str(args, "sessionId"));
    private async Task<object> RemoveAgentSessionAsync(JsonNode args)
    {
        if (ForCodex(args)) await _codex.RemoveAsync(Arg.Str(args, "sessionId")); else _claude.Remove(Arg.Str(args, "sessionId"));
        return true;
    }
    private async Task<object> AnswerAsync(JsonNode args) { await _requests.AnswerAsync(Arg.Str(args, "key"), Arg.Str(args, "sessionId"), Arg.Str(args, "connectionId"), args); return true; }
    private object DismissStale() { _agentNotices.DismissUnclear(); return true; }
    private async Task<object> ConfigureHaAsync(JsonNode args)
    {
        var config = args.DeepClone(); var token = config["token"]?.GetValue<string>(); config.AsObject().Remove("token");
        // Keep keys the settings form does not edit (e.g. stateNotifications from the HA handoff).
        // A damaged file does not block setting up again: it is moved aside and the new configuration starts fresh.
        var path = AppPaths.FilePath("home-assistant.json");
        if (AtomicFile.TryReadJson(path, "ha-config") is { } saved)
            foreach (var (key, value) in saved) if (!config.AsObject().ContainsKey(key)) config[key] = value?.DeepClone();
        await _ha.ConfigureAsync(config, token); AtomicFile.WriteAllText(path, config.ToJsonString()); return true;
    }
    /// <summary>Confirms the certificate fingerprint the person compared (sha256) or forgets it (null) for the saved
    /// address, then connects again with it; the rules are in HomeAssistantService.Trust.</summary>
    private async Task<object> TrustHaCertificateAsync(JsonNode args)
    {
        var path = AppPaths.FilePath("home-assistant.json");
        var config = AtomicFile.TryReadJson(path, "ha-config") ?? throw new InvalidDataException("Zuerst die Verbindung mit dieser Adresse speichern.");
        var pin = HomeAssistantService.Trust(config, Arg.Str(args, "url", ""), Arg.OptStr(args, "sha256"));
        AtomicFile.WriteAllText(path, config.ToJsonString());
        if (config["enabled"]?.GetValue<bool>() == true) await _ha.ConfigureAsync(config, null);
        return new { certificate = pin };
    }
    /// <summary>Disconnects Home Assistant and deletes the saved token. Address and state rules stay for a later connect.
    /// The token goes only after the configuration says "off", so no file is left with "on" but without a token.</summary>
    private async Task<object> ForgetHaAsync()
    {
        await _ha.ConfigureAsync(new JsonObject { ["enabled"] = false }, null);
        var path = AppPaths.FilePath("home-assistant.json");
        if (AtomicFile.TryReadJson(path, "ha-config") is { } saved) { saved["enabled"] = false; AtomicFile.WriteAllText(path, saved.ToJsonString()); }
        Secrets.Delete();
        return true;
    }
}

using EmberDeck.Services;

namespace EmberDeck;

// Fast paths: media, Discord, audio and security results go to the interface right away instead of with the next update.
public partial class MainWindow
{
    // Fast paths: media and Discord changes are pushed as a partial snapshot ("patch") right away
    // instead of waiting for the next 2-second poll.
    private bool _mediaPushing, _mediaPushAgain;
    private DateTimeOffset _mediaPushedAt;
    private int _coverRetries;
    private string? _coverTrack;
    /// <summary>The media state with the program in the mixer its player sounds through: the media page sets that one's volume.</summary>
    private JsonNode WithMixer(JsonNode media)
    {
        if (media is not JsonObject state) return media;
        if (_audio.MixerKeyOf(state["source"]?.GetValue<string>()) is { } key) state["mixer"] = key; else state.Remove("mixer");
        return state;
    }
    private async Task PushMediaAsync()
    {
        if (_closed) return;
        if (_mediaPushing) { _mediaPushAgain = true; return; }
        _mediaPushing = true;
        try
        {
            do
            {
                // Players report timeline changes in bursts; at most about three reads per second reach the dashboard.
                var wait = _mediaPushedAt + TimeSpan.FromMilliseconds(300) - DateTimeOffset.UtcNow;
                if (wait > TimeSpan.Zero) await Task.Delay(wait);
                if (_closed) return;
                _mediaPushAgain = false; _mediaPushedAt = DateTimeOffset.UtcNow;
                JsonNode media;
                try { media = WithMixer(await _media.ReadAsync()); } catch (Exception ex) { Log.Error("media-push", ex); return; } _music.Remember(media);
                Patch(new JsonObject { ["media"] = media.DeepClone(), ["mediaLast"] = _music.Last });
                // A new track without its cover yet: look again shortly (up to five times) instead of waiting for the poll.
                var track = media["title"]?.ToString() + "|" + media["artist"]?.ToString();
                if (track != _coverTrack) { _coverTrack = track; _coverRetries = 0; }
                if (media["available"]?.GetValue<bool>() == true && media["cover"] == null && _coverRetries++ < 5)
                    Task.Delay(800).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
                else if (media["cover"] != null) _coverRetries = 0;
            } while (_mediaPushAgain);
        }
        finally { _mediaPushing = false; }
    }
    private async Task<object> ControlMediaAsync(JsonNode args)
    {
        var result = await _media.ControlAsync(args);
        // Players apply the command asynchronously; read back shortly after, then once more.
        Task.Delay(150).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
        Task.Delay(700).ContinueWith(_ => Dispatcher.BeginInvoke(() => PushMediaAsync().Forget("media-push"))).Forget("media-push");
        return result;
    }
    private async Task<object?> DiscordActionAsync(JsonNode args)
    {
        // A favourite kept on a phone or tablet belongs to the profile, not to Discord (MainWindow.DeviceEntries.cs).
        if (Arg.OptStr(args, "action") == "favorite") return await WriteDeviceEntryAsync(Arg.Node(args, "entry"));
        var result = await _discordConnection.ActionAsync(args);
        if (Arg.OptStr(args, "action") is "mute" or "deafen" or "join" or "leave") await PushDiscordAsync();
        // Somebody muted for this PC only: the tap is answered first, every display hears of it right after.
        else if (Arg.OptStr(args, "action") == "userMute") PushDiscordAsync().Forget("discord-push");
        return result;
    }
    private async Task<object> ResumeMusicAsync() { var result = await _music.ResumeAsync(_media); PushMediaAsync().Forget("media-push"); return result; }
    private bool _discordPushing, _discordPushAgain;
    private DateTimeOffset _discordReadAt;
    /// <summary>Something shows Discord (demand "discord": widget, view, built widget, settings and status pages, the
    /// automatic Discord view) or its text channels are on (mentions become notices).</summary>
    private bool DiscordWanted() => _demand.Active("discord") || _discordConnection.TextEnabled;
    private DateTimeOffset _discordLookedAt;
    /// <summary>Nothing shows Discord, but it is set up and its app has started: connect once, so the time of a call counts
    /// from its beginning. From then on Discord reports changes itself and nothing is read regularly.</summary>
    private bool DiscordStarted()
    {
        var now = DateTimeOffset.UtcNow;
        if (_discordConnection.Connected || now - _discordLookedAt < HostSchedule.DiscordFallback) return false;
        _discordLookedAt = now;
        return _discordConnection.Reachable;
    }
    private async Task PushDiscordAsync()
    {
        if (_closed) return;
        if (_discordPushing) { _discordPushAgain = true; return; }
        _discordPushing = true;
        try
        {
            do
            {
                _discordPushAgain = false;
                _discordReadAt = DateTimeOffset.UtcNow;
                var state = await _discordConnection.ReadAsync();
                Interlocked.Increment(ref _discordVersion);
                Patch(new JsonObject { ["discord"] = state, ["discordSpeaking"] = _discordConnection.Speaking() });
            } while (_discordPushAgain && !_closed);
        }
        catch (Exception ex) { Log.Error("discord-push", ex); }
        finally { _discordPushing = false; }
    }
    /// <summary>New or removed Discord application: connect (or show the new status) at once instead of with the next check.</summary>
    private async Task<object> ConfigureDiscordAsync(JsonNode args)
    {
        var result = await _discordConnection.ConfigureAsync(args);
        Interlocked.Increment(ref _discordVersion);
        PushDiscordAsync().Forget("discord-push");
        return result;
    }
    private async Task ProbeDiscordAsync()
    {
        _discordProbe = true; _discordReadAt = DateTimeOffset.UtcNow;
        try { await _discordConnection.ReadAsync(); }
        catch (Exception ex) { Log.Error("discord", ex); }
        finally { _discordProbe = false; Interlocked.Increment(ref _discordVersion); }
    }
    /// <summary>A finished security check: straight to the interface, and one notice per part Windows actually blocks
    /// (in the notification centre, source "Windows"; no pop-up unless that source is switched on). A part that works
    /// again loses its notice; a notice the person deleted stays deleted for this version.</summary>
    private void PublishSecurity(SecurityCheck.Report report)
    {
        Patch(new JsonObject { ["security"] = JsonOptions.Node(report) });
        foreach (var component in report.Components)
        {
            var prefix = $"security:{component.Id}:";
            (string Title, string Message)? text = component.State != "blocked" ? null : component.Id switch
            {
                "restart" => ("Windows würde EmberDeck nicht erneut starten", "Windows blockiert EmberDeck (Intelligente App-Steuerung oder eine andere Windows-Richtlinie). Das laufende Dashboard arbeitet weiter; nach dem Schließen startet es eventuell nicht wieder. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                "cpuSensor" => ("Windows blockiert den CPU-Sensordienst", "CPU-Temperatur und FPS fehlen, weil Windows den EmberDeck-Dienst nicht startet. Alles andere funktioniert. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                "modules" => ("Windows blockiert einen EmberDeck-Baustein", "Einzelne Funktionen können fehlen, der Rest funktioniert. Mehr unter Einstellungen → Sicherheit & Kompatibilität."),
                _ => null,
            };
            if (text is { } t) { if (!_notifications.HasPrefix(prefix)) _notifications.Add(prefix + AppInfo.Version, "Windows", t.Title, t.Message, "normal"); }
            else if (_notifications.HasPrefix(prefix)) _notifications.DeletePrefix(prefix);
        }
    }
    // Audio changes are pushed right away (like media and Discord) instead of waiting for the next poll. Windows is asked
    // off the UI thread, one read at a time: changes that arrive during a read are covered by one more.
    private bool _audioPushing, _audioPushAgain;
    private async Task PushAudioAsync()
    {
        if (_closed) return;
        if (_audioPushing) { _audioPushAgain = true; return; }
        _audioPushing = true;
        try
        {
            do
            {
                _audioPushAgain = false;
                var audio = await Task.Run(_audio.Read);
                if (_closed) return;
                var patch = new JsonObject { ["audio"] = audio };
                // The player's session may have opened or closed just now: both go together, so its volume never points to nothing.
                if (_publisher.Snapshot["media"]?.DeepClone() is { } known && known["mixer"]?.GetValue<string>() is var before && WithMixer(known)["mixer"]?.GetValue<string>() != before) patch["media"] = known;
                Patch(patch);
            } while (_audioPushAgain);
        }
        catch (Exception ex) { Log.Error("audio-push", ex); }
        finally { _audioPushing = false; }
    }
    private async Task<object> SetAudioAsync(JsonNode args) => await AudioWorkAsync(() => { _audio.Set(args); return true; });
    private async Task<object> SetDefaultAudioAsync(JsonNode args) { var device = Arg.Str(args, "deviceId"); return await AudioWorkAsync(() => { _audio.SetDefault(device); return true; }); }
    // Every change of Windows' audio: off the UI thread, in the order the commands came (AudioService.RunAsync), then one
    // read for all of it. The chain step "Audioprofil" of a shortcut goes the same way.
    private async Task<object> ApplyAudioProfileAsync(JsonNode args) => await AudioWorkAsync(() => _audio.ApplyProfile(args));
    private async Task<AudioProfile.Result> ApplyAudioStepAsync(JsonNode profile) => await AudioWorkAsync(() => _audio.ApplyProfileResult(profile));
    private async Task<T> AudioWorkAsync<T>(Func<T> work) { var result = await _audio.RunAsync(work); await PushAudioAsync(); return result; }
}

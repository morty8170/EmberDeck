using System.Security.Cryptography;

namespace EmberDeck.Services.Remote;

// The rights of new devices and the one-time raise (Android app plan, lane L5a): "remote.defaults" (commands.ts:
// DeviceDefaults; the pairing dialog preselects them), the installer's choice on a new install, and the steps that bring
// the rights of paired devices to this version on its first start (RemoteConfig.GrantsVersion): 1 → 2 raises every device
// to everything once (F2), 2 → 3 gives "Dateien an den PC senden" to those that hold everything.
public sealed partial class RemoteController
{
    // Devices the raise gave more on this start, for the one Windows notice once the window runs (0: none or told).
    private int _raisedNow;
    // The raise could not finish when the controller was built (the device list or remote.json could not be used): tried
    // again with Start, after removing every device, and before anything the raise would lift again later (a device's
    // rights, a pairing, the defaults) – which is refused while it stays pending (review M1).
    private volatile bool _raisePending;

    /// <summary>One step of the device rights, from version <paramref name="From"/> to the next: what a paired device and what
    /// the defaults for new devices become. Both are pure, and doing them twice gives the same (a start may end in between).
    /// Defaults the person has just chosen in the installer pass no step.</summary>
    /// <param name="Tells">The devices it gives more are counted for the Windows notification and the card "Handys und Tablets
    /// dürfen jetzt alles".</param>
    internal sealed record GrantsStep(int From, Func<RemoteDevice, RemoteDevice> Device, Func<RemoteDefaults, RemoteDefaults> Defaults, bool Tells);

    /// <summary>The data areas of version 2 (0.31 to 0.35), written down for good: an area added later is none of them.</summary>
    internal const RemoteScopes Version2Areas = RemoteScopes.System | RemoteScopes.Media | RemoteScopes.Weather | RemoteScopes.Games | RemoteScopes.HomeAssistant
        | RemoteScopes.Agents | RemoteScopes.Calendar | RemoteScopes.Notes | RemoteScopes.Photos | RemoteScopes.Notifications | RemoteScopes.DiscordVoice
        | RemoteScopes.Friends | RemoteScopes.Windows;

    /// <summary>Every step, in order. A new right gets a new step here and never a change of an old one: a step that gave
    /// everything again would undo what people switched off since (T34).</summary>
    internal static readonly IReadOnlyList<GrantsStep> GrantsSteps =
    [
        // 1 → 2 (0.31, F2): every device and the defaults get everything there was then. Later rights are left as they are.
        new(1,
            static d => d with { Tier = RemoteTier.Launch, Scopes = Version2Areas, HaScripts = true, PcActions = true, PcControl = true, DiscordControl = true, AgentApprovals = true },
            static r => r with { Tier = RemoteTier.Launch, Scopes = Version2Areas, HaScripts = true, PcActions = true, PcControl = true, DiscordControl = true, AgentApprovals = true },
            Tells: true),
        // 2 → 3 (0.36, R19): "Dateien an den PC senden" only for who holds every right and every area of version 2. Whoever
        // restricted anything keeps exactly what they have. "Mitteilungen dieses Handys zeigen" is given by no step.
        new(2,
            static d => HoldsVersion2(d.Tier, d.Scopes, d.HaScripts, d.PcActions, d.PcControl, d.DiscordControl, d.AgentApprovals) ? d with { Files = true } : d,
            static r => HoldsVersion2(r.Tier, r.Scopes, r.HaScripts, r.PcActions, r.PcControl, r.DiscordControl, r.AgentApprovals) ? r with { Files = true } : r,
            Tells: false),
    ];

    private static bool HoldsVersion2(RemoteTier tier, RemoteScopes scopes, bool haScripts, bool pcActions, bool pcControl, bool discordControl, bool agentApprovals) =>
        tier == RemoteTier.Launch && (scopes & Version2Areas) == Version2Areas && haScripts && pcActions && pcControl && discordControl && agentApprovals;

    /// <summary>The refusal while the raise is pending. German like every host message the interface shows; English in
    /// src/ui/src/locales/en-host.ts.</summary>
    internal const string RaisePendingMessage = "Die Rechte der Geräte werden gerade aktualisiert. Bitte versuche es gleich noch einmal.";

    /// <summary>The one-time raise gave <c>n</c> paired devices more rights: raised once, from the first
    /// <see cref="Start"/> after it (the window runs then), for one Windows notification. Any thread.</summary>
    public event Action<int>? GrantsRaised;

    /// <summary>
    /// The steps from the version of the device rights this data folder has to the current one (<see cref="GrantsSteps"/>), all
    /// at once and once only: on the first start of this version – whatever the usage, with or without paired devices, with
    /// or without remote.json. The first of them is the one-time raise (F2, user 2026-12-15: every phone and tablet may do
    /// everything after the update, the person unticks what they do not want). Runs in the host, not in the installer, so
    /// every way of updating meets it (installer, silent update, for all users or one, each Windows account with its own
    /// data folder).
    /// <para>All or nothing, in this order: (1) remote.json is written, with how many devices the raise gives more
    /// (<c>grantsNotice</c>) – if that fails, nothing is changed –, (2) the device list is written once with every device's
    /// steps, (3) remote.json gets the defaults and the version in one write, then remote-grants.json. A start that ends
    /// before (3) does it all again next time; twice gives the same, and the notice of (1) is kept, so a start that ended
    /// after (2) still tells. Once marked it never runs again:
    /// later restrictions stay through restarts, further updates and a downgrade (an older EmberDeck rewrites remote.json
    /// without the mark; remote-grants.json keeps it). With both marks lost the device list still says how far it is
    /// (<see cref="RemoteDeviceStore.GrantsVersion"/>), so only the defaults for new
    /// devices pass the steps again. Done is done: a version marked by other means (the installer's takeover writing
    /// remote.json itself) only gets the mark beside it. Defaults the person chose before (the
    /// installer's choice, <see cref="TakeInstallerDefaults"/>) are kept; only the devices pass the steps.</para>
    /// <para>A device list or remote.json that cannot be used right now leaves everything as it was and the raise
    /// pending: <see cref="Start"/>, <see cref="RemoveAllDevices"/> and <see cref="TryRaisePending"/> (before a device's
    /// change, a pairing or the defaults, which are refused while it stays pending) try again. Logs only the count.</para>
    /// </summary>
    private void RaiseGrantsOnce()
    {
        var config = Config;
        if (config.GrantsVersion >= RemoteConfig.CurrentGrantsVersion)
        {
            _raisePending = false;
            _devices.KnowGrantsVersion(config.GrantsVersion);
            // Marked by other means (the installer's takeover wrote remote.json itself): the downgrade-safe mark beside it.
            try { config.KeepGrantsMark(_configPath); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { Log.Error("remote-rights-mark", ex); }
            return;
        }
        var steps = GrantsSteps.Where(s => s.From >= config.GrantsVersion).ToList();
        var telling = steps.Where(s => s.Tells).ToList();
        try
        {
            // The device list says itself how far it is: with both marks lost no step it passed gives anything back.
            var devices = _devices.All;
            var reached = _devices.GrantsVersion;
            RemoteDevice Through(IEnumerable<GrantsStep> steps, RemoteDevice device) => steps.Where(s => s.From >= reached).Aggregate(device, (d, step) => step.Device(d));
            var raise = devices.Count(d => !RemoteDeviceStore.SameRights(d, Through(telling, d)));
            var notice = Math.Max(config.GrantsNotice ?? 0, raise);
            if (notice != (config.GrantsNotice ?? 0) || devices.Any(d => !RemoteDeviceStore.SameRights(d, Through(steps, d))))
            {
                Save(config with { GrantsNotice = notice > 0 ? notice : null });
                config = Config;
            }
            var changed = _devices.ChangeAll(d => Through(steps, d), RemoteConfig.CurrentGrantsVersion);
            // Defaults the person chose before (the installer's choice taken over on this start) stay.
            var defaults = config.DefaultsChosen ? config.DeviceDefaults : steps.Aggregate(config.DeviceDefaults, (r, step) => step.Defaults(r));
            Save(config with { DeviceDefaults = defaults, GrantsVersion = RemoteConfig.CurrentGrantsVersion, GrantsNotice = notice > 0 ? notice : null, DefaultsChosen = false });
            _raisePending = false;
            if (telling.Count > 0)
            {
                Volatile.Write(ref _raisedNow, notice);
                Log.Info("remote", "rights raised: " + notice);
            }
            Log.Info("remote", "rights version " + RemoteConfig.CurrentGrantsVersion + ": " + changed + " devices changed");
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or InvalidOperationException or CryptographicException)
        {
            _raisePending = true;
            Log.Error("remote-rights-raise", ex);
        }
    }

    /// <summary>Inside the turn of <see cref="Start"/>: a pending raise once more, then the notice about a raise of this
    /// start (once).</summary>
    private void GrantsStarted()
    {
        if (_raisePending) RaiseGrantsOnce();
        AnnounceRaise();
    }

    /// <summary>The notice about a raise not told yet (<see cref="GrantsRaised"/>, once), and the status with its card.</summary>
    private void AnnounceRaise()
    {
        var raised = Interlocked.Exchange(ref _raisedNow, 0);
        if (raised <= 0) return;
        try { GrantsRaised?.Invoke(raised); }
        catch (Exception ex) when (ex is not OutOfMemoryException) { Log.Error("remote-rights-notice", ex); }
        Raise();
    }

    /// <summary>
    /// Whether the one-time raise is done. While it is still pending it is tried once more first – right here when no
    /// turn runs (the raise writes remote.json, as the turns do, so never beside one), else in a turn of its own and this
    /// answers false (a moment later it is done). Never waits, so it is safe on the UI thread. A device's change
    /// (<see cref="SetDevice"/>), a pairing (<see cref="StartPairing"/>, <see cref="OpenApp"/>, the PC's confirmation
    /// in MainWindow) and the defaults are refused while it answers false: the raise on a later start would lift them
    /// again. Any thread.
    /// </summary>
    public bool TryRaisePending()
    {
        if (!_raisePending) return true;
        if (_turn.Wait(0))
        {
            try { if (_raisePending) RaiseGrantsOnce(); }
            finally { _turn.Release(); }
            AnnounceRaise();
        }
        else
        {
            Turn(() =>
            {
                if (_raisePending) RaiseGrantsOnce();
                return Task.CompletedTask;
            }).ContinueWith(_ => AnnounceRaise(), TaskScheduler.Default).Forget("remote-rights-raise");
        }
        return !_raisePending;
    }

    /// <summary><see cref="TryRaisePending"/>, refused (German message) while the raise stays pending.</summary>
    private void RequireRaised()
    {
        if (!TryRaisePending()) throw new InvalidOperationException(RaisePendingMessage);
    }

    /// <summary>The card about the raise in "Handy &amp; Tablet": the count while it is not closed and the raise is marked.</summary>
    private static int? RaisedNotice(RemoteConfig config) =>
        config.GrantsVersion >= RemoteConfig.CurrentGrantsVersion && config.GrantsNotice is int notice and > 0 ? notice : null;

    /// <summary>"remote.defaults" <c>set</c> (Einstellungen → Handy &amp; Tablet, the setup's step "Was darf das Gerät?"):
    /// the rights a newly paired device gets – what the pairing dialog preselects – saved normalized in remote.json and
    /// remote-grants.json. Only from the PC's own interface (the device's command table never has it). A raise still
    /// pending is done first, so it can never override this choice later; when it still cannot be done the choice is
    /// refused (German message) instead of being lost on the next start.</summary>
    /// <returns>The defaults as saved.</returns>
    public async Task<RemoteDefaults> SetDefaults(RemoteDefaults defaults)
    {
        ArgumentNullException.ThrowIfNull(defaults);
        var normalized = defaults.Normalized();
        await Turn(() =>
        {
            if (_raisePending) RaiseGrantsOnce();
            if (_raisePending) throw new InvalidOperationException(RaisePendingMessage);
            Save(Config with { DeviceDefaults = normalized });
            return Task.CompletedTask;
        }).ConfigureAwait(false);
        AnnounceRaise();
        Raise();
        return normalized;
    }

    /// <summary>The card about the raise was closed ("remote.defaults" <c>noticeSeen</c>): it does not come back.</summary>
    public async Task NoticeSeen()
    {
        await Turn(() =>
        {
            if (Config.GrantsNotice is not null) Save(Config with { GrantsNotice = null });
            return Task.CompletedTask;
        }).ConfigureAwait(false);
        Raise();
    }

    /// <summary>
    /// A new install's choice from the installer (lane L5b: registry value "DeviceRights" through
    /// <see cref="RemoteDefaults.FromSetupTokens"/>, taken over once on the first start): saved as "deviceDefaults" and,
    /// while a step of the rights is still due, marked as chosen (<see cref="RemoteConfig.DefaultsChosen"/>), so no step
    /// overrides it – an unticked right stays unticked. The raise itself still runs: on a fresh install it finds no
    /// device and only marks the version; a reinstall over a kept data folder lifts its paired devices once (agreed with
    /// lane L5b). Call it before the controller is built (MainWindow, before InitRemote): the controller reads remote.json
    /// once and writes its whole state back with every change. Once the controller runs, <see cref="SetDefaults"/> is the
    /// way. A takeover that writes remote.json itself must set "defaultsChosen" (or the version) the same way.
    /// </summary>
    /// <param name="configPath">remote.json (default: in the data folder).</param>
    public static void TakeInstallerDefaults(RemoteDefaults choice, string? configPath = null)
    {
        ArgumentNullException.ThrowIfNull(choice);
        var path = configPath ?? RemoteConfig.DefaultPath;
        var config = RemoteConfig.Load(path);
        (config with
        {
            DeviceDefaults = choice.Normalized(),
            DefaultsChosen = config.GrantsVersion < RemoteConfig.CurrentGrantsVersion,
        }).Save(path);
    }
}

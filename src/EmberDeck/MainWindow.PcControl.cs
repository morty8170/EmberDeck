using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck;

// "PC-Steuerung" for the panel and the phones and tablets (Android app plan, lane L8a): the kitchen timers in the host
// (TimerService; the panel and every device show the same timer, it rings on the PC), "Nicht stören" asked of the panel
// (it belongs to the profile, which only the panel saves) and the monitors for the PC controls. A device reaches these
// through RemoteCommands.PcControl.cs only.
public partial class MainWindow
{
    private readonly TimerService _kitchen = new();

    /// <summary>Wires the kitchen timers (constructor): every change goes to the panel as "timers" (devices read them,
    /// timer.read), a timer that ran out rings on the PC, and "Nicht stören" a timer wants on or off goes to the panel as
    /// "dnd".</summary>
    private void InitPcControl()
    {
        _kitchen.Changed += () => Dispatcher.BeginInvoke(() => { if (!_closed) { Emit("timers", _kitchen.Read()); SyncAlarmSound(); } });
        _kitchen.DndWanted += on => Dispatcher.BeginInvoke(() => { if (!_closed) Emit("dnd", new { on }); });
        _kitchen.Finished += done => Dispatcher.BeginInvoke(() => KitchenTimerFinished(done));
    }

    /// <summary>A kitchen timer ran out: the notice "Timer abgelaufen" (source "Timer", which the panel shows even with
    /// "Nicht stören"), as the panel gave it until 0.30. A timer whose widget is gone meanwhile is forgotten without one.</summary>
    private void KitchenTimerFinished(TimerService.Finish done)
    {
        if (_closed) return;
        if (!TimerService.KitchenIds(_profile).Contains(done.Id)) { _kitchen.Forget(done.Id); return; }
        var notice = TimerService.Notice(done, DateTimeOffset.UtcNow, Loc.English);
        _notifications.Add(notice.Id, notice.Source, notice.Title, notice.Message, "normal");
        // "Alarm wiederholen, bis ich ihn beende": the sound goes on here and on the devices that show the timer, until
        // somebody ends it (a tap on the panel or a device) or 30 minutes have passed.
        if (TimerService.RepeatingIds(_profile).Contains(done.Id)) _kitchen.Ring(done.Id);
    }

    private readonly System.Windows.Threading.DispatcherTimer _alarmSound = new() { Interval = TimeSpan.FromSeconds(3) };
    private bool _alarmSoundWired;

    /// <summary>The PC's repeating alarm: a short system sound every three seconds while a timer's alarm rings.</summary>
    private void SyncAlarmSound()
    {
        if (!_alarmSoundWired)
        {
            _alarmSoundWired = true;
            _alarmSound.Tick += (_, _) =>
            {
                if (_closed || !_kitchen.IsRinging) { _alarmSound.Stop(); return; }
                System.Media.SystemSounds.Exclamation.Play();
            };
        }
        if (_kitchen.IsRinging && !_closed)
        {
            if (_alarmSound.IsEnabled) return;
            _alarmSound.Start();
            System.Media.SystemSounds.Exclamation.Play();
        }
        else _alarmSound.Stop();
    }

    /// <summary>"Nicht stören" as last saved (a timer switches it on only when it is off).</summary>
    private bool DndOn => _profile?["settings"]?["dnd"] is JsonValue value && value.TryGetValue<bool>(out var on) && on;

    /// <summary>The panel sends its live "Nicht stören" with its own start ("dndOn", as the widget decided before 0.31);
    /// a device's start goes by the saved profile, which can lag behind a switch on the panel by its autosave delay.</summary>
    private object StartKitchenTimer(JsonNode args) =>
        _kitchen.Start(Arg.Str(args, "id"), Arg.Flag(args, "dnd"), args["dndOn"] is null ? DndOn : Arg.Bool(args, "dndOn"));

    /// <summary>A device changed something of "PC-Steuerung" (RemoteCommands.PcControl.cs): a Windows notification
    /// "PC-Steuerung vom Gerät" naming the device and what (fixed words, never a window title); the log only notes that one
    /// came.</summary>
    private void NoticePcControl(IRemoteCaller caller, string what)
    {
        Log.Info("remote", "pc control");
        if (_closed || _tray == null) return;
        var name = caller.Device.Name;
        _tray.Notify(Loc.T("PC-Steuerung vom Gerät", "PC control from a device"),
            Loc.T($"„{what}“ – ausgelöst von „{name}“.", $"“{what}” – triggered from “{name}”."),
            () => OpenRemote("center"));
    }

    /// <summary>The panel hands over a timer it kept before this start (TimerService.Adopt).</summary>
    private object AdoptKitchenTimer(JsonNode args) => _kitchen.Adopt(Arg.Str(args, "id"), Arg.Int(args, "duration", 0),
        args["end"] is null ? null : (long)Arg.Number(args, "end", 0), Arg.Int(args, "remaining", -1), Arg.Flag(args, "dndSet"),
        args["recent"] is JsonArray recent ? recent.Select(s => s is JsonValue v && v.TryGetValue<int>(out var seconds) ? seconds : 0).ToArray() : null);

    /// <summary>"Nicht stören" from a device (RemoteCommands.PcControl.cs): the panel switches it in its profile.</summary>
    private object AskDnd(JsonNode args)
    {
        Emit("dnd", new { on = Arg.Bool(args, "on") });
        return true;
    }

    /// <summary>The monitors for the PC controls (a device gets them as handles, RemoteCommands.PcControl.cs).</summary>
    private object DisplayList() => RemoteCommandTable.Displays(_publisher.Snapshot, null, false, id => id);
}

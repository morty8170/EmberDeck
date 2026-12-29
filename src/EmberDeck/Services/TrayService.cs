using System.Drawing;
using WinForms = System.Windows.Forms;

namespace EmberDeck.Services;

/// <summary>What the notification-area entries for phones and tablets do: allow connections or not (the settings switch,
/// Notaus), open the pairing, open the window "Handy &amp; Tablet".</summary>
internal sealed record TrayRemote(Action<bool> SetEnabled, Action Pair, Action Devices);

/// <summary>
/// EmberDeck's icon in the notification area (next to the clock, or under "show hidden icons"). EmberDeck runs in the
/// background from there instead of taking a taskbar button (setting "Auch in der Taskleiste anzeigen", default off).
/// Left click shows or hides the deck; the menu offers show, "Problem melden", the entries for phones and tablets (only
/// with a usage that includes them: "Geräte dürfen sich verbinden" ticked while on, "Gerät koppeln…", "Handy &amp;
/// Tablet…"), "Clips bereithalten" once the person has switched the last seconds on, and quit. The tooltip counts the connected
/// devices and says while clips are kept ready.
/// </summary>
internal sealed class TrayService : IDisposable
{
    internal static bool ShouldReveal(bool hidden, bool covered) => hidden || covered;

    private readonly WinForms.NotifyIcon _icon;
    private readonly WinForms.ToolStripMenuItem _show, _report, _remote, _pair, _devices, _clips, _quit;
    private readonly WinForms.ToolStripSeparator _remoteEnd, _clipsEnd;
    private readonly Icon? _ownIcon;
    private int _connected;
    private bool _keeping;

    /// <param name="report">"Problem melden": a quick report built by the host alone, so it also works while the
    /// interface hangs.</param>
    /// <param name="remote">The entries for phones and tablets; null: none.</param>
    /// <param name="clips">"Clips bereithalten" was ticked or not; null: never offered.</param>
    /// <param name="showIcon">False only in tests: the menu is built, no icon appears.</param>
    public TrayService(Action toggle, Action show, Action report, Action quit, TrayRemote? remote = null, Action<bool>? clips = null, bool showIcon = true)
    {
        _show = new WinForms.ToolStripMenuItem("", null, (_, _) => show()) { Font = new Font(WinForms.Control.DefaultFont, FontStyle.Bold) };
        _report = new WinForms.ToolStripMenuItem("", null, (_, _) => report());
        _remote = new WinForms.ToolStripMenuItem("", null, (_, _) => remote?.SetEnabled(!_remote!.Checked)) { Available = false };
        _pair = new WinForms.ToolStripMenuItem("", null, (_, _) => remote?.Pair()) { Available = false };
        _devices = new WinForms.ToolStripMenuItem("", null, (_, _) => remote?.Devices()) { Available = false };
        _remoteEnd = new WinForms.ToolStripSeparator { Available = false };
        _clips = new WinForms.ToolStripMenuItem("", null, (_, _) => clips?.Invoke(!_clips!.Checked)) { Available = false };
        _clipsEnd = new WinForms.ToolStripSeparator { Available = false };
        _quit = new WinForms.ToolStripMenuItem("", null, (_, _) => quit());
        Menu = new WinForms.ContextMenuStrip();
        var menu = Menu;
        menu.Items.Add(_show); menu.Items.Add(_report); menu.Items.Add(new WinForms.ToolStripSeparator());
        menu.Items.Add(_remote); menu.Items.Add(_pair); menu.Items.Add(_devices); menu.Items.Add(_remoteEnd);
        menu.Items.Add(_clips); menu.Items.Add(_clipsEnd);
        menu.Items.Add(_quit);
        _ownIcon = showIcon ? LoadIcon() : null;
        _icon = new WinForms.NotifyIcon { Icon = _ownIcon ?? SystemIcons.Application, Text = "EmberDeck", ContextMenuStrip = menu, Visible = showIcon };
        _icon.MouseClick += (_, e) => { if (e.Button == WinForms.MouseButtons.Left) toggle(); };
        _icon.BalloonTipClicked += (_, _) => { var action = _noticeClicked; _noticeClicked = null; action?.Invoke(); };
        UpdateTexts();
    }

    /// <summary>The menu (tests read its entries).</summary>
    internal WinForms.ContextMenuStrip Menu { get; }

    /// <summary>The tooltip of the icon.</summary>
    internal string Tooltip => _icon.Text;

    private Action? _noticeClicked;
    /// <summary>A Windows notification from the notification-area icon (shown even while the deck is hidden). Clicking it
    /// runs <paramref name="clicked"/>. "Do not disturb" may hold it back; that is Windows' decision.</summary>
    public void Notify(string title, string text, Action clicked)
    {
        _noticeClicked = clicked;
        _icon.BalloonTipTitle = title; _icon.BalloonTipText = text; _icon.BalloonTipIcon = WinForms.ToolTipIcon.Info;
        _icon.ShowBalloonTip(10_000);
    }

    /// <summary>The entries for phones and tablets: shown with a usage that includes them
    /// (<paramref name="available"/>), the first ticked while switched on; the tooltip names the connected devices.</summary>
    public void SetRemote(bool available, bool enabled, int connected)
    {
        _remote.Available = _pair.Available = _devices.Available = _remoteEnd.Available = available;
        _remote.Checked = enabled;
        _connected = Math.Max(0, connected);
        UpdateTooltip();
    }

    /// <summary>The entry for the last seconds: shown once the person has said yes to them and this PC can do it
    /// (<paramref name="offered"/>), ticked while switched on; the tooltip says when some are really kept.</summary>
    public void SetCapture(bool offered, bool on, bool keeping)
    {
        if ((_clips.Available, _clips.Checked, _keeping) == (offered, on, keeping)) return;
        _clips.Available = _clipsEnd.Available = offered;
        _clips.Checked = on;
        _keeping = keeping;
        UpdateTooltip();
    }

    /// <summary>Menu in the interface language (called again when the language changes).</summary>
    public void UpdateTexts()
    {
        _show.Text = Loc.T("EmberDeck anzeigen", "Show EmberDeck");
        _report.Text = Loc.T("Problem melden", "Report a problem");
        // The switch says what its tick means; the area's name belongs to the entry that opens it.
        _remote.Text = Loc.T("Geräte dürfen sich verbinden", "Devices may connect");
        _pair.Text = Loc.T("Gerät koppeln…", "Pair a device…");
        // "&&": a single "&" would mark the next letter as the menu's access key instead of showing it.
        _devices.Text = Loc.T("Handy && Tablet…", "Phone && tablet…");
        _clips.Text = Loc.T("Clips bereithalten", "Keep clips ready");
        _quit.Text = Loc.T("EmberDeck beenden", "Quit EmberDeck");
        UpdateTooltip();
    }

    /// <summary>"EmberDeck", or "EmberDeck · 2 Geräte verbunden · Clips bereit" (Windows shows at most 127 characters).</summary>
    private void UpdateTooltip() => _icon.Text = "EmberDeck" + _connected switch
    {
        0 => "",
        1 => " · " + Loc.T("1 Gerät verbunden", "1 device connected"),
        var n => " · " + Loc.T($"{n} Geräte verbunden", $"{n} devices connected"),
    } + (_keeping ? " · " + Loc.T("Clips bereit", "clips ready") : "");

    private static Icon? LoadIcon()
    {
        try { return Environment.ProcessPath is { } exe ? Icon.ExtractAssociatedIcon(exe) : null; }
        catch (Exception ex) { Log.Error("tray-icon", ex); return null; }
    }

    public void Dispose()
    {
        _icon.Visible = false;
        _icon.Dispose(); _ownIcon?.Dispose(); Menu.Dispose();
    }
}

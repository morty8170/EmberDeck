using System.Drawing;
using WinForms = System.Windows.Forms;

namespace EmberDeck.Services;

/// <summary>
/// EmberDeck's icon in the notification area (next to the clock, or under "show hidden icons"). EmberDeck runs in the
/// background from there instead of taking a taskbar button (setting "Auch in der Taskleiste anzeigen", default off).
/// Left click shows or hides the deck; the menu offers show, "Problem melden" and quit.
/// </summary>
internal sealed class TrayService : IDisposable
{
    private readonly WinForms.NotifyIcon _icon;
    private readonly WinForms.ToolStripMenuItem _show, _report, _quit;
    private readonly Icon? _ownIcon;

    /// <param name="report">"Problem melden": a quick report built by the host alone, so it also works while the
    /// interface hangs.</param>
    public TrayService(Action toggle, Action show, Action report, Action quit)
    {
        _show = new WinForms.ToolStripMenuItem("", null, (_, _) => show()) { Font = new Font(WinForms.Control.DefaultFont, FontStyle.Bold) };
        _report = new WinForms.ToolStripMenuItem("", null, (_, _) => report());
        _quit = new WinForms.ToolStripMenuItem("", null, (_, _) => quit());
        var menu = new WinForms.ContextMenuStrip();
        menu.Items.Add(_show); menu.Items.Add(_report); menu.Items.Add(new WinForms.ToolStripSeparator()); menu.Items.Add(_quit);
        _ownIcon = LoadIcon();
        _icon = new WinForms.NotifyIcon { Icon = _ownIcon ?? SystemIcons.Application, Text = "EmberDeck", ContextMenuStrip = menu, Visible = true };
        _icon.MouseClick += (_, e) => { if (e.Button == WinForms.MouseButtons.Left) toggle(); };
        _icon.BalloonTipClicked += (_, _) => { var action = _noticeClicked; _noticeClicked = null; action?.Invoke(); };
        UpdateTexts();
    }

    private Action? _noticeClicked;
    /// <summary>A Windows notification from the notification-area icon (shown even while the deck is hidden). Clicking it
    /// runs <paramref name="clicked"/>. "Do not disturb" may hold it back; that is Windows' decision.</summary>
    public void Notify(string title, string text, Action clicked)
    {
        _noticeClicked = clicked;
        _icon.BalloonTipTitle = title; _icon.BalloonTipText = text; _icon.BalloonTipIcon = WinForms.ToolTipIcon.Info;
        _icon.ShowBalloonTip(10_000);
    }

    /// <summary>Menu in the interface language (called again when the language changes).</summary>
    public void UpdateTexts()
    {
        _show.Text = Loc.T("EmberDeck anzeigen", "Show EmberDeck");
        _report.Text = Loc.T("Problem melden", "Report a problem");
        _quit.Text = Loc.T("EmberDeck beenden", "Quit EmberDeck");
    }

    private static Icon? LoadIcon()
    {
        try { return Environment.ProcessPath is { } exe ? Icon.ExtractAssociatedIcon(exe) : null; }
        catch (Exception ex) { Log.Error("tray-icon", ex); return null; }
    }

    public void Dispose()
    {
        _icon.Visible = false;
        _icon.Dispose(); _ownIcon?.Dispose();
    }
}

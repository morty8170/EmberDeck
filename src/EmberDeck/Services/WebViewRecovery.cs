using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Services;

/// <summary>What the host does when a process of the embedded browser fails (see <see cref="WebViewRecovery"/>).</summary>
public enum RecoveryStep { None, Reload, Replace, RedrawAfterGpu }

/// <summary>
/// The deck runs unattended and heals itself after a failure of the embedded browser: a crashed or hanging page is loaded
/// again, a browser process that ended means a new control, and after the GPU process ended (a graphics driver reset,
/// Win+Ctrl+Shift+B, a driver update) the page is drawn anew once Chromium has started a new GPU process – without that
/// the panel could stay white until EmberDeck was restarted. Everything else (utility processes, a wallpaper frame)
/// recovers on its own. Budgets keep it from reloading in a loop (MainWindow: 3 crash restarts in 5 minutes, and
/// <see cref="GpuRedraws"/> redraws in <see cref="GpuWindow"/>).
/// </summary>
public static class WebViewRecovery
{
    /// <summary>Wait after the GPU process ended before drawing the page anew (Chromium starts the new one meanwhile;
    /// further failures in that time give one redraw).</summary>
    public static readonly TimeSpan GpuSettle = TimeSpan.FromSeconds(2);

    /// <summary>At most this many redraws after GPU failures within <see cref="GpuWindow"/>.</summary>
    public const int GpuRedraws = 4;
    public static readonly TimeSpan GpuWindow = TimeSpan.FromMinutes(10);

    public static RecoveryStep Decide(CoreWebView2ProcessFailedKind kind) => kind switch
    {
        CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive => RecoveryStep.Reload,
        CoreWebView2ProcessFailedKind.BrowserProcessExited => RecoveryStep.Replace,
        CoreWebView2ProcessFailedKind.GpuProcessExited => RecoveryStep.RedrawAfterGpu,
        _ => RecoveryStep.None,
    };
}

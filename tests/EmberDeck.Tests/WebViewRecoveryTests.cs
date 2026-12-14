using EmberDeck.Services;
using Microsoft.Web.WebView2.Core;

namespace EmberDeck.Tests;

/// <summary>After a graphics driver reset (Win+Ctrl+Shift+B) the panel stayed white until EmberDeck was restarted: a GPU
/// process that ended now draws the page anew, once per burst and within a budget, so it never reloads in a loop.</summary>
public sealed class WebViewRecoveryTests
{
    [Fact]
    public void Each_failure_gets_its_step()
    {
        Assert.Equal(RecoveryStep.Reload, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.RenderProcessExited));
        Assert.Equal(RecoveryStep.Reload, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.RenderProcessUnresponsive));
        Assert.Equal(RecoveryStep.Replace, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.BrowserProcessExited));
        Assert.Equal(RecoveryStep.RedrawAfterGpu, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.GpuProcessExited));
        // Utility processes and frames recover on their own.
        Assert.Equal(RecoveryStep.None, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.UtilityProcessExited));
        Assert.Equal(RecoveryStep.None, WebViewRecovery.Decide(CoreWebView2ProcessFailedKind.FrameRenderProcessExited));
    }

    [Fact]
    public void Gpu_redraws_have_their_own_budget_and_never_loop()
    {
        var budget = new RestartBudget(WebViewRecovery.GpuRedraws, WebViewRecovery.GpuWindow);
        var start = new DateTime(2026, 12, 14, 22, 0, 0, DateTimeKind.Utc);
        for (var i = 0; i < WebViewRecovery.GpuRedraws; i++) Assert.True(budget.TryUse(start.AddSeconds(i * 3)));
        // A driver that keeps resetting: no further reloads in the window ...
        Assert.False(budget.TryUse(start.AddMinutes(5)));
        // ... and redraws again once it is over.
        Assert.True(budget.TryUse(start.Add(WebViewRecovery.GpuWindow).AddSeconds(1)));
        Assert.True(WebViewRecovery.GpuSettle >= TimeSpan.FromSeconds(1));
    }

    [Fact]
    public void The_host_follows_the_decision_and_redraws_once_per_burst()
    {
        var webView = Repository.Read("src/EmberDeck/MainWindow.WebView.cs").Replace("\r\n", "\n");
        Assert.Contains("var step = WebViewRecovery.Decide(kind);", webView, StringComparison.Ordinal);
        Assert.Contains("case RecoveryStep.RedrawAfterGpu:", webView, StringComparison.Ordinal);
        Assert.Contains("RestartBudget _gpuRedraws = new(WebViewRecovery.GpuRedraws, WebViewRecovery.GpuWindow)", webView, StringComparison.Ordinal);
        var redraw = webView[webView.IndexOf("private async Task RedrawAfterGpuAsync()", StringComparison.Ordinal)..];
        redraw = redraw[..redraw.IndexOf("\n    }", StringComparison.Ordinal)];
        // One redraw per burst (a pending one absorbs further failures), after the settle time, within the budget.
        Assert.Contains("if (_closed || _gpuRedrawPending) return;", redraw, StringComparison.Ordinal);
        Assert.True(redraw.IndexOf("await Task.Delay(WebViewRecovery.GpuSettle);", StringComparison.Ordinal) < redraw.IndexOf("_gpuRedraws.TryUse", StringComparison.Ordinal));
        Assert.True(redraw.IndexOf("_gpuRedraws.TryUse", StringComparison.Ordinal) < redraw.IndexOf("core.Reload();", StringComparison.Ordinal));
    }
}

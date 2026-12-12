using EmberDeck.Services;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>Error paths of the host stay harmless: the logger never throws, background work reports its failures, a
/// failing protection check backs off, and a failed start ends instead of leaving an invisible process.</summary>
[Collection("AppPaths")]
public sealed class HostStabilityTests
{
    private static string LogFile => Path.Combine(AppPaths.Root, "emberdeck.log");
    private static string[] LogLines() => File.Exists(LogFile) ? File.ReadAllLines(LogFile) : [];

    [Fact]
    public void The_logger_never_throws_when_the_log_cannot_be_written()
    {
        Log.Error("before-read-only", new InvalidOperationException("x"));
        var attributes = File.GetAttributes(LogFile);
        File.SetAttributes(LogFile, attributes | FileAttributes.ReadOnly);
        try
        {
            var error = Record.Exception(() => Log.Error("read-only-log", new InvalidOperationException("x")));
            Assert.Null(error);
        }
        finally { File.SetAttributes(LogFile, attributes); }
    }

    [Fact]
    public async Task Forgotten_tasks_log_their_failure()
    {
        var done = "forget-done-" + Guid.NewGuid().ToString("N")[..8];
        Task.FromException(new InvalidOperationException("x")).Forget(done);
        Assert.Contains(LogLines(), line => line.Contains(done, StringComparison.Ordinal));

        var later = "forget-later-" + Guid.NewGuid().ToString("N")[..8];
        var source = new TaskCompletionSource();
        source.Task.Forget(later);
        source.SetException(new TimeoutException());
        for (var i = 0; i < 50 && !LogLines().Any(line => line.Contains(later, StringComparison.Ordinal)); i++) await Task.Delay(20);
        Assert.Contains(LogLines(), line => line.Contains(later, StringComparison.Ordinal) && line.Contains(nameof(TimeoutException), StringComparison.Ordinal));

        // A task that ends normally logs nothing.
        var fine = "forget-fine-" + Guid.NewGuid().ToString("N")[..8];
        Task.CompletedTask.Forget(fine);
        Assert.DoesNotContain(LogLines(), line => line.Contains(fine, StringComparison.Ordinal));
    }

    [Fact]
    public async Task A_failing_protection_check_waits_instead_of_running_with_every_poll()
    {
        var check = new SecurityCheck(() => throw new InvalidOperationException("Windows refused"));
        await Assert.ThrowsAsync<InvalidOperationException>(check.RunAsync);
        Assert.Equal(nameof(InvalidOperationException), check.LastError);
        Assert.True(check.NextFull > DateTimeOffset.UtcNow.AddMinutes(10), $"next check at {check.NextFull}");
        Assert.False(check.Due);
    }

    [Fact]
    public void Start_handlers_come_first_and_a_failed_window_build_ends_the_process()
    {
        // Structural: building the main window needs a desktop session, so the order in App.OnStartup is checked.
        var app = Repository.Read("src/EmberDeck/App.xaml.cs");
        var unobserved = app.IndexOf("TaskScheduler.UnobservedTaskException", StringComparison.Ordinal);
        var configure = app.IndexOf("AppPaths.Configure(", StringComparison.Ordinal);
        Assert.True(unobserved > 0 && unobserved < configure, "UnobservedTaskException is registered before the data folder is chosen");
        Assert.True(app.IndexOf("DispatcherUnhandledException +=", StringComparison.Ordinal) < configure);
        var window = app.IndexOf("new MainWindow(", StringComparison.Ordinal);
        var tryBlock = app.LastIndexOf("try", window, StringComparison.Ordinal);
        Assert.True(tryBlock > app.IndexOf("_instance = new Mutex", StringComparison.Ordinal), "the window is built inside a try after the lock is taken");
        var failed = app[app.IndexOf("private void StartFailed", StringComparison.Ordinal)..];
        Assert.Contains("ReleaseInstance();", failed);
        Assert.Contains("Shutdown(1);", failed);
        Assert.Contains("MessageBox.Show(Loc.T(", failed);
    }
}

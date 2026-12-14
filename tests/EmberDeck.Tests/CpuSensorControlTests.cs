using System.ComponentModel;
using System.Diagnostics;
using EmberDeck.Services;
using EmberDeck.Services.Report;

namespace EmberDeck.Tests;

/// <summary>
/// A stopped CPU sensor service (seen after an in-app update): which hint the dashboard shows, what "Dienst starten"
/// starts (sc.exe by full path, elevated, fixed arguments) and what the interface hears back. Nothing runs: fake starts
/// and fake service states stand in for Process.Start and the service manager. All facts are artificial.
/// </summary>
public sealed class CpuSensorControlTests
{
    private static Func<CpuSensorState> States(params CpuSensorState[] states)
    {
        var index = 0;
        return () => states[Math.Min(index++, states.Length - 1)];
    }

    private static readonly Func<TimeSpan, Task> NoDelay = _ => Task.CompletedTask;

    [Fact]
    public void A_stopped_service_is_named_as_the_cause_of_a_missing_temperature()
    {
        var noSample = ((int?)null, "Der CPU-Sensordienst liefert noch keinen Messwert.");
        Assert.Equal(CpuSensorAccess.ServiceStopped, CpuSensorAccess.WithServiceState(noSample, () => CpuSensorState.Stopped).Issue);
        Assert.Equal(CpuSensorAccess.ServiceStopped, CpuSensorAccess.WithServiceState((null, "Der letzte Wert des CPU-Sensordienstes ist veraltet."), () => CpuSensorState.Stopped).Issue);
        Assert.Equal(CpuSensorAccess.ServiceMissing, CpuSensorAccess.WithServiceState(noSample, () => CpuSensorState.Absent).Issue);
        // Running, starting or not readable: the service's own hint stays.
        foreach (var state in new[] { CpuSensorState.Running, CpuSensorState.Starting, CpuSensorState.Unknown })
            Assert.Equal(noSample.Item2, CpuSensorAccess.WithServiceState(noSample, () => state).Issue);
    }

    [Fact]
    public void With_a_temperature_the_service_state_is_not_even_asked()
    {
        var asked = false;
        var result = CpuSensorAccess.WithServiceState((55, null), () => { asked = true; return CpuSensorState.Stopped; });
        Assert.Equal(55, result.Temperature);
        Assert.Null(result.Issue);
        Assert.False(asked);
    }

    [Fact]
    public void The_hints_no_longer_claim_the_setup_sets_the_service_up_by_itself()
    {
        var source = Repository.Read("src/EmberDeck/Services/CpuSensorAccess.cs");
        Assert.DoesNotContain("richtet ihn automatisch ein", source);
        Assert.Equal("serviceStopped", CategoryChecks.CpuIssue(CpuSensorAccess.ServiceStopped));
        Assert.Equal("serviceMissing", CategoryChecks.CpuIssue(CpuSensorAccess.ServiceMissing));
    }

    [Fact]
    public void The_interface_offers_the_button_for_exactly_the_hosts_text()
    {
        var ui = Repository.Read("src/ui/src/sensorServiceHint.tsx");
        Assert.Contains($"export const CPU_SENSOR_STOPPED = \"{CpuSensorAccess.ServiceStopped}\";", ui);
    }

    [Fact]
    public async Task Starting_runs_sc_exe_by_full_path_elevated_with_fixed_arguments()
    {
        ProcessStartInfo? started = null;
        var result = await CpuSensorControl.RequestAsync(info => { started = info; return Task.FromResult(0); },
            States(CpuSensorState.Stopped, CpuSensorState.Starting, CpuSensorState.Running), NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5));
        Assert.Equal(CpuSensorControl.Running, result);
        Assert.NotNull(started);
        Assert.Equal("runas", started!.Verb);
        Assert.True(started.UseShellExecute);
        Assert.Equal(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "sc.exe"), started.FileName);
        Assert.True(Path.IsPathRooted(started.FileName));
        Assert.Equal("start EmberDeckCpuSensor", started.Arguments);
        Assert.Equal(ProcessWindowStyle.Hidden, started.WindowStyle);
    }

    [Fact]
    public async Task A_running_service_needs_no_prompt()
    {
        var started = false;
        var result = await CpuSensorControl.RequestAsync(_ => { started = true; return Task.FromResult(0); }, () => CpuSensorState.Running, NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5));
        Assert.Equal(CpuSensorControl.Running, result);
        Assert.False(started);
    }

    [Fact]
    public async Task A_missing_service_is_not_started_but_explained()
    {
        var started = false;
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => CpuSensorControl.RequestAsync(_ => { started = true; return Task.FromResult(0); },
            () => CpuSensorState.Absent, NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5)));
        Assert.Equal(CpuSensorAccess.ServiceMissing, error.Message);
        Assert.False(started);
    }

    [Fact]
    public async Task A_declined_windows_prompt_is_its_own_answer()
    {
        var result = await CpuSensorControl.RequestAsync(_ => throw new Win32Exception(1223), () => CpuSensorState.Stopped, NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5));
        Assert.Equal(CpuSensorControl.Declined, result);
    }

    [Fact]
    public async Task A_prompt_windows_could_not_show_is_an_error()
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => CpuSensorControl.RequestAsync(_ => throw new Win32Exception(4551),
            () => CpuSensorState.Stopped, NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5)));
        Assert.Equal("Windows konnte den Start des CPU-Sensordienstes nicht anfragen.", error.Message);
    }

    [Fact]
    public async Task A_start_windows_refused_names_the_error()
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => CpuSensorControl.RequestAsync(_ => Task.FromResult(1058),
            () => CpuSensorState.Stopped, NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5)));
        Assert.Equal("Windows konnte den CPU-Sensordienst nicht starten (Fehler 1058).", error.Message);
    }

    [Fact]
    public async Task Already_running_in_the_meantime_counts_as_running()
    {
        var result = await CpuSensorControl.RequestAsync(_ => Task.FromResult(1056), States(CpuSensorState.Stopped, CpuSensorState.Running), NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5));
        Assert.Equal(CpuSensorControl.Running, result);
    }

    [Fact]
    public async Task A_service_that_ends_at_once_is_said_as_such()
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => CpuSensorControl.RequestAsync(_ => Task.FromResult(0),
            States(CpuSensorState.Stopped, CpuSensorState.Starting, CpuSensorState.Stopped), NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(5)));
        Assert.StartsWith("Der CPU-Sensordienst hat sich gleich wieder beendet", error.Message);
    }

    [Fact]
    public async Task Still_starting_or_no_answer_in_time_is_pending_not_running()
    {
        Assert.Equal(CpuSensorControl.Pending, await CpuSensorControl.RequestAsync(_ => Task.FromResult(0),
            States(CpuSensorState.Stopped, CpuSensorState.Starting), NoDelay, TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(1)));
        var never = new TaskCompletionSource<int>();
        Assert.Equal(CpuSensorControl.Pending, await CpuSensorControl.RequestAsync(_ => never.Task,
            () => CpuSensorState.Stopped, NoDelay, TimeSpan.FromMilliseconds(50), TimeSpan.FromSeconds(1)));
    }

    [Theory]
    [InlineData(1, "Stopped")]
    [InlineData(2, "Starting")]
    [InlineData(4, "Running")]
    [InlineData(3, "Unknown")]
    [InlineData(7, "Unknown")]
    public void Windows_service_states_map_to_what_the_button_can_help_with(int windows, string state) =>
        Assert.Equal(state, CpuSensorControl.FromWindows(windows).ToString());

    [Fact]
    public void The_setups_record_of_a_failed_start_is_read_strictly()
    {
        Assert.Equal(1058, CpuSensorAccess.ParseSetupStartError("1058 2026-12-14 10:20:00"));
        Assert.Equal(-1, CpuSensorAccess.ParseSetupStartError("-1 2026-12-14 10:20:00"));
        Assert.Null(CpuSensorAccess.ParseSetupStartError(null));
        Assert.Null(CpuSensorAccess.ParseSetupStartError("1058"));
        Assert.Null(CpuSensorAccess.ParseSetupStartError("x 2026-12-14 10:20:00"));
        Assert.Null(CpuSensorAccess.ParseSetupStartError("1058 C:\\Users\\someone 10:20:00"));
        // Same key and value name as the installer writes.
        var script = Repository.Read("installer/EmberDeck.iss");
        Assert.Contains($"SetupStatusKey = '{CpuSensorAccess.SetupStatusPath}';", script);
        Assert.Contains($"StartErrorName = '{CpuSensorAccess.SetupStartErrorName}';", script);
    }
}

using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>
/// "FPS freischalten" on the host: what is started (elevated PowerShell by full path, the account by SID) and what the
/// interface hears back. Nothing runs: a fake start stands in for Process.Start.
/// </summary>
public sealed class FpsPermissionTests
{
    private const string Sid = "S-1-5-21-1000000000-2000000000-3000000000-1001";

    [Fact]
    public async Task A_membership_read_back_is_reported_as_member()
    {
        ProcessStartInfo? started = null;
        var result = await FpsPermission.RequestAsync(info => { started = info; return Task.FromResult(0); }, Sid, TimeSpan.FromSeconds(5));
        Assert.Equal(FpsPermission.Member, result);
        Assert.NotNull(started);
        Assert.Equal("runas", started!.Verb);
        Assert.True(started.UseShellExecute);
        Assert.Equal(AppPaths.PowerShell, started.FileName);
        Assert.True(Path.IsPathRooted(started.FileName));
        var encoded = started.Arguments.Split(' ').Last();
        var script = Encoding.Unicode.GetString(Convert.FromBase64String(encoded));
        Assert.Contains($"SecurityIdentifier '{Sid}'", script);
        Assert.Contains("S-1-5-32-559", script);
    }

    [Fact]
    public async Task A_declined_windows_prompt_is_its_own_answer()
    {
        var result = await FpsPermission.RequestAsync(_ => throw new Win32Exception(1223), Sid, TimeSpan.FromSeconds(5));
        Assert.Equal(FpsPermission.Declined, result);
    }

    [Fact]
    public async Task A_prompt_windows_could_not_show_is_an_error_not_a_silent_decline()
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => FpsPermission.RequestAsync(_ => throw new Win32Exception(4551), Sid, TimeSpan.FromSeconds(5)));
        Assert.Equal("Windows konnte die Freigabe nicht anfragen.", error.Message);
    }

    [Fact]
    public async Task A_membership_windows_refused_says_so()
    {
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => FpsPermission.RequestAsync(_ => Task.FromResult(2), Sid, TimeSpan.FromSeconds(5)));
        Assert.StartsWith("Windows hat dieses Konto nicht in die Gruppe „Leistungsprotokollbenutzer“ aufgenommen", error.Message);
    }

    [Fact]
    public async Task No_answer_in_time_is_reported_as_pending_not_as_granted()
    {
        var never = new TaskCompletionSource<int>();
        var result = await FpsPermission.RequestAsync(_ => never.Task, Sid, TimeSpan.FromMilliseconds(50));
        Assert.Equal(FpsPermission.Pending, result);
    }

    [Fact]
    public async Task Only_a_real_account_id_reaches_the_script()
    {
        var started = false;
        await Assert.ThrowsAsync<InvalidDataException>(() => FpsPermission.RequestAsync(_ => { started = true; return Task.FromResult(0); }, "S-1-5'; Remove-Item x", TimeSpan.FromSeconds(5)));
        Assert.False(started);
    }
}

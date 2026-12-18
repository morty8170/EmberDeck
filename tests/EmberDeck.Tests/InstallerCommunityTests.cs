using EmberDeck.Services;
using Microsoft.Win32;

namespace EmberDeck.Tests;

/// <summary>"Zum Discord-Server" on the setup's thank-you page: the value "Community" = "joined" is taken over once at the
/// first start (and removed), so the app does not invite to the community server again. Anything else is no answer.</summary>
public sealed class InstallerCommunityTests : IDisposable
{
    private readonly string _key = @"Software\EmberDeck-Tests\community-" + Guid.NewGuid().ToString("N");

    public void Dispose() { try { Registry.CurrentUser.DeleteSubKeyTree(_key, throwOnMissingSubKey: false); } catch (UnauthorizedAccessException) { } }

    private void Write(object value, RegistryValueKind kind = RegistryValueKind.String)
    {
        using var key = Registry.CurrentUser.CreateSubKey(_key, true, RegistryOptions.Volatile);
        key.SetValue(AppInfo.CommunityValue, value, kind);
    }

    [Fact]
    public void Joined_in_the_installer_is_taken_once_and_removed()
    {
        Write("joined");
        var taken = 0;
        Assert.True(AppInfo.TakeInstallerCommunity(false, Registry.CurrentUser, _key, ref taken));
        Assert.False(AppInfo.TakeInstallerCommunity(false, Registry.CurrentUser, _key, ref taken));
        var nextStart = 0;
        Assert.False(AppInfo.TakeInstallerCommunity(false, Registry.CurrentUser, _key, ref nextStart));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
    }

    [Theory]
    [InlineData("yes")]
    [InlineData("")]
    public void Any_other_value_is_no_answer_but_goes_too(string value)
    {
        Write(value);
        var taken = 0;
        Assert.False(AppInfo.TakeInstallerCommunity(false, Registry.CurrentUser, _key, ref taken));
        Assert.Null(Registry.CurrentUser.OpenSubKey(_key));
    }

    [Fact]
    public void A_copy_with_its_own_data_folder_leaves_it_alone()
    {
        Write("joined");
        var taken = 0;
        Assert.False(AppInfo.TakeInstallerCommunity(true, Registry.CurrentUser, _key, ref taken));
        using var key = Registry.CurrentUser.OpenSubKey(_key);
        Assert.Equal("joined", key?.GetValue(AppInfo.CommunityValue));
    }
}

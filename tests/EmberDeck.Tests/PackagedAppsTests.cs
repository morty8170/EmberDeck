using EmberDeck.Services;

namespace EmberDeck.Tests;

/// <summary>Store apps by the file of their program (PackagedApps): reported from a call in WhatsApp, which the mixer called
/// "WhatsApp.Root" and showed with a letter instead of its picture. Invented packages; the last test asks this PC's own.</summary>
public sealed class PackagedAppsTests
{
    [Theory]
    [InlineData(@"C:\Program Files\WindowsApps\1234Contoso.BlueMessenger_2.2650.7.0_x64__cv1g1gvanyjgm\Blue.Root.exe", "1234Contoso.BlueMessenger_2.2650.7.0_x64__cv1g1gvanyjgm")]
    // On another drive, deeper inside, with a resource part in its name.
    [InlineData(@"D:\WindowsApps\Contoso.Player_11.2.0.0_neutral_split.scale-100_8wekyb3d8bbwe\app\Player.exe", "Contoso.Player_11.2.0.0_neutral_split.scale-100_8wekyb3d8bbwe")]
    // The shortcuts to such apps, a normal program, and a folder that only has the name.
    [InlineData(@"C:\Users\Public\AppData\Local\Microsoft\WindowsApps\player.exe", null)]
    [InlineData(@"C:\Users\Public\AppData\Local\Microsoft\WindowsApps\Contoso.Player_8wekyb3d8bbwe\player.exe", null)]
    [InlineData(@"C:\Program Files\Player\Player.exe", null)]
    [InlineData(@"C:\WindowsApps\My tools\Player.exe", null)]
    [InlineData("", null)]
    public void The_package_is_read_from_the_path(string path, string? package) => Assert.Equal(package, PackagedApps.PackageOf(path));

    [Theory]
    [InlineData("WhatsApp.Root", true)]
    [InlineData("Contoso.Media.Player", true)]
    [InlineData("Spotify", false)]
    [InlineData("Paint.NET 5", false)]
    public void A_technical_name_has_dots_and_no_words(string name, bool technical) => Assert.Equal(technical, PackagedApps.Technical(name));

    [Fact]
    public void Of_several_names_the_one_the_process_begins_with_counts()
    {
        Assert.Equal(0, PackagedApps.Fitting(["Anything"], "Blue.Root"));
        Assert.Equal(1, PackagedApps.Fitting(["Mail", "Calendar Plus"], "Calendar.Host"));
        Assert.Equal(-1, PackagedApps.Fitting(["Mail", "Calendar"], "HxOutlook"));
        Assert.Equal(-1, PackagedApps.Fitting([], "Blue.Root"));
    }

    [Fact]
    public void A_program_outside_the_store_is_not_looked_up()
    {
        Assert.Null(PackagedApps.Name(@"C:\Program Files\Player\Player.exe"));
        Assert.Null(PackagedApps.Logo(@"C:\Program Files\Player\Player.exe"));
        // A package that is not there (any more): no name, no error.
        Assert.Null(PackagedApps.Name(@"C:\Program Files\WindowsApps\1234Contoso.BlueMessenger_2.2650.7.0_x64__cv1g1gvanyjgm\Blue.Root.exe"));
    }

    [Theory]
    [InlineData("Blue.Root", "Blue.Root", "Blue Messenger", "Blue Messenger")]
    [InlineData("Blue.Root", null, "Blue Messenger", "Blue Messenger")]
    // A file with a name for people keeps it, also when the start menu says more; without a package nothing changes.
    [InlineData("tune", "Loud Music", "Loud Music - Songs and Podcasts", "Loud Music")]
    [InlineData("Blue.Root", "Blue.Root", null, "Blue.Root")]
    public void A_store_app_is_called_what_the_start_menu_calls_it(string process, string? product, string? app, string expected) =>
        Assert.Equal(expected, AudioPrograms.Title(process, new FileFacts(product, null, null, app), false));
}

using EmberDeck.Services;
using static EmberDeck.Services.PlayerPrograms;

namespace EmberDeck.Tests;

/// <summary>Which program in the mixer a player sounds through: by the ids Windows gives players and the processes that have an audio
/// session. Invented programs next to the public names of a few apps and browsers.</summary>
public sealed class PlayerProgramsTests
{
    private static Sounding Program(string process, string? path = null, string? app = null, string? key = null) => new(key ?? process.ToLowerInvariant(), process, path ?? $@"C:\Apps\{process}.exe", app);
    private static readonly Sounding Spotify = Program("Spotify"), Vlc = Program("vlc"), Chrome = Program("chrome"), Edge = Program("msedge"), Fox = Program("firefox");

    [Theory]
    [InlineData("Spotify.exe", "spotify")]
    [InlineData("Spotify", "spotify")]
    [InlineData(@"{6D809377-6AF0-444B-8957-A3773F02200E}\VideoLAN\VLC\vlc.exe", "vlc")]
    [InlineData("Chrome", "chrome")]
    [InlineData("Chrome.UserData.Profile2", "chrome")]
    [InlineData("Chrome._crx_abcdefghijklmnop", "chrome")]
    [InlineData("MSEdge", "msedge")]
    [InlineData("308046B0AF4A39CB", "firefox")]
    public void A_player_is_found_by_its_file_its_name_or_its_browser(string source, string key) =>
        Assert.Equal(key, KeyOf(source, [Chrome, Edge, Fox, Spotify, Vlc]));

    [Theory]
    [InlineData("Demo.Radio")]
    [InlineData("Operator.exe")]
    [InlineData("")]
    [InlineData(null)]
    public void What_fits_no_program_stays_open(string? source) => Assert.Null(KeyOf(source, [Chrome, Edge, Program("opera"), Spotify]));

    [Fact]
    public void A_program_without_a_session_is_none()
    {
        Assert.Null(KeyOf("Spotify.exe", [Chrome]));
        Assert.Null(KeyOf("Spotify.exe", []));
        Assert.Null(KeyOf("MSEdge", [Chrome, Program("msedgewebview2")]));
    }

    [Fact]
    public void A_store_app_is_found_by_the_id_of_its_process_or_the_package_its_file_lies_in()
    {
        const string source = "Contoso.Tunes_8wekyb3d8bbwe!App";
        var byId = Program("Tunes.Root", app: source);
        var byPackage = Program("Tunes.Helper", @"C:\Program Files\WindowsApps\Contoso.Tunes_2.1.0.0_x64__8wekyb3d8bbwe\Tunes.Helper.exe");
        Assert.Equal("tunes.root", KeyOf(source, [Spotify, byPackage, byId]));
        Assert.Equal("tunes.helper", KeyOf(source, [Spotify, byPackage]));
        // Another app of the same package plays for it, too; one of another publisher does not.
        Assert.Equal("tunes.root", KeyOf("Contoso.Tunes_8wekyb3d8bbwe!Mini", [byId]));
        Assert.Null(KeyOf("Contoso.Tunes_0000000000000!App", [byId, byPackage]));
    }

    [Fact]
    public void A_known_music_app_is_found_whatever_it_calls_itself()
    {
        Assert.Equal("spotify", KeyOf("SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify", [Chrome, Spotify]));
        Assert.Equal("amazon music", KeyOf("com.example.Amazon Music.desktop", [Chrome, Program("Amazon Music")]));
    }

    [Fact]
    public void Two_relatives_of_firefox_at_once_are_not_guessed()
    {
        Assert.Equal("librewolf", KeyOf("308046B0AF4A39CB", [Program("librewolf"), Chrome]));
        Assert.Null(KeyOf("308046B0AF4A39CB", [Program("librewolf"), Fox]));
    }

    [Fact]
    public void The_audio_service_names_the_column_also_for_a_part_of_a_program_and_forgets_it_with_the_session()
    {
        var windows = new FakeAudio(); var processes = new FakeProcesses();
        windows.Device("out", active: true);
        processes.Add(10, "Loud Music", product: "Loud Music");
        processes.Add(11, "msedgewebview2", @"C:\Windows\System32\WebView\msedgewebview2.exe", "Some Web View", "Contoso", parent: 10);
        processes.Add(12, "Tunes.Root", app: "Contoso.Tunes_8wekyb3d8bbwe!App");
        windows.Session("s1", "out", 11, running: true); windows.Session("s2", "out", 12);
        using var audio = new AudioService(windows, processes.Programs(), new ManualTime());
        Assert.Null(audio.MixerKeyOf("Loud Music.exe"));
        var sessions = audio.Read()["sessions"]!.AsArray();
        // (The interface makes the same key of the session: mixer.ts programs.)
        Assert.Equal("Loud Music", sessions[0]!["owner"]!.GetValue<string>());
        Assert.Equal("loud music", audio.MixerKeyOf("Loud Music.exe"));
        Assert.Equal("tunes.root", audio.MixerKeyOf("Contoso.Tunes_8wekyb3d8bbwe!App"));
        windows.End("s1");
        audio.Read();
        Assert.Null(audio.MixerKeyOf("Loud Music.exe"));
    }
}

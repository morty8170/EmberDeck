using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services.Remote;
using Xunit;

namespace EmberDeck.Tests;

/// <summary>What leaves the PC for a phone or tablet: an allowlist of state keys, settings and widget fields, opaque
/// handles instead of Windows ids, picture addresses through the session's capability path, and only the device layout
/// assigned to the device.</summary>
public sealed partial class RemoteProjectionTests
{
    private const string Base = "/m/CAP";
    private const string PathCanary = @"C:\Users\<user>\App\x.exe";
    private const string JwtCanary = "eyJhbGciOiJIUzI1NiJ9.e30.x";
    private const string PromptCanary = "PROMPT-CANARY bitte fasse meine Mails zusammen";
    private const string WindowCanary = "WINDOW-CANARY Online-Banking – Kontostand";
    private const string DeviceId = "{0.0.0.00000000}.{11111111-2222-3333-4444-555555555555}";
    private static readonly RemoteScopes All = Enum.GetValues<RemoteScopes>().Aggregate((a, b) => a | b);

    private static JsonObject O(string json) => JsonNode.Parse(json)!.AsObject();

    /* ---------------- state ---------------- */

    private static JsonObject CanaryState() => new()
    {
        ["time"] = "2026-12-13T10:00:00Z",
        ["activity"] = new JsonObject { ["foreground"] = WindowCanary, ["idleSeconds"] = 3, ["processes"] = new JsonArray("game") },
        ["activityStale"] = true,
        ["monitors"] = new JsonArray(new JsonObject { ["id"] = "m1", ["deviceName"] = PathCanary }),
        ["dashboardDeviceName"] = WindowCanary,
        ["oledActive"] = true,
        ["haCheck"] = new JsonArray("Token " + JwtCanary),
        ["update"] = new JsonObject { ["status"] = "available", ["current"] = "0.27.0", ["notes"] = JwtCanary, ["page"] = "https://example.com/r?token=" + JwtCanary },
        ["security"] = new JsonObject { ["summary"] = "blocked", ["components"] = new JsonArray(new JsonObject { ["detail"] = PathCanary }) },
        ["securityError"] = PathCanary,
        ["resources"] = new JsonObject { ["workingSetMB"] = 90.5 },
        ["unknownSecret"] = JwtCanary,
        ["sensorError"] = "Zugriff verweigert: " + PathCanary,
        ["sensors"] = new JsonArray(new JsonObject { ["id"] = "/lpc/0/temperature/0", ["name"] = "CPU", ["group"] = "Board", ["kind"] = "Temperature", ["unit"] = "°C", ["value"] = 51, ["path"] = PathCanary }),
        ["audio"] = new JsonObject
        {
            ["devices"] = new JsonArray(new JsonObject { ["id"] = DeviceId, ["name"] = "Lautsprecher", ["flow"] = "Render", ["volume"] = 0.5, ["mute"] = false, ["active"] = true, ["path"] = PathCanary }),
            ["sessions"] = new JsonArray(new JsonObject { ["id"] = DeviceId + "|" + PathCanary + "%b{00000000-0000-0000-0000-000000000000}", ["deviceId"] = DeviceId, ["name"] = "Spiel", ["playing"] = true, ["pid"] = 4242, ["volume"] = 1, ["mute"] = false }),
        },
        ["media"] = new JsonObject { ["available"] = true, ["source"] = "Spotify.exe", ["title"] = "Song", ["artist"] = "Band", ["cover"] = "https://cover.emberdeck.local/abc", ["playing"] = true, ["file"] = PathCanary, ["sessions"] = new JsonArray("Spotify.exe", PathCanary) },
        ["game"] = new JsonObject { ["id"] = "steam:730", ["title"] = "Spiel", ["source"] = "Steam", ["artwork"] = "https://games.emberdeck.local/k.jpg?v=1", ["process"] = PathCanary },
        ["fps"] = new JsonObject { ["value"] = 60, ["status"] = "Fehler in " + PathCanary, ["needsPermission"] = false },
        ["codex"] = new JsonObject
        {
            ["status"] = "Verbunden", ["installed"] = true, ["account"] = new JsonObject { ["email"] = "someone@example.com" },
            ["sessions"] = new JsonArray(new JsonObject { ["id"] = "s1", ["title"] = PromptCanary, ["cwd"] = PathCanary, ["status"] = "running", ["owned"] = true, ["output"] = WindowCanary, ["plan"] = new JsonArray(new JsonObject { ["step"] = PromptCanary, ["status"] = "pending" }) }),
        },
        ["claude"] = new JsonObject
        {
            ["status"] = "Fehler: " + JwtCanary,
            ["sessions"] = new JsonArray(new JsonObject { ["id"] = "s2", ["title"] = WindowCanary, ["cwd"] = PathCanary, ["status"] = "waiting", ["error"] = JwtCanary }),
        },
        ["haStatus"] = "Getrennt (" + JwtCanary + ")",
        ["haControls"] = new JsonArray(new JsonObject { ["id"] = "light.hall", ["domain"] = "light", ["state"] = "on", ["name"] = "Flur", ["attributes"] = new JsonObject { ["brightness"] = 120, ["entity_picture"] = "/api/x?token=" + JwtCanary } }),
        ["discord"] = new JsonObject
        {
            ["ready"] = true,
            ["user"] = new JsonObject { ["id"] = "123456789012345678", ["username"] = "someone", ["avatar"] = "hash", ["avatarData"] = "data:image/png;base64,AAAA" },
            ["text"] = new JsonObject { ["enabled"] = true, ["granted"] = true, ["refused"] = false, ["watching"] = WindowCanary },
            ["voice"] = new JsonObject { ["id"] = "222", ["name"] = "Lobby", ["guild_id"] = "333", ["since"] = "2026-12-22T19:47:26+00:00" },
        },
        ["discordSpeaking"] = new JsonArray("123456789012345678"),
    };

    private static readonly string[] Canaries = [PathCanary, JwtCanary, PromptCanary, WindowCanary];
    // Distinctive parts that survive JSON escaping ("\\", "\u003C", "\u2013").
    private static readonly string[] Fragments = ["<user>", @"\u003Cuser\u003E", @"App\x.exe", @"App\\x.exe", "eyJhbGciOiJIUzI1NiJ9", "PROMPT-CANARY", "WINDOW-CANARY", "someone@example.com", "192.0.2.1"];

    private static void NoCanary(JsonNode output)
    {
        var texts = new[] { output.ToJsonString(), output.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping }) };
        foreach (var text in texts)
        {
            foreach (var canary in Canaries)
            {
                Assert.DoesNotContain(canary, text, StringComparison.Ordinal);
                Assert.DoesNotContain(JsonEncodedText.Encode(canary).ToString(), text, StringComparison.Ordinal);
                Assert.DoesNotContain(JsonEncodedText.Encode(canary, JavaScriptEncoder.UnsafeRelaxedJsonEscaping).ToString(), text, StringComparison.Ordinal);
            }
            foreach (var fragment in Fragments) Assert.DoesNotContain(fragment, text, StringComparison.Ordinal);
        }
    }

    [Theory]
    [InlineData("graph")]
    [InlineData("numbers")]
    [InlineData("bars")]
    public void Gaming_hardware_preference_reaches_the_device(string display)
    {
        var profile = Profile(Widget("w1", "sensors", "{}"));
        profile["deviceLayouts"] = new JsonArray(new JsonObject
        {
            ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto",
            ["hidden"] = new JsonArray(), ["gamingHardware"] = display,
        });
        var sent = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a")["deviceLayouts"]![0]!;
        Assert.Equal(display, sent["gamingHardware"]?.GetValue<string>());
    }

    [Fact]
    public void Canaries_never_leave()
    {
        var handles = new RemoteHandles();
        var snapshot = RemoteProjection.Snapshot(CanaryState(), All, handles, Base);
        NoCanary(snapshot);
        // The same holds for pushes between two updates.
        NoCanary(RemoteProjection.Patch(CanaryState(), All, handles, Base));
        NoCanary(RemoteProjection.Profile(CanaryProfile(), All, handles, Base, "a"));
        // Still something useful left (not an empty answer that would pass trivially).
        Assert.Equal("Song", snapshot["media"]?["title"]?.GetValue<string>());
        Assert.Equal(1, snapshot["codex"]?["sessionCount"]?.GetValue<int>());
    }

    [Fact]
    public void Unknown_snapshot_key_is_dropped()
    {
        var snapshot = RemoteProjection.Snapshot(O("""{"time":"t","brandNew":{"secret":1},"haStatus":"Verbunden"}"""), All, new RemoteHandles(), Base);
        Assert.False(snapshot.ContainsKey("brandNew"));
        Assert.Equal("t", snapshot["time"]?.GetValue<string>());
        Assert.Equal("Verbunden", snapshot["haStatus"]?.GetValue<string>());
        // Keys that never go to a device, whatever its data areas.
        foreach (var key in new[] { "activity", "activityStale", "security", "securityError", "monitors", "dashboardDeviceName", "oledActive", "haCheck", "update", "updateOffer", "resources" })
        {
            Assert.False(RemoteFieldPolicy.SnapshotKeys.ContainsKey(key), key);
            Assert.False(RemoteProjection.Snapshot(new JsonObject { [key] = "x" }, All, new RemoteHandles(), Base).ContainsKey(key), key);
            Assert.False(RemoteProjection.Patch(new JsonObject { [key] = "x" }, All, new RemoteHandles(), Base).ContainsKey(key), key);
        }
    }

    [Fact]
    public void Cover_url_is_rewritten()
    {
        var state = O("""
            {"media":{"available":true,"title":"Song","cover":"https://cover.emberdeck.local/abc123"},
             "mediaLast":{"title":"Alt","cover":"https://cover.emberdeck.local/old"},
             "game":{"id":"steam:730","title":"Spiel","artwork":"https://games.emberdeck.local/k.jpg?v=5"}}
            """);
        var snapshot = RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base);
        Assert.Equal("/m/CAP/cover/abc123", snapshot["media"]?["cover"]?.GetValue<string>());
        Assert.Equal("/m/CAP/cover/old", snapshot["mediaLast"]?["cover"]?.GetValue<string>());
        Assert.Equal("/m/CAP/games/k.jpg?v=5", snapshot["game"]?["artwork"]?.GetValue<string>());
        // Not a picture host of the allowlist, another site, a path out of the folder, another port: nothing.
        foreach (var bad in new[]
        {
            "https://wallpaper.emberdeck.local/1/index.html", "https://example.com/a.jpg", "https://cover.emberdeck.local/../x", "https://cover.emberdeck.local:8443/x",
            // User info before the picture host, and the picture host as user info of another host.
            "http://cover.emberdeck.local/x", "https://cover.emberdeck.local/a%2F..%2Fb", @"C:\cover.jpg", "https://x!@cover.emberdeck.local/abc", "https://cover.emberdeck.local@example.com/abc",
            "https://COVER.emberdeck.local/abc", "https://cover.EMBERDECK.LOCAL/abc", @"https://cover.emberdeck.local/a\b", @"https://cover.emberdeck.local\abc",
            "https://cover.emberdeck.local//abc", "https://cover.emberdeck.local/a//b", "https://cover.emberdeck.local/%252e%252e/x",
        })
        {
            var projected = RemoteProjection.Snapshot(new JsonObject { ["media"] = new JsonObject { ["title"] = "Song", ["cover"] = bad } }, All, new RemoteHandles(), Base);
            Assert.Null(projected["media"]?["cover"]);
        }
    }

    private const string SmallPicture = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    /// <summary>A picture of so many characters that Windows cannot read (random bytes behind the name of a WebP).</summary>
    private static string Heavy(int length, string type = "webp") => $"data:image/{type};base64," + new string('A', length);
    private static JsonObject Call(JsonObject? guild, params string?[] pictures) => new()
    {
        ["discord"] = new JsonObject
        {
            ["ready"] = true, ["user"] = new JsonObject { ["id"] = "500", ["username"] = "ich" },
            ["voice"] = new JsonObject
            {
                ["id"] = "301", ["name"] = "Lounge", ["guild_id"] = "901", ["guild"] = guild,
                ["voice_states"] = new JsonArray([.. pictures.Select((picture, i) => (JsonNode)new JsonObject { ["mute"] = false, ["volume"] = 40, ["user"] = new JsonObject { ["id"] = $"{600 + i}", ["username"] = $"Gast {i}", ["avatarData"] = picture } })]),
            },
        },
    };

    /// <summary>A phone learns the name and the logo of the call's server, also where none of its channels is a favourite, and a handle of its
    /// session for it; the real id stays here, and without the data area there is nothing.</summary>
    [Fact]
    public void The_server_of_the_call_reaches_a_device_with_its_name_its_logo_and_a_handle()
    {
        var handles = new RemoteHandles();
        var state = Call(new JsonObject { ["id"] = "901", ["name"] = "Demo\u0007-Server", ["icon"] = SmallPicture, ["owner"] = "4711" });
        var voice = RemoteProjection.Snapshot(state, RemoteScopes.DiscordVoice, handles, Base)["discord"]!["voice"]!;
        Assert.Equal(["icon", "id", "name"], voice["guild"]!.AsObject().Select(p => p.Key).Order());
        Assert.Equal((handles.Handle(RemoteHandles.DiscordGuild, "901"), "Demo-Server"), (voice["guild"]!["id"]!.GetValue<string>(), voice["guild"]!["name"]!.GetValue<string>()));
        Assert.StartsWith("data:image/", voice["guild"]!["icon"]!.GetValue<string>());
        foreach (var real in new[] { "901", "4711", "guild_id" }) Assert.DoesNotContain(real, voice.ToJsonString());
        // A push between two updates says the same; a logo that is no embedded picture or far too large is none, the name stays.
        Assert.Equal(voice.ToJsonString(), RemoteProjection.Patch(state, RemoteScopes.DiscordVoice, handles, Base)["discord"]!["voice"]!.ToJsonString());
        foreach (var odd in new[] { "https://cdn.discordapp.com/icons/901/a.png", Heavy(200_000), null })
        {
            var guild = RemoteProjection.Snapshot(Call(new JsonObject { ["id"] = "901", ["name"] = "Demo-Server", ["icon"] = odd }), All, handles, Base)["discord"]!["voice"]!["guild"]!;
            Assert.Equal(("Demo-Server", null), (guild["name"]!.GetValue<string>(), guild["icon"]));
        }
        // A private call has none, one whose server is not known yet neither.
        Assert.Null(RemoteProjection.Snapshot(Call(null), All, handles, Base)["discord"]!["voice"]!["guild"]);
        Assert.False(RemoteProjection.Snapshot(state, All & ~RemoteScopes.DiscordVoice, handles, Base).ContainsKey("discord"));
        // How loud somebody is for the PC is nobody's business on a device any more.
        Assert.DoesNotContain("volume", RemoteProjection.Snapshot(Call(null, SmallPicture), All, handles, Base)["discord"]!["voice"]!.ToJsonString());
    }

    /// <summary>The state of a call goes out again with every change of it, also over a slow line: the pictures of its people share one room.</summary>
    [Fact]
    public void The_pictures_of_a_call_never_make_a_huge_message()
    {
        string?[] Pictures(JsonObject state) => [.. RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base)["discord"]!["voice"]!["voice_states"]!.AsArray().Select(one => one!["user"]!["avatarData"]?.GetValue<string>())];
        // Twenty-five faces as Discord has them in 256 pixels all fit.
        var usual = Heavy(18_000);
        Assert.All(Pictures(Call(null, [.. Enumerable.Repeat(usual, 25)])), picture => Assert.Equal(usual, picture));
        // Heavier ones until the room is used; one that is too heavy alone takes none from the others.
        var heavy = Heavy(70_000);
        var sent = Pictures(Call(null, [Heavy(90_000), .. Enumerable.Repeat(heavy, 24), SmallPicture]));
        Assert.Null(sent[0]);
        Assert.Equal(RemoteCallPictures.Room / heavy.Length, sent.Count(picture => picture == heavy));
        Assert.InRange(sent.Sum(picture => picture?.Length ?? 0), 1, RemoteCallPictures.Room);
        Assert.Null(Pictures(Call(null, "https://cdn.discordapp.com/avatars/1/a.png"))[0]);
    }

    /// <summary>The own picture moves on a phone too, unless it is so heavy that its first picture has to do.</summary>
    [Fact]
    public void The_own_picture_moves_on_a_device_unless_it_is_too_heavy()
    {
        static string? Own(string picture) => RemoteProjection.Snapshot(new JsonObject { ["discord"] = new JsonObject { ["ready"] = true, ["user"] = new JsonObject { ["id"] = "500", ["username"] = "ich", ["avatarData"] = picture } } },
            All, new RemoteHandles(), Base)["discord"]!["user"]!["avatarData"]?.GetValue<string>();
        string light = Gif(20), heavy = Gif(120);
        Assert.InRange(light.Length, 1, RemoteCallPictures.Moving);
        Assert.Equal(light, Own(light));
        Assert.True(heavy.Length > RemoteCallPictures.Moving, $"{heavy.Length}");
        var still = Own(heavy)!;
        Assert.Matches("^data:image/(png|jpeg);base64,", still);
        Assert.InRange(still.Length, 1, RemoteCallPictures.Each);
        Assert.Equal(still, Own(heavy));
        // One that nobody can read has no first picture.
        Assert.Null(Own(Heavy(RemoteCallPictures.Moving + 1, "gif")));
    }
    /// <summary>An animated GIF of so many pictures of random dots, 64 by 64.</summary>
    private static string Gif(int pictures)
    {
        var (dots, encoder) = (new Random(7), new System.Windows.Media.Imaging.GifBitmapEncoder());
        for (var i = 0; i < pictures; i++)
        {
            var pixels = new byte[64 * 64];
            dots.NextBytes(pixels);
            encoder.Frames.Add(System.Windows.Media.Imaging.BitmapFrame.Create(System.Windows.Media.Imaging.BitmapSource.Create(64, 64, 96, 96, System.Windows.Media.PixelFormats.Gray8, null, pixels, 64)));
        }
        using var stream = new MemoryStream();
        encoder.Save(stream);
        return "data:image/gif;base64," + Convert.ToBase64String(stream.ToArray());
    }

    /// <summary>The microphone key of a phone tells the truth only when it knows which microphone Discord uses: that one as the handle it has
    /// in the mixer, Discord's "Default" as such, and nothing for anything else (the key then claims nothing).</summary>
    [Fact]
    public void Discords_microphone_is_the_mixers_handle_and_nothing_else_of_it_leaves()
    {
        const string headset = "{0.0.1.00000000}.{99999999-2222-3333-4444-555555555555}";
        static JsonObject State(JsonNode? chosen) => new()
        {
            ["audio"] = new JsonObject { ["devices"] = new JsonArray(new JsonObject { ["id"] = headset, ["name"] = "Headset", ["flow"] = "Capture", ["volume"] = 1, ["mute"] = false }) },
            ["discord"] = new JsonObject
            {
                ["ready"] = true,
                ["audio"] = new JsonObject
                {
                    ["mute"] = false, ["deaf"] = false, ["output"] = new JsonObject { ["volume"] = 100, ["device_id"] = DeviceId },
                    ["input"] = new JsonObject { ["volume"] = 80, ["device_id"] = chosen, ["available_devices"] = new JsonArray(new JsonObject { ["id"] = headset, ["name"] = WindowCanary }) },
                },
            },
        };
        var handles = new RemoteHandles();
        string? Sent(JsonNode? chosen, RemoteScopes scopes) => RemoteProjection.Snapshot(State(chosen), scopes, handles, Base)["discord"]!["audio"]!["input"]!["device_id"]?.GetValue<string>();

        var state = RemoteProjection.Snapshot(State(headset), All, handles, Base);
        var known = state["audio"]!["devices"]![0]!["id"]!.GetValue<string>();
        Assert.NotEqual(headset, known);
        Assert.Equal(known, state["discord"]!["audio"]!["input"]!["device_id"]?.GetValue<string>());
        Assert.Equal(["device_id", "volume"], state["discord"]!["audio"]!["input"]!.AsObject().Select(p => p.Key).Order());
        Assert.Equal(["volume"], state["discord"]!["audio"]!["output"]!.AsObject().Select(p => p.Key));
        NoCanary(state);
        // A push of Discord alone (without the sound) says the same.
        var push = State(headset);
        push.Remove("audio");
        Assert.Equal(known, RemoteProjection.Patch(push, All, handles, Base)["discord"]!["audio"]!["input"]!["device_id"]?.GetValue<string>());

        Assert.Equal("default", Sent("default", All));
        Assert.Equal("default", Sent("communications", All));
        // Not one of Windows' microphones, or none named: nothing, never the raw text.
        foreach (var other in new JsonNode?[] { WindowCanary, DeviceId, "", 7, null }) Assert.Null(Sent(other, All));
        // A device that may not see the sound devices gets no stand-in for one; without Discord nothing at all.
        Assert.Null(Sent(headset, All & ~RemoteScopes.Media));
        Assert.False(RemoteProjection.Snapshot(State(headset), All & ~RemoteScopes.DiscordVoice, handles, Base).ContainsKey("discord"));
    }

    [Fact]
    public void Audio_ids_become_handles()
    {
        var handles = new RemoteHandles();
        var sessionId = DeviceId + "|session";
        var state = new JsonObject
        {
            ["audio"] = new JsonObject
            {
                ["devices"] = new JsonArray(new JsonObject { ["id"] = DeviceId, ["name"] = "Lautsprecher", ["flow"] = "Render", ["volume"] = 0.5, ["mute"] = false, ["active"] = true }),
                ["sessions"] = new JsonArray(new JsonObject { ["id"] = sessionId, ["deviceId"] = DeviceId, ["name"] = "Spiel", ["pid"] = 4242, ["volume"] = 1, ["mute"] = false }),
            },
        };
        var audio = RemoteProjection.Snapshot(state, All, handles, Base)["audio"]!;
        var device = audio["devices"]![0]!; var session = audio["sessions"]![0]!;
        var deviceHandle = device["id"]!.GetValue<string>();
        Assert.NotEqual(DeviceId, deviceHandle);
        Assert.Equal(deviceHandle, session["deviceId"]!.GetValue<string>());
        Assert.Equal("Lautsprecher", device["name"]?.GetValue<string>());
        Assert.Null(session["pid"]);
        Assert.True(handles.TryResolve(RemoteHandles.AudioDevice, deviceHandle, out var real));
        Assert.Equal(DeviceId, real);
        Assert.True(handles.TryResolve(RemoteHandles.AudioSession, session["id"]!.GetValue<string>(), out var realSession));
        Assert.Equal(sessionId, realSession);
        // A handle only resolves for its own kind and session; it stays the same across updates.
        Assert.False(handles.TryResolve(RemoteHandles.AudioSession, deviceHandle, out _));
        Assert.False(new RemoteHandles().TryResolve(RemoteHandles.AudioDevice, deviceHandle, out _));
        Assert.False(handles.TryResolve(RemoteHandles.AudioDevice, DeviceId, out _));
        Assert.Equal(deviceHandle, RemoteProjection.Patch(state, All, handles, Base)["audio"]!["devices"]![0]!["id"]!.GetValue<string>());
    }

    /// <summary>What the mixer needs reaches a device: heard, the session that leads, name, icon and the program a part
    /// belongs to. That a program uses the microphone never does, and which one is the game only with "Spiele".</summary>
    [Fact]
    public void Audio_tells_a_device_what_is_heard_but_never_who_uses_the_microphone()
    {
        const string icon = "0123456789abcdef0123456789abcdef";
        var state = O($$"""
            {"audio":{"levels":true,"outputSelection":"in-app",
              "devices":[{"id":"out","name":"Kopfhörer","flow":"Render","volume":0.5,"mute":false,"active":false,"communications":true}],
              "sessions":[{"id":"s1","deviceId":"out","name":"webpart","pid":4242,"volume":1,"mute":false,"playing":true,"heard":"now","lead":true,"mic":true,
                "title":"Blue Chat","icon":"https://icons.emberdeck.local/{{icon}}","owner":"chat","helper":true,"game":true,"path":"C:\\Apps\\chat.exe"},
                {"id":"s2","deviceId":"out","name":"Systemklänge","pid":0,"volume":1,"mute":false,"playing":false,"system":true}]}
            }
            """);
        var audio = RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base)["audio"]!;
        Assert.Equal(["devices", "levels", "sessions"], audio.AsObject().Select(p => p.Key).Order());
        Assert.True(audio["levels"]!.GetValue<bool>());
        Assert.True(audio["devices"]![0]!["communications"]!.GetValue<bool>());
        var session = audio["sessions"]![0]!.AsObject();
        Assert.Equal(["deviceId", "game", "heard", "helper", "icon", "id", "lead", "mute", "name", "owner", "playing", "title", "volume"], session.Select(p => p.Key).Order());
        Assert.Equal(("now", "Blue Chat", "chat", "/m/CAP/icons/" + icon),
            (session["heard"]!.GetValue<string>(), session["title"]!.GetValue<string>(), session["owner"]!.GetValue<string>(), session["icon"]!.GetValue<string>()));
        Assert.True(audio["sessions"]![1]!["system"]!.GetValue<bool>());
        // Without the data area "Spiele" nobody learns that it is a game.
        var without = RemoteProjection.Patch(state, All & ~RemoteScopes.Games, new RemoteHandles(), Base)["audio"]!["sessions"]![0]!.AsObject();
        Assert.False(without.ContainsKey("game"));
        Assert.Equal("Blue Chat", without["title"]!.GetValue<string>());
        // An icon from anywhere else than the icon store, and a name that is a path: nothing.
        foreach (var bad in new[] { "https://example.com/a.png", "https://games.emberdeck.local/k.jpg", "data:image/png;base64,AAAA", @"C:\Apps\chat.exe" })
        {
            state["audio"]!["sessions"]![0]!["icon"] = bad; state["audio"]!["sessions"]![0]!["title"] = @"C:\Apps\chat.exe"; state["audio"]!["sessions"]![0]!["owner"] = @"C:\Apps\chat.exe";
            var cleaned = RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base)["audio"]!["sessions"]![0]!;
            Assert.Null(cleaned["icon"]); Assert.Null(cleaned["title"]); Assert.Null(cleaned["owner"]);
        }
    }

    [Fact]
    public void Scope_off_removes_calendar_and_notes()
    {
        var state = O("""
            {"haStatus":"Verbunden","haControls":[{"id":"light.hall","domain":"light","state":"on","name":"Flur"},
              {"id":"calendar.family","domain":"calendar","state":"off","name":"Familie"}]}
            """);
        var profile = Profile(Widget("w1", "notes", """{"title":"Notizen","notes":[{"id":"n1","title":"Privat","text":"Geheim"}],"lists":[{"id":"l1","title":"Einkauf","items":[]}],"noteSize":"m"}"""));
        var standard = RemoteScopes.Default;
        var ids = RemoteProjection.Snapshot(state, standard, new RemoteHandles(), Base)["haControls"]!.AsArray().Select(c => c!["id"]!.GetValue<string>()).ToArray();
        Assert.Equal(["light.hall"], ids);
        var config = FirstWidget(RemoteProjection.Profile(profile, standard, new RemoteHandles(), Base, null))["config"]!;
        Assert.Null(config["notes"]); Assert.Null(config["lists"]);
        Assert.Equal("m", config["noteSize"]?.GetValue<string>());
        // Granted for this device: both arrive.
        var granted = standard | RemoteScopes.Calendar | RemoteScopes.Notes;
        Assert.Equal(2, RemoteProjection.Snapshot(state, granted, new RemoteHandles(), Base)["haControls"]!.AsArray().Count);
        var grantedConfig = FirstWidget(RemoteProjection.Profile(profile, granted, new RemoteHandles(), Base, null))["config"]!;
        Assert.Equal("Geheim", grantedConfig["notes"]?[0]?["text"]?.GetValue<string>());
        Assert.NotNull(grantedConfig["lists"]);
        // A data area switched off removes its keys entirely (Home Assistant here).
        Assert.False(RemoteProjection.Snapshot(state, RemoteScopes.System, new RemoteHandles(), Base).ContainsKey("haControls"));
    }

    /* ---------------- profile ---------------- */

    private static JsonObject Widget(string id, string kind, string config) =>
        new() { ["id"] = id, ["kind"] = kind, ["x"] = 0, ["y"] = 0, ["w"] = 3, ["h"] = 3, ["config"] = JsonNode.Parse(config) };

    private static JsonObject Profile(params JsonObject[] widgets) => new()
    {
        ["version"] = 1,
        ["layouts"] = new JsonObject { ["standard"] = new JsonArray(new JsonObject { ["id"] = "p1", ["name"] = "Dashboard", ["widgets"] = new JsonArray(widgets) }) },
        ["shortcuts"] = new JsonArray(),
        ["settings"] = O("""{"background":"dusk","accent":"#ffb47a","columns":12,"weather":{"enabled":true,"name":"Musterstadt","latitude":52.51234,"longitude":13.41234,"unit":"celsius"}}"""),
    };

    private static JsonNode FirstWidget(JsonObject profile) => profile["layouts"]!["standard"]![0]!["widgets"]![0]!;

    private static JsonObject CanaryProfile()
    {
        var profile = Profile(
            Widget("w1", "shortcuts", $$$"""{"title":"Start","shortcutGroup":"Arbeit","custom":{"blocks":[{"type":"button","action":{"kind":"url","url":"https://example.com/?t={{{JwtCanary}}}"}}]},"longPress":{"kind":"url","url":"https://example.com/?t={{{JwtCanary}}}"}}"""),
            Widget("w2", "agents", """{"agent":"codex","pinnedSession":"PROMPT-CANARY","monitorId":"WINDOW-CANARY"}"""),
            Widget("w3", "news", $$"""{"newsFeeds":[{"id":"f1","url":"https://example.com/feed?token={{JwtCanary}}","title":"Nachrichten"}]}"""),
            // Unknown fields below allowed ones (nested canaries).
            Widget("w4", "photos", $$$"""{"photoSource":{"id":"p1","name":"Urlaub","kind":"folder","path":{{{JsonSerializer.Serialize(PathCanary)}}}}}"""),
            Widget("w5", "notes", $$"""{"notes":[{"id":"n1","title":"Liste","text":"Milch","secret":"{{JwtCanary}}"}]}"""));
        profile["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "a", ["name"] = "Tablet", ["form"] = "tablet", ["mode"] = "custom", ["hidden"] = new JsonArray(),
                ["pages"] = new JsonArray(new JsonObject { ["id"] = "dp", ["name"] = "Seite", ["widgets"] = new JsonArray(Widget("dw", "custom", $$$"""{"custom":{"blocks":[],"note":{{{JsonSerializer.Serialize(PathCanary)}}}}}""")) }) },
            new JsonObject { ["id"] = "b", ["name"] = WindowCanary, ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray() });
        profile["shortcuts"] = new JsonArray(new JsonObject
        {
            ["id"] = "sc1", ["label"] = "Editor", ["type"] = "app", ["target"] = PathCanary, ["arguments"] = "--token " + JwtCanary, ["workingDirectory"] = PathCanary,
            ["icon"] = PathCanary, ["group"] = "Arbeit", ["steps"] = new JsonArray(new JsonObject { ["type"] = "app", ["target"] = PathCanary }),
        });
        var settings = profile["settings"]!.AsObject();
        settings["displayId"] = WindowCanary;
        settings["gameProcesses"] = new JsonArray(PathCanary);
        settings["pingTarget"] = "192.0.2.1";
        settings["audioProfiles"] = new JsonArray(new JsonObject { ["id"] = "ap", ["name"] = "Abend", ["output"] = DeviceId, ["note"] = PathCanary });
        settings["widgetTemplates"] = new JsonArray(new JsonObject { ["id"] = "tp", ["name"] = "Vorlage", ["url"] = JwtCanary });
        settings["onboarding"] = new JsonObject { ["setup"] = "done", ["note"] = PromptCanary };
        settings["games"] = new JsonObject { ["favorites"] = new JsonArray("steam:730"), ["manual"] = new JsonArray(new JsonObject { ["id"] = "manual:1", ["title"] = "Tool", ["path"] = PathCanary }) };
        settings["backgroundMedia"] = new JsonObject { ["type"] = "wallpaper", ["id"] = "1", ["kind"] = "web", ["url"] = "https://wallpaper.emberdeck.local/1/index.html", ["name"] = WindowCanary };
        settings["modeRules"] = new JsonObject { ["developmentApps"] = new JsonArray(PathCanary) };
        settings["discordTextFavorites"] = new JsonArray(new JsonObject { ["id"] = "1", ["name"] = WindowCanary, ["guildId"] = "2", ["guildName"] = "x" });
        settings["themes"] = new JsonArray(new JsonObject
        {
            ["id"] = "t1", ["name"] = "Thema",
            ["values"] = new JsonObject
            {
                ["accent"] = "#ffffff", ["background"] = "dusk", ["backgroundMedia"] = new JsonObject { ["type"] = "video", ["url"] = "https://media.emberdeck.local/v.mp4", ["name"] = WindowCanary }, ["secret"] = JwtCanary,
                ["colors"] = new JsonObject { ["enabled"] = true, ["secret"] = WindowCanary },
            },
        });
        settings["beforeSeason"] = new JsonObject
        {
            ["look"] = new JsonObject { ["accent"] = "#ffffff", ["background"] = "dusk", ["backgroundMedia"] = new JsonObject { ["type"] = "image", ["url"] = "https://media.emberdeck.local/p.jpg", ["name"] = WindowCanary } },
            ["views"] = new JsonObject { ["gaming"] = PromptCanary },
        };
        settings["brandNewSetting"] = JwtCanary;
        settings["decor"] = new JsonObject { ["logo"] = "deck", ["secret"] = PathCanary };
        return profile;
    }

    [Fact]
    public void Shortcut_keeps_only_id_label_icon_group()
    {
        var profile = Profile();
        const string icon = "data:image/png;base64,iVBORw0KGgo=";
        profile["shortcuts"] = new JsonArray(
            new JsonObject { ["id"] = "sc1", ["label"] = "Editor", ["type"] = "app", ["target"] = PathCanary, ["arguments"] = "-x", ["workingDirectory"] = PathCanary, ["confirm"] = true, ["icon"] = icon, ["group"] = "Arbeit", ["steps"] = new JsonArray() },
            new JsonObject { ["id"] = "sc2", ["label"] = "Ordner", ["type"] = "folder", ["target"] = PathCanary, ["icon"] = PathCanary });
        var shortcuts = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, null)["shortcuts"]!.AsArray();
        Assert.Equal(["group", "icon", "id", "label"], shortcuts[0]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(icon, shortcuts[0]!["icon"]!.GetValue<string>());
        // An icon that is no embedded picture is left out instead of being sent.
        Assert.Equal(["id", "label"], shortcuts[1]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
    }

    [Fact]
    public void Only_assigned_device_layout_is_sent()
    {
        var profile = Profile(Widget("w1", "clock", """{"showSeconds":true}"""));
        profile["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray("w1"), ["fontScale"] = 0.9 },
            new JsonObject
            {
                ["id"] = "b", ["name"] = "Tablet", ["form"] = "tablet", ["mode"] = "custom", ["hidden"] = new JsonArray(), ["secret"] = JwtCanary,
                ["pages"] = new JsonArray(new JsonObject { ["id"] = "dp", ["name"] = "Seite", ["follow"] = "landscape", ["widgets"] = new JsonArray(Widget("dw", "agents", """{"agent":"claude","pinnedSession":"s1","custom":{"blocks":[]}}""")) }),
            });
        var projected = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "b");
        var layouts = projected["deviceLayouts"]!.AsArray();
        var layout = Assert.Single(layouts)!;
        Assert.Equal("b", layout["id"]?.GetValue<string>());
        Assert.Null(layout["secret"]);
        // Which side of a page arranges itself is the PC's business: a device gets the places alone.
        Assert.Equal(["id", "name", "widgets"], layout["pages"]![0]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        // Its widgets go through the same field allowlist as the panel's.
        var config = layout["pages"]![0]!["widgets"]![0]!["config"]!.AsObject();
        Assert.Equal("claude", config["agent"]?.GetValue<string>());
        Assert.False(config.ContainsKey("pinnedSession"));
        Assert.False(config.ContainsKey("custom"));
        Assert.True(FirstWidget(projected)["config"]!["showSeconds"]!.GetValue<bool>());
        // The auto layout keeps its hidden widgets.
        Assert.Equal(["w1"], RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a")["deviceLayouts"]![0]!["hidden"]!.AsArray().Select(n => n!.GetValue<string>()));
        // No layout assigned, or one that no longer exists: none at all.
        Assert.False(RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, null).ContainsKey("deviceLayouts"));
        Assert.False(RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "gone").ContainsKey("deviceLayouts"));
    }

    [Fact]
    public void Device_standby_keeps_the_screen_savers_plain_choices_and_the_panels_standby_stays_on_the_pc()
    {
        // 0.34: the clock screen saver's design and info lines reach the device as plain values; anything nested or unknown
        // does not. The panel's own Standby (template, background, the photo folder's name) never leaves the PC.
        var profile = Profile(Widget("w1", "clock", "{}"));
        profile["deviceLayouts"] = new JsonArray(new JsonObject
        {
            ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray(),
            ["standby"] = O($$"""{"dimNight":true,"saver":"clock","saverMinutes":5,"shift":true,"clockDesign":"flip","infoDate":true,"infoWeather":false,"infoCalendar":true,"extra":{"x":"{{JwtCanary}}"},"note":"{{JwtCanary}}"}"""),
        });
        profile["settings"]!["standby"] = O("""{"template":"photoFrame","background":"photo","photoSource":{"id":"0123456789abcdef","name":"Urlaub","kind":"folder"}}""");
        var projected = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a");
        Same("""{"dimNight":true,"saver":"clock","saverMinutes":5,"shift":true,"clockDesign":"flip","infoDate":true,"infoWeather":false,"infoCalendar":true}""",
            projected["deviceLayouts"]![0]!["standby"]);
        Assert.False(projected["settings"]!.AsObject().ContainsKey("standby"));
    }

    [Fact]
    public void The_look_from_before_the_Christmas_theme_stays_on_the_pc_and_a_device_shows_what_the_pc_shows()
    {
        // The PC ends the season itself (season.ts) and saves the profile; the device only ever gets the look that applies.
        var profile = Profile(Widget("w1", "clock", "{}"));
        var settings = profile["settings"]!.AsObject();
        settings["style"] = "xmas"; settings["background"] = "xmas";
        settings["beforeSeason"] = O("""{"look":{"accent":"#4fc3f7","background":"peaks","style":"ocean"},"views":{"gaming":""}}""");
        var projected = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, null)["settings"]!.AsObject();
        Assert.Equal("xmas", projected["style"]?.GetValue<string>());
        Assert.Equal("xmas", projected["background"]?.GetValue<string>());
        Assert.False(projected.ContainsKey("beforeSeason"));
    }

    [Fact]
    public void HDR_capture_and_what_comes_from_the_phone_never_reach_a_device()
    {
        // 0.36: states of the PC alone. Not even a device that may see everything gets one of them, neither with the
        // whole state nor with a change. The keys of a capture card do go out: a device asks how they stand (capture.read).
        foreach (var key in new[] { "hdr", "capture", "phone", "files" })
        {
            Assert.Contains(key, RemoteFieldPolicy.NeverSnapshotKeys.AsEnumerable());
            Assert.False(RemoteFieldPolicy.SnapshotKeys.ContainsKey(key));
            var state = new JsonObject { ["time"] = "t", [key] = new JsonObject { ["title"] = WindowCanary } };
            Assert.Equal(["time"], RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base).Select(p => p.Key));
            Assert.Equal(["time"], RemoteProjection.Patch(state, All, new RemoteHandles(), Base).Select(p => p.Key));
        }
        var profile = Profile(Widget("w1", "capture", """{"title":"Clips","captureKeys":["screen:0123456789abcdef","clip:30"]}"""));
        var card = FirstWidget(RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, null));
        Assert.Equal("capture", card["kind"]?.GetValue<string>());
        Same("""{"title":"Clips","captureKeys":["screen:0123456789abcdef","clip:30"]}""", card["config"]);
    }

    [Fact]
    public void Every_settings_key_is_classified()
    {
        // The defaults of a new profile (profile.ts) and every declared setting (types.ts): each one has a decision
        // whether, and how, it goes to a phone or tablet. A new setting fails here until it is classified.
        var defaults = SettingsKeysIn(Repository.Read("src/ui/src/profile.ts"), "export function defaultProfile");
        var declared = SettingsKeysIn(Repository.Read("src/ui/src/types.ts"), "export interface Profile");
        Assert.True(defaults.Count >= 20, "defaults found: " + string.Join(", ", defaults));
        Assert.True(declared.Count >= 60, "declared found: " + string.Join(", ", declared));
        Assert.Contains("weather", defaults); Assert.Contains("columns", defaults); Assert.Contains("onboarding", declared);
        var missing = defaults.Concat(declared).Distinct().Where(key => !RemoteFieldPolicy.SettingsKeys.ContainsKey(key)).ToList();
        Assert.True(missing.Count == 0, "Not classified for phones and tablets: " + string.Join(", ", missing));
    }

    [Fact]
    public void Every_state_key_and_widget_field_is_classified()
    {
        var types = Repository.Read("src/ui/src/types.ts");
        // Every state key the interface declares is either allowed or deliberately never sent, never both.
        var state = SettingsKeysIn(types, "export interface Snapshot", "export interface Snapshot {");
        Assert.Contains("media", state); Assert.Contains("activity", state);
        var unclassified = state.Where(k => !RemoteFieldPolicy.SnapshotKeys.ContainsKey(k) && !RemoteFieldPolicy.NeverSnapshotKeys.Contains(k) && !RemoteFieldPolicy.RightSnapshotKeys.Contains(k)).ToList();
        Assert.True(unclassified.Count == 0, "Not classified for phones and tablets: " + string.Join(", ", unclassified));
        Assert.DoesNotContain(RemoteFieldPolicy.NeverSnapshotKeys, RemoteFieldPolicy.SnapshotKeys.ContainsKey);
        // A key that depends on a right of the device passes with no data area: the host makes it itself (RemoteUpdateOffer).
        Assert.Equal(["updateOffer"], RemoteFieldPolicy.RightSnapshotKeys);
        Assert.All(RemoteFieldPolicy.RightSnapshotKeys, k => { Assert.Contains(k, state); Assert.False(RemoteFieldPolicy.SnapshotKeys.ContainsKey(k)); });
        // Each allowed key has its projection (a key without one would silently send nothing).
        Assert.Equal(RemoteFieldPolicy.SnapshotKeys.Keys.Order(StringComparer.Ordinal), RemoteProjection.ProjectedKeys.Order(StringComparer.Ordinal));
        // The same for widget fields.
        var fields = SettingsKeysIn(types, "export interface WidgetConfig", "export interface WidgetConfig {");
        Assert.Contains("custom", fields); Assert.Contains("notes", fields);
        var unknownFields = fields.Where(k => !RemoteFieldPolicy.WidgetConfigKeys.ContainsKey(k) && !RemoteFieldPolicy.NeverWidgetConfigKeys.Contains(k)).ToList();
        Assert.True(unknownFields.Count == 0, "Not classified for phones and tablets: " + string.Join(", ", unknownFields));
        Assert.DoesNotContain(RemoteFieldPolicy.NeverWidgetConfigKeys, RemoteFieldPolicy.WidgetConfigKeys.ContainsKey);
        // Every neutral setting has its neutral value.
        foreach (var (key, rule) in RemoteFieldPolicy.SettingsKeys)
            if (rule == RemoteSetting.Neutral) Assert.True(RemoteProjection.NeutralValue(key) != null, key);
    }

    [Fact]
    public void Every_field_of_a_device_layout_a_page_and_a_card_is_classified()
    {
        // Every field the interface declares (types.ts) leaves the PC or is its editing state and stays. A new one fails here
        // until somebody has decided it.
        var types = Repository.Read("src/ui/src/types.ts");
        string[] Declared(string name, params string[] stays)
        {
            var fields = SettingsKeysIn(types, "export interface " + name + " {", "{");
            Assert.All(stays, field => Assert.Contains(field, fields));
            return [.. fields.Except(stays).Order(StringComparer.Ordinal)];
        }
        static string[] Keys(JsonNode? node) => [.. node!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal)];

        Assert.Equal(Declared("DeviceLayout", "seenPanelWidgets", "widened"), RemoteFieldPolicy.DeviceLayoutKeys.Order(StringComparer.Ordinal));
        // Pages and cards have no list of their own: a full one shows what leaves the PC.
        var card = Widget("w1", "clock", "{}");
        card["portrait"] = O("""{"x":0,"y":0,"w":3,"h":3}""");
        var profile = Profile();
        profile["deviceLayouts"] = new JsonArray(new JsonObject
        {
            ["id"] = "a", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "custom", ["hidden"] = new JsonArray(),
            ["seenPanelWidgets"] = new JsonArray("w1"), ["widened"] = O("""{"w1":{"from":{"x":0,"y":0,"w":1,"h":1},"to":{"x":0,"y":0,"w":3,"h":3}}}"""),
            ["pages"] = new JsonArray(new JsonObject { ["id"] = "p", ["name"] = "Seite", ["fine"] = true, ["follow"] = "both", ["widgets"] = new JsonArray(card) }),
        });
        var layout = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a")["deviceLayouts"]![0]!;
        Assert.Equal(["form", "hidden", "id", "mode", "name", "pages"], Keys(layout));
        Assert.Equal(Declared("Page", "follow"), Keys(layout["pages"]![0]));
        Assert.Equal(Declared("Widget"), Keys(layout["pages"]![0]!["widgets"]![0]));
    }

    [Fact]
    public void Settings_are_reduced_to_what_the_device_needs()
    {
        var profile = Profile();
        var settings = profile["settings"]!.AsObject();
        settings["backgroundMedia"] = O("""{"type":"image","url":"https://media.emberdeck.local/20261213-bild.jpg","name":"Urlaub"}""");
        settings["uiScale"] = 1.5;
        settings["games"] = O("""{"favorites":["steam:730"],"renamed":{"steam:730":"CS"},"manual":[{"id":"manual:1","title":"Tool","path":"D:\\Tool.exe"}]}""");
        var projected = RemoteProjection.Profile(profile, RemoteScopes.Default, new RemoteHandles(), Base, null)["settings"]!;
        Assert.Equal("/m/CAP/media/20261213-bild.jpg", projected["backgroundMedia"]?["url"]?.GetValue<string>());
        Assert.Equal("", projected["backgroundMedia"]?["name"]?.GetValue<string>());
        Assert.Equal(1, projected["uiScale"]?.GetValue<int>());
        Assert.Null(projected["games"]?["manual"]);
        Assert.Equal("CS", projected["games"]?["renamed"]?["steam:730"]?.GetValue<string>());
        // The weather place only as the town (0.1°), and only with the data area Weather.
        Assert.Equal(52.5, projected["weather"]?["latitude"]?.GetValue<double>());
        Assert.Equal(13.4, projected["weather"]?["longitude"]?.GetValue<double>());
        var noWeather = RemoteProjection.Profile(profile, RemoteScopes.System, new RemoteHandles(), Base, null)["settings"]!;
        Assert.False(noWeather["weather"]!["enabled"]!.GetValue<bool>());
        Assert.Equal("", noWeather["weather"]!["name"]!.GetValue<string>());
        Assert.False(noWeather.AsObject().ContainsKey("games"));
        // A video background stays on the PC: the device shows the drawn motif.
        settings["backgroundMedia"] = O("""{"type":"video","url":"https://media.emberdeck.local/clip.mp4","name":"Clip"}""");
        Assert.Null(RemoteProjection.Profile(profile, RemoteScopes.Default, new RemoteHandles(), Base, null)["settings"]!["backgroundMedia"]);
    }

    [Fact]
    public void Agents_become_status_and_counts()
    {
        var state = O("""
            {"codex":{"status":"Verbunden","installed":true,"sessions":[{"id":"a","title":"x","status":"running"},{"id":"b","title":"y","status":"waiting"},{"id":"c","title":"z","status":"completed"}]}}
            """);
        var codex = RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base)["codex"]!.AsObject();
        Assert.Equal(["activeCount", "installed", "sessionCount", "status", "waitingCount"], codex.Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(3, codex["sessionCount"]!.GetValue<int>());
        Assert.Equal(2, codex["activeCount"]!.GetValue<int>());
        Assert.Equal(1, codex["waitingCount"]!.GetValue<int>());
        Assert.Equal("Verbunden", codex["status"]!.GetValue<string>());
    }

    [Fact]
    public void Ids_in_widget_fields_match_the_state_handles()
    {
        var handles = new RemoteHandles();
        // The integrated graphics of LibreHardwareMonitor: its id carries the adapter's device path.
        const string integrated = @"/gpu-intel-integrated/\\?\pci#ven_8086&dev_0000#0&00000000&0&10/load/0";
        var state = new JsonObject { ["sensors"] = new JsonArray(new JsonObject { ["id"] = integrated, ["name"] = "D3D 3D", ["group"] = "Grafik", ["kind"] = "Load", ["unit"] = "%", ["value"] = 12 }) };
        var sensor = RemoteProjection.Snapshot(state, All, handles, Base)["sensors"]![0]!;
        var profile = Profile(Widget("w1", "sensors", JsonSerializer.Serialize(new { sensorIds = new[] { integrated, "drive/C:\\" } })));
        var ids = FirstWidget(RemoteProjection.Profile(profile, All, handles, Base, null))["config"]!["sensorIds"]!.AsArray();
        Assert.Equal(sensor["id"]!.GetValue<string>(), ids[0]!.GetValue<string>());
        // The structure stays (the interface finds the graphics card by it), the device path becomes a handle.
        Assert.Matches(@"^/gpu-intel-integrated/h[A-Za-z0-9_-]{16}/load/0$", sensor["id"]!.GetValue<string>());
        Assert.Matches(@"^drive/h[A-Za-z0-9_-]{16}$", ids[1]!.GetValue<string>());
        Assert.DoesNotContain("pci#", JsonSerializer.Serialize(ids), StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>A sensor id through the projection (state), with every handle written as "h".</summary>
    private static string ProjectedSensorId(string id) =>
        HandlePart().Replace(RemoteProjection.Snapshot(new JsonObject { ["sensors"] = new JsonArray(new JsonObject { ["id"] = id, ["name"] = "x", ["value"] = 1 }) },
            RemoteScopes.System, new RemoteHandles(), Base)["sensors"]![0]!["id"]!.GetValue<string>(), "h");

    [GeneratedRegex(@"(?<=^|/)h[A-Za-z0-9_-]{16}(?=/|$)")]
    private static partial Regex HandlePart();

    [Fact]
    public void Sensor_ids_keep_only_known_words_and_small_numbers()
    {
        // Review U3, I4 and ruling R46: an allowlist of words, not a pattern. Real forms of LibreHardwareMonitor 0.9.6
        // and EmberDeck's own sources keep their structure ...
        foreach (var id in new[]
        {
            "windows/cpu/load", "windows/ram/used", "windows/ram/total", "windows/network/rate", "/intelcpu/0/temperature/package",
            "/amdcpu/0/temperature/2", "/intelcpu/0/load/0", "/gpu-nvidia/0/load/0", "/gpu-amd/1/clock/1", "/gpu-intel/0/load/0",
            "/nvme/0/temperature/0", "/ssd/1/load/30", "/hdd/2/data/32", "/memory/dimm/0/temperature/0", "/ram/data/0", "/vram/data/0",
            "/gpu-nvidia/0/smalldata/3", "/gpu-nvidia/0/fan/1", "/gpu-nvidia/0/throughput/1",
            // The graphics memory (HardwareService.AddGraphicsMemory).
            "/gpu-amd/0/load/vram", "/gpu-amd/0/vram/used", "/gpu-amd/0/vram/total",
        })
            Assert.Equal(id, ProjectedSensorId(id));
        // ... everything else becomes a handle: a device path (also in upper case), a drive letter, a four-digit index,
        // upper case, "_" or "." in a word, a line break, and any word that is not on the list (a host name, a name given
        // by hand, a future hardware kind).
        foreach (var (id, expected) in new[]
        {
            (@"/gpu-intel-integrated/\\?\PCI#VEN_8086&DEV_0000#0&00000000&0&10#{00000000-0000-0000-0000-000000000000}/load/0", "/gpu-intel-integrated/h/load/0"),
            (@"drive/C:\", "drive/h"), ("/intelcpu/1000/load/0", "/intelcpu/h/load/0"), ("/GPU-NVIDIA/0/load/0", "/h/0/load/0"),
            ("/gpu_nvidia/0/load/0", "/h/0/load/0"), ("/gpu.nvidia/0/load/0", "/h/0/load/0"), ("/intelcpu/0/load\n/0", "/intelcpu/0/h/0"),
            ("/myworkstation/0/load/0", "/h/0/load/0"), ("/nic/0/throughput/7", "/h/0/throughput/7"), ("/lpc/nct6798d/0/fan/1", "/h/h/0/fan/1"),
        })
            Assert.Equal(expected, ProjectedSensorId(id));
    }

    [Fact]
    public void Sensor_id_words_follow_LibreHardwareMonitor()
    {
        // Every sensor type of LibreHardwareMonitor (its ids carry the type in lower case) is a known word; a new type
        // after an update fails here until it is classified (until then its sensors keep a handle: nothing leaks).
        var types = Enum.GetNames<LibreHardwareMonitor.Hardware.SensorType>().Select(n => n.ToLowerInvariant()).ToList();
        Assert.True(types.Count >= 15, string.Join(", ", types));
        var missing = types.Where(type => !RemoteFieldPolicy.SensorIdWords.Contains(type)).ToList();
        Assert.True(missing.Count == 0, "Sensor types not in SensorIdWords: " + string.Join(", ", missing));
        // The hardware words are LibreHardwareMonitor's own identifiers: each one stands as a string in its library.
        // String literals are UTF-16 in the library's metadata, at even or odd offsets: read it both ways.
        var bytes = File.ReadAllBytes(typeof(LibreHardwareMonitor.Hardware.SensorType).Assembly.Location);
        var library = System.Text.Encoding.Unicode.GetString(bytes) + "\n" + System.Text.Encoding.Unicode.GetString(bytes, 1, bytes.Length - 1);
        foreach (var word in new[] { "intelcpu", "amdcpu", "gpu-nvidia", "gpu-amd", "gpu-intel", "gpu-intel-integrated", "memory", "dimm", "vram", "nvme", "ssd", "hdd" })
        {
            Assert.True(RemoteFieldPolicy.SensorIdWords.Contains(word), word);
            Assert.Contains(word, library, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void Sensor_and_drive_choices_need_the_data_area_System()
    {
        // Review U3, I1 and ruling R46: the chosen sensors (structured ids) and drives of a widget only with System.
        var profile = Profile(Widget("w1", "sensors", """{"sensorIds":["/gpu-nvidia/0/load/0","windows/ram/load"],"storageDrives":["C:\\","D:\\"],"display":"graph"}"""));
        var noSystem = FirstWidget(RemoteProjection.Profile(profile, RemoteScopes.Media, new RemoteHandles(), Base, null))["config"]!.AsObject();
        Assert.False(noSystem.ContainsKey("sensorIds"));
        Assert.False(noSystem.ContainsKey("storageDrives"));
        Assert.Equal("graph", noSystem["display"]?.GetValue<string>());
        var system = FirstWidget(RemoteProjection.Profile(profile, RemoteScopes.System, new RemoteHandles(), Base, null))["config"]!;
        Same("""["/gpu-nvidia/0/load/0","windows/ram/load"]""", system["sensorIds"]);
        Same("""["C:\\","D:\\"]""", system["storageDrives"]);
    }

    [Fact]
    public void Drive_labels_and_the_network_name_stay_on_the_PC()
    {
        // Ruling R46: the drive letter goes (needed to tell drives apart), the label a person gave the drive does not (the
        // device shows the model or the kind instead); of the network only the kind of connection and the measurements.
        var state = O("""
            {"storage":{"drives":[{"letter":"D:\\","label":"Steuerunterlagen","format":"NTFS","total":100,"free":40,"media":"ssd","model":"Demo SSD 1TB","ready":true}],"at":1},
             "network":{"connected":true,"name":"WLAN Familie Muster","wireless":true,"linkMbps":866,"downBytes":10,"upBytes":5,"pingRouter":2,"pingInternet":18,"lossPercent":0}}
            """);
        var projected = RemoteProjection.Snapshot(state, RemoteScopes.System, new RemoteHandles(), Base);
        var drive = projected["storage"]!["drives"]![0]!;
        Assert.Equal(@"D:\", drive["letter"]!.GetValue<string>());
        Assert.Equal("", drive["label"]!.GetValue<string>());
        Assert.Equal("Demo SSD 1TB", drive["model"]!.GetValue<string>());
        var network = projected["network"]!.AsObject();
        Assert.False(network.ContainsKey("name"));
        Assert.True(network["wireless"]!.GetValue<bool>());
        Assert.Equal(18, network["pingInternet"]!.GetValue<int>());
        var text = projected.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        Assert.DoesNotContain("Steuerunterlagen", text, StringComparison.Ordinal);
        Assert.DoesNotContain("Familie Muster", text, StringComparison.Ordinal);
    }

    [Fact]
    public void Battery_device_names_stay_on_the_PC_only_the_kind_goes()
    {
        // Ruling R46, extended at the integration: a battery device's name is often a Bluetooth name a person gave it; the
        // device gets an empty name and shows the kind (type) in its own language. Found devices whose battery cannot be
        // read lose their names too; their count and reason stay.
        var state = O("""
            {"batteries":{"devices":[{"id":"bt-1","name":"Kopfhörer von Max Muster","type":"headset","connection":"bluetooth","level":80,"charging":false,"connected":true,"source":"Bluetooth"},
                                     {"id":"lg-2","name":"MX Testmaus","type":"mouse","connection":"receiver","level":null,"charging":null,"connected":false,"source":"Logitech HID++","approximate":true}],
                          "unsupported":[{"name":"Controller von Erika Muster","reason":"Eigenes Protokoll des Herstellers."}],"at":1}}
            """);
        var projected = RemoteProjection.Snapshot(state, RemoteScopes.System, new RemoteHandles(), Base);
        var devices = projected["batteries"]!["devices"]!.AsArray();
        Assert.Equal(2, devices.Count);
        Assert.All(devices, device => Assert.Equal("", device!["name"]!.GetValue<string>()));
        Assert.Equal("headset", devices[0]!["type"]!.GetValue<string>());
        Assert.Equal(80, devices[0]!["level"]!.GetValue<int>());
        Assert.Equal("mouse", devices[1]!["type"]!.GetValue<string>());
        Assert.True(devices[1]!["approximate"]!.GetValue<bool>());
        Assert.NotEqual("bt-1", devices[0]!["id"]!.GetValue<string>());
        var unsupported = projected["batteries"]!["unsupported"]!.AsArray();
        Assert.Single(unsupported);
        Assert.Equal("", unsupported[0]!["name"]!.GetValue<string>());
        Assert.Equal("Eigenes Protokoll des Herstellers.", unsupported[0]!["reason"]!.GetValue<string>());
        var text = projected.ToJsonString(new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        Assert.DoesNotContain("Muster", text, StringComparison.Ordinal);
        Assert.DoesNotContain("Testmaus", text, StringComparison.Ordinal);
        // Without the data area System nothing of it goes.
        Assert.False(RemoteProjection.Snapshot(state, RemoteScopes.Media, new RemoteHandles(), Base).ContainsKey("batteries"));
    }

    /// <summary>The shared hardware vector (src/ui/src/remote/hardware-vector-v1.json, also read by
    /// hardwareProjection.test.tsx, which draws the hardware widget from both sides of it).</summary>
    private static JsonObject HardwareVector() => O(Repository.Read("src/ui/src/remote/hardware-vector-v1.json"));

    /// <summary>The handles in a projection as &lt;h1&gt;, &lt;h2&gt; … in the order they first appear (the vector's
    /// notation); the same handle gets the same number.</summary>
    private static JsonNode Numbered(JsonNode output)
    {
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        var text = HandleInId().Replace(output.ToJsonString(), m => seen.TryGetValue(m.Value, out var n) ? n : seen[m.Value] = $"<h{seen.Count + 1}>");
        return JsonNode.Parse(text)!;
    }

    [GeneratedRegex(@"(?<=[/""])h[A-Za-z0-9_-]{16}(?=[/""])")]
    private static partial Regex HandleInId();

    [Fact]
    public void Device_gets_the_hardware_the_preview_shows()
    {
        // Finding of the first test on an iPhone: the preview showed RAM and the graphics card's model, the device did
        // not. Its sensor ids were all handles, so the hardware card found no CPU, GPU or RAM row. Model names, the RAM's
        // use and size and the GPU's name (its sensors' group) are no personal data: with the data area System the device
        // gets exactly what the vector says, the structure of every sensor id included.
        var vector = HardwareVector();
        var handles = new RemoteHandles();
        var device = RemoteProjection.Snapshot(vector["state"]!.AsObject(), RemoteScopes.System, handles, Base);
        var profile = Profile(Widget("w1", "sensors", vector["config"]!.ToJsonString()));
        var config = FirstWidget(RemoteProjection.Profile(profile, RemoteScopes.System, handles, Base, null))["config"]!;
        Same(new JsonObject { ["device"] = vector["device"]!.DeepClone(), ["deviceConfig"] = vector["deviceConfig"]!.DeepClone() }.ToJsonString(),
            Numbered(new JsonObject { ["device"] = device, ["deviceConfig"] = config.DeepClone() }));
        // The same between two updates.
        Same(vector["device"]!.ToJsonString(), Numbered(RemoteProjection.Patch(vector["state"]!.AsObject(), RemoteScopes.System, handles, Base)));
        // The device path of the integrated graphics never leaves the PC.
        Assert.DoesNotContain("pci#", device.ToJsonString(), StringComparison.OrdinalIgnoreCase);
        // Without the data area System: nothing of it.
        var media = RemoteProjection.Snapshot(vector["state"]!.AsObject(), RemoteScopes.Media, new RemoteHandles(), Base);
        Assert.False(media.ContainsKey("sensors"));
        Assert.False(media.ContainsKey("hardwareNames"));
    }

    [Fact]
    public void Handles_stay_bounded()
    {
        var handles = new RemoteHandles();
        var first = handles.Handle(RemoteHandles.AudioSession, "old");
        for (var i = 0; i < RemoteHandles.Capacity + 10; i++) handles.Handle(RemoteHandles.AudioSession, "s" + i);
        Assert.True(handles.Count <= RemoteHandles.Capacity);
        // The least recently used went first; recent ones still resolve.
        Assert.False(handles.TryResolve(RemoteHandles.AudioSession, first, out _));
        Assert.True(handles.TryResolve(RemoteHandles.AudioSession, handles.Handle(RemoteHandles.AudioSession, "s" + RemoteHandles.Capacity), out var recent));
        Assert.Equal("s" + RemoteHandles.Capacity, recent);
    }

    private const string Nested = "NESTED-CANARY";

    /// <summary>Unknown content in the three shapes that could slip through below an allowed key: an object, a list of
    /// objects and lists, and a plain-looking value that wraps an object.</summary>
    private static JsonNode[] Hidden() =>
    [
        new JsonObject { ["secret"] = Nested, ["inner"] = new JsonObject { ["secret"] = Nested } },
        new JsonArray(new JsonObject { ["secret"] = Nested }, new JsonArray(Nested)),
        JsonValue.Create(new Dictionary<string, string> { ["secret"] = Nested })!,
    ];

    [Fact]
    public void Nested_unknown_fields_never_leave()
    {
        for (var shape = 0; shape < 3; shape++)
        {
            JsonNode Bad() => Hidden()[shape];
            // Every setting, widget field, theme value and device layout field (and the widget, page and shortcut
            // fields) holds unknown content; nothing of it may arrive, whatever the device's data areas.
            var config = new JsonObject();
            foreach (var key in RemoteFieldPolicy.WidgetConfigKeys.Keys.Concat(RemoteFieldPolicy.NeverWidgetConfigKeys)) config[key] = Bad();
            var widget = new JsonObject { ["id"] = "w1", ["kind"] = "clock", ["x"] = Bad(), ["y"] = 0, ["w"] = 3, ["h"] = 3, ["portrait"] = Bad(), ["config"] = config };
            var profile = Profile(widget);
            profile["layouts"]!["standard"]!.AsArray().Add(new JsonObject { ["id"] = "p2", ["name"] = Bad(), ["widgets"] = new JsonArray() });
            var settings = new JsonObject();
            foreach (var key in RemoteFieldPolicy.SettingsKeys.Keys) settings[key] = Bad();
            var values = new JsonObject();
            foreach (var key in RemoteFieldPolicy.ThemeValueKeys) values[key] = Bad();
            settings["themes"] = new JsonArray(new JsonObject { ["id"] = "t1", ["name"] = Bad(), ["values"] = values, ["secret"] = Bad() });
            profile["settings"] = settings;
            var layout = new JsonObject { ["id"] = "a" };
            foreach (var key in RemoteFieldPolicy.DeviceLayoutKeys.Where(k => k != "id")) layout[key] = Bad();
            profile["deviceLayouts"] = new JsonArray(layout);
            profile["shortcuts"] = new JsonArray(new JsonObject { ["id"] = "s1", ["label"] = Bad(), ["icon"] = Bad(), ["group"] = Bad() });
            var projected = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "a").ToJsonString();
            Assert.DoesNotContain(Nested, projected, StringComparison.Ordinal);
            // State fields picked one by one, and Home Assistant attributes, take plain values only.
            var state = new JsonObject
            {
                ["media"] = new JsonObject { ["title"] = Bad(), ["artist"] = "Band", ["controls"] = new JsonObject { ["play"] = Bad() } },
                ["sensors"] = new JsonArray(new JsonObject { ["id"] = "s", ["name"] = "CPU", ["value"] = Bad() }),
                ["haControls"] = new JsonArray(new JsonObject { ["id"] = "light.hall", ["domain"] = "light", ["state"] = "on", ["name"] = "Flur", ["attributes"] = new JsonObject { ["brightness"] = Bad(), ["hvac_modes"] = new JsonArray("heat", Bad()) } }),
            };
            Assert.DoesNotContain(Nested, RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base).ToJsonString(), StringComparison.Ordinal);
        }
    }

    [Fact]
    public void Allowed_nested_fields_keep_their_known_parts()
    {
        var profile = Profile(Widget("w1", "notes", """
            {"notes":[{"id":"n1","title":"Liste","text":"Milch","updated":5,"x":1}],"lists":[{"id":"l1","title":"Einkauf","items":[{"id":"i1","text":"Brot","done":true,"x":1}],"x":1}],
             "photoSource":{"id":"p1","name":"Urlaub","kind":"folder","x":1},"marketSymbols":[{"id":"m1","kind":"stock","symbol":"ABC","name":"Abc","above":5,"below":1,"x":1}],
             "controlTiles":["volume","mic"],"storageDetails":["temp"]}
            """));
        var settings = profile["settings"]!.AsObject();
        settings["colors"] = O("""{"enabled":true,"card":"#111111","window":"#222222","particles":"#333333","hue":10,"chroma":0.1,"x":1}""");
        settings["decor"] = O("""{"scheme":"dark","particles":"embers","amount":2,"mascot":true,"cardDecor":false,"feedback":"ripple","motion":1,"logo":"deck","x":1}""");
        settings["evening"] = O("""{"enabled":true,"from":20,"to":6,"brightness":0.6,"x":1}""");
        settings["pages"] = O("""{"gamingStats":["fps","cpu"],"gamingLibrary":true,"standbySeconds":false,"x":1}""");
        settings["modeThemes"] = O("""{"gaming":"t1","elsewhere":"t2","media":{"x":1}}""");
        settings["dockItems"] = JsonNode.Parse("""["views","audio"]""");
        settings["notificationSources"] = JsonNode.Parse("""["Hardware",{"x":1}]""");
        var all = RemoteScopes.Default | RemoteScopes.Notes | RemoteScopes.Photos;
        var projected = RemoteProjection.Profile(profile, all, new RemoteHandles(), Base, null);
        var config = FirstWidget(projected)["config"]!;
        Same("""{"id":"n1","title":"Liste","text":"Milch","updated":5}""", config["notes"]![0]);
        Same("""{"id":"l1","title":"Einkauf","items":[{"id":"i1","text":"Brot","done":true}]}""", config["lists"]![0]);
        Same("""{"id":"p1","name":"Urlaub","kind":"folder"}""", config["photoSource"]);
        Same("""{"id":"m1","kind":"stock","symbol":"ABC","name":"Abc","above":5,"below":1}""", config["marketSymbols"]![0]);
        Same("""["volume","mic"]""", config["controlTiles"]);
        var s = projected["settings"]!;
        Same("""{"enabled":true,"card":"#111111","window":"#222222","particles":"#333333","hue":10,"chroma":0.1}""", s["colors"]);
        Same("""{"scheme":"dark","particles":"embers","amount":2,"mascot":true,"cardDecor":false,"feedback":"ripple","motion":1,"logo":"deck"}""", s["decor"]);
        Same("""{"enabled":true,"from":20,"to":6,"brightness":0.6}""", s["evening"]);
        Same("""{"gamingStats":["fps","cpu"],"gamingLibrary":true,"standbySeconds":false}""", s["pages"]);
        Same("""{"gaming":"t1"}""", s["modeThemes"]);
        Same("""["views","audio"]""", s["dockItems"]);
        Same("""["Hardware"]""", s["notificationSources"]);
    }

    [Fact]
    public void A_clocks_designs_and_world_places_reach_the_device_with_their_known_parts()
    {
        // 0.34: the clock's look and options go as plain values; the world clock's places only as zone and own name.
        var profile = Profile(Widget("w1", "clock", """
            {"clockDesign":"world","clockColor":"own","clockOwnColor":"#55aaff","clockFontFamily":"Bahnschrift","clockHours":"12","clockDateStyle":"short",
             "clockWeekday":false,"clockWeek":true,"clockGlow":true,"clockMotion":"on","clockWords":"en","clockWordDots":false,"clockWordRegional":true,
             "clockDial":"orbit","clockZones":[{"zone":"Asia/Tokyo","label":"Tokio","x":1},{"zone":"America/New_York","label":{"x":1}}]}
            """));
        var config = FirstWidget(RemoteProjection.Profile(profile, RemoteScopes.Default, new RemoteHandles(), Base, null))["config"]!;
        Same("""[{"zone":"Asia/Tokyo","label":"Tokio"},{"zone":"America/New_York"}]""", config["clockZones"]);
        Assert.Equal("world", config["clockDesign"]!.GetValue<string>());
        Assert.Equal("#55aaff", config["clockOwnColor"]!.GetValue<string>());
        Assert.Equal("Bahnschrift", config["clockFontFamily"]!.GetValue<string>());
        Assert.True(config["clockWordRegional"]!.GetValue<bool>());
        Assert.Equal("orbit", config["clockDial"]!.GetValue<string>());
    }

    private static void Same(string expected, JsonNode? actual) =>
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), actual), $"expected {expected}, got {actual?.ToJsonString()}");

    [Fact]
    public void Media_source_paths_become_handles()
    {
        // Win32 players report "{known folder}\path\player.exe"; the device gets a handle it can send back with media.source.
        const string vlc = @"{6D809377-6AF0-444B-8957-A3773F02200E}\VideoLAN\VLC\vlc.exe";
        var handles = new RemoteHandles();
        var state = new JsonObject
        {
            ["media"] = new JsonObject { ["available"] = true, ["title"] = "Film", ["source"] = vlc, ["sessions"] = new JsonArray(vlc, "Spotify.exe", "Demo.Browser"), ["sessionNames"] = new JsonArray("VLC", "Spotify", ""), ["mixer"] = "vlc" },
            ["mediaLast"] = new JsonObject { ["title"] = "Alt", ["source"] = vlc, ["app"] = vlc },
        };
        var snapshot = RemoteProjection.Snapshot(state, All, handles, Base);
        Assert.DoesNotContain("VideoLAN", snapshot.ToJsonString(), StringComparison.Ordinal);
        var source = snapshot["media"]!["source"]!.GetValue<string>();
        Assert.True(handles.TryResolve(RemoteHandles.MediaSource, source, out var real));
        Assert.Equal(vlc, real);
        // Plain player ids stay as they are: the interface recognises players by them (Spotify).
        Assert.Equal([source, "Spotify.exe", "Demo.Browser"], snapshot["media"]!["sessions"]!.AsArray().Select(n => n!.GetValue<string>()));
        // The catalogue's names come along, one for each player: a handle says nothing to the person who chooses.
        Assert.Equal(["VLC", "Spotify", ""], snapshot["media"]!["sessionNames"]!.AsArray().Select(n => n!.GetValue<string>()));
        // So does the program in the mixer it sounds through, as the name its audio session has on the device; never a place on the disk.
        Assert.Equal("vlc", snapshot["media"]!["mixer"]!.GetValue<string>());
        state["media"]!["mixer"] = @"C:\Apps\player.exe";
        Assert.Null(RemoteProjection.Snapshot(state, All, handles, Base)["media"]!["mixer"]);
        Assert.Equal(source, snapshot["mediaLast"]!["app"]!.GetValue<string>());
        Assert.Equal(source, snapshot["mediaLast"]!["source"]!.GetValue<string>());
    }

    [Fact]
    public void Host_texts_with_addresses_are_dropped()
    {
        foreach (var bad in new[] { "Fehler bei someone@example.com", "Keine Antwort von 192.0.2.7", "homeassistant.local:8123 antwortet nicht", @"Ordner Daten\Profil fehlt", @"\\server\share fehlt" })
            Assert.Null(RemoteProjection.Snapshot(new JsonObject { ["sensorError"] = bad }, All, new RemoteHandles(), Base)["sensorError"]);
        foreach (var good in new[] { "Verbinde …", "Die Sensoren antworten nicht.", "Zuletzt verbunden 22:14", "Zeitüberschreitung: Home Assistant antwortet nicht." })
            Assert.Equal(good, RemoteProjection.Snapshot(new JsonObject { ["sensorError"] = good }, All, new RemoteHandles(), Base)["sensorError"]?.GetValue<string>());
    }

    [Fact]
    public void View_layouts_follow_auto_views()
    {
        var profile = Profile(Widget("w1", "clock", "{}"));
        profile["layouts"]!["gaming"] = new JsonArray(new JsonObject { ["id"] = "g1", ["name"] = "Gaming", ["widgets"] = new JsonArray() });
        profile["deviceLayouts"] = new JsonArray(
            new JsonObject { ["id"] = "auto", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray() },
            new JsonObject { ["id"] = "auto-off", ["name"] = "Handy", ["form"] = "phone", ["mode"] = "auto", ["hidden"] = new JsonArray(), ["autoViews"] = false },
            new JsonObject
            {
                ["id"] = "custom-off", ["name"] = "Tablet", ["form"] = "tablet", ["mode"] = "custom", ["hidden"] = new JsonArray(), ["autoViews"] = false,
                ["pages"] = new JsonArray(new JsonObject { ["id"] = "dp", ["name"] = "Seite", ["widgets"] = new JsonArray() }),
            });
        string[] Views(string? layout) => RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, layout)["layouts"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal).ToArray();
        // No layout assigned, or automatic views on (the default): every view.
        Assert.Equal(["gaming", "standard"], Views(null));
        Assert.Equal(["gaming", "standard"], Views("auto"));
        // Automatic views off: an automatic layout only needs the start dashboard, an own layout only its own pages. The start
        // dashboard is then empty but there: the page draws no profile without one (remote/deviceData.ts deviceProfile).
        Assert.Equal(["standard"], Views("auto-off"));
        Assert.Equal(["standard"], Views("custom-off"));
        var own = RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "custom-off");
        Assert.Empty(own["layouts"]!["standard"]!.AsArray());
        Assert.Single(own["deviceLayouts"]![0]!["pages"]!.AsArray());
        Assert.NotEmpty(RemoteProjection.Profile(profile, All, new RemoteHandles(), Base, "auto-off")["layouts"]!["standard"]!.AsArray());
    }

    [Fact]
    public void Ha_controls_limited_to_device_entities()
    {
        var state = O("""
            {"haControls":[{"id":"light.hall","domain":"light","state":"on","name":"Flur"},{"id":"switch.desk","domain":"switch","state":"off","name":"Schreibtisch"},
              {"id":"calendar.family","domain":"calendar","state":"off","name":"Familie"}]}
            """);
        IReadOnlySet<string> onDevice = new HashSet<string>(["light.hall", "calendar.family"]);
        string[] Ids(JsonObject output) => output["haControls"]!.AsArray().Select(c => c!["id"]!.GetValue<string>()).ToArray();
        Assert.Equal(["light.hall", "calendar.family"], Ids(RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base, onDevice)));
        Assert.Equal(["light.hall", "calendar.family"], Ids(RemoteProjection.Patch(state, All, new RemoteHandles(), Base, onDevice)));
        // The data area still applies on top, and without a list nothing is filtered.
        Assert.Equal(["light.hall"], Ids(RemoteProjection.Snapshot(state, RemoteScopes.Default, new RemoteHandles(), Base, onDevice)));
        Assert.Equal(3, Ids(RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base)).Length);
        // Calendars are not picked per widget (the calendar widget lists them all): they pass the dashboard list.
        IReadOnlySet<string> lightOnly = new HashSet<string>(["light.hall"]);
        Assert.Equal(["light.hall", "calendar.family"], Ids(RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base, lightOnly)));
        Assert.Equal(["calendar.family"], Ids(RemoteProjection.Snapshot(state, All, new RemoteHandles(), Base, new HashSet<string>())));
    }

    [Fact]
    public void Photos_off_drops_photo_sources_and_pictures()
    {
        var state = O("""{"media":{"title":"Song","cover":"https://photos.emberdeck.local/p1/a.jpg"},"mediaLast":{"title":"Alt","cover":"https://slides.emberdeck.local/b.jpg"}}""");
        var profile = Profile(Widget("w1", "photos", """{"photoSource":{"id":"p1","name":"Urlaub","kind":"folder"},"photoSeconds":10}"""));
        profile["settings"]!["backgroundMedia"] = O("""{"type":"image","url":"https://slides.emberdeck.local/c.jpg","name":"c"}""");
        var off = RemoteScopes.Default;
        var snapshot = RemoteProjection.Snapshot(state, off, new RemoteHandles(), Base);
        Assert.Null(snapshot["media"]!["cover"]);
        Assert.Null(snapshot["mediaLast"]!["cover"]);
        var projected = RemoteProjection.Profile(profile, off, new RemoteHandles(), Base, null);
        Assert.False(FirstWidget(projected)["config"]!.AsObject().ContainsKey("photoSource"));
        Assert.Equal(10, FirstWidget(projected)["config"]!["photoSeconds"]!.GetValue<int>());
        Assert.Null(projected["settings"]!["backgroundMedia"]);
        // With the data area Photos.
        var on = off | RemoteScopes.Photos;
        snapshot = RemoteProjection.Snapshot(state, on, new RemoteHandles(), Base);
        Assert.Equal("/m/CAP/photos/p1/a.jpg", snapshot["media"]!["cover"]!.GetValue<string>());
        Assert.Equal("/m/CAP/slides/b.jpg", snapshot["mediaLast"]!["cover"]!.GetValue<string>());
        projected = RemoteProjection.Profile(profile, on, new RemoteHandles(), Base, null);
        Assert.Equal("p1", FirstWidget(projected)["config"]!["photoSource"]!["id"]!.GetValue<string>());
        Assert.Equal("/m/CAP/slides/c.jpg", projected["settings"]!["backgroundMedia"]!["url"]!.GetValue<string>());
    }

    /// <summary>Top-level keys of the first <paramref name="block"/> (an opening brace at its end) after
    /// <paramref name="start"/>, comments left out.</summary>
    private static List<string> SettingsKeysIn(string source, string start, string block = "settings: {")
    {
        var from = source.IndexOf(start, StringComparison.Ordinal);
        Assert.True(from >= 0, start);
        var open = source.IndexOf(block, from, StringComparison.Ordinal);
        Assert.True(open >= 0, block);
        var text = Regex.Replace(source[(open + block.Length)..], @"/\*.*?\*/", "", RegexOptions.Singleline);
        var keys = new List<string>(); var depth = 1;
        foreach (var raw in text.Split('\n'))
        {
            var line = Regex.Replace(raw, @"^\s*//.*$", "");
            if (depth == 1 && Regex.Match(line, @"^\s*(\w+)\??\s*:") is { Success: true } match) keys.Add(match.Groups[1].Value);
            foreach (var c in line) { if (c == '{') depth++; else if (c == '}') depth--; }
            if (depth <= 0) break;
        }
        return keys;
    }
}

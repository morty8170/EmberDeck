using EmberDeck.Services;
using EmberDeck.Services.Remote;

namespace EmberDeck.Tests;

/// <summary>The end-to-end test switch of the phone and tablet display (RemoteLoopbackTest, Debug builds only): only in a
/// copy with its own data folder, only a valid port, 127.0.0.1 without LAN or adb, and the first choice a person would
/// make when a pairing is confirmed. Its absence from Release is proven in every build: from the sources (with nested
/// preprocessor blocks read as the compiler does) and, in a Release build, from the host assembly itself.</summary>
public sealed class RemoteLoopbackTestTests
{
#if DEBUG
    [Fact]
    public void The_switch_works_only_with_its_own_data_folder_and_a_valid_port()
    {
        Assert.Equal(47901, RemoteLoopbackTest.Port(["--data-dir=x", "--remote-loopback-test=47901"], isolated: true));
        // The normal data folder: never, whatever the switch says.
        Assert.Null(RemoteLoopbackTest.Port(["--remote-loopback-test=47901"], isolated: false));
        foreach (var bad in new[] { "--remote-loopback-test=80", "--remote-loopback-test=70000", "--remote-loopback-test=+47901", "--remote-loopback-test= 47901",
            "--remote-loopback-test=47901x", "--remote-loopback-test=", "--remote-loopback-test", "--REMOTE-LOOPBACK-TEST=47901" })
            Assert.Null(RemoteLoopbackTest.Port([bad], isolated: true));
        Assert.Null(RemoteLoopbackTest.Port([], isolated: true));
    }

    [Fact]
    public void The_test_copy_listens_on_loopback_only_without_adb()
    {
        var config = RemoteLoopbackTest.Config(47901);
        Assert.Equal(RemoteUsage.Both, config.Usage);
        Assert.True(config.Enabled);
        Assert.True(config.UsbEnabled);
        Assert.Equal(47901, config.Port);
        Assert.Null(config.Adb);
        var network = new RemoteLoopbackTest.NoLan();
        Assert.Empty(network.LanAddresses());
        Assert.Equal(NetworkCategory.Unknown, network.CategoryFor(System.Net.IPAddress.Loopback));
        var usb = new RemoteLoopbackTest.NoAdb();
        usb.Check(); usb.Start();
        Assert.False(usb.Running);
        Assert.Equal("unknown", usb.Status.Adb);
        Assert.Empty(usb.Status.Devices);
    }

    [Fact]
    public void A_pairing_gets_the_first_choice_of_the_dialog()
    {
        var first = RemoteLoopbackTest.Confirm([new RemotePairPrompt.LayoutOption("phone-1", "Testhandy"), new RemotePairPrompt.LayoutOption("phone-2", "Zweites")]);
        // "Nur ansehen", as the end-to-end tests expect it (the dialog itself preselects the device defaults).
        Assert.Equal(RemoteDefaults.Conservative, first.Grants);
        Assert.Equal("phone-1", first.LayoutChoice);
        Assert.Null(RemoteLoopbackTest.Confirm([]).LayoutChoice);
    }
#endif

    private const string TypeName = "EmberDeck.Services.Remote.RemoteLoopbackTest";

    /// <summary>Finding A3-1: this check runs in Release too (it used to sit inside #if DEBUG itself).</summary>
    [Fact]
    public void The_host_uses_the_switch_only_inside_debug_blocks()
    {
        var window = Repository.ReadMainWindow();
        var release = ReleaseView(window);
        Assert.Contains("RemoteLoopbackTest.Port(_args, AppPaths.Isolated)", window);
        Assert.DoesNotContain("RemoteLoopbackTest", release);
        Assert.DoesNotContain("_remoteLoopbackTest", release);
        var file = Repository.Read("src/EmberDeck/Services/Remote/RemoteLoopbackTest.cs");
        Assert.StartsWith("#if DEBUG", file);
        Assert.DoesNotContain("RemoteLoopbackTest", ReleaseView(file));
    }

#if DEBUG
    [Fact]
    public void The_debug_host_contains_the_switch()
    {
        // The name the Release check looks for is the real one.
        Assert.NotNull(typeof(RemoteConfig).Assembly.GetType(TypeName));
    }
#else
    [Fact]
    public void The_release_host_does_not_contain_the_switch()
    {
        // Finding A3-1: proven on the compiled program, not only on its sources.
        Assert.Null(typeof(RemoteConfig).Assembly.GetType(TypeName));
        Assert.DoesNotContain(typeof(RemoteConfig).Assembly.GetTypes(), type => type.FullName?.Contains("RemoteLoopbackTest", StringComparison.Ordinal) == true);
    }
#endif

    [Fact]
    public void The_release_view_reads_nested_blocks_like_the_compiler()
    {
        const string Source = "a\n#if DEBUG\nb\n#if TRACE\nc\n#endif\nd\n#else\ne\n#endif\nf\n#if !DEBUG\ng\n#endif\n#if DEBUG\nh\n#elif TRACE\ni\n#endif\n";
        Assert.Equal(["a", "e", "f", "g", "i"], ReleaseView(Source).Split('\n', StringSplitOptions.RemoveEmptyEntries));
    }

    /// <summary>The source as a Release build sees it (DEBUG not defined): the lines of every "#if DEBUG" branch go,
    /// nested blocks included; "#else"/"#elif" after it come back; "#if !DEBUG" and any other condition are kept
    /// (fail-closed: more text left makes the DoesNotContain checks stricter).</summary>
    internal static string ReleaseView(string source)
    {
        var kept = new List<string>();
        // Per open block: is its current branch part of Release? And was it an "#if DEBUG" block?
        var stack = new Stack<(bool Active, bool Debug)>();
        foreach (var raw in source.Replace("\r\n", "\n").Split('\n'))
        {
            var line = raw.Trim();
            if (line.StartsWith("#if", StringComparison.Ordinal))
            {
                var debug = System.Text.RegularExpressions.Regex.IsMatch(line, @"^#if\s+DEBUG\s*$");
                stack.Push((!debug, debug));
                continue;
            }
            if (line.StartsWith("#elif", StringComparison.Ordinal) || line.StartsWith("#else", StringComparison.Ordinal))
            {
                if (stack.Count > 0) { var top = stack.Pop(); stack.Push((top.Debug || top.Active, top.Debug)); }
                continue;
            }
            if (line.StartsWith("#endif", StringComparison.Ordinal))
            {
                if (stack.Count > 0) stack.Pop();
                continue;
            }
            if (stack.All(frame => frame.Active)) kept.Add(raw);
        }
        return string.Join("\n", kept);
    }
}

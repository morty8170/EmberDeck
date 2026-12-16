#if DEBUG
using System.Net;

namespace EmberDeck.Services.Remote;

/// <summary>
/// End-to-end tests of the phone and tablet display only (scripts/Test-UI.ps1 -Remote, src/ui/e2e/remote.spec.ts), and
/// only in Debug builds: a release build does not contain this file (Test-BuildPolicy.ps1 checks the sources,
/// Test-ReleaseArtifacts.ps1 the published program). "--remote-loopback-test=&lt;port&gt;" in a copy with its own data
/// folder (--data-dir) runs the local server on 127.0.0.1 of that port only: the network shows no LAN address (the LAN
/// listener never binds, no firewall rule is read or added), and the USB mode's loopback listener runs without its adb
/// side (adb is never looked for or started). A right pairing proof is confirmed by itself with what a person at the PC
/// would choose first: "Nur ansehen" and the first device layout of the device's form. Ignored with the normal data
/// folder.
/// </summary>
public static class RemoteLoopbackTest
{
    public const string Argument = "--remote-loopback-test=";

    /// <summary>The port asked for; null when not asked, not a whole number within 1024–65535, or not a copy with its own
    /// data folder.</summary>
    public static int? Port(IEnumerable<string> args, bool isolated)
    {
        if (!isolated) return null;
        var arg = args.FirstOrDefault(a => a.StartsWith(Argument, StringComparison.Ordinal));
        return arg != null && int.TryParse(arg.AsSpan(Argument.Length), System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var port)
            && RemoteConfig.ValidPort(port) ? port : null;
    }

    /// <summary>remote.json of the test copy: devices beside the panel, switched on, the USB mode's listener on the port.</summary>
    public static RemoteConfig Config(int port) => new(RemoteUsage.Both, true, port, null, false, true);

    /// <summary>The answer of the test: "Nur ansehen" with the usual data areas (what remote.spec.ts expects, whatever the
    /// device defaults say) and the first offered layout (none: a new automatic one).</summary>
    public static PairDecision Confirm(IReadOnlyList<RemotePairPrompt.LayoutOption> layouts) => new(RemoteDefaults.Conservative, layouts.FirstOrDefault()?.Id);

    /// <summary>A network without LAN addresses: the LAN listener waits with "noAddress" and never binds.</summary>
    public sealed class NoLan : INetworkWatch
    {
        public NetworkCategory CategoryFor(IPAddress local) => NetworkCategory.Unknown;
        public IReadOnlyList<(string Id, string Name, IPAddress Address)> LanAddresses() => [];
        public event Action? Changed { add { } remove { } }
        public void Watch(bool on) { }
    }

    /// <summary>The USB mode without adb: nothing is looked for, started or forwarded.</summary>
    public sealed class NoAdb : IUsbBridge
    {
        public UsbStatus Status => UsbStatus.Unknown;
        public bool Running => false;
        public void Check() { }
        public void Start() { }
        public Task StopAsync() => Task.CompletedTask;
        public Task<bool> OpenAsync(string serial, string url) => Task.FromResult(false);
        public void VerifySoon() { }
        public event Action? Changed { add { } remove { } }
    }
}
#endif

using System.Text;

namespace EmberDeck.Tests;

/// <summary>
/// The approval script of external Claude sessions gives EmberDeck a second to connect and one and a half to confirm; after
/// that Claude simply asks in its own dialog. Right for a person, but on a busy test PC the script went before EmberDeck had
/// its turn and the test failed. Tests that are not about these limits run the shipped script with a minute instead of them,
/// everything else in it unchanged.
/// </summary>
internal static class HookScripts
{
    private const string Name = "Claude-Approve.ps1", Connect = "$pipe.Connect(1000)", Confirm = ".Wait(1500)";
    public static readonly string Shipped = Path.Combine(AppContext.BaseDirectory, "scripts", Name);

    private static readonly Lazy<string> Patient = new(() =>
    {
        var script = File.ReadAllText(Shipped);
        Assert.Equal((2, 3), (script.Split(Connect).Length, script.Split(Confirm).Length)); // one and two of them
        var limit = (int)Hang.Limit.TotalMilliseconds;
        var path = Path.Combine(TestDataFolder.Root, "patient-" + Name);
        File.WriteAllText(path, script.Replace(Connect, $"$pipe.Connect({limit})").Replace(Confirm, $".Wait({limit})"), new UTF8Encoding(true));
        return path;
    });
    public static string PatientApproval => Patient.Value;

    /// <summary>A server for the script: takes its request, sends these lines and stays until the script has closed its end, so
    /// nothing is lost unread. Gives the request.</summary>
    public static async Task<string?> ServeAsync(System.IO.Pipes.NamedPipeServerStream pipe, params string[] answers)
    {
        await pipe.WaitForConnectionAsync();
        using var reader = new StreamReader(pipe, new UTF8Encoding(false), false, 8192, true);
        var request = await reader.ReadLineAsync();
        foreach (var answer in answers) await pipe.WriteAsync(Encoding.UTF8.GetBytes(answer + "\n"));
        try { await reader.ReadLineAsync(); } catch (IOException) { /* gone already */ }
        return request;
    }
}

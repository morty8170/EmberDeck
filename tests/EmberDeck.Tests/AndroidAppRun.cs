using System.Diagnostics;
using System.Text;

namespace EmberDeck.Tests;

/// <summary>A test that runs the Android app's Java code. Skipped, and shown as skipped, where no JDK 17 or newer is; GitHub's
/// machines have one, so there it fails instead.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class AndroidJdkFactAttribute : FactAttribute
{
    public AndroidJdkFactAttribute() { if (AndroidAppRun.Jdk() == null && Environment.GetEnvironmentVariable("CI") == null) Skip = AndroidAppRun.NoJdk; }
}

/// <summary>The Android app's own sending code (android/src, without its Android classes) as a program, so the host's tests
/// can let the real app talk to the real server (<see cref="AndroidJdkFactAttribute"/>).</summary>
internal sealed class AndroidAppRun : IDisposable
{
    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(60);
    private readonly string _folder = Directory.CreateTempSubdirectory("emberdeck-android-run-").FullName;
    private readonly Process _app;

    private AndroidAppRun(string jdk, string device, string key, string bases)
    {
        var app = Path.Combine(Repository.Root, "android");
        var sources = Directory.EnumerateFiles(Path.Combine(app, "src"), "*.java", SearchOption.AllDirectories)
            .Where(f => !File.ReadLines(f).Any(l => l.TrimStart().StartsWith("import android.", StringComparison.Ordinal)))
            .Concat(Directory.EnumerateFiles(Path.Combine(app, "test", "io"), "*.java", SearchOption.AllDirectories));
        var list = Path.Combine(_folder, "sources.txt");
        File.WriteAllLines(list, sources.Select(f => $"\"{f.Replace('\\', '/')}\""));
        using (var javac = Start(jdk, "javac", ["--release", "17", "-encoding", "UTF-8", "-nowarn", "-d", Path.Combine(_folder, "classes"), "@" + list]))
        {
            var said = javac.StandardError.ReadToEndAsync();
            Assert.True(javac.WaitForExit(Patience), "javac");
            Assert.True(javac.ExitCode == 0, said.Result);
        }
        // The app sets Origin itself; a desktop JDK drops that header unless it is told not to.
        _app = Start(jdk, "java", ["-Dsun.net.http.allowRestrictedHeaders=true", "-Dstdout.encoding=UTF-8", "-cp", Path.Combine(_folder, "classes"), "io.github.morty8170.emberdeck.HostRun"]);
        _app.StandardInput.WriteLine($"{device} {key} {bases}");
    }

    internal const string NoJdk = "No JDK 17 or newer: scripts/android/Install-AndroidToolchain.ps1, or set EMBERDECK_ANDROID_SDK or JAVA_HOME_21_X64.";

    /// <summary>As Find-Jdk in scripts/android/AndroidTools.ps1.</summary>
    internal static string? Jdk()
    {
        var sdk = Environment.GetEnvironmentVariable("EMBERDECK_ANDROID_SDK") ?? Path.Combine(Path.GetDirectoryName(Repository.Root)!, "EmberDeck-android-sdk");
        return new[] { Path.Combine(sdk, "jdk-21"), Environment.GetEnvironmentVariable("JAVA_HOME_21_X64"), Environment.GetEnvironmentVariable("JAVA_HOME_17_X64"), Environment.GetEnvironmentVariable("JAVA_HOME") }
            .FirstOrDefault(j => !string.IsNullOrEmpty(j) && File.Exists(Path.Combine(j, "bin", "javac.exe")));
    }

    public static AndroidAppRun Begin(string device, string key, params string[] bases)
    {
        var jdk = Jdk();
        Assert.True(jdk != null, NoJdk);
        return new(jdk!, device, key, string.Join(',', bases));
    }

    private static Process Start(string jdk, string tool, string[] arguments)
    {
        var info = new ProcessStartInfo(Path.Combine(jdk, "bin", tool + ".exe"), arguments)
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true,
            StandardOutputEncoding = Encoding.UTF8, StandardInputEncoding = new UTF8Encoding(false),
        };
        return Process.Start(info)!;
    }

    /// <summary>One wish (HostRun.java) and what came of it.</summary>
    public async Task<string> Ask(string wish)
    {
        await _app.StandardInput.WriteLineAsync(wish);
        await _app.StandardInput.FlushAsync();
        return await _app.StandardOutput.ReadLineAsync().WaitAsync(Patience) ?? await _app.StandardError.ReadToEndAsync();
    }

    /// <summary>The bytes HostRun sends for a size.</summary>
    public static byte[] Content(int size) => [.. Enumerable.Range(0, size).Select(p => (byte)(p + p / 251 + 3))];

    public void Dispose()
    {
        try { _app.Kill(true); } catch (InvalidOperationException) { }
        _app.WaitForExit(5000);
        _app.Dispose();
        try { Directory.Delete(_folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
}

using System.Diagnostics;
using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using EmberDeck.Services;
namespace EmberDeck.Tests;

/// <summary>scripts/TestRoom.ps1: the virtual iPhone and the Android emulator run at the same time only when both fit into the
/// memory, otherwise one after the other; without room even for one the run waits and never starts into swapping. And how
/// Prepare-Release.ps1 uses it with scripts/iphone/Test-IPhone.ps1.</summary>
public sealed class TestRoomTests
{
    [Theory]
    [InlineData(24, 20, "together")]
    [InlineData(20, 20, "together")] // 11.5 + 6 + 2.5 in reserve
    [InlineData(19.9, 20, "apart")]
    [InlineData(14, 20, "apart")]    // the larger one and the reserve
    [InlineData(13.9, 20, "wait")]
    [InlineData(40, 12, "apart")]    // memory for both, but too few threads
    public void Two_phones_run_together_only_when_both_fit(double free, int cores, string plan) =>
        Assert.Equal(plan, Run(FormattableString.Invariant($"(Get-TestPlan @('android', 'iphone') {free} {cores}).plan")).GetValue<string>());

    [Fact]
    public void One_phone_fits_or_waits_and_says_the_numbers()
    {
        Assert.Equal("apart", Run("(Get-TestPlan @('iphone') 14 4).plan").GetValue<string>());
        var wait = Run("Get-TestPlan @('iphone') 3.4 20");
        Assert.Equal("wait", wait["plan"]!.GetValue<string>());
        Assert.Contains("3.4 GB free, 14 GB needed", wait["message"]!.GetValue<string>());
        Assert.True(Run("& { try { Get-TestPlan @('ipod') 64 20 | Out-Null; $false } catch { $true } }").GetValue<bool>());
    }

    [Fact]
    public void Waiting_ends_as_soon_as_there_is_room_and_gives_up_in_time()
    {
        Assert.True(Run("& { $script:n = 0; Wait-TestRoom 'iphone' 1 { $script:n++; if ($script:n -lt 3) { 2 } else { 20 } } 0.05 6>$null }").GetValue<bool>());
        Assert.False(Run("& { Wait-TestRoom 'iphone' 0.002 { 2 } 0.05 6>$null }").GetValue<bool>());
        Assert.True(Run("(Get-FreeTestMemory) -gt 0").GetValue<bool>());
    }

    [Fact]
    public void Prepare_release_plans_the_iphone_beside_the_emulator_and_repeats_a_failure_alone()
    {
        var script = Repository.Read("scripts/release/Prepare-Release.ps1");
        int At(string text) { var at = script.IndexOf(text, StringComparison.Ordinal); Assert.True(at >= 0, text); return at; }
        Assert.True(At("Get-TestPlan @('android', 'iphone')") < At("scripts/android/Test-AndroidApp.ps1\n"));
        Assert.True(At("if ($iphoneBeside) { $iphoneBeside.WaitForExit() }") < At("Step '3c/5"));
        Assert.True(At("Step '3c/5") < At("if (-not $iphoneRun.ok) { throw"));
        Assert.True(At("if (-not $iphoneRun.ok) { throw") < At("Write-GateRecord $Version $androidRecord"));
        Assert.Contains("if (-not $iphoneBeside -or $iphoneCode)", script);
        Assert.Contains("$gate.iphone", Repository.Read("scripts/release/Publish-Release.ps1"));
        // It uses only what it started: another iPhone stays on, and nothing of a tool or of iOS is downloaded here.
        var run = Repository.Read("scripts/iphone/Test-IPhone.ps1");
        Assert.Contains("if ($started -and -not $KeepRunning) { Stop-IPhone $running }", run);
        Assert.DoesNotContain("Invoke-WebRequest", run);
        Assert.Contains("Wait-TestRoom 'iphone'", run);
    }

    /// <summary>PowerShell does not tell $skipIPhone from the parameter $SkipIPhone: "was it given?" became the reason "False", and
    /// every release passed the iPhone step as skipped on purpose.</summary>
    [Fact]
    public void The_iphone_step_is_skipped_only_with_a_reason_from_outside()
    {
        var line = Regex.Match(Repository.Read("scripts/release/Prepare-Release.ps1"), @"^\$(\w+) = \$PSBoundParameters\.ContainsKey\('SkipIPhone'\)", RegexOptions.Multiline);
        Assert.True(line.Success);
        bool Skipped(string call) => Run($"& {{ function Step([string]$SkipIPhone) {{ {line.Value}; [bool]${line.Groups[1].Value} }}; {call} }}").GetValue<bool>();
        Assert.False(Skipped("Step"));
        Assert.True(Skipped("Step -SkipIPhone 'tried on a real iPhone'"));
        // The same trap anywhere else in the scripts.
        foreach (var file in Directory.EnumerateFiles(Path.Combine(Repository.Root, "scripts"), "*.ps1", SearchOption.AllDirectories))
            foreach (Match given in Regex.Matches(File.ReadAllText(file), @"\$(\w+)\s*=\s*\$PSBoundParameters\.ContainsKey\('(\w+)'\)"))
                Assert.False(given.Groups[1].Value.Equals(given.Groups[2].Value, StringComparison.OrdinalIgnoreCase), $"{Path.GetFileName(file)}: ${given.Groups[1].Value} overwrites the parameter");
    }

    private static JsonNode Run(string expression)
    {
        var start = new ProcessStartInfo(AppPaths.PowerShell) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8 };
        foreach (var arg in new[] { "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
            $"$ErrorActionPreference = 'Stop'; . '{Path.Combine(Repository.Root, "scripts", "TestRoom.ps1")}'; ConvertTo-Json -Compress -Depth 4 -InputObject ({expression})" }) start.ArgumentList.Add(arg);
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var errors = process.StandardError.ReadToEndAsync();
        Assert.True(process.WaitForExit(60_000), "PowerShell did not finish");
        Assert.True(process.ExitCode == 0, errors.Result);
        return JsonNode.Parse(output.Result.Trim()) ?? throw new Xunit.Sdk.XunitException($"no result: {expression}");
    }
}

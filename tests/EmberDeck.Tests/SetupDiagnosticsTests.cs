using System.ComponentModel;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using EmberDeck.Setup;

namespace EmberDeck.Tests;

/// <summary>
/// The setup engine's own error log (failed clean-ups and optional steps, without personal data) and the protected
/// engine folder: while Windows asks for admin rights and the elevated engine runs, processes of the signed-in user
/// cannot add or change files in it. Temporary folders only; no installer runs.
/// </summary>
public sealed class SetupDiagnosticsTests : IDisposable
{
    private readonly string _folder = Path.Combine(Path.GetTempPath(), "EmberDeck.Tests.Setup." + Guid.NewGuid().ToString("N"));

    public SetupDiagnosticsTests() => Directory.CreateDirectory(_folder);

    public void Dispose()
    {
        try { Directory.Delete(_folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }

    private static string[] Lines(string path)
    {
        // The log stays open for writing while Setup runs; others may read it.
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        return new StreamReader(stream).ReadToEnd().Split(['\r', '\n'], StringSplitOptions.RemoveEmptyEntries);
    }

    [Fact]
    public void The_setup_log_appears_with_the_first_failure_and_holds_only_step_type_and_code()
    {
        using var log = new SetupLog(_folder);
        Assert.Null(log.FilePath);
        Assert.Empty(Directory.GetFiles(_folder));
        log.Write("engine-cleanup", new IOException(@"C:\Users\<user>\AppData\Local\Temp\EmberDeckSetup-1 is in use", unchecked((int)0x80070020)));
        log.Write("update-mode", new UnauthorizedAccessException(@"Access to HKEY_CURRENT_USER\Software\EmberDeck is denied."));
        log.Write("cancel-signal", new Win32Exception(5));
        var file = Assert.Single(Directory.GetFiles(_folder));
        Assert.Equal(file, log.FilePath);
        Assert.Matches(@"\\EmberDeck-Setup-errors-\d{8}-\d{6}-[0-9a-f]{8}\.log$", file);
        var lines = Lines(file);
        Assert.Equal(3, lines.Length);
        Assert.Matches(@"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ engine-cleanup IOException 0x80070020$", lines[0]);
        Assert.EndsWith(" update-mode UnauthorizedAccessException 0x80070005", lines[1]);
        Assert.EndsWith(" cancel-signal Win32Exception 0x00000005", lines[2]);
        // No message, no path, no name.
        var text = string.Join("\n", lines);
        Assert.DoesNotContain("<user>", text);
        Assert.DoesNotContain(@"C:\", text);
        Assert.DoesNotContain("denied", text);
    }

    [Fact]
    public void Without_a_writable_temp_folder_the_setup_log_stays_away_quietly()
    {
        using var log = new SetupLog(Path.Combine(_folder, "missing"));
        log.Write("engine-cleanup", new IOException("x"));
        log.Write("engine-cleanup", new IOException("y"));
        Assert.Null(log.FilePath);
        Assert.Empty(Directory.GetFileSystemEntries(_folder));
    }

    [Fact]
    public void A_temporary_folder_that_cannot_be_removed_is_logged_and_setup_goes_on()
    {
        using var log = new SetupLog(_folder);
        var stuck = Directory.CreateDirectory(Path.Combine(_folder, "EmberDeckSetup-stuck")).FullName;
        var held = new FileStream(Path.Combine(stuck, "engine.exe"), FileMode.CreateNew, FileAccess.Write, FileShare.None);
        Engine.RemoveFolder(stuck, "engine-cleanup", log);
        Assert.True(Directory.Exists(stuck));
        Assert.Matches(@" engine-cleanup (IOException|UnauthorizedAccessException) 0x[0-9A-F]{8}$", Assert.Single(Lines(log.FilePath!)));
        held.Dispose();
        Engine.RemoveFolder(stuck, "engine-cleanup", log);
        Engine.RemoveFolder(stuck, "engine-cleanup", log); // already gone: nothing to log
        Assert.False(Directory.Exists(stuck));
        Assert.Single(Lines(log.FilePath!));
    }

    [Fact]
    public void The_setup_engine_has_no_silent_catch_blocks_any_more()
    {
        var engine = File.ReadAllText(Path.Combine(RepositoryRoot(), "src", "EmberDeck.Setup", "Engine.cs"));
        Assert.DoesNotMatch(new Regex(@"catch(\s*\([^)]*\))?(\s*when\s*\([^{]*\))?\s*\{\s*\}"), engine);
    }

    [Fact]
    public void The_elevated_engine_folder_keeps_the_users_processes_out()
    {
        // Like ExtractEngine (not called here: SetupEngineTests counts the EmberDeckSetup-* folders it leaves behind).
        var bytes = Encoding.ASCII.GetBytes("EmberDeck engine test bytes");
        var folder = Directory.CreateDirectory(Path.Combine(_folder, "engine")).FullName;
        File.WriteAllBytes(Path.Combine(folder, "engine.exe"), bytes);
        var locked = new FileStream(Path.Combine(folder, "engine.exe"), FileMode.Open, FileAccess.Read, FileShare.Read);
        using var log = new SetupLog(_folder);
        try
        {
            Assert.True(Engine.ProtectFromUser(folder, log));
            var security = new DirectoryInfo(folder).GetAccessControl();
            Assert.True(security.AreAccessRulesProtected); // nothing inherited from the user-writable temp folder
            var rules = security.GetAccessRules(true, true, typeof(SecurityIdentifier)).Cast<FileSystemAccessRule>().ToArray();
            var user = WindowsIdentity.GetCurrent().User!;
            var forbidden = FileSystemRights.WriteData | FileSystemRights.AppendData | FileSystemRights.WriteAttributes | FileSystemRights.WriteExtendedAttributes
                | FileSystemRights.ChangePermissions | FileSystemRights.TakeOwnership;
            foreach (var who in new[] { user, new SecurityIdentifier(Engine.OwnerRightsSid) })
            {
                var rule = Assert.Single(rules, r => r.IdentityReference.Equals(who));
                Assert.Equal(AccessControlType.Allow, rule.AccessControlType);
                Assert.Equal((FileSystemRights)0, rule.FileSystemRights & forbidden);
                Assert.True(rule.FileSystemRights.HasFlag(FileSystemRights.ReadAndExecute) && rule.FileSystemRights.HasFlag(FileSystemRights.Delete));
            }
            foreach (var full in new[] { WellKnownSidType.LocalSystemSid, WellKnownSidType.BuiltinAdministratorsSid })
                Assert.Contains(rules, r => r.IdentityReference.Equals(new SecurityIdentifier(full, null)) && r.FileSystemRights == FileSystemRights.FullControl);
            Assert.Equal(4, rules.Length);
            Assert.Null(log.FilePath);

            // An elevated test run bypasses the entries as an administrator; the rest is about a normal account.
            if (!Engine.RunsElevated())
            {
                Assert.Throws<UnauthorizedAccessException>(() => File.WriteAllText(Path.Combine(folder, "progress.txt"), "planted"));
                Assert.Throws<UnauthorizedAccessException>(() => Directory.CreateDirectory(Path.Combine(folder, "planted")));
                // The owner cannot give itself write access back ("OWNER RIGHTS" takes the implicit right).
                var giveBack = new DirectorySecurity();
                giveBack.AddAccessRule(new FileSystemAccessRule(user, FileSystemRights.FullControl, AccessControlType.Allow));
                Assert.Throws<UnauthorizedAccessException>(() => new DirectoryInfo(folder).SetAccessControl(giveBack));
                using (var reader = new FileStream(locked.Name, FileMode.Open, FileAccess.Read, FileShare.Read)) Assert.Equal(bytes.Length, reader.Length);
            }
        }
        finally
        {
            locked.Dispose();
            Engine.RemoveFolder(folder, "engine-cleanup", log);
        }
        // Setup can still clean up after the engine.
        Assert.False(Directory.Exists(folder));
        Assert.Null(log.FilePath);
    }

    [Fact]
    public void Only_the_elevated_engine_gets_the_protected_folder_and_the_cancel_file_lies_outside_it()
    {
        // InstallAsync starts a real engine and is not run here: the order is checked in the source.
        var engine = File.ReadAllText(Path.Combine(RepositoryRoot(), "src", "EmberDeck.Setup", "Engine.cs"));
        Assert.Contains("if (options.AllUsers && !payload.TestBuild) ProtectFromUser(folder);", engine);
        Assert.Contains("if (options.AllUsers && !payload.TestBuild) start.Verb = \"runas\";", engine);
        Assert.True(engine.IndexOf("ProtectFromUser(folder);", StringComparison.Ordinal) < engine.IndexOf("RunEngineAsync(engine, folder", StringComparison.Ordinal));
        Assert.Contains("cancel.File = Path.Combine(signalFolder, \"cancel.txt\");", engine);
        Assert.DoesNotContain("Path.Combine(folder, \"cancel.txt\")", engine);
        Assert.Contains("RemoveFolder(signalFolder, \"cancel-cleanup\");", engine);
    }

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir != null && !File.Exists(Path.Combine(dir.FullName, "installer", "EmberDeck.iss"))) dir = dir.Parent;
        return dir?.FullName ?? throw new DirectoryNotFoundException("Repository nicht gefunden.");
    }
}

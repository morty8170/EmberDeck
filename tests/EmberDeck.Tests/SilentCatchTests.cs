using System.Text.RegularExpressions;

namespace EmberDeck.Tests;

/// <summary>Convention for catch blocks in the shipped C# code: a catch that drops an error without doing anything says
/// why in its body (a comment), and names the error types it expects instead of catching everything. Failures that
/// matter go to the log instead (Log.Error, Log.Warn; frequent, expected ones Log.Swallow, throttled). Checked with a
/// small lexer, so text in strings and comments never counts as code.</summary>
public sealed class SilentCatchTests
{
    private static IEnumerable<string> SourceFiles() =>
        Directory.EnumerateFiles(Path.Combine(Repository.Root, "src"), "*.cs", SearchOption.AllDirectories)
            .Select(file => Path.GetRelativePath(Repository.Root, file).Replace('\\', '/'))
            .Where(file => !file.Split('/').Any(part => part is "bin" or "obj" or "node_modules"));

    [Fact]
    public void Every_catch_that_drops_an_error_says_why_and_names_its_types()
    {
        var problems = new List<string>();
        var files = 0;
        foreach (var file in SourceFiles())
        {
            files++;
            var text = File.ReadAllText(Path.Combine(Repository.Root, file));
            if (!CatchScanner.Balanced(text)) { problems.Add($"{file}: the scanner lost track of strings or comments"); continue; }
            foreach (var found in CatchScanner.Find(text))
            {
                if (found.Silent) problems.Add($"{file}:{found.Line}: empty catch without a reason (comment) or a log call");
                else if (found.Broad) problems.Add($"{file}:{found.Line}: drops every error; name the expected types or add a filter");
            }
        }
        Assert.True(files > 50, $"Only {files} source files found.");
        Assert.True(problems.Count == 0, string.Join(Environment.NewLine, problems));
    }

    [Fact]
    public void The_host_window_and_its_partial_files_are_checked_too()
    {
        var checkedFiles = SourceFiles().ToHashSet();
        var window = Directory.EnumerateFiles(Path.Combine(Repository.Root, "src", "EmberDeck"), "MainWindow*.cs")
            .Select(file => Path.GetRelativePath(Repository.Root, file).Replace('\\', '/'))
            .ToArray();
        Assert.Contains("src/EmberDeck/MainWindow.xaml.cs", window);
        Assert.True(window.Length > 1, "MainWindow is expected to be split into partial files.");
        Assert.All(window, file => Assert.Contains(file, checkedFiles));
    }

    [Fact]
    public void The_scanner_sees_through_strings_and_comments()
    {
        const string sample = """""
            class A
            {
                void B()
                {
                    try { X(); } catch (IOException) { }
                    try { X(); } catch (IOException) { /* gone: fine */ }
                    try { X(); } catch (Exception ex) when (ex is IOException) {
                        // explained on its own line
                    }
                    try { X(); } catch { }
                    try { X(); } catch (Exception) { /* swallows everything */ }
                    try { X(); } catch (Exception ex) when (ex is not OutOfMemoryException) { /* filtered */ }
                    try { X(); } catch (JsonException ex) { Log.Swallow("area", ex); }
                    var text = "try { } catch { }";
                    var verbatim = @"catch ("" { }";
                    var held = $"{(ok ? "catch { }" : "x")} {{ catch {{ }} }}";
                    var raw = """"catch { } """ still raw"""";
                    var quote = '"'; var brace = '{';
                    // catch { } in a comment
                    /* catch (IOException) { } */
                }
            }
            """"";
        Assert.True(CatchScanner.Balanced(sample));
        var found = CatchScanner.Find(sample).ToArray();
        // Line 13 handles the error (a log call) and is not listed; nothing in strings or comments is.
        Assert.Equal([5, 6, 7, 10, 11, 12], found.Select(f => f.Line));
        Assert.Equal([true, false, false, true, false, false], found.Select(f => f.Silent));
        Assert.Equal([false, false, false, true, true, false], found.Select(f => f.Broad));
    }
}

/// <summary>Finds catch blocks whose body holds no statement: silent (not even a comment) or broad (no type, plain
/// Exception, no filter).</summary>
internal static class CatchScanner
{
    internal sealed record Catch(int Line, bool Silent, bool Broad);

    /// <summary>The code with comments and the contents of string and character literals replaced by spaces (same length,
    /// line breaks kept). Interpolation holes are read as code up to their closing brace.</summary>
    internal static string Mask(string src)
    {
        var mask = src.ToCharArray();
        var i = 0;
        void Blank(int from, int to) { for (var k = from; k < Math.Min(to, mask.Length); k++) if (mask[k] is not ('\n' or '\r')) mask[k] = ' '; }
        char At(int index) => index < src.Length ? src[index] : '\0';
        void Code(bool stopAtBrace)
        {
            var depth = 0;
            while (i < src.Length)
            {
                var c = src[i];
                if (c == '/' && At(i + 1) == '/') { var s = i; while (i < src.Length && src[i] != '\n') i++; Blank(s, i); continue; }
                if (c == '/' && At(i + 1) == '*') { var s = i; var e = src.IndexOf("*/", i + 2, StringComparison.Ordinal); i = e < 0 ? src.Length : e + 2; Blank(s, i); continue; }
                if (c == '\'')
                {
                    var s = i; i++;
                    if (At(i) == '\\') i += 2; else i++;
                    while (i < src.Length && src[i] != '\'' && src[i] != '\n') i++;
                    i++; Blank(s, i); continue;
                }
                var j = i; var dollars = 0; var verbatim = false;
                while (At(j) is '$' or '@') { if (src[j] == '$') dollars++; else verbatim = true; j++; }
                if (At(j) == '"')
                {
                    var s = i; i = j;
                    if (At(i + 1) == '"' && At(i + 2) == '"')
                    {
                        var quotes = 0; while (At(i + quotes) == '"') quotes++;
                        var e = src.IndexOf(new string('"', quotes), i + quotes, StringComparison.Ordinal);
                        i = e < 0 ? src.Length : e + quotes; Blank(s, i); continue;
                    }
                    i++;
                    while (i < src.Length)
                    {
                        var ch = src[i];
                        if (verbatim && ch == '"' && At(i + 1) == '"') { i += 2; continue; }
                        if (!verbatim && ch == '\\') { i += 2; continue; }
                        if (ch == '"') { i++; break; }
                        if (!verbatim && ch == '\n') break;
                        if (dollars > 0 && ch == '{')
                        {
                            if (At(i + 1) == '{') { i += 2; continue; }
                            i++; Code(stopAtBrace: true);
                            continue;
                        }
                        i++;
                    }
                    Blank(s, i);
                    continue;
                }
                if (c == '{') depth++;
                else if (c == '}') { if (stopAtBrace && depth == 0) { i++; return; } depth--; }
                i++;
            }
        }
        Code(stopAtBrace: false);
        return new string(mask);
    }

    /// <summary>Braces and parentheses outside strings and comments match: the lexer kept track of the file.</summary>
    internal static bool Balanced(string src)
    {
        var mask = Mask(src);
        return mask.Count(c => c == '{') == mask.Count(c => c == '}') && mask.Count(c => c == '(') == mask.Count(c => c == ')');
    }

    internal static IEnumerable<Catch> Find(string src)
    {
        var mask = Mask(src);
        foreach (Match match in Regex.Matches(mask, @"\bcatch\b"))
        {
            var i = match.Index + 5;
            void SkipSpace() { while (i < mask.Length && char.IsWhiteSpace(mask[i])) i++; }
            SkipSpace();
            var declaration = ""; var filtered = false;
            if (i < mask.Length && mask[i] == '(')
            {
                var close = Close(mask, i, '(', ')'); if (close < 0) continue;
                declaration = src[(i + 1)..close].Trim(); i = close + 1; SkipSpace();
            }
            if (i + 4 <= mask.Length && string.CompareOrdinal(mask, i, "when", 0, 4) == 0 && (i + 4 == mask.Length || !char.IsLetterOrDigit(mask[i + 4])))
            {
                i += 4; SkipSpace();
                if (i >= mask.Length || mask[i] != '(') continue;
                var close = Close(mask, i, '(', ')'); if (close < 0) continue;
                filtered = true; i = close + 1; SkipSpace();
            }
            if (i >= mask.Length || mask[i] != '{') continue;
            var end = Close(mask, i, '{', '}');
            if (end < 0 || !string.IsNullOrWhiteSpace(mask[(i + 1)..end])) continue;
            var line = 1 + src.AsSpan(0, match.Index).Count('\n');
            var broad = !filtered && (declaration.Length == 0 || Regex.IsMatch(declaration, @"^(System\.)?Exception(\s+\w+)?$"));
            yield return new Catch(line, string.IsNullOrWhiteSpace(src[(i + 1)..end]), broad);
        }
    }

    private static int Close(string mask, int open, char opening, char closing)
    {
        var depth = 0;
        for (var i = open; i < mask.Length; i++)
        {
            if (mask[i] == opening) depth++;
            else if (mask[i] == closing && --depth == 0) return i;
        }
        return -1;
    }
}

// Errors the interface drops on purpose say why: an empty catch clause carries a comment in its body, and a promise
// handler that discards the error (.catch(() => undefined)) has a comment on its line or the line above. Everything
// else reaches the user (toast, the widget's own error line) or the host's log ("ui.error").
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const emptyClause = /\bcatch\s*(\([^)]*\))?\s*\{\s*\}/g;
const discardingHandler = /\.catch\(\s*(?:\(\s*\w*\s*\)|\w+)\s*=>\s*(?:undefined|void 0|\{\s*\})\s*\)/g;
const hasComment = (line: string | undefined) => /(^|\s)\/\/|\/\*/.test(line ?? "");

/** Places in `source` that drop an error without saying why, as 1-based line numbers. */
function silentCatches(source: string): number[] {
  const lines = source.split("\n");
  const lineOf = (index: number | undefined) => source.slice(0, index ?? 0).split("\n").length;
  const found: number[] = [];
  for (const match of source.matchAll(emptyClause)) found.push(lineOf(match.index));
  for (const match of source.matchAll(discardingHandler)) {
    const line = lineOf(match.index);
    if (!hasComment(lines[line - 1]) && !hasComment(lines[line - 2])) found.push(line);
  }
  return found.sort((a, b) => a - b);
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "test" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

describe("silent error handling in the interface", () => {
  it("finds empty catch clauses and unexplained discarding handlers, not explained ones", () => {
    const sample = [
      "try { a(); } catch { }",
      "try { a(); } catch { /* storage unavailable */ }",
      "try {",
      "  a();",
      "} catch (error) {",
      "}",
      "void call(\"x\").catch(() => undefined);",
      "// the host logs a failed command itself",
      "void call(\"y\").catch(() => undefined);",
      "void call(\"z\").catch(() => {}); // nothing to show",
      "",
      "void call(\"w\").catch((_) => void 0);",
      "void load().catch(() => null);",
      "void load().catch((error) => toast(error));",
    ].join("\n");
    // Line 9 is explained by the line above it, line 10 on its own line; line 12's blank line above explains nothing.
    expect(silentCatches(sample)).toEqual([1, 5, 7, 12]);
  });

  it("every dropped error in src says why", () => {
    const root = __dirname;
    const files = sources(root);
    expect(files.length).toBeGreaterThan(100);
    const problems = files.flatMap((file) => silentCatches(readFileSync(file, "utf8")).map((line) => `${relative(root, file)}:${line}`));
    expect(problems).toEqual([]);
  });
});

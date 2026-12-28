// The scripts of the phone page as the build delivers them (vite.config.ts): what an engine must be able to read before
// any of it runs. One expression it cannot read, and the whole file does not start (the page then showed E-LOAD-FAILED on
// iPadOS 15). public/assets/boot.js asks for exactly that beforehand and says E-BROWSER-OLD; this test fails when the
// build gets a newer kind of regular expression or a static block in a class (the build's target allows it, Safari reads it
// from 16.4 on), which boot.js does not ask for. New methods do not stop the file from being read and are not looked at.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { build, parseSync, type Rolldown } from "vite";
import { beforeAll, describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const boot = readFileSync(join(root, "public", "assets", "boot.js"), "utf8");
interface Found { pattern: string; flags: string; file: string }
const expressions: Found[] = [], staticBlocks: string[] = [];

beforeAll(async () => {
  const result = await build({ root, configFile: join(root, "vite.config.ts"), logLevel: "silent", build: { write: false } }) as Rolldown.RolldownOutput;
  for (const chunk of result.output) {
    if (chunk.type !== "chunk") continue;
    const walk = (node: unknown): void => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== "object") return;
      const n = node as Record<string, unknown> & { type?: string; regex?: { pattern: string; flags: string } };
      if (n.type === "Literal" && n.regex) expressions.push({ ...n.regex, file: chunk.fileName });
      if (n.type === "StaticBlock") staticBlocks.push(chunk.fileName);
      Object.values(n).forEach(walk);
    };
    walk(parseSync(chunk.fileName, chunk.code).program);
  }
}, 120_000);

describe("built scripts", () => {
  it("use lookbehind, and boot.js asks for it before they load", () => {
    expect(expressions.length).toBeGreaterThan(100); // the build was really read
    const lookbehind = expressions.filter((e) => /\(\?<[=!]/.test(e.pattern));
    // None left? Then boot.js turns browsers away that could start: drop its check with this one.
    expect(lookbehind).not.toEqual([]);
    expect(boot).toMatch(/new RegExp\("\(\?<=/);
  });
  it("use no expression newer than that (Safari 16.4), which boot.js would not notice", () => {
    // Flag v (Safari 17), modifiers such as (?i:…) (Safari 18.4).
    expect(expressions.filter((e) => e.flags.includes("v") || /\(\?[ims-]+:/.test(e.pattern))).toEqual([]);
  });
  it("have no static blocks in classes, which boot.js does not ask for", () => {
    expect(staticBlocks).toEqual([]);
  });
});

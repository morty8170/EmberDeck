import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const sources = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return name === "locales" ? [] : sources(path);
  return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});

describe("live data subscriptions", () => {
  it("no component reads the catch-all useDeck(), which renders on every host update", () => {
    const users = sources(__dirname)
      .filter((file) => !file.endsWith("DeckContext.tsx") && /\buseDeck\s*\(/.test(readFileSync(file, "utf8")))
      .map((file) => relative(__dirname, file));
    expect(users).toEqual([]);
  });
});

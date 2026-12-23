// The release notes (whatsNew.ts): what they say of the Christmas theme is only shown while that theme is there (1 December to
// 6 January, themePacks.ts), so nobody who updates later reads of something they cannot find. The lists themselves stay complete:
// the release notes on GitHub are made from the German one (scripts/release/Prepare-Release.ps1 reads it from the file).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setLanguage } from "../i18n";
import { releaseFor, releases } from "./whatsNew";

afterEach(() => { setLanguage("de"); vi.useRealTimers(); });
const release = () => releaseFor("0.35.0")!;
const about = /Weihnacht|Christmas/;

describe("what's new about the Christmas theme", () => {
  it.each([["de", "Es bleibt bis zum 6. Januar.", "vom 1. Dezember bis zum 6. Januar"], ["en", "It stays until 6 January.", "from 1 December to 6 January"]] as const)(
    "is there until 6 January and says so, and not a moment longer (%s)", (language, until, season) => {
      setLanguage(language);
      vi.setSystemTime(new Date(2027, 0, 6, 23, 59, 59));
      const items = release().items, { added, ...rest } = release().sections!;
      expect(items.filter((text) => about.test(text))).toEqual([expect.stringContaining(until)]);
      expect(added!.filter((text) => about.test(text))).toEqual([expect.stringContaining(season)]);
      vi.setSystemTime(new Date(2027, 0, 7));
      expect(release().items).toEqual(items.filter((text) => !about.test(text)));
      expect(release().sections).toEqual({ ...rest, added: added!.filter((text) => !about.test(text)) });
      // Nothing else went, and it is back with the theme.
      expect([release().items.length, release().sections!.added!.length]).toEqual([items.length - 1, added!.length - 1]);
      vi.setSystemTime(new Date(2027, 11, 1));
      expect(release().items).toEqual(items);
    });

  it("is the only thing that depends on the date", () => {
    vi.setSystemTime(new Date(2027, 6, 15));
    for (const language of ["de", "en"] as const) {
      setLanguage(language);
      for (const { version, details, ...lists } of releases) {
        if (version === "0.35.0") continue;
        expect(releaseFor(version)!.items, version).toEqual(lists[language]);
        expect(releaseFor(version)!.sections, version).toEqual(details?.[language]);
      }
    }
  });

  it("stays in the German list the release script reads from this file, with nothing else in quotes", () => {
    const read = (file: string) => readFileSync(join(__dirname, file), "utf8");
    // The script's own patterns (Write-ReleaseNotes), so a change there or here shows.
    const script = read("../../../../scripts/release/Prepare-Release.ps1");
    expect(script).toContain("`\",\\s*\\[(.*?)\\],\\s*\\[\")");
    expect(script).toContain("'\"((?:[^\"\\\\]|\\\\.)*)\"'");
    const entry = /release\("0\.35\.0",\s*\[(.*?)\],\s*\[/s.exec(read("whatsNew.ts"))![1];
    const texts = [...entry.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1]);
    vi.setSystemTime(new Date(2027, 6, 15));
    expect(texts).toEqual(release().de);
    expect(texts.filter((text) => about.test(text))).toHaveLength(1);
  });
});

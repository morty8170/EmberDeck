// "Local" means the same in the interface and in the host: imported feeds are marked for confirmation by looksLocalFeed
// exactly when the host's SafeHttp.LooksLocal would fetch them with its home network client. Both sides check the same
// table (tests/EmberDeck.Tests/local-addresses.json, also read by LocalAddressTests), and the suffix lists must match.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { localSuffixes, looksLocalFeed, markImportedFeeds, type NewsFeed } from "./featureConfig";

const root = join(__dirname, "../../..");
const table = JSON.parse(readFileSync(join(root, "tests/EmberDeck.Tests/local-addresses.json"), "utf8")) as { local: string[]; public: string[] };

describe("home network addresses (one table for host and interface)", () => {
  it.each(table.local)("%s is local", (url) => expect(looksLocalFeed(url)).toBe(true));
  it.each(table.public)("%s is public", (url) => expect(looksLocalFeed(url)).toBe(false));

  it("uses the host's list of home network suffixes", () => {
    const host = readFileSync(join(root, "src/EmberDeck/Services/SafeHttp.cs"), "utf8");
    const list = /LocalSuffixes = \[([^\]]*)\]/.exec(host)?.[1] ?? "";
    expect([...list.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual(localSuffixes);
  });

  it("marks an imported feed in the FRITZ!Box network for confirmation", () => {
    const feeds: NewsFeed[] = [{ id: "a", url: "http://nas.fritz.box/feed.xml" }, { id: "b", url: "https://example.com/feed.xml" }];
    markImportedFeeds(feeds);
    expect(feeds.map((f) => !!f.confirm)).toEqual([true, false]);
  });
});

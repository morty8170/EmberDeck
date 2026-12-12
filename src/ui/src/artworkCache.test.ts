import { describe, expect, it } from "vitest";
import { ArtworkCache } from "./artworkCache";
import { validMedia } from "./themes";

describe("game artwork cache", () => {
  it("keeps pictures for the session, a miss only for ten minutes, and clears on request", () => {
    let now = 0;
    const cache = new ArtworkCache(10 * 60_000, () => now);
    cache.set("a", "data:image/jpeg;base64,x");
    cache.set("b", null);
    expect(cache.get("a")).toBe("data:image/jpeg;base64,x");
    expect(cache.has("b")).toBe(true);
    now += 10 * 60_000 + 1;
    expect(cache.has("b")).toBe(false); // a short outage does not hide the cover until the next start
    expect(cache.get("a")).toBe("data:image/jpeg;base64,x");
    const before = cache.generation;
    cache.clear();
    expect(cache.has("a")).toBe(false);
    expect(cache.generation).toBe(before + 1);
  });
});

describe("Wallpaper Engine own projects", () => {
  const item = (id: string, url: string) => ({ type: "wallpaper", id, kind: "web", url, name: "x" });
  it("accepts own projects only from their own host with a hashed id", () => {
    expect(validMedia(item("p-0123456789abcdef", "https://myprojects.emberdeck.local/My%20Wallpaper/index.html"))).toBe(true);
    expect(validMedia(item("123", "https://wallpaper.emberdeck.local/123/index.html"))).toBe(true);
    expect(validMedia(item("p-0123456789abcdef", "https://wallpaper.emberdeck.local/123/index.html"))).toBe(false);
    expect(validMedia(item("123", "https://myprojects.emberdeck.local/x/index.html"))).toBe(false);
    expect(validMedia(item("p-../x", "https://myprojects.emberdeck.local/x/index.html"))).toBe(false);
    expect(validMedia(item("p-0123456789abcdef", "https://evil.example.com/index.html"))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import {
  batteryBand, bytes, formatSelection, handAngles, moveItem, orderPictures, parseNote, photoFailureLimit, pictureRetryMs, progressOf, withImages, feedAddress, repoFromInput, expiredMarketMarkers, seriesChange, sparkline, toggleNoteCheck,
  looksLocalFeed, usedPercent, validFeatureConfig, validFeedUrl, validRepo, validTimeZone, zonedParts, zoneOffset,
} from "./featureConfig";

describe("home network feeds (same rule as the host's SafeHttp.LooksLocal)", () => {
  it("counts names without a dot, home suffixes and non-public IPs as local", () => {
    for (const url of ["http://router/rss", "http://localhost:8080/", "http://nas.local/feed", "http://box.lan/", "http://a.home.arpa/",
      "http://svc.internal/", "http://pc.localdomain./", "http://10.0.0.5/", "http://172.20.1.1/", "http://192.168.178.1/", "http://127.0.0.1/",
      "http://169.254.1.1/", "http://100.64.0.1/", "http://2130706433/", "http://[::1]/", "http://[fe80::1]/", "http://[fd00::1]/",
      "http://[::ffff:192.168.1.1]/", "http://[2001:db8::1]/", "not a url"]) expect(looksLocalFeed(url), url).toBe(true);
  });
  it("leaves public addresses alone", () => {
    for (const url of ["https://example.com/feed.xml", "http://feeds.example.org/rss","http://172.32.0.1/", "http://[2606:4700::1111]/"])
      expect(looksLocalFeed(url), url).toBe(false);
  });
});
import { defaultProfile, newWidget, validateProfile, widgetCatalog } from "./profile";
import type { Widget, WidgetKind } from "./types";

const kinds: WidgetKind[] = ["notes", "checklist", "photos", "storage", "batteries", "powerplan", "news", "markets", "github", "friends", "hdr", "capture", "phone"];

describe("picture frame errors", () => {
  it("stops once every picture failed in a row (at most five) and tries again after five minutes", () => {
    expect(photoFailureLimit(3)).toBe(3);
    // A single unreadable picture stops at once (nothing to skip to); an empty list never loops.
    expect(photoFailureLimit(1)).toBe(1);
    expect(photoFailureLimit(0)).toBe(1);
    expect(pictureRetryMs).toBe(300_000);
  });
});

describe("price alert markers", () => {
  it("removes only markers older than seven days", () => {
    const keys = ["market-stock-AAPL-above-2026-12-01", "market-crypto-bitcoin-below-2026-12-10", "emberdeck-news-read-x", "market-stock-SAP:XETR-above-2026-11-20"];
    expect(expiredMarketMarkers(keys, new Date("2026-12-12T10:00:00Z"))).toEqual(["market-stock-AAPL-above-2026-12-01", "market-stock-SAP:XETR-above-2026-11-20"]);
  });
});

describe("pasted addresses", () => {
  it("completes feed addresses whose host starts with http", () => {
    expect(feedAddress("httpbin.org/rss")).toBe("https://httpbin.org/rss");
    expect(feedAddress(" http://example.com/feed ")).toBe("http://example.com/feed");
  });
  it("takes owner/name from GitHub links in every common form", () => {
    for (const input of ["github.com/octo/demo", "www.github.com/octo/demo/", "https://github.com/octo/demo/releases/tag/v1", "octo/demo.git", "https://github.com/octo/demo?tab=readme"])
      expect(repoFromInput(input)).toBe("octo/demo");
  });
});

describe("news pictures after the headlines", () => {
  it("fills only the pending items the host answered", () => {
    const items = [{ id: "a", imagePending: true }, { id: "b", imagePending: true }, { id: "c", image: "data:x" }];
    const next = withImages(items, { a: "data:a", b: null });
    expect(next).toEqual([{ id: "a", image: "data:a", imagePending: false }, { id: "b", image: null, imagePending: false }, { id: "c", image: "data:x" }]);
    expect(withImages(items, {})[0]).toEqual({ id: "a", imagePending: true });
  });
});

describe("new widget kinds", () => {
  it("are in the catalog with sizes that fit the raster", () => {
    for (const kind of kinds) {
      const spec = widgetCatalog[kind];
      expect(spec, kind).toBeTruthy();
      expect(spec.minW).toBeLessThanOrEqual(spec.w);
      expect(spec.minH).toBeLessThanOrEqual(spec.h);
      expect(spec.w).toBeLessThanOrEqual(12);
      expect(spec.h).toBeLessThanOrEqual(6);
    }
  });
  it("load in a profile with their settings and survive export and import (JSON round trip)", () => {
    const p = defaultProfile();
    const page = p.layouts.standard[0];
    page.widgets = [
      { ...newWidget("notes", 0, 0), config: { notes: [{ id: "a", title: "Einkauf", text: "- [ ] Brot\n**fett**", updated: 1 }], noteSize: "l", notePaper: true } },
      { ...newWidget("checklist", 4, 0), config: { lists: [{ id: "l", title: "Heute", items: [{ id: "i", text: "Gießen", done: true }] }], showDone: false } },
      { ...newWidget("photos", 8, 0), config: { photoSource: { id: "0123456789abcdef", name: "Urlaub", kind: "folder" }, photoSeconds: 20, photoOrder: "date", photoTransition: "slide", photoFit: "contain", photoRound: false, photoInfo: true } },
      { ...newWidget("storage", 0, 3), config: { storageDrives: ["C:", "D:"], storageWarn: 85, storageDetails: ["type", "temp"] } },
      { ...newWidget("markets", 4, 3), config: { marketSymbols: [{ id: "m", kind: "crypto", symbol: "bitcoin", name: "Bitcoin", above: 100000 }], marketCurrency: "USD", marketRange: "30d" } },
      { ...newWidget("github", 8, 3), config: { githubRepos: ["morty8170/EmberDeck"], githubShow: ["stars", "actions"], githubRefresh: 30 } },
    ];
    const roundTrip = validateProfile(JSON.parse(JSON.stringify(validateProfile(p))));
    expect(roundTrip.layouts.standard[0].widgets.map((w) => w.kind)).toEqual(["notes", "checklist", "photos", "storage", "markets", "github"]);
    expect(roundTrip.layouts.standard[0].widgets[0].config.notes?.[0].text).toContain("Brot");
  });
  it("refuses broken or foreign settings instead of loading them", () => {
    const bad: [WidgetKind, Widget["config"]][] = [
      ["notes", { notes: [{ id: "a", title: "x".repeat(61), text: "" }] }],
      ["notes", { notes: [{ id: "a", title: "", text: "x".repeat(20_001) }] }],
      ["checklist", { lists: [{ id: "l", title: "", items: [{ id: "i", text: "a", done: "yes" as unknown as boolean }] }] }],
      ["photos", { photoSource: { id: "../../etc", name: "x", kind: "folder" } }],
      ["photos", { photoSeconds: 1 }],
      ["storage", { storageDrives: ["\\\\server\\share"] }],
      ["news", { newsFeeds: [{ id: "f", url: "javascript:alert(1)" }] }],
      ["news", { newsFeeds: [{ id: "f", url: "https://user:pass@example.com/feed" }] }], // trufflehog:ignore (artificial, must be refused)
      ["markets", { marketSymbols: [{ id: "m", kind: "stock", symbol: "<script>" }] }],
      ["github", { githubRepos: ["not a repo"] }],
      ["friends", { friendFavorites: ["123"] }],
      ["capture", { captureKeys: [] }],
      ["capture", { captureKeys: ["area", "area"] }],
      ["capture", { captureKeys: ["x".repeat(41)] }],
      ["clock", { timeZone: "Mars/Olympus" }],
      // A field of another kind (copied configuration) is refused.
      ["clock", { notes: [] }],
      ["notes", { clockStyle: "analog" }],
      ["photos", { captureKeys: ["area"] }],
      ["phone", { phoneShows: "both" as unknown as "files" }],
      ["photos", { phoneShows: "files" }],
    ];
    for (const [kind, config] of bad) expect(validFeatureConfig(kind, config), `${kind} ${JSON.stringify(config).slice(0, 60)}`).toBe(false);
    const p = defaultProfile();
    p.layouts.standard[0].widgets = [{ ...newWidget("news", 0, 0), config: { newsFeeds: [{ id: "f", url: "file:///C:/x" }] } }];
    expect(() => validateProfile(p)).toThrow();
  });
  it("accepts the clock and timer additions", () => {
    expect(validFeatureConfig("clock", { clockStyle: "analog", clockFace: "ring", clockNumbers: "all", clockHands: "bold", timeZone: "Asia/Tokyo", zoneLabel: "Tokio" })).toBe(true);
    expect(validFeatureConfig("timer", { timerMode: "sleep" })).toBe(true);
    expect(validFeatureConfig("timer", { timerMode: "nap" as "sleep" })).toBe(false);
  });
});

describe("address checks", () => {
  it("feeds: http(s) only, no credentials", () => {
    expect(validFeedUrl("https://example.com/feed.xml")).toBe(true);
    expect(validFeedUrl("http://homeassistant.local:8080/rss")).toBe(true);
    expect(validFeedUrl("ftp://example.com/feed")).toBe(false);
    expect(validFeedUrl("https://a:b@example.com")).toBe(false); // trufflehog:ignore (artificial, must be refused)
  });
  it("repositories and time zones", () => {
    expect(validRepo("morty8170/EmberDeck")).toBe(true);
    expect(validRepo("-bad/repo")).toBe(false);
    expect(validRepo("owner/repo.git")).toBe(false);
    expect(validTimeZone("Europe/Berlin")).toBe(true);
    expect(validTimeZone("Europe/Atlantis")).toBe(false);
  });
});

describe("clock maths", () => {
  it("places the hands", () => {
    expect(handAngles(3, 0, 0)).toEqual({ hour: 90, minute: 0, second: 0 });
    expect(handAngles(15, 30, 0).hour).toBe(105);
    expect(handAngles(0, 0, 30).second).toBe(180);
  });
  it("reads a time zone and its offset", () => {
    const date = new Date(Date.UTC(2026, 0, 15, 12, 0, 0));
    expect(zonedParts(date, "UTC")).toMatchObject({ h: 12, m: 0 });
    expect(zonedParts(date, "Asia/Kolkata")).toMatchObject({ h: 17, m: 30 });
    expect(zoneOffset(undefined, date)).toBe("");
  });
});

describe("notes", () => {
  it("parses the small formatting subset as text, never as HTML", () => {
    const lines = parseNote("# Titel\n- Punkt\n1. Erster\n- [x] Erledigt\n- [ ] Offen\n<b>kein html</b> und **fett**\n");
    expect(lines.map((l) => l.kind)).toEqual(["heading", "bullet", "number", "check", "check", "text", "blank"]);
    const text = lines[5];
    expect(text.kind === "text" && text.spans.find((s) => s.bold)?.text).toBe("fett");
    expect(text.kind === "text" && text.spans[0].text).toContain("<b>kein html</b>");
  });
  it("ticks the right line", () => {
    const text = "- [ ] a\n- [ ] b\nfrei\n- [x] c";
    expect(toggleNoteCheck(text, 1)).toBe("- [ ] a\n- [x] b\nfrei\n- [x] c");
    expect(toggleNoteCheck(text, 2)).toBe("- [ ] a\n- [ ] b\nfrei\n- [ ] c");
  });
  it("formats the selection and prefixes lines", () => {
    expect(formatSelection("hallo welt", 6, 10, "bold").text).toBe("hallo **welt**");
    expect(formatSelection("a\nb", 0, 3, "bullet").text).toBe("- a\n- b");
    expect(formatSelection("- a", 0, 3, "bullet").text).toBe("a");
    expect(formatSelection("x", 1, 1, "italic", "kursiv").text).toBe("x*kursiv*");
  });
});

describe("checklists, pictures, drives, batteries, prices", () => {
  it("moves and counts", () => {
    expect(moveItem([1, 2, 3], 0, 2)).toEqual([2, 3, 1]);
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3]);
    expect(progressOf([{ id: "a", text: "", done: true }, { id: "b", text: "", done: false }])).toEqual({ done: 1, total: 2 });
  });
  it("orders pictures", () => {
    const items = [{ url: "b", name: "Bild 10", date: 1 }, { url: "a", name: "Bild 2", date: 3 }, { url: "c", name: "Bild 1", date: 2 }];
    expect(orderPictures(items, "name").map((p) => p.name)).toEqual(["Bild 1", "Bild 2", "Bild 10"]);
    expect(orderPictures(items, "date").map((p) => p.url)).toEqual(["a", "c", "b"]);
    expect(orderPictures(items, "shuffle", 42).length).toBe(3);
    expect(orderPictures(items, "shuffle", 42)).toEqual(orderPictures(items, "shuffle", 42));
  });
  it("formats sizes and bands", () => {
    expect(bytes(512_000_000_000, "en")).toBe("512 GB");
    expect(bytes(1_800_000_000_000, "de")).toBe("1,8 TB");
    expect(bytes(null)).toBe("—");
    expect(usedPercent({ total: 1000, free: 250 })).toBe(75);
    expect(batteryBand(15)).toBe("low");
    expect(batteryBand(35)).toBe("mid");
    expect(batteryBand(80)).toBe("ok");
    expect(batteryBand(null)).toBe("unknown");
  });
  it("computes chart change and sparkline points", () => {
    expect(seriesChange([100, 110])).toEqual({ abs: 10, pct: 10 });
    expect(seriesChange([5])).toBeNull();
    expect(sparkline([1, 2, 3]).split(" ")).toHaveLength(3);
    expect(sparkline([1])).toBe("");
  });
});

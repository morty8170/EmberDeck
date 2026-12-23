// The answers the PC's window keeps for the still pictures of the studio: a fixed list of what widgets show anyway, the last
// answer of each command only, for the same question only, in memory only, and never on a phone page or in a preview.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keeping, keptReads, lastAnswer, onAnswer } from "./lastAnswers";
import { previewReads } from "./preview/previewHost";
import { setTransport, type HostRole } from "./transport";

const as = (role: HostRole) => setTransport({ kind: role === "panel" ? "webview" : "socket", send: () => undefined, onMessage: () => undefined, ready: () => true, onState: () => () => undefined }, role);
const ask = (method: string, args: unknown, answer: unknown) => { const resolve = vi.fn(); keeping(method, args, resolve)(answer); return resolve; };

// Every test is a day later: no answer of the one before is worth showing any more.
let day = 0;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2026, 5, ++day, 12)); as("panel"); });
afterEach(() => { vi.useRealTimers(); });

describe("the kept answers", () => {
  it("are those of a fixed list: what widgets show, no settings, no credentials, no approvals", () => {
    expect(Object.keys(keptReads).sort()).toEqual([
      "display.list", "feeds.images", "feeds.read", "games.library", "github.repos", "ha.events", "markets.quotes", "photos.list", "steam.friends", "weather.read", "windows.list",
    ]);
    // All of them are reads a device that may only look gets as well; the pictures of the news come with the news there.
    expect(Object.keys(keptReads).filter((method) => method !== "feeds.images" && !previewReads.has(method))).toEqual([]);
    for (const method of ["init", "settings.read", "integrations.status", "agents.requests", "spotify.read", "profile.save"]) {
      expect(ask(method, {}, { secret: 1 })).toHaveBeenCalledWith({ secret: 1 });
      expect(lastAnswer(method, {}), method).toBeUndefined();
    }
  });

  it("reach the caller unchanged, and count for the same question only", () => {
    const place = { name: "Musterstadt", latitude: 1, longitude: 2 }, answer = { data: 1 };
    expect(ask("weather.read", place, answer)).toHaveBeenCalledWith(answer);
    expect(lastAnswer("weather.read", { ...place })).toBe(answer);
    expect(lastAnswer("weather.read", { ...place, latitude: 3 })).toBeUndefined();
    // What the answer does not depend on makes no other question.
    ask("feeds.read", { feeds: [{ id: "a" }], refresh: 30, images: true, force: true }, "news");
    expect(lastAnswer("feeds.read", { feeds: [{ id: "a" }], refresh: 60, images: true, force: false })).toBe("news");
    expect(lastAnswer("feeds.read")).toBe("news");
  });

  it("are the last ones only, one per command", () => {
    ask("photos.list", { id: "one" }, "first");
    ask("photos.list", { id: "two" }, "second");
    expect(lastAnswer("photos.list", { id: "one" })).toBeUndefined();
    expect(lastAnswer("photos.list", { id: "two" })).toBe("second");
  });

  it("end after a while: open windows soon, a forecast after an hour", () => {
    ask("windows.list", {}, ["window"]);
    ask("weather.read", {}, "weather");
    vi.advanceTimersByTime(59_000);
    expect(lastAnswer("windows.list", {})).toEqual(["window"]);
    vi.advanceTimersByTime(2_000);
    expect(lastAnswer("windows.list", {})).toBeUndefined();
    expect(lastAnswer("weather.read", {})).toBe("weather");
    vi.advanceTimersByTime(3_600_000);
    expect(lastAnswer("weather.read", {})).toBeUndefined();
  });

  it("are kept in the PC's window only, never on a phone page or in a preview", () => {
    for (const role of ["remote", "preview"] as const) {
      as(role);
      const resolve = vi.fn();
      // The same function comes back: nothing stands between the answer and who asked.
      expect(keeping("weather.read", {}, resolve)).toBe(resolve);
      expect(ask("weather.read", {}, role)).toHaveBeenCalledWith(role);
      expect(lastAnswer("weather.read", {})).toBeUndefined();
    }
  });

  it("are never written anywhere", () => {
    const store = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn(), key: vi.fn(), length: 0 };
    vi.stubGlobal("localStorage", store);
    vi.stubGlobal("sessionStorage", store);
    ask("ha.events", { days: 7 }, { events: [] });
    lastAnswer("ha.events", { days: 7 });
    expect(store.setItem).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("tell one listener of every new answer, after it is there", () => {
    const heard: unknown[] = [], stop = onAnswer((method) => heard.push([method, lastAnswer(method)]));
    ask("ha.events", { days: 7 }, "dates");
    ask("audio.set", {}, true);
    expect(heard).toEqual([["ha.events", "dates"]]);
    stop();
    ask("ha.events", { days: 7 }, "more");
    expect(heard).toHaveLength(1);
  });
});

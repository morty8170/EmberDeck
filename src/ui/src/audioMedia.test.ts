import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { barLevels } from "./bars";
import { appGroups, micMuteCalls, microphones } from "./mixer";
import { startPolling } from "./polling";
import type { AudioDevice } from "./types";

const device = (id: string, extra: Partial<AudioDevice> = {}): AudioDevice =>
  ({ id, name: `Mikrofon (${id})`, flow: "Capture", volume: 0.5, mute: false, active: false, ...extra });

describe("mic mute covers the default and the call microphone", () => {
  it("is muted only when both are muted", () => {
    const studio = device("studio", { active: true, mute: true });
    const headset = device("headset", { communications: true, mute: false });
    // Windows uses the headset for Discord/Teams: muting only the studio mic must not read as "muted".
    expect(microphones([studio, headset])).toEqual({ devices: [studio, headset], muted: false });
    expect(micMuteCalls([studio, headset], true)).toEqual([{ deviceId: "headset", mute: true }]);
    expect(microphones([studio, { ...headset, mute: true }]).muted).toBe(true);
    expect(micMuteCalls([studio, { ...headset, mute: true }], false)).toEqual([{ deviceId: "studio", mute: false }, { deviceId: "headset", mute: false }]);
  });
  it("treats one device in both roles as one microphone", () => {
    const both = device("usb", { active: true, communications: true });
    expect(microphones([both, device("other")]).devices).toEqual([both]);
    expect(microphones([]).muted).toBe(false);
    expect(microphones([{ ...both, flow: "Render" }]).devices).toEqual([]);
  });
});

describe("mixer groups apps per output device", () => {
  it("keeps an app routed to the headset apart from the same app on the speakers", () => {
    const groups = appGroups([
      { id: "a", name: "Discord", deviceId: "speakers" }, { id: "b", name: "discord", deviceId: "speakers" },
      { id: "c", name: "Discord", deviceId: "headset" }, { id: "d", name: "Spotify", deviceId: "speakers" },
    ]);
    expect(groups.map((g) => g.map((s) => s.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  });
});

describe("polling rests while the deck is hidden", () => {
  afterEach(() => vi.useRealTimers());
  const page = () => {
    const listeners = new Set<() => void>();
    return {
      hidden: false,
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
      set(hidden: boolean) { this.hidden = hidden; listeners.forEach((fn) => fn()); },
      listeners,
    };
  };
  it("loads now, then on its interval, nothing while hidden and once right away when visible again", () => {
    vi.useFakeTimers();
    const doc = page(); const load = vi.fn();
    const stop = startPolling(load, 1000, doc as unknown as Document);
    expect(load).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    expect(load).toHaveBeenCalledTimes(3);
    doc.set(true);
    vi.advanceTimersByTime(60_000);
    expect(load).toHaveBeenCalledTimes(3);
    doc.set(false);
    expect(load).toHaveBeenCalledTimes(4);
    vi.advanceTimersByTime(1000);
    expect(load).toHaveBeenCalledTimes(5);
    stop();
    vi.advanceTimersByTime(5000);
    expect(load).toHaveBeenCalledTimes(5);
    expect(doc.listeners.size).toBe(0);
  });
  it("starts without a request while hidden", () => {
    vi.useFakeTimers();
    const doc = page(); doc.hidden = true; const load = vi.fn();
    startPolling(load, 1000, doc as unknown as Document);
    vi.advanceTimersByTime(5000);
    expect(load).not.toHaveBeenCalled();
  });
  it("is used by the regular reloads of Spotify, news, prices, GitHub, calendar, windows and Steam", () => {
    for (const file of ["Spotify.tsx", "InfoWidgets.tsx", "extraWidgets.tsx", "GitHubWidget.tsx", "SteamFriends.tsx"])
      expect(readFileSync(join(__dirname, file), "utf8"), file).toContain("startPolling(");
  });
});

describe("Spotify heart and visualizer", () => {
  const source = (file: string) => readFileSync(join(__dirname, file), "utf8");
  it("asks for the player quietly (no error toast every 30 s)", () => {
    const spotify = source("Spotify.tsx");
    const heart = spotify.slice(spotify.indexOf("export function SpotifyHeart"), spotify.indexOf("export function SpotifyNext"));
    // On a phone the arguments name the widget (spotifyArgs, widgetContext.ts); still `call`, never `run`.
    expect(heart).toMatch(/call(<[^>]*>)?\("spotify\.read", (spotifyArgs\(deviceArgs, )?\{ part: "player" \}\)?\)/);
    expect(heart).not.toMatch(/run(<[^>]*>)?\("spotify\.read"/);
  });
  it("reloads the library's player every 15 s quietly (no error toast while Spotify is down)", () => {
    const spotify = source("Spotify.tsx");
    const library = spotify.slice(spotify.indexOf("export function SpotifyLibrary"));
    const reads = [...library.matchAll(/run(<[^>]*>)?\("spotify\.read",[^\n]*/g)].map((m) => m[0]);
    expect(reads.length).toBeGreaterThan(0);
    for (const read of reads) expect(read).toContain("{ quiet: true }");
  });
  it("draws the bars without React state per band set", () => {
    const page = source("NowPlaying.tsx");
    expect(page).not.toContain("useSpectrum(");
    expect(page).not.toMatch(/useState<number\[\]>/);
    expect(page).toContain("requestAnimationFrame");
    expect(barLevels([], 4)).toEqual(["0.080", "0.080", "0.080", "0.080"]);
    const bands = Array.from({ length: 24 }, (_, i) => i / 23);
    expect(barLevels(bands, 4)[3]).toBe("1.000");
    expect(barLevels(bands, 24)).toHaveLength(24);
  });
});

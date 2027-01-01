// The volume of the player (Loudness.tsx): it sets the program that plays, as its column in the mixer does; without one it is the
// output's and says so; under a finger it stays what it was; a phone that may only look sends nothing. Invented programs.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, key, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { LinkState, RemoteLink } from "../remote/remoteLink";
import { RemoteLinkContext } from "../remote/useLink";
import type { AudioSession, Media, Snapshot } from "../types";
import { Loudness, OutputFader } from "./Loudness";

const out = { id: "out-1", name: "Speakers (Demo Audio)", flow: "Render", active: true, volume: .6, mute: false } as const;
const session = (id: string, name: string, more: Partial<AudioSession> = {}): AudioSession => ({ id, deviceId: "out-1", name, title: name === "spotify" ? "Spotify" : "Demo Browser", pid: 1, volume: .4, mute: false, playing: true, ...more });
const track: Media = { available: true, source: "Spotify.exe", title: "Slow Ember", playing: true, mixer: "spotify" };
const deck = (media: Media | undefined, sessions: AudioSession[]) => { fakeDeck.reset({ snapshot: { ...emptySnapshot, media, audio: { devices: [out], sessions, levels: true } } as unknown as Snapshot }); };
const now = (media: Media | undefined, sessions: AudioSession[]) => act(async () => { fakeDeck.actions.patchSnapshot({ media, audio: { devices: [out], sessions, levels: true } } as unknown as Partial<Snapshot>); });
const row = () => render(<div className="app"><Loudness output named onOpen={() => () => undefined} /></div>);
const sets = () => fakeDeck.actions.run.mock.calls.filter(([method]) => method === "audio.set").map(([, args]) => args);
const name = () => document.querySelector(".mp-fader .level-bar")?.getAttribute("aria-label");
const looksOnly: RemoteLink = { transport: null as unknown as RemoteLink["transport"], get: () => lookingState, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
const lookingState = { role: "remote", state: "open", paired: true, tier: "view", scopes: ["media"] } as unknown as LinkState;
const finger = (type: string, x = 100) => act(async () => { (type === "pointerdown" ? document.querySelector(".mp-fader .fader")! : window).dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, button: 0, clientX: x, clientY: 20 })); });

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); asRole("panel"); });

describe("the volume of the player", () => {
  it("is that of its program in the mixer: one command for all of its sessions, each in proportion", async () => {
    deck(track, [session("a", "spotify", { volume: .4, lead: true }), session("b", "spotify", { volume: .2 }), session("c", "browser")]);
    await row();
    const fader = getByRole("slider", "Spotify Lautstärke");
    expect(fader.getAttribute("aria-valuenow")).toBe("40");
    await key(fader, "PageUp");
    const { sessions } = sets().at(-1) as { sessions: { deviceId: string; sessionId: string; volume: number }[] };
    expect(sessions.map(({ deviceId, sessionId }) => [deviceId, sessionId])).toEqual([["out-1", "a"], ["out-1", "b"]]);
    expect(sessions[0]!.volume).toBeGreaterThan(.4);
    expect(sessions[1]!.volume / sessions[0]!.volume).toBeCloseTo(.5, 1);
    await click(getByRole("button", "Spotify stummschalten"));
    expect(sets().at(-1)).toEqual({ sessions: [{ deviceId: "out-1", sessionId: "a" }, { deviceId: "out-1", sessionId: "b" }], mute: true });
    expect(queryByRole("slider", "Lautstärke der Ausgabe")).toBeNull();
  });

  it("is the output's, and says so, without a session, with a player nobody knows, and while nothing plays", async () => {
    for (const [media, sessions] of [[track, [session("c", "browser")]], [{ ...track, mixer: undefined }, [session("a", "spotify")]], [undefined, [session("a", "spotify")]], [{ ...track, available: false }, [session("a", "spotify")]]] as const) {
      deck(media, [...sessions]);
      await row();
      await key(getByRole("slider", "Lautstärke der Ausgabe"), "ArrowUp");
      expect(sets().at(-1)).toEqual({ deviceId: "out-1", volume: expect.any(Number) });
      expect(document.querySelector(".mp-fader .fader-name")?.textContent).toBe("Ausgabe");
      cleanup();
    }
  });

  it("changes with the player that is shown", async () => {
    const both = [session("a", "spotify"), session("c", "browser")];
    deck(track, both);
    await row();
    await now({ ...track, source: "Demo.Browser", mixer: "browser" }, both);
    expect(name()).toBe("Demo Browser Lautstärke");
  });

  it("stays what it was under a finger and for a moment after, whatever happens meanwhile", async () => {
    deck(track, [session("a", "spotify"), session("c", "browser")]);
    await row();
    await finger("pointerdown");
    await now({ ...track, source: "Demo.Browser", mixer: "browser" }, [session("a", "spotify"), session("c", "browser")]);
    expect(name()).toBe("Spotify Lautstärke");
    // Its session ends, too: the fader stays and does nothing.
    await now(undefined, [session("c", "browser")]);
    expect(name()).toBe("Spotify Lautstärke");
    await finger("pointerup");
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(name()).toBe("Lautstärke der Ausgabe");
  });

  it("waits a moment for a program whose session closed between two titles, a muted one longer", async () => {
    for (const [mute, waits] of [[false, 2900], [true, 9900]] as const) {
      deck(track, [session("a", "spotify", { mute })]);
      await row();
      await now({ ...track, mixer: undefined }, []);
      await act(async () => { await vi.advanceTimersByTimeAsync(waits); });
      expect(name(), `${mute}`).toBe("Spotify Lautstärke");
      await act(async () => { await vi.advanceTimersByTimeAsync(300); });
      expect(name(), `${mute}`).toBe("Lautstärke der Ausgabe");
      // It is there again with the next title.
      await now(track, [session("a2", "spotify", { mute })]);
      expect(name()).toBe("Spotify Lautstärke");
      cleanup();
    }
  });

  it("only shows on a device without the right", async () => {
    asRole("remote");
    deck(track, [session("a", "spotify")]);
    await render(<RemoteLinkContext.Provider value={looksOnly}><div className="app"><Loudness output named onOpen={() => () => undefined} /><OutputFader out={out as never} /></div></RemoteLinkContext.Provider>);
    await key(getByRole("slider", "Spotify Lautstärke"), "ArrowUp");
    await key(getByRole("slider", "Lautstärke der Ausgabe"), "ArrowUp");
    expect(sets()).toEqual([]);
  });
});

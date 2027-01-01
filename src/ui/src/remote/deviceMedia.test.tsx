// The view "Medien" of a phone or tablet (DeviceMedia.tsx): the PC's player as one card for the host. The data area decides whether it is
// there, the tier what a tap may do: without the right a control is calm and a tap names the way, nothing is sent. Invented data.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), call: vi.fn(() => new Promise(() => undefined)) }));
import { call } from "../bridge";
import type { RemoteTierName } from "../commands";
import { forgetMusicApps } from "../musicApps";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { setSpotifyStatus } from "../Spotify";
import { allByRole, cleanup, click, getByRole, key, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import { asRole } from "../test/roles";
import type { Media, Snapshot } from "../types";
import { forgetPlace } from "../useSeek";
import { RefusalTextContext } from "../widgetContext";
import { DeviceModePage } from "./DeviceViews";
import type { LinkState, RemoteLink } from "./remoteLink";
import { scopeNames, type Scope } from "./scopes";
import { RemoteLinkContext } from "./useLink";

const media: Media = { available: true, source: "Demo.Browser", title: "Slow Ember", artist: "Demo Band", playing: true, position: 30, positionAt: 0, duration: 200, sessions: ["Demo.Browser", "Demo.Radio"], sessionNames: ["", "Sample Radio"],
  controls: { play: true, next: true, previous: true, seek: true, shuffle: true, repeat: true } };
const apps = [["podcast-box", "Podcast Box"], ["sample-radio", "Sample Radio"]].map(([id, name]) => ({ id, name, icon: null, running: false }));
const link = (tier: RemoteTierName, scopes: readonly Scope[]): RemoteLink => {
  const state = { role: "remote", state: "open", paired: true, pairing: false, compare: null, problem: null, scopes, tier, secure: false, name: "Demo-Pixel", lastConnected: null, everOpen: true, identify: null } as unknown as LinkState;
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
};
const way = (method: string) => `Weg für ${method}`;
const show = (tier: RemoteTierName, scopes: readonly Scope[] = scopeNames) => render(<RemoteLinkContext.Provider value={link(tier, scopes)}><RefusalTextContext.Provider value={way as never}>
  <div className="app"><DeviceModePage mode="media" /></div></RefusalTextContext.Provider></RemoteLinkContext.Provider>);
const sent = () => fakeDeck.actions.run.mock.calls.map(([method]) => method).filter((method) => method !== "media.apps");
const said = () => fakeDeck.actions.toast.mock.calls.map(([text]) => text);

beforeEach(() => {
  asRole("remote"); forgetMusicApps(); forgetPlace(); setSpotifyStatus(null); vi.mocked(call).mockClear();
  fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, media, audio: { devices: [{ id: "out-1", name: "Speakers (Demo Audio)", flow: "Render", active: true, volume: .6, mute: false }], sessions: [] } } as unknown as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : true);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(366); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(720);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); asRole("panel"); });

describe("the view „Medien“ of a device", () => {
  it("is not there without the data area: a word on where it is switched on, no control and no title", async () => {
    await show("launch", scopeNames.filter((scope) => scope !== "media"));
    expect(document.querySelector(".remote-placeholder")?.getAttribute("data-kind")).toBe("not-shared");
    expect(document.querySelector(".mp")).toBeNull();
    expect(document.body.textContent).not.toContain("Slow Ember");
  });

  it("only shows without „Bedienen“: calm controls, each tap names the way, nothing is sent", async () => {
    await show("view");
    expect(document.querySelector(".mp-keys")?.hasAttribute("data-calm")).toBe(true);
    for (const name of ["Nächster Titel", "5 Sekunden vor", "Shuffle umschalten"]) await click(getByRole("button", name));
    expect(getByRole("button", "Sleep-Timer").hasAttribute("data-calm")).toBe(true);
    await key(getByRole("slider", "Position im Titel"), "ArrowRight");
    await click(document.querySelector(".disc-cover")!);
    expect([sent(), said()]).toEqual([[], Array(5).fill(way("media.control"))]);
    await click(getByRole("button", "Sample Radio", getByRole("group", "Wiedergabequelle")));
    expect([sent(), said().at(-1)]).toEqual([[], way("media.source")]);
    await click(getByRole("button", "Sleep-Timer"));
    expect([sent(), said().at(-1), queryByRole("dialog")]).toEqual([[], way("sleep.start"), null]);
  });

  it("plays with „Bedienen“ and starts an app only with „Programme und Shortcuts starten“", async () => {
    await show("control");
    await click(getByRole("button", "Nächster Titel"));
    expect([sent(), said()]).toEqual([["media.control"], []]);
    const open = async () => { await click(getByRole("button", "Player und Apps")); await click(getByRole("button", "Podcast Box öffnen", getByRole("dialog", "Player und Apps"))); };
    await open();
    expect([sent(), said()]).toEqual([["media.control"], [way("media.launch")]]);
    cleanup();
    fakeDeck.actions.run.mockClear();
    await show("launch");
    await open();
    expect(sent()).toEqual(["media.launch"]);
    // Only a word that it worked: the device may switch those off.
    expect(fakeDeck.actions.worked).toHaveBeenCalledWith("Podcast Box wird gestartet …");
  });

  it("follows the PC's choice of the apps, offers no way to change it here, and never asks what the other players play", async () => {
    const profile = defaultProfile();
    profile.settings.musicAppsHidden = ["podcast-box"];
    fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, media: { ...media, sessions: undefined, sessionNames: undefined } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : true);
    await show("launch");
    await click(getByRole("button", "Player und Apps"));
    const names = allByRole("button", getByRole("dialog", "Player und Apps")).map(nameOf);
    expect(names).toContain("Sample Radio öffnen");
    expect(names).not.toContain("Podcast Box öffnen");
    expect(queryByRole("button", "Musik-Apps auswählen")).toBeNull();
    expect(vi.mocked(call).mock.calls.filter(([method]) => method === "media.players")).toEqual([]);
  });
});

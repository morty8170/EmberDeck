// The PC's media card and its window (happy-dom, no host): while nothing plays the card goes on with the last title and opens the
// installed music apps, less those the person took off; "⋯" opens the window with the choice of the player, the buttons for 5
// seconds and the apps; the card has those buttons only where they are switched on and the player lets one jump; the media
// page keeps a choice of its own. Invented data.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("../bridge", async (original) => ({ ...(await original<object>()), call: vi.fn(() => new Promise(() => undefined)) }));
import { MediaChoices } from "../dialogs/MusicAppsChoice";
import { MediaPage } from "../media/MediaPage";
import { forgetMusicApps } from "../musicApps";
import { defaultProfile, loadRepairedProfile, newWidget } from "../profile";
import { shareableProfile } from "../profileShare";
import { emptySnapshot } from "../snapshotStore";
import { allByRole, cleanup, click, getByRole, nameOf, queryByRole, render } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { Media, Profile, Snapshot, WidgetConfig } from "../types";
import { forgetPlace } from "../useSeek";
import { StillPreviewContext } from "../widgetContext";
import { MediaWidget } from "./Media";

const apps = [["demo-music", "Demo Music"], ["sample-radio", "Sample Radio"], ["podcast-box", "Podcast Box"]].map(([id, name]) => ({ id, name, icon: null, running: false }));
const film: Media = { available: true, source: "Demo.Browser", title: "Slow Ember", artist: "Demo Channel", playing: false, position: 30, positionAt: 0, duration: 200, sessions: ["Demo.Browser", "Demo.Radio"], sessionNames: ["", "Sample Radio"],
  controls: { play: true, next: true, previous: true, seek: true, shuffle: false, repeat: false } };
const last = { title: "Slow Ember", artist: "Demo Band", app: "demo-music", appName: "Demo Music" };
const more = "Mehr: Player wechseln, Musik-Apps öffnen";
const names = (scope?: ParentNode) => allByRole("button", scope).map(nameOf);
const sent = (method: string) => fakeDeck.actions.run.mock.calls.filter(([name]) => name === method).map(([, args]) => args);

function deck(snapshot: Partial<Snapshot>, { installed = apps, profile = defaultProfile() }: { installed?: typeof apps; profile?: Profile } = {}) {
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, ...snapshot } as Snapshot });
  fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? installed : true);
}
const card = (config: WidgetConfig = {}, onOpen?: () => void) => render(<div className="app"><MediaWidget widget={{ ...newWidget("media"), config }} size={{ width: 460, height: 236 }} onOpen={onOpen} /></div>);

beforeEach(() => { forgetMusicApps(); forgetPlace(); });
afterEach(cleanup);

describe("the PC's media card while nothing plays", () => {
  it("goes on with the last title and opens every installed music app", async () => {
    deck({ media: { available: false }, mediaLast: last });
    await card({ idleWeather: true });
    expect(document.querySelector(".media-idle-words")?.textContent).toBe("Keine WiedergabeZuletzt: Slow Ember · Demo Band");
    expect(names()).toEqual(["Weiterhören", "Demo Music öffnen", "Sample Radio öffnen", "Podcast Box öffnen"]);
    await click(getByRole("button", "Sample Radio öffnen"));
    expect(sent("media.launch")).toEqual([{ id: "sample-radio" }]);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Sample Radio wird gestartet …");
    // Its app may have to start first: the button says so, and a second tap meanwhile does nothing.
    fakeDeck.actions.run.mockImplementation((method: string) => method === "media.resume" ? new Promise(() => undefined) : Promise.resolve(true));
    await click(getByRole("button", "Weiterhören"));
    const busy = getByRole("button", "Demo Music startet …") as HTMLButtonElement;
    expect([busy.disabled, sent("media.resume").length]).toEqual([true, 1]);
  });

  it("keeps the apps it knows when the PC does not answer once", async () => {
    deck({ media: { available: false }, mediaLast: null });
    await card({ idleWeather: true });
    cleanup();
    fakeDeck.actions.run.mockImplementation(async () => undefined);
    await card({ idleWeather: true });
    expect(names()).toEqual(["Demo Music öffnen", "Sample Radio öffnen", "Podcast Box öffnen"]);
  });

  it("offers neither an app that was taken off nor to go on without a last title", async () => {
    deck({ media: { available: false }, mediaLast: null });
    await card({ idleWeather: true, musicAppsHidden: ["sample-radio"] });
    expect(names()).toEqual(["Demo Music öffnen", "Podcast Box öffnen"]);
  });

  it("shows a player's error beside the apps", async () => {
    deck({ media: { available: false }, mediaLast: last, mediaError: "Medienwiedergabe nicht verfügbar." });
    await card();
    expect(document.querySelector(".media-rest-error")?.textContent).toBe("Medienwiedergabe nicht verfügbar.");
    expect(queryByRole("button", "Demo Music öffnen")).not.toBeNull();
  });

  it("has the rest behind „⋯“ when a card has no place for every app", async () => {
    const open = vi.fn();
    deck({ media: { available: false }, mediaLast: last }, { installed: Array.from({ length: 9 }, (_, i) => ({ id: `app-${i}`, name: `App ${i}`, icon: null, running: false })) });
    await card({}, open);
    expect(names().filter((name) => /^App/.test(name)).length).toBe(5);
    await click(getByRole("button", more));
    expect(open).toHaveBeenCalledOnce();
  });

  it("stays the calm card with the weather's offer on a PC without a music app, and in the library's still picture, which asks for nothing", async () => {
    deck({ media: { available: false }, mediaLast: null }, { installed: [] });
    await card();
    expect(document.querySelector(".media-rest strong")?.textContent).toBe("Keine Wiedergabe");
    expect(names()).toEqual(["Wetterstandort wählen"]);
    cleanup();
    deck({ media: { available: false }, mediaLast: null });
    await render(<StillPreviewContext.Provider value><MediaWidget widget={newWidget("media")} size={{ width: 460, height: 236 }} /></StillPreviewContext.Provider>);
    expect(sent("media.apps")).toEqual([]);
    expect(names()).toEqual(["Wetterstandort wählen"]);
  });
});

describe("the buttons for 5 seconds on the PC's card", () => {
  const skips = () => names().filter((name) => /5 Sekunden/.test(name));

  it("stand beside play only where they are switched on and the player lets one jump", async () => {
    deck({ media: film });
    await card();
    expect(skips()).toEqual([]);
    cleanup();
    await card({ mediaSkip: true });
    expect(names().slice(0, 6)).toEqual([more, "Vorheriger Titel", "5 Sekunden zurück", "Abspielen", "5 Sekunden vor", "Nächster Titel"]);
    for (const over of [{ controls: { ...film.controls!, seek: false } }, { duration: 0 }]) {
      cleanup();
      deck({ media: { ...film, ...over } });
      await card({ mediaSkip: true });
      expect(skips()).toEqual([]);
    }
  });

  it("add up when tapped quickly, and stay inside the title", async () => {
    deck({ media: film });
    await card({ mediaSkip: true });
    for (let i = 0; i < 3; i++) await click(getByRole("button", "5 Sekunden vor"));
    for (let i = 0; i < 10; i++) await click(getByRole("button", "5 Sekunden zurück"));
    expect(sent("media.control").map((args) => (args as { position: number }).position)).toEqual([35, 40, 45, 40, 35, 30, 25, 20, 15, 10, 5, 0, 0]);
  });
});

describe("the place that was jumped to", () => {
  const forward = (scope?: ParentNode) => click(getByRole("button", "5 Sekunden vor", scope));
  const place = (scope: ParentNode = document) => /\d+:\d\d/.exec(scope.querySelector(".media-timeline, .mp-clock")?.textContent ?? "")?.[0];
  const sentTo = () => sent("media.control").map((args) => Math.round((args as { position: number }).position));
  const report = (over: Partial<Media>) => act(async () => { fakeDeck.actions.patchSnapshot({ media: { ...film, ...over } }); });
  /** What the player answers to a jump. */
  const answers = (answer: () => unknown) => fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : answer());
  const refused = "Der Player hat den Sprung nicht angenommen.";
  // Room for the timeline (happy-dom has no layout).
  beforeEach(() => { vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(620); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(360); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("is one for every card, whichever it was tapped on", async () => {
    deck({ media: film });
    await render(<div className="app">{["one", "two"].map((id) => <section key={id} id={id}>
      <MediaWidget widget={{ ...newWidget("media"), id, config: { mediaSkip: true } }} size={{ width: 460, height: 236 }} /></section>)}</div>);
    const [one, two] = ["one", "two"].map((id) => document.getElementById(id)!);
    await forward(one);
    expect([place(one), place(two)]).toEqual(["0:35", "0:35"]);
    await forward(two);
    expect([sentTo(), place(one), place(two)]).toEqual([[35, 40], "0:40", "0:40"]);
  });

  it("gives way to the player's own word once it was paused or played on", async () => {
    deck({ media: { ...film, playing: true, positionAt: Date.now() } });
    await card({ mediaSkip: true });
    await forward();
    await report({ playing: false, position: 37 });
    expect(place()).toBe("0:37");
    await report({ playing: true, position: 37, positionAt: Date.now() });
    expect(place()).toBe("0:37");
    await forward();
    expect(sentTo()).toEqual([35, 42]);
  });

  it("goes back with a word when the player refuses, once for several taps", async () => {
    deck({ media: film });
    const waiting: ((taken: boolean) => void)[] = [];
    answers(() => new Promise<boolean>((resolve) => waiting.push(resolve)));
    await card({ mediaSkip: true });
    for (let i = 0; i < 3; i++) await forward();
    expect(place()).toBe("0:45");
    await act(async () => { waiting.forEach((answer) => answer(false)); });
    expect([place(), fakeDeck.actions.toast.mock.calls]).toEqual(["0:30", [[refused]]]);
  });

  it("goes back without a second message when the jump failed: the error was said already", async () => {
    deck({ media: film });
    answers(() => undefined);
    await card({ mediaSkip: true });
    await forward();
    expect([place(), fakeDeck.actions.toast.mock.calls]).toEqual(["0:30", []]);
  });
});

describe("the weather side of the card", () => {
  const weather = () => { const profile = defaultProfile(); profile.settings.weather = { ...profile.settings.weather, enabled: true, latitude: 52.5, longitude: 13.4 }; return profile; };
  const side = () => document.querySelector(".media-weather") ? "weather" : document.querySelector(".media-panel") ? "player" : "idle";
  const now = (media: Media) => act(async () => { fakeDeck.actions.patchSnapshot({ media }); });

  it("comes back when the paused player that was turned to by hand is closed, and not when another one is chosen", async () => {
    deck({ media: film }, { profile: weather() });
    await card({ idleWeather: true });
    expect(side()).toBe("weather");
    await click(getByRole("button", "Mediensteuerung zeigen"));
    expect(side()).toBe("player");
    await now({ ...film, source: "Demo.Radio", title: "Second Ember" });
    expect(side()).toBe("player");
    await now({ available: false });
    expect(side()).toBe("weather");
    await now(film);
    expect(side()).toBe("weather");
  });
});

describe("a title without an artist", () => {
  it("names the player as the choice does, never by its id", async () => {
    deck({ media: { ...film, artist: "", source: "308046B0AF4A39CB", sessions: undefined } });
    await card();
    expect(document.querySelector(".media-title")?.textContent).toBe("Slow EmberBrowser");
    cleanup();
    await render(<div className="app"><MediaWidget expanded /></div>);
    expect([...document.querySelectorAll(".mp-words > :is(h2, p)")].slice(0, 2).map((line) => line.textContent)).toEqual(["Slow Ember", "Browser"]);
    expect(document.body.textContent).not.toContain("308046B0AF4A39CB");
  });
});

describe("the window „Mediensteuerung“", () => {
  const window = (hidden?: string[]) => render(<div className="app"><MediaWidget expanded hidden={hidden} /></div>);
  /** The apps to open (the sleep timer and the pencil stand beside them). */
  const opens = () => names().filter((name) => name === "Weiterhören" || / öffnen$/.test(name));
  // Its usual room (happy-dom has no layout).
  beforeEach(() => { vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(940); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(560); });
  afterEach(() => { vi.restoreAllMocks(); });

  it("opens from „⋯“ on the card", async () => {
    const open = vi.fn();
    deck({ media: film });
    await card({}, open);
    await click(getByRole("button", more));
    expect(open).toHaveBeenCalledOnce();
  });

  it("has the players to choose from, the buttons for 5 seconds and the other apps to open", async () => {
    deck({ media: film });
    await window();
    const players = getByRole("group", "Wiedergabequelle");
    expect(allByRole("button", players).map((b) => [nameOf(b), b.getAttribute("aria-pressed")])).toEqual([["Browser", "true"], ["Sample Radio", "false"]]);
    await click(getByRole("button", "Sample Radio", players));
    expect(sent("media.source")).toEqual([{ source: "Demo.Radio" }]);
    await click(getByRole("button", "5 Sekunden vor"));
    expect(sent("media.control")).toEqual([{ action: "seek", position: 35, source: film.source }]);
    // Sample Radio is among the players already.
    expect(names(document.querySelector('.mp-apps[aria-label="Andere App öffnen"]')!)).toEqual(["Demo Music öffnen", "Podcast Box öffnen", "Musik-Apps auswählen"]);
    await click(getByRole("button", "Podcast Box öffnen"));
    expect(sent("media.launch")).toEqual([{ id: "podcast-box" }]);
  });

  it("lets Windows choose again once a player was picked", async () => {
    deck({ media: { ...film, chosen: true } });
    await window();
    await click(getByRole("button", "Automatisch"));
    expect(sent("media.source")).toEqual([{ source: null }]);
  });

  it("offers the apps of the card it was opened from, else the media page's choice", async () => {
    const profile = defaultProfile();
    profile.settings.musicAppsHidden = ["demo-music"];
    deck({ media: { available: false }, mediaLast: last }, { profile });
    await window();
    // (The record goes on with the last title, too.)
    expect(opens()).toEqual(["Weiterhören", "Weiterhören", "Sample Radio öffnen", "Podcast Box öffnen"]);
    cleanup();
    await window([]);
    expect(opens()).toEqual(["Weiterhören", "Weiterhören", "Demo Music öffnen", "Sample Radio öffnen", "Podcast Box öffnen"]);
  });
});

describe("which apps are offered", () => {
  it("is chosen in every media card's settings, beside the switch for the 5 seconds", async () => {
    deck({});
    let draft: WidgetConfig = {};
    const show = () => render(<MediaChoices draft={draft} setDraft={(next) => { draft = next; }} />);
    await show();
    await click(getByRole("button", "Sample Radio"));
    await show();
    await click(getByRole("switch", "Tasten für 5 Sekunden zurück und vor"));
    expect(draft).toEqual({ musicAppsHidden: ["sample-radio"], mediaSkip: true });
    await show();
    await click(getByRole("switch", "Tasten für 5 Sekunden zurück und vor"));
    await show();
    await click(getByRole("button", "Sample Radio"));
    expect(JSON.parse(JSON.stringify(draft))).toEqual({});
  });

  it("is chosen on the media page for the page itself, which leaves nothing saved once all are back", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(680);
    deck({ media: { available: false }, mediaLast: null });
    await render(<MediaPage onOpen={() => undefined} />);
    const listed = () => [...document.querySelectorAll(".mp-app")].map((e) => e.getAttribute("title"));
    expect(queryByRole("button", "Demo Music abspielen")).not.toBeNull();
    await click(getByRole("button", "Musik-Apps auswählen"));
    await click(getByRole("button", "Demo Music", getByRole("dialog")));
    expect([fakeDeck.profile.settings.musicAppsHidden, listed()]).toEqual([["demo-music"], ["Sample Radio", "Podcast Box"]]);
    // The PC would start its first app: not while that one is off the page.
    expect(queryByRole("button", /abspielen$/)).toBeNull();
    for (const name of ["Sample Radio", "Podcast Box"]) await click(getByRole("button", name, getByRole("dialog")));
    // All taken off: the way back in words, no sentence about a choice.
    expect(document.querySelector(".mp-shelf")?.textContent).toBe("Musik-Apps auswählen");
    for (const name of ["Demo Music", "Sample Radio", "Podcast Box"]) await click(getByRole("button", name, getByRole("dialog")));
    expect(Object.hasOwn(fakeDeck.profile.settings, "musicAppsHidden")).toBe(false);
    vi.restoreAllMocks();
  });

  it("says nothing about other apps while the PC has only the one that plays", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1200); vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(680);
    deck({ media: { ...film, source: "demo-music.exe", sessions: ["demo-music.exe"], sessionNames: ["Demo Music"] } }, { installed: apps.slice(0, 1) });
    await render(<MediaPage onOpen={() => undefined} />);
    expect([document.querySelector(".mp-apps"), queryByRole("button", "Musik-Apps auswählen")]).toEqual([null, null]);
    vi.restoreAllMocks();
  });

  it("comes back with the profile, a damaged value costs only itself, and a profile for sharing does not say it", () => {
    const saved = (page: unknown, config: unknown) => {
      const profile = defaultProfile();
      profile.layouts.standard = [{ ...profile.layouts.standard[0], widgets: [{ ...newWidget("media", 0, 0), config: config as WidgetConfig }] }];
      profile.settings.musicAppsHidden = page as string[];
      return JSON.parse(JSON.stringify(profile)) as Profile;
    };
    const read = (profile: Profile) => { const { repairs, profile: p } = loadRepairedProfile(profile); return [repairs, p.settings.musicAppsHidden, p.layouts.standard[0].widgets[0]?.config]; };
    expect(read(saved(["itunes"], { mediaSkip: true }))).toEqual([[], ["itunes"], { mediaSkip: true }]);
    expect(read(saved("itunes", { mediaSkip: true }))).toEqual([["setting:musicAppsHidden"], undefined, { mediaSkip: true }]);
    const shared = shareableProfile(saved(["itunes"], { mediaSkip: true, musicAppsHidden: ["vlc"] }));
    expect([shared.settings.musicAppsHidden, shared.layouts.standard[0].widgets[0].config]).toEqual([undefined, { mediaSkip: true }]);
  });
});

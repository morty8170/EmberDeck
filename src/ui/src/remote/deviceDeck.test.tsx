// DeckContext on a phone, a tablet or in the preview (role "remote"/"preview"): never the browser preview with a profile
// from local storage, the profile only from the host (init and the "profile" event, taken as received), no autosave and
// no save on closing, and the state again after a reconnect. The bridge is a fake; data is invented.
import { act, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InitResult } from "../commands";
import type { Profile } from "../types";

const host = vi.hoisted(() => ({
  ready: true,
  calls: [] as { method: string; args: unknown }[],
  answer: null as null | ((method: string) => Promise<unknown>),
  listeners: new Map<string, Set<(value: unknown) => void>>(),
  reinit: new Set<(init: unknown) => void>(),
}));
vi.mock("../bridge", () => ({
  nativeAvailable: () => host.ready,
  call: (method: string, args?: unknown) => { host.calls.push({ method, args }); return host.answer ? host.answer(method) : Promise.reject(new Error("no host")); },
  subscribe: (name: string, listener: (value: unknown) => void) => {
    const set = host.listeners.get(name) ?? new Set();
    set.add(listener); host.listeners.set(name, set);
    return () => { set.delete(listener); };
  },
  onReconnectInit: (listener: (init: unknown) => void) => { host.reinit.add(listener); return () => { host.reinit.delete(listener); }; },
  linkOpen: () => true,
  setListenerErrorHandler: () => undefined,
}));

import { DeckProvider, useDeckActions, useDeckStatus, useProfile, useSnapshot, useToastState } from "../DeckContext";
import { setTransport, type HostRole } from "../transport";
import { defaultProfile } from "../profile";
import { cleanup, render, settle } from "../test/dom";
import { useRefusal } from "../widgetContext";

const emit = (name: string, value: unknown) => act(() => { for (const l of host.listeners.get(name) ?? []) l(value); });
const later = (ms: number) => act(async () => { vi.advanceTimersByTime(ms); });

/** A projected profile as the host sends it: the gaming view left out, a settings key missing. */
function projected(name = "Vom PC"): Profile {
  const p = defaultProfile();
  p.layouts.standard[0].name = name;
  delete (p.layouts as Partial<Profile["layouts"]>).gaming;
  delete (p.settings as Partial<Profile["settings"]>).hotkeys;
  return p;
}
function initResult(profile: unknown): InitResult {
  return { profile: profile as InitResult["profile"], snapshot: { codex: { status: "Bereit", sessionCount: 2, activeCount: 1, waitingCount: 1 } } as unknown as InitResult["snapshot"],
    requests: [], notifications: [], version: "9.9.9", app: null as unknown as InitResult["app"], profileError: null, profileRecovered: null };
}

let seen: { ready: boolean; page: string; gaming: boolean; codex: unknown; media?: string; style?: string; said?: string[]; update?: ReturnType<typeof useDeckActions>["update"]; replace?: ReturnType<typeof useDeckActions>["replace"] } = { ready: false, page: "", gaming: false, codex: null };
function Probe() {
  const { ready } = useDeckStatus();
  const profile = useProfile();
  const { update, replace } = useDeckActions();
  const codex = useSnapshot((s) => s.codex);
  const background = profile.settings.backgroundMedia;
  const media = background && "url" in background ? background.url : undefined;
  seen = { ready, page: profile.layouts.standard[0]?.name ?? "", gaming: "gaming" in profile.layouts, codex, media, style: profile.settings.style, said: useToastState().toasts.map((item) => item.text), update, replace };
  return null;
}

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return { getItem: (k) => data.get(k) ?? null, setItem: vi.fn((k: string, v: string) => { data.set(k, v); }), removeItem: (k) => { data.delete(k); }, clear: () => data.clear(), key: () => null, get length() { return data.size; } };
}

const asRole = (role: HostRole) => setTransport({ kind: "socket", send: () => undefined, onMessage: () => undefined, ready: () => host.ready, onState: () => () => undefined }, role);
beforeEach(() => {
  vi.useFakeTimers();
  host.ready = true; host.calls = []; host.answer = null; host.listeners.clear(); host.reinit.clear();
  vi.stubGlobal("localStorage", memoryStorage());
  asRole("remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("DeckContext on a device", () => {
  it("remote role never enters browser preview", async () => {
    host.ready = false; // no key yet, or the PC is not there
    const saved = defaultProfile(); saved.layouts.standard[0].name = "Aus dem Browser";
    localStorage.setItem("emberdeck-preview-profile", JSON.stringify(saved));
    (localStorage.setItem as ReturnType<typeof vi.fn>).mockClear();
    await render(<DeckProvider><Probe /></DeckProvider>);
    await later(30_000);
    expect(seen.ready).toBe(false);
    expect(seen.page).not.toBe("Aus dem Browser");
    expect(localStorage.setItem).not.toHaveBeenCalledWith("emberdeck-preview-profile", expect.anything());
    // It keeps asking the PC instead.
    expect(host.calls.filter((c) => c.method === "init").length).toBeGreaterThan(1);
  });

  it("takes the profile from init and the profile event as received, and never saves it", async () => {
    host.answer = async (method) => { if (method === "init") return initResult(projected()); throw new Error(method); };
    await render(<DeckProvider><Probe /></DeckProvider>);
    await settle();
    expect(seen).toMatchObject({ ready: true, page: "Vom PC", gaming: false });
    // The agents' counts survive the state check.
    expect(seen.codex).toMatchObject({ status: "Bereit", activeCount: 1, waitingCount: 1, sessions: [] });
    await emit("profile", projected("Neu vom PC"));
    expect(seen.page).toBe("Neu vom PC");
    // Not even a valid change is applied or saved: a device never edits.
    act(() => seen.update!((p) => { p.layouts.standard[0].name = "Am Handy geändert"; }));
    expect(seen.replace!(defaultProfile())).toBe(false);
    await later(5_000);
    expect(seen.page).toBe("Neu vom PC");
    // Only init (twice under StrictMode, which mounts effects twice), never profile.save.
    expect(host.calls.filter((c) => c.method !== "init")).toEqual([]);
    expect(host.listeners.get("flush")?.size ?? 0).toBe(0);
  });

  it("ignores a profile it cannot draw and applies the init after a reconnect", async () => {
    host.answer = async () => initResult(projected());
    await render(<DeckProvider><Probe /></DeckProvider>);
    await settle();
    await emit("profile", { layouts: "broken" });
    expect(seen.page).toBe("Vom PC");
    // The host's event carries the profile with the id of its layout (RemoteSession, the preview).
    await emit("profile", { profile: projected("Mit Layout-Kennung"), layout: null });
    expect(seen.page).toBe("Mit Layout-Kennung");
    await act(async () => { for (const l of host.reinit) l(initResult(projected("Nach dem Aufwachen"))); });
    expect(seen.page).toBe("Nach dem Aufwachen");
  });

  it("takes a device with its own pages and without the PC's automatic views: its start dashboard comes empty", async () => {
    const own = projected();
    own.layouts = { standard: [] } as unknown as Profile["layouts"];
    own.deviceLayouts = [{ id: "own", name: "Tablet", form: "tablet", mode: "custom", hidden: [], fontScale: 1, autoViews: false, pages: [{ id: "p", name: "Meine Seite", widgets: [] }] }];
    host.answer = () => Promise.resolve(initResult(own));
    await render(<DeckProvider><Probe /></DeckProvider>);
    await settle();
    // Ready, so the device shows its own pages and not "EmberDeck ist am PC noch nicht eingerichtet."
    expect(seen.ready).toBe(true);
    expect(seen.page).toBe("");
  });

  it("lets a refused card ask again once the PC sends another profile: its page or layout may have changed there", async () => {
    host.answer = async (method) => { if (method === "init") return initResult(projected()); throw new Error("Für dieses Gerät nicht freigegeben."); };
    let refused: unknown, run!: ReturnType<typeof useDeckActions>["run"];
    function CalendarCard() { refused = useRefusal("view-calendar"); ({ run } = useDeckActions()); return null; }
    await render(<DeckProvider><CalendarCard /></DeckProvider>);
    await settle();
    await act(async () => { await run("ha.events", { widget: "view-calendar" } as never); });
    expect(refused).toBe("not-shared");
    // One it cannot draw changes nothing.
    await emit("profile", { layouts: "broken" });
    expect(refused).toBe("not-shared");
    await emit("profile", { profile: projected("Mit automatischen Ansichten"), layout: null });
    expect(refused).toBeNull();
  });

  it("shows the PC's look as it comes: the end of the Christmas theme is the PC's, and the device follows with the next profile", async () => {
    vi.setSystemTime(new Date(2027, 0, 6, 23, 59, 50));
    const inStyle = (style: Profile["settings"]["style"]) => { const p = projected(); p.settings.style = style; return p; };
    host.answer = async () => initResult(inStyle("xmas"));
    await render(<DeckProvider><Probe /></DeckProvider>);
    await settle();
    await later(60_000);
    // It neither changes nor remembers nor says anything itself; a moment later the PC sends its changed profile.
    expect([seen.style, seen.said, host.calls.filter((c) => c.method !== "init")]).toEqual(["xmas", [], []]);
    await emit("profile", inStyle("ocean"));
    expect(seen.style).toBe("ocean");
    expect(localStorage.setItem).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining("xmas"));
  });

  it("takes the new session's picture addresses from the init asked after a switch", async () => {
    const withPicture = (cap: string) => {
      const p = projected();
      p.settings.backgroundMedia = { type: "image", url: `/m/${cap}/media/Strand.png`, name: "Strand.png" };
      return p;
    };
    host.answer = async () => initResult(withPicture("OLDCAP"));
    await render(<DeckProvider><Probe /></DeckProvider>);
    await settle();
    expect(seen.media).toBe("/m/OLDCAP/media/Strand.png");
    // The transport moved to a new session (socket instead of HTTP): the old capability is dead on the PC.
    await act(async () => { for (const l of host.reinit) l(initResult(withPicture("NEWCAP"))); });
    expect(seen.media).toBe("/m/NEWCAP/media/Strand.png");
  });
});

/** What a card may leave behind: a message, and something of its own (an open sheet, a counter). */
let card: { deck: ReturnType<typeof useDeckActions>; count: () => void };
function Card() {
  const [counted, setCounted] = useState(0), { toasts } = useToastState();
  card = { deck: useDeckActions(), count: () => setCounted((n) => n + 1) };
  return <output>{[counted, ...toasts.map((item) => item.text)].join(" ")}</output>;
}

describe("a message in the preview of a device", () => {
  const refuse = async (method: string) => { if (method === "init") return initResult(projected()); throw new Error("Für dieses Gerät nicht freigegeben."); };
  const show = async (role: HostRole) => {
    asRole(role);
    host.answer = refuse;
    const shown = await render(<DeckProvider><Card /></DeckProvider>);
    await settle();
    return () => shown.querySelector("output")!.textContent;
  };

  it("never comes by itself: nobody taps in there, a card only asked for something while it was built", async () => {
    const text = await show("preview");
    await act(async () => { expect(await card.deck.run("photos.list", { id: "album" })).toBeUndefined(); });
    expect(text()).toBe("0");
    // On the device the same refusal answers a tap.
    cleanup();
    const onDevice = await show("remote");
    await act(async () => { await card.deck.run("photos.list", { id: "album" }); });
    expect(onDevice()).toBe("0 Für dieses Gerät nicht freigegeben.");
  });

  it("goes with the device it was about, like everything else that was open there", async () => {
    const text = await show("preview");
    await act(async () => { card.count(); card.deck.toast("Vom Handy"); });
    // Other pages of the same device: it goes on.
    await emit("profile", { profile: projected("Neu"), layout: null });
    expect(text()).toBe("1 Vom Handy");
    // The pages of another one: as if it had just been opened.
    await emit("restart", null);
    expect(text()).toBe("0");
  });
});

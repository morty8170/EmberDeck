// The card after the update that tells existing users about phone and tablet (happy-dom, no host): who gets it (a
// profile from before with a finished or skipped setup, while the PC shows on the panel with remote access off), that it
// stays until answered, its answers ("Später" once more after 7 days, "Kein Interesse" for good, "Einrichten" the phone
// and tablet part of the setup as a re-run with a backup, which never touches the PC's Start pages), the extra line for
// window users, and its place among the other cards. DeckContext is the fake with a real profile; the host's answers are
// invented (documentation addresses, "Testgerät").
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteDeviceInfo, RemoteStatus } from "./commands";
import type { Monitor, Profile, Usage } from "./types";

const deck = vi.hoisted(() => ({ version: "0.0.0-test" }));
vi.mock("./DeckContext", async (original) => {
  const { fakeDeckHooks } = await import("./test/fakeDeck");
  return { ...(await original<object>()), ...fakeDeckHooks, useDeckStatus: () => ({ ...fakeDeckHooks.useDeckStatus(), version: deck.version }) };
});
const remote = vi.hoisted(() => ({ listeners: new Set<(status: unknown) => void>() }));
vi.mock("./remote/remoteApi", async (original) => ({
  ...(await original<object>()),
  onRemoteStatus: (listener: (status: unknown) => void) => { remote.listeners.add(listener); return () => { remote.listeners.delete(listener); }; },
}));
// happy-dom loads no frames: the device layout step's live preview is a stand-in.
vi.mock("./preview/PreviewFrame", () => ({ PreviewFrame: () => <div className="preview-stub" /> }));
// The decoration clock steps real CSS animations, which happy-dom does not have.
vi.mock("./decorThrottle", () => ({ startDecorThrottle: () => ({ setPaused: () => undefined, stop: () => undefined }) }));
// happy-dom's inline style cannot be iterated (App clears old theme variables that way).
const styleProto = CSSStyleDeclaration.prototype as unknown as { [Symbol.iterator]?: () => Iterator<string> };
styleProto[Symbol.iterator] ??= function* (this: CSSStyleDeclaration) { for (let i = 0; i < this.length; i++) yield this.item(i); };

import App from "./App";
import { useProfile } from "./DeckContext";
import { Setup } from "./onboarding/Setup";
import { firstRunProfile, needsSetup } from "./onboarding/state";
import { defaultProfile, loadSavedProfile, validateProfile } from "./profile";
import { RemoteOfferCard } from "./shell/HintCards";
import { useRemoteOffer } from "./shell/useOffers";
import { useSetupRerun } from "./shell/useTour";
import { emptySnapshot } from "./snapshotStore";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render, settle } from "./test/dom";
import { soon } from "./test/soon";

const day = 86_400_000;
const title = "Neu: EmberDeck auf Handy oder Tablet";
const text = "Ohne zweiten Monitor: iPhone, iPad oder Android im selben WLAN zeigen dein Dashboard. Standardmäßig aus.";
const windowLine = "Ideal, wenn du keinen zweiten Monitor hast.";
const where = "Du findest es jederzeit unter Einstellungen → Handy & Tablet.";
const primary = { id: "D1", deviceName: "\\\\.\\DISPLAY1", primary: true, x: 0, y: 0, width: 2560, height: 1440, scale: 1 } as Monitor;
const panel = { id: "D2", deviceName: "\\\\.\\DISPLAY2", primary: false, x: 2560, y: 0, width: 1280, height: 720, scale: 1 } as Monitor;

/** A profile from before phone and tablet: setup done, marked by the migration, EmberDeck full screen on a panel. */
function existing(change?: (p: Profile) => void): Profile {
  const p = defaultProfile();
  p.settings.autoMode = false;
  p.settings.onboarding = { setup: "done", tour: { done: ["basics"], dismissed: true }, community: { done: true }, seenVersion: "0.0.0-test", remoteOffer: {} };
  p.settings.displayId = "D2";
  p.settings.fullscreen = true;
  change?.(p);
  return p;
}
const status = (usage: Usage, enabled: boolean, over: Partial<RemoteStatus> = {}): RemoteStatus => ({ appAutoUpdate: true,
  usage, enabled, listening: enabled, address: enabled ? "192.0.2.5" : null, port: 47823, reason: enabled ? null : "off", firewall: "ok",
  category: "private", isolated: true, startHidden: enabled, pairing: null, devices: [], interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.5" }],
  interfaceId: null, addressChangedAt: null,
  usb: { enabled: false, listening: false, reason: null, adb: "unknown", source: null, devices: [], reverse: false }, ...over,
});
const testDevice = (): RemoteDeviceInfo => ({
  id: "dev-1", name: "Testgerät", form: "phone", tier: "view", scopes: ["system", "media", "weather", "games", "homeAssistant", "agents"], haScripts: false, pcActions: false,
  layoutId: null, viewport: { w: 390, h: 844, dpr: 3 }, connected: true, secure: false, pairedAt: "2026-12-13T10:00:00Z", lastSeen: "2026-12-13T10:00:00Z",
});
/** What the PC has now; null: it does not answer "remote.status". `paired`: devices it reports. */
let pc: { usage: Usage; enabled: boolean } | null;
let paired: RemoteDeviceInfo[];
function setDeck(profile: Profile, now: { usage: Usage; enabled: boolean } | null = { usage: "panel", enabled: false }, monitors: Monitor[] = [primary, panel], snapshot: Partial<typeof emptySnapshot> = {}) {
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, monitors, ...snapshot } });
  pc = now;
  paired = [];
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "profiles.create") return { id: "slot" };
    if (method === "settings.read") return { autostartEnabled: false, autostartAvailable: true };
    if (!method.startsWith("remote.") || !pc) return undefined;
    if (method === "remote.usage") pc.usage = (args as { usage: Usage }).usage;
    if (method === "remote.configure") pc.enabled = (args as { enabled: boolean }).enabled;
    if (method === "remote.pair.start") return status(pc.usage, pc.enabled, { devices: paired, pairing: { url: "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv", code: "7KQ4-9MZ2-XW3D", expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() } });
    return status(pc.usage, pc.enabled, { devices: paired });
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const onboarding = () => fakeDeck.profile.settings.onboarding;
const offer = () => onboarding()?.remoteOffer;
const card = () => queryByRole("region", title);
const emit = async (next: RemoteStatus) => { await act(async () => { for (const listener of remote.listeners) listener(next); }); await settle(); };
/** Renders App again without a change of its own (its offers read the clock while rendering). */
const touch = () => act(async () => { fakeDeck.actions.patchSnapshot({}); });

let started: Usage[];
/** The card as App shows it, with `free` standing for "calm, after what's new, no other card". */
function Offer({ free = true }: { free?: boolean }) {
  const remoteOffer = useRemoteOffer(useProfile(), { active: true, free, start: (usage) => { started.push(usage); } });
  return remoteOffer.notice ? <RemoteOfferCard windowUse={remoteOffer.windowUse} onLater={remoteOffer.later} onDecline={remoteOffer.decline} onSetUp={remoteOffer.setUp} /> : null;
}

beforeEach(() => {
  remote.listeners.clear();
  started = [];
  deck.version = "0.0.0-test";
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("who gets the card", () => {
  it("offer shows once for existing panel users", async () => {
    setDeck(existing());
    await render(<Offer />);
    expect(card()).not.toBeNull();
    expect(getByRole("heading", title, card()!)).toBeTruthy();
    expect(card()!.textContent).toContain(text);
    expect(card()!.textContent).toContain(where);
    for (const name of ["Einrichten", "Später", "Kein Interesse"]) expect(getByRole("button", name, card()!)).toBeTruthy();
    // Nothing switches on by itself: the PC's usage and remote access stay as they are.
    expect(calls("remote.usage")).toEqual([]);
    expect(calls("remote.configure")).toEqual([]);
    expect(pc).toEqual({ usage: "panel", enabled: false });
    // In the real app: one card, the only one top right.
    cleanup();
    await render(<App />);
    expect(card()).not.toBeNull();
    expect(document.querySelectorAll(".hint-card")).toHaveLength(1);
    // Not answered (a restart, a crash, an update): it comes again in the next session, until it is answered.
    cleanup();
    await render(<App />);
    expect(card()).not.toBeNull();
    expect(offer()).toEqual({});
  });

  it("not shown on fresh install", async () => {
    // A first run: the setup asks itself (its usage step comes right after the welcome).
    setDeck(firstRunProfile("de", {}));
    await render(<Offer />);
    expect(card()).toBeNull();
    // After that setup the profile carries no mark, also when it is loaded again.
    cleanup();
    const finished = firstRunProfile("de", {});
    finished.settings.onboarding = { setup: "done" };
    setDeck(loadSavedProfile(structuredClone(finished)));
    await render(<Offer />);
    expect(card()).toBeNull();
    expect(offer()).toBeUndefined();
    // The mark comes once with the migration, for profiles from before (also from before the setup existed), never for
    // a setup in progress.
    const old = (onboardingState?: Profile["settings"]["onboarding"]) => {
      const p = defaultProfile();
      p.settings.schema = 4;
      p.settings.onboarding = onboardingState;
      return loadSavedProfile(structuredClone(p)).settings.onboarding?.remoteOffer;
    };
    expect(old({ setup: "done" })).toEqual({});
    expect(old({ setup: "skipped" })).toEqual({});
    expect(old(undefined)).toEqual({});
    expect(old({ step: "usage" })).toBeUndefined();
    // A marked profile whose setup is open (run again from the help): the setup has the screen.
    cleanup();
    setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "welcome", rerun: true }; }));
    await render(<Offer />);
    expect(card()).toBeNull();
  });

  it("not shown when phone and tablet already on", async () => {
    for (const now of [{ usage: "devices", enabled: true }, { usage: "both", enabled: true }, { usage: "devices", enabled: false }, { usage: "panel", enabled: true }] as const) {
      cleanup();
      setDeck(existing(), { ...now });
      await render(<Offer />);
      expect(card(), JSON.stringify(now)).toBeNull();
      // Switched on elsewhere counts as answered for good (it never comes back once switched off again).
      expect(offer()?.done, JSON.stringify(now)).toBe(true);
      // Noted by EmberDeck itself: no undo step, and nothing the person changed.
      expect(fakeDeck.actions.update).toHaveBeenCalledWith(expect.any(Function), { history: false });
    }
    // No answer from the PC: no guessing, no card, nothing answered.
    cleanup();
    setDeck(existing(), null);
    await render(<Offer />);
    expect(card()).toBeNull();
    expect(offer()).toEqual({});
    // Switched on in the settings while the card is shown: it goes, for good.
    cleanup();
    setDeck(existing());
    await render(<Offer />);
    expect(card()).not.toBeNull();
    await emit(status("both", true));
    expect(card()).toBeNull();
    expect(offer()?.done).toBe(true);
    await emit(status("panel", false));
    expect(card()).toBeNull();
  });

  it("window users see the no-second-monitor line", async () => {
    for (const change of [(p: Profile) => { p.settings.fullscreen = false; }, (p: Profile) => { p.settings.displayId = ""; }]) {
      cleanup();
      setDeck(existing(change));
      await render(<Offer />);
      expect(card()!.textContent).toContain(text);
      expect(card()!.textContent).toContain(windowLine);
    }
    // Full screen on a chosen panel: the same card without that line.
    cleanup();
    setDeck(existing());
    await render(<Offer />);
    expect(card()!.textContent).toContain(text);
    expect(card()!.textContent).not.toContain(windowLine);
  });

  it("keeps a valid card state in the profile and drops an invalid one with the onboarding state", () => {
    const withOffer = (remoteOffer: unknown) => validateProfile(existing((p) => {
      p.settings.onboarding = { ...p.settings.onboarding, remoteOffer: remoteOffer as NonNullable<Profile["settings"]["onboarding"]>["remoteOffer"] };
    })).settings.onboarding?.remoteOffer;
    expect(withOffer({ later: 1_800_000_000_000, done: true })).toEqual({ later: 1_800_000_000_000, done: true });
    expect(withOffer({ later: -1 })).toBeUndefined();
    expect(withOffer({ done: "yes" })).toBeUndefined();
    expect(withOffer([])).toBeUndefined();
  });
});

describe("the answers", () => {
  it("later hides and returns once after 7 days", async () => {
    const start = new Date("2026-12-14T10:00:00Z").getTime();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);
    setDeck(existing());
    const session = async (at: number) => { cleanup(); vi.setSystemTime(at); await render(<Offer />); return card(); };
    await render(<Offer />);
    await click(getByRole("button", "Später", card()!));
    expect(card()).toBeNull();
    expect(offer()?.later).toBe(start + 7 * day);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith("EmberDeck zeigt den Hinweis in 7 Tagen noch einmal.");
    expect(await session(start + 6 * day)).toBeNull();
    // Back after 7 days, and it stays until answered, also over a restart.
    expect(await session(start + 7 * day + 60_000)).not.toBeNull();
    expect(await session(start + 8 * day)).not.toBeNull();
    // "Später" on the card that came back (here with Escape, the card's quiet answer) ends it: no further return.
    fakeDeck.actions.toast.mockClear();
    await key(getByRole("button", "Später", card()!), "Escape");
    await settle();
    expect(card()).toBeNull();
    expect(offer()).toMatchObject({ later: start + 7 * day, done: true });
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
    expect(await session(start + 15 * day)).toBeNull();
    expect(await session(start + 60 * day)).toBeNull();
    expect(calls("remote.usage")).toEqual([]);
    expect(calls("remote.configure")).toEqual([]);
  });

  it("no interest hides for good", async () => {
    const start = new Date("2026-12-14T10:00:00Z").getTime();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);
    setDeck(existing());
    await render(<Offer />);
    expect(card()!.textContent).toContain(where);
    await click(getByRole("button", "Kein Interesse", card()!));
    expect(card()).toBeNull();
    expect(offer()?.done).toBe(true);
    expect(started).toEqual([]);
    expect(calls("remote.usage")).toEqual([]);
    expect(calls("remote.configure")).toEqual([]);
    for (const later of [8 * day, 60 * day]) {
      cleanup();
      vi.setSystemTime(start + later);
      await render(<Offer />);
      expect(card()).toBeNull();
    }
  });

  describe("Einrichten", () => {
    let rerun: ReturnType<typeof useSetupRerun>;
    /** Card, re-run and setup wired as in App. */
    function Flow({ onFinish = () => undefined }: { onFinish?: (offerTour: boolean) => void }) {
      const profile = useProfile();
      rerun = useSetupRerun(profile, () => undefined);
      const setupOpen = needsSetup(profile);
      const remoteOffer = useRemoteOffer(profile, { active: true, free: !setupOpen, start: (usage) => rerun.start({ usage }) });
      return <>
        {remoteOffer.notice && <RemoteOfferCard windowUse={remoteOffer.windowUse} onLater={remoteOffer.later} onDecline={remoteOffer.decline} onSetUp={remoteOffer.setUp} />}
        {setupOpen && <Setup onFinish={(offerTour) => { rerun.finish(); onFinish(offerTour); }} onCancelRerun={() => void rerun.cancel()} />}
      </>;
    }
    const radio = (group: string, name: RegExp) => getByRole("radio", name, getByRole("radiogroup", group));
    const usageRadio = (name: RegExp) => radio("Wie möchtest du EmberDeck nutzen?", name);
    const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;
    const toStep = async (target: string) => {
      for (let i = 0; i < 9 && onboarding()?.step !== target; i++) await click(next());
      expect(onboarding()?.step).toBe(target);
    };
    /** "Übernehmen" on the summary; resolves once the setup handed over. */
    const finishSetup = async (finished: ReturnType<typeof vi.fn<(offerTour: boolean) => void>>) => {
      await toStep("summary");
      await click(getByRole("button", "Übernehmen"));
      await soon(() => expect(finished).toHaveBeenCalled());
    };

    it("setup starts phone path with backup and cancel restores", async () => {
      setDeck(existing());
      const before = structuredClone(fakeDeck.profile);
      await render(<Flow />);
      await click(getByRole("button", "Einrichten", card()!));
      // The profile is saved as a slot first; the card counts as answered in it.
      const [slot] = calls("profiles.create") as { name: string; profile: Profile; auto: boolean }[];
      expect(slot.name).toMatch(/^Vor der Einrichtung /);
      expect(slot.auto).toBe(true);
      expect(slot.profile.settings.onboarding).toMatchObject({ setup: "done", remoteOffer: { done: true } });
      expect(slot.profile.layouts).toEqual(before.layouts);
      // Its own way of the re-run: straight to the usage, "Beides" preselected because a panel is set.
      expect(onboarding()).toMatchObject({ step: "usage", path: "remote", rerun: true, usage: "both" });
      expect(card()).toBeNull();
      expect(usageRadio(/^Beides/).getAttribute("aria-checked")).toBe("true");
      expect(document.querySelector(".setup-step-count")?.textContent).toBe("Schritt 1 von 8");
      expect(getByRole("button", "Abbrechen")).toBeTruthy();
      const seen: string[] = [];
      for (let i = 0; i < 9; i++) {
        seen.push(onboarding()!.step!);
        if (onboarding()?.step === "summary") break;
        await click(next());
      }
      expect(seen).toEqual(["usage", "device", "rights", "network", "pair", "devicelayout", "keepawake", "summary"]);
      // The summary sticks to that part: no interests, design or connections, and no tour afterwards.
      const summary = document.querySelector(".summary-step")!.textContent ?? "";
      expect(summary).toContain("Beides");
      expect(summary).not.toContain("Interessen");
      expect(summary).not.toContain("Verbindungen");
      expect(summary).not.toContain("kurze Tour");
      // The usage step told the PC on the way.
      expect(pc).toEqual({ usage: "both", enabled: true });
      // "Abbrechen" puts everything back: the profile, the PC's usage and remote access, and the card stays answered.
      await click(getByRole("button", "Abbrechen"));
      await soon(() => expect(pc).toEqual({ usage: "panel", enabled: false }));
      expect(fakeDeck.actions.replace).toHaveBeenCalled();
      expect(fakeDeck.profile.layouts).toEqual(before.layouts);
      expect(onboarding()).toMatchObject({ setup: "done", remoteOffer: { done: true } });
      expect(onboarding()?.rerun).toBeUndefined();
      expect(onboarding()?.path).toBeUndefined();
      expect(document.querySelector(".setup")).toBeNull();
      expect(card()).toBeNull();
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.");
    });

    it("a second tap while the setup starts saves one backup", async () => {
      setDeck(existing());
      await render(<Flow />);
      const button = getByRole("button", "Einrichten", card()!);
      await act(async () => { button.click(); button.click(); });
      await settle();
      expect(calls("profiles.create")).toHaveLength(1);
      expect(onboarding()).toMatchObject({ step: "usage", path: "remote" });
    });

    it("cancel after a restart in the middle puts the PC back to the panel with remote access off", async () => {
      // EmberDeck restarted in the network step of the phone and tablet part: the usage step had switched the PC to
      // "Beides" with remote access on; the backup and the PC's state from before were only in memory.
      setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "network", path: "remote", rerun: true, usage: "both", remoteOffer: { done: true } }; }),
        { usage: "both", enabled: true });
      await render(<Flow />);
      expect(onboarding()?.step).toBe("network");
      await click(getByRole("button", "Abbrechen"));
      await soon(() => expect(pc).toEqual({ usage: "panel", enabled: false }));
      expect(calls("remote.usage")).toEqual([{ usage: "panel" }]);
      expect(calls("remote.configure")).toEqual([{ enabled: false }]);
      expect(onboarding()).toMatchObject({ setup: "done", remoteOffer: { done: true } });
      expect(onboarding()?.rerun).toBeUndefined();
      expect(onboarding()?.path).toBeUndefined();
      expect(document.querySelector(".setup")).toBeNull();
    });

    it("finishing that part offers no tour and ends the card for good", async () => {
      setDeck(existing());
      const finished = vi.fn<(offerTour: boolean) => void>();
      await render(<Flow onFinish={finished} />);
      await click(getByRole("button", "Einrichten", card()!));
      await finishSetup(finished);
      expect(finished).toHaveBeenCalledWith(false);
      expect(onboarding()).toMatchObject({ setup: "done" });
      expect(onboarding()?.path).toBeUndefined();
      expect(onboarding()?.remoteOffer).toBeUndefined();
      expect(pc).toEqual({ usage: "both", enabled: true });
      // The setup never asks for or records the anonymous usage numbers (opt-in, own question; never in the profile).
      expect(fakeDeck.profile.settings.usageStats).toBeUndefined();
      cleanup();
      await render(<Flow />);
      expect(card()).toBeNull();
    });

    it("a rerun via the remote path keeps a declined community offer declined", async () => {
      setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: { since: 1_700_000_000_000, done: true }, claudeLimitsNotice: true, preset: "media" }; }));
      const finished = vi.fn<(offerTour: boolean) => void>();
      await render(<Flow onFinish={finished} />);
      await click(getByRole("button", "Einrichten", card()!));
      await finishSetup(finished);
      // Answers given outside the setup stay, and so does the PC's own preset.
      expect(onboarding()).toMatchObject({ setup: "done", community: { since: 1_700_000_000_000, done: true }, claudeLimitsNotice: true, preset: "media" });
    });

    it("a template chosen in the remote path leaves the PC Start pages identical and creates one device layout", async () => {
      setDeck(existing());
      const before = structuredClone(fakeDeck.profile.layouts.standard);
      const finished = vi.fn<(offerTour: boolean) => void>();
      await render(<Flow onFinish={finished} />);
      await click(getByRole("button", "Einrichten", card()!));
      await toStep("devicelayout");
      await click(radio("Was soll das Gerät zeigen?", /^Medien/));
      expect(document.body.textContent).toContain("Eigene Seiten nur für dieses Gerät. Dein PC bleibt, wie er ist.");
      expect(document.body.textContent).not.toContain("Dein PC bekommt dieselben Seiten.");
      await finishSetup(finished);
      expect(fakeDeck.profile.layouts.standard).toEqual(before);
      // No device paired in this run: the layout waits for the PC to offer it when a device pairs.
      expect(fakeDeck.profile.deviceLayouts).toHaveLength(1);
      expect(fakeDeck.profile.deviceLayouts![0]).toMatchObject({ mode: "custom", form: "phone", name: "Medien" });
      expect(fakeDeck.profile.deviceLayouts![0].pages!.map((page) => page.name)).toEqual(["Medien"]);
      expect(calls("remote.device.set")).toEqual([]);
    });

    it("gives the template's layout to the device paired in this run", async () => {
      setDeck(existing());
      const before = structuredClone(fakeDeck.profile.layouts.standard);
      const finished = vi.fn<(offerTour: boolean) => void>();
      await render(<Flow onFinish={finished} />);
      await click(getByRole("button", "Einrichten", card()!));
      await toStep("pair");
      paired = [testDevice()];
      await emit(status("both", true, { devices: paired }));
      expect(document.body.textContent).toContain("„Testgerät“ ist gekoppelt.");
      expect(document.body.textContent).toContain("Erkannt: Handy");
      await toStep("devicelayout");
      await click(radio("Was soll das Gerät zeigen?", /^Medien/));
      await finishSetup(finished);
      expect(fakeDeck.profile.layouts.standard).toEqual(before);
      expect(fakeDeck.profile.deviceLayouts).toHaveLength(1);
      const layout = fakeDeck.profile.deviceLayouts![0];
      expect(layout).toMatchObject({ mode: "custom", form: "phone", name: "Testgerät" });
      await soon(() => expect(calls("remote.device.set")).toEqual([{ id: "dev-1", layoutId: layout.id }]));
    });

    it("starts with phone or tablet for a window user", async () => {
      setDeck(existing((p) => { p.settings.fullscreen = false; }), { usage: "panel", enabled: false }, [primary]);
      await render(<Flow />);
      await click(getByRole("button", "Einrichten", card()!));
      expect(onboarding()).toMatchObject({ step: "usage", path: "remote", usage: "devices" });
      expect(usageRadio(/^Handy & Tablet/).getAttribute("aria-checked")).toBe("true");
    });
  });
});

describe("its place among the cards", () => {
  it("waits for news card and never during tour or setup", async () => {
    // After the update to a version with notes and a tour: what's new comes first.
    deck.version = "0.27.0";
    setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, seenVersion: "0.26.0" }; }));
    await render(<App />);
    expect(queryByRole("region", "Neu in Version 0.27.0")).not.toBeNull();
    expect(card()).toBeNull();
    // Its tour: still no card.
    await click(getByRole("button", "Neuheiten zeigen"));
    expect(document.querySelector(".tour")).not.toBeNull();
    expect(card()).toBeNull();
    // Its own card comes once the first step's control is there: that lies in a part of the settings that loads when first needed.
    await soon(() => expect(queryByRole("button", "Tour beenden")).not.toBeNull());
    expect(card()).toBeNull();
    await click(getByRole("button", "Tour beenden"));
    expect(document.querySelector(".tour")).toBeNull();
    // Then the card, as the only one.
    expect(card()).not.toBeNull();
    expect(document.querySelectorAll(".hint-card")).toHaveLength(1);
    // Not while OLED protection is on; back when it ends.
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: true }); });
    expect(card()).toBeNull();
    await act(async () => { fakeDeck.actions.patchSnapshot({ oledActive: false }); });
    expect(card()).not.toBeNull();
    // Not in the layout editor.
    await click(getByRole("button", "Einstellungen"));
    await click(getByRole("button", "Layout anpassen"));
    expect(document.querySelector(".app.is-editing")).not.toBeNull();
    expect(card()).toBeNull();

    // Not in standby.
    cleanup();
    deck.version = "0.0.0-test";
    setDeck(existing());
    await render(<App />);
    expect(card()).not.toBeNull();
    await click(getByRole("button", "Ansichten"));
    await click(getByRole("button", "Standby"));
    expect(document.querySelector<HTMLElement>(".workspace")!.dataset.view).toBe("standby");
    expect(card()).toBeNull();

    // Not while the setup is open (here run again from the help).
    cleanup();
    setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, setup: undefined, step: "welcome", path: "custom", rerun: true }; }));
    await render(<App />);
    expect(document.querySelector(".setup")).not.toBeNull();
    expect(card()).toBeNull();
    // Three full app starts with the settings and a tour: more than the default 5 s on a busy PC.
  }, 30_000);

  it("comes after the update notice and the Claude limits card", async () => {
    // An update waits ("manual"), and Claude Code is signed in with the limits card due: one card at a time.
    setDeck(existing((p) => { p.settings.updateMode = "manual"; p.settings.onboarding = { ...p.settings.onboarding, claudeLimitsNotice: true }; }),
      { usage: "panel", enabled: false }, [primary, panel], {
        update: { status: "available", current: "0.0.0-test", latest: "9.9.9", canInstall: true },
        claude: { ...emptySnapshot.claude, installed: true, auth: { loggedIn: true, authMethod: "claude.ai" } },
      });
    await render(<App />);
    const cards = () => [...document.querySelectorAll(".hint-card")].map((c) => c.getAttribute("aria-label"));
    expect(cards()).toEqual(["Update verfügbar"]);
    await click(getByRole("button", "Später", queryByRole("region", "Update verfügbar")!));
    expect(cards()).toEqual(["Claude-Limits"]);
    await click(getByRole("button", "Aus lassen"));
    expect(cards()).toEqual([title]);
  });

  it("takes the place of a community invitation that is shown when it becomes due", async () => {
    // The invitation is due (setup days ago) and comes two minutes after the start; the phone card is in its "Später"
    // pause until a moment later.
    const start = new Date("2026-12-14T10:00:00Z").getTime();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(start);
    setDeck(existing((p) => { p.settings.onboarding = { ...p.settings.onboarding, community: { since: start - 4 * day }, remoteOffer: { later: start + 200_000 } }; }));
    await render(<App />);
    const cards = () => [...document.querySelectorAll(".hint-card")].map((c) => c.getAttribute("aria-label"));
    expect(cards()).toEqual([]);
    vi.setSystemTime(start + 130_000);
    await touch();
    expect(cards()).toEqual(["EmberDeck-Community auf Discord"]);
    // The phone card becomes due: it takes the place, and the invitation waits for another session.
    vi.setSystemTime(start + 210_000);
    await touch();
    expect(cards()).toEqual([title]);
    await click(getByRole("button", "Kein Interesse", card()!));
    await touch();
    expect(cards()).toEqual([]);
  });
});

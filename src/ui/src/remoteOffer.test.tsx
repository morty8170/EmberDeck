// The one-time card after the update that tells existing users about phone and tablet (happy-dom, no host): who gets
// it (a profile from before with a finished or skipped setup, while the PC shows on the panel with remote access off),
// its answers ("Später" once more after 7 days, "Kein Interesse" for good, "Einrichten" the phone and tablet part of the
// setup as a re-run with a backup), the extra line for window users, and its place after what's new and never over the
// tour or the setup. DeckContext is the fake with a real profile; the host's answers are invented (documentation
// addresses).
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RemoteStatus } from "./commands";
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
import { defaultProfile, loadSavedProfile } from "./profile";
import { RemoteOfferCard } from "./shell/HintCards";
import { useRemoteOffer } from "./shell/useOffers";
import { useSetupRerun } from "./shell/useTour";
import { emptySnapshot } from "./snapshotStore";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render, settle } from "./test/dom";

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
const status = (usage: Usage, enabled: boolean, over: Partial<RemoteStatus> = {}): RemoteStatus => ({
  usage, enabled, listening: enabled, address: enabled ? "192.0.2.5" : null, port: 47823, reason: enabled ? null : "off", firewall: "ok",
  category: "private", isolated: true, startHidden: enabled, pairing: null, devices: [], interfaces: [{ id: "eth0", name: "Ethernet", address: "192.0.2.5" }],
  interfaceId: null, addressChangedAt: null, ...over,
});
/** What the PC has now; null: it does not answer "remote.status". */
let pc: { usage: Usage; enabled: boolean } | null;
function setDeck(profile: Profile, now: { usage: Usage; enabled: boolean } | null = { usage: "panel", enabled: false }, monitors: Monitor[] = [primary, panel]) {
  fakeDeck.reset({ profile, snapshot: { ...emptySnapshot, monitors } });
  pc = now;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "profiles.create") return { id: "slot" };
    if (method === "settings.read") return { autostartEnabled: false, autostartAvailable: true };
    if (!method.startsWith("remote.") || !pc) return undefined;
    if (method === "remote.usage") pc.usage = (args as { usage: Usage }).usage;
    if (method === "remote.configure") pc.enabled = (args as { enabled: boolean }).enabled;
    if (method === "remote.pair.start") return status(pc.usage, pc.enabled, { pairing: { url: "http://192.0.2.5:47823/#p=AbCdEfGhIjKlMnOpQrStUv", code: "7KQ4-9MZ2-XW3D", expires: new Date(Date.now() + 120_000).toISOString(), manualExpires: new Date(Date.now() + 600_000).toISOString() } });
    return status(pc.usage, pc.enabled);
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method).map(([, args]) => args);
const onboarding = () => fakeDeck.profile.settings.onboarding;
const offer = () => onboarding()?.remoteOffer;
const card = () => queryByRole("region", title);
const emit = async (next: RemoteStatus) => { await act(async () => { for (const listener of remote.listeners) listener(next); }); await settle(); };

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
    // Shown once: one card, and the profile remembers it was shown.
    expect(document.querySelectorAll(".hint-card")).toHaveLength(1);
    expect(offer()?.shown).toEqual(expect.any(Number));
    // Not answered in that session: the next one does not bring it again.
    cleanup();
    await render(<Offer />);
    expect(card()).toBeNull();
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
    }
    // No answer from the PC: no guessing, no card.
    cleanup();
    setDeck(existing(), null);
    await render(<Offer />);
    expect(card()).toBeNull();
    // Switched on in the settings while the card is shown: it goes.
    cleanup();
    setDeck(existing());
    await render(<Offer />);
    expect(card()).not.toBeNull();
    await emit(status("both", true));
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
    // Back once after 7 days. "Später" again (here with Escape, the card's quiet answer): once more after 7 days.
    expect(await session(start + 7 * day + 60_000)).not.toBeNull();
    await key(getByRole("button", "Später", card()!), "Escape");
    await settle();
    expect(card()).toBeNull();
    expect(offer()?.later).toBe(start + 14 * day + 60_000);
    expect(await session(start + 10 * day)).toBeNull();
    expect(await session(start + 14 * day + 120_000)).not.toBeNull();
    // Left unanswered when it came back: like "Kein Interesse", it does not come again.
    expect(await session(start + 20 * day)).toBeNull();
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
      const remoteOffer = useRemoteOffer(profile, { active: true, free: !setupOpen, start: (usage) => void rerun.start({ usage }) });
      return <>
        {remoteOffer.notice && <RemoteOfferCard windowUse={remoteOffer.windowUse} onLater={remoteOffer.later} onDecline={remoteOffer.decline} onSetUp={remoteOffer.setUp} />}
        {setupOpen && <Setup onFinish={(offerTour) => { rerun.finish(); onFinish(offerTour); }} onCancelRerun={() => void rerun.cancel()} />}
      </>;
    }
    const radio = (name: RegExp) => getByRole("radio", name, getByRole("radiogroup", "Wie möchtest du EmberDeck nutzen?"));
    const next = () => document.querySelector<HTMLButtonElement>(".setup-next")!;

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
      expect(radio(/^Beides/).getAttribute("aria-checked")).toBe("true");
      expect(document.querySelector(".setup-step-count")?.textContent).toBe("Schritt 1 von 6");
      expect(getByRole("button", "Abbrechen")).toBeTruthy();
      const seen: string[] = [];
      for (let i = 0; i < 8; i++) {
        seen.push(onboarding()!.step!);
        if (onboarding()?.step === "summary") break;
        await click(next());
      }
      expect(seen).toEqual(["usage", "network", "pair", "devicelayout", "keepawake", "summary"]);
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
      await vi.waitFor(() => expect(pc).toEqual({ usage: "panel", enabled: false }));
      expect(fakeDeck.actions.replace).toHaveBeenCalled();
      expect(fakeDeck.profile.layouts).toEqual(before.layouts);
      expect(onboarding()).toMatchObject({ setup: "done", remoteOffer: { done: true } });
      expect(onboarding()?.rerun).toBeUndefined();
      expect(onboarding()?.path).toBeUndefined();
      expect(document.querySelector(".setup")).toBeNull();
      expect(card()).toBeNull();
      expect(fakeDeck.actions.toast).toHaveBeenCalledWith("Einrichtung abgebrochen. Der vorige Stand ist wiederhergestellt.");
    });

    it("finishing that part offers no tour and ends the card for good", async () => {
      setDeck(existing());
      const finished = vi.fn<(offerTour: boolean) => void>();
      await render(<Flow onFinish={finished} />);
      await click(getByRole("button", "Einrichten", card()!));
      for (let i = 0; i < 8 && onboarding()?.step !== "summary"; i++) await click(next());
      await click(getByRole("button", "Übernehmen"));
      await vi.waitFor(() => expect(finished).toHaveBeenCalledWith(false));
      expect(onboarding()).toMatchObject({ setup: "done" });
      expect(onboarding()?.path).toBeUndefined();
      expect(onboarding()?.remoteOffer).toBeUndefined();
      expect(pc).toEqual({ usage: "both", enabled: true });
      cleanup();
      await render(<Flow />);
      expect(card()).toBeNull();
    });

    it("starts with phone or tablet for a window user", async () => {
      setDeck(existing((p) => { p.settings.fullscreen = false; }), { usage: "panel", enabled: false }, [primary]);
      await render(<Flow />);
      await click(getByRole("button", "Einrichten", card()!));
      expect(onboarding()).toMatchObject({ step: "usage", path: "remote", usage: "devices" });
      expect(radio(/^Handy oder Tablet/).getAttribute("aria-checked")).toBe("true");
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
  });
});

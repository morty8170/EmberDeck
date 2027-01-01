// Built widgets and music apps on a phone or tablet (lane L8b): with the tier "Programme starten" a built widget is live –
// its blocks show what they show on the PC, a tap sends the widget's and the block's id only ("custom.run"), a hold its
// other action, and an action the PC marked asks on the device first. Without the tier the way to it. The media widget
// keeps every control and, with the tier, starts music apps. The host is a stand-in socket; invented widgets.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import type { RemoteTierName } from "../commands";
import type { CustomWidget } from "../custom";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cleanup, click, getByRole, key, render, settle } from "../test/dom";
import { setTransport } from "../transport";
import type { HostRequest } from "../transportTypes";
import type { Snapshot, Widget, WidgetKind } from "../types";
import { WidgetContent } from "../widgets";
import { MediaWidget } from "../widgets/Media";
import { clearRefused, DeviceLaunchContext, RefusalTextContext, WidgetFrame, WidgetGateContext } from "../widgetContext";
import { commandWay, refusedText } from "./grants";
import type { LinkState, RemoteLink } from "./remoteLink";
import { remoteDiscordControl, remoteLaunch, remoteSupport, supportOf, type LiveKind } from "./remoteSupport";
import { RemoteGate } from "./RemoteWidgets";
import { RemoteLinkContext } from "./useLink";

const sent: HostRequest[] = [];
let reply: (data: unknown) => void = () => undefined;
function fakeLink(tier: RemoteTierName): RemoteLink {
  const state: LinkState = { role: "remote", pcControl: null, discordControl: null, agentApprovals: null, state: "open", paired: true, pairing: false, compare: null, problem: null,
    scopes: ["system", "media", "games", "homeAssistant"], secure: false, tier, name: "Demo-Pixel", haScripts: false, pcActions: false,
    lastConnected: null, everOpen: true, attemptsFailed: 0, awaySince: null, identify: null };
  return { transport: null as unknown as RemoteLink["transport"], get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined };
}
/** As the host projects it: what the blocks show, of each action only its kind (RemoteProjection.Launch.cs). */
const built = {
  layout: "row",
  blocks: [
    { id: "b1", type: "button", label: "Tasten", action: { kind: "shortcut" } },
    { id: "b2", type: "value", label: "Licht", longAction: { kind: "ha" } },
    { id: "b3", type: "button", label: "Aus", action: { kind: "power", action: "shutdown" } },
    { id: "b4", type: "text", label: "Hinweis", text: "Hallo" },
  ],
} as unknown as CustomWidget;
const widget = (kind: WidgetKind): Widget => ({ id: `w-${kind}`, kind, x: 0, y: 0, w: 6, h: 3, config: kind === "custom" ? { custom: built } : {} });
const onPhone = (kind: WidgetKind, tier: RemoteTierName) => {
  const link = fakeLink(tier);
  const refusal = (method: string) => refusedText(link.get(), commandWay(method, link.get()));
  return render(<RemoteLinkContext.Provider value={link}><RefusalTextContext.Provider value={refusal}>
    <WidgetGateContext.Provider value={RemoteGate}><WidgetFrame widget={widget(kind)}><WidgetContent widget={widget(kind)} /></WidgetFrame></WidgetGateContext.Provider>
  </RefusalTextContext.Provider></RemoteLinkContext.Provider>);
};
/** The host answers the last request; a question's dialog is a part loaded when first needed (deviceParts.ts). */
const answer = async (message: { error?: string; result?: unknown }) => { await act(async () => { reply({ id: sent.at(-1)!.id, ...message }); }); await settle(); };
const placeholder = () => document.querySelector<HTMLElement>(".remote-placeholder");
const asked = () => sent.map(({ method, args }) => ({ method, args })).filter((m) => m.method === "custom.run");

beforeEach(() => {
  sent.length = 0;
  fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot } as Snapshot });
  clearRefused();
  setTransport({ kind: "socket", send: (m) => { sent.push(m); }, onMessage: (fn) => { reply = fn; }, ready: () => true,
    onState: (fn) => { fn("open"); return () => undefined; } }, "remote");
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("built widgets on a device", () => {
  it("are live with Programme starten, otherwise they name the way to it", async () => {
    await onPhone("custom", "control");
    expect(placeholder()?.dataset.kind).toBe("not-shared");
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte → Programme und Shortcuts starten freigeben.");
    cleanup();
    await onPhone("custom", "launch");
    expect(placeholder()).toBeNull();
    expect(getByRole("button", "Tasten")).not.toBeNull();
    expect([...document.querySelectorAll(".cwd-value")].map((value) => value.textContent)).toContain("Hallo");
    // No class of the PC's view (styles/own-widget.css): its text ends after its own lines, which cut the "PM" below a time.
    expect([...document.querySelectorAll(".cw-device [class*='cw-']")].map((part) => part.className)).toEqual([]);
  });

  it("a tap sends the widget's and the block's id only, a hold its other action", async () => {
    await onPhone("custom", "launch");
    await click(getByRole("button", "Tasten"));
    expect(asked()).toEqual([{ method: "custom.run", args: { widget: "w-custom", block: "b1" } }]);
    await answer({ result: true });
    expect(fakeDeck.actions.worked).toHaveBeenLastCalledWith("Tasten wird gestartet …");
    // A value with a hold action only: Enter runs it as the hold ("long").
    await key(getByRole("button", /^Licht/), "Enter");
    expect(asked().at(-1)).toEqual({ method: "custom.run", args: { widget: "w-custom", block: "b2", long: true } });
    await answer({ result: true });
    // A switch says nothing when it worked (only starts do).
    expect([fakeDeck.actions.worked, fakeDeck.actions.toast].map((said) => said.mock.calls.length)).toEqual([1, 0]);
    // Never the PC's own commands with a target.
    expect(sent.map((m) => m.method)).not.toContain("shortcut.run");
    expect(sent.map((m) => m.method)).not.toContain("power.action");
  });

  it("a button that takes a screenshot says where it is, also as a hold action", async () => {
    await onPhone("custom", "launch");
    await click(getByRole("button", "Tasten"));
    await answer({ result: { saved: true } });
    await key(getByRole("button", /^Licht/), "Enter");
    await answer({ result: { saved: true } });
    expect(fakeDeck.actions.toast.mock.calls).toEqual([["Tasten: am PC gespeichert"], ["Licht: am PC gespeichert"]]);
  });

  it("asks on the device before an action the PC marked, then sends it again confirmed", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await onPhone("custom", "launch");
    await click(getByRole("button", "Aus"));
    await answer({ result: { ask: { label: "Aus", kind: "power", action: "shutdown", token: "tok-3" } } });
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Herunterfahren?");
    await act(async () => { vi.advanceTimersByTime(1000); });
    await click(getByRole("button", "Herunterfahren"));
    expect(asked().at(-1)).toEqual({ method: "custom.run", args: { widget: "w-custom", block: "b3", confirmed: true, token: "tok-3" } });
    await answer({ result: true });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it("sends one action per block while it is on its way (a double tap runs once)", async () => {
    await onPhone("custom", "launch");
    await click(getByRole("button", "Tasten"));
    await click(getByRole("button", "Tasten"));
    expect(asked()).toHaveLength(1);
    await answer({ result: true });
    await click(getByRole("button", "Tasten"));
    expect(asked()).toHaveLength(2);
  });

  it("says a refusal of one block without hiding the widget", async () => {
    await onPhone("custom", "launch");
    await click(getByRole("button", "Aus"));
    await answer({ error: "Für dieses Gerät nicht freigegeben." });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Für dieses Gerät nicht freigegeben – am PC unter Handy & Tablet → „Demo-Pixel“ → Einstellungen → Rechte freigeben.");
    await click(getByRole("button", "Tasten"));
    await answer({ error: "Nur am PC möglich." });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Tasten: Nur am PC möglich.");
    expect(placeholder()).toBeNull();
    expect(getByRole("button", "Tasten")).not.toBeNull();
  });

  it("never sends from the device centre's preview", async () => {
    setTransport({ kind: "preview", send: (m) => { sent.push(m); }, onMessage: (fn) => { reply = fn; }, ready: () => true,
      onState: (fn) => { fn("open"); return () => undefined; } }, "preview");
    await onPhone("custom", "launch");
    await click(getByRole("button", "Tasten"));
    expect(asked()).toEqual([]);
  });
});

describe("music apps on a device", () => {
  it("a Launch device keeps every base media command and field, and adds the music apps", () => {
    const base = remoteSupport.media as LiveKind;
    const launch = remoteLaunch.media!;
    expect(launch.commands).toEqual(expect.arrayContaining([...base.commands, "media.launch", "media.resume"]));
    expect(launch.config).toEqual(expect.arrayContaining([...base.config]));
    expect(launch.scopes).toEqual(base.scopes);
    expect(supportOf(widget("media"), { launch: true })).toBe(launch);
    // Every right's entry of the lane repeats the base entry it replaces (shortcuts and built widgets have none): the
    // Discord card keeps its lease with "Discord bedienen".
    expect(supportOf(widget("media"), { launch: false })).toBe(base);
    const discordBase = remoteSupport.discord as LiveKind, discordRight = remoteDiscordControl.discord!;
    expect(discordRight.commands).toEqual(expect.arrayContaining([...discordBase.commands, "discord.action"]));
    expect(discordRight.scopes).toEqual(discordBase.scopes);
    expect(supportOf(widget("discord"), { discordControl: true })).toBe(discordRight);
  });

  it("shows as many music apps on an idle card as fit beside each other with a finger's size", async () => {
    const apps = ["Demo Music", "Sample Radio", "Podcast Box", "Fourth"].map((name) => ({ id: name.toLowerCase(), name, icon: null, running: false }));
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: { title: "Lied" } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : undefined);
    const shown = async (width: number, height: number, direct = true) => {
      cleanup();
      await render(<DeviceLaunchContext.Provider value><MediaWidget widget={widget("media")} size={{ width, height }} direct={direct} /></DeviceLaunchContext.Provider>);
      return document.querySelectorAll(".media-device-app").length;
    };
    // The buttons are at least 40 px wide on the smallest cards, else 44 px (mediaDirect.css).
    // (With more apps than fit the last place is "⋯".)
    expect(await shown(145, 102)).toBe(2);
    expect(await shown(162, 156)).toBe(2);
    expect(await shown(197, 102)).toBe(3);
    expect(await shown(145, 180)).toBe(2);
    expect(await shown(776, 565, false)).toBe(4);
    // On a tall card they stand under each other, with their names; under a play button only once the cover has the width.
    const listed = async (width: number, height: number, direct = true) => (await shown(width, height, direct), document.querySelector(".media-idle")!.hasAttribute("data-list"));
    expect(await shown(336, 662)).toBe(4);
    expect([await listed(336, 662), await listed(336, 436), await listed(382, 661, false), await listed(382, 757, false)]).toEqual([true, false, false, true]);
  });

  it("leaves out the music apps the person took off the card, and never plays with one of them", async () => {
    const apps = ["Demo Music", "Sample Radio", "Podcast Box"].map((name) => ({ id: name.toLowerCase().replace(" ", "-"), name, icon: null, running: false }));
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : undefined);
    const card = async (musicAppsHidden: string[], last: object | null) => {
      cleanup();
      fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: last } as unknown as Snapshot });
      fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : undefined);
      await render(<DeviceLaunchContext.Provider value><MediaWidget widget={{ ...widget("media"), config: { musicAppsHidden } }} size={{ width: 340, height: 324 }} /></DeviceLaunchContext.Provider>);
      return [...document.querySelectorAll(".media-idle button")].map((b) => b.getAttribute("aria-label"));
    };
    expect(await card(["sample-radio"], { title: "Lied" })).toEqual(["Weiterhören", "Demo Music öffnen", "Podcast Box öffnen"]);
    expect(await card(apps.map((app) => app.id), { title: "Lied" })).toEqual(["Weiterhören"]);
    // The PC would start its first app: not offered while that one is off the card.
    expect(await card(["demo-music"], null)).toEqual(["Sample Radio öffnen", "Podcast Box öffnen"]);
    expect(await card(["sample-radio"], null)).toEqual(["Demo Music abspielen", "Demo Music öffnen", "Podcast Box öffnen"]);
  });

  it("has every music app in the sheet behind „⋯“, with the last title to go on with", async () => {
    const apps = ["Demo Music", "Sample Radio", "Podcast Box", "Fourth"].map((name) => ({ id: name.toLowerCase().replace(" ", "-"), name, icon: null, running: false }));
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: { title: "Lied" } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps" ? apps : undefined);
    const state = { role: "remote", state: "open", paired: true, scopes: ["media"], tier: "launch", name: "Demo-Pixel" } as unknown as LinkState;
    await render(<RemoteLinkContext.Provider value={{ transport: null as never, get: () => state, subscribe: () => () => undefined, pair: () => undefined, forget: () => undefined }}>
      <DeviceLaunchContext.Provider value><MediaWidget widget={{ ...widget("media"), config: { musicAppsHidden: ["fourth"] } }} size={{ width: 145, height: 102 }} direct /></DeviceLaunchContext.Provider></RemoteLinkContext.Provider>);
    expect([...document.querySelectorAll(".media-device-app")].map((b) => b.getAttribute("aria-label"))).toEqual(["Demo Music öffnen", "Alle Musik-Apps"]);
    await click(getByRole("button", "Alle Musik-Apps"));
    // The whole player, as while something plays: going on with the last title, and every app of the card.
    const sheet = getByRole("dialog", "Mediensteuerung"), names = [...sheet.querySelectorAll(".widget-sheet-body button")].map((b) => b.getAttribute("aria-label") ?? b.textContent);
    expect(names.filter((name) => name === "Weiterhören" || / öffnen$/.test(name ?? ""))).toEqual(["Weiterhören", "Weiterhören", "Demo Music öffnen", "Sample Radio öffnen", "Podcast Box öffnen"]);
    await click(getByRole("button", "Podcast Box öffnen", sheet));
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("media.launch", { id: "podcast-box" });
    // The music starts: the card below changes, the sheet stays.
    await act(async () => { fakeDeck.actions.patchSnapshot({ media: { available: true, source: "Demo.Player", title: "Slow Ember", playing: true, position: 0, positionAt: 0, duration: 200, controls: { play: true } } as never }); });
    await settle();
    expect(getByRole("dialog", "Mediensteuerung").querySelector("h2.widget-sheet-title ~ *, .mp-words h2")?.textContent).toBe("Slow Ember");
  });

  it("starts the first music app when there is no last title, and says why nothing plays", async () => {
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: null, mediaError: "Medienwiedergabe nicht verfügbar." } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps"
      ? [{ id: "sample-radio", name: "Sample Radio", icon: null, running: false }] : undefined);
    for (const direct of [true, false]) {
      cleanup();
      await render(<DeviceLaunchContext.Provider value><MediaWidget widget={widget("media")} size={{ width: 340, height: 324 }} direct={direct} /></DeviceLaunchContext.Provider>);
      await click(getByRole("button", "Sample Radio abspielen"));
      expect(sent.at(-1)).toMatchObject({ method: "media.resume", args: {} });
      await answer({ result: true });
      expect(document.querySelector(".media-idle small")?.textContent).toBe("Medienwiedergabe nicht verfügbar.");
      expect(document.querySelector(".media-idle small")?.getAttribute("title")).toBe("Medienwiedergabe nicht verfügbar.");
    }
  });

  it("offers to resume and the music apps on an idle card with the tier, by id only", async () => {
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: { title: "Lied", appName: "Demo Music" } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps"
      ? [{ id: "demo-music", name: "Demo Music", icon: null, running: false }] : undefined);
    // The idle card as the gate gives it to a Launch device (happy-dom has no card size for MediaCard).
    const idleCard = (launch: boolean, direct = false) => render(<DeviceLaunchContext.Provider value={launch}>
      <MediaWidget widget={widget("media")} size={{ width: 340, height: 160 }} direct={direct} /></DeviceLaunchContext.Provider>);
    // With the direct controls the last title's cover is the button.
    await idleCard(true, true);
    expect(getByRole("button", "Weiterhören").classList.contains("media-direct-cover")).toBe(true);
    cleanup();
    await idleCard(true);
    await click(getByRole("button", "Weiterhören"));
    expect(sent.at(-1)).toMatchObject({ method: "media.resume", args: {} });
    await answer({ result: true });
    expect(fakeDeck.actions.worked).toHaveBeenLastCalledWith("Demo Music wird gestartet …");
    await click(getByRole("button", "Demo Music öffnen"));
    expect(sent.at(-1)).toMatchObject({ method: "media.launch", args: { id: "demo-music" } });
    expect(document.querySelector(".media-idle strong")?.textContent).toBe("Keine Wiedergabe");
    expect(document.querySelector(".media-idle small")?.textContent).toBe("Zuletzt: Lied");
    cleanup();
    // Without the tier: nothing to start, the card only says what is.
    await idleCard(false);
    expect(document.querySelector(".media-idle strong")?.textContent).toBe("Keine Wiedergabe");
    expect(document.querySelector(".media-idle button")).toBeNull();
    cleanup();
    // The gate gives a Launch device the media widget with every base control (RemoteWidgets.tsx: launchGranted).
    await onPhone("media", "launch");
    expect(placeholder()).toBeNull();
  });
});

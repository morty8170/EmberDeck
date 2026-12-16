// Built widgets and music apps on a phone or tablet (lane L8b): with the tier "Programme starten" a built widget is live –
// its blocks show what they show on the PC, a tap sends the widget's and the block's id only ("custom.run"), a hold its
// other action, and an action the PC marked asks on the device first. Without the tier the way to it. The media widget
// keeps every control and, with the tier, starts music apps. The host is a stand-in socket; invented widgets.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import { act } from "react";
import type { RemoteTierName } from "../commands";
import type { CustomWidget } from "../custom";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { cssRules } from "../test/cssRules";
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
    expect(placeholder()?.querySelector(".remote-placeholder-way")?.textContent).toBe("Am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte → Programme und Shortcuts starten freigeben.");
    cleanup();
    await onPhone("custom", "launch");
    expect(placeholder()).toBeNull();
    expect(getByRole("button", "Tasten")).not.toBeNull();
    expect(document.querySelector(".cw-text-value")?.textContent).toBe("Hallo");
  });

  it("a tap sends the widget's and the block's id only, a hold its other action", async () => {
    await onPhone("custom", "launch");
    await click(getByRole("button", "Tasten"));
    expect(asked()).toEqual([{ method: "custom.run", args: { widget: "w-custom", block: "b1" } }]);
    await answer({ result: true });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Tasten wird gestartet …");
    // A value with a hold action only: Enter runs it as the hold ("long").
    await key(getByRole("button", /^Licht/), "Enter");
    expect(asked().at(-1)).toEqual({ method: "custom.run", args: { widget: "w-custom", block: "b2", long: true } });
    await answer({ result: true });
    // A switch says nothing when it worked (only starts do).
    expect(fakeDeck.actions.toast).toHaveBeenCalledTimes(1);
    // Never the PC's own commands with a target.
    expect(sent.map((m) => m.method)).not.toContain("shortcut.run");
    expect(sent.map((m) => m.method)).not.toContain("power.action");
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
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Für dieses Gerät nicht freigegeben – am PC unter Geräte & Layouts → „Demo-Pixel“ → Rechte bzw. Datenbereiche freigeben.");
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

  it("keeps the music row whole on a small idle card: the note gives way, the row never shrinks", () => {
    const rules = cssRules(readFileSync(join(__dirname, "..", "widgets", "deviceMusic.css"), "utf8"));
    // Selectors as cssRules writes them (combinators with a space on each side).
    const rule = (selector: string) => rules.find((r) => r.selector === selector.replace(/\s*([>+~])\s*/g, " $1 ").trim())?.declarations ?? [];
    expect(rule(".media-rest:has(> .device-music) > .media-rest-art")).toContainEqual({ prop: "display", value: "none", important: false });
    expect(rule(".device-music")).toEqual(expect.arrayContaining([{ prop: "flex-shrink", value: "0", important: false }, { prop: "flex-wrap", value: "nowrap", important: false }]));
    expect(rule(".media-rest .device-music > button")).toEqual(expect.arrayContaining([{ prop: "min-height", value: "44px", important: false }, { prop: "height", value: "44px", important: false }]));
    expect(rules.flatMap((r) => r.declarations.map((d) => d.prop)).filter((p) => p.startsWith("-webkit-") || p.startsWith("-ms-"))).toEqual([]);
  });

  it("offers to resume and the music apps on an idle card with the tier, by id only", async () => {
    fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, mediaLast: { title: "Lied", appName: "Demo Music" } } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "media.apps"
      ? [{ id: "demo-music", name: "Demo Music", icon: null, running: false }] : undefined);
    // The idle card as the gate gives it to a Launch device (happy-dom has no card size for MediaCard).
    const idleCard = (launch: boolean) => render(<DeviceLaunchContext.Provider value={launch}><MediaWidget widget={widget("media")} /></DeviceLaunchContext.Provider>);
    await idleCard(true);
    await click(getByRole("button", "Weiterhören"));
    expect(sent.at(-1)).toMatchObject({ method: "media.resume", args: {} });
    await answer({ result: true });
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Demo Music wird gestartet …");
    await click(getByRole("button", "Demo Music öffnen"));
    expect(sent.at(-1)).toMatchObject({ method: "media.launch", args: { id: "demo-music" } });
    expect(document.querySelector(".media-rest strong")?.textContent).toBe("Keine Wiedergabe");
    cleanup();
    // Without the tier: nothing to start, the card as before.
    await idleCard(false);
    expect(document.querySelector(".media-rest")).not.toBeNull();
    expect(document.querySelector(".device-music")).toBeNull();
    cleanup();
    // The gate gives a Launch device the media widget with every base control (RemoteWidgets.tsx: launchGranted).
    await onPhone("media", "launch");
    expect(placeholder()).toBeNull();
  });
});

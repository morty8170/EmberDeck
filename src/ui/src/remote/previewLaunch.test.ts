// The device center's preview shows a device's launch tiles, PC actions and refusals as the device does: the panel's
// preview host tells the page the shown device's rights with the {t:"scopes"} frame (tier, name, grants; since ruling
// R44 the tier alone decides the launch tiles, over USB or Wi-Fi), and the page takes exactly that, checked field by
// field. Invented windows and data.
import { describe, expect, it, vi } from "vitest";
import { createPreviewHost, PREVIEW_ORIGIN, type PreviewConfig } from "../preview/previewHost";
import { defaultProfile } from "../profile";
import { createSnapshotStore, emptySnapshot } from "../snapshotStore";
import { launchGranted, pcActionsGranted } from "./grants";
import { createPreviewLink } from "./remoteLink";

type Listener = (event: MessageEvent) => void;
function fakeWindow() {
  const listeners = new Set<Listener>();
  const self = {
    location: { origin: PREVIEW_ORIGIN },
    parent: null as unknown,
    posted: [] as unknown[],
    localStorage: { setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() } as unknown as Storage,
    addEventListener: (_name: string, fn: Listener) => { listeners.add(fn); },
    removeEventListener: (_name: string, fn: Listener) => { listeners.delete(fn); },
    // What belongs together comes as one message, a list.
    postMessage: (data: unknown) => { self.posted.push(...[data].flat()); },
    deliver: (data: unknown, source: unknown, origin = PREVIEW_ORIGIN) => { for (const fn of [...listeners]) fn({ data, source, origin } as MessageEvent); },
  };
  self.parent = self;
  return self;
}

describe("rights in the preview", () => {
  it("the host tells the page the shown device's rights, and again when they change", async () => {
    const panel = fakeWindow(), frame = fakeWindow();
    frame.parent = panel;
    const rights = { name: "Testgerät", tier: "launch", haScripts: false, pcActions: false } as const;
    const config: PreviewConfig = { profile: defaultProfile(), layoutId: null, scopes: ["system"], version: "0.0.0", app: null, rights };
    const host = createPreviewHost({ target: () => frame as unknown as Window, events: panel as unknown as Window, store: createSnapshotStore(emptySnapshot),
      call: async () => undefined, onSpectrum: () => () => undefined }, config);
    panel.deliver({ id: "i", method: "init", args: {} }, frame);
    await Promise.resolve();
    const none = { pcControl: false, discordControl: false, agentApprovals: false, files: false };
    expect(frame.posted).toContainEqual({ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "launch", haScripts: false, pcActions: false, ...none });
    frame.posted.length = 0;
    // "PC-Aktionen" switched on in the device centre: the frame hears it at once.
    host.configure({ ...config, rights: { ...rights, tier: "control", pcActions: true } });
    expect(frame.posted).toEqual([{ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "control", haScripts: false, pcActions: true, ...none }]);
    frame.posted.length = 0;
    // The same rights again: nothing new. A typical size without a device: data areas only.
    host.configure({ ...config, rights: { ...rights, tier: "control", pcActions: true } });
    expect(frame.posted).toEqual([]);
    // "PC-Steuerung", "Discord bedienen" and "KI-Freigaben" reach the frame as well (ruling R15).
    host.configure({ ...config, rights: { ...rights, tier: "control", pcActions: true, pcControl: true, agentApprovals: true, files: true } });
    expect(frame.posted).toEqual([{ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "control", haScripts: false, pcActions: true, pcControl: true,
      discordControl: false, agentApprovals: true, files: true }]);
    frame.posted.length = 0;
    host.configure({ ...config, rights: undefined });
    expect(frame.posted).toEqual([{ t: "scopes", scopes: ["system"] }]);
    host.dispose();
  });

  it("one field from the device centre to the page: the preview may what the device may (integration item 1)", async () => {
    // The host's frame goes straight to the page's link, as the panel window and the frame do. "Nur ansehen" operates
    // nothing, "Bedienen" operates, PC actions need their own grant, launch tiles the tier "Programme starten".
    const panel = fakeWindow(), page = fakeWindow();
    page.parent = panel;
    const link = createPreviewLink(page as unknown as Window);
    const toPage = { postMessage: (data: unknown) => page.deliver(data, panel) };
    const rights = { name: "Testgerät", tier: "view", haScripts: false, pcActions: true } as const;
    const config: PreviewConfig = { profile: defaultProfile(), layoutId: null, scopes: ["system", "media"], version: "0.0.0", app: null, rights };
    const host = createPreviewHost({ target: () => toPage as unknown as Window, events: panel as unknown as Window,
      store: createSnapshotStore(emptySnapshot), call: async () => undefined, onSpectrum: () => () => undefined }, config);
    // The frame's window, as the host knows it, asks for its start.
    panel.deliver({ id: "i", method: "init", args: {} }, toPage);
    await Promise.resolve();
    const shown = () => ({ tier: link.get().tier, name: link.get().name, pcActions: pcActionsGranted(link.get()), launch: launchGranted(link.get()), secure: link.get().secure });
    // A stored "PC-Aktionen" does not act under "Nur ansehen" (the host stores it off there anyway, R42).
    expect(shown()).toEqual({ tier: "view", name: "Testgerät", pcActions: false, launch: false, secure: null });
    host.configure({ ...config, rights: { ...rights, tier: "control" } });
    expect(shown()).toEqual({ tier: "control", name: "Testgerät", pcActions: true, launch: false, secure: null });
    host.configure({ ...config, rights: { ...rights, tier: "launch", pcActions: false } });
    expect(shown()).toEqual({ tier: "launch", name: "Testgerät", pcActions: false, launch: true, secure: null });
    // A typical size without a device: nothing known, the page acts and the preview refuses commands itself.
    host.configure({ ...config, rights: undefined });
    expect(shown()).toEqual({ tier: null, name: null, pcActions: false, launch: false, secure: null });
    host.dispose();
  });

  it("the page takes the rights only as sent, field by field, and never a secure link", () => {
    // Review U3, I3: the tier of every paired device reaches the page (a "Nur ansehen" preview shows volumes read-only).
    // Since ruling R44 the tier alone decides the launch tiles: the preview never claims a secure (USB) link.
    const page = fakeWindow(), parent = fakeWindow();
    page.parent = parent;
    const link = createPreviewLink(page as unknown as Window);
    page.deliver({ t: "scopes", scopes: ["system"], name: "Testgerät", tier: "launch", haScripts: true, pcActions: true }, parent);
    expect(link.get()).toMatchObject({ tier: "launch", name: "Testgerät", haScripts: true, pcActions: true, secure: null });
    page.deliver({ t: "scopes", scopes: ["system"] }, parent);
    expect(link.get()).toMatchObject({ tier: null, name: null, haScripts: null, pcActions: null, secure: null });
    // Anything that is not of the right type counts as not known.
    page.deliver({ t: "scopes", scopes: ["system"], name: 5, tier: "admin", haScripts: "yes", pcActions: 1 }, parent);
    expect(link.get()).toMatchObject({ tier: null, name: null, haScripts: null, pcActions: null });
    // A "secure" in the frame is not taken, with any tier.
    page.deliver({ t: "scopes", scopes: ["system"], secure: true, tier: "control" }, parent);
    expect(link.get()).toMatchObject({ secure: null, tier: "control" });
    page.deliver({ t: "scopes", scopes: ["system"], secure: true, tier: "launch" }, parent);
    expect(link.get()).toMatchObject({ secure: null, tier: "launch" });
    // Only the panel parent of its own origin is heard.
    page.deliver({ t: "scopes", scopes: ["system"], tier: "view", pcActions: true }, parent, "https://evil.example");
    expect(link.get()).toMatchObject({ tier: "launch", pcActions: null });
  });
});

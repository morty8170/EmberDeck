// The device center's preview shows a device's launch tiles as the device does: live only for a paired device with the
// tier "Programme starten" whose current session is secure (USB). The panel's preview host tells the page with the
// {t:"scopes"} frame; the page takes exactly that, nothing else it is sent. Invented windows and data.
import { describe, expect, it, vi } from "vitest";
import { createPreviewHost, PREVIEW_ORIGIN, type PreviewConfig } from "../preview/previewHost";
import { defaultProfile } from "../profile";
import { createSnapshotStore, emptySnapshot } from "../snapshotStore";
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
    postMessage: (data: unknown) => { self.posted.push(data); },
    deliver: (data: unknown, source: unknown, origin = PREVIEW_ORIGIN) => { for (const fn of [...listeners]) fn({ data, source, origin } as MessageEvent); },
  };
  self.parent = self;
  return self;
}

describe("launch tiles in the preview", () => {
  it("the host tells the page secure + launch only for such a device, and again when it changes", async () => {
    const panel = fakeWindow(), frame = fakeWindow();
    frame.parent = panel;
    const config: PreviewConfig = { profile: defaultProfile(), layoutId: null, scopes: ["system"], version: "0.0.0", app: null, launch: true };
    const host = createPreviewHost({ target: () => frame as unknown as Window, events: panel as unknown as Window, store: createSnapshotStore(emptySnapshot),
      call: async () => undefined, onSpectrum: () => () => undefined }, config);
    panel.deliver({ id: "i", method: "init", args: {} }, frame);
    await Promise.resolve();
    expect(frame.posted).toContainEqual({ t: "scopes", scopes: ["system"], secure: true, tier: "launch" });
    frame.posted.length = 0;
    host.configure({ ...config, launch: false });
    expect(frame.posted).toEqual([{ t: "scopes", scopes: ["system"] }]);
    host.dispose();
  });

  it("the page takes the tier as sent, and secure only together with launch", () => {
    // Review U3, I3: the tier of every paired device reaches the page (a "Nur ansehen" preview shows volumes read-only);
    // a secure link still counts only for launch tiles over USB.
    const page = fakeWindow(), parent = fakeWindow();
    page.parent = parent;
    const link = createPreviewLink(page as unknown as Window);
    page.deliver({ t: "scopes", scopes: ["system"], secure: true, tier: "launch" }, parent);
    expect(link.get()).toMatchObject({ secure: true, tier: "launch" });
    page.deliver({ t: "scopes", scopes: ["system"] }, parent);
    expect(link.get()).toMatchObject({ secure: null, tier: null });
    page.deliver({ t: "scopes", scopes: ["system"], secure: true, tier: "control" }, parent);
    expect(link.get()).toMatchObject({ secure: null, tier: "control" });
    // Only the panel parent of its own origin is heard.
    page.deliver({ t: "scopes", scopes: ["system"], secure: true, tier: "launch" }, parent, "https://evil.example");
    expect(link.get()).toMatchObject({ secure: null, tier: "control" });
  });
});

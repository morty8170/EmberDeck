// Each wrapper sends its command with exactly its arguments (pattern of commands.test.ts).
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

type Message = { id: string; method: string; args: unknown };
const posted: Message[] = [];
let deliver: (data: unknown) => void = () => undefined;
let api: typeof import("./remoteApi");
beforeAll(async () => {
  vi.stubGlobal("window", {
    chrome: {
      webview: {
        postMessage: (data: Message) => { posted.push(data); },
        addEventListener: (_name: string, handler: (event: { data: unknown }) => void) => { deliver = (data) => handler({ data }); },
      },
    },
  });
  api = await import("./remoteApi");
});
afterAll(() => { vi.unstubAllGlobals(); });

const last = () => { const { method, args } = posted[posted.length - 1]; return { method, args }; };

describe("remote api", () => {
  it("sends each command with its arguments", () => {
    void api.remoteStatus();
    expect(last()).toEqual({ method: "remote.status", args: {} });
    void api.setRemoteUsage("both");
    expect(last()).toEqual({ method: "remote.usage", args: { usage: "both" } });
    void api.configureRemote({ port: 47900, interfaceId: null, startHidden: false, enabled: true });
    expect(last()).toEqual({ method: "remote.configure", args: { port: 47900, interfaceId: null, startHidden: false, enabled: true } });
    void api.remoteFirewall("add");
    expect(last()).toEqual({ method: "remote.firewall", args: { action: "add" } });
    void api.startPairing();
    expect(last()).toEqual({ method: "remote.pair.start", args: {} });
    void api.cancelPairing();
    expect(last()).toEqual({ method: "remote.pair.cancel", args: {} });
    void api.setRemoteDevice({ id: "d1", name: "Testgerät", tier: "control", scopes: ["system", "media"], haScripts: true, layoutId: null });
    expect(last()).toEqual({ method: "remote.device.set", args: { id: "d1", name: "Testgerät", tier: "control", scopes: ["system", "media"], haScripts: true, layoutId: null } });
    void api.setRemoteDevice({ id: "d1", interfaceDesign: null });
    expect(last()).toEqual({ method: "remote.device.set", args: { id: "d1", interfaceDesign: null } });
    void api.identifyRemoteDevice("d1");
    expect(last()).toEqual({ method: "remote.device.identify", args: { id: "d1" } });
    void api.removeRemoteDevice("d1");
    expect(last()).toEqual({ method: "remote.device.remove", args: { id: "d1" } });
    void api.removeAllRemoteDevices();
    expect(last()).toEqual({ method: "remote.device.removeAll", args: {} });
    void api.setRemoteUsb(true);
    expect(last()).toEqual({ method: "remote.usb", args: { enabled: true } });
    void api.chooseAdbFolder();
    expect(last()).toEqual({ method: "remote.adb.choose", args: {} });
  });

  it("resolves with the host's status", async () => {
    const pending = api.remoteStatus();
    const status = { usage: "panel", reason: "notAvailable", devices: [] };
    deliver({ id: posted[posted.length - 1].id, result: status });
    await expect(pending).resolves.toEqual(status);
  });

  it("hands the remote events to the listeners until they stop", () => {
    const states: string[] = [], targets: string[] = [];
    const stopStatus = api.onRemoteStatus((s) => states.push(s.usage));
    const stopOpen = api.onRemoteOpen(({ target }) => targets.push(target));
    deliver({ event: "remote", data: { usage: "devices" } });
    deliver({ event: "remote.open", data: { target: "pair" } });
    stopStatus(); stopOpen();
    deliver({ event: "remote", data: { usage: "both" } });
    deliver({ event: "remote.open", data: { target: "center" } });
    expect(states).toEqual(["devices"]);
    expect(targets).toEqual(["pair"]);
  });
});

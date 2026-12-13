// The phone page's entry (remoteMain.tsx) at load: at the panel's origin it blocks local storage writes at once and,
// outside the device center's marked preview frame, does nothing at all – no transport, no interface, no #pair= read.
// On the PC's network address it is a phone: the QR fragment is taken and removed, the socket transport chosen.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import vector from "./protocol-vector-v1.json";

const started = vi.hoisted(() => ({ calls: [] as { secret: string | null; role: string }[] }));
vi.mock("./RemoteApp", () => ({
  startRemote: (_root: HTMLElement, link: { get(): { role: string } }, secret: string | null) => { started.calls.push({ secret, role: link.get().role }); },
}));

// The pairing secret of the shared test vector (invented bytes 0x20…0x2f).
const secret = vector.secretS;
const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };
function at(url: string) {
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(url);
  document.body.innerHTML = '<div id="root"></div>';
}

beforeEach(() => { vi.resetModules(); started.calls = []; localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("remote entry at load", () => {
  it("stays inert at the panel's origin outside the preview frame, never reads #pair= and blocks local writes", async () => {
    at(`https://emberdeck.local/remote.html#pair=${secret}`);
    await import("../remoteMain");
    await flush();
    const { localWritesAllowed } = await import("../localWrites");
    const { hostRole } = await import("../transport");
    expect(location.hash).toBe(`#pair=${secret}`);
    // Blocked before anything else of the interface loads (how the storage ignores writes: localWrites, preview.test.ts).
    expect(localWritesAllowed()).toBe(false);
    expect(hostRole()).toBe("panel"); // no transport chosen
    expect(started.calls).toEqual([]);
  });

  it("blocks local writes at the panel's origin also with the preview fragment, when the frame is not the device center's", async () => {
    at("https://emberdeck.local/remote.html#preview");
    await import("../remoteMain");
    await flush();
    const { localWritesAllowed } = await import("../localWrites");
    expect(localWritesAllowed()).toBe(false);
    expect(started.calls).toEqual([]);
  });

  it("is a phone on the PC's address: takes the QR secret, removes it from the address and uses the socket", async () => {
    at(`http://192.0.2.10:47823/remote.html#pair=${secret}`);
    await import("../remoteMain");
    await flush();
    const { hostRole, getTransport } = await import("../transport");
    const { localWritesAllowed } = await import("../localWrites");
    expect(location.hash).toBe("");
    expect(hostRole()).toBe("remote");
    expect(getTransport().kind).toBe("socket");
    expect(localWritesAllowed()).toBe(true);
    expect(started.calls).toEqual([{ secret, role: "remote" }]);
  });
});

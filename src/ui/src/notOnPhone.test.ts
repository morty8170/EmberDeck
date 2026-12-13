// The loaders of the lazy parts a phone never loads (notOnPhone.ts) refuse in the device role, so the phone page's start
// budget, which leaves those parts out (bundleBudget.ts, R36), can never hide code a phone runs.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HostRole } from "./transportTypes";

async function asRole(role: HostRole) {
  vi.resetModules();
  const transport = await import("./transport");
  transport.setTransport({ kind: role === "panel" ? "webview" : "socket", send: () => undefined, onMessage: () => undefined, ready: () => true,
    onState: () => () => undefined }, role);
  return (await import("./notOnPhone")).notOnPhone;
}

afterEach(() => { vi.resetModules(); });

describe("parts a phone never loads", () => {
  it("refuses on a phone with an error naming the part, without loading anything", async () => {
    const notOnPhone = await asRole("remote");
    const load = vi.fn(async () => "the setup");
    const loader = notOnPhone("onboarding/Setup.tsx", load);
    await expect(loader()).rejects.toThrow('"onboarding/Setup.tsx" is not part of the phone page');
    expect(load).not.toHaveBeenCalled();
  });

  it("loads on the panel and in the device centre's preview", async () => {
    for (const role of ["panel", "preview"] as const) {
      const notOnPhone = await asRole(role);
      await expect(notOnPhone("devices/DeviceCenter.tsx", async () => "the centre")()).resolves.toBe("the centre");
    }
  });
});

// What a page that is not paired yet asks the PC for once (pairStep.ts): itself, with the screen it shows, and whether the
// page the PC has now is still this one.
import { afterEach, describe, expect, it, vi } from "vitest";
import { askForPage, entryOf } from "./pairStep";

const html = (name: string) => `<!doctype html><html><head><script src="/assets/boot.js"></script><script type="module" crossorigin src="./assets/${name}.js"></script></head></html>`;
const answer = (text: string, ok = true) => vi.fn(async (_path: string, _init?: RequestInit) => ({ ok, text: async () => text }) as Response);
afterEach(() => { vi.useRealTimers(); });

describe("the page asks for itself", () => {
  it("says which screen it shows, in one of two fixed words, and asks past the browser's own store", async () => {
    for (const [step, path] of [["home", "/?step=home"], ["code", "/?step=code"], [null, "/"]] as const) {
      const fetched = answer(html("remote-Ab12Cd34"));
      expect(await askForPage(step, "http://192.0.2.10:47823/assets/remote-Ab12Cd34.js", fetched)).toBe("same");
      expect(fetched.mock.calls).toEqual([[path, expect.objectContaining({ cache: "no-store", credentials: "omit" })]]);
    }
  });

  it("knows a page from before an update by its script", async () => {
    expect(await askForPage("home", "http://192.0.2.10:47823/assets/remote-Ab12Cd34.js", answer(html("remote-Zz98Yy76")))).toBe("other");
    expect(entryOf(html("remote-Ab12Cd34"))).toBe("remote-Ab12Cd34.js");
  });

  it("says nothing it does not know: no PC, a refusal, a page without that script (the development build), a PC that is silent", async () => {
    const own = "http://192.0.2.10:47823/assets/remote-Ab12Cd34.js";
    expect(await askForPage("home", own, vi.fn(async () => { throw new TypeError("offline"); }))).toBe("unknown");
    expect(await askForPage("home", own, answer("busy", false))).toBe("unknown");
    expect(await askForPage("home", own, answer("<html><script type=\"module\" src=\"/src/remoteMain.tsx\"></script></html>"))).toBe("unknown");
    expect(await askForPage("home", undefined, answer(html("remote-Ab12Cd34")))).toBe("unknown");
    vi.useFakeTimers();
    const silent = askForPage("home", own, ((_path: string, init?: RequestInit) => new Promise((_resolve, reject) => { init!.signal!.addEventListener("abort", () => reject(new Error("aborted"))); })));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await silent).toBe("unknown");
  });
});

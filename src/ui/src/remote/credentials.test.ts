import { afterEach, describe, expect, it, vi } from "vitest";
import { clearCredentials, loadCredentials, saveCredentials } from "./credentials";

afterEach(() => { vi.unstubAllGlobals(); });

const key = "A".repeat(43);

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
}

describe("remote credentials", () => {
  it("keeps device and key per origin", () => {
    vi.stubGlobal("localStorage", memoryStorage());
    expect(saveCredentials({ device: "d1", key }, "http://192.0.2.5:47823")).toBe(true);
    expect(loadCredentials("http://192.0.2.5:47823")).toEqual({ device: "d1", key });
    expect(loadCredentials("http://192.0.2.6:47823")).toBeNull();
    clearCredentials("http://192.0.2.5:47823");
    expect(loadCredentials("http://192.0.2.5:47823")).toBeNull();
  });

  // The Android app keeps one key for cable and Wi-Fi in its own storage (window.EmberDeckApp), not per page origin.
  function fakeApp(stored = "") {
    const app = {
      stored,
      info: () => JSON.stringify({ api: 1, version: "1.0.0", code: 1, webview: "124", via: "cable" }),
      loadKey: vi.fn(() => app.stored),
      saveKey: vi.fn((json: string) => { app.stored = json; return true; }),
      clearKey: vi.fn(() => { app.stored = ""; }),
    };
    vi.stubGlobal("EmberDeckApp", app);
    return app;
  }

  it("credentialsUseBridgeWhenPresent: one key for cable and Wi-Fi, whatever the origin", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const app = fakeApp();
    expect(loadCredentials("http://localhost:47823")).toBeNull();
    expect(saveCredentials({ device: "d1", key }, "http://localhost:47823")).toBe(true);
    expect(JSON.parse(app.stored)).toEqual({ device: "d1", key });
    // The same device over Wi-Fi (another origin) finds the same key.
    expect(loadCredentials("http://192.0.2.5:47823")).toEqual({ device: "d1", key });
    // Nothing in the page's own storage: a key there would be a second device.
    expect(storage.getItem("emberdeck.remote.http://localhost:47823")).toBeNull();
    clearCredentials("http://192.0.2.5:47823");
    expect(app.clearKey).toHaveBeenCalled();
    expect(loadCredentials("http://localhost:47823")).toBeNull();
  });

  it("credentialsUseBridgeWhenPresent: a key the app does not accept is not kept in the page's storage; rubbish counts as unpaired", () => {
    // Integration B7 (L1 round 4): code that got into the page during a cable takeover could read a copy in the page's
    // storage without the bridge – with the app the key lives in the app only. The caller keeps it for this page load
    // and tries again (remoteLink.ts).
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const app = fakeApp();
    app.saveKey.mockReturnValue(false);
    expect(saveCredentials({ device: "d1", key }, "o")).toBe(false);
    expect(storage.getItem("emberdeck.remote.o")).toBeNull();
    expect(loadCredentials("o")).toBeNull();
    app.saveKey.mockReturnValue(true);
    app.stored = "not json";
    expect(loadCredentials("p")).toBeNull();
    app.stored = JSON.stringify({ device: "d", key: "short" });
    expect(loadCredentials("p")).toBeNull();
  });

  it("credentialsNeverFromStorageInTheApp: a copy in the page's storage is removed, never used or moved into the app", () => {
    // Nothing of the app ever wrote one (the app is new); a copy there can only be planted or left from a browser test.
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key }));
    const app = fakeApp();
    expect(loadCredentials("http://localhost:47823")).toBeNull();
    expect(app.saveKey).not.toHaveBeenCalled();
    expect(storage.getItem("emberdeck.remote.http://localhost:47823")).toBeNull();
    // Forgetting empties both.
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key }));
    clearCredentials("http://localhost:47823");
    expect(storage.getItem("emberdeck.remote.http://localhost:47823")).toBeNull();
    expect(app.clearKey).toHaveBeenCalled();
    // The app's own key is read once per call (the page reads it once per load: remoteLink.ts) and wins.
    app.stored = JSON.stringify({ device: "app", key });
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key: "B".repeat(43) }));
    app.loadKey.mockClear();
    expect(loadCredentials("http://localhost:47823")).toEqual({ device: "app", key });
    expect(app.loadKey).toHaveBeenCalledTimes(1);
    expect(app.saveKey).not.toHaveBeenCalled();
  });

  it("counts as unpaired when the storage is missing, throws or holds rubbish", () => {
    expect(loadCredentials("http://192.0.2.5:47823")).toBeNull();
    expect(saveCredentials({ device: "d", key: "k" }, "x")).toBe(false);
    const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } };
    vi.stubGlobal("localStorage", broken);
    expect(loadCredentials("o")).toBeNull();
    expect(saveCredentials({ device: "d", key: "k" }, "o")).toBe(false);
    expect(() => clearCredentials("o")).not.toThrow();
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    store.setItem("emberdeck.remote.o", "{\"device\":1}");
    expect(loadCredentials("o")).toBeNull();
    store.setItem("emberdeck.remote.o", JSON.stringify({ device: "d", key: "short" }));
    expect(loadCredentials("o")).toBeNull();
    store.setItem("emberdeck.remote.o", "not json");
    expect(loadCredentials("o")).toBeNull();
  });
});

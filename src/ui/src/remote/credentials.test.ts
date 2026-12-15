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

  it("credentialsUseBridgeWhenPresent: a key the app does not accept stays in the page's storage; rubbish counts as unpaired", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    const app = fakeApp();
    app.saveKey.mockReturnValue(false);
    expect(saveCredentials({ device: "d1", key }, "o")).toBe(true);
    expect(loadCredentials("o")).toEqual({ device: "d1", key });
    app.saveKey.mockReturnValue(true);
    app.stored = "not json";
    expect(loadCredentials("p")).toBeNull();
    app.stored = JSON.stringify({ device: "d", key: "short" });
    expect(loadCredentials("p")).toBeNull();
  });

  it("credentialsMoveFromStorageToBridgeOnce: a key from before the app moves into it and stays out of the storage", () => {
    const storage = memoryStorage();
    vi.stubGlobal("localStorage", storage);
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key }));
    const app = fakeApp();
    expect(loadCredentials("http://localhost:47823")).toEqual({ device: "old", key });
    expect(JSON.parse(app.stored)).toEqual({ device: "old", key });
    expect(storage.getItem("emberdeck.remote.http://localhost:47823")).toBeNull();
    // Forgetting empties both: the old copy cannot come back as a second pairing.
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key }));
    clearCredentials("http://localhost:47823");
    expect(storage.getItem("emberdeck.remote.http://localhost:47823")).toBeNull();
    expect(loadCredentials("http://localhost:47823")).toBeNull();
    // The app's own key wins over a stored one and is never overwritten by it.
    app.stored = JSON.stringify({ device: "app", key });
    storage.setItem("emberdeck.remote.http://localhost:47823", JSON.stringify({ device: "old", key: "B".repeat(43) }));
    expect(loadCredentials("http://localhost:47823")).toEqual({ device: "app", key });
    expect(app.saveKey).toHaveBeenCalledTimes(1);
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

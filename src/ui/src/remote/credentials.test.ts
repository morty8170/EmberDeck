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

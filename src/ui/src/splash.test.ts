import { afterEach, describe, expect, it, vi } from "vitest";
import { shouldShowSplash } from "./Splash";

function storage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("startup animation", () => {
  // StrictMode (dev build, component tests) calls a state initialiser twice; the answer must not change on the second call.
  it("gives the same answer however often it is asked during one start", () => {
    vi.stubGlobal("sessionStorage", storage());
    vi.stubGlobal("localStorage", storage());
    expect([shouldShowSplash(), shouldShowSplash(), shouldShowSplash()]).toEqual([true, true, true]);
  });
});

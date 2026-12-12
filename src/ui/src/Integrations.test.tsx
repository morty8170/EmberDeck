// Component test (happy-dom, no host): "Speichern und prüfen" for the market keys sends the key to the host, which
// checks it with the provider, and the message says what happened (checked and saved, Twelve Data with today's
// requests left). A refused key arrives as an error from the host and never shows "saved". Invented values only.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeck: () => deck.value,
  useDeckActions: () => deck.value,
  useProfile: () => deck.value.profile,
}));

import { defaultProfile } from "./profile";
import { OnlineServices, type Integrations } from "./Integrations";
import { keyCheckMessage } from "./keyCheck";
import { setLanguage } from "./i18n";

const invented = "k".repeat(20); // obviously not a real key
const status = (check?: Integrations["check"]): Integrations => ({
  github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false },
  spotify: { connected: false, redirectUri: "http://127.0.0.1:43819/callback", signingIn: false }, discordText: { enabled: false },
  ...(check !== undefined ? { check } : {}),
});

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  setLanguage("de");
});
async function render(node: ReactNode) {
  await act(async () => { root.render(node); });
  await act(async () => { await Promise.resolve(); });
}

/** Types the key into the field with this label and presses its "Speichern und prüfen". */
async function save(label: string, key: string) {
  const field = [...container.querySelectorAll("label.field")].find((l) => l.firstChild?.textContent === label)!;
  const input = field.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, key);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const button = [...field.nextElementSibling!.querySelectorAll("button")].find((b) => b.textContent?.includes("Speichern und prüfen"))!;
  expect(button.disabled).toBe(false);
  await act(async () => { button.click(); });
  await act(async () => { await Promise.resolve(); });
}

describe("market keys in the online services", () => {
  it("says the Twelve Data key was checked, with the requests left today", async () => {
    const toast = vi.fn();
    const run = vi.fn(async (method: string) => method === "integrations.set" ? status({ service: "twelvedata", used: 3, limit: 800 }) : status());
    deck.value = { run, toast, update: vi.fn(), profile: defaultProfile() };
    await render(<OnlineServices />);
    await save("Twelve-Data-Schlüssel", invented);
    expect(run).toHaveBeenCalledWith("integrations.set", { service: "twelvedata", key: invented });
    expect(toast).toHaveBeenCalledWith("Twelve-Data-Schlüssel geprüft und gespeichert. Heute noch 797 von 800 Abfragen.");
  });

  it("shows no success when the host refuses the key", async () => {
    const toast = vi.fn();
    // A refused key: the host throws, the bridge reports the error itself and run() returns nothing.
    const run = vi.fn(async (method: string) => method === "integrations.set" ? undefined : status());
    deck.value = { run, toast, update: vi.fn(), profile: defaultProfile() };
    await render(<OnlineServices />);
    await save("CoinGecko-Schlüssel (optional)", invented);
    expect(run).toHaveBeenCalledWith("integrations.set", { service: "coingecko", key: invented });
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("key check message", () => {
  it("names the provider, and Twelve Data's usage only when it is known", () => {
    expect(keyCheckMessage("coingecko", { service: "coingecko" })).toBe("CoinGecko-Schlüssel geprüft und gespeichert.");
    expect(keyCheckMessage("twelvedata", { service: "twelvedata", used: null, limit: null })).toBe("Twelve-Data-Schlüssel geprüft und gespeichert.");
    expect(keyCheckMessage("twelvedata", { service: "twelvedata", used: 900, limit: 800 })).toContain("Heute noch 0 von 800");
    setLanguage("en");
    expect(keyCheckMessage("twelvedata", { service: "twelvedata", used: 3, limit: 800 })).toBe("Twelve Data key checked and saved. 797 of 800 requests left today.");
  });
});

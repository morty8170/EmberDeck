// Component test (happy-dom, no host): "Speichern und prüfen" for the market keys sends the key to the host, which
// checks it with the provider, and the message says what happened (checked and saved, Twelve Data with today's
// requests left). A refused key arrives as an error from the host and never shows "saved". Invented values only.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "./types";

const deck = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("./DeckContext", () => ({
  useDeck: () => deck.value,
  useDeckActions: () => deck.value,
  useProfile: () => deck.value.profile,
  useSnapshot: <T,>(read: (snapshot: Snapshot) => T) => read(deck.value.snapshot as Snapshot),
}));

import { defaultProfile } from "./profile";
import type { Integrations } from "./Integrations";
import { IntegrationCard, OnlineServices } from "./OnlineServices";
import { AgentSettings } from "./AgentSettings";
import { spotifyUsable } from "./Spotify";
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
  vi.useRealTimers();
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

describe("connection status in settings", () => {
  const service = (name: string) => [...container.querySelectorAll("details.pref-service")]
    .find((el) => el.querySelector("summary strong")?.textContent === name)!;

  it("puts all green local and online services first in tab order, leaving errors below", async () => {
    const data = status();
    data.steam.key = true;
    data.github = { authenticated: true, remaining: 0 };
    const profile = defaultProfile();
    profile.settings.discordText = true;
    deck.value = { snapshot: { discord: { ready: true, text: { enabled: true, granted: true, refused: false } } }, run: async () => data, profile };
    await render(<OnlineServices>
      <IntegrationCard icon={null} title="Artwork" state="off">{null}</IntegrationCard>
      <IntegrationCard icon={null} title="Discord" state="ok" ok>{null}</IntegrationCard>
    </OnlineServices>);
    const cards = [...container.querySelectorAll("details.pref-service")];
    expect(cards.map((card) => card.getAttribute("data-state"))).toEqual(["ok", "ok", "ok", "off", "warn", "off", "off"]);
    expect(cards.slice(0, 3).map((card) => card.querySelector("strong")?.textContent)).toEqual(["Discord", "Steam-Freunde", "Discord-Textkanäle"]);
  });

  it("prioritises a Spotify refusal over the saved token and hides the connected banner", async () => {
    const data = status();
    Object.assign(data.spotify, { clientId: invented, connected: true, problem: "notAllowedUser" });
    deck.value = { snapshot: {}, run: async () => data, profile: defaultProfile() };
    await render(<OnlineServices />);
    const spotify = service("Spotify");
    expect(spotify.getAttribute("data-state")).toBe("warn");
    expect(spotify.querySelector("summary")?.textContent).toContain("Verbindung fehlgeschlagen");
    expect(spotify.querySelector(".connected-banner")).toBeNull();
  });

  it("keeps Spotify connected when only a new sign-in failed, and says what the note below is about", async () => {
    for (const problem of ["timeout", "denied", "portBusy", "redirectUri", "rateLimited", "unknown"] as const) {
      const data = status();
      Object.assign(data.spotify, { clientId: invented, connected: true, user: "Sample", problem });
      deck.value = { snapshot: {}, run: async () => data, profile: defaultProfile() };
      await render(<OnlineServices key={problem} />);
      const spotify = service("Spotify");
      expect(spotify.getAttribute("data-state"), problem).toBe("ok");
      expect(spotify.querySelector("summary")?.textContent).toContain("Verbunden · Sample");
      expect(spotify.querySelector(".connected-banner")).not.toBeNull();
      expect(spotify.textContent).toContain("Spotify bleibt verbunden.");
      // Heart, queue and library stay as well.
      expect(spotifyUsable(data.spotify)).toBe(true);
    }
    expect(spotifyUsable({ connected: true, problem: "ownerNoPremium", signingIn: false })).toBe(false);
    expect(spotifyUsable({ connected: true, problem: "ownerNoPremium", signingIn: true })).toBe(true);
    expect(spotifyUsable({ connected: false, problem: null, signingIn: false })).toBe(false);
  });

  it("shows Discord's text channels as on only when Discord allowed them", async () => {
    const profile = defaultProfile();
    profile.settings.discordText = true;
    const shown = async (text: object | undefined, ready = true) => {
      deck.value = { snapshot: { discord: { ready, text } }, run: async () => status(), profile };
      await render(<OnlineServices key={JSON.stringify([text, ready])} />);
      const card = service("Discord-Textkanäle");
      return [card.getAttribute("data-state"), card.querySelector("[role=status]")!.textContent];
    };
    expect(await shown({ enabled: true, granted: true, refused: false })).toEqual(["ok", "An"]);
    expect(await shown({ enabled: true, granted: false, refused: true })).toEqual(["warn", "Von Discord abgelehnt"]);
    expect(await shown({ enabled: true, granted: false, refused: false })).toEqual(["off", "An · wartet auf Discord"]);
    expect(await shown(undefined, false)).toEqual(["off", "An · wartet auf Discord"]);
    delete profile.settings.discordText;
    expect(await shown({ enabled: false, granted: false, refused: true })).toEqual(["off", "Aus"]);
  });

  it("keeps an open card and what was typed there when the services' answer arrives", async () => {
    let answer: (value: Integrations) => void = () => undefined;
    vi.resetModules();
    const fresh = await import("./OnlineServices");
    deck.value = { snapshot: {}, run: () => new Promise((resolve) => { answer = resolve; }), profile: defaultProfile() };
    await render(<fresh.OnlineServices><fresh.IntegrationCard icon={null} title="Artwork" state="off"><input /></fresh.IntegrationCard></fresh.OnlineServices>);
    expect(container.textContent).toContain("Wird geladen …");
    const card = service("Artwork") as HTMLDetailsElement;
    card.open = true;
    card.querySelector("input")!.value = "1234";
    await act(async () => { answer(status()); });
    expect(service("GitHub")).toBeTruthy();
    expect(service("Artwork")).toBe(card);
    expect([card.open, card.querySelector("input")!.value]).toEqual([true, "1234"]);
  });

  it("says that GitHub refused the stored token, and still offers to replace or remove it", async () => {
    const data = status();
    data.github = { authenticated: false, rejected: true, remaining: 0 };
    deck.value = { snapshot: {}, run: async () => data, profile: defaultProfile() };
    await render(<OnlineServices />);
    const github = service("GitHub");
    expect(github.getAttribute("data-state")).toBe("warn");
    expect(github.querySelector("[role=status]")?.textContent).toBe("Token abgelehnt");
    expect([...github.querySelectorAll("button")].map((b) => b.textContent)).toEqual(expect.arrayContaining(["Ersetzen", "Entfernen"]));
  });

  it("expires the cached GitHub quota while the panel stays open, without another request", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(1_800_000_000_000);
    const data = status();
    data.github = { authenticated: true, limit: 5000, remaining: 0, reset: 1_800_000_001 };
    const run = vi.fn(async () => data);
    deck.value = { snapshot: {}, run, profile: defaultProfile() };
    await render(<OnlineServices />);
    expect(service("GitHub").getAttribute("data-state")).toBe("warn");
    expect(service("GitHub").textContent).toContain("Noch 0 von 5000");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(service("GitHub").getAttribute("data-state")).toBe("ok");
    expect(service("GitHub").textContent).not.toContain("Noch 0 von 5000");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Nicht verbunden", "", "off", "Nicht verbunden", undefined],
    ["Nicht verbunden", "previous", "warn", "Nicht verbunden", "chatgpt"],
    ["Verbunden", "active", "ok", "Verbunden", "chatgpt"],
    ["Bereit (pausiert)", "idle", "ok", "Bereit (pausiert)", "chatgpt"],
    ["Verbunden", "active", "off", "Ohne ChatGPT-Anmeldung", undefined],
    ["Verbunden", "active", "off", "Ohne ChatGPT-Anmeldung", "apiKey"],
  ])("shows Codex %s with connection '%s' as %s (%s, account %s)", async (status, connectionId, state, text, type) => {
    deck.value = { profile: defaultProfile(), snapshot: { codex: { status, connectionId, account: type && { type } }, claude: { status: "Nicht verbunden" } } };
    await render(<AgentSettings />);
    expect(container.querySelector(".agent-connection [role=status]")?.classList.contains("state-" + state)).toBe(true);
    expect(container.querySelector(".agent-connection [role=status]")?.textContent).toBe(text);
  });
});

describe("market keys in the online services", () => {
  it("says the Twelve Data key was checked, with the requests left today", async () => {
    const toast = vi.fn();
    const run = vi.fn(async (method: string) => method === "integrations.set" ? status({ service: "twelvedata", used: 3, limit: 800 }) : status());
    deck.value = { snapshot: {}, run, toast, update: vi.fn(), profile: defaultProfile() };
    await render(<OnlineServices />);
    await save("Twelve-Data-Schlüssel", invented);
    expect(run).toHaveBeenCalledWith("integrations.set", { service: "twelvedata", key: invented });
    expect(toast).toHaveBeenCalledWith("Twelve-Data-Schlüssel geprüft und gespeichert. Heute noch 797 von 800 Abfragen.");
  });

  it("shows no success when the host refuses the key", async () => {
    const toast = vi.fn();
    // A refused key: the host throws, the bridge reports the error itself and run() returns nothing.
    const run = vi.fn(async (method: string) => method === "integrations.set" ? undefined : status());
    deck.value = { snapshot: {}, run, toast, update: vi.fn(), profile: defaultProfile() };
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

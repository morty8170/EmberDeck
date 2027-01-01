// Spotify library without a connected account (happy-dom, host faked): the host answers every part with its empty
// state and `connected: false` instead of an error (so a dashboard without Spotify leaves no error in the log). The
// library still names the reason in each tab, as it did when the host answered with the error.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./bridge", async (original) => ({
  ...(await original<object>()),
  nativeAvailable: () => true,
  subscribe: () => () => undefined,
  // The answers of SpotifyService.NotConnected.
  call: async (method: string, args?: { part?: string }) => {
    if (method !== "spotify.read") return true;
    if (args?.part === "player") return { active: false, playing: false, device: null, track: null, liked: null, connected: false };
    if (args?.part === "queue") return { current: null, items: [], connected: false };
    return { items: [], connected: false };
  },
}));
vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { isSpotifySource, setSpotifyStatus, SpotifyLibrary, useSpotifyConnected } from "./Spotify";
import type { Integrations } from "./Integrations";
import { OnlineServices } from "./OnlineServices";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, click, getByRole, render, settle as settleOnce } from "./test/dom";
import { act } from "react";

beforeEach(() => fakeDeck.reset());
afterEach(cleanup);
// The tabs read after a zero timeout (search waits for typing), so one macrotask first.
const settle = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); }); await settleOnce(); };

// Settings → Integrations → Spotify names the cause the host found and shows the checklist (invented client ID).
const REDIRECT = "http://127.0.0.1:43819/callback";
const spotifyStatus = (spotify: Partial<Integrations["spotify"]>): Integrations => ({
  github: { authenticated: false }, markets: { coingecko: false, twelvedata: false }, steam: { key: false }, discordText: { enabled: false },
  spotify: { clientId: "263b" + "0".repeat(28), connected: false, redirectUri: REDIRECT, signingIn: false, ...spotify },
});
const showStatus = (status: Integrations) => fakeDeck.actions.run.mockImplementation(async (method) => (method === "integrations.status" || method === "integrations.set" ? status : undefined));
const helpText = () => document.querySelector(".spotify-help")?.textContent ?? "";

describe("Spotify settings explain what to fix", () => {
  it("showsCauseAndChecklistForRedirect", async () => {
    showStatus(spotifyStatus({ problem: "redirectUri" }));
    await render(<OnlineServices />);
    await settle();
    const help = document.querySelector(".spotify-help")!;
    expect(help.textContent).toContain("redirect_uri: Not matching configuration");
    const items = [...help.querySelectorAll("li")].map((li) => li.textContent ?? "");
    expect(items).toHaveLength(6);
    expect(items[1]).toMatch(/^Ursache: .*„Add“.*„Save“.*http:\/\/127\.0\.0\.1:43819\/callback$/);
    expect(items.filter((i) => i.startsWith("Ursache:"))).toHaveLength(1);
    expect(items[0]).toContain("Web API");
    expect(items[2]).toContain("263b…");
    expect(items[3]).toContain("User Management");
    expect(items[4]).toContain("Premium");
    expect(items[5]).toContain("nur eine App");
    expect(getByRole("button", "Spotify-Einstellungen prüfen", help)).toBeTruthy();
    expect(getByRole("button", "Weiterleitungs-URI kopieren", help)).toBeTruthy();
  });

  it("showsUserManagementForNotAllowedUser", async () => {
    showStatus(spotifyStatus({ connected: true, problem: "notAllowedUser" }));
    await render(<OnlineServices />);
    await settle();
    const items = [...document.querySelectorAll(".spotify-help li")].map((li) => li.textContent ?? "");
    expect(helpText()).toContain("nicht freigegeben");
    expect(items[3]).toMatch(/^Ursache: .*User Management/);
    expect(items.filter((i) => i.startsWith("Ursache:"))).toHaveLength(1);
  });

  it("names the waiting browser page when Spotify does not answer", async () => {
    showStatus(spotifyStatus({ waiting: true }));
    await render(<OnlineServices />);
    await settle();
    expect(helpText()).toContain("Not matching configuration");
    expect(helpText()).toContain("INVALID_CLIENT: Invalid client");
    expect(helpText()).not.toContain("Ursache:");
  });

  it("starts the check of the settings and shows its result", async () => {
    showStatus(spotifyStatus({ problem: "redirectUri" }));
    await render(<OnlineServices />);
    await settle();
    showStatus(spotifyStatus({ problem: null, checked: true }));
    await click(getByRole("button", "Spotify-Einstellungen prüfen"));
    await settle();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("integrations.set", { service: "spotify", check: true });
    expect(helpText()).toContain("meldet Spotify keinen Fehler");
  });

  it("shows nothing extra while all is quiet", async () => {
    showStatus(spotifyStatus({}));
    await render(<OnlineServices />);
    await settle();
    expect(document.querySelector(".spotify-help")).toBeNull();
  });
});

describe("Spotify library without an account", () => {
  it("recognises the player by app name and removes a stale connected status after the host reports disconnect", async () => {
    expect(isSpotifySource({ source: "opaque-handle", appName: "Spotify" })).toBe(true);
    setSpotifyStatus({ connected: true, redirectUri: REDIRECT, signingIn: false });
    const said: boolean[] = [];
    function Account() { said.push(useSpotifyConnected()); return null; }
    await render(<><Account /><SpotifyLibrary onClose={() => undefined} /></>);
    await settle();
    expect([said[0], said.at(-1)]).toEqual([true, false]);
    expect(document.querySelector(".info-box.warn")?.textContent).toBe("Spotify ist nicht verbunden.");
  });

  it("names the reason in the tabs instead of an empty list", async () => {
    await render(<SpotifyLibrary onClose={() => undefined} />);
    await settle();
    expect(document.querySelector(".info-box.warn")?.textContent).toBe("Spotify ist nicht verbunden.");
    expect(document.body.textContent).not.toContain("Die Warteschlange ist leer.");
    await click(getByRole("tab", "Playlists"));
    await settle();
    expect(document.querySelector(".info-box.warn")?.textContent).toBe("Spotify ist nicht verbunden.");
    expect(document.querySelector(".sp-now")).toBeNull();
    expect(fakeDeck.actions.toast).not.toHaveBeenCalled();
  });
});

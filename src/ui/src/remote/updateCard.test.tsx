// The update card of a phone or tablet: offers exactly the version the PC has ready, starts it with one tap, says why when it
// did not start, never hangs when the link drops, and leaves with "Später" until the next morning or a newer version. Versions
// are invented; the PC's answers are played (`run` of the deck), nothing is installed.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { setLanguage } from "../i18n";
import { cssRules } from "../test/cssRules";
import { cleanup, click, focus, getByRole, key, queryByRole, render, settle } from "../test/dom";
import { fakeDeck } from "../test/fakeDeck";
import type { TransportState } from "../transport";
import type { UpdateOffer } from "../types";
import type { LinkState, RemoteLink } from "./remoteLink";
import { SETTLE_MS, UpdateCard } from "./UpdateCard";
import { RemoteLinkContext } from "./useLink";

const evening = new Date(2026, 11, 24, 21, 15);
const offer = (over: Partial<UpdateOffer> = {}): UpdateOffer => ({ version: "1.2.3", state: "ready", confirm: false, ...over });

/** A command the card sent, as DeckActions.run gets it, and its answer. */
interface Sent { method: string; args: unknown; failed: (text: string) => void; answer: (result?: unknown) => void }
let sent: Sent[];
let linkState: TransportState;
let updating: boolean[];
const link = { get: () => ({ state: linkState }) as LinkState, subscribe: () => () => undefined, setUpdating: (on: boolean) => { updating.push(on); } } as unknown as RemoteLink;
const show = (value?: UpdateOffer) => render(<RemoteLinkContext.Provider value={link}><UpdateCard offer={value} /></RemoteLinkContext.Provider>);
const card = () => document.querySelector(".device-update");
/** The dimmed layer behind it. */
const beside = () => document.querySelector(".hint-backdrop");
const text = () => card()?.querySelector("p")?.textContent ?? null;
const later = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };
/** Past the first moment, in which a tap was still meant for the dashboard. */
const read = () => later(500);
const answer = async ({ result, error }: { result?: unknown; error?: string }) => {
  const { failed, answer: give } = sent.at(-1)!;
  await act(async () => { if (error) failed(error); give(result); });
  await settle();
};
/** The link ends before the answer: the bridge fails every command that waits. */
const drop = async () => { linkState = "closed"; await answer({ error: "Verbindung zum PC getrennt." }); };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(evening);
  localStorage.clear();
  fakeDeck.reset();
  sent = []; updating = []; linkState = "open";
  const run = (method: string, args: unknown, { failed }: Pick<Sent, "failed">) => new Promise((give) => { sent.push({ method, args, failed, answer: give }); });
  fakeDeck.actions.run.mockImplementation(run as never);
});
afterEach(() => { cleanup(); vi.useRealTimers(); setLanguage("de"); });

describe("an update that waits on the PC", () => {
  it("is offered with its version and two equal buttons, as a named region that takes no focus", async () => {
    await show(offer());
    const region = getByRole("region", "EmberDeck 1.2.3 ist bereit");
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(getByRole("heading").textContent).toBe("EmberDeck 1.2.3 ist bereit");
    expect(text()).toBe("Das Update ist schon geladen. EmberDeck startet dabei kurz neu.");
    expect([...card()!.querySelectorAll(".even-row > button")].map((b) => b.textContent)).toEqual(["Später", "Jetzt installieren"]);
    expect(document.activeElement).toBe(document.body);
    expect(updating).not.toContain(true);
  });

  it("says that Windows asks on the PC when EmberDeck is installed for all users", async () => {
    await show(offer({ confirm: true }));
    expect(text()).toBe("Das Update ist schon geladen. Windows fragt danach am PC einmal nach.");
    await read();
    await click(getByRole("button", "Jetzt installieren"));
    expect(text()).toBe("Windows fragt am PC einmal nach. Bitte dort bestätigen.");
  });

  it("speaks English", async () => {
    setLanguage("en");
    await show(offer());
    expect(card()!.textContent).toBe("EmberDeck 1.2.3 is readyThe update is already downloaded. EmberDeck restarts briefly.LaterInstall now");
    await show(offer({ state: "installing" }));
    expect(card()!.textContent).toBe("Updating EmberDeck …This page reconnects by itself afterwards.");
  });

  it("installs exactly the version it shows, once", async () => {
    await show(offer());
    await read();
    const button = getByRole("button", "Jetzt installieren");
    await click(button);
    await click(button);
    expect(sent.map(({ method, args }) => ({ method, args }))).toEqual([{ method: "update.install", args: { version: "1.2.3" } }]);
    expect(getByRole("region").getAttribute("aria-label")).toBe("EmberDeck wird aktualisiert …");
    expect(text()).toBe("Diese Seite verbindet sich danach von selbst.");
    expect(card()!.querySelector("button")).toBeNull();
    // A link that ends from now on ends for the update (ConnectionState.tsx).
    expect(updating.at(-1)).toBe(true);
  });

  it("does nothing on a tap that was meant for what was there a moment ago", async () => {
    const both = async () => { for (const name of ["Jetzt installieren", "Später"]) await click(getByRole("button", name)); };
    // The dashboard as the card appears.
    await show(offer());
    await both();
    // A sheet that lay over it: the second tap of the double tap that closed it.
    await read();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await both();
    expect(card()).not.toBeNull();
    expect(sent).toEqual([]);
    // A finger on the card itself is meant for it.
    await read();
    card()!.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await click(getByRole("button", "Jetzt installieren"));
    expect(sent).toHaveLength(1);
  });
});

describe("an installation", () => {
  const start = async (value = offer()) => { await show(value); await read(); await click(getByRole("button", "Jetzt installieren")); };

  it("that the PC refuses says why and is offered once more, with the keyboard where it was", async () => {
    await show(offer({ confirm: true }));
    await read();
    await focus(getByRole("button", "Jetzt installieren"));
    await click(getByRole("button", "Jetzt installieren"));
    await answer({ error: "Der PC ist gesperrt. Bitte zuerst entsperren: Windows fragt dort einmal nach." });
    expect(getByRole("region").getAttribute("aria-label")).toBe("Update nicht gestartet");
    expect(text()).toBe("Der PC ist gesperrt. Bitte zuerst entsperren: Windows fragt dort einmal nach.");
    expect(document.activeElement?.textContent).toBe("Jetzt installieren");
    expect(updating.at(-1)).toBe(false);
    await read();
    await click(getByRole("button", "Jetzt installieren"));
    expect(sent).toHaveLength(2);
    await answer({ error: "Das Update hat nicht geklappt. Am PC ist alles wie vorher." });
    // Read and not answered: the plain offer again.
    await later(SETTLE_MS);
    expect(text()).toBe("Das Update ist schon geladen. Windows fragt danach am PC einmal nach.");
  });

  it("refused for a game says so although the offer is gone a moment later, and does not stay for good", async () => {
    await start();
    await answer({ error: "Am PC läuft gerade ein Spiel. Bitte danach installieren." });
    await show(undefined);
    expect(text()).toBe("Am PC läuft gerade ein Spiel. Bitte danach installieren.");
    expect([...card()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Schließen"]);
    await read();
    await click(getByRole("button", "Schließen"));
    expect(card()).toBeNull();
    // "Schließen" puts nothing off: after the game it is offered again.
    await show(offer());
    expect(text()).toContain("schon geladen");
    await read();
    await click(getByRole("button", "Jetzt installieren"));
    await answer({ error: "Dieses Update ist nicht mehr bereit." });
    await show(undefined);
    await later(SETTLE_MS);
    expect(card()).toBeNull();
    // A newer version is not blamed for the old one's refusal.
    await start();
    await answer({ error: "Dieses Update ist nicht mehr bereit." });
    await show(offer({ version: "1.3.0" }));
    expect(getByRole("heading").textContent).toBe("EmberDeck 1.3.0 ist bereit");
  });

  it("whose link ends says nothing of its own: the page's connection card goes on, and after it the PC's state counts", async () => {
    await start();
    await drop();
    expect(text()).toBe("Diese Seite verbindet sich danach von selbst.");
    expect(updating.at(-1)).toBe(true);
    // RemoteApp takes the card away without a link; back on the same version, the PC says how it went.
    cleanup();
    linkState = "open";
    await show(offer({ state: "failed" }));
    expect(text()).toBe("Beim letzten Mal hat es nicht geklappt. Du kannst es noch einmal versuchen.");
    expect(updating.at(-1)).toBe(false);
    await show(offer({ state: "failed", confirm: true }));
    expect(text()).toBe("Beim letzten Mal hat es nicht geklappt. Windows fragt am PC nach: Bitte dort „Ja“ wählen.");
    expect(getByRole("button", "Jetzt installieren")).toBeTruthy();
  });

  it("started elsewhere shows here too, and ends here as it ends on the PC", async () => {
    await show(offer({ state: "installing", confirm: true }));
    expect(text()).toBe("Windows fragt am PC einmal nach. Bitte dort bestätigen.");
    expect(card()!.querySelector("button")).toBeNull();
    expect(updating.at(-1)).toBe(true);
    await show(offer({ state: "failed", confirm: true }));
    expect(getByRole("button", "Jetzt installieren")).toBeTruthy();
    expect(updating.at(-1)).toBe(false);
    await show(undefined);
    expect(card()).toBeNull();
  });

  it("the PC took over is followed by the PC's state, and is offered again when nothing comes of it", async () => {
    await start();
    await answer({ result: { status: "installing" } });
    expect(text()).toBe("Diese Seite verbindet sich danach von selbst.");
    // The PC's state says the same, then that it did not work out.
    await show(offer({ state: "installing" }));
    await show(offer({ state: "failed" }));
    expect(getByRole("button", "Jetzt installieren")).toBeTruthy();
    // No state at all (this device's right went meanwhile, an update that comes by itself now): not for ever.
    await read();
    await click(getByRole("button", "Jetzt installieren"));
    await answer({ result: { status: "installing" } });
    await show(undefined);
    expect(card()).not.toBeNull();
    await later(SETTLE_MS);
    expect(card()).toBeNull();
    expect(updating.at(-1)).toBe(false);
  });
});

describe("„Später“", () => {
  const key1 = () => `emberdeck.remote.update.${location.origin}`;
  const putOff = async () => { await read(); await click(getByRole("button", "Später")); };

  it("keeps this version away on this device until the next morning, and says so", async () => {
    await show(offer());
    await putOff();
    expect(card()).toBeNull();
    expect(fakeDeck.actions.worked).toHaveBeenCalledWith("EmberDeck erinnert dich morgen wieder.");
    expect(sent).toEqual([]);
    // Also after the page was loaded again, and whatever the PC says about this version meanwhile.
    cleanup();
    await show(offer({ state: "failed" }));
    expect(card()).toBeNull();
    // 21:15 → 05:00.
    await later((7 * 60 + 44) * 60_000);
    expect(card()).toBeNull();
    await later(2 * 60_000);
    expect(getByRole("heading").textContent).toBe("EmberDeck 1.2.3 ist bereit");
  });

  it("does not hold for a newer version", async () => {
    await show(offer());
    await putOff();
    await show(offer({ version: "1.2.4" }));
    expect(getByRole("heading").textContent).toBe("EmberDeck 1.2.4 ist bereit");
    await putOff();
    expect(card()).toBeNull();
    expect(JSON.parse(localStorage.getItem(key1())!)).toEqual({ version: "1.2.4", until: new Date(2026, 11, 25, 5).getTime() });
  });

  it("is the answer of a tap beside the card, but not of one that was meant for something else, and not while it installs", async () => {
    const tapBeside = async () => { beside()!.dispatchEvent(new Event("pointerdown", { bubbles: true })); await click(beside()!); };
    await show(offer());
    await tapBeside();
    // The second tap of the double tap that closed a sheet over it.
    await read();
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    await tapBeside();
    expect(card()).not.toBeNull();
    await read();
    await tapBeside();
    expect([card(), beside()]).toEqual([null, null]);
    expect(fakeDeck.actions.worked).toHaveBeenCalledExactlyOnceWith("EmberDeck erinnert dich morgen wieder.");
    localStorage.clear();
    cleanup();
    await show(offer({ state: "installing" }));
    await read();
    await tapBeside();
    expect(card()).not.toBeNull();
    expect(localStorage.getItem(key1())).toBeNull();
    expect(sent).toEqual([]);
  });

  it("is the answer of Escape inside the card, but not while it installs", async () => {
    await show(offer());
    await key(getByRole("button", "Jetzt installieren"), "Escape");
    expect(card()).toBeNull();
    localStorage.clear();
    cleanup();
    await show(offer({ state: "installing" }));
    await key(card()!, "Escape");
    expect(card()).not.toBeNull();
    expect(localStorage.getItem(key1())).toBeNull();
  });

  it("never hides an update for good: broken or far-off entries do not count, and without storage it holds for this visit", async () => {
    for (const saved of ["{", "7", "null", '"x"', JSON.stringify({ version: "1.2.3", until: new Date(2027, 5, 1).getTime() }), JSON.stringify({ version: "1.2.3", until: evening.getTime() - 1 }), JSON.stringify({ version: "1.2.3" })]) {
      cleanup();
      localStorage.setItem(key1(), saved);
      await show(offer());
      expect(card(), saved).not.toBeNull();
    }
    const blocked = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    try { await putOff(); } finally { blocked.mockRestore(); }
    expect(card()).toBeNull();
    expect(queryByRole("region")).toBeNull();
  });
});

describe("its place on the screen", () => {
  const rules = cssRules(readFileSync(join(__dirname, "updateCard.css"), "utf8"), "updateCard.css");
  const value = (selector: string, prop: string) => rules.find((r) => r.selector === selector)?.declarations.find((d) => d.prop === prop)?.value ?? "";

  it("stands in the middle, inside the edges of the device, over a dimmed dashboard, and steps aside for what needs the screen", () => {
    const visible = (want: string) => rules.filter((r) => r.declarations.some((d) => d.prop === "visibility" && d.value === want)).map((r) => r.selector);
    const [shown] = visible("visible"), [hidden, others] = visible("hidden");
    expect(hidden).toBe(".app[data-role=device] :is(.device-update,.hint-backdrop)");
    // The menu button and the connection's sign lie above the dashboard: gone while the card shows, as with every sheet.
    expect(others).toContain(":is(.remote-sheet-open,.remote-link-state)");
    for (const other of ["[role=dialog]", "[role=alertdialog]", ".device-island.open", ".device-approvals[data-waiting]", ".timer-alarm-banner", ".remote-overlay", ".remote-rotate", ".remote-saver"]) for (const rule of [shown, others]) expect(rule).toMatch(new RegExp(`:not\\(:has\\([^{]*${other.replace(/[.[\]]/g, "\\$&")}`));
    expect(shown).toContain(".app :is(.device-update,.hint-backdrop)");
    const own = ".app[data-role=device] .hint-card.device-update", ground = ".app[data-role=device] .hint-backdrop";
    expect([value(own, "margin"), value(own, "height")]).toEqual(["auto", "fit-content"]);
    expect([value(ground, "position"), value(ground, "inset"), value(ground, "z-index")]).toEqual(["fixed", "0", "var(--z-hint)"]);
    for (const side of ["top", "right", "bottom", "left"]) expect(value(own, "inset")).toContain(`var(--safe-${side})`);
    expect(value(own, "max-height")).toContain("100dvh");
    expect(value(own, "translate")).toContain("--device-shift-x");
    expect(value(".device-update .even-row > button", "min-height")).toBe("48px");
  });
});

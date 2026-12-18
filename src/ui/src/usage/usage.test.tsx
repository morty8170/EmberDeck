// Component tests (happy-dom, no host) for the anonymous usage numbers, opt-in: the one-time question offers two equal
// answers, preselects and focuses neither, cannot be closed without an answer, shows the privacy details and real
// community numbers (or its fallback); the settings switch records consent and withdrawal through the host; the prompt
// hook asks only when the host says so. DeckContext is a fake; numbers are invented test values.
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { cleanup, click, getByRole, key, queryByRole, render, settle } from "../test/dom";
import type { CommunityNumbers, UsageConsentState } from "../types";
import { ConsentDialog } from "./ConsentDialog";
import { UsageSection } from "./UsageSection";
import { announceConsent, useUsagePrompt } from "./useUsagePrompt";

const consent = (over: Partial<UsageConsentState> = {}): UsageConsentState => ({ state: "unknown", at: null, source: null, previous: null, prompt: true, sends: true, ...over });
const numbers: CommunityNumbers = { ok: true, at: "2026-12-18T10:00:00Z", live: 147, day: 230, week: 640, month: 1284 };

/** The fake host: answers the usage commands like UsageStats does. */
function host({ state = consent(), community = numbers as CommunityNumbers | "no answer" } = {}) {
  let current = state;
  fakeDeck.actions.run.mockImplementation(async (method: string, args?: unknown) => {
    if (method === "usage.community") return community === "no answer" ? undefined : community;
    if (method === "usage.consent") return current;
    if (method === "usage.consent.set") {
      const { choice, source } = args as { choice: "granted" | "denied"; source: string };
      current = { ...current, state: choice, prompt: false, previous: null, at: "2026-12-18T10:00:00Z", source };
      return current;
    }
    return undefined;
  });
}
const calls = (method: string) => fakeDeck.actions.run.mock.calls.filter(([m]) => m === method);
/** Waits until the answers are active (ConsentDialog: 900 ms after it appears). */
const armed = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 950)));
const dialog = () => getByRole("dialog");

beforeEach(() => { fakeDeck.reset(); host(); });
afterEach(cleanup);

describe("ConsentDialog", () => {
  it("offers two equal answers side by side, with nothing preselected and no focus on either", async () => {
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    expect(getByRole("heading", "Unterstütze EmberDeck")).toBeTruthy();
    const no = getByRole("button", "Nein, danke"), yes = getByRole("button", "Ja, gerne unterstützen");
    expect(no.className).toContain("secondary-button");
    expect(yes.className).toContain("primary-button");
    // Same row, decline first (DOM and Tab order), neither is the Enter default or has the focus.
    expect(no.parentElement).toBe(yes.parentElement);
    expect(no.compareDocumentPosition(yes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.activeElement).not.toBe(yes);
    expect(document.activeElement).not.toBe(no);
    expect(dialog().querySelector("input[type=checkbox]:checked, [aria-checked=true]")).toBeNull();
  });

  it("says what is and is not sent, and that IP addresses are not stored by EmberDeck", async () => {
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    const text = dialog().textContent ?? "";
    for (const point of ["Kein Name, keine E-Mail, kein Konto", "EmberDeck speichert keine IP-Adressen", "Keine Hardwaredaten", "Keine Spiel- oder Widget-Daten", "Jederzeit abschaltbar"]) expect(text).toContain(point);
    expect(text).toContain("Übermittelt werden nur eine zufällige Installations-ID und deine EmberDeck-Version.");
    expect(text).not.toContain("Bisher hat EmberDeck automatisch mitgezählt");
  });

  it("tells an installation that counted by itself before that nothing is sent until the answer", async () => {
    await render(<ConsentDialog previous onChoose={() => undefined} />);
    expect(dialog().textContent).toContain("Bisher hat EmberDeck automatisch mitgezählt. Ab jetzt zählt es nur noch mit deiner Zustimmung");
  });

  it("takes no answer in the first moment (a double tap from what was in front), then both equally", async () => {
    const onChoose = vi.fn(async () => undefined);
    await render(<ConsentDialog previous={false} onChoose={onChoose} />);
    const no = getByRole("button", "Nein, danke"), yes = getByRole("button", "Ja, gerne unterstützen");
    expect([no.getAttribute("aria-disabled"), yes.getAttribute("aria-disabled")]).toEqual(["true", "true"]);
    await click(yes);
    expect(onChoose).not.toHaveBeenCalled();
    await armed();
    expect([no.getAttribute("aria-disabled"), yes.getAttribute("aria-disabled")]).toEqual(["false", "false"]);
  });

  it("records exactly the answer given", async () => {
    const onChoose = vi.fn(async () => undefined);
    await render(<ConsentDialog previous={false} onChoose={onChoose} />);
    await armed();
    await click(getByRole("button", "Nein, danke"));
    expect(onChoose).toHaveBeenLastCalledWith(false);
    await click(getByRole("button", "Ja, gerne unterstützen"));
    expect(onChoose).toHaveBeenLastCalledWith(true);
    expect(onChoose).toHaveBeenCalledTimes(2);
  });

  it("can only end with an answer: no close button, Escape does nothing", async () => {
    const onChoose = vi.fn();
    await render(<ConsentDialog previous={false} onChoose={onChoose} />);
    expect(queryByRole("button", "Schließen")).toBeNull();
    await key(dialog(), "Escape");
    expect(onChoose).not.toHaveBeenCalled();
    expect(queryByRole("dialog")).not.toBeNull();
  });

  it("shows the privacy details and goes back, with the answers still in reach", async () => {
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    await click(getByRole("button", "Mehr zum Datenschutz"));
    expect(getByRole("heading", "Datenschutz bei den Nutzungszahlen")).toBeTruthy();
    const text = dialog().textContent ?? "";
    for (const label of ["Was gesendet wird", "Wiedererkennung", "Wann", "Wie lange", "Cloudflare", "Widerruf", "Community-Zahlen"]) expect(text).toContain(label);
    expect(text).toContain("31 Tage nach der letzten Meldung");
    expect(getByRole("button", "Ja, gerne unterstützen")).toBeTruthy();
    expect(getByRole("button", "Nein, danke")).toBeTruthy();
    await click(getByRole("button", "Vollständige Datenschutzerklärung"));
    expect(calls("system.open").at(-1)?.[1]).toEqual({ name: "privacy-usage-de" });
    await click(getByRole("button", "Zurück"));
    expect(getByRole("heading", "Unterstütze EmberDeck")).toBeTruthy();
  });

  it("shows the real community numbers, fetched once and without anything else", async () => {
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    await settle();
    const stats = getByRole("region", "Community");
    expect(getByRole("group", /aktive Installationen, in den letzten 30 Tagen/, stats).getAttribute("aria-label")).toContain("1.284");
    expect(getByRole("group", /gerade online/, stats).getAttribute("aria-label")).toContain("147");
    expect(stats.textContent).toContain("Gezählt werden nur Installationen, die Nutzungszahlen senden.");
    // Without arguments (React's strict mode may ask twice; the host keeps the answer for 5 minutes).
    expect(calls("usage.community").length).toBeGreaterThan(0);
    for (const [, args] of calls("usage.community")) expect(args).toEqual({});
    // Looking at the numbers records nothing.
    expect(calls("usage.consent.set")).toHaveLength(0);
  });

  it("shows a calm line without connection or service, and the answers keep working", async () => {
    host({ community: { ok: false, reason: "offline" } });
    const onChoose = vi.fn();
    await render(<ConsentDialog previous={false} onChoose={onChoose} />);
    await settle();
    expect(getByRole("region", "Community").textContent).toContain("Die Community-Zahlen sind gerade nicht erreichbar.");
    await armed();
    await click(getByRole("button", "Ja, gerne unterstützen"));
    expect(onChoose).toHaveBeenCalledWith(true);
    cleanup();
    host({ community: "no answer" });   // the host could not be asked at all
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    await settle();
    expect(getByRole("region", "Community").textContent).toContain("nicht erreichbar");
  });

  it("names a single installation in the singular and shows its own line when nobody counts yet", async () => {
    host({ community: { ok: true, at: "2026-12-18T10:00:00Z", live: 0, day: 0, week: 0, month: 1 } });
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    await settle();
    expect(getByRole("group", /^1 aktive Installation,/).getAttribute("aria-label")).not.toContain("Installationen");
    cleanup();
    host({ community: { ok: true, at: "2026-12-18T10:00:00Z", live: 0, day: 0, week: 0, month: 0 } });
    await render(<ConsentDialog previous={false} onChoose={() => undefined} />);
    await settle();
    expect(getByRole("region", "Community").textContent).toContain("Noch zählt niemand mit");
  });
});

describe("ConsentDialog thank-you page", () => {
  it("thanks, says where to change it and offers the Discord server; it may be closed", async () => {
    const onJoin = vi.fn(), onLater = vi.fn();
    await render(<ConsentDialog previous={false} onChoose={() => undefined} thanks onJoin={onJoin} onLater={onLater} />);
    expect(getByRole("heading", "Danke für deine Unterstützung!")).toBeTruthy();
    expect(dialog().textContent).toContain("Einstellungen → Hilfe & Info → Nutzungszahlen");
    await armed();
    await click(getByRole("button", "Zum Discord-Server"));
    expect(onJoin).toHaveBeenCalledTimes(1);
    await click(getByRole("button", "Vielleicht später"));
    await click(getByRole("button", "Schließen"));
    expect(onLater).toHaveBeenCalledTimes(2);
  });
});

describe("useUsagePrompt", () => {
  let prompt: ReturnType<typeof useUsagePrompt>;
  function Probe({ ready = true }: { ready?: boolean }) { prompt = useUsagePrompt(ready); return null; }

  it("asks only when the host says the question is due, and holds what's new until it knows", async () => {
    host({ state: consent({ prompt: false, state: "denied" }) });
    await render(<Probe ready={false} />);
    expect(prompt.pending).toBe(false);
    expect(calls("usage.consent")).toHaveLength(0);
    await render(<Probe />);
    await settle();
    expect(prompt.known).toBe(true);
    expect(prompt.pending).toBe(false);
    cleanup();
    host({ state: consent({ previous: "on" }) });
    await render(<Probe />);
    await settle();
    expect(prompt.pending).toBe(true);
    expect(prompt.previous).toBe(true);
    expect(prompt.granted).toBe(false);
    cleanup();
    host({ state: consent({ prompt: false, state: "granted" }) });
    await render(<Probe />);
    await settle();
    expect(prompt.pending).toBe(false);
    expect(prompt.granted).toBe(true);
  });

  it("after Ja thanks and invites to the community server; Zum Discord-Server opens it and ends the invitation", async () => {
    await render(<Probe />);
    await settle();
    await act(async () => { await prompt.choose(true); });
    expect(calls("usage.consent.set").at(-1)?.[1]).toEqual({ choice: "granted", source: "prompt" });
    expect(prompt.thanks).toBe(true);
    expect(prompt.pending).toBe(true);
    await act(async () => { prompt.join(); });
    expect(prompt.thanks).toBe(false);
    expect(prompt.pending).toBe(false);
    expect(calls("system.open").at(-1)?.[1]).toEqual({ name: "community" });
    expect(fakeDeck.profile.settings.onboarding?.community?.done).toBe(true);
  });

  it("does not invite a member again: a short thank-you instead", async () => {
    const member = fakeDeck.profile;
    member.settings.onboarding = { ...member.settings.onboarding, community: { done: true } };
    fakeDeck.reset({ profile: member });
    host();
    await render(<Probe />);
    await settle();
    await act(async () => { await prompt.choose(true); });
    expect(prompt.thanks).toBe(false);
    expect(prompt.pending).toBe(false);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("Danke für deine Unterstützung!"));
  });

  it("an answer given in the settings ends the question", async () => {
    await render(<Probe />);
    await settle();
    expect(prompt.pending).toBe(true);
    await act(async () => { announceConsent(consent({ state: "granted", prompt: false })); });
    expect(prompt.pending).toBe(false);
  });

  it("records the answer as given in the question and ends it", async () => {
    await render(<Probe />);
    await settle();
    await act(async () => { await prompt.choose(false); });
    expect(calls("usage.consent.set").at(-1)?.[1]).toEqual({ choice: "denied", source: "prompt" });
    expect(prompt.pending).toBe(false);
    expect(fakeDeck.actions.toast).toHaveBeenCalledWith(expect.stringContaining("es wird nichts gesendet"));
  });

  it("holds what's new while the confirmation of the answer is on screen (7 s), so it never covers the card's buttons", async () => {
    await render(<Probe />);
    await settle();
    vi.useFakeTimers();
    try {
      await act(async () => { await prompt.choose(false); });
      expect(prompt.pending).toBe(false);
      expect(prompt.settling).toBe(true);
      await act(async () => { vi.advanceTimersByTime(6_900); });
      expect(prompt.settling).toBe(true);
      await act(async () => { vi.advanceTimersByTime(200); });
      expect(prompt.settling).toBe(false);
    } finally { vi.useRealTimers(); }
  });
});

describe("UsageSection", () => {
  it("shows where things stand and records consent and withdrawal from the switch", async () => {
    host({ state: consent({ prompt: false }) });
    await render(<UsageSection />);
    await settle();
    const toggle = getByRole("switch", "Anonyme Nutzungszahlen senden") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(document.body.textContent).toContain("Noch nicht entschieden – es wird nichts gesendet.");
    await click(toggle);
    expect(calls("usage.consent.set").at(-1)?.[1]).toEqual({ choice: "granted", source: "settings" });
    expect((getByRole("switch", "Anonyme Nutzungszahlen senden") as HTMLInputElement).checked).toBe(true);
    expect(document.body.textContent).toContain("Eingeschaltet seit");
    await click(getByRole("switch", "Anonyme Nutzungszahlen senden"));
    expect(calls("usage.consent.set").at(-1)?.[1]).toEqual({ choice: "denied", source: "settings" });
    expect(document.body.textContent).toContain("Ausgeschaltet – es wird nichts gesendet.");
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Nutzungszahlen ausgeschaltet. Die ID auf diesem PC ist gelöscht.");
    // Never in the profile.
    expect(fakeDeck.profile.settings.usageStats).toBeUndefined();
  });

  it("says when a copy never sends, and shows the community numbers and the privacy details", async () => {
    host({ state: consent({ prompt: false, sends: false }) });
    await render(<UsageSection />);
    await settle();
    expect(document.body.textContent).toContain("Diese Kopie sendet nie");
    expect(getByRole("region", "Community")).toBeTruthy();
    expect(document.body.textContent).toContain("Mehr zum Datenschutz");
  });
});

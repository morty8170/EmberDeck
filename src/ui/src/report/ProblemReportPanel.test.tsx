// Component tests (happy-dom, no host): Einstellungen → Problem melden. The way from the area to the preview with a
// suspected cause, the quick report, a check without known cause, the buttons of a finding, saving and copying exactly
// the previewed report, a start from an error message, the detailed log, the system overview that moved here from
// Hilfe & Info, the section in the navigation (side list, tiles, English) and in the search. The host's answers are
// invented (report.prepare is replaced); nothing reaches a host.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));

import { fakeDeck } from "../test/fakeDeck";
import { allByRole, cleanup, click, getByRole, queryByRole, render, settle, type } from "../test/dom";
import { act } from "react";
import { SettingsDialog } from "../dialogs/SettingsDialog";
import { HelpPanel } from "../onboarding/HelpPanel";
import { defaultProfile } from "../profile";
import { emptySnapshot } from "../snapshotStore";
import { setLanguage, t } from "../i18n";
import { openSettingsEvent } from "../IntegrationGuide";
import { addBreadcrumb, clearBreadcrumbs } from "./breadcrumbs";
import { forgetReportSession } from "./ProblemReportPanel";
import { clearReportStart, openReport } from "./launch";
import type { ReportFinding, ReportPreview, ReportRequest } from "./types";

const viewport = (width: number, height: number) =>
  (window as unknown as { happyDOM: { setViewport: (v: { width: number; height: number }) => void } }).happyDOM.setViewport({ width, height });

const token: ReportFinding = {
  rule: "HA-TOKEN", confidence: "sure", title: "Home Assistant lehnt den Zugang ab",
  explanation: "Der gespeicherte Token wurde in Home Assistant gelöscht oder ist abgelaufen.",
  fix: "Einen neuen langlebigen Token erstellen und unter Einstellungen → Home Assistant eintragen.",
  action: { kind: "settings", target: "ha" }, docs: "docs/integrations.md#home-assistant",
};
const preview = (findings: ReportFinding[] = [token], extra: Partial<ReportPreview> = {}): ReportPreview => ({
  id: "r-1", text: "EmberDeck problem report\n\nArea: smarthome\nHome Assistant: refused (401)\n", summary: "Area: smarthome",
  findings, removedLines: 0, warnings: [], bytes: 64, ...extra,
});
let answer: ReportPreview | Promise<ReportPreview | undefined> | undefined;
const verbose = { on: false, until: null as number | null };
const answers: Record<string, (args: unknown) => unknown> = {
  "settings.read": () => ({ autostartAvailable: false }),
  "report.prepare": () => answer,
  "report.save": () => ({ saved: "EmberDeck-report-2026-12-13.txt" }),
  "report.copySummary": () => true,
  "report.verbose": (args) => {
    const on = (args as { on?: boolean } | undefined)?.on;
    if (typeof on === "boolean") Object.assign(verbose, { on, until: on ? Date.UTC(2026, 11, 14, 9, 30) : null });
    return { ...verbose };
  },
};
const run = () => fakeDeck.actions.run;
const calls = (method: string) => run().mock.calls.filter(([name]) => name === method).map(([, args]) => args);
const prepared = () => calls("report.prepare").at(-1) as ReportRequest;

beforeEach(() => {
  viewport(1280, 720);
  fakeDeck.reset({ profile: defaultProfile(), snapshot: { ...emptySnapshot, monitors: [] } });
  run().mockImplementation(async (method: string, args?: unknown) => answers[method]?.(args));
  answer = preview();
  Object.assign(verbose, { on: false, until: null });
  forgetReportSession();
  clearReportStart();
  clearBreadcrumbs();
});
afterEach(() => {
  cleanup();
  setLanguage("de");
});

const open = (tab = "report") => render(<SettingsDialog mode="standard" initialTab={tab} onClose={vi.fn()} actions={null}
  help={<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={vi.fn()} />} />);
const pane = () => document.querySelector(".settings-pane")!;
const button = (name: string | RegExp) => getByRole("button", name, pane());
const currentSection = () => document.querySelector('nav.u-sections [aria-current="page"]')?.getAttribute("data-tour");
async function describeProblem() {
  await click(button("Smart Home & Dienste"));
  await type(getByRole("textbox", "Was ist passiert?"), "Lichter fehlen nach dem Start");
  await click(getByRole("radio", "Manchmal"));
}

describe("guided report", () => {
  it("goes from the area through the check and its suspected cause to the preview, then saves and copies exactly that report", async () => {
    addBreadcrumb("settings", "section", "ha");
    await open();
    expect(getByRole("heading", "Problem melden")).toBeTruthy();
    // Step 2 appears with the area; the tiles say which one is chosen.
    expect(queryByRole("textbox", "Was ist passiert?")).toBeNull();
    await describeProblem();
    expect(button("Smart Home & Dienste").getAttribute("aria-pressed")).toBe("true");
    expect(allByRole("button", pane()).filter((b) => b.getAttribute("aria-pressed") === "true")).toHaveLength(1);
    expect(getByRole("textbox", "Was ist passiert?").getAttribute("maxlength")).toBe("200");
    await click(button("Prüfen"));
    expect(prepared()).toMatchObject({ category: "smarthome", frequency: "sometimes", what: "Lichter fehlen nach dem Start", source: "panel", errorKey: null });
    expect(prepared().breadcrumbs).toContainEqual(expect.objectContaining({ area: "settings", key: "section", value: "report" }));
    // Suspected cause: title, how sure, explanation, fix and its buttons; the heading takes the focus.
    const heading = getByRole("heading", "Verdachtsursachen");
    expect(document.activeElement).toBe(heading);
    const finding = pane().querySelector(".report-finding")!;
    expect(finding.textContent).toContain(token.title);
    expect(finding.querySelector(".report-badge")?.textContent).toBe("sicher");
    expect(finding.textContent).toContain(token.explanation);
    expect(finding.textContent).toContain(`Lösung: ${token.fix}`);
    expect(getByRole("button", "„Home Assistant“ öffnen", finding)).toBeTruthy();
    await click(button("Nein, Bericht ansehen"));
    const text = getByRole("textbox", "Berichtstext") as HTMLTextAreaElement;
    expect(text.value).toBe(preview().text);
    expect(text.readOnly).toBe(true);
    expect(text.tabIndex).toBe(0);
    expect(pane().textContent).toContain("Der Bericht wird öffentlich lesbar, wenn du ihn teilst. Es wird nichts hochgeladen.");
    await click(button("Bericht speichern"));
    expect(calls("report.save")).toEqual([{ id: "r-1" }]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Gespeichert in Downloads: EmberDeck-report-2026-12-13.txt");
    await click(button("Kurzfassung kopieren"));
    expect(calls("report.copySummary")).toEqual([{ id: "r-1" }]);
    expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith(expect.stringContaining("Kurzfassung kopiert"));
    await click(button("Discord-Forum öffnen"));
    expect(calls("system.open")).toContainEqual({ name: "community" });
  });

  it("says so when saving failed", async () => {
    answers["report.save"] = () => ({ saved: null });
    try {
      answer = preview([]);
      await open();
      await click(button("Nur Bericht erstellen"));
      await click(button("Bericht speichern"));
      expect(fakeDeck.actions.toast).toHaveBeenLastCalledWith("Der Bericht konnte nicht gespeichert werden.");
    } finally {
      answers["report.save"] = () => ({ saved: "EmberDeck-report-2026-12-13.txt" });
    }
  });

  it("creates the report straight away with „Nur Bericht erstellen“, even when the check finds a cause", async () => {
    await open();
    await click(button("Nur Bericht erstellen"));
    expect(prepared()).toMatchObject({ source: "quick", category: null, frequency: null });
    expect(prepared().what).toBeUndefined();
    expect(queryByRole("heading", "Verdachtsursachen")).toBeNull();
    expect((getByRole("textbox", "Berichtstext") as HTMLTextAreaElement).value).toBe(preview().text);
    expect(pane().textContent).not.toContain("Keine bekannte Ursache erkannt");
  });

  it("goes straight to the preview when no known cause matches, with warnings and removed lines", async () => {
    answer = preview([], { warnings: ["Dein Text enthielt deinen Benutzernamen; er wurde ersetzt."], removedLines: 2 });
    await open();
    await click(button("Sonstiges"));
    await click(button("Prüfen"));
    expect(queryByRole("heading", "Verdachtsursachen")).toBeNull();
    expect(document.activeElement).toBe(getByRole("heading", "Vorschau"));
    expect(pane().textContent).toContain("Keine bekannte Ursache erkannt");
    expect(pane().textContent).toContain("Dein Text enthielt deinen Benutzernamen; er wurde ersetzt.");
    expect(pane().textContent).toContain("2 Zeilen wurden entfernt, weil sie noch persönliche Angaben enthielten.");
  });

  it("keeps the answers when the check failed (the failure was already announced)", async () => {
    answer = undefined;
    await open();
    await describeProblem();
    await click(button("Prüfen"));
    expect((getByRole("textbox", "Was ist passiert?") as HTMLInputElement).value).toBe("Lichter fehlen nach dem Start");
    expect(button("Smart Home & Dienste").getAttribute("aria-pressed")).toBe("true");
  });

  it("ends with a short success after „Ja, behoben“ and starts anew next time", async () => {
    await open();
    await describeProblem();
    await click(button("Prüfen"));
    await click(button("Ja, behoben"));
    expect(getByRole("heading", "Schön, dass es wieder läuft.")).toBeTruthy();
    cleanup();
    await open();
    expect(getByRole("heading", "Problem melden")).toBeTruthy();
  });

  it("shows a standing hint instead of a spinner while checking with reduced motion, and the spinner otherwise", async () => {
    let finish: (value: ReportPreview) => void = () => undefined;
    answer = new Promise((resolve) => { finish = resolve; });
    await open();
    await click(button("Leistung"));
    await click(button("Prüfen"));
    const status = pane().querySelector('.report-checking[role="status"]')!;
    expect(status.textContent).toContain("Prüfe …");
    expect(status.querySelector(".spin")).toBeNull(); // "Bewegung reduzieren" is the default
    await act(async () => { finish(preview([])); });
    await settle();
    cleanup();
    fakeDeck.reset({ profile: (() => { const p = defaultProfile(); p.settings.reducedMotion = false; return p; })() });
    run().mockImplementation(async (method: string, args?: unknown) => answers[method]?.(args));
    forgetReportSession();
    answer = new Promise(() => undefined);
    await open();
    await click(button("Leistung"));
    await click(button("Prüfen"));
    expect(pane().querySelector(".report-checking .spin")).not.toBeNull();
  });
});

describe("buttons of a suspected cause", () => {
  it("open the named settings section and come back to „Hat das geholfen?“", async () => {
    await open();
    await describeProblem();
    await click(button("Prüfen"));
    await click(button("„Home Assistant“ öffnen"));
    expect(currentSection()).toBe("settings-tab-ha");
    await click(getByRole("button", "Hilfe & Sicherheit"));
    await click(document.querySelector('nav [data-tour="settings-tab-report"]')!);
    expect(getByRole("heading", "Verdachtsursachen")).toBeTruthy();
    expect(button("Ja, behoben")).toBeTruthy();
  });

  it("open a guide through the host's fixed page in the interface language, or name it when there is none", async () => {
    answer = preview([
      { ...token, rule: "SYS-SAC", action: { kind: "docs", target: "docs/windows-security.md#smart-app-control" }, docs: null },
      { ...token, rule: "X-OTHER", title: "Etwas anderes", action: { kind: "settings", target: "nowhere" }, docs: "docs/unlisted.md#other" },
    ]);
    await open();
    await click(button("Start & Abstürze"));
    await click(button("Prüfen"));
    const [sac, other] = [...pane().querySelectorAll(".report-finding")];
    await click(getByRole("button", "Anleitung öffnen", sac));
    expect(calls("system.open")).toContainEqual({ name: "guide-security-de" });
    // An unknown section and a guide without a page: no button, the guide's path as a hint.
    expect(allByRole("button", other)).toHaveLength(0);
    expect(other.textContent).toContain("Anleitung: docs/unlisted.md#other");
  });
});

describe("a report started from an error message", () => {
  it("opens the section, names the failed action and starts anew while the section is open", async () => {
    const opened: unknown[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listen);
    try {
      openReport({ source: "toast", errorKey: "ha.test" });
      expect(opened).toEqual(["report"]);
      await open("themes"); // the settings were open on another section: the event of a second start switches
      await act(async () => { openReport({ source: "toast", errorKey: "ha.configure" }); });
      expect(currentSection()).toBe("settings-tab-report");
      expect(pane().textContent).toContain("Gestartet aus einer Fehlermeldung");
      await click(button("Nur Bericht erstellen"));
      expect(prepared()).toMatchObject({ source: "toast", errorKey: "ha.configure" });
    } finally {
      window.removeEventListener(openSettingsEvent, listen);
    }
  });

  it("takes a start that is waiting when the section opens", async () => {
    openReport({ source: "toast", errorKey: "weather.search" });
    await open();
    await click(button("Sonstiges"));
    await click(button("Prüfen"));
    expect(prepared()).toMatchObject({ source: "toast", errorKey: "weather.search", category: "other" });
  });
});

describe("detailed log and system overview", () => {
  it("reads the detailed log quietly and switches it, showing until when", async () => {
    await open();
    expect(run()).toHaveBeenCalledWith("report.verbose", {}, { quiet: true });
    const toggle = getByRole("switch", "Ausführliches Protokoll für die nächste Sitzung") as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    await click(toggle);
    expect(calls("report.verbose")).toContainEqual({ on: true });
    expect(toggle.checked).toBe(true);
    expect(pane().textContent).toMatch(/An bis \d/);
  });

  it("says when the detailed log cannot be read", async () => {
    const read = answers["report.verbose"];
    answers["report.verbose"] = () => undefined;
    try {
      await open();
      const toggle = getByRole("switch", "Ausführliches Protokoll für die nächste Sitzung") as HTMLInputElement;
      expect(toggle.disabled).toBe(true);
      expect(pane().textContent).toContain("Nicht verfügbar");
    } finally {
      answers["report.verbose"] = read;
    }
  });

  it("holds the system overview that left Hilfe & Info, rendered only while open", async () => {
    await open();
    const details = pane().querySelector<HTMLDetailsElement>("details.report-system")!;
    expect(details.querySelector("summary")?.textContent).toBe("Systemübersicht");
    expect(queryByRole("heading", "Direkt von diesem PC")).toBeNull();
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(getByRole("heading", "Direkt von diesem PC")).toBeTruthy();
    expect(details.querySelector(".diagnostic-list")?.textContent).toContain("Installation");
    await click(getByRole("button", "Protokoll öffnen", details));
    expect(calls("system.open")).toContainEqual({ name: "log" });
  });
});

describe("Hilfe & Info", () => {
  it("has no diagnostic report and leads to Problem melden instead", async () => {
    const onOpenTab = vi.fn();
    await render(<HelpPanel onRerunSetup={vi.fn()} onStartTour={vi.fn()} onOpenTab={onOpenTab} />);
    for (const gone of ["Diagnosebericht speichern", "Bericht kopieren", "Protokoll öffnen"]) expect(queryByRole("button", gone), gone).toBeNull();
    expect(queryByRole("heading", "Direkt von diesem PC")).toBeNull();
    expect(document.querySelector(".diagnostic-list")).toBeNull();
    await click(getByRole("button", "Problem melden"));
    expect(onOpenTab).toHaveBeenCalledWith("report");
    expect(run()).not.toHaveBeenCalledWith("diagnostics.copy");
  });
});

describe("the section in the settings", () => {
  it("sits between Sicherheit & Kompatibilität and Hilfe & Info in the help group", async () => {
    await open("themes");
    await click(getByRole("button", "Hilfe & Sicherheit"));
    const entries = [...document.querySelectorAll("nav.u-sections button")].map((b) => b.getAttribute("data-tour"));
    const at = entries.indexOf("settings-tab-report");
    expect(entries.slice(at - 1, at + 2)).toEqual(["settings-tab-security", "settings-tab-report", "settings-tab-help"]);
    await click(document.querySelector('nav [data-tour="settings-tab-report"]')!);
    expect(currentSection()).toBe("settings-tab-report");
    expect(getByRole("heading", "Problem melden")).toBeTruthy();
  });

  it("is a tile with its hint on the overview of small panels, also upright", async () => {
    for (const [width, height] of [[800, 480], [600, 1024]] as const) {
      viewport(width, height);
      // happy-dom evaluates only part of a media query list ("max-width …, max-height …"); upright panels match by width.
      const media = height > 650 ? vi.spyOn(window, "matchMedia").mockImplementation((query) =>
        ({ matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }) as unknown as MediaQueryList) : null;
      await open("");
      const tile = document.querySelector('.settings-overview [data-tour="settings-tab-report"]')!;
      expect(tile, `${width} × ${height}`).not.toBeNull();
      expect(tile.getAttribute("aria-label")).toBe("Problem melden");
      expect(tile.textContent).toContain("Ursache finden, Bericht für Discord");
      await click(tile);
      expect(document.querySelector('.settings-strip [aria-current="page"]')?.getAttribute("data-tour")).toBe("settings-tab-report");
      expect(getByRole("button", "Nur Bericht erstellen")).toBeTruthy();
      cleanup();
      media?.mockRestore();
    }
  });

  it("is found by the search and opened from there", async () => {
    await open("themes");
    await click(document.querySelector(".settings-search-toggle")!);
    await type(document.querySelector<HTMLInputElement>('input[type="search"]')!, "Absturz");
    const hit = document.querySelector<HTMLButtonElement>(".settings-search-results button")!;
    expect(hit.querySelector("strong")?.textContent).toBe("Problem melden");
    await click(hit);
    expect(currentSection()).toBe("settings-tab-report");
  });

  it("speaks English in the English interface", async () => {
    setLanguage("en");
    await open();
    expect(document.querySelector('nav [data-tour="settings-tab-report"]')?.textContent).toBe("Report a problem");
    expect(getByRole("heading", "Report a problem")).toBeTruthy();
    expect(button("Just create the report")).toBeTruthy();
    await click(button("Start & crashes"));
    expect(getByRole("textbox", "What happened?")).toBeTruthy();
    expect(getByRole("button", t("Prüfen"))).toBeTruthy();
  });
});

// Component tests (happy-dom): the button "Bericht erstellen" on error messages. Only errors of an action the person
// started offer it (plain notes do not, a message with its own button keeps only that one), and it opens Einstellungen
// → Problem melden with the failed command as the report's key. Messages are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToastItem } from "../toastQueue";

const state = vi.hoisted(() => ({ toasts: [] as ToastItem[], dismiss: vi.fn() }));
vi.mock("../DeckContext", async (original) => ({
  ...(await original<object>()),
  useToastState: () => ({ message: "", messageAction: null, toasts: state.toasts }),
  useDeckActions: () => ({ dismissToast: state.dismiss }),
}));

import { cleanup, click, getByRole, queryByRole, render } from "../test/dom";
import { ToastHost } from "../shell/ToastHost";
import { openSettingsEvent } from "../IntegrationGuide";
import { clearReportStart, pendingReportStart } from "./launch";

beforeEach(() => { state.dismiss = vi.fn(); clearReportStart(); });
afterEach(cleanup);

describe("error messages", () => {
  it("offer „Bericht erstellen“ only for errors without a button of their own", async () => {
    const details = { label: "Details", run: vi.fn() };
    state.toasts = [
      { id: 1, text: "Home Assistant hat den Zugang abgelehnt.", action: null, count: 1, until: Date.now() + 12_000, errorKey: "ha.configure" },
      { id: 2, text: "Gespeichert", action: null, count: 1, until: Date.now() + 7000 },
      { id: 3, text: "Windows hat den Programmstart blockiert.", action: details, count: 1, until: Date.now() + 12_000, errorKey: "shortcut.run" },
    ];
    await render(<ToastHost />);
    const [error, plain, blocked] = [...document.querySelectorAll(".toast")];
    expect(getByRole("button", "Bericht erstellen", error)).toBeTruthy();
    expect(error.classList.contains("with-action")).toBe(true);
    expect(queryByRole("button", undefined, plain)).toBeNull();
    expect(queryByRole("button", "Bericht erstellen", blocked)).toBeNull();
    expect(getByRole("button", "Details", blocked)).toBeTruthy();
  });

  it("open Problem melden for the failed action and close the message", async () => {
    state.toasts = [{ id: 7, text: "Die Wetterabfrage ist fehlgeschlagen.", action: null, count: 2, until: Date.now() + 12_000, errorKey: "weather.read" }];
    const opened: unknown[] = [];
    const listen = (event: Event) => opened.push((event as CustomEvent).detail);
    window.addEventListener(openSettingsEvent, listen);
    try {
      await render(<ToastHost />);
      await click(getByRole("button", "Bericht erstellen"));
      expect(opened).toEqual(["report"]);
      expect(pendingReportStart()).toEqual({ source: "toast", errorKey: "weather.read" });
      expect(state.dismiss).toHaveBeenCalledWith(7);
    } finally {
      window.removeEventListener(openSettingsEvent, listen);
    }
  });
});

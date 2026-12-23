// Component tests (happy-dom, no host) for the choice between Classic and Glass (DesignChoice.tsx): named by the visible
// name and described by the line below it, applied and saved with a tap, and never written without one.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./DeckContext", async (original) => ({ ...(await original<object>()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));

import { DesignChoice } from "./DesignChoice";
import { setLanguage, t } from "./i18n";
import { defaultProfile } from "./profile";
import { fakeDeck } from "./test/fakeDeck";
import { allByRole, cleanup, click, getByRole, nameOf, render } from "./test/dom";

const pressed = () => allByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map(nameOf);
const description = (element: Element) => element.getAttribute("aria-describedby")!.split(" ").map((id) => document.getElementById(id)?.textContent).join(" ");

beforeEach(() => fakeDeck.reset());
afterEach(() => { cleanup(); setLanguage("de"); });

describe("DesignChoice", () => {
  for (const language of ["de", "en"] as const)
    it(`names both designs as they read and describes them (${language})`, async () => {
      setLanguage(language);
      await render(<DesignChoice />);
      const group = getByRole("group", t("Oberflächendesign"));
      const [classic, glass] = [getByRole("button", "Classic", group), getByRole("button", "Glass", group)];
      for (const button of [classic, glass]) {
        expect(button.hasAttribute("aria-label")).toBe(false);
        expect(button.querySelector("strong")!.textContent).toBe(nameOf(button));
      }
      expect(description(classic)).toBe(t("Ruhige, deckende Flächen"));
      expect(description(glass)).toBe(t("Hintergrund mit Lichtbrechung"));
    });

  it("shows Classic without a saved choice and writes one only with a tap, also for Classic", async () => {
    await render(<DesignChoice title="Welches Design gefällt dir?" />);
    expect(getByRole("group", "Welches Design gefällt dir?")).toBeTruthy();
    expect(pressed()).toEqual(["Classic"]);
    expect(fakeDeck.actions.update).not.toHaveBeenCalled();
    await click(getByRole("button", "Glass"));
    expect(fakeDeck.profile.settings.interfaceDesign).toBe("glass");
    expect(pressed()).toEqual(["Glass"]);
    await click(getByRole("button", "Classic"));
    expect(fakeDeck.profile.settings.interfaceDesign).toBe("classic");
    // The one chosen again changes nothing (no save, no undo step).
    await click(getByRole("button", "Classic"));
    expect(fakeDeck.actions.update).toHaveBeenCalledTimes(2);
  });

  it("says why both look alike with reduced transparency or the flat theme", async () => {
    const profile = defaultProfile();
    profile.settings.reducedTransparency = true;
    fakeDeck.reset({ profile });
    await render(<DesignChoice />);
    expect(document.body.textContent).toContain("reduzierte Transparenz lassen die Karten deckend");
    expect([...document.querySelectorAll<HTMLElement>(".design-sample")].map((s) => s.dataset.material)).toEqual(["classic", "classic"]);
  });
});

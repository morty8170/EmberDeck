// "Ausblenden" for one device (HiddenWidgets.tsx): beside a widget the device does not show stands why. Invented data.
import { afterEach, describe, expect, it } from "vitest";
import { setLanguage } from "../i18n";
import { newWidget } from "../profile";
import { cleanup, render } from "../test/dom";
import type { Page, WidgetKind } from "../types";
import { HiddenWidgets } from "./HiddenWidgets";

afterEach(() => { cleanup(); setLanguage("de"); });

describe("the widgets of the PC a device can hide", () => {
  const start: Page = { id: "p", name: "Start", widgets: (["clock", "weather", "phone"] as WidgetKind[]).map((kind) => ({ ...newWidget(kind), id: kind })) };

  it.each([["de", "Vom Handy", "Auf dem PC verfügbar. Diese Karte bleibt am PC."], ["en", "From your phone", "Available on the PC. This card stays on the PC."]] as const)(
    "say in %s that a whole card stays on the PC", async (language, name, note) => {
      setLanguage(language);
      await render(<HiddenWidgets pages={[start]} hidden={[]} scopes={["system"]} onToggle={() => undefined} />);
      const list = document.querySelector(".device-hidden-list")!;
      expect(list.textContent).toContain(name);
      expect(list.textContent).toContain(note);
    });
});

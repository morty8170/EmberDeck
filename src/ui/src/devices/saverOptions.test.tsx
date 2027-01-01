// The clock screen saver's choices in a device's settings (0.34): its design as one radio group of small still clocks with
// "Nur Uhrzeit" (the plain time of before) first, the info lines, and a note naming the data area a line still needs.
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
import { fakeDeck } from "../test/fakeDeck";
import type { RemoteScopeName } from "../commands";
import { allByRole, cleanup, click, getByRole, render, settle } from "../test/dom";
import { defaultStandby } from "../remote/Standby";
import { emptySnapshot } from "../snapshotStore";
import type { DeviceLayout, Snapshot } from "../types";
import { SaverClockPicker, SaverLines, SaverPreview } from "./SaverOptions";

type Saver = NonNullable<DeviceLayout["standby"]>;
let latest: Saver = { ...defaultStandby, saver: "clock" };
function Harness({ scopes }: { scopes: RemoteScopeName[] }) {
  const [standby, setStandby] = useState<Saver>({ ...defaultStandby, saver: "clock" });
  const change = (next: Partial<Saver>) => setStandby((s) => ({ ...s, ...next }));
  latest = standby;
  return <>
    <SaverClockPicker value={standby.clockDesign} onChange={(clockDesign) => change({ clockDesign })} />
    <SaverPreview standby={standby} scopes={scopes} screen={{ w: 390, h: 844 }} />
    <SaverLines standby={standby} scopes={scopes} onChange={change} />
  </>;
}
beforeEach(() => fakeDeck.reset());
afterEach(() => cleanup());

describe("the screen saver's choices in a device's settings", () => {
  it("offer the plain time and the clock designs as one radio group, and the lines below", async () => {
    await render(<Harness scopes={["system", "weather", "homeAssistant", "calendar"]} />);
    const group = getByRole("radiogroup", "Uhr des Bildschirmschoners");
    const names = allByRole("radio", group).map((r) => r.getAttribute("aria-label"));
    expect(names[0]).toBe("Nur Uhrzeit");
    expect(names).toContain("Flip");
    expect(names).not.toContain("Weltuhr");
    expect(getByRole("radio", "Nur Uhrzeit", group).getAttribute("aria-checked")).toBe("true");
    await click(getByRole("radio", "Kontur", group));
    expect(latest.clockDesign).toBe("outline");
    await click(getByRole("radio", "Nur Uhrzeit", group));
    expect(latest.clockDesign).toBeUndefined();
    await click(getByRole("switch", "Nächster Termin"));
    expect(latest.infoCalendar).toBe(true);
    expect(document.body.textContent).toContain("Aus den Kalendern in Home Assistant.");
  });

  it("name the data area a line still needs, with the word of the data areas list", async () => {
    await render(<Harness scopes={["system", "calendar"]} />);
    expect(document.body.textContent).toContain("Der Datenbereich „Wetter“ ist für dieses Gerät aus");
    expect(document.body.textContent).toContain("Der Datenbereich „Smart Home“ ist für dieses Gerät aus");
  });

  it("preview the saver with the PC's data cut to the device's data areas, inert and silent", async () => {
    const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString();
    fakeDeck.reset({ snapshot: { ...emptySnapshot, haStatus: "Verbunden", haControls: [{ id: "calendar.demo", domain: "calendar", state: "off", name: "Familie" }] } as unknown as Snapshot });
    fakeDeck.actions.run.mockImplementation(async (method: string) => method === "ha.events"
      ? { failed: [], events: [{ calendar: "Familie", title: "Zahnarzt", start: inHours(2), end: inHours(3), allDay: false }] } : undefined);
    await render(<Harness scopes={["system", "homeAssistant", "calendar"]} />);
    const preview = document.querySelector(".saver-preview")!;
    expect(preview.getAttribute("aria-hidden")).toBe("true");
    expect(preview.querySelector(".saver-preview-screen")!.hasAttribute("inert")).toBe(true);
    // The plain time until a design is chosen.
    expect(preview.querySelector(".saver-time")).not.toBeNull();
    await click(getByRole("radio", "Flip", getByRole("radiogroup", "Uhr des Bildschirmschoners")));
    expect(preview.querySelector(".remote-saver-face .cf")).not.toBeNull();
    await click(getByRole("switch", "Wetter"));
    await click(getByRole("switch", "Nächster Termin"));
    await settle();
    // The device may not see the weather: no line, and the PC is not even asked; the appointment shows.
    expect(fakeDeck.actions.run.mock.calls.some(([m]) => m === "weather.read")).toBe(false);
    expect([...preview.querySelectorAll(".remote-saver-info > *")].map((line) => line.textContent)).toEqual([expect.stringContaining("Zahnarzt")]);
  });
});

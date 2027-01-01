// The finer Home Assistant controls (HaFineControl.tsx): a slider whose value the gate refused (the device without the
// right, the preview that never sends) shows the real value again, also when it was moved by keyboard (no pointer up
// that would bring the value back). The panel's dialog (no gate) keeps the moved value until Home Assistant reports.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./DeckContext", async (original) => ({ ...(await original()), ...(await import("./test/fakeDeck")).fakeDeckHooks }));
import { act } from "react";
import { fakeDeck } from "./test/fakeDeck";
import { cleanup, getByRole, key, render, settle } from "./test/dom";
import { HaFineBody } from "./HaFineControl";
import type { HaControl } from "./haControls";

/** An invented dimmable lamp at 50 %. */
const lamp: HaControl = { id: "light.demo_lamp", domain: "light", state: "on", name: "Demo-Lampe",
  attributes: { supported_color_modes: ["brightness"], brightness: 128 } };

/** The range input by its name (a range input is a slider without a role attribute). */
function sliderNamed(name: string): HTMLInputElement {
  const found = [...document.querySelectorAll<HTMLInputElement>('input[type="range"]')].find((e) => e.getAttribute("aria-label") === name);
  if (!found) throw new Error(`No slider named ${name}`);
  return found;
}
/** Moves a range input as the keyboard does: the value changes and an input event follows, no pointer at all. */
async function keyboardMove(slider: HTMLElement, value: number) {
  const input = slider as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, String(value));
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
/** The throttled sender sends after its interval (latestWins.ts, 300 ms here). */
async function afterSend() {
  await act(async () => { vi.advanceTimersByTime(400); });
  await settle();
}

beforeEach(() => { fakeDeck.reset(); vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("a player's volume", () => {
  const player: HaControl = { id: "media_player.demo", domain: "media_player", state: "playing", name: "Demo-Player", attributes: { supported_features: 4, volume_level: .4 } };
  const now = () => getByRole("slider", "Lautstärke").getAttribute("aria-valuenow");
  it("has the fader every volume has, and keeps what was set until Home Assistant reports, however long that takes", async () => {
    await render(<HaFineBody control={player} />);
    expect([now(), document.querySelector(".ha-fine-volume .fader")!.getAttribute("data-axis"), document.querySelector('input[type="range"]')]).toEqual(["40", "x", null]);
    await key(getByRole("slider", "Lautstärke"), "PageUp");
    await afterSend();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("ha.call", { entity: "media_player.demo", action: "volume", value: 50 });
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(now()).toBe("50");
    await render(<HaFineBody control={{ ...player, attributes: { ...player.attributes, volume_level: .2 } }} />);
    expect(now()).toBe("20");
  });

  it("shows the real level again when it was refused", async () => {
    await render(<HaFineBody control={player} gate={() => false} />);
    await key(getByRole("slider", "Lautstärke"), "PageUp");
    await afterSend();
    await act(async () => { vi.advanceTimersByTime(1600); });
    expect([fakeDeck.actions.run.mock.calls.length, now()]).toEqual([0, "40"]);
  });
});

describe("HaFineBody slider", () => {
  it("snaps back to the real value when the gate refuses a keyboard move", async () => {
    const gate = vi.fn(() => false);
    await render(<HaFineBody control={lamp} gate={gate} />);
    const slider = sliderNamed("Helligkeit");
    expect(slider.value).toBe("50");
    await keyboardMove(slider, 60);
    await afterSend();
    expect(gate).toHaveBeenCalledWith("ha.call");
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    expect(slider.value).toBe("50");
    expect(slider.getAttribute("aria-valuetext")).toBe("50\u202f%");
  });

  it("keeps the moved value when the gate lets it through", async () => {
    await render(<HaFineBody control={lamp} gate={() => true} />);
    const slider = sliderNamed("Helligkeit");
    await keyboardMove(slider, 60);
    await afterSend();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("ha.call", { entity: "light.demo_lamp", action: "brightness", value: 60 });
    expect(slider.value).toBe("60");
  });

  it("a refused thermostat step shows the real target again", async () => {
    const thermostat: HaControl = { id: "climate.demo_room", domain: "climate", state: "heat", name: "Demo-Thermostat",
      attributes: { supported_features: 1, min_temp: 7, max_temp: 30, target_temp_step: 0.5, temperature: 21 } };
    await render(<HaFineBody control={thermostat} gate={() => false} />);
    const warmer = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Wärmer")!;
    await act(async () => { warmer.click(); });
    await settle();
    expect(fakeDeck.actions.run).not.toHaveBeenCalled();
    expect(document.querySelector(".ha-fine-stepper strong")?.textContent).toBe("21 °C");
  });

  it("on the panel (no gate) sends and keeps the moved value", async () => {
    await render(<HaFineBody control={lamp} />);
    const slider = sliderNamed("Helligkeit");
    await keyboardMove(slider, 70);
    await afterSend();
    expect(fakeDeck.actions.run).toHaveBeenCalledWith("ha.call", { entity: "light.demo_lamp", action: "brightness", value: 70 });
    expect(slider.value).toBe("70");
  });
});

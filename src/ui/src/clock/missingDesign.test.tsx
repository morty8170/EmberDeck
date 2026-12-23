// Component test (happy-dom): the file of the clock designs could not be loaded (a phone whose Wi-Fi was gone in that
// moment). A clock still tells the time: the digital one stands in for the design, also on the dark screen saver.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("../DeckContext", async (original) => ({ ...(await original()), ...(await import("../test/fakeDeck")).fakeDeckHooks }));
vi.mock("./designs", () => { throw new TypeError("Failed to fetch dynamically imported module: ./designs-AbCdEfGh.js"); });
import { fakeDeck } from "../test/fakeDeck";
import { cleanup, render } from "../test/dom";
import { setLanguage } from "../i18n";
import { ClockFace } from "./ClockFace";

beforeEach(() => { fakeDeck.reset(); setLanguage("de"); vi.stubGlobal("reportError", vi.fn()); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the digital clock where the chosen design is missing", async () => {
  const host = await render(<ClockFace config={{ clockDesign: "flip" }} time={new Date(2026, 11, 14, 14, 35, 7)} />);
  expect(host.querySelector(".clock-digits")?.textContent).toBe("14:35");
  expect(host.querySelector("[role=alert]")).toBeNull();
});

// How the tour brings a target into view and rings it (Tour.tsx; final check of the 0.31 tour): a target taller than the box
// it scrolls in starts at the box's top instead of lining up its bottom edge, and the highlight is the part the box shows.
// happy-dom has no layout, so the boxes' sizes are given; the numbers are the ones measured with demo data (1280 × 720).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { Tour } from "./Tour";
import type { TourStep } from "./tourChapters";

let container: HTMLDivElement;
let root: Root;
let box: HTMLDivElement;
const rect = (left: number, top: number, width: number, height: number) =>
  () => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

function sidePanelWith(height: number) {
  // A side panel: 408 px of it are shown, the content is taller.
  box = document.createElement("div");
  box.style.overflowY = "auto";
  Object.defineProperty(box, "clientHeight", { value: 408 });
  Object.defineProperty(box, "clientWidth", { value: 425 });
  Object.defineProperty(box, "scrollHeight", { value: 2400 });
  box.getBoundingClientRect = rect(811, 273, 425, 408);
  const target = document.createElement("section");
  target.dataset.tour = "probe";
  target.getBoundingClientRect = rect(819, 273, 409, height);
  target.scrollIntoView = vi.fn();
  box.append(target);
  document.body.append(box);
  return target;
}
async function showTour(more: Partial<TourStep> = {}) {
  const run = { chapters: [{ id: "news-test", name: "Test", summary: "", steps: [{ target: '[data-tour="probe"]', title: "Probe", text: "Text", ...more }] }], chapter: 0, step: 0 };
  await act(async () => { root.render(<Tour run={run} onAction={() => undefined} onMove={() => undefined} onPause={() => undefined} onEnd={() => undefined} />); });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 720);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  box.remove();
  vi.unstubAllGlobals();
});
const ring = () => { const { left, top, width, height } = document.querySelector<HTMLElement>(".tour-ring")!.style; return [left, top, width, height]; };

describe("tour: targets in a scroll box", () => {
  it("scrolls a target taller than its box to the box's top and rings only what the box shows", async () => {
    const target = sidePanelWith(1241);
    await showTour();
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "start", inline: "nearest" });
    // The ring (8 px around the target) ends with the side panel, not 1241 px further down.
    expect(ring()).toEqual(["811px", "265px", "425px", "424px"]);
  });

  it("moves a target that fits the shortest way, as before", async () => {
    const target = sidePanelWith(56);
    await showTour();
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    expect([ring()[1], ring()[3]]).toEqual(["265px", "72px"]);
  });
});

describe("tour: a card that gets another width by its place", () => {
  it("is measured again before it is seen, so it never jumps (0.36, 600 × 1024)", async () => {
    vi.stubGlobal("innerWidth", 600);
    vi.stubGlobal("innerHeight", 1024);
    // 285 px high at its full width: too high for the room above the control. Beside it, it is narrower and 337 px high.
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) { return this.matches(".tour-card") ? (parseFloat(this.style.width) >= 440 ? 285 : 337) : 0; });
    onTestFinished(() => height.mockRestore());
    box = document.createElement("div");
    box.dataset.tour = "probe";
    box.getBoundingClientRect = rect(24, 301, 191, 537);
    box.scrollIntoView = vi.fn();
    document.body.append(box);
    await showTour();
    const { left, top, width } = document.querySelector<HTMLElement>(".tour-card")!.style;
    expect([left, top, width]).toEqual(["235px", "401px", "349px"]);
  });
});

describe("tour: a bar along the window's edge", () => {
  // The bar with the devices: it takes the free room beside its buttons, and a hidden copy of them measures their width.
  function bar() {
    box = document.createElement("div");
    box.dataset.tour = "probe";
    box.getBoundingClientRect = rect(0, 5, 777, 52);
    for (const [left, width, hidden] of [[16, 144, false], [168, 128, false], [440, 46, false], [16, 900, true]] as const) {
      const part = document.createElement("button");
      part.getBoundingClientRect = rect(left, 7, width, 48);
      if (hidden) part.setAttribute("aria-hidden", "true");
      box.append(part);
    }
    document.body.append(box);
  }
  it("keeps the whole ring inside the window", async () => {
    bar();
    await showTour();
    expect(ring()).toEqual(["4px", "4px", "781px", "61px"]); // 8 px around it, 4 px off the edge
  });
  it("rings only the buttons when the step says so", async () => {
    bar();
    await showTour({ hug: true });
    expect(ring()).toEqual(["8px", "4px", "486px", "59px"]);
  });
  it("cuts the control out of the shade with the ring's own box, and what the step works on with its rounded corners", async () => {
    bar();
    const device = document.createElement("div");
    device.id = "device";
    device.style.borderTopLeftRadius = "60px";
    device.getBoundingClientRect = rect(900, 80, 200, 400);
    Object.defineProperty(device, "offsetWidth", { value: 400 }); // drawn at half its size
    document.body.append(device);
    onTestFinished(() => device.remove());
    await showTour({ hug: true, also: "#device" });
    const shade = document.querySelector<HTMLElement>(".tour-shade")!.style.clipPath;
    expect(shade).toMatch(/^path\(evenodd, "M0 0H1280V720H0Z/);
    expect(shade).toContain("M930 80h140a30 30 0 0 1 30 30v340");
  });
  it("keeps the control bright and usable when it lies in what stays in sight (the button on the mixer's card)", async () => {
    bar();
    const card = document.createElement("div");
    card.id = "card";
    card.getBoundingClientRect = rect(0, 0, 900, 300);
    Object.defineProperty(card, "offsetWidth", { value: 900 });
    document.body.append(card);
    onTestFinished(() => card.remove());
    await showTour({ hug: true, also: "#card" });
    // One hole, the card's: a second one in it would be dark again (evenodd) and take the taps.
    const holes = document.querySelector<HTMLElement>(".tour-shade")!.style.clipPath.match(/M[^MZ]+Z/g)!.slice(1);
    expect(holes.filter((hole) => !/h0/.test(hole))).toEqual([expect.stringMatching(/^M0 0h900/)]);
    expect(document.querySelector(".tour-ring")).not.toBeNull();
  });
});

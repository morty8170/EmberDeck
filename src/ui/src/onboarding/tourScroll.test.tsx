// How the tour brings a target into view (Tour.tsx; final check of the 0.31 tour): a target taller than the box it
// scrolls in starts at the box's top instead of lining up its bottom edge, and the highlight is the part the box shows.
// happy-dom has no layout, so the boxes' sizes are given; the numbers are the ones measured with demo data.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Tour } from "./Tour";

let container: HTMLDivElement;
let root: Root;
let box: HTMLDivElement;
const rect = (left: number, top: number, width: number, height: number) =>
  () => ({ left, top, width, height, x: left, y: top, right: left + width, bottom: top + height, toJSON: () => ({}) }) as DOMRect;

function sidePanelWith(height: number) {
  // The device centre's side panel: 408 px of it are shown, the content is taller.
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
async function showTour() {
  const run = { chapters: [{ id: "news-test", name: "Test", summary: "", steps: [{ target: '[data-tour="probe"]', title: "Probe", text: "Text" }] }], chapter: 0, step: 0 };
  await act(async () => { root.render(<Tour run={run} onAction={() => undefined} onMove={() => undefined} onPause={() => undefined} onEnd={() => undefined} />); });
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  box.remove();
});

describe("tour: targets in a scroll box", () => {
  it("scrolls a target taller than its box to the box's top and rings only what the box shows", async () => {
    const target = sidePanelWith(1241);
    await showTour();
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "start", inline: "nearest" });
    // The ring (8 px around the target) ends with the side panel, not 1241 px further down.
    const ring = document.querySelector<HTMLElement>(".tour-ring")!;
    expect([ring.style.left, ring.style.top, ring.style.width, ring.style.height]).toEqual(["811px", "265px", "425px", "424px"]);
  });

  it("moves a target that fits the shortest way, as before", async () => {
    const target = sidePanelWith(56);
    await showTour();
    expect(target.scrollIntoView).toHaveBeenCalledWith({ block: "nearest", inline: "nearest" });
    const ring = document.querySelector<HTMLElement>(".tour-ring")!;
    expect([ring.style.top, ring.style.height]).toEqual(["265px", "72px"]);
  });
});

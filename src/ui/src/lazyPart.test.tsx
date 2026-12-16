// Component tests (happy-dom): parts that load when first needed (lazyPart.tsx). The "file" is a promise the test
// settles itself, so the first moment, a slow load, a missing file and a later retry can each be watched.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DialogBoundary } from "./ErrorBoundary";
import { lazyModule, lazyPart, partsLoading, quietLoadMs, type PartState } from "./lazyPart";

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function Greeting({ name }: { name: string }) { return <p>Hallo {name}</p>; }

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const show = (node: ReactNode) => act(async () => { root.render(node); });
const arrive = () => act(async () => { await partsLoading(); });

describe("parts that load when first needed", () => {
  it("shows nothing in the first moment, then the part with its props", async () => {
    const file = deferred<typeof Greeting>();
    const load = vi.fn(() => file.promise);
    const Part = lazyPart(load);
    await show(<Part name="Testgerät" />);
    expect(container.textContent).toBe("");
    expect(container.querySelector("[role=status]")).toBeNull();
    file.resolve(Greeting);
    await arrive();
    expect(container.textContent).toBe("Hallo Testgerät");
    // One load for every place that shows it, also after it arrived.
    await show(<><Part name="A" /><Part name="B" /></>);
    expect(container.textContent).toBe("Hallo AHallo B");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shows the usual loading line only when the load takes longer", async () => {
    vi.useFakeTimers();
    const file = deferred<typeof Greeting>();
    const Part = lazyPart(() => file.promise);
    await show(<Part name="X" />);
    await act(async () => { vi.advanceTimersByTime(quietLoadMs - 1); });
    expect(container.querySelector("[role=status]")).toBeNull();
    await act(async () => { vi.advanceTimersByTime(1); });
    expect(container.querySelector("[role=status]")?.textContent).toContain("Wird geladen …");
    file.resolve(Greeting);
    await arrive();
    expect(container.querySelector("[role=status]")).toBeNull();
    expect(container.textContent).toBe("Hallo X");
  });

  it("renders a part loaded ahead of time at once", async () => {
    const Part = lazyPart(() => Promise.resolve(Greeting));
    Part.preload();
    await arrive();
    act(() => root.render(<Part name="sofort" />));
    expect(container.textContent).toBe("Hallo sofort");
  });

  it("explains a missing file instead of an empty place, reports it and tries again on request", async () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const missing = new TypeError("Failed to fetch dynamically imported module: ./Setup-AbCdEfGh.js");
    const load = vi.fn<() => Promise<typeof Greeting>>().mockRejectedValueOnce(missing).mockResolvedValueOnce(Greeting);
    const Part = lazyPart(load);
    await show(<Part name="Y" />);
    await arrive();
    const alert = container.querySelector("[role=alert]");
    expect(alert?.textContent).toContain("Dieser Teil von EmberDeck konnte nicht geladen werden.");
    expect(alert?.textContent).toContain("installiere es erneut");
    expect(reported).toHaveBeenCalledWith(missing);
    await act(async () => { container.querySelector<HTMLButtonElement>("button")!.click(); });
    await arrive();
    expect(container.textContent).toBe("Hallo Y");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("offers the given way out beside the retry, with the icon hidden from screen readers", async () => {
    // Findings C2-4 (a missing setup file locked the dashboard, also over restarts) and C1-9.
    vi.stubGlobal("reportError", vi.fn());
    const giveUp = vi.fn();
    const Part = lazyPart(() => Promise.reject(new Error("missing")), { failedActions: () => <button onClick={giveUp}>Später einrichten</button> });
    await show(<Part />);
    await arrive();
    const alert = container.querySelector("[role=alert]")!;
    const buttons = [...alert.querySelectorAll("button")];
    expect(buttons.map((b) => b.textContent)).toEqual(["Erneut versuchen", "Später einrichten"]);
    expect(buttons[0].querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    await act(async () => { buttons[1].click(); });
    expect(giveUp).toHaveBeenCalledTimes(1);
  });

  it("puts the loading line and the error message into the given frame", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("reportError", vi.fn());
    const states: PartState[] = [];
    const file = deferred<typeof Greeting>();
    const Part = lazyPart(() => file.promise, { frame: (content, state) => { states.push(state); return <section data-state={state}>{content}</section>; } });
    await show(<Part name="Z" />);
    expect(container.querySelector("section")?.dataset.state).toBe("waiting");
    expect(container.querySelector("section")?.textContent).toBe("");
    await act(async () => { vi.advanceTimersByTime(quietLoadMs); });
    expect(container.querySelector("section")?.dataset.state).toBe("loading");
    file.reject(new Error("missing"));
    await arrive();
    expect(container.querySelector("section")?.dataset.state).toBe("failed");
    expect(container.querySelector("section [role=alert]")).not.toBeNull();
    expect(states).toEqual(expect.arrayContaining(["waiting", "loading", "failed"]));
  });

  it("leaves errors inside a loaded part to the error boundary around it", async () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    function Broken(): never { throw new Error("render bug"); }
    const Part = lazyPart(() => Promise.resolve(Broken));
    await show(<DialogBoundary><Part /></DialogBoundary>);
    await arrive();
    expect(container.textContent).toContain("Dieser Bereich konnte nicht angezeigt werden.");
    expect(container.textContent).not.toContain("konnte nicht geladen werden");
    expect(reported).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("modules that load when first needed (data such as the release notes)", () => {
  it("loads once on the first ask, is there at once afterwards, and tests wait for it like for a part", async () => {
    const file = deferred<{ notes: string[] }>();
    const load = vi.fn(() => file.promise);
    const notes = lazyModule(load);
    expect(notes.now()).toBeNull();
    expect(load).not.toHaveBeenCalled();
    const first = notes();
    expect(partsLoading()).not.toBeNull();
    file.resolve({ notes: ["Neu"] });
    await arrive();
    expect(await first).toEqual({ notes: ["Neu"] });
    expect(notes.now()).toEqual({ notes: ["Neu"] });
    expect(await notes()).toBe(notes.now());
    expect(load).toHaveBeenCalledTimes(1);
    expect(partsLoading()).toBeNull();
  });

  it("reports a missing file like a part, never blocks the waiting tests, and tries again on the next ask", async () => {
    const reported = vi.fn();
    vi.stubGlobal("reportError", reported);
    const missing = new TypeError("Failed to fetch dynamically imported module: ./whatsNew-AbCdEfGh.js");
    const load = vi.fn<() => Promise<{ notes: string[] }>>().mockRejectedValueOnce(missing).mockResolvedValueOnce({ notes: [] });
    const notes = lazyModule(load);
    await expect(notes()).rejects.toBe(missing);
    await arrive();
    expect(reported).toHaveBeenCalledWith(missing);
    expect(notes.now()).toBeNull();
    expect(await notes()).toEqual({ notes: [] });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("loads ahead of time on preload, without an unhandled failure", async () => {
    vi.stubGlobal("reportError", vi.fn());
    const load = vi.fn<() => Promise<{ notes: string[] }>>().mockRejectedValueOnce(new Error("missing")).mockResolvedValueOnce({ notes: ["Neu"] });
    const notes = lazyModule(load);
    notes.preload();
    await arrive();
    expect(notes.now()).toBeNull();
    notes.preload();
    await arrive();
    expect(notes.now()).toEqual({ notes: ["Neu"] });
    notes.preload();
    expect(load).toHaveBeenCalledTimes(2);
  });
});

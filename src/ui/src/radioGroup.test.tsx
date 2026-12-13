// Component tests (happy-dom, no host): choice chips and choice lists are radio groups with one Tab stop each; the arrow
// keys, Home and End move and choose, as in the WAI-ARIA radio group pattern. Tapping stays as it was.
import { act, StrictMode, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "./types";

vi.mock("./DeckContext", async () => {
  const { defaultProfile } = await import("./profile");
  const profile: Profile = defaultProfile();
  return {
    useDeck: () => ({ profile }), useDeckActions: () => ({}), useProfile: () => profile,
    useDeckStatus: () => ({ version: "" }), useSnapshot: () => undefined, useSnapshotOf: () => ({}),
  };
});

import { ChoiceChips, ChoiceList } from "./dialogs";
import { useRadioGroup } from "./radioGroup";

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
});
async function render(node: ReactNode) {
  await act(async () => { root.render(<StrictMode>{node}</StrictMode>); });
}
async function press(key: string) {
  await act(async () => { (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); });
}
const radios = () => [...container.querySelectorAll<HTMLElement>('[role="radio"]')];
const checked = () => radios().find((r) => r.getAttribute("aria-checked") === "true")?.textContent;
const stops = () => radios().filter((r) => r.tabIndex === 0).map((r) => r.textContent);

function Chips({ onChange }: { onChange?: (v: string) => void }) {
  const [value, setValue] = useState("110 %");
  return <ChoiceChips label="Schriftgröße" value={value} options={["90 %", "100 %", "110 %", "120 %"].map((v) => [v, v] as const)}
    onChange={(v) => { setValue(v); onChange?.(v); }} />;
}

describe("choice chips", () => {
  it("are one Tab stop: only the chosen chip", async () => {
    await render(<Chips />);
    expect(stops()).toEqual(["110 %"]);
  });

  it("move and choose with the arrow keys, wrapping at the ends, and jump with Home and End", async () => {
    const changed = vi.fn();
    await render(<Chips onChange={changed} />);
    radios().find((r) => r.textContent === "110 %")!.focus();
    await press("ArrowRight");
    expect(checked()).toBe("120 %");
    expect(document.activeElement?.textContent).toBe("120 %");
    await press("ArrowDown");
    expect(checked()).toBe("90 %");
    await press("ArrowLeft");
    expect(checked()).toBe("120 %");
    await press("Home");
    expect(checked()).toBe("90 %");
    await press("End");
    expect(checked()).toBe("120 %");
    expect(stops()).toEqual(["120 %"]);
    expect(changed.mock.calls.map(([v]) => v)).toEqual(["120 %", "90 %", "120 %", "90 %", "120 %"]);
  });

  it("leave other keys alone", async () => {
    const changed = vi.fn();
    await render(<Chips onChange={changed} />);
    radios()[2].focus();
    await press("a");
    await press("Tab");
    expect(changed).not.toHaveBeenCalled();
  });
});

describe("choice list", () => {
  function List() {
    const [value, setValue] = useState("");
    return <ChoiceList label="Zu schützender Monitor" value={value} onChange={setValue}
      options={[{ value: "", label: "Automatisch" }, { value: "a", label: "Display 2" }, { value: "b", label: "Display 3" }]} />;
  }
  it("is one Tab stop and chooses with the arrow keys", async () => {
    await render(<List />);
    expect(stops()).toEqual(["Automatisch"]);
    radios()[0].focus();
    await press("ArrowDown");
    expect(checked()).toBe("Display 2");
    await press("ArrowUp");
    await press("ArrowUp");
    expect(checked()).toBe("Display 3");
  });
});

describe("useRadioGroup", () => {
  function Group({ value }: { value?: string }) {
    const [current, setCurrent] = useState(value);
    const options = ["A", "B", "C"];
    const group = useRadioGroup(options, current);
    return <div role="radiogroup" aria-label="Test" onKeyDown={group.onKeyDown}>
      {options.map((o, i) => <button key={o} role="radio" aria-checked={o === current} tabIndex={group.tabIndex(i)} disabled={o === "B"} onClick={() => setCurrent(o)}>{o}</button>)}
    </div>;
  }
  it("makes the first option the Tab stop while none is chosen", async () => {
    await render(<Group />);
    expect(stops()).toEqual(["A"]);
  });
  it("skips disabled options", async () => {
    await render(<Group value="A" />);
    radios()[0].focus();
    await press("ArrowRight");
    expect(checked()).toBe("C");
  });

  it("a careful group (a device's rights) only moves, never chooses by itself and never goes round", async () => {
    // Finding C1-4: an arrow up on "Nur ansehen" landed on "Programme starten" and chose it at once.
    const onChange = vi.fn();
    const tiers = [{ value: "view", label: "Nur ansehen" }, { value: "control", label: "Bedienen" }, { value: "launch", label: "Programme starten" }] as const;
    await render(<ChoiceList label="Was das Gerät darf" value="view" options={tiers} onChange={onChange} careful />);
    radios()[0].focus();
    await press("ArrowUp");
    expect(document.activeElement?.textContent).toContain("Nur ansehen");
    await press("ArrowDown");
    await press("ArrowDown");
    await press("ArrowDown");
    expect(document.activeElement?.textContent).toContain("Programme starten");
    expect(onChange).not.toHaveBeenCalled();
    expect(checked()).toContain("Nur ansehen");
    // Space or Enter (the option's own click) chooses.
    await act(async () => { (document.activeElement as HTMLElement).click(); });
    expect(onChange).toHaveBeenCalledWith("launch");
  });
});

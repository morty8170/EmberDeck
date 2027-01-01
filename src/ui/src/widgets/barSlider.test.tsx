// The sideways bar (a monitor's brightness): the finger that pulls it has it, whoever else touches it meanwhile.
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, getByRole, render } from "../test/dom";
import { BarSlider } from "./BarSlider";

afterEach(cleanup);

it("goes on for the finger that began it: a second one neither moves it nor ends it", async () => {
  const onCommit = vi.fn<(value: number) => void>();
  await render(<BarSlider label="Helligkeit" value={0.8} onCommit={onCommit} />);
  const bar = getByRole("slider", "Helligkeit"), level = () => bar.getAttribute("aria-valuenow");
  for (const el of [bar, ...bar.querySelectorAll("*")]) el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 40, width: 100, height: 40, x: 0, y: 0, toJSON: () => ({}) });
  const at = (type: string, x: number, pointerId = 1) => act(async () => { bar.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: 20, pointerId, isPrimary: pointerId === 1, pointerType: "touch" })); });
  await at("pointerdown", 80); await at("pointermove", 60);
  expect(level()).toBe("60");
  for (const end of ["pointerup", "pointercancel"]) { await at("pointerdown", 10, 2); await at("pointermove", 5, 2); await at(end, 5, 2); }
  expect(level()).toBe("60");
  await at("pointermove", 40); await at("pointerup", 40);
  expect([level(), onCommit.mock.calls.at(-1)]).toEqual(["40", [0.4]]);
  expect(onCommit.mock.calls.every(([value]) => value >= 0.4)).toBe(true);
});

// From when on a temperature is marked, for each part, and that one swaying around its mark keeps how it looks.
import { describe, expect, it } from "vitest";
import { hotFrom, isHot } from "./rules";

describe("a high temperature", () => {
  it.each([["cpu", 88, true], ["cpu", 87, false], ["gpu", 90, true], ["gpu", 89, false], ["cpu", 100, true], ["gpu", 40, false]] as const)("%s at %d °C: %s", (part, temperature, hot) => { expect(isHot(part, temperature)).toBe(hot); });
  it("goes by the whole degrees that stand there", () => {
    expect([isHot("cpu", 87.5), isHot("cpu", 87.4), isHot("gpu", 89.6)]).toEqual([true, false, true]);
  });
  it("is none without a reading", () => {
    expect([isHot("cpu", null), isHot("gpu", undefined), isHot("gpu", null, true)]).toEqual([false, false, false]);
  });
  it("stays marked while it sways around its mark, and not for long", () => {
    for (const part of ["cpu", "gpu"] as const) expect([0, -1, -2, -3].map((more) => isHot(part, hotFrom[part] + more, true))).toEqual([true, true, true, false]);
  });
});

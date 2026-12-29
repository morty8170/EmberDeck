// The page counts along with the PC, so its count has to be the PC's. How the transport uses it: send/lane.test.ts.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMMAND_BURST, commandRate, COMMANDS_PER_SECOND, FREE_COMMANDS } from "./commandRate";

const host = readFileSync(join(__dirname, "../../../EmberDeck/Services/Remote/RemoteServer.cs"), "utf8");

describe("the PC's limit of commands", () => {
  it("is the same number here and there", () => {
    const [, second, burst] = /CommandsPerSecond = (\d+), CommandBurst = (\d+);/.exec(host)!;
    expect([COMMANDS_PER_SECOND, COMMAND_BURST]).toEqual([Number(second), Number(burst)]);
  });
  it("whoever can wait leaves some free, and then goes as fast as the PC takes it", () => {
    let now = 0, went = 0;
    const rate = commandRate(() => now);
    while (!rate.wait()) { rate.sent(); went++; }
    expect(went).toBe(COMMAND_BURST - FREE_COMMANDS);
    // Exactly as long as it says, never a moment too early.
    const wait = rate.wait();
    now += wait - 1;
    expect(rate.wait()).toBeGreaterThan(0);
    now += 1;
    expect(rate.wait()).toBe(0);
    for (const end = now + 10_000; now < end; now += rate.wait() || 1) if (!rate.wait()) { rate.sent(); went++; }
    expect(went).toBeLessThanOrEqual(COMMAND_BURST - FREE_COMMANDS + 10 * COMMANDS_PER_SECOND + 2);
    expect(went).toBeGreaterThan(COMMAND_BURST - FREE_COMMANDS + 9 * COMMANDS_PER_SECOND);
  });
  it("what does not ask for room counts all the same, and a clock that stands or jumps back gives none away", () => {
    let now = 1_000;
    const rate = commandRate(() => now);
    for (let i = 0; i < 60; i++) rate.sent();
    expect(rate.wait()).toBe((FREE_COMMANDS + 1) * 1000 / COMMANDS_PER_SECOND);
    now = 0;
    expect(rate.wait()).toBe((FREE_COMMANDS + 1) * 1000 / COMMANDS_PER_SECOND);
    now = 1e9;
    expect(rate.wait()).toBe(0);
  });
});

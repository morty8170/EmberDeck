import { vi } from "vitest";

/** Waits for something that must come: a part loaded when first needed, an answer on its way. No measurement: it goes on as
 *  soon as the check passes, and only a real hang uses the minute up. vi.waitFor alone gives up after one second, which a busy
 *  PC (a second suite beside this one, GitHub's machine counting the coverage) can need for compiling such a part. */
export const soon = <T>(check: () => T | Promise<T>) => vi.waitFor(check, { timeout: 60_000 });

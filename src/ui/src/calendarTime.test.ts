import { afterEach, describe, expect, it } from "vitest";
import { eventTime } from "./calendarTime";

// Node reads TZ again when it changes, so one test file can check several time zones.
const original = process.env.TZ;
afterEach(() => { process.env.TZ = original; });

describe("calendar event times", () => {
  for (const zone of ["America/New_York", "Europe/Berlin", "Asia/Tokyo"]) {
    it(`reads an all-day date as local midnight in ${zone}`, () => {
      process.env.TZ = zone;
      const start = new Date(eventTime("2026-12-15", true));
      expect([start.getFullYear(), start.getMonth(), start.getDate(), start.getHours(), start.getMinutes()]).toEqual([2026, 11, 15, 0, 0]);
      // The exclusive end "2026-12-16" is still ahead on the evening of the 15th (UTC-5: 19:00 local is after midnight UTC).
      const evening = new Date(2026, 11, 15, 19, 0).getTime();
      expect(eventTime("2026-12-16", true)).toBeGreaterThan(evening);
    });
  }
  it("keeps the offset of a date with time", () => {
    process.env.TZ = "America/New_York";
    expect(eventTime("2026-12-15T09:30:00+01:00", false)).toBe(Date.UTC(2026, 11, 15, 8, 30));
    expect(Number.isNaN(eventTime("kein Datum", true))).toBe(true);
  });
});

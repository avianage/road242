import { describe, expect, it } from "vitest";
import {
  addDays,
  ageOn,
  daysBetween,
  formatDate,
  isDateKey,
  isoWeekday,
} from "../src/lib/dates.ts";
import { todayInIndia } from "../src/lib/today.ts";

describe("todayInIndia", () => {
  it("changes day at 18:30 UTC, which is midnight in India", () => {
    expect(todayInIndia(new Date("2026-12-27T18:29:59Z"))).toBe("2026-12-27");
    expect(todayInIndia(new Date("2026-12-27T18:30:00Z"))).toBe("2026-12-28");
  });

  it("is right across a year end", () => {
    expect(todayInIndia(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });

  it("ignores the timezone of the process", () => {
    const before = process.env.TZ;
    try {
      for (const zone of ["UTC", "America/Los_Angeles", "Pacific/Kiritimati"]) {
        process.env.TZ = zone;
        expect(todayInIndia(new Date("2026-12-27T18:30:00Z"))).toBe("2026-12-28");
        expect(addDays("2026-12-27", 1)).toBe("2026-12-28");
        expect(formatDate("2026-12-28", "long")).toBe("Mon 28 December 2026");
      }
    } finally {
      if (before === undefined) delete process.env.TZ;
      else process.env.TZ = before;
    }
  });
});

describe("calendar dates", () => {
  it("counts days", () => {
    expect(daysBetween("2026-12-28", "2027-08-29")).toBe(244);
    expect(daysBetween("2027-08-30", "2027-08-29")).toBe(-1);
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(isoWeekday("2026-12-28")).toBe(1);
    expect(isoWeekday("2027-08-29")).toBe(7);
  });

  it("changes age on the birthday", () => {
    expect(ageOn("1990-06-15", "2027-06-14")).toBe(36);
    expect(ageOn("1990-06-15", "2027-06-15")).toBe(37);
  });

  it("rejects dates that don't exist", () => {
    expect(isDateKey("2027-02-29")).toBe(false);
    expect(isDateKey("28-12-2026")).toBe(false);
    expect(isDateKey("2026-12-28")).toBe(true);
  });
});

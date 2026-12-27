import { describe, expect, it } from "vitest";
import { parseSettings, parseWelcome } from "../src/lib/forms.ts";
import { hashPassword, isPasswordHash, verifyPassword } from "../src/lib/password.ts";

const good = {
  heightCm: "180",
  weightKg: "80",
  birthDate: "1990-06-15",
  proteinMinG: "105",
  proteinMaxG: "120",
  activityFactor: "1.5",
  restDayKcal: "",
  fatPercent: "28",
  fatPercentLong: "20",
  carbsG: "",
  carbsLongG: "",
  fuelAfterMin: "75",
  fuelMinGPerHour: "30",
  fuelMaxGPerHour: "50",
};
const errors = (change: Record<string, string>) => {
  const result = parseSettings({ ...good, ...change }, "2026-12-28");
  return result.ok ? {} : result.errors;
};

describe("settings form", () => {
  it("accepts the defaults, with empty fields meaning automatic", () => {
    const result = parseSettings(good, "2026-12-28");
    expect(result).toMatchObject({
      ok: true,
      data: { body: { heightCm: 180 }, settings: { restDayKcal: null, carbsG: null } },
    });
  });

  it("refuses a large deficit and names the lowest figure", () => {
    expect(errors({ restDayKcal: "1500" }).restDayKcal).toContain("2363");
    expect(errors({ restDayKcal: "2363" })).toEqual({});
  });

  it("explains bad values next to the right field", () => {
    expect(errors({ heightCm: "" })).toEqual({ heightCm: "Enter a number." });
    expect(errors({ heightCm: "5.9" })).toEqual({ heightCm: "Enter 120 to 230 cm." });
    expect(errors({ weightKg: "abc" })).toEqual({ weightKg: "Enter a number." });
    expect(errors({ carbsG: "20" })).toEqual({ carbsG: "Enter 100 to 1200 g." });
    expect(errors({ birthDate: "2027-02-30" })).toEqual({ birthDate: "Enter a date." });
    expect(errors({ proteinMinG: "130" })).toHaveProperty("proteinMaxG");
    expect(errors({ fatPercentLong: "30" })).toHaveProperty("fatPercentLong");
    expect(errors({ fatPercent: "10" })).toHaveProperty("fatPercent");
  });
});

describe("welcome form", () => {
  it("needs a height", () => {
    expect(parseWelcome({ heightCm: "", weightKg: "80" })).toMatchObject({ ok: false });
    expect(parseWelcome({ heightCm: "180.5", weightKg: "80" })).toEqual({
      ok: true,
      data: { heightCm: 180.5, weightKg: 80 },
    });
  });
});

describe("password", () => {
  it("is checked against a salted hash with no $ in it", async () => {
    const [one, two] = await Promise.all([
      hashPassword("correct horse"),
      hashPassword("correct horse"),
    ]);
    expect(one).not.toBe(two);
    expect(one).not.toContain("$");
    expect(isPasswordHash(one)).toBe(true);
    expect(await verifyPassword("correct horse", one)).toBe(true);
    expect(await verifyPassword("wrong horse", one)).toBe(false);
    expect(await verifyPassword("correct horse", "nonsense")).toBe(false);
  });
});

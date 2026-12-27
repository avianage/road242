import { describe, expect, it } from "vitest";
import { readOwner } from "../src/lib/owner.ts";

const env = { OWNER_SEX: "male", OWNER_BIRTH_DATE: "1990-06-15", OWNER_WEIGHT_KG: "80.5" };

describe("my details from .env", () => {
  it("are read", () => {
    expect(readOwner(env)).toEqual({ sex: "male", birthDate: "1990-06-15", weightKg: 80.5 });
  });

  it("stop the app with the setting's name, and never the value, when wrong", () => {
    for (const [name, value] of [
      ["OWNER_SEX", "secret"],
      ["OWNER_BIRTH_DATE", "1990-02-30"],
      ["OWNER_WEIGHT_KG", "8055"],
    ]) {
      const read = () => readOwner({ ...env, [name]: value });
      expect(read).toThrow(name);
      expect(read).not.toThrow(value);
      expect(() => readOwner({ ...env, [name]: "" })).toThrow(name);
    }
  });
});

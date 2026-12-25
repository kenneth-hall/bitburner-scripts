import { describe, expect, it } from "vitest";
import { PLAN, donationFor, nextGraft } from "../src/bn8run.js";

describe("bn8run", () => {
  it("plans 30 distinct grafts (the Daedalus gate), focus aug first", () => {
    expect(new Set(PLAN).size).toBe(30);
    expect(PLAN).toHaveLength(30);
    expect(PLAN[0]).toBe("Neuroreceptor Management Implant");
  });
  it("resumes past owned augs and ends with null", () => {
    expect(nextGraft(["a", "b", "c"], ["a", "x"])).toBe("b");
    expect(nextGraft(["a"], ["a"])).toBe(null);
  });
  it("sizes donations to the gap", () => {
    expect(donationFor(0, 1)).toBe(0);
    expect(donationFor(-5, 1)).toBe(0);
    expect(donationFor(2.5e6, 2)).toBe(1.375e12);
  });
});

import { describe, it, expect } from "vitest";
import { PARAMS, newBelief, stepBelief, beliefMean, observe, decide, entryBudget, positionValue, stepPerf, breakerTripped } from "../src/stocktrader.js";

const run = (ups, belief = newBelief()) => ups.reduce((b, u) => stepBelief(b, u), belief);
const stock = (o) => ({ sym: "A", p: 0.5, vol: 0.005, ticks: PARAMS.minTicks, spread: 0.01, held: 0, ...o });

describe("belief filter", () => {
  it("stays a distribution, learns direction, and re-learns after a flip", () => {
    const up = run(Array(40).fill(true));
    expect(up.reduce((a, b) => a + b)).toBeCloseTo(1, 9);
    expect(beliefMean(up)).toBeGreaterThan(0.65);
    expect(beliefMean(run(Array(20).fill(false), up))).toBeLessThan(0.5);
  });
  it("is symmetric at a coin flip start", () => expect(beliefMean(newBelief())).toBeCloseTo(0.5, 9));
  it("observe ignores an unchanged price", () => {
    const a = observe(observe(null, 100), 101);
    expect(a.ticks).toBe(1);
    expect(observe(a, 101)).toBe(a);
  });
});

describe("decide", () => {
  it("opens long on high p, short on low p, best first", () => {
    const { entries } = decide([stock({ p: 0.62 }), stock({ sym: "B", p: 0.3 })], false);
    expect(entries.map((e) => [e.sym, e.side])).toEqual([["B", -1], ["A", 1]]);
  });
  it("refuses thin history, weak edge, and spread it cannot repay", () => {
    expect(decide([stock({ p: 0.7, ticks: 5 })], false).entries).toEqual([]);
    expect(decide([stock({ p: 0.7, ticks: 5 })], true).entries).toHaveLength(1);
    expect(decide([stock({ p: 0.52 })], false).entries).toEqual([]);
    expect(decide([stock({ p: 0.62, spread: 0.2 })], false).entries).toEqual([]);
  });
  it("exits only when the edge on our side is gone", () => {
    const s = [stock({ p: 0.6, held: 1 }), stock({ sym: "B", p: 0.6, held: -1 })];
    expect(decide(s, false)).toEqual({ exits: ["B"], entries: [] });
  });
});

describe("money", () => {
  it("budgets a slice, bounded by cash and reserve, never tiny", () => {
    expect(entryBudget(300e6, 300e6, 0)).toBeCloseTo(300e6 / PARAMS.slices);
    expect(entryBudget(300e6, 50e6, 0)).toBeCloseTo(49.9e6);
    expect(entryBudget(300e6, 50e6, 45e6)).toBe(0);
  });
  it("values longs at bid and shorts at ask", () => {
    expect(positionValue([10, 100, 0, 0], 110, 108)).toBe(1080);
    expect(positionValue([0, 0, 10, 100], 90, 88)).toBe(1100);
  });
  it("breaker ignores outside spending but trips on trading losses", () => {
    let p = stepPerf(null, 100, 100);
    p = stepPerf(p, 20, 20); // 80 spent elsewhere, none lost
    expect(p.index).toBeCloseTo(1);
    expect(breakerTripped(p)).toBe(false);
    p = stepPerf({ ...p, cash: 0 }, 12, 0); // position fell 20 -> 12
    expect(breakerTripped(p)).toBe(true);
  });
});

// Offline simulator for src/stocktrader.js. Synthetic market: real measured spreads,
// ASSUMED forecast/volatility/flip behaviour (hidden in-game), swept over regimes.
// usage: node tools/stocksim.mjs [seeds] [ticks] [variant]
import { PARAMS, observe, beliefMean, decide, entryBudget, stepPerf, breakerTripped } from '../src/stocktrader.js';
const seeds = Number(process.argv[2] ?? 40), ticks = Number(process.argv[3] ?? 7200);
const SPREADS = [.004,.004,.004,.006,.006,.008,.01,.01,.01,.01,.012,.012,.012,.014,.016,.016,.018,.018,.018,.018,.018,.018,.018,.02,.02,.022,.022,.022,.022,.024,.024,.028,.0315];
const rng = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
function sim(seed, regime, params) {
  const r = rng(seed);
  const m = SPREADS.map((spread, i) => ({ sym: String(i), spread, px: 1000, p: .5 + (r() < .5 ? -1 : 1) * (regime.lo + r() * (regime.hi - regime.lo)), v: .004 + r() * .014, rec: null, n: 0, held: 0, avg: 0 }));
  let cash = 250e6, low = 250e6, trades = 0, perf = null;
  const val = (s) => s.held > 0 ? s.n * s.px * (1 - s.spread / 2) : s.held < 0 ? s.n * (2 * s.avg - s.px * (1 + s.spread / 2)) : 0;
  const eq = () => cash + m.reduce((a, s) => a + val(s), 0);
  for (let t = 0; t < ticks; t++) {
    for (const s of m) {
      if (r() < regime.flip) s.p = 1 - s.p;
      s.p = Math.min(.8, Math.max(.2, s.p + (r() - .5) * regime.walk));
      const mv = r() * s.v; s.px = r() < s.p ? s.px * (1 + mv) : s.px / (1 + mv);
      s.rec = observe(s.rec, s.px, params);
    }
    perf = stepPerf(perf, eq(), cash);
    if (breakerTripped(perf, params)) break;
    const plan = decide(m.map((s) => ({ sym: s.sym, p: beliefMean(s.rec.belief), vol: s.rec.vol, ticks: s.rec.ticks, spread: s.spread, held: s.held })), false, params);
    for (const k of plan.exits) { const s = m[k]; cash += val(s) - 1e5; s.held = 0; s.n = 0; trades++; }
    for (const e of plan.entries) {
      const b = entryBudget(eq(), cash, 0, params); if (!b) break;
      const s = m[e.sym]; s.avg = s.px * (1 + e.side * s.spread / 2); s.n = b / (s.px * (1 + s.spread / 2)); s.held = e.side; cash -= s.n * s.avg + 1e5;
    }
    perf.cash = cash;
    low = Math.min(low, eq());
  }
  return { x: eq() / 250e6, low: low / 250e6, trades };
}
const REGIMES = {
  base: { lo: .05, hi: .15, flip: .006, walk: .004 }, weak: { lo: .02, hi: .10, flip: .006, walk: .004 },
  flippy: { lo: .05, hi: .15, flip: .015, walk: .004 }, noEdge: { lo: 0, hi: 0, flip: 0, walk: 0 } };
const VARIANTS = { default: {}, slices2: { slices: 2 }, slices4: { slices: 4 }, slowExit: { exitEdge: -.04 } };
for (const [vn, v] of Object.entries(VARIANTS).filter(([n]) => !process.argv[4] || n === process.argv[4])) {
  const cells = Object.entries(REGIMES).map(([rn, reg]) => {
    const out = Array.from({ length: seeds }, (_, i) => sim(i + 1, reg, { ...PARAMS, ...v }));
    const q = (k, f) => out.map((o) => o[k]).sort((a, b) => a - b)[Math.floor(f * out.length)];
    return `${rn}: med x${q('x', .5).toFixed(2)} p10 x${q('x', .1).toFixed(2)} low ${q('low', .1).toFixed(2)} n${q('trades', .5)}`;
  });
  console.log(vn.padEnd(9), cells.join(' | '));
}

/**
 * stocktrader.js - BN8 stock engine (long + short, pre-4S and 4S). Resident on home.
 *
 * WHY. BN8 zeroes every other income source, so this script IS the economy there.
 * Mechanics: docs/stock-reference.md; strategy: docs/stock-engine.md.
 *
 * SIGNAL. Forecast = P(price rises next tick). Without 4S it is hidden, so each stock
 * carries a small Bayesian filter (belief over a grid of forecasts) updated by every
 * up/down tick, with a per-tick chance that the forecast flipped (p -> 1-p) or drifted.
 * With 4S TIX the filter is replaced by getForecast()/getVolatility().
 *
 * TRADING. Expected drift per tick = (2p - 1) * mean |move|. Enter only when drift over
 * HORIZON ticks beats the spread (the real friction); leave when the edge is gone.
 * Parameters were tuned with tools/stocksim.mjs, not on live money.
 *
 * Controls (files on home):
 *   stock-off.txt      close every position and stand by (delete it to resume).
 *                      The breaker writes this itself after a maxLoss drawdown: in
 *                      simulation a market with no edge bled 85%, so losses must stop.
 *   stock-reserve.txt  a number: cash the trader never invests
 * Output: stock-state.json (snapshot), stock-log.json (trades + equity samples),
 *   stock-history.json (raw mid prices per tick, for tools/stockcal.mjs).
 *
 * Money inside positions is invisible to other scripts' budgets, and an augmentation
 * install destroys it (docs/stock-engine.md section 2).
 *
 * RAM hygiene: symbols are hard-coded (measured list) to save getSymbols' 2 GB.
 * ASCII-only: seeded via wget (docs/dev-server.md).
 */
import { recordTransaction } from "./translog.js";

const SYMBOLS = ["ECP", "MGCP", "BLD", "CLRK", "OMTK", "FSIG", "KGI", "FLCM", "STM", "DCOMM", "HLS",
  "VITA", "ICRS", "UNV", "AERO", "OMN", "SLRS", "GPH", "NVMD", "WDS", "LXO", "RHOC", "APHE", "SYSC",
  "CTK", "NTLK", "OMGA", "FNS", "JGN", "SGC", "CTYS", "MDYN", "TITN"];
const STATE_FILE = "stock-state.json";
const LOG_FILE = "stock-log.json";
const HISTORY_FILE = "stock-history.json"; // raw mids, for calibrating the filter offline
const HISTORY_CAP = 1500;
const HISTORY_EVERY = 5; // ticks between writes
const OFF_FILE = "stock-off.txt";
const RESERVE_FILE = "stock-reserve.txt";
const COMMISSION = 100_000;
const LOG_CAP = 1500;
const EQUITY_SAMPLE_MS = 5 * 60_000;
const STATE_MAX_GAP_MS = 60_000; // a longer gap means unseen ticks: discard the beliefs

export const PARAMS = {
  flip: 0.006,       // per-tick chance the forecast inverts
  drift: 0.02,       // per-tick chance the forecast moves one grid step, each way
  minTicks: 120,     // observations before a stock is tradeable without 4S
  horizon: 60,       // ticks an entry must pay back its spread within
  margin: 1.5,       // required (drift * horizon) / spread
  minEdge: 0.12,     // |2p - 1| needed to enter
  exitEdge: 0.02,    // leave when the edge in our direction drops below this
  slices: 3,         // equity/slices per position; share caps free cash for more
  maxLoss: 0.35,     // trading drawdown from peak that trips the breaker
  minPosition: 10e6, // commission is noise above this
  fourSBuyAt: 32e9,  // equity at which the $25b 4S TIX purchase is made
};

const GRID = [];
for (let i = 0; i <= 12; i++) GRID.push(0.2 + i * 0.05);

export const newBelief = () => GRID.map(() => 1 / GRID.length);

/** One Bayesian step: observe an up/down tick, then allow for flip and drift. Pure. */
export function stepBelief(belief, up, params = PARAMS) {
  let total = 0;
  const post = belief.map((b, i) => {
    const v = b * (up ? GRID[i] : 1 - GRID[i]);
    total += v;
    return v;
  });
  const n = post.length;
  const out = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const v = post[i] / total;
    out[i] += v * (1 - params.flip - 2 * params.drift);
    out[n - 1 - i] += v * params.flip;
    out[Math.max(0, i - 1)] += v * params.drift;
    out[Math.min(n - 1, i + 1)] += v * params.drift;
  }
  return out;
}

export const beliefMean = (belief) => belief.reduce((a, b, i) => a + b * GRID[i], 0);

/** Folds a new mid price into a stock's record. Pure (returns a new record). */
export function observe(rec, mid, params = PARAMS) {
  if (!rec) return { mid, ticks: 0, vol: 0, belief: newBelief() };
  if (mid === rec.mid) return rec;
  const move = Math.abs(mid / rec.mid - 1);
  const ticks = rec.ticks + 1;
  const weight = Math.max(1 / ticks, 0.02);
  return { mid, ticks, vol: rec.vol + (move - rec.vol) * weight, belief: stepBelief(rec.belief, mid > rec.mid, params) };
}

/**
 * Pure. Which positions to close and which to open.
 * stocks: [{sym, p, vol, ticks, spread, held: 0|1|-1}] ; known = 4S data in use.
 * Returns {exits: [sym], entries: [{sym, side, score}]} with entries best first.
 */
export function decide(stocks, known, params = PARAMS) {
  const exits = [];
  const entries = [];
  for (const s of stocks) {
    const edge = 2 * s.p - 1;
    if (s.held !== 0) {
      if (edge * s.held < params.exitEdge) exits.push(s.sym);
      continue;
    }
    if (!known && s.ticks < params.minTicks) continue;
    const gain = Math.abs(edge) * s.vol * params.horizon;
    const needEdge = known ? params.minEdge / 2 : params.minEdge;
    if (Math.abs(edge) < needEdge || gain < s.spread * params.margin) continue;
    entries.push({ sym: s.sym, side: edge > 0 ? 1 : -1, score: gain - s.spread });
  }
  entries.sort((a, b) => b.score - a.score);
  return { exits, entries };
}

/** Pure. Dollars for the next entry: an equal slice of equity, bounded by cash. */
export function entryBudget(equity, cash, reserve, params = PARAMS) {
  const spendable = Math.max(0, cash - reserve - COMMISSION);
  const budget = Math.min(spendable, Math.max(0, equity - reserve) / params.slices);
  return budget >= params.minPosition ? budget : 0;
}

/**
 * Pure. Trading performance index, blind to money other scripts add or spend.
 * perf: {index, peak, equity, cash} as left by the previous tick, or null.
 */
export function stepPerf(perf, equity, cash) {
  if (!perf || !(perf.equity > 0)) return { index: 1, peak: 1, equity, cash };
  const outside = cash - perf.cash;
  const index = perf.index * Math.max(0, (equity - outside) / perf.equity);
  return { index, peak: Math.max(perf.peak, index), equity, cash };
}

export const breakerTripped = (perf, params = PARAMS) => perf.index < perf.peak * (1 - params.maxLoss);

/** Pure. Liquidation value of a position ([long, longAvg, short, shortAvg]). */
export function positionValue(pos, askPx, bidPx) {
  return pos[0] * bidPx + pos[2] * (2 * pos[3] - askPx);
}

function readJson(ns, file, fallback) {
  try {
    return JSON.parse(ns.read(file)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const st = ns.stock;
  const caps = Object.fromEntries(SYMBOLS.map((s) => [s, st.getMaxShares(s)]));
  const prior = readJson(ns, STATE_FILE, {});
  const fresh = prior.ts && Date.now() - prior.ts < STATE_MAX_GAP_MS;
  let recs = fresh ? prior.recs ?? {} : {};
  const node = ns.getResetInfo().currentNode;
  const entry = ns.getResetInfo().lastNodeReset;
  let events = readJson(ns, LOG_FILE, []);
  let lastSample = 0;
  let hist = fresh ? readJson(ns, HISTORY_FILE, []) : [];
  let perf = fresh ? prior.perf ?? null : null;
  const note = (type, extra) => {
    events.push({ t: Date.now(), type, ...extra });
    if (events.length > LOG_CAP) events = events.slice(-LOG_CAP);
    ns.write(LOG_FILE, JSON.stringify(events), "w");
  };
  note("start", { node, resumedBeliefs: Boolean(fresh) });

  while (true) {
    await st.nextUpdate();
    const known = st.has4SDataTixApi();
    const off = ns.fileExists(OFF_FILE, "home");
    const reserve = Number(ns.read(RESERVE_FILE)) || 0;
    const quotes = {};
    const stocks = [];
    let invested = 0;
    for (const sym of SYMBOLS) {
      const askPx = st.getAskPrice(sym);
      const bidPx = st.getBidPrice(sym);
      const pos = st.getPosition(sym);
      const mid = (askPx + bidPx) / 2;
      recs[sym] = observe(recs[sym], mid);
      const value = positionValue(pos, askPx, bidPx);
      invested += value;
      quotes[sym] = { askPx, bidPx, pos, value };
      stocks.push({
        sym,
        p: known ? st.getForecast(sym) : beliefMean(recs[sym].belief),
        vol: known ? st.getVolatility(sym) / 2 : recs[sym].vol,
        ticks: recs[sym].ticks,
        spread: (askPx - bidPx) / mid,
        held: pos[0] > 0 ? 1 : pos[2] > 0 ? -1 : 0,
      });
    }
    const cashNow = () => ns.getServerMoneyAvailable("home");
    let equity = cashNow() + invested;
    hist.push(SYMBOLS.map((s) => Number(recs[s].mid.toPrecision(8))));
    if (hist.length > HISTORY_CAP) hist = hist.slice(-HISTORY_CAP);
    if (hist.length % HISTORY_EVERY === 0 || hist.length === HISTORY_CAP) ns.write(HISTORY_FILE, JSON.stringify(hist), "w");
    perf = off ? null : stepPerf(perf, equity, cashNow());

    const close = (sym, why) => {
      const { pos, value } = quotes[sym];
      const cost = pos[0] * pos[1] + pos[2] * pos[3];
      const px = pos[0] > 0 ? st.sellStock(sym, pos[0]) : st.sellShort(sym, pos[2]);
      note(px > 0 ? "close" : "close-failed", { sym, side: pos[0] > 0 ? "L" : "S", px, why, pnl: Math.round(value - cost - 2 * COMMISSION) });
    };

    if (!off && breakerTripped(perf)) {
      ns.write(OFF_FILE, "breaker: trading index " + perf.index.toFixed(3) + " vs peak " + perf.peak.toFixed(3), "w");
      ns.tprint("stocktrader: BREAKER TRIPPED - closing everything, see " + OFF_FILE);
      note("breaker", { index: perf.index, peak: perf.peak });
      for (const s of stocks) if (s.held !== 0) close(s.sym, "breaker");
    } else if (off) {
      for (const s of stocks) if (s.held !== 0) close(s.sym, OFF_FILE);
    } else if (!known && equity > PARAMS.fourSBuyAt) {
      // Everything goes to cash for this one purchase; the forecasts repay it.
      for (const s of stocks) if (s.held !== 0) close(s.sym, "4s-purchase");
      const before = cashNow();
      if (st.purchase4SMarketDataTixApi()) {
        const spent = before - cashNow();
        recordTransaction(ns, { type: "expense", source: "stock-access", tier: "4stix", detail: "4S Market Data TIX API", amount: spent, timestamp: Date.now(), time: new Date().toLocaleTimeString() });
        equity -= spent;
        note("bought-4s", { spent });
      }
    } else {
      const plan = decide(stocks, known);
      for (const sym of plan.exits) close(sym, "edge-gone");
      for (const e of plan.entries) {
        const budget = entryBudget(equity, cashNow(), reserve);
        if (budget === 0) break;
        const q = quotes[e.sym];
        const n = Math.min(caps[e.sym], Math.floor(budget / q.askPx));
        if (n * q.askPx < PARAMS.minPosition) continue;
        const px = e.side > 0 ? st.buyStock(e.sym, n) : st.buyShort(e.sym, n);
        note(px > 0 ? "open" : "open-failed", { sym: e.sym, side: e.side > 0 ? "L" : "S", n, px, score: e.score });
      }
    }

    if (perf) perf = { ...perf, equity, cash: cashNow() };

    const now = Date.now();
    if (now - lastSample > EQUITY_SAMPLE_MS) {
      lastSample = now;
      note("equity", { equity: Math.round(equity) });
    }
    ns.write(STATE_FILE, JSON.stringify({
      ts: now, node, nodeEnteredMs: entry, off, known4S: known, equity, money: cashNow(), invested, reserve, perf,
      held: stocks.filter((s) => s.held !== 0).map((s) => ({ sym: s.sym, side: s.held, p: s.p, value: quotes[s.sym].value })),
      recs,
    }), "w");
  }
}

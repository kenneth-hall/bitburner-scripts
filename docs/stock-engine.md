# Stock engine: strategy, `stocktrader.js`, live state

Mechanics, UI, API and the stock/server table are in [`stock-reference.md`](stock-reference.md);
read that first. This file is the part that churns.

## 0. The engine (built 2026-12-24, BN8)

`src/stocktrader.js`: resident on `home`, 28.35 GB, launched by hand (`run stocktrader.js`). In BN8 it
is the entire economy.

- **Signal without 4S:** for each stock, a small Bayesian filter over possible forecasts, updated by every
  up/down tick and allowing for flips and drift. With 4S TIX it uses the real forecast and volatility.
- **Entry:** expected gain over 60 ticks must beat 1.5× the spread, on ≥120 observed ticks.
  **Exit:** the edge on our side is gone. Long and short; about a third of equity per position.
- **4S:** at $32b equity it sells everything and buys 4S TIX ($25b) itself.
- **Breaker:** a 35% trading drawdown from peak closes everything and writes `stock-off.txt`. Money
  other scripts spend or add does not count as profit or loss.

| File on home | Meaning |
|---|---|
| `stock-off.txt` | close everything and stand by; delete to resume. **Check this first if it is silent** |
| `stock-reserve.txt` | a number: cash it must never invest |
| `stock-state.json` | snapshot: `equity`, `perf.index` (1 = break-even since start), `held`, beliefs |
| `stock-log.json` | every trade with P/L, plus equity every 5 min |
| `stock-history.json` | raw prices, last 1,500 ticks |

All three `.json` files sync to `logs/`. A restart within 60 s keeps the beliefs; after a longer gap it
starts over and will not trade for 120 ticks (8-12 min).

**Offline tools:** `tools/stockcal.mjs` measures the real edge from recorded prices.
`tools/stocksim.mjs [seeds] [ticks] [variant]` tests parameters on a synthetic market.
Use the simulator to compare variants, not to forecast profit.

### What the first session taught
- Trading on 25 ticks of history lost about 2-3% to churn. The minimum is now 120.
- With no edge at all the strategy bled 84% in simulation, which is why the breaker exists.
- The edge was then measured on real prices (`stock-reference.md` §2) and is stronger than the
  simulator's main case (typical forecast distance 0.16 against 0.10).
- First 16 minutes (15:31-15:47 UTC): $239.9m -> $398.9m, index 1.66, 6 wins in 16 closed trades.
  **Do not extrapolate:** one APHE long made $75.8m of the $94.8m realised. Many small losses and a few
  large wins is the expected shape; re-read `perf.index` for the current figure.

## 1. Where it fits

- **BN8 forces it:** script hacking, crime, company work, contracts, hacknet, infiltration and darknet
  all pay ×0; gang, corporation and Bladeburner are unavailable.
- **Elsewhere it is optional:** $30b for TIX + 4S TIX, long-only without SF8.2.
- Clearing BN8 once (SF8.1) makes WSE + TIX permanent in every node.

## 2. The install problem

An install wipes positions **and** cash (verified 2026-07-23: a $100m ECP position read 0 shares
afterwards), so selling first saves nothing. Capital lives for one install cycle. Therefore:
- In BN8, hold installs until the Red Pill. The in-game guide recommends **grafting** here, because it
  adds augmentations without a reset. Whether grafts count toward Daedalus's 30 is unverified.
- In aug-ratchet nodes, a trader only helps if its profit is spent before each install.

Access flags do survive an install, so they are bought once per node.

## 3. Rules for anything sharing the money

- Cash reads near $0 when fully invested. **Budget from `stock-state.json` `equity`, not from cash.**
- To fund a purchase, write the amount to `stock-reserve.txt`; cash builds up as positions close. It
  does not force a sale.
- Do not run `daemon.js` in BN8 (or anything that takes the action slot from `bn8run.js`): its companions spend trading capital on $0 hacking income.

## 4. Next steps, in order

**The engine has done its job.** In its first day equity went from $240m to about $10q (4S TIX included).
Growth is now roughly linear, about $0.5q/h, because positions hit the share caps. Money is no longer the
constraint, so market manipulation is not worth building in this node.

What remains is time, and `src/bn8run.js` (resident) runs it:

- **Why grafting:** it needs no install, so the cash survives until The Red Pill.
- **Why those 30 augs:** entropy cuts every multiplier by 0.98 per graft (x0.545 at 30), and level scales
  with the hacking multiplier. Computed from `logs/bn8recon-1798213959462.json`:

  | Selection | Hours | Hacking mult after 30 | Exp needed for 2,500 |
  |---|---|---|---|
  | 30 fastest | 15.3 | 0.97 | 5e37 (impossible) |
  | **Chosen** | **18.9** | **5.4** | **9e8** |
  | Most hacking | 29.8 | 18.9 | 3e4 |

- **Result:** 18.9 h as predicted, and the multiplier ended at **9.96, not 5.4**, because `violet Congruity
  Implant` (included only as a cheap filler) removes entropy. See `grafting-reference.md` §3.
- It buys openers, roots, grafts, joins Daedalus, donates and buys The Red Pill. It **never installs**.

Not planned: limit/stop orders (the engine already checks every tick) and `promoteStock` (needs a
darknet foothold).

## 5. History

- 2026-07-22/23 (BN2): API research; TIX bought for recon; install-boundary experiment. Its spread table
  is retired, because spreads are re-rolled per node.
- 2026-12-24 (BN8): engine built and started; reference split out.

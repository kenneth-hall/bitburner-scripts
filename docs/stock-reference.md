# Stock market reference (interface + mechanics)

The factual reference for this fork's stock market: access, the UI, every `ns.stock` call, how
prices move, and what is still unknown. **Strategy, the running engine and live state are in
[`stock-engine.md`](stock-engine.md).** Same split as the Bladeburner pair: this file should
rarely change.

**Sources, captured 2026-12-24 in BN8 (v3.0.2):** the in-game Documentation → Stock market page
(whole), every other in-game doc page searched for stock mentions (BitNode guides, Dark Web
Network, all four changelogs), the World → Stock Market panel (help dialog, tooltips, dropdowns,
Portfolio mode, expanded tickers), all `markdown/bitburner.stock*.md`, and live probes
(`stockprobe.js`, `stockrecon.js`, `tools/stockcal.mjs`). No game source was read.

Labels: **[doc]** the game says so · **[measured]** we observed it · **[inferred]** neither.

## 1. Access

| Purchase | Price | Needs | Gives |
|---|---|---|---|
| WSE account | $200m | - | Trading by hand in the UI |
| TIX API | $5b | - (not WSE) | Trading by script |
| 4S Market Data | $1b | WSE | Forecast + volatility **in the UI only** |
| 4S Market Data TIX API | $25b | TIX | `getForecast()` / `getVolatility()` |

- UI and script access are independent; so are the two 4S purchases. [doc]
- 4S prices scale per node (`FourSigmaMarketData(Api)Cost`; ×1 in BN8). Table:
  [`bitnodes.md`](bitnodes.md). [measured]
- **BN8** grants WSE + TIX, $250m, shorts, and limit/stop orders. 4S is not included. [measured]
- **SF8**: L1 WSE + TIX everywhere · L2 shorts everywhere · L3 limit/stop everywhere, plus a
  `grow()` power bonus (12% / 18% / 21%). [doc] Without it, other nodes are long-only,
  market-order-only.
- Darknet `.cache` files can contain stock access keys. [doc]

### What resets
| Event | Access flags | Positions | Prices, spreads, share caps |
|---|---|---|---|
| Augmentation install | kept [doc + measured] | **lost** [doc + measured] | market is reset [doc] |
| BitNode change | lost (unless SF8.1) [measured] | lost | re-rolled [measured, §5] |

Selling before an install does not save the money either: cash also resets. See `stock-engine.md` §2.

## 2. How prices move

**Tick.** One update every ~6 s. Time with the game closed is banked and paid back as ~4 s ticks;
nothing is processed while closed. [doc]

**Each tick**, a stock goes up with probability = its **forecast**, by a random amount up to its
**volatility**. [doc] Move sizes look uniform between 0 and the cap: the largest move was 1.9× the
average on all 33 stocks. So **average move ≈ volatility / 2**. [measured, 109 ticks]

**Forecast** drifts toward a hidden target, the **second-order forecast**, and may never arrive.
Both change over time. [doc] More volatile stocks change forecast more. [doc, 4S help dialog]
Forecasts also occasionally **flip** (up-trend becomes down-trend); `TicksPerCycle` = 75 is "used
while determining when to flip", with randomised timing since v2.5.2. [doc] The flip *probability*
is not documented.

**How strong is it?** [measured 2026-12-24, 129 ticks, `node tools/stockcal.mjs`; re-run for more data]

| Ticks apart | Direction autocorrelation | Implied typical distance of forecast from 50% |
|---|---|---|
| 1-5 | 0.107 ± 0.031 | 0.16 |
| 16-30 | 0.081 ± 0.029 | 0.14 |
| 31-50 | 0.058 ± 0.031 | 0.12 |
| 51-75 | 0.036 ± 0.030 | not distinguishable from 0 |

A trend is therefore real and worth roughly 50 ticks. This was the untested assumption behind
trading without 4S.

**Maximum price.** Each stock has a hidden soft cap, re-rolled every reset. At the cap it "will most
likely drop", though it can still rise. [doc] There is no matching floor: SGC and JGN trade at
$0.0003 and $0.0000003, where the share cap makes them worthless to hold. [measured]

**Hidden, per stock:** volatility and forecast (4S reveals both), second-order forecast (never
revealed), how easily trades influence it, maximum price. [doc] Spread is readable from ask/bid.

## 3. Trading

- **Commission:** $100k per transaction, flat. [doc]
- **Spread:** longs buy at **ask** and sell at **bid**; shorts are the reverse. Price = the average
  of the two. [doc] The spread is the real cost of a round trip. [measured]
- **Your trades move the forecast, not the price.** Large trades push the forecast and, much less,
  the second-order forecast. [doc] v0.47.0 made them move price too; v0.47.1 removed that.
  ⚠️ The API docs for `getPurchaseCost`/`getSaleGain` still say size influences price; at 5% of the
  share cap we measured spread + commission and nothing more. Direction and size are untested.
- **Share cap** (`getMaxShares`) covers long + short together. [doc]
- **Shorts:** you post the stock's current value as margin. Profit = price fall × shares. Losses are
  **unlimited**, and closing a deeply losing short can take money negative. [doc]

### Orders
Market orders fill immediately. Limit = "this price or better"; stop = "get me out/in once it gets
this bad". Limit and stop need BN8 or SF8.3. [doc]

| Fills when price is | Long buy | Long sell | Short buy | Short sell |
|---|---|---|---|---|
| **Limit** | ≤ order | ≥ order | ≥ order | ≤ order |
| **Stop** | ≥ order | ≤ order | ≤ order | ≥ order |

## 4. Moving the market on purpose

| Action | Effect | Strength depends on |
|---|---|---|
| `hack(host, { stock: true })` | second-order forecast **down** | chance ∝ % of the server's money taken |
| `grow(host, { stock: true })` | second-order forecast **up** | chance ∝ % of the server's money added |
| Working for the company | second-order forecast **up** | your work stats and multipliers |
| `ns.dnet.promoteStock(sym)` | **volatility** up, direction unchanged | charisma, threads; fades; needs TIX |

- One hack or grow does little; sustained work shows. [doc] The flag must be set explicitly.
- In BN8 hacking pays $0 but still drains the server, so it still moves the stock; the in-game guide
  recommends exactly this. [doc]
- `promoteStock` pays only on a stock whose direction you already know.
- None of this has been measured by us. Strengths are unknown.

## 5. The 33 stocks

Fixed across nodes: symbol, organization, server. **Everything else is re-rolled**: comparing BN2
(`logs/stockrecon-1784757368546.json`) with BN8 (`logs/stockrecon-1798127148600.json`), ECP's spread went
0.40% → 0.60%, KGI's 0.60% → 1.39%, RHOC's cap 15.6m → 5.4m. ⚠️ **Never reuse a spread, cap or price
from another node.** `run stockrecon.js` (20.5 GB, read-only) re-measures all of it, server map included.

BN8 values, 2026-12-24. "Hack / ports" is what the server needs; these are re-rolled per node too.

| Sym | Organization | Server | Hack / ports | Spread | Share cap |
|---|---|---|---|---|---|
| ECP | ECorp | `ecorp` | 1093 / 5 | 0.60% | 18.6m |
| MGCP | MegaCorp | `megacorp` | 1161 / 5 | 0.20% | 14.5m |
| BLD | Blade Industries | `blade` | 1089 / 5 | 0.60% | 14.6m |
| CLRK | Clarke Incorporated | `clarkinc` | 1011 / 5 | 0.40% | 21.6m |
| OMTK | OmniTek Incorporated | `omnitek` | 1069 / 5 | 0.40% | 8.7m |
| FSIG | Four Sigma | `4sigma` | 1225 / 5 | 1.98% | 7.1m |
| KGI | KuaiGong International | `kuai-gong` | 1026 / 5 | 1.39% | 19.4m |
| FLCM | Fulcrum Technologies | `fulcrumtech` | 1179 / 5 | 0.40% | 12.7m |
| STM | Storm Technologies | `stormtech` | 948 / 5 | 1.59% | 11.6m |
| DCOMM | DefComm | `defcomm` | 886 / 5 | 1.78% | 11.5m |
| HLS | Helios Labs | `helios` | 834 / 5 | 1.39% | 13.2m |
| VITA | VitaLife | `vitalife` | 788 / 5 | 1.78% | 24.8m |
| ICRS | Icarus Microsystems | `icarus` | 874 / 5 | 1.19% | 7.9m |
| UNV | Universal Energy | `univ-energy` | 823 / 4 | 0.60% | 10.4m |
| AERO | AeroCorp | `aerocorp` | 874 / 5 | 0.80% | 11.1m |
| OMN | Omnia Cybersystems | `omnia` | 876 / 5 | 2.18% | 16.1m |
| SLRS | Solaris Space Systems | `solaris` | 798 / 5 | 2.37% | 8.3m |
| GPH | Global Pharmaceuticals | `global-pharm` | 822 / 4 | 1.00% | 6.7m |
| NVMD | Nova Medical | `nova-med` | 794 / 4 | 1.00% | 6.5m |
| WDS | Watchdog Security | none | - | 1.39% | 14.4m |
| LXO | LexoCorp | `lexo-corp` | 741 / 4 | 2.37% | 9.7m |
| RHOC | Rho Construction | `rho-construction` | 489 / 3 | 1.19% | 5.4m |
| APHE | Alpha Enterprises | `alpha-ent` | 541 / 4 | 2.57% | 6.1m |
| SYSC | SysCore Securities | `syscore` | 644 / 4 | 1.59% | 11.4m |
| CTK | CompuTek | `computek` | 329 / 3 | 1.39% | 6.2m |
| NTLK | NetLink Technologies | `netlink` | 409 / 3 | 1.39% | 2.5m |
| OMGA | Omega Software | `omega-net` | 215 / 2 | 1.19% | 3.2m |
| FNS | FoodNStuff | `foodnstuff` | 1 / 0 | 1.98% | 2.6m |
| JGN | Joe's Guns | `joesguns` | 10 / 0 | 1.98% | 7.4m |
| SGC | Sigma Cosmetics | `sigma-cosmetics` | 5 / 0 | 2.76% | 1.8m |
| CTYS | Catalyst Ventures | `catalyst` | 403 / 3 | 1.98% | 28.5m |
| MDYN | Microdyne Technologies | `microdyne` | 848 / 5 | 0.80% | 4.6m |
| TITN | Titan Laboratories | `titan-labs` | 803 / 5 | 0.80% | 6.1m |

- **WDS (Watchdog Security) is the only stock with no server**, so hack/grow cannot influence it.
- FLCM also owns `fulcrumassets`, which is useless for this ($25m max money, growth 1).
- Six are within reach early: FNS, SGC, JGN (0 ports), then OMGA (2), CTK, CTYS (3).

## 6. The panel (World → Stock Market)

- **Header:** access flags, both 4S buy buttons, the commission, and the install warning quoted in §1.
- **`?` beside 4S:** explains the UI's `+`/`-` forecast marks (more marks = further from 50%).
- **Portfolio mode** shows only stocks with a position or order; the filter box takes a
  comma-separated symbol list.
- **Expanded ticker:** quantity, Long/Short, Market/Limit/Stop, Buy, Sell, Buy MAX, Sell ALL, share
  cap, ask, bid, both positions with average price and profit, and a chart of the **last 10 prices**.
- **Hovering Buy with a quantity typed previews the exact cost** without trading.
- Green ticker = last move up, red = down.
- A setting suppresses the trade popups. [doc]
- CDP: when the window is covered it paints ~2 frames/s and Playwright clicks time out as "not
  stable"; clicking by position works. The help dialog closes only with its own X.

## 7. API (`ns.stock.*`)

| Method | RAM (GB) | Needs | Returns / notes |
|---|---|---|---|
| `hasWseAccount` `hasTixApiAccess` `has4SData` `has4SDataTixApi` | 0.05 each | - | boolean |
| `getConstants()` | 0 | - | tick lengths, `TicksPerCycle`, prices, commission |
| `nextUpdate()` | 0 | TIX | resolves after the next tick. The loop primitive. Always reports 6000 |
| `getBonusTime()` | 0 | TIX | banked ms; **throws** without TIX despite costing 0 GB |
| `getSymbols()` | 2 | TIX | 33 symbols (hard-code them to save the RAM) |
| `getOrganization(sym)` | 2 | TIX | docs say WSE too; not enforced [measured] |
| `getPrice` `getAskPrice` `getBidPrice` `(sym)` | 2 each | TIX | average / buy-side / sell-side |
| `getMaxShares(sym)` | 2 | TIX | long + short combined |
| `getPosition(sym)` | 2 | TIX | `[longShares, longAvg, shortShares, shortAvg]` |
| `getPurchaseCost` `getSaleGain` `(sym, n, pos)` | 2 each | TIX | includes spread + commission |
| `buyStock` `sellStock` `(sym, n)` | 2.5 each | TIX | fill price, **0 on failure**; selling too many sells all |
| `buyShort` `sellShort` `(sym, n)` | 2.5 each | + BN8 or SF8.2 | same convention |
| `placeOrder` `cancelOrder` `(sym, n, price, type, pos)` | 2.5 each | + BN8 or SF8.3 | limit/stop only |
| `getOrders()` | 2.5 | + BN8 or SF8.3 | only symbols with live orders appear |
| `getForecast(sym)` | 2.5 | 4S TIX | P(up next tick), 0-1; throws without 4S TIX [measured] |
| `getVolatility(sym)` | 2.5 | 4S TIX | largest move per tick, 0-1 |
| `purchaseWseAccount` `purchaseTixApi` `purchase4SMarketData` `purchase4SMarketDataTixApi` | 2.5 each | money | true if bought or already owned |

- Enums: `ns.enums.PositionType` = `Long "L"` / `Short "S"`; `ns.enums.OrderType` = `LimitBuy`,
  `LimitSell`, `StopBuy`, `StopSell`.
- `getMoneySources()` has a `stock` field: lifetime trading profit.
- **RAM trap:** the analyzer bills identifiers that match `ns` methods (CLAUDE.md). `{ stock: true }` is safe.
- Old names in guides (`getStockForecast`, `stock.buy`, `stock.short`) no longer exist.

## 8. Not known

1. Flip probability per cycle, and whether all stocks flip on the same tick.
2. How far one trade moves a forecast, per share.
3. How many hack/grow threads visibly move a forecast. Decides whether manipulation is worth building.
4. How long `promoteStock` lasts.

1 falls out of `logs/stock-history.json` as it grows. 2 and 3 are far easier with 4S data, since
`getForecast()` shows the effect directly: measure them after that purchase, not before.

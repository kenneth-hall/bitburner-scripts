// Calibrates the forecast filter against REAL prices (logs/stock-history.json).
// If each tick's direction is a coin with bias p, then for ticks k apart
// E[s(t)*s(t+k)] = E[(2p-1)^2] * (persistence over k): the k=1 value measures how much
// edge exists at all, and its decay with k measures how fast forecasts flip.
import { readFileSync } from 'node:fs';
const h = JSON.parse(readFileSync(process.argv[2] ?? 'logs/stock-history.json', 'utf8'));
const S = h[0].map((_, i) => h.slice(1).map((r, t) => Math.sign(r[i] - h[t][i])));
const T = S[0].length;
console.log(`ticks ${T}, stocks ${S.length}`);
for (const [a, b] of [[1, 5], [6, 15], [16, 30], [31, 50], [51, 75], [76, 110], [111, 160]]) {
  // Per-stock block means give an honest standard error (stocks are independent, lags are not).
  const m = S.map((s) => { let x = 0, n = 0; for (let k = a; k <= b; k++) for (let t = 0; t + k < T; t++) { x += s[t] * s[t + k]; n++; } return n ? x / n : NaN; }).filter((x) => !Number.isNaN(x));
  if (!m.length) continue;
  const mu = m.reduce((x, y) => x + y) / m.length, se = Math.sqrt(m.reduce((x, y) => x + (y - mu) ** 2, 0) / (m.length - 1) / m.length);
  console.log(`lag ${a}-${b}: ${mu.toFixed(4)} +/- ${se.toFixed(4)}  => rms |p-0.5| ${(Math.sqrt(Math.max(0, mu)) / 2).toFixed(3)}`);
}
const mv = h[0].map((_, i) => h.slice(1).reduce((x, r, t) => x + Math.abs(r[i] / h[t][i] - 1), 0) / T).sort((a, b) => a - b);
console.log('mean |move| quantiles', [0, .25, .5, .75, 1].map((q) => mv[Math.round(q * (mv.length - 1))].toFixed(4)).join(' '));

// Re-measures Drawdown's deadline engine against USAC's own published dates.
//
// Usage: node measure/deadlines.mjs [path to funded FRN rows JSON]
// Default input: evidence/data/funded_21_24.json, every Funded FRN for
// funding years 2021-2024 from USAC Open Data FRN Status (qdmp-ygft), pulled
// 8 Dec 2026 by evidence/pull.py.
// FY2025 row: evidence/data/funded_25.json, every Funded FY2025 FRN, pulled
// 18 Dec 2026 04:58 UTC by evidence/pull25.py (52,608 rows).
//
// It imports the engine the app ships (app/src/lib), so the numbers on the
// Devpost page are the app's numbers, not a separate re-implementation.
// It exits non-zero if a result falls below the published figure.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { toSnapshot } from '../app/src/lib/snapshot.js';
import { computeInvoiceDeadline, computeForm486Deadline } from '../app/src/lib/deadlines.js';

const here = dirname(fileURLToPath(import.meta.url));
const input = process.argv[2] || join(here, '..', 'evidence', 'data', 'funded_21_24.json');
const rows = JSON.parse(readFileSync(input, 'utf8'));

const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0);
const tally = () => ({ n: 0, exact: 0 });
const all = tally();
const byYear = {};
const noRevised = {};
const f486 = tally();
const diffs = new Map();
let skipped = 0;

for (const row of rows) {
  const s = toSnapshot(row);
  if (!s.usacDeadline || !s.sdd) { skipped += 1; continue; }
  const ours = computeInvoiceDeadline(s);
  const ok = ours && ours.date === s.usacDeadline;
  all.n += 1; if (ok) all.exact += 1;
  byYear[s.fy] ??= tally(); byYear[s.fy].n += 1; if (ok) byYear[s.fy].exact += 1;
  if (!s.revisedFcdl) {
    noRevised[s.fy] ??= tally(); noRevised[s.fy].n += 1; if (ok) noRevised[s.fy].exact += 1;
  }
  if (!ok && ours) {
    const d = Math.round((Date.parse(s.usacDeadline) - Date.parse(ours.date)) / 86400000);
    diffs.set(d, (diffs.get(d) || 0) + 1);
  }
  if (s.usac486Deadline) {
    f486.n += 1;
    if (computeForm486Deadline(s) === s.usac486Deadline) f486.exact += 1;
  }
}

console.log(`Input: ${input}`);
console.log(`FRNs compared: ${all.n} (skipped ${skipped} without a published deadline or service delivery deadline)`);
console.log(`Invoice deadline exact: ${all.exact} of ${all.n} (${pct(all.exact, all.n)}%)`);
for (const [fy, t] of Object.entries(byYear)) {
  const nr = noRevised[fy] || tally();
  console.log(`  FY${fy}: ${pct(t.exact, t.n)}% of ${t.n}; without a revised letter ${pct(nr.exact, nr.n)}% of ${nr.n}`);
}
console.log(`Form 486 deadline exact: ${f486.exact} of ${f486.n} (${pct(f486.exact, f486.n)}%)`);
console.log('Largest differences (USAC minus ours, days: count):',
  [...diffs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([d, c]) => `${d}:${c}`).join(', '));

// Published figures (DEVPOST.md, Evidence). Fail loudly if the engine regressed.
const checks = [];
if (input.endsWith('funded_21_24.json')) {
  // Counts, not rounded percentages: 193,224 / 208,557 is 92.65%.
  checks.push(['invoice deadline overall (exact FRNs)', all.exact, 193224]);
  checks.push(['FY2024 without revised letter (exact FRNs)', noRevised[2024]?.exact ?? 0, Math.ceil(0.995 * (noRevised[2024]?.n ?? 0))]);
  checks.push(['Form 486 (exact FRNs)', f486.exact, 201779]);
}
if (input.endsWith('funded_25.json')) {
  // FY2025, measured 18 Dec 2026: 51,902 of 52,608; Form 486 50,871 of 52,244.
  checks.push(['FY2025 invoice deadline (exact FRNs)', all.exact, 51902]);
  checks.push(['FY2025 Form 486 (exact FRNs)', f486.exact, 50871]);
}
let failed = false;
for (const [name, got, want] of checks) {
  const ok = got >= want;
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${got} (needs at least ${want})`);
}
process.exit(failed ? 1 : 0);

// Re-measures the headline: Funded E-Rate requests, funding years 2021 to
// 2024, Form 486 approved (service confirmed started), invoice deadline
// passed by 8 Dec 2026 (and the 15-day extension window too: no such deadline
// falls in the last 15 days), commitment above $0, nothing paid out, and no
// invoice line anywhere in USAC's invoice-line data.
//
// Usage: node --max-old-space-size=6144 measure/headline.mjs
// Inputs:
//   evidence/data/funded_21_24.json  every Funded FRN, FY2021-2024, USAC FRN
//     Status (qdmp-ygft), pulled 8 Dec 2026 by evidence/pull.py;
//   evidence/zero_inv.json  USAC invoice lines (jpiu-tj8h) grouped by FRN for
//     every zero-paid FRN, pulled 8 Dec 2026 by evidence/inv.py.
// It exits non-zero if a published figure does not come out.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const rows = JSON.parse(readFileSync(join(root, 'evidence/data/funded_21_24.json'), 'utf8'));
const invoiced = new Set(JSON.parse(readFileSync(join(root, 'evidence/zero_inv.json'), 'utf8')).map((o) => o.funding_request_number));

const ON = '2026-12-08';
const cents = (v) => Math.round(Number(v || 0) * 100);
const day = (r) => String(r.last_date_to_invoice || '').slice(0, 10);
const plus15 = (iso) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 15); return d.toISOString().slice(0, 10); };
const sum = (L) => L.reduce((s, r) => s + cents(r.funding_commitment_request), 0);
const m = (c) => `$${(c / 1e8).toFixed(1)}M`;
const show = (label, L) => console.log(`${label.padEnd(58)} ${String(L.length).padStart(7)}  ${m(sum(L)).padStart(8)}  ${String(new Set(L.map((r) => r.ben)).size).padStart(6)}`);

const passed = rows.filter((r) => day(r) && plus15(day(r)) < ON && cents(r.funding_commitment_request) > 0);
const zero = passed.filter((r) => cents(r.total_authorized_disbursement) === 0);
const never = zero.filter((r) => !invoiced.has(r.funding_request_number));
const headline = never.filter((r) => r.f486_case_status === 'Approved');

console.log(`${'Step'.padEnd(58)} ${'FRNs'.padStart(7)}  ${'Committed'.padStart(8)}  ${'BENs'.padStart(6)}`);
show('Funded FY2021-24, deadline + 15 days passed, $0 paid out', zero);
show('...and no invoice line on USAC\'s record', never);
show('...and Form 486 approved (the headline)', headline);
show('Of these, FY2024', headline.filter((r) => r.funding_year === '2024'));

const sorted = headline.map((r) => cents(r.funding_commitment_request)).sort((a, b) => a - b);
const mid = sorted.length / 2;
const median = sorted.length % 2 ? sorted[Math.floor(mid)] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
const big = sorted.filter((c) => c > 10000000);
const asked = headline.filter((r) => r.extension_request_for_invoicing === 'Yes');
const base = passed.filter((r) => r.f486_case_status === 'Approved');
console.log(`Median commitment: $${(median / 100).toFixed(2)}`);
console.log(`Over $100,000: ${big.length} requests, ${m(big.reduce((s, c) => s + c, 0))}`);
console.log(`Had asked for the extension: ${asked.length}, ${m(sum(asked))}`);
console.log(`Share of Form-486-approved requests past their deadline: ${headline.length} of ${base.length} (one in ${(base.length / headline.length).toFixed(1)}); ${(sum(headline) / sum(base) * 100).toFixed(1)}% of dollars`);

const checks = [
  ['headline FRNs', headline.length, 9332],
  ['headline BENs', new Set(headline.map((r) => r.ben)).size, 5050],
  ['headline $M x10', Math.round(sum(headline) / 1e7), 1785],
  ['median cents', median, 484025],
];
let bad = 0;
for (const [what, got, want] of checks) {
  const ok = got === want;
  if (!ok) bad += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}: ${got} (published ${want})`);
}
process.exit(bad ? 1 : 0);

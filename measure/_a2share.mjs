// One-off check (8 Dec 2026): which clause drives each exact deadline match,
// and how many of those deadlines fall before 18 Jun 2026 (91 FR 29070).
// Run: node --max-old-space-size=4096 measure/_a2share.mjs evidence/data/funded_21_24.json
import { readFileSync } from 'node:fs';
import { toSnapshot } from '../app/src/lib/snapshot.js';
import { computeInvoiceDeadline } from '../app/src/lib/deadlines.js';
const rows = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let exact = 0, byRule = { a1: 0, a2: 0 }, a2Only = 0, before = 0, beforeExact = 0, beforeA2 = 0;
for (const r of rows) {
  const s = toSnapshot(r);
  if (!s.usacDeadline) continue;
  const ours = computeInvoiceDeadline(s);
  if (!ours) continue;
  const old = s.usacDeadline < '2026-06-18';
  if (old) before++;
  if (ours.date !== s.usacDeadline) continue;
  exact++; byRule[ours.rule]++;
  if (old) { beforeExact++; if (ours.rule === 'a2') beforeA2++; }
}
console.log({ exact, byRule, before, beforeExact, beforeA2 });

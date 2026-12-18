// Re-measures Drawdown's BEAR line maths and date checks against USAC.
//
// Usage: node measure/bear.mjs [bear lines JSON] [funded FRN rows JSON]
// Defaults: evidence/bear24.json (every FY2024 applicant BEAR line USAC has
// processed, dataset jpiu-tj8h) and evidence/data/funded_21_24.json.
//
// 1. Maths: the discount the app computes for each line's undiscounted amount
//    and rate, against the amount the applicant requested on USAC's record.
// 2. Date checks: the app's red date checks against the lines USAC cut.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { applyRate, toCents, toBasisPoints } from '../app/src/lib/money.js';
import { isoDate } from '../app/src/lib/dates.js';

const here = dirname(fileURLToPath(import.meta.url));
const linesPath = process.argv[2] || join(here, '..', 'evidence', 'bear24.json');
const frnPath = process.argv[3] || join(here, '..', 'evidence', 'data', 'funded_21_24.json');
const lines = JSON.parse(readFileSync(linesPath, 'utf8'));

// 1. Maths.
let exact = 0; let halfCents = 0; let halfExact = 0; let halfUp = 0; let offByMoreThanACent = 0;
for (const l of lines) {
  const undiscounted = toCents(l.inv_tot_undiscounted_amt);
  const requested = toCents(l.requested_inv_line_amt);
  const { cents, isHalfCent } = applyRate(undiscounted, toBasisPoints(l.discount_rate));
  if (cents === requested) exact += 1;
  if (Math.abs(cents - requested) > 1) offByMoreThanACent += 1;
  if (isHalfCent) {
    halfCents += 1;
    if (cents === requested) halfExact += 1;
    // Did USAC's figure round the half cent up? (The exact value is n.5 cents,
    // so rounding down gives the floor.)
    if (requested > Math.floor((undiscounted * toBasisPoints(l.discount_rate)) / 10000)) halfUp += 1;
  }
}
const nonHalf = lines.length - halfCents;
console.log(`BEAR lines: ${lines.length} (${linesPath})`);
console.log(`Exact to the cent: ${exact} of ${lines.length} (${((100 * exact) / lines.length).toFixed(1)}%)`);
console.log(`  not a half cent: ${exact - halfExact} of ${nonHalf} exact`);
console.log(`  exact half cents: ${halfCents}; USAC rounded up ${halfUp}, down ${halfCents - halfUp}; half-to-even matches ${halfExact}`);
console.log(`  off by more than one cent: ${offByMoreThanACent}`);

// 2. Date checks against USAC's cuts (needs the FRN rows for each line's FRN).
let frnRows = null;
try { frnRows = JSON.parse(readFileSync(frnPath, 'utf8')); } catch (e) { console.log(`Skipping date checks: ${e.message}`); }
let dateResult = null;
if (frnRows) {
  const byFrn = new Map(frnRows.filter((r) => r.funding_year === '2024').map((r) => [r.funding_request_number, r]));
  let flaggedCut = 0; let flaggedNotCut = 0; let dateCuts = 0; let dateCutsFlagged = 0;
  for (const l of lines) {
    const cut = toCents(l.approved_inv_line_amt) < toCents(l.requested_inv_line_amt) - 1;
    const billed = isoDate(l.customer_billed_dt);
    const received = isoDate(l.inv_received_date);
    const f = byFrn.get(l.funding_request_number);
    const sdd = f && isoDate(f.service_delivery_deadline);
    const deadline = f && isoDate(f.last_date_to_invoice);
    // The same three checks bear.js runs, with "today" = the day USAC received the line.
    const flagged = Boolean((billed && received && billed > received) || (billed && sdd && billed > sdd) || (received && deadline && received > deadline));
    if (flagged && cut) flaggedCut += 1;
    if (flagged && !cut) flaggedNotCut += 1;
    const reason = l.reimb_request_decision_descrip_plain || '';
    if (cut && (reason.includes('Billed Date') || reason.includes('deadline'))) {
      dateCuts += 1;
      if (flagged) dateCutsFlagged += 1;
    }
  }
  dateResult = { flaggedCut, flaggedNotCut, dateCuts, dateCutsFlagged };
  console.log(`Date checks: flagged ${flaggedCut + flaggedNotCut}; USAC cut ${flaggedCut} of them (${Math.round((100 * flaggedCut) / (flaggedCut + flaggedNotCut))}%)`);
  console.log(`  of ${dateCuts} lines USAC cut for a date reason, the checks flagged ${dateCutsFlagged} (${Math.round((100 * dateCutsFlagged) / dateCuts)}%)`);
}

let failed = false;
const check = (name, ok) => { if (!ok) failed = true; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
if (linesPath.endsWith('bear24.json')) {
  check('every non-half-cent line exact', exact - halfExact === nonHalf);
  check('at least 41,371 lines exact', exact >= 41371);
  check('no line off by more than a cent', offByMoreThanACent === 0);
  if (dateResult) check('date checks: at least 249 flagged lines cut', dateResult.flaggedCut >= 249);
}
process.exit(failed ? 1 : 0);

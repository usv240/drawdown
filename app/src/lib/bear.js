// The BEAR line engine: one paid bill becomes one FCC Form 472 invoice line.
//
// BEAR (Billed Entity Applicant Reimbursement) is the route where a school or
// library pays its provider in full and then asks USAC for the discount
// (47 CFR 54.514(c)). For each bill, code computes the discount amount, caps
// it at what is left on the FRN, and runs date and money checks. The output
// is a prefill laid out like EPC's "Add New Invoice Line" screen. A person
// files it in EPC; Drawdown never does.
import { applyRate, centsToDecimal, formatCents, formatRate } from './money.js';
import { formatDate, fundingYearStart } from './dates.js';
import { remainingCents } from './snapshot.js';

export const PREFILL_NOTICE = 'Prefill for EPC. A person files in EPC.';

// Red checks keep a line out of the prefill until a person overrides it with
// a note. Amber checks are shown, and the line stays in.
const RED = 'red';
const AMBER = 'amber';

/**
 * @param {object} p
 * @param {object} p.frn         FRN snapshot (snapshot.js), or null if the FRN is not in this book
 * @param {object} p.bill        { frn, billedDate, periodStart, periodEnd, undiscountedCents, paidCents }
 * @param {number} p.preparedOtherCents  discount already prepared on other bills for this FRN, not yet paid out by USAC
 * @param {Array}  p.publishedLines      USAC's published invoice lines for this FRN: { invoiceId, billedDate, undiscountedCents, requestedCents, approvedCents }
 * @param {string} p.today       ISO date
 * @param {object} [p.override]  { note, by, at }: a person's reason to file a line despite red checks
 */
export function computeBearLine({ frn, bill, preparedOtherCents = 0, publishedLines = [], today, override = null }) {
  const checks = [];
  const add = (level, code, message, extra) => checks.push({ level, code, message, ...(extra || {}) });

  if (!frn) {
    add(RED, 'not-in-book', `FRN ${bill.frn} is not in this book. Check the number on the bill.`);
    return finish({ frn, bill, checks, discount: null, line: 0, excess: 0, remaining: null, override: null });
  }

  // The discount: undiscounted amount x the FRN's discount rate, exact cents.
  const { cents: discount, isHalfCent } = applyRate(bill.undiscountedCents, frn.rateBp);
  if (isHalfCent) {
    add(AMBER, 'half-cent', `The discount is exactly half a cent (${formatCents(bill.undiscountedCents)} x ${formatRate(frn.rateBp)}). USAC's records round these both ways; enter the amount EPC shows.`);
  }

  // The cap: never more than is left on the FRN.
  const remaining = Math.max(0, remainingCents(frn, preparedOtherCents));
  const line = Math.min(discount, remaining);
  const excess = discount - line;
  if (excess > 0) {
    add(AMBER, 'capped', `Capped at the remaining balance. ${formatCents(excess)} is not reimbursable on this FRN.`);
  }
  if (remaining === 0) {
    add(RED, 'no-balance', 'Nothing is left on this FRN: USAC has paid out the commitment or other bills already use it.');
  }

  // Invoicing mode: on an SPI FRN the provider invoices USAC, not the school.
  if (frn.mode === 'SPI') {
    add(RED, 'spi', 'This FRN is invoiced by the service provider (SPI). A BEAR line would not be accepted; send the bill to the provider.');
  }

  // Date checks. These are the checks measured against USAC's own cuts.
  if (bill.billedDate && bill.billedDate > today) {
    add(RED, 'future', `The billed date ${formatDate(bill.billedDate)} is in the future.`);
  }
  if (bill.billedDate && frn.sdd && bill.billedDate > frn.sdd) {
    add(RED, 'after-sdd', `The billed date ${formatDate(bill.billedDate)} is after the service delivery deadline ${formatDate(frn.sdd)}.`);
  }
  if (frn.usacDeadline && today > frn.usacDeadline) {
    const late = pastDeadlineCheck(frn.usacDeadline);
    add(late.level, late.code, late.message);
  }

  // Checks that need a person's eye but do not block the line.
  if (bill.billedDate && bill.billedDate < fundingYearStart(frn.fy)) {
    add(AMBER, 'before-fy', `The billed date is before funding year ${frn.fy} starts (${formatDate(fundingYearStart(frn.fy))}). One-time installations can start earlier; check the bill.`);
  }
  if (bill.paidCents < bill.undiscountedCents) {
    add(AMBER, 'not-paid-in-full', `BEAR repays bills paid in full. Paid ${formatCents(bill.paidCents)} of ${formatCents(bill.undiscountedCents)}.`);
  }
  const same = publishedLines.filter((l) => l.billedDate === bill.billedDate);
  for (const l of same) {
    const equal = l.undiscountedCents === bill.undiscountedCents;
    add(AMBER, 'already-on-record', `USAC already has a line for this FRN and billed date on invoice ${l.invoiceId}: ${formatCents(l.undiscountedCents)} undiscounted, ${formatCents(l.requestedCents)} requested, ${formatCents(l.approvedCents)} approved.${equal ? ' Same amount: this bill may already be invoiced.' : ''}`, { invoiceId: l.invoiceId, sameAmount: equal });
  }

  return finish({ frn, bill, checks, discount, line, excess, remaining, override });
}

// The red check for a line filed after USAC's invoice deadline. Shared with
// billView.ageBill, which applies it to bills read before the deadline and
// looked at after it, so a January line never stays green in February.
export function pastDeadlineCheck(deadline) {
  return {
    level: RED,
    code: 'past-deadline',
    message: `USAC's invoice deadline was ${formatDate(deadline)}. A line filed now would be late; see the extension and waiver options on the FRN.`,
  };
}

// A line already on USAC's record with the same billed date and amount is
// probably this very bill, already invoiced. It is shown, but not counted as
// prepared money, so the book never subtracts the same dollars twice.
export function sameAsPublished(result) {
  return result.checks.some((c) => c.code === 'already-on-record' && c.sameAmount);
}

function finish({ frn, bill, checks, discount, line, excess, remaining, override }) {
  const blocked = checks.some((c) => c.level === RED);
  // An override needs a computed line: without the FRN there is no rate.
  const overridden = blocked && Boolean(override?.note) && discount !== null;
  return {
    frn: bill.frn,
    status: overridden ? 'overridden' : blocked ? 'blocked' : 'ready',
    override: overridden ? override : null,
    checks,
    discountCents: discount,
    lineCents: line,
    excessCents: excess,
    remainingBeforeCents: remaining,
    rateBp: frn ? frn.rateBp : null,
    // The row a person types into EPC, field by field. Left out while blocked.
    prefill: blocked && !overridden
      ? null
      : {
          frn: bill.frn,
          frnLineItem: 'Choose in EPC',
          customerBilledDate: bill.billedDate,
          undiscounted: centsToDecimal(bill.undiscountedCents),
          discountBilledToUsac: centsToDecimal(line),
        },
    notice: PREFILL_NOTICE,
  };
}

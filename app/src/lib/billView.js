// Paid bills, the pure part: form answers in, panel view out.
//
// lib/bills.js does the I/O (Jira, Forms, USAC, storage) and calls these.
// Nothing here talks to a network, so the tests can replay real USAC lines.
import { toCents, formatCents, formatRate } from './money.js';
import { isoDate, formatDate } from './dates.js';
import { BILL_QUESTIONS } from './billsForm.js';
import { sameAsPublished, pastDeadlineCheck } from './bear.js';

// A bill's result is stored when the bill is read. If USAC's invoice deadline
// has passed since then, a line that was ready is now late: add the red
// "past-deadline" check and work out the status again, the way bear.js does
// (an override note still lets a person file it). Returns a copy for display;
// storage is unchanged until the bill is read again. Filed lines are left as
// they are: they went in before.
export function ageBill(b, deadline, today) {
  if (!b?.result || !deadline || !today || today <= deadline) return b;
  if (b.status !== 'ready' && b.status !== 'overridden') return b;
  if (b.result.checks?.some((c) => c.code === 'past-deadline')) return b;
  const checks = [...(b.result.checks || []), pastDeadlineCheck(deadline)];
  const overridden = Boolean(b.override?.note) && b.result.discountCents !== null;
  const status = overridden ? 'overridden' : 'blocked';
  return {
    ...b,
    status,
    result: { ...b.result, status, checks, override: overridden ? b.override : null, prefill: overridden ? b.result.prefill : null },
  };
}

// Statuses a stored bill can have.
//   ready       the line can be filed in EPC
//   blocked     a red check keeps it out until a person overrides with a note
//   overridden  a person gave a reason to file despite a red check
//   filed       a person marked it filed in EPC; waits for USAC to pay
//   unreadable  the form answers could not be read as a bill
// The panel also shows "onRecord" (worked out, never stored) when USAC
// already has a line with the same billed date and amount.
export const BILL_STATUS = {
  ready: { label: 'Ready to file in EPC', appearance: 'success' },
  blocked: { label: 'Blocked', appearance: 'removed' },
  overridden: { label: 'Overridden', appearance: 'moved' },
  filed: { label: 'Filed in EPC', appearance: 'inprogress' },
  // Shown, not stored: the line matches one USAC already has (same date and amount).
  onRecord: { label: 'Already on USAC record', appearance: 'moved' },
  unreadable: { label: 'Cannot read the form', appearance: 'removed' },
};

const CHECK_TITLE = {
  'not-in-book': 'FRN not in this book',
  'no-balance': 'Nothing left on the FRN',
  spi: 'The provider invoices this FRN',
  future: 'Billed date in the future',
  'after-sdd': 'Billed after service delivery deadline',
  'past-deadline': 'Invoice deadline passed',
  'half-cent': 'Exactly half a cent',
  capped: 'Capped at the remaining balance',
  'before-fy': 'Billed before the funding year',
  'not-paid-in-full': 'Not paid in full',
  'already-on-record': 'USAC already has a line',
  'duplicate-request': 'Same bill sent twice',
};

// Forms answers by question id -> the bill engine's input.
// Text and number answers arrive as { text }, dates as { date }.
export function parseFormAnswers(form) {
  const questions = form?.design?.questions || BILL_QUESTIONS;
  const answers = form?.state?.answers || {};
  const byKey = {};
  for (const [id, q] of Object.entries(questions)) {
    const a = answers[id];
    if (!a || !q.questionKey) continue;
    const v = a.date ?? a.text ?? a.value ?? null;
    byKey[q.questionKey] = v === null || v === undefined ? null : String(v).trim();
    if (q.questionKey === 'proof') byKey.proof = Array.isArray(a.files) ? a.files.length : 0;
  }
  const problems = [];
  const money = (key, label) => {
    const raw = byKey[key];
    if (raw === null || raw === undefined || raw === '') { problems.push(`${label} is empty.`); return null; }
    try {
      const c = toCents(raw.replace(/[$,\s]/g, ''));
      if (c < 0) throw new Error('negative');
      return c;
    } catch (e) {
      problems.push(`${label} "${raw}" is not an amount in dollars and cents.`);
      return null;
    }
  };
  const frn = (byKey.frn || '').replace(/\s/g, '');
  if (!/^\d{10}$/.test(frn)) problems.push(`FRN "${byKey.frn || ''}" is not a 10-digit number.`);
  const billedDate = isoDate(byKey.billed_date);
  if (!billedDate) problems.push('Customer billed date is empty.');
  const bill = {
    frn,
    billedDate,
    periodStart: isoDate(byKey.period_start),
    periodEnd: isoDate(byKey.period_end),
    undiscountedCents: money('undiscounted', 'Undiscounted amount'),
    paidCents: money('paid', 'Amount paid'),
    proofFiles: byKey.proof || 0,
  };
  return { bill, problems, answered: Object.keys(byKey).length };
}

// jpiu-tj8h rows -> the engine's published-line shape.
export function publishedFromRows(rows) {
  return (rows || []).map((r) => ({
    invoiceId: r.invoice_id,
    line: r.inv_line_num || null,
    billedDate: isoDate(r.customer_billed_dt),
    undiscountedCents: toCents(r.inv_tot_undiscounted_amt),
    requestedCents: toCents(r.requested_inv_line_amt),
    approvedCents: toCents(r.approved_inv_line_amt),
    status: r.inv_line_item_status || null,
  }));
}

// Does this bill count toward the FRN's prepared money?
// Not when blocked or unreadable, not when USAC already shows the same
// amount for the same date, and not when it repeats an earlier request.
export function countsAsPrepared(b) {
  if (!b?.result || !['ready', 'overridden', 'filed'].includes(b.status)) return false;
  if (b.duplicateOf) return false;
  return !sameAsPublished(b.result);
}

// The FRN's totals from its bills: prepared (not yet paid by USAC) and the
// part of it still waiting to be filed.
export function frnBillTotals(bills) {
  let preparedCents = 0;
  let readyLineCents = 0;
  for (const b of Object.values(bills || {})) {
    if (!b.counted) continue;
    preparedCents += b.lineCents;
    if (b.status === 'ready' || b.status === 'overridden') readyLineCents += b.lineCents;
  }
  return { preparedCents, readyLineCents };
}

// Another request for the same FRN, billed date and amount.
export function findDuplicate(issueKey, bill, bills) {
  for (const [key, b] of Object.entries(bills || {})) {
    if (key === issueKey) continue;
    if (b.billedDate === bill.billedDate && b.undiscountedCents === bill.undiscountedCents) return key;
  }
  return null;
}

// "2025-07-01" -> "07/01/2025", the way EPC's date fields take it.
export function epcDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${m}/${d}/${y}`;
}

// Everything the bill panel shows, formatted.
export function billView(b, { frnKey = null, entity = '' } = {}) {
  if (!b) return { kind: 'pending' };
  const st = BILL_STATUS[b.status] || BILL_STATUS.blocked;
  const base = {
    kind: 'bill',
    issueKey: b.issueKey,
    status: b.status,
    statusLabel: st.label,
    statusAppearance: st.appearance,
    frn: b.bill?.frn || null,
    frnKey,
    entity,
    readOn: b.readAt ? formatDate(b.readAt.slice(0, 10)) : null,
  };
  if (b.status === 'unreadable') return { ...base, problems: b.problems || [] };
  const r = b.result;
  // A bill USAC already shows for the same date and amount is most likely
  // already invoiced. The line stays computed (so a person can compare it
  // with USAC's), but the panel must not invite a second filing.
  const onRecord = (b.status === 'ready' || b.status === 'overridden') && sameAsPublished(r) ? r.checks.find((c) => c.code === 'already-on-record' && c.sameAmount) : null;
  if (onRecord) {
    base.status = 'onRecord';
    base.statusLabel = BILL_STATUS.onRecord.label;
    base.statusAppearance = BILL_STATUS.onRecord.appearance;
  }
  const checks = r.checks.map((c) => ({
    level: c.level,
    appearance: c.level === 'red' ? 'removed' : 'moved',
    levelText: c.level === 'red' ? 'Blocks the line' : 'Check',
    title: CHECK_TITLE[c.code] || c.code,
    message: c.message,
  }));
  if (b.duplicateOf) {
    checks.push({ level: 'amber', appearance: 'moved', levelText: 'Check', title: CHECK_TITLE['duplicate-request'], message: `Request ${b.duplicateOf} has the same FRN, billed date and amount. This one is not counted in the FRN's prepared money.` });
  }
  const p = r.prefill;
  return {
    ...base,
    headline: r.discountCents === null ? null : formatCents(r.lineCents),
    headlineText: onRecord
      ? `Already requested on USAC invoice ${onRecord.invoiceId}. Check EPC before filing it again.`
      : r.status === 'blocked' ? 'The amount this line would claim once the checks pass.' : 'The amount to claim from USAC on this line.',
    onRecordInvoice: onRecord ? onRecord.invoiceId : null,
    rate: r.rateBp === null ? null : formatRate(r.rateBp),
    amounts: r.discountCents === null ? [] : [
      { label: 'Undiscounted on the bill', value: formatCents(b.bill.undiscountedCents) },
      { label: `Discount at ${formatRate(r.rateBp)}`, value: formatCents(r.discountCents) },
      { label: 'Left on the FRN before this bill', value: formatCents(r.remainingBeforeCents) },
      ...(r.excessCents > 0 ? [{ label: 'Not reimbursable (over the balance)', value: formatCents(r.excessCents) }] : []),
      { label: 'Line amount', value: formatCents(r.lineCents) },
    ],
    prefill: p ? [
      { label: 'FRN', value: p.frn },
      { label: 'FRN line item', value: p.frnLineItem },
      { label: 'Customer bill date', value: epcDate(p.customerBilledDate) },
      { label: 'Total undiscounted amount', value: p.undiscounted },
      { label: 'Discount amount billed to USAC', value: p.discountBilledToUsac },
    ] : null,
    notice: r.notice,
    checks,
    counted: Boolean(b.counted),
    countedText: b.counted ? `Counted in the FRN's prepared money until USAC pays it out.` : `Not counted in the FRN's prepared money.`,
    published: b.published ? `${b.published.count} BEAR ${b.published.count === 1 ? 'line' : 'lines'} published by USAC for this FRN (Invoice lines, read ${formatDate(b.published.readOn)})` : null,
    override: b.override ? { note: b.override.note, by: b.override.byName || 'someone', on: formatDate(b.override.at.slice(0, 10)) } : null,
    filed: b.filed ? { by: b.filed.byName || 'someone', on: formatDate(b.filed.at.slice(0, 10)) } : null,
    canOverride: b.status === 'blocked' && r.discountCents !== null,
    canMarkFiled: !onRecord && (b.status === 'ready' || b.status === 'overridden'),
    canUnfile: b.status === 'filed',
  };
}

// What the client (the school or library's business office) sees on its own
// Paid bills request in the customer portal. Plain words, no internal notes:
// the state of the bill, the line amount once it is worked out, and who does
// the next step. Red checks show by title only, so the client can spot a wrong
// FRN or date; overrides, filers' names and USAC invoice numbers stay inside.
// Returns { state, title, lines: [string] }; state picks the message colour.
export function clientBillView(b) {
  if (!b) {
    return { state: 'reading', title: 'Your bill is being read', lines: ['Your E-Rate consultant\'s team sees the result here within a minute. Refresh the page to check.'] };
  }
  const frnLine = b.bill?.frn ? `FRN ${b.bill.frn}${b.bill.billedDate ? `, billed ${formatDate(b.bill.billedDate)}` : ''}.` : null;
  if (b.status === 'unreadable') {
    return { state: 'fix', title: 'Some answers could not be read', lines: [...(b.problems || []), 'Reply on this request with the right values, or send the bill again.'] };
  }
  const r = b.result || {};
  const amount = typeof r.lineCents === 'number' ? formatCents(r.lineCents) : null;
  const lines = [];
  if (frnLine) lines.push(frnLine);
  if (b.duplicateOf) lines.push(`This looks like the same bill as request ${b.duplicateOf}, so it is counted once.`);
  if (b.status === 'filed') {
    lines.push(`Your consultant marked the invoice line of ${amount} as filed in USAC's EPC portal${b.filed?.at ? ` on ${formatDate(b.filed.at.slice(0, 10))}` : ''}. USAC pays out once it approves the line.`);
    return { state: 'done', title: 'Filed with USAC', lines };
  }
  if (b.status === 'ready' || b.status === 'overridden') {
    lines.push(`The E-Rate share of this bill is ${amount}. Your consultant files it in USAC's EPC portal; nothing more is needed from you for this bill.`);
    return { state: 'done', title: 'Ready for your consultant to file', lines };
  }
  const reds = (r.checks || []).filter((c) => c.level === 'red').map((c) => CHECK_TITLE[c.code] || c.code);
  if (reds.length) lines.push(`To look at: ${reds.join('; ')}.`);
  lines.push('Your consultant is checking this bill and will reply on this request if anything needs to change.');
  return { state: 'check', title: 'Your consultant is checking this bill', lines };
}

// One line for the internal comment on the request.
export function billCommentText(b) {
  if (b.status === 'unreadable') return `Drawdown could not read this bill: ${(b.problems || []).join(' ')} Fix the form answers, then press "Read the bill again" in the Drawdown invoice line panel.`;
  const r = b.result;
  const reds = r.checks.filter((c) => c.level === 'red').length;
  const ambers = r.checks.filter((c) => c.level === 'amber').length + (b.duplicateOf ? 1 : 0);
  const what = r.discountCents === null
    ? `FRN ${b.bill.frn} is not in this book.`
    : `FRN ${b.bill.frn}, billed ${formatDate(b.bill.billedDate)}: ${formatCents(b.bill.undiscountedCents)} undiscounted at ${formatRate(r.rateBp)} gives a line of ${formatCents(r.lineCents)}.`;
  const same = sameAsPublished(r) ? r.checks.find((c) => c.code === 'already-on-record' && c.sameAmount) : null;
  const state = same
    ? `USAC already has this bill on invoice ${same.invoiceId} (same date and amount), so it is not counted again. Check EPC before filing it a second time.`
    : r.status === 'blocked'
    ? `Blocked by ${reds} ${reds === 1 ? 'check' : 'checks'}.`
    : `Ready to file in EPC${ambers ? `, with ${ambers} ${ambers === 1 ? 'check' : 'checks'} to look at` : ''}.`;
  return `Drawdown prepared this invoice line. ${what} ${state} A person files it in EPC.`;
}

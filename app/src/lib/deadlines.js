// The deadline engine: 47 CFR 54.514 and the Form 486 rule, as code.
//
// For each FRN it works out the dates that matter, explains each one with the
// rule behind it, and puts USAC's own published date beside ours. USAC's date
// always counts. Our calculation is there to explain it, and to give the one
// date USAC does not publish: the last day to ask for the extension.
//
// Rule text checked against eCFR on 8 Dec 2026 (../../measure/ecfr.mjs). The
// current text was published at 91 FR 29070 on 19 May 2026 and took effect on
// 18 June 2026. Before that, 54.514(b) only allowed an extension asked for in
// advance of the deadline (no 15-day window after it), and (a)(2) counted from
// the Form 486 notification letter.
import { addDays, daysBetween, maxDate, rollForward, formatDate } from './dates.js';

export const RULES = {
  a1: { cite: '47 CFR 54.514(a)(1)', plain: '120 days after the last day to receive service' },
  a2: { cite: '47 CFR 54.514(a)(2)', plain: '120 days after the funding decision letter' },
  a3: { cite: '47 CFR 54.514(a)(3)', plain: '120 days after a revised decision letter on a post-commitment request or appeal' },
  a4: { cite: '47 CFR 54.514(a)(4)', plain: '60 days after the first notice that a timely reimbursement request was denied or reduced' },
  b: { cite: '47 CFR 54.514(b)', plain: 'one 120-day extension, if asked before or within 15 days after the deadline' },
  bBefore: { cite: '47 CFR 54.514(b) (before 18 Jun 2026)', plain: 'one 120-day extension, if asked in advance of the deadline' },
  waiver: { cite: '47 CFR 54.514(b)', plain: 'after the 15-day window only the FCC can waive the deadline' },
  f486: { cite: 'USAC Form 486 procedure; 47 CFR 54.520', plain: '120 days after the service start date or the decision letter, whichever is later' },
};

// The day the 15-day window after the deadline took effect (91 FR 29070).
export const WINDOW_RULE_EFFECTIVE = '2026-06-18';

/**
 * The last day to ask for the one extension, which USAC does not publish.
 * Current rule: the deadline plus 15 days, not moved for weekends, so it is
 * never later than the real limit. For a deadline before the 15-day rule took
 * effect, the request had to come in advance of the deadline, so the last day
 * is the day before it.
 */
export function lastDayToAsk(deadline) {
  if (!deadline) return null;
  if (deadline < WINDOW_RULE_EFFECTIVE) return { date: addDays(deadline, -1), rule: 'bBefore', windowAfter: false };
  return { date: addDays(deadline, 15), rule: 'b', windowAfter: true };
}

// Form 486 is filed through Funding Year 2027. From Funding Year 2028 the
// certifications move to the Form 471 (47 CFR 54.520, FCC 26-30).
export const LAST_FORM_486_YEAR = 2027;

// Our invoice deadline under 54.514(a)(1)-(2), rolled to a business day, plus
// the 54.514(b) extension if USAC shows it was granted. Revised decision
// letters are not used, because the data does not say which revised letters
// qualify under (a)(3); explainDifference() checks them instead.
export function computeInvoiceDeadline(s, { useRevised = false } = {}) {
  const candidates = [];
  if (s.sdd) candidates.push({ date: addDays(s.sdd, 120), rule: 'a1', from: s.sdd });
  if (s.fcdl) candidates.push({ date: addDays(s.fcdl, 120), rule: 'a2', from: s.fcdl });
  if (useRevised && s.revisedFcdl) candidates.push({ date: addDays(s.revisedFcdl, 120), rule: 'a3', from: s.revisedFcdl });
  if (!candidates.length) return null;
  // "The latest of": on a tie the earlier-listed rule is named.
  const driver = candidates.reduce((a, b) => (b.date > a.date ? b : a));
  let date = rollForward(driver.date);
  const base = date;
  if (s.extension) date = rollForward(addDays(base, 120));
  return { date, base, rule: driver.rule, from: driver.from, extended: s.extension };
}

export function computeForm486Deadline(s) {
  const start = maxDate(s.serviceStart, s.fcdl);
  if (!start) return null;
  return rollForward(addDays(start, 120));
}

// When our date and USAC's differ, say the most likely reason.
export function explainDifference(s, ours) {
  if (!s.usacDeadline || !ours || ours.date === s.usacDeadline) return null;
  if (s.revisedFcdl) {
    const withRevised = computeInvoiceDeadline(s, { useRevised: true });
    if (withRevised && withRevised.date === s.usacDeadline) {
      return `USAC's date follows the revised decision letter of ${formatDate(s.revisedFcdl)} (${RULES.a3.cite}).`;
    }
  }
  // 54.514(a)(4) runs from a denial or reduction notice, which USAC's open
  // data does not publish, so it cannot be computed here.
  return `USAC's date differs from our calculation, and USAC's date counts. It may follow a revised decision letter (${RULES.a3.cite}) or a denied or reduced invoice (${RULES.a4.cite}); check the invoice deadline history in EPC.`;
}

function stepStatus(date, today) {
  if (!date) return 'unknown';
  return date < today ? 'passed' : 'open';
}

// The full ladder for one FRN on a given day.
export function deadlineLadder(s, today) {
  const ladder = [];

  // 1. Form 486 (through FY2027 only).
  if (s.fy <= LAST_FORM_486_YEAR) {
    const ours = computeForm486Deadline(s);
    const done = s.f486Status === 'Approved';
    ladder.push({
      step: 'form486',
      label: 'Form 486',
      usacDate: s.usac486Deadline,
      ourDate: ours,
      rule: RULES.f486,
      status: done ? 'done' : stepStatus(s.usac486Deadline || ours, today),
      note: done ? 'Form 486 approved.' : null,
    });
  }

  // 2. Invoice deadline: USAC's published date, with ours beside it.
  const ours = computeInvoiceDeadline(s);
  const usac = s.usacDeadline;
  ladder.push({
    step: 'invoice',
    label: s.extension ? 'Invoice deadline (extended)' : 'Invoice deadline',
    usacDate: usac,
    ourDate: ours ? ours.date : null,
    rule: s.extension ? RULES.b : RULES[ours ? ours.rule : 'a1'],
    driver: ours ? { rule: ours.rule, from: ours.from } : null,
    matches: Boolean(ours && usac && ours.date === usac),
    status: stepStatus(usac || (ours && ours.date), today),
    note: explainDifference(s, ours),
  });

  const deadline = usac || (ours && ours.date);
  if (deadline && !s.extension) {
    // 3. The date USAC does not publish: last day to ask for the extension.
    const ask = lastDayToAsk(deadline);
    ladder.push({
      step: 'askExtension',
      label: ask.windowAfter ? 'Last day to ask, by USAC Customer Service case' : 'Last day to ask for the extension',
      usacDate: null,
      ourDate: ask.date,
      rule: RULES[ask.rule],
      status: stepStatus(ask.date, today),
      note: ask.windowAfter
        ? 'USAC does not publish this date. It is the deadline plus 15 days, not moved for weekends, so it is never later than the real limit.'
        : 'USAC does not publish this date. Under the rule in force until 17 Jun 2026 the extension had to be asked for before the deadline, so this is the day before it.',
    });
    // 4. What the deadline becomes if the extension is granted.
    ladder.push({
      step: 'extended',
      label: 'Deadline if the extension is granted',
      usacDate: null,
      ourDate: rollForward(addDays(deadline, 120)),
      rule: RULES.b,
      status: 'possible',
      note: null,
    });
  } else if (deadline && s.extension) {
    ladder.push({
      step: 'waiver',
      label: 'After this deadline',
      usacDate: null,
      ourDate: null,
      rule: RULES.waiver,
      status: deadline < today ? 'passed' : 'info',
      note: 'The one extension is used. Past this date only an FCC waiver can help.',
    });
  }
  return ladder;
}

// The next date someone has to act on, with days left.
export function nextAction(s, today) {
  const ladder = deadlineLadder(s, today);
  const actionable = ladder.filter((r) => r.status === 'open' && (r.usacDate || r.ourDate) && r.step !== 'extended');
  if (!actionable.length) return null;
  const pick = actionable
    .map((r) => ({ ...r, date: r.usacDate || r.ourDate }))
    .reduce((a, b) => (b.date < a.date ? b : a));
  return { step: pick.step, label: pick.label, date: pick.date, daysLeft: daysBetween(today, pick.date), rule: pick.rule };
}

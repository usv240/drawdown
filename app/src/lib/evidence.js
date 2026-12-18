// The Evidence tab: how far Drawdown's own deadline calculation agrees with
// the dates USAC publishes, on this site's book, and the measured results
// behind the Devpost page.
//
// Pure: it takes FRN snapshots (lib/snapshot.js) and returns counts and rows.
// USAC's date always counts. This check exists so a consultant (or a judge)
// can see, FRN by FRN, where our explanation of a date holds and where it
// does not, with the most likely reason.
import { computeInvoiceDeadline, computeForm486Deadline, WINDOW_RULE_EFFECTIVE, RULES } from './deadlines.js';
import { daysBetween } from './dates.js';

// Why our date and USAC's differ, from most to least certain.
export const REASONS = {
  revised: {
    label: 'Follows a revised decision letter',
    text: `USAC's date is 120 days after the revised decision letter (${RULES.a3.cite}). Drawdown does not use revised letters by default, because the open data does not say which ones qualify.`,
  },
  extensionPending: {
    label: 'Extension asked, date not moved yet',
    text: "USAC's record shows an extension request, but its published deadline is still the original one. Our date adds the 120 days; USAC's date counts until it moves.",
  },
  oldA2: {
    label: 'Deadline before 18 Jun 2026',
    text: 'Before 18 Jun 2026, (a)(2) counted from the Form 486 notification letter, which USAC does not publish.',
  },
  revisedOther: {
    label: 'Has a revised decision letter',
    text: `A revised decision letter exists but does not give USAC's date by itself (${RULES.a3.cite}). Check the invoice deadline history in EPC.`,
  },
  notPublished: {
    label: 'Reason not in the open data',
    text: `Most likely a changed service delivery deadline or a denied or reduced invoice (${RULES.a4.cite}). Check the invoice deadline history in EPC.`,
  },
};

// The reason for one difference. `ours` is computeInvoiceDeadline(s).
export function differenceReason(s, ours) {
  if (s.revisedFcdl) {
    const withRevised = computeInvoiceDeadline(s, { useRevised: true });
    if (withRevised && withRevised.date === s.usacDeadline) return 'revised';
  }
  if (s.extension && ours.base === s.usacDeadline) return 'extensionPending';
  if (s.usacDeadline < WINDOW_RULE_EFFECTIVE && ours.rule === 'a2') return 'oldA2';
  if (s.revisedFcdl) return 'revisedOther';
  return 'notPublished';
}

/**
 * Compare our invoice deadline and Form 486 deadline with USAC's on every
 * FRN in the book. Returns counts, the rate, a count per reason, and every
 * difference (sorted by the size of the gap, largest first).
 */
export function bookDeadlineCheck(snaps) {
  const out = {
    invoice: { checked: 0, matched: 0, skipped: 0 },
    form486: { checked: 0, matched: 0 },
    byReason: Object.fromEntries(Object.keys(REASONS).map((k) => [k, 0])),
    differences: [],
  };
  for (const s of snaps) {
    if (!s) continue;
    if (s.usac486Deadline) {
      out.form486.checked += 1;
      if (computeForm486Deadline(s) === s.usac486Deadline) out.form486.matched += 1;
    }
    if (!s.usacDeadline || !s.sdd) { out.invoice.skipped += 1; continue; }
    const ours = computeInvoiceDeadline(s);
    out.invoice.checked += 1;
    if (ours && ours.date === s.usacDeadline) { out.invoice.matched += 1; continue; }
    if (!ours) continue;
    const reason = differenceReason(s, ours);
    out.byReason[reason] += 1;
    out.differences.push({
      frn: s.frn, ben: s.ben, entity: s.entity, fy: s.fy,
      usac: s.usacDeadline, ours: ours.date, days: daysBetween(ours.date, s.usacDeadline), reason,
    });
  }
  out.differences.sort((a, b) => Math.abs(b.days) - Math.abs(a.days) || a.frn.localeCompare(b.frn));
  return out;
}

// "92.6%" from two counts, one decimal, never rounded up to 100.
export function rate(matched, checked) {
  if (!checked) return null;
  const r = Math.floor((1000 * matched) / checked) / 10;
  return `${r}%`;
}

// The measured results, as on the Devpost page. Each row: what was
// measured, the result, and how. Scripts in ../measure re-run the deadline
// and line rows; test/bills.test.js re-runs the replay row.
export const MEASURED = [
  {
    what: 'Invoice deadline vs USAC\'s published date, funding years 2021 to 2024',
    result: '193,224 of 208,557 (92.6%)',
    detail: '99.6% for FY2024 requests without a revised decision letter',
    method: 'Every Funded FRN in USAC FRN Status (qdmp-ygft), pulled 8 Dec 2026. Latest of service delivery deadline + 120 days and decision letter + 120 days, rolled past weekends and federal holidays, + 120 days if the extension was granted. measure/deadlines.mjs',
  },
  {
    what: 'Invoice deadline vs USAC\'s published date, funding year 2025',
    result: '51,902 of 52,608 (98.7%)',
    detail: '99.6% of the 47,071 without a revised decision letter',
    method: 'Every Funded FY2025 FRN, pulled 18 Dec 2026. Same engine and rule. measure/deadlines.mjs with evidence/pull25.py',
  },
  {
    what: 'Form 486 deadline vs USAC\'s original Form 486 deadline',
    result: '201,780 of 207,637 (97.2%)',
    detail: 'FY2025: 50,871 of 52,244 (97.4%)',
    method: 'Later of service start and decision letter, + 120 days, rolled to a business day. Same data.',
  },
  {
    what: 'Invoice line (BEAR) maths vs USAC\'s approved lines',
    result: '41,371 of 41,565 to the cent (99.5%)',
    detail: 'Every line that is not an exact half cent matches. On half cents USAC rounds both ways, so Drawdown flags each one for a person.',
    method: 'USAC invoice lines (jpiu-tj8h), school-filed, FY2024. Undiscounted amount x discount rate in integer cents. measure/bear.mjs',
  },
  {
    what: 'Date checks vs the lines USAC cut',
    result: '249 of the 350 flagged lines were cut by USAC (71%)',
    detail: '142 of the 258 lines USAC cut for a date reason were flagged (55%)',
    method: 'Same FY2024 lines. Checks: billed after the service delivery deadline, billed after submission, submitted after the deadline.',
  },
  {
    what: 'A real invoice replayed through the Paid bills form',
    result: '$13,099.17, equal to USAC\'s approved line',
    detail: 'Across all 122 FY2025 BEAR lines in ESC Region 12\'s book, every requested amount and all 116 uncut approved amounts match.',
    method: 'Invoice BEAR202612354 (Hubbard ISD, FRN 2599004987) re-entered as Paid bills request EBOOK-1186 on 8 Dec 2026. The 122-line check is a unit test (test/bills.test.js).',
  },
];

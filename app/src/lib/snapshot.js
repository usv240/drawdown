// One FRN in the shape the rest of Drawdown uses.
//
// USAC rows are strings, sometimes with fields missing. toSnapshot turns one
// FRN Status row into typed values (ISO dates, integer cents, basis points)
// once, so the engines never parse USAC's format themselves.
import { isoDate } from './dates.js';
import { toCents, toBasisPoints } from './money.js';

// crn_data looks like "{Firm A|16062048|a@x.org},{Firm B|16043598|b@y.org}".
// Only the name and number are kept; contact emails are not stored.
export function parseConsultants(crnData) {
  if (!crnData) return [];
  return String(crnData)
    .replace(/^\{|\}$/g, '')
    .split('},{')
    .map((part) => {
      const [name = '', crn = ''] = part.split('|');
      return { name: name.trim(), crn: crn.trim() };
    })
    .filter((c) => c.crn);
}

// The firm name USAC records for one consultant number, read from the FRN
// rows' crn_data. The most common spelling wins, so one odd row cannot rename
// the firm. Returns '' when the number is not on any row. Emails are ignored.
export function consultantNameFor(rows, crn) {
  if (!crn) return '';
  const tally = new Map();
  for (const row of rows || []) {
    for (const c of parseConsultants(row.crn_data)) {
      if (c.crn === String(crn) && c.name) tally.set(c.name, (tally.get(c.name) || 0) + 1);
    }
  }
  let best = '';
  let most = 0;
  for (const [name, n] of tally) if (n > most) { best = name; most = n; }
  return best;
}

export function toSnapshot(row) {
  const rateRaw = row.dis_pct;
  return {
    frn: String(row.funding_request_number),
    fy: Number(row.funding_year),
    ben: String(row.ben || ''),
    entity: row.organization_name || '',
    entityType: row.organization_entity_type_name || '',
    state: row.state || '',
    service: row.form_471_service_type_name || '',
    provider: row.spin_name || '',
    status: row.form_471_frn_status_name || '',
    // SPI: the service provider invoices USAC. BEAR: the school pays in full
    // and invoices USAC for the discount. NOT SET: no invoice filed yet.
    mode: row.invoicing_mode || 'NOT SET',
    committedCents: toCents(row.funding_commitment_request),
    // A missing amount means USAC's record shows nothing paid out.
    paidCents: toCents(row.total_authorized_disbursement),
    rateBp: rateRaw === undefined || rateRaw === null || rateRaw === '' ? null : toBasisPoints(rateRaw),
    serviceStart: isoDate(row.service_start_date),
    sdd: isoDate(row.service_delivery_deadline),
    fcdl: isoDate(row.fcdl_letter_date),
    revisedFcdl: isoDate(row.revised_fcdl_date),
    usacDeadline: isoDate(row.last_date_to_invoice),
    extension: row.extension_request_for_invoicing === 'Yes',
    usac486Deadline: isoDate(row.original_form_486_deadline),
    f486Status: row.f486_case_status || '',
    consultants: parseConsultants(row.crn_data),
  };
}

export function remainingCents(s, preparedCents = 0) {
  return s.committedCents - s.paidCents - preparedCents;
}

// The fields whose change is worth a comment on the work item. If the hash
// differs between two syncs, Drawdown writes what changed.
export const WATCHED = ['usacDeadline', 'extension', 'paidCents', 'committedCents', 'revisedFcdl', 'sdd', 'mode', 'f486Status', 'status'];

export function watchedHash(s) {
  return WATCHED.map((k) => `${k}=${s[k] ?? ''}`).join('|');
}

// List the watched fields that differ between two snapshots.
export function diffSnapshots(before, after) {
  if (!before) return [];
  return WATCHED.filter((k) => (before[k] ?? null) !== (after[k] ?? null)).map((k) => ({
    field: k,
    from: before[k] ?? null,
    to: after[k] ?? null,
  }));
}

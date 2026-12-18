// USAC Open Data client.
//
// USAC publishes every E-Rate funding request (FRN) on a public Socrata site,
// opendata.usac.org. No keys or accounts are needed. Drawdown only ever sends
// GET requests there, and the only site data in them is the public consultant
// (CRN) or entity (BEN) number the admin typed.
//
// Datasets used:
//   qdmp-ygft  FRN Status: one row per FRN with commitment, amount paid out,
//              USAC's published deadlines and the consultant (crn_data).
//   jpiu-tj8h  Invoice lines (BEAR and SPI) that USAC has processed.
import { fetch } from '@forge/api';

export const USAC_HOST = 'https://opendata.usac.org';
export const FRN_STATUS = `${USAC_HOST}/resource/qdmp-ygft.json`;
export const INVOICE_LINES = `${USAC_HOST}/resource/jpiu-tj8h.json`;

// Only the columns the app uses. Keeping the list short keeps each page small.
export const FRN_FIELDS = [
  'funding_year',
  'ben',
  'organization_name',
  'organization_entity_type_name',
  'state',
  'funding_request_number',
  'form_471_frn_status_name',
  'form_471_service_type_name',
  'spin_name',
  'service_start_date',
  'service_delivery_deadline',
  'fcdl_letter_date',
  'revised_fcdl_date',
  'last_date_to_invoice',
  'extension_request_for_invoicing',
  'original_form_486_deadline',
  'f486_case_status',
  'invoicing_mode',
  'funding_commitment_request',
  'total_authorized_disbursement',
  'dis_pct',
  'crn_data',
];

// Socrata caps one page at 50,000 rows. A consultant book is far smaller, but
// we still page so a very large book can never be silently truncated.
const PAGE_SIZE = 5000;

// Consultant and entity numbers are plain digits. Checking that here means a
// typed value can never change the meaning of the query we build from it.
export function assertDigits(value, what) {
  const s = String(value ?? '').trim();
  if (!/^\d{4,12}$/.test(s)) {
    throw new Error(`${what} must be digits only (got "${s}")`);
  }
  return s;
}

// Build the SoQL "where" clause for a book: either one consultant number
// (matched inside the crn_data text, which lists every consultant on the FRN)
// or a list of entity numbers.
export function bookWhere({ crn, bens, fundingYears }) {
  const parts = [];
  if (crn) {
    parts.push(`crn_data like '%${assertDigits(crn, 'Consultant number')}%'`);
  } else if (bens && bens.length) {
    const list = bens.map((b) => `'${assertDigits(b, 'Entity number')}'`).join(',');
    parts.push(`ben in (${list})`);
  } else {
    throw new Error('A consultant number or at least one entity number is required');
  }
  if (fundingYears && fundingYears.length) {
    const years = fundingYears.map((y) => `'${assertDigits(y, 'Funding year')}'`).join(',');
    parts.push(`funding_year in (${years})`);
  }
  // Only funded FRNs carry money and deadlines worth working.
  parts.push(`form_471_frn_status_name='Funded'`);
  return parts.join(' AND ');
}

// GET one URL with up to three attempts. USAC's site is public and can be
// slow or briefly unavailable, so a short back-off avoids failing a whole sync
// for one hiccup.
export async function getJson(url, { attempts = 3 } = {}) {
  let lastError;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (res.ok) return await res.json();
      lastError = new Error(`USAC returned HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      // 4xx means our query is wrong; retrying will not help.
      if (res.status >= 400 && res.status < 500) break;
    } catch (e) {
      lastError = e;
    }
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
  throw lastError;
}

// Fetch every funded FRN in a book, page by page, ordered by FRN so paging is
// stable. Returns the rows plus simple timing figures for the spike report.
export async function fetchBook({ crn, bens, fundingYears }) {
  const where = bookWhere({ crn, bens, fundingYears });
  const rows = [];
  let pages = 0;
  const started = Date.now();
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const params = new URLSearchParams({
      $select: FRN_FIELDS.join(','),
      $where: where,
      $order: 'funding_request_number',
      $limit: String(PAGE_SIZE),
      $offset: String(offset),
    });
    const page = await getJson(`${FRN_STATUS}?${params.toString()}`);
    pages += 1;
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return { rows, pages, ms: Date.now() - started, where };
}

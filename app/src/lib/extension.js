// The extension batch: one request across many clients.
//
// USAC: "A consultant can file a single request for FRNs from multiple
// funding years and/or multiple clients." EPC's "Invoice Deadline Date
// Extension Request" takes a comma-separated FRN list. Drawdown collects the
// FRNs whose window is open and prepares that list, grouped per client so the
// consultant can check it. Within 15 days after a deadline the route is a
// Customer Service case instead, so the batch drafts that text. Past 15 days
// it prepares nothing: only an FCC waiver can help.
import { formatDate } from './dates.js';
import { formatCents } from './money.js';
import { WINDOW_RULE_EFFECTIVE } from './deadlines.js';

export const USAC_EXTENSION_PAGE = 'https://www.usac.org/e-rate/applicant-process/invoicing/invoice-deadline-extensions/';
export const FCC_WAIVER_NOTE = 'Past the 15-day window only the FCC can waive the invoice deadline (47 CFR 54.514(b)).';

/**
 * @param {Array} items  rows with { frn, ben, entity, fy, deadline, committedCents, lane, route, lastAsk }
 * @param {object} o     { consultantName, crn, prepared: Map frn -> { at, byName } }
 */
export function buildExtensionBatch(items, { consultantName = '', crn = '', prepared = new Map() } = {}) {
  // One row per FRN, even if the index ever held a duplicate.
  const seen = new Set();
  const inLane = items.filter((r) => r.lane === 'askExtension' && !seen.has(r.frn) && seen.add(r.frn));
  const epc = inLane.filter((r) => r.route === 'epcExtensionRequest');
  // The window after the deadline exists only for deadlines on or after
  // 18 Jun 2026 (91 FR 29070). lanes.js already routes earlier ones to
  // "waiver only"; this guard keeps the draft honest if a row ever slips by.
  const caseRows = inLane.filter((r) => r.route === 'customerServiceCase' && r.deadline && r.deadline >= WINDOW_RULE_EFFECTIVE);
  const waiver = items.filter((r) => r.lane === 'waiverOnly');

  // EPC takes the request only up to the deadline; after it the same FRN
  // moves to the Customer Service case route until the last day to ask.
  const askDate = (r) => (r.route === 'epcExtensionRequest' ? r.deadline || r.lastAsk : r.lastAsk);
  const groupByClient = (rows) => {
    const groups = new Map();
    for (const r of rows) {
      if (!groups.has(r.ben)) groups.set(r.ben, { ben: r.ben, entity: r.entity, rows: [] });
      groups.get(r.ben).rows.push(r);
    }
    return [...groups.values()]
      .map((g) => ({
        ...g,
        rows: g.rows.sort((a, b) => (a.frn < b.frn ? -1 : 1)),
        frnList: g.rows.map((r) => r.frn).sort().join(', '),
        committed: formatCents(g.rows.reduce((s, r) => s + r.committedCents, 0)),
        lastAsk: g.rows.map(askDate).filter(Boolean).sort()[0] || null,
        preparedCount: g.rows.filter((r) => prepared.has(r.frn)).length,
      }))
      .sort((a, b) => (a.entity < b.entity ? -1 : 1));
  };

  const epcGroups = groupByClient(epc);
  const caseGroups = groupByClient(caseRows);

  return {
    epc: {
      frnCount: epc.length,
      clientCount: epcGroups.length,
      committed: formatCents(epc.reduce((s, r) => s + r.committedCents, 0)),
      // One list for the whole request, as EPC's box takes it.
      frnList: epc.map((r) => r.frn).sort().join(', '),
      groups: epcGroups,
      // The same list per client, one line each, to check before pasting.
      checkText: epcGroups.map((g) => `${g.entity.replace(/\s+/g, ' ').trim()} (BEN ${g.ben}): ${g.frnList}`).join('\n'),
      askBy: epc.map(askDate).filter(Boolean).sort()[0] || null,
      // Path as given on USAC's extension page (checked 8 Dec 2026).
      where: 'In EPC, consultants open the Actions tab and choose Invoice Deadline Date Extension Request. Paste the FRN list, click Check Eligibility, remove any FRN you do not want, then a person submits.',
    },
    customerServiceCase: {
      frnCount: caseRows.length,
      groups: caseGroups,
      draft: caseRows.length ? draftCaseText(caseRows, { consultantName, crn }) : null,
      where: 'In EPC, open a Customer Service Case and list the FRNs. USAC calls this an interim process until EPC handles late requests directly.',
    },
    // Waiver-only FRNs are never in the batch: past every window, only the
    // FCC can help, so the batch only counts them and says why.
    waiverOnly: {
      frnCount: waiver.length,
      note: waiver.length ? `${waiver.length} funding request${waiver.length === 1 ? ' is' : 's are'} past every window and left out. ${FCC_WAIVER_NOTE}` : null,
    },
    prepared: {
      count: inLane.filter((r) => prepared.has(r.frn)).length,
      last: [...prepared.values()].sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null,
    },
    source: USAC_EXTENSION_PAGE,
    notice: 'Prefill for EPC. A person files in EPC.',
  };
}

// Plain draft for the Customer Service case. Every fact in it comes from the
// rows; nothing is written by a model.
function draftCaseText(rows, { consultantName, crn }) {
  const lines = rows
    .sort((a, b) => (a.frn < b.frn ? -1 : 1))
    .map((r) => `- FRN ${r.frn} (FY${r.fy}, ${String(r.entity || '').replace(/\s+/g, ' ').trim()}, BEN ${r.ben}): invoice deadline ${formatDate(r.deadline)}; request filed by ${formatDate(r.lastAsk)} at the latest.`);
  return [
    'Subject: Request for a one-time invoice deadline extension (47 CFR 54.514(b))',
    '',
    `We ask for the one-time 120-day invoice deadline extension for the FRNs below. Each request is made within 15 days after the invoice deadline, as 47 CFR 54.514(b) allows.`,
    '',
    ...lines,
    '',
    consultantName ? `Filed by ${consultantName}${crn ? ` (CRN ${crn})` : ''} on behalf of the billed entities listed.` : 'Filed on behalf of the billed entities listed.',
  ].join('\n');
}

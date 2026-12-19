// What the Rovo actions and MCP tools return, formatted.
//
// The agent (and any MCP client) only copies what these functions return:
// every amount is a finished "$1,179,002.48" string and every date a finished
// "28 Jan 2027" string, worked out here by the same engines the screens use.
// Nothing here reads storage or a network, so the tests can check each answer.
import { formatCents } from './money.js';
import { formatDate, daysBetween, addDays } from './dates.js';
import { atRisk, LANES } from './lanes.js';
import { frnView, daysText } from './bookView.js';
import { billView } from './billView.js';

export const ROW_LIMIT = 25;

// One reminder carried in every answer, so the agent repeats it.
export const AGENT_NOTE = 'Figures come from Drawdown code over USAC Open Data. Quote them exactly as given; do not add, round or estimate. A person files invoices and extension requests in USAC\'s EPC portal; Drawdown only prepares them.';

// "Drawdown sync of USAC FRN Status, 8 Dec 2026 06:07 UTC"
export function sourceLine(meta) {
  if (!meta?.syncedAt) return 'Drawdown has not synced this book yet.';
  const at = meta.syncedAt;
  return `Drawdown sync of USAC FRN Status (qdmp-ygft), ${formatDate(at.slice(0, 10))} ${at.slice(11, 16)} UTC`;
}

// Inputs: a YYYY-MM-DD date, a 10-digit FRN, a work item key. Anything else
// is refused with a sentence the agent can show.
export function parseDateInput(value, fallback) {
  const s = String(value ?? '').trim();
  if (!s) return { date: fallback };
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? { date: s } : { error: `"${s}" is not a date in YYYY-MM-DD form, for example 2027-03-31.` };
}
export function parseFrnInput(value) {
  const s = String(value ?? '').replace(/\s/g, '');
  return /^\d{10}$/.test(s) ? { frn: s } : { error: `"${value ?? ''}" is not a 10-digit FRN, for example 2599013994.` };
}
export function parseKeyInput(value) {
  const s = String(value ?? '').trim().toUpperCase();
  return /^[A-Z][A-Z0-9_]+-\d+$/.test(s) ? { key: s } : { error: `"${value ?? ''}" is not a work item key, for example EBOOK-1186.` };
}

// The end of March after today: the default window for "money at risk".
export function defaultBefore(today) {
  const y = Number(today.slice(0, 4));
  const march = `${y}-03-31`;
  return today <= march ? march : `${y + 1}-03-31`;
}

// Requests stay at risk for 15 days after their deadline (the window to ask
// for the extension), so a `before` date up to 15 days back can still match.
// Older dates are refused with a sentence the agent can show.
export function checkBefore(before, today) {
  const earliest = addDays(today, -15);
  return before < earliest ? { error: `Nothing due on or before ${formatDate(before)} can still get an extension. Give a date from ${formatDate(earliest)} on.` } : null;
}

/** at-risk: nothing paid out, no extension asked, USAC deadline from today to `before`. */
export function atRiskAnswer(rows, { today, before, meta }) {
  const hit = atRisk(rows, { today, before });
  const sorted = [...hit.rows].sort((a, b) => (a.deadline < b.deadline ? -1 : a.deadline > b.deadline ? 1 : b.committedCents - a.committedCents));
  return {
    question: `Funding requests with nothing paid out, no extension asked, USAC's invoice deadline on or before ${formatDate(before)}, and still time to ask for the extension on ${formatDate(today)}`,
    frnCount: hit.frnCount,
    clientCount: hit.entityCount,
    notInvoicedYet: formatCents(hit.committedCents),
    rows: sorted.slice(0, ROW_LIMIT).map((r) => ({
      frn: r.frn,
      client: clean(r.entity),
      ben: r.ben,
      fundingYear: r.fy,
      service: r.service,
      committed: formatCents(r.committedCents),
      usacDeadline: formatDate(r.deadline),
      daysLeft: daysText(daysBetween(today, r.deadline)),
      lastDayToAskExtension: r.lastAsk ? formatDate(r.lastAsk) : null,
      lane: LANES[r.lane]?.label || r.lane,
      workItem: r.issueKey || null,
    })),
    moreRows: Math.max(0, sorted.length - ROW_LIMIT),
    source: sourceLine(meta),
    note: AGENT_NOTE,
  };
}

/** frn-deadlines: every date for one FRN, USAC's beside ours, with the rule. */
export function frnDeadlinesAnswer(st, { today, windowDays, meta, issueKey = null }) {
  const v = frnView(st, { today, windowDays, syncedOn: meta?.today || null });
  return {
    frn: v.frn,
    client: v.entity,
    ben: v.ben,
    fundingYear: v.fy,
    service: v.service,
    invoicingMode: v.mode,
    discountRate: v.rate,
    lane: LANES[v.lane.key]?.label || v.lane.key,
    why: v.lane.reason,
    nextStep: v.next ? `${v.next.label}: ${v.next.date} (${v.next.daysText})` : null,
    dates: v.ladder.map((s) => ({ what: s.label, date: s.date, status: s.daysText, basis: s.line, rule: s.plain || null })),
    oldRule: v.oldRule,
    amounts: Object.fromEntries(v.amounts.map((a) => [a.label, a.value])),
    workItem: issueKey || st.issueKey || null,
    usacRecord: v.usacUrl,
    source: sourceLine(meta),
    note: AGENT_NOTE,
  };
}

/** bear-lines: the invoice line Drawdown prepared from a Paid bills request. */
export function billAnswer(b, { meta }) {
  const v = billView(b, { frnKey: b?.frnIssueKey || null, entity: b?.entity || '' });
  if (v.kind !== 'bill') return null;
  return {
    request: v.issueKey,
    status: v.statusLabel,
    frn: v.frn,
    client: v.entity || null,
    frnWorkItem: v.frnKey,
    lineAmount: v.headline,
    discountRate: v.rate,
    epcFields: v.prefill ? Object.fromEntries(v.prefill.map((f) => [f.label, f.value])) : null,
    checks: (v.checks || []).map((c) => `${c.levelText}: ${c.title}. ${c.message}`),
    workings: Object.fromEntries((v.amounts || []).map((a) => [a.label, a.value])),
    countedAsPrepared: v.countedText || null,
    problems: v.problems || null,
    override: v.override ? `Overridden by ${v.override.by} on ${v.override.on}: ${v.override.note}` : null,
    filed: v.filed ? `Marked filed in EPC by ${v.filed.by} on ${v.filed.on}` : null,
    published: v.published || null,
    source: `${sourceLine(meta)}; USAC Open Data invoice lines (jpiu-tj8h)`,
    note: AGENT_NOTE,
  };
}

/** extension-batch: the FRN list for EPC's extension request, per client. */
export function extensionBatchAnswer(batch, { meta }) {
  const group = (g) => ({ client: clean(g.entity), ben: g.ben, frns: g.frnList, count: g.rows.length, committed: g.committed, askBy: g.lastAsk ? formatDate(g.lastAsk) : null });
  return {
    epcRequest: {
      frnCount: batch.epc.frnCount,
      clientCount: batch.epc.clientCount,
      committed: batch.epc.committed,
      askBy: batch.epc.askBy ? formatDate(batch.epc.askBy) : null,
      frnListForEpc: batch.epc.frnList,
      byClient: batch.epc.groups.slice(0, ROW_LIMIT).map(group),
      moreClients: Math.max(0, batch.epc.groups.length - ROW_LIMIT),
      where: batch.epc.where,
    },
    customerServiceCase: {
      frnCount: batch.customerServiceCase.frnCount,
      byClient: batch.customerServiceCase.groups.map(group),
      draft: batch.customerServiceCase.draft,
      where: batch.customerServiceCase.where,
    },
    waiverOnly: batch.waiverOnly,
    source: sourceLine(meta),
    note: AGENT_NOTE,
  };
}

function clean(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

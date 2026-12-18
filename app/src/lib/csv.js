// CSV exports of Drawdown's tables.
//
// Every export follows RFC 4180 so it opens cleanly in a spreadsheet:
//  - every field is quoted, and a quote inside a field is doubled;
//  - rows end with CRLF;
//  - a cell that starts with = + - @ (or a tab or carriage return) is
//    prefixed with a single quote, so a spreadsheet shows it as text and never
//    runs it as a formula (CSV formula injection). Client names come from
//    USAC's public data, so they are treated as untrusted.
// Money is a plain decimal ("1166163.48") and dates are ISO ("2027-01-28"),
// so a spreadsheet reads them as numbers and dates.
import { centsToDecimal } from './money.js';
import { LANES } from './lanes.js';
import { nextStepText } from './bookView.js';

const FORMULA_START = /^[=+\-@\t\r]/;
// A plain number such as "-46" (days since a deadline) is not a formula and
// stays a number in the spreadsheet.
const PLAIN_NUMBER = /^-?\d+(\.\d+)?$/;

/** One cell, quoted and guarded. */
export function csvCell(value) {
  if (value === null || value === undefined) return '""';
  let s = String(value);
  if (FORMULA_START.test(s) && !PLAIN_NUMBER.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/**
 * @param {Array<{ head: string, get: (row) => any }>} columns
 * @param {Array} rows
 * @returns {string} the CSV text, header first
 */
export function toCsv(columns, rows) {
  const lines = [columns.map((c) => csvCell(c.head)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(c.get(r))).join(','));
  return `${lines.join('\r\n')}\r\n`;
}

const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const money = (c) => (c === null || c === undefined ? '' : centsToDecimal(c));

// Columns for the book's lanes (index rows from sync.js).
export const LANE_COLUMNS = [
  { head: 'FRN', get: (r) => r.frn },
  { head: 'Work item', get: (r) => r.issueKey || '' },
  { head: 'Client', get: (r) => clean(r.entity) },
  { head: 'BEN', get: (r) => r.ben },
  { head: 'Funding year', get: (r) => r.fy },
  { head: 'Service', get: (r) => r.service },
  { head: 'Invoicing mode', get: (r) => r.mode },
  { head: 'Lane', get: (r) => LANES[r.lane]?.label || r.lane },
  { head: 'USAC invoice deadline', get: (r) => r.deadline || '' },
  { head: 'Days left', get: (r) => (r.daysLeft === null || r.daysLeft === undefined ? '' : r.daysLeft) },
  { head: 'Extension granted', get: (r) => (r.extension ? 'Yes' : 'No') },
  { head: 'Last day to ask for the extension', get: (r) => r.lastAsk || '' },
  { head: 'Committed (USD)', get: (r) => money(r.committedCents) },
  { head: 'Paid out by USAC (USD)', get: (r) => money(r.paidCents) },
  { head: 'Prepared, not yet paid (USD)', get: (r) => money(r.preparedCents || 0) },
  { head: 'Remaining (USD)', get: (r) => money(r.remainingCents) },
  { head: 'Owner', get: (r) => r.assignee || '' },
  { head: 'Next step', get: (r) => nextStepText(r) },
];

export function laneCsv(rows) {
  return toCsv(LANE_COLUMNS, rows);
}

// The extension batch: one row per FRN, grouped by client, EPC rows first.
export function batchCsv(batch) {
  const rows = [];
  for (const [route, part] of [['EPC extension request', batch.epc], ['Customer Service case', batch.customerServiceCase]]) {
    for (const g of part.groups) for (const r of g.rows) rows.push({ ...r, routeLabel: route });
  }
  return toCsv([
    { head: 'Route', get: (r) => r.routeLabel },
    { head: 'Client', get: (r) => clean(r.entity) },
    { head: 'BEN', get: (r) => r.ben },
    { head: 'FRN', get: (r) => r.frn },
    { head: 'Funding year', get: (r) => r.fy },
    { head: 'USAC invoice deadline', get: (r) => r.deadline || '' },
    { head: 'Last day to ask for the extension', get: (r) => r.lastAsk || '' },
    { head: 'Committed (USD)', get: (r) => money(r.committedCents) },
    { head: 'Work item', get: (r) => r.issueKey || '' },
    { head: 'Owner', get: (r) => r.assignee || '' },
  ], rows);
}

// The Health tab's sync runs (viewRun() rows).
export function runsCsv(runs) {
  return toCsv([
    { head: 'Run', get: (r) => r.id },
    { head: 'Started (UTC)', get: (r) => r.startedAt || '' },
    { head: 'Started by', get: (r) => r.reason },
    { head: 'Result', get: (r) => r.state },
    { head: 'Seconds', get: (r) => (r.seconds === null ? '' : r.seconds) },
    { head: 'USAC rows', get: (r) => (r.usacRows === null ? '' : r.usacRows) },
    { head: 'Created', get: (r) => r.created },
    { head: 'Updated', get: (r) => r.updated },
    { head: 'Comments', get: (r) => r.comments },
    { head: 'Jira calls', get: (r) => r.jiraCalls },
    { head: 'Warnings', get: (r) => (r.errors || []).join(' | ') },
  ], runs);
}

/** A file name like "drawdown-ask-for-extension-2026-12-08.csv". */
export function csvFileName(what, today) {
  return `drawdown-${String(what).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${today}.csv`;
}

// Tests for what the Rovo actions and MCP tools return: inputs refused with a
// sentence, figures as finished strings that add up, and the source line.
// FRN rows are real USAC fixtures; the bill is the real Hubbard replay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSnapshot } from '../src/lib/snapshot.js';
import { laneFor, stillAskable } from '../src/lib/lanes.js';
import { computeBearLine } from '../src/lib/bear.js';
import { parseFormAnswers, publishedFromRows } from '../src/lib/billView.js';
import { BILL_QUESTIONS } from '../src/lib/billsForm.js';
import { buildExtensionBatch } from '../src/lib/extension.js';
import { toCents, formatCents } from '../src/lib/money.js';
import { atRiskAnswer, frnDeadlinesAnswer, billAnswer, extensionBatchAnswer, parseDateInput, parseFrnInput, parseKeyInput, defaultBefore, sourceLine, AGENT_NOTE, ROW_LIMIT } from '../src/lib/agentView.js';

const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));
const REPLAY = JSON.parse(readFileSync(new URL('./fixtures/replay.json', import.meta.url), 'utf8'));
const TODAY = '2026-12-08';
const META = { syncedAt: '2026-12-08T06:07:31.000Z', today: TODAY };

// Index rows as sync.js writes them.
function indexRow(s) {
  const lane = laneFor(s, { today: TODAY });
  return {
    frn: s.frn, ben: s.ben, entity: s.entity, fy: s.fy, service: s.service, mode: s.mode, provider: s.provider,
    committedCents: s.committedCents, paidCents: s.paidCents, preparedCents: 0, remainingCents: lane.remainingCents,
    deadline: s.usacDeadline, extension: s.extension, lane: lane.lane, route: lane.route || null, lastAsk: lane.lastAsk || null,
    reason: lane.reason, tags: lane.tags, daysLeft: lane.daysLeft, issueKey: `EBOOK-${s.frn.slice(-3)}`, assignee: null,
  };
}
const SNAPS = Object.values(FRNS).flat().map(toSnapshot);
const ROWS = SNAPS.map(indexRow);

test('inputs: dates, FRNs and keys are checked, with a sentence when wrong', () => {
  assert.deepEqual(parseDateInput('', '2027-03-31'), { date: '2027-03-31' });
  assert.deepEqual(parseDateInput('2027-01-31'), { date: '2027-01-31' });
  assert.match(parseDateInput('end of March').error, /not a date in YYYY-MM-DD form/);
  assert.deepEqual(parseFrnInput(' 2599 013994'), { frn: '2599013994' });
  assert.match(parseFrnInput('2599').error, /not a 10-digit FRN/);
  assert.deepEqual(parseKeyInput('ebook-1186'), { key: 'EBOOK-1186' });
  assert.match(parseKeyInput('1186').error, /not a work item key/);
  assert.equal(defaultBefore('2026-12-08'), '2027-03-31');
  assert.equal(defaultBefore('2027-03-31'), '2027-03-31');
  assert.equal(defaultBefore('2027-04-01'), '2028-03-31');
  assert.equal(sourceLine(META), 'Drawdown sync of USAC FRN Status (qdmp-ygft), 8 Dec 2026 06:07 UTC');
  assert.equal(sourceLine(null), 'Drawdown has not synced this book yet.');
});

test('at-risk: count, clients and total come from the same rows, as strings', () => {
  const a = atRiskAnswer(ROWS, { today: TODAY, before: '2027-03-31', meta: META });
  const hit = ROWS.filter((r) => r.paidCents === 0 && !r.extension && stillAskable(r, TODAY) && r.deadline <= '2027-03-31' && r.committedCents > 0);
  assert.ok(hit.length > 0, 'fixtures include at-risk FRNs');
  assert.equal(a.frnCount, hit.length);
  assert.equal(a.clientCount, new Set(hit.map((r) => r.ben)).size);
  assert.equal(a.notInvoicedYet, formatCents(hit.reduce((s, r) => s + r.committedCents, 0)));
  // The rows add up to the total when none are left out.
  assert.equal(a.moreRows, 0);
  assert.equal(a.rows.reduce((s, r) => s + toCents(r.committed.replace(/[$,]/g, '')), 0), hit.reduce((s, r) => s + r.committedCents, 0));
  for (const r of a.rows) {
    assert.match(r.committed, /^\$[\d,]+\.\d\d$/);
    assert.match(r.usacDeadline, /^\d{1,2} [A-Z][a-z]{2} \d{4}$/);
    assert.ok(!/\s{2}/.test(r.client));
  }
  // Soonest deadline first.
  const dates = a.rows.map((r) => hit.find((h) => h.frn === r.frn).deadline);
  assert.deepEqual(dates, [...dates].sort());
  assert.equal(a.source, sourceLine(META));
  assert.equal(a.note, AGENT_NOTE);
});

test('at-risk: no rows says so with a zero total, and long answers are cut at 25 with a count', () => {
  const none = atRiskAnswer(ROWS, { today: TODAY, before: TODAY, meta: META });
  assert.equal(none.notInvoicedYet, formatCents(none.rows.reduce((s, r) => s + toCents(r.committed.replace(/[$,]/g, '')), 0)));
  const many = Array.from({ length: 30 }, (_, i) => ({ ...ROWS[0], frn: String(2599000000 + i), paidCents: 0, extension: false, deadline: '2027-01-28', committedCents: 100 }));
  const a = atRiskAnswer(many, { today: TODAY, before: '2027-03-31', meta: META });
  assert.equal(a.frnCount, 30);
  assert.equal(a.rows.length, ROW_LIMIT);
  assert.equal(a.moreRows, 5);
  assert.equal(a.notInvoicedYet, '$30.00');
});

test('frn-deadlines: dates say who publishes them, amounts are strings', () => {
  const s = SNAPS[0];
  const a = frnDeadlinesAnswer({ snap: s, preparedCents: 0, issueKey: 'EBOOK-57' }, { today: TODAY, windowDays: 60, meta: META });
  assert.equal(a.frn, s.frn);
  assert.equal(a.workItem, 'EBOOK-57');
  const inv = a.dates.find((d) => /invoice/i.test(d.what));
  assert.ok(inv);
  assert.match(inv.basis, /^USAC's date/);
  assert.deepEqual(Object.keys(a.amounts), ['Committed', 'Paid out by USAC', 'Prepared, not yet paid', 'Remaining']);
  for (const v of Object.values(a.amounts)) assert.match(v, /^-?\$[\d,]+\.\d\d$/);
  assert.match(a.usacRecord, new RegExp(`funding_request_number=${s.frn}$`));
});

test('bear-lines: the Hubbard replay line as the agent receives it', () => {
  const snap = toSnapshot(REPLAY.frn[0]);
  const line = REPLAY.lines[0];
  const ids = Object.fromEntries(Object.entries(BILL_QUESTIONS).map(([id, q]) => [q.questionKey, id]));
  const form = { design: { questions: BILL_QUESTIONS }, state: { answers: {
    [ids.frn]: { text: line.funding_request_number }, [ids.billed_date]: { date: '2025-07-01' },
    [ids.undiscounted]: { text: line.inv_tot_undiscounted_amt }, [ids.paid]: { text: line.inv_tot_undiscounted_amt },
  } } };
  const { bill } = parseFormAnswers(form);
  const result = computeBearLine({ frn: snap, bill, publishedLines: publishedFromRows(REPLAY.lines), today: TODAY });
  const a = billAnswer({ issueKey: 'EBOOK-1186', status: result.status, bill, result, counted: false, frnIssueKey: 'EBOOK-188', entity: snap.entity, published: { count: 1, readOn: TODAY } }, { meta: META });
  assert.equal(a.request, 'EBOOK-1186');
  assert.equal(a.frnWorkItem, 'EBOOK-188');
  assert.equal(a.lineAmount, '$13,099.17');
  assert.equal(a.epcFields['Discount amount billed to USAC'], line.approved_inv_line_amt);
  assert.ok(a.checks.some((c) => c.startsWith('Check: USAC already has a line.')));
  assert.match(a.source, /jpiu-tj8h/);
  assert.equal(billAnswer(null, { meta: META }), null);
});

test('extension-batch: the EPC list matches the lane, per client', () => {
  const batch = buildExtensionBatch(ROWS, { consultantName: 'ESC Region 12 E-Rate Consulting', crn: '16062048' });
  const a = extensionBatchAnswer(batch, { meta: META });
  const lane = ROWS.filter((r) => r.lane === 'askExtension' && r.route === 'epcExtensionRequest');
  assert.equal(a.epcRequest.frnCount, lane.length);
  assert.equal(a.epcRequest.frnListForEpc, lane.map((r) => r.frn).sort().join(', '));
  assert.equal(a.epcRequest.moreClients, 0);
  assert.equal(a.epcRequest.byClient.reduce((s, g) => s + g.count, 0), lane.length);
  assert.equal(a.epcRequest.clientCount, new Set(lane.map((r) => r.ben)).size);
  assert.equal(a.epcRequest.committed, formatCents(lane.reduce((s, r) => s + r.committedCents, 0)));
  assert.match(a.epcRequest.where, /a person submits/);
  assert.equal(a.note, AGENT_NOTE);
});

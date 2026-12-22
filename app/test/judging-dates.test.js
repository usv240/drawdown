// Tests at the dates judges use the app (5 Jan to 3 Feb 2027) and just after:
// the 28 Jan 2027 deadline, the 15-day window to ask for the extension that
// ends 12 Feb, and the Developers tab examples. Every engine takes `today` as
// an input, so each date is set here; the clock-dependent wrappers
// (rovo/actions.js, resolvers) pass new Date() through the same functions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { laneFor, atRisk, stillAskable } from '../src/lib/lanes.js';
import { computeBearLine } from '../src/lib/bear.js';
import { ageBill, billView, clientBillView, frnBillTotals } from '../src/lib/billView.js';
import { atRiskAnswer, checkBefore, defaultBefore, billAnswer } from '../src/lib/agentView.js';
import { toSnapshot } from '../src/lib/snapshot.js';
import { deadlineLadder } from '../src/lib/deadlines.js';

const JUDGING = ['2027-01-05', '2027-01-20', '2027-01-28', '2027-01-29', '2027-01-31', '2027-02-01', '2027-02-03', '2027-02-12', '2027-02-13', '2027-02-26'];

function frn(overrides = {}) {
  return {
    frn: '2599999999', fy: 2025, ben: '100', entity: 'Test ISD', service: 'Internal Connections', mode: 'BEAR',
    committedCents: 1000000, paidCents: 0, rateBp: 8000, serviceStart: '2025-07-01', sdd: '2026-09-30',
    fcdl: '2025-04-26', revisedFcdl: null, usacDeadline: '2027-01-28', extension: false,
    usac486Deadline: '2025-10-29', f486Status: 'Approved', consultants: [], ...overrides,
  };
}
const row = (o = {}) => ({ frn: '1', ben: 'A', paidCents: 0, extension: false, deadline: '2027-01-28', committedCents: 1000, ...o });

test('at risk keeps requests past the deadline while the extension can still be asked', () => {
  const rows = [
    row({ frn: '1', ben: 'A' }),                                   // 28 Jan: in the window until 12 Feb
    row({ frn: '2', ben: 'B', committedCents: 5000 }),
    row({ frn: '3', ben: 'C', deadline: '2027-03-15' }),            // still ahead
    row({ frn: '4', ben: 'D', extension: true }),                  // extension asked: not at risk
    row({ frn: '5', ben: 'E', paidCents: 10 }),                    // something paid: not at risk
  ];
  const before = '2027-03-31';
  assert.deepEqual(atRisk(rows, { today: '2027-01-20', before }).rows.map((r) => r.frn), ['1', '2', '3']);
  // 3 Feb: the 28 Jan requests are past the deadline but inside the window.
  const feb3 = atRisk(rows, { today: '2027-02-03', before });
  assert.deepEqual(feb3.rows.map((r) => r.frn), ['1', '2', '3']);
  assert.equal(feb3.committedCents, 7000);
  assert.deepEqual(atRisk(rows, { today: '2027-02-12', before }).rows.map((r) => r.frn), ['1', '2', '3']);
  // 13 Feb: past the window; only a waiver helps, so they leave the figure.
  assert.deepEqual(atRisk(rows, { today: '2027-02-13', before }).rows.map((r) => r.frn), ['3']);
});

test('at risk and the Ask for extension lane agree on every judging date', () => {
  const s = frn();
  for (const today of JUDGING) {
    const lane = laneFor(s, { today }).lane;
    const inFigure = stillAskable({ deadline: s.usacDeadline }, today);
    if (lane === 'askExtension') assert.ok(inFigure, `${today}: an Ask for extension request is counted at risk`);
    if (lane === 'waiverOnly') assert.ok(!inFigure, `${today}: a waiver-only request is not counted`);
  }
  // Deadlines before the 15-day rule had to be asked for before the deadline.
  assert.equal(stillAskable({ deadline: '2020-01-10' }, '2020-01-12'), false);
});

test('a ready invoice line counts as Invoice now only up to the deadline', () => {
  const s = frn();
  const lane = (today) => laneFor(s, { today, readyLineCents: 116000 });
  assert.equal(lane('2027-01-20').lane, 'invoiceNow');
  assert.equal(lane('2027-01-28').lane, 'invoiceNow'); // deadline day
  const feb3 = lane('2027-02-03');
  assert.equal(feb3.lane, 'askExtension');
  assert.equal(feb3.route, 'customerServiceCase');
  assert.equal(lane('2027-02-13').lane, 'waiverOnly');
  // Partly paid and past the window: a normal underspend.
  assert.equal(laneFor(frn({ paidCents: 122614 }), { today: '2027-02-26', readyLineCents: 116000 }).lane, 'closed');
  // No published deadline yet: a ready line is still Invoice now.
  assert.equal(laneFor(frn({ usacDeadline: null }), { today: '2027-02-03', readyLineCents: 116000 }).lane, 'invoiceNow');
});

test('a bill read in January shows the past-deadline check in February', () => {
  const s = frn();
  const bill = { frn: s.frn, billedDate: '2026-03-31', undiscountedCents: 145000, paidCents: 145000 };
  const result = computeBearLine({ frn: s, bill, today: '2027-01-10' });
  assert.equal(result.status, 'ready');
  const stored = { issueKey: 'EBOOK-12', status: 'ready', bill, result, readAt: '2027-01-10T15:00:00Z', lineCents: result.lineCents, counted: true };

  // Up to the deadline nothing changes.
  assert.equal(ageBill(stored, s.usacDeadline, '2027-01-28'), stored);

  const late = ageBill(stored, s.usacDeadline, '2027-02-03');
  assert.equal(late.status, 'blocked');
  assert.equal(late.result.prefill, null);
  assert.ok(late.result.checks.some((c) => c.code === 'past-deadline' && c.message.includes('28 Jan 2027')));
  assert.equal(stored.status, 'ready', 'the stored record is not changed');
  // The same line read again on 3 Feb gives the same status and check.
  const reread = computeBearLine({ frn: s, bill, today: '2027-02-03' });
  assert.equal(reread.status, late.result.status);
  assert.deepEqual(reread.checks.map((c) => c.code), late.result.checks.map((c) => c.code));

  const panel = billView(late);
  assert.equal(panel.statusLabel, 'Blocked');
  assert.equal(panel.canMarkFiled, false);
  assert.equal(panel.canOverride, true);
  const portal = clientBillView(late);
  assert.equal(portal.state, 'check');
  assert.ok(portal.lines.join(' ').includes('Invoice deadline passed'));
  assert.ok(!billAnswer(late, { meta: null }).prefill, 'the MCP and Rovo answer carries no prefill');

  // An override note still lets a person file it, as on a fresh read.
  const override = { note: 'USAC granted the extension by Customer Service case.', by: 'acc-1', at: '2027-02-02T12:00:00Z' };
  const kept = ageBill({ ...stored, status: 'overridden', override, result: { ...result, status: 'overridden', override } }, s.usacDeadline, '2027-02-03');
  assert.equal(kept.status, 'overridden');
  assert.ok(kept.result.prefill);
  // Filed lines went in before the deadline and stay filed.
  const filed = { ...stored, status: 'filed', filed: { at: '2027-01-20T10:00:00Z' } };
  assert.equal(ageBill(filed, s.usacDeadline, '2027-02-03'), filed);
  // Stored totals still count the line; the lane rule above keeps it out of Invoice now.
  assert.equal(frnBillTotals({ 'EBOOK-12': stored }).readyLineCents, result.lineCents);
});

// The second sample FRN in TESTING.md and the video (Coupland ISD), for testers
// after 28 Jan 2027: the real fixture row, not a constructed one.
test('FRN 2599018125 gives a green $1,160.00 line until 25 Feb 2027', () => {
  const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));
  const s = toSnapshot(Object.values(FRNS).flat().find((r) => r.funding_request_number === '2599018125'));
  assert.equal(s.usacDeadline, '2027-02-25');
  assert.equal(s.extension, true);
  // $1,450.00 billed on 31 Mar 2026, inside the 30 Jun 2026 service window, paid in full.
  const bill = { frn: s.frn, billedDate: '2026-03-31', undiscountedCents: 145000, paidCents: 145000 };
  const result = computeBearLine({ frn: s, bill, today: '2027-02-03' });
  assert.equal(result.status, 'ready');
  assert.equal(result.lineCents, 116000); // 1,450.00 x 80%
  // With no line ready it waits on bills; with the line it is Invoice now up to the deadline.
  assert.equal(laneFor(s, { today: '2027-02-03' }).lane, 'waitingOnBills');
  for (const today of ['2027-01-29', '2027-02-03', '2027-02-12', '2027-02-25']) {
    assert.equal(laneFor(s, { today, readyLineCents: result.lineCents }).lane, 'invoiceNow', today);
  }
  assert.notEqual(laneFor(s, { today: '2027-02-26', readyLineCents: result.lineCents }).lane, 'invoiceNow');
});

test('the 15-day row says which route it is for', () => {
  // 28 Jan 2027 deadline: EPC until then, a Customer Service case until 12 Feb.
  const ask = deadlineLadder(frn(), '2027-01-05').find((r) => r.step === 'askExtension');
  assert.equal(ask.label, 'Last day to ask, by USAC Customer Service case');
  assert.equal(ask.ourDate, '2027-02-12');
  // Before the 15-day rule (deadlines before 18 Jun 2026) the old label stays.
  const old = deadlineLadder(frn({ usacDeadline: '2026-03-02' }), '2026-01-05').find((r) => r.step === 'askExtension');
  assert.equal(old.label, 'Last day to ask for the extension');
});

test('the at-risk date: empty means the next 31 March, and past dates up to 15 days back still work', () => {
  for (const today of JUDGING) {
    const before = defaultBefore(today);
    assert.equal(before, '2027-03-31');
    assert.equal(checkBefore(before, today), null);
    const a = atRiskAnswer([row()], { today, before, meta: null });
    assert.match(a.question, /still time to ask for the extension/);
    assert.equal(a.frnCount, today <= '2027-02-12' ? 1 : 0, today);
  }
  // On 3 Feb, "before the end of January" still answers (the window is open).
  assert.equal(checkBefore('2027-01-31', '2027-02-03'), null);
  assert.equal(atRiskAnswer([row()], { today: '2027-02-03', before: '2027-01-31', meta: null }).frnCount, 1);
  assert.match(checkBefore('2027-01-18', '2027-02-03').error, /Give a date from 19 Jan 2027 on/);
});

test('the Developers tab examples carry no fixed date and no demo-site key', () => {
  const src = readFileSync(new URL('../src/frontend/devTab.jsx', import.meta.url), 'utf8');
  const values = [...src.matchAll(/value: '([^']*)'/g)].map((m) => m[1]);
  for (const v of values) {
    assert.ok(!/^\d{4}-\d{2}-\d{2}$/.test(v), `no fixed date default (${v})`);
    assert.ok(!/^EBOOK-\d+$/.test(v), `no demo-site key default (${v})`);
  }
  assert.match(src, /getDevDefaults/);
});

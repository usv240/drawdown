// Unit tests for Drawdown's pure engines. Run: npm test (node --test).
// Fixtures are real USAC Open Data rows (see fixtures/README.md); a few cases
// are constructed to hit an exact boundary, and say so.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays, daysBetween, rollForward, federalHolidays, formatDate, isoDate } from '../src/lib/dates.js';
import { toCents, toBasisPoints, applyRate, formatCents, centsToDecimal } from '../src/lib/money.js';
import { toSnapshot, parseConsultants, consultantNameFor, diffSnapshots, remainingCents } from '../src/lib/snapshot.js';
import { computeInvoiceDeadline, computeForm486Deadline, deadlineLadder, nextAction, explainDifference, lastDayToAsk } from '../src/lib/deadlines.js';
import { computeBearLine, PREFILL_NOTICE } from '../src/lib/bear.js';
import { laneFor, atRisk, compareRows } from '../src/lib/lanes.js';
import { buildExtensionBatch } from '../src/lib/extension.js';

const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));
const LINES = JSON.parse(readFileSync(new URL('./fixtures/bear_lines.json', import.meta.url), 'utf8'));
const TODAY = '2026-12-08';

// A constructed FRN for boundary tests. Every field is set explicitly.
function frn(overrides = {}) {
  return {
    frn: '2599999999', fy: 2025, ben: '100', entity: 'Test ISD', service: 'Internal Connections', mode: 'BEAR',
    committedCents: 1000000, paidCents: 0, rateBp: 8000, serviceStart: '2025-07-01', sdd: '2026-09-30',
    fcdl: '2025-04-26', revisedFcdl: null, usacDeadline: '2027-01-28', extension: false,
    usac486Deadline: '2025-10-29', f486Status: 'Approved', consultants: [], ...overrides,
  };
}

// ---------------------------------------------------------------- dates
test('dates: ISO parsing and arithmetic', () => {
  assert.equal(isoDate('2025-07-01T00:00:00.000'), '2025-07-01');
  assert.equal(isoDate(''), null);
  assert.equal(isoDate('garbage'), null);
  assert.equal(addDays('2026-09-30', 120), '2027-01-28');
  assert.equal(daysBetween('2026-12-08', '2027-01-28'), 51);
  assert.equal(formatDate('2027-01-28'), '28 Jan 2027');
});

test('dates: observed federal holidays', () => {
  const h2026 = federalHolidays(2026);
  for (const d of ['2026-01-01', '2026-01-19', '2026-02-16', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-10-12', '2026-11-11', '2026-11-26', '2026-12-25']) {
    assert.ok(h2026.has(d), `${d} should be a 2026 federal holiday (observed)`);
  }
  // 4 July 2026 is a Saturday: observed Friday 3 July.
  assert.ok(!h2026.has('2026-07-04'));
});

test('dates: roll forward over weekends and holidays', () => {
  assert.equal(rollForward('2027-01-28'), '2027-01-28'); // Thursday
  assert.equal(rollForward('2027-01-30'), '2027-02-01'); // Saturday -> Monday
  assert.equal(rollForward('2025-11-11'), '2025-11-12'); // Veterans Day (Tuesday)
  assert.equal(rollForward('2026-12-25'), '2026-12-28'); // Christmas Friday -> Monday
  assert.equal(rollForward('2027-01-18'), '2027-01-19'); // MLK Day
});

// ---------------------------------------------------------------- money
test('money: exact cents from USAC strings', () => {
  assert.equal(toCents('30464.96'), 3046496);
  assert.equal(toCents('45'), 4500);
  assert.equal(toCents('0.5'), 50);
  assert.equal(toCents(undefined), 0);
  assert.equal(toCents('12.300'), 1230);
  assert.throws(() => toCents('12.345'));
  assert.throws(() => toCents('abc'));
  assert.equal(toBasisPoints('0.9'), 9000);
  assert.equal(toBasisPoints('85'), 8500);
  assert.equal(formatCents(117900248), '$1,179,002.48');
  assert.equal(formatCents(5), '$0.05');
  assert.equal(centsToDecimal(253875), '2538.75');
});

test('money: rate maths matches every real non-half-cent BEAR line', () => {
  for (const l of LINES.plain) {
    const r = applyRate(toCents(l.inv_tot_undiscounted_amt), toBasisPoints(l.discount_rate));
    assert.equal(r.isHalfCent, false);
    assert.equal(r.cents, toCents(l.requested_inv_line_amt), `${l.invoice_id}`);
  }
});

test('money: half cents are flagged and within one cent of USAC', () => {
  for (const l of LINES.halfCent) {
    const r = applyRate(toCents(l.inv_tot_undiscounted_amt), toBasisPoints(l.discount_rate));
    assert.equal(r.isHalfCent, true, l.invoice_id);
    assert.ok(Math.abs(r.cents - toCents(l.requested_inv_line_amt)) <= 1, l.invoice_id);
  }
  // Round half to even: 3201.97 x 50% = 1600.985 -> 1600.98; 3254.11 x 50% = 1627.055 -> 1627.06.
  assert.equal(applyRate(320197, 5000).cents, 160098);
  assert.equal(applyRate(325411, 5000).cents, 162706);
});

// ---------------------------------------------------------------- snapshot
test('snapshot: typed values from a real row, emails never kept', () => {
  const row = FRNS.camden.find((r) => r.funding_request_number === '2399041213');
  const s = toSnapshot(row);
  assert.equal(s.ben, '123321');
  // USAC's record: $772,485 committed, nothing paid out.
  assert.equal(Math.round(s.committedCents / 100), 772485);
  assert.equal(s.committedCents, toCents(row.funding_commitment_request));
  assert.equal(s.paidCents, 0);
  assert.equal(s.extension, true);
  const c = parseConsultants('{ESC Region 12 E-Rate Consulting|16062048|x@y.net},{Other|17011734}');
  assert.deepEqual(c.map((x) => x.crn), ['16062048', '17011734']);
  assert.ok(!JSON.stringify(c).includes('@'));
});

test('consultant name: the most common spelling for the typed number, never an email', () => {
  const rows = [
    { crn_data: '{ESC Region 12 E-Rate Consulting|16062048|a@esc12.net}' },
    { crn_data: '{ESC Region 12 E-Rate Consulting|16062048|b@esc12.net},{Other Firm|17011734|c@x.org}' },
    { crn_data: '{ESC 12 E-Rate|16062048|a@esc12.net}' },
    { crn_data: null },
  ];
  assert.equal(consultantNameFor(rows, '16062048'), 'ESC Region 12 E-Rate Consulting');
  assert.equal(consultantNameFor(rows, '17011734'), 'Other Firm');
  assert.equal(consultantNameFor(rows, '99999999'), '');
  assert.equal(consultantNameFor(rows, null), '');
  // The real ESC Region 12 rows in the fixtures carry the firm name.
  assert.equal(consultantNameFor(FRNS.esc12_fy2025, '16062048'), 'ESC Region 12 E-Rate Consulting');
});

test('snapshot: missing paid-out amount reads as zero', () => {
  const row = FRNS.esc12_fy2025.find((r) => r.total_authorized_disbursement === undefined);
  assert.ok(row, 'fixture has a row without total_authorized_disbursement');
  assert.equal(toSnapshot(row).paidCents, 0);
});

test('snapshot: diff lists only watched fields that changed', () => {
  const a = frn();
  const b = frn({ extension: true, usacDeadline: '2027-05-28', entity: 'Renamed' });
  assert.deepEqual(diffSnapshots(a, b).map((d) => d.field).sort(), ['extension', 'usacDeadline']);
  assert.deepEqual(diffSnapshots(null, b), []);
});

// ---------------------------------------------------------------- deadlines
test('deadlines: engine matches USAC on real ESC Region 12 FY2025 rows without a revised letter', () => {
  let compared = 0;
  for (const row of FRNS.esc12_fy2025) {
    const s = toSnapshot(row);
    if (s.revisedFcdl || !s.usacDeadline) continue;
    compared += 1;
    const ours = computeInvoiceDeadline(s);
    assert.equal(ours.date, s.usacDeadline, `FRN ${s.frn}`);
  }
  assert.ok(compared >= 8, `compared ${compared}`);
});

test('deadlines: rule named is the one that drives the date', () => {
  const late = computeInvoiceDeadline(frn({ sdd: '2026-06-30', fcdl: '2026-09-01' }));
  assert.equal(late.rule, 'a2');
  assert.equal(late.date, '2026-12-30');
  const svc = computeInvoiceDeadline(frn());
  assert.equal(svc.rule, 'a1');
  assert.equal(svc.date, '2027-01-28');
});

test('deadlines: extension adds 120 days after rolling', () => {
  const s = frn({ extension: true });
  assert.equal(computeInvoiceDeadline(s).date, '2027-05-28');
});

test('deadlines: Form 486 ladder only through FY2027', () => {
  assert.ok(deadlineLadder(frn({ fy: 2027 }), TODAY).some((r) => r.step === 'form486'));
  assert.ok(!deadlineLadder(frn({ fy: 2028 }), TODAY).some((r) => r.step === 'form486'));
  assert.equal(computeForm486Deadline(frn()), '2025-10-29');
});

test('deadlines: ladder has the unpublished extension date, 15 days after USAC deadline', () => {
  const ladder = deadlineLadder(frn(), TODAY);
  const ask = ladder.find((r) => r.step === 'askExtension');
  assert.equal(ask.ourDate, '2027-02-12');
  assert.equal(ask.usacDate, null);
  const inv = ladder.find((r) => r.step === 'invoice');
  assert.equal(inv.matches, true);
  assert.equal(inv.rule.cite, '47 CFR 54.514(a)(1)');
});

test('deadlines: before 18 Jun 2026 the extension had to be asked in advance', () => {
  assert.deepEqual(lastDayToAsk('2026-06-18'), { date: '2026-07-03', rule: 'b', windowAfter: true });
  assert.deepEqual(lastDayToAsk('2026-06-17'), { date: '2026-06-16', rule: 'bBefore', windowAfter: false });
  const old = frn({ usacDeadline: '2026-01-28', sdd: '2025-09-30', fcdl: '2025-04-26' });
  const ask = deadlineLadder(old, TODAY).find((r) => r.step === 'askExtension');
  assert.equal(ask.ourDate, '2026-01-27');
  assert.match(ask.rule.cite, /before 18 Jun 2026/);
  const l = laneFor(old, { today: TODAY });
  assert.equal(l.lane, 'waiverOnly');
  assert.match(l.reason, /had to be asked for before it/);
});

test('deadlines: USAC date wins, and a difference is explained', () => {
  const s = frn({ usacDeadline: '2027-03-01' });
  const inv = deadlineLadder(s, TODAY).find((r) => r.step === 'invoice');
  assert.equal(inv.usacDate, '2027-03-01');
  assert.equal(inv.matches, false);
  assert.match(inv.note, /USAC's date counts/);
  // A revised letter that explains USAC's date is named.
  const r = frn({ revisedFcdl: '2026-11-01', usacDeadline: '2027-03-01' });
  assert.match(explainDifference(r, computeInvoiceDeadline(r)), /revised decision letter/);
});

test('deadlines: next action and days left', () => {
  const n = nextAction(frn(), TODAY);
  assert.equal(n.step, 'invoice');
  assert.equal(n.daysLeft, 51);
  // Once the deadline passes, the next action is the last day to ask.
  const after = nextAction(frn(), '2027-02-01');
  assert.equal(after.step, 'askExtension');
});

test('deadlines: Camden FY2023 (real) is past its extended deadline', () => {
  for (const row of FRNS.camden) {
    const s = toSnapshot(row);
    const ladder = deadlineLadder(s, TODAY);
    assert.ok(ladder.find((r) => r.step === 'waiver'), s.frn);
    assert.equal(nextAction(s, TODAY), null);
  }
});

// ---------------------------------------------------------------- BEAR
const bill = (o = {}) => ({ frn: '2599999999', billedDate: '2026-08-01', periodStart: '2026-07-01', periodEnd: '2026-07-31', undiscountedCents: 253875, paidCents: 253875, ...o });

test('bear: discount at the FRN rate, ready, with the EPC prefill', () => {
  const r = computeBearLine({ frn: frn(), bill: bill(), today: TODAY });
  assert.equal(r.status, 'ready');
  assert.equal(r.lineCents, 203100); // 2538.75 x 80%
  assert.deepEqual(r.prefill, { frn: '2599999999', frnLineItem: 'Choose in EPC', customerBilledDate: '2026-08-01', undiscounted: '2538.75', discountBilledToUsac: '2031.00' });
  assert.equal(r.notice, PREFILL_NOTICE);
});

test('bear: capped at the remaining balance, excess shown', () => {
  const r = computeBearLine({ frn: frn({ committedCents: 300000, paidCents: 150000 }), bill: bill({ undiscountedCents: 250000, paidCents: 250000 }), preparedOtherCents: 100000, today: TODAY });
  assert.equal(r.remainingBeforeCents, 50000);
  assert.equal(r.lineCents, 50000);
  assert.equal(r.excessCents, 150000);
  assert.ok(r.checks.some((c) => c.code === 'capped'));
  assert.equal(r.status, 'ready');
});

test('bear: red checks block the prefill', () => {
  const cases = [
    [{ frn: frn({ mode: 'SPI' }), bill: bill() }, 'spi'],
    [{ frn: frn(), bill: bill({ billedDate: '2026-12-31' }) }, 'future'],
    [{ frn: frn({ sdd: '2026-06-30' }), bill: bill({ billedDate: '2026-08-01' }) }, 'after-sdd'],
    [{ frn: frn({ usacDeadline: '2026-11-30' }), bill: bill() }, 'past-deadline'],
    [{ frn: null, bill: bill() }, 'not-in-book'],
    [{ frn: frn({ paidCents: 1000000 }), bill: bill() }, 'no-balance'],
  ];
  for (const [input, code] of cases) {
    const r = computeBearLine({ ...input, today: TODAY });
    assert.equal(r.status, 'blocked', code);
    assert.equal(r.prefill, null, code);
    assert.ok(r.checks.some((c) => c.code === code && c.level === 'red'), code);
  }
});

test('bear: amber checks keep the line', () => {
  const r = computeBearLine({
    frn: frn(),
    bill: bill({ billedDate: '2025-06-15', paidCents: 100000 }),
    publishedLines: [{ invoiceId: 'BEAR202500001', billedDate: '2025-06-15', undiscountedCents: 253875, requestedCents: 203100, approvedCents: 203100 }],
    today: TODAY,
  });
  assert.equal(r.status, 'ready');
  const codes = r.checks.map((c) => c.code).sort();
  assert.deepEqual(codes, ['already-on-record', 'before-fy', 'not-paid-in-full']);
  assert.match(r.checks.find((c) => c.code === 'already-on-record').message, /may already be invoiced/);
});

test('bear: half-cent line carries a note', () => {
  const r = computeBearLine({ frn: frn({ rateBp: 5000, committedCents: 10000000 }), bill: bill({ undiscountedCents: 320197, paidCents: 320197 }), today: TODAY });
  assert.equal(r.lineCents, 160098);
  assert.ok(r.checks.some((c) => c.code === 'half-cent'));
});

// ---------------------------------------------------------------- lanes
test('lanes: boundaries around the deadline (constructed)', () => {
  const s = frn(); // deadline 2027-01-28, nothing paid, no extension
  const lane = (today, o) => laneFor(s, { today, ...o }).lane;
  assert.equal(lane('2026-11-28'), 'waitingOnBills'); // 61 days out
  assert.equal(lane('2026-11-29'), 'askExtension'); // 60 days out
  assert.equal(lane('2027-01-28'), 'askExtension'); // deadline day
  const late = laneFor(s, { today: '2027-02-12' });
  assert.equal(late.lane, 'askExtension'); // day 15 after
  assert.equal(late.route, 'customerServiceCase');
  assert.equal(lane('2027-02-13'), 'waiverOnly'); // day 16 after
  assert.equal(lane('2026-12-08', { readyLineCents: 100 }), 'invoiceNow');
});

test('lanes: partly paid, fully paid and extended FRNs', () => {
  assert.equal(laneFor(frn({ paidCents: 400000 }), { today: '2027-01-20' }).lane, 'waitingOnBills');
  assert.equal(laneFor(frn({ paidCents: 400000 }), { today: '2027-03-01' }).lane, 'closed');
  assert.equal(laneFor(frn({ paidCents: 1000000 }), { today: TODAY }).lane, 'closed');
  const ext = frn({ extension: true, usacDeadline: '2027-05-28' });
  assert.equal(laneFor(ext, { today: '2027-05-01' }).lane, 'waitingOnBills');
  assert.equal(laneFor(ext, { today: '2027-05-29' }).lane, 'waiverOnly');
  assert.ok(laneFor(frn({ mode: 'SPI' }), { today: TODAY }).tags.includes('provider invoices'));
});

test('lanes: at-risk total and sort order', () => {
  const rows = [
    { frn: '1', ben: 'A', paidCents: 0, extension: false, deadline: '2027-01-28', committedCents: 1000, remainingCents: 1000 },
    { frn: '2', ben: 'A', paidCents: 0, extension: false, deadline: '2027-01-28', committedCents: 5000, remainingCents: 5000 },
    { frn: '3', ben: 'B', paidCents: 0, extension: true, deadline: '2027-01-28', committedCents: 9000, remainingCents: 9000 },
    { frn: '4', ben: 'C', paidCents: 10, extension: false, deadline: '2027-01-15', committedCents: 9000, remainingCents: 8990 },
    { frn: '5', ben: 'D', paidCents: 0, extension: false, deadline: '2027-04-15', committedCents: 9000, remainingCents: 9000 },
  ];
  const r = atRisk(rows, { today: TODAY, before: '2027-03-31' });
  assert.deepEqual([r.frnCount, r.entityCount, r.committedCents], [2, 1, 6000]);
  assert.deepEqual([...rows].sort(compareRows).map((x) => x.frn), ['4', '3', '2', '1', '5']);
});

// ---------------------------------------------------------------- extension batch
test('extension batch: EPC list across clients, case draft for late ones', () => {
  const items = [
    { frn: '2599000003', ben: '200', entity: 'Beta ISD', fy: 2025, deadline: '2027-01-28', committedCents: 1000, lane: 'askExtension', route: 'epcExtensionRequest', lastAsk: '2027-02-12' },
    { frn: '2599000001', ben: '100', entity: 'Alpha ISD', fy: 2025, deadline: '2027-01-28', committedCents: 2000, lane: 'askExtension', route: 'epcExtensionRequest', lastAsk: '2027-02-12' },
    { frn: '2599000002', ben: '100', entity: 'Alpha ISD', fy: 2025, deadline: '2026-12-01', committedCents: 3000, lane: 'askExtension', route: 'customerServiceCase', lastAsk: '2026-12-16' },
    { frn: '2599000004', ben: '300', entity: 'Gamma ISD', fy: 2025, deadline: '2027-01-28', committedCents: 3000, lane: 'waitingOnBills' },
  ];
  const b = buildExtensionBatch(items, { consultantName: 'Example Consulting', crn: '16000000' });
  assert.equal(b.epc.frnList, '2599000001, 2599000003');
  assert.equal(b.epc.clientCount, 2);
  assert.equal(b.epc.committed, '$30.00');
  assert.equal(b.customerServiceCase.frnCount, 1);
  assert.match(b.customerServiceCase.draft, /FRN 2599000002/);
  assert.match(b.customerServiceCase.draft, /16 Dec 2026/);
  assert.ok(!b.customerServiceCase.draft.includes('2599000004'));
});

test('remaining balance subtracts prepared lines', () => {
  assert.equal(remainingCents(frn({ paidCents: 20000 }), 30000), 950000);
});

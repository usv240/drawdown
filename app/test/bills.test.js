// Tests for Paid bills: form answers to an invoice line, the replay of a real
// FY2025 BEAR invoice, prepared-money totals, duplicates, overrides, and the
// panel's view. The replay rows are real USAC records (fixtures/replay.json).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSnapshot } from '../src/lib/snapshot.js';
import { computeBearLine, sameAsPublished } from '../src/lib/bear.js';
import { parseFormAnswers, publishedFromRows, countsAsPrepared, frnBillTotals, findDuplicate, billView, billCommentText, epcDate, clientBillView } from '../src/lib/billView.js';
import { BILL_QUESTIONS } from '../src/lib/billsForm.js';
import { toCents, applyRate, toBasisPoints } from '../src/lib/money.js';

const REPLAY = JSON.parse(readFileSync(new URL('./fixtures/replay.json', import.meta.url), 'utf8'));
const TODAY = '2026-12-08';

// A Forms "full form" as the Forms API returns it: the design with each
// question's key, and the answers by question id.
function form(answers) {
  const ids = Object.fromEntries(Object.entries(BILL_QUESTIONS).map(([id, q]) => [q.questionKey, id]));
  const out = {};
  for (const [key, a] of Object.entries(answers)) out[ids[key]] = a;
  return { design: { questions: BILL_QUESTIONS }, state: { answers: out } };
}

// The district's answers for the bill behind USAC's published line.
function replayForm(line) {
  const amount = line.inv_tot_undiscounted_amt;
  return form({
    frn: { text: line.funding_request_number },
    billed_date: { date: line.customer_billed_dt.slice(0, 10) },
    undiscounted: { text: amount },
    paid: { text: amount },
  });
}

test('replay: the real FY2025 invoice BEAR202612354 gives the line USAC approved, flagged as already on record', () => {
  const snap = toSnapshot(REPLAY.frn[0]);
  const published = publishedFromRows(REPLAY.lines.filter((l) => l.invoice_type === 'Applicant'));
  for (const line of REPLAY.lines.filter((l) => l.invoice_id === 'BEAR202612354')) {
    const { bill, problems } = parseFormAnswers(replayForm(line));
    assert.deepEqual(problems, []);
    const r = computeBearLine({ frn: snap, bill, publishedLines: published, today: TODAY });
    assert.equal(r.status, 'ready');
    assert.equal(r.lineCents, toCents(line.approved_inv_line_amt), 'line equals USAC approved amount');
    assert.equal(r.prefill.discountBilledToUsac, line.approved_inv_line_amt);
    const onRecord = r.checks.find((c) => c.code === 'already-on-record');
    assert.ok(onRecord, 'flagged as already on record');
    assert.equal(onRecord.invoiceId, 'BEAR202612354');
    assert.equal(onRecord.sameAmount, true);
    assert.ok(sameAsPublished(r));
    // Not counted as prepared money: USAC has already paid these dollars.
    assert.equal(countsAsPrepared({ status: r.status, result: r }), false);
    assert.deepEqual(r.checks.filter((c) => c.level === 'red'), []);
  }
});

test('replay: every ESC Region 12 FY2025 BEAR line on USAC record, to the cent', () => {
  // 122 real lines on 85 invoices (fixtures/esc12_fy2025_bear_lines.json).
  // The engine's discount must equal what the district requested on every
  // line, and USAC's approved amount on every line USAC did not cut.
  const { lines } = JSON.parse(readFileSync(new URL('./fixtures/esc12_fy2025_bear_lines.json', import.meta.url), 'utf8'));
  assert.equal(lines.length, 122);
  let uncut = 0;
  for (const l of lines) {
    const { cents } = applyRate(toCents(l.inv_tot_undiscounted_amt), toBasisPoints(l.discount_rate));
    assert.equal(cents, toCents(l.requested_inv_line_amt), `${l.invoice_id} line ${l.inv_line_num}`);
    if (l.requested_inv_line_amt === l.approved_inv_line_amt) {
      uncut += 1;
      assert.equal(cents, toCents(l.approved_inv_line_amt));
    }
  }
  assert.equal(uncut, 116);
});

test('replay: a second request for the same bill is flagged and not counted twice', () => {
  // The district sends the Hubbard bill again as a new request.
  const snap = toSnapshot(REPLAY.frn[0]);
  const line = REPLAY.lines[0];
  const { bill } = parseFormAnswers(replayForm(line));
  const first = computeBearLine({ frn: snap, bill, publishedLines: publishedFromRows(REPLAY.lines), today: TODAY });
  const bills = { 'EBOOK-1186': { billedDate: bill.billedDate, undiscountedCents: bill.undiscountedCents, lineCents: first.lineCents, status: first.status, counted: false } };
  const dupOf = findDuplicate('EBOOK-1187', bill, bills);
  assert.equal(dupOf, 'EBOOK-1186');
  const v = billView({ issueKey: 'EBOOK-1187', status: first.status, bill, result: first, duplicateOf: dupOf, counted: false });
  const titles = v.checks.map((c) => c.title);
  assert.deepEqual(titles, ['USAC already has a line', 'Same bill sent twice']);
  assert.equal(countsAsPrepared({ status: first.status, result: first, duplicateOf: dupOf }), false);
});

test('replay FRN: red and amber checks on the real Hubbard FRN, at their boundaries', () => {
  // FRN 2599004987: BEAR, FY2025, service delivery deadline 30 Jun 2026,
  // USAC invoice deadline 25 Feb 2027 (extended), 90%.
  const snap = toSnapshot(REPLAY.frn[0]);
  const run = (o, today = TODAY) => computeBearLine({ frn: snap, bill: { frn: snap.frn, billedDate: '2025-08-01', undiscountedCents: 100000, paidCents: 100000, ...o }, today });
  const codes = (r) => r.checks.map((c) => `${c.level}:${c.code}`).sort();
  // Billed on the service delivery deadline itself: fine. The day after: red.
  assert.deepEqual(codes(run({ billedDate: '2026-06-30' })), []);
  assert.deepEqual(codes(run({ billedDate: '2026-07-01' })), ['red:after-sdd']);
  // On USAC's deadline day the line can still be filed; the day after it cannot.
  assert.equal(run({}, '2027-02-25').status, 'ready');
  assert.deepEqual(codes(run({}, '2027-02-26')), ['red:past-deadline']);
  // A billed date later than today.
  assert.deepEqual(codes(run({ billedDate: '2026-12-09' })), ['red:after-sdd', 'red:future']);
  // Before the funding year starts on 1 Jul 2025: amber, the line stays in.
  const early = run({ billedDate: '2025-06-30' });
  assert.deepEqual(codes(early), ['amber:before-fy']);
  assert.equal(early.status, 'ready');
  // Paid less than the bill: amber.
  assert.deepEqual(codes(run({ paidCents: 99999 })), ['amber:not-paid-in-full']);
  // More than is left on the FRN ($14,103.33): capped, excess shown.
  const big = run({ undiscountedCents: 2000000, paidCents: 2000000 });
  assert.equal(big.lineCents, 1410333);
  assert.equal(big.excessCents, 1800000 - 1410333);
  // The same FRN as SPI: red, the provider invoices.
  assert.deepEqual(codes(computeBearLine({ frn: { ...snap, mode: 'SPI' }, bill: { frn: snap.frn, billedDate: '2025-08-01', undiscountedCents: 100000, paidCents: 100000 }, today: TODAY })), ['red:spi']);
});

test('replay: the panel shows the EPC fields in EPC order', () => {
  const snap = toSnapshot(REPLAY.frn[0]);
  const line = REPLAY.lines[0];
  const { bill } = parseFormAnswers(replayForm(line));
  const result = computeBearLine({ frn: snap, bill, publishedLines: publishedFromRows(REPLAY.lines), today: TODAY });
  const v = billView({ issueKey: 'EBOOK-2000', status: result.status, bill, result, counted: false, published: { count: 1, readOn: TODAY }, readAt: `${TODAY}T10:00:00Z` }, { frnKey: 'EBOOK-900', entity: snap.entity });
  assert.equal(v.headline, '$13,099.17');
  assert.equal(v.rate, '90%');
  assert.deepEqual(v.prefill.map((f) => [f.label, f.value]), [
    ['FRN', '2599004987'],
    ['FRN line item', 'Choose in EPC'],
    ['Customer bill date', '07/01/2025'],
    ['Total undiscounted amount', '14554.63'],
    ['Discount amount billed to USAC', '13099.17'],
  ]);
  // USAC already has this very bill: the panel says so and offers no "Mark filed".
  assert.equal(v.statusLabel, 'Already on USAC record');
  assert.equal(v.onRecordInvoice, 'BEAR202612354');
  assert.match(v.headlineText, /^Already requested on USAC invoice BEAR202612354/);
  assert.equal(v.canMarkFiled, false);
  assert.equal(v.canOverride, false);
  assert.match(v.published, /^1 BEAR line published by USAC for this FRN/);
  assert.match(v.countedText, /^Not counted/);
});

test('form answers: bad FRN and amounts are reported, never guessed', () => {
  const { problems } = parseFormAnswers(form({ frn: { text: '25990049' }, billed_date: { date: '' }, undiscounted: { text: '12.345' }, paid: { text: 'all of it' } }));
  assert.equal(problems.length, 4);
  assert.match(problems.join(' '), /10-digit/);
  assert.match(problems.join(' '), /"12.345" is not an amount/);
  const ok = parseFormAnswers(form({ frn: { text: ' 2599004987 ' }, billed_date: { date: '2025-07-01' }, undiscounted: { text: '$14,554.63' }, paid: { text: '14554.63' } }));
  assert.deepEqual(ok.problems, []);
  assert.equal(ok.bill.undiscountedCents, 1455463);
  assert.equal(epcDate('2025-07-01'), '07/01/2025');
});

test('prepared money: only counted lines, and filed lines leave the ready total', () => {
  const t = frnBillTotals({
    'EBOOK-1': { counted: true, status: 'ready', lineCents: 1000 },
    'EBOOK-2': { counted: true, status: 'filed', lineCents: 500 },
    'EBOOK-3': { counted: true, status: 'overridden', lineCents: 200 },
    'EBOOK-4': { counted: false, status: 'ready', lineCents: 9999 },
  });
  assert.deepEqual(t, { preparedCents: 1700, readyLineCents: 1200 });
});

test('duplicate request: same FRN, date and amount is found and not counted', () => {
  const bills = { 'EBOOK-1': { billedDate: '2025-07-01', undiscountedCents: 1455463 } };
  assert.equal(findDuplicate('EBOOK-2', { billedDate: '2025-07-01', undiscountedCents: 1455463 }, bills), 'EBOOK-1');
  assert.equal(findDuplicate('EBOOK-1', { billedDate: '2025-07-01', undiscountedCents: 1455463 }, bills), null);
  assert.equal(findDuplicate('EBOOK-2', { billedDate: '2025-08-01', undiscountedCents: 1455463 }, bills), null);
  const snap = toSnapshot(REPLAY.frn[0]);
  const result = computeBearLine({ frn: snap, bill: { frn: snap.frn, billedDate: '2026-01-01', undiscountedCents: 100000, paidCents: 100000 }, today: TODAY });
  assert.equal(countsAsPrepared({ status: 'ready', result, duplicateOf: 'EBOOK-1' }), false);
  assert.equal(countsAsPrepared({ status: 'ready', result }), true);
});

test('override: a red check with a note lets the line through, kept with the note', () => {
  const snap = { ...toSnapshot(REPLAY.frn[0]), mode: 'SPI' };
  const bill = { frn: snap.frn, billedDate: '2026-01-01', undiscountedCents: 100000, paidCents: 100000 };
  const blocked = computeBearLine({ frn: snap, bill, today: TODAY });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.prefill, null);
  const v = billView({ issueKey: 'EBOOK-3', status: 'blocked', bill, result: blocked });
  assert.equal(v.canOverride, true);
  assert.equal(v.prefill, null);
  const override = { note: 'USAC moved this FRN to BEAR; the letter is attached.', by: 'acc-1', byName: 'A. Person', at: '2026-12-08T12:00:00Z' };
  const r = computeBearLine({ frn: snap, bill, today: TODAY, override });
  assert.equal(r.status, 'overridden');
  assert.equal(r.prefill.discountBilledToUsac, '900.00');
  assert.deepEqual(r.override, override);
  // No FRN in the book means no rate: an override cannot make a line.
  assert.equal(computeBearLine({ frn: null, bill, today: TODAY, override }).status, 'blocked');
});

test('comment text is plain and says a person files', () => {
  const snap = toSnapshot(REPLAY.frn[0]);
  const { bill } = parseFormAnswers(replayForm(REPLAY.lines[0]));
  const result = computeBearLine({ frn: snap, bill, publishedLines: publishedFromRows(REPLAY.lines), today: TODAY });
  const text = billCommentText({ status: result.status, bill, result });
  assert.equal(text, 'Drawdown prepared this invoice line. FRN 2599004987, billed 1 Jul 2025: $14,554.63 undiscounted at 90% gives a line of $13,099.17. USAC already has this bill on invoice BEAR202612354 (same date and amount), so it is not counted again. Check EPC before filing it a second time. A person files it in EPC.');
  assert.ok(!text.includes('—'));
  assert.match(billCommentText({ status: 'unreadable', problems: ['Customer billed date is empty.'] }), /could not read this bill/);
});

test('portal view: the client sees its state and amount, never internal notes', () => {
  const snap = toSnapshot(REPLAY.frn[0]);
  const bill = { frn: snap.frn, billedDate: '2026-01-01', undiscountedCents: 100000, paidCents: 100000 };
  const ready = computeBearLine({ frn: snap, bill, today: TODAY });
  const v = clientBillView({ status: 'ready', bill, result: ready });
  assert.equal(v.state, 'done');
  assert.equal(v.title, 'Ready for your consultant to file');
  assert.ok(v.lines.some((l) => l.includes('$900.00')), 'the 90% share of $1,000.00');
  assert.ok(v.lines[0].startsWith(`FRN ${snap.frn}, billed 1 Jan 2026`));

  const filed = clientBillView({ status: 'filed', bill, result: ready, filed: { byName: 'A. Person', at: '2026-12-09T15:00:00Z' } });
  assert.equal(filed.title, 'Filed with USAC');
  assert.ok(filed.lines.join(' ').includes('on 9 Dec 2026'));
  assert.ok(!JSON.stringify(filed).includes('A. Person'), 'the filer stays inside');

  const override = { note: 'Internal reason the client should not read', byName: 'A. Person', at: '2026-12-08T12:00:00Z' };
  const spi = computeBearLine({ frn: { ...snap, mode: 'SPI' }, bill, today: TODAY, override });
  const o = clientBillView({ status: 'overridden', bill, result: spi, override });
  assert.ok(!JSON.stringify(o).includes('Internal reason'));

  const blocked = computeBearLine({ frn: null, bill, today: TODAY });
  const b = clientBillView({ status: 'blocked', bill, result: blocked });
  assert.equal(b.state, 'check');
  assert.ok(b.lines.some((l) => l.includes('FRN not in this book')));

  assert.equal(clientBillView({ status: 'unreadable', problems: ['Amount paid is empty.'] }).lines[0], 'Amount paid is empty.');
  assert.equal(clientBillView(null).state, 'reading');
  for (const view of [v, filed, o, b]) assert.ok(!JSON.stringify(view).includes('\u2014'));
});

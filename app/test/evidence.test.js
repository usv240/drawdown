// Tests for the Evidence tab's deadline check, on real USAC fixture rows and
// on hand-made rows for each reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSnapshot } from '../src/lib/snapshot.js';
import { bookDeadlineCheck, differenceReason, rate, REASONS, MEASURED } from '../src/lib/evidence.js';
import { computeInvoiceDeadline } from '../src/lib/deadlines.js';

const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));
const SNAPS = Object.values(FRNS).flat().map(toSnapshot);

test('the check counts every FRN once: matched plus differences equals checked', () => {
  const c = bookDeadlineCheck(SNAPS);
  assert.ok(c.invoice.checked > 0);
  assert.equal(c.invoice.checked + c.invoice.skipped, SNAPS.length);
  assert.equal(c.invoice.matched + c.differences.length, c.invoice.checked);
  const reasons = Object.values(c.byReason).reduce((a, b) => a + b, 0);
  assert.equal(reasons, c.differences.length);
});

test('a match is our date equal to USAC\'s published date, to the day', () => {
  for (const s of SNAPS.filter((x) => x.usacDeadline && x.sdd)) {
    const c = bookDeadlineCheck([s]);
    const ours = computeInvoiceDeadline(s);
    assert.equal(c.invoice.matched, ours.date === s.usacDeadline ? 1 : 0);
  }
});

const base = { frn: '2599000001', ben: '1', entity: 'Sample', fy: 2025, sdd: '2026-06-30', fcdl: '2025-06-01', revisedFcdl: null, extension: false };

test('a revised decision letter that gives USAC\'s date is named as the reason', () => {
  const s = { ...base, revisedFcdl: '2026-09-01', usacDeadline: '2026-12-30' };
  assert.equal(differenceReason(s, computeInvoiceDeadline(s)), 'revised');
});

test('a difference with no published cause says so, and points to EPC', () => {
  const s = { ...base, usacDeadline: '2027-03-01' };
  assert.equal(differenceReason(s, computeInvoiceDeadline(s)), 'notPublished');
  assert.match(REASONS.notPublished.text, /EPC/);
});

test('an extension USAC has not applied to its date yet is named, not guessed', () => {
  const s = { ...base, extension: true, usacDeadline: '2026-10-28' };
  assert.equal(differenceReason(s, computeInvoiceDeadline(s)), 'extensionPending');
});

test('differences are listed largest gap first, with the gap in days', () => {
  const a = { ...base, frn: '2599000002', usacDeadline: '2026-10-20' };
  const b = { ...base, frn: '2599000003', usacDeadline: '2027-06-01' };
  const c = bookDeadlineCheck([a, b]);
  assert.equal(c.differences[0].frn, '2599000003');
  assert.ok(c.differences[0].days > 0);
  assert.ok(c.differences[1].days < 0);
});

test('the rate is never rounded up', () => {
  assert.equal(rate(193224, 208557), '92.6%');
  assert.equal(rate(999, 1000), '99.9%');
  assert.equal(rate(9999, 10000), '99.9%');
  assert.equal(rate(0, 0), null);
});

test('the measured table carries the published figures with a method each', () => {
  const text = MEASURED.map((m) => m.result).join(' ');
  for (const fig of ['193,224 of 208,557', '51,902 of 52,608', '201,780 of 207,637', '41,371 of 41,565', '249 of the 350']) assert.ok(text.includes(fig), fig);
  for (const m of MEASURED) assert.ok(m.method.length > 30, m.what);
});

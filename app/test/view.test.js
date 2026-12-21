// Tests for what the screens show: lane totals, the finding, rows, filters,
// the FRN panel, and the "i" registry. Rows are real USAC fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { toSnapshot } from '../src/lib/snapshot.js';
import { laneFor } from '../src/lib/lanes.js';
import { laneTotals, bookFinding, viewRow, filterOptions, applyFilters, viewRun, frnView, daysText, withFreshDays } from '../src/lib/bookView.js';
import { INFO } from '../src/lib/info.js';

const FRNS = JSON.parse(readFileSync(new URL('./fixtures/frns.json', import.meta.url), 'utf8'));
const TODAY = '2026-12-08';

// Index rows as sync.js writes them.
function indexRows(rows) {
  return rows.map(toSnapshot).map((s) => {
    const lane = laneFor(s, { today: TODAY });
    return {
      frn: s.frn, ben: s.ben, entity: s.entity, fy: s.fy, service: s.service, mode: s.mode, provider: s.provider,
      committedCents: s.committedCents, paidCents: s.paidCents, preparedCents: 0, remainingCents: lane.remainingCents,
      deadline: s.usacDeadline, extension: s.extension, lane: lane.lane, route: lane.route || null, lastAsk: lane.lastAsk || null,
      reason: lane.reason, tags: lane.tags, daysLeft: lane.daysLeft, next: null, issueKey: null, assignee: null,
    };
  });
}

const ROWS = indexRows(Object.values(FRNS).flat());

test('lane totals add up to the whole book, to the cent', () => {
  const t = laneTotals(ROWS);
  const count = Object.values(t).reduce((s, l) => s + l.count, 0);
  const cents = Object.values(t).reduce((s, l) => s + l.remainingCents, 0);
  assert.equal(count, ROWS.filter((r) => t[r.lane]).length);
  assert.equal(cents, ROWS.filter((r) => t[r.lane]).reduce((s, r) => s + r.remainingCents, 0));
  assert.match(t.waitingOnBills.remaining, /^\$[\d,]+\.\d\d$/);
});

test('the finding is the Ask for extension lane, counted from its rows', () => {
  const rows = [
    { lane: 'askExtension', ben: '1', remainingCents: 100050, deadline: '2027-01-28', daysLeft: 51, lastAsk: '2027-02-12', route: 'epcExtensionRequest' },
    { lane: 'askExtension', ben: '1', remainingCents: 50, deadline: '2027-01-15', daysLeft: 38, lastAsk: '2027-01-30', route: 'epcExtensionRequest' },
    { lane: 'askExtension', ben: '2', remainingCents: 999900, deadline: '2026-12-01', daysLeft: -7, lastAsk: '2026-12-16', route: 'customerServiceCase' },
    { lane: 'waitingOnBills', ben: '3', remainingCents: 5, deadline: '2027-06-01', daysLeft: 175 },
  ];
  const f = bookFinding(rows, { windowDays: 60, today: '2026-12-08' });
  assert.equal(f.count, 3);
  assert.equal(f.entities, 2);
  assert.equal(f.remaining, '$11,000.00');
  assert.equal(f.earliest, '1 Dec 2026');
  assert.equal(f.pastCount, 1);
  assert.equal(f.askBy, '16 Dec 2026');
  assert.equal(f.title, 'Ask for extensions on $11,000.00 by 16 Dec 2026');
  assert.equal(f.sentence, '3 funding requests for 2 clients have nothing paid out, no extension asked, and an invoice deadline within 60 days or just passed. The first deadline is 1 Dec 2026.');
  assert.equal(bookFinding(rows.filter((r) => r.lane !== 'askExtension')), null);
  // An EPC request closes on the deadline, not 15 days after it.
  assert.equal(bookFinding(rows, { today: '2026-12-20' }).askBy, '15 Jan 2027');
});

test('a row prints dates, days and money from the engines', () => {
  const r = viewRow({ frn: '2599000001', entity: 'Liberty  Indep School District', ben: '141350', fy: 2025, committedCents: 1000000, paidCents: 250000, remainingCents: 750000, deadline: '2027-01-28', daysLeft: 51, lane: 'waitingOnBills' });
  assert.equal(r.entity, 'Liberty Indep School District');
  assert.equal(r.deadline, '28 Jan 2027');
  assert.equal(r.daysText, 'in 51 days');
  assert.equal(r.remaining, '$7,500.00');
  assert.equal(r.paidPct, 25);
  assert.equal(daysText(-3), '3 days ago');
  assert.equal(daysText(0), 'today');
});

test('filters: client, year, owner and FRN or name search', () => {
  const rows = ROWS.map(viewRow);
  const opts = filterOptions(ROWS);
  assert.ok(opts.clients.length >= 1 && opts.years.length >= 1);
  const ben = opts.clients[0].value;
  assert.ok(applyFilters(rows, { ben }).every((r) => r.ben === ben));
  assert.ok(applyFilters(rows, { fy: '2025' }).every((r) => r.fy === 2025));
  assert.equal(applyFilters(rows, { owner: 'unassigned' }).length, rows.length);
  const frn = rows[0].frn;
  assert.ok(applyFilters(rows, { text: frn.slice(0, 6) }).some((r) => r.frn === frn));
  assert.ok(applyFilters(rows, { text: rows[0].entity.slice(0, 5).toLowerCase() }).length >= 1);
});

test('next step names the action and its date', () => {
  assert.equal(viewRow({ lane: 'askExtension', route: 'epcExtensionRequest', lastAsk: '2027-02-12' }).step, 'Ask in EPC by 12 Feb 2027');
  // EPC takes the request only up to the deadline; the 15 days after are the case route.
  assert.equal(viewRow({ lane: 'askExtension', route: 'epcExtensionRequest', deadline: '2027-01-28', lastAsk: '2027-02-12' }).step, 'Ask in EPC by 28 Jan 2027');
  assert.equal(viewRow({ lane: 'askExtension', route: 'customerServiceCase', lastAsk: '2026-12-16' }).step, 'Open a USAC Customer Service case by 16 Dec 2026');
  assert.equal(viewRow({ lane: 'waiverOnly' }).step, 'Only an FCC waiver can help');
});

test('FRN panel: a closed FRN shows passed steps quietly and no "if granted" step', () => {
  const s = { frn: '2499019555', fy: 2024, ben: '141350', entity: 'Liberty', service: 'Internal Connections', mode: 'SPI', committedCents: 19805037, paidCents: 10255250, rateBp: 8500, serviceStart: '2024-07-01', sdd: '2025-09-30', fcdl: '2024-06-01', usacDeadline: '2026-01-28', extension: false, f486Status: 'Approved', usac486Deadline: '2024-10-29' };
  const v = frnView({ snap: s }, { today: '2026-12-08' });
  assert.ok(!v.ladder.some((x) => x.step === 'extended'));
  assert.equal(v.oldRule, 'Deadline before 18 Jun 2026: extensions had to be asked in advance.');
  assert.equal(frnView({ snap: { ...s, usacDeadline: '2027-01-28' } }, { today: '2026-12-08' }).oldRule, null);
  for (const x of v.ladder.filter((y) => y.status === 'passed')) assert.deepEqual([x.daysText, x.urgency], ['passed', 'default']);
});

test('a run in progress shows its phase and progress', () => {
  const v = viewRun({ id: 'r1', state: 'continuing', phase: 'create', counts: { toCreate: 1185, toUpdate: 0 }, created: 600 });
  assert.equal(v.active, true);
  assert.equal(v.phaseText, 'Creating work items: 600 of 1,185');
  assert.ok(v.progress > 0.5 && v.progress < 0.6);
  assert.equal(viewRun({ id: 'r2', state: 'done', phase: 'done' }).progress, 1);
});

test('FRN panel: ladder with USAC date beside ours, and amounts that add up', () => {
  const s = toSnapshot(FRNS.esc12_fy2025[0]);
  const v = frnView({ snap: s, preparedCents: 0 }, { today: TODAY, windowDays: 60, syncedOn: TODAY });
  const inv = v.ladder.find((x) => x.step === 'invoice');
  assert.equal(inv.who, 'USAC');
  assert.match(inv.line, /^USAC's date · our calculation (agrees|gives)/);
  assert.ok(inv.cite.startsWith('47 CFR 54.514'));
  assert.equal(v.amounts.length, 4);
  assert.equal(v.source, 'USAC Open Data FRN Status, read 8 Dec 2026');
  assert.match(v.usacUrl, /funding_request_number=\d{10}$/);
});

test('every "i" key used by a screen has an entry, and no copy has an em dash', () => {
  const dir = new URL('../src/frontend/', import.meta.url);
  const used = new Set();
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8');
    for (const m of src.matchAll(/\bk="([\w.]+)"/g)) used.add(m[1]);
    for (const m of src.matchAll(/infoKey:\s*'([\w.]+)'/g)) used.add(m[1]);
    assert.ok(!src.includes('—'), `${f} has an em dash`);
  }
  assert.ok(used.size > 10, 'screens use the registry');
  for (const k of used) assert.ok(INFO[k], `no "i" text for ${k}`);
  for (const [k, v] of Object.entries(INFO)) assert.ok(!v.includes('—'), `INFO.${k} has an em dash`);
});

test('book day counts are recounted from today, so they match the issue panel', () => {
  // Synced on 20 Dec 2026 (39 days to 28 Jan 2027), read on 21 Dec 2026.
  const stored = [{ frn: '2599035050', deadline: '2027-01-28', daysLeft: 39, next: { label: 'Invoice deadline', date: '2027-01-28', daysLeft: 39 } },
    { frn: '1', deadline: null, daysLeft: null, next: null }];
  const [row, empty] = withFreshDays(stored, '2026-12-21').map(viewRow);
  assert.equal(row.daysText, 'in 38 days');
  assert.equal(row.next.daysText, 'in 38 days');
  assert.equal(empty.daysText, 'no date');
  assert.equal(stored[0].daysLeft, 39, 'the stored index is not changed');
  assert.equal(withFreshDays(stored, null), stored);
});
